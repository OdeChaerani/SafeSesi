"""Aturan dosen atas kelasnya: detail kelas, penugasan latihan, dan pengaturan khusus per mahasiswa."""
from __future__ import annotations

from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

import asyncpg

from core.errors import FieldError
from repositories.classes import get_class
from repositories.lecturer.overview import get_class_progress, get_class_recap_rows, get_managed_class
from repositories.lecturer.assignments import (
    add_assignment,
    delete_assignment,
    has_class_sessions,
    lock_assignable,
    lock_assignment,
    update_assignment,
)
from repositories.lecturer.overrides import (
    active_student_ids,
    delete_override,
    is_active_student,
    lock_override,
    lock_overrides,
    save_override,
    save_overrides,
)
from schemas.lecturer.assignment import AssignmentInput, BulkOverrideInput, DueInput, OverrideInput


async def managed_class(conn: asyncpg.Connection, class_id: int, lecturer_id: int) -> dict[str, Any]:
    """Kelas yang diampu dosen ini. 404 bila tidak ada, 403 bila ada tetapi bukan kelasnya."""
    if not await get_class(conn, class_id):
        raise FieldError("Kelas tidak ditemukan.", 404)
    class_info = await get_managed_class(conn, lecturer_id, class_id)
    if not class_info:
        raise FieldError("Kelas ini bukan kelas yang diampu.", 403)
    return class_info


async def class_detail(conn: asyncpg.Connection, class_id: int, lecturer_id: int) -> dict[str, Any]:
    class_info = await managed_class(conn, class_id, lecturer_id)
    return {"class_info": class_info, **await get_class_progress(conn, class_id, lecturer_id)}


