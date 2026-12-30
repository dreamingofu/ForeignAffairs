import '@fontsource-variable/source-serif-4/opsz.css';
import '@fontsource-variable/source-serif-4/opsz-italic.css';
import '@fontsource-variable/noto-serif';
import '@fontsource-variable/noto-serif/wght-italic.css';
import '@fontsource-variable/noto-sans';
import '../styles.css';
import './countries.css';
import '../watch/country.css';
import '../trends/trends.css';
import { mountTrends } from '../trends/index.js';
import { mountCountryFollow } from '../watch/country.js';
import { readPrefs, writePrefs } from '../watch/prefs.js';
import { syncPushIfActive } from '../watch/push-client.js';
import { icons } from '../icons.js';
import { html, raw } from '../lib/html.js';
import { deepProfiles, pairFor, pairs } from './deep/index.js';
import directory from './directory.json';
import { historyUrl, matchCountries, parseHistory, parseRoute, searchTopics } from './lib.js';
import { countryView, directoryList, dropdown, historyBlock, pairView, resultsView, searchBox } from './views.js';

const $ = (selector) => document.querySelector(selector);
const announce = (text) => { $('#announcer').textContent = text; };
const country = (slug) => directory.find((c) => c.slug === slug);

const state = { profiles: null, failed: false, query: '', topic: '' };

/* ---------- Data ---------- */

