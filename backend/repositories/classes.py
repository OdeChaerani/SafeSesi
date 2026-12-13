"""Kelas pengguna: daftar kelas yang terhubung dengan akun dan keanggotaannya."""
from __future__ import annotations

from typing import Any

import asyncpg

from repositories.sql import active_session, counted_completed

# Nama dosen = anggota aktif kelas yang berperan lecturer (class_members tidak punya kolom peran).
_LECTURERS = """
    ARRAY(
        SELECT u.name
        FROM class_members lm
        JOIN users u ON u.id = lm.user_id
        WHERE lm.class_id = cl.id AND lm.deleted_at IS NULL
          AND u.role = 'lecturer' AND u.deleted_at IS NULL
        ORDER BY u.name
    )
"""


_STUDENT_COUNT = """
    (SELECT count(*) FROM class_members sm
       JOIN users su ON su.id = sm.user_id AND su.deleted_at IS NULL AND su.role = 'student'
      WHERE sm.class_id = cl.id AND sm.deleted_at IS NULL)
"""


async def list_user_classes(conn: asyncpg.Connection, user_id: int) -> list[dict[str, Any]]:
    """Kelas aktif tempat pengguna menjadi anggota (mahasiswa: diikuti; dosen: dikelola)."""
    rows = await conn.fetch(
        f"""
        SELECT cl.id, cl.name, cl.academic_year,
               {_LECTURERS} AS lecturers,
               (SELECT count(*) FROM class_scenarios cs
                  JOIN scenarios sc ON sc.id = cs.scenario_id AND sc.deleted_at IS NULL
                 WHERE cs.class_id = cl.id) AS scenario_count,
               -- Skenario kelas yang sudah diselesaikan pengguna ini di kelas itu (ada sesi berstatus completed).
               (SELECT count(DISTINCT cs.scenario_id) FROM class_scenarios cs
                  JOIN scenarios sc ON sc.id = cs.scenario_id AND sc.deleted_at IS NULL
                  JOIN sessions se ON se.scenario_id = cs.scenario_id AND se.class_id = cs.class_id
                                  AND se.student_id = $1 AND {active_session('se')} AND {counted_completed('se')}
                 WHERE cs.class_id = cl.id) AS completed_count,
               -- Tenggat terdekat yang belum lewat, dari latihan yang belum diselesaikan pengguna ini.
               (SELECT min(COALESCE(o.due_at, cs.due_at)) FROM class_scenarios cs
                  JOIN scenarios sc ON sc.id = cs.scenario_id AND sc.deleted_at IS NULL
                  LEFT JOIN class_scenario_overrides o ON o.class_id = cs.class_id AND o.scenario_id = cs.scenario_id AND o.student_id = $1
                 WHERE cs.class_id = cl.id AND COALESCE(o.due_at, cs.due_at) > now()
                   AND NOT EXISTS (SELECT 1 FROM sessions se
                                    WHERE se.scenario_id = cs.scenario_id AND se.class_id = cs.class_id
                                      AND se.student_id = $1 AND {active_session('se')} AND {counted_completed('se')})) AS next_due_at
        FROM class_members cm
        JOIN classes cl ON cl.id = cm.class_id AND cl.deleted_at IS NULL
        WHERE cm.user_id = $1 AND cm.deleted_at IS NULL
        ORDER BY cl.academic_year DESC, cl.name ASC
        """,
        user_id,
    )
    return [dict(r) for r in rows]


async def get_class(conn: asyncpg.Connection, class_id: int) -> dict[str, Any] | None:
    row = await conn.fetchrow(
        f"""
        SELECT cl.id, cl.name, cl.academic_year, {_LECTURERS} AS lecturers, {_STUDENT_COUNT} AS student_count
        FROM classes cl
        WHERE cl.id = $1 AND cl.deleted_at IS NULL
        """,
        class_id,
    )
    return dict(row) if row else None


async def is_class_member(conn: asyncpg.Connection, class_id: int, user_id: int) -> bool:
    return bool(
        await conn.fetchval(
            "SELECT EXISTS (SELECT 1 FROM class_members WHERE class_id = $1 AND user_id = $2 AND deleted_at IS NULL)",
            class_id,
            user_id,
        )
    )


# ---- Pengelolaan kelas oleh admin (kelas nonaktif = deleted_at terisi; tidak pernah dihapus baris) ----

_ADMIN_CLASS_COLS = """
    cl.id, cl.name, cl.academic_year, (cl.deleted_at IS NULL) AS active,
    (SELECT count(*) FROM class_members cm JOIN users u ON u.id = cm.user_id
      WHERE cm.class_id = cl.id AND cm.deleted_at IS NULL AND u.deleted_at IS NULL AND u.role = 'student') AS student_count,
    (SELECT count(*) FROM class_members cm JOIN users u ON u.id = cm.user_id
      WHERE cm.class_id = cl.id AND cm.deleted_at IS NULL AND u.deleted_at IS NULL AND u.role = 'lecturer') AS lecturer_count
"""


async def admin_list_classes(conn: asyncpg.Connection, include_inactive: bool) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        f"""
        SELECT {_ADMIN_CLASS_COLS} FROM classes cl
        WHERE $1 OR cl.deleted_at IS NULL
        ORDER BY (cl.deleted_at IS NULL) DESC, cl.academic_year DESC, cl.name
        """,
        include_inactive,
    )
    return [dict(r) for r in rows]


