import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { checkEvidence } from '../src/countries/evidence.js';
import { deepProfiles, pairs, pairFor } from '../src/countries/deep/index.js';
import { searchTopics } from '../src/countries/lib.js';

const { profiles } = JSON.parse(readFileSync(new URL('../public/data/country-profiles.json', import.meta.url)));
const SECTIONS = ['identity', 'relations', 'money', 'military', 'controversies', 'agreements'];
const added = ['united-states', 'ukraine'];
const items = (slug, id) => deepProfiles[slug].sections.find((s) => s.id === id).items;
const entries = (slug) => [...deepProfiles[slug].timeline, ...deepProfiles[slug].sections.flatMap((s) => s.items)];
const wording = (e) => `${e.title} ${e.text}`;

test('the earlier researched profiles and their shared history are still registered', () => {
  for (const slug of ['cuba', 'iran', 'ukraine', 'united-states']) assert.equal(deepProfiles[slug]?.slug, slug);
  assert.equal(pairs['cuba/iran']?.key, 'cuba/iran');
  for (const slug of added) assert.deepEqual(pairFor(slug), []);
});

for (const slug of added) {
  test(`${slug} is a complete researched profile`, () => {
    const profile = deepProfiles[slug];
    assert.equal(profile.slug, slug);
    assert.ok(directory.some((c) => c.slug === slug));
    assert.match(profile.reviewed, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(profile.summary && profile.coverage);
    assert.deepEqual(profile.sections.map((s) => s.id), SECTIONS);
    for (const s of profile.sections) assert.ok(s.title && s.items.length >= 3, `${slug} ${s.id} is thin`);
    assert.ok(profile.timeline.length >= 15);
    for (const e of profile.timeline) assert.ok(e.date && e.title && e.text && e.why, `${slug}: ${e.title}`);
  });

  test(`${slug} entries are sourced and earn their labels`, () => {
    for (const e of entries(slug)) {
      assert.deepEqual(checkEvidence(e), [], `${slug}: ${e.title}`);
      assert.equal(new Set(e.sources).size, e.sources.length, `${slug}: ${e.title} repeats a source`);
    }
    // A contested point needs a label or a named reporter, never a bare statement.
    for (const e of items(slug, 'controversies')) assert.ok(e.evidence || e.reportedBy, `${slug}: ${e.title} has no stated basis`);
  });

  test(`${slug} timeline runs forward in time`, () => {
    // The first year named in each date; every date states one.
    const years = deepProfiles[slug].timeline.map((e) => Number(e.date.match(/\d{3,4}/)?.[0]));
    assert.ok(years.every(Boolean));
    assert.deepEqual(years, [...years].sort((a, b) => a - b));
  });

  test(`${slug} money and aid entries say what kind of sum they give`, () => {
    for (const e of items(slug, 'money').filter((i) => /[$€]\s?\d/.test(i.text))) {
      assert.match(e.text, /committed|appropriated|approved|authori[sz]ed|owed|held|estimate|cost|spent|disbursed|provided or guaranteed/i, `${slug}: ${e.title}`);
    }
  });
}

test('readers can find major turning points by searching for them', () => {
  const find = (query) => searchTopics(query, { directory, profiles, deepProfiles, pairs }).map((h) => h.href);
  const expected = {
    'budapest memorandum': '#/ukraine', holodomor: '#/ukraine', chernobyl: '#/ukraine',
    'marshall plan': '#/united-states', 'bretton woods': '#/united-states', 'trail of tears': '#/united-states',
  };
  for (const [query, start] of Object.entries(expected)) {
    assert.ok(find(query).some((href) => href.startsWith(start)), `${query}: ${find(query)}`);
  }
});

test('claims by one side in the war carry that side’s name', () => {
  const invasion = deepProfiles.ukraine.timeline.find((e) => e.date === '24 February 2022');
  assert.match(wording(invasion), /Russia/);
  const crimea = items('ukraine', 'controversies').find((e) => /Crimea/.test(e.title));
  assert.equal(crimea.evidence, 'disputed');
  assert.ok(crimea.claimant && crimea.response);
});
