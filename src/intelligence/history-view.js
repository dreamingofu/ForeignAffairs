// Markup for the Briefing Archive: two completed days side by side, and one subject through all seven. It only draws what history.js rebuilds from the reports still held.
import { html, raw } from '../lib/html.js';
import { count, evidencePanel, storyKey, storySources } from './briefing-view.js';
import { analysis, briefingTabs, LANES, questionsFor, selection, shortlist, status } from './daily-view.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SUBJECT_STORIES = 3; // Shown per day of a timeline. The rest open below them.
const nothing = () => '';
const isCount = (value) => typeof value === 'number' && Number.isFinite(value);

/** Editions are UTC days, so their names must not shift with the reader's time zone. */
const inUtc = (date, options) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
const short = (date) => inUtc(date, { day: 'numeric', month: 'short' });
const full = (date) => inUtc(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const utcClock = (at) => `${new Date(at).toISOString().slice(11, 16)} UTC`;
const unknown = html`<span aria-hidden="true">–</span><span class="sr-only"> Not available</span>`;

/** What is held of a day, in words. A partial day without a match is not a zero. */
const amount = (total, partial) => (!isCount(total) ? unknown : !partial ? total : total > 0 ? `At least ${total}` : 'None kept, partial record');

/** The address holds both dates and the subject, so links, Back and a reload need nothing else. */
export const archivePath = (day, compare, subject) => `#/briefings/archive/${day}/${compare}${subject ? `/${subject}` : ''}`;
export const editionNames = ({ primary, secondary }) => `${short(primary.date)} and ${short(secondary.date)}`;

/** The dates in an address. Anything but a real calendar date counts as absent. */
export function readDates([day, compare]) {
  const real = (value) => (DATE.test(value ?? '') && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value) ? value : undefined);
  return { day: real(day), compare: real(compare) };
}

/**
 * What takes focus when other dates or another subject replace those on screen. `pressed` is the link that was used and
 * `origin` the one that last led to another part of the page, so Back returns to it. `active` is the focused choice, if any.
 */
export function nextFocus({ address, pressed, origin, active }) {
  if (pressed?.to === address) return pressed.target ? { target: pressed.target } : { id: pressed.id };
  if (origin?.from === address) return { id: origin.id, top: origin.top };
  return active ? { id: active } : {};
}

/* ---------- Dates and subjects ---------- */

/** Links, so that Back, deep links and the keyboard need nothing extra. Choosing the other edition's day swaps the two. */
function dayRow(side, label, { days, primary, secondary, timeline }) {
  const own = side === 'primary' ? primary.date : secondary.date;
  const other = side === 'primary' ? secondary.date : primary.date;
  return html`<div class="history-days" role="group" aria-label="${label}"><span class="history-side" aria-hidden="true">${label}</span>
    <ul>${days.map(({ date, total, partial }) => {
      const kept = date === other ? own : other;
      return html`<li><a href="${side === 'primary' ? archivePath(date, kept, timeline?.id) : archivePath(kept, date, timeline?.id)}" data-id="${side}-${date}" ${date === own ? raw('aria-current="true"') : ''}>
        <strong>${inUtc(date, { weekday: 'short' })} ${short(date)}</strong> <span>${isCount(total) && partial ? html`<span aria-hidden="true">${total}+</span><span class="sr-only"> ${total > 0 ? `At least ${total}, partial record` : amount(total, true)}</span>` : amount(total)}</span></a></li>`;
    })}</ul></div>`;
}

function subjectRow({ subjects, timeline, primary, secondary }) {
  if (!Array.isArray(subjects) || !subjects.length) return '';
  const option = (id, label, total) => html`<li><a href="${archivePath(primary.date, secondary.date, id)}" data-id="subject-${id || 'all'}" ${(timeline?.id ?? '') === id ? raw('aria-current="true"') : ''}><strong>${label}</strong>${isCount(total) && html` <span>${total}</span>`}</a></li>`;
  return html`<div class="history-days history-subjects" role="group" aria-label="Subject over seven days"><span class="history-side" aria-hidden="true">Subject</span>
    <ul>${option('', 'No timeline')}${subjects.map(({ id, name, total }) => option(id, name, total))}</ul></div>`;
}