async function loadProfiles() {
  state.failed = false;
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/country-profiles.json`, { signal: AbortSignal.timeout(20e3) });
    if (!response.ok) throw new Error(`Status ${response.status}`);
    state.profiles = (await response.json()).profiles;
  } catch {
    state.failed = true;
    announce('The archived country histories did not load.');
  }
  const { view } = parseRoute(location.hash);
  if (view === 'country') draw({ keepPlace: true });
  else if (view !== 'pair') showResults();
  showDropdown();
}

/* ---------- Drawing ---------- */

function drawHeader(view) {
  const link = (href, label, current) => html`<a href="${href}" ${current ? raw('aria-current="page"') : ''}>${label}</a>`;
  $('#header').innerHTML = html`
    <a class="brand" href="./#/" aria-label="Meridian, world map">${icons.globe}<span>Meridian</span></a>
    <nav aria-label="Main">${link('./#/', 'World map')}${link('./#/briefings', 'Briefings')}${link('./#/learn', 'Learn')}${link('#/', 'Countries', true)}</nav>
    ${['country', 'pair'].includes(view) && searchBox('', 'Search countries and topics')}`;
}

const search = (query) => ({
  query, profiles: state.profiles, failed: state.failed,
  countries: matchCountries(directory, query),
  topics: searchTopics(query, { directory, profiles: state.profiles, deepProfiles, pairs }),
});

function showResults() {
  const box = $('#listing');
  if (!box) return;
  const query = state.query.trim();
  box.innerHTML = query ? resultsView(search(query)) : directoryList(directory, state);
}

function showDropdown() {
  const box = $('#results');
  if (!box) return;
  const query = state.query.trim();
  box.hidden = !query;
  if (query) box.innerHTML = dropdown(search(query));
}

let shown = null;

function draw({ keepPlace = false } = {}) {
  const route = parseRoute(location.hash);
  const page = $('#page');
  const place = route.slug && country(route.slug);
  const key = route.view === 'pair' ? route.key + route.slug : route.view === 'country' ? route.slug : 'directory';
  const section = route.section || route.entry || '';

  if (key !== shown || keepPlace || key === 'directory') {
    const top = page.scrollTop;
    if (!keepPlace) { // Data arriving late must not wipe a search that has begun.
      state.query = route.query ?? '';
      drawHeader(route.view);
    }
    if (route.view === 'pair') {
      page.innerHTML = pairView(pairs[route.key], place, country(route.other));
    } else if (place) {
      page.innerHTML = countryView(place, {
        profile: state.profiles?.[place.slug], failed: state.failed, deep: deepProfiles[place.slug], shared: pairFor(place.slug), directory,
      });
      mountCountryFollow(page, place, { readPrefs, writePrefs });
      mountTrends(page, place);
    } else {
      page.innerHTML = html`
        <h1 tabindex="-1">Country Intelligence</h1>
        <p class="intro">How each country came to be, what its governments did, and how it deals with others. Includes money and security, with sources.</p>
        ${route.view === 'country' && html`<p class="source problem">There is no country page called “${route.slug}”. Search for it or choose from the list.</p>`}
        ${searchBox(state.query, 'Search a country or a topic', true)}
        <div id="listing"></div>`;
      showResults();
    }
    page.scrollTop = keepPlace ? top : 0;
    const name = route.view === 'pair' ? `${place.name} and ${country(route.other).name}` : place?.name;
    document.title = `${name ? `${name} | ` : ''}Country Intelligence | Meridian`;
  }

  const target = section && document.getElementById(section);
  if (target && (!keepPlace || page.scrollTop === 0)) {
    if (target.closest('[hidden]')) filterTimeline('');
    target.scrollIntoView();
    target.focus({ preventScroll: true });
  } else if (shown !== null && !keepPlace) {
    page.scrollTop = 0;
    page.querySelector('h1').focus({ preventScroll: true });
  }
  shown = key;
}

/* ---------- Actions ---------- */

function filterTimeline(topic) {
  let count = 0;
  for (const item of document.querySelectorAll('[data-topics]')) {
    item.hidden = Boolean(topic) && !item.dataset.topics.split(' ').includes(topic);
    if (!item.hidden) count += 1;
  }
  for (const button of document.querySelectorAll('[data-action="topic"]')) button.setAttribute('aria-pressed', String(button.dataset.topic === topic));
  return count;
}

const actions = {
  retry(el) {
    el.disabled = true;
    announce('Loading country histories');
    loadProfiles();
  },
  topic(el) {
    const count = filterTimeline(el.dataset.topic);
    announce(`${count} ${count === 1 ? 'entry' : 'entries'} shown`);
  },
  async history(el) {
    const { title } = el.dataset;
    const box = $('#more-history');
    box.innerHTML = historyBlock(title, { loading: true });
    try {
      const response = await fetch(historyUrl(title), { signal: AbortSignal.timeout(12e3) });
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const article = parseHistory(await response.json());
      if (!box.isConnected) return;
      box.innerHTML = historyBlock(title, { article });
      announce('Wikipedia history loaded');
      box.querySelector('h3').focus({ preventScroll: true });
    } catch {
      if (!box.isConnected) return;
      box.innerHTML = historyBlock(title, { failed: true });
      announce('Wikipedia did not answer.');
      box.querySelector('button').focus({ preventScroll: true });
    }
  },
};

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (el) actions[el.dataset.action](el);
  const box = $('#results');
  if (box && (!event.target.closest('.search') || event.target.closest('#results a'))) box.hidden = true;
  // A link to the section already in the address would otherwise do nothing.
  const link = event.target.closest('a[href^="#/"]');
  if (link && link.hash === location.hash) { event.preventDefault(); draw(); }
});

document.addEventListener('input', (event) => {
  if (event.target.id !== 'search') return;
  state.query = event.target.value;
  if ($('#results')) { showDropdown(); return; }
  const query = state.query.trim();
  history.replaceState(null, '', query ? `#/find/${encodeURIComponent(query)}` : '#/');
  showResults();
});

// Pressing a result must not blur the box: a collapsed search would move the link away before the click lands.
document.addEventListener('mousedown', (event) => { if (event.target.closest('#results')) event.preventDefault(); });

document.addEventListener('focusin', (event) => { if (event.target.id === 'search') showDropdown(); });

document.addEventListener('submit', (event) => {
  event.preventDefault();
  const first = document.querySelector('#results a, #listing .found a');
  if (first && state.query.trim()) location.hash = first.hash;
});

document.addEventListener('keydown', (event) => {
  const box = $('#results');
  if (!box || !event.target.closest?.('.search')) return;
  if (event.key === 'Escape') { box.hidden = true; $('#search').focus(); box.hidden = true; }
  if (!['ArrowDown', 'ArrowUp'].includes(event.key) || box.hidden) return;
  event.preventDefault();
  const links = [...box.querySelectorAll('a')];
  (links[links.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1)] ?? $('#search')).focus();
});

$('.skip').addEventListener('click', (event) => { event.preventDefault(); $('#content').focus(); });
document.addEventListener('click', (event) => {
  if (!event.target.closest?.('.country-follow__button')) return;
  queueMicrotask(() => { void syncPushIfActive({ prefs: readPrefs() }); });
});
addEventListener('hashchange', () => draw());
draw();
loadProfiles();
