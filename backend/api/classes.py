"""Kelas: yang dilihat mahasiswa (/classes) dan pengelolaan oleh admin (/admin/classes). Aturannya ada di services/classes."""
from __future__ import annotations

from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, Query, status

from api.deps import FieldErrorRoute, get_db, require_role
from repositories.classes import admin_list_classes, list_class_members, list_user_classes
from schemas.admin import AddMembersRequest, AdminClassRow, ClassCreate, ClassMemberRow, ClassUpdate, NpmLookupRequest
from schemas.student import ClassScenariosResponse, ClassSummary
from services import classes

router = APIRouter(prefix="/classes", tags=["classes"], route_class=FieldErrorRoute)
admin_router = APIRouter(prefix="/admin/classes", tags=["admin-classes"], route_class=FieldErrorRoute)

Student = Depends(require_role("student"))
Admin = Depends(require_role("admin"))
Db = Depends(get_db)


@router.get("", response_model=list[ClassSummary])
async def list_my_classes(user: dict[str, Any] = Student, conn: asyncpg.Connection = Db) -> Any:
    """Kelas aktif tempat mahasiswa menjadi anggota: nama, tahun akademik, dan nama dosen."""
    return await list_user_classes(conn, user["id"])


@router.get("/{class_id}/scenarios", response_model=ClassScenariosResponse)
async def list_class_scenarios(class_id: int, user: dict[str, Any] = Student, conn: asyncpg.Connection = Db) -> Any:
    """Skenario yang ditetapkan untuk kelas, hanya untuk anggota kelas itu (ringkasan publik saja)."""
    return await classes.class_scenarios_for_member(conn, class_id, user["id"])


@admin_router.get("", response_model=list[AdminClassRow])
async def get_classes(include_inactive: bool = Query(False), _admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> Any:
    return await admin_list_classes(conn, include_inactive)


@admin_router.post("", response_model=AdminClassRow, status_code=status.HTTP_201_CREATED)
async def post_class(payload: ClassCreate, _admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> Any:
    return await classes.create_new_class(conn, payload.name, payload.academic_year)


@admin_router.patch("/{class_id}", response_model=AdminClassRow)
async def patch_class(class_id: int, payload: ClassUpdate, _admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> Any:
    return await classes.edit_class(conn, class_id, payload.name, payload.academic_year)


@admin_router.post("/{class_id}/deactivate", response_model=AdminClassRow)
async def deactivate_class(class_id: int, _admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> Any:
    """Menonaktifkan kelas (sesi dan anggotanya tetap tersimpan; kelas hilang dari daftar pengguna)."""
    return await classes.set_active(conn, class_id, False)


@admin_router.post("/{class_id}/activate", response_model=AdminClassRow)
async def activate_class(class_id: int, _admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> Any:
    return await classes.set_active(conn, class_id, True)


@admin_router.get("/{class_id}/members", response_model=list[ClassMemberRow])
async def get_members(class_id: int, _admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> Any:
    await classes.ensure_class_exists(conn, class_id)
    return await list_class_members(conn, class_id)


@admin_router.post("/{class_id}/members/lookup-npm")
async def lookup_npm(class_id: int, payload: NpmLookupRequest, _admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> dict[str, Any]:
    """Pratinjau tempel-NPM: siapa yang cocok dan NPM yang tidak ditemukan. Tidak menyimpan apa pun."""
    return await classes.lookup_npm(conn, class_id, payload.npms)


@admin_router.post("/{class_id}/members")
async def post_members(class_id: int, payload: AddMembersRequest, _admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> dict[str, Any]:
    """Memasukkan anggota. Hanya dosen dan mahasiswa ber-NPM; yang lain ditolak dengan alasannya, sisanya tetap masuk."""
    return await classes.add_members(conn, class_id, payload.user_ids)


@admin_router.delete("/{class_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_member(class_id: int, user_id: int, _admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> None:
    await classes.remove_member(conn, class_id, user_id)
