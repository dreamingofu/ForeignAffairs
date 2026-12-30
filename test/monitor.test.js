import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_BASE, judgeStatus, main, readOptions } from '../scripts/monitor.mjs';
import { createNewsService } from '../server/news.js';
import { sources } from '../src/data/sources.js';

// Nothing here uses the network or a real clock: requests, time and pauses are all replaced.
const NOW = Date.parse('2026-12-29T12:00:00Z');
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const PAGE = '<!doctype html><title>Meridian</title><script type="module" crossorigin src="/assets/index-1.js"></script>';

const source = (id, changes = {}) => ({
  id, lastAttemptAt: NOW - 40 * SECOND, lastSuccessAt: NOW - 39 * SECOND, nextDueAt: NOW + 20 * SECOND, durationMs: SECOND, items: 5, consecutiveFailures: 0,
  latency: { since: NOW - HOUR, samples: 0, medianMs: null, p95Ms: null }, ...changes,
});
const status = ({ sources = [source('one'), source('two')], collector, archive, now = NOW } = {}) => ({
  now,
  collector: { state: 'running', startedAt: NOW - 5 * HOUR, degraded: sources.some((s) => s.consecutiveFailures > 0), ...collector },
  archive: { enabled: true, degraded: false, unsaved: 0, ...archive },
  sources,
});
/** What a source looks like that worked until `age` ago and has failed since. */
const failing = (id, age, failures = 1) => source(id, { lastSuccessAt: NOW - age, consecutiveFailures: failures });

const LEVELS = ['OK', 'DEGRADED', 'FAILED'];
const judge = (value, times = { sentAt: NOW, receivedAt: NOW }) => {
  const notes = judgeStatus(value, times);
  return { level: LEVELS[Math.max(...notes.map((n) => n.level))], text: notes.filter((n) => n.level).map((n) => n.text).join('\n'), all: notes.map((n) => n.text).join('\n') };
};

const reply = (body, type = 'application/json', init = {}) => () => new Response(body, { ...init, headers: { 'Content-Type': type, ...init.headers } });
const json = (value, init) => reply(JSON.stringify(value), 'application/json; charset=utf-8', init);
const news = (changes = {}) => ({
  items: [{ id: 'live-1', title: 'A', link: 'https://example.org/1' }],
  sources: [{ id: 'one', fetchedAt: NOW, stale: false, error: null }], archiveItems: [], archiveSince: null, archiveError: false, ...changes,
});
const refused = () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); };
const silent = ({ signal }) => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); });

/** Runs the command against a site made of `routes`. A list of answers is used up one by one, and its last one stays. */
async function run(args = [], routes = {}, { env = {}, timeout = 10 * SECOND } = {}) {
  const site = {
    '/': reply(PAGE, 'text/html; charset=utf-8'),
    '/assets/index-1.js': reply('export {};', 'text/javascript'),
    '/healthz': reply('ok', 'text/plain'),
    '/api/news/status': () => json(status({ now: clock }))(),
    '/api/news': json(news()),
    '/api/news/stream': reply(': connected\n\n', 'text/event-stream; charset=utf-8'),
    ...routes,
  };
  let clock = NOW;
  const calls = [];
  const lines = [];
  const pauses = [];
  const code = await main(args, {
    env, timeout,
    print: (line) => lines.push(line),
    now: () => clock,
    sleep: async (ms) => { pauses.push(ms); clock += ms; },
    fetch: async (url, options) => {
      const { origin, pathname } = new URL(url);
      calls.push({ origin, path: pathname, options });
      const route = site[pathname];
      const answer = Array.isArray(route) ? (route.length > 1 ? route.shift() : route[0]) : route;
      return answer ? answer(options) : new Response('Not found', { status: 404 });
    },
  });
  return { code, calls, pauses, output: lines.join('\n'), count: (path) => calls.filter((c) => c.path === path).length };
}

test('a healthy site passes, and only the four basic addresses are read', async () => {
  const r = await run();
  assert.equal(r.code, 0, r.output);
  assert.match(r.output, /Result: OK/);
  assert.deepEqual(r.calls.map((c) => c.path).toSorted(), ['/', '/api/news/status', '/assets/index-1.js', '/healthz']);
  assert.ok(r.calls.every((c) => c.origin === DEFAULT_BASE));
  assert.ok(r.calls.every((c) => (c.options.method ?? 'GET') === 'GET' && c.options.signal && c.options.redirect === 'manual'));
  assert.deepEqual(r.pauses, []);
});

