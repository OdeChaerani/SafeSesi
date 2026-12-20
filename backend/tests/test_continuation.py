from __future__ import annotations

import asyncio
import itertools
import unittest
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

from api.sessions import send_counselor_turn
from core.config import get_settings
from prompts.prompt_state_decision import SYSTEM_INSTRUCTION_STATE_DECISION, SYSTEM_INSTRUCTION_STATE_DECISION_NO_REASON
from schemas.client_state import ClientState, StateDecision
from schemas.session import ClientReply, CreateTurnRequest
from services.simulation.continuation import PreviousSession, marker_for_a, marker_for_b, previous_session_block
from services.simulation.responder import generate_client_response_llm
from services.simulation.state_updater import update_client_state_decision, update_client_state_llm
from tests.base import BaseTestCase
from tests.test_background_notes import FakeDbLocks, settle

_session_ids = itertools.count(9800)
PARENT_ID = 77


def msgs(prefix: str, n: int) -> list[dict[str, Any]]:
    return [{"speaker": "counselor" if i % 2 == 0 else "client", "content": f"{prefix}{i}"} for i in range(1, n + 1)]


def previous(n: int = 5, first_turn: bool = True) -> PreviousSession:
    return PreviousSession(turns=msgs("INDUK", n), emotion_type="EMOSI-AKHIR", emotion_cause="SEBAB-AKHIR", first_turn=first_turn)


STATE = ClientState(emotion_type="Cemas", disclosure_level="medium", ambivalence_lean="both", discord_present=False)


class TestContinuationPrompts(BaseTestCase):
    def _prompt_b(self, prev: PreviousSession | None, history: list[dict[str, Any]] | None = None) -> str:
        snap = self.get_sample_snapshot()
        fake = AsyncMock()
        fake.generate_json.return_value = ClientReply(reply="Iya.")
        with patch("services.simulation.responder.get_gemini_client", return_value=fake):
            self.run_async(
                generate_client_response_llm(
                    persona=snap["persona"], case_data=snap["case"], new_state=STATE, topic_notes=[],
                    transcript_history=history or [], counselor_utterance="Halo.", hidden_facts=[],
                    previous_session=prev,
                )
            )
        return fake.generate_json.call_args.kwargs["user_prompt"]

    def _prompt_decision(self, prev: PreviousSession | None) -> str:
        snap = self.get_sample_snapshot()
        fake = AsyncMock()
        fake.generate_json.return_value = StateDecision(
            disclosure_reason="x", disclosure_level="medium", discord_reason="x", discord_present=False,
            ambivalence_reason="x", ambivalence_lean="both", emotion_short="Cemas",
            leaving_reason="x", client_leaving=False,
        )
        with patch("services.simulation.state_updater.get_gemini_client", return_value=fake):
            self.run_async(
                update_client_state_decision(
                    "Halo.", STATE.model_dump(), snap["persona"], snap["case"], [], previous_session=prev
                )
            )
        return fake.generate_json.call_args.kwargs["user_prompt"]

    def test_b_block_only_with_previous_session(self):
        with_block = self._prompt_b(previous())
        self.assertIn("### Sesi Sebelumnya", with_block)
        self.assertIn("INDUK1", with_block)
        self.assertIn("Ini sesi lanjutan", with_block)
        without = self._prompt_b(None)
        for token in ("Sesi Sebelumnya", "INDUK", "sesi lanjutan"):
            self.assertNotIn(token, without)

    def test_b_block_is_separate_from_running_history(self):
        prompt = self._prompt_b(previous(), history=msgs("BERJALAN", 2))
        block, history = prompt.split("### Riwayat Percakapan Sebelumnya:")
        self.assertIn("INDUK", block)
        self.assertNotIn("INDUK", history)
        self.assertIn("BERJALAN1", history)

    def test_b_marker_is_factual_without_emotion_instruction(self):
        prompt = self._prompt_b(previous())
        self.assertNotIn("EMOSI-AKHIR", prompt)
        self.assertNotIn("SEBAB-AKHIR", prompt)
        self.assertNotIn("mengikuti keadaan", marker_for_b(previous()))

    def test_b_block_and_history_use_one_limit(self):
        with patch.object(get_settings(), "B_HISTORY_MAX_MESSAGES", 3):
            prompt = self._prompt_b(previous(n=5), history=msgs("BERJALAN", 6))
        block, history = prompt.split("### Riwayat Percakapan Sebelumnya:")
        self.assertNotIn("INDUK2", block)
        for kept in ("INDUK3", "INDUK4", "INDUK5"):
            self.assertIn(kept, block)
        self.assertIn("menampilkan 3 pesan terakhir dari 5", block)
        self.assertNotIn("BERJALAN3", history)
        self.assertIn("BERJALAN4", history)

    def test_b_default_window_is_60_not_8(self):
        self.assertEqual(get_settings().B_HISTORY_MAX_MESSAGES, 60)
        prompt = self._prompt_b(None, history=msgs("BERJALAN", 30))
        self.assertIn("BERJALAN1\"", prompt)  # pesan ke-1 dari 30 masih masuk
        self.assertNotIn("Sesi Sebelumnya", previous_session_block(None, 60))

    def test_a_carry_over_instruction_only_on_first_turn(self):
        first = self._prompt_decision(previous(first_turn=True))
        self.assertIn("EMOSI-AKHIR", first)
        self.assertIn("SEBAB-AKHIR", first)
        self.assertIn("mengikuti keadaan itu kecuali ucapan pembuka konselor memberi alasan untuk berubah", first)
        later = self._prompt_decision(previous(first_turn=False))
        self.assertIn("Ini sesi lanjutan", later)
        for token in ("EMOSI-AKHIR", "SEBAB-AKHIR", "mengikuti keadaan"):
            self.assertNotIn(token, later)
        self.assertNotIn("Sesi Lanjutan", self._prompt_decision(None))

    def test_a_decision_gets_no_full_block(self):
        self.assertNotIn("INDUK1", self._prompt_decision(previous()))
        self.assertEqual(marker_for_a(None), "")

    def test_a_combined_gets_same_marker(self):
        snap = self.get_sample_snapshot()
        fake = AsyncMock()
        fake.generate_json.return_value = MagicMock(model_dump=lambda: STATE.model_dump())
        with patch("services.simulation.state_updater.get_gemini_client", return_value=fake):
            self.run_async(
                update_client_state_llm(
                    "Halo.", STATE.model_dump(), snap["persona"], snap["case"], [], previous_session=previous()
                )
            )
        prompt = fake.generate_json.call_args.kwargs["user_prompt"]
        self.assertIn("mengikuti keadaan itu kecuali", prompt)
        self.assertNotIn("INDUK1", prompt)


