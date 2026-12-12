from __future__ import annotations

import json
import re
from pathlib import Path
from unittest.mock import AsyncMock, patch

from prompts.prompt_a_state import SYSTEM_INSTRUCTION_A
from prompts.prompt_b_responder import (
    PROMPT_B_VERSION,
    SYSTEM_INSTRUCTION_B,
    SYSTEM_INSTRUCTION_B_PER_SENTENCE,
)
from prompts.prompt_c_notes import SYSTEM_INSTRUCTION_C
from prompts.prompt_state_decision import (
    SYSTEM_INSTRUCTION_STATE_DECISION,
    SYSTEM_INSTRUCTION_STATE_DECISION_NO_REASON,
)
from prompts.prompt_state_detail import SYSTEM_INSTRUCTION_STATE_DETAIL
from schemas.client_state import ClientState
from schemas.session import ClientReply
from services.simulation.notes_updater import NotesUpdateResult, update_topic_notes_llm
from services.simulation.responder import generate_client_response_llm
from services.simulation.state_updater import update_client_state_llm
from tests.base import BaseTestCase

FIXTURE = Path(__file__).resolve().parents[1] / "evals" / "fixtures" / "ilustrasi" / "ilustrasi_state_sessions.json"
STATIC_SCENARIO_TERMS = ["Hendra", "Nadia", "Sari", "Rina", "rokok", "Alhamdulillah"]

H1 = {"code": "H1", "short_title": "Judul-Terungkap", "fact": "TEKS-H1 sudah diceritakan", "min_disclosure_level": "medium"}
H2 = {"code": "H2", "short_title": "Judul-Belum", "fact": "TEKS-H2 belum diceritakan", "min_disclosure_level": "medium"}
H4 = {"code": "H4", "short_title": "Judul-Tinggi", "fact": "TEKS-H4 hanya untuk tingkat tinggi", "min_disclosure_level": "high"}
FACTS = [H1, H2, H4]
NOTES = [
    {"session_topic_id": 1, "topic_name": "Topik Umum", "hidden_fact_code": None, "description": "Catatan umum."},
    {"session_topic_id": 2, "topic_name": H1["short_title"], "hidden_fact_code": "H1", "description": "Klien cerita H1."},
    {"session_topic_id": 3, "topic_name": H2["short_title"], "hidden_fact_code": "H2", "description": ""},
    {"session_topic_id": 4, "topic_name": H4["short_title"], "hidden_fact_code": "H4", "description": "  "},
]


def state(level: str) -> ClientState:
    return ClientState(emotion_type="Cemas", disclosure_level=level, ambivalence_lean="both", discord_present=False)


def notes_section(prompt: str) -> str:
    return prompt.split("### Catatan Pembahasan Topik Sejauh Ini:")[1].split("###")[0]


