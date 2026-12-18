"""Mengambil kalimat yang sudah utuh dari JSON structured output Peran B selagi masih mengalir."""
from __future__ import annotations

import json
from typing import Any


class SentenceExtractor:
    """Pengurai bertahap untuk bentuk {"sentences": [{...}, {...}]} (ClientReplyPerSentence).

    `feed` menerima potongan teks JSON dan mengembalikan objek kalimat yang baru lengkap, berurutan.
    Objek dikenali dari kedalaman kurung, jadi urutan field di dalam kalimat tidak berpengaruh.
    """

    # Kedalaman: { pembungkus = 1, [ daftar = 2, { kalimat = 3.
    _SENTENCE_DEPTH = 3

    def __init__(self) -> None:
        self._buf: list[str] = []  # karakter yang belum selesai dipindai, mulai dari awal objek kalimat
        self._depth = 0
        self._in_string = False
        self._escaped = False
        self._collecting = False

    def feed(self, chunk: str) -> list[dict[str, Any]]:
        done: list[dict[str, Any]] = []
        for ch in chunk:
            if self._collecting:
                self._buf.append(ch)
            if self._in_string:
                if self._escaped:
                    self._escaped = False
                elif ch == "\\":
                    self._escaped = True
                elif ch == '"':
                    self._in_string = False
                continue
            if ch == '"':
                self._in_string = True
            elif ch in "{[":
                self._depth += 1
                if ch == "{" and self._depth == self._SENTENCE_DEPTH:
                    self._collecting = True
                    self._buf = [ch]
            elif ch in "}]":
                if ch == "}" and self._depth == self._SENTENCE_DEPTH and self._collecting:
                    done.append(json.loads("".join(self._buf)))
                    self._collecting = False
                    self._buf = []
                self._depth -= 1
        return done
