from __future__ import annotations

import asyncio
import json
import logging
import time
from contextvars import ContextVar
from typing import Any, AsyncIterator, TypeVar
from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel

from core.config import get_settings
from core.errors import LLMServiceError

logger = logging.getLogger("safesesi.llm")

T = TypeVar("T", bound=BaseModel)

ROLE_NAMES = {
    "A": "Peran A (State Updater)",
    "B": "Peran B (Client Responder)",
    "C": "Peran C (Notes Updater)",
    "state_decision": "State Decision Agent (Peran A, mode split)",
    "state_detail": "State Detail Agent (Peran A, mode split)",
    "behavior_coding": "Behavior Coding Agent (evaluasi MITI)",
    "global_scoring": "Global Scoring Agent (evaluasi MITI)",
    "process_observation": "Process Observation Agent (evaluasi MITI)",
    "feedback": "Feedback Agent (evaluasi MITI)",
}

# Penampung token per peran: {peran: {"input": n, "output": n, "thoughts": n, "cached": n, "calls": n}}.
# Penampung meta panggilan LLM per peran: {peran: {"model": str, "thinking_budget": int|None, "llm_ms": float, "attempts": int, "errors": int}}.
# Dict yang sama terlihat oleh tugas background karena create_task menyalin konteks.
_usage_sink: ContextVar[dict[str, dict[str, int]] | None] = ContextVar("llm_usage_sink", default=None)
_meta_sink: ContextVar[dict[str, dict[str, Any]] | None] = ContextVar("llm_meta_sink", default=None)


def track_usage(
    sink: dict[str, dict[str, int]],
    meta_sink: dict[str, dict[str, Any]] | None = None,
) -> None:
    """Mulai mencatat token (dan opsional metadata durasi/model) panggilan Gemini per peran ke sink pada konteks saat ini."""
    _usage_sink.set(sink)
    _meta_sink.set(meta_sink)


def _record_usage(role: str | None, usage: Any) -> None:
    sink = _usage_sink.get()
    if sink is None or not role:
        return
    entry = sink.setdefault(role, {"input": 0, "output": 0, "thoughts": 0, "cached": 0, "calls": 0})
    entry["calls"] += 1
    for key, attr in (
        ("input", "prompt_token_count"),
        ("output", "candidates_token_count"),
        ("thoughts", "thoughts_token_count"),
        ("cached", "cached_content_token_count"),
    ):
        value = getattr(usage, attr, None)
        entry[key] += value if isinstance(value, int) else 0


def _record_llm_meta(
    role: str | None,
    *,
    model: str,
    thinking_budget: int | None,
    elapsed_ms: float,
    error: str | None = None,
) -> None:
    sink = _meta_sink.get()
    if sink is None or not role:
        return
    entry = sink.setdefault(
        role,
        {"model": model, "thinking_budget": thinking_budget, "llm_ms": 0.0, "attempts": 0, "errors": 0},
    )
    entry["model"] = model
    entry["thinking_budget"] = thinking_budget
    entry["attempts"] += 1
    entry["llm_ms"] = round(entry["llm_ms"] + elapsed_ms, 1)
    if error is not None:
        entry["errors"] += 1
        entry["last_error"] = error


class LLMConfigRejected(LLMServiceError):
    """Gemini menolak kombinasi model/thinking budget dari config (HTTP 400/404). Tidak di-retry."""

    def __init__(self, role: str | None, model: str, thinking_budget: int | None, detail: str) -> None:
        self.role = role
        self.model = model
        self.thinking_budget = thinking_budget
        budget = "tidak dikirim (default model)" if thinking_budget is None else str(thinking_budget)
        super().__init__(
            f"Gemini menolak konfigurasi {ROLE_NAMES.get(role or '', role or 'LLM')}: "
            f"model={model!r}, thinking_budget={budget}. Periksa GEMINI_MODEL_* dan "
            f"GEMINI_THINKING_BUDGET_* untuk peran ini. Detail: {detail}"
        )


