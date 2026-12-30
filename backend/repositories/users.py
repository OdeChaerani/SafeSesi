from __future__ import annotations

from typing import Any
import asyncpg


async def get_user_by_id(conn: asyncpg.Connection, user_id: int) -> dict[str, Any] | None:
    """Mengambil data pengguna aktif berdasarkan ID."""
    row = await conn.fetchrow(
        """
        SELECT u.id, u.name, u.email, u.role, u.activated_at, u.created_at,
               extract(epoch FROM u.photo_updated_at)::bigint AS photo_v,
               COALESCE(l.is_reviewer, false) AS is_reviewer
        FROM users u
        LEFT JOIN lecturers l ON l.user_id = u.id
        WHERE u.id = $1 AND u.deleted_at IS NULL
        """,
        user_id,
    )
    return dict(row) if row else None


# Status akun diturunkan (bukan kolom): punya password = aktif; kalau belum, tergantung masa token aktivasi.
ACCOUNT_STATUS_SQL = """CASE
    WHEN u.password_hash IS NOT NULL THEN 'aktif'
    WHEN u.activation_token_expires_at > now() THEN 'menunggu'
    ELSE 'kedaluwarsa'
END"""

# $1 pola pencarian, $2 role, $3 class_id, $4 status; NULL = tanpa saringan.
_FILTERED_USERS = f"""
    WITH akun AS (
        SELECT u.id, u.name, u.email, u.role::text AS role, s.npm, s.asal_institusi, l.nip,
               CASE WHEN u.deleted_at IS NULL THEN extract(epoch FROM u.photo_updated_at)::bigint END AS photo_v,
               CASE WHEN u.deleted_at IS NOT NULL THEN 'nonaktif' ELSE {ACCOUNT_STATUS_SQL} END AS status
        FROM users u
        LEFT JOIN students s ON s.user_id = u.id
        LEFT JOIN lecturers l ON l.user_id = u.id
        -- akun nonaktif hanya bila diminta: status 'nonaktif', atau 'semua' (halaman Pengguna)
        WHERE ($4::text IS NOT DISTINCT FROM 'semua' OR (u.deleted_at IS NOT NULL) = ($4::text IS NOT DISTINCT FROM 'nonaktif'))
          AND ($1::text IS NULL OR u.name ILIKE $1 OR u.email ILIKE $1
               OR s.npm ILIKE replace($1, ' ', '') OR l.nip ILIKE replace($1, ' ', ''))
          AND ($2::text IS NULL OR u.role::text = $2)
          AND ($3::bigint IS NULL OR EXISTS (
                SELECT 1 FROM class_members cm
                JOIN classes c ON c.id = cm.class_id AND c.deleted_at IS NULL
                WHERE cm.user_id = u.id AND cm.class_id = $3 AND cm.deleted_at IS NULL))
    ),
    tersaring AS (SELECT * FROM akun WHERE $4::text IS NULL OR $4 = 'semua' OR status = $4)
"""


def _like_pattern(q: str | None) -> str | None:
    """Pola ILIKE "mengandung"; karakter % _ \\ dari pengguna dicari apa adanya."""
    q = (q or "").strip()
    if not q:
        return None
    for char in ("\\", "%", "_"):
        q = q.replace(char, "\\" + char)
    return f"%{q}%"


async def list_users(
    conn: asyncpg.Connection,
    *,
    q: str | None,
    role: str | None,
    status: str | None,
    class_id: int | None,
    limit: int,
    offset: int,
) -> tuple[list[dict[str, Any]], int]:
    """Satu halaman pengguna (terbaru dulu) dan jumlah seluruh hasil. Selalu dua query, berapa pun barisnya."""
    filters = (_like_pattern(q), role, class_id, status)
    total = await conn.fetchval(_FILTERED_USERS + "SELECT count(*) FROM tersaring", *filters)
    rows = await conn.fetch(
        _FILTERED_USERS
        + """
        SELECT t.*, ARRAY(
                   SELECT c.name FROM class_members cm
                   JOIN classes c ON c.id = cm.class_id AND c.deleted_at IS NULL
                   WHERE cm.user_id = t.id AND cm.deleted_at IS NULL
                   ORDER BY c.academic_year DESC, c.name
               ) AS classes
        FROM tersaring t
        ORDER BY t.id DESC
        LIMIT $5 OFFSET $6
        """,
        *filters,
        limit,
        offset,
    )
    return [dict(row) for row in rows], total



