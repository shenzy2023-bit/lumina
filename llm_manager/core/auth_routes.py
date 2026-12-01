"""Lumina Auth API — register/login/logout/me via Supabase Auth."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

auth_router = APIRouter(tags=["auth"])

# Tek bir kimlik doğrulama hatası mesajı: hesap enumerasyonunu engeller.
_INVALID_CREDENTIALS = "E-posta veya şifre hatalı."


class RegisterRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class AuthResponse(BaseModel):
    access_token: str
    user: dict[str, Any]


def _resolve_email(identifier: str) -> str:
    """Convert a username to an email if needed — Supabase requires email auth."""
    return identifier if "@" in identifier else f"{identifier}@lumina.app"


def _user_info(user: Any) -> dict[str, Any]:
    """Extract safe user info from a Supabase AuthUser / AuthResponse."""
    u = getattr(user, "user", user) or user
    return {
        "id": str(getattr(u, "id", "")),
        "email": getattr(u, "email", ""),
        "created_at": getattr(u, "created_at", ""),
    }


def _register(
    session_manager: Any,
    email: str,
    password: str,
) -> AuthResponse:
    """Register a new user via Supabase Auth."""
    if not session_manager or not session_manager.client:
        raise HTTPException(status_code=503, detail="Kimlik doğrulama servisi şu an kullanılamıyor.")
    try:
        result = session_manager.client.auth.sign_up({
            "email": email,
            "password": password,
        })
        session = result.session if hasattr(result, "session") else None
        if not session or not session.access_token:
            raise HTTPException(status_code=500, detail="Hesap oluşturuldu ancak oturum başlatılamadı.")
        return AuthResponse(
            access_token=session.access_token,
            user=_user_info(result),
        )
    except HTTPException:
        raise
    except Exception as exc:
        msg = str(exc).lower()
        if "already exists" in msg or "already registered" in msg:
            raise HTTPException(status_code=409, detail="Bu e-posta adresi zaten kayıtlı.")
        if "weak" in msg:
            raise HTTPException(status_code=422, detail="Şifre çok zayıf. En az 6 karakter kullan.")
        logger.error("Kayıt hatası: %s", exc)
        raise HTTPException(status_code=500, detail="Kayıt sırasında bir hata oluştu.")


def _login(session_manager: Any, identifier: str, password: str) -> AuthResponse:
    """Log in via Supabase Auth — supports email or username."""
    if not session_manager or not session_manager.client:
        raise HTTPException(status_code=503, detail="Kimlik doğrulama servisi şu an kullanılamıyor.")
    email = _resolve_email(identifier)
    try:
        result = session_manager.client.auth.sign_in_with_password({
            "email": email,
            "password": password,
        })
        session = result.session if hasattr(result, "session") else None
        if not session or not session.access_token:
            raise HTTPException(status_code=401, detail=_INVALID_CREDENTIALS)
        return AuthResponse(
            access_token=session.access_token,
            user=_user_info(result),
        )
    except HTTPException:
        raise
    except Exception as exc:
        msg = str(exc).lower()
        # SECURITY: "kullanıcı yok" ile "şifre yanlış" ayrımı hesap enumerasyonuna
        # izin veriyordu. Her iki durum da aynı kod ve mesajı döndürür.
        if "invalid login" in msg or "invalid credentials" in msg or "wrong password" in msg or "not found" in msg:
            raise HTTPException(status_code=401, detail=_INVALID_CREDENTIALS)
        logger.error("Giriş hatası: %s", exc)
        raise HTTPException(status_code=401, detail=_INVALID_CREDENTIALS)


def _me(session_manager: Any, access_token: str) -> AuthResponse:
    """Get the current user from a valid access token."""
    if not session_manager or not session_manager.client:
        raise HTTPException(status_code=503, detail="Kimlik doğrulama servisi şu an kullanılamıyor.")
    try:
        user = session_manager.client.auth.get_user(access_token)
        if not user or not user.user:
            raise HTTPException(status_code=401, detail="Geçersiz veya süresi dolmuş oturum.")
        return AuthResponse(
            access_token=access_token,
            user=_user_info(user),
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Oturum doğrulama hatası: %s", exc)
        raise HTTPException(status_code=401, detail="Oturum doğrulanamadı.")


def _logout(session_manager: Any, access_token: str) -> dict[str, bool]:
    """Sign out by revoking the session token."""
    if not session_manager or not session_manager.client:
        raise HTTPException(status_code=503, detail="Kimlik doğrulama servisi şu an kullanılamıyor.")
    try:
        session_manager.client.auth.sign_out(jwt=access_token)
    except Exception as exc:
        logger.warning("Çıkış sırasında hata (önemsiz): %s", exc)
    return {"success": True}


def register_auth_routes(app: Any, session_manager: Any, limiter: Any = None) -> None:
    """Register all auth endpoints on the FastAPI app.

    `limiter` is the same slowapi instance attached to ``app.state.limiter``.
    Passing it in (instead of importing a module-level global) keeps a single
    rate-limit backend and lets tests run without slowapi installed.
    """

    def _limit(spec: str):
        """Apply a slowapi limit when a limiter is available."""

        def decorator(fn):
            return limiter.limit(spec)(fn) if limiter is not None else fn

        return decorator

    @app.post("/api/auth/register", response_model=AuthResponse)
    @_limit("3/minute")
    async def register(body: RegisterRequest, request: Request):
        return _register(session_manager, body.email.strip(), body.password)

    @app.post("/api/auth/login", response_model=AuthResponse)
    @_limit("5/minute")
    async def login(body: LoginRequest, request: Request):
        return _login(session_manager, body.identifier.strip(), body.password)

    @app.get("/api/auth/me", response_model=AuthResponse)
    async def me(request: Request):
        auth = request.headers.get("authorization", "")
        token = auth.removeprefix("Bearer ").strip() if auth.startswith("Bearer ") else ""
        if not token:
            raise HTTPException(status_code=401, detail="Oturum bulunamadı. Lütfen giriş yap.")
        return _me(session_manager, token)

    @app.post("/api/auth/logout")
    async def logout(request: Request):
        auth = request.headers.get("authorization", "")
        token = auth.removeprefix("Bearer ").strip() if auth.startswith("Bearer ") else ""
        _logout(session_manager, token)
        return {"success": True}
