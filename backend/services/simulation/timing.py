"""Pengukuran dan pencatatan durasi per tahap simulasi (terminal + file JSON per sesi)."""

from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import threading
import time
from typing import Any, Iterator

timing_logger = logging.getLogger("safesesi.timing")
timing_logger.setLevel(logging.INFO)

_BACKEND_DIR = Path(__file__).resolve().parents[2]

# Tahap yang memengaruhi waktu tunggu mahasiswa sampai jawaban klien siap dikirim.
_RESPONSE_BLOCKING_STAGES = (
    "session_fetch",
    "asyncio_lock_wait",
    "db_lock_wait",
    "lock_wait",
    "preflight",
    "load",
    "greeting_check",
    "role_a",
    "state_decision",
    "role_b",
    "save",
)

_STAGE_TO_ROLE = {
    "role_a": "A",
    "state_decision": "state_decision",
    "role_b": "B",
    "state_detail": "state_detail",
    "role_c": "C",
}

_STAGE_LABELS = {
    "session_fetch": "ambil sesi",
    "asyncio_lock_wait": "antre proses",
    "db_lock_wait": "antre lock DB",
    "lock_wait": "antre lock",
    "preflight": "validasi awal",
    "load": "muat konteks DB",
    "greeting_check": "cek sapaan",
    "role_a": "Peran A (State)",
    "state_decision": "State Decision",
    "role_b": "Peran B (Responder)",
    "save": "simpan DB",
    "state_detail": "State Detail",
    "role_c": "Peran C (Notes)",
    "lock_release": "lepas lock DB",
}


