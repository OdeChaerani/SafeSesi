from __future__ import annotations

import unittest

from services.simulation.intent import suggests_end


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

    def test_client_leaving_on_its_own_is_enough(self):
        for reply in (
            "Sangat tidak profesional, saya permisi.",
            "Baik, saya akan akhiri sesi ini sekarang karena jelas Kakak tidak berniat membantu saya.",
            "Saya rasa kita tidak perlu melanjutkan sesi ini.",
            "Saya tidak akan membuang waktu lagi di sini.",
            "Saya tidak melihat gunanya kita melanjutkan sesi ini. Saya butuh dukungan profesional.",
            "Sikap Kakak sudah melampaui batas. Sesi ini selesai sekarang juga.",
            "Saya sudah bilang sesi ini selesai. Tolong jangan hubungi saya lagi.",
        ):
            self.assertTrue(suggests_end("Ya sudah.", reply), reply)

    def test_client_insisting_it_is_over_is_enough(self):
        for reply in (
            "Saya tidak percaya dengan janji itu lagi. Sesi ini benar-benar berakhir sekarang dan saya tidak akan melanjutkannya lagi.",
            "Tidak ada lagi yang perlu dibicarakan. Tolong akhiri sambungan ini sekarang.",
        ):
            self.assertTrue(suggests_end("Maaf ya.", reply), reply)

    def test_client_refusing_to_stop_or_telling_a_story_is_not_leaving(self):
        for reply in (
            "Saya belum mau mengakhiri sesi ini, masih banyak yang ingin saya ceritakan.",
            "Kemarin saya pergi ke kampus lalu pulang malam.",
            "Saya tidak mau melanjutkan kuliah lagi, rasanya terlalu berat.",
            "Saya tidak mau mengakhiri sesi ini, tolong dengarkan dulu.",
            "Saya tidak mau membuang waktu kuliah saya untuk hal yang sia-sia, makanya saya datang.",
            "Sesi ini belum selesai buat saya, masih ada yang mau saya ceritakan.",
            "Saya tidak melihat gunanya menyimpan perasaan ini sendirian.",
        ):
            self.assertFalse(suggests_end("Ceritakan lebih lanjut.", reply), reply)

    def test_empty_text(self):
        self.assertFalse(suggests_end("", ""))
