from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

from prompts.prompt_c_notes import PROMPT_C_VERSION, SYSTEM_INSTRUCTION_C
from schemas.client_state import ClientState
from schemas.session import ClientReply
from services.sessions.views import student_visible_topics
from services.simulation.disclosure import revealed_fact_codes, visible_topic_notes
from services.simulation.notes_updater import NotesUpdateResult, TopicNoteUpdate, update_topic_notes_llm
from services.simulation.responder import generate_client_response_llm
from tests.base import BaseTestCase

NOTES = [
    {"session_topic_id": 1, "topic_name": "Topik Umum", "hidden_fact_code": None, "description": ""},
    {"session_topic_id": 2, "topic_name": "Topik Fakta", "hidden_fact_code": "H1", "description": ""},
]


class TestNotesUpdaterInput(BaseTestCase):
    def _call(self, result: NotesUpdateResult):
        fake = AsyncMock()
        fake.generate_json.return_value = result
        with patch("services.simulation.notes_updater.get_gemini_client", return_value=fake):
            updates = self.run_async(update_topic_notes_llm(NOTES, "Ceritakan.", "Iya."))
        return fake.generate_json.call_args.kwargs, updates

    def test_version(self):
        self.assertEqual(PROMPT_C_VERSION, "1.1.0")

    def test_topics_carry_kind_label_derived_from_hidden_fact_code(self):
        kwargs, _ = self._call(NotesUpdateResult())
        topics = json.loads(kwargs["user_prompt"].split("### Daftar Topik & Catatan Saat Ini:")[1].split("###")[0])
        self.assertEqual([t["jenis"] for t in topics], ["umum", "fakta_tersembunyi"])
        self.assertEqual({k for t in topics for k in t}, {"nama_topik", "jenis", "catatan_saat_ini"})

    def test_system_prompt_names_both_kinds_and_stays_conservative(self):
        for token in ('"umum"', '"fakta_tersembunyi"', "Bila ragu, JANGAN sertakan", "peristiwanya, bukan hanya perasaan"):
            self.assertIn(token, SYSTEM_INSTRUCTION_C)

    def test_output_schema_and_return_value_unchanged(self):
        update = TopicNoteUpdate(topic_name="Topik Umum", description="Klien menyebut sesuatu.")
        kwargs, updates = self._call(NotesUpdateResult(updated_topics=[update]))
        self.assertIs(kwargs["response_schema"], NotesUpdateResult)
        self.assertEqual(set(NotesUpdateResult.model_fields), {"updated_topics"})
        self.assertEqual(set(TopicNoteUpdate.model_fields), {"topic_name", "description"})
        self.assertEqual(updates, [update])


class TestRevealedRuleUnchanged(BaseTestCase):
    def test_revealed_means_nonblank_description_on_hidden_fact_topic(self):
        notes = [
            {"hidden_fact_code": "H1", "description": "Klien bercerita."},
            {"hidden_fact_code": "H2", "description": "   "},
            {"hidden_fact_code": "H3", "description": ""},
            {"hidden_fact_code": None, "description": "Umum, terisi."},
        ]
        self.assertEqual(revealed_fact_codes(notes), {"H1"})
        self.assertEqual([n["hidden_fact_code"] for n in visible_topic_notes(notes)], ["H1", None])


class TestKindLabelDoesNotLeak(BaseTestCase):
    def test_label_not_in_prompt_b_nor_student_topics(self):
        snap = self.get_sample_snapshot()
        fake = AsyncMock()
        fake.generate_json.return_value = ClientReply(reply="Iya.")
        notes = [{**n, "description": "Catatan."} for n in NOTES]
        with patch("services.simulation.responder.get_gemini_client", return_value=fake):
            self.run_async(
                generate_client_response_llm(
                    persona=snap["persona"], case_data=snap["case"],
                    new_state=ClientState(emotion_type="Cemas", disclosure_level="high", ambivalence_lean="both", discord_present=False),
                    topic_notes=notes, transcript_history=[], counselor_utterance="Ceritakan.", hidden_facts=[],
                )
            )
        self.assertNotIn("fakta_tersembunyi", fake.generate_json.call_args.kwargs["user_prompt"])
        self.assertNotIn("jenis", fake.generate_json.call_args.kwargs["user_prompt"])
        for topic in student_visible_topics(notes):
            self.assertEqual(set(topic), {"name", "description"})
