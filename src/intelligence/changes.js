// What changed: the selected window beside the one before it, reports since the last visit, and a timeline per situation.
// It counts coverage, not events. When either window may be incomplete it says so and gives no numbers.
import directory from '../countries/directory.json' with { type: 'json' };
import { countriesIn, countryForPlace } from '../context/actors.js';
import { toStories } from '../lib/coverage.js';
import { wholeWords } from '../lib/language.js';
import { buildIntelligence } from './analysis.js';
import { classifySignal } from './signals.js';

const HOUR = 3600e3;
const LATE = 2 * HOUR;
const MAX_RELATED = 8;
const LANES = ['conflict', 'risk', 'diplomacy'];

// Each reason that signals.js gives, with a topic to show and the subject that ties reports together.
const TOPICS = [
  [/airstrikes|missile strike|drone strike|shelling|military strike/, 'Strikes', 'armed'],
  [/ground offensive|armed clashes|armed action/, 'Fighting', 'armed'],
  [/deployment or movement/, 'Military activity', 'deployment'],
  [/sanctions/, 'Sanctions', 'sanctions'],
  [/chokepoint|shipping/, 'Shipping', 'shipping'],
  [/nuclear/, 'Nuclear', 'nuclear'],
  [/disputed/, 'Disputed claim', 'threat'],
  [/infrastructure/, 'Infrastructure', 'infrastructure'],
  [/rupture/, 'Diplomatic rupture', 'ties'],
  [/airspace|escalation|threat/, 'Security threat', 'threat'],
  [/diplomatic talks/, 'Talks', 'settlement'],
  [/ceasefire/, 'Ceasefire', 'settlement'],
  [/agreement/, 'Agreement', 'settlement'],
  [/Security Council/, 'Security Council', 'council'],
  [/./, 'Diplomacy', 'diplomacy'],
];
const topicOf = (reason) => TOPICS.find(([pattern]) => pattern.test(reason)).slice(1);
/** The subject shown for a reason, such as "Strikes". */
export const topicName = (reason) => topicOf(reason)[0];
export const topicNames = TOPICS.map(([, name]) => name);

const isTime = (value) => typeof value === 'number' && Number.isFinite(value);
/** A live report with an exact publication time up to now. */
const isDated = (item, now) => typeof item?.id === 'string' && item.id.startsWith('live-')
  && item.dateOnly !== true && isTime(item.publishedAt) && item.publishedAt <= now;

/* ---------- Comparison ---------- */

/** Why the two windows cannot be compared, or null when they can. */
function comparisonProblem(items, { now, hours, sources, archive, error }) {
  const end = now - hours * HOUR;
  const start = end - hours * HOUR;
  if (error) return 'The latest update failed, so earlier coverage cannot be compared.';
  if (!archive?.supported) return 'No archive is available to compare with earlier coverage.';
  if (archive.error) return 'The archive could not be read fully, so earlier coverage cannot be compared.';
  if (!isTime(archive.since) || archive.since > start) return `The archive does not yet cover the earlier ${hours} hours.`;
  if (!Array.isArray(sources) || !sources.length) return 'Source status is unknown, so coverage cannot be compared.';
  const down = sources.filter((s) => s.stale || s.error || !isTime(s.fetchedAt)).length;
  if (down) return `${down} ${down === 1 ? 'source is' : 'sources are'} not up to date, so coverage cannot be compared.`;

  const earlier = items.filter((item) => isDated(item, now) && item.publishedAt > start && item.publishedAt <= end);
  if (!earlier.length) return `No reports are held from the earlier ${hours} hours.`;
  // Reports first seen long after publication, and none seen at the time, leave open whether anything was recorded then.
  const recorded = items.some((item) => item.archivedAt > start && item.archivedAt <= end);
  if (!recorded && earlier.some((item) => item.archivedAt > end && item.archivedAt - item.publishedAt > LATE)) {
    return `The archive may have gaps in the earlier ${hours} hours, so coverage cannot be compared.`;
  }
  return null;
}

/* ---------- Timelines ---------- */

const samePlace = (a, b) => a === b || a.endsWith(`, ${b}`) || b.endsWith(`, ${a}`);
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * What ties a report to a situation. `others` are countries in the headline besides the place.
 * `central` says whether the place itself is what the report is about, not the sender of sanctions,
 * the venue of talks, or only the nationality of someone in the headline.
 */
