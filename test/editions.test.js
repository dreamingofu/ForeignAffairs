import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createArchive } from '../server/archive.js';
import * as news from '../server/news.js';
import { sources } from '../src/data/sources.js';

// Synthetic feeds, a mocked clock and a temporary archive. Nothing here reaches a publisher or the real archive.
const HOUR = 3600e3;
const MINUTE = 60e3;
const DAY = 24 * HOUR;
const at = (text) => Date.parse(`${text}Z`);
const HOSTS = { bbc: 'https://www.bbc.co.uk/news/', dw: 'https://www.dw.com/en/', globalvoices: 'https://globalvoices.org/' };

const entry = (title, time, { slug = title.toLowerCase().replaceAll(' ', '-'), guid = slug, source = 'bbc', link = `${HOSTS[source]}${slug}`, author = '' } = {}) => ({ source, xml:
  `<item><title>${title}</title><description>Body text that is not a headline</description><link>${link.replaceAll('&', '&amp;')}</link><guid>${guid}</guid><pubDate>${new Date(at(time)).toUTCString()}</pubDate>${author && `<dc:creator>${author}</dc:creator>`}</item>` });

const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(setImmediate); };

/** The service on its own clock. `until` moves in steps of six minutes around midnight and of up to two hours elsewhere. Each step reads every due feed once. */
async function world(t, start, { archive = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'meridian-editions-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  t.mock.method(console, 'warn', () => {});
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: at(start) });
  const w = { entries: [], down: new Set(), calls: 0, path: join(dir, 'news.sqlite') };
  w.fetch = async (url) => {
    w.calls += 1;
    const { id, format } = sources.find((s) => s.feed === url);
    if (w.down.has(id) || w.down.has('all')) throw new Error('offline');
    if (format === 'geojson') return new Response('{"type":"FeatureCollection","features":[]}');
    return new Response(`<rss version="2.0"><channel><title>Synthetic</title><item></item>${w.entries.filter((e) => e.source === id).map((e) => e.xml).join('')}</channel></rss>`);
  };
  w.start = async () => {
    w.service = news.createNewsService({ fetch: w.fetch, archive: archive ? createArchive({ path: w.path }) : null });
    w.service.start();
    await settle();
  };
  w.stop = () => w.service.stop();
  w.jump = async (text) => { t.mock.timers.tick(at(text) - Date.now()); await settle(); };
  w.until = async (text) => {
    while (Date.now() < at(text)) {
      const since = Date.now() % DAY;
      const step = since < 3 * HOUR || since >= DAY - 6 * MINUTE ? 6 * MINUTE : Math.min(2 * HOUR, DAY - 6 * MINUTE - since);
      t.mock.timers.tick(Math.min(step, at(text) - Date.now()));
      await settle();
    }
  };
  /** Longer stretches, in which a new unrelated report every two hours shows that recording went on. */
  w.pass = async (text) => {
    while (Date.now() < at(text)) {
      const time = Math.min(Date.now() + 2 * HOUR, at(text));
      w.entries.push(entry(`Village choir number ${time / HOUR} wins a prize`, new Date(time - MINUTE).toISOString().slice(0, -1)));
      t.mock.timers.tick(time - Date.now());
      await settle();
    }
  };
  w.list = () => w.service.editions().editions;
  w.edition = (date) => w.list().find((e) => e.date === date);
  w.sql = (sql) => { const db = new DatabaseSync(w.path); try { return db.prepare(sql).all(); } finally { db.close(); } };
  await w.start();
  t.after(() => w.service.stop());
  return w;
}
const strike = (time = '2026-12-28T10:00:00', more) => entry('Airstrikes hit military depot in Yemen', time, more);
/** Distinctive enough for the reports of two publishers to become one story. */
const beirut = (time = '2026-12-28T10:00:00', more) => entry('Israeli airstrikes flatten Beirut suburb of Dahiyeh', time, more);
const titles = (edition) => edition.stories.map((s) => s.title);

/* ---------- Capture ---------- */

