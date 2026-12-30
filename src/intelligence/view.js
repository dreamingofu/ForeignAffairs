import { byline, safeLink, sourceName } from '../data/sources.js';
import { html, raw } from '../lib/html.js';
import { clock, timeAgo, timelineTicks } from '../lib/events.js';

const HOUR = 3600e3;
const laneConfig = [
  ['conflict', 'Conflict escalation', 'Selected conflict reports. These signals do not prove intensification.'],
  ['risk', 'Emerging risks', 'Reports pointing to immediate operational, economic or security risk.'],
  ['diplomacy', 'Diplomacy', 'Negotiations, meetings and official policy reporting. Sanctions are shown in Emerging risks.'],
];

const count = (value, one, many) => `${value} ${value === 1 ? one : many}`;
const reports = (value) => count(value, 'report', 'reports');
const stories = (value) => count(value, 'story', 'stories');

const day = (at) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
/** A period in the reader's own time zone. The date is repeated only when it changes. */
const period = (from, to) => `${day(from)}, ${clock(from)} to ${day(from) === day(to) ? '' : `${day(to)}, `}${clock(to)}`;
/** The time alone is enough for today. */
const checkTime = (at, now) => (day(at) === day(now) ? clock(at) : `${day(at)}, ${clock(at)}`);

/** When a source last answered, or null if none has. A failed request is not a check. */
export function lastSuccessfulCheck(sources) {
  const times = sources.map((s) => s.fetchedAt).filter((at) => Number.isFinite(at));
  return times.length ? Math.max(...times) : null;
}

const pageKey = (href) => { const { origin, pathname } = new URL(href); return origin + pathname; };

/** One entry per source, in order of coverage. Its link is the story's own where possible. */
function storySources(story) {
  const coverage = Array.isArray(story.coverage) ? story.coverage : [];
  const bySource = new Map();
  for (const item of [story, ...coverage]) {
    const href = safeLink(item.link, item.source);
    const entry = bySource.get(item.source) ?? { source: item.source, href, pages: new Set() };
    entry.href ??= href;
    if (href) entry.pages.add(pageKey(href));
    bySource.set(item.source, entry);
  }
  return [...bySource.values()].map(({ source, href, pages }) => html`<li>${href
    ? html`<a href="${href}" target="_blank" rel="noopener noreferrer">${byline(source)}</a>`
    : byline(source)}${pages.size > 1 && `, ${reports(pages.size)}`}</li>`);
}

function laneRow(row, index) {
  const story = row.story;
  const at = typeof row.at === 'number' ? row.at : null;
  const cues = Array.isArray(row.cues) ? row.cues : [];
  return html`<article class="intel-row ${index === 0 ? 'is-lead' : ''}">
    <p class="intel-row-meta">
      ${story.severity && html`<span class="intel-severity is-${story.severity}">${story.severity === 'high' ? 'High' : story.severity === 'medium' ? 'Medium' : 'Low'} estimated severity</span>`}
      ${row.place && html`<span>${row.place}</span>`}
      ${at && html`<time data-time="${at}" datetime="${new Date(at).toISOString()}" title="${day(at)}, ${clock(at)}">${timeAgo(at, Date.now())}</time>`}
    </p>
    <h3><a href="#/story/${story.id}">${story.title}</a></h3>
    <p class="intel-rationale">${row.reason}</p>
    ${cues.length > 0 && html`<ul class="intel-cues" aria-label="Attribution and wording cues">${cues.map((cue) => html`<li>${cue.label}</li>`)}</ul>`}
    <ul class="intel-original" aria-label="Sources">${storySources(story)}${story.archived && html`<li>Previously collected</li>`}</ul>
  </article>`;
}

