from __future__ import annotations

import json
from typing import Any
import asyncpg

from repositories.sql import active_session, counted_completed
from repositories.turns import get_timeline


async def create_session(
    conn: asyncpg.Connection,
    student_id: int,
    scenario_id: int,
    scenario_snapshot: dict[str, Any] | str,
    class_id: int | None = None,
    parent_session_id: int | None = None,
) -> dict[str, Any]:
    """Menyimpan sesi konseling baru ke tabel sessions."""
    snapshot_json = (
        scenario_snapshot
        if isinstance(scenario_snapshot, str)
        else json.dumps(scenario_snapshot)
    )

    row = await conn.fetchrow(
        """
        INSERT INTO sessions (
            student_id, scenario_id, class_id, parent_session_id, scenario_snapshot, status, started_at
        ) VALUES (
            $1, $2, $3, $4, $5::jsonb, 'in_progress', now()
        )
        RETURNING id, student_id, scenario_id, class_id, parent_session_id, scenario_snapshot, status, started_at, ended_at, duration_seconds, end_reason
        """,
        student_id,
        scenario_id,
        class_id,
        parent_session_id,
        snapshot_json,
    )
    result = dict(row)
    if isinstance(result["scenario_snapshot"], str):
        result["scenario_snapshot"] = json.loads(result["scenario_snapshot"])
    return result


async def get_session_by_id(conn: asyncpg.Connection, session_id: int) -> dict[str, Any] | None:
    """Mengambil sesi yang belum dihapus berdasarkan ID.

    elapsed_ms: waktu nyata sejak sesi dibuat (garis waktu sesi). idle_seconds: lama tanpa aktivitas, yaitu sejak
    giliran terakhir tersimpan (atau sejak sesi dibuat bila belum ada giliran). Keduanya dihitung dengan jam database.
    """
    row = await conn.fetchrow(
        """
        SELECT id, student_id, scenario_id, class_id, parent_session_id, scenario_snapshot, status, started_at, ended_at, duration_seconds,
               CASE WHEN status = 'completed' THEN COALESCE(end_reason, 'manual') END AS end_reason,
               GREATEST(0, floor(EXTRACT(EPOCH FROM (now() - started_at)) * 1000))::bigint AS elapsed_ms,
               GREATEST(0, floor(EXTRACT(EPOCH FROM (now() - COALESCE(
                   (SELECT max(t.created_at) FROM turns t WHERE t.session_id = sessions.id), started_at)))))::bigint AS idle_seconds
        FROM sessions
        WHERE id = $1 AND deleted_at IS NULL
        """,
        session_id,
    )
    if not row:
        return None
    res = dict(row)
    if isinstance(res["scenario_snapshot"], str):
        res["scenario_snapshot"] = json.loads(res["scenario_snapshot"])
    return res


async def has_continuation(conn: asyncpg.Connection, session_id: int) -> bool:
    """True bila sesi sudah punya sesi lanjutan yang belum dihapus. Panggil di dalam transaksi."""
    # Baris induk dikunci sampai transaksi selesai, agar dua permintaan bersamaan tidak sama-sama lolos.
    await conn.execute("SELECT 1 FROM sessions WHERE id = $1 FOR UPDATE", session_id)
    return await conn.fetchval(
        "SELECT EXISTS (SELECT 1 FROM sessions WHERE parent_session_id = $1 AND deleted_at IS NULL)",
        session_id,
    )


