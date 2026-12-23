"""Query area dosen. Semuanya dibatasi pada kelas aktif yang diikuti dosen itu; sesi mandiri tidak pernah ikut.

Sesi yang bisa ditinjau = sesi kelas aktif berstatus completed. "Perlu tinjauan" dihitung per dosen:
sesi seperti itu yang belum punya baris session_reviews dari dosen tersebut.
"""
from __future__ import annotations

import re
from typing import Any

import asyncpg

from repositories.classes import _STUDENT_COUNT
from repositories.sql import active_session, counted_completed

# Kelas aktif yang diikuti dosen $1.
_MANAGED_CLASSES = """
    FROM class_members lm
    JOIN classes cl ON cl.id = lm.class_id AND cl.deleted_at IS NULL
    WHERE lm.user_id = $1 AND lm.deleted_at IS NULL
"""

# Sesi (alias se) di kelas yang diikuti dosen $1. lm unik per (kelas, user) aktif, jadi baris tidak berganda.
_MANAGED_SESSIONS = """
    FROM sessions se
    JOIN class_members lm ON lm.class_id = se.class_id AND lm.user_id = $1 AND lm.deleted_at IS NULL
    JOIN classes cl ON cl.id = se.class_id AND cl.deleted_at IS NULL
"""


def _evaluated(alias: str) -> str:
    return f"EXISTS (SELECT 1 FROM evaluations ev0 WHERE ev0.session_id = {alias}.id AND ev0.status = 'completed')"


def _visible(alias: str) -> str:
    """Sesi yang tampil bagi dosen: selesai, berisi percakapan, dan evaluasinya sudah selesai."""
    return f"({counted_completed(alias)} AND {_evaluated(alias)})"


def _reviewed_by_me(alias: str) -> str:
    return f"EXISTS (SELECT 1 FROM session_reviews r WHERE r.session_id = {alias}.id AND r.reviewer_id = $1)"


_CLASS_SELECT = f"""
    SELECT cl.id, cl.name, cl.academic_year,
           {_STUDENT_COUNT} AS student_count,
           (SELECT count(*) FROM class_scenarios cs
              JOIN scenarios sc ON sc.id = cs.scenario_id AND sc.deleted_at IS NULL
             WHERE cs.class_id = cl.id) AS scenario_count,
           (SELECT min(cs.due_at) FROM class_scenarios cs
              JOIN scenarios sc ON sc.id = cs.scenario_id AND sc.deleted_at IS NULL
             WHERE cs.class_id = cl.id AND cs.due_at > now()) AS next_due_at,
           (SELECT count(*) FROM (
                SELECT DISTINCT se.student_id, se.scenario_id
                FROM sessions se
                JOIN class_scenarios cs ON cs.class_id = se.class_id AND cs.scenario_id = se.scenario_id
                JOIN scenarios sc ON sc.id = cs.scenario_id AND sc.deleted_at IS NULL
                JOIN class_members sm ON sm.class_id = se.class_id AND sm.user_id = se.student_id AND sm.deleted_at IS NULL
                JOIN users su ON su.id = sm.user_id AND su.deleted_at IS NULL AND su.role = 'student'
                WHERE se.class_id = cl.id AND {_visible('se')} AND {active_session('se')}
           ) done) AS completed_pairs,
           (SELECT count(*) FROM sessions se
             WHERE se.class_id = cl.id AND {_visible('se')} AND {active_session('se')}
               AND NOT {_reviewed_by_me('se')}) AS pending_review_count
    {_MANAGED_CLASSES}
"""


def _class_row(row: Any) -> dict[str, Any]:
    item = dict(row)
    item["total_pairs"] = item["student_count"] * item["scenario_count"]
    return item


async def list_managed_classes(conn: asyncpg.Connection, lecturer_id: int) -> list[dict[str, Any]]:
    rows = await conn.fetch(f"{_CLASS_SELECT} ORDER BY cl.academic_year DESC, cl.name", lecturer_id)
    return [_class_row(r) for r in rows]


async def get_managed_class(conn: asyncpg.Connection, lecturer_id: int, class_id: int) -> dict[str, Any] | None:
    """None bila kelas tidak aktif atau dosen ini bukan anggotanya."""
    row = await conn.fetchrow(f"{_CLASS_SELECT} AND cl.id = $2", lecturer_id, class_id)
    return _class_row(row) if row else None


