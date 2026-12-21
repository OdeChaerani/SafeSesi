"""Konteks sesi lanjutan (mode continue) untuk prompt Peran A dan B.

Hanya fakta dari sesi induk langsung: transkrip dan state akhirnya. Tidak ada peristiwa antar-sesi
karangan. Mode new dan repeat tidak punya PreviousSession (None), jadi prompt mereka tidak berubah.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

# Giliran konselor pertama di sesi lanjutan yang tidak boleh berakhir dengan klien pergi, agar hubungan sempat
# diperbaiki (BRD: Discord berlangsung "hingga hubungan membaik"). Angkanya adaptasi SafeSesi, bukan dari BRD/MITI.
CONTINUATION_GRACE_TURNS = 3


@dataclass(frozen=True)
class PreviousSession:
    turns: list[dict[str, Any]]  # transkrip sesi induk langsung, berurutan
    emotion_type: str | None  # state akhir induk = baris salinan awal client_state_log sesi ini
    emotion_cause: str | None
    first_turn: bool  # belum ada giliran klien di sesi berjalan
    grace: bool = False  # giliran ini masih dalam CONTINUATION_GRACE_TURNS


def turns_json(turns: list[dict[str, Any]]) -> str:
    return json.dumps(
        [{"speaker": t.get("speaker"), "content": t.get("content")} for t in turns],
        indent=2, ensure_ascii=False, default=str,
    )


def previous_session_block(previous: PreviousSession | None, limit: int) -> str:
    """Blok berlabel untuk Peran B: pesan terbaru sesi induk (paling banyak limit), terpisah dari riwayat berjalan."""
    if previous is None:
        return ""
    shown = previous.turns[-limit:]
    cut = f" (menampilkan {len(shown)} pesan terakhir dari {len(previous.turns)})" if len(shown) < len(previous.turns) else ""
    return (
        f"### Sesi Sebelumnya (sesi induk yang sudah selesai{cut}; bukan bagian dari percakapan sesi ini):\n"
        f"{turns_json(shown)}\n\n"
    )


def marker_for_b(previous: PreviousSession | None) -> str:
    """Penanda faktual untuk Peran B (tanpa instruksi emosi). Selama grace: ditambah larangan berpamitan."""
    if previous is None:
        return ""
    stay = (
        " Anda memilih datang ke sesi ini, jadi pada giliran ini jangan pamit atau mengakhiri sesi, sekalipun di sesi "
        "sebelumnya Anda mengakhirinya. Datang bukan berarti sudah memaafkan: bila sesi sebelumnya berakhir tidak enak, "
        "permintaan maaf saja belum cukup. Tetap jaga jarak, jawab pendek dan datar, jangan berterima kasih atau "
        "menyatakan siap bercerita, sampai konselor beberapa kali menunjukkan bahwa ia memahami perasaan Anda."
        if previous.grace
        else ""
    )
    return (
        "\nIni sesi lanjutan: ada jeda sejak sesi sebelumnya, dan transkrip sesi sebelumnya ada pada bagian "
        "\"Sesi Sebelumnya\" di bawah."
        " Bila ditanya soal pertemuan sebelumnya, sebut hanya yang benar-benar ada di transkrip atau catatan topik. "
        "Kalau belum ada yang dibahas, katakan apa adanya (termasuk bila waktu itu hanya ada ketegangan); "
        "jangan mengarang pembahasan."
        + stay
    )


def marker_for_a(previous: PreviousSession | None) -> str:
    """Penanda untuk Peran A. Instruksi carry-over emosi hanya di giliran pertama; sesudahnya state sudah ada di log."""
    if previous is None:
        return ""
    text = "Ini sesi lanjutan; ada jeda sejak sesi sebelumnya."
    if previous.first_turn:
        text += (
            f" Di akhir sesi sebelumnya emosi klien: {previous.emotion_type or '-'} "
            f"(penyebab: {previous.emotion_cause or '-'}). Emosi awal sesi ini mengikuti keadaan itu "
            "kecuali ucapan pembuka konselor memberi alasan untuk berubah."
        )
    return f"### Sesi Lanjutan:\n{text}\n\n"
