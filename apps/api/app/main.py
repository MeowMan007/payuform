import csv
import io
import os
import time
from collections import defaultdict, deque
from datetime import timedelta
from pathlib import Path
from fastapi import Depends, FastAPI, HTTPException, Request, Response, Header, Query
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import or_, select, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as DBSession
from .database import database
from .models import User, Organization, Membership, Customer, Product, Payment, Journal, Audit, now
from .schemas import Register, Login, OrganizationInput, CustomerInput, ProductInput, PaymentInput, Outcome
from .security import hasher, DUMMY_HASH, verify_password, issue_session, current_user, membership
from .services import audit, create_payment, resolve_sandbox_payment

app = FastAPI(title='FinLedger', version='0.1.0', description='Sandbox financial operations foundation. All amounts are integer minor units.')
from .collection_pages import router as collection_router
app.include_router(collection_router)
attempts = defaultdict(deque)

@app.middleware('http')
async def security_headers(request, call_next):
    is_public = request.url.path.startswith('/api/v1/public/')
    if is_public or (request.url.path.startswith('/api/v1/auth/') and request.method == 'POST'):
        forwarded = request.headers.get('x-forwarded-for', '').split(',')[0].strip()
        client_host = forwarded or (request.client.host if request.client else 'unknown')
        key = (client_host, 'public' if is_public else 'auth')
        window = attempts[key]
        while window and window[0] < time.monotonic() - 60:
            window.popleft()
        if len(window) >= (120 if is_public else 20):
            return Response('Too many requests. Please wait a minute.', status_code=429)
        window.append(time.monotonic())
    response = await call_next(request)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['Referrer-Policy'] = 'same-origin'
    if request.url.path.startswith('/assets/'):
        response.headers.setdefault('Cache-Control', 'public, max-age=31536000, immutable')
    else:
        response.headers['Cache-Control'] = 'no-store'
    return response

@app.exception_handler(IntegrityError)
async def integrity_error(request, exc):
    from fastapi.responses import JSONResponse
    return JSONResponse(status_code=409, content={'detail': 'A conflicting record exists. Refresh and retry with the same operation key.'})

@app.get('/health/live')
def live():
    return {'status': 'ok'}

@app.get('/health/ready')
def ready(db: DBSession = Depends(database, scope="function")):
    db.execute(select(1))
    return {'status': 'ready'}

@app.post('/api/v1/auth/register', status_code=201)
def register(data: Register, response: Response, db: DBSession = Depends(database, scope="function")):
    user = User(name=data.name, email=data.email.lower(), password=hasher.hash(data.password))
    org = Organization(name=data.organization)
    db.add_all([user, org])
    db.flush()
    db.add(Membership(user_id=user.id, org_id=org.id, role='owner'))
    csrf = issue_session(db, user, response)
    return {'csrf': csrf, 'organization_id': org.id}

@app.post('/api/v1/auth/login')
def login(data: Login, response: Response, db: DBSession = Depends(database, scope="function")):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    valid = verify_password(data.password, user.password if user else DUMMY_HASH)
    if not valid or not user:
        raise HTTPException(401, 'Email or password is incorrect')
    return {'csrf': issue_session(db, user, response)}

@app.get('/api/v1/auth/me')
def me(request: Request, user=Depends(current_user), db: DBSession = Depends(database, scope="function")):
    organizations = db.execute(select(Organization, Membership.role).join(Membership, Membership.org_id == Organization.id).where(Membership.user_id == user.id)).all()
    return {'name': user.name, 'email': user.email, 'csrf': request.state.session.csrf, 'organizations': [{'id': org.id, 'name': org.name, 'mode': org.mode, 'role': role} for org, role in organizations]}

@app.post('/api/v1/auth/logout')
def logout(request: Request, response: Response, user=Depends(current_user), db: DBSession = Depends(database, scope="function")):
    db.delete(request.state.session)
    response.delete_cookie('finledger_session', path='/')
    return {'status': 'signed_out'}

@app.post('/api/v1/organizations', status_code=201)
def organization(data: OrganizationInput, user=Depends(current_user), db: DBSession = Depends(database, scope="function")):
    org = Organization(name=data.name)
    db.add(org)
    db.flush()
    db.add(Membership(user_id=user.id, org_id=org.id, role='owner'))
    return {'id': org.id, 'name': org.name}

def serialize(record):
    return {column.name: getattr(record, column.name) for column in record.__table__.columns}

def collection(db, model, org_id, search, page, size):
    query = select(model).where(model.org_id == org_id)
    if search:
        if model is Customer:
            query = query.where(or_(Customer.name.ilike(f'%{search}%'), Customer.email.ilike(f'%{search}%'), Customer.phone.ilike(f'%{search}%')))
        elif model is Payment:
            query = query.where(or_(Payment.description.ilike(f'%{search}%'), Payment.id.ilike(f'%{search}%')))
        else:
            field = model.name if hasattr(model, 'name') else model.description
            query = query.where(field.ilike(f'%{search}%'))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(query.order_by(model.created_at.desc(), model.id).offset((page - 1) * size).limit(size)).all()
    return {'items': [serialize(row) for row in rows], 'total': total, 'page': page, 'size': size}

@app.get('/api/v1/organizations/{org_id}/customers')
def customers(org_id: str, search: str = '', page: int = Query(1, ge=1), size: int = Query(25, ge=1, le=100), member=Depends(membership), db: DBSession = Depends(database, scope="function")):
    return collection(db, Customer, org_id, search, page, size)

