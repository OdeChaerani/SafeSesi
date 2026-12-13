from __future__ import annotations

import logging
from typing import Any
import asyncpg
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from api.deps import ensure_can_view_session, ensure_session_owner, get_current_user, get_db, sees_coding_debug
from core.config import get_settings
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
from services.simulation.idle import ensure_session_live
from services.simulation.turn_lock import spawn_background

logger = logging.getLogger("safesesi.evaluation")

router = APIRouter(prefix="/sessions", tags=["evaluations"])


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


REFLECTION_CODES = ("SR", "CR")
PERSUASION_CODES = ("P", "PWP")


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


async def _load_session(conn: asyncpg.Connection, session_id: int) -> dict[str, Any]:
    session = await get_session_by_id(conn, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sesi tidak ditemukan.")
    return session


@router.post("/{session_id}/evaluation")
async def start_evaluation(
    session_id: int,
    request: Request,
    response: Response,
    conn: asyncpg.Connection = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Mulai evaluasi sesi milik pemanggil yang sudah selesai; evaluasi yang ada dikembalikan."""
    session = await _load_session(conn, session_id)
    ensure_session_owner(session, user)  # hanya mahasiswa pemilik yang memulai evaluasi
    session = await ensure_session_live(conn, session)
    if session["status"] != "completed":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Sesi belum selesai; akhiri sesi sebelum dievaluasi.")
    if not await session_has_turns(conn, session_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Sesi ini tidak memiliki percakapan, jadi tidak dapat dievaluasi.")

    settings = get_settings()
    agents, _ = agents_to_run(session.get("duration_seconds"))
    evaluation, should_run = await claim_evaluation(
        conn, session_id, GUIDELINE_VERSION, model_version_string(evaluator_llm_configs(settings), agents)
    )
    if should_run:
        job = run_evaluation_job(request.app.state.db_pool, session, evaluation["id"])
        if settings.EVALUATION_MODE == "inline":
            await job
            evaluation = await get_evaluation_by_session(conn, session_id)
        else:
            spawn_background(job, name=f"evaluation-{session_id}")
            response.status_code = status.HTTP_202_ACCEPTED
    return status_payload(evaluation)


@router.get("/{session_id}/evaluation")
async def get_evaluation(
    session_id: int,
    conn: asyncpg.Connection = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    session = await _load_session(conn, session_id)
    # Mahasiswa: sesi sendiri. Dosen: sesi kelas yang dikelolanya. Admin: tidak (BRD 7.1 no. 16, BRD 5).
    await ensure_can_view_session(conn, session, user)
    evaluation = await get_evaluation_by_session(conn, session_id)
    if not evaluation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evaluasi untuk sesi ini belum dibuat.")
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
    if sees_coding_debug(user):
        payload["coding_debug"] = evaluation.get("coding_debug")
    return payload
