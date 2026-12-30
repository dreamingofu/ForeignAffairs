// Markup for the background part of a live guide. Every function returns escaped html`` and touches nothing else.
import { REVIEWED } from '../countries/deep/sources.js';
import { EVIDENCE } from '../countries/evidence.js';
import { sourceName, sourceNote } from '../data/sources.js';
import { publishersText } from '../lib/coverage.js';
import { html, raw } from '../lib/html.js';
import { countriesIn, countryForPlace } from './actors.js';
import { historyFor, moneyFor, quoteFor, tradeTies } from './background.js';

/** A heading that the guide’s section navigation can reach. */
const section = (key, title) => html`<h2 class="label-heading" data-section="${key}" tabindex="-1">${title}</h2>`;
const outside = raw('target="_blank" rel="noopener noreferrer"');
const reviewed = new Date(`${REVIEWED}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const money = new Set(['Trade', 'Energy', 'Economy']);

/* ---------- Researched entries ---------- */

function evidence(e) {
  if (e.reportedBy) return html`<p class="fine">Reported by ${e.reportedBy}. Not confirmed from a separate origin.</p>`;
  return e.evidence && html`<p class="fine"><strong title="${EVIDENCE[e.evidence].meaning}">${EVIDENCE[e.evidence].label}.</strong> Covers: ${e.covers}</p>`;
}

const sources = (e) => html`<p class="fine">Sources: ${e.sources.map((s, i, all) => html`${i > 0 && ' · '}<a href="${s.url}" title="${s.title}" ${outside}>${s.publisher}${all.filter((o) => o.publisher === s.publisher).length > 1 && `: ${s.title}`}</a>`)}</p>`;

const entry = (e) => html`<li>
  ${e.date && html`<span class="when">${e.date}</span>`}<h3><a href="${e.href}">${e.title}</a></h3>
  <p>${e.text}</p>
  ${e.claimant && html`<dl><div><dt>The claim</dt><dd>${e.claimant}</dd></div><div><dt>The other side</dt><dd>${e.response}</dd></div></dl>`}
  ${evidence(e)}${sources(e)}</li>`;

/* ---------- Sections ---------- */

const countryRow = ({ country, word, from }) => html`<li><a href="countries.html#/${country.slug}">${country.name}</a>
  <span class="fine">“${word}” in the ${from}</span>
  <a class="map-link" href="relationships.html?country=${encodeURIComponent(country.slug)}" aria-label="Diplomatic map for ${country.name}">Diplomatic map</a></li>`;

function basis(story) {
  const reports = (story.coverage ?? []).length;
  const record = story.occurredAt !== undefined;
  return html`${section('sources', 'What this rests on')}
    <ul class="basis">
      <li><strong>The ${record ? 'record' : 'report'}.</strong> The ${record ? 'title, time, position and magnitude' : 'headline and summary'} come from ${sourceName(story.source)}. Meridian has not verified them. ${sourceNote(story.source, story)}</li>
      <li><strong>Related reports.</strong> ${reports > 1 ? `${reports} articles from ${publishersText(story)} have similar headlines. That is not confirmation, because they may repeat one source.` : 'No other article on file has a similar headline. That says nothing about whether the report is right.'}</li>
      <li><strong>The background.</strong> Meridian picked it by matching names and subjects. It was not written about this report, so it neither confirms nor contradicts it.</li>
    </ul>`;
}

export function contextView(story, directory) {
  const found = countriesIn(story.title, story.summary, directory);
  if (!found.length) {
    return html`${section('countries', 'Countries in this story')}
      <p>No country with a page was recognised in the headline or summary. <a href="countries.html">Search all countries</a>.</p>${basis(story)}`;
  }
  const { pairs, entries } = historyFor(found, story, directory);
  const funds = moneyFor(found, directory).filter((m) => !entries.some((e) => e.href === m.href));
  return html`${section('countries', 'Countries in this story')}
    <ul class="actors">${found.map(countryRow)}</ul>
    ${found.length > 1 && html`<p class="fine">Named together does not mean allies, opponents or equal parts in the event.</p>`}
    ${(pairs.length > 0 || entries.length > 0) && html`${section('history', 'Earlier history')}
      ${pairs.map((p) => html`<p><a href="${p.href}">${p.here.name} and ${p.there.name}: shared history</a>. ${p.summary}</p>`)}
      ${entries.length > 0 && html`<ol class="past">${entries.map(entry)}</ol>`}
      <p class="fine">A selection from Meridian’s researched pages, reviewed ${reviewed}. Other events may matter as much.</p>`}
    ${funds.length > 0 && html`${section('money', 'Money between them')}<ul class="past">${funds.map(entry)}</ul>`}
    <div id="context-archive"><p class="fine" data-pending>Loading archived country facts…</p></div>
    ${basis(story)}`;
}

const named = (name) => (/^(?:United|Netherlands|Philippines|Maldives|Marshall|Solomon|Seychelles|Comoros|Central African|Dominican|Democratic|Republic)/.test(name) ? `the ${name}` : name);
const first = (text) => text[0].toUpperCase() + text.slice(1);
const own = (name) => `${name}${name.endsWith('s') ? '’' : '’s'}`;
const tie = (t) => html`<li>${t.direction === 'exports'
  ? `${first(named(t.to.name))} bought ${t.share} of ${own(named(t.from.name))} exports`
  : `${first(named(t.to.name))} supplied ${t.share} of ${own(named(t.from.name))} imports`}${t.year && ` in ${t.year}`}. <a href="countries.html#/${t.from.slug}/money">Source page</a></li>`;

/** Facts that need the large archived file. */
export function archiveView(story, profiles, directory) {
  const found = countriesIn(story.title, story.summary, directory);
  const setting = story.place && countryForPlace(story.place.name, directory);
  const about = (t) => Number(t.from === setting) * 2 + Number(t.to === setting);
  const ties = tradeTies(found, profiles, directory).sort((a, b) => about(b) - about(a)).slice(0, 5);
  const quotes = found.slice(0, 4).map((f) => ({ ...f, quote: quoteFor(f.country, profiles[f.country.slug], found, story, directory) })).filter((q) => q.quote);
  const goods = money.has(story.topic) ? found.slice(0, 3).filter((f) => typeof profiles[f.country.slug]?.exports === 'string') : [];
  return html`${quotes.length > 0 && section('history', 'Archived history')}
    ${quotes.map(({ country, quote }) => html`<blockquote><p>“${quote}”</p><footer class="fine"><a href="countries.html#/${country.slug}/history">${country.name}: history</a> · ${[profiles[country.slug].sources].flat().map((url, i) => html`${i > 0 && ' · '}<a href="${url}" ${outside}>archived text</a>`)}</footer></blockquote>`)}
    ${section('money', 'Trade')}
    ${ties.length > 0 && html`<ul class="ties">${ties.map(tie)}</ul>`}
    ${goods.length > 0 && html`<ul class="ties">${goods.map((f) => html`<li>${first(own(named(f.country.name)))} main exports: ${profiles[f.country.slug].exports}</li>`)}</ul>`}
    ${!ties.length && html`<p>${found.length > 1 ? 'The archived lists of top trading partners do not link these countries. Smaller trade may exist.' : 'Only one country is named, so there is no trade between countries to compare.'} See ${found.map((f, i) => html`${i > 0 && ', '}<a href="countries.html#/${f.country.slug}/money">money in ${f.country.name}</a>`)}.</p>`}
    <p class="fine">Quoted from the CIA World Factbook, a US government view that closed on 4 February 2026. It predates later events, and trade shares cover only each country’s largest partners.</p>`;
}

export const archiveProblem = html`<p class="fine">The archived country facts did not load. <button class="link" data-action="context-retry">Try again</button></p>`;
