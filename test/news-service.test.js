import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createNewsService, newsHandler, streamHandler } from '../server/news.js';
import { sources } from '../src/data/sources.js';

const ids = sources.map((s) => s.id);
const others = ids.filter((id) => id !== 'bbc');
const quake = (title, i) => ({
  type: 'Feature', id: `us${i}`, geometry: { type: 'Point', coordinates: [43.7, 38.9, 10] },
  properties: { type: 'earthquake', title, mag: 5.8, place: 'Turkey', time: 0, url: `https://earthquake.usgs.gov/earthquakes/eventpage/us${i}` },
});
const feed = (id, ...titles) => (id === 'usgs' ? JSON.stringify({ type: 'FeatureCollection', features: titles.map(quake) }) : `<rss version="2.0"><channel>${titles.map((title) =>
  `<item><title>${title}</title><link>${new URL(sources.find((s) => s.id === id).home).origin}/${encodeURIComponent(title)}</link></item>`).join('')}</channel></rss>`);
/** Lets every answered request finish. Only timers and the date are mocked, so this takes no mocked time. */
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(setImmediate); };
const statusOf = (body, id) => body.sources.find((s) => s.id === id);

/** A service on a mocked clock whose feeds answer only when the test says so. */
function setup(t, options) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 0 });
  const requests = [];
  const service = createNewsService({
    ...options,
    fetch: (url, { signal, headers }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason));
      requests.push({ id: sources.find((s) => s.feed === url).id, at: Date.now(), headers: new Headers(headers), signal, resolve, reject });
    }),
  });
  t.after(() => service.stop());
  const sent = (id) => requests.filter((r) => r.id === id);
  return {
    service, requests, sent,
    get: async () => (await service.get()).body,
    /** Answers the newest request to `id`. */
    async answer(id, { titles = [`From ${id}`], body = feed(id, ...titles), status = 200, headers = {} } = {}) {
      sent(id).at(-1).resolve(new Response(status === 304 ? null : body, { status, headers }));
      await settle();
    },
    async wait(seconds) {
      t.mock.timers.tick(seconds * 1000);
      await settle();
    },
  };
}

test('starting asks every feed once, at the same time and without a request from a page', async (t) => {
  const { service, requests } = setup(t);
  assert.equal(requests.length, 0);
  service.start();
  service.start();
  assert.deepEqual(requests.map((r) => [r.id, r.at]), ids.map((id) => [id, 0]));
});

test('any number of page requests causes no feed request', async (t) => {
  const { service, requests, answer, get, wait } = setup(t);
  service.start();
  for (const id of ids) await answer(id, { headers: { 'Cache-Control': 'max-age=100' } });
  await wait(99);
  const bodies = await Promise.all(Array.from({ length: 20 }, get));
  assert.equal(requests.length, ids.length);
  assert.deepEqual(bodies[0].items.map((i) => i.source), ids);
  assert.deepEqual(bodies[0].sources, ids.map((id) => ({ id, fetchedAt: 0, stale: false, error: null })));
  await wait(1);
  const due = sources.filter((s) => (s.minWait ?? 0) <= 100e3).map((s) => s.id);
  assert.deepEqual(requests.slice(ids.length).map((r) => r.id).toSorted(), due.toSorted(), 'the feeds are asked again on their own schedule');
});

test('USGS is asked at most once a minute, whatever its headers say and however often it fails', async (t) => {
  const { service, sent, answer, wait } = setup(t);
  service.start();
  await answer('usgs', { headers: { 'Cache-Control': 'public, max-age=60', Age: '58' } });
  for (const [seconds, reply] of [[60, { status: 503 }], [60, { body: 'nonsense' }], [60, { headers: { 'Cache-Control': 'max-age=90' } }]]) {
    const before = sent('usgs').length;
    await wait(seconds - 1);
    assert.equal(sent('usgs').length, before);
    await wait(1);
    assert.equal(sent('usgs').length, before + 1);
    await answer('usgs', reply);
  }
  await wait(89);
  assert.equal(sent('usgs').length, 4);
  await wait(1);
  assert.equal(sent('usgs').length, 5, 'a longer freshness still counts');
});

