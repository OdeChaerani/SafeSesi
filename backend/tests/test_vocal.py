"""Pengamatan vokal: pengukuran (audio buatan), rata-rata sesi, token, dan penyimpanan. Tanpa layanan luar."""
from __future__ import annotations

import io
from unittest.mock import AsyncMock, MagicMock, patch

import av
import numpy as np
from fastapi import HTTPException

from api.sessions import end_active_session, get_session_observations
from api.speech import transcribe_counselor_audio
from core.security import create_vocal_token, decode_access_token, decode_vocal_token
from repositories.observations import finalize_vocal_summary
from schemas.session import CreateTurnRequest
from services.observations.vocal import (
    count_syllables,
    measure_vocal,
    session_summary,
    speech_segments,
    spell_number,
)
from services.simulation.orchestrator import _save_turn_pair
from services.speech.stt import Transcript
from tests.base import BaseTestCase

TEXT = "Apa yang paling kamu khawatirkan sekarang"  # 14 suku kata
SETTINGS = MagicMock(JWT_SECRET="rahasia-uji-" * 4)


def webm(seconds: float, hz: float = 200.0, amplitude: float = 0.3, noise: bool = False) -> bytes:
    """Rekaman webm/opus buatan: nada dengan harmonik (mirip suara bernada) atau derau."""
    rate = 48_000
    t = np.arange(int(rate * seconds)) / rate
    if noise:
        wave = np.random.default_rng(1).normal(0, amplitude / 3, len(t))
    else:
        wave = amplitude * sum(np.sin(2 * np.pi * hz * k * t) / k for k in (1, 2, 3)) / 1.8
    out = io.BytesIO()
    with av.open(out, "w", format="webm") as container:
        stream = container.add_stream("libopus", rate=rate, layout="mono")
        frame = av.AudioFrame.from_ndarray(wave.astype(np.float32).reshape(1, -1), format="flt", layout="mono")
        frame.sample_rate = rate
        for packet in [*stream.encode(frame), *stream.encode(None)]:
            container.mux(packet)
    return out.getvalue()


def words(*spans: tuple[float, float]) -> list[dict]:
    return [{"word": "x", "start_ms": round(a * 1000), "end_ms": round(b * 1000)} for a, b in spans]


class TestSyllables(BaseTestCase):
    def test_indonesian_syllables_and_final_diphthong(self):
        for text, expected in (("saya", 2), ("pantai", 2), ("pulau", 2), ("main", 2), ("mau", 1), (TEXT, 14), ("", 0)):
            self.assertEqual(count_syllables(text), expected, text)

    def test_digits_are_spelled(self):
        self.assertEqual(spell_number(2), "dua")
        self.assertEqual(spell_number(11), "sebelas")
        self.assertEqual(spell_number(25), "dua puluh lima")
        self.assertEqual(spell_number(115), "seratus lima belas")
        self.assertEqual(spell_number(2026), "dua ribu dua puluh enam")
        self.assertEqual(count_syllables("2 minggu"), count_syllables("dua minggu"))


class TestSegments(BaseTestCase):
    def test_pause_of_half_second_or_more_splits(self):
        got = speech_segments(words((0.0, 0.4), (0.8, 1.2), (1.7, 2.0)))
        self.assertEqual(got, [(0.0, 1.2), (1.7, 2.0)])  # jeda 0,4 digabung; jeda 0,5 dipisah


class TestMeasure(BaseTestCase):
    def test_pitch_energy_and_rate_from_synthetic_tone(self):
        result = measure_vocal(webm(4.0), words((0.0, 1.5), (2.5, 4.0)), TEXT)
        self.assertTrue(result["usable"])
        self.assertAlmostEqual(result["mean_pitch"], 200, delta=4)
        self.assertAlmostEqual(result["speaking_rate"], 14 / 3.0, delta=0.05)  # jeda 1 detik tidak dihitung
        self.assertGreater(result["mean_energy"], 0.05)
        self.assertIsNone(result["note"])

    def test_louder_and_higher_recording_gives_larger_values(self):
        quiet = measure_vocal(webm(2.0, hz=140, amplitude=0.1), words((0.0, 2.0)), TEXT)
        loud = measure_vocal(webm(2.0, hz=250, amplitude=0.4), words((0.0, 2.0)), TEXT)
        self.assertGreater(loud["mean_energy"], quiet["mean_energy"] * 2.5)
        self.assertGreater(loud["mean_pitch"], quiet["mean_pitch"] + 80)

    def test_too_short_speech_has_no_numbers(self):
        result = measure_vocal(webm(2.0), words((0.0, 0.8)), TEXT)
        self.assertFalse(result["usable"])
        self.assertEqual((result["speaking_rate"], result["mean_pitch"], result["mean_energy"]), (None, None, None))
        self.assertIn("kurang dari", result["note"])

    def test_unvoiced_audio_has_no_pitch_instead_of_zero(self):
        result = measure_vocal(webm(2.0, noise=True), words((0.0, 2.0)), TEXT)
        self.assertTrue(result["usable"])
        self.assertIsNone(result["mean_pitch"])
        self.assertIn("nada", result["note"])

    def test_few_syllables_has_no_rate(self):
        result = measure_vocal(webm(2.0), words((0.0, 2.0)), "iya")
        self.assertIsNone(result["speaking_rate"])
        self.assertIsNotNone(result["mean_pitch"])

    def test_missing_word_timing(self):
        self.assertFalse(measure_vocal(b"", [], TEXT)["usable"])


