// Describes who reports a story and how their wording compares, for a reader who wants to check it.
// It never says whether a report is true, and treats independence between sources as unknown.
import { byline, publisherOf, safeLink, sourceName, sourceRole, sources } from '../data/sources.js';
import { toStories } from '../lib/coverage.js';
import { eventTime } from '../lib/events.js';
import { wholeWords } from '../lib/language.js';
import { compareCoverage, describeWording } from '../lib/provenance.js';

/* ---------- Words ---------- */

const NUMBERS = new Map(Object.entries({
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
}));
const NUMBER = `\\d[\\d,]*|${[...NUMBERS.keys()].join('|')}`;
const toNumber = (word) => NUMBERS.get(word.toLowerCase()) ?? Number(word.replace(/,/g, ''));

const NEGATION = wholeWords('not|no|never|without|\\p{L}+n[’\']t|nunca|ning[úu]n[oa]?|sin', 'gi');
const FILLER = new Set(`a an the and or of in on at to for from by with over as is are was were be been has have had its it
  el la los las un una de del al en por para con y e o se su sus es son fue ha han`.split(/\s+/));

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PREFIX = /^(?:live|breaking|replay|watch|video|updated?|en vivo|en directo|[úu]ltima hora)\s*[:–—-]\s*/iu;
const SUFFIX = new RegExp(`\\s*[|–—-]\\s*(?:${[...sources.map((s) => s.name), 'BBC', 'Reuters', 'AFP', 'AP'].map(escaped).join('|')})\\s*$`, 'iu');
const stem = (word) => (word.length > 4 && !NUMBERS.has(word) ? word.replace(/(ings?|ed|es|s|e)$/, '') : word);
/** The words that carry a headline, in order. Endings, accents and labels such as "Live" are left out. */
const tokens = (text) => (text.replace(PREFIX, '').replace(SUFFIX, '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']s(?![\p{L}\d])/gu, '')
  .toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((w) => !FILLER.has(w)).map(stem);
const negations = (text) => text.match(NEGATION)?.length ?? 0;
const unique = (values) => [...new Set(values)];
const shared = (a, b) => a.filter((t) => b.includes(t));

/* ---------- Repeated headlines ---------- */

const MIN_WORDS = 5;
const MIN_KEPT = 0.8;

const isWithin = (short, long) => {
  let at = 0;
  for (const word of long) if (word === short[at]) at += 1;
  return at === short.length;
};
const figuresIn = (words) => words.filter((w) => /^\d/.test(w) || NUMBERS.has(w)).join();

/** The same words in the same order. One headline may add a few, but a replaced word can change the meaning. */
function sameHeadline(a, b) {
  const [short, long] = [tokens(a), tokens(b)].sort((x, y) => x.length - y.length);
  if (!short.length) return false;
  if (short.join(' ') === long.join(' ')) return true;
  return short.length >= MIN_WORDS && short.length / long.length >= MIN_KEPT && isWithin(short, long)
    && figuresIn(short) === figuresIn(long) && negations(a) === negations(b)
    && !STANCES.some(({ yes, no }) => [yes, no].some((p) => p.test(a) !== p.test(b)));
}

/* ---------- Agency credits ---------- */

const AGENCIES = { Reuters: 'Reuters', AFP: 'AFP|Agence France-Presse', AP: 'AP|Associated Press', EFE: 'EFE', dpa: 'dpa' };
// Only where the text names the agency as its source. An agency can also be what the story is about.
const CREDITS = Object.entries(AGENCIES).map(([name, names]) => ({
  name,
  pattern: new RegExp(`\\((?:${names})\\)|(?<![\\p{L}\\d])(?:[Aa]ccording to|told|[Rr]eported by|cited by|seg[úu]n) (?:the )?(?:${names})(?![\\p{L}\\d])(?! (?:journalists?|reporters?|staff|crew))`, 'u'),
}));
const creditsOf = (item) => CREDITS.filter(({ pattern }) => pattern.test(`${item.title} ${item.summary ?? ''}`)).map(({ name }) => name);

