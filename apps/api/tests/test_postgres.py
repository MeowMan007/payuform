"""Run inside the Compose API container with its restricted database role."""
import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from app.main import app, attempts
from app.database import engine

pytestmark = pytest.mark.skipif(not os.getenv('DATABASE_URL', '').startswith('postgresql'), reason='Requires migrated PostgreSQL and restricted application role')

def test_postgres_rls_replay_and_immutability():
    attempts.clear()
    with TestClient(app) as client:
        result = client.post('/api/v1/auth/register', json={'name': 'Postgres Tester', 'email': f'{uuid4()}@example.com', 'password': 'Postgres-test-password', 'organization': 'Postgres Test'})
        assert result.status_code == 201, result.text
        org = result.json()['organization_id']
        client.headers['X-CSRF-Token'] = result.json()['csrf']
        base = f'/api/v1/organizations/{org}'
        customer = client.post(base + '/customers', json={'name': 'Database Customer', 'email': 'db@example.com'})
        assert customer.status_code == 201, customer.text
        payment = client.post(base + '/payments', json={'customer_id': customer.json()['id'], 'amount': 10001, 'description': 'Concurrent capture', 'method': 'upi'}, headers={'Idempotency-Key': str(uuid4())})
        assert payment.status_code == 201, payment.text
        payment_id = payment.json()['id']
        def capture(_):
            return client.post(base + f'/payments/{payment_id}/simulate', json={'outcome': 'captured'}).status_code
        with ThreadPoolExecutor(max_workers=4) as pool:
            assert list(pool.map(capture, range(4))) == [200] * 4
        assert client.get(base + '/ledger').json()['total'] == 1
        with engine.begin() as connection:
            assert connection.execute(text('SELECT count(*) FROM payments')).scalar() == 0
            connection.execute(text("SELECT set_config('app.org_id', :org, true)"), {'org': str(uuid4())})
            assert connection.execute(text('SELECT count(*) FROM payments')).scalar() == 0
            connection.execute(text("SELECT set_config('app.org_id', :org, true)"), {'org': org})
            assert connection.execute(text('SELECT count(*) FROM payments')).scalar() == 1
            role = connection.execute(text('SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user')).one()
            assert tuple(role) == (False, False)
        with engine.begin() as connection:
            assert connection.execute(text('SELECT count(*) FROM payments')).scalar() == 0
        with pytest.raises(Exception, match='permission denied|immutable'):
            with engine.begin() as connection:
                connection.execute(text("SELECT set_config('app.org_id', :org, true)"), {'org': org})
                connection.execute(text('UPDATE journals SET amount = 1'))
