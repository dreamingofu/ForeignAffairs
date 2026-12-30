import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { places } from '../src/data/gazetteer.js';
import { countriesIn, countryForPlace, UNMAPPED } from '../src/context/actors.js';
import { historyFor, moneyFor, quoteFor, tradeTies } from '../src/context/background.js';
import { whyPoints } from '../src/context/why.js';
import { archiveView, contextView } from '../src/context/view.js';

const { profiles } = JSON.parse(readFileSync(new URL('../public/data/country-profiles.json', import.meta.url)));
const slugs = (title, summary = '') => countriesIn(title, summary, directory).map((c) => c.country.slug);
const story = (title, summary = '', rest = {}) => ({ id: 'live-1', source: 'bbc', title, summary, link: 'https://www.bbc.co.uk/news/1', topic: 'Security', term: null, publishedAt: 1, ...rest });

/* ---------- Countries ---------- */

test('every place on the map resolves to a country page or is listed as having none', () => {
  for (const { label } of places) assert.ok(countryForPlace(label, directory) || UNMAPPED.has(label), label);
});

test('finds each country named in the headline, then the summary', () => {
  assert.deepEqual(slugs('US defends attack on Cuba after fierce criticism from China and Russia'), ['united-states', 'cuba', 'china', 'russia']);
  assert.deepEqual(slugs('Iran warns Seoul over naval operations', 'Ships near Oman'), ['iran', 'south-korea', 'oman']);
  const [first] = countriesIn('Cubans tell of anxiety', '', directory);
  assert.deepEqual([first.country.slug, first.word, first.from], ['cuba', 'Cubans', 'headline']);
});

test('longer names win and lookalikes are left out', () => {
  assert.deepEqual(slugs('MSF suspends South Sudan clinics'), ['south-sudan']);
  assert.deepEqual(slugs('Wildfire grows in New Mexico'), []);
  assert.deepEqual(slugs('Storm in Atlanta, Georgia, as governor speaks'), []);
  assert.deepEqual(slugs('Georgia votes', 'Crowds in Tbilisi'), ['georgia']);
  assert.deepEqual(slugs('Ships cross the Indian Ocean'), []);
  assert.deepEqual(slugs('Jordan Peterson gives talk'), []);
  assert.deepEqual(slugs('Tell us about turkey recipes'), []);
});

/* ---------- Why ---------- */

test('explains a consequence tied to a word in the story', () => {
  const [point] = whyPoints(story('New sanctions announced on Iran'));
  assert.equal(point.word, 'sanctions');
  assert.equal(point.from, 'headline');
  assert.match(point.text, /bank|trade/i);
  assert.ok(whyPoints(story('Ships wait near Strait of Hormuz'))[0].text.match(/price|route/i));
});

test('says nothing when nothing points to a wider consequence', () => {
  assert.deepEqual(whyPoints(story('Pope welcomes puppy to Vatican')), []);
  assert.deepEqual(whyPoints(story('Heart attack risk falls with exercise')), []);
  assert.deepEqual(whyPoints(story('Ferry docks early, no attack reported')), []);
});

test('consequences are worded as possibilities, at most two at a time', () => {
  const points = whyPoints(story('US strikes on Cuba: UN Security Council meets as oil prices rise and protests grow'));
  assert.equal(points.length, 2);
  for (const { text } of points) assert.match(text, /\b(can|may|could|often|usually|sometimes)\b/);
});

/* ---------- Background ---------- */

const found = (title, summary = '') => countriesIn(title, summary, directory);

test('a pair with a shared history gets its own dated, sourced entries', () => {
  const { pairs, entries } = historyFor(found('Iran condemns US strike on Cuba'), story('Iran condemns US strike on Cuba'), directory);
  assert.deepEqual(pairs.map((p) => p.href), ['countries.html#/iran/cuba']);
  assert.ok(entries.length >= 2 && entries.length <= 5);
  assert.ok(entries.every((e) => e.sources.length && e.date && e.href.startsWith('countries.html#/')));
});

