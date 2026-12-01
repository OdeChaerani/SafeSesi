"""Ekspresi avatar dari emosi Client State: pemetaan kata kunci dan ikut di respons giliran."""
from __future__ import annotations

from services.simulation.expression import expression_for_emotion, resolve_expression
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

    def test_other_labels_kept_during_discord(self):
        for label in ("neutral", "sad", "anxious", "tense"):
            self.assertEqual(resolve_expression(label, None, discord_present=True), label)

