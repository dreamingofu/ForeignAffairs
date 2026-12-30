// Pure matching and breaking-alert engine for watched countries and subjects.
// No UI or storage; callers persist the opaque JSON-safe state returned by `advance`.
import directory from '../countries/directory.json' with { type: 'json' };
import { countriesIn, countryForPlace } from '../context/actors.js';
import { SUBJECTS, subjectsOf } from '../layers/lib.js';
import { toStories } from '../lib/coverage.js';
import { eventTime } from '../lib/events.js';

const STATE_VERSION = 1;
const TWO_HOURS = 2 * 3600e3;
const MAX_CACHE = 2000;
const MAX_SEEN = 1500;
const LEVELS = new Set(['high', 'medium', 'all']);
const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ocid', 'ref', 'src', 'at_medium', 'at_campaign', 'at_bbc_team', 'ns_mchannel', 'ns_source', 'ns_campaign', 'ns_linkname', 'ns_fee']);

function canonicalPage(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith('utm_') || TRACKING_PARAMS.has(key.toLowerCase())) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.href;
  } catch {
    return null;
  }
}

// Compact 128-bit non-cryptographic digest so state never stores raw URLs or private query strings.
export function pageToken(source, link) {
  const canonical = canonicalPage(link);
  if (!canonical) return null;
  const input = `${source ?? ''}\0${canonical}`;
  const seeds = [0x811c9dc5, 0x9e3779b1, 0x85ebca77, 0xc2b2ae3d];
  const primes = [0x01000193, 0x27d4eb2d, 0x165667b1, 0x045d9f3b];
  const hex = seeds.map((seed, lane) => {
    let h = seed >>> 0;
    const prime = primes[lane];
    for (let i = 0; i < input.length; i += 1) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, prime) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  }).join('');
  return `p:${hex}`;
}

const countryNames = new Map(directory.map((c) => [c.slug, c.name]));
const subjectOrder = Object.keys(SUBJECTS);

const articleCache = new Map();

function normalizePrefs(prefs) {
  const rawCountries = Array.isArray(prefs?.countries) ? prefs.countries : [];
  const rawSubjects = Array.isArray(prefs?.subjects) ? prefs.subjects : [];
  const countries = [...new Set(rawCountries.filter((slug) => typeof slug === 'string' && countryNames.has(slug)))];
  const subjects = [...new Set(rawSubjects.filter((key) => typeof key === 'string' && Object.hasOwn(SUBJECTS, key)))];
  const level = typeof prefs?.level === 'string' && LEVELS.has(prefs.level) ? prefs.level : 'high';
  const paused = Boolean(prefs?.paused);
  const key = JSON.stringify({
    countries: [...countries].sort(),
    subjects: [...subjects].sort(),
    level,
    paused,
  });
  return { countries, subjects, level, paused, empty: !countries.length && !subjects.length, key };
}

function cacheKeyFor(article) {
  return [
    article?.id ?? '',
    article?.source ?? '',
    article?.title ?? '',
    article?.summary ?? '',
    article?.topic ?? '',
    article?.place?.basis ?? '',
    article?.place?.name ?? '',
  ].join('\0');
}

function analyzeArticle(article) {
  const key = cacheKeyFor(article);
  const hit = articleCache.get(key);
  if (hit) return hit;

  const countries = new Set();
  for (const found of countriesIn(article.title ?? '', article.summary ?? '', directory, directory.length)) {
    countries.add(found.country.slug);
  }
  // Trust structured reported coordinates/place names (e.g. USGS earthquakes) without guessing ambiguous text.
  if (article.place?.basis === 'reported' && article.place.name) {
    const reported = countryForPlace(article.place.name, directory);
    if (reported) countries.add(reported.slug);
  }

  const subjects = subjectsOf({
    title: article.title ?? '',
    summary: article.summary ?? '',
    topic: article.topic,
  });

  const entry = { countries: [...countries], subjects };
  if (articleCache.size >= MAX_CACHE) articleCache.clear();
  articleCache.set(key, entry);
  return entry;
}

function storyArticles(story) {
  return story.coverage?.length ? story.coverage : [story];
}

function analyzeStory(story, rawById) {
  const countries = new Set();
  const concreteSubjects = new Set();
  let sawOther = false;

  const members = storyArticles(story).map((c) => rawById.get(c.id) ?? c);
  for (const article of members) {
    const info = analyzeArticle(article);
    for (const slug of info.countries) countries.add(slug);
    for (const key of info.subjects) {
      if (key === 'other') sawOther = true;
      else concreteSubjects.add(key);
    }
  }
  if (!concreteSubjects.size && sawOther) concreteSubjects.add('other');

  const subjects = subjectOrder.filter((key) => concreteSubjects.has(key));
  return { countries, subjects };
}