function picker(data, requested) {
  if (!data?.primary || !data.secondary) return '';
  const [day, compare, subject] = requested;
  const changed = (day && day !== data.primary.date) || (compare && compare !== data.secondary.date);
  return html`<nav class="history-picker" aria-label="Archive dates and subjects">
      ${dayRow('primary', 'Edition', data)}${dayRow('secondary', 'Compare with', data)}${subjectRow(data)}
    </nav>
    ${changed && html`<p class="history-note is-changed">The dates in the address are not available as a pair. Showing ${editionNames(data)} instead.</p>`}
    ${subject && !data.timeline && html`<p class="history-note is-changed">The subject in the address is not known, so no timeline is shown.${data.subjects?.length > 0 && ' Choose one above.'}</p>`}
    <p class="history-note">The number beside each day counts the matching stories on all subjects that are still held${data.timeline && `, not only those on ${data.timeline.name}`}. A plus sign marks a partial record, so there may have been more.${data.subjects?.length > 0 && ' The number beside a subject adds up its stories from all seven days. A story reported on two days counts on both.'}</p>`;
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

/* ---------- One subject over seven days ---------- */

function subjectStory(row, date, disclosed) {
  const { story, at, place, evidence } = row;
  const key = `${date}-${storyKey(story)}`;
  return html`<li><h4><a href="#/story/${story.id}" data-id="subject-story-${key}">${story.title}</a></h4>
    <div class="daily-sources">${isCount(at) && html`<time datetime="${new Date(at).toISOString()}">${utcClock(at)}</time>`}${place && html`<span>${place}${story.place?.basis === 'reported' ? '' : ' (estimated)'}</span>`}
      <span>Reported by</span><ul class="intel-original" aria-label="Original reports">${storySources(story, `subject-source-${key}`)}</ul></div>
    ${evidencePanel(evidence, { story, place: `subject-${date}`, disclosed })}</li>`;
}

/** The same four states as an edition: counted, partial, a true zero, or nothing known. */
function subjectState({ total, partial, gap }) {
  if (!isCount(total)) return { label: 'Not available', text: 'No usable record of this day is held. That does not mean that nothing was reported.' };
  const why = gap ? `, because ${gap}` : '';
  if (partial && total === 0) return { label: 'None kept', text: `The record is incomplete${why}, so there may have been some.` };
  if (partial) return { label: `At least ${count(total, 'story', 'stories')}`, text: `Other reports may be missing${why}.` };
  return { label: count(total, 'story', 'stories'), text: total === 0 && 'None of the retained reports from this day matched this subject.' };
}

function subjectDay(day, i, { days, id, primary, secondary, disclosed }) {
  const { date, total, partial } = day;
  const rows = Array.isArray(day.rows) ? day.rows : [];
  const { label, text } = subjectState(day);
  const known = isCount(total);
  const neighbour = (days[i + 1] ?? days[i - 1])?.date;
  const more = `subject-more-${id}-${date}`;
  const list = (part) => html`<ol class="subject-stories" role="list">${part.map((row) => subjectStory(row, date, disclosed))}</ol>`;
  return html`<li class="subject-day${!known ? ' is-unknown' : partial ? ' is-partial' : ''}">
    <div class="subject-date"><h3>${inUtc(date, { weekday: 'short' })} ${short(date)}</h3>
      <p><strong>${label}</strong>${known && partial && html` <span class="history-partial">Partial record</span>`}</p>
      ${neighbour && html`<p><a class="subject-pair" href="${archivePath(date, neighbour, id)}" data-id="pair-${date}" data-target="history-topics" ${date === primary.date && neighbour === secondary.date ? raw('aria-current="true"') : ''}>Compare <span class="sr-only">${short(date)} </span>with ${short(neighbour)}</a></p>`}</div>
    <div class="subject-account">${text && html`<p class="subject-gap">${text}</p>`}
      ${rows.length > 0 && list(rows.slice(0, SUBJECT_STORIES))}
      ${rows.length > SUBJECT_STORIES && html`<details class="subject-more" data-disclosure="${more}"${disclosed.has(more) ? raw(' open') : ''}>
        <summary data-id="${more}">${count(rows.length - SUBJECT_STORIES, 'more story', 'more stories')}</summary>${list(rows.slice(SUBJECT_STORIES))}</details>`}</div>
  </li>`;
}

/** Counts per day and what they rest on. Days are never set against each other here, because any of them can have gaps. */
function subjectTimeline({ timeline, primary, secondary }, { disclosed }) {
  if (!timeline) return '';
  const { id, name, days } = timeline;
  const total = days.reduce((sum, day) => sum + (day.total ?? 0), 0);
  const partial = days.filter((day) => isCount(day.total) && day.partial).length;
  const missing = days.filter((day) => !isCount(day.total)).length;
  return html`<section class="history-subject" aria-labelledby="history-subject">
    <header><h2 id="history-subject" tabindex="-1">${name}, day by day</h2>
      <p>${count(total, 'matching story is', 'matching stories are')} still held from these seven days.${partial > 0 && ` ${count(partial, 'day has', 'days have')} a partial record.`}${missing > 0 && ` ${count(missing, 'day is', 'days are')} not available.`}
        These are stories, not events, so a day with more of them does not show that a situation grew or eased.</p></header>
    <ol class="subject-days" role="list">${days.map((day, i) => subjectDay(day, i, { days, id, primary, secondary, disclosed }))}</ol>
  </section>`;
}

/* ---------- Comparison ---------- */

const difference = (value, before) => (value === before ? 'no change' : value > before ? `${value - before} more` : `${before - value} fewer`);

function comparison({ primary, secondary, comparable, topics, note, subjects, timeline }) {
  if (!primary || !secondary) return '';
  const safe = comparable === true && isCount(primary.total) && isCount(secondary.total);
  const [a, b] = [short(primary.date), short(secondary.date)];
  const line = (name, x, y, label = name) => html`<tr${name === timeline?.name ? raw(' class="is-chosen"') : ''}><th scope="row">${label}</th><td>${amount(x, primary.partial)}</td><td>${amount(y, secondary.partial)}</td>${safe && html`<td>${isCount(x) && isCount(y) ? difference(x, y) : unknown}</td>`}</tr>`;
  const ids = new Map((Array.isArray(subjects) ? subjects : []).map((subject) => [subject.name, subject.id]));
  const linked = (name) => (ids.has(name) ? html`<a href="${archivePath(primary.date, secondary.date, ids.get(name))}" data-id="topic-${ids.get(name)}" data-target="history-subject" ${name === timeline?.name ? raw('aria-current="true"') : ''}>${name}</a>` : name);
  return html`<section class="history-topics" aria-labelledby="history-topics"><h2 id="history-topics" tabindex="-1">Subjects on both days</h2>
    <table><thead><tr><th scope="col">Subject</th><th scope="col">${a}</th><th scope="col">${b}</th>${safe && html`<th scope="col">${a} against ${b}</th>`}</tr></thead>
      <tbody>${line('All matching stories', primary.total, secondary.total)}${(Array.isArray(topics) ? topics : []).slice(0, 9).map((topic) => line(topic.name, topic.primary, topic.secondary, linked(topic.name)))}</tbody></table>
    <p class="fine">${safe ? '' : 'These two days cannot be compared safely, so no differences are given. '}The table counts stories that are still held. It does not count events, and a difference does not show that a situation grew or eased.</p>
    ${note && html`<p class="fine">${note}</p>`}
  </section>`;
}

/* ---------- Page ---------- */

/** The parts of the page, for paint() in redraw.js. `requested` holds the dates and the subject of the address as they were typed. */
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
    subject: held && subjectTimeline(held, options),
    editions: held && html`<div class="history-editions">${edition(held.primary, 'primary', { ...options, repeated: new Set() })}${edition(held.secondary, 'secondary', { ...options, repeated: first })}</div>`,
    topics: held && comparison(held),
    foot: held && html`<div class="daily-foot"><p>Reports are screened for wording about conflict, emerging risks or diplomacy, and ranked automatically. A match can be wrong, being selected is not verification, and publishers can change a headline later. “Why it matters” and “What to watch” are general background, not forecasts and not from the publishers.</p></div>`,
  };
}
