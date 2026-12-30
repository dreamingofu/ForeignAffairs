// Markup for the Daily Intelligence Briefing. It only draws what daily.js selects, and the page script passes that in.
import { sourceName } from '../data/sources.js';
import { clock, timeAgo } from '../lib/events.js';
import { html, raw } from '../lib/html.js';
import { count, day, evidencePanel, storyKey, storySources } from './briefing-view.js';
import { isCurrent, lastSuccessfulCheck } from './view.js';

const LIMIT = 5;
const DAY = 24 * 3600e3;
export const LANES = { conflict: 'Conflict', risk: 'Emerging risks', diplomacy: 'Diplomacy' };
const SEVERITY = { high: 'High', medium: 'Medium', low: 'Low' };
const inWords = new Intl.ListFormat('en-GB');
const nothing = () => '';
const ALL = html`<a href="#/briefings/all">All headlines</a>`;

/** The pages of Briefings. `current` is "daily", "personal", "all" or "archive". */
export function briefingTabs(current) {
  const tab = (id, href, label) => html`<a href="${href}" ${id === current ? raw('aria-current="page"') : ''}>${label}</a>`;
  return html`<nav class="daily-tabs" aria-label="Briefings">${tab('daily', '#/briefings', 'Daily briefing')}${tab('personal', '#/briefings/personal', 'Your briefing')}${tab('all', '#/briefings/all', 'All headlines')}${tab('archive', '#/briefings/archive', 'Archive')}</nav>`;
}

/** Each story once, whatever headline its group has, and never more than the page is made for. */
export function shortlist(rows) {
  const seen = new Set();
  return (Array.isArray(rows) ? rows : []).filter((row) => {
    if (!row?.story?.id) return false;
    const key = storyKey(row.story);
    return !seen.has(key) && seen.add(key);
  }).slice(0, LIMIT);
}

const moment = (at) => `${day(at)}, ${clock(at)}`;

function dateline({ isLive, now }) {
  const from = now - DAY;
  const date = new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return html`<p class="daily-dateline"><strong>${date}</strong>${isLive
    ? html`<span>Last 24 hours, ${moment(from)} to ${moment(now)}, your local time</span>`
    : html`<span>Example edition</span>`}</p>`;
}

/** Reports that have left the feeds come only from the archive. Null if it reaches back to `from`, or while nothing is known about it. */
export function archiveGap(archive, { sources, now, from = now - DAY }) {
  if (!archive) return null;
  if (archive.error) return { failed: true, text: 'The archive could not be read fully.' };
  if (!archive.supported) return sources.length ? { failed: true, text: 'No archive is available.' } : null;
  return archive.since === null || archive.since > from ? { failed: false, text: 'The archive does not reach back 24 hours yet.' } : null;
}

/** What the reader can rely on now. The full state of each source is on the page of all headlines. */
export function status({ isLive, sources, error, message, loading, refreshing, now, rows, archiveState }) {
  if (!isLive) {
    return html`<div class="daily-status is-demo"><p><strong>Example briefing.</strong> These stories are invented to show how the page works. They are not news.
      <button type="button" data-action="mode" data-mode="live">Switch to Live</button></p></div>`;
  }
  const missing = sources.filter((s) => !isCurrent(s));
  const checkedAt = lastSuccessfulCheck(sources);
  const allMissing = missing.length > 0 && missing.length === sources.length;
  const gap = loading ? null : archiveGap(archiveState, { sources, now });
  // The shared message goes by request errors. A stale source can have none, and would then read as an update.
  const text = error || !missing.length || checkedAt === null ? message
    : allMissing ? 'None of the sources could be refreshed. Meridian will keep trying.'
      : `${missing.length} of ${sources.length} sources could not be refreshed. Reports from ${inWords.format(missing.map((s) => sourceName(s.id)))} may be missing here.`;
  return html`<div class="daily-status ${error || missing.length || gap?.failed ? 'problem' : ''}">
    <p><span>${text}</span> <button type="button" data-action="refresh" ${refreshing ? raw('aria-disabled="true"') : ''}>${refreshing ? 'Refreshing…' : 'Refresh'}</button></p>
    ${(error || allMissing) && checkedAt !== null && html`<p>Last successful check ${day(checkedAt) === day(now) ? clock(checkedAt) : moment(checkedAt)}.${rows.length > 0 && ' This briefing may be out of date.'}</p>`}
    ${gap && html`<p>${gap.text} Earlier headlines may be absent here.</p>`}
  </div>`;
}

