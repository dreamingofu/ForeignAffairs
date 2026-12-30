// Markup for "What changed" and for the evidence behind a story. It only draws what changes.js and evidence.js return.
import { byline, safeLink } from '../data/sources.js';
import { clock, timeAgo } from '../lib/events.js';
import { html, raw } from '../lib/html.js';
import { tiesLink } from './ties.js';

export const SHORT_LIST = 4;
const LANES = { conflict: 'Conflict', risk: 'Emerging risks', diplomacy: 'Diplomacy' };

export const count = (value, one, many) => `${value} ${value === 1 ? one : many}`;
export const reports = (value) => count(value, 'report', 'reports');
export const day = (at) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const list = (value) => (Array.isArray(value) ? value : []);
const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);
const pageKey = (href) => { const { origin, pathname } = new URL(href); return origin + pathname; };
const outside = (href, label, id) => html`<a href="${href}" target="_blank" rel="noopener noreferrer" ${id ? html`data-id="${id}"` : ''}>${label}</a>`;
const when = (at) => (Number.isFinite(at)
  ? html`<time data-time="${at}" datetime="${new Date(at).toISOString()}" title="${day(at)}, ${clock(at)}">${timeAgo(at, Date.now())}</time>`
  : 'time not given');

/** The first article of a group. It stays the same when newer coverage takes the headline, so open panels stay open. */
export function storyKey(story) {
  return [story, ...list(story.coverage)].reduce((first, item) => (
    item.publishedAt < first.publishedAt || (item.publishedAt === first.publishedAt && item.id < first.id) ? item : first)).id;
}

/** One entry per source, in order of coverage. Its link is the story's own where possible. */
export function storySources(story, id = '') {
  const bySource = new Map();
  for (const item of [story, ...list(story.coverage)]) {
    const href = safeLink(item.link, item.source);
    const entry = bySource.get(item.source) ?? { source: item.source, href, pages: new Set() };
    entry.href ??= href;
    if (href) entry.pages.add(pageKey(href));
    bySource.set(item.source, entry);
  }
  return [...bySource.values()].map(({ source, href, pages }) => html`<li>${href
    ? outside(href, byline(source), id)
    : byline(source)}${pages.size > 1 && `, ${reports(pages.size)}`}</li>`);
}

/* ---------- Evidence ---------- */

function account(item, id) {
  const href = safeLink(item.link, item.source);
  const flags = [...new Set([...list(item.flags), ...(item.repeated ? ['Repeated headline'] : [])])];
  return html`<li>
    ${href ? outside(href, item.title, id) : item.title}
    <span class="intel-account-meta">${byline(item.source)}, ${when(item.at)}</span>
    ${flags.length > 0 && html`<ul class="intel-cues" aria-label="Cues in this report">${flags.map((flag) => html`<li>${flag}</li>`)}</ul>`}
  </li>`;
}

/** The assessment is readable while closed. Opening it shows the reasons and each account. `place` keeps repeated stories apart. */
export function evidencePanel(assessment, { story, place, disclosed }) {
  if (!assessment) return '';
  const id = `evidence-${place}-${storyKey(story)}`;
  const warnings = list(assessment.warnings);
  const items = list(assessment.items);
  const group = (title, accounts) => accounts.length > 0 && html`<p class="intel-accounts-title">${title}</p>
    <ul class="intel-accounts">${accounts.map((item) => account(item, id))}</ul>`;
  return html`<details class="intel-evidence" data-disclosure="${id}"${disclosed.has(id) ? raw(' open') : ''}>
    <summary data-id="${id}"><span class="sr-only">Source assessment: </span><strong>${assessment.label}</strong>${assessment.repeated && !/repeat/i.test(assessment.label) && html`<span>Repeated headline</span>`}${warnings.length > 0 && html`<span class="intel-caution">${count(warnings.length, 'point', 'points')} to check</span>`}</summary>
    <div class="intel-evidence-body">
      <p>${assessment.summary}</p>
      ${warnings.length > 0 && html`<ul class="intel-warnings" aria-label="Points to check">${warnings.map((warning) => html`<li>${warning}</li>`)}</ul>`}
      ${group('Official accounts', items.filter((item) => item.official))}
      ${group('Publisher accounts', items.filter((item) => !item.official))}
      ${tiesLink(story, { id })}
    </div>
  </details>`;
}

