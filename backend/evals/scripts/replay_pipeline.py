"""Replay pipeline penuh A -> B -> C dengan ucapan konselor berskrip: versi lama vs versi baru.

MEMANGGIL GEMINI SUNGGUHAN (3 panggilan per giliran) hanya dengan --go. Tanpa --go skrip hanya
mencetak rencana dan jumlah panggilan; --dry-run memakai LLM palsu (uji sambungan, tanpa kuota).

Fungsi yang dipanggil sama dengan orchestrator. --state-mode split (default, seperti produksi):
State Decision (ditunggu; penjaga disclosure ada di dalamnya) -> provisional_state -> Peran B
(decision_only) -> State Detail dan Peran C berjalan bersamaan, hasil Detail digabung ke state
giliran berikutnya (menyalin kolom yang ditulis update_client_state_details). 4 panggilan/giliran.
--state-mode combined: update_client_state_llm -> B -> C, 3 panggilan/giliran.
Versi lama dimuat dari git (--baseline-ref, default HEAD = commit sebelum perbaikan).

Yang DILEWATI dari orchestrator (tidak relevan untuk ukuran ini): basis data (snapshot, state,
catatan topik, giliran disimpan di memori), kunci per sesi (turn lock), timeout tahap latar
belakang (NOTES_TIMEOUT_S), NOTES_UPDATE_MODE=inline, pintasan sapaan (GREETING_SHORTCUT_ENABLED,
default mati), segmen ekspresi, sesi induk (continue), serta timestamp kata dan data vokal.
Jalur split: tidak ada penulisan DB per tahap/savepoint, jadi kegagalan Detail atau C hanya
dicatat di kolom detail_status/notes_status (state sementara dipakai bila Detail gagal, seperti
produksi); varian State Decision tanpa alasan dan riwayat non-default tidak dipakai.
Penerapan keluaran Peran C meniru _save_notes (cocok nama topik, huruf kecil).

Pemakaian (dari root repo):
  backend/venv/Scripts/python backend/evals/scripts/replay_pipeline.py            # rencana saja
  backend/venv/Scripts/python backend/evals/scripts/replay_pipeline.py --dry-run  # LLM palsu
  backend/venv/Scripts/python backend/evals/scripts/replay_pipeline.py --go --runs A_new_1 --csv "<path csv>"
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import json
import re
import statistics
import sys
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

SCRIPTS_DIR = Path(__file__).resolve().parent
BACKEND_DIR = SCRIPTS_DIR.parents[1]
sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(SCRIPTS_DIR))

from replay_responder import FIXTURE, TRANSIENT, git_source, module_from_source  # noqa: E402

import services.simulation.responder as new_responder  # noqa: E402
import services.simulation.state_updater as new_state_updater  # noqa: E402
from core.config import get_settings  # noqa: E402
from services.simulation.disclosure import DISCLOSURE_ORDER, filter_hidden_facts, revealed_fact_codes  # noqa: E402
from services.simulation.notes_updater import update_topic_notes_llm  # noqa: E402

CALLS_PER_TURN = {"split": 4, "combined": 3}  # split: Decision, B, Detail, C
DETAIL_KEYS = ("emotion_type", "emotion_cause", "disclosure_trigger", "reasons_to_change",
               "reasons_to_maintain", "discord_context", "discord_response")  # kolom update_client_state_details
# (kasus, versi, jumlah ulangan)
RUN_PLAN = [("A", "old", 1), ("A", "new", 3), ("B", "old", 1), ("B", "new", 1), ("C", "new", 1)]
CASE_A_LAST_T = 23  # semua fakta terungkap di T=15 pada CSV, ditambah 4 giliran konselor


def load_old(ref: str) -> SimpleNamespace:
    """State updater dan responder (beserta system prompt B) versi git."""
    prompt = module_from_source("old_prompt_b", git_source(ref, "backend/prompts/prompt_b_responder.py"))
    responder = module_from_source("old_responder", git_source(ref, "backend/services/simulation/responder.py"))
    responder.SYSTEM_INSTRUCTION_B = prompt.SYSTEM_INSTRUCTION_B
    responder.SYSTEM_INSTRUCTION_B_PER_SENTENCE = prompt.SYSTEM_INSTRUCTION_B_PER_SENTENCE
    updater = module_from_source("old_state_updater", git_source(ref, "backend/services/simulation/state_updater.py"))
    return SimpleNamespace(responder=responder, updater=updater, prompt_version=prompt.PROMPT_B_VERSION)


# ---------------------------------------------------------------------------
# Data kasus
# ---------------------------------------------------------------------------


def session_topics(case_data: dict[str, Any], hidden_facts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Daftar topik awal, urutan dan nama sama dengan create_session_topics_from_snapshot."""
    names = [
        ("Permasalahan utama", None, case_data.get("main_problem")),
        ("Riwayat dan dampak masalah", None, case_data.get("history_impact")),
        ("Harapan dan arah perubahan", None, case_data.get("expectation_change_context")),
    ]
    topics = [{"topic_name": n, "hidden_fact_code": c, "description": ""} for n, c, ok in names if ok]
    topics += [
        {"topic_name": h.get("short_title", h["code"]), "hidden_fact_code": h["code"], "description": ""}
        for h in hidden_facts
    ]
    return topics