test('sources that publish rarely, or share a publisher, are asked less often', async (t) => {
  const { service, sent, answer, wait } = setup(t);
  const slowest = { mundo: 60, eucouncil: 300, fcdo: 300, globalvoices: 600, ofac: 600 };
  service.start();
  for (const id of Object.keys(slowest)) await answer(id, { headers: { 'Cache-Control': 'no-store, max-age=1' } });
  for (let second = 1; second <= 600; second++) {
    await wait(1);
    if (sent('mundo').at(-1).at === Date.now()) await answer('mundo');
  }
  assert.deepEqual(sent('mundo').slice(0, 3).map((r) => r.at / 1000), [0, 60, 120]);
  for (const id of ['eucouncil', 'fcdo', 'globalvoices', 'ofac']) assert.equal(sent(id)[1].at / 1000, slowest[id], id);
});

test('a week without significant earthquakes is a healthy answer and replaces the last list', async (t) => {
  const { service, answer, wait, get } = setup(t);
  service.start();
  await answer('usgs');
  assert.deepEqual((await get()).items.map((i) => i.title), ['From usgs']);
  for (const id of ids.filter((i) => i !== 'usgs')) await answer(id, { headers: { 'Cache-Control': 'max-age=300' } });
  await wait(60);
  await answer('usgs', { titles: [] });
  const result = await service.get();
  assert.deepEqual([result.status, result.body.items.map((i) => i.source)], [200, ids.filter((i) => i !== 'usgs')]);
  assert.deepEqual(statusOf(result.body, 'usgs'), { id: 'usgs', fetchedAt: 60e3, stale: false, error: null });
  const { collector, sources: described } = service.status();
  const { items, consecutiveFailures, lastSuccessAt } = described.find((s) => s.id === 'usgs');
  assert.deepEqual([collector.degraded, items, consecutiveFailures, lastSuccessAt], [false, 0, 0, 60e3]);
});

test('a page never waits for a slow feed once any feed has loaded', async (t) => {
  const { service, answer } = setup(t);
  let result = null;
  service.get().then((value) => { result = value; });
  await settle();
  assert.equal(result, null, 'there is nothing to show yet');
  await answer('dw');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.items.map((i) => i.title), ['From dw']);
  const waiting = statusOf(result.body, 'bbc');
  assert.deepEqual([waiting.fetchedAt, waiting.stale], [null, false]);
  assert.match(waiting.error, /not answered yet/);
  await answer('bbc');
  assert.equal((await service.get()).body.items.length, 2);
});

test('each feed follows its own schedule', async (t) => {
  const { service, sent, answer, wait } = setup(t);
  service.start();
  await answer('bbc', { headers: { 'Cache-Control': 'max-age=4' } });
  await answer('dw', { headers: { 'Cache-Control': 'private, max-age=33' } });
  await answer('aljazeera', { headers: { 'Cache-Control': 'max-age=300', Age: '260' } });
  // France 24 has not answered, which holds up nobody.
  for (let second = 1; second <= 40; second++) {
    await wait(1);
    if (sent('bbc').at(-1).at === Date.now()) await answer('bbc', { headers: { 'Cache-Control': 'max-age=4' } });
  }
  assert.deepEqual(sent('bbc').map((r) => r.at / 1000), [0, 15, 30]);
  assert.deepEqual(sent('dw').map((r) => r.at / 1000), [0, 33]);
  assert.deepEqual(sent('aljazeera').map((r) => r.at / 1000), [0, 40]);
});

test('a silent feed is given up after ten seconds and never asked twice at once', async (t) => {
  const { service, sent, wait, get, answer } = setup(t);
  service.start();
  await answer('dw');
  await wait(9);
  assert.equal(sent('bbc').length, 1);
  assert.equal(sent('bbc')[0].signal.aborted, false);
  await wait(1);
  assert.equal(sent('bbc')[0].signal.aborted, true);
  assert.match(statusOf(await get(), 'bbc').error, /10 seconds/);
  await wait(14);
  assert.equal(sent('bbc').length, 1);
  await wait(1);
  assert.equal(sent('bbc').length, 2);
});

test('a feed that stops halfway through its answer is given up too', async (t) => {
  const { service, sent, wait, get, answer } = setup(t);
  service.start();
  await answer('dw');
  const { signal, resolve } = sent('bbc')[0];
  resolve(new Response(new ReadableStream({ start: (body) => signal.addEventListener('abort', () => body.error(signal.reason)) })));
  await settle();
  await wait(10);
  assert.match(statusOf(await get(), 'bbc').error, /10 seconds/);
  await wait(15);
  assert.equal(sent('bbc').length, 2);
});