/* ---------- What changed ---------- */

/** What the filters leave. The since-visit filter needs a known visit, so without one it is ignored. */
export function selectDevelopments(changes, visit, { scope = 'all', lane = '', topic = '' } = {}) {
  const entries = list(changes?.entries);
  const returning = visit?.status === 'returning';
  const onlyNew = returning && scope === 'new';
  const inLane = entries.filter((entry) => !lane || entry.lane === lane);
  const inTopic = (pool) => pool.filter((entry) => !topic || entry.topic === topic);
  const pool = inLane.filter((entry) => !onlyNew || entry.fresh);
  const topics = new Map(topic ? [[topic, 0]] : []);
  for (const entry of pool) if (entry.topic) topics.set(entry.topic, (topics.get(entry.topic) ?? 0) + 1);
  return {
    shown: inTopic(pool),
    fresh: returning ? inTopic(inLane).filter((entry) => entry.fresh).length : null,
    topics: [...topics].sort(([a, m], [b, n]) => n - m || a.localeCompare(b)),
    total: entries.length,
    onlyNew,
    filtered: Boolean(onlyNew || lane || topic),
  };
}

const difference = (value, before) => (value === before ? 'no change' : value > before ? `${value - before} more` : `${before - value} fewer`);

/** Current counts with the change from the window before. Each line also filters the list. */
function ledger({ data, changes, hours, lane }) {
  const previous = changes.reason ? null : changes.previous;
  const line = (key, label, value) => html`<li><button type="button" data-action="changes-lane" data-id="${key || 'all'}" aria-pressed="${String(lane === key)}">
    <span>${label}</span> <strong>${value}</strong> ${Number.isFinite(previous?.[key || 'total']) && html`<em>${difference(value, previous[key || 'total'])}</em>`}
  </button></li>`;
  return html`<ul class="intel-ledger" aria-label="Stories by lane, also a filter">
      ${line('', 'All coverage', data.total)}
      ${Object.entries(LANES).map(([key, label]) => line(key, label, list(data.lanes?.[key]).length))}
    </ul>
    ${previous
      ? html`<p class="intel-fine">Compared with the previous ${hours} hours. This counts stories, so a rise is not a sign of escalation.</p>`
      : html`<p class="intel-incomplete"><strong>Comparison incomplete</strong> ${sentence(changes.reason || `The previous ${hours} hours are not available`)}</p>`}`;
}

function visitNote(visit, { now, hours }) {
  if (visit?.status === 'returning') {
    const before = visit.previous < now - hours * 3600e3;
    return `Your last visit was ${day(visit.previous)}, ${clock(visit.previous)}.${before ? ` Everything in these ${hours} hours is newer.` : ''}`;
  }
  if (visit?.status === 'first') return 'First visit. Reopen this page in this browser to see what is new.';
  if (visit?.status === 'unavailable') return 'This browser does not let Meridian remember your visits, so new reports cannot be marked.';
  return 'Your last visit is compared when a live source answers.';
}

function relatedReports(entry, { links, disclosed }) {
  const related = list(entry.timeline);
  if (related.length < 2) return '';
  const id = `related-${storyKey(entry.row.story)}`;
  return html`<details class="intel-evidence" data-disclosure="${id}"${disclosed.has(id) ? raw(' open') : ''}>
    <summary data-id="${id}"><strong>Timeline</strong><span>${reports(related.length)} on this situation</span></summary>
    <ol class="intel-related">${related.map((item) => {
      const href = safeLink(links.get(item.id), item.source);
      const current = item.id === entry.row.story.id;
      return html`<li ${current ? raw('aria-current="true"') : ''}>
        <time datetime="${new Date(item.at).toISOString()}">${day(item.at)}, ${clock(item.at)}</time>
        <span><a href="#/story/${item.id}" data-id="${id}">${item.title}</a> <span class="intel-account-meta">${href ? outside(href, byline(item.source), id) : byline(item.source)}${current && ', listed above'}</span></span>
      </li>`;
    })}</ol>
  </details>`;
}

