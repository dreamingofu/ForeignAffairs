# Opt-in Web Push

Web Push is disabled by default. It stores VAPID keys and subscriptions separately from the news archive, under `push/` next to `MERIDIAN_ARCHIVE` (or `.data/push/` when `MERIDIAN_ARCHIVE` is unset).

No keys are generated automatically and no notification data is logged.

## Enabling on the host

Run explicitly on the host (for example, the phone running Meridian):

```sh
node scripts/enable-push.mjs /path/to/data/push https://meridian.example
```

- Creates `<dir>` with mode `0700` and writes `<dir>/config.json` with mode `0600`.
- Uses `web-push` (`generateVAPIDKeys`) and rejects non-HTTPS origins, paths, queries, fragments, credentials, custom ports, loopback hosts, and symlink targets.
- Idempotent for the same origin (keeps existing keys). Refuses to overwrite invalid configs or a different origin.
- Never prints private keys.

## HTTP contract

- `GET /api/push` returns `200` JSON `{ "enabled": boolean, "publicKey": string | null }` with `Cache-Control: no-store`. Only the base64url VAPID public key is exposed.
- `PUT /api/push` and `DELETE /api/push` require:
  - Push enabled (otherwise `503`).
  - Strict same-origin `Origin` header matching the configured HTTPS origin (and no non-`same-origin` `Sec-Fetch-Site`), otherwise `403`.
  - `Authorization: Bearer <token>` where `<token>` is 32 random bytes encoded as 43 unpadded base64url characters, otherwise `401`.
  - Per-token and bounded global rate limits (default 60 PUT mutations per minute per token and 240 globally), otherwise `429` with `Retry-After`. DELETE has a separate budget.
- `PUT /api/push` requires `Content-Type: application/json` (`415`), a body at most 16 KiB (`413`), and exact validated fields:
  ```json
  {
    "subscription": { "endpoint": "https://...", "keys": { "p256dh": "...", "auth": "..." } },
    "prefs": { "countries": ["iran"], "subjects": ["conflict"], "level": "high", "paused": false },
    "breaking": true,
    "daily": false,
    "time": "08:00",
    "zone": "America/Chicago"
  }
  ```
  - `breaking: false` and `daily: false` together are rejected with `400`; use `DELETE /api/push`.
  - `paused: true` or empty `countries`/`subjects` are allowed and suspend all sends in delivery.
  - Endpoints must match an exact known HTTPS Web Push provider host and path prefix with no custom port, credentials, query, fragment, or traversal:
    - `fcm.googleapis.com`: `/fcm/send/`, `/wp/`
    - `updates.push.services.mozilla.com`: `/wpush/v1/`, `/wpush/v2/`
    - `web.push.apple.com`: `/`
    - Wildcard hosts (such as dynamic WNS regional subdomains) are intentionally excluded to avoid SSRF.
  - Keys must be canonical unpadded base64url (`p256dh`: a real 65-byte uncompressed P-256 point starting with `0x04`, validated with `ECDH.convertKey`; `auth`: 16 bytes).
  - Upserts by SHA-256 hash of the bearer token (the raw token is never stored). New subscriptions are capped (default 100, returning `507`).
  - Each `PUT` increments `revision`. On a new row or actual settings/subscription change, `createdAt` resets to the current epoch ms, opaque delivery `state` resets to `null`, and `stop.wake?.()` is invoked if provided by `./delivery.js`. On an identical upsert, `createdAt` and `state` are preserved.
  - Success returns `204`.
- `DELETE /api/push` accepts no body (`400` if non-empty), removes only the row matching the hashed token, is idempotent, and returns `204`.

## Module and delivery contract

`server/push.js` exports `createPush({ dir, service })` returning `{ handle(req, res), start(), stop() }`.

- Integrated into `server/app.js` and `server/index.js`.
- On `start()` (when enabled), dynamically imports `./delivery.js` and calls `startDelivery({ service, store, send })`, keeping the returned synchronous `stop` function (and invoking `stop.wake?.()` after accepted change `PUT`s). If delivery import or startup fails, GET reports disabled, PUT fails closed, and DELETE remains available so an existing subscription can unsubscribe.
- `store.list()` returns synchronous array of `{ id, subscription, prefs, breaking, daily, time, zone, createdAt, revision, state }`.
- `store.save(id, revision, state)` is a synchronous compare-and-set update returning boolean.
- `store.remove(id, revision)` is a synchronous guarded delete returning boolean.
- `send(subscription, payload)` validates both arguments and sends `JSON.stringify(payload)` via `web-push`'s `sendNotification` (`node:https.request`, no redirects), with the configured HTTPS origin as VAPID `subject`, TTL (`3600`s breaking / `21600`s daily), and `10000`ms timeout. Errors preserve `statusCode` (including `404`/`410` for expired subscriptions).
- `payload` must be `{ kind: "breaking" | "daily", title, body, tag, url }` with all string fields.

## Storage and packaging

- Subscription data lives in `<dir>/push.sqlite` (mode `0600` inside `0700` `<dir>`), separate from `news.sqlite`.
- `scripts/termux/package.sh` and `scripts/desktop/package.sh` copy `scripts/enable-push.mjs`, `src/watch/engine.js`, `src/watch/prefs.js`, `src/watch/briefing.js` (when present), `src/context/actors.js`, `src/layers/lib.js`, and `src/countries/directory.json`, and verify `server/push.js` imports cleanly.
- `scripts/desktop/NOTICES.txt` carries the MIT licence text for `http_ece` (a dependency of `web-push` published without a licence file).

## Tests

```sh
node --test test/push-server.test.js
```

All tests run against temporary directories with injected `sendNotification` and `loadDelivery` hooks; no live push messages or real keys are created.