/** The total counts stories that passed the screen for the three lanes. It is not the number of headlines. */
function overview({ isLive, data, rows, observed, error }) {
  if (!isLive) {
    return Number.isFinite(data?.total) && html`<ul class="daily-overview" aria-label="Overview"><li><strong>${rows.length}</strong> of ${data.total} illustrative stories</li></ul>`;
  }
  if (!observed) return html`<p class="daily-overview daily-none">Coverage numbers <span>Not available</span></p>`;
  const figure = (value, one, many) => Number.isFinite(value) && html`<li><strong>${value}</strong> ${value === 1 ? one : many}</li>`;
  const lanes = Object.entries(LANES)
    .map(([key, label]) => [label, rows.filter((row) => row.lane === key).length])
    .filter(([, n]) => n > 0).map(([label, n]) => `${label} ${n}`);
  return html`<ul class="daily-overview" aria-label="Matching coverage in the last 24 hours">
    ${figure(data.total, 'story matched on conflict, risk or diplomacy', 'stories matched on conflict, risk or diplomacy')}
    ${figure(data.publishers, 'news publisher', 'news publishers')}
    ${figure(data.official, 'official source', 'official sources')}
    ${rows.length > 0 && html`<li><strong>${rows.length}</strong> selected ${lanes.length > 0 && html`<span>${lanes.join(', ')}</span>`}</li>`}
    ${error && html`<li>From the last successful check</li>`}
  </ul>`;
}

/* ---------- What to follow when no general point fits ---------- */

// Questions only. They name what would settle or add to a report, and assume neither that it is right nor what follows.
const CONFLICTS = [
  [/opposing claims/i, 'Do later reports show which of the opposing accounts the evidence supports?'],
  [/disputed/i, 'Does anyone other than the parties involved publish evidence for or against the disputed claim?'],
  [/death counts differ/i, 'Do later reports agree on the number of deaths, and do they say who counted?'],
  [/injury counts differ/i, 'Do later reports agree on the number of injured, and do they say who counted?'],
];
/** The wording of the reasons in signals.js. The first match counts, so narrow subjects stand before wide ones. */
const SIGNALS = [
  [/warns against escalation/, 'Do the parties named answer the warning, and does any of them announce a change?'],
  [/warns of a .*threat/, 'Does the source of the warning publish what it is based on?'],
  [/deployment/, 'Do other sources confirm the size, place and stated purpose of the deployment or movement?'],
  [/shipping|naval/, 'Do shipping companies, ports or maritime authorities report a change in traffic?'],
  [/airspace/, 'Do the governments involved give matching accounts of the incident?'],
  [/nuclear/, 'Do inspectors say what they were able to see?'],
  [/infrastructure|cyber/, 'Do operators or investigators publish a cause?'],
  [/sanctions/, 'Is there a published legal text that says who is covered and from what date?'],
  [/ceasefire|truce/, 'Do all sides describe the same terms, and is anyone named to monitor them?'],
  [/Security Council/, 'Is a draft text, a vote or a statement by the Council published?'],
  [/treaty|agreement/, 'Is the text published, and do all parties describe it in the same way?'],
  [/restored ties|reopened/, 'Do both sides confirm the step, and is a date given?'],
  [/rupture|closure/, 'Do the governments involved confirm the step and state their conditions?'],
  [/appeal for restraint/, 'Do the parties named respond to the appeal?'],
  [/diplomatic response/, 'Do the other governments involved reply?'],
  [/talks/, 'Do all parties confirm the talks, and is a joint statement or a next date published?'],
  [/strike|shelling|offensive|clashes|armed action/, 'Do independent accounts confirm where this happened and who was affected?'],
];

