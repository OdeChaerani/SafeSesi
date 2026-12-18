"""Aktivasi akun baru dan atur ulang kata sandi lewat tautan sekali pakai (BRD 3.3 no. 1)."""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any

import asyncpg

from core.config import Settings
from core.errors import FieldError
from core.rate_limit import enforce, get_store
from core.security import hash_password, hash_token, new_opaque_token, password_problem
from repositories.auth import activate_user, get_user_by_activation_hash, issue_reset_token, revoke_all_refresh_families
from repositories.password_reset import find_requestable_user, open_request
from schemas.auth import ActivateRequest
from services import mail

# Jawaban yang sama untuk email terdaftar maupun tidak, agar keberadaan akun tidak bisa ditebak.
_FORGOT_ACCEPTED = "Permintaan diterima. Bila email terdaftar, tautan atur ulang kata sandi dikirim ke email tersebut."
# Waktu jawab minimum saat email aktif, agar lamanya pengiriman tidak membedakan email terdaftar.
_FORGOT_MIN_S = 4.0


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def _send_reset_link(conn: asyncpg.Connection, settings: Settings, user_id: int) -> None:
    """Menerbitkan tautan reset dan mengirimnya. Bila gagal terkirim, permintaan masuk ke daftar admin."""
    token = new_opaque_token()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.RESET_TOKEN_MINUTES)
    user = await issue_reset_token(conn, user_id, hash_token(token), expires_at)
    if user is None:
        return
    message = mail.reset_mail(settings, user, mail.reset_link(settings, token))
    if (await mail.deliver(settings, [message])) != [True]:
        await open_request(conn, user_id)


async def request_password_reset(conn: asyncpg.Connection, settings: Settings, ip: str, email: str) -> dict[str, str]:
    """Mengirim tautan atur ulang kata sandi ke email akun. Tanpa email, permintaan diteruskan ke admin."""
    if settings.RATE_LIMIT_ENABLED:
        store = get_store(settings)
        enforce(store, f"forgot:ip:{ip}", "forgot_password")
        # Dihitung sebelum akun dicari, jadi 429 tidak membocorkan apakah email terdaftar.
        enforce(store, f"forgot:email:{email.strip().lower()}", "forgot_password_email")
    user = await find_requestable_user(conn, email)
    if not mail.enabled(settings):
        if user:
            await open_request(conn, user["id"])
        return {"detail": _FORGOT_ACCEPTED}
    # Dikirim sebelum menjawab: di hosting serverless, kerja setelah respons tidak dijamin jalan.
    floor = asyncio.create_task(asyncio.sleep(_FORGOT_MIN_S))
    if user:
        await _send_reset_link(conn, settings, user["id"])
    await floor
    return {"detail": _FORGOT_ACCEPTED}


async def activate_account(conn: asyncpg.Connection, settings: Settings, ip: str, payload: ActivateRequest) -> dict[str, str]:
    """Aktivasi akun baru ATAU atur ulang kata sandi lewat tautan dari admin (token sekali pakai, ada masa berlaku).

    Satu jalur untuk keduanya: pencarian token, kunci baris, kedaluwarsa, aturan password, dan pembatasan
    percobaan identik; yang berbeda hanya tujuan token (activation_token_purpose) dan pencabutan sesi lama.
    """
    if settings.RATE_LIMIT_ENABLED:
        enforce(get_store(settings), f"activate:ip:{ip}", "activate")
    problem = password_problem(payload.password)
    if problem:
        raise FieldError(problem, 422)

    async with conn.transaction():
        user = await get_user_by_activation_hash(conn, hash_token(payload.token))
        expires = user.get("activation_token_expires_at") if user else None
        is_reset = bool(user) and user["activation_token_purpose"] == "reset"
        # Token reset hanya untuk akun yang sudah aktif, token aktivasi hanya untuk yang belum: tidak boleh saling dipakai.
        if user is not None and is_reset != (user["activated_at"] is not None):
            user = None
        if user is None:
            # Token tidak dikenal, sudah dipakai (hash dihapus saat berhasil), atau tujuannya tidak cocok dengan akun.
            raise FieldError("Tautan aktivasi tidak valid atau sudah dipakai. Minta tautan baru kepada admin.", 400)
        if expires is None or expires <= _now():
            raise FieldError("Tautan aktivasi sudah kedaluwarsa. Minta tautan baru kepada admin.", 400)
        await activate_user(conn, user["id"], hash_password(payload.password))
        if is_reset:
            await revoke_all_refresh_families(conn, user["id"])
    if is_reset:
        return {"message": "Kata sandi berhasil diatur ulang. Silakan masuk dengan kata sandi baru."}
    return {"message": "Akun berhasil diaktifkan. Silakan masuk dengan kata sandi baru."}
