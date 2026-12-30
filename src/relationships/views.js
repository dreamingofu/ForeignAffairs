// Markup for the relationship map. Every function returns escaped html`` and touches nothing else.
import { deepProfiles, pairKey, pairs } from '../countries/deep/index.js';
import { EVIDENCE } from '../countries/evidence.js';
import { icons } from '../icons.js';
import { html, raw } from '../lib/html.js';
import { TYPES, organisationsFor, pageLink, pairBetween, shownType, tradeFor } from './lib.js';
import { CHECKED } from './organisations.js';

const outside = raw('target="_blank" rel="noopener noreferrer"');
const reviewed = new Date(`${CHECKED}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const ARCHIVE = 'CIA World Factbook, retired 4 February 2026';
const degrees = ([lat, lng]) => `${Math.abs(Math.round(lat))}°${lat < 0 ? 'S' : 'N'} ${Math.abs(Math.round(lng))}°${lng < 0 ? 'W' : 'E'}`;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* ---------- Names in sentences ---------- */

const ARTICLE = /^(United |Netherlands|Philippines|Maldives|Bahamas|Comoros|Seychelles|Central African|Dominican Republic|Democratic Republic|Republic of|(Marshall|Solomon|Cook) Islands|West Bank|Gaza Strip)/;
const inText = (name) => (ARTICLE.test(name) ? `the ${name}` : name);
const starting = (name) => inText(name).replace(/^the /, 'The ');
const owned = (name) => `${inText(name)}’${name.endsWith('s') ? '' : 's'}`;

/** One archived figure as a sentence. `reporter` is the country whose Factbook page holds the list. */
function tradeSentence(reporter, partner, { flow, share, year, part }) {
  const who = part ?? reporter;
  const when = year && ` (${year})`;
  if (share === null) return `${starting(partner)} is listed among ${owned(who)} top ${flow === 'exports' ? 'export' : 'import'} partners, without a share${when}.`;
  return flow === 'exports' ? `${starting(partner)} took ${share}% of ${owned(who)} exports${when}.` : `${starting(partner)} supplied ${share}% of ${owned(who)} imports${when}.`;
}

const shortTrade = (rows) => rows.map((t) => `${t.part ? `${t.part}: ` : ''}${t.share === null ? 'listed for' : `${t.share}% of`} ${t.flow}`).join(', ');

/* ---------- Transfers ---------- */

/** Whether a record rests on a claim that is not settled. */
export const isContested = (record) => ['alleged', 'disputed', 'disproven'].includes(record.evidence);

/** The records one map line stands for. `link.types` holds only types that the filter lets through. */
export const lineRecords = (link, type) => (link.records ?? []).filter((r) => shownType(r, link.types) === type);

/** The stage with its standing, so that an alleged delivery is never read as a proven one. */
export function stageText(record) {
  const stage = record.transfer.stage || 'Status not given';
  const standing = isContested(record) ? EVIDENCE[record.evidence].label.toLowerCase() : record.reportedBy ? 'reported' : '';
  return standing && standing !== stage.toLowerCase() ? `${stage} (${standing})` : stage;
}

/** Giver and receiver as the record names them, or null. The order of a pair says nothing about direction. */
export function transferSides({ transfer }, directory) {
  const [from, to] = [transfer?.from, transfer?.to].map((slug) => directory.find((c) => c.slug === slug));
  return from && to && from !== to ? { from, to } : null;
}

const direction = ({ from, to }) => html`<span class="sr-only">From </span>${from.name} <span class="arrow" aria-hidden="true">→</span> <span class="sr-only">to </span>${to.name}`;

function flow(record, directory) {
  const sides = transferSides(record, directory);
  return sides && html`<p class="flow"><span>${direction(sides)}</span> <b class="step-label ${isContested(record) ? 'contested' : ''}">${stageText(record)}</b></p>`;
}

/* ---------- Page furniture ---------- */

export const header = () => html`
  <a class="brand" href="./#/" aria-label="Meridian, world map">${icons.globe}<span>Meridian</span></a>
  <nav aria-label="Main"><a href="./#/">World map</a><a href="./?mode=live#/intelligence">Intelligence</a><a href="./#/briefings">Briefings</a><a href="./#/learn">Learn</a><a href="countries.html">Countries</a><a href="relationships.html" aria-current="page">Relationships</a></nav>`;

export const stage = () => html`<div id="map"></div>
  <div class="key" id="key"></div>
  <div class="zoom"><button data-action="zoomIn" aria-label="Zoom in">+</button><button data-action="zoomOut" aria-label="Zoom out">−</button></div>
  <button class="refit" data-action="refit">Fit to selection</button>`;

const swatch = ({ color, dash }) => html`<svg width="26" height="8" aria-hidden="true"><path d="M1 4h24" stroke="${color}" stroke-width="3" ${dash ? raw(`stroke-dasharray="${dash}"`) : ''}/></svg>`;

/** Map key and type filter in one. Counts are partners, not records. */
export function typeKey(links, chosen) {
  return html`<div class="key-head"><h2>Relationship types</h2>
      ${chosen.length ? html`<button class="plain" data-action="allTypes">Show all types</button>` : html`<span class="fine">Choose one or more to filter.</span>`}</div>
    <div role="group" aria-label="Show relationship types">${Object.entries(TYPES).map(([id, type]) => {
      const partners = links.filter((l) => (l.filters ?? l.types).includes(id)).length;
      const on = chosen.includes(id);
      return html`<button data-action="type" data-type="${id}" aria-pressed="${String(on)}" ${!partners && !on ? raw('disabled') : ''}>${swatch(type)}<span>${type.label}</span><b aria-label="${count(partners, 'partner')}">${partners}</b></button>`;
    })}</div>
    <p class="fine">A line can stand for an allegation or a past tie. It does not show that the tie is proven or still holds. Arrows give a recorded direction. A dash-dot line or a hollow arrow rests only on alleged or disputed records.</p>`;
}

/* ---------- Shared parts ---------- */

const chip = (id) => html`<span class="type" style="--type:${TYPES[id].color}">${TYPES[id].label}</span>`;

const sourceList = (sources) => html`<ul class="sources" aria-label="Sources">${sources.map((s) => html`<li><a href="${s.url}" ${outside}>${s.publisher}: ${s.title}</a>
  <small>${[s.kind, s.date].filter(Boolean).join(', ')}${s.note && `. ${s.note}`}</small></li>`)}</ul>`;

const archiveLinks = (place, profiles) => (profiles?.[place.slug]?.sources ?? []).map((url) => html`<li><a href="${url}" ${outside}>Archived Factbook data for ${place.name}</a> <small>${ARCHIVE}</small></li>`);

const loadState = ({ profiles, failed }) => (failed
  ? html`<p class="source problem" role="alert">The archived trade figures did not load. Dated records still work. <button data-action="retry">Try again</button></p>`
  : !profiles && html`<p class="source">Loading archived trade figures…</p>`);

const badge = (id) => html`<span class="badge ${id}">${EVIDENCE[id].label}</span>`;

const evidence = (r) => (r.reportedBy
  ? html`<p class="evidence"><span>Reported by ${r.reportedBy}.</span></p>`
  : r.evidence && html`<p class="evidence">${badge(r.evidence)}
    <span>Covers: ${r.covers}${r.origins && ` Independent evidence: ${r.origins.map(([who]) => who).join('; ')}.`}</span></p>`);

const legend = html`<details class="legend"><summary>What the evidence labels mean</summary>
  <p>A label covers only the point beside it. “Reported by” means that the entry rests on the word of those named, so it has no label.</p>
  <dl>${Object.entries(EVIDENCE).map(([id, e]) => html`<div><dt>${badge(id)}</dt><dd>${e.meaning}</dd></div>`)}</dl></details>`;

const organisationItem = (o, slug, chosen, directory) => html`<details class="org"><summary>${o.name}${o.short !== o.name && ` (${o.short})`}</summary>
  <p>${o.what} ${o.note}</p>
  <p class="members">${o.members.filter((m) => m !== slug).map((m) => html`<a href="${pageLink(m, '', chosen)}">${directory.find((c) => c.slug === m).name}</a>`)}</p>
  <ul class="sources"><li><a href="${o.source.url}" ${outside}>${o.source.publisher}: member list</a> <small>Checked ${reviewed}</small></li></ul></details>`;

const labels = new Intl.ListFormat('en-GB');
/** Names the active filter, and what it leaves out. */
const filterNote = (chosen, hidden) => chosen.length > 0 && html`<p class="source">Showing ${labels.format(chosen.map((t) => TYPES[t].label))} only.${hidden && ` ${hidden} hidden by the filter.`} <button data-action="allTypes">Show all</button></p>`;

/* ---------- Panels ---------- */

/** Pairs that show what the page can do. What is said about each comes from the data. */
const SAMPLES = [['canada', 'ukraine'], ['cuba', 'iran'], ['united-states', 'japan']];

function samplePair([a, b], directory, profiles) {
  const [place, other] = [a, b].map((slug) => directory.find((c) => c.slug === slug));
  const { records } = pairBetween(a, b, { directory, profiles });
  const types = Object.keys(TYPES).filter((t) => records.some((r) => shownType(r) === t));
  return html`<li><a href="${pageLink(a, b)}"><strong>${place.name} and ${other.name}</strong>
    <span>${records.length ? count(records.length, 'dated record') : 'No dated records yet'}</span></a>${types.length > 0 && html`<p class="types">${types.map(chip)}</p>`}</li>`;
}

export function startPanel({ directory, unknown, profiles = null }) {
  const regions = Object.entries(Object.groupBy(directory, (c) => c.region)).sort(([a], [b]) => a.localeCompare(b));
  return html`<h1 tabindex="-1">Relationship map</h1>
    ${unknown && html`<p class="source problem">There is no country called “${unknown}”. Choose one below.</p>`}
    <p class="intro">Choose two countries above to see what is recorded between them, or one to see all its ties. Places on the map can be chosen too.</p>
    <h2>Start with a pair</h2>
    <ul class="partners">${SAMPLES.map((pair) => samplePair(pair, directory, profiles))}</ul>
    <h2>Or with one country</h2>
    <ul class="starts">${['cuba', 'iran', 'ukraine', 'united-states'].map((slug) => html`<li><a href="${pageLink(slug)}">${directory.find((c) => c.slug === slug).name}</a></li>`)}</ul>
    <h2>All ${directory.length} places</h2>
    ${regions.map(([region, places]) => html`<details class="region"><summary>${region} <span class="count">${places.length}</span></summary>
      <ul class="places">${places.map((c) => html`<li><a href="${pageLink(c.slug)}">${c.name}</a></li>`)}</ul></details>`)}
    <p class="fine">Map points are approximate centres, not borders or capitals.</p>`;
}

function partnerItem(link, place, chosen, directory) {
  const latest = link.records.find((r) => r.now) ?? link.records[0];
  const moved = link.records.find((r) => transferSides(r, directory));
  return html`<li><a href="${pageLink(place.slug, link.slug, chosen)}"><strong>${link.name}</strong>
    <span>${latest.now ?? `${latest.title}, ${latest.date}`}</span></a>
    ${moved && flow(moved, directory)}${!latest.now && latest !== moved && isContested(latest) && html`<p>${badge(latest.evidence)}</p>`}<p class="types">${link.types.map(chip)}</p></li>`;
}

export function countryPanel({ place, links, visible, chosen, directory, profiles, failed }) {
  const dated = visible.filter((l) => l.records.length);
  const traded = visible.filter((l) => l.trade.length).toSorted((a, b) => Math.max(...b.trade.map((t) => t.share ?? 0)) - Math.max(...a.trade.map((t) => t.share ?? 0)));
  const territories = tradeFor(place.slug, { directory, profiles }).own.filter((t) => !t.slug);
  const named = [...new Map(tradeFor(place.slug, { directory, profiles }).named.map((t) => [t.slug, t.name]))];
  const memberOf = organisationsFor(place.slug);
  const hidden = links.length - visible.length;
  const wants = (dataset) => !chosen.length || chosen.some((t) => Boolean(TYPES[t].dataset) === dataset);
  const years = [...new Set(traded.flatMap((l) => l.trade.map((t) => t.year)))].filter(Boolean).sort();

  return html`<p class="trail"><a href="relationships.html">All countries</a> <span>${place.region}</span></p>
    <h1 tabindex="-1">${place.name}</h1>
    <p class="where">Near ${degrees(place.at[0])}. ${place.status}.</p>
    <p class="fine">To compare, add a second country above, or choose a partner here or any place on the map.</p>
    <p class="go"><a href="countries.html#/${place.slug}">Country page</a><a href="countries.html#/${place.slug}/history">${deepProfiles[place.slug] ? 'Researched timeline' : 'Archived history'}</a></p>
    ${loadState({ profiles, failed })}
    ${filterNote(chosen, hidden > 0 && count(hidden, 'partner'))}
    ${wants(false) && html`<h2>Dated records <span class="count">${dated.length || ''}</span></h2>
      ${dated.length ? html`<ul class="partners">${dated.map((l) => partnerItem(l, place, chosen, directory))}</ul>`
        : html`<p>No dated records${chosen.length ? ' of the chosen types' : ''} for ${inText(place.name)} yet. This is a gap in our research. It does not mean that there are no ties.</p>`}`}
    ${wants(true) && traded.length > 0 && html`<h2>Archived trade partners <span class="count">${traded.length}</span></h2>
      <p class="fine">Top partners only, by share of goods traded${years.length > 0 && `, ${years.join(' and ')}`}. Shares are rounded estimates. Being a trade partner does not make a country an ally.</p>
      <ul class="shares">${traded.map((l) => html`<li><a href="${pageLink(place.slug, l.slug, chosen)}">${l.name}</a> <span>${shortTrade(l.trade)}</span></li>`)}
        ${territories.map((t) => html`<li>${t.name} <span>${shortTrade([t])}, not on the map</span></li>`)}</ul>
      <ul class="sources">${archiveLinks(place, profiles)}</ul>`}
    ${wants(true) && named.length > 0 && html`<details class="org"><summary>${count(named.length, 'place')} ${named.length === 1 ? 'lists' : 'list'} ${inText(place.name)} as a top trade partner</summary>
      <p class="members">${named.map(([slug, name]) => html`<a href="${pageLink(place.slug, slug, chosen)}">${name}</a>`)}</p></details>`}
    <h2>Organisations</h2>
    ${memberOf.length ? html`<p class="fine">Membership is shared with every other member, so it is not drawn as a line.</p>${memberOf.map((o) => organisationItem(o, place.slug, chosen, directory))}`
      : html`<p>${starting(place.name)} is in none of the 19 regional and political bodies we list.</p>`}
    <h2>Gaps</h2>
    <p>Dated records centre on a few countries, such as Cuba, Iran, Japan, the Philippines, Ukraine and the United States, and are selective even there. For most countries only archived trade figures are available. Standalone records were reviewed on ${reviewed}. Each shared history gives its own review date.</p>`;
}

const tally = (values) => [...values.reduce((sums, v) => sums.set(v, (sums.get(v) ?? 0) + 1), new Map())].map(([v, n]) => `${n} ${v}`).join(', ');

/** A day, month or year. Ranges, decades and “today” do not match, and they have no clear first or last. */
const SINGLE_DATE = /^(\d{1,2} )?([A-Z][a-z]+ )?\d{4}$/;

/** The whole pair in a few lines, whatever the filter. */
function glance({ place, other, pair, directory, profiles, failed }) {
  const { records } = pair;
  const dates = records.toSorted((a, b) => a.sort - b.sort).map((r) => r.date);
  const span = dates.length === 1 ? dates[0] : dates.every((d) => SINGLE_DATE.test(d)) && `from ${dates[0]} to ${dates.at(-1)}`;
  const ways = [[place, other], [other, place]]
    .map(([from, to]) => ({ from, to, moved: records.filter((r) => transferSides(r, directory) && r.transfer.from === from.slug && r.transfer.to === to.slug) }))
    .filter((way) => way.moved.length);
  const labelled = Object.keys(EVIDENCE).flatMap((id) => records.filter((r) => r.evidence === id).map(() => EVIDENCE[id].label));
  const attributed = records.filter((r) => r.reportedBy).length;
  const standing = [tally(labelled), attributed > 0 && `${attributed} reported by a named party`].filter(Boolean).join(', ');
  const lists = [pair.trade.length && place, pair.named.length && other].filter(Boolean).map((c) => c.name);
  const trade = lists.length === 2 ? 'Each lists the other as a top partner' : lists.length ? `Top partner on the list of ${inText(lists[0])}`
    : failed ? 'Not loaded' : !profiles ? 'Loading…' : 'Neither lists the other as a top partner';
  const row = (term, text) => html`<div><dt>${term}</dt><dd>${text}</dd></div>`;
  return html`<h2>At a glance</h2><dl class="glance">
    ${row('Dated records', !records.length ? 'None yet' : [records.length, span].filter(Boolean).join(', '))}
    ${pair.types.length > 0 && row('Types', html`<span class="types">${pair.types.map(chip)}</span>`)}
    ${ways.length > 0 && row('Transfers', ways.map((way) => html`<p>${direction(way)} <small>${tally(way.moved.map(stageText))}</small></p>`))}
    ${standing && row('Evidence', standing)}
    ${row('Trade', trade)}
    ${row('Shared organisations', pair.organisations.map((o) => o.short).join(', ') || 'None of those listed here')}
  </dl>`;
}

const orderButtons = (oldest) => html`<div class="order" role="group" aria-label="Order of dated records">${[['newest', 'Newest first'], ['oldest', 'Oldest first']].map(([id, label]) => html`<button data-action="order" data-order="${id}" aria-pressed="${String((id === 'oldest') === oldest)}">${label}</button>`)}</div>`;

export function pairPanel({ place, other, pair, chosen, directory, profiles, failed, oldest = false }) {
  const shown = pair.records.filter((r) => shownType(r, chosen)).toSorted((a, b) => (oldest ? a.sort - b.sort : b.sort - a.sort));
  const hidden = pair.records.length - shown.length;
  const now = pair.records.filter((r) => r.now);
  const both = [...pair.trade.map((t) => tradeSentence(place.name, other.name, t)), ...pair.named.map((t) => tradeSentence(other.name, place.name, t))];
  const reporters = [pair.trade.length && place, pair.named.length && other].filter(Boolean);
  const history = pairs[pairKey(place.slug, other.slug)];
  const traded = !chosen.length || chosen.includes('trade');
  const left = [hidden > 0 && count(hidden, 'record'), !traded && both.length > 0 && 'trade figures'].filter(Boolean);

  return html`<p class="trail"><a href="relationships.html">All countries</a> <a href="${pageLink(place.slug, '', chosen)}">${place.name}</a></p>
    <h1 tabindex="-1">${place.name} and ${other.name}</h1>
    <p class="go">${history && html`<a href="countries.html#/${place.slug}/${other.slug}">Full shared history</a>`}<a href="${pageLink(other.slug, '', chosen)}">${other.name} on this map</a>
      ${[place, other].map((c) => html`<a href="countries.html#/${c.slug}/history">${c.name} timeline</a>`)}</p>
    ${loadState({ profiles, failed })}
    ${now.length > 0 && html`<div class="now"><h2>As of ${reviewed}</h2>${now.map((r) => html`<p>${r.now}</p>`)}</div>`}
    ${glance({ place, other, pair, directory, profiles, failed })}
    <h2>Dated records <span class="count">${shown.length || ''}</span></h2>
    ${!pair.records.length && html`<p>We have no dated record between ${inText(place.name)} and ${inText(other.name)}. This is a gap in our research. It does not mean that there are no ties.</p>`}
    ${filterNote(chosen, labels.format(left))}
    ${shown.length > 1 && orderButtons(oldest)}
    ${shown.length > 0 && html`<ol class="records">${shown.map((r) => html`<li><p class="when">${r.date} ${chip(shownType(r, chosen))}</p>
      <h3>${r.title}</h3>${flow(r, directory)}${evidence(r)}<p>${r.text}</p>
      ${r.claimant && html`<dl class="sides"><div><dt>The claim</dt><dd>${r.claimant}</dd></div><div><dt>The other side</dt><dd>${r.response}</dd></div></dl>`}
      ${r.href && html`<p><a href="${r.href}">Open in the shared timeline</a></p>`}${sourceList(r.sources)}</li>`)}</ol>${legend}`}
    ${traded && both.length > 0 && html`<h2>Archived trade figures</h2><ul class="shares">${both.map((text) => html`<li>${text}</li>`)}</ul>
      <p class="fine">Rounded estimates of goods traded. The two countries may report different figures.</p>
      <ul class="sources">${reporters.map((c) => archiveLinks(c, profiles))}</ul>`}
    ${pair.organisations.length > 0 && html`<h2>Organisations both belong to</h2><p class="fine">Shared membership is not a tie between the two on its own.</p>
      ${pair.organisations.map((o) => organisationItem(o, place.slug, chosen, directory))}`}`;
}
