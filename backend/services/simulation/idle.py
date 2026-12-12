"""Batas diam sesi: sesi tanpa aktivitas lebih lama dari IDLE_LIMIT_MINUTES berakhir otomatis.

Pengecekan malas (tanpa penjadwal): dipanggil saat sesi atau daftar sesi diakses. Aktivitas terakhir = waktu
penyimpanan giliran terakhir (atau sesi dibuat bila belum ada giliran), dihitung oleh database (`idle_seconds`).
Sesi yang giliran/Peran C-nya sedang berjalan (lock giliran dipegang) tidak pernah dianggap diam.
"""

from __future__ import annotations

import logging
from typing import Any
import asyncpg

from core.config import get_settings
from repositories.observations import finalize_vocal_summary
from repositories.sessions import end_session, get_session_by_id, idle_session_ids
from services.simulation.turn_lock import try_acquire_turn_lock

logger = logging.getLogger("safesesi.simulation.idle")


def idle_message(limit_minutes: int | None = None) -> str:
    minutes = limit_minutes or get_settings().IDLE_LIMIT_MINUTES
    return f"Sesi berakhir otomatis karena tidak ada aktivitas selama {minutes} menit."


def is_idle(session: dict[str, Any], grace_seconds: int = 0) -> bool:
    """True bila sesi berjalan sudah melewati batas diam (ditambah kelonggaran bila ada)."""
    if session.get("status") != "in_progress":
        return False
    return (session.get("idle_seconds") or 0) > get_settings().IDLE_LIMIT_MINUTES * 60 + grace_seconds


async def close_idle_locked(conn: asyncpg.Connection, session_id: int) -> dict[str, Any] | None:
    """Menutup sesi sebagai 'idle'. Pemanggil harus sudah memegang lock giliran sesi ini."""
    closed = await end_session(conn, session_id, "idle")
    if closed:
        try:
            await finalize_vocal_summary(conn, session_id)
        except Exception:  # pengamatan tambahan tidak boleh menggagalkan akhir sesi
            logger.exception("Rata-rata vokal sesi #%s gagal dihitung", session_id)
    return closed


async def ensure_session_live(conn: asyncpg.Connection, session: dict[str, Any]) -> dict[str, Any]:
    """Menutup sesi yang sudah melewati batas diam, lalu mengembalikan keadaan terbarunya.

    Tanpa menunggu: bila lock giliran dipegang, ada giliran yang sedang diproses, jadi sesi dilewati.
    Di dalam lock status dibaca ulang, sehingga giliran yang baru tersimpan atau akhir manual yang
    mendahului tidak tertimpa. Kelonggaran IDLE_GRACE_SECONDS berlaku di sini juga, karena kirim suara
    (unggah rekaman) dan pengamatan wajah ikut berjalan di sekitar pengiriman giliran.
    """
    grace = get_settings().IDLE_GRACE_SECONDS
    if not is_idle(session, grace):
        return session
    lock = await try_acquire_turn_lock(session["id"])
    if lock is None:
        return session
    try:
        current = await get_session_by_id(conn, session["id"])
        if current and is_idle(current, grace):
            await close_idle_locked(conn, session["id"])
            return await get_session_by_id(conn, session["id"]) or session
        return current or session
    finally:
        await lock.release()


async def sweep_idle_sessions(conn: asyncpg.Connection, student_id: int) -> None:
    """Menutup semua sesi berjalan milik mahasiswa yang sudah melewati batas diam (dipanggil sebelum daftar)."""
    for session_id in await idle_session_ids(conn, get_settings().IDLE_LIMIT_MINUTES, student_id=student_id):
        session = await get_session_by_id(conn, session_id)
        if session:
            await ensure_session_live(conn, session)