test('an unchanged feed is confirmed without a download', async (t) => {
  const { service, sent, answer, wait, get } = setup(t);
  service.start();
  await answer('bbc', { headers: { ETag: 'W/"a"', 'Last-Modified': 'Tue, 29 Dec 2026 12:00:00 GMT', 'Cache-Control': 'max-age=20' } });
  assert.equal(sent('bbc')[0].headers.get('if-none-match'), null);
  await wait(20);
  assert.equal(sent('bbc')[1].headers.get('if-none-match'), 'W/"a"');
  assert.equal(sent('bbc')[1].headers.get('if-modified-since'), 'Tue, 29 Dec 2026 12:00:00 GMT');
  await answer('bbc', { status: 304, headers: { ETag: 'W/"b"' } });
  const body = await get();
  assert.deepEqual(body.items.map((i) => i.title), ['From bbc']);
  assert.deepEqual(statusOf(body, 'bbc'), { id: 'bbc', fetchedAt: 20e3, stale: false, error: null });
  await wait(20);
  assert.equal(sent('bbc').length, 3, 'the earlier max-age still applies when a 304 does not repeat it');
  assert.equal(sent('bbc')[2].headers.get('if-none-match'), 'W/"b"');
  await answer('bbc', { titles: ['New'] });
  assert.deepEqual((await get()).items.map((i) => i.title), ['New']);
  await wait(60);
  assert.equal(sent('bbc')[3].headers.get('if-none-match'), null, 'a new version without a validator drops the old one');
});

test('an answer that cannot be read leaves the good headlines and their validator in place', async (t) => {
  const { service, sent, answer, wait, get } = setup(t);
  service.start();
  await answer('bbc', { headers: { ETag: '"good"' } });
  await wait(60);
  await answer('bbc', { body: '<html></html>', headers: { ETag: '"bad"' } });
  const body = await get();
  assert.deepEqual(body.items.map((i) => i.title), ['From bbc']);
  const { fetchedAt, stale, error } = statusOf(body, 'bbc');
  assert.deepEqual([fetchedAt, stale], [0, true]);
  assert.match(error, /not a readable RSS feed/);
  await wait(15);
  assert.equal(sent('bbc')[2].headers.get('if-none-match'), '"good"');
  await answer('bbc', { status: 304 });
  assert.deepEqual(statusOf(await get(), 'bbc'), { id: 'bbc', fetchedAt: 75e3, stale: false, error: null });
});

test('a failing feed backs off alone, honours Retry-After and recovers', async (t) => {
  const { service, sent, answer, wait, get } = setup(t);
  const gaps = () => sent('bbc').map((r) => r.at / 1000).map((at, i, all) => at - (all[i - 1] ?? 0)).slice(1);
  service.start();
  for (const id of others) await answer(id, { headers: { 'Cache-Control': 'max-age=300' } });
  await answer('bbc', { status: 503 });
  assert.match(statusOf(await get(), 'bbc').error, /503/);
  await wait(15);
  await answer('bbc', { status: 503 });
  await wait(30);
  await answer('bbc', { status: 429, headers: { 'Retry-After': '100' } });
  await wait(99);
  assert.deepEqual(gaps(), [15, 30]);
  await wait(1);
  await answer('bbc', { headers: { 'Cache-Control': 'max-age=20' } });
  assert.equal(statusOf(await get(), 'bbc').error, null);
  await wait(20);
  await answer('bbc', { status: 500 });
  await wait(15);
  assert.deepEqual(gaps(), [15, 30, 100, 20, 15], 'a success resets the wait');
  assert.ok(others.every((id) => sent(id).length === 1));
});

test('a total outage is an error, not invented news', async (t) => {
  const { service, requests } = setup(t);
  let result = null;
  service.get().then((value) => { result = value; });
  for (const { reject } of requests.slice(1)) reject(new Error('offline'));
  await settle();
  assert.equal(result, null, 'one feed could still answer');
  requests[0].reject(new Error('offline'));
  await settle();
  assert.equal(result.status, 502);
  assert.deepEqual(result.body.items, []);
  assert.ok(result.body.sources.every((s) => s.error === 'offline' && s.fetchedAt === null && !s.stale));
});

test('subscribers hear about every result, after it can be read', async (t) => {
  const { service, answer, wait } = setup(t);
  const heard = [];
  const listener = { change: () => service.get().then(({ body }) => heard.push(statusOf(body, 'bbc').fetchedAt ?? statusOf(body, 'bbc').error)), close: () => {} };
  const unsubscribe = service.subscribe(listener);
  service.start();
  assert.equal(heard.length, 0);
  for (const id of others) await answer(id, { headers: { 'Cache-Control': 'max-age=300' } });
  assert.deepEqual(heard.splice(0), others.map(() => 'The feed has not answered yet'));
  await answer('bbc', { headers: { ETag: '"a"' } });
  await wait(60);
  await answer('bbc', { status: 304 });
  await wait(60);
  await answer('bbc', { status: 500 });
  assert.deepEqual(heard, [0, 60e3, 60e3]);
  unsubscribe();
  await wait(15);
  await answer('bbc');
  assert.equal(heard.length, 3);
});

