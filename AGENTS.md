# AGENTS.md

Read this first. Everything here was checked against the code on `main` at `d82ebc5`, not against the other docs. If a doc disagrees with this file or the code, the code wins.

## 1. What HERA is

One app in `HR create jop/`: a FastAPI backend and a React frontend
(`frontend/frontend_last/`) over one PostgreSQL database, schema `public`,
managed by Alembic. The screening worker and the outbox worker are threads
inside the backend process.

The PHP HR Manager app (`HR manager/`, schema `hr_ops`) was removed on the
`cleanup/live-code-and-fixes` branch. Its tables still exist and are now
orphaned: nothing in this repo reads or writes them.

There is no ASP.NET, no MySQL, no PHP, no LangChain/LangGraph, no n8n, no Redis
and no Celery in the running system.

## 2. What is live

| Piece | Where | Runs as |
|---|---|---|
| Database | `postgres:16`, port 5432 | compose service `postgres` |
| Backend | `HR create jop/backend/app` (entry `app/main.py`, API prefix `/api/v1`) | compose `backend`, port 8000 |
| Screening worker | `backend/app/worker.py` | thread inside the backend process |
| Outbox worker (email, Google Calendar) | `backend/app/services/outbox_worker.py` | thread inside the backend process |
| Frontend | `HR create jop/frontend/frontend_last` (React 19, Vite 5, JS/JSX) | compose `frontend` (nginx), host port 8081, proxies `/api/` to `backend:8000` |

How they connect:
- Browser -> frontend nginx -> `/api/v1` -> backend -> Postgres `public`.
- Login is local email/password (`POST /api/v1/auth/login`); the frontend keeps
  the Bearer token in sessionStorage. The old HR SSO path
  (`/auth/sso/exchange`, `/sso/callback`) is gone, so an account that only ever
  used SSO has no password and cannot sign in until one is set or reset.
- Backend external calls: OpenRouter (AI), Apify (sourcing, off without env),
  GitHub public API, Google Calendar (outbox worker).

```mermaid
flowchart LR
    browser["Browser<br/>React 19 + Vite<br/>frontend_last"]
    nginx["nginx (frontend container)<br/>host port 8081"]
    api["FastAPI backend<br/>app/main.py, /api/v1<br/>port 8000"]
    worker["Screening worker<br/>app/worker.py<br/>thread in the API process"]
    outbox["Outbox worker<br/>outbox_worker.py<br/>thread in the API process"]
    db[("PostgreSQL 16<br/>schema public")]
    llm["OpenRouter API<br/>(AI_PROVIDER=openrouter)"]
    ext["Apify, GitHub API,<br/>Google Calendar"]

    browser --> nginx --> api --> db
    api --> worker --> db
    api --> outbox --> db
    api --> llm
    outbox --> ext
```

Read it as: one HTTP entry point, one database, two background threads that
only exist while the API process runs. Everything else is an outbound call.

## 3. Entry points

- Backend: `backend/app/main.py`. Routers are assembled in `backend/app/api/v1/router.py`; a route file that is not included there is dead.
- Auth/roles: `backend/app/api/v1/deps.py` (`get_request_context`, `require_roles`). Recruitment routes need role `admin` or `recruiter`.
- Config: `backend/app/core/config.py`. Defaults: `AI_PROVIDER=openrouter`, model `openrouter/free`, `AI_MODE=llm`, `ALLOW_LOCAL_LOGIN=true`. `fake` is for tests and offline demos only.
- First admin: `hera-admin --org-name "NAME" --email "a@b.c" --full-name "Name"` (console script for `app.cli.bootstrap`; prompts for the password, or reads `HERA_BOOTSTRAP_PASSWORD`). Run it after `alembic upgrade head`.
- AI: `backend/app/ai/providers` (interface + factory), `ai/workflows` (5 workflows), `ai/contracts` (Pydantic output schemas), `ai/tools` (read-only chat tools), `ai/cost_policy.py`.
- Scoring (no LLM): `backend/app/services/scoring_service.py`. The AI never produces the score.
- Frontend: `frontend_last/src/main.jsx` -> `src/App.jsx` (all routes) -> `src/pages/*`. API client `src/services/apiClient.js` (`VITE_API_BASE_URL`, default `/api/v1`).

## 4. Dead, stale, or duplicated

