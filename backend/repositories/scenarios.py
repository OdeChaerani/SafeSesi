from __future__ import annotations

import json
from typing import Any
import asyncpg

from repositories.sql import active_session, counted_attempt, counted_completed
from schemas.scenario import DEFAULT_MIN_DISCLOSURE_LEVEL


async def get_scenario_by_id(conn: asyncpg.Connection, scenario_id: int) -> dict[str, Any] | None:
    """Mengambil metadata skenario yang belum dihapus."""
    row = await conn.fetchrow(
        """
        SELECT id, title, owner_id, visibility, change_target, created_at, updated_at
        FROM scenarios
        WHERE id = $1 AND deleted_at IS NULL
        """,
        scenario_id,
    )
    return dict(row) if row else None


async def build_scenario_snapshot(conn: asyncpg.Connection, scenario_id: int) -> dict[str, Any] | None:
    """Memanggil fungsi SQL build_scenario_snapshot(:scenario_id) untuk menghasilkan snapshot JSONB.

    Fungsi SQL memakai to_jsonb(baris), sehingga scenario_hidden_facts.min_disclosure_level
    dan scenario_cases.initial_summary ikut terbawa otomatis. Default di bawah hanya
    jaring pengaman bila kolom belum ada di database.
    """
    val = await conn.fetchval(
        "SELECT build_scenario_snapshot($1)",
        scenario_id,
    )
    if not val:
        return None
    snapshot = json.loads(val) if isinstance(val, str) else dict(val)

    for fact in snapshot.get("hidden_facts") or []:
        fact.setdefault("min_disclosure_level", DEFAULT_MIN_DISCLOSURE_LEVEL)
    if isinstance(snapshot.get("case"), dict):
        snapshot["case"].setdefault("initial_summary", None)
    return snapshot


async def validate_catalog_access(conn: asyncpg.Connection, scenario_id: int) -> bool:
    """Validasi apakah skenario tersedia di katalog umum untuk latihan mandiri."""
    row = await conn.fetchrow(
        """
        SELECT 1 FROM scenarios
        WHERE id = $1 AND visibility = 'catalog' AND deleted_at IS NULL
        """,
        scenario_id,
    )
    return row is not None


