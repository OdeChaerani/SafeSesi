"""Aturan pembuatan sesi: latihan kelas, ulangi (repeat), dan lanjutkan (continue). DB dan Gemini di-mock."""
from __future__ import annotations

from typing import Any
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from core.errors import FieldError

from api.sessions import create_new_session
from repositories.scenarios import validate_class_access
from repositories.sessions import has_continuation
from schemas.session import CreateSessionRequest
from tests.base import BaseTestCase

STUDENT = 10


class TestCreateSessionRules(BaseTestCase):
    def setUp(self):
        super().setUp()
        self.user = self.get_sample_user(user_id=STUDENT, role="student")
        self.conn = self.create_mock_connection()
        self.snapshot = self.get_sample_snapshot()

    def source(self, **kw: Any) -> dict[str, Any]:
        """Sesi sumber (induk/asal) yang selesai, milik mahasiswa, di kelas 3."""
        base = {
            "id": 50, "student_id": STUDENT, "scenario_id": 1, "class_id": 3, "status": "completed",
            "scenario_snapshot": {**self.snapshot, "persona": {**self.snapshot["persona"], "name": "Snapshot Lama"}},
        }
        return {**base, **kw}

    def create(self, payload: CreateSessionRequest, *, visibility="catalog", source=None, class_access=True, continued=False, locked=False, exhausted=False, sessions_used_up=False):
        async def fake_create_session(**kw: Any) -> dict[str, Any]:
            return {"id": 200, "status": "in_progress", "started_at": "2026-11-21T10:00:00Z", "ended_at": None,
                    "duration_seconds": None, **kw}

        self.mocks = {
            "scenario": AsyncMock(return_value={"id": 1, "visibility": visibility}),
            "source": AsyncMock(return_value=source),
            "access": AsyncMock(return_value=class_access),
            "locked": AsyncMock(return_value=locked),
            "exhausted": AsyncMock(return_value=exhausted),
            "build": AsyncMock(return_value=self.snapshot),
            "create": AsyncMock(side_effect=fake_create_session),
            "state": AsyncMock(return_value=None),
            "notes": AsyncMock(),
            "continued": AsyncMock(return_value=continued),
            "used_up": AsyncMock(return_value=sessions_used_up),
        }
        m = self.mocks
        with patch("services.sessions.start.get_scenario_by_id", m["scenario"]), \
             patch("services.sessions.start.get_session_by_id", m["source"]), \
             patch("services.sessions.start.has_continuation", m["continued"]), \
             patch("services.sessions.start.validate_class_access", m["access"]), \
             patch("services.sessions.start.is_class_scenario_locked", m["locked"]), \
             patch("services.sessions.start.class_attempts_exhausted", m["exhausted"]), \
             patch("services.sessions.start.class_sessions_used_up", m["used_up"]), \
             patch("services.sessions.start.build_scenario_snapshot", m["build"]), \
             patch("services.sessions.start.create_session", m["create"]), \
             patch("services.sessions.start.create_session_topics_from_snapshot", AsyncMock(return_value=[{"id": 1}])), \
             patch("services.sessions.start.save_client_state", m["state"]), \
             patch("services.sessions.start.save_topic_note", AsyncMock()), \
             patch("services.sessions.start.get_latest_client_state", AsyncMock(return_value=None)), \
             patch("services.sessions.start.copy_topic_notes_from_parent", m["notes"]):
            return self.run_async(create_new_session(payload=payload, user=self.user, conn=self.conn))

    def status_of(self, payload: CreateSessionRequest, **kw: Any) -> int:
        with self.assertRaises(FieldError) as ctx:
            self.create(payload, **kw)
        return ctx.exception.status_code

    # --- latihan kelas ---------------------------------------------------------------------

    def test_class_session_requires_active_membership_and_assignment(self):
        payload = CreateSessionRequest(scenario_id=1, class_id=3)
        self.assertEqual(self.status_of(payload, class_access=False), 403)
        self.mocks["create"].assert_not_called()

    def test_class_session_saves_class_id(self):
        res = self.create(CreateSessionRequest(scenario_id=1, class_id=3))
        self.assertEqual(res["class_id"], 3)
        self.mocks["access"].assert_awaited_once_with(self.conn, 1, 3, STUDENT)
        self.assertEqual(self.mocks["create"].call_args.kwargs["class_id"], 3)

    def test_class_session_refused_after_due_date_when_lecturer_locked_it(self):
        self.assertEqual(self.status_of(CreateSessionRequest(scenario_id=1, class_id=3), locked=True), 403)
        self.mocks["locked"].assert_awaited_once_with(self.conn, 1, 3, STUDENT)
        self.mocks["create"].assert_not_called()

    def test_new_class_attempt_refused_when_attempt_limit_is_used_up(self):
        self.assertEqual(self.status_of(CreateSessionRequest(scenario_id=1, class_id=3), exhausted=True), 403)
        self.mocks["exhausted"].assert_awaited_once_with(self.conn, 1, 3, STUDENT)
        self.mocks["create"].assert_not_called()

    def test_repeat_of_class_session_also_counts_as_new_attempt(self):
        payload = CreateSessionRequest(scenario_id=1, mode="repeat", repeat_of_session_id=50)
        self.assertEqual(self.status_of(payload, source=self.source(class_id=3, status="completed"), exhausted=True), 403)

    def test_continue_never_checks_attempt_limit(self):
        payload = CreateSessionRequest(scenario_id=1, mode="continue", parent_session_id=50)
        self.create(payload, source=self.source(class_id=3, status="completed"), exhausted=True)
        self.mocks["exhausted"].assert_not_called()

    def test_independent_practice_has_no_attempt_limit(self):
        self.create(CreateSessionRequest(scenario_id=1), exhausted=True)
        self.mocks["exhausted"].assert_not_called()

    def test_independent_practice_never_checks_due_date(self):
        self.create(CreateSessionRequest(scenario_id=1))
        self.mocks["locked"].assert_not_called()

    def test_class_scenario_not_allowed_as_independent_practice(self):
        # skenario khusus kelas tidak boleh dilatih mandiri (tanpa class_id)
        self.assertEqual(self.status_of(CreateSessionRequest(scenario_id=1), visibility="class"), 403)

    def test_membership_query_ignores_removed_members(self):
        self.conn.fetchrow.return_value = None
        self.assertFalse(self.run_async(validate_class_access(self.conn, 1, 3, STUDENT)))
        sql = self.conn.fetchrow.call_args.args[0]
        self.assertIn("cm.deleted_at IS NULL", sql)
        self.assertIn("cm.user_id = $3", sql)

    # --- lanjutkan -------------------------------------------------------------------------

    def cont(self, **kw: Any) -> CreateSessionRequest:
        return CreateSessionRequest(scenario_id=1, mode="continue", parent_session_id=50, **kw)

    def test_continue_other_students_session_forbidden(self):
        self.assertEqual(self.status_of(self.cont(), source=self.source(student_id=99)), 403)

    def test_continue_unfinished_session_rejected(self):
        self.assertEqual(self.status_of(self.cont(), source=self.source(status="in_progress")), 400)

    def test_continue_with_different_scenario_rejected(self):
        self.assertEqual(self.status_of(self.cont(), source=self.source(scenario_id=2)), 400)

    def test_continue_missing_parent_404(self):
        self.assertEqual(self.status_of(self.cont(), source=None), 404)

    def test_continue_requires_parent_id(self):
        self.assertEqual(self.status_of(CreateSessionRequest(scenario_id=1, mode="continue")), 400)

    def test_continue_follows_parent_class_and_snapshot(self):
        res = self.create(self.cont(), source=self.source())
        self.assertEqual((res["class_id"], res["parent_session_id"]), (3, 50))
        self.mocks["access"].assert_awaited_once_with(self.conn, 1, 3, STUDENT)  # akses kelas dicek ulang
        self.mocks["build"].assert_not_called()  # versi skenario sesi pertama, bukan versi terbaru
        self.assertEqual(self.mocks["create"].call_args.kwargs["scenario_snapshot"]["persona"]["name"], "Snapshot Lama")
        self.mocks["notes"].assert_awaited_once_with(self.conn, 50, 200)

    def test_continue_of_independent_session_stays_independent(self):
        res = self.create(self.cont(), source=self.source(class_id=None))
        self.assertIsNone(res["class_id"])
        self.mocks["access"].assert_not_called()

    def test_continue_class_id_mismatch_rejected(self):
        self.assertEqual(self.status_of(self.cont(class_id=4), source=self.source()), 400)
        # sesi mandiri tidak boleh "dipindahkan" ke kelas lewat permintaan
        self.assertEqual(self.status_of(self.cont(class_id=4), source=self.source(class_id=None)), 400)

    def test_continue_class_session_after_membership_removed(self):
        self.assertEqual(self.status_of(self.cont(), source=self.source(), class_access=False), 403)

    def test_continue_session_that_already_has_continuation_rejected(self):
        self.assertEqual(self.status_of(self.cont(), source=self.source(), continued=True), 409)
        self.mocks["continued"].assert_awaited_once_with(self.conn, 50)
        self.mocks["create"].assert_not_called()

    def test_continue_refused_when_lecturer_session_count_is_used_up(self):
        self.assertEqual(self.status_of(self.cont(), source=self.source(), sessions_used_up=True), 409)
        self.mocks["used_up"].assert_awaited_once_with(self.conn, 1, 3, 50)
        self.mocks["create"].assert_not_called()

    def test_independent_continue_has_no_session_count_limit(self):
        self.create(self.cont(), source=self.source(class_id=None), sessions_used_up=True)
        self.mocks["used_up"].assert_not_called()

    def test_repeat_never_checks_session_count_limit(self):
        self.create(self.rep(), source=self.source(), sessions_used_up=True)
        self.mocks["used_up"].assert_not_called()

    def test_session_chain_query_counts_only_live_sessions_against_required_sessions(self):
        from repositories.scenarios import class_sessions_used_up
        self.conn.fetchval.return_value = True
        self.assertTrue(self.run_async(class_sessions_used_up(self.conn, 1, 3, 50)))
        sql = self.conn.fetchval.call_args.args[0]
        self.assertIn("deleted_at IS NULL", sql)
        self.assertIn("cs.required_sessions", sql)

    def test_repeat_allowed_even_if_origin_was_continued(self):
        self.create(self.rep(), source=self.source(), continued=True)
        self.mocks["continued"].assert_not_called()

    def test_has_continuation_locks_parent_and_ignores_deleted(self):
        self.conn.fetchval.return_value = True
        self.assertTrue(self.run_async(has_continuation(self.conn, 50)))
        self.assertIn("FOR UPDATE", self.conn.execute.call_args.args[0])
        self.assertIn("deleted_at IS NULL", self.conn.fetchval.call_args.args[0])

    # --- ulangi ----------------------------------------------------------------------------

    def rep(self, **kw: Any) -> CreateSessionRequest:
        return CreateSessionRequest(scenario_id=1, mode="repeat", repeat_of_session_id=50, **kw)

    def test_repeat_copies_class_without_parent_and_starts_from_initial_state(self):
        res = self.create(self.rep(), source=self.source(status="in_progress"))  # tidak wajib selesai
        self.assertEqual((res["class_id"], res["parent_session_id"]), (3, None))
        self.mocks["build"].assert_awaited_once()  # snapshot terbaru dari skenario
        self.mocks["notes"].assert_not_called()
        self.mocks["state"].assert_awaited_once_with(self.conn, 200, turn_id=None, state=self.snapshot["initial_state"])

    def test_repeat_of_other_students_session_forbidden(self):
        self.assertEqual(self.status_of(self.rep(), source=self.source(student_id=99)), 403)

    def test_repeat_with_different_scenario_rejected(self):
        self.assertEqual(self.status_of(self.rep(), source=self.source(scenario_id=2)), 400)

    def test_repeat_class_mismatch_rejected(self):
        self.assertEqual(self.status_of(self.rep(class_id=4), source=self.source()), 400)

    def test_repeat_without_origin_behaves_like_new(self):
        res = self.create(CreateSessionRequest(scenario_id=1, mode="repeat"))
        self.assertEqual((res["class_id"], res["parent_session_id"]), (None, None))
        self.mocks["source"].assert_not_called()
