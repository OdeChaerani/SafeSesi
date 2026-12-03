"""Penugasan latihan ke kelas: pilihan skenario, tenggat, dan penguncian setelah tenggat."""
from __future__ import annotations

from pydantic import AwareDatetime, BaseModel, model_validator


class DueInput(BaseModel):
    due_at: AwareDatetime | None = None
    lock_after_due: bool = False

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
