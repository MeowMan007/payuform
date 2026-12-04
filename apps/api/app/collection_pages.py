"""Published payment pages and bearer-scoped payer sessions."""
import hashlib
import io
import json
import secrets
import re
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from types import SimpleNamespace
from typing import Literal
from urllib.parse import urlparse
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, Header, HTTPException, Response
from pydantic import Field, EmailStr, model_validator, TypeAdapter, ValidationError
from sqlalchemy import ForeignKey, ForeignKeyConstraint, JSON, UniqueConstraint, select, text, func
from sqlalchemy.orm import Mapped, mapped_column, Session
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

from .database import Base, database
from .models import TenantRecord, Organization, Membership, Customer, Payment
from .schemas import Input
from .security import membership
from .services import audit, create_payment, resolve_sandbox_payment
from .schemas import PaymentInput

router = APIRouter(prefix='/api/v1')

def normalize_phone(value):
    cleaned = re.sub(r'[\s().-]', '', value)
    if re.fullmatch(r'[6-9][0-9]{9}', cleaned):
        cleaned = '+91' + cleaned
    if not re.fullmatch(r'\+[1-9][0-9]{7,14}', cleaned):
        raise ValueError('Enter a 10-digit Indian mobile number or an international number with +country code')
    return cleaned

def validate_field_value(kind, value):
    if not value:
        return
    if kind == 'phone':
        normalize_phone(value)
    if kind == 'date':
        if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', value):
            raise ValueError('Use a date in YYYY-MM-DD format')
        date.fromisoformat(value)
    if kind == 'url':
        parsed = urlparse(value)
        if parsed.scheme not in ('http', 'https') or not parsed.netloc:
            raise ValueError('Enter a valid URL starting with http:// or https://')


class CollectionPage(TenantRecord, Base):
    __tablename__ = 'collection_pages'
    __table_args__ = (UniqueConstraint('org_id', 'id'), UniqueConstraint('org_id', 'operation_key'))
    title: Mapped[str]
    definition: Mapped[dict] = mapped_column(JSON)
    owner_id: Mapped[str] = mapped_column(ForeignKey('users.id'))
    operation_key: Mapped[str]
    root_id: Mapped[str | None] = mapped_column(index=True)

class PageAccess(Base):
    __tablename__ = 'page_access'
    token: Mapped[str] = mapped_column(primary_key=True)
    org_id: Mapped[str]
    page_id: Mapped[str] = mapped_column(unique=True)
    __table_args__ = (ForeignKeyConstraint(['org_id', 'page_id'], ['collection_pages.org_id', 'collection_pages.id']),)

class Submission(TenantRecord, Base):
    __tablename__ = 'page_submissions'
    __table_args__ = (ForeignKeyConstraint(['org_id', 'page_id'], ['collection_pages.org_id', 'collection_pages.id']), ForeignKeyConstraint(['org_id', 'payment_id'], ['payments.org_id', 'payments.id']), UniqueConstraint('org_id', 'operation_key'))
    page_id: Mapped[str]
    payment_id: Mapped[str]
    name: Mapped[str]
    email: Mapped[str]
    phone: Mapped[str] = mapped_column(default="", server_default="")
    answers: Mapped[dict] = mapped_column(JSON)
    selected_items: Mapped[list | None] = mapped_column(JSON, nullable=True)
    operation_key: Mapped[str]
    fingerprint: Mapped[str]
    receipt_token: Mapped[str] = mapped_column(unique=True)

class ReceiptAccess(Base):
    __tablename__ = 'receipt_access'
    token: Mapped[str] = mapped_column(primary_key=True)
    org_id: Mapped[str] = mapped_column(ForeignKey('organizations.id'))
    submission_id: Mapped[str] = mapped_column(ForeignKey('page_submissions.id'), unique=True)

class BillItem(Input):
    name: str = Field(min_length=1, max_length=160)
    quantity: int = Field(strict=True, ge=1, le=10000)
    unit_price: int = Field(strict=True, ge=1, le=100_000_000)
    optional: bool = False
    payer_adjustable_quantity: bool = False
    max_quantity: int = Field(default=10, strict=True, ge=1, le=1000)

    @model_validator(mode='after')
    def valid_quantity_bounds(self):
        if self.payer_adjustable_quantity and self.max_quantity < self.quantity:
            raise ValueError('Maximum quantity must be at least the default quantity')
        return self

