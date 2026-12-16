"""Area dosen (baca saja): ringkasan, kelas yang diikuti, progres mahasiswa, dan sesi untuk ditinjau."""
from __future__ import annotations

from typing import Any, Literal

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Query, status

from api.deps import get_db, require_role
from repositories.classes import get_class
from repositories.lecturer import (
    get_class_progress,
    get_managed_class,
    get_summary,
    list_managed_classes,
    list_review_sessions,
)
from schemas.lecturer import LecturerClassDetail, LecturerClassRow, LecturerSummary, ReviewSessionList

router = APIRouter(prefix="/lecturer", tags=["lecturer"])


@router.get("/summary", response_model=LecturerSummary)
async def summary(
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    return await get_summary(conn, user["id"])


@router.get("/classes", response_model=list[LecturerClassRow])
async def classes(
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    return await list_managed_classes(conn, user["id"])


@router.get("/classes/{class_id}", response_model=LecturerClassDetail)
async def class_detail(
    class_id: int,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    if not await get_class(conn, class_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kelas tidak ditemukan.")
    class_info = await get_managed_class(conn, user["id"], class_id)
    if not class_info:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Kelas ini bukan kelas yang diampu.")
    return {"class_info": class_info, **await get_class_progress(conn, class_id, user["id"])}


@router.get("/sessions", response_model=ReviewSessionList)
async def sessions(
    class_id: int | None = Query(default=None),
    scenario_id: int | None = Query(default=None),
    review: Literal["pending", "done"] | None = Query(default=None),
    evaluation: Literal["incomplete"] | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1, le=10_000),
    per_page: int = Query(default=20, ge=1, le=100),
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Hanya sesi kelas yang sudah selesai dari kelas yang diikuti dosen; kelas lain menghasilkan daftar kosong."""
    return await list_review_sessions(
        conn,
        user["id"],
        class_id=class_id,
        scenario_id=scenario_id,
        review=review,
        evaluation=evaluation,
        q=q,
        limit=per_page,
        offset=(page - 1) * per_page,
    )
