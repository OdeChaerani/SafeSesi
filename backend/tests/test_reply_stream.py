"""Balasan Peran B yang mengalir: pengurai kalimat, penjaga limit_reply, dan aliran giliran + suara (Gemini dan ElevenLabs dipalsukan)."""
from __future__ import annotations

import asyncio
import json
import unittest
from typing import Any
from unittest.mock import AsyncMock, patch

from core.config import Settings
from core.errors import FieldError, LLMServiceError
from schemas.session import ExpressionSegment, TurnResponse
from services.sessions import turn_stream
from services.simulation.responder import _stream_per_sentence, generate_client_response_llm
from services.simulation.reply_stream import SentenceExtractor
from services.speech.stt import SpeechServiceError
from services.speech.tts import Speech


def sentences_json(*items: tuple[str, str, str]) -> str:
    return json.dumps(
        {"sentences": [{"text": t, "expression_reason": r, "expression": e} for t, r, e in items]}, ensure_ascii=False
    )


def chunked(text: str, size: int) -> list[str]:
    return [text[i : i + size] for i in range(0, len(text), size)]


class FakeLLM:
    """stream_json_text yang memutar potongan yang sudah ditentukan; `fail_after` = jumlah potongan sebelum gagal."""

    def __init__(self, attempts: list[tuple[list[str], bool]]) -> None:
        self.attempts = attempts
        self.calls = 0

    async def stream_json_text(self, **_: Any):
        chunks, fail = self.attempts[self.calls]
        self.calls += 1
        for chunk in chunks:
            yield chunk
        if fail:
            raise LLMServiceError("putus")


class TestSentenceExtractor(unittest.TestCase):
    def test_sentences_come_out_as_soon_as_complete(self):
        text = sentences_json(("Pagi, Kak.", "ramah", "neutral"), ("Saya capek.", "lelah", "sad"))
        extractor = SentenceExtractor()
        seen: list[int] = []  # jumlah kalimat utuh setelah tiap potongan
        total: list[dict[str, Any]] = []
        for chunk in chunked(text, 7):
            total += extractor.feed(chunk)
            seen.append(len(total))
        self.assertEqual([s["text"] for s in total], ["Pagi, Kak.", "Saya capek."])
        self.assertEqual(seen[-1], 2)
        self.assertLess(seen[0], 2)  # kalimat pertama keluar sebelum JSON selesai
        self.assertLess(seen.index(1), len(seen) - 1)

    def test_quotes_braces_and_escapes_inside_text(self):
        text = sentences_json(('Dia bilang "{ya}" ] begitu.', "kutipan", "neutral"), ("Baik.", "ok", "happy"))
        extractor = SentenceExtractor()
        got = [s for chunk in chunked(text, 1) for s in extractor.feed(chunk)]
        self.assertEqual(got[0]["text"], 'Dia bilang "{ya}" ] begitu.')
        self.assertEqual(got[1]["expression"], "happy")

    def test_field_order_does_not_matter(self):
        text = '{"sentences": [{"expression": "sad", "text": "Hmm.", "expression_reason": "murung"}]}'
        got = SentenceExtractor().feed(text)
        self.assertEqual(got, [{"expression": "sad", "text": "Hmm.", "expression_reason": "murung"}])


class TestStreamPerSentence(unittest.TestCase):
    def run_stream(self, chunks: list[str]):
        forwarded: list[tuple[str, int]] = []
        emitted = [0]
        llm = FakeLLM([(chunks, False)])
        output = asyncio.run(
            _stream_per_sentence(
                llm,
                model="m",
                system_instruction="s",
                user_prompt="u",
                thinking_budget=None,
                on_sentence=lambda s, i: forwarded.append((s.text, i)),
                emitted=emitted,
            )
        )
        return output, forwarded, emitted[0]

    def test_forwards_every_sentence_while_limit_reply_keeps_them(self):
        text = sentences_json(("Pagi, Kak.", "a", "neutral"), ("Saya capek.", "b", "sad"))
        output, forwarded, count = self.run_stream(chunked(text, 5))
        self.assertEqual(forwarded, [("Pagi, Kak.", 0), ("Saya capek.", 1)])
        self.assertEqual(count, 2)
        self.assertEqual(len(output.sentences), 2)

    def test_stops_forwarding_at_the_sentence_limit_reply_would_cut(self):
        text = sentences_json(*[(f"Kalimat {n}.", "r", "neutral") for n in range(1, 6)])
        _, forwarded, _ = self.run_stream(chunked(text, 9))
        self.assertEqual([t for t, _ in forwarded], ["Kalimat 1.", "Kalimat 2.", "Kalimat 3."])  # maksimal 3 kalimat

    def test_sentence_without_end_mark_stops_forwarding(self):
        text = sentences_json(("Iya", "r", "neutral"), ("Saya capek.", "r", "sad"))
        _, forwarded, _ = self.run_stream(chunked(text, 11))
        self.assertEqual(forwarded, [])  # akan melebur dengan kalimat berikutnya: ditangani setelah balasan akhir

    def test_long_first_sentence_is_not_forwarded(self):
        long_sentence = " ".join(["kata"] * 45) + "."
        _, forwarded, _ = self.run_stream(chunked(sentences_json((long_sentence, "r", "neutral")), 20))
        self.assertEqual(forwarded, [])  # akan dipotong limit_reply


