// Your briefing: the Watchlist's Daily selection, set against the reader's last visit to it.
import directory from '../countries/directory.json' with { type: 'json' };
import { assessEvidence } from '../intelligence/evidence.js';
import { SUBJECTS } from '../layers/lib.js';
import { eventTime } from '../lib/events.js';
import { dailyBriefing } from './briefing.js';
import { pageToken } from './engine.js';
import { withStaleSources } from './state.js';

export const PERSONAL_VISIT_KEY = 'meridian-personal-visit';
const MAX_HELD = 1500;
const HALF_DAY = 12 * 3600e3;
const countryNames = new Map(directory.map((c) => [c.slug, c.name]));

/** The names of what the reader follows, or null if that is nothing. */
export function interestsOf(prefs) {
  const countries = (prefs?.countries ?? []).map((slug) => countryNames.get(slug)).filter(Boolean);
  const subjects = (prefs?.subjects ?? []).map((key) => SUBJECTS[key]?.label).filter(Boolean);
  return countries.length || subjects.length ? { countries, subjects } : null;
}

const tokenOf = (item) => (item?.link ? pageToken(item.source, item.link) : null);

/** The earliest time an item can stand for. A date alone is given as noon, so such a report can be from any time that day. */
function earliest(item) {
  const at = eventTime(item);
  return at !== null && item.dateOnly ? at - HALF_DAY : at;
}

/**
 * Digests of the pages held at `now`, newest first. They cover every report, not only matches, so that a later change of
 * interests cannot make an old page look new. A report dated after `now` is not shown yet, so it does not count as held.
 */
export function heldPages(items, now) {
  const dated = items.filter((item) => item?.link && (earliest(item) ?? now) <= now).sort((a, b) => (eventTime(b) ?? 0) - (eventTime(a) ?? 0));
  return [...new Set(dated.map(tokenOf).filter(Boolean))].slice(0, MAX_HELD);
}

/** Finds every report held on a story, also those that have left its 24 hours. */
function createMembers(items) {
  const groupOf = new Map(items.map((item) => [item.id, item.group ?? item.id]));
  const groups = new Map();
  for (const item of items) {
    const group = groupOf.get(item.id);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(item);
  }
  return (story) => {
    const ids = [story.id, ...(story.coverage ?? []).map((c) => c.id), ...(story.aliases ?? [])];
    return [...new Set(ids.map((id) => groupOf.get(id)))].flatMap((group) => groups.get(group) ?? []);
  };
}

/**
 * What happened to a story since the last visit. "new" means that none of its reports is older, "more" that reports
 * on other pages were added, and "again" that only the time of a known page moved. Otherwise null.
 */
function changeOf(story, members, { previous, held }) {
  const wasHeld = (item) => Boolean(held?.has(tokenOf(item)));
  const known = members.some((item) => wasHeld(item) || (earliest(item) ?? Infinity) <= previous);
  const older = new Set(members.filter((item) => eventTime(item) !== null && eventTime(item) <= previous).map(tokenOf));
  const recent = (story.coverage ?? [story]).filter((item) => !item.dateOnly && eventTime(item) > previous);
  const added = recent.filter((item) => !wasHeld(item) && !older.has(tokenOf(item))).length;
  return { change: !known ? 'new' : added > 0 ? 'more' : recent.length > 0 ? 'again' : null, added };
}

/**
 * `items` is the grouped list of current and archived reports, `visit` comes from visits.js.
 * Rows are in the order of the Watchlist's Daily selection, followed by the other matches, newest first.
 */
export function buildPersonal(items, { prefs, sources = [], visit = null, now = Date.now() }) {
  const { rows, matched, total, publishers } = dailyBriefing(withStaleSources(items, sources), prefs, now);
  const selected = new Set(rows.map((row) => row.story.id));
  const membersOf = createMembers(items);
  const returning = visit?.status === 'returning';
  const all = [...rows, ...matched.filter((row) => !selected.has(row.story.id))].map((row) => ({
    ...row,
    at: eventTime(row.story),
    evidence: assessEvidence(row.story),
    ...(returning ? changeOf(row.story, membersOf(row.story), visit) : { change: null, added: 0 }),
  }));
  const isChange = (row) => row.change === 'new' || row.change === 'more';
  return { interests: interestsOf(prefs), total, publishers, changed: all.filter(isChange), known: all.filter((row) => !isChange(row)) };
}
