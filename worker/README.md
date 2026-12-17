# Gotcha IRL Worker

Cloudflare Worker that keeps third-party API keys off the device. It does two jobs:

1. Rates scanned objects: the app sends 3 or 4 JPEG key frames, the Worker asks Claude (`claude-sonnet-5-5`) for a trading-card rating and returns it.
2. Proxies the KIRI Engine 3DGS API: the app uploads a walk-around video, the Worker forwards it to KIRI Engine and lets the app poll the job and fetch the result link.

The request and response shapes live in `../shared/rating.ts` and `../shared/splatJobs.ts` and are shared with the app.

## Endpoints

| Method | Path | Body | Success |
| --- | --- | --- | --- |
| GET | `/v1/health` | none | `{ "ok": true }` |
| POST | `/v1/rate` | `RateRequest` JSON | 200 `{ status: "rated", rating }`, `{ status: "person" }` or `{ status: "fallback", rating }` |
| POST | `/v1/splats` | raw `video/mp4` or `video/quicktime` | 201 `{ jobId }` |
| GET | `/v1/splats/:jobId` | none | 200 `{ state }` (`uploading`, `processing`, `queued`, `failed`, `done`, `expired`) |
| GET | `/v1/splats/:jobId/result` | none | 200 `{ url }` (KIRI zip link, valid for 60 minutes) |

Every endpoint except `/v1/health` requires an `X-Install-Id` header holding the UUID v4 the app generates once per install.

Errors use `{ "error": { "code", "message" } }`:

| Status | Code | When |
| --- | --- | --- |
| 400 | `bad_request` | Invalid JSON, wrong frame count, bad base64, bad job id |
| 401 | `unauthorized` | Missing or invalid `X-Install-Id` |
| 404 | `not_found` | Unknown path |
| 405 | `method_not_allowed` | Wrong method for a known path (`Allow` header set) |
| 411 | `length_required` | Video upload without `Content-Length` |
| 413 | `payload_too_large` | Body or frame over the limits below |
| 415 | `unsupported_media_type` | Wrong `Content-Type` |
| 429 | `rate_limited` | Rate limit or hourly quota hit (`Retry-After` set) |
| 500 | `internal_error` | Unexpected error, or `ANTHROPIC_API_KEY` missing |
| 502 | `upstream_error` | Claude or KIRI Engine failed |
| 503 | `splat_service_unconfigured` | `KIRI_API_KEY` is unset |

## Rating behaviour

- Model: `claude-sonnet-5-5` with adaptive thinking at `effort: "low"`, through the Messages API using the official TypeScript SDK.
- Output is constrained with structured outputs (`output_config.format`, a JSON schema mirroring `ModelOutputSchema`) and then validated with zod (`parseModelText`), which also derives `rarity` from `rarityScore`.
- The model does not accept `temperature`, so consistency comes from a fixed rubric, score bands and anchored examples in the system prompt. Scanning the same object repeatedly lands within a point or two.
- The system prompt is cached (`cache_control: ephemeral`), so repeat requests within 5 minutes read it from the cache.
- Invalid output gets one corrective follow-up, then the Worker returns `FALLBACK_RATING`. A refusal or an `unclear` subject also returns the fallback. A person as the main subject returns `{ status: "person" }`.
- Transient upstream errors (429, 5xx, 529, network) are retried once by the SDK with a short backoff. Server-side refusal fallback (`fallbacks: "default"`) is enabled.

## Abuse protection and limits

| Limit | Value |
| --- | --- |
| Rating body size | 3,000,000 bytes (`LIMITS.maxBodyBytes`), checked from `Content-Length` and while reading the body |
| Rating frame size | 900,000 base64 characters per frame (`LIMITS.maxFrameBase64Chars`) |
| Rating frames | 3 or 4, `image/jpeg`, `image/png` or `image/webp` |
| Rating rate limit | 6 requests per 60 s per install id, 20 per 60 s per client IP (`CF-Connecting-IP`) |
| Video size | 150,000,000 bytes (`SPLAT_LIMITS.maxVideoBytes`), `Content-Length` required |
| Splat rate limit | 30 requests per 60 s per install id, 60 per 60 s per client IP (all splat endpoints) |
| Splat job quota | 3 job creations per hour per install id |

The per-minute limits use the Workers Rate Limiting binding (`ratelimits` in `wrangler.jsonc`). Its period can only be 10 or 60 seconds, so the hourly job quota uses a small SQLite-backed Durable Object (`SplatQuota`, one instance per install id) that keeps the timestamps of the last jobs. Both work under `wrangler dev`.

Cloudflare also caps request body size per plan. On a plan whose cap is below 150 MB, Cloudflare rejects larger videos before the Worker runs.

## Data handling

- Key frames: received as base64 JPEGs, forwarded to the Anthropic API for this one rating, then dropped. Nothing is stored.
- Videos: streamed from the app through the Worker to KIRI Engine as `multipart/form-data` without being buffered or stored by the Worker. KIRI Engine stores the video and the generated model under its own terms.
- Logs: the Worker logs only status codes, request ids and token counts. It never logs frames, videos or API keys.
- Install ids and client IPs are used only as rate limit keys. The Durable Object keeps job timestamps per install id, nothing else.

## Local development

```sh
cd worker
npm install
grep '^ANTHROPIC_API_KEY=' /path/to/your.env > .dev.vars   # or write ANTHROPIC_API_KEY=... by hand
npm run dev                                                  # wrangler dev on 0.0.0.0:8788
```

`.dev.vars` is gitignored. Add `KIRI_API_KEY=...` to it to enable the splat endpoints locally; without it they return 503.

From the iOS simulator use `http://localhost:8788`. From a physical device on the same network use the Mac's LAN address, which `wrangler dev` prints on start.

Quick check:

```sh
curl http://localhost:8788/v1/health
```

## Tests

```sh
npm test            # vitest: validation, model output parsing, handlers with mocked Anthropic and KIRI fetch
npm run typecheck   # tsc --noEmit
```

## Deploy

```sh
npx wrangler login                        # once
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put KIRI_API_KEY
npm run deploy                            # wrangler deploy
```

The first deploy creates the `SplatQuota` Durable Object from the `v1` migration in `wrangler.jsonc`. The rate limit `namespace_id` values must be unique within the Cloudflare account; change them if they collide with another Worker.