test('a date is saved once after it ends in UTC, without any visit and with the true time', async (t) => {
  const w = await world(t, '2026-12-27T21:00:00');
  await w.pass('2026-12-28T09:00:00');
  w.entries.push(strike('2026-12-28T10:00:00'), entry('EU imposes new sanctions on Belarus', '2026-12-28T23:50:00'));
  await w.pass('2026-12-28T23:54:00');
  assert.deepEqual(w.list().map((e) => e.date), ['2026-12-27'], 'a date that is not over is not saved');
  w.entries.push(entry('Kenya and Uganda hold border talks', '2026-12-29T00:00:00'));
  await w.until('2026-12-29T00:20:00');
  const saved = w.edition('2026-12-28');
  assert.deepEqual(titles(saved).sort(), ['Airstrikes hit military depot in Yemen', 'EU imposes new sanctions on Belarus']);
  assert.ok(saved.capturedAt > at('2026-12-29T00:00:00') && saved.capturedAt <= at('2026-12-29T00:16:00'), new Date(saved.capturedAt).toISOString());
  assert.deepEqual([saved.format, saved.total, saved.publishers, saved.official, saved.partial, saved.gap], [1, 2, 1, 0, false, null]);
  assert.equal(saved.sources.length, sources.length);
  assert.ok(saved.sources.every((s) => s.fetchedAt >= at('2026-12-29T00:00:00')));
  assert.deepEqual(w.list().map((e) => e.date), ['2026-12-28', '2026-12-27'], 'newest first');
});

test('a first start, or a restart after the date ended, saves nothing for past dates', async (t) => {
  const w = await world(t, '2026-12-29T00:01:00');
  w.entries.push(strike());
  await w.until('2026-12-29T00:40:00');
  assert.deepEqual(w.list(), []);
  w.stop();
  await w.start();
  await w.until('2026-12-29T02:00:00');
  assert.deepEqual(w.list(), []);
  assert.deepEqual((await w.service.get()).body.editions, { mark: null, error: false });
});

test('a server that was stopped over midnight leaves the date without an edition', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike());
  await w.until('2026-12-28T10:30:00');
  w.stop();
  await w.jump('2026-12-29T00:05:00');
  await w.start();
  await w.until('2026-12-29T01:30:00');
  assert.deepEqual(w.list(), []);
});

test('a server that slept through the hour after midnight does not save the date late', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike());
  await w.until('2026-12-28T10:30:00');
  await w.jump('2026-12-29T07:00:00');
  await w.until('2026-12-29T08:00:00');
  assert.deepEqual(w.list(), []);
});

test('a source that does not answer delays the edition by a quarter of an hour at most, and is named as a gap', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike());
  await w.pass('2026-12-28T23:00:00');
  w.down.add('france24');
  await w.until('2026-12-29T00:12:00');
  assert.deepEqual(w.list(), []);
  await w.until('2026-12-29T00:30:00');
  const saved = w.edition('2026-12-28');
  assert.ok(saved.capturedAt >= at('2026-12-29T00:15:00') && saved.capturedAt <= at('2026-12-29T00:24:00'));
  assert.deepEqual([saved.partial, saved.total], [true, 1]);
  assert.match(saved.gap, /archive does not reach back/);
  assert.deepEqual(saved.sources.filter((s) => s.fetchedAt < at('2026-12-29T00:00:00')).map((s) => s.id), ['france24']);
});

test('a date without any retained report is saved as unknown, not as zero', async (t) => {
  const w = await world(t, '2026-12-28T20:00:00');
  await w.until('2026-12-29T00:30:00');
  const saved = w.edition('2026-12-28');
  assert.deepEqual([saved.total, saved.publishers, saved.partial, saved.stories], [null, null, true, []]);
});

/* ---------- What is stored ---------- */

test('a story is stored as headline, attribution, link and Meridian context, without any text of the article', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(beirut(), beirut('2026-12-28T11:00:00', { source: 'dw' }),
    entry('Sudan and Chad hold border talks', '2026-12-28T12:00:00', { source: 'globalvoices', author: 'Ada Example' }));
  await w.until('2026-12-29T00:20:00');
  const [story, other] = w.edition('2026-12-28').stories.toSorted((a, b) => a.title.localeCompare(b.title));
  assert.equal(w.list().length, 1);
  assert.equal(story.coverage.length, 2);
  assert.deepEqual(story.coverage.map((c) => c.source), ['dw', 'bbc']);
  assert.deepEqual([story.lane, story.evidence.publishers, story.reason], ['conflict', 2, 'Headline describes airstrikes']);
  assert.match(story.point.text, /^Force against/);
  assert.equal(other.author, 'Ada Example', 'the licence asks for the credit');
  assert.doesNotMatch(w.sql('SELECT edition FROM editions')[0].edition, /Body text|summaryTruncated/);
});

