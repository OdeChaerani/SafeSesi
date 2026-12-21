from __future__ import annotations

import json
import logging
import re
from typing import Any, Callable
from core.config import get_settings
from core.errors import LLMServiceError
from prompts.prompt_b_responder import (
    PROMPT_B_VERSION,
    SYSTEM_INSTRUCTION_B,
    SYSTEM_INSTRUCTION_B_PER_SENTENCE,
)
from schemas.client_state import ClientState
from schemas.session import ClientReply, ClientReplyPerSentence, ClientReplySingle, ReplySentence
from services.llm.gemini_client import LLMConfigRejected, get_gemini_client
from services.simulation.continuation import PreviousSession, marker_for_b, previous_session_block, turns_json
from services.simulation.disclosure import filter_hidden_facts
from services.simulation.disclosure import visible_topic_notes
from services.simulation.reply_stream import SentenceExtractor

MAX_REPLY_WORDS = 40
MAX_REPLY_SENTENCES = 3
# Batas kalimat: tanda akhir lalu spasi lalu huruf besar/kutip. "saya... ya" (lanjut huruf kecil) bukan batas.
_SENTENCE_END = re.compile(r"(?<=[.!?])\s+(?=[A-Z\"“'(])")


def limit_reply(text: str, max_words: int = MAX_REPLY_WORDS, max_sentences: int = MAX_REPLY_SENTENCES) -> str:
    """Penjamin panjang ucapan klien bila Peran B melewati batas di prompt: potong di akhir kalimat.

    Kalimat pertama yang sendirian sudah lebih dari batas dipotong per kata dan diakhiri "…".
    """
    text = text.strip()
    kept: list[str] = []
    words = 0
    for sentence in _SENTENCE_END.split(text):
        n = len(sentence.split())
        if len(kept) == max_sentences or (kept and words + n > max_words):
            break
        if not kept and n > max_words:
            return " ".join(sentence.split()[:max_words]).rstrip(",;:") + "…"
        kept.append(sentence)
        words += n
    return " ".join(kept)

logger = logging.getLogger("safesesi.simulation.responder")


def discord_line(state: dict) -> str:
    """Baris Discord untuk prompt Peran B: konteks pemicu dan bentuk respons (BRD Lampiran 2), bila tampak."""
    if not state.get("discord_present"):
        return "Tidak Tampak"
    details = [("Pemicu", state.get("discord_context")), ("Bentuk respons Anda", state.get("discord_response"))]
    return " - ".join(["ADA", *(f"{label}: {value}" for label, value in details if value)])


_SENTENCE_END_CHARS = ".!?…"


async def _stream_per_sentence(
    llm: Any,
    *,
    model: str,
    system_instruction: str,
    user_prompt: str,
    thinking_budget: int | None,
    on_sentence: Callable[[ReplySentence, int], None],
    emitted: list[int],
) -> ClientReplyPerSentence:
    """Satu percobaan Peran B mode per_sentence secara mengalir.

    Kalimat diteruskan ke `on_sentence` begitu utuh, tetapi hanya selama gabungan yang sudah diteruskan
    tidak berubah oleh `limit_reply`, supaya yang terucap selalu awalan dari balasan akhir. Kalimat
    tanpa tanda akhir juga menghentikan penerusan (kalimat berikutnya akan melebur dengannya).
    Sisa balasan yang belum diteruskan ditangani pemanggil setelah balasan akhir diketahui.
    `emitted[0]` = jumlah kalimat yang sudah diteruskan.
    """
    extractor = SentenceExtractor()
    parts: list[str] = []
    forwarded: list[str] = []
    stopped = False
    async for chunk in llm.stream_json_text(
        model=model,
        system_instruction=system_instruction,
        user_prompt=user_prompt,
        response_schema=ClientReplyPerSentence,
        temperature=0.7,
        thinking_budget=thinking_budget,
        role="B",
    ):
        parts.append(chunk)
        for raw in extractor.feed(chunk):
            sentence = ReplySentence.model_validate(raw)
            text = re.sub(r"\s+", " ", sentence.text).strip()
            if not text or stopped:
                continue
            combined = " ".join([*forwarded, text])
            if text[-1] not in _SENTENCE_END_CHARS or limit_reply(combined) != combined:
                stopped = True
                continue
            forwarded.append(text)
            on_sentence(
                ReplySentence(text=text, expression_reason=sentence.expression_reason, expression=sentence.expression),
                emitted[0],
            )
            emitted[0] += 1
    return ClientReplyPerSentence.model_validate(json.loads("".join(parts) or "{}"))


