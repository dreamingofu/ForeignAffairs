import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';
import { RETENTION } from './archive.js';
import { createEditions } from './editions.js';
import { afterFailure, afterSuccess, readHeaders } from './schedule.js';
import { safeLink, sources } from '../src/data/sources.js';
import { estimateLocation, estimateSeverity, estimateTopic, matchTerm } from '../src/lib/estimate.js';

const TIMEOUT = 10e3;
const HEARTBEAT = 20e3;
const UNREAD_LIMIT = 64 * 1024;
const STREAM_LIMIT = 64;
const STREAM_RETRY = 60; // Seconds.
const ANSWER_AGE = 5e3; // Without a feed result, an answer changes only as archived articles expire or another server writes.
const SUMMARY_LENGTH = 300;

const parser = new XMLParser({ isArray: (name) => name === 'item' || name === 'category', parseTagValue: false, htmlEntities: true });
const atomParser = new XMLParser({ isArray: (name) => name === 'entry' || name === 'link', parseTagValue: false, htmlEntities: true, ignoreAttributes: false, attributeNamePrefix: '@' });
const text = (value) => String(value?.['#text'] ?? value ?? '').replace(/\s+/g, ' ').trim();

const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** Feed text can hold HTML inside the XML. The page escapes the result, so this is for legibility. */
const plain = (value) => text(text(value).replace(/<\/?[a-z][^>]*>/gi, ' ')
  .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(amp|lt|gt|quot|apos|nbsp));/gi, (_, dec, hex, name) =>
    (name ? named[name.toLowerCase()] : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16)))));
const shorten = (value) => (value.length <= SUMMARY_LENGTH ? value : `${value.slice(0, SUMMARY_LENGTH + 1).replace(/\s+\S*$/, '')}…`);

/** The BBC key has no prefix, because existing bookmarks use it. */
const articleId = (source, key) => `live-${createHash('sha1').update(source.id === 'bbc' ? key : `${source.id}:${key}`).digest('hex').slice(0, 12)}`;

/** The entries of an Atom feed in the form of RSS items. Atom keeps addresses in attributes. */
function readAtom(xml) {
  const content = (value) => (typeof value === 'object' ? value?.['#text'] : value); // An object holds attributes, such as type="html".
  return (atomParser.parse(xml)?.feed?.entry ?? []).map((entry) => ({
    title: content(entry.title),
    description: content(entry.summary),
    link: entry.link?.find((l) => (l['@rel'] ?? 'alternate') === 'alternate')?.['@href'],
    pubDate: entry.updated,
  }));
}

/** The items of an RSS or Atom feed, or null when it is neither. */
function readItems(xml) {
  const { rss, feed } = parser.parse(xml) ?? {};
  if (feed) return readAtom(xml);
  return rss?.channel ? rss.channel.item ?? [] : null;
}

/** When an item was published. Some feeds give a fixed hour for a day without a time. It becomes noon UTC of the day they name, marked `dateOnly`. */
function readTime(value, { placeholderTime }) {
  const written = text(value);
  const dateOnly = placeholderTime?.test(written) ?? false;
  const time = Date.parse(dateOnly ? written.replace(/\d\d:\d\d:\d\d.*$/, '12:00:00Z') : written);
  return Number.isNaN(time) ? { publishedAt: null } : { publishedAt: time, ...(dateOnly && { dateOnly }) };
}

/** "US$7 billion" is an amount and not a place. */
const withoutDollars = (value) => value.replaceAll('US$', '$');

