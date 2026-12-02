"""Replay berpasangan Peran B (Client Responder): versi acuan (git) vs versi di working tree.

MEMANGGIL GEMINI SUNGGUHAN (2 panggilan per giliran), kecuali --dry-run.

Tiap giliran memakai ucapan konselor, riwayat, catatan pembahasan, dan Client State dari dokumen
Ilustrasi (bukan hasil model), jadi yang berbeda hanya Peran B. Urutan acuan/baru diselang-seling
agar jeda jaringan adil. Yang diukur: durasi panggilan, token keluaran dan thinking, panjang balasan,
serta label ekspresi (mentah dan sesudah aturan kode). Balasan kedua versi ditulis berdampingan
untuk dibandingkan gayanya.

Pemakaian (dari root repo):
  backend/venv/Scripts/python backend/evals/scripts/replay_responder.py --dry-run
  backend/venv/Scripts/python backend/evals/scripts/replay_responder.py
  backend/venv/Scripts/python backend/evals/scripts/replay_responder.py --sessions SS-NAD-01-S01 SS-HEN-01-S01 --pause-s 6
"""

from __future__ import annotations

import argparse
import asyncio
import json
import statistics
import subprocess
import sys
import time
import types
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_DIR = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

FIXTURE = BACKEND_DIR / "evals" / "fixtures" / "ilustrasi" / "ilustrasi_state_sessions.json"
RESULTS_DIR = BACKEND_DIR / "evals" / "results"
DEFAULT_SESSIONS = ["SS-NAD-01-S01", "SS-SAR-01-S01", "SS-HEN-01-S01"]  # HEN memuat giliran Discord
# Commit terakhir sebelum Peran B mengembalikan JSON (teks + ekspresi).
DEFAULT_BASELINE_REF = "b0d9127"
TRANSIENT = ("429", "503", "RESOURCE_EXHAUSTED", "UNAVAILABLE")


def git_source(ref: str, path: str) -> str:
    """Isi berkas pada commit tertentu (perintah git baca-saja)."""
    return subprocess.run(
        ["git", "show", f"{ref}:{path}"], cwd=REPO_DIR, capture_output=True, check=True, encoding="utf-8"
    ).stdout


def module_from_source(name: str, source: str) -> types.ModuleType:
    module = types.ModuleType(name)
    sys.modules[name] = module
    exec(compile(source, f"<{name}>", "exec"), module.__dict__)  # noqa: S102 - kode dari repo sendiri
    return module


def load_baseline(ref: str) -> types.ModuleType:
    """Responder versi acuan, lengkap dengan system prompt versi itu."""
    prompt = module_from_source("baseline_prompt_b", git_source(ref, "backend/prompts/prompt_b_responder.py"))
    responder = module_from_source("baseline_responder", git_source(ref, "backend/services/simulation/responder.py"))
    responder.SYSTEM_INSTRUCTION_B = prompt.SYSTEM_INSTRUCTION_B
    return responder


def turn_inputs(fixture: dict[str, Any], codes: list[str]):
    """(kode sesi, nomor giliran, argumen Peran B) untuk tiap giliran, memakai data dokumen."""
    for code in codes:
        session = next((s for s in fixture["sessions"] if s["session_code"] == code), None)
        if session is None:
            raise SystemExit(f"Sesi {code} tidak ada di fixture.")
        scenario = fixture["scenarios"][session["scenario_code"]]
        history: list[dict[str, str]] = []
        notes = dict(session["initial_notes"])
        for turn in session["turns"]:
            doc = turn["state_after"]
            state = {
                **session["initial_state"],
                "emotion_type": doc["emotion"],
                "disclosure_level": doc["disclosure_level"],
                "discord_present": doc["discord_present"],
                "discord_context": doc.get("discord_text") if doc["discord_present"] else None,
            }
            yield code, turn["turn"], {
                "persona": scenario["persona"],
                "case_data": scenario["case"],
                "new_state": state,
                "topic_notes": [{"topic_name": k, "description": v} for k, v in notes.items()],
                "transcript_history": list(history),
                "counselor_utterance": turn["counselor"],
                "hidden_facts": scenario.get("hidden_facts", []),
            }
            history += [{"speaker": "counselor", "content": turn["counselor"]}, {"speaker": "client", "content": turn["client"]}]
            notes.update(turn.get("notes_after", {}))


async def call(module: Any, kwargs: dict[str, Any]) -> tuple[Any, dict[str, Any]]:
    """Satu giliran Peran B; ms hanya durasi percobaan yang berhasil (jeda retry kuota tidak dihitung)."""
    from services.llm.gemini_client import track_usage

    for attempt in range(5):
        usage: dict[str, dict[str, int]] = {}
        track_usage(usage)
        started = time.perf_counter()
        try:
            out = await module.generate_client_response_llm(**kwargs)
        except Exception as exc:
            if attempt == 4 or not any(code in str(exc) for code in TRANSIENT):
                raise
            print(f"    gangguan sementara Gemini, coba lagi dalam 30 dtk: {str(exc)[:80]}", flush=True)
            await asyncio.sleep(30)
            continue
        ms = (time.perf_counter() - started) * 1000
        used = usage.get("B", {})
        return out, {
            "ms": round(ms),
            "calls": used.get("calls", 0),  # > 1 berarti responder mengulang panggilan
            "output_tokens": used.get("output", 0),
            "thought_tokens": used.get("thoughts", 0),
        }


