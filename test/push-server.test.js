import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createECDH, createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { generateVAPIDKeys } from 'web-push';
import { createApp } from '../server/app.js';
import { createNewsService } from '../server/news.js';
import { createPush } from '../server/push.js';
import { sources } from '../src/data/sources.js';

const execFileAsync = promisify(execFile);
const ORIGIN = 'https://meridian.example';
const CLI = fileURLToPath(new URL('../scripts/enable-push.mjs', import.meta.url));
const FCM = 'https://fcm.googleapis.com/fcm/send/example-token-123';
const MOZ = 'https://updates.push.services.mozilla.com/wpush/v2/example-token-456';
const APPLE = 'https://web.push.apple.com/example-token-789';
const readyDelivery = async () => ({ startDelivery: () => () => {} });

const makeToken = () => randomBytes(32).toString('base64url');
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
function makeKeys() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    p256dh: ecdh.getPublicKey().toString('base64url'),
    auth: randomBytes(16).toString('base64url'),
  };
}
const sampleBody = (overrides = {}) => ({
  subscription: { endpoint: FCM, keys: makeKeys() },
  prefs: { countries: ['iran'], subjects: ['conflict'], level: 'high', paused: false },
  breaking: true,
  daily: false,
  time: '08:00',
  zone: 'America/Chicago',
  ...overrides,
});

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'meridian-push-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeConfig(dir, config = { origin: ORIGIN, ...generateVAPIDKeys() }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(dir, 'config.json'), JSON.stringify(config), { mode: 0o600 });
  return config;
}

function fakeService() {
  return createNewsService({
    fetch: async (url) => {
      const source = sources.find((s) => s.feed === url);
      if (source?.format === 'geojson') return new Response('{"type":"FeatureCollection","features":[]}');
      return new Response('<rss><channel><title>Empty</title></channel></rss>');
    },
  });
}

async function startServer(t, push) {
  const root = tempDir(t);
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>Meridian</title>');
  const service = fakeService();
  const app = createApp({ service, push, root });
  t.after(() => app.shutdown());
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  return {
    app,
    service,
    base: `http://127.0.0.1:${app.server.address().port}`,
  };
}

