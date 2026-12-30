// Briefings for past dates, rebuilt from the reports that are still kept. They are not saved copies of what the page showed.
// A date runs from midnight to midnight UTC, by publication time. Counts describe retained reports, not events.
import { groupCoverage } from '../lib/coverage.js';
import { buildIntelligence } from './analysis.js';
import { topicName } from './changes.js';
import { buildDaily } from './daily.js';

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const DAYS = 7; // As long as the server keeps reports.
const MAX_TOPICS = 8;
const QUIET = 6 * HOUR; // The feeds together usually bring new reports far more often, so a longer silence suggests a stop.
const isTime = (value) => typeof value === 'number' && Number.isFinite(value);
const list = (value) => (Array.isArray(value) ? value : []);

const dateOf = (start) => new Date(start).toISOString().slice(0, 10);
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
  return { ...day, stories, options, screened: day.items.length ? buildIntelligence(stories, options) : null };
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

function edition({ date, stories, options, screened, gap }) {
  if (!screened) return { date, total: null, publishers: null, official: null, rows: [], partial: true };
  return { date, ...buildDaily(stories, { ...options, current: screened }), partial: gap !== null };
}

/** Matching stories per subject. A date without retained reports has null, which is not zero. */
function topicsOf(primary, secondary) {
  const [here, there] = [primary, secondary].map(({ screened }) => {
    const counts = new Map();
    for (const row of screened ? Object.values(screened.lanes).flat() : []) counts.set(topicName(row.reason), (counts.get(topicName(row.reason)) ?? 0) + 1);
    return { counts, of: (name) => (screened ? counts.get(name) ?? 0 : null) };
  });
  return [...new Set([...here.counts.keys(), ...there.counts.keys()])]
    .map((name) => ({ name, primary: here.of(name), secondary: there.of(name) }))
    .sort((a, b) => (b.primary + b.secondary) - (a.primary + a.secondary) || a.name.localeCompare(b.name))
    .slice(0, MAX_TOPICS);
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
 * Rebuilds the briefings of two completed UTC dates and counts the matching stories of the last seven.
 * `items` are the grouped live and archive reports, `archive` is the result of `takeArchive` and `error` is the load error.
 * `day` and `compare` choose the dates as YYYY-MM-DD. Without a usable choice, `primary` is the newest date with matching
 * stories and `secondary` is the nearest older date with reports. Totals are null where no report is kept.
 */
export function buildHistory(items, { now = Date.now(), sources = [], archive = null, error = null, day, compare } = {}) {
  const held = list(items);
  const days = splitDays(held, isTime(now) ? now : Date.now()).map(readDay);
  const pair = choose(days, day, compare).map((i) => days[i]);
  const marks = held.map((item) => item?.archivedAt ?? item?.publishedAt).filter(isTime).sort((a, b) => a - b);
  for (const chosen of pair) chosen.gap = gapOf(chosen, { sources: list(sources), archive, marks });

  const comparable = !error && pair.every((d) => d.screened && d.gap === null);
  const outside = [day, compare].some((date) => date !== undefined && date !== null && date !== '' && !days.some((d) => d.date === date));
  const [primary, secondary] = pair;
  return {
    days: days.map(({ date, screened }) => ({ date, total: screened ? screened.total : null })),
    primary: edition(primary),
    secondary: edition(secondary),
    comparable,
    note: noteFor(pair, { error, comparable, outside }),
    topics: topicsOf(primary, secondary),
  };
}
