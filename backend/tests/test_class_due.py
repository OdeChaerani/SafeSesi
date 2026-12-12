"""is_class_scenario_locked: query aslinya dijalankan pada SQLite di memori (now() dipasang sebagai fungsi tetap)."""
from __future__ import annotations

import sqlite3

from repositories.scenarios import is_class_scenario_locked
from tests.base import BaseTestCase

NOW = "2026-12-03T12:00:00"
STUDENT = 10


class SqliteConn:
    def __init__(self) -> None:
        self.db = sqlite3.connect(":memory:")
        self.db.create_function("now", 0, lambda: NOW)
        self.db.execute("CREATE TABLE class_scenarios (class_id INTEGER, scenario_id INTEGER, due_at TEXT, lock_after_due INTEGER)")
        self.db.execute("CREATE TABLE class_scenario_overrides (class_id INTEGER, scenario_id INTEGER, student_id INTEGER, due_at TEXT, max_attempts INTEGER)")

    async def fetchval(self, query: str, *args):
        row = self.db.execute(query, {str(i): value for i, value in enumerate(args, 1)}).fetchone()
        return row[0]


class TestClassDueLock(BaseTestCase):
    def setUp(self):
        self.conn = SqliteConn()
        self.addCleanup(self.conn.db.close)

    def locked(self, due_at, lock) -> bool:
        self.conn.db.execute("DELETE FROM class_scenarios")
        self.conn.db.execute("INSERT INTO class_scenarios VALUES (1, 5, ?, ?)", (due_at, int(lock)))
        return self.run_async(is_class_scenario_locked(self.conn, 5, 1, STUDENT))

    def test_locked_only_when_past_due_and_lecturer_chose_lock(self):
        self.assertTrue(self.locked("2026-12-01T00:00:00", True))

    def test_late_but_not_locked_stays_open(self):
        self.assertFalse(self.locked("2026-12-01T00:00:00", False))

    def test_before_due_date_is_open_even_if_lock_is_on(self):
        self.assertFalse(self.locked("2026-12-10T00:00:00", True))

    def test_no_due_date_is_never_locked(self):
        self.assertFalse(self.locked(None, False))

    def test_other_class_or_scenario_is_not_affected(self):
        self.conn.db.execute("INSERT INTO class_scenarios VALUES (2, 5, '2026-12-01T00:00:00', 1)")
        self.assertFalse(self.run_async(is_class_scenario_locked(self.conn, 5, 1, STUDENT)))

    def test_students_own_due_date_replaces_the_class_one(self):
        self.assertTrue(self.locked("2026-12-01T00:00:00", True))
        self.conn.db.execute("INSERT INTO class_scenario_overrides VALUES (1, 5, ?, '2026-12-10T00:00:00', NULL)", (STUDENT,))
        self.assertFalse(self.run_async(is_class_scenario_locked(self.conn, 5, 1, STUDENT)))  # pengaturan khusus masih berlaku
        self.assertTrue(self.run_async(is_class_scenario_locked(self.conn, 5, 1, 99)))  # mahasiswa lain tetap terkunci

    def test_expired_personal_due_date_locks_again(self):
        self.assertFalse(self.locked("2026-12-10T00:00:00", True))
        self.conn.db.execute("INSERT INTO class_scenario_overrides VALUES (1, 5, ?, '2026-12-02T00:00:00', NULL)", (STUDENT,))
        self.assertTrue(self.run_async(is_class_scenario_locked(self.conn, 5, 1, STUDENT)))

    def test_override_with_only_attempts_keeps_the_class_due_date(self):
        self.assertTrue(self.locked("2026-12-01T00:00:00", True))
        self.conn.db.execute("INSERT INTO class_scenario_overrides VALUES (1, 5, ?, NULL, 3)", (STUDENT,))
        self.assertTrue(self.run_async(is_class_scenario_locked(self.conn, 5, 1, STUDENT)))
