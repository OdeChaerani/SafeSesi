"""Menjalankan evaluasi MITI sebuah sesi (tugas background) dan menyusun laporannya untuk dibaca.

Pemeriksaan akses (pemilik atau peninjau) dilakukan router; di sini sesi sudah dimuat dan lolos pemeriksaan.
"""
from __future__ import annotations

import logging
from typing import Any

import asyncpg

from core.config import Settings
from core.errors import FieldError
from repositories.evaluations import (
    claim_evaluation,
    get_evaluation_by_session,
    get_evaluation_details,
    mark_evaluation_failed,
    save_evaluation_results,
)
from repositories.sessions import get_session_by_id
from repositories.turns import get_session_turns, session_has_turns
from schemas.evaluation import GLOBAL_DIMENSIONS, MITI_CODES
from services.evaluation.miti_evaluator import (
    GUIDELINE_VERSION,
    EvaluationError,
    EvaluationInput,
    agents_to_run,
    model_version_string,
    run_evaluation,
)
from services.evaluation.summary import summary_measures
from services.llm.gemini_client import evaluator_llm_configs
from services.simulation.turn_lock import spawn_background

logger = logging.getLogger("safesesi.evaluation")

REFLECTION_CODES = ("SR", "CR")
PERSUASION_CODES = ("P", "PWP")


def build_input(session: dict[str, Any], turns: list[dict[str, Any]]) -> EvaluationInput:
    """Hanya transkrip, target perubahan, dan ringkasan publik yang dikirim ke evaluator."""
    snapshot = session.get("scenario_snapshot") or {}
    change_target = ((snapshot.get("scenario") or {}).get("change_target") or "").strip()
    if not change_target:
        # MITI C: skor global dinilai relatif terhadap target perubahan; tanpa target, evaluasi tidak sah.
        raise EvaluationError(f"Sesi {session['id']}: target perubahan skenario kosong, evaluasi tidak dapat dijalankan.")
    return EvaluationInput(
        turns=[{"turn_no": t["turn_no"], "speaker": t["speaker"], "content": t["content"]} for t in turns],
        change_target=change_target,
        initial_summary=(snapshot.get("case") or {}).get("initial_summary"),
        duration_seconds=session.get("duration_seconds"),
        label=f"sesi {session['id']}",
    )


async def run_evaluation_job(pool: asyncpg.Pool, session: dict[str, Any], evaluation_id: int) -> None:
    """Tugas background: koneksi DB tidak ditahan selama agen LLM berjalan."""
    try:
        async with pool.acquire() as conn:
            turns = await get_session_turns(conn, session["id"])
        result = await run_evaluation(build_input(session, turns))
        async with pool.acquire() as conn:
            await save_evaluation_results(
                conn, evaluation_id, result, {t["turn_no"]: t["id"] for t in turns}, session.get("duration_seconds")
            )
        logger.info("Evaluasi sesi %s selesai (evaluasi %s).", session["id"], evaluation_id)
    except Exception as exc:  # status 'failed' + pesan; tidak ada hasil parsial yang tersimpan
        logger.exception("Evaluasi sesi %s gagal: %s", session["id"], exc)
        message = getattr(exc, "message", None) or f"{type(exc).__name__}: {exc}"
        async with pool.acquire() as conn:
            await mark_evaluation_failed(conn, evaluation_id, message)


def status_payload(evaluation: dict[str, Any]) -> dict[str, Any]:
    return {
        "evaluation_id": evaluation["id"],
        "session_id": evaluation["session_id"],
        "status": evaluation["status"],
        "error_message": evaluation.get("error_message"),
        "guideline_version": evaluation["guideline_version"],
        "model_version": evaluation.get("model_version"),
        "assessed_duration_seconds": evaluation.get("assessed_duration_seconds"),
        "limitation_notes": [n for n in (evaluation.get("limitation_notes") or "").split("\n") if n],
        "completed_at": evaluation.get("completed_at"),
    }


def transcript_coding_notes(debug: dict[str, Any] | None) -> dict[str, list[dict[str, Any]]]:
    """Potongan coding_debug yang aman untuk mahasiswa: volley gabungan dan kode duplikat yang tidak dihitung.

    Hanya kode akhir per unit; kode alternatif LLM, tingkat keyakinan, dan penanda tinjauan tidak dikirim.
    """
    bc = (debug or {}).get("behavior_coding") or {}
    continuations = [
        {"turn_no": t, "volley_head": volley[0]} for volley in bc.get("volleys") or [] for t in volley[1:]
    ]
    uncounted = []
    for u in bc.get("units") or []:
        code = u.get("resolved_code")
        if not code or u.get("kept"):
            continue  # unit tidak dikode (bukan duplikat) atau memang dihitung
        if code in REFLECTION_CODES:
            note = "Satu refleksi per volley; refleksi lain sudah dihitung (CR diutamakan)."
        elif code in PERSUASION_CODES:
            note = "Satu persuasi per volley; persuasi lain sudah dihitung (PWP diutamakan)."
        else:
            note = "Kode ini sudah dihitung di volley yang sama."
        uncounted.append({"turn_no": u["turn_no"], "unit_no": u["unit_no"], "code": code, "excerpt": u.get("excerpt"), "note": note})
    return {"volley_continuations": continuations, "uncounted_codes": uncounted}


