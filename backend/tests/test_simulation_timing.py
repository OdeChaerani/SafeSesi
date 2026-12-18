from __future__ import annotations

import json
from core.errors import FieldError
import logging
from pathlib import Path
import tempfile
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import HTTPException

from api.sessions import send_counselor_turn
from api.speech import client_turn_audio, transcribe_counselor_audio
from core.config import Settings
from core.errors import LLMServiceError
from schemas.client_state import ClientState
from schemas.session import ClientReply, CreateTurnRequest
from services.llm.gemini_client import GeminiAsyncClient, _record_usage, track_usage
from services.simulation.notes_updater import TopicNoteUpdate
from services.simulation.timing import (
    TurnTimings,
    close_timing_file_log,
    configure_timing_file_log,
    format_timing,
    log_speech_timing,
)
from services.simulation.turn_lock import TurnLockTimeout
from services.speech.tts import Speech
from tests.base import BaseTestCase, passthrough_llm
from tests.test_background_notes import FakeTurnLock


class _TimingCapture(logging.Handler):
    def __init__(self) -> None:
        super().__init__(level=logging.INFO)
        self.records: list[dict] = []
        self.messages: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        timing = getattr(record, "timing", None)
        if timing is not None:
            self.records.append(timing)
            self.messages.append(record.getMessage())


class TestTurnTimingsUnit(BaseTestCase):
    def test_bottleneck_prefers_granular_lock_stages_and_preserves_compat_keys(self):
        t = TurnTimings(
            pre_stages={
                "session_fetch": 5.0,
                "asyncio_lock_wait": 12.0,
                "db_lock_wait": 8.0,
                "preflight": 4.0,
            }
        )
        t.record_stage("load", 30.0)
        t.record_sub_stage("load", "state", 15.0)
        t.record_stage("role_a", 450.0)
        t.record_stage("role_b", 220.0)
        t.record_stage("save", 40.0)
        t.tokens["A"] = {"input": 100, "output": 20, "thoughts": 0, "cached": 50, "calls": 1}
        t.llm_meta["A"] = {
            "model": "gemini-3.8-flash",
            "thinking_budget": 0,
            "llm_ms": 445.0,
            "attempts": 1,
            "errors": 0,
        }
        t.mark_response_ready()
        rec = t.build_record(10, 2, state_update_mode="combined", notes_mode="inline", notes_status="ok")

        self.assertEqual(rec["lock_wait_ms"], 20.0)
        self.assertEqual(rec["role_a_ms"], 450.0)
        self.assertEqual(rec["sub_stages"]["load"]["state"], 15.0)
        self.assertEqual(rec["bottleneck"]["stage"], "role_a")
        rendered = format_timing(rec)
        self.assertIn("paling lama: Peran A (State)", rendered)
        self.assertIn("model=gemini-3.8-flash", rendered)
        self.assertIn("50cached", rendered)

    def test_session_json_handler_writes_one_file_per_session(self):
        self.assertIsNone(configure_timing_file_log(None))
        self.assertIsNone(configure_timing_file_log(""))
        self.assertIsNone(configure_timing_file_log(MagicMock()))  # type: ignore[arg-type]

        with tempfile.TemporaryDirectory() as tmp:
            configured = configure_timing_file_log(tmp, "prod")
            self.assertEqual(configured, Path(tmp).resolve() / "prod")
            try:
                t = TurnTimings()
                t.record_stage("role_a", 120.0)
                t.emit(7, 2, path="substantive", state_update_mode="combined", notes_mode="inline")
                log_speech_timing("tts", 7, 300.0, stages={"tts_api": 280.0, "encode": 20.0}, turn_no=2, chars=15)
                log_speech_timing("tts", 8, 100.0, stages={"tts_api": 100.0})
            finally:
                close_timing_file_log()

            doc = json.loads((Path(tmp) / "prod" / "sesi_7.json").read_text(encoding="utf-8"))
            self.assertEqual((doc["session_id"], doc["env"]), (7, "prod"))
            first, second = doc["events"]
            self.assertEqual(first["event"], "turn_timing")
            self.assertEqual(first["bottleneck"]["stage"], "role_a")
            self.assertIn("ts", first)
            self.assertEqual(second["event"], "tts_timing")
            self.assertEqual(second["bottleneck"]["stage"], "tts_api")
            other = json.loads((Path(tmp) / "prod" / "sesi_8.json").read_text(encoding="utf-8"))
            self.assertEqual(len(other["events"]), 1)


