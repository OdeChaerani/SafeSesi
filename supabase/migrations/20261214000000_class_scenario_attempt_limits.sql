-- Aturan percobaan pada penugasan latihan kelas, diisi dosen saat menugaskan.
-- max_attempts: batas percobaan per mahasiswa (percobaan = sesi pertama beserta sesi lanjutannya; sesi tanpa
-- percakapan tidak dihitung). required_sessions: jumlah sesi dalam satu percobaan agar percobaan itu lengkap.
-- Penugasan yang sudah ada menjadi 1 percobaan dan 1 sesi. Tidak ada tabel atau fungsi baru,
-- dan hak akses tabel class_scenarios tidak berubah.
ALTER TABLE public.class_scenarios
    ADD COLUMN max_attempts smallint NOT NULL DEFAULT 1
        CONSTRAINT class_scenarios_max_attempts_check CHECK (max_attempts BETWEEN 1 AND 5),
    ADD COLUMN required_sessions smallint NOT NULL DEFAULT 1
        CONSTRAINT class_scenarios_required_sessions_check CHECK (required_sessions BETWEEN 1 AND 5);
