# Verification record

Verified locally on 4 December 2026 using Windows, Python 3.13, Node 24, Docker Desktop and PostgreSQL 17.

| Check | Result |
| --- | --- |
| Backend application suite | 14 passed; PostgreSQL-only test intentionally skipped in SQLite run |
| PostgreSQL integration | Passed under non-owner, non-BYPASSRLS role |
| Concurrent capture | Four concurrent requests produced one immutable journal |
| RLS connection handling | Missing and foreign tenant contexts returned no payments; committed tenant context cleared before connection reuse |
| Journal modification | Restricted role denied update |
| Frontend currency validation | 8 passed |
| TypeScript and Vite production build | Passed |
| Browser workflow | Passed registration, visible publish errors at 838px, public form publishing, identifying question, independent payer checkout, PDF download, same-link editing, historical bill preservation, multiple public responses, customer-specific recipient and fixed fields, and merchant response refresh |
| Public payment validation | Required answers, amount tampering, unknown tokens, duplicate submission, recipient/fixed-field tampering, stale-version rejection and pre-payment receipt rejection passed |
| PDF receipt | Generated from captured payment, downloaded in browser, rendered with Poppler and visually inspected |
| Responsive rendering | Desktop and 390px mobile screenshots inspected |
| Light and dark appearance | Actual seeded workspace screenshots inspected |
| Docker Compose | PostgreSQL healthy, migration exited successfully, API healthy, frontend served on loopback port 8080 |
| npm dependency audit | Zero reported vulnerabilities after dependency updates |
| Python environment audit | Zero reported vulnerabilities after dependency and pip updates |

The Starlette test client emits a deprecation warning for HTTPX. Production requests and tests currently work. Future dependency maintenance should migrate test transport when appropriate.

Screenshots show explicitly synthetic records. No latency benchmark, WCAG conformance audit, complete security review, full provider contract suite or production recovery exercise has been performed. The implemented checks establish the behavior of this foundation only.
