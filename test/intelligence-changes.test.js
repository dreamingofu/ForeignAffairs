import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIntelligence } from '../src/intelligence/analysis.js';
import { buildChanges } from '../src/intelligence/changes.js';
import { groupCoverage } from '../src/lib/coverage.js';

const NOW = Date.parse('2026-12-30T09:00:00Z');
const HOUR = 3600e3;
const place = (name, basis = 'headline') => ({ name, lat: 1, lng: 1, basis });
const SOURCES = ['bbc', 'dw', 'france24'].map((id) => ({ id, fetchedAt: NOW, stale: false, error: null }));
const ARCHIVE = { items: [], since: NOW - 6 * 24 * HOUR, error: false, supported: true };

let seq = 0;
function item(title, hoursAgo, rest = {}) {
  seq += 1;
  const id = rest.id ?? `live-${seq}`;
  return {
    id, group: id, source: 'bbc', title, summary: '', topic: 'Security', severity: 'medium', term: null, place: null,
    publishedAt: NOW - hoursAgo * HOUR, link: `https://www.bbc.co.uk/news/c-${id}`, ...rest,
  };
}
const build = (items, options = {}) => buildChanges(items, { now: NOW, hours: 24, sources: SOURCES, archive: ARCHIVE, previousVisit: null, error: null, ...options });
const timelineIds = (out, id) => out.entries.find((e) => e.row.story.id === id).timeline.map((t) => t.id);

test('counts grouped stories in the two adjacent windows without overlap', () => {
  const items = [
    item('Airstrikes hit depot in Syria', 1, { id: 'live-now' }),
    item('Sanctions imposed on shipping network', 24, { id: 'live-edge' }), // The edge belongs to the earlier window only.
    item('Peace talks open in Geneva', 30, { id: 'live-talks-a', group: 'g' }),
    item('Peace talks begin in Geneva', 31, { id: 'live-talks-b', group: 'g', source: 'dw' }),
    item('Airstrikes hit port in Yemen', 47, { id: 'live-yemen' }),
    item('Airstrikes hit base in Iraq', 48, { id: 'live-old' }),
  ];
  const out = build(items);
  assert.deepEqual(out.previous, { total: 3, conflict: 1, risk: 1, diplomacy: 1 });
  assert.equal(out.reason, null);
  assert.deepEqual(out.entries.map((e) => e.row.story.id), ['live-now']);
});

test('reports a zero only when the earlier window holds other reports', () => {
  const now = item('Airstrikes hit depot in Syria', 1);
  assert.deepEqual(build([now, item('Parliament debates annual budget', 30)]).previous, { total: 0, conflict: 0, risk: 0, diplomacy: 0 });
  const none = build([now]);
  assert.equal(none.previous, null);
  assert.match(none.reason, /earlier/);
});

test('withholds the comparison when either window may be incomplete but keeps the entries', () => {
  const items = [item('Airstrikes hit depot in Syria', 1), item('Airstrikes hit port in Yemen', 30)];
  const cases = {
    loadError: { error: 'The local Meridian server did not answer.' },
    noArchive: { archive: undefined },
    unsupported: { archive: { ...ARCHIVE, supported: false } },
    archiveError: { archive: { ...ARCHIVE, error: true } },
    empty: { archive: { ...ARCHIVE, since: null } },
    short: { archive: { ...ARCHIVE, since: NOW - 48 * HOUR + 1 } },
    noStatus: { sources: [] },
    stale: { sources: [...SOURCES, { id: 'un', fetchedAt: NOW, stale: true, error: null }] },
    failed: { sources: [...SOURCES, { id: 'un', fetchedAt: null, stale: false, error: 'offline' }] },
  };
  for (const [name, options] of Object.entries(cases)) {
    const out = build(items, { previousVisit: NOW - 2 * HOUR, ...options });
    assert.equal(out.previous, null, name);
    assert.ok(out.reason.length > 10 && out.reason.length < 120, name);
    assert.deepEqual(out.entries.map((e) => e.fresh), [true], name);
  }
  assert.ok(build(items, { archive: { ...ARCHIVE, since: NOW - 48 * HOUR } }).previous);
});