const sourceQuestion = ({ publishers, repeated, label = '' }) => {
  if (!publishers) return 'Does a news publisher report this separately from the official account?';
  if (publishers === 1) return 'Does a second publisher report this from sources of its own?';
  if (repeated || /repeated|shared/i.test(label)) return 'Does any publisher add reporting of its own to the shared text?';
  return 'Do later reports add named sources or documents?';
};

/**
 * One question for a story without a general point, or null when there is no source to ask about. Conflicting accounts
 * come first, then the subject, then the state of the sources. Questions in `asked` give way to the next kind.
 */
export function followUp({ reason, evidence }, asked = new Set()) {
  if (!evidence || !(evidence.publishers + evidence.official > 0)) return null;
  const find = (rules, text) => rules.find(([words]) => words.test(text))?.[1];
  const conflict = find(CONFLICTS, [...(evidence.warnings ?? []), reason].join(' '));
  if (conflict) return conflict;
  const questions = [find(SIGNALS, reason ?? ''), sourceQuestion(evidence)].filter(Boolean);
  return questions.find((question) => !asked.has(question)) ?? questions[0];
}

/** The questions of an edition, by row. Rows with a point of their own need none. */
export function questionsFor(rows) {
  const questions = new Map();
  for (const row of rows) if (!row.point?.text) questions.set(row, followUp(row, new Set(questions.values())));
  return questions;
}

/** General background, kept in a box of its own so that it is not read as part of the report. */
export function analysis(point, question) {
  if (!point?.text && !question) return '';
  const watch = point?.text ? point.watch : question;
  return html`<div class="daily-analysis" role="group" aria-label="General analysis by Meridian">
    <p class="daily-by">General analysis by Meridian</p>
    <dl>${point?.text && html`<div><dt>Why it matters</dt><dd>${point.text}</dd></div>`}
      ${watch && html`<div class="daily-watch"><dt>What to watch</dt><dd>${watch}</dd></div>`}</dl>
    ${point?.text && point.word && html`<p class="fine">Because the ${point.from || 'report'} says “${point.word}”.</p>`}
  </div>`;
}

/** The reasons of signals.js start with "Headline" or "Summary". Any other reason is shown as it is. */
export function selection(reason) {
  const [, from, rest] = reason.match(/^(Headline|Summary) (.+?)\.?$/) ?? [];
  if (from) return `Selected because the ${from.toLowerCase()} ${rest}.`;
  return /[.!?]$/.test(reason) ? reason : `${reason}.`;
}

function development(row, index, { isLive, now, disclosed, save, credit, archive, questions }) {
  const { story, at, place, reason, point, evidence } = row;
  const key = storyKey(story);
  const lead = index === 0;
  const title = html`<a href="#/story/${story.id}">${story.title}</a>`;
  const [caution] = Array.isArray(evidence?.warnings) ? evidence.warnings : [];
  const about = isLive && story.place?.basis !== 'reported' ? ' (estimated)' : '';
  return html`<article class="daily-story ${lead ? 'is-lead' : ''}">
    <div class="daily-account">
      <div class="daily-meta"><p>
        <strong class="${LANES[row.lane] ? `is-${row.lane}` : ''}">${LANES[row.lane] ?? (isLive ? 'Other' : 'Illustrative')}</strong>
        ${place && html`<span>${place}${about}</span>`}
        ${Number.isFinite(at) && html`<span><time data-time="${at}" datetime="${new Date(at).toISOString()}" title="${moment(at)}">${timeAgo(at, now)}</time>${isLive && `, ${moment(at)}`}</span>`}
        ${isLive && SEVERITY[story.severity] && html`<span>${SEVERITY[story.severity]} severity (estimated)</span>`}
      </p>${save(story)}</div>
      ${lead ? html`<h2>${title}</h2>` : html`<h3>${title}</h3>`}
      ${story.summary && html`<p class="daily-summary">${story.summary}</p>`}
      ${isLive && html`<div class="daily-sources"><span>Reported by</span><ul class="intel-original" aria-label="Original reports">${storySources(story, `daily-${key}`)}</ul>${story.summary && credit(story)}</div>
        ${archive(story)}
        ${caution && html`<p class="daily-caution"><strong>Check</strong> ${caution}</p>`}
        ${evidencePanel(evidence, { story, place: 'daily', disclosed })}`}
      ${reason && html`<p class="fine daily-reason">${selection(reason)}</p>`}
    </div>
    ${analysis(point, questions.get(row))}
  </article>`;
}

