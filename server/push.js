import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sendNotification as defaultSendNotification } from 'web-push';
import {
  MAX_BODY_BYTES,
  readBearerToken,
  settingsKey,
  validatePayload,
  validatePutBody,
  validateSubscription,
  validateVapidConfig,
} from './push-validate.js';

const DEFAULT_ARCHIVE = fileURLToPath(new URL('../.data/news.sqlite', import.meta.url));
const BUSY_TIMEOUT = 250;
const SEND_TIMEOUT_MS = 10_000;
const BREAKING_TTL_SECONDS = 3600;
const DAILY_TTL_SECONDS = 21600;
const DEFAULT_MAX_SUBSCRIPTIONS = 100;
const DEFAULT_RATE_LIMIT = { max: 60, windowMs: 60_000 };
const MAX_RATE_BUCKETS = 1024;
const JSON_CONTENT_TYPE = /^application\/json(?:\s*;.*)?$/i;

export const defaultPushDir = () => join(dirname(process.env.MERIDIAN_ARCHIVE || DEFAULT_ARCHIVE), 'push');

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

function sendJson(response, status, body, extraHeaders = {}) {
  const data = JSON.stringify(body);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  response.end(data);
}

function sendEmpty(response, status, extraHeaders = {}) {
  response.writeHead(status, { 'Cache-Control': 'no-store', ...extraHeaders });
  response.end();
}

function loadConfig(dir) {
  const configPath = join(dir, 'config.json');
  try {
    if (!existsSync(dir) || !existsSync(configPath)) return null;
    if (lstatSync(dir).isSymbolicLink() || !lstatSync(dir).isDirectory()) return null;
    const fileStat = lstatSync(configPath);
    if (fileStat.isSymbolicLink() || !fileStat.isFile()) return null;
    const raw = JSON.parse(readFileSync(configPath, 'utf8'));
    const valid = validateVapidConfig(raw);
    if (!valid) console.warn('Push configuration is invalid; Web Push stays disabled.');
    return valid;
  } catch {
    console.warn('Push configuration could not be read; Web Push stays disabled.');
    return null;
  }
}

function createRateLimiter({ max, globalMax = max * 4, windowMs }, now) {
  const buckets = new Map();
  let globalBucket = { start: 0, count: 0 };

  function take(key) {
    const time = now();
    if (time - globalBucket.start >= windowMs) globalBucket = { start: time, count: 0 };
    if (globalBucket.count >= globalMax) return false;

    let bucket = buckets.get(key);
    if (!bucket || time - bucket.start >= windowMs) {
      if (buckets.size >= MAX_RATE_BUCKETS) {
        for (const [k, v] of buckets) if (time - v.start >= windowMs) buckets.delete(k);
        if (buckets.size >= MAX_RATE_BUCKETS) return false;
      }
      bucket = { start: time, count: 0 };
      buckets.set(key, bucket);
    }
    if (bucket.count >= max) return false;
    bucket.count += 1;
    globalBucket.count += 1;
    return true;
  }

  return {
    allow: take,
    retryAfter: Math.max(1, Math.ceil(windowMs / 1000)),
  };
}

