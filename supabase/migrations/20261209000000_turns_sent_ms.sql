-- Waktu kirim giliran (ms sejak awal sesi), terpisah dari start_ms/end_ms (awal dan akhir ucapan).
-- NULL pada giliran lama: tampilan memakai akhir ucapan sebagai gantinya.
ALTER TABLE public.turns
    ADD COLUMN sent_ms integer,
    ADD CONSTRAINT turns_sent_ms_check CHECK (sent_ms IS NULL OR sent_ms >= 0);
