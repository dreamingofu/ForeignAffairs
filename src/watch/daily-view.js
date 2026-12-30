import { byline, sourceRole } from '../data/sources.js';
import { html } from '../lib/html.js';
import { eventTime, timeAgo } from '../lib/events.js';
import { publisherOf } from '../lib/coverage.js';
import { dailyBriefing } from './briefing.js';

const severityLabel = (severity) => severity === 'high'
  ? 'High severity (estimated)'
  : severity === 'medium'
    ? 'Medium severity (estimated)'
    : severity === 'low'
      ? 'Low severity (estimated)'
      : 'Severity not rated';

function dateRange(now) {
  const format = new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
  return format.formatRange(new Date(now - 24 * 3600e3), new Date(now));
}

function attribution(story) {
  const sourceIds = [...new Set([...(story.coverage ?? []).map((item) => item.source), story.source].filter(Boolean))];
  const reporting = new Map();
  const official = new Set();
  for (const id of sourceIds) {
    if (sourceRole(id)) official.add(id);
    else reporting.set(publisherOf(id), id);
  }
  const leadPublisher = story.source && !sourceRole(story.source) ? publisherOf(story.source) : null;
  const otherReporting = [...reporting].filter(([publisher]) => publisher !== leadPublisher).map(([, id]) => id);
  const parts = [];
  if (story.source) parts.push(sourceRole(story.source) ? `Official account: ${byline(story.source)}` : byline(story.source));
  else parts.push('Source not named');
  if (otherReporting.length) parts.push(`Also reported by ${otherReporting.map(byline).join(', ')}`);
  for (const id of official) {
    if (id !== story.source) parts.push(`Official account: ${byline(id)}`);
  }
  return parts.join(' · ');
}

export function renderDaily({ items = [], prefs, now = Date.now(), loaded = true } = {}) {
  const hasRules = Boolean(prefs && ((prefs.countries?.length ?? 0) > 0 || (prefs.subjects?.length ?? 0) > 0));
  if (!loaded) {
    return html`<div class="watch-daily">
      <p class="watch-daily__status" role="status">Loading Daily briefing. It covers the last 24 hours.</p>
    </div>`;
  }
  if (!hasRules) {
    return html`<div class="watch-daily">
      <p class="watch-daily__empty">Pick countries or subjects under Manage; the briefing will show matching reports from the past 24 hours.</p>
      <p class="watch-daily__range">${dateRange(now)}</p>
    </div>`;
  }

  const briefing = dailyBriefing(items, prefs, now);
  const countText = `${briefing.total} ${briefing.total === 1 ? 'story' : 'stories'}`;
  return html`<div class="watch-daily">
    <header class="watch-daily__head">
      <h2>Daily briefing</h2>
      <p class="watch-daily__range">${dateRange(now)} · Last 24 hours</p>
    </header>
    <p class="watch-daily__summary">${countText} matched. ${briefing.high} high severity (estimated). ${briefing.publishers} ${briefing.publishers === 1 ? 'news publisher' : 'news publishers'} represented.</p>
    ${briefing.rows.length === 0
      ? html`<p class="watch-daily__empty">No matching reports from the reliable rolling 24-hour window.</p>`
      : html`<ol class="watch-daily__list">${briefing.rows.map((row) => {
        const story = row.story;
        const at = eventTime(story);
        const sources = attribution(story);
        return html`<li class="watch-daily__item">
          <div class="watch-daily__meta">
            <span class="watch-daily__severity ${story.severity ?? 'unrated'}">${severityLabel(story.severity)}</span>
            <time datetime="${at ? new Date(at).toISOString() : ''}">${at ? timeAgo(at, now) : 'Time not given'}</time>
          </div>
          ${story.archived && html`<p class="watch-daily__archive">Previously collected</p>`}
          <a class="watch-daily__title" href="#/story/${story.id}" data-watch-open-story="${story.id}">${story.title}</a>
          <p class="watch-daily__byline">${sources}</p>
          ${row.reasons?.length ? html`<ul class="watch-daily__reasons" aria-label="Why this matched">${row.reasons.map((reason) => html`<li>${reason}</li>`)}</ul>` : ''}
        </li>`;
      })}</ol>`}
  </div>`;
}
