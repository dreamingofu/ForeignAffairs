// The daily briefing: at most five stories of the last 24 hours, spread over lanes, regions and crises.
// It ranks reports, not events. Counts cover every eligible story, not only the ones shown.
import { countriesIn, countryForPlace } from '../context/actors.js';
import { whyPoints } from '../context/why.js';
import directory from '../countries/directory.json' with { type: 'json' };
import { wholeWords } from '../lib/language.js';
import { describeWording } from '../lib/provenance.js';
import { buildIntelligence } from './analysis.js';
import { buildChanges } from './changes.js';
import { assessEvidence } from './evidence.js';
import { classifySignal } from './signals.js';

const HOUR = 3600e3;
const HOURS = 24;
const MAX_ROWS = 5;
const SEVERITY = { high: 18, medium: 12, low: 6 };
const isTime = (value) => typeof value === 'number' && Number.isFinite(value);

/* ---------- Selection ---------- */

/** Importance, breadth of sources and recency. Severity counts for less than breadth, because it favours reports of violence. */
const scoreOf = ({ row }, now) => (SEVERITY[row.story.severity] ?? SEVERITY.low)
  + Math.min(row.publishers + row.official, 4) * 14 // An official account is a source like any other.
  + (row.reason.startsWith('Headline') ? 14 : 0)
  + Math.max(0, 1 - (now - row.at) / (HOURS * HOUR)) * 16;

// A ministry that comments on a crisis elsewhere does not make it a separate matter.
const SPEAKS_FOR = { fcdo: 'united-kingdom', ofac: 'united-states' };

/** Where a story is set and which other countries its headline names. */
function settingOf({ row, timeline }) {
  const country = row.place && countryForPlace(row.place, directory);
  const home = country?.slug ?? row.place;
  const others = countriesIn(row.story.title, '', directory).map((c) => c.country.slug).filter((slug) => slug !== home && slug !== SPEAKS_FOR[row.story.source]);
  return { home, others, region: country?.region ?? null, reports: new Set(timeline.map((item) => item.id)) };
}

const SAME_CRISIS = 2;
/** 3 for one situation, 2 for one crisis, 1 for a country in common, 0 for separate matters. */
function overlap(a, b) {
  if ([...a.reports].some((id) => b.reports.has(id))) return 3;
  const [x, y] = [a, b].map(({ home, others }) => [home, ...others].filter(Boolean));
  const common = x.filter((slug) => y.includes(slug));
  if (common.length > 1) return 2;
  // Different parties at one place can be different matters, as when one country sanctions two others.
  if (a.home && a.home === b.home) return !a.others.length || !b.others.length ? 2 : 1;
  // A country that only acts elsewhere does not tie two crises together.
  return common.some((slug) => slug === a.home || slug === b.home) ? 1 : 0;
}

/**
 * Takes the best entry again and again. Separate matters always go first, however many lanes they share.
 * When only repeats of a crisis are left, a lane without any entry goes first, then the entry that overlaps least.
 * After that, each entry already taken from a lane or region lowers the score of the next one.
 */
function shortlist(entries, compareTies) {
  const left = [...entries].sort(compareTies);
  const taken = [];
  while (left.length && taken.length < MAX_ROWS) {
    const ranked = left.map((entry) => {
      const inLane = taken.filter((t) => t.lane === entry.lane).length;
      const inRegion = taken.filter((t) => entry.setting.region && t.setting.region === entry.setting.region).length;
      const shared = Math.max(0, ...taken.map((t) => overlap(t.setting, entry.setting)));
      return {
        entry,
        order: shared >= SAME_CRISIS && inLane ? shared + 2 : shared,
        score: entry.score - 35 * inLane - 8 * inRegion,
      };
    });
    const best = ranked.reduce((a, b) => (b.order < a.order || (b.order === a.order && b.score > a.score) ? b : a));
    taken.push(best.entry);
    left.splice(left.indexOf(best.entry), 1);
  }
  return taken;
}

/* ---------- Implication ---------- */

// The topics of changes.js, with the words of why.js that fit them. Threats, disputed claims and deployments have none:
// the texts on force and war describe what follows an attack, not a warning or a denial.
const TEXTS = {
  Strikes: ['strike'], Fighting: ['war', 'strike'], Sanctions: ['sanctions', 'tariffs'], Shipping: ['chokepoint'], Nuclear: ['nuclear'],
  Infrastructure: ['cyber'], 'Diplomatic rupture': ['diplomacy', 'treaty'], Talks: ['ceasefire', 'nuclear'], Ceasefire: ['ceasefire'],
  Agreement: ['ceasefire', 'nuclear', 'treaty'], 'Security Council': ['council'],
};
const CLAUSES = /[.;!?](?=\s|$)|,(?!\d)|\s[–—-]\s|(?<![\p{L}\d])(?:but|while|although|though|as|after|following|despite|amid|before|when|since|pero|mientras|aunque|tras|cuando|pese a)(?![\p{L}\d])/iu;
const IF = wholeWords('if|unless|si|a menos que');
const FORECAST = wholeWords([
  'could|may|might|would|will|(?:set|expected|likely|poised|ready|due|about|vow\\p{L}*|plan\\p{L}*|prepar\\p{L}*|threaten\\p{L}*|agree\\p{L}*|want\\p{L}*) to|plan(?:s|ned|ning)?|likely|expected|possible|potential|imminent|fail(?:s|ed)? to',
  'consider\\p{L}*|weigh(?:s|ed|ing)?|mull\\p{L}*|threat\\p{L}*|warn\\p{L}*|fear\\p{L}*|risks? of|propos\\p{L}*|call(?:s|ed|ing)? for|urg\\p{L}*|demand\\p{L}*',
  'to (?:impose|launch|strike|attack|invade|bomb|send|extend|expand|tighten|sever|cut|hold|resume|begin|start|sign)',
  'podr[íi]an?|impondr[áa]n?|lanzar[áa]n?|atacar[áa]n?|posibles?|amenaza\\p{L}*|advierte[n]?|teme[n]?|planea[n]?|prev[ée]n?',
].join('|'));
/** A blockade on land has nothing to do with ships. */
const AT_SEA = wholeWords('straits?|canal|sea|gulf|ships?|shipping|naval|navy|ports?|tankers?|vessels?|maritime|estrecho|mar|golfo|buques?|petroleros?|puertos?|mar[íi]tim[oa]');

