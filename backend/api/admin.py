"""Pengelolaan akun oleh admin (BRD 3.3: akun disediakan Admin)."""
from __future__ import annotations

import logging
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from api.deps import get_db, require_role
from core.config import Settings, get_settings
from core.rate_limit import client_ip
from core.security import hash_token, new_opaque_token
from repositories.audit import log_admin_action
from repositories.auth import (
    create_user_with_activation,
    get_user_for_admin_reset,
    issue_activation_token,
    issue_reset_token,
)
from repositories.password_reset import close_requests_for_user, dismiss_request, list_open_requests
from repositories.profiles import ProfileError, insert_profile, normalize_profile
from repositories.users import (
    get_user_for_admin_edit,
    list_users,
    restore_user,
    soft_delete_user,
    swap_photo,
    find_taken,
    update_profile_fields,
    update_user_identity,
)
from services import mail, storage
from schemas.admin import AccountStatusFilter, AdminUserList, BulkCreateUsers
from schemas.auth import CreateUserRequest, Role, UpdateUserRequest

router = APIRouter(prefix="/admin", tags=["admin"])
logger = logging.getLogger("safesesi.admin")

# Nama indeks unik di database -> (isian, pesan). Selain ini dianggap email ganda.
_DUPLICATES = {
    "uq_students_npm": ("npm", "NPM sudah dipakai oleh akun lain."),
    "uq_lecturers_nip": ("nip", "NIP sudah dipakai oleh akun lain."),
}
_DUPLICATE_EMAIL = ("email", "Email ini sudah dipakai akun lain.")


def _field_error(status_code: int, field: str, detail: str) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"detail": detail, "field": field})


def _new_activation(settings: Settings) -> tuple[str, datetime]:
    """Token aktivasi baru dan masa berlakunya (sama untuk akun baru dan kirim ulang)."""
    return new_opaque_token(), datetime.now(timezone.utc) + timedelta(hours=settings.ACTIVATION_TOKEN_HOURS)


def _activation_response(user: dict[str, Any], token: str, expires_at: datetime, settings: Settings) -> dict[str, Any]:
    # Token ada di fragmen (#) agar tidak terkirim ke server atau tercatat di log saat tautan dibuka.
    url = f"{settings.FRONTEND_URL.rstrip('/')}/aktivasi#token={token}"
    return {"user": user, "activation_url": url, "expires_at": expires_at}