test('the address must be HTTPS, or HTTP on this machine, and nothing but an origin', () => {
  const base = (value) => readOptions(['--base', value]).base;
  assert.equal(readOptions([]).base, 'https://meridian.felipejmiranda.com');
  assert.equal(base('http://localhost:4174'), 'http://localhost:4174');
  assert.equal(base('http://127.0.0.1:4174/'), 'http://127.0.0.1:4174');
  assert.equal(base('http://[::1]:4174'), 'http://[::1]:4174');
  assert.equal(base('https://new-host.example'), 'https://new-host.example');
  for (const bad of ['http://example.org', 'http://127.example.org', 'http://localhost.example.org', 'http://192.168.1.4:4174', 'file:///etc/passwd', 'ftp://localhost',
    'https://user:secret@example.org', 'https://example.org/path', 'https://example.org/?a=1', 'https://example.org/#a', 'example.org', '']) {
    assert.throws(() => base(bad), /--base/, bad);
  }
});

test('wrong usage is told apart from an outage, asks nothing and repeats no credentials', async () => {
  for (const args of [['--base', 'https://user:secret@example.org'], ['--unknown'], ['extra'], ['--wait', 'soon'], ['--wait', '901'], ['--wait', '-1']]) {
    const r = await run(args);
    assert.equal(r.code, 2, args.join(' '));
    assert.equal(r.calls.length, 0);
    assert.doesNotMatch(r.output, /secret/);
  }
});

test('one failing source is visible as degraded without failing the run', async () => {
  const r = await run([], { '/api/news/status': json(status({ sources: [source('one'), failing('two', 3 * MINUTE, 2)] })) });
  assert.equal(r.code, 0, r.output);
  assert.match(r.output, /DEGRADED .*two: 2 failures in a row/);
  assert.match(r.output, /Result: DEGRADED/);
  const strict = await run(['--strict'], { '/api/news/status': json(status({ sources: [source('one'), failing('two', 3 * MINUTE, 2)] })) });
  assert.equal(strict.code, 1);
});

test('a source without success for 30 minutes counts as broken, however few attempts that took', () => {
  assert.equal(judge(status({ sources: [source('one'), failing('two', 30 * MINUTE, 9)] })).level, 'DEGRADED');
  const broken = judge(status({ sources: [source('one'), failing('two', 31 * MINUTE, 1)] }));
  assert.equal(broken.level, 'FAILED');
  assert.match(broken.text, /two: .*31 min/);
});

test('a source that never loaded is measured from the start of the collector', () => {
  const sources = [source('one'), source('two', { lastSuccessAt: null, items: 0, consecutiveFailures: 3 })];
  assert.equal(judge(status({ sources, collector: { startedAt: NOW - 5 * MINUTE } })).level, 'DEGRADED');
  assert.equal(judge(status({ sources, collector: { startedAt: NOW - 31 * MINUTE } })).level, 'FAILED');
});

test('any number of sources is accepted except none, and a feed may be empty', () => {
  for (const ids of [['new'], ['a', 'b', 'c', 'd', 'e', 'f']]) assert.equal(judge(status({ sources: ids.map((id) => source(id)) })).level, 'OK');
  const empty = judge(status({ sources: [source('one'), source('quiet', { items: 0 })] }));
  assert.equal(empty.level, 'OK');
  assert.match(empty.all, /quiet: 0 items/);
  assert.equal(judge(status({ sources: [] })).level, 'FAILED');
});

test('a collector that does not run fails, although the server answers 200', () => {
  for (const state of ['idle', 'stopped', 'paused\n::error::x', undefined]) {
    const r = judge(status({ collector: { state } }));
    assert.equal(r.level, 'FAILED');
    assert.doesNotMatch(r.text, /::error/);
  }
});

test('a collector that claims to run but missed its own schedule is stale', () => {
  const due = (ms) => source('two', { nextDueAt: NOW - ms });
  assert.equal(judge(status({ sources: [source('one'), due(MINUTE)] })).level, 'OK');
  assert.equal(judge(status({ sources: [source('one'), due(3 * MINUTE)] })).level, 'FAILED');
  const asking = (ms) => source('two', { nextDueAt: null, lastAttemptAt: NOW - ms });
  assert.equal(judge(status({ sources: [source('one'), asking(9 * SECOND)] })).level, 'OK', 'a request on its way');
  assert.equal(judge(status({ sources: [source('one'), asking(3 * MINUTE)] })).level, 'FAILED', 'a request that never ended');
});

test('no news from any source fails sooner than one broken source', () => {
  assert.equal(judge(status({ sources: [failing('one', 9 * MINUTE), failing('two', 9 * MINUTE)] })).level, 'DEGRADED');
  assert.equal(judge(status({ sources: [failing('one', 11 * MINUTE), failing('two', 12 * MINUTE)] })).level, 'FAILED');
  const never = { lastSuccessAt: null, consecutiveFailures: 1 };
  assert.equal(judge(status({ collector: { startedAt: NOW - MINUTE }, sources: [source('one', never), source('two', never)] })).level, 'FAILED');
});

