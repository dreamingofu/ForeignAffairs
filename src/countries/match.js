// Country name matching. The world map search uses this too, so it carries no country content.

/** Lower case, without accents, and with one kind of apostrophe. */
export const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase();

const withoutArticle = (name) => fold(name).trim().replace(/^the\s+/, '');

/** Countries whose current name, former name or abbreviation matches, best match first. */
export function matchCountries(directory, query) {
  const wanted = withoutArticle(query);
  if (!wanted || wanted === 'the') return [];
  const rank = (country) => {
    const [name, ...aliases] = [country.name, ...country.aliases].map(withoutArticle);
    if (name === wanted || aliases.includes(wanted)) return 0;
    if (name.startsWith(wanted)) return 1;
    if (aliases.some((a) => a.startsWith(wanted))) return 2;
    return [name, ...aliases].some((n) => n.includes(` ${wanted}`) || n.includes(`-${wanted}`)) ? 3 : 9;
  };
  return directory.map((country) => ({ country, score: rank(country) })).filter((m) => m.score < 9)
    .sort((a, b) => a.score - b.score).map((m) => m.country);
}
