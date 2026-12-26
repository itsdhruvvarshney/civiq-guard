from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session

from .auth import COOKIE, Credentials, derive, digest, operator, password_hash, profile
from .database import DEMO, get_db
from .entities import SessionToken, User

Role = Literal["Administrator", "Road Safety Analyst", "Field Engineer", "Viewer"]
router = APIRouter(prefix="/api/account")


class NewOperator(Credentials):
    role: Role


class RoleChange(BaseModel):
    role: Role


class ProfileChange(BaseModel):
    display_name: str = Field(min_length=1, max_length=80)


class PasswordChange(BaseModel):
    current: SecretStr = Field(max_length=128)
    password: SecretStr = Field(min_length=8, max_length=128)


def current(request, db):
    user = operator(request, db)
    if not user:
        raise HTTPException(401, "Sign in to your workspace.")
    return user


def admin(request, db):
    user = current(request, db)
    if DEMO or user.role != "Administrator":
        raise HTTPException(
            403, "Account administration requires a private administrator session."
        )


@router.patch("/profile")
def update(payload: ProfileChange, request: Request, db: Session = Depends(get_db)):
    user = current(request, db)
    if not payload.display_name.strip():
        raise HTTPException(422, "Enter a display name.")
    user.display_name = payload.display_name.strip()
    db.commit()
    return profile(user)


@router.patch("/password")
def change_password(
    payload: PasswordChange, request: Request, db: Session = Depends(get_db)
):
    import secrets

    db.execute(text("BEGIN IMMEDIATE"))
    user = current(request, db)
    salt, saved = user.password_hash.split(":")
    if DEMO or not secrets.compare_digest(
        derive(payload.current.get_secret_value(), salt), saved
    ):
        raise HTTPException(403, "Current password could not be verified.")
    user.password_hash = password_hash(payload.password.get_secret_value())
    db.execute(
        delete(SessionToken).where(
            SessionToken.user_id == user.id,
            SessionToken.digest != digest(request.cookies[COOKIE]),
        )
    )
    db.commit()
    return profile(user)


@router.get("/users")
def users(request: Request, db: Session = Depends(get_db)):
    admin(request, db)
    return [profile(user) for user in db.scalars(select(User).order_by(User.name))]


@router.post("/users")
def create(payload: NewOperator, request: Request, db: Session = Depends(get_db)):
    db.execute(text("BEGIN IMMEDIATE"))
    admin(request, db)
    if db.scalar(select(User.id).filter_by(name=payload.name)):
        raise HTTPException(409, "Operator name already exists.")
    user = User(
        name=payload.name,
        role=payload.role,
        password_hash=password_hash(payload.password.get_secret_value()),
    )
    db.add(user)
    db.commit()
    return profile(user)


@router.patch("/users/{name}")
def change_role(
    name: str, payload: RoleChange, request: Request, db: Session = Depends(get_db)
):
    db.execute(text("BEGIN IMMEDIATE"))
    admin(request, db)
    user = db.scalar(select(User).filter_by(name=name))
    if not user:
        raise HTTPException(404, "Operator does not exist.")
    if user.role == "Administrator" and payload.role != user.role:
        count = db.scalar(select(func.count(User.id)).filter_by(role="Administrator"))
        if count <= 1:
            raise HTTPException(
                409, "Keep at least one administrator in this workspace."
            )
    user.role = payload.role
    db.commit()
    return profile(user)
