from __future__ import annotations

import logging
import time
from typing import Any
import asyncpg
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, status

from api.deps import (
    ensure_can_view_session,
    ensure_session_open,
    ensure_session_owner,
    get_current_user,
    get_db,
    require_role,
    sees_hidden_topics,
)
from core.config import get_settings
from core.errors import LLMServiceError
from core.security import decode_vocal_token
from repositories.client_state import get_latest_client_state, save_client_state
from repositories.scenarios import (
    build_scenario_snapshot,
    get_scenario_by_id,
    class_attempts_exhausted,
    is_class_scenario_locked,
    validate_class_access,
)
from repositories.classes import get_class
from repositories.evaluations import get_evaluation_by_session
from repositories.observations import (
    finalize_vocal_summary,
    get_face_frames,
    get_vocal_averages,
    get_vocal_observations,
    latest_consent,
)
from repositories.sessions import (
    create_session,
    end_session,
    get_session_by_id,
    has_continuation,
    list_student_sessions,
)
from repositories.topics import (
    copy_topic_notes_from_parent,
    create_session_topics_from_snapshot,
    get_latest_topic_notes,
    save_topic_note,
)
from repositories.turns import get_session_turns, get_timeline, session_has_turns
from schemas.scenario import PublicScenarioInfo
from schemas.student import SessionHistoryResponse, TranscriptResponse
from schemas.session import (
    CreateSessionRequest,
    CreateTurnRequest,
    EndSessionResponse,
    SessionResponse,
    TurnResponse,
)
from services.observations.face import summarize_face
from services.observations.thresholds import MIN_TURNS_FOR_RATIO
from services.simulation.idle import close_idle_locked, ensure_session_live, idle_message, is_idle, sweep_idle_sessions
from services.simulation.orchestrator import get_session_lock, process_turn
from services.simulation.timing import log_turn_lock_timeout
from services.simulation.turn_lock import (
    DbTurnLock,
    NullTurnLock,
    TurnLockTimeout,
    acquire_turn_lock,
)

router = APIRouter(prefix="/sessions", tags=["sessions"])
logger = logging.getLogger("safesesi.sessions")