/** Every text that the words of a clause support. `whyPoints` gives two at a time, so words already used are taken out. */
function allPoints(clause) {
  const points = [];
  for (let text = clause; ;) {
    const found = whyPoints({ title: text });
    if (!found.length) return points;
    points.push(...found);
    for (const { word } of found) text = text.replaceAll(word, '…');
  }
}

const isDisputed = (title, summary = '') => describeWording(title, summary).some((cue) => cue.kind === 'disputed');

/** One conditional consequence of what the story reports, or null when its wording does not clearly support one. */
function pointFor({ row, topic }, evidence) {
  const { title, summary } = row.story;
  const from = row.reason.startsWith('Headline') ? 'headline' : 'summary';
  const text = (from === 'headline' ? title : summary) ?? '';
  // What one account denies is not explained as if it had happened.
  if (evidence.items.some((item) => isDisputed(item.title) || item.flags.includes('Opposing claim'))) return null;
  if (from === 'summary' && isDisputed('', summary)) return null;
  if (IF.test(text)) return null;

  const named = countriesIn(title, '', directory).map((c) => c.country.slug);
  const signal = row.reason.replace(/^\S+ /, '');
  for (const clause of text.split(CLAUSES)) {
    // The words must come from the clause that gave the story its reason.
    if (classifySignal(clause)?.reason.replace(/^\S+ /, '') !== signal) continue;
    if (topic !== 'Security Council' && FORECAST.test(clause.replace(/(?<!\p{L})May(?!\p{L})/gu, ' '))) continue;
    if (from === 'summary' && !countriesIn(clause, '', directory).some((c) => named.includes(c.country.slug))) continue;
    const points = allPoints(clause);
    const point = (TEXTS[topic] ?? []).map((id) => points.find((p) => p.id === id)).find(Boolean);
    if (point && (point.id !== 'chokepoint' || AT_SEA.test(clause))) return { text: point.text, watch: point.watch, from, word: point.word };
  }
  return null;
}

/* ---------- Demo ---------- */

/** Invented examples from different subjects and regions. They have no sources to count or assess. */
function demoDaily(items) {
  const examples = items.filter((item) => typeof item?.id === 'string' && !item.id.startsWith('live-') && isTime(item.publishedAt));
  const entries = examples.map((story) => ({
    story, lane: story.topic, score: SEVERITY[story.severity] ?? 0, setting: settingOf({ row: { story, place: story.place?.name ?? null }, timeline: [] }),
  }));
  const rows = shortlist(entries, (a, b) => b.story.publishedAt - a.story.publishedAt || a.story.id.localeCompare(b.story.id)).map(({ story }) => {
    const [point] = whyPoints({ title: story.title });
    return {
      story, at: story.publishedAt, lane: 'demo', place: story.place?.name ?? null, reason: 'Illustrative example, not a news report',
      point: point ? { text: point.text, watch: point.watch, from: point.from, word: point.word } : null, evidence: null,
    };
  });
  return { total: examples.length, publishers: 0, official: 0, rows };
}

/* ---------- Result ---------- */

/**
 * `items` are the grouped live and archive reports, or the demo stories when `demo` is set.
 * `total`, `publishers` and `official` describe all eligible stories. `rows` holds at most five, in order of selection.
 * `current` is the result of `buildIntelligence` for the same items and 24 hours, if the caller already has it.
 */
export function buildDaily(items, { now = Date.now(), sources = [], demo = false, current = null } = {}) {
  const list = Array.isArray(items) ? items : [];
  if (demo) return demoDaily(list);
  const at = isTime(now) ? now : Date.now();
  const options = { now: at, hours: HOURS, sources };
  const screened = current ?? buildIntelligence(list, options);
  if (!screened.total) return { total: 0, publishers: 0, official: 0, rows: [] };

  // buildChanges knows the topic of each story and which reports belong to one situation.
  const entries = buildChanges(list, { ...options, current: screened }).entries
    .map((entry) => ({ ...entry, setting: settingOf(entry), score: scoreOf(entry, at) }));
  const rows = shortlist(entries, (a, b) => b.row.at - a.row.at || a.row.story.id.localeCompare(b.row.story.id)).map((entry) => {
    const { row, lane } = entry;
    const evidence = assessEvidence(row.story);
    return { story: row.story, at: row.at, lane, place: row.place, reason: row.reason, point: pointFor(entry, evidence), evidence };
  });
  return { total: screened.total, publishers: screened.publishers, official: screened.official, rows };
}