class TestGenerateStreaming(unittest.TestCase):
    PERSONA = {"name": "Rani", "age": 30, "gender": "Perempuan"}
    STATE = {"emotion_type": "cemas", "disclosure_level": "guarded", "discord_present": False}

    def call(self, llm: FakeLLM, forwarded: list[str]):
        settings = Settings(_env_file=None, EXPRESSION_MODE="per_sentence", GEMINI_VALIDATE_ON_STARTUP=False)
        with patch("services.simulation.responder.get_settings", return_value=settings), patch(
            "services.simulation.responder.get_gemini_client", return_value=llm
        ):
            return asyncio.run(
                generate_client_response_llm(
                    persona=self.PERSONA,
                    case_data={},
                    new_state=self.STATE,
                    topic_notes=[],
                    transcript_history=[],
                    counselor_utterance="Apa kabar?",
                    hidden_facts=[],
                    on_sentence=lambda s, i: forwarded.append(s.text),
                )
            )

    def test_final_reply_matches_forwarded_sentences(self):
        text = sentences_json(("Pagi, Kak.", "a", "neutral"), ("Saya capek.", "b", "sad"))
        forwarded: list[str] = []
        reply = self.call(FakeLLM([(chunked(text, 6), False)]), forwarded)
        self.assertEqual(reply.reply, "Pagi, Kak. Saya capek.")
        self.assertEqual(" ".join(forwarded), reply.reply)

    def test_failure_before_first_sentence_is_retried(self):
        text = sentences_json(("Pagi, Kak.", "a", "neutral"))
        llm = FakeLLM([(['{"sentences": [{"te'], True), (chunked(text, 8), False)])
        forwarded: list[str] = []
        reply = self.call(llm, forwarded)
        self.assertEqual(llm.calls, 2)
        self.assertEqual(reply.reply, "Pagi, Kak.")

    def test_failure_after_a_sentence_was_sent_is_not_retried(self):
        text = sentences_json(("Pagi, Kak.", "a", "neutral"), ("Saya capek.", "b", "sad"))
        cut = text.index("Saya") + 2  # kalimat pertama utuh, kalimat kedua terputus
        llm = FakeLLM([([text[:cut]], True), (chunked(text, 8), False)])
        forwarded: list[str] = []
        with self.assertRaises(LLMServiceError):
            self.call(llm, forwarded)
        self.assertEqual(llm.calls, 1)
        self.assertEqual(forwarded, ["Pagi, Kak."])


# ---- aliran giliran + suara ----


class FakePool:
    def acquire(self):
        return self

    async def __aenter__(self):
        return object()

    async def __aexit__(self, *exc: Any):
        return False


SESSION = {"id": 7, "scenario_snapshot": {"persona": {"gender": "Perempuan", "avatar_file": "girl1.png"}}}


def turn_response(content: str, expressions: list[str] | None = None) -> TurnResponse:
    expressions = expressions or ["neutral"]
    return TurnResponse(
        turn_no=4,
        content=content,
        expression=expressions[0],
        expression_segments=[ExpressionSegment(start_char=0, end_char=len(content), expression=e) for e in expressions],
    )


