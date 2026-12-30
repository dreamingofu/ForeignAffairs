import test from 'node:test';
import assert from 'node:assert/strict';
import { demoEvents } from '../src/data/demo.js';
import { groupCoverage } from '../src/lib/coverage.js';
import { estimateLocation, explainSeverity } from '../src/lib/estimate.js';
import { buildIntelligence } from '../src/intelligence/analysis.js';
import { buildDaily } from '../src/intelligence/daily.js';

const NOW = Date.parse('2026-12-30T09:00:00Z');
const HOUR = 3600e3;
const HOSTS = { bbc: 'www.bbc.co.uk', dw: 'www.dw.com', aljazeera: 'www.aljazeera.com', france24: 'www.france24.com', fcdo: 'www.gov.uk', un: 'news.un.org' };

let seq = 0;
/** An article as the live feed delivers it, with the same place and severity estimates. */
const article = (source, title, { hoursAgo = 2, summary = '', ...rest } = {}) => {
  seq += 1;
  return {
    id: `live-${String(seq).padStart(3, '0')}`, source, title, summary, topic: 'Security', term: null,
    link: `https://${HOSTS[source]}/news/${seq}`, publishedAt: NOW - hoursAgo * HOUR,
    severity: explainSeverity(`${title} ${summary}`).level, place: estimateLocation(title, summary, source), ...rest,
  };
};
const daily = (articles, options = {}) => buildDaily(groupCoverage(articles), { now: NOW, ...options });
const only = (title, rest) => {
  const { rows } = daily([article('bbc', title, rest)]);
  assert.equal(rows.length, 1, `${title} is selected`);
  return rows[0];
};
const titles = (result) => result.rows.map((r) => r.story.title);

const UKRAINE = [
  'Russian airstrikes hit Kharkiv apartment block', 'Russian missile strike damages Odesa port', 'Russian drone strike sets Kyiv depot ablaze',
  'Heavy fighting reported near Zaporizhzhia in Ukraine', 'Russian shelling cuts power in Kherson, Ukraine', 'Ukraine reports Russian airstrikes on Dnipro railway',
];

/* ---------- Contract and eligibility ---------- */

test('nothing eligible gives an empty briefing', () => {
  for (const input of [null, undefined, [], [null]]) {
    assert.deepEqual(buildDaily(input, { now: NOW }), { total: 0, publishers: 0, official: 0, rows: [] });
  }
  assert.deepEqual(buildDaily().rows, []);
});

test('uses the eligible stories of the last 24 hours, and counts them before the shortlist', () => {
  const good = article('bbc', 'Kenya and Somalia hold border talks');
  const items = groupCoverage([
    good,
    article('dw', 'Sudan army launches new offensive', { hoursAgo: 24 }),
    article('dw', 'Turkey imposes sanctions on Syria', { hoursAgo: -1 }),
    article('dw', 'India and China hold border talks', { dateOnly: true }),
    article('dw', 'Israeli airstrikes hit Lebanon', { stale: true }),
    article('dw', 'Chad closes border with Libya', { publishedAt: null, occurredAt: NOW - HOUR }),
    article('france24', 'Iran nuclear talks resume in Vienna'),
    article('bbc', 'Libya imposes no new sanctions on Egypt'),
    { ...good, archived: true },
    demoEvents[0],
  ]);
  const options = { now: NOW, sources: [{ id: 'france24', fetchedAt: NOW, stale: true }] };
  const result = buildDaily(items, options);
  assert.deepEqual(titles(result), ['Kenya and Somalia hold border talks']);
  const { total, publishers, official } = buildIntelligence(items, { ...options, hours: 24 });
  assert.deepEqual([result.total, result.publishers, result.official], [total, publishers, official]);
  assert.equal(result.total, 1);
});

test('rows hold the grouped story, its time, place, reason and assessment', () => {
  const { rows: [row] } = daily([
    article('bbc', 'Israeli airstrikes flatten Beirut suburb of Dahiyeh', { hoursAgo: 3 }),
    article('dw', 'Israeli airstrikes flatten Dahiyeh suburb in Beirut', { hoursAgo: 2 }),
  ]);
  assert.deepEqual(Object.keys(row).sort(), ['at', 'evidence', 'lane', 'place', 'point', 'reason', 'story']);
  assert.equal(row.story.coverage.length, 2);
  assert.equal(row.at, NOW - 2 * HOUR);
  assert.equal(row.lane, 'conflict');
  assert.match(row.place, /Lebanon/);
  assert.equal(row.reason, 'Headline describes airstrikes');
  assert.equal(row.evidence.publishers, 2);
  assert.doesNotMatch(JSON.stringify([row.reason, row.point]), /[<>]/);
  assert.equal(only('Ministers hold peace talks').place, null);
});

