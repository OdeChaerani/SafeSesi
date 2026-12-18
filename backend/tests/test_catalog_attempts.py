"""Status percobaan di katalog: query asli dijalankan di SQLite, hanya sesi milik pemanggil yang dihitung."""
from __future__ import annotations

import sqlite3

from repositories.scenarios import class_attempts_exhausted, get_catalog_scenarios
from schemas.scenario import CatalogScenarioItem
from tests.base import BaseTestCase

STUDENT = 10


class SqliteConn:
    def __init__(self) -> None:
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(
            """
            CREATE TABLE scenarios (id INTEGER, title TEXT, change_target TEXT, visibility TEXT, deleted_at TEXT);
            CREATE TABLE scenario_personas (scenario_id INTEGER, name TEXT, age INTEGER, gender TEXT,
                avatar_file TEXT, occupation TEXT, education TEXT);
            CREATE TABLE scenario_cases (scenario_id INTEGER, initial_summary TEXT);
            CREATE TABLE sessions (id INTEGER, scenario_id INTEGER, student_id INTEGER, class_id INTEGER,
                status TEXT, deleted_at TEXT, end_reason TEXT, parent_session_id INTEGER);
            CREATE TABLE class_scenarios (class_id INTEGER, scenario_id INTEGER);
            CREATE TABLE class_scenario_overrides (class_id INTEGER, scenario_id INTEGER, student_id INTEGER, due_at TEXT, max_attempts INTEGER);
            CREATE TABLE turns (id INTEGER, session_id INTEGER);
            INSERT INTO scenarios VALUES (1, 'Judul', 'Target', 'catalog', NULL);
            INSERT INTO scenario_personas VALUES (1, 'Klien', 20, 'Perempuan', NULL, 'Mahasiswa', NULL);
            INSERT INTO scenario_cases VALUES (1, 'Ringkasan');
            """
        )

    async def fetch(self, query: str, *args):
        cursor = self.db.execute(query, {str(i): value for i, value in enumerate(args, 1)})
        names = [column[0] for column in cursor.description]
        return [dict(zip(names, row)) for row in cursor.fetchall()]

    async def fetchval(self, query: str, *args):
        row = self.db.execute(query, {str(i): value for i, value in enumerate(args, 1)}).fetchone()
        return row[0] if row else None


class TestCatalogAttempts(BaseTestCase):
    def setUp(self):
        self.conn = SqliteConn()
        self.addCleanup(self.conn.db.close)

    def _session(self, session_id, status="completed", student=STUDENT, class_id=None, deleted=None, turns=True, parent=None):
        self.conn.db.execute("INSERT INTO sessions VALUES (?, 1, ?, ?, ?, ?, NULL, ?)", (session_id, student, class_id, status, deleted, parent))
        if turns:  # sesi tanpa giliran tidak dihitung sebagai percobaan
            self.conn.db.execute("INSERT INTO turns VALUES (?, ?)", (session_id, session_id))

    def _item(self) -> CatalogScenarioItem:
        result = self.run_async(get_catalog_scenarios(self.conn, STUDENT))
        return CatalogScenarioItem(**result["items"][0])

    def test_never_attempted(self):
        item = self._item()
        self.assertEqual((item.attempt_status, item.completed_attempts, item.active_session_id), ("unattempted", 0, None))

    def test_counts_completed_and_reports_running_session(self):
        self._session(1)
        self._session(2)
        self._session(3, status="in_progress")
        item = self._item()
        self.assertEqual((item.completed_attempts, item.total_attempts, item.active_session_id), (2, 3, 3))

    def test_session_without_turns_is_not_an_attempt(self):
        self._session(1, turns=False)  # diakhiri tanpa percakapan, apa pun alasannya
        item = self._item()
        self.assertEqual((item.attempt_status, item.completed_attempts, item.total_attempts), ("unattempted", 0, 0))

    def test_only_running_session_has_no_completed(self):
        self._session(1, status="in_progress")
        item = self._item()
        self.assertEqual((item.attempt_status, item.completed_attempts, item.active_session_id), ("attempted", 0, 1))

    def test_other_students_deleted_and_class_sessions_ignored(self):
        self._session(1, student=99)
        self._session(2, student=99, status="in_progress")
        self._session(3, deleted="2026-11-01")
        self._session(4, class_id=7)
        item = self._item()
        self.assertEqual((item.attempt_status, item.completed_attempts, item.active_session_id), ("unattempted", 0, None))


class TestClassAttemptLimit(BaseTestCase):
    """Batas percobaan latihan kelas: hanya sesi pertama (tanpa induk) yang punya giliran yang dihitung."""

    setUp = TestCatalogAttempts.setUp
    _session = TestCatalogAttempts._session
    _item = TestCatalogAttempts._item

    def _limit(self, max_attempts):
        """Latihan kelas satu percobaan; lebih dari itu hanya lewat pengaturan khusus mahasiswa (STUDENT)."""
        self.conn.db.execute("DELETE FROM class_scenarios")
        self.conn.db.execute("DELETE FROM class_scenario_overrides")
        self.conn.db.execute("INSERT INTO class_scenarios VALUES (7, 1)")
        if max_attempts > 1:
            self.conn.db.execute("INSERT INTO class_scenario_overrides VALUES (7, 1, ?, NULL, ?)", (STUDENT, max_attempts))

    def _exhausted(self, student=STUDENT):
        return self.run_async(class_attempts_exhausted(self.conn, 1, 7, student))

    def test_not_exhausted_until_limit_reached(self):
        self._limit(2)
        self.assertFalse(self._exhausted())
        self._session(1, class_id=7)
        self.assertFalse(self._exhausted())
        self._session(2, class_id=7)
        self.assertTrue(self._exhausted())

    def test_continuation_does_not_use_an_attempt(self):
        self._limit(1)
        self._session(1, class_id=7, status="in_progress")
        self._session(2, class_id=7, parent=1)
        self.assertEqual(self._item_attempts(), 0)  # konteks mandiri tidak ikut terhitung
        self.assertTrue(self._exhausted())  # percobaan 1 dipakai oleh sesi pertama, lanjutan tidak menambah
        self._limit(2)
        self.assertFalse(self._exhausted())

    def test_empty_deleted_and_other_students_sessions_are_free(self):
        self._limit(1)
        self._session(1, class_id=7, turns=False)
        self._session(2, class_id=7, deleted="2026-11-01")
        self._session(3, class_id=7, student=99)
        self._session(4, class_id=None)  # latihan mandiri
        self.assertFalse(self._exhausted())

    def test_students_own_limit_replaces_the_class_limit(self):
        self._limit(1)
        self._session(1, class_id=7)
        self.assertTrue(self._exhausted())
        self.conn.db.execute("INSERT INTO class_scenario_overrides VALUES (7, 1, ?, NULL, 2)", (STUDENT,))
        self.assertFalse(self._exhausted())  # diberi 2 percobaan
        self._session(2, class_id=7)
        self.assertTrue(self._exhausted())

    def test_override_of_another_student_does_not_apply(self):
        self._limit(1)
        self._session(1, class_id=7)
        self.conn.db.execute("INSERT INTO class_scenario_overrides VALUES (7, 1, 99, NULL, 5)")
        self.assertTrue(self._exhausted())

    def _item_attempts(self):
        return self._item().attempts_used
