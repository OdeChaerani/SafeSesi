# Backend SafeSesi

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
