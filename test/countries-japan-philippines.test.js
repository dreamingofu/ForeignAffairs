import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { checkEvidence } from '../src/countries/evidence.js';
import { deepProfiles, pairs, pairFor } from '../src/countries/deep/index.js';
import * as lib from '../src/countries/lib.js';
import { linksFor, visibleLinks } from '../src/relationships/lib.js';

const { profiles } = JSON.parse(readFileSync(new URL('../public/data/country-profiles.json', import.meta.url)));
const KEY = 'japan/philippines';
const SECTIONS = ['identity', 'relations', 'money', 'military', 'controversies', 'agreements'];
const TOPICS = ['Politics', 'Security', 'Science', 'Money'];
const place = (slug) => directory.find((c) => c.slug === slug);
const items = (slug, id) => deepProfiles[slug].sections.find((s) => s.id === id).items;
const entries = (slug) => [...deepProfiles[slug].timeline, ...deepProfiles[slug].sections.flatMap((s) => s.items)];
const entry = (id) => {
  const found = pairs[KEY]?.timeline.find((e) => e.id === id);
  assert.ok(found, `missing ${id}`);
  return found;
};
const said = (e) => [e.title, e.covers, e.claimant, e.response, e.text, e.context, e.why, e.money].filter(Boolean).join(' ');
const cites = (e, url) => assert.ok(e.sources.some((s) => s.url === url), `${e.id} does not cite ${url}`);

let vite;
let views;
test.before(async () => {
  vite = await createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
  views = await vite.ssrLoadModule('/src/countries/views.js');
});
test.after(() => vite?.close());
const countryPage = (slug) => String(views.countryView(place(slug), { profile: profiles[slug], deep: deepProfiles[slug], shared: pairFor(slug), directory }));
const pairPage = (a, b) => String(views.pairView(pairs[[a, b].sort().join('/')], place(a), place(b)));

for (const slug of ['japan', 'philippines']) {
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
    assert.ok(entries(slug).some((e) => e.link === `#/${KEY}`), 'no way into the shared history');
    const ids = new Set(pairs[KEY].timeline.map((e) => `#/${KEY}/${e.id}`));
    for (const e of entries(slug)) if (e.link?.startsWith(`#/${KEY}/`)) assert.ok(ids.has(e.link), `${slug}: ${e.link} leads nowhere`);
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
    for (const e of items(slug, 'money').filter((i) => /[$€¥]\s?\d/.test(i.text))) {
      assert.match(e.text, /committed|approved|authori[sz]ed|owed|held|estimate|cost|spent|disbursed|agreed|valued/i, `${slug}: ${e.title}`);
    }
  });
}

test('Japan and the Philippines share a dated, ordered and explained history covering all four topics', () => {
  const pair = pairs[KEY];
  assert.ok(pair, `${KEY} is not registered`);
  assert.deepEqual(pair.slugs, ['japan', 'philippines']);
  assert.deepEqual(pairFor('japan'), [pair]);
  assert.deepEqual(pairFor('philippines'), [pair]);
  assert.ok(pair.timeline.length >= 18);
  assert.equal(new Set(pair.timeline.map((e) => e.id)).size, pair.timeline.length);
  assert.deepEqual(pair.timeline.map((e) => e.sort), pair.timeline.map((e) => e.sort).toSorted((a, b) => a - b));
  for (const e of pair.timeline) {
    assert.deepEqual(checkEvidence(e), [], e.id);
    assert.equal(new Set(e.sources).size, e.sources.length, `${e.id} repeats a source`);
    assert.ok(e.date && e.title && e.text && e.context && e.why && (e.evidence || e.reportedBy), e.id);
    assert.ok(e.topics.length && e.topics.every((t) => TOPICS.includes(t)), e.id);
    assert.equal(Math.floor(e.sort), lib.yearOf(e.date), e.id);
  }
  for (const topic of TOPICS) assert.ok(pair.timeline.some((e) => e.topics.includes(topic)), topic);
});

test('the reparations agreement, its entry into force and Japan’s report of completion stay apart', () => {
  const signed = entry('reparations');
  assert.equal(signed.date, '9 May 1956');
  assert.match(signed.money, /\$550 million/);
  assert.match(signed.money, /services and (capital )?goods|goods and services/i);
  assert.match(signed.money, /not (a |evidence of )?(cash|payment|delivery)/i);
  const inForce = entry('normalisation');
  assert.equal(inForce.date, '23 July 1956');
  assert.match(said(inForce), /came into force|entered into force/i);
  const done = entry('reparations-complete');
  assert.equal(done.date, '22 July 1976');
  assert.ok(done.reportedBy?.includes('Japan'), 'completion rests on Japan’s word');
  assert.ok(!done.evidence);
  assert.match(said(done), /individual claims/i);
  cites(done, 'https://www.mofa.go.jp/policy/q_a/faq16.html');
});

