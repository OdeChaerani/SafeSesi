-- Rubrik SafeSesi 3.2: bukti skor global dipisah menjadi giliran yang mendukung dan yang membatasi skor.
-- Data lama tidak membedakan keduanya, jadi seluruh evidence_turn_nos dipindah ke supporting_turn_nos.
-- Tidak ada hak baru: kolom mengikuti hak tabel miti_globals yang sudah ada.

ALTER TABLE public.miti_globals
    ADD COLUMN supporting_turn_nos integer[] NOT NULL DEFAULT '{}',
    ADD COLUMN limiting_turn_nos integer[] NOT NULL DEFAULT '{}';

UPDATE public.miti_globals SET supporting_turn_nos = evidence_turn_nos;

ALTER TABLE public.miti_globals DROP COLUMN evidence_turn_nos;
