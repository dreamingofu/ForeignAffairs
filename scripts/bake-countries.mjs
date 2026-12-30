// Builds the Country Intelligence data from the last public copy of the CIA World Factbook (public domain).
//   node scripts/bake-countries.mjs            downloads one pinned revision of github.com/factbook/factbook.json
//   node scripts/bake-countries.mjs DIRECTORY  reads a local copy of that repository instead
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { roster } from '../src/countries/roster.js';

const REVISION = '144d6977b2b01ac1cbd220de754c0a005616760b';
const local = process.argv[2];
const WIKI = 'https://en.wikipedia.org/w/api.php';
// Titles that do not follow "History of NAME".
const HISTORY_TITLES = {
  'cabo-verde': 'History of Cape Verde', 'cook-islands': 'History of the Cook Islands',
  georgia: 'History of Georgia (country)', 'holy-see': 'History of the Holy See', micronesia: 'History of the Federated States of Micronesia',
};

async function readCountry(file) {
  if (local) return JSON.parse(await readFile(join(local, `${file}.json`), 'utf8'));
  const response = await fetch(`https://raw.githubusercontent.com/factbook/factbook.json/${REVISION}/${file}.json`, { signal: AbortSignal.timeout(20e3) });
  if (!response.ok) throw new Error(`${file}: status ${response.status}`);
  return response.json();
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', deg: '°', frac12: '½', szlig: 'ß', oslash: 'ø', aelig: 'æ', ntilde: 'ñ', ccedil: 'ç', shy: '', eth: 'ð', thorn: 'þ', bull: '•', times: '×' };
const accents = { acute: '́', grave: '̀', circ: '̂', uml: '̈', tilde: '̃', ring: '̊', cedil: '̧', caron: '̌' };
const decode = (text) => text
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&([a-z]+\d*);/gi, (whole, name) => {
    if (name in entities) return entities[name];
    if (name.toLowerCase() in entities) return entities[name.toLowerCase()].toUpperCase();
    const mark = name.match(/^([a-z])(acute|grave|circ|uml|tilde|ring|cedil|caron)$/i);
    if (mark) return (mark[1] + accents[mark[2]]).normalize('NFC');
    throw new Error(`Unknown entity ${whole}`);
  });
const paragraphs = (value) => (value ?? '').split(/<br\s*\/?>\s*<br\s*\/?>|<\/?p[^>]*>/i)
  .map((p) => decode(p.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/(\d)\((?=\d)/g, '$1 (').trim()).filter(Boolean);
const plain = (value) => paragraphs(value).join(' ').replace(/^none$/i, '');

/** "23 00 S, 45 00 E" as [-23, 45]. The Factbook gives one rounded point near the middle of each place. */
function coordinates(data) {
  const text = plain(data.Geography['Geographic coordinates'].text);
  const [, latDeg, latMin, ns, lngDeg, lngMin, ew] = text.match(/(\d+) (\d+) ([NS])[, ]+(\d+) (\d+) ([EW])/);
  const degrees = (d, m, negative) => Math.round((Number(d) + Number(m) / 60) * (negative ? -10 : 10)) / 10;
  return [degrees(latDeg, latMin, ns === 'S'), degrees(lngDeg, lngMin, ew === 'W')];
}

function profile(data) {
  const at = (section, field, part) => {
    const value = data[section]?.[field];
    return plain((part ? value?.[part] : value)?.text);
  };
  const languages = data['People and Society']?.Languages;
  return {
    official: at('Government', 'Country name', 'conventional long form'),
    location: at('Geography', 'Location'),
    area: at('Geography', 'Area', 'total') || at('Geography', 'Area', 'total '),
    capital: at('Government', 'Capital', 'name'),
    population: at('People and Society', 'Population', 'total') || at('People and Society', 'Population'),
    languages: plain(languages?.Languages?.text ?? languages?.text),
    religions: at('People and Society', 'Religions'),
    terrain: at('Geography', 'Terrain'),
    resources: at('Geography', 'Natural resources'),
    geographyNote: at('Geography', 'Geography - note'),
    government: at('Government', 'Government type'),
    independence: at('Government', 'Independence'),
    holiday: at('Government', 'National holiday'),
    symbol: at('Government', 'National symbol(s)'),
    heritageTotal: at('Government', 'National heritage', 'total World Heritage Sites'),
    heritage: at('Government', 'National heritage', 'selected World Heritage Site locales'),
    memberships: at('Government', 'International organization participation'),
    economy: at('Economy', 'Economic overview'),
    industries: at('Economy', 'Industries'),
    exports: at('Economy', 'Exports - commodities'),
    exportPartners: at('Economy', 'Exports - partners'),
    importPartners: at('Economy', 'Imports - partners'),
    forces: at('Military and Security', 'Military and security forces'),
    background: paragraphs(data.Introduction?.Background?.text),
    military: paragraphs(data['Military and Security']?.['Military - note']?.text),
  };
}

async function historyTitles(places) {
  const found = {};
  for (let i = 0; i < places.length; i += 50) {
    const wanted = places.slice(i, i + 50).map((p) => [p.slug, HISTORY_TITLES[p.slug] ?? `History of ${p.name.replace(/’/g, "'")}`]);
    const query = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, redirects: 1, titles: wanted.map(([, t]) => t).join('|') });
    const response = await fetch(`${WIKI}?${query}`, { headers: { 'User-Agent': 'MeridianBake/1.0' }, signal: AbortSignal.timeout(20e3) });
    const { query: { pages, redirects = [], normalized = [] } } = await response.json();
    for (const [slug, title] of wanted) {
      const step = (list, t) => list.find((r) => r.from === t)?.to ?? t;
      const final = step(redirects, step(normalized, title));
      if (pages.some((p) => p.title === final && !p.missing)) found[slug] = final;
      else console.warn(`No Wikipedia history article: ${title}`);
    }
  }
  return found;
}

