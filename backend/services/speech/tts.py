"""Text-to-speech ucapan klien dengan ElevenLabs, beserta cue viseme untuk lip-sync avatar.

Endpoint: https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps. Voice dipilih
dari gender persona klien (ELEVEN_LABS_VOICES di core/config.py), model dari ELEVEN_LABS_TTS_MODEL.
Waktu per huruf dari ElevenLabs dipetakan ke viseme Ready Player Me; ejaan bahasa Indonesia hampir
fonetis (satu huruf kira-kira satu bunyi), jadi pemetaan huruf cukup akurat tanpa pengenal fonem.
"""
from __future__ import annotations

import base64
import binascii
import logging
from dataclasses import dataclass, field
from typing import Any

import httpx

from core.config import ELEVEN_LABS_VOICES, Settings
from services.speech.stt import SpeechServiceError

logger = logging.getLogger("safesesi.speech")
UNAVAILABLE_MESSAGE = "Suara klien sedang bermasalah. Jawaban ditampilkan sebagai teks."
ELEVEN_LABS_TTS_URL = "https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps"
OUTPUT_FORMAT = "mp3_44100_128"

# Tag emosi ElevenLabs v3 di depan ucapan menurut ekspresi klien (netral = tanpa tag). Tag tidak diucapkan,
# tetapi ikut muncul di data waktu, jadi dibuang lagi dari situ (_without_prefix) agar subtitle dan lip-sync tetap benar.
EMOTION_TAGS = {"happy": "[happy]", "sad": "[sad]", "anxious": "[nervous]", "tense": "[frustrated]"}

# Gabungan huruf yang satu bunyi, diperiksa sebelum huruf tunggal.
_DIGRAPHS = {"ng": "viseme_nn", "ny": "viseme_nn", "kh": "viseme_kk", "sy": "viseme_SS"}
_LETTERS = {
    "a": "viseme_aa", "e": "viseme_E", "i": "viseme_I", "o": "viseme_O", "u": "viseme_U",
    "p": "viseme_PP", "b": "viseme_PP", "m": "viseme_PP",
    "f": "viseme_FF", "v": "viseme_FF",
    "t": "viseme_DD", "d": "viseme_DD",
    "k": "viseme_kk", "g": "viseme_kk", "q": "viseme_kk", "x": "viseme_kk", "h": "viseme_kk",
    "c": "viseme_CH", "j": "viseme_CH",
    "s": "viseme_SS", "z": "viseme_SS",
    "n": "viseme_nn", "l": "viseme_nn",
    "r": "viseme_RR", "w": "viseme_U", "y": "viseme_I",
}


@dataclass
class Speech:
    audio: bytes
    visemes: list[dict[str, Any]] = field(default_factory=list)  # [{"viseme", "start_ms", "end_ms"}]
    char_end_ms: list[int] = field(default_factory=list)  # waktu selesai tiap huruf teks asli, untuk subtitle


def voice_for_gender(gender: str | None, avatar_file: str | None = None) -> str:
    """Voice menurut gender persona dan kelompok usia avatar: girl/boy = suara muda, woman/man = suara tua.

    Tanpa avatar_file, avatar bawaan frontend yang berlaku (laki-laki -> man1 = tua, perempuan -> girl1 = muda),
    jadi suaranya tetap cocok dengan wajah yang tampil. shortcut: awalan nama berkas menentukan usia; avatar
    baru dengan awalan lain dianggap muda sampai ditambahkan di sini.
    """
    g = (gender or "").strip().lower()
    if g.startswith(("laki", "pria", "male")):
        key, default_old = "male", True
    elif g.startswith(("perempuan", "wanita", "female")):
        key, default_old = "female", False
    else:
        raise SpeechServiceError("Suara klien tidak tersedia. Jawaban ditampilkan sebagai teks.")
    name = (avatar_file or "").strip().lower()
    old = name.startswith(("man", "woman")) if name else default_old
    return ELEVEN_LABS_VOICES[f"{key}_old" if old else key]


def char_end_times(text: str, alignment: dict[str, Any] | None) -> list[int]:
    """Waktu selesai (ms) tiap huruf `text`; kosong bila alignment tidak cocok persis dengan teks."""
    if not alignment or "".join(alignment.get("characters") or []) != text:
        return []
    ends = alignment.get("character_end_times_seconds") or []
    return [round(e * 1000) for e in ends] if len(ends) == len(text) else []


