"""Isian skenario buatan dosen (BRD Lampiran 1: kasus dan persona; Lampiran 2: kondisi awal).

Hanya untuk pemilik skenario. Memuat persona lengkap dan fakta tersembunyi: jangan dipakai di endpoint mahasiswa.
"""
from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator, model_validator

from schemas.scenario import DisclosureLevel

Required = Annotated[str, Field(min_length=1, max_length=4000)]
Short = Annotated[str, Field(min_length=1, max_length=150)]
# Isian opsional yang dikosongkan disimpan sebagai NULL.
_blank_to_none = BeforeValidator(lambda v: v.strip() or None if isinstance(v, str) else v)
# Batas panjang menempel pada str, bukan pada gabungan dengan None.
Optional_ = Annotated[Annotated[str, Field(max_length=4000)] | None, _blank_to_none]


class _Strict(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class PersonaInput(_Strict):
    name: Short
    age: int = Field(ge=10, le=120)
    gender: Literal["Laki-laki", "Perempuan"]  # menentukan suara klien (voice_for_gender)
    education: Optional_ = None
    occupation: Optional_ = None
    marital_status: Optional_ = None
    family_background: Optional_ = None
    personality: Required
    communication_style: Required
    additional_background: Optional_ = None
    avatar_file: Annotated[Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]+\.glb$")] | None, _blank_to_none] = None

    @model_validator(mode="after")
    def _avatar_required(self) -> "PersonaInput":
        # Belum ada avatar laki-laki di frontend/public/avatar, jadi kewajiban ini baru untuk klien perempuan.
        if self.gender == "Perempuan" and not self.avatar_file:
            raise ValueError("Avatar klien wajib dipilih.")
        return self


class CaseInput(_Strict):
    main_problem: Required
    history_impact: Optional_ = None
    expectation_change_context: Required
    health_condition: Optional_ = None
    initial_summary: Required  # tampil ke mahasiswa sebelum sesi


class InitialStateInput(_Strict):
    emotion_type: Short
    emotion_cause: Optional_ = None
    disclosure_level: DisclosureLevel
    disclosure_trigger: Optional_ = None
    reasons_to_change: Optional_ = None
    reasons_to_maintain: Optional_ = None
    ambivalence_lean: Literal["toward_change", "toward_status_quo", "both"]
    discord_present: bool = False
    discord_context: Optional_ = None
    discord_response: Optional_ = None

    @model_validator(mode="after")
    def _discord_details(self) -> "InitialStateInput":
        if not self.discord_present:
            self.discord_context = self.discord_response = None
        elif not (self.discord_context and self.discord_response):
            raise ValueError("Konteks dan bentuk respons ketegangan wajib diisi bila sesi dimulai dengan ketegangan.")
        return self


class HiddenFactInput(_Strict):
    short_title: Short  # menjadi nama topik catatan
    fact: Required
    min_disclosure_level: DisclosureLevel


class ScenarioInput(_Strict):
    title: Short
    change_target: Required
    persona: PersonaInput
    case: CaseInput
    initial_state: InitialStateInput
    # Minimal 3 agar klien punya cukup bahan untuk digali di beberapa tingkat keterbukaan.
    hidden_facts: list[HiddenFactInput] = Field(min_length=3, max_length=10)

    @field_validator("hidden_facts")
    @classmethod
    def _unique_titles(cls, facts: list[HiddenFactInput]) -> list[HiddenFactInput]:
        if len({f.short_title.casefold() for f in facts}) != len(facts):
            raise ValueError("Judul singkat informasi tersembunyi tidak boleh sama.")
        return facts


class OwnScenarioRow(BaseModel):
    id: int
    title: str
    visibility: str
    client_name: str | None = None
    client_age: int | None = None
    client_gender: str | None = None
    client_avatar_file: str | None = None
    client_role: str | None = None
    initial_summary: str | None = None
    class_count: int = 0  # kelas aktif yang memakai skenario ini
    open_activity: bool = False  # masih ada latihan kelas yang tenggatnya belum lewat
    updated_at: datetime | None = None


class OwnScenarioDetail(BaseModel):
    id: int
    visibility: str
    class_count: int
    can_publish: bool
    content: dict  # bentuk ScenarioInput; data lama boleh belum lengkap, divalidasi saat disimpan
