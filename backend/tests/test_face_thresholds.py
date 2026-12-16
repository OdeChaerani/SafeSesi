"""Ambang pengamatan wajah: salinan di frontend harus sama dengan thresholds.py (satu-satunya sumber)."""
from __future__ import annotations

import re
import unittest
from pathlib import Path

from services.observations import thresholds as py

JS = Path(__file__).resolve().parents[2] / "frontend" / "src" / "services" / "face" / "thresholds.js"


def js_constants() -> dict[str, float]:
    return {name: float(value) for name, value in re.findall(r"export const (\w+) = ([\d.]+)", JS.read_text(encoding="utf-8"))}


class TestFaceThresholds(unittest.TestCase):
    def test_frontend_copy_matches_backend(self):
        copy = js_constants()
        expected = {
            "MIN_FACE_CONFIDENCE": py.MIN_FACE_CONFIDENCE,
            "MIN_FACE_WIDTH_PX": py.MIN_FACE_WIDTH_PX,
            "CAMERA_WIDTH_PX": py.CAMERA_WIDTH_PX,
            "CAMERA_HEIGHT_PX": py.CAMERA_HEIGHT_PX,
            "FACE_SAMPLE_INTERVAL_MS": py.FACE_SAMPLE_INTERVAL_MS,
            "MIN_USABLE_FRAMES_PER_TURN": py.MIN_USABLE_FRAMES_PER_TURN,
        }
        self.assertEqual(copy, {k: float(v) for k, v in expected.items()})

    def test_agreed_values(self):
        self.assertEqual((py.MIN_FACE_CONFIDENCE, py.MIN_FACE_WIDTH_PX), (0.5, 80))
        self.assertEqual((py.CAMERA_WIDTH_PX, py.CAMERA_HEIGHT_PX, py.MIN_USABLE_FRAMES_PER_TURN), (640, 480, 3))
