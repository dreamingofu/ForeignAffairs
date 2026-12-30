import test from 'node:test';
import assert from 'node:assert/strict';
import { groupCoverage } from '../src/lib/coverage.js';
import { advance, matches } from '../src/watch/engine.js';

const NOW = Date.parse('2026-12-29T20:00:00Z');
const MIN = 60e3;
const HOUR = 3600e3;

let seq = 0;
function item(source, title, {
  summary = '',
  topic = 'Society',
  severity = 'low',
  minsAgo = 10,
  publishedAt = minsAgo === null ? null : NOW - minsAgo * MIN,
  link = `https://www.bbc.co.uk/news/story-${seq + 1}`,
  ...rest
} = {}) {
  seq += 1;
  return {
    id: `live-${seq}`,
    source,
    title,
    summary,
    topic,
    severity,
    term: null,
    place: null,
    publishedAt,
    link,
    ...rest,
  };
}

const grouped = (list) => groupCoverage(list);
const roundTrip = (state) => JSON.parse(JSON.stringify(state));

test('matches returns newest first, applies OR within groups and AND across groups, and empty matches nothing', () => {
  const pool = grouped([
    item('bbc', 'India approves new sanctions on oil firm', { topic: 'Trade', severity: 'low', minsAgo: 40 }),
    item('dw', 'India opens railway corridor', { topic: 'Economy', severity: 'high', minsAgo: 10 }),
    item('france24', 'EU extends sanctions against Minsk', { topic: 'Trade', severity: 'high', minsAgo: 5 }),
    item('aljazeera', 'Japan and India launch naval exercise', { topic: 'Security', severity: 'medium', minsAgo: 20 }),
  ]);

  assert.deepEqual(matches(pool, { countries: [], subjects: [] }), []);
  assert.deepEqual(matches(pool, {}), []);

  const byCountry = matches(pool, { countries: ['india', 'japan'], subjects: [] });
  assert.deepEqual(byCountry.map((r) => r.story.id), [pool[1].id, pool[3].id, pool[0].id]);
  assert.deepEqual(byCountry[0].reasons, ['India']);
  assert.deepEqual(byCountry[1].reasons, ['India', 'Japan']);

  const bySubject = matches(pool, { countries: [], subjects: ['sanctions'] });
  assert.deepEqual(bySubject.map((r) => r.story.id), [pool[2].id, pool[0].id]);
  assert.deepEqual(bySubject[0].reasons, ['Sanctions']);

  const both = matches(pool, { countries: ['india'], subjects: ['sanctions'], level: 'high', paused: true });
  assert.deepEqual(both.map((r) => r.story.id), [pool[0].id], 'level and paused affect alerts only');
  assert.deepEqual(both[0].reasons, ['India', 'Sanctions']);
});

test('reuses actors.js ambiguity and Spanish rules and subjectsOf figurative exclusions', () => {
  const pool = grouped([
    item('bbc', 'Storm in Atlanta, Georgia, as governor speaks', { topic: 'Climate', severity: 'high' }),
    item('bbc', 'Wildfire grows in New Mexico', { topic: 'Climate', severity: 'high' }),
    item('bbc', 'Michael Jordan opens clinic', { topic: 'Society', severity: 'low' }),
    item('bbc', 'Ask us about turkey recipes', { topic: 'Society', severity: 'low' }),
    item('bbc', 'Turkish Airlines adds flights', { topic: 'Economy', severity: 'low' }),
    item('bbc', 'Indian Ocean ships slow down', { topic: 'Trade', severity: 'low' }),
    item('bbc', 'U.S. and U.K. impose new sanctions', { topic: 'Trade', severity: 'high' }),
    item('mundo', 'Reino Unido y EE.UU. aprueban sanciones contra Rusia', { topic: 'Trade', severity: 'high' }),
    item('bbc', 'Actor recovers from heart attack', { topic: 'Society', severity: 'low' }),
    item('bbc', 'Trade war worries exporters', { topic: 'Trade', severity: 'low' }),
    item('usgs', 'M 6.1 - 20 km south of Hualien, Taiwan', { topic: 'Earthquake', severity: null, publishedAt: null, occurredAt: NOW - 10 * MIN, place: { name: '20 km south of Hualien, Taiwan', lat: 23.8, lng: 121.6, basis: 'reported' } }),
  ]);

  assert.deepEqual(matches(pool, { countries: ['georgia', 'mexico', 'jordan', 'turkey', 'india'] }), []);
  assert.deepEqual(matches(pool, { subjects: ['conflict'] }), []);

  const usUk = matches(pool, { countries: ['united-states', 'united-kingdom'], subjects: ['sanctions'] });
  assert.equal(usUk.length, 2);
  assert.ok(usUk.some((r) => r.reasons.includes('United States') && r.reasons.includes('United Kingdom') && r.reasons.includes('Sanctions')));
  assert.ok(usUk.some((r) => r.story.source === 'mundo' && r.reasons.includes('United Kingdom') && r.reasons.includes('Sanctions')));

  const quake = matches(pool, { countries: ['taiwan'], subjects: ['disasters'] });
  assert.equal(quake.length, 1);
  assert.deepEqual(quake[0].reasons, ['Taiwan', 'Disasters and climate']);
});

