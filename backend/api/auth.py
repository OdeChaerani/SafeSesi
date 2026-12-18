"""Login, refresh (rotasi), logout, dan aktivasi akun (BRD 3.3 no. 1). Aturannya ada di services/auth/sessions
dan services/auth/activation; di sini hanya HTTP dan cookie refresh token (httpOnly, tidak terbaca JavaScript)."""
from __future__ import annotations

from typing import Any

import asyncpg
from fastapi import APIRouter, Cookie, Depends, Request, Response, status
from fastapi.responses import JSONResponse

from api.deps import FieldErrorRoute, get_current_user, get_db
from core.config import Settings, get_settings
from core.rate_limit import client_ip
from schemas.auth import ActivateRequest, ChangePasswordRequest, ForgotPasswordRequest, LoginRequest, TokenResponse
from schemas.profile import AdminMe, LecturerMe, StudentMe
from services.auth import activation as account_activation, sessions as auth_sessions

router = APIRouter(prefix="/auth", tags=["auth"], route_class=FieldErrorRoute)

REFRESH_COOKIE = "safesesi_refresh"
# Cookie hanya dikirim ke endpoint auth, bukan ke setiap permintaan API.
REFRESH_COOKIE_PATH = "/api/v1/auth"

Db = Depends(get_db)
RefreshCookie = Cookie(default=None, alias=REFRESH_COOKIE)


def _set_refresh_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        REFRESH_COOKIE,
        token,
        max_age=settings.REFRESH_TOKEN_DAYS * 86400,
        httponly=True,
        # Lax: tidak terkirim pada POST lintas situs (melindungi dari CSRF). Di production dengan
        # frontend & API beda situs, ubah ke SameSite=None (wajib Secure) atau satukan domainnya.
        samesite="lax",
        secure=not settings.is_development,
        path=REFRESH_COOKIE_PATH,
    )


def _clear_refresh_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        REFRESH_COOKIE, path=REFRESH_COOKIE_PATH, httponly=True, samesite="lax", secure=not settings.is_development
    )


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
async def forgot_password(payload: ForgotPasswordRequest, request: Request, conn: asyncpg.Connection = Db) -> Any:
    """Mengirim tautan atur ulang kata sandi ke email akun. Tanpa email, permintaan diteruskan ke admin."""
    settings = get_settings()
    return await account_activation.request_password_reset(conn, settings, client_ip(request, settings), payload.email)


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, response: Response, request: Request, conn: asyncpg.Connection = Db) -> Any:
    settings = get_settings()
    body, refresh = await auth_sessions.login(conn, settings, client_ip(request, settings), payload)
    _set_refresh_cookie(response, refresh, settings)
    return body


@router.post("/refresh", response_model=TokenResponse)
async def refresh_session(
    response: Response, request: Request, conn: asyncpg.Connection = Db, refresh_cookie: str | None = RefreshCookie
) -> Any:
    settings = get_settings()
    result = await auth_sessions.rotate_refresh(conn, settings, client_ip(request, settings), refresh_cookie)
    if result is None:
        # JSONResponse (bukan HTTPException) agar cookie yang sudah tidak berlaku ikut dihapus.
        failed = JSONResponse(status_code=status.HTTP_401_UNAUTHORIZED, content={"detail": auth_sessions.REFRESH_FAILED})
        _clear_refresh_cookie(failed, settings)
        return failed
    body, new_refresh = result
    _set_refresh_cookie(response, new_refresh, settings)
    return body


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response, conn: asyncpg.Connection = Db, refresh_cookie: str | None = RefreshCookie) -> Response:
    """Mencabut family refresh token perangkat ini (access token habis sendiri dalam beberapa menit)."""
    settings = get_settings()
    await auth_sessions.logout(conn, refresh_cookie)
    response.status_code = status.HTTP_204_NO_CONTENT
    _clear_refresh_cookie(response, settings)
    return response


@router.post("/activate")
async def activate_account(payload: ActivateRequest, request: Request, conn: asyncpg.Connection = Db) -> dict[str, str]:
    """Aktivasi akun baru ATAU atur ulang kata sandi lewat tautan dari admin (token sekali pakai, ada masa berlaku)."""
    settings = get_settings()
    return await account_activation.activate_account(conn, settings, client_ip(request, settings), payload)


@router.get("/me", response_model=StudentMe | LecturerMe | AdminMe)
async def me(user: dict[str, Any] = Depends(get_current_user), conn: asyncpg.Connection = Db) -> Any:
    """Data akun pengguna yang sedang masuk. Tidak menerima parameter id: hanya data milik sendiri."""
    return await auth_sessions.current_account(conn, user)


@router.post("/change-password", response_model=TokenResponse)
async def change_password(
    payload: ChangePasswordRequest,
    response: Response,
    request: Request,
    user: dict[str, Any] = Depends(get_current_user),
    conn: asyncpg.Connection = Db,
) -> Any:
    """Ganti kata sandi pengguna yang sedang masuk. Semua sesi lain dicabut, perangkat ini langsung diberi sesi baru."""
    settings = get_settings()
    body, refresh = await auth_sessions.change_password(conn, settings, client_ip(request, settings), user, payload)
    _set_refresh_cookie(response, refresh, settings)
    return body
