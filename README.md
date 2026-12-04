# FinLedger

Financial operations workspace built with React, TypeScript, FastAPI and SQLAlchemy. This repository currently delivers the initial sandbox foundation. The complete requested product remains in development.

![FinLedger overview using synthetic sandbox records](docs/screenshots/overview.png)

## Implemented workflows

- Choose a reusable public form or a request addressed to a particular customer. Configure editable or fixed fields and highlight identifying answers. Update published forms while keeping their link and historical receipts.
- Build and publish an itemized payment page at `/payments/new`, add custom questions, copy its random public URL, collect payer responses and download a PDF receipt after test payment completion.
- Monitor per-page response counts, completed payments, collected totals and individual answers in Payment pages.
- Register an account and organization, sign in, switch organizations and revoke the current session.
- Create customers and products with tenant-scoped persistent storage.
- Create idempotent sandbox payment records and resolve them as captured or failed.
- Inspect immutable balanced postings, workspace activity and payment details.
- View database-derived collections, payment method distribution and daily trends.
- Search and paginate records, export payment CSV, and select light, dark or system appearance.

## Local setup

Requires Python 3.13 and Node 24. Run from the repository root in PowerShell.

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r apps/api/requirements.txt
Set-Location apps/api
..\..\.venv\Scripts\alembic upgrade head
..\..\.venv\Scripts\uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal, run the frontend.

```powershell
Set-Location apps/web
npm ci
npm run dev
```

Open the URL printed by Vite. Register a new workspace to begin with empty records. The local fallback database is `apps/api/finledger.db`. API documentation is available at `http://127.0.0.1:8000/docs`.

For synthetic demonstration records, set a unique `DEMO_PASSWORD` of at least 12 characters and run `python -m app.seed` with the virtual environment Python from `apps/api`. Sign in as `demo@finledger.example.com`. Seeding is explicit and idempotent. All demonstration records carry sandbox evidence.

## PostgreSQL development

Copy `.env.example` to `.env`, choose a local database password, then run `docker compose up --build`. The frontend is served at `http://127.0.0.1:8080`. Compose runs the migration before the API starts. Use `docker compose exec -e DEMO_PASSWORD api python -m app.seed` to seed when `DEMO_PASSWORD` is set in your shell.

Compose is a development configuration. The API uses a restricted non-owner role with tenant row-level policies; migrations use a separate owner connection. Redis, RabbitMQ and Mailpit can be started with the `extensions` profile for subsequent work. Their consumers are pending.

## Verification

```powershell
Set-Location apps/api
..\..\.venv\Scripts\python -m pytest tests -q
Set-Location ../web
npm test
npm run build
```

The tests exercise capture replay, idempotency conflicts, tenant isolation, viewer permissions, CSRF, revocation, failed payments and integer amount validation. SQLite tests do not establish PostgreSQL concurrency or Row-Level Security guarantees.

## Deploy to Render

This repository is ready for one-click deployment on [Render](https://render.com) via the included [`render.yaml`](render.yaml) Blueprint and root [`Dockerfile`](Dockerfile).

1. Connect `https://github.com/MeowMan007/stealthproject.git` in Render as a **Blueprint** (or **New > Blueprint**).
2. Render provisions:
   - **`finledger-db`**: Managed PostgreSQL database (`finledger`).
   - **`finledger`**: Unified Docker Web Service built from the root `Dockerfile`, which compiles the React SPA (`apps/web/dist`), bundles it into `/app/static`, runs `alembic upgrade head` via [`apps/api/start.sh`](apps/api/start.sh), and serves both the SPA and FastAPI API from a single origin on `$PORT`.
3. Configured environment variables in `render.yaml`:
   - `DATABASE_URL`: automatically wired from `finledger-db` (normalized to `postgresql+psycopg://` at startup).
   - `COOKIE_SECURE`: `"true"` for HTTPS session cookies.
   - `FRONTEND_DIST_DIR`: `/app/static`.
   - Health check path: `/health/ready`.

To build and test the unified production container locally:

```powershell
docker build -t finledger:prod .
docker run --rm -p 8000:8000 -e COOKIE_SECURE=false finledger:prod
```

## Delivery status

See [architecture and product plan](docs/architecture.md), [implementation backlog](docs/backlog.md), [security and operating limits](docs/security.md), and the [verification record](docs/verification.md). Phases 0 and 1 are partial. Subsequent phases remain open except for the narrow sandbox payment and journal slice described above.

Live provider integrations, statutory invoices, refunds, reconciliation, bank imports, advanced forms, recurring billing, documents, email verification, password recovery, MFA, custom roles, worker dispatch, production infrastructure and regulatory readiness are pending. No production-readiness or compliance certification is claimed.

See [payment collection redesign](docs/payment-collection-redesign.md) for the researched product direction, implemented workflow, financial rules and Razorpay integration requirements. The current payment pages use the local test provider. External sharing requires a hosted domain.