def viseme_cues(alignment: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Waktu per huruf (detik) -> cue viseme (ms). Spasi/tanda baca = jeda (tanpa cue); cue sama yang bersambung digabung."""
    if not alignment:
        return []
    chars = [c.lower() for c in alignment.get("characters") or []]
    starts = alignment.get("character_start_times_seconds") or []
    ends = alignment.get("character_end_times_seconds") or []
    n = min(len(chars), len(starts), len(ends))
    cues: list[dict[str, Any]] = []
    i = 0
    while i < n:
        pair = "".join(chars[i:i + 2])
        if i + 1 < n and pair in _DIGRAPHS:
            viseme, last = _DIGRAPHS[pair], i + 1
        else:
            viseme, last = _LETTERS.get(chars[i]), i
        if viseme:
            start, end = round(starts[i] * 1000), round(ends[last] * 1000)
            if cues and cues[-1]["viseme"] == viseme and cues[-1]["end_ms"] >= start:
                cues[-1]["end_ms"] = end
            else:
                cues.append({"viseme": viseme, "start_ms": start, "end_ms": end})
        i = last + 1
    return cues


def _without_prefix(alignment: dict[str, Any] | None, prefix: str) -> dict[str, Any] | None:
    """Alignment tanpa `prefix` di awalnya; None bila awalnya bukan `prefix` (data waktu tidak dipakai, lip-sync memakai volume)."""
    if not alignment or not prefix:
        return alignment
    chars = alignment.get("characters") or []
    if "".join(chars[: len(prefix)]) != prefix:
        return None
    return {k: v[len(prefix):] if isinstance(v, list) else v for k, v in alignment.items()}


async def synthesize(
    text: str,
    gender: str | None,
    settings: Settings,
    client: httpx.AsyncClient | None = None,
    expression: str | None = None,
    avatar_file: str | None = None,
) -> Speech:
    if not settings.ELEVEN_LABS_API_KEY:
        logger.error("ELEVEN_LABS_API_KEY belum diatur di backend.")
        raise SpeechServiceError(UNAVAILABLE_MESSAGE)
    voice_id = voice_for_gender(gender, avatar_file)
    # Tag emosi hanya didukung model v3; model lain akan membacanya sebagai kata.
    tag = EMOTION_TAGS.get(expression or "") if settings.ELEVEN_LABS_TTS_MODEL.startswith("eleven_v3") else None
    prefix = f"{tag} " if tag else ""
    body: dict[str, str] = {"text": prefix + text, "model_id": settings.ELEVEN_LABS_TTS_MODEL}
    # Dokumentasi: language_code tidak didukung model multilingual_v2.
    if not settings.ELEVEN_LABS_TTS_MODEL.startswith("eleven_multilingual"):
        body["language_code"] = "id"

    owns_client = client is None
    client = client or httpx.AsyncClient(timeout=settings.SPEECH_TIMEOUT_S)
    try:
        resp = await client.post(
            ELEVEN_LABS_TTS_URL.format(voice_id=voice_id),
            params={"output_format": OUTPUT_FORMAT},
            headers={"xi-api-key": settings.ELEVEN_LABS_API_KEY},
            json=body,
        )
    except httpx.HTTPError as exc:
        logger.warning("Tidak dapat menghubungi ElevenLabs: %s %s", type(exc).__name__, exc)
        if isinstance(exc, httpx.TimeoutException):
            raise SpeechServiceError("Suara klien terlalu lama diproses. Jawaban ditampilkan sebagai teks.") from exc
        raise SpeechServiceError("Suara klien tidak dapat dimuat. Periksa koneksi internet; jawaban ditampilkan sebagai teks.") from exc
    finally:
        if owns_client:
            await client.aclose()
    if resp.status_code != 200:
        # Isi balasan ElevenLabs hanya untuk log; mahasiswa menerima pesan ringkas.
        logger.warning("ElevenLabs menolak permintaan suara (%s): %s", resp.status_code, resp.text[:200])
        if resp.status_code == 429:
            raise SpeechServiceError("Suara klien sedang penuh. Jawaban ditampilkan sebagai teks.")
        raise SpeechServiceError(UNAVAILABLE_MESSAGE)
    try:
        data = resp.json()
        audio = base64.b64decode(data["audio_base64"], validate=True)
    except (ValueError, KeyError, TypeError, binascii.Error) as exc:
        logger.warning("Respons ElevenLabs tidak berisi audio yang valid: %s", type(exc).__name__)
        raise SpeechServiceError(UNAVAILABLE_MESSAGE) from exc
    # Lip-sync: normalized_alignment mengikuti bunyi yang diucapkan (mis. angka dieja).
    # Subtitle: alignment mengikuti teks asli yang ditampilkan.
    return Speech(
        audio=audio,
        visemes=viseme_cues(_without_prefix(data.get("normalized_alignment") or data.get("alignment"), prefix)),
        char_end_ms=char_end_times(text, _without_prefix(data.get("alignment"), prefix)),
    )
