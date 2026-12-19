-- Keputusan Peran A: klien memutuskan berpamitan atau mengakhiri sesi pada giliran ini.
-- Hanya dipakai untuk saran mengakhiri sesi dan audit; tidak memengaruhi disclosure, discord, atau ambivalensi.
-- Tabel yang sudah ada diubah (bukan tabel atau fungsi baru), jadi hak akses tabel tidak berubah.
ALTER TABLE public.client_state_log
    ADD COLUMN client_leaving boolean NOT NULL DEFAULT false,
    ADD COLUMN leaving_reason text;
