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
| woman1.glb | 4.721.528 | 8864c504b5c11daa2f0037afffdc0815bb0fa2e6062e37a584746116a3c2f538 |
| man1.glb | 4.785.200 | 2875f23a2da5960fd860b0a1106e309a027226367e6c48761868426d16502b8e |

Catatan (2 Desember 2026): morph target di atas sama dengan yang disyaratkan pustaka lip-sync
TalkingHead (met4citizen/TalkingHead, MIT), jadi avatar ini tetap dipakai. Avatar contoh dari repo
TalkingHead tidak dipakai dan tidak diunduh.

### man1.glb dan woman1.glb

| File | Asal | Lisensi |
|---|---|---|
| man1.glb | Identik byte-per-byte (SHA-256 sama) dengan `avatars/david.glb` di github.com/kyr0/HeadAudio, diunduh 9 Desember 2026 | Repo HeadAudio berlisensi MIT (hak cipta Mika Suominen). Lisensi MIT itu untuk kodenya; syarat pakai avatar Ready Player Me di dalam file belum diperiksa **(perlu diisi)** |
| woman1.glb | Identik byte-per-byte (SHA-256 sama) dengan `avatars/julia.glb` di github.com/kyr0/HeadAudio | Sama seperti `man1.glb`: repo MIT; syarat pakai avatar Ready Player Me belum diperiksa **(perlu diisi)** |

## animations.glb dan rpm.fbx

| File | Ukuran (byte) | SHA-256 | Keterangan |
|---|---|---|---|
| animations.glb | 8.306.680 | fab542a45edb09441c44c2dc3b007d6f6667bb693304b5ebb9d7f3392b73919b | Klip Idle, Talking_0–2, Angry, Crying, Laughing, Rumba, Terrified; dibuat ulang dengan Blender glTF I/O 3.3.27, kompresi Draco. Sumber asli dan lisensi **(perlu diisi)** |
| rpm.fbx | 2.103.836 | 6b720530bfb71e94f82d8a376de7571f17f5d4ee1adcb33db505ed06a3120df1 | Tidak dipakai di kode. Sumber dan lisensi **(perlu diisi)** |

## thumbs/

Potret kepala-bahu 256x256 (PNG) yang dirender dari file GLB bernama sama, dipakai sebagai foto profil klien.
Avatar baru perlu potretnya di folder ini; tanpa itu tampil inisial.
