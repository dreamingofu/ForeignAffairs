import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SUBJECTS } from '../src/layers/lib.js';
import {
  STORAGE_KEY,
  defaultPrefs,
  normalizePrefs,
  readPrefs,
  subscribePrefs,
  writePrefs,
} from '../src/watch/prefs.js';
import {
  alertBadgeText,
  claimDesktopBatch,
  describeRules,
  desktopStatus,
  dispatchDesktopBatch,
  filterCountries,
  formatDesktopBatch,
  hasHighAlert,
  hasRules,
  markAllRead,
  markRead,
  mergeAlerts,
  readMemory,
  shouldKeepAlive,
  shouldSendDesktop,
  subscribeMemory,
  toggleItem,
  unreadCount,
  withStaleSources,
  writeMemory,
} from '../src/watch/state.js';

import {
  renderAlertsSlot,
  renderDesktopControl,
  renderDialogShell,
  renderMatchesSlot,
  renderPushControls,
  renderToastCard,
  watchHeaderButton,
} from '../src/watch/views.js';

function fakeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    _map: map,
  };
}

function throwingStorage() {
  return {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); },
    removeItem() { throw new Error('SecurityError'); },
  };
}

const sampleDirectory = [
  { slug: 'india', name: 'India', region: 'South Asia', aliases: ['Republic of India'] },
  { slug: 'iran', name: 'Iran', region: 'Middle East', aliases: ['Persia'] },
  { slug: 'ukraine', name: 'Ukraine', region: 'Europe', aliases: [] },
  { slug: 'united-states', name: 'United States', region: 'North America', aliases: ['US', 'USA'] },
];

/* ---------- Prefs ---------- */

test('prefs use meridian.watch.v1 and return clean defaults when missing or corrupt', () => {
  assert.equal(STORAGE_KEY, 'meridian.watch.v1');
  assert.deepEqual(defaultPrefs(), {
    countries: [],
    subjects: [],
    level: 'high',
    paused: false,
    desktop: false,
  });

  assert.deepEqual(readPrefs(fakeStorage()), defaultPrefs());
  assert.deepEqual(readPrefs(fakeStorage({ [STORAGE_KEY]: '{not json' })), defaultPrefs());
  assert.deepEqual(readPrefs(fakeStorage({ [STORAGE_KEY]: 'null' })), defaultPrefs());
  assert.deepEqual(readPrefs(fakeStorage({ [STORAGE_KEY]: '[]' })), defaultPrefs());
  assert.deepEqual(readPrefs(throwingStorage()), defaultPrefs());
});

test('normalizePrefs validates, deduplicates and filters every field strictly', () => {
  const validSubject = Object.keys(SUBJECTS)[0];
  const cleaned = normalizePrefs({
    countries: ['india', 'india', 'BAD SLUG', '<script>', '', 'ukraine', 42],
    subjects: [validSubject, validSubject, 'unknown-subject', 'sanctions', null],
    level: 'extreme',
    paused: 1,
    desktop: 'yes',
    extra: 'ignored',
  });
  assert.deepEqual(cleaned, {
    countries: ['india', 'ukraine'],
    subjects: [validSubject, 'sanctions'],
    level: 'high',
    paused: false,
    desktop: false,
  });

  // Strict boolean validation: only literal true turns desktop or paused on.
  assert.equal(normalizePrefs({ desktop: 'false' }).desktop, false);
  assert.equal(normalizePrefs({ desktop: 'true' }).desktop, false);
  assert.equal(normalizePrefs({ desktop: 1 }).desktop, false);
  assert.equal(normalizePrefs({ desktop: {} }).desktop, false);
  assert.equal(normalizePrefs({ desktop: true }).desktop, true);
  assert.equal(normalizePrefs({ paused: 'false' }).paused, false);
  assert.equal(normalizePrefs({ paused: true }).paused, true);

  assert.equal(normalizePrefs({ level: 'medium' }).level, 'medium');
  assert.equal(normalizePrefs({ level: 'all' }).level, 'all');
  assert.equal(normalizePrefs({ level: 'high' }).level, 'high');
});

