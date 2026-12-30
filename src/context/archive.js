// Older headlines the server has kept. They fill in the timeline and never pose as the current feed.
import { groupCoverage } from '../lib/coverage.js';
import { eventTime, timelineLabel } from '../lib/events.js';

const HOUR = 3600e3;
const NONE = { items: [], since: null, error: false, supported: false };
const time = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const usable = (item) => typeof item?.id === 'string' && item.id.startsWith('live-') && typeof item.title === 'string' && item.title !== '';

/** Reads the optional archive fields of a response. A failed read keeps what an earlier one delivered. */
export function takeArchive(previous = NONE, { archiveItems, archiveSince, archiveError } = {}) {
  if (!Array.isArray(archiveItems)) return archiveError === true ? { ...previous, error: true } : previous;
  const error = archiveError === true;
  if (error && !archiveItems.length) return { ...previous, supported: true, error };
  const seen = new Set();
  const items = archiveItems.filter((item) => usable(item) && !seen.has(item.id) && seen.add(item.id)).map((item) => ({
    ...item, summary: item.summary ?? '', place: item.place ?? null, publishedAt: time(item.publishedAt), archivedAt: time(item.archivedAt),
    ...(item.occurredAt !== undefined && { occurredAt: time(item.occurredAt) }),
  }));
  return { items, since: time(archiveSince), error, supported: true };
}

/** One list with distinct ids. The current feed wins, because its wording is the newest. */
export function combine(current, archive) {
  const held = new Set(current.map((item) => item.id));
  return groupCoverage([...current, ...archive.items.filter((item) => !held.has(item.id)).map((item) => ({ ...item, archived: true }))]);
}

/** Leaves out archived articles whose event the current feed also covers, so they cannot take its headline. */
export function preferCurrent(articles) {
  const covered = new Set(articles.filter((a) => !a.archived).map((a) => a.group));
  return articles.filter((a) => !a.archived || !covered.has(a.group));
}

export const splitStories = (stories) => ({ current: stories.filter((s) => !s.archived), archived: stories.filter((s) => s.archived) });

/** An archived article without any time of its own counts only if it was first seen inside the window. */
export function inWindow(event, { now, hours, asOf = now }) {
  if (!event.archived || eventTime(event) !== null) return true;
  const seen = event.archivedAt ?? null;
  return seen !== null && seen >= now - hours * HOUR && seen <= asOf;
}

/** What the archive holds now. `since` is the earliest report still kept, not when recording began. */
export function archiveSummary({ items, since, error, supported }, { now, hours, count = items.length }) {
  if (!supported) return error ? 'The archive could not be read. Only headlines in the current feeds are shown.' : 'No archive is available, so the timeline holds only headlines that are still in the feeds.';
  const held = `${count} earlier ${count === 1 ? 'headline' : 'headlines'}`;
  const from = since === null ? 'Nothing is retained yet.' : `Earliest retained report seen ${timelineLabel(since, 48)}.`;
  const short = since === null || since > now - hours * HOUR ? ' This time window reaches further back than that.' : '';
  return `${error ? 'The archive could not be refreshed. ' : ''}Archive: ${held}. ${from}${short} Meridian records headlines only while its server is running, so gaps are possible.`;
}
