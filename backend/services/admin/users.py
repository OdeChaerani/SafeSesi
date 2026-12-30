"""Aturan admin atas akun pengguna (BRD 3.3: akun disediakan Admin). Router hanya meneruskan permintaan ke sini."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import asyncpg
from pydantic import ValidationError

from core.config import Settings
from core.errors import FieldError
from core.security import hash_token, new_opaque_token
from repositories.audit import log_admin_action
from repositories.auth import (
    create_user_with_activation,
    get_user_for_admin_reset,
    issue_activation_token,
    issue_reset_token,
)
from repositories.password_reset import close_requests_for_user, dismiss_request
from repositories.profiles import ProfileError, insert_profile, normalize_profile
from repositories.users import (
    find_taken,
    get_user_for_admin_edit,
    deactivate_user as deactivate_user_row,
    reactivate_user as reactivate_user_row,
    update_profile_fields,
    update_user_identity,
)
from schemas.admin import BulkCreateUsers
from schemas.auth import CreateUserRequest, UpdateUserRequest
from services import mail

# Nama indeks unik di database -> (isian, pesan). Selain ini dianggap email ganda.
_DUPLICATES = {
    "uq_students_npm": ("npm", "NPM sudah dipakai oleh akun lain."),
    "uq_lecturers_nip": ("nip", "NIP sudah dipakai oleh akun lain."),
}
_DUPLICATE_EMAIL = ("email", "Email ini sudah dipakai akun lain.")


def _duplicate_error(exc: asyncpg.UniqueViolationError) -> FieldError:
    field, detail = _DUPLICATES.get(getattr(exc, "constraint_name", None), _DUPLICATE_EMAIL)
    return FieldError(detail, 409, field)


def _profile_error(exc: ProfileError) -> FieldError:
    return FieldError(str(exc), 422, exc.field)


def _new_activation(settings: Settings) -> tuple[str, datetime]:
    """Token aktivasi baru dan masa berlakunya (sama untuk akun baru dan kirim ulang)."""
    return new_opaque_token(), datetime.now(timezone.utc) + timedelta(hours=settings.ACTIVATION_TOKEN_HOURS)


def _activation_response(user: dict[str, Any], token: str, expires_at: datetime, settings: Settings) -> dict[str, Any]:
    # Token ada di fragmen (#) agar tidak terkirim ke server atau tercatat di log saat tautan dibuka.
    url = f"{settings.FRONTEND_URL.rstrip('/')}/aktivasi#token={token}"
    return {"user": user, "activation_url": url, "expires_at": expires_at}


async def _mail_activations(items: list[dict[str, Any]], settings: Settings) -> None:
    """Mengirim tautan aktivasi dan mencatat hasilnya di email_sent (None = email tidak diaktifkan)."""
    messages = [mail.activation_mail(settings, i["user"], i["activation_url"]) for i in items]
    for item, sent in zip(items, await mail.deliver(settings, messages)):
        item["email_sent"] = sent


async def _create_one(
    conn: asyncpg.Connection, admin_id: int, payload: CreateUserRequest, settings: Settings
) -> dict[str, Any]:
    """Membuat satu akun belum aktif beserta profil dan tautan aktivasinya dalam satu transaksi."""
    try:
        profile = normalize_profile(payload.role, payload.npm, payload.asal_institusi, payload.nip)
    except ProfileError as exc:
        raise _profile_error(exc) from exc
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
        raise _duplicate_error(exc) from exc
    return _activation_response(user, token, expires_at, settings)


async def create_user(
    conn: asyncpg.Connection, admin_id: int, payload: CreateUserRequest, settings: Settings
) -> dict[str, Any]:
    """Akun belum aktif + profil + tautan aktivasi. Tautan dikirim lewat email bila diaktifkan dan selalu dikembalikan sekali."""
    result = await _create_one(conn, admin_id, payload, settings)
    await _mail_activations([result], settings)
    return result


def _row_validation_error(exc: ValidationError) -> tuple[str, str]:
    """Isian dan pesan Indonesia untuk satu baris unggahan yang gagal divalidasi."""
    first = exc.errors()[0]
    field = str(first["loc"][0]) if first["loc"] else "baris"
    if first["type"] == "value_error":
        return field, str(first["msg"]).removeprefix("Value error, ")
    if first["type"] == "missing":
        return field, "Isian ini belum diisi."
    return field, "Isian ini tidak valid."


async def check_users_bulk(conn: asyncpg.Connection, payload: BulkCreateUsers) -> dict[str, Any]:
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


async def create_users_bulk(
    conn: asyncpg.Connection, admin_id: int, payload: BulkCreateUsers, settings: Settings
) -> dict[str, Any]:
    """Tiap baris berdiri sendiri: baris yang gagal dilaporkan, yang lain tetap dibuat."""
    created: list[dict[str, Any]] = []
    failed: list[dict[str, Any]] = []
    for number, item in enumerate(payload.users, start=1):
        try:
            row = CreateUserRequest.model_validate(item)
            created.append({"row": number, **await _create_one(conn, admin_id, row, settings)})
        except ValidationError as exc:
            field, detail = _row_validation_error(exc)
            failed.append({"row": number, "field": field, "detail": detail})
        except FieldError as exc:
            failed.append({"row": number, "field": exc.field, "detail": exc.message})
    await _mail_activations(created, settings)
    return {"created": created, "failed": failed}


async def resend_activation(conn: asyncpg.Connection, admin_id: int, user_id: int, settings: Settings) -> dict[str, Any]:
    """Tautan aktivasi baru (tampil sekali) untuk akun yang belum aktif; tautan lama batal."""
    target = await get_user_for_admin_reset(conn, user_id)
    if target is None:
        raise FieldError("Akun tidak ditemukan.", 404)
    if target["role"] == "admin":
        raise FieldError("Tautan aktivasi akun admin tidak bisa diterbitkan lewat jalur ini.", 403)
    already_active = "Akun ini sudah aktif. Gunakan reset kata sandi bila pengguna lupa kata sandinya."
    if target["activated_at"] is not None:
        raise FieldError(already_active, 409)
    token, expires_at = _new_activation(settings)
    async with conn.transaction():  # token dan catatan audit tersimpan bersama atau tidak sama sekali
        user = await issue_activation_token(conn, user_id, hash_token(token), expires_at)
        if user is not None:
            await log_admin_action(conn, admin_id, user_id, "resend_activation", None)
    if user is None:  # berubah di antara pemeriksaan dan penerbitan (mis. baru saja diaktifkan)
        raise FieldError(already_active, 409)
    result = _activation_response(user, token, expires_at, settings)
    await _mail_activations([result], settings)
    return result


async def issue_password_reset(
    conn: asyncpg.Connection, admin_id: int, user_id: int, ip: str | None, settings: Settings
) -> dict[str, Any]:
    """Tautan atur ulang kata sandi sekali pakai untuk akun yang sudah aktif.

    Admin tidak pernah melihat atau menetapkan kata sandi; pengguna memilihnya sendiri lewat tautan.
    Tautan reset sebelumnya milik pengguna itu otomatis batal. Akun admin tidak bisa diatur ulang lewat sini
    (agar satu admin tidak bisa mengambil alih admin lain); pemulihannya lewat skrip di server.
    Setiap penerbitan dicatat di admin_audit_log (tanpa token).
    """
    if user_id == admin_id:
        raise FieldError("Akun sendiri tidak bisa diatur ulang lewat jalur ini. Gunakan fitur ganti kata sandi.", 400)
    target = await get_user_for_admin_reset(conn, user_id)
    if target is None:
        raise FieldError("Akun tidak ditemukan.", 404)
    if target["role"] == "admin":
        raise FieldError("Akun admin tidak bisa diatur ulang lewat jalur ini. Gunakan skrip pemulihan di server.", 403)
    if target["activated_at"] is None:
        raise FieldError("Akun ini belum diaktifkan. Buat ulang akun untuk mendapat tautan aktivasi.", 409)
    token = new_opaque_token()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.RESET_TOKEN_MINUTES)
    async with conn.transaction():  # token dan catatan audit tersimpan bersama atau tidak sama sekali
        user = await issue_reset_token(conn, user_id, hash_token(token), expires_at)
        if user is not None:
            await log_admin_action(conn, admin_id, user_id, "issue_reset_token", ip)
            await close_requests_for_user(conn, user_id, admin_id, "link_issued")
    if user is None:  # berubah di antara pemeriksaan dan penerbitan (mis. baru dihapus)
        raise FieldError("Akun tidak ditemukan.", 404)
    url = mail.reset_link(settings, token)
    [sent] = await mail.deliver(settings, [mail.reset_mail(settings, user, url)])
    return {"user": user, "reset_url": url, "expires_at": expires_at, "email_sent": sent}


async def dismiss_reset_request(conn: asyncpg.Connection, admin_id: int, request_id: int) -> None:
    """Menolak permintaan tanpa menerbitkan tautan (mis. salah ketik atau sudah teratasi)."""
    async with conn.transaction():
        user_id = await dismiss_request(conn, request_id, admin_id)
        if user_id is not None:
            await log_admin_action(conn, admin_id, user_id, "dismiss_reset_request", None)
    if user_id is None:
        raise FieldError("Permintaan tidak ditemukan atau sudah ditangani.", 404)


async def update_user(
    conn: asyncpg.Connection, admin_id: int, user_id: int, payload: UpdateUserRequest
) -> dict[str, Any]:
    """Mengubah nama, email, dan isian profil. Peran tidak berubah. Akun admin lain tidak bisa diubah lewat sini;
    akun sendiri hanya boleh mengubah nama."""
    sent = payload.model_fields_set
    try:
        async with conn.transaction():
            target = await get_user_for_admin_edit(conn, user_id)
            if target is None:
                raise FieldError("Akun tidak ditemukan.", 404)
            role = target["role"]
            if role == "admin":
                if user_id != admin_id:
                    raise FieldError("Akun admin lain tidak bisa diubah lewat jalur ini.", 403)
                extra = sent - {"name"}
                if extra:
                    raise FieldError("Akun admin hanya bisa mengubah nama.", 422, sorted(extra)[0])
            name = (payload.name or "").strip() if "name" in sent else target["name"]
            if not name:
                raise FieldError("Nama tidak boleh kosong.", 422, "name")
            email = payload.email if "email" in sent and payload.email else target["email"]
            try:
                profile = normalize_profile(
                    role,
                    payload.npm if "npm" in sent else (target["npm"] if role == "student" else None),
                    payload.asal_institusi if "asal_institusi" in sent else (target["asal_institusi"] if role == "student" else None),
                    payload.nip if "nip" in sent else (target["nip"] if role == "lecturer" else None),
                )
            except ProfileError as exc:
                raise _profile_error(exc) from exc
            await update_user_identity(conn, user_id, name, email)
            if profile is not None:
                await update_profile_fields(
                    conn, user_id, role, getattr(profile, "npm", None), getattr(profile, "asal_institusi", None), getattr(profile, "nip", None)
                )
            await log_admin_action(conn, admin_id, user_id, "update_user", None)
    except asyncpg.UniqueViolationError as exc:
        raise _duplicate_error(exc) from exc
    return {
        "id": user_id, "name": name, "email": email, "role": role,
        "npm": getattr(profile, "npm", None), "asal_institusi": getattr(profile, "asal_institusi", None), "nip": getattr(profile, "nip", None),
    }


async def deactivate_user(conn: asyncpg.Connection, admin_id: int, user_id: int) -> None:
    """Nonaktifkan: akun hilang dari daftar dan tidak bisa masuk; riwayat sesi tetap ada. Admin tidak bisa dinonaktifkan lewat sini."""
    if user_id == admin_id:
        raise FieldError("Akun sendiri tidak bisa dinonaktifkan.", 400)
    target = await get_user_for_admin_reset(conn, user_id)
    if target is None:
        raise FieldError("Akun tidak ditemukan.", 404)
    if target["role"] == "admin":
        raise FieldError("Akun admin tidak bisa dinonaktifkan lewat jalur ini.", 403)
    try:
        async with conn.transaction():
            await deactivate_user_row(conn, user_id)
            await log_admin_action(conn, admin_id, user_id, "deactivate_user", None)
    except LookupError as exc:  # dinonaktifkan di antara pemeriksaan dan penonaktifan
        raise FieldError("Akun tidak ditemukan.", 404) from exc


async def reactivate_user(conn: asyncpg.Connection, admin_id: int, user_id: int) -> None:
    """Mengaktifkan lagi akun nonaktif. Ditolak bila emailnya sudah dipakai akun lain yang aktif."""
    try:
        async with conn.transaction():
            if not await reactivate_user_row(conn, user_id):
                raise FieldError("Akun nonaktif tidak ditemukan.", 404)
            await log_admin_action(conn, admin_id, user_id, "reactivate_user", None)
    except asyncpg.UniqueViolationError as exc:
        raise FieldError("Email akun ini sudah dipakai akun lain. Ubah email akun itu dulu, lalu aktifkan kembali.", 409) from exc
