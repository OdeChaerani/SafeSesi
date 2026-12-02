"""Pengamatan ekspresi wajah mahasiswa (Rubrik 2.6, BRD 6.1.4 G).

Prediksi dibuat di browser (EmotiEffLib enet_b2_7 + MediaPipe BlazeFace); server hanya menerima label, peluang
7 kelas, keyakinan pendeteksi, jumlah wajah, waktu, dan alasan frame tidak layak. Tidak ada gambar. Hasil
berupa prediksi tampilan wajah, bukan kepastian emosi, dan tidak memengaruhi skor MITI.
"""
from __future__ import annotations

from collections import Counter
from typing import Any, Literal

from services.observations.thresholds import MIN_USABLE_FRAMES_PER_TURN

# Enum database facial_expression; urutan tampilan menurut BRD.
EXPRESSIONS = ("neutral", "happy", "sad", "angry", "disgust", "fear", "surprise")
Expression = Literal["neutral", "happy", "sad", "angry", "disgust", "fear", "surprise"]
# Alasan frame tidak layak (kosakata tetap; tidak ada teks bebas dari browser).
UNUSABLE_REASONS = ("no_face", "low_confidence", "face_too_small")
UnusableReason = Literal["no_face", "low_confidence", "face_too_small"]


def summarize_face(frames: list[dict[str, Any]], turns: list[dict[str, Any]]) -> dict[str, Any]:
    """Ringkasan per giliran. Frame masuk ke giliran terakhir yang awalnya <= waktu frame.

    Giliran konselor mencakup saat mahasiswa berbicara; giliran klien mencakup saat mahasiswa mendengarkan
    (awal giliran klien = saat jawabannya siap). Giliran dengan kurang dari MIN_USABLE_FRAMES_PER_TURN frame
    layak diberi keterangan "data tidak cukup", bukan label.
    """
    ordered = sorted(turns, key=lambda t: t["start_ms"])
    per_turn: dict[int, list[dict[str, Any]]] = {}
    before_first = 0
    for frame in sorted(frames, key=lambda f: f["time_ms"]):
        turn = next((t for t in reversed(ordered) if t["start_ms"] <= frame["time_ms"]), None)
        if turn is None:
            before_first += 1
        else:
            per_turn.setdefault(turn["turn_no"], []).append(frame)

    rows = []
    for turn in sorted(turns, key=lambda t: t["turn_no"]):
        group = per_turn.get(turn["turn_no"])
        if not group:
            continue
        usable = [f for f in group if f["usable"]]
        row: dict[str, Any] = {
            "turn_no": turn["turn_no"],
            "speaker": turn["speaker"],
            "start_ms": min(f["time_ms"] for f in group),
            "frames": len(group),
            "usable_frames": len(usable),
            "unusable_reasons": dict(Counter(f["note"] for f in group if not f["usable"] and f["note"])),
            "multiple_faces": any((f["face_count"] or 0) > 1 for f in group),
            "enough": len(usable) >= MIN_USABLE_FRAMES_PER_TURN,
            "expression": None,
            "score": None,
            "scores": None,
            "frame_expressions": None,
        }
        if row["enough"]:
            mean = {e: sum(f["scores"][e] for f in usable) / len(usable) for e in EXPRESSIONS}
            top = max(EXPRESSIONS, key=lambda e: mean[e])
            row.update(
                expression=top,
                score=round(mean[top], 4),
                scores={e: round(v, 4) for e, v in mean.items()},
                frame_expressions=dict(Counter(f["expression"] for f in usable)),
            )
        rows.append(row)

    unusable = sum(1 for f in frames if not f["usable"])
    return {
        "turns": rows,
        "frames_total": len(frames),
        "frames_unusable": unusable,
        "frames_before_first_turn": before_first,
        # Dicatat untuk memvalidasi ambang kelayakan saat uji nyata.
        "unusable_fraction": round(unusable / len(frames), 4) if frames else None,
    }
