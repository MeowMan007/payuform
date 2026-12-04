from datetime import datetime, timezone
from uuid import uuid4
from sqlalchemy import String, Integer, BigInteger, DateTime, ForeignKey, UniqueConstraint, CheckConstraint, JSON, ForeignKeyConstraint
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.orm import DeclarativeBase

class Base(DeclarativeBase):
    pass

def identity():
    return str(uuid4())

def now():
    return datetime.now(timezone.utc)

class User(Base):
    __tablename__ = 'users'
    id: Mapped[str] = mapped_column(primary_key=True, default=identity)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    password: Mapped[str] = mapped_column(String(256))

class Session(Base):
    __tablename__ = 'sessions'
    token: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey('users.id'))
    csrf: Mapped[str]
    expires: Mapped[datetime] = mapped_column(DateTime(timezone=True))

class Organization(Base):
    __tablename__ = 'organizations'
    id: Mapped[str] = mapped_column(primary_key=True, default=identity)
    name: Mapped[str] = mapped_column(String(120))
    currency: Mapped[str] = mapped_column(default='INR')
    timezone: Mapped[str] = mapped_column(default='Asia/Kolkata')
    mode: Mapped[str] = mapped_column(default='sandbox')

class Membership(Base):
    __tablename__ = 'memberships'
    user_id: Mapped[str] = mapped_column(ForeignKey('users.id'), primary_key=True)
    org_id: Mapped[str] = mapped_column(ForeignKey('organizations.id'), primary_key=True)
    role: Mapped[str] = mapped_column(default='owner')

class TenantRecord:
    id: Mapped[str] = mapped_column(primary_key=True, default=identity)
    org_id: Mapped[str] = mapped_column(ForeignKey('organizations.id'), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Customer(TenantRecord, Base):
    __tablename__ = 'customers'
    __table_args__ = (UniqueConstraint('org_id', 'id'), UniqueConstraint('org_id', 'email'))
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254))
    phone: Mapped[str] = mapped_column(default='')

class Product(TenantRecord, Base):
    __tablename__ = 'products'
    __table_args__ = (CheckConstraint('amount > 0'), UniqueConstraint('org_id', 'id'))
    name: Mapped[str] = mapped_column(String(120))
    amount: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(default='INR')

class Payment(TenantRecord, Base):
    __tablename__ = 'payments'
    __table_args__ = (UniqueConstraint('org_id', 'idempotency_key'), UniqueConstraint('org_id', 'id'), CheckConstraint('amount > 0'), ForeignKeyConstraint(['org_id', 'customer_id'], ['customers.org_id', 'customers.id']))
    customer_id: Mapped[str]
    amount: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(default='INR')
    description: Mapped[str] = mapped_column(String(500))
    method: Mapped[str]
    state: Mapped[str] = mapped_column(default='pending')
    evidence: Mapped[str] = mapped_column(default='sandbox')
    idempotency_key: Mapped[str]

class Journal(TenantRecord, Base):
    __tablename__ = 'journals'
    __table_args__ = (UniqueConstraint('org_id', 'source_id'), UniqueConstraint('org_id', 'id'), CheckConstraint('amount > 0'), CheckConstraint('debit_account <> credit_account'))
    source_id: Mapped[str]
    description: Mapped[str]
    currency: Mapped[str]
    amount: Mapped[int] = mapped_column(BigInteger)
    debit_account: Mapped[str]
    credit_account: Mapped[str]

class Audit(TenantRecord, Base):
    __tablename__ = 'audit_events'
    actor_id: Mapped[str] = mapped_column(ForeignKey('users.id'))
    action: Mapped[str]
    resource_id: Mapped[str]

class Outbox(TenantRecord, Base):
    __tablename__ = 'outbox_events'
    __table_args__ = (UniqueConstraint('org_id', 'event_key'),)
    event_key: Mapped[str]
    kind: Mapped[str]
    payload: Mapped[dict] = mapped_column(JSON)
