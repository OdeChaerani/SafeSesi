"""Dosen menambah latihan ke kelasnya, mengubah tenggat atau penguncian, dan menghapus penugasan."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, status

from api.deps import get_db, require_role
from repositories.classes import get_class
from repositories.lecturer import get_managed_class
from repositories.lecturer_assignments import (
    add_assignment,
    delete_assignment,
    has_class_sessions,
    list_assignable,
    lock_assignable,
    lock_assignment,
    update_assignment,
)
from schemas.lecturer_assignment import AssignableScenario, AssignmentInput, DueInput

router = APIRouter(prefix="/lecturer/classes/{class_id}", tags=["lecturer-assignments"])


async def _require_managed(conn: asyncpg.Connection, class_id: int, user: dict[str, Any]) -> None:
    if not await get_class(conn, class_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kelas tidak ditemukan.")
    if not await get_managed_class(conn, user["id"], class_id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Anda tidak mengelola kelas ini.")


def _require_future(due_at: datetime | None) -> None:
    if due_at is not None and due_at <= datetime.now(timezone.utc):
        raise HTTPException(status_code=422, detail="Tenggat harus di masa depan.")


async def _assignment_or_404(conn: asyncpg.Connection, class_id: int, scenario_id: int) -> dict[str, Any]:
    assignment = await lock_assignment(conn, class_id, scenario_id)
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Latihan tidak ditemukan di kelas ini.")
    return assignment


@router.get("/assignable-scenarios", response_model=list[AssignableScenario])
async def assignable_scenarios(
    class_id: int,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    await _require_managed(conn, class_id, user)
    return await list_assignable(conn, user["id"], class_id)


@router.post("/scenarios", status_code=status.HTTP_204_NO_CONTENT)
async def assign(
    class_id: int,
    payload: AssignmentInput,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> None:
    await _require_managed(conn, class_id, user)
    _require_future(payload.due_at)
    try:
        async with conn.transaction():
            if not await lock_assignable(conn, user["id"], payload.scenario_id):
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skenario tidak ditemukan.")
            await add_assignment(conn, class_id, payload.scenario_id, user["id"], payload.due_at, payload.lock_after_due)
    except asyncpg.UniqueViolationError:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Skenario ini sudah ada di kelas.")


@router.put("/scenarios/{scenario_id}", status_code=status.HTTP_204_NO_CONTENT)
async def change_due(
    class_id: int,
    scenario_id: int,
    payload: DueInput,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> None:
    await _require_managed(conn, class_id, user)
    async with conn.transaction():
        assignment = await _assignment_or_404(conn, class_id, scenario_id)
        # Tenggat lama yang sudah lewat boleh tetap, misalnya saat hanya mengubah penguncian.
        if payload.due_at != assignment["due_at"]:
            _require_future(payload.due_at)
        await update_assignment(conn, class_id, scenario_id, payload.due_at, payload.lock_after_due)


@router.delete("/scenarios/{scenario_id}", status_code=status.HTTP_204_NO_CONTENT)
async def unassign(
    class_id: int,
    scenario_id: int,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> None:
    await _require_managed(conn, class_id, user)
    async with conn.transaction():
        await _assignment_or_404(conn, class_id, scenario_id)
        # shortcut: sesi yang dimulai tepat bersamaan bisa lolos; kunci baris juga di jalur mulai sesi bila perlu.
        if await has_class_sessions(conn, class_id, scenario_id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Sudah ada mahasiswa yang punya sesi pada latihan ini. Ubah tenggat atau kunci saja.",
            )
        await delete_assignment(conn, class_id, scenario_id)