test('matches across related articles in a group without emitting false other subject', () => {
  const title = 'Astronauts complete spacewalk to repair ISS cooling system';
  const pool = grouped([
    item('bbc', title, { summary: 'Crew worked outside for six hours.', minsAgo: 30, severity: 'low' }),
    item('dw', title, { summary: 'India joined talks on sanctions for space debris.', minsAgo: 10, severity: 'low' }),
  ]);

  const found = matches(pool, { countries: ['india'], subjects: ['sanctions'] });
  assert.equal(found.length, 1);
  assert.equal(found[0].story.id, pool[1].id);
  assert.deepEqual(found[0].reasons, ['India', 'Sanctions']);

  const leadOnlyOther = grouped([
    item('bbc', 'Port talks in Vienna continue today', { summary: 'Officials met in Vienna.', minsAgo: 20, severity: 'low', place: { name: 'Austria', lat: 47.6, lng: 14.1 } }),
    item('dw', 'Port talks in Vienna continue today', { summary: 'New sanctions are on the table.', minsAgo: 10, severity: 'low', place: { name: 'Austria', lat: 47.6, lng: 14.1 } }),
  ]);
  assert.equal(leadOnlyOther[0].group, leadOnlyOther[1].group);
  assert.deepEqual(matches(leadOnlyOther, { subjects: ['other'] }), []);
});

test('advance first load is silent baseline and alerts only on new eligible stories', () => {
  const prefs = { countries: ['india'], subjects: [], level: 'high', paused: false, desktop: false };
  const initial = grouped([item('bbc', 'India faces severe flood', { topic: 'Climate', severity: 'high', minsAgo: 10 })]);

  const first = advance(null, initial, prefs, NOW);
  assert.deepEqual(first.alerts, []);
  assert.deepEqual(first.state, roundTrip(first.state));

  const newer = item('dw', 'India hit by major earthquake', { topic: 'Climate', severity: 'high', minsAgo: 2 });
  const low = item('france24', 'India hosts film festival', { topic: 'Society', severity: 'low', minsAgo: 1 });
  const second = advance(roundTrip(first.state), grouped([...initial, newer, low]), prefs, NOW);
  assert.deepEqual(second.alerts.map((a) => a.story.id), [newer.id]);
  assert.deepEqual(second.alerts[0].reasons, ['India']);

  // Calling again with the same snapshot emits nothing.
  const third = advance(roundTrip(second.state), grouped([...initial, newer, low]), prefs, NOW);
  assert.deepEqual(third.alerts, []);
});

test('advance defaults level to high and honors medium and all', () => {
  const base = grouped([]);
  const prefsDefault = { countries: ['india'], subjects: [] };
  const prefsMedium = { countries: ['india'], subjects: [], level: 'medium' };
  const prefsAll = { countries: ['india'], subjects: [], level: 'all' };
  const s0Default = advance(null, base, prefsDefault, NOW).state;
  const s0Medium = advance(null, base, prefsMedium, NOW).state;
  const s0All = advance(null, base, prefsAll, NOW).state;

  const high = item('bbc', 'India strike kills five', { topic: 'Security', severity: 'high', minsAgo: 5 });
  const med = item('dw', 'India flood closes highway', { topic: 'Climate', severity: 'medium', minsAgo: 4 });
  const low = item('france24', 'India opens new port gate', { topic: 'Trade', severity: 'low', minsAgo: 3 });
  const unrated = item('usgs', 'M 5.4 - 10 km west of Delhi, India', { topic: 'Earthquake', severity: null, publishedAt: null, occurredAt: NOW - 2 * MIN, place: { name: '10 km west of Delhi, India', lat: 28.6, lng: 77.1, basis: 'reported' } });
  const snapshot = grouped([high, med, low, unrated]);

  assert.deepEqual(advance(s0Default, snapshot, prefsDefault, NOW).alerts.map((a) => a.story.id), [high.id]);
  assert.deepEqual(advance(s0Medium, snapshot, prefsMedium, NOW).alerts.map((a) => a.story.id), [med.id, high.id]);
  assert.deepEqual(advance(s0All, snapshot, prefsAll, NOW).alerts.map((a) => a.story.id), [unrated.id, low.id, med.id, high.id]);
});

