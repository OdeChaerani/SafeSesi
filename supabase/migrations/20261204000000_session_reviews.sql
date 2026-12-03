-- Tinjauan dosen atas sesi kelas: tag "sudah ditinjau" ditambah catatan opsional, satu baris per dosen per sesi.
-- Tidak ada nilai atau skor: nilai akademik diselesaikan di luar aplikasi. Baris ada = dosen itu sudah menandai.
-- reviewed_at tetap saat catatan diedit; updated_at diisi trigger. Syarat penandaan (sesi kelas selesai,
-- dosen mengelola kelasnya) dijaga di backend, bukan di sini.
CREATE TABLE public.session_reviews (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id  bigint NOT NULL REFERENCES public.sessions (id) ON DELETE CASCADE,
    reviewer_id bigint NOT NULL REFERENCES public.users (id),
    note        text CONSTRAINT session_reviews_note_check CHECK (char_length(note) BETWEEN 1 AND 2000),
    reviewed_at timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT session_reviews_session_reviewer_key UNIQUE (session_id, reviewer_id)
);

CREATE TRIGGER trg_session_reviews_updated BEFORE UPDATE ON public.session_reviews
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Sama seperti tabel lain: RLS aktif tanpa policy, dan role API Supabase tidak diberi akses.
-- Backend memakai role postgres lewat DATABASE_URL, jadi tidak ada GRANT tambahan (seperti admin_audit_log).
ALTER TABLE public.session_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.session_reviews FROM anon, authenticated;

-- Dosen peninjau (ahli atau peneliti) yang boleh menerima data debug evaluasi. Dosen biasa tidak.
-- Ditetapkan lewat SQL manual, tanpa UI admin. Hak akses tabel lecturers tidak berubah.
ALTER TABLE public.lecturers
    ADD COLUMN is_reviewer boolean NOT NULL DEFAULT false;