class TestTurnStream(unittest.TestCase):
    def collect(self, send_turn, synth=None) -> list[dict[str, Any]]:
        synth = synth or AsyncMock(return_value=Speech(audio=b"mp3", visemes=[], char_end_ms=[]))

        async def go():
            with patch.object(turn_stream, "get_session_by_id", AsyncMock(return_value=SESSION)), patch.object(
                turn_stream, "send_turn", send_turn
            ), patch.object(turn_stream, "synthesize", synth), patch.object(
                turn_stream, "get_settings", return_value=Settings(_env_file=None, GEMINI_VALIDATE_ON_STARTUP=False)
            ):
                stream = await turn_stream.open_turn_stream(FakePool(), 7, {"id": 1}, object())
                return [json.loads(line) async for line in stream]

        return asyncio.run(go())

    def test_sentences_then_final(self):
        async def send_turn(conn, session_id, user, payload, on_sentence=None):
            on_sentence("Pagi, Kak.", "neutral", 0)
            on_sentence("Saya capek.", "sad", 1)
            return turn_response("Pagi, Kak. Saya capek.", ["neutral", "sad"])

        events = self.collect(send_turn)
        self.assertEqual([e["type"] for e in events], ["sentence", "sentence", "final"])
        self.assertEqual([e["text"] for e in events[:2]], ["Pagi, Kak.", "Saya capek."])
        self.assertEqual(events[1]["expression"], "sad")
        self.assertIn("audio_base64", events[0])
        self.assertFalse(events[2]["voice_mismatch"])
        self.assertEqual(events[2]["content"], "Pagi, Kak. Saya capek.")

    def test_logs_first_sentence_first_audio_and_final_times(self):
        async def send_turn(conn, session_id, user, payload, on_sentence=None):
            on_sentence("Pagi, Kak.", "neutral", 0)
            return turn_response("Pagi, Kak.")

        with patch.object(turn_stream, "log_stream_timing") as log:
            self.collect(send_turn)
        (session_id, turn_no), ms = log.call_args.args, log.call_args.kwargs
        self.assertEqual(session_id, 7)
        self.assertEqual(set(ms), {"first_sentence", "first_audio", "final"})
        self.assertTrue(0 <= ms["first_sentence"] <= ms["first_audio"])

    def test_unsent_remainder_is_voiced_after_the_streamed_sentences(self):
        async def send_turn(conn, session_id, user, payload, on_sentence=None):
            on_sentence("Pagi, Kak.", "neutral", 0)
            return turn_response("Pagi, Kak. Saya capek.", ["neutral", "sad"])

        events = self.collect(send_turn)
        self.assertEqual([e["type"] for e in events], ["sentence", "sentence", "final"])
        self.assertEqual(events[1]["text"], "Saya capek.")
        self.assertEqual(events[1]["expression"], "sad")  # raut segmen terakhir

    def test_nothing_streamed_voices_whole_reply(self):
        async def send_turn(conn, session_id, user, payload, on_sentence=None):
            return turn_response("Pagi, Kak.")

        events = self.collect(send_turn)
        self.assertEqual([e["type"] for e in events], ["sentence", "final"])
        self.assertEqual(events[0]["text"], "Pagi, Kak.")

    def test_final_that_does_not_start_with_streamed_text_is_flagged(self):
        async def send_turn(conn, session_id, user, payload, on_sentence=None):
            on_sentence("Pagi, Kak.", "neutral", 0)
            return turn_response("Halo.")

        events = self.collect(send_turn)
        self.assertEqual([e["type"] for e in events], ["sentence", "final"])
        self.assertTrue(events[-1]["voice_mismatch"])

    def test_failed_synthesis_keeps_the_text(self):
        async def send_turn(conn, session_id, user, payload, on_sentence=None):
            on_sentence("Pagi, Kak.", "neutral", 0)
            return turn_response("Pagi, Kak.")

        events = self.collect(send_turn, AsyncMock(side_effect=SpeechServiceError("Suara klien sedang penuh.")))
        self.assertEqual(events[0]["text"], "Pagi, Kak.")
        self.assertEqual(events[0]["audio_error"], "Suara klien sedang penuh.")
        self.assertNotIn("audio_base64", events[0])
        self.assertEqual(events[-1]["type"], "final")

    def test_error_before_first_sentence_is_a_normal_http_error(self):
        async def send_turn(conn, session_id, user, payload, on_sentence=None):
            raise FieldError("Giliran sebelumnya masih diproses.", 409)

        with self.assertRaises(FieldError) as ctx:
            self.collect(send_turn)
        self.assertEqual(ctx.exception.status_code, 409)

    def test_error_after_first_sentence_is_an_error_event(self):
        async def send_turn(conn, session_id, user, payload, on_sentence=None):
            on_sentence("Pagi, Kak.", "neutral", 0)
            raise FieldError("Klien virtual sedang tidak bisa menjawab.", 503)

        events = self.collect(send_turn)
        self.assertEqual([e["type"] for e in events], ["sentence", "error"])
        self.assertEqual(events[1]["status"], 503)


if __name__ == "__main__":
    unittest.main()
