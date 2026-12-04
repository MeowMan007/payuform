import os
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, update
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.database import Base, database
from app.main import app, attempts
from app.models import Journal, Outbox, Membership

@pytest.fixture
def environment():
    engine = create_engine('sqlite://', connect_args={'check_same_thread': False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    sessions = sessionmaker(engine, expire_on_commit=False)
    def override():
        with sessions() as db:
            try:
                yield db
                db.commit()
            except Exception:
                db.rollback()
                raise
    app.dependency_overrides[database] = override
    attempts.clear()
    with TestClient(app) as client:
        yield client, sessions
    app.dependency_overrides.clear()
    engine.dispose()

def account(client, email='owner@example.com'):
    response = client.post('/api/v1/auth/register', json={'name': 'Test Owner', 'email': email, 'password': 'correct-horse-battery', 'organization': 'Test Business'})
    assert response.status_code == 201, response.text
    client.headers['X-CSRF-Token'] = response.json()['csrf']
    return '/api/v1/organizations/' + response.json()['organization_id']

def payment(client, base, key='test-payment-key-0001'):
    customer = client.post(base + '/customers', json={'name': 'Test Customer', 'email': 'customer@example.com'})
    assert customer.status_code == 201
    body = {'customer_id': customer.json()['id'], 'amount': 12345, 'description': 'Consultation', 'method': 'upi'}
    response = client.post(base + '/payments', json=body, headers={'Idempotency-Key': key})
    assert response.status_code == 201, response.text
    return response.json(), body

def test_capture_replay_is_atomic_and_balanced(environment):
    client, sessions = environment
    base = account(client)
    record, body = payment(client, base)
    for _ in range(3):
        response = client.post(base + '/payments/' + record['id'] + '/simulate', json={'outcome': 'captured'})
        assert response.status_code == 200
    with sessions() as db:
        journals = db.scalars(select(Journal)).all()
        assert len(journals) == 1
        assert journals[0].amount == 12345
        assert journals[0].debit_account == 'Gateway clearing'
        assert journals[0].credit_account == 'Unallocated customer receipts'
        assert len(db.scalars(select(Outbox)).all()) == 1
    assert client.get(base + '/overview').json()['captured'] == 12345
    assert client.post(base + '/payments/' + record['id'] + '/simulate', json={'outcome': 'failed'}).status_code == 409

def test_idempotency_rejects_changed_payload(environment):
    client, _ = environment
    base = account(client)
    record, body = payment(client, base)
    retry = client.post(base + '/payments', json=body, headers={'Idempotency-Key': 'test-payment-key-0001'})
    assert retry.json()['id'] == record['id']
    body['amount'] += 1
    assert client.post(base + '/payments', json=body, headers={'Idempotency-Key': 'test-payment-key-0001'}).status_code == 409

def test_cross_tenant_reads_and_writes_rejected(environment):
    client, _ = environment
    first = account(client)
    record, body = payment(client, first)
    second = account(client, 'other@example.com')
    assert client.get(first + '/payments').status_code == 404
    assert client.get(first + '/overview').status_code == 404
    assert client.get(first + '/export').status_code == 404
    assert client.post(second + '/payments', json=body, headers={'Idempotency-Key': 'cross-tenant-key-0001'}).status_code == 404
    assert client.post(second + '/payments/' + record['id'] + '/simulate', json={'outcome': 'captured'}).status_code == 404
    assert client.get(second + '/payments').json()['total'] == 0

def test_csrf_revocation_and_viewer_permissions(environment):
    client, sessions = environment
    base = account(client)
    csrf = client.headers.pop('X-CSRF-Token')
    assert client.post(base + '/customers', json={'name': 'Somebody', 'email': 'x@example.com'}).status_code == 403
    client.headers['X-CSRF-Token'] = csrf
    with sessions.begin() as db:
        db.execute(update(Membership).values(role='viewer'))
    assert client.get(base + '/customers').status_code == 200
    assert client.post(base + '/customers', json={'name': 'Somebody', 'email': 'x@example.com'}).status_code == 403
    assert client.post('/api/v1/auth/logout').status_code == 200
    assert client.get('/api/v1/auth/me').status_code == 401

@pytest.mark.parametrize('amount', [0, -1, 12.5, '100', 100_000_000_001])
def test_invalid_amounts(environment, amount):
    client, _ = environment
    base = account(client)
    assert client.post(base + '/products', json={'name': 'Invalid price', 'amount': amount}).status_code == 422

def test_failed_payment_does_not_post_ledger(environment):
    client, sessions = environment
    base = account(client)
    record, _ = payment(client, base)
    assert client.post(base + '/payments/' + record['id'] + '/simulate', json={'outcome': 'failed'}).status_code == 200
    assert client.get(base + '/ledger').json()['total'] == 0
    assert client.get(base + '/overview').json()['captured'] == 0
