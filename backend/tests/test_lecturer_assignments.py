"""Penugasan latihan kelas: akses, tenggat, duplikat, dan penghapusan. Tanpa database."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import asyncpg
from fastapi import HTTPException
from pydantic import ValidationError

from api.lecturer_assignments import assign, change_due, give_override, overrides, revoke_override, unassign
from repositories.lecturer_assignments import DELETE_SQL, INSERT_SQL, UPDATE_SQL
from repositories.overrides import DELETE_SQL as OVERRIDE_DELETE_SQL, UPSERT_SQL as OVERRIDE_UPSERT_SQL
from schemas.lecturer_assignment import AssignmentInput, DueInput, OverrideInput
from tests.base import BaseTestCase

LECTURER = {"id": 5, "role": "lecturer", "name": "D"}
FUTURE = datetime.now(timezone.utc) + timedelta(days=7)
PAST = datetime.now(timezone.utc) - timedelta(days=7)
RULES = {"max_attempts": 1, "required_sessions": 1}


class AssignmentTest(BaseTestCase):
    def call(self, endpoint, conn, *args, managed=True):
        with patch("api.lecturer_assignments.get_class", AsyncMock(return_value={"id": 1})), \
             patch("api.lecturer_assignments.get_managed_class", AsyncMock(return_value={"id": 1} if managed else None)):
            try:
                self.run_async(endpoint(1, *args, user=LECTURER, conn=conn))
                return 204
            except HTTPException as exc:
                return exc.status_code

    def written(self, conn):
        return [c.args[0] for c in conn.execute.call_args_list]

    def test_lock_needs_due_and_naive_time_rejected(self):
        for bad in ({"lock_after_due": True}, {"due_at": "2030-01-01T10:00:00"}):
            with self.assertRaises(ValidationError):
                DueInput(**RULES, **bad)

    def test_attempt_rules_are_required_and_bounded(self):
        for bad in ({}, {"max_attempts": 0, "required_sessions": 1}, {"max_attempts": 6, "required_sessions": 1},
                    {"max_attempts": 1, "required_sessions": 0}, {"max_attempts": 1, "required_sessions": 6}):
            with self.assertRaises(ValidationError):
                DueInput(**bad)
        self.assertEqual(DueInput(max_attempts=5, required_sessions=5).max_attempts, 5)

    def test_attempt_rules_are_written(self):
        conn = self.create_mock_connection()
        conn.fetchval.return_value = 3
        rules = {"max_attempts": 3, "required_sessions": 2}
        self.assertEqual(self.call(assign, conn, AssignmentInput(**rules, scenario_id=3)), 204)
        self.assertEqual(conn.execute.call_args.args[-2:], (3, 2))
        conn.fetchrow.return_value = {"due_at": None}
        self.assertEqual(self.call(change_due, conn, 3, DueInput(**rules)), 204)
        self.assertEqual(conn.execute.call_args.args[-2:], (3, 2))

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
        with patch("api.lecturer_assignments.get_class", AsyncMock(return_value={"id": 1})), \
             patch("api.lecturer_assignments.get_managed_class", AsyncMock(return_value={"id": 1})):
            result = self.run_async(overrides(1, 3, user=LECTURER, conn=conn))
        self.assertEqual(result[0]["student_id"], 77)
        self.assertEqual(conn.fetch.call_args.args[1:], (1, 3))
