# Sumber model pengamatan wajah

File model di folder ini diunduh manual dari sumber resminya. Model dijalankan di browser mahasiswa; video tidak dikirim ke server.

## enet_b2_7.onnx — pengenalan ekspresi wajah

| Keterangan | Isi |
|---|---|
| Pustaka | EmotiEffLib (sebelumnya HSEmotion) |
| Pembuat | Andrey V. Savchenko (HSE University, Sber AI Lab) |
| Repo | https://github.com/sb-ai-lab/EmotiEffLib |
| Path di repo | models/affectnet_emotions/onnx/enet_b2_7.onnx |
| Commit repo saat diunduh | 8de2d59 |
| Commit terakhir folder onnx | c018fcf |
| Tanggal unduh | 2 Desember 2026 |
| Ukuran file | 30.774.088 byte (30,8 MB) |
| SHA-256 | 7863032d8c0c0bc259aa0dd7b8ebf6b607af454e7a0ea82be2b37767914ecd0f |
| Lisensi | Apache-2.0 (salinan di LICENSE) |
| Arsitektur | EfficientNet-B2, dilatih pada AffectNet |
| Jumlah kelas | 7 (netral, senang, sedih, marah, jijik, takut, terkejut) |
| Akurasi yang dilaporkan | 66,34% pada AffectNet 7 kelas (tabel README repo) |

Catatan:
- Hasil pemeriksaan (langkah a), dibaca dari file ONNX dan kode sumber EmotiEffLib:
  - Input `[1, 3, 260, 260]`, urutan kanal RGB, skala 0-1 lalu dinormalisasi mean/std ImageNet.
  - Keluaran berupa logit 7 kelas, tanpa softmax; softmax dilakukan sendiri di `src/services/face/preprocess.js`.
  - Urutan indeks sesuai `emotiefflib/facial_analysis.py` baris 81-90 (model "_7"): 0 Anger, 1 Disgust, 2 Fear, 3 Happiness, 4 Neutral, 5 Sadness, 6 Surprise. Urutan ini berbeda dari urutan BRD; pemetaan eksplisit ke enum database ada di `src/services/face/labels.js` dan diuji.
  - Resize potongan wajah ke 260x260 meniru `cv2.resize` INTER_LINEAR (aritmetika uint8 11-bit). Pada gambar sintetis, hasilnya berselisih maksimal 1 tingkat abu-abu pada kurang dari 1% piksel dibanding cv2.
  - Paritas browser vs pustaka resmi pada gambar sintetis (satu kali jalan, 2 Desember 2026, Edge headless, onnxruntime-web 1 thread):
    - 7 gambar sintetis (5 gradien halus, 2 derau acak; ukuran 97x211 sampai 320x300), potongan RGB yang sama dimasukkan ke EmotiEffLib jalur ONNX (Python) dan ke pra-proses JS + onnxruntime-web.
    - Label teratas sama: 7/7.
    - Selisih probabilitas maksimum: 1,53e-4. Selisih logit maksimum: 5,37e-3.
    - Ini bukan pengujian pada wajah sungguhan; hasil pada foto sungguhan ada di bagian berikutnya.

### Pemeriksaan pada foto wajah sungguhan (2 Desember 2026)

Satu orang, 8 foto webcam (1920x1080, ekspresi berbeda-beda) di `backend/evals/face_samples/` (di-gitignore, data pribadi), diperkecil ke lebar 640 px dengan INTER_AREA agar mirip frame kamera. Hanya satu orang dan 8 foto: indikatif, bukan validasi. Diukur dengan skrip lokal, tidak disertakan di repo (berjalan lokal, tanpa API dan tanpa unduhan). Hasil di bawah diukur (skrip lokal, tidak disertakan di repo) setelah `FACE_BOX_HEIGHT_SCALE` dan ambang baru diterapkan.