def student_visible_topics(topic_notes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Topik yang boleh dilihat mahasiswa: hanya yang deskripsi terakhirnya tidak kosong.

    Topik kosong dibuang seluruhnya karena namanya bisa membocorkan judul fakta tersembunyi.
    """
    return [
        {"name": note.get("topic_name"), "description": note.get("description")}
        for note in topic_notes
        if (note.get("description") or "").strip()
    ]


async def topics_for_viewer(
    conn: asyncpg.Connection, session_id: int, user: dict[str, Any]
) -> list[dict[str, Any]]:
    notes = await get_latest_topic_notes(conn, session_id)
    return notes if sees_hidden_topics(user) else student_visible_topics(notes)


async def _acquire_turn_lock_or_409(session_id: int) -> DbTurnLock | NullTurnLock:
    try:
        return await acquire_turn_lock(session_id)
    except TurnLockTimeout as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Giliran sebelumnya masih diproses. Silakan coba lagi sebentar lagi.",
        ) from exc


def to_public_session(session: dict[str, Any]) -> dict[str, Any]:
    """Data sesi untuk frontend: scenario_snapshot diganti ringkasan publik skenario."""
    public = {k: v for k, v in session.items() if k != "scenario_snapshot"}
    public["scenario"] = PublicScenarioInfo.from_snapshot(
        session.get("scenario_snapshot") or {}, scenario_id=session.get("scenario_id")
    ).model_dump()
    return public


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
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sesi sebelumnya tidak ditemukan.")
    if session["student_id"] != user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"{label} bukan milik akun ini.")
    session = await ensure_session_live(conn, session)
    if session["scenario_id"] != scenario_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sesi lanjutan harus memakai skenario yang sama dengan sesi sebelumnya.",
        )
    if need_completed and session["status"] != "completed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sesi sebelumnya belum selesai. Akhiri sesi itu terlebih dahulu sebelum melanjutkannya.",
        )
    if need_completed and not await session_has_turns(conn, session_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sesi sebelumnya tidak punya percakapan, jadi tidak bisa dilanjutkan. Mulai sesi baru.",
        )
    return session


@router.post("", response_model=SessionResponse, status_code=status.HTTP_201_CREATED)
async def create_new_session(
    payload: CreateSessionRequest,
    user: dict[str, Any] = Depends(require_role("student")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Membuat sesi simulasi konseling baru (new, repeat, atau continue) dalam SATU transaksi atomik."""
    async with conn.transaction():
        # 1. Validasi Keberadaan Skenario
        scenario = await get_scenario_by_id(conn, payload.scenario_id)
        if not scenario:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Skenario tidak ditemukan.",
            )

        # 1a. Sesi sumber: induk (continue) atau sesi asal (repeat). class_id selalu mengikuti sesi
        # sumber, bukan permintaan, supaya latihan kelas tidak berpindah jenis diam-diam.
        source: dict[str, Any] | None = None
        if payload.mode == "continue":
            if not payload.parent_session_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Sesi yang akan dilanjutkan belum dipilih. Buka kembali halaman latihan lalu coba lagi.",
                )
            source = await _load_source_session(
                conn, payload.parent_session_id, user, payload.scenario_id, need_completed=True, label="Sesi lanjutan"
            )
            # Riwayat tiap percobaan linear (Steenstra dkk., 2025: klien hanya menerima sesi terakhir).
            if await has_continuation(conn, source["id"]):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Sesi ini sudah punya sesi lanjutan. Hanya sesi terakhir dalam satu percobaan yang bisa dilanjutkan.",
                )
        elif payload.mode == "repeat" and payload.repeat_of_session_id:
            source = await _load_source_session(
                conn, payload.repeat_of_session_id, user, payload.scenario_id, need_completed=False, label="Sesi yang diulang"
            )
        if source is not None:
            class_id = source["class_id"]
            if payload.class_id is not None and payload.class_id != class_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Sesi lanjutan harus berada di kelas yang sama dengan sesi sebelumnya.",
                )
        else:
            class_id = payload.class_id

        # 1b. Validasi akses: latihan mandiri hanya skenario katalog; latihan kelas hanya untuk anggota
        # aktif kelas dengan skenario yang ditetapkan ke kelas itu (juga saat mengulang/melanjutkan).
        if class_id is None:
            if scenario["visibility"] != "catalog":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Latihan mandiri hanya diizinkan untuk skenario yang tersedia di katalog umum.",
                )
        elif not await validate_class_access(conn, payload.scenario_id, class_id, user["id"]):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tidak ada izin untuk mengakses skenario pada kelas ini.",
            )
        elif await is_class_scenario_locked(conn, payload.scenario_id, class_id, user["id"]):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tenggat latihan ini sudah lewat dan dosen mengunci pengerjaannya.",
            )
        # Sesi lanjutan memakai percobaan yang sudah ada, jadi hanya percobaan baru yang dibatasi.
        # shortcut: dua permintaan mulai yang tepat bersamaan bisa melewati batas satu kali; kunci baris class_scenarios bila perlu.
        if class_id is not None and payload.mode != "continue" and await class_attempts_exhausted(
            conn, payload.scenario_id, class_id, user["id"]
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Batas percobaan latihan ini sudah habis. Hubungi dosen bila perlu kesempatan tambahan.",
            )

        # 2. Snapshot skenario. Sesi lanjutan memakai snapshot sesi induk (versi skenario saat sesi
        # pertama), jadi perubahan skenario oleh dosen hanya berlaku untuk sesi baru.
        snapshot = source["scenario_snapshot"] if payload.mode == "continue" else await build_scenario_snapshot(conn, payload.scenario_id)
        if not snapshot:
            logger.error("Snapshot skenario tidak bisa disusun dari database: scenario_id=%s mode=%s", payload.scenario_id, payload.mode)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Skenario belum bisa disiapkan. Coba lagi sebentar lagi.",
            )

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
        created_topics = await create_session_topics_from_snapshot(
            conn, new_session_id, snapshot
        )

        # 5. Isi State Awal dan Catatan Topik Awal
        if payload.mode in ("new", "repeat"):
            initial_state = snapshot["initial_state"]
            await save_client_state(conn, new_session_id, turn_id=None, state=initial_state)
            for topic in created_topics:
                await save_topic_note(conn, topic["id"], turn_id=None, description="")
        elif payload.mode == "continue":
            assert payload.parent_session_id is not None
            # Salin state akhir milik parent session
            parent_latest_state = await get_latest_client_state(conn, payload.parent_session_id)
            if not parent_latest_state:
                parent_latest_state = snapshot["initial_state"]
            await save_client_state(conn, new_session_id, turn_id=None, state=parent_latest_state)

            # Salin catatan topik terakhir dari parent session
            await copy_topic_notes_from_parent(conn, payload.parent_session_id, new_session_id)

        return to_public_session(session_record)


