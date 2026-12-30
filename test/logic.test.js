import test from 'node:test';
import assert from 'node:assert/strict';
import { filterEvents, groupByPlace, statedTime, timeAgo, timelineTicks, timeText, withLeadFirst } from '../src/lib/events.js';
import { estimateLocation, estimateSeverity, matchTerm } from '../src/lib/estimate.js';
import { niceScale, offsetPath, pointAlong } from '../src/lib/geo.js';
import { esc, html } from '../src/lib/html.js';
import { demoEvents } from '../src/data/demo.js';
import { glossary } from '../src/data/glossary.js';
import bounds from '../src/data/region-bounds.json' with { type: 'json' };

const now = Date.parse('2026-01-21T12:00:00Z');
const hour = 3600e3;
const events = [
  { id: 'a', title: 'Port slows', summary: '', place: { name: 'Oman' }, topic: 'Trade', severity: 'high', publishedAt: now - hour },
  { id: 'b', title: 'Rain', summary: 'Heavy rain', place: { name: 'Chile' }, topic: 'Climate', severity: 'low', publishedAt: now - 10 * hour },
  { id: 'c', title: 'Old', summary: '', place: null, topic: 'Trade', severity: 'low', publishedAt: now - 50 * hour },
];
const ids = (options) => filterEvents(events, { now, hours: 24, ...options }).map((e) => e.id);

test('filters combine time window, topic, severity and search', () => {
  assert.deepEqual(ids({}), ['a', 'b']);
  assert.deepEqual(ids({ hours: 72 }), ['a', 'b', 'c']);
  assert.deepEqual(ids({ topic: 'Climate' }), ['b']);
  assert.deepEqual(ids({ severity: 'high' }), ['a']);
  assert.deepEqual(ids({ query: '  CHILE rain ' }), ['b']);
  assert.deepEqual(ids({ query: 'nothing' }), []);
});

test('timeline position hides events that had not happened yet', () => {
  assert.deepEqual(ids({ asOf: now - 5 * hour }), ['b']);
  assert.deepEqual(ids({ asOf: now - 23 * hour }), []);
});

test('events without a timestamp stay visible rather than being given one', () => {
  const [event] = filterEvents([{ ...events[0], publishedAt: null }], { now, hours: 24 });
  assert.equal(event.publishedAt, null);
  assert.equal(timeAgo(null, now), 'time not given');
});

const quake = { ...events[0], id: 'q', severity: null, publishedAt: null, occurredAt: now - 5 * hour };
const dated = { ...events[0], id: 'd', publishedAt: now, dateOnly: true }; // now is noon, as UN News gives it.

test('earthquakes are placed by when they happened, and are never called published', () => {
  const shown = (options) => filterEvents([quake], { now, hours: 24, ...options }).length;
  assert.deepEqual([shown({}), shown({ hours: 4 }), shown({ asOf: now - 6 * hour }), shown({ asOf: now - 4 * hour })], [1, 0, 0, 1]);
  assert.equal(timeText(quake, now), 'occurred 5h ago');
  assert.match(statedTime(quake), /^Occurred 21 Jan 2026/);
});

test('an article with only a date is shown on that day, without an invented time', () => {
  const shown = (at, hours = 24) => filterEvents([dated], { now: at, hours }).length;
  assert.equal(shown(now - 6 * hour), 1, 'published in the morning, though the feed says noon');
  assert.equal(shown(now - 13 * hour), 0);
  assert.equal(shown(now + 8 * hour, 6), 1, 'it may be new');
  assert.equal(shown(now + 40 * hour), 0);
  assert.equal(timeText(dated, now), 'dated 21 Jan');
  assert.equal(statedTime(dated), 'Dated 21 Jan 2026.');
  assert.equal(timeText(events[0], now), '1h ago');
  assert.match(statedTime(events[0]), /^Published 21 Jan 2026/);
  assert.equal(statedTime({ publishedAt: null }), 'Publication time not given.');
});

test('an unrated earthquake never takes the lead for its severity', () => {
  assert.deepEqual(withLeadFirst([quake, events[1], events[0]]).map((e) => e.id), ['a', 'q', 'b']);
  assert.deepEqual(withLeadFirst([events[1], quake]).map((e) => e.id), ['b', 'q']);
  assert.deepEqual(filterEvents([quake], { now, hours: 24, severity: 'low' }), []);
});

test('relative times', () => {
  assert.equal(timeAgo(now - 20e3, now), 'just now');
  assert.equal(timeAgo(now - 28 * 60e3, now), '28m ago');
  assert.equal(timeAgo(now - 3 * hour, now), '3h ago');
  assert.equal(timeAgo(now - 50 * hour, now), '2d ago');
});