/* ---------- Selection ---------- */

test('one crisis does not crowd out other situations', () => {
  const others = ['Sudan army launches new offensive in Darfur', 'EU imposes new sanctions on Belarus', 'India and Pakistan hold border talks', 'Venezuela recalls its ambassador from Peru'];
  const result = daily([...UKRAINE.map((t) => article('bbc', t, { hoursAgo: 1 })), ...others.map((t) => article('dw', t, { hoursAgo: 20 }))]);
  assert.equal(result.total, 10);
  assert.equal(result.rows.length, 5);
  assert.deepEqual(titles(result).filter((t) => others.includes(t)).sort(), [...others].sort());
});

test('a second story on one crisis is kept when there is nothing else', () => {
  const result = daily(UKRAINE.map((t) => article('bbc', t)));
  assert.equal(result.total, 6);
  assert.equal(result.rows.length, 5);
});

// Two crises, each reported in several lanes, as on a day when the feeds follow little else.
const CUBA = {
  risk: 'US imposes new sanctions on Cuba', conflict: ['US airstrikes hit military depot in Cuba', 'US missile strike damages Havana port in Cuba'],
  official: 'UK urges restraint in Cuba', talks: 'Cuba and US hold border talks at Guantanamo naval base',
};
const IRAN = { risk: 'Iran limits IAEA access to Natanz enrichment site', conflict: ['Israeli airstrikes hit Iran air base', 'Israeli missile strikes hit Isfahan in Iran'] };

test('a repeated crisis fills a lane that is still missing before it repeats a lane', () => {
  const broad = (title, hoursAgo) => ['bbc', 'dw', 'aljazeera', 'france24'].map((source, i) => article(source, title, { hoursAgo: hoursAgo + i / 10 }));
  const result = daily([
    ...broad(CUBA.risk, 1), ...broad(IRAN.risk, 2), ...broad('Kenya and Uganda hold border talks in Kisumu', 3),
    ...broad(CUBA.talks, 1.5),
    ...[...CUBA.conflict, ...IRAN.conflict].map((t) => article('bbc', t, { hoursAgo: 22 })),
    article('fcdo', CUBA.official, { hoursAgo: 1 }), article('dw', 'Iran closes its airspace', { hoursAgo: 1 }),
  ]);
  const lanes = result.rows.map((r) => r.lane);
  assert.deepEqual(lanes.slice(0, 3).sort(), ['diplomacy', 'risk', 'risk'], 'separate crises come first');
  assert.equal(lanes[3], 'conflict', 'then the missing lane');
  assert.equal(titles(result)[4], CUBA.talks, 'after that, broader reporting');
});

test('a missing lane does not displace a separate crisis', () => {
  const separate = ['EU imposes new sanctions on Belarus', 'Venezuela recalls its ambassador from Peru', 'China sends warships near Taiwan', 'India and Pakistan hold border talks'];
  const result = daily([
    ...['bbc', 'dw', 'aljazeera'].map((source, i) => article(source, CUBA.risk, { hoursAgo: 1 + i / 10 })),
    ...CUBA.conflict.map((t) => article('bbc', t, { hoursAgo: 1 })), ...separate.map((t) => article('dw', t, { hoursAgo: 22 })),
  ]);
  assert.deepEqual(titles(result).sort(), [CUBA.risk, ...separate].sort());
});

test('different matters of one country are not given up for a missing lane', () => {
  const border = 'India and China hold border talks in Ladakh';
  const result = daily([
    ...['bbc', 'dw', 'aljazeera'].map((source, i) => article(source, 'India and Pakistan hold border talks at Wagah crossing', { hoursAgo: 1 + i / 10, place: { name: 'India', lat: 21, lng: 78 } })),
    article('bbc', border, { hoursAgo: 20, place: { name: 'India', lat: 21, lng: 78 } }),
    article('bbc', 'Pakistani airstrikes hit military depot in India', { hoursAgo: 1 }),
  ]);
  assert.deepEqual(result.rows.map((r) => r.lane), ['diplomacy', 'diplomacy', 'conflict']);
  assert.equal(result.rows[1].story.title, border, 'the separate matter goes first');
});

