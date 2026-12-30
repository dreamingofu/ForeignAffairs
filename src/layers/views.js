// Markup of the Layers control. No page elements, so the tests can read what a reader sees.
import { EVIDENCE } from '../countries/evidence.js';
import { html, raw } from '../lib/html.js';
import { EIA } from './chokepoints.js';
import { BACKGROUND, INFRASTRUCTURE, INFRASTRUCTURE_REVIEWED, REVIEWED, SUBJECTS } from './lib.js';

export const storyCount = (n) => `${n} ${n === 1 ? 'story' : 'stories'}`;
export const pairName = (tie) => tie.between.map((c) => c.name).join(' and ');

const stack = raw('<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m12 3 9.500 5-9.500 5-9.500-5z"/><path d="m2.500 12.500 9.500 5 9.500-5M2.500 17l9.500 5 9.500-5"/></svg>');
const cross = raw('<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5 5 19"/></svg>');

export const openLabel = (hidden) => html`${stack}<span>Layers</span>${hidden > 0 && html` <span class="layers-hidden">${hidden} hidden</span>`}`;

const network = raw('<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M7.500 17 11 8.500M13.500 8l4 6"/><circle cx="6" cy="19" r="2.500"/><circle cx="12" cy="6" r="2.500"/><circle cx="19" cy="16" r="2.500"/></svg>');

export function openInfrastructure({ background }) {
  const on = INFRASTRUCTURE.filter((id) => background.has(id)).length;
  return html`${network}<span>Infrastructure</span>${on > 0 && html` <span class="layers-hidden">${on}<span class="sr-only"> ${on === 1 ? 'layer' : 'layers'} on</span></span>`}`;
}

const box = (id, on, label) => html`<label><input type="checkbox" data-layer="${id}" ${raw(on ? 'checked' : '')}>${label}</label>`;

/** Shows the same line or mark as the map. */
const sample = ({ type, one, color, dash, pipe }) => (type
  ? raw(`<svg class="sample" aria-hidden="true" width="26" height="8"><path d="M1 4h24" stroke="${color}" stroke-width="3" ${dash ? 'stroke-dasharray="6 4"' : ''}/></svg>`)
  : pipe ? raw(`<svg class="sample" aria-hidden="true" width="26" height="14"><path d="M1 7h24" stroke="${color}" stroke-width="5"/><path d="M1 7h24" stroke="#fff" stroke-width="1.500"/></svg>`)
  : dash ? raw(`<svg class="sample" aria-hidden="true" width="26" height="14"><path d="M3 7h22" stroke="${color}" stroke-width="3.500" stroke-linecap="round" stroke-dasharray="0.1 6.500"/></svg>`)
  : one === 'Military base' ? raw(`<svg class="sample" aria-hidden="true" width="26" height="14"><path d="M7 1h12v12H7z" fill="${color}"/><path d="M10 7h6M13 4v6" stroke="#fff" stroke-width="1.500"/></svg>`)
  : raw(`<svg class="sample" aria-hidden="true" width="26" height="14"><path d="m13 1 6 6-6 6-6-6z" fill="${color}"/></svg>`));

const layerList = (state, ids) => html`<ul>${ids.map((id) => html`<li>${box(id, state.background.has(id), html`${sample(BACKGROUND[id])}<span>${BACKGROUND[id].label}</span>`)}<div data-detail="${id}"></div></li>`)}</ul>`;

export function panel(state) {
  return html`<div class="layers-head"><h2 id="layers-title">Layers</h2>
      <button type="button" data-layers="reset">Reset</button>
      <button type="button" class="layers-close" data-layers="close" aria-label="Close layers">${cross}</button></div>
    <div class="layers-body" tabindex="0" role="group" aria-labelledby="layers-title">
      <fieldset data-group="stories"><legend>Stories on the map</legend>
        <p class="fine">These follow the timeline and the filters. The list beside the map stays complete.</p>
        <ul>${Object.entries(SUBJECTS).map(([id, { label }]) => html`<li>${box(id, state.stories.has(id), html`<span>${label}</span> <span class="layers-count" data-count="${id}"></span>`)}</li>`)}</ul>
        <p class="layers-all"><button type="button" data-layers="all">Show all</button> <button type="button" data-layers="none">Hide all</button></p>
        <ul class="layers-key" aria-label="Story colours">${[['high', 'High severity'], ['medium', 'Medium'], ['low', 'Low'], ['unrated', 'Not rated']].map(([level, name]) => html`<li><i class="dot ${level}"></i>${name}</li>`)}</ul>
        <details><summary>What the subjects mean</summary>
          <dl>${Object.values(SUBJECTS).map(({ label, covers }) => html`<div><dt>${label}</dt><dd>${covers}</dd></div>`)}</dl>
          <p class="fine">Meridian looks for words in the headline and summary, so a subject is an estimate. A story with several subjects stays while any of them is on. A number on the map counts the stories at one place.</p></details>
      </fieldset>
      <fieldset data-group="background"><legend>Background</legend>
        <p class="fine">These do not follow the timeline and are not live. Chokepoints and records were reviewed on ${REVIEWED}, the rest on ${INFRASTRUCTURE_REVIEWED}.</p>
        ${layerList(state, INFRASTRUCTURE)}
        <p class="layers-all"><button type="button" data-layers="infrastructure">Browse infrastructure</button></p>
        ${layerList(state, Object.keys(BACKGROUND).filter((id) => BACKGROUND[id].type))}
        <p class="fine">These lines are dated records between two countries. They centre on Cuba, Iran, Ukraine and the United States, so a missing line does not mean that no tie exists. Their paths carry no meaning.</p>
      </fieldset>
    </div>`;
}

