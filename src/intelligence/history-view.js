// Markup for the Briefing Archive: two completed days side by side. It only draws what history.js rebuilds from the reports still held.
import { html, raw } from '../lib/html.js';
import { count, evidencePanel, storyKey, storySources } from './briefing-view.js';
import { analysis, briefingTabs, LANES, questionsFor, selection, shortlist, status } from './daily-view.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const nothing = () => '';
const isCount = (value) => typeof value === 'number' && Number.isFinite(value);

/** Editions are UTC days, so their names must not shift with the reader's time zone. */
const inUtc = (date, options) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
const short = (date) => inUtc(date, { day: 'numeric', month: 'short' });
const full = (date) => inUtc(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const utcClock = (at) => `${new Date(at).toISOString().slice(11, 16)} UTC`;
const unknown = html`<span aria-hidden="true">–</span><span class="sr-only"> Not available</span>`;

export const archivePath = (day, compare) => `#/briefings/archive/${day}/${compare}`;
export const editionNames = ({ primary, secondary }) => `${short(primary.date)} and ${short(secondary.date)}`;

/** The dates in an address. Anything but a real calendar date counts as absent. */
export function readDates([day, compare]) {
  const real = (value) => (DATE.test(value ?? '') && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value) ? value : undefined);
  return { day: real(day), compare: real(compare) };
}

/* ---------- Dates ---------- */

/** Links, so that Back, deep links and the keyboard need nothing extra. Choosing the other edition's day swaps the two. */
function dayRow(side, label, { days, primary, secondary }) {
  const own = side === 'primary' ? primary.date : secondary.date;
  const other = side === 'primary' ? secondary.date : primary.date;
  return html`<div class="history-days" role="group" aria-label="${label}"><span class="history-side" aria-hidden="true">${label}</span>
    <ul>${days.map(({ date, total }) => {
      const kept = date === other ? own : other;
      return html`<li><a href="${side === 'primary' ? archivePath(date, kept) : archivePath(kept, date)}" data-id="${side}-${date}" ${date === own ? raw('aria-current="true"') : ''}>
        <strong>${inUtc(date, { weekday: 'short' })} ${short(date)}</strong> <span>${isCount(total) ? total : unknown}</span></a></li>`;
    })}</ul></div>`;
}

function picker(data, requested) {
  if (!data?.primary || !data.secondary) return '';
  const [day, compare] = requested;
  const changed = (day && day !== data.primary.date) || (compare && compare !== data.secondary.date);
  return html`<nav class="history-picker" aria-label="Archive dates">
      ${dayRow('primary', 'Edition', data)}${dayRow('secondary', 'Compare with', data)}
    </nav>
    ${changed && html`<p class="history-note is-changed">The dates in the address are not available as a pair. Showing ${editionNames(data)} instead.</p>`}
    <p class="history-note">The number beside each day counts the matching stories still held. Any day can be incomplete, and only the two chosen days are checked for gaps.</p>`;
}

/* ---------- Editions ---------- */

function prompt(row, date, { disclosed, question }) {
  const box = analysis(row.point, question);
  if (!box) return '';
  const id = `prompt-${date}-${storyKey(row.story)}`;
  return html`<details class="intel-evidence history-prompt" data-disclosure="${id}"${disclosed.has(id) ? raw(' open') : ''}>
    <summary data-id="${id}">${row.point?.text ? `Why it matters${row.point.watch ? ' and what to watch' : ''}` : 'What to watch'}</summary>
    ${box}${row.reason && html`<p class="fine">${selection(row.reason)}</p>`}
  </details>`;
}

function development(row, index, { date, repeated, disclosed, questions, save, credit }) {
  const { story, at, place, evidence } = row;
  const title = html`<a href="#/story/${story.id}">${story.title}</a>`;
  return html`<li><article class="history-story ${index === 0 ? 'is-lead' : ''}">
    <div class="daily-meta"><p>
      <strong class="${LANES[row.lane] ? `is-${row.lane}` : ''}">${LANES[row.lane] ?? 'Other'}</strong>
      ${place && html`<span>${place}${story.place?.basis === 'reported' ? '' : ' (estimated)'}</span>`}
      ${isCount(at) && html`<time datetime="${new Date(at).toISOString()}">${utcClock(at)}</time>`}
    </p>${save(story)}</div>
    ${repeated.has(story.id) ? html`<div class="history-title" role="heading" aria-level="3">${title}</div>` : html`<h3>${title}</h3>`}
    ${index === 0 && story.summary && html`<p class="daily-summary">${story.summary}</p>`}
    <div class="daily-sources"><span>Reported by</span><ul class="intel-original" aria-label="Original reports">${storySources(story, `history-${date}-${storyKey(story)}`)}</ul>${index === 0 && story.summary && credit(story)}</div>
    ${evidencePanel(evidence, { story, place: date, disclosed })}
    ${prompt(row, date, { disclosed, question: questions.get(row) })}
  </article></li>`;
}