const loaded = {};
const points = {};
await Promise.all(Array.from({ length: 12 }, async (_, lane) => {
  for (let i = lane; i < roster.length; i += 12) {
    const { slug, files } = roster[i];
    const parts = [];
    points[slug] = [];
    for (const file of files) {
      const data = await readCountry(file);
      parts.push(profile(data));
      points[slug].push(coordinates(data));
    }
    loaded[slug] = parts;
  }
}));

/**
 * One entry can rest on two Factbook pages (West Bank and Gaza Strip). Every value then names the part it
 * describes, so no figure for one part can be read as covering both.
 */
function combine(official, parts) {
  const merged = { official, parts: parts.map(({ name, page }) => ({ name, background: page.background })) };
  const label = (key) => parts.filter(({ page }) => page[key]?.length).map(({ name, page }) => `${name}: ${[page[key]].flat().join(' ')}`);
  for (const key of new Set(parts.flatMap(({ page }) => Object.keys(page)))) {
    if (key === 'official') continue;
    if (key === 'background') merged.background = parts.flatMap(({ page }) => page.background);
    else merged[key] = label(key);
  }
  return merged;
}

const titles = await historyTitles(roster);
const profiles = {};
const directory = roster.map(({ slug, name, aliases, region, un, status, files }) => {
  const pages = loaded[slug];
  const p = pages.length > 1
    ? combine('State of Palestine', [{ name: 'West Bank', page: pages[0] }, { name: 'Gaza Strip', page: pages[1] }])
    : pages[0];
  p.sources = files.map((f) => `https://github.com/factbook/factbook.json/blob/${REVISION}/${f}.json`);
  if (titles[slug]) p.history = titles[slug];
  profiles[slug] = Object.fromEntries(Object.entries(p).filter(([, v]) => v?.length));
  return { slug, name, aliases, region, un, status, capital: pages.length > 1 ? '' : pages[0].capital.replace(/;.*| \(.*/, ''), at: points[slug] };
}).sort((a, b) => a.name.replace(/^The /, '').localeCompare(b.name.replace(/^The /, ''), 'en'));

await mkdir('public/data', { recursive: true });
await writeFile('src/countries/directory.json', `[\n${directory.map((d) => JSON.stringify(d)).join(',\n')}\n]\n`);
await writeFile('public/data/country-profiles.json', `${JSON.stringify({
  source: { name: 'CIA World Factbook, public domain archive', revision: REVISION, retired: '2026-02-04' }, profiles,
})}\n`);
console.log(`Baked ${directory.length} places.`);
