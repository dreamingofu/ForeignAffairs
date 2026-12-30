const HOUR = 3600e3;

export function filterEvents(events, { now, hours, asOf = now, topic = '', severity = '', query = '' }) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return events.filter((e) => {
    if (e.publishedAt !== null && (e.publishedAt < now - hours * HOUR || e.publishedAt > asOf)) return false;
    if (topic && e.topic !== topic) return false;
    if (severity && e.severity !== severity) return false;
    const text = `${e.title} ${e.summary} ${e.place?.name ?? ''} ${e.topic} ${e.term ?? ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

const rank = { high: 0, medium: 1, low: 2 };
/** The lead story is the most severe, then most recent. The rest stay newest first. */
export function withLeadFirst(events) {
  const recent = [...events].sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
  const lead = [...recent].sort((a, b) => rank[a.severity] - rank[b.severity])[0];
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