class Question(Input):
    id: str = Field(pattern=r'^[a-zA-Z0-9_-]{1,64}$')
    label: str = Field(min_length=1, max_length=160)
    kind: Literal['text', 'textarea', 'email', 'number', 'select', 'consent', 'phone', 'date', 'radio', 'checkboxes', 'url', 'section']
    required: bool = True
    options: list[str] = Field(default_factory=list, max_length=30)
    default_value: str = Field(default='', max_length=2000)
    editable: bool = True
    identifier: bool = False
    help_text: str = Field(default="", max_length=2000)
    placeholder: str = Field(default="", max_length=160)

    @model_validator(mode='after')
    def valid_options(self):
        if self.kind == 'section':
            if self.required or self.identifier or self.default_value or not self.editable:
                raise ValueError('Content sections do not collect answers')
            return self
        validate_field_value(self.kind, self.default_value)
        if self.identifier and not self.required:
            raise ValueError('Identifying fields must be required')
        if not self.editable and self.required and not self.default_value:
            raise ValueError('A fixed required field needs a value')
        if self.default_value and self.kind in ('select', 'radio') and self.default_value not in self.options:
            raise ValueError('Default selection must match an option')
        if self.default_value and self.kind == 'checkboxes':
            selected = [part.strip() for part in self.default_value.split('\n') if part.strip()]
            if any(part not in self.options for part in selected):
                raise ValueError('Default selections must match available options')
        if self.kind == 'consent' and (self.default_value or not self.editable):
            raise ValueError('Consent must be answered by the payer')
        if self.default_value and self.kind == 'email':
            TypeAdapter(EmailStr).validate_python(self.default_value)
        if self.default_value and self.kind == 'number':
            try:
                finite = Decimal(self.default_value).is_finite()
            except Exception:
                finite = False
            if not finite:
                raise ValueError('The default number must be finite')
        if self.kind in ('select', 'radio', 'checkboxes') and (not self.options or any(not option.strip() or len(option) > 160 for option in self.options) or len(set(self.options)) != len(self.options)):
            raise ValueError('Choice questions need unique, nonempty options')
        return self

class PageInput(Input):
    title: str = Field(min_length=2, max_length=120)
    description: str = Field(default='', max_length=2000)
    business_name: str = Field(min_length=2, max_length=120)
    support_email: EmailStr
    items: list[BillItem] = Field(min_length=1, max_length=30)
    questions: list[Question] = Field(default_factory=list, max_length=30)
    tax_basis_points: int = Field(default=0, strict=True, ge=0, le=10000)
    discount: int = Field(default=0, strict=True, ge=0)
    note: str = Field(default='', max_length=1000)
    audience: Literal['public', 'customer'] = 'public'
    collect_phone: bool = False
    tracking_field: Literal['email', 'phone'] = 'email'
    require_email: bool = True
    recipient_name: str = Field(default='', max_length=120)
    recipient_email: EmailStr | None = None
    accent_color: str = Field(default='#176b57', pattern=r'^#[0-9a-fA-F]{6}$')
    cta_label: str = Field(default='Continue to payment', min_length=2, max_length=60)
    success_heading: str = Field(default='Test payment complete', min_length=2, max_length=120)
    success_message: str = Field(default='Your response and payment record have been saved.', max_length=500)
    show_powered_by: bool = True

    @model_validator(mode='after')
    def valid_total(self):
        if self.tracking_field == 'phone' and not self.collect_phone:
            raise ValueError('Enable phone collection to track payments by phone')
        if not self.require_email and (not self.collect_phone or self.tracking_field != 'phone'):
            raise ValueError('Enable phone collection as the primary tracking field before making email optional')
        if not self.require_email and self.audience == 'customer':
            raise ValueError('Customer-specific requests require a recipient email')
        if self.audience == 'customer' and (len(self.recipient_name) < 2 or not self.recipient_email):
            raise ValueError('Enter the recipient name and email for a customer-specific request')
        if self.audience == 'public':
            self.recipient_name = ''
            self.recipient_email = None
        ids = [question.id for question in self.questions]
        if len(ids) != len(set(ids)):
            raise ValueError('Question IDs must be unique')
        if all(item.optional for item in self.items):
            raise ValueError('Include at least one required bill item')
        total = totals(self.model_dump())['total']
        if not 0 < total <= 100_000_000_000:
            raise ValueError('Total must be positive and within the supported limit')
        return self