/* ---------- Immutable originals ---------- */

test('an edition survives a restart unchanged, and nothing saves it a second time', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike());
  await w.until('2026-12-29T00:20:00');
  const before = w.sql('SELECT * FROM editions');
  w.entries.push(entry('EU imposes new sanctions on Belarus', '2026-12-28T22:00:00')); // A late report of the same date.
  await w.until('2026-12-29T00:50:00');
  w.stop();
  await w.start();
  await w.until('2026-12-29T03:00:00');
  assert.deepEqual(w.sql('SELECT * FROM editions'), before);
  assert.equal(before.length, 1);
  assert.throws(() => w.sql("UPDATE editions SET edition = '{}'"), /never changes/);
});

test('two servers on one file keep the first edition', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike());
  const second = news.createNewsService({ fetch: w.fetch, archive: createArchive({ path: w.path }) });
  t.after(() => second.stop());
  second.start();
  await w.until('2026-12-29T00:40:00');
  assert.equal(w.sql('SELECT * FROM editions').length, 1);
  assert.deepEqual(second.editions(), w.service.editions());
});

/* ---------- Later versions ---------- */

test('a later headline becomes a new version and leaves the original alone', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike());
  await w.until('2026-12-29T00:20:00');
  const mark = (await w.service.get()).body.editions.mark;
  assert.deepEqual(w.edition('2026-12-28').versions, []);
  w.entries = [strike(undefined, { slug: 'airstrikes-hit-military-depot-in-yemen' })].map((e) => ({ ...e, xml: e.xml.replace(/<title>[^<]*/, '<title>Yemen depot hit, cause unclear') }));
  await w.until('2026-12-29T00:40:00');
  const { stories, versions } = w.edition('2026-12-28');
  assert.equal(stories[0].title, 'Airstrikes hit military depot in Yemen');
  assert.equal(versions.length, 1, 'the same wording is noted once');
  assert.equal(versions[0].version, 2);
  assert.ok(versions[0].seenAt > at('2026-12-29T00:20:00') && versions[0].seenAt <= at('2026-12-29T00:40:00'));
  const [change] = versions[0].changes;
  assert.deepEqual([change.report, change.source, change.from.title, change.to.title], [stories[0].id, 'bbc', 'Airstrikes hit military depot in Yemen', 'Yemen depot hit, cause unclear']);
  assert.doesNotMatch(JSON.stringify(versions), /correct/i, 'a change is not called a correction');
  assert.notEqual((await w.service.get()).body.editions.mark, mark, 'pages can tell that there is something to read');
});

test('a reissue under a new id is followed by its page, and tracking parameters are no change', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike(undefined, { slug: 'depot', guid: 'depot#0' }));
  await w.until('2026-12-29T00:20:00');
  w.entries = [strike(undefined, { slug: 'depot', guid: 'depot#1', link: `${HOSTS.bbc}depot?at_medium=RSS&at_campaign=rss` })];
  await w.until('2026-12-29T00:40:00');
  assert.deepEqual(w.edition('2026-12-28').versions, []);
  w.entries = [entry('Depot strike kills three in Yemen', '2026-12-28T10:00:00', { slug: 'depot', guid: 'depot#2' })];
  await w.until('2026-12-29T01:00:00');
  const [{ changes: [change] }] = w.edition('2026-12-28').versions;
  assert.deepEqual([change.from.title, change.to.title], ['Airstrikes hit military depot in Yemen', 'Depot strike kills three in Yemen']);
  assert.notEqual(change.to.id, change.report);
});

test('a report that moves to another address is a new version, and later changes follow it there', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike(undefined, { slug: 'old', guid: 'fixed' }));
  await w.until('2026-12-29T00:20:00');
  w.entries = [strike(undefined, { slug: 'new', guid: 'fixed' })];
  await w.until('2026-12-29T00:40:00');
  w.entries = [entry('Yemen depot hit', '2026-12-28T10:00:00', { slug: 'new', guid: 'other' })];
  w.stop();
  await w.start(); // What was noted before a restart still counts.
  await w.until('2026-12-29T01:00:00');
  const { versions } = w.edition('2026-12-28');
  assert.deepEqual(versions.map((v) => [v.version, v.changes[0].from.link, v.changes[0].to.link, v.changes[0].to.title]), [
    [2, `${HOSTS.bbc}old`, `${HOSTS.bbc}new`, 'Airstrikes hit military depot in Yemen'], [3, `${HOSTS.bbc}new`, `${HOSTS.bbc}new`, 'Yemen depot hit'],
  ]);
});

