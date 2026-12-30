const HOUR = 3600e3;

/** Where an event belongs on the timeline: its publication or, for an earthquake, the moment it happened. Null when neither is known. */
export const eventTime = (e) => e.publishedAt ?? e.occurredAt ?? null;
const byTime = (a, b) => (eventTime(b) ?? 0) - (eventTime(a) ?? 0);

export function filterEvents(events, { now, hours, asOf = now, topic = '', severity = '', query = '' }) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return events.filter((e) => {
    const at = eventTime(e);
    const slack = e.dateOnly ? 12 * HOUR : 0; // Such a date is given as noon, so the article can be from any time that day.
    if (at !== null && (at + slack < now - hours * HOUR || at - slack > asOf)) return false;
    if (topic && e.topic !== topic) return false;
    if (severity && e.severity !== severity) return false;
    const text = `${e.title} ${e.summary} ${e.place?.name ?? ''} ${e.topic} ${e.term ?? ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

const rank = { high: 0, medium: 1, low: 2 };
const rankOf = (e) => rank[e.severity] ?? 3; // Not rated.
/** The lead story is the most severe, then most recent. The rest stay newest first. */
export function withLeadFirst(events) {
  const recent = [...events].sort(byTime);
  const lead = [...recent].sort((a, b) => rankOf(a) - rankOf(b))[0];
  return lead ? [lead, ...recent.filter((e) => e !== lead)] : [];
}

export function groupByPlace(events) {
  const groups = new Map();
  for (const e of events) {
    if (!e.place) continue;
    const key = `${e.place.lat},${e.place.lng}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.values()];
}

export function timeAgo(time, now) {
  if (time === null) return 'time not given';
  const minutes = Math.floor((now - time) / 60e3);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

const utcDay = (time, year) => new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year, timeZone: 'UTC' });
export const stamp = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** The time of a story in a few words. It says which time is meant when that is not publication. */
export function timeText(e, now) {
  if (e.dateOnly) return `dated ${utcDay(e.publishedAt)}`;
  if (e.publishedAt === null && eventTime(e) !== null) return `occurred ${timeAgo(e.occurredAt, now)}`;
  return timeAgo(e.publishedAt, now);
}

/** The same as a full sentence with the date. */
export function statedTime(e) {
  if (e.dateOnly) return `Dated ${utcDay(e.publishedAt, 'numeric')}.`;
  if (e.publishedAt !== null) return `Published ${stamp(e.publishedAt)}.`;
  return eventTime(e) === null ? 'Publication time not given.' : `Occurred ${stamp(e.occurredAt)}.`;
}

export const clock = (time) => new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const day = (time) => new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function timelineLabel(time, hours) {
  return hours > 24 ? `${day(time)}, ${clock(time)}` : clock(time);
}

/** Nine labels. The first tick after midnight shows the date, as do multi-day windows. */
export function timelineTicks(now, hours, count = 9) {
  const times = Array.from({ length: count }, (_, i) => now - hours * HOUR * (1 - i / (count - 1)));
  return times.map((t, i) => {
    if (i === count - 1) return 'Now';
    const newDay = i > 0 && day(t) !== day(times[i - 1]);
    if (hours > 72) return `${day(t)}${newDay || i === 0 ? '' : ` ${clock(t)}`}`;
    return newDay ? day(t) : clock(t);
  });
}