test('withholds the comparison when earlier recording cannot be established', () => {
  const now = item('Airstrikes hit depot in Syria', 1);
  const late = item('Airstrikes hit port in Yemen', 40, { archived: true, archivedAt: NOW - 20 * HOUR });
  const seen = item('Airstrikes hit base in Iraq', 35, { archived: true, archivedAt: NOW - 34 * HOUR });
  const gap = build([now, late]);
  assert.equal(gap.previous, null);
  assert.match(gap.reason, /may have gaps/); // Late sightings alone do not prove that Meridian was off.
  assert.equal(build([now, late, seen]).previous.total, 2);
});

test('marks reports published since the last visit, limited to the window', () => {
  const items = [item('Airstrikes hit depot in Syria', 1), item('Airstrikes hit port in Yemen', 5)];
  const fresh = (previousVisit) => { const out = build(items, { previousVisit }); return [out.since, out.entries.map((e) => e.fresh)]; };
  assert.deepEqual(fresh(NOW - 3 * HOUR), [NOW - 3 * HOUR, [true, false]]);
  assert.deepEqual(fresh(NOW - 5 * HOUR), [NOW - 5 * HOUR, [true, false]]);
  assert.deepEqual(fresh(NOW - 90 * HOUR), [NOW - 24 * HOUR, [true, true]]);
  for (const bad of [null, undefined, NaN, 'yesterday', 0, NOW + HOUR]) assert.deepEqual(fresh(bad), [null, [false, false]]);
});

test('lists every selected row once, newest first, with its lane and topic', () => {
  const rows = [
    ['Airstrikes hit depot in Syria', 'conflict', 'Strikes'],
    ['Heavy fighting reported in Sudan', 'conflict', 'Fighting'],
    ['EU imposes new sanctions on Russia', 'risk', 'Sanctions'],
    ['US deploys 2,000 troops to Poland', 'risk', 'Military activity'],
    ['Iran seizes tanker', 'risk', 'Shipping'],
    ['Inspectors report wider uranium enrichment', 'risk', 'Nuclear'],
    ['UN chief warns against further escalation', 'risk', 'Security threat'],
    ['Turkey closes its airspace', 'risk', 'Diplomatic rupture'],
    ['Undersea cable cut in Baltic', 'risk', 'Infrastructure'],
    ['Russia denies attack on hospital', 'risk', 'Disputed claim'],
    ['India and China resume border talks', 'diplomacy', 'Talks'],
    ['Truce holds in Lebanon', 'diplomacy', 'Ceasefire'],
    ['Leaders sign arms treaty', 'diplomacy', 'Agreement'],
    ['Security Council meets on Haiti', 'diplomacy', 'Security Council'],
    ['Peru restores diplomatic ties with Mexico', 'diplomacy', 'Diplomacy'],
  ];
  const items = rows.map(([title], i) => item(title, i + 1));
  const current = buildIntelligence(items, { now: NOW, hours: 24, sources: SOURCES });
  const out = build([...items].reverse(), { current });
  assert.deepEqual(out.entries.map((e) => [e.row.story.title, e.lane, e.topic]), rows);
  const all = Object.values(current.lanes).flat();
  assert.ok(out.entries.every((e) => all.includes(e.row)), 'rows are the original intelligence rows');
});

test('orders a timeline of grouped and closely related reports, including those before the window', () => {
  const syria = place('Syria');
  const items = [
    item('Airstrikes hit depot in Syria', 1, { id: 'live-main', group: 'g', place: syria }),
    item('Airstrikes hit Syria depot', 3, { id: 'live-same', group: 'g', source: 'dw', place: syria }),
    item('Airstrikes hit depot in Syria', 4, { id: 'live-reissue', group: 'g', place: syria, link: 'https://www.bbc.co.uk/news/c-live-main?utm_source=rss' }),
    item('Drone strikes hit airfield near Damascus', 60, { id: 'live-before', place: place('Damascus, Syria'), archived: true }),
    item('Drone strikes hit airfield', 59, { id: 'live-before-2', group: 'live-before', source: 'dw', place: syria, archived: true }),
    // Another subject, another place, no usable time, or not a development.
    item('Syria ceasefire talks resume', 5, { id: 'live-talks', place: syria }),
    item('Airstrikes hit port in Yemen', 6, { id: 'live-yemen', place: place('Yemen') }),
    item('Airstrikes hit town in Syria', 7, { id: 'live-date', place: syria, dateOnly: true }),
    item('Airstrikes hit town in Syria', 8, { id: 'live-undated', place: syria, publishedAt: null, occurredAt: NOW - HOUR }),
    item('Airstrikes hit town in Syria', -2, { id: 'live-future', place: syria }),
    item('Opinion: Airstrikes in Syria were a mistake', 9, { id: 'live-opinion', place: syria }),
  ];
  const out = build(items);
  assert.deepEqual(timelineIds(out, 'live-main'), ['live-before', 'live-same', 'live-main']);
  assert.deepEqual(out.entries[0].timeline[0], {
    id: 'live-before', source: 'bbc', title: 'Drone strikes hit airfield near Damascus', at: NOW - 60 * HOUR,
  });
});

