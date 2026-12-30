import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { deepProfiles, pairs } from '../src/countries/deep/index.js';
import { linksFor, pageLink, pairBetween, visibleLinks } from '../src/relationships/lib.js';
import { countryPanel, pairPanel, startPanel, typeKey } from '../src/relationships/views.js';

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
