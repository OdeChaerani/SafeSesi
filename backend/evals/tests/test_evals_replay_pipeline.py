"""Replay pipeline (evals/scripts/replay_pipeline.py) dengan LLM palsu: tanpa Gemini."""
from __future__ import annotations

import asyncio
import unittest
from unittest.mock import patch

import replay_pipeline as rp


def run(mode: str, turns: int = 2):
    fake = rp.fake_llm()
    old = rp.load_old("HEAD")
    scenario, session = rp.load_fixture_case("SS-SAR-01-S01")
    counselor = [(2 * i + 1, f"ucapan {i}") for i in range(turns)]
    with patch("services.simulation.responder.get_gemini_client", return_value=fake), patch(
        "services.simulation.state_updater.get_gemini_client", return_value=fake
    ), patch("services.simulation.notes_updater.get_gemini_client", return_value=fake):
        rows = asyncio.run(rp.run_session("new", scenario, session["initial_state"], counselor, old, mode))
    return fake, rows


class TestReplayPipeline(unittest.TestCase):
    def test_split_makes_four_calls_per_turn_in_order(self):
        fake, rows = run("split")
        roles = [c.kwargs.get("role") for c in fake.generate_json.call_args_list]
        self.assertEqual(len(roles), 2 * rp.CALLS_PER_TURN["split"])
        self.assertEqual(roles[:2], ["state_decision", "B"])  # Decision ditunggu sebelum B
        self.assertEqual(sorted(roles[2:4]), ["C", "state_detail"])  # Detail dan C bersamaan setelah B
        self.assertTrue(all(r["detail_status"] == "ok" and r["notes_status"] == "ok" for r in rows))

    def test_combined_makes_three_calls_per_turn(self):
        fake, _ = run("combined")
        self.assertEqual(fake.generate_json.call_count, 2 * rp.CALLS_PER_TURN["combined"])

    def test_detail_merges_into_state_for_next_turn(self):
        fake, _ = run("split")
        detail_prompts = [c.kwargs["user_prompt"] for c in fake.generate_json.call_args_list if c.kwargs.get("role") == "state_detail"]
        self.assertNotIn("sebab", detail_prompts[0])
        self.assertIn("sebab", detail_prompts[1])  # emotion_cause dari Detail giliran 1 terbawa ke giliran 2

    def test_split_plan_counts(self):
        self.assertEqual(rp.CALLS_PER_TURN, {"split": 4, "combined": 3})


if __name__ == "__main__":
    unittest.main()