@router.get("", response_model=SessionHistoryResponse)
async def list_my_sessions(
    kind: Literal["all", "independent", "class"] = Query(default="all", alias="type", description="Jenis latihan"),
    scenario_id: int | None = Query(default=None, description="Saring berdasarkan skenario"),
    session_status: Literal["completed", "in_progress"] | None = Query(default=None, alias="status", description="Saring status sesi"),
    limit: int = Query(default=100, ge=1, le=100, description="Jumlah maksimum baris (tanpa paginasi)"),
    user: dict[str, Any] = Depends(require_role("student")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Riwayat sesi milik mahasiswa yang sedang masuk, terbaru dulu, beserta hitungan untuk beranda."""
    await sweep_idle_sessions(conn, user["id"])
    return await list_student_sessions(
        conn, user["id"], kind=kind, scenario_id=scenario_id, status=session_status, limit=limit
    )


@router.get("/{session_id}/transcript", response_model=TranscriptResponse)
async def get_session_transcript(
    session_id: int,
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Transkrip sesi: pembicara, isi, waktu, dan jenis input tiap giliran. Client State dan data internal tidak dikirim.

    Aturan akses sama dengan detail sesi: mahasiswa pemilik, atau dosen kelas yang mengelola sesi itu.
    """
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sesi tidak ditemukan.",
        )
    session = await ensure_session_live(conn, session)
    await ensure_can_view_session(conn, session, user)

    class_info = await get_class(conn, session["class_id"]) if session.get("class_id") else None
    turns = await get_session_turns(conn, session_id)
    return {
        "session": {
            "id": session["id"],
            "status": session["status"],
            "kind": "class" if session.get("class_id") else "independent",
            "class_id": session.get("class_id"),
            "class_name": class_info["name"] if class_info else None,
            "parent_session_id": session.get("parent_session_id"),
            "started_at": session["started_at"],
            "ended_at": session.get("ended_at"),
            "duration_seconds": session.get("duration_seconds"),
            "scenario": PublicScenarioInfo.from_snapshot(
                session.get("scenario_snapshot") or {}, scenario_id=session.get("scenario_id")
            ),
        },
        "turns": [
            {k: t.get(k) for k in ("turn_no", "speaker", "content", "start_ms", "sent_ms", "input_mode")} for t in turns
        ],
    }


@router.get("/{session_id}")
async def get_session_detail(
    session_id: int,
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> dict[str, Any]:
    """Mengambil detail sesi konseling dan riwayat turns.

    - topics (topik sesi ini, memuat judul hidden facts): hanya untuk dosen kelas sesi itu.
    - previous_topics: catatan topik sesi induk untuk sesi lanjutan (BRD 6.1.2).
      Mahasiswa hanya menerima topik berdeskripsi; sesi tanpa induk -> [].
    """
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sesi tidak ditemukan.",
        )

    session = await ensure_session_live(conn, session)
    await ensure_can_view_session(conn, session, user)

    detail = to_public_session(session)
    detail["idle_limit_minutes"] = get_settings().IDLE_LIMIT_MINUTES  # untuk pesan di frontend
    detail["turns"] = await get_session_turns(conn, session_id)
    if sees_hidden_topics(user):
        detail["topics"] = await get_latest_topic_notes(conn, session_id)

    parent_id = session.get("parent_session_id")
    detail["previous_topics"] = (
        await topics_for_viewer(conn, parent_id, user) if parent_id else []
    )
    return detail


@router.get("/{session_id}/briefing-topics")
async def get_briefing_topics(
    session_id: int,
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> dict[str, Any]:
    """Catatan topik sesi yang akan dilanjutkan, untuk halaman briefing mode continue.

    Dipanggil sebelum sesi lanjutan dibuat; session_id adalah calon parent_session_id.
    Mahasiswa hanya menerima topik yang deskripsi terakhirnya tidak kosong.
    """
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sesi tidak ditemukan.",
        )

    session = await ensure_session_live(conn, session)
    await ensure_can_view_session(conn, session, user)

    evaluation = await get_evaluation_by_session(conn, session_id)
    return {
        "session_id": session_id,
        "topics": await topics_for_viewer(conn, session_id, user),
        "evaluation_status": evaluation["status"] if evaluation else "none",
    }


@router.get("/{session_id}/observations")
async def get_session_observations(
    session_id: int,
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> dict[str, Any]:
    """Pengamatan vokal dan wajah per giliran. Aturan akses sama dengan detail sesi."""
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sesi tidak ditemukan.")
    session = await ensure_session_live(conn, session)
    await ensure_can_view_session(conn, session, user)
    turns = await get_vocal_observations(conn, session_id)
    return {
        "session_id": session_id,
        "vocal": {
            "averages": await get_vocal_averages(conn, session_id),
            "min_turns_for_ratio": MIN_TURNS_FOR_RATIO,
            "turns": [{k: v for k, v in t.items() if k != "id"} for t in turns],
        },
        "face": {
            # Persetujuan kamera milik pemilik sesi: True/False, atau None bila belum pernah dicatat.
            "camera_consent": await latest_consent(conn, session["student_id"], "camera"),
            **summarize_face(await get_face_frames(conn, session_id), await get_session_turns(conn, session_id)),
        },
    }


# Kelonggaran batas atas garis waktu terhadap jam database (pembulatan dan latensi).
_TIMELINE_TOLERANCE_MS = 5000


async def _check_turn_timing(conn: asyncpg.Connection, session_id: int, payload: CreateTurnRequest) -> None:
    """Server adalah sumber kebenaran garis waktu (jam dinding sejak sesi dibuat): tidak boleh mundur atau melampaui waktu nyata."""
    timeline = await get_timeline(conn, session_id)
    if payload.start_ms < timeline["end_ms"]:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Pesan ini tidak bisa dikirim karena urutannya tidak sesuai dengan percakapan. Muat ulang halaman, lalu coba lagi.",
        )
    if payload.sent_ms > timeline["wall_ms"] + _TIMELINE_TOLERANCE_MS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Pesan ini tidak bisa dikirim karena waktunya tidak sesuai dengan jam sesi. Muat ulang halaman, lalu coba lagi.",
        )