Removed on the `cleanup/live-code-and-fixes` branch (verified unreferenced before deleting):
- `backend/app/api/v1/routes/organizations.py` and `backend/app/api/v1/schemas/organizations.py`: never included in `router.py`, so those endpoints never existed at runtime.
- `frontend_last/src`: `components/common/Skeleton.jsx`, `context/IdentityContext.jsx`, `hooks/useIdentity.js`, `services/identityService.js`, `services/identityStorage.js`, `services/evaluationsService.js`, `services/observabilityService.js`, `utils/evaluation.js`.
- `HR create jop/frontend/app/`: an 11-file manual-test harness. Compose builds `./frontend/frontend_last`, the CI frontend job runs there, and no file imports it.
- The employee / HR Manager side: the whole `HR manager/` PHP app, compose `hr_php` + `hr_web`, `HR create jop/docker/hr-manager/`, `routes/employee_chat.py`, `/auth/sso/exchange` with its assertion service and model, `frontend_last/src/pages/auth/SsoCallback.jsx` and `AuthLayout.jsx`, and the four AI providers other than OpenRouter (Soal, Ollama Cloud, self-hosted Ollama, self-hosted OpenAI-compatible). Tables were left untouched.
- Docs that described a different system: `HR create jop/ARCHITECTURE.md`, `HR create jop/docs/architecture.md`, `HR create jop/n8n_workflow.json`, `HR create jop/docs/HERA_system_flow.html`, `HR manager/database/schema.sql` (MySQL DDL) and the retired `HR manager/update_db*.php` stubs. See section 9 for what each one got wrong.

Dead or stale, still in the tree (do not build on):
- `build_architecture_document.py`, `ERP_Analysis_Report.pdf`, `HR_System_BRD.docx`.
- `hrezzlatestupdate.md`, `docs/agent-progress.md` and `docs/AGENT_TASKS.md` are
  working logs from past sessions, not specs.
- The `hr_ops` schema and its migrations: created, unused, kept because dropping
  tables is a data decision for the owner, not a cleanup step.

Not dead, despite looking it (keep):
- `backend/app/cli/*` (`bootstrap`, `retention`) and `backend/tools/*` (`migrate_pipeline_stages`, `migrate_storage_encryption`): run by hand, and imported by tests and docs.
- `backend/app/core/runtime_config.py`: imported by `tests/test_ai_settings.py`.
- Empty `app/repositories/` and `app/schemas/` packages: no code, but harmless and imported as packages.

Duplicated or overlapping logic (pick one before adding a third):
- Screening: queued `POST /jobs/{id}/screening-batches` (worker; what the UI uses) and a legacy synchronous `POST /jobs/{id}/screen` in `routes/workflows.py`.
- Evaluation: `POST /job-applications/{id}/evaluate` and its alias under `/evaluations`.
- `lexical_preranking_service` and `advisory_preranking_service` overlap; the advisory one is off by default.
- AI cost docs exist twice: root `AI_*.md` and `docs/`.

## 5. Run it in dev

Full stack (from `HR create jop/`):
```
docker compose up -d --build
```
Frontend http://localhost:8081, API docs http://localhost:8000/docs. The image bakes in code, so after any pull use `docker compose up -d --build --force-recreate backend frontend`.

Backend without Docker (from `backend/`):
```
docker compose up -d postgres          # or any reachable PostgreSQL
export DATABASE_URL="postgresql+psycopg://USER:PASSWORD@HOST:PORT/DB"
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```
The screening worker and the outbox worker run as threads inside that process (`ENABLE_SCREENING_WORKER`, `ENABLE_OUTBOX_WORKER`). Nothing is processed if the process is not running.

Tests (from `backend/`):
```
export TEST_DATABASE_URL="postgresql+psycopg://USER:PASSWORD@HOST:PORT/DB_test"
pytest
```
`TEST_DATABASE_URL` must be a **TCP** URL: the suite only uses PostgreSQL when it can open a socket to that host and port, and otherwise silently falls back to in-memory SQLite. The test database is wiped at the start of every session, so never point it at `DATABASE_URL`. Lint: `ruff check .`.

Frontend alone (from `frontend/frontend_last/`): `npm install`, `npm run dev` (port 5173, proxies `/api` to localhost:8000), `npm test`, `npm run build`.

## 6. Traps

- **A worker bug can pass the whole test suite.** `tests/test_screening_batch.py` binds the worker's "second session" to the same connection as the test session, so row-lock conflicts between them cannot appear. Verify worker changes on a real PostgreSQL with separate connections. This is how the screening deadlock shipped: `process_item` held `SELECT ... FOR UPDATE` on the batch item while `_publish_item_stage` updated that row from another session.
- **SQLite and PostgreSQL are not interchangeable here.** `worker._publish_item_stage` behaves differently per dialect, and `with_for_update` does nothing on SQLite. Anything touching locks or leases needs a PostgreSQL run.
- **`ALEMBIC` head is not the number in the filename.** Run `alembic heads`; never edit an applied migration and never renumber.
- **Compose port 8081, not 8080.** Docs that say 8080 are stale (`FRONTEND_PORT`).
- **A missing `LLM_API_KEY` fails silently** in the AI provider factory; check the resolved provider in the startup log before blaming a prompt.
- **There is one login: email and password.** `ALLOW_LOCAL_LOGIN` defaults to `true`. The HR Manager SSO is gone, so an account created through it (`hrm.<code>@sso.hera.local`) has `password_hash = NULL` and cannot sign in until a password is set. There is no code path for that; it is an operator step.
- **`hera_dev.db`** is a leftover SQLite file, not a data source.

