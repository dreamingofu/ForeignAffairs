import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { checkEvidence } from '../src/countries/evidence.js';
import { deepProfiles, pairs, pairFor } from '../src/countries/deep/index.js';
import * as lib from '../src/countries/lib.js';

const { profiles } = JSON.parse(readFileSync(new URL('../public/data/country-profiles.json', import.meta.url)));
const SECTIONS = ['identity', 'relations', 'money', 'military', 'controversies', 'agreements'];
const TOPICS = ['Politics', 'Security', 'Science', 'Money'];
const place = (slug) => directory.find((c) => c.slug === slug);
const items = (slug, id) => deepProfiles[slug].sections.find((s) => s.id === id).items;
const entries = (slug) => [...deepProfiles[slug].timeline, ...deepProfiles[slug].sections.flatMap((s) => s.items)];

let vite;
let views;
test.before(async () => {
  vite = await createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
  views = await vite.ssrLoadModule('/src/countries/views.js');
});
test.after(() => vite?.close());
const countryPage = (slug) => String(views.countryView(place(slug), { profile: profiles[slug], deep: deepProfiles[slug], shared: pairFor(slug), directory }));
const pairPage = (a, b) => String(views.pairView(pairs[[a, b].sort().join('/')], place(a), place(b)));

for (const slug of ['india', 'pakistan']) {
  test(`${slug} is a complete researched profile`, () => {
    const profile = deepProfiles[slug];
    assert.ok(profile, `${slug} is not registered`);
    assert.equal(profile.slug, slug);
    assert.match(profile.reviewed, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(profile.summary && profile.coverage);
    assert.deepEqual(profile.sections.map((s) => s.id), SECTIONS);
    for (const s of profile.sections) assert.ok(s.title && s.items.length >= 3, `${slug} ${s.id} is thin`);
    assert.ok(profile.timeline.length >= 15);
    for (const e of profile.timeline) assert.ok(e.date && e.title && e.text && e.why, `${slug}: ${e.title}`);
    assert.ok(entries(slug).some((e) => e.link === '#/india/pakistan'), 'no way into the shared history');
  });

  test(`${slug} entries are sourced and earn their labels`, () => {
    for (const e of entries(slug)) {
      assert.deepEqual(checkEvidence(e), [], `${slug}: ${e.title}`);
      assert.equal(new Set(e.sources).size, e.sources.length, `${slug}: ${e.title} repeats a source`);
    }
    for (const e of items(slug, 'controversies')) assert.ok(e.evidence || e.reportedBy, `${slug}: ${e.title} has no stated basis`);
  });

  test(`${slug} timeline runs forward in time`, () => {
    const years = deepProfiles[slug].timeline.map((e) => lib.yearOf(e.date));
    assert.ok(years.every(Number.isFinite));
    assert.deepEqual(years, years.toSorted((a, b) => a - b));
  });

  test(`${slug} money entries say what kind of sum they give`, () => {
    for (const e of items(slug, 'money').filter((i) => /[$€]\s?\d/.test(i.text))) {
      assert.match(e.text, /committed|approved|authori[sz]ed|owed|held|estimate|cost|spent|disbursed|agreed|valued/i, `${slug}: ${e.title}`);
    }
  });
}

test('India and Pakistan share a dated, ordered and explained history covering all four topics', () => {
  const pair = pairs['india/pakistan'];
  assert.ok(pair, 'india/pakistan is not registered');
  assert.deepEqual(pair.slugs, ['india', 'pakistan']);
  assert.deepEqual(pairFor('india'), [pair]);
  assert.deepEqual(pairFor('pakistan'), [pair]);
  assert.ok(pair.timeline.length >= 18);
  assert.equal(new Set(pair.timeline.map((e) => e.id)).size, pair.timeline.length);
  assert.deepEqual(pair.timeline.map((e) => e.sort), pair.timeline.map((e) => e.sort).toSorted((a, b) => a - b));
  for (const e of pair.timeline) {
    assert.deepEqual(checkEvidence(e), [], e.id);
    assert.ok(e.date && e.title && e.text && e.context && e.why && (e.evidence || e.reportedBy), e.id);
    assert.ok(e.topics.length && e.topics.every((t) => TOPICS.includes(t)), e.id);
    assert.equal(Math.floor(e.sort), lib.yearOf(e.date), e.id);
  }
  for (const topic of TOPICS) assert.ok(pair.timeline.some((e) => e.topics.includes(topic)), topic);
});

test('the Indus Waters Treaty distinguishes its 1960 signing from later dispute and status', () => {
  const pair = pairs['india/pakistan'];
  const iwt = pair.timeline.find((e) => e.id === 'indus-waters');
  assert.ok(iwt, 'missing indus-waters entry');
  assert.match(iwt.date, /1960/);
  assert.match(iwt.text, /World Bank/);
  assert.match(iwt.money, /62,060,000/);
  assert.match(iwt.money, /ten equal annual instalments/i);
  assert.match(iwt.money, /obligation, not verified receipts/i);
  const status = pair.timeline.find((e) => e.id === 'indus-abeyance');
  assert.ok(status, 'missing indus-abeyance entry');
  assert.equal(status.date, 'April 2025');
  assert.match(status.text, /abeyance|suspend/i);
  assert.match(`${status.claimant} ${status.response}`, /Pakistan/i);
  assert.match(`${status.claimant} ${status.response}`, /India/i);
  const award = pair.timeline.find((e) => e.id === 'indus-award-2026');
  assert.ok(award, 'missing indus-award-2026 entry');
  assert.equal(award.date, '31 August 2026');
  assert.ok(award.sort > status.sort);
  assert.ok(award.sources.some((s) => s.url === 'https://pca-cpa.org/en/cases/284/'));
  assert.ok(award.sources.some((s) => s.url === 'https://docs.pca-cpa.org/2026/08/3c1dbc21-2023-01-20260831-pca-press-release.pdf'));
  assert.doesNotMatch(JSON.stringify(award), /PCA Case 284/);
  assert.match(`${award.claimant} ${award.response}`, /Pakistan/i);
  assert.match(`${award.claimant} ${award.response}`, /India/i);
});

test('India and Pakistan keep financial and trade figures separate without invented funding', () => {
  const pair = pairs['india/pakistan'];
  assert.ok(pair.ledger.length >= 4);
  for (const row of pair.ledger) {
    assert.ok(row.what && row.years && row.promised && row.moved && row.open, row.what);
    assert.ok(pair.timeline.some((e) => e.id === row.entry), row.entry);
  }
  const treatyRow = pair.ledger.find((row) => row.entry === 'indus-waters');
  assert.ok(treatyRow, 'missing Article V treaty ledger row');
  assert.equal(treatyRow.years, '1960');
  assert.match(treatyRow.promised, /£62,060,000/);
  assert.match(treatyRow.moved, /obligation, not receipts/i);
  assert.ok(!pair.ledger.some((row) => /flood/i.test(row.what)), 'unrelated flood row should not sit in bilateral ledger');
  const pkFlood = items('pakistan', 'money').find((i) => /flood/i.test(i.title));
  assert.ok(pkFlood, '2022 floods should stay on Pakistan profile');
  assert.match(pkFlood.sources[0].url, /new-assessme$/);
});

test('India and Pakistan pages render cleanly with unique copy and searchable cross-links', () => {
  const pair = pairs['india/pakistan'];
  const all = Object.values(pairs);
  for (const field of ['teaser', 'moneyNote', 'summary', 'coverage']) {
    assert.ok(all.every((p) => p[field]), `${field} is missing`);
    assert.equal(new Set(all.map((p) => p[field])).size, all.length, `${field} is repeated`);
  }
  const text = (value) => String(value).replaceAll('&#39;', '\'');
  for (const page of [countryPage('india'), countryPage('pakistan')]) {
    assert.ok(text(page).includes(pair.teaser));
    assert.doesNotMatch(page, /undefined|\bnull\b|NaN|\[object/);
    assert.doesNotMatch(page, /blocked automated|automated reading|PCA Case 284|HTTP 403/i);
  }
  assert.ok(text(views.directoryList(directory, {})).includes(pair.teaser));
  assert.ok(text(pairPage('pakistan', 'india')).includes(pair.moneyNote));
  assert.doesNotMatch(pairPage('india', 'pakistan'), /undefined|\bnull\b|NaN|\[object/);
  assert.doesNotMatch(pairPage('india', 'pakistan'), /blocked automated|automated reading|PCA Case 284|HTTP 403/i);

  const find = (query) => lib.searchTopics(query, { directory, profiles: null, deepProfiles, pairs }).map((h) => h.href);
  for (const query of ['india pakistan', 'pakistan india']) {
    const pairHits = find(query);
    assert.equal(pairHits[0], '#/india/pakistan', query);
    assert.ok(pairHits.includes('#/china/russia/sco'), `${query} should preserve other pair mentions`);
    assert.ok(pairHits.some((href) => href.startsWith('#/india/pakistan/')), `${query} should include entry hits`);
  }
  for (const query of ['indus waters', 'shimla', 'lahore declaration', 'kartarpur']) {
    assert.ok(find(query).some((href) => href.startsWith('#/india/pakistan/')), query);
  }
  for (const query of ['chandrayaan', 'tashkent']) {
    assert.ok(find(query).length > 0, query);
  }
});
