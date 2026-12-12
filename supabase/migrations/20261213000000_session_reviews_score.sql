-- Nilai dosen 0-100 pada tinjauan sesi. Wajib: menandai sesi sebagai ditinjau berarti memberi nilai;
-- catatan tetap opsional. Satu nilai per dosen per sesi (baris yang sama dengan catatan).
-- Aturan "satu sesi dinilai per dosen per mahasiswa per tugas" dijaga di backend, bukan di sini.
-- NOT NULL aman karena tabel belum berisi baris di database lokal; bila ada database lain yang sudah
-- berisi tinjauan lama, baris itu harus ditangani dulu sebelum migrasi ini dijalankan.
ALTER TABLE public.session_reviews
    ADD COLUMN score smallint NOT NULL
    CONSTRAINT session_reviews_score_check CHECK (score BETWEEN 0 AND 100);
