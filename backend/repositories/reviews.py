"""Tinjauan dosen atas sesi kelas: satu baris per dosen per sesi (tag sudah ditinjau + catatan opsional)."""
from __future__ import annotations

from typing import Any

import asyncpg


async def upsert_review(conn: asyncpg.Connection, session_id: int, reviewer_id: int, note: str | None) -> None:
    """Menandai sesi sudah ditinjau oleh dosen ini; memanggil ulang hanya mengganti catatan (reviewed_at tetap)."""
    await conn.execute(
        """
        INSERT INTO session_reviews (session_id, reviewer_id, note) VALUES ($1, $2, $3)
        ON CONFLICT (session_id, reviewer_id) DO UPDATE SET note = EXCLUDED.note
        """,
        session_id,
        reviewer_id,
        note,
    )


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
        SELECT u.name, s.npm, cl.name AS class_name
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
        SELECT r.reviewer_id, u.name AS reviewer_name, r.note, r.reviewed_at, r.updated_at
        FROM session_reviews r JOIN users u ON u.id = r.reviewer_id
        WHERE r.session_id = $1
        ORDER BY r.reviewed_at, r.id
        """,
        session_id,
    )
    return [dict(r) for r in rows]
