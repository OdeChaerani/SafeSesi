"""Endpoint suara: transkripsi ucapan konselor (STT) dan audio ucapan klien (TTS). Alurnya ada di services/speech/service."""
from __future__ import annotations

import time
from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from starlette.requests import ClientDisconnect

from api.deps import FieldErrorRoute, ensure_can_view_session, ensure_session_open, ensure_session_owner, get_current_user, get_db
from core.config import get_settings
from core.errors import FieldError
from repositories.sessions import get_session_by_id
from schemas.session import Expression, VoiceFailureReport
from services.simulation.idle import ensure_session_live
from services.simulation.timing import log_speech_timing, log_voice_failure
from services.speech import service
from services.speech.service import elapsed_ms

router = APIRouter(prefix="/sessions", tags=["speech"], route_class=FieldErrorRoute)


async def _load_session(conn: asyncpg.Connection, session_id: int, stages: dict[str, float]) -> dict[str, Any]:
    t_load = time.perf_counter()
    session = await get_session_by_id(conn, session_id)
    stages["load_session"] = elapsed_ms(t_load)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sesi tidak ditemukan.")
    return session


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
    session = await _load_session(conn, session_id, stages)
    ensure_session_owner(session, user)  # hanya mahasiswa pemilik yang mengirim suara ke sesinya
    session = await ensure_session_live(conn, session)
    ensure_session_open(session)
    content_type = request.headers.get("content-type", "")
    service.check_audio_headers(content_type, request.headers.get("content-length"))

    t_body = time.perf_counter()
    try:
        audio = await request.body()
    except ClientDisconnect as exc:
        # Unggahan terputus di tengah jalan (jaringan atau proxy): catat ukuran yang dijanjikan, bukan 500.
        stages["read_body"] = elapsed_ms(t_body)
        declared = request.headers.get("content-length")
        log_speech_timing(
            "stt_preview" if preview else "stt", session_id, elapsed_ms(t_total), stages=stages,
            status="client_disconnect", error="ClientDisconnect", expected_kb=round(int(declared) / 1024, 1) if declared else None,
        )
        raise FieldError("Rekaman tidak terkirim sepenuhnya. Periksa koneksi internet, lalu rekam ulang.", 400) from exc
    stages["read_body"] = elapsed_ms(t_body)
    return await service.transcribe_turn(session_id, audio, content_type, preview, get_settings(), t_total, stages)


@router.post("/{session_id}/voice-failure", status_code=status.HTTP_204_NO_CONTENT)
async def report_voice_failure(
    session_id: int,
    payload: VoiceFailureReport,
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> Response:
    """Frontend melaporkan suara klien yang tidak diputar (autoplay diblokir, audio gagal didekode, dst.) agar tercatat di log."""
    session = await _load_session(conn, session_id, {})
    ensure_session_owner(session, user)
    log_voice_failure(session_id, payload.reason, payload.turn_no, payload.context_state)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{session_id}/turns/{turn_no}/audio")
async def client_turn_audio(
    session_id: int,
    turn_no: int,
    expression: Expression = "neutral",
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> Response:
    """Audio ucapan klien (mp3 base64) + cue viseme untuk lip-sync + waktu per huruf untuk subtitle."""
    t_total = time.perf_counter()
    stages: dict[str, float] = {}
    session = await _load_session(conn, session_id, stages)
    await ensure_can_view_session(conn, session, user)
    payload = await service.client_turn_audio_json(conn, session, turn_no, expression, get_settings(), t_total, stages)
    return Response(content=payload, media_type="application/json", headers={"Cache-Control": "private, max-age=3600"})
