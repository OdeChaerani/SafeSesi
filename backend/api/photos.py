"""Menayangkan foto profil. Tag <img> tidak bisa membawa token, jadi frontend memuatnya lewat fetch lalu menyimpannya di cache."""
from __future__ import annotations

from typing import Any

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Path, Response, status

from api.deps import get_current_user, get_db
from core.config import get_settings
from repositories.classes import lecturer_teaches_student
from repositories.users import get_photo_path
from services import storage

router = APIRouter(tags=["photos"])

_NOT_FOUND = "Foto tidak ditemukan."


@router.get("/users/{user_id}/photo")
async def get_user_photo(
    user_id: int = Path(ge=1, le=2**63 - 1),
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Depends(get_db),
) -> Response:
    """Pemilik akun, admin, dan dosen yang sekelas dengan mahasiswa itu. Selain itu dijawab 404, sama seperti foto yang tidak ada."""
    allowed = user["id"] == user_id or user["role"] == "admin"
    if not allowed and user["role"] == "lecturer":
        allowed = await lecturer_teaches_student(conn, user["id"], user_id)
    path = await get_photo_path(conn, user_id) if allowed else None
    if path is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=_NOT_FOUND)
    try:
        found = await storage.download(get_settings(), path)
    except storage.StorageError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    if found is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=_NOT_FOUND)
    data, content_type = found
    # Nama objek baru tiap unggah, jadi cache peramban aman dipakai lama.
    return Response(content=data, media_type=content_type, headers={"Cache-Control": "private, max-age=86400"})