test('writePrefs validates before storing and never throws when storage is blocked', () => {
  const storage = fakeStorage();
  const saved = writePrefs({
    countries: ['india', 'india'],
    subjects: ['sanctions'],
    level: 'medium',
    paused: false,
    desktop: true,
  }, storage);

  assert.deepEqual(saved, {
    countries: ['india'],
    subjects: ['sanctions'],
    level: 'medium',
    paused: false,
    desktop: true,
  });
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), saved);
  assert.deepEqual(readPrefs(storage), saved);

  // Blocked storage still returns the validated prefs object without throwing.
  assert.deepEqual(writePrefs(saved, throwingStorage()), saved);
});

test('subscribePrefs reacts only to meridian.watch.v1 or storage clear events', () => {
  const storage = fakeStorage();
  const listeners = new Map();
  const target = {
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
  };
  const seen = [];
  const off = subscribePrefs((next) => seen.push(next), { target, storage });

  storage.setItem(STORAGE_KEY, JSON.stringify({ countries: ['iran'], subjects: ['sanctions'], level: 'all' }));
  listeners.get('storage')({ key: 'unrelated-key' });
  assert.equal(seen.length, 0);

  listeners.get('storage')({ key: STORAGE_KEY });
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].countries, ['iran']);
  assert.equal(seen[0].level, 'all');

  storage.removeItem(STORAGE_KEY);
  listeners.get('storage')({ key: null });
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[1], defaultPrefs());

  off();
  assert.equal(listeners.size, 0);
});

/* ---------- State helpers ---------- */

test('country search matches aliases, excludes selected and stays empty until typing', () => {
  assert.deepEqual(filterCountries(sampleDirectory, 'Persia', []).map((c) => c.slug), ['iran']);
  assert.deepEqual(filterCountries(sampleDirectory, 'Persia', ['iran']), []);
  assert.deepEqual(filterCountries(sampleDirectory, '', ['india', 'ukraine']), []);
  assert.deepEqual(filterCountries(sampleDirectory, '   ', []), []);
});

test('toggleItem adds and removes cleanly without duplicates', () => {
  assert.deepEqual(toggleItem(['india'], 'iran'), ['india', 'iran']);
  assert.deepEqual(toggleItem(['india', 'iran'], 'india'), ['iran']);
});

test('alerts merge newest first, dedupe by id or alias, track unread and cap length', () => {
  const first = mergeAlerts([], [
    { story: { id: 'live-1', title: 'One', severity: 'high', source: 'bbc', publishedAt: 1000 }, reasons: ['India'] },
  ], 2000);
  assert.equal(unreadCount(first), 1);
  assert.equal(alertBadgeText(0), '');
  assert.equal(alertBadgeText(1), '1');
  assert.equal(alertBadgeText(120), '99+');

  // Alias collision must not duplicate an alert.
  const deduped = mergeAlerts(first, [
    { story: { id: 'live-2', aliases: ['live-1'], title: 'One updated', severity: 'high', source: 'ap' }, reasons: ['India'] },
    { story: { id: 'live-3', title: 'Three', severity: 'medium', source: 'bbc' }, reasons: ['Sanctions'] },
  ], 3000);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].story.id, 'live-3');
  assert.equal(unreadCount(deduped), 2);

  const oneRead = markRead(deduped, 'live-3');
  assert.equal(unreadCount(oneRead), 1);
  const allRead = markAllRead(oneRead);
  assert.equal(unreadCount(allRead), 0);

  // Cap at 50 entries.
  const flood = Array.from({ length: 65 }, (_, i) => ({
    story: { id: `live-f-${i}`, title: `Item ${i}`, severity: 'low', source: 'bbc' },
    reasons: ['Diplomacy'],
  }));
  assert.equal(mergeAlerts([], flood, 4000).length, 50);
});

test('only high-severity alerts qualify for transient in-app toasts', () => {
  const list = [
    { story: { id: 'live-a', severity: 'high', title: 'High' }, reasons: ['Iran'] },
    { story: { id: 'live-b', severity: 'medium', title: 'Medium' }, reasons: ['Iran'] },
    { story: { id: 'live-c', severity: 'low', title: 'Low' }, reasons: ['Iran'] },
    { story: { id: 'live-d', severity: null, title: 'Unrated' }, reasons: ['Iran'] },
  ];
  assert.deepEqual(hasHighAlert(list).map((a) => a.story.id), ['live-a']);
});

