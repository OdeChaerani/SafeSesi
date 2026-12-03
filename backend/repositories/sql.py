"""Potongan SQL yang dipakai bersama oleh banyak query."""
from __future__ import annotations


def active_session(alias: str = "s") -> str:
    """Sesi yang ikut dihitung (hitungan, progres, riwayat, total_attempts, tombol Lanjutkan): belum dihapus.

    Satu-satunya tempat yang mendefinisikan "sesi aktif". Sesi yang dibatalkan dosen (PR berikutnya)
    cukup ditambahkan di sini, tanpa menyentuh tiap query. `alias` harus berupa nama tabel tetap dari kode,
    bukan masukan pengguna.
    """
    return f"{alias}.deleted_at IS NULL"
