"""Tinjauan dosen atas sesi kelas (nilai 0-100 wajib + catatan opsional). Evaluasi tidak wajib selesai.

Hak akses mengikuti api/deps.py: dosen hanya sesi kelas yang dikelolanya dan sudah selesai; mahasiswa
hanya sesinya sendiri dan melihat nilai serta catatan dari semua dosen yang sudah menilai.
"""
from __future__ import annotations

from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, status

from api.deps import ensure_can_view_session, get_current_user, get_db, require_role
from repositories.reviews import delete_review, find_other_graded_session, get_session_student, list_reviews, upsert_review
from repositories.sessions import get_session_by_id
from schemas.lecturer import ReviewRequest, ReviewsResponse

router = APIRouter(prefix="/sessions", tags=["reviews"])


async def _viewable_session(conn: asyncpg.Connection, session_id: int, user: dict[str, Any]) -> None:
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sesi tidak ditemukan.")
    await ensure_can_view_session(conn, session, user)


async def _reviews_for(conn: asyncpg.Connection, session_id: int, user: dict[str, Any]) -> dict[str, Any]:
    rows = await list_reviews(conn, session_id)
    average = round(sum(r["score"] for r in rows) / len(rows), 1) if rows else None
    if user["role"] == "lecturer":
        return {
            "reviews": [{**r, "is_mine": r["reviewer_id"] == user["id"]} for r in rows],
            "score_average": average,
            "student": await get_session_student(conn, session_id),
            "graded_elsewhere": await find_other_graded_session(conn, session_id, user["id"]),
        }
    return {"reviews": rows, "score_average": average}


@router.get("/{session_id}/reviews", response_model=ReviewsResponse)
async def get_reviews(
    session_id: int,
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    await _viewable_session(conn, session_id, user)
    return await _reviews_for(conn, session_id, user)


@router.put("/{session_id}/review", response_model=ReviewsResponse)
async def put_review(
    session_id: int,
    payload: ReviewRequest,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Beri nilai (wajib) dan catatan (opsional), atau ubah keduanya. Hanya baris milik dosen pemanggil yang berubah."""
    await _viewable_session(conn, session_id, user)
    if not await upsert_review(conn, session_id, user["id"], payload.note, payload.score):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Nilai sudah diberikan pada sesi lain untuk tugas ini. Batalkan nilai itu dulu bila ingin menilai sesi ini.",
        )
    return await _reviews_for(conn, session_id, user)


@router.delete("/{session_id}/review", status_code=status.HTTP_204_NO_CONTENT)
async def remove_review(
    session_id: int,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> None:
    await _viewable_session(conn, session_id, user)
    if not await delete_review(conn, session_id, user["id"]):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Belum ada nilai dari dosen ini pada sesi ini.")
