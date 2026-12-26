"""Single-operator authentication for the loopback workspace."""

import hashlib
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from .database import get_db
from .entities import SessionToken, SystemSetting, User

router = APIRouter(prefix="/api/auth")
COOKIE = "guard_session"
LIFETIME = 8 * 3600


class Credentials(BaseModel):
    name: str = Field(pattern=r"^[a-zA-Z0-9_.-]{2,40}$")
    password: SecretStr = Field(min_length=8, max_length=128)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def derive(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()


def operator(request: Request, db: Session):
    token = request.cookies.get(COOKIE, "")
    session = db.scalar(
        select(SessionToken).where(
            SessionToken.digest == digest(token), SessionToken.expires > int(time.time())
        )
    )
    return db.get(User, session.user_id) if session else None


@router.get("/session")
def session_info(request: Request, db: Session = Depends(get_db)):
    user = operator(request, db)
    return {"name": user.name if user else None, "setup": db.scalar(select(User.id)) is None}


@router.post("/{action}")
def sign_in(action: str, response: Response, data: Credentials, db: Session = Depends(get_db)):
    db.execute(text("BEGIN IMMEDIATE"))
    password = data.password.get_secret_value()
    user = db.scalar(select(User))
    if action == "setup" and not user:
        salt = secrets.token_hex(16)
        user = User(name=data.name, password_hash=salt + ":" + derive(password, salt))
        db.add(user)
        db.flush()
    elif action == "login" and user:
        salt, saved = user.password_hash.split(":")
        if not secrets.compare_digest(derive(password, salt), saved) or user.name != data.name:
            raise HTTPException(401, "Check your operator name and password.")
    else:
        raise HTTPException(409, "Refresh to check local account setup.")
    token = secrets.token_urlsafe(32)
    db.execute(delete(SessionToken).where(SessionToken.expires <= int(time.time())))
    db.add(SessionToken(user_id=user.id, digest=digest(token), expires=int(time.time()) + LIFETIME))
    db.commit()
    response.set_cookie(COOKIE, token, max_age=LIFETIME, httponly=True, samesite="strict", path="/api")
    return {"name": user.name, "setup": False}


@router.delete("/session")
def sign_out(request: Request, response: Response, db: Session = Depends(get_db)):
    db.execute(
        delete(SessionToken).where(SessionToken.digest == digest(request.cookies.get(COOKIE, "")))
    )
    db.commit()
    response.delete_cookie(COOKIE, path="/api")
    return {"signed_out": True}


def workspace(request: Request, db: Session = Depends(get_db)):
    # A read transaction pins the active run for the duration of the snapshot.
    if request.method == "GET":
        db.execute(text("BEGIN"))
    else:
        db.execute(text("BEGIN IMMEDIATE"))
    user = operator(request, db)
    if not user:
        raise HTTPException(401, "Sign in to your local workspace.")
    run = db.get(SystemSetting, 1).active_run
    requested = request.headers.get("X-Run-Id") or request.query_params.get("run_id")
    if requested and str(run) != requested:
        raise HTTPException(409, "The scenario changed. Refresh this workspace.")
    db.info.update(run=run, user=user.id)
    return user