function empty({ isLive, loading, data, sources, observed }) {
  if (loading) return '';
  const text = !isLive ? 'No example stories are available.'
    : !observed ? 'Until a source answers, this briefing cannot say whether there are matching stories.'
      : data.total > 0 ? `${count(data.total, 'matching story was', 'matching stories were')} published in the last 24 hours, but none was selected for this briefing.`
        : `No headline from the last 24 hours${sources.every(isCurrent) ? '' : ' from the sources that answered'} matched the screen for conflict, emerging risks or diplomacy.`;
  return html`<div class="daily-empty"><p>${text}</p><p>${ALL}${isLive && ' lists reports on every subject in the current feeds, dated or not.'}</p></div>`;
}

/**
 * The parts of the page, for paint() in redraw.js, so that a refresh touches only what changed.
 * `save`, `credit` and `archive` draw the page's own pieces for a story. `archiveState` is the result of takeArchive.
 */
export function dailyParts({
  data, mode, now = Date.now(), sources = [], error = null, message = '', loading = false, refreshing = false,
  disclosed = new Set(), save = nothing, credit = nothing, archive = nothing, archiveState = null,
}) {
  const isLive = mode === 'live';
  const rows = shortlist(data?.rows);
  // Zero is a finding only when the last check worked and a source is current. Stories kept from an earlier check still count.
  const observed = Boolean(data) && (rows.length > 0 || data.total > 0 || (!error && sources.some(isCurrent)));
  const questions = isLive ? questionsFor(rows) : new Map();
  const options = { isLive, data, rows, now, sources, error, message, loading, refreshing, observed, disclosed, save, credit, archive, archiveState, questions };
  const [lead, ...rest] = rows;
  return {
    head: html`<div class="daily-head"><h1 tabindex="-1">Daily Intelligence Briefing</h1>${briefingTabs('daily')}</div>`,
    date: dateline(options),
    status: status(options),
    overview: overview(options),
    stories: lead ? html`${development(lead, 0, options)}
      ${rest.length > 0 && html`<section class="daily-more" aria-labelledby="daily-more"><h2 id="daily-more">Also developing</h2>
        <ol start="2" role="list">${rest.map((row, i) => html`<li><span class="daily-rank" aria-hidden="true">${i + 2}</span>${development(row, i + 1, options)}</li>`)}</ol></section>`}` : empty(options),
    foot: (rows.length > 0 || (isLive && observed)) && html`<div class="daily-foot"><p>${isLive
      ? 'Dated reports from the last 24 hours are screened for wording about conflict, emerging risks or diplomacy, and the matches are ranked automatically. The numbers above count every match, not every headline. A match can be wrong, and being selected is not verification.'
      : 'In Live, stories are chosen automatically from publishers’ headlines. Being selected is not verification.'} “Why it matters” and “What to watch” are general background, not forecasts and not from the publishers.</p>
      <p>${ALL} · <a href="#/intelligence">Intelligence dashboard</a></p></div>`,
  };
}
