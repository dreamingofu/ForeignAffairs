import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createArchive } from '../server/archive.js';
import { createNewsService, statusHandler } from '../server/news.js';
import { sources } from '../src/data/sources.js';

const START = Date.parse('2026-12-20T00:00:00Z');
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(setImmediate); };
const NO_LATENCY = { samples: 0, medianMs: null, p95Ms: null };

/** An article of the BBC feed. `published` is in seconds after START, or any text. */
const item = (name, published, guid = name) => `<item><title>${name}</title><link>https://www.bbc.co.uk/news/${name}</link><guid>${guid}</guid>${
  published === undefined ? '' : `<pubDate>${typeof published === 'number' ? new Date(START + published * 1000).toUTCString() : published}</pubDate>`}</item>`;

/** A mocked clock, a real archive and a BBC feed that is read once a minute. The other feeds stay silent. */
function setup(t, { prepare = () => {}, archived = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'meridian-status-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  const path = join(dir, 'news.sqlite');
  prepare(path);
  const w = { path, items: [], delay: 0, fail: null, calls: 0 };
  const create = () => createNewsService({
    archive: archived ? createArchive({ path }) : null,
    fetch: async (url, { signal }) => {
      w.calls++;
      if (url !== sources[0].feed) return new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); });
      if (w.delay) await new Promise((resolve) => { setTimeout(resolve, w.delay); });
      if (w.fail) throw w.fail;
      return new Response(`<rss version="2.0"><channel><title>BBC</title>${w.items.join('')}</channel></rss>`);
    },
  });
  w.service = create();
  w.restart = () => { w.service.stop(); w.service = create(); };
  t.after(() => w.service.stop());
  w.wait = async (seconds) => { t.mock.timers.tick(seconds * 1000); await settle(); };
  w.bbc = () => w.service.status().sources[0];
  return w;
}

test('the status names every step of a feed without asking for anything', async (t) => {
  const w = setup(t);
  const idle = w.service.status();
  assert.deepEqual(idle.collector, { state: 'idle', startedAt: null, degraded: false });
  assert.deepEqual(idle.sources, sources.map(({ id }) => ({
    id, lastAttemptAt: null, lastSuccessAt: null, nextDueAt: null, durationMs: null, items: 0, consecutiveFailures: 0, latency: { since: null, ...NO_LATENCY },
  })));
  assert.equal(w.calls, 0);

  w.items = [item('a', -60), item('b', -30)];
  w.delay = 2000;
  w.service.start();
  await settle();
  assert.deepEqual(w.service.status().collector, { state: 'running', startedAt: START, degraded: false });
  assert.deepEqual([w.bbc().lastAttemptAt, w.bbc().lastSuccessAt, w.bbc().nextDueAt, w.bbc().durationMs], [START, null, null, null], 'on its way');
  await w.wait(2);
  assert.deepEqual(w.bbc(), {
    id: 'bbc', lastAttemptAt: START, lastSuccessAt: START + 2000, nextDueAt: START + 62e3, durationMs: 2000, items: 2, consecutiveFailures: 0,
    latency: { since: START + 2000, ...NO_LATENCY },
  });
  assert.equal(w.service.status().now, START + 2000);

  w.fail = new Error('getaddrinfo ENOTFOUND secret.internal /Users/someone');
  await w.wait(60);
  assert.deepEqual([w.bbc().lastAttemptAt, w.bbc().nextDueAt, w.bbc().durationMs], [START + 62e3, null, 2000], 'the last finished attempt is described meanwhile');
  await w.wait(2);
  const { collector, sources: [bbc] } = w.service.status();
  assert.deepEqual([bbc.lastSuccessAt, bbc.nextDueAt, bbc.items, bbc.consecutiveFailures], [START + 2000, START + 79e3, 2, 1]);
  assert.equal(collector.degraded, true);
  const calls = w.calls;
  w.service.status();
  assert.equal(w.calls, calls);
  w.service.stop();
  assert.equal(w.service.status().collector.state, 'stopped');
  assert.equal(w.bbc().nextDueAt, null);
});

