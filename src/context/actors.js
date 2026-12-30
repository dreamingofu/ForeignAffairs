// Which countries a story names. A name in the text is all this shows: not a role, and not a side.
import { places } from '../data/gazetteer.js';
import { isSpanish } from '../lib/language.js';
import { meansSomethingElse, namePattern } from '../lib/names.js';

/** Map labels that have no country page of their own, or that more than one country claims. */
export const UNMAPPED = new Set(['European Union', 'Strait of Hormuz', 'Red Sea', 'Crimea', 'Himalayas', 'Kashmir', 'Antarctica', 'Hong Kong', 'Jerusalem', 'Black Sea', 'Baltic Sea', 'South China Sea', 'Taiwan Strait']);
const RENAMED = { US: 'united-states', 'DR Congo': 'democratic-republic-of-the-congo', 'Ivory Coast': 'cote-divoire', Greenland: 'denmark' };

/** "Kyiv, Ukraine" and "Texas, US" belong to the country after the comma. */
export function countryForPlace(label, directory) {
  if (UNMAPPED.has(label)) return null;
  const name = label.split(', ').at(-1);
  return directory.find((c) => c.slug === RENAMED[name] || c.name === name || c.aliases.includes(name)) ?? null;
}

// Names that usually mean something else in a sentence, or that belong to a past state.
const UNSAFE = new Set(['America', 'Congo', 'Macedonia', 'Wales', 'CAR', 'ROC', 'RSA', 'FSM', 'PNG', 'Guinea', 'Soviet Union', 'USSR', 'Gold Coast', 'Siam', 'Persia', 'Malaya']);

const finders = { en: null, es: null };
function finderFor(directory, language) {
  if (finders[language]?.directory === directory) return finders[language];
  const byName = new Map();
  // Listed without a page, so that "Hong Kong" or "Strait of Hormuz" is not cut into something else.
  for (const place of places) for (const name of [...place.names, ...(language === 'es' ? place.es : [])]) byName.set(name, countryForPlace(place.label, directory));
  for (const name of ['Palestinian', 'Palestinians']) byName.set(name, countryForPlace('West Bank', directory));
  for (const c of directory) for (const name of [c.name.replace(/^The /, ''), ...c.aliases]) if (!UNSAFE.has(name) || name === c.name) byName.set(name, c);
  finders[language] = { directory, byName, pattern: namePattern(byName.keys()) };
  return finders[language];
}

function mentions(text, directory, language) {
  const { byName, pattern } = finderFor(directory, language);
  return [...text.matchAll(pattern)].flatMap((m) => {
    const country = byName.get(m[0]);
    return country && !meansSomethingElse(m[0], text, m.index) ? [{ country, word: m[0] }] : [];
  });
}

/** Countries in the headline, then those only in the summary, each with the word that named it. */
export function countriesIn(title, summary, directory, limit = 6) {
  const found = new Map();
  const language = isSpanish(`${title} ${summary ?? ''}`) ? 'es' : 'en';
  for (const [text, from] of [[title, 'headline'], [summary ?? '', 'summary']]) {
    for (const m of mentions(text, directory, language)) if (!found.has(m.country.slug)) found.set(m.country.slug, { ...m, from });
  }
  return [...found.values()].slice(0, limit);
}