test('stopping cancels requests and timers, frees waiting pages and ends subscriptions', async (t) => {
  const { service, requests, sent, answer, wait } = setup(t);
  const events = [];
  service.subscribe({ change: () => events.push('change'), close: () => events.push('close') });
  let result = null;
  service.get().then((value) => { result = value; });
  await settle();
  service.stop();
  service.stop();
  await settle();
  assert.equal(result.status, 502);
  assert.ok(requests.every((r) => r.signal.aborted));
  await answer('bbc');
  await wait(3600);
  service.start();
  await service.get();
  assert.equal(requests.length, ids.length);
  assert.equal(sent('bbc').length, 1);
  assert.deepEqual(events, ['close']);
  service.subscribe({ change: () => {}, close: () => events.push('late') });
  assert.deepEqual(events, ['close', 'late'], 'a stream opened too late is ended at once');
});

test('a scheduled refresh does not happen after stopping', async (t) => {
  const { service, requests, answer, wait } = setup(t);
  service.start();
  for (const id of ids) await answer(id);
  service.stop();
  await wait(3600);
  assert.equal(requests.length, ids.length);
});

/** The parts of an HTTP response that the handlers use. */
function fakeResponse() {
  const response = new EventEmitter();
  return Object.assign(response, {
    text: '', writableLength: 0, destroyed: false,
    writeHead(status, headers) { return Object.assign(response, { status, headers }); },
    write(chunk) { response.text += chunk; return true; },
    end(chunk = '') { response.text += chunk; response.ended = true; response.emit('close'); },
    destroy() { response.destroyed = true; response.emit('close'); },
  });
}

test('the stream sends unnamed messages, heartbeats and nothing after the page leaves', async (t) => {
  const { service, answer, wait } = setup(t);
  const response = fakeResponse();
  streamHandler(service)({ method: 'GET' }, response);
  assert.equal(response.status, 200);
  assert.match(response.headers['Content-Type'], /^text\/event-stream/);
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.match(response.text, /^:.*\n\n$/, 'only a comment, which opens the stream');
  response.text = '';
  service.start();
  await answer('bbc', { headers: { 'Cache-Control': 'max-age=300' } });
  assert.equal(response.text, 'data: change\n\n');
  response.text = '';
  for (const id of others) await answer(id, { headers: { 'Cache-Control': 'max-age=300' } });
  response.text = '';
  await wait(20);
  assert.match(response.text, /^:.*\n\n$/);
  response.emit('close');
  response.text = '';
  await wait(600);
  assert.equal(response.text, '');
});

test('a page that has stopped reading is disconnected instead of filling memory', async (t) => {
  const { service, wait } = setup(t);
  const response = fakeResponse();
  streamHandler(service)({ method: 'GET' }, response);
  response.writableLength = 1e6;
  await wait(20);
  assert.equal(response.destroyed, true);
});

test('stopping ends open streams', (t) => {
  const { service } = setup(t);
  const response = fakeResponse();
  streamHandler(service)({ method: 'GET' }, response);
  service.stop();
  assert.equal(response.ended, true);
});

test('both endpoints only answer GET', async (t) => {
  const { service, requests } = setup(t);
  for (const handler of [newsHandler(service), streamHandler(service)]) {
    const response = fakeResponse();
    await handler({ method: 'POST' }, response);
    assert.deepEqual([response.status, response.headers.Allow, response.ended], [405, 'GET', true]);
  }
  assert.equal(requests.length, 0);
});

/** An archive that counts how often it is read, and returns `held`. */
function stubArchive(held = []) {
  const archive = {
    reads: 0, held, works: true,
    record: () => archive.works,
    read: () => { archive.reads++; return { ok: true, items: archive.held, since: null }; },
    firstSightings: () => ({ ok: true, rows: [] }),
    close: () => {},
  };
  return archive;
}
/** What a page receives from `GET /api/news`. */
async function page(handler) {
  const response = fakeResponse();
  await handler({ method: 'GET' }, response);
  return { status: response.status, headers: response.headers, body: JSON.parse(response.text) };
}

