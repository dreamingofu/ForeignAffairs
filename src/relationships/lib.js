// Relationship logic. Touches no page elements, so the tests can run it directly.
import { pairs } from '../countries/deep/index.js';
import { fold } from '../countries/match.js';
import { organisations } from './organisations.js';
import { records } from './records.js';
import { sharedDetails } from './shared.js';

/** Relationship types in the order they are listed and drawn. `dataset` marks archived figures, not researched records. */
export const TYPES = {
  diplomatic: { label: 'Diplomatic relations', color: '#0f4fb5' },
  conflict: { label: 'War and armed action', color: '#c4141a' },
  sanctions: { label: 'Sanctions', color: '#8a4a00', dash: '7 6' },
  security: { label: 'Defence and security', color: '#5b2a86' },
  arms: { label: 'Arms transfers', color: '#6b6a00' },
  alliance: { label: 'Defence treaties', color: '#7d4fc0' },
  cooperation: { label: 'Treaties and cooperation', color: '#0b6b4f' },
  money: { label: 'Money, aid and energy', color: '#a3246f' },
  trade: { label: 'Top trade partners', color: '#33404e', dash: '2 6', dataset: true },
};

/* ---------- Researched records ---------- */

export const partnerOf = (record, slug) => record.between.find((s) => s !== slug);

/** Every filter that finds a record, narrowest first. */
const withTypes = (record) => ({ ...record, types: record.also ? [record.also, record.type] : [record.type] });

/** The one type a record is shown and drawn as under the chosen filters, or null when they hide it. */
export const shownType = (record, chosen = []) => record.types.find((t) => !chosen.length || chosen.includes(t)) ?? null;

const FROM_TOPIC = { Politics: 'diplomatic', Security: 'security', Science: 'cooperation', Money: 'money' };

/** Shared histories already written for Country Intelligence, seen from one side. */
function sharedRecords(slug) {
  return Object.values(pairs).filter((p) => p.slugs.includes(slug)).flatMap((pair) => {
    const other = pair.slugs.find((s) => s !== slug);
    return pair.timeline.map((e) => ({
      ...e, id: `${pair.key}/${e.id}`, between: pair.slugs, type: FROM_TOPIC[e.topics[0]] ?? 'cooperation',
      href: `countries.html#/${slug}/${other}/${e.id}`, ...sharedDetails[`${pair.key}/${e.id}`],
    }));
  });
}

/* ---------- Archived trade shares ---------- */

/** Partners named by the Factbook that have no page of their own. */
export const TERRITORIES = new Set(['Hong Kong', 'American Samoa', 'Bermuda', 'Cayman Islands']);
const SHORT = { 's. korea': 'south korea', nz: 'new zealand', uk: 'united kingdom', uae: 'united arab emirates', drc: 'democratic republic of the congo' };
const plain = (name) => {
  const text = fold(name).trim().replace(/^the /, '').replaceAll('&', 'and').replace(/^st\.? /, 'saint ');
  return SHORT[text] ?? text;
};

/** "China 34%, Gambia, The 4% (2023)" as rows. A list without shares keeps `share: null`. */
export function parsePartners(text) {
  if (!text) return [];
  const year = text.match(/\((\d{4})[^)]*\)\s*$/)?.[1] ?? '';
  return text.replace(/\s*\(\d{4}[^)]*\)\s*$/, '')
    .replace(/([^,]+), The(?= |,|$)/g, (_, name) => ` The ${name.trim()}`)
    .replace(/Congo, (Democratic )?Republic of the/g, '$1Republic of the Congo')
    .split(',').map((part) => part.trim()).filter(Boolean).map((part) => {
      const [, name, share] = part.match(/^(.*?)(?:\s+<?(\d+(?:\.\d+)?)%)?$/);
      return { name, share: share ? Number(share) : null, year };
    });
}

let cache = {};
/** Every archived trade row in the world: who reported it, about whom, in which direction. */
function allTrade(directory, profiles) {
  if (!profiles) return [];
  if (cache.profiles === profiles && cache.directory === directory) return cache.rows;
  const byName = new Map(directory.flatMap((c) => [c.name, ...c.aliases].map((n) => [plain(n), c])));
  const rows = directory.flatMap((c) => ['exports', 'imports'].flatMap((flow) => {
    const key = flow === 'exports' ? 'exportPartners' : 'importPartners';
    return [profiles[c.slug]?.[key] ?? []].flat().flatMap((text) => {
      const [, part, list] = text.match(/^(?:(West Bank|Gaza Strip): )?(.*)$/s);
      return parsePartners(list).map((p) => {
        const place = byName.get(plain(p.name));
        return { from: c, row: { slug: place?.slug ?? '', name: place?.name ?? p.name, flow, share: p.share, year: p.year, ...(part && { part }) } };
      });
    });
  }));
  cache = { profiles, directory, rows };
  return rows;
}

/** `own`: partners on this country's list. `named`: places that put this country on theirs. */
export function tradeFor(slug, { directory, profiles }) {
  const all = allTrade(directory, profiles);
  return {
    own: all.filter((t) => t.from.slug === slug).map((t) => t.row),
    named: all.filter((t) => t.row.slug === slug).map((t) => ({ ...t.row, slug: t.from.slug, name: t.from.name })),
  };
}

/* ---------- Organisations ---------- */

