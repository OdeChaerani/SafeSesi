"""Pengaturan khusus per mahasiswa pada latihan kelas (class_scenario_overrides). Pemanggil wajib sudah memastikan
dosen mengelola kelasnya dan penugasannya ada."""
from __future__ import annotations

from datetime import datetime
from typing import Any

import asyncpg

LIST_SQL = """
    SELECT student_id, due_at, max_attempts, reason, updated_at
    FROM class_scenario_overrides
    WHERE class_id = $1 AND scenario_id = $2
    ORDER BY updated_at DESC, id DESC
"""
GET_SQL = "SELECT due_at FROM class_scenario_overrides WHERE class_id = $1 AND scenario_id = $2 AND student_id = $3 FOR UPDATE"
UPSERT_SQL = """
    INSERT INTO class_scenario_overrides (class_id, scenario_id, student_id, due_at, max_attempts, reason, created_by)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT (class_id, scenario_id, student_id)
    DO UPDATE SET due_at = EXCLUDED.due_at, max_attempts = EXCLUDED.max_attempts, reason = EXCLUDED.reason
"""
DELETE_SQL = """
    DELETE FROM class_scenario_overrides WHERE class_id = $1 AND scenario_id = $2 AND student_id = $3 RETURNING id
"""
MEMBER_SQL = """
    SELECT 1 FROM class_members cm
    JOIN users u ON u.id = cm.user_id AND u.role = 'student' AND u.deleted_at IS NULL
    WHERE cm.class_id = $1 AND cm.user_id = $2 AND cm.deleted_at IS NULL
"""


async def list_overrides(conn: asyncpg.Connection, class_id: int, scenario_id: int) -> list[dict[str, Any]]:
    return [dict(r) for r in await conn.fetch(LIST_SQL, class_id, scenario_id)]


async def lock_override(conn: asyncpg.Connection, class_id: int, scenario_id: int, student_id: int) -> dict[str, Any] | None:
    row = await conn.fetchrow(GET_SQL, class_id, scenario_id, student_id)
    return dict(row) if row else None


async def is_active_student(conn: asyncpg.Connection, class_id: int, student_id: int) -> bool:
    return await conn.fetchval(MEMBER_SQL, class_id, student_id) is not None


async def save_override(
    conn: asyncpg.Connection, class_id: int, scenario_id: int, student_id: int,
    due_at: datetime | None, max_attempts: int | None, reason: str | None, lecturer_id: int,
) -> None:
    await conn.execute(UPSERT_SQL, class_id, scenario_id, student_id, due_at, max_attempts, reason, lecturer_id)


async def delete_override(conn: asyncpg.Connection, class_id: int, scenario_id: int, student_id: int) -> bool:
    return await conn.fetchval(DELETE_SQL, class_id, scenario_id, student_id) is not None
