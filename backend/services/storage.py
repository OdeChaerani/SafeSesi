"""Foto profil di Supabase Storage (bucket privat). Hanya backend yang memegang kunci; tidak ada URL publik."""
from __future__ import annotations

import httpx

from core.config import Settings

_TIMEOUT_S = 10.0


class StorageError(Exception):
    """Penyimpanan foto tidak bisa dipakai. Pesannya aman ditampilkan ke admin."""


def _client(settings: Settings) -> httpx.AsyncClient:
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        raise StorageError("Penyimpanan foto belum dikonfigurasi (SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY).")
    return httpx.AsyncClient(
        base_url=f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1",
        headers={"apikey": settings.SUPABASE_SERVICE_ROLE_KEY, "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}"},
        timeout=_TIMEOUT_S,
    )


def _failed(action: str, res: httpx.Response) -> StorageError:
    # Isi respons tidak diteruskan: bisa memuat nama bucket atau kunci.
    return StorageError(f"Penyimpanan foto menolak permintaan {action} (kode {res.status_code}).")


async def upload(settings: Settings, path: str, data: bytes, content_type: str) -> None:
    try:
        async with _client(settings) as client:
            res = await client.post(f"/object/{settings.SUPABASE_PHOTO_BUCKET}/{path}", content=data, headers={"Content-Type": content_type})
    except httpx.HTTPError as exc:
        raise StorageError("Penyimpanan foto tidak dapat dihubungi. Coba lagi sebentar lagi.") from exc
    if res.status_code >= 300:
        raise _failed("unggah", res)


async def download(settings: Settings, path: str) -> tuple[bytes, str] | None:
    """Isi dan tipe foto, atau None bila objeknya tidak ada."""
    try:
        async with _client(settings) as client:
            res = await client.get(f"/object/{settings.SUPABASE_PHOTO_BUCKET}/{path}")
    except httpx.HTTPError as exc:
        raise StorageError("Penyimpanan foto tidak dapat dihubungi. Coba lagi sebentar lagi.") from exc
    if res.status_code in (400, 404):
        return None
    if res.status_code >= 300:
        raise _failed("unduh", res)
    return res.content, res.headers.get("content-type", "application/octet-stream")


async def remove(settings: Settings, path: str) -> None:
    try:
        async with _client(settings) as client:
            res = await client.request("DELETE", f"/object/{settings.SUPABASE_PHOTO_BUCKET}", json={"prefixes": [path]})
    except httpx.HTTPError as exc:
        raise StorageError("Penyimpanan foto tidak dapat dihubungi. Coba lagi sebentar lagi.") from exc
    if res.status_code >= 300:
        raise _failed("hapus", res)
