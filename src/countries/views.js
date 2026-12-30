// Markup for Country Intelligence. Every function returns escaped html`` and touches nothing else.
import landPath from '../data/land-path.json';
import { icons } from '../icons.js';
import { html, raw } from '../lib/html.js';
import { deepProfiles, pairs } from './deep/index.js';
import { EVIDENCE } from './evidence.js';
import { entriesNaming, mentionedCountries } from './lib.js';
import { fold } from './match.js';

const outside = raw('target="_blank" rel="noopener noreferrer"');
const longDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const ARCHIVE_NOTE = 'CIA World Factbook, retired 4 February 2026';

/* ---------- Locator map ---------- */

const degrees = ([lat, lng]) => `${Math.abs(Math.round(lat))}°${lat < 0 ? 'S' : 'N'} ${Math.abs(Math.round(lng))}°${lng < 0 ? 'W' : 'E'}`;

/** The bundled world outline with a dot for each place. Decorative on its own, so the caption says the same in words. */
function locator(places) {
  const label = `World map marking ${places.map((c) => `${c.name} near ${degrees(c.at[0])}`).join(' and ')}`;
  const dot = ([lat, lng]) => html`<circle class="halo" cx="${lng + 180}" cy="${90 - lat}" r="8"/><circle cx="${lng + 180}" cy="${90 - lat}" r="3.2"/>`;
  // Names go to the left of a dot in the far east so that they stay inside the frame.
  const name = (c) => { const [lat, lng] = c.at[0]; return html`<text x="${lng + 180 + (lng > 90 ? -12 : 12)}" y="${94.5 - lat}" ${raw(lng > 90 ? 'text-anchor="end"' : '')}>${c.name}</text>`; };
  return html`<figure class="locator"><svg viewBox="0 6 360 142" role="img" aria-label="${label}"><path d="${landPath}"/>${places.map((c) => html`${c.at.map(dot)}${name(c)}`)}</svg>
    <figcaption>${places.map((c) => `${c.name}: ${degrees(c.at[0])}`).join(', ')}. Dots are approximate.</figcaption></figure>`;
}

/* ---------- Search ---------- */

export const searchBox = (query, label, large) => html`
  <form class="search ${large ? 'large' : ''}" role="search">
    ${icons.search}
    <input id="search" type="search" autocomplete="off" value="${query}" aria-label="${label}" placeholder="${large ? 'Try Iran, Persia, vaccines or copper' : label}" />
    ${!large && html`<div class="results" id="results" hidden></div>`}
  </form>`;

/** Highlights every place a query word starts, ignoring accents. */
function marked(text, query) {
  const words = fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return text.split(/([\p{L}\p{N}]+)/u).map((part) => {
    const word = words.filter((w) => fold(part).startsWith(w)).sort((a, b) => b.length - a.length)[0];
    return word ? html`<mark>${part.slice(0, word.length)}</mark>${part.slice(word.length)}` : part;
  });
}

const loadProblem = html`<p class="source problem" role="alert">The archived country histories did not load. Country names and the researched entries still work. <button data-action="retry">Try again</button></p>`;
const loadState = ({ profiles, failed }) => (failed ? loadProblem : !profiles && html`<p class="source">Loading the archived country histories…</p>`);

const topicHit = (hit, query) => html`<li><a href="${hit.href}"><strong>${hit.archived ? hit.country : hit.title}</strong></a>
  <small>${hit.archived ? 'Archived country history' : [hit.country, hit.date].filter(Boolean).join(', ')}</small>
  <p>${marked(hit.snippet, query)}</p></li>`;

export function dropdown({ query, countries, topics, profiles, failed }) {
  return html`
    ${countries.length > 0 && html`<h2>Countries</h2>${countries.slice(0, 5).map((c) => html`<a href="#/${c.slug}"><span>${c.name}<small>${c.region}</small></span></a>`)}`}
    ${topics.length > 0 && html`<h2>Topics</h2>${topics.slice(0, 5).map((t) => html`<a href="${t.href}"><span>${t.archived ? t.country : t.title}<small>${t.archived ? t.snippet : t.country}</small></span></a>`)}`}
    ${topics.length > 5 && html`<a class="all" href="#/find/${encodeURIComponent(query)}">See all ${topics.length} topic results</a>`}
    ${!countries.length && !topics.length && html`<p>${!profiles && !failed ? 'Loading country histories…' : `Nothing matches “${query}”.`}</p>`}`;
}