test('desktop notification eligibility, batching and cross-tab claim avoid floods and duplicates', () => {
  assert.equal(desktopStatus(undefined), 'unsupported');
  assert.equal(desktopStatus({ permission: 'denied' }), 'denied');
  assert.equal(desktopStatus({ permission: 'granted' }), 'granted');
  assert.equal(desktopStatus({ permission: 'default' }), 'default');

  const prefs = { ...defaultPrefs(), countries: ['india'], desktop: true, paused: false };
  assert.equal(shouldKeepAlive(prefs, 'granted'), true);
  assert.equal(shouldKeepAlive({ ...prefs, paused: true }, 'granted'), false);
  assert.equal(shouldKeepAlive({ ...prefs, desktop: false }, 'granted'), false);
  assert.equal(shouldKeepAlive(prefs, 'denied'), false);
  assert.equal(shouldKeepAlive({ ...prefs, countries: [] }, 'granted'), false);

  assert.equal(shouldSendDesktop(prefs, 2, 'granted'), true);
  assert.equal(shouldSendDesktop(prefs, 0, 'granted'), false);
  assert.equal(shouldSendDesktop({ ...prefs, paused: true }, 2, 'granted'), false);
  assert.equal(shouldSendDesktop(prefs, 2, 'default'), false);

  const single = formatDesktopBatch([
    { story: { id: 'live-1', title: 'Border clash reported', severity: 'high' }, reasons: ['India', 'Conflict'] },
  ]);
  assert.equal(single.title, 'Meridian alert');
  assert.match(single.body, /Border clash reported/);
  assert.match(single.body, /India/);
  assert.equal(single.url, '#/story/live-1');

  const multi = formatDesktopBatch([
    { story: { id: 'live-1', title: 'First story', severity: 'high' }, reasons: ['India'] },
    { story: { id: 'live-2', title: 'Second story', severity: 'medium' }, reasons: ['Sanctions'] },
    { story: { id: 'live-3', title: 'Third story', severity: 'high' }, reasons: ['Conflict'] },
  ]);
  assert.equal(multi.title, 'Meridian: 3 watchlist alerts');
  assert.match(multi.body, /First story/);
  assert.match(multi.body, /2 more/);

  const storage = fakeStorage();
  assert.equal(claimDesktopBatch(multi.tag, storage, 1000), true);
  assert.equal(claimDesktopBatch(multi.tag, storage, 2000), false);
  // Blocked storage falls back to allowing the notification with its OS tag.
  assert.equal(claimDesktopBatch(multi.tag, throwingStorage(), 3000), true);
});

test('memory persistence keeps opaque engine state and alerts safe across refresh and failures', () => {
  const storage = fakeStorage();
  const mem = {
    engineState: { seen: ['live-1'], baseline: true },
    alerts: [{
      story: { id: 'live-1', title: 'Headline', severity: 'high', source: 'bbc', publishedAt: 500, occurredAt: null, dateOnly: false, aliases: [] },
      reasons: ['India'],
      read: false,
      receivedAt: 1000,
    }],
  };
  writeMemory(mem, storage);
  assert.deepEqual(readMemory(storage), mem);
  // Must never pollute meridian.watch.v1 prefs key.
  assert.equal(storage.getItem(STORAGE_KEY), null);

  assert.deepEqual(readMemory(fakeStorage({ 'meridian.watch.memory.v1': 'bad-json' })), { engineState: null, alerts: [] });
  assert.deepEqual(readMemory(throwingStorage()), { engineState: null, alerts: [] });
  assert.doesNotThrow(() => writeMemory(mem, throwingStorage()));
});

test('subscribeMemory syncs read and clear actions across tabs', () => {
  const storage = fakeStorage();
  const listeners = new Map();
  const target = {
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
  };
  const updates = [];
  const off = subscribeMemory((next) => updates.push(next), { target, storage });

  writeMemory({ engineState: { s: 1 }, alerts: [] }, storage);
  listeners.get('storage')({ key: 'unrelated' });
  assert.equal(updates.length, 0);

  listeners.get('storage')({ key: 'meridian.watch.memory.v1' });
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0], { engineState: { s: 1 }, alerts: [] });

  off();
  assert.equal(listeners.size, 0);
});