/* ---------- Infrastructure ---------- */

/** The key, the switches and the list in one. The lists are filled in when the data has loaded. */
export function infrastructurePanel(state) {
  return html`<div class="layers-head"><h2 id="infrastructure-title">Infrastructure</h2>
      <button type="button" class="layers-close" data-layers="close" aria-label="Close infrastructure">${cross}</button></div>
    <div class="layers-body" tabindex="0" role="group" aria-labelledby="infrastructure-title">
      <p class="fine">Fixed background, not live. Lines are schematic and marks are approximate. Nothing here shows whether a place or line is operating now. Reviewed ${INFRASTRUCTURE_REVIEWED}, chokepoints ${REVIEWED}.</p>
      <p class="layers-all"><button type="button" data-layers="infrastructure-all">Show all</button> <button type="button" data-layers="infrastructure-none">Hide all</button> <button type="button" data-layers="world">Whole map</button></p>
      <ul class="layers-groups">${INFRASTRUCTURE.map((id) => html`<li>${box(id, state.background.has(id), html`${sample(BACKGROUND[id])}<span>${BACKGROUND[id].label}</span>`)}<div data-list="${id}"></div></li>`)}</ul>
      <p class="fine">Choose a name to find it on the map. Its details also list the stories in view that name it.</p>
    </div>`;
}

const UNITS = { routes: ['route', 'routes'], pipelines: ['pipeline', 'pipelines'] };
/** Only one list is open at a time, which keeps the panel short. */
export const itemList = (id, items) => html`<details name="infrastructure" ${raw(id === 'chokepoints' ? 'open' : '')}><summary>${items.length} ${(UNITS[id] ?? ['place', 'places'])[items.length === 1 ? 0 : 1]}</summary>
  <ul>${items.map((item) => html`<li><button type="button" data-find="${id}/${item.id}">${item.name}</button></li>`)}</ul></details>`;

const outside = (url, label) => html`<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
const evidence = (r) => (r.reportedBy ? `Reported by ${r.reportedBy}.` : r.evidence ? `${EVIDENCE[r.evidence].label}. ${r.covers}` : '');

const recordList = (tie) => html`${tie.records.map((r) => html`<p><b>${r.title}</b><br>${r.date}</p>${r.now && html`<p>${r.now}</p>`}<p class="fine">${evidence(r)}</p>`)}
  <p><a href="${tie.href}">Sources and full record</a></p>`;

export const tieDetail = (tie) => html`<div class="layers-detail"><h3>${pairName(tie)}</h3>${recordList(tie)}</div>`;

const flow = (c) => html`<p>About <b>${c.oil} million barrels of oil a day</b> in ${c.period}. This is not a live reading.${c.note && ` ${c.note}`}</p>`;
const source = html`<p class="fine">${outside(EIA.url, `${EIA.publisher}, ${EIA.date}`)}. Read from the ${outside(EIA.copy, 'DataHub copy')} of its tables.</p>`;

/** `stories` are those in view that name the place, so they do follow the timeline. */
const naming = (stories) => stories.length > 0 && html`<p><b>Stories in view that name it</b></p><ul>${stories.slice(0, 4).map((e) => html`<li><a href="#/story/${e.id}">${e.title}</a></li>`)}</ul>`;

export const chokepointDetail = (c, stories) => html`<div class="layers-detail"><h3>${c.name}</h3><p>${c.text}</p>${flow(c)}
  ${naming(stories)}${source}</div>`;

export function infrastructureDetail(item, stories) {
  const { one, caveat } = BACKGROUND[item.kind];
  return html`<div class="layers-detail"><h3>${item.name}</h3><p class="fine">${one}</p><p>${item.text}</p>${naming(stories)}
    <p class="fine">Background, not live. ${caveat} It does not show whether it is operating now.</p>
    <p class="fine">Source ${outside(item.url, item.source)}, reviewed ${INFRASTRUCTURE_REVIEWED}.</p></div>`;
}

/** The same facts as on the map, for readers who do not use the map itself. */
export function rowDetail(id, items) {
  const label = BACKGROUND[id].type ? `${items.length} ${items.length === 1 ? 'pair' : 'pairs'} of countries` : `${items.length} places`;
  return html`<details><summary>${label}</summary><ul>${items.map((item) => (item.between
    ? html`<li><h3>${pairName(item)}</h3>${recordList(item)}</li>`
    : html`<li><h3>${item.name}</h3><p>${item.text}</p>${flow(item)}</li>`))}</ul>${!BACKGROUND[id].type && source}</details>`;
}
