"""Penugasan latihan kelas: akses, tenggat, duplikat, dan penghapusan. Tanpa database."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import asyncpg
from fastapi import HTTPException
from pydantic import ValidationError

from api.lecturer_assignments import assign, change_due, unassign
from repositories.lecturer_assignments import DELETE_SQL, INSERT_SQL, UPDATE_SQL
from schemas.lecturer_assignment import AssignmentInput, DueInput
from tests.base import BaseTestCase

LECTURER = {"id": 5, "role": "lecturer", "name": "D"}
FUTURE = datetime.now(timezone.utc) + timedelta(days=7)
PAST = datetime.now(timezone.utc) - timedelta(days=7)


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
                DueInput(**bad)

    def test_assign_rules(self):
        conn = self.create_mock_connection()
        conn.fetchval.return_value = 3
        self.assertEqual(self.call(assign, conn, AssignmentInput(scenario_id=3), managed=False), 403)
        self.assertEqual(self.call(assign, conn, AssignmentInput(scenario_id=3, due_at=PAST)), 422)
        self.assertEqual(self.written(conn), [])
        self.assertEqual(self.call(assign, conn, AssignmentInput(scenario_id=3, due_at=FUTURE)), 204)
        self.assertEqual(self.written(conn), [INSERT_SQL])
        conn.execute.side_effect = asyncpg.UniqueViolationError()
        self.assertEqual(self.call(assign, conn, AssignmentInput(scenario_id=3)), 409)

    def test_scenario_of_other_lecturer_is_404(self):
        conn = self.create_mock_connection()
        conn.fetchval.return_value = None
        self.assertEqual(self.call(assign, conn, AssignmentInput(scenario_id=3)), 404)
        self.assertEqual(conn.fetchval.call_args.args[1:], (LECTURER["id"], 3))
        self.assertEqual(self.written(conn), [])

    def test_past_due_may_stay_but_not_be_set(self):
        conn = self.create_mock_connection()
        conn.fetchrow.return_value = {"due_at": PAST}
        self.assertEqual(self.call(change_due, conn, 3, DueInput(due_at=PAST - timedelta(days=1))), 422)
        self.assertEqual(self.written(conn), [])
        self.assertEqual(self.call(change_due, conn, 3, DueInput(due_at=PAST, lock_after_due=True)), 204)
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
