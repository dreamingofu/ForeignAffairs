// Opt-in Web Push client for Meridian. Browser-generated token persisted locally; never logs secrets.
import { desktopStatus } from './state.js';

export const PUSH_STORAGE_KEY = 'meridian.push.v1';
export const DEFAULT_TIME = '08:00';
export const SW_URL = './meridian-sw.js';

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const MIN_DAILY_TS = Date.UTC(2020, 0, 1);
const MAX_DAILY_FUTURE_MS = 24 * 3600e3;
const WORKER_ACTIVATE_TIMEOUT_MS = 10e3;

let syncChain = Promise.resolve();

function safeStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Serializes push mutations within this tab and across tabs when Web Locks are available. */
function runSerialized(task, locks = globalThis.navigator?.locks) {
  const exec = () => (typeof locks?.request === 'function'
    ? locks.request('meridian-watch-push-sync', () => task())
    : task());
  const next = syncChain.then(exec, exec);
  syncChain = next.catch(() => {});
  return next;
}

export function defaultZone() {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidZone(z) ? z : 'UTC';
  } catch {
    return 'UTC';
  }
}

export function isValidTime(value) {
  return typeof value === 'string' && TIME_RE.test(value);
}

export function isValidZone(zone) {
  if (typeof zone !== 'string' || !zone.trim()) return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(input) {
  const padded = String(input ?? '').replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (String(input ?? '').length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

/** Generates a 32-byte random device bearer token encoded as 43 base64url chars. */
export function generateToken(cryptoObj = globalThis.crypto) {
  if (typeof cryptoObj?.getRandomValues !== 'function') {
    throw new Error('Secure random generator unavailable');
  }
  const bytes = new Uint8Array(32);
  cryptoObj.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function defaultPushConfig() {
  return {
    token: '',
    breaking: false,
    daily: false,
    time: DEFAULT_TIME,
    zone: defaultZone(),
    syncedAt: null,
    pendingSync: false,
    pendingDelete: false,
  };
}

export function normalizePushConfig(input) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  return {
    token: typeof src.token === 'string' && TOKEN_RE.test(src.token) ? src.token : '',
    breaking: src.breaking === true,
    daily: src.daily === true,
    time: isValidTime(src.time) ? src.time : DEFAULT_TIME,
    zone: isValidZone(src.zone) ? src.zone : defaultZone(),
    syncedAt: Number.isFinite(src.syncedAt) && src.syncedAt > 0 ? src.syncedAt : null,
    pendingSync: src.pendingSync === true,
    pendingDelete: src.pendingDelete === true,
  };
}

export function readPushConfig(storage = safeStorage()) {
  if (!storage) return defaultPushConfig();
  try {
    const raw = storage.getItem(PUSH_STORAGE_KEY);
    if (!raw) return defaultPushConfig();
    return normalizePushConfig(JSON.parse(raw));
  } catch {
    return defaultPushConfig();
  }
}

export function tryWritePushConfig(config, storage = safeStorage()) {
  const clean = normalizePushConfig(config);
  if (!storage) return { ok: false, config: clean };
  try {
    storage.setItem(PUSH_STORAGE_KEY, JSON.stringify(clean));
    return { ok: true, config: clean };
  } catch {
    return { ok: false, config: clean };
  }
}

export function writePushConfig(config, storage = safeStorage()) {
  return tryWritePushConfig(config, storage).config;
}

/** Listens for cross-tab changes to meridian.push.v1. */
export function subscribePushConfig(onChange, { target = globalThis, storage = safeStorage() } = {}) {
  if (!target?.addEventListener) return () => {};
  const listener = (event) => {
    if (event.key !== PUSH_STORAGE_KEY && event.key !== null) return;
    onChange(readPushConfig(storage));
  };
  target.addEventListener('storage', listener);
  return () => target.removeEventListener?.('storage', listener);
}

export function parseDailyRoute(hash, now = Date.now()) {
  const [name = '', param = ''] = String(hash ?? '').replace(/^#\/?/, '').split('/');
  if (name !== 'daily') return { open: false, now: null };
  if (/^\d+$/.test(param)) {
    const ts = Number(param);
    if (Number.isSafeInteger(ts) && ts >= MIN_DAILY_TS && ts <= now + MAX_DAILY_FUTURE_MS) {
      return { open: true, now: ts };
    }
  }
  return { open: true, now: null };
}

function serializeSubscription(sub) {
  const json = typeof sub?.toJSON === 'function' ? sub.toJSON() : sub;
  const endpoint = json?.endpoint;
  const p256dh = json?.keys?.p256dh;
  const auth = json?.keys?.auth;
  if (typeof endpoint !== 'string' || typeof p256dh !== 'string' || typeof auth !== 'string') return null;
  return { endpoint, keys: { p256dh, auth } };
}

export function buildPushPayload({ subscription, prefs, config }) {
  const sub = serializeSubscription(subscription);
  if (!sub) return null;
  return {
    subscription: sub,
    prefs: {
      countries: Array.isArray(prefs?.countries) ? prefs.countries : [],
      subjects: Array.isArray(prefs?.subjects) ? prefs.subjects : [],
      level: typeof prefs?.level === 'string' ? prefs.level : 'high',
      paused: prefs?.paused === true,
    },
    breaking: config?.breaking === true,
    daily: config?.daily === true,
    time: isValidTime(config?.time) ? config.time : DEFAULT_TIME,
    zone: isValidZone(config?.zone) ? config.zone : defaultZone(),
  };
}

export async function checkPushAvailability({
  fetchFn = globalThis.fetch,
  navigatorObj = globalThis.navigator,
  NotificationCtor = globalThis.Notification,
  PushManagerCtor = globalThis.PushManager,
  cryptoObj = globalThis.crypto,
  isSecureContext = globalThis.isSecureContext ?? true,
} = {}) {
  if (!isSecureContext || !navigatorObj?.serviceWorker || !NotificationCtor || !PushManagerCtor || typeof cryptoObj?.getRandomValues !== 'function') {
    return { available: false, reason: 'unsupported', publicKey: null, message: 'Background alerts are not supported in this browser. Open-tab alerts still work.' };
  }
  if (navigatorObj.onLine === false) {
    return { available: false, reason: 'offline', publicKey: null, message: 'You appear offline. Reconnect to set up background alerts.' };
  }
  if (typeof fetchFn !== 'function') {
    return { available: false, reason: 'error', publicKey: null, message: 'Could not reach Meridian push settings right now.' };
  }
  try {
    const response = await fetchFn('/api/push', { method: 'GET' });
    if (!response.ok) {
      return { available: false, reason: 'error', publicKey: null, message: 'Could not check background alert availability.' };
    }
    const data = await response.json();
    if (!data?.enabled || typeof data.publicKey !== 'string' || !data.publicKey) {
      return { available: false, reason: 'disabled', publicKey: null, message: 'Background alerts are not enabled on this Meridian server yet.' };
    }
    return { available: true, reason: 'ready', publicKey: data.publicKey, message: '' };
  } catch {
    return { available: false, reason: 'offline', publicKey: null, message: 'Could not reach this Meridian server. Check your connection and try again.' };
  }
}

function waitForActiveWorker(reg, timeoutMs = WORKER_ACTIVATE_TIMEOUT_MS) {
  if (!reg) return Promise.reject(new Error('No service worker registration'));
  if (reg.active?.state === 'activated') return Promise.resolve(reg);
  const worker = reg.installing ?? reg.waiting ?? reg.active;
  if (!worker || typeof worker.addEventListener !== 'function') {
    return Promise.reject(new Error('Service worker has no active worker'));
  }
  if (worker.state === 'activated') return Promise.resolve(reg);
  if (worker.state === 'redundant') return Promise.reject(new Error('Service worker failed to activate'));

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      worker.removeEventListener?.('statechange', onChange);
      reject(new Error('Service worker activation timed out'));
    }, timeoutMs);
    const onChange = () => {
      if (worker.state === 'activated') {
        clearTimeout(timer);
        worker.removeEventListener?.('statechange', onChange);
        resolve(reg);
      } else if (worker.state === 'redundant') {
        clearTimeout(timer);
        worker.removeEventListener?.('statechange', onChange);
        reject(new Error('Service worker became redundant'));
      }
    };
    worker.addEventListener('statechange', onChange);
  });
}

