"""Skenario milik dosen: daftar, buat, ubah, hapus, dan tambahkan ke katalog (BRD 6.1.3).

Skenario milik orang lain dijawab 404, sama seperti yang tidak ada.
"""
from __future__ import annotations

from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, status

from api.deps import get_db, require_role
from repositories.lecturer_scenarios import (
    create_scenario,
    get_content,
    list_own_scenarios,
    lock_own_scenario,
    publish_scenario,
    soft_delete_scenario,
    update_scenario,
)
from schemas.lecturer_scenario import OwnScenarioDetail, OwnScenarioRow, ScenarioInput

router = APIRouter(prefix="/lecturer/scenarios", tags=["lecturer-scenarios"])


async def _own_or_404(conn: asyncpg.Connection, scenario_id: int, user: dict[str, Any]) -> dict[str, Any]:
    scenario = await lock_own_scenario(conn, scenario_id, user["id"])
    if not scenario:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Skenario tidak ditemukan.")
    return scenario


async def _detail(conn: asyncpg.Connection, scenario: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": scenario["id"],
        "visibility": scenario["visibility"],
        "class_count": scenario["class_count"],
        "can_publish": scenario["visibility"] == "class" and not scenario["open_activity"],
        "content": await get_content(conn, scenario),
    }


@router.get("", response_model=list[OwnScenarioRow])
async def own_scenarios(
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    return await list_own_scenarios(conn, user["id"])


@router.post("", response_model=OwnScenarioDetail, status_code=status.HTTP_201_CREATED)
async def post_scenario(
    payload: ScenarioInput,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    async with conn.transaction():
        scenario_id = await create_scenario(conn, user["id"], payload)
        return await _detail(conn, await _own_or_404(conn, scenario_id, user))


@router.get("/{scenario_id}", response_model=OwnScenarioDetail)
async def scenario_detail(
    scenario_id: int,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    async with conn.transaction():
        return await _detail(conn, await _own_or_404(conn, scenario_id, user))


@router.put("/{scenario_id}", response_model=OwnScenarioDetail)
async def put_scenario(
    scenario_id: int,
    payload: ScenarioInput,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    async with conn.transaction():
        await _own_or_404(conn, scenario_id, user)
        await update_scenario(conn, scenario_id, payload)
        return await _detail(conn, await _own_or_404(conn, scenario_id, user))


@router.delete("/{scenario_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_scenario(
    scenario_id: int,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> None:
    async with conn.transaction():
        scenario = await _own_or_404(conn, scenario_id, user)
        if scenario["class_count"]:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Skenario masih ditugaskan ke kelas, jadi belum bisa dihapus.",
            )
        await soft_delete_scenario(conn, scenario_id)


@router.post("/{scenario_id}/publish", response_model=OwnScenarioDetail)
async def publish(
    scenario_id: int,
    user: dict[str, Any] = Depends(require_role("lecturer")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    async with conn.transaction():
        scenario = await _own_or_404(conn, scenario_id, user)
        if scenario["open_activity"]:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Kegiatan kelas dengan skenario ini belum selesai. Katalog bisa ditambah setelah semua tenggatnya lewat.",
            )
        await publish_scenario(conn, scenario_id)
        return await _detail(conn, await _own_or_404(conn, scenario_id, user))
