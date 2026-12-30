// Markup for Your briefing. It only draws what personal.js selects, and the page script passes that in.
import { count, day, evidencePanel, reports, storyKey, storySources } from '../intelligence/briefing-view.js';
import { archiveGap, briefingTabs, status } from '../intelligence/daily-view.js';
import { isCurrent } from '../intelligence/view.js';
import { clock, timeAgo } from '../lib/events.js';
import { html, raw } from '../lib/html.js';

const LIMIT = 5; // Per list. The others open on request.
const DAY = 24 * 3600e3;
const SEVERITY = { high: 'High', medium: 'Medium', low: 'Low' };
const nothing = () => '';
const moment = (at) => `${day(at)}, ${clock(at)}`;
const manage = (label) => html`<button type="button" class="personal-manage" data-action="watch-manage" aria-haspopup="dialog">${label}</button>`;
const ELSEWHERE = html`<a href="#/briefings">Daily briefing</a> and <a href="#/briefings/all">All headlines</a> cover every subject.`;

function interestsPart(interests) {
  if (!interests) {
    return html`<div class="daily-empty"><p>Choose the countries or subjects you follow, and this page will show matching Live reports from the last 24 hours.</p>
      <p>${manage('Choose interests')} They are the same as in your Watchlist and stay in this browser unless you turn on background alerts.</p><p>${ELSEWHERE}</p></div>`;
  }
  const { countries, subjects } = interests;
  const both = countries.length > 0 && subjects.length > 0;
  return html`<div class="personal-interests"><p>Following <strong>${[...countries, ...subjects].join(', ')}</strong>.${both && ' A story must match one of the countries and one of the subjects.'}</p> ${manage('Manage interests')}</div>`;
}

function visitText(visit, now) {
  if (visit?.status === 'returning') {
    const from = now - DAY;
    return `Your last visit to this briefing was ${moment(visit.previous)}.${visit.previous < from ? ` Stories from between then and ${moment(from)} are not shown.` : ''}`;
  }
  if (visit?.status === 'first') return 'First visit to this briefing in this browser. Next time, new stories will be set apart.';
  if (visit?.status === 'unavailable') return 'This browser does not let Meridian remember your visits, so new stories cannot be set apart.';
  return 'Your last visit is compared when a live source answers.';
}

/** A zero is shown only if the record of its period is complete. */
function overview({ data, returning, observed, dayComplete, visitComplete }) {
  if (!observed) return '';
  const fresh = data.changed.filter((row) => row.change === 'new').length;
  const more = data.changed.length - fresh;
  const figure = (value, one, many) => html`<li><strong>${value}</strong> ${value === 1 ? one : many}</li>`;
  const figures = [
    (data.total > 0 || dayComplete) && figure(data.total, 'story matches your interests', 'stories match your interests'),
    (data.publishers > 0 || dayComplete) && figure(data.publishers, 'news publisher', 'news publishers'),
    returning && (fresh > 0 || visitComplete) && figure(fresh, 'new story', 'new stories'),
    returning && more > 0 && figure(more, 'story with new reports', 'stories with new reports'),
  ].filter(Boolean);
  return figures.length > 0 && html`<ul class="daily-overview" aria-label="Matching coverage in the last 24 hours">${figures}</ul>`;
}

/** What the reader should know about a story's novelty. */
function cue({ change, added }) {
  if (change === 'new') return html`<strong class="intel-new">New</strong>`;
  if (change === 'more') return html`<strong class="intel-new">${added === 1 ? '1 new report' : `${added} new reports`}</strong><span>Known story</span>`;
  return change === 'again' && html`<span>Published again since your last visit</span>`;
}

function storyItem(row, { now, disclosed, save, credit, archive }) {
  const { story, at, reasons, evidence } = row;
  const key = storyKey(story);
  return html`<li class="personal-story">
    <div class="daily-meta"><p>${cue(row)}
      ${Number.isFinite(at) && html`<span><time data-time="${at}" datetime="${new Date(at).toISOString()}" title="${moment(at)}">${timeAgo(at, now)}</time>, ${moment(at)}</span>`}
      ${SEVERITY[story.severity] && html`<span>${SEVERITY[story.severity]} severity (estimated)</span>`}
      ${reasons?.length > 0 && html`<span class="personal-reason">Matches <b>${reasons.join(', ')}</b></span>`}</p>${save(story)}</div>
    <div class="daily-account"><h3><a href="#/story/${story.id}">${story.title}</a></h3>
      ${story.summary && html`<p class="daily-summary">${story.summary}</p>`}
      <div class="daily-sources"><span>Reported by</span><ul class="intel-original" aria-label="Original reports">${storySources(story, `personal-${key}`)}</ul>${credit(story)}</div>
      ${archive(story)}
      ${evidencePanel(evidence, { story, place: 'personal', disclosed })}</div>
  </li>`;
}

