import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createArchive } from '../server/archive.js';
import { createNewsService, newsHandler } from '../server/news.js';
import { sources } from '../src/data/sources.js';

const DAY = 24 * 3600e3;
const START = Date.parse('2026-12-20T00:00:00Z');
const aljazeera = sources.find((s) => s.id === 'aljazeera');
const item = (title, slug = title, host = 'https://www.bbc.co.uk/news/') =>
  `<item><title>${title}</title><description>Text</description><link>${host}${slug}</link><guid>${title}</guid><pubDate>Sun, 20 Dec 2026 00:00:00 GMT</pubDate></item>`;
const feed = (...items) => new Response(`<rss version="2.0"><channel>${items.join('')}</channel></rss>`);
const titles = (items) => items.map((i) => i.title).sort();

/** One world per test: its own temporary database, clock and feeds. `restart` drops all memory. */
function world(t, path) {
  const dir = mkdtempSync(join(tmpdir(), 'meridian-archive-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const w = { time: START, feeds: {}, calls: 0, path: path?.(dir) ?? join(dir, 'nested', 'news.sqlite') };
  w.fetch = async (url) => {
    w.calls++;
    const items = w.feeds[sources.find((s) => s.feed === url).id];
    if (!items) throw new Error('offline');
    return feed(...items);
  };
  w.restart = () => {
    w.archive?.close();
    w.archive = createArchive({ path: w.path });
    w.service = createNewsService({ fetch: w.fetch, now: () => w.time, archive: w.archive });
  };
  w.get = async () => (await w.service.get()).body;
  w.restart();
  t.after(() => w.archive.close());
  return w;
}

test('articles that leave a feed stay available, and current items are untouched', async (t) => {
  const w = world(t);
  w.feeds.bbc = [item('One'), item('Two')];
  const first = await w.get();
  assert.deepEqual([first.archiveItems, first.archiveSince, first.archiveError], [[], START, false]);
  const [one] = first.items;

  w.time += 6 * 60e3;
  w.feeds.bbc = [item('Two'), item('Three')];
  const second = await w.get();
  const plain = createNewsService({ fetch: w.fetch, now: () => w.time });
  const { items, sources: statuses } = (await plain.get()).body;
  assert.deepEqual(second.items, items);
  assert.deepEqual(second.sources, statuses);
  assert.deepEqual(second.archiveItems, [{ ...one, archivedAt: START }]);
  assert.equal(second.archiveSince, START);
});

test('the archive survives a restart, even when every feed is down', async (t) => {
  const w = world(t);
  w.feeds.bbc = [item('One')];
  await w.get();
  w.restart();
  w.time += DAY;
  w.feeds = {};
  const { status, body } = await w.service.get();
  assert.equal(status, 502);
  assert.deepEqual(body.items, []);
  assert.deepEqual(titles(body.archiveItems), ['One']);
  assert.equal(body.archiveItems[0].archivedAt, START);
  assert.equal(body.archiveError, false);
});

test('seeing an article again keeps its first observation and adds no copy', async (t) => {
  const w = world(t);
  w.feeds.bbc = [item('One')];
  await w.get();
  w.restart();
  w.time += DAY;
  await w.get();
  w.time += DAY;
  w.feeds.bbc = [item('Two')];
  const body = await w.get();
  assert.deepEqual(body.archiveItems.map((i) => [i.title, i.archivedAt]), [['One', START]]);
});

test('a reissued id for the same page does not list the article twice', async (t) => {
  const w = world(t);
  w.feeds.bbc = [item('Draft headline', 'page')];
  await w.get();
  w.time += DAY;
  w.feeds.bbc = [item('Final headline', 'page')];
  assert.deepEqual((await w.get()).archiveItems, []);
  w.time += DAY;
  w.feeds.bbc = [item('Other')];
  assert.deepEqual(titles((await w.get()).archiveItems), ['Final headline']);
});

test('articles are pruned from disk after seven days', async (t) => {
  const w = world(t);
  w.feeds.bbc = [item('Old')];
  await w.get();
  w.time = START + DAY;
  w.feeds.bbc = [item('Newer')];
  await w.get();
  w.time = START + 7 * DAY;
  w.feeds.bbc = [item('Current')];
  assert.deepEqual(titles((await w.get()).archiveItems), ['Newer', 'Old'], 'exactly seven days old is kept');
  w.time += 6 * 60e3;
  const body = await w.get();
  assert.deepEqual(titles(body.archiveItems), ['Newer']);
  assert.equal(body.archiveSince, START + DAY);
  const db = new DatabaseSync(w.path);
  assert.equal(db.prepare('SELECT count(*) AS n FROM articles').get().n, 2);
  db.close();
});

test('an article still in a feed after seven days is not recorded as new', async (t) => {
  const w = world(t);
  w.feeds.bbc = [item('Long')];
  for (let day = 0; day <= 8; day++) {
    w.time = START + day * DAY;
    await w.get();
  }
  w.time += DAY;
  w.feeds.bbc = [item('Current')];
  const body = await w.get();
  assert.deepEqual(body.archiveItems, []);
  assert.equal(body.archiveSince, w.time);
});

test('stale headlines served during an outage do not count as new observations', async (t) => {
  const w = world(t);
  w.feeds.bbc = [item('One')];
  await w.get();
  w.feeds = {};
  w.time += 8 * DAY;
  const body = await w.get();
  assert.deepEqual(titles(body.items), ['One']);
  assert.deepEqual([body.archiveItems, body.archiveSince, body.archiveError], [[], null, false]);
});

test('one failing source keeps its archive and does not affect the others', async (t) => {
  const w = world(t);
  w.feeds = { bbc: [item('One')], aljazeera: [item('Two', 'two', 'https://www.aljazeera.com/')] };
  await w.get();
  w.restart();
  w.time += DAY;
  delete w.feeds.aljazeera;
  const body = await w.get();
  assert.deepEqual([titles(body.items), titles(body.archiveItems)], [['One'], ['Two']]);
  assert.equal(body.archiveItems[0].source, aljazeera.id);
});

test('an unusable archive is reported while the feeds keep working', async (t) => {
  for (const [name, path] of [
    ['a corrupt file', (dir) => { writeFileSync(join(dir, 'bad.sqlite'), 'not a database '.repeat(100)); return join(dir, 'bad.sqlite'); }],
    ['a folder that cannot be made', (dir) => { writeFileSync(join(dir, 'file'), ''); return join(dir, 'file', 'news.sqlite'); }],
  ]) {
    const w = world(t, path);
    w.feeds.bbc = [item('One')];
    const { status, body } = await w.service.get();
    assert.equal(status, 200, name);
    assert.deepEqual(titles(body.items), ['One'], name);
    assert.deepEqual([body.archiveItems, body.archiveSince, body.archiveError], [[], null, true], name);
  }
});

test('a corrupt file is left for the owner, not deleted', async (t) => {
  const content = 'not a database '.repeat(100);
  const w = world(t, (dir) => { writeFileSync(join(dir, 'bad.sqlite'), content); return join(dir, 'bad.sqlite'); });
  await w.get();
  assert.equal(readFileSync(w.path, 'utf8'), content);
});

test('a failed write is retried on the next request without another fetch', async (t) => {
  const w = world(t);
  w.feeds.bbc = [item('One')];
  await w.get();
  const other = new DatabaseSync(w.path);
  t.after(() => other.close());
  other.exec('BEGIN IMMEDIATE');
  w.time += 6 * 60e3;
  w.feeds.bbc = [item('Two')];
  const locked = await w.get();
  assert.deepEqual([titles(locked.items), titles(locked.archiveItems), locked.archiveError], [['Two'], ['One'], true], 'what is already stored stays readable');
  other.exec('ROLLBACK');
  const { calls } = w;
  const observed = w.time;
  w.time += 10e3; // Under the 30 seconds after which the offline sources are tried again.
  assert.equal((await w.get()).archiveError, false);
  assert.equal(w.calls, calls);
  w.time += 6 * 60e3;
  w.feeds.bbc = [item('Three')];
  assert.equal((await w.get()).archiveItems.find((i) => i.title === 'Two').archivedAt, observed);
});

test('stored rows that no longer pass the publisher link check are not returned', async (t) => {
  const w = world(t);
  w.feeds.bbc = [item('One')];
  await w.get();
  const db = new DatabaseSync(w.path);
  db.exec(`UPDATE articles SET item = json_set(item, '$.link', 'javascript:alert(1)')`);
  db.close();
  w.time += DAY;
  w.feeds.bbc = [item('Two')];
  assert.deepEqual((await w.get()).archiveItems, []);
});

test('creating a service or handler touches no file until a request arrives', async (t) => {
  const w = world(t);
  newsHandler(w.service);
  assert.equal(existsSync(w.path), false);
  const { body } = await createNewsService({ fetch: w.fetch }).get();
  assert.deepEqual([body.archiveItems, body.archiveSince, body.archiveError], [[], null, false]);
  assert.equal(existsSync(w.path), false);
});