test('strikes and truce talks on one war count as one crisis', () => {
  const result = daily([
    article('bbc', 'Israeli airstrikes hit Gaza City'), article('dw', 'Gaza ceasefire talks resume in Doha'),
    ...['Sudan army launches new offensive in Darfur', 'EU imposes new sanctions on Belarus', 'India and Pakistan hold border talks', 'Venezuela recalls its ambassador from Peru'].map((t) => article('dw', t, { hoursAgo: 22 })),
  ]);
  assert.equal(titles(result).filter((t) => /Gaza/.test(t)).length, 1);
});

test('one country that acts in several crises does not merge them', () => {
  const result = daily([
    article('bbc', 'US imposes sanctions on Venezuela'), article('bbc', 'US airstrikes hit Yemen'), article('bbc', 'US and Iran hold nuclear talks'),
    ...['Russian airstrikes hit Kharkiv', 'Russian missile strike damages Odesa port', 'Russian drone strike sets Kyiv depot ablaze'].map((t) => article('dw', t)),
  ]);
  assert.equal(titles(result).filter((t) => t.startsWith('US ')).length, 3);
});

test('every lane with a story of its own is represented', () => {
  const strikes = ['Sudan', 'Yemen', 'Syria', 'Lebanon', 'Somalia', 'Pakistan'].map((c) => article('bbc', `Airstrikes hit military depot in ${c}, killing nine`, { hoursAgo: 1 }));
  const { rows } = daily([...strikes, article('dw', 'EU imposes new sanctions on Belarus', { hoursAgo: 20 }), article('dw', 'Kenya and Uganda hold border talks', { hoursAgo: 20 })]);
  assert.deepEqual([...new Set(rows.map((r) => r.lane))].sort(), ['conflict', 'diplomacy', 'risk']);
});

test('broader reporting can lead over a newer strike', () => {
  const talks = 'Kenya and Uganda hold border talks in Kisumu';
  const { rows } = daily([
    article('bbc', 'Airstrikes hit military depot in Yemen, killing nine', { hoursAgo: 1 }),
    ...['bbc', 'dw', 'aljazeera'].map((source, i) => article(source, talks, { hoursAgo: 4 + i })),
  ]);
  assert.equal(rows[0].story.title, talks);
  assert.equal(rows[0].evidence.publishers, 3);
});

test('importance and recency decide between equal sources', () => {
  assert.deepEqual(titles(daily([article('bbc', 'Airstrikes hit military depot in Yemen', { hoursAgo: 20 }), article('bbc', 'Airstrikes hit military depot in Sudan', { hoursAgo: 1 })]))[0], 'Airstrikes hit military depot in Sudan');
  const [mild, grave] = [article('bbc', 'Kenya and Uganda hold border talks', { severity: 'low' }), article('bbc', 'India and Pakistan hold border talks', { severity: 'high' })];
  assert.equal(daily([mild, grave]).rows[0].story.id, grave.id);
});

test('an official account counts as much as one publisher', () => {
  const { rows } = daily([
    article('bbc', 'Kenya and Uganda hold border talks', { hoursAgo: 3 }),
    article('un', 'India and Pakistan hold border talks', { hoursAgo: 2 }),
  ]);
  assert.equal(rows[0].story.source, 'un', 'the newer one leads');
});

test('the selection does not depend on the order of the input', () => {
  const articles = [...UKRAINE, 'EU imposes new sanctions on Belarus', 'India and Pakistan hold border talks'].map((t) => article('bbc', t));
  assert.deepEqual(titles(daily(articles)), titles(daily([...articles].reverse())));
});

test('official accounts and contested reports stay in the briefing', () => {
  const { rows, official } = daily([
    article('fcdo', 'UK imposes new sanctions on Belarus'),
    article('bbc', 'Iran denies attack on tanker in Strait of Hormuz'),
  ]);
  assert.equal(official, 1);
  assert.equal(rows.find((r) => r.story.source === 'fcdo').evidence.label, 'Official source only');
  const contested = rows.find((r) => r.story.source === 'bbc');
  assert.match(contested.evidence.warnings.join(' '), /Disputed wording/);
  assert.equal(contested.point, null, 'a denied attack is not explained as an attack');
});

