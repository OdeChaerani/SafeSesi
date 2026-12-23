from __future__ import annotations

import asyncio
import logging
import sys
from contextlib import asynccontextmanager
from typing import AsyncGenerator
import asyncpg
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from api import api_router
from core.config import get_settings
from core.errors import SafeSesiError
from services.llm.gemini_client import validate_llm_configs
from services.maintenance import purge_loop
from services.simulation.timing import close_timing_file_log, configure_timing_file_log
from services.simulation.turn_lock import configure_turn_lock, drain_background_tasks

# stdout, bukan stderr: Railway melabeli semua baris stderr sebagai "error".
logging.basicConfig(
    stream=sys.stdout,
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%H:%M:%S",
)
# Log simulasi cukup baris timing per giliran: senyapkan log request HTTP dan SDK Gemini.
for _noisy in ("httpx", "google_genai", "uvicorn.access"):
    logging.getLogger(_noisy).setLevel(logging.WARNING)
# Handler uvicorn ("Started server process", dst.) dibuat uvicorn sebelum modul ini diimpor; pindahkan juga ke stdout.
for _name in ("uvicorn", "uvicorn.error"):
    for _h in logging.getLogger(_name).handlers:
        if isinstance(_h, logging.StreamHandler):
            _h.setStream(sys.stdout)
logger = logging.getLogger("safesesi")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Lifespan context manager untuk mengelola asyncpg connection pool."""
    settings = get_settings()
    pool: asyncpg.Pool | None = None
    # Di luar development, JWT_SECRET bawaan/lemah membuat startup gagal (tidak ada fallback diam-diam).
    settings.validate_auth_settings()
    settings.validate_debug_settings()

    log_path = configure_timing_file_log(
        getattr(settings, "SIMULATION_LOG_DIR", None), "dev" if settings.APP_ENV.strip().lower() == "development" else "prod"
    )
    if log_path is not None:
        logger.info("Log simulasi per sesi ditulis ke %s", log_path)

    # Validasi model + thinking budget per peran sebelum resource lain dibuat.
    # LLMConfigRejected dibiarkan lolos: startup gagal dengan pesan peran/model/budget.
    if settings.GEMINI_VALIDATE_ON_STARTUP and settings.GEMINI_API_KEY:
        await validate_llm_configs(settings)
    elif settings.GEMINI_VALIDATE_ON_STARTUP:
        logger.warning("GEMINI_API_KEY kosong; validasi konfigurasi LLM dilewati.")

    if settings.DATABASE_URL:
        try:
            logger.info("Menginisialisasi connection pool asyncpg...")
            # statement_cache_size=0 diatur untuk kompatibilitas penuh dengan Supabase Transaction Pooler
            pool = await asyncio.wait_for(
                asyncpg.create_pool(
                    dsn=settings.DATABASE_URL,
                    statement_cache_size=0,
                    min_size=3,  # koneksi hangat: membuka koneksi baru ke DB remote memakan beberapa RTT
                    max_size=20,  # satu giliran memegang 2 koneksi (request + lock), lihat turn_lock.py
                ),
                timeout=3.0,
            )
            app.state.db_pool = pool
            logger.info("Connection pool asyncpg berhasil diinisialisasi.")
        except Exception as exc:
            logger.warning("Gagal menginisialisasi connection pool asyncpg: %s", exc)
            app.state.db_pool = None
    else:
        logger.info("DATABASE_URL kosong. db_pool disetel ke None.")
        app.state.db_pool = None

    configure_turn_lock(app.state.db_pool, timeout_s=settings.TURN_LOCK_TIMEOUT_S)
    purge_task = asyncio.create_task(purge_loop(pool)) if pool is not None else None

    yield

    if purge_task is not None:
        purge_task.cancel()

    # Tunggu Peran C background agar catatan topik akhir tidak hilang saat shutdown
    await drain_background_tasks(timeout_s=settings.NOTES_TIMEOUT_S + 5)
    configure_turn_lock(None)
    close_timing_file_log()

    if pool is not None:
        logger.info("Menutup connection pool asyncpg...")
        await pool.close()
        logger.info("Connection pool asyncpg telah ditutup.")


settings = get_settings()

app = FastAPI(
    title="SafeSesi Backend API",
    description="Backend simulasi klien virtual konseling Motivational Interviewing (MI) SafeSesi.",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(StarletteHTTPException)
async def http_error_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    # Pesan "tidak ditemukan" sengaja tanpa ID untuk pengguna; alamat request (berisi ID) dicatat di sini.
    if exc.status_code == 404:
        logger.info("404 %s %s: %s", request.method, request.url.path, exc.detail)
    return await http_exception_handler(request, exc)


@app.exception_handler(SafeSesiError)
async def safesesi_error_handler(request: Request, exc: SafeSesiError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.message, **({"field": exc.field} if getattr(exc, "field", None) else {})},
    )


# Registrasi router sistem dan API
app.include_router(api_router, prefix="")
app.include_router(api_router, prefix="/api/v1")
