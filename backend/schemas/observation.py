"""Skema permintaan pengamatan wajah dan persetujuan. Semua isian dibatasi (tidak ada teks bebas)."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from services.observations.face import EXPRESSIONS, Expression, UnusableReason

MAX_FRAMES_PER_BATCH = 60
_MAX_MS = 2_147_483_647  # kolom face_observations.time_ms bertipe integer


class ConsentRequest(BaseModel):
    kind: Literal["data_use", "microphone", "camera"]
    granted: bool
    version: str = Field(..., min_length=1, max_length=20, pattern=r"^[A-Za-z0-9._-]+$")


class FaceFrame(BaseModel):
    """Hasil analisis satu frame. Frame tidak layak tidak memiliki label."""

    time_ms: int = Field(..., ge=0, le=_MAX_MS, description="Posisi pada garis waktu sesi")
    usable: bool
    note: UnusableReason | None = Field(default=None, description="Alasan tidak layak")
    expression: Expression | None = None
    score: float | None = Field(default=None, ge=0, le=1, description="Peluang label teratas")
    scores: dict[Expression, float] | None = Field(default=None, description="Peluang 7 kelas")
    detection_confidence: float | None = Field(default=None, ge=0, le=1)
    face_count: int | None = Field(default=None, ge=0, le=20)

    @field_validator("scores")
    @classmethod
    def scores_are_probabilities(cls, v: dict[str, float] | None) -> dict[str, float] | None:
        if v is not None and (set(v) != set(EXPRESSIONS) or any(not 0 <= p <= 1 for p in v.values())):
            raise ValueError("scores harus memuat tepat 7 kelas dengan peluang 0..1")
        return v

    @model_validator(mode="after")
    def usable_needs_label(self) -> "FaceFrame":
        if self.usable and (self.expression is None or self.scores is None or self.score is None):
            raise ValueError("frame layak harus memuat expression, score, dan scores")
        if not self.usable and (self.expression is not None or self.scores is not None):
            raise ValueError("frame tidak layak tidak boleh diberi label")
        if not self.usable and self.note is None:
            raise ValueError("frame tidak layak harus menyebut alasannya")
        return self


class FaceBatch(BaseModel):
    frames: list[FaceFrame] = Field(..., min_length=1, max_length=MAX_FRAMES_PER_BATCH)