test('rule helpers reflect OR within group and AND between groups', () => {
  assert.equal(hasRules(defaultPrefs()), false);
  assert.equal(hasRules({ ...defaultPrefs(), countries: ['india'] }), true);
  assert.equal(hasRules({ ...defaultPrefs(), subjects: ['sanctions'] }), true);
  assert.match(describeRules(defaultPrefs(), sampleDirectory), /No watchlist rules/);
  assert.equal(describeRules({ ...defaultPrefs(), countries: ['india', 'iran'] }, sampleDirectory), 'Watching India or Iran.');
  assert.equal(describeRules({ ...defaultPrefs(), countries: ['india', 'iran', 'ukraine'] }, sampleDirectory), 'Watching India, Iran or 1 more.');
  assert.equal(describeRules({ ...defaultPrefs(), countries: ['india', 'iran'], subjects: ['sanctions', 'conflict'] }, sampleDirectory), 'Watching India or Iran for Sanctions or Conflict.');
  assert.equal(describeRules({ ...defaultPrefs(), countries: ['india'], subjects: ['sanctions'] }, sampleDirectory), 'Watching India for Sanctions.');
});

test('watch stylesheet scopes rules under .watch and avoids locking body scroll', () => {
  const css = readFileSync(new URL('../src/watch/watch.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /\bbody\s*\{[^}]*overflow\s*:\s*hidden/i);
  assert.doesNotMatch(css, /\bhtml\s*\{[^}]*overflow\s*:\s*hidden/i);
  assert.match(css, /overscroll-behavior\s*:\s*contain/);
  const selectors = [];
  let buf = '';
  let inRule = false;
  for (const ch of css) {
    if (ch === '{') {
      const head = buf.trim();
      buf = '';
      if (!head.startsWith('@')) { selectors.push(head); inRule = true; }
    } else if (ch === '}') {
      buf = '';
      inRule = false;
    } else if (!inRule) {
      buf += ch;
    }
  }
  assert.ok(selectors.length > 15);
  for (const group of selectors) {
    for (const sel of group.split(',').map((s) => s.trim())) {
      assert.ok(sel.startsWith('.watch') || sel.startsWith('dialog.watch'), `Unscoped selector in watch.css: ${sel}`);
    }
  }
});

test('watch views render escaped markup, clear empty states and accessible controls', () => {
  const btn = String(watchHeaderButton({ unread: 4, paused: false }));
  assert.match(btn, /id="watch-open"/);
  assert.match(btn, /aria-haspopup="dialog"/);
  assert.match(btn, /4 unread alerts/);
  assert.match(btn, />4</);

  const pausedBtn = String(watchHeaderButton({ unread: 0, paused: true }));
  assert.match(pausedBtn, /is-paused/);
  assert.match(pausedBtn, /alerts paused/);

  const demoAlerts = String(renderAlertsSlot({ alerts: [], mode: 'demo' }));
  assert.match(demoAlerts, /Demo stories never raise alerts/);

  const matchesHtml = String(renderMatchesSlot({
    currentMatches: [{ story: { id: 'live-7', title: '<img src=x> Talks', severity: 'medium', source: 'bbc', publishedAt: Date.now() - 60e3 }, reasons: ['India', 'Diplomacy'] }],
    prefs: { ...defaultPrefs(), countries: ['india'] },
    mode: 'live',
    liveLoaded: true,
  }));
  assert.ok(!matchesHtml.includes('<img src=x>'));
  assert.ok(matchesHtml.includes('&lt;img src=x&gt;'));
  assert.match(matchesHtml, /href="#\/story\/live-7"/);
  assert.match(matchesHtml, />India</);
  assert.match(matchesHtml, />Diplomacy</);

  const shell = String(renderDialogShell({
    prefs: { ...defaultPrefs(), countries: ['india'], subjects: ['sanctions'] },
    alerts: [{ story: { id: 'live-1', title: 'Sanctions update', severity: 'high', source: 'bbc' }, reasons: ['India', 'Sanctions'], read: false, receivedAt: 1000 }],
    currentMatches: [],
    directory: sampleDirectory,
    query: '',
    mode: 'live',
    liveLoaded: true,
    permission: 'default',
  }));
  assert.match(shell, /id="watch-title"/);
  const scopeBlock = shell.slice(shell.indexOf('data-watch-slot="scope"'), shell.indexOf('id="watch-panel-feed"'));
  assert.doesNotMatch(scopeBlock, /Choose India and Sanctions/);
  assert.match(scopeBlock, /Watchlist rules stay in this browser by default\./);
  assert.match(scopeBlock, /Keep Live open for alerts on reports from the past two hours/);
  assert.match(scopeBlock, /without an open tab/);
  const manageBlock = shell.slice(shell.indexOf('id="watch-panel-manage"'));
  assert.match(manageBlock, /any picked country/i);
  assert.match(manageBlock, /any picked subject/i);
  assert.match(manageBlock, /both groups/i);
  assert.doesNotMatch(shell, /server push/i);
  assert.match(shell, /applies to alerts only/i);
  assert.match(shell, /Remove India/);
  // Keep only one visible unread badge inside the dialog (on the Feed tab).
  assert.doesNotMatch(shell, /data-watch-slot="head-unread"/);
  assert.equal((shell.match(/data-watch-slot="tab-unread"/g) ?? []).length, 1);
  assert.doesNotMatch(shell.replace(/<[^>]+>/g, ' '), /1 unread/);
  for (const key of Object.keys(SUBJECTS)) {
    assert.ok(shell.includes(`data-watch-subject="${key}"`), key);
  }

  assert.match(String(renderDesktopControl(defaultPrefs(), 'unsupported')), /disabled/);
  assert.match(String(renderDesktopControl(defaultPrefs(), 'denied')), /Blocked by browser settings/);
  const toast = String(renderToastCard({ story: { id: 'live-9', title: 'Alert <now>', severity: 'high', source: 'bbc' }, reasons: ['Iran'] }));
  assert.match(toast, /Alert &lt;now&gt;/);
  assert.match(toast, /BBC News/);
  assert.match(toast, /High severity \(estimated\)/);

  // Dialog splits Feed, Daily and Manage tabs, avoids autofocus, hides empty-query suggestions.
  assert.match(shell, /role="tablist"/);
  assert.match(shell, /id="watch-tab-feed"/);
  assert.match(shell, /id="watch-tab-daily"/);
  assert.match(shell, /id="watch-tab-manage"/);
  assert.match(shell, /id="watch-panel-feed"/);
  assert.match(shell, /id="watch-panel-daily"/);
  assert.match(shell, /id="watch-panel-manage"/);
  assert.doesNotMatch(shell, /autofocus/i);
  assert.doesNotMatch(shell, /data-watch-add-country=/);
  // Manage panel exposes deliberate separate background opt-ins, schedule and consent.
  assert.match(shell, /data-watch-push-breaking/);
  assert.match(shell, /data-watch-push-daily/);
  assert.match(shell, /data-watch-push-time/);
  assert.match(shell, /lock screen/i);
  assert.match(shell, /America\/|UTC|[A-Za-z]+\/[A-Za-z_]+/);
});

test('concurrent desktop dispatch serializes via navigator.locks and emits only one notification', async () => {
  const storage = fakeStorage();
  let queue = Promise.resolve();
  const locks = {
    request(_name, fn) {
      const run = queue.then(() => fn());
      queue = run.catch(() => {});
      return run;
    },
  };
  const created = [];
  const opened = [];
  class FakeNotification {
    static permission = 'granted';
    constructor(title, opts) {
      created.push({ title, ...opts, instance: this });
      this.onclick = null;
    }
    close() {}
  }
  const alerts = [
    { story: { id: 'live-1', title: 'First report', severity: 'high' }, reasons: ['India'] },
    { story: { id: 'live-2', title: 'Second report', severity: 'high' }, reasons: ['Sanctions'] },
  ];
  const state = { mode: 'live', prefs: { ...defaultPrefs(), countries: ['india'], desktop: true } };

  await Promise.all([
    dispatchDesktopBatch({ alerts, getState: () => state, storage, NotificationCtor: FakeNotification, locks, now: 1000, onOpen: (batch) => opened.push(batch) }),
    dispatchDesktopBatch({ alerts, getState: () => state, storage, NotificationCtor: FakeNotification, locks, now: 1000, onOpen: (batch) => opened.push(batch) }),
  ]);
  assert.equal(created.length, 1);
  assert.equal(created[0].title, 'Meridian: 2 watchlist alerts');

  // Clicking the batched notification marks only the opened first story read.
  created[0].instance.onclick();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].openedId, 'live-1');
  assert.equal(opened[0].url, '#/story/live-1');
  const afterOpen = markRead(mergeAlerts([], alerts, 1000), opened[0].openedId);
  assert.equal(unreadCount(afterOpen), 1);
  assert.equal(afterOpen.find((a) => a.story.id === 'live-1').read, true);
  assert.equal(afterOpen.find((a) => a.story.id === 'live-2').read, false);

  // If user pauses or opts out while waiting for the lock, no notification is created.
  let releaseGate;
  const gate = new Promise((resolve) => { releaseGate = resolve; });
  const slowLocks = {
    request(_name, fn) {
      return gate.then(() => fn());
    },
  };
  const pending = dispatchDesktopBatch({
    alerts: [{ story: { id: 'live-3', title: 'Third report', severity: 'high' }, reasons: ['India'] }],
    getState: () => state,
    storage,
    NotificationCtor: FakeNotification,
    locks: slowLocks,
    now: 2000,
  });
  state.prefs = { ...state.prefs, paused: true };
  releaseGate();
  await pending;
  assert.equal(created.length, 1, 'opted-out state inside lock must suppress notification');
});