function matchStory(story, norm, rawById) {
  if (norm.empty) return null;
  const info = analyzeStory(story, rawById);
  const matchedCountries = norm.countries.length
    ? norm.countries.filter((slug) => info.countries.has(slug))
    : [];
  const matchedSubjects = norm.subjects.length
    ? info.subjects.filter((key) => norm.subjects.includes(key))
    : [];

  if (norm.countries.length && !matchedCountries.length) return null;
  if (norm.subjects.length && !matchedSubjects.length) return null;

  const reasons = [
    ...matchedCountries.map((slug) => countryNames.get(slug)),
    ...matchedSubjects.map((key) => SUBJECTS[key].label),
  ];
  return { story, reasons };
}

function currentStories(items) {
  if (!Array.isArray(items) || !items.length) return { stories: [], rawById: new Map() };
  const active = items.filter((entry) => entry && typeof entry === 'object' && typeof entry.id === 'string' && !entry.archived);
  const rawById = new Map(active.map((entry) => [entry.id, entry]));
  const stories = toStories(active).sort((a, b) => {
    const diff = (eventTime(b) ?? -Infinity) - (eventTime(a) ?? -Infinity);
    return diff !== 0 ? diff : String(a.id).localeCompare(String(b.id));
  });
  return { stories, rawById };
}

function storyIdsOf(story) {
  const ids = new Set();
  const add = (value) => {
    if (typeof value === 'string' && value) ids.add(value);
  };
  add(story.id);
  add(story.group);
  add(pageToken(story.source, story.link));
  for (const c of story.coverage ?? []) {
    add(c?.id);
    add(pageToken(c?.source, c?.link));
  }
  for (const alias of story.aliases ?? []) add(alias);
  return [...ids];
}

function passesLevel(story, level) {
  if (level === 'all') return true;
  if (level === 'medium') return story.severity === 'high' || story.severity === 'medium';
  return story.severity === 'high';
}

function isAlertEligible(story, now, rawById) {
  if (story.archived || story.stale || story.dateOnly) return false;
  const members = storyArticles(story).map((c) => rawById.get(c.id) ?? c);
  if (members.length && members.every((m) => m.stale)) return false;
  const at = eventTime(story);
  if (typeof at !== 'number' || !Number.isFinite(at)) return false;
  if (at > now) return false;
  if (now - at > TWO_HOURS) return false;
  return true;
}

function validPrevious(previous) {
  return Boolean(
    previous
    && typeof previous === 'object'
    && previous.v === STATE_VERSION
    && typeof previous.prefsKey === 'string'
    && Array.isArray(previous.seen)
    && previous.seen.every((id) => typeof id === 'string'),
  );
}

function nextSeenList(priorSeen, activeIds) {
  const activeSet = new Set(activeIds);
  const older = priorSeen.filter((id) => !activeSet.has(id));
  const combined = [...older, ...activeSet];
  return combined.length > MAX_SEEN ? combined.slice(combined.length - MAX_SEEN) : combined;
}

/**
 * Returns newest-first `{ story, reasons }` rows matching `prefs` over current raw grouped `live.items`.
 * `level` and `paused` affect breaking alerts only, never `matches`.
 */
export function matches(items, prefs) {
  const norm = normalizePrefs(prefs);
  if (norm.empty) return [];
  const { stories, rawById } = currentStories(items);
  const rows = [];
  for (const story of stories) {
    const matched = matchStory(story, norm, rawById);
    if (matched) rows.push(matched);
  }
  return rows;
}

/**
 * Advances the opaque JSON-safe watch state and returns `{ state, alerts }`.
 * First load (`previous` null/invalid) and any prefs change/pause/empty transition never retro-alert.
 */
export function advance(previous, items, prefs, now = Date.now()) {
  const norm = normalizePrefs(prefs);
  const { stories, rawById } = currentStories(items);
  const allActiveIds = stories.flatMap(storyIdsOf);
  const hasBaseline = validPrevious(previous);

  if (!hasBaseline) {
    return {
      state: { v: STATE_VERSION, prefsKey: norm.key, paused: norm.paused, seen: nextSeenList([], allActiveIds) },
      alerts: [],
    };
  }

  const seenSet = new Set(previous.seen);
  const canAlert = !norm.paused && !norm.empty && previous.prefsKey === norm.key && !previous.paused;
  const alerts = [];

  if (canAlert) {
    for (const story of stories) {
      const ids = storyIdsOf(story);
      if (ids.some((id) => seenSet.has(id))) continue;
      if (!passesLevel(story, norm.level)) continue;
      if (!isAlertEligible(story, now, rawById)) continue;
      const matched = matchStory(story, norm, rawById);
      if (matched) alerts.push(matched);
    }
  }

  return {
    state: { v: STATE_VERSION, prefsKey: norm.key, paused: norm.paused, seen: nextSeenList(previous.seen, allActiveIds) },
    alerts,
  };
}
