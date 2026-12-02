"""Pengamatan wajah di server: validasi masukan, ringkasan per giliran, persetujuan kamera. Tanpa DB dan layanan luar."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from pydantic import ValidationError

from api.face import record_consent, send_face_observations
from api.sessions import get_session_observations
from schemas.observation import ConsentRequest, FaceBatch, FaceFrame
from services.observations.face import EXPRESSIONS, summarize_face
from tests.base import BaseTestCase

SCORES = {"neutral": 0.1, "happy": 0.6, "sad": 0.05, "angry": 0.05, "disgust": 0.05, "fear": 0.05, "surprise": 0.1}


def good(t: int, **kw) -> dict:
    return {"time_ms": t, "usable": True, "note": None, "expression": "happy", "score": 0.6, "scores": SCORES,
            "detection_confidence": 0.9, "face_count": 1, **kw}


def bad(t: int, note: str = "no_face", **kw) -> dict:
    return {"time_ms": t, "usable": False, "note": note, "expression": None, "score": None, "scores": None,
            "detection_confidence": None, "face_count": 0, **kw}


class TestFrameValidation(BaseTestCase):
    def test_valid_frames(self):
        FaceFrame.model_validate(good(0))
        FaceFrame.model_validate({"time_ms": 5, "usable": False, "note": "low_confidence", "detection_confidence": 0.3, "face_count": 1})

    def test_usable_frame_needs_label_and_all_seven_scores(self):
        for broken in ({**good(0), "expression": None}, {**good(0), "scores": {"happy": 1.0}}, {**good(0), "score": None}):
            with self.assertRaises(ValidationError):
                FaceFrame.model_validate(broken)

    def test_unusable_frame_cannot_carry_label_and_needs_reason(self):
        with self.assertRaises(ValidationError):
            FaceFrame.model_validate({**bad(0), "expression": "happy"})
        with self.assertRaises(ValidationError):
            FaceFrame.model_validate({**bad(0), "note": None})

    def test_free_text_and_out_of_range_rejected(self):
        for broken in ({**bad(0), "note": "foto saya"}, {**good(0), "expression": "contempt"}, {**good(0), "score": 1.5},
                       {**good(0), "scores": {**SCORES, "happy": -0.1}}, {**good(0), "time_ms": -1}, {**good(0), "face_count": 99}):
            with self.assertRaises(ValidationError):
                FaceFrame.model_validate(broken)

    def test_batch_size_limit(self):
        with self.assertRaises(ValidationError):
            FaceBatch.model_validate({"frames": []})
        with self.assertRaises(ValidationError):
            FaceBatch.model_validate({"frames": [good(i) for i in range(61)]})
        FaceBatch.model_validate({"frames": [good(i) for i in range(60)]})

    def test_consent_request(self):
        ConsentRequest.model_validate({"kind": "camera", "granted": False, "version": "v1"})
        with self.assertRaises(ValidationError):
            ConsentRequest.model_validate({"kind": "location", "granted": True, "version": "v1"})


TURNS = [
    {"turn_no": 1, "speaker": "counselor", "start_ms": 1000},
    {"turn_no": 2, "speaker": "client", "start_ms": 6000},
    {"turn_no": 3, "speaker": "counselor", "start_ms": 9000},
]


class TestSummarize(BaseTestCase):
    def test_frames_linked_to_latest_started_turn(self):
        frames = [good(500), *[good(t) for t in (1500, 2500, 3500)], *[good(t) for t in (6500, 7500, 8500)], good(9500)]
        out = summarize_face(frames, TURNS)
        self.assertEqual(out["frames_before_first_turn"], 1)
        by_turn = {r["turn_no"]: r for r in out["turns"]}
        self.assertEqual([by_turn[n]["frames"] for n in (1, 2, 3)], [3, 3, 1])
        self.assertEqual(by_turn[2]["speaker"], "client")

    def test_fewer_than_three_usable_frames_is_not_enough_data(self):
        out = summarize_face([good(1500), good(2500), bad(3500)], TURNS)
        row = out["turns"][0]
        self.assertFalse(row["enough"])
        self.assertIsNone(row["expression"])
        self.assertEqual((row["frames"], row["usable_frames"], row["unusable_reasons"]), (3, 2, {"no_face": 1}))

    def test_label_is_mean_of_usable_frames_only(self):
        sad = {e: 0.0 for e in EXPRESSIONS} | {"sad": 0.9, "neutral": 0.1}
        frames = [good(1100, expression="sad", scores=sad, score=0.9), good(1200, expression="sad", scores=sad, score=0.9),
                  good(1300), bad(1400), bad(1500, "face_too_small")]
        row = summarize_face(frames, TURNS)["turns"][0]
        self.assertTrue(row["enough"])
        self.assertEqual(row["expression"], "sad")  # rata-rata sad (0,9 + 0,9 + 0,05) / 3 mengalahkan happy (0 + 0 + 0,6) / 3
        self.assertAlmostEqual(row["scores"]["sad"], (0.9 + 0.9 + 0.05) / 3, places=3)
        self.assertEqual(row["frame_expressions"], {"sad": 2, "happy": 1})
        self.assertEqual(row["unusable_reasons"], {"no_face": 1, "face_too_small": 1})

    def test_multiple_faces_flagged_but_still_counted(self):
        row = summarize_face([good(1100), good(1200, face_count=2), good(1300)], TURNS)["turns"][0]
        self.assertTrue(row["multiple_faces"])
        self.assertTrue(row["enough"])

    def test_unusable_fraction_for_threshold_validation(self):
        out = summarize_face([good(1100), bad(1200), bad(1300, "low_confidence"), good(1400)], TURNS)
        self.assertEqual((out["frames_total"], out["frames_unusable"], out["unusable_fraction"]), (4, 2, 0.5))
        self.assertIsNone(summarize_face([], TURNS)["unusable_fraction"])


class TestEndpoints(BaseTestCase):
    def setUp(self):
        super().setUp()
        self.user = self.get_sample_user(user_id=10)
        self.session = {"id": 5, "student_id": 10, "status": "in_progress"}

    def send(self, consent=True, session=None, user=None):
        payload = FaceBatch.model_validate({"frames": [good(1000), bad(2000)]})
        with patch("api.face.get_session_by_id", AsyncMock(return_value=session or self.session)), \
             patch("api.face.latest_consent", AsyncMock(return_value=consent)), \
             patch("api.face.save_face_frames", AsyncMock(return_value=2)) as save:
            res = self.run_async(send_face_observations(5, payload, user=user or self.user, conn=AsyncMock()))
        return res, save

    def test_saves_batch_for_owner_with_consent(self):
        res, save = self.send()
        self.assertEqual(res, {"saved": 2, "received": 2})
        self.assertEqual([f["time_ms"] for f in save.call_args.args[2]], [1000, 2000])
        self.assertNotIn("image", save.call_args.args[2][0])

    def test_rejected_without_camera_consent(self):
        for consent in (None, False):
            with self.assertRaises(HTTPException) as ctx:
                self.send(consent=consent)
            self.assertEqual(ctx.exception.status_code, 403)

    def test_rejected_for_other_student_and_finished_session(self):
        with self.assertRaises(HTTPException) as ctx:
            self.send(user=self.get_sample_user(user_id=11))
        self.assertEqual(ctx.exception.status_code, 403)
        with self.assertRaises(HTTPException) as ctx:
            self.send(session={**self.session, "status": "completed"})
        self.assertEqual(ctx.exception.status_code, 400)

    def test_consent_recorded_for_current_user(self):
        with patch("api.face.save_consent", AsyncMock()) as save:
            self.run_async(record_consent(ConsentRequest(kind="camera", granted=False, version="v1"), user=self.user, conn="conn"))
        save.assert_awaited_once_with("conn", 10, "camera", "v1", False)

    def test_observations_response_has_face_summary(self):
        with patch("api.sessions.get_session_by_id", AsyncMock(return_value={**self.session, "class_id": None})), \
             patch("api.sessions.get_vocal_observations", AsyncMock(return_value=[])), \
             patch("api.sessions.get_vocal_averages", AsyncMock(return_value=None)), \
             patch("api.sessions.latest_consent", AsyncMock(return_value=False)), \
             patch("api.sessions.get_face_frames", AsyncMock(return_value=[good(1500)])), \
             patch("api.sessions.get_session_turns", AsyncMock(return_value=TURNS)):
            res = self.run_async(get_session_observations(5, user=self.user, conn=AsyncMock()))
        self.assertEqual(res["face"]["camera_consent"], False)
        self.assertEqual(res["face"]["frames_total"], 1)