function createStore(dir, { maxSubscriptions, now }) {
  const dbPath = join(dir, 'push.sqlite');
  let db = null;
  let closed = false;

  function open() {
    if (closed) throw new Error('store closed');
    if (db) return db;
    if (existsSync(dir) && lstatSync(dir).isSymbolicLink()) throw new Error('push directory must not be a symlink');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    chmodSync(dir, 0o700);
    if (existsSync(dbPath) && lstatSync(dbPath).isSymbolicLink()) throw new Error('push database must not be a symlink');
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    const opened = new DatabaseSync(dbPath);
    try {
      chmodSync(dbPath, 0o600);
      opened.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT};
        CREATE TABLE IF NOT EXISTS subscriptions (
          id TEXT PRIMARY KEY,
          subscription TEXT NOT NULL,
          prefs TEXT NOT NULL,
          breaking INTEGER NOT NULL,
          daily INTEGER NOT NULL,
          time TEXT NOT NULL,
          zone TEXT NOT NULL,
          settings_key TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          revision INTEGER NOT NULL,
          state TEXT
        )`);
    } catch (error) {
      opened.close();
      throw error;
    }
    db = opened;
    return db;
  }

  function close() {
    closed = true;
    try { db?.close(); } catch { /* Already unusable. */ }
    db = null;
  }

  function list() {
    if (closed) return [];
    try {
      const rows = open().prepare(
        'SELECT id, subscription, prefs, breaking, daily, time, zone, created_at, revision, state FROM subscriptions ORDER BY created_at ASC',
      ).all();
      return rows.map((row) => ({
        id: row.id,
        subscription: JSON.parse(row.subscription),
        prefs: JSON.parse(row.prefs),
        breaking: row.breaking === 1,
        daily: row.daily === 1,
        time: row.time,
        zone: row.zone,
        createdAt: row.created_at,
        revision: row.revision,
        state: row.state === null ? null : JSON.parse(row.state),
      }));
    } catch {
      return [];
    }
  }

  function save(id, revision, state) {
    if (closed || typeof id !== 'string' || !Number.isInteger(revision)) return false;
    try {
      const encoded = state === undefined || state === null ? null : JSON.stringify(state);
      const result = open().prepare('UPDATE subscriptions SET state = ? WHERE id = ? AND revision = ?').run(encoded, id, revision);
      return result.changes === 1;
    } catch {
      return false;
    }
  }

  function remove(id, revision) {
    if (closed || typeof id !== 'string' || !Number.isInteger(revision)) return false;
    try {
      const result = open().prepare('DELETE FROM subscriptions WHERE id = ? AND revision = ?').run(id, revision);
      return result.changes === 1;
    } catch {
      return false;
    }
  }

  function upsert(id, record) {
    const database = open();
    const nextKey = settingsKey(record);
    const time = now();
    database.exec('BEGIN IMMEDIATE');
    try {
      const endpoint = record.subscription.endpoint;
      const existingEndpointRows = database.prepare('SELECT id, subscription FROM subscriptions').all();
      for (const row of existingEndpointRows) {
        try {
          const subscription = JSON.parse(row.subscription);
          if (subscription.endpoint === endpoint && row.id !== id) {
            database.exec('ROLLBACK');
            return 'conflict';
          }
        } catch {
          /* Ignore corrupt rows; the store remains isolated and usable. */
        }
      }
      const existing = database.prepare('SELECT created_at, revision, settings_key, state FROM subscriptions WHERE id = ?').get(id);
      if (!existing) {
        const { count } = database.prepare('SELECT COUNT(*) AS count FROM subscriptions').get();
        if (count >= maxSubscriptions) {
          database.exec('ROLLBACK');
          return 'cap';
        }
      }
      const changed = !existing || existing.settings_key !== nextKey;
      const createdAt = changed ? time : existing.created_at;
      const revision = existing && !changed ? existing.revision : existing ? existing.revision + 1 : 1;
      const state = changed ? null : existing.state;
      database.prepare(`INSERT INTO subscriptions (id, subscription, prefs, breaking, daily, time, zone, settings_key, created_at, revision, state)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET
          subscription = excluded.subscription,
          prefs = excluded.prefs,
          breaking = excluded.breaking,
          daily = excluded.daily,
          time = excluded.time,
          zone = excluded.zone,
          settings_key = excluded.settings_key,
          created_at = excluded.created_at,
          revision = excluded.revision,
          state = excluded.state`).run(
        id,
        JSON.stringify(record.subscription),
        JSON.stringify(record.prefs),
        record.breaking ? 1 : 0,
        record.daily ? 1 : 0,
        record.time,
        record.zone,
        nextKey,
        createdAt,
        revision,
        state,
      );
      database.exec('COMMIT');
      return changed ? 'changed' : 'unchanged';
    } catch (error) {
      try { database.exec('ROLLBACK'); } catch { /* Closed or rolled back. */ }
      throw error;
    }
  }

  function deleteById(id) {
    open().prepare('DELETE FROM subscriptions WHERE id = ?').run(id);
  }

  function getById(id) {
    if (closed || typeof id !== 'string') return null;
    const row = open().prepare(
      'SELECT subscription, prefs, breaking, daily, time, zone, created_at, revision, state FROM subscriptions WHERE id = ?',
    ).get(id);
    if (!row) return null;
    return {
      subscription: JSON.parse(row.subscription),
      prefs: JSON.parse(row.prefs),
      breaking: row.breaking === 1,
      daily: row.daily === 1,
      time: row.time,
      zone: row.zone,
      createdAt: row.created_at,
      revision: row.revision,
      state: row.state === null ? null : JSON.parse(row.state),
    };
  }

  return { list, getById, save, remove, upsert, deleteById, close };
}

async function readBody(request, limitBytes) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limitBytes) return { tooLarge: true, text: '' };
    chunks.push(chunk);
  }
  return { tooLarge: false, text: Buffer.concat(chunks).toString('utf8') };
}

function isSameOrigin(request, expectedOrigin) {
  const fetchSite = request.headers['sec-fetch-site'];
  if (fetchSite !== undefined && fetchSite !== 'same-origin') return false;
  return request.headers.origin === expectedOrigin;
}

/**
 * Owns Web Push VAPID config, separate SQLite subscription store, `/api/push` HTTP handler,
 * outbound `web-push` sender, and dynamic `./delivery.js` lifecycle.
 */
export function createPush({
  dir = defaultPushDir(),
  service,
  maxSubscriptions = DEFAULT_MAX_SUBSCRIPTIONS,
  rateLimit = DEFAULT_RATE_LIMIT,
  now = () => Date.now(),
  sendNotification = defaultSendNotification,
  loadDelivery = () => import('./delivery.js'),
} = {}) {
  const config = loadConfig(dir);
  const store = config ? createStore(dir, { maxSubscriptions, now }) : null;
  const putLimiter = createRateLimiter({
    max: rateLimit.max,
    globalMax: rateLimit.globalMax ?? rateLimit.max * 4,
    windowMs: rateLimit.windowMs,
  }, now);
  const deleteLimiter = createRateLimiter({
    max: rateLimit.deleteMax ?? rateLimit.max,
    globalMax: rateLimit.deleteGlobalMax ?? rateLimit.globalMax ?? rateLimit.max * 4,
    windowMs: rateLimit.windowMs,
  }, now);
  const testLimiter = createRateLimiter({
    max: rateLimit.testMax ?? 1,
    globalMax: rateLimit.testGlobalMax ?? rateLimit.testMax ?? 60,
    windowMs: rateLimit.testWindowMs ?? 60_000,
  }, now);
  let started = false;
  let stopped = false;
  let deliveryReady = false;
  let stopDelivery = null;

  async function send(subscription, payload, { ttl } = {}) {
    if (!config) throw Object.assign(new Error('Push is disabled'), { statusCode: 503 });
    const cleanSub = validateSubscription(subscription);
    if (!cleanSub) throw new Error('Invalid push subscription');
    const cleanPayload = validatePayload(payload);
    if (!cleanPayload) throw new Error('Invalid push payload');
    const resolvedTtl = ttl ?? (cleanPayload.kind === 'breaking' ? BREAKING_TTL_SECONDS : DAILY_TTL_SECONDS);
    return sendNotification(cleanSub, JSON.stringify(cleanPayload), {
      vapidDetails: {
        subject: config.origin,
        publicKey: config.publicKey,
        privateKey: config.privateKey,
      },
      TTL: resolvedTtl,
      timeout: SEND_TIMEOUT_MS,
    });
  }

  async function handleTest(request, response) {
    if (request.method !== 'POST') {
      return sendEmpty(response, 405, { Allow: 'POST' });
    }
    if (!config || !store || stopped || !deliveryReady) {
      return sendJson(response, 503, { error: 'Push test unavailable' });
    }
    if (!isSameOrigin(request, config.origin)) {
      return sendJson(response, 403, { error: 'Same-origin request required' });
    }
    const token = readBearerToken(request.headers.authorization);
    if (!token) {
      return sendJson(response, 401, { error: 'Valid bearer token required' }, { 'WWW-Authenticate': 'Bearer' });
    }

    const nonce = request.headers['x-meridian-test'];
    if (typeof nonce !== 'string' || !/^[0-9a-f]{32}$/.test(nonce)) {
      return sendJson(response, 400, { error: 'Invalid test nonce' });
    }
    const contentLength = Number(request.headers['content-length'] ?? 0);
    if (contentLength > 0) {
      request.resume();
      return sendJson(response, 400, { error: 'Test request must not include a body' });
    }
    const { tooLarge, text } = await readBody(request, 1);
    if (tooLarge || text.length > 0) {
      return sendJson(response, 400, { error: 'Test request must not include a body' });
    }

    const id = hashToken(token);
    let record;
    try {
      record = store.getById(id);
    } catch {
      return sendJson(response, 503, { error: 'Push test unavailable' });
    }
    if (!record) return sendJson(response, 404, { error: 'Push subscription not found' });
    if (record.prefs.paused) return sendJson(response, 409, { error: 'Push test unavailable for current settings' });
    if (!testLimiter.allow(id)) {
      return sendJson(response, 429, { error: 'Too many test requests' }, { 'Retry-After': String(testLimiter.retryAfter) });
    }

    const payload = {
      kind: 'test',
      title: 'Meridian test alert',
      body: 'This is a test alert.',
      tag: `meridian-test-${nonce}`,
      url: '/?mode=live#/watchlist',
    };
    try {
      const result = await send(record.subscription, payload, { ttl: 60 });
      const statusCode = result?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        try { store.remove(id, record.revision); } catch { /* CAS removal is best effort. */ }
        return sendJson(response, 410, { error: 'Push subscription expired' });
      }
      if (statusCode !== undefined && (statusCode < 200 || statusCode >= 300)) {
        return sendJson(response, 502, { error: 'Push provider unavailable' });
      }
      return sendEmpty(response, 202);
    } catch (error) {
      if (error?.statusCode === 404 || error?.statusCode === 410) {
        try { store.remove(id, record.revision); } catch { /* CAS removal is best effort. */ }
        return sendJson(response, 410, { error: 'Push subscription expired' });
      }
      if (error?.statusCode === 503) return sendJson(response, 503, { error: 'Push test unavailable' });
      return sendJson(response, 502, { error: 'Push provider unavailable' });
    }
  }

  async function handle(request, response) {
    const method = request.method;
    if (method === 'GET') {
      return sendJson(response, 200, {
        enabled: Boolean(config && deliveryReady),
        publicKey: config && deliveryReady ? config.publicKey : null,
      });
    }
    if (method !== 'PUT' && method !== 'DELETE') {
      return sendEmpty(response, 405, { Allow: 'GET, PUT, DELETE' });
    }
    if (!config || !store || stopped) {
      return sendJson(response, 503, { error: 'Push notifications are not enabled' });
    }
    if (method === 'PUT' && !deliveryReady) {
      return sendJson(response, 503, { error: 'Push notifications are not enabled' });
    }
    if (!isSameOrigin(request, config.origin)) {
      return sendJson(response, 403, { error: 'Same-origin request required' });
    }
    const token = readBearerToken(request.headers.authorization);
    if (!token) {
      return sendJson(response, 401, { error: 'Valid bearer token required' }, { 'WWW-Authenticate': 'Bearer' });
    }
    const id = hashToken(token);
    const limiter = method === 'DELETE' ? deleteLimiter : putLimiter;
    if (!limiter.allow(id)) {
      return sendJson(response, 429, { error: 'Too many requests' }, { 'Retry-After': String(limiter.retryAfter) });
    }

    if (method === 'DELETE') {
      const contentLength = Number(request.headers['content-length'] ?? 0);
      if (contentLength > 0) return sendJson(response, 400, { error: 'DELETE must not include a body' });
      const { tooLarge, text } = await readBody(request, 1);
      if (tooLarge || text.length > 0) return sendJson(response, 400, { error: 'DELETE must not include a body' });
      try {
        store.deleteById(id);
        return sendEmpty(response, 204);
      } catch {
        return sendJson(response, 503, { error: 'Push store unavailable' });
      }
    }

    const contentType = request.headers['content-type'];
    if (typeof contentType !== 'string' || !JSON_CONTENT_TYPE.test(contentType)) {
      return sendJson(response, 415, { error: 'Content-Type must be application/json' });
    }
    const declaredLength = Number(request.headers['content-length']);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      request.resume();
      return sendJson(response, 413, { error: 'Request body too large' });
    }
    const { tooLarge, text } = await readBody(request, MAX_BODY_BYTES);
    if (tooLarge) return sendJson(response, 413, { error: 'Request body too large' });

    let parsed;
    try { parsed = JSON.parse(text); } catch {
      return sendJson(response, 400, { error: 'Invalid JSON body' });
    }
    const record = validatePutBody(parsed);
    if (!record) return sendJson(response, 400, { error: 'Invalid push subscription or settings' });

    try {
      const result = store.upsert(id, record);
      if (result === 'cap') return sendJson(response, 507, { error: 'Subscription limit reached' });
      if (result === 'conflict') return sendJson(response, 409, { error: 'Endpoint is registered by another token' });
      if (result === 'changed') {
        try { stopDelivery?.wake?.(); } catch { /* Best-effort wake. */ }
      }
      return sendEmpty(response, 204);
    } catch {
      return sendJson(response, 503, { error: 'Push store unavailable' });
    }
  }

  function start() {
    if (!config || !store || started || stopped) return;
    started = true;
    const deliveryStore = { list: store.list, save: store.save, remove: store.remove };
    let pending;
    try {
      pending = Promise.resolve(loadDelivery());
    } catch {
      console.warn('Push delivery failed to start.');
      return;
    }
    pending.then((mod) => {
      if (stopped) return;
      if (typeof mod?.startDelivery !== 'function') {
        console.warn('Push delivery module has no startDelivery export.');
        return;
      }
      try {
        const stopFn = mod.startDelivery({ service, store: deliveryStore, send });
        if (typeof stopFn === 'function') {
          deliveryReady = true;
          if (stopped) stopFn();
          else stopDelivery = stopFn;
        } else {
          console.warn('Push delivery module did not provide a stop function.');
        }
      } catch {
        console.warn('Push delivery failed to start.');
      }
    }).catch((error) => {
      if (stopped) return;
      if (error?.code === 'ERR_MODULE_NOT_FOUND') {
        console.warn('Push delivery module is not installed; subscriptions are stored without delivery.');
      } else {
        console.warn('Push delivery failed to start.');
      }
    });
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    if (stopDelivery) {
      try { stopDelivery(); } catch { /* Best-effort shutdown. */ }
      stopDelivery = null;
    }
    store?.close();
  }

  return { handle, handleTest, start, stop };
}