def load_csv_case_a(path: Path) -> list[dict[str, Any]]:
    """Giliran konselor sesi nyata. turn_no di CSV = nomor GABUNGAN (konselor ganjil, klien genap)."""
    rows = list(csv.DictReader(path.open(encoding="utf-8-sig")))
    return [r for r in rows if int(r["turn_no"]) <= CASE_A_LAST_T]


def load_fixture_case(code: str) -> tuple[dict[str, Any], dict[str, Any]]:
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    session = next(s for s in data["sessions"] if s["session_code"] == code)
    return data["scenarios"][session["scenario_code"]], session


# ---------------------------------------------------------------------------
# Satu run
# ---------------------------------------------------------------------------


async def with_retry(factory):
    for attempt in range(5):
        try:
            return await factory()
        except Exception as exc:
            if attempt == 4 or not any(code in str(exc) for code in TRANSIENT):
                raise
            print(f"    gangguan sementara Gemini, coba lagi dalam 30 dtk: {str(exc)[:80]}", flush=True)
            await asyncio.sleep(30)


def apply_notes(notes: list[dict[str, Any]], updates: list[Any]) -> None:
    by_name = {n["topic_name"].strip().lower(): n for n in notes}
    for u in updates:
        match = by_name.get(u.topic_name.strip().lower())
        if match:
            match["description"] = u.description


