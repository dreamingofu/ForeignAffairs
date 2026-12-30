import '@fontsource-variable/source-serif-4/opsz.css';
import '@fontsource-variable/noto-serif';
import '@fontsource-variable/noto-sans';
import 'leaflet/dist/leaflet.css';
import '../styles.css';
import '../countries/countries.css';
import './relationships.css';
import directory from '../countries/directory.json';
import { matchCountries } from '../countries/match.js';
import { linksFor, pageLink, pairBetween, parsePage, visibleLinks } from './lib.js';
import { createMap } from './map.js';
import { countryPanel, header, pairPanel, stage, startPanel, suggestions, typeKey } from './views.js';

const $ = (selector) => document.querySelector(selector);
const announce = (text) => { $('#announcer').textContent = text; };
const country = (slug) => directory.find((c) => c.slug === slug);

const state = { profiles: null, failed: false };
$('#header').innerHTML = header();
$('#stage').innerHTML = stage();
const map = createMap($('#map'), {
  directory,
  onPartner: (other) => { const page = current(); open(pageLink(page.slug, other, page.types)); },
  onCountry: (slug) => open(pageLink(slug, '', current().types)),
});

const current = () => parsePage(location.search, directory);

function open(address) {
  history.pushState(null, '', address);
  draw();
}

let shown = null;

/** `keepPlace` redraws the same page: a filter changed or the archive arrived. */
function draw({ keepPlace = false } = {}) {
  const { slug, other, types: chosen, unknown } = current();
  const place = country(slug);
  const links = place ? linksFor(slug, { directory, profiles: state.profiles }) : [];
  const visible = visibleLinks(links, chosen);
  const shared = { place, chosen, directory, ...state };
  const panel = $('#panel');
  const top = panel.scrollTop;

  let mapped = visible;
  if (other) {
    const pair = pairBetween(slug, other, { directory, profiles: state.profiles });
    panel.innerHTML = pairPanel({ ...shared, other: country(other), pair });
    // The open partner always stays on the map, even if only its own list names this country.
    const types = pair.types.filter((t) => !chosen.length || chosen.includes(t));
    mapped = [...visible.filter((l) => l.slug !== other), { ...pair, types }];
  } else if (place) panel.innerHTML = countryPanel({ ...shared, links, visible });
  else panel.innerHTML = startPanel({ directory, unknown });

  $('#key').hidden = !place;
  if (place) $('#key').innerHTML = typeKey(links, chosen);
  map.show(place, mapped, other);
  $('.refit').hidden = !place;

  const page = `${slug}/${other}`;
  document.title = `${place ? `${place.name}${other ? ` and ${country(other).name}` : ''} | ` : ''}Relationship map | Meridian`;
  panel.scrollTop = keepPlace ? top : 0;
  if (page !== shown || !keepPlace) map.refit(shown !== null);
  if (shown !== null && !keepPlace) panel.querySelector('h1').focus({ preventScroll: true });
  shown = page;
  return visible.length;
}

async function loadProfiles() {
  state.failed = false;
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/country-profiles.json`, { signal: AbortSignal.timeout(20e3) });
    if (!response.ok) throw new Error(`Status ${response.status}`);
    state.profiles = (await response.json()).profiles;
  } catch {
    state.failed = true;
    announce('The archived trade figures did not load.');
  }
  draw({ keepPlace: true });
  map.refit(false);
}

/* ---------- Actions ---------- */

function filter(types) {
  const { slug, other } = current();
  history.replaceState(null, '', pageLink(slug, other, types));
  const count = draw({ keepPlace: true });
  announce(`${count} ${count === 1 ? 'partner' : 'partners'} shown`);
}

const actions = {
  type(el) {
    const { type } = el.dataset;
    const { types } = current();
    filter(types.includes(type) ? types.filter((t) => t !== type) : [...types, type]);
    $(`[data-type="${type}"]`).focus();
  },
  allTypes() { filter([]); $('#panel h1').focus({ preventScroll: true }); },
  zoomIn: map.zoomIn,
  zoomOut: map.zoomOut,
  refit: () => map.refit(),
  retry(el) { el.disabled = true; announce('Loading archived trade figures'); loadProfiles(); },
};

function suggest() {
  const query = $('#search').value.trim();
  $('#results').hidden = !query;
  if (query) $('#results').innerHTML = suggestions(query, matchCountries(directory, query), current().types);
}

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (el) actions[el.dataset.action](el);
  const link = event.target.closest('a[href^="relationships.html"]');
  if (link || !event.target.closest('.search')) $('#results').hidden = true;
  if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  $('#search').value = '';
  open(link.getAttribute('href'));
});
document.addEventListener('mousedown', (event) => { if (event.target.closest('#results')) event.preventDefault(); });
$('#search').addEventListener('input', suggest);
$('#search').addEventListener('focus', suggest);
document.addEventListener('submit', (event) => { event.preventDefault(); $('#results:not([hidden]) a')?.click(); });
document.addEventListener('keydown', (event) => {
  const box = $('#results');
  if (!event.target.closest?.('.search') || box.hidden) return;
  if (event.key === 'Escape') { $('#search').focus(); box.hidden = true; }
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  event.preventDefault();
  const links = [...box.querySelectorAll('a')];
  (links[links.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1)] ?? $('#search')).focus();
});
$('.skip').addEventListener('click', (event) => { event.preventDefault(); $('#panel').focus(); });
addEventListener('popstate', () => draw());
addEventListener('resize', () => map.resize());
draw();
loadProfiles();
