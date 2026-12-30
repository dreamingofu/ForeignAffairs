import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { estimateLocation, estimateSeverity, estimateTopic, matchTerm } from '../src/lib/estimate.js';

export const FEED_URL = 'https://feeds.bbci.co.uk/news/world/rss.xml';
const TTL = 5 * 60e3;
const RETRY_AFTER_FAILURE = 30e3;

const parser = new XMLParser({ isArray: (name) => name === 'item', parseTagValue: false });
const text = (value) => String(value?.['#text'] ?? value ?? '').replace(/\s+/g, ' ').trim();

function bbcLink(value) {
  try {
    const url = new URL(text(value));
    return url.protocol === 'https:' && /(^|\.)bbc\.(co\.uk|com)$/.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

export function parseFeed(xml) {
  const channel = parser.parse(xml)?.rss?.channel;
  if (!channel) throw new Error('The response was not a readable RSS feed');
  return (channel.item ?? []).flatMap((item) => {
    const title = text(item.title);
    const link = bbcLink(item.link);
    if (!title || !link) return [];
    const summary = text(item.description);
    const time = Date.parse(text(item.pubDate));
    const { level, matched } = estimateSeverity(`${title} ${summary}`);
    return [{
      id: `live-${createHash('sha1').update(text(item.guid) || link).digest('hex').slice(0, 12)}`,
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
export function createNewsService({ fetch = globalThis.fetch, now = Date.now } = {}) {
  let cache = null;
  let failure = null;
  let pending = null;

  async function refresh() {
    try {
      const response = await fetch(FEED_URL, { signal: AbortSignal.timeout(10e3) });
      if (!response.ok) throw new Error(`BBC feed answered with status ${response.status}`);
      cache = { items: parseFeed(await response.text()), fetchedAt: now() };
      failure = null;
    } catch (error) {
      failure = { message: error.message, at: now() };
    }
  }

  return {
    async get() {
      const fresh = cache && now() - cache.fetchedAt < TTL;
      const waiting = failure && now() - failure.at < RETRY_AFTER_FAILURE;
      if (!fresh && !waiting) {
        pending ??= refresh().finally(() => { pending = null; });
        await pending;
      }
      const body = {
        source: 'BBC News: World (RSS)',
        items: cache?.items ?? [],
        fetchedAt: cache?.fetchedAt ?? null,
        stale: Boolean(cache && failure),
        error: failure?.message ?? null,
      };
      return { status: cache ? 200 : 502, body };
    },
  };
}

export function newsHandler(service = createNewsService()) {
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