class SessionJsonHandler(logging.Handler):
    """Satu file JSON per sesi: `<folder>/<dev|prod>/sesi_<id>.json`, berisi semua event timing sesi itu."""

    def __init__(self, root: Path, env: str) -> None:
        super().__init__()
        self._dir = root / env
        self._env = env
        self._file_lock = threading.Lock()

    def emit(self, record: logging.LogRecord) -> None:
        timing = getattr(record, "timing", None)
        session_id = timing.get("session_id") if timing else None
        if session_id is None:
            return
        path = self._dir / f"sesi_{session_id}.json"
        event = {"ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds"), **timing}
        try:
            with self._file_lock:
                self._dir.mkdir(parents=True, exist_ok=True)
                doc = {"session_id": session_id, "env": self._env, "events": []}
                if path.exists():
                    try:
                        doc = json.loads(path.read_text(encoding="utf-8"))
                    except ValueError:  # file rusak (mis. proses mati saat menulis): mulai ulang, jangan gagalkan giliran
                        pass
                doc["events"].append(event)
                tmp = path.with_suffix(".json.tmp")
                tmp.write_text(json.dumps(doc, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
                os.replace(tmp, path)
        except Exception:
            self.handleError(record)


_file_handler: SessionJsonHandler | None = None


def close_timing_file_log() -> None:
    """Melepas dan menutup file handler timing aktif bila ada."""
    global _file_handler
    if _file_handler is not None:
        timing_logger.removeHandler(_file_handler)
        try:
            _file_handler.close()
        finally:
            _file_handler = None


def configure_timing_file_log(log_dir: str | None, env: str = "dev") -> Path | None:
    """Mengaktifkan log JSON per sesi di `log_dir/<env>` (relatif terhadap backend/). Kosong = nonaktif."""
    global _file_handler
    close_timing_file_log()
    if not isinstance(log_dir, str) or not log_dir.strip():
        return None
    root = Path(log_dir.strip())
    if not root.is_absolute():
        root = _BACKEND_DIR / root
    _file_handler = SessionJsonHandler(root.resolve(), env)
    _file_handler.setLevel(logging.INFO)
    timing_logger.addHandler(_file_handler)
    return root.resolve() / env


def _ms(seconds: float) -> float:
    return round(seconds * 1000, 1)


def _fmt_dur(ms: float) -> str:
    return f"{ms / 1000:.2f}s" if ms >= 1000 else f"{ms:.1f}ms"


def _find_bottleneck(stages: dict[str, float], candidates: tuple[str, ...], total_ms: float) -> dict[str, Any] | None:
    pool = {k: v for k, v in stages.items() if k in candidates}
    # Hindari duplikasi lock_wait jika rincian asyncio_lock_wait/db_lock_wait sudah ada.
    if "asyncio_lock_wait" in pool or "db_lock_wait" in pool:
        pool.pop("lock_wait", None)
    if not pool:
        return None
    stage, ms = max(pool.items(), key=lambda item: item[1])
    denom = total_ms if total_ms > 0 else sum(pool.values())
    pct = round((ms / denom) * 100, 1) if denom > 0 else 0.0
    return {"stage": stage, "label": _STAGE_LABELS.get(stage, stage), "ms": ms, "pct": pct}


class TurnTimings:
    """Mengumpulkan durasi tahap & sub-tahap (ms) satu giliran simulasi.

    Menghasilkan data lengkap untuk JSONL dan ringkasan terperinci untuk terminal agar langsung
    terlihat proses mana yang paling lama (antre lock, muat DB, Peran A/Decision, Peran B,
    simpan DB, atau Peran C/Detail di background).
    """

    def __init__(
        self,
        *,
        endpoint_start: float | None = None,
        pre_stages: dict[str, float] | None = None,
    ) -> None:
        self._start = time.perf_counter()
        self._endpoint_start = endpoint_start
        self.stages: dict[str, float] = dict(pre_stages or {})
        if "lock_wait" not in self.stages and (
            "asyncio_lock_wait" in self.stages or "db_lock_wait" in self.stages
        ):
            self.stages["lock_wait"] = round(
                self.stages.get("asyncio_lock_wait", 0.0) + self.stages.get("db_lock_wait", 0.0), 1
            )
        self.sub_stages: dict[str, dict[str, float]] = {}
        self.response_ms: float | None = None
        self.endpoint_response_ms: float | None = None
        self.tokens: dict[str, dict[str, int]] = {}
        self.llm_meta: dict[str, dict[str, Any]] = {}

    @contextmanager
    def stage(self, name: str) -> Iterator[None]:
        t0 = time.perf_counter()
        try:
            yield
        finally:
            self.stages[name] = _ms(time.perf_counter() - t0)

    @contextmanager
    def sub_stage(self, parent: str, name: str) -> Iterator[None]:
        t0 = time.perf_counter()
        try:
            yield
        finally:
            self.record_sub_stage(parent, name, _ms(time.perf_counter() - t0))

    def record_stage(self, name: str, ms: float) -> None:
        self.stages[name] = round(ms, 1)

    def record_sub_stage(self, parent: str, name: str, ms: float) -> None:
        self.sub_stages.setdefault(parent, {})[name] = round(ms, 1)

    def mark_response_ready(self) -> None:
        now = time.perf_counter()
        self.response_ms = _ms(now - self._start)
        if self._endpoint_start is not None:
            self.endpoint_response_ms = _ms(now - self._endpoint_start)

    def build_record(
        self,
        session_id: int,
        turn_no: int | None,
        *,
        event: str = "turn_timing",
        **extra: Any,
    ) -> dict[str, Any]:
        now = time.perf_counter()
        total_ms = _ms(now - self._start)
        response_ms = self.response_ms if self.response_ms is not None else total_ms
        endpoint_ms = (
            self.endpoint_response_ms
            if self.endpoint_response_ms is not None
            else (_ms(now - self._endpoint_start) if self._endpoint_start is not None else None)
        )
        bottleneck_denom = endpoint_ms if endpoint_ms is not None else response_ms
        bottleneck = _find_bottleneck(self.stages, _RESPONSE_BLOCKING_STAGES, bottleneck_denom)
        record: dict[str, Any] = {
            "event": event,
            "session_id": session_id,
            "turn_no": turn_no,
            **{f"{name}_ms": ms for name, ms in self.stages.items()},
            "stages": dict(self.stages),
            "sub_stages": {k: dict(v) for k, v in self.sub_stages.items()},
            "response_ms": response_ms,
            "total_ms": total_ms,
            "bottleneck": bottleneck,
            "tokens": self.tokens,
            "llm_meta": self.llm_meta,
            **extra,
        }
        if endpoint_ms is not None:
            record["endpoint_response_ms"] = endpoint_ms
        return record

    def emit_response_ready(self, session_id: int, turn_no: int | None, **extra: Any) -> dict[str, Any]:
        """Dipanggil segera saat respons klien siap dikirim (khususnya saat Peran C berjalan di background)."""
        record = self.build_record(
            session_id,
            turn_no,
            event="turn_response",
            path="substantive_response",
            **extra,
        )
        timing_logger.info(format_timing(record), extra={"timing": record})
        return record

    def emit(self, session_id: int, turn_no: int | None, **extra: Any) -> dict[str, Any]:
        record = self.build_record(session_id, turn_no, event="turn_timing", **extra)
        timing_logger.info(format_timing(record), extra={"timing": record})
        return record


def _format_llm_details(record: dict[str, Any], stage: str) -> str:
    role = _STAGE_TO_ROLE.get(stage)
    if not role:
        return ""
    parts: list[str] = []
    meta = (record.get("llm_meta") or {}).get(role) or {}
    tok = (record.get("tokens") or {}).get(role) or {}
    if meta:
        budget = "default" if meta.get("thinking_budget") is None else str(meta.get("thinking_budget"))
        parts.append(f"llm={_fmt_dur(meta.get('llm_ms', 0.0))}")
        parts.append(f"model={meta.get('model')}")
        parts.append(f"budget={budget}")
        attempts = meta.get("attempts", 0)
        errors = meta.get("errors", 0)
        if attempts:
            parts.append(f"percobaan={attempts}" + (f" (gagal={errors})" if errors else ""))
    if tok:
        parts.append(
            f"tok={tok.get('input', 0)}in/{tok.get('output', 0)}out/{tok.get('thoughts', 0)}think/{tok.get('cached', 0)}cached"
        )
    return ", ".join(parts)


def format_timing(record: dict[str, Any]) -> str:
    """Format log multi-baris yang mudah dibaca manusia untuk terminal."""
    event = record.get("event")
    stages: dict[str, float] = record.get("stages") or {}
    sub_stages: dict[str, dict[str, float]] = record.get("sub_stages") or {}
    mode = record.get("state_update_mode") or record.get("path") or "-"
    notes_mode = record.get("notes_mode")
    tag = f"{mode} | {notes_mode}" if notes_mode else str(mode)

    endpoint_ms = record.get("endpoint_response_ms")
    resp_part = f"respons={_fmt_dur(record['response_ms'])}"
    if endpoint_ms is not None:
        resp_part += f" (http={_fmt_dur(endpoint_ms)})"

    bn = record.get("bottleneck")
    bn_part = f" | paling lama: {bn['label']} ({_fmt_dur(bn['ms'])}, {bn['pct']}%)" if bn else ""

    if event == "turn_timing" and notes_mode == "background":
        statuses = ", ".join(
            f"{label}={record[key]}"
            for key, label in (("notes_status", "notes"), ("detail_status", "detail"))
            if key in record
        )
        header = (
            f"[TIMING] Giliran #{record.get('turn_no')} Sesi #{record.get('session_id')} [background selesai] "
            f"total={_fmt_dur(record['total_ms'])} ({resp_part})"
            + (f" | {statuses}" if statuses else "")
        )
        lines = [header]
        for st in ("state_detail", "role_c", "lock_release"):
            if st not in stages:
                continue
            detail_bits: list[str] = []
            subs = sub_stages.get(st)
            if subs:
                detail_bits.append(", ".join(f"{k}={_fmt_dur(v)}" for k, v in subs.items()))
            llm_info = _format_llm_details(record, st)
            if llm_info:
                detail_bits.append(llm_info)
            suffix = f": {'; '.join(detail_bits)}" if detail_bits else ""
            lines.append(f"  - {_STAGE_LABELS.get(st, st)} ({_fmt_dur(stages[st])}){suffix}")
        return "\n".join(lines)

    status = record.get("status")
    status_part = f" | status={status}" if status and status != "ok" else ""
    if record.get("failed_stage"):
        status_part += f" di {record['failed_stage']}"
    if record.get("error"):
        status_part += f" ({record['error']})"

    if event == "turn_response":
        header = f"[TIMING] Giliran #{record.get('turn_no')} Sesi #{record.get('session_id')} [{tag}] {resp_part}{bn_part}"
    else:
        header = (
            f"[TIMING] Giliran #{record.get('turn_no')} Sesi #{record.get('session_id')} [{tag}] "
            f"{resp_part}, total={_fmt_dur(record['total_ms'])}{bn_part}{status_part}"
        )
    lines = [header]

    pre_keys = [k for k in ("session_fetch", "asyncio_lock_wait", "db_lock_wait", "lock_wait", "preflight") if k in stages]
    if pre_keys:
        # Jika ada rincian lock, skip lock_wait agar tidak berulang.
        if "asyncio_lock_wait" in pre_keys or "db_lock_wait" in pre_keys:
            pre_keys = [k for k in pre_keys if k != "lock_wait"]
        pre_str = ", ".join(f"{_STAGE_LABELS.get(k, k)}={_fmt_dur(stages[k])}" for k in pre_keys)
        lines.append(f"  - antre/validasi: {pre_str}")

    for st in ("load", "greeting_check", "role_a", "state_decision", "role_b", "save", "state_detail", "role_c"):
        if st not in stages:
            continue
        detail_bits = []
        subs = sub_stages.get(st)
        if subs:
            detail_bits.append(", ".join(f"{k}={_fmt_dur(v)}" for k, v in subs.items()))
        llm_info = _format_llm_details(record, st)
        if llm_info:
            detail_bits.append(llm_info)
        if st == "role_b" and "reply_words" in record:
            detail_bits.append(f"reply={record['reply_words']}kata/{record.get('reply_chars', 0)}kar")
        suffix = f": {'; '.join(detail_bits)}" if detail_bits else ""
        lines.append(f"  - {_STAGE_LABELS.get(st, st)} ({_fmt_dur(stages[st])}){suffix}")

    if notes_mode == "inline":
        statuses = ", ".join(
            f"{label}={record[key]}"
            for key, label in (("notes_status", "notes"), ("detail_status", "detail"))
            if key in record
        )
        if statuses:
            lines.append(f"  - status inline: {statuses}")

    return "\n".join(lines)


def format_speech_timing(record: dict[str, Any]) -> str:
    kind = str(record.get("kind") or record.get("event", "speech")).upper()
    session_id = record.get("session_id")
    total_ms = record.get("total_ms", 0.0)
    stages: dict[str, float] = record.get("stages") or {}
    bn = record.get("bottleneck")
    bn_part = f" | paling lama: {bn['stage']} ({_fmt_dur(bn['ms'])}, {bn['pct']}%)" if bn else ""
    turn_part = f" Turn #{record['turn_no']}" if record.get("turn_no") is not None else ""
    header = f"[TIMING] {kind} Sesi #{session_id}{turn_part} total={_fmt_dur(total_ms)}{bn_part}"

    meta_keys = [k for k in ("chars", "audio_kb", "words", "status", "error") if k in record and record[k] is not None]
    meta_str = ", ".join(f"{k}={record[k]}" for k in meta_keys)
    stage_str = ", ".join(f"{k}={_fmt_dur(v)}" for k, v in stages.items())
    detail_parts = [p for p in (stage_str, meta_str) if p]
    if not detail_parts:
        return header
    return f"{header}\n  - {' | '.join(detail_parts)}"


def log_speech_timing(
    kind: str,
    session_id: int,
    duration_ms: float,
    *,
    stages: dict[str, float] | None = None,
    **extra: Any,
) -> dict[str, Any]:
    """Catat timing endpoint suara (STT / STT preview / TTS / vocal) beserta rincian tahapnya."""
    stage_map = dict(stages or {})
    bottleneck = _find_bottleneck(stage_map, tuple(stage_map.keys()), duration_ms) if stage_map else None
    record: dict[str, Any] = {
        "event": f"{kind}_timing",
        "kind": kind,
        "session_id": session_id,
        f"{kind}_ms": duration_ms,
        "total_ms": duration_ms,
        "stages": stage_map,
        "bottleneck": bottleneck,
        **extra,
    }
    timing_logger.info(format_speech_timing(record), extra={"timing": record})
    return record


def log_stream_timing(session_id: int, turn_no: int | None, **ms: float | None) -> dict[str, Any]:
    """Waktu (ms sejak pesan diterima) kalimat pertama keluar dari Peran B, suara pertamanya siap, dan balasan akhir."""
    record: dict[str, Any] = {"event": "stream_timing", "session_id": session_id, "turn_no": turn_no, **ms}
    parts = ", ".join(f"{k}={_fmt_dur(v)}" for k, v in ms.items() if v is not None)
    timing_logger.info(f"[TIMING] Aliran Sesi #{session_id} Giliran #{turn_no}: {parts}", extra={"timing": record})
    return record


def log_voice_failure(session_id: int, reason: str, turn_no: int | None, context_state: str | None) -> dict[str, Any]:
    """Suara klien gagal atau tidak diputar di browser (dilaporkan frontend). Hanya kode alasan, tanpa isi percakapan."""
    record: dict[str, Any] = {
        "event": "voice_playback_failure",
        "session_id": session_id,
        "turn_no": turn_no,
        "reason": reason,
        "context_state": context_state,
    }
    timing_logger.info(
        f"[TIMING] Suara klien tidak diputar Sesi #{session_id} Giliran #{turn_no}: alasan={reason}, audio_context={context_state}",
        extra={"timing": record},
    )
    return record


def log_turn_lock_timeout(session_id: int, **stages: float) -> dict[str, Any]:
    """Catat kasus gagal memperoleh lock giliran (HTTP 409) agar antrean yang macet terpantau."""
    total_ms = round(sum(stages.values()), 1)
    record: dict[str, Any] = {
        "event": "turn_lock_timeout",
        "session_id": session_id,
        "stages": dict(stages),
        "total_ms": total_ms,
        "status": "lock_timeout",
    }
    detail = ", ".join(f"{k}={_fmt_dur(v)}" for k, v in stages.items())
    timing_logger.warning(
        f"[TIMING] Giliran Sesi #{session_id} DITOLAK (lock timeout) total={_fmt_dur(total_ms)} | {detail}",
        extra={"timing": record},
    )
    return record