test('the access and supply agreements separate signing from entry into force', () => {
  for (const [signed, inForce, dates] of [
    ['raa-signed', 'raa-in-force', ['8 July 2024', '11 September 2025']],
    ['acsa-signed', 'acsa-in-force', ['15 January 2026', '22 August 2026']],
  ]) {
    assert.deepEqual([entry(signed).date, entry(inForce).date], dates);
    assert.match(said(entry(signed)), /not (yet )?(in force|take effect)|did not take effect/i, signed);
    assert.match(said(entry(inForce)), /in(to)? force/i, inForce);
  }
  cites(entry('raa-in-force'), 'https://www.mofa.go.jp/press/release/pressite_000001_01720.html');
});

test('the 2023 radar grant and the 2026 handover are separate records', () => {
  const grant = entry('osa-grant');
  assert.equal(grant.date, '3 November 2023');
  assert.match(grant.money, /¥600 million/);
  assert.match(said(grant), /agreed|exchanged notes/i);
  cites(grant, 'https://www.mofa.go.jp/press/release/press4e_003330.html');
  const handover = entry('osa-handover');
  assert.equal(handover.date, '11 February 2026');
  assert.match(said(handover), /not .*operational|operational .*not/i);
  cites(handover, 'https://www.ph.emb-japan.go.jp/itpr_en/11_000001_021621.html');
});

test('loan ceilings are not shown as money paid', () => {
  for (const id of ['subway-loan-2024', 'subway-loan-2026', 'emergency-loan']) assert.match(entry(id).money, /up to|ceiling|limit/i, id);
  assert.match(entry('disaster-loan').money, /disbursed|released/i);
  const ships = entry('patrol-ship-loan');
  assert.equal(ships.date, '10 June 2024');
  assert.match(ships.money, /up to ¥64\.38 billion/);
  assert.match(said(ships), /December 2028/);
  cites(ships, 'https://www.jica.go.jp/english/information/press/2024/20240611_10.html');
  const subway = entry('subway-loan-2026');
  assert.match(subway.money, /grace period/i);
  assert.doesNotMatch(subway.money, /free of repayments/i, 'interest may still be due');
  const { ledger } = pairs[KEY];
  assert.match(ledger.find((row) => row.entry === 'patrol-ship-loan').promised, /¥64\.38 billion/);
  assert.doesNotMatch(JSON.stringify(pairs[KEY]), /\$507|\$425/);
  assert.ok(ledger.length >= 4);
  for (const row of ledger) {
    assert.ok(row.what && row.years && row.promised && row.moved && row.open, row.what);
    entry(row.entry);
  }
  assert.ok(ledger.some((row) => row.entry === 'reparations' && /\$550 million/.test(row.promised)));
});

test('wartime sexual slavery and the sea boundary carry the positions of both sides', () => {
  const women = entry('cedaw-2023');
  assert.equal(women.date, '17 February 2023');
  assert.match(women.response, /Philippine government|Philippines/);
  assert.match(said(women), /against the Philippines, not Japan|not a finding against Japan/i);
  cites(women, 'https://digitallibrary.un.org/record/4010181/files/CEDAW_C_84_D_155_2020-EN.pdf');
  assert.equal(women.evidence, 'documented', 'the committee did make its finding');
  assert.match(women.covers, /finding/i);
  const profile = items('philippines', 'controversies').find((e) => /survivors/i.test(e.title));
  assert.equal(profile.evidence, 'documented');
  assert.match(profile.covers, /finding/i);
  for (const e of [women, profile]) assert.ok(e.claimant && e.response, 'both sides stay with the finding');
  const sea = entry('sea-boundary');
  assert.equal(sea.evidence, 'disputed');
  assert.match(sea.response, /China/);
});

test('the Duterte trial is open, contested and undecided', () => {
  const opened = deepProfiles.philippines.timeline.find((e) => e.date === '30 November 2026');
  assert.ok(opened, 'missing the opening of the trial');
  const charge = items('philippines', 'controversies').find((e) => /war on drugs/i.test(e.title));
  assert.equal(charge.evidence, 'alleged');
  assert.match(charge.claimant, /attempted murder/);
  assert.match(charge.response, /not guilty/);
  for (const e of [opened, charge]) {
    assert.match(said(e), /presumed innocent/i);
    assert.ok(e.sources.some((s) => s.url === 'https://www.icc-cpi.int/news/duterte-trial-opens-international-criminal-court'));
  }
});