/** Three different things: nothing is known about the day, some of it is known, or its record holds no match. */
function emptyText({ total, partial }) {
  if (!isCount(total)) return 'Meridian holds no usable record of this day. That does not mean that nothing was reported.';
  if (total > 0) return 'Matching stories are held, but none was selected for this edition.';
  if (partial) return 'No matching report is retained, but the record of this day is incomplete, so there may have been some.';
  return 'None of the retained reports from this day matched the screen for conflict, emerging risks or diplomacy.';
}

function edition(own, side, options) {
  if (!own) return '';
  const { date, total, partial } = own;
  const rows = shortlist(own.rows);
  const known = isCount(total) && !(partial && total === 0);
  const figures = known && [
    `${partial ? 'At least ' : ''}${count(total, 'matching story', 'matching stories')}`,
    isCount(own.publishers) && count(own.publishers, 'news publisher', 'news publishers'),
    isCount(own.official) && count(own.official, 'official source', 'official sources'),
  ].filter(Boolean).join(', ');
  return html`<section class="history-edition is-${side}" aria-labelledby="history-${side}">
    <header><h2 id="history-${side}">${full(date)}</h2>
      <p>${partial && isCount(total) && html`<span class="history-partial">Partial record</span> `}${figures || (isCount(total) ? '' : 'Not available')}${partial && total > 0 && '. Some reports may be missing.'}</p></header>
    ${rows.length
      ? html`<ol role="list">${rows.map((row, i) => development(row, i, { ...options, date, questions: questionsFor(rows) }))}</ol>`
      : html`<p class="history-empty">${emptyText(own)}</p>`}
  </section>`;
}

/* ---------- Comparison ---------- */

const difference = (value, before) => (value === before ? 'no change' : value > before ? `${value - before} more` : `${before - value} fewer`);

function comparison({ primary, secondary, comparable, topics, note }) {
  if (!primary || !secondary) return '';
  const safe = comparable === true && isCount(primary.total) && isCount(secondary.total);
  const [a, b] = [short(primary.date), short(secondary.date)];
  const line = (name, x, y) => html`<tr><th scope="row">${name}</th><td>${isCount(x) ? x : unknown}</td><td>${isCount(y) ? y : unknown}</td>${safe && html`<td>${isCount(x) && isCount(y) ? difference(x, y) : unknown}</td>`}</tr>`;
  // A partial day without a match is not a zero.
  const total = (own) => (own.partial && own.total === 0 ? null : own.total);
  return html`<section class="history-topics" aria-labelledby="history-topics"><h2 id="history-topics">Subjects on both days</h2>
    <table><thead><tr><th scope="col">Subject</th><th scope="col">${a}</th><th scope="col">${b}</th>${safe && html`<th scope="col">${a} against ${b}</th>`}</tr></thead>
      <tbody>${line('All matching stories', total(primary), total(secondary))}${(Array.isArray(topics) ? topics : []).slice(0, 8).map((topic) => line(topic.name, topic.primary, topic.secondary))}</tbody></table>
    <p class="fine">${safe ? '' : 'These two days cannot be compared safely, so no differences are given. '}The table counts stories that are still held. It does not count events, and a difference does not show that a situation grew or eased.</p>
    ${note && html`<p class="fine">${note}</p>`}
  </section>`;
}

/* ---------- Page ---------- */

/** The parts of the page, for paint() in redraw.js. `requested` holds the two dates of the address as they were typed. */
export function historyParts({
  data, mode, now = Date.now(), sources = [], error = null, message = '', loading = false, refreshing = false, requested = [],
  disclosed = new Set(), save = nothing, credit = nothing,
}) {
  const isLive = mode === 'live';
  const held = isLive && !loading && data?.primary && data.secondary ? data : null;
  const first = new Set(shortlist(held?.primary.rows).map((row) => row.story.id));
  const options = { disclosed, save, credit };
  return {
    head: html`<div class="daily-head"><h1 tabindex="-1">Briefing Archive</h1>${briefingTabs('archive')}</div>
      <p class="history-intro">The last seven completed days, each from midnight to midnight UTC. Editions are rebuilt now from the reports that Meridian still holds, in their latest available wording. They are not saved copies of earlier briefings.</p>`,
    status: isLive ? status({ isLive, sources, error, message, loading, refreshing, now, rows: shortlist(held?.primary.rows) })
      : html`<div class="daily-status is-demo"><p><strong>Live only.</strong> Demo stories are invented, so there are no past editions to show.
        <button type="button" data-action="mode" data-mode="live">Switch to Live</button></p></div>`,
    picker: picker(held, requested),
    editions: held && html`<div class="history-editions">${edition(held.primary, 'primary', { ...options, repeated: new Set() })}${edition(held.secondary, 'secondary', { ...options, repeated: first })}</div>`,
    topics: held && comparison(held),
    foot: held && html`<div class="daily-foot"><p>Reports are screened for wording about conflict, emerging risks or diplomacy, and ranked automatically. A match can be wrong, being selected is not verification, and publishers can change a headline later. “Why it matters” and “What to watch” are general background, not forecasts and not from the publishers.</p></div>`,
  };
}
