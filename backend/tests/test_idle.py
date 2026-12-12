"""Batas diam sesi: penutupan malas, penolakan giliran, lock tanpa menunggu, dan batas waktu LLM jalur depan."""

from __future__ import annotations

import asyncio
import time
import unittest
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import HTTPException

from api.deps import ensure_session_open
from api.evaluations import start_evaluation
from api.sessions import end_active_session, get_session_detail, send_counselor_turn
from api.speech import transcribe_counselor_audio
from core.config import Settings
from core.errors import LLMServiceError
from schemas.client_state import ClientState
from schemas.session import CreateTurnRequest, TurnResponse
from services.simulation import idle
from services.simulation.idle import close_idle_locked, ensure_session_live, is_idle, sweep_idle_sessions
from services.simulation.orchestrator import _bounded_llm, process_turn
from services.simulation.turn_lock import DbTurnLock, NullTurnLock
from tests.base import BaseTestCase

LIMIT_S = 5 * 60
GRACE_S = 30


def running(idle_seconds: int, **kw: Any) -> dict[str, Any]:
    return {"id": 5, "student_id": 10, "status": "in_progress", "idle_seconds": idle_seconds, **kw}


def ended(reason: str | None, **kw: Any) -> dict[str, Any]:
    return {"id": 5, "student_id": 10, "status": "completed", "end_reason": reason, "duration_seconds": 240,
            "ended_at": "2026-12-12T00:00:00Z", "started_at": "2026-12-12T00:00:00Z", **kw}


class TestIdleConfig(unittest.TestCase):
    def test_defaults_are_the_agreed_values(self):
        cfg = Settings(_env_file=None, GEMINI_VALIDATE_ON_STARTUP=False)
        self.assertEqual((cfg.IDLE_LIMIT_MINUTES, cfg.IDLE_GRACE_SECONDS, cfg.LLM_TURN_TIMEOUT_S), (5, 30, 60.0))


class TestIsIdle(BaseTestCase):
    def test_exactly_at_limit_is_not_idle_and_one_second_over_is(self):
        self.assertFalse(is_idle(running(LIMIT_S)))
        self.assertTrue(is_idle(running(LIMIT_S + 1)))

    def test_grace_extends_the_limit_only_when_given(self):
        self.assertTrue(is_idle(running(LIMIT_S + 10)))
        self.assertFalse(is_idle(running(LIMIT_S + 10), GRACE_S))
        self.assertTrue(is_idle(running(LIMIT_S + GRACE_S + 1), GRACE_S))

    def test_finished_or_unmeasured_sessions_are_never_idle(self):
        self.assertFalse(is_idle(ended(None, idle_seconds=10**6)))
        self.assertFalse(is_idle({"id": 5, "status": "in_progress"}))  # tanpa pengukuran


