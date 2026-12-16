"""Email tautan aktivasi dan atur ulang kata sandi lewat API Brevo atau SMTP.

BREVO_API_KEY diisi = kirim lewat HTTPS (hosting yang memblokir port SMTP, mis. Hugging Face); kosong = SMTP
(Gmail, penampung lokal). Keduanya kosong = email tidak aktif. Pengirim selalu SMTP_FROM. Kegagalan kirim tidak membatalkan apa pun: tautan sudah
tersimpan, pemanggil melaporkannya (admin menyalin tautan, atau permintaan masuk ke daftar admin).
"""
from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import parseaddr
from typing import Any

import httpx

from core.config import Settings

logger = logging.getLogger(__name__)

_LOCAL_HOSTS = ("localhost", "127.0.0.1")
_TIMEOUT_S = 10
_BREVO_URL = "https://api.brevo.com/v3/smtp/email"
_ERRORS = (smtplib.SMTPException, OSError, ValueError)


def enabled(settings: Settings) -> bool:
    return bool(settings.BREVO_API_KEY or settings.SMTP_HOST)


def reset_link(settings: Settings, token: str) -> str:
    return f"{settings.FRONTEND_URL.rstrip('/')}/reset-password#token={token}"


def _message(user: dict[str, Any], subject: str, intro: str, url: str, expiry: str) -> EmailMessage:
    msg = EmailMessage()
    msg["To"] = user["email"]
    msg["Subject"] = subject
    msg.set_content(
        f"Halo {user['name']},\n\n{intro}\n\n{url}\n\n"
        f"Tautan hanya bisa dipakai sekali dan berlaku {expiry}.\n"
        "Abaikan email ini bila tidak merasa memintanya atau tidak mengenal SafeSesi.\n"
    )
    return msg


def activation_mail(settings: Settings, user: dict[str, Any], url: str) -> EmailMessage:
    return _message(
        user, "Aktivasi akun SafeSesi", "Akun SafeSesi sudah dibuat. Buka tautan berikut untuk membuat kata sandi:",
        url, f"{settings.ACTIVATION_TOKEN_HOURS} jam",
    )


def reset_mail(settings: Settings, user: dict[str, Any], url: str) -> EmailMessage:
    return _message(
        user, "Atur ulang kata sandi SafeSesi", "Buka tautan berikut untuk membuat kata sandi baru:",
        url, f"{settings.RESET_TOKEN_MINUTES} menit",
    )


def _connect(settings: Settings) -> smtplib.SMTP:
    context = ssl.create_default_context()
    if settings.SMTP_PORT == 465:
        server: smtplib.SMTP = smtplib.SMTP_SSL(settings.SMTP_HOST, 465, timeout=_TIMEOUT_S, context=context)
    else:
        server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=_TIMEOUT_S)
        server.ehlo()
        if server.has_extn("starttls"):
            server.starttls(context=context)
        elif settings.SMTP_HOST not in _LOCAL_HOSTS:
            # Tautan dan kata sandi SMTP tidak boleh lewat tanpa enkripsi.
            server.close()
            raise smtplib.SMTPNotSupportedError("Server SMTP tidak mendukung STARTTLS.")
    if settings.SMTP_USER:
        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
    return server


def send_mail(settings: Settings, messages: list[EmailMessage]) -> list[bool]:
    """Mengirim lewat satu koneksi; True per pesan yang diterima server. Tidak pernah melempar."""
    sent = [False] * len(messages)
    try:
        with _connect(settings) as server:
            for i, msg in enumerate(messages):
                try:
                    msg["From"] = settings.SMTP_FROM
                    server.send_message(msg)
                    sent[i] = True
                except _ERRORS as exc:
                    # Hanya jenis galat: pesannya bisa memuat alamat email penerima.
                    logger.warning("Email gagal dikirim: %s", type(exc).__name__)
    except _ERRORS as exc:
        logger.warning("Koneksi SMTP gagal: %s", type(exc).__name__)
    return sent


def _send_brevo(settings: Settings, messages: list[EmailMessage]) -> list[bool]:
    """Sama seperti send_mail, lewat API transaksional Brevo."""
    name, address = parseaddr(settings.SMTP_FROM)
    sender = {"email": address, **({"name": name} if name else {})}
    sent = [False] * len(messages)
    with httpx.Client(timeout=_TIMEOUT_S, headers={"api-key": settings.BREVO_API_KEY}) as client:
        for i, msg in enumerate(messages):
            body = {
                "sender": sender,
                "to": [{"email": str(msg["To"])}],
                "subject": str(msg["Subject"]),
                "textContent": msg.get_content(),
            }
            try:
                client.post(_BREVO_URL, json=body).raise_for_status()
                sent[i] = True
            except httpx.HTTPStatusError as exc:
                # Hanya kode status: isi respons bisa memuat alamat email penerima.
                logger.warning("Email ditolak Brevo: HTTP %s", exc.response.status_code)
            except httpx.HTTPError as exc:
                logger.warning("Koneksi Brevo gagal: %s", type(exc).__name__)
    return sent


async def deliver(settings: Settings, messages: list[EmailMessage]) -> list[bool | None]:
    """Kirim di thread terpisah; None per pesan bila email tidak diaktifkan."""
    if not enabled(settings) or not messages:
        return [None] * len(messages)
    # shortcut: permintaan menunggu semua email terkirim; pindahkan ke antrean bila unggahan massal
    # terputus oleh batas waktu proxy.
    send = _send_brevo if settings.BREVO_API_KEY else send_mail
    return await asyncio.to_thread(send, settings, messages)
