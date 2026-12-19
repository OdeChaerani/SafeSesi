-- Judul fakta tersembunyi (scenario_hidden_facts.short_title) pada empat skenario seed dipertegas
-- agar Peran C (prompt 1.1.0) menilai "inti topik" dari judul yang tidak ambigu.
--
-- Pencocokan ketat: judul skenario seed + kode fakta + judul LAMA persis. Skenario buatan dosen tidak
-- ikut berubah, dan menjalankan migrasi dua kali tidak mengubah apa pun (judul lama sudah tidak ada).
-- Skenario 'Sulit rutin bergerak (Kelas Uji, DEV)' adalah salinan skenario Rina dari seed.sql (data uji lokal).
--
-- Tempat judul disimpan:
--   scenario_hidden_facts.short_title   -> DIUBAH di sini (init_schema.sql baris 668-672)
--   sessions.scenario_snapshot (jsonb)  -> TIDAK diubah: snapshot dibekukan saat sesi dibuat (init_schema.sql baris 788)
--   session_topics.name                 -> TIDAK diubah: harus tetap sama dengan snapshot sesinya; sesi lanjutan memakai snapshot
--                                          sesi induk, jadi catatan topik tetap cocok lewat nama (init_schema.sql baris 757)
-- Sesi yang sudah berjalan tetap memakai judul lama; hanya sesi baru yang memakai judul baru.
--
-- Satu blok DO berjalan atomik: gagal di tengah = tidak ada yang berubah. Jumlah baris dicetak lewat NOTICE.
--
-- SQL pembalik (jalankan manual bila perlu, pencocokan sama ketatnya):
--   UPDATE public.scenario_hidden_facts f SET short_title = r.judul_lama
--   FROM public.scenarios s,
--        (VALUES ('Diminta berhenti merokok', 'H1', 'Pengalaman mencoba berhenti', 'Pengalaman mencoba berhenti merokok'),
--                ('Kewalahan membagi waktu', 'H4', 'Pengalaman bersama orang tua soal tanggung jawab', 'Orang tua mempertanyakan tanggung jawab yang tidak dituntaskan'),
--                ('Sulit rutin bergerak', 'H3', 'Rasa kecewa karena pola mulai lalu berhenti', 'Rasa kecewa karena kebiasaan jalan pagi terhenti'),
--                ('Sulit rutin bergerak (Kelas Uji, DEV)', 'H3', 'Rasa kecewa karena pola mulai lalu berhenti', 'Rasa kecewa karena kebiasaan jalan pagi terhenti'),
--                ('Ragu melanjutkan kuliah', 'H4', 'Rasa malu dan takut gagal lagi', 'Malu pernah berhenti kuliah dan takut gagal lagi')
--        ) AS r(judul_skenario, kode, judul_lama, judul_baru)
--   WHERE s.id = f.scenario_id AND s.title = r.judul_skenario AND f.code = r.kode AND f.short_title = r.judul_baru;
DO $$
DECLARE
    v_rows integer;
BEGIN
    UPDATE public.scenario_hidden_facts f
    SET short_title = r.judul_baru
    FROM public.scenarios s,
         (VALUES
            ('Diminta berhenti merokok', 'H1', 'Pengalaman mencoba berhenti', 'Pengalaman mencoba berhenti merokok'),
            ('Kewalahan membagi waktu', 'H4', 'Pengalaman bersama orang tua soal tanggung jawab', 'Orang tua mempertanyakan tanggung jawab yang tidak dituntaskan'),
            ('Sulit rutin bergerak', 'H3', 'Rasa kecewa karena pola mulai lalu berhenti', 'Rasa kecewa karena kebiasaan jalan pagi terhenti'),
            ('Sulit rutin bergerak (Kelas Uji, DEV)', 'H3', 'Rasa kecewa karena pola mulai lalu berhenti', 'Rasa kecewa karena kebiasaan jalan pagi terhenti'),
            ('Ragu melanjutkan kuliah', 'H4', 'Rasa malu dan takut gagal lagi', 'Malu pernah berhenti kuliah dan takut gagal lagi')
         ) AS r(judul_skenario, kode, judul_lama, judul_baru)
    WHERE s.id = f.scenario_id
      AND s.title = r.judul_skenario
      AND f.code = r.kode
      AND f.short_title = r.judul_lama;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RAISE NOTICE 'scenario_hidden_facts.short_title diubah: % baris', v_rows;
END
$$;