## 7. Do not touch without the owner's explicit OK

- AI logic: prompts, workflows, contracts, scoring weights, `cost_policy.py`, paid-model settings.
- Auth: `deps.py`, `core/security.py`, `routes/auth.py`, token_version logic.
- Alembic history.
- Any `organization_id` filter on a query (tenant isolation).
- Storage encryption (`storage_service`, `core/crypto.py`) and candidate privacy (`candidate_privacy_service`).
- Secrets: never commit `.env`, keys, or `hera_dev.db`.
- Never force-push. Push and merge only when asked.

## 8. Rules for adding a feature

1. Name the one surface you change: backend route, frontend page, or PHP page. Do not touch the others.
2. Backend: model in `app/models` (register in `app/models/__init__.py`), Alembic revision, schema in `api/v1/schemas`, service in `app/services`, route in `api/v1/routes`, include it in `router.py`, add a test in `backend/tests`.
3. Frontend: page in `src/pages`, route in `src/App.jsx` with `ProtectedRoute` roles, one service file in `src/services`, one test. Use `apiClient`; never call `fetch` directly against the API.
4. AI features: output goes through a Pydantic contract in `ai/contracts`; no AI-written scores; candidate text is data, not instructions.
5. Do not add a new framework, queue or service container. Workers are DB-backed threads.
6. Delete dead code only in its own commit, after the owner approves the list in section 4.
7. Update this file when you add an entry point or remove a dead file. Run `ruff check .` and the tests before you say it is done.

## 9. Claims in the docs that are not true

| File | Claim | Reality |
|---|---|---|
| `docs/HERA_system_flow.html` | "ASP.NET" backend, "HR dashboard in ASP.NET UI" | No .NET files exist. The HR side is PHP. File removed on `cleanup/live-code-and-fixes`. |
| `docs/architecture.md` | React + TypeScript; LangChain building blocks; LangGraph workflow | Frontend is JavaScript/JSX. No LangChain or LangGraph in `pyproject.toml`. Workflows are plain Python. File removed on `cleanup/live-code-and-fixes`. |
| `ARCHITECTURE.md` | "LangGraph roadmap" as if it describes the system | Roadmap only; nothing implemented. The same file later says there is no LangGraph runtime. File removed on `cleanup/live-code-and-fixes`. |
| `HR create jop/AGENTS.md` | Ran the "real Soal provider" with `gemini-3.5-flash`; Fake was the code default; "no production auth, no Docker deployment yet" | Default is `openrouter` / `openrouter/free`, Fake is the test provider, Docker and password auth exist. Fixed in the same branch. |
| `HR create jop/AGENTS.md` | "Current head: `020_hr_ops_schema`" | 020 was not the head. Fixed in the same branch: run `alembic heads`. |
| `HR create jop/README.md` | Open `localhost:8080`; Compose defaults to `AI_PROVIDER=fake` | Frontend default is 8081; provider default is `openrouter`. Fixed in the same branch. |
| `HR create jop/README.md` | Screening needs an Ollama Cloud key; provider was `ollama`, `soal` or `fake` | `openrouter` is the only live provider now. Fixed in the same branch. |
| `HR create jop/README.md` | Sourcing, external ATS, email/calendar sync "not implemented" | Apify sourcing, LinkedIn job import and Google Calendar sync exist (env-gated). Email is a console adapter. |
| `docs/roadmap.md` | External calendar sync, external sourcing, candidate communications "not implemented" | Calendar sync and Apify sourcing exist; AI outreach drafts exist (a human sends). |
| `docs/DEPLOYMENT.md` | Frontend on port 8080 | Default is 8081 (`docker-compose.yml`). |
| `n8n_workflow.json` | An n8n pipeline | Abandoned prototype; n8n is not in compose. File removed on `cleanup/live-code-and-fixes`. |
| `HR manager/database/schema.sql` | HR schema (MySQL DDL) | Live schema is PostgreSQL `hr_ops`, from Alembic 020+. File removed on `cleanup/live-code-and-fixes`. |
| `hrezzlatestupdate.md`, `docs/agent-progress.md`, `AGENT_TASKS.md` | Read as specs | Working logs from past sessions; several items are done. |
| `AI_COST_AUDIT.md`, `AI_RUNTIME_VERIFICATION.md` | Audits | Point-in-time snapshots; `cost_policy.py` is the source of truth for cost. |