test('one researched country gives the entries that name the other country', () => {
  const { pairs, entries } = historyFor(found('US strike on Cuba'), story('US strike on Cuba'), directory);
  assert.equal(pairs.length, 0);
  assert.ok(entries.length > 0);
  assert.ok(entries.every((e) => /\bUS\b|United States|Washington|American/.test(`${e.title} ${e.text}`)));
});

test('countries without research get no invented timeline', () => {
  assert.deepEqual(historyFor(found('Kenya and Uganda sign deal'), story('Kenya and Uganda sign deal'), directory), { pairs: [], entries: [] });
});

test('trade ties are stated only where the archived figures name the partner', () => {
  const [kenya, uganda] = found('Kenya and Uganda sign deal');
  const ties = tradeTies([kenya, uganda], profiles, directory);
  assert.ok(ties.some((t) => t.from.slug === 'kenya' && t.to.slug === 'uganda' && t.direction === 'exports' && t.share === '10%' && t.year === '2023'));
  assert.deepEqual(tradeTies(found('Bolivia and Mongolia sign deal'), profiles, directory), []);
});

test('partner names in the figures map to the right country', () => {
  const ties = tradeTies(found('US and Cuba'), profiles, directory);
  assert.ok(ties.some((t) => t.from.slug === 'cuba' && t.to.slug === 'united-states' && t.direction === 'imports' && t.share === '9%'));
});

test('an archived quotation is verbatim and relevant, or absent', () => {
  const [ukraine, ...others] = found('Ukraine reports Russian missile attack');
  const quote = quoteFor(ukraine.country, profiles.ukraine, others, story('Ukraine reports Russian missile attack'), directory);
  assert.ok(profiles.ukraine.background.join(' ').includes(quote));
  assert.match(quote, /Russia/);
  assert.equal(quoteFor(ukraine.country, undefined, others, story('x'), directory), null);
});

test('money entries come with sources', () => {
  const items = moneyFor(found('US tightens embargo on Cuba'), directory);
  assert.ok(items.length > 0 && items.every((i) => i.sources.length));
});

/* ---------- Markup ---------- */

test('links go to country pages, sections and the diplomatic map', () => {
  const text = String(contextView(story('Kenya and Uganda sign deal'), directory));
  assert.match(text, /href="countries\.html#\/kenya"/);
  assert.match(text, /href="relationships\.html\?country=uganda"/);
  assert.match(text, /not.*allies/i);
});

test('a claim is never shown without the other side', () => {
  const text = String(contextView(story('US says Iran supplied drones to Cuba', 'attack drones and missiles'), directory));
  for (const claim of text.matchAll(/The claim<\/dt>/g)) assert.match(text.slice(claim.index, claim.index + 1500), /The other side<\/dt>/);
  assert.match(text, /The claim/);
});

test('separates the publisher, related reports and Meridian background', () => {
  const coverage = [{ id: 'live-1', source: 'bbc' }, { id: 'live-2', source: 'dw' }];
  const text = String(contextView(story('US strike on Cuba', '', { coverage }), directory));
  assert.match(text, /BBC News/);
  assert.match(text, /not verif/i);
  assert.match(text, /Related reports/);
});

test('UN reporting is described as the institution’s own, not as confirmation', () => {
  const coverage = [{ id: 'live-1', source: 'un' }, { id: 'live-2', source: 'bbc' }];
  const text = String(contextView(story('UN chief urges restraint over Cuba', '', { source: 'un', coverage }), directory));
  assert.match(text, /come from UN News\. Meridian has not verified them\./);
  assert.match(text, /own news service.*not independent confirmation/);
  assert.match(text, /2 articles from 1 publisher and UN News \(UN institution\) have similar headlines\. That is not confirmation/);
});

