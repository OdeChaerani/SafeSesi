"""is_class_scenario_locked: query aslinya dijalankan pada SQLite di memori (now() dipasang sebagai fungsi tetap)."""
from __future__ import annotations

import sqlite3

from repositories.scenarios import is_class_scenario_locked
from tests.base import BaseTestCase

NOW = "2026-12-03T12:00:00"


class SqliteConn:
    def __init__(self) -> None:
        self.db = sqlite3.connect(":memory:")
        self.db.create_function("now", 0, lambda: NOW)
        self.db.execute("CREATE TABLE class_scenarios (class_id INTEGER, scenario_id INTEGER, due_at TEXT, lock_after_due INTEGER)")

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
        return self.run_async(is_class_scenario_locked(self.conn, 5, 1))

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
        self.assertFalse(self.run_async(is_class_scenario_locked(self.conn, 5, 1)))
