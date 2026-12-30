import test from 'node:test';
import assert from 'node:assert/strict';
import { startDelivery } from '../server/delivery.js';
import { isDailyDue, localParts, parseTime } from '../server/delivery-schedule.js';
import { buildBreakingPayload, buildDailyPayload, MAX_PAYLOAD_BYTES } from '../server/delivery-payload.js';

const MIN = 60e3;
const HOUR = 3600e3;

function createClock(startIso = '2026-12-29T12:00:00Z') {
  let current = Date.parse(startIso);
  let nextId = 1;
  const timers = new Map();

  return {
    now: () => current,
    setTimeout(fn, delay) {
      const id = nextId++;
      timers.set(id, { fn, at: current + Math.max(0, delay) });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    async advance(ms) {
      const end = current + ms;
      while (true) {
        let next = null;
        for (const [id, entry] of timers) {
          if (entry.at <= end && (!next || entry.at < next.entry.at)) next = { id, entry };
        }
        if (!next) break;
        timers.delete(next.id);
        current = next.entry.at;
        next.entry.fn();
        await flush();
      }
      current = end;
      await flush();
    },
    timerCount: () => timers.size,
  };
}

async function flush(rounds = 8) {
  for (let i = 0; i < rounds; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

function createFakeService(initialBody) {
  let body = initialBody;
  let gets = 0;
  let unsubscribed = 0;
  const listeners = new Set();
  return {
    setBody(next) { body = next; },
    emit() { for (const l of listeners) l.change(); },
    get gets() { return gets; },
    get unsubscribed() { return unsubscribed; },
    async get() {
      gets += 1;
      return { status: 200, body: structuredClone(body) };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        unsubscribed += 1;
        listeners.delete(listener);
      };
    },
  };
}

function createMemoryStore(initial = []) {
  const rows = new Map(initial.map((row) => [row.id, structuredClone(row)]));
  const removed = [];
  let saves = 0;
  return {
    rows,
    removed,
    get saves() { return saves; },
    list() { return [...rows.values()].map((r) => structuredClone(r)); },
    save(id, revision, state) {
      saves += 1;
      const row = rows.get(id);
      if (!row || row.revision !== revision) return false;
      row.state = structuredClone(state);
      return true;
    },
    remove(id, revision) {
      const row = rows.get(id);
      if (!row || row.revision !== revision) return false;
      removed.push({ id, revision });
      rows.delete(id);
      return true;
    },
  };
}

function makeSub(overrides = {}) {
  return {
    id: 'sub-hash-1',
    subscription: { endpoint: 'https://push.example/ep/secret', keys: { p256dh: 'k1', auth: 'k2' } },
    prefs: { countries: ['india'], subjects: [], level: 'high', paused: false, desktop: false },
    breaking: true,
    daily: false,
    time: '08:00',
    zone: 'UTC',
    createdAt: Date.parse('2026-12-29T12:00:00Z'),
    revision: 1,
    state: null,
    ...overrides,
  };
}

let seq = 0;
function article(source, title, {
  now = Date.parse('2026-12-29T12:00:00Z'),
  minsAgo = 5,
  severity = 'high',
  topic = 'Security',
  summary = '',
  ...rest
} = {}) {
  seq += 1;
  return {
    id: `live-${seq}`,
    source,
    title,
    summary,
    topic,
    severity,
    term: null,
    place: null,
    publishedAt: minsAgo === null ? null : now - minsAgo * MIN,
    link: `https://www.bbc.co.uk/news/item-${seq}`,
    ...rest,
  };
}

test('skips service.get when there are no subscriptions', async () => {
  const clock = createClock();
  const service = createFakeService({ items: [], sources: [], archiveItems: [] });
  const store = createMemoryStore([]);
  const sent = [];

  const stop = startDelivery({
    service,
    store,
    send: async (sub, payload) => sent.push({ sub, payload }),
    now: clock.now,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  });

  await flush();
  service.emit();
  await clock.advance(2 * MIN);
  assert.equal(service.gets, 0);
  assert.equal(sent.length, 0);
  stop();
  assert.equal(service.unsubscribed, 1);
  assert.equal(clock.timerCount(), 0);
});

test('coalesces burst events and prevents overlapping runs', async () => {
  const clock = createClock();
  let inFlight = 0;
  let maxInFlight = 0;
  let releaseFirst;
  let calls = 0;
  const listeners = new Set();
  const service = {
    async get() {
      calls += 1;
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      if (calls === 1) await new Promise((r) => { releaseFirst = r; });
      inFlight -= 1;
      return { status: 200, body: { items: [], sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }], archiveItems: [] } };
    },
    subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
  };
  const store = createMemoryStore([makeSub()]);
  const stop = startDelivery({
    service, store, send: async () => {},
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  assert.equal(calls, 1);
  // Burst while first run is in flight -> should coalesce into exactly one follow-up call.
  for (const l of listeners) { l.change(); l.change(); l.change(); }
  await flush();
  assert.equal(calls, 1);
  releaseFirst();
  await clock.advance(500);
  assert.equal(calls, 2);
  assert.equal(maxInFlight, 1);
  stop();
});

test('no baseline floods on partially warmed startup or slow second feed', async () => {
  const clock = createClock();
  const bbcInitial = article('bbc', 'India border clash kills four', { now: clock.now() });
  const dwInitial = article('dw', 'India storm kills three', { now: clock.now() });
  const dwFresh = article('dw', 'India major strike kills six', { now: clock.now(), minsAgo: 1 });

  const service = createFakeService({
    items: [bbcInitial],
    sources: [
      { id: 'bbc', fetchedAt: clock.now(), stale: false, error: null },
      { id: 'dw', fetchedAt: null, stale: false, error: 'The feed has not answered yet' },
    ],
    archiveItems: [],
  });
  const store = createMemoryStore([makeSub()]);
  const sent = [];
  const stop = startDelivery({
    service, store,
    send: async (_sub, payload) => sent.push(payload),
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  assert.equal(sent.length, 0, 'first load is silent baseline');

  // DW finishes loading for the first time with an already-existing recent story -> must NOT flood.
  service.setBody({
    items: [bbcInitial, dwInitial],
    sources: [
      { id: 'bbc', fetchedAt: clock.now(), stale: false, error: null },
      { id: 'dw', fetchedAt: clock.now(), stale: false, error: null },
    ],
    archiveItems: [],
  });
  service.emit();
  await clock.advance(500);
  assert.equal(sent.length, 0, 'newly warmed feed initial snapshot must not alert');

  // Now a genuinely new DW story arrives -> alerts once!
  service.setBody({
    items: [bbcInitial, dwInitial, dwFresh],
    sources: [
      { id: 'bbc', fetchedAt: clock.now(), stale: false, error: null },
      { id: 'dw', fetchedAt: clock.now(), stale: false, error: null },
    ],
    archiveItems: [],
  });
  service.emit();
  await clock.advance(500);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, 'breaking');
  assert.equal(sent[0].url, `/?mode=live#/story/${dwFresh.id}`);
  assert.match(sent[0].body, /DW/);
  assert.match(sent[0].body, /High/i);

  // Stale source story must not alert.
  const staleStory = article('dw', 'India stale attack kills ten', { now: clock.now(), minsAgo: 1 });
  service.setBody({
    items: [bbcInitial, dwInitial, dwFresh, staleStory],
    sources: [
      { id: 'bbc', fetchedAt: clock.now(), stale: false, error: null },
      { id: 'dw', fetchedAt: clock.now(), stale: true, error: 'offline' },
    ],
    archiveItems: [],
  });
  service.emit();
  await clock.advance(500);
  assert.equal(sent.length, 1, 'stale source must not trigger breaking alert');
  stop();
});

test('batches multiple simultaneous breaking alerts to watchlist URL and escapes/caps payloads', async () => {
  const clock = createClock();
  const service = createFakeService({
    items: [],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  const store = createMemoryStore([makeSub()]);
  const sent = [];
  const stop = startDelivery({
    service, store,
    send: async (_sub, payload) => sent.push(payload),
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  const huge = 'X'.repeat(5000);
  const a = article('bbc', `India <script>alert(1)</script> attack ${huge}`, { now: clock.now(), minsAgo: 1 });
  const b = article('dw', 'India earthquake hits border region', { now: clock.now(), minsAgo: 1 });
  service.setBody({
    items: [a, b],
    sources: [
      { id: 'bbc', fetchedAt: clock.now(), stale: false, error: null },
      { id: 'dw', fetchedAt: clock.now(), stale: false, error: null },
    ],
    archiveItems: [],
  });
  // First mark dw primed via an empty snapshot so both a & b are eligible together after a single pass.
  service.setBody({
    items: [],
    sources: [
      { id: 'bbc', fetchedAt: clock.now(), stale: false, error: null },
      { id: 'dw', fetchedAt: clock.now(), stale: false, error: null },
    ],
    archiveItems: [],
  });
  service.emit();
  await clock.advance(500);

  service.setBody({
    items: [a, b],
    sources: [
      { id: 'bbc', fetchedAt: clock.now(), stale: false, error: null },
      { id: 'dw', fetchedAt: clock.now(), stale: false, error: null },
    ],
    archiveItems: [],
  });
  service.emit();
  await clock.advance(500);

  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, '/?mode=live#/watchlist');
  assert.doesNotMatch(sent[0].body, /<script>/i);
  assert.ok(Buffer.byteLength(JSON.stringify(sent[0]), 'utf8') <= MAX_PAYLOAD_BYTES);
  assert.ok(Buffer.byteLength(JSON.stringify(sent[0]), 'utf8') < 4096);
  for (const key of ['kind', 'title', 'body', 'tag', 'url']) assert.equal(typeof sent[0][key], 'string');

  const direct = buildBreakingPayload([{ story: a, reasons: ['India'] }]);
  assert.ok(Buffer.byteLength(JSON.stringify(direct), 'utf8') <= MAX_PAYLOAD_BYTES);
  assert.doesNotMatch(direct.title, /<|>/);
  assert.equal(direct.url, `/?mode=live#/story/${a.id}`);
  stop();
});

test('retries transient send errors with backoff and removes 404/410 stale endpoints', async () => {
  const clock = createClock();
  const baseStory = article('bbc', 'India border clash kills four', { now: clock.now(), minsAgo: 2 });
  const service = createFakeService({
    items: [],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  const store = createMemoryStore([
    makeSub({ id: 'retry-sub', revision: 1, subscription: { endpoint: 'https://push.example/ep/retry', keys: { p256dh: 'k1', auth: 'k2' } } }),
    makeSub({ id: 'gone-sub', revision: 7, subscription: { endpoint: 'https://push.example/ep/gone', keys: { p256dh: 'k3', auth: 'k4' } } }),
  ]);

  let retryCalls = 0;
  const stop = startDelivery({
    service,
    store,
    send: async (sub) => {
      if (sub.endpoint.endsWith('/gone')) throw Object.assign(new Error('gone'), { statusCode: 410 });
      retryCalls += 1;
      if (retryCalls === 1) throw Object.assign(new Error('temporary'), { statusCode: 503 });
    },
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  service.setBody({
    items: [baseStory],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  service.emit();
  await clock.advance(500);

  // gone-sub threw 410 and was removed; retry-sub threw 503 and is queued for backoff retry.
  assert.equal(store.removed.length, 1);
  assert.equal(store.removed[0].id, 'gone-sub');
  assert.equal(store.removed[0].revision, 7);
  assert.ok(store.rows.has('retry-sub'));
  assert.equal(store.rows.get('retry-sub').state.pending.length, 1);

  // Advance past 30s backoff -> retry succeeds!
  await clock.advance(60e3);
  assert.equal(retryCalls, 2);
  assert.equal(store.rows.get('retry-sub').state.pending.length, 0);
  stop();
});

test('drops pending notifications after max retry attempts and removes 404 endpoints', async () => {
  const clock = createClock();
  const service = createFakeService({
    items: [],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  const store = createMemoryStore([
    makeSub({ id: 'fail-sub', revision: 2, subscription: { endpoint: 'https://push.example/ep/fail', keys: { p256dh: 'a', auth: 'b' } } }),
    makeSub({ id: 'missing-sub', revision: 3, subscription: { endpoint: 'https://push.example/ep/404', keys: { p256dh: 'c', auth: 'd' } } }),
  ]);

  let failCalls = 0;
  const stop = startDelivery({
    service,
    store,
    send: async (sub) => {
      if (sub.endpoint.endsWith('/404')) throw Object.assign(new Error('not found'), { statusCode: 404 });
      failCalls += 1;
      throw Object.assign(new Error('server error'), { statusCode: 500 });
    },
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  service.setBody({
    items: [article('bbc', 'India major strike kills five', { now: clock.now(), minsAgo: 1 })],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  service.emit();
  await clock.advance(500);
  assert.equal(store.removed.length, 1);
  assert.equal(store.removed[0].id, 'missing-sub');
  assert.equal(failCalls, 1);

  await clock.advance(60 * MIN);
  assert.equal(failCalls, 5, 'should stop retrying after max attempts');
  assert.equal(store.rows.get('fail-sub').state.pending.length, 0);
  stop();
});

test('missing briefing module skips daily digest safely while breaking alerts continue', async () => {
  const clock = createClock('2026-12-29T07:59:00Z');
  const service = createFakeService({
    items: [],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  const store = createMemoryStore([makeSub({ breaking: true, daily: true, time: '08:00', zone: 'UTC' })]);
  const sent = [];
  const stop = startDelivery({
    service, store,
    send: async (_sub, payload) => sent.push(payload),
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  service.setBody({
    items: [article('bbc', 'India strike kills five', { now: clock.now(), minsAgo: 1 })],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  service.emit();
  await clock.advance(2 * MIN);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, 'breaking');
  stop();
});

test('does not send when store.save returns false (revision mismatch)', async () => {
  const clock = createClock();
  const service = createFakeService({
    items: [],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  const baseStore = createMemoryStore([makeSub({ id: 'sub-1', revision: 1 })]);
  let sendCalls = 0;
  let blockSave = false;
  const store = {
    list: () => baseStore.list(),
    save: (id, rev, state) => (blockSave ? false : baseStore.save(id, rev, state)),
    remove: (id, rev) => baseStore.remove(id, rev),
  };

  const stop = startDelivery({
    service, store,
    send: async () => { sendCalls += 1; },
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });
  await flush();

  blockSave = true;
  service.setBody({
    items: [article('bbc', 'India major strike kills five', { now: clock.now(), minsAgo: 1 })],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  service.emit();
  await clock.advance(500);
  assert.equal(sendCalls, 0);
  stop();
});

test('daily schedule handles IANA zones, DST spring-forward, fall-back, no retro, catch-up and empty', async () => {
  assert.deepEqual(parseTime('08:30'), { hour: 8, minute: 30, minutesOfDay: 510 });
  assert.equal(parseTime('24:00'), null);
  assert.equal(localParts(Date.parse('2026-03-08T08:00:00Z'), 'America/New_York').hour, 4);

  // Spring forward 2026-03-08 in America/New_York: 02:30 does not exist -> fires once at 03:00 EDT (07:00Z).
  const springBefore = isDailyDue({ time: '02:30', zone: 'America/New_York', lastDay: '2026-03-07', now: Date.parse('2026-03-08T06:59:00Z') });
  assert.equal(springBefore.action, 'wait');
  const springAfter = isDailyDue({ time: '02:30', zone: 'America/New_York', lastDay: '2026-03-07', now: Date.parse('2026-03-08T07:00:00Z') });
  assert.equal(springAfter.action, 'send');
  assert.equal(springAfter.dayKey, '2026-03-08');

  // Fall back 2026-11-01 in America/New_York: 01:30 occurs twice -> second pass suppressed by lastDay.
  const fallFirst = isDailyDue({ time: '01:30', zone: 'America/New_York', lastDay: '2026-10-31', now: Date.parse('2026-11-01T05:30:00Z') });
  assert.equal(fallFirst.action, 'send');
  const fallSecond = isDailyDue({ time: '01:30', zone: 'America/New_York', lastDay: '2026-11-01', now: Date.parse('2026-11-01T06:30:00Z') });
  assert.equal(fallSecond.action, 'wait');

  // Reboot catch-up: 90m late sends, 12h late skips.
  assert.equal(isDailyDue({ time: '08:00', zone: 'UTC', lastDay: '2026-12-28', now: Date.parse('2026-12-29T09:30:00Z') }).action, 'send');
  assert.equal(isDailyDue({ time: '08:00', zone: 'UTC', lastDay: '2026-12-28', now: Date.parse('2026-12-29T20:00:00Z') }).action, 'skip');

  // End-to-end daily digest delivery: no retro after opting in past 08:00, sends next day, skips empty.
  const clock = createClock('2026-12-29T10:00:00Z');
  const story = article('bbc', 'India trade talks advance', { now: clock.now(), minsAgo: 30, severity: 'medium', topic: 'Trade' });
  const service = createFakeService({
    items: [story],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  const store = createMemoryStore([makeSub({ breaking: false, daily: true, time: '08:00', zone: 'UTC', createdAt: clock.now() })]);
  const sent = [];
  let briefingResult = { rows: [{ story, reasons: ['India'] }], total: 3, high: 1, publishers: 2 };
  const stop = startDelivery({
    service,
    store,
    send: async (_sub, payload) => sent.push(payload),
    dailyBriefing: () => briefingResult,
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  assert.equal(sent.length, 0, 'opting in at 10:00 for 08:00 must not retro-send today');

  // Advance to next day 08:00 UTC (22h).
  await clock.advance(22 * HOUR);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, 'daily');
  assert.match(sent[0].url, /^\/?.*#\/daily\/\d+$/);
  assert.equal(sent[0].url, `/?mode=live#/daily/${Date.parse('2026-12-30T08:00:00Z')}`);
  assert.match(sent[0].title, /3/);
  assert.match(sent[0].body, /India trade talks advance/);

  // Second check same day does not resend.
  await clock.advance(HOUR);
  assert.equal(sent.length, 1);

  // Next day with empty briefing sends nothing.
  briefingResult = { rows: [], total: 0, high: 0, publishers: 0 };
  await clock.advance(23 * HOUR);
  assert.equal(sent.length, 1);
  assert.equal(store.rows.get('sub-hash-1').state.daily.lastDay, '2026-12-31');

  const payload = buildDailyPayload({ rows: [{ story, reasons: ['India'] }], total: 1, high: 1, publishers: 1 }, clock.now(), '2026-12-31');
  assert.ok(Buffer.byteLength(JSON.stringify(payload), 'utf8') <= MAX_PAYLOAD_BYTES);
  stop();
});

test('never sends, saves or removes after stop and logs no notification data', async () => {
  const clock = createClock();
  let releaseGet;
  const service = {
    async get() {
      await new Promise((r) => { releaseGet = r; });
      return {
        status: 200,
        body: {
          items: [article('bbc', 'Secret India headline', { now: clock.now(), minsAgo: 1 })],
          sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
          archiveItems: [],
        },
      };
    },
    subscribe: () => () => {},
  };
  const store = createMemoryStore([makeSub()]);
  let sends = 0;
  const logs = [];
  const orig = { log: console.log, warn: console.warn, error: console.error };
  console.log = (...args) => logs.push(args.join(' '));
  console.warn = (...args) => logs.push(args.join(' '));
  console.error = (...args) => logs.push(args.join(' '));
  try {
    const stop = startDelivery({
      service, store,
      send: async () => { sends += 1; },
      now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    });
    await flush();
    stop();
    releaseGet();
    await flush();
    assert.equal(sends, 0);
    assert.equal(store.saves, 0);
    assert.equal(store.removed.length, 0);
    assert.equal(logs.length, 0);
  } finally {
    Object.assign(console, orig);
  }
});

test('skips all sends including daily and pending retries while paused or without watch rules', async () => {
  const clock = createClock('2026-12-29T08:00:00Z');
  const story = article('bbc', 'India border clash kills five', { now: clock.now(), minsAgo: 2 });
  const service = createFakeService({
    items: [story],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  const pendingEntry = {
    kind: 'breaking',
    payload: { kind: 'breaking', title: 'Queued', body: 'Old', tag: 't1', url: '/?mode=live#/watchlist' },
    attempts: 1,
    nextAttemptAt: clock.now() - 1000,
    createdAt: clock.now() - 60e3,
    expiresAt: clock.now() + HOUR,
  };
  const primedState = { v: 1, engine: null, primedSources: ['bbc'], daily: { lastDay: null }, pending: [pendingEntry] };
  const store = createMemoryStore([
    makeSub({
      id: 'paused-sub',
      breaking: true,
      daily: true,
      time: '08:00',
      zone: 'UTC',
      prefs: { countries: ['india'], subjects: [], level: 'high', paused: true, desktop: false },
      state: structuredClone(primedState),
    }),
    makeSub({
      id: 'empty-sub',
      breaking: true,
      daily: true,
      time: '08:00',
      zone: 'UTC',
      prefs: { countries: [], subjects: [], level: 'high', paused: false, desktop: false },
      state: structuredClone(primedState),
    }),
  ]);
  const sent = [];
  const stop = startDelivery({
    service,
    store,
    send: async (_sub, payload) => sent.push(payload),
    dailyBriefing: () => ({ rows: [{ story, reasons: ['India'] }], total: 1, high: 1, publishers: 1 }),
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  assert.equal(sent.length, 0);
  stop();
});

test('marks stale current and archive items before passing combined items to dailyBriefing', async () => {
  const clock = createClock('2026-12-29T08:00:00Z');
  const current = article('dw', 'India storm hits coast', { now: clock.now(), minsAgo: 5 });
  const archived = article('dw', 'India old flood report', { now: clock.now(), minsAgo: 120 });
  const service = createFakeService({
    items: [current],
    sources: [{ id: 'dw', fetchedAt: clock.now(), stale: true, error: 'offline' }],
    archiveItems: [archived],
  });
  let seenItems = null;
  const store = createMemoryStore([makeSub({
    breaking: false,
    daily: true,
    time: '08:00',
    zone: 'UTC',
    createdAt: Date.parse('2026-12-29T07:59:59Z'),
  })]);
  const sent = [];
  const stop = startDelivery({
    service,
    store,
    send: async (_sub, payload) => sent.push(payload),
    dailyBriefing: (items) => {
      seenItems = items;
      return { rows: [{ story: current, reasons: ['India'] }], total: 1, high: 1, publishers: 1 };
    },
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  assert.ok(seenItems, 'first tick at 08:00 after 07:59:59 registration should trigger daily briefing');
  assert.equal(seenItems.find((i) => i.id === current.id)?.stale, true);
  assert.equal(seenItems.find((i) => i.id === archived.id)?.stale, true);
  assert.equal(seenItems.find((i) => i.id === archived.id)?.archived, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, 'daily');
  stop();
});

test('retries empty daily digest while feeds are still warming', async () => {
  const clock = createClock('2026-12-29T08:00:00Z');
  const story = article('dw', 'India trade agreement signed', { now: clock.now(), minsAgo: 10, severity: 'medium', topic: 'Trade' });
  const service = createFakeService({
    items: [],
    sources: [
      { id: 'bbc', fetchedAt: clock.now(), stale: false, error: null },
      { id: 'dw', fetchedAt: null, stale: false, error: 'The feed has not answered yet' },
    ],
    archiveItems: [],
  });
  const store = createMemoryStore([makeSub({
    breaking: false,
    daily: true,
    time: '08:00',
    zone: 'UTC',
    createdAt: Date.parse('2026-12-29T07:59:00Z'),
  })]);
  const sent = [];
  const stop = startDelivery({
    service,
    store,
    send: async (_sub, payload) => sent.push(payload),
    dailyBriefing: (items) => (items.length
      ? { rows: [{ story: items[0], reasons: ['India'] }], total: items.length, high: 0, publishers: 1 }
      : { rows: [], total: 0, high: 0, publishers: 0 }),
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  assert.equal(sent.length, 0);
  assert.equal(store.rows.get('sub-hash-1').state.daily.lastDay, null, 'must not finalize day while feed still warming');

  service.setBody({
    items: [story],
    sources: [
      { id: 'bbc', fetchedAt: clock.now(), stale: false, error: null },
      { id: 'dw', fetchedAt: clock.now(), stale: false, error: null },
    ],
    archiveItems: [],
  });
  service.emit();
  await clock.advance(500);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].kind, 'daily');
  assert.equal(store.rows.get('sub-hash-1').state.daily.lastDay, '2026-12-29');
  stop();
});

test('isolates bad subscriptions, guards store.list, and compare-and-set saves before retrying unchanged pending items', async () => {
  const clock = createClock();
  const story = article('bbc', 'India major strike kills five', { now: clock.now(), minsAgo: 1 });
  const service = createFakeService({
    items: [story],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });

  // store.list() throwing must not reject or break future ticks.
  let throwList = true;
  const goodSub = makeSub({
    id: 'good-sub',
    revision: 1,
    state: {
      v: 1,
      engine: null,
      primedSources: ['bbc'],
      daily: { lastDay: null },
      pending: [{
        kind: 'breaking',
        payload: { kind: 'breaking', title: 'Retry', body: 'Check CAS', tag: 'r1', url: '/?mode=live#/watchlist' },
        attempts: 1,
        nextAttemptAt: clock.now() - 1000,
        createdAt: clock.now() - 60e3,
        expiresAt: clock.now() + HOUR,
      }],
    },
  });
  const badSub = makeSub({ id: 'bad-sub', revision: 1, state: null });
  const staleRevSub = makeSub({
    id: 'stale-rev-sub',
    revision: 2,
    state: structuredClone(goodSub.state),
  });
  const saveCalls = [];
  const sentIds = [];
  const rows = new Map([[badSub.id, badSub], [staleRevSub.id, staleRevSub], [goodSub.id, goodSub]]);
  const store = {
    list() {
      if (throwList) throw new Error('disk busy');
      return [...rows.values()].map((r) => structuredClone(r));
    },
    save(id, rev, state) {
      saveCalls.push({ id, rev });
      if (id === 'bad-sub') throw new Error('corrupt row');
      if (id === 'stale-rev-sub') return false;
      rows.get(id).state = structuredClone(state);
      return true;
    },
    remove: () => false,
  };

  const stop = startDelivery({
    service,
    store,
    send: async (sub, payload) => sentIds.push(payload.tag),
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  assert.equal(sentIds.length, 0);

  throwList = false;
  stop.wake();
  await flush();
  assert.ok(saveCalls.some((c) => c.id === 'stale-rev-sub' && c.rev === 2), 'must CAS-save before retrying unchanged pending item');
  assert.deepEqual(sentIds, ['r1'], 'bad-sub and stale-rev-sub must not stop good-sub');
  stop();
});

test('skips service.get for non-due daily-only subscriptions and supports stop.wake priming', async () => {
  const clock = createClock('2026-12-29T06:00:00Z');
  const service = createFakeService({
    items: [],
    sources: [{ id: 'bbc', fetchedAt: clock.now(), stale: false, error: null }],
    archiveItems: [],
  });
  const store = createMemoryStore([makeSub({
    id: 'daily-only',
    breaking: false,
    daily: true,
    time: '08:00',
    zone: 'UTC',
    state: { v: 1, engine: null, primedSources: ['bbc'], daily: { lastDay: null }, pending: [] },
  })]);

  const stop = startDelivery({
    service, store, send: async () => {},
    now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });

  await flush();
  assert.equal(service.gets, 0, 'non-due daily-only subscription must skip service.get');

  // Register a brand new breaking sub and call stop.wake() to prime immediately.
  store.rows.set('new-sub', makeSub({ id: 'new-sub', breaking: true, daily: false, state: null }));
  stop.wake();
  await flush();
  assert.equal(service.gets, 1);
  assert.ok(store.rows.get('new-sub').state?.primedSources.includes('bbc'));

  stop();
  stop.wake();
  await flush();
  assert.equal(service.gets, 1, 'wake after stop must be a no-op');
});
