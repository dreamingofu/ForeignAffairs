import '@fontsource-variable/source-serif-4/opsz.css';
import '@fontsource-variable/noto-serif';
import '@fontsource-variable/noto-sans';
import 'leaflet/dist/leaflet.css';
import '../styles.css';
import '../countries/countries.css';
import './relationships.css';
import directory from '../countries/directory.json';
import { linksFor, pageLink, pairBetween, parsePage, visibleLinks } from './lib.js';
import { createMap } from './map.js';
import { createPicker, isOldest, withOrder } from './picker.js';
import { countryPanel, header, pairPanel, stage, startPanel, typeKey } from './views.js';

const $ = (selector) => document.querySelector(selector);
const announce = (text) => { $('#announcer').textContent = text; };
const country = (slug) => directory.find((c) => c.slug === slug);

const state = { profiles: null, failed: false };
$('#header').innerHTML = header();
$('#stage').innerHTML = stage();
const pickerBar = Object.assign(document.createElement('div'), { id: 'picker', className: 'picker' });
pickerBar.setAttribute('role', 'group');
pickerBar.setAttribute('aria-label', 'Choose countries');
$('#content').prepend(pickerBar); // First in the page, so that it is also first by keyboard.
const picker = createPicker(pickerBar, { directory, onPick: (address) => choose(address) });
const map = createMap($('#map'), {
  directory,
  onPartner: (other) => { const page = current(); open(pageLink(page.slug, other, page.types)); },
  onCountry: (slug) => open(pageLink(slug, '', current().types)),
});

const current = () => parsePage(location.search, directory);

function open(address, options) {
  history.pushState(null, '', withOrder(address, isOldest(location.search)));
  draw(options);
}

/** A choice in the picker. Focus stays there, so the result is announced instead. */
function choose(address) {
  open(address, { keepFocus: true });
  announce(document.title.split(' | ')[0]);
}

let shown = null;

/** `keepPlace` redraws the same page: a filter changed or the archive arrived. */
function draw({ keepPlace = false, keepFocus = false } = {}) {
  const { slug, other, types: chosen, unknown } = current();
  const place = country(slug);
  const links = place ? linksFor(slug, { directory, profiles: state.profiles }) : [];
  const visible = visibleLinks(links, chosen);
  const shared = { place, chosen, directory, oldest: isOldest(location.search), ...state };
  const panel = $('#panel');
  const top = panel.scrollTop;

  let mapped = visible;
  let held = `${visible.length} ${visible.length === 1 ? 'partner' : 'partners'}`;
  if (other) {
    const pair = pairBetween(slug, other, { directory, profiles: state.profiles });
    panel.innerHTML = pairPanel({ ...shared, other: country(other), pair });
    const records = pair.records.filter((r) => !chosen.length || chosen.includes(r.type)).length;
    held = `${records} dated ${records === 1 ? 'record' : 'records'}`;
    // The open partner always stays on the map, even if only its own list names this country.
    const types = pair.types.filter((t) => !chosen.length || chosen.includes(t));
    mapped = [...visible.filter((l) => l.slug !== other), { ...pair, types }];
  } else if (place) panel.innerHTML = countryPanel({ ...shared, links, visible });
  else panel.innerHTML = startPanel({ directory, unknown, profiles: state.profiles });

  picker.update({ slug, other, types: chosen });
  $('#key').hidden = !place;
  if (place) $('#key').innerHTML = typeKey(links, chosen);
  map.show(place, mapped, other);
  $('.refit').hidden = !place;

  const page = `${slug}/${other}`;
  document.title = `${place ? `${place.name}${other ? ` and ${country(other).name}` : ''} | ` : ''}Relationship map | Meridian`;
  panel.scrollTop = keepPlace ? top : 0;
  if (page !== shown || !keepPlace) map.refit(shown !== null);
  if (shown !== null && !keepPlace && !keepFocus) panel.querySelector('h1').focus({ preventScroll: true });
  shown = page;
  return held;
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
  history.replaceState(null, '', withOrder(pageLink(slug, other, types), isOldest(location.search)));
  announce(`${draw({ keepPlace: true })} shown`);
}

const actions = {
  type(el) {
    const { type } = el.dataset;
    const { types } = current();
    filter(types.includes(type) ? types.filter((t) => t !== type) : [...types, type]);
    $(`[data-type="${type}"]`).focus();
  },
  allTypes() { filter([]); $('#panel h1').focus({ preventScroll: true }); },
  order(el) {
    const oldest = el.dataset.order === 'oldest';
    history.replaceState(null, '', withOrder(`relationships.html${location.search}`, oldest));
    draw({ keepPlace: true });
    $(`[data-order="${el.dataset.order}"]`).focus({ preventScroll: true });
    announce(oldest ? 'Oldest records first' : 'Newest records first');
  },
  swap() { const { slug, other, types } = current(); choose(pageLink(other, slug, types)); },
  clearSecond() { const { slug, types } = current(); choose(pageLink(slug, '', types)); picker.focus('second'); },
  zoomIn: map.zoomIn,
  zoomOut: map.zoomOut,
  refit: () => map.refit(),
  retry(el) { el.disabled = true; announce('Loading archived trade figures'); loadProfiles(); },
};

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (el) actions[el.dataset.action](el);
  const link = event.target.closest('a[href^="relationships.html"]');
  if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  open(link.getAttribute('href'));
});
$('.skip').addEventListener('click', (event) => { event.preventDefault(); $('#panel').focus(); });
addEventListener('popstate', () => draw());
addEventListener('resize', () => map.resize());
draw();
loadProfiles();