async def generate_client_response_llm(
    persona: dict[str, Any],
    case_data: dict[str, Any],
    new_state: ClientState | dict[str, Any],
    topic_notes: list[dict[str, Any]],
    transcript_history: list[dict[str, Any]],
    counselor_utterance: str,
    hidden_facts: list[dict[str, Any]],
    decision_only: bool = False,
    on_sentence: Callable[[ReplySentence, int], None] | None = None,
    previous_session: PreviousSession | None = None,
) -> ClientReply:
    """Peran B: Client Responder (ucapan klien virtual dan label raut wajahnya, satu panggilan).

    decision_only=True (mode split): new_state berasal dari State Decision Agent; emosi ditulis
    tanpa emotion_cause (penyebabnya belum diperbarui pada giliran ini).

    on_sentence (hanya EXPRESSION_MODE=per_sentence): dipanggil untuk tiap kalimat yang sudah utuh selagi
    Gemini masih menulis. Setelah ada kalimat yang diteruskan, kegagalan tidak diulang (kalimat itu tidak
    bisa ditarik) dan berakhir sebagai LLMServiceError. Mode single tidak mengalir: balasan utuh dikembalikan.

    PEMBATASAN DI LEVEL KODE (lihat services/simulation/disclosure.py):
    Fakta masuk prompt hanya jika Disclosure saat ini >= tingkat minimal fakta,
    dan saat Discord tampak hanya fakta yang sudah terungkap.
    Dilengkapi mekanisme retry 1x.
    """
    settings = get_settings()
    llm = get_gemini_client()

    state_dict = (
        new_state.model_dump() if isinstance(new_state, ClientState) else new_state
    )

    allowed_facts = filter_hidden_facts(
        hidden_facts,
        disclosure_level=state_dict.get("disclosure_level"),
        discord_present=bool(state_dict.get("discord_present")),
        topic_notes=topic_notes,
    )
    filtered_hidden_facts = [
        {k: v for k, v in fact.items() if k not in ("min_disclosure_level", "sort_order")}
        for fact in allowed_facts
    ]

    try:
        client_age = int(persona.get("age", 30))
    except (ValueError, TypeError):
        client_age = 30

    if client_age < 25:
        addressing_guide = (
            "Karena Anda masih muda, Anda boleh memanggil konselor 'Kak' (misal: 'Halo Kak', 'Kabar baik Kak')."
        )
    else:
        addressing_guide = (
            "Karena Anda sudah dewasa/lebih berumur, bicaralah secara langsung dan sopan TANPA embel-embel panggilan (JANGAN memanggil 'Kak', dan JANGAN menebak 'Mas/Mbak/Pak/Bu'). Cukup jawab langsung seperti: 'Halo, selamat pagi', 'Kabar baik, terima kasih'."
        )

    emotion_line = (
        f"- Emosi: {state_dict.get('emotion_type')}"
        if decision_only
        else f"- Emosi: {state_dict.get('emotion_type')} ({state_dict.get('emotion_cause')})"
    )

    # Jendela B: seluruh riwayat sesi berjalan, paling banyak B_HISTORY_MAX_MESSAGES pesan terbaru.
    history_limit = settings.B_HISTORY_MAX_MESSAGES
    empty_history = "[] (Belum ada percakapan pada sesi ini)" if previous_session else "[] (Belum ada percakapan sebelumnya, sesi baru dimulai)"

    # Urutan: bagian statis per sesi dulu (konteks, persona, kasus, petunjuk), lalu bagian
    # yang berubah tiap giliran, riwayat & ucapan terkini di akhir (prefix stabil untuk caching).
    leaving_line = (
        "\n- KEPUTUSAN GILIRAN INI: Anda memutuskan mengakhiri sesi sekarang. Balas dengan pamit singkat (1-2 kalimat) "
        "sesuai emosi Anda; jangan membuka topik baru dan jangan mengungkap informasi baru."
        if state_dict.get("client_leaving")
        else ""
    )
    user_prompt = f"""
### Konteks Situasi:
Anda sedang berada dalam sesi konseling tatap muka di ruang konseling, yang sudah dijadwalkan bersama konselor Anda (pengguna adalah konselor). Ini bukan telepon atau video call: jangan menyebut "telepon", "sambungan", "panggilan", atau "video call". Bila ingin pergi, katakan pamit atau mengakhiri sesi/pertemuan.{marker_for_b(previous_session)}

### Profil Persona Anda:
- Nama: {persona.get('name')}
- Usia / Gender: {persona.get('age')} tahun, {persona.get('gender')}
- Pekerjaan: {persona.get('occupation')}
- Latar Belakang: {persona.get('family_background')}
- Kepribadian Konkret: {persona.get('personality')}
- Gaya Komunikasi: {persona.get('communication_style')}

### Kasus & Masalah Anda:
- Permasalahan Utama: {case_data.get('main_problem')}
- Riwayat & Dampak: {case_data.get('history_impact')}
- Harapan & Konteks Perubahan: {case_data.get('expectation_change_context')}

### Petunjuk Menanggapi:
1. Panggilan ke Konselor (Usia Anda: {client_age} tahun):
   - {addressing_guide}
   - DILARANG menebak konselor adalah pria ('Mas'/'Pak') secara sepihak.
2. Jika konselor hanya menyapa ('Halo', 'Hai', 'Selamat pagi', dll.), balaslah sapaan tersebut secara proporsional dan santun. JANGAN bertanya curiga seperti 'Ada apa ya?' karena Anda tahu ini adalah sesi konseling Anda.
3. Jika konselor bertanya kabar ('Gimana kabarnya?'), jawab kondisi kabar Anda secara ringkas dan wajar. JANGAN melompat langsung membahas topik masalah (seperti masalah utama Anda) sebelum konselor mulai mengeksplorasinya.
4. Bicaralah wajar dan ringkas (maksimal 2–3 kalimat, tidak lebih dari 40 kata) dengan gaya lisan santai sesuai karakter persona Anda.
5. Belum ada tujuan atau topik yang disepakati dengan konselor. Jangan menyebut 'tujuan kita' atau mengarahkan pembicaraan ke masalah Anda; bahas itu hanya kalau konselor menanyakannya atau sudah membicarakannya.

{previous_session_block(previous_session, history_limit)}### Informasi Tersembunyi (Boleh Diungkap Bertahap HANYA JIKA Konteks Sangat Mendukung):
{json.dumps(filtered_hidden_facts, indent=2, ensure_ascii=False, default=str) if filtered_hidden_facts else "[] (Belum ada informasi tersembunyi yang boleh Anda ungkapkan saat ini)"}

### Kondisi Emosi & Keterbukaan Anda Saat Ini:
{emotion_line}
- Tingkat Keterbukaan: {state_dict.get('disclosure_level')}
- Ambivalensi: {state_dict.get('ambivalence_lean')} (Ingin Berubah: {state_dict.get('reasons_to_change')} | Bertahan: {state_dict.get('reasons_to_maintain')})
- Ketegangan Hubungan (Discord): {discord_line(state_dict)}{leaving_line}

### Catatan Pembahasan Topik Sejauh Ini:
{json.dumps([{"topik": t.get("topic_name"), "catatan": t.get("description")} for t in visible_topic_notes(topic_notes)], indent=2, ensure_ascii=False, default=str)}

### Riwayat Percakapan Sebelumnya:
{turns_json(transcript_history[-history_limit:]) if transcript_history else empty_history}

### Ucapan Konselor Terkini:
"{counselor_utterance}"

Tanggapi ucapan konselor terkini sesuai Petunjuk Menanggapi di atas.
""".strip()

    per_sentence = getattr(settings, "EXPRESSION_MODE", "single") == "per_sentence"
    sys_instruction = SYSTEM_INSTRUCTION_B_PER_SENTENCE if per_sentence else SYSTEM_INSTRUCTION_B
    schema = ClientReplyPerSentence if per_sentence else ClientReplySingle

    streaming = on_sentence is not None and per_sentence
    emitted = [0]
    last_exc: Exception | None = None
    for attempt in range(2):
        try:
            if streaming:
                output = await _stream_per_sentence(
                    llm,
                    model=settings.GEMINI_MODEL_RESPONDER,
                    system_instruction=sys_instruction,
                    user_prompt=user_prompt,
                    thinking_budget=settings.GEMINI_THINKING_BUDGET_RESPONDER,
                    on_sentence=on_sentence,
                    emitted=emitted,
                )
            else:
                output = await llm.generate_json(
                    model=settings.GEMINI_MODEL_RESPONDER,
                    system_instruction=sys_instruction,
                    user_prompt=user_prompt,
                    response_schema=schema,
                    temperature=0.7,
                    thinking_budget=settings.GEMINI_THINKING_BUDGET_RESPONDER,
                    role="B",
                )
            sentences = getattr(output, "sentences", None) or []
            if per_sentence and sentences:
                cleaned = [
                    ReplySentence(
                        text=re.sub(r"\s+", " ", s.text).strip(),
                        expression_reason=s.expression_reason,
                        expression=s.expression,
                    )
                    for s in sentences
                    if (s.text or "").strip()
                ]
                joined = " ".join(s.text for s in cleaned)
                if not joined:
                    raise ValueError("Peran B mengembalikan daftar kalimat kosong.")
                return ClientReply(
                    reply=limit_reply(joined),
                    expression=cleaned[0].expression,
                    sentences=cleaned,
                )
            raw_reply = (getattr(output, "reply", "") or "").strip()
            if not raw_reply:
                raise ValueError("Peran B mengembalikan ucapan kosong.")
            return ClientReply(reply=limit_reply(raw_reply), expression=getattr(output, "expression", None))
        except LLMConfigRejected:
            raise  # salah konfigurasi: retry tidak menolong
        except Exception as exc:
            last_exc = exc
            logger.warning(
                "Percobaan %d pembuatan Client Responder gagal: %s", attempt + 1, exc
            )
            if emitted[0]:
                # Kalimat awal sudah dikirim ke mahasiswa (dan ke TTS): percobaan ulang bisa menghasilkan teks lain.
                raise LLMServiceError(f"Peran B gagal setelah {emitted[0]} kalimat terkirim: {exc}") from exc

    raise last_exc or RuntimeError("Gagal menghasilkan respons klien setelah 2 percobaan.")
