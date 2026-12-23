"""Area dosen: tinjauan (nilai 0-100 + catatan per dosen), akses, daftar sesi, dan progres kelas. DB di-mock."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from core.errors import FieldError
from pydantic import ValidationError

from api.deps import require_role
from api.lecturer import class_detail
from services.lecturer.classes import class_recap, mean
from api.reviews import get_reviews, put_review, remove_review
from repositories.lecturer.overview import get_class_progress, get_class_recap_rows, list_review_sessions
from repositories.lecturer.reviews import delete_review, find_other_graded_session, upsert_review
from schemas.lecturer.overview import ReviewRequest
from tests.base import BaseTestCase

NOW = datetime(2026, 12, 4, tzinfo=timezone.utc)
STUDENT, LECTURER, COLLEAGUE = 10, 20, 21


def class_session(**kw: Any) -> dict[str, Any]:
    return {"id": 5, "student_id": STUDENT, "class_id": 3, "status": "completed", **kw}


def row(reviewer_id: int, note: str | None, score: int = 80) -> dict[str, Any]:
    return {"reviewer_id": reviewer_id, "reviewer_name": f"Dosen {reviewer_id}", "score": score, "note": note, "reviewed_at": NOW, "updated_at": NOW}


class TestReviewEndpoints(BaseTestCase):
    def setUp(self):
        self.conn = self.create_mock_connection()
        self.lecturer = self.get_sample_user(user_id=LECTURER, role="lecturer")
        self.student = self.get_sample_user(user_id=STUDENT)
        self.upsert = AsyncMock(return_value=True)
        self.delete = AsyncMock(return_value=True)
        self.elsewhere = AsyncMock(return_value=None)

    def call(self, coro_factory, *, session: dict[str, Any] | None = None, manages: bool = True, rows=()):
        with patch("api.reviews.get_session_by_id", AsyncMock(return_value=session or class_session())), \
             patch("api.deps.lecturer_manages_session", AsyncMock(return_value=manages)), \
             patch("services.lecturer.reviews.list_reviews", AsyncMock(return_value=list(rows))), \
             patch("services.lecturer.reviews.get_session_student", AsyncMock(return_value={"name": "M", "npm": "1", "class_name": "K"})), \
             patch("services.lecturer.reviews.find_other_graded_session", self.elsewhere), \
             patch("services.lecturer.reviews.upsert_review", self.upsert), \
             patch("services.lecturer.reviews.delete_review", self.delete):
            return self.run_async(coro_factory())

    def put(self, user=None, note: str | None = "Bagus", score: int = 80, **kw: Any):
        return self.call(lambda: put_review(5, ReviewRequest(note=note, score=score), user=user or self.lecturer, conn=self.conn), **kw)

    def assert_status(self, code: int, fn) -> None:
        with self.assertRaises((HTTPException, FieldError)) as ctx:
            fn()
        self.assertEqual(ctx.exception.status_code, code)

    def test_class_lecturer_marks_without_requiring_evaluation(self):
        self.put(note=None, score=75)  # catatan opsional; tidak ada pemeriksaan evaluasi sama sekali
        self.upsert.assert_awaited_once_with(self.conn, 5, LECTURER, None, 75)

    def test_second_graded_session_of_same_task_is_refused_with_409(self):
        self.upsert.return_value = False  # dosen ini sudah menilai sesi lain dari tugas yang sama
        self.assert_status(409, lambda: self.put())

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

    def test_student_sees_scores_and_notes_of_own_session_with_average(self):
        rows = [row(LECTURER, "Catatan A", 90), row(COLLEAGUE, None, 71)]
        res = self.call(lambda: get_reviews(5, user=self.student, conn=self.conn), rows=rows)
        self.assertEqual([(r["reviewer_id"], r["score"]) for r in res["reviews"]], [(LECTURER, 90), (COLLEAGUE, 71)])
        self.assertEqual(res["score_average"], 80.5)
        self.assertNotIn("student", res)
        self.assertNotIn("graded_elsewhere", res)
        other = self.get_sample_user(user_id=99)
        self.assert_status(403, lambda: self.call(lambda: get_reviews(5, user=other, conn=self.conn), rows=rows))

    def test_no_reviews_means_no_average(self):
        res = self.call(lambda: get_reviews(5, user=self.student, conn=self.conn), rows=[])
        self.assertEqual((res["reviews"], res["score_average"]), ([], None))

    def test_lecturer_sees_all_rows_with_own_marked(self):
        res = self.call(lambda: get_reviews(5, user=self.lecturer, conn=self.conn), rows=[row(LECTURER, None), row(COLLEAGUE, "x")])
        self.assertEqual([r["is_mine"] for r in res["reviews"]], [True, False])

    def test_lecturer_is_told_which_other_session_of_the_task_is_graded(self):
        self.elsewhere.return_value = {"session_id": 4, "score": 85}
        res = self.call(lambda: get_reviews(5, user=self.lecturer, conn=self.conn), rows=[])
        self.assertEqual(res["graded_elsewhere"], {"session_id": 4, "score": 85})
        self.elsewhere.assert_awaited_once_with(self.conn, 5, LECTURER)

    def test_note_trimmed_blank_is_null_and_limit_enforced(self):
        self.assertIsNone(ReviewRequest(score=1, note="   ").note)
        self.assertEqual(ReviewRequest(score=1, note="  a  ").note, "a")
        self.assertEqual(len(ReviewRequest(score=1, note="x" * 2000).note), 2000)
        with self.assertRaises(ValidationError):
            ReviewRequest(score=1, note="x" * 2001)

    def test_score_is_required_and_within_0_to_100(self):
        for ok in (0, 100, 57):
            self.assertEqual(ReviewRequest(score=ok).score, ok)
        for bad in (-1, 101):
            with self.assertRaises(ValidationError):
                ReviewRequest(score=bad)
        with self.assertRaises(ValidationError):
            ReviewRequest(note="tanpa nilai")
        with self.assertRaises(ValidationError):
            ReviewRequest(score=None)


class TestReviewQueries(BaseTestCase):
    def setUp(self):
        self.conn = self.create_mock_connection()

    def test_upsert_is_per_lecturer_keeps_reviewed_at_and_blocks_second_graded_session_of_task(self):
        self.conn.fetchval.return_value = 1
        self.assertTrue(self.run_async(upsert_review(self.conn, 5, LECTURER, "x", 80)))
        sql = self.conn.fetchval.call_args.args[0]
        self.assertIn("ON CONFLICT (session_id, reviewer_id) DO UPDATE SET note = EXCLUDED.note, score = EXCLUDED.score", sql)
        self.assertNotIn("reviewed_at", sql)
        self.assertIn("WHERE NOT EXISTS", sql)  # sesi lain dari mahasiswa+kelas+skenario yang sama
        for column in ("student_id", "class_id", "scenario_id"):
            self.assertIn(f"s.{column} = cur.{column}", sql)
        self.assertEqual(self.conn.fetchval.call_args.args[1:], (5, LECTURER, "x", 80))

    def test_upsert_returns_false_when_another_session_of_the_task_is_graded(self):
        self.conn.fetchval.return_value = None
        self.assertFalse(self.run_async(upsert_review(self.conn, 5, LECTURER, None, 80)))

    def test_other_graded_session_is_scoped_to_this_reviewer(self):
        self.conn.fetchrow.return_value = {"session_id": 4, "score": 85}
        self.assertEqual(self.run_async(find_other_graded_session(self.conn, 5, LECTURER)), {"session_id": 4, "score": 85})
        self.assertIn("r.reviewer_id = $2 AND r.session_id <> $1", self.conn.fetchrow.call_args.args[0])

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
        with patch("services.lecturer.classes.get_class", AsyncMock(return_value={"id": 3} if exists else None)), \
             patch("services.lecturer.classes.get_managed_class", AsyncMock(return_value=None if not managed else {"id": 3})), \
             patch("services.lecturer.classes.get_class_progress", AsyncMock(return_value={"scenarios": [], "students": []})):
            try:
                self.run_async(class_detail(3, user=self.get_sample_user(role="lecturer"), conn=self.create_mock_connection()))
            except FieldError as exc:
                return exc.status_code
        return 200

    def test_404_403_200(self):
        self.assertEqual(self.call(False, False), 404)
        self.assertEqual(self.call(True, False), 403)
        self.assertEqual(self.call(True, True), 200)


class TestClassRecap(BaseTestCase):
    """Rekap nilai kelas: rata-rata dan nilai tiap dosen per mahasiswa dan latihan."""

    PROGRESS = {
        "scenarios": [{"id": 1, "title": "A"}, {"id": 2, "title": "B"}],
        "students": [
            {"user_id": STUDENT, "name": "M", "npm": "1", "photo_v": None,
             "progress": [{"scenario_id": 1, "status": "completed"}, {"scenario_id": 2, "status": "in_progress"}]},
            {"user_id": 11, "name": "N", "npm": "2", "photo_v": None,
             "progress": [{"scenario_id": 1, "status": "not_started"}, {"scenario_id": 2, "status": "not_started"}]},
        ],
    }

    def recap(self, scores, counts=()):
        with patch("services.lecturer.classes.get_class", AsyncMock(return_value={"id": 3})), \
             patch("services.lecturer.classes.get_managed_class", AsyncMock(return_value={"id": 3, "name": "K", "academic_year": "2026/2027"})), \
             patch("services.lecturer.classes.get_class_progress", AsyncMock(return_value=self.PROGRESS)), \
             patch("services.lecturer.classes.get_class_recap_rows", AsyncMock(return_value=(list(counts), list(scores)))):
            return self.run_async(class_recap(self.create_mock_connection(), 3, LECTURER))

    @staticmethod
    def score(student, scenario, reviewer, value):
        return {"student_id": student, "scenario_id": scenario, "reviewer_id": reviewer, "reviewer_name": f"Dosen {reviewer}", "score": value}

    def test_average_per_cell_and_per_student_ignores_ungraded_scenarios(self):
        res = self.recap([self.score(STUDENT, 1, LECTURER, 80), self.score(STUDENT, 1, COLLEAGUE, 91)],
                         counts=[{"student_id": STUDENT, "scenario_id": 1, "session_count": 2}])
        first, second = res["students"]
        self.assertEqual([c["average"] for c in first["cells"]], [85.5, None])  # latihan 2 belum dinilai: bukan 0
        self.assertEqual(first["average"], 85.5)
        self.assertEqual([c["session_count"] for c in first["cells"]], [2, 0])
        self.assertEqual([c["status"] for c in first["cells"]], ["completed", "in_progress"])
        self.assertEqual({s["reviewer_id"] for s in first["cells"][0]["scores"]}, {LECTURER, COLLEAGUE})
        self.assertIsNone(second["average"])
        self.assertEqual([r["id"] for r in res["reviewers"]], [LECTURER, COLLEAGUE])
        self.assertEqual((res["class_name"], [s["id"] for s in res["scenarios"]]), ("K", [1, 2]))

    def test_scores_of_students_who_left_or_removed_scenarios_are_ignored(self):
        res = self.recap([self.score(99, 1, LECTURER, 50), self.score(STUDENT, 7, LECTURER, 60)])
        self.assertEqual(res["reviewers"], [])
        self.assertIsNone(res["students"][0]["average"])

    def test_mean_rounds_half_up_to_one_decimal(self):
        self.assertEqual(mean([1] + [2] * 19), 2.0)  # 1,95 -> 2,0 (bukan 1,9)
        self.assertEqual(mean([80, 91]), 85.5)
        self.assertIsNone(mean([]))

    def test_recap_queries_are_scoped_to_visible_sessions_of_the_class(self):
        conn = self.create_mock_connection()
        conn.fetch.side_effect = [[], []]
        self.run_async(get_class_recap_rows(conn, 3))
        for call in conn.fetch.call_args_list:
            sql = call.args[0]
            self.assertIn("se.class_id = $1", sql)
            self.assertIn("se.deleted_at IS NULL", sql)
            self.assertEqual(call.args[1:], (3,))

    def test_student_filter_is_a_parameter(self):
        conn = self.create_mock_connection()
        conn.fetch.return_value = []
        self.run_async(list_review_sessions(conn, LECTURER, class_id=3, student_id=10))
        sql, args = conn.fetch.call_args.args[0], conn.fetch.call_args.args[1:]
        self.assertIn("se.student_id = $3", sql)
        self.assertEqual(args, (LECTURER, 3, 10, 20, 0))