async def start_evaluation(
    conn: asyncpg.Connection, pool: asyncpg.Pool, settings: Settings, session: dict[str, Any]
) -> tuple[dict[str, Any], bool]:
    """Mulai evaluasi sesi yang sudah selesai; evaluasi yang ada dikembalikan.

    Mengembalikan (status, diterima): diterima=True bila pekerjaan jalan di background (router menjawab 202).
    """
    session_id = session["id"]
    if session["status"] != "completed":
        raise FieldError("Sesi belum selesai; akhiri sesi sebelum dievaluasi.", 400)
    if not await session_has_turns(conn, session_id):
        raise FieldError("Sesi ini tidak memiliki percakapan, jadi tidak dapat dievaluasi.", 400)

    agents, _ = agents_to_run(session.get("duration_seconds"))
    evaluation, should_run = await claim_evaluation(
        conn, session_id, GUIDELINE_VERSION, model_version_string(evaluator_llm_configs(settings), agents)
    )
    accepted = False
    if should_run:
        job = run_evaluation_job(pool, session, evaluation["id"])
        if settings.EVALUATION_MODE == "inline":
            await job
            evaluation = await get_evaluation_by_session(conn, session_id)
        else:
            spawn_background(job, name=f"evaluation-{session_id}")
            accepted = True
    return status_payload(evaluation), accepted


async def auto_evaluate_class_session(conn: asyncpg.Connection, pool: asyncpg.Pool, settings: Settings, session_id: int) -> None:
    """Sesi kelas yang baru berakhir langsung dievaluasi; mahasiswa tidak perlu memulainya.

    Gagal di sini tidak boleh menggagalkan pengakhiran sesi: mahasiswa masih bisa memulai evaluasi dari halamannya.
    """
    session = await get_session_by_id(conn, session_id)
    if not session or not session.get("class_id") or session["status"] != "completed":
        return
    try:
        await start_evaluation(conn, pool, settings, session)
    except FieldError:
        pass  # tanpa percakapan: tidak ada yang dievaluasi
    except Exception:
        logger.exception("Evaluasi otomatis gagal dimulai: session_id=%s", session_id)


async def evaluation_report(conn: asyncpg.Connection, session_id: int, include_debug: bool) -> dict[str, Any]:
    """Status evaluasi, dan bila sudah selesai: kode per giliran, frekuensi, skor global, proses, dan umpan balik."""
    evaluation = await get_evaluation_by_session(conn, session_id)
    if not evaluation:
        raise FieldError("Evaluasi untuk sesi ini belum dibuat.", 404)
    payload = status_payload(evaluation)
    if evaluation["status"] != "completed":
        return payload

    details = await get_evaluation_details(conn, evaluation["id"])
    frequencies = {c: 0 for c in MITI_CODES}
    codes_by_turn: dict[int, list[dict[str, Any]]] = {}
    for c in details["codes"]:
        frequencies[c["code"]] += 1
        codes_by_turn.setdefault(c["turn_no"], []).append(
            {k: c[k] for k in ("unit_no", "code", "excerpt", "reason", "uncertainty_note")}
        )
    globals_by_dim = {g["dimension"]: g for g in details["globals"]}
    global_scores = {d: globals_by_dim[d]["score"] for d in GLOBAL_DIMENSIONS if d in globals_by_dim} or None
    payload.update(
        codes_by_turn=[{"turn_no": n, "codes": codes} for n, codes in sorted(codes_by_turn.items())],
        frequencies=frequencies,
        global_scores=[globals_by_dim[d] for d in GLOBAL_DIMENSIONS if d in globals_by_dim],
        summary_measures=summary_measures(frequencies, global_scores),
        processes=[{**p, "evidence_found": p["start_turn_no"] is not None} for p in details["processes"]],
        feedback=details["feedback"],
        **transcript_coding_notes(evaluation.get("coding_debug")),
    )
    if include_debug:
        payload["coding_debug"] = evaluation.get("coding_debug")
    return payload