class Answers(Input):
    page_version: str
    phone: str = Field(default="", max_length=40)
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr | Literal[''] = ''
    answers: dict[str, str] = Field(default_factory=dict, max_length=30)
    item_quantities: dict[str, int] | None = Field(default=None, max_length=30)

def resolve_bill(definition, item_quantities=None):
    resolved_items = []
    for index, item in enumerate(definition['items']):
        optional = bool(item.get('optional', False))
        adjustable = bool(item.get('payer_adjustable_quantity', False))
        max_qty = int(item.get('max_quantity', max(10, item['quantity'])))
        if item_quantities is None:
            qty = item['quantity']
        else:
            raw_qty = item_quantities.get(str(index), 0 if optional else item['quantity'])
            if isinstance(raw_qty, bool) or not isinstance(raw_qty, int):
                raise HTTPException(422, 'Item quantity must be a whole number')
            if optional and not adjustable:
                if raw_qty not in (0, item['quantity']):
                    raise HTTPException(422, 'Optional item selection is invalid')
            elif adjustable:
                minimum = 0 if optional else 1
                if not minimum <= raw_qty <= max_qty:
                    raise HTTPException(422, f"Quantity for {item['name']} must be between {minimum} and {max_qty}")
            elif raw_qty != item['quantity']:
                raise HTTPException(422, f"Quantity for {item['name']} is fixed by the merchant")
            qty = raw_qty
        if qty > 0:
            resolved_items.append({'name': item['name'], 'quantity': qty, 'unit_price': item['unit_price']})
    if not resolved_items:
        raise HTTPException(422, 'Select at least one bill item to continue')
    subtotal = sum(entry['unit_price'] * entry['quantity'] for entry in resolved_items)
    if definition['discount'] >= subtotal:
        raise HTTPException(422, 'Discount cannot exceed or equal the selected bill subtotal')
    taxable = subtotal - definition['discount']
    tax = int((Decimal(taxable) * Decimal(definition['tax_basis_points']) / 10000).quantize(Decimal('1'), rounding=ROUND_HALF_UP))
    total = taxable + tax
    if not 0 < total <= 100_000_000_000:
        raise HTTPException(422, 'Total must be positive and within the supported limit')
    return {'subtotal': subtotal, 'discount': definition['discount'], 'tax': tax, 'total': total, 'items': resolved_items}

def totals(definition):
    subtotal = sum(item['unit_price'] * item['quantity'] for item in definition['items'])
    taxable = subtotal - definition['discount']
    tax = int((Decimal(taxable) * Decimal(definition['tax_basis_points']) / 10000).quantize(Decimal('1'), rounding=ROUND_HALF_UP))
    return {'subtotal': subtotal, 'discount': definition['discount'], 'tax': tax, 'total': taxable + tax}

def tenant(db, org):
    if db.bind.dialect.name == 'postgresql':
        db.execute(text("SELECT set_config('app.org_id', :org, true)"), {'org': org})

def public_page(db, token):
    access = db.get(PageAccess, token)
    if not access:
        raise HTTPException(404, 'Payment page not found')
    tenant(db, access.org_id)
    return db.get(CollectionPage, access.page_id)

def public_submission(db, token):
    access = db.get(ReceiptAccess, token)
    if not access:
        raise HTTPException(404, 'Payment session not found')
    tenant(db, access.org_id)
    submission = db.get(Submission, access.submission_id)
    return submission, db.get(Payment, submission.payment_id), db.get(CollectionPage, submission.page_id)

@router.post('/organizations/{org_id}/payment-pages', status_code=201)
def publish(org_id: str, data: PageInput, idempotency_key: str = Header(min_length=16, max_length=120), member=Depends(membership), db: Session = Depends(database, scope="function")):
    definition = data.model_dump(mode='json')
    page = db.scalar(select(CollectionPage).where(CollectionPage.org_id == org_id, CollectionPage.operation_key == idempotency_key))
    if page:
        if page.definition != definition:
            raise HTTPException(409, 'This publish key belongs to a different page')
        access = db.scalar(select(PageAccess).where(PageAccess.page_id == page.id))
        return {'id': page.id, 'token': access.token}
    page = CollectionPage(org_id=org_id, title=data.title, definition=definition, owner_id=member.user_id, operation_key=idempotency_key)
    db.add(page)
    db.flush()
    token = secrets.token_urlsafe(24)
    db.add(PageAccess(token=token, org_id=org_id, page_id=page.id))
    audit(db, member, 'payment_page.published', page.id)
    return {'id': page.id, 'token': token}

