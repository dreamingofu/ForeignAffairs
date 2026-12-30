import L from 'leaflet';
import bounds from './data/region-bounds.json';
import landPath from './data/land-path.json';
import { shipSvg } from './icons.js';
import { bindDetail, pressable } from './layers/draw.js';
import { createLayers } from './layers/index.js';
import { groupByPlace } from './lib/events.js';
import { niceScale, offsetPath, pointAlong, smooth } from './lib/geo.js';
import { esc, html } from './lib/html.js';

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const CREDIT = {
  local: 'Relief: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen terrain tiles</a>, <a href="https://earthdata.nasa.gov/gibs">NASA GIBS</a>, <a href="https://www.naturalearthdata.com">Natural Earth</a>',
  terrain: 'Terrain: Esri, US National Park Service',
  satellite: 'Satellite: Esri, Maxar, Earthstar Geographics and the GIS User Community',
};
const TERRAIN_ZOOM = 4.6; // The bundled world image is sharp up to here.
const DETAIL_ZOOM = 10.2; // Past this, live satellite tiles are sharper than bundled relief.
const WORLD_LABELS = [
  ['ARCTIC OCEAN', 76.5, 45, 'ocean'], ['NORTH\nAMERICA', 50, -102, 'continent'], ['ATLANTIC\nOCEAN', 34, -45, 'ocean'],
  ['EUROPE', 53, 21, 'continent'], ['ASIA', 48, 98, 'continent'], ['AFRICA', 14, 18, 'continent'],
  ['SOUTH\nAMERICA', -10, -57, 'continent'], ['PACIFIC\nOCEAN', -7, -141, 'ocean'], ['PACIFIC\nOCEAN', 22, 164, 'ocean'],
  ['INDIAN\nOCEAN', -22, 78, 'ocean'], ['OCEANIA', -25.5, 134, 'continent'], ['SOUTHERN OCEAN', -59, 25, 'ocean'],
];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// One extra pixel hides the seams browsers leave between tiles at fractional zoom levels.
const SeamlessTiles = L.TileLayer.extend({
  _initTile(tile) {
    L.TileLayer.prototype._initTile.call(this, tile);
    tile.style.width = tile.style.height = `${this.getTileSize().x + 1}px`;
  },
});
const icon = (markup, className, size = null) => L.divIcon({ html: String(markup), className, iconSize: size ?? [0, 0] });
const lines = (text) => esc(text).replace(/\n/g, '<br>');