export function resultsView({ query, countries, topics, profiles, failed }) {
  const events = topics.filter((t) => !t.archived);
  const histories = topics.filter((t) => t.archived);
  const group = (title, hits) => hits.length > 0 && html`<h2 class="section">${title} <span class="count">${hits.length}</span></h2>
    <ul class="hits">${hits.slice(0, 24).map((h) => topicHit(h, query))}</ul>
    ${hits.length > 24 && html`<details class="more"><summary>Show ${hits.length - 24} more</summary><ul class="hits">${hits.slice(24).map((h) => topicHit(h, query))}</ul></details>`}`;
  return html`<div class="found">
    ${countries.length > 0 && html`<h2 class="section">Countries <span class="count">${countries.length}</span></h2>
      <ul class="names">${countries.map(nameLink)}</ul>`}
    ${loadState({ profiles, failed })}
    ${group('Dated events and researched topics', events)}
    ${group('Country histories that mention it', histories)}
    ${!countries.length && !topics.length && profiles && html`<p class="empty">Nothing matches “${query}”. Try one word, a former country name, or a product such as cotton.</p>`}
  </div>`;
}

/* ---------- Directory ---------- */

const nameLink = (c) => html`<li><a href="#/${c.slug}">${c.name}</a>${c.un !== 'member' && html` <small>${c.un === 'observer' ? 'UN observer' : 'not a UN member'}</small>`}</li>`;
const TOPICS = ['oil', 'independence', 'sanctions', 'vaccine', 'civil war', 'nuclear', 'coffee', 'credit'];

const firstSentence = (text) => text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;

export function directoryList(directory, state) {
  const place = (slug) => directory.find((c) => c.slug === slug);
  const researched = Object.values(deepProfiles).map((d) => ({ ...d, name: place(d.slug).name }));
  const regions = Object.entries(Object.groupBy(directory, (c) => c.region)).sort(([a], [b]) => a.localeCompare(b));
  return html`
    <p class="chips"><span>Topics</span>${TOPICS.map((t) => html`<a href="#/find/${encodeURIComponent(t)}">${t}</a>`)}</p>
    ${state.failed && loadProblem}
    <section class="featured" aria-labelledby="featured" style="grid-template-columns: repeat(auto-fit, minmax(min(100%, max(210px, 100% / ${researched.length + Object.keys(pairs).length} - 1px)), 1fr))">
      <h2 id="featured">Researched in depth</h2>
      ${researched.map((d) => html`<a href="#/${d.slug}"><strong>${d.name}</strong><span>${firstSentence(d.summary)}</span></a>`)}
      ${Object.values(pairs).map((p) => html`<a class="tie" href="#/${p.key}"><strong>${p.slugs.map((slug) => place(slug).name).join(' and ')}</strong><span>${p.teaser}</span></a>`)}
    </section>
    <a class="tie-banner" href="relationships.html"><strong>Relationship map</strong><span>Dated ties, trade partners and shared organisations for every country</span></a>
    <p class="coverage">Coverage is uneven. ${new Intl.ListFormat('en-GB').format(researched.map((d) => d.name))} were researched from many sources. The other ${directory.length - researched.length} pages reuse the archived CIA World Factbook, a US government reference that closed on 4 February 2026.</p>
    ${regions.map(([region, places]) => html`<h2 class="section">${region} <span class="count">${places.length}</span></h2><ul class="names">${places.map(nameLink)}</ul>`)}`;
}

/* ---------- Evidence and sources ---------- */

const sourceList = (sources) => html`<ul class="sources" aria-label="Sources">${sources.map((s) => html`<li><a href="${s.url}" ${outside}>${s.publisher}: ${s.title}</a>
  <small>${[s.kind, s.date].filter(Boolean).join(', ')}${s.note && `. ${s.note}`}</small></li>`)}</ul>`;

function evidenceLine(e, base) {
  if (e.reportedBy) return html`<p class="evidence"><span><a href="${base}/labels" title="Why this entry has no evidence label">Reported by</a> ${e.reportedBy}.</span></p>`;
  if (!e.evidence) return '';
  return html`<p class="evidence"><a class="badge ${e.evidence}" href="${base}/labels" title="What this label means">${EVIDENCE[e.evidence].label}</a>
    <span>Covers: ${e.covers}${e.origins && ` Independent evidence: ${e.origins.map(([who]) => who).join('; ')}.`}</span></p>`;
}

