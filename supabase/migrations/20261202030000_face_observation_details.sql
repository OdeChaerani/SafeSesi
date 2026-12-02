-- Pengamatan wajah (Rubrik 2.6): selain label teratas, simpan peluang 7 kelas, keyakinan pendeteksi wajah,
-- dan jumlah wajah di frame. Alasan frame tidak layak (no_face, low_confidence, face_too_small) ada di kolom note.
-- face_observations.session_id sudah ON DELETE CASCADE (data wajah ikut terhapus bersama sesi).
-- Tidak ada hak baru: kolom mengikuti hak tabel face_observations yang sudah ada.

ALTER TABLE public.face_observations
    ADD COLUMN scores jsonb,
    ADD COLUMN detection_confidence numeric(5,4),
    ADD COLUMN face_count smallint,
    ADD CONSTRAINT face_observations_scores_check CHECK (scores IS NULL OR jsonb_typeof(scores) = 'object'),
    ADD CONSTRAINT face_observations_confidence_check CHECK (detection_confidence IS NULL OR detection_confidence BETWEEN 0 AND 1),
    ADD CONSTRAINT face_observations_face_count_check CHECK (face_count IS NULL OR face_count >= 0),
    -- Kiriman ulang batch (jaringan gagal) tidak menggandakan data.
    ADD CONSTRAINT face_observations_session_time_key UNIQUE (session_id, time_ms);
