// Builds src/trends/data.json from three unmodified World Development Indicators downloads (World Bank, CC BY 4.0).
//   node scripts/bake-trends.mjs DIRECTORY
// DIRECTORY holds NY.GDP.MKTP.CD.zip, NE.TRD.GNFS.ZS.zip and SP.POP.TOTL.zip, each saved from
// https://api.worldbank.org/v2/en/indicator/INDICATOR?downloadformat=csv. Needs the unzip command.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FIRST = 2000;
const LAST = 2025;
const MEASURES = {
  gdp: { indicator: 'NY.GDP.MKTP.CD', digits: 0 },
  trade: { indicator: 'NE.TRD.GNFS.ZS', digits: 2 },
  population: { indicator: 'SP.POP.TOTL', digits: 0 },
};
// Places whose World Bank name differs from ours. All others must match by name.
const CODES = {
  brunei: 'BRN', 'democratic-republic-of-the-congo': 'COD', 'republic-of-the-congo': 'COG', egypt: 'EGY', iran: 'IRN',
  'north-korea': 'PRK', 'south-korea': 'KOR', kyrgyzstan: 'KGZ', laos: 'LAO', micronesia: 'FSM', nauru: 'NRU', palestine: 'PSE',
  russia: 'RUS', 'saint-kitts-and-nevis': 'KNA', 'saint-lucia': 'LCA', 'saint-vincent-and-the-grenadines': 'VCT', slovakia: 'SVK',
  somalia: 'SOM', syria: 'SYR', venezuela: 'VEN', vietnam: 'VNM', yemen: 'YEM',
};
const NOT_PUBLISHED = new Set(['cook-islands', 'holy-see', 'niue', 'taiwan', 'western-sahara']);
// Our wording for the reporting area, with the World Bank phrase it rests on. The bake stops if that phrase goes away.
const AREAS = {
  CHN: ['Does not include Hong Kong, Macao or Taiwan.', 'data for China do not include data for Hong Kong SAR, China; Macao SAR, China; or Taiwan, China'],
  GEO: ['Mostly leaves out Abkhazia and South Ossetia.', 'mostly exclude Abkhazia and South Ossetia'],
  MDA: ['Does not include Transnistria.', 'Excluding Transnistria'],
  SRB: ['Does not include Kosovo, which has its own series.', 'exclude data for Kosovo'],
};

function parseCsv(text) {
  const rows = [[]];
  for (const [, quoted, plain, end] of text.replace(/^\uFEFF/, '').matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    rows.at(-1).push(quoted?.replaceAll('""', '"') ?? plain);
    if (end !== ',') rows.push([]);
  }
  return rows;
}

const folder = process.argv[2];
if (!folder) throw new Error('Name the folder that holds the three ZIP files.');
const read = (indicator, prefix) => parseCsv(execFileSync('unzip', ['-p', join(folder, `${indicator}.zip`), `${prefix}*`], { encoding: 'utf8', maxBuffer: 2 ** 26 }));
const simple = (name) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/^The |, The$/, '').toLowerCase();

// Aggregates such as "World" have no region, which is how the World Bank tells them from economies.
const economies = new Map(read('SP.POP.TOTL', 'Metadata_Country').slice(1).filter((r) => r[1]).map(([code, , , notes, name]) => [code, { name, notes }]));
const dates = new Set();
const tables = Object.fromEntries(Object.entries(MEASURES).map(([measure, { indicator, digits }]) => {
  const rows = read(indicator, 'API_');
  dates.add(rows.find((r) => r[0] === 'Last Updated Date')[1]);
  const head = rows.find((r) => r[0] === 'Country Name');
  const columns = Array.from({ length: LAST - FIRST + 1 }, (_, i) => head.indexOf(String(FIRST + i)));
  if (columns.includes(-1)) throw new Error(`${indicator}: a year column is missing`);
  return [measure, new Map(rows.filter((r) => r[3] === indicator)
    .map((r) => [r[1], columns.map((c) => (r[c] === '' ? null : Number(Number(r[c]).toFixed(digits))))]))];
}));
if (dates.size !== 1) throw new Error(`The files have different dates: ${[...dates].join(', ')}`);

const byName = new Map([...economies].map(([code, { name }]) => [simple(name), code]));
const directory = JSON.parse(readFileSync(new URL('../src/countries/directory.json', import.meta.url), 'utf8'));
const lines = [];
for (const { slug, name } of directory) {
  if (NOT_PUBLISHED.has(slug)) continue;
  const code = CODES[slug] ?? byName.get(simple(name));
  const economy = economies.get(code);
  if (!economy) throw new Error(`No World Bank economy for ${name}`);
  const [area, basis] = AREAS[code] ?? [];
  if (area && !economy.notes.includes(basis)) throw new Error(`${name}: the World Bank note on its area has changed`);
  const fiscalYearEnd = economy.notes.match(/fiscal year-based \(fiscal year-end: (\w+ \d+)\)/)?.[1]
    ?? economy.notes.match(/Fiscal year ends? ?(?:on|:) (\w+ \d+); reporting period for national accounts data: FY/)?.[1];
  const series = Object.fromEntries(Object.entries(tables).map(([measure, table]) => {
    if (!table.has(code)) throw new Error(`${name}: no ${measure} row`);
    return [measure, table.get(code)];
  }));
  // The trade file gives Venezuela exactly 0 for 2000 to 2011. No trading economy has none, so a zero is kept as a gap and listed.
  const zeroYears = {};
  for (const [measure, values] of Object.entries(series)) {
    const years = values.flatMap((v, i) => (v === 0 ? [FIRST + i] : []));
    if (!years.length) continue;
    zeroYears[measure] = years;
    series[measure] = values.map((v) => (v === 0 ? null : v));
  }
  lines.push(`${JSON.stringify(slug)}:${JSON.stringify({ code, name: economy.name, area, fiscalYearEnd, zeroYears: Object.keys(zeroYears).length ? zeroYears : undefined, ...series })}`);
}
const top = JSON.stringify({ updated: [...dates][0], years: [FIRST, LAST], indicators: Object.fromEntries(Object.entries(MEASURES).map(([m, { indicator }]) => [m, indicator])) });
writeFileSync(new URL('../src/trends/data.json', import.meta.url), `${top.slice(0, -1)},"countries":{\n${lines.join(',\n')}\n}}\n`);
console.log(`${lines.length} countries, ${FIRST} to ${LAST}`);
