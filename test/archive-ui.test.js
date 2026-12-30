import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveSummary, combine, inWindow, preferCurrent, splitStories, takeArchive } from '../src/context/archive.js';
import { filterEvents } from '../src/lib/events.js';
import { toStories } from '../src/lib/coverage.js';

const HOUR = 3600e3;
const now = Date.parse('2026-12-29T20:00:00Z');
const item = (id, { source = 'bbc', title = `Story ${id}`, hoursAgo = 1, ...rest } = {}) => ({
  id: `live-${id}`, source, title, summary: '', link: `https://www.bbc.co.uk/news/${id}`, topic: 'Society', severity: 'low', term: null, place: null,
  publishedAt: hoursAgo === null ? null : now - hoursAgo * HOUR, ...rest,
});
const empty = takeArchive(undefined, {});

test('a server without an archive leaves the feed exactly as it was', () => {
  for (const data of [{}, { archiveItems: null, archiveSince: null }, { archiveItems: 'nonsense', archiveError: 'x' }]) {
    const archive = takeArchive(undefined, data);
    assert.deepEqual(archive.items, []);
    assert.equal(archive.since, null);
    const all = combine([item('a')], archive);
    assert.deepEqual(all.map((i) => i.id), ['live-a']);
    assert.ok(!all[0].archived);
  }
  assert.equal(empty.supported, false);
  assert.match(archiveSummary(empty, { now, hours: 24 }), /No archive/);
});

test('distinct ids are combined, and the current feed wins a duplicate', () => {
  const archive = takeArchive(undefined, { archiveItems: [item('a', { title: 'Old wording' }), item('b', { archivedAt: now - 5 * HOUR }), item('b')], archiveSince: now - 30 * HOUR });
  const all = combine([item('a', { title: 'New wording' })], archive);
  assert.deepEqual(all.map((i) => [i.id, i.title, Boolean(i.archived)]), [['live-a', 'New wording', false], ['live-b', 'Story b', true]]);
  assert.equal(all[1].archivedAt, now - 5 * HOUR);
  assert.ok(all.every((i) => i.group));
});

test('malformed archive entries are dropped and bad times are not invented', () => {
  const { items } = takeArchive(undefined, { archiveItems: [null, {}, { id: 'demo', title: 'x' }, item('c', { publishedAt: 'soon', archivedAt: 'later' })] });
  assert.equal(items.length, 1);
  assert.equal(items[0].publishedAt, null);
  assert.equal(items[0].archivedAt, null);
});

test('a failed archive read keeps what was already received', () => {
  const before = takeArchive(undefined, { archiveItems: [item('b')], archiveSince: 5 });
  const after = takeArchive(before, { archiveItems: [], archiveSince: null, archiveError: true });
  assert.deepEqual([after.items.length, after.since, after.error], [1, 5, true]);
  assert.match(archiveSummary(after, { now, hours: 24 }), /could not/);
});

test('an archived article never stands in for current coverage of the same event', () => {
  const title = 'Astronauts complete spacewalk to repair ISS cooling system';
  const archive = takeArchive(undefined, { archiveItems: [item('late', { title, hoursAgo: 1 })] });
  const all = combine([item('live', { title, source: 'dw', hoursAgo: 3 })], archive);
  assert.equal(all[0].group, all[1].group);
  const [story, ...rest] = toStories(preferCurrent(all), all);
  assert.equal(rest.length, 0);
  assert.equal(story.id, 'live-live');
  assert.equal(story.coverage.length, 2, 'the archived article is still listed as related');
});

test('current stories come before archived ones', () => {
  const all = combine([item('a', { hoursAgo: 20 })], takeArchive(undefined, { archiveItems: [item('b', { severity: 'high', hoursAgo: 2 })] }));
  const { current, archived } = splitStories(toStories(preferCurrent(all), all));
  assert.deepEqual([current.map((s) => s.id), archived.map((s) => s.id)], [['live-a'], ['live-b']]);
});

test('the timeline uses publication time; undated archive entries need an observation inside the window', () => {
  const all = combine([], takeArchive(undefined, { archiveItems: [
    item('late-seen', { hoursAgo: 40, archivedAt: now - HOUR }),
    item('undated-new', { hoursAgo: null, archivedAt: now - 2 * HOUR }),
    item('undated-old', { hoursAgo: null, archivedAt: now - 90 * HOUR }),
    item('undated-unknown', { hoursAgo: null }),
  ] }));
  const time = { now, hours: 24, asOf: now };
  assert.deepEqual(filterEvents(all, time).filter((e) => inWindow(e, time)).map((e) => e.id), ['live-undated-new']);
  assert.ok(inWindow(item('z', { hoursAgo: null }), time), 'undated current items keep today’s behaviour');
});

test('an archived earthquake follows the time it happened, not when it was seen', () => {
  const quake = item('q', { source: 'usgs', hoursAgo: null, severity: null, occurredAt: now - 30 * HOUR, archivedAt: now - HOUR });
  const [held] = combine([], takeArchive(undefined, { archiveItems: [quake, item('bad', { hoursAgo: null, occurredAt: 'soon' })] }));
  const shown = (hours) => filterEvents([held], { now, hours }).filter((e) => inWindow(e, { now, hours })).length;
  assert.deepEqual([held.occurredAt, shown(24), shown(72)], [now - 30 * HOUR, 0, 1]);
  assert.equal(takeArchive(undefined, { archiveItems: [item('bad', { occurredAt: 'soon' })] }).items[0].occurredAt, null);
});

test('the summary states real coverage and says when the window reaches further back', () => {
  const archive = takeArchive(undefined, { archiveItems: [item('b')], archiveSince: now - 10 * HOUR });
  assert.match(archiveSummary(archive, { now, hours: 24 }), /1 earlier headline\b/);
  assert.match(archiveSummary(archive, { now, hours: 24 }), /Earliest retained report seen .*gaps are possible/);
  assert.match(archiveSummary(archive, { now, hours: 24 }), /only while its server is running/);
  assert.doesNotMatch(archiveSummary(archive, { now, hours: 24 }), /while Live is open/);
  assert.match(archiveSummary(archive, { now, hours: 24 }), /reaches further back/);
  assert.doesNotMatch(archiveSummary(archive, { now, hours: 6 }), /reaches further back/);
});