export function parseFeed(xml, source) {
  const listed = readItems(xml);
  if (!listed) throw new Error('The response was not a readable RSS feed');
  const seen = new Set();
  return listed.flatMap((item) => {
    const title = plain(item.title);
    const guid = text(item.guid);
    const link = (source.guidLinks && safeLink(guid, source.id)) || safeLink(text(item.link), source.id);
    if (!title || !link || item.category?.some((c) => /^sports?$/i.test(text(c)))) return [];
    const id = articleId(source, guid || link);
    if (seen.has(id) || seen.has(link)) return [];
    seen.add(id).add(link);
    const fullSummary = source.headlinesOnly ? '' : plain(item.description);
    const summary = shorten(fullSummary);
    const summaryTruncated = fullSummary.length > SUMMARY_LENGTH;
    const creators = source.readAuthor
      ? [item['dc:creator']].flat().map((v) => (typeof v === 'string' || typeof v?.['#text'] === 'string' ? plain(v) : '')).filter(Boolean)
      : [];
    const author = creators.join(', ');
    const { level, matched } = estimateSeverity(`${title} ${summary}`);
    return [{
      id,
      source: source.id,
      title,
      summary,
      ...(summaryTruncated && { summaryTruncated: true }),
      ...(author && { author }),
      link,
      ...readTime(item.pubDate ?? item['a10:updated'], source), // The EU Council uses the Atom element.
      place: estimateLocation(withoutDollars(title), withoutDollars(summary)),
      severity: level,
      severityMatch: matched,
      topic: estimateTopic(`${title} ${summary}`),
      term: matchTerm(title, summary)?.id ?? null,
    }];
  });
}

const within = (value, limit) => Number.isFinite(value) && Math.abs(value) <= limit;
const REVIEW = {
  reviewed: ' The USGS marks this record as reviewed.',
  automatic: ' This is an automatic result that has not been reviewed.',
};

/** One feature of the USGS feed, or null without a time, a position and its own page there. It gives no publication time, only when the ground shook. */
function parseQuake(feature, source) {
  const { status, time, mag, ...properties } = feature?.properties ?? {};
  const position = feature?.geometry?.coordinates;
  const [lng, lat, depth] = Array.isArray(position) ? position : [];
  const link = safeLink(properties.url, source.id);
  const key = feature?.id;
  if (typeof key !== 'string' || !link || new URL(link).pathname !== `/earthquakes/eventpage/${key}`) return null;
  if (!within(time, 8.64e15) || !within(lat, 90) || !within(lng, 180)) return null; // The first limit is that of a Date.
  const name = plain(properties.place) || `${lat.toFixed(2)}, ${lng.toFixed(2)}`;
  const magnitude = Number.isFinite(mag) ? mag : null;
  const size = magnitude === null ? '' : (Math.round(magnitude * 10) / 10).toFixed(1); // One decimal, as in USGS titles.
  return {
    id: articleId(source, key),
    source: source.id,
    title: plain(properties.title) || `${size ? `M ${size}` : 'Earthquake'} - ${name}`,
    summary: `${size ? `Magnitude ${size} earthquake` : 'Earthquake'}: ${name}.${size ? '' : ' Magnitude not given.'}${
      Number.isFinite(depth) ? ` Depth ${Math.round(depth * 10) / 10} km.` : ''}${REVIEW[status] ?? ''}`,
    link,
    publishedAt: null,
    occurredAt: time,
    magnitude,
    place: { name, lat, lng, basis: 'reported' },
    severity: null, // Magnitude alone does not say how much harm was done.
    severityMatch: null,
    topic: 'Earthquake',
    term: null,
  };
}

/** Reads the USGS earthquake list. An empty list is a valid answer: some weeks have no significant earthquake. */
export function parseQuakes(json, source) {
  const unreadable = () => new Error('The response was not a readable earthquake feed');
  let body;
  try { body = JSON.parse(json); } catch { throw unreadable(); }
  if (body?.type !== 'FeatureCollection' || !Array.isArray(body.features)) throw unreadable();
  const listed = body.features.filter((f) => !f?.properties || (f.properties.type === 'earthquake' && f.properties.status !== 'deleted'));
  const items = new Map(listed.map((f) => parseQuake(f, source)).filter(Boolean).map((item) => [item.id, item]));
  if (listed.length && !items.size) throw unreadable(); // The format changed, which must not pass for a quiet week.
  return [...items.values()];
}

const parse = (body, source) => (source.format === 'geojson' ? parseQuakes : parseFeed)(body, source);

/**
 * Keeps one fixed feed up to date, and never replaces missing news with anything else.
 * The next request is planned only when one has ended, so requests to a publisher cannot overlap.
 */
