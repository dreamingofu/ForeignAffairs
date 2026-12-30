// Picks sourced background for the countries a story names. It only selects existing entries and figures.
// When nothing on file fits, the answer is empty, and the page says so.
import { deepProfiles, pairKey, pairs as sharedHistories } from '../countries/deep/index.js';
import { countriesIn, countryForPlace } from './actors.js';

const page = (path) => `countries.html#/${path}`;
const slugsOf = (found) => found.map((f) => f.country.slug);

const SUBJECTS = {
  Security: { shared: 'Security', words: /\b(?:wars?|military|missiles?|strikes?|invasion|invaded|attack\w*|troops|armed|conflict|weapons|drones?|nuclear|bases?)\b/i },
  Politics: { shared: 'Politics', words: /\b(?:elections?|president|parliament|constitution|coup|protests?|relations|independence|government)\b/i },
  Trade: { shared: 'Money', words: /\b(?:trade|sanctions?|embargo|exports?|imports?|tariffs?|credit)\b/i },
  Energy: { shared: 'Money', words: /\b(?:oil|gas|energy|fuel|nuclear|electricity)\b/i },
  Economy: { shared: 'Money', words: /\b(?:econom\w+|debt|inflation|currency|credit|loans?)\b/i },
  Climate: { shared: null, words: /\b(?:drought|floods?|earthquake|cyclone|hurricane|famine)\b/i },
};
const subjectOf = (story) => SUBJECTS[story.topic] ?? { shared: null, words: null };
const entryText = (e) => [e.title, e.text, e.claimant, e.response].filter(Boolean).join('. ');

/* ---------- Researched histories ---------- */

const MOST = 4;

/** The best matches, back in date order. `order` is the entry's place in its own timeline. */
const pick = (scored) => scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || b.order - a.order).slice(0, MOST)
  .sort((a, b) => a.order - b.order).map((s) => s.entry);

/** Links to histories that two named countries share, with the dated entries closest to this story. */
export function historyFor(found, story, directory) {
  const slugs = slugsOf(found);
  const { shared, words } = subjectOf(story);
  const pairs = slugs.flatMap((a, i) => slugs.slice(i + 1).map((b) => [a, b])).flatMap(([a, b]) => {
    const pair = sharedHistories[pairKey(a, b)];
    if (!pair) return [];
    const [here, there] = [a, b].map((slug) => found.find((f) => f.country.slug === slug).country);
    return [{ pair, here, there, href: page(`${a}/${b}`), reviewed: pair.reviewed }];
  });
  if (pairs.length) {
    const entries = pick(pairs.flatMap(({ pair, href }) => pair.timeline.map((e, order) => ({
      entry: { ...e, href: `${href}/${e.id}` }, order, score: 1 + (e.topics.includes(shared) ? 2 : 0),
    }))));
    return { pairs: pairs.map(({ pair, ...rest }) => ({ ...rest, summary: pair.summary, coverage: pair.coverage })), entries };
  }
  const entries = slugs.filter((slug) => deepProfiles[slug]).flatMap((slug) => {
    const others = slugs.filter((s) => s !== slug);
    return pick(deepProfiles[slug].timeline.map((e, order) => {
      const text = entryText(e);
      const names = others.length > 0 && countriesIn(text, '', directory, 20).some((f) => others.includes(f.country.slug));
      // With another country in the story, only entries that name it are relevant.
      const score = others.length ? (names ? 2 + Number(Boolean(words?.test(text))) : 0) : Number(Boolean(words?.test(text)));
      return { entry: { ...e, href: page(`${slug}/history`) }, order, score };
    }));
  }).slice(0, MOST + 1);
  return { pairs: [], entries };
}

/** Researched entries on money or relations that name another country in the story. */
export function moneyFor(found, directory) {
  const slugs = slugsOf(found);
  return slugs.filter((slug) => deepProfiles[slug]).flatMap((slug) => deepProfiles[slug].sections.filter((s) => s.id === 'money').flatMap((s) => s.items
    .filter((item) => countriesIn(entryText(item), '', directory, 20).some((f) => f.country.slug !== slug && slugs.includes(f.country.slug)))
    .map((item) => ({ ...item, href: item.link ? page(item.link.replace(/^#\//, '')) : page(`${slug}/money`) })))).slice(0, 2);
}

/* ---------- Archived figures ---------- */

const PARTNERS = { USA: 'United States', UK: 'United Kingdom', NZ: 'New Zealand', 'S. Korea': 'South Korea', DRC: 'DR Congo' };
const partner = (name, directory) => countryForPlace(PARTNERS[name] ?? name.replace(/^St\. /, 'Saint ').replaceAll('&', 'and'), directory);

/** Shares of trade between two named countries, where the archived list of top partners includes them. */
export function tradeTies(found, profiles, directory) {
  const slugs = slugsOf(found);
  return found.flatMap(({ country: from }) => ['exports', 'imports'].flatMap((direction) => {
    const text = profiles?.[from.slug]?.[direction === 'exports' ? 'exportPartners' : 'importPartners'];
    // Two-part entries (West Bank and Gaza Strip) cannot be added up, so the page links to them instead.
    if (typeof text !== 'string') return [];
    const year = text.match(/\((\d{4})/)?.[1] ?? null;
    return [...text.matchAll(/(?:^|, )([\p{L}][\p{L}.&'’ -]*?) (\d[\d.]*%)/gu)].flatMap(([, name, share]) => {
      const to = partner(name, directory);
      return to && to.slug !== from.slug && slugs.includes(to.slug) ? [{ from, to, direction, share, year }] : [];
    });
  }));
}

const DANGLING = /^(?:He|She|It|They|This|That|These|Those|His|Her|Its|Their|However|In response|As a result|The (?:two|move|group|agreement))\b/;

/** One sentence of the archived history, word for word: the one closest to this story, or null. */
export function quoteFor(country, profile, others, story, directory) {
  const { words } = subjectOf(story);
  const wanted = others.map((o) => o.country.slug).filter((slug) => slug !== country.slug);
  const sentences = [profile?.background ?? []].flat().flatMap((p) => p.split(/(?<=[a-z\d)"”][.!?]["”]?)\s+(?=[A-Z"“])/));
  let best = null;
  for (const text of sentences) {
    if (text.length < 40 || text.length > 420 || DANGLING.test(text)) continue;
    const names = wanted.length > 0 && countriesIn(text, '', directory, 20).some((f) => wanted.includes(f.country.slug));
    if (wanted.length && !names) continue; // A shared subject word alone is too weak a link.
    const score = (names ? 2 : 0) + Number(Boolean(words?.test(text)));
    // Later sentences describe more recent history.
    if (score > 0 && (!best || score >= best.score)) best = { text, score };
  }
  return best?.text ?? null;
}