async def get_photo_path(conn: asyncpg.Connection, user_id: int) -> str | None:
    """Nama objek foto pengguna yang belum dihapus; None bila tidak ada foto atau akunnya tidak ada."""
    return await conn.fetchval("SELECT photo_path FROM users WHERE id = $1 AND deleted_at IS NULL", user_id)


async def swap_photo(conn: asyncpg.Connection, user_id: int, new_path: str | None) -> tuple[bool, str | None, int | None]:
    """Mengganti (atau mengosongkan, bila new_path None) foto. Mengembalikan (akun ada, nama objek lama, versi baru)."""
    row = await conn.fetchrow("SELECT photo_path FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE", user_id)
    if row is None:
        return False, None, None
    version = await conn.fetchval(
        """
        UPDATE users SET photo_path = $2::text, photo_updated_at = CASE WHEN $2::text IS NULL THEN NULL ELSE now() END
        WHERE id = $1
        RETURNING extract(epoch FROM photo_updated_at)::bigint
        """,
        user_id,
        new_path,
    )
    return True, row["photo_path"], version


async def get_user_for_admin_edit(conn: asyncpg.Connection, user_id: int) -> dict[str, Any] | None:
    """Akun yang belum dihapus beserta profilnya, dikunci untuk diubah."""
    row = await conn.fetchrow(
        """
        SELECT u.id, u.name, u.email, u.role::text AS role, s.npm, s.asal_institusi, l.nip
        FROM users u
        LEFT JOIN students s ON s.user_id = u.id
        LEFT JOIN lecturers l ON l.user_id = u.id
        WHERE u.id = $1 AND u.deleted_at IS NULL
        FOR UPDATE OF u
        """,
        user_id,
    )
    return dict(row) if row else None


async def update_user_identity(conn: asyncpg.Connection, user_id: int, name: str, email: str) -> None:
    await conn.execute("UPDATE users SET name = $2, email = $3 WHERE id = $1", user_id, name.strip(), email.strip())


async def update_profile_fields(conn: asyncpg.Connection, user_id: int, role: str, npm: str | None, asal_institusi: str | None, nip: str | None) -> None:
    if role == "student":
        await conn.execute("UPDATE students SET npm = $2, asal_institusi = $3 WHERE user_id = $1", user_id, npm, asal_institusi)
    elif role == "lecturer":
        await conn.execute("UPDATE lecturers SET nip = $2 WHERE user_id = $1", user_id, nip)


async def deactivate_user(conn: asyncpg.Connection, user_id: int) -> None:
    """Menonaktifkan akun (deleted_at terisi), membatalkan tautan yang belum dipakai, dan mencabut semua sesi masuknya.
    Foto dan riwayat tetap disimpan agar ikut kembali saat diaktifkan lagi.
    LookupError bila akunnya tidak ada atau sudah nonaktif."""
    row = await conn.fetchrow("SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE", user_id)
    if row is None:
        raise LookupError(user_id)
    await conn.execute(
        "UPDATE users SET deleted_at = now(), activation_token_hash = NULL, activation_token_expires_at = NULL WHERE id = $1",
        user_id,
    )
    await conn.execute("UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", user_id)


async def reactivate_user(conn: asyncpg.Connection, user_id: int) -> bool:
    """Mengaktifkan lagi akun yang nonaktif (bukan admin). False bila tidak ada akun nonaktif dengan id itu.

    Kata sandi lama dan foto tetap ada; sesi masuk dan tautan yang dibatalkan saat dinonaktifkan tidak dikembalikan.
    """
    row = await conn.fetchrow(
        "UPDATE users SET deleted_at = NULL WHERE id = $1 AND deleted_at IS NOT NULL AND role <> 'admin' RETURNING id",
        user_id,
    )
    return row is not None


async def find_taken(
    conn: asyncpg.Connection, emails: list[str], npms: list[str], nips: list[str]
) -> set[tuple[str, str]]:
    """(isian, nilai huruf kecil) yang sudah dipakai. Cakupannya sama dengan indeks unik: email hanya akun aktif."""
    rows = await conn.fetch(
        """
        SELECT 'email' AS field, lower(email) AS value FROM users WHERE deleted_at IS NULL AND lower(email) = ANY($1::text[])
        UNION ALL SELECT 'npm', lower(npm) FROM students WHERE lower(npm) = ANY($2::text[])
        UNION ALL SELECT 'nip', lower(nip) FROM lecturers WHERE lower(nip) = ANY($3::text[])
        """,
        [v.lower() for v in emails],
        [v.lower() for v in npms],
        [v.lower() for v in nips],
    )
    return {(r["field"], r["value"]) for r in rows}