async function getRegistration(navigatorObj, registerIfMissing) {
  const sw = navigatorObj?.serviceWorker;
  if (!sw) return null;
  if (registerIfMissing) {
    if (typeof sw.register !== 'function') return null;
    const reg = await sw.register(SW_URL);
    return waitForActiveWorker(reg);
  }
  // Never await sw.ready when no registration exists (it hangs forever).
  if (typeof sw.getRegistration === 'function') {
    const reg = await sw.getRegistration(SW_URL);
    return reg ?? null;
  }
  return null;
}

async function deleteOnServer(token, fetchFn) {
  if (!TOKEN_RE.test(token)) return { ok: true, status: 204 };
  const response = await fetchFn('/api/push', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return { ok: response.ok || response.status === 204, status: response.status };
}

async function performOptOut({ prev, merged, storage, navigatorObj, fetchFn, successMessage }) {
  // Always unsubscribe locally first so opting out immediately stops local push even if DELETE fails.
  try {
    const reg = await getRegistration(navigatorObj, false);
    const sub = await reg?.pushManager?.getSubscription?.();
    await sub?.unsubscribe?.();
  } catch {
    // Continue with server delete attempt.
  }

  let serverOk = true;
  if (prev.token) {
    try {
      const res = await deleteOnServer(prev.token, fetchFn);
      serverOk = res.ok;
    } catch {
      serverOk = false;
    }
  }

  const saved = writePushConfig({
    ...merged,
    token: serverOk ? '' : prev.token,
    breaking: false,
    daily: false,
    pendingSync: false,
    pendingDelete: !serverOk,
    syncedAt: null,
  }, storage);

  if (!serverOk) {
    return {
      ok: false,
      config: saved,
      message: 'Turned off on this device, but Meridian could not confirm removal yet. We will retry when online.',
    };
  }
  return { ok: true, config: saved, message: successMessage };
}

/** Saves opt-in breaking/daily flags and schedule. Sends DELETE with no body when both flags are false. */
export function savePushPreference({
  prefs,
  nextConfig,
  publicKey,
  storage = safeStorage(),
  navigatorObj = globalThis.navigator,
  NotificationCtor = globalThis.Notification,
  fetchFn = globalThis.fetch,
  cryptoObj = globalThis.crypto,
  now = Date.now(),
}) {
  return runSerialized(async () => {
    const prev = readPushConfig(storage);
    const merged = normalizePushConfig({ ...prev, ...nextConfig });

    if (!merged.breaking && !merged.daily) {
      return performOptOut({
        prev,
        merged,
        storage,
        navigatorObj,
        fetchFn,
        successMessage: 'Background alerts turned off for this device.',
      });
    }

    if (navigatorObj?.onLine === false) {
      return { ok: false, config: prev, message: 'You appear offline. Reconnect to save background alerts.' };
    }
    if (!publicKey) {
      return { ok: false, config: prev, message: 'Background alerts are not ready on this Meridian server.' };
    }

    let token = TOKEN_RE.test(prev.token) ? prev.token : '';
    if (!token) {
      try {
        token = generateToken(cryptoObj);
      } catch {
        return { ok: false, config: prev, message: 'This browser could not create a secure device key.' };
      }
    }
    // Persist both the token and intended config before any subscription or PUT.
    const configPersist = tryWritePushConfig({
      ...merged,
      token,
      pendingSync: false,
      pendingDelete: false,
      syncedAt: prev.syncedAt,
    }, storage);
    if (!configPersist.ok) {
      return {
        ok: false,
        config: prev,
        message: 'Browser storage is unavailable, so background alerts cannot be saved safely on this device.',
      };
    }

    let permission = desktopStatus(NotificationCtor);
    // Direct user gesture only. Never auto-prompt on load or storage sync.
    if (permission === 'default' && typeof NotificationCtor?.requestPermission === 'function') {
      try {
        permission = await NotificationCtor.requestPermission();
      } catch {
        permission = desktopStatus(NotificationCtor);
      }
    }
    if (permission !== 'granted') {
      writePushConfig(prev, storage);
      return {
        ok: false,
        config: prev,
        permission,
        message: permission === 'denied'
          ? 'Notifications are blocked in browser settings. Open-tab alerts still work.'
          : 'Notification permission was not granted. Open-tab alerts still work.',
      };
    }

    let subscription = null;
    let createdSubscription = false;
    try {
      const reg = await getRegistration(navigatorObj, true);
      if (!reg?.pushManager) throw new Error('PushManager unavailable');
      subscription = await reg.pushManager.getSubscription();
      if (!subscription) {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToBytes(publicKey),
        });
        createdSubscription = true;
      }
    } catch {
      writePushConfig(prev, storage);
      return { ok: false, config: prev, message: 'Could not register this browser for background alerts.' };
    }

    const rollback = async () => {
      if (createdSubscription) {
        try { await subscription?.unsubscribe?.(); } catch { /* ignore */ }
      }
      writePushConfig(prev, storage);
    };

    const payload = buildPushPayload({ subscription, prefs, config: merged });
    if (!payload) {
      await rollback();
      return { ok: false, config: prev, message: 'The browser subscription could not be read.' };
    }

    try {
      const response = await fetchFn('/api/push', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        await rollback();
        return { ok: false, config: prev, status: response.status, message: 'Meridian could not save your background alert settings.' };
      }
    } catch {
      await rollback();
      return { ok: false, config: prev, message: 'Could not reach Meridian to save background alert settings.' };
    }

    const finalPersist = tryWritePushConfig({
      ...merged,
      token,
      pendingSync: false,
      pendingDelete: false,
      syncedAt: now,
    }, storage);
    if (!finalPersist.ok) {
      await rollback();
      try { await deleteOnServer(token, fetchFn); } catch { /* ignore */ }
      return {
        ok: false,
        config: prev,
        message: 'Browser storage is unavailable, so background alerts were rolled back on this device.',
      };
    }

    return { ok: true, config: finalPersist.config, permission, message: 'Background alerts saved for this device.' };
  });
}

