"""Ekspresi wajah avatar klien.

Sumber utama: label dari Peran B pada panggilan yang sama dengan ucapannya (Steenstra dkk., 2025:
Patient Response Agent menghasilkan teks dan perilaku non-verbal). Cadangan bila label kosong atau
tidak dikenal: pemetaan kata kunci dari discord_present dan emotion_type (teks bebas Peran A); urutan
menentukan prioritas untuk emosi campuran (mis. "cemas dan kesal" -> tense).

Hanya label kasar ini yang dikirim ke frontend; teks emosi dan field Client State lain tidak.
"""
from __future__ import annotations

import logging
from typing import get_args

from schemas.session import Expression

logger = logging.getLogger("safesesi.simulation.expression")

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
    text = (label or "").strip().lower()
    text = _ALIASES.get(text, text)
    if text not in EXPRESSIONS:
        logger.info("Ekspresi Peran B tidak valid (%r); memakai pemetaan emosi Client State.", label)
        return expression_for_emotion(emotion, discord_present)
    # Saat Discord aktif klien tidak tampak senang.
    if discord_present and text == "happy":
        return "tense"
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
