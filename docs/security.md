# Security and operations

## Trust boundaries

Browser input is untrusted. Authentication uses Argon2id password hashes and random session tokens stored as SHA-256 digests. Cookies are HTTP-only and SameSite Lax. Authenticated writes require a session-bound CSRF header. Tenant membership and allowed write roles are checked before workspace queries. Composite customer foreign keys prevent cross-workspace payment references. Sensitive financial changes and event insertion share the transaction.

The local authentication limiter is process-local and must be replaced with a distributed, bounded limiter before multi-instance operation. Login/register Origin verification, email enumeration resistance at registration, recovery, MFA, invitation management and full session inventory remain pending. Public exposure is inappropriate until these items and the deployment review are complete.

Threats include stolen sessions, CSRF, forged provider events, parameter tampering, cross-tenant references, duplicate capture, concurrency races, malicious imports, unsafe outgoing webhook URLs and unauthorized financial approvals. Current tests cover a subset of these boundaries. Replay-resistant signed webhooks, file scanning, SSRF controls and approval separation require their planned modules.

## Operational limits

Only sandbox activity is available. The two-leg journal enforces equal debit and credit structurally. Migration-installed triggers reject journal and audit changes. API amount limits and state guards reduce accidental invalid transitions. Outbox rows persist but are not dispatched. CSV export is limited to 10,000 rows. All APIs use INR and UTC recording timestamps. There are no benchmark results, live bank balances or certified financial statements.

SQLite supports local development. Compose provisions a separate non-owner application role without BYPASSRLS. Tenant policies use transaction-local context established after membership checks. Migration 0001 imports a frozen schema snapshot. PostgreSQL integration tests exercise concurrent capture, row filtering, context reset and immutable journal permissions. Wider refund and allocation locking tests remain pending.

## Deployment and recovery plan

Configure TLS at the ingress and set COOKIE_SECURE=true. Keep database and broker ports private. Load secrets through the chosen secret manager. Run reviewed migrations as a distinct administrative deployment job. Run the API and workers under restricted roles. Preserve a tested rollback path for application changes and use forward schema migrations for immutable financial data.

Back up PostgreSQL with encrypted automated snapshots and point-in-time recovery. Test restoration into an isolated environment, compare journal counts and balances, and replay only idempotent unprocessed events. Object storage will require versioning and lifecycle policies when implemented. Current repository infrastructure supplies local Compose and container builds only. AWS Terraform, production monitoring, restore automation and incident runbooks remain pending.

## Regulatory dependencies

Review the business model against RBI's current Payment Aggregator Master Direction before enabling a commercial integration. The design requires each merchant's authorized provider relationship and keeps live collection unavailable. [RBI Master Direction](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12896)

Hosted payment pages still require assessment against all applicable PCI eligibility requirements. Card data handling is outside this implementation. [PCI SSC eligibility guidance](https://www.pcisecuritystandards.org/faqs/if-a-merchant-s-e-commerce-implementation-meets-the-criteria-that-all-elements-of-payment-pages-originate-from-a-pci-dss-compliant-service-provider-is-the-merchant-eligible-to-complete-saq-a-or-saq-a-ep/)

India's DPDP Rules were notified in November 2025. Applicable commencement dates, notice, consent, rights handling, retention and processor obligations need a deployment-specific review. [Government announcement](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190655&lang=2&reg=3)

GST invoice fields, e-invoice applicability, tax posting configuration, statutory retention and current provider partner requirements remain to be reviewed against official documentation during their corresponding implementation phases. The current slice has no GST filing or statutory invoice workflow.
