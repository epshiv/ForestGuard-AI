# ForestGuard AI

**Working title — rename the folder any time before this goes public.**

An intelligent forest monitoring system: satellite-based deforestation detection,
wildfire hotspot tracking, acoustic illegal-logging detection, and wildlife/forest-health
monitoring — surfaced through a web dashboard with an AI analyst chat, and carried into
the field by a native iOS app for rangers.

This is a learning/portfolio project. It is a **separate system from Xpower-Profiling** —
no shared code, no shared backend. Domain only: pharma sales profiling vs. environmental
monitoring.

## Status

🚧 **Phase 0 (Foundations) scaffolded.** `server/` (Node/Express/TypeScript API) and
`ml-worker/` (Python FastAPI) exist with Docker Compose, a `node-pg-migrate` migration for
the full schema, JWT+bcrypt auth, and a seed script (one analyst user, one zone —
Bandipur National Park, Western Ghats). Not yet verified against a running
Postgres/Redis — see [`docs/07-ROADMAP.md`](docs/07-ROADMAP.md#next-step-verify-phase-0).

## Read the docs in this order

1. [`docs/01-ARCHITECTURE.md`](docs/01-ARCHITECTURE.md) — system overview, components, data flow
2. [`docs/02-BACKEND.md`](docs/02-BACKEND.md) — backend stack decision and rationale
3. [`docs/03-DATABASE.md`](docs/03-DATABASE.md) — PostgreSQL/PostGIS schema
4. [`docs/04-API.md`](docs/04-API.md) — REST + WebSocket API design
5. [`docs/05-IOS-APP.md`](docs/05-IOS-APP.md) — native Swift/SwiftUI ranger app
6. [`docs/06-AI-AGENT.md`](docs/06-AI-AGENT.md) — Claude tool-use analyst agent
7. [`docs/07-ROADMAP.md`](docs/07-ROADMAP.md) — phased build plan

## One-line stack summary

| Layer | Choice |
|---|---|
| Core API | Node.js / Express + TypeScript |
| ML / geospatial workers | Python (FastAPI-based internal service) |
| Database | PostgreSQL + PostGIS |
| Object storage | AWS S3 (imagery, audio, photos) |
| Queue | Redis + BullMQ |
| Real-time | Socket.io |
| Web dashboard | React + Vite + MapLibre GL |
| iOS app | Native Swift / SwiftUI, SwiftData, MapKit, SoundAnalysis, Core ML |
| AI analyst | Claude API (tool use / agentic), Node-hosted |
| Hosting | AWS (RDS, ECS/Fargate or EC2, S3, EventBridge for cron) |

See [`docs/02-BACKEND.md`](docs/02-BACKEND.md) for why.
