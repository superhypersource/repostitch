# API reference

Base URL: `https://api.repostitch.dev/v1`

The HTTP API mirrors the workspace operations so teams can automate stitching,
export, and audit workflows. The CLI is a thin wrapper over these endpoints.

> The default open-core app is local-first and does not require this API. The
> hosted API is available on paid plans; self-hosters can run their own adapter.

## Authentication

Create a scoped key in **Settings → API keys** and send it as a bearer token:

```http
Authorization: Bearer rsk_live_...
Content-Type: application/json
```

Never ship keys in a browser bundle or commit them to a repository.

## Errors

Errors use a consistent envelope:

```json
{
  "error": {
    "code": "insufficient_scope",
    "message": "This key needs stitch:run.",
    "request_id": "req_01H..."
  }
}
```

| Status | Meaning                               |
| ------ | ------------------------------------- |
| `400`  | Invalid input                         |
| `401`  | Missing or invalid token              |
| `403`  | Entitlement or scope failure          |
| `404`  | Resource not found                    |
| `409`  | Conflict (duplicate slug, seat limit) |
| `422`  | Validation failure                    |
| `429`  | Rate limited                          |
| `5xx`  | Server error                          |

## Rate limits

- Default: **120 requests/minute** per key.
- Stitch queue: **10 concurrent** stitches per org.
- Enterprise limits are set per contract.

Responses include `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and
`X-RateLimit-Reset` (epoch seconds).

## Projects

### List projects

```bash
curl https://api.repostitch.dev/v1/projects \
  -H "Authorization: Bearer $REPOSTITCH_TOKEN"
```

```json
{
  "data": [
    {
      "id": "proj_123",
      "name": "AI Agent Studio",
      "slug": "ai-agent-studio",
      "repos": ["shadcn/ui", "open-webui", "tldraw/tldraw"],
      "status": "live",
      "updated_at": "2026-12-10T09:12:00Z"
    }
  ],
  "next_cursor": null
}
```

### Create a project

```bash
curl -X POST https://api.repostitch.dev/v1/projects \
  -H "Authorization: Bearer $REPOSTITCH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "AI Agent Studio",
    "repos": ["shadcn/ui", "open-webui"],
    "preset": "framer"
  }'
```

### Get a project

```bash
curl https://api.repostitch.dev/v1/projects/proj_123 \
  -H "Authorization: Bearer $REPOSTITCH_TOKEN"
```

### Delete a project

```bash
curl -X DELETE https://api.repostitch.dev/v1/projects/proj_123 \
  -H "Authorization: Bearer $REPOSTITCH_TOKEN"
```

## Stitching

### Queue a stitch

```bash
curl -X POST https://api.repostitch.dev/v1/projects/proj_123/stitch \
  -H "Authorization: Bearer $REPOSTITCH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"repos": ["shadcn/ui", "open-webui"], "preset": "obsidian"}'
```

```json
{ "build_id": "bld_456", "status": "queued" }
```

### Get stitch status

```bash
curl https://api.repostitch.dev/v1/builds/bld_456 \
  -H "Authorization: Bearer $REPOSTITCH_TOKEN"
```

```json
{
  "id": "bld_456",
  "status": "ready",
  "preview_url": "https://preview.repostitch.dev/bld_456",
  "duration_ms": 8421
}
```

Status values: `queued`, `running`, `ready`, `failed`, `cancelled`.

### Export

```bash
curl -L https://api.repostitch.dev/v1/builds/bld_456/export \
  -H "Authorization: Bearer $REPOSTITCH_TOKEN" \
  -o project.zip
```

## Templates

```bash
curl https://api.repostitch.dev/v1/templates \
  -H "Authorization: Bearer $REPOSTITCH_TOKEN"
```

## Organization

```bash
curl https://api.repostitch.dev/v1/org \
  -H "Authorization: Bearer $REPOSTITCH_TOKEN"

curl https://api.repostitch.dev/v1/org/members \
  -H "Authorization: Bearer $REPOSTITCH_TOKEN"
```

## Audit

Requires `audit:read` (Team and Enterprise).

```bash
curl "https://api.repostitch.dev/v1/audit?severity=critical&limit=50" \
  -H "Authorization: Bearer $REPOSTITCH_TOKEN"
```

## Webhooks (Enterprise)

Subscribe to `build.ready`, `build.failed`, `member.changed`, and
`security.changed`. Payloads are signed with `X-RepoStitch-Signature`
(HMAC-SHA256 over the raw body). Verify before acting.

```json
{
  "id": "evt_789",
  "type": "build.ready",
  "created_at": "2026-12-10T09:15:00Z",
  "data": { "build_id": "bld_456", "project_id": "proj_123" }
}
```
