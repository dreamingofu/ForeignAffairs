import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { roster } from '../src/countries/roster.js';
import { EVIDENCE, checkEvidence } from '../src/countries/evidence.js';
import { deepProfiles, pairs, pairFor } from '../src/countries/deep/index.js';
import { historyUrl, matchCountries, mentionedCountries, parseHistory, parseRoute, searchTopics, snippet } from '../src/countries/lib.js';

const bake = JSON.parse(readFileSync(new URL('../public/data/country-profiles.json', import.meta.url)));
const { profiles } = bake;
const names = (query) => matchCountries(directory, query).map((c) => c.name);
const shared = pairs['cuba/iran'];
const everyEntry = [
  ...Object.values(pairs).flatMap((p) => p.timeline),
  ...Object.values(deepProfiles).flatMap((p) => [...p.timeline, ...p.sections.flatMap((s) => s.items)]),
];

/* ---------- Coverage ---------- */

test('the directory covers all 193 UN member states and both observer states', () => {
  assert.equal(directory.filter((c) => c.un === 'member').length, 193);
  assert.deepEqual(directory.filter((c) => c.un === 'observer').map((c) => c.slug).sort(), ['holy-see', 'palestine']);
  assert.equal(new Set(directory.map((c) => c.slug)).size, roster.length);
});

test('every place has a real history, facts and a dated source', () => {
  assert.match(bake.source.retired, /^2026-02-04$/);
  for (const { slug, un } of directory) {
    const p = profiles[slug];
    assert.ok(p, slug);
    assert.ok(p.background.join(' ').length > 350, `${slug} background is too short`);
    assert.ok(p.sources.length && p.sources.every((s) => s.startsWith('https://')), slug);
    assert.ok(p.location && (p.government || un !== 'member'), slug);
    assert.doesNotMatch(JSON.stringify(p), /<\/?[a-z]+>|&[a-z]+;/, `${slug} still contains markup`);
  }
});

test('an entry built from two archived pages never passes one part off as the whole', () => {
  const p = profiles.palestine;
  const whole = new Set(['official', 'history']);
  const parts = /^(West Bank|Gaza Strip): /;
  for (const [key, value] of Object.entries(p)) {
    if (whole.has(key) || ['parts', 'background', 'sources'].includes(key)) continue;
    assert.ok(Array.isArray(value) && value.every((text) => parts.test(text)), key);
  }
  for (const key of ['religions', 'languages', 'population']) assert.equal(p[key].length, 2, key);
  assert.deepEqual(p.parts.map((part) => part.name), ['West Bank', 'Gaza Strip']);
  assert.equal(p.sources.length, 2);
});

test('every place can be drawn on the locator map, inside its own region', () => {
  const boxes = { Africa: [-36, 38, -26, 60], Europe: [34, 72, -25, 60], 'South America': [-56, 13, -82, -34], 'North America': [15, 72, -141, -52], 'Central America and Caribbean': [7, 28, -93, -58], 'Middle East': [12, 43, 25, 64], 'South Asia': [-1, 39, 60, 98], 'East and Southeast Asia': [-11, 54, 91, 146] };
  for (const { slug, region, at } of directory) {
    assert.equal(at.length, slug === 'palestine' ? 2 : 1, slug);
    const [s, n, w, e] = boxes[region] ?? [-60, 75, -180, 180];
    for (const [lat, lng] of at) assert.ok(lat >= s && lat <= n && lng >= w && lng <= e, `${slug} ${lat} ${lng}`);
  }
});

/* ---------- Finding things ---------- */

test('countries are found by name, former name, abbreviation and without accents', () => {
  assert.equal(names('iran')[0], 'Iran');
  assert.equal(names('Persia')[0], 'Iran');
  assert.equal(names('burma')[0], 'Myanmar');
  assert.equal(names('turkiye')[0], 'Türkiye');
  assert.equal(names('ivory coast')[0], 'Côte d’Ivoire');
  assert.equal(names('US')[0], 'United States');
  assert.equal(names('niger')[0], 'Niger');
  assert.deepEqual(names('zzz'), []);
});

test('every country is the first result for its own name, with or without the article', () => {
  for (const c of directory) {
    assert.equal(matchCountries(directory, c.name)[0]?.slug, c.slug, c.name);
    assert.equal(matchCountries(directory, `the ${c.name.replace(/^The /, '')} `)[0]?.slug, c.slug, `the ${c.name}`);
  }
  for (const empty of ['', '  ', 'the', 'The ']) assert.deepEqual(names(empty).filter((n) => !/\bthe/i.test(n)), [], `“${empty}”`);
});

