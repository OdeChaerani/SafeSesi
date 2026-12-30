"""Pengelolaan akun oleh admin (BRD 3.3: akun disediakan Admin). Aturannya ada di services/admin/users dan profile_photos."""
from __future__ import annotations

from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, Path, Query, Request, status

from api.deps import FieldErrorRoute, get_db, require_role
from core.config import get_settings
from core.rate_limit import client_ip
from repositories.password_reset import list_open_requests
from repositories.users import list_users
from schemas.admin import AccountStatusFilter, AdminUserList, BulkCreateUsers
from schemas.auth import CreateUserRequest, Role, UpdateUserRequest
from services.admin import photos as profile_photos, users as admin_users

router = APIRouter(prefix="/admin", tags=["admin"], route_class=FieldErrorRoute)

UserId = Path(ge=1, le=2**63 - 1)
Admin = Depends(require_role("admin"))
Db = Depends(get_db)


@router.get("/users", response_model=AdminUserList)
async def get_users(
    page: int = Query(1, ge=1, le=100_000),
    page_size: int = Query(20, ge=1, le=100),
    q: str | None = Query(None, max_length=100),
    role: Role | None = None,
    account_status: AccountStatusFilter | None = Query(None, alias="status"),
    class_id: int | None = Query(None, ge=1, le=2**63 - 1),
    _admin: dict[str, Any] = Admin,
    conn: asyncpg.Connection = Db,
) -> Any:
    """Daftar akun yang tidak nonaktif: pencarian nama/email/NPM/NIP, saringan role, status, dan kelas."""
    items, total = await list_users(
        conn, q=q, role=role, status=account_status, class_id=class_id, limit=page_size, offset=(page - 1) * page_size
    )
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user(payload: CreateUserRequest, admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> Any:
    """Membuat akun belum aktif, baris profilnya, dan tautan aktivasi dalam satu transaksi.

    Tautan dikirim ke email pengguna bila email diaktifkan, dan selalu ditampilkan sekali di respons ini
    (yang tersimpan hanya hash token) sebagai cadangan.
    """
    return await admin_users.create_user(conn, admin["id"], payload, get_settings())


@router.post("/users/bulk/check")
async def check_users_bulk(payload: BulkCreateUsers, _admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> Any:
    """Baris yang email, NPM, atau NIP-nya sudah dipakai, untuk pratinjau sebelum akun dibuat. Tidak menulis apa pun."""
    return await admin_users.check_users_bulk(conn, payload)


@router.post("/users/bulk")
async def create_users_bulk(payload: BulkCreateUsers, admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> Any:
    """Membuat banyak akun sekaligus. Tiap baris berdiri sendiri: baris yang gagal dilaporkan, yang lain tetap dibuat.

    Tautan aktivasi tiap akun hanya ada di respons ini, sama seperti pembuatan satu akun.
    """
    return await admin_users.create_users_bulk(conn, admin["id"], payload, get_settings())


@router.post("/users/{user_id}/resend-activation")
async def resend_activation(user_id: int, admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> Any:
    """Menerbitkan tautan aktivasi baru (tampil sekali) untuk akun yang belum aktif; tautan lama batal."""
    return await admin_users.resend_activation(conn, admin["id"], user_id, get_settings())


@router.post("/users/{user_id}/reset-password")
async def reset_user_password(
    user_id: int, request: Request, admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db
) -> Any:
    """Menerbitkan tautan atur ulang kata sandi sekali pakai untuk akun yang sudah aktif (tampil sekali)."""
    settings = get_settings()
    return await admin_users.issue_password_reset(conn, admin["id"], user_id, client_ip(request, settings), settings)


@router.get("/reset-requests")
async def get_reset_requests(_admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> Any:
    """Permintaan atur ulang kata sandi yang belum ditangani, terlama dulu (dasar angka penanda di menu Pengguna)."""
    items = await list_open_requests(conn)
    return {"items": items, "total": len(items)}


@router.post("/reset-requests/{request_id}/dismiss", status_code=status.HTTP_204_NO_CONTENT)
async def dismiss_reset_request(
    request_id: int = Path(ge=1, le=2**63 - 1), admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db
) -> None:
    """Menolak permintaan tanpa menerbitkan tautan (mis. salah ketik atau sudah teratasi)."""
    await admin_users.dismiss_reset_request(conn, admin["id"], request_id)


@router.put("/users/{user_id}/photo")
async def put_user_photo(
    request: Request, user_id: int = UserId, admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db
) -> Any:
    """Mengganti foto profil. Isi permintaan = byte gambar (WebP, JPEG, atau PNG, maksimal 150 KB), bukan formulir."""
    content_type = profile_photos.check_headers(
        request.headers.get("content-type") or "", request.headers.get("content-length")
    )
    return await profile_photos.replace_photo(
        conn, get_settings(), admin["id"], user_id, content_type, await request.body()
    )


@router.delete("/users/{user_id}/photo", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user_photo(user_id: int = UserId, admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> None:
    await profile_photos.remove_photo(conn, get_settings(), admin["id"], user_id)


@router.patch("/users/{user_id}")
async def update_user(
    payload: UpdateUserRequest, user_id: int = UserId, admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db
) -> Any:
    """Mengubah nama, email, dan isian profil. Peran tidak berubah. Akun admin lain tidak bisa diubah lewat sini;
    akun sendiri hanya boleh mengubah nama."""
    return await admin_users.update_user(conn, admin["id"], user_id, payload)


@router.post("/users/{user_id}/deactivate", status_code=status.HTTP_204_NO_CONTENT)
async def deactivate_user(user_id: int = UserId, admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> None:
    """Nonaktifkan: akun hilang dari daftar dan tidak bisa masuk; riwayat sesi tetap ada. Admin tidak bisa dinonaktifkan lewat sini."""
    await admin_users.deactivate_user(conn, admin["id"], user_id)


@router.post("/users/{user_id}/reactivate", status_code=status.HTTP_204_NO_CONTENT)
async def reactivate_user(user_id: int = UserId, admin: dict[str, Any] = Admin, conn: asyncpg.Connection = Db) -> None:
    """Mengaktifkan lagi akun nonaktif. Ditolak bila emailnya sudah dipakai akun lain yang aktif."""
    await admin_users.reactivate_user(conn, admin["id"], user_id)
