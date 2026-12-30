// Escaped html`` templates for the Watchlist header trigger, drawer dialog and transient toasts.
import { byline } from '../data/sources.js';
import { icons } from '../icons.js';
import { eventTime, timeAgo } from '../lib/events.js';
import { html, raw } from '../lib/html.js';
import { SUBJECTS } from '../layers/lib.js';
import { DEFAULT_TIME, defaultZone } from './push-client.js';
import { alertBadgeText, describeRules, filterCountries, hasRules, unreadCount } from './state.js';

const bellIcon = raw('<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/></svg>');

export function watchHeaderButton({ unread, paused }) {
  const badge = alertBadgeText(unread);
  const label = unread > 0
    ? `Watchlist, ${unread} unread ${unread === 1 ? 'alert' : 'alerts'}`
    : paused ? 'Watchlist, alerts paused' : 'Watchlist';
  return html`<button type="button" class="watch-trigger ${paused ? 'is-paused' : ''}" id="watch-open" data-action="watch-open" aria-haspopup="dialog" aria-controls="watch-dialog" aria-label="${label}" title="${label}">${bellIcon}${badge && html`<span class="watch-badge" aria-hidden="true">${badge}</span>`}</button>`;
}

const reasonChips = (reasons) => reasons?.length > 0 && html`<ul class="watch-reasons" aria-label="Matched because">${reasons.map((r) => html`<li>${r}</li>`)}</ul>`;

const storyMeta = (story, now) => {
  const parts = [];
  if (story.source) parts.push(byline(story.source));
  const at = eventTime(story);
  if (at !== null && !story.dateOnly) parts.push(timeAgo(at, now));
  return parts.join(' · ');
};

export function renderAlertsSlot({ alerts, mode }) {
  const unread = unreadCount(alerts);
  return html`<div class="watch-section-head">
    <h2>Alerts</h2>
    <div class="watch-head-actions">
      <button type="button" class="watch-link-btn" data-watch-action="mark-all-read" ${unread === 0 ? raw('disabled') : ''}>Mark all read</button>
      ${alerts.length > 0 && html`<button type="button" class="watch-link-btn" data-watch-action="clear-alerts">Clear</button>`}
    </div>
  </div>
  ${alerts.length === 0
    ? html`<p class="watch-empty">${mode === 'live'
      ? 'No alerts yet. New matching Live reports published in the past two hours appear here after the first check.'
      : 'Demo stories never raise alerts. Switch to Live news to receive alerts.'}</p>`
    : html`<ul class="watch-list">${alerts.map((a) => html`<li class="watch-item ${a.read ? 'is-read' : 'is-unread'}">
      <div class="watch-item-main">
        <a class="watch-story-link" href="#/story/${a.story.id}" data-watch-open-story="${a.story.id}">
          <i class="dot ${a.story.severity ?? 'unrated'}" aria-hidden="true"></i>
          <span>${a.story.title}</span>
        </a>
        <div class="watch-item-meta">${storyMeta(a.story, Date.now())}</div>
        ${reasonChips(a.reasons)}
      </div>
      ${!a.read && html`<button type="button" class="watch-mark-read" data-watch-action="mark-read" data-watch-id="${a.story.id}" aria-label="Mark alert read">Read</button>`}
    </li>`)}</ul>`}`;
}

export function renderMatchesSlot({ currentMatches, prefs, mode, liveLoaded }) {
  const rulesSet = hasRules(prefs);
  return html`<div class="watch-section-head">
    <h2>Current matches <span class="watch-count">${mode === 'live' ? currentMatches.length : 0}</span></h2>
  </div>
  ${mode !== 'live'
    ? html`<p class="watch-empty">Switch to Live news to see stories matching your watchlist.</p>`
    : !rulesSet
      ? html`<p class="watch-empty">Choose a country or subject below to start matching live headlines.</p>`
      : !liveLoaded
        ? html`<p class="watch-empty">Waiting for the live feed to answer.</p>`
        : currentMatches.length === 0
          ? html`<p class="watch-empty">No current live headlines match these rules.</p>`
          : html`<ul class="watch-list">${currentMatches.map((m) => html`<li class="watch-item">
            <div class="watch-item-main">
              <a class="watch-story-link" href="#/story/${m.story.id}" data-watch-open-story="${m.story.id}">
                <i class="dot ${m.story.severity ?? 'unrated'}" aria-hidden="true"></i>
                <span>${m.story.title}</span>
              </a>
              <div class="watch-item-meta">${storyMeta(m.story, Date.now())}</div>
              ${reasonChips(m.reasons)}
            </div>
          </li>`)}</ul>`}`;
}