async def replay(
    fixture: dict[str, Any], codes: list[str], baseline: Any, candidate: Any, pause_s: float
) -> list[dict[str, Any]]:
    from services.simulation.expression import resolve_expression

    rows = []
    for index, (code, turn_no, kwargs) in enumerate(turn_inputs(fixture, codes)):
        state = kwargs["new_state"]
        row: dict[str, Any] = {
            "session": code, "turn": turn_no, "counselor": kwargs["counselor_utterance"],
            "emotion": state["emotion_type"], "discord": state["discord_present"],
        }
        order = [("acuan", baseline), ("baru", candidate)]
        for label, module in order if index % 2 == 0 else reversed(order):
            out, metric = await call(module, kwargs)
            if label == "acuan":
                row[label] = {"reply": out, **metric}
            else:
                row[label] = {
                    "reply": out.reply,
                    "expression_raw": out.expression,
                    "expression": resolve_expression(out.expression, state["emotion_type"], state["discord_present"]),
                    **metric,
                }
            if pause_s:
                await asyncio.sleep(pause_s)  # kuota RPM Gemini
        print(
            f"{code} K{turn_no:02d} acuan {row['acuan']['ms']} ms / {row['acuan']['output_tokens']} tok | "
            f"baru {row['baru']['ms']} ms / {row['baru']['output_tokens']} tok | {row['baru']['expression_raw']}",
            flush=True,
        )
        rows.append(row)
    return rows


def summarize(rows: list[dict[str, Any]]) -> dict[str, Any]:
    def side(label: str) -> dict[str, float]:
        values = [r[label] for r in rows]
        return {
            "ms_rata": round(statistics.mean(v["ms"] for v in values), 1),
            "ms_median": round(statistics.median(v["ms"] for v in values), 1),
            "token_keluaran_rata": round(statistics.mean(v["output_tokens"] for v in values), 1),
            "token_thinking_rata": round(statistics.mean(v["thought_tokens"] for v in values), 1),
            "kata_rata": round(statistics.mean(len(v["reply"].split()) for v in values), 1),
            "giliran_diulang": sum(v["calls"] > 1 for v in values),
        }

    return {
        "giliran": len(rows),
        "acuan": side("acuan"),
        "baru": side("baru"),
        "ekspresi": dict(Counter(r["baru"]["expression"] for r in rows)),
        "label_diganti_kode": sum((r["baru"]["expression_raw"] or "") != r["baru"]["expression"] for r in rows),
    }


def side_by_side(rows: list[dict[str, Any]]) -> str:
    cell = lambda text: str(text).replace("|", "\\|").replace("\n", " ")  # noqa: E731
    lines = ["| Sesi | K | Konselor | Balasan acuan | Balasan baru | Ekspresi | Discord |", "|---|---|---|---|---|---|---|"]
    lines += [
        f"| {r['session']} | {r['turn']} | {cell(r['counselor'])} | {cell(r['acuan']['reply'])} | "
        f"{cell(r['baru']['reply'])} | {r['baru']['expression']} | {'ya' if r['discord'] else ''} |"
        for r in rows
    ]
    return "\n".join(lines) + "\n"


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sessions", nargs="+", default=DEFAULT_SESSIONS)
    parser.add_argument("--baseline-ref", default=DEFAULT_BASELINE_REF, help="commit acuan (versi sebelum perubahan)")
    parser.add_argument("--pause-s", type=float, default=4.0, help="jeda antarpanggilan (kuota)")
    parser.add_argument("--dry-run", action="store_true", help="hitung rencana panggilan tanpa memanggil Gemini")
    return parser.parse_args(argv)


def main() -> None:
    args = parse_args()
    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    baseline = load_baseline(args.baseline_ref)
    turns = sum(1 for _ in turn_inputs(fixture, args.sessions))
    if args.dry_run:
        print(f"{turns} giliran dari {len(args.sessions)} sesi = {turns * 2} panggilan Gemini (tidak dijalankan).")
        return

    from core.config import get_settings
    from services.simulation import responder

    settings = get_settings()
    print(f"Model B: {settings.GEMINI_MODEL_RESPONDER} | thinking budget: {settings.GEMINI_THINKING_BUDGET_RESPONDER}")
    rows = asyncio.run(replay(fixture, args.sessions, baseline, responder, args.pause_s))
    summary = summarize(rows)
    stem = RESULTS_DIR / f"{datetime.now():%Y%m%d-%H%M%S}_replay_responder"
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    stem.with_suffix(".json").write_text(
        json.dumps({"baseline_ref": args.baseline_ref, "summary": summary, "rows": rows}, ensure_ascii=False, indent=1),
        encoding="utf-8",
    )
    stem.with_suffix(".md").write_text(side_by_side(rows), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    print(f"Hasil: {stem}.json dan {stem}.md")


if __name__ == "__main__":
    main()
