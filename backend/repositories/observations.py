"""Penyimpanan pengamatan vokal (vocal_observations, vocal_session_averages) dan wajah (face_observations, consents)."""
from __future__ import annotations

import json
from typing import Any

import asyncpg

from services.observations.vocal import session_summary


async def save_vocal_observation(conn: asyncpg.Connection, session_id: int, turn_id: int, m: dict[str, Any]) -> None:
    await conn.execute(
        """
        INSERT INTO vocal_observations (session_id, turn_id, speaking_rate, mean_pitch, mean_energy, usable, note)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        """,
        session_id,
        turn_id,
        m.get("speaking_rate"),
        m.get("mean_pitch"),
        m.get("mean_energy"),
        bool(m.get("usable")),
        m.get("note"),
    )


async def get_vocal_observations(conn: asyncpg.Connection, session_id: int) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        """
        SELECT v.id, t.turn_no, v.speaking_rate::float8, v.mean_pitch::float8, v.mean_energy::float8,
               v.rate_ratio::float8, v.pitch_ratio::float8, v.energy_ratio::float8, v.usable, v.note
        FROM vocal_observations v JOIN turns t ON t.id = v.turn_id
        WHERE v.session_id = $1
        ORDER BY t.turn_no
        """,
        session_id,
    )
    return [dict(r) for r in rows]


async def get_vocal_averages(conn: asyncpg.Connection, session_id: int) -> dict[str, Any] | None:
    row = await conn.fetchrow(
        """
        SELECT speaking_rate::float8, mean_pitch::float8, mean_energy::float8
        FROM vocal_session_averages WHERE session_id = $1
        """,
        session_id,
    )
    return dict(row) if row else None


async def finalize_vocal_summary(conn: asyncpg.Connection, session_id: int) -> None:
    """Saat sesi diakhiri: hitung rata-rata sesi dan rasio tiap giliran, simpan dalam satu transaksi."""
    rows = await get_vocal_observations(conn, session_id)
    if not rows:
        return
    averages, ratios = session_summary(rows)
    async with conn.transaction():
        await conn.executemany(
            "UPDATE vocal_observations SET rate_ratio = $2, pitch_ratio = $3, energy_ratio = $4 WHERE id = $1",
            [(r["id"], r["rate_ratio"], r["pitch_ratio"], r["energy_ratio"]) for r in ratios],
        )
        await conn.execute(
            """
            INSERT INTO vocal_session_averages (session_id, speaking_rate, mean_pitch, mean_energy)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (session_id) DO UPDATE
            SET speaking_rate = $2, mean_pitch = $3, mean_energy = $4
            """,
            session_id,
            averages["speaking_rate"],
            averages["mean_pitch"],
            averages["mean_energy"],
        )


# --- Persetujuan dan pengamatan wajah ---


async def save_consent(conn: asyncpg.Connection, user_id: int, kind: str, version: str, granted: bool) -> None:
    await conn.execute(
        "INSERT INTO consents (user_id, kind, version, granted) VALUES ($1, $2::consent_kind, $3, $4)",
        user_id, kind, version, granted,
    )


async def latest_consent(conn: asyncpg.Connection, user_id: int, kind: str) -> bool | None:
    """Persetujuan terakhir (True/False), atau None bila belum pernah dicatat."""
    return await conn.fetchval(
        "SELECT granted FROM consents WHERE user_id = $1 AND kind = $2::consent_kind ORDER BY recorded_at DESC, id DESC LIMIT 1",
        user_id, kind,
    )


async def save_face_frames(conn: asyncpg.Connection, session_id: int, frames: list[dict[str, Any]]) -> int:
    """Simpan satu batch; kiriman ulang (session_id, time_ms sama) diabaikan. Hasil: jumlah baris baru."""
    rows = await conn.fetch(
        """
        INSERT INTO face_observations
            (session_id, time_ms, expression, score, usable, note, scores, detection_confidence, face_count)
        SELECT $1, f.time_ms, f.expression::facial_expression, f.score, f.usable, f.note, f.scores, f.detection_confidence, f.face_count
        FROM jsonb_to_recordset($2::jsonb) AS f(
            time_ms int, expression text, score numeric, usable boolean, note text,
            scores jsonb, detection_confidence numeric, face_count smallint)
        ON CONFLICT (session_id, time_ms) DO NOTHING
        RETURNING id
        """,
        session_id,
        json.dumps(frames),
    )
    return len(rows)


async def get_face_frames(conn: asyncpg.Connection, session_id: int) -> list[dict[str, Any]]:
    rows = await conn.fetch(
        """
        SELECT time_ms, usable, note, expression::text AS expression, score::float8 AS score, scores,
               detection_confidence::float8 AS detection_confidence, face_count
        FROM face_observations WHERE session_id = $1 ORDER BY time_ms
        """,
        session_id,
    )
    frames = []
    for r in rows:
        frame = dict(r)
        if isinstance(frame["scores"], str):
            frame["scores"] = json.loads(frame["scores"])
        frames.append(frame)
    return frames