def row(i: int, rate, pitch=200.0, energy=0.1, usable=True) -> dict:
    return {"id": i, "speaking_rate": rate, "mean_pitch": pitch, "mean_energy": energy, "usable": usable}


class TestSessionSummary(BaseTestCase):
    def test_simple_mean_over_turns_and_ratios(self):
        averages, ratios = session_summary([row(1, 3.0), row(2, 4.0), row(3, 5.0), row(4, 99.0, usable=False)])
        self.assertEqual(averages["speaking_rate"], 4.0)  # giliran tidak layak tidak ikut
        self.assertEqual([r["rate_ratio"] for r in ratios], [0.75, 1.0, 1.25, None])

    def test_missing_value_is_skipped_not_zero(self):
        averages, ratios = session_summary([row(1, 4.0, None), row(2, 4.0, 100.0), row(3, 4.0, 200.0), row(4, 4.0, 300.0)])
        self.assertEqual(averages["mean_pitch"], 200.0)
        self.assertIsNone(ratios[0]["pitch_ratio"])

    def test_fewer_than_three_turns_has_no_average(self):
        averages, ratios = session_summary([row(1, 3.0), row(2, 5.0)])
        self.assertEqual(averages, {"speaking_rate": None, "mean_pitch": None, "mean_energy": None})
        self.assertIsNone(ratios[0]["rate_ratio"])


class TestVocalToken(BaseTestCase):
    def test_bound_to_session_and_text(self):
        token = create_vocal_token(5, "Halo", {"usable": True}, SETTINGS)
        self.assertEqual(decode_vocal_token(token, 5, " Halo ", SETTINGS), {"usable": True})
        self.assertIsNone(decode_vocal_token(token, 6, "Halo", SETTINGS))
        self.assertIsNone(decode_vocal_token(token, 5, "Teks lain", SETTINGS))
        self.assertIsNone(decode_vocal_token(token + "x", 5, "Halo", SETTINGS))

    def test_cannot_be_used_as_access_token(self):
        self.assertIsNone(decode_access_token(create_vocal_token(5, "Halo", {}, SETTINGS), SETTINGS))


    def test_edited_turn_keeps_original_transcript_for_the_token(self):
        req = CreateTurnRequest(content="Halo, Kak", transcript="Halo kah", words=[])
        token = create_vocal_token(5, "Halo kah", {"usable": True}, SETTINGS)
        self.assertEqual(decode_vocal_token(token, 5, req.transcript or req.content, SETTINGS), {"usable": True})


class TestTranscribeEndpoint(BaseTestCase):
    def call(self, audio: bytes, preview: bool = False):
        request = MagicMock(headers={"content-type": "audio/webm"})
        request.body = AsyncMock(return_value=audio)
        session = {"id": 5, "student_id": 10, "status": "in_progress"}
        transcript = Transcript(text=TEXT, words=words((0.0, 2.0)), duration_ms=2000)

        async def in_thread(fn, *args):
            return fn(*args)

        with patch("api.speech.get_session_by_id", AsyncMock(return_value=session)), \
             patch("api.speech.transcribe", AsyncMock(return_value=transcript)), \
             patch("api.speech.get_settings", return_value=SETTINGS), \
             patch("api.speech.asyncio.to_thread", in_thread):
            return self.run_async(transcribe_counselor_audio(5, request, preview=preview, user=self.get_sample_user(), conn=AsyncMock()))

    def test_final_transcript_carries_signed_measures(self):
        res = self.call(webm(2.0))
        measures = decode_vocal_token(res["vocal_token"], 5, TEXT, SETTINGS)
        self.assertAlmostEqual(measures["mean_pitch"], 200, delta=4)

    def test_preview_is_not_measured(self):
        self.assertNotIn("vocal_token", self.call(webm(2.0), preview=True))

    def test_unreadable_audio_still_returns_transcript(self):
        res = self.call(b"bukan audio" * 500)
        self.assertEqual(res["text"], TEXT)
        self.assertFalse(decode_vocal_token(res["vocal_token"], 5, TEXT, SETTINGS)["usable"])