@router.get('/organizations/{org_id}/payment-pages/{page_id}')
def edit_definition(org_id: str, page_id: str, member=Depends(membership), db: Session = Depends(database, scope="function")):
    page = db.scalar(select(CollectionPage).where(CollectionPage.id == page_id, CollectionPage.org_id == org_id))
    if not page:
        raise HTTPException(404, 'Payment page not found')
    return PageInput.model_validate(page.definition).model_dump(mode='json')

@router.post('/organizations/{org_id}/payment-pages/{page_id}/versions')
def republish(org_id: str, page_id: str, data: PageInput, idempotency_key: str = Header(min_length=16, max_length=120), member=Depends(membership), db: Session = Depends(database, scope="function")):
    previous = db.scalar(select(CollectionPage).where(CollectionPage.id == page_id, CollectionPage.org_id == org_id))
    if not previous:
        raise HTTPException(404, 'Payment page not found')
    access = db.scalar(select(PageAccess).where(PageAccess.org_id == org_id, PageAccess.page_id == page_id).with_for_update())
    existing = db.scalar(select(CollectionPage).where(CollectionPage.org_id == org_id, CollectionPage.operation_key == idempotency_key))
    if existing and (existing.root_id or existing.id) == (previous.root_id or previous.id) and existing.definition == data.model_dump(mode='json'):
        current = db.scalar(select(PageAccess).where(PageAccess.org_id == org_id, PageAccess.page_id == existing.id))
        if current:
            return {'id': existing.id, 'token': current.token}
    if not access or existing:
        raise HTTPException(409, 'This page has changed. Open its latest version before editing.')
    if data.audience != previous.definition.get('audience', 'public'):
        raise HTTPException(422, 'Create a new page to change its audience')
    if data.audience == 'customer' and (data.recipient_email != previous.definition.get('recipient_email') or data.recipient_name != previous.definition.get('recipient_name')):
        raise HTTPException(422, 'Create a new request for a different recipient')
    version = CollectionPage(org_id=org_id, title=data.title, definition=data.model_dump(mode='json'), owner_id=member.user_id, operation_key=idempotency_key, root_id=previous.root_id or previous.id)
    db.add(version)
    db.flush()
    access.page_id = version.id
    audit(db, member, 'payment_page.updated', version.id)
    return {'id': version.id, 'token': access.token}

@router.get('/organizations/{org_id}/payment-pages')
def list_pages(org_id: str, member=Depends(membership), db: Session = Depends(database, scope="function")):
    pages = db.execute(select(CollectionPage, PageAccess.token).join(PageAccess, PageAccess.page_id == CollectionPage.id).where(CollectionPage.org_id == org_id).order_by(CollectionPage.created_at.desc()).limit(100)).all()
    family = func.coalesce(CollectionPage.root_id, CollectionPage.id)
    stats = db.execute(select(family, Payment.state, func.count(), func.sum(Payment.amount)).select_from(Submission).join(CollectionPage, CollectionPage.id == Submission.page_id).join(Payment, Payment.id == Submission.payment_id).where(Submission.org_id == org_id).group_by(family, Payment.state)).all()
    summaries = {}
    for page_id, state, count, amount in stats:
        summary = summaries.setdefault(page_id, {'responses': 0, 'paid': 0, 'collected': 0})
        summary['responses'] += count
        if state == 'captured':
            summary['paid'] += count
            summary['collected'] += amount
    return {'items': [{'id': page.id, 'title': page.title, 'token': token, 'audience': page.definition.get('audience', 'public'), 'created_at': page.created_at, 'total': totals(page.definition)['total'], **summaries.get(page.root_id or page.id, {'responses': 0, 'paid': 0, 'collected': 0})} for page, token in pages]}

def format_answer(question, raw_value):
    if question.get('kind') == 'checkboxes' and raw_value:
        return ', '.join(part for part in raw_value.split('\n') if part)
    return raw_value