function createSource(source, { fetch, now, onResult }) {
  let cache = null; // The last good answer, with the headers needed to confirm it later.
  let failure = null;
  let failures = 0;
  let attemptedAt = null;
  let duration = null;
  let dueAt = null; // Null while a request is on its way.
  let timer = null;
  let controller = null;
  let stopped = false;

  async function request(signal) {
    const headers = {};
    if (cache?.headers.etag) headers['If-None-Match'] = cache.headers.etag;
    if (cache?.headers['last-modified']) headers['If-Modified-Since'] = cache.headers['last-modified'];
    const sentAt = now();
    const response = await fetch(source.feed, { signal, headers });
    const receivedAt = now();
    const unchanged = cache !== null && response.status === 304;
    if (!unchanged && !response.ok) {
      response.body?.cancel().catch(() => {}); // Frees the connection.
      throw Object.assign(new Error(`The feed answered with status ${response.status}`), { headers: readHeaders(response, ['retry-after', 'date']) });
    }
    const items = unchanged ? cache.items : parse(await response.text(), source);
    // A 304 repeats only the headers that changed.
    const kept = { ...(unchanged && cache.headers), ...readHeaders(response, ['cache-control', 'expires', 'etag', 'last-modified']) };
    const wait = afterSuccess({ ...kept, ...readHeaders(response, ['age', 'date']) }, { sentAt, receivedAt });
    return { wait, cache: { items, headers: kept, fetchedAt: now() } };
  }

  async function refresh() {
    attemptedAt = now();
    dueAt = null;
    controller = new AbortController();
    const { signal } = controller;
    const limit = setTimeout(() => controller.abort(new Error(`The feed did not answer within ${TIMEOUT / 1000} seconds`)), TIMEOUT);
    let wait;
    let observed = false;
    try {
      const result = await request(signal);
      if (stopped) return;
      ({ wait, cache } = result);
      failure = null;
      failures = 0;
      observed = true;
    } catch (error) {
      if (stopped) return;
      failure = error.message || 'The feed could not be read';
      wait = afterFailure(++failures, error.headers ?? {}, now());
    } finally {
      clearTimeout(limit);
    }
    wait = Math.max(wait, source.minWait ?? 0);
    duration = now() - attemptedAt;
    dueAt = now() + wait;
    timer = setTimeout(refresh, wait);
    onResult(observed ? cache : null);
  }

  return {
    start: refresh,
    stop() {
      stopped = true;
      dueAt = null;
      clearTimeout(timer);
      controller?.abort();
    },
    answered: () => cache !== null || failure !== null,
    read: () => ({
      items: cache?.items ?? [],
      status: {
        id: source.id,
        fetchedAt: cache?.fetchedAt ?? null,
        stale: Boolean(cache && failure),
        error: failure ?? (cache ? null : 'The feed has not answered yet'),
      },
    }),
    /** For the public status, so it says how often a feed failed but never why. */
    describe: () => ({
      id: source.id,
      lastAttemptAt: attemptedAt,
      lastSuccessAt: cache?.fetchedAt ?? null,
      nextDueAt: dueAt,
      durationMs: duration,
      items: cache?.items.length ?? 0,
      consecutiveFailures: failures,
    }),
  };
}

/** Delays in milliseconds. The 95th percentile is the nearest measured one, so with few samples it is the slowest. */
function summarize(delays) {
  const sorted = delays.toSorted((a, b) => a - b);
  const { length } = sorted;
  if (!length) return { samples: 0, medianMs: null, p95Ms: null };
  return {
    samples: length,
    medianMs: Math.round((sorted[(length - 1) >> 1] + sorted[length >> 1]) / 2),
    p95Ms: sorted[Math.ceil(length * 0.95) - 1],
  };
}

/**
 * Collects every feed in the background from `start` until `stop`. Page requests only read what is held.
 * Every source has its own schedule and failure, so one outage leaves the rest alone.
 * Without an `archive`, nothing is stored and the archive fields stay empty.
 */
