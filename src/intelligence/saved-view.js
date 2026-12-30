// Markup for saved editions: what the server kept when a day ended, and what changed in the feeds afterwards.
import { safeLink, sourceName } from '../data/sources.js';
import { canonicalLink } from '../lib/coverage.js';
import { html } from '../lib/html.js';
import { count, evidencePanel, storyKey, storySources } from './briefing-view.js';
import { LANES } from './daily-view.js';
import { archivePath, figuresOf, full, isCount, prompt, short, utcClock, utcMoment } from './history-parts.js';
import { needsEditions } from './saved.js';

const DAY = 24 * 3600e3;
const inWords = new Intl.ListFormat('en-GB');
const WHEN = 'Meridian saves an edition shortly after midnight UTC if its server is running, and does not recreate missed days.';

/* ---------- One edition ---------- */

function savedStory(story, edition, { guideFor, disclosed, credit }) {
  const place = `saved-${edition.date}`;
  const key = storyKey(story);
  const reports = new Set(story.coverage.map((report) => report.id));
  const changes = edition.versions.flatMap((version) => version.changes).filter((change) => reports.has(change.report));
  // The guide needs the report itself. A reissue has another id, and after some days Meridian holds neither.
  const guide = guideFor([...new Set([story.id, ...story.aliases, ...reports, ...changes.map((change) => change.to.id)])]);
  return html`<li class="history-story saved-story">
    <div class="daily-meta"><p><strong class="${LANES[story.lane] ? `is-${story.lane}` : ''}">${LANES[story.lane] ?? 'Other'}</strong>
      ${story.place && html`<span>${story.place}${story.estimated ? ' (estimated)' : ''}</span>`}
      ${isCount(story.at) && html`<time datetime="${new Date(story.at).toISOString()}">${utcClock(story.at)}</time>`}</p></div>
    <h4 class="history-title">${guide ? html`<a href="#/story/${guide}" data-id="saved-story-${edition.date}-${key}">${story.title}</a>` : story.title}</h4>
    <div class="daily-sources"><span>Reported by</span><ul class="intel-original" aria-label="Original reports">${storySources(story, `saved-source-${edition.date}-${key}`)}</ul>${credit(story)}</div>
    ${changes.some((change) => change.from.title !== change.to.title) && html`<p class="saved-changed">Headline changed later, see the versions below</p>`}
    ${evidencePanel(story.evidence, { story, place, disclosed })}
    ${prompt({ story, point: story.point, reason: story.reason }, place, { disclosed })}
  </li>`;
}

function changeText({ source, from, to }, id) {
  const href = safeLink(to.link, source);
  const quoted = `“${to.title}”`;
  const title = href ? html`<a href="${href}" target="_blank" rel="noopener noreferrer" data-id="${id}">${quoted}</a>` : quoted;
  if (from.title === to.title) return html`${sourceName(source)} moved ${title} to another address.`;
  return html`${sourceName(source)} changed a headline from “${from.title}” to ${title}${canonicalLink(from.link) !== canonicalLink(to.link) && ' and moved it to another address'}.`;
}

/** What differs is certain, why it differs is not. */
function versionList({ date, stories, versions, capped }) {
  if (!versions.length) return stories.some((s) => !s.hidden) && html`<p class="fine saved-versions">No later change to these headlines was noticed while they were in the feeds.</p>`;
  return html`<div class="saved-versions"><h4>Changes after saving</h4>
    <ol role="list">${versions.map(({ version, seenAt, changes }) => html`<li><p><strong>Version ${version}</strong>, noticed ${utcMoment(seenAt)}</p>
      <ul>${changes.map((change) => html`<li>${changeText(change, `saved-change-${date}-${version}-${change.report}`)}</li>`)}</ul></li>`)}</ol>
    <p class="fine">Meridian does not know why a headline changed. It can be an update, a rewording or a correction.${capped && ' This edition has reached its limit, so further changes are not recorded.'}</p></div>`;
}

