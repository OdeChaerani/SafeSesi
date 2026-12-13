-- Permintaan atur ulang kata sandi dari pengguna yang lupa. Admin melihat daftarnya, lalu menerbitkan
-- tautan reset yang sudah ada (api/admin.py) dan menyampaikannya sendiri; kata sandi tidak pernah dilihat admin.
-- Yang disimpan hanya user_id: email yang diketik pemohon tidak dicatat, jadi tidak ada data dari
-- orang yang bukan pengguna terdaftar. Permintaan terbuka = handled_at kosong.
-- Satu pengguna paling banyak punya satu permintaan terbuka, jadi mengirim berulang tidak menumpuk daftar.
CREATE TABLE public.password_reset_requests (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    bigint NOT NULL REFERENCES public.users (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    handled_at timestamptz,
    handled_by bigint REFERENCES public.users (id),
    outcome    text
        CONSTRAINT password_reset_requests_outcome_check CHECK (outcome IN ('link_issued', 'dismissed')),
    -- Ditangani = ketiganya terisi; terbuka = ketiganya kosong.
    CONSTRAINT password_reset_requests_handled_check
        CHECK ((handled_at IS NULL) = (handled_by IS NULL) AND (handled_at IS NULL) = (outcome IS NULL))
);

CREATE UNIQUE INDEX uq_password_reset_requests_open ON public.password_reset_requests (user_id) WHERE handled_at IS NULL;
CREATE INDEX idx_password_reset_requests_open_created ON public.password_reset_requests (created_at) WHERE handled_at IS NULL;

-- Sama seperti tabel lain: RLS aktif tanpa policy, dan role API Supabase tidak diberi akses.
ALTER TABLE public.password_reset_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.password_reset_requests FROM anon, authenticated;

-- Admin bisa menolak permintaan tanpa menerbitkan tautan; aksinya dicatat di log audit.
ALTER TABLE public.admin_audit_log
    DROP CONSTRAINT admin_audit_log_action_check,
    ADD CONSTRAINT admin_audit_log_action_check
        CHECK (action IN ('issue_reset_token', 'create_user', 'resend_activation', 'dismiss_reset_request'));