/** An edition of 28 December whose only report has since been reissued under a new id, with the same page and headline. */
async function reissued(t) {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike(undefined, { slug: 'depot', guid: 'first' }));
  await w.until('2026-12-29T00:20:00');
  w.original = w.sql('SELECT * FROM editions');
  w.entries = [strike(undefined, { slug: 'depot', guid: 'second' })];
  await w.until('2026-12-29T00:40:00');
  assert.deepEqual(w.edition('2026-12-28').versions, [], 'a reissue alone is no version');
  return w;
}

test('a reissue without a new headline is still followed when it moves after a restart', async (t) => {
  const w = await reissued(t);
  w.stop();
  await w.start();
  w.entries = [entry('Yemen depot hit, cause unclear', '2026-12-28T10:00:00', { slug: 'moved', guid: 'second' })];
  await w.until('2026-12-29T01:30:00');
  const { stories, versions } = w.edition('2026-12-28');
  assert.deepEqual(versions.map((v) => [v.version, v.changes.map((c) => [c.report, c.from, c.to.title, c.to.link])]), [[2, [[
    stories[0].id, { title: 'Airstrikes hit military depot in Yemen', link: `${HOSTS.bbc}depot` }, 'Yemen depot hit, cause unclear', `${HOSTS.bbc}moved`,
  ]]]]);
  assert.deepEqual(w.sql('SELECT * FROM editions'), w.original, 'the original is untouched');
  assert.doesNotMatch(JSON.stringify(w.service.editions()), /"ids"/, 'the answer has the same fields as before');
});

test('neither the same headline nor the same id at another source links a report', async (t) => {
  const w = await reissued(t);
  w.entries = [strike(undefined, { slug: 'other-page', guid: 'unknown' }), entry('Another story', '2026-12-28T10:00:00', { source: 'dw', slug: 'depot', guid: 'second' })];
  await w.until('2026-12-29T01:30:00');
  assert.deepEqual(w.edition('2026-12-28').versions, []);
  const known = w.sql('SELECT report, id FROM edition_ids');
  assert.deepEqual(known.map((r) => r.report), [w.edition('2026-12-28').stories[0].id], 'only the reissue was noted');
});

test('an archive with editions from before reissues were noted keeps working', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike(undefined, { slug: 'depot', guid: 'first' }));
  await w.until('2026-12-29T00:20:00');
  w.stop();
  w.sql('DROP TABLE IF EXISTS edition_ids');
  await w.start();
  assert.deepEqual([w.service.editions().error, w.list().length], [false, 1]);
  w.entries = [strike(undefined, { slug: 'depot', guid: 'second' })];
  await w.until('2026-12-29T00:40:00');
  w.entries = [strike(undefined, { slug: 'moved', guid: 'second' })];
  await w.until('2026-12-29T01:00:00');
  assert.deepEqual(w.edition('2026-12-28').versions.map((v) => v.changes[0].to.link), [`${HOSTS.bbc}moved`]);
});

test('only the latest ids of a report are kept, and a steady feed writes none again', async (t) => {
  const w = await reissued(t);
  for (let i = 0; i < 25; i += 1) {
    w.entries = [strike(undefined, { slug: 'depot', guid: `again-${i}` })];
    await w.until(new Date(Date.now() + 6 * MINUTE).toISOString().slice(0, -1));
  }
  const before = w.sql('SELECT rowid, * FROM edition_ids');
  assert.equal(before.length, 20);
  await w.until(new Date(Date.now() + 30 * MINUTE).toISOString().slice(0, -1));
  assert.deepEqual(w.sql('SELECT rowid, * FROM edition_ids'), before);
  w.entries = [strike(undefined, { slug: 'moved', guid: 'again-24' })];
  await w.until(new Date(Date.now() + 12 * MINUTE).toISOString().slice(0, -1));
  assert.equal(w.edition('2026-12-28').versions.length, 1);
});

test('a report that only leaves the feed is neither changed nor withdrawn', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike());
  await w.until('2026-12-29T00:20:00');
  w.entries = [];
  await w.until('2026-12-29T01:00:00');
  assert.deepEqual([w.edition('2026-12-28').versions, titles(w.edition('2026-12-28'))], [[], ['Airstrikes hit military depot in Yemen']]);
});

