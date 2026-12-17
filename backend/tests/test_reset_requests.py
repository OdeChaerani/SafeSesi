"""Permintaan atur ulang kata sandi: formulir lupa kata sandi (publik) dan daftar serta penanganannya oleh admin."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from api import admin, auth
from api.deps import get_current_user, get_db
from core import rate_limit
from repositories import password_reset
from tests.base import BaseTestCase
from tests.test_auth import _settings

ADMIN = {"id": 1, "name": "Admin", "email": "a@s.ac.id", "role": "admin"}


class TestForgotPassword(BaseTestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(auth.router, prefix="/api/v1")
        self.conn = self.create_mock_connection()

        async def fake_db():
            yield self.conn

        app.dependency_overrides[get_db] = fake_db
        self.client = TestClient(app)
        rate_limit.set_store(None)
        self.addCleanup(rate_limit.set_store, None)
        self.find = AsyncMock(return_value={"id": 20})
        self.open = AsyncMock()
        for p in (
            patch("api.auth.get_settings", return_value=_settings(RATE_LIMIT_ENABLED=True)),
            patch("services.account_activation.find_requestable_user", self.find),
            patch("services.account_activation.open_request", self.open),
        ):
            p.start()
            self.addCleanup(p.stop)

    def _ask(self, email="m@s.ac.id"):
        return self.client.post("/api/v1/auth/forgot-password", json={"email": email})

    def test_registered_email_opens_request(self):
        res = self._ask()
        self.assertEqual(res.status_code, 202)
        self.open.assert_awaited_once()
        self.assertEqual(self.open.await_args.args[1], 20)

    def test_unknown_email_gets_identical_answer_and_opens_nothing(self):
        known = self._ask()
        self.find.return_value = None
        unknown = self._ask("tidak.ada@s.ac.id")
        self.assertEqual((unknown.status_code, unknown.json()), (known.status_code, known.json()))
        self.assertEqual(self.open.await_count, 1)

    def _with_smtp(self, sent):
        settings = _settings(RATE_LIMIT_ENABLED=True, SMTP_HOST="smtp.contoh.id")
        issue = AsyncMock(return_value={"id": 20, "name": "Mhs", "email": "m@s.ac.id"})
        deliver = AsyncMock(return_value=[sent])
        for p in (
            patch("api.auth.get_settings", return_value=settings),
            patch("services.account_activation.issue_reset_token", issue),
            patch("services.account_activation.mail.deliver", deliver),
            patch("services.account_activation._FORGOT_MIN_S", 0),
        ):
            p.start()
            self.addCleanup(p.stop)
        return issue, deliver

    def test_smtp_sends_link_to_owner_without_bothering_admin(self):
        issue, deliver = self._with_smtp(True)
        res = self._ask()
        self.assertEqual(res.status_code, 202)
        message = deliver.await_args.args[1][0]
        self.assertEqual(message["To"], "m@s.ac.id")
        self.assertIn("/reset-password#token=", message.get_content())
        self.assertNotIn("token", res.text)
        self.open.assert_not_awaited()

    def test_failed_send_falls_back_to_admin_list(self):
        self._with_smtp(False)
        self.assertEqual(self._ask().status_code, 202)
        self.open.assert_awaited_once()

    def test_unknown_email_issues_and_sends_nothing(self):
        issue, deliver = self._with_smtp(True)
        self.find.return_value = None
        self.assertEqual(self._ask().status_code, 202)
        issue.assert_not_awaited()
        deliver.assert_not_awaited()

    def test_one_inbox_cannot_be_flooded(self):
        self._with_smtp(True)
        self.assertEqual([self._ask().status_code for _ in range(4)], [202, 202, 202, 429])

    def test_bad_email_format_rejected(self):
        self.assertEqual(self._ask("bukan-email").status_code, 422)
        self.open.assert_not_awaited()

    def test_rate_limited_per_ip_even_for_unknown_emails(self):
        self.find.return_value = None
        with patch.dict(rate_limit.RULES, {"forgot_password": (3, 60)}):
            codes = [self._ask(f"x{i}@s.ac.id").status_code for i in range(5)]
        self.assertEqual(codes, [202, 202, 202, 429, 429])


class TestRequestRepository(BaseTestCase):
    def setUp(self):
        self.conn = self.create_mock_connection()
        self.conn.fetchrow.return_value = None

    def test_only_active_non_admin_accounts_can_request(self):
        self.run_async(password_reset.find_requestable_user(self.conn, " M@S.ac.id "))
        query, email = self.conn.fetchrow.await_args.args
        for fragment in ("deleted_at IS NULL", "activated_at IS NOT NULL", "role <> 'admin'"):
            self.assertIn(fragment, query)
        self.assertEqual(email, "M@S.ac.id")

    def test_repeat_requests_do_not_add_rows(self):
        self.run_async(password_reset.open_request(self.conn, 20))
        self.assertIn("ON CONFLICT (user_id) WHERE handled_at IS NULL DO NOTHING", self.conn.execute.await_args.args[0])

    def test_only_open_requests_can_be_closed(self):
        self.run_async(password_reset.dismiss_request(self.conn, 5, 1))
        self.assertIn("handled_at IS NULL", self.conn.fetchval.await_args.args[0])
        self.run_async(password_reset.close_requests_for_user(self.conn, 20, 1, "link_issued"))
        self.assertIn("handled_at IS NULL", self.conn.execute.await_args.args[0])


class TestAdminRequests(BaseTestCase):
    def setUp(self):
        self.current = dict(ADMIN)
        app = FastAPI()
        app.include_router(admin.router, prefix="/api/v1")
        conn = self.create_mock_connection()

        async def fake_db():
            yield conn

        app.dependency_overrides[get_db] = fake_db
        app.dependency_overrides[get_current_user] = lambda: self.current
        self.client = TestClient(app)
        self.listing = AsyncMock(return_value=[{"id": 1, "user_id": 20, "name": "Mhs"}])
        self.dismiss = AsyncMock(return_value=20)
        self.audit = AsyncMock()
        for p in (
            patch("api.admin.list_open_requests", self.listing),
            patch("services.admin_users.dismiss_request", self.dismiss),
            patch("services.admin_users.log_admin_action", self.audit),
        ):
            p.start()
            self.addCleanup(p.stop)

    def test_list_returns_items_and_total(self):
        body = self.client.get("/api/v1/admin/reset-requests").json()
        self.assertEqual((body["total"], len(body["items"])), (1, 1))

    def test_non_admin_forbidden(self):
        for role in ("student", "lecturer"):
            self.current = {**ADMIN, "id": 5, "role": role}
            self.assertEqual(self.client.get("/api/v1/admin/reset-requests").status_code, 403)
            self.assertEqual(self.client.post("/api/v1/admin/reset-requests/1/dismiss").status_code, 403)
        self.dismiss.assert_not_awaited()

    def test_dismiss_is_audited(self):
        self.assertEqual(self.client.post("/api/v1/admin/reset-requests/1/dismiss").status_code, 204)
        self.assertEqual(self.audit.await_args.args[1:], (1, 20, "dismiss_reset_request", None))

    def test_dismiss_unknown_or_already_handled_is_404_without_audit(self):
        self.dismiss.return_value = None
        self.assertEqual(self.client.post("/api/v1/admin/reset-requests/9/dismiss").status_code, 404)
        self.audit.assert_not_awaited()
        self.assertEqual(self.client.post("/api/v1/admin/reset-requests/0/dismiss").status_code, 422)