export function renderCountryChips(prefs, directory) {
  if (!prefs.countries.length) {
    return html`<p class="watch-hint">No countries selected yet.</p>`;
  }
  return html`<ul class="watch-chips" aria-label="Watched countries">${prefs.countries.map((slug) => {
    const name = directory.find((c) => c.slug === slug)?.name ?? slug;
    return html`<li><button type="button" class="watch-chip" data-watch-remove-country="${slug}" aria-label="Remove ${name}">${name} <span aria-hidden="true">×</span></button></li>`;
  })}</ul>`;
}

export function renderCountryOptions(directory, query, selected) {
  if (!String(query ?? '').trim()) return '';
  const results = filterCountries(directory, query, selected, 8);
  if (!results.length) {
    return html`<p class="watch-hint">No matching countries left to add.</p>`;
  }
  return html`<ul class="watch-country-results" aria-label="Add a country">${results.map((c) => html`<li><button type="button" data-watch-add-country="${c.slug}"><span>${c.name}</span><small>${c.region}</small></button></li>`)}</ul>`;
}

function desktopHelp(permission, desktopOn) {
  if (permission === 'unsupported') return 'Browser notifications are not supported here. In-app alerts still work while a Live tab stays open.';
  if (permission === 'denied') return 'Blocked by browser settings. In-app alerts still work while a Live tab stays open.';
  if (desktopOn && permission === 'granted') return 'Enabled for desktop alerts while this Live Meridian tab stays open.';
  return 'Optional open-tab desktop alerts. Optional background alerts in Manage can continue when no tab is open.';
}

export function renderDesktopControl(prefs, permission) {
  const disabled = permission === 'unsupported' || permission === 'denied';
  const checked = Boolean(prefs.desktop && permission === 'granted');
  return html`<label class="watch-toggle">
    <input type="checkbox" data-watch-desktop ${checked ? raw('checked') : ''} ${disabled ? raw('disabled') : ''} />
    <span>Desktop notifications</span>
  </label>
  <p class="watch-hint">${desktopHelp(permission, checked)}</p>`;
}

export function renderPushControls({
  pushConfig,
  pushAvailability,
  pushStatus,
  pushBusy,
  pushTestStatus,
  pushTestBusy = false,
  permission = 'default',
  prefs,
}) {
  const cfg = pushConfig ?? { token: '', breaking: false, daily: false, time: DEFAULT_TIME, zone: defaultZone() };
  const avail = pushAvailability ?? { available: true, reason: 'idle', message: '' };
  const canToggle = !pushBusy && !pushTestBusy && (avail.available || cfg.breaking || cfg.daily);
  const hasActive = Boolean(cfg.breaking || cfg.daily);
  const optedIn = Boolean(cfg.token && hasActive && !cfg.pendingDelete);
  const testUnavailable = prefs?.paused
    ? 'Unpause the watchlist to test background delivery.'
    : cfg.pendingSync || !cfg.syncedAt
      ? 'Background alert settings must finish syncing before a test can be sent.'
      : permission !== 'granted'
        ? 'Allow notifications in browser settings before testing. Meridian will not prompt you.'
        : '';
  const testStatusText = pushTestStatus?.message || testUnavailable;
  const statusText = pushStatus?.message || (!avail.available ? avail.message : '');
  const statusError = Boolean(pushStatus?.error || (!avail.available && avail.reason !== 'idle' && avail.reason !== 'checking'));
  const pauseNote = prefs?.paused || !hasRules(prefs ?? { countries: [], subjects: [] })
    ? ' Background sends stay suspended while paused or while no rules are set.'
    : '';
  return html`<div class="watch-push-card">
    <p class="watch-push-heading"><strong>Alerts when this tab is closed</strong></p>
    <label class="watch-toggle">
      <input type="checkbox" data-watch-push-breaking ${cfg.breaking ? raw('checked') : ''} ${canToggle ? '' : raw('disabled')} />
      <span>Background breaking alerts</span>
    </label>
    <label class="watch-toggle">
      <input type="checkbox" data-watch-push-daily ${cfg.daily ? raw('checked') : ''} ${canToggle ? '' : raw('disabled')} />
      <span>Daily 24-hour briefing alert</span>
    </label>
    <div class="watch-push-schedule">
      <div>
        <label for="watch-push-time">Daily alert time</label>
        <input id="watch-push-time" type="time" data-watch-push-time value="${cfg.time}" ${pushBusy || pushTestBusy ? raw('disabled') : ''} />
      </div>
      <div class="watch-push-zone" aria-label="Detected time zone">${cfg.zone}</div>
    </div>
    <p class="watch-push-consent">Turning on either option sends your browser push subscription, watchlist rules, schedule and time zone to this Meridian server. Notification text may appear on your lock screen. A random device key stays in this browser so you can update or remove this device.${pauseNote}</p>
    ${statusText && html`<p class="watch-push-status ${statusError ? 'is-error' : ''}" role="status" aria-live="polite">${statusText}</p>`}
    ${optedIn && html`<div class="watch-push-test">
      ${testStatusText && html`<p class="watch-push-status ${pushTestStatus?.error ? 'is-error' : ''}" role="status" aria-live="polite">${testStatusText}</p>`}
      <button type="button" class="watch-push-test-button" data-watch-action="push-test" ${pushBusy || pushTestBusy || testUnavailable ? raw('disabled') : ''}>${pushTestBusy ? 'Sending test alert…' : 'Send test alert'}</button>
      <p class="watch-push-test-hint">Sends one generic alert to this device. No watchlist rules are needed, and browser confirmation does not mean you saw it.</p>
    </div>`}
    ${(hasActive || cfg.token) && html`<div class="watch-push-actions">
      <button type="button" class="watch-push-remove" data-watch-action="push-remove" ${pushBusy || pushTestBusy ? raw('disabled') : ''}>Remove this device</button>
    </div>`}
  </div>`;
}