@router.get('/organizations/{org_id}/payment-pages/{page_id}/responses')
def responses(org_id: str, page_id: str, member=Depends(membership), db: Session = Depends(database, scope="function")):
    page = db.scalar(select(CollectionPage).where(CollectionPage.id == page_id, CollectionPage.org_id == org_id))
    if not page:
        raise HTTPException(404, 'Payment page not found')
    rows = db.execute(select(Submission, Payment.state, Payment.amount, CollectionPage.definition).join(Payment, Payment.id == Submission.payment_id).join(CollectionPage, CollectionPage.id == Submission.page_id).where(Submission.org_id == org_id, func.coalesce(CollectionPage.root_id, CollectionPage.id) == (page.root_id or page.id)).order_by(Submission.created_at.desc()).limit(100)).all()
    return {'items': [{'id': row.id, 'payment_id': row.payment_id, 'name': row.name, 'email': row.email, 'phone': row.phone, 'tracking_key': row.phone if definition.get('tracking_field') == 'phone' else (row.email or row.phone), 'answers': {q['label']: format_answer(q, row.answers.get(q['id'], '')) for q in definition['questions'] if q['kind'] != 'section'}, 'identifiers': {q['label']: format_answer(q, row.answers.get(q['id'], '')) for q in definition['questions'] if q.get('identifier')}, 'selected_items': row.selected_items or definition['items'], 'state': state, 'amount': amount, 'created_at': row.created_at} for row, state, amount, definition in rows]}

@router.get('/organizations/{org_id}/payment-pages/{page_id}/phone-summary')
def phone_summary(org_id: str, page_id: str, member=Depends(membership), db: Session = Depends(database, scope="function")):
    page = db.scalar(select(CollectionPage).where(CollectionPage.id == page_id, CollectionPage.org_id == org_id))
    if not page:
        raise HTTPException(404, 'Payment page not found')
    rows = db.execute(select(Submission, Payment.state, Payment.amount, CollectionPage.definition).join(Payment, Payment.id == Submission.payment_id).join(CollectionPage, CollectionPage.id == Submission.page_id).where(Submission.org_id == org_id, func.coalesce(CollectionPage.root_id, CollectionPage.id) == (page.root_id or page.id)).order_by(Submission.created_at.desc()).limit(500)).all()
    grouped = {}
    for row, state, amount, definition in rows:
        key = row.phone or row.email
        entry = grouped.get(key)
        if not entry:
            entry = {
                'tracking_key': key,
                'phone': row.phone,
                'latest_name': row.name,
                'latest_email': row.email,
                'responses': 0,
                'paid': 0,
                'pending': 0,
                'failed': 0,
                'collected': 0,
                'latest_state': state,
                'latest_payment_id': row.payment_id,
                'latest_at': row.created_at,
            }
            grouped[key] = entry
        entry['responses'] += 1
        if state == 'captured':
            entry['paid'] += 1
            entry['collected'] += amount
        elif state == 'pending':
            entry['pending'] += 1
        elif state == 'failed':
            entry['failed'] += 1
    return {'items': list(grouped.values())}

@router.get('/organizations/{org_id}/collection-phone-history')
def phone_history(org_id: str, phone: str, member=Depends(membership), db: Session = Depends(database, scope="function")):
    try:
        normalized = normalize_phone(phone)
    except ValueError as error:
        raise HTTPException(422, str(error))
    query = select(Submission, Payment.state, Payment.amount, CollectionPage.title).join(Payment, Payment.id == Submission.payment_id).join(CollectionPage, CollectionPage.id == Submission.page_id).where(Submission.org_id == org_id, Submission.phone == normalized)
    rows = db.execute(query.order_by(Submission.created_at.desc()).limit(100)).all()
    stats = db.execute(select(Payment.state, func.count(), func.sum(Payment.amount)).select_from(Submission).join(Payment, Payment.id == Submission.payment_id).where(Submission.org_id == org_id, Submission.phone == normalized).group_by(Payment.state)).all()
    return {'phone': normalized, 'responses': sum(count for _, count, _ in stats), 'paid': sum(count for state, count, _ in stats if state == 'captured'), 'collected': sum(amount for state, _, amount in stats if state == 'captured'), 'items': [{'id': row.id, 'reference': row.payment_id, 'name': row.name, 'email': row.email, 'title': title, 'state': state, 'amount': amount, 'created_at': row.created_at} for row, state, amount, title in rows]}

@router.get('/public/pages/{token}')
def view_page(token: str, db: Session = Depends(database, scope="function")):
    page = public_page(db, token)
    return {**page.definition, **totals(page.definition), 'mode': 'test', 'page_version': page.id}