async def run_session(
    version: str, scenario: dict[str, Any], initial_state: dict[str, Any], counselor_turns: list[tuple[int, str]],
    old: SimpleNamespace | None, state_mode: str = "split",
) -> list[dict[str, Any]]:
    responder = old.responder if version == "old" else new_responder
    updater = old.updater if version == "old" else new_state_updater
    persona, case_data, hidden = scenario["persona"], scenario["case"], scenario.get("hidden_facts", [])
    notes = session_topics(case_data, hidden)
    state, history, rows = dict(initial_state), [], []

    for n, (t_no, utterance) in enumerate(counselor_turns, start=1):
        before_state, before_codes = state, revealed_fact_codes(notes)
        split = state_mode == "split"
        if split:
            decision = await with_retry(lambda: updater.update_client_state_decision(  # Peran A-cepat
                counselor_utterance=utterance, current_state=state, persona=persona, case_data=case_data,
                transcript_history=history,
            ))
            new_state = updater.provisional_state(state, decision)
        else:
            new_state = await with_retry(lambda: updater.update_client_state_llm(  # Peran A (combined)
                counselor_utterance=utterance, current_state=state, persona=persona, case_data=case_data,
                transcript_history=history, topic_notes=notes,
            ))
        out = await with_retry(lambda: responder.generate_client_response_llm(  # Peran B
            persona=persona, case_data=case_data, new_state=new_state, topic_notes=notes,
            transcript_history=history, counselor_utterance=utterance, hidden_facts=hidden,
            decision_only=split,
        ))
        reply = out.reply
        # Tahap latar belakang setelah respons: Peran C, dan State Detail pada split (bersamaan).
        jobs = [with_retry(lambda: update_topic_notes_llm(
            current_topic_notes=notes, counselor_utterance=utterance, actual_client_response=reply,
        ))]
        if split:
            jobs.append(with_retry(lambda: updater.update_client_state_detail(
                counselor_utterance=utterance, client_reply=reply, previous_state=state, decided_state=new_state,
                persona=persona, case_data=case_data, transcript_history=history,
            )))
        results = await asyncio.gather(*jobs, return_exceptions=True)
        notes_res, detail_res = results[0], (results[1] if split else None)
        notes_status = "error" if isinstance(notes_res, BaseException) else "ok"
        detail_status = "-" if not split else ("error" if isinstance(detail_res, BaseException) else "ok")
        for label, res in (("Peran C", notes_res), ("State Detail", detail_res)):
            if isinstance(res, BaseException):
                print(f"    PERINGATAN giliran {n}: {label} gagal (non-fatal seperti produksi): {res!r}", flush=True)
        updates = [] if notes_status == "error" else notes_res
        apply_notes(notes, updates)
        history += [{"speaker": "counselor", "content": utterance}, {"speaker": "client", "content": reply}]
        state = new_state.model_dump()
        if detail_status == "ok":  # sama dengan update_client_state_details: kolom keputusan tidak disentuh
            state.update({k: detail_res.model_dump().get(k) for k in DETAIL_KEYS})
        rows.append({
            "n": n, "t": t_no, "counselor": utterance, "client": reply, "words": len(reply.split()),
            "disclosure_before": before_state.get("disclosure_level"), "disclosure_after": state["disclosure_level"],
            "discord_after": bool(state["discord_present"]), "emotion": state.get("emotion_type"),
            "ambivalence": state.get("ambivalence_lean"),
            "new_facts": sorted(revealed_fact_codes(notes) - before_codes),
            "notes_updated": [u.topic_name for u in updates],
            "notes_text": {u.topic_name: u.description for u in updates},  # teks catatan Peran C giliran ini
            "detail_status": detail_status, "notes_status": notes_status,
        })
    return rows


# ---------------------------------------------------------------------------
# Ukuran
# ---------------------------------------------------------------------------


def allowed_per_turn(rows: list[dict[str, Any]], hidden: list[dict[str, Any]]) -> list[list[str]]:
    """Kode fakta yang diizinkan masuk blok "Informasi Tersembunyi" prompt B tiap giliran.

    Memanggil filter_hidden_facts dengan masukan yang sama seperti responder: tingkat dan Discord
    dari state yang dipakai B (disclosure_after), serta fakta terungkap SEBELUM giliran itu
    (akumulasi new_facts; sama dengan revealed_fact_codes dari catatan topik). Berlaku juga untuk run lama.
    """
    seen: set[str] = set()
    out = []
    for r in rows:
        notes = [{"hidden_fact_code": c, "description": "x"} for c in seen]
        out.append([f["code"] for f in filter_hidden_facts(hidden, r["disclosure_after"], r["discord_after"], notes)])
        seen.update(r["new_facts"])
    return out


