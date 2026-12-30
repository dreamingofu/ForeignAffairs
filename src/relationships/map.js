// The relationship map: the bundled relief and borders, a dot for every place and a line per relationship type.
import L from 'leaflet';
import { esc, html } from '../lib/html.js';
import { TYPES, arc, longitudes, nearest } from './lib.js';
import { isContested, lineRecords, stageText, transferSides } from './views.js';

const CREDIT = 'Relief: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen terrain tiles</a>, <a href="https://earthdata.nasa.gov/gibs">NASA GIBS</a>, <a href="https://www.naturalearthdata.com">Natural Earth</a>';
const CONTESTED = '12 5 2 5'; // Unlike the dashes that mark a type.
const COPIES = [-360, 0, 360]; // Lines may cross the Pacific, so the world repeats on both sides.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function createMap(element, { directory, onPartner, onCountry }) {
  const map = L.map(element, {
    zoomControl: false, attributionControl: false, zoomSnap: 0, zoomDelta: 0.8, wheelPxPerZoomLevel: 90,
    maxZoom: 6, maxBounds: [[-85, -400], [82.5, 400]], maxBoundsViscosity: 1,
  }).setView([22, 12], 2);
  L.control.attribution({ position: 'bottomright', prefix: '<a href="https://leafletjs.com">Leaflet</a>' }).addTo(map);
  for (const [name, z] of [['world', 200], ['borders', 240]]) {
    map.createPane(name).style.zIndex = z;
    map.getPane(name).style.pointerEvents = 'none';
  }
  for (const shift of COPIES) {
    L.imageOverlay('/maps/world.webp', [[-85.0511, -180 + shift], [85.0511, 180 + shift]], { pane: 'world', attribution: CREDIT }).addTo(map);
  }
  const renderer = L.canvas({ pane: 'borders', padding: 0.2 });
  fetch('/maps/borders.json').then((r) => r.json()).then((geometry) => {
    for (const shift of COPIES) {
      L.geoJSON(geometry, {
        renderer, interactive: false, coordsToLatLng: ([lng, lat]) => L.latLng(lat, lng + shift),
        style: { color: '#5d6468', weight: 0.75, opacity: 0.75 },
      }).addTo(map);
    }
  }).catch(() => { /* Borders are decorative; the map stays usable without them. */ });

  const drawn = L.layerGroup().addTo(map);
  let target = null;

  function refit(animate = true) {
    map.invalidateSize({ animate: false, pan: false }); // The key below the map comes, goes and wraps.
    const { x, y } = map.getSize();
    map.setMinZoom(Math.log2((y * 1.08) / 256)); // The world always fills the height.
    const move = animate && !reducedMotion.matches;
    if (!target) { map.setView([22, 12], Math.log2(Math.max(x, y * 1.08) / 256), { animate: move }); return; }
    // Room for the buttons at the top right and for the names below the pins.
    const options = { paddingTopLeft: [70, 80], paddingBottomRight: [80, 50], maxZoom: 4.4 };
    if (move) map.flyToBounds(target, { ...options, duration: 0.9 });
    else map.fitBounds(target, { ...options, animate: false });
  }

  /** A place without a line. With a country open, it completes a pair. The wide unseen circle lies below the lines. */
  function dot(c, at, place) {
    const choose = () => (place ? onPartner(c.slug) : onCountry(c.slug));
    const tip = place ? `${esc(c.name)}<br><small>Compare with ${esc(place.name)}</small>` : esc(c.name);
    const circle = (style) => L.circleMarker(at, style).bindTooltip(tip, { direction: 'top', offset: [0, -4], className: 'tip' }).on('click', choose);
    return {
      area: circle({ radius: 10, stroke: false, fillColor: '#000', fillOpacity: 0 }),
      mark: circle({ radius: 4, weight: 1, color: '#fff', fillColor: '#33404e', fillOpacity: 0.85 }),
    };
  }

  /** An arrow on the open pair's line, for a direction that a record states. */
  function arrow(line, index, forward, { color, hollow }) {
    const [a, b] = [line[index - 1], line[index + 1]].map((point) => map.project(point, 4));
    const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI + (forward ? 0 : 180);
    return L.marker(line[index], {
      interactive: false, keyboard: false, zIndexOffset: 500,
      icon: L.divIcon({ className: 'tie-arrow', iconSize: [22, 22], html: String(html`<svg aria-hidden="true" width="22" height="22" viewBox="-11 -11 22 22"><path transform="rotate(${Math.round(angle)})" d="M9 0-6 8-3 0-6-8z" fill="${hollow ? '#fff' : color}" stroke="${hollow ? color : '#fff'}" stroke-width="2" stroke-linejoin="round"/></svg>`) }),
    });
  }

  function pin(at, name, className, onClick) {
    const marker = L.marker(at, {
      keyboard: Boolean(onClick), interactive: Boolean(onClick), zIndexOffset: !onClick ? 2000 : className.includes('dated') ? 1000 : 0,
      icon: L.divIcon({ html: String(html`<i></i><span>${name}</span>`), className: `tie-pin ${className}`, iconSize: [24, 24] }),
    }).on('click', () => onClick?.());
    // Leaflet makes the marker focusable but does not act on the keyboard.
    if (onClick) {
      marker.on('add', () => marker.getElement().addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClick(); }
      }));
    }
    return marker;
  }

  /** Moves a name to a free side of its dot when it would cover another name or slip behind the buttons. */
  function placeNames() {
    const taken = [...document.querySelectorAll('.key, .zoom, .refit')].map((el) => el.getBoundingClientRect());
    const hits = (a) => taken.some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
    for (const el of element.querySelectorAll('.tie-pin.home, .tie-pin.chosen, .tie-pin.dated:not(.chosen)')) {
      const name = el.querySelector('span');
      const free = ['', 'up', 'right', 'left'].find((side) => { el.dataset.side = side; return !hits(name.getBoundingClientRect()); });
      if (free === undefined) el.dataset.side = '';
      taken.push(name.getBoundingClientRect());
    }
  }
  map.on('zoomend moveend', placeNames);

  return {
    refit,
    zoomIn: () => map.zoomIn(),
    zoomOut: () => map.zoomOut(),
    /** `links` are the visible partners. `other` is the partner being read about, if any. */
    show(place, links = [], other = '') {
      drawn.clearLayers();
      const home = place?.at[0];
      const at = (slug) => directory.find((c) => c.slug === slug).at[0];
      const far = links.map((l) => at(l.slug)[1]);
      // An open pair takes the short way round. Laid out with every other partner, it could end up off the map.
      const lngs = !home ? [] : other ? far.map((lng) => nearest(home[1], lng)) : longitudes(home[1], far);
      const spots = new Map(links.map((l, i) => [l.slug, [at(l.slug)[0], lngs[i]]]));
      const joined = new Set([place?.slug, ...links.map((l) => l.slug)]);
      const bounds = home && L.latLngBounds([home, ...(spots.has(other) ? [spots.get(other)] : spots.values())]);
      const middle = bounds ? bounds.getCenter().lng : 0;
      const dots = directory.filter((c) => !joined.has(c.slug)).map((c) => dot(c, [c.at[0][0], nearest(middle, c.at[0][1])], place));
      for (const { area } of dots) drawn.addLayer(area);
      if (!place) { for (const { mark } of dots) drawn.addLayer(mark); target = null; return; }

      // Lines first and the chosen partner last, so that it lies on top.
      for (const link of links.toSorted((a, b) => (a.slug === other) - (b.slug === other))) {
        const spot = spots.get(link.slug);
        const chosen = link.slug === other;
        const faded = other && !chosen;
        link.types.forEach((type, i) => {
          const line = arc(home, spot, 0.12 + i * Math.min(0.07, 0.36 / link.types.length), { wrap: false });
          const { color, dash, label } = TYPES[type];
          const own = lineRecords(link, type);
          const unsettled = own.length > 0 && own.every(isContested);
          const moved = own.filter((r) => { const sides = transferSides(r, directory); return sides && [sides.from.slug, sides.to.slug].every((s) => s === place.slug || s === link.slug); });
          const plain = { interactive: false, lineCap: 'butt', smoothFactor: 0.2 };
          if (!faded) drawn.addLayer(L.polyline(line, { ...plain, color: '#fff', weight: chosen ? 7 : 4.5, opacity: 0.75 }));
          drawn.addLayer(L.polyline(line, { ...plain, color, dashArray: unsettled ? CONTESTED : dash, weight: chosen ? 4 : 2.4, opacity: faded ? 0.25 : 1 }));
          // A wide unseen line makes the thin one easy to click.
          drawn.addLayer(L.polyline(line, { color: '#000', opacity: 0, weight: 14 })
            .bindTooltip([`${esc(link.name)}: ${esc(label)}${unsettled ? ', alleged or disputed' : ''}`,
              ...[...new Set(moved.map((r) => { const { from, to } = transferSides(r, directory); return `${from.name} to ${to.name}: ${stageText(r)}`; }))].map((text) => `<small>${esc(text)}</small>`)].join('<br>'), { sticky: true, className: 'tip' }).on('click', () => onPartner(link.slug)));
          if (!chosen) return;
          line.forEach((point) => bounds.extend(point));
          const ways = [true, false].map((forward) => ({ forward, records: moved.filter((r) => (r.transfer.from === place.slug) === forward) })).filter((way) => way.records.length);
          ways.forEach(({ forward, records }, n) => drawn.addLayer(arrow(line, ways.length === 1 ? 20 : [26, 14][n], forward, { color, hollow: records.every(isContested) })));
        });
        drawn.addLayer(pin(spot, link.name, `${link.records?.length ? 'dated' : 'traded'}${chosen ? ' chosen' : ''}${faded ? ' faded' : ''}`, () => onPartner(link.slug)));
      }
      for (const { mark } of dots) drawn.addLayer(mark);
      drawn.addLayer(pin(home, place.name, 'home'));
      target = bounds;
      placeNames();
    },
    resize: () => refit(false),
  };
}
