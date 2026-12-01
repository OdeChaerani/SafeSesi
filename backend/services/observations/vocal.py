"""Pengamatan vokal (Rubrik SafeSesi 2.6): laju bicara, tinggi nada, dan kekuatan suara per giliran.

Satu giliran = satu rekaman. Jeda 0,5 detik atau lebih memisahkan ujaran dan tidak dihitung dalam durasi
bicara. Tiap giliran dibandingkan dengan rata-rata mahasiswa itu sendiri dalam sesi yang sama (rata-rata
sederhana antargiliran). Nilai yang tidak layak dibiarkan kosong (bukan 0). Hasil tidak memengaruhi MITI.
Audio hanya diproses di memori dan tidak disimpan.

Keterbatasan kekuatan suara (RMS): nilainya dipengaruhi derau ruangan, mikrofon dan jarak bicara, serta
pengolahan suara di browser. Pengaturan rekaman: autoGainControl mati, echoCancellation menyala (suara klien
diputar lewat speaker), noiseSuppression menyala (bawaan). Uji awal dengan sinyal buatan 180 Hz di Edge:
di ruangan berderau noiseSuppression menurunkan RMS sekitar 18%, di ruangan tenang kurang dari 1%, dan tinggi
nada tidak berubah. Belum diuji dengan suara manusia.
"""
from __future__ import annotations

import io
import re
from statistics import fmean
from typing import Any

import av
import numpy as np
import parselmouth

from services.observations.thresholds import (
    MIN_SPEECH_S,
    MIN_SYLLABLES,
    MIN_TURNS_FOR_RATIO,
    MIN_VOICED_FRACTION,
    MIN_VOICED_S,
)

SAMPLE_RATE = 16_000
PAUSE_S = 0.5  # Rubrik 2.6 (Tao dkk., 2022)
# Rentang pencarian F0 Praat (bawaan "To Pitch").
PITCH_FLOOR_HZ, PITCH_CEILING_HZ, PITCH_STEP_S = 75.0, 600.0, 0.01

MEASURES = ("speaking_rate", "mean_pitch", "mean_energy")
RATIO_OF = {"speaking_rate": "rate_ratio", "mean_pitch": "pitch_ratio", "mean_energy": "energy_ratio"}