test('no breaking alerts for stale, archived, future, undated, date-only, or older than 2h stories', () => {
  const prefs = { countries: ['india'], subjects: [], level: 'all', paused: false, desktop: false };
  const s0 = advance(null, [], prefs, NOW).state;

  const bad = [
    item('bbc', 'India stale alert', { stale: true, minsAgo: 5 }),
    item('bbc', 'India archived alert', { archived: true, minsAgo: 5 }),
    item('bbc', 'India future alert', { publishedAt: NOW + 1 }),
    item('bbc', 'India undated alert', { publishedAt: null }),
    item('un', 'India date-only alert', { dateOnly: true, minsAgo: 5 }),
    item('bbc', 'India too old alert', { minsAgo: 121, publishedAt: NOW - (2 * HOUR + 1) }),
  ];
  const boundaryOk = [
    item('bbc', 'India exactly two hours old', { publishedAt: NOW - 2 * HOUR }),
    item('dw', 'India right now', { publishedAt: NOW }),
  ];

  const res = advance(s0, grouped([...bad, ...boundaryOk]), prefs, NOW);
  assert.deepEqual(res.alerts.map((a) => a.story.id), [boundaryOk[1].id, boundaryOk[0].id]);
  assert.deepEqual(matches(grouped(bad.filter((x) => !x.archived)), prefs).length, 5, 'matches still shows current non-archived stories');
});

test('dedups across lead changes and canonical-URL aliases and keeps stable links', () => {
  const prefs = { countries: ['india'], subjects: ['sanctions'], level: 'high', paused: false, desktop: false };
  const india = { name: 'India', lat: 22.5, lng: 79 };
  const firstArt = item('bbc', 'India hit by new oil sanctions package', {
    topic: 'Trade', severity: 'high', minsAgo: 30, place: india, link: 'https://www.bbc.co.uk/news/india-oil?at_medium=RSS',
  });
  const s1 = advance(null, grouped([firstArt]), prefs, NOW).state;

  // Lead change: newer article from DW joins the same event group.
  const secondArt = item('dw', 'India hit by new oil sanctions package today', {
    topic: 'Trade', severity: 'high', minsAgo: 5, place: india, link: 'https://www.dw.com/en/india-oil',
  });
  const withLeadChange = grouped([firstArt, secondArt]);
  assert.equal(withLeadChange[0].group, withLeadChange[1].group);
  const r2 = advance(s1, withLeadChange, prefs, NOW);
  assert.deepEqual(r2.alerts, [], 'lead change on an already seen group must not re-alert');

  // Canonical URL rewrite: same page with new id and tracking stripped produces alias containing firstArt.id.
  const rewritten = item('bbc', 'India hit by new oil sanctions package updated', {
    topic: 'Trade', severity: 'high', minsAgo: 2, place: india, link: 'https://www.bbc.co.uk/news/india-oil#top',
  });
  const r3 = advance(r2.state, grouped([firstArt, rewritten]), prefs, NOW);
  assert.deepEqual(r3.alerts, [], 'canonical page alias must not re-alert');

  const [found] = matches(grouped([firstArt, rewritten]), prefs);
  assert.equal(found.story.link, rewritten.link);
});