function list(rows, name, options) {
  const id = `personal-more-${name}`;
  const items = (part) => html`<ol class="personal-list" role="list">${part.map((row) => storyItem(row, options))}</ol>`;
  return html`${items(rows.slice(0, LIMIT))}
    ${rows.length > LIMIT && html`<details class="personal-more" data-disclosure="${id}"${options.disclosed.has(id) ? raw(' open') : ''}>
      <summary data-id="${id}">${count(rows.length - LIMIT, 'more story', 'more stories')}</summary>${items(rows.slice(LIMIT))}</details>`}`;
}

const GAP = ', but the archive does not cover all of that time, so there may have been some.';

/** Nothing new is a finding only if sources answered and the archive covers the time since the visit. */
function quietText({ error, sources, visitGap }) {
  if (error || !sources.some(isCurrent)) return 'The latest check failed, so Meridian cannot say whether there is anything new.';
  return `Nothing new on your interests ${visitGap ? 'is held ' : ''}since your last visit${sources.every(isCurrent) ? '' : ' from the sources that answered'}${visitGap ? GAP : '.'}`;
}

function storiesPart(options) {
  const { data, loading, returning, observed, sources, dayGap } = options;
  if (loading) return '';
  const { changed, known } = data;
  if (!observed) return html`<div class="daily-empty"><p>Until a source answers, this briefing cannot say whether there are matching stories.</p></div>`;
  if (!changed.length && !known.length) {
    return html`<div class="daily-empty"><p>No report ${dayGap && 'held '}from the last 24 hours${sources.every(isCurrent) ? '' : ' from the sources that answered'} matches your interests${dayGap ? GAP : '.'}</p>
      <p>${manage('Change interests')} ${ELSEWHERE}</p></div>`;
  }
  const section = (name, title, body) => html`<section class="personal-part" aria-labelledby="personal-${name}"><h2 id="personal-${name}">${title}</h2>${body}</section>`;
  if (!returning) return section('known', 'In the last 24 hours', list(known, 'known', options));
  return html`${section('changed', 'New since your last visit', changed.length ? list(changed, 'changed', options) : html`<p class="personal-quiet">${quietText(options)}</p>`)}
    ${known.length > 0 && section('known', 'Published before your last visit', list(known, 'known', options))}`;
}

/** The parts of the page, for paint() in redraw.js. The options are those of dailyParts, with `visit` from visits.js. */
export function personalParts({
  data, visit = null, mode, now = Date.now(), sources = [], error = null, message = '', loading = false, refreshing = false,
  disclosed = new Set(), save = nothing, credit = nothing, archive = nothing, archiveState = null,
}) {
  const interests = data?.interests ?? null;
  const active = interests !== null && mode === 'live';
  const rows = active ? [...data.changed, ...data.known] : [];
  const observed = active && !loading && (rows.length > 0 || (!error && sources.some(isCurrent)));
  const returning = visit?.status === 'returning';
  const answered = !error && sources.every(isCurrent);
  const dayGap = archiveGap(archiveState, { sources, now }) !== null;
  // Only the time since the visit matters for what is new, and never more than the 24 hours shown.
  const visitGap = returning && archiveGap(archiveState, { sources, now, from: Math.max(visit.previous, now - DAY) }) !== null;
  const options = {
    data, now, sources, error, loading, disclosed, save, credit, archive, observed,
    returning, dayGap, visitGap, dayComplete: answered && !dayGap, visitComplete: answered && !visitGap,
  };
  return {
    head: html`<div class="daily-head"><h1 tabindex="-1">Your briefing</h1>${briefingTabs('personal')}</div>`,
    interests: interestsPart(interests),
    visit: active && html`<p class="daily-dateline"><span>Last 24 hours, ${moment(now - DAY)} to ${moment(now)}, your local time</span><span class="personal-visit">${visitText(visit, now)}</span></p>`,
    status: interests !== null && (active
      ? status({ isLive: true, sources, error, message, loading, refreshing, now, rows, archiveState })
      : html`<div class="daily-status is-demo"><p>Your briefing uses Live reports only. <button type="button" data-action="mode" data-mode="live">Switch to Live</button></p></div>`),
    overview: active && overview(options),
    stories: active && storiesPart(options),
    foot: rows.length > 0 && html`<div class="daily-foot"><p>Stories are matched to your interests by words in the headlines and summaries of all their reports, so a match can be wrong. “New” goes by the publication time and by the pages Meridian held at your last visit. A report that reached its feed late can count as published before it. A visit lasts until this page is reloaded or closed.</p>
      <p>${ELSEWHERE}</p></div>`,
  };
}
