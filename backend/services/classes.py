"""Aturan kelas: yang dilihat anggota, dan pengelolaan kelas oleh admin.

Kelas tidak pernah dihapus (sesi lama menunjuk ke kelas); dinonaktifkan lewat deleted_at.
Mahasiswa tanpa NPM (luar institusi) tidak boleh menjadi anggota kelas; mereka hanya memakai jalur mandiri.
"""
from __future__ import annotations

from typing import Any

import asyncpg

from core.errors import FieldError
from repositories.classes import (
    add_class_members,
    admin_get_class,
    create_class,
    get_class,
    get_users_for_membership,
    is_class_member,
    lookup_students_by_npm,
    remove_class_member,
    set_class_active,
    update_class,
)
from repositories.profiles import NPM_MAX_LENGTH
from repositories.scenarios import fetch_public_scenarios


def _duplicate() -> FieldError:
    return FieldError("Sudah ada kelas aktif dengan nama dan tahun akademik yang sama.", 409)


async def _class_or_404(conn: asyncpg.Connection, class_id: int) -> dict[str, Any]:
    cls = await admin_get_class(conn, class_id)
    if cls is None:
        raise FieldError("Kelas tidak ditemukan.", 404)
    return cls


async def _active_class_or_error(conn: asyncpg.Connection, class_id: int) -> dict[str, Any]:
    cls = await _class_or_404(conn, class_id)
    if not cls["active"]:
        raise FieldError("Kelas nonaktif. Aktifkan kembali sebelum mengubah anggotanya.", 409)
    return cls


async def class_scenarios_for_member(conn: asyncpg.Connection, class_id: int, student_id: int) -> dict[str, Any]:
    """Skenario yang ditetapkan untuk kelas, hanya untuk anggota kelas itu (ringkasan publik saja)."""
    class_info = await get_class(conn, class_id)
    if not class_info:
        raise FieldError("Kelas tidak ditemukan.", 404)
    if not await is_class_member(conn, class_id, student_id):
        raise FieldError("Bukan anggota kelas ini.", 403)
    items = await fetch_public_scenarios(conn, student_id, class_id=class_id)
    completed = sum(1 for item in items if item["completed_attempts"] > 0)
    return {"class_info": {**class_info, "scenario_count": len(items), "completed_count": completed}, "items": items}


async def create_new_class(conn: asyncpg.Connection, name: str, academic_year: str) -> dict[str, Any]:
    try:
        class_id = await create_class(conn, name, academic_year)
    except asyncpg.UniqueViolationError as exc:
        raise _duplicate() from exc
    return await admin_get_class(conn, class_id)


async def edit_class(conn: asyncpg.Connection, class_id: int, name: str | None, academic_year: str | None) -> dict[str, Any]:
    await _active_class_or_error(conn, class_id)
    try:
        await update_class(conn, class_id, name, academic_year)
    except asyncpg.UniqueViolationError as exc:
        raise _duplicate() from exc
    return await admin_get_class(conn, class_id)


async def set_active(conn: asyncpg.Connection, class_id: int, active: bool) -> dict[str, Any]:
    """Menonaktifkan (sesi dan anggota tetap tersimpan) atau mengaktifkan kembali sebuah kelas."""
    await _class_or_404(conn, class_id)
    try:
        await set_class_active(conn, class_id, active)
    except asyncpg.UniqueViolationError as exc:  # sudah ada kelas aktif lain dengan nama dan tahun sama
        raise _duplicate() from exc
    return await admin_get_class(conn, class_id)


async def ensure_class_exists(conn: asyncpg.Connection, class_id: int) -> None:
    await _class_or_404(conn, class_id)


async def lookup_npm(conn: asyncpg.Connection, class_id: int, npms: list[str]) -> dict[str, Any]:
    """Pratinjau tempel-NPM: siapa yang cocok, yang sudah anggota, dan NPM yang tidak ditemukan. Tidak menyimpan apa pun."""
    await _active_class_or_error(conn, class_id)
    # Sama seperti saat disimpan di profil: semua spasi dibuang. Sisanya dibandingkan tanpa beda huruf.
    wanted = list({n.lower(): n for n in ("".join(raw.split()) for raw in npms) if n}.values())
    too_long = [n for n in wanted if len(n) > NPM_MAX_LENGTH]
    wanted = [n for n in wanted if len(n) <= NPM_MAX_LENGTH]
    found = await lookup_students_by_npm(conn, class_id, [n.lower() for n in wanted]) if wanted else []
    matched = {r["npm"].lower() for r in found}
    return {"found": found, "not_found": too_long + [n for n in wanted if n.lower() not in matched]}


async def add_members(conn: asyncpg.Connection, class_id: int, user_ids: list[int]) -> dict[str, Any]:
    """Memasukkan anggota. Hanya dosen dan mahasiswa ber-NPM; yang lain ditolak dengan alasannya, sisanya tetap masuk."""
    await _active_class_or_error(conn, class_id)
    user_ids = list(dict.fromkeys(user_ids))
    users = await get_users_for_membership(conn, user_ids)
    allowed: list[int] = []
    rejected: list[dict[str, Any]] = []
    for uid in user_ids:
        user = users.get(uid)
        if user is None:
            rejected.append({"user_id": uid, "reason": "Akun tidak ditemukan."})
        elif user["role"] == "admin":
            rejected.append({"user_id": uid, "reason": "Akun admin tidak bisa menjadi anggota kelas."})
        elif user["role"] == "student" and not user["npm"]:
            rejected.append({"user_id": uid, "reason": "Mahasiswa tanpa NPM (luar institusi) hanya bisa memakai jalur mandiri."})
        else:
            allowed.append(uid)
    added = await add_class_members(conn, class_id, allowed) if allowed else []
    return {"added": added, "already_member": [u for u in allowed if u not in set(added)], "rejected": rejected}


async def remove_member(conn: asyncpg.Connection, class_id: int, user_id: int) -> None:
    await _active_class_or_error(conn, class_id)
    if not await remove_class_member(conn, class_id, user_id):
        raise FieldError("Pengguna ini bukan anggota kelas.", 404)
