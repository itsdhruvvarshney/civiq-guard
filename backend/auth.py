"""Single-operator authentication for the loopback workspace."""

import hashlib
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from .database import DEMO, get_db
from .entities import SessionToken, SystemSetting, User

router = APIRouter(prefix="/api/auth")
COOKIE = "guard_jury" if DEMO else "guard_session"
LIFETIME = 8 * 3600


class Credentials(BaseModel):
    name: str = Field(pattern=r"^[a-zA-Z0-9_.-]{2,40}$")
    password: SecretStr = Field(min_length=8, max_length=128)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def derive(password, salt):
    return hashlib.scrypt(
        password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1
    ).hex()


def operator(request: Request, db: Session):
    token = request.cookies.get(COOKIE, "")
    session = db.scalar(
        select(SessionToken).where(
            SessionToken.digest == digest(token),
            SessionToken.expires > int(time.time()),
        )
    )
    return db.get(User, session.user_id) if session else None


@router.get("/session")
def session_info(request: Request, db: Session = Depends(get_db)):
    user = operator(request, db)
    return profile(user, setup=db.scalar(select(User.id)) is None)


def profile(user, setup=False):
    return {
        "name": user.name if user else None,
        "role": user.role if user else None,
        "display_name": user.display_name if user else None,
        "setup": setup,
        "demo": DEMO,
    }


def password_hash(password):
    salt = secrets.token_hex(16)
    return salt + ":" + derive(password, salt)


@router.post("/demo")
def demo_entry(response: Response, db: Session = Depends(get_db)):
    if not DEMO:
        raise HTTPException(404, "Jury access requires the separate demo workspace.")
    db.execute(text("BEGIN IMMEDIATE"))
    user = db.scalar(select(User).where(User.name == "jury"))
    if not user:
        user = User(
            name="jury",
            role="Administrator",
            display_name="Jury operator",
            password_hash=password_hash(secrets.token_urlsafe(32)),
        )
        db.add(user)
        db.flush()
    return establish(db, response, user)


@router.post("/{action}")
def sign_in(
    action: str, response: Response, data: Credentials, db: Session = Depends(get_db)
):
    db.execute(text("BEGIN IMMEDIATE"))
    password = data.password.get_secret_value()
    user = db.scalar(select(User).where(User.name == data.name))
    if action == "setup" and db.scalar(select(User.id).limit(1)) is None and not DEMO:
        user = User(name=data.name, password_hash=password_hash(password))
        db.add(user)
        db.flush()
    elif action == "login" and user:
        salt, saved = user.password_hash.split(":")
        if (
            not secrets.compare_digest(derive(password, salt), saved)
            or user.name != data.name
        ):
            raise HTTPException(401, "Check your operator name and password.")
    elif action == "login":
        raise HTTPException(401, "Check your operator name and password.")
    else:
        raise HTTPException(409, "Refresh to check local account setup.")
    return establish(db, response, user)


def establish(db, response, user):
    token = secrets.token_urlsafe(32)
    db.execute(delete(SessionToken).where(SessionToken.expires <= int(time.time())))
    db.add(
        SessionToken(
            user_id=user.id, digest=digest(token), expires=int(time.time()) + LIFETIME
        )
    )
    db.commit()
    response.set_cookie(
        COOKIE, token, max_age=LIFETIME, httponly=True, samesite="strict", path="/api"
    )
    return profile(user)


@router.delete("/session")
def sign_out(request: Request, response: Response, db: Session = Depends(get_db)):
    db.execute(
        delete(SessionToken).where(
            SessionToken.digest == digest(request.cookies.get(COOKIE, ""))
        )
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
    if request.method not in ("GET", "HEAD") and user.role != "Administrator":
        feature = request.url.path.split("/")[2]
        allowed = {
            "Road Safety Analyst": {
                "audits",
                "fleet",
                "events",
                "risk",
                "geometry",
                "incidents",
            },
            "Field Engineer": {
                "devices",
                "gateway",
                "incidents",
                "events",
                "interventions",
                "impact",
            },
            "Viewer": set(),
        }
        if feature not in allowed.get(user.role, set()):
            raise HTTPException(403, "Your role does not allow this operation.")
    db.info.update(run=run, user=user.id, role=user.role)
    return user