test('the server clock is compared with the time the request took', () => {
  const at = (now) => judge(status({ now }), { sentAt: NOW - 8 * SECOND, receivedAt: NOW }).level;
  const shifted = (ms) => judge({ ...status({ sources: [source('one', { lastAttemptAt: NOW + ms, lastSuccessAt: NOW + ms, nextDueAt: NOW + ms + MINUTE })] }), now: NOW + ms });
  assert.equal(at(NOW - 5 * SECOND), 'OK');
  assert.equal(shifted(20 * SECOND).level, 'OK');
  for (const ms of [MINUTE, -MINUTE]) assert.equal(shifted(ms).level, 'DEGRADED');
  for (const ms of [6 * MINUTE, -6 * MINUTE]) assert.equal(shifted(ms).level, 'FAILED', 'also a cached answer');
  assert.match(shifted(-6 * MINUTE).text, /clock.*behind/);
});

test('times in the future of the server prove no freshness', () => {
  assert.equal(judge(status({ sources: [source('one'), source('two', { lastSuccessAt: NOW + HOUR })] })).level, 'FAILED');
});

test('an archive that cannot store is degraded', () => {
  const degraded = judge(status({ archive: { degraded: true, unsaved: 12 } }));
  assert.equal(degraded.level, 'DEGRADED');
  assert.match(degraded.text, /archive.*12/i);
  assert.equal(judge(status({ archive: { enabled: false } })).level, 'DEGRADED');
});

test('a status in another shape fails instead of passing unseen', () => {
  const ok = status();
  for (const value of [null, [], {}, { ...ok, now: '2026' }, { ...ok, archive: undefined }, { ...ok, collector: null }, { ...ok, sources: {} }, { ...ok, sources: [null] },
    ...[{ id: 'a\n::error::x' }, { id: undefined }, { lastSuccessAt: undefined }, { lastSuccessAt: 'x' }, { nextDueAt: 'x' }, { consecutiveFailures: undefined }, { items: -1 }]
      .map((changes) => status({ sources: [source('one'), source('two', changes)] })), status({ sources: [source('one'), source('one')] })]) {
    const r = judge(value);
    assert.equal(r.level, 'FAILED', JSON.stringify(value));
    assert.doesNotMatch(r.all, /::error/);
  }
});

test('a passing problem is retried a limited number of times', async () => {
  const healed = await run([], { '/healthz': [refused, reply('', 'text/plain', { status: 502 }), reply('ok', 'text/plain')] });
  assert.equal(healed.code, 0, healed.output);
  assert.equal(healed.count('/healthz'), 3);
  const down = await run([], { '/healthz': refused });
  assert.equal(down.code, 1);
  assert.equal(down.count('/healthz'), 3);
  assert.match(down.output, /FAILED .*healthz.*ECONNREFUSED/);
  const awake = await run([], { '/api/news/status': [json(status({ sources: [source('one', { nextDueAt: NOW - HOUR })] })), json(status())] });
  assert.equal(awake.code, 0, 'a phone that just woke up');
});

test('an answer that will not change by itself is not retried', async () => {
  for (const code of [302, 403, 404]) {
    const r = await run([], { '/healthz': () => new Response(null, { status: code, headers: { Location: 'https://login.example/?token=secret' } }) });
    assert.equal(r.code, 1);
    assert.equal(r.count('/healthz'), 1);
    assert.match(r.output, new RegExp(`status ${code}`));
    assert.doesNotMatch(r.output, /secret/);
  }
});

test('a silent server is given up on, before or during its answer', async () => {
  const stuck = ({ signal }) => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('o'));
      signal.addEventListener('abort', () => controller.error(signal.reason));
    },
  }));
  for (const answer of [silent, stuck]) {
    const r = await run([], { '/healthz': answer }, { timeout: 5 });
    assert.equal(r.code, 1);
    assert.equal(r.count('/healthz'), 3);
    assert.match(r.output, /healthz.*no complete answer/i);
  }
});

test('status 200 is not enough for any address', async () => {
  const html = (body) => reply(body, 'text/html');
  const wrong = [
    ['/', html('<title>Domain parked</title>')], ['/', html('<title>Meridian</title>')], ['/', reply(PAGE, 'text/plain')],
    ['/', html(PAGE.replace('/assets', 'https://elsewhere.example/assets'))],
    ['/assets/index-1.js', html(PAGE)], ['/assets/index-1.js', undefined],
    ['/healthz', html(PAGE)], ['/api/news/status', html(PAGE)], ['/api/news/status', reply('{"now":')],
  ];
  for (const [path, answer] of wrong) {
    const r = await run([], { [path]: answer });
    assert.equal(r.code, 1, `${path}\n${r.output}`);
    assert.ok(r.calls.every((c) => c.origin === DEFAULT_BASE), 'no other site is asked');
  }
});

