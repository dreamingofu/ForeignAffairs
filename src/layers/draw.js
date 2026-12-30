// Background marks and lines on the world map, and popups that also work from the keyboard.
import L from 'leaflet';
import { esc, html } from '../lib/html.js';
import { chokepoints, storiesNaming } from './chokepoints.js';
import { BACKGROUND } from './lib.js';
import { chokepointDetail, pairName, tieDetail } from './views.js';

const TIMELINE = 92; // Height kept free for the timeline when a popup moves the map.

/** Gives a pin its name, and makes Enter and Space do what a click does. Leaflet does neither for these icons. */
export function pressable(marker, label, onPress) {
  marker.on('add', () => {
    const pin = marker.getElement();
    pin.setAttribute('aria-label', label);
    pin.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (onPress) { onPress(); return; }
      marker.openPopup();
      const box = marker.getPopup().getElement();
      box.onkeydown = (press) => {
        if (press.key !== 'Escape') return;
        press.stopPropagation();
        marker.closePopup();
        pin.focus();
      };
      box.querySelector('.leaflet-popup-content a, .leaflet-popup-close-button')?.focus({ preventScroll: true });
    });
  });
  return marker;
}

/** `content` is read each time the popup opens. `edge` gives the width the open panel covers on the right. */
export function bindDetail(layer, content, edge, maxWidth = 280) {
  return layer.bindPopup(() => {
    layer.getPopup().options.autoPanPaddingBottomRight = [edge() + 10, TIMELINE];
    return content();
  }, { maxWidth, autoPanPaddingTopLeft: [70, 76] });
}

export function drawChokepoints(edge) {
  let events = [];
  const naming = (place) => storiesNaming(place, events);
  const key = (place) => JSON.stringify(naming(place).map((e) => [e.id, e.title]));
  const marks = chokepoints.map((place) => {
    const marker = L.marker(place.at, {
      zIndexOffset: -400, // Stories lie on top. The name below the mark stays free.
      icon: L.divIcon({ html: String(html`<i></i><span>${place.short}</span>`), className: 'choke', iconSize: [24, 24] }),
    });
    bindDetail(marker, () => String(chokepointDetail(place, naming(place))), edge);
    return { place, marker: pressable(marker, `${place.name}, background`), key: key(place) };
  });
  return {
    group: L.layerGroup(marks.map((m) => m.marker)),
    setEvents(next) {
      events = next;
      for (const mark of marks) {
        const now = key(mark.place);
        if (now !== mark.key && mark.marker.isPopupOpen()) mark.marker.getPopup().update();
        mark.key = now;
      }
    },
  };
}

export function drawTies(id, ties, edge) {
  const { label, color, dash } = BACKGROUND[id];
  const group = L.layerGroup();
  const plain = { interactive: false, lineCap: 'butt', smoothFactor: 0.5 };
  for (const tie of ties) for (const shift of tie.copies) {
    const line = tie.line.map(([lat, lng]) => [lat, lng + shift]);
    group.addLayer(L.polyline(line, { ...plain, color: '#fff', weight: 5, opacity: 0.75 }));
    group.addLayer(L.polyline(line, { ...plain, color, dashArray: dash, weight: 2.6 }));
    for (const end of [line[0], line.at(-1)]) group.addLayer(L.circleMarker(end, { interactive: false, radius: 4, weight: 1.5, color: '#fff', fillColor: color, fillOpacity: 1 }));
    // A wide unseen line makes the thin one easy to click. The panel lists the same records for the keyboard.
    const hit = L.polyline(line, { color: '#000', opacity: 0, weight: 16 })
      .bindTooltip(`${esc(pairName(tie))}<br>${esc(label)}`, { sticky: true, className: 'tip' });
    group.addLayer(bindDetail(hit, () => String(tieDetail(tie)), edge, 300));
  }
  return group;
}
