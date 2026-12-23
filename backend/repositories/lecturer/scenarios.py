"""Skenario milik dosen (scenarios.owner_id). Semua query dibatasi pada pemilik dan yang belum dihapus.

Mengubah skenario tidak mengubah sesi lama: tiap sesi menyimpan snapshot sendiri.
"""
from __future__ import annotations

from typing import Any

import asyncpg

from schemas.lecturer.scenario import ScenarioInput

# Kelas aktif yang memakai skenario sc.
_CLASS_COUNT = """(SELECT count(*) FROM class_scenarios cs JOIN classes cl ON cl.id = cs.class_id AND cl.deleted_at IS NULL
                    WHERE cs.scenario_id = sc.id)"""
# Kegiatan kelas dianggap belum selesai bila ada penugasan tanpa tenggat atau tenggatnya belum lewat.
_OPEN_ACTIVITY = """EXISTS (SELECT 1 FROM class_scenarios cs JOIN classes cl ON cl.id = cs.class_id AND cl.deleted_at IS NULL
                     WHERE cs.scenario_id = sc.id AND (cs.due_at IS NULL OR cs.due_at >= now()))"""

LIST_SQL = f"""
    SELECT sc.id, sc.title, sc.visibility::text AS visibility, sc.updated_at,
           p.name AS client_name, p.age AS client_age, p.gender AS client_gender, p.avatar_file AS client_avatar_file,
           COALESCE(NULLIF(p.occupation, ''), NULLIF(p.education, ''), 'Klien Virtual') AS client_role,
           c.initial_summary, {_CLASS_COUNT} AS class_count, {_OPEN_ACTIVITY} AS open_activity
    FROM scenarios sc
    LEFT JOIN scenario_personas p ON p.scenario_id = sc.id
    LEFT JOIN scenario_cases c ON c.scenario_id = sc.id
    WHERE sc.owner_id = $1 AND sc.deleted_at IS NULL
    ORDER BY sc.updated_at DESC, sc.id DESC
"""

# FOR UPDATE: ubah, hapus, dan terbitkan pada skenario yang sama berjalan bergantian.
GET_SQL = f"""
    SELECT sc.id, sc.title, sc.change_target, sc.visibility::text AS visibility,
           {_CLASS_COUNT} AS class_count, {_OPEN_ACTIVITY} AS open_activity
    FROM scenarios sc
    WHERE sc.id = $1 AND sc.owner_id = $2 AND sc.deleted_at IS NULL
    FOR UPDATE
"""

INSERT_SCENARIO_SQL = "INSERT INTO scenarios (title, change_target, owner_id) VALUES ($1, $2, $3) RETURNING id"
UPDATE_SCENARIO_SQL = "UPDATE scenarios SET title = $2, change_target = $3 WHERE id = $1"
DELETE_SQL = "UPDATE scenarios SET deleted_at = now() WHERE id = $1"
PUBLISH_SQL = "UPDATE scenarios SET visibility = 'catalog' WHERE id = $1"
DELETE_FACTS_SQL = "DELETE FROM scenario_hidden_facts WHERE scenario_id = $1"
INSERT_FACT_SQL = """
    INSERT INTO scenario_hidden_facts (scenario_id, code, short_title, fact, sort_order, min_disclosure_level)
    VALUES ($1, $2, $3, $4, $5, $6::disclosure_level)
"""

# Tabel satu-baris per skenario: nama kolom dari kode (bukan dari pengguna), nilainya lewat parameter.
_PARTS = {
    "persona": ("scenario_personas", ["name", "age", "gender", "education", "occupation", "marital_status",
                                      "family_background", "personality", "communication_style",
                                      "additional_background", "avatar_file"]),
    "case": ("scenario_cases", ["main_problem", "history_impact", "expectation_change_context",
                                "health_condition", "initial_summary"]),
    "initial_state": ("scenario_initial_states", ["emotion_type", "emotion_cause", "disclosure_level",
                                                  "disclosure_trigger", "reasons_to_change", "reasons_to_maintain",
                                                  "ambivalence_lean", "discord_present", "discord_context",
                                                  "discord_response"]),
}
_CASTS = {"disclosure_level": "::disclosure_level", "ambivalence_lean": "::ambivalence_lean"}


