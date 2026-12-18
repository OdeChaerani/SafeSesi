"""API evaluasi MITI (POST/GET /sessions/{id}/evaluation) dengan DB dan Gemini di-mock."""
from __future__ import annotations

from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import HTTPException, Response
from core.errors import FieldError

from api.evaluations import get_evaluation, start_evaluation
from services.evaluation.service import auto_evaluate_class_session, build_input, run_evaluation_job, transcript_coding_notes
from core.config import Settings
from tests.base import BaseTestCase


def session(status: str = "completed", student_id: int = 10, class_id: int | None = None, duration: int = 700) -> dict[str, Any]:
    return {
        "id": 5, "student_id": student_id, "class_id": class_id, "status": status, "duration_seconds": duration,
        "scenario_snapshot": {
            "scenario": {"change_target": "Membagi tanggung jawab"},
            "case": {"initial_summary": "Ringkasan publik"},
            "hidden_facts": [{"fact": "RAHASIA"}],
            "persona": {"name": "X", "personality": "RAHASIA-PERSONA"},
        },
    }


def evaluation(status: str = "completed") -> dict[str, Any]:
    return {"id": 77, "session_id": 5, "status": status, "guideline_version": "MITI 4.2.1 / Rubrik SafeSesi v1",
            "model_version": "m", "assessed_duration_seconds": 700, "limitation_notes": None,
            "error_message": None, "coding_debug": {"units": []}, "completed_at": None}


DETAILS = {
    "codes": [
        {"turn_no": 1, "unit_no": 1, "code": "SR", "excerpt": "e", "reason": "r", "uncertainty_note": None},
        {"turn_no": 1, "unit_no": 2, "code": "Q", "excerpt": "e", "reason": "r", "uncertainty_note": None},
        {"turn_no": 3, "unit_no": 1, "code": "CR", "excerpt": "e", "reason": "r", "uncertainty_note": None},
    ],
    "globals": [{"dimension": d, "score": 4, "reason": "r", "supporting_turn_nos": [1], "limiting_turn_nos": [3]}
                for d in ("cultivating_change_talk", "softening_sustain_talk", "partnership", "empathy")],
    "processes": [{"process": "focusing", "start_turn_no": None, "end_turn_no": None, "excerpt": None, "reason": "r"}],
    "feedback": [
        {"kind": "strength", "turn_no": 1, "excerpt": "e", "content": "c", "explanation": None, "evidence_turn_nos": []},
        {"kind": "alternative_response", "turn_no": 1, "excerpt": "e", "content": "Kalimat alternatif.",
         "explanation": "Kenapa alternatif ini membantu.", "evidence_turn_nos": [2]},
        # Evaluasi lama sebelum kolom explanation ada: NULL.
        {"kind": "alternative_response", "turn_no": 3, "excerpt": "e", "content": "Alternatif lama.",
         "explanation": None, "evidence_turn_nos": []},
    ],
}