/* ---------- Implications ---------- */

test('one implication matches the reason, with a signal to watch', () => {
  for (const [title, word, text] of [
    ['Israeli airstrikes kill nine in Beirut despite ceasefire', /airstrikes/, /^Force against/],
    ['EU imposes new sanctions on Belarus', /sanctions/, /^Sanctions limit/],
    ['Missile strikes hit Iran nuclear site near Strait of Hormuz', /strikes/i, /^Force against/],
    ['Israel and Lebanon agree ceasefire', /ceasefire/, /^A pause in fighting/],
    ['Heavy fighting reported near Khartoum in Sudan', /fighting/, /^Longer fighting/],
    ['UN Security Council to vote on Sudan', /Security Council/, /^The Security Council can/],
    ['Airstrikes hit Kyiv as Moscow threatens further attacks', /airstrikes/i, /^Force against/],
  ]) {
    const { point } = only(title);
    assert.ok(point, title);
    assert.deepEqual(Object.keys(point).sort(), ['from', 'text', 'watch', 'word']);
    assert.match(point.word, word);
    assert.match(point.text, text, title);
    assert.match(point.watch, /^Watch /);
    assert.equal(point.from, 'headline');
  }
});

test('threats, forecasts, denials and mismatched words give no implication', () => {
  for (const title of [
    'Russia may launch airstrikes on Kyiv within days',
    'EU to impose new sanctions on Belarus',
    'Ukraine warns of possible missile attack',
    'Expected airstrikes fail to materialise in Yemen',
    'Trump threatens sanctions on Spain if it refuses',
    'Israel accuses Iran of drone attack',
    'China sends troops to border with India',
    'India and China hold border talks as Gaza ceasefire holds',
    'Militants tighten blockade of Bamako, Mali',
    'US envoy urges restraint in Lebanon',
  ]) assert.equal(only(title).point, null, title);
});

test('a denial from another publisher in the group removes the implication, not the story', () => {
  const { rows } = daily([
    article('bbc', 'Russian airstrikes hit Okhmatdyt children hospital in Kyiv', { hoursAgo: 1 }),
    article('dw', 'Russia denies airstrikes hit Okhmatdyt children hospital in Kyiv', { hoursAgo: 2 }),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].evidence.items.length, 2);
  assert.equal(rows[0].point, null);
});

test('a summary gives an implication only when it is about the same country as the headline', () => {
  const near = only('Power cuts spread across Kyiv', { summary: 'Russian airstrikes hit the grid in Ukraine overnight.' });
  assert.match(near.reason, /^Summary/);
  assert.equal(near.point.from, 'summary');
  const far = only('Pope celebrates mass in Rome', { summary: 'Israeli airstrikes hit Beirut on the same day.' });
  assert.equal(far.point, null);
  assert.equal(only('Russia bombards Ukraine with artillery fire', { summary: 'Oil prices rose. A ceasefire was discussed.' }).point, null);
});

/* ---------- Demo ---------- */

test('demo stories appear only with the demo flag, as examples and without source claims', () => {
  assert.deepEqual(buildDaily(demoEvents, { now: Date.now() }).rows, []);
  const result = buildDaily([...demoEvents, article('bbc', 'Airstrikes hit Kyiv')], { demo: true });
  assert.deepEqual([result.total, result.publishers, result.official], [demoEvents.length, 0, 0]);
  assert.equal(result.rows.length, 5);
  for (const row of result.rows) {
    assert.ok(demoEvents.includes(row.story), 'the original object');
    assert.equal(row.lane, 'demo');
    assert.equal(row.evidence, null);
    assert.match(row.reason, /illustrative/i);
    assert.equal(row.at, row.story.publishedAt);
    assert.equal(row.place, row.story.place.name);
  }
  assert.equal(new Set(result.rows.map((r) => r.story.topic)).size, 5, 'one per subject');
  assert.match(result.rows.find((r) => r.story.id === 'hormuz').point.word, /Strait of Hormuz/);
});