async function performSyncPut({ config, prefs, storage, navigatorObj, fetchFn, now }) {
  if (navigatorObj?.onLine === false) {
    writePushConfig({ ...config, pendingSync: true }, storage);
    return { ok: false, pendingSync: true, message: 'Offline. Background alert rules will sync when you reconnect.' };
  }
  try {
    const reg = await getRegistration(navigatorObj, false);
    const subscription = await reg?.pushManager?.getSubscription?.();
    const payload = buildPushPayload({ subscription, prefs, config });
    if (!payload) {
      writePushConfig({ ...config, pendingSync: true }, storage);
      return { ok: false, pendingSync: true, message: 'Browser push subscription is unavailable. Open Manage to update background alerts.' };
    }
    const response = await fetchFn('/api/push', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      writePushConfig({ ...config, pendingSync: true }, storage);
      return { ok: false, pendingSync: true, status: response.status, message: 'Could not sync watchlist changes for background alerts. We will retry when online.' };
    }
    writePushConfig({ ...config, pendingSync: false, syncedAt: now }, storage);
    return { ok: true };
  } catch {
    writePushConfig({ ...config, pendingSync: true }, storage);
    return { ok: false, pendingSync: true, message: 'Could not reach Meridian to sync watchlist changes. We will retry when online.' };
  }
}