test('an earthquake says which parts are the USGS record', () => {
  const quake = story('M 5.8 - 34 km ESE of Erciş, Turkey', 'Magnitude 5.8 earthquake.', { source: 'usgs', occurredAt: 1, publishedAt: null });
  const text = String(contextView(quake, directory));
  assert.match(text, /The record\.<\/strong> The title, time, position and magnitude come from USGS\. Meridian has not verified them\./);
  assert.match(text, /can revise/);
  assert.match(text, /Turkey/);
});

test('a story that names no country says so, and feed text is escaped', () => {
  assert.match(String(contextView(story('Astronauts finish spacewalk'), directory)), /No country/);
  assert.doesNotMatch(String(contextView(story('<img src=x> Kenya'), directory)), /<img src=x>/);
});

test('archived facts load separately and name their source', () => {
  const s = story('Kenya and Uganda sign deal', '', { topic: 'Trade' });
  const text = String(archiveView(s, profiles, directory));
  assert.match(text, /CIA World Factbook/);
  assert.match(text, /4 February 2026/);
  assert.match(text, /10% of Kenya’s exports/);
  assert.match(text, /countries\.html#\/kenya\/money/);
});

test('with several countries in a story, a quotation must name one of the others', () => {
  const s = story('US defends attack on Cuba after criticism from China and Russia');
  const all = countriesIn(s.title, '', directory);
  for (const { country } of all) {
    const quote = quoteFor(country, profiles[country.slug], all, s, directory);
    if (quote) assert.ok(countriesIn(quote, '', directory, 20).some((f) => f.country.slug !== country.slug && all.some((a) => a.country.slug === f.country.slug)), quote);
  }
  assert.equal(quoteFor(all[0].country, { background: ['Since the end of World War II, the economy has grown steadily and quickly.'] }, all, s, directory), null);
});

test('trade ties favour the country where the story is set, and stay short', () => {
  const s = story('US defends attack on Cuba after criticism from China and Russia', '', { place: { name: 'Cuba' } });
  const text = String(archiveView(s, profiles, directory));
  const ties = text.match(/<li>[^<]*(?:exports|imports) in \d{4}/g);
  assert.ok(ties.length <= 5);
  assert.ok(ties.slice(0, 3).every((t) => t.includes('Cuba')));
  assert.doesNotMatch(text, /States’s/);
});

test('contested descriptions do not assign a country, and Palestinians are recognised', () => {
  assert.deepEqual(slugs('Driver rescued in Kashmir', 'A driver in Indian-administered Drass was found'), []);
  assert.deepEqual(slugs('Palestinian father held in Israel’s Ofer prison'), ['palestine', 'israel']);
});

test('diplomatic and remittance stories get a consequence; figurative fighting does not', () => {
  assert.equal(whyPoints(story('Hasina’s failed return strains ties with Dhaka'))[0].id, 'diplomacy');
  assert.equal(whyPoints(story('Trump plans to ban money transfers from the US to Somalia'))[0].id, 'remittances');
  assert.deepEqual(whyPoints(story('Why a man is fighting to keep a Caribbean island the way it is')), []);
});

test('source notes in context include EU year and truncation, and Global Voices and UK attribution', () => {
  const eu = story('Council adopts sanctions', 'Short', { source: 'eucouncil', publishedAt: Date.parse('2026-12-18T12:00:00Z'), summaryTruncated: true });
  const euText = String(contextView(eu, directory));
  assert.match(euText, /© European Union, 2026\./);
  assert.match(euText, /Summary shortened to at most 300 characters by Meridian; original meaning preserved\./);
  const gvText = String(contextView(story('Report', 'Short', { source: 'globalvoices', author: 'Jane Doe' }), directory));
  assert.match(gvText, /Author: Jane Doe\..*Attributed to Global Voices under the Creative Commons Attribution 3\.0 licence \(https:\/\/creativecommons\.org\/licenses\/by\/3\.0\/\)\./);
  const ukText = String(contextView(story('Statement', 'Short', { source: 'fcdo' }), directory));
  assert.match(ukText, /Open Government Licence v3\.0/);
});