function emptyText({ total, partial }) {
  if (!isCount(total)) return 'Meridian held no usable record of this day when it ended. That does not mean that nothing was reported.';
  if (total > 0) return 'Matching stories were held, but none was selected.';
  if (partial) return 'No matching report was held, but the record was incomplete, so there may have been some.';
  return 'None of the reports held then matched the screen for conflict, emerging risks or diplomacy.';
}

function savedEdition(edition, options) {
  const { date, capturedAt, total, partial, gap, sources, stories, versions } = edition;
  const shown = stories.filter((story) => !story.hidden);
  const hidden = stories.length - shown.length;
  const ended = Date.parse(date) + DAY;
  const unread = sources.filter((s) => !(isCount(s.fetchedAt) && s.fetchedAt >= ended)).map((s) => sourceName(s.id));
  return html`<p>Captured ${utcMoment(capturedAt)}. Version 1, as saved.${versions.length > 0 && ` Changes up to version ${versions.at(-1).version} follow below.`}</p>
    <p>${partial && isCount(total) && html`<span class="history-partial">Partial record</span> `}${figuresOf(edition) || (isCount(total) ? 'None kept' : 'Not available')}.</p>
    ${partial && gap && html`<p class="saved-gap">Reports may have been missing, because ${gap}.${unread.length > 0 && ` Not read after the day ended: ${inWords.format(unread)}.`}</p>`}
    ${shown.length > 0 && html`<ol role="list">${shown.map((story) => savedStory(story, edition, options))}</ol>`}
    ${!stories.length && html`<p class="history-empty">${emptyText(edition)}</p>`}
    ${hidden > 0 && html`<p class="saved-gap">${hidden === 1
      ? 'One selected story is not shown, because its source no longer lists it or its link can no longer be checked.'
      : `${hidden} selected stories are not shown, because their sources no longer list them or their links can no longer be checked.`}</p>`}
    ${versionList(edition)}`;
}

/* ---------- Page ---------- */

/** Why there is nothing to show for `days`: not known yet, not known because of trouble, or known to be missing. */
function missing(saved, days) {
  if (needsEditions(saved) && !saved.failed) return 'Looking for saved editions…';
  if (saved.failed) return `Saved editions could not be read completely, so it is not known whether there is one for ${days}.`;
  return `No edition was saved for ${days}. ${WHEN}`;
}

/** The saved editions of the two chosen days. `saved` is the state of saved.js, and `guideFor` finds which of some ids Meridian still holds. */
export function savedEditions(saved, { primary, secondary, timeline }, { guideFor, disclosed, credit }) {
  if (!saved || saved.supported === null) return '';
  if (!saved.supported) return html`<p class="history-note saved-none">This Meridian server does not save editions, so everything below is rebuilt from the reports it still holds.</p>`;
  const find = (date) => saved.items.find((edition) => edition.date === date);
  const chosen = [['primary', primary.date], ['secondary', secondary.date]];
  const others = saved.items.map((edition) => edition.date).filter((date) => date !== primary.date && date !== secondary.date);
  return html`<section class="history-saved" aria-labelledby="history-saved">
    <header><h2 id="history-saved" tabindex="-1">Saved editions</h2>
      <p>What Meridian selected shortly after the day ended, with the headlines as they were at the time of capture. A saved edition never changes. Later changes to its headlines are listed below it.</p>
      ${others.length > 0 && html`<p>Also saved: ${others.map((date) => html`<a href="${archivePath(date, secondary.date, timeline?.id)}" data-id="saved-day-${date}" data-target="history-saved">${short(date)}</a> `)}</p>`}</header>
    ${chosen.some(([, date]) => find(date))
      ? html`<div class="history-editions">${chosen.map(([side, date]) => {
        const edition = find(date);
        return html`<section class="history-edition is-${side}" aria-labelledby="saved-${side}"><header>${edition && html`<p class="history-kind is-saved">Saved edition</p>`}<h3 id="saved-${side}">${full(date)}</h3></header>
          ${edition ? savedEdition(edition, { guideFor, disclosed, credit }) : html`<p class="history-empty">${missing(saved, 'this day')}</p>`}</section>`;
      })}</div>`
      : html`<p class="history-empty">${missing(saved, `${short(primary.date)} or ${short(secondary.date)}`)}</p>`}
  </section>`;
}
