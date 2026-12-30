// Checks a running Meridian from outside, with GET requests only. Guide: docs/monitoring.md
// It imports nothing from this repository, so the file also works when copied alone to another machine.
import { realpathSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const DEFAULT_BASE = 'https://meridian.felipejmiranda.com';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const TIMEOUT = 10 * SECOND; // For one attempt of one check, with everything it reads.
const RETRIES = [2 * SECOND, 5 * SECOND]; // The pauses before the second and third attempt.
const BODY_LIMIT = 32 * 1024 * 1024;
const WAIT_LIMIT = 900; // Seconds.
const WAIT_PAUSE = 10 * SECOND;

// The scheduler caps HTTP waits at five minutes unless a source sets a longer minWait (currently up to ten), and gives up on a request after ten seconds.
const OVERDUE = 2 * MINUTE; // Later than its own plan by this much, the collector is stuck.
const NEWS_LIMIT = 10 * MINUTE; // At least one source must have loaded within this time.
const SOURCE_LIMIT = 30 * MINUTE; // A source without success for longer is broken, not just unlucky.
const FUTURE = MINUTE; // Times further ahead of the server's own clock prove nothing.
const DRIFT_WARNING = 30 * SECOND;
const DRIFT_LIMIT = 5 * MINUTE;

const OK = 0;
const DEGRADED = 1;
const FAILED = 2;
const NAMES = ['OK', 'DEGRADED', 'FAILED'];
const note = (level, text) => ({ level, text });
const worst = (notes) => Math.max(...notes.map((n) => n.level));

/** Its message is safe to print. A `final` one is not worth another attempt. */
class Problem extends Error {
  constructor(message, { final = false } = {}) {
    super(message);
    this.final = final;
  }
}

const isLoopback = (host) => host === 'localhost' || host === '[::1]' || (isIPv4(host) && host.startsWith('127.'));

/** Returns only an origin. The messages do not repeat the address, because it could hold a password. */
function readBase(value) {
  const url = URL.parse(value);
  if (!url) throw new Error('--base must be a full address, such as https://example.org');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopback(url.hostname))) {
    throw new Error('--base must use https. Only this machine can be checked over http, such as http://localhost:4174');
  }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('--base must have no user, path, query or fragment');
  }
  return url.origin;
}

export function readOptions(args) {
  const { values } = parseArgs({ args, options: {
    base: { type: 'string', default: DEFAULT_BASE },
    live: { type: 'boolean', default: false },
    strict: { type: 'boolean', default: false },
    wait: { type: 'string', default: '0' },
  } });
  if (!/^\d+$/.test(values.wait) || Number(values.wait) > WAIT_LIMIT) throw new Error(`--wait must be a number of seconds from 0 to ${WAIT_LIMIT}`);
  return { ...values, base: readBase(values.base), wait: Number(values.wait) * SECOND };
}

function duration(ms) {
  if (ms < 2 * MINUTE) return `${Math.max(Math.round(ms / SECOND), 0)} s`;
  return ms < 120 * MINUTE ? `${Math.floor(ms / MINUTE)} min` : `${Math.floor(ms / 60 / MINUTE)} h`;
}

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isTime = (value) => value === null || isCount(value);
/** Source names are printed, so they must not be able to form a GitHub workflow command. */
const isSource = (s) => /^[\w.-]{1,64}$/.test(s?.id ?? '') && [s.lastAttemptAt, s.lastSuccessAt, s.nextDueAt].every(isTime)
  && isCount(s.items) && isCount(s.consecutiveFailures);
const isStatus = (s) => isCount(s?.now) && isTime(s.collector?.startedAt) && typeof s.archive?.enabled === 'boolean' && typeof s.archive.degraded === 'boolean'
  && isCount(s.archive.unsaved) && Array.isArray(s.sources) && s.sources.every(isSource) && new Set(s.sources.map((x) => x.id)).size === s.sources.length;

function judgeSource(source, { now, startedAt }) {
  const { id, items, consecutiveFailures: failures, lastAttemptAt, lastSuccessAt, nextDueAt } = source;
  const planned = nextDueAt ?? lastAttemptAt ?? startedAt; // Without a due time, a request should be on its way.
  if (now - planned > OVERDUE) return note(FAILED, `${id}: the collector is stale, its next step is ${duration(now - planned)} overdue`);
  if (lastSuccessAt > now + FUTURE) return note(FAILED, `${id}: its last success lies in the future of the server, so its age is unknown`);
  const age = now - (lastSuccessAt ?? startedAt);
  const history = lastSuccessAt === null ? `never loaded since the start ${duration(age)} ago` : `last loaded ${duration(age)} ago`;
  const text = `${id}: ${failures ? `${failures} ${failures === 1 ? 'failure' : 'failures'} in a row, ` : ''}${items} items, ${history}`;
  if (age > SOURCE_LIMIT) return note(FAILED, text);
  return note(failures || lastSuccessAt === null || age > NEWS_LIMIT ? DEGRADED : OK, text);
}

