import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import directory from '../src/countries/directory.json' with { type: 'json' };
import data from '../src/trends/data.json' with { type: 'json' };
import {
  buildSegments,
  chartGeometry,
  describeNotes,
  findAnchor,
  formatAxis,
  formatCompact,
  formatExact,
  formatRangeSpan,
  longDate,
  niceMax,
  sliceSeries,
  worldBankUrl,
} from '../src/trends/lib.js';
import { trendsView } from '../src/trends/views.js';

const { countries, years: [firstYear, lastYear] } = data;
const meta = { updated: data.updated, years: data.years, indicators: data.indicators };
const place = (slug) => directory.find((c) => c.slug === slug);
const proseOf = (markup) => String(markup)
  .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ')
  .trim();

test('formatting handles extremes, units and missing values cleanly', () => {
  assert.equal(formatCompact('gdp', 30769700000000), '$30.8 trillion');
  assert.equal(formatCompact('gdp', 92833570213), '$92.8 billion');
  assert.equal(formatCompact('gdp', 13964732), '$14.0 million');
  assert.equal(formatCompact('gdp', null), 'No data');

  assert.equal(formatCompact('trade', 124.86), '124.9%');
  assert.equal(formatCompact('trade', 437.33), '437.3%');
  assert.equal(formatCompact('trade', null), 'No data');

  assert.equal(formatCompact('population', 1406585000), '1.41 billion');
  assert.equal(formatCompact('population', 51684564), '51.7 million');
  assert.equal(formatCompact('population', 9492), '9,492');
  assert.equal(formatCompact('population', null), 'No data');

  assert.equal(formatExact('gdp', 30769700000000), '$30,769,700,000,000');
  assert.equal(formatExact('trade', 124.86), '124.86%');
  assert.equal(formatExact('population', 51684564), '51,684,564');
  assert.equal(formatExact('gdp', null), 'No data');

  assert.equal(formatAxis('gdp', 0), '$0');
  assert.equal(formatAxis('gdp', 15e12), '$15T');
  assert.equal(formatAxis('trade', 100), '100%');
  assert.equal(formatAxis('population', 1.5e9), '1.5B');
  assert.equal(formatAxis('population', 12000), '12k');

  assert.equal(longDate('2026-12-16'), '16 December 2026');
  assert.equal(formatRangeSpan([2000, 2001, 2002, 2003]), '2000 to 2003');
  assert.equal(formatRangeSpan([2012, 2014, 2015]), '2012, 2014 to 2015');
  assert.equal(formatRangeSpan([2019]), '2019');
});

test('niceMax rounds up cleanly from zero and rejects empty data', () => {
  assert.equal(niceMax(null), null);
  assert.equal(niceMax(0), null);
  assert.equal(niceMax(30.77e12), 40e12);
  assert.equal(niceMax(124.86), 150);
  assert.equal(niceMax(437.33), 500);
  assert.equal(niceMax(9492), 10000);
});

test('segments break at missing years and never interpolate across gaps', () => {
  const segs = buildSegments([
    { x: 0, y: 10, value: 1 },
    { x: 10, y: 20, value: 2 },
    { x: 20, y: null, value: null },
    { x: 30, y: 15, value: 3 },
    { x: 40, y: null, value: null },
    { x: 50, y: 5, value: 4 },
    { x: 60, y: 8, value: 5 },
  ]);
  assert.equal(segs.length, 3);
  assert.equal(segs[0].path, 'M0,10L10,20');
  assert.equal(segs[1].points.length, 1);
  assert.equal(segs[1].path, '');
  assert.equal(segs[2].path, 'M50,5L60,8');

  const sl = sliceSeries(countries['sri-lanka'], 'trade', firstYear, lastYear, 2000);
  const geom = chartGeometry(sl.values, sl.years);
  assert.ok(geom.hasData);
  assert.ok(geom.segments.length >= 2, 'Sri Lanka trade must split across internal gaps');
  assert.ok(geom.gapIndices.includes(12), '2012 gap must be tracked');
  assert.equal(geom.ticks[0], 0);
  assert.ok(geom.max >= Math.max(...sl.values.filter((v) => v !== null)));

  const nk = sliceSeries(countries['north-korea'], 'gdp', firstYear, lastYear, 2000);
  const emptyGeom = chartGeometry(nk.values, nk.years);
  assert.equal(emptyGeom.hasData, false);
  assert.deepEqual(emptyGeom.segments, []);
});

