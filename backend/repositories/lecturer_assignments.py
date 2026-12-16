"""Penugasan skenario ke kelas (class_scenarios). Pemanggil wajib sudah memastikan dosen mengelola kelasnya."""
from __future__ import annotations

from datetime import datetime
from typing import Any

import asyncpg

from repositories.sql import active_session

# Yang boleh ditugaskan dosen $1: skenario katalog atau miliknya sendiri, yang belum dihapus.
_ASSIGNABLE = "sc.deleted_at IS NULL AND (sc.visibility = 'catalog' OR sc.owner_id = $1)"

LIST_ASSIGNABLE_SQL = f"""
    SELECT sc.id, sc.title, sc.change_target, sc.visibility::text AS visibility,
           COALESCE(sc.owner_id = $1, false) AS owned,
           EXISTS (SELECT 1 FROM class_scenarios cs WHERE cs.class_id = $2 AND cs.scenario_id = sc.id) AS assigned,
           p.name AS client_name, p.age AS client_age, p.gender AS client_gender, p.avatar_file AS client_avatar_file,
           COALESCE(NULLIF(p.occupation, ''), NULLIF(p.education, ''), 'Klien Virtual') AS client_role,
           c.initial_summary
    FROM scenarios sc
    JOIN scenario_personas p ON p.scenario_id = sc.id
    JOIN scenario_cases c ON c.scenario_id = sc.id
    WHERE {_ASSIGNABLE}
    ORDER BY sc.title, sc.id
"""
# FOR SHARE: skenario tidak bisa dihapus di tengah penugasan (hapus memakai FOR UPDATE).
LOCK_ASSIGNABLE_SQL = f"SELECT sc.id FROM scenarios sc WHERE sc.id = $2 AND {_ASSIGNABLE} FOR SHARE"
INSERT_SQL = """
    INSERT INTO class_scenarios (class_id, scenario_id, assigned_by, due_at, lock_after_due, max_attempts, required_sessions)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
"""
GET_SQL = "SELECT due_at FROM class_scenarios WHERE class_id = $1 AND scenario_id = $2 FOR UPDATE"
UPDATE_SQL = """
    UPDATE class_scenarios SET due_at = $3, lock_after_due = $4, max_attempts = $5, required_sessions = $6
    WHERE class_id = $1 AND scenario_id = $2
"""
HAS_SESSIONS_SQL = f"""
    SELECT EXISTS (SELECT 1 FROM sessions se
                   WHERE se.class_id = $1 AND se.scenario_id = $2 AND {active_session('se')})
"""
DELETE_SQL = "DELETE FROM class_scenarios WHERE class_id = $1 AND scenario_id = $2"


async def list_assignable(conn: asyncpg.Connection, lecturer_id: int, class_id: int) -> list[dict[str, Any]]:
    return [dict(r) for r in await conn.fetch(LIST_ASSIGNABLE_SQL, lecturer_id, class_id)]


async def lock_assignable(conn: asyncpg.Connection, lecturer_id: int, scenario_id: int) -> bool:
    return await conn.fetchval(LOCK_ASSIGNABLE_SQL, lecturer_id, scenario_id) is not None


async def add_assignment(
    conn: asyncpg.Connection, class_id: int, scenario_id: int, lecturer_id: int,
    due_at: datetime | None, lock_after_due: bool, max_attempts: int, required_sessions: int,
) -> None:
    await conn.execute(INSERT_SQL, class_id, scenario_id, lecturer_id, due_at, lock_after_due, max_attempts, required_sessions)


async def lock_assignment(conn: asyncpg.Connection, class_id: int, scenario_id: int) -> dict[str, Any] | None:
    row = await conn.fetchrow(GET_SQL, class_id, scenario_id)
    return dict(row) if row else None


async def update_assignment(
    conn: asyncpg.Connection, class_id: int, scenario_id: int, due_at: datetime | None, lock_after_due: bool,
    max_attempts: int, required_sessions: int,
) -> None:
    await conn.execute(UPDATE_SQL, class_id, scenario_id, due_at, lock_after_due, max_attempts, required_sessions)


async def has_class_sessions(conn: asyncpg.Connection, class_id: int, scenario_id: int) -> bool:
    return bool(await conn.fetchval(HAS_SESSIONS_SQL, class_id, scenario_id))


async def delete_assignment(conn: asyncpg.Connection, class_id: int, scenario_id: int) -> None:
    await conn.execute(DELETE_SQL, class_id, scenario_id)
