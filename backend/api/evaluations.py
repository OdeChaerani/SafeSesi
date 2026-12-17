"""Mulai dan baca evaluasi MITI sebuah sesi. Pemeriksaan akses di sini; aturannya ada di services/evaluation/service."""
from __future__ import annotations

from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from api.deps import FieldErrorRoute, ensure_can_view_session, ensure_session_owner, get_current_user, get_db, sees_coding_debug
from core.config import get_settings
from repositories.sessions import get_session_by_id
from services.evaluation import service
from services.simulation.idle import ensure_session_live

router = APIRouter(prefix="/sessions", tags=["evaluations"], route_class=FieldErrorRoute)


async def _load_session(conn: asyncpg.Connection, session_id: int) -> dict[str, Any]:
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sesi tidak ditemukan.")
    return session


@router.post("/{session_id}/evaluation")
async def start_evaluation(
    session_id: int,
    request: Request,
    response: Response,
    conn: asyncpg.Connection = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Mulai evaluasi sesi milik pemanggil yang sudah selesai; evaluasi yang ada dikembalikan."""
    session = await _load_session(conn, session_id)
    ensure_session_owner(session, user)  # hanya mahasiswa pemilik yang memulai evaluasi
    session = await ensure_session_live(conn, session)
    payload, accepted = await service.start_evaluation(conn, request.app.state.db_pool, get_settings(), session)
    if accepted:
        response.status_code = status.HTTP_202_ACCEPTED
    return payload


@router.get("/{session_id}/evaluation")
async def get_evaluation(
    session_id: int,
    conn: asyncpg.Connection = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    session = await _load_session(conn, session_id)
    # Mahasiswa: sesi sendiri. Dosen: sesi kelas yang dikelolanya. Admin: tidak (BRD 7.1 no. 16, BRD 5).
    await ensure_can_view_session(conn, session, user)
    return await service.evaluation_report(conn, session_id, sees_coding_debug(user))
