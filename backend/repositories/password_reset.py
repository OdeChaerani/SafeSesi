"""Permintaan atur ulang kata sandi dari pengguna yang lupa (tabel password_reset_requests)."""
from __future__ import annotations

from typing import Any

import asyncpg

LIST_OPEN_SQL = """
SELECT r.id, r.created_at, u.id AS user_id, u.name, u.email, u.role::text AS role,
       s.npm, s.asal_institusi, l.nip
FROM password_reset_requests r
JOIN users u ON u.id = r.user_id
LEFT JOIN students s ON s.user_id = u.id
LEFT JOIN lecturers l ON l.user_id = u.id
WHERE r.handled_at IS NULL AND u.deleted_at IS NULL
ORDER BY r.created_at, r.id
LIMIT 100
"""


async def find_requestable_user(conn: asyncpg.Connection, email: str) -> dict[str, Any] | None:
    """Akun yang bisa meminta reset: sudah aktif, belum dihapus, bukan admin (admin dipulihkan lewat skrip di server)."""
    row = await conn.fetchrow(
        """
        SELECT id FROM users
        WHERE lower(email) = lower($1) AND deleted_at IS NULL AND activated_at IS NOT NULL AND role <> 'admin'
        """,
        email.strip(),
    )
    return dict(row) if row else None


async def open_request(conn: asyncpg.Connection, user_id: int) -> None:
    """Satu permintaan terbuka per pengguna; permintaan berulang tidak menambah baris."""
    await conn.execute(
        "INSERT INTO password_reset_requests (user_id) VALUES ($1) ON CONFLICT (user_id) WHERE handled_at IS NULL DO NOTHING",
        user_id,
    )


async def list_open_requests(conn: asyncpg.Connection) -> list[dict[str, Any]]:
    return [dict(r) for r in await conn.fetch(LIST_OPEN_SQL)]


async def close_requests_for_user(conn: asyncpg.Connection, user_id: int, admin_id: int, outcome: str) -> None:
    """Menutup permintaan terbuka milik pengguna itu (dipanggil saat admin menerbitkan tautan reset)."""
    await conn.execute(
        """
        UPDATE password_reset_requests SET handled_at = now(), handled_by = $2, outcome = $3
        WHERE user_id = $1 AND handled_at IS NULL
        """,
        user_id,
        admin_id,
        outcome,
    )


async def dismiss_request(conn: asyncpg.Connection, request_id: int, admin_id: int) -> int | None:
    """Menolak satu permintaan terbuka. Mengembalikan user_id-nya, atau None bila tidak ada atau sudah ditangani."""
    return await conn.fetchval(
        """
        UPDATE password_reset_requests SET handled_at = now(), handled_by = $2, outcome = 'dismissed'
        WHERE id = $1 AND handled_at IS NULL
        RETURNING user_id
        """,
        request_id,
        admin_id,
    )