/** Silently syncs updated watchlist rules/pause state when this device already opted into push. */
export function syncPushIfActive({
  prefs,
  storage = safeStorage(),
  navigatorObj = globalThis.navigator,
  fetchFn = globalThis.fetch,
  now = Date.now(),
} = {}) {
  return runSerialized(async () => {
    // Re-read inside the lock so a stale PUT can never run after opt-out or removal.
    const config = readPushConfig(storage);
    if (!config.token || config.pendingDelete || (!config.breaking && !config.daily)) {
      return { skipped: true, ok: true };
    }
    return performSyncPut({ config, prefs, storage, navigatorObj, fetchFn, now });
  });
}

/** Retries any pending DELETE or pending rules PUT on online/reload without silent reactivation. */
export function retryPendingPush({
  prefs,
  storage = safeStorage(),
  navigatorObj = globalThis.navigator,
  fetchFn = globalThis.fetch,
  now = Date.now(),
} = {}) {
  return runSerialized(async () => {
    const config = readPushConfig(storage);
    if (!config.token) return { skipped: true, ok: true };
    if (config.pendingDelete) {
      return performOptOut({
        prev: config,
        merged: { ...config, breaking: false, daily: false },
        storage,
        navigatorObj,
        fetchFn,
        successMessage: 'Pending device removal completed.',
      });
    }
    if (config.pendingSync && (config.breaking || config.daily)) {
      return performSyncPut({ config, prefs, storage, navigatorObj, fetchFn, now });
    }
    return { skipped: true, ok: true };
  });
}

/** Explicitly removes this device from server push and unsubscribes in the browser. */
export function removePushDevice({
  storage = safeStorage(),
  navigatorObj = globalThis.navigator,
  fetchFn = globalThis.fetch,
} = {}) {
  return runSerialized(async () => {
    const prev = readPushConfig(storage);
    return performOptOut({
      prev,
      merged: { ...prev, breaking: false, daily: false },
      storage,
      navigatorObj,
      fetchFn,
      successMessage: 'This device was removed from background alerts.',
    });
  });
}