test('does not link reports that share only a sender, a venue or a nationality', () => {
  const us = place('US');
  const geneva = place('Geneva, Switzerland');
  const items = [
    item('US imposes sanctions on Iran', 1, { id: 'live-iran', place: us }),
    item('US imposes sanctions on Venezuela', 2, { id: 'live-ven', place: us }),
    item('US extends sanctions against Iran', 3, { id: 'live-iran-2', place: us }),
    item('US announces new sanctions on tanker operators', 4, { id: 'live-vague', place: us }),
    item('Peace talks open in Geneva', 5, { id: 'live-geneva', place: geneva }),
    item('Nuclear talks resume in Geneva', 6, { id: 'live-geneva-2', place: geneva }),
    item('Israeli airstrikes hit depot', 7, { id: 'live-isr', place: place('Israel', 'nationality') }),
    item('Israeli airstrikes hit convoy', 8, { id: 'live-isr-2', place: place('Israel', 'nationality') }),
    item('Sanctions on Syria extended', 9, { id: 'live-syr', place: place('Syria') }),
    item('EU imposes sanctions on Syria', 10, { id: 'live-syr-2', place: place('Syria') }),
    item('Sudan truce holds', 11, { id: 'live-sud', place: place('Sudan') }),
    item('Sudan ceasefire talks resume', 12, { id: 'live-sud-2', place: place('Sudan') }),
  ];
  const out = build(items);
  assert.deepEqual(timelineIds(out, 'live-iran'), ['live-iran-2', 'live-iran']);
  assert.deepEqual(timelineIds(out, 'live-syr'), ['live-syr-2', 'live-syr']);
  assert.deepEqual(timelineIds(out, 'live-sud'), ['live-sud-2', 'live-sud']);
  for (const id of ['live-ven', 'live-vague', 'live-geneva', 'live-isr']) assert.deepEqual(timelineIds(out, id), [id]);
});

test('works on really grouped items and tolerates missing input', () => {
  const items = groupCoverage([
    item('Airstrikes destroy Latakia fuel depot in Syria', 1, { place: place('Syria') }),
    item('Airstrikes destroy fuel depot near Latakia, Syria', 2, { source: 'dw', place: place('Syria') }),
  ]);
  assert.equal(build(items).entries[0].timeline.length, 2);
  for (const input of [null, undefined, []]) {
    const out = buildChanges(input, { now: NOW });
    assert.deepEqual([out.previous, out.since, out.entries, typeof out.reason], [null, null, [], 'string']);
  }
});

test('keeps stale and failed sources out of timelines, as in the lanes', () => {
  const syria = place('Syria');
  const items = [
    item('Airstrikes hit depot in Syria', 1, { id: 'live-main', group: 'g', place: syria }),
    item('Airstrikes hit Syria depot', 2, { id: 'live-dw', group: 'g', source: 'dw', place: syria }),
    item('Drone strikes hit airfield in Syria', 30, { id: 'live-f24', source: 'france24', place: syria }),
    item('Missile strikes hit Syria base', 31, { id: 'live-held', stale: true, place: syria }),
    item('Shelling reported in Syria', 32, { id: 'live-ok', place: syria }),
  ];
  const [bbc, dw, france24] = SOURCES;
  const down = [bbc, { ...dw, stale: true }, { ...france24, fetchedAt: null, error: 'offline' }];
  assert.deepEqual(timelineIds(build(items, { sources: down }), 'live-main'), ['live-ok', 'live-main']);
  assert.deepEqual(timelineIds(build(items), 'live-main'), ['live-ok', 'live-f24', 'live-dw', 'live-main']);
});