def upsert_part_sql(part: str) -> str:
    table, columns = _PARTS[part]
    values = ", ".join(f"${i}{_CASTS.get(col, '')}" for i, col in enumerate(columns, start=2))
    updates = ", ".join(f"{col} = EXCLUDED.{col}" for col in columns)
    return (
        f"INSERT INTO {table} (scenario_id, {', '.join(columns)}) VALUES ($1, {values}) "
        f"ON CONFLICT (scenario_id) DO UPDATE SET {updates}"
    )


def part_select_sql(part: str) -> str:
    table, columns = _PARTS[part]
    selected = ", ".join(f"{col}::text AS {col}" if col in _CASTS else col for col in columns)
    return f"SELECT {selected} FROM {table} WHERE scenario_id = $1"


FACTS_SELECT_SQL = """
    SELECT short_title, fact, min_disclosure_level::text AS min_disclosure_level
    FROM scenario_hidden_facts WHERE scenario_id = $1 ORDER BY sort_order, id
"""


async def list_own_scenarios(conn: asyncpg.Connection, lecturer_id: int) -> list[dict[str, Any]]:
    return [dict(r) for r in await conn.fetch(LIST_SQL, lecturer_id)]


async def lock_own_scenario(conn: asyncpg.Connection, scenario_id: int, lecturer_id: int) -> dict[str, Any] | None:
    """None bila tidak ada, sudah dihapus, atau milik orang lain. Panggil di dalam transaksi."""
    row = await conn.fetchrow(GET_SQL, scenario_id, lecturer_id)
    return dict(row) if row else None


async def get_content(conn: asyncpg.Connection, scenario: dict[str, Any]) -> dict[str, Any]:
    content: dict[str, Any] = {"title": scenario["title"], "change_target": scenario["change_target"]}
    for part in _PARTS:
        row = await conn.fetchrow(part_select_sql(part), scenario["id"])
        content[part] = dict(row) if row else {}
    content["hidden_facts"] = [dict(r) for r in await conn.fetch(FACTS_SELECT_SQL, scenario["id"])]
    return content


async def _save_parts(conn: asyncpg.Connection, scenario_id: int, data: ScenarioInput) -> None:
    values = data.model_dump()
    for part, (_, columns) in _PARTS.items():
        await conn.execute(upsert_part_sql(part), scenario_id, *(values[part][col] for col in columns))
    await conn.execute(DELETE_FACTS_SQL, scenario_id)
    # Kode H1, H2, ... mengikuti urutan isian.
    for order, fact in enumerate(data.hidden_facts, start=1):
        await conn.execute(
            INSERT_FACT_SQL, scenario_id, f"H{order}", fact.short_title, fact.fact, order, fact.min_disclosure_level
        )


async def create_scenario(conn: asyncpg.Connection, lecturer_id: int, data: ScenarioInput) -> int:
    """Skenario baru selalu khusus kelas (DEFAULT visibility). Panggil di dalam transaksi."""
    scenario_id = await conn.fetchval(INSERT_SCENARIO_SQL, data.title, data.change_target, lecturer_id)
    await _save_parts(conn, scenario_id, data)
    return scenario_id


async def update_scenario(conn: asyncpg.Connection, scenario_id: int, data: ScenarioInput) -> None:
    await conn.execute(UPDATE_SCENARIO_SQL, scenario_id, data.title, data.change_target)
    await _save_parts(conn, scenario_id, data)


async def soft_delete_scenario(conn: asyncpg.Connection, scenario_id: int) -> None:
    await conn.execute(DELETE_SQL, scenario_id)


async def publish_scenario(conn: asyncpg.Connection, scenario_id: int) -> None:
    await conn.execute(PUBLISH_SQL, scenario_id)
