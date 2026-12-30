import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import directory from '../src/countries/directory.json' with { type: 'json' };

const data = JSON.parse(readFileSync(new URL('../src/trends/data.json', import.meta.url), 'utf8'));
const { countries, years: [first, last] } = data;
const at = (slug, measure, year) => countries[slug][measure][year - first];

test('every UN member, Palestine and Kosovo has a series, and places without one are left out', () => {
  const missing = directory.filter((c) => !countries[c.slug]).map((c) => c.slug);
  assert.deepEqual(missing.sort(), ['cook-islands', 'holy-see', 'niue', 'taiwan', 'western-sahara']);
  assert.equal(Object.keys(countries).length, 195);
  assert.ok(Object.keys(countries).every((slug) => directory.some((c) => c.slug === slug)));
});

test('easily confused countries carry their own World Bank code', () => {
  const codes = {
    'democratic-republic-of-the-congo': 'COD', 'republic-of-the-congo': 'COG', 'north-korea': 'PRK', 'south-korea': 'KOR',
    guinea: 'GIN', 'guinea-bissau': 'GNB', 'equatorial-guinea': 'GNQ', 'papua-new-guinea': 'PNG', niger: 'NER', nigeria: 'NGA',
    dominica: 'DMA', 'dominican-republic': 'DOM', sudan: 'SDN', 'south-sudan': 'SSD', nauru: 'NRU', palestine: 'PSE', kosovo: 'XKX',
  };
  for (const [slug, code] of Object.entries(codes)) assert.equal(countries[slug].code, code, slug);
  assert.equal(new Set(Object.values(countries).map((c) => c.code)).size, 195);
});

test('values match the published files', () => {
  assert.deepEqual([first, last, data.updated], [2000, 2025, '2026-12-16']);
  assert.equal(at('south-korea', 'population', 2025), 51684564);
  assert.equal(at('democratic-republic-of-the-congo', 'gdp', 2025), 92833570213);
  assert.equal(at('republic-of-the-congo', 'gdp', 2025), 16306633779);
  assert.equal(at('cuba', 'trade', 2024), 124.86);
});

test('missing years stay empty instead of becoming zero or an estimate', () => {
  for (const [slug, c] of Object.entries(countries)) {
    for (const measure of ['gdp', 'trade', 'population']) {
      assert.equal(c[measure].length, last - first + 1, `${slug} ${measure}`);
      assert.ok(c[measure].every((v) => v === null || v > 0), `${slug} ${measure}`);
    }
  }
  assert.ok(countries['north-korea'].gdp.every((v) => v === null));
  assert.equal(at('cuba', 'gdp', 2020), 107352000000);
  assert.equal(at('cuba', 'gdp', 2021), null);
  assert.equal(at('sri-lanka', 'trade', 2012), null);
});

test('reporting areas and fiscal years are recorded where the World Bank states them', () => {
  assert.equal(countries.palestine.name, 'West Bank and Gaza');
  for (const slug of ['china', 'georgia', 'moldova', 'serbia']) assert.ok(countries[slug].area, slug);
  assert.equal(countries.egypt.fiscalYearEnd, 'June 30');
  assert.equal(countries.micronesia.fiscalYearEnd, 'September 30');
  assert.equal(countries.canada.fiscalYearEnd, undefined);
});

test('zeros in the source are gaps, and the years are listed so the page can say so', () => {
  const listed = Object.entries(countries).filter(([, c]) => c.zeroYears).map(([slug, c]) => [slug, c.zeroYears]);
  assert.deepEqual(listed, [['venezuela', { trade: Array.from({ length: 12 }, (_, i) => 2000 + i) }]]);
  assert.equal(at('venezuela', 'trade', 2011), null);
  assert.equal(at('venezuela', 'trade', 2012), 50.75);
});