/* ---------- Figures ---------- */

const INJURED = [
  wholeWords(`(?:injur(?:es|ed|ing)|wound(?:s|ed|ing)) (?:(?:at least|more than|over|nearly|about|around|some) )?(${NUMBER})`),
  wholeWords(`(${NUMBER}) (?:people |others |civilians |children |personas )?(?:injured|wounded|hurt|herid[oa]s)`),
];
const BOUNDS = [
  { words: 'no (?:fewer|less) than|at least|more than|over|al menos|m[áa]s de', range: (n) => [n, Infinity] },
  { words: 'no more than|up to|as many as|fewer than|less than|hasta|menos de', range: (n) => [0, n] },
  { words: 'nearly|almost|about|around|some|unos|unas|cerca de|casi', range: (n) => [n * 0.75, n * 1.25] },
].map(({ words, range }) => ({ exactly: new RegExp(`^(?:${words})$`, 'iu'), words, range }));
// One pattern, so that "no more than" is not read as "more than".
const QUALIFIED = wholeWords(`(${BOUNDS.map(({ words }) => words).join('|')}) (?:${NUMBER})`, 'gi');
const FIGURES = [
  { name: 'Death', flag: 'Deaths', read: (title) => compareCoverage({ title }).tolls[0]?.count ?? null },
  { name: 'Injury', flag: 'Injuries', read: (title) => { const m = INJURED.map((p) => title.match(p)).find(Boolean); return m ? toNumber(m[1]) : null; } },
];

/** A count with its own qualifier, such as "at least". One beside another number changes nothing here. */
function figureIn(title, read) {
  const value = read(title);
  if (value === null) return null;
  for (const match of title.matchAll(QUALIFIED)) {
    const rest = title.slice(0, match.index) + title.slice(match.index + match[0].length);
    if (read(rest) === value) continue; // The count is still there, so it is not the qualified number.
    return { value, text: `${match[1].toLowerCase()} ${value}`, range: BOUNDS.find(({ exactly }) => exactly.test(match[1])).range(value) };
  }
  return { value, text: String(value), range: [value, value] };
}

/** Headline counts only: a summary often gives the toll of a whole war. Each publisher's newest count stands for it. */
function differingFigures(items, read) {
  const counts = new Map();
  for (const item of items) {
    const figure = figureIn(item.title, read);
    if (figure && !counts.has(publisherOf(item.source))) counts.set(publisherOf(item.source), { item, ...figure });
  }
  const list = [...counts.values()];
  return list.filter((a) => list.some((b) => a.range[1] < b.range[0] || b.range[1] < a.range[0]));
}

/* ---------- Opposing claims ---------- */

const STANCES = [
  { yes: 'confirms?|confirmed|admits?|admitted|acknowledges?|acknowledged|confirma[n]?|reconoce[n]?', no: 'deny|denies|denied|refutes?|refuted|niega[n]?|desmiente[n]?' },
  { yes: 'accepts?|accepted|approves?|approved|agrees to|agreed to|acepta[n]?|aprueba[n]?', no: 'rejects?|rejected|refuses?|refused|rechaza[n]?' },
].map(({ yes, no }) => ({ yes: wholeWords(yes), no: wholeWords(no) }));
const DENIES = STANCES[0].no;
/** The shared wording rules know that "denied entry" disputes nothing. */
const isDenial = (title) => describeWording(title).some((f) => f.kind === 'disputed' && DENIES.test(f.cue));
const ASSERTS = wholeWords('says?|said|claims?|claimed|alleges?|alleged|accuses?|accused|blames?|blamed|dice[n]?|afirma[n]?|acusa[n]?');

/** Who speaks, and about what. Null when the verb is missing or negated. */
function statement(title, verb) {
  const match = title.match(verb);
  if (!match) return null;
  const who = title.slice(0, match.index);
  return negations(who) ? null : { who: tokens(who), what: tokens(title.slice(match.index + match[0].length)) };
}