async def get_summary(conn: asyncpg.Connection, lecturer_id: int) -> dict[str, Any]:
    counts = await conn.fetchrow(
        f"""
        SELECT (SELECT count(*) {_MANAGED_CLASSES}) AS class_count,
               (SELECT count(DISTINCT sm.user_id)
                  FROM class_members lm
                  JOIN classes cl ON cl.id = lm.class_id AND cl.deleted_at IS NULL
                  JOIN class_members sm ON sm.class_id = lm.class_id AND sm.deleted_at IS NULL
                  JOIN users su ON su.id = sm.user_id AND su.deleted_at IS NULL AND su.role = 'student'
                 WHERE lm.user_id = $1 AND lm.deleted_at IS NULL) AS student_count
        """,
        lecturer_id,
    )
    sessions = await conn.fetchrow(
        f"""
        SELECT count(*) FILTER (WHERE se.ended_at >= now() - interval '7 days') AS completed_last_7_days,
               count(*) FILTER (WHERE se.ended_at >= now() - interval '14 days'
                                  AND se.ended_at < now() - interval '7 days') AS completed_previous_7_days,
               count(*) FILTER (WHERE NOT {_reviewed_by_me('se')}) AS pending_review_count
        {_MANAGED_SESSIONS}
        WHERE {_visible('se')} AND {active_session('se')}
        """,
        lecturer_id,
    )
    return {**dict(counts), **dict(sessions)}


async def get_class_progress(conn: asyncpg.Connection, class_id: int, lecturer_id: int) -> dict[str, Any]:
    """Latihan yang ditugaskan dan status tiap mahasiswa per latihan. Hanya status; isi sesi tidak dibaca.

    Pemanggil wajib sudah memastikan dosen mengelola kelas ini.
    """
    scenarios = [
        dict(r)
        for r in await conn.fetch(
            f"""
            SELECT sc.id, sc.title, cs.due_at, cs.lock_after_due, 1 AS max_attempts, cs.required_sessions,
                   -- ringkasan publik saja (seperti fetch_public_scenarios)
                   p.name AS client_name, p.age AS client_age, p.gender AS client_gender, p.avatar_file AS client_avatar_file,
                   COALESCE(NULLIF(p.occupation, ''), NULLIF(p.education, ''), 'Klien Virtual') AS client_role,
                   c.initial_summary,
                   (SELECT count(*) FROM sessions se
                     WHERE se.class_id = cs.class_id AND se.scenario_id = cs.scenario_id
                       AND {_visible('se')} AND {active_session('se')}
                       AND NOT {_reviewed_by_me('se')}) AS pending_review_count
            FROM class_scenarios cs JOIN scenarios sc ON sc.id = cs.scenario_id AND sc.deleted_at IS NULL
            LEFT JOIN scenario_personas p ON p.scenario_id = sc.id
            LEFT JOIN scenario_cases c ON c.scenario_id = sc.id
            WHERE cs.class_id = $2
            ORDER BY cs.id
            """,
            lecturer_id,
            class_id,
        )
    ]
    students = await conn.fetch(
        """
        SELECT u.id AS user_id, u.name, s.npm, extract(epoch FROM u.photo_updated_at)::bigint AS photo_v
        FROM class_members cm
        JOIN users u ON u.id = cm.user_id AND u.deleted_at IS NULL AND u.role = 'student'
        LEFT JOIN students s ON s.user_id = u.id
        WHERE cm.class_id = $1 AND cm.deleted_at IS NULL
        ORDER BY u.name
        """,
        class_id,
    )
    done = await conn.fetch(
        f"""
        SELECT se.student_id, se.scenario_id, bool_or({_visible('se')}) AS completed
        FROM sessions se
        WHERE se.class_id = $1 AND {active_session('se')}
          AND NOT ({counted_completed('se')} AND NOT {_evaluated('se')})
        GROUP BY se.student_id, se.scenario_id
        """,
        class_id,
    )
    status = {(r["student_id"], r["scenario_id"]): "completed" if r["completed"] else "in_progress" for r in done}
    return {
        "scenarios": scenarios,
        "students": [
            {
                **dict(s),
                "progress": [
                    {"scenario_id": sc["id"], "status": status.get((s["user_id"], sc["id"]), "not_started")}
                    for sc in scenarios
                ],
            }
            for s in students
        ],
    }