class TestGeminiMetaTracking(BaseTestCase):
    def test_records_llm_ms_model_cached_and_errors(self):
        tokens: dict = {}
        meta: dict = {}
        track_usage(tokens, meta)

        client = GeminiAsyncClient(api_key="test-key")
        ok_resp = MagicMock()
        ok_resp.text = "Halo"
        ok_resp.usage_metadata = MagicMock(
            prompt_token_count=200,
            candidates_token_count=15,
            thoughts_token_count=5,
            cached_content_token_count=100,
        )

        mock_sdk = MagicMock()
        mock_sdk.aio.models.generate_content = AsyncMock(side_effect=[RuntimeError("timeout"), ok_resp])

        with patch.object(client, "_get_client", return_value=mock_sdk):
            with self.assertRaises(RuntimeError):
                self.run_async(client._generate("gemini-3.8-flash", "sys", "usr", 0.2, 0, {}, role="A"))
            self.run_async(client._generate("gemini-3.8-flash", "sys", "usr", 0.2, 0, {}, role="A"))

        self.assertEqual(tokens["A"]["input"], 200)
        self.assertEqual(tokens["A"]["cached"], 100)
        self.assertEqual(tokens["A"]["calls"], 1)
        self.assertEqual(meta["A"]["attempts"], 2)
        self.assertEqual(meta["A"]["errors"], 1)
        self.assertEqual(meta["A"]["model"], "gemini-3.8-flash")
        self.assertEqual(meta["A"]["thinking_budget"], 0)
        self.assertGreaterEqual(meta["A"]["llm_ms"], 0.0)


