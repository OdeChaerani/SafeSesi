"""Tinjauan dosen atas sesi kelas: satu baris per dosen per sesi (nilai 0-100 wajib + catatan opsional)."""
from __future__ import annotations

from typing import Any

import asyncpg


# Sesi lain dari mahasiswa, kelas, dan skenario (tugas) yang sama yang sudah dinilai dosen ini.
_OTHER_GRADED = """
    SELECT r.session_id, r.score
    FROM session_reviews r
    JOIN sessions s ON s.id = r.session_id AND s.deleted_at IS NULL
    JOIN sessions cur ON cur.id = $1
    WHERE r.reviewer_id = $2 AND r.session_id <> $1
      AND s.student_id = cur.student_id AND s.class_id = cur.class_id AND s.scenario_id = cur.scenario_id
"""


async def upsert_review(conn: asyncpg.Connection, session_id: int, reviewer_id: int, note: str | None, score: int) -> bool:
    """Menyimpan nilai dan catatan dosen ini pada sesi (reviewed_at tetap bila diedit).

    Satu dosen hanya boleh menilai satu sesi per mahasiswa per tugas: False (tidak disimpan) bila ia sudah menilai
    sesi lain dari tugas yang sama. shortcut: pemeriksaan dan penulisan satu pernyataan, tanpa kunci, jadi dua
    permintaan bersamaan dari dosen yang sama bisa lolos berdua; upgrade ke advisory lock bila terjadi.
    """
    row = await conn.fetchval(
        f"""
        INSERT INTO session_reviews (session_id, reviewer_id, note, score)
        SELECT $1, $2, $3, $4
        WHERE NOT EXISTS ({_OTHER_GRADED})
        ON CONFLICT (session_id, reviewer_id) DO UPDATE SET note = EXCLUDED.note, score = EXCLUDED.score
        RETURNING id
        """,
        session_id,
        reviewer_id,
        note,
        score,
    )
    return row is not None


async def find_other_graded_session(conn: asyncpg.Connection, session_id: int, reviewer_id: int) -> dict[str, Any] | None:
    """Sesi lain pada tugas yang sama yang sudah dinilai dosen ini (untuk menampilkan tautannya di panel)."""
    row = await conn.fetchrow(_OTHER_GRADED + " ORDER BY r.session_id LIMIT 1", session_id, reviewer_id)
    return dict(row) if row else None


async def delete_review(conn: asyncpg.Connection, session_id: int, reviewer_id: int) -> bool:
    """Membatalkan tanda milik dosen ini saja. False bila dosen ini belum menandai."""
    row = await conn.fetchval(
        "DELETE FROM session_reviews WHERE session_id = $1 AND reviewer_id = $2 RETURNING id", session_id, reviewer_id
    )
    return row is not None


async def get_session_student(conn: asyncpg.Connection, session_id: int) -> dict[str, Any] | None:
    """Identitas mahasiswa pemilik sesi dan nama kelasnya, untuk tampilan dosen."""
    row = await conn.fetchrow(
        """
        SELECT u.name, s.npm, cl.name AS class_name, u.deleted_at IS NOT NULL AS inactive
        FROM sessions se
        JOIN users u ON u.id = se.student_id
        LEFT JOIN students s ON s.user_id = u.id
        LEFT JOIN classes cl ON cl.id = se.class_id
        WHERE se.id = $1
        """,
        session_id,
    )
    return dict(row) if row else None


async def list_reviews(conn: asyncpg.Connection, session_id: int) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        """
        SELECT r.reviewer_id, u.name AS reviewer_name, r.score, r.note, r.reviewed_at, r.updated_at
        FROM session_reviews r JOIN users u ON u.id = r.reviewer_id
        WHERE r.session_id = $1
        ORDER BY r.reviewed_at, r.id
        """,
        session_id,
    )
    return [dict(r) for r in rows]
