// Pure intelligence lane builder over grouped live + archive stories.
// Labels coverage by publication time only; never claims event counts, verification or trend.
import { preferCurrent } from '../context/archive.js';
import { sourceRole } from '../data/sources.js';
import { publisherOf, toStories } from '../lib/coverage.js';
import { describeWording } from '../lib/provenance.js';
import { classifySignal } from './signals.js';

const HOUR = 3600e3;
const BIN_COUNT = 12;
const PLACE_LIMIT = 6;
const ALLOWED_HOURS = new Set([6, 24, 48]);
const SEVERITY_SCORE = { high: 30, medium: 16, low: 6 };
const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ocid', 'ref', 'src', 'at_medium', 'at_campaign', 'at_bbc_team', 'ns_mchannel', 'ns_source', 'ns_campaign', 'ns_linkname', 'ns_fee']);

function canonicalPageKey(source, link) {
  try {
    const url = new URL(link);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith('utm_') || TRACKING_PARAMS.has(key.toLowerCase())) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return `${source ?? ''}\0${url.href}`;
  } catch {
    return null;
  }
}

function storySources(story) {
  const ids = [...(story?.coverage ?? []).map((item) => item.source), story?.source]
    .filter((id) => typeof id === 'string' && id);
  return [...new Set(ids)];
}

function countSources(story) {
  const all = storySources(story);
  const publishers = new Set(all.filter((id) => !sourceRole(id)).map((id) => publisherOf(id)));
  const official = new Set(all.filter((id) => Boolean(sourceRole(id))));
  return { publishers: publishers.size, official: official.size, publisherIds: publishers, officialIds: official };
}

function isReliable(entry, windowStart, nowValue, staleSources) {
  if (!entry || typeof entry !== 'object') return false;
  if (typeof entry.id !== 'string' || !entry.id.startsWith('live-')) return false;
  if (entry.dateOnly === true || entry.stale === true || staleSources.has(entry.source)) return false;
  // Lanes cover publication time, so an event time alone never places an item in the window.
  const at = entry.publishedAt;
  if (typeof at !== 'number' || !Number.isFinite(at)) return false;
  return at > windowStart && at <= nowValue;
}

function dedupeCanonical(stories) {
  const kept = new Map();
  const unkeyed = [];
  for (const story of stories) {
    const key = canonicalPageKey(story.source, story.link);
    if (!key) {
      unkeyed.push(story);
      continue;
    }
    const existing = kept.get(key);
    if (!existing) {
      kept.set(key, story);
      continue;
    }
    // Prefer current over archived, then newer timestamp, then broader publisher count.
    const existingRank = [existing.archived ? 0 : 1, existing.publishedAt, countSources(existing).publishers];
    const nextRank = [story.archived ? 0 : 1, story.publishedAt, countSources(story).publishers];
    const better = nextRank[0] > existingRank[0]
      || (nextRank[0] === existingRank[0] && nextRank[1] > existingRank[1])
      || (nextRank[0] === existingRank[0] && nextRank[1] === existingRank[1] && nextRank[2] > existingRank[2]);
    if (better) kept.set(key, story);
  }
  return [...kept.values(), ...unkeyed];
}

function baseScore(entry, nowValue, windowMs) {
  const { row, from } = entry;
  const evidence = from === 'Headline' ? 40 : 15;
  const severity = SEVERITY_SCORE[row.story.severity] ?? 10;
  const variety = Math.min(row.publishers, 4) * 14 + Math.min(row.official, 2) * 4;
  const recency = Math.max(0, 1 - (nowValue - row.at) / windowMs) * 28;
  return evidence + severity + variety + recency;
}

