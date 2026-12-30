import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { checkEvidence } from '../src/countries/evidence.js';
import { pairs } from '../src/countries/deep/index.js';
import { records } from '../src/relationships/records.js';
import { organisations } from '../src/relationships/organisations.js';
import {
  TERRITORIES, TYPES, arc, linksFor, longitudes, organisationsFor, pairBetween, pageLink, parsePage, parsePartners, partnerOf, tradeFor, visibleLinks,
} from '../src/relationships/lib.js';

const { profiles } = JSON.parse(readFileSync(new URL('../public/data/country-profiles.json', import.meta.url)));
const slugs = new Set(directory.map((c) => c.slug));
const find = (slug) => directory.find((c) => c.slug === slug);
const partners = (slug, options) => linksFor(slug, { directory, profiles, ...options }).map((l) => l.slug);

/* ---------- Researched records ---------- */

test('every researched record joins two real places and has a known type, a date and a unique id', () => {
  assert.equal(new Set(records.map((r) => r.id)).size, records.length);
  for (const r of records) {
    assert.equal(r.between.length, 2, r.id);
    assert.ok(r.between.every((s) => slugs.has(s)) && r.between[0] !== r.between[1], r.id);
    assert.ok(TYPES[r.type] && !TYPES[r.type].dataset, `${r.id} ${r.type}`);
    assert.ok(r.date && Number.isFinite(r.sort) && r.title && r.text, r.id);
  }
});

test('every researched record passes the shared evidence rules and is labelled or attributed', () => {
  for (const r of records) {
    assert.deepEqual(checkEvidence(r), [], r.id);
    assert.ok(r.evidence || r.reportedBy, r.id);
  }
});

test('Cuba, Iran, the United States and Ukraine are researched against each other', () => {
  const four = ['cuba', 'iran', 'ukraine', 'united-states'];
  for (const a of four) for (const b of four) if (a !== b) {
    const link = linksFor(a, { directory, profiles }).find((l) => l.slug === b);
    assert.ok(link?.records.length, `${a} ${b}`);
    assert.ok(link.records.some((r) => r.type === 'diplomatic'), `${a} ${b} has no diplomatic record`);
  }
});

test('the shared history of Cuba and Iran is reused, with a link to each dated entry', () => {
  const link = linksFor('iran', { directory, profiles }).find((l) => l.slug === 'cuba');
  const reused = link.records.filter((r) => r.href);
  assert.equal(reused.length, pairs['cuba/iran'].timeline.length);
  assert.ok(reused.some((r) => r.href === 'countries.html#/iran/cuba/credit-line' && r.type === 'money'));
  assert.ok(!records.some((r) => r.between.includes('cuba') && r.between.includes('iran')), 'the pair must not be written twice');
  assert.equal(partnerOf({ between: ['cuba', 'iran'] }, 'cuba'), 'iran');
});

test('only treaties and defence texts are called defence, and no record says ally without a source', () => {
  for (const r of records) if (/\balliance\b|\ballies\b|\bally\b/i.test(`${r.title} ${r.text}`)) assert.ok(r.sources.some((s) => s.kind === 'Official record'), r.id);
});

/* ---------- Archived trade shares ---------- */

test('trade shares are read with their year, and a missing share stays missing', () => {
  assert.deepEqual(parsePartners('China 34%, Spain 12% (2023)'), [{ name: 'China', share: 34, year: '2023' }, { name: 'Spain', share: 12, year: '2023' }]);
  assert.deepEqual(parsePartners('Italy, Spain (2021)'), [{ name: 'Italy', share: null, year: '2021' }, { name: 'Spain', share: null, year: '2021' }]);
  assert.deepEqual(parsePartners('Gambia, The 10%, Congo, Republic of the 5% (2023)').map((p) => p.name), ['The Gambia', 'Republic of the Congo']);
  assert.deepEqual(parsePartners(undefined), []);
});

test('every archived trade partner is a place in the directory or a named territory', () => {
  for (const { slug } of directory) {
    for (const row of tradeFor(slug, { directory, profiles }).own) assert.ok(slugs.has(row.slug) || TERRITORIES.has(row.name), `${slug}: ${row.name}`);
  }
});

test('trade rows keep direction and say whose list they come from', () => {
  const { own, named } = tradeFor('cuba', { directory, profiles });
  assert.deepEqual(own.find((t) => t.slug === 'china' && t.flow === 'exports'), { slug: 'china', name: 'China', flow: 'exports', share: 34, year: '2023' });
  assert.ok(own.some((t) => t.slug === 'spain' && t.flow === 'imports' && t.share === 24));
  assert.ok(named.every((t) => t.slug !== 'cuba'));
  assert.ok(tradeFor('china', { directory, profiles }).named.some((t) => t.slug === 'cuba' && t.flow === 'exports' && t.share === 34));
});

test('the two Palestinian areas keep their own trade rows', () => {
  const rows = tradeFor('palestine', { directory, profiles }).own.filter((t) => t.slug === 'jordan' && t.flow === 'exports');
  assert.deepEqual(rows.map((r) => r.part), ['West Bank', 'Gaza Strip']);
});

/* ---------- Organisations ---------- */

test('organisation lists hold real places, a source and the expected number of members', () => {
  const size = { nato: 32, eu: 27, csto: 6, sco: 10, brics: 11, eaeu: 5, asean: 11, au: 55, ecowas: 12, sadc: 16, eac: 8, las: 22, gcc: 6, coe: 46, caricom: 14, sica: 8, mercosur: 5, usmca: 3, pif: 16 };
  assert.deepEqual(Object.fromEntries(organisations.map((o) => [o.id, o.members.length])), size);
  for (const o of organisations) {
    assert.ok(o.members.every((s) => slugs.has(s)), `${o.id}: ${o.members.filter((s) => !slugs.has(s))}`);
    assert.equal(new Set(o.members).size, o.members.length, o.id);
    assert.ok(o.source.url.startsWith('https://') || o.source.url.startsWith('http://'), o.id);
    assert.ok(o.what, o.id);
  }
});

