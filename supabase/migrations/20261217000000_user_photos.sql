-- Foto profil: berkasnya di bucket privat profile-photos (Supabase Storage), di sini hanya penunjuk dan waktunya.
-- photo_path berisi nama objek di bucket; photo_updated_at dipakai frontend sebagai versi (cache) foto.
ALTER TABLE public.users
    ADD COLUMN photo_path text,
    ADD COLUMN photo_updated_at timestamptz,
    ADD CONSTRAINT users_photo_check
        CHECK ((photo_path IS NULL) = (photo_updated_at IS NULL)
               AND (photo_path IS NULL OR char_length(photo_path) BETWEEN 1 AND 200));

-- Bucket privat tanpa policy di storage.objects: hanya kunci layanan (backend) yang bisa mengakses.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('profile-photos', 'profile-photos', false, 153600, ARRAY['image/webp', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO NOTHING;

-- Aksi audit baru: admin mengubah atau menghapus akun (termasuk foto).
ALTER TABLE public.admin_audit_log
    DROP CONSTRAINT admin_audit_log_action_check,
    ADD CONSTRAINT admin_audit_log_action_check
        CHECK (action IN ('issue_reset_token', 'create_user', 'resend_activation',
                          'dismiss_reset_request', 'update_user', 'delete_user'));
