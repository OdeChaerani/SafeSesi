"""Sinyal bahwa percakapan menuju akhir, untuk menyarankan mahasiswa mengakhiri sesi.

Hanya saran ke antarmuka: sesi tidak ditutup di sini. Deterministik (kata kunci), tanpa LLM dan tanpa
memengaruhi jawaban klien. Kata ambigu seperti "terima kasih" saja tidak cukup, karena sering muncul di
tengah sesi.
"""

from __future__ import annotations

import re

from services.simulation.intent import normalize_text

# Perpisahan klien yang cukup jelas, berlaku sendiri.
_CLIENT_FAREWELL = re.compile(r"\b(sampai jumpa|sampai (ketemu|bertemu) lagi|pamit|dadah|daah|selamat tinggal)\b")
_THANKS = re.compile(r"\b(terima ?kasih|makasih)\b")
# Konselor sedang menutup pertemuan; baru berarti bila klien juga berterima kasih.
_COUNSELOR_CLOSING = re.compile(
    r"\b(kita (akhiri|sudahi|tutup)|(sesi|pertemuan) (ini )?(kita )?(akhiri|sudahi)|cukup sampai (di )?sini"
    r"|sampai (di )?sini (dulu|saja)|sampai jumpa|sampai (ketemu|bertemu) lagi"
    r"|terima ?kasih (sudah|telah|atas) (bercerita|meluangkan|berbagi|mau)|sebelum (kita )?(menutup|mengakhiri))\b"
)


def suggests_end(counselor_utterance: str, client_reply: str) -> bool:
    """True bila giliran ini tampak penutup: klien berpamitan, atau berterima kasih saat konselor menutup."""
    reply = normalize_text(client_reply)
    if _CLIENT_FAREWELL.search(reply):
        return True
    return bool(_THANKS.search(reply) and _COUNSELOR_CLOSING.search(normalize_text(counselor_utterance)))
