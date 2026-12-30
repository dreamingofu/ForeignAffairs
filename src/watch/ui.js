// Interactive Watchlist UI controller. Imports engine.js and daily-view.js supplied by integration branches.
import './daily.css';
import './push.css';
import { renderDaily } from './daily-view.js';
import { advance, matches } from './engine.js';
import { normalizePrefs, readPrefs, subscribePrefs, writePrefs } from './prefs.js';
import {
  checkPushAvailability,
  cancelPendingPushTestAlerts,
  isValidTime,
  readPushConfig,
  removePushDevice,
  retryPendingPush,
  savePushPreference,
  sendPushTestAlert,
  subscribePushConfig,
  syncPushIfActive,
} from './push-client.js';
import {
  MEMORY_KEY,
  TOAST_DURATION_MS,
  describeRules,
  desktopStatus,
  dispatchDesktopBatch,
  hasHighAlert,
  hasRules,
  markAllRead,
  markRead,
  mergeAlerts,
  readMemory,
  shouldKeepAlive,
  subscribeMemory,
  toggleItem,
  unreadCount,
  withStaleSources,
  writeMemory,
} from './state.js';
import {
  renderAlertsSlot,
  renderCountryChips,
  renderCountryOptions,
  renderDailySlot,
  renderDesktopControl,
  renderDialogShell,
  renderMatchesSlot,
  renderPushControls,
  renderToastCard,
  watchHeaderButton,
} from './views.js';

/** Attaches light-dismiss for browsers without native <dialog closedby="any">. */
function wireBackdropClose(dialog) {
  if ('closedBy' in dialog) return;
  const outside = (e) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
  dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) dialog.close(); });
}