const legend = html`<section class="block" aria-labelledby="labels"><h2 class="section" id="labels" tabindex="-1">What the evidence labels mean</h2>
  <p>A label covers only the point written beside it, not the whole entry.</p>
  <p>“Reported by” means the entry rests on the word of the people named. We could not confirm it from a separate origin, so it has no label.</p>
  <dl class="legend">${Object.entries(EVIDENCE).map(([id, e]) => html`<div><dt><span class="badge ${id}">${e.label}</span></dt><dd>${e.meaning}</dd></div>`)}</dl></section>`;

const sides = (e) => e.claimant && html`<dl class="sides"><div><dt>The claim</dt><dd>${e.claimant}</dd></div><div><dt>The other side</dt><dd>${e.response}</dd></div></dl>`;

/* ---------- Shared history ---------- */

export function pairView(pair, here, there) {
  const base = `#/${here.slug}/${there.slug}`;
  const topics = [...new Set(pair.timeline.flatMap((e) => e.topics))];
  return html`
    <p class="trail"><a href="#/">Countries</a> <a href="#/${here.slug}">${here.name}</a></p>
    <div class="masthead"><div>
    <h1 tabindex="-1">${here.name} and ${there.name}</h1>
    <p class="intro">${pair.summary}</p>
    ${sourceList(pair.summarySources)}
    <p class="links"><a class="primary" href="#/${here.slug}">${here.name}’s own history</a><a class="primary" href="#/${there.slug}">${there.name}’s own history</a><a class="primary" href="relationships.html?country=${here.slug}&amp;with=${there.slug}">See both on the relationship map</a></p>
    <p class="fine">Sources reviewed ${longDate(pair.reviewed)}. Recent events may have moved on.</p>
    </div>${locator([here, there])}</div>
    <dl class="points">${pair.points.map(([name, text]) => html`<div><dt>${name}</dt><dd>${text}</dd></div>`)}</dl>

    <h2 class="section" id="money" tabindex="-1">Financial commitments and reported payments</h2>
    <p class="lead">${pair.moneyNote}</p>
    <div class="ledger" role="table" aria-label="Financial commitments and reported payments">
      <div role="row" class="head"><span role="columnheader">Deal</span><span role="columnheader">Announced</span><span role="columnheader">Reported used or delivered</span><span role="columnheader">Still unclear</span></div>
      ${pair.ledger.map((r) => html`<div role="row"><span role="rowheader"><a href="${base}/${r.entry}">${r.what}</a> <small>${r.years}</small></span>
        <span role="cell" data-label="Announced">${r.promised}</span><span role="cell" data-label="Reported used or delivered">${r.moved}</span><span role="cell" data-label="Still unclear">${r.open}</span></div>`)}
    </div>

    <h2 class="section" id="history" tabindex="-1">Timeline</h2>
    <div class="filter" role="group" aria-label="Show entries about">
      <button data-action="topic" data-topic="" aria-pressed="true">All</button>
      ${topics.map((t) => html`<button data-action="topic" data-topic="${t}" aria-pressed="false">${t}</button>`)}
    </div>
    <ol class="events">${pair.timeline.map((e) => html`<li data-topics="${e.topics.join(' ')}">
      <p class="when">${e.date}</p>
      <div><h3 id="${e.id}" tabindex="-1">${e.title}</h3>
        ${evidenceLine(e, base)}
        <p>${e.text}</p>
        ${sides(e)}
        ${e.money && html`<p class="money"><strong>Money</strong> ${e.money}</p>`}
        <p><strong>Context</strong> ${e.context}</p>
        <p><strong>Why it mattered</strong> ${e.why}</p>
        ${sourceList(e.sources)}</div></li>`)}</ol>
    ${legend}
    <section class="block"><h2 class="section">Gaps in this record</h2><p>${pair.coverage}</p></section>`;
}

/* ---------- Country ---------- */

const TITLES = {
  history: 'History and government', identity: 'Culture, land and industries', relations: 'Foreign relations',
  money: 'Economy and money', military: 'Military and security', agreements: 'International agreements',
};

/** Factbook notes chain facts with semicolons. A list is easier to read; semicolons inside brackets stay. */
function notes(text, whole) {
  const parts = [text].flat().flatMap((t) => (whole ? t : t.split(/;\s+(?![^()]*\))/))).filter(Boolean);
  return parts.length > 1 ? html`<ul class="notes">${parts.map((p) => html`<li>${p}</li>`)}</ul>` : html`<p>${parts[0]}</p>`;
}
const fact = (name, value) => value && html`<div><dt>${name}</dt><dd>${Array.isArray(value) ? value.map((v) => html`<p>${v}</p>`) : value}</dd></div>`;
const facts = (...rows) => (rows.some(Boolean) ? html`<dl class="facts">${rows}</dl>` : '');

