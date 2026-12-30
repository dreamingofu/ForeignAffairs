// Validated watchlist preferences stored under meridian.watch.v1.
import { SUBJECTS } from '../layers/lib.js';

export const STORAGE_KEY = 'meridian.watch.v1';
export const LEVELS = ['high', 'medium', 'all'];

const VALID_SUBJECTS = new Set(Object.keys(SUBJECTS));
const VALID_LEVELS = new Set(LEVELS);
const SLUG_PATTERN = /^[a-z0-9-]+$/;

function safeStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function defaultPrefs() {
  return {
    countries: [],
    subjects: [],
    level: 'high',
    paused: false,
    desktop: false,
  };
}

function uniqueStrings(list, accept) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    if (typeof item !== 'string' || seen.has(item) || !accept(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

/** Normalises any input into a validated, plain JSON-safe prefs object. */
export function normalizePrefs(input, validCountries = null) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const acceptCountry = (slug) => SLUG_PATTERN.test(slug) && (!validCountries || validCountries.has(slug));
  return {
    countries: uniqueStrings(src.countries, acceptCountry),
    subjects: uniqueStrings(src.subjects, (key) => VALID_SUBJECTS.has(key)),
    level: VALID_LEVELS.has(src.level) ? src.level : 'high',
    paused: src.paused === true,
    desktop: src.desktop === true,
  };
}

/** Reads validated watchlist prefs from localStorage. Never throws. */
export function readPrefs(storage = safeStorage()) {
  if (!storage) return defaultPrefs();
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return defaultPrefs();
    return normalizePrefs(JSON.parse(raw));
  } catch {
    return defaultPrefs();
  }
}

/** Validates and stores watchlist prefs under meridian.watch.v1. Never throws. */
export function writePrefs(prefs, storage = safeStorage()) {
  const clean = normalizePrefs(prefs);
  if (storage) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Private browsing or blocked storage: changes still apply in memory for this visit.
    }
  }
  return clean;
}

/** Listens for cross-tab updates to meridian.watch.v1 (e.g. from country profile pages). */
export function subscribePrefs(onChange, { target = globalThis, storage = safeStorage() } = {}) {
  if (!target?.addEventListener) return () => {};
  const listener = (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    onChange(readPrefs(storage));
  };
  target.addEventListener('storage', listener);
  return () => target.removeEventListener?.('storage', listener);
}
