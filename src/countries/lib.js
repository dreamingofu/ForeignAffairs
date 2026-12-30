import { pairKey, pairs as sharedHistories } from './deep/index.js';
import { fold } from './match.js';

export { matchCountries } from './match.js';

/* ---------- Routes ---------- */

const decode = (text) => { try { return decodeURIComponent(text); } catch { return text; } };

export function parseRoute(hash) {
  const [slug, next = '', entry = ''] = hash.replace(/^#?\/?/, '').split('/').map(decode);
  if (!slug) return { view: 'directory' };
  if (slug === 'find') return { view: 'find', query: next };
  const key = pairKey(slug, next);
  if (sharedHistories[key]) return { view: 'pair', slug, other: next, key, entry };
  return { view: 'country', slug, section: next };
}

/* ---------- Topic search ---------- */

const SEARCHED = ['background', 'economy', 'industries', 'exports', 'resources', 'heritage', 'geographyNote', 'military', 'terrain', 'languages', 'religions', 'memberships'];

/** About 200 characters of the text around the first match. */
export function snippet(text, word) {
  const at = Math.max(0, fold(text).indexOf(fold(word)));
  let from = Math.max(0, at - 70);
  if (from) from = text.indexOf(' ', from) + 1;
  let to = Math.min(text.length, at + 130);
  if (to < text.length) to = Math.max(text.lastIndexOf(' ', to), at + word.length);
  return `${from ? '…' : ''}${text.slice(from, to)}${to < text.length ? '…' : ''}`;
}

const entryText = (e) => [`${e.title}.`, e.text, e.claimant, e.response, e.money, e.context, e.why].filter(Boolean).join(' ');

let cache = { profiles: null, list: [] };
function profileDocuments(directory, profiles) {
  if (!profiles) return [];
  if (cache.profiles !== profiles) {
    cache = {
      profiles,
      list: directory.filter((c) => profiles[c.slug]).map((c) => ({
        country: c.name, title: c.name, href: `#/${c.slug}`, archived: true,
        fields: SEARCHED.map((key) => profiles[c.slug][key]).filter(Boolean).flat().map((text) => ({ text, folded: fold(text) })),
      })),
    };
  }
  return cache.list;
}

/** Finds every word of the query in shared histories, researched profiles and archived country text. */
export function searchTopics(query, { directory, profiles, deepProfiles, pairs }) {
  const words = fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return [];
  const tests = words.map((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w}`, 'u'));
  const has = (folded) => tests.every((t) => t.test(folded));
  const nameOf = (slug) => directory.find((c) => c.slug === slug)?.name ?? slug;
  const hit = (doc, text) => {
    const folded = fold(text);
    return { ...doc, snippet: snippet(text, words[tests.findIndex((t) => t.test(folded))] ?? '') };
  };

  const hits = [];
  const allPairs = Object.values(pairs);
  for (const pair of allPairs) {
    const country = pair.slugs.map(nameOf).join(' and ');
    if (has(fold(`${country} shared history relations`))) hits.push(hit({ country, title: 'Shared history', href: `#/${pair.key}` }, pair.summary));
  }
  for (const pair of allPairs) {
    const country = pair.slugs.map(nameOf).join(' and ');
    for (const e of pair.timeline) {
      const text = entryText(e);
      if (has(fold(`${country} ${e.topics.join(' ')} ${e.date} ${text}`))) hits.push(hit({ country, title: e.title, date: e.date, href: `#/${pair.key}/${e.id}` }, text));
    }
  }
  for (const deep of Object.values(deepProfiles)) {
    const country = nameOf(deep.slug);
    const items = [...deep.timeline.map((e) => ({ e, id: 'history' })), ...deep.sections.flatMap((s) => s.items.map((e) => ({ e, id: s.id })))];
    for (const { e, id } of items) {
      const text = entryText(e);
      if (has(fold(`${country} ${e.date ?? ''} ${text}`))) hits.push(hit({ country, title: e.title, date: e.date, href: `#/${deep.slug}/${id}` }, text));
    }
  }
  for (const { fields, ...doc } of profileDocuments(directory, profiles)) {
    const field = fields.find((f) => has(f.folded));
    if (field) hits.push(hit(doc, field.text));
  }
  return hits;
}

/* ---------- Links between countries ---------- */

// Names that usually mean something else inside a sentence.
const UNSAFE = new Set(['America', 'Congo', 'Macedonia', 'Wales', 'CAR', 'ROC']);
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Texts use both apostrophes. Without this, “People’s Republic of China” would match only Taiwan's “Republic of China”.
const straight = (text) => text.replaceAll('’', '\'');

let linker = null;
function nameFinder(directory) {
  if (linker?.directory === directory) return linker;
  const slugs = new Map();
  for (const c of directory) for (const n of [c.name.replace(/^The /, ''), ...c.aliases]) if (!UNSAFE.has(n)) slugs.set(straight(n), c);
  const names = [...slugs.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|');
  linker = {
    directory, slugs,
    pattern: new RegExp(`(?<![\\p{L}\\p{N}-])(?<!(?:New|Northern|American|Portuguese|Spanish|Gulf of|Sea of|Straits? of) )(?:${names})(?![\\p{L}\\p{N}])(?! Sea)`, 'gu'),
  };
  return linker;
}

/** Countries named in a text, in order of appearance, without the country the text is about. */
export function mentionedCountries(text, directory, self) {
  const { slugs, pattern } = nameFinder(directory);
  return [...new Set((straight(text).match(pattern) ?? []).map((n) => slugs.get(n)))].filter((c) => c.slug !== self);
}

/** The first year in a written date, below zero for BC, or NaN if there is none. */
export function yearOf(date = '') {
  const [, year, bc] = date.match(/(\d{3,4})(?!\d)(\s*BC)?/) ?? [];
  return bc ? -Number(year) : Number(year ?? NaN);
}

/** Dated, sourced entries about other countries whose title or text names this one, oldest first. */
export function entriesNaming(slug, { directory, deepProfiles, pairs }) {
  const nameOf = (s) => directory.find((c) => c.slug === s)?.name ?? s;
  const all = [
    ...Object.values(pairs).filter((p) => !p.slugs.includes(slug)).flatMap((p) => p.timeline.map((entry) => ({ entry, from: p.slugs.map(nameOf).join(' and '), href: `#/${p.key}/${entry.id}` }))),
    ...Object.values(deepProfiles).filter((d) => d.slug !== slug).flatMap((d) => [{ id: 'history', items: d.timeline }, ...d.sections]
      .flatMap(({ id, items }) => items.map((entry) => ({ entry, from: nameOf(d.slug), href: `#/${d.slug}/${id}` })))),
  ];
  return all
    .filter(({ entry }) => Number.isFinite(yearOf(entry.date)) && mentionedCountries(`${entry.title}. ${entry.text}`, directory).some((c) => c.slug === slug))
    .map((found) => ({ ...found, title: found.entry.title, date: found.entry.date }))
    .sort((a, b) => yearOf(a.date) - yearOf(b.date));
}

/* ---------- Wikipedia ---------- */

export const historyUrl = (title) => `https://en.wikipedia.org/w/api.php?${new URLSearchParams({
  action: 'query', prop: 'extracts', exintro: '1', explaintext: '1', redirects: '1', format: 'json', origin: '*', titles: title,
})}`;

export function parseHistory(reply) {
  const [page] = Object.values(reply?.query?.pages ?? {});
  const paragraphs = (page?.extract ?? '').split('\n').map((p) => p.trim()).filter(Boolean);
  if (!paragraphs.length) throw new Error('No history text in the reply');
  return { title: page.title, paragraphs };
}
