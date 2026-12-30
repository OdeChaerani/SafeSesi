"""Respons dan permintaan area dosen: ringkasan, kelas, daftar sesi untuk ditinjau, dan tinjauan."""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from schemas.student import EvaluationState

NOTE_MAX_LENGTH = 2000
SCORE_MIN, SCORE_MAX = 0, 100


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
    max_attempts: int = 1
    required_sessions: int = 1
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
    photo_v: int | None = None
    progress: list[ProgressCell]


class LecturerClassDetail(BaseModel):
    class_info: LecturerClassRow
    scenarios: list[ClassScenarioInfo]
    students: list[StudentProgress]


class RecapScenario(BaseModel):
    id: int
    title: str


class RecapReviewer(BaseModel):
    id: int
    name: str


class RecapScore(BaseModel):
    reviewer_id: int
    score: float


class RecapCell(BaseModel):
    scenario_id: int
    status: Literal["not_started", "in_progress", "completed"]
    session_count: int
    average: float | None = None  # rata-rata nilai semua dosen penilai; kosong bila belum dinilai
    scores: list[RecapScore]


class RecapStudent(BaseModel):
    user_id: int
    name: str
    npm: str | None = None
    photo_v: int | None = None
    average: float | None = None  # rata-rata nilai latihan yang sudah dinilai (yang belum dinilai tidak dihitung)
    cells: list[RecapCell]


class LecturerRecap(BaseModel):
    class_name: str
    academic_year: str
    scenarios: list[RecapScenario]  # urutan penugasan ke kelas; nomor latihan = urutan + 1
    reviewers: list[RecapReviewer]  # dosen yang sudah menilai di kelas ini
    students: list[RecapStudent]


class ReviewSessionItem(BaseModel):
    id: int
    student_id: int
    parent_session_id: int | None = None  # sesi yang dilanjutkan; kosong untuk sesi pertama sebuah percobaan
    student_name: str
    student_npm: str | None = None
    student_inactive: bool = False  # akunnya sudah dinonaktifkan admin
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
    my_score: int | None = None
    score_average: float | None = None


class ReviewSessionList(BaseModel):
    items: list[ReviewSessionItem]
    total: int


class ReviewRequest(BaseModel):
    score: int = Field(ge=SCORE_MIN, le=SCORE_MAX)  # wajib; catatan opsional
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
    score: int
    note: str | None = None
    reviewed_at: datetime
    updated_at: datetime
    is_mine: bool = False


class SessionStudent(BaseModel):
    name: str
    npm: str | None = None
    class_name: str | None = None
    inactive: bool = False  # akunnya sudah dinonaktifkan admin


class GradedElsewhere(BaseModel):
    session_id: int
    score: int


class ReviewsResponse(BaseModel):
    reviews: list[ReviewItem]
    score_average: float | None = None  # rata-rata nilai semua dosen pada sesi ini (satu angka bila hanya satu dosen)
    student: SessionStudent | None = None  # hanya untuk dosen
    graded_elsewhere: GradedElsewhere | None = None  # hanya untuk dosen: sesi lain tugas ini yang sudah ia nilai
