"""Tinjauan dosen atas sesi kelas: nilai 0-100 wajib + catatan opsional. Sesi sudah lolos pemeriksaan akses di router."""
from __future__ import annotations

from typing import Any

import asyncpg

from core.errors import FieldError
from repositories.lecturer.reviews import delete_review, find_other_graded_session, get_session_student, list_reviews, upsert_review
from schemas.lecturer.overview import ReviewRequest


async def reviews_for(conn: asyncpg.Connection, session_id: int, user: dict[str, Any]) -> dict[str, Any]:
    """Dosen melihat semua tinjauan beserta penanda miliknya; mahasiswa melihat nilai dan catatan dari semua dosen."""
    rows = await list_reviews(conn, session_id)
    average = round(sum(r["score"] for r in rows) / len(rows), 1) if rows else None
    if user["role"] == "lecturer":
        return {
            "reviews": [{**r, "is_mine": r["reviewer_id"] == user["id"]} for r in rows],
            "score_average": average,
            "student": await get_session_student(conn, session_id),
            "graded_elsewhere": await find_other_graded_session(conn, session_id, user["id"]),
        }
    return {"reviews": rows, "score_average": average}


async def save_review(conn: asyncpg.Connection, session_id: int, user: dict[str, Any], payload: ReviewRequest) -> dict[str, Any]:
    """Beri nilai (wajib) dan catatan (opsional), atau ubah keduanya. Hanya baris milik dosen pemanggil yang berubah."""
    if not await upsert_review(conn, session_id, user["id"], payload.note, payload.score):
        raise FieldError(
            "Nilai sudah diberikan pada sesi lain untuk tugas ini. Batalkan nilai itu dulu bila ingin menilai sesi ini.", 409
        )
    return await reviews_for(conn, session_id, user)


async def remove_review(conn: asyncpg.Connection, session_id: int, lecturer_id: int) -> None:
    if not await delete_review(conn, session_id, lecturer_id):
        raise FieldError("Belum ada nilai dari dosen ini pada sesi ini.", 404)
