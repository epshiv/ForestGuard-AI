# API Design

REST for CRUD/queries, Socket.io for push. Response envelope:

```json
{ "status": "success", "http_code": 200, "message": "OK", "data": { } }
```

Auth: `Authorization: Bearer <jwt>` header on every request except `/auth/login`.

## Auth

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/login` | email + password → JWT |
| POST | `/auth/register-device` | ranger registers APNs push token |

## Zones

| Method | Path | Notes |
|---|---|---|
| GET | `/zones` | zones the current user can see (all for analyst, assigned for ranger) |
| GET | `/zones/:id` | zone detail incl. boundary GeoJSON |
| POST | `/zones` | analyst/admin only — create a monitored zone |
| PATCH | `/zones/:id` | update boundary/name |

## Alerts

| Method | Path | Notes |
|---|---|---|
| GET | `/alerts` | filters: `zone_id`, `alert_type`, `status`, `since`, `near=lat,lon,radius_m` |
| GET | `/alerts/:id` | full detail incl. evidence URL, metadata |
| PATCH | `/alerts/:id` | update `status` (acknowledge / resolve / mark false positive) |
| GET | `/alerts/stats` | aggregate counts by type/zone/time bucket — powers dashboard charts |

## Media (audio / camera-trap uploads)

| Method | Path | Notes |
|---|---|---|
| POST | `/media/audio` | multipart upload; enqueues classification job; returns `media_upload.id` |
| POST | `/media/image` | multipart upload; enqueues MegaDetector/species job |
| GET | `/media/:id` | classification status + resulting `alert_id` once processed |

## NDVI / forest health

| Method | Path | Notes |
|---|---|---|
| GET | `/zones/:id/ndvi` | time series of `mean_ndvi` for trend charts |
| GET | `/zones/:id/ndvi/latest-imagery` | most recent tile/thumbnail URL |

## Incidents (ranger field reports)

| Method | Path | Notes |
|---|---|---|
| POST | `/incidents/sync` | **batched, idempotent** — body is an array of `{client_uuid, ...}`; upserts on `client_uuid` |
| GET | `/incidents` | filters: `zone_id`, `category`, `since` |
| GET | `/incidents/:id` | detail incl. photo URLs |

## Patrols

| Method | Path | Notes |
|---|---|---|
| POST | `/patrols/sync` | same batched/idempotent pattern as incidents, keyed on `client_uuid` |
| GET | `/patrols` | filters: `zone_id`, `ranger_id`, `since` — powers "coverage map" |

## AI agent

| Method | Path | Notes |
|---|---|---|
| POST | `/agent/chat` | `{ message, conversation_id }` → streamed or full Claude response, tool calls resolved server-side |
| GET | `/agent/conversations/:id` | fetch chat history (web + iOS share this) |

## WebSocket events (Socket.io)

Identity format, matching the existing convention: `userid_usertype_zoneid` (or all
assigned zones joined as rooms).

| Event | Payload | Emitted when |
|---|---|---|
| `alert:new` | full alert object | Alert Engine creates a new alert in a zone the client is subscribed to |
| `alert:updated` | `{ id, status }` | Status changes (ack/resolve) — keeps other analysts' dashboards in sync |
| `incident:new` | full incident object | A ranger's incident report finishes syncing |
| `patrol:started` / `patrol:ended` | patrol summary | Live "who's out in the field" indicator on the dashboard |

## Sync/idempotency contract (mobile → server)

Every offline-created record (`incidents`, `patrols`) carries a `client_uuid` generated
on-device at creation time. The `/sync` endpoints upsert on that key, so a retried batch
after a dropped connection never creates duplicates — mirroring the double-send problem
already solved in Xpower's survey sync guard, but enforced here at the DB constraint
level (`UNIQUE (client_uuid)`) rather than an app-side guard, since two different ranger
devices are never a concern (each ranger's own queue is the only sender).