test('pages share one prepared answer until the next feed result, whatever that is', async (t) => {
  const archive = stubArchive();
  const { service, answer, wait } = setup(t, { archive });
  const handler = newsHandler(service);
  // Every page asks at once, as they do after a notification.
  let pages = [];
  service.subscribe({ change: () => { pages = Array.from({ length: 50 }, () => page(handler)); }, close: () => {} });
  service.start();
  for (const id of others) await answer(id, { headers: { 'Cache-Control': 'max-age=300' } });

  const outcomes = [
    [{ titles: ['One'], headers: { ETag: '"a"' } }, 60, { title: 'One', fetchedAt: 0, error: null }],
    [{ status: 304 }, 60, { title: 'One', fetchedAt: 60e3, error: null }],
    [{ status: 500 }, 15, { title: 'One', fetchedAt: 60e3, error: 'The feed answered with status 500' }],
    [{ body: 'nonsense' }, 30, { title: 'One', fetchedAt: 60e3, error: 'The response was not a readable RSS feed' }],
    [{ titles: ['Two'] }, 0, { title: 'Two', fetchedAt: 165e3, error: null }],
  ];
  for (const [reply, pause, { title, fetchedAt, error }] of outcomes) {
    archive.reads = 0;
    await answer('bbc', reply);
    const received = await Promise.all(pages);
    assert.equal(archive.reads, 1, JSON.stringify(reply));
    for (const { status, headers, body } of received) {
      assert.deepEqual([status, headers['Content-Type'], headers['Cache-Control']], [200, 'application/json; charset=utf-8', 'no-store']);
      assert.equal(body.items.find((i) => i.source === 'bbc').title, title);
      const { fetchedAt: at, error: message } = statusOf(body, 'bbc');
      assert.deepEqual([at, message], [fetchedAt, error]);
    }
    assert.deepEqual(received[0].body, (await service.get()).body);
    await wait(pause);
  }
});

test('a prepared answer is used for five seconds at most', async (t) => {
  const archive = stubArchive(['old']);
  const { service, answer, wait } = setup(t, { archive });
  const handler = newsHandler(service);
  service.start();
  for (const id of ids) await answer(id, { headers: { 'Cache-Control': 'max-age=300' } });
  assert.deepEqual((await page(handler)).body.archiveItems, ['old']);
  archive.held = ['new'];
  await wait(4);
  assert.deepEqual((await page(handler)).body.archiveItems, ['old']);
  assert.equal(archive.reads, 1);
  await wait(1);
  assert.deepEqual((await page(handler)).body.archiveItems, ['new']);
  assert.equal(archive.reads, 2);
});

test('an outage and an archive problem are not remembered past the next result', async (t) => {
  const archive = stubArchive();
  const { service, answer, wait } = setup(t, { archive });
  const handler = newsHandler(service);
  service.start();
  archive.works = false;
  for (const id of ids) await answer(id, { status: 500 });
  const outage = await page(handler);
  assert.deepEqual([outage.status, outage.body.items, outage.body.archiveError], [502, [], true]);
  archive.works = true;
  await wait(15);
  await answer('bbc');
  const recovered = await page(handler);
  assert.deepEqual([recovered.status, recovered.body.items.length, recovered.body.archiveError], [200, 1, false]);
});

test('streams are limited, and the excess is told to come back later', async (t) => {
  const { service, answer } = setup(t);
  const handler = streamHandler(service);
  const open = () => {
    const response = fakeResponse();
    handler({ method: 'GET' }, response);
    return response;
  };
  service.start();
  const streams = Array.from({ length: 64 }, open);
  assert.ok(streams.every((s) => s.status === 200 && !s.ended));
  const refused = open();
  assert.deepEqual([refused.status, refused.headers, refused.text, refused.ended], [503, { 'Retry-After': '60', 'Cache-Control': 'no-store' }, '', true]);
  refused.emit('close');
  assert.equal(open().status, 503, 'a refusal frees no place');

  await answer('bbc');
  assert.ok(streams.every((s) => s.text.endsWith('data: change\n\n')), 'open streams are unaffected');
  assert.equal(refused.text, '');
  streams[0].emit('close');
  streams[0].emit('close');
  assert.equal(open().status, 200, 'a page that leaves makes room for one');
  assert.equal(open().status, 503);
  streams[1].writableLength = 1e6;
  await answer('dw');
  assert.equal(streams[1].destroyed, true);
  assert.equal(open().status, 200, 'and so does a page that was dropped');
});
