"""Tinjauan dosen atas sesi kelas (nilai 0-100 wajib + catatan opsional). Evaluasi tidak wajib selesai.

Hak akses mengikuti api/deps.py: dosen hanya sesi kelas yang dikelolanya dan sudah selesai; mahasiswa
hanya sesinya sendiri dan melihat nilai serta catatan dari semua dosen yang sudah menilai.
Aturannya ada di services/lecturer/reviews.
"""
from __future__ import annotations

from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, status

from api.deps import FieldErrorRoute, ensure_can_view_session, get_current_user, get_db, require_role
from repositories.sessions import get_session_by_id
from schemas.lecturer.overview import ReviewRequest, ReviewsResponse
from services.lecturer import reviews

router = APIRouter(prefix="/sessions", tags=["reviews"], route_class=FieldErrorRoute)

Lecturer = Depends(require_role("lecturer"))
Db = Depends(get_db)


async def _viewable_session(conn: asyncpg.Connection, session_id: int, user: dict[str, Any]) -> None:
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sesi tidak ditemukan.")
    await ensure_can_view_session(conn, session, user)


@router.get("/{session_id}/reviews", response_model=ReviewsResponse)
async def get_reviews(session_id: int, user: dict[str, Any] = Depends(get_current_user), conn: asyncpg.Connection = Db) -> Any:
    await _viewable_session(conn, session_id, user)
    return await reviews.reviews_for(conn, session_id, user)


@router.put("/{session_id}/review", response_model=ReviewsResponse)
async def put_review(session_id: int, payload: ReviewRequest, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> Any:
    """Beri nilai (wajib) dan catatan (opsional), atau ubah keduanya."""
    await _viewable_session(conn, session_id, user)
    return await reviews.save_review(conn, session_id, user, payload)


@router.delete("/{session_id}/review", status_code=status.HTTP_204_NO_CONTENT)
async def remove_review(session_id: int, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> None:
    await _viewable_session(conn, session_id, user)
    await reviews.remove_review(conn, session_id, user["id"])