test('snippets quote entries word for word', () => {
  const hits = searchTopics('iran', { directory, profiles: null, deepProfiles, pairs });
  const originals = [...Object.values(pairs).map((p) => p.summary), ...everyEntry.map((e) => [`${e.title}.`, e.text, e.claimant, e.response, e.money, e.context, e.why].filter(Boolean).join(' '))];
  assert.ok(hits.length > 20);
  for (const h of hits) assert.ok(originals.some((o) => o.includes(h.snippet.replace(/^…|…$/g, ''))), h.snippet);
});

test('topic search reaches country text and dated events', () => {
  const hits = searchTopics('vaccine', { directory, profiles, deepProfiles, pairs });
  assert.ok(hits.some((h) => h.href.startsWith('#/cuba/iran/')));
  const nickel = searchTopics('nickel', { directory, profiles, deepProfiles, pairs });
  assert.ok(nickel.some((h) => h.country === 'Cuba'));
  assert.ok(nickel.every((h) => h.snippet.toLowerCase().includes('nickel')));
  assert.deepEqual(searchTopics(' ', { directory, profiles, deepProfiles, pairs }), []);
});

test('searching for two countries finds the history they share', () => {
  const [first] = searchTopics('iran cuba', { directory, profiles: null, deepProfiles, pairs });
  assert.equal(first.href, '#/cuba/iran');
});

test('topic search matches whole words from their start', () => {
  const only = { x: { background: ['The soil is poor.'], sources: [] }, y: { background: ['It exports oils.'], sources: [] } };
  const places = [{ slug: 'x', name: 'X', aliases: [] }, { slug: 'y', name: 'Y', aliases: [] }];
  assert.deepEqual(searchTopics('oil', { directory: places, profiles: only, deepProfiles: {}, pairs: {} }).map((h) => h.country), ['Y']);
});

test('topic search needs every word and still works without the archived profiles', () => {
  const hits = searchTopics('credit iran', { directory, profiles: null, deepProfiles, pairs });
  assert.ok(hits.length > 0);
  assert.deepEqual(searchTopics('credit zzzz', { directory, profiles, deepProfiles, pairs }), []);
});

test('snippets centre on the match', () => {
  const text = `${'a '.repeat(200)}needle ${'b '.repeat(200)}`;
  const cut = snippet(text, 'needle');
  assert.ok(cut.includes('needle') && cut.length < 220 && cut.startsWith('…') && cut.endsWith('…'));
});

test('linked countries respect longer names and ignore the page itself', () => {
  const found = (text, self = 'cuba') => mentionedCountries(text, directory, self).map((c) => c.name);
  assert.deepEqual(found('Equatorial Guinea and Nigeria traded with the US and Cuba.'), ['Equatorial Guinea', 'Nigeria', 'United States']);
  assert.deepEqual(found('He told us about America, but the South American coast.'), []);
  assert.deepEqual(found('The Democratic Republic of the Congo'), ['Democratic Republic of the Congo']);
  assert.deepEqual(found('Papua New Guinea'), ['Papua New Guinea']);
  assert.deepEqual(found('Northern Ireland, New Mexico, the Gulf of Guinea and the South China Sea'), []);
});

test('routes reach a country, a section, and the shared history from either side', () => {
  assert.deepEqual(parseRoute(''), { view: 'directory' });
  assert.deepEqual(parseRoute('#/cuba'), { view: 'country', slug: 'cuba', section: '' });
  assert.deepEqual(parseRoute('#/cuba/money'), { view: 'country', slug: 'cuba', section: 'money' });
  assert.deepEqual(parseRoute('#/cuba/iran'), { view: 'pair', slug: 'cuba', other: 'iran', key: 'cuba/iran', entry: '' });
  assert.deepEqual(parseRoute('#/iran/cuba/credit-line'), { view: 'pair', slug: 'iran', other: 'cuba', key: 'cuba/iran', entry: 'credit-line' });
  assert.deepEqual(parseRoute('#/find/oil%20%26%20gas'), { view: 'find', query: 'oil & gas' });
  assert.deepEqual(parseRoute('#/find/%E0%A4%A'), { view: 'find', query: '%E0%A4%A' });
  assert.equal(pairFor('iran')[0].key, 'cuba/iran');
  assert.equal(pairFor('cuba')[0].key, 'cuba/iran');
  assert.deepEqual(pairFor('kenya'), []);
});

/* ---------- Evidence ---------- */

test('five evidence labels are defined', () => {
  assert.deepEqual(Object.keys(EVIDENCE), ['documented', 'corroborated', 'alleged', 'disputed', 'disproven']);
  assert.ok(Object.values(EVIDENCE).every((e) => e.meaning.length > 40));
});

const report = (publisher, kind = 'News report') => ({ title: 't', publisher, url: 'https://example.org', kind });

