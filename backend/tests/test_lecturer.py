"""Area dosen: tinjauan (tag + catatan per dosen), akses, daftar sesi, dan progres kelas. DB di-mock."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from pydantic import ValidationError

from api.deps import require_role
from api.lecturer import class_detail
from api.reviews import get_reviews, put_review, remove_review
from repositories.lecturer import get_class_progress, list_review_sessions
from repositories.reviews import delete_review, upsert_review
from schemas.lecturer import ReviewRequest
from tests.base import BaseTestCase

NOW = datetime(2026, 12, 4, tzinfo=timezone.utc)
STUDENT, LECTURER, COLLEAGUE = 10, 20, 21


def class_session(**kw: Any) -> dict[str, Any]:
    return {"id": 5, "student_id": STUDENT, "class_id": 3, "status": "completed", **kw}


def row(reviewer_id: int, note: str | None) -> dict[str, Any]:
    return {"reviewer_id": reviewer_id, "reviewer_name": f"Dosen {reviewer_id}", "note": note, "reviewed_at": NOW, "updated_at": NOW}


class TestReviewEndpoints(BaseTestCase):
    def setUp(self):
        self.conn = self.create_mock_connection()
        self.lecturer = self.get_sample_user(user_id=LECTURER, role="lecturer")
        self.student = self.get_sample_user(user_id=STUDENT)
        self.upsert = AsyncMock()
        self.delete = AsyncMock(return_value=True)

    def call(self, coro_factory, *, session: dict[str, Any] | None = None, manages: bool = True, rows=()):
        with patch("api.reviews.get_session_by_id", AsyncMock(return_value=session or class_session())), \
             patch("api.deps.lecturer_manages_session", AsyncMock(return_value=manages)), \
             patch("api.reviews.list_reviews", AsyncMock(return_value=list(rows))), \
             patch("api.reviews.get_session_student", AsyncMock(return_value={"name": "M", "npm": "1", "class_name": "K"})), \
             patch("api.reviews.upsert_review", self.upsert), \
             patch("api.reviews.delete_review", self.delete):
            return self.run_async(coro_factory())

    def put(self, user=None, note: str | None = "Bagus", **kw: Any):
        return self.call(lambda: put_review(5, ReviewRequest(note=note), user=user or self.lecturer, conn=self.conn), **kw)

    def assert_status(self, code: int, fn) -> None:
        with self.assertRaises(HTTPException) as ctx:
            fn()
        self.assertEqual(ctx.exception.status_code, code)

    def test_class_lecturer_marks_without_requiring_evaluation(self):
        self.put(note=None)  # tidak ada pemeriksaan evaluasi sama sekali
        self.upsert.assert_awaited_once_with(self.conn, 5, LECTURER, None)

    def test_marking_refused_for_outsiders_independent_and_unfinished_sessions(self):
        self.assert_status(403, lambda: self.put(manages=False))
        self.assert_status(403, lambda: self.put(session=class_session(class_id=None)))
        self.assert_status(403, lambda: self.put(session=class_session(status="in_progress")))
        self.upsert.assert_not_called()

    def test_only_lecturers_may_write(self):
        check = require_role("lecturer")
        for role in ("student", "admin"):
            self.assert_status(403, lambda: self.run_async(check(user=self.get_sample_user(role=role))))

    def test_delete_removes_only_own_row_and_404_when_none(self):
        self.call(lambda: remove_review(5, user=self.lecturer, conn=self.conn))
        self.delete.assert_awaited_once_with(self.conn, 5, LECTURER)
        self.delete.return_value = False
        self.assert_status(404, lambda: self.call(lambda: remove_review(5, user=self.lecturer, conn=self.conn)))

    def test_student_sees_only_filled_notes_of_own_session(self):
        rows = [row(LECTURER, "Catatan A"), row(COLLEAGUE, None)]
        res = self.call(lambda: get_reviews(5, user=self.student, conn=self.conn), rows=rows)
        self.assertEqual([r["reviewer_id"] for r in res["reviews"]], [LECTURER])
        self.assertNotIn("student", res)
        other = self.get_sample_user(user_id=99)
        self.assert_status(403, lambda: self.call(lambda: get_reviews(5, user=other, conn=self.conn), rows=rows))

    def test_lecturer_sees_all_rows_with_own_marked(self):
        res = self.call(lambda: get_reviews(5, user=self.lecturer, conn=self.conn), rows=[row(LECTURER, None), row(COLLEAGUE, "x")])
        self.assertEqual([r["is_mine"] for r in res["reviews"]], [True, False])

    def test_note_trimmed_blank_is_null_and_limit_enforced(self):
        self.assertIsNone(ReviewRequest(note="   ").note)
        self.assertEqual(ReviewRequest(note="  a  ").note, "a")
        self.assertEqual(len(ReviewRequest(note="x" * 2000).note), 2000)
        with self.assertRaises(ValidationError):
            ReviewRequest(note="x" * 2001)


class TestReviewQueries(BaseTestCase):
    def setUp(self):
        self.conn = self.create_mock_connection()

    def test_upsert_is_per_lecturer_and_keeps_reviewed_at(self):
        self.run_async(upsert_review(self.conn, 5, LECTURER, "x"))
        sql = self.conn.execute.call_args.args[0]
        self.assertIn("ON CONFLICT (session_id, reviewer_id) DO UPDATE SET note", sql)
        self.assertNotIn("reviewed_at", sql)

    def test_delete_is_scoped_to_reviewer(self):
        self.conn.fetchval.return_value = None
        self.assertFalse(self.run_async(delete_review(self.conn, 5, LECTURER)))
        self.assertIn("reviewer_id = $2", self.conn.fetchval.call_args.args[0])

    def sessions_sql(self, **kw: Any) -> tuple[str, tuple]:
        self.conn.fetch.return_value = []
        self.run_async(list_review_sessions(self.conn, LECTURER, **kw))
        return self.conn.fetch.call_args.args[0], self.conn.fetch.call_args.args[1:]

    def test_list_only_completed_active_sessions_of_managed_classes(self):
        sql, args = self.sessions_sql()
        for fragment in ("se.status = 'completed'", "se.deleted_at IS NULL", "lm.user_id = $1", "cl.deleted_at IS NULL"):
            self.assertIn(fragment, sql)
        self.assertEqual(args, (LECTURER, 20, 0))

    def test_pending_is_per_lecturer_and_incomplete_includes_missing_evaluation(self):
        sql, _ = self.sessions_sql(review="pending", evaluation="incomplete")
        self.assertIn("NOT EXISTS (SELECT 1 FROM session_reviews r WHERE r.session_id = se.id AND r.reviewer_id = $1)", sql)
        self.assertIn("COALESCE(ev.status, 'none') <> 'completed'", sql)

    def test_filters_are_parameters_and_wildcards_escaped(self):
        sql, args = self.sessions_sql(class_id=3, scenario_id=1, q=" 50%_a ", limit=10, offset=20)
        self.assertEqual(args, (LECTURER, 3, 1, "%50\\%\\_a%", 10, 20))
        self.assertNotIn("50", sql)

    def test_class_progress_per_student_and_scenario(self):
        self.conn.fetch.side_effect = [
            [{"id": 1, "title": "A", "due_at": None, "lock_after_due": False},
             {"id": 2, "title": "B", "due_at": None, "lock_after_due": False}],
            [{"user_id": STUDENT, "name": "M", "npm": "1"}, {"user_id": 11, "name": "N", "npm": "2"}],
            [{"student_id": STUDENT, "scenario_id": 1, "completed": True},
             {"student_id": STUDENT, "scenario_id": 2, "completed": False}],
        ]
        res = self.run_async(get_class_progress(self.conn, 3, LECTURER))
        first = self.conn.fetch.call_args_list[0].args
        self.assertIn("r.reviewer_id = $1", first[0])  # perlu tinjauan menurut dosen pemanggil
        self.assertEqual(first[1:], (LECTURER, 3))
        self.assertEqual([c["status"] for c in res["students"][0]["progress"]], ["completed", "in_progress"])
        self.assertEqual([c["status"] for c in res["students"][1]["progress"]], ["not_started", "not_started"])


class TestClassDetailAccess(BaseTestCase):
    def call(self, exists: bool, managed: bool) -> int:
        with patch("api.lecturer.get_class", AsyncMock(return_value={"id": 3} if exists else None)), \
             patch("api.lecturer.get_managed_class", AsyncMock(return_value=None if not managed else {"id": 3})), \
             patch("api.lecturer.get_class_progress", AsyncMock(return_value={"scenarios": [], "students": []})):
            try:
                self.run_async(class_detail(3, user=self.get_sample_user(role="lecturer"), conn=self.create_mock_connection()))
            except HTTPException as exc:
                return exc.status_code
        return 200

    def test_404_403_200(self):
        self.assertEqual(self.call(False, False), 404)
        self.assertEqual(self.call(True, False), 403)
        self.assertEqual(self.call(True, True), 200)
