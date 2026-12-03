# Sumber avatar klien

Avatar 3D klien virtual di folder ini. Dimuat di browser oleh `src/components/simulation/ClientAvatar.jsx`
(daftar file di `avatarModels.js`).

Bagian bertanda **(perlu diisi)** belum bisa dipastikan dari isi file dan harus dilengkapi oleh pemilik repo.

## Avatar (girl1, girl2, girl3, woman1, man1)

| Keterangan | Isi |
|---|---|
| Pembuat / layanan | Ready Player Me (dibaca dari `asset.generator` dan `asset.copyright` di header GLB) |
| URL atau ID avatar di Ready Player Me | **(perlu diisi)** |
| Tanggal unduh | **(perlu diisi)**; file masuk repo di commit 883fbde (2 Desember 2026) |
| Lisensi / syarat pakai | **(perlu diisi)**: syarat layanan Ready Player Me yang berlaku saat diunduh. Header GLB hanya mencantumkan `copyright: Ready Player Me`. |
| Rig | Kompatibel Mixamo, root `Armature`, tulang `Hips`…`Head`, `LeftEye`, `RightEye` |
| Morph target | 67 per mesh (`Wolf3D_Head`, `Wolf3D_Teeth`, `EyeLeft`, `EyeRight`): 52 blendshape ARKit + 15 viseme Oculus (`viseme_sil` … `viseme_U`) |

| File | Ukuran (byte) | SHA-256 |
|---|---|---|
| girl1.glb | 2.991.116 | f02329838ab109bd9a781ea44f3f1af9e41e099c890a3eeac7a47300191f3b99 |
| girl2.glb | 3.011.848 | 7ea17c370096eeb3cc8186e3520a6e5f1cfbb6fdf437ebfaef711d740480f563 |
| girl3.glb | 3.642.220 | a4c34f5f73c24e5e9a942753f02552524aef7558ebe989aa431ac84b269a38db |
| woman1.glb | 3.057.764 | 8dc4147e95ae67f8e82a46fbae954d653c6201760fb6f0abc296dfdba21e6430 |
| man1.glb | 3.089.792 | 5b34b1d1ae1a67281048d0c8e71bd85fb98c1b0d6adcc9a67237fb2bbf6df7a9 |

Catatan (2 Desember 2026): morph target di atas sama dengan yang disyaratkan pustaka lip-sync
TalkingHead (met4citizen/TalkingHead, MIT), jadi avatar ini tetap dipakai. Avatar contoh dari repo
TalkingHead tidak dipakai dan tidak diunduh.

## animations.glb dan rpm.fbx

| File | Ukuran (byte) | SHA-256 | Keterangan |
|---|---|---|---|
| animations.glb | 8.306.680 | fab542a45edb09441c44c2dc3b007d6f6667bb693304b5ebb9d7f3392b73919b | Klip Idle, Talking_0–2, Angry, Crying, Laughing, Rumba, Terrified; dibuat ulang dengan Blender glTF I/O 3.3.27, kompresi Draco. Sumber asli dan lisensi **(perlu diisi)** |
| rpm.fbx | 2.103.836 | 6b720530bfb71e94f82d8a376de7571f17f5d4ee1adcb33db505ed06a3120df1 | Tidak dipakai di kode. Sumber dan lisensi **(perlu diisi)** |

## thumbs/

Potret kepala-bahu 256x256 (PNG) yang dirender dari file GLB bernama sama, dipakai sebagai foto profil klien.
Avatar baru perlu potretnya di folder ini; tanpa itu tampil inisial.