test('watch UI skips engine advance and memory writes when no rules are set', () => {
  const uiSource = readFileSync(new URL('../src/watch/ui.js', import.meta.url), 'utf8');
  assert.match(uiSource, /if \(!hasRules\(prefs\)\)/);
  assert.match(uiSource, /dispatchDesktopBatch/);
  assert.match(uiSource, /markRead\(memory\.alerts,\s*batch\.openedId\)/);
  assert.doesNotMatch(uiSource, /for \(const a of batchAlerts\)/);
  assert.doesNotMatch(uiSource, /server push/i);
});

test('push test control appears only for opted-in devices and reports unavailable, sending and success states', () => {
  const base = {
    pushConfig: { token: 'x'.repeat(43), breaking: true, daily: false, syncedAt: 1234, pendingSync: false, pendingDelete: false },
    pushAvailability: { available: true, reason: 'ready', message: '' },
    prefs: { ...defaultPrefs(), countries: [], subjects: [] },
    permission: 'granted',
  };
  const available = String(renderPushControls({ ...base, pushBusy: false, pushTestBusy: false }));
  assert.match(available, /data-watch-action="push-test"/);
  assert.doesNotMatch(available, /disabled[^>]*data-watch-action="push-test"/);
  assert.match(available, /Sends one generic alert to this device/);

  const paused = String(renderPushControls({
    ...base,
    prefs: { ...base.prefs, paused: true },
    pushBusy: false,
    pushTestBusy: false,
  }));
  assert.match(paused, /data-watch-action="push-test"[^>]*disabled/);
  assert.match(paused, /Unpause the watchlist to test background delivery/);
  assert.match(String(renderPushControls({
    ...base,
    pushConfig: { ...base.pushConfig, pendingSync: true },
    prefs: { ...base.prefs, paused: true },
    pushBusy: false,
    pushTestBusy: false,
  })), /Unpause the watchlist to test background delivery/);

  const unsynced = String(renderPushControls({
    ...base,
    pushConfig: { ...base.pushConfig, pendingSync: true },
    pushBusy: false,
    pushTestBusy: false,
  }));
  assert.match(unsynced, /settings must finish syncing before a test can be sent/i);

  const sending = String(renderPushControls({
    ...base,
    pushBusy: false,
    pushTestBusy: true,
    pushTestStatus: { message: 'Sending test alert.', error: false },
  }));
  assert.match(sending, /Sending test alert/);
  assert.match(sending, /aria-live="polite"/);
  assert.match(sending, /disabled/);

  const accepted = String(renderPushControls({
    ...base,
    pushBusy: false,
    pushTestBusy: false,
    pushTestStatus: { message: 'Push service accepted the test. Browser display unconfirmed.', error: false },
  }));
  assert.match(accepted, /Push service accepted the test\. Browser display unconfirmed\./);
  assert.match(accepted, /role="status"/);
  const cooldown = String(renderPushControls({
    ...base,
    pushBusy: false,
    pushTestBusy: false,
    pushTestStatus: { message: 'The test alert is on cooldown. Try again in 60 seconds.', error: true },
  }));
  assert.match(cooldown, /is-error/);
  assert.match(cooldown, /Try again in 60 seconds/);

  const optedOut = String(renderPushControls({
    ...base,
    pushConfig: { ...base.pushConfig, breaking: false },
    pushBusy: false,
    pushTestBusy: false,
  }));
  assert.doesNotMatch(optedOut, /data-watch-action="push-test"/);
});