class GeminiAsyncClient:
    """Wrapper async untuk Google Gemini SDK (google-genai)."""

    def __init__(self, api_key: str | None = None) -> None:
        settings = get_settings()
        self._api_key = api_key or settings.GEMINI_API_KEY
        self._client: genai.Client | None = None

    def _get_client(self) -> genai.Client:
        if self._client is None:
            if not self._api_key:
                raise LLMServiceError("GEMINI_API_KEY belum dikonfigurasi di environment.")
            self._client = genai.Client(api_key=self._api_key)
        return self._client

    @staticmethod
    def _config(
        system_instruction: str, temperature: float, thinking_budget: int | None, extra_config: dict[str, Any]
    ) -> types.GenerateContentConfig:
        """thinking_budget None -> thinking_config tidak dikirim (default model)."""
        cfg: dict[str, Any] = dict(system_instruction=system_instruction, temperature=temperature, **extra_config)
        if thinking_budget is not None:
            cfg["thinking_config"] = types.ThinkingConfig(thinking_budget=thinking_budget)
        return types.GenerateContentConfig(**cfg)

    async def _generate(
        self,
        model: str,
        system_instruction: str,
        user_prompt: str,
        temperature: float,
        thinking_budget: int | None,
        extra_config: dict[str, Any],
        role: str | None = None,
    ) -> types.GenerateContentResponse:
        """Satu panggilan generate_content.

        thinking_budget None -> thinking_config tidak dikirim (default model).
        Tidak ada fallback: jika Gemini menolak konfigurasi (HTTP 400/404), dilempar
        LLMConfigRejected yang menyebut peran, model, dan budget, dan giliran gagal.
        """
        client = self._get_client()
        config = self._config(system_instruction, temperature, thinking_budget, extra_config)

        t_start = time.perf_counter()
        try:
            response = await client.aio.models.generate_content(model=model, contents=user_prompt, config=config)
        except genai_errors.ClientError as exc:
            elapsed_ms = (time.perf_counter() - t_start) * 1000
            _record_llm_meta(
                role,
                model=model,
                thinking_budget=thinking_budget,
                elapsed_ms=elapsed_ms,
                error=type(exc).__name__,
            )
            if getattr(exc, "code", None) in (400, 404):
                raise LLMConfigRejected(role, model, thinking_budget, str(exc)) from exc
            raise
        except Exception as exc:
            elapsed_ms = (time.perf_counter() - t_start) * 1000
            _record_llm_meta(
                role,
                model=model,
                thinking_budget=thinking_budget,
                elapsed_ms=elapsed_ms,
                error=type(exc).__name__,
            )
            raise
        elapsed_ms = (time.perf_counter() - t_start) * 1000
        _record_llm_meta(role, model=model, thinking_budget=thinking_budget, elapsed_ms=elapsed_ms)
        usage = response.usage_metadata
        _record_usage(role, usage)
        logger.debug(
            "Gemini %s: %d ms | prompt %s tok, cached %s, thoughts %s, output %s",
            model,
            int(elapsed_ms),
            getattr(usage, "prompt_token_count", None),
            getattr(usage, "cached_content_token_count", None),
            getattr(usage, "thoughts_token_count", None),
            getattr(usage, "candidates_token_count", None),
        )
        return response

    async def generate_json(
        self,
        model: str,
        system_instruction: str,
        user_prompt: str,
        response_schema: type[T],
        temperature: float = 0.2,
        thinking_budget: int | None = 0,
        role: str | None = None,
    ) -> T:
        """Menghasilkan structured output JSON yang tervalidasi dengan skema Pydantic."""
        t_start = time.perf_counter()
        try:
            response = await self._generate(
                model,
                system_instruction,
                user_prompt,
                temperature,
                thinking_budget,
                {"response_mime_type": "application/json", "response_schema": response_schema},
                role=role,
            )
            data = json.loads(response.text or "{}")
            return response_schema.model_validate(data)
        except LLMConfigRejected:
            raise
        except Exception as exc:
            elapsed = time.perf_counter() - t_start
            logger.exception("Gagal menghasilkan JSON terstruktur dari Gemini (%.3fs): %s", elapsed, exc)
            raise LLMServiceError(f"Gagal memproses respons AI terstruktur: {exc}") from exc

    async def stream_json_text(
        self,
        model: str,
        system_instruction: str,
        user_prompt: str,
        response_schema: type[BaseModel],
        temperature: float = 0.2,
        thinking_budget: int | None = 0,
        role: str | None = None,
    ) -> AsyncIterator[str]:
        """Potongan teks JSON structured output sesuai urutan Gemini menghasilkannya.

        Pemanggil yang menyusun dan memvalidasi JSON utuhnya. Aturan galat sama dengan `_generate`:
        konfigurasi ditolak (HTTP 400/404) -> LLMConfigRejected, tanpa fallback.
        """
        client = self._get_client()
        config = self._config(
            system_instruction,
            temperature,
            thinking_budget,
            {"response_mime_type": "application/json", "response_schema": response_schema},
        )
        t_start = time.perf_counter()
        usage: Any = None
        error: str | None = None
        try:
            stream = await client.aio.models.generate_content_stream(model=model, contents=user_prompt, config=config)
            async for chunk in stream:
                if chunk.usage_metadata is not None:
                    usage = chunk.usage_metadata  # kumulatif; yang terakhir berisi total
                if chunk.text:
                    yield chunk.text
        except genai_errors.ClientError as exc:
            error = type(exc).__name__
            if getattr(exc, "code", None) in (400, 404):
                raise LLMConfigRejected(role, model, thinking_budget, str(exc)) from exc
            logger.exception("Gagal mengalirkan JSON terstruktur dari Gemini: %s", exc)
            raise LLMServiceError(f"Gagal memproses respons AI terstruktur: {exc}") from exc
        except Exception as exc:
            error = type(exc).__name__
            logger.exception("Gagal mengalirkan JSON terstruktur dari Gemini: %s", exc)
            raise LLMServiceError(f"Gagal memproses respons AI terstruktur: {exc}") from exc
        finally:
            _record_llm_meta(
                role,
                model=model,
                thinking_budget=thinking_budget,
                elapsed_ms=(time.perf_counter() - t_start) * 1000,
                error=error,
            )
            if usage is not None:
                _record_usage(role, usage)

    async def generate_text(
        self,
        model: str,
        system_instruction: str,
        user_prompt: str,
        temperature: float = 0.7,
        thinking_budget: int | None = 0,
        role: str | None = None,
    ) -> str:
        """Menghasilkan teks natural dalam Bahasa Indonesia."""
        t_start = time.perf_counter()
        try:
            response = await self._generate(
                model, system_instruction, user_prompt, temperature, thinking_budget, {}, role=role
            )
            return (response.text or "").strip()
        except LLMConfigRejected:
            raise
        except Exception as exc:
            elapsed = time.perf_counter() - t_start
            logger.exception("Gagal menghasilkan teks dari Gemini (%.3fs): %s", elapsed, exc)
            raise LLMServiceError(f"Gagal menghasilkan ucapan klien: {exc}") from exc

    async def probe(self, model: str, thinking_budget: int | None, role: str | None = None) -> None:
        """Panggilan ringan untuk memastikan Gemini menerima kombinasi model + thinking budget."""
        await self._generate(
            model,
            "Jawab dengan satu kata.",
            "ok",
            0.0,
            thinking_budget,
            {"max_output_tokens": 8},
            role=role,
        )


