"""Explicit synthetic workspace. Run after migrations. Never invoked on application startup."""
import os
from datetime import timedelta
from sqlalchemy import select, text
from .database import SessionLocal
from .models import User, Organization, Membership, Customer, Payment, Journal, now
from .security import hasher

def seed():
    password = os.environ.get('DEMO_PASSWORD')
    if not password or len(password) < 12:
        raise SystemExit('Set DEMO_PASSWORD to at least 12 characters')
    with SessionLocal.begin() as db:
        if db.scalar(select(User).where(User.email == 'demo@finledger.example.com')):
            return
        user = User(name='Alex Morgan', email='demo@finledger.example.com', password=hasher.hash(password))
        org = Organization(name='Acme Studio · Demo')
        db.add_all([user, org])
        db.flush()
        db.add(Membership(user_id=user.id, org_id=org.id, role='owner'))
        if db.bind.dialect.name == 'postgresql':
            db.execute(text("SELECT set_config('app.org_id', :org, true)"), {'org': org.id})
        for index, name in enumerate(['Olivia Rhye', 'Phoenix Baker', 'Lana Steiner', 'Demi Wilkinson', 'Drew Cano', 'Natali Craig']):
            customer = Customer(org_id=org.id, name=name, email=name.lower().replace(' ', '.') + '@example.com')
            db.add(customer)
            db.flush()
            for day in range(index, 30, 6):
                state = 'pending' if day == 1 else 'failed' if day == 3 else 'captured'
                amount = (12000 + ((day * 1739) % 42000)) * 100
                payment = Payment(org_id=org.id, customer_id=customer.id, amount=amount, description=['Brand strategy retainer', 'Website development', 'Design consultation'][day % 3], method=['upi', 'card', 'bank_transfer'][day % 3], state=state, evidence='sandbox', idempotency_key=f'demo-{day}', created_at=now() - timedelta(days=day))
                db.add(payment)
                db.flush()
                if state == 'captured':
                    db.add(Journal(org_id=org.id, source_id=payment.id, description=payment.description, currency='INR', amount=amount, debit_account='Gateway clearing', credit_account='Unallocated customer receipts', created_at=payment.created_at))
    print('Synthetic workspace ready. Sign in as demo@finledger.example.com with DEMO_PASSWORD.')

if __name__ == '__main__':
    seed()
