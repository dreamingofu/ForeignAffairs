import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';
import {
  DEFAULT_TIME,
  PUSH_STORAGE_KEY,
  base64UrlToBytes,
  buildPushPayload,
  cancelPendingPushTestAlerts,
  checkPushAvailability,
  generateToken,
  isValidTime,
  isValidZone,
  normalizePushConfig,
  parseDailyRoute,
  readPushConfig,
  removePushDevice,
  retryPendingPush,
  savePushPreference,
  sendPushTestAlert,
  subscribePushConfig,
  syncPushIfActive,
  writePushConfig,
} from '../src/watch/push-client.js';

function fakeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    _map: map,
  };
}

function throwingStorage() {
  return {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); },
    removeItem() { throw new Error('SecurityError'); },
  };
}

const sampleSub = {
  endpoint: 'https://push.example.test/sub/abc',
  keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
  toJSON() {
    return { endpoint: this.endpoint, keys: this.keys };
  },
};

const samplePrefs = {
  countries: ['india'],
  subjects: ['sanctions'],
  level: 'high',
  paused: false,
  desktop: true,
};

test('token generation produces 43-char base64url strings from 32 random bytes', () => {
  const t1 = generateToken(webcrypto);
  const t2 = generateToken(webcrypto);
  assert.equal(t1.length, 43);
  assert.match(t1, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(t1, t2);
  assert.equal(base64UrlToBytes(t1).length, 32);
});

test('push config validates time, zone, flags and token strictly and resists blocked storage', () => {
  assert.equal(PUSH_STORAGE_KEY, 'meridian.push.v1');
  assert.equal(isValidTime('08:00'), true);
  assert.equal(isValidTime('23:59'), true);
  assert.equal(isValidTime('24:00'), false);
  assert.equal(isValidTime('8:00'), false);
  assert.equal(isValidZone('America/Chicago'), true);
  assert.equal(isValidZone('Not/AZone'), false);

  const clean = normalizePushConfig({
    token: 'short-invalid',
    breaking: 'true',
    daily: true,
    time: '99:99',
    zone: 'Fake/Zone',
  });
  assert.equal(clean.token, '');
  assert.equal(clean.breaking, false);
  assert.equal(clean.daily, true);
  assert.equal(clean.time, DEFAULT_TIME);
  assert.equal(isValidZone(clean.zone), true);

  const storage = fakeStorage();
  const validToken = generateToken(webcrypto);
  const saved = writePushConfig({ token: validToken, breaking: true, daily: false, time: '07:30', zone: 'America/Chicago' }, storage);
  assert.deepEqual(readPushConfig(storage), saved);
  assert.equal(readPushConfig(fakeStorage({ [PUSH_STORAGE_KEY]: '{bad' })).token, '');
  assert.equal(readPushConfig(throwingStorage()).breaking, false);
  assert.doesNotThrow(() => writePushConfig(saved, throwingStorage()));
});

test('buildPushPayload emits exact contract without desktop flag', () => {
  const payload = buildPushPayload({
    subscription: sampleSub,
    prefs: samplePrefs,
    config: { breaking: true, daily: true, time: '06:45', zone: 'America/Chicago' },
  });
  assert.deepEqual(payload, {
    subscription: { endpoint: sampleSub.endpoint, keys: sampleSub.keys },
    prefs: { countries: ['india'], subjects: ['sanctions'], level: 'high', paused: false },
    breaking: true,
    daily: true,
    time: '06:45',
    zone: 'America/Chicago',
  });
  assert.equal('desktop' in payload.prefs, false);
});

test('parseDailyRoute handles #/daily, bounds #/daily/<epoch_ms> and rejects invalid values', () => {
  const now = Date.UTC(2026, 11, 29, 22, 0, 0);
  const validTs = now - 3600e3;
  assert.deepEqual(parseDailyRoute('#/daily', now), { open: true, now: null });
  assert.deepEqual(parseDailyRoute(`#/daily/${validTs}`, now), { open: true, now: validTs });
  // Rejects ancient, far-future, negative and non-numeric timestamps.
  assert.deepEqual(parseDailyRoute('#/daily/1000', now), { open: true, now: null });
  assert.deepEqual(parseDailyRoute(`#/daily/${now + 7 * 86400e3}`, now), { open: true, now: null });
  assert.deepEqual(parseDailyRoute('#/daily/not-a-time', now), { open: true, now: null });
  assert.deepEqual(parseDailyRoute('#/daily/-5', now), { open: true, now: null });
  assert.deepEqual(parseDailyRoute('#/watchlist', now), { open: false, now: null });
  assert.deepEqual(parseDailyRoute('#/story/live-1', now), { open: false, now: null });
});

test('checkPushAvailability reports offline, unsupported, disabled and enabled states', async () => {
  const baseNav = {
    onLine: true,
    serviceWorker: { register: async () => ({}) },
  };
  const baseNotif = { permission: 'default' };
  const fakeWindowPush = () => ({});

  const offline = await checkPushAvailability({
    navigatorObj: { ...baseNav, onLine: false },
    NotificationCtor: baseNotif,
    PushManagerCtor: fakeWindowPush,
    isSecureContext: true,
    fetchFn: async () => { throw new Error('should not fetch offline'); },
  });
  assert.equal(offline.available, false);
  assert.equal(offline.reason, 'offline');

  const unsupported = await checkPushAvailability({
    navigatorObj: { onLine: true },
    NotificationCtor: undefined,
    PushManagerCtor: undefined,
    isSecureContext: true,
    fetchFn: async () => { throw new Error('should not fetch unsupported'); },
  });
  assert.equal(unsupported.available, false);
  assert.equal(unsupported.reason, 'unsupported');

  const disabled = await checkPushAvailability({
    navigatorObj: baseNav,
    NotificationCtor: baseNotif,
    PushManagerCtor: fakeWindowPush,
    isSecureContext: true,
    fetchFn: async () => ({ ok: true, status: 200, json: async () => ({ enabled: false, publicKey: null }) }),
  });
  assert.equal(disabled.available, false);
  assert.equal(disabled.reason, 'disabled');

  const pubKey = generateToken(webcrypto);
  const enabled = await checkPushAvailability({
    navigatorObj: baseNav,
    NotificationCtor: baseNotif,
    PushManagerCtor: fakeWindowPush,
    isSecureContext: true,
    fetchFn: async () => ({ ok: true, status: 200, json: async () => ({ enabled: true, publicKey: pubKey }) }),
  });
  assert.equal(enabled.available, true);
  assert.equal(enabled.publicKey, pubKey);
});

test('manual test alert posts only to the current opted-in device with a one-use random id', async () => {
  const storage = fakeStorage();
  const token = generateToken(webcrypto);
  writePushConfig({ token, breaking: true, daily: true, syncedAt: 1234 }, storage);
  const listeners = new Map();
  const serviceWorker = {
    async getRegistration() { return { pushManager: { async getSubscription() { return sampleSub; } } }; },
    addEventListener(type, listener) { listeners.set(type, listener); },
    removeEventListener(type, listener) { if (listeners.get(type) === listener) listeners.delete(type); },
  };
  const requests = [];
  const confirmations = [];
  const cryptoObj = {
    getRandomValues(bytes) {
      bytes.set(Array.from({ length: bytes.length }, (_, i) => i));
      return bytes;
    },
  };
  const result = await sendPushTestAlert({
    prefs: { countries: [], subjects: [], paused: false },
    storage,
    navigatorObj: { onLine: true, serviceWorker },
    NotificationCtor: { permission: 'granted' },
    fetchFn: async (url, init) => {
      requests.push({ url, init });
      return { status: 202, ok: true, headers: { get() { return null; } } };
    },
    cryptoObj,
    ackTimeoutMs: 25,
    onAcknowledged: (id) => confirmations.push(id),
  });
  assert.equal(result.accepted, true);
  assert.equal(result.acknowledged, false);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/push/test');
  assert.equal(requests[0].init.method, 'POST');
  assert.equal(requests[0].init.mode, 'same-origin');
  assert.equal(requests[0].init.credentials, 'same-origin');
  assert.equal(Object.hasOwn(requests[0].init, 'body'), false);
  assert.equal(requests[0].init.headers.Authorization, `Bearer ${token}`);
  assert.equal(requests[0].init.headers['X-Meridian-Test'], '000102030405060708090a0b0c0d0e0f');

  // A late acknowledgement updates the outcome once and releases its listener.
  listeners.get('message')({ data: { type: 'meridian-test-shown', id: '000102030405060708090a0b0c0d0e0f' } });
  listeners.get('message')?.({ data: { type: 'meridian-test-shown', id: '000102030405060708090a0b0c0d0e0f' } });
  assert.deepEqual(confirmations, ['000102030405060708090a0b0c0d0e0f']);
  assert.equal(listeners.has('message'), false);
});

test('accepted test without a browser receipt reports the receipt timeout', async () => {
  const storage = fakeStorage();
  writePushConfig({ token: generateToken(webcrypto), breaking: true, syncedAt: 1234 }, storage);
  let timedOut = false;
  const result = await sendPushTestAlert({
    prefs: { countries: [], subjects: [], paused: false },
    storage,
    navigatorObj: {
      onLine: true,
      serviceWorker: {
        async getRegistration() { return { pushManager: { async getSubscription() { return sampleSub; } } }; },
        addEventListener() {},
        removeEventListener() {},
      },
    },
    NotificationCtor: { permission: 'granted' },
    cryptoObj: webcrypto,
    fetchFn: async () => ({ status: 202, ok: true, headers: { get() { return null; } } }),
    ackTimeoutMs: 5,
    onAcknowledgementTimeout: () => { timedOut = true; },
  });
  assert.equal(result.accepted, true);
  assert.equal(result.acknowledged, false);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(timedOut, true);
});

test('settings changes can cancel pending acknowledgements so stale tests stay quiet', async () => {
  const storage = fakeStorage();
  writePushConfig({ token: generateToken(webcrypto), breaking: true, syncedAt: 1234 }, storage);
  const listeners = new Map();
  let acknowledged = false;
  const serviceWorker = {
    async getRegistration() { return { pushManager: { async getSubscription() { return sampleSub; } } }; },
    addEventListener(type, listener) { listeners.set(type, listener); },
    removeEventListener(type, listener) { if (listeners.get(type) === listener) listeners.delete(type); },
  };
  await sendPushTestAlert({
    prefs: { countries: [], subjects: [], paused: false },
    storage,
    navigatorObj: { onLine: true, serviceWorker },
    NotificationCtor: { permission: 'granted' },
    cryptoObj: { getRandomValues(bytes) { bytes.fill(3); return bytes; } },
    fetchFn: async () => ({ status: 202, ok: true, headers: { get() { return null; } } }),
    ackTimeoutMs: 500,
    onAcknowledged: () => { acknowledged = true; },
  });
  assert.equal(listeners.has('message'), true);
  cancelPendingPushTestAlerts();
  assert.equal(listeners.has('message'), false);
  assert.equal(acknowledged, false);
});

test('manual test alert acknowledges a service-worker display before the HTTP response', async () => {
  const storage = fakeStorage();
  writePushConfig({ token: generateToken(webcrypto), breaking: true, syncedAt: 1234 }, storage);
  let listener;
  const serviceWorker = {
    async getRegistration() { return { pushManager: { async getSubscription() { return sampleSub; } } }; },
    addEventListener(_type, fn) { listener = fn; },
    removeEventListener() { listener = null; },
  };
  let releaseResponse;
  const responseGate = new Promise((resolve) => { releaseResponse = resolve; });
  let acknowledged = false;
  const request = sendPushTestAlert({
    prefs: { countries: [], subjects: [], paused: false },
    storage,
    navigatorObj: { onLine: true, serviceWorker },
    NotificationCtor: { permission: 'granted' },
    cryptoObj: { getRandomValues(bytes) { bytes.fill(9); return bytes; } },
    fetchFn: async () => {
      listener({ data: { type: 'meridian-test-shown', id: '09'.repeat(16) } });
      await responseGate;
      return { status: 202, ok: true, headers: { get() { return null; } } };
    },
    ackTimeoutMs: 25,
    onAcknowledged: () => { acknowledged = true; },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(acknowledged, true);
  releaseResponse();
  const result = await request;
  assert.equal(result.accepted, true);
  assert.equal(result.acknowledged, true);
});

test('a browser display receipt is retained when the provider response fails', async () => {
  const storage = fakeStorage();
  writePushConfig({ token: generateToken(webcrypto), daily: true, syncedAt: 1234 }, storage);
  let listener;
  const serviceWorker = {
    async getRegistration() { return { pushManager: { async getSubscription() { return sampleSub; } } }; },
    addEventListener(_type, fn) { listener = fn; },
    removeEventListener() { listener = null; },
  };
  const result = await sendPushTestAlert({
    prefs: { countries: [], subjects: [], paused: false },
    storage,
    navigatorObj: { onLine: true, serviceWorker },
    NotificationCtor: { permission: 'granted' },
    cryptoObj: { getRandomValues(bytes) { bytes.fill(5); return bytes; } },
    fetchFn: async () => {
      listener({ data: { type: 'meridian-test-shown', id: '05'.repeat(16) } });
      return { status: 503, ok: false, headers: { get() { return null; } } };
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.acknowledged, true);
  assert.match(result.message, /temporarily unavailable/i);
});

test('manual test alert updates an existing registration and waits for the updated worker without resubscribing', async () => {
  const storage = fakeStorage();
  writePushConfig({ token: generateToken(webcrypto), daily: true, syncedAt: 1234 }, storage);
  let activationListener;
  let updates = 0;
  let subscribeCalls = 0;
  const installing = {
    state: 'installing',
    addEventListener(_type, fn) { activationListener = fn; },
    removeEventListener() { activationListener = null; },
  };
  const registration = {
    active: { state: 'activated' },
    installing: null,
    async update() { updates += 1; registration.installing = installing; },
    pushManager: {
      async getSubscription() { return sampleSub; },
      async subscribe() { subscribeCalls += 1; return sampleSub; },
    },
  };
  const serviceWorker = {
    async getRegistration() { return registration; },
    addEventListener() {},
    removeEventListener() {},
  };
  const promise = sendPushTestAlert({
    prefs: { countries: [], subjects: [], paused: false },
    storage,
    navigatorObj: { onLine: true, serviceWorker },
    NotificationCtor: { permission: 'granted', requestPermission() { throw new Error('must not prompt'); } },
    cryptoObj: webcrypto,
    fetchFn: async () => ({ status: 202, ok: true, headers: { get() { return null; } } }),
    ackTimeoutMs: 1,
    workerUpdateTimeoutMs: 50,
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(updates, 1);
  assert.equal(typeof activationListener, 'function');
  installing.state = 'activated';
  activationListener();
  const result = await promise;
  assert.equal(result.accepted, true);
  assert.equal(subscribeCalls, 0);
});

test('hung test HTTP requests time out and release the push mutation queue', async () => {
  const storage = fakeStorage();
  const token = generateToken(webcrypto);
  writePushConfig({ token, daily: true, syncedAt: 1234 }, storage);
  const navigatorObj = {
    onLine: true,
    serviceWorker: {
      async getRegistration() { return { pushManager: { async getSubscription() { return sampleSub; } } }; },
      addEventListener() {},
      removeEventListener() {},
    },
  };
  const timedOut = await sendPushTestAlert({
    prefs: { countries: [], subjects: [], paused: false },
    storage,
    navigatorObj,
    NotificationCtor: { permission: 'granted' },
    cryptoObj: webcrypto,
    fetchFn: async (_url, init) => {
      assert.ok(init.signal);
      return new Promise(() => {});
    },
    requestTimeoutMs: 5,
    ackTimeoutMs: 1,
  });
  assert.equal(timedOut.ok, false);
  assert.match(timedOut.message, /timed out/i);

  const removed = await removePushDevice({
    storage,
    navigatorObj,
    fetchFn: async (_url, init) => ({ status: 204, ok: true, headers: { get() { return null; } } }),
  });
  assert.equal(removed.ok, true);
});

test('manual test alert gives explicit unavailable reasons and never posts unless ready', async () => {
  const token = generateToken(webcrypto);
  const baseConfig = { token, breaking: true, syncedAt: 1234 };
  const base = {
    prefs: { countries: [], subjects: [], paused: false },
    navigatorObj: { onLine: true, serviceWorker: { async getRegistration() { return { pushManager: { async getSubscription() { return sampleSub; } } }; } } },
    NotificationCtor: { permission: 'granted' },
    fetchFn: async () => { throw new Error('must not send'); },
    cryptoObj: webcrypto,
  };
  for (const [config, prefs, notification, message] of [
    [{ ...baseConfig, pendingSync: true }, base.prefs, base.NotificationCtor, /settings must finish syncing/i],
    [{ ...baseConfig, syncedAt: null }, base.prefs, base.NotificationCtor, /settings must finish syncing/i],
    [baseConfig, { ...base.prefs, paused: true }, base.NotificationCtor, /unpause/i],
    [baseConfig, base.prefs, { permission: 'default' }, /allow notifications/i],
    [{ ...baseConfig, breaking: false, daily: false }, base.prefs, base.NotificationCtor, /not opted in/i],
  ]) {
    const storage = fakeStorage();
    writePushConfig(config, storage);
    const result = await sendPushTestAlert({ ...base, prefs, NotificationCtor: notification, storage });
    assert.equal(result.ok, false);
    assert.match(result.message, message);
  }
  const pausedStorage = fakeStorage();
  writePushConfig(baseConfig, pausedStorage);
  pausedStorage.setItem('meridian.watch.v1', JSON.stringify({
    countries: [],
    subjects: [],
    level: 'high',
    paused: true,
    desktop: false,
  }));
  const currentPaused = await sendPushTestAlert({
    ...base,
    prefs: { ...base.prefs, paused: false },
    getPrefs: () => base.prefs,
    storage: pausedStorage,
  });
  assert.equal(currentPaused.ok, false);
  assert.match(currentPaused.message, /unpause/i);
});

test('manual test alert maps server errors and preserves Retry-After cooldown details', async () => {
  const outcomes = [
    [401, /device key was not accepted/i],
    [403, /correct origin/i],
    [404, /device registration was not found/i],
    [409, /watchlist is paused/i],
    [410, /device registration has expired/i],
    [502, /temporarily unavailable/i],
    [503, /temporarily unavailable/i],
  ];
  for (const [status, expected] of outcomes) {
    const storage = fakeStorage();
    writePushConfig({ token: generateToken(webcrypto), daily: true, syncedAt: 1234 }, storage);
    const result = await sendPushTestAlert({
      prefs: { countries: [], subjects: [], paused: false },
      storage,
      navigatorObj: { onLine: true, serviceWorker: { async getRegistration() { return { pushManager: { async getSubscription() { return sampleSub; } } }; }, addEventListener() {}, removeEventListener() {} } },
      NotificationCtor: { permission: 'granted' },
      cryptoObj: webcrypto,
      fetchFn: async () => ({ status, ok: false, headers: { get() { return null; } } }),
      ackTimeoutMs: 1,
    });
    assert.equal(result.ok, false);
    assert.match(result.message, expected);
  }
  const storage = fakeStorage();
  writePushConfig({ token: generateToken(webcrypto), daily: true, syncedAt: 1234 }, storage);
  const limited = await sendPushTestAlert({
    prefs: { countries: [], subjects: [], paused: false },
    storage,
    navigatorObj: { onLine: true, serviceWorker: { async getRegistration() { return { pushManager: { async getSubscription() { return sampleSub; } } }; }, addEventListener() {}, removeEventListener() {} } },
    NotificationCtor: { permission: 'granted' },
    cryptoObj: webcrypto,
    fetchFn: async () => ({ status: 429, ok: false, headers: { get(name) { return name === 'Retry-After' ? '60' : null; } } }),
    ackTimeoutMs: 1,
  });
  assert.equal(limited.retryAfter, '60');
  assert.match(limited.message, /try again in 60 seconds/i);
});

test('manual test alert reports an expired browser subscription without contacting the server', async () => {
  const storage = fakeStorage();
  writePushConfig({ token: generateToken(webcrypto), daily: true, syncedAt: 1234 }, storage);
  const result = await sendPushTestAlert({
    prefs: { countries: [], subjects: [], paused: false },
    storage,
    navigatorObj: {
      onLine: true,
      serviceWorker: {
        async getRegistration() { return { pushManager: { async getSubscription() { return null; } } }; },
        addEventListener() {},
        removeEventListener() {},
      },
    },
    NotificationCtor: { permission: 'granted' },
    cryptoObj: webcrypto,
    fetchFn: async () => { throw new Error('must not send'); },
  });
  assert.equal(result.ok, false);
  assert.match(result.message, /subscription is unavailable/i);
});

test('savePushPreference sends PUT on opt-in and DELETE with no body when both flags are false', async () => {
  const storage = fakeStorage();
  const requests = [];
  let unsubscribed = false;
  let subscribed = false;
  let permRequests = 0;

  const subObj = {
    ...sampleSub,
    async unsubscribe() { unsubscribed = true; return true; },
  };
  const reg = {
    active: { state: 'activated' },
    pushManager: {
      async getSubscription() { return subscribed ? subObj : null; },
      async subscribe(opts) {
        assert.equal(opts.userVisibleOnly, true);
        assert.equal(opts.applicationServerKey.length, 32);
        subscribed = true;
        return subObj;
      },
    },
  };
  const navigatorObj = {
    onLine: true,
    serviceWorker: {
      async register(path) {
        assert.equal(path, './meridian-sw.js');
        return reg;
      },
      async getRegistration() {
        return reg;
      },
      ready: Promise.resolve(reg),
    },
  };
  const NotificationCtor = {
    permission: 'default',
    async requestPermission() {
      permRequests += 1;
      NotificationCtor.permission = 'granted';
      return 'granted';
    },
  };
  const fetchFn = async (url, init = {}) => {
    requests.push({ url, method: init.method ?? 'GET', headers: init.headers, body: init.body });
    if ((init.method ?? 'GET') === 'PUT') {
      const beforePut = readPushConfig(storage);
      assert.equal(beforePut.breaking, true);
      assert.equal(beforePut.daily, false);
      assert.equal(beforePut.token.length, 43);
    }
    return { ok: true, status: 204 };
  };
  const pubKey = generateToken(webcrypto);

  // Explicit opt-in sends PUT with 43-char Bearer token and exact JSON payload.
  const onResult = await savePushPreference({
    prefs: samplePrefs,
    nextConfig: { breaking: true, daily: false, time: '08:00', zone: 'America/Chicago' },
    publicKey: pubKey,
    storage,
    navigatorObj,
    NotificationCtor,
    fetchFn,
    cryptoObj: webcrypto,
  });
  assert.equal(onResult.ok, true);
  assert.equal(permRequests, 1);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/push');
  assert.equal(requests[0].method, 'PUT');
  assert.match(requests[0].headers.Authorization, /^Bearer [A-Za-z0-9_-]{43}$/);
  const body = JSON.parse(requests[0].body);
  assert.equal(body.breaking, true);
  assert.equal(body.daily, false);
  assert.equal(body.time, '08:00');
  assert.equal(body.zone, 'America/Chicago');
  assert.equal('desktop' in body.prefs, false);

  // Turning both flags off sends DELETE with same Bearer token and NO body, and unsubscribes.
  const authBefore = requests[0].headers.Authorization;
  const offResult = await savePushPreference({
    prefs: samplePrefs,
    nextConfig: { breaking: false, daily: false, time: '08:00', zone: 'America/Chicago' },
    publicKey: pubKey,
    storage,
    navigatorObj,
    NotificationCtor,
    fetchFn,
    cryptoObj: webcrypto,
  });
  assert.equal(offResult.ok, true);
  assert.equal(unsubscribed, true);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].method, 'DELETE');
  assert.equal(requests[1].headers.Authorization, authBefore);
  assert.equal(requests[1].body, undefined);
  assert.equal(readPushConfig(storage).token, '');
});

test('syncPushIfActive skips network when inactive and syncs PUT when active', async () => {
  const storage = fakeStorage();
  const calls = [];
  const reg = { pushManager: { async getSubscription() { return sampleSub; } } };
  const navigatorObj = {
    onLine: true,
    serviceWorker: { async getRegistration() { return reg; }, ready: Promise.resolve(reg) },
  };
  const fetchFn = async (url, init) => {
    calls.push({ url, method: init.method, body: JSON.parse(init.body) });
    return { ok: true, status: 204 };
  };

  const skipped = await syncPushIfActive({ prefs: samplePrefs, storage, navigatorObj, fetchFn });
  assert.equal(skipped.skipped, true);
  assert.equal(calls.length, 0);

  writePushConfig({
    token: generateToken(webcrypto),
    breaking: false,
    daily: true,
    time: '09:15',
    zone: 'America/Chicago',
  }, storage);

  const synced = await syncPushIfActive({ prefs: samplePrefs, storage, navigatorObj, fetchFn });
  assert.equal(synced.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'PUT');
  assert.equal(calls[0].body.daily, true);
  assert.equal(calls[0].body.time, '09:15');
});

test('removePushDevice deletes server entry and unsubscribes local device', async () => {
  const storage = fakeStorage();
  const token = generateToken(webcrypto);
  writePushConfig({ token, breaking: true, daily: true, time: '08:00', zone: 'America/Chicago' }, storage);
  let unsubscribed = false;
  let method = '';
  let auth = '';
  let body = 'sentinel';
  const reg = {
    pushManager: {
      async getSubscription() {
        return { ...sampleSub, async unsubscribe() { unsubscribed = true; return true; } };
      },
    },
  };
  const res = await removePushDevice({
    storage,
    navigatorObj: { serviceWorker: { async getRegistration() { return reg; }, ready: Promise.resolve(reg) } },
    fetchFn: async (_url, init) => {
      method = init.method;
      auth = init.headers.Authorization;
      body = init.body;
      return { ok: true, status: 204 };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(method, 'DELETE');
  assert.equal(auth, `Bearer ${token}`);
  assert.equal(body, undefined);
  assert.equal(unsubscribed, true);
  assert.equal(readPushConfig(storage).breaking, false);
  assert.equal(readPushConfig(storage).daily, false);
});

test('DELETE failures surface errors, still unsubscribe locally and retry later without reactivation', async () => {
  const storage = fakeStorage();
  const token = generateToken(webcrypto);
  writePushConfig({ token, breaking: true, daily: false, time: '08:00', zone: 'America/Chicago' }, storage);
  let unsubscribed = false;
  const reg = {
    pushManager: {
      async getSubscription() {
        return { ...sampleSub, async unsubscribe() { unsubscribed = true; return true; } };
      },
    },
  };
  const nav = { onLine: true, serviceWorker: { async getRegistration() { return reg; }, ready: new Promise(() => {}) } };

  // Server returns 500 on DELETE: local opt-out still succeeds, error surfaced, pendingDelete recorded.
  const failed = await savePushPreference({
    prefs: samplePrefs,
    nextConfig: { breaking: false, daily: false },
    storage,
    navigatorObj: nav,
    fetchFn: async () => ({ ok: false, status: 500 }),
  });
  assert.equal(failed.ok, false);
  assert.equal(unsubscribed, true);
  const afterFail = readPushConfig(storage);
  assert.equal(afterFail.breaking, false);
  assert.equal(afterFail.daily, false);
  assert.equal(afterFail.pendingDelete, true);

  // Retrying later sends DELETE and clears pendingDelete without reactivating flags.
  const retryMethods = [];
  const retried = await retryPendingPush({
    prefs: samplePrefs,
    storage,
    navigatorObj: nav,
    fetchFn: async (_url, init) => {
      retryMethods.push(init.method);
      return { ok: true, status: 204 };
    },
  });
  assert.equal(retried.ok, true);
  assert.deepEqual(retryMethods, ['DELETE']);
  assert.equal(readPushConfig(storage).pendingDelete, false);
  assert.equal(readPushConfig(storage).breaking, false);
  assert.equal(readPushConfig(storage).daily, false);
});

test('sync never hangs on sw.ready when no service worker is registered', async () => {
  const storage = fakeStorage();
  writePushConfig({ token: generateToken(webcrypto), breaking: true, daily: false, time: '08:00', zone: 'America/Chicago' }, storage);
  const res = await syncPushIfActive({
    prefs: samplePrefs,
    storage,
    navigatorObj: {
      onLine: true,
      serviceWorker: {
        async getRegistration() { return null; },
        ready: new Promise(() => {}), // Never resolves if awaited!
      },
    },
    fetchFn: async () => { throw new Error('should not fetch'); },
  });
  assert.equal(res.ok, false);
  assert.equal(readPushConfig(storage).pendingSync, true);
});

test('first subscribe refuses a registration with no active or activating worker', async () => {
  const storage = fakeStorage();
  let subscribed = false;
  const reg = {
    active: null,
    installing: null,
    waiting: null,
    pushManager: {
      async getSubscription() { return null; },
      async subscribe() { subscribed = true; return sampleSub; },
    },
  };
  const res = await savePushPreference({
    prefs: samplePrefs,
    nextConfig: { breaking: true, daily: false, time: '08:00', zone: 'America/Chicago' },
    publicKey: generateToken(webcrypto),
    storage,
    navigatorObj: { onLine: true, serviceWorker: { async register() { return reg; } } },
    NotificationCtor: { permission: 'granted' },
    cryptoObj: webcrypto,
    fetchFn: async () => ({ ok: true, status: 204 }),
  });
  assert.equal(res.ok, false);
  assert.equal(subscribed, false);
});

test('first subscribe waits for installing worker to activate before calling pushManager.subscribe', async () => {
  const storage = fakeStorage();
  const events = [];
  let stateListener = null;
  const installing = {
    state: 'installing',
    addEventListener(type, fn) { if (type === 'statechange') stateListener = fn; },
    removeEventListener() {},
  };
  const reg = {
    active: null,
    installing,
    waiting: null,
    pushManager: {
      async getSubscription() { return null; },
      async subscribe() {
        events.push(`subscribe:${reg.active?.state}`);
        return sampleSub;
      },
    },
  };
  const nav = {
    onLine: true,
    serviceWorker: { async register() { return reg; } },
  };
  const notif = { permission: 'granted' };
  const promise = savePushPreference({
    prefs: samplePrefs,
    nextConfig: { breaking: true, daily: false, time: '08:00', zone: 'America/Chicago' },
    publicKey: generateToken(webcrypto),
    storage,
    navigatorObj: nav,
    NotificationCtor: notif,
    cryptoObj: webcrypto,
    fetchFn: async () => ({ ok: true, status: 204 }),
  });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(events, []);
  installing.state = 'activated';
  reg.active = installing;
  stateListener();
  const res = await promise;
  assert.equal(res.ok, true);
  assert.deepEqual(events, ['subscribe:activated']);
});

test('refuses PUT when token cannot be persisted and rolls back new subscription on PUT failure', async () => {
  const calls = [];
  let unsubscribed = false;
  const reg = {
    active: { state: 'activated' },
    pushManager: {
      async getSubscription() { return null; },
      async subscribe() {
        return { ...sampleSub, async unsubscribe() { unsubscribed = true; return true; } };
      },
    },
  };
  const nav = { onLine: true, serviceWorker: { async register() { return reg; } } };
  const pubKey = generateToken(webcrypto);

  // Blocked storage must refuse PUT entirely (0 network calls).
  const blocked = await savePushPreference({
    prefs: samplePrefs,
    nextConfig: { breaking: true, daily: false },
    publicKey: pubKey,
    storage: throwingStorage(),
    navigatorObj: nav,
    NotificationCtor: { permission: 'granted' },
    cryptoObj: webcrypto,
    fetchFn: async () => { calls.push('PUT'); return { ok: true, status: 204 }; },
  });
  assert.equal(blocked.ok, false);
  assert.equal(calls.length, 0);

  // Server PUT 500 must unsubscribe the newly created subscription and restore previous config.
  const storage = fakeStorage();
  const failedPut = await savePushPreference({
    prefs: samplePrefs,
    nextConfig: { breaking: true, daily: false },
    publicKey: pubKey,
    storage,
    navigatorObj: nav,
    NotificationCtor: { permission: 'granted' },
    cryptoObj: webcrypto,
    fetchFn: async () => ({ ok: false, status: 500 }),
  });
  assert.equal(failedPut.ok, false);
  assert.equal(unsubscribed, true);
  assert.equal(readPushConfig(storage).breaking, false);
});

test('serialized sync prevents stale PUT from landing after opt-out DELETE and syncs retry on online', async () => {
  const storage = fakeStorage();
  const token = generateToken(webcrypto);
  writePushConfig({ token, breaking: true, daily: false, time: '08:00', zone: 'America/Chicago' }, storage);
  const reg = {
    active: { state: 'activated' },
    pushManager: {
      async getSubscription() {
        return { ...sampleSub, async unsubscribe() { return true; } };
      },
    },
  };
  const nav = { onLine: true, serviceWorker: { async getRegistration() { return reg; } } };
  const order = [];
  let releaseFirst;
  const firstGate = new Promise((r) => { releaseFirst = r; });

  const fetchFn = async (_url, init) => {
    order.push(init.method);
    if (order.length === 1) await firstGate;
    return { ok: true, status: 204 };
  };

  // Start slow PUT, then immediately opt out (DELETE), then queue another stale sync PUT.
  const p1 = syncPushIfActive({ prefs: samplePrefs, storage, navigatorObj: nav, fetchFn });
  const p2 = savePushPreference({ prefs: samplePrefs, nextConfig: { breaking: false, daily: false }, storage, navigatorObj: nav, fetchFn });
  const p3 = syncPushIfActive({ prefs: { ...samplePrefs, countries: ['iran'] }, storage, navigatorObj: nav, fetchFn });
  releaseFirst();
  await Promise.all([p1, p2, p3]);
  assert.deepEqual(order, ['PUT', 'DELETE'], 'queued stale PUT after opt-out must not run');
  assert.equal(readPushConfig(storage).breaking, false);

  // subscribePushConfig fires for meridian.push.v1 updates only.
  const listeners = new Map();
  const target = {
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type, fn) { listeners.delete(type); },
  };
  const seen = [];
  const off = subscribePushConfig((cfg) => seen.push(cfg), { target, storage });
  listeners.get('storage')({ key: 'other' });
  assert.equal(seen.length, 0);
  writePushConfig({ token, breaking: false, daily: true, time: '07:00', zone: 'America/Chicago' }, storage);
  listeners.get('storage')({ key: PUSH_STORAGE_KEY });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].daily, true);
  off();
});

test('service worker handles push and safe same-origin click navigation with no cache or fetch handler', async () => {
  const swSource = readFileSync(new URL('../public/meridian-sw.js', import.meta.url), 'utf8');
  assert.doesNotMatch(swSource, /caches\./);
  assert.doesNotMatch(swSource, /addEventListener\(\s*['"]fetch['"]/);

  const handlers = new Map();
  const shown = [];
  const opened = [];
  const focused = [];
  const navigated = [];
  const workerMessages = [];
  let notificationGate = null;
  let releaseNotification;
  const sameOriginClient = {
    url: 'https://meridian.local/?mode=live#/',
    focus: async () => { focused.push(true); },
    navigate: async (url) => { navigated.push(url); },
    postMessage: (message) => workerMessages.push(message),
  };

  const self = {
    location: { origin: 'https://meridian.local' },
    skipWaiting() {},
    clients: {
      claim: async () => {},
      matchAll: async () => [sameOriginClient, { url: 'https://other.example/' , postMessage: (message) => workerMessages.push(message) }],
      openWindow: async (url) => { opened.push(url); },
    },
    registration: {
      showNotification: async (title, opts) => {
        shown.push({ title, ...opts });
        if (notificationGate) await notificationGate;
      },
    },
    addEventListener(type, fn) { handlers.set(type, fn); },
  };

  vm.runInNewContext(swSource, { self, URL });
  assert.ok(handlers.has('push'));
  assert.ok(handlers.has('notificationclick'));
  assert.equal(handlers.has('fetch'), false);

  let pending = null;
  const waitUntil = (p) => { pending = p; return p; };

  // Cross-origin URL must be rejected and fall back safely to same-origin watchlist.
  handlers.get('push')({
    data: { json: () => ({ title: 'Meridian', body: 'Test', url: 'https://evil.example/phish', tag: 't1' }) },
    waitUntil,
  });
  await pending;
  assert.equal(shown.length, 1);
  assert.equal(shown[0].data.url, 'https://meridian.local/?mode=live#/watchlist');

  // Relative same-origin daily deep link is preserved.
  handlers.get('push')({
    data: { json: () => ({ title: 'Daily briefing', body: '3 stories', url: './?mode=live#/daily/1735516800000' }) },
    waitUntil,
  });
  await pending;
  assert.equal(shown[1].data.url, 'https://meridian.local/?mode=live#/daily/1735516800000');

  notificationGate = new Promise((resolve) => { releaseNotification = resolve; });
  handlers.get('push')({
    data: { json: () => ({ title: 'Meridian test alert', body: 'This is a test alert.', url: '/?mode=live#/watchlist', tag: `meridian-test-${'a'.repeat(32)}` }) },
    waitUntil,
  });
  assert.equal(workerMessages.length, 0, 'the worker acknowledges only after notification display resolves');
  releaseNotification();
  await pending;
  notificationGate = null;
  assert.deepEqual(JSON.parse(JSON.stringify(workerMessages)), [{ type: 'meridian-test-shown', id: 'a'.repeat(32) }]);

  handlers.get('push')({
    data: { json: () => ({ title: 'Meridian test alert', body: 'This is a test alert.', url: '/?mode=live#/watchlist', tag: 'meridian-test-invalid' }) },
    waitUntil,
  });
  await pending;
  assert.equal(workerMessages.length, 1, 'malformed test tags never produce acknowledgements');

  let closed = false;
  handlers.get('notificationclick')({
    notification: { data: { url: 'https://meridian.local/?mode=live#/daily/1735516800000' }, close: () => { closed = true; } },
    waitUntil,
  });
  await pending;
  assert.equal(closed, true);
  assert.deepEqual(navigated, ['https://meridian.local/?mode=live#/daily/1735516800000']);
  assert.equal(focused.length, 1);
});