test('README Watchlist section avoids colons introducing examples or list labels', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const section = readme.slice(readme.indexOf('## Watchlist'), readme.indexOf('## Country Intelligence'));
  assert.ok(section.includes('India and Sanctions'));
  assert.match(section, /Send test alert/);
  assert.match(section, /Status separates push-service acceptance from browser confirmation/i);
  assert.match(section, /not that you saw it/i);
  assert.match(section, /Automated tests never send alerts/i);
  assert.doesNotMatch(section, /\*\*[^*]+\*\*:/);
  assert.doesNotMatch(section, /:\s/);
});

test('main.js uses a shorter search placeholder at 1280px so the bell never crops it', () => {
  const mainSource = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(mainSource, /innerWidth <= 1400/);
});

test('watch UI imports exact engine contract, rebaselines on prefs change and syncs memory', () => {
  const uiSource = readFileSync(new URL('../src/watch/ui.js', import.meta.url), 'utf8');
  assert.match(uiSource, /import\s+\{\s*advance,\s*matches\s*\}\s+from\s+'\.\/engine\.js'/);
  assert.match(uiSource, /import\s+\{\s*renderDaily\s*\}\s+from\s+'\.\/daily-view\.js'/);
  assert.match(uiSource, /import\s+'\.\/daily\.css'/);
  assert.match(uiSource, /import\s+'\.\/push\.css'/);
  assert.equal((uiSource.match(/requestPermission/g) ?? []).length, 2, 'requestPermission should appear only in the toggle guard and direct call');
  assert.match(uiSource, /Direct user gesture only/);
  assert.match(uiSource, /withStaleSources/);
  assert.match(uiSource, /onClose/);
  assert.match(uiSource, /subscribeMemory/);
  assert.match(uiSource, /rebaselineEngine/);
  assert.match(uiSource, /syncRuleControls/);
  assert.match(uiSource, /dialog\.close\(\)/);
  // Open-tab desktop alerts are suppressed when background breaking push is active.
  assert.match(uiSource, /readPushConfig\(\)\.breaking/);
  // Daily markup is only computed when the Daily tab is active.
  assert.match(uiSource, /if \(mode !== 'live' \|\| activeTab !== 'daily'\) return null;/);
  // Retries pending push sync/delete on online event and subscribes cross-tab push config.
  assert.match(uiSource, /retryPendingPush/);
  assert.match(uiSource, /subscribePushConfig/);
  assert.match(uiSource, /cancelPendingPushTestAlerts/);
  assert.match(uiSource, /onAcknowledgementTimeout/);
});