/** Bars with their count on hover. The label carries the same counts for readers who cannot hover. */
function histogram(data, hours, now) {
  const bins = Array.isArray(data.bins) && data.bins.length === 12 ? data.bins : Array(12).fill(0);
  const max = Math.max(1, ...bins);
  const width = hours * HOUR / 12;
  const periods = bins.map((_, i) => period(now - (12 - i) * width, now - (11 - i) * width));
  const filled = bins.map((value, i) => value > 0 && `${stories(value)} from ${periods[i]}`).filter(Boolean);
  return html`<div class="intel-histogram" role="img" aria-label="Coverage by publication time, last ${hours} hours. ${filled.length ? filled.join('. ') : 'No stories'}.">
    ${bins.map((value, i) => html`<span class="intel-bin">
      <i style="height:${value === 0 ? '2px' : `${Math.max(8, Math.round(value / max * 100))}%`}"></i>
      <span class="intel-tip"><b>${stories(value)}</b> ${periods[i]}</span>
    </span>`)}
  </div>
  <div class="intel-axis" aria-hidden="true">${timelineTicks(now, hours, 5).map((tick) => html`<span>${tick}</span>`)}</div>`;
}

/** Only these sources are counted: the analysis leaves out stale and silent ones. */
const isCurrent = (source) => !source.stale && Number.isFinite(source.fetchedAt);

/** What is wrong and what it means for the page. */
function outageText({ error, sources, checkedAt, usable }) {
  const failed = sources.filter((s) => !isCurrent(s));
  if (error) return `${error} ${usable ? 'Counts use the reports from the last successful check.' : 'There is nothing to count until a source answers.'}`;
  if (checkedAt === null) return 'None of the sources has answered yet. There is nothing to count until one does.';
  if (!usable) return 'None of the sources could be refreshed. There is nothing to count until one answers.';
  if (!failed.length) return 'Some sources could not be refreshed. Their reports are left out until they answer.';
  return `${failed.length} of ${count(sources.length, 'source', 'sources')} could not be refreshed. Reports from ${failed.map((s) => sourceName(s.id)).join(', ')} are left out until they answer.`;
}

function sourceState(source, now) {
  return html`<li>
    <strong>${byline(source.id)}</strong>
    ${Number.isFinite(source.fetchedAt) ? `Last successful check ${checkTime(source.fetchedAt, now)}.` : 'No successful check yet.'}
    ${source.error && `${source.error.replace(/\.$/, '')}.`}
    ${!isCurrent(source) && 'Its reports are left out.'}
  </li>`;
}

