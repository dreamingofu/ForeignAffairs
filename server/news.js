import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { createArchive } from './archive.js';
import { safeLink, sources } from '../src/data/sources.js';
import { estimateLocation, estimateSeverity, estimateTopic, matchTerm } from '../src/lib/estimate.js';

const TTL = 5 * 60e3;
const RETRY_AFTER_FAILURE = 30e3;
const TIMEOUT = 6e3; // One silent source must not hold up the others for long.
const SUMMARY_LENGTH = 300;

const parser = new XMLParser({ isArray: (name) => name === 'item' || name === 'category', parseTagValue: false, htmlEntities: true });
const text = (value) => String(value?.['#text'] ?? value ?? '').replace(/\s+/g, ' ').trim();

const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** Feed text can hold HTML inside the XML. The page escapes the result, so this is for legibility. */
const plain = (value) => text(text(value).replace(/<\/?[a-z][^>]*>/gi, ' ')
  .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(amp|lt|gt|quot|apos|nbsp));/gi, (_, dec, hex, name) =>
    (name ? named[name.toLowerCase()] : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16)))));
const shorten = (value) => (value.length <= SUMMARY_LENGTH ? value : `${value.slice(0, SUMMARY_LENGTH + 1).replace(/\s+\S*$/, '')}…`);

export function parseFeed(xml, source) {
  const channel = parser.parse(xml)?.rss?.channel;
  if (!channel) throw new Error('The response was not a readable RSS feed');
  const seen = new Set();
  return (channel.item ?? []).flatMap((item) => {
    const title = plain(item.title);
    const link = safeLink(text(item.link), source.id);
    if (!title || !link || item.category?.some((c) => /^sports?$/i.test(text(c)))) return [];
    const key = text(item.guid) || link;
    // The BBC key has no prefix, because existing bookmarks use it.
    const id = `live-${createHash('sha1').update(source.id === 'bbc' ? key : `${source.id}:${key}`).digest('hex').slice(0, 12)}`;
    if (seen.has(id) || seen.has(link)) return [];
    seen.add(id).add(link);
    const summary = shorten(plain(item.description));
    const time = Date.parse(text(item.pubDate));
    const { level, matched } = estimateSeverity(`${title} ${summary}`);
    return [{
      id,
      source: source.id,
      title,
      summary,
      link,
      publishedAt: Number.isNaN(time) ? null : time,
      place: estimateLocation(title, summary),
      severity: level,
      severityMatch: matched,
      topic: estimateTopic(`${title} ${summary}`),
      term: matchTerm(title, summary)?.id ?? null,
    }];
  });
}

/** Fetches one fixed feed, caches it, and never replaces missing news with anything else. */
function createSource(source, { fetch, now }) {
  let cache = null;
  let failure = null;
  let pending = null;

  async function refresh() {
    try {
      const response = await fetch(source.feed, { signal: AbortSignal.timeout(TIMEOUT) });
      if (!response.ok) throw new Error(`The feed answered with status ${response.status}`);
      cache = { items: parseFeed(await response.text(), source), fetchedAt: now() };
      failure = null;
    } catch (error) {
      failure = { message: error.message, at: now() };
    }
  }

  return async () => {
    const fresh = cache && now() - cache.fetchedAt < TTL;
    const waiting = failure && now() - failure.at < RETRY_AFTER_FAILURE;
    if (!fresh && !waiting) {
      pending ??= refresh().finally(() => { pending = null; });
      await pending;
    }
    return {
      items: cache?.items ?? [],
      status: { id: source.id, fetchedAt: cache?.fetchedAt ?? null, stale: Boolean(cache && failure), error: failure?.message ?? null },
    };
  };
}

/**
 * Every source has its own cache, clock and failure, so one outage leaves the rest alone.
 * Without an `archive`, nothing is stored and the archive fields stay empty.
 */
export function createNewsService({ fetch = globalThis.fetch, now = Date.now, archive = null } = {}) {
  const readers = sources.map((source) => createSource(source, { fetch, now }));
  const recorded = new Map(); // The fetch time last stored for each source, so a cached answer is not a new observation.

  function withArchive(results, items) {
    if (!archive) return { archiveItems: [], archiveSince: null, archiveError: false };
    const fresh = results.filter(({ status }) => status.fetchedAt !== null && status.fetchedAt !== recorded.get(status.id));
    const time = now();
    const saved = archive.record(fresh.map((r) => ({ items: r.items, seenAt: r.status.fetchedAt })), time);
    if (saved) for (const { status } of fresh) recorded.set(status.id, status.fetchedAt);
    const stored = archive.read(items, time);
    return { archiveItems: stored.items, archiveSince: stored.since, archiveError: !saved || !stored.ok };
  }

  return {
    async get() {
      const results = await Promise.all(readers.map((read) => read()));
      const loaded = results.some((r) => r.status.fetchedAt !== null);
      const items = results.flatMap((r) => r.items);
      return { status: loaded ? 200 : 502, body: { items, sources: results.map((r) => r.status), ...withArchive(results, items) } };
    },
  };
}

export function newsHandler(service = createNewsService({ archive: createArchive() })) {
  return async (request, response) => {
    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end();
      return;
    }
    const { status, body } = await service.get();
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(body));
  };
}