export function createMap(stage, { onOpen, onTilesFailed }) {
  const map = L.map(stage.querySelector('#map'), {
    zoomControl: false, attributionControl: false, zoomSnap: 0, zoomDelta: 0.8, wheelPxPerZoomLevel: 90,
    maxZoom: 16, maxBounds: [[-85.05, -300], [85.05, 280]], maxBoundsViscosity: 1,
  }).setView([17, 12], 2);
  L.control.attribution({ position: 'bottomright', prefix: '<a href="https://leafletjs.com">Leaflet</a>' }).addTo(map);

  for (const [name, z] of [['world', 200], ['terrain', 210], ['satellite', 220], ['region', 230], ['borders', 240], ['labels', 450]]) {
    const pane = map.createPane(name);
    pane.style.zIndex = z;
    if (name !== 'borders') pane.style.pointerEvents = 'none';
  }

  for (const shift of [-360, 0, 360]) {
    L.imageOverlay('/maps/world.webp', [[-85.0511, -180 + shift], [85.0511, 180 + shift]], { pane: 'world', attribution: CREDIT.local }).addTo(map);
  }
  const borderRenderer = L.canvas({ pane: 'borders', padding: 0.2 });
  const borders = L.layerGroup().addTo(map);
  fetch('/maps/borders.json').then((r) => r.json()).then((geometry) => {
    for (const shift of [-360, 0, 360]) {
      borders.addLayer(L.geoJSON(geometry, {
        renderer: borderRenderer, interactive: false,
        coordsToLatLng: ([lng, lat]) => L.latLng(lat, lng + shift),
        style: { color: '#5d6468', weight: 0.75, opacity: 0.75 },
      }));
    }
  }).catch(() => { /* Borders are decorative; the map stays usable without them. */ });

  const tiles = (service, options) => {
    let warned = false;
    return new SeamlessTiles(`${ESRI}/${service}/MapServer/tile/{z}/{y}/{x}`, options)
      .on('load', () => { warned = false; })
      .on('tileerror', () => { if (!warned) { warned = true; onTilesFailed(); } });
  };
  const terrain = tiles('World_Physical_Map', { pane: 'terrain', maxNativeZoom: 8, attribution: CREDIT.terrain });
  const satellite = tiles('World_Imagery', { pane: 'satellite', maxNativeZoom: 16, attribution: CREDIT.satellite });

  const worldLayer = L.layerGroup();
  const guideLayer = L.layerGroup();
  const pins = new Map();
  const layers = createLayers(stage, { map, onChange: () => drawPins(), onWorld: () => worldView(true) });
  worldLayer.addLayer(layers.group);
  let featuredStory = null;
  let regionImage = null;
  let mode = null;
  let guide = null;
  let view = 'relief';
  let vessel = null;
  let vesselAt = 0;
  let frame = 0;

  for (const [text, lat, lng, kind] of WORLD_LABELS) {
    L.marker([lat, lng], { pane: 'labels', interactive: false, keyboard: false, icon: icon(`<span>${lines(text)}</span>`, `label ${kind}`) }).addTo(worldLayer);
  }

  const toggle = (layer, on) => { if (on !== map.hasLayer(layer)) on ? layer.addTo(map) : layer.remove(); };

  function updateLayers() {
    const zoom = map.getZoom();
    toggle(terrain, mode === 'world' && zoom >= TERRAIN_ZOOM);
    toggle(satellite, mode === 'guide' && zoom >= 4);
    toggle(borders, mode === 'world');
    stage.classList.toggle('zoomed', zoom > 4.2);
    if (regionImage) regionImage.setOpacity(view === 'satellite' || zoom > DETAIL_ZOOM ? 0 : 1);
  }

  function updateFurniture() {
    const size = map.getSize();
    const scale = stage.querySelector('.scale');
    if (scale) {
      const y = size.y / 2;
      const metres = map.distance(map.containerPointToLatLng([0, y]), map.containerPointToLatLng([100, y])) / 100;
      const km = niceScale(metres, 270);
      scale.style.width = `${(km * 1000) / metres}px`;
      scale.querySelectorAll('span').forEach((el) => { el.textContent = +(km * el.dataset.part).toPrecision(3) + (el.dataset.part === '1' ? ' km' : ''); });
    }
    const box = stage.querySelector('.inset rect');
    if (box) {
      const left = panelEdge();
      const west = map.containerPointToLatLng([left, size.y]);
      const east = map.containerPointToLatLng([size.x, 0]);
      const width = Math.max(east.lng - west.lng, 13);
      const height = Math.max(east.lat - west.lat, 13);
      const { lat, lng } = map.containerPointToLatLng([(left + size.x) / 2, size.y / 2]);
      box.setAttribute('x', ((lng + 540) % 360) - width / 2);
      box.setAttribute('y', 90 - lat - height / 2);
      box.setAttribute('width', width);
      box.setAttribute('height', height);
    }
  }

  map.on('zoomend', updateLayers).on('move zoomend resize', updateFurniture);

  const isWide = () => matchMedia('(min-width: 861px)').matches;
  const panelEdge = () => {
    const panel = document.querySelector('#guide');
    return mode === 'guide' && isWide() ? panel.getBoundingClientRect().right : 0;
  };

  function go(latlng, zoom, animate = true) {
    const centre = map.unproject(map.project(latlng, zoom).subtract([panelEdge() / 2, 0]), zoom);
    map.stop();
    if (animate && !reducedMotion.matches) map.flyTo(centre, zoom, { duration: 1.5, easeLinearity: 0.3 });
    else map.setView(centre, zoom, { animate: false });
  }

  function worldView(animate) {
    const { x, y } = map.getSize();
    const zoom = Math.log2(Math.max(x, y * 1.09) / 256);
    map.setMinZoom(Math.min(zoom, map.getZoom()));
    go([17, x < 700 ? 30 : 11.5], zoom, animate);
    map.once('moveend', () => { if (mode === 'world') map.setMinZoom(zoom); });
  }

  const guideZoom = ({ zoom }) => zoom + Math.log2(Math.min(Math.max((map.getSize().x - panelEdge()) / 1100, 0.5), 1.15));

  function drawGuide(event) {
    guideLayer.clearLayers();
    regionImage?.remove();
    regionImage = null;
    vessel = null;
    if (bounds[event.id]) {
      regionImage = L.imageOverlay(event.image, bounds[event.id], { pane: 'region', attribution: CREDIT.local }).addTo(map);
    }
    const add = (at, markup, className) =>
      L.marker(at, { pane: 'labels', interactive: false, keyboard: false, icon: icon(markup, className) }).addTo(guideLayer);
    for (const [text, lat, lng, kind] of event.labels ?? []) {
      const extra = kind === 'callout' ? '<svg width="64" height="46"><path d="M3 43 46 4h16" fill="none" stroke="#fff" stroke-width="1.5"/><circle cx="4" cy="42" r="4" fill="#fff"/></svg>' : '';
      add([lat, lng], `${extra}<span>${lines(text)}</span>`, `label ${kind}`);
    }
    if (event.route) {
      const path = smooth(event.route);
      guide.path = path;
      const lanes = event.ships ? [offsetPath(path, 0.045), offsetPath(path, -0.045)] : [path];
      for (const lane of lanes) {
        L.polyline(lane, { pane: 'labels', color: '#fff', weight: 1.4, dashArray: '9 6', opacity: 0.92, interactive: false }).addTo(guideLayer);
      }
      for (const t of event.ships ?? []) add(pointAlong(path, t), shipSvg, 'ship');
    }
    if (!event.labels?.some(([, , , kind]) => kind === 'callout')) {
      for (const stop of event.stops ?? []) add(stop.at, `<i></i><span>${esc(stop.title)}</span>`, 'label city dot');
      if (event.place && !event.stops) add([event.place.lat, event.place.lng], `<i></i><span>${esc(event.place.name)}${event.place.basis === 'reported' ? '' : ' (estimated)'}</span>`, 'label city dot');
    }
  }

  function moveVessel(event, t) {
    if (!guide.path || t === undefined) return;
    cancelAnimationFrame(frame);
    if (!vessel) {
      vesselAt = event.stops[0].t;
      vessel = L.marker(pointAlong(guide.path, vesselAt), {
        pane: 'labels', interactive: false, keyboard: false, zIndexOffset: 1000,
        icon: icon(event.ships ? shipSvg : '<i></i>', event.ships ? 'ship lead' : 'traveller'),
      }).addTo(guideLayer);
    }
    const from = vesselAt;
    const start = performance.now();
    const length = reducedMotion.matches ? 1 : 1800;
    const step = (time) => {
      const f = Math.min(Math.max((time - start) / length, 0), 1);
      vesselAt = from + (t - from) * (1 - (1 - f) ** 3);
      vessel?.setLatLng(pointAlong(guide.path, vesselAt));
      if (f < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  function switchTo(next) {
    mode = next;
    map.closePopup();
    map.invalidateSize({ animate: false, pan: false });
    toggle(worldLayer, next === 'world');
    toggle(guideLayer, next === 'guide');
    layers.show(next === 'world');
    updateLayers();
    updateFurniture();
  }

  function calloutMarker(place) {
    return L.marker([place.lat, place.lng], {
      pane: 'labels', interactive: false, keyboard: false,
      icon: icon(`<svg width="40" height="46"><path d="M2 45 24 2h14z" fill="#fff" stroke="#24303c" stroke-width="1.2"/></svg><span>${esc(place.name)}</span>`, 'callout-pin'),
    });
  }

  function groupMarker(group, isLead) {
    const [lead] = group;
    const count = group.length;
    const name = count > 1 ? `${count} stories near ${lead.place.name}` : `${lead.severity ? `${lead.severity} severity` : 'severity not rated'}: ${lead.title}`;
    const marker = L.marker([lead.place.lat, lead.place.lng], {
      icon: icon(`<i class="pulse"></i><b>${count > 1 ? count : ''}</b>`, `pin ${lead.severity ?? 'unrated'}${count > 1 ? ' many' : ''}${isLead ? ' lead' : ''}`, [28, 28]),
      zIndexOffset: { high: 200, medium: 100, low: 0 }[lead.severity] ?? 0,
    });
    if (count > 1) {
      const list = document.createElement('div');
      list.className = 'cluster';
      list.innerHTML = html`<strong>${lead.place.name}</strong>${group.map((e) => html`<a href="#/story/${e.id}">${e.title}</a>`)}`;
      return pressable(bindDetail(marker, () => list, layers.room), name);
    }
    marker.bindTooltip(esc(lead.title), { direction: 'top', offset: [0, -12], className: 'tip' });
    marker.on('click', () => onOpen(lead.id));
    return pressable(marker, name, () => onOpen(lead.id));
  }

  /** Draws the stories whose layers are on. The key holds everything a pin displays, so refreshed content replaces the old pin. */
  function drawPins() {
    const groups = new Map(groupByPlace(layers.visible()).map((group) => {
      const isLead = group.includes(featuredStory);
      const content = group.map((e) => [e.id, e.title, e.severity, e.place.name]);
      return [JSON.stringify([isLead, group[0].place.lat, group[0].place.lng, content]), { group, isLead }];
    }));
    for (const [key, pin] of pins) {
      if (!groups.has(key)) { worldLayer.removeLayer(pin); pins.delete(key); }
    }
    for (const [key, { group, isLead }] of groups) {
      if (pins.has(key)) continue;
      const pin = L.layerGroup([groupMarker(group, isLead)]);
      if (isLead) pin.addLayer(calloutMarker(featuredStory.place));
      worldLayer.addLayer(pin);
      pins.set(key, pin);
    }
  }

  return {
    showWorld() {
      const first = mode === null;
      guideLayer.clearLayers();
      cancelAnimationFrame(frame);
      switchTo('world');
      worldView(!first);
      const image = regionImage;
      map.once('moveend', () => { if (mode === 'world' && regionImage === image) { image?.remove(); regionImage = null; } });
    },
    showGuide(event) {
      const first = mode === null;
      guide = { event, path: null };
      view = 'relief';
      map.setMinZoom(1);
      drawGuide(event);
      switchTo('guide');
      go(event.region.focus, guideZoom(event.region), !first);
    },
    resetGuide: () => guide && go(guide.event.region.focus, guideZoom(guide.event.region)),
    showStop(event, stop) {
      go(stop.at, guideZoom(event.region) + 0.6);
      moveVessel(event, stop.t);
    },
    endTour() {
      cancelAnimationFrame(frame);
      vessel?.remove();
      vessel = null;
      this.resetGuide();
    },
    setView(next) { view = next; updateLayers(); },
    setEvents(events, featured) {
      featuredStory = featured;
      layers.setEvents(events);
      drawPins();
    },
    zoomIn: () => map.zoomIn(),
    zoomOut: () => map.zoomOut(),
    resize() {
      map.invalidateSize({ animate: false, pan: false });
      if (mode === 'world') worldView(false);
      else if (guide) go(guide.event.region.focus, guideZoom(guide.event.region), false);
    },
    refreshFurniture: updateFurniture,
  };
}

export const insetMarkup = `<svg viewBox="0 0 360 172" aria-hidden="true"><path d="${landPath}"/><rect/></svg>`;
