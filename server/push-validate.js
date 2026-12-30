import { createECDH, ECDH } from 'node:crypto';
import { isIP } from 'node:net';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { SUBJECTS } from '../src/layers/lib.js';

export const MAX_BODY_BYTES = 16 * 1024;
export const MAX_ENDPOINT_LENGTH = 2048;

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const ZONE_RE = /^[A-Za-z0-9_+\/-]{1,100}$/;
const LEVELS = new Set(['high', 'medium', 'all']);
const VALID_COUNTRIES = new Set(directory.map((c) => c.slug));
const VALID_SUBJECTS = new Set(Object.keys(SUBJECTS));
const TOP_KEYS = new Set(['subscription', 'prefs', 'breaking', 'daily', 'time', 'zone']);
const SUB_KEYS = new Set(['endpoint', 'keys']);
const KEY_KEYS = new Set(['p256dh', 'auth']);
const PREF_KEYS = new Set(['countries', 'subjects', 'level', 'paused']);
const PAYLOAD_KEYS = new Set(['kind', 'title', 'body', 'tag', 'url']);

// Exact known HTTPS Web Push provider hosts and path prefixes (no wildcards, no custom ports, no queries).
const PUSH_PROVIDERS = new Map([
  ['fcm.googleapis.com', ['/fcm/send/', '/wp/']],
  ['updates.push.services.mozilla.com', ['/wpush/v1/', '/wpush/v2/']],
  ['web.push.apple.com', ['/']],
]);

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

const hasOnlyKeys = (obj, allowed) => Object.keys(obj).every((key) => allowed.has(key));

function decodeBase64Url(value, expectedBytes) {
  if (typeof value !== 'string' || !BASE64URL_RE.test(value)) return null;
  const buf = Buffer.from(value, 'base64url');
  if (buf.length !== expectedBytes || buf.toString('base64url') !== value) return null;
  return buf;
}

const isLoopbackHost = (host) => {
  const bare = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  return bare === 'localhost' || bare.endsWith('.localhost') || bare === '::1' || (isIP(bare) === 4 && bare.startsWith('127.'));
};

/** Validates an exact https:// origin (no path, query, fragment, userinfo, custom port, or loopback host). */
export function parseHttpsOrigin(value, { allowLoopback = false } = {}) {
  if (typeof value !== 'string' || !value) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) {
    return null;
  }
  if (!allowLoopback && isLoopbackHost(url.hostname)) return null;
  return url.origin;
}

/** Validates VAPID config loaded from config.json, including keypair consistency. */
export function validateVapidConfig(raw) {
  if (!isPlainObject(raw)) return null;
  const origin = parseHttpsOrigin(raw.origin);
  const publicBuf = decodeBase64Url(raw.publicKey, 65);
  const privateBuf = decodeBase64Url(raw.privateKey, 32);
  if (!origin || !publicBuf || !privateBuf || publicBuf[0] !== 0x04) return null;
  try {
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(privateBuf);
    if (!ecdh.getPublicKey().equals(publicBuf)) return null;
  } catch {
    return null;
  }
  return { origin, publicKey: raw.publicKey, privateKey: raw.privateKey };
}

/** Extracts a 32-byte base64url (43-char) bearer token from Authorization header. */
export function readBearerToken(header) {
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer ([^\s]+)$/);
  if (!match || !TOKEN_RE.test(match[1])) return null;
  const buf = Buffer.from(match[1], 'base64url');
  if (buf.length !== 32 || buf.toString('base64url') !== match[1]) return null;
  return match[1];
}

/** Validates a Web Push subscription endpoint against exact known HTTPS provider hosts and path prefixes. */
export function isAllowedEndpoint(value) {
  if (typeof value !== 'string' || !value || value.length > MAX_ENDPOINT_LENGTH) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) return false;
  const prefixes = PUSH_PROVIDERS.get(url.hostname);
  if (!prefixes) return false;
  if (value !== `${url.origin}${url.pathname}`) return false;
  const rawPath = value.slice(url.origin.length);
  if (!rawPath.startsWith('/') || rawPath.includes('..') || rawPath.includes('//') || rawPath.includes('\\')
    || /%2e|%2f|%5c/i.test(rawPath)) {
    return false;
  }
  return prefixes.some((prefix) => rawPath.startsWith(prefix) && rawPath.length > prefix.length);
}