test('withStaleSources marks only items from stale sources without mutating originals', () => {
  const fresh = { id: 'live-1', source: 'bbc', title: 'Fresh item' };
  const stale = { id: 'live-2', source: 'ap', title: 'Old item' };
  const alreadyStale = { id: 'live-3', source: 'bbc', title: 'Already marked', stale: true };
  const sources = [
    { id: 'bbc', stale: false, fetchedAt: 2000 },
    { id: 'ap', stale: true, fetchedAt: 1000 },
  ];

  const out = withStaleSources([fresh, stale, alreadyStale], sources);
  assert.equal(out[0].stale, undefined);
  assert.equal(out[1].stale, true);
  assert.equal(out[2].stale, true);
  assert.equal(stale.stale, undefined, 'must not mutate the original item');

  assert.equal(withStaleSources([fresh], [{ id: 'bbc', stale: false }])[0], fresh);
  assert.deepEqual(withStaleSources(null, sources), []);
});

test('main.js opens watchlist from #/watchlist, closes back to #/ and passes live.sources and live.all', () => {
  const mainSource = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(mainSource, /isWatchlist/);
  assert.match(mainSource, /parseDailyRoute/);
  assert.match(mainSource, /'#\/'/);
  assert.match(mainSource, /history\.replaceState/);
  assert.match(mainSource, /watch\.updateLive\(live\.items,\s*\{\s*mode:\s*state\.mode,\s*liveLoaded:\s*!live\.error,\s*sources:\s*live\.sources,\s*allItems:\s*live\.all\s*\}\)/);
});