test('dedups replaced id when old id disappears using hashed canonical URL without storing raw queries', () => {
  const prefs = { countries: ['india'], subjects: ['sanctions'], level: 'high', paused: false, desktop: false };
  const oldArt = item('bbc', 'India faces new oil sanctions', {
    topic: 'Trade',
    severity: 'high',
    minsAgo: 20,
    link: 'https://www.bbc.co.uk/news/replaced?at_medium=RSS&utm_source=secret_token#first',
  });
  const s1 = advance(null, grouped([oldArt]), prefs, NOW);
  assert.deepEqual(s1.alerts, []);
  const prevSnapshot = JSON.stringify(s1.state);
  assert.doesNotMatch(prevSnapshot, /secret_token|utm_source|at_medium|https?:\/\//);

  // Old id is completely gone; new id points to same canonical URL with different tracking/hash.
  const newArt = item('bbc', 'India faces new oil sanctions update', {
    topic: 'Trade',
    severity: 'high',
    minsAgo: 5,
    link: 'https://www.bbc.co.uk/news/replaced?at_campaign=push&utm_medium=alert#second',
  });
  const r2 = advance(s1.state, grouped([newArt]), prefs, NOW);
  assert.deepEqual(r2.alerts, [], 'replaced id for same canonical page must not re-alert');
  assert.equal(JSON.stringify(s1.state), prevSnapshot, 'previous state must not be mutated');

  // Meaningful query params remain distinct while staying absent from serialized state.
  const doc1 = item('un', 'India sanctions notice one', {
    topic: 'Trade',
    severity: 'high',
    minsAgo: 15,
    link: 'https://news.un.org/doc?id=private101',
  });
  const doc2 = item('un', 'India sanctions notice two', {
    topic: 'Trade',
    severity: 'high',
    minsAgo: 3,
    link: 'https://news.un.org/doc?id=private202',
  });
  const sDoc1 = advance(r2.state, grouped([newArt, doc1]), prefs, NOW);
  const sDoc2 = advance(sDoc1.state, grouped([newArt, doc2]), prefs, NOW);
  assert.equal(sDoc2.alerts.length, 1);
  assert.equal(sDoc2.alerts[0].story.id, doc2.id);
  assert.doesNotMatch(JSON.stringify(sDoc2.state), /private101|private202|\?/);
});

test('never retro-alerts on prefs change, pause/unpause, or empty prefs', () => {
  const storyIndia = item('bbc', 'India faces major earthquake', { topic: 'Climate', severity: 'high', minsAgo: 10 });
  const storyChile = item('bbc', 'Chile hit by major earthquake', { topic: 'Climate', severity: 'high', minsAgo: 8 });
  const snap = grouped([storyIndia, storyChile]);

  // Empty -> non-empty must not retro-alert.
  const emptyState = advance(null, snap, { countries: [], subjects: [], level: 'high', paused: false }, NOW).state;
  const afterPick = advance(emptyState, snap, { countries: ['india'], subjects: [], level: 'high', paused: false }, NOW);
  assert.deepEqual(afterPick.alerts, []);

  // Adding another country must not retro-alert on Chile.
  const afterAdd = advance(afterPick.state, snap, { countries: ['india', 'chile'], subjects: [], level: 'high', paused: false }, NOW);
  assert.deepEqual(afterAdd.alerts, []);

  // Pausing suppresses new story and unpausing does not retro-alert it.
  const pausedState = advance(afterAdd.state, snap, { countries: ['india', 'chile'], subjects: [], level: 'high', paused: true }, NOW).state;
  const whilePaused = item('dw', 'India hit by deadly storm', { topic: 'Climate', severity: 'high', minsAgo: 2 });
  const duringPause = advance(pausedState, grouped([...snap, whilePaused]), { countries: ['india', 'chile'], subjects: [], level: 'high', paused: true }, NOW);
  assert.deepEqual(duringPause.alerts, []);
  const afterResume = advance(duringPause.state, grouped([...snap, whilePaused]), { countries: ['india', 'chile'], subjects: [], level: 'high', paused: false }, NOW);
  assert.deepEqual(afterResume.alerts, []);

  // Lowering severity level does not retro-alert existing low stories.
  const lowStory = item('france24', 'India launches new trade portal', { topic: 'Trade', severity: 'low', minsAgo: 3 });
  const highRun = advance(afterResume.state, grouped([...snap, whilePaused, lowStory]), { countries: ['india', 'chile'], subjects: [], level: 'high', paused: false }, NOW);
  assert.deepEqual(highRun.alerts, []);
  const lowered = advance(highRun.state, grouped([...snap, whilePaused, lowStory]), { countries: ['india', 'chile'], subjects: [], level: 'all', paused: false }, NOW);
  assert.deepEqual(lowered.alerts, []);
});

test('handles malformed previous state, keeps seen history bounded, and never mutates input items', () => {
  const prefs = { countries: ['india'], subjects: [], level: 'high', paused: false };
  const sample = item('bbc', 'India faces earthquake', { topic: 'Climate', severity: 'high', minsAgo: 5 });
  const frozen = JSON.stringify(sample);

  const badPrev = advance({ v: 99, seen: 'oops' }, grouped([sample]), prefs, NOW);
  assert.deepEqual(badPrev.alerts, []);
  assert.equal(JSON.stringify(sample), frozen);

  // Feed 1800 unique old items and verify state stays bounded and JSON-safe.
  let state = null;
  for (let batch = 0; batch < 18; batch += 1) {
    const chunk = grouped(Array.from({ length: 100 }, (_, i) => item('bbc', `India update batch ${batch} item ${i}`, {
      severity: 'low', minsAgo: 10, link: `https://www.bbc.co.uk/news/b-${batch}-${i}`,
    })));
    state = advance(state, chunk, prefs, NOW).state;
  }
  const serialized = JSON.stringify(state);
  const parsed = JSON.parse(serialized);
  assert.ok(parsed.seen.length <= 1500, `expected bounded seen <= 1500, got ${parsed.seen.length}`);
  assert.deepEqual(parsed, state);
});