function development(entry, options) {
  const { row, topic, lane } = entry;
  const { story } = row;
  const key = storyKey(story);
  return html`<li class="intel-change ${LANES[lane] ? `is-${lane}` : ''}" data-change="${key}">
    <time class="intel-change-time" datetime="${new Date(row.at).toISOString()}">${clock(row.at)}</time>
    <div>
      <p class="intel-row-meta">${options.returning && entry.fresh && html`<strong class="intel-new">New</strong>`}<span>${LANES[lane] ?? 'Other'}</span>${topic && html`<span>${topic}</span>`}${row.place && html`<span>${row.place}</span>`}</p>
      <h4><a href="#/story/${story.id}" data-id="change-${key}">${story.title}</a></h4>
      <ul class="intel-original" aria-label="Original reports">${storySources(story, `change-${key}`)}</ul>
      ${evidencePanel(options.evidence.get(story.id), { story, place: 'change', disclosed: options.disclosed })}
      ${relatedReports(entry, options)}
    </div>
  </li>`;
}

/** Day headings are h3 and headlines h4: redraw.js finds the reader's place by h2 and h3 story links, and these repeat the lanes'. */
function timeline(entries, options) {
  const days = [];
  for (const entry of entries) {
    const name = day(entry.row.at);
    if (days.at(-1)?.name !== name) days.push({ name, entries: [] });
    days.at(-1).entries.push(entry);
  }
  return days.map(({ name, entries: own }) => html`<h3>${name === day(options.now) ? 'Today' : name}</h3>
    <ol class="intel-timeline">${own.map((entry) => development(entry, options))}</ol>`);
}

function toggles({ scope, topic }, view) {
  const option = (action, id, pressed, label, value) => html`<button type="button" data-action="${action}" data-id="${id}" aria-pressed="${String(pressed)}">${label}${value !== undefined && html` <b>${value}</b>`}</button>`;
  return html`<div class="intel-changes-tools">
    ${view.fresh !== null && html`<div class="intel-window" role="group" aria-label="Period">
      ${option('changes-scope', 'all', scope !== 'new', 'Full window')}
      ${option('changes-scope', 'new', scope === 'new', 'Since last visit', view.fresh)}
    </div>`}
    ${view.topics.length > 0 && html`<div class="intel-topics" role="group" aria-label="Topic">
      ${view.topics.map(([name, value]) => option('changes-topic', name, name === topic, name, value))}
    </div>`}
    ${view.filtered && html`<button type="button" class="intel-clear" data-action="changes-clear" data-id="all">Clear filters</button>`}
  </div>`;
}

/** `observed` is false while there is nothing to count, so that no zero is read as a finding. */
export function whatChanged({ data, changes, visit, hours, now, isLive, observed, briefing = {}, evidence, disclosed, links }) {
  const frame = (body) => html`<section class="intel-changes" aria-labelledby="changes-title">${body}</section>`;
  const title = html`<h2 id="changes-title">What changed</h2>`;
  if (!isLive) return frame(html`${title}<p class="intel-fine">Available in Live, where reports have publishers and publication times.</p>`);
  if (!observed || !changes) return frame(html`${title}<p class="intel-fine">Not available until a source answers. ${visit?.status === 'returning' && visitNote(visit, { now, hours })}</p>`);

  const { lane = '', topic = '', expanded = false } = briefing;
  const view = selectDevelopments(changes, visit, briefing);
  const visible = expanded ? view.shown : view.shown.slice(0, SHORT_LIST);
  return frame(html`<div class="intel-changes-side">
      ${title}
      <p class="intel-visit">${visitNote(visit, { now, hours })}</p>
      ${ledger({ data, changes, hours, lane })}
    </div>
    <div class="intel-changes-main">
      ${(view.total > 0 || view.filtered) && toggles({ scope: view.onlyNew ? 'new' : 'all', topic }, view)}
      ${visible.length
        ? timeline(visible, { now, evidence, disclosed, links, returning: view.fresh !== null })
        : html`<p class="intel-fine">${!view.filtered ? `No developments in the last ${hours} hours.` : view.onlyNew && !lane && !topic ? 'Nothing new since your last visit.' : 'No developments match these filters.'}</p>`}
      ${view.shown.length > SHORT_LIST && html`<button type="button" class="intel-more" data-action="changes-expanded" data-id="list" aria-expanded="${String(expanded)}">${expanded ? 'Show fewer' : `Show all ${view.shown.length}`}</button>`}
    </div>`);
}
