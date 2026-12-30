// Finds place names in text. Shared by the location estimate and the list of countries in a story.

/** Longer names that hold a country's name but mean something else. */
const LOOKALIKES = ['New Mexico', 'Gulf of Mexico', 'Latin America', 'South America', 'Central America', 'North America', 'Latin American', 'South American', 'Central American', 'North American',
  'African American', 'African Americans', 'Native American', 'Native Americans', 'Bank of America', 'Voice of America', 'Indian Ocean', 'Sea of Japan', 'New England', 'New South Wales', 'American Samoa',
  'Washington Post', 'New York Times', 'Times of India', 'Jerusalem Post', 'Nuevo México', 'Golfo de México', 'América Latina', 'América del Sur', 'América Central', 'Nueva Inglaterra'];
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One pattern for all names. The longest wins, so "South Sudan" is not also Sudan. */
export function namePattern(names) {
  const all = [...new Set([...names, ...LOOKALIKES])].sort((a, b) => b.length - a.length).map(escapeRegExp);
  return new RegExp(`(?<![\\p{L}\\p{N}-])(?<!(?:New|Latin|South|North|Central|Gulf of|Sea of|Papua New|Equatorial) )(?:${all.join('|')})(?![\\p{L}\\p{N}])(?! (?:Ocean|Sea)\\b)(?!-(?:administered|controlled|occupied|held))`, 'gu');
}

const US_GEORGIA = /\b(?:Atlanta|Savannah|governor|sheriff|US|U\.S\.|Republicans?|Democrats?)(?!\w)/;
const PERSON = new Set(['Jordan', 'Chad', 'Georgia']);
const TITLE = /^ (?:King|Queen|Prince|President|Prime|Valley|River|Dream|Army|Police|Parliament)\b/;

/** "Jordan Peterson" and "Michael Jordan" are people, and Georgia is also a US state. */
export function meansSomethingElse(word, text, at) {
  if (word === 'Georgia' && US_GEORGIA.test(text)) return true;
  const after = text.slice(at + word.length);
  return PERSON.has(word) && ((/^ \p{Lu}\p{Ll}/u.test(after) && !TITLE.test(after)) || /\b(?:Michael|Jim|Lake) $/.test(text.slice(0, at)));
}

const short = (label) => label.replace(/^United States$/, 'US');
/** Same label, or a city or state and its own country ("Kyiv, Ukraine" and "Ukraine"). */
export const samePlace = (a, b) => short(a) === short(b) || a.endsWith(`, ${short(b)}`) || b.endsWith(`, ${short(a)}`);
export const sameCountry = (a, b) => short(a.split(', ').at(-1)) === short(b.split(', ').at(-1));
