// Coalesced, revision-safe Web Push delivery loop for breaking matches and daily briefings.
// Never logs notification content, endpoints, keys or subscription records.
import { groupCoverage } from '../src/lib/coverage.js';
import { advance } from '../src/watch/engine.js';
import { buildBreakingPayload, buildDailyPayload } from './delivery-payload.js';
import { initialDailyLastDay, isDailyDue } from './delivery-schedule.js';

const STATE_VERSION = 1;
const BURST_MS = 250;
const MINUTE_MS = 60e3;
const BATCH_SIZE = 10;
const MAX_PENDING = 5;
const MAX_SOURCES = 64;
const MAX_ATTEMPTS = 5;
const BREAKING_TTL_MS = 2 * 3600e3;
const DAILY_TTL_MS = 3 * 3600e3;
const BACKOFF_MS = [30e3, 2 * 60e3, 10 * 60e3, 30 * 60e3];

const yieldTurn = () => new Promise((resolve) => (typeof setImmediate === 'function' ? setImmediate(resolve) : resolve()));

let cachedBriefing;
async function resolveBriefing(injected) {
  if (typeof injected === 'function') return injected;
  if (cachedBriefing !== undefined) return cachedBriefing;
  try {
    const mod = await import('../src/watch/briefing.js');
    cachedBriefing = typeof mod?.dailyBriefing === 'function' ? mod.dailyBriefing : null;
  } catch {
    // Briefing module lives on a separate branch until merged; skip daily digests without crashing.
    return null;
  }
  return cachedBriefing;
}

function hasWatchRules(prefs) {
  return (Array.isArray(prefs?.countries) && prefs.countries.length > 0)
    || (Array.isArray(prefs?.subjects) && prefs.subjects.length > 0);
}

function isSuppressed(prefs) {
  return Boolean(prefs?.paused) || !hasWatchRules(prefs);
}

function validState(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== STATE_VERSION) return null;
  const primedSources = Array.isArray(raw.primedSources)
    ? [...new Set(raw.primedSources.filter((s) => typeof s === 'string'))].slice(-MAX_SOURCES)
    : [];
  const lastDay = typeof raw.daily?.lastDay === 'string' ? raw.daily.lastDay : null;
  const pending = Array.isArray(raw.pending)
    ? raw.pending.filter((p) => p && typeof p === 'object' && p.payload && typeof p.payload === 'object').slice(-MAX_PENDING)
    : [];
  return {
    v: STATE_VERSION,
    engine: raw.engine && typeof raw.engine === 'object' ? raw.engine : null,
    primedSources,
    daily: { lastDay },
    pending,
  };
}

function markSourcesAndGroup(body) {
  const sources = Array.isArray(body?.sources) ? body.sources : [];
  const loadedSources = sources.filter((s) => s && typeof s.id === 'string' && s.fetchedAt !== null).map((s) => s.id);
  const staleSources = new Set(sources.filter((s) => s && (s.stale || s.fetchedAt === null)).map((s) => s.id));
  const warmingSources = sources.some((s) => s && s.fetchedAt === null && /has not answered yet/i.test(s.error ?? ''));
  const rawItems = Array.isArray(body?.items) ? body.items : [];
  const marked = rawItems.map((item) => (staleSources.has(item.source) && !item.stale ? { ...item, stale: true } : item));
  const grouped = groupCoverage(marked);
  const archiveItems = Array.isArray(body?.archiveItems) ? body.archiveItems : [];
  const markedArchive = archiveItems.map((item) => ({
    ...item,
    archived: true,
    ...(staleSources.has(item.source) && { stale: true }),
  }));
  const combined = [...marked, ...markedArchive];
  return { loadedSources, staleSources, warmingSources, grouped, combined, hasSourceInfo: sources.length > 0 };
}

function mergePrimed(prior, newlyLoaded) {
  const list = [...new Set([...prior, ...newlyLoaded])];
  return list.length > MAX_SOURCES ? list.slice(list.length - MAX_SOURCES) : list;
}

function primeNewSources(engineState, grouped, newlyLoadedSet, prefs, now) {
  const primeItems = grouped.filter((item) => newlyLoadedSet.has(item.source));
  if (!primeItems.length) return engineState;
  const absorbed = advance(engineState, primeItems, { ...prefs, paused: true }, now).state;
  return {
    ...absorbed,
    prefsKey: engineState.prefsKey,
    paused: engineState.paused,
  };
}

function enqueue(pending, entry) {
  const next = [...pending, entry];
  return next.length > MAX_PENDING ? next.slice(next.length - MAX_PENDING) : next;
}

function hasDuePending(pending, currentTime) {
  return Array.isArray(pending) && pending.some((item) => item.nextAttemptAt <= currentTime && currentTime < item.expiresAt);
}