async def end_session(conn: asyncpg.Connection, session_id: int, reason: str = "manual") -> dict[str, Any] | None:
    """Mengakhiri sesi konseling: status='completed', end_reason, ended_at, dan durasi.

    manual: berakhir sekarang, durasi = waktu nyata sejak sesi dibuat (garis waktu sesi adalah jam dinding).
    idle: berakhir pada giliran terakhir (ended_at = saat giliran itu tersimpan, durasi = akhir giliran itu),
    bukan saat mahasiswa kembali; sesi tanpa giliran berakhir kosong (ended_at = started_at, durasi 0).
    Dipanggil sambil memegang lock giliran, jadi tidak ada giliran baru di antara baca dan tulis.
    """
    timeline = await get_timeline(conn, session_id)
    ended_ms = timeline["end_ms"] if reason == "idle" else max(timeline["end_ms"], timeline["wall_ms"])
    row = await conn.fetchrow(
        """
        UPDATE sessions
        SET status = 'completed',
            end_reason = $2,
            ended_at = CASE WHEN $2 = 'idle'
                            THEN COALESCE((SELECT max(t.created_at) FROM turns t WHERE t.session_id = sessions.id), started_at)
                            ELSE now() END,
            duration_seconds = $3
        WHERE id = $1 AND status = 'in_progress'
        RETURNING id, student_id, scenario_id, class_id, parent_session_id, scenario_snapshot, status, started_at, ended_at, duration_seconds, end_reason
        """,
        session_id,
        reason,
        ended_ms // 1000,
    )
    if not row:
        return None
    res = dict(row)
    if isinstance(res["scenario_snapshot"], str):
        res["scenario_snapshot"] = json.loads(res["scenario_snapshot"])
    return res


async def idle_session_ids(conn: asyncpg.Connection, limit_minutes: int, *, student_id: int) -> list[int]:
    """Sesi in_progress milik mahasiswa yang sudah melewati batas diam (kandidat penutupan malas)."""
    rows = await conn.fetch(
        f"""
        SELECT s.id FROM sessions s
        WHERE s.student_id = $1 AND s.status = 'in_progress' AND {active_session("s")}
          AND now() - COALESCE((SELECT max(t.created_at) FROM turns t WHERE t.session_id = s.id), s.started_at)
              > make_interval(mins => $2)
        """,
        student_id,
        limit_minutes,
    )
    return [r["id"] for r in rows]


# Status evaluasi terbaru sebuah sesi (LATERAL: aman bila suatu saat ada lebih dari satu baris).
_LATEST_EVALUATION = """
    LEFT JOIN LATERAL (
        SELECT e.status::text AS status FROM evaluations e
        WHERE e.session_id = s.id ORDER BY e.id DESC LIMIT 1
    ) ev ON TRUE
"""


