from fastapi import HTTPException
from sqlalchemy import select, update
from .models import Audit, Customer, Journal, Outbox, Payment

def audit(db, member, action, resource_id):
    db.add(Audit(org_id=member.org_id, actor_id=member.user_id, action=action, resource_id=resource_id))

def create_payment(db, member, data, key):
    existing = db.scalar(select(Payment).where(Payment.org_id == member.org_id, Payment.idempotency_key == key))
    if existing:
        if any(getattr(existing, field) != value for field, value in data.model_dump().items()):
            raise HTTPException(409, 'Idempotency key already used with different details')
        return existing
    customer = db.scalar(select(Customer).where(Customer.id == data.customer_id, Customer.org_id == member.org_id))
    if not customer:
        raise HTTPException(404, 'Customer not found in this workspace')
    payment = Payment(org_id=member.org_id, idempotency_key=key, **data.model_dump())
    db.add(payment)
    db.flush()
    audit(db, member, 'payment.created', payment.id)
    return payment

def resolve_sandbox_payment(db, member, payment_id, outcome):
    payment = db.scalar(select(Payment).where(Payment.id == payment_id, Payment.org_id == member.org_id).with_for_update())
    if not payment:
        raise HTTPException(404, 'Payment not found')
    if payment.evidence != 'sandbox':
        raise HTTPException(409, 'Only sandbox records can be simulated')
    if payment.state == outcome:
        return payment
    if payment.state != 'pending':
        raise HTTPException(409, 'Payment already resolved')
    changed = db.execute(update(Payment).where(Payment.id == payment.id, Payment.state == 'pending').values(state=outcome))
    if changed.rowcount != 1:
        raise HTTPException(409, 'Payment was resolved concurrently')
    if outcome == 'captured':
        # Unallocated collections are liabilities until their accounting purpose is known.
        db.add(Journal(org_id=member.org_id, source_id=payment.id, description=payment.description, currency=payment.currency, amount=payment.amount, debit_account='Gateway clearing', credit_account='Unallocated customer receipts'))
    db.add(Outbox(org_id=member.org_id, event_key=f'{payment.id}.{outcome}', kind=f'payment.{outcome}', payload={'payment_id': payment.id}))
    audit(db, member, f'payment.{outcome}', payment.id)
    db.flush()
    db.refresh(payment)
    return payment
