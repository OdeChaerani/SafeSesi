"""Menjalankan satu giliran percakapan dan mengakhiri sesi, di bawah lock giliran per sesi."""
from __future__ import annotations

import logging
import time
from typing import Any, Callable

import asyncpg

from core.config import get_settings
from core.errors import FieldError, LLMServiceError
from core.security import decode_vocal_token
from repositories.sessions import end_session, get_session_by_id
from repositories.turns import get_timeline
from schemas.session import CreateTurnRequest
from services.sessions.access import ensure_session_open, ensure_session_owner
from services.simulation.idle import close_idle_locked, ensure_session_live, idle_message, is_idle
from services.simulation.orchestrator import get_session_lock, process_turn
from services.simulation.timing import log_turn_lock_timeout
from services.simulation.turn_lock import DbTurnLock, NullTurnLock, TurnLockTimeout, acquire_turn_lock

logger = logging.getLogger("safesesi.sessions")

# Kelonggaran batas atas garis waktu terhadap jam database (pembulatan dan latensi).
_TIMELINE_TOLERANCE_MS = 5000
_ENDED_DETAIL = "Sesi latihan ini sudah selesai dan tidak dapat menerima giliran percakapan baru."


async def _acquire_turn_lock_or_409(session_id: int) -> DbTurnLock | NullTurnLock:
    try:
        return await acquire_turn_lock(session_id)
    except TurnLockTimeout as exc:
        raise FieldError("Giliran sebelumnya masih diproses. Silakan coba lagi sebentar lagi.", 409) from exc


async def _check_turn_timing(conn: asyncpg.Connection, session_id: int, payload: CreateTurnRequest) -> None:
    """Server adalah sumber kebenaran garis waktu (jam dinding sejak sesi dibuat): tidak boleh mundur atau melampaui waktu nyata."""
    timeline = await get_timeline(conn, session_id)
    if payload.start_ms < timeline["end_ms"]:
        raise FieldError(
            "Pesan ini tidak bisa dikirim karena urutannya tidak sesuai dengan percakapan. Muat ulang halaman, lalu coba lagi.", 409
        )
    if payload.sent_ms > timeline["wall_ms"] + _TIMELINE_TOLERANCE_MS:
        raise FieldError(
            "Pesan ini tidak bisa dikirim karena waktunya tidak sesuai dengan jam sesi. Muat ulang halaman, lalu coba lagi.", 422
        )