export function renderIntelligenceDashboard({
  data,
  mode,
  hours = 24,
  now = Date.now(),
  refreshing = false,
  expanded = {},
  freshness = null,
  methodologyOpen = false,
  sourcesOpen = false,
}) {
  const clean = data && typeof data === 'object' ? data : { total: 0, publishers: 0, official: 0, lanes: {}, places: [], bins: [] };
  const lanes = clean.lanes ?? {};
  const isLive = mode === 'live';
  const sources = Array.isArray(freshness?.sources) ? freshness.sources : [];
  const checkedAt = sources.length ? lastSuccessfulCheck(sources) : freshness?.checkedAt ?? null;
  const usable = sources.length ? sources.some(isCurrent) : checkedAt !== null;
  const loading = isLive && freshness?.loading;
  const outage = isLive && !loading && Boolean(freshness?.error || freshness?.stale
    || !sources.every(isCurrent));
  // Zero is a finding only while at least one source is current.
  const observed = clean.total > 0 || (isLive && usable);
  const liveEmpty = isLive && observed && clean.total === 0;
  const status = !isLive ? 'Demo coverage'
    : refreshing ? 'Refreshing'
      : checkedAt !== null ? `${freshness.error || !usable ? 'Last checked' : 'Checked'} ${checkTime(checkedAt, now)}`
        : outage ? 'No successful check yet' : 'Waiting for live sources';
  const stat = (value, label) => html`<div class="intel-stat">
        ${observed ? html`<strong>${value}</strong>` : html`<strong aria-hidden="true">–</strong><span class="sr-only">Not available</span>`}
        <span>${label}</span>
      </div>`;

  return html`<section class="intelligence-page" id="intelligence-page" tabindex="-1">
    <header class="intel-head">
      <div class="intel-title">
        <h1 tabindex="-1">Global intelligence</h1>
        <p class="intel-kicker">Automatic report selection</p>
      </div>
      <div class="intel-controls">
        <p class="intel-freshness"><strong>${status}</strong>${!isLive && html`<span>Illustrative stories only</span>`}</p>
        <div class="intel-window" role="group" aria-label="Publication window">
          ${[6, 24, 48].map((value) => html`<button type="button" data-intelligence-hours="${value}" data-id="hours-${value}" aria-label="Last ${value} hours" aria-pressed="${hours === value ? 'true' : 'false'}">${value}h</button>`)}
        </div>
        ${isLive && html`<button type="button" class="intel-refresh" data-action="refresh" ${refreshing ? raw('aria-disabled="true"') : ''}>${refreshing ? 'Refreshing…' : 'Manual refresh'}</button>`}
      </div>
    </header>

    ${mode === 'demo' && html`<div class="intel-demo-note">
      <strong>Switch to Live for source-backed intelligence.</strong>
      <button type="button" data-action="mode" data-mode="live">Switch to Live</button>
    </div>`}

    ${loading && html`<p class="intel-empty" role="status">Loading live reports.</p>`}

    ${outage && html`<div class="intel-outage" role="status">
      <strong>Source outage</strong>
      <span>${outageText({ error: freshness.error, sources, checkedAt, usable })}</span>
    </div>`}

    ${isLive && sources.length > 0 && html`<details class="intel-source-freshness" ${sourcesOpen ? raw('open') : ''}>
      <summary data-id="sources">Source freshness</summary>
      <ul>${sources.map((source) => sourceState(source, now))}</ul>
    </details>`}

    ${liveEmpty && html`<p class="intel-empty" role="status">No matched reports in the last ${hours} hours${outage ? ' from the sources that answered' : ''}.</p>`}

    <section class="intel-overview" aria-label="Coverage overview">
      ${stat(clean.total, 'Distinct stories')}
      ${stat(clean.publishers, 'Publishers')}
      ${stat(clean.official, 'Official sources')}
      <div class="intel-coverage">
        <div class="intel-section-label"><h2>Coverage by publication time</h2><small>Last ${hours} hours, your local time</small></div>
        ${observed ? histogram(clean, hours, now) : html`<p class="intel-fine">Not available</p>`}
      </div>
      <div class="intel-places">
        <div class="intel-section-label"><h2>Top places</h2><small>Estimated from headlines</small></div>
        ${Array.isArray(clean.places) && clean.places.length
          ? html`<ol>${clean.places.slice(0, 6).map((place) => html`<li><span>${place.name}</span><strong>${place.count}</strong></li>`)}</ol>`
          : html`<p class="intel-fine">${observed ? 'No place estimates' : 'Not available'}</p>`}
      </div>
    </section>

    <section class="intel-lanes" aria-label="Intelligence lanes">
      ${laneConfig.map(([key, title, subtitle]) => {
        const rows = Array.isArray(lanes[key]) ? lanes[key] : [];
        const open = expanded[key] === true;
        const visible = open ? rows : rows.slice(0, 3);
        return html`<article class="intel-lane intel-lane-${key}">
          <header>
            <h2>${title}</h2>
            ${observed && html`<strong>${reports(rows.length)}</strong>`}
            <p>${subtitle}</p>
          </header>
          ${visible.length
            ? html`<div class="intel-lane-rows">${visible.map(laneRow)}</div>`
            : html`<p class="intel-empty-lane">${observed ? 'No matched reports' : isLive ? 'Not available' : 'Live mode only'}</p>`}
          ${rows.length > 3 && html`<button type="button" class="intel-more" data-action="intelligence-expanded" data-intelligence-expanded="${key}" data-id="${key}" aria-expanded="${open ? 'true' : 'false'}">${open ? 'Show less' : 'Show more'}</button>`}
        </article>`;
      })}
    </section>

    <details class="intel-methodology" ${methodologyOpen ? raw('open') : ''}>
      <summary data-id="methodology">Methodology</summary>
      <p>Coverage is grouped from live news feeds and ranked by publication time, headline wording and estimated place and severity. Reporting is not verification. Official sources present institutional accounts. Disputed or quoted wording is marked without treating it as fact.</p>
      <p>Stories use a 6, 24 or 48 hour publication window. The histogram counts selected stories, not event occurrences or independently confirmed incidents. ${now ? `Snapshot at ${day(now)}, ${clock(now)}, your local time.` : ''}</p>
    </details>
  </section>`;
}