function subNeedsWork(sub, currentTime) {
  if (!sub || typeof sub.id !== 'string') return false;
  if (!sub.breaking && !sub.daily) return false;
  const prior = validState(sub.state);
  if (!prior) return true;
  if (sub.breaking) return true;
  if (!isSuppressed(sub.prefs) && hasDuePending(prior.pending, currentTime)) return true;
  if (sub.daily && !isSuppressed(sub.prefs)) {
    return isDailyDue({ time: sub.time, zone: sub.zone, lastDay: prior.daily.lastDay, now: currentTime }).action !== 'wait';
  }
  return false;
}

function isExpiredError(error) {
  const code = error?.statusCode ?? error?.status;
  return code === 404 || code === 410;
}

function nextBackoffMs(attempts) {
  return BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)] ?? BACKOFF_MS.at(-1);
}

/**
 * Starts opt-in Web Push delivery backed by `service`, `store` and `send`.
 * Returns a synchronous `stop()` function with `.wake()` to trigger an immediate pass (e.g. on registration).
 */
export function startDelivery({
  service,
  store,
  send,
  dailyBriefing,
  now = () => Date.now(),
  setTimeout = (fn, delay) => globalThis.setTimeout(fn, delay),
  clearTimeout = (id) => globalThis.clearTimeout(id),
}) {
  let stopped = false;
  let running = false;
  let again = false;
  let burstTimer = null;
  let minuteTimer = null;

  function scheduleMinute() {
    clearTimeout(minuteTimer);
    minuteTimer = null;
    if (stopped) return;
    minuteTimer = setTimeout(() => {
      minuteTimer = null;
      trigger();
      scheduleMinute();
    }, MINUTE_MS);
  }

  function scheduleBurst() {
    if (stopped || burstTimer !== null) return;
    burstTimer = setTimeout(() => {
      burstTimer = null;
      trigger();
    }, BURST_MS);
  }

  function trigger() {
    if (stopped) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    Promise.resolve()
      .then(runPass)
      .catch(() => {})
      .finally(() => {
        running = false;
        if (again && !stopped) {
          again = false;
          scheduleBurst();
        }
      });
  }

  async function evaluateDaily(sub, nextState, snapshot, currentTime) {
    if (!sub.daily || isSuppressed(sub.prefs)) return false;
    const due = isDailyDue({ time: sub.time, zone: sub.zone, lastDay: nextState.daily.lastDay, now: currentTime });
    if (due.action === 'skip') {
      nextState.daily.lastDay = due.dayKey;
      return true;
    }
    if (due.action !== 'send') return false;
    if (snapshot.hasSourceInfo && snapshot.loadedSources.length === 0) return false;
    const briefingFn = await resolveBriefing(dailyBriefing);
    if (stopped || !briefingFn) return false;
    const digest = briefingFn(snapshot.combined, sub.prefs, currentTime);
    if (digest && digest.total > 0 && Array.isArray(digest.rows) && digest.rows.length > 0) {
      nextState.daily.lastDay = due.dayKey;
      nextState.pending = enqueue(nextState.pending, {
        kind: 'daily',
        payload: buildDailyPayload(digest, currentTime, due.dayKey),
        attempts: 0,
        nextAttemptAt: currentTime,
        dayKey: due.dayKey,
        createdAt: currentTime,
        expiresAt: currentTime + DAILY_TTL_MS,
      });
      return true;
    }
    // Keep retrying empty digests while feeds are still warming; finalize once feeds have answered.
    if (!snapshot.warmingSources) {
      nextState.daily.lastDay = due.dayKey;
      return true;
    }
    return false;
  }

  async function processSubscription(sub, snapshot, currentTime) {
    if (stopped || !sub || typeof sub.id !== 'string') return;
    const suppressed = isSuppressed(sub.prefs);
    const prior = validState(sub.state);
    let nextState;
    let changed = false;

    if (!prior) {
      // First save or post-settings-change: establish silent breaking baseline and anchor daily to createdAt.
      const createdAt = Number.isFinite(sub.createdAt) ? sub.createdAt : currentTime;
      const engineBaseline = sub.breaking
        ? advance(null, snapshot.grouped, sub.prefs, currentTime).state
        : null;
      nextState = {
        v: STATE_VERSION,
        engine: engineBaseline,
        primedSources: snapshot.loadedSources.slice(-MAX_SOURCES),
        daily: { lastDay: sub.daily ? initialDailyLastDay({ time: sub.time, zone: sub.zone, now: createdAt }) : null },
        pending: [],
      };
      changed = true;
      // If registered just before the scheduled slot and the first tick arrives at/after it, send now.
      if (await evaluateDaily(sub, nextState, snapshot, currentTime)) changed = true;
    } else {
      nextState = {
        v: STATE_VERSION,
        engine: prior.engine,
        primedSources: [...prior.primedSources],
        daily: { ...prior.daily },
        pending: prior.pending.filter((p) => currentTime < p.expiresAt),
      };
      if (nextState.pending.length !== prior.pending.length) changed = true;

      if (sub.breaking) {
        const primedSet = new Set(nextState.primedSources);
        const newlyLoaded = snapshot.loadedSources.filter((id) => !primedSet.has(id));
        if (!nextState.engine) {
          nextState.engine = advance(null, snapshot.grouped, sub.prefs, currentTime).state;
          nextState.primedSources = mergePrimed(nextState.primedSources, snapshot.loadedSources);
          changed = true;
        } else {
          if (newlyLoaded.length > 0) {
            nextState.engine = primeNewSources(nextState.engine, snapshot.grouped, new Set(newlyLoaded), sub.prefs, currentTime);
            nextState.primedSources = mergePrimed(nextState.primedSources, newlyLoaded);
            changed = true;
          }
          const result = advance(nextState.engine, snapshot.grouped, sub.prefs, currentTime);
          if (JSON.stringify(result.state) !== JSON.stringify(nextState.engine)) {
            nextState.engine = result.state;
            changed = true;
          }
          if (!suppressed && result.alerts.length > 0) {
            nextState.pending = enqueue(nextState.pending, {
              kind: 'breaking',
              payload: buildBreakingPayload(result.alerts),
              attempts: 0,
              nextAttemptAt: currentTime,
              createdAt: currentTime,
              expiresAt: currentTime + BREAKING_TTL_MS,
            });
            changed = true;
          }
        }
      }

      if (await evaluateDaily(sub, nextState, snapshot, currentTime)) changed = true;
    }

    if (stopped) return;
    const duePending = suppressed ? [] : nextState.pending.filter((item) => item.nextAttemptAt <= currentTime && currentTime < item.expiresAt);
    // Always compare-and-set before sending (even when state is unchanged) so stale revisions never send.
    if (changed || duePending.length > 0) {
      const saved = store.save(sub.id, sub.revision, nextState);
      if (!saved) return;
    }
    if (suppressed || !duePending.length) return;

    for (const item of duePending) {
      if (stopped) return;
      try {
        await send(sub.subscription, item.payload);
        if (stopped) return;
        nextState = {
          ...nextState,
          pending: nextState.pending.filter((p) => p !== item),
        };
        if (!store.save(sub.id, sub.revision, nextState)) return;
      } catch (error) {
        if (stopped) return;
        if (isExpiredError(error)) {
          store.remove(sub.id, sub.revision);
          return;
        }
        const attempts = (item.attempts ?? 0) + 1;
        const drop = attempts >= MAX_ATTEMPTS || currentTime + nextBackoffMs(attempts) >= item.expiresAt;
        nextState = {
          ...nextState,
          pending: drop
            ? nextState.pending.filter((p) => p !== item)
            : nextState.pending.map((p) => (p === item ? { ...p, attempts, nextAttemptAt: currentTime + nextBackoffMs(attempts) } : p)),
        };
        if (!store.save(sub.id, sub.revision, nextState)) return;
      }
    }
  }

  async function runPass() {
    if (stopped) return;
    let subs;
    try {
      subs = store.list();
    } catch {
      return; // Store failure leaves delivery loop healthy for the next tick.
    }
    if (!Array.isArray(subs) || !subs.length) return;
    const checkTime = now();
    const candidates = subs.filter((s) => subNeedsWork(s, checkTime));
    if (!candidates.length) return;

    let response;
    try {
      response = await service.get();
    } catch {
      return; // Feed outage leaves state untouched; next tick retries.
    }
    if (stopped || !response?.body) return;

    const currentTime = now();
    const snapshot = markSourcesAndGroup(response.body);
    for (let i = 0; i < candidates.length; i += 1) {
      if (stopped) return;
      try {
        await processSubscription(candidates[i], snapshot, currentTime);
      } catch {
        // Isolate bad subscriptions or per-row store errors so remaining subscriptions still proceed.
      }
      if ((i + 1) % BATCH_SIZE === 0 && i + 1 < candidates.length) {
        await yieldTurn();
      }
    }
  }

  const leave = service.subscribe({
    change: scheduleBurst,
    close: () => stop(),
  });

  function stop() {
    if (stopped) return;
    stopped = true;
    again = false;
    clearTimeout(burstTimer);
    clearTimeout(minuteTimer);
    burstTimer = null;
    minuteTimer = null;
    leave?.();
  }
  stop.wake = () => {
    if (!stopped) trigger();
  };

  // Kick off one initial check without delaying the caller, and start the per-minute schedule timer.
  trigger();
  scheduleMinute();

  return stop;
}