test('sliceSeries preserves trailing gaps and respects selected window', () => {
  const cuba = sliceSeries(countries.cuba, 'gdp', firstYear, lastYear, 2000);
  assert.equal(cuba.reportedCount, 21);
  assert.equal(cuba.totalCount, 26);
  assert.deepEqual(cuba.latest, { year: 2020, value: 107352000000 });

  const cubaRecent = sliceSeries(countries.cuba, 'gdp', firstYear, lastYear, 2015);
  assert.equal(cubaRecent.years.length, 11);
  assert.equal(cubaRecent.reportedCount, 6);
  assert.deepEqual(cubaRecent.latest, { year: 2020, value: 107352000000 });
});

test('describeNotes surfaces area, fiscal year, zero-in-source and economy name differences', () => {
  const china = describeNotes(place('china'), countries.china, 2000, 2025);
  assert.ok(china.some((n) => n.includes('Hong Kong, Macao or Taiwan')));

  const egypt = describeNotes(place('egypt'), countries.egypt, 2000, 2025);
  assert.ok(egypt.some((n) => n.includes('June 30')));
  assert.ok(egypt.some((n) => n.includes('Egypt, Arab Rep.')));

  const palestine = describeNotes(place('palestine'), countries.palestine, 2000, 2025);
  assert.ok(palestine.some((n) => n.includes('West Bank and Gaza') && n.includes('PSE')));

  const venFull = describeNotes(place('venezuela'), countries.venezuela, 2000, 2025);
  assert.ok(venFull.some((n) => n.includes('2000 to 2011') && n.includes('gaps')));

  const venRecent = describeNotes(place('venezuela'), countries.venezuela, 2015, 2025);
  assert.ok(!venRecent.some((n) => n.includes('2000 to 2011')));

  for (const slug of ['china', 'georgia', 'moldova', 'serbia', 'egypt', 'venezuela', 'palestine', 'nauru']) {
    for (const note of describeNotes(place(slug), countries[slug], 2000, 2025)) {
      assert.doesNotMatch(note, /[:;]/, `${slug}: ${note}`);
    }
  }
});

test('worldBankUrl targets the exact indicator and economy code', () => {
  assert.equal(worldBankUrl('COD', 'NY.GDP.MKTP.CD'), 'https://data.worldbank.org/indicator/NY.GDP.MKTP.CD?locations=COD');
  assert.equal(worldBankUrl('', 'SP.POP.TOTL'), 'https://data.worldbank.org/indicator/SP.POP.TOTL');
});

test('trendsView renders every country cleanly with no colons or semicolons in prose', () => {
  const reserved = new Set(['history', 'identity', 'relations', 'money', 'military', 'controversies', 'agreements', 'sources', 'labels', 'more-history']);
  for (const c of directory) {
    const html = String(trendsView(c, countries[c.slug], meta, { range: '2000' }));
    assert.doesNotMatch(html, /undefined|\bnull\b|NaN|\[object/, c.slug);
    assert.doesNotMatch(html, /[+-]\d+(\.\d+)?%/, `${c.slug} must not print percentage growth badges`);
    for (const [, id] of html.matchAll(/id="([^"]+)"/g)) {
      assert.ok(!reserved.has(id), `${c.slug} uses reserved id ${id}`);
    }
    const prose = proseOf(html);
    assert.doesNotMatch(prose, /[:;]/, `${c.slug} prose contains colon or semicolon: ${prose}`);
  }
});

