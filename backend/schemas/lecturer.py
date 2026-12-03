"""Respons dan permintaan area dosen: ringkasan, kelas, daftar sesi untuk ditinjau, dan tinjauan."""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from schemas.student import EvaluationState

NOTE_MAX_LENGTH = 2000


class LecturerSummary(BaseModel):
    class_count: int
    student_count: int
    completed_last_7_days: int
    completed_previous_7_days: int
    pending_review_count: int  # sesi kelas selesai yang belum ditandai dosen ini


class LecturerClassRow(BaseModel):
    id: int
    name: str
    academic_year: str
    student_count: int
    scenario_count: int
    next_due_at: datetime | None = None
    completed_pairs: int  # pasangan (mahasiswa, latihan) yang sudah selesai
    total_pairs: int  # mahasiswa x latihan
    pending_review_count: int


class ClassScenarioInfo(BaseModel):
    id: int
    title: str
    due_at: datetime | None = None
    lock_after_due: bool = False
    pending_review_count: int = 0  # sesi selesai latihan ini yang belum ditandai dosen ini
    client_name: str | None = None
    client_age: int | None = None
    client_gender: str | None = None
    client_avatar_file: str | None = None
    client_role: str | None = None
    initial_summary: str | None = None


class ProgressCell(BaseModel):
    scenario_id: int
    status: Literal["not_started", "in_progress", "completed"]


class StudentProgress(BaseModel):
    user_id: int
    name: str
    npm: str | None = None
    progress: list[ProgressCell]


class LecturerClassDetail(BaseModel):
    class_info: LecturerClassRow
    scenarios: list[ClassScenarioInfo]
    students: list[StudentProgress]


class ReviewSessionItem(BaseModel):
    id: int
    student_id: int
    student_name: str
    student_npm: str | None = None
    class_id: int
    class_name: str
    scenario_id: int
    scenario_title: str
    ended_at: datetime | None = None
    duration_seconds: int | None = None
    evaluation_status: EvaluationState
    pct_cr: float | None = None  # hanya bila evaluasi selesai
    reflection_question_ratio: float | None = None
    reviewed_by_me: bool
    reviewer_count: int


class ReviewSessionList(BaseModel):
    items: list[ReviewSessionItem]
    total: int


class ReviewRequest(BaseModel):
    note: str | None = Field(default=None, max_length=NOTE_MAX_LENGTH * 2)

    @field_validator("note")
    @classmethod
    def blank_note_is_none(cls, v: str | None) -> str | None:
        v = v.strip() if v else None
        if v and len(v) > NOTE_MAX_LENGTH:
            raise ValueError(f"Catatan maksimal {NOTE_MAX_LENGTH} karakter.")
        return v or None


class ReviewItem(BaseModel):
    reviewer_id: int
    reviewer_name: str
    note: str | None = None
    reviewed_at: datetime
    updated_at: datetime
    is_mine: bool = False


class SessionStudent(BaseModel):
    name: str
    npm: str | None = None
    class_name: str | None = None


class ReviewsResponse(BaseModel):
    reviews: list[ReviewItem]
    student: SessionStudent | None = None  # hanya untuk dosen
