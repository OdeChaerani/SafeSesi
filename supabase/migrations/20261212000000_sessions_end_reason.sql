-- Penyebab sesi berakhir: 'manual' (mahasiswa mengakhiri) atau 'idle' (berakhir otomatis karena tidak ada
-- aktivitas melebihi IDLE_LIMIT_MINUTES). NULL pada sesi yang belum berakhir dan pada sesi lama;
-- sesi lama berstatus 'completed' dibaca sebagai 'manual' oleh aplikasi (tanpa mengubah data yang ada).
ALTER TABLE public.sessions
    ADD COLUMN end_reason text,
    ADD CONSTRAINT sessions_end_reason_check CHECK (end_reason IS NULL OR end_reason IN ('manual', 'idle')),
    ADD CONSTRAINT sessions_end_reason_status_check CHECK (end_reason IS NULL OR status = 'completed');