class TestSimulationPipelineTiming(BaseTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.capture = _TimingCapture()
        timing_logger = logging.getLogger("safesesi.timing")
        timing_logger.addHandler(self.capture)
        self.addCleanup(timing_logger.removeHandler, self.capture)
        self.user = self.get_sample_user(user_id=10, role="student")
        self.session = self.get_sample_session(session_id=501, student_id=10)
        self.conn = self.create_mock_connection()

    def test_background_mode_logs_immediate_response_and_background_completion(self):
        settings = MagicMock()
        settings.STATE_UPDATE_MODE = "combined"
        settings.NOTES_UPDATE_MODE = "background"
        settings.GREETING_SHORTCUT_ENABLED = False
        settings.LLM_TURN_TIMEOUT_S = 60.0
        settings.DEBUG_INCLUDE_INTERNAL = False
        settings.NOTES_TIMEOUT_S = 5.0

        fake_owner = MagicMock()
        fake_owner.releases = []
        fake_owner.events = []
        fake_lock = FakeTurnLock(fake_owner, MagicMock())
        spawned: list = []

        def capture_bg(coro, name: str = ""):
            spawned.append((coro, name))
            return MagicMock()

        async def fake_notes(**_kw):
            return [TopicNoteUpdate(topic_name="Permasalahan utama", description="Update")]

        async def fake_wait_for(coro, timeout=None):
            return await coro

        async def fake_gather(*coros, return_exceptions=False):
            out = []
            for c in coros:
                try:
                    out.append(await c)
                except BaseException as exc:
                    if not return_exceptions:
                        raise
                    out.append(exc)
            return out

        with (
            patch("services.sessions.turns.get_session_by_id", AsyncMock(return_value=self.session)),
            patch("services.sessions.turns.get_timeline", AsyncMock(return_value={"end_ms": 0, "wall_ms": 10**9})),
            patch("services.sessions.turns.acquire_turn_lock", AsyncMock(return_value=fake_lock)),
            patch("services.simulation.orchestrator.spawn_background", side_effect=capture_bg),
            patch("services.simulation.orchestrator.asyncio.wait_for", side_effect=fake_wait_for),
            patch("services.simulation.orchestrator.asyncio.gather", side_effect=fake_gather),
            patch("services.simulation.orchestrator.get_settings", return_value=settings),
            patch("services.simulation.orchestrator.get_latest_client_state", AsyncMock(return_value=self.session["scenario_snapshot"]["initial_state"])),
            patch("services.simulation.orchestrator.get_latest_topic_notes", AsyncMock(return_value=[{"session_topic_id": 1, "topic_name": "Permasalahan utama", "description": ""}])),
            patch("services.simulation.orchestrator.get_session_turns", AsyncMock(return_value=[])),
            patch("services.simulation.orchestrator.get_next_turn_no", AsyncMock(return_value=1)),
            patch("services.simulation.orchestrator.save_turn", AsyncMock(side_effect=[11, 12])),
            patch("services.simulation.orchestrator.save_client_state", AsyncMock(return_value=99)),
            patch("services.simulation.orchestrator.save_topic_note", AsyncMock()),
            patch("services.simulation.orchestrator.update_client_state_llm", AsyncMock(return_value=ClientState(emotion_type="Cemas", disclosure_level="medium", ambivalence_lean="both"))),
            patch("services.simulation.orchestrator.generate_client_response_llm", AsyncMock(return_value=ClientReply(reply="Iya, lumayan berat."))),
            patch("services.simulation.orchestrator.update_topic_notes_llm", side_effect=fake_notes),
        ):
            self.run_async(send_counselor_turn(501, CreateTurnRequest(content="Bagaimana kabarmu?"), self.user, self.conn))
            # Respons sudah kembali, jadi log turn_response harus sudah muncul sebelum tugas background jalan.
            self.assertEqual([r["event"] for r in self.capture.records], ["turn_response"])
            resp_rec = self.capture.records[0]
            self.assertEqual(resp_rec["path"], "substantive_response")
            self.assertIn("session_fetch", resp_rec["stages"])
            self.assertIn("preflight", resp_rec["stages"])
            self.assertIn("turns", resp_rec["sub_stages"]["load"])
            self.assertIn("client_state", resp_rec["sub_stages"]["save"])
            self.assertIn("endpoint_response_ms", resp_rec)

            self.assertEqual(len(spawned), 1)
            self.run_async(spawned[0][0])

        self.assertEqual([r["event"] for r in self.capture.records], ["turn_response", "turn_timing"])
        done_rec = self.capture.records[1]
        self.assertEqual(done_rec["path"], "substantive")
        self.assertIn("role_c", done_rec["stages"])
        self.assertIn("llm", done_rec["sub_stages"]["role_c"])
        self.assertIn("db_save", done_rec["sub_stages"]["role_c"])
        self.assertIn("lock_release", done_rec["stages"])

    @patch("services.simulation.orchestrator._bounded_llm", passthrough_llm)
    def test_error_in_role_b_still_emits_timing_with_failed_stage(self):
        settings = MagicMock()
        settings.STATE_UPDATE_MODE = "combined"
        settings.NOTES_UPDATE_MODE = "inline"
        settings.GREETING_SHORTCUT_ENABLED = False
        settings.LLM_TURN_TIMEOUT_S = 60.0
        settings.DEBUG_INCLUDE_INTERNAL = False

        with (
            patch("services.sessions.turns.get_session_by_id", AsyncMock(return_value=self.session)),
            patch("services.sessions.turns.get_timeline", AsyncMock(return_value={"end_ms": 0, "wall_ms": 10**9})),
            patch("services.simulation.orchestrator.get_settings", return_value=settings),
            patch("services.simulation.orchestrator.get_latest_client_state", AsyncMock(return_value=self.session["scenario_snapshot"]["initial_state"])),
            patch("services.simulation.orchestrator.get_latest_topic_notes", AsyncMock(return_value=[])),
            patch("services.simulation.orchestrator.get_session_turns", AsyncMock(return_value=[])),
            patch("services.simulation.orchestrator.update_client_state_llm", AsyncMock(return_value=ClientState(emotion_type="Cemas", disclosure_level="medium", ambivalence_lean="both"))),
            patch("services.simulation.orchestrator.generate_client_response_llm", AsyncMock(side_effect=LLMServiceError("down"))),
        ):
            with self.assertRaises(FieldError) as ctx:
                self.run_async(send_counselor_turn(501, CreateTurnRequest(content="Halo"), self.user, self.conn))
            self.assertEqual(ctx.exception.status_code, 503)

        self.assertEqual(len(self.capture.records), 1)
        err_rec = self.capture.records[0]
        self.assertEqual(err_rec["path"], "error")
        self.assertEqual(err_rec["status"], "error")
        self.assertEqual(err_rec["failed_stage"], "role_b")
        self.assertEqual(err_rec["error"], "LLMServiceError")

    def test_lock_timeout_emits_timing_record(self):
        with (
            patch("services.sessions.turns.get_session_by_id", AsyncMock(return_value=self.session)),
            patch("services.sessions.turns.acquire_turn_lock", AsyncMock(side_effect=TurnLockTimeout("busy"))),
        ):
            with self.assertRaises(FieldError) as ctx:
                self.run_async(send_counselor_turn(501, CreateTurnRequest(content="Halo"), self.user, self.conn))
            self.assertEqual(ctx.exception.status_code, 409)

        self.assertEqual(len(self.capture.records), 1)
        self.assertEqual(self.capture.records[0]["event"], "turn_lock_timeout")


class TestSpeechBreakdownTiming(BaseTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.capture = _TimingCapture()
        timing_logger = logging.getLogger("safesesi.timing")
        timing_logger.addHandler(self.capture)
        self.addCleanup(timing_logger.removeHandler, self.capture)
        self.conn = self.create_mock_connection()
        self.user = self.get_sample_user(user_id=10)
        self.session = {"id": 5, "student_id": 10, "status": "in_progress", "scenario_snapshot": {"persona": {"gender": "Perempuan"}}}

    def test_stt_and_tts_emit_stage_breakdowns(self):
        cfg = Settings(_env_file=None, GROQ_API_KEY="gk", ELEVEN_LABS_API_KEY="ek", GEMINI_VALIDATE_ON_STARTUP=False)
        req = MagicMock()
        req.headers = {"content-type": "audio/webm", "content-length": "4000"}
        req.body = AsyncMock(return_value=b"x" * 4000)

        transcript = MagicMock(text="Halo Kak", words=[{"word": "Halo", "start_ms": 0, "end_ms": 200}], duration_ms=1000)
        with (
            patch("api.speech.get_session_by_id", AsyncMock(return_value=self.session)),
            patch("api.speech.get_settings", return_value=cfg),
            patch("services.speech.service.transcribe", AsyncMock(return_value=transcript)),
            patch("services.speech.service.asyncio.to_thread", AsyncMock(return_value={"speaking_rate": 2.0, "mean_pitch": 150.0, "mean_energy": 0.1, "usable": True, "note": None})),
        ):
            self.run_async(transcribe_counselor_audio(5, req, preview=False, user=self.user, conn=self.conn))

        with (
            patch("api.speech.get_session_by_id", AsyncMock(return_value=self.session)),
            patch("services.speech.service.get_turn", AsyncMock(return_value={"id": 1, "turn_no": 2, "speaker": "client", "content": "Iya, Kak."})),
            patch("api.speech.get_settings", return_value=cfg),
            patch("services.speech.service.synthesize", AsyncMock(return_value=Speech(audio=b"ID3mp3", visemes=[], char_end_ms=[]))),
        ):
            self.run_async(client_turn_audio(5, 2, user=self.user, conn=self.conn))

        self.assertEqual([r["event"] for r in self.capture.records], ["stt_timing", "tts_timing"])
        stt_rec, tts_rec = self.capture.records
        self.assertEqual(sorted(stt_rec["stages"]), ["load_session", "read_body", "stt_api", "vocal"])
        self.assertEqual(stt_rec["status"], "ok")
        self.assertEqual(sorted(tts_rec["stages"]), ["encode", "load_session", "load_turn", "tts_api"])
        self.assertEqual(tts_rec["turn_no"], 2)
        self.assertEqual(tts_rec["status"], "ok")
