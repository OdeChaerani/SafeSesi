"""Respons pengelolaan akun untuk admin. Kolom eksplisit: hash dan token tidak pernah ikut terkirim."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from schemas.auth import Role

AccountStatus = Literal["aktif", "menunggu", "kedaluwarsa", "nonaktif"]
# Saringan daftar: salah satu status, atau "semua" termasuk yang nonaktif. Tanpa saringan = hanya akun yang tidak nonaktif.
AccountStatusFilter = Literal["aktif", "menunggu", "kedaluwarsa", "nonaktif", "semua"]


class AdminUserRow(BaseModel):
    id: int
    name: str
    email: str
    role: Role
    npm: str | None
    asal_institusi: str | None
    nip: str | None
    photo_v: int | None = None
    status: AccountStatus
    classes: list[str]


class AdminUserList(BaseModel):
    items: list[AdminUserRow]
    total: int
    page: int
    page_size: int


class ClassCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    academic_year: str = Field(..., min_length=1, max_length=20)

    @field_validator("name", "academic_year")
    @classmethod
    def strip_text(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("Tidak boleh kosong.")
        return v


class ClassUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=100)
    academic_year: str | None = Field(None, min_length=1, max_length=20)

    @field_validator("name", "academic_year")
    @classmethod
    def strip_text(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = " ".join(v.split())
        if not v:
            raise ValueError("Tidak boleh kosong.")
        return v


class AdminClassRow(BaseModel):
    id: int
    name: str
    academic_year: str
    active: bool
    student_count: int
    lecturer_count: int


class ClassMemberRow(BaseModel):
    user_id: int
    name: str
    email: str
    role: Role
    npm: str | None
    nip: str | None


class AddMembersRequest(BaseModel):
    user_ids: list[int] = Field(..., min_length=1, max_length=500)


class NpmLookupRequest(BaseModel):
    npms: list[str] = Field(..., min_length=1, max_length=500)


class BulkCreateUsers(BaseModel):
    """Baris dikirim apa adanya agar tiap baris divalidasi sendiri dan galatnya dilaporkan per baris."""

    users: list[dict[str, Any]] = Field(..., min_length=1, max_length=200)