/** Organisations a country belongs to, or that two countries share. */
export const organisationsFor = (slug, other = slug) => organisations.filter((o) => o.members.includes(slug) && o.members.includes(other));

/* ---------- Links ---------- */

const inOrder = (link, has) => Object.keys(TYPES).filter((t) => (t === 'trade' ? link.trade.length || link.named?.length : link.records.some((r) => has(r, t))));
/** Lines to draw. Each record counts once, so one that answers to two filters is still one line. */
const typesOf = (link, chosen) => inOrder(link, (r, t) => shownType(r, chosen) === t);
/** Filters that find something here. A record may answer to more than one. */
const filtersOf = (link) => inOrder(link, (r, t) => r.types.includes(t));

/** One entry per partner: researched partners first, then archived trade partners by share. */
export function linksFor(slug, { directory, profiles }) {
  const found = new Map();
  const at = (other) => found.get(other) ?? found.set(other, { slug: other, records: [], trade: [] }).get(other);
  for (const r of [...records.filter((x) => x.between.includes(slug)), ...sharedRecords(slug)]) at(partnerOf(r, slug)).records.push(withTypes(r));
  for (const t of tradeFor(slug, { directory, profiles }).own) if (t.slug) at(t.slug).trade.push(t);
  const top = (link) => Math.max(0, ...link.trade.map((t) => t.share ?? 0));
  return [...found.values()].map((link) => ({
    ...link, name: directory.find((c) => c.slug === link.slug).name,
    records: link.records.toSorted((a, b) => b.sort - a.sort), types: typesOf(link), filters: filtersOf(link),
  })).sort((a, b) => (b.records.length > 0) - (a.records.length > 0) || b.records.length - a.records.length || top(b) - top(a) || a.name.localeCompare(b.name));
}

/** Everything held about two places, including the other side's trade list. Works for pairs that have no link. */
export function pairBetween(slug, other, { directory, profiles }) {
  const link = linksFor(slug, { directory, profiles }).find((l) => l.slug === other);
  const named = tradeFor(slug, { directory, profiles }).named.filter((t) => t.slug === other);
  const pair = { slug: other, name: directory.find((c) => c.slug === other).name, records: link?.records ?? [], trade: link?.trade ?? [], named };
  return { ...pair, types: typesOf(pair), filters: filtersOf(pair), organisations: organisationsFor(slug, other) };
}

/** Links, or pairs from `pairBetween`, cut down to the chosen types. No choice means every type. */
export function visibleLinks(links, chosen) {
  if (!chosen.length) return links;
  return links.map((link) => {
    const trade = chosen.includes('trade');
    const kept = { ...link, records: link.records.filter((r) => shownType(r, chosen)), trade: trade ? link.trade : [], ...(link.named && { named: trade ? link.named : [] }) };
    return { ...kept, types: typesOf(kept, chosen) };
  }).filter((link) => link.types.length);
}

/* ---------- Addresses ---------- */

export function parsePage(search, directory) {
  const query = new URLSearchParams(search);
  const known = (key) => { const s = query.get(key) ?? ''; return directory.some((c) => c.slug === s) ? s : ''; };
  const slug = known('country');
  const other = slug && known('with') !== slug ? known('with') : '';
  return {
    slug, other, unknown: slug ? '' : query.get('country') ?? '',
    types: [...new Set((query.get('type') ?? '').split(','))].filter((t) => Object.hasOwn(TYPES, t)),
  };
}

export const pageLink = (slug, other = '', types = []) => `relationships.html?country=${slug}${other && `&with=${other}`}${types.length ? `&type=${types.join(',')}` : ''}`;

/* ---------- Drawing ---------- */

/** The longitude of `lng` that is closest to `origin`, so that lines may cross the Pacific. */
export const nearest = (origin, lng) => lng + 360 * Math.round((origin - lng) / 360);

const WIDEST = 230; // Degrees that still fit beside the map key.

/** Where to draw each partner. Usually the short way round, or cut at the widest empty gap when that would run off the map. */
export function longitudes(home, partners) {
  const span = (list) => Math.max(home, ...list) - Math.min(home, ...list);
  const short = partners.map((lng) => nearest(home, lng));
  if (span(short) <= WIDEST) return short;
  const ring = [...new Set([home, ...partners])].sort((a, b) => a - b);
  const gaps = ring.map((lng, i) => ({ start: ring[(i + 1) % ring.length], size: (ring[(i + 1) % ring.length] - lng + 360) % 360 }));
  const { start } = gaps.reduce((a, b) => (b.size > a.size ? b : a));
  const along = (lng) => (lng - start + 360) % 360;
  const cut = partners.map((lng) => home + along(lng) - along(home));
  return span(cut) < span(short) ? cut : short;
}

/** A curved line between two [lat, lng] points. `bend` separates several lines between the same places. */
export function arc([lat1, lng1], [lat2, far], bend = 0.18, { steps = 40, wrap = true } = {}) {
  const lng2 = wrap ? nearest(lng1, far) : far;
  const middle = [(lat1 + lat2) / 2 + Math.abs(lng2 - lng1) * bend, (lng1 + lng2) / 2 - (lat2 - lat1) * bend];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const mix = (a, b, c) => (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c;
    return [Math.max(-80, Math.min(82, mix(lat1, middle[0], lat2))), mix(lng1, middle[1], lng2)];
  });
}
