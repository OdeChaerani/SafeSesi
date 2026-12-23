"""Mahasiswa menghapus riwayat latihan mandirinya: satu sesi, satu percobaan, atau semua sesi dengan satu klien."""
from __future__ import annotations

from typing import Any

import asyncpg

from core.errors import FieldError
from repositories.sessions import (
    attempt_sessions,
    get_session_by_id,
    has_continuation,
    independent_sessions_of_scenario,
    soft_delete_sessions,
)
from services.sessions.access import ensure_session_owner

NOT_FOUND = "Sesi tidak ditemukan."


def _ensure_deletable(sessions: list[dict[str, Any]]) -> None:
    """Sesi kelas dinilai dosen, dan sesi yang berjalan harus diakhiri dulu."""
    if any(s["class_id"] is not None for s in sessions):
        raise FieldError("Sesi latihan kelas tidak bisa dihapus.", 403)
    if any(s["status"] == "in_progress" for s in sessions):
        raise FieldError("Ada sesi yang belum selesai. Akhiri sesi itu terlebih dahulu sebelum menghapus.", 409)


async def delete_session(conn: asyncpg.Connection, session_id: int, user: dict[str, Any]) -> int:
    """Satu sesi. Sesi yang sudah punya lanjutan harus dihapus bersama percobaannya, agar rantai tidak terputus."""
    async with conn.transaction():
        session = await get_session_by_id(conn, session_id)
        if not session:
            raise FieldError(NOT_FOUND, 404)
        ensure_session_owner(session, user)
        _ensure_deletable([session])
        if await has_continuation(conn, session_id):
            raise FieldError("Sesi ini sudah punya sesi lanjutan. Hapus sesi lanjutannya lebih dulu, atau hapus seluruh percobaannya.", 409)
        return await soft_delete_sessions(conn, [session_id])


async def delete_attempt(conn: asyncpg.Connection, session_id: int, user: dict[str, Any]) -> int:
    """Satu percobaan: sesi awal beserta semua sesi lanjutannya."""
    async with conn.transaction():
        session = await get_session_by_id(conn, session_id)
        if not session:
            raise FieldError(NOT_FOUND, 404)
        ensure_session_owner(session, user)
        sessions = await attempt_sessions(conn, session_id)
        _ensure_deletable(sessions)
        return await soft_delete_sessions(conn, [s["id"] for s in sessions])


async def delete_client_history(conn: asyncpg.Connection, scenario_id: int, user: dict[str, Any]) -> int:
    """Semua sesi latihan mandiri mahasiswa dengan satu klien (skenario). Sesi kelas tidak disentuh."""
    async with conn.transaction():
        sessions = await independent_sessions_of_scenario(conn, user["id"], scenario_id)
        if not sessions:
            raise FieldError("Tidak ada riwayat latihan mandiri dengan klien ini.", 404)
        _ensure_deletable(sessions)
        return await soft_delete_sessions(conn, [s["id"] for s in sessions])