export function createNewsService({ fetch = globalThis.fetch, now = () => Date.now(), archive = null } = {}) {
  const readers = sources.map((source) => createSource(source, { fetch, now, onResult }));
  const editions = archive?.saveEdition ? createEditions(archive) : null;
  const subscribers = new Set();
  const unsaved = new Map(); // Sightings the archive has not accepted yet, by article id.
  const ready = Promise.withResolvers();
  const watchedSince = new Map(); // When each source first loaded in this run.
  let saved = true;
  let sightings = null; // Read for the status at most once per feed result.
  let answer = null; // The current news, encoded once for every page that asks.
  let startedAt = null;
  let stopped = false;

  /** Also runs after a failed fetch, which prunes the archive and retries what an earlier write left. */
  function save(observed) {
    if (!archive) return;
    sightings = null;
    const time = now();
    for (const item of observed?.items ?? []) {
      unsaved.set(item.id, { item, firstSeen: unsaved.get(item.id)?.firstSeen ?? observed.fetchedAt, lastSeen: observed.fetchedAt });
    }
    saved = archive.record([...unsaved.values()], time);
    // While the file is unusable, keep no more than it would.
    for (const [id, { lastSeen }] of unsaved) if (saved || lastSeen < time - RETENTION) unsaved.delete(id);
  }

  function onResult(observed) {
    answer = null; // First, because subscribers make every page ask again.
    for (const { id, lastSuccessAt } of readers.map((r) => r.describe())) {
      if (lastSuccessAt !== null && !watchedSince.has(id)) watchedSince.set(id, lastSuccessAt);
    }
    save(observed);
    // Every attempt on a locked file blocks the server, so one per result is enough. An edition that is due waits for the next.
    if (saved) editions?.update({ observed, now: now(), startedAt, statuses: () => readers.map((r) => r.read().status), read: () => current().body });
    if (readers.some((r) => r.read().status.fetchedAt !== null) || readers.every((r) => r.answered())) ready.resolve();
    for (const { change } of subscribers) change();
  }

  function start() {
    if (startedAt !== null || stopped) return;
    startedAt = now();
    for (const reader of readers) reader.start();
  }

  /** `loaded` holds the sources whose feed has been read in this run. */
  function readArchive(items, loaded) {
    if (!archive) return { archiveItems: [], archiveSince: null, archiveError: false };
    const unknown = { mark: null, error: true };
    if (stopped) return { archiveItems: [], archiveSince: null, archiveError: true, ...(editions && { editions: unknown }) }; // Reading would open the file again.
    const stored = archive.read(items, now());
    const withdrawn = completeSources(loaded);
    return {
      archiveItems: stored.items.filter((i) => !withdrawn.has(i.source)), archiveSince: stored.since, archiveError: !saved || !stored.ok,
      // Pages read the editions themselves only when the mark is a new one.
      ...(editions && { editions: stored.ok ? editions.describe(now(), saved) : unknown }),
    };
  }

  /** Sources that have been read and list everything they stand by. What is missing from them was withdrawn or revised. */
  const completeSources = (loaded) => new Set(sources.filter((s) => s.complete && loaded.has(s.id)).map((s) => s.id));

  function held() {
    const results = readers.map((r) => r.read());
    const loaded = new Set(results.filter((r) => r.status.fetchedAt !== null).map((r) => r.status.id));
    return { results, loaded, items: results.flatMap((r) => r.items) };
  }

  function current() {
    const { results, loaded, items } = held();
    return { status: loaded.size ? 200 : 502, body: { items, sources: results.map((r) => r.status), ...readArchive(items, loaded) } };
  }

  /**
   * The time from an article's publication to this server's first sight of it, as far as it can be told.
   * Only articles published after the source first loaded in this run count. Anything older was in the first
   * snapshot, was missed while the server was down, or was added late with an old date.
   */
  function latency(id) {
    const since = watchedSince.get(id) ?? null;
    const delays = since === null ? [] : (sightings?.rows ?? [])
      .filter((row) => row.source === id && row.publishedAt > since && row.publishedAt <= row.firstSeen)
      .map((row) => row.firstSeen - row.publishedAt);
    return { since, ...summarize(delays) };
  }

  return {
    start,

    /** The saved briefings of the last seven completed UTC dates. Only reads. */
    editions() {
      if (!editions) return { editions: [], error: false };
      if (stopped) return { editions: [], error: true };
      const { loaded, items } = held();
      const complete = completeSources(loaded);
      const listed = new Set(items.map((item) => item.id));
      return editions.list(now(), ({ id, source }) => complete.has(source) && !listed.has(id));
    },

    /** Freshness and health for a public page: numbers only, no addresses, paths or error texts. Starts nothing. */
    status() {
      if (archive && startedAt !== null && !stopped) sightings ??= archive.firstSightings();
      const described = readers.map((r) => r.describe());
      return {
        now: now(),
        collector: {
          state: stopped ? 'stopped' : startedAt === null ? 'idle' : 'running',
          startedAt,
          degraded: described.some((s) => s.consecutiveFailures > 0),
        },
        archive: { enabled: archive !== null, degraded: !saved || sightings?.ok === false, unsaved: unsaved.size },
        sources: described.map((s) => ({ ...s, latency: latency(s.id) })),
      };
    },

    /** Ends everything this service holds. It cannot be started again. */
    stop() {
      if (stopped) return;
      stopped = true;
      answer = null;
      for (const reader of readers) reader.stop();
      if (unsaved.size) save(null);
      archive?.close();
      ready.resolve();
      for (const { close } of [...subscribers]) close();
      subscribers.clear();
    },

    /** Waits only until the first feed has loaded, or all have failed. */
    async get() {
      start();
      await ready.promise;
      return current();
    },

    /** The same as `get`, with the body as JSON bytes. Reading the archive is slow, so callers share one answer until the next feed result. */
    async getEncoded() {
      start();
      await ready.promise;
      const time = now();
      if (!answer || Math.abs(time - answer.at) >= ANSWER_AGE) { // The clock can also be set back.
        const { status, body } = current();
        answer = { at: time, status, body: Buffer.from(JSON.stringify(body)) };
      }
      return answer;
    },

    /** Calls `change` after every feed result, good or bad, and `close` when the service stops. Returns how to leave. */
    subscribe(subscriber) {
      if (stopped) subscriber.close();
      else subscribers.add(subscriber);
      return () => { subscribers.delete(subscriber); };
    },
  };
}

