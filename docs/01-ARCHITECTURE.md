# Architecture

## System overview

ForestGuard AI has one backend serving two clients: a web dashboard (analysts) and a
native iOS app (rangers in the field). Every alert type — fire, deforestation, acoustic,
wildlife — is normalized into a single `alerts` table so the map, the push notifications,
and the AI agent all work off one shape.

```mermaid
flowchart LR
    subgraph Sources["Data Sources"]
        FIRMS[NASA FIRMS\nfire hotspots]
        S2[Sentinel-2 / Earth Engine\nimagery]
        AUDIO[Ranger phone / sensor\naudio clips]
        CAM[Camera trap\nimages]
    end

    subgraph Ingest["Ingestion (scheduled + upload)"]
        CRON[Cron jobs\nFIRMS + NDVI pull]
        UPLOAD[Upload endpoints\naudio / photos]
    end

    subgraph ML["Python ML/Geo Workers"]
        NDVI[NDVI diff /\nchange detection]
        SOUND[Audio classifier\nYAMNet]
        VISION[MegaDetector /\nspecies ID]
        RISK[Fire risk model]
    end

    subgraph Core["Node.js Core API"]
        ALERTENGINE[Alert Engine\nzone match + dedupe]
        API[REST API]
        WS[Socket.io]
        AGENT[Claude Agent\ntool use]
    end

    subgraph Store["Storage"]
        PG[(PostgreSQL\n+ PostGIS)]
        S3[(S3\nimagery/audio/photos)]
        REDIS[(Redis\nqueue + cache)]
    end

    subgraph Clients
        WEB[Web Dashboard\nReact + MapLibre]
        IOS[iOS Ranger App\nSwiftUI]
    end

    FIRMS --> CRON --> RISK --> ALERTENGINE
    S2 --> CRON --> NDVI --> ALERTENGINE
    AUDIO --> UPLOAD --> SOUND --> ALERTENGINE
    CAM --> UPLOAD --> VISION --> ALERTENGINE

    ALERTENGINE --> PG
    ALERTENGINE --> WS
    ALERTENGINE --> APNS[APNs push]

    API --> PG
    API --> S3
    API <--> REDIS
    AGENT --> PG
    AGENT --> API

    WEB <--> API
    WEB <--> WS
    IOS <--> API
    IOS <-- push --- APNS
    IOS --> UPLOAD
```

## Component responsibilities

| Component | Responsibility |
|---|---|
| **Cron ingestion jobs** | Poll FIRMS, pull Sentinel-2 tiles for monitored zones, trigger NDVI diffing on a schedule (e.g. every 6h for fire, weekly for imagery) |
| **Upload endpoints** | Accept audio clips (from ranger phones or acoustic sensors) and camera-trap images, store raw file in S3, enqueue a processing job |
| **Python ML workers** | Stateless jobs: NDVI change detection, audio classification, image/species detection, fire risk scoring. Consumed via a Redis queue (BullMQ) so Node never blocks on ML inference |
| **Alert Engine** | Normalizes every detection into a common `alert` record, does point-in-polygon zone matching (PostGIS), dedupes near-identical alerts, decides push vs. dashboard-only |
| **Core API (Node/Express)** | Auth, CRUD for zones/incidents/patrols/reports, alert queries, serves both clients |
| **Socket.io** | Pushes new alerts to the web dashboard in real time |
| **APNs** | Pushes new alerts to the iOS app when in a ranger's assigned zone |
| **Claude Agent** | Tool-calling analyst layer over the same Postgres data — see [06-AI-AGENT.md](06-AI-AGENT.md) |
| **Web Dashboard** | Map view of all zones/alerts, trend charts, AI chat panel |
| **iOS App** | Offline-first field client: alert map, incident reporting, patrol mode, on-device chainsaw/species detection — see [05-IOS-APP.md](05-IOS-APP.md) |

## Data flow: a new fire alert

```mermaid
sequenceDiagram
    participant Cron
    participant FIRMS
    participant AlertEngine
    participant DB as PostGIS
    participant Socket as Socket.io
    participant APNs
    participant Web
    participant iOS

    Cron->>FIRMS: poll hotspots (every 6h)
    FIRMS-->>Cron: new hotspot lat/lon + confidence
    Cron->>AlertEngine: raw hotspot
    AlertEngine->>DB: point-in-polygon match against zones
    DB-->>AlertEngine: zone_id (if inside a monitored zone)
    AlertEngine->>DB: insert alert row
    AlertEngine->>Socket: broadcast alert
    Socket-->>Web: live marker appears on map
    AlertEngine->>APNs: push to rangers assigned to zone_id
    APNs-->>iOS: notification "New fire hotspot in Zone 4"
```

## Data flow: offline incident report → sync

```mermaid
sequenceDiagram
    participant Ranger
    participant iOS as iOS App (SwiftData)
    participant Sync as Sync Engine
    participant API
    participant DB as PostGIS
    participant Web

    Ranger->>iOS: create incident report (offline, airplane mode)
    iOS->>iOS: write to SwiftData, mark pending_sync = true
    Note over iOS: connectivity restored
    Sync->>API: POST /incidents (batched pending records)
    API->>DB: insert incident + photos to S3
    API-->>Sync: 200 + server IDs
    Sync->>iOS: mark synced, reconcile IDs
    API->>Web: Socket.io broadcast (new incident marker)
```

## Why a single `alerts` model

Fire hotspots, deforestation flags, acoustic detections, and wildlife sightings are
different in *source* but identical in *shape*: they all have a location, a time, a
severity/confidence, a zone, and evidence (image/audio/imagery link). Normalizing them
early means:
- One map layer, one query, one push-notification path for every alert type.
- The AI agent only needs one `query_alerts` tool, filterable by `type`.
- Adding a fifth detection source later (e.g. drone thermal imaging) means writing a
  producer that emits the same alert shape — no new pipeline.

See [03-DATABASE.md](03-DATABASE.md) for the exact schema.
