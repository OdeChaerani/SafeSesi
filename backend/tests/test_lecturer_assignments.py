"""Penugasan latihan kelas: akses, tenggat, duplikat, dan penghapusan. Tanpa database."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import asyncpg
from core.errors import FieldError
from pydantic import ValidationError

from api.lecturer import assign, change_due, give_override, give_overrides, overrides, revoke_override, unassign
from repositories.lecturer.assignments import DELETE_SQL, INSERT_SQL, UPDATE_SQL
from repositories.lecturer.overrides import DELETE_SQL as OVERRIDE_DELETE_SQL, UPSERT_SQL as OVERRIDE_UPSERT_SQL
from schemas.lecturer.assignment import AssignmentInput, BulkOverrideInput, DueInput, OverrideInput
from tests.base import BaseTestCase

LECTURER = {"id": 5, "role": "lecturer", "name": "D"}
FUTURE = datetime.now(timezone.utc) + timedelta(days=7)
PAST = datetime.now(timezone.utc) - timedelta(days=7)
RULES = {"required_sessions": 1}


class AssignmentTest(BaseTestCase):
    def call(self, endpoint, conn, *args, managed=True):
        with patch("services.lecturer.classes.get_class", AsyncMock(return_value={"id": 1})), \
             patch("services.lecturer.classes.get_managed_class", AsyncMock(return_value={"id": 1} if managed else None)):
            try:
                self.run_async(endpoint(1, *args, user=LECTURER, conn=conn))
                return 204
            except FieldError as exc:
                return exc.status_code

    def written(self, conn):
        return [c.args[0] for c in conn.execute.call_args_list]

    def test_lock_needs_due_and_naive_time_rejected(self):
        for bad in ({"lock_after_due": True}, {"due_at": "2030-01-01T10:00:00"}):
            with self.assertRaises(ValidationError):
                DueInput(**RULES, **bad)

    def test_session_rule_is_required_and_bounded(self):
        for bad in ({}, {"required_sessions": 0}, {"required_sessions": 6}):
            with self.assertRaises(ValidationError):
                DueInput(**bad)
        self.assertEqual(DueInput(required_sessions=5).required_sessions, 5)

    def test_session_rule_is_written(self):
        conn = self.create_mock_connection()
        conn.fetchval.return_value = 3
        rules = {"required_sessions": 2}
        self.assertEqual(self.call(assign, conn, AssignmentInput(**rules, scenario_id=3)), 204)
        self.assertEqual(conn.execute.call_args.args[-1], 2)
        conn.fetchrow.return_value = {"due_at": None}
        self.assertEqual(self.call(change_due, conn, 3, DueInput(**rules)), 204)
        self.assertEqual(conn.execute.call_args.args[-1], 2)

    def test_assign_rules(self):
        conn = self.create_mock_connection()
        conn.fetchval.return_value = 3
        self.assertEqual(self.call(assign, conn, AssignmentInput(**RULES, scenario_id=3), managed=False), 403)
        self.assertEqual(self.call(assign, conn, AssignmentInput(**RULES, scenario_id=3, due_at=PAST)), 422)
        self.assertEqual(self.written(conn), [])
        self.assertEqual(self.call(assign, conn, AssignmentInput(**RULES, scenario_id=3, due_at=FUTURE)), 204)
        self.assertEqual(self.written(conn), [INSERT_SQL])
        conn.execute.side_effect = asyncpg.UniqueViolationError()
        self.assertEqual(self.call(assign, conn, AssignmentInput(**RULES, scenario_id=3)), 409)

    def test_scenario_of_other_lecturer_is_404(self):
        conn = self.create_mock_connection()
        conn.fetchval.return_value = None
        self.assertEqual(self.call(assign, conn, AssignmentInput(**RULES, scenario_id=3)), 404)
        self.assertEqual(conn.fetchval.call_args.args[1:], (LECTURER["id"], 3))
        self.assertEqual(self.written(conn), [])

    def test_past_due_may_stay_but_not_be_set(self):
        conn = self.create_mock_connection()
        conn.fetchrow.return_value = {"due_at": PAST}
        self.assertEqual(self.call(change_due, conn, 3, DueInput(**RULES, due_at=PAST - timedelta(days=1))), 422)
        self.assertEqual(self.written(conn), [])
        self.assertEqual(self.call(change_due, conn, 3, DueInput(**RULES, due_at=PAST, lock_after_due=True)), 204)
        self.assertEqual(self.written(conn), [UPDATE_SQL])

    def test_unassign_refused_when_sessions_exist(self):
        conn = self.create_mock_connection()
        conn.fetchrow.return_value = {"due_at": None}
        conn.fetchval.return_value = True
        self.assertEqual(self.call(unassign, conn, 3), 409)
        self.assertEqual(self.written(conn), [])
        conn.fetchval.return_value = False
        self.assertEqual(self.call(unassign, conn, 3), 204)
        self.assertEqual(self.written(conn), [DELETE_SQL])
        conn.fetchrow.return_value = None
        self.assertEqual(self.call(unassign, conn, 3), 404)


class OverrideTest(BaseTestCase):
    """Pengaturan khusus per mahasiswa: hanya dosen kelas itu, hanya mahasiswa anggota aktif, tenggat harus di masa depan."""

    call = AssignmentTest.call
    written = AssignmentTest.written

    def give(self, conn, payload, **kw):
        return self.call(give_override, conn, 3, 77, payload, **kw)

    def test_needs_at_least_one_value_and_trims_reason(self):
        for bad in ({}, {"reason": "internet putus"}, {"max_attempts": 0}, {"max_attempts": 6}, {"due_at": "2030-01-01T10:00:00"}):
            with self.assertRaises(ValidationError):
                OverrideInput(**bad)
        self.assertIsNone(OverrideInput(max_attempts=2, reason="   ").reason)
        self.assertEqual(OverrideInput(max_attempts=2, reason=" internet putus ").reason, "internet putus")

    def test_given_to_active_student_of_managed_class(self):
        conn = self.create_mock_connection()
        conn.fetchrow.return_value = {"due_at": None}  # penugasan ada, belum ada pengaturan khusus
        conn.fetchval.return_value = 1  # mahasiswa anggota aktif
        self.assertEqual(self.give(conn, OverrideInput(max_attempts=3, reason="internet putus"), managed=False), 403)
        self.assertEqual(self.written(conn), [])
        self.assertEqual(self.give(conn, OverrideInput(due_at=FUTURE, max_attempts=3, reason="internet putus")), 204)
        self.assertEqual(self.written(conn), [OVERRIDE_UPSERT_SQL])
        self.assertEqual(conn.execute.call_args.args[1:], (1, 3, 77, FUTURE, 3, "internet putus", LECTURER["id"]))

    def test_unknown_assignment_or_student_is_404_and_writes_nothing(self):
        conn = self.create_mock_connection()
        conn.fetchrow.return_value = None
        self.assertEqual(self.give(conn, OverrideInput(max_attempts=2)), 404)
        conn.fetchrow.return_value = {"due_at": None}
        conn.fetchval.return_value = None  # bukan anggota aktif kelas ini
        self.assertEqual(self.give(conn, OverrideInput(max_attempts=2)), 404)
        self.assertEqual(self.written(conn), [])

    def test_past_personal_due_may_stay_but_not_be_set(self):
        conn = self.create_mock_connection()
        conn.fetchval.return_value = 1
        conn.fetchrow.return_value = {"due_at": PAST}  # penugasan dan pengaturan khusus lama (tenggat sudah lewat)
        self.assertEqual(self.give(conn, OverrideInput(due_at=PAST - timedelta(days=1))), 422)
        self.assertEqual(self.written(conn), [])
        self.assertEqual(self.give(conn, OverrideInput(due_at=PAST, max_attempts=2)), 204)

    def test_revoke_and_list(self):
        conn = self.create_mock_connection()
        conn.fetchval.return_value = 5
        self.assertEqual(self.call(revoke_override, conn, 3, 77), 204)
        conn.fetchval.return_value = None
        self.assertEqual(self.call(revoke_override, conn, 3, 77), 404)
        self.assertEqual(self.call(revoke_override, conn, 3, 77, managed=False), 403)
        self.assertIn("DELETE", OVERRIDE_DELETE_SQL)
        conn.fetch.return_value = [{"student_id": 77, "due_at": None, "max_attempts": 2, "reason": None, "updated_at": FUTURE}]
        with patch("services.lecturer.classes.get_class", AsyncMock(return_value={"id": 1})), \
             patch("services.lecturer.classes.get_managed_class", AsyncMock(return_value={"id": 1})):
            result = self.run_async(overrides(1, 3, user=LECTURER, conn=conn))
        self.assertEqual(result[0]["student_id"], 77)
        self.assertEqual(conn.fetch.call_args.args[1:], (1, 3))


class BulkOverrideTest(BaseTestCase):
    """Pengaturan khusus untuk beberapa mahasiswa: satu transaksi, semua harus anggota aktif kelas."""

    call = AssignmentTest.call

    def give(self, conn, payload, **kw):
        return self.call(give_overrides, conn, 3, payload, **kw)

    def test_needs_students_and_a_value_and_dedupes(self):
        for bad in ({"student_ids": [], "max_attempts": 2}, {"student_ids": [1], "reason": "x"}, {"max_attempts": 2},
                    {"student_ids": list(range(501)), "max_attempts": 2}):
            with self.assertRaises(ValidationError):
                BulkOverrideInput(**bad)
        self.assertEqual(BulkOverrideInput(student_ids=[7, 8, 7], max_attempts=2).student_ids, [7, 8])

    def test_saved_in_one_batch_for_active_students(self):
        conn = self.create_mock_connection()
        conn.fetchrow.return_value = {"due_at": None}  # penugasan ada
        conn.fetch.side_effect = [[{"user_id": 7}, {"user_id": 8}], []]  # anggota aktif, belum ada pengaturan khusus
        payload = BulkOverrideInput(student_ids=[7, 8], due_at=FUTURE, max_attempts=2, reason="internet putus")
        self.assertEqual(self.give(conn, payload, managed=False), 403)
        conn.executemany.assert_not_called()
        self.assertEqual(self.give(conn, payload), 204)
        self.assertEqual(conn.executemany.call_args.args[0], OVERRIDE_UPSERT_SQL)
        self.assertEqual(
            conn.executemany.call_args.args[1],
            [(1, 3, 7, FUTURE, 2, "internet putus", LECTURER["id"]), (1, 3, 8, FUTURE, 2, "internet putus", LECTURER["id"])],
        )

    def test_any_non_member_rejects_the_whole_batch(self):
        conn = self.create_mock_connection()
        conn.fetchrow.return_value = {"due_at": None}
        conn.fetch.side_effect = [[{"user_id": 7}]]  # 8 bukan anggota aktif
        self.assertEqual(self.give(conn, BulkOverrideInput(student_ids=[7, 8], max_attempts=2)), 404)
        conn.executemany.assert_not_called()
        conn.fetchrow.return_value = None  # penugasan tidak ada
        self.assertEqual(self.give(conn, BulkOverrideInput(student_ids=[7], max_attempts=2)), 404)

    def test_past_due_only_stays_if_everyone_already_has_it(self):
        conn = self.create_mock_connection()
        conn.fetchrow.return_value = {"due_at": None}
        conn.fetch.side_effect = [[{"user_id": 7}, {"user_id": 8}], [{"student_id": 7, "due_at": PAST}]]
        self.assertEqual(self.give(conn, BulkOverrideInput(student_ids=[7, 8], due_at=PAST)), 422)
        conn.executemany.assert_not_called()
        conn.fetch.side_effect = [[{"user_id": 7}], [{"student_id": 7, "due_at": PAST}]]
        self.assertEqual(self.give(conn, BulkOverrideInput(student_ids=[7], due_at=PAST)), 204)