export function createWatch({
  directory,
  onAnnounce = () => {},
  onKeepAliveChange = () => {},
  onClose = () => {},
  onPrefsChange = () => {},
  onOpenStory = (id) => { location.hash = `#/story/${id}`; },
}) {
  const validCountries = new Set(directory.map((c) => c.slug));
  let prefs = normalizePrefs(readPrefs(), validCountries);
  let pushConfig = readPushConfig();
  let pushAvailability = { available: false, reason: 'checking', publicKey: null, message: 'Checking background alert availability.' };
  let pushStatus = null;
  let pushBusy = false;
  let pushTestStatus = null;
  let pushTestBusy = false;
  let pushTestRevision = 0;
  let memory = readMemory();
  let mode = 'demo';
  let liveLoaded = false;
  let liveItems = [];
  let dailyItems = [];
  let dailyNow = null;
  let countryQuery = '';
  let activeTab = 'feed';
  let currentMatches = [];
  let dialog = null;
  let opener = null; // What had the focus when the dialog opened.
  let toastBox = null;
  const toastTimers = new Map();
  const TABS = ['feed', 'daily', 'manage'];

  function dailyMarkup() {
    if (mode !== 'live' || activeTab !== 'daily') return null;
    return renderDaily({
      items: dailyItems,
      prefs,
      now: dailyNow ?? Date.now(),
      loaded: liveLoaded,
    });
  }

  function dialogProps() {
    return {
      prefs,
      alerts: memory.alerts,
      currentMatches,
      directory,
      query: countryQuery,
      mode,
      liveLoaded,
      permission: desktopStatus(),
      activeTab,
      dailyMarkup: dailyMarkup(),
      pushConfig,
      pushAvailability,
      pushStatus,
      pushBusy,
      pushTestStatus,
      pushTestBusy,
    };
  }

  function pushControlProps() {
    return {
      pushConfig,
      pushAvailability,
      pushStatus,
      pushBusy,
      pushTestStatus,
      pushTestBusy,
      permission: desktopStatus(),
      prefs,
    };
  }

  function clearPushTestFeedback() {
    pushTestRevision += 1;
    pushTestBusy = false;
    pushTestStatus = null;
    cancelPendingPushTestAlerts();
  }

  async function refreshPushAvailability() {
    const result = await checkPushAvailability();
    pushAvailability = result;
    updateSlot('push', renderPushControls(pushControlProps()));
  }

  async function applyPushUpdate(nextConfig) {
    if (pushBusy || pushTestBusy) return;
    clearPushTestFeedback();
    pushBusy = true;
    pushStatus = { message: 'Saving background alert settings.', error: false };
    updateSlot('push', renderPushControls(pushControlProps()));
    const res = await savePushPreference({
      prefs,
      nextConfig,
      publicKey: pushAvailability.publicKey,
    });
    pushConfig = res.config;
    pushBusy = false;
    pushStatus = { message: res.message, error: !res.ok };
    updateSlot('push', renderPushControls(pushControlProps()));
    onAnnounce(res.message);
  }

  async function runPushTestAlert() {
    if (pushBusy || pushTestBusy) return;
    clearPushTestFeedback();
    const attempt = pushTestRevision;
    pushTestBusy = true;
    pushTestStatus = { message: 'Sending test alert to this device.', error: false };
    updateSlot('push', renderPushControls(pushControlProps()));
    let responseReceived = false;
    let outcome = null;
    let acknowledgementTimedOut = false;
    let result;
    try {
      result = await sendPushTestAlert({
        prefs,
        getPrefs: () => prefs,
        onAcknowledged: () => {
          if (attempt !== pushTestRevision) return;
          const message = !responseReceived
            ? 'Browser confirmed the test notification. Check your desktop or Notification Center. Waiting for the push service response.'
            : outcome?.accepted
              ? 'Push service accepted the test. Browser confirmed the notification. Check your desktop or Notification Center.'
              : `Browser confirmed the test notification. Check your desktop or Notification Center. Push service did not confirm acceptance: ${outcome?.message ?? ''}`;
          pushTestStatus = { message, error: Boolean(responseReceived && !outcome?.accepted) };
          updateSlot('push', renderPushControls(pushControlProps()));
        },
        onAcknowledgementTimeout: () => {
          if (attempt !== pushTestRevision) return;
          acknowledgementTimedOut = true;
          if (!responseReceived || !outcome?.accepted) return;
          pushTestStatus = { message: 'Push service accepted the test. Browser display unconfirmed.', error: false };
          updateSlot('push', renderPushControls(pushControlProps()));
        },
      });
    } catch {
      result = { ok: false, accepted: false, acknowledged: false, message: 'Could not send a test alert. Try again later.' };
    }
    if (attempt !== pushTestRevision) return;
    outcome = result;
    responseReceived = true;
    pushTestBusy = false;
    if (result.accepted && result.acknowledged) {
      pushTestStatus = {
        message: 'Push service accepted the test. Browser confirmed the notification. Check your desktop or Notification Center.',
        error: false,
      };
    } else if (result.accepted) {
      pushTestStatus = {
        message: acknowledgementTimedOut
          ? 'Push service accepted the test. Browser display unconfirmed.'
          : 'Push service accepted the test. Waiting for browser confirmation.',
        error: false,
      };
    } else if (result.acknowledged) {
      pushTestStatus = {
        message: `Browser confirmed the test notification. Check your desktop or Notification Center. Push service did not confirm acceptance: ${result.message}`,
        error: true,
      };
    } else {
      pushTestStatus = { message: result.message, error: true };
    }
    updateSlot('push', renderPushControls(pushControlProps()));
    onAnnounce(pushTestStatus.message);
  }

  function ruleSignature(p) {
    return JSON.stringify([p.countries, p.subjects, p.level, p.paused]);
  }

  /** Seeds engine state against current live items silently so the next fresh push alerts right away. */
  function rebaselineEngine() {
    if (mode !== 'live' || !liveLoaded) return;
    const result = advance(null, liveItems, prefs, Date.now());
    memory.engineState = result?.state ?? memory.engineState;
    writeMemory(memory);
  }

  function recomputeMatches() {
    currentMatches = mode === 'live' && liveLoaded ? matches(liveItems, prefs) : [];
  }

  function syncBadge() {
    const btn = document.querySelector('#watch-open');
    if (!btn) return;
    const unread = unreadCount(memory.alerts);
    const label = unread > 0
      ? `Watchlist, ${unread} unread ${unread === 1 ? 'alert' : 'alerts'}`
      : prefs.paused ? 'Watchlist, alerts paused' : 'Watchlist';
    btn.classList.toggle('is-paused', prefs.paused);
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    let badge = btn.querySelector('.watch-badge');
    const text = unread <= 0 ? '' : unread > 99 ? '99+' : String(unread);
    if (text) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'watch-badge';
        badge.setAttribute('aria-hidden', 'true');
        btn.append(badge);
      }
      badge.textContent = text;
    } else {
      badge?.remove();
    }
  }

  function ensureToastBox() {
    if (toastBox?.isConnected) return toastBox;
    toastBox = document.createElement('div');
    toastBox.className = 'watch-toasts';
    toastBox.setAttribute('role', 'region');
    toastBox.setAttribute('aria-label', 'Watchlist notifications');
    document.body.append(toastBox);

    toastBox.addEventListener('click', (event) => {
      const dismiss = event.target.closest('[data-watch-toast-dismiss]');
      if (dismiss) {
        dismissToast(dismiss.dataset.watchToastDismiss, true);
        return;
      }
      const open = event.target.closest('[data-watch-toast-open]');
      if (open) {
        event.preventDefault();
        const id = open.dataset.watchToastOpen;
        dismissToast(id);
        memory.alerts = markRead(memory.alerts, id);
        writeMemory(memory);
        syncBadge();
        onOpenStory(id);
      }
    });
    toastBox.addEventListener('pointerenter', () => {
      for (const timer of toastTimers.values()) clearTimeout(timer);
      toastTimers.clear();
    });
    toastBox.addEventListener('focusin', () => {
      for (const timer of toastTimers.values()) clearTimeout(timer);
      toastTimers.clear();
    });
    toastBox.addEventListener('pointerleave', scheduleAllToasts);
    toastBox.addEventListener('focusout', () => {
      if (!toastBox.contains(document.activeElement)) scheduleAllToasts();
    });
    return toastBox;
  }

  function scheduleToast(id) {
    clearTimeout(toastTimers.get(id));
    toastTimers.set(id, setTimeout(() => {
      const el = toastBox?.querySelector(`[data-watch-toast="${CSS.escape(id)}"]`);
      if (el?.contains(document.activeElement)) return;
      dismissToast(id);
    }, TOAST_DURATION_MS));
  }

  function scheduleAllToasts() {
    if (!toastBox) return;
    for (const el of toastBox.querySelectorAll('[data-watch-toast]')) {
      scheduleToast(el.dataset.watchToast);
    }
  }

  function dismissToast(id, moveFocus = false) {
    clearTimeout(toastTimers.get(id));
    toastTimers.delete(id);
    const el = toastBox?.querySelector(`[data-watch-toast="${CSS.escape(id)}"]`);
    if (!el) return;
    const next = el.nextElementSibling ?? el.previousElementSibling;
    el.remove();
    if (moveFocus) {
      (next?.querySelector('button, a') ?? document.querySelector('#watch-open'))?.focus({ preventScroll: true });
    }
  }

  function clearToasts() {
    for (const timer of toastTimers.values()) clearTimeout(timer);
    toastTimers.clear();
    if (toastBox) toastBox.innerHTML = '';
  }

  function showHighToasts(alerts) {
    if (dialog?.open) return;
    const highs = hasHighAlert(alerts).slice(0, 3);
    if (!highs.length) return;
    const box = ensureToastBox();
    for (const alert of highs) {
      if (box.querySelector(`[data-watch-toast="${CSS.escape(alert.story.id)}"]`)) continue;
      const wrap = document.createElement('div');
      wrap.innerHTML = renderToastCard(alert);
      const card = wrap.firstElementChild;
      box.prepend(card);
      scheduleToast(alert.story.id);
    }
    while (box.children.length > 3) {
      const last = box.lastElementChild;
      const id = last.dataset.watchToast;
      clearTimeout(toastTimers.get(id));
      toastTimers.delete(id);
      last.remove();
    }
  }

  function maybeNotifyDesktop(alerts) {
    // Do not duplicate open-tab desktop notifications while background breaking push is active.
    if (readPushConfig().breaking) return;
    void dispatchDesktopBatch({
      alerts,
      getState: () => ({ mode, prefs }),
      onOpen(batch) {
        try { window.focus(); } catch { /* ignore */ }
        if (batch.openedId) {
          memory.alerts = markRead(memory.alerts, batch.openedId);
          writeMemory(memory);
          syncBadge();
          updateHeadUnread();
        }
        if (dialog?.open) dialog.close();
        location.hash = batch.url;
      },
    });
  }

  function updateScopeSlot() {
    const slot = dialog?.querySelector('[data-watch-slot="scope"]');
    if (!slot) return;
    const headline = prefs.paused ? 'Alerts paused.' : describeRules(prefs, directory);
    slot.querySelector('strong').textContent = headline;
  }

  function updateHeadUnread() {
    if (!dialog) return;
    const unread = unreadCount(memory.alerts);
    const feedTab = dialog.querySelector('#watch-tab-feed');
    if (!feedTab) return;
    feedTab.setAttribute('aria-label', unread > 0 ? `Feed, ${unread} unread` : 'Feed');
    let badge = feedTab.querySelector('[data-watch-slot="tab-unread"]');
    if (unread > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'watch-tab-badge';
        badge.dataset.watchSlot = 'tab-unread';
        badge.setAttribute('aria-hidden', 'true');
        feedTab.append(' ', badge);
      }
      badge.textContent = String(unread);
    } else {
      badge?.remove();
    }
  }

  function syncRuleControls() {
    if (!dialog) return;
    const clearBtn = dialog.querySelector('[data-watch-action="clear-rules"]');
    if (clearBtn) clearBtn.disabled = !hasRules(prefs);
    const ruleCount = prefs.countries.length + prefs.subjects.length;
    const manageTab = dialog.querySelector('#watch-tab-manage');
    if (manageTab) {
      let countEl = manageTab.querySelector('[data-watch-slot="tab-rules"]');
      if (ruleCount > 0) {
        if (!countEl) {
          countEl = document.createElement('span');
          countEl.className = 'watch-tab-count';
          countEl.dataset.watchSlot = 'tab-rules';
          manageTab.append(' ', countEl);
        }
        countEl.textContent = String(ruleCount);
      } else {
        countEl?.remove();
      }
    }
  }

  function selectTab(nextTab, focusTab = false) {
    activeTab = TABS.includes(nextTab) ? nextTab : 'feed';
    if (!dialog) return;
    for (const key of TABS) {
      const btn = dialog.querySelector(`#watch-tab-${key}`);
      const panel = dialog.querySelector(`#watch-panel-${key}`);
      const on = key === activeTab;
      if (btn) {
        btn.setAttribute('aria-selected', String(on));
        btn.setAttribute('tabindex', on ? '0' : '-1');
        if (on && focusTab) btn.focus({ preventScroll: true });
      }
      if (panel) panel.hidden = !on;
    }
    if (activeTab === 'daily') updateSlot('daily', renderDailySlot({ mode, dailyMarkup: dailyMarkup() }));
    if (activeTab === 'manage' && pushAvailability.reason === 'checking') void refreshPushAvailability();
    const body = dialog.querySelector('.watch-drawer-body');
    if (body) body.scrollTop = 0;
  }

  function updateSlot(name, markup) {
    const el = dialog?.querySelector(`[data-watch-slot="${name}"]`);
    if (!el) return;
    el.innerHTML = markup;
  }

  function refreshOpenDialog({ full = false } = {}) {
    if (!dialog?.open) return;
    if (full) {
      const body = dialog.querySelector('.watch-drawer-body');
      const scrollTop = body?.scrollTop ?? 0;
      dialog.innerHTML = renderDialogShell(dialogProps());
      const nextBody = dialog.querySelector('.watch-drawer-body');
      if (nextBody) nextBody.scrollTop = scrollTop;
      return;
    }
    const alertsEl = dialog.querySelector('[data-watch-slot="alerts"]');
    const matchesEl = dialog.querySelector('[data-watch-slot="matches"]');
    const dailyEl = dialog.querySelector('[data-watch-slot="daily"]');
    if (alertsEl && !alertsEl.contains(document.activeElement)) {
      alertsEl.innerHTML = renderAlertsSlot({ alerts: memory.alerts, mode });
    }
    if (matchesEl && !matchesEl.contains(document.activeElement)) {
      matchesEl.innerHTML = renderMatchesSlot({ currentMatches, prefs, mode, liveLoaded });
    }
    if (dailyEl && activeTab === 'daily' && !dailyEl.contains(document.activeElement)) {
      dailyEl.innerHTML = renderDailySlot({ mode, dailyMarkup: dailyMarkup() });
    }
    updateHeadUnread();
    syncRuleControls();
    updateScopeSlot();
  }

  function persistPrefs(next) {
    const beforeSig = ruleSignature(prefs);
    prefs = normalizePrefs(writePrefs(next), validCountries);
    const rulesChanged = ruleSignature(prefs) !== beforeSig;
    if (rulesChanged) {
      clearPushTestFeedback();
      rebaselineEngine();
      void syncPushIfActive({ prefs }).then((res) => {
        if (res && !res.skipped) {
          pushConfig = readPushConfig();
          pushStatus = res.ok ? null : { message: res.message, error: true };
          updateSlot('push', renderPushControls(pushControlProps()));
        }
      });
    }
    recomputeMatches();
    syncBadge();
    syncRuleControls();
    onKeepAliveChange();
    onPrefsChange();
  }

  function ensureDialog() {
    if (dialog?.isConnected) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'watch-dialog';
    dialog.id = 'watch-dialog';
    dialog.setAttribute('aria-labelledby', 'watch-title');
    dialog.setAttribute('closedby', 'any');
    document.body.append(dialog);
    wireBackdropClose(dialog);

    dialog.addEventListener('close', () => {
      syncBadge();
      // The active element is no guide here, because it can still be a control of the closed dialog.
      const openerGone = Boolean(opener) && !opener.isConnected;
      opener = null;
      onClose({ openerGone });
    });

    dialog.addEventListener('input', (event) => {
      if (event.target.id !== 'watch-country-input') return;
      countryQuery = event.target.value;
      updateSlot('country-options', renderCountryOptions(directory, countryQuery, prefs.countries));
    });

    dialog.addEventListener('change', async (event) => {
      const target = event.target;
      if (target.dataset.watchSubject) {
        persistPrefs({ ...prefs, subjects: toggleItem(prefs.subjects, target.dataset.watchSubject) });
        updateSlot('matches', renderMatchesSlot({ currentMatches, prefs, mode, liveLoaded }));
        updateScopeSlot();
        return;
      }
      if (target.matches('[data-watch-level]')) {
        persistPrefs({ ...prefs, level: target.value });
        onAnnounce(`Alert severity set to ${target.options[target.selectedIndex].text}`);
        return;
      }
      if (target.matches('[data-watch-push-breaking]')) {
        void applyPushUpdate({ breaking: target.checked, daily: pushConfig.daily, time: pushConfig.time, zone: pushConfig.zone });
        return;
      }
      if (target.matches('[data-watch-push-daily]')) {
        void applyPushUpdate({ breaking: pushConfig.breaking, daily: target.checked, time: pushConfig.time, zone: pushConfig.zone });
        return;
      }
      if (target.matches('[data-watch-push-time]')) {
        if (!isValidTime(target.value)) return;
        if (pushConfig.breaking || pushConfig.daily) {
          void applyPushUpdate({ breaking: pushConfig.breaking, daily: pushConfig.daily, time: target.value, zone: pushConfig.zone });
        } else {
          pushConfig = { ...pushConfig, time: target.value };
        }
        return;
      }
      if (target.matches('[data-watch-desktop]')) {
        if (!target.checked) {
          persistPrefs({ ...prefs, desktop: false });
          updateSlot('desktop', renderDesktopControl(prefs, desktopStatus()));
          onAnnounce('Desktop notifications turned off');
          return;
        }
        let permission = desktopStatus();
        // Direct user gesture only. Never auto-prompt on load or storage sync.
        if (permission === 'default' && typeof Notification?.requestPermission === 'function') {
          try {
            permission = await Notification.requestPermission();
          } catch {
            permission = desktopStatus();
          }
        }
        persistPrefs({ ...prefs, desktop: permission === 'granted' });
        updateSlot('desktop', renderDesktopControl(prefs, permission));
        onAnnounce(permission === 'granted' ? 'Desktop notifications turned on' : 'Desktop notifications unavailable. In-app alerts still work.');
      }
    });

    dialog.addEventListener('keydown', (event) => {
      const tab = event.target.closest?.('[data-watch-tab]');
      if (!tab) return;
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const at = TABS.indexOf(activeTab);
        const next = event.key === 'Home' ? TABS[0]
          : event.key === 'End' ? TABS.at(-1)
            : TABS[(at + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length];
        selectTab(next, true);
      }
    });

    dialog.addEventListener('click', (event) => {
      const tabBtn = event.target.closest('[data-watch-tab]');
      if (tabBtn) {
        selectTab(tabBtn.dataset.watchTab);
        return;
      }

      const openLink = event.target.closest('[data-watch-open-story]');
      if (openLink) {
        event.preventDefault();
        const id = openLink.dataset.watchOpenStory;
        memory.alerts = markRead(memory.alerts, id);
        writeMemory(memory);
        syncBadge();
        dialog.close();
        onOpenStory(id);
        return;
      }

      const addBtn = event.target.closest('[data-watch-add-country]');
      if (addBtn) {
        const slug = addBtn.dataset.watchAddCountry;
        persistPrefs({ ...prefs, countries: toggleItem(prefs.countries, slug) });
        countryQuery = '';
        const input = dialog.querySelector('#watch-country-input');
        if (input) input.value = '';
        updateSlot('country-chips', renderCountryChips(prefs, directory));
        updateSlot('country-options', renderCountryOptions(directory, countryQuery, prefs.countries));
        updateSlot('matches', renderMatchesSlot({ currentMatches, prefs, mode, liveLoaded }));
        updateScopeSlot();
        input?.focus({ preventScroll: true });
        return;
      }

      const removeBtn = event.target.closest('[data-watch-remove-country]');
      if (removeBtn) {
        const slug = removeBtn.dataset.watchRemoveCountry;
        persistPrefs({ ...prefs, countries: prefs.countries.filter((s) => s !== slug) });
        updateSlot('country-chips', renderCountryChips(prefs, directory));
        updateSlot('country-options', renderCountryOptions(directory, countryQuery, prefs.countries));
        updateSlot('matches', renderMatchesSlot({ currentMatches, prefs, mode, liveLoaded }));
        updateScopeSlot();
        const nextFocus = dialog.querySelector('[data-watch-remove-country]') ?? dialog.querySelector('#watch-country-input');
        nextFocus?.focus({ preventScroll: true });
        return;
      }

      const actionBtn = event.target.closest('[data-watch-action]');
      if (!actionBtn) return;
      const action = actionBtn.dataset.watchAction;
      if (action === 'close') {
        dialog.close();
      } else if (action === 'toggle-pause') {
        persistPrefs({ ...prefs, paused: !prefs.paused });
        actionBtn.setAttribute('aria-pressed', String(prefs.paused));
        actionBtn.textContent = prefs.paused ? 'Resume' : 'Pause';
        updateScopeSlot();
        onAnnounce(prefs.paused ? 'Watchlist alerts paused' : 'Watchlist alerts resumed');
      } else if (action === 'mark-read') {
        memory.alerts = markRead(memory.alerts, actionBtn.dataset.watchId);
        writeMemory(memory);
        syncBadge();
        updateHeadUnread();
        updateSlot('alerts', renderAlertsSlot({ alerts: memory.alerts, mode }));
        dialog.querySelector('[data-watch-action="mark-read"]')?.focus({ preventScroll: true });
      } else if (action === 'mark-all-read') {
        memory.alerts = markAllRead(memory.alerts);
        writeMemory(memory);
        syncBadge();
        updateHeadUnread();
        updateSlot('alerts', renderAlertsSlot({ alerts: memory.alerts, mode }));
        onAnnounce('All watchlist alerts marked read');
      } else if (action === 'clear-alerts') {
        memory.alerts = [];
        writeMemory(memory);
        syncBadge();
        updateHeadUnread();
        updateSlot('alerts', renderAlertsSlot({ alerts: memory.alerts, mode }));
        onAnnounce('Watchlist alerts cleared');
      } else if (action === 'clear-rules') {
        persistPrefs({ ...prefs, countries: [], subjects: [] });
        refreshOpenDialog({ full: true });
        onAnnounce('Watchlist rules cleared');
      } else if (action === 'push-remove') {
        void (async () => {
          if (pushBusy || pushTestBusy) return;
          clearPushTestFeedback();
          pushBusy = true;
          pushStatus = { message: 'Removing this device from background alerts.', error: false };
          updateSlot('push', renderPushControls(pushControlProps()));
          const res = await removePushDevice();
          pushConfig = res.config;
          pushBusy = false;
          pushStatus = { message: res.message, error: !res.ok };
          updateSlot('push', renderPushControls(pushControlProps()));
          onAnnounce(res.message);
        })();
      } else if (action === 'push-test') {
        void runPushTestAlert();
      }
    });

    return dialog;
  }

  subscribePrefs((next) => {
    const beforeSig = ruleSignature(prefs);
    prefs = normalizePrefs(next, validCountries);
    if (ruleSignature(prefs) !== beforeSig) {
      clearPushTestFeedback();
      rebaselineEngine();
      void syncPushIfActive({ prefs }).then((res) => {
        if (res && !res.skipped) {
          pushConfig = readPushConfig();
          pushStatus = res.ok ? null : { message: res.message, error: true };
          if (dialog?.open) updateSlot('push', renderPushControls(pushControlProps()));
        }
      });
    }
    recomputeMatches();
    syncBadge();
    refreshOpenDialog({ full: true });
    onKeepAliveChange();
    onPrefsChange();
  });

  subscribePushConfig((nextConfig) => {
    clearPushTestFeedback();
    pushConfig = nextConfig;
    if (nextConfig.pendingDelete) {
      pushStatus = { message: 'Device removal is pending sync. We will retry when online.', error: true };
    } else if (nextConfig.pendingSync) {
      pushStatus = { message: 'Watchlist changes have not synced yet. We will retry when online.', error: true };
    } else if (pushStatus?.error) {
      pushStatus = null;
    }
    if (dialog?.open) {
      updateSlot('push', renderPushControls(pushControlProps()));
    }
  });

  const runPendingPush = () => {
    void retryPendingPush({ prefs }).then((res) => {
      if (!res || res.skipped) return;
      pushConfig = readPushConfig();
      if (res.message || res.ok) {
        pushStatus = { message: res.message, error: !res.ok };
        if (res.ok && !res.message) pushStatus = null;
        if (dialog?.open) updateSlot('push', renderPushControls(pushControlProps()));
      }
    });
  };
  if (typeof globalThis.addEventListener === 'function') {
    globalThis.addEventListener('online', runPendingPush);
  }
  runPendingPush();

  subscribeMemory((nextMemory) => {
    memory = nextMemory;
    syncBadge();
    if (dialog?.open) {
      updateHeadUnread();
      const alertsEl = dialog.querySelector('[data-watch-slot="alerts"]');
      if (alertsEl) alertsEl.innerHTML = renderAlertsSlot({ alerts: memory.alerts, mode });
    }
  });

  return {
    headerButton: () => watchHeaderButton({ unread: unreadCount(memory.alerts), paused: prefs.paused }),
    syncBadge,
    /** The rules now in use. They can differ from storage when the browser blocks it. */
    preferences: () => prefs,
    shouldKeepAlive: () => mode === 'live' && shouldKeepAlive(prefs, desktopStatus()),
    setMode(nextMode) {
      mode = nextMode;
      if (mode !== 'live') clearToasts();
      recomputeMatches();
      refreshOpenDialog();
      onKeepAliveChange();
    },
    open(tabOverride = null) {
      clearToasts();
      recomputeMatches();
      if (tabOverride !== 'daily') dailyNow = null;
      activeTab = TABS.includes(tabOverride) ? tabOverride : hasRules(prefs) ? 'feed' : 'manage';
      pushConfig = readPushConfig();
      if (pushConfig.pendingDelete) {
        pushStatus = { message: 'Device removal is pending sync. We will retry when online.', error: true };
      } else if (pushConfig.pendingSync && (pushConfig.breaking || pushConfig.daily)) {
        pushStatus = { message: 'Watchlist changes have not synced yet. We will retry when online.', error: true };
      }
      const el = ensureDialog();
      el.innerHTML = renderDialogShell(dialogProps());
      if (!el.open) {
        opener = document.activeElement;
        el.showModal();
      }
      const body = el.querySelector('.watch-drawer-body');
      if (body) body.scrollTop = 0;
      if (activeTab === 'manage' || pushAvailability.reason === 'checking') void refreshPushAvailability();
    },
    openDaily(nowTs = null) {
      const now = Date.now();
      const min = Date.UTC(2020, 0, 1);
      dailyNow = Number.isSafeInteger(nowTs) && nowTs >= min && nowTs <= now + 24 * 3600e3
        ? nowTs
        : null;
      this.open('daily');
    },
    close() {
      if (dialog?.open) dialog.close();
    },
    updateLive(items, { mode: currentMode, liveLoaded: loaded, sources = [], allItems = null } = {}) {
      mode = currentMode ?? mode;
      if (mode !== 'live' || !loaded || !Array.isArray(items)) {
        liveLoaded = Boolean(loaded && mode === 'live');
        if (mode !== 'live') {
          dailyItems = [];
          clearToasts();
        }
        recomputeMatches();
        refreshOpenDialog();
        return;
      }

      liveItems = withStaleSources(items, sources);
      dailyItems = withStaleSources(Array.isArray(allItems) ? allItems : items, sources);
      liveLoaded = true;
      if (!hasRules(prefs)) {
        currentMatches = [];
        refreshOpenDialog();
        return;
      }
      try {
        if (globalThis.localStorage?.getItem(MEMORY_KEY)) memory.alerts = readMemory().alerts;
      } catch { /* ignore blocked storage */ }
      const result = advance(memory.engineState, liveItems, prefs, Date.now());
      memory.engineState = result?.state ?? memory.engineState;
      const incoming = Array.isArray(result?.alerts) ? result.alerts : [];

      if (!prefs.paused && incoming.length > 0) {
        const seen = new Set(memory.alerts.flatMap((a) => [a.story.id, ...(a.story.aliases ?? [])]));
        const fresh = [];
        for (const row of incoming) {
          const ids = [row?.story?.id, ...(row?.story?.aliases ?? [])].filter(Boolean);
          if (!ids.length || ids.some((id) => seen.has(id))) continue;
          for (const id of ids) seen.add(id);
          fresh.push(row);
        }
        memory.alerts = mergeAlerts(memory.alerts, incoming, Date.now());
        writeMemory(memory);
        syncBadge();
        if (fresh.length > 0) {
          onAnnounce(`${fresh.length} new watchlist ${fresh.length === 1 ? 'alert' : 'alerts'}`);
          showHighToasts(fresh);
          maybeNotifyDesktop(fresh);
        }
      } else {
        writeMemory(memory);
      }

      recomputeMatches();
      refreshOpenDialog();
    },
  };
}
