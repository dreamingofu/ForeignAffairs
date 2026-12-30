import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createArchive } from '../server/archive.js';
import { createNewsService, newsHandler, streamHandler } from '../server/news.js';
import { sources } from '../src/data/sources.js';

const DAY = 24 * 3600e3;
const START = Date.parse('2026-12-20T00:00:00Z');
const aljazeera = sources.find((s) => s.id === 'aljazeera');
const item = (title, slug = title, host = 'https://www.bbc.co.uk/news/') =>
  `<item><title>${title}</title><description>Text</description><link>${host}${slug}</link><guid>${title}</guid><pubDate>Sun, 20 Dec 2026 00:00:00 GMT</pubDate></item>`;
const feed = (...items) => new Response(`<rss version="2.0"><channel>${items.join('')}</channel></rss>`);
const titles = (items) => items.map((i) => i.title).sort();

const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(setImmediate); };

/** One world per test: its own temporary database, mocked clock and feeds. `restart` drops all memory. */
async function world(t, { path, feeds = {}, now = START } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'meridian-archive-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now });
  const w = { feeds, path: path?.(dir) ?? join(dir, 'nested', 'news.sqlite') };
  w.fetch = async (url) => {
    const items = w.feeds[sources.find((s) => s.feed === url).id];
    if (!items) throw new Error('offline');
    if (url.endsWith('.geojson')) return new Response(JSON.stringify({ type: 'FeatureCollection', features: items }));
    return feed(...items);
  };
  w.restart = async () => {
    w.service?.stop();
    w.service = createNewsService({ fetch: w.fetch, archive: createArchive({ path: w.path }) });
    w.service.start();
    await settle();
  };
  /** Moves the clock, over which every feed due is read once. No page asks for anything. */
  w.after = async (time) => {
    t.mock.timers.tick(time);
    await settle();
  };
  w.get = async () => (await w.service.get()).body;
  w.stored = (sql = 'SELECT id, item, first_seen, last_seen FROM articles') => {
    const db = new DatabaseSync(w.path);
    try { return db.prepare(sql).all(); } finally { db.close(); }
  };
  await w.restart();
  t.after(() => w.service.stop());
  return w;
}
const MINUTES = 6 * 60e3; // Longer than any normal wait between two reads of one feed.

test('articles are stored as each feed answers, without any page request', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('One')] } });
  assert.deepEqual(w.stored().map((r) => [JSON.parse(r.item).title, r.first_seen, r.last_seen]), [['One', START, START]]);
  w.feeds.bbc = [item('One'), item('Two')];
  await w.after(60e3);
  assert.deepEqual(w.stored().map((r) => [JSON.parse(r.item).title, r.first_seen, r.last_seen]),
    [['One', START, START + 60e3], ['Two', START + 60e3, START + 60e3]]);
});

test('a slow feed does not delay storing the others', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  const dir = mkdtempSync(join(tmpdir(), 'meridian-archive-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const archive = createArchive({ path: join(dir, 'news.sqlite') });
  const service = createNewsService({ archive, fetch: (url) => (url === sources[0].feed ? Promise.resolve(feed(item('One'))) : new Promise(() => {})) });
  t.after(() => service.stop());
  service.start();
  await settle();
  assert.deepEqual(titles(archive.read([], START).items), ['One']);
});

test('articles that leave a feed stay available, and current items are untouched', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('One'), item('Two')] } });
  const first = await w.get();
  assert.deepEqual([first.archiveItems, first.archiveSince, first.archiveError], [[], START, false]);
  const [one] = first.items;

  w.feeds.bbc = [item('Two'), item('Three')];
  await w.after(MINUTES);
  const second = await w.get();
  const plain = createNewsService({ fetch: w.fetch });
  t.after(() => plain.stop());
  plain.start();
  await settle();
  const { items, sources: statuses } = (await plain.get()).body;
  assert.deepEqual(second.items, items);
  assert.deepEqual(second.sources, statuses);
  assert.deepEqual(second.archiveItems, [{ ...one, archivedAt: START }]);
  assert.equal(second.archiveSince, START);
});

