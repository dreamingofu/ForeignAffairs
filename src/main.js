import '@fontsource-variable/source-serif-4/opsz.css';
import '@fontsource-variable/source-serif-4/opsz-italic.css';
import '@fontsource-variable/noto-serif';
import '@fontsource-variable/noto-serif/wght-italic.css';
import '@fontsource-variable/noto-sans';
import './styles.css';
import './intelligence/dashboard.css';
import './intelligence/daily.css';
import './intelligence/history.css';
import './context/context.css';
import './watch/watch.css';
import './watch/personal.css';
import { parseDailyRoute } from './watch/push-client.js';
import { buildPersonal, heldPages, interestsOf, PERSONAL_VISIT_KEY } from './watch/personal.js';
import { personalParts } from './watch/personal-view.js';
import { createWatch } from './watch/ui.js';
import { archiveSummary, combine, inWindow, preferCurrent, splitStories, takeArchive } from './context/archive.js';
import { followSections } from './context/jumps.js';
import { whyView } from './context/why.js';
import { demoEvents } from './data/demo.js';
import { glossary } from './data/glossary.js';
import directory from './countries/directory.json';
import { matchCountries } from './countries/match.js';
import { byline, safeLink, sourceName, sourceNote, sources } from './data/sources.js';
import { icons } from './icons.js';
import { mergeLive, publishersText, toStories } from './lib/coverage.js';
import { explainSeverity } from './lib/estimate.js';
import { clock, eventTime, filterEvents, stamp, statedTime, timeAgo, timelineLabel, timelineTicks, timeText, withLeadFirst } from './lib/events.js';
import { html, raw } from './lib/html.js';
import { liveMessage } from './lib/live-message.js';
import { createLiveUpdates } from './lib/live-updates.js';
import { startingMode } from './lib/mode.js';
import { compareCoverage, describeWording, latencyDetail } from './lib/provenance.js';
import { keepPlace, paint } from './lib/redraw.js';
import { createMap, insetMarkup } from './map.js';
import { buildIntelligence } from './intelligence/analysis.js';
import { selectDevelopments, SHORT_LIST } from './intelligence/briefing-view.js';
import { buildChanges } from './intelligence/changes.js';
import { buildDaily } from './intelligence/daily.js';
import { briefingTabs, dailyParts } from './intelligence/daily-view.js';
import { buildHistory } from './intelligence/history.js';
import { editionNames, historyParts, nextFocus, readDates } from './intelligence/history-view.js';
import { assessEvidence } from './intelligence/evidence.js';
import { tiesLink } from './intelligence/ties.js';
import { needsEditions, noteEditions, NO_EDITIONS, takeEditions } from './intelligence/saved.js';
import { isCurrent, lastSuccessfulCheck, renderIntelligenceDashboard } from './intelligence/view.js';
import { createVisits } from './intelligence/visits.js';

const $ = (selector) => document.querySelector(selector);
const LOAD_LIMIT = 30e3; // A silent server must not hold up later checks.
const HOUR = 3600e3;
const WINDOWS = [[6, '6 hours'], [24, '24 hours'], [72, '3 days'], [168, '7 days']];
const SEVERITY = { high: 'High', medium: 'Medium', low: 'Low' };

const store = {
  read(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Private browsing: saving lasts for this visit only. */ } },
};

const state = {
  mode: startingMode(store.read('meridian-mode', null), location.search),
  hours: 24, topic: '', severity: '', query: '', position: 1, playing: false, tour: -1, satellite: false,
  intelligenceHours: 24,
  saved: store.read('meridian-saved', []),
  // `items` is the current feed. `all` adds the archive, for the timeline, search and old links.
  live: { items: [], all: [], archive: takeArchive(), editions: NO_EDITIONS, sources: [], status: null, checkedAt: null, error: null, refreshing: false },
};

