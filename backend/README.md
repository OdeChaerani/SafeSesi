# Backend SafeSesi

## Peta folder

Satu permintaan mengalir: `api` (terima dan cek hak akses) → `services` (aturan dan logika) → `repositories`
(query SQL). Router di `api/` dibuat setipis mungkin: tiap endpoint memeriksa akses lalu memanggil satu fungsi
di `services/`. Galat aturan dilempar service sebagai `FieldError` (`core/errors.py`) dan diubah jadi respons
oleh `FieldErrorRoute` (`api/deps.py`). Router dipecah per domain, bukan per peran; hak akses per endpoint
lewat `require_role`.

| Folder | Isi |
|---|---|
| `main.py` | Titik masuk FastAPI: pool database, middleware, memasang semua router. `hf_app.py` membungkusnya untuk Hugging Face. |
| `api/` | Endpoint HTTP per domain: `auth`, `admin` (akun dan foto), `classes` (kelas mahasiswa dan admin), `lecturer` (ringkasan, penugasan, skenario dosen), `reviews`, `sessions`, `evaluations`, `speech`, `face`, `photos`, `scenarios`, `system`. `deps.py` berisi login, cek peran, dan aturan akses sesi. |
| `schemas/` | Bentuk data masuk dan keluar API (Pydantic), satu file per fitur; area dosen ada di `schemas/lecturer/`. |
| `repositories/` | Semua query SQL (asyncpg), satu file per tabel atau fitur; query area dosen ada di `repositories/lecturer/`. Tidak ada aturan bisnis di sini. |
| `services/sessions/`, `services/lecturer/`, `services/auth/`, `services/admin/` | Aturan per domain di luar simulasi: sesi (`start`, `turns`, `views`, `access`), dosen (`classes`, `scenarios`, `reviews`), auth (`sessions`, `activation`), admin (`users`, `photos`). `services/classes.py` untuk kelas. |
| `services/simulation/` | Satu giliran simulasi: Peran A (state klien), B (ucapan klien), C (catatan topik), aturan disclosure, kunci giliran. `orchestrator.py` menyusun urutannya. |
| `services/evaluation/` | Evaluasi MITI: pengodean, aturan penghitungan, ringkasan, dan `service.py` (menjalankan evaluasi di background dan menyusun laporannya). |
| `services/llm/` | Klien Gemini dan konfigurasi model per peran. |
| `services/speech/`, `services/observations/` | Suara (STT, TTS, dan `service.py` untuk alur transkripsi dan audio klien) dan pengamatan wajah/suara. |
| `services/mail.py`, `services/storage.py` | Email (Brevo atau SMTP) dan penyimpanan foto. |
| `prompts/` | Teks prompt per peran dan untuk evaluator (`prompts/miti/` berisi definisi MITI yang dikurasi). |
| `core/` | Konfigurasi, keamanan (kata sandi, token), pembatasan percobaan, kelas galat. |
| `scripts/` | Perintah manual di server (pemulihan akun admin). |
| `tests/` | Tes otomatis tanpa Gemini. `evals/` berisi skrip uji coba LLM sungguhan: jangan dijalankan tanpa sengaja. |

Perintah di bawah dijalankan dari folder `backend/` dengan `DATABASE_URL` terisi di `.env`.

## Docker

```
docker build -t safesesi-backend .
docker run --rm -p 8000:8000 --env-file .env safesesi-backend
```

`.env` tidak ikut masuk image; nilainya dibaca saat container dijalankan. `--env-file` tidak membuang tanda
kutip, jadi tulis `NAMA=nilai` tanpa kutip. Dari dalam container, `127.0.0.1` adalah container itu sendiri:
untuk database atau SMTP lokal pakai `host.docker.internal`.

## Pemulihan akun admin (darurat)

Dipakai bila semua admin lupa kata sandi, atau untuk membuat admin pertama di production.
Dijalankan manual di server, bukan lewat API. Kata sandi diminta lewat prompt tersembunyi dua kali.

Atur ulang kata sandi akun yang ada (semua sesi login akun itu dicabut, akun diaktifkan bila belum):

```
python -m scripts.reset_user_password --email admin@kampus.ac.id
```

Buat admin pertama (hanya bila emailnya belum terdaftar):

```
python -m scripts.reset_user_password --email admin@kampus.ac.id --create-admin --name "Nama Admin"
```

Akun admin sengaja hanya bisa dipulihkan lewat skrip ini. Endpoint `reset-password` di API menolak akun
bertarget admin (403): kalau tidak, satu admin (atau sesi admin yang dicuri) bisa mengambil alih admin lain
cukup dengan menerbitkan tautan reset. Dengan skrip, pemulihan admin mengharuskan akses ke server.

Skrip menolak berjalan bila akun tidak ditemukan atau sudah dihapus, lalu mencetak email akun yang
diubah sebagai konfirmasi. Untuk pengguna biasa, admin memakai tombol/endpoint
`POST /api/v1/admin/users/{id}/reset-password`, bukan skrip ini.

## Email

Brevo (API, wajib di Hugging Face karena port SMTP diblokir): `BREVO_API_KEY` (API key, bukan SMTP key) dan
`SMTP_FROM=SafeSesi <pengirim-terverifikasi@domain>`. Bila Brevo menolak dengan HTTP 401 walau key benar, cek
pembatasan alamat IP di Security > Authorised IPs.

Gmail: `SMTP_HOST=smtp.gmail.com`, `SMTP_USER` alamat Gmail, `SMTP_PASSWORD` app password,
`SMTP_FROM=SafeSesi <alamat@gmail.com>`. Port bawaan 587.

Lokal (penampung Supabase, kotak masuk di http://127.0.0.1:54324): `SMTP_HOST=127.0.0.1`,
`SMTP_PORT=54325`, `SMTP_FROM=SafeSesi <no-reply@safesesi.local>`, tanpa user dan kata sandi.

## Env opsional

`.env.example` hanya memuat yang wajib. Pengaturan lain punya default di `core/config.py`.
Di hosting serverless (Vercel) tambahkan:

```
EVALUATION_MODE=inline
NOTES_UPDATE_MODE=inline
GEMINI_VALIDATE_ON_STARTUP=false
SIMULATION_TIMING_LOG_FILE=/tmp/simulation_timing.jsonl
TRUST_PROXY_HEADERS=true
```
