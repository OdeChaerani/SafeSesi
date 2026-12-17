"""Aturan siapa boleh mengubah sesi dan kapan sesi masih menerima aksi. Dipakai router dan service sesi."""
from __future__ import annotations

from typing import Any

from fastapi import HTTPException, status

from services.simulation.idle import idle_message

FORBIDDEN_SESSION = "Tidak ada izin untuk mengakses sesi simulasi ini."


def ensure_session_open(session: dict[str, Any], detail: str = "Sesi latihan ini sudah selesai.") -> None:
    """Untuk aksi yang butuh sesi berjalan. Sesi yang berakhir karena tidak aktif dijawab 409 dengan penyebabnya."""
    if session["status"] != "completed":
        return
    if session.get("end_reason") == "idle":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=idle_message())
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


def ensure_session_owner(session: dict[str, Any], user: dict[str, Any]) -> None:
    """Untuk MENGUBAH sesi (kirim giliran, transkripsi, akhiri, minta evaluasi): hanya mahasiswa pemiliknya."""
    if user.get("role") != "student" or session.get("student_id") != user.get("id"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=FORBIDDEN_SESSION)


def sees_hidden_topics(user: dict[str, Any]) -> bool:
    """Dosen kelas (yang sudah lolos ensure_can_view_session) boleh melihat semua topik, termasuk yang kosong."""
    return user.get("role") == "lecturer"
