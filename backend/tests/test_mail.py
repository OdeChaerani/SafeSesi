"""Email aktivasi dan atur ulang kata sandi: SMTP dan API Brevo selalu di-mock, tidak ada email yang benar-benar dikirim."""
from __future__ import annotations

import asyncio
import json
import smtplib
from unittest.mock import MagicMock, patch

import httpx

from services import mail
from tests.base import BaseTestCase
from tests.test_auth import _settings

USER = {"id": 20, "name": "Mhs", "email": "m@s.ac.id"}


def _cfg(**kw):
    return _settings(SMTP_HOST="smtp.contoh.id", SMTP_USER="u", SMTP_PASSWORD="p", SMTP_FROM="SafeSesi <a@s.id>", **kw)


def _server(starttls: bool = True) -> MagicMock:
    server = MagicMock()
    server.__enter__.return_value = server
    server.has_extn.return_value = starttls
    return server


class TestMail(BaseTestCase):
    def _send(self, server, settings=None, count=1):
        settings = settings or _cfg()
        messages = [mail.reset_mail(settings, USER, "https://web/reset#token=abc") for _ in range(count)]
        with patch("services.mail.smtplib.SMTP", return_value=server):
            return asyncio.run(mail.deliver(settings, messages)), messages

    def test_sends_link_over_tls_after_login(self):
        server = _server()
        result, messages = self._send(server)
        self.assertEqual(result, [True])
        self.assertLess(
            [c[0] for c in server.method_calls].index("starttls"), [c[0] for c in server.method_calls].index("login")
        )
        self.assertEqual((messages[0]["To"], messages[0]["From"]), ("m@s.ac.id", "SafeSesi <a@s.id>"))
        self.assertIn("https://web/reset#token=abc", messages[0].get_content())

    def test_not_configured_sends_nothing(self):
        with patch("services.mail.smtplib.SMTP") as smtp:
            self.assertEqual(asyncio.run(mail.deliver(_settings(), [MagicMock()])), [None])
        smtp.assert_not_called()

    def test_refuses_remote_server_without_tls(self):
        server = _server(starttls=False)
        result, _ = self._send(server)
        self.assertEqual(result, [False])
        server.login.assert_not_called()
        server.send_message.assert_not_called()

    def test_one_rejected_message_does_not_stop_the_rest(self):
        server = _server()
        server.send_message.side_effect = [smtplib.SMTPRecipientsRefused({}), None]
        result, _ = self._send(server, count=2)
        self.assertEqual(result, [False, True])

    def test_login_failure_is_reported_not_raised(self):
        server = _server()
        server.login.side_effect = smtplib.SMTPAuthenticationError(535, b"ditolak")
        result, _ = self._send(server, count=2)
        self.assertEqual(result, [False, False])

    def _send_brevo(self, handler, count=1):
        settings = _settings(BREVO_API_KEY="kunci", SMTP_FROM="SafeSesi <a@s.id>")
        messages = [mail.reset_mail(settings, USER, "https://web/reset#token=abc") for _ in range(count)]
        client = httpx.Client
        mocked = lambda **kw: client(transport=httpx.MockTransport(handler), **kw)
        with patch("services.mail.httpx.Client", mocked), patch("services.mail.smtplib.SMTP") as smtp:
            result = asyncio.run(mail.deliver(settings, messages))
        smtp.assert_not_called()
        return result

    def test_brevo_key_sends_over_api_instead_of_smtp(self):
        requests = []

        def handler(request):
            requests.append(request)
            return httpx.Response(201, json={"messageId": "x"})

        self.assertEqual(self._send_brevo(handler), [True])
        self.assertEqual(requests[0].headers["api-key"], "kunci")
        body = json.loads(requests[0].content)
        self.assertEqual(body["sender"], {"email": "a@s.id", "name": "SafeSesi"})
        self.assertEqual(body["to"], [{"email": "m@s.ac.id"}])
        self.assertIn("https://web/reset#token=abc", body["textContent"])

    def test_brevo_rejection_does_not_stop_the_rest(self):
        statuses = iter([400, 201])
        self.assertEqual(self._send_brevo(lambda r: httpx.Response(next(statuses)), count=2), [False, True])

    def test_brevo_network_error_is_reported_not_raised(self):
        def handler(request):
            raise httpx.ConnectError("putus", request=request)

        self.assertEqual(self._send_brevo(handler), [False])