def mean(values: list[float]) -> float | None:
    """Rata-rata satu desimal, pembulatan ke atas pada .x5 (bukan ke genap). Kosong bila tidak ada nilai."""
    if not values:
        return None
    return float((sum(Decimal(str(v)) for v in values) / len(values)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


async def class_recap(conn: asyncpg.Connection, class_id: int, lecturer_id: int) -> dict[str, Any]:
    """Nilai tiap mahasiswa per latihan (rata-rata dan nilai tiap dosen) untuk tampilan dan unduhan rekap.

    Latihan berurutan menurut penugasan ke kelas. Latihan yang belum dinilai tidak dihitung sebagai 0.
    """
    class_info = await managed_class(conn, class_id, lecturer_id)
    progress = await get_class_progress(conn, class_id, lecturer_id)
    counts, scores = await get_class_recap_rows(conn, class_id)
    session_count = {(r["student_id"], r["scenario_id"]): r["session_count"] for r in counts}
    given: dict[tuple[int, int], list[dict[str, Any]]] = {}
    reviewers: dict[int, str] = {}
    members = {s["user_id"] for s in progress["students"]}
    scenario_ids = {sc["id"] for sc in progress["scenarios"]}
    for r in scores:
        if r["student_id"] not in members or r["scenario_id"] not in scenario_ids:
            continue
        given.setdefault((r["student_id"], r["scenario_id"]), []).append({"reviewer_id": r["reviewer_id"], "score": r["score"]})
        reviewers[r["reviewer_id"]] = r["reviewer_name"]
    students = []
    for s in progress["students"]:
        cells = []
        for cell in s["progress"]:
            key = (s["user_id"], cell["scenario_id"])
            cell_scores = given.get(key, [])
            cells.append({
                **cell,
                "session_count": session_count.get(key, 0),
                "average": mean([c["score"] for c in cell_scores]),
                "scores": cell_scores,
            })
        students.append({
            **{k: s[k] for k in ("user_id", "name", "npm", "photo_v")},
            "average": mean([c["average"] for c in cells if c["average"] is not None]),
            "cells": cells,
        })
    return {
        "class_name": class_info["name"],
        "academic_year": class_info["academic_year"],
        "scenarios": [{"id": sc["id"], "title": sc["title"]} for sc in progress["scenarios"]],
        "reviewers": [{"id": rid, "name": name} for rid, name in sorted(reviewers.items(), key=lambda kv: (kv[1], kv[0]))],
        "students": students,
    }


def _require_future(due_at: datetime | None) -> None:
    if due_at is not None and due_at <= datetime.now(timezone.utc):
        raise FieldError("Tenggat harus di masa depan.", 422)


async def _assignment_or_404(conn: asyncpg.Connection, class_id: int, scenario_id: int) -> dict[str, Any]:
    assignment = await lock_assignment(conn, class_id, scenario_id)
    if not assignment:
        raise FieldError("Latihan tidak ditemukan di kelas ini.", 404)
    return assignment


async def assign(conn: asyncpg.Connection, class_id: int, lecturer_id: int, payload: AssignmentInput) -> None:
    await managed_class(conn, class_id, lecturer_id)
    _require_future(payload.due_at)
    try:
        async with conn.transaction():
            if not await lock_assignable(conn, lecturer_id, payload.scenario_id):
                raise FieldError("Skenario tidak ditemukan.", 404)
            await add_assignment(
                conn, class_id, payload.scenario_id, lecturer_id, payload.due_at, payload.lock_after_due,
                payload.required_sessions,
            )
    except asyncpg.UniqueViolationError as exc:
        raise FieldError("Skenario ini sudah ada di kelas.", 409) from exc


async def change_due(conn: asyncpg.Connection, class_id: int, scenario_id: int, lecturer_id: int, payload: DueInput) -> None:
    await managed_class(conn, class_id, lecturer_id)
    async with conn.transaction():
        assignment = await _assignment_or_404(conn, class_id, scenario_id)
        # Tenggat lama yang sudah lewat boleh tetap, misalnya saat hanya mengubah penguncian.
        if payload.due_at != assignment["due_at"]:
            _require_future(payload.due_at)
        await update_assignment(
            conn, class_id, scenario_id, payload.due_at, payload.lock_after_due, payload.required_sessions
        )


async def unassign(conn: asyncpg.Connection, class_id: int, scenario_id: int, lecturer_id: int) -> None:
    await managed_class(conn, class_id, lecturer_id)
    async with conn.transaction():
        await _assignment_or_404(conn, class_id, scenario_id)
        # shortcut: sesi yang dimulai tepat bersamaan bisa lolos; kunci baris juga di jalur mulai sesi bila perlu.
        if await has_class_sessions(conn, class_id, scenario_id):
            raise FieldError("Sudah ada mahasiswa yang punya sesi pada latihan ini. Ubah tenggat atau kunci saja.", 409)
        await delete_assignment(conn, class_id, scenario_id)


async def give_override(
    conn: asyncpg.Connection, class_id: int, scenario_id: int, student_id: int, lecturer_id: int, payload: OverrideInput
) -> None:
    await managed_class(conn, class_id, lecturer_id)
    async with conn.transaction():
        await _assignment_or_404(conn, class_id, scenario_id)
        if not await is_active_student(conn, class_id, student_id):
            raise FieldError("Mahasiswa tidak ditemukan di kelas ini.", 404)
        existing = await lock_override(conn, class_id, scenario_id, student_id)
        # Tenggat khusus yang sudah lewat boleh tetap, misalnya saat hanya mengubah batas percobaan.
        if payload.due_at is not None and payload.due_at != (existing or {}).get("due_at"):
            _require_future(payload.due_at)
        await save_override(conn, class_id, scenario_id, student_id, payload.due_at, payload.max_attempts, payload.reason, lecturer_id)


async def give_overrides(
    conn: asyncpg.Connection, class_id: int, scenario_id: int, lecturer_id: int, payload: BulkOverrideInput
) -> None:
    """Pengaturan khusus yang sama untuk beberapa mahasiswa dalam satu transaksi: semua tersimpan atau tidak sama sekali."""
    await managed_class(conn, class_id, lecturer_id)
    async with conn.transaction():
        await _assignment_or_404(conn, class_id, scenario_id)
        if len(await active_student_ids(conn, class_id, payload.student_ids)) != len(payload.student_ids):
            raise FieldError("Ada mahasiswa yang tidak ditemukan di kelas ini.", 404)
        existing = await lock_overrides(conn, class_id, scenario_id, payload.student_ids)
        # Tenggat khusus yang sudah lewat boleh tetap hanya bila semua mahasiswa sudah memakainya.
        if payload.due_at is not None and any(existing.get(sid) != payload.due_at for sid in payload.student_ids):
            _require_future(payload.due_at)
        await save_overrides(conn, class_id, scenario_id, payload.student_ids, payload.due_at, payload.max_attempts, payload.reason, lecturer_id)


async def revoke_override(conn: asyncpg.Connection, class_id: int, scenario_id: int, student_id: int, lecturer_id: int) -> None:
    await managed_class(conn, class_id, lecturer_id)
    if not await delete_override(conn, class_id, scenario_id, student_id):
        raise FieldError("Pengaturan khusus tidak ditemukan.", 404)
