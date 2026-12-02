"""Persetujuan kamera dan penerimaan pengamatan wajah. Browser mengirim hanya hasil analisis, tidak ada gambar."""
from __future__ import annotations

from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, status

from api.deps import ensure_session_owner, get_current_user, get_db, require_role
from repositories.observations import latest_consent, save_consent, save_face_frames
from repositories.sessions import get_session_by_id
from schemas.observation import ConsentRequest, FaceBatch

router = APIRouter(tags=["face"])


@router.post("/consents", status_code=status.HTTP_204_NO_CONTENT)
async def record_consent(
    payload: ConsentRequest,
    user: dict[str, Any] = Depends(require_role("student")),
    conn: asyncpg.Connection = Depends(get_db),
) -> None:
    """Mencatat persetujuan (atau penolakan) mahasiswa; riwayatnya disimpan, yang terakhir berlaku."""
    await save_consent(conn, user["id"], payload.kind, payload.version, payload.granted)


@router.post("/sessions/{session_id}/face-observations")
async def send_face_observations(
    session_id: int,
    payload: FaceBatch,
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> dict[str, int]:
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Sesi dengan ID {session_id} tidak ditemukan.")
    ensure_session_owner(session, user)
    if session["status"] == "completed":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Sesi latihan ini sudah selesai.")
    # Tanpa persetujuan kamera yang berlaku, data wajah tidak diterima.
    if not await latest_consent(conn, user["id"], "camera"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Persetujuan kamera belum diberikan.")
    saved = await save_face_frames(conn, session_id, [f.model_dump(mode="json") for f in payload.frames])
    return {"saved": saved, "received": len(payload.frames)}
