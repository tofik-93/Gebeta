"""Sign-in with secure cookie sessions, and the access checks used by staff and owner routes (FR12)."""

import hashlib
import math
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from . import login_limit, settings
from .db import get_db
from .models import Role, User, UserSession, utcnow
from .passwords import DUMMY_HASH, verify_password

router = APIRouter(prefix="/auth")

DB = Annotated[Session, Depends(get_db)]


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=200)


class MeOut(BaseModel):
    username: str
    role: Role
    shop_slug: str
    shop_name: str


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)  # SQLite drops the timezone


def user_from_token(db: Session, token: str | None) -> User | None:
    if not token or len(token) > 100:
        return None
    session = db.get(UserSession, _token_hash(token))
    if session is None or _aware(session.expires_at) <= utcnow():
        return None
    user = session.user
    return user if user.active else None


def current_user(db: DB, token: Annotated[str | None, Cookie(alias=settings.SESSION_COOKIE)] = None) -> User:
    user = user_from_token(db, token)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in.")
    return user


def require_owner(user: Annotated[User, Depends(current_user)]) -> User:
    if user.role != Role.owner:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the owner can do this.")
    return user


CurrentUser = Annotated[User, Depends(current_user)]
Owner = Annotated[User, Depends(require_owner)]


def me_out(user: User) -> MeOut:
    return MeOut(username=user.username, role=user.role, shop_slug=user.shop.slug, shop_name=user.shop.name)


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: DB) -> MeOut:
    username = body.username.strip().lower()
    address = request.client.host if request.client else "unknown"
    wait = login_limit.retry_after(address, username)
    if wait:
        minutes = max(1, math.ceil(wait / 60))
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"Too many wrong passwords. Try again in {minutes} minute{'s' if minutes > 1 else ''}.",
            headers={"Retry-After": str(wait)},
        )

    user = db.scalar(select(User).where(User.username == username))
    valid = verify_password(body.password, user.password_hash if user else DUMMY_HASH)
    if user is None or not valid or not user.active:
        login_limit.record_failure(address, username)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong username or password.")
    login_limit.record_success(address, username)

    token = secrets.token_urlsafe(32)
    expires = utcnow() + timedelta(hours=settings.SESSION_HOURS)
    db.execute(delete(UserSession).where(UserSession.expires_at <= utcnow()))  # tidy up old sessions
    db.add(UserSession(token_hash=_token_hash(token), user_id=user.id, expires_at=expires))
    db.commit()

    response.set_cookie(
        settings.SESSION_COOKIE, token,
        max_age=settings.SESSION_HOURS * 3600,
        httponly=True, secure=settings.COOKIE_SECURE, samesite="lax", path="/",
    )
    return me_out(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response, db: DB,
           token: Annotated[str | None, Cookie(alias=settings.SESSION_COOKIE)] = None) -> None:
    if token:
        db.execute(delete(UserSession).where(UserSession.token_hash == _token_hash(token)))
        db.commit()
    response.delete_cookie(settings.SESSION_COOKIE, path="/",
                           httponly=True, secure=settings.COOKIE_SECURE, samesite="lax")


@router.get("/me")
def me(user: CurrentUser) -> MeOut:
    return me_out(user)
