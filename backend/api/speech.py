"""Endpoint suara: transkripsi ucapan konselor (STT) dan audio ucapan klien (TTS)."""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import time
from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from api.deps import ensure_can_view_session, ensure_session_open, ensure_session_owner, get_current_user, get_db
from core.config import get_settings
from core.security import create_vocal_token
from repositories.sessions import get_session_by_id
from schemas.session import Expression
from repositories.turns import get_turn
from services.observations.vocal import measure_vocal
from services.simulation.idle import ensure_session_live
from services.simulation.timing import log_speech_timing
from services.speech.stt import MAX_AUDIO_BYTES, SpeechServiceError, UnusableAudioError, transcribe
from services.speech.tts import synthesize

router = APIRouter(prefix="/sessions", tags=["speech"])
logger = logging.getLogger("safesesi.speech")


async def _vocal_token(session_id: int, audio: bytes, words: list[dict[str, Any]], text: str) -> str | None:
    """Ukur suara selagi audio masih di memori. Gagal mengukur tidak menggagalkan transkripsi."""
    try:
        measures = await asyncio.to_thread(measure_vocal, audio, words, text)
    except Exception:
        logger.exception("Pengamatan vokal sesi #%s gagal", session_id)
        measures = {"speaking_rate": None, "mean_pitch": None, "mean_energy": None, "usable": False,
                    "note": "Rekaman tidak bisa dianalisis."}
    return create_vocal_token(session_id, text, measures, get_settings())


async def _load_session(conn: asyncpg.Connection, session_id: int) -> dict[str, Any]:
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sesi tidak ditemukan.")
    return session


def _elapsed_ms(t0: float) -> float:
    return round((time.perf_counter() - t0) * 1000, 1)


@router.post("/{session_id}/transcribe")
async def transcribe_counselor_audio(
    session_id: int,
    request: Request,
    preview: bool = False,
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> dict[str, Any]:
    """Body = audio mentah (mis. audio/webm). Hasilnya ditinjau mahasiswa sebelum dikirim sebagai giliran.

    Audio hanya ada di memori selama permintaan ini dan tidak disimpan (BRD 7.1 no. 7).
    """
    t_total = time.perf_counter()
    stages: dict[str, float] = {}
    t_load = time.perf_counter()
    session = await _load_session(conn, session_id)
    stages["load_session"] = _elapsed_ms(t_load)
    ensure_session_owner(session, user)  # hanya mahasiswa pemilik yang mengirim suara ke sesinya
    session = await ensure_session_live(conn, session)
    ensure_session_open(session)
    content_type = request.headers.get("content-type", "")
    if not content_type.startswith("audio/"):
        logger.warning("Rekaman ditolak: content-type %r bukan audio (diharapkan audio/webm atau sejenisnya)", content_type)
        raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Rekaman tidak dikenali. Coba rekam ulang.")
    if int(request.headers.get("content-length") or 0) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Rekaman terlalu panjang.")

    t_body = time.perf_counter()
    audio = await request.body()
    stages["read_body"] = _elapsed_ms(t_body)

    kind = "stt_preview" if preview else "stt"
    status_str = "ok"
    error_name: str | None = None
    words_count: int | None = None
    try:
        t_stt = time.perf_counter()
        try:
            transcript = await transcribe(audio, content_type, get_settings())
        finally:
            stages["stt_api"] = _elapsed_ms(t_stt)
        words_count = len(transcript.words)
        result = {"text": transcript.text, "words": transcript.words, "duration_ms": transcript.duration_ms}
        if not preview:
            t_vocal = time.perf_counter()
            result["vocal_token"] = await _vocal_token(session_id, audio, transcript.words, transcript.text)
            stages["vocal"] = _elapsed_ms(t_vocal)
        return result
    except UnusableAudioError as exc:
        status_str = "unusable"
        error_name = type(exc).__name__
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)) from exc
    except SpeechServiceError as exc:
        status_str = "error"
        error_name = type(exc).__name__
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    finally:
        # preview = teks sementara selama merekam (dikirim berkala), bukan transkrip giliran.
        extra: dict[str, Any] = {"audio_kb": round(len(audio) / 1024, 1), "status": status_str}
        if words_count is not None:
            extra["words"] = words_count
        if error_name is not None:
            extra["error"] = error_name
        log_speech_timing(kind, session_id, _elapsed_ms(t_total), stages=stages, **extra)


@router.get("/{session_id}/turns/{turn_no}/audio")
async def client_turn_audio(
    session_id: int,
    turn_no: int,
    expression: Expression = "neutral",
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> Response:
    """Audio ucapan klien (mp3 base64) + cue viseme untuk lip-sync + waktu per huruf untuk subtitle.

    Hanya teks giliran klien yang tersimpan yang disintesis, bukan teks bebas. `expression` hanya memilih
    tag emosi dari daftar tetap (netral = tanpa tag).
    """
    t_total = time.perf_counter()
    stages: dict[str, float] = {}

    t_load = time.perf_counter()
    session = await _load_session(conn, session_id)
    stages["load_session"] = _elapsed_ms(t_load)
    await ensure_can_view_session(conn, session, user)

    t_turn = time.perf_counter()
    turn = await get_turn(conn, session_id, turn_no)
    stages["load_turn"] = _elapsed_ms(t_turn)
    if not turn or turn["speaker"] != "client":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Giliran klien tidak ditemukan.")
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
                turn["content"], persona.get("gender"), get_settings(), expression=expression, avatar_file=persona.get("avatar_file")
            )
        finally:
            stages["tts_api"] = _elapsed_ms(t_tts)
        t_encode = time.perf_counter()
        body = {
            "audio_base64": base64.b64encode(speech.audio).decode("ascii"),
            "visemes": speech.visemes,
            "char_end_ms": speech.char_end_ms,
        }
        payload = json.dumps(body)
        stages["encode"] = _elapsed_ms(t_encode)
        audio_kb = round(len(speech.audio) / 1024, 1)
        return Response(content=payload, media_type="application/json", headers={"Cache-Control": "private, max-age=3600"})
    except SpeechServiceError as exc:
        status_str = "error"
        error_name = type(exc).__name__
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    finally:
        extra: dict[str, Any] = {"turn_no": turn_no, "chars": len(turn["content"]), "status": status_str}
        if audio_kb is not None:
            extra["audio_kb"] = audio_kb
        if error_name is not None:
            extra["error"] = error_name
        log_speech_timing("tts", session_id, _elapsed_ms(t_total), stages=stages, **extra)
