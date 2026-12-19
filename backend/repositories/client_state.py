from __future__ import annotations

from typing import Any
import asyncpg


async def save_client_state(
    conn: asyncpg.Connection,
    session_id: int,
    turn_id: int | None,
    state: dict[str, Any],
) -> int:
    """Menyimpan record ke tabel client_state_log. turn_id NULL untuk initial state."""
    state_id = await conn.fetchval(
        """
        INSERT INTO client_state_log (
            session_id, turn_id, emotion_type, emotion_cause, disclosure_level,
            disclosure_trigger, reasons_to_change, reasons_to_maintain,
            ambivalence_lean, discord_present, discord_context, discord_response,
            client_leaving, leaving_reason
        ) VALUES (
            $1, $2, $3, $4, $5::disclosure_level,
            $6, $7, $8,
            $9::ambivalence_lean, $10, $11, $12,
            $13, $14
        )
        RETURNING id
        """,
        session_id,
        turn_id,
        state["emotion_type"],
        state.get("emotion_cause"),
        state["disclosure_level"],
        state.get("disclosure_trigger"),
        state.get("reasons_to_change"),
        state.get("reasons_to_maintain"),
        state["ambivalence_lean"],
        bool(state.get("discord_present", False)),
        state.get("discord_context"),
        state.get("discord_response"),
        bool(state.get("client_leaving", False)),
        state.get("leaving_reason"),
    )
    return int(state_id)


async def get_latest_client_state(
    conn: asyncpg.Connection, session_id: int
) -> dict[str, Any] | None:
    """Mengambil record Client State paling mutakhir dari session_id."""
    row = await conn.fetchrow(
        """
        SELECT id, session_id, turn_id, emotion_type, emotion_cause,
               disclosure_level, disclosure_trigger, reasons_to_change,
               reasons_to_maintain, ambivalence_lean, discord_present,
               discord_context, discord_response, client_leaving, leaving_reason, created_at
        FROM client_state_log
        WHERE session_id = $1
        ORDER BY id DESC
        LIMIT 1
        """,
        session_id,
    )
    return dict(row) if row else None



async def update_client_state_details(
    conn: asyncpg.Connection, state_id: int, details: dict[str, Any]
) -> None:
    """Memperbarui field deskriptif satu baris client_state_log (State Detail Agent, mode split).

    Kolom keputusan (disclosure_level, discord_present, ambivalence_lean) tidak disentuh.
    """
    await conn.execute(
        """
        UPDATE client_state_log
        SET emotion_type = $2, emotion_cause = $3, disclosure_trigger = $4,
            reasons_to_change = $5, reasons_to_maintain = $6,
            discord_context = $7, discord_response = $8
        WHERE id = $1
        """,
        state_id,
        details["emotion_type"],
        details.get("emotion_cause"),
        details.get("disclosure_trigger"),
        details.get("reasons_to_change"),
        details.get("reasons_to_maintain"),
        details.get("discord_context"),
        details.get("discord_response"),
    )