// Many parties have a government or officials, so these words do not show who is meant.
const ROLES = new Set(tokens(`official officials government ministry minister ministers foreign defence defense interior prime president presidential leader leaders leadership
  army military forces police court parliament spokesman spokeswoman spokesperson chief group party state country authorities senior top new
  gobierno ministerio ministro presidente ejército policía portavoz autoridades oficiales`));
const party = (who) => unique(who.filter((t) => !ROLES.has(t)));

const mostlyShared = (a, b) => shared(a, b).length > Math.min(a.length, b.length) / 2;

/** Named by the same words. "US" and "US-backed militia" are different parties. */
function sameParty(a, b) {
  const [x, y] = [party(a), party(b)];
  return x.length > 0 && x.length === y.length && shared(x, y).length === x.length;
}
/** One party gives opposite answers on the same matter. */
const flips = (a, b) => STANCES.some(({ yes, no }) => {
  const [accepts, refuses] = [statement(a, yes), statement(b, no)];
  return accepts && refuses && !no.test(a) && !yes.test(b)
    && sameParty(accepts.who, refuses.who) && mostlyShared(accepts.what, refuses.what);
});
/** One party denies what another says that it did. */
function denies(a, b) {
  const [denial, charge] = [statement(a, DENIES), statement(b, ASSERTS)];
  if (!denial || !charge || !isDenial(a) || DENIES.test(b) || negations(b)) return false;
  const [denier, accuser] = [party(denial.who), party(charge.who)];
  if (!denier.length || !accuser.length || shared(denier, accuser).length) return false;
  const matter = charge.what.filter((t) => !denier.includes(t) && !ROLES.has(t));
  return denier.every((t) => charge.what.includes(t)) && shared(denial.what, matter).length > 0;
}
/** The same headline, except that one says "not". */
function negates(a, b) {
  if (negations(a) + negations(b) !== 1) return false;
  const [x, y] = [a, b].map((t) => tokens(t.replace(NEGATION, ' ')));
  return x.length >= MIN_WORDS && x.join(' ') === y.join(' ');
}
const opposes = (a, b) => [[a, b], [b, a]].some(([x, y]) => flips(x, y) || denies(x, y)) || negates(a, b);

/* ---------- Assessment ---------- */

const list = new Intl.ListFormat('en', { type: 'conjunction' });
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const pairsOf = (items) => items.flatMap((a, i) => items.slice(i + 1).map((b) => [a, b]));

/** The story's articles, newest first, once per page. */
function originals(story) {
  const { coverage, ...own } = story ?? {};
  const pool = [...(Array.isArray(coverage) ? coverage : []), own].filter((c) => c && typeof c.title === 'string' && c.title.trim());
  if (!pool.length) return [];
  const grouped = pool.map((c) => ({ ...c, group: 'story' }));
  return toStories(grouped.slice(0, 1), grouped)[0].coverage;
}

/** Whether every publisher article belongs to one set of matching headlines. */
function allMatch(items, matches) {
  const reached = new Set(items.slice(0, 1));
  for (const item of reached) for (const other of items) if (!reached.has(other) && matches(item, other)) reached.add(other);
  return reached.size === items.length;
}

function describeSources({ news, official, publishers, repeated, agency }) {
  const names = unique(news.map((c) => byline(publisherOf(c.source))));
  const institutions = unique(official.map((c) => byline(c.source)));
  if (!publishers) {
    return {
      label: 'Official source only',
      summary: `Only ${list.format(institutions)} ${institutions.length === 1 ? 'reports this, and gives its own account' : 'report this, and each gives its own account'}. No news publisher is in this group.`,
    };
  }
  const [label, text] = publishers === 1
    ? ['Single publisher', `Only ${names[0]} reports this among the news publishers collected here.${news.length > 1 ? ` Its ${news.length} articles count as one publisher.` : ''}`]
    : allMatch(news, (a, b) => sameHeadline(a.title, b.title))
      ? ['Repeated headline', `${publishers} publishers use the same or nearly the same headline, so they may rely on one shared text.`]
      : news.some((c) => repeated.has(c))
        ? ['Partly repeated headlines', `${publishers} publishers report this, but some headlines repeat another source and may rely on one shared text.`]
        : agency
          ? ['Shared agency credit', `${publishers} publishers word their headlines differently, but all credit ${agency} and may rely on one report.`]
          : ['Differently worded reports', `${publishers} publishers word their headlines differently.`];
  return {
    label: institutions.length ? `${label} plus official ${institutions.length === 1 ? 'source' : 'sources'}` : label,
    summary: [
      text,
      institutions.length > 0 && `${list.format(institutions)} ${institutions.length === 1 ? 'gives its' : 'give their'} own account.`,
      publishers + institutions.length > 1 ? 'Whether these sources worked independently is unknown.' : 'That does not show whether the report is accurate.',
    ].filter(Boolean).join(' '),
  };
}

