// When to ask a feed again. All times are in milliseconds.
const FLOOR = 15e3; // Never ask one publisher more often than this.
const CEILING = 5 * 60e3; // A long or mistaken max-age must not hold headlines back for longer.
const NO_HINT = 60e3;
const RETRY_LIMIT = 24 * 3600e3; // Keeps a mistaken Retry-After from silencing a feed for good.

/** The response headers that decide the schedule, as `afterSuccess` and `afterFailure` expect them. */
export const readHeaders = (response, names) => Object.fromEntries(names.flatMap((name) => {
  const value = response.headers.get(name);
  return value === null ? [] : [[name, value]];
}));

const seconds = (value) => (/^\d+$/.test(value ?? '') ? Number(value) * 1000 : null);
const date = (value) => {
  const time = Date.parse(value ?? '');
  return Number.isNaN(time) ? null : time;
};

/** How long the publisher says a response stays fresh, or null when it does not say. */
function lifetime(headers, receivedAt) {
  const control = headers['cache-control'] ?? '';
  if (/\bno-(?:cache|store)\b/i.test(control)) return 0;
  const maxAge = control.match(/(?:^|[\s,])max-age\s*=\s*"?(\d+)/i);
  if (maxAge) return Number(maxAge[1]) * 1000;
  if (headers.expires === undefined) return null;
  const expires = date(headers.expires);
  return expires === null ? 0 : expires - (date(headers.date) ?? receivedAt);
}

/**
 * The wait after a good answer: until its HTTP freshness ends, within the limits above.
 * As in RFC 9111, time it already spent in a cache (Age, Date) or in transit counts.
 */
export function afterSuccess(headers, { sentAt, receivedAt }) {
  const fresh = lifetime(headers, receivedAt);
  if (fresh === null) return NO_HINT;
  const age = Math.max((seconds(headers.age) ?? 0) + receivedAt - sentAt, receivedAt - (date(headers.date) ?? receivedAt), 0);
  return Math.min(Math.max(fresh - age, FLOOR), CEILING);
}

/** The wait after the given number of failures in a row. Retry-After can only lengthen it. */
export function afterFailure(failures, headers, now) {
  const backoff = Math.min(FLOOR * 2 ** (failures - 1), CEILING);
  const until = date(headers['retry-after']);
  const asked = seconds(headers['retry-after']) ?? (until === null ? 0 : until - (date(headers.date) ?? now));
  return Math.min(Math.max(backoff, asked), RETRY_LIMIT);
}
