from __future__ import annotations

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field

DisclosureLevel = Literal["guarded", "medium", "high"]
AmbivalenceLean = Literal["toward_change", "toward_status_quo", "both"]


class ClientState(BaseModel):
    """Representasi Client State SafeSesi (kolom sama persis dengan tabel client_state_log)."""

    id: int | None = Field(default=None, description="Primary key log")
    session_id: int | None = Field(default=None, description="ID sesi terkait")
    turn_id: int | None = Field(default=None, description="ID turn klien terkait (NULL untuk initial state)")
    emotion_type: str = Field(..., description="Jenis emosi yang dirasakan klien")
    emotion_cause: str | None = Field(default=None, description="Penyebab atau konteks emosi")
    disclosure_level: str = Field(..., description="Tingkat keterbukaan: guarded | medium | high")
    disclosure_trigger: str | None = Field(default=None, description="Pemicu perubahan keterbukaan")
    reasons_to_change: str | None = Field(default=None, description="Alasan klien ingin berubah")
    reasons_to_maintain: str | None = Field(default=None, description="Alasan klien mempertahankan keadaan")
    ambivalence_lean: str = Field(..., description="Kecenderungan ambivalensi: toward_change | toward_status_quo | both")
    discord_present: bool = Field(default=False, description="Apakah ketegangan hubungan tampak")
    discord_context: str | None = Field(default=None, description="Konteks pemicu ketegangan hubungan")
    discord_response: str | None = Field(default=None, description="Bentuk respons ketidaknyamanan klien")
    client_leaving: bool = Field(default=False, description="Klien memutuskan berpamitan atau mengakhiri sesi pada giliran ini")
    leaving_reason: str | None = Field(default=None, description="Alasan singkat dari Peran A bila client_leaving true")
    created_at: datetime | None = Field(default=None, description="Waktu pencatatan state")


class ClientStateUpdate(BaseModel):
    """Skema keluaran LLM Peran A mode combined. Beda dengan ClientState (kolom basis data): tanpa id/log,
    dan field alasan diletakkan SEBELUM keputusan atau label yang dijelaskannya."""

    emotion_cause: str | None = Field(default=None, description="Penyebab atau konteks emosi")
    emotion_type: str = Field(..., description="Jenis emosi yang dirasakan klien")
    disclosure_trigger: str | None = Field(default=None, description="Pemicu perubahan keterbukaan")
    disclosure_level: str = Field(..., description="Tingkat keterbukaan: guarded | medium | high")
    reasons_to_change: str | None = Field(default=None, description="Alasan klien ingin berubah")
    reasons_to_maintain: str | None = Field(default=None, description="Alasan klien mempertahankan keadaan")
    ambivalence_lean: str = Field(..., description="Kecenderungan ambivalensi: toward_change | toward_status_quo | both")
    discord_context: str | None = Field(default=None, description="Konteks pemicu ketegangan hubungan")
    discord_response: str | None = Field(default=None, description="Bentuk respons ketidaknyamanan klien")
    discord_present: bool = Field(default=False, description="Apakah ketegangan hubungan tampak")
    leaving_reason: str = Field(..., description="Alasan singkat ada/tidaknya keputusan klien pergi, maksimal 20 kata")
    client_leaving: bool = Field(..., description="Apakah klien memutuskan berpamitan atau mengakhiri sesi pada giliran ini")


# Field deskriptif Client State yang diisi State Detail Agent (mode split).
DETAIL_FIELDS = (
    "emotion_type",
    "emotion_cause",
    "disclosure_trigger",
    "reasons_to_change",
    "reasons_to_maintain",
    "discord_context",
    "discord_response",
)


class StateDecisionNoReason(BaseModel):
    """Keputusan State Decision Agent tanpa field alasan (varian pembanding di skrip replay)."""

    disclosure_level: DisclosureLevel = Field(..., description="Tingkat keterbukaan saat ini")
    discord_present: bool = Field(..., description="Apakah ketegangan hubungan tampak pada giliran ini")
    ambivalence_lean: AmbivalenceLean = Field(..., description="Sisi pertimbangan yang saat ini lebih menonjol")
    emotion_short: str = Field(..., description="Emosi klien saat ini, maksimal 5 kata")
    client_leaving: bool = Field(..., description="Apakah klien memutuskan berpamitan atau mengakhiri sesi pada giliran ini")


class StateDecision(BaseModel):
    """Keputusan State Decision Agent. Field alasan diletakkan SEBELUM keputusan yang dijelaskannya."""

    disclosure_reason: str = Field(..., description="Alasan singkat tingkat keterbukaan, satu klausa pendek, maksimal 10 kata")
    disclosure_level: DisclosureLevel = Field(..., description="Tingkat keterbukaan saat ini")
    discord_reason: str = Field(..., description="Alasan singkat ada/tidaknya ketegangan hubungan, satu klausa pendek, maksimal 10 kata")
    discord_present: bool = Field(..., description="Apakah ketegangan hubungan tampak pada giliran ini")
    ambivalence_reason: str = Field(..., description="Alasan singkat kecenderungan ambivalensi, satu klausa pendek, maksimal 10 kata")
    ambivalence_lean: AmbivalenceLean = Field(..., description="Sisi pertimbangan yang saat ini lebih menonjol")
    emotion_short: str = Field(..., description="Emosi klien saat ini, maksimal 5 kata")
    leaving_reason: str = Field(..., description="Alasan singkat ada/tidaknya keputusan klien pergi, satu klausa pendek, maksimal 10 kata")
    client_leaving: bool = Field(..., description="Apakah klien memutuskan berpamitan atau mengakhiri sesi pada giliran ini")


class StateDetail(BaseModel):
    """Field deskriptif dari State Detail Agent. Sengaja tanpa disclosure_level, discord_present,
    dan ambivalence_lean: keputusan State Decision Agent tidak bisa diubah dari sini."""

    emotion_type: str = Field(..., description="Jenis emosi yang dirasakan klien")
    emotion_cause: str | None = Field(default=None, description="Penyebab atau konteks emosi")
    disclosure_trigger: str | None = Field(default=None, description="Konteks yang memicu/mempertahankan tingkat keterbukaan")
    reasons_to_change: str | None = Field(default=None, description="Alasan klien ingin berubah")
    reasons_to_maintain: str | None = Field(default=None, description="Alasan klien mempertahankan keadaan")
    discord_context: str | None = Field(default=None, description="Pemicu ketegangan (null jika tidak tampak)")
    discord_response: str | None = Field(default=None, description="Respons ketidaknyamanan klien (null jika tidak tampak)")
