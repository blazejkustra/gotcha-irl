# Gotcha IRL Worker

Cloudflare Worker that keeps the Anthropic API key off the device. It rates scanned objects: the app sends 3 or 4 JPEG key frames, the Worker asks Claude (`claude-sonnet-5-5`) for a trading-card rating and returns it. It is the only part of Gotcha IRL that runs in the cloud; the 3D models are built on the user's own Mac by `../server`.

The request and response shapes live in `../shared/rating.ts` and are shared with the app.

## Endpoints

| Method | Path | Body | Success |
| --- | --- | --- | --- |
| GET | `/v1/health` | none | `{ "ok": true }` |
| POST | `/v1/rate` | `RateRequest` JSON | 200 `{ status: "rated", rating }`, `{ status: "person" }` or `{ status: "fallback", rating }` |

Every endpoint except `/v1/health` requires an `X-Install-Id` header holding the UUID v4 the app generates once per install.

Errors use `{ "error": { "code", "message" } }`:

| Status | Code | When |
| --- | --- | --- |
| 400 | `bad_request` | Invalid JSON, wrong frame count, bad base64 |
| 401 | `unauthorized` | Missing or invalid `X-Install-Id` |
| 404 | `not_found` | Unknown path |
| 405 | `method_not_allowed` | Wrong method for a known path (`Allow` header set) |
| 413 | `payload_too_large` | Body or frame over the limits below |
| 415 | `unsupported_media_type` | Wrong `Content-Type` |
| 429 | `rate_limited` | Rate limit hit (`Retry-After` set) |
| 500 | `internal_error` | Unexpected error, or `ANTHROPIC_API_KEY` missing |
| 502 | `upstream_error` | Claude failed |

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

The limits use the Workers Rate Limiting binding (`ratelimits` in `wrangler.jsonc`), which also works under `wrangler dev`.

## Data handling

- Key frames: received as base64 JPEGs, forwarded to the Anthropic API for this one rating, then dropped. Nothing is stored.
- Logs: the Worker logs only status codes, request ids and token counts. It never logs frames or API keys.
- Install ids and client IPs are used only as rate limit keys. The Worker stores nothing.

## Local development

```sh
cd worker
npm install
grep '^ANTHROPIC_API_KEY=' /path/to/your.env > .dev.vars   # or write ANTHROPIC_API_KEY=... by hand
npm run dev                                                  # wrangler dev on 0.0.0.0:8788
```

`.dev.vars` is gitignored.

From the iOS simulator use `http://localhost:8788`. From a physical device on the same network use the Mac's LAN address, which `wrangler dev` prints on start.

Quick check:

```sh
curl http://localhost:8788/v1/health
```

## Tests

```sh
npm test            # vitest: validation, model output parsing, handlers with a mocked Anthropic fetch
npm run typecheck   # tsc --noEmit
```

## Deploy

```sh
npx wrangler login                        # once
npx wrangler secret put ANTHROPIC_API_KEY
npm run deploy                            # wrangler deploy
```

The rate limit `namespace_id` values must be unique within the Cloudflare account; change them if they collide with another Worker.
