from __future__ import annotations

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field, field_validator, model_validator

from schemas.client_state import ClientState
from schemas.scenario import PublicScenarioInfo

_MAX_MS = 2_147_483_647  # kolom turns.start_ms/end_ms bertipe integer

# Ekspresi wajah avatar klien (lihat services/simulation/expression.py).
Expression = Literal["neutral", "happy", "sad", "anxious", "tense"]


class ReplySentence(BaseModel):
    """Satu kalimat balasan Peran B dengan penalaran singkat sebelum label ekspresi."""

    text: str = Field(..., description="Satu kalimat ucapan klien, hanya kata-kata yang diucapkan")
    expression_reason: str = Field(
        default="",
        description="Alasan singkat raut wajah kalimat ini, maksimal 8 kata, ditulis sebelum label",
    )
    expression: str | None = Field(
        default=None, description="Raut wajah kalimat ini: neutral, happy, sad, anxious, atau tense"
    )


class ClientReplySingle(BaseModel):
    """Structured output Peran B mode single: satu ucapan utuh dan satu label ekspresi."""

    reply: str = Field(..., description="Ucapan klien, hanya kata-kata yang diucapkan")
    expression: str | None = Field(
        default=None, description="Raut wajah saat mengucapkan reply: neutral, happy, sad, anxious, atau tense"
    )


class ClientReplyPerSentence(BaseModel):
    """Structured output Peran B mode per_sentence: kalimat adalah sumber tunggal (tanpa duplikasi reply)."""

    sentences: list[ReplySentence] = Field(
        ...,
        description="Daftar kalimat balasan klien berurutan (maksimal 3 kalimat, total maksimal 40 kata)",
    )


class ClientReply(BaseModel):
    """Hasil akhir Peran B (dipakai mode single dan sebagai representasi internal terpadu).

    Urutan field sengaja: teks dulu, lalu ekspresi. expression bertipe teks bebas agar label yang
    tidak dikenal tidak menggagalkan balasan; validasinya di Python.
    """

    reply: str = Field(default="", description="Ucapan klien, hanya kata-kata yang diucapkan")
    expression: str | None = Field(
        default=None, description="Raut wajah saat mengucapkan reply: neutral, happy, sad, anxious, atau tense"
    )
    sentences: list[ReplySentence] = Field(
        default_factory=list,
        description="Daftar kalimat hasil mode per_sentence (kosong pada mode single)",
    )


class ExpressionSegment(BaseModel):
    """Segmen ekspresi per kalimat terhadap teks `content` pada TurnResponse."""

    start_char: int = Field(..., ge=0, description="Indeks karakter awal segmen pada content (inklusif)")
    end_char: int = Field(..., ge=0, description="Indeks karakter akhir segmen pada content (eksklusif)")
    expression: Expression = Field(..., description="Ekspresi wajah avatar selama segmen kalimat ini")


class CreateSessionRequest(BaseModel):
    """Permintaan pembuatan sesi simulasi konseling baru."""

    scenario_id: int = Field(..., description="ID skenario yang dipilih")
    class_id: int | None = Field(default=None, description="ID kelas jika latihan kelas (NULL untuk latihan mandiri)")
    mode: Literal["new", "repeat", "continue"] = Field(default="new", description="Mode latihan: new | repeat | continue")
    parent_session_id: int | None = Field(default=None, description="ID sesi sebelumnya jika mode continue")
    repeat_of_session_id: int | None = Field(
        default=None,
        description="ID sesi yang diulang (mode repeat): menentukan class_id; tidak disimpan sebagai parent",
    )


class SessionResponse(BaseModel):
    """Respon data sesi konseling."""

    id: int
    student_id: int
    scenario_id: int
    class_id: int | None = None
    parent_session_id: int | None = None
    # Hanya ringkasan publik; scenario_snapshot (hidden facts, persona, kasus,
    # kondisi awal) tidak pernah dikirim ke frontend.
    scenario: PublicScenarioInfo
    status: str
    started_at: datetime
    ended_at: datetime | None = None
    duration_seconds: int | None = None
    end_reason: Literal["manual", "idle"] | None = None


