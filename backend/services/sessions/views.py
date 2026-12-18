"""Data sesi untuk dibaca (detail, transkrip, briefing, pengamatan, riwayat). Sesi sudah dimuat dan lolos pemeriksaan akses."""
from __future__ import annotations

from typing import Any

import asyncpg

from repositories.classes import get_class
from repositories.evaluations import get_evaluation_by_session
from repositories.observations import get_face_frames, get_vocal_observations, latest_consent
from repositories.sessions import list_student_sessions
from repositories.topics import get_latest_topic_notes
from repositories.turns import get_session_turns
from schemas.scenario import PublicScenarioInfo
from services.observations.face import summarize_face
from services.sessions.access import sees_hidden_topics
from services.simulation.idle import sweep_idle_sessions


def student_visible_topics(topic_notes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Topik yang boleh dilihat mahasiswa: hanya yang deskripsi terakhirnya tidak kosong.

    Topik kosong dibuang seluruhnya karena namanya bisa membocorkan judul fakta tersembunyi.
    """
    return [
        {"name": note.get("topic_name"), "description": note.get("description")}
        for note in topic_notes
        if (note.get("description") or "").strip()
    ]


async def topics_for_viewer(conn: asyncpg.Connection, session_id: int, user: dict[str, Any]) -> list[dict[str, Any]]:
    notes = await get_latest_topic_notes(conn, session_id)
    return notes if sees_hidden_topics(user) else student_visible_topics(notes)


def to_public_session(session: dict[str, Any]) -> dict[str, Any]:
    """Data sesi untuk frontend: scenario_snapshot diganti ringkasan publik skenario."""
    public = {k: v for k, v in session.items() if k != "scenario_snapshot"}
    public["scenario"] = PublicScenarioInfo.from_snapshot(
        session.get("scenario_snapshot") or {}, scenario_id=session.get("scenario_id")
    ).model_dump()
    return public


async def list_sessions(
    conn: asyncpg.Connection, user_id: int, *, kind: str, scenario_id: int | None, status: str | None, limit: int
) -> Any:
    """Riwayat sesi milik mahasiswa, terbaru dulu, beserta hitungan untuk beranda."""
    await sweep_idle_sessions(conn, user_id)
    return await list_student_sessions(conn, user_id, kind=kind, scenario_id=scenario_id, status=status, limit=limit)


async def session_transcript(conn: asyncpg.Connection, session: dict[str, Any]) -> dict[str, Any]:
    """Pembicara, isi, waktu, dan jenis input tiap giliran. Client State dan data internal tidak dikirim."""
    class_info = await get_class(conn, session["class_id"]) if session.get("class_id") else None
    turns = await get_session_turns(conn, session["id"])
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


async def session_detail(
    conn: asyncpg.Connection, session: dict[str, Any], user: dict[str, Any], idle_limit_minutes: int
) -> dict[str, Any]:
    """Detail sesi dan riwayat turns.

    - topics (topik sesi ini, memuat judul hidden facts): hanya untuk dosen kelas sesi itu.
    - previous_topics: catatan topik sesi induk untuk sesi lanjutan (BRD 6.1.2).
      Mahasiswa hanya menerima topik berdeskripsi; sesi tanpa induk -> [].
    """
    detail = to_public_session(session)
    detail["idle_limit_minutes"] = idle_limit_minutes  # untuk pesan di frontend
    detail["turns"] = await get_session_turns(conn, session["id"])
    if sees_hidden_topics(user):
        detail["topics"] = await get_latest_topic_notes(conn, session["id"])
    parent_id = session.get("parent_session_id")
    detail["previous_topics"] = await topics_for_viewer(conn, parent_id, user) if parent_id else []
    return detail


async def briefing_topics(conn: asyncpg.Connection, session: dict[str, Any], user: dict[str, Any]) -> dict[str, Any]:
    """Catatan topik sesi yang akan dilanjutkan, untuk halaman briefing mode continue.

    Mahasiswa hanya menerima topik yang deskripsi terakhirnya tidak kosong.
    """
    evaluation = await get_evaluation_by_session(conn, session["id"])
    return {
        "session_id": session["id"],
        "topics": await topics_for_viewer(conn, session["id"], user),
        "evaluation_status": evaluation["status"] if evaluation else "none",
    }


async def session_observations(conn: asyncpg.Connection, session: dict[str, Any]) -> dict[str, Any]:
    """Pengamatan vokal dan wajah per giliran."""
    session_id = session["id"]
    return {
        "session_id": session_id,
        "vocal": {"turns": await get_vocal_observations(conn, session_id)},
        "face": {
            # Persetujuan kamera milik pemilik sesi: True/False, atau None bila belum pernah dicatat.
            "camera_consent": await latest_consent(conn, session["student_id"], "camera"),
            **summarize_face(await get_face_frames(conn, session_id), await get_session_turns(conn, session_id)),
        },
    }
