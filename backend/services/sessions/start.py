"""Aturan memulai sesi simulasi: baru, mengulang, atau melanjutkan (BRD 6.1.2)."""
from __future__ import annotations

import logging
from typing import Any

import asyncpg

from core.errors import FieldError
from repositories.client_state import get_latest_client_state, save_client_state
from repositories.scenarios import (
    build_scenario_snapshot,
    class_attempts_exhausted,
    class_sessions_used_up,
    get_scenario_by_id,
    is_class_scenario_locked,
    validate_class_access,
)
from repositories.sessions import create_session, get_session_by_id, has_continuation
from repositories.topics import copy_topic_notes_from_parent, create_session_topics_from_snapshot, save_topic_note
from repositories.turns import session_has_turns
from schemas.session import CreateSessionRequest
from services.sessions.views import to_public_session
from services.simulation.idle import ensure_session_live

logger = logging.getLogger("safesesi.sessions")


async def _load_source_session(
    conn: asyncpg.Connection,
    session_id: int,
    user: dict[str, Any],
    scenario_id: int,
    *,
    need_completed: bool,
    label: str,
) -> dict[str, Any]:
    """Sesi sumber untuk melanjutkan/mengulang: harus ada, milik mahasiswa itu, skenario sama
    (dan sudah selesai untuk melanjutkan)."""
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise FieldError("Sesi sebelumnya tidak ditemukan.", 404)
    if session["student_id"] != user["id"]:
        raise FieldError(f"{label} bukan milik akun ini.", 403)
    session = await ensure_session_live(conn, session)
    if session["scenario_id"] != scenario_id:
        raise FieldError("Sesi lanjutan harus memakai skenario yang sama dengan sesi sebelumnya.", 400)
    if need_completed and session["status"] != "completed":
        raise FieldError("Sesi sebelumnya belum selesai. Akhiri sesi itu terlebih dahulu sebelum melanjutkannya.", 400)
    if need_completed and not await session_has_turns(conn, session_id):
        raise FieldError("Sesi sebelumnya tidak punya percakapan, jadi tidak bisa dilanjutkan. Mulai sesi baru.", 400)
    return session