class TestEnsureSessionLive(BaseTestCase):
    def setUp(self):
        self.conn = self.create_mock_connection()

    def run_live(self, session, *, lock, fresh=None):
        with patch("services.simulation.idle.try_acquire_turn_lock", AsyncMock(return_value=lock)) as acquire, \
             patch("services.simulation.idle.get_session_by_id", AsyncMock(side_effect=fresh or [])), \
             patch("services.simulation.idle.close_idle_locked", AsyncMock()) as close:
            result = self.run_async(ensure_session_live(self.conn, session))
        return result, acquire, close

    def test_fresh_session_is_left_alone_without_touching_the_lock(self):
        session = running(30)
        result, acquire, close = self.run_live(session, lock=None)
        self.assertIs(result, session)
        acquire.assert_not_awaited()
        close.assert_not_awaited()

    def test_turn_in_flight_means_not_idle(self):
        session = running(LIMIT_S + 600)
        result, _, close = self.run_live(session, lock=None)  # lock dipegang giliran/Peran C
        self.assertIs(result, session)
        close.assert_not_awaited()

    def test_idle_session_is_closed_under_the_lock_and_reloaded(self):
        lock = AsyncMock()
        closed = ended("idle")
        result, _, close = self.run_live(running(LIMIT_S + 60), lock=lock, fresh=[running(LIMIT_S + 60), closed])
        close.assert_awaited_once_with(self.conn, 5)
        lock.release.assert_awaited_once()
        self.assertEqual(result["end_reason"], "idle")

    def test_turn_saved_while_waiting_for_the_lock_wins(self):
        lock = AsyncMock()
        recent = running(2)
        result, _, close = self.run_live(running(LIMIT_S + 60), lock=lock, fresh=[recent])
        close.assert_not_awaited()
        lock.release.assert_awaited_once()
        self.assertIs(result, recent)

    def test_manual_end_that_won_the_race_is_not_overwritten(self):
        lock = AsyncMock()
        manual = ended("manual")
        result, _, close = self.run_live(running(LIMIT_S + 60), lock=lock, fresh=[manual])
        close.assert_not_awaited()
        self.assertEqual(result["end_reason"], "manual")

    def test_lock_is_released_when_closing_fails(self):
        lock = AsyncMock()
        with patch("services.simulation.idle.try_acquire_turn_lock", AsyncMock(return_value=lock)), \
             patch("services.simulation.idle.get_session_by_id", AsyncMock(return_value=running(LIMIT_S + 60))), \
             patch("services.simulation.idle.close_idle_locked", AsyncMock(side_effect=RuntimeError("db"))):
            with self.assertRaises(RuntimeError):
                self.run_async(ensure_session_live(self.conn, running(LIMIT_S + 60)))
        lock.release.assert_awaited_once()


class TestCloseIdleLocked(BaseTestCase):
    def test_closes_as_idle_and_summary_failure_does_not_block(self):
        with patch("services.simulation.idle.end_session", AsyncMock(return_value=ended("idle"))) as end, \
             patch("services.simulation.idle.finalize_vocal_summary", AsyncMock(side_effect=RuntimeError("db"))):
            result = self.run_async(close_idle_locked(self.create_mock_connection(), 5))
        self.assertEqual(end.await_args.args[1:], (5, "idle"))
        self.assertEqual(result["end_reason"], "idle")

    def test_already_closed_session_is_not_summarised_again(self):
        with patch("services.simulation.idle.end_session", AsyncMock(return_value=None)), \
             patch("services.simulation.idle.finalize_vocal_summary", AsyncMock()) as summary:
            self.assertIsNone(self.run_async(close_idle_locked(self.create_mock_connection(), 5)))
        summary.assert_not_awaited()


class TestSweep(BaseTestCase):
    def test_sweeps_only_the_students_idle_sessions(self):
        conn = self.create_mock_connection()
        with patch("services.simulation.idle.idle_session_ids", AsyncMock(return_value=[7, 8])) as ids, \
             patch("services.simulation.idle.get_session_by_id", AsyncMock(side_effect=lambda c, i: running(999, id=i))), \
             patch("services.simulation.idle.ensure_session_live", AsyncMock()) as live:
            self.run_async(sweep_idle_sessions(conn, 10))
        self.assertEqual(ids.await_args.kwargs, {"student_id": 10})
        self.assertEqual([c.args[1]["id"] for c in live.await_args_list], [7, 8])

    def test_candidate_query_is_scoped_and_parameterised(self):
        from repositories.sessions import idle_session_ids

        conn = self.create_mock_connection()
        conn.fetch.return_value = [{"id": 3}]
        self.assertEqual(self.run_async(idle_session_ids(conn, 5, student_id=10)), [3])
        sql, student, minutes = conn.fetch.await_args.args
        self.assertEqual((student, minutes), (10, 5))
        for fragment in ("s.student_id = $1", "s.status = 'in_progress'", "s.deleted_at IS NULL", "make_interval(mins => $2)"):
            self.assertIn(fragment, sql)


