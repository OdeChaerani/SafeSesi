"""Potongan SQL yang dipakai bersama oleh banyak query."""
from __future__ import annotations


def active_session(alias: str = "s") -> str:
    """Sesi yang ikut dihitung (hitungan, progres, riwayat, total_attempts, tombol Lanjutkan): belum dihapus.

    Satu-satunya tempat yang mendefinisikan "sesi aktif". Sesi yang dibatalkan dosen (PR berikutnya)
    cukup ditambahkan di sini, tanpa menyentuh tiap query. `alias` harus berupa nama tabel tetap dari kode,
    bukan masukan pengguna.
    """
    return f"{alias}.deleted_at IS NULL"


def _has_turns(alias: str) -> str:
    return f"EXISTS (SELECT 1 FROM turns tc WHERE tc.session_id = {alias}.id)"


def counted_attempt(alias: str = "s") -> str:
    """Sesi yang dianggap percobaan: punya minimal satu giliran (sesi kosong tidak ada yang bisa dievaluasi)."""
    return f"({_has_turns(alias)})"


def counted_completed(alias: str = "s") -> str:
    """Sesi selesai yang ikut dihitung sebagai latihan yang dikerjakan: harus punya minimal satu giliran.

    Berlaku apa pun alasan berakhirnya (manual atau tidak aktif). Satu-satunya definisi, dipakai riwayat,
    katalog, progres kelas, dan antrean dosen.
    """
    return f"({alias}.status = 'completed' AND {_has_turns(alias)})"