async function putPush(base, token, body, { origin = ORIGIN, contentType = 'application/json; charset=utf-8', extraHeaders = {} } = {}) {
  const headers = { ...extraHeaders };
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  if (origin !== null) headers.Origin = origin;
  if (contentType !== null) headers['Content-Type'] = contentType;
  return fetch(`${base}/api/push`, {
    method: 'PUT',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function deletePush(base, token, { origin = ORIGIN, body, extraHeaders = {} } = {}) {
  const headers = { ...extraHeaders };
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  if (origin !== null) headers.Origin = origin;
  return fetch(`${base}/api/push`, { method: 'DELETE', headers, ...(body !== undefined && { body }) });
}

async function postPushTest(base, token, nonce, { origin = ORIGIN, extraHeaders = {}, body } = {}) {
  const headers = { ...extraHeaders };
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  if (origin !== null) headers.Origin = origin;
  if (nonce !== null) headers['X-Meridian-Test'] = nonce;
  return fetch(`${base}/api/push/test`, {
    method: 'POST',
    headers,
    ...(body !== undefined && { body }),
  });
}

test('disabled mode when keys are missing returns disabled status and refuses mutations', async (t) => {
  const dir = join(tempDir(t), 'missing-push');
  const push = createPush({ dir, service: fakeService() });
  const { base } = await startServer(t, push);

  const get = await fetch(`${base}/api/push`);
  assert.equal(get.status, 200);
  assert.equal(get.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await get.json(), { enabled: false, publicKey: null });

  assert.equal((await putPush(base, makeToken(), sampleBody())).status, 503);
  assert.equal((await deletePush(base, makeToken())).status, 503);
  const post = await fetch(`${base}/api/push`, { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, PUT, DELETE');
  assert.equal(existsSync(dir), false, 'disabled mode must not create push directory');

  push.stop();
  push.stop();
});

test('corrupt or invalid config.json falls back to disabled without throwing', async (t) => {
  const badConfigs = [
    '{not json',
    JSON.stringify({ origin: 'http://meridian.example', ...generateVAPIDKeys() }),
    JSON.stringify({ origin: `${ORIGIN}/path`, ...generateVAPIDKeys() }),
    JSON.stringify({ origin: `${ORIGIN}:8443`, ...generateVAPIDKeys() }),
    JSON.stringify({ origin: ORIGIN, publicKey: 'bad', privateKey: 'bad' }),
  ];
  for (const content of badConfigs) {
    const dir = tempDir(t);
    writeFileSync(join(dir, 'config.json'), content, { mode: 0o600 });
    const push = createPush({ dir, service: fakeService() });
    const { base } = await startServer(t, push);
    const res = await fetch(`${base}/api/push`);
    assert.deepEqual(await res.json(), { enabled: false, publicKey: null }, content);
  }
});

test('enable-push CLI validates args, writes 0700/0600 keys without printing secrets, and is idempotent', async (t) => {
  await assert.rejects(() => execFileAsync(process.execPath, [CLI]), (err) => err.code === 2);
  for (const bad of ['http://meridian.example', 'https://localhost', 'https://127.0.0.1', `${ORIGIN}/app`, `${ORIGIN}:8443`, 'https://u:p@meridian.example', `${ORIGIN}#h`, `${ORIGIN}?a=1`]) {
    await assert.rejects(() => execFileAsync(process.execPath, [CLI, join(tempDir(t), 'p'), bad]), (err) => err.code === 2, bad);
  }

  const target = join(tempDir(t), 'push');
  const first = await execFileAsync(process.execPath, [CLI, target, `${ORIGIN}/`]);
  const configPath = join(target, 'config.json');
  const cfg1 = JSON.parse(readFileSync(configPath, 'utf8'));
  assert.equal(cfg1.origin, ORIGIN);
  assert.equal(Buffer.from(cfg1.publicKey, 'base64url').length, 65);
  assert.equal(Buffer.from(cfg1.privateKey, 'base64url').length, 32);
  assert.equal(statSync(target).mode & 0o777, 0o700);
  assert.equal(statSync(configPath).mode & 0o777, 0o600);
  assert.equal(first.stdout.includes(cfg1.privateKey), false);
  assert.equal(first.stderr.includes(cfg1.privateKey), false);

  // Idempotent re-run preserves keys and prints no secrets.
  const second = await execFileAsync(process.execPath, [CLI, target, ORIGIN]);
  const cfg2 = JSON.parse(readFileSync(configPath, 'utf8'));
  assert.deepEqual(cfg2, cfg1);
  assert.equal(second.stdout.includes(cfg1.privateKey), false);
  assert.equal(second.stderr.includes(cfg1.privateKey), false);

  // Refuses origin change without overwriting.
  await assert.rejects(() => execFileAsync(process.execPath, [CLI, target, 'https://other.example']), (err) => err.code === 1);
  assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), cfg1);

  // Refuses symlink directory.
  const realDir = tempDir(t);
  const linkDir = join(tempDir(t), 'link');
  symlinkSync(realDir, linkDir);
  await assert.rejects(() => execFileAsync(process.execPath, [CLI, linkDir, ORIGIN]), (err) => err.code !== 0);

  // Invalid existing config.json error must not leak file contents.
  const badDir = tempDir(t);
  const sentinel = 'SUPER_SECRET_SENTINEL_12345';
  writeFileSync(join(badDir, 'config.json'), `{not-json ${sentinel}`, { mode: 0o600 });
  await assert.rejects(
    () => execFileAsync(process.execPath, [CLI, badDir, ORIGIN]),
    (err) => err.code === 1 && !err.stderr.includes(sentinel) && !err.stdout.includes(sentinel),
  );
});

test('GET /api/push returns publicKey only and mutations enforce strict origin, auth, content-type, and size limits', async (t) => {
  const dir = tempDir(t);
  const cfg = writeConfig(dir);
  const push = createPush({ dir, service: fakeService(), loadDelivery: readyDelivery });
  const { base } = await startServer(t, push);

  const get = await fetch(`${base}/api/push`);
  assert.equal(get.status, 200);
  const data = await get.json();
  assert.deepEqual(data, { enabled: true, publicKey: cfg.publicKey });
  assert.equal(JSON.stringify(data).includes(cfg.privateKey), false);

  const token = makeToken();
  const body = sampleBody();
  assert.equal((await putPush(base, token, body, { origin: null })).status, 403);
  assert.equal((await putPush(base, token, body, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await putPush(base, token, body, { extraHeaders: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await deletePush(base, token, { origin: null })).status, 403);
  assert.equal((await deletePush(base, token, { origin: 'https://evil.example' })).status, 403);

  for (const badAuth of [null, 'short', randomBytes(31).toString('base64url'), randomBytes(33).toString('base64url'), `${'a'.repeat(42)}=`]) {
    const res = await putPush(base, badAuth, body);
    assert.equal(res.status, 401, String(badAuth));
    assert.equal(res.headers.get('www-authenticate'), 'Bearer');
    assert.equal((await deletePush(base, badAuth)).status, 401);
  }
  const basic = await fetch(`${base}/api/push`, {
    method: 'PUT',
    headers: { Origin: ORIGIN, Authorization: `Basic ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(basic.status, 401);

  assert.equal((await putPush(base, token, body, { contentType: 'text/plain' })).status, 415);
  assert.equal((await putPush(base, token, body, { contentType: null })).status, 415);
  assert.equal((await putPush(base, token, 'x'.repeat(20 * 1024))).status, 413);
});

test('PUT validates all fields and enforces exact HTTPS push provider hosts and path prefixes', async (t) => {
  const dir = tempDir(t);
  writeConfig(dir);
  const push = createPush({ dir, service: fakeService(), loadDelivery: readyDelivery, rateLimit: { max: 200, globalMax: 400, windowMs: 60e3 } });
  const { base } = await startServer(t, push);
  const token = makeToken();

  // Valid providers.
  for (const endpoint of [FCM, 'https://fcm.googleapis.com/wp/abc', 'https://updates.push.services.mozilla.com/wpush/v1/abc', MOZ, APPLE]) {
    assert.equal((await putPush(base, token, sampleBody({ subscription: { endpoint, keys: makeKeys() } }))).status, 204, endpoint);
  }

  // Paused or empty rules are accepted (delivery suspends sends).
  assert.equal((await putPush(base, token, sampleBody({ prefs: { countries: [], subjects: [], level: 'all', paused: true } }))).status, 204);

  const badEndpoints = [
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://evil.example/fcm/send/abc',
    'https://sub.fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com/other/abc',
    'https://fcm.googleapis.com/fcm/send/',
    'https://fcm.googleapis.com:8443/fcm/send/abc',
    'https://fcm.googleapis.com:443/fcm/send/abc',
    'https://user:pass@fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com/fcm/send/abc#frag',
    'https://fcm.googleapis.com/fcm/send/abc#',
    'https://fcm.googleapis.com/fcm/send/abc?x=1',
    'https://fcm.googleapis.com/fcm/send/abc?',
    'https://fcm.googleapis.com/fcm/send/a/../b',
    'https://fcm.googleapis.com/fcm/send/a%2e%2e/b',
    'https://fcm.googleapis.com/fcm/send/a%2E/b',
    'https://fcm.googleapis.com/fcm/send/a%2fb',
    'https://fcm.googleapis.com/fcm/send/a//b',
    'https://web.push.apple.com/',
    'https://updates.push.services.mozilla.com/wpush/v9/abc',
    'https://wns2-bl2p.notify.windows.com/w/?token=abc',
    'https://127.0.0.1/fcm/send/abc',
  ];
  for (const endpoint of badEndpoints) {
    assert.equal((await putPush(base, token, sampleBody({ subscription: { endpoint, keys: makeKeys() } }))).status, 400, endpoint);
  }

  const offCurveKey = Buffer.concat([Buffer.from([0x04]), Buffer.alloc(64, 0)]).toString('base64url');
  const badBodies = [
    '{not json',
    [],
    sampleBody({ extra: true }),
    sampleBody({ breaking: false, daily: false }),
    sampleBody({ breaking: 'yes' }),
    sampleBody({ daily: 1 }),
    sampleBody({ time: '24:00' }),
    sampleBody({ time: '8:00' }),
    sampleBody({ time: '08:60' }),
    sampleBody({ time: 800 }),
    sampleBody({ zone: 'Mars/Olympus' }),
    sampleBody({ zone: '' }),
    sampleBody({ zone: 'America/Chicago\n' }),
    sampleBody({ prefs: { countries: ['not-a-country'], subjects: [], level: 'high', paused: false } }),
    sampleBody({ prefs: { countries: ['iran', 'iran'], subjects: [], level: 'high', paused: false } }),
    sampleBody({ prefs: { countries: [], subjects: ['bogus'], level: 'high', paused: false } }),
    sampleBody({ prefs: { countries: [], subjects: [], level: 'critical', paused: false } }),
    sampleBody({ prefs: { countries: [], subjects: [], level: 'high', paused: 'false' } }),
    sampleBody({ prefs: { countries: [], subjects: [], level: 'high', paused: false, extra: true } }),
    sampleBody({ subscription: { endpoint: FCM, keys: { p256dh: randomBytes(32).toString('base64url'), auth: randomBytes(16).toString('base64url') } } }),
    sampleBody({ subscription: { endpoint: FCM, keys: { p256dh: offCurveKey, auth: randomBytes(16).toString('base64url') } } }),
    sampleBody({ subscription: { endpoint: FCM, keys: { p256dh: makeKeys().p256dh, auth: randomBytes(15).toString('base64url') } } }),
    sampleBody({ subscription: { endpoint: FCM, keys: { p256dh: `${makeKeys().p256dh}=`, auth: randomBytes(16).toString('base64url') } } }),
  ];
  for (const body of badBodies) {
    assert.equal((await putPush(base, token, body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await deletePush(base, token, { body: '{}' })).status, 400);
});

test('POST test alert targets only the requesting device with fixed payload and safe failures', async (t) => {
  const dir = tempDir(t);
  writeConfig(dir);
  let clock = 1_700_000_000_000;
  const calls = [];
  const push = createPush({
    dir,
    service: fakeService(),
    now: () => clock,
    loadDelivery: readyDelivery,
    sendNotification: async (subscription, payload, options) => {
      calls.push({ subscription, payload: JSON.parse(payload), options });
      return { statusCode: 201 };
    },
  });
  const { base } = await startServer(t, push);
  await new Promise(setImmediate);

  const tokenA = makeToken();
  const tokenB = makeToken();
  assert.equal((await postPushTest(base, tokenA, 'a'.repeat(32))).status, 404);

  assert.equal((await putPush(base, tokenA, sampleBody())).status, 204);
  assert.equal((await putPush(base, tokenB, sampleBody({ subscription: { endpoint: MOZ, keys: makeKeys() } }))).status, 204);

  const emptyToken = makeToken();
  assert.equal((await putPush(base, emptyToken, sampleBody({
    subscription: { endpoint: APPLE, keys: makeKeys() },
    prefs: { countries: [], subjects: [], level: 'all', paused: false },
  }))).status, 204);

  assert.equal((await postPushTest(base, tokenA, null, { origin: null })).status, 403);
  assert.equal((await postPushTest(base, null, 'a'.repeat(32))).status, 401);
  for (const nonce of ['', 'A'.repeat(32), 'a'.repeat(31), 'a'.repeat(33), 'g'.repeat(32), 'a'.repeat(32) + '=']) {
    assert.equal((await postPushTest(base, tokenA, nonce)).status, 400, nonce);
  }
  assert.equal((await postPushTest(base, tokenA, 'a'.repeat(32), { body: JSON.stringify({ target: 'other', text: 'secret' }) })).status, 400);

  const nonce = 'b'.repeat(32);
  const accepted = await postPushTest(base, tokenA, nonce);
  assert.equal(accepted.status, 202);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].subscription.endpoint, FCM);
  assert.deepEqual(calls[0].payload, {
    kind: 'test',
    title: 'Meridian test alert',
    body: 'This is a test alert.',
    tag: `meridian-test-${nonce}`,
    url: '/?mode=live#/watchlist',
  });
  assert.equal(calls[0].options.TTL, 60);

  const cooldown = await postPushTest(base, tokenA, 'c'.repeat(32));
  assert.equal(cooldown.status, 429);
  assert.equal(cooldown.headers.get('retry-after'), '60');
  assert.equal((await postPushTest(base, tokenB, 'd'.repeat(32))).status, 202);
  assert.equal((await deletePush(base, tokenB)).status, 204, 'DELETE is independent of test cooldown');
  assert.equal((await postPushTest(base, emptyToken, 'f'.repeat(32))).status, 202, 'manual test allows empty watch rules');

  clock += 60_000;
  assert.equal((await postPushTest(base, tokenA, 'e'.repeat(32))).status, 202);
});

test('POST test alert blocks paused devices and maps provider and store failures safely', async (t) => {
  const dir = tempDir(t);
  writeConfig(dir);
  let outcome = 'ok';
  let clock = 1_700_000_000_000;
  const push = createPush({
    dir,
    service: fakeService(),
    now: () => clock,
    loadDelivery: readyDelivery,
    sendNotification: async () => {
      if (outcome === 'gone') throw Object.assign(new Error('Gone'), { statusCode: 410 });
      if (outcome === 'missing') throw Object.assign(new Error('Missing'), { statusCode: 404 });
      if (outcome === 'unavailable') throw Object.assign(new Error('Unavailable'), { statusCode: 503 });
      return { statusCode: 201 };
    },
  });
  const { base } = await startServer(t, push);
  await new Promise(setImmediate);

  const token = makeToken();
  const pausedBody = sampleBody({
    subscription: { endpoint: MOZ, keys: makeKeys() },
    prefs: { countries: [], subjects: [], level: 'all', paused: true },
  });
  assert.equal((await putPush(base, token, pausedBody)).status, 204);
  assert.equal((await postPushTest(base, token, '1'.repeat(32))).status, 409);

  const liveToken = makeToken();
  assert.equal((await putPush(base, liveToken, sampleBody())).status, 204);

  outcome = 'gone';
  assert.equal((await postPushTest(base, liveToken, '2'.repeat(32))).status, 410);
  assert.equal((await postPushTest(base, liveToken, '3'.repeat(32))).status, 404);
  clock += 60_000;

  outcome = 'missing';
  assert.equal((await putPush(base, liveToken, sampleBody())).status, 204);
  assert.equal((await postPushTest(base, liveToken, '4'.repeat(32))).status, 410);
  clock += 60_000;

  outcome = 'unavailable';
  assert.equal((await putPush(base, liveToken, sampleBody())).status, 204);
  assert.equal((await postPushTest(base, liveToken, '5'.repeat(32))).status, 503);
  clock += 60_000;

  outcome = 'ok';
  assert.equal((await putPush(base, liveToken, sampleBody())).status, 204);
  assert.equal((await postPushTest(base, liveToken, '6'.repeat(32))).status, 202);
});

test('POST test 410 does not remove a concurrently updated registration', async (t) => {
  const dir = tempDir(t);
  writeConfig(dir);
  let base;
  let raceBase;
  let capturedStore;
  const token = makeToken();
  const push = createPush({
    dir,
    service: fakeService(),
    loadDelivery: async () => ({
      startDelivery(args) {
        capturedStore = args.store;
        return () => {};
      },
    }),
    sendNotification: async () => {
      await putPush(raceBase, token, sampleBody({ time: '11:00' }));
      throw Object.assign(new Error('Gone'), { statusCode: 410 });
    },
  });
  const server = await startServer(t, push);
  base = server.base;
  raceBase = server.base;
  await new Promise(setImmediate);
  assert.equal((await putPush(base, token, sampleBody())).status, 204);
  assert.equal((await postPushTest(base, token, '7'.repeat(32))).status, 410);
  const [row] = capturedStore.list();
  assert.equal(row.revision, 2);
  assert.equal(row.time, '11:00');
});

test('store hashes tokens, preserves state on identical PUT, resets createdAt/state and wakes on change, enforces CAS and isolation', async (t) => {
  const dir = tempDir(t);
  writeConfig(dir);
  let clock = 1_700_000_000_000;
  let captured = null;
  let wakes = 0;
  const loadDelivery = async () => ({
    startDelivery(args) {
      captured = args;
      const stop = () => { captured.stopped = true; };
      stop.wake = () => { wakes += 1; };
      return stop;
    },
  });
  const push = createPush({ dir, service: fakeService(), now: () => clock, loadDelivery });
  const { base } = await startServer(t, push);
  await new Promise(setImmediate);
  assert.ok(captured, 'delivery started on listening');

  const tokenA = makeToken();
  const tokenB = makeToken();
  const idA = sha256(tokenA);
  const idB = sha256(tokenB);
  const bodyA = sampleBody();
  const bodyB = sampleBody({ subscription: { endpoint: MOZ, keys: makeKeys() }, time: '09:30' });

  assert.equal((await putPush(base, tokenA, bodyA)).status, 204);
  assert.equal(wakes, 1, 'initial PUT wakes delivery');
  assert.equal(statSync(dir).mode & 0o777, 0o700);
  assert.equal(statSync(join(dir, 'push.sqlite')).mode & 0o777, 0o600);

  // Raw token never stored in SQLite.
  const db = new DatabaseSync(join(dir, 'push.sqlite'));
  const rawDump = JSON.stringify(db.prepare('SELECT * FROM subscriptions').all());
  db.close();
  assert.equal(rawDump.includes(tokenA), false);

  const [row1] = captured.store.list();
  assert.equal(row1.id, idA);
  assert.equal(row1.revision, 1);
  assert.equal(row1.createdAt, 1_700_000_000_000);
  assert.equal(row1.state, null);

  // Compare-and-set save.
  assert.equal(captured.store.save(idA, 1, { cursor: 'v1' }), true);
  assert.equal(captured.store.save(idA, 99, { cursor: 'stale' }), false);

  // Identical PUT keeps revision, createdAt, and state unchanged and does not wake.
  clock += 60_000;
  assert.equal((await putPush(base, tokenA, bodyA)).status, 204);
  assert.equal(wakes, 1, 'identical PUT does not wake delivery');
  const [row2] = captured.store.list();
  assert.equal(row2.revision, 1);
  assert.equal(row2.createdAt, row1.createdAt);
  assert.deepEqual(row2.state, { cursor: 'v1' });
  assert.equal(captured.store.save(idA, 1, { cursor: 'v2' }), true, 'in-flight save still matches unchanged revision');

  // Same endpoint registered by a different token is rejected with 409.
  assert.equal((await putPush(base, tokenB, sampleBody({ subscription: { endpoint: FCM, keys: makeKeys() } }))).status, 409);

  // Changed PUT increments revision, resets createdAt and state, and wakes delivery.
  clock += 60_000;
  assert.equal((await putPush(base, tokenA, { ...bodyA, time: '10:00' })).status, 204);
  assert.equal(wakes, 2, 'changed PUT wakes delivery');
  const [row3] = captured.store.list();
  assert.equal(row3.revision, 2);
  assert.equal(row3.createdAt, clock);
  assert.equal(row3.state, null);

  // Device B cannot overwrite or delete Device A.
  assert.equal((await putPush(base, tokenB, bodyB)).status, 204);
  assert.equal(wakes, 3);
  assert.equal(captured.store.list().length, 2);
  assert.equal((await deletePush(base, tokenB)).status, 204);
  assert.equal((await deletePush(base, tokenB)).status, 204, 'DELETE is idempotent');
  assert.deepEqual(captured.store.list().map((r) => r.id), [idA]);

  // Guarded remove.
  assert.equal(captured.store.remove(idA, 1), false);
  assert.equal(captured.store.list().length, 1);
  assert.equal(captured.store.remove(idA, 2), true);
  assert.equal(captured.store.list().length, 0);

  // Once Device A is removed, Device B can register that endpoint.
  assert.equal((await putPush(base, tokenB, sampleBody({ subscription: { endpoint: FCM, keys: makeKeys() } }))).status, 204);

  // Unused idB referenced check.
  assert.notEqual(idA, idB);

  push.stop();
  assert.equal(captured.stopped, true);
});

test('subscription cap, per-token plus global PUT rate limits, and separate DELETE budget work behind loopback proxy', async (t) => {
  const dir = tempDir(t);
  writeConfig(dir);
  const push = createPush({
    dir,
    service: fakeService(),
    loadDelivery: readyDelivery,
    maxSubscriptions: 2,
    rateLimit: { max: 2, globalMax: 4, deleteMax: 2, deleteGlobalMax: 4, windowMs: 60e3 },
  });
  const { base } = await startServer(t, push);

  const t1 = makeToken();
  const t2 = makeToken();
  const t3 = makeToken();
  const s1 = sampleBody({ subscription: { endpoint: FCM, keys: makeKeys() } });
  const s2 = sampleBody({ subscription: { endpoint: MOZ, keys: makeKeys() } });
  const s3 = sampleBody({ subscription: { endpoint: APPLE, keys: makeKeys() } });

  assert.equal((await putPush(base, t1, s1)).status, 204);
  assert.equal((await putPush(base, t2, s2)).status, 204);
  assert.equal((await putPush(base, t3, s3)).status, 507);
  // Existing device t1 can still upsert (2nd PUT for t1, 4th global PUT).
  assert.equal((await putPush(base, t1, { ...s1, time: '12:00' })).status, 204);
  // t1 is now per-token rate limited; t2 still hits global cap.
  const limited = await putPush(base, t1, s1);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '60');
  assert.equal((await putPush(base, t2, s2)).status, 429);
  // DELETE has its own budget so users can still unsubscribe when PUT is exhausted.
  assert.equal((await deletePush(base, t1)).status, 204);
  assert.equal((await deletePush(base, t2)).status, 204);
});

test('send uses web-push sendNotification with VAPID origin, TTL, timeout and propagates statusCode', async (t) => {
  const dir = tempDir(t);
  const cfg = writeConfig(dir);
  const calls = [];
  const sendNotification = async (subscription, payload, options) => {
    calls.push({ subscription, payload, options });
    if (calls.length === 2) {
      throw Object.assign(new Error('Gone'), { statusCode: 410 });
    }
    return { statusCode: 201 };
  };
  let delivery = null;
  const push = createPush({
    dir,
    service: fakeService(),
    sendNotification,
    loadDelivery: async () => ({ startDelivery(args) { delivery = args; return () => {}; } }),
  });
  await startServer(t, push);
  await new Promise(setImmediate);

  const sub = { endpoint: FCM, keys: makeKeys() };
  const payload = { kind: 'breaking', title: 'Alert', body: 'Details', tag: 't1', url: '/#/story/live-1' };
  await delivery.send(sub, payload);
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0].payload), payload);
  assert.deepEqual(calls[0].options.vapidDetails, { subject: ORIGIN, publicKey: cfg.publicKey, privateKey: cfg.privateKey });
  assert.ok(calls[0].options.TTL > 0 && calls[0].options.timeout > 0);

  await assert.rejects(() => delivery.send(sub, { ...payload, kind: 'daily' }), (err) => err.statusCode === 410);
  await assert.rejects(() => delivery.send({ endpoint: 'https://evil.example/x', keys: makeKeys() }, payload));
  await assert.rejects(() => delivery.send(sub, { ...payload, kind: 'other' }));
  await assert.rejects(() => delivery.send(sub, { ...payload, title: 123 }));
});

test('stop before dynamic delivery import resolves does not start delivery', async (t) => {
  const dir = tempDir(t);
  writeConfig(dir);
  let resolveImport;
  let started = false;
  const push = createPush({
    dir,
    service: fakeService(),
    loadDelivery: () => new Promise((resolve) => {
      resolveImport = () => resolve({ startDelivery() { started = true; return () => {}; } });
    }),
  });
  push.start();
  push.stop();
  resolveImport();
  await new Promise(setImmediate);
  assert.equal(started, false);
});

test('missing delivery.js fails closed for GET and PUT while keeping DELETE available', async (t) => {
  const dir = tempDir(t);
  writeConfig(dir);
  // Seed a subscription from an earlier working run.
  let seedStore = null;
  const seedPush = createPush({
    dir,
    service: fakeService(),
    loadDelivery: async () => ({ startDelivery(args) { seedStore = args.store; return () => {}; } }),
  });
  const seed = await startServer(t, seedPush);
  const token = makeToken();
  assert.equal((await putPush(seed.base, token, sampleBody())).status, 204);
  assert.equal(seedStore.list().length, 1);
  seed.app.shutdown();

  // Restart with missing delivery.js.
  const push = createPush({
    dir,
    service: fakeService(),
    loadDelivery: () => Promise.reject(Object.assign(new Error('not found'), { code: 'ERR_MODULE_NOT_FOUND' })),
  });
  const { base } = await startServer(t, push);
  const get = await fetch(`${base}/api/push`);
  assert.equal(get.status, 200);
  assert.deepEqual(await get.json(), { enabled: false, publicKey: null });
  assert.equal((await putPush(base, makeToken(), sampleBody())).status, 503);
  assert.equal((await deletePush(base, token)).status, 204);
  push.stop();

  // Verify the subscription was actually deleted.
  let checkStore = null;
  const checkPush = createPush({
    dir,
    service: fakeService(),
    loadDelivery: async () => ({ startDelivery(args) { checkStore = args.store; return () => {}; } }),
  });
  await startServer(t, checkPush);
  await new Promise(setImmediate);
  assert.equal(checkStore.list().length, 0);
});
