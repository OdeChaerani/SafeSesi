"""Ekspresi wajah avatar klien.

Sumber utama: label dari Peran B pada panggilan yang sama dengan ucapannya (Steenstra dkk., 2025:
Patient Response Agent menghasilkan teks dan perilaku non-verbal). Cadangan bila label kosong atau
tidak dikenal: pemetaan kata kunci dari discord_present dan emotion_type (teks bebas Peran A); urutan
menentukan prioritas untuk emosi campuran (mis. "cemas dan kesal" -> tense).

Hanya label kasar ini yang dikirim ke frontend; teks emosi dan field Client State lain tidak.
"""
from __future__ import annotations

import logging
import re
from typing import TYPE_CHECKING, get_args

from schemas.session import Expression, ExpressionSegment

if TYPE_CHECKING:
    from schemas.session import ClientReply

logger = logging.getLogger("safesesi.simulation.expression")

_SPACE_RE = re.compile(r"\s+")

EXPRESSIONS: tuple[str, ...] = get_args(Expression)
# Model kadang menjawab dengan padanan Indonesia dari daftar di prompt.
_ALIASES: dict[str, str] = {"netral": "neutral", "senang": "happy", "sedih": "sad", "cemas": "anxious", "tegang": "tense"}

# shortcut: daftar kata kunci, bukan klasifikasi semantik; tambah kata bila log menunjukkan emosi yang jatuh ke neutral.
_KEYWORDS: tuple[tuple[Expression, tuple[str, ...]], ...] = (
    ("tense", ("marah", "kesal", "jengkel", "frustrasi", "frustasi", "defensif", "tersinggung", "terganggu",
               "tidak nyaman", "kurang nyaman", "tidak senang", "tidak dihargai", "diremehkan", "dipojokkan", "dihakimi", "diserang", "angry", "annoyed", "defensive", "irritat")),
    ("sad", ("sedih", "kecewa", "sakit hati", "terluka", "putus asa", "bersalah", "malu", "hampa", "lelah", "capek", "tertekan",
             "terpuruk", "kesepian", "sad", "guilt", "ashamed", "hopeless", "exhausted")),
    ("anxious", ("cemas", "khawatir", "takut", "gelisah", "tegang", "panik", "bingung", "ragu", "waswas",
                 "was-was", "tidak tenang", "tidak yakin", "kurang yakin", "kewalahan", "ambivalen", "anxious", "worried", "afraid", "nervous", "overwhelm")),
    ("happy", ("lega", "senang", "bahagia", "bersyukur", "berharap", "harapan", "optimis", "semangat",
               "termotivasi", "yakin", "tenang", "nyaman", "relieved", "happy", "hopeful", "motivated", "calm")),
)


def resolve_expression(label: str | None, emotion: str | None, discord_present: bool = False) -> Expression:
    """Label Peran B setelah aturan kode; cadangan pemetaan emosi bila label kosong/tidak valid."""
    # Saat Discord aktif semua kalimat bernada tegang, agar suara tidak melunak di tengah balasan (mis. saat pamit).
    if discord_present:
        return "tense"
    text = (label or "").strip().lower()
    text = _ALIASES.get(text, text)
    if text not in EXPRESSIONS:
        logger.info("Ekspresi Peran B tidak valid (%r); memakai pemetaan emosi Client State.", label)
        return expression_for_emotion(emotion, discord_present)
    return text


def expression_for_emotion(emotion: str | None, discord_present: bool = False) -> Expression:
    # Ketegangan hubungan lebih menentukan raut wajah daripada kata emosinya
    # (mis. "kecewa dan sakit hati" saat konselor menghakimi -> tegang, bukan sekadar sedih).
    if discord_present:
        return "tense"
    text = (emotion or "").lower()
    # Negasi ("tidak nyaman", "tidak tenang") ada di kategori yang dicek sebelum happy.
    for expression, words in _KEYWORDS:
        if any(w in text for w in words):
            return expression
    return "neutral"


def _find_sentence_span(reply: str, sentence: str, cursor: int) -> tuple[int, int] | None:
    """Cari rentang [start_char, end_char) kalimat pada `reply` mulai dari `cursor` (toleran spasi & potong akhir)."""
    while cursor < len(reply) and reply[cursor].isspace():
        cursor += 1
    if cursor >= len(reply):
        return None
    words = sentence.split()
    if not words:
        return None
    pattern = r"\s+".join(re.escape(w) for w in words)
    match = re.match(pattern, reply[cursor:])
    if match:
        return cursor, cursor + match.end()
    tail = reply[cursor:]
    norm_tail = _SPACE_RE.sub(" ", tail[:-1] if tail.endswith("…") else tail).strip()
    norm_sent = " ".join(words)
    if norm_tail and norm_sent.startswith(norm_tail):
        return cursor, len(reply)
    return None


def resolve_expression_segments(
    reply_obj: ClientReply,
    final_reply: str,
    emotion: str | None,
    discord_present: bool = False,
) -> list[ExpressionSegment]:
    """Memetakan kalimat hasil Peran B ke offset karakter `final_reply` dengan aturan Discord & fallback.

    - Mode single (sentences kosong): 1 segmen penuh memakai `resolve_expression(reply_obj.expression, ...)`.
    - Mode per_sentence: tiap kalimat dicocokkan berurutan terhadap `final_reply`; label tak valid jatuh ke
      `expression_for_emotion`; saat `discord_present=True` semua kalimat `"tense"`.
    - Bila gabungan kalimat tidak cocok atau struktur rusak, jatuh aman ke 1 segmen penuh.
    """
    if not final_reply:
        expr = resolve_expression(reply_obj.expression, emotion, discord_present)
        return [ExpressionSegment(start_char=0, end_char=0, expression=expr)]

    sentences = getattr(reply_obj, "sentences", None) or []
    fallback_raw = reply_obj.expression or (sentences[0].expression if sentences else None)
    fallback_expr = resolve_expression(fallback_raw, emotion, discord_present)

    if not sentences:
        return [ExpressionSegment(start_char=0, end_char=len(final_reply), expression=fallback_expr)]

    segments: list[ExpressionSegment] = []
    cursor = 0
    matched = True
    for sent in sentences:
        if not (sent.text or "").strip():
            continue
        while cursor < len(final_reply) and final_reply[cursor].isspace():
            cursor += 1
        if cursor >= len(final_reply):
            break  # kalimat sisanya terpotong oleh limit_reply
        span = _find_sentence_span(final_reply, sent.text, cursor)
        if span is None:
            matched = False
            break
        start, end = span
        cursor = end
        segments.append(
            ExpressionSegment(
                start_char=start,
                end_char=end,
                expression=resolve_expression(sent.expression, emotion, discord_present),
            )
        )

    if not matched or not segments or final_reply[cursor:].strip():
        logger.info("Segmen ekspresi tidak cocok dengan balasan akhir; jatuh ke 1 segmen.")
        return [ExpressionSegment(start_char=0, end_char=len(final_reply), expression=fallback_expr)]
    return segments
