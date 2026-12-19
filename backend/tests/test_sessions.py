from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch
from fastapi import HTTPException
from core.errors import FieldError

from api.sessions import create_new_session, end_active_session, get_session_detail
from schemas.session import CreateSessionRequest
from tests.base import BaseTestCase


class TestSessions(BaseTestCase):
    """Pengujian Unit & Integrasi Siklus Hidup Sesi Konseling (Sessions API)."""

    def setUp(self):
        super().setUp()
        self.mock_user = self.get_sample_user(user_id=10, role="student")
        self.mock_conn = self.create_mock_connection()
        self.snapshot = self.get_sample_snapshot()

    @patch("services.sessions.start.get_scenario_by_id")
    @patch("services.sessions.start.build_scenario_snapshot")
    @patch("services.sessions.start.create_session")
    @patch("services.sessions.start.create_session_topics_from_snapshot")
    @patch("services.sessions.start.save_client_state")
    @patch("services.sessions.start.save_topic_note")
    def test_create_session_success(
        self,
        mock_save_note,
        mock_save_state,
        mock_create_topics,
        mock_create_sess,
        mock_build_snap,
        mock_get_scen,
    ):
        """Memastikan pembuatan sesi latihan mandiri baru menginisialisasi snapshot, topik, dan initial state."""
        mock_get_scen.return_value = {
            "id": 1,
            "scenario_code": "SS-NAD-01",
            "visibility": "catalog",
        }
        mock_build_snap.return_value = self.snapshot
        mock_create_sess.return_value = {
            "id": 101,
            "student_id": 10,
            "scenario_id": 1,
            "class_id": None,
            "parent_session_id": None,
            "scenario_snapshot": self.snapshot,
            "status": "in_progress",
            "started_at": "2026-10-31T10:00:00Z",
            "ended_at": None,
            "duration_seconds": None,
        }
        mock_create_topics.return_value = [
            {"id": 1, "name": "Permasalahan utama"},
            {"id": 2, "name": "Riwayat dan dampak"},
        ]

        payload = CreateSessionRequest(scenario_id=1, mode="new")
        res = self.run_async(
            create_new_session(
                payload=payload,
                user=self.mock_user,
                conn=self.mock_conn,
            )
        )

        self.assertEqual(res["id"], 101)
        self.assertEqual(res["status"], "in_progress")
        mock_save_state.assert_called_once_with(
            self.mock_conn, 101, turn_id=None, state=self.snapshot["initial_state"]
        )
        self.assertEqual(mock_save_note.call_count, 2)

    @patch("services.sessions.start.get_scenario_by_id")
    def test_create_session_catalog_access_denied(self, mock_get_scen):
        """Memastikan latihan mandiri ditolak jika skenario bukan berstatus katalog umum."""
        mock_get_scen.return_value = {
            "id": 1,
            "scenario_code": "SS-NAD-01",
            "visibility": "class",
        }

        payload = CreateSessionRequest(scenario_id=1, mode="new")
        with self.assertRaises(FieldError) as ctx:
            self.run_async(
                create_new_session(
                    payload=payload,
                    user=self.mock_user,
                    conn=self.mock_conn,
                )
            )
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertIn("katalog", ctx.exception.message)

    @patch("services.sessions.start.get_scenario_by_id")
    @patch("services.sessions.start.get_session_by_id")
    @patch("services.sessions.start.build_scenario_snapshot")
    @patch("services.sessions.start.create_session")
    @patch("services.sessions.start.create_session_topics_from_snapshot")
    @patch("services.sessions.start.get_latest_client_state")
    @patch("services.sessions.start.save_client_state")
    @patch("services.sessions.start.copy_topic_notes_from_parent")
    def test_create_session_continue_mode_inheritance(
        self,
        mock_copy_notes,
        mock_save_state,
        mock_get_latest_state,
        mock_create_topics,
        mock_create_sess,
        mock_build_snap,
        mock_get_parent_sess,
        mock_get_scen,
    ):
        """Memastikan mode continue mewarisi kondisi akhir dan catatan topik dari sesi sebelumnya."""
        parent_final_state = {
            "emotion_type": "Lega",
            "disclosure_level": "medium",
            "ambivalence_lean": "toward_change",
            "discord_present": False,
            "client_leaving": False,
            "leaving_reason": None,
        }

        mock_get_scen.return_value = {
            "id": 1,
            "scenario_code": "SS-NAD-01",
            "visibility": "catalog",
        }
        mock_get_parent_sess.return_value = {
            "id": 101,
            "student_id": 10,
            "scenario_id": 1,
            "class_id": None,
            "status": "completed",
            "scenario_snapshot": self.snapshot,
        }
        mock_build_snap.return_value = self.snapshot
        mock_create_sess.return_value = {
            "id": 102,
            "student_id": 10,
            "scenario_id": 1,
            "class_id": None,
            "parent_session_id": 101,
            "scenario_snapshot": self.snapshot,
            "status": "in_progress",
            "started_at": "2026-10-31T11:00:00Z",
            "ended_at": None,
            "duration_seconds": None,
        }
        mock_create_topics.return_value = [{"id": 1, "name": "Topik 1"}]
        mock_get_latest_state.return_value = parent_final_state

        self.mock_conn.fetchval.side_effect = [True, False]  # induk punya giliran, belum punya lanjutan

        payload = CreateSessionRequest(
            scenario_id=1, mode="continue", parent_session_id=101
        )
        res = self.run_async(
            create_new_session(
                payload=payload,
                user=self.mock_user,
                conn=self.mock_conn,
            )
        )

        self.assertEqual(res["id"], 102)
        self.assertEqual(res["parent_session_id"], 101)
        mock_save_state.assert_called_once_with(
            self.mock_conn, 102, turn_id=None, state=parent_final_state
        )
        mock_copy_notes.assert_called_once_with(self.mock_conn, 101, 102)

    @patch("api.sessions.get_session_by_id")
    @patch("services.sessions.views.get_session_turns")
    @patch("services.sessions.views.get_latest_topic_notes")
    def test_get_session_detail_success(
        self, mock_get_notes, mock_get_turns, mock_get_sess
    ):
        """Memastikan detail sesi untuk mahasiswa memuat turns tanpa snapshot internal maupun topik."""
        mock_sess = self.get_sample_session(session_id=101, student_id=10)
        mock_get_sess.return_value = mock_sess
        mock_get_turns.return_value = [
            {"id": 1, "turn_no": 1, "speaker": "counselor", "content": "Halo"},
            {"id": 2, "turn_no": 2, "speaker": "client", "content": "Hai"},
        ]
        mock_get_notes.return_value = [
            {"topic_name": "Permasalahan utama", "description": "Catatan..."}
        ]

        detail = self.run_async(
            get_session_detail(session_id=101, user=self.mock_user, conn=self.mock_conn)
        )

        self.assertEqual(detail["id"], 101)
        self.assertEqual(len(detail["turns"]), 2)
        self.assertNotIn("topics", detail)
        self.assertNotIn("scenario_snapshot", detail)
        self.assertEqual(detail["scenario"]["client_name"], "Nadia Maharani")
        mock_get_notes.assert_not_called()

    @patch("api.sessions.auto_evaluate_class_session", AsyncMock())
    @patch("services.sessions.turns.get_session_by_id")
    @patch("services.sessions.turns.end_session")
    def test_end_session_success(self, mock_end_sess, mock_get_sess):
        """Memastikan pengakhiran sesi mengupdate status menjadi completed dan menghitung durasi."""
        mock_sess = self.get_sample_session(
            session_id=101, student_id=10, status="in_progress"
        )
        mock_get_sess.return_value = mock_sess
        mock_end_sess.return_value = {
            "id": 101,
            "status": "completed",
            "duration_seconds": 540,
            "ended_at": "2026-10-31T10:45:00Z",
        }

        res = self.run_async(
            end_active_session(
                session_id=101, request=MagicMock(), user=self.mock_user, conn=self.mock_conn
            )
        )

        self.assertEqual(res["id"], 101)
        self.assertEqual(res["status"], "completed")
        self.assertEqual(res["duration_seconds"], 540)

    @patch("api.scenarios.get_catalog_scenarios")
    def test_list_catalog_scenarios(self, mock_get_cat):
        """Memastikan endpoint katalog mengembalikan daftar skenario dengan filter & counter."""
        from api.scenarios import list_catalog_scenarios

        mock_get_cat.return_value = {
            "items": [
                {
                    "id": 1,
                    "title": "SS-NAD-01 Nadia Maharani",
                    "change_target": "Membatasi tugas tambahan",
                    "client_name": "Nadia Maharani",
                    "client_age": 19,
                    "client_gender": "Perempuan",
                    "client_role": "Mahasiswi Psikologi",
                    "main_problem": "Kewalahan membagi tanggung jawab",
                    "attempt_status": "unattempted",
                    "total_attempts": 0,
                    "completed_attempts": 0,
                    "last_completed_session_id": None,
                    "active_session_id": None,
                }
            ],
            "total": 1,
            "unattempted_count": 1,
            "attempted_count": 0,
        }

        res = self.run_async(
            list_catalog_scenarios(
                search=None,
                status="all",
                user=self.mock_user,
                conn=self.mock_conn,
            )
        )

        self.assertEqual(res["total"], 1)
        self.assertEqual(res["items"][0]["client_name"], "Nadia Maharani")
        self.assertEqual(res["items"][0]["attempt_status"], "unattempted")