class TestEndedSessionMessages(BaseTestCase):
    def test_idle_end_is_409_with_the_reason_and_manual_keeps_400(self):
        with self.assertRaises(HTTPException) as idle_ctx:
            ensure_session_open(ended("idle"))
        self.assertEqual(idle_ctx.exception.status_code, 409)
        self.assertIn("tidak ada aktivitas selama 5 menit", idle_ctx.exception.detail)
        with self.assertRaises(HTTPException) as manual_ctx:
            ensure_session_open(ended("manual"), "sudah selesai")
        self.assertEqual((manual_ctx.exception.status_code, manual_ctx.exception.detail), (400, "sudah selesai"))
        ensure_session_open(running(0))  # sesi berjalan lolos

    def test_old_sessions_without_a_reason_read_as_manual(self):
        with self.assertRaises(HTTPException) as ctx:
            ensure_session_open(ended(None))
        self.assertEqual(ctx.exception.status_code, 400)


class TestSendTurnIdleRules(BaseTestCase):
    def send(self, session, *, current=None):
        user = self.get_sample_user(user_id=10, role="student")
        with patch("api.sessions.get_session_by_id", AsyncMock(side_effect=[session, current or session])), \
             patch("api.sessions.get_timeline", AsyncMock(return_value={"end_ms": 0, "wall_ms": 10**9})), \
             patch("api.sessions.process_turn", new_callable=AsyncMock) as process, \
             patch("api.sessions.close_idle_locked", AsyncMock()) as close, \
             patch("api.sessions.acquire_turn_lock", new_callable=AsyncMock) as lock:
            try:
                self.run_async(send_counselor_turn(5, CreateTurnRequest(content="Halo"), user, self.create_mock_connection()))
                return None, process, close, lock
            except HTTPException as exc:
                return exc, process, close, lock

    def test_turn_inside_the_limit_is_processed(self):
        exc, process, close, _ = self.send(running(60))
        self.assertIsNone(exc)
        process.assert_awaited_once()
        close.assert_not_awaited()

    def test_response_carries_the_server_clock_for_frontend_sync(self):
        user = self.get_sample_user(user_id=10, role="student")
        reply = TurnResponse(turn_no=2, content="Iya.")
        with patch("api.sessions.get_session_by_id", AsyncMock(return_value=running(10))), \
             patch("api.sessions.get_timeline", AsyncMock(return_value={"end_ms": 7_000, "wall_ms": 9_000})), \
             patch("api.sessions.process_turn", AsyncMock(return_value=reply)), \
             patch("api.sessions.acquire_turn_lock", new_callable=AsyncMock):
            res = self.run_async(send_counselor_turn(5, CreateTurnRequest(content="Halo", start_ms=7_000, sent_ms=8_000), user,
                                                     self.create_mock_connection()))
        self.assertEqual((res.elapsed_ms, res.end_ms), (9_000, 7_000))

    def test_grace_lets_a_slow_turn_through(self):
        exc, process, close, _ = self.send(running(LIMIT_S + 20))
        self.assertIsNone(exc)
        process.assert_awaited_once()
        close.assert_not_awaited()

    def test_past_limit_and_grace_closes_the_session_and_keeps_the_text_unsent(self):
        exc, process, close, lock = self.send(running(LIMIT_S + GRACE_S + 5))
        self.assertEqual(exc.status_code, 409)
        self.assertIn("tidak ada aktivitas selama 5 menit", exc.detail)
        process.assert_not_awaited()
        close.assert_awaited_once()
        lock.return_value.release.assert_awaited_once()  # lock tidak tertinggal

    def test_already_idle_ended_session_is_rejected_before_taking_the_lock(self):
        exc, process, close, lock = self.send(ended("idle"))
        self.assertEqual(exc.status_code, 409)
        lock.assert_not_awaited()
        process.assert_not_awaited()
        close.assert_not_awaited()

    def test_manually_ended_session_keeps_the_old_message(self):
        exc, *_ = self.send(ended("manual"))
        self.assertEqual(exc.status_code, 400)
        self.assertIn("sudah selesai", exc.detail)