async def list_student_sessions(
    conn: asyncpg.Connection,
    student_id: int,
    *,
    kind: str = "all",
    scenario_id: int | None = None,
    status: str | None = None,
    limit: int = 100,
) -> dict[str, Any]:
    """Riwayat sesi milik mahasiswa (terbaru dulu) beserta hitungan untuk ringkasan beranda.

    Hanya field publik yang diambil dari snapshot (judul skenario dan nama klien); persona lengkap,
    kasus, hidden facts, dan kondisi klien tidak ikut dibaca.
    """
    args: list[Any] = [student_id]
    conditions = ["s.student_id = $1", active_session("s")]
    if kind == "independent":
        conditions.append("s.class_id IS NULL")
    elif kind == "class":
        conditions.append("s.class_id IS NOT NULL")
    if scenario_id is not None:
        args.append(scenario_id)
        conditions.append(f"s.scenario_id = ${len(args)}")
    if status is not None:
        args.append(status)
        conditions.append(f"s.status::text = ${len(args)}")
    args.append(limit)

    rows = await conn.fetch(
        f"""
        SELECT s.id, s.scenario_id, s.class_id, s.parent_session_id, s.status::text AS status,
               s.started_at, s.ended_at, s.duration_seconds,
               CASE WHEN s.status = 'completed' THEN COALESCE(s.end_reason, 'manual') END AS end_reason,
               EXISTS (SELECT 1 FROM turns tt WHERE tt.session_id = s.id) AS has_turns,
               s.scenario_snapshot #>> '{{scenario,title}}' AS scenario_title,
               s.scenario_snapshot #>> '{{persona,name}}' AS client_name,
               cl.name AS class_name,
               COALESCE(ev.status, 'none') AS evaluation_status,
               COUNT(*) OVER () AS total_count
        FROM sessions s
        LEFT JOIN classes cl ON cl.id = s.class_id AND cl.deleted_at IS NULL
        {_LATEST_EVALUATION}
        WHERE {" AND ".join(conditions)}
        ORDER BY s.started_at DESC, s.id DESC
        LIMIT ${len(args)}
        """,
        *args,
    )
    counts = await conn.fetchrow(
        f"""
        SELECT count(*) AS total_sessions,
               count(*) FILTER (WHERE {counted_completed("s")}) AS completed_sessions,
               count(*) FILTER (WHERE {counted_completed("s")} AND ev.status IS NULL) AS awaiting_evaluation,
               count(*) FILTER (WHERE {counted_completed("s")} AND ev.status = 'failed') AS evaluation_failed,
               COALESCE(sum(s.duration_seconds) FILTER (WHERE {counted_completed("s")}), 0) AS total_duration_seconds
        FROM sessions s
        {_LATEST_EVALUATION}
        WHERE s.student_id = $1 AND {active_session("s")}
        """,
        student_id,
    )
    items = []
    for r in rows:
        item = dict(r)
        item.pop("total_count", None)
        item["kind"] = "class" if item["class_id"] is not None else "independent"
        item["scenario_title"] = item["scenario_title"] or ""
        item["client_name"] = item["client_name"] or ""
        items.append(item)
    return {
        "items": items,
        "total": rows[0]["total_count"] if rows else 0,
        **dict(counts),
    }


async def attempt_sessions(conn: asyncpg.Connection, session_id: int) -> list[dict[str, Any]]:
    """Semua sesi satu percobaan (akar sampai lanjutannya) yang memuat `session_id`, yang belum dihapus.

    Percobaan = sesi tanpa induk beserta lanjutannya; data lama yang bercabang tetap satu percobaan (sama dengan frontend).
    """
    rows = await conn.fetch(
        """
        WITH RECURSIVE up AS (
            SELECT id, parent_session_id, 0 AS depth FROM sessions WHERE id = $1 AND deleted_at IS NULL
            UNION ALL
            SELECT s.id, s.parent_session_id, up.depth + 1
            FROM sessions s JOIN up ON s.id = up.parent_session_id WHERE s.deleted_at IS NULL
        ), down AS (
            (SELECT id FROM up ORDER BY depth DESC LIMIT 1)
            UNION ALL
            SELECT s.id FROM sessions s JOIN down ON s.parent_session_id = down.id WHERE s.deleted_at IS NULL
        )
        SELECT s.id, s.student_id, s.class_id, s.status::text AS status FROM sessions s JOIN down USING (id) FOR UPDATE OF s
        """,
        session_id,
    )
    return [dict(r) for r in rows]


async def independent_sessions_of_scenario(conn: asyncpg.Connection, student_id: int, scenario_id: int) -> list[dict[str, Any]]:
    """Sesi latihan mandiri (tanpa kelas) mahasiswa untuk satu skenario, yang belum dihapus."""
    rows = await conn.fetch(
        """
        SELECT id, student_id, class_id, status::text AS status FROM sessions
        WHERE student_id = $1 AND scenario_id = $2 AND class_id IS NULL AND deleted_at IS NULL FOR UPDATE
        """,
        student_id,
        scenario_id,
    )
    return [dict(r) for r in rows]


async def soft_delete_sessions(conn: asyncpg.Connection, session_ids: list[int]) -> int:
    """Menandai sesi terhapus (deleted_at). Baris dibuang permanen oleh purge_deleted_sessions."""
    result = await conn.execute(
        "UPDATE sessions SET deleted_at = now() WHERE id = ANY($1::bigint[]) AND deleted_at IS NULL", session_ids
    )
    return int(result.split()[-1])