test('outdated memberships in the archive are not repeated', () => {
  const member = (id, slug) => organisations.find((o) => o.id === id).members.includes(slug);
  assert.ok(profiles['united-kingdom'].memberships.includes(' EU,') && !member('eu', 'united-kingdom'));
  assert.ok(!member('coe', 'russia') && member('sco', 'iran') && !member('ecowas', 'mali'));
  assert.deepEqual(organisationsFor('iran', 'russia').map((o) => o.id).sort(), ['brics', 'sco']);
  assert.deepEqual(organisationsFor('cuba', 'iran'), []);
});

test('a shared organisation alone never creates a link between two countries', () => {
  assert.ok(organisationsFor('estonia', 'portugal').length > 0);
  assert.ok(!partners('estonia').includes('portugal'));
});

/* ---------- Links and filters ---------- */

test('all 200 places open, and nearly all have at least one sourced link', () => {
  assert.equal(directory.length, 200);
  const without = directory.filter((c) => !partners(c.slug).length).map((c) => c.slug);
  assert.deepEqual(without.sort(), ['holy-see', 'liechtenstein', 'western-sahara']);
});

test('researched partners come first and each partner appears once', () => {
  for (const slug of ['cuba', 'united-states', 'kenya']) {
    const links = linksFor(slug, { directory, profiles });
    assert.equal(new Set(links.map((l) => l.slug)).size, links.length);
    const researched = links.map((l) => l.records.length > 0);
    assert.deepEqual(researched, researched.toSorted((a, b) => b - a));
  }
});

test('researched links still work before the archive has loaded', () => {
  assert.ok(partners('cuba', { profiles: null }).includes('united-states'));
  assert.deepEqual(partners('kenya', { profiles: null }), []);
});

test('filters keep only the chosen types, and no choice means everything', () => {
  const links = linksFor('cuba', { directory, profiles });
  assert.equal(visibleLinks(links, []).length, links.length);
  const sanctions = visibleLinks(links, ['sanctions']);
  assert.deepEqual(sanctions.map((l) => l.slug), ['united-states']);
  assert.ok(sanctions.every((l) => l.types.every((t) => t === 'sanctions')));
  assert.ok(visibleLinks(links, ['trade']).every((l) => l.trade.length));
});

test('a pair brings together records, both trade lists and shared organisations, even without a link', () => {
  const china = pairBetween('china', 'cuba', { directory, profiles });
  assert.ok(china.records.length && china.records.every((r) => r.between.includes('cuba')));
  assert.deepEqual(china.named.map((t) => t.flow).sort(), ['exports', 'imports']);
  assert.ok(china.types.includes('trade') && china.types.includes('diplomatic'));
  const none = pairBetween('estonia', 'portugal', { directory, profiles });
  assert.deepEqual([none.records, none.types], [[], []]);
  assert.ok(none.organisations.some((o) => o.id === 'nato'));
});

/* ---------- Addresses ---------- */

test('an address carries the country, partner and filters, and ignores unknown values', () => {
  assert.deepEqual(parsePage('?country=cuba&with=iran&type=money,nonsense', directory), { slug: 'cuba', other: 'iran', types: ['money'], unknown: '' });
  assert.deepEqual(parsePage('', directory), { slug: '', other: '', types: [], unknown: '' });
  assert.deepEqual(parsePage('?country=atlantis', directory), { slug: '', other: '', types: [], unknown: 'atlantis' });
  assert.equal(parsePage('?country=cuba&with=cuba', directory).other, '');
  assert.equal(pageLink('cuba'), 'relationships.html?country=cuba');
  assert.equal(pageLink('cuba', 'iran', ['money', 'trade']), 'relationships.html?country=cuba&with=iran&type=money,trade');
  for (const { slug } of directory) assert.equal(parsePage(pageLink(slug).split('html')[1], directory).slug, slug);
});

/* ---------- Drawing ---------- */

test('lines join both places and take the short way across the Pacific', () => {
  const [us, japan] = [find('united-states').at[0], find('japan').at[0]];
  const line = arc(us, japan, 0.2);
  assert.deepEqual(line[0], us);
  assert.ok(Math.abs(line.at(-1)[1] - us[1]) <= 180);
  assert.equal(Math.abs(Math.round(line.at(-1)[1] - japan[1])) % 360, 0);
  assert.notDeepEqual(arc(us, japan, 0.2)[10], arc(us, japan, 0.4)[10]);
});

test('partners are laid out on the short side, unless that would not fit on the map', () => {
  assert.deepEqual(longitudes(178, [-172, 134]), [188, 134], 'Fiji keeps Samoa and Australia close');
  const wide = longitudes(-80, [105, 53, 100, -102, 32]);
  assert.deepEqual(wide, [105, 53, 100, -102, 32], 'Cuba does not split China from Russia');
  assert.deepEqual(longitudes(-97, []), []);
  for (const { slug, at: [[, home]] } of directory) {
    const spots = longitudes(home, linksFor(slug, { directory, profiles }).map((l) => find(l.slug).at[0][1]));
    assert.ok(Math.max(home, ...spots) - Math.min(home, ...spots) <= 300, slug);
  }
  const straight = arc([22, -80], [35, 105], 0.2, { wrap: false });
  assert.equal(straight.at(-1)[1], 105);
});