- **(a) Kotak BlazeFace vs MTCNN** (MTCNN dari facenet-pytorch 2.6.0, yang dipakai pipeline EmotiEffLib):
  - Terdeteksi 8/8 oleh keduanya. Kotak BlazeFace mentah: IoU rata-rata 0,605 (min 0,28 pada foto yang skor BlazeFace-nya hanya 0,36 dan kotaknya terlalu besar). Pada 7 foto lainnya lebar kotak BlazeFace 0,81-0,99 kali MTCNN tetapi tingginya hanya 0,66-0,76 kali (persegi, dahi/dagu terpotong); pusatnya sekitar 0,05-0,11 tinggi MTCNN lebih rendah.
  - **Adaptasi SafeSesi (bukan bagian EmotiEffLib), `FACE_BOX_HEIGHT_SCALE = 1.3` di `preprocess.js`:** tinggi kotak dikali 1,3, lebar dan pusat tetap, dibatasi tepi frame. Dasar pemilihan: skrip lokal pada 7 foto (tanpa foto berskor 0,36): tanpa penskalaan selisih peluang antar potongan rata-rata 0,171 (maks 0,339), label sama 6/7; tinggi x1,3: rata-rata 0,042 (maks 0,079), label sama 7/7. Faktor x1,4 tidak lebih baik pada label (6/7).
  - Hasil dengan faktor terpasang (8 foto): IoU kotak setelah penskalaan rata-rata 0,688 (min 0,25 pada foto berskor 0,36); label potongan BlazeFace sama dengan potongan MTCNN 8/8; selisih peluang antar potongan rata-rata 0,065 (maks 0,223, foto berskor 0,36). Perlu divalidasi dengan lebih banyak pengguna.
- **(b) Browser vs pustaka resmi (ONNX), potongan BlazeFace (terskala) yang sama:** label teratas sama 8/8, selisih peluang maksimum 4,26e-4, selisih logit maksimum 8,45e-2. Logit maksimum itu terjadi pada foto dengan peluang "senang" 1,0000 (logit besar, selisih relatif kecil, selisih peluang 1,4e-12).
- **(c) ONNX vs `.pt` (torch), potongan yang sama:** label teratas sama 8/8, selisih peluang maksimum 5,77e-3. Selisih logit maksimum 1,26 terjadi pada foto yang sama (peluang jenuh 1,0000; selisih peluangnya 5,7e-13); pada foto lain selisih logit maksimum 7,7e-2.
  - `enet_b2_7.pt` yang dibaca: 31.367.173 byte, SHA-256 `e687fd9e7bee45486c7325f11222740f841c3bebac531badb903a50e82b9ac0f`.
  - Penyebab selisih diperiksa (skrip lokal): dengan masukan hasil resize cv2 yang sama, `.pt` dan ONNX berselisih logit maksimum 3,4e-5 (pada potongan terskala), jadi bobotnya setara. Selisih di atas berasal dari resize: engine torch EmotiEffLib memakai PIL, engine ONNX memakai cv2 (pra-proses SafeSesi meniru cv2).
  - `.pt` adalah model timm hasil pickle versi lama; agar bisa dimuat di timm 1.0.31, skrip menambahkan atribut `conv_s2d`, `bn_s2d` (None) dan `aa` (Identity) yang kosong pada blok-bloknya. Tidak ada bobot yang diubah.
- **Ambang kelayakan:** frame layak bila lebar kotak wajah >= 80 px dan keyakinan pendeteksi >= 0,5 (`thresholds.py` dan salinan `thresholds.js`). Batas "wajah >= 20% frame" dari model card BlazeFace tidak dipakai: pada uji webcam wajah hanya 13-15% frame (84-97 px dari 640) dan tetap terdeteksi 8/8 (skor 0,95-0,98 pada 7 foto; satu foto 0,36 ditandai tidak layak). Dengan ambang baru 7 dari 8 foto layak; dengan ambang lama 20% semuanya tidak layak. Ambang ini perlu divalidasi dengan lebih banyak pengguna.
