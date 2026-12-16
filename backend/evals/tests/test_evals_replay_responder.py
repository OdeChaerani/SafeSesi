"""Skrip replay Peran B diuji dengan LLM tiruan (tanpa Gemini)."""
from __future__ import annotations

import asyncio
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))

import replay_responder as rr  # noqa: E402
from schemas.session import ClientReply, ClientReplyPerSentence, ReplySentence  # noqa: E731, E402
from services.simulation import responder  # noqa: E402


class TestReplayResponder(unittest.TestCase):
    def setUp(self):
        self.fixture = json.loads(rr.FIXTURE.read_text(encoding="utf-8"))

    def test_default_sessions_give_thirty_turns_with_growing_history(self):
        turns = list(rr.turn_inputs(self.fixture, rr.DEFAULT_SESSIONS))
        self.assertEqual(len(turns), 30)
        self.assertEqual([len(t[2]["transcript_history"]) for t in turns[:3]], [0, 2, 4])

    def test_baseline_is_the_text_version(self):
        baseline = rr.load_baseline(rr.DEFAULT_BASELINE_REF)
        llm = AsyncMock()
        llm.generate_text.return_value = "Balasan acuan."
        baseline.get_gemini_client = lambda: llm
        kwargs = next(rr.turn_inputs(self.fixture, ["SS-NAD-01-S01"]))[2]
        self.assertEqual(asyncio.run(baseline.generate_client_response_llm(**kwargs)), "Balasan acuan.")
        self.assertNotIn("expression", llm.generate_text.await_args.kwargs["system_instruction"])

    def test_replay_and_summary_with_fake_llm(self):
        baseline = rr.load_baseline(rr.DEFAULT_BASELINE_REF)
        old, new = AsyncMock(), AsyncMock()
        old.generate_text.return_value = "Satu dua."
        new.generate_json.return_value = ClientReply(reply="Satu dua tiga.", expression="happy")
        baseline.get_gemini_client = lambda: old
        with patch.object(responder, "get_gemini_client", return_value=new):
            rows = asyncio.run(rr.replay(self.fixture, ["SS-HEN-01-S01"], baseline, responder, 0))
        summary = rr.summarize(rows)
        self.assertEqual(summary["giliran"], 10)
        self.assertEqual((summary["acuan"]["kata_rata"], summary["baru"]["kata_rata"]), (2, 3))
        discord = sum(r["discord"] for r in rows)
        self.assertEqual(summary["label_diganti_kode"], discord)  # "happy" diganti hanya saat Discord
        self.assertEqual(summary["ekspresi"].get("tense", 0), discord)
        self.assertEqual(summary["segmen_diganti_discord"], discord)
        self.assertEqual(len(rr.side_by_side(rows).strip().splitlines()), 12)

    def test_replay_per_sentence_tracks_discord_segments(self):
        baseline = rr.load_baseline(rr.DEFAULT_BASELINE_REF)
        old, new = AsyncMock(), AsyncMock()
        old.generate_text.return_value = "Acuan."
        new.generate_json.return_value = ClientReplyPerSentence(
            sentences=[
                ReplySentence(text="Baik, saya dengar.", expression_reason="Sopan awal", expression="happy"),
                ReplySentence(text="Tapi saya keberatan.", expression_reason="Merasa ditekan", expression="tense"),
            ]
        )
        baseline.get_gemini_client = lambda: old
        with (
            patch.object(responder, "get_gemini_client", return_value=new),
            patch("services.simulation.responder.get_settings") as mock_cfg,
        ):
            mock_cfg.return_value.EXPRESSION_MODE = "per_sentence"
            mock_cfg.return_value.GEMINI_MODEL_RESPONDER = "m"
            mock_cfg.return_value.GEMINI_THINKING_BUDGET_RESPONDER = None
            rows = asyncio.run(rr.replay(self.fixture, ["SS-HEN-01-S01"], baseline, responder, 0))
        summary = rr.summarize(rows)
        discord = sum(r["discord"] for r in rows)
        self.assertEqual(summary["total_segmen"], 20)
        self.assertEqual(summary["segmen_diganti_discord"], discord)
        self.assertIn("happy -> tense", rr.side_by_side(rows))


if __name__ == "__main__":
    unittest.main()