test('a headline that keeps changing cannot fill the archive', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike(undefined, { slug: 'depot' }));
  await w.until('2026-12-29T00:20:00');
  for (let i = 0; i < 60; i += 1) {
    w.entries = [entry(`Depot headline ${i}`, '2026-12-28T10:00:00', { slug: 'depot' })];
    await w.until(new Date(Date.now() + 6 * MINUTE).toISOString().slice(0, -1));
  }
  const { versions, capped } = w.edition('2026-12-28');
  assert.deepEqual([versions.at(-1).version, capped], [50, true]);
});

/* ---------- Withdrawn and unsafe reports ---------- */

test('wording that a source no longer lets Meridian show is left out of a saved edition', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(beirut(), beirut('2026-12-28T11:00:00', { source: 'dw' }), entry('EU imposes new sanctions on Belarus', '2026-12-28T12:00:00'));
  await w.until('2026-12-29T00:20:00');
  const [{ edition }] = w.sql('SELECT edition FROM editions');
  // The link check fails for one source of the first story and for the only source of the second.
  const changed = JSON.parse(edition);
  for (const story of changed.stories) {
    for (const report of [story, ...story.coverage]) if (report.source === 'bbc') report.link = 'https://elsewhere.example/1';
  }
  w.sql('DELETE FROM editions');
  const db = new DatabaseSync(w.path);
  db.prepare('INSERT INTO editions (date, captured_at, edition) VALUES (?, ?, ?)').run('2026-12-28', changed.capturedAt, JSON.stringify(changed));
  db.close();
  const { stories } = w.edition('2026-12-28');
  const shown = stories.find((s) => !s.hidden);
  assert.deepEqual(shown.coverage.map((c) => c.source), ['dw']);
  assert.equal(shown.evidence, null, 'an assessment of reports that are not shown would mislead');
  assert.equal(stories.filter((s) => s.hidden).length, 1);
  assert.doesNotMatch(JSON.stringify(stories), /Belarus|elsewhere/);
});

test('a source with a complete feed takes back what it no longer lists', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike());
  await w.until('2026-12-29T00:20:00');
  const bbc = sources.find((s) => s.id === 'bbc');
  bbc.complete = true; // USGS is the only such source, and its records have no publication time, so none is ever selected.
  t.after(() => { delete bbc.complete; });
  assert.deepEqual(titles(w.edition('2026-12-28')), ['Airstrikes hit military depot in Yemen']);
  w.entries = [];
  await w.until('2026-12-29T00:40:00');
  assert.deepEqual(w.edition('2026-12-28').stories, [{ hidden: true }]);
});

/* ---------- Retention ---------- */

test('seven completed dates are kept, and older ones are deleted with their versions', async (t) => {
  const w = await world(t, '2026-12-20T09:00:00');
  w.entries.push(strike('2026-12-20T10:00:00', { slug: 'depot' }));
  await w.until('2026-12-21T00:20:00');
  w.entries = [strike('2026-12-20T10:00:00', { slug: 'depot', guid: 'reissue' })];
  await w.until('2026-12-21T00:40:00');
  assert.equal(w.sql('SELECT * FROM edition_ids').length, 1);
  w.entries = [entry('Another headline', '2026-12-20T10:00:00', { slug: 'depot' })];
  for (let day = 21; day <= 27; day += 1) {
    await w.pass(`2026-12-${day}T23:50:00`);
    if (day === 27) assert.equal(w.edition('2026-12-20').versions.length, 1);
    await w.until(`2026-12-${day + 1}T00:20:00`);
  }
  const dates = ['27', '26', '25', '24', '23', '22', '21'].map((d) => `2026-12-${d}`);
  assert.deepEqual(w.list().map((e) => e.date), dates);
  assert.deepEqual(w.sql('SELECT date FROM editions ORDER BY date DESC').map((r) => r.date), dates);
  assert.deepEqual(w.sql('SELECT * FROM edition_changes'), []);
  assert.deepEqual(w.sql('SELECT * FROM edition_ids'), []);
});

/* ---------- Failures ---------- */

