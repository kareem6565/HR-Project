"""Authentication endpoints for login, session inspection, and logout (Prompt 2)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.v1.deps import RequestContext, get_request_context
from app.api.v1.schemas.auth import (
    LoginRequest,
    TokenResponse,
    UserProfileResponse,
)
from app.core.config import settings
from app.core.database import get_db
from app.core.security import create_access_token, verify_password
from app.models.organization import Organization
from app.models.user import User
from app.services.audit_service import AuditService
from app.services.login_throttle import login_throttle

router = APIRouter()


@router.post("/auth/login", response_model=TokenResponse)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)) -> TokenResponse:
    """Authenticate with email and password, returning a signed JWT access token.

    Failed attempts are audited and counted per (email, client IP) and per client
    IP. After ``LOGIN_MAX_ATTEMPTS`` failures the pair is locked out for the rest of
    the ``LOGIN_LOCKOUT_SECONDS`` window and the API answers 429 with Retry-After.
    A generic failure message is used so the response does not reveal whether the
    account exists or is active.
    """
    if not settings.allow_local_login:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Password login is disabled on this deployment.",
        )

    email_clean = body.email.strip().lower()
    ip = request.client.host if request.client else "unknown"

    blocked = login_throttle.check(
        email_clean,
        ip,
        max_attempts=settings.login_max_attempts,
        ip_max_attempts=settings.login_ip_max_attempts,
        window_seconds=settings.login_lockout_seconds,
    )
    if blocked is not None:
        category, retry_after = blocked
        AuditService().log_auth_failure(db, category=category)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed sign-in attempts. Try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    def fail(category: str, organization_id: uuid.UUID | None) -> HTTPException:
        login_throttle.record_failure(email_clean, ip)
        AuditService().log_auth_failure(db, category=category, organization_id=organization_id)
        return HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    stmt = select(User).where(func.lower(User.email) == email_clean)
    if body.organization_id is not None:
        stmt = stmt.where(User.organization_id == body.organization_id)

    users = db.scalars(stmt).all()
    if len(users) != 1:
        raise fail("invalid_credentials", body.organization_id)

    user = users[0]
    if not user.is_active or user.status != "active":
        raise fail("account_inactive", user.organization_id)

    if not user.password_hash or not verify_password(body.password, user.password_hash):
        raise fail("invalid_credentials", user.organization_id)

    organization = db.get(Organization, user.organization_id)
    if organization is None or organization.status != "active":
        raise fail("organization_inactive", user.organization_id)

    login_throttle.reset_pair(email_clean, ip)
    token = create_access_token(
        user_id=user.id,
        organization_id=user.organization_id,
        role=user.role,
        roles=user.effective_roles,
        token_version=user.token_version,
    )

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        expires_in=settings.jwt_expire_minutes * 60,
        user=UserProfileResponse.model_validate(user),
    )


@router.get("/auth/me", response_model=UserProfileResponse)
def get_current_user_profile(
    ctx: RequestContext = Depends(get_request_context),
) -> UserProfileResponse:
    """Return the authenticated caller's profile and organization context."""
    if ctx.auth_scheme != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bearer token authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return UserProfileResponse.model_validate(ctx.user)


@router.post("/auth/logout")
def logout(
    ctx: RequestContext = Depends(get_request_context),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Revoke all active tokens for the authenticated user by bumping token_version."""
    if ctx.auth_scheme != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bearer token authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    ctx.user.token_version += 1
    db.commit()
    return {"detail": "Logged out successfully."}