class TestStartEvaluation(BaseTestCase):
    def setUp(self):
        self.conn = self.create_mock_connection()
        self.request = MagicMock()
        self.student = self.get_sample_user(user_id=10)

    def call(self, user: dict[str, Any]) -> tuple[dict[str, Any], Response]:
        response = Response()
        res = self.run_async(start_evaluation(5, self.request, response, conn=self.conn, user=user))
        return res, response

    @patch("api.evaluations.get_session_by_id", new_callable=AsyncMock)
    def test_only_owner_can_start(self, get_session):
        get_session.return_value = session(student_id=99)
        with self.assertRaises(HTTPException) as ctx:
            self.call(self.student)
        self.assertEqual(ctx.exception.status_code, 403)
        with self.assertRaises(HTTPException):
            self.call(self.get_sample_user(user_id=1, role="lecturer"))

    @patch("api.evaluations.get_session_by_id", new_callable=AsyncMock)
    def test_session_must_be_completed(self, get_session):
        get_session.return_value = session(status="in_progress")
        with self.assertRaises((HTTPException, FieldError)) as ctx:
            self.call(self.student)
        self.assertEqual(ctx.exception.status_code, 400)

    @patch("services.evaluation.service.spawn_background")
    @patch("services.evaluation.service.claim_evaluation", new_callable=AsyncMock)
    @patch("api.evaluations.get_session_by_id", new_callable=AsyncMock)
    def test_new_evaluation_runs_in_background(self, get_session, claim, spawn):
        get_session.return_value = session()
        claim.return_value = (evaluation("running"), True)
        res, response = self.call(self.student)
        self.assertEqual(response.status_code, 202)
        self.assertEqual(res["status"], "running")
        spawn.assert_called_once()
        spawn.call_args.args[0].close()  # coroutine tidak dijalankan di tes ini
        self.assertEqual(claim.call_args.args[2], "MITI 4.2.1 / Rubrik SafeSesi v1")

    @patch("services.evaluation.service.spawn_background")
    @patch("services.evaluation.service.get_evaluation_by_session", new_callable=AsyncMock)
    @patch("services.evaluation.service.run_evaluation_job", new_callable=AsyncMock)
    @patch("services.evaluation.service.claim_evaluation", new_callable=AsyncMock)
    @patch("api.evaluations.get_session_by_id", new_callable=AsyncMock)
    def test_inline_mode_finishes_before_answering(self, get_session, claim, job, reread, spawn):
        get_session.return_value = session()
        claim.return_value = (evaluation("running"), True)
        reread.return_value = evaluation("completed")
        with patch("api.evaluations.get_settings", return_value=Settings(_env_file=None, EVALUATION_MODE="inline")):
            res, response = self.call(self.student)
        job.assert_awaited_once()
        spawn.assert_not_called()
        self.assertEqual((response.status_code, res["status"]), (200, "completed"))

    @patch("services.evaluation.service.spawn_background")
    @patch("services.evaluation.service.claim_evaluation", new_callable=AsyncMock)
    @patch("api.evaluations.get_session_by_id", new_callable=AsyncMock)
    def test_existing_evaluation_returned_without_rerun(self, get_session, claim, spawn):
        get_session.return_value = session()
        claim.return_value = (evaluation("completed"), False)
        res, response = self.call(self.student)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(res["status"], "completed")
        spawn.assert_not_called()


