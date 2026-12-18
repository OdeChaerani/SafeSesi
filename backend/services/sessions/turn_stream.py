"""Giliran beraliran: kalimat balasan klien dan suaranya dikirim selagi Peran B masih menulis.

send_turn berjalan di tugas sendiri, jadi giliran tetap tersimpan dan lock dilepas walau mahasiswa menutup
tab di tengah aliran. Tiap kalimat yang diteruskan Peran B langsung disintesis ElevenLabs di tugas terpisah;
aliran mengirim hasilnya berurutan sebagai baris JSON (NDJSON):

  {"type": "sentence", "index", "text", "expression", "audio_base64", "visemes", "char_end_ms"}
      (atau "audio_error" sebagai ganti audio bila sintesis gagal; teks tetap dikirim)
  {"type": "final", ...TurnResponse, "voice_mismatch": bool}   balasan akhir yang disimpan
  {"type": "error", "status", "detail"}                        gagal setelah aliran dimulai

Galat sebelum kalimat pertama (sesi tidak valid, lock, LLM gagal) tetap berupa respons HTTP biasa.
"""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import time
from typing import Any, AsyncIterator

import asyncpg

from core.config import Settings, get_settings
from core.errors import FieldError
from repositories.sessions import get_session_by_id
from schemas.session import CreateTurnRequest
from services.sessions.turns import send_turn
from services.simulation.timing import log_speech_timing, log_stream_timing
from services.simulation.turn_lock import spawn_background
from services.speech.stt import SpeechServiceError
from services.speech.tts import UNAVAILABLE_MESSAGE, Speech, synthesize

logger = logging.getLogger("safesesi.sessions.turn_stream")

_FAIL_MESSAGE = "Klien virtual sedang tidak bisa menjawab. Pesan belum terkirim, coba kirim ulang sebentar lagi."


def _line(event: dict[str, Any]) -> bytes:
    return (json.dumps(event, ensure_ascii=False) + "\n").encode("utf-8")


class _Voice:
    """Sintesis suara klien untuk satu giliran; suara dan gender mengikuti persona pada snapshot sesi."""

    def __init__(self, session: dict[str, Any], settings: Settings) -> None:
        snapshot = session.get("scenario_snapshot") or {}
        if isinstance(snapshot, str):
            snapshot = json.loads(snapshot)
        persona = snapshot.get("persona") or {}
        self.session_id: int = session["id"]
        self.gender: str | None = persona.get("gender")
        self.avatar_file: str | None = persona.get("avatar_file")
        self.settings = settings

    async def synthesize(self, text: str, expression: str, index: int) -> tuple[Speech | None, str | None]:
        """(suara, None) bila berhasil, (None, pesan untuk mahasiswa) bila gagal: teks tetap ditampilkan."""
        t_start = time.perf_counter()
        status = "ok"
        try:
            speech = await synthesize(
                text, self.gender, self.settings, expression=expression, avatar_file=self.avatar_file
            )
            return speech, None
        except SpeechServiceError as exc:
            status = "error"
            return None, str(exc)
        except Exception:
            status = "error"
            logger.exception("Sintesis suara kalimat #%s sesi #%s gagal tak terduga", index, self.session_id)
            return None, UNAVAILABLE_MESSAGE
        finally:
            ms = round((time.perf_counter() - t_start) * 1000, 1)
            log_speech_timing(
                "tts", self.session_id, ms, stages={"tts_api": ms}, chunk=index, chars=len(text), status=status
            )


def _sentence_event(index: int, text: str, expression: str, speech: Speech | None, error: str | None) -> dict[str, Any]:
    event: dict[str, Any] = {"type": "sentence", "index": index, "text": text, "expression": expression}
    if speech is None:
        event["audio_error"] = error
    else:
        event["audio_base64"] = base64.b64encode(speech.audio).decode("ascii")
        event["visemes"] = speech.visemes
        event["char_end_ms"] = speech.char_end_ms
    return event


def _log_marks(session_id: int, turn_no: int, marks: dict[str, float]) -> None:
    t0 = marks["start"]
    ms = {k: round((marks[k] - t0) * 1000, 1) if k in marks else None for k in ("first_sentence", "first_audio", "final")}
    log_stream_timing(session_id, turn_no, **ms)