@router.post("/{session_id}/turns", response_model=TurnResponse)
async def send_counselor_turn(
    session_id: int,
    payload: CreateTurnRequest,
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Mengirim giliran ucapan konselor dan menerima respons klien virtual."""
    t_endpoint = time.perf_counter()
    t_fetch = time.perf_counter()
    session = await get_session_by_id(conn, session_id)
    session_fetch_ms = round((time.perf_counter() - t_fetch) * 1000, 1)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sesi tidak ditemukan.",
        )

    ensure_session_owner(session, user)
    ended_detail = "Sesi latihan ini sudah selesai dan tidak dapat menerima giliran percakapan baru."
    ensure_session_open(session, ended_detail)

    # asyncio.Lock: antrean murah di dalam satu proses (tanpa memakai koneksi DB tambahan).
    # Lock DB (advisory): menunggu giliran/Peran C sebelumnya, juga dari worker lain.
    lock = await get_session_lock(session_id)
    t_alock = time.perf_counter()
    async with lock:
        asyncio_lock_wait_ms = round((time.perf_counter() - t_alock) * 1000, 1)
        t_dblock = time.perf_counter()
        try:
            turn_lock = await _acquire_turn_lock_or_409(session_id)
        except HTTPException:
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
                    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=idle_message())
                ensure_session_open(current_session, ended_detail)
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
            )
            # Selaraskan jam frontend dengan jam server (garis waktu sesi = jam dinding sejak sesi dibuat).
            timeline = await get_timeline(conn, session_id)
            response.elapsed_ms, response.end_ms = timeline["wall_ms"], timeline["end_ms"]
            return response
        except LLMServiceError as exc:
            logger.error("Giliran sesi #%s gagal di LLM: %s", session_id, exc)  # detail teknis hanya di log
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Klien virtual sedang tidak bisa menjawab. Pesan belum terkirim, coba kirim ulang sebentar lagi.",
            ) from exc


def _end_result(session: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": session["id"],
        "status": session["status"],
        "duration_seconds": session["duration_seconds"],
        "ended_at": session["ended_at"] or session["started_at"],
        "end_reason": session.get("end_reason") or "manual",
    }


@router.post("/{session_id}/end", response_model=EndSessionResponse)
async def end_active_session(
    session_id: int,
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Mengakhiri sesi konseling (status='completed', mencatat ended_at dan duration_seconds).

    Durasi = waktu server sejak sesi dibuat. Sesi yang sudah lewat batas diam lebih dulu berakhir sebagai
    'idle' (pengakhiran manual setelahnya idempoten dan mengembalikan hasil itu).
    """
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Sesi tidak ditemukan.",
        )

    ensure_session_owner(session, user)
    session = await ensure_session_live(conn, session)

    if session["status"] == "completed":
        return _end_result(session)

    # Tunggu Peran C terakhir: catatan topik akhir dipakai sesi lanjutan
    turn_lock = await _acquire_turn_lock_or_409(session_id)
    try:
        updated = await end_session(conn, session_id)
        if updated:
            try:
                await finalize_vocal_summary(conn, session_id)
            except Exception:  # pengamatan tambahan tidak boleh menggagalkan akhir sesi
                logger.exception("Rata-rata vokal sesi #%s gagal dihitung", session_id)
    finally:
        await turn_lock.release()

    if not updated:
        # Bisa terjadi jika sesi diakhiri request lain saat menunggu lock
        current = await get_session_by_id(conn, session_id)
        if current and current["status"] == "completed":
            return _end_result(current)
        logger.error("Status sesi tidak berubah menjadi selesai: session_id=%s", session_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Terjadi gangguan saat menyimpan. Coba lagi sebentar lagi.",
        )

    return _end_result(updated)
