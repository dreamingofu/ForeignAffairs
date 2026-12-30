import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { createApp } from '../server/app.js';
import { createNewsService } from '../server/news.js';
import { newsPlugin } from '../server/vite.js';
import { sources } from '../src/data/sources.js';

const slow = sources.findIndex((s) => s.id === 'france24');

// These use real sockets on ports the system picks. Only the feeds are replaced.
// USGS answers with a valid empty list, as it does in a week without significant earthquakes.
function fakeFeeds() {
  const feeds = { calls: 0, signals: [] };
  feeds.createService = () => createNewsService({ fetch: async (url, { signal }) => {
    feeds.calls++;
    feeds.signals.push(signal);
    const source = sources.find((s) => s.feed === url);
    if (source.id === 'france24') await new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); });
    if (source.format === 'geojson') return new Response('{"type":"FeatureCollection","features":[]}');
    return new Response(`<rss><channel><item><title>From ${source.id}</title><link>https://${source.hosts[0]}/1</link></item></channel></rss>`);
  } });
  return feeds;
}

function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'meridian-server-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Map</title>');
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'a.js'), 'export {};');
  return dir;
}

async function openStream(origin) {
  const response = await fetch(`${origin}/api/news/stream`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = '';
  return {
    response,
    async until(pattern) {
      while (!pattern.test(text)) {
        const { done, value } = await reader.read();
        if (done) throw new Error(`The stream ended after: ${text}`);
        text += value;
      }
    },
    /** Resolves when the server ends the stream, politely or not. */
    async ended() {
      try { while (!(await reader.read()).done); } catch { /* The connection was cut. */ }
    },
  };
}

async function checkNews(origin, feeds) {
  const response = await fetch(`${origin}/api/news`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);
  const body = await response.json();
  assert.deepEqual(Object.keys(body), ['items', 'sources', 'archiveItems', 'archiveSince', 'archiveError']);
  assert.deepEqual(body.items.map((i) => i.title), ['From bbc', 'From aljazeera', 'From dw', 'From un', 'From mundo', 'From globalvoices', 'From eucouncil', 'From fcdo', 'From ofac']);
  await Promise.all([1, 2, 3].map(() => fetch(`${origin}/api/news`).then((r) => r.text())));
  const status = await (await fetch(`${origin}/api/news/status`)).json();
  assert.deepEqual([status.collector.state, status.sources.map((s) => [s.id, s.items, s.lastSuccessAt !== null])], ['running', [
    ['bbc', 1, true], ['aljazeera', 1, true], ['dw', 1, true], ['france24', 0, false], ['un', 1, true], ['usgs', 0, true],
    ['mundo', 1, true], ['globalvoices', 1, true], ['eucouncil', 1, true], ['fcdo', 1, true], ['ofac', 1, true],
  ]]);
  assert.equal(feeds.calls, sources.length, 'pages cause no feed requests');
}

/** A running production server. */
async function listen(t) {
  const feeds = fakeFeeds();
  const root = folder(t);
  const app = createApp({ service: feeds.createService(), root });
  t.after(() => app.shutdown());
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  return { app, feeds, root, origin: `http://127.0.0.1:${app.server.address().port}` };
}

test('the production server collects from the moment it listens and lets go of everything on shutdown', { timeout: 20e3 }, async (t) => {
  const feeds = fakeFeeds();
  const app = createApp({ service: feeds.createService(), root: folder(t) });
  t.after(() => app.shutdown());
  assert.equal(feeds.calls, 0);
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  assert.equal(feeds.calls, sources.length);
  const origin = `http://127.0.0.1:${app.server.address().port}`;
  const stream = await openStream(origin);
  assert.match(stream.response.headers.get('content-type'), /^text\/event-stream/);
  assert.equal(stream.response.headers.get('x-accel-buffering'), 'no', 'a proxy must pass messages on at once');
  await stream.until(/^:/);
  await checkNews(origin, feeds);

  const closed = once(app.server, 'close');
  app.shutdown();
  app.shutdown();
  await Promise.all([closed, stream.ended()]);
  assert.ok(feeds.signals[slow].aborted);
});

test('the production server still serves the built site and nothing outside it', { timeout: 20e3 }, async (t) => {
  const app = createApp({ service: fakeFeeds().createService(), root: folder(t) });
  t.after(() => app.shutdown());
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const read = async (path) => {
    const response = await fetch(`http://127.0.0.1:${app.server.address().port}${path}`);
    return [response.status, response.headers.get('content-type'), response.headers.get('cache-control'), await response.text()];
  };
  assert.deepEqual(await read('/'), [200, 'text/html; charset=utf-8', 'no-cache', '<!doctype html><title>Map</title>']);
  assert.deepEqual(await read('/assets/a.js'), [200, 'text/javascript', 'max-age=31536000, immutable', 'export {};']);
  for (const path of ['/missing', '/assets', '/..%2f..%2fetc%2fpasswd', '/%E0%A4%A', '/api/news/other']) assert.equal((await read(path))[0], 404, path);
});

test('a health check answers without touching the news', { timeout: 20e3 }, async (t) => {
  const { feeds, origin } = await listen(t);
  const get = await fetch(`${origin}/healthz`);
  assert.deepEqual([get.status, get.headers.get('cache-control'), await get.text()], [200, 'no-store', 'ok']);
  const head = await fetch(`${origin}/healthz`, { method: 'HEAD' });
  assert.deepEqual([head.status, head.headers.get('content-length'), await head.text()], [200, '2', '']);
  const post = await fetch(`${origin}/healthz`, { method: 'POST' });
  assert.deepEqual([post.status, post.headers.get('allow')], [405, 'GET, HEAD']);
  assert.equal(feeds.calls, sources.length, 'only what the collector asked for itself');
});

test('a file that cannot be opened ends one response, not the server', { timeout: 20e3, skip: process.getuid?.() === 0 && 'root can open everything' }, async (t) => {
  const { origin, root } = await listen(t);
  chmodSync(join(root, 'assets', 'a.js'), 0);
  await assert.rejects(async () => (await fetch(`${origin}/assets/a.js`)).text());
  assert.equal((await fetch(origin)).status, 200);
});

test('the development server does the same, and a restart leaves one collector', { timeout: 60e3 }, async (t) => {
  const feeds = fakeFeeds();
  const root = folder(t);
  const services = [];
  const createService = () => {
    const service = feeds.createService();
    services.push(service);
    return service;
  };
  const vite = await createServer({
    root, configFile: false, logLevel: 'silent', cacheDir: join(root, '.vite'),
    server: { host: '127.0.0.1', port: 0, watch: null, ws: false }, optimizeDeps: { noDiscovery: true },
    plugins: [newsPlugin({ createService })],
  });
  t.after(() => vite.close());
  assert.equal(feeds.calls, 0);
  await vite.listen();
  assert.equal(feeds.calls, sources.length);
  const origin = () => `http://127.0.0.1:${vite.httpServer.address().port}`;
  const stream = await openStream(origin());
  assert.match(stream.response.headers.get('content-type'), /^text\/event-stream/);
  await stream.until(/^:/);
  await checkNews(origin(), feeds);

  const first = feeds.signals.splice(0);
  feeds.calls = 0;
  await Promise.all([vite.restart(), stream.ended()]);
  assert.equal(services.length, 2);
  assert.ok(first[slow].aborted, 'the old collector let go of its slow feed');
  assert.equal(feeds.calls, sources.length);
  await (await openStream(origin())).until(/^:/);
  await checkNews(origin(), feeds);
  await vite.close();
  assert.ok(feeds.signals[slow].aborted);
});

test('a development server that never listens never collects', { timeout: 60e3 }, async (t) => {
  const feeds = fakeFeeds();
  const root = folder(t);
  const vite = await createServer({
    root, configFile: false, logLevel: 'silent', cacheDir: join(root, '.vite'),
    server: { watch: null, ws: false }, optimizeDeps: { noDiscovery: true }, plugins: [newsPlugin(feeds)],
  });
  await vite.close();
  assert.equal(feeds.calls, 0);
});
