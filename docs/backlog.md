# Implementation backlog

All phases remain open until their acceptance criteria have been verified. This is the sequence for the complete specification.

| Phase | Scope | Dependencies | Current status |
| --- | --- | --- | --- |
| 0 | Requirements, personas, sitemap, journeys, design system, architecture, schema, contracts, state machines, threat model and ADRs | Product specification | Initial documents present; full detailed contracts and design showcase pending |
| 1 | Monorepo, migrations, containers, identity, tenancy, roles, onboarding, shell and dashboard | Phase 0 | Partial foundation implemented; email verification, MFA, recovery, team and granular roles pending |
| 2 | Customers, products, orders, mock provider, Razorpay/Cashfree sandbox, links, public checkout, signed webhooks, transactions, full ledger and outbox delivery | Tenant security and merchant test credentials | Customer/catalog creation and narrow authenticated sandbox payment slice implemented |
| 3 | Invoices, immutable item/tax snapshots, allocations, refunds, approvals, bank/settlement imports, matching, exceptions and reports | Payment events, chart of accounts and locking tests | Pending |
| 4 | Versioned form builder, templates, restricted expressions, dynamic pricing, submissions, QR, analytics and receipts | Orders and public checkout | Pending |
| 5 | Recurring invoices/mandates, disputes, expenses, approvals, developer keys, outgoing webhooks, notifications, platform admin and SaaS entitlements | Core finance workflows and provider capabilities | Pending |
| 6 | Security/accessibility reviews, PostgreSQL concurrency/RLS tests, failure recovery, performance, monitoring, infrastructure, backup/restore and complete demo data | All previous phases | Pending |

## Core capability inventory

Core work includes identity and organization membership; team and permission management; customer lifecycle; price-versioned catalog; payment requests and collection channels; provider verification; transaction browsing; invoices and allocation; immutable general ledger; settlement ingestion; bank statement ingestion; deterministic reconciliation; refund lifecycle; operational reports; audit history; secure document storage; notification delivery; accessible responsive user flows; deployment and recovery.

Each item requires its full database, service, API, frontend and security-test slice. Existing customer/product creation does not satisfy the broader lifecycle requirements for import, edit, archive, merge, tax configuration and historical snapshots. Existing payment simulation does not satisfy public checkout or provider integration.

## Extensions

Advanced scope includes the full form field library and conditional rules, multi-step flows, recurring billing, disputes, employee expenses, maker-checker approvals, custom roles, branches, developer API keys, signed outgoing events, scheduled reports, external storage scanning, platform support access, and FinLedger's own SaaS billing. These build on completed core modules.

## Immediate implementation order

1. Extend the frozen migrations, restricted database role and RLS tests with PostgreSQL CI and worker context isolation.
2. Complete account email verification, recovery, MFA, invitations, server-side granular permission checks and organization settings.
3. Introduce chart of accounts, journal headers/lines, closed periods, immutable reversal rules and property-based accounting tests.
4. Separate payment orders and attempts, implement a mock provider adapter and signed durable incoming events, and add the outbox dispatcher and workers.
5. Add price snapshots, payment links, public checkout and provider contract tests, then approved sandbox integrations.
6. Build invoice issue/allocation and refund reservation/approval/completion with concurrency tests.
7. Implement bank/settlement imports and reviewed reconciliation, then reporting and forms.

## External requirements

Provider integrations require merchant-owned test credentials and documented capabilities. Live collection requires approved merchant onboarding and deployment secrets. Email delivery requires a configured mail service. Production requires hosting, domains, TLS, private networking, backup/restore verification and monitored workers. Paid resources require explicit authorization. Legal and tax configuration needs business-specific validation before live use.
