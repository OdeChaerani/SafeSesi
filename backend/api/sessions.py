from __future__ import annotations

from typing import Any, Literal

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse

from api.deps import ensure_can_view_session, get_current_user, get_db, require_role, FieldErrorRoute
from core.config import get_settings
from repositories.sessions import get_session_by_id
from schemas.session import CreateSessionRequest, DeletedResponse, CreateTurnRequest, EndSessionResponse, SessionResponse, TurnResponse
from schemas.student import SessionHistoryResponse, TranscriptResponse
from services.evaluation.service import auto_evaluate_class_session
from services.sessions import delete as session_delete, start as session_start, turn_stream, turns as session_turns, views as session_views
from services.simulation.idle import ensure_session_live

router = APIRouter(prefix="/sessions", tags=["sessions"], route_class=FieldErrorRoute)

User = Depends(get_current_user)
Student = Depends(require_role("student"))
Db = Depends(get_db)


async def _viewable_session(conn: asyncpg.Connection, session_id: int, user: dict[str, Any]) -> dict[str, Any]:
    """Sesi untuk DIBACA: harus ada, dibereskan bila lewat batas diam, dan boleh dilihat user ini."""
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sesi tidak ditemukan.")
    session = await ensure_session_live(conn, session)
    await ensure_can_view_session(conn, session, user)
    return session


@router.post("", response_model=SessionResponse, status_code=status.HTTP_201_CREATED)
async def create_new_session(payload: CreateSessionRequest, user: dict[str, Any] = Student, conn: asyncpg.Connection = Db) -> Any:
    """Membuat sesi simulasi konseling baru (new, repeat, atau continue) dalam SATU transaksi atomik."""
    return await session_start.start_session(conn, user, payload)


@router.get("", response_model=SessionHistoryResponse)
async def list_my_sessions(
    kind: Literal["all", "independent", "class"] = Query(default="all", alias="type", description="Jenis latihan"),
    scenario_id: int | None = Query(default=None, description="Saring berdasarkan skenario"),
    session_status: Literal["completed", "in_progress"] | None = Query(default=None, alias="status", description="Saring status sesi"),
    limit: int = Query(default=100, ge=1, le=100, description="Jumlah maksimum baris (tanpa paginasi)"),
    user: dict[str, Any] = Student,
    conn: asyncpg.Connection = Db,
) -> Any:
    """Riwayat sesi milik mahasiswa yang sedang masuk, terbaru dulu, beserta hitungan untuk beranda."""
    return await session_views.list_sessions(
        conn, user["id"], kind=kind, scenario_id=scenario_id, status=session_status, limit=limit
    )


@router.delete("", response_model=DeletedResponse)
async def delete_client_history(
    scenario_id: int = Query(description="Klien (skenario) yang seluruh riwayat latihan mandirinya dihapus"),
    user: dict[str, Any] = Student,
    conn: asyncpg.Connection = Db,
) -> Any:
    """Menghapus semua sesi latihan mandiri dengan satu klien. Sesi kelas tidak ikut."""
    return {"deleted": await session_delete.delete_client_history(conn, scenario_id, user)}


@router.delete("/{session_id}", response_model=DeletedResponse)
async def delete_one_session(session_id: int, user: dict[str, Any] = Student, conn: asyncpg.Connection = Db) -> Any:
    """Menghapus satu sesi latihan mandiri (ditandai terhapus; dibuang permanen oleh purge setelah 30 hari)."""
    return {"deleted": await session_delete.delete_session(conn, session_id, user)}


@router.delete("/{session_id}/attempt", response_model=DeletedResponse)
async def delete_session_attempt(session_id: int, user: dict[str, Any] = Student, conn: asyncpg.Connection = Db) -> Any:
    """Menghapus satu percobaan: sesi yang memuat session_id beserta seluruh sesi awal dan lanjutannya."""
    return {"deleted": await session_delete.delete_attempt(conn, session_id, user)}


@router.get("/{session_id}/transcript", response_model=TranscriptResponse)
async def get_session_transcript(session_id: int, user: dict[str, Any] = User, conn: asyncpg.Connection = Db) -> Any:
    """Transkrip sesi. Aturan akses sama dengan detail sesi: mahasiswa pemilik, atau dosen kelas yang mengelola sesi itu."""
    return await session_views.session_transcript(conn, await _viewable_session(conn, session_id, user))


@router.get("/{session_id}")
async def get_session_detail(session_id: int, user: dict[str, Any] = User, conn: asyncpg.Connection = Db) -> dict[str, Any]:
    """Detail sesi konseling dan riwayat turns; topik tersembunyi hanya untuk dosen kelas sesi itu."""
    session = await _viewable_session(conn, session_id, user)
    return await session_views.session_detail(conn, session, user, get_settings().IDLE_LIMIT_MINUTES)


@router.get("/{session_id}/briefing-topics")
async def get_briefing_topics(session_id: int, user: dict[str, Any] = User, conn: asyncpg.Connection = Db) -> dict[str, Any]:
    """Catatan topik sesi yang akan dilanjutkan, untuk halaman briefing mode continue (session_id = calon parent_session_id)."""
    return await session_views.briefing_topics(conn, await _viewable_session(conn, session_id, user), user)


@router.get("/{session_id}/observations")
async def get_session_observations(session_id: int, user: dict[str, Any] = User, conn: asyncpg.Connection = Db) -> dict[str, Any]:
    """Pengamatan vokal dan wajah per giliran. Aturan akses sama dengan detail sesi."""
    return await session_views.session_observations(conn, await _viewable_session(conn, session_id, user))


@router.post("/{session_id}/turns", response_model=TurnResponse)
async def send_counselor_turn(
    session_id: int, payload: CreateTurnRequest, user: dict[str, Any] = User, conn: asyncpg.Connection = Db
) -> Any:
    """Mengirim giliran ucapan konselor dan menerima respons klien virtual."""
    return await session_turns.send_turn(conn, session_id, user, payload)


@router.post("/{session_id}/turns/stream")
async def send_counselor_turn_stream(
    session_id: int, payload: CreateTurnRequest, request: Request, user: dict[str, Any] = User
) -> StreamingResponse:
    """Seperti POST /turns, tetapi kalimat balasan klien beserta suaranya dikirim selagi Peran B masih menulis (NDJSON).

    Urutan peristiwa dan bentuknya: services/sessions/turn_stream.py. Galat sebelum kalimat pertama = respons HTTP biasa.
    """
    stream = await turn_stream.open_turn_stream(request.app.state.db_pool, session_id, user, payload)
    return StreamingResponse(
        stream, media_type="application/x-ndjson", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"}
    )


@router.post("/{session_id}/end", response_model=EndSessionResponse)
async def end_active_session(session_id: int, request: Request, user: dict[str, Any] = User, conn: asyncpg.Connection = Db) -> Any:
    """Mengakhiri sesi konseling; sesi yang sudah lewat batas diam lebih dulu berakhir 'idle' (pengakhiran manual idempoten).

    Sesi kelas langsung dievaluasi di background.
    """
    result = await session_turns.finish_session(conn, session_id, user)
    await auto_evaluate_class_session(conn, request.app.state.db_pool, get_settings(), session_id)
    return result