test('timeline ticks run from the window start to Now', () => {
  const ticks = timelineTicks(now, 24);
  assert.equal(ticks.length, 9);
  assert.equal(ticks.at(-1), 'Now');
  assert.equal(new Set(ticks).size, 9);
});

test('stories at the same place share a marker; unlocated ones have none', () => {
  const at = (id, lat) => ({ id, place: lat === null ? null : { lat, lng: 1 } });
  const groups = groupByPlace([at('x', 5), at('y', 5), at('z', 9), at('n', null)]);
  assert.deepEqual(groups.map((g) => g.map((e) => e.id)), [['x', 'y'], ['z']]);
});

test('location estimates prefer where something happened over who acted', () => {
  const name = (t, s = '') => estimateLocation(t, s)?.name;
  assert.equal(name('US defends attack on Cuba after criticism from China and Russia'), 'Cuba');
  assert.equal(name('Ukrainian pilot among four killed in plane crash near Nigerian airport'), 'Nigeria');
  assert.equal(name('Historic Paris department store closes', 'A French icon'), 'Paris, France');
  assert.equal(name('A quiet day', 'Officials in Kenya said so'), 'Kenya');
  assert.equal(name('Tell us about turkey recipes'), undefined);
});

test('severity estimates expose the word that triggered them', () => {
  assert.deepEqual(estimateSeverity('Four dead after storms'), { level: 'high', matched: 'dead' });
  assert.equal(estimateSeverity('Floods close roads').level, 'medium');
  assert.deepEqual(estimateSeverity('Puppy visits Vatican'), { level: 'low', matched: null });
  assert.equal(estimateSeverity('Award for warm hearted deadline').level, 'low');
});

test('vocabulary matches only when the story contains the term', () => {
  assert.equal(matchTerm('New sanctions announced', '')?.id, 'sanctions');
  assert.equal(matchTerm('Puppy visits Vatican', ''), null);
});

test('scale bar picks a round distance that fits', () => {
  assert.equal(niceScale(376, 270), 100);
  assert.equal(niceScale(10000, 270), 2000);
});

test('route geometry', () => {
  const line = [[0, 0], [10, 0], [10, 10]];
  assert.deepEqual(pointAlong(line, 0), [0, 0]);
  assert.deepEqual(pointAlong(line, 0.75), [10, 5]);
  assert.deepEqual(pointAlong(line, 1), [10, 10]);
  assert.deepEqual(offsetPath([[0, 0], [10, 0]], 2), [[0, 2], [10, 2]]);
});

test('templates escape feed text', () => {
  assert.equal(String(html`<p title="${'"x"'}">${'<img onerror=1>'}</p>`), '<p title="&quot;x&quot;">&lt;img onerror=1&gt;</p>');
  assert.equal(String(html`${[html`<b>1</b>`, html`<b>2</b>`]}${null}`), '<b>1</b><b>2</b>');
  assert.equal(esc("'"), '&#39;');
});

test('every demo story is a complete field guide', () => {
  assert.equal(new Set(demoEvents.map((e) => e.id)).size, demoEvents.length);
  for (const e of demoEvents) {
    assert.ok(glossary[e.term]?.definition, `${e.id}: term`);
    assert.ok(e.why && e.body && e.stops.length >= 2, `${e.id}: content`);
    const [[s, w], [n, east]] = bounds[e.id];
    for (const { at } of e.stops) {
      assert.ok(at[0] > s && at[0] < n && at[1] > w && at[1] < east, `${e.id}: stop inside map`);
    }
  }
});

test('regression: violent verbs from real headlines rate high', () => {
  const level = (t) => estimateSeverity(t).level;
  assert.equal(level('Why has the US struck Cuba and what do we know so far?'), 'high');
  assert.equal(level('Organisers detained after 21 die at Tiakola concert crush in Cameroon'), 'high');
  assert.equal(level('US strike on Havana in maps and images'), 'high');
  assert.equal(level('Leaders say they have struck a deal on fishing'), 'low');
});

test('regression: nationality is weak evidence of place', () => {
  const place = (t, s) => estimateLocation(t, s);
  assert.equal(place('How a tragic crash bonded an outback cop and an Italian dog', '')?.name, 'Australia');
  assert.equal(place('The Italian dog that won hearts'), null);
  assert.equal(place('An Italian chef opens a cafe', 'The cafe is in Kenya')?.name, 'Kenya');
  assert.equal(place('French and German firms agree merger'), null);
  assert.deepEqual([place('Cubans tell of anxiety').name, place('Cubans tell of anxiety').basis], ['Cuba', 'nationality']);
});