_DIGITS = ("nol", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan")


def spell_number(n: int) -> str:
    """Bilangan bulat dalam bahasa Indonesia (STT menulis angka sebagai digit)."""
    if n < 10:
        return _DIGITS[n]
    if n < 20:
        return {10: "sepuluh", 11: "sebelas"}.get(n) or f"{_DIGITS[n - 10]} belas"
    for size, one, name in ((1_000_000, "satu juta", "juta"), (1000, "seribu", "ribu"), (100, "seratus", "ratus"), (10, "", "puluh")):
        if n >= size:
            high, rest = divmod(n, size)
            head = one if high == 1 and one else f"{spell_number(high)} {name}"
            return f"{head} {spell_number(rest)}" if rest else head
    raise ValueError(n)


def count_syllables(text: str) -> int:
    """Suku kata bahasa Indonesia ≈ jumlah vokal; diftong ai/au/oi di akhir kata dihitung satu."""
    spoken = re.sub(r"\d+", lambda m: f" {spell_number(int(m.group()))} " if len(m.group()) <= 9 else " ", text.lower())
    total = 0
    for word in re.findall(r"[a-zé]+", spoken):
        count = len(re.findall(r"[aiueoé]", word))
        if count > 1 and word.endswith(("ai", "au", "oi")):
            count -= 1
        total += count
    return total


def speech_segments(words: list[dict[str, Any]]) -> list[tuple[float, float]]:
    """Rentang bicara (detik, relatif ke awal rekaman); kata berjarak < 0,5 detik digabung."""
    segments: list[list[float]] = []
    for w in sorted(words, key=lambda w: w["start_ms"]):
        start, end = w["start_ms"] / 1000, w["end_ms"] / 1000
        if end <= start:
            continue
        if segments and start - segments[-1][1] < PAUSE_S:
            segments[-1][1] = max(segments[-1][1], end)
        else:
            segments.append([start, end])
    return [(a, b) for a, b in segments]


def decode_audio(data: bytes) -> np.ndarray:
    """Rekaman browser (webm/opus dll.) menjadi gelombang mono 16 kHz bernilai -1..1."""
    resampler = av.AudioResampler(format="flt", layout="mono", rate=SAMPLE_RATE)
    chunks: list[np.ndarray] = []
    with av.open(io.BytesIO(data)) as container:
        for frame in container.decode(audio=0):
            chunks += [out.to_ndarray().reshape(-1) for out in resampler.resample(frame)]
    chunks += [out.to_ndarray().reshape(-1) for out in resampler.resample(None)]
    if not chunks:
        raise ValueError("Rekaman tidak memuat audio.")
    return np.concatenate(chunks).astype(np.float64)


def _unusable(note: str) -> dict[str, Any]:
    return {**dict.fromkeys(MEASURES), "usable": False, "note": note}


def measure_vocal(audio: bytes, words: list[dict[str, Any]], text: str) -> dict[str, Any]:
    """Tiga ukuran satu giliran. words = penanda waktu STT relatif ke awal rekaman."""
    segments = speech_segments(words)
    if not segments:
        return _unusable("Waktu per kata tidak tersedia.")
    wave = decode_audio(audio)
    # Hanya bagian yang benar-benar ada di audio.
    length = len(wave) / SAMPLE_RATE
    segments = [(a, min(b, length)) for a, b in segments if a < length]
    speech_s = sum(b - a for a, b in segments)
    if speech_s < MIN_SPEECH_S:
        return _unusable(f"Durasi bicara kurang dari {MIN_SPEECH_S:g} detik.")

    spoken = np.concatenate([wave[round(a * SAMPLE_RATE) : round(b * SAMPLE_RATE)] for a, b in segments])
    energy = float(np.sqrt(np.mean(spoken**2)))
    if energy <= 0:
        return _unusable("Rekaman hening.")
    notes = []

    syllables = count_syllables(text)
    rate = syllables / speech_s if syllables >= MIN_SYLLABLES else None
    if rate is None:
        notes.append(f"Laju bicara tidak dihitung: kurang dari {MIN_SYLLABLES} suku kata.")

    pitch = parselmouth.Sound(wave, sampling_frequency=SAMPLE_RATE).to_pitch(
        time_step=PITCH_STEP_S, pitch_floor=PITCH_FLOOR_HZ, pitch_ceiling=PITCH_CEILING_HZ
    )
    times = pitch.xs()
    in_speech = np.zeros(len(times), dtype=bool)
    for a, b in segments:
        in_speech |= (times >= a) & (times <= b)
    f0 = pitch.selected_array["frequency"][in_speech]
    voiced = f0[f0 > 0]  # 0 = tanpa nada; tidak ikut dirata-rata
    mean_pitch = None
    if len(voiced) * PITCH_STEP_S >= MIN_VOICED_S and len(voiced) >= MIN_VOICED_FRACTION * len(f0):
        mean_pitch = float(voiced.mean())
    else:
        notes.append("Tinggi nada tidak dihitung: bagian bernada terlalu sedikit.")

    return {
        "speaking_rate": None if rate is None else round(rate, 3),
        "mean_pitch": None if mean_pitch is None else round(mean_pitch, 3),
        "mean_energy": round(energy, 5),
        "usable": True,
        "note": " ".join(notes) or None,
    }


def session_summary(rows: list[dict[str, Any]]) -> tuple[dict[str, float | None], list[dict[str, Any]]]:
    """(rata-rata sesi, rasio per baris). Rata-rata sederhana antargiliran yang punya nilai.

    Rata-rata dan rasio kosong bila giliran bernilai kurang dari MIN_TURNS_FOR_RATIO.
    """
    averages: dict[str, float | None] = {}
    for measure in MEASURES:
        values = [float(r[measure]) for r in rows if r["usable"] and r[measure] is not None]
        averages[measure] = fmean(values) if len(values) >= MIN_TURNS_FOR_RATIO else None
    ratios = []
    for r in rows:
        ratio = {"id": r["id"]}
        for measure, name in RATIO_OF.items():
            average = averages[measure]
            ok = r["usable"] and r[measure] is not None and average
            ratio[name] = round(float(r[measure]) / average, 3) if ok else None
        ratios.append(ratio)
    return averages, ratios