test('the archive survives a restart, even when every feed is down', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('One')] } });
  w.feeds = {};
  await w.after(DAY);
  await w.restart();
  const { status, body } = await w.service.get();
  assert.equal(status, 502);
  assert.deepEqual(body.items, []);
  assert.deepEqual(titles(body.archiveItems), ['One']);
  assert.equal(body.archiveItems[0].archivedAt, START);
  assert.equal(body.archiveError, false);
});

test('seeing an article again keeps its first observation and adds no copy', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('One')] } });
  await w.after(DAY);
  await w.restart();
  w.feeds.bbc = [item('Two')];
  await w.after(DAY);
  assert.deepEqual((await w.get()).archiveItems.map((i) => [i.title, i.archivedAt]), [['One', START]]);
});

test('a reissued id for the same page does not list the article twice', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('Draft headline', 'page')] } });
  w.feeds.bbc = [item('Final headline', 'page')];
  await w.after(DAY);
  assert.deepEqual((await w.get()).archiveItems, []);
  w.feeds.bbc = [item('Other')];
  await w.after(DAY);
  assert.deepEqual(titles((await w.get()).archiveItems), ['Final headline']);
});

test('articles are pruned from disk after seven days', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('Old')] } });
  w.feeds.bbc = [item('Newer')];
  await w.after(DAY);
  w.feeds.bbc = [item('Current')];
  await w.after(6 * DAY);
  assert.deepEqual(titles((await w.get()).archiveItems), ['Newer', 'Old'], 'exactly seven days old is kept');
  await w.after(MINUTES);
  const body = await w.get();
  assert.deepEqual(titles(body.archiveItems), ['Newer']);
  assert.equal(body.archiveSince, START + DAY);
  assert.equal(w.stored().length, 2);
});

test('old articles are pruned during an outage too', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('One')] } });
  w.feeds = {};
  await w.after(7 * DAY + MINUTES);
  assert.equal(w.stored().length, 0);
});

test('an article still in a feed after seven days is not recorded as new', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('Long')] } });
  for (let day = 1; day <= 8; day++) await w.after(DAY);
  w.feeds.bbc = [item('Current')];
  await w.after(DAY);
  const body = await w.get();
  assert.deepEqual(body.archiveItems, []);
  assert.equal(body.archiveSince, START + 9 * DAY);
});

test('stale headlines served during an outage do not count as new observations', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('One')] } });
  w.feeds = {};
  await w.after(8 * DAY);
  const body = await w.get();
  assert.deepEqual(titles(body.items), ['One']);
  assert.deepEqual([body.archiveItems, body.archiveSince, body.archiveError], [[], null, false]);
});

test('an unchanged feed confirms that its articles are still current', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('One')] } });
  const { fetch } = w;
  w.service.stop();
  w.fetch = async (url, init) => (new Headers(init.headers).has('if-none-match') ? new Response(null, { status: 304 })
    : new Response(await (await fetch(url)).text(), { headers: { ETag: '"a"' } }));
  await w.restart();
  await w.after(DAY);
  assert.deepEqual(w.stored().map((r) => [r.first_seen, r.last_seen]), [[START, START + DAY]]);
});

test('one failing source keeps its archive and does not affect the others', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('One')], aljazeera: [item('Two', 'two', 'https://www.aljazeera.com/')] } });
  delete w.feeds.aljazeera;
  await w.after(DAY);
  await w.restart();
  const body = await w.get();
  assert.deepEqual([titles(body.items), titles(body.archiveItems)], [['One'], ['Two']]);
  assert.equal(body.archiveItems[0].source, aljazeera.id);
});

for (const [name, path] of [
  ['a corrupt file', (dir) => { writeFileSync(join(dir, 'bad.sqlite'), 'not a database '.repeat(100)); return join(dir, 'bad.sqlite'); }],
  ['a folder that cannot be made', (dir) => { writeFileSync(join(dir, 'file'), ''); return join(dir, 'file', 'news.sqlite'); }],
]) {
  test(`an unusable archive (${name}) is reported while the feeds keep working`, async (t) => {
    const w = await world(t, { path, feeds: { bbc: [item('One')] } });
    w.feeds.bbc = [item('Two')];
    await w.after(MINUTES);
    const { status, body } = await w.service.get();
    assert.equal(status, 200);
    assert.deepEqual(titles(body.items), ['Two']);
    assert.deepEqual([body.archiveItems, body.archiveSince, body.archiveError], [[], null, true]);
  });
}

