-- Latihan kelas selalu satu percobaan; batas percobaan tidak lagi diatur per penugasan kelas.
-- Kelebihan percobaan untuk kasus khusus tetap lewat class_scenario_overrides.max_attempts (total, bukan tambahan).
-- Dicek sebelum migrasi: tidak ada baris class_scenarios dengan max_attempts > 1, jadi tidak ada data yang hilang.
-- Constraint class_scenarios_max_attempts_check ikut terhapus bersama kolomnya.
ALTER TABLE public.class_scenarios DROP COLUMN max_attempts;