async def start_session(conn: asyncpg.Connection, user: dict[str, Any], payload: CreateSessionRequest) -> dict[str, Any]:
    """Membuat sesi (new, repeat, atau continue) dalam SATU transaksi atomik."""
    async with conn.transaction():
        # 1. Validasi Keberadaan Skenario
        scenario = await get_scenario_by_id(conn, payload.scenario_id)
        if not scenario:
            raise FieldError("Skenario tidak ditemukan.", 404)

        # 1a. Sesi sumber: induk (continue) atau sesi asal (repeat). class_id selalu mengikuti sesi
        # sumber, bukan permintaan, supaya latihan kelas tidak berpindah jenis diam-diam.
        source: dict[str, Any] | None = None
        if payload.mode == "continue":
            if not payload.parent_session_id:
                raise FieldError("Sesi yang akan dilanjutkan belum dipilih. Buka kembali halaman latihan lalu coba lagi.", 400)
            source = await _load_source_session(
                conn, payload.parent_session_id, user, payload.scenario_id, need_completed=True, label="Sesi lanjutan"
            )
            # Riwayat tiap percobaan linear (Steenstra dkk., 2025: klien hanya menerima sesi terakhir).
            if await has_continuation(conn, source["id"]):
                raise FieldError(
                    "Sesi ini sudah punya sesi lanjutan. Hanya sesi terakhir dalam satu percobaan yang bisa dilanjutkan.", 409
                )
        elif payload.mode == "repeat" and payload.repeat_of_session_id:
            source = await _load_source_session(
                conn, payload.repeat_of_session_id, user, payload.scenario_id, need_completed=False, label="Sesi yang diulang"
            )
        if source is not None:
            class_id = source["class_id"]
            if payload.class_id is not None and payload.class_id != class_id:
                raise FieldError("Sesi lanjutan harus berada di kelas yang sama dengan sesi sebelumnya.", 400)
        else:
            class_id = payload.class_id

        # 1b. Validasi akses: latihan mandiri hanya skenario katalog; latihan kelas hanya untuk anggota
        # aktif kelas dengan skenario yang ditetapkan ke kelas itu (juga saat mengulang/melanjutkan).
        if class_id is None:
            if scenario["visibility"] != "catalog":
                raise FieldError("Latihan mandiri hanya diizinkan untuk skenario yang tersedia di katalog umum.", 403)
        elif not await validate_class_access(conn, payload.scenario_id, class_id, user["id"]):
            raise FieldError("Tidak ada izin untuk mengakses skenario pada kelas ini.", 403)
        elif await is_class_scenario_locked(conn, payload.scenario_id, class_id, user["id"]):
            raise FieldError("Tenggat latihan ini sudah lewat dan dosen mengunci pengerjaannya.", 403)
        # Sesi lanjutan memakai percobaan yang sudah ada, jadi hanya percobaan baru yang dibatasi.
        # shortcut: dua permintaan mulai yang tepat bersamaan bisa melewati batas satu kali; kunci baris class_scenarios bila perlu.
        if class_id is not None and payload.mode != "continue" and await class_attempts_exhausted(
            conn, payload.scenario_id, class_id, user["id"]
        ):
            raise FieldError("Batas percobaan latihan ini sudah habis. Hubungi dosen bila perlu kesempatan tambahan.", 403)

        # Jumlah sesi per percobaan ditetapkan dosen: sesi lanjutan tidak boleh melebihinya (latihan kelas saja).
        if class_id is not None and payload.mode == "continue" and source is not None and await class_sessions_used_up(
            conn, payload.scenario_id, class_id, source["id"]
        ):
            raise FieldError("Semua sesi untuk percobaan ini sudah dipakai, jadi tidak bisa dilanjutkan lagi.", 409)

        # 2. Snapshot skenario. Sesi lanjutan memakai snapshot sesi induk (versi skenario saat sesi
        # pertama), jadi perubahan skenario oleh dosen hanya berlaku untuk sesi baru.
        snapshot = source["scenario_snapshot"] if payload.mode == "continue" else await build_scenario_snapshot(conn, payload.scenario_id)
        if not snapshot:
            logger.error("Snapshot skenario tidak bisa disusun dari database: scenario_id=%s mode=%s", payload.scenario_id, payload.mode)
            raise FieldError("Skenario belum bisa disiapkan. Coba lagi sebentar lagi.", 500)

        # 3. Buat Rekaman Sesi Baru
        parent_id = source["id"] if payload.mode == "continue" and source else None
        session_record = await create_session(
            conn=conn,
            student_id=user["id"],
            scenario_id=payload.scenario_id,
            scenario_snapshot=snapshot,
            class_id=class_id,
            parent_session_id=parent_id,
        )
        new_session_id = session_record["id"]

        # 4. Inisialisasi Topik Pembahasan (session_topics)
        created_topics = await create_session_topics_from_snapshot(conn, new_session_id, snapshot)

        # 5. Isi State Awal dan Catatan Topik Awal
        if payload.mode in ("new", "repeat"):
            await save_client_state(conn, new_session_id, turn_id=None, state=snapshot["initial_state"])
            for topic in created_topics:
                await save_topic_note(conn, topic["id"], turn_id=None, description="")
        elif payload.mode == "continue":
            assert payload.parent_session_id is not None
            # Salin state akhir milik parent session; keputusan pergi pada giliran terakhirnya tidak ikut terbawa.
            parent_latest_state = await get_latest_client_state(conn, payload.parent_session_id)
            if not parent_latest_state:
                parent_latest_state = snapshot["initial_state"]
            parent_latest_state = {**parent_latest_state, "client_leaving": False, "leaving_reason": None}
            await save_client_state(conn, new_session_id, turn_id=None, state=parent_latest_state)

            # Salin catatan topik terakhir dari parent session
            await copy_topic_notes_from_parent(conn, payload.parent_session_id, new_session_id)

        return to_public_session(session_record)
