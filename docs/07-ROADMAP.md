# Roadmap

Phased so every phase ends with something demoable. Backend/web and iOS are tracked as
parallel tracks that sync up at the end of each phase — you don't need the app finished
to demo the dashboard, or vice versa.

## Phase 0 — Foundations (few days) — ✅ done, verified end-to-end

- Repo scaffold: Node/Express + TypeScript API (`server/`), Python FastAPI ML service
  (`ml-worker/`, health check only so far), Docker Compose (Postgres+PostGIS, Redis).
- DB schema from [03-DATABASE.md](03-DATABASE.md) migrated in via a single
  `node-pg-migrate` migration (`server/migrations/`).
- Auth (JWT + bcrypt): `POST /auth/login`, `POST /auth/register-device`. Seed script
  (`server/seeds/seed.ts`) creates one analyst user and one zone — **Bandipur National
  Park** (Karnataka, Western Ghats / Nilgiri Biosphere Reserve), with a simplified
  approximate boundary polygon (not surveyed data).
- **Verified against a real, running stack** (Colima + Docker on macOS): migration
  applied cleanly (all 8 tables + PostGIS indexes), seed inserted the user/zone
  (confirmed via direct `psql` query, boundary polygon round-trips correctly through
  `ST_AsText`), `/auth/login` returns a real JWT against the seeded user both running on
  the host and from inside the `server` container, and the full 4-service
  `docker compose up` stack boots cleanly with both `/health` endpoints responding.
- One fix made during verification: `ml-worker/requirements.txt` now pins the full
  resolved dependency set (not just `fastapi`/`uvicorn[standard]`) — pip's resolver was
  intermittently failing on a different transitive package each retry while
  backtracking through version ranges, under Colima's networking. Pinning exact
  versions removes the backtracking step entirely and made the build deterministic.

## Phase 1 — Fire monitoring (~1 week)
- Cron job polls NASA FIRMS for the seeded zone.
- Alert Engine: zone match, insert into `alerts`.
- Web dashboard: MapLibre map, live fire markers, Socket.io push.
- **Demo:** live fire hotspots appear on a map within minutes of FIRMS publishing them.

## Phase 2 — Deforestation detection (~2-3 weeks)
- Python worker: pull Sentinel-2 imagery (Sentinel Hub or Earth Engine) per zone, compute
  NDVI, store `ndvi_snapshots`.
- Change detection: flag zones where NDVI drops sharply period-over-period → `alerts` (type `deforestation`).
- Dashboard: NDVI trend chart (Swift Charts equivalent on web = Recharts/Visx).
- **Stretch:** fine-tune a U-Net segmentation model on Hansen Global Forest Change for
  actual forest/non-forest masks instead of NDVI-threshold-only.
- **Demo:** trend chart showing vegetation decline + a "clearing detected" alert on the map.

## Phase 3 — Acoustic monitoring (~1-2 weeks)
- `/media/audio` upload endpoint, Python worker runs YAMNet, chainsaw/vehicle detections → alerts.
- Simulate a few sensor pins on the map (`sensors` table) even without real hardware.
- **Demo:** upload a forest recording with a chainsaw in it → alert appears at the sensor's location within seconds.

## Phase 4 — Wildlife & forest health (~1-2 weeks)
- `/media/image` upload, MegaDetector for animal/person/vehicle detection, optional species classifier on top.
- Forest health view: NDVI trend per zone flagged as declining/stable/improving.
- **Demo:** upload a camera-trap image → species/detection alert with bounding box.

## Phase 5 — AI analyst agent (~1 week)
- Implement tools from [06-AI-AGENT.md](06-AI-AGENT.md), wire `/agent/chat`.
- Chat panel on the web dashboard.
- **Demo:** ask "what happened in Zone X this month" and get a synthesized, data-backed answer.

**→ At this point the web side is a complete, demoable product on its own.**

## Phase 6 — iOS v1: alert map + offline incidents (~2-3 weeks)
- SwiftUI app: MapKit alert map (reads from the same `/alerts` API), APNs push.
- SwiftData-backed incident reporting, offline-first, sync engine per [05-IOS-APP.md](05-IOS-APP.md).
- **Demo:** create an incident report in airplane mode → toggle network → it appears on the web dashboard live.

## Phase 7 — iOS v2: on-device chainsaw detection (~1-2 weeks)
- `SoundAnalysis` + `AVAudioEngine` listen mode, local detection, syncs alert when online.
- **Demo:** play a chainsaw sound near the phone in airplane mode → app flags it locally, no network needed.

## Phase 8 — iOS v3: patrol mode + AI chat (~1-2 weeks)
- Patrol start/stop, background location, route sync, "coverage map" on the web dashboard.
- WidgetKit zone-alert-count widget, Live Activity during patrol.
- iOS chat screen calling `/agent/chat`, with offline fallback answers from cached SwiftData.

## Phase 9 — Polish / portfolio pass
- Seed a compelling demo dataset (a real region, a few weeks of synthetic-but-realistic
  alerts) so the story is coherent end-to-end rather than empty-state screenshots.
- Record the cross-device demo: web dashboard + phone side by side, alert created →
  push received → ranger offline report → syncs back to dashboard.
- Write up the architecture (this doc set) into a portfolio case study.

## Suggested sequencing if time is limited

If you have to cut scope, the highest signal-to-effort phases are **1, 5, 6, 7** — live
fire data, the AI agent, and offline sync + on-device ML on iOS. Those four alone tell
the whole "intelligent, offline-first, real-time" story even without deforestation/
wildlife fully built out.
