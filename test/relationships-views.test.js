import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { deepProfiles, pairs } from '../src/countries/deep/index.js';
import { TYPES, linksFor, pageLink, pairBetween, visibleLinks } from '../src/relationships/lib.js';
import { countryPanel, header, pairPanel, startPanel, typeKey } from '../src/relationships/views.js';

const { profiles } = JSON.parse(readFileSync(new URL('../public/data/country-profiles.json', import.meta.url)));
const place = (slug) => directory.find((c) => c.slug === slug);
const country = (slug, chosen = [], data = profiles) => {
  const links = linksFor(slug, { directory, profiles: data });
  return String(countryPanel({ place: place(slug), links, visible: visibleLinks(links, chosen), chosen, directory, profiles: data }));
};
const pair = (slug, other, chosen = []) => String(pairPanel({
  place: place(slug), other: place(other), pair: pairBetween(slug, other, { directory, profiles }), chosen, directory, profiles,
}));
const attr = (link) => link.replaceAll('&', '&amp;');

test('the start page links to all 200 places', () => {
  const page = String(startPanel({ directory }));
  for (const { slug } of directory) assert.ok(page.includes(`href="${pageLink(slug)}"`), slug);
});

test('an unknown address is named and escaped', () => {
  const page = String(startPanel({ directory, unknown: '<img src=x>' }));
  assert.ok(page.includes('&lt;img src=x&gt;') && !page.includes('<img'));
});

