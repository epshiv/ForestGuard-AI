# CLAUDE.md

Guidance for Claude Code working in the **ForestGuard-AI** repository.

## Project Overview

**ForestGuard AI** (working title) — an intelligent forest monitoring system: satellite
deforestation detection, wildfire hotspot tracking, acoustic illegal-logging detection,
and wildlife/forest-health monitoring, surfaced via a web dashboard with an AI analyst
chat, and carried into the field by a native iOS app for rangers.

This is a **learning/portfolio project**, fully independent of `Xpower-Profiling` and
`xcellenserver` — no shared code, no shared backend. Only *engineering patterns* carry
over (e.g. auth/sync/comment conventions), never domain code.

## Status

✅ **Phase 0 (Foundations) done, verified end-to-end** against a real Docker Compose
stack (Postgres+PostGIS, Redis, server, ml-worker) — see
[`docs/07-ROADMAP.md`](docs/07-ROADMAP.md) for what's confirmed working. Phase 1 (fire
monitoring) is next. Read the docs below before writing anything else — they are the spec.

## Read the docs first, in this order

1. [`docs/01-ARCHITECTURE.md`](docs/01-ARCHITECTURE.md) — system overview, components, data flow (mermaid diagrams)
2. [`docs/02-BACKEND.md`](docs/02-BACKEND.md) — backend stack decision and rationale
3. [`docs/03-DATABASE.md`](docs/03-DATABASE.md) — PostgreSQL/PostGIS schema (full DDL)
4. [`docs/04-API.md`](docs/04-API.md) — REST + Socket.io API design
5. [`docs/05-IOS-APP.md`](docs/05-IOS-APP.md) — native Swift/SwiftUI ranger app
6. [`docs/06-AI-AGENT.md`](docs/06-AI-AGENT.md) — Claude tool-use analyst agent design
7. [`docs/07-ROADMAP.md`](docs/07-ROADMAP.md) — phased build plan (Phase 0 done, Phase 1 next)

## Stack summary

| Layer | Choice |
|---|---|
| Core API | Node.js / Express + TypeScript |
| ML / geospatial workers | Python (FastAPI internal service) |
| Database | PostgreSQL + PostGIS |
| Object storage | AWS S3 |
| Queue/cache | Redis |
| Real-time | Socket.io |
| Web dashboard | React + Vite + MapLibre GL |
| iOS app | Native Swift / SwiftUI (NOT React Native) — SwiftData, MapKit, SoundAnalysis, Core ML |
| AI analyst | Claude API, tool use / agentic, Node-hosted |
| Hosting | AWS (Docker Compose to start; RDS/ECS later) |

Full rationale for each choice is in `docs/02-BACKEND.md` and `docs/05-IOS-APP.md` — don't
re-litigate native-vs-RN or Node-vs-Python without re-reading why they were decided.

## Behavior Guidelines

- **Read the relevant `docs/*.md` before implementing anything** — they are the design
  spec agreed with the user; don't improvise a different architecture mid-build.
- Think step-by-step; prefer practical solutions over theory.
- If something is unclear or the docs don't cover it, **ask** — don't assume missing scope.
- **NEVER `git add` / `git commit` unless the user explicitly asks.**
- This repo has **two codebases**: a backend (Node + Python) and, once Phase 6 starts, an
  iOS app (Swift/Xcode project). Keep them in separate top-level folders (e.g. `server/`,
  `ml-worker/`, `ios/`) — don't intermix.
- Update `docs/07-ROADMAP.md` phase status as phases complete; update other docs if an
  implementation detail deviates from what was originally designed (docs must stay
  accurate, not just aspirational).

## Coding Standards

### General
- Clean, readable, maintainable; modern patterns; clarity over cleverness; no needless complexity.
- No premature abstraction — build what the current phase needs, not future phases.

### Comment format (all languages)
```
// @epshiv, dd/mm/yy, CLAS-XXXX, Description of the change      (JS/TS)
#  @epshiv, dd/mm/yy, CLAS-XXXX, Description of the change      (Python/Ruby)
// @epshiv, dd/mm/yy, CLAS-XXXX, Description of the change      (Swift)
```
Use `CLAS-XXXX` if there's no ticket (this is a personal project — a ticket number is
optional; omit the tag entirely if it doesn't apply rather than fabricate one).

### Node/TypeScript backend
- Express router pattern, JWT auth middleware, parameterized queries only (PostGIS geo
  queries included) — never raw string interpolation into SQL.
- API responses: `{ status, http_code, message, data }`.

### Python ML/geo service
- FastAPI, type-hinted, stateless workers — no persistent state in the Python service;
  Postgres is the single source of truth.

### Swift/iOS (once Phase 6 starts)
- SwiftUI + structured concurrency (`async/await`). SwiftData for local storage — not Realm.
- New features must not break the offline-first sync contract (`client_uuid` idempotency)
  described in `docs/05-IOS-APP.md`.

### Database
- Every geospatial table/query uses PostGIS types (`geography`/`geometry`) — no manual
  lat/lon distance math in application code.
- Never drop data unless explicitly asked.

## Commands

```bash
# Full stack (Postgres+PostGIS, Redis, Node API, Python ML worker)
docker compose up -d            # background
docker compose up --build       # rebuild after Dockerfile/dependency changes

# Node API (server/) — run on host against dockerized Postgres/Redis
cd server
npm install
npm run migrate:up              # applies node-pg-migrate migrations
npm run seed                    # seeds one analyst user + one zone (Bandipur NP)
npm run dev                     # tsx watch, :8000
npm run build && npm start      # compiled run

# Python ML worker (ml-worker/) — FastAPI, health check only until Phase 2+
cd ml-worker
pip install -r requirements.txt
uvicorn main:app --reload --port 8001
```

Requires `.env` (root) and `server/.env` — copy from the respective `.env.example` files.

## Productivity Tracking

If the user's global Claude Code config logs tasks via
`/Users/apple/Documents/GitHub/claude-productivity-report/log-task.js`, use `module="ForestGuard AI"`
instead of "PST iOS App" for entries logged from this repo.