function archived(id, p, place, directory) {
  if (!p) return '';
  if (id === 'history') {
    const text = (list) => list.map((t) => html`<p>${t}</p>`);
    return p.parts ? p.parts.map((part) => html`<h3>${part.name}</h3>${text(part.background)}`) : text(p.background);
  }
  if (id === 'identity') {
    return html`${facts(fact('World Heritage sites', p.heritageTotal), fact('Among them', p.heritage), fact('National symbol', p.symbol), fact('National holiday', p.holiday),
      fact('Languages', p.languages), fact('Religions', p.religions), fact('Land', p.terrain), fact('Natural resources', p.resources), fact('Main industries', p.industries))}
      ${p.geographyNote && html`<h3>What stands out on the map</h3>${notes(p.geographyNote, p.parts)}`}`;
  }
  if (id === 'relations') {
    const named = mentionedCountries([...p.background, ...(p.military ?? [])].join(' '), directory, place.slug);
    return named.length > 0 && html`<h3>Countries named in this history</h3><p class="fine">Found by name in the archived text. A mention can be a war, an alliance or a border, so read it in context.</p>
      <p class="chips">${named.map((c) => html`<a href="#/${c.slug}">${c.name}</a>`)}</p>`;
  }
  if (id === 'money') {
    return html`${p.economy && notes(p.economy, p.parts)}${facts(fact('Main exports', p.exports), fact('Sells most to', p.exportPartners), fact('Buys most from', p.importPartners))}`;
  }
  if (id === 'military') return html`${p.military && notes(p.military, p.parts)}${facts(fact('Forces', p.forces))}`;
  if (id === 'agreements') {
    return p.memberships && html`<h3>Organisations it takes part in</h3><p class="fine">The Factbook’s own abbreviations, for example WTO for the World Trade Organization.</p><p>${[p.memberships].flat().join(' ')}</p>`;
  }
  return '';
}

function historyBlock(title, { loading, failed, article } = {}) {
  const page = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;
  if (article) {
    return html`<h3 tabindex="-1">${article.title}, from Wikipedia</h3>${article.paragraphs.map((t) => html`<p>${t}</p>`)}
      <p class="fine">Introduction to <a href="${page}" ${outside}>${article.title}</a> by Wikipedia contributors, <a href="https://creativecommons.org/licenses/by-sa/4.0/" ${outside}>CC BY-SA 4.0</a>. Loaded just now and not reviewed by Meridian.</p>`;
  }
  return html`${failed && html`<p class="source problem">Wikipedia did not answer. The rest of this page is unaffected.</p>`}
    <button class="primary" data-action="history" data-title="${title}" ${loading ? raw('disabled') : ''}>${loading ? 'Loading…' : failed ? 'Try Wikipedia again' : 'Load a longer history from Wikipedia'}</button>
    <p class="fine">Contacts wikipedia.org only when you press it. <a href="${page}" ${outside}>Open the article instead</a></p>`;
}
export { historyBlock };

const deepItem = (e, base) => html`<article class="item"><h3>${e.title}${e.date && html` <small>${e.date}</small>`}</h3>
  ${evidenceLine(e, base)}<p>${e.text}</p>${sides(e)}${e.link && html`<p><a href="${e.link}">See it in the shared history</a></p>`}${sourceList(e.sources)}</article>`;

const datedEntries = (place, found, base) => html`<p class="fine">Entries from Meridian’s researched pages that name ${place.name}. This is not a full history of ${place.name}, and a mention is not a judgement about it.</p>
  <ol class="events">${found.map(({ entry, title, date, href, from }) => html`<li><p class="when">${date}</p><div><h3>${title}</h3>
    ${evidenceLine(entry, base)}<p>${entry.text}</p>${sides(entry)}<p><a href="${href}">Read it under ${from}</a></p>${sourceList(entry.sources)}</div></li>`)}</ol>`;