test('the answer holds no raw errors, addresses or paths', async (t) => {
  const w = setup(t);
  w.fail = new Error('getaddrinfo ENOTFOUND secret.internal /Users/someone');
  w.service.start();
  await settle();
  const response = { writeHead(status, headers) { Object.assign(response, { status, headers }); return response; }, end(body = '') { response.body = body; } };
  statusHandler(w.service)({ method: 'GET' }, response);
  assert.equal(response.status, 200);
  assert.deepEqual(response.headers, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  assert.equal(JSON.parse(response.body).sources[0].consecutiveFailures, 1);
  assert.doesNotMatch(response.body, /ENOTFOUND|secret|http|\/|sqlite/);
  statusHandler(w.service)({ method: 'POST' }, response);
  assert.deepEqual([response.status, response.headers.Allow], [405, 'GET']);
});

test('latency runs from publication to first sight, for articles published while watching', async (t) => {
  const w = setup(t);
  w.items = [item('snapshot', -3600)];
  w.service.start();
  await settle();
  assert.deepEqual(w.bbc().latency, { since: START, ...NO_LATENCY });
  w.items = [
    ...w.items,
    item('fast', 50), item('slow', 20),
    item('backfill', -10), item('undated'), item('unreadable', 'soon'), item('future', 3600),
  ];
  await w.wait(60);
  assert.deepEqual(w.bbc().latency, { since: START, samples: 2, medianMs: 25e3, p95Ms: 40e3 });
  await w.wait(60);
  assert.equal(w.bbc().latency.samples, 2, 'seeing an article again adds nothing');
  w.items = [item('third', 175)];
  await w.wait(60);
  assert.deepEqual(w.bbc().latency, { since: START, samples: 3, medianMs: 10e3, p95Ms: 40e3 });
  assert.deepEqual(w.service.status().sources[1].latency, { since: null, ...NO_LATENCY });
});

test('a date without a time and the moment of an earthquake are no measure of latency', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  const dir = mkdtempSync(join(tmpdir(), 'meridian-status-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const noon = START + 12 * 3600e3;
  const story = (n, at) => `<item><title>${n}</title><link>https://news.un.org/en/story/${n}</link><guid>https://news.un.org/en/story/${n}</guid><pubDate>${new Date(at).toUTCString()}</pubDate></item>`;
  const quake = { type: 'Feature', id: 'us1', geometry: { type: 'Point', coordinates: [1, 2, 3] },
    properties: { type: 'earthquake', mag: 6, place: 'Sea', time: noon, title: 'M 6.0 - Sea', url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us1' } };
  let later = false;
  const service = createNewsService({
    archive: createArchive({ path: join(dir, 'news.sqlite') }),
    fetch: async (url) => {
      const { id } = sources.find((s) => s.feed === url);
      if (id === 'usgs') return new Response(JSON.stringify({ type: 'FeatureCollection', features: later ? [quake] : [] }));
      if (id === 'un') return new Response(`<rss><channel><title>UN</title>${later ? story('dated', noon) + story('timed', noon + 60e3) : ''}</channel></rss>`);
      throw new Error('offline');
    },
  });
  t.after(() => service.stop());
  service.start();
  await settle();
  later = true;
  t.mock.timers.tick(12 * 3600e3 + 120e3);
  await settle();
  const of = (id) => service.status().sources.find((s) => s.id === id);
  assert.deepEqual([of('usgs').items, of('usgs').latency], [1, { since: START, ...NO_LATENCY }]);
  assert.deepEqual([of('un').items, of('un').latency.samples], [2, 1], 'only the article with a real time counts');
});

test('a page reissued under a new id is measured once, from its first sight', async (t) => {
  const w = setup(t);
  w.service.start();
  await settle();
  w.items = [item('page', 50, 'page#0')];
  await w.wait(60);
  w.items = [item('page', 50, 'page#1')];
  await w.wait(3600);
  assert.deepEqual(w.bbc().latency, { since: START, samples: 1, medianMs: 10e3, p95Ms: 10e3 });
});

test('after a restart, what was missed meanwhile is not mistaken for latency', async (t) => {
  const w = setup(t);
  w.service.start();
  await settle();
  w.items = [item('before', 50)];
  await w.wait(60);
  w.restart();
  await w.wait(3600);
  w.items.push(item('meanwhile', 1800));
  w.service.start();
  await settle();
  assert.deepEqual(w.bbc().latency, { since: START + 3660e3, ...NO_LATENCY });
  w.items.push(item('after', 3700));
  await w.wait(60);
  assert.deepEqual(w.bbc().latency, { since: START + 3660e3, samples: 1, medianMs: 20e3, p95Ms: 20e3 });
});

test('the 95th percentile is a delay that was really measured', async (t) => {
  const w = setup(t);
  w.service.start();
  await settle();
  w.items = Array.from({ length: 40 }, (_, i) => item(`n${i}`, 60 - (i + 1)));
  await w.wait(60);
  assert.deepEqual(w.bbc().latency, { since: START, samples: 40, medianMs: 20500, p95Ms: 38e3 });
});

test('a locked archive shows as degraded with what waits for it, then recovers', async (t) => {
  const w = setup(t);
  w.service.start();
  await settle();
  assert.deepEqual(w.service.status().archive, { enabled: true, degraded: false, unsaved: 0 });
  const other = new DatabaseSync(w.path);
  t.after(() => other.close());
  other.exec('BEGIN IMMEDIATE');
  w.items = [item('a', 50)];
  await w.wait(60);
  assert.deepEqual(w.service.status().archive, { enabled: true, degraded: true, unsaved: 1 });
  other.exec('ROLLBACK');
  await w.wait(60);
  assert.deepEqual(w.service.status().archive, { enabled: true, degraded: false, unsaved: 0 });
  assert.equal(w.bbc().latency.samples, 1, 'with its true first sight');
  assert.equal(w.bbc().latency.medianMs, 10e3);
});

test('an unusable or missing archive leaves the rest of the status working', async (t) => {
  const w = setup(t, { prepare: (path) => writeFileSync(path, 'not a database '.repeat(100)) });
  w.items = [item('a', 1)];
  w.service.start();
  await settle();
  const { archive, sources: [bbc] } = w.service.status();
  assert.deepEqual(archive, { enabled: true, degraded: true, unsaved: 1 });
  assert.deepEqual([bbc.items, bbc.latency.samples, bbc.latency.medianMs], [1, 0, null]);
});

test('without an archive there is no latency to report', async (t) => {
  const w = setup(t, { archived: false });
  w.service.start();
  await settle();
  assert.deepEqual(w.service.status().archive, { enabled: false, degraded: false, unsaved: 0 });
  assert.deepEqual(w.bbc().latency, { since: START, ...NO_LATENCY });
});
