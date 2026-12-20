"""Ekspresi avatar dari emosi Client State: pemetaan kata kunci dan ikut di respons giliran."""
from __future__ import annotations

from schemas.session import ClientReply, ReplySentence
from services.simulation.expression import (
    expression_for_emotion,
    resolve_expression,
    resolve_expression_segments,
)
from tests.base import BaseTestCase


class TestExpressionForEmotion(BaseTestCase):
    def test_basic_emotions(self):
        cases = {
            "Sedih dan kecewa pada diri sendiri": "sad",
            "cemas, takut mengecewakan teman": "anxious",
            "Kesal karena merasa dihakimi": "tense",
            "Lega dan sedikit berharap": "happy",
            "": "neutral",
            None: "neutral",
        }
        for emotion, expected in cases.items():
            self.assertEqual(expression_for_emotion(emotion), expected, emotion)

    def test_negation_not_happy(self):
        self.assertEqual(expression_for_emotion("tidak nyaman ditanya soal ayah"), "tense")
        self.assertEqual(expression_for_emotion("tidak tenang"), "anxious")
        self.assertEqual(expression_for_emotion("kurang yakin bisa berubah"), "anxious")

    def test_discord_overrides_emotion(self):
        # Contoh nyata client_state_log: konselor meremehkan usaha klien.
        self.assertEqual(expression_for_emotion("Kecewa dan sakit hati", discord_present=True), "tense")
        self.assertEqual(expression_for_emotion("Kecewa dan sakit hati"), "sad")
        self.assertEqual(expression_for_emotion("merasa tidak dihargai"), "tense")

    def test_mixed_uses_priority(self):
        self.assertEqual(expression_for_emotion("cemas dan kesal"), "tense")
        self.assertEqual(expression_for_emotion("lelah tapi lega"), "sad")


class TestResolveExpression(BaseTestCase):
    """Label Peran B: validasi, cadangan ke emosi Client State, dan aturan Discord."""

    def test_valid_label_wins_over_state_emotion(self):
        self.assertEqual(resolve_expression("happy", "Sedih sekali"), "happy")
        self.assertEqual(resolve_expression("  Sad ", "Lega"), "sad")

    def test_indonesian_alias_accepted(self):
        for label, expected in (("netral", "neutral"), ("Senang", "happy"), ("sedih", "sad"), ("cemas", "anxious"), ("tegang", "tense")):
            self.assertEqual(resolve_expression(label, None), expected, label)

    def test_empty_or_unknown_label_falls_back_to_state_emotion(self):
        for label in (None, "", "   ", "marah sekali", "happy/sad"):
            self.assertEqual(resolve_expression(label, "Cemas dan ragu"), "anxious", label)

    def test_fallback_respects_discord(self):
        self.assertEqual(resolve_expression(None, "Lega", discord_present=True), "tense")

    def test_happy_replaced_during_discord(self):
        self.assertEqual(resolve_expression("happy", "Lega", discord_present=True), "tense")
        self.assertEqual(resolve_expression("senang", None, discord_present=True), "tense")

    def test_all_labels_become_tense_during_discord(self):
        for label in ("neutral", "sad", "anxious", "tense"):
            self.assertEqual(resolve_expression(label, None, discord_present=True), "tense")


class TestResolveExpressionSegments(BaseTestCase):
    """Pemetaan kalimat ke offset karakter, aturan Discord per kalimat, dan fallback aman."""

    def test_single_mode_client_reply_produces_one_segment(self):
        reply = ClientReply(reply="Halo, saya datang hari ini.", expression="happy")
        segs = resolve_expression_segments(reply, reply.reply, "Cemas", discord_present=False)
        self.assertEqual(len(segs), 1)
        self.assertEqual((segs[0].start_char, segs[0].end_char, segs[0].expression), (0, len(reply.reply), "happy"))

    def test_per_sentence_offsets_and_discord_rule(self):
        s1 = ReplySentence(text="Iya,  saya dengar maksudnya.", expression_reason="Mengangguk sopan", expression="happy")
        s2 = ReplySentence(text="Tapi rasanya saya malah disalahkan.", expression_reason="Merasa dipojokkan", expression="tense")
        s3 = ReplySentence(text="Entahlah, saya bingung.", expression_reason="Ragu", expression="label_aneh")
        final_reply = "Iya, saya dengar maksudnya. Tapi rasanya saya malah disalahkan. Entahlah, saya bingung."
        reply = ClientReply(reply=final_reply, expression="happy", sentences=[s1, s2, s3])

        segs = resolve_expression_segments(reply, final_reply, "Cemas", discord_present=True)
        self.assertEqual(len(segs), 3)
        self.assertEqual(final_reply[segs[0].start_char : segs[0].end_char], "Iya, saya dengar maksudnya.")
        self.assertEqual(final_reply[segs[1].start_char : segs[1].end_char], "Tapi rasanya saya malah disalahkan.")
        self.assertEqual(final_reply[segs[2].start_char : segs[2].end_char], "Entahlah, saya bingung.")
        # Saat discord_present=True, "happy" dan label tak valid sama-sama menjadi "tense"
        self.assertEqual([s.expression for s in segs], ["tense", "tense", "tense"])

        segs_no_discord = resolve_expression_segments(reply, final_reply, "Cemas", discord_present=False)
        self.assertEqual([s.expression for s in segs_no_discord], ["happy", "tense", "anxious"])

    def test_truncated_by_limit_reply_drops_trailing_sentence_and_adjusts_ellipsis(self):
        # Kasus 1: kalimat ke-4 terpotong limit_reply
        sents = [
            ReplySentence(text="Satu.", expression="neutral"),
            ReplySentence(text="Dua.", expression="sad"),
            ReplySentence(text="Tiga.", expression="anxious"),
            ReplySentence(text="Empat.", expression="happy"),
        ]
        final_reply = "Satu. Dua. Tiga."
        segs = resolve_expression_segments(ClientReply(reply=final_reply, sentences=sents), final_reply, None)
        self.assertEqual([(s.start_char, s.end_char, s.expression) for s in segs], [
            (0, 5, "neutral"), (6, 10, "sad"), (11, 16, "anxious"),
        ])

        # Kasus 2: kalimat pertama terlalu panjang lalu dipotong dengan "…"
        long_sent = " ".join(["kata"] * 50) + "."
        cut_reply = " ".join(["kata"] * 40) + "…"
        segs_cut = resolve_expression_segments(
            ClientReply(reply=cut_reply, sentences=[ReplySentence(text=long_sent, expression="sad")]),
            cut_reply,
            None,
        )
        self.assertEqual(len(segs_cut), 1)
        self.assertEqual((segs_cut[0].start_char, segs_cut[0].end_char, segs_cut[0].expression), (0, len(cut_reply), "sad"))

    def test_mismatch_falls_back_to_single_segment(self):
        reply = ClientReply(
            reply="Kalimat berbeda sekali.",
            expression="sad",
            sentences=[ReplySentence(text="Teks yang tidak ada.", expression="happy")],
        )
        segs = resolve_expression_segments(reply, reply.reply, "Cemas", discord_present=False)
        self.assertEqual(len(segs), 1)
        self.assertEqual((segs[0].start_char, segs[0].end_char, segs[0].expression), (0, len(reply.reply), "sad"))

