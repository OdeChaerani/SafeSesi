"""Alur suara untuk sesi: transkripsi ucapan konselor (STT + pengamatan vokal) dan audio ucapan klien (TTS).

Pemeriksaan akses sesi dilakukan router. Pengukuran waktu per tahap (`stages`) dan waktu total dibawa dari router
supaya log timing tetap mencakup pemuatan sesi.
"""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import time
from typing import Any

import asyncpg

from core.config import Settings
from core.errors import FieldError
from core.security import create_vocal_token
from repositories.turns import get_turn
from services.observations.vocal import measure_vocal
from services.simulation.timing import log_speech_timing
from services.speech.stt import MAX_AUDIO_BYTES, SpeechRateLimitError, SpeechServiceError, UnusableAudioError, transcribe
from services.speech.tts import synthesize

logger = logging.getLogger("safesesi.speech")


def elapsed_ms(t0: float) -> float:
    return round((time.perf_counter() - t0) * 1000, 1)


def check_audio_headers(content_type: str, content_length: str | None) -> None:
    """Tolak berkas yang bukan audio atau terlalu besar sebelum isi permintaan dibaca."""
    if not content_type.startswith("audio/"):
        logger.warning("Rekaman ditolak: content-type %r bukan audio (diharapkan audio/webm atau sejenisnya)", content_type)
        raise FieldError("Rekaman tidak dikenali. Coba rekam ulang.", 415)
    if int(content_length or 0) > MAX_AUDIO_BYTES:
        raise FieldError("Rekaman terlalu panjang.", 413)


async def _vocal_token(session_id: int, audio: bytes, words: list[dict[str, Any]], text: str, settings: Settings) -> str | None:
    """Ukur suara selagi audio masih di memori. Gagal mengukur tidak menggagalkan transkripsi."""
    try:
        measures = await asyncio.to_thread(measure_vocal, audio, words, text)
    except Exception:
        logger.exception("Pengamatan vokal sesi #%s gagal", session_id)
        measures = {"speaking_rate": None, "mean_pitch": None, "mean_energy": None, "usable": False,
                    "note": "Rekaman tidak bisa dianalisis."}
    return create_vocal_token(session_id, text, measures, settings)


async def transcribe_turn(
    session_id: int,
    audio: bytes,
    content_type: str,
    preview: bool,
    settings: Settings,
    t_total: float,
    stages: dict[str, float],
) -> dict[str, Any]:
    """Teks dan kata berwaktu dari rekaman; bukan preview ditambah token pengamatan vokal. Audio tidak disimpan."""
    kind = "stt_preview" if preview else "stt"
    status_str = "ok"
    error_name: str | None = None
    words_count: int | None = None
    try:
        t_stt = time.perf_counter()
        try:
            transcript = await transcribe(audio, content_type, settings)
        finally:
            stages["stt_api"] = elapsed_ms(t_stt)
        words_count = len(transcript.words)
        result = {"text": transcript.text, "words": transcript.words, "duration_ms": transcript.duration_ms}
        if not preview:
            t_vocal = time.perf_counter()
            result["vocal_token"] = await _vocal_token(session_id, audio, transcript.words, transcript.text, settings)
            stages["vocal"] = elapsed_ms(t_vocal)
        return result
    except UnusableAudioError as exc:
        status_str = "unusable"
        error_name = type(exc).__name__
        raise FieldError(str(exc), 422) from exc
    except SpeechServiceError as exc:
        status_str = "error"
        error_name = type(exc).__name__
        raise FieldError(str(exc), 429 if isinstance(exc, SpeechRateLimitError) else 503) from exc
    finally:
        # preview = teks sementara selama merekam (dikirim berkala), bukan transkrip giliran.
        extra: dict[str, Any] = {"audio_kb": round(len(audio) / 1024, 1), "status": status_str}
        if words_count is not None:
            extra["words"] = words_count
        if error_name is not None:
            extra["error"] = error_name
        log_speech_timing(kind, session_id, elapsed_ms(t_total), stages=stages, **extra)


async def client_turn_audio_json(
    conn: asyncpg.Connection,
    session: dict[str, Any],
    turn_no: int,
    expression: str,
    settings: Settings,
    t_total: float,
    stages: dict[str, float],
) -> str:
    """JSON berisi audio ucapan klien (mp3 base64), cue viseme untuk lip-sync, dan waktu per huruf untuk subtitle.

    Hanya teks giliran klien yang tersimpan yang disintesis, bukan teks bebas. `expression` hanya memilih
    tag emosi dari daftar tetap (netral = tanpa tag).
    """
    session_id = session["id"]
    t_turn = time.perf_counter()
    turn = await get_turn(conn, session_id, turn_no)
    stages["load_turn"] = elapsed_ms(t_turn)
    if not turn or turn["speaker"] != "client":
        raise FieldError("Giliran klien tidak ditemukan.", 404)
    snapshot = session.get("scenario_snapshot") or {}
    if isinstance(snapshot, str):
        snapshot = json.loads(snapshot)

    status_str = "ok"
    error_name: str | None = None
    audio_kb: float | None = None
    try:
        t_tts = time.perf_counter()
        try:
            persona = snapshot.get("persona") or {}
            speech = await synthesize(
                turn["content"], persona.get("gender"), settings, expression=expression, avatar_file=persona.get("avatar_file")
            )
        finally:
            stages["tts_api"] = elapsed_ms(t_tts)
        t_encode = time.perf_counter()
        payload = json.dumps(
            {
                "audio_base64": base64.b64encode(speech.audio).decode("ascii"),
                "visemes": speech.visemes,
                "char_end_ms": speech.char_end_ms,
            }
        )
        stages["encode"] = elapsed_ms(t_encode)
        audio_kb = round(len(speech.audio) / 1024, 1)
        return payload
    except SpeechServiceError as exc:
        status_str = "error"
        error_name = type(exc).__name__
        raise FieldError(str(exc), 503) from exc
    finally:
        extra: dict[str, Any] = {"turn_no": turn_no, "chars": len(turn["content"]), "status": status_str}
        if audio_kb is not None:
            extra["audio_kb"] = audio_kb
        if error_name is not None:
            extra["error"] = error_name
        log_speech_timing("tts", session_id, elapsed_ms(t_total), stages=stages, **extra)
