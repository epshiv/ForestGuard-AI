# Database Schema

PostgreSQL + PostGIS. Every geospatial column is a PostGIS `geometry`/`geography` type so
zone matching and distance queries are plain SQL, not application code.

```sql
CREATE EXTENSION IF NOT EXISTS postgis;

-- ────────────────────────────────────────────────────────────
-- Users (analysts + rangers)
-- ────────────────────────────────────────────────────────────
CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           TEXT UNIQUE NOT NULL,
    password_hash   TEXT NOT NULL,
    full_name       TEXT NOT NULL,
    user_type       TEXT NOT NULL CHECK (user_type IN ('analyst', 'ranger', 'admin')),
    device_push_token TEXT,               -- APNs token, ranger devices
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ────────────────────────────────────────────────────────────
-- Zones (monitored forest areas — polygons)
-- ────────────────────────────────────────────────────────────
CREATE TABLE zones (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    description     TEXT,
    boundary        GEOGRAPHY(POLYGON, 4326) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_zones_boundary ON zones USING GIST (boundary);

-- Ranger ↔ zone assignment (many-to-many)
CREATE TABLE zone_assignments (
    zone_id         UUID REFERENCES zones(id) ON DELETE CASCADE,
    user_id         UUID REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (zone_id, user_id)
);

-- ────────────────────────────────────────────────────────────
-- Alerts — the unified detection model (fire, deforestation, acoustic, wildlife)
-- ────────────────────────────────────────────────────────────
CREATE TABLE alerts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    alert_type      TEXT NOT NULL CHECK (alert_type IN
                        ('fire', 'deforestation', 'acoustic', 'wildlife')),
    zone_id         UUID REFERENCES zones(id),
    location        GEOGRAPHY(POINT, 4326) NOT NULL,
    confidence      NUMERIC(4,3),           -- 0.000–1.000
    severity        TEXT CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    source          TEXT NOT NULL,          -- 'firms', 'sentinel2', 'ranger_phone', 'camera_trap', etc.
    evidence_url    TEXT,                   -- S3 link: image / audio clip / imagery tile
    metadata        JSONB,                  -- type-specific fields (species name, dB level, NDVI delta…)
    status          TEXT NOT NULL DEFAULT 'open'
                        CHECK (status IN ('open', 'acknowledged', 'resolved', 'false_positive')),
    detected_at     TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_alerts_location ON alerts USING GIST (location);
CREATE INDEX idx_alerts_zone_type_time ON alerts (zone_id, alert_type, detected_at DESC);

-- ────────────────────────────────────────────────────────────
-- NDVI snapshots — per-zone vegetation index over time (deforestation + health)
-- ────────────────────────────────────────────────────────────
CREATE TABLE ndvi_snapshots (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    zone_id         UUID REFERENCES zones(id) ON DELETE CASCADE,
    captured_at     DATE NOT NULL,
    mean_ndvi       NUMERIC(5,4) NOT NULL,
    imagery_url     TEXT,                   -- S3 link to source tile/thumbnail
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (zone_id, captured_at)
);

-- ────────────────────────────────────────────────────────────
-- Sensors — acoustic/camera devices, real or simulated for demo
-- ────────────────────────────────────────────────────────────
CREATE TABLE sensors (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sensor_type     TEXT NOT NULL CHECK (sensor_type IN ('acoustic', 'camera_trap')),
    zone_id         UUID REFERENCES zones(id),
    location        GEOGRAPHY(POINT, 4326) NOT NULL,
    label           TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Raw uploaded clips/images before/after ML classification
CREATE TABLE media_uploads (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sensor_id       UUID REFERENCES sensors(id),
    uploaded_by     UUID REFERENCES users(id),  -- if uploaded from a ranger's phone
    media_type      TEXT NOT NULL CHECK (media_type IN ('audio', 'image')),
    s3_url          TEXT NOT NULL,
    classification_status TEXT NOT NULL DEFAULT 'pending'
                        CHECK (classification_status IN ('pending', 'processed', 'failed')),
    resulting_alert_id UUID REFERENCES alerts(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ────────────────────────────────────────────────────────────
-- Incident reports — ranger field reports (offline-first origin)
-- ────────────────────────────────────────────────────────────
CREATE TABLE incidents (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_uuid     UUID NOT NULL UNIQUE,   -- generated on-device before sync, for idempotency
    reported_by     UUID REFERENCES users(id),
    zone_id         UUID REFERENCES zones(id),
    location        GEOGRAPHY(POINT, 4326) NOT NULL,
    category        TEXT NOT NULL CHECK (category IN
                        ('illegal_logging', 'poaching', 'fire_damage', 'wildlife_injury', 'other')),
    severity        TEXT CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    notes           TEXT,
    photo_urls      TEXT[],
    occurred_at     TIMESTAMPTZ NOT NULL,   -- device-local time of the observation
    synced_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_incidents_location ON incidents USING GIST (location);

-- ────────────────────────────────────────────────────────────
-- Patrols — ranger route tracking
-- ────────────────────────────────────────────────────────────
CREATE TABLE patrols (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_uuid     UUID NOT NULL UNIQUE,
    ranger_id       UUID REFERENCES users(id),
    zone_id         UUID REFERENCES zones(id),
    route           GEOGRAPHY(LINESTRING, 4326),
    started_at      TIMESTAMPTZ NOT NULL,
    ended_at        TIMESTAMPTZ,
    distance_meters NUMERIC(10,2),
    synced_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Link incidents discovered during a specific patrol (optional)
ALTER TABLE incidents ADD COLUMN patrol_id UUID REFERENCES patrols(id);
```

## Key design notes

- **`alerts.metadata` (JSONB)** carries type-specific fields without a wide sparse table:
  `{"species": "elephant"}` for wildlife, `{"ndvi_delta": -0.31, "hectares_est": 3.2}` for
  deforestation, `{"db_level": 82, "sound_class": "chainsaw"}` for acoustic.
- **`client_uuid` on `incidents`/`patrols`** is generated on the iOS device *before* sync
  and enforced `UNIQUE` — this makes the sync endpoint idempotent if a batch upload retries
  after a dropped connection (a real risk in forest terrain), same problem your
  `surveySyncGuard` pattern in Xpower solves for double-send.
- **Zone matching** at alert-creation time:
  ```sql
  SELECT id FROM zones WHERE ST_Contains(boundary::geometry, ST_SetSRID(ST_MakePoint($lon, $lat), 4326));
  ```
- **"Alerts near me" for the iOS app**:
  ```sql
  SELECT * FROM alerts
  WHERE ST_DWithin(location, ST_MakePoint($lon, $lat)::geography, 5000) -- 5km
  ORDER BY detected_at DESC;
  ```