test('--live also reads the news and the first message of the stream', async () => {
  const r = await run(['--live']);
  assert.equal(r.code, 0, r.output);
  assert.deepEqual([r.count('/api/news'), r.count('/api/news/stream')], [1, 1]);
  assert.match(r.output, /1 current and 0 archived/);
  assert.equal((await run(['--live'], { '/api/news': json(news({ items: [] })) })).code, 0, 'no items is possible');
  assert.match((await run(['--live'], { '/api/news': json(news({ archiveError: true })) })).output, /Result: DEGRADED/);
  for (const body of [{}, null, news({ items: [{ id: 'x' }] }), news({ sources: [{ id: 'one', fetchedAt: null }] })]) {
    assert.equal((await run(['--live'], { '/api/news': json(body) })).code, 1, JSON.stringify(body));
  }
});

test('--live lets go of the endless stream, and rejects one that stays silent', async () => {
  let released = false;
  const endless = (text) => ({ signal }) => new Response(new ReadableStream({
    start(controller) {
      if (text) controller.enqueue(new TextEncoder().encode(text));
      signal.addEventListener('abort', () => { released = true; try { controller.error(signal.reason); } catch { /* Closed already. */ } });
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } });
  assert.equal((await run(['--live'], { '/api/news/stream': endless(': connected\n\n') })).code, 0);
  assert.ok(released);
  assert.equal((await run(['--live'], { '/api/news/stream': endless('') }, { timeout: 5 })).code, 1);
  const full = await run(['--live'], { '/api/news/stream': () => new Response(null, { status: 503, headers: { 'Retry-After': '60' } }) });
  assert.equal(full.code, 0, 'pages then use a timer');
  assert.match(full.output, /DEGRADED .*stream/);
});

test('--wait repeats until a new host is ready, or the time is up', async () => {
  const slow = await run(['--wait', '60'], { '/healthz': [...Array(5).fill(refused), reply('ok', 'text/plain')] });
  assert.equal(slow.code, 0, slow.output);
  assert.equal(slow.count('/healthz'), 6);
  const never = await run(['--wait', '60'], { '/healthz': refused });
  assert.equal(never.code, 1);
  assert.ok(never.pauses.length < 40);
  const strict = await run(['--strict', '--wait', '60'], { '/api/news/status': [json(status({ archive: { degraded: true } })), () => json(status())()] });
  assert.equal(strict.code, 0, 'with --strict, degraded is not ready yet');
});

test('GitHub gets one annotation per problem, and only there', async () => {
  const routes = { '/healthz': refused, '/api/news/status': json(status({ archive: { degraded: true } })) };
  const r = await run([], routes, { env: { GITHUB_ACTIONS: 'true' } });
  assert.equal(r.output.match(/^::error /gm).length, 1);
  assert.equal(r.output.match(/^::warning /gm).length, 1);
  assert.doesNotMatch((await run([], routes)).output, /^::/m);
});

test('one missed answer of the slowest feed does not count as an outage', () => {
  const longest = Math.max(...sources.map((s) => s.minWait ?? 0));
  const missed = source('slow', { lastAttemptAt: NOW, lastSuccessAt: NOW - 2 * longest, nextDueAt: NOW + longest, consecutiveFailures: 1 });
  assert.equal(judge(status({ sources: [source('one'), missed] })).level, 'DEGRADED');
});

test('the monitor understands what this version of Meridian really answers', async (t) => {
  const rss = '<rss><channel><title>A feed without items</title></channel></rss>';
  const quakes = '{"type":"FeatureCollection","features":[]}'; // USGS answers so in a week without significant earthquakes.
  const service = createNewsService({ now: () => NOW, fetch: async (url) => new Response(url.endsWith('.geojson') ? quakes : rss) });
  t.after(() => service.stop());
  const { body } = await service.getEncoded();
  await new Promise(setImmediate);
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const r = await run(['--live'], {
    '/': reply(page, 'text/html'), '/src/main.js': reply('', 'text/javascript'),
    '/api/news': reply(body), '/api/news/status': json(service.status()),
  });
  assert.equal(r.code, 0, r.output);
  assert.match(r.output, /bbc: 0 items/);
  assert.match(r.output, /^OK +status +usgs: 0 items/m);
  assert.deepEqual(r.output.match(/DEGRADED +status .*/g).length, 1, 'only the archive, which this service lacks');
});
