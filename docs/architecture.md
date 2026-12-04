# Product and architecture plan

## Product requirements

FinLedger gives business owners, finance operators and accountants a common record of collections, receivables, settlements and reconciliation evidence. The primary success criterion is a traceable financial workflow from a customer obligation through verified payment and bank confirmation. Every completed feature needs backend authorization, persistence, validation, a connected interface, meaningful tests and documented limits.

Personas include a business owner monitoring collections, a finance manager approving financial actions, an accountant reviewing balances, an operator issuing payment requests, a developer integrating provider events, and an analyst reading reports. Viewers can read the current workspace. Owners, administrators and finance managers can write the implemented records. Other roles and granular custom permissions remain backlog items.

## Sitemap

Public routes will cover home, product, payments, reconciliation, invoicing, forms, industries, pricing, security, documentation, FAQ, contact, privacy, terms, login and registration. Authenticated navigation groups cover workspace overview/activity/tasks, collection payments/links/forms/QR/invoices/recurring, operations transactions/settlements/banks/reconciliation/ledger/expenses/refunds/disputes, business customers/catalog/reports/documents, and management team/roles/integrations/developer/audit/settings. A separate administration surface will require justified support access. Only implemented routes are currently visible.

## User journeys

1. Owner registers, creates a business, verifies email, configures tax/currency/timezone, chooses sandbox or an approved merchant connection, invites staff and begins work. The first two steps and sandbox selection are implemented.
2. Operator creates a customer and request, customer pays through hosted checkout, provider verification posts financial events, and finance reviews the ledger. Current support covers customer creation and authenticated sandbox simulation.
3. Accountant imports provider settlements and bank records, reviews deterministic candidates, approves allocations and inspects exceptions. This journey is implemented with the local test provider and stable links to immutable published versions.
4. Form editor designs and publishes an immutable version. A customer submits answers, the server computes the payable amount and the payment lifecycle proceeds. This journey is implemented with the local test provider and stable links to immutable published versions.

## Architecture

```mermaid
flowchart LR
    Browser[React workspace] --> API[FastAPI modular monolith]
    API --> DB[(PostgreSQL)]
    DB --> Outbox[Transactional outbox]
    Outbox -. planned dispatcher .-> Queue[RabbitMQ]
    Queue -. planned jobs .-> Worker[Celery workers]
    Worker -.-> Providers[Approved merchant providers]
    API -. planned signed files .-> S3[Object storage]
```

The existing code separates request schemas, routes, services, persistence and authentication. As each substantial domain is implemented, move it into a corresponding module while retaining explicit service transaction boundaries. A request owns one database transaction. Capturing a sandbox payment updates the state, journal, outbox and audit together. A unique event key prevents duplicate journal recognition. Outbox delivery remains pending.

## Current ERD

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : owns
    USERS ||--o{ MEMBERSHIPS : joins
    ORGANIZATIONS ||--o{ MEMBERSHIPS : contains
    ORGANIZATIONS ||--o{ CUSTOMERS : owns
    ORGANIZATIONS ||--o{ PRODUCTS : owns
    CUSTOMERS ||--o{ PAYMENTS : pays
    PAYMENTS ||--o| JOURNALS : captures
    ORGANIZATIONS ||--o{ OUTBOX_EVENTS : emits
    ORGANIZATIONS ||--o{ AUDIT_EVENTS : records
```

The payment/customer relationship has a composite organization-aware foreign key. Journals currently use two equal-amount account legs in one immutable row. This representation enforces a balanced two-leg posting structurally. A full chart of accounts, variable-length journal lines, closing periods, reversals and accounting dimensions require a forward migration before advanced accounting workflows.

Planned schema groups include identity verification/recovery/MFA/invitations/custom roles, business profiles/addresses/branches/price versions/taxes, orders/attempts/provider events/links/allocations, invoices/items/credit notes, versioned forms/submissions, accounts/periods/journal lines, bank accounts/import batches/transactions, settlements/items, reconciliation runs/candidates/allocations/reviews, refund attempts/approvals, disputes/evidence, expenses/vendors, documents/notifications/report jobs/API keys/entitlements.

## Financial states and posting rules

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Captured: authenticated sandbox simulation
    Pending --> Failed: authenticated sandbox simulation
    Captured --> Captured: idempotent replay
    Failed --> Failed: idempotent replay
```

Current amounts are positive integer paise with a maximum of 100 billion paise. INR is the only supported currency in this slice. Browser currency entry is parsed by splitting decimal digits. The backend rejects floats, numeric strings and out-of-range values. UTC timestamps describe recording time. The reporting period is currently a rolling UTC duration. Organization-local calendar boundaries remain planned.

Capture debits gateway clearing and credits unallocated customer receipts. This conservative accounting assumption prevents premature revenue recognition. Future invoice issue will debit receivables and credit configured revenue/tax accounts. Invoice capture will credit receivables. Settlement will debit bank and documented fee/tax accounts and credit clearing. Refund completion will post the configured reversal. Each stage needs independent evidence and state.

Provider workflows will distinguish orders, attempts, authorization, capture, refund, settlement and bank reconciliation. Signed webhook bodies must be stored before processing. Provider identifiers, currency and exact amounts must agree with the authoritative order. Unknown outcomes require lookup and recovery before retrying creation.

## Reconciliation design

Import batches will retain source hashes and row identifiers. Exact provider or bank reference, currency, amount and bounded date window produce candidates. Multiple plausible candidates enter review. Allocation rows reference both sides and carry amounts. Locks and transaction checks prevent over-allocation. Unmatching creates an audited reversal of the association. Financial corrections require compensating journals. Batched settlements must preserve fee, tax and refund details.

## Design system

Evergreen `#176B57`, slate text `#202B32`, neutral background `#F7F8FA`, white surfaces, subtle borders and 6–10px radii define the current interface. Inter and system fallbacks support tabular financial numerals. Components include shell, grouped navigation, account switcher, metric summary, chart with table alternative, searchable table, status label, Radix dialog, validation feedback, pagination and empty/loading states. Persistent light/dark/system choices use local storage only for appearance.

## API contract

FastAPI generates the authoritative OpenAPI contract at `/openapi.json` and interactive documentation at `/docs`. Versioned routes start at `/api/v1`. Authentication uses HTTP-only session cookies, with CSRF values returned from authenticated session lookup. Tenant routes are nested under `/organizations/{org_id}` and require verified membership. Writes additionally require an allowed role. Payment creation requires `Idempotency-Key`. Financial values use integer minor units. List endpoints use page and size, capped at 100. Errors use a JSON `detail` value. A generated TypeScript API client remains pending.

## Decision records

- ADR 001 adopts a modular monolith to keep transactional financial workflows within one database boundary.
- ADR 002 chooses PostgreSQL as the deployment datastore. SQLite is a local fallback for UI and application checks. PostgreSQL-specific protections require dedicated tests.
- ADR 003 uses immutable journals and audit records with database triggers. Corrections require future reversal operations.
- ADR 004 stores outbox events in the same commit as payments. Dispatch will use at-least-once delivery with idempotent consumers.
- ADR 005 keeps provider behavior behind planned adapters and requires a capability matrix for unsupported features.
- ADR 006 requires immutable published form versions and backend-authoritative price calculation when forms are introduced.