@router.post('/public/pages/{token}/submit', status_code=201)
def submit(token: str, data: Answers, idempotency_key: str = Header(min_length=16, max_length=120), db: Session = Depends(database, scope="function")):
    page = public_page(db, token)
    if data.page_version != page.id:
        raise HTTPException(409, 'This form has been updated. Refresh the page and review the latest bill before continuing.')
    require_email = page.definition.get('require_email', True)
    email_value = data.email.lower() if data.email else ''
    if page.definition.get('audience') == 'customer':
        if email_value != page.definition['recipient_email'].lower() or data.name != page.definition['recipient_name']:
            raise HTTPException(422, 'This request is addressed to a particular recipient')
    elif require_email and not email_value:
        raise HTTPException(422, 'Please enter your email address')
    if page.definition.get('collect_phone'):
        try:
            data.phone = normalize_phone(data.phone)
        except ValueError as error:
            raise HTTPException(422, str(error))
    elif data.phone:
        raise HTTPException(422, 'This form does not collect a phone number')
    bill = resolve_bill(page.definition, data.item_quantities)
    fingerprint = hashlib.sha256(json.dumps(data.model_dump(mode='json'), sort_keys=True).encode()).hexdigest()
    operation = page.id + ':' + idempotency_key
    if page.definition.get('audience') == 'customer':
        operation = 'recipient:' + (page.root_id or page.id)
    existing = db.scalar(select(Submission).where(Submission.org_id == page.org_id, Submission.operation_key == operation))
    if existing:
        if existing.fingerprint != fingerprint:
            raise HTTPException(409, 'This submission key already belongs to different answers')
        return {'token': existing.receipt_token}
    questions = {question['id']: question for question in page.definition['questions'] if question['kind'] != 'section'}
    if set(data.answers) - set(questions):
        raise HTTPException(422, 'Unknown question')
    for key, question in questions.items():
        answer = data.answers.get(key, '').strip()
        if not question.get('editable', True) and answer != question.get('default_value', ''):
            raise HTTPException(422, 'The fixed value for ' + question['label'] + ' cannot be changed')
        if len(answer) > 2000 or (question['required'] and not answer):
            raise HTTPException(422, 'Please complete ' + question['label'])
        try:
            validate_field_value(question['kind'], answer)
        except ValueError as error:
            raise HTTPException(422, question['label'] + ': ' + str(error))
        if answer and question['kind'] in ('select', 'radio') and answer not in question['options']:
            raise HTTPException(422, 'Invalid selection for ' + question['label'])
        if answer and question['kind'] == 'checkboxes':
            selected = [part.strip() for part in answer.split('\n') if part.strip()]
            if not selected or any(part not in question['options'] for part in selected):
                raise HTTPException(422, 'Invalid selection for ' + question['label'])
        if answer and question['kind'] == 'consent' and answer != 'yes':
            raise HTTPException(422, 'Consent must be explicitly accepted')
        if answer and question['kind'] == 'number':
            try:
                valid = Decimal(answer).is_finite()
            except Exception:
                valid = False
            if not valid:
                raise HTTPException(422, 'Invalid number')
        if answer and question['kind'] == 'email':
            try:
                TypeAdapter(EmailStr).validate_python(answer)
            except ValidationError:
                raise HTTPException(422, 'Invalid email answer')
    customer = None
    if page.definition.get('tracking_field') == 'phone' and data.phone:
        customer = db.scalar(select(Customer).where(Customer.org_id == page.org_id, Customer.phone == data.phone))
    if not customer and email_value:
        customer = db.scalar(select(Customer).where(Customer.org_id == page.org_id, Customer.email == email_value))
        if customer and data.phone and not customer.phone:
            customer.phone = data.phone
    if not customer:
        fallback_email = email_value or f"phone-{re.sub(r'[^0-9]', '', data.phone)}@phone.finledger.local"
        customer = Customer(org_id=page.org_id, name=data.name, email=fallback_email, phone=data.phone)
        db.add(customer)
        db.flush()
    actor = SimpleNamespace(org_id=page.org_id, user_id=None)
    payment = create_payment(db, actor, PaymentInput(customer_id=customer.id, amount=bill['total'], description=page.title, method='upi'), operation)
    receipt_token = secrets.token_urlsafe(32)
    submission = Submission(org_id=page.org_id, page_id=page.id, payment_id=payment.id, name=data.name, email=email_value, phone=data.phone, answers=data.answers, selected_items=bill['items'], operation_key=operation, fingerprint=fingerprint, receipt_token=receipt_token)
    db.add(submission)
    db.flush()
    db.add(ReceiptAccess(token=receipt_token, org_id=page.org_id, submission_id=submission.id))
    return {'token': receipt_token}

