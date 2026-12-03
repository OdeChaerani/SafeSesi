"""Pengelolaan kelas oleh admin: buat dan ubah kelas, nonaktifkan, dan masukkan atau keluarkan anggota.

Kelas tidak pernah dihapus (sesi lama menunjuk ke kelas); dinonaktifkan lewat deleted_at.
Mahasiswa tanpa NPM (luar institusi) tidak boleh menjadi anggota kelas; mereka hanya memakai jalur mandiri.
"""
from __future__ import annotations

from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Query, status

from api.deps import get_db, require_role
from repositories.classes import (
    add_class_members,
    admin_get_class,
    admin_list_classes,
    create_class,
    get_users_for_membership,
    list_class_members,
    lookup_students_by_npm,
    remove_class_member,
    set_class_active,
    update_class,
)
from repositories.profiles import NPM_MAX_LENGTH
from schemas.admin import (
    AddMembersRequest,
    AdminClassRow,
    ClassCreate,
    ClassMemberRow,
    ClassUpdate,
    NpmLookupRequest,
)

router = APIRouter(prefix="/admin/classes", tags=["admin-classes"])

_DUPLICATE_CLASS = HTTPException(
    status_code=status.HTTP_409_CONFLICT, detail="Sudah ada kelas aktif dengan nama dan tahun akademik yang sama."
)


async def _class_or_404(conn: asyncpg.Connection, class_id: int) -> dict[str, Any]:
    cls = await admin_get_class(conn, class_id)
    if cls is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kelas tidak ditemukan.")
    return cls


async def _active_class_or_error(conn: asyncpg.Connection, class_id: int) -> dict[str, Any]:
    cls = await _class_or_404(conn, class_id)
    if not cls["active"]:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Kelas nonaktif. Aktifkan kembali sebelum mengubah anggotanya."
        )
    return cls


@router.get("", response_model=list[AdminClassRow])
async def get_classes(
    include_inactive: bool = Query(False),
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    return await admin_list_classes(conn, include_inactive)


@router.post("", response_model=AdminClassRow, status_code=status.HTTP_201_CREATED)
async def post_class(
    payload: ClassCreate,
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    try:
        class_id = await create_class(conn, payload.name, payload.academic_year)
    except asyncpg.UniqueViolationError:
        raise _DUPLICATE_CLASS
    return await admin_get_class(conn, class_id)


@router.patch("/{class_id}", response_model=AdminClassRow)
async def patch_class(
    class_id: int,
    payload: ClassUpdate,
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    await _active_class_or_error(conn, class_id)
    try:
        await update_class(conn, class_id, payload.name, payload.academic_year)
    except asyncpg.UniqueViolationError:
        raise _DUPLICATE_CLASS
    return await admin_get_class(conn, class_id)


@router.post("/{class_id}/deactivate", response_model=AdminClassRow)
async def deactivate_class(
    class_id: int,
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Menonaktifkan kelas (sesi dan anggotanya tetap tersimpan; kelas hilang dari daftar pengguna)."""
    await _class_or_404(conn, class_id)
    await set_class_active(conn, class_id, False)
    return await admin_get_class(conn, class_id)


@router.post("/{class_id}/activate", response_model=AdminClassRow)
async def activate_class(
    class_id: int,
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    await _class_or_404(conn, class_id)
    try:
        await set_class_active(conn, class_id, True)
    except asyncpg.UniqueViolationError:  # sudah ada kelas aktif lain dengan nama dan tahun sama
        raise _DUPLICATE_CLASS
    return await admin_get_class(conn, class_id)


@router.get("/{class_id}/members", response_model=list[ClassMemberRow])
async def get_members(
    class_id: int,
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    await _class_or_404(conn, class_id)
    return await list_class_members(conn, class_id)


@router.post("/{class_id}/members/lookup-npm")
async def lookup_npm(
    class_id: int,
    payload: NpmLookupRequest,
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> dict[str, Any]:
    """Pratinjau tempel-NPM: siapa yang cocok, yang sudah anggota, dan NPM yang tidak ditemukan. Tidak menyimpan apa pun."""
    await _active_class_or_error(conn, class_id)
    # Sama seperti saat disimpan di profil: semua spasi dibuang. Sisanya dibandingkan tanpa beda huruf.
    wanted = list({n.lower(): n for n in ("".join(raw.split()) for raw in payload.npms) if n}.values())
    too_long = [n for n in wanted if len(n) > NPM_MAX_LENGTH]
    wanted = [n for n in wanted if len(n) <= NPM_MAX_LENGTH]
    found = await lookup_students_by_npm(conn, class_id, [n.lower() for n in wanted]) if wanted else []
    matched = {r["npm"].lower() for r in found}
    return {"found": found, "not_found": too_long + [n for n in wanted if n.lower() not in matched]}


@router.post("/{class_id}/members")
async def post_members(
    class_id: int,
    payload: AddMembersRequest,
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> dict[str, Any]:
    """Memasukkan anggota. Hanya dosen dan mahasiswa ber-NPM; yang lain ditolak dengan alasannya, sisanya tetap masuk."""
    await _active_class_or_error(conn, class_id)
    user_ids = list(dict.fromkeys(payload.user_ids))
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


@router.delete("/{class_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_member(
    class_id: int,
    user_id: int,
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> None:
    await _active_class_or_error(conn, class_id)
    if not await remove_class_member(conn, class_id, user_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pengguna ini bukan anggota kelas.")
