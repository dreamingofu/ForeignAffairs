// Interactive Watchlist UI controller. Imports src/watch/engine.js (provided by separate branch).
import { advance, matches } from './engine.js';
import { normalizePrefs, readPrefs, subscribePrefs, writePrefs } from './prefs.js';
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
  renderDesktopControl,
  renderDialogShell,
  renderMatchesSlot,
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
  onOpenStory = (id) => { location.hash = `#/story/${id}`; },
}) {
  const validCountries = new Set(directory.map((c) => c.slug));
  let prefs = normalizePrefs(readPrefs(), validCountries);
  let memory = readMemory();
  let mode = 'demo';
  let liveLoaded = false;
  let liveItems = [];
  let countryQuery = '';
  let activeTab = 'feed';
  let currentMatches = [];
  let dialog = null;
  let toastBox = null;
  const toastTimers = new Map();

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
    activeTab = nextTab === 'manage' ? 'manage' : 'feed';
    if (!dialog) return;
    for (const key of ['feed', 'manage']) {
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
      dialog.innerHTML = renderDialogShell({
        prefs,
        alerts: memory.alerts,
        currentMatches,
        directory,
        query: countryQuery,
        mode,
        liveLoaded,
        permission: desktopStatus(),
        activeTab,
      });
      const nextBody = dialog.querySelector('.watch-drawer-body');
      if (nextBody) nextBody.scrollTop = scrollTop;
      return;
    }
    const alertsEl = dialog.querySelector('[data-watch-slot="alerts"]');
    const matchesEl = dialog.querySelector('[data-watch-slot="matches"]');
    if (alertsEl && !alertsEl.contains(document.activeElement)) {
      alertsEl.innerHTML = renderAlertsSlot({ alerts: memory.alerts, mode });
    }
    if (matchesEl && !matchesEl.contains(document.activeElement)) {
      matchesEl.innerHTML = renderMatchesSlot({ currentMatches, prefs, mode, liveLoaded });
    }
    updateHeadUnread();
    syncRuleControls();
    updateScopeSlot();
  }

  function persistPrefs(next) {
    const beforeSig = ruleSignature(prefs);
    prefs = normalizePrefs(writePrefs(next), validCountries);
    if (ruleSignature(prefs) !== beforeSig) rebaselineEngine();
    recomputeMatches();
    syncBadge();
    syncRuleControls();
    onKeepAliveChange();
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
      onClose();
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
        const next = event.key === 'Home' ? 'feed' : event.key === 'End' ? 'manage' : activeTab === 'feed' ? 'manage' : 'feed';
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
      }
    });

    return dialog;
  }

  subscribePrefs((next) => {
    const beforeSig = ruleSignature(prefs);
    prefs = normalizePrefs(next, validCountries);
    if (ruleSignature(prefs) !== beforeSig) rebaselineEngine();
    recomputeMatches();
    syncBadge();
    refreshOpenDialog({ full: true });
    onKeepAliveChange();
  });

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
    shouldKeepAlive: () => mode === 'live' && shouldKeepAlive(prefs, desktopStatus()),
    setMode(nextMode) {
      mode = nextMode;
      if (mode !== 'live') clearToasts();
      recomputeMatches();
      refreshOpenDialog();
      onKeepAliveChange();
    },
    open() {
      clearToasts();
      recomputeMatches();
      activeTab = hasRules(prefs) ? 'feed' : 'manage';
      const el = ensureDialog();
      el.innerHTML = renderDialogShell({
        prefs,
        alerts: memory.alerts,
        currentMatches,
        directory,
        query: countryQuery,
        mode,
        liveLoaded,
        permission: desktopStatus(),
        activeTab,
      });
      if (!el.open) el.showModal();
      const body = el.querySelector('.watch-drawer-body');
      if (body) body.scrollTop = 0;
    },
    close() {
      if (dialog?.open) dialog.close();
    },
    updateLive(items, { mode: currentMode, liveLoaded: loaded, sources = [] } = {}) {
      mode = currentMode ?? mode;
      if (mode !== 'live' || !loaded || !Array.isArray(items)) {
        liveLoaded = Boolean(loaded && mode === 'live');
        if (mode !== 'live') clearToasts();
        recomputeMatches();
        refreshOpenDialog();
        return;
      }

      liveItems = withStaleSources(items, sources);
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