class TestGetEvaluation(BaseTestCase):
    def setUp(self):
        self.conn = self.create_mock_connection()

    def call(self, user: dict[str, Any]) -> dict[str, Any]:
        return self.run_async(get_evaluation(5, conn=self.conn, user=user))

    def patches(self, sess: dict[str, Any], ev: dict[str, Any] | None, manages: bool = False):
        return (
            patch("api.evaluations.get_session_by_id", AsyncMock(return_value=sess)),
            patch("services.evaluation.service.get_evaluation_by_session", AsyncMock(return_value=ev)),
            patch("services.evaluation.service.get_evaluation_details", AsyncMock(return_value=DETAILS)),
            patch("api.deps.lecturer_manages_session", AsyncMock(return_value=manages)),
        )

    def run_with(self, user, sess, ev, manages=False):
        p1, p2, p3, p4 = self.patches(sess, ev, manages)
        with p1, p2, p3, p4:
            return self.call(user)

    def test_student_sees_own_evaluation_without_debug(self):
        res = self.run_with(self.get_sample_user(user_id=10), session(), evaluation())
        self.assertEqual(res["frequencies"]["SR"], 1)
        self.assertEqual(res["frequencies"]["PWP"], 0)
        self.assertEqual(res["codes_by_turn"][0]["turn_no"], 1)
        self.assertEqual(res["summary_measures"]["reflection_question_ratio"]["value"], 2.0)
        self.assertEqual(res["summary_measures"]["technical_global"]["value"], 4.0)
        self.assertFalse(res["processes"][0]["evidence_found"])
        self.assertNotIn("coding_debug", res)

    def test_global_scores_split_supporting_and_limiting(self):  # Rubrik 3.2
        res = self.run_with(self.get_sample_user(user_id=10), session(), evaluation())
        g = res["global_scores"][0]
        self.assertEqual((g["supporting_turn_nos"], g["limiting_turn_nos"]), ([1], [3]))
        self.assertNotIn("evidence_turn_nos", g)

    def test_alternative_response_explanation_sent_and_optional(self):
        res = self.run_with(self.get_sample_user(user_id=10), session(), evaluation())
        alts = [f for f in res["feedback"] if f["kind"] == "alternative_response"]
        self.assertEqual(alts[0]["explanation"], "Kenapa alternatif ini membantu.")
        self.assertEqual(alts[0]["content"], "Kalimat alternatif.")
        self.assertIsNone(alts[1]["explanation"])
        self.assertEqual(alts[1]["content"], "Alternatif lama.")

    def test_student_cannot_see_other_students_evaluation(self):
        with self.assertRaises(HTTPException) as ctx:
            self.run_with(self.get_sample_user(user_id=11), session(), evaluation())
        self.assertEqual(ctx.exception.status_code, 403)

    def test_lecturer_only_for_managed_class(self):
        lecturer = self.get_sample_user(user_id=2, role="lecturer")
        with self.assertRaises(HTTPException):
            self.run_with(lecturer, session(class_id=None), evaluation(), manages=True)
        with self.assertRaises(HTTPException):
            self.run_with(lecturer, session(class_id=3), evaluation(), manages=False)
        res = self.run_with(lecturer, session(class_id=3), evaluation(), manages=True)
        self.assertNotIn("coding_debug", res)  # dosen biasa tidak menerima data debug
        reviewer = {**lecturer, "is_reviewer": True}
        self.assertIn("coding_debug", self.run_with(reviewer, session(class_id=3), evaluation(), manages=True))

    def test_admin_cannot_view_evaluation(self):
        # BRD 7.1 no. 16 & BRD 5: admin mengelola akun dan kelas, tidak membuka hasil latihan.
        admin = self.get_sample_user(user_id=1, role="admin")
        for sess in (session(), session(class_id=3)):
            with self.assertRaises(HTTPException) as ctx:
                self.run_with(admin, sess, evaluation(), manages=True)
            self.assertEqual(ctx.exception.status_code, 403)

    def test_running_returns_status_only(self):
        res = self.run_with(self.get_sample_user(user_id=10), session(), evaluation("running"))
        self.assertEqual(res["status"], "running")
        self.assertNotIn("frequencies", res)

    def test_missing_evaluation_404(self):
        with self.assertRaises((HTTPException, FieldError)) as ctx:
            self.run_with(self.get_sample_user(user_id=10), session(), None)
        self.assertEqual(ctx.exception.status_code, 404)


class TestTranscriptCodingNotes(BaseTestCase):
    def test_merged_volleys_and_duplicates_only(self):
        from services.evaluation.miti_rules import apply_rules
        from tests.test_miti_rules import coding, turn, unit

        res = apply_rules(coding(turn(1, unit("SR"), unit("CR"), unit("Q")), turn(3, unit("Q"), unit("AF", certain=False), cont=True)), [1, 3])
        notes = transcript_coding_notes({"behavior_coding": res.debug})
        self.assertEqual(notes["volley_continuations"], [{"turn_no": 3, "volley_head": 1}])
        # SR kalah dari CR, Q kedua duplikat; AF ragu bukan duplikat jadi tidak ikut.
        self.assertEqual([(u["turn_no"], u["code"]) for u in notes["uncounted_codes"]], [(1, "SR"), (3, "Q")])
        self.assertEqual(set(notes["uncounted_codes"][0]), {"turn_no", "unit_no", "code", "excerpt", "note"})

    def test_missing_debug_gives_empty_lists(self):
        self.assertEqual(transcript_coding_notes(None), {"volley_continuations": [], "uncounted_codes": []})


