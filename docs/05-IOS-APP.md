# iOS App — Native Swift / SwiftUI

Decision: **native Swift, not React Native.** Rationale recap — the features that make
this app interesting (on-device sound classification, background audio/location,
lock-screen Live Activities) live in Apple frameworks with no good RN bridge, and a
second RN app adds little to a portfolio that already proves RN depth.

## Stack

| Concern | Choice |
|---|---|
| UI | SwiftUI, iOS 17+ target |
| Concurrency | Swift structured concurrency (`async/await`, actors) |
| Local store | **SwiftData** (not Realm — Realm's Swift SDK is effectively in maintenance mode) |
| Sync | Custom write-local-then-sync engine, `URLSession` + `BGTaskScheduler` |
| Map | MapKit |
| Audio ML | `SoundAnalysis` + `AVAudioEngine` (built-in classifier has a chainsaw class; Create ML for a custom model later) |
| Vision ML | `Vision` + Core ML (MegaDetector converted to Core ML) |
| Push | APNs direct |
| Charts | Swift Charts |
| AI assistant | Claude API via `URLSession`, same tool-use contract as the web agent |

## Local data model (SwiftData)

Mirrors the server schema but scoped to what a ranger's device needs offline:

```swift
@Model
final class LocalZone {
    @Attribute(.unique) var id: UUID
    var name: String
    var boundaryGeoJSON: String   // cached for offline map rendering
}

@Model
final class LocalAlert {
    @Attribute(.unique) var id: UUID
    var alertType: String
    var latitude: Double
    var longitude: Double
    var severity: String
    var detectedAt: Date
    var zoneId: UUID
}

@Model
final class LocalIncident {
    @Attribute(.unique) var clientUUID: UUID   // generated here, matches server's client_uuid
    var category: String
    var severity: String
    var notes: String
    var photoLocalPaths: [String]
    var latitude: Double
    var longitude: Double
    var occurredAt: Date
    var pendingSync: Bool
    var serverID: UUID?
}

@Model
final class LocalPatrol {
    @Attribute(.unique) var clientUUID: UUID
    var zoneId: UUID
    var routePoints: [CLLocationCoordinate2D]  // stored as encoded lat/lon pairs
    var startedAt: Date
    var endedAt: Date?
    var pendingSync: Bool
}
```

## Sync engine flow

```mermaid
flowchart TD
    A[User creates incident/patrol offline] --> B[Write to SwiftData\npendingSync = true]
    B --> C{Network available?\nNWPathMonitor}
    C -- no --> D[BGTaskScheduler registers\nbackground sync task]
    C -- yes --> E[POST /incidents/sync or /patrols/sync\nbatched, keyed by clientUUID]
    D --> C
    E --> F{Success?}
    F -- yes --> G[Mark pendingSync = false\nstore serverID]
    F -- no, retryable --> D
    F -- no, conflict/4xx --> H[Flag for manual review\nsurface in app]
```

Same shape as the Xpower `syncservice`: write-local-first, NetInfo-equivalent
(`NWPathMonitor`) gated background flush, idempotent server upsert on a client-generated
key. Reimplementing it natively is a deliberate learning exercise, not a shortcut.

## On-device chainsaw/gunshot detection flow

```mermaid
sequenceDiagram
    participant Ranger
    participant App as iOS App
    participant SA as SoundAnalysis
    participant Local as SwiftData
    participant API

    Ranger->>App: enable "Listen mode" (foreground or background audio session)
    App->>SA: stream AVAudioEngine buffer
    SA-->>App: classification result (e.g. "chainsaw", confidence 0.91)
    App->>App: apply confidence threshold
    App->>Local: save detection locally (works fully offline)
    Note over App: connectivity available
    App->>API: POST /media/audio (clip + result) — for server-side corroboration + dashboard visibility
```

Key point: detection itself needs **zero network**. Only the resulting alert syncs later,
same as incidents.

## Screens (v1 scope)

1. **Alert Map** — MapKit, zone boundaries, alert pins colored by type/severity, tap for detail sheet.
2. **Alert Detail** — evidence (image/audio playback), confidence, distance, "navigate to" button.
3. **New Incident Report** — category picker, severity, notes, camera/photo picker, auto-geotag, works offline.
4. **Patrol Mode** — start/stop, live route on map, background location, ends with a summary card.
5. **AI Chat** — same tool-calling agent as web, with an offline fallback that answers from
   locally cached SwiftData when there's no connectivity (e.g. "what's near me" from the
   last-synced alert set).

## v2/v3 additions (per roadmap)

- WidgetKit home-screen widget: assigned zone's open alert count.
- Live Activity during patrol mode (lock screen: elapsed time, distance, incident count).
- Custom Create ML sound model if the built-in classifier's chainsaw detection proves too
  broad/narrow in testing.

## Background modes required

`Info.plist` → `UIBackgroundModes: [audio, location, fetch, processing]` (audio for
listen-mode, location for patrol tracking, fetch/processing for `BGTaskScheduler` sync).
Decide early — these affect App Store review and battery-usage messaging to the user.