async def get_class_recap_rows(conn: asyncpg.Connection, class_id: int) -> tuple[list[Any], list[Any]]:
    """Bahan rekap nilai kelas: (jumlah sesi, nilai per dosen) per mahasiswa dan latihan. Hanya sesi yang tampil bagi dosen.

    Nilai dirata-ratakan per dosen (satu dosen hanya boleh menilai satu sesi per tugas, jadi biasanya satu angka).
    Pemanggil wajib sudah memastikan dosen mengelola kelas ini.
    """
    counts = await conn.fetch(
        f"""
        SELECT se.student_id, se.scenario_id, count(*) AS session_count
        FROM sessions se
        WHERE se.class_id = $1 AND {_visible('se')} AND {active_session('se')}
        GROUP BY se.student_id, se.scenario_id
        """,
        class_id,
    )
    scores = await conn.fetch(
        f"""
        SELECT se.student_id, se.scenario_id, r.reviewer_id, ru.name AS reviewer_name, avg(r.score)::float AS score
        FROM session_reviews r
        JOIN sessions se ON se.id = r.session_id
        JOIN users ru ON ru.id = r.reviewer_id
        WHERE se.class_id = $1 AND {_visible('se')} AND {active_session('se')}
        GROUP BY se.student_id, se.scenario_id, r.reviewer_id, ru.name
        ORDER BY ru.name, r.reviewer_id
        """,
        class_id,
    )
    return list(counts), list(scores)


async def list_review_sessions(
    conn: asyncpg.Connection,
    lecturer_id: int,
    *,
    class_id: int | None = None,
    scenario_id: int | None = None,
    student_id: int | None = None,
    review: str | None = None,  # 'pending' | 'done' (menurut dosen ini)
    evaluation: str | None = None,  # 'incomplete' = belum ada, diproses, atau gagal
    q: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> dict[str, Any]:
    """Sesi kelas selesai milik kelas yang dikelola. Potongan SQL tetap; semua nilai lewat parameter."""
    args: list[Any] = [lecturer_id]
    conditions = [_visible("se"), active_session("se")]

    def param(value: Any) -> str:
        args.append(value)
        return f"${len(args)}"

    if class_id is not None:
        conditions.append(f"se.class_id = {param(class_id)}")
    if scenario_id is not None:
        conditions.append(f"se.scenario_id = {param(scenario_id)}")
    if student_id is not None:
        conditions.append(f"se.student_id = {param(student_id)}")
    if review == "pending":
        conditions.append(f"NOT {_reviewed_by_me('se')}")
    elif review == "done":
        conditions.append(_reviewed_by_me("se"))
    if evaluation == "incomplete":
        conditions.append("COALESCE(ev.status, 'none') <> 'completed'")
    if q and q.strip():
        # % dan _ dari pengguna dicari apa adanya, bukan sebagai wildcard.
        pattern = param("%" + re.sub(r"([\\%_])", r"\\\1", q.strip()) + "%")
        conditions.append(f"(u.name ILIKE {pattern} OR st.npm ILIKE {pattern})")

    rows = await conn.fetch(
        f"""
        SELECT se.id, se.student_id, se.parent_session_id, u.name AS student_name, st.npm AS student_npm, u.deleted_at IS NOT NULL AS student_inactive,
               se.class_id, cl.name AS class_name, se.scenario_id,
               se.scenario_snapshot #>> '{{scenario,title}}' AS scenario_title,
               se.ended_at, se.duration_seconds,
               COALESCE(ev.status, 'none') AS evaluation_status,
               vm.pct_cr, vm.reflection_question_ratio,
               {_reviewed_by_me('se')} AS reviewed_by_me,
               (SELECT count(*) FROM session_reviews r WHERE r.session_id = se.id) AS reviewer_count,
               (SELECT r.score FROM session_reviews r WHERE r.session_id = se.id AND r.reviewer_id = $1) AS my_score,
               (SELECT round(avg(r.score), 1) FROM session_reviews r WHERE r.session_id = se.id) AS score_average,
               COUNT(*) OVER () AS total_count
        {_MANAGED_SESSIONS}
        JOIN users u ON u.id = se.student_id
        LEFT JOIN students st ON st.user_id = u.id
        LEFT JOIN LATERAL (
            SELECT e.id, e.status::text AS status FROM evaluations e
            WHERE e.session_id = se.id ORDER BY e.id DESC LIMIT 1
        ) ev ON TRUE
        LEFT JOIN v_summary_measures vm ON vm.evaluation_id = ev.id AND ev.status = 'completed'
        WHERE {" AND ".join(conditions)}
        ORDER BY se.ended_at DESC NULLS LAST, se.id DESC
        LIMIT {param(limit)} OFFSET {param(offset)}
        """,
        *args,
    )
    items = []
    for r in rows:
        item = dict(r)
        item.pop("total_count", None)
        item["scenario_title"] = item["scenario_title"] or ""
        items.append(item)
    # shortcut: total dibaca dari baris pertama, jadi halaman di luar jangkauan melaporkan 0.
    return {"items": items, "total": rows[0]["total_count"] if rows else 0}