def _error_event(exc: BaseException) -> dict[str, Any]:
    if isinstance(exc, FieldError):
        return {"type": "error", "status": exc.status_code, "detail": exc.message}
    logger.error("Giliran beraliran gagal tak terduga", exc_info=exc)
    return {"type": "error", "status": 500, "detail": _FAIL_MESSAGE}


async def _finish(response: Any, spoken: list[str], voice: _Voice, marks: dict[str, float]) -> AsyncIterator[bytes]:
    """Sisa balasan yang belum diteruskan (mis. mode single, atau kalimat yang dihentikan penjaga) disintesis di sini."""
    content: str = response.content
    spoken_text = " ".join(spoken)
    mismatch = False
    tail = ""
    if not spoken:
        tail = content
    elif content.startswith(spoken_text):
        tail = content[len(spoken_text):].strip()
    else:
        mismatch = True
        logger.warning("Kalimat yang sudah dikirim bukan awalan balasan akhir (sesi #%s); mahasiswa diminta memakai teks.", voice.session_id)
    if tail:
        segments = response.expression_segments
        expression = (segments[-1] if spoken else segments[0]).expression if segments else response.expression
        index = len(spoken)
        speech, error = await voice.synthesize(tail, expression, index)
        yield _line(_sentence_event(index, tail, expression, speech, error))
    _log_marks(voice.session_id, response.turn_no, marks)
    yield _line({"type": "final", **response.model_dump(mode="json"), "voice_mismatch": mismatch})


async def _events(
    first: tuple, queue: asyncio.Queue, tts_tasks: list[asyncio.Task], voice: _Voice, marks: dict[str, float]
) -> AsyncIterator[bytes]:
    item = first
    spoken: list[str] = []
    try:
        while True:
            kind = item[0]
            if kind == "sentence":
                _, index, text, expression, task = item
                speech, error = await task
                spoken.append(text)
                marks.setdefault("first_audio", time.perf_counter())
                yield _line(_sentence_event(index, text, expression, speech, error))
            elif kind == "done":
                marks["final"] = time.perf_counter()
                async for line in _finish(item[1], spoken, voice, marks):
                    yield line
                return
            else:
                yield _line(_error_event(item[1]))
                return
            item = await queue.get()
    finally:
        for task in tts_tasks:
            if not task.done():
                task.cancel()


async def open_turn_stream(
    pool: asyncpg.Pool | None, session_id: int, user: dict[str, Any], payload: CreateTurnRequest
) -> AsyncIterator[bytes]:
    """Memulai giliran dan menunggu peristiwa pertamanya; galat sebelum itu dilempar agar menjadi respons HTTP biasa."""
    if pool is None:
        raise FieldError("Layanan sedang tidak tersedia. Coba lagi sebentar lagi.", 503)
    async with pool.acquire() as conn:
        session = await get_session_by_id(conn, session_id)
    if not session:
        raise FieldError("Sesi tidak ditemukan.", 404)
    voice = _Voice(session, get_settings())

    queue: asyncio.Queue = asyncio.Queue()
    tts_tasks: list[asyncio.Task] = []
    marks: dict[str, float] = {"start": time.perf_counter()}

    def on_sentence(text: str, expression: str, index: int) -> None:
        marks.setdefault("first_sentence", time.perf_counter())
        task = asyncio.get_running_loop().create_task(voice.synthesize(text, expression, index))
        tts_tasks.append(task)
        queue.put_nowait(("sentence", index, text, expression, task))

    async def run() -> None:
        try:
            async with pool.acquire() as conn:  # koneksi sendiri: tidak bergantung pada masa hidup respons
                response = await send_turn(conn, session_id, user, payload, on_sentence=on_sentence)
            queue.put_nowait(("done", response))
        except Exception as exc:
            queue.put_nowait(("fail", exc))

    spawn_background(run(), name=f"turn-stream-{session_id}")
    first = await queue.get()
    if first[0] == "fail":
        raise first[1]
    return _events(first, queue, tts_tasks, voice, marks)