def role_llm_configs(settings: Any) -> dict[str, tuple[str, int | None]]:
    """Model dan thinking budget per peran yang dipakai STATE_UPDATE_MODE aktif."""
    if settings.STATE_UPDATE_MODE == "split":
        state_roles = {
            "state_decision": (settings.GEMINI_MODEL_STATE_DECISION, settings.GEMINI_THINKING_BUDGET_STATE_DECISION),
            "state_detail": (settings.GEMINI_MODEL_STATE_DETAIL, settings.GEMINI_THINKING_BUDGET_STATE_DETAIL),
        }
    else:
        state_roles = {"A": (settings.GEMINI_MODEL_STATE, settings.GEMINI_THINKING_BUDGET_STATE)}
    return {
        **state_roles,
        "B": (settings.GEMINI_MODEL_RESPONDER, settings.GEMINI_THINKING_BUDGET_RESPONDER),
        "C": (settings.GEMINI_MODEL_NOTES, settings.GEMINI_THINKING_BUDGET_NOTES),
    }


EVALUATOR_ROLES = ("behavior_coding", "global_scoring", "process_observation", "feedback")


def evaluator_llm_configs(settings: Any) -> dict[str, tuple[str, int | None]]:
    """Model dan thinking budget per agen evaluator MITI."""
    return {
        role: (getattr(settings, f"GEMINI_MODEL_{role.upper()}"), getattr(settings, f"GEMINI_THINKING_BUDGET_{role.upper()}"))
        for role in EVALUATOR_ROLES
    }


async def validate_llm_configs(settings: Any, client: "GeminiAsyncClient | None" = None) -> None:
    """Validasi startup: satu panggilan ringan per kombinasi model + budget yang dipakai.

    Melempar LLMConfigRejected jika Gemini menolak salah satunya (startup harus gagal).
    Error lain (jaringan, kuota, 5xx) hanya dicatat sebagai warning agar gangguan
    sementara tidak mencegah aplikasi berjalan.
    """
    llm = client or get_gemini_client()
    # Peran dengan kombinasi sama cukup diuji sekali
    combos: dict[tuple[str, int | None], list[str]] = {}
    for role, combo in {**role_llm_configs(settings), **evaluator_llm_configs(settings)}.items():
        combos.setdefault(combo, []).append(role)

    async def check(combo: tuple[str, int | None], roles: list[str]) -> None:
        model, budget = combo
        try:
            await llm.probe(model, budget, role="/".join(roles))
            logger.info("Validasi LLM %s OK: model=%s, thinking_budget=%s", "/".join(roles), model, budget)
        except LLMConfigRejected:
            raise
        except Exception as exc:
            logger.warning(
                "Validasi LLM %s tidak dapat diselesaikan (bukan penolakan config): %s",
                "/".join(roles),
                exc,
            )

    results = await asyncio.gather(
        *(check(combo, roles) for combo, roles in combos.items()), return_exceptions=True
    )
    rejected = [r for r in results if isinstance(r, LLMConfigRejected)]
    if rejected:
        for extra in rejected[1:]:
            logger.error("%s", extra)
        raise rejected[0]
    for r in results:
        if isinstance(r, BaseException):
            raise r


_gemini_client: GeminiAsyncClient | None = None


def get_gemini_client() -> GeminiAsyncClient:
    """Mengembalikan singleton instance GeminiAsyncClient."""
    global _gemini_client
    if _gemini_client is None:
        _gemini_client = GeminiAsyncClient()
    return _gemini_client
