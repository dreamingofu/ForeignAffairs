import { byline, safeLink } from '../data/sources.js';
import { html, raw } from '../lib/html.js';
import { timeAgo } from '../lib/events.js';

const laneConfig = [
  ['conflict', 'Conflict escalation', 'Selected conflict reports. These signals do not prove intensification.'],
  ['risk', 'Emerging risks', 'Reports pointing to immediate operational, economic or security risk.'],
  ['diplomacy', 'Diplomacy', 'Negotiations, meetings and official policy reporting. Sanctions are shown in Emerging risks.'],
];

function countLabel(value) {
  return `${value} ${value === 1 ? 'report' : 'reports'}`;
}

function originalLink(row) {
  const story = row.story;
  const coverage = Array.isArray(story.coverage) ? story.coverage : [story];
  const links = coverage.map((item) => {
    const href = safeLink(item.link, item.source);
    if (!href) return null;
    return html`<a href="${href}" target="_blank" rel="noopener noreferrer">${byline(item.source)}</a>`;
  }).filter(Boolean);
  return links.length ? links : null;
}

function laneRow(row, index) {
  const story = row.story;
  const original = originalLink(row);
  const at = typeof row.at === 'number' ? row.at : null;
  const cues = Array.isArray(row.cues) ? row.cues : [];
  return html`<article class="intel-row ${index === 0 ? 'is-lead' : ''}">
    <p class="intel-row-meta">
      ${story.severity && html`<span class="intel-severity is-${story.severity}">${story.severity === 'high' ? 'High' : story.severity === 'medium' ? 'Medium' : 'Low'} estimated severity</span>`}
      ${row.place && html`<span>${row.place}</span>`}
      ${at && html`<time data-time="${at}" datetime="${new Date(at).toISOString()}">${timeAgo(at, Date.now())}</time>`}
    </p>
    <h3><a href="#/story/${story.id}">${story.title}</a></h3>
    <p class="intel-rationale">${row.reason}</p>
    ${cues.length > 0 && html`<ul class="intel-cues" aria-label="Attribution and wording cues">${cues.map((cue) => html`<li>${cue.label}</li>`)}</ul>`}
    ${story.archived && html`<p class="intel-source">Previously collected</p>`}
    ${row.official ? html`<p class="intel-source">${row.official} official source${row.official === 1 ? '' : 's'}</p>` : ''}
    ${original && html`<p class="intel-original">${original.map((link, i) => html`${i ? ' · ' : ''}${link}`)}</p>`}
  </article>`;
}

