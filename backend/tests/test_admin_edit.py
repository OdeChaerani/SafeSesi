"""Admin mengubah, menghapus, dan memberi foto pada akun; penayangan foto menurut hak lihat."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import asyncpg
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api import admin, photos
from api.deps import get_current_user, get_db
from services import storage
from tests.base import BaseTestCase
from tests.test_auth import _settings

ADMIN = {"id": 1, "name": "Admin", "email": "a@s.ac.id", "role": "admin"}
WEBP = b"RIFF\x10\x00\x00\x00WEBPVP8 " + b"\x00" * 16
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 16


def _unique(name):
    exc = asyncpg.UniqueViolationError("duplikat")
    exc.constraint_name = name
    return exc


class _Base(BaseTestCase):
    def _app(self, *routers):
        self.current = dict(ADMIN)
        app = FastAPI()
        for router in routers:
            app.include_router(router, prefix="/api/v1")
        conn = self.create_mock_connection()

        async def fake_db():
            yield conn

        app.dependency_overrides[get_db] = fake_db
        app.dependency_overrides[get_current_user] = lambda: self.current
        self.client = TestClient(app)

    def _patch(self, target, **kwargs):
        mock = AsyncMock(**kwargs)
        p = patch(target, mock)
        p.start()
        self.addCleanup(p.stop)
        return mock


class TestUpdateUser(_Base):
    def setUp(self):
        self._app(admin.router)
        self.target = {"id": 20, "name": "Ani", "email": "ani@s.ac.id", "role": "student", "npm": "DEV1", "asal_institusi": None, "nip": None}
        self.edit = self._patch("services.admin_users.get_user_for_admin_edit", return_value=self.target)
        self.identity = self._patch("services.admin_users.update_user_identity")
        self.profile = self._patch("services.admin_users.update_profile_fields")
        self.audit = self._patch("services.admin_users.log_admin_action")

    def _patch_user(self, body, user_id=20):
        return self.client.patch(f"/api/v1/admin/users/{user_id}", json=body)

    def test_changes_only_what_was_sent(self):
        res = self._patch_user({"name": "  Ani Baru "})
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(self.identity.await_args.args[1:], (20, "Ani Baru", "ani@s.ac.id"))
        self.assertEqual(self.profile.await_args.args[1:], (20, "student", "DEV1", None, None))
        self.assertEqual(self.audit.await_args.args[1:], (1, 20, "update_user", None))

    def test_npm_is_normalized_and_email_changes(self):
        res = self._patch_user({"email": "baru@s.ac.id", "npm": " dev 2 "})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.identity.await_args.args[1:], (20, "Ani", "baru@s.ac.id"))
        self.assertEqual(self.profile.await_args.args[3], "dev2")

    def test_clearing_npm_requires_institution(self):
        res = self._patch_user({"npm": ""})
        self.assertEqual((res.status_code, res.json()["field"]), (422, "asal_institusi"))
        self.identity.assert_not_awaited()

    def test_field_of_other_role_rejected(self):
        res = self._patch_user({"nip": "X1"})
        self.assertEqual((res.status_code, res.json()["field"]), (422, "nip"))

    def test_duplicates_report_the_field(self):
        self.identity.side_effect = _unique("uq_users_email_active")
        self.assertEqual(self._patch_user({"email": "dipakai@s.ac.id"}).json()["field"], "email")
        self.identity.side_effect = None
        self.profile.side_effect = _unique("uq_students_npm")
        res = self._patch_user({"npm": "DEV9"})
        self.assertEqual((res.status_code, res.json()["field"]), (409, "npm"))

    def test_unknown_account_404(self):
        self.edit.return_value = None
        self.assertEqual(self._patch_user({"name": "X"}).status_code, 404)

    def test_other_admin_cannot_be_edited_but_self_name_can(self):
        self.edit.return_value = {**self.target, "id": 7, "role": "admin"}
        self.assertEqual(self._patch_user({"name": "X"}, 7).status_code, 403)
        self.edit.return_value = {**self.target, "id": 1, "role": "admin", "npm": None}
        self.assertEqual(self._patch_user({"name": "Admin Baru"}, 1).status_code, 200)
        res = self._patch_user({"email": "lain@s.ac.id"}, 1)
        self.assertEqual((res.status_code, res.json()["field"]), (422, "email"))

    def test_non_admin_forbidden(self):
        self.current = {**ADMIN, "id": 5, "role": "lecturer"}
        self.assertEqual(self._patch_user({"name": "X"}).status_code, 403)
        self.identity.assert_not_awaited()


class TestDeleteUser(_Base):
    def setUp(self):
        self._app(admin.router)
        self.target = self._patch("services.admin_users.get_user_for_admin_reset", return_value={"id": 20, "role": "student", "activated_at": None})
        self.delete = self._patch("services.admin_users.soft_delete_user")
        self.audit = self._patch("services.admin_users.log_admin_action")
        self.remove = self._patch("services.profile_photos.storage.remove")

    def _delete(self, user_id=20):
        return self.client.delete(f"/api/v1/admin/users/{user_id}")

    def test_soft_deletes_audits_and_keeps_photo(self):
        self.assertEqual(self._delete().status_code, 204)
        self.assertEqual(self.audit.await_args.args[1:], (1, 20, "delete_user", None))
        self.remove.assert_not_awaited()  # foto ikut kembali saat dipulihkan

    def test_cannot_delete_self_or_admin(self):
        self.assertEqual(self._delete(1).status_code, 400)
        self.target.return_value = {"id": 7, "role": "admin", "activated_at": None}
        self.assertEqual(self._delete(7).status_code, 403)
        self.delete.assert_not_awaited()

    def test_unknown_or_already_deleted_is_404(self):
        self.target.return_value = None
        self.assertEqual(self._delete().status_code, 404)
        self.target.return_value = {"id": 20, "role": "student", "activated_at": None}
        self.delete.side_effect = LookupError(20)
        self.assertEqual(self._delete().status_code, 404)
        self.audit.assert_not_awaited()

    def test_storage_failure_does_not_undo_deletion(self):
        self.remove.side_effect = storage.StorageError("mati")
        self.assertEqual(self._delete().status_code, 204)

    def test_non_admin_forbidden(self):
        self.current = {**ADMIN, "id": 5, "role": "student"}
        self.assertEqual(self._delete().status_code, 403)
        self.delete.assert_not_awaited()


class TestRestoreUser(_Base):
    def setUp(self):
        self._app(admin.router)
        self.restore = self._patch("services.admin_users.restore_user", return_value=True)
        self.audit = self._patch("services.admin_users.log_admin_action")

    def _restore(self):
        return self.client.post("/api/v1/admin/users/20/restore")

    def test_restores_and_audits(self):
        self.assertEqual(self._restore().status_code, 204)
        self.assertEqual(self.audit.await_args.args[1:], (1, 20, "restore_user", None))

    def test_not_deleted_is_404(self):
        self.restore.return_value = False
        self.assertEqual(self._restore().status_code, 404)
        self.audit.assert_not_awaited()

    def test_email_taken_meanwhile_is_409(self):
        self.restore.side_effect = _unique("uq_users_email_active")
        self.assertEqual(self._restore().status_code, 409)

    def test_non_admin_forbidden(self):
        self.current = {**ADMIN, "id": 5, "role": "lecturer"}
        self.assertEqual(self._restore().status_code, 403)
        self.restore.assert_not_awaited()


class TestPutPhoto(_Base):
    def setUp(self):
        self._app(admin.router)
        self._patch("services.profile_photos.get_user_for_admin_edit", return_value={"id": 20, "role": "student", "npm": "DEV-20", "nip": None})
        self.swap = self._patch("services.profile_photos.swap_photo", return_value=(True, "20/lama.webp", 1700000000))
        self.audit = self._patch("services.profile_photos.log_admin_action")
        self.upload = self._patch("services.profile_photos.storage.upload")
        self.remove = self._patch("services.profile_photos.storage.remove")
        p = patch("api.admin.get_settings", return_value=_settings())
        p.start()
        self.addCleanup(p.stop)

    def _put(self, data=WEBP, content_type="image/webp"):
        return self.client.put("/api/v1/admin/users/20/photo", content=data, headers={"Content-Type": content_type})

    def test_stores_new_object_then_drops_old_one(self):
        res = self._put()
        self.assertEqual((res.status_code, res.json()), (200, {"photo_v": 1700000000}))
        path = self.upload.await_args.args[1]
        self.assertRegex(path, r"^mahasiswa/DEV20_\d{8}-\d{6}_[0-9a-f]{6}\.webp$")
        self.assertEqual(self.swap.await_args.args[2], path)
        self.assertEqual(self.remove.await_args.args[1], "20/lama.webp")

    def test_rejects_wrong_type_size_and_content(self):
        self.assertEqual(self._put(content_type="image/gif").status_code, 415)
        self.assertEqual(self._put(data=WEBP + b"x" * 154_000).status_code, 413)
        self.assertEqual(self._put(data=b"bukan gambar", content_type="image/jpeg").status_code, 422)
        self.assertEqual(self._put(data=JPEG, content_type="image/webp").status_code, 422)  # tipe tidak cocok isi
        self.upload.assert_not_awaited()

    def test_database_failure_removes_new_object(self):
        self.swap.side_effect = RuntimeError("db mati")
        client = TestClient(self.client.app, raise_server_exceptions=False)
        res = client.put("/api/v1/admin/users/20/photo", content=WEBP, headers={"Content-Type": "image/webp"})
        self.assertEqual(res.status_code, 500)
        self.assertEqual(self.remove.await_args.args[1], self.upload.await_args.args[1])

    def test_missing_storage_config_is_503_with_clear_message(self):
        self.upload.side_effect = storage.StorageError("Penyimpanan foto belum dikonfigurasi (SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY).")
        res = self._put()
        self.assertEqual(res.status_code, 503)
        self.assertIn("belum dikonfigurasi", res.json()["detail"])
        self.swap.assert_not_awaited()

    def test_account_deleted_meanwhile_drops_new_object(self):
        self.swap.return_value = (False, None, None)
        self.assertEqual(self._put().status_code, 404)
        self.assertEqual(self.remove.await_args.args[1], self.upload.await_args.args[1])

    def test_non_admin_forbidden(self):
        self.current = {**ADMIN, "id": 5, "role": "lecturer"}
        self.assertEqual(self._put().status_code, 403)
        self.upload.assert_not_awaited()

    def test_delete_photo(self):
        res = self.client.delete("/api/v1/admin/users/20/photo")
        self.assertEqual(res.status_code, 204)
        self.assertIsNone(self.swap.await_args.args[2])
        self.assertEqual(self.remove.await_args.args[1], "20/lama.webp")


class TestServePhoto(_Base):
    def setUp(self):
        self._app(photos.router)
        self.current = {"id": 20, "name": "Ani", "role": "student"}
        self.path = self._patch("api.photos.get_photo_path", return_value="20/foto.webp")
        self.teaches = self._patch("api.photos.lecturer_teaches_student", return_value=True)
        self.download = self._patch("api.photos.storage.download", return_value=(WEBP, "image/webp"))

    def _get(self, user_id=20):
        return self.client.get(f"/api/v1/users/{user_id}/photo")

    def test_owner_admin_and_classmate_lecturer_can_view(self):
        res = self._get()
        self.assertEqual((res.status_code, res.content, res.headers["content-type"]), (200, WEBP, "image/webp"))
        self.assertIn("private", res.headers["cache-control"])
        self.current = dict(ADMIN)
        self.assertEqual(self._get().status_code, 200)
        self.current = {"id": 9, "name": "Dosen", "role": "lecturer"}
        self.assertEqual(self._get().status_code, 200)
        self.teaches.assert_awaited_once()

    def test_others_get_404_like_a_missing_photo(self):
        self.current = {"id": 21, "name": "Budi", "role": "student"}
        self.assertEqual(self._get().status_code, 404)
        self.current = {"id": 9, "name": "Dosen", "role": "lecturer"}
        self.teaches.return_value = False
        self.assertEqual(self._get().status_code, 404)
        self.download.assert_not_awaited()

    def test_no_photo_or_missing_object_is_404(self):
        self.path.return_value = None
        self.assertEqual(self._get().status_code, 404)
        self.path.return_value = "20/foto.webp"
        self.download.return_value = None
        self.assertEqual(self._get().status_code, 404)

    def test_storage_down_is_503(self):
        self.download.side_effect = storage.StorageError("mati")
        self.assertEqual(self._get().status_code, 503)


class TestStorageConfig(BaseTestCase):
    def test_unconfigured_storage_fails_clearly_without_network(self):
        for call in (storage.upload(_settings(SUPABASE_URL="", SUPABASE_SERVICE_ROLE_KEY=""), "a/b.webp", b"x", "image/webp"),
                     storage.download(_settings(SUPABASE_URL="http://x", SUPABASE_SERVICE_ROLE_KEY=""), "a/b.webp")):
            with self.assertRaisesRegex(storage.StorageError, "belum dikonfigurasi"):
                self.run_async(call)