async def fetch_public_scenarios(
    conn: asyncpg.Connection,
    student_id: int,
    *,
    class_id: int | None = None,
    scenario_id: int | None = None,
    catalog_only: bool = False,
) -> list[dict[str, Any]]:
    """Ringkasan PUBLIK skenario (judul, target perubahan, identitas dasar klien, ringkasan awal)
    beserta status percobaan mahasiswa. Tidak pernah memilih persona lengkap, isi kasus, hidden
    facts, atau kondisi awal klien.

    Cakupan percobaan: tanpa class_id = hanya sesi mandiri (class_id NULL); dengan class_id = hanya
    sesi di kelas itu, dan skenario harus ditetapkan untuk kelas tersebut (class_scenarios).
    Potongan SQL di bawah tetap; semua nilai masuk lewat parameter.
    """
    args: list[Any] = [student_id]
    class_join = ""
    due_cols = "NULL AS due_at, false AS lock_after_due, NULL AS max_attempts, NULL AS required_sessions"  # tenggat hanya ada pada skenario kelas; tanpa cast agar SQL tetap jalan di SQLite (tes)
    due_group = ""
    session_scope = "se.class_id IS NULL"
    conditions = ["sc.deleted_at IS NULL"]
    if class_id is not None:
        args.append(class_id)
        # Pengaturan khusus dosen untuk mahasiswa ini (bila ada) menggantikan tenggat dan batas percobaan; tanpa itu latihan kelas satu percobaan.
        class_join = (
            f"JOIN class_scenarios cs ON cs.scenario_id = sc.id AND cs.class_id = ${len(args)} "
            "LEFT JOIN class_scenario_overrides o ON o.class_id = cs.class_id AND o.scenario_id = cs.scenario_id AND o.student_id = $1"
        )
        due_cols = "COALESCE(o.due_at, cs.due_at) AS due_at, cs.lock_after_due, COALESCE(o.max_attempts, 1) AS max_attempts, cs.required_sessions"
        due_group = ", o.due_at, o.max_attempts, cs.due_at, cs.lock_after_due, cs.required_sessions"
        session_scope = f"se.class_id = ${len(args)}"
    if catalog_only:
        conditions.append("sc.visibility = 'catalog'")
    if scenario_id is not None:
        args.append(scenario_id)
        conditions.append(f"sc.id = ${len(args)}")

    rows = await conn.fetch(
        f"""
        SELECT
            sc.id,
            sc.title,
            sc.change_target,
            p.name AS client_name,
            p.age AS client_age,
            p.gender AS client_gender,
            p.avatar_file AS client_avatar_file,
            COALESCE(NULLIF(p.occupation, ''), NULLIF(p.education, ''), 'Klien Virtual') AS client_role,
            c.initial_summary,
            COUNT(se.id) FILTER (WHERE {counted_attempt('se')}) AS total_attempts,
            COUNT(se.id) FILTER (WHERE {counted_completed('se')}) AS completed_attempts,
            -- percobaan = sesi pertama (tanpa induk) yang punya giliran; sesi lanjutan tidak menambah hitungan
            COUNT(se.id) FILTER (WHERE se.parent_session_id IS NULL AND {counted_attempt('se')}) AS attempts_used,
            CASE WHEN COUNT(se.id) FILTER (WHERE {counted_attempt('se')}) > 0 THEN 'attempted' ELSE 'unattempted' END AS attempt_status,
            MAX(se.id) FILTER (WHERE {counted_completed('se')}) AS last_completed_session_id,
            MAX(se.id) FILTER (WHERE se.status = 'in_progress') AS active_session_id,
            {due_cols}
        FROM scenarios sc
        JOIN scenario_personas p ON p.scenario_id = sc.id
        JOIN scenario_cases c ON c.scenario_id = sc.id
        {class_join}
        LEFT JOIN sessions se
            ON se.scenario_id = sc.id AND se.student_id = $1 AND {active_session('se')} AND {session_scope}
        WHERE {" AND ".join(conditions)}
        GROUP BY sc.id, p.name, p.age, p.gender, p.avatar_file, p.occupation, p.education, c.initial_summary{due_group}
        ORDER BY sc.id ASC
        """,
        *args,
    )
    return [dict(r) for r in rows]


async def get_catalog_scenarios(
    conn: asyncpg.Connection,
    student_id: int,
    search: str | None = None,
    status_filter: str = "all",
) -> dict[str, Any]:
    """Katalog skenario umum (visibility 'catalog') untuk latihan mandiri.

    Skenario khusus kelas tidak pernah muncul di sini. Status percobaan hanya menghitung sesi
    mandiri, supaya "Lanjutkan" dari katalog tidak tanpa sengaja memakai sesi kelas sebagai induk.
    """
    clean_search = search.strip() if search and search.strip() else None
    all_items = await fetch_public_scenarios(conn, student_id, catalog_only=True)
    total_count = len(all_items)
    unattempted_count = sum(1 for item in all_items if item["attempt_status"] == "unattempted")
    attempted_count = sum(1 for item in all_items if item["attempt_status"] == "attempted")

    filtered_items = all_items
    if clean_search:
        search_lower = clean_search.lower()
        filtered_items = [
            item for item in filtered_items
            if search_lower in item["title"].lower()
            or search_lower in item["client_name"].lower()
            or search_lower in (item["initial_summary"] or "").lower()
            or search_lower in item["change_target"].lower()
        ]

    if status_filter in ("unattempted", "attempted"):
        filtered_items = [item for item in filtered_items if item["attempt_status"] == status_filter]

    return {
        "items": filtered_items,
        "total": total_count,
        "unattempted_count": unattempted_count,
        "attempted_count": attempted_count,
    }