@router.get('/public/sessions/{token}')
def session_status(token: str, db: Session = Depends(database, scope="function")):
    submission, payment, page = public_submission(db, token)
    effective_definition = {**page.definition, 'items': submission.selected_items or page.definition['items']}
    return {'state': payment.state, 'amount': payment.amount, 'title': page.title, 'business_name': page.definition['business_name'], 'name': submission.name, 'reference': payment.id, 'mode': 'test', 'definition': {**effective_definition, **totals(effective_definition), 'mode': 'test'}}

@router.post('/public/sessions/{token}/test-payment')
def test_payment(token: str, db: Session = Depends(database, scope="function")):
    submission, payment, page = public_submission(db, token)
    org = db.get(Organization, page.org_id)
    if org.mode != 'sandbox':
        raise HTTPException(409, 'Test checkout is unavailable in this workspace')
    actor = SimpleNamespace(org_id=page.org_id, user_id=None)
    resolve_sandbox_payment(db, actor, payment.id, 'captured')
    return {'state': 'captured'}

@router.get('/public/sessions/{token}/receipt.pdf')
def receipt(token: str, db: Session = Depends(database, scope="function")):
    submission, payment, page = public_submission(db, token)
    if payment.state != 'captured':
        raise HTTPException(409, 'Receipt is available after payment completion')
    output = io.BytesIO()
    styles = getSampleStyleSheet()
    contact_parts = [escape(submission.name)]
    if submission.email:
        contact_parts.append(escape(submission.email))
    if submission.phone:
        contact_parts.append(escape(submission.phone))
    items = submission.selected_items or page.definition['items']
    effective_definition = {**page.definition, 'items': items}
    accent = page.definition.get('accent_color', '#176B57')
    content = [Paragraph('PAYMENT RECEIPT', styles['Title']), Spacer(1, 12), Paragraph('TEST PAYMENT - no funds transferred', styles['Heading3']), Paragraph(escape(page.definition['business_name']), styles['Heading2']), Paragraph(escape(page.title), styles['Normal']), Spacer(1, 20), Paragraph('Receipt reference ' + payment.id, styles['Normal']), Paragraph('Customer ' + ' / '.join(contact_parts), styles['Normal']), Spacer(1, 20)]
    rows = [['Description', 'Qty', 'Unit price (INR)', 'Amount (INR)']]
    for item in items:
        rows.append([Paragraph(escape(item['name']), styles['Normal']), str(item['quantity']), f"{Decimal(item['unit_price']) / 100:,.2f}", f"{Decimal(item['unit_price'] * item['quantity']) / 100:,.2f}"])
    summary = totals(effective_definition)
    for label, key in [('Subtotal', 'subtotal'), ('Discount', 'discount'), ('Tax', 'tax'), ('Total paid', 'total')]:
        rows.append([label, '', '', f"{Decimal(summary[key]) / 100:,.2f}"])
    table = Table(rows, colWidths=[220, 40, 100, 100], repeatRows=1)
    table.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, 0), colors.HexColor(accent)), ('TEXTCOLOR', (0, 0), (-1, 0), colors.white), ('ALIGN', (1, 0), (-1, -1), 'RIGHT'), ('VALIGN', (0, 0), (-1, -1), 'TOP'), ('BOTTOMPADDING', (0, 0), (-1, -1), 12), ('TOPPADDING', (0, 0), (-1, -1), 10), ('LINEBELOW', (0, 0), (-1, -1), .4, colors.HexColor('#e2e7eb'))]))
    content.extend([table, Spacer(1, 24), Paragraph('Support ' + escape(page.definition['support_email']), styles['Normal'])])
    SimpleDocTemplate(output, leftMargin=42, rightMargin=42, topMargin=44, bottomMargin=44).build(content)
    return Response(output.getvalue(), media_type='application/pdf', headers={'Content-Disposition': 'attachment; filename="payment-receipt.pdf"'})