test('labels cover only what an official record shows', () => {
  const equipment = items('philippines', 'military').find((e) => /equipment from japan/i.test(e.title));
  assert.match(equipment.covers, /radar/i);
  assert.match(equipment.covers, /only/i);
  assert.doesNotMatch(equipment.covers, /ship/i);
  // TC-90 aircraft came before 2023, so only the security grants began then.
  const ties = items('philippines', 'relations').find((e) => e.title === 'Japan');
  assert.doesNotMatch(ties.text, /since 2023, military equipment/);
  assert.match(ties.text, /first security grant/i);
  const cited = pairs[KEY].summarySources.map((s) => s.url);
  assert.ok(cited.some((url) => url.includes('pressite_000001_02533')), 'supply agreement');
  assert.ok(cited.some((url) => url.includes('jica.go.jp')), 'loans');
});

test('the relationship map shows who gave what to whom, and how far it got', () => {
  const link = (a, b) => linksFor(a, { directory, profiles: null }).find((l) => l.slug === b);
  for (const [a, b] of [['japan', 'philippines'], ['philippines', 'japan']]) {
    const { records } = link(a, b);
    assert.equal(records.length, pairs[KEY].timeline.length);
    const stages = Object.fromEntries(records.filter((r) => r.transfer).map((r) => [r.id.slice(KEY.length + 1), r.transfer]));
    for (const t of Object.values(stages)) assert.deepEqual([t.from, t.to], ['japan', 'philippines']);
    for (const [id, stage] of Object.entries({
      reparations: 'Committed', 'reparations-complete': 'Delivered', 'osa-grant': 'Grant agreed', 'osa-handover': 'Delivered', 'air-radar': 'Delivered', destroyers: 'Pledged',
      'patrol-ships': 'Delivered', 'patrol-ship-loan': 'Credit agreed', 'subway-loan-2024': 'Credit agreed', 'subway-loan-2026': 'Credit agreed', 'disaster-loan': 'Disbursed', 'emergency-loan': 'Credit agreed',
    })) assert.equal(stages[id]?.stage, stage, id);
    const found = (type) => visibleLinks([link(a, b)], [type]).flatMap((l) => l.records.map((r) => r.id.slice(KEY.length + 1))).sort();
    assert.deepEqual(found('conflict'), ['battle-of-manila', 'invasion']);
    assert.deepEqual(found('arms'), ['air-radar', 'destroyers', 'osa-grant', 'osa-handover', 'trainer-aircraft']);
    assert.ok(!link(a, b).filters.includes('alliance'), 'an access agreement is not a promise to defend');
  }
});

test('Japan and Philippines pages render cleanly with unique copy and searchable cross-links', () => {
  const pair = pairs[KEY];
  assert.ok(pair, `${KEY} is not registered`);
  const all = Object.values(pairs);
  for (const field of ['teaser', 'moneyNote', 'summary', 'coverage']) {
    assert.ok(all.every((p) => p[field]), `${field} is missing`);
    assert.equal(new Set(all.map((p) => p[field])).size, all.length, `${field} is repeated`);
  }
  const text = (value) => String(value).replaceAll('&#39;', '\'');
  const pages = [countryPage('japan'), countryPage('philippines'), pairPage('japan', 'philippines'), pairPage('philippines', 'japan')];
  for (const page of pages) assert.doesNotMatch(page, /undefined|\bnull\b|NaN|\[object|HTTP 403/);
  for (const page of pages.slice(0, 2)) assert.ok(text(page).includes(pair.teaser));
  for (const page of pages.slice(2)) assert.ok(text(page).includes(pair.moneyNote));
  assert.ok(text(views.directoryList(directory, {})).includes(pair.teaser));

  const find = (query) => lib.searchTopics(query, { directory, profiles: null, deepProfiles, pairs }).map((h) => h.href);
  for (const query of ['japan philippines', 'philippines japan']) assert.equal(find(query)[0], `#/${KEY}`, query);
  for (const query of ['reparations', 'reciprocal access', 'coastal radar', 'metro manila subway', 'comfort women', 'abukuma']) {
    assert.ok(find(query).some((href) => href.startsWith(`#/${KEY}/`)), query);
  }
});