def measures(rows: list[dict[str, Any]]) -> dict[str, Any]:
    rank = lambda lvl: DISCLOSURE_ORDER.get(lvl, -1)  # noqa: E731
    first: dict[str, int] = {}
    for r in rows:
        for code in r["new_facts"]:
            first.setdefault(code, r["n"])
    discord = [r for r in rows if r["discord_after"]]
    return {
        "turns": len(rows),
        "max_new_facts_per_turn": max((len(r["new_facts"]) for r in rows), default=0),
        "turns_over_1_fact": sum(len(r["new_facts"]) > 1 for r in rows),
        "first_reveal_turn": ";".join(f"{c}@{n}" for c, n in sorted(first.items())) or "-",
        "disclosure_never_drops": all(rank(r["disclosure_after"]) >= rank(r["disclosure_before"]) for r in rows),
        "discord_turns": len(discord),
        "discord_locked": all(r["disclosure_after"] == r["disclosure_before"] and not r["new_facts"] for r in discord),
        "bg_errors": sum(r.get("detail_status") == "error" for r in rows) + sum(r.get("notes_status") == "error" for r in rows),
        "mean_words": round(statistics.mean(r["words"] for r in rows), 1),
        "max_words": max(r["words"] for r in rows),
    }


def csv_baseline(csv_rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Baris ala run dari CSV sesi nyata (tanpa panggilan Gemini)."""
    seen: set[str] = set()
    rows = []
    for n, r in enumerate(csv_rows, start=1):
        before, after = (x.strip() for x in r["disclosure"].split("->"))
        codes = [c for c in re.findall(r"^(H\d)\b", r["catatan_topik"], re.M) if c not in seen]
        seen.update(codes)
        rows.append({
            "n": n, "t": int(r["turn_no"]), "counselor": r["konselor"], "client": r["klien"],
            "words": len(r["klien"].split()), "disclosure_before": before, "disclosure_after": after,
            "discord_after": r["discord"].split("->")[1].strip() == "true", "emotion": r["emosi"],
            "ambivalence": r["ambivalensi"].split("->")[1].strip(), "new_facts": sorted(codes), "notes_updated": [],
            "detail_status": "-", "notes_status": "-",
        })
    return rows


# ---------------------------------------------------------------------------
# Keluaran
# ---------------------------------------------------------------------------


def write_transcript(path: Path, title: str, rows: list[dict[str, Any]]) -> None:
    lines = [f"# {title}", ""]
    for r in rows:
        flags = f"disclosure {r['disclosure_before']}->{r['disclosure_after']}, discord={r['discord_after']}"
        if r["new_facts"]:
            flags += f", FAKTA BARU: {', '.join(r['new_facts'])}"
        lines += [f"**Giliran {r['n']} (T={r['t']})** [{flags}]", f"- Konselor: {r['counselor']}",
                  f"- Klien ({r['words']} kata): {r['client']}"]
        lines += [f"- Catatan C, {name}: {text}" for name, text in r.get("notes_text", {}).items()]
        lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")


def allowed_text(rows: list[dict[str, Any]], hidden: list[dict[str, Any]]) -> str:
    return " ".join(f"{n}:{','.join(a) or '-'}" for n, a in enumerate(allowed_per_turn(rows, hidden), start=1))


def write_summary(out: Path, results: list[dict[str, Any]]) -> None:
    cols = ["run", "case", "version", "turns", "max_new_facts_per_turn", "turns_over_1_fact", "first_reveal_turn",
            "disclosure_never_drops", "discord_turns", "discord_locked", "bg_errors", "mean_words", "max_words", "allowed_in_prompt_b"]
    with (out / "summary.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows({c: r[c] for c in cols} for r in results)
    md = ["| " + " | ".join(cols) + " |", "|" + "---|" * len(cols)]
    md += ["| " + " | ".join(str(r[c]) for c in cols) + " |" for r in results]
    (out / "summary.md").write_text("\n".join(md) + "\n", encoding="utf-8")


# ---------------------------------------------------------------------------
# LLM palsu (--dry-run)
# ---------------------------------------------------------------------------


def fake_llm() -> Any:
    from unittest.mock import AsyncMock
    from schemas.client_state import ClientState, ClientStateUpdate, StateDecision, StateDetail
    from schemas.session import ClientReplyPerSentence, ClientReplySingle, ReplySentence
    from services.simulation.notes_updater import NotesUpdateResult, TopicNoteUpdate

    counter = {"c": 0}

    async def generate_json(**kw: Any) -> Any:
        schema = kw["response_schema"]
        if schema in (ClientState, ClientStateUpdate):  # combined memakai ClientStateUpdate sejak 5960c68
            return schema(emotion_type="Cemas", disclosure_level="medium", ambivalence_lean="both", discord_present=False,
                          leaving_reason="r", client_leaving=False)
        if schema is StateDecision:
            return StateDecision(disclosure_reason="r", disclosure_level="medium", discord_reason="r", discord_present=False,
                                 ambivalence_reason="r", ambivalence_lean="both", emotion_short="Cemas",
                                 leaving_reason="r", client_leaving=False)
        if schema is StateDetail:
            return StateDetail(emotion_type="Cemas", emotion_cause="sebab", disclosure_trigger="pemicu")
        if schema is NotesUpdateResult:
            counter["c"] += 1
            return NotesUpdateResult(updated_topics=[TopicNoteUpdate(topic_name="Permasalahan utama", description=f"catatan {counter['c']}")])
        if schema is ClientReplyPerSentence:
            return ClientReplyPerSentence(sentences=[ReplySentence(text="Iya, begitu.", expression_reason="biasa", expression="neutral")])
        return ClientReplySingle(reply="Iya, begitu.", expression="neutral")

    fake = AsyncMock()
    fake.generate_json.side_effect = generate_json
    return fake


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def build_cases(csv_path: Path | None) -> dict[str, dict[str, Any]]:
    cases: dict[str, dict[str, Any]] = {}
    sar_scn, sar_s1 = load_fixture_case("SS-SAR-01-S01")
    if csv_path:
        csv_rows = load_csv_case_a(csv_path)
        cases["A"] = {"scenario": sar_scn, "initial": sar_s1["initial_state"], "csv_rows": csv_rows,
                      "turns": [(int(r["turn_no"]), r["konselor"]) for r in csv_rows]}
    cases["B"] = {"scenario": sar_scn, "initial": sar_s1["initial_state"],
                  "turns": [(2 * t["turn"] - 1, t["counselor"]) for t in sar_s1["turns"]]}
    hen_scn, hen_s1 = load_fixture_case("SS-HEN-01-S01")
    cases["C"] = {"scenario": hen_scn, "initial": hen_s1["initial_state"],
                  "turns": [(2 * t["turn"] - 1, t["counselor"]) for t in hen_s1["turns"]]}
    return cases


def hidden_of(case: str) -> list[dict[str, Any]]:
    return load_fixture_case("SS-HEN-01-S01" if case == "C" else "SS-SAR-01-S01")[0]["hidden_facts"]


def git_sha(ref: str) -> str:
    import subprocess
    return subprocess.run(["git", "rev-parse", "--short", ref], cwd=BACKEND_DIR.parent, capture_output=True,
                          check=True, encoding="utf-8").stdout.strip()


async def main_async(args: argparse.Namespace) -> None:
    mode, per_turn = args.state_mode, CALLS_PER_TURN[args.state_mode]
    cases = build_cases(Path(args.csv) if args.csv else None)
    plan = [(f"{c}_{v}_{rep}", c, v) for c, v, k in RUN_PLAN if c in cases for rep in range(1, k + 1)]
    if args.runs:
        unknown = set(args.runs) - {name for name, _, _ in plan}
        if unknown:
            raise SystemExit(f"Run tidak dikenal (atau kasus A tanpa --csv): {sorted(unknown)}")
        plan = [x for x in plan if x[0] in args.runs]
    print(f"Mode state: {mode} ({per_turn} panggilan/giliran: "
          f"{'State Decision, B, State Detail, C' if mode == 'split' else 'A, B, C'})")
    print("Rencana run:")
    for name, c, _ in plan:
        print(f"  {name}: {len(cases[c]['turns'])} giliran x {per_turn} = {len(cases[c]['turns']) * per_turn} panggilan")
    total = sum(len(cases[c]["turns"]) for _, c, _ in plan)
    print(f"Total {total} giliran x {per_turn} = {total * per_turn} panggilan Gemini")
    if "A" not in cases:
        print("Kasus A dilewati: --csv belum diberikan.")
    if not (args.go or args.dry_run):
        print("Belum dijalankan. Tambahkan --go (Gemini sungguhan) atau --dry-run (LLM palsu).")
        return

    settings = get_settings()
    print(f"EXPRESSION_MODE={settings.EXPRESSION_MODE}; model "
          f"decision/B/detail/C={settings.GEMINI_MODEL_STATE_DECISION}/{settings.GEMINI_MODEL_RESPONDER}/"
          f"{settings.GEMINI_MODEL_STATE_DETAIL}/{settings.GEMINI_MODEL_NOTES}")
    old = load_old(args.baseline_ref)
    print(f"Versi lama: ref {args.baseline_ref} = {git_sha(args.baseline_ref)} (prompt B {old.prompt_version}); "
          f"versi baru: working tree (prompt B {new_responder.PROMPT_B_VERSION})")

    out = BACKEND_DIR / "evals" / "results" / f"{date.today():%Y%m%d}_pipeline_{mode}{'_dry' if args.dry_run else ''}"
    out.mkdir(parents=True, exist_ok=True)

    patches = []
    if args.dry_run:
        fake = fake_llm()
        for mod in ("services.simulation.responder", "services.simulation.state_updater", "services.simulation.notes_updater"):
            patches.append(patch(f"{mod}.get_gemini_client", return_value=fake))
        for mod in (old.responder, old.updater):
            patches.append(patch.object(mod, "get_gemini_client", return_value=fake))
    for p in patches:
        p.start()
    try:
        for name, c, v in plan:
            data_file = out / f"{name}.json"
            if data_file.exists() and not args.dry_run:  # lanjutkan run yang terputus tanpa mengulang panggilan
                print(f"{name}: sudah ada, dipakai ulang")
                continue
            print(f"{name}: berjalan ...", flush=True)
            cs = cases[c]
            rows = await run_session(v, cs["scenario"], cs["initial"], cs["turns"], old, mode)
            data_file.write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
            print(f"{name}: selesai, {measures(rows)}", flush=True)
    finally:
        for p in patches:
            p.stop()

    # Ringkasan dibangun dari SEMUA run yang tersimpan, jadi run bertahap tidak saling menimpa.
    results: list[dict[str, Any]] = []
    if "A" in cases:
        base = csv_baseline(cases["A"]["csv_rows"])
        write_transcript(out / "A_csv_baseline.md", "Kasus A: baseline CSV sesi nyata (tanpa Gemini)", base)
        results.append({"run": "A_csv", "case": "A", "version": "csv-asli", **measures(base),
                        "allowed_in_prompt_b": allowed_text(base, hidden_of("A"))})
    for f in sorted(out.glob("[ABC]_*_*.json")):
        rows = json.loads(f.read_text(encoding="utf-8"))
        c, v, rep = f.stem.split("_")
        write_transcript(out / f"{f.stem}.md", f"Kasus {c}, versi {v}, ulangan {rep} (mode {mode})", rows)
        results.append({"run": f.stem, "case": c, "version": v, **measures(rows),
                        "allowed_in_prompt_b": allowed_text(rows, hidden_of(c))})
    write_summary(out, results)
    print(f"Selesai. Hasil di {out}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--go", action="store_true", help="jalankan dengan Gemini sungguhan")
    ap.add_argument("--dry-run", action="store_true", help="LLM palsu, tanpa kuota")
    ap.add_argument("--csv", help="CSV sesi nyata untuk kasus A")
    ap.add_argument("--state-mode", choices=["split", "combined"], default="split",
                    help="jalur Peran A: split (default, seperti produksi) atau combined")
    ap.add_argument("--runs", nargs="+", metavar="NAMA",
                    help="hanya run ini, mis. A_new_1 (nama: kasus_versi_ulangan); default semua")
    ap.add_argument("--baseline-ref", default="HEAD", help="ref git versi lama (default HEAD)")
    asyncio.run(main_async(ap.parse_args()))


if __name__ == "__main__":
    main()
