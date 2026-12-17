"""Kelas oleh admin: akses, aturan keanggotaan (dosen dan mahasiswa ber-NPM saja), dan nonaktif."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import asyncpg
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api import classes
from api.deps import get_current_user, get_db
from tests.base import BaseTestCase

ADMIN = {"id": 1, "name": "Admin", "email": "a@s.ac.id", "role": "admin"}
KELAS = {"id": 7, "name": "MI A", "academic_year": "2026/2027", "active": True, "student_count": 0, "lecturer_count": 0}


class TestAdminClasses(BaseTestCase):
    def setUp(self):
        self.conn = self.create_mock_connection()
        self.current = dict(ADMIN)
        app = FastAPI()
        app.include_router(classes.admin_router, prefix="/api/v1")

        async def fake_db():
            yield self.conn

        app.dependency_overrides[get_db] = fake_db
        app.dependency_overrides[get_current_user] = lambda: self.current
        self.client = TestClient(app)
        self.repo: dict[str, AsyncMock] = {}
        for name, default in {
            "admin_get_class": dict(KELAS),
            "admin_list_classes": [dict(KELAS)],
            "create_class": 7,
            "update_class": True,
            "set_class_active": True,
            "list_class_members": [],
            "lookup_students_by_npm": [],
            "get_users_for_membership": {},
            "add_class_members": [],
            "remove_class_member": True,
        }.items():
            module = "api.classes" if name in ("admin_list_classes", "list_class_members") else "services.classes"  # dua ini dipanggil rute langsung
            p = patch(f"{module}.{name}", new=AsyncMock(return_value=default))
            self.repo[name] = p.start()
            self.addCleanup(p.stop)

    def test_non_admin_forbidden_everywhere(self):
        calls = [
            ("get", "/api/v1/admin/classes", None),
            ("post", "/api/v1/admin/classes", {"name": "X", "academic_year": "2026"}),
            ("post", "/api/v1/admin/classes/7/members", {"user_ids": [3]}),
            ("post", "/api/v1/admin/classes/7/deactivate", None),
            ("delete", "/api/v1/admin/classes/7/members/3", None),
        ]
        for role in ("student", "lecturer"):
            self.current = {**ADMIN, "id": 5, "role": role}
            for method, url, body in calls:
                res = getattr(self.client, method)(url, **({"json": body} if body else {}))
                self.assertEqual(res.status_code, 403, f"{method} {url}")
        self.repo["create_class"].assert_not_called()
        self.repo["add_class_members"].assert_not_called()

    def test_create_class_and_duplicate(self):
        res = self.client.post("/api/v1/admin/classes", json={"name": "  MI   A ", "academic_year": "2026/2027"})
        self.assertEqual(res.status_code, 201, res.text)
        self.repo["create_class"].assert_awaited_with(self.conn, "MI A", "2026/2027")
        self.repo["create_class"].side_effect = asyncpg.UniqueViolationError()
        res = self.client.post("/api/v1/admin/classes", json={"name": "MI A", "academic_year": "2026/2027"})
        self.assertEqual(res.status_code, 409)

    def test_blank_name_rejected(self):
        res = self.client.post("/api/v1/admin/classes", json={"name": "   ", "academic_year": "2026"})
        self.assertEqual(res.status_code, 422)

    def test_unknown_class_404(self):
        self.repo["admin_get_class"].return_value = None
        self.assertEqual(self.client.get("/api/v1/admin/classes/99/members").status_code, 404)

    def test_members_rules(self):
        self.repo["get_users_for_membership"].return_value = {
            10: {"id": 10, "role": "student", "npm": "DEV001"},
            11: {"id": 11, "role": "student", "npm": None},
            12: {"id": 12, "role": "lecturer", "npm": None},
            13: {"id": 13, "role": "admin", "npm": None},
        }
        self.repo["add_class_members"].return_value = [10]
        res = self.client.post("/api/v1/admin/classes/7/members", json={"user_ids": [10, 10, 11, 12, 13, 99]})
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertEqual(body["added"], [10])
        self.assertEqual(body["already_member"], [12])
        self.assertEqual({r["user_id"] for r in body["rejected"]}, {11, 13, 99})
        # hanya yang lolos aturan yang dikirim ke database, tanpa duplikat
        self.repo["add_class_members"].assert_awaited_with(self.conn, 7, [10, 12])

    def test_all_rejected_does_not_touch_database(self):
        self.repo["get_users_for_membership"].return_value = {11: {"id": 11, "role": "student", "npm": None}}
        res = self.client.post("/api/v1/admin/classes/7/members", json={"user_ids": [11]})
        self.assertEqual(res.json()["added"], [])
        self.repo["add_class_members"].assert_not_called()

    def test_inactive_class_blocks_member_changes(self):
        self.repo["admin_get_class"].return_value = {**KELAS, "active": False}
        for method, url, body in [
            ("post", "/api/v1/admin/classes/7/members", {"user_ids": [3]}),
            ("post", "/api/v1/admin/classes/7/members/lookup-npm", {"npms": ["DEV1"]}),
            ("delete", "/api/v1/admin/classes/7/members/3", None),
            ("patch", "/api/v1/admin/classes/7", {"name": "Baru"}),
        ]:
            res = getattr(self.client, method)(url, **({"json": body} if body else {}))
            self.assertEqual(res.status_code, 409, f"{method} {url}")
        self.repo["add_class_members"].assert_not_called()
        self.repo["remove_class_member"].assert_not_called()

    def test_lookup_npm_normalizes_and_reports_missing(self):
        self.repo["lookup_students_by_npm"].return_value = [
            {"user_id": 10, "name": "Ani", "npm": "DEV001", "already_member": False}
        ]
        res = self.client.post(
            "/api/v1/admin/classes/7/members/lookup-npm",
            json={"npms": [" dev 001 ", "DEV001", "ZZZ9", "", "X" * 40]},
        )
        self.assertEqual(res.status_code, 200, res.text)
        # spasi dibuang, huruf kecil, duplikat dan yang kosong dibuang, yang kepanjangan tidak dicari
        self.repo["lookup_students_by_npm"].assert_awaited_with(self.conn, 7, ["dev001", "zzz9"])
        body = res.json()
        self.assertEqual([r["npm"] for r in body["found"]], ["DEV001"])
        self.assertEqual(set(body["not_found"]), {"ZZZ9", "X" * 40})
        self.repo["add_class_members"].assert_not_called()

    def test_remove_member_not_found(self):
        self.assertEqual(self.client.delete("/api/v1/admin/classes/7/members/3").status_code, 204)
        self.repo["remove_class_member"].return_value = False
        self.assertEqual(self.client.delete("/api/v1/admin/classes/7/members/3").status_code, 404)

    def test_activate_conflict_and_unknown(self):
        self.repo["set_class_active"].side_effect = asyncpg.UniqueViolationError()
        self.assertEqual(self.client.post("/api/v1/admin/classes/7/activate").status_code, 409)
        self.repo["admin_get_class"].return_value = None
        self.assertEqual(self.client.post("/api/v1/admin/classes/7/deactivate").status_code, 404)
