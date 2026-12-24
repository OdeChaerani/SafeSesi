"""Skenario milik dosen: validasi isian, kepemilikan, hapus, dan penambahan ke katalog. Tanpa database."""
from __future__ import annotations

from core.errors import FieldError
from pydantic import ValidationError

from api.lecturer import delete_scenario, publish, put_scenario
from repositories.lecturer.scenarios import INSERT_FACT_SQL, create_scenario
from schemas.lecturer.scenario import ScenarioInput
from services.simulation.responder import discord_line
from tests.base import BaseTestCase

LECTURER = {"id": 5, "role": "lecturer", "name": "D"}


def payload(**overrides):
    data = {
        "title": "Judul",
        "change_target": "Target",
        "persona": {"name": "Ani", "age": 20, "gender": "Perempuan", "personality": "p", "communication_style": "g",
                    "avatar_file": "girl1.glb"},
        "case": {"main_problem": "m", "expectation_change_context": "h", "initial_summary": "r"},
        "initial_state": {"emotion_type": "cemas", "disclosure_level": "guarded", "ambivalence_lean": "both"},
        "hidden_facts": [
            {"short_title": "A", "fact": "f1", "min_disclosure_level": "medium"},
            {"short_title": "B", "fact": "f2", "min_disclosure_level": "high"},
            {"short_title": "C", "fact": "f3", "min_disclosure_level": "guarded"},
        ],
    }
    return {**data, **overrides}


def row(**overrides):
    return {"id": 3, "title": "Judul", "change_target": "T", "visibility": "class",
            "class_count": 0, "open_activity": False, **overrides}


class ScenarioInputTest(BaseTestCase):
    def test_blank_optional_becomes_null_and_blank_required_rejected(self):
        persona = {**payload()["persona"], "education": "   "}
        self.assertIsNone(ScenarioInput(**payload(persona=persona)).persona.education)
        with self.assertRaises(ValidationError):
            ScenarioInput(**payload(title="   "))

    def test_avatar_required_for_female_client(self):
        persona = {**payload()["persona"], "avatar_file": ""}
        with self.assertRaises(ValidationError):
            ScenarioInput(**payload(persona=persona))
        self.assertIsNone(ScenarioInput(**payload(persona={**persona, "gender": "Laki-laki"})).persona.avatar_file)

    def test_discord_details_required_only_when_present(self):
        base = payload()["initial_state"]
        with self.assertRaises(ValidationError):
            ScenarioInput(**payload(initial_state={**base, "discord_present": True, "discord_context": "c"}))
        off = ScenarioInput(**payload(initial_state={**base, "discord_context": "sisa", "discord_response": "sisa"}))
        self.assertEqual((off.initial_state.discord_context, off.initial_state.discord_response), (None, None))

    def test_discord_reaches_client_prompt(self):
        state = {"discord_present": True, "discord_context": "merasa dipaksa", "discord_response": "menjawab ketus"}
        self.assertEqual(discord_line(state), "ADA - Pemicu: merasa dipaksa - Bentuk respons Anda: menjawab ketus")
        self.assertEqual(discord_line({**state, "discord_context": None, "discord_response": None}), "ADA")
        self.assertEqual(discord_line({**state, "discord_present": False}), "Tidak Tampak")

    def test_hidden_facts_required_and_titles_unique(self):
        fact = {"short_title": "Sama", "fact": "f", "min_disclosure_level": "medium"}
        two = [fact, {**fact, "short_title": "lain"}]
        three = two + [{**fact, "short_title": "SAMA"}]  # judul sama dengan yang pertama, tanpa membedakan huruf besar-kecil
        for facts in ([], two, three):
            with self.assertRaises(ValidationError):
                ScenarioInput(**payload(hidden_facts=facts))

    def test_fact_codes_follow_order(self):
        conn = self.create_mock_connection()
        conn.fetchval.return_value = 7
        self.assertEqual(self.run_async(create_scenario(conn, LECTURER["id"], ScenarioInput(**payload()))), 7)
        facts = [c.args[1:] for c in conn.execute.call_args_list if c.args[0] == INSERT_FACT_SQL]
        self.assertEqual([(f[0], f[1], f[4]) for f in facts], [(7, "H1", 1), (7, "H2", 2), (7, "H3", 3)])


class ScenarioAccessTest(BaseTestCase):
    def call(self, endpoint, found, *args):
        conn = self.create_mock_connection()
        conn.fetchrow.return_value = found
        try:
            self.run_async(endpoint(3, *args, user=LECTURER, conn=conn))
            return 200, conn
        except FieldError as exc:
            return exc.status_code, conn

    def test_not_owned_is_404_and_nothing_written(self):
        for endpoint, args in ((delete_scenario, ()), (publish, ()), (put_scenario, (ScenarioInput(**payload()),))):
            code, conn = self.call(endpoint, None, *args)
            self.assertEqual(code, 404)
            conn.execute.assert_not_called()
            self.assertEqual(conn.fetchrow.call_args.args[1:], (3, LECTURER["id"]))

    def test_delete_refused_while_assigned(self):
        code, conn = self.call(delete_scenario, row(class_count=1))
        self.assertEqual(code, 409)
        conn.execute.assert_not_called()
        self.assertEqual(self.call(delete_scenario, row())[0], 200)

    def test_publish_waits_for_class_activity(self):
        code, conn = self.call(publish, row(open_activity=True))
        self.assertEqual(code, 409)
        conn.execute.assert_not_called()
