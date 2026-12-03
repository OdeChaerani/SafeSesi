-- Tenggat latihan kelas, diisi dosen saat menetapkan skenario ke kelas.
-- due_at kosong = tanpa tenggat. lock_after_due = true: setelah tenggat latihan tidak bisa dimulai lagi
-- (false: tetap bisa dikerjakan dan hanya berlabel terlambat). Tidak ada tabel atau fungsi baru,
-- dan hak akses tabel class_scenarios tidak berubah.
ALTER TABLE public.class_scenarios
    ADD COLUMN due_at timestamptz,
    ADD COLUMN lock_after_due boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT class_scenarios_lock_needs_due CHECK (NOT lock_after_due OR due_at IS NOT NULL);