function rankLane(entries, nowValue, windowMs) {
  const remaining = entries.map((entry) => ({ ...entry, score: baseScore(entry, nowValue, windowMs) }));
  const placed = new Map();
  const ordered = [];

  while (remaining.length) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      const count = candidate.row.place ? (placed.get(candidate.row.place) ?? 0) : 0;
      const penalty = count > 0 ? (ordered.length < 5 ? 24 : 10) * count : 0;
      const adjusted = candidate.score - penalty;
      if (adjusted > bestScore
        || (adjusted === bestScore && candidate.row.at > remaining[bestIndex].row.at)
        || (adjusted === bestScore && candidate.row.at === remaining[bestIndex].row.at
          && String(candidate.row.story.id).localeCompare(String(remaining[bestIndex].row.story.id)) < 0)) {
        bestIndex = i;
        bestScore = adjusted;
      }
    }
    const [winner] = remaining.splice(bestIndex, 1);
    ordered.push(winner.row);
    if (winner.row.place) placed.set(winner.row.place, (placed.get(winner.row.place) ?? 0) + 1);
  }
  return ordered;
}

/**
 * Builds ranked exclusive lanes (`conflict`, `risk`, `diplomacy`), place counts and 12 publication-time bins.
 * Expects `items` as combined grouped live + archive entries (`state.live.all`).
 */
export function buildIntelligence(items, { now = Date.now(), hours = 24, sources = [] } = {}) {
  const nowValue = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const windowHours = ALLOWED_HOURS.has(hours) ? hours : 24;
  const windowMs = windowHours * HOUR;
  const windowStart = nowValue - windowMs;
  const empty = {
    total: 0,
    publishers: 0,
    official: 0,
    lanes: { conflict: [], risk: [], diplomacy: [] },
    places: [],
    bins: Array(BIN_COUNT).fill(0),
  };
  if (!Array.isArray(items) || !items.length) return empty;

  const staleSources = new Set(
    (Array.isArray(sources) ? sources : [])
      .filter((s) => s && (s.stale === true || s.fetchedAt === null))
      .map((s) => s.id),
  );

  const eligible = items.filter((entry) => isReliable(entry, windowStart, nowValue, staleSources));
  if (!eligible.length) return empty;

  // Preserve matching current over archived before collapsing to one story per group and canonical page.
  const preferred = preferCurrent(eligible);
  const stories = dedupeCanonical(toStories(preferred, eligible));

  const rawLanes = { conflict: [], risk: [], diplomacy: [] };
  const allPublishers = new Set();
  const allOfficial = new Set();
  const placeCounts = new Map();
  const bins = Array(BIN_COUNT).fill(0);
  const binWidth = windowMs / BIN_COUNT;

  for (const story of stories) {
    const signal = classifySignal(story.title, story.summary);
    if (!signal) continue;

    const at = story.publishedAt;
    const counts = countSources(story);
    const row = {
      story,
      reason: signal.reason,
      place: typeof story.place?.name === 'string' && story.place.name.trim() ? story.place.name.trim() : null,
      at,
      publishers: counts.publishers,
      official: counts.official,
      cues: describeWording(story.title, story.summary ?? '', story.source),
    };

    rawLanes[signal.lane].push({ row, from: signal.from });
    for (const id of counts.publisherIds) allPublishers.add(id);
    for (const id of counts.officialIds) allOfficial.add(id);
    if (row.place) placeCounts.set(row.place, (placeCounts.get(row.place) ?? 0) + 1);
    const idx = Math.max(0, Math.min(BIN_COUNT - 1, Math.floor((at - windowStart) / binWidth)));
    bins[idx] += 1;
  }

  const lanes = {
    conflict: rankLane(rawLanes.conflict, nowValue, windowMs),
    risk: rankLane(rawLanes.risk, nowValue, windowMs),
    diplomacy: rankLane(rawLanes.diplomacy, nowValue, windowMs),
  };

  const places = [...placeCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, PLACE_LIMIT)
    .map(([name, count]) => ({ name, count }));

  return {
    total: lanes.conflict.length + lanes.risk.length + lanes.diplomacy.length,
    publishers: allPublishers.size,
    official: allOfficial.size,
    lanes,
    places,
    bins,
  };
}
