# AI Analyst Agent

The layer that makes this "intelligent" rather than "a dashboard with a map." Same
philosophy as the Xpower on-device agent — **agentic, not deterministic**: the model
decides which tools to call based on the user's question, rather than a hardcoded
intent-router. No keyword matching, no classifiers.

Difference from Xpower's agent: this one is **server-hosted** (Node), not on-device —
there's no equivalent constraint here to run inference on a phone, and the data it
reasons over (Postgres/PostGIS) lives on the server anyway. The iOS app's chat screen is
a thin client calling `/agent/chat`; it does not re-implement the agent locally, except
for the small offline fallback described in the iOS doc.

## Design

- **Model:** Claude, tool use (function calling) enabled.
- **Loop:** user message → Claude decides to call 0+ tools → tool results returned →
  Claude produces a final natural-language answer (optionally with a chart-ready data
  payload for the dashboard to render).
- **Tools are the only way the model touches data.** No raw SQL from the model — every
  tool is a fixed, parameterized query or action, so there's no injection surface and no
  runaway queries.

## Tool set (v1)

| Tool | Parameters | Backing query |
|---|---|---|
| `query_alerts` | `zone_id?, alert_type?, status?, since?, limit?` | `SELECT ... FROM alerts WHERE ...` |
| `get_zone_stats` | `zone_id, period` | Aggregate: alert counts by type, NDVI trend, incident count |
| `compare_periods` | `zone_id, period_a, period_b, metric` | e.g. NDVI mean or alert count, two ranges, returns delta |
| `list_incidents` | `zone_id?, category?, since?` | `SELECT ... FROM incidents WHERE ...` |
| `get_ndvi_trend` | `zone_id, months` | Time series from `ndvi_snapshots` |
| `generate_report` | `zone_id, period, format` | Composes the above into a structured summary (not a separate model call — assembled from the same tool results) |

Each tool has a strict JSON schema; Claude can only call them with valid parameters
(malformed calls are rejected before hitting the DB, same "confirm-before-write" style
gate mentioned in the Xpower AI principles — though here nothing is mutating, so the gate
is really just schema validation, not a user confirmation step).

## Example interaction

> **User:** "What happened in the Nilgiris zone this month?"
>
> 1. Claude calls `get_zone_stats(zone_id=<resolved>, period="this_month")`
> 2. Claude calls `get_ndvi_trend(zone_id=<resolved>, months=3)` to check if cover loss correlates
> 3. Claude synthesizes: *"3 fire alerts (1 high severity), 2 deforestation flags (~4.1 ha
>    estimated loss), NDVI down 0.08 vs. last quarter — consistent with the clearing
>    alerts. No acoustic detections this month."*

Zone name → `zone_id` resolution: a small `resolve_zone(name)` tool, or pass the current
dashboard/app context (the zone the user is currently viewing) into the system prompt so
the model doesn't need to guess.

## System prompt shape (sketch)

```
You are the ForestGuard AI analyst. You have tools to query real alert, incident, and
NDVI data for monitored forest zones. Always call a tool before making a factual claim
about zone activity — never guess numbers. If a user asks about a zone by name, resolve
it first. Keep answers concise; offer to generate a full report only when asked.
```

## Skill-style organization (optional, for parity with Xpower's pattern)

Even though this is server-hosted rather than on-device, the same "one folder = one
capability" organization pays off once the tool count grows past ~6-8:

```
server/ai/
  tools/
    queryAlerts.ts
    getZoneStats.ts
    comparePeriods.ts
    listIncidents.ts
    getNdviTrend.ts
    generateReport.ts
  agentLoop.ts        # the Claude tool-use loop, model-agnostic of any single tool
  systemPrompt.ts
```

Adding a capability later (e.g. "predict fire risk for the next 7 days") means adding one
tool file and registering it — the loop itself never changes. This is the same
non-negotiable from the Xpower AI principles (pure skill/tool-based, agentic routing),
just applied server-side instead of on-device.

## Streaming

For the dashboard and app chat UI, stream the final answer token-by-token (Claude
streaming API) once tool calls are resolved, so the UI doesn't sit on a blank response
during a multi-tool query.