export function countryView(place, { profile, failed, deep, shared, directory }) {
  const base = `#/${place.slug}`;
  const researched = Object.fromEntries((deep?.sections ?? []).map((s) => [s.id, s]));
  const ids = deep ? ['history', 'identity', 'relations', 'money', 'military', 'controversies', 'agreements'] : ['history', 'identity', 'relations', 'money', 'military', 'agreements'];
  const sections = ids.map((id) => {
    const old = archived(id, profile, place, directory);
    const items = id === 'history' ? deep && html`<ol class="events">${deep.timeline.map((e) => html`<li><p class="when">${e.date}</p><div><h3>${e.title}</h3>
        ${evidenceLine(e, base)}<p>${e.text}</p><p><strong>Why it mattered</strong> ${e.why}</p>${sourceList(e.sources)}</div></li>`)}</ol>`
      : researched[id]?.items.map((e) => deepItem(e, base));
    if (!old && !items) return null;
    const note = html`<p class="stamp">Archived text: ${ARCHIVE_NOTE}</p>`;
    return { id, title: researched[id]?.title ?? TITLES[id], body: html`${items}${old && (deep ? html`<details class="archive"><summary>Archived Factbook text</summary>${note}${old}</details>` : html`${note}${old}`)}` };
  }).filter(Boolean);
  const found = deep ? [] : entriesNaming(place.slug, { directory, deepProfiles, pairs });
  if (found.length) sections.splice(sections[0]?.id === 'history' ? 1 : 0, 0, { id: 'dated', title: `Dated events that name ${place.name}`, body: datedEntries(place, found, base) });
  const ready = profile || deep;

  return html`
    <p class="trail"><a href="#/">Countries</a> <span>${place.region}</span></p>
    <div class="masthead"><div>
    <h1 tabindex="-1">${place.name}</h1>
    <p class="status">${place.status}</p>
    ${deep && html`<p class="intro">${deep.summary}</p>`}
    <p class="links"><a class="primary" href="relationships.html?country=${place.slug}">See ${place.name} on the relationship map</a></p>
    ${shared.map((pair) => {
      const other = directory.find((c) => c.slug === pair.slugs.find((s) => s !== place.slug));
      return html`<a class="tie-banner" href="${base}/${other.slug}"><strong>${place.name} and ${other.name}: their shared history</strong><span>${pair.teaser}</span></a>`;
    })}
    </div>${locator([place])}</div>
    ${failed ? loadProblem : !profile && html`<p class="source">Loading the archived country history…</p>`}
    ${ready && html`<div class="profile">
      <aside aria-label="Key facts">${profile && html`<h2 class="label-heading">Key facts</h2>
        ${facts(fact('Official name', profile.official), fact('Capital', profile.capital), fact('Population', profile.population), fact('Area', profile.area), fact('Government', profile.government), fact('Independence', profile.independence), fact('Location', profile.location))}
        <p class="stamp">Archived: ${ARCHIVE_NOTE}</p>`}
      </aside>
      <div class="body">
        <nav class="contents" aria-label="On this page">${sections.map((s) => html`<a href="${base}/${s.id}">${s.title}</a>`)}<a href="${base}/sources">Sources and gaps</a></nav>
        ${sections.map((s) => html`<section aria-labelledby="${s.id}"><h2 class="section" id="${s.id}" tabindex="-1">${s.title}</h2>${s.body}</section>`)}
        ${profile?.history && html`<section class="block" id="more-history">${historyBlock(profile.history)}</section>`}
        ${(deep || found.length > 0) && legend}
        <section aria-labelledby="sources"><h2 class="section" id="sources" tabindex="-1">Sources and gaps</h2>
          ${deep && html`<p>${deep.coverage} Sources reviewed ${longDate(deep.reviewed)}.</p>`}
          ${profile && html`<p>${deep ? 'The archived text comes' : 'This page comes'} from one source, the CIA World Factbook. It is a US government view, written in summary form, and nothing in it is newer than early 2026. It is quoted as published, so family names appear in capitals.</p>
            ${!deep && html`<p>We have not researched controversies for ${place.name} or checked each statement separately. A missing topic here does not mean that nothing happened.</p>`}
            <ul class="sources">${profile.sources.map((url) => html`<li><a href="${url}" ${outside}>Archived Factbook data for ${place.name}</a> <small>Public domain, fixed copy</small></li>`)}
              <li><a href="https://www.cia.gov/stories/story/spotlighting-the-world-factbook-as-we-bid-a-fond-farewell/" ${outside}>CIA: notice that the Factbook has closed</a> <small>4 February 2026</small></li></ul>`}
        </section>
      </div></div>`}`;
}