class WordTiming(BaseModel):
    """Penanda waktu satu kata dari STT, dalam milidetik sejak awal sesi."""

    word: str
    start_ms: int = Field(..., ge=0)
    end_ms: int = Field(..., ge=0)


class VoiceFailureReport(BaseModel):
    """Laporan frontend bahwa suara klien tidak diputar. Hanya kode tetap, tanpa teks bebas."""

    reason: Literal[
        "autoplay_blocked", "audio_error", "decode_failed", "fetch_failed", "voice_mismatch", "no_audio_event", "recovered_without_voice"
    ]
    turn_no: int | None = Field(default=None, ge=1, le=_MAX_MS)
    context_state: Literal["running", "suspended", "interrupted", "closed", "none"] | None = None


class CreateTurnRequest(BaseModel):
    """Permintaan pengiriman giliran ucapan konselor."""

    content: str = Field(..., min_length=1, description="Teks ucapan konselor")
    start_ms: int = Field(default=0, ge=0, le=_MAX_MS, description="Awal giliran pada garis waktu sesi (ms)")
    end_ms: int = Field(default=0, ge=0, le=_MAX_MS, description="Akhir bicara (ms); giliran ketikan: sama dengan start_ms")
    sent_ms: int = Field(default=0, ge=0, le=_MAX_MS, description="Posisi garis waktu saat giliran dikirim (ms)")
    words: list[WordTiming] | None = Field(
        default=None, description="Penanda waktu per kata. null = diketik; list (boleh kosong) = diucapkan"
    )

    vocal_token: str | None = Field(
        default=None, max_length=2000, description="Hasil ukur suara bertanda tangan dari endpoint transkripsi"
    )
    transcript: str | None = Field(
        default=None, description="Transkrip asli sebelum diedit; dipakai memeriksa vocal_token. null = content"
    )

    @model_validator(mode="after")
    def normalize_timing(self) -> "CreateTurnRequest":
        if self.words is None:
            self.end_ms = self.start_ms  # ketikan: tidak ada durasi bicara
        elif self.end_ms < self.start_ms:
            raise ValueError("Waktu akhir bicara tidak boleh lebih kecil dari waktu awal.")
        self.sent_ms = max(self.sent_ms, self.end_ms)
        return self

    @field_validator("content")
    @classmethod
    def validate_content_not_empty(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Teks ucapan konselor tidak boleh hanya berupa spasi kosong.")
        return cleaned


class TurnResponse(BaseModel):
    """Respon giliran dari klien virtual."""

    turn_no: int = Field(..., description="Nomor urut respon klien")
    content: str = Field(..., description="Teks respons klien virtual dalam Bahasa Indonesia")
    expression: Expression = Field(
        default="neutral",
        description="Ekspresi wajah avatar, label kasar dari emosi Client State (bukan state itu sendiri)",
    )
    expression_segments: list[ExpressionSegment] = Field(
        default_factory=list,
        description="Segmen ekspresi per kalimat dengan offset karakter pada content (selalu >= 1 bila non-kosong)",
    )
    suggest_end: bool = Field(
        default=False,
        description="Percakapan tampak menuju akhir: antarmuka menyarankan mengakhiri sesi (sesi tidak ditutup otomatis)",
    )
    internal_state: ClientState | None = Field(
        default=None,
        description="State internal klien (HANYA dikembalikan jika DEBUG_INCLUDE_INTERNAL=true)",
    )
    elapsed_ms: int | None = Field(default=None, description="Waktu server sejak sesi dibuat (ms): untuk menyelaraskan jam di frontend")
    end_ms: int | None = Field(default=None, description="Akhir giliran terakhir yang tersimpan (ms); jam frontend tidak boleh di bawahnya")


class EndSessionResponse(BaseModel):
    """Respon penyelesaian sesi konseling."""

    id: int
    status: str
    duration_seconds: int | None
    ended_at: datetime
    end_reason: Literal["manual", "idle"] = "manual"


class DeletedResponse(BaseModel):
    deleted: int
