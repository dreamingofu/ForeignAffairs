// Server-safe selection for a rolling 24-hour Daily briefing.
import { groupCoverage, publisherOf } from '../lib/coverage.js';
import { eventTime } from '../lib/events.js';
import { sourceRole } from '../data/sources.js';
import { matches } from './engine.js';

const DAY = 24 * 3600e3;
const LIMIT = 6;
const severityRank = { high: 3, medium: 2, low: 1 };

function rawLists(items) {
  if (Array.isArray(items)) return { current: items, archive: [] };
  if (items && typeof items === 'object') {
    return {
      current: Array.isArray(items.items) ? items.items : [],
      archive: Array.isArray(items.archiveItems) ? items.archiveItems : [],
    };
  }
  return { current: [], archive: [] };
}

function reliableInWindow(entry, now) {
  if (!entry || typeof entry !== 'object') return false;
  if (typeof entry.id !== 'string' || !entry.id.startsWith('live-')) return false;
  if (entry.stale === true || entry.dateOnly === true) return false;
  const at = eventTime(entry);
  if (typeof at !== 'number' || !Number.isFinite(at)) return false;
  if (at <= now - DAY || at > now) return false;
  return true;
}

function storySources(story) {
  const ids = [...(story?.coverage ?? []).map((item) => item.source), story?.source]
    .filter((id) => typeof id === 'string' && id);
  return [...new Set(ids)];
}

function rankRows(rows) {
  const selected = [];
  const seenPublishers = new Set();
  const seenReasons = new Set();
  const remaining = [...rows];

  while (remaining.length && selected.length < LIMIT) {
    let winner = -1;
    let winnerScore = -Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      const row = remaining[i];
      const at = eventTime(row.story) ?? 0;
      const publishers = storySources(row.story).filter((id) => !sourceRole(id));
      const novelPublisher = publishers.some((id) => !seenPublishers.has(publisherOf(id)));
      const novelReasons = [...new Set(row.reasons ?? [])].some((reason) => !seenReasons.has(reason));
      const severity = severityRank[row.story.severity] ?? 0;
      const score = severity * 1e12 + (novelPublisher ? 1e11 : 0) + (novelReasons ? 1e10 : 0) + at;
      if (score > winnerScore) {
        winner = i;
        winnerScore = score;
      }
    }
    const [row] = remaining.splice(winner, 1);
    selected.push(row);
    for (const id of storySources(row.story)) seenPublishers.add(publisherOf(id));
    for (const reason of row.reasons ?? []) seenReasons.add(reason);
  }
  return selected;
}

export function dailyBriefing(items, prefs, now = Date.now()) {
  const { current, archive } = rawLists(items);
  const nowValue = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const seen = new Set();
  const pool = [];
  const currentIds = new Set(current.filter((entry) => !entry?.archived).map((entry) => entry?.id).filter(Boolean));

  for (const [entry, archived] of [...current.map((item) => [item, Boolean(item?.archived)]), ...archive.map((item) => [item, true])]) {
    if (!reliableInWindow(entry, nowValue) || seen.has(entry.id)) continue;
    seen.add(entry.id);
    pool.push({
      ...entry,
      summary: entry.summary ?? '',
      place: entry.place ?? null,
      archived,
      previouslyCollected: archived && !currentIds.has(entry.id),
    });
  }

  const grouped = groupCoverage(pool);
  const groupArchive = new Map();
  for (const entry of grouped) {
    groupArchive.set(entry.group, (groupArchive.get(entry.group) ?? true) && Boolean(entry.previouslyCollected));
  }
  const matched = matches(grouped.map((entry) => ({ ...entry, archived: false })), prefs)
    .map((row) => ({
      ...row,
      story: {
        ...row.story,
        archived: groupArchive.get(row.story.group) ?? false,
      },
    }));
  const rows = rankRows(matched).filter((row) => reliableInWindow(row.story, nowValue));
  const allMatched = matched.filter((row) => reliableInWindow(row.story, nowValue));
  const publishers = new Set();
  for (const row of allMatched) {
    for (const id of storySources(row.story)) {
      if (!sourceRole(id)) publishers.add(publisherOf(id));
    }
  }

  return {
    rows,
    matched: allMatched, // Newest first, and not only the selected rows.
    total: allMatched.length,
    high: allMatched.filter((row) => row.story.severity === 'high').length,
    publishers: publishers.size,
  };
}