test('trendsView covers researched, archived, gapped, partial and no-data profiles', () => {
  const us = String(trendsView(place('united-states'), countries['united-states'], meta, { range: '2000' }));
  assert.match(us, /\$30,769,700,000,000/);
  assert.match(us, /locations=USA/);
  assert.match(us, /creativecommons\.org\/licenses\/by\/4\.0\//);
  assert.match(us, /rel="noopener noreferrer"/);
  assert.match(us, /16 December 2026/);
  assert.match(us, /aria-pressed="true"[^>]*>2000 to 2025/);
  assert.match(us, /<table/);
  assert.match(us, /<caption/);
  assert.match(us, /scope="col"/);
  assert.match(us, /scope="row"/);
  assert.match(us, /not measure real growth/i);

  const cuba = String(trendsView(place('cuba'), countries.cuba, meta, { range: '2000' }));
  assert.match(cuba, /21 of 26 years/);
  assert.match(cuba, /124\.86%/);
  assert.match(cuba, /No data/);

  const sl = String(trendsView(place('sri-lanka'), countries['sri-lanka'], meta, { range: '2000' }));
  const tradeFig = sl.slice(sl.indexOf('data-trends-chart="trade"'), sl.indexOf('data-trends-chart="population"'));
  assert.ok((tradeFig.match(/<path class="trends-line"/g) ?? []).length >= 2, 'Sri Lanka trade draws disconnected path segments');

  const nk = String(trendsView(place('north-korea'), countries['north-korea'], meta, { range: '2000' }));
  assert.match(nk, /No published figures for North Korea/);
  assert.match(nk, /26,571,036/);

  const ven = String(trendsView(place('venezuela'), countries.venezuela, meta, { range: '2000' }));
  assert.match(ven, /2000 to 2011/);

  const venShort = String(trendsView(place('venezuela'), countries.venezuela, meta, { range: '2015' }));
  assert.doesNotMatch(venShort, /2000 to 2011/);
  assert.match(venShort, /aria-pressed="true"[^>]*>2015 to 2025/);

  for (const slug of ['cook-islands', 'holy-see', 'niue', 'taiwan', 'western-sahara']) {
    const empty = String(trendsView(place(slug), undefined, meta, { range: '2000' }));
    assert.match(empty, /does not publish/i, slug);
    assert.match(empty, /creativecommons\.org\/licenses\/by\/4\.0\//, slug);
  }
});

test('findAnchor places trends before archived block in both researched and archived profiles', () => {
  const archive = { kind: 'archive' };
  const stamp = { kind: 'stamp' };
  assert.equal(findAnchor({ querySelector: (sel) => (sel === 'details.archive' ? archive : sel === '.stamp' ? stamp : null) }), archive);
  assert.equal(findAnchor({ querySelector: (sel) => (sel === '.stamp' ? stamp : null) }), stamp);
  assert.equal(findAnchor({ querySelector: () => null }), null);
});

test('trends stylesheet scopes rules under .trends', () => {
  const css = readFileSync(new URL('../src/trends/trends.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [];
  let buf = '';
  let depth = 0;
  let inRule = false;
  for (const ch of css) {
    if (ch === '{') {
      const head = buf.trim();
      buf = '';
      if (head.startsWith('@')) { depth += 1; inRule = false; }
      else { selectors.push(head); inRule = true; depth += 1; }
    } else if (ch === '}') {
      buf = '';
      depth -= 1;
      inRule = false;
    } else if (!inRule) {
      buf += ch;
    }
  }
  assert.ok(selectors.length > 20, `expected >20 selectors, got ${selectors.length}`);
  for (const group of selectors) {
    for (const sel of group.split(',').map((s) => s.trim())) {
      assert.ok(sel.startsWith('.trends'), `Unscoped selector in trends.css: ${sel}`);
    }
  }
});
