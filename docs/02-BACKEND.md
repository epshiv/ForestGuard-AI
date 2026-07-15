# Backend

## Decision: Node.js core API + Python ML/geo workers, on AWS

Not a single-language backend. The two halves of this system want different things,
and forcing one language to do both means fighting it somewhere.

## Why not pure Node

The ML/geospatial ecosystem is Python-native and there's no good substitute:
- **Earth Engine / Sentinel Hub** — official SDKs are Python (`earthengine-api`, `sentinelhub`).
- **Raster processing** — `rasterio`, `numpy`, `GDAL` for NDVI computation from satellite bands.
- **Audio classification** — YAMNet ships as a TensorFlow/TF-Hub model; TF's Node bindings
  are a second-class citizen compared to Python.
- **MegaDetector** (camera-trap animal/person/vehicle detection) — distributed as a PyTorch
  model with a Python inference script.

Re-implementing any of these in Node means either shelling out to Python anyway (so why
not just call it directly) or losing the ecosystem entirely.

## Why not pure Python

- Your production Node/Express experience (`xcellenserver`) transfers directly: connection
  pooling patterns, JWT auth, Socket.io, S3 upload flows, rate limiting — all reusable
  knowledge instead of a from-scratch FastAPI auth stack.
  - **Note on that reuse:** `xcellenserver`'s *domain* code (surveys, SIP, territory
    services) doesn't transfer — only the patterns do. This is a fresh, unrelated system;
    nothing is imported or copied from that repo.
- Socket.io's real-time story is more mature in the Node ecosystem than Python's options
  (though `python-socketio` exists, Node is the reference implementation).
- Keeps the request-serving hot path (auth, CRUD, alert queries, the AI agent's tool calls)
  in the language you'll iterate on fastest.

## The split

```
┌─────────────────────────┐        ┌──────────────────────────┐
│   Node.js / Express      │        │   Python (FastAPI)        │
│   TypeScript              │  jobs  │   internal-only service   │
│                            │◄──────►│                            │
│  - Auth (JWT)              │ Redis  │  - NDVI / change detection │
│  - REST API (zones,         │ queue  │  - Audio classification    │
│    alerts, incidents,       │(BullMQ)│    (YAMNet)                │
│    patrols, reports)        │        │  - Image/species detection │
│  - Alert Engine              │        │    (MegaDetector)          │
│  - Socket.io (real-time)     │        │  - Fire risk scoring        │
│  - Claude agent (tool use)   │        │  - Earth Engine / Sentinel  │
│  - Cron trigger (FIRMS poll) │        │    Hub imagery pulls        │
└─────────────────────────┘        └──────────────────────────┘
```

**Contract between them:** Node enqueues a job (`{ jobType, payload }`) onto a Redis/BullMQ
queue; the Python service is a worker consuming that same queue (via `bullmq`'s Python-
compatible protocol is fiddly — simplest is a plain Redis list + a small Python consumer,
or Python exposes an internal FastAPI endpoint and Node calls it directly over HTTP for
synchronous jobs, queue for async/batch ones). Recommendation: **start with a direct
internal HTTP call** (`POST http://ml-worker:8001/classify-audio`) — simpler to build and
debug than a queue, and correct for this scale. Move to a real queue only if the demo
needs backpressure (e.g. bulk NDVI batch jobs across many zones at once).

## Database & storage

| Concern | Choice | Why |
|---|---|---|
| Primary DB | **PostgreSQL + PostGIS** | Geospatial queries (point-in-polygon zone matching, "alerts within 5km") are first-class SQL with PostGIS — no bolt-on geo library needed |
| Object storage | **AWS S3** | You already have AWS/S3 patterns from `xcellenserver`; buckets: `imagery/`, `audio/`, `incident-photos/` |
| Cache / queue | **Redis** | Session/query caching + BullMQ job queue for anything genuinely async |
| Real-time transport | **Socket.io** | Same library already used in `xcellenserver`; push alerts to the web dashboard as they're created |

## Hosting

AWS, matching existing familiarity:
- **RDS PostgreSQL** (with PostGIS extension enabled) for the database.
- **ECS/Fargate** (or plain EC2 if you want less to manage) for the Node API and the
  Python ML service as separate containers/services.
- **S3** for all blob storage.
- **EventBridge Scheduler** (or a simple `node-cron` inside the API for a portfolio-scale
  project — EventBridge only matters once you need reliability beyond a single process)
  to trigger FIRMS polling and NDVI pulls.
- **CloudFront** in front of the web dashboard build, if you want a public demo URL.

For a learning project, don't over-provision this on day one — a single EC2 box running
Docker Compose (Node API + Python service + Postgres+PostGIS + Redis) is enough to build
and demo against. Split into managed services (RDS, ECS) only once it's stable and you
want a "production-shaped" story for interviews.

## Auth

JWT, same pattern as `xcellenserver` (issue on login, verify via middleware). Two user
types: `analyst` (web dashboard) and `ranger` (iOS app), each with a scoped set of
zones they can see/act on.

## API response shape

Match the convention you already use:
```json
{ "status": "success", "http_code": 200, "message": "...", "data": { } }
```
Reused here purely because it's a good convention, not because any code is shared.