const allEvents = () => (state.mode === 'live' ? state.live.all : demoEvents);
const liveStory = (id) => toStories(state.live.all.filter((e) => e.id === id), state.live.all)[0];
/** A bookmark covers its whole group, so it still shows when newer coverage takes the headline. */
const savedCopy = (id) => {
  const story = liveStory(id);
  const ids = [id, ...(story?.coverage ?? []).map((c) => c.id), ...(story?.aliases ?? [])];
  return state.saved.find((e) => ids.includes(e.id));
};
const findEvent = (id) => demoEvents.find((e) => e.id === id) ?? liveStory(id) ?? savedCopy(id);
const isLive = (e) => e.id.startsWith('live-');
const route = () => {
  const [name = '', id = '', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  return { name: ['story', 'briefings', 'intelligence', 'learn', 'glossary', 'saved'].includes(name) ? name : 'map', id, rest };
};
const isWatchlist = () => location.hash.replace(/^#\/?/, '').split('/')[0] === 'watchlist';
const isWatchOverlay = () => isWatchlist() || parseDailyRoute(location.hash).open;
const announce = (text) => { $('#announcer').textContent = text; };
const watch = createWatch({
  directory,
  onAnnounce: announce,
  onKeepAliveChange: () => followLive(),
  onClose: ({ openerGone }) => {
    if (isWatchOverlay()) history.replaceState(history.state, '', `${location.pathname}${location.search}#/`);
    // A change of interests replaces the button that opened the dialog, so the browser cannot return to it.
    if (openerGone && isPersonal()) $('#page [data-action="watch-manage"]')?.focus({ preventScroll: true });
  },
  onPrefsChange: () => { if (isPersonal() && shown === 'pages') keepPlace($('#page'), renderPersonal); },
  onOpenStory: (id) => { location.hash = `#/story/${id}`; },
});

const map = createMap($('#stage'), {
  onOpen: (id) => { location.hash = `#/story/${id}`; },
  onTilesFailed: () => {
    const notice = $('#tile-notice');
    if (notice) notice.hidden = false;
  },
});

/* ---------- Shared pieces ---------- */

/** `data-time` marks the relative times, which are kept up to date. A date without a time stays as it is. */
const time = (e) => {
  const at = eventTime(e);
  const exact = at !== null && new Date(at).toISOString();
  return html`<time ${raw(e.dateOnly ? '' : `data-time="${Number(at)}"`)} ${raw(e.occurredAt ? 'data-label="occurred "' : '')} ${raw(exact ? `datetime="${e.dateOnly ? exact.slice(0, 10) : exact}"` : '')}>${timeText(e, Date.now())}</time>`;
};
const severityDot = (e) => html`<i class="dot ${e.severity ?? 'unrated'}"></i>`;
const severityText = (e) => (e.severity ? `${SEVERITY[e.severity]} severity (estimated)` : 'Severity not rated');
const inWords = new Intl.ListFormat('en-GB');
const publisher = (e) => (isLive(e) ? byline(e.source) : 'Illustrative');

/** Bookmarks from before sources existed have no coverage list, only their own BBC link. */
const coverageOf = (e) => e.coverage ?? [e];

const cueTitle = (flag) => (flag.from === 'source'
  ? `Source role “${flag.cue}”. Not independent confirmation.`
  : `Wording cue “${flag.cue}” in the ${flag.from}. Meridian marks wording, not truth.`);

function flagChips(flags) {
  if (!flags.length) return '';
  return html`<ul class="wording-flags" aria-label="Source and wording cues">${flags.map((f) => html`<li class="flag flag-${f.kind}" title="${cueTitle(f)}">${f.label}</li>`)}</ul>`;
}

/** Compact provenance line for desktop story lists and briefings. */
function provenanceLine(e) {
  const flags = describeWording(e.title, e.summary, e.source);
  const comparison = compareCoverage(e);
  const note = comparison.hasDisputed && !flags.some((f) => f.kind === 'disputed')
    ? 'Disputed wording appears in another report.'
    : '';
  if (!flags.length && !note) return '';
  return html`<div class="provenance-row">${flagChips(flags)}${note && html`<span class="fine">${note}</span>`}</div>`;
}

/** Credit for Global Voices stories where a summary is shown, linking the CC BY 3.0 licence. */
function authorCredit(item) {
  if (item?.source !== 'globalvoices') return '';
  const author = typeof item.author === 'string' ? item.author.trim() : '';
  return html`${author ? `By ${author}, ` : ''}Global Voices under <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer">CC BY 3.0</a>.`;
}

/** One link per original article, with concise provenance comparison for lists. */
function originals(e) {
  const list = coverageOf(e);
  const comparison = compareCoverage(e);
  const span = comparison.total > 1 && comparison.publisherCount + comparison.officialCount > 0;
  const credit = authorCredit(e);
  return html`<p class="fine originals">${span && html`<span>${list.length} articles, ${publishersText(e)}. ${comparison.copies.length > 0 ? 'Identical headlines appear at more than one publisher.' : comparison.wordingDiffers ? 'Wording differs across headlines.' : 'Similar headlines.'}${comparison.tollsDiffer ? ' Death counts differ across reports.' : ''} Grouped text does not confirm the event.</span> `}Read at ${list.map((c, i) => {
    const link = safeLink(c.link, c.source);
    const name = sourceName(c.source);
    const label = byline(c.source);
    const by = c.id !== e.id && c.source === 'globalvoices' && typeof c.author === 'string' && c.author.trim() ? ` by ${c.author.trim()}` : '';
    return html`${i > 0 && ' · '}${link ? html`<a href="${link}" target="_blank" rel="noopener noreferrer" title="${c.title} (${label}${by})" aria-label="${label} ${c.title}">${name}</a>` : name}${by}`;
  })}${credit && html` ${credit}`}</p>`;
}
/** Publication and observation are different times, so each is named. */
const archiveNote = (e) => e.archived && html`<p class="fine archived"><span class="tag">Archived</span> ${statedTime(e)} ${e.archivedAt ? `First seen by Meridian ${stamp(e.archivedAt)}.` : 'Time first seen not recorded.'} ${state.live.sources.some((s) => s.id === e.source && s.fetchedAt !== null) ? 'Not in the publisher’s current feed.' : 'The publisher’s feed is not available now.'}</p>`;
const placeNote = (e) => {
  if (!e.place) return 'No location estimate';
  return e.place.basis === 'reported' ? `${e.place.name} (location from ${sourceName(e.source)})` : `Near ${[e.place.name, ...(e.place.also ?? [])].join(' or ')} (estimated${e.place.also ? ', the headline does not settle which' : ''})`;
};

function saveButton(e) {
  const saved = Boolean(savedCopy(e.id));
  return html`<button class="save" data-action="save" data-id="${e.id}" aria-pressed="${String(saved)}" aria-label="${saved ? 'Remove from saved' : 'Save story'}" title="${saved ? 'Remove from saved' : 'Save story'}">${saved ? icons.bookmarked : icons.bookmark}</button>`;
}

/* ---------- Header ---------- */

/** The source of what is on screen. Learn and Saved belong to neither source. */
function shownSource() {
  const { name, id } = route();
  if (name === 'story') return id.startsWith('live-') ? 'live' : 'demo';
  return name === 'map' || name === 'briefings' || name === 'intelligence' ? state.mode : null;
}

/** The longest hint that fits the search box at this width. The header rules in styles.css leave room for it. */
function searchPlaceholder() {
  if (innerWidth <= 1150) return 'Search';
  return innerWidth <= 1400 || route().name === 'story' ? 'Search Meridian' : 'Search the world, topics, or places';
}

function renderHeader() {
  const { name } = route();
  const link = (href, label, current) => html`<a href="${href}" ${current ? raw('aria-current="page"') : ''}>${label}</a>`;
  const guide = name === 'story';
  const source = shownSource();
  $('#header').innerHTML = html`
    <a class="brand" href="#/" aria-label="Meridian, world map">${icons.globe}<span>Meridian</span></a>
    <div class="modes" role="group" aria-label="News source">
      <button data-action="mode" data-mode="demo" aria-pressed="${String(source === 'demo')}">Demo</button>
      <button data-action="mode" data-mode="live" aria-pressed="${String(source === 'live')}">Live</button>
    </div>
    <nav aria-label="Main">
      ${guide ? html`
        <details class="menu"><summary>Explore ${icons.down}</summary>
          <div>${link('#/', 'World map')}${link('#/intelligence', 'Intelligence')}${link('#/briefings', 'Briefings')}${link('countries.html', 'Country Intelligence')}${link('#/saved', 'Saved stories')}</div>
        </details>
        ${link('#/learn', 'Field guides')}${link('#/glossary', 'Glossary')}`
      : html`${link('#/', 'World map', name === 'map')}${link('#/intelligence', 'Intelligence', name === 'intelligence')}${link('#/briefings', 'Briefings', name === 'briefings')}${link('#/learn', 'Learn', name === 'learn' || name === 'glossary')}${link('countries.html', 'Countries')}`}
    </nav>
    <div class="search" role="search">
      ${icons.search}
      <input id="search" type="search" autocomplete="off" value="${state.query}" aria-label="Search stories, places and terms"
        placeholder="${searchPlaceholder()}" />
      <div class="results" id="results" hidden></div>
    </div>
    ${watch.headerButton()}
    <a class="saved-link" href="#/saved" aria-label="Saved stories" title="Saved stories" ${name === 'saved' ? raw('aria-current="page"') : ''}>${icons.bookmark}</a>`;
}

function renderResults() {
  const box = $('#results');
  const query = state.query.trim().toLowerCase();
  box.hidden = !query;
  if (!query) return;
  const stories = toStories(preferCurrent(filterEvents(allEvents(), { now: Date.now(), hours: 1e6, query })), allEvents()).slice(0, 6);
  const terms = Object.entries(glossary).filter(([, t]) => `${t.term} ${t.definition}`.toLowerCase().includes(query)).slice(0, 4);
  const countries = matchCountries(directory, query).slice(0, 4);
  box.innerHTML = html`
    ${stories.length > 0 && html`<h2>Stories</h2>${stories.map((e) => html`<a href="#/story/${e.id}">${severityDot(e)}<span>${e.title}<small>${isLive(e) && `${publisher(e)} · `}${e.archived && 'Archived · '}${e.place?.name ?? 'No location estimate'}</small></span></a>`)}`}
    ${terms.length > 0 && html`<h2>Glossary</h2>${terms.map(([id, t]) => html`<a href="#/glossary/${id}"><span>${t.term}<small>${t.definition}</small></span></a>`)}`}
    ${countries.length > 0 && html`<h2>Countries</h2>${countries.map((c) => html`<a href="countries.html#/${c.slug}"><span>${c.name}<small>History, ties, money and security</small></span></a>`)}`}
    ${!stories.length && !terms.length && !countries.length && html`<p>No stories, terms or countries match “${state.query.trim()}”.</p>`}
    <a href="countries.html#/find/${encodeURIComponent(query)}"><span>Search country histories for “${state.query.trim()}”</span></a>`;
}

/* ---------- World view ---------- */

function visibleEvents() {
  const now = Date.now();
  const time = { now, hours: state.hours, asOf: state.position >= 1 ? now : now - state.hours * HOUR * (1 - state.position) };
  const within = (filters) => filterEvents(allEvents(), { ...time, ...filters }).filter((e) => inWindow(e, time));
  const pool = within({});
  const stories = toStories(preferCurrent(within({ topic: state.topic, severity: state.severity, query: state.query })), pool);
  if (state.position < 1) return withLeadFirst(stories); // Replaying the past: publication order, whatever the origin.
  const { current, archived } = splitStories(stories);
  return [...withLeadFirst(current), ...withLeadFirst(archived).sort((a, b) => (eventTime(b) ?? 0) - (eventTime(a) ?? 0))];
}

const options = (list, current) => list.map(([value, label]) => html`<option value="${value}" ${String(value) === String(current) ? raw('selected') : ''}>${label}</option>`);

function topicOptions() {
  const topics = [...new Set([...allEvents().map((e) => e.topic), state.topic].filter(Boolean))].sort();
  return [['', 'All topics'], ...topics.map((t) => [t, t])];
}

/** Brings the controls up to date in place, so an open menu, a drag or playback carries on. */
function updateWorldControls() {
  const select = $('[data-filter="topic"]');
  const topics = topicOptions();
  if (select !== document.activeElement && [...select.options].map((o) => o.value).join() !== topics.map(([value]) => value).join()) {
    select.innerHTML = html`${options(topics, state.topic)}`;
  }
  const ticks = timelineTicks(Date.now(), state.hours);
  document.querySelectorAll('.track li span').forEach((el, i) => { el.textContent = ticks[i]; });
  updateTimeline();
}

function renderWorldControls() {
  const windowName = WINDOWS.find(([h]) => h === state.hours)[1];
  const ticks = timelineTicks(Date.now(), state.hours);
  $('#controls').innerHTML = html`
    <div class="filters">
      <select data-filter="hours" aria-label="Time window">${options(WINDOWS, state.hours)}</select>
      <select data-filter="topic" aria-label="Topic">${options(topicOptions(), state.topic)}</select>
      <select data-filter="severity" aria-label="Severity">${options([['', 'Severity'], ...Object.entries(SEVERITY)], state.severity)}</select>
    </div>
    <div class="zoom"><button data-action="zoom-in" aria-label="Zoom in">+</button><button data-action="zoom-out" aria-label="Zoom out">−</button></div>
    <p class="notice" id="tile-notice" hidden>Detailed map tiles are unavailable. Showing the bundled map.</p>
    <div class="timeline">
      <button class="play" data-action="play"></button>
      <strong>Last ${windowName}</strong>
      <div class="track">
        <input id="position" type="range" min="0" max="1" step="0.005" value="${state.position}" aria-label="Show the map as of" />
        <ol aria-hidden="true">${ticks.map((t) => html`<li><i></i><span>${t}</span></li>`)}</ol>
      </div>
    </div>`;
  updateTimeline();
}

function updateTimeline() {
  const input = $('#position');
  if (!input) return;
  const at = Date.now() - state.hours * HOUR * (1 - state.position);
  input.value = state.position;
  input.style.setProperty('--at', state.position);
  input.setAttribute('aria-valuetext', state.position >= 1 ? 'Now' : timelineLabel(at, state.hours));
  document.querySelectorAll('.track li').forEach((li, i) => li.classList.toggle('past', i / 8 <= state.position + 0.001));
  const play = $('.play');
  play.innerHTML = state.playing ? icons.pause : icons.play;
  play.setAttribute('aria-label', state.playing ? 'Pause timeline' : 'Play timeline');
}

function sourceStatus(source) {
  const status = state.live.sources.find((s) => s.id === source.id);
  let note = '';
  if (status?.stale) note = `not refreshed, from ${timelineLabel(status.fetchedAt, 48)}`;
  else if (status?.error) note = 'unavailable';
  else if (status) note = `${clock(status.fetchedAt)}${source.empty && !state.live.items.some((i) => i.source === source.id) ? `, ${source.empty}` : ''}`;
  return html`<li class="${status?.error ? 'failed' : ''}"><a href="${source.home}" target="_blank" rel="noopener noreferrer">${source.name}</a> ${note}</li>`;
}

function sourceTimingList() {
  const rows = sources
    .map((source) => ({ source, timing: latencyDetail(state.live.status, source.id) }))
    .filter((entry) => entry.timing);
  if (!rows.length) return '';
  return html`<ul class="fine latency-list" aria-label="Publication to detection timing">${rows.map(({ source, timing }) => html`<li><strong>${source.name}</strong> ${timing.samples > 0 ? `${timing.medianText} median (${timing.samples} recent)` : 'not measured yet'}</li>`)}</ul>`;
}

function liveStatus() {
  const { live } = state;
  const loaded = live.sources.filter((s) => s.fetchedAt !== null);
  const failed = live.sources.some((s) => s.error);
  const timing = sourceTimingList();
  const archive = loaded.length + live.archive.items.length > 0 && html`<p class="fine archive-status">${archiveSummary(live.archive, { now: Date.now(), hours: state.hours, count: live.all.length - live.items.length })} The timeline plays headlines back by publication time.</p>`;
  const open = Boolean($('.archive-note[open]')); // Redrawn on every refresh, so an open note stays open.
  return html`<div class="source ${live.error || failed ? 'problem' : ''}">
    <p class="source-now">${liveMessage(live, updates.connection)} <button data-action="refresh" ${live.refreshing ? raw('aria-disabled="true"') : ''}>${live.refreshing ? 'Refreshing…' : 'Refresh'}</button></p>
    <ul class="fine" aria-label="Sources and when each was last received">${sources.map(sourceStatus)}</ul>
    <p class="fine">Places, severity and grouping are keyword estimates by Meridian, not the publishers’. For earthquakes, USGS gives the position and Meridian rates no severity. Nothing here has been checked by Meridian.</p>
    ${(archive || timing) && (live.archive.error || !live.archive.supported ? html`${archive}${timing}` : html`<details class="archive-note" ${raw(open ? 'open' : '')}><summary>${timing ? 'Timing and archive' : 'Timeline and archive'}</summary>${timing}${archive}</details>`)}
  </div>`;
}

function storyRow(e) {
  return html`<article class="row">
    <h3>${severityDot(e)}<a href="#/story/${e.id}">${e.title}</a> <span class="meta">· ${isLive(e) && `${publisher(e)} · `}${time(e)}</span></h3>
    <p>${e.summary}</p>
    ${isLive(e) && html`${provenanceLine(e)}<p class="fine">${severityText(e)} · ${placeNote(e)}</p>${archiveNote(e)}${originals(e)}`}
  </article>`;
}

function renderUpdates(events) {
  const live = state.mode === 'live';
  const [lead, ...rest] = events;
  const term = lead && glossary[lead.term];
  const total = allEvents().length;
  const replay = state.position < 1;
  // Archived stories get their own heading, so they are not read as new.
  const { current, archived } = splitStories(rest);
  const older = live && !replay;
  paint($('#updates'), {
    head: html`<div class="updates-head"><h1>${!live ? 'Latest updates' : replay ? 'Earlier headlines' : lead?.archived ? 'Archived headlines' : 'Live updates'}</h1>${!live && html`<span class="tag">Illustrative stories</span>`}</div>`,
    status: live && liveStatus(),
    stories: html`${lead ? html`
      <article class="lead-story">
        <p class="severity">${severityDot(lead)}<strong>${lead.severity ? `${SEVERITY[lead.severity]}${live ? ' (estimated)' : ''}` : 'Severity not rated'}</strong> <span class="meta">· ${live && `${publisher(lead)} · `}${time(lead)}</span></p>
        ${lead.image && html`<a class="crop" href="#/story/${lead.id}" tabindex="-1" aria-hidden="true"><img class="${lead.photo ? '' : 'relief'}" src="${lead.photo ?? lead.image}" alt="" /></a>`}
        <h2 class="${lead.title.length > 60 ? 'long' : ''}"><a href="#/story/${lead.id}">${lead.title}</a></h2>
        <p>${lead.summary}</p>
        ${live && html`${provenanceLine(lead)}<p class="fine">${placeNote(lead)}</p>${archiveNote(lead)}${originals(lead)}`}
        ${term && html`<a class="term-card" href="#/story/${lead.id}">${icons.book}<span><strong>What’s ${/^(sanctions|war|international|food|collective|humanitarian|inflation|loss|El)/i.test(term.term) ? '' : /^[aeiou]/i.test(term.term) ? 'an ' : 'a '}${term.term === 'El Niño' ? term.term : term.term[0].toLowerCase() + term.term.slice(1)}?</strong>${term.definition}</span></a>`}
      </article>
      ${(older ? current : rest).map(storyRow)}
      ${older && archived.length > 0 && html`${!lead.archived && html`<h2 class="label-heading archive-heading">From the archive</h2>`}${archived.map(storyRow)}`}`
    : total > 0 ? html`<div class="empty"><p>No stories match this view.</p><button data-action="reset">Clear filters</button></div>`
    : !live && html`<p>No stories yet.</p>`}`,
  });
}

function updateWorld() {
  const events = visibleEvents();
  renderUpdates(events);
  map.setEvents(events.map((e) => (e.archived ? { ...e, title: `${e.title} (archived)` } : e)), state.mode === 'demo' ? events[0] : null);
  return events;
}

/* ---------- Field guide ---------- */

/** Coverage comparison for every article in this group, with role, timing offset and wording differences. */
function relatedCoverage(e) {
  const comparison = compareCoverage(e);
  return html`<h2 class="label-heading">Coverage comparison</h2>
    <p class="fine">${comparison.summary}</p>
    <ul class="coverage">${comparison.items.map((c) => {
      const link = safeLink(c.link, c.source);
      const current = c.id === e.id;
      return html`<li class="coverage-item ${current ? 'is-current' : ''}">
        <div class="coverage-title">${link ? html`<a href="${link}" target="_blank" rel="noopener noreferrer">${c.title}</a>` : c.title}</div>
        <div class="coverage-meta fine">${byline(c.source)} · ${time(c)} · ${c.offsetText}${current ? html` <span class="flag flag-current">Viewing</span>` : ''}${authorCredit(c) && html` · ${authorCredit(c)}`}</div>
        ${flagChips(c.flags)}
        ${c.uniqueTerms.length > 0 && html`<p class="fine coverage-terms">Unique words ${c.uniqueTerms.join(', ')}</p>`}
      </li>`;
    })}</ul>`;
}

function guideWordingNote(e) {
  const flags = describeWording(e.title, e.summary, e.source);
  if (!flags.length) return '';
  const cues = flags.map((f) => (f.from === 'source' ? `source role “${f.cue}”` : `“${f.cue}” in ${f.from}`));
  return html`<div class="provenance-detail">${flagChips(flags)}<p class="fine">Based on ${inWords.format(cues)}. Meridian marks wording cues and source roles, not whether a claim is true.</p></div>`;
}

function sourceTimingNote(e) {
  const timing = latencyDetail(state.live.status, e.source);
  if (!timing) return '';
  return html`<details class="source-timing"><summary>Source detection timing</summary><p class="fine">${timing.summary}</p></details>`;
}

function severityView(e) {
  if (!e.severity) {
    return html`<details class="severity-why"><summary>${severityDot(e)}<strong>Severity not rated</strong></summary>
      <p class="fine">Magnitude alone does not show how much harm an earthquake did. Depth, distance to people and the strength of buildings matter too. The USGS listed it as significant, by a score of its own.</p></details>`;
  }
  const now = explainSeverity(`${e.title} ${e.summary}`);
  // Bookmarks and older servers may hold a level set by earlier rules. Its new reasons would not fit it.
  const reasons = now.level === e.severity ? now.reasons : [e.severityMatch ? `Set earlier from the word “${e.severityMatch}”.` : 'Set earlier, with no reason on record.'];
  return html`<details class="severity-why"><summary>${severityDot(e)}<strong>${SEVERITY[e.severity]} severity</strong> (estimated)</summary>
    <ul>${reasons.map((r) => html`<li>${r}</li>`)}</ul><p class="fine">Meridian looks only for words in the headline and summary. It does not judge how important or how true the report is.</p></details>`;
}

let contextTurn = 0;
let jumps = null;
/** Adds country background below an open live guide. The rest of the guide works without it. */
async function loadContext(e, archiveOnly = false) {
  const box = $('#context');
  const turn = contextTurn += 1;
  if (!box) return;
  try {
    const context = await import('./context/index.js');
    if (turn !== contextTurn || !box.isConnected) return;
    await (archiveOnly ? context.showArchive(box, e) : context.showContext(box, e));
  } catch {
    if (box.isConnected) box.innerHTML = html`<p class="fine">Country background did not load. <button class="link" data-action="context-reload">Try again</button></p>`;
  }
}

function renderGuide(e) {
  const live = isLive(e);
  const link = live && safeLink(e.link, e.source);
  const term = glossary[e.term];
  const at = demoEvents.indexOf(e);
  const neighbour = (step) => demoEvents[(at + step + demoEvents.length) % demoEvents.length].id;
  const pad = (n) => String(n).padStart(2, '0');
  const located = e.place?.basis === 'reported' ? `Location given by ${sourceName(e.source)}: ${e.place.name}, at latitude ${e.place.lat}, longitude ${e.place.lng}.`
    : e.place ? `Location estimated from ${e.place.basis === 'nationality' ? 'a nationality in the text' : `the ${e.place.basis}`}: ${[e.place.name, ...(e.place.also ?? [])].join(' or ')}.${e.place.also ? ' The headline does not settle which, so the map shows the first.' : ''}` : 'No location could be estimated.';
  $('#guide').innerHTML = html`
    <div class="guide-scroll" tabindex="0" role="group" aria-label="Guide text">
      <div class="guide-top"><a class="back" href="#/">${icons.left} World view</a>${saveButton(e)}</div>
      ${live && html`<nav class="jumps" aria-label="Sections of this guide"><div class="jump-list"></div><button class="jump-back" data-action="jump-back" title="Return to where you were reading (Esc)" hidden>Return</button></nav>`}
      <p class="kicker">${live ? publisher(e) : 'Field guide'} <span>${live ? time(e) : `${pad(e.number)} / ${pad(demoEvents.length)}`}</span>${!live && html`<em class="tag">Illustrative story</em>`}</p>
      <h1 tabindex="-1" data-section="story" class="${e.title.length > 70 ? 'long longer' : e.title.length > 46 ? 'long' : ''}">${e.title}</h1>
      <p class="body">${e.body ?? e.summary}</p>
      ${live && html`${guideWordingNote(e)}${archiveNote(e)}${severityView(e)}<p class="fine">${located}</p>${(sourceNote(e.source, e) || authorCredit(e)) && html`<p class="fine">${e.occurredAt && `${statedTime(e)} `}${sourceNote(e.source, e)}${authorCredit(e) && html`${sourceNote(e.source, e) ? ' ' : ''}${authorCredit(e)}`}</p>`}${sourceTimingNote(e)}`}
      ${live && coverageOf(e).length > 1 && relatedCoverage(e)}
      <hr />
      ${live && whyView(e, term)}
      ${term ? html`
        <h2 class="label-heading">Key term</h2>
        <p class="term"><a href="#/glossary/${e.term}">${term.term}</a></p>
        <p>${term.definition}</p>
        ${live ? html`<p class="fine">${term.why} Term explained by Meridian, not ${sourceName(e.source)}.</p>` : html`<h2 class="label-heading">Why it matters</h2>
        <p>${e.why ?? term.why}</p>`}`
      : html`<h2 class="label-heading">Key term</h2><p>No glossary term matches this headline. <a href="#/glossary">Browse the glossary</a>.</p>`}
      ${live && tiesLink(e, { id: 'guide-ties', pairOnly: true })}
      ${live && html`<section class="context" id="context" aria-label="Country background"><p class="fine" data-pending>Loading country background…</p></section>`}
    </div>
    <div class="guide-actions">
      ${live ? link && html`<a class="primary" href="${link}" target="_blank" rel="noopener noreferrer">Read at ${sourceName(e.source)} ${icons.right}</a>`
      : html`<button class="primary" data-action="tour">${e.route ? 'Follow the route' : 'Tour the map'} ${icons.right}</button>
        <a class="step" href="#/story/${neighbour(-1)}" aria-label="Previous field guide">${icons.left}</a>
        <a class="step" href="#/story/${neighbour(1)}" aria-label="Next field guide">${icons.right}</a>`}
    </div>`;
  $('#controls').innerHTML = html`
    <button class="compass" data-action="recentre" aria-label="Return to the starting view" title="Return to the starting view">${icons.compass}</button>
    <div class="zoom round"><button data-action="zoom-in" aria-label="Zoom in">+</button><button data-action="zoom-out" aria-label="Zoom out">−</button></div>
    ${!live && html`<button class="layer" data-action="satellite" aria-pressed="false">Satellite</button>`}
    <p class="notice" id="tile-notice" hidden>Satellite tiles are unavailable. Showing the bundled map.</p>
    <a class="inset" href="#/" aria-label="Return to the world view">${raw(insetMarkup)}</a>
    <div class="scale" aria-hidden="true">${[0, 0.25, 0.5, 1].map((p) => html`<span data-part="${p}" style="left:${p * 100}%"></span>`)}</div>
    <div class="tour" id="tour" hidden></div>`;
  map.refreshFurniture();
  if (!live) return;
  jumps = followSections($('.guide-scroll'), { resume: history.state?.guideTop, onMove: (guideTop) => history.replaceState({ ...history.state, guideTop }, '') });
  loadContext(e);
}

function showTour(step) {
  const e = findEvent(route().id);
  const box = $('#tour');
  if (!box || !e?.stops) return;
  state.tour = step;
  box.hidden = step < 0;
  document.body.classList.toggle('touring', step >= 0);
  if (step < 0) return map.endTour();
  const stop = e.stops[step];
  scrollTo(0, 0);
  box.innerHTML = html`
    <button class="close" data-action="tour-end" aria-label="End tour">${icons.close}</button>
    <p class="kicker">Stop ${step + 1} of ${e.stops.length}</p>
    <h2 tabindex="-1">${stop.title}</h2><p>${stop.text}</p>
    <div>
      <button data-action="tour-back" ${step === 0 ? raw('disabled') : ''}>Back</button>
      ${step < e.stops.length - 1 ? html`<button class="primary" data-action="tour-next">Next stop</button>` : html`<button class="primary" data-action="tour-end">Finish</button>`}
    </div>`;
  map.showStop(e, stop);
  box.querySelector('h2').focus({ preventScroll: true });
}

/* ---------- Pages ---------- */

function renderBriefings(saved) {
  const events = saved ? state.saved : withLeadFirst(toStories(state.mode === 'live' ? state.live.items : demoEvents));
  const live = state.mode === 'live';
  paint($('#page'), {
    head: html`${saved ? html`<h1 tabindex="-1">Saved stories</h1>` : html`<div class="daily-head"><h1 tabindex="-1">All headlines</h1>${briefingTabs('all')}</div>`}
    <p class="intro">${saved ? 'Stories you saved on this device.' : live ? `Current headlines from ${inWords.format(sources.map((s) => s.name))}.` : 'Illustrative stories, each paired with a field guide.'}</p>`,
    status: !saved && live && liveStatus(),
    stories: html`${events.length ? html`<div class="briefings">${events.map((e) => html`<article>
      <p class="severity">${severityDot(e)}<strong>${e.topic}</strong> <span class="meta">· ${publisher(e)} · ${time(e)}</span>${saveButton(e)}</p>
      <h2><a href="#/story/${e.id}">${e.title}</a></h2><p>${e.summary}</p>
      ${isLive(e) && html`${provenanceLine(e)}<p class="fine">${severityText(e)} · ${placeNote(e)}</p>${originals(e)}`}
      ${glossary[e.term] && html`<p class="fine">Key term: <a href="#/glossary/${e.term}">${glossary[e.term].term}</a></p>`}
    </article>`)}</div>`
    : saved ? html`<p>Nothing saved yet. Open a story and choose the bookmark to keep it here.</p>` : ''}`,
  });
}

/** The shortlist of the last 24 hours. It only reads the headlines that are already here. */
function renderDaily() {
  const { live } = state;
  const isLiveMode = state.mode === 'live';
  const now = Date.now();
  const loading = isLiveMode && !live.checkedAt;
  paint($('#page'), dailyParts({
    data: loading ? null : isLiveMode ? buildDaily(live.all, { now, sources: live.sources }) : buildDaily(demoEvents, { now, demo: true }),
    mode: state.mode,
    now,
    sources: live.sources,
    error: live.error,
    message: isLiveMode ? liveMessage(live, updates.connection) : '',
    loading,
    refreshing: live.refreshing,
    disclosed: intelligenceDisclosed,
    save: saveButton,
    credit: (story) => authorCredit(story) && html`<span>${authorCredit(story)}</span>`,
    archive: archiveNote,
    archiveState: live.archive,
  }));
}

/** Two completed days and one subject, rebuilt from the headlines that are already here. The address holds the dates and the subject. */
function renderHistory() {
  const { live } = state;
  const isLiveMode = state.mode === 'live';
  const now = Date.now();
  const loading = isLiveMode && !live.checkedAt;
  const { day, compare } = readDates(route().rest);
  const heldIds = new Set(live.all.map((e) => e.id));
  historyShown = isLiveMode && !loading
    ? buildHistory(live.all, { now, sources: live.sources, archive: live.archive, error: live.error, day, compare, subject: route().rest[2] }) : null;
  paint($('#page'), historyParts({
    data: historyShown,
    mode: state.mode,
    now,
    sources: live.sources,
    error: live.error,
    message: isLiveMode ? liveMessage(live, updates.connection) : '',
    loading,
    refreshing: live.refreshing,
    requested: route().rest,
    disclosed: intelligenceDisclosed,
    save: saveButton,
    credit: (story) => authorCredit(story) && html`<span>${authorCredit(story)}</span>`,
    saved: live.editions,
    guideFor: (ids) => ids.find((one) => heldIds.has(one)) ?? null,
  }));
}

const isArchive = () => route().name === 'briefings' && route().id === 'archive';
/** The address of the daily or personal briefing or the archive edition on screen, or null elsewhere. */
const editionAddress = () => (route().name === 'briefings' && route().id !== 'all' ? location.hash : null);
const isPersonal = () => route().name === 'briefings' && route().id === 'personal';
const renderBriefingsPage = () => (isArchive() ? renderHistory() : isPersonal() ? renderPersonal() : route().id === 'all' ? renderBriefings(false) : renderDaily());

/** The stories of the last 24 hours that match the watchlist, set against the last visit to this page. */
function renderPersonal() {
  const { live } = state;
  const isLiveMode = state.mode === 'live';
  const now = Date.now();
  const loading = isLiveMode && !live.checkedAt;
  const prefs = watch.preferences();
  if (isLiveMode && interestsOf(prefs) && !live.error && live.sources.some(isCurrent)) personalVisits.enter(now, () => heldPages(live.all, now));
  const visit = personalVisits.current();
  paint($('#page'), personalParts({
    data: buildPersonal(isLiveMode ? live.all : [], { prefs, sources: live.sources, visit, now }),
    visit,
    mode: state.mode,
    now,
    sources: live.sources,
    error: live.error,
    message: isLiveMode ? liveMessage(live, updates.connection) : '',
    loading,
    refreshing: live.refreshing,
    disclosed: intelligenceDisclosed,
    save: saveButton,
    credit: (story) => authorCredit(story) && html`<span>${authorCredit(story)}</span>`,
    archive: archiveNote,
    archiveState: live.archive,
  }));
}

/** What changed is null in Demo and before the first answer. */
function intelligenceChanges(data, now) {
  const { live } = state;
  if (state.mode !== 'live' || !live.checkedAt) return null;
  return buildChanges(live.all, {
    now, hours: state.intelligenceHours, sources: live.sources, archive: live.archive, previousVisit: visits.current().previous, error: live.error, current: data,
  });
}

function renderIntelligence() {
  const { live } = state;
  const now = Date.now();
  const data = state.mode === 'live' && live.checkedAt
    ? buildIntelligence(live.all, { now, hours: state.intelligenceHours, sources: live.sources })
    : { total: 0, publishers: 0, official: 0, lanes: { conflict: [], risk: [], diplomacy: [] }, places: [], bins: Array(12).fill(0) };
  if (state.mode === 'live' && live.checkedAt && !live.error && live.sources.some(isCurrent)) visits.enter(now);
  intelligenceShown = intelligenceChanges(data, now);
  const stale = live.sources.some((source) => source.stale);
  const freshness = {
    checkedAt: lastSuccessfulCheck(live.sources), // live.checkedAt also moves when a load fails.
    error: live.error,
    stale,
    sources: live.sources,
    loading: state.mode === 'live' && !live.checkedAt && !live.error,
  };
  $('#page').innerHTML = renderIntelligenceDashboard({
    data,
    mode: state.mode,
    hours: state.intelligenceHours,
    now,
    refreshing: live.refreshing,
    expanded: intelligenceExpanded,
    freshness,
    methodologyOpen: intelligenceMethodologyOpen,
    sourcesOpen: intelligenceSourcesOpen,
    changes: intelligenceShown,
    visit: visits.current(),
    briefing: intelligenceBriefing,
    evidence: new Map(Object.values(data.lanes).flat().map(({ story }) => [story.id, assessEvidence(story)])),
    disclosed: intelligenceDisclosed,
    links: new Map(live.all.map((e) => [e.id, e.link])),
  });
}

/** A refresh. It also keeps the place of a reader in "What changed", whose stories appear again in the lanes. */
function refreshIntelligence() {
  const page = $('#page');
  const edge = page.getBoundingClientRect().top;
  const reading = page.scrollTop > 0 && [...page.querySelectorAll('[data-change]')].find((el) => el.getBoundingClientRect().bottom > edge);
  const top = reading && reading.getBoundingClientRect().top;
  keepPlace(page, renderIntelligence);
  const again = reading && page.querySelector(`[data-change="${CSS.escape(reading.dataset.change)}"]`);
  if (again) page.scrollTop += again.getBoundingClientRect().top - top;
}

/** The reader's own filter. The page stays where it is, although the list above the lanes gets longer or shorter. */
function filterDevelopments(change) {
  const page = $('#page');
  const top = page.scrollTop;
  Object.assign(intelligenceBriefing, change);
  keepPlace(page, renderIntelligence);
  page.scrollTop = top;
  const { shown: listed } = selectDevelopments(intelligenceShown, visits.current(), intelligenceBriefing);
  announce(`${listed.length} ${listed.length === 1 ? 'development' : 'developments'} found`);
}

function renderLearn(openTerm) {
  $('#page').innerHTML = html`
    <h1 tabindex="-1">Learn</h1>
    <p class="intro">Each field guide explains one idea through a place on the map.</p>
    <h2 class="section">Field guides</h2>
    <p class="intro"><span class="tag">Illustrative stories</span> These events are invented to explain an idea. They are not live news.</p>
    <div class="cards">${demoEvents.map((e) => html`<a class="card" href="#/story/${e.id}">
      <span class="crop"><img class="${e.photo ? '' : 'relief'}" src="${e.photo ?? e.image}" alt="" loading="lazy" /></span><strong>${glossary[e.term].term}</strong><span>${e.title}</span></a>`)}</div>
    <h2 class="section" id="glossary-heading" tabindex="-1">Glossary</h2>
    <dl class="glossary">${Object.entries(glossary).sort(([, a], [, b]) => a.term.localeCompare(b.term)).map(([id, t]) => {
      const guide = demoEvents.find((e) => e.term === id);
      return html`<div id="term-${id}" tabindex="-1" class="${id === openTerm ? 'current' : ''}"><dt>${t.term}</dt><dd>${t.definition}</dd><dd class="why">${t.why}</dd>
        ${guide && html`<dd><a href="#/story/${guide.id}">See it on the map: ${guide.place.name}</a></dd>`}</div>`;
    })}</dl>`;
}

/* ---------- Routing ---------- */

let shown = null;
let listTop = 0; // Where the reader left the story list, for the way back from a guide.
let editionTop = 0; // The same for the Daily briefing and the archive.
let editionShown = null; // Their address while one is on screen.
let editionLeft = null; // The one from which the reader opened a guide.
let historyShown = null; // The archive, as last drawn.
let pressed = null; // The link just used on the page, until the address follows it.
let origin = null; // The archive link that last led to another part of the page, for the way back.
let editionLink = null; // The link that opened the guide.
let lastStory = '';
const intelligenceExpanded = {};
let intelligenceMethodologyOpen = false;
let intelligenceSourcesOpen = false;
let intelligenceShown = null; // What changed, as last drawn.
const intelligenceBriefing = { scope: 'all', lane: '', topic: '', expanded: false };
const intelligenceDisclosed = new Set(); // Open evidence and timelines.
const visits = createVisits();
const personalVisits = createVisits(undefined, PERSONAL_VISIT_KEY); // Reading Intelligence is no visit to Your briefing.

const pageLink = (id) => $(`#page a[data-id="${CSS.escape(id)}"]`);
/** Shows and focuses a part of the archive page, such as the comparison. */
function openPart(id) {
  const heading = $(`#${id}`);
  heading?.scrollIntoView({ block: 'start' });
  heading?.focus({ preventScroll: true });
}
/** Remembers the link by click, because Safari does not focus links that are clicked. */
function followLink(event) {
  const el = event.target.closest('#page a[href^="#"]');
  pressed = null;
  if (!el || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const { id, target } = el.dataset;
  if (el.hash !== location.hash) pressed = { to: el.hash, id, target };
  else if (target) openPart(target); // The address stays the same, so nothing else would happen.
}

function render() {
  const { name, id } = route();
  let event = name === 'story' ? findEvent(id) : null;
  const waiting = name === 'story' && !event && id.startsWith('live-') && !state.live.checkedAt;
  if (name === 'story' && !event && !waiting) { location.replace('#/'); announce(state.live.error ? 'That story could not be loaded.' : 'That story is no longer in the feed.'); return; }
  const view = name === 'story' ? 'guide' : name === 'map' ? 'world' : 'pages';
  const first = shown === null;
  stopPlaying();
  jumps?.close();
  jumps = null;
  const link = pressed?.to === location.hash ? pressed : null;
  pressed = null;
  if (shown === 'world' && view !== 'world') listTop = $('#updates').scrollTop;
  if (editionShown || view === 'world') {
    editionTop = view === 'guide' ? $('#page').scrollTop : 0;
    editionLeft = view === 'guide' ? editionShown : null;
    editionLink = view === 'guide' ? link?.id : null;
  }
  const back = shown === 'guide' && editionLeft !== null && editionAddress() === editionLeft; // From a guide, an edition opens where the reader left it.
  const switching = isArchive() && Boolean(editionShown?.startsWith('#/briefings/archive')); // Other dates on the same page.
  const next = switching ? nextFocus({ address: location.hash, pressed: link, origin, active: document.activeElement?.closest('.history-picker a')?.dataset.id }) : {};
  const keptTop = switching ? next.top ?? $('#page').scrollTop : 0;
  if (switching) origin = next.target ? { from: editionShown, id: link.id, top: $('#page').scrollTop } : null;
  editionShown = editionAddress();
  state.tour = -1;
  document.body.className = view;
  renderHeader();
  if (waiting) { $('#guide').innerHTML = html`<div class="guide-scroll"><p>Loading this story…</p></div>`; return; }
  document.title = event ? `${event.title} | Meridian` : 'Meridian';
  if (!first) scrollTo(0, 0); // Phones scroll the page; the map is at its top.
  let focus = null;
  if (view === 'world') {
    renderWorldControls();
    if (shown !== 'world') map.showWorld();
    updateWorld();
    if (shown !== 'world') $('#updates').scrollTop = listTop;
    focus = $('#content');
  } else if (view === 'guide') {
    renderGuide(event);
    lastStory = id;
    const region = event.region ?? (event.place ? { focus: [event.place.lat, event.place.lng], zoom: 5.4 } : { focus: [20, 15], zoom: 2.4 });
    map.showGuide({ ...event, region });
    focus = $('#guide h1');
  } else {
    if (name === 'briefings') renderBriefingsPage();
    else if (name === 'saved') renderBriefings(true);
    else if (name === 'intelligence') renderIntelligence();
    else renderLearn(id);
    const target = name === 'glossary' && ($(`#term-${CSS.escape(id || '-')}`) ?? $('#glossary-heading'));
    $('#page').scrollTop = back ? editionTop : keptTop;
    target?.scrollIntoView?.({ block: 'center' });
    if (next.target) { openPart(next.target); focus = $(`#${next.target}`); }
    focus ??= target || (next.id && pageLink(next.id)) || (back && editionLink && pageLink(editionLink)) || (back && $(`#page :is(h2, h3) a[href="#/story/${CSS.escape(lastStory)}"]`)) || $('#page h1');
  }
  if (!first && !isWatchOverlay()) focus?.focus({ preventScroll: true });
  if (switching && historyShown?.primary && historyShown.secondary) announce(`Showing ${editionNames(historyShown)}${historyShown.timeline ? `, with the timeline for ${historyShown.timeline.name}` : ''}`);
  shown = view;
  loadEditions();
  const daily = parseDailyRoute(location.hash);
  if (view === 'world' && daily.open) watch.openDaily(daily.now);
  else if (view === 'world' && isWatchlist()) watch.open();
}

/* ---------- Live news ---------- */

const updates = createLiveUpdates({ url: '/api/news/stream', load: loadLive, onConnection: showLiveChange });
/** Live news is followed while visible, or in the background when opted into desktop watchlist alerts. */
const followLive = () => updates.set(state.mode === 'live' && (!document.hidden || watch.shouldKeepAlive()));

async function loadStatus() {
  try {
    const response = await fetch('/api/news/status', { signal: AbortSignal.timeout(LOAD_LIMIT) });
    if (!response.ok) return;
    const data = await response.json();
    if (!Array.isArray(data?.sources)) return;
    state.live.status = data;
    showLiveChange();
  } catch {
    // Timing details are optional and never block headlines.
  }
}

async function loadLive() {
  const { live } = state;
  loadStatus();
  try {
    const response = await fetch('/api/news', { signal: AbortSignal.timeout(LOAD_LIMIT) });
    const data = await response.json();
    const archive = takeArchive(live.archive, data);
    Object.assign(live, mergeLive(live, data), { error: null, archive, editions: noteEditions(live.editions, data) });
    live.all = combine(live.items, archive);
  } catch {
    live.error = 'The local Meridian server did not answer.';
  }
  live.checkedAt = Date.now();
  if (route().name === 'story' && !$('#guide h1')) render();
  showLiveChange();
  loadEditions();
  watch.updateLive(live.items, { mode: state.mode, liveLoaded: !live.error, sources: live.sources, allItems: live.all });
}

let editionsAsked = false;
/** Reads the saved editions for the Archive, once for each new mark in the news. A failure is tried again with the next news. */
async function loadEditions() {
  const { live } = state;
  if (!isArchive() || state.mode !== 'live' || !needsEditions(live.editions) || editionsAsked) return;
  const { mark } = live.editions;
  editionsAsked = true;
  let answer = null;
  try {
    const response = await fetch('/api/news/editions', { signal: AbortSignal.timeout(LOAD_LIMIT) });
    if (response.ok) answer = await response.json();
  } catch {
    // The page then says that it does not know.
  }
  editionsAsked = false;
  live.editions = takeEditions(live.editions, answer, mark);
  if (isArchive()) showLiveChange();
}

/** The reader's own refresh. Only this one shows that it is working. */
async function refreshNow() {
  const { live } = state;
  if (live.refreshing) return;
  live.refreshing = true;
  showLiveChange();
  await updates.refresh();
  live.refreshing = false;
  showLiveChange();
  if (state.mode === 'live') announce(liveMessage(live, updates.connection));
}

/** Redraws only what live data affects, so an open guide or filter menu is left alone. */
function showLiveChange() {
  if (state.mode !== 'live') return;
  const { name } = route();
  if (name === 'briefings') keepPlace($('#page'), renderBriefingsPage);
  if (name === 'intelligence') refreshIntelligence();
  if (name !== 'map' || shown !== 'world') return; // The address can change just before the view does.
  updateWorldControls();
  keepPlace($('#updates'), updateWorld);
}

function setMode(mode) {
  if (mode === shownSource()) return;
  Object.assign(state, { mode, topic: '', severity: '', position: 1 });
  listTop = 0;
  editionTop = 0;
  store.write('meridian-mode', mode);
  watch.setMode(mode);
  followLive();
  if (['map', 'briefings', 'intelligence'].includes(route().name)) render();
  else location.hash = '#/';
  $(`[data-mode="${mode}"]`)?.focus();
  announce(mode === 'live' ? 'Showing live headlines' : 'Showing illustrative demo stories');
}

/* ---------- Timeline playback ---------- */

let playTimer = 0;
function stopPlaying() {
  clearInterval(playTimer);
  state.playing = false;
}
function togglePlay() {
  if (state.playing) stopPlaying();
  else {
    state.playing = true;
    if (state.position >= 1) state.position = 0;
    playTimer = setInterval(() => {
      state.position = Math.min(1, state.position + 0.01);
      if (state.position >= 1) stopPlaying();
      updateTimeline();
      updateWorld();
    }, 120);
  }
  updateTimeline();
  updateWorld();
}

/* ---------- Input ---------- */

function toggleSaved(id) {
  const event = findEvent(id);
  const saved = savedCopy(id);
  state.saved = saved ? state.saved.filter((e) => e !== saved) : [...state.saved, event];
  store.write('meridian-saved', state.saved);
  announce(savedCopy(id) ? 'Story saved' : 'Story removed from saved');
  if (route().name === 'saved') renderBriefings(true);
  else if (isArchive()) { keepPlace($('#page'), renderHistory); return; } // A story can be in both editions, under two headlines.
  else document.querySelectorAll(`[data-action="save"][data-id="${id}"]`).forEach((b) => { b.outerHTML = saveButton(event); });
  $(`[data-action="save"][data-id="${id}"]`)?.focus();
}

const actions = {
  mode: (el) => setMode(el.dataset.mode),
  'intelligence-expanded': (el) => {
    const key = el.dataset.intelligenceExpanded;
    intelligenceExpanded[key] = !intelligenceExpanded[key];
    keepPlace($('#page'), renderIntelligence);
  },
  'changes-lane': (el) => filterDevelopments({ lane: el.dataset.id === 'all' ? '' : el.dataset.id, topic: '' }),
  'changes-topic': (el) => filterDevelopments({ topic: intelligenceBriefing.topic === el.dataset.id ? '' : el.dataset.id }),
  'changes-scope': (el) => filterDevelopments({ scope: el.dataset.id }),
  'changes-clear'() {
    filterDevelopments({ scope: 'all', lane: '', topic: '' });
    $('[data-action="changes-lane"][data-id="all"]')?.focus({ preventScroll: true }); // The pressed button is gone.
  },
  'changes-expanded'() {
    filterDevelopments({ expanded: !intelligenceBriefing.expanded });
    if (!intelligenceBriefing.expanded) { $('[data-action="changes-expanded"]')?.scrollIntoView({ block: 'nearest' }); return; }
    // The button is now below the longer list, so focus goes to the first story that was hidden.
    const first = document.querySelectorAll('[data-change]')[SHORT_LIST];
    first?.querySelector('h4 a').focus({ preventScroll: true });
    first?.scrollIntoView({ block: 'nearest' });
  },
  save: (el) => toggleSaved(el.dataset.id),
  'watch-open': () => watch.open(),
  'watch-manage': () => watch.open('manage'),
  play: togglePlay,
  refresh: refreshNow,
  jump: (el) => jumps?.to(el.dataset.jump),
  'jump-back': () => jumps?.back(),
  'context-reload': () => loadContext(findEvent(route().id)),
  'context-retry': () => loadContext(findEvent(route().id), true),
  reset() {
    Object.assign(state, { topic: '', severity: '', query: '', position: 1, hours: 24 });
    render();
  },
  'zoom-in': map.zoomIn,
  'zoom-out': map.zoomOut,
  recentre: () => (state.tour >= 0 ? showTour(-1) : map.resetGuide()),
  satellite(el) {
    const on = el.getAttribute('aria-pressed') !== 'true';
    el.setAttribute('aria-pressed', String(on));
    map.setView(on ? 'satellite' : 'relief');
  },
  tour: () => showTour(0),
  'tour-next': () => showTour(state.tour + 1),
  'tour-back': () => showTour(state.tour - 1),
  'tour-end'() { showTour(-1); $('[data-action="tour"]')?.focus(); },
};

document.addEventListener('click', (event) => {
  if (event.target.closest('a')) jumps?.save(); // The browser’s Back button then returns to this place.
  followLink(event);
  const hoursButton = event.target.closest('[data-intelligence-hours]');
  if (hoursButton) {
    state.intelligenceHours = Number(hoursButton.dataset.intelligenceHours);
    keepPlace($('#page'), renderIntelligence);
    announce(`Intelligence publication window set to ${state.intelligenceHours} hours`);
  }
  const el = event.target.closest('[data-action]');
  if (el) actions[el.dataset.action](el);
  if (!event.target.closest('.search')) $('#results').hidden = true;
  const menu = $('.menu[open]');
  if (menu && !event.target.closest('.menu')) menu.open = false;
  if (event.target.closest('#results a')) { state.query = ''; $('#search').value = ''; $('#results').hidden = true; }
});

document.addEventListener('toggle', (event) => {
  if (event.target.matches?.('.intel-methodology')) {
    intelligenceMethodologyOpen = event.target.open;
  }
  if (event.target.matches?.('.intel-source-freshness')) {
    intelligenceSourcesOpen = event.target.open;
  }
  const { disclosure } = event.target.dataset ?? {};
  if (disclosure) intelligenceDisclosed[event.target.open ? 'add' : 'delete'](disclosure);
}, true);

document.addEventListener('change', (event) => {
  const { filter } = event.target.dataset;
  if (!filter) return;
  state[filter] = filter === 'hours' ? Number(event.target.value) : event.target.value;
  stopPlaying();
  if (filter === 'hours') { state.position = 1; renderWorldControls(); $('[data-filter="hours"]').focus(); }
  updateTimeline();
  const count = updateWorld().length;
  announce(`${count} ${count === 1 ? 'story' : 'stories'} shown`);
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'position') {
    stopPlaying();
    state.position = Number(event.target.value);
    updateTimeline();
    updateWorld();
  }
  if (event.target.id === 'search') {
    state.query = event.target.value;
    renderResults();
    if (route().name === 'map') updateWorld();
  }
});

// Pressing a result must not blur the box: a collapsed search would move the link away before the click lands.
document.addEventListener('mousedown', (event) => { if (event.target.closest('#results')) event.preventDefault(); });

document.addEventListener('focusin', (event) => { if (event.target.id === 'search') renderResults(); });

document.addEventListener('keydown', (event) => {
  const inSearch = event.target.closest?.('.search');
  if (event.key === 'Escape') {
    if (inSearch) { $('#results').hidden = true; $('#search').focus(); }
    else if ($('.menu[open]')) { $('.menu').open = false; $('.menu summary').focus(); }
    else if (state.tour >= 0) actions['tour-end']();
    else jumps?.back();
  }
  if (inSearch && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
    const links = [...document.querySelectorAll('#results a')];
    if (event.key === 'Enter') { if (event.target.id === 'search') links[0]?.click(); return; }
    event.preventDefault();
    const next = links.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1);
    (links[next] ?? $('#search')).focus();
  }
});

let resizeTimer = 0;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const search = $('#search');
    if (search) search.placeholder = searchPlaceholder();
    if (shown !== 'pages') map.resize();
  }, 150);
});
addEventListener('hashchange', render);

setInterval(() => {
  const now = Date.now();
  document.querySelectorAll('[data-time]').forEach((el) => { el.textContent = `${el.dataset.label ?? ''}${timeAgo(Number(el.dataset.time) || null, now)}`; });
}, 30e3);
document.addEventListener('visibilitychange', followLive);
addEventListener('online', updates.retry);

watch.setMode(state.mode);
render();
followLive();
if (state.mode !== 'live' && route().id.startsWith('live-')) updates.refresh(); // A link to a live story, opened from Demo.