async def validate_class_access(
    conn: asyncpg.Connection, scenario_id: int, class_id: int, student_id: int
) -> bool:
    """Validasi: mahasiswa anggota AKTIF kelas itu dan skenario ditetapkan untuk kelas tersebut."""
    row = await conn.fetchrow(
        """
        SELECT 1
        FROM class_scenarios cs
        JOIN class_members cm ON cm.class_id = cs.class_id AND cm.deleted_at IS NULL
        JOIN classes cl ON cl.id = cs.class_id
        JOIN scenarios sc ON sc.id = cs.scenario_id
        WHERE cs.scenario_id = $1
          AND cs.class_id = $2
          AND cm.user_id = $3
          AND cl.deleted_at IS NULL
          AND sc.deleted_at IS NULL
        """,
        scenario_id,
        class_id,
        student_id,
    )
    return row is not None


async def is_class_scenario_locked(conn: asyncpg.Connection, scenario_id: int, class_id: int, student_id: int) -> bool:
    """True bila tenggat latihan kelas (atau tenggat khusus mahasiswa ini) sudah lewat dan dosen mengunci pengerjaan."""
    return bool(
        await conn.fetchval(
            """
            SELECT EXISTS (
                SELECT 1 FROM class_scenarios cs
                LEFT JOIN class_scenario_overrides o ON o.class_id = cs.class_id AND o.scenario_id = cs.scenario_id AND o.student_id = $3
                WHERE cs.scenario_id = $1 AND cs.class_id = $2 AND cs.lock_after_due AND COALESCE(o.due_at, cs.due_at) < now()
            )
            """,
            scenario_id,
            class_id,
            student_id,
        )
    )


async def class_sessions_used_up(conn: asyncpg.Connection, scenario_id: int, class_id: int, source_id: int) -> bool:
    """True bila percobaan yang memuat sesi `source_id` sudah memakai semua sesi yang ditetapkan dosen (required_sessions).

    Sesi dalam satu percobaan = sesi asal ditambah semua induknya yang belum dihapus.
    """
    return bool(
        await conn.fetchval(
            """
            SELECT (
                WITH RECURSIVE chain AS (
                    SELECT id, parent_session_id, deleted_at FROM sessions WHERE id = $3
                    UNION ALL
                    SELECT s.id, s.parent_session_id, s.deleted_at FROM sessions s JOIN chain c ON s.id = c.parent_session_id
                )
                SELECT count(*) FROM chain WHERE deleted_at IS NULL
            ) >= cs.required_sessions
            FROM class_scenarios cs
            WHERE cs.scenario_id = $1 AND cs.class_id = $2
            """,
            scenario_id,
            class_id,
            source_id,
        )
    )


async def class_attempts_exhausted(conn: asyncpg.Connection, scenario_id: int, class_id: int, student_id: int) -> bool:
    """True bila mahasiswa sudah memakai semua percobaan yang diizinkan dosen pada latihan kelas ini.

    Percobaan = sesi pertama (tanpa induk) yang punya giliran; sesi lanjutan memakai percobaan yang sama.
    """
    return bool(
        await conn.fetchval(
            f"""
            SELECT COALESCE(o.max_attempts, 1) <= (
                SELECT count(*) FROM sessions se
                WHERE se.class_id = cs.class_id AND se.scenario_id = cs.scenario_id AND se.student_id = $3
                  AND se.parent_session_id IS NULL AND {active_session('se')} AND {counted_attempt('se')}
            )
            FROM class_scenarios cs
            LEFT JOIN class_scenario_overrides o ON o.class_id = cs.class_id AND o.scenario_id = cs.scenario_id AND o.student_id = $3
            WHERE cs.scenario_id = $1 AND cs.class_id = $2
            """,
            scenario_id,
            class_id,
            student_id,
        )
    )