/** A server time outside the request is off by at least the distance to it. A cached answer looks like a slow clock. */
function judgeClock(now, { sentAt, receivedAt }) {
  const drift = now < sentAt ? now - sentAt : Math.max(now - receivedAt, 0);
  const size = Math.abs(drift);
  if (size <= DRIFT_WARNING) return note(OK, 'the server clock agrees with this one');
  return note(size > DRIFT_LIMIT ? FAILED : DEGRADED, `the server clock is ${duration(size)} ${drift < 0 ? 'behind (or the answer is a cached one)' : 'ahead'}`);
}

/** Judges an answer of `/api/news/status`. Ages use the server's own clock, so clock drift is reported only once. */
export function judgeStatus(status, times) {
  if (!isStatus(status)) return [note(FAILED, 'the status does not have the expected form')];
  const { now, collector, archive, sources } = status;
  const notes = [judgeClock(now, times)];

  if (collector.state !== 'running' || collector.startedAt === null) {
    const state = ['idle', 'stopped'].includes(collector.state) ? collector.state : 'in an unknown state';
    return [...notes, note(FAILED, `the collector is ${state}`)];
  }
  notes.push(note(OK, `the collector has run for ${duration(now - collector.startedAt)}`));

  if (!archive.enabled) notes.push(note(DEGRADED, 'the archive is off'));
  else if (archive.degraded) notes.push(note(DEGRADED, `the archive cannot be used, ${archive.unsaved} articles wait to be stored`));
  else notes.push(note(OK, 'the archive stores articles'));

  notes.push(...sources.map((s) => judgeSource(s, { now, startedAt: collector.startedAt })));
  const loaded = sources.map((s) => s.lastSuccessAt).filter((time) => time !== null);
  if (!sources.length) notes.push(note(FAILED, 'the collector has no sources'));
  else if (!loaded.length) notes.push(note(FAILED, 'no source has loaded yet'));
  else if (now - Math.max(...loaded) > NEWS_LIMIT) notes.push(note(FAILED, `no source has loaded for ${duration(now - Math.max(...loaded))}`));
  return notes;
}

function expectAnswer(response, type) {
  const { status } = response;
  if (status !== 200) {
    // Everything else, such as a redirect to a login or a missing file, needs a person.
    throw new Problem(`answered with status ${status}`, { final: status < 500 && ![408, 425, 429].includes(status) });
  }
  if (type && !type.test(response.headers.get('content-type') ?? '')) throw new Problem('answered with the wrong content type');
}

/** Reads text until `enough` says so, or to the end. */
async function readText(response, enough = () => false) {
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new Problem('answered with too much data', { final: true });
    text += decoder.decode(chunk, { stream: true });
    if (enough(text)) break;
  }
  return text;
}

async function readJson(response) {
  expectAnswer(response, /^application\/json\b/i);
  const text = await readText(response);
  try {
    return JSON.parse(text);
  } catch {
    throw new Problem('answered with unreadable JSON');
  }
}

/** Every check gets `get`, which asks for a path of the site, and returns notes. */
const basicChecks = {
  async homepage({ get, base }) {
    const response = await get('/');
    expectAnswer(response, /^text\/html\b/i);
    const page = await readText(response);
    if (!/<title>\s*Meridian\s*<\/title>/i.test(page)) throw new Problem('is not the page of Meridian');
    const tag = page.match(/<script\b[^>]*\btype="module"[^>]*>/i)?.[0] ?? '';
    const script = URL.parse(tag.match(/\bsrc="([^"]+)"/i)?.[1] ?? '', base);
    if (!script || script.origin !== base || script.pathname === '/') throw new Problem('names no script of its own');
    try {
      expectAnswer(await get(script.pathname), /javascript/i);
    } catch (error) {
      throw error instanceof Problem ? new Problem(`its script ${error.message}`, error) : error;
    }
    return [note(OK, 'the page and its script load')];
  },

  async healthz({ get }) {
    const response = await get('/healthz');
    expectAnswer(response);
    if ((await readText(response)).trim() !== 'ok') throw new Problem('did not answer "ok"');
    return [note(OK, 'the server answers')];
  },

  async status({ get, now }) {
    const sentAt = now();
    const status = await readJson(await get('/api/news/status'));
    return judgeStatus(status, { sentAt, receivedAt: now() });
  },
};

