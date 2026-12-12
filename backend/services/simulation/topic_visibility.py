"""Catatan topik yang boleh dilihat Peran A dan B (Peran C tetap menerima daftar lengkap)."""

from __future__ import annotations

from typing import Any

from services.simulation.disclosure import revealed_fact_codes


def visible_topic_notes(topic_notes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Buang topik fakta tersembunyi yang belum terungkap: namanya (short_title) membocorkan faktanya.

    "Terungkap" memakai definisi yang sama dengan filter_hidden_facts (revealed_fact_codes).
    """
    revealed = revealed_fact_codes(topic_notes)
    return [n for n in topic_notes if not n.get("hidden_fact_code") or n["hidden_fact_code"] in revealed]