async def send_turn(
    conn: asyncpg.Connection,
    session_id: int,
    user: dict[str, Any],
    payload: CreateTurnRequest,
    on_sentence: Callable[[str, str, int], None] | None = None,
) -> Any:
    """Mengirim giliran ucapan konselor dan menerima respons klien virtual.

    on_sentence(teks, raut, indeks): lihat process_turn; dipakai endpoint giliran beraliran."""
    t_endpoint = time.perf_counter()
    t_fetch = time.perf_counter()
    session = await get_session_by_id(conn, session_id)
    session_fetch_ms = round((time.perf_counter() - t_fetch) * 1000, 1)
    if not session:
        raise FieldError("Sesi tidak ditemukan.", 404)

    ensure_session_owner(session, user)
    ensure_session_open(session, _ENDED_DETAIL)

    # asyncio.Lock: antrean murah di dalam satu proses (tanpa memakai koneksi DB tambahan).
    # Lock DB (advisory): menunggu giliran/Peran C sebelumnya, juga dari worker lain.
    lock = await get_session_lock(session_id)
    t_alock = time.perf_counter()
    async with lock:
        asyncio_lock_wait_ms = round((time.perf_counter() - t_alock) * 1000, 1)
        t_dblock = time.perf_counter()
        try:
            turn_lock = await _acquire_turn_lock_or_409(session_id)
        except FieldError:
            db_lock_wait_ms = round((time.perf_counter() - t_dblock) * 1000, 1)
            log_turn_lock_timeout(
                session_id,
                session_fetch=session_fetch_ms,
                asyncio_lock_wait=asyncio_lock_wait_ms,
                db_lock_wait=db_lock_wait_ms,
            )
            raise
        db_lock_wait_ms = round((time.perf_counter() - t_dblock) * 1000, 1)
        lock_wait_ms = round(asyncio_lock_wait_ms + db_lock_wait_ms, 1)
        t_preflight = time.perf_counter()
        try:
            # Validasi ulang status sesi setelah memperoleh lock
            current_session = await get_session_by_id(conn, session_id)
            if current_session:
                # Batas diam: lock sudah dipegang, jadi giliran sebelumnya (dan Peran C-nya) sudah tersimpan.
                if is_idle(current_session, get_settings().IDLE_GRACE_SECONDS):
                    await close_idle_locked(conn, session_id)
                    raise FieldError(idle_message(), 409)
                ensure_session_open(current_session, _ENDED_DETAIL)
            await _check_turn_timing(conn, session_id, payload)
        except BaseException:
            await turn_lock.release(commit=False)
            raise

        vocal = None
        if payload.words is not None and payload.vocal_token:
            vocal = decode_vocal_token(payload.vocal_token, session_id, payload.transcript or payload.content, get_settings())
            if vocal is None:
                logger.warning("Token pengamatan vokal tidak cocok (sesi #%s); giliran disimpan tanpa pengamatan.", session_id)
        preflight_ms = round((time.perf_counter() - t_preflight) * 1000, 1)

        pre_stages = {
            "session_fetch": session_fetch_ms,
            "asyncio_lock_wait": asyncio_lock_wait_ms,
            "db_lock_wait": db_lock_wait_ms,
            "lock_wait": lock_wait_ms,
            "preflight": preflight_ms,
        }

        try:
            # process_turn mengambil alih turn_lock (melepas atau menyerahkannya ke Peran C)
            response = await process_turn(
                conn=conn,
                session=session,
                counselor_utterance=payload.content,
                start_ms=payload.start_ms,
                end_ms=payload.end_ms,
                turn_lock=turn_lock,
                lock_wait_ms=lock_wait_ms,
                word_timestamps=None if payload.words is None else [w.model_dump() for w in payload.words],
                sent_ms=payload.sent_ms,
                vocal=vocal,
                pre_stages=pre_stages,
                endpoint_start=t_endpoint,
                on_sentence=on_sentence,
            )
            # Selaraskan jam frontend dengan jam server (garis waktu sesi = jam dinding sejak sesi dibuat).
            timeline = await get_timeline(conn, session_id)
            response.elapsed_ms, response.end_ms = timeline["wall_ms"], timeline["end_ms"]
            return response
        except LLMServiceError as exc:
            logger.error("Giliran sesi #%s gagal di LLM: %s", session_id, exc)  # detail teknis hanya di log
            raise FieldError(
                "Klien virtual sedang tidak bisa menjawab. Pesan belum terkirim, coba kirim ulang sebentar lagi.", 503
            ) from exc


def _end_result(session: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": session["id"],
        "status": session["status"],
        "duration_seconds": session["duration_seconds"],
        "ended_at": session["ended_at"] or session["started_at"],
        "end_reason": session.get("end_reason") or "manual",
    }


async def finish_session(conn: asyncpg.Connection, session_id: int, user: dict[str, Any]) -> dict[str, Any]:
    """Mengakhiri sesi (status='completed', mencatat ended_at dan duration_seconds).

    Durasi = waktu server sejak sesi dibuat. Sesi yang sudah lewat batas diam lebih dulu berakhir sebagai
    'idle' (pengakhiran manual setelahnya idempoten dan mengembalikan hasil itu).
    """
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise FieldError("Sesi tidak ditemukan.", 404)

    ensure_session_owner(session, user)
    session = await ensure_session_live(conn, session)

    if session["status"] == "completed":
        return _end_result(session)

    # Tunggu Peran C terakhir: catatan topik akhir dipakai sesi lanjutan
    turn_lock = await _acquire_turn_lock_or_409(session_id)
    try:
        updated = await end_session(conn, session_id)
    finally:
        await turn_lock.release()

    if not updated:
        # Bisa terjadi jika sesi diakhiri request lain saat menunggu lock
        current = await get_session_by_id(conn, session_id)
        if current and current["status"] == "completed":
            return _end_result(current)
        logger.error("Status sesi tidak berubah menjadi selesai: session_id=%s", session_id)
        raise FieldError("Terjadi gangguan saat menyimpan. Coba lagi sebentar lagi.", 500)

    return _end_result(updated)
