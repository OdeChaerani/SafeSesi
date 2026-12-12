"""Penugasan latihan ke kelas: pilihan skenario, tenggat, penguncian setelah tenggat, dan aturan percobaan."""
from __future__ import annotations

from datetime import datetime

from pydantic import AwareDatetime, BaseModel, Field, field_validator, model_validator


MAX_ATTEMPTS_LIMIT = 5
MAX_REQUIRED_SESSIONS = 5


class DueInput(BaseModel):
    due_at: AwareDatetime | None = None
    lock_after_due: bool = False
    # Wajib diisi dosen (tanpa bawaan di API) agar mengubah tenggat tidak diam-diam mengembalikan aturan percobaan.
    max_attempts: int = Field(ge=1, le=MAX_ATTEMPTS_LIMIT)
    required_sessions: int = Field(ge=1, le=MAX_REQUIRED_SESSIONS)

    @model_validator(mode="after")
    def _lock_needs_due(self) -> "DueInput":
        if self.lock_after_due and self.due_at is None:
            raise ValueError("Penguncian setelah tenggat memerlukan tenggat.")
        return self


class AssignmentInput(DueInput):
    scenario_id: int


class AssignableScenario(BaseModel):
    """Ringkasan publik saja: dosen tidak menerima persona lengkap atau info tersembunyi dari katalog."""

    id: int
    title: str
    change_target: str
    visibility: str
    owned: bool
    assigned: bool
    client_name: str | None = None
    client_age: int | None = None
    client_gender: str | None = None
    client_avatar_file: str | None = None
    client_role: str | None = None
    initial_summary: str | None = None


class OverrideInput(BaseModel):
    """Pengaturan khusus satu mahasiswa. Kolom kosong = mengikuti pengaturan kelas; minimal satu harus diisi."""

    due_at: AwareDatetime | None = None
    max_attempts: int | None = Field(default=None, ge=1, le=MAX_ATTEMPTS_LIMIT)
    reason: str | None = Field(default=None, max_length=500)

    @field_validator("reason")
    @classmethod
    def _blank_reason_is_none(cls, value: str | None) -> str | None:
        return value.strip() or None if value else None

    @model_validator(mode="after")
    def _gives_something(self) -> "OverrideInput":
        if self.due_at is None and self.max_attempts is None:
            raise ValueError("Isi tenggat khusus atau batas percobaan khusus.")
        return self


class OverrideItem(BaseModel):
    student_id: int
    due_at: datetime | None = None
    max_attempts: int | None = None
    reason: str | None = None
    updated_at: datetime
