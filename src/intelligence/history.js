// Briefings for past dates, rebuilt from the reports that are still kept. They are not saved copies of what the page showed.
// A date runs from midnight to midnight UTC, by publication time. Counts describe retained reports, not events.
import { groupCoverage } from '../lib/coverage.js';
import { buildIntelligence } from './analysis.js';
import { topicName, topicNames } from './changes.js';
import { buildDaily } from './daily.js';
import { assessEvidence } from './evidence.js';

const HOUR = 3600e3;
export const DAY = 24 * HOUR;
export const DAYS = 7; // As long as the server keeps reports.
const MAX_TOPICS = 8;
const QUIET = 6 * HOUR; // The feeds together usually bring new reports far more often, so a longer silence suggests a stop.
const isTime = (value) => typeof value === 'number' && Number.isFinite(value);
const list = (value) => (Array.isArray(value) ? value : []);

/** Every subject by the name it has in an address, such as "military-activity". */
const SUBJECTS = new Map(topicNames.map((name) => [name.toLowerCase().replaceAll(' ', '-'), name]));

export const dateOf = (start) => new Date(start).toISOString().slice(0, 10);
const inWords = (day) => new Date(day.start).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/* ---------- Dates ---------- */

/** The completed dates, newest first, each with its own reports. */
function splitDays(items, now) {
  const today = Math.floor(now / DAY) * DAY;
  const days = Array.from({ length: DAYS }, (_, i) => {
    const start = today - (i + 1) * DAY;
    return { date: dateOf(start), start, end: start + DAY, items: [] };
  });
  const seen = new Set();
  // The current feed wins over the archive, and ids settle the rest, so the order of the input does not matter.
  const ordered = items.filter((item) => typeof item?.id === 'string' && item.id.startsWith('live-') && typeof item.title === 'string'
    && item.dateOnly !== true && isTime(item.publishedAt) && item.publishedAt < today)
    .sort((a, b) => Boolean(a.archived) - Boolean(b.archived) || a.id.localeCompare(b.id));
  for (const item of ordered) {
    const day = days[Math.ceil((today - item.publishedAt) / DAY) - 1];
    if (!day || seen.has(item.id)) continue;
    seen.add(item.id);
    day.items.push(item);
  }
  return days;
}

/**
 * The stories of one date, with the screen and the lanes of the Intelligence page.
 * Groups are made again from this date alone. Otherwise a report of another date could split one story into two.
 * A source that is down now still published these reports, so its present state leaves none of them out.
 */
function readDay(day) {
  const stories = groupCoverage(day.items.map(({ stale, ...item }) => item));
  const options = { now: day.end - 1, hours: 24 }; // That window excludes its first millisecond, so it is exactly this date.
  const screened = day.items.length ? buildIntelligence(stories, options) : null;
  const subjects = new Map(); // The matching stories of each subject.
  for (const [lane, rows] of Object.entries(screened?.lanes ?? {})) {
    for (const row of rows) {
      const name = topicName(row.reason);
      subjects.set(name, [...(subjects.get(name) ?? []), { ...row, lane }]);
    }
  }
  return { ...day, stories, options, screened, subjects };
}

/* ---------- Gaps ---------- */

/** Whether nothing was first seen for hours. Reports still in a feed have no such time, so theirs of publication stands in. */
function wentQuiet({ start, end }, marks) {
  let last = start;
  for (const mark of marks) {
    if (mark <= start) continue;
    if (Math.min(mark, end) - last > QUIET) return true;
    if (mark >= end) return false;
    last = mark;
  }
  return end - last > QUIET;
}

/** Why reports of a date may be missing, or null when nothing suggests it. That is no proof that all are there. */
function gapOf(day, { sources, archive, marks }) {
  if (!archive?.supported) return 'no archive is available';
  if (archive.error) return 'the archive could not be read fully';
  if (!isTime(archive.since) || archive.since > day.start) return 'the archive does not reach back to the start of the date';
  if (!sources.length) return 'the state of the sources is unknown';
  // A later outage does not matter, because a feed read after the date has ended still held its last reports.
  const unread = sources.filter((s) => !isTime(s?.fetchedAt) || s.fetchedAt < day.end).length;
  if (unread) return `${unread} ${unread === 1 ? 'source has' : 'sources have'} not been read since the date ended`;
  return wentQuiet(day, marks) ? 'no report was first seen for more than six hours' : null;
}

/* ---------- Choice of dates ---------- */

function choose(days, day, compare) {
  const find = (date) => days.findIndex((d) => d.date === date);
  const wanted = find(compare);
  const first = (test) => days.findIndex((d, i) => i !== wanted && test(d));
  let primary = find(day);
  if (primary < 0) primary = [first((d) => d.screened?.total > 0), first((d) => d.screened), first(() => true)].find((i) => i >= 0);
  if (wanted >= 0 && wanted !== primary) return [primary, wanted];
  // The nearest older date with reports, then the nearest newer one, then any neighbour.
  const others = [...days.keys()].filter((i) => i !== primary)
    .sort((a, b) => (a < primary) - (b < primary) || Math.abs(a - primary) - Math.abs(b - primary));
  return [primary, others.find((i) => days[i].screened) ?? others[0]];
}

