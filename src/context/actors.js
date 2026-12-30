// Which countries a story names. A name in the text is all this shows: not a role, and not a side.
import { places } from '../data/gazetteer.js';

/** Map labels that have no country page of their own, or that more than one country claims. */
export const UNMAPPED = new Set(['European Union', 'Strait of Hormuz', 'Red Sea', 'Crimea', 'Himalayas', 'Kashmir', 'Antarctica', 'Hong Kong']);
const RENAMED = { US: 'united-states', 'DR Congo': 'democratic-republic-of-the-congo', 'Ivory Coast': 'cote-divoire', Greenland: 'denmark' };

/** "Kyiv, Ukraine" and "Texas, US" belong to the country after the comma. */
export function countryForPlace(label, directory) {
  if (UNMAPPED.has(label)) return null;
  const name = label.split(', ').at(-1);
  return directory.find((c) => c.slug === RENAMED[name] || c.name === name || c.aliases.includes(name)) ?? null;
}

// Names that usually mean something else in a sentence, or that belong to a past state.
const UNSAFE = new Set(['America', 'Congo', 'Macedonia', 'Wales', 'CAR', 'ROC', 'RSA', 'FSM', 'PNG', 'Guinea', 'Soviet Union', 'USSR', 'Gold Coast', 'Siam', 'Persia', 'Malaya']);
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let finder = null;
function finderFor(directory) {
  if (finder?.directory === directory) return finder;
  const byName = new Map();
  // Listed without a page, so that "Hong Kong" or "Strait of Hormuz" is not cut into something else.
  for (const place of places) for (const name of place.names) byName.set(name, countryForPlace(place.label, directory));
  for (const name of ['Palestinian', 'Palestinians']) byName.set(name, countryForPlace('West Bank', directory));
  for (const c of directory) for (const name of [c.name.replace(/^The /, ''), ...c.aliases]) if (!UNSAFE.has(name) || name === c.name) byName.set(name, c);
  const names = [...byName.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|');
  finder = {
    directory, byName,
    pattern: new RegExp(`(?<![\\p{L}\\p{N}-])(?<!(?:New|Latin|South|North|Central|Gulf of|Sea of|Papua New|Equatorial) )(?:${names})(?![\\p{L}\\p{N}])(?! (?:Ocean|Sea)\\b)(?!-(?:administered|controlled|occupied|held))`, 'gu'),
  };
  return finder;
}

const US_GEORGIA = /\b(?:Atlanta|Savannah|governor|sheriff|US|U\.S\.|Republicans?|Democrats?)\b/;
const PERSON = new Set(['Jordan', 'Chad', 'Georgia']);
const TITLE = /^ (?:King|Queen|Prince|President|Prime|Valley|River|Dream|Army|Police|Parliament)\b/;

function mentions(text, directory) {
  const { byName, pattern } = finderFor(directory);
  return [...text.matchAll(pattern)].flatMap((m) => {
    const country = byName.get(m[0]);
    const after = text.slice(m.index + m[0].length);
    if (!country) return [];
    if (m[0] === 'Georgia' && US_GEORGIA.test(text)) return [];
    // "Jordan Peterson" and "Michael Jordan" are people.
    if (PERSON.has(m[0]) && ((/^ \p{Lu}\p{Ll}/u.test(after) && !TITLE.test(after)) || /\b(?:Michael|Jim|Lake) $/.test(text.slice(0, m.index)))) return [];
    return [{ country, word: m[0] }];
  });
}

/** Countries in the headline, then those only in the summary, each with the word that named it. */
export function countriesIn(title, summary, directory, limit = 6) {
  const found = new Map();
  for (const [text, from] of [[title, 'headline'], [summary ?? '', 'summary']]) {
    for (const m of mentions(text, directory)) if (!found.has(m.country.slug)) found.set(m.country.slug, { ...m, from });
  }
  return [...found.values()].slice(0, limit);
}