function situationOf(item, reason) {
  const place = item.place?.name;
  if (typeof place !== 'string' || !place) return null;
  const [, subject] = topicOf(reason);
  const home = countryForPlace(place, directory)?.slug;
  const others = countriesIn(item.title, '', directory).map((c) => c.country.slug).filter((slug) => slug !== home);
  const name = escaped(place.split(', ').at(-1));
  let central = item.place.basis !== 'nationality';
  if (subject === 'sanctions') central &&= wholeWords(`(?:on|against|contra|a|sobre) ${name}`).test(item.title);
  else if (subject === 'settlement') {
    central &&= !place.includes(', ')
      && !wholeWords(`(?:talks|negotiations?|summit|meet\\p{L}*|conversaciones|negociaciones|cumbre)[^,;:]{0,40} (?:in|en) ${name}`).test(item.title);
  }
  return { place, subject, others, central };
}

function sameSituation(a, b) {
  if (a.subject !== b.subject || !samePlace(a.place, b.place)) return false;
  if (a.others.some((slug) => b.others.includes(slug))) return true;
  // Sanctions on one country belong together whoever imposes them. Otherwise different parties mean different matters.
  return a.central && b.central && (a.subject === 'sanctions' || !a.others.length || !b.others.length);
}

/** Finds the reports of a row's own group and the first report of each closely related group. */
function createTimelines(items) {
  const groupOf = (item) => item.group ?? item.id;
  const groups = new Map();
  for (const item of items) groups.set(groupOf(item), [...(groups.get(groupOf(item)) ?? []), item]);
  const known = new Map(); // Only reports at a place of some row are worth classifying.
  const situation = (item) => {
    if (!known.has(item)) {
      const reason = classifySignal(item.title, item.summary)?.reason;
      known.set(item, reason ? situationOf(item, reason) : null);
    }
    return known.get(item);
  };

  function related(row) {
    const own = situationOf(row.story, row.reason);
    if (!own) return [];
    const first = new Map();
    for (const item of items) {
      const group = groupOf(item);
      if (group === groupOf(row.story) || !item.place?.name || !samePlace(own.place, item.place.name)) continue;
      if (first.get(group)?.publishedAt <= item.publishedAt) continue;
      const other = situation(item);
      if (other && sameSituation(own, other)) first.set(group, item);
    }
    const distance = (item) => Math.abs(item.publishedAt - row.at);
    return [...first.values()].sort((a, b) => distance(a) - distance(b)).slice(0, MAX_RELATED);
  }

  return (row) => {
    // As one group, reissues of a page collapse the same way as in any other story.
    const group = 'timeline';
    const members = [row.story, ...(groups.get(groupOf(row.story)) ?? []), ...related(row)].map((item) => ({ ...item, group }));
    const [{ coverage }] = toStories([{ ...row.story, group }], members);
    return coverage.map(({ id, source, title, publishedAt }) => ({ id, source, title, at: publishedAt }))
      .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  };
}

/* ---------- Result ---------- */

/**
 * Compares coverage and lists every selected row, newest first.
 * `items` are the grouped live and archive reports, `archive` is the result of `takeArchive`, `error` is the load error,
 * `previousVisit` is a time in milliseconds or null, and `current` is the result of `buildIntelligence` for the same window.
 */
export function buildChanges(items, { now = Date.now(), hours = 24, sources = [], archive = null, previousVisit = null, error = null, current = null } = {}) {
  const list = Array.isArray(items) ? items : [];
  const nowValue = isTime(now) ? now : Date.now();
  const windowHours = [6, 24, 48].includes(hours) ? hours : 24; // The same windows as buildIntelligence.
  const start = nowValue - windowHours * HOUR;

  const reason = comparisonProblem(list, { now: nowValue, hours: windowHours, sources, archive, error });
  let previous = null;
  if (!reason) {
    const { total, lanes } = buildIntelligence(list, { now: start, hours: windowHours, sources });
    previous = { total, ...Object.fromEntries(LANES.map((lane) => [lane, lanes[lane].length])) };
  }

  const since = isTime(previousVisit) && previousVisit > 0 && previousVisit <= nowValue ? Math.max(previousVisit, start) : null;
  const { lanes } = current ?? buildIntelligence(list, { now: nowValue, hours: windowHours, sources });
  // The same sources that buildIntelligence leaves out.
  const down = new Set((Array.isArray(sources) ? sources : []).filter((s) => s.stale || s.fetchedAt === null).map((s) => s.id));
  const timelineOf = createTimelines(list.filter((item) => isDated(item, nowValue) && !item.stale && !down.has(item.source)));
  const entries = LANES.flatMap((lane) => lanes[lane].map((row) => ({
    row,
    lane,
    fresh: since !== null && row.at > since,
    topic: topicOf(row.reason)[0],
    timeline: timelineOf(row),
  }))).sort((a, b) => b.row.at - a.row.at || a.row.story.id.localeCompare(b.row.story.id));

  return { previous, reason, since, entries };
}