@app.post('/api/v1/organizations/{org_id}/customers', status_code=201)
def add_customer(org_id: str, data: CustomerInput, member=Depends(membership), db: DBSession = Depends(database, scope="function")):
    customer = Customer(org_id=org_id, **data.model_dump())
    customer.email = customer.email.lower()
    db.add(customer)
    db.flush()
    audit(db, member, 'customer.created', customer.id)
    return serialize(customer)

@app.get('/api/v1/organizations/{org_id}/products')
def products(org_id: str, search: str = '', page: int = Query(1, ge=1), size: int = Query(25, ge=1, le=100), member=Depends(membership), db: DBSession = Depends(database, scope="function")):
    return collection(db, Product, org_id, search, page, size)

@app.post('/api/v1/organizations/{org_id}/products', status_code=201)
def add_product(org_id: str, data: ProductInput, member=Depends(membership), db: DBSession = Depends(database, scope="function")):
    product = Product(org_id=org_id, **data.model_dump())
    db.add(product)
    db.flush()
    audit(db, member, 'product.created', product.id)
    return serialize(product)

@app.get('/api/v1/organizations/{org_id}/payments')
def payments(org_id: str, search: str = '', page: int = Query(1, ge=1), size: int = Query(25, ge=1, le=100), member=Depends(membership), db: DBSession = Depends(database, scope="function")):
    return collection(db, Payment, org_id, search, page, size)

@app.post('/api/v1/organizations/{org_id}/payments', status_code=201)
def add_payment(org_id: str, data: PaymentInput, idempotency_key: str = Header(min_length=16, max_length=120), member=Depends(membership), db: DBSession = Depends(database, scope="function")):
    return serialize(create_payment(db, member, data, idempotency_key))

@app.post('/api/v1/organizations/{org_id}/payments/{payment_id}/simulate')
def simulate(org_id: str, payment_id: str, data: Outcome, member=Depends(membership), db: DBSession = Depends(database, scope="function")):
    return serialize(resolve_sandbox_payment(db, member, payment_id, data.outcome))

@app.get('/api/v1/organizations/{org_id}/ledger')
def ledger(org_id: str, page: int = Query(1, ge=1), size: int = Query(25, ge=1, le=100), member=Depends(membership), db: DBSession = Depends(database, scope="function")):
    return collection(db, Journal, org_id, '', page, size)

@app.get('/api/v1/organizations/{org_id}/activity')
def activity(org_id: str, member=Depends(membership), db: DBSession = Depends(database, scope="function")):
    records = db.scalars(select(Audit).where(Audit.org_id == org_id).order_by(Audit.created_at.desc()).limit(100)).all()
    return {'items': [serialize(row) for row in records]}

@app.get('/api/v1/organizations/{org_id}/overview')
def overview(org_id: str, days: int = Query(30, ge=1, le=365), member=Depends(membership), db: DBSession = Depends(database, scope="function")):
    start = now() - timedelta(days=days)
    totals = db.execute(select(Payment.state, func.sum(Payment.amount), func.count()).where(Payment.org_id == org_id, Payment.created_at >= start).group_by(Payment.state)).all()
    amounts = {state: amount for state, amount, count in totals}
    counts = {state: count for state, amount, count in totals}
    daily = db.execute(select(func.date(Payment.created_at), func.sum(Payment.amount)).where(Payment.org_id == org_id, Payment.state == 'captured', Payment.created_at >= start).group_by(func.date(Payment.created_at)).order_by(func.date(Payment.created_at))).all()
    methods = db.execute(select(Payment.method, func.sum(Payment.amount)).where(Payment.org_id == org_id, Payment.state == 'captured', Payment.created_at >= start).group_by(Payment.method)).all()
    return {'currency': 'INR', 'captured': amounts.get('captured', 0), 'pending': amounts.get('pending', 0), 'failed': amounts.get('failed', 0), 'count': sum(counts.values()), 'captured_count': counts.get('captured', 0), 'daily': [{'date': str(date), 'amount': amount} for date, amount in daily], 'methods': [{'method': method, 'amount': amount} for method, amount in methods]}

@app.get('/api/v1/organizations/{org_id}/export')
def export(org_id: str, member=Depends(membership), db: DBSession = Depends(database, scope="function")):
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['Payment ID', 'Amount (paise)', 'Currency', 'State', 'Evidence', 'Created at'])
    for payment in db.scalars(select(Payment).where(Payment.org_id == org_id).order_by(Payment.created_at).limit(10000)):
        writer.writerow([payment.id, payment.amount, payment.currency, payment.state, payment.evidence, payment.created_at.isoformat()])
    return StreamingResponse(iter([output.getvalue()]), media_type='text/csv', headers={'Content-Disposition': 'attachment; filename="finledger-payments.csv"'})


def mount_frontend_spa(application: FastAPI) -> None:
    """Serve built frontend static assets and SPA fallback when present."""
    dist_dir = Path(os.getenv('FRONTEND_DIST_DIR', '/app/static')).resolve()
    index_file = dist_dir / 'index.html'
    if not index_file.is_file():
        return
    assets_dir = dist_dir / 'assets'
    if assets_dir.is_dir():
        application.mount('/assets', StaticFiles(directory=str(assets_dir)), name='frontend-assets')

    @application.get('/{full_path:path}', include_in_schema=False)
    def spa_fallback(full_path: str):
        if full_path.startswith(('api/', 'health/')) or full_path in ('api', 'health', 'docs', 'openapi.json', 'redoc'):
            raise HTTPException(404, 'Not found')
        candidate = (dist_dir / full_path).resolve()
        if full_path and candidate.is_file() and candidate.is_relative_to(dist_dir):
            return FileResponse(candidate)
        return FileResponse(index_file)


mount_frontend_spa(app)
