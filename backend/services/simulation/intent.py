"""Maksud ucapan secara deterministik (kata kunci, tanpa LLM): sapaan pembuka dan sinyal penutup sesi."""

from __future__ import annotations

import re


def normalize_text(text: str) -> str:
    """Membersihkan teks dan normalisasi spasi."""
    cleaned = re.sub(r"[^\w\s]", " ", text.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def classify_greeting(text: str) -> bool:
    """Mendeteksi apakah ucapan konselor merupakan sapaan pembuka/basa-basi standar tanpa substansi konseling."""
    norm = normalize_text(text)
    words = norm.split()
    if not words:
        return False

    # Jika ucapan konselor terlalu panjang, kemungkinan sudah masuk ke substansi kasus
    if len(words) > 10:
        return False

    # Pola sapaan pembuka umum
    greeting_patterns = [
        r"^(halo|hai|hi|hey)\b",
        r"^selamat (pagi|siang|sore|malam)\b",
        r"^assalamu ?[\w]*\b",
        r"^(apa kabar|bagaimana kabarnya|gimana kabarnya)\b",
    ]
    return any(re.search(pat, norm) for pat in greeting_patterns)


def generate_greeting_response(client_name: str = "klien") -> str:
    """Menghasilkan respon sapaan sopan klien virtual tanpa memanggil LLM."""
    clean_name = client_name.split()[0] if client_name else "Klien"
    return f"Halo, selamat pagi. Saya {clean_name}. Terima kasih sudah meluangkan waktu untuk mengobrol dengan saya."


# --- Sinyal penutup ---
# Hanya saran ke antarmuka: sesi tidak ditutup di sini. Kata ambigu seperti "terima kasih" saja tidak
# cukup, karena sering muncul di tengah sesi.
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
