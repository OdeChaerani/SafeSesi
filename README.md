# counseling-client-simulator
Simulator klien virtual berbasis LLM untuk pelatihan komunikasi konseling, dengan Client State dinamis serta evaluasi keterampilan komunikasi dengan Framework MITI.

## Deploy ke VPS (Docker Compose)

Frontend dan backend dalam satu domain; database tetap di luar (mis. Supabase).

1. Arahkan DNS domain ke IP VPS, buka port 80 dan 443.
2. Isi `backend/.env` di server (tanpa di-commit): `DATABASE_URL`, `GEMINI_API_KEY`, `JWT_SECRET` acak
   minimal 32 karakter, dan variabel lain dari `backend/.env.example`.
3. Jalankan dari root repo:

```
SITE_ADDRESS=safesesi.example.com VITE_ADMIN_CONTACT=admin@kampus.ac.id docker compose up -d --build
```

Sertifikat HTTPS dibuat otomatis. Tanpa `SITE_ADDRESS`, app jalan di `https://localhost` dengan sertifikat
buatan sendiri (browser akan memperingatkan). Agar tidak diketik tiap deploy, simpan kedua variabel itu di
berkas `.env` di root repo.