test('labels must be earned and must say what they cover', () => {
  const covers = 'That the vote took place.';
  assert.deepEqual(checkEvidence({ evidence: 'documented', covers, sources: [report('A', 'Official record')] }), []);
  assert.equal(checkEvidence({ evidence: 'documented', sources: [report('A', 'Official record')] }).length, 1);
  assert.equal(checkEvidence({ evidence: 'documented', covers, sources: [report('A')] }).length, 1);
  assert.equal(checkEvidence({ evidence: 'alleged', covers, sources: [report('A')] }).length, 2);
  assert.deepEqual(checkEvidence({ evidence: 'alleged', covers, claimant: 'X', response: 'Y', sources: [report('A')] }), []);
  assert.equal(checkEvidence({ sources: [] }).length, 1);
});

test('two outlets repeating one source do not corroborate anything', () => {
  const [a, b] = [report('Paper A'), report('Paper B')];
  const entry = (origins, sources = [a, b]) => checkEvidence({ evidence: 'corroborated', covers: 'The sale.', origins, sources });
  assert.ok(entry(undefined).length, 'two publishers alone are not enough');
  assert.ok(entry([['The manufacturer', a], ['the manufacturer ', b]]).length, 'one origin behind two outlets');
  assert.ok(entry([['The manufacturer', a], ['Customs data', a]]).length, 'two origins resting on one page');
  assert.ok(entry([['The manufacturer', a], ['Customs data', report('Paper C')]]).length, 'an origin that is not cited');
  const wire = [report('AP via Paper A'), report('AP via Paper B')];
  assert.ok(entry([['Reporter one', wire[0]], ['Reporter two', wire[1]]], wire).length, 'the same agency twice');
  assert.deepEqual(entry([['The manufacturer', a], ['Customs data', b]]), []);
});

test('money claims that rest on one side carry attribution instead of a label', () => {
  for (const id of ['credit-line', 'credit-ceiling', 'wagons', 'debt']) {
    const e = shared.timeline.find((t) => t.id === id);
    assert.equal(e.evidence, undefined, id);
    assert.ok(e.reportedBy.length > 20, id);
  }
});

test('every curated entry has visible sources and either a justified label or none', () => {
  assert.ok(everyEntry.length > 60);
  for (const e of everyEntry) assert.deepEqual(checkEvidence(e), [], e.id ?? e.title);
});

test('the shared timeline is dated, ordered, explained and labelled or attributed', () => {
  const { timeline } = shared;
  assert.ok(timeline.length >= 18);
  assert.equal(new Set(timeline.map((e) => e.id)).size, timeline.length);
  assert.deepEqual(timeline.map((e) => e.sort), timeline.map((e) => e.sort).toSorted());
  for (const e of timeline) {
    assert.ok(e.date && (e.evidence || e.reportedBy) && e.text && e.why && e.topics.length, e.id);
  }
});

test('money agreed is never presented as money paid', () => {
  assert.ok(shared.ledger.length >= 4);
  for (const row of shared.ledger) {
    assert.ok(row.promised && row.moved, row.what);
    assert.ok(shared.timeline.some((e) => e.id === row.entry), row.entry);
  }
  const line = shared.ledger.find((r) => r.entry === 'credit-line');
  assert.match(line.promised, /200 million/);
  assert.match(line.moved, /80 million/);
});

test('both deep profiles cover every requested subject', () => {
  for (const slug of ['cuba', 'iran']) {
    const p = deepProfiles[slug];
    assert.deepEqual(p.sections.map((s) => s.id), ['identity', 'relations', 'money', 'military', 'controversies', 'agreements']);
    assert.ok(p.timeline.length >= 12 && p.reviewed && p.coverage);
    for (const s of p.sections) assert.ok(s.items.length >= 2, `${slug} ${s.id}`);
  }
});

test('the curated record makes no uranium or weapons-programme claim about Cuba and Iran', () => {
  assert.doesNotMatch(JSON.stringify(shared), /uranium/i);
});

/* ---------- Live Wikipedia history ---------- */

test('history requests go to one fixed host and escape the title', () => {
  const url = new URL(historyUrl('History of Côte d\'Ivoire & x'));
  assert.equal(url.origin, 'https://en.wikipedia.org');
  assert.equal(url.searchParams.get('titles'), 'History of Côte d\'Ivoire & x');
  assert.equal(url.searchParams.get('origin'), '*');
});

test('a history reply becomes paragraphs, and an empty or missing page is an error', () => {
  const reply = (page) => ({ query: { pages: { 1: page } } });
  assert.deepEqual(parseHistory(reply({ title: 'T', extract: 'One.\n\nTwo.\n' })), { title: 'T', paragraphs: ['One.', 'Two.'] });
  assert.throws(() => parseHistory(reply({ title: 'T', missing: '' })));
  assert.throws(() => parseHistory({ error: {} }));
});
