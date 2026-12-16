from __future__ import annotations

import unittest

from services.simulation.closing import suggests_end


class TestSuggestsEnd(unittest.TestCase):
    def test_client_farewell_alone_is_enough(self):
        self.assertTrue(suggests_end("Bagaimana perasaanmu sekarang?", "Terima kasih ya, sampai jumpa lagi."))
        self.assertTrue(suggests_end("Baik.", "Saya pamit dulu."))

    def test_thanks_needs_counselor_closing(self):
        closing = "Baik, kita akhiri sesi ini sampai di sini. Terima kasih sudah bercerita."
        self.assertTrue(suggests_end(closing, "Terima kasih juga, saya merasa lebih lega."))
        self.assertFalse(suggests_end("Apa yang paling berat untuk dijalani?", "Terima kasih, saya merasa lebih lega."))

    def test_ordinary_mid_session_talk_is_not_closing(self):
        self.assertFalse(suggests_end("Ceritakan lebih lanjut.", "Tugasnya menumpuk sampai nanti malam."))
        self.assertFalse(suggests_end("Kita akhiri dulu pembahasan ini?", "Belum, masih ada yang ingin saya ceritakan."))

    def test_empty_text(self):
        self.assertFalse(suggests_end("", ""))