test('every country page renders, links to its profile and never prints a missing value', () => {
  for (const { slug } of directory) {
    const page = country(slug);
    assert.ok(page.includes(`href="countries.html#/${slug}"`), slug);
    assert.doesNotMatch(page, /undefined|\bnull\b|NaN|\[object/, slug);
  }
});

test('a country page separates dated records from archived trade figures', () => {
  const page = country('cuba');
  assert.ok(page.indexOf('Dated records') < page.indexOf('Archived trade partners'));
  assert.ok(page.includes(`href="${attr(pageLink('cuba', 'united-states'))}"`));
  assert.match(page, /34% of exports/);
});

test('partner links keep the chosen types, and hidden partners are counted', () => {
  const page = country('cuba', ['sanctions']);
  assert.ok(page.includes(`href="${attr(pageLink('cuba', 'united-states', ['sanctions']))}"`));
  assert.match(page, /hidden by the filter/);
  assert.ok(!page.includes('Archived trade partners'));
});

test('a country without records says so instead of implying there are no ties', () => {
  assert.match(country('kenya'), /No dated records/);
  assert.match(country('holy-see'), /does not mean/);
  assert.match(country('kenya', [], null), /Loading/);
});

test('a pair page shows every dated record with its sources and timeline link', () => {
  const page = pair('iran', 'cuba');
  for (const e of pairs['cuba/iran'].timeline) {
    assert.ok(page.includes(`href="countries.html#/iran/cuba/${e.id}"`), e.id);
    for (const s of e.sources) assert.ok(page.includes(s.url.replaceAll('&', '&amp;')), s.url);
  }
});

test('a disputed record shows both sides', () => {
  assert.match(pair('iran', 'russia'), /The claim[\s\S]*The other side/);
});

test('a pair page says how things stood, with the review date', () => {
  assert.match(pair('iran', 'united-states'), /29 December 2026[\s\S]*No diplomatic relations since April 1980/);
});

test('trade sentences keep the direction and name the country that reported it', () => {
  const page = pair('china', 'cuba');
  assert.match(page, /China took 34% of Cuba’s exports \(2023\)/);
});

test('shared membership is shown as membership, not as a relationship', () => {
  const page = pair('estonia', 'portugal');
  assert.match(page, /no dated record/i);
  assert.match(page, /NATO/);
  assert.match(page, /not a tie between the two/);
});

test('the key counts partners per type and disables empty types', () => {
  const key = String(typeKey(linksFor('cuba', { directory, profiles }), ['sanctions']));
  assert.match(key, /data-type="sanctions" aria-pressed="true"/);
  assert.match(key, /data-type="trade" aria-pressed="false"/);
  assert.match(String(typeKey(linksFor('kenya', { directory, profiles }), [])), /data-type="conflict"[^>]*disabled/);
});

/* ---------- Pair explorer ---------- */

const words = (markup) => String(markup).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const source = { publisher: 'Government of Canada', title: 'Aid', date: '2025', kind: 'Official record', url: 'https://www.canada.ca/a' };
/** Transfers in the shape the data files use. The real ones are tested with the data. */
const transfers = [
  { id: 'c', between: ['canada', 'ukraine'], type: 'security', date: 'March 2026', sort: 2026.2, title: 'Third', text: 'Text.', evidence: 'disputed', covers: 'the total', claimant: 'One says so.', response: 'The other denies it.', sources: [source], transfer: { from: 'ukraine', to: 'canada', stage: 'Disputed' } },
  { id: 'b', between: ['canada', 'ukraine'], type: 'money', date: 'May 2025', sort: 2025.4, title: 'Second', text: 'Text.', reportedBy: 'Canada', sources: [source], transfer: { from: 'canada', to: 'ukraine', stage: 'Pledged' } },
  { id: 'a', between: ['canada', 'ukraine'], type: 'security', date: 'June 2023', sort: 2023.5, title: 'First', text: 'Text.', evidence: 'documented', covers: 'the delivery', sources: [source], transfer: { from: 'canada', to: 'ukraine', stage: 'Delivered' } },
];
const synthetic = (options = {}, records = transfers) => String(pairPanel({
  place: place('canada'), other: place('ukraine'), chosen: [], directory, profiles,
  pair: { ...pairBetween('canada', 'ukraine', { directory, profiles }), records, types: ['security', 'money'] }, ...options,
}));

test('the start page offers sample pairs and says what is held about each', () => {
  const page = String(startPanel({ directory }));
  for (const [a, b] of [['canada', 'ukraine'], ['cuba', 'iran'], ['united-states', 'japan']]) assert.ok(page.includes(`href="${attr(pageLink(a, b))}"`), `${a} ${b}`);
  assert.match(words(page), /Cuba and Iran \d+ dated records/);
  assert.match(words(page), /United States and Japan \d+ dated record/);
});

test('a transfer names its giver, receiver and stage from the record, whatever the order of the pair', () => {
  const swapped = synthetic({ place: place('ukraine'), other: place('canada') });
  for (const page of [synthetic(), swapped]) {
    const records = page.slice(page.indexOf('class="records"'));
    assert.match(words(records), /Third.*From Ukraine → to Canada Disputed/);
    assert.match(words(records), /First.*From Canada → to Ukraine Delivered/);
  }
  assert.doesNotMatch(pair('cuba', 'iran'), /class="flow"/, 'no direction is guessed');
});

test('a transfer with an unknown place is not drawn, and a missing stage is named', () => {
  const [record] = transfers;
  const page = synthetic({}, [{ ...record, transfer: { from: 'atlantis', to: 'canada', stage: 'Delivered' } }]);
  assert.doesNotMatch(page, /class="flow"|undefined/);
  assert.match(words(synthetic({}, [{ ...record, transfer: { from: 'canada', to: 'ukraine' } }])), /to Ukraine Status not given/);
});

test('an alleged delivery is never shown as a plain delivery', () => {
  const alleged = { ...transfers[0], evidence: 'alleged', transfer: { from: 'ukraine', to: 'canada', stage: 'Delivered' } };
  const page = synthetic({}, [alleged]);
  assert.equal(words(page).match(/Delivered \(alleged\)/g).length, 2, 'in the overview and on the record');
  assert.doesNotMatch(words(page), /Delivered(?! \(alleged\))/);
  assert.match(page, /class="badge alleged"/);
  assert.match(words(typeKey([], [])), /allegation or a past tie.*does not show that the tie is proven or still holds/);
});

test('the overview sums up records, directions, evidence, trade and organisations', () => {
  const glance = words(synthetic().match(/<dl class="glance">[\s\S]*?<\/dl>/)[0]);
  assert.match(glance, /Dated records 3, from June 2023 to March 2026/);
  assert.match(glance, /From Canada → to Ukraine 1 Pledged \(reported\), 1 Delivered/);
  assert.match(glance, /From Ukraine → to Canada 1 Disputed/);
  assert.match(glance, /1 Documented, 1 Disputed, 1 reported by a named party/);
  const none = words(pair('estonia', 'portugal').match(/<dl class="glance">[\s\S]*?<\/dl>/)[0]);
  assert.match(none, /Dated records None yet/);
  assert.match(none, /Trade Neither lists the other as a top partner/);
  assert.match(none, /NATO/);
  assert.match(words(synthetic({ profiles: null })), /Trade Loading/);
  assert.match(words(synthetic({ profiles: null, failed: true })), /Trade Not loaded/);
});

test('dated records can be read oldest first', () => {
  const titles = (page) => [...page.matchAll(/<h3>(\w+)<\/h3>/g)].map(([, title]) => title);
  assert.deepEqual(titles(synthetic()), ['Third', 'Second', 'First']);
  assert.deepEqual(titles(synthetic({ oldest: true })), ['First', 'Second', 'Third']);
  assert.match(synthetic({ oldest: true }), /data-order="oldest" aria-pressed="true"/);
  assert.doesNotMatch(synthetic({}, transfers.slice(0, 1)), /data-order/, 'one record needs no order');
});

test('a filtered pair names the chosen types and hides the rest, trade included', () => {
  const page = pair('china', 'cuba', ['diplomatic']);
  assert.match(words(page), /Showing Diplomatic relations only\. .*trade figures hidden by the filter/);
  assert.doesNotMatch(page, /Archived trade figures<\/h2>/);
  assert.match(pair('china', 'cuba', ['trade']), /Archived trade figures<\/h2>/);
});

test('a country page names the latest transfer’s direction beside the partner', () => {
  const links = [{ slug: 'ukraine', name: 'Ukraine', records: transfers.slice(2), trade: [], types: ['security'] }];
  const page = String(countryPanel({ place: place('canada'), links, visible: links, chosen: [], directory, profiles }));
  assert.match(words(page), /From Canada → to Ukraine Delivered/);
});

test('types added to the shared list get a filter beside the existing ones', (t) => {
  t.after(() => { delete TYPES.testArms; });
  TYPES.testArms = { label: 'Arms transfers', color: '#000' };
  const key = String(typeKey([{ types: ['testArms'] }], []));
  assert.match(key, /data-type="testArms" aria-pressed="false" >[\s\S]*Arms transfers/);
  assert.match(key, /data-type="security"/);
});

test('the header leads back to Live Intelligence', () => {
  assert.match(String(header()), /href="\.\/\?mode=live#\/intelligence"/);
});

test('Country Intelligence links here, and its directory lists every researched profile', async (t) => {
  // Vite resolves the plain JSON imports that Node refuses.
  const vite = await createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
  t.after(() => vite.close());
  const views = await vite.ssrLoadModule('/src/countries/views.js');
  const list = String(views.directoryList(directory, {}));
  const featured = list.slice(list.indexOf('class="featured"'), list.indexOf('class="coverage"'));
  for (const slug of Object.keys(deepProfiles)) assert.ok(featured.includes(`href="#/${slug}"`), slug);
  for (const key of Object.keys(pairs)) assert.ok(featured.includes(`href="#/${key}"`), key);
  assert.ok(featured.includes('href="relationships.html"'));
  assert.ok(list.includes(`The other ${directory.length - Object.keys(deepProfiles).length} pages`));

  const profile = String(views.countryView(place('kenya'), { profile: profiles.kenya, shared: [], directory }));
  assert.ok(profile.includes(`href="${pageLink('kenya')}"`));
  const shared = String(views.pairView(pairs['cuba/iran'], place('iran'), place('cuba')));
  assert.ok(shared.includes(`href="${attr(pageLink('iran', 'cuba'))}"`));
});