test('an archive that is locked at midnight gets the edition when it opens again', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike());
  await w.until('2026-12-28T23:59:00');
  const lock = new DatabaseSync(w.path);
  lock.exec('BEGIN EXCLUSIVE');
  await w.jump('2026-12-29T00:17:00');
  const during = await w.service.get();
  assert.deepEqual([during.status, during.body.items.length, during.body.archiveError, during.body.editions.error], [200, 1, true, true]);
  assert.deepEqual(w.service.editions(), { editions: [], error: true });
  lock.exec('ROLLBACK');
  lock.close();
  await w.until('2026-12-29T00:36:00');
  assert.ok(w.edition('2026-12-28').capturedAt > at('2026-12-29T00:17:00'), 'the time is the real one');
  assert.equal((await w.service.get()).body.editions.error, false);
});

test('unreadable editions harm neither the live feeds nor the archive nor the other editions', async (t) => {
  const w = await world(t, '2026-12-26T21:00:00');
  await w.until('2026-12-28T00:20:00');
  const db = new DatabaseSync(w.path);
  db.exec(`DROP TRIGGER editions_fixed; UPDATE editions SET edition = '{' WHERE date = '2026-12-26'`);
  db.close();
  const { editions, error } = w.service.editions();
  assert.deepEqual([editions.map((e) => e.date), error], [['2026-12-27'], true]);
  w.sql('DROP TABLE edition_changes');
  w.entries.push(strike('2026-12-28T00:10:00'));
  await w.until('2026-12-28T00:40:00');
  const { status, body } = await w.service.get();
  assert.deepEqual([status, body.items.length, body.archiveError], [200, 1, false]);
});

test('while the archive cannot be written or read, editions add no further attempt to any feed result', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: at('2026-12-28T23:50:00') });
  const calls = [];
  const failing = { record: () => false, read: () => ({ ok: false, items: [], since: null }), firstSightings: () => ({ ok: false, rows: [] }), close() {} };
  // On a locked file every attempt blocks the whole server for a quarter of a second.
  for (const name of ['saveEdition', 'addVersion', 'addReportIds', 'editionRows', 'editionsMark', 'pruneEditions']) failing[name] = () => { calls.push(name); return { ok: false }; };
  const service = news.createNewsService({ archive: failing, fetch: async () => new Response('<rss><channel><title>x</title></channel></rss>') });
  t.after(() => service.stop());
  service.start();
  for (let i = 0; i < 5; i += 1) { await settle(); t.mock.timers.tick(6 * MINUTE); }
  await settle();
  assert.deepEqual((await service.get()).body.editions, { mark: null, error: true });
  assert.deepEqual(calls, []);
});

test('a damaged, foreign or newer record hides only its own date and stops no later edition', async (t) => {
  const w = await world(t, '2026-12-25T21:00:00');
  w.entries.push(strike('2026-12-26T10:00:00'));
  await w.pass('2026-12-26T23:50:00');
  await w.until('2026-12-27T00:20:00');
  const change = (sql) => { const db = new DatabaseSync(w.path); try { db.exec(sql); } finally { db.close(); } };
  change('DROP TRIGGER editions_fixed');
  const [{ edition }] = w.sql("SELECT edition FROM editions WHERE date = '2026-12-26'");
  const good = JSON.parse(edition);
  const bad = {
    'no fields': {}, 'not an object': [], nothing: null, 'newer format': { ...good, format: 2 }, 'other date': { ...good, date: '2026-12-25' },
    'no time': { ...good, capturedAt: 'soon' }, 'no stories': { ...good, stories: undefined }, 'empty story': { ...good, stories: [{}] },
    'story without reports': { ...good, stories: [{ ...good.stories[0], coverage: [] }] }, 'no evidence items': { ...good, stories: [{ ...good.stories[0], evidence: {} }] },
    'no sources': { ...good, sources: null },
  };
  for (const [name, value] of Object.entries(bad)) {
    const db = new DatabaseSync(w.path);
    db.prepare("UPDATE editions SET edition = ? WHERE date = '2026-12-26'").run(JSON.stringify(value));
    db.close();
    const { editions, error } = w.service.editions();
    assert.deepEqual([editions.map((e) => e.date), error], [['2026-12-25'], true], name);
  }
  await w.until('2026-12-27T00:40:00');
  w.entries.push(strike('2026-12-27T10:00:00', { slug: 'other' }));
  await w.pass('2026-12-27T23:50:00');
  await w.until('2026-12-28T00:20:00');
  assert.deepEqual(w.service.editions().editions.map((e) => e.date), ['2026-12-27', '2026-12-25'], 'the next date is still saved');

  change('DROP TRIGGER editions_fixed'); // The next edition made it again.
  const db = new DatabaseSync(w.path);
  db.prepare("UPDATE editions SET edition = ? WHERE date = '2026-12-26'").run(edition);
  const add = db.prepare("INSERT OR REPLACE INTO edition_changes (date, version, report, seen_at, change) VALUES ('2026-12-26', ?, 'live-x', ?, ?)");
  assert.equal(w.service.editions().error, false);
  const real = { report: 'live-x', source: 'bbc', from: { title: 'A', link: 'https://www.bbc.co.uk/a' }, to: { id: 'live-x', title: 'B', link: 'https://www.bbc.co.uk/a' } };
  for (const [version, seenAt, value] of [[2, 5, '{}'], [2, 5, 'null'], [2, 5, '{'], [2, 'soon', JSON.stringify(real)], [1, 5, JSON.stringify(real)], [2, 5, JSON.stringify({ ...real, to: null })]]) {
    db.exec('DELETE FROM edition_changes');
    add.run(version, seenAt, value);
    const { editions, error } = w.service.editions();
    assert.deepEqual([editions.map((e) => e.date), error], [['2026-12-27', '2026-12-25'], true], `${version} ${seenAt} ${value}`);
  }
  db.close();
});

