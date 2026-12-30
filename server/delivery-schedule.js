// Local HH:mm / IANA timezone scheduling for daily briefings, including DST and bounded catch-up.

export const CATCH_UP_MINUTES = 180; // 3 hours max after scheduled slot on reboot/wake.

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const formatters = new Map();

export function parseTime(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(TIME_PATTERN);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return { hour, minute, minutesOfDay: hour * 60 + minute };
}

function formatterFor(zone) {
  if (typeof zone !== 'string' || !zone.trim()) return null;
  if (formatters.has(zone)) return formatters.get(zone);
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    if (formatters.size >= 64) formatters.clear();
    formatters.set(zone, fmt);
    return fmt;
  } catch {
    return null;
  }
}

export function localParts(epochMs, zone) {
  const fmt = formatterFor(zone);
  if (!fmt || !Number.isFinite(epochMs)) return null;
  const parts = Object.fromEntries(fmt.formatToParts(new Date(epochMs)).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  return {
    dayKey: `${parts.year}-${parts.month}-${parts.day}`,
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
  };
}

/**
 * Returns `{ action: 'send' | 'skip' | 'wait', dayKey }` for the current local day.
 * - Uses `>=` so spring-forward gaps still trigger once at the next valid local minute.
 * - Uses `lastDay === dayKey` so fall-back repeated hours trigger at most once per local day.
 * - Bounds reboot catch-up to `CATCH_UP_MINUTES`; older slots are skipped silently.
 */
export function isDailyDue({ time, zone, lastDay, now, catchUpMinutes = CATCH_UP_MINUTES }) {
  const target = parseTime(time);
  const local = localParts(now, zone);
  if (!target || !local) return { action: 'wait', dayKey: null };
  if (lastDay === local.dayKey) return { action: 'wait', dayKey: local.dayKey };
  const late = local.minutesOfDay - target.minutesOfDay;
  if (late < 0) return { action: 'wait', dayKey: local.dayKey };
  if (late <= catchUpMinutes) return { action: 'send', dayKey: local.dayKey };
  return { action: 'skip', dayKey: local.dayKey };
}

/**
 * Computes the initial `daily.lastDay` when a subscription is created or its settings change.
 * If today's scheduled slot has already passed at `now`, marks today done so it never retro-sends.
 */
export function initialDailyLastDay({ time, zone, now }) {
  const target = parseTime(time);
  const local = localParts(now, zone);
  if (!target || !local) return null;
  return local.minutesOfDay >= target.minutesOfDay ? local.dayKey : null;
}