const liveChecks = {
  async news({ get }) {
    const news = await readJson(await get('/api/news'));
    const good = (items) => Array.isArray(items) && items.every((i) => typeof i?.title === 'string' && typeof i.link === 'string');
    if (!good(news?.items) || !good(news.archiveItems) || !Array.isArray(news.sources)) throw new Problem('does not have the expected form');
    if (!news.sources.some((s) => isCount(s?.fetchedAt))) throw new Problem('holds no source that has loaded');
    const text = `${news.items.length} current and ${news.archiveItems.length} archived articles`;
    return [news.archiveError ? note(DEGRADED, `${text}, but the archive has an error`) : note(OK, text)];
  },

  async stream({ get }) {
    const response = await get('/api/news/stream');
    // The server's own limit on open streams. Pages then look for news on a timer.
    if (response.status === 503 && response.headers.has('retry-after')) return [note(DEGRADED, 'accepts no more connections for now')];
    expectAnswer(response, /^text\/event-stream\b/i);
    const start = await readText(response, (text) => text.includes('\n\n'));
    if (!/^(?::|data:).*\n\n/.test(start)) throw new Problem('ended without a message');
    return [note(OK, 'the first message arrives at once')];
  },
};

function describe(error) {
  if (error instanceof Problem) return error.message;
  const code = error?.cause?.code ?? error?.code;
  return /^[A-Z][A-Z\d_]*$/.test(code ?? '') ? `could not be reached (${code})` : 'could not be read';
}

async function attempt(check, { base, fetch, now, timeout }) {
  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(new Problem(`gave no complete answer within ${timeout / SECOND} seconds`)), timeout);
  const get = (path) => fetch(new URL(path, base).href, { signal, redirect: 'manual', cache: 'no-store' });
  try {
    return { notes: await check({ get, base, now }), final: false };
  } catch (error) {
    const cause = signal.aborted ? signal.reason : error;
    return { notes: [note(FAILED, describe(cause))], final: cause.final === true };
  } finally {
    clearTimeout(timer);
    controller.abort(); // Lets go of the stream and of any answer that was not read to its end.
  }
}

/** Repeats only a failure, because most of them pass: a tunnel reconnects, a phone wakes up, a server starts. */
async function persist(check, context) {
  let result = await attempt(check, context);
  for (const ms of RETRIES) {
    if (result.final || worst(result.notes) < FAILED) break;
    await context.sleep(ms);
    result = await attempt(check, context);
  }
  return result.notes;
}

async function runChecks(checks, context) {
  const results = await Promise.all(Object.entries(checks).map(async ([name, check]) => (await persist(check, context)).map((n) => ({ ...n, name }))));
  return results.flat();
}

/** Returns the exit code: 0 when the site works, also degraded, 1 when it does not, and 2 for wrong usage. */
export async function main(args, { env = process.env, print = console.log, fetch = globalThis.fetch, now = Date.now, sleep = pause, timeout = TIMEOUT } = {}) {
  let options;
  try {
    options = readOptions(args);
  } catch (error) {
    print(`${error.message}\nUsage: node monitor.mjs [--base ORIGIN] [--live] [--strict] [--wait SECONDS]`);
    return 2;
  }
  const { base, live, strict, wait } = options;
  const accepted = strict ? OK : DEGRADED;
  const checks = { ...basicChecks, ...(live && liveChecks) };
  const deadline = now() + wait;
  let notes;
  let level;
  for (;;) {
    notes = await runChecks(checks, { base, fetch, now, sleep, timeout });
    level = worst(notes);
    if (level <= accepted || now() + WAIT_PAUSE > deadline) break;
    print(`Not ready yet: ${NAMES[level]}`);
    await sleep(WAIT_PAUSE);
  }

  for (const n of notes) print(`${NAMES[n.level].padEnd(8)}  ${n.name.padEnd(8)}  ${n.text}`);
  if (env.GITHUB_ACTIONS === 'true') {
    for (const n of notes.filter((x) => x.level > OK)) print(`::${n.level === FAILED ? 'error' : 'warning'} title=Meridian ${n.name}::${n.text}`);
  }
  print(`Result: ${NAMES[level]} for ${base}`);
  return level <= accepted ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) process.exitCode = await main(process.argv.slice(2));