test('a corrupt file is left for the owner, not deleted', async (t) => {
  const content = 'not a database '.repeat(100);
  const w = await world(t, { path: (dir) => { writeFileSync(join(dir, 'bad.sqlite'), content); return join(dir, 'bad.sqlite'); }, feeds: { bbc: [item('One')] } });
  await w.after(MINUTES);
  assert.equal(readFileSync(w.path, 'utf8'), content);
});

test('what a locked archive missed is stored later with its true times, even if it has left the feed', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('One')] } });
  const other = new DatabaseSync(w.path);
  t.after(() => other.close());
  other.exec('BEGIN IMMEDIATE');
  w.feeds.bbc = [item('Two')];
  await w.after(60e3);
  const locked = await w.get();
  assert.deepEqual([titles(locked.items), titles(locked.archiveItems), locked.archiveError], [['Two'], ['One'], true], 'what is already stored stays readable');
  other.exec('ROLLBACK');
  w.feeds.bbc = [item('Three')];
  await w.after(MINUTES);
  const body = await w.get();
  assert.equal(body.archiveError, false);
  assert.equal(body.archiveItems.find((i) => i.title === 'Two').archivedAt, START + 60e3);
});

test('a server that is behind does not undo what another stored in the same file', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('Page')] } });
  const [{ id }] = w.stored();
  const db = new DatabaseSync(w.path);
  db.prepare('UPDATE articles SET last_seen = ? WHERE id = ?').run(START + DAY, id);
  db.close();
  await w.after(60e3);
  assert.equal(w.stored()[0].last_seen, START + DAY);
});

test('stored rows that no longer pass the publisher link check are not returned', async (t) => {
  const w = await world(t, { feeds: { bbc: [item('One')] } });
  const db = new DatabaseSync(w.path);
  db.exec(`UPDATE articles SET item = json_set(item, '$.link', 'javascript:alert(1)')`);
  db.close();
  w.feeds.bbc = [item('Two')];
  await w.after(DAY);
  assert.deepEqual((await w.get()).archiveItems, []);
});

test('nothing touches a file before starting or after stopping', async (t) => {
  const w = await world(t);
  w.service.stop();
  rmSync(w.path);
  const idle = createNewsService({ fetch: w.fetch, archive: createArchive({ path: w.path }) });
  newsHandler(idle);
  streamHandler(idle);
  assert.equal(existsSync(w.path), false);
  await w.after(DAY);
  assert.equal((await w.get()).archiveError, true);
  idle.stop();
  assert.equal(existsSync(w.path), false);
});

test('without an archive its fields stay empty', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  const service = createNewsService({ fetch: async () => feed(item('One')) });
  t.after(() => service.stop());
  const { body } = await service.get();
  assert.deepEqual([body.archiveItems, body.archiveSince, body.archiveError], [[], null, false]);
});

test('an earthquake USGS no longer lists is not replayed, unless USGS cannot be reached', async (t) => {
  const quake = { type: 'Feature', id: 'us1', geometry: { type: 'Point', coordinates: [1, 2, 3] },
    properties: { type: 'earthquake', mag: 6, place: 'Sea', time: START - 3600e3, title: 'M 6.0 - Sea', url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us1' } };
  const w = await world(t, { feeds: { bbc: [item('One')], usgs: [quake] } });
  delete w.feeds.usgs;
  await w.restart();
  const [held] = (await w.get()).archiveItems;
  assert.deepEqual([held.title, held.publishedAt, held.occurredAt, held.archivedAt], ['M 6.0 - Sea', null, START - 3600e3, START]);
  w.feeds.usgs = []; // Withdrawn, revised downwards, or replaced by another id.
  await w.after(MINUTES);
  assert.deepEqual((await w.get()).archiveItems, []);
  w.feeds.bbc = [item('Two')];
  await w.after(MINUTES);
  assert.deepEqual(titles((await w.get()).archiveItems), ['One'], 'other publishers’ articles are still replayed');
});