function refused(request, response) {
  if (request.method === 'GET') return false;
  response.writeHead(405, { Allow: 'GET' }).end();
  return true;
}

/** `body` is JSON text or bytes. */
function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(body);
}

/** `GET /api/news` */
export function newsHandler(service) {
  return async (request, response) => {
    if (refused(request, response)) return;
    const { status, body } = await service.getEncoded();
    sendJson(response, status, body);
  };
}

/** `GET /api/news/editions` */
export function editionsHandler(service) {
  return (request, response) => {
    if (!refused(request, response)) sendJson(response, 200, JSON.stringify(service.editions()));
  };
}

/** `GET /api/news/status` */
export function statusHandler(service) {
  return (request, response) => {
    if (!refused(request, response)) sendJson(response, 200, JSON.stringify(service.status()));
  };
}

/** `GET /api/news/stream`: server-sent events that say when to read `/api/news` again. They carry no news themselves. */
export function streamHandler(service) {
  const open = new Set();
  return (request, response) => {
    if (refused(request, response)) return;
    if (open.size >= STREAM_LIMIT) { // The page then checks the news on a timer, and tries the stream again later.
      response.writeHead(503, { 'Retry-After': String(STREAM_RETRY), 'Cache-Control': 'no-store' }).end();
      return;
    }
    open.add(response);
    // A page that stopped reading is dropped. Its browser reconnects if it is still there.
    const send = (text) => (response.writableLength > UNREAD_LIMIT ? response.destroy() : response.write(text));
    const heartbeat = setInterval(() => send(': heartbeat\n\n'), HEARTBEAT);
    let leave = () => {};
    response.on('close', () => {
      open.delete(response);
      clearInterval(heartbeat);
      leave();
    });
    // The last header tells nginx and similar proxies to pass each message on at once.
    response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    send(': connected\n\n'); // Sends the headers now, so the browser reports the stream as open.
    leave = service.subscribe({ change: () => send('data: change\n\n'), close: () => response.end() });
  };
}