async def admin_get_class(conn: asyncpg.Connection, class_id: int) -> dict[str, Any] | None:
    """Kelas aktif maupun nonaktif."""
    row = await conn.fetchrow(f"SELECT {_ADMIN_CLASS_COLS} FROM classes cl WHERE cl.id = $1", class_id)
    return dict(row) if row else None


async def create_class(conn: asyncpg.Connection, name: str, academic_year: str) -> int:
    """Melempar UniqueViolationError bila kelas aktif dengan nama dan tahun yang sama sudah ada."""
    return await conn.fetchval(
        "INSERT INTO classes (name, academic_year) VALUES ($1, $2) RETURNING id", name, academic_year
    )


async def update_class(conn: asyncpg.Connection, class_id: int, name: str | None, academic_year: str | None) -> bool:
    """Mengubah kelas aktif; False bila tidak ada atau sudah nonaktif."""
    row = await conn.fetchval(
        """
        UPDATE classes SET name = COALESCE($2, name), academic_year = COALESCE($3, academic_year)
        WHERE id = $1 AND deleted_at IS NULL RETURNING id
        """,
        class_id,
        name,
        academic_year,
    )
    return row is not None


async def set_class_active(conn: asyncpg.Connection, class_id: int, active: bool) -> bool:
    """Menonaktifkan atau mengaktifkan lagi. False bila kelas tidak ada atau sudah dalam keadaan itu."""
    row = await conn.fetchval(
        """
        UPDATE classes SET deleted_at = CASE WHEN $2 THEN NULL ELSE now() END
        WHERE id = $1 AND (deleted_at IS NULL) <> $2 RETURNING id
        """,
        class_id,
        active,
    )
    return row is not None


async def list_class_members(conn: asyncpg.Connection, class_id: int) -> list[dict[str, Any]]:
    # shortcut: tanpa paginasi (kelas berisi puluhan sampai ratusan orang), tambahkan bila kelas lebih besar.
    rows = await conn.fetch(
        """
        SELECT u.id AS user_id, u.name, u.email, u.role::text AS role, s.npm, l.nip
        FROM class_members cm
        JOIN users u ON u.id = cm.user_id AND u.deleted_at IS NULL
        LEFT JOIN students s ON s.user_id = u.id
        LEFT JOIN lecturers l ON l.user_id = u.id
        WHERE cm.class_id = $1 AND cm.deleted_at IS NULL
        ORDER BY (u.role = 'lecturer') DESC, u.name
        """,
        class_id,
    )
    return [dict(r) for r in rows]


async def lookup_students_by_npm(conn: asyncpg.Connection, class_id: int, npms: list[str]) -> list[dict[str, Any]]:
    """Mahasiswa aktif yang NPM-nya ada di `npms` (sudah dinormalkan), dan apakah sudah anggota kelas."""
    rows = await conn.fetch(
        """
        SELECT u.id AS user_id, u.name, s.npm,
               EXISTS (SELECT 1 FROM class_members cm
                        WHERE cm.class_id = $1 AND cm.user_id = u.id AND cm.deleted_at IS NULL) AS already_member
        FROM students s JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL
        WHERE lower(s.npm) = ANY($2::text[])
        ORDER BY s.npm
        """,
        class_id,
        npms,
    )
    return [dict(r) for r in rows]


async def get_users_for_membership(conn: asyncpg.Connection, user_ids: list[int]) -> dict[int, dict[str, Any]]:
    rows = await conn.fetch(
        """
        SELECT u.id, u.role::text AS role, s.npm
        FROM users u LEFT JOIN students s ON s.user_id = u.id
        WHERE u.id = ANY($1::bigint[]) AND u.deleted_at IS NULL
        """,
        user_ids,
    )
    return {r["id"]: dict(r) for r in rows}


async def add_class_members(conn: asyncpg.Connection, class_id: int, user_ids: list[int]) -> list[int]:
    """Memasukkan anggota; yang sudah aktif di kelas itu dilewati. Mengembalikan ID yang benar-benar masuk."""
    rows = await conn.fetch(
        """
        INSERT INTO class_members (class_id, user_id)
        SELECT $1, uid FROM unnest($2::bigint[]) AS uid
        ON CONFLICT (class_id, user_id) WHERE deleted_at IS NULL DO NOTHING
        RETURNING user_id
        """,
        class_id,
        user_ids,
    )
    return [r["user_id"] for r in rows]


async def remove_class_member(conn: asyncpg.Connection, class_id: int, user_id: int) -> bool:
    row = await conn.fetchval(
        "UPDATE class_members SET deleted_at = now() WHERE class_id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING id",
        class_id,
        user_id,
    )
    return row is not None


async def lecturer_teaches_student(conn: asyncpg.Connection, lecturer_id: int, student_id: int) -> bool:
    """Dosen dan mahasiswa itu sama-sama anggota aktif satu kelas yang masih aktif."""
    return bool(
        await conn.fetchval(
            """
            SELECT EXISTS (
                SELECT 1
                FROM class_members lm
                JOIN class_members sm ON sm.class_id = lm.class_id AND sm.deleted_at IS NULL AND sm.user_id = $2
                JOIN classes c ON c.id = lm.class_id AND c.deleted_at IS NULL
                WHERE lm.user_id = $1 AND lm.deleted_at IS NULL
            )
            """,
            lecturer_id,
            student_id,
        )
    )