/** Validates a subscription object `{ endpoint, keys: { p256dh, auth } }`. */
export function validateSubscription(input) {
  if (!isPlainObject(input) || !hasOnlyKeys(input, SUB_KEYS)) return null;
  if (!isAllowedEndpoint(input.endpoint)) return null;
  if (!isPlainObject(input.keys) || !hasOnlyKeys(input.keys, KEY_KEYS)) return null;
  const p256dh = decodeBase64Url(input.keys.p256dh, 65);
  const auth = decodeBase64Url(input.keys.auth, 16);
  if (!p256dh || p256dh[0] !== 0x04 || !auth) return null;
  try {
    ECDH.convertKey(p256dh, 'prime256v1', 'buffer', 'buffer', 'uncompressed');
  } catch {
    return null;
  }
  return { endpoint: input.endpoint, keys: { p256dh: input.keys.p256dh, auth: input.keys.auth } };
}

function validateUniqueList(input, validSet) {
  if (!Array.isArray(input) || input.length > validSet.size) return null;
  const seen = new Set();
  const out = [];
  for (const item of input) {
    if (typeof item !== 'string' || !validSet.has(item) || seen.has(item)) return null;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function isValidZone(zone) {
  if (typeof zone !== 'string' || !ZONE_RE.test(zone)) return false;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Validates the full PUT /api/push JSON body. Returns normalized record or null. */
export function validatePutBody(input) {
  if (!isPlainObject(input) || !hasOnlyKeys(input, TOP_KEYS)) return null;
  const subscription = validateSubscription(input.subscription);
  if (!subscription) return null;

  if (!isPlainObject(input.prefs) || !hasOnlyKeys(input.prefs, PREF_KEYS)) return null;
  const countries = validateUniqueList(input.prefs.countries, VALID_COUNTRIES);
  const subjects = validateUniqueList(input.prefs.subjects, VALID_SUBJECTS);
  if (!countries || !subjects) return null;
  if (typeof input.prefs.level !== 'string' || !LEVELS.has(input.prefs.level)) return null;
  if (typeof input.prefs.paused !== 'boolean') return null;

  if (typeof input.breaking !== 'boolean' || typeof input.daily !== 'boolean') return null;
  if (!input.breaking && !input.daily) return null;
  if (typeof input.time !== 'string' || !TIME_RE.test(input.time)) return null;
  if (!isValidZone(input.zone)) return null;

  const prefs = { countries, subjects, level: input.prefs.level, paused: input.prefs.paused };
  return {
    subscription,
    prefs,
    breaking: input.breaking,
    daily: input.daily,
    time: input.time,
    zone: input.zone,
  };
}

/** Canonical settings key used to decide whether a PUT preserves or resets opaque delivery state. */
export function settingsKey(record) {
  return JSON.stringify({
    subscription: record.subscription,
    prefs: {
      countries: [...record.prefs.countries].sort(),
      subjects: [...record.prefs.subjects].sort(),
      level: record.prefs.level,
      paused: record.prefs.paused,
    },
    breaking: record.breaking,
    daily: record.daily,
    time: record.time,
    zone: record.zone,
  });
}

/** Validates outbound notification payload `{ kind, title, body, tag, url }`. */
export function validatePayload(payload) {
  if (!isPlainObject(payload) || !hasOnlyKeys(payload, PAYLOAD_KEYS)) return null;
  if (payload.kind !== 'breaking' && payload.kind !== 'daily' && payload.kind !== 'test') return null;
  for (const field of ['title', 'body', 'tag', 'url']) {
    if (typeof payload[field] !== 'string') return null;
  }
  return {
    kind: payload.kind,
    title: payload.title,
    body: payload.body,
    tag: payload.tag,
    url: payload.url,
  };
}
