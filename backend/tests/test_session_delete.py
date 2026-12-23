"""Menghapus riwayat latihan mandiri: aturan siapa dan apa yang boleh dihapus. DB di-mock."""
from __future__ import annotations

from typing import Any
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException

from core.errors import FieldError
from services.sessions import delete as sd
from tests.base import BaseTestCase

STUDENT = 10


def row(session_id: int, **kw: Any) -> dict[str, Any]:
    return {"id": session_id, "student_id": STUDENT, "class_id": None, "status": "completed", **kw}


class TestDeleteSessions(BaseTestCase):
    def setUp(self):
        super().setUp()
        self.user = self.get_sample_user(user_id=STUDENT, role="student")
        self.conn = self.create_mock_connection()

    def run_delete(self, fn, arg, *, session=None, chain=(), scenario=(), continued=False):
        self.soft = AsyncMock(return_value=len(chain) or 1)
        with patch.object(sd, "get_session_by_id", AsyncMock(return_value=session)), \
             patch.object(sd, "attempt_sessions", AsyncMock(return_value=list(chain))), \
             patch.object(sd, "independent_sessions_of_scenario", AsyncMock(return_value=list(scenario))), \
             patch.object(sd, "has_continuation", AsyncMock(return_value=continued)), \
             patch.object(sd, "soft_delete_sessions", self.soft):
            return self.run_async(fn(self.conn, arg, self.user))

    def status_of(self, fn, arg, **kw) -> int:
        with self.assertRaises((FieldError, HTTPException)) as ctx:
            self.run_delete(fn, arg, **kw)
        self.soft.assert_not_called()
        return getattr(ctx.exception, "status_code")

    def test_delete_one_session_marks_it_deleted(self):
        self.run_delete(sd.delete_session, 5, session=row(5))
        self.soft.assert_awaited_once_with(self.conn, [5])

    def test_missing_session_is_404(self):
        self.assertEqual(self.status_of(sd.delete_session, 5, session=None), 404)

    def test_other_students_session_is_forbidden(self):
        self.assertEqual(self.status_of(sd.delete_session, 5, session=row(5, student_id=99)), 403)

    def test_class_session_cannot_be_deleted(self):
        self.assertEqual(self.status_of(sd.delete_session, 5, session=row(5, class_id=3)), 403)

    def test_unfinished_session_cannot_be_deleted(self):
        self.assertEqual(self.status_of(sd.delete_session, 5, session=row(5, status="in_progress")), 409)

    def test_session_with_continuation_must_go_with_its_attempt(self):
        self.assertEqual(self.status_of(sd.delete_session, 5, session=row(5), continued=True), 409)

    def test_delete_attempt_removes_whole_chain(self):
        self.run_delete(sd.delete_attempt, 6, session=row(6), chain=[row(5), row(6), row(7)])
        self.soft.assert_awaited_once_with(self.conn, [5, 6, 7])

    def test_attempt_with_unfinished_session_is_rejected(self):
        chain = [row(5), row(6, status="in_progress")]
        self.assertEqual(self.status_of(sd.delete_attempt, 6, session=row(6), chain=chain), 409)

    def test_attempt_touching_class_session_is_rejected(self):
        self.assertEqual(self.status_of(sd.delete_attempt, 6, session=row(6), chain=[row(5, class_id=3)]), 403)

    def test_delete_client_history_removes_all_independent_sessions(self):
        self.run_delete(sd.delete_client_history, 1, scenario=[row(1), row(2), row(3)])
        self.soft.assert_awaited_once_with(self.conn, [1, 2, 3])

    def test_client_history_without_sessions_is_404(self):
        self.assertEqual(self.status_of(sd.delete_client_history, 1, scenario=[]), 404)

    def test_client_history_with_unfinished_session_is_rejected(self):
        self.assertEqual(self.status_of(sd.delete_client_history, 1, scenario=[row(1), row(2, status="in_progress")]), 409)
