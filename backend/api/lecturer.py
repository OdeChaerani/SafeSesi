"""Area dosen: ringkasan, kelas yang diikuti, penugasan latihan ke kelas, dan skenario milik dosen (BRD 6.1.3).

Tiga router dalam satu file dengan prefix dan tag yang tetap. Aturannya ada di services/lecturer/classes
dan services/lecturer/scenarios; tinjauan sesi ada di api/reviews.py.
"""
from __future__ import annotations

from typing import Any, Literal

import asyncpg
from fastapi import APIRouter, Depends, Query, status

from api.deps import FieldErrorRoute, get_db, require_role
from repositories.lecturer.overview import get_summary, list_managed_classes, list_review_sessions
from repositories.lecturer.assignments import list_assignable
from repositories.lecturer.scenarios import list_own_scenarios
from repositories.lecturer.overrides import list_overrides
from schemas.lecturer.overview import LecturerClassDetail, LecturerClassRow, LecturerRecap, LecturerSummary, ReviewSessionList
from schemas.lecturer.assignment import AssignableScenario, AssignmentInput, BulkOverrideInput, DueInput, OverrideInput, OverrideItem
from schemas.lecturer.scenario import OwnScenarioDetail, OwnScenarioRow, ScenarioInput
from services.lecturer import classes as lecturer_classes, scenarios as lecturer_scenarios

router = APIRouter(prefix="/lecturer", tags=["lecturer"], route_class=FieldErrorRoute)
assignment_router = APIRouter(prefix="/lecturer/classes/{class_id}", tags=["lecturer-assignments"], route_class=FieldErrorRoute)
scenario_router = APIRouter(prefix="/lecturer/scenarios", tags=["lecturer-scenarios"], route_class=FieldErrorRoute)

Lecturer = Depends(require_role("lecturer"))
Db = Depends(get_db)


# --- ringkasan, kelas, dan sesi untuk ditinjau (baca saja) ------------------------------------------
@router.get("/summary", response_model=LecturerSummary)
async def summary(user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> Any:
    return await get_summary(conn, user["id"])


@router.get("/classes", response_model=list[LecturerClassRow])
async def classes(user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> Any:
    return await list_managed_classes(conn, user["id"])


@router.get("/classes/{class_id}", response_model=LecturerClassDetail)
async def class_detail(class_id: int, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> Any:
    return await lecturer_classes.class_detail(conn, class_id, user["id"])


@router.get("/classes/{class_id}/recap", response_model=LecturerRecap)
async def class_recap(class_id: int, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> Any:
    """Nilai per mahasiswa dan latihan untuk satu kelas yang diampu (bahan unduhan rekap)."""
    return await lecturer_classes.class_recap(conn, class_id, user["id"])


@router.get("/sessions", response_model=ReviewSessionList)
async def sessions(
    class_id: int | None = Query(default=None),
    scenario_id: int | None = Query(default=None),
    student_id: int | None = Query(default=None),
    review: Literal["pending", "done"] | None = Query(default=None),
    evaluation: Literal["incomplete"] | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1, le=10_000),
    per_page: int = Query(default=20, ge=1, le=100),
    user: dict[str, Any] = Lecturer,
    conn: asyncpg.Connection = Db,
) -> Any:
    """Hanya sesi kelas yang sudah selesai dari kelas yang diikuti dosen; kelas lain menghasilkan daftar kosong."""
    return await list_review_sessions(
        conn,
        user["id"],
        class_id=class_id,
        scenario_id=scenario_id,
        student_id=student_id,
        review=review,
        evaluation=evaluation,
        q=q,
        limit=per_page,
        offset=(page - 1) * per_page,
    )


# --- penugasan latihan ke kelas dan pengaturan khusus per mahasiswa ----------------------------------
@assignment_router.get("/assignable-scenarios", response_model=list[AssignableScenario])
async def assignable_scenarios(class_id: int, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> Any:
    await lecturer_classes.managed_class(conn, class_id, user["id"])
    return await list_assignable(conn, user["id"], class_id)


@assignment_router.post("/scenarios", status_code=status.HTTP_204_NO_CONTENT)
async def assign(class_id: int, payload: AssignmentInput, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> None:
    await lecturer_classes.assign(conn, class_id, user["id"], payload)


@assignment_router.put("/scenarios/{scenario_id}", status_code=status.HTTP_204_NO_CONTENT)
async def change_due(
    class_id: int, scenario_id: int, payload: DueInput, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db
) -> None:
    await lecturer_classes.change_due(conn, class_id, scenario_id, user["id"], payload)


@assignment_router.delete("/scenarios/{scenario_id}", status_code=status.HTTP_204_NO_CONTENT)
async def unassign(class_id: int, scenario_id: int, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> None:
    await lecturer_classes.unassign(conn, class_id, scenario_id, user["id"])


@assignment_router.get("/scenarios/{scenario_id}/overrides", response_model=list[OverrideItem])
async def overrides(class_id: int, scenario_id: int, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> Any:
    await lecturer_classes.managed_class(conn, class_id, user["id"])
    return await list_overrides(conn, class_id, scenario_id)


@assignment_router.put("/scenarios/{scenario_id}/overrides", status_code=status.HTTP_204_NO_CONTENT)
async def give_overrides(
    class_id: int, scenario_id: int, payload: BulkOverrideInput, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db
) -> None:
    await lecturer_classes.give_overrides(conn, class_id, scenario_id, user["id"], payload)


@assignment_router.put("/scenarios/{scenario_id}/students/{student_id}/override", status_code=status.HTTP_204_NO_CONTENT)
async def give_override(
    class_id: int, scenario_id: int, student_id: int, payload: OverrideInput,
    user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db,
) -> None:
    await lecturer_classes.give_override(conn, class_id, scenario_id, student_id, user["id"], payload)


@assignment_router.delete("/scenarios/{scenario_id}/students/{student_id}/override", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_override(
    class_id: int, scenario_id: int, student_id: int, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db
) -> None:
    await lecturer_classes.revoke_override(conn, class_id, scenario_id, student_id, user["id"])


# --- skenario milik dosen ----------------------------------------------------------------------------
@scenario_router.get("", response_model=list[OwnScenarioRow])
async def own_scenarios(user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> Any:
    return await list_own_scenarios(conn, user["id"])


@scenario_router.post("", response_model=OwnScenarioDetail, status_code=status.HTTP_201_CREATED)
async def post_scenario(payload: ScenarioInput, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> Any:
    return await lecturer_scenarios.create_own(conn, user["id"], payload)


@scenario_router.get("/{scenario_id}", response_model=OwnScenarioDetail)
async def scenario_detail(scenario_id: int, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> Any:
    return await lecturer_scenarios.get_own(conn, user["id"], scenario_id)


@scenario_router.put("/{scenario_id}", response_model=OwnScenarioDetail)
async def put_scenario(
    scenario_id: int, payload: ScenarioInput, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db
) -> Any:
    return await lecturer_scenarios.update_own(conn, user["id"], scenario_id, payload)


@scenario_router.delete("/{scenario_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_scenario(scenario_id: int, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> None:
    await lecturer_scenarios.delete_own(conn, user["id"], scenario_id)


@scenario_router.post("/{scenario_id}/publish", response_model=OwnScenarioDetail)
async def publish(scenario_id: int, user: dict[str, Any] = Lecturer, conn: asyncpg.Connection = Db) -> Any:
    return await lecturer_scenarios.publish_own(conn, user["id"], scenario_id)
