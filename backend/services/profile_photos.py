"""Ganti dan hapus foto profil akun: validasi berkas, simpan ke Storage, lalu tukar rujukannya di database."""
from __future__ import annotations

import logging
import re
import uuid
from datetime import datetime, timezone
from typing import Any

import asyncpg

from core.config import Settings
from core.errors import FieldError
from repositories.audit import log_admin_action
from repositories.users import get_user_for_admin_edit, swap_photo
from services import storage

logger = logging.getLogger("safesesi.admin")

MAX_BYTES = 150 * 1024  # sama dengan batas bucket
_TYPES = {"image/webp": "webp", "image/jpeg": "jpg", "image/png": "png"}


def _too_big() -> FieldError:
    return FieldError("Foto terlalu besar. Maksimal 150 KB.", 413)


def _matches(content_type: str, data: bytes) -> bool:
    """Tanda awal berkas harus cocok dengan tipe yang diklaim."""
    if content_type == "image/webp":
        return data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if content_type == "image/jpeg":
        return data[:3] == b"\xff\xd8\xff"
    return data[:8] == b"\x89PNG\r\n\x1a\n"


def _path(user: dict[str, Any], extension: str) -> str:
    """Contoh: mahasiswa/220100100001_20261213-044407_3f9a1c.webp. Label untuk dibaca orang; acuannya kolom photo_path.

    Tanpa NPM/NIP dipakai id akun. Akhiran acak mencegah unggahan beruntun menimpa (lalu terhapus sebagai foto lama).
    """
    folder = {"student": "mahasiswa", "lecturer": "dosen"}.get(user["role"], "admin")
    number = re.sub(r"[^A-Za-z0-9]", "", user.get("npm") or user.get("nip") or "") or f"id-{user['id']}"
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    return f"{folder}/{number}_{stamp}_{uuid.uuid4().hex[:6]}.{extension}"


async def _drop_object(settings: Settings, path: str | None) -> None:
    """Menghapus objek foto dari Storage. Gagal tidak membatalkan apa pun; objek yatim hanya dicatat di log."""
    if not path:
        return
    try:
        await storage.remove(settings, path)
    except storage.StorageError:
        logger.warning("Objek foto tidak terhapus dari Storage: %s", path)


def check_headers(content_type: str, declared_length: str | None) -> str:
    """Tolak tipe yang salah dan ukuran terlalu besar sebelum isi permintaan dibaca. Mengembalikan tipe yang bersih."""
    content_type = content_type.split(";")[0].strip().lower()
    if content_type not in _TYPES:
        raise FieldError("Foto harus berformat WebP, JPEG, atau PNG.", 415)
    if declared_length and declared_length.isdigit() and int(declared_length) > MAX_BYTES:
        raise _too_big()
    return content_type


async def replace_photo(
    conn: asyncpg.Connection, settings: Settings, admin_id: int, user_id: int, content_type: str, data: bytes
) -> dict[str, Any]:
    """Mengganti foto: berkas baru diunggah dulu, rujukan ditukar di database, baru foto lama dihapus."""
    if len(data) > MAX_BYTES:
        raise _too_big()
    if not data or not _matches(content_type, data):
        raise FieldError("Isi berkas bukan gambar yang valid.", 422)
    target = await get_user_for_admin_edit(conn, user_id)
    if target is None:
        raise FieldError("Akun tidak ditemukan.", 404)

    path = _path(target, _TYPES[content_type])
    try:
        await storage.upload(settings, path, data, content_type)
    except storage.StorageError as exc:
        raise FieldError(str(exc), 503) from exc
    try:
        async with conn.transaction():
            found, old_path, version = await swap_photo(conn, user_id, path)
            if found:
                await log_admin_action(conn, admin_id, user_id, "update_user", None)
    except Exception:
        await _drop_object(settings, path)  # database gagal: objek baru tidak boleh tertinggal
        raise
    if not found:  # akun dihapus di antara pemeriksaan dan penyimpanan
        await _drop_object(settings, path)
        raise FieldError("Akun tidak ditemukan.", 404)
    await _drop_object(settings, old_path)
    return {"photo_v": version}


async def remove_photo(conn: asyncpg.Connection, settings: Settings, admin_id: int, user_id: int) -> None:
    async with conn.transaction():
        found, old_path, _ = await swap_photo(conn, user_id, None)
        if found and old_path:
            await log_admin_action(conn, admin_id, user_id, "update_user", None)
    if not found:
        raise FieldError("Akun tidak ditemukan.", 404)
    await _drop_object(settings, old_path)
