# HERA recruitment platform

HERA screens CVs against an approved job profile and keeps a human in the loop
on every hiring decision. The repository holds one application:

- `HR create jop/` - a FastAPI backend and a React frontend
  (`frontend/frontend_last/`), one PostgreSQL database. Recruitment tables live
  in the `public` schema.

`HR create jop/AGENTS.md` describes how the backend is organised, and the
repo-root `AGENTS.md` is the map of what actually runs, including the
architecture diagram. Read those two before changing anything.

The PHP HR Manager application that used to live in `HR manager/` was removed
on the `cleanup/live-code-and-fixes` branch; the `hr_ops` tables it owned are
still in the database but nothing in this repository writes them any more.

## Login

Local email and password is the only way in: `POST /api/v1/auth/login`, the
React login page at `/login`, and the backend setting `ALLOW_LOCAL_LOGIN`
(default `true`).

The HR Manager single sign-on was removed together with the PHP app, so
`/auth/sso/exchange` and the `/sso/callback` page no longer exist. An account
that only ever signed in through that SSO has no password set, so it cannot log
in until someone sets or resets one for it. There is no migration for this; it
is an operational step on the deployment.

## Local prerequisites

- Docker Desktop / Docker Engine, for PostgreSQL 16, the backend and the
  frontend containers
- Python 3.11 or newer, for running the backend outside Docker
- Node.js and npm, for the Vite frontend
- An OpenRouter API key only for real model calls. `AI_PROVIDER=fake` runs
  everything offline with a deterministic provider.

## First-time setup

```powershell
Set-Location "HR create jop"
tools\setup_local.ps1
```

That creates the local `.env` files with generated secrets, installs backend and
frontend dependencies, runs `alembic upgrade head`, and creates the
organization row with `tools/bootstrap_hera_org.py`.

Doing it by hand instead:

```powershell
Set-Location "HR create jop\backend"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
alembic upgrade head
..\.venv\Scripts\python.exe ..\tools\bootstrap_hera_org.py

Set-Location "..\frontend\frontend_last"
Copy-Item .env.example .env
npm install
```

`alembic upgrade head` creates every table, including the now-unused `hr_ops`
schema. `bootstrap_hera_org.py` creates the organization a fresh deployment
needs; set `HERA_ORG_ID` to choose its id.

Backend settings come from `HR create jop/backend/.env` (copy of
`.env.example`): a private `JWT_SECRET_KEY`, `DATABASE_URL`, and the AI provider
settings. Compose reads `HR create jop/.env` for ports and PostgreSQL
credentials.

## Start the stack

```powershell
Set-Location "HR create jop"
tools\start_hera.ps1
```

or directly:

```powershell
docker compose up -d postgres backend frontend
```

- Frontend: `http://localhost:8081` (set `FRONTEND_PORT` to change it)
- API docs: `http://localhost:8000/docs`
- Compose default provider: `AI_PROVIDER=openrouter` with `openrouter/free`

The image bakes in code, so after a pull use
`docker compose up -d --build --force-recreate backend frontend`.

## Tests

From `HR create jop/backend`:

```powershell
pytest
ruff check .
```

The suite needs a real PostgreSQL through `TEST_DATABASE_URL`, a separate
disposable database from `DATABASE_URL`; the fixture recreates its tables. Keep
the two apart, and keep the test URL on TCP: a unix-socket URL silently falls
the suite back to SQLite, where worker locking bugs cannot appear.

## Repository layout

- `HR create jop/backend/` - FastAPI app, screening worker, AI providers, models,
  Alembic migrations, tests
- `HR create jop/frontend/frontend_last/` - the React/Vite frontend (the only one)
- `HR create jop/tools/` - local setup and one-off migration scripts
- `HR create jop/docs/` - product requirements, development rules, deployment
- `AGENTS.md` - the map of what runs, entry points, traps, and the architecture
  diagram

## Security and data handling

- Never commit `.env`, API keys, passwords, JWTs, local databases, uploaded CVs,
  or provider responses containing private data.
- Use synthetic CVs for provider testing. Do not send candidate data to a
  provider unless the organization has authorized that processing.
- CV text is untrusted input. AI output is validated, positive evidence must
  quote source text, and hiring decisions remain under human control.
