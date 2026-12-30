// Pure state, alert merging, desktop batching and memory persistence helpers for Watchlist.
import { matchCountries } from '../countries/match.js';
import { SUBJECTS } from '../layers/lib.js';

export const MEMORY_KEY = 'meridian.watch.memory.v1';
export const NOTIFIED_KEY = 'meridian.watch.notified.v1';
export const ALERTS_CAP = 50;
export const TOAST_DURATION_MS = 9000;
const CLAIM_TTL_MS = 60e3;

function safeStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export const hasRules = (prefs) => prefs.countries.length > 0 || prefs.subjects.length > 0;

/** Marks items whose source is currently stale so the alert engine can suppress stale alerts. */
export function withStaleSources(items, sources = []) {
  if (!Array.isArray(items)) return [];
  const staleIds = new Set(
    (Array.isArray(sources) ? sources : [])
      .filter((s) => s?.stale && typeof s.id === 'string')
      .map((s) => s.id),
  );
  if (!staleIds.size) return items;
  return items.map((item) => {
    if (!item || item.stale === true) return item;
    return staleIds.has(item.source) ? { ...item, stale: true } : item;
  });
}

export function toggleItem(list, item) {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function filterCountries(directory, query, selected = [], limit = 8) {
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return [];
  const chosen = new Set(selected);
  return matchCountries(directory, trimmed).filter((c) => !chosen.has(c.slug)).slice(0, limit);
}

function formatAlternatives(names, total) {
  if (total > 2) return `${names.join(', ')} or ${total - 2} more`;
  return names.join(' or ');
}

export function describeRules(prefs, directory) {
  const parts = [];
  if (prefs.countries.length) {
    const names = prefs.countries.slice(0, 2).map((slug) => directory.find((c) => c.slug === slug)?.name ?? slug);
    parts.push(formatAlternatives(names, prefs.countries.length));
  }
  if (prefs.subjects.length) {
    const names = prefs.subjects.slice(0, 2).map((k) => SUBJECTS[k]?.label ?? k);
    parts.push(formatAlternatives(names, prefs.subjects.length));
  }
  if (!parts.length) return 'No watchlist rules set.';
  return `Watching ${parts.join(' for ')}.`;
}

function slimStory(story) {
  if (!story || typeof story !== 'object') return null;
  return {
    id: String(story.id ?? ''),
    title: String(story.title ?? ''),
    source: story.source ? String(story.source) : '',
    severity: story.severity ?? null,
    publishedAt: story.publishedAt ?? null,
    occurredAt: story.occurredAt ?? null,
    dateOnly: Boolean(story.dateOnly),
    aliases: Array.isArray(story.aliases) ? story.aliases.filter((a) => typeof a === 'string') : [],
  };
}

function idsOf(story) {
  if (!story) return [];
  return [story.id, ...(story.aliases ?? [])].filter(Boolean);
}

export function mergeAlerts(existing, incoming, now = Date.now()) {
  const seen = new Set();
  for (const entry of existing) {
    for (const id of idsOf(entry.story)) seen.add(id);
  }
  const fresh = [];
  for (const row of incoming ?? []) {
    const story = slimStory(row?.story);
    if (!story?.id) continue;
    const ids = idsOf(story);
    if (ids.some((id) => seen.has(id))) continue;
    for (const id of ids) seen.add(id);
    fresh.push({
      story,
      reasons: Array.isArray(row.reasons) ? row.reasons.filter((r) => typeof r === 'string') : [],
      read: false,
      receivedAt: now,
    });
  }
  return [...fresh, ...existing].slice(0, ALERTS_CAP);
}

export const unreadCount = (alerts) => alerts.reduce((sum, a) => sum + (a.read ? 0 : 1), 0);
export const markRead = (alerts, id) => alerts.map((a) => (a.story.id === id ? { ...a, read: true } : a));
export const markAllRead = (alerts) => alerts.map((a) => (a.read ? a : { ...a, read: true }));
export const hasHighAlert = (alerts) => alerts.filter((a) => a.story?.severity === 'high');
export const alertBadgeText = (count) => (count <= 0 ? '' : count > 99 ? '99+' : String(count));

export function readMemory(storage = safeStorage()) {
  if (!storage) return { engineState: null, alerts: [] };
  try {
    const raw = storage.getItem(MEMORY_KEY);
    if (!raw) return { engineState: null, alerts: [] };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { engineState: null, alerts: [] };
    const alerts = Array.isArray(parsed.alerts)
      ? parsed.alerts
        .filter((a) => a?.story?.id && typeof a.story.title === 'string')
        .slice(0, ALERTS_CAP)
        .map((a) => ({
          story: slimStory(a.story),
          reasons: Array.isArray(a.reasons) ? a.reasons.filter((r) => typeof r === 'string') : [],
          read: Boolean(a.read),
          receivedAt: Number.isFinite(a.receivedAt) ? a.receivedAt : 0,
        }))
      : [];
    const engineState = parsed.engineState && typeof parsed.engineState === 'object' ? parsed.engineState : null;
    return { engineState, alerts };
  } catch {
    return { engineState: null, alerts: [] };
  }
}

export function writeMemory(memory, storage = safeStorage()) {
  if (!storage) return;
  try {
    storage.setItem(MEMORY_KEY, JSON.stringify({
      engineState: memory?.engineState ?? null,
      alerts: Array.isArray(memory?.alerts) ? memory.alerts.slice(0, ALERTS_CAP) : [],
    }));
  } catch {
    // Private browsing or quota full: keep running in memory.
  }
}

/** Listens for cross-tab reads, clears and alert updates under meridian.watch.memory.v1. */
export function subscribeMemory(onChange, { target = globalThis, storage = safeStorage() } = {}) {
  if (!target?.addEventListener) return () => {};
  const listener = (event) => {
    if (event.key !== MEMORY_KEY && event.key !== null) return;
    onChange(readMemory(storage));
  };
  target.addEventListener('storage', listener);
  return () => target.removeEventListener?.('storage', listener);
}

export function desktopStatus(NotificationCtor = globalThis.Notification) {
  if (!NotificationCtor) return 'unsupported';
  const perm = NotificationCtor.permission;
  return perm === 'granted' || perm === 'denied' ? perm : 'default';
}

export function shouldKeepAlive(prefs, permission) {
  return Boolean(prefs.desktop && !prefs.paused && hasRules(prefs) && permission === 'granted');
}

export function shouldSendDesktop(prefs, alertCount, permission) {
  return Boolean(prefs.desktop && !prefs.paused && alertCount > 0 && permission === 'granted');
}

export function formatDesktopBatch(alerts) {
  const first = alerts[0];
  const openedId = first?.story?.id ?? '';
  const ids = alerts.map((a) => a.story.id).sort().join(',');
  const tag = `meridian-watch:${ids.slice(0, 120)}`;
  const url = openedId ? `#/story/${openedId}` : '#/';
  if (alerts.length === 1) {
    const why = first.reasons?.length ? ` (${first.reasons.join(', ')})` : '';
    return {
      title: 'Meridian alert',
      body: `${first.story.title}${why}`,
      tag,
      url,
      openedId,
    };
  }
  return {
    title: `Meridian: ${alerts.length} watchlist alerts`,
    body: `${first.story.title} and ${alerts.length - 1} more`,
    tag,
    url,
    openedId,
  };
}

/** Prevents duplicate OS notifications when two Meridian tabs see the same live push. */
export function claimDesktopBatch(tag, storage = safeStorage(), now = Date.now()) {
  if (!storage) return true;
  try {
    const raw = storage.getItem(NOTIFIED_KEY);
    const prev = raw ? JSON.parse(raw) : null;
    if (prev && prev.tag === tag && now - prev.at < CLAIM_TTL_MS) return false;
    storage.setItem(NOTIFIED_KEY, JSON.stringify({ tag, at: now }));
    return true;
  } catch {
    return true;
  }
}

/** Runs `task` inside an exclusive Web Lock when available, else runs directly. */
export function withDesktopLock(task, locks = globalThis.navigator?.locks) {
  if (typeof locks?.request === 'function') {
    return locks.request('meridian-watch-notify', () => task());
  }
  return Promise.resolve().then(() => task());
}

/**
 * Serializes desktop notification claim and construction across open tabs.
 * Rechecks mode, paused, desktop and permission after acquiring the lock.
 */
export async function dispatchDesktopBatch({
  alerts,
  getState,
  storage = safeStorage(),
  NotificationCtor = globalThis.Notification,
  locks = globalThis.navigator?.locks,
  now = Date.now(),
  onOpen = () => {},
}) {
  if (!Array.isArray(alerts) || !alerts.length) return false;
  const initial = getState();
  if (initial.mode !== 'live' || !shouldSendDesktop(initial.prefs, alerts.length, desktopStatus(NotificationCtor))) {
    return false;
  }
  const batch = formatDesktopBatch(alerts);
  return withDesktopLock(() => {
    const current = getState();
    const permission = desktopStatus(NotificationCtor);
    if (current.mode !== 'live' || !shouldSendDesktop(current.prefs, alerts.length, permission)) {
      return false;
    }
    if (!claimDesktopBatch(batch.tag, storage, now)) return false;
    try {
      const note = new NotificationCtor(batch.title, { body: batch.body, tag: batch.tag });
      note.onclick = () => {
        onOpen(batch, alerts);
        note.close?.();
      };
      return true;
    } catch {
      return false;
    }
  }, locks);
}
