-- Pengaturan khusus per mahasiswa pada satu latihan kelas, diberikan dosen (mis. sesi terputus karena gangguan internet).
-- due_at menggantikan tenggat kelas untuk mahasiswa itu; max_attempts menggantikan batas percobaan kelas.
-- Kolom kosong = mengikuti pengaturan kelas. Aturan kunci setelah tenggat tetap ikut penugasan kelas.
-- Syarat pemberian (dosen mengelola kelas, mahasiswa anggota aktif) dijaga di backend, bukan di sini.
-- Baris ikut terhapus bila penugasan skenarionya dihapus dari kelas.
CREATE TABLE public.class_scenario_overrides (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    class_id     bigint NOT NULL,
    scenario_id  bigint NOT NULL,
    student_id   bigint NOT NULL REFERENCES public.users (id),
    due_at       timestamptz,
    max_attempts smallint
        CONSTRAINT class_scenario_overrides_attempts_check CHECK (max_attempts BETWEEN 1 AND 5),
    reason       text
        CONSTRAINT class_scenario_overrides_reason_check CHECK (char_length(reason) BETWEEN 1 AND 500),
    created_by   bigint NOT NULL REFERENCES public.users (id),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT class_scenario_overrides_key UNIQUE (class_id, scenario_id, student_id),
    CONSTRAINT class_scenario_overrides_assignment_fkey
        FOREIGN KEY (class_id, scenario_id) REFERENCES public.class_scenarios (class_id, scenario_id) ON DELETE CASCADE,
    CONSTRAINT class_scenario_overrides_gives_something CHECK (due_at IS NOT NULL OR max_attempts IS NOT NULL)
);

CREATE TRIGGER trg_class_scenario_overrides_updated BEFORE UPDATE ON public.class_scenario_overrides
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Sama seperti tabel lain: RLS aktif tanpa policy, dan role API Supabase tidak diberi akses.
-- Backend memakai role postgres lewat DATABASE_URL, jadi tidak ada GRANT tambahan.
ALTER TABLE public.class_scenario_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.class_scenario_overrides FROM anon, authenticated;