function histogram(data, hours, now) {
  const bins = Array.isArray(data.bins) ? data.bins : [];
  const values = bins.length === 12 ? bins : Array(12).fill(0);
  const max = Math.max(1, ...values);
  return html`<div class="intel-histogram" role="img" aria-label="Coverage by publication time histogram">
    ${values.map((count, i) => {
      const start = now - hours * 3600e3;
      const binStart = start + (i * hours * 3600e3 / 12);
      const binEnd = start + ((i + 1) * hours * 3600e3 / 12);
      const range = `${new Date(binStart).toISOString()} to ${new Date(binEnd).toISOString()}`;
      return html`<span class="intel-bin" title="${count} stories from ${range}">
      <i style="height:${count === 0 ? '2px' : `${Math.max(8, Math.round(count / max * 100))}%`}" aria-hidden="true"></i>
    </span>`;
    })}
  </div>`;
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
}) {
  const clean = data && typeof data === 'object' ? data : { total: 0, publishers: 0, official: 0, lanes: {}, places: [], bins: [] };
  const lanes = clean.lanes ?? {};
  const stale = Boolean(freshness?.stale);
  const outage = mode === 'live' && (freshness?.error || stale);
  const loading = mode === 'live' && freshness?.loading;
  const liveEmpty = mode === 'live' && !loading && !outage && clean.total === 0;

  return html`<section class="intelligence-page" id="intelligence-page" tabindex="-1">
    <header class="intel-head">
      <div>
        <p class="intel-kicker">Automatic report selection</p>
        <h1 tabindex="-1">Global intelligence</h1>
      </div>
      <div class="intel-controls" aria-label="Intelligence controls">
        <div class="intel-freshness">
          <strong>${mode === 'live' ? (refreshing ? 'Refreshing' : freshness?.checkedAt ? `Checked ${new Date(freshness.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Waiting for live sources') : 'Demo coverage'}</strong>
          <span>${mode === 'live' ? 'Publication window' : 'Illustrative stories only'}</span>
        </div>
        <div class="intel-window" role="group" aria-label="Publication window">
          ${[6, 24, 48].map((value) => html`<button type="button" data-intelligence-hours="${value}" aria-pressed="${hours === value ? 'true' : 'false'}">${value}h</button>`)}
        </div>
        ${mode === 'live' && html`<button type="button" class="intel-refresh" data-action="refresh" ${refreshing ? raw('disabled') : ''}>${refreshing ? 'Refreshing…' : 'Manual refresh'}</button>`}
      </div>
    </header>

    ${mode === 'demo' && html`<div class="intel-demo-note">
      <strong>Switch to Live for source-backed intelligence.</strong>
      <button type="button" data-action="mode" data-mode="live">Switch to Live</button>
    </div>`}

    ${loading && html`<p class="intel-empty" role="status">Loading live reports.</p>`}

    ${outage && html`<div class="intel-outage" role="status">
      <strong>Source outage</strong>
      <span>${freshness.error || 'Some sources are stale. The latest available reports remain visible.'}</span>
    </div>`}

    ${mode === 'live' && Array.isArray(freshness?.sources) && freshness.sources.length > 0 && html`<details class="intel-source-freshness">
      <summary>Source freshness</summary>
      <ul>${freshness.sources.map((source) => html`<li>
        <strong>${source.name ?? source.id}</strong>
        ${source.fetchedAt ? ` Last successful check ${new Date(source.fetchedAt).toISOString()}.` : ' No successful check recorded.'}
        ${source.error ? ` ${source.error}` : ''}
        ${source.stale ? ' Showing retained reports.' : ''}
      </li>`)}</ul>
    </details>`}

    ${liveEmpty && html`<p class="intel-empty" role="status">No matched reports in the selected publication window.</p>`}

    <section class="intel-overview" aria-label="Coverage overview">
      <div class="intel-stat">
        <strong>${clean.total}</strong>
        <span>Distinct stories</span>
      </div>
      <div class="intel-stat">
        <strong>${clean.publishers}</strong>
        <span>Publishers</span>
      </div>
      <div class="intel-stat">
        <strong>${clean.official}</strong>
        <span>Official sources</span>
      </div>
      <div class="intel-coverage">
        <div class="intel-section-label">
          <span>Coverage by publication time</span>
          <small>${new Date(now - hours * 3600e3).toISOString().slice(0,16)} to ${new Date(now).toISOString().slice(0,16)} UTC</small>
        </div>
        ${histogram(clean, hours, now)}
      </div>
      <div class="intel-places">
        <div class="intel-section-label"><span>Top places</span><small>Estimated by headline text</small></div>
        ${Array.isArray(clean.places) && clean.places.length
          ? html`<ol>${clean.places.slice(0, 6).map((place) => html`<li><span>${place.name}</span><strong>${place.count}</strong></li>`)}</ol>`
          : html`<p class="intel-fine">No place estimates</p>`}
      </div>
    </section>

    <section class="intel-lanes" aria-label="Intelligence lanes">
      ${laneConfig.map(([key, title, subtitle]) => {
        const rows = Array.isArray(lanes[key]) ? lanes[key] : [];
        const open = expanded[key] === true;
        const visible = open ? rows : rows.slice(0, 3);
        return html`<article class="intel-lane intel-lane-${key}">
          <header>
            <p>${subtitle}</p>
            <h2>${title}</h2>
            <strong>${countLabel(rows.length)}</strong>
          </header>
          ${visible.length
            ? html`<div class="intel-lane-rows">${visible.map(laneRow)}</div>`
            : html`<p class="intel-empty-lane">No matched reports</p>`}
          ${rows.length > 3 && html`<button type="button" class="intel-more" data-action="intelligence-expanded" data-intelligence-expanded="${key}" aria-expanded="${open ? 'true' : 'false'}">${open ? 'Show less' : 'Show more'}</button>`}
        </article>`;
      })}
    </section>

    <details class="intel-methodology" ${methodologyOpen ? raw('open') : ''}>
      <summary>Methodology</summary>
      <p>Coverage is grouped from live news feeds and ranked by publication time, headline wording and estimated place and severity. Reporting is not verification. Official sources present institutional accounts. Disputed or quoted wording is marked without treating it as fact.</p>
      <p>Stories use a 6, 24 or 48 hour publication window. The histogram counts selected stories, not event occurrences or independently confirmed incidents. ${now ? `Snapshot at ${new Date(now).toISOString()}.` : ''}</p>
    </details>
  </section>`;
}