test('editions cause no request to a publisher, and without an archive there are none', async (t) => {
  const w = await world(t, '2026-12-28T22:00:00');
  await w.until('2026-12-29T01:00:00');
  const withArchive = w.calls;
  w.stop();
  t.mock.timers.reset();
  const plain = await world(t, '2026-12-28T22:00:00', { archive: false });
  await plain.until('2026-12-29T01:00:00');
  assert.equal(plain.calls, withArchive);
  assert.deepEqual(plain.service.editions(), { editions: [], error: false });
  assert.equal('editions' in (await plain.service.get()).body, false);
});

test('reading editions touches no file before the start or after the stop', async (t) => {
  const w = await world(t, '2026-12-28T22:00:00');
  w.stop();
  rmSync(w.path);
  assert.deepEqual(w.service.editions(), { editions: [], error: true });
  assert.throws(() => readFileSync(w.path));
});

/* ---------- Endpoint and releases ---------- */

test('the endpoint answers GET with the saved editions and is never cached', async (t) => {
  const w = await world(t, '2026-12-28T09:00:00');
  w.entries.push(strike());
  await w.until('2026-12-29T00:20:00');
  const ask = (method) => {
    const result = {};
    const response = { writeHead(status, headers) { Object.assign(result, { status, headers }); return response; }, end(body) { result.body = body; } };
    news.editionsHandler(w.service)({ method }, response);
    return result;
  };
  const { status, headers, body } = ask('GET');
  assert.deepEqual([status, headers['Cache-Control']], [200, 'no-store']);
  assert.deepEqual(JSON.parse(body), JSON.parse(JSON.stringify(w.service.editions())));
  assert.equal(ask('POST').status, 405);
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.match(read('server/app.js'), /'\/api\/news\/editions'/);
  assert.ok(read('server/vite.js').indexOf("'/api/news/editions'") < read('server/vite.js').indexOf("'/api/news',"), 'Vite matches by prefix');
});

test('both releases pack every file that the server imports', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const files = new Set();
  const walk = (file) => {
    if (files.has(file)) return;
    files.add(file);
    if (!file.endsWith('.js')) return;
    for (const [, path] of readFileSync(file, 'utf8').matchAll(/^(?:import|export)[^;]*? from '(\.[^']+)'/gms)) walk(resolve(dirname(file), path));
  };
  for (const file of ['index', 'app', 'archive', 'push']) walk(join(root, 'server', `${file}.js`));
  const needed = [...files].map((file) => relative(root, file)).filter((file) => file.startsWith('src/'));
  assert.ok(needed.includes('src/intelligence/history.js'));
  for (const script of ['scripts/termux/package.sh', 'scripts/desktop/package.sh']) {
    const packed = readFileSync(join(root, script), 'utf8').split('\n').filter((line) => /^\s*cp /.test(line)).join('\n').split(/\s+/);
    for (const file of needed) assert.ok(packed.some((p) => p === file || (/^src\/\w+$/.test(p) && file.startsWith(`${p}/`))), `${script} lacks ${file}`);
  }
});