/* ---------- Result ---------- */

const isPartial = ({ screened, gap }) => !screened || gap !== null;

function edition({ date, stories, options, screened, gap }) {
  if (!screened) return { date, total: null, publishers: null, official: null, rows: [], partial: true };
  return { date, ...buildDaily(stories, { ...options, current: screened }), partial: gap !== null };
}

const marksOf = (items) => items.map((item) => item?.archivedAt ?? item?.publishedAt).filter(isTime).sort((a, b) => a - b);

/** The briefing of one completed UTC date with the reason for possible gaps. The server saves it when the date ends. */
export function buildEdition(items, { now, sources = [], archive = null, day }) {
  const held = list(items);
  const own = readDay(splitDays(held, now).find((d) => d.date === day));
  own.gap = gapOf(own, { sources, archive, marks: marksOf(held) });
  return { ...edition(own), gap: own.gap };
}

/** Matching stories of a subject on one date. Without retained reports it is null, which is not zero. */
const countOf = ({ screened, subjects }, name) => (screened ? subjects.get(name)?.length ?? 0 : null);

/** The subjects of the two chosen dates, and the chosen subject even if neither has it. */
function topicsOf(primary, secondary, chosen) {
  const names = new Set([...primary.subjects.keys(), ...secondary.subjects.keys()]);
  if (chosen) names.add(chosen);
  return [...names].map((name) => ({ name, primary: countOf(primary, name), secondary: countOf(secondary, name) }))
    .sort((a, b) => (b.primary + b.secondary) - (a.primary + a.secondary) || a.name.localeCompare(b.name))
    .filter(({ name }, i) => i < MAX_TOPICS || name === chosen);
}

/** The subjects with a retained story on any of the dates, and the chosen one. A story that runs past midnight counts on both dates. */
function subjectsOf(days, chosen) {
  return [...SUBJECTS].map(([id, name]) => ({ id, name, total: days.reduce((sum, day) => sum + (countOf(day, name) ?? 0), 0) }))
    .filter(({ name, total }) => total > 0 || name === chosen)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

/** One subject on every date, each with its count, its state and its stories, newest first. It gives no differences. */
function timelineOf(days, id, name) {
  return {
    id,
    name,
    days: days.map((day) => ({
      date: day.date,
      total: countOf(day, name),
      partial: isPartial(day),
      gap: day.gap,
      rows: [...(day.subjects.get(name) ?? [])].sort((a, b) => b.at - a.at || a.story.id.localeCompare(b.story.id))
        .map(({ story, at, lane, place, reason }) => ({ story, at, lane, place, reason, evidence: assessEvidence(story) })),
    })),
  };
}

function noteFor(pair, { error, comparable, outside }) {
  return [
    outside && 'Only the last seven completed UTC dates can be chosen, so another date is shown.',
    'Briefings of past dates are rebuilt from the headlines Meridian still keeps. They are not saved copies, and a publisher may have changed a headline since.',
    ...pair.map((day) => (!day.screened
      ? `No dated report from ${inWords(day)} is kept, which does not show that nothing happened.`
      : day.gap !== null && `Reports from ${inWords(day)} may be missing, because ${day.gap}.`)),
    error && 'The latest update failed, so the dates are not compared.',
    comparable ? 'The numbers count matching stories, not events, and unnoticed gaps are possible.' : 'The numbers count only what is kept, so a difference between the dates may come from missing reports.',
  ].filter(Boolean).join(' ');
}

/**
 * Rebuilds the briefings of two completed UTC dates, counts the matching stories of the last seven and follows one subject through them.
 * `items` are the grouped live and archive reports, `archive` is the result of `takeArchive` and `error` is the load error.
 * `day` and `compare` choose the dates as YYYY-MM-DD. Without a usable choice, `primary` is the newest date with matching
 * stories and `secondary` is the nearest older date with reports. Totals are null where no report is kept.
 * `subject` is the id of an entry in `subjects`. The `timeline` is null without a known one.
 */
export function buildHistory(items, { now = Date.now(), sources = [], archive = null, error = null, day, compare, subject } = {}) {
  const held = list(items);
  const days = splitDays(held, isTime(now) ? now : Date.now()).map(readDay);
  const pair = choose(days, day, compare).map((i) => days[i]);
  const marks = marksOf(held);
  for (const one of days) one.gap = gapOf(one, { sources: list(sources), archive, marks });

  const comparable = !error && pair.every((d) => d.screened && d.gap === null);
  const outside = [day, compare].some((date) => date !== undefined && date !== null && date !== '' && !days.some((d) => d.date === date));
  const [primary, secondary] = pair;
  const chosen = SUBJECTS.get(subject);
  return {
    days: days.map((d) => ({ date: d.date, total: d.screened ? d.screened.total : null, partial: isPartial(d) })),
    primary: edition(primary),
    secondary: edition(secondary),
    comparable,
    note: noteFor(pair, { error, comparable, outside }),
    topics: topicsOf(primary, secondary, chosen),
    subjects: subjectsOf(days, chosen),
    timeline: chosen ? timelineOf(days, subject, chosen) : null,
  };
}