@router.get("/users", response_model=AdminUserList)
async def get_users(
    page: int = Query(1, ge=1, le=100_000),
    page_size: int = Query(20, ge=1, le=100),
    q: str | None = Query(None, max_length=100),
    role: Role | None = None,
    account_status: AccountStatusFilter | None = Query(None, alias="status"),
    class_id: int | None = Query(None, ge=1, le=2**63 - 1),
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Daftar akun yang belum dihapus: pencarian nama/email/NPM/NIP, saringan role, status, dan kelas."""
    items, total = await list_users(
        conn,
        q=q,
        role=role,
        status=account_status,
        class_id=class_id,
        limit=page_size,
        offset=(page - 1) * page_size,
    )
    return {"items": items, "total": total, "page": page, "page_size": page_size}


class _RowError(Exception):
    """Satu akun gagal dibuat; membawa kode status, isian yang bermasalah, dan pesannya."""

    def __init__(self, status_code: int, field: str, detail: str):
        super().__init__(detail)
        self.status_code, self.field, self.detail = status_code, field, detail


async def _create_one(
    conn: asyncpg.Connection, admin_id: int, payload: CreateUserRequest, settings: Settings
) -> dict[str, Any]:
    """Membuat satu akun belum aktif beserta profil dan tautan aktivasinya dalam satu transaksi."""
    try:
        profile = normalize_profile(payload.role, payload.npm, payload.asal_institusi, payload.nip)
    except ProfileError as exc:
        raise _RowError(status.HTTP_422_UNPROCESSABLE_CONTENT, exc.field, str(exc)) from exc
    token, expires_at = _new_activation(settings)
    try:
        async with conn.transaction():  # profil gagal = pengguna dan token ikut dibatalkan
            user = await create_user_with_activation(
                conn, payload.name, payload.email, payload.role, hash_token(token), expires_at
            )
            if profile is not None:
                await insert_profile(conn, user["id"], profile)
            await log_admin_action(conn, admin_id, user["id"], "create_user", None)
    except asyncpg.UniqueViolationError as exc:
        field, detail = _DUPLICATES.get(getattr(exc, "constraint_name", None), _DUPLICATE_EMAIL)
        raise _RowError(status.HTTP_409_CONFLICT, field, detail) from exc
    return _activation_response(user, token, expires_at, settings)


async def _mail_activations(items: list[dict[str, Any]], settings: Settings) -> None:
    """Mengirim tautan aktivasi dan mencatat hasilnya di email_sent (None = email tidak diaktifkan)."""
    messages = [mail.activation_mail(settings, i["user"], i["activation_url"]) for i in items]
    for item, sent in zip(items, await mail.deliver(settings, messages)):
        item["email_sent"] = sent


@router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: CreateUserRequest,
    admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Membuat akun belum aktif, baris profilnya, dan tautan aktivasi dalam satu transaksi.

    Tautan dikirim ke email pengguna bila email diaktifkan, dan selalu ditampilkan sekali di respons ini
    (yang tersimpan hanya hash token) sebagai cadangan.
    """
    settings = get_settings()
    try:
        result = await _create_one(conn, admin["id"], payload, settings)
    except _RowError as exc:
        return _field_error(exc.status_code, exc.field, exc.detail)
    await _mail_activations([result], settings)
    return result


_BULK_LIMIT = 200


def _row_validation_error(exc: ValidationError) -> tuple[str, str]:
    """Isian dan pesan Indonesia untuk satu baris unggahan yang gagal divalidasi."""
    first = exc.errors()[0]
    field = str(first["loc"][0]) if first["loc"] else "baris"
    if first["type"] == "value_error":
        return field, str(first["msg"]).removeprefix("Value error, ")
    if first["type"] == "missing":
        return field, "Isian ini belum diisi."
    return field, "Isian ini tidak valid."


@router.post("/users/bulk/check")
async def check_users_bulk(
    payload: BulkCreateUsers,
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Baris yang email, NPM, atau NIP-nya sudah dipakai, untuk pratinjau sebelum akun dibuat. Tidak menulis apa pun."""
    values: list[tuple[int, str, str]] = []  # (nomor baris, isian, nilai seperti yang akan disimpan)
    for number, item in enumerate(payload.users, start=1):
        try:
            row = CreateUserRequest.model_validate(item)
        except ValidationError:
            continue  # baris tidak valid sudah ditandai pratinjau dan tetap ditolak saat dibuat
        values.append((number, "email", row.email))  # diperiksa walau profilnya belum lengkap
        try:
            profile = normalize_profile(row.role, row.npm, row.asal_institusi, row.nip)
        except ProfileError:
            continue
        for field in ("npm", "nip"):
            value = getattr(profile, field, None)
            if value:
                values.append((number, field, value))
    taken = await find_taken(conn, *([v for _, f, v in values if f == field] for field in ("email", "npm", "nip")))
    messages = {field: detail for field, detail in (_DUPLICATE_EMAIL, *_DUPLICATES.values())}
    return {
        "taken": [
            {"row": number, "field": field, "detail": messages[field]}
            for number, field, value in values
            if (field, value.lower()) in taken
        ]
    }


@router.post("/users/bulk")
async def create_users_bulk(
    payload: BulkCreateUsers,
    admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Membuat banyak akun sekaligus. Tiap baris berdiri sendiri: baris yang gagal dilaporkan, yang lain tetap dibuat.

    Tautan aktivasi tiap akun hanya ada di respons ini, sama seperti pembuatan satu akun.
    """
    settings = get_settings()
    created: list[dict[str, Any]] = []
    failed: list[dict[str, Any]] = []
    for number, item in enumerate(payload.users, start=1):
        try:
            row = CreateUserRequest.model_validate(item)
            created.append({"row": number, **await _create_one(conn, admin["id"], row, settings)})
        except ValidationError as exc:
            field, detail = _row_validation_error(exc)
            failed.append({"row": number, "field": field, "detail": detail})
        except _RowError as exc:
            failed.append({"row": number, "field": exc.field, "detail": exc.detail})
    await _mail_activations(created, settings)
    return {"created": created, "failed": failed}


@router.post("/users/{user_id}/resend-activation")
async def resend_activation(
    user_id: int,
    admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> dict[str, Any]:
    """Menerbitkan tautan aktivasi baru (tampil sekali) untuk akun yang belum aktif; tautan lama batal."""
    target = await get_user_for_admin_reset(conn, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Akun tidak ditemukan.")
    if target["role"] == "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tautan aktivasi akun admin tidak bisa diterbitkan lewat jalur ini.",
        )
    already_active = HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="Akun ini sudah aktif. Gunakan reset kata sandi bila pengguna lupa kata sandinya.",
    )
    if target["activated_at"] is not None:
        raise already_active
    settings = get_settings()
    token, expires_at = _new_activation(settings)
    async with conn.transaction():  # token dan catatan audit tersimpan bersama atau tidak sama sekali
        user = await issue_activation_token(conn, user_id, hash_token(token), expires_at)
        if user is not None:
            await log_admin_action(conn, admin["id"], user_id, "resend_activation", None)
    if user is None:  # berubah di antara pemeriksaan dan penerbitan (mis. baru saja diaktifkan)
        raise already_active
    result = _activation_response(user, token, expires_at, settings)
    await _mail_activations([result], settings)
    return result


@router.post("/users/{user_id}/reset-password")
async def reset_user_password(
    user_id: int,
    request: Request,
    admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> dict[str, Any]:
    """Menerbitkan tautan atur ulang kata sandi sekali pakai untuk akun yang sudah aktif.

    Admin tidak pernah melihat atau menetapkan kata sandi; pengguna memilihnya sendiri lewat tautan.
    Tautan hanya tampil sekali di respons ini. Tautan reset sebelumnya milik pengguna itu otomatis batal.
    Akun admin tidak bisa diatur ulang lewat sini (agar satu admin tidak bisa mengambil alih admin lain);
    pemulihannya lewat skrip di server. Setiap penerbitan dicatat di admin_audit_log (tanpa token).
    """
    if user_id == admin["id"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Akun sendiri tidak bisa diatur ulang lewat jalur ini. Gunakan fitur ganti kata sandi.",
        )
    target = await get_user_for_admin_reset(conn, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Akun tidak ditemukan.")
    if target["role"] == "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Akun admin tidak bisa diatur ulang lewat jalur ini. Gunakan skrip pemulihan di server.",
        )
    if target["activated_at"] is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Akun ini belum diaktifkan. Buat ulang akun untuk mendapat tautan aktivasi.",
        )
    settings = get_settings()
    token = new_opaque_token()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.RESET_TOKEN_MINUTES)
    async with conn.transaction():  # token dan catatan audit tersimpan bersama atau tidak sama sekali
        user = await issue_reset_token(conn, user_id, hash_token(token), expires_at)
        if user is not None:
            await log_admin_action(conn, admin["id"], user_id, "issue_reset_token", client_ip(request, settings))
            await close_requests_for_user(conn, user_id, admin["id"], "link_issued")
    if user is None:  # berubah di antara pemeriksaan dan penerbitan (mis. baru dihapus)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Akun tidak ditemukan.")
    url = mail.reset_link(settings, token)
    [sent] = await mail.deliver(settings, [mail.reset_mail(settings, user, url)])
    return {"user": user, "reset_url": url, "expires_at": expires_at, "email_sent": sent}


@router.get("/reset-requests")
async def get_reset_requests(
    _admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Permintaan atur ulang kata sandi yang belum ditangani, terlama dulu (dasar angka penanda di menu Pengguna)."""
    items = await list_open_requests(conn)
    return {"items": items, "total": len(items)}


@router.post("/reset-requests/{request_id}/dismiss", status_code=status.HTTP_204_NO_CONTENT)
async def dismiss_reset_request(
    request_id: int = Path(ge=1, le=2**63 - 1),
    admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> None:
    """Menolak permintaan tanpa menerbitkan tautan (mis. salah ketik atau sudah teratasi)."""
    async with conn.transaction():
        user_id = await dismiss_request(conn, request_id, admin["id"])
        if user_id is not None:
            await log_admin_action(conn, admin["id"], user_id, "dismiss_reset_request", None)
    if user_id is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Permintaan tidak ditemukan atau sudah ditangani.")


_PHOTO_MAX_BYTES = 150 * 1024  # sama dengan batas bucket
_PHOTO_TYPES = {"image/webp": "webp", "image/jpeg": "jpg", "image/png": "png"}


def _photo_matches(content_type: str, data: bytes) -> bool:
    """Tanda awal berkas harus cocok dengan tipe yang diklaim."""
    if content_type == "image/webp":
        return data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if content_type == "image/jpeg":
        return data[:3] == b"\xff\xd8\xff"
    return data[:8] == b"\x89PNG\r\n\x1a\n"


async def _drop_object(path: str | None) -> None:
    """Menghapus objek foto dari Storage. Gagal tidak membatalkan apa pun; objek yatim hanya dicatat di log."""
    if not path:
        return
    try:
        await storage.remove(get_settings(), path)
    except storage.StorageError:
        logger.warning("Objek foto tidak terhapus dari Storage: %s", path)


def _photo_path(user: dict[str, Any], extension: str) -> str:
    """Contoh: mahasiswa/220100100001_20261213-044407_3f9a1c.webp. Label untuk dibaca orang; acuannya kolom photo_path.

    Tanpa NPM/NIP dipakai id akun. Akhiran acak mencegah unggahan beruntun menimpa (lalu terhapus sebagai foto lama).
    """
    folder = {"student": "mahasiswa", "lecturer": "dosen"}.get(user["role"], "admin")
    number = re.sub(r"[^A-Za-z0-9]", "", user.get("npm") or user.get("nip") or "") or f"id-{user['id']}"
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    return f"{folder}/{number}_{stamp}_{uuid.uuid4().hex[:6]}.{extension}"


@router.put("/users/{user_id}/photo")
async def put_user_photo(
    request: Request,
    user_id: int = Path(ge=1, le=2**63 - 1),
    admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Mengganti foto profil. Isi permintaan = byte gambar (WebP, JPEG, atau PNG, maksimal 150 KB), bukan formulir."""
    content_type = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
    if content_type not in _PHOTO_TYPES:
        raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Foto harus berformat WebP, JPEG, atau PNG.")
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > _PHOTO_MAX_BYTES:
        raise HTTPException(status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail="Foto terlalu besar. Maksimal 150 KB.")
    data = await request.body()
    if len(data) > _PHOTO_MAX_BYTES:
        raise HTTPException(status_code=status.HTTP_413_CONTENT_TOO_LARGE, detail="Foto terlalu besar. Maksimal 150 KB.")
    if not data or not _photo_matches(content_type, data):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Isi berkas bukan gambar yang valid.")
    target = await get_user_for_admin_edit(conn, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Akun tidak ditemukan.")

    settings = get_settings()
    path = _photo_path(target, _PHOTO_TYPES[content_type])
    try:
        await storage.upload(settings, path, data, content_type)
    except storage.StorageError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    try:
        async with conn.transaction():
            found, old_path, version = await swap_photo(conn, user_id, path)
            if found:
                await log_admin_action(conn, admin["id"], user_id, "update_user", None)
    except Exception:
        await _drop_object(path)  # database gagal: objek baru tidak boleh tertinggal
        raise
    if not found:  # akun dihapus di antara pemeriksaan dan penyimpanan
        await _drop_object(path)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Akun tidak ditemukan.")
    await _drop_object(old_path)
    return {"photo_v": version}


@router.delete("/users/{user_id}/photo", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user_photo(
    user_id: int = Path(ge=1, le=2**63 - 1),
    admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> None:
    async with conn.transaction():
        found, old_path, _ = await swap_photo(conn, user_id, None)
        if found and old_path:
            await log_admin_action(conn, admin["id"], user_id, "update_user", None)
    if not found:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Akun tidak ditemukan.")
    await _drop_object(old_path)


@router.patch("/users/{user_id}")
async def update_user(
    payload: UpdateUserRequest,
    user_id: int = Path(ge=1, le=2**63 - 1),
    admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> Any:
    """Mengubah nama, email, dan isian profil. Peran tidak berubah. Akun admin lain tidak bisa diubah lewat sini;
    akun sendiri hanya boleh mengubah nama."""
    sent = payload.model_fields_set
    try:
        async with conn.transaction():
            target = await get_user_for_admin_edit(conn, user_id)
            if target is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Akun tidak ditemukan.")
            role = target["role"]
            if role == "admin":
                if user_id != admin["id"]:
                    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Akun admin lain tidak bisa diubah lewat jalur ini.")
                extra = sent - {"name"}
                if extra:
                    raise _RowError(status.HTTP_422_UNPROCESSABLE_CONTENT, sorted(extra)[0], "Akun admin hanya bisa mengubah nama.")
            name = (payload.name or "").strip() if "name" in sent else target["name"]
            if not name:
                raise _RowError(status.HTTP_422_UNPROCESSABLE_CONTENT, "name", "Nama tidak boleh kosong.")
            email = payload.email if "email" in sent and payload.email else target["email"]
            try:
                profile = normalize_profile(
                    role,
                    payload.npm if "npm" in sent else (target["npm"] if role == "student" else None),
                    payload.asal_institusi if "asal_institusi" in sent else (target["asal_institusi"] if role == "student" else None),
                    payload.nip if "nip" in sent else (target["nip"] if role == "lecturer" else None),
                )
            except ProfileError as exc:
                raise _RowError(status.HTTP_422_UNPROCESSABLE_CONTENT, exc.field, str(exc)) from exc
            await update_user_identity(conn, user_id, name, email)
            if profile is not None:
                await update_profile_fields(
                    conn, user_id, role, getattr(profile, "npm", None), getattr(profile, "asal_institusi", None), getattr(profile, "nip", None)
                )
            await log_admin_action(conn, admin["id"], user_id, "update_user", None)
    except asyncpg.UniqueViolationError as exc:
        field, detail = _DUPLICATES.get(getattr(exc, "constraint_name", None), _DUPLICATE_EMAIL)
        return _field_error(status.HTTP_409_CONFLICT, field, detail)
    except _RowError as exc:
        return _field_error(exc.status_code, exc.field, exc.detail)
    return {
        "id": user_id, "name": name, "email": email, "role": role,
        "npm": getattr(profile, "npm", None), "asal_institusi": getattr(profile, "asal_institusi", None), "nip": getattr(profile, "nip", None),
    }


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: int = Path(ge=1, le=2**63 - 1),
    admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> None:
    """Hapus lunak: akun hilang dari daftar dan tidak bisa masuk; riwayat sesi tetap ada. Admin tidak bisa dihapus lewat sini."""
    if user_id == admin["id"]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Akun sendiri tidak bisa dihapus.")
    target = await get_user_for_admin_reset(conn, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Akun tidak ditemukan.")
    if target["role"] == "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Akun admin tidak bisa dihapus lewat jalur ini.")
    try:
        async with conn.transaction():
            await soft_delete_user(conn, user_id)
            await log_admin_action(conn, admin["id"], user_id, "delete_user", None)
    except LookupError as exc:  # dihapus di antara pemeriksaan dan penghapusan
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Akun tidak ditemukan.") from exc


@router.post("/users/{user_id}/restore", status_code=status.HTTP_204_NO_CONTENT)
async def restore_deleted_user(
    user_id: int = Path(ge=1, le=2**63 - 1),
    admin: dict[str, Any] = Depends(require_role("admin")),
    conn: asyncpg.Connection = Depends(get_db),
) -> None:
    """Memulihkan akun yang dihapus. Ditolak bila emailnya sudah dipakai akun lain yang aktif."""
    try:
        async with conn.transaction():
            if not await restore_user(conn, user_id):
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Akun terhapus tidak ditemukan.")
            await log_admin_action(conn, admin["id"], user_id, "restore_user", None)
    except asyncpg.UniqueViolationError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email akun ini sudah dipakai akun lain. Ubah email akun itu dulu, lalu pulihkan.",
        ) from exc
