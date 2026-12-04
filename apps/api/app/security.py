import hashlib
import os
import secrets
from datetime import timedelta, timezone
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import select, text
from sqlalchemy.orm import Session as DBSession
from .database import database
from .models import Session, User, Membership, now

hasher = PasswordHasher()
DUMMY_HASH = hasher.hash(secrets.token_urlsafe(32))

def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()

def issue_session(db, user, response):
    token = secrets.token_urlsafe(48)
    csrf = secrets.token_urlsafe(32)
    db.add(Session(token=digest(token), user_id=user.id, csrf=csrf, expires=now() + timedelta(hours=12)))
    response.set_cookie('finledger_session', token, httponly=True, secure=os.getenv('COOKIE_SECURE') == 'true', samesite='lax', max_age=43200, path='/')
    return csrf

def verify_password(password, hashed):
    try:
        return hasher.verify(hashed, password)
    except (VerificationError, InvalidHashError):
        return False

def current_user(request: Request, db: DBSession = Depends(database, scope="function")):
    token = request.cookies.get('finledger_session', '')
    session = db.get(Session, digest(token))
    if not session or session.expires.replace(tzinfo=timezone.utc) <= now():
        raise HTTPException(401, 'Please sign in to continue')
    if request.method not in ('GET', 'HEAD', 'OPTIONS'):
        if not secrets.compare_digest(request.headers.get('X-CSRF-Token', ''), session.csrf):
            raise HTTPException(403, 'Invalid CSRF token')
    request.state.session = session
    return db.get(User, session.user_id)

def membership(org_id: str, request: Request, user: User = Depends(current_user), db: DBSession = Depends(database, scope="function")):
    member = db.get(Membership, (user.id, org_id))
    if not member:
        raise HTTPException(404, 'Workspace not found')
    if request.method not in ('GET', 'HEAD') and member.role not in ('owner', 'administrator', 'finance_manager'):
        raise HTTPException(403, 'Your role cannot change financial records')
    if db.bind.dialect.name == 'postgresql':
        db.execute(text("SELECT set_config('app.org_id', :org, true)"), {'org': org_id})
    return member