class TestOtherEndpointsApplyTheCheck(BaseTestCase):
    def setUp(self):
        self.user = self.get_sample_user(user_id=10, role="student")
        self.conn = self.create_mock_connection()

    def test_transcribe_after_idle_end_is_409(self):
        request = MagicMock()
        request.headers = {"content-type": "audio/webm", "content-length": "10"}
        with patch("api.speech.get_session_by_id", AsyncMock(return_value=running(LIMIT_S + 60))), \
             patch("api.speech.ensure_session_live", AsyncMock(return_value=ended("idle"))) as live:
            with self.assertRaises(HTTPException) as ctx:
                self.run_async(transcribe_counselor_audio(5, request, False, self.user, self.conn))
        live.assert_awaited_once()
        self.assertEqual(ctx.exception.status_code, 409)

    def test_end_after_idle_close_returns_the_idle_result(self):
        with patch("api.sessions.get_session_by_id", AsyncMock(return_value=running(LIMIT_S + 60))), \
             patch("api.sessions.ensure_session_live", AsyncMock(return_value=ended("idle", duration_seconds=240))), \
             patch("api.sessions.end_session", AsyncMock()) as end:
            res = self.run_async(end_active_session(5, self.user, self.conn))
        end.assert_not_awaited()
        self.assertEqual((res["end_reason"], res["duration_seconds"]), ("idle", 240))

    def test_detail_reports_idle_end_and_the_clocks_the_frontend_needs(self):
        session = {**ended("idle"), "scenario_id": 1, "class_id": None, "parent_session_id": None, "scenario_snapshot": {},
                   "idle_seconds": 99, "elapsed_ms": 123_000}
        with patch("api.sessions.get_session_by_id", AsyncMock(return_value=running(LIMIT_S + 60))), \
             patch("api.sessions.ensure_session_live", AsyncMock(return_value=session)), \
             patch("api.sessions.get_session_turns", AsyncMock(return_value=[])):
            res = self.run_async(get_session_detail(5, self.user, self.conn))
        self.assertEqual((res["end_reason"], res["elapsed_ms"], res["idle_limit_minutes"]), ("idle", 123_000, 5))
        self.assertEqual(res["idle_seconds"], 99)  # untuk peringatan sebelum sesi ditutup

    def test_evaluation_refused_for_session_without_turns(self):
        request = MagicMock()
        self.conn.fetchval.return_value = False
        with patch("api.evaluations.get_session_by_id", AsyncMock(return_value=ended("idle"))), \
             patch("api.evaluations.ensure_session_live", AsyncMock(return_value=ended("idle"))):
            with self.assertRaises(HTTPException) as ctx:
                self.run_async(start_evaluation(5, request, MagicMock(), self.conn, self.user))
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("tidak memiliki percakapan", ctx.exception.detail)


class TestTryAcquireLock(unittest.IsolatedAsyncioTestCase):
    def pool_returning(self, got_lock: bool):
        conn = MagicMock()
        conn.transaction = MagicMock(return_value=MagicMock(start=AsyncMock(), commit=AsyncMock(), rollback=AsyncMock()))
        conn.fetchval = AsyncMock(return_value=got_lock)
        pool = MagicMock()
        pool.acquire = AsyncMock(return_value=conn)
        pool.release = AsyncMock()
        return pool, conn

    async def test_returns_lock_when_free(self):
        pool, conn = self.pool_returning(True)
        lock = DbTurnLock(pool, 5)
        self.assertIs(await lock.try_acquire(), lock)
        self.assertIn("pg_try_advisory_xact_lock", conn.fetchval.await_args.args[0])
        pool.release.assert_not_awaited()  # koneksi dipegang sampai lock dilepas

    async def test_returns_none_and_gives_the_connection_back_when_held(self):
        pool, _ = self.pool_returning(False)
        self.assertIsNone(await DbTurnLock(pool, 5).try_acquire())
        pool.release.assert_awaited_once()

    async def test_without_pool_is_a_noop_lock(self):
        from services.simulation.turn_lock import configure_turn_lock, try_acquire_turn_lock

        configure_turn_lock(None)
        self.assertIsInstance(await try_acquire_turn_lock(5), NullTurnLock)


