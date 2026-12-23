"""Pembersihan harian: sesi yang dihapus mahasiswa lebih dari 30 hari lalu dan token refresh kedaluwarsa dibuang permanen.

Jadwalnya dari backend (bukan pg_cron) agar sama di lokal dan hosting. Hapusnya idempoten, jadi aman bila ada beberapa instance.
Batas hari mengikuti bawaan fungsi SQL-nya (purge_deleted_sessions 30 hari, purge_old_refresh_tokens 7 hari).
"""
from __future__ import annotations

import asyncio
import logging

import asyncpg

logger = logging.getLogger("safesesi.maintenance")

PURGE_INTERVAL_S = 24 * 60 * 60


async def run_purge(pool: asyncpg.Pool) -> tuple[int, int]:
    """Satu putaran pembersihan: (sesi dibuang, token dibuang)."""
    async with pool.acquire() as conn:
        sessions = await conn.fetchval("SELECT public.purge_deleted_sessions()")
        tokens = await conn.fetchval("SELECT public.purge_old_refresh_tokens()")
    return sessions, tokens


async def purge_loop(pool: asyncpg.Pool, interval_s: float = PURGE_INTERVAL_S) -> None:
    """Berjalan sekali saat startup lalu tiap `interval_s`. Galat dicatat; putaran berikutnya tetap jalan."""
    while True:
        try:
            sessions, tokens = await run_purge(pool)
            logger.info("Pembersihan: %d sesi dan %d token refresh dibuang.", sessions, tokens)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Pembersihan harian gagal; dicoba lagi pada putaran berikutnya.")
        await asyncio.sleep(interval_s)