/** Who reports a story, what to be careful about, and the original articles to check. */
export function assessEvidence(story) {
  const items = originals(story);
  if (!items.length) return { label: 'No source information', summary: 'No original article is available for this story.', warnings: [], publishers: 0, official: 0, repeated: false, items: [] };

  const comparison = compareCoverage({ coverage: items });
  const news = items.filter((c) => !sourceRole(c.source));
  const official = items.filter((c) => sourceRole(c.source));
  const flags = new Map(items.map((c, i) => [c, comparison.items[i].flags.map((f) => f.label)]));
  const flag = (item, text) => { if (!flags.get(item).includes(text)) flags.get(item).push(text); };
  const warnings = [];

  const repeats = pairsOf(items).filter(([a, b]) => publisherOf(a.source) !== publisherOf(b.source) && sameHeadline(a.title, b.title));
  const repeated = new Set(repeats.flat());
  if (repeats.some(([a, b]) => Boolean(sourceRole(a.source)) !== Boolean(sourceRole(b.source)))) warnings.push('A publisher headline repeats an official one.');

  const credits = new Map(items.map((c) => [c, creditsOf(c)]));
  let agency = null;
  for (const name of Object.keys(AGENCIES)) {
    const crediting = items.filter((c) => credits.get(c).includes(name));
    crediting.forEach((c) => flag(c, `Credits ${name}`));
    const by = unique(crediting.filter((c) => news.includes(c)).map((c) => publisherOf(c.source)));
    if (by.length < 2) continue;
    if (by.length === comparison.publisherCount) agency ??= name;
    warnings.push(`${by.length} publishers credit ${name}.`);
  }

  const disputes = comparison.items.flatMap((c) => c.flags.filter((f) => f.kind === 'disputed').map((f) => `“${f.cue}” (${sourceName(c.source)})`));
  if (disputes.length) warnings.push(`Disputed wording appears in ${plural(disputes.length, 'article')}, such as ${disputes[0]}.`);

  for (const { name, flag: label, read } of FIGURES) {
    const differing = differingFigures(items, read);
    if (!differing.length) continue;
    differing.forEach(({ item, text }) => flag(item, `${label} reported ${text}`));
    const values = [...differing].sort((a, b) => a.value - b.value).map(({ item, text }) => `${text} (${sourceName(item.source)})`);
    warnings.push(`${name} counts differ, with ${list.format(values)}. Counts can change as reports are updated.`);
  }

  const opposed = unique(pairsOf(items).filter(([a, b]) => opposes(a.title, b.title)).flat());
  if (opposed.length) {
    opposed.forEach((c) => flag(c, 'Opposing claim'));
    warnings.push(`Headlines make opposing claims (${list.format(unique(opposed.map((c) => sourceName(c.source))))}).`);
  }

  return {
    ...describeSources({ news, official, publishers: comparison.publisherCount, repeated, agency }),
    warnings,
    publishers: comparison.publisherCount,
    official: comparison.officialCount,
    repeated: repeated.size > 0,
    items: items.map((c) => ({
      id: c.id,
      source: c.source,
      title: c.title,
      link: safeLink(c.link, c.source),
      at: c.dateOnly ? null : eventTime(c),
      official: Boolean(sourceRole(c.source)),
      repeated: repeated.has(c),
      flags: flags.get(c),
    })),
  };
}