class TestLlmTurnTimeout(unittest.IsolatedAsyncioTestCase):
    async def test_hanging_call_becomes_llm_service_error_is_phrased_for_counselor(self):
        async def hang():
            await asyncio.sleep(10)

        with self.assertRaises(LLMServiceError) as ctx:
            await _bounded_llm(hang(), "Peran B", 0.05)
        self.assertNotIn("Peran", str(ctx.exception))

    async def test_whole_call_including_retry_is_bounded(self):
        async def with_retry():  # dua percobaan berurutan, seperti retry 1x di Peran A/B: total melampaui anggaran
            for _ in range(2):
                await asyncio.sleep(0.2)

        started = time.perf_counter()
        with self.assertRaises(LLMServiceError):
            await _bounded_llm(with_retry(), "Peran A", 0.1)
        self.assertLess(time.perf_counter() - started, 0.35)  # berhenti di anggaran, bukan setelah kedua percobaan

    async def test_fast_call_and_its_own_errors_pass_through(self):
        async def fast():
            return 42

        async def failing():
            raise LLMServiceError("ditolak")

        self.assertEqual(await _bounded_llm(fast(), "Peran A", 1.0), 42)
        with self.assertRaisesRegex(LLMServiceError, "ditolak"):
            await _bounded_llm(failing(), "Peran A", 1.0)

    async def test_hung_role_b_fails_the_turn_with_503_message_and_releases_the_lock(self):
        base = BaseTestCase()
        session = base.get_sample_session()
        settings = MagicMock(STATE_UPDATE_MODE="combined", NOTES_UPDATE_MODE="inline", GREETING_SHORTCUT_ENABLED=False,
                             LLM_TURN_TIMEOUT_S=0.05, DEBUG_INCLUDE_INTERNAL=False)

        async def hang(**_: Any):
            await asyncio.sleep(10)

        lock = MagicMock(conn=None, release=AsyncMock())
        state = ClientState(emotion_type="Cemas", disclosure_level="medium", ambivalence_lean="both")
        with patch("services.simulation.orchestrator.get_settings", return_value=settings), \
             patch("services.simulation.orchestrator.get_latest_client_state", AsyncMock(return_value=session["scenario_snapshot"]["initial_state"])), \
             patch("services.simulation.orchestrator.get_latest_topic_notes", AsyncMock(return_value=[])), \
             patch("services.simulation.orchestrator.get_session_turns", AsyncMock(return_value=[])), \
             patch("services.simulation.orchestrator.update_client_state_llm", AsyncMock(return_value=state)), \
             patch("services.simulation.orchestrator.generate_client_response_llm", hang):
            with self.assertRaises(LLMServiceError) as ctx:
                await process_turn(base.create_mock_connection(), session, "Halo", turn_lock=lock)
        self.assertNotIn("Peran", str(ctx.exception))
        lock.release.assert_awaited_once_with(commit=False)  # giliran tidak tersimpan, lock bebas untuk percobaan ulang

    async def test_hung_role_a_is_bounded_too(self):
        base = BaseTestCase()
        session = base.get_sample_session()
        settings = MagicMock(STATE_UPDATE_MODE="combined", NOTES_UPDATE_MODE="inline", GREETING_SHORTCUT_ENABLED=False,
                             LLM_TURN_TIMEOUT_S=0.05, DEBUG_INCLUDE_INTERNAL=False)

        async def hang(**_: Any):
            await asyncio.sleep(10)

        lock = MagicMock(conn=None, release=AsyncMock())
        with patch("services.simulation.orchestrator.get_settings", return_value=settings), \
             patch("services.simulation.orchestrator.get_latest_client_state", AsyncMock(return_value=session["scenario_snapshot"]["initial_state"])), \
             patch("services.simulation.orchestrator.get_latest_topic_notes", AsyncMock(return_value=[])), \
             patch("services.simulation.orchestrator.get_session_turns", AsyncMock(return_value=[])), \
             patch("services.simulation.orchestrator.update_client_state_llm", hang):
            with self.assertRaisesRegex(LLMServiceError, "tidak merespons"):
                await process_turn(base.create_mock_connection(), session, "Halo", turn_lock=lock)


if __name__ == "__main__":
    unittest.main()