class TestOrchestratorContinuation(unittest.IsolatedAsyncioTestCase):
    """Orkestrator hanya membangun PreviousSession untuk sesi yang punya parent_session_id (mode continue)."""

    def _setup(self, parent_id: int | None, own_turns: list[dict[str, Any]]) -> None:
        self.session_id = next(_session_ids)
        base = BaseTestCase()
        self.user = base.get_sample_user(user_id=10)
        self.session = base.get_sample_session(session_id=self.session_id, student_id=10)
        self.session["parent_session_id"] = parent_id
        self.conn = base.create_mock_connection()
        self.events: list[str] = []
        locks = FakeDbLocks(self.events)
        initial = self.session["scenario_snapshot"]["initial_state"]
        self.b_kwargs: dict[str, Any] = {}
        self.decision_kwargs: dict[str, Any] = {}
        turn_numbers = itertools.count(1, 2)

        async def fake_turns(conn: Any, session_id: int) -> list[dict[str, Any]]:
            return own_turns if session_id == self.session_id else msgs("INDUK", 4)

        self.leaving = False

        async def fake_decision(**kwargs: Any) -> StateDecision:
            self.decision_kwargs = kwargs
            return StateDecision(
                disclosure_reason="x", disclosure_level="medium", discord_reason="x", discord_present=False,
                ambivalence_reason="x", ambivalence_lean="both", emotion_short="Cemas",
                leaving_reason="x", client_leaving=self.leaving,
            )

        async def fake_b(**kwargs: Any) -> ClientReply:
            self.b_kwargs = kwargs
            return ClientReply(reply="Iya.")

        settings = MagicMock()
        settings.STATE_UPDATE_MODE = "split"
        settings.NOTES_UPDATE_MODE = "inline"
        settings.GREETING_SHORTCUT_ENABLED = False
        settings.LLM_TURN_TIMEOUT_S = 60.0
        settings.DEBUG_INCLUDE_INTERNAL = False
        settings.NOTES_TIMEOUT_S = 5.0
        self.get_turns = AsyncMock(side_effect=fake_turns)
        patches = [
            patch("services.sessions.turns.acquire_turn_lock", side_effect=locks.acquire),
            patch("services.sessions.turns.get_session_by_id", AsyncMock(return_value=self.session)),
            patch("services.sessions.turns.get_timeline", AsyncMock(return_value={"end_ms": 0, "wall_ms": 10**9})),
            patch("services.simulation.orchestrator.get_settings", return_value=settings),
            patch("services.simulation.orchestrator.get_latest_client_state", AsyncMock(return_value=dict(initial, emotion_type="EMOSI-AKHIR", emotion_cause="SEBAB-AKHIR"))),
            patch("services.simulation.orchestrator.get_latest_topic_notes", AsyncMock(return_value=[])),
            patch("services.simulation.orchestrator.get_session_turns", self.get_turns),
            patch("services.simulation.orchestrator.get_next_turn_no", side_effect=lambda *a, **k: next(turn_numbers)),
            patch("services.simulation.orchestrator.save_turn", AsyncMock(return_value=1)),
            patch("services.simulation.orchestrator.save_client_state", AsyncMock(return_value=77)),
            patch("services.simulation.orchestrator.update_client_state_decision", side_effect=fake_decision),
            patch("services.simulation.orchestrator.update_client_state_detail", AsyncMock(return_value=MagicMock(model_dump=lambda: {}))),
            patch("services.simulation.orchestrator.update_client_state_details", AsyncMock()),
            patch("services.simulation.orchestrator.generate_client_response_llm", side_effect=fake_b),
            patch("services.simulation.orchestrator.update_topic_notes_llm", AsyncMock(return_value=[])),
            patch("services.simulation.orchestrator.save_topic_note", AsyncMock()),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

    async def _turn(self) -> None:
        await asyncio.wait_for(
            send_counselor_turn(session_id=self.session_id, payload=CreateTurnRequest(content="Halo."), user=self.user, conn=self.conn),
            timeout=2,
        )
        await settle()

    async def test_continue_passes_only_direct_parent_and_first_turn_flag(self):
        self._setup(PARENT_ID, own_turns=[])
        await self._turn()
        prev = self.b_kwargs["previous_session"]
        self.assertEqual([t["content"] for t in prev.turns], ["INDUK1", "INDUK2", "INDUK3", "INDUK4"])
        self.assertTrue(prev.first_turn)
        self.assertEqual((prev.emotion_type, prev.emotion_cause), ("EMOSI-AKHIR", "SEBAB-AKHIR"))
        self.assertEqual(self.b_kwargs["transcript_history"], [])  # B: riwayat berjalan saja, induk terpisah
        self.assertIs(self.decision_kwargs["previous_session"], prev)
        self.assertEqual({c.args[1] for c in self.get_turns.await_args_list}, {self.session_id, PARENT_ID})

    async def test_later_turn_is_not_first_turn(self):
        self._setup(PARENT_ID, own_turns=msgs("BERJALAN", 2))
        await self._turn()
        self.assertFalse(self.b_kwargs["previous_session"].first_turn)
        self.assertEqual(len(self.b_kwargs["transcript_history"]), 2)
        # A dan State Detail tetap membaca riwayat gabungan (jendelanya sendiri), tidak berubah.
        self.assertEqual(len(self.decision_kwargs["transcript_history"]), 6)

    async def test_new_and_repeat_sessions_get_no_previous_session(self):
        # Mode repeat tidak menyimpan parent_session_id (start.py), jadi sama dengan new di orkestrator.
        self._setup(None, own_turns=msgs("BERJALAN", 2))
        await self._turn()
        self.assertIsNone(self.b_kwargs["previous_session"])
        self.assertIsNone(self.decision_kwargs["previous_session"])
        self.assertEqual({c.args[1] for c in self.get_turns.await_args_list}, {self.session_id})


class TestContinuationGrace(unittest.IsolatedAsyncioTestCase):
    """Tiga giliran konselor pertama di sesi lanjutan: klien tidak boleh pergi."""

    _setup = TestOrchestratorContinuation._setup
    _turn = TestOrchestratorContinuation._turn

    async def _leaving_after(self, parent_id: int | None, counselor_turns: int) -> bool:
        self._setup(parent_id, own_turns=msgs("BERJALAN", counselor_turns * 2))
        self.leaving = True
        await self._turn()
        return self.b_kwargs["new_state"].client_leaving

    async def test_third_turn_of_continuation_keeps_client(self):
        self.assertFalse(await self._leaving_after(PARENT_ID, 2))
        self.assertIn("jangan pamit", marker_for_b(self.b_kwargs["previous_session"]))

    async def test_fourth_turn_of_continuation_may_leave(self):
        self.assertTrue(await self._leaving_after(PARENT_ID, 3))
        self.assertNotIn("jangan pamit", marker_for_b(self.b_kwargs["previous_session"]))

    async def test_first_session_is_unchanged(self):
        self.assertTrue(await self._leaving_after(None, 0))


class TestShortDecisionReasons(unittest.TestCase):
    """State Decision 1.2.0: alasan satu klausa, maksimal 10 kata, urutan field tetap (alasan sebelum keputusan)."""

    def test_reason_fields_and_prompt(self):
        fields = StateDecision.model_fields
        reasons = [name for name in fields if name.endswith("_reason")]
        self.assertEqual(len(reasons), 4)
        for name in reasons:
            self.assertIn("maksimal 10 kata", fields[name].description)
        self.assertEqual(
            list(fields),
            ["disclosure_reason", "disclosure_level", "discord_reason", "discord_present", "ambivalence_reason",
             "ambivalence_lean", "emotion_short", "leaving_reason", "client_leaving"],
        )
        self.assertIn("maksimal 10 kata", SYSTEM_INSTRUCTION_STATE_DECISION)
        self.assertNotIn("Isi setiap field alasan", SYSTEM_INSTRUCTION_STATE_DECISION_NO_REASON)
