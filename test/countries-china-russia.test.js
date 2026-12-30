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
const named = (slug) => lib.entriesNaming(slug, { directory, deepProfiles, pairs });

let vite;
let views;
test.before(async () => {
  // Vite resolves the plain JSON imports that Node refuses.
  vite = await createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
  views = await vite.ssrLoadModule('/src/countries/views.js');
});
test.after(() => vite?.close());
const countryPage = (slug) => String(views.countryView(place(slug), { profile: profiles[slug], deep: deepProfiles[slug], shared: pairFor(slug), directory }));
const pairPage = (a, b) => String(views.pairView(pairs[[a, b].sort().join('/')], place(a), place(b)));

/* ---------- Profiles ---------- */

for (const slug of ['china', 'russia']) {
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
    assert.ok(entries(slug).some((e) => e.link === '#/china/russia'), 'no way into the shared history');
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

test('a year is read from any style of date, with years BC counted below zero', () => {
  assert.equal(lib.yearOf('221 BC'), -221);
  assert.equal(lib.yearOf('24 February 2022'), 2022);
  assert.equal(lib.yearOf('November 2004 – January 2005'), 2004);
  assert.equal(lib.yearOf('From 1991'), 1991);
  assert.equal(lib.yearOf('988'), 988);
  assert.ok(Number.isNaN(lib.yearOf('Today')));
  assert.ok(Number.isNaN(lib.yearOf(undefined)));
});

/* ---------- Shared history ---------- */

test('China and Russia share a dated, ordered and explained history', () => {
  const pair = pairs['china/russia'];
  assert.ok(pair, 'china/russia is not registered');
  assert.deepEqual(pair.slugs, ['china', 'russia']);
  assert.deepEqual(pairFor('china'), [pair]);
  assert.deepEqual(pairFor('russia'), [pair]);
  assert.ok(pair.timeline.length >= 18);
  assert.equal(new Set(pair.timeline.map((e) => e.id)).size, pair.timeline.length);
  assert.deepEqual(pair.timeline.map((e) => e.sort), pair.timeline.map((e) => e.sort).toSorted((a, b) => a - b));
  for (const e of pair.timeline) {
    assert.deepEqual(checkEvidence(e), [], e.id);
    assert.ok(e.date && e.title && e.text && e.context && e.why && (e.evidence || e.reportedBy), e.id);
    assert.ok(e.topics.length && e.topics.every((t) => TOPICS.includes(t)), e.id);
    assert.equal(Math.floor(e.sort), lib.yearOf(e.date), e.id);
  }
  for (const topic of TOPICS.filter((t) => t !== 'Science')) assert.ok(pair.timeline.some((e) => e.topics.includes(topic)), topic);
});

test('every shared history keeps money agreed apart from money moved', () => {
  for (const pair of Object.values(pairs)) {
    assert.ok(pair.ledger.length >= 4, pair.key);
    for (const row of pair.ledger) {
      assert.ok(row.what && row.years && row.promised && row.moved && row.open, `${pair.key}: ${row.what}`);
      assert.ok(pair.timeline.some((e) => e.id === row.entry), `${pair.key}: ${row.entry}`);
    }
  }
});

test('each shared history is introduced in its own words', () => {
  const all = Object.values(pairs);
  for (const field of ['teaser', 'moneyNote', 'summary', 'coverage']) {
    assert.ok(all.every((p) => p[field]), `${field} is missing`);
    assert.equal(new Set(all.map((p) => p[field])).size, all.length, `${field} is repeated`);
  }
  const text = (value) => String(value).replaceAll('&#39;', '\'');
  for (const pair of all) {
    const [a, b] = pair.slugs;
    for (const page of [countryPage(a), countryPage(b)]) assert.ok(text(page).includes(pair.teaser), `${pair.key} teaser`);
    assert.ok(text(views.directoryList(directory, {})).includes(pair.teaser), `${pair.key} in the directory`);
    assert.ok(text(pairPage(a, b)).includes(pair.moneyNote), `${pair.key} money note`);
  }
  for (const page of [countryPage('china'), countryPage('russia'), pairPage('russia', 'china')]) {
    assert.doesNotMatch(page, /vaccine/i);
    assert.doesNotMatch(page, /undefined|\bnull\b|NaN|\[object/);
  }
});

test('a search for both names or for a turning point finds the shared history', () => {
  const find = (query) => lib.searchTopics(query, { directory, profiles: null, deepProfiles, pairs }).map((h) => h.href);
  assert.equal(find('russia china')[0], '#/china/russia');
  for (const query of ['zhenbao', 'power of siberia', 'aigun']) assert.ok(find(query).some((href) => href.startsWith('#/china/russia/')), query);
});

/* ---------- Dated history for the other countries ---------- */

test('a country without its own research shows the dated entries that name it', () => {
  const found = named('united-kingdom');
  assert.ok(found.length >= 2);
  for (const { entry, title, date, href, from } of found) {
    assert.ok(entry.sources.length && title && date && from, title);
    assert.match(href, /^#\/[a-z-]+\/[a-z-]+(\/[a-z0-9-]+)?$/);
    assert.ok(lib.mentionedCountries(`${entry.title}. ${entry.text}`, directory).some((c) => c.slug === 'united-kingdom'), title);
  }
  const years = found.map((f) => lib.yearOf(f.date));
  assert.deepEqual(years, years.toSorted((a, b) => a - b));
});

test('named entries point at a page that holds them, and never at the country’s own page', () => {
  for (const { slug } of directory) {
    for (const { entry, href } of named(slug)) {
      const route = lib.parseRoute(href);
      if (route.view === 'pair') assert.ok(pairs[route.key].timeline.some((e) => e === entry && e.id === route.entry), href);
      else if (route.section === 'history') assert.ok(deepProfiles[route.slug].timeline.includes(entry), href);
      else assert.ok(items(route.slug, route.section).includes(entry), href);
      assert.notEqual(route.slug, slug);
      assert.notEqual(route.other, slug);
    }
  }
});

test('the page of such a country links and labels the entries, and explains the selection', () => {
  const page = countryPage('united-kingdom');
  assert.match(page, /id="dated"/);
  assert.ok(page.includes('href="#/united-kingdom/dated"'), 'missing from the page contents');
  for (const { href } of named('united-kingdom')) assert.ok(page.includes(`href="${href}"`), href);
  assert.match(page, /not a full history of United Kingdom/);
  assert.ok(page.includes('id="labels"'), 'labels are used but not explained');
  // Researched pages have their own timeline, and an unnamed country gets no empty section.
  assert.doesNotMatch(countryPage('china'), /id="dated"/);
  const unnamed = directory.find((c) => !deepProfiles[c.slug] && !named(c.slug).length);
  assert.doesNotMatch(countryPage(unnamed.slug), /id="dated"|id="labels"/);
});

test('either style of apostrophe finds the same country', () => {
  const found = (text) => lib.mentionedCountries(text, directory).map((c) => c.slug);
  assert.deepEqual(found('The People’s Republic of China was declared in 1949.'), ['china']);
  assert.deepEqual(found('The People\'s Republic of China was declared in 1949.'), ['china']);
  assert.deepEqual(found('Côte d’Ivoire and Cote d\'Ivoire'), ['cote-divoire']);
});
