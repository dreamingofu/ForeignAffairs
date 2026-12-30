import test from 'node:test';
import assert from 'node:assert/strict';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { checkEvidence } from '../src/countries/evidence.js';
import { pairs } from '../src/countries/deep/index.js';
import { tiesFor } from '../src/layers/ties.js';
import { TYPES, linksFor, pairBetween, parsePage, shownType, visibleLinks } from '../src/relationships/lib.js';
import { records } from '../src/relationships/records.js';
import { sharedDetails } from '../src/relationships/shared.js';

const options = { directory, profiles: null };
const slugs = new Set(directory.map((c) => c.slug));
const between = (a, b) => linksFor(a, options).find((l) => l.slug === b);
const found = (a, b, type) => visibleLinks([between(a, b)], [type]).flatMap((l) => l.records.map((r) => r.id));
const all = directory.flatMap((c) => linksFor(c.slug, options).flatMap((l) => l.records));

const TREATIES = { 'japan-us-treaty': 'japan', 'korea-us-treaty': 'south-korea', 'philippines-us-treaty': 'philippines', 'australia-us-anzus': 'australia' };
/** Security records as they were before arms and defence treaties became types of their own. */
const PRIOR = ['cuba-us-guantanamo', 'iran-us-coup', 'ukraine-us-aid', 'ukraine-us-security', 'iran-russia-drones', 'cuba-russia-military', 'ukraine-uk-century', 'poland-ukraine-security', ...Object.keys(TREATIES)];
const ADDED = {
  'canada-ukraine-leopards': { from: 'canada', to: 'ukraine', stage: 'Delivered', type: 'arms', url: 'https://www.canada.ca/en/department-national-defence/campaigns/canadian-military-support-to-ukraine.html' },
  'uk-ukraine-challengers': { from: 'united-kingdom', to: 'ukraine', stage: 'Pledged', type: 'arms', url: 'https://www.gov.uk/government/speeches/defence-secretary-oral-statement-on-war-in-ukraine--2' },
  'uk-ukraine-loan': { from: 'united-kingdom', to: 'ukraine', stage: 'Disbursed', type: 'money', url: 'https://www.gov.uk/government/news/first-752-million-tranche-of-loan-sent-to-ukraine-for-military-equipment' },
  'korea-poland-tanks': { from: 'south-korea', to: 'poland', stage: 'Delivered', type: 'arms', url: 'https://www.gov.pl/web/national-defence/korean-military-equipment-already-in-poland' },
  'france-india-rafales': { from: 'france', to: 'india', stage: 'Delivered', type: 'arms', url: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=1652563&lang=2&reg=48' },
  'brazil-sweden-gripen': { from: 'sweden', to: 'brazil', stage: 'Contract signed', type: 'arms', url: 'https://www.gov.br/defesa/pt-br/centrais-de-conteudo/noticias/ultimas-noticias/brasil-assina-contrato-para-aquisicao-de-36-cacas-gripen-ng/' },
  'japan-tanzania-grant': { from: 'japan', to: 'tanzania', stage: 'Grant agreed', type: 'money', url: 'https://www.mofa.go.jp/mofaj/gaiko/oda/files/100651720.pdf#page=10' },
};

/* ---------- Types and filters ---------- */

test('arms transfers and defence treaties are types that an address can carry', () => {
  assert.equal(TYPES.arms.label, 'Arms transfers');
  assert.equal(TYPES.alliance.label, 'Defence treaties');
  assert.equal(new Set(Object.values(TYPES).map((t) => t.color)).size, Object.keys(TYPES).length);
  assert.deepEqual(parsePage('?country=japan&type=arms,alliance,security', directory).types, ['arms', 'alliance', 'security']);
});

test('the four mutual defence treaties are found as treaties from both sides, and nothing else is', () => {
  for (const [id, slug] of Object.entries(TREATIES)) {
    assert.deepEqual(found(slug, 'united-states', 'alliance'), [id]);
    assert.deepEqual(found('united-states', slug, 'alliance'), [id]);
  }
  assert.deepEqual([...new Set(all.filter((r) => r.types.includes('alliance')).map((r) => r.id))].sort(), Object.keys(TREATIES).sort());
});

test('the security filter still finds every record it found before', () => {
  for (const id of PRIOR) {
    const [a, b] = records.find((r) => r.id === id).between;
    assert.ok(found(a, b, 'security').includes(id), id);
    assert.ok(found(b, a, 'security').includes(id), id);
  }
  for (const pair of Object.values(pairs)) for (const e of pair.timeline) if (e.topics[0] === 'Security') {
    assert.ok(found(...pair.slugs, 'security').includes(`${pair.key}/${e.id}`), e.id);
  }
});

test('one record is one line on the map, whichever filter finds it', () => {
  const japan = between('japan', 'united-states');
  assert.deepEqual(japan.types, ['alliance']);
  assert.deepEqual(japan.filters, ['security', 'alliance'], 'the key can count it under both');
  assert.deepEqual(visibleLinks([japan], ['security'])[0].types, ['security']);
  assert.deepEqual(visibleLinks([japan], ['alliance', 'security'])[0].types, ['alliance']);
  for (const { slug } of directory) for (const chosen of [[], ['security'], ['arms'], ['security', 'arms', 'alliance', 'conflict']]) {
    for (const link of visibleLinks(linksFor(slug, options), chosen)) {
      assert.ok(link.types.length <= link.records.length, `${slug} ${link.slug}`);
      if (chosen.length) assert.ok(link.types.every((t) => chosen.includes(t)));
    }
  }
});

test('shownType gives the heading of a record under a filter, or null when it is hidden', () => {
  const [treaty] = between('japan', 'united-states').records;
  assert.equal(shownType(treaty), 'alliance');
  assert.equal(shownType(treaty, ['security']), 'security');
  assert.equal(shownType(treaty, ['money']), null);
});

test('a pair can be filtered like a link, and keeps the trade that only the other side lists', () => {
  const pair = pairBetween('japan', 'united-states', options);
  assert.deepEqual(visibleLinks([pair], ['security'])[0].types, ['security']);
  const listed = { ...pair, records: [], trade: [], named: [{ slug: 'japan', flow: 'exports' }] };
  assert.deepEqual(visibleLinks([listed], ['trade'])[0].types, ['trade']);
  assert.deepEqual(visibleLinks([listed], ['security']), []);
});

test('the world map still draws the treaties and the drone dispute as security records', () => {
  const ids = tiesFor('security', directory).flatMap((t) => t.records.map((r) => r.id));
  for (const id of ['japan-us-treaty', 'iran-russia-drones', 'cuba/iran/drone-claims']) assert.ok(ids.includes(id), id);
});

/* ---------- Shared histories ---------- */

test('shared entries gain details without being copied or losing their evidence', () => {
  for (const [id, details] of Object.entries(sharedDetails)) {
    const [a, b, entry] = id.split('/');
    const original = pairs[`${a}/${b}`]?.timeline.find((e) => e.id === entry);
    assert.ok(original, id);
    const seen = between(a, b).records.filter((r) => r.id === id);
    assert.equal(seen.length, 1, id);
    for (const key of Object.keys(original)) if (key !== 'id') assert.deepEqual(seen[0][key], original[key], `${id} ${key}`);
    assert.ok(!Object.hasOwn(details, 'evidence') && !Object.hasOwn(details, 'text'), id);
  }
});

test('the drone claim about Iran and Cuba is found under arms as an allegation with both sides', () => {
  for (const [a, b] of [['cuba', 'iran'], ['iran', 'cuba']]) assert.deepEqual(found(a, b, 'arms'), ['cuba/iran/drone-claims']);
  const claim = between('cuba', 'iran').records.find((r) => r.id === 'cuba/iran/drone-claims');
  assert.deepEqual(claim.transfer, { from: 'iran', to: 'cuba', stage: 'Alleged' });
  assert.ok(claim.evidence === 'alleged' && claim.claimant && claim.response && claim.sources.length);
});

test('Iranian credit is described as agreed, not as paid', () => {
  for (const id of ['credit-line', 'credit-ceiling']) {
    const credit = between('cuba', 'iran').records.find((r) => r.id === `cuba/iran/${id}`);
    assert.deepEqual(credit.transfer, { from: 'iran', to: 'cuba', stage: 'Credit agreed' });
    assert.deepEqual(credit.types, ['money']);
  }
});

test('armed clashes in shared histories are found under conflict', () => {
  assert.deepEqual(found('india', 'pakistan', 'conflict').sort(), ['india/pakistan/kargil-1999', 'india/pakistan/war-1965']);
  assert.deepEqual(found('china', 'russia', 'conflict'), ['china/russia/zhenbao']);
  assert.deepEqual(found('philippines', 'japan', 'conflict').sort(), ['japan/philippines/battle-of-manila', 'japan/philippines/invasion']);
});

/* ---------- Transfers ---------- */

test('a transfer names both places of its record and a short stage', () => {
  const moved = all.filter((r) => r.transfer);
  assert.ok(moved.length);
  for (const { id, between: places, transfer } of moved) {
    assert.deepEqual(Object.keys(transfer), ['from', 'to', 'stage'], id);
    assert.ok(slugs.has(transfer.from) && slugs.has(transfer.to), id);
    assert.deepEqual([transfer.from, transfer.to].sort(), places.toSorted(), id);
    assert.match(transfer.stage, /^[A-Z][a-z]+( [a-z]+){0,2}$/, id);
  }
  for (const r of all.filter((x) => x.types.includes('arms'))) assert.ok(r.transfer, `${r.id} needs a direction`);
});

test('a stage never says more than the evidence does', () => {
  for (const r of all.filter((x) => x.transfer)) {
    if (['alleged', 'disputed'].includes(r.evidence)) assert.equal(r.transfer.stage.toLowerCase(), r.evidence, r.id);
    if (r.transfer.stage === 'Delivered') assert.match(`${r.title} ${r.text}`, /delivered|arrived|unloaded/i, r.id);
  }
  const stage = (id) => records.find((r) => r.id === id).transfer;
  assert.deepEqual(stage('iran-russia-drones'), { from: 'iran', to: 'russia', stage: 'Disputed' });
  assert.deepEqual(stage('ukraine-us-aid'), { from: 'united-states', to: 'ukraine', stage: 'Committed' });
  assert.deepEqual(stage('china-cuba-aid'), { from: 'china', to: 'cuba', stage: 'Approved' });
  assert.deepEqual(stage('cuba-mexico-oil'), { from: 'mexico', to: 'cuba', stage: 'Paused' });
  assert.equal(stage('cuba-russia-soviet'), undefined, 'the Soviet Union was not Russia');
  assert.equal(stage('cuba-venezuela-oil'), undefined, 'an exchange has no single direction');
});

test('the added records are cited, limited and found from both sides', () => {
  for (const [id, { from, to, stage, type, url }] of Object.entries(ADDED)) {
    const record = records.find((r) => r.id === id);
    assert.ok(record, id);
    assert.deepEqual(checkEvidence(record), [], id);
    assert.equal(record.evidence, 'documented', id);
    assert.deepEqual(record.transfer, { from, to, stage }, id);
    assert.deepEqual(record.sources.map((s) => [s.url, s.kind]), [[url, 'Official record']], id);
    assert.ok(found(from, to, type).includes(id) && found(to, from, type).includes(id), id);
  }
  const text = (id) => { const r = records.find((x) => x.id === id); return `${r.date} ${r.covers} ${r.text}`; };
  assert.match(text('canada-ukraine-leopards'), /26 January and 24 February 2023.*no delivery date/);
  assert.match(text('uk-ukraine-challengers'), /16 January 2023.*not.*deliver/);
  assert.match(text('uk-ukraine-loan'), /7 March 2025.*loan, not a grant/);
  assert.match(text('korea-poland-tanks'), /6 December 2022.*10 K2.*24 K9/);
  assert.match(text('france-india-rafales'), /9 September 2020.*not the day/);
  assert.match(text('brazil-sweden-gripen'), /24 October 2014.*36 Gripen NG.*Saab.*not government aid.*not.*deliver/);
  assert.match(text('japan-tanzania-grant'), /14 March 2025.*¥1\.527 billion.*not.*paid/);
  assert.ok(!found('ukraine', 'united-kingdom', 'arms').includes('uk-ukraine-loan'), 'a loan is money, not weapons');
});