export function renderDailySlot({ mode, dailyMarkup }) {
  if (mode !== 'live') {
    return html`<p class="watch-empty">Switch to Live news to view your rolling 24-hour daily briefing.</p>`;
  }
  return dailyMarkup ?? html`<p class="watch-empty">Waiting for the live feed to answer.</p>`;
}

export function renderDialogShell({
  prefs,
  alerts,
  currentMatches,
  directory,
  query,
  mode,
  liveLoaded,
  permission,
  activeTab = 'feed',
  dailyMarkup = null,
  pushConfig = null,
  pushAvailability = null,
  pushStatus = null,
  pushBusy = false,
  pushTestStatus = null,
  pushTestBusy = false,
}) {
  const unread = unreadCount(alerts);
  const ruleCount = prefs.countries.length + prefs.subjects.length;
  const tab = ['feed', 'daily', 'manage'].includes(activeTab) ? activeTab : 'feed';
  return html`<div class="watch-drawer-head">
    <div class="watch-title-group">
      <h1 id="watch-title">Watchlist</h1>
    </div>
    <div class="watch-head-controls">
      <button type="button" class="watch-pause-btn" data-watch-action="toggle-pause" aria-pressed="${String(prefs.paused)}">${prefs.paused ? 'Resume' : 'Pause'}</button>
      <button type="button" class="watch-close-btn" data-watch-action="close" aria-label="Close watchlist">${icons.close}</button>
    </div>
  </div>
  <div class="watch-tabs" role="tablist" aria-label="Watchlist views">
    <button type="button" role="tab" id="watch-tab-feed" class="watch-tab" data-watch-tab="feed" aria-controls="watch-panel-feed" aria-selected="${String(tab === 'feed')}" aria-label="${unread > 0 ? `Feed, ${unread} unread` : 'Feed'}" tabindex="${tab === 'feed' ? '0' : '-1'}">
      Feed ${unread > 0 && html`<span class="watch-tab-badge" data-watch-slot="tab-unread" aria-hidden="true">${unread}</span>`}
    </button>
    <button type="button" role="tab" id="watch-tab-daily" class="watch-tab" data-watch-tab="daily" aria-controls="watch-panel-daily" aria-selected="${String(tab === 'daily')}" tabindex="${tab === 'daily' ? '0' : '-1'}">
      Daily
    </button>
    <button type="button" role="tab" id="watch-tab-manage" class="watch-tab" data-watch-tab="manage" aria-controls="watch-panel-manage" aria-selected="${String(tab === 'manage')}" tabindex="${tab === 'manage' ? '0' : '-1'}">
      Manage ${ruleCount > 0 && html`<span class="watch-tab-count" data-watch-slot="tab-rules">${ruleCount}</span>`}
    </button>
  </div>
  <div class="watch-drawer-body">
    <div class="watch-scope" data-watch-slot="scope">
      <p><strong>${prefs.paused ? 'Alerts paused.' : describeRules(prefs, directory)}</strong></p>
      <p class="watch-hint">Watchlist rules stay in this browser by default. Keep Live open for alerts on reports from the past two hours, or opt in to background alerts in Manage to receive them without an open tab.</p>
    </div>

    <div id="watch-panel-feed" role="tabpanel" aria-labelledby="watch-tab-feed" ${tab === 'feed' ? '' : raw('hidden')}>
      <section class="watch-section" data-watch-slot="alerts" aria-label="Watchlist alerts">
        ${renderAlertsSlot({ alerts, mode })}
      </section>

      <section class="watch-section" data-watch-slot="matches" aria-label="Current live matches">
        ${renderMatchesSlot({ currentMatches, prefs, mode, liveLoaded })}
      </section>
    </div>

    <div id="watch-panel-daily" role="tabpanel" aria-labelledby="watch-tab-daily" ${tab === 'daily' ? '' : raw('hidden')}>
      <div data-watch-slot="daily">${renderDailySlot({ mode, dailyMarkup })}</div>
    </div>

    <div id="watch-panel-manage" role="tabpanel" aria-labelledby="watch-tab-manage" ${tab === 'manage' ? '' : raw('hidden')}>
      <p class="watch-hint">A story matches any picked country, or any picked subject. When both groups are set, it must match both.</p>
      <section class="watch-section" aria-labelledby="watch-countries-heading">
        <div class="watch-section-head">
          <h2 id="watch-countries-heading">Countries</h2>
        </div>
        <div data-watch-slot="country-chips">${renderCountryChips(prefs, directory)}</div>
        <div class="watch-country-search">
          <label class="sr-only" for="watch-country-input">Search countries to watch</label>
          <input id="watch-country-input" type="search" autocomplete="off" value="${query}" placeholder="Type a country name to add" />
        </div>
        <div data-watch-slot="country-options">${renderCountryOptions(directory, query, prefs.countries)}</div>
      </section>

      <section class="watch-section" aria-labelledby="watch-subjects-heading">
        <div class="watch-section-head">
          <h2 id="watch-subjects-heading">Subjects</h2>
        </div>
        <ul class="watch-subjects">${Object.entries(SUBJECTS).map(([key, { label, covers }]) => html`<li>
          <label title="${covers}">
            <input type="checkbox" data-watch-subject="${key}" ${prefs.subjects.includes(key) ? raw('checked') : ''} />
            <span>${label}</span>
          </label>
        </li>`)}</ul>
      </section>

      <section class="watch-section" aria-labelledby="watch-settings-heading">
        <div class="watch-section-head">
          <h2 id="watch-settings-heading">Alert settings</h2>
        </div>
        <div class="watch-field">
          <label for="watch-level">Alert severity</label>
          <select id="watch-level" data-watch-level>
            <option value="high" ${prefs.level === 'high' ? raw('selected') : ''}>High only</option>
            <option value="medium" ${prefs.level === 'medium' ? raw('selected') : ''}>Medium and high</option>
            <option value="all" ${prefs.level === 'all' ? raw('selected') : ''}>All severities</option>
          </select>
          <p class="watch-hint">Severity applies to alerts only. All matching stories stay visible in Current matches.</p>
        </div>
        <div class="watch-field" data-watch-slot="desktop">
          ${renderDesktopControl(prefs, permission)}
        </div>
        <div class="watch-field" data-watch-slot="push">
          ${renderPushControls({ pushConfig, pushAvailability, pushStatus, pushBusy, pushTestStatus, pushTestBusy, permission, prefs })}
        </div>
        <div class="watch-footer-actions">
          <button type="button" class="watch-link-btn" data-watch-action="clear-rules" ${hasRules(prefs) ? '' : raw('disabled')}>Clear all rules</button>
        </div>
      </section>
    </div>
  </div>`;
}

export function renderToastCard(alert) {
  const source = alert.story.source ? byline(alert.story.source) : '';
  return html`<div class="watch-toast" data-watch-toast="${alert.story.id}" role="status">
    <div class="watch-toast-head">
      <span class="watch-toast-kicker"><i class="dot high" aria-hidden="true"></i> ${source ? `${source} · ` : ''}High severity (estimated)</span>
      <button type="button" class="watch-toast-close" data-watch-toast-dismiss="${alert.story.id}" aria-label="Dismiss notification">${icons.close}</button>
    </div>
    <a class="watch-toast-link" href="#/story/${alert.story.id}" data-watch-toast-open="${alert.story.id}">${alert.story.title}</a>
    ${alert.reasons?.length > 0 && html`<p class="watch-toast-why">${alert.reasons.join(', ')}</p>`}
  </div>`;
}
