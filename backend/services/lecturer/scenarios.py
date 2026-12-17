"""Aturan skenario milik dosen (BRD 6.1.3). Skenario milik orang lain dijawab 404, sama seperti yang tidak ada."""
from __future__ import annotations

from typing import Any

import asyncpg

from core.errors import FieldError
from repositories.lecturer.scenarios import (
    create_scenario,
    get_content,
    lock_own_scenario,
    publish_scenario,
    soft_delete_scenario,
    update_scenario,
)
from schemas.lecturer.scenario import ScenarioInput


async def _own_or_404(conn: asyncpg.Connection, scenario_id: int, owner_id: int) -> dict[str, Any]:
    scenario = await lock_own_scenario(conn, scenario_id, owner_id)
    if not scenario:
        raise FieldError("Skenario tidak ditemukan.", 404)
    return scenario


async def _detail(conn: asyncpg.Connection, scenario: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": scenario["id"],
        "visibility": scenario["visibility"],
        "class_count": scenario["class_count"],
        "can_publish": scenario["visibility"] == "class" and not scenario["open_activity"],
        "content": await get_content(conn, scenario),
    }


async def create_own(conn: asyncpg.Connection, owner_id: int, payload: ScenarioInput) -> dict[str, Any]:
    async with conn.transaction():
        scenario_id = await create_scenario(conn, owner_id, payload)
        return await _detail(conn, await _own_or_404(conn, scenario_id, owner_id))


async def get_own(conn: asyncpg.Connection, owner_id: int, scenario_id: int) -> dict[str, Any]:
    async with conn.transaction():
        return await _detail(conn, await _own_or_404(conn, scenario_id, owner_id))


async def update_own(conn: asyncpg.Connection, owner_id: int, scenario_id: int, payload: ScenarioInput) -> dict[str, Any]:
    async with conn.transaction():
        await _own_or_404(conn, scenario_id, owner_id)
        await update_scenario(conn, scenario_id, payload)
        return await _detail(conn, await _own_or_404(conn, scenario_id, owner_id))


async def delete_own(conn: asyncpg.Connection, owner_id: int, scenario_id: int) -> None:
    async with conn.transaction():
        scenario = await _own_or_404(conn, scenario_id, owner_id)
        if scenario["class_count"]:
            raise FieldError("Skenario masih ditugaskan ke kelas, jadi belum bisa dihapus.", 409)
        await soft_delete_scenario(conn, scenario_id)


async def publish_own(conn: asyncpg.Connection, owner_id: int, scenario_id: int) -> dict[str, Any]:
    async with conn.transaction():
        scenario = await _own_or_404(conn, scenario_id, owner_id)
        if scenario["open_activity"]:
            raise FieldError(
                "Kegiatan kelas dengan skenario ini belum selesai. Katalog bisa ditambah setelah semua tenggatnya lewat.", 409
            )
        await publish_scenario(conn, scenario_id)
        return await _detail(conn, await _own_or_404(conn, scenario_id, owner_id))