class TestPersistence(BaseTestCase):
    @patch("services.simulation.orchestrator.save_client_state", new_callable=AsyncMock, return_value=9)
    @patch("services.simulation.orchestrator.save_turn", new_callable=AsyncMock, side_effect=[41, 42])
    @patch("services.simulation.orchestrator.get_next_turn_no", new_callable=AsyncMock, return_value=3)
    @patch("services.simulation.orchestrator.save_vocal_observation", new_callable=AsyncMock)
    def test_observation_saved_for_counselor_turn(self, save_vocal, _next, _save, _state):
        conn = self.create_mock_connection()
        measures = {"usable": True, "mean_pitch": 200}
        self.run_async(_save_turn_pair(conn, 5, "Halo", "Iya", {}, 0, 900, [], vocal=measures))
        save_vocal.assert_awaited_once_with(conn, 5, 41, measures)

    @patch("services.simulation.orchestrator.save_client_state", new_callable=AsyncMock, return_value=9)
    @patch("services.simulation.orchestrator.save_turn", new_callable=AsyncMock, side_effect=[41, 42])
    @patch("services.simulation.orchestrator.get_next_turn_no", new_callable=AsyncMock, return_value=3)
    @patch("services.simulation.orchestrator.save_vocal_observation", new_callable=AsyncMock)
    def test_typed_turn_saves_nothing(self, save_vocal, _next, _save, _state):
        self.run_async(_save_turn_pair(self.create_mock_connection(), 5, "Halo", "Iya", {}, 0, 0))
        save_vocal.assert_not_called()

    def test_finalize_writes_ratios_and_average(self):
        conn = self.create_mock_connection()
        conn.fetch.return_value = [row(1, 3.0), row(2, 4.0), row(3, 5.0)]
        self.run_async(finalize_vocal_summary(conn, 5))
        self.assertEqual([r[1] for r in conn.executemany.call_args.args[1]], [0.75, 1.0, 1.25])
        self.assertEqual(conn.execute.call_args.args[1:3], (5, 4.0))

    def test_finalize_without_observations_writes_nothing(self):
        conn = self.create_mock_connection()
        conn.fetch.return_value = []
        self.run_async(finalize_vocal_summary(conn, 5))
        conn.execute.assert_not_called()

    def test_summary_failure_does_not_block_ending_session(self):
        session = {"id": 5, "student_id": 10, "status": "in_progress"}
        done = {"id": 5, "status": "completed", "duration_seconds": 60, "ended_at": "2026-12-02T00:00:00Z"}
        with patch("api.sessions.get_session_by_id", AsyncMock(return_value=session)), \
             patch("api.sessions._acquire_turn_lock_or_409", AsyncMock(return_value=AsyncMock())), \
             patch("api.sessions.end_session", AsyncMock(return_value=done)), \
             patch("api.sessions.finalize_vocal_summary", AsyncMock(side_effect=RuntimeError("db"))) as finalize:
            res = self.run_async(end_active_session(5, None, user=self.get_sample_user(), conn=AsyncMock()))
        finalize.assert_awaited_once()
        self.assertEqual(res["status"], "completed")


class TestObservationsEndpoint(BaseTestCase):
    def call(self, user, session):
        with patch("api.sessions.get_session_by_id", AsyncMock(return_value=session)), \
             patch("api.sessions.get_vocal_observations", AsyncMock(return_value=[{"id": 1, "turn_no": 1, "usable": True}])), \
             patch("api.sessions.get_vocal_averages", AsyncMock(return_value=None)):
            return self.run_async(get_session_observations(5, user=user, conn=AsyncMock()))

    def test_owner_sees_turns_without_internal_ids(self):
        res = self.call(self.get_sample_user(user_id=10), {"id": 5, "student_id": 10, "class_id": None})
        self.assertEqual(res["vocal"]["turns"], [{"turn_no": 1, "usable": True}])

    def test_other_student_forbidden(self):
        with self.assertRaises(HTTPException) as ctx:
            self.call(self.get_sample_user(user_id=11), {"id": 5, "student_id": 10, "class_id": None})
        self.assertEqual(ctx.exception.status_code, 403)
