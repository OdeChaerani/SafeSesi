"""Login, refresh (rotasi), logout, ganti kata sandi, dan data akun sendiri.

Refresh token disimpan sebagai hash di tabel refresh_tokens. Setiap refresh memutar token dalam family
yang sama; token yang sudah diganti lalu dipakai lagi dianggap dicuri sehingga seluruh family dicabut.
Cookie-nya urusan router; service ini hanya mengembalikan token mentah.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import asyncpg

from core.config import Settings
from core.errors import FieldError
from core.rate_limit import enforce, get_store
from core.security import (
    create_access_token,
    hash_password,
    hash_token,
    new_opaque_token,
    password_problem,
    verify_password,
)
from repositories.auth import (
    get_password_hash_for_update,
    get_refresh_token_for_update,
    get_user_for_login,
    insert_refresh_token,
    mark_refresh_token_replaced,
    revoke_all_refresh_families,
    revoke_refresh_family,
    set_password_hash,
)
from repositories.classes import list_user_classes
from repositories.profiles import get_profile
from schemas.auth import ChangePasswordRequest, LoginRequest
from schemas.profile import AdminMe, LecturerMe, StudentMe

LOGIN_FAILED = "Email atau kata sandi salah."
REFRESH_FAILED = "Sesi masuk sudah berakhir. Silakan masuk lagi."
_CURRENT_PASSWORD_WRONG = "Kata sandi saat ini salah."


def _now() -> datetime:
    return datetime.now(timezone.utc)


def token_response(user: dict[str, Any], settings: Settings) -> dict[str, Any]:
    return {
        "access_token": create_access_token(user, settings),
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_MINUTES * 60,
        "user": {k: user[k] for k in ("id", "name", "email", "role")},
    }


async def login(conn: asyncpg.Connection, settings: Settings, ip: str, payload: LoginRequest) -> tuple[dict[str, Any], str]:
    """Mengembalikan (respons token, refresh token mentah untuk cookie)."""
    # Dua lapis: semua percobaan per IP (longgar), dan percobaan per IP + email. Kunci memuat IP
    # sehingga orang lain tidak bisa mengunci akun korban. Percobaan dicatat SEBELUM verifikasi
    # (tahan terhadap permintaan paralel) dan dihapus saat login berhasil, jadi yang tersisa hanya yang gagal.
    pair_key = None
    if settings.RATE_LIMIT_ENABLED:
        store = get_store(settings)
        enforce(store, f"login:ip:{ip}", "login_ip")
        pair_key = f"login:ip-email:{ip}|{payload.email.strip().lower()}"
        enforce(store, pair_key, "login_pair")
    user = await get_user_for_login(conn, payload.email)
    # Verifikasi tetap dijalankan walau email tidak ada / akun belum aktif (waktu respons sama),
    # dan pesannya selalu sama agar keberadaan akun tidak bisa ditebak.
    ok = verify_password(payload.password, user.get("password_hash") if user else None)
    if not user or not ok or not user.get("activated_at"):
        raise FieldError(LOGIN_FAILED, 401)
    if pair_key:
        get_store(settings).clear(pair_key)

    refresh = new_opaque_token()
    async with conn.transaction():
        await insert_refresh_token(conn, user["id"], hash_token(refresh), _now() + timedelta(days=settings.REFRESH_TOKEN_DAYS))
    return token_response(user, settings), refresh


async def rotate_refresh(
    conn: asyncpg.Connection, settings: Settings, ip: str, refresh_cookie: str | None
) -> tuple[dict[str, Any], str] | None:
    """Memutar refresh token. None = token tidak berlaku (router menghapus cookie-nya dan menjawab 401)."""
    if settings.RATE_LIMIT_ENABLED:
        enforce(get_store(settings), f"refresh:ip:{ip}", "refresh")
    if not refresh_cookie:
        raise FieldError(REFRESH_FAILED, 401)

    new_refresh = new_opaque_token()
    user: dict[str, Any] | None = None
    # Keputusan diambil di dalam transaksi; kegagalan dilaporkan SETELAH commit agar pencabutan family
    # (saat token lama dipakai ulang) tetap tersimpan, tidak ikut di-rollback.
    async with conn.transaction():
        row = await get_refresh_token_for_update(conn, hash_token(refresh_cookie))
        if row is None or row["expires_at"] <= _now():
            pass
        elif (
            row["revoked_at"] is not None
            or row.get("replaced_by") is not None
            or row.get("deleted_at") is not None
            or not row.get("activated_at")
        ):
            # Token yang sudah diganti dipakai lagi (indikasi dicuri) atau akun tidak aktif: cabut semua.
            await revoke_refresh_family(conn, row["family_id"])
        else:
            new_id = await insert_refresh_token(
                conn,
                row["user_id"],
                hash_token(new_refresh),
                _now() + timedelta(days=settings.REFRESH_TOKEN_DAYS),
                family_id=row["family_id"],
            )
            await mark_refresh_token_replaced(conn, row["id"], new_id)
            user = {"id": row["user_id"], "name": row["name"], "email": row["email"], "role": row["role"]}

    if user is None:
        return None
    return token_response(user, settings), new_refresh


async def logout(conn: asyncpg.Connection, refresh_cookie: str | None) -> None:
    """Mencabut family refresh token perangkat ini (access token habis sendiri dalam beberapa menit)."""
    if refresh_cookie:
        async with conn.transaction():
            row = await get_refresh_token_for_update(conn, hash_token(refresh_cookie))
            if row is not None:
                await revoke_refresh_family(conn, row["family_id"])


async def change_password(
    conn: asyncpg.Connection, settings: Settings, ip: str, user: dict[str, Any], payload: ChangePasswordRequest
) -> tuple[dict[str, Any], str]:
    """Ganti kata sandi pengguna yang sedang masuk.

    Semua sesi di semua perangkat dicabut, lalu perangkat ini langsung diberi sesi baru agar tidak
    terlempar ke login. Kegagalan memakai status 400 (bukan 401) karena frontend menganggap 401
    sebagai access token kedaluwarsa dan mencoba refresh.
    """
    # Pemeriksaan yang tidak menyentuh kata sandi lama dilakukan dulu, agar salah ketik tidak menghabiskan jatah percobaan.
    problem = password_problem(payload.new_password)
    if problem:
        raise FieldError(problem, 422)
    if payload.new_password == payload.current_password:
        raise FieldError("Kata sandi baru tidak boleh sama dengan kata sandi saat ini.", 422)
    pair_key = None
    if settings.RATE_LIMIT_ENABLED:
        pair_key = f"change-password:{user['id']}|{ip}"
        enforce(get_store(settings), pair_key, "change_password")  # dicatat dulu, dihapus saat berhasil

    refresh = new_opaque_token()
    async with conn.transaction():
        current_hash = await get_password_hash_for_update(conn, user["id"])
        if not verify_password(payload.current_password, current_hash):
            raise FieldError(_CURRENT_PASSWORD_WRONG, 400)
        await set_password_hash(conn, user["id"], hash_password(payload.new_password))
        await revoke_all_refresh_families(conn, user["id"])
        await insert_refresh_token(conn, user["id"], hash_token(refresh), _now() + timedelta(days=settings.REFRESH_TOKEN_DAYS))
    if pair_key:
        get_store(settings).clear(pair_key)
    return token_response(user, settings), refresh


async def current_account(conn: asyncpg.Connection, user: dict[str, Any]) -> StudentMe | LecturerMe | AdminMe:
    """Data akun pengguna yang sedang masuk, dibaca dari database (get_current_user), bukan dari token.

    Tidak menerima parameter id: hanya data milik sendiri. Baris profil yang belum ada menjadi nilai kosong.
    """
    # status selalu "active": akun yang belum aktif atau dihapus sudah ditolak get_current_user.
    base = {k: user[k] for k in ("id", "name", "email", "role", "created_at", "activated_at")} | {"status": "active", "photo_v": user.get("photo_v")}
    if user["role"] == "admin":
        return AdminMe(**base)
    profile = await get_profile(conn, user["id"], user["role"])
    classes = await list_user_classes(conn, user["id"])
    if user["role"] == "student":
        return StudentMe(
            **base,
            npm=getattr(profile, "npm", None),
            asal_institusi=getattr(profile, "asal_institusi", None),
            classes=classes,
        )
    return LecturerMe(**base, nip=getattr(profile, "nip", None), classes=classes)