class TestTopicTitleLeak(BaseTestCase):
    def _prompt_b(self, level: str) -> str:
        snap = self.get_sample_snapshot()
        fake = AsyncMock()
        fake.generate_json.return_value = ClientReply(reply="Iya.")
        with patch("services.simulation.responder.get_gemini_client", return_value=fake):
            self.run_async(
                generate_client_response_llm(
                    persona=snap["persona"], case_data=snap["case"], new_state=state(level),
                    topic_notes=NOTES, transcript_history=[], counselor_utterance="Ceritakan lagi.",
                    hidden_facts=FACTS,
                )
            )
        return fake.generate_json.call_args.kwargs["user_prompt"]

    def test_role_b_notes_hide_unrevealed_topics_but_keep_revealed(self):
        section = notes_section(self._prompt_b("medium"))
        self.assertIn(H1["short_title"], section)
        self.assertIn("Klien cerita H1.", section)
        self.assertIn("Topik Umum", section)
        for hidden in (H2["short_title"], H4["short_title"]):
            self.assertNotIn(hidden, section)

    def test_role_b_high_fact_nowhere_at_medium(self):
        prompt = self._prompt_b("medium")
        self.assertNotIn(H4["short_title"], prompt)
        self.assertNotIn("TEKS-H4", prompt)

    def test_role_b_guarded_has_no_unrevealed_title_or_text_anywhere(self):
        prompt = self._prompt_b("guarded")
        for token in (H2["short_title"], H2["fact"], H4["short_title"], H4["fact"]):
            self.assertNotIn(token, prompt)

    def test_role_a_combined_hides_unrevealed_topics_but_keeps_revealed(self):
        snap = self.get_sample_snapshot()
        fake = AsyncMock()
        fake.generate_json.return_value = state("medium")
        with patch("services.simulation.state_updater.get_gemini_client", return_value=fake):
            self.run_async(
                update_client_state_llm(
                    counselor_utterance="Ceritakan lagi.", current_state=state("medium").model_dump(),
                    persona=snap["persona"], case_data=snap["case"], transcript_history=[], topic_notes=NOTES,
                )
            )
        prompt = fake.generate_json.call_args.kwargs["user_prompt"]
        self.assertIn(H1["short_title"], prompt)
        self.assertIn("Klien cerita H1.", prompt)
        for hidden in (H2["short_title"], H4["short_title"]):
            self.assertNotIn(hidden, prompt)

    def test_role_c_still_receives_full_topic_list(self):
        fake = AsyncMock()
        fake.generate_json.return_value = NotesUpdateResult(updated_topics=[])
        with patch("services.simulation.notes_updater.get_gemini_client", return_value=fake):
            self.run_async(update_topic_notes_llm(NOTES, "Ceritakan lagi.", "Iya."))
        prompt = fake.generate_json.call_args.kwargs["user_prompt"]
        for title in (H1["short_title"], H2["short_title"], H4["short_title"]):
            self.assertIn(title, prompt)


class TestSystemPromptsScenarioFree(BaseTestCase):
    def _terms(self) -> list[str]:
        data = json.loads(FIXTURE.read_text(encoding="utf-8"))
        terms = list(STATIC_SCENARIO_TERMS)
        for sc in data["scenarios"].values():
            first = [w for w in sc["persona"]["name"].split() if w not in ("Pak", "Bu")][0]
            terms.append(first)
            terms += [h["short_title"] for h in sc["hidden_facts"]]
        return terms

    def test_no_system_prompt_mentions_scenario_terms(self):
        prompts = {
            "A": SYSTEM_INSTRUCTION_A,
            "B": SYSTEM_INSTRUCTION_B,
            "B_per_sentence": SYSTEM_INSTRUCTION_B_PER_SENTENCE,
            "C": SYSTEM_INSTRUCTION_C,
            "decision": SYSTEM_INSTRUCTION_STATE_DECISION,
            "decision_no_reason": SYSTEM_INSTRUCTION_STATE_DECISION_NO_REASON,
            "detail": SYSTEM_INSTRUCTION_STATE_DETAIL,
        }
        for name, text in prompts.items():
            for term in self._terms():
                self.assertIsNone(
                    re.search(rf"\b{re.escape(term)}\b", text, re.IGNORECASE), f"prompt {name} memuat '{term}'"
                )

    def test_user_prompt_b_template_has_no_scenario_terms(self):
        # Template user prompt B: dibangun dari kode, jadi periksa sumbernya.
        source = (Path(__file__).resolve().parents[1] / "services" / "simulation" / "responder.py").read_text(encoding="utf-8")
        for term in STATIC_SCENARIO_TERMS:
            self.assertNotRegex(source, rf"(?i)\b{term}\b")


class TestPacingRule(BaseTestCase):
    def test_version_and_pacing_rule(self):
        self.assertEqual(PROMPT_B_VERSION, "1.6.0")
        for text in (SYSTEM_INSTRUCTION_B, SYSTEM_INSTRUCTION_B_PER_SENTENCE):
            self.assertIn("paling banyak SATU informasi pribadi baru per giliran", text)
            self.assertIn("jangan membawanya sendiri, sekalipun tingkat keterbukaan sudah tinggi", text)
            self.assertIn("jangan menambah cerita lain yang tidak ditanya", text)