class TestEvaluationJob(BaseTestCase):
    def pool(self, conn):
        pool = MagicMock()
        acquire = MagicMock()
        acquire.__aenter__ = AsyncMock(return_value=conn)
        acquire.__aexit__ = AsyncMock(return_value=False)
        pool.acquire.return_value = acquire
        return pool

    def test_build_input_sends_only_public_data(self):
        inp = build_input(session(), [{"id": 1, "turn_no": 1, "speaker": "counselor", "content": "Halo"}])
        self.assertEqual(inp.change_target, "Membagi tanggung jawab")
        self.assertEqual(inp.initial_summary, "Ringkasan publik")
        self.assertNotIn("RAHASIA", repr(inp))

    @patch("services.evaluation.service.mark_evaluation_failed", new_callable=AsyncMock)
    @patch("services.evaluation.service.run_evaluation", new_callable=AsyncMock)
    @patch("services.evaluation.service.get_session_turns", new_callable=AsyncMock)
    def test_empty_change_target_fails_with_clear_message(self, get_turns, run_eval, mark_failed):
        get_turns.return_value = [{"id": 1, "turn_no": 1, "speaker": "counselor", "content": "Halo"}]
        s = session()
        for target in (None, "", "   "):
            s["scenario_snapshot"]["scenario"]["change_target"] = target
            self.run_async(run_evaluation_job(self.pool(self.create_mock_connection()), s, 77))
            self.assertIn("target perubahan skenario kosong", mark_failed.call_args.args[2])
        run_eval.assert_not_awaited()

    @patch("services.evaluation.service.save_evaluation_results", new_callable=AsyncMock)
    @patch("services.evaluation.service.run_evaluation", new_callable=AsyncMock)
    @patch("services.evaluation.service.get_session_turns", new_callable=AsyncMock)
    def test_job_saves_results(self, get_turns, run_eval, save):
        get_turns.return_value = [{"id": 41, "turn_no": 1, "speaker": "counselor", "content": "Halo"}]
        run_eval.return_value = MagicMock()
        conn = self.create_mock_connection()
        self.run_async(run_evaluation_job(self.pool(conn), session(), 77))
        save.assert_awaited_once()
        self.assertEqual(save.call_args.args[3], {1: 41})

    @patch("services.evaluation.service.mark_evaluation_failed", new_callable=AsyncMock)
    @patch("services.evaluation.service.save_evaluation_results", new_callable=AsyncMock)
    @patch("services.evaluation.service.run_evaluation", new_callable=AsyncMock)
    @patch("services.evaluation.service.get_session_turns", new_callable=AsyncMock)
    def test_job_failure_marks_failed_with_message(self, get_turns, run_eval, save, mark_failed):
        from services.evaluation.miti_evaluator import EvaluationError

        get_turns.return_value = []
        run_eval.side_effect = EvaluationError("Semua item umpan balik tidak valid")
        conn = self.create_mock_connection()
        with self.assertLogs("safesesi.evaluation", level="ERROR"):
            self.run_async(run_evaluation_job(self.pool(conn), session(), 77))
        save.assert_not_awaited()
        self.assertEqual(mark_failed.call_args.args[1:], (77, "Semua item umpan balik tidak valid"))


class AutoEvaluateClassSessionTest(BaseTestCase):
    """Sesi kelas yang baru berakhir langsung dievaluasi; sesi mandiri dan kegagalan tidak mengganggu pengakhiran."""

    def run_auto(self, sess, start=None):
        start = start or AsyncMock()
        with patch("services.evaluation.service.get_session_by_id", AsyncMock(return_value=sess)), \
             patch("services.evaluation.service.start_evaluation", start):
            self.run_async(auto_evaluate_class_session(self.create_mock_connection(), MagicMock(), Settings(), 5))
        return start

    def test_class_session_is_evaluated(self):
        self.run_auto(session(class_id=3)).assert_awaited_once()

    def test_independent_or_unfinished_sessions_are_not(self):
        self.run_auto(session(class_id=None)).assert_not_awaited()
        self.run_auto(session(status="in_progress", class_id=3)).assert_not_awaited()

    def test_failures_never_break_ending_the_session(self):
        self.run_auto(session(class_id=3), AsyncMock(side_effect=FieldError("Sesi ini tidak memiliki percakapan.", 400)))
        with self.assertLogs("safesesi.evaluation", level="ERROR"):
            self.run_auto(session(class_id=3), AsyncMock(side_effect=RuntimeError("db")))
