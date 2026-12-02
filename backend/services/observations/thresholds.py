"""Ambang "data tidak layak" pengamatan vokal dan wajah, satu-satunya tempat nilainya ditetapkan.

PERLU DIVALIDASI: semua angka adalah nilai awal usulan peneliti (disetujui 2 Desember 2026), bukan dari
Rubrik 2.6 atau pustaka acuan, kecuali disebut lain. Validasi dengan rekaman nyata dan bandingkan dengan
pengamatan manusia sebelum dipakai sebagai nilai akhir.
"""
from __future__ import annotations

# --- Suara ---
MIN_SPEECH_S = 1.0  # durasi bicara per giliran; di bawahnya satu kata atau jeda menggeser nilai
MIN_SYLLABLES = 4  # untuk laju bicara
MIN_VOICED_S = 0.3  # bagian bernada (F0) untuk tinggi nada ...
MIN_VOICED_FRACTION = 0.2  # ... dan porsinya dari bagian bicara
MIN_TURNS_FOR_RATIO = 3  # giliran terukur agar rata-rata sesi dan rasio ditampilkan

# --- Wajah (dipakai pada tahap B) ---
MIN_FACE_CONFIDENCE = 0.5  # keyakinan pendeteksi wajah (nilai bawaan MediaPipe Face Detector)
# Frame layak bila lebar kotak wajah >= 80 px (potongan tidak diperbesar berlebihan ke 260 px) dan keyakinan
# >= MIN_FACE_CONFIDENCE. Batas "wajah >= 20% frame" dari model card BlazeFace TIDAK dipakai: pada uji webcam
# (8 foto, satu orang) wajah 13-15% frame tetap terdeteksi 8/8. Perlu divalidasi dengan lebih banyak pengguna.
# Saat uji nyata, catat persentase frame tidak layak.
MIN_FACE_WIDTH_PX = 80
CAMERA_WIDTH_PX, CAMERA_HEIGHT_PX = 640, 480
FACE_SAMPLE_INTERVAL_MS = 1000
MIN_USABLE_FRAMES_PER_TURN = 3
