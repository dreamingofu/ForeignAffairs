// Mounts and updates the interactive historical indicators block inside a country page's #money section.
import data from './data.json';
import {
  CHART_BOX,
  DEFAULT_RANGE,
  INDICATORS,
  chartGeometry,
  findAnchor,
  rangeFor,
  sliceSeries,
  yearIndexFromX,
} from './lib.js';
import { renderReadout, trendsView } from './views.js';

const meta = { updated: data.updated, years: data.years, indicators: data.indicators };
const [firstYear, lastYear] = meta.years;
let saved = null;

function updateActiveYear(root, slug, entry, state, year) {
  const fromYear = Math.max(firstYear, rangeFor(state.range).from);
  const clamped = Math.max(fromYear, Math.min(lastYear, year));
  state.activeYear = clamped;
  if (saved?.slug === slug) saved.activeYear = clamped;

  const slider = root.querySelector('#trends-year-slider');
  if (slider && Number(slider.value) !== clamped) slider.value = String(clamped);

  const readout = root.querySelector('#trends-readout');
  if (readout) readout.innerHTML = renderReadout(entry, firstYear, lastYear, clamped);

  for (const ind of INDICATORS) {
    const svg = root.querySelector(`[data-trends-svg="${ind.key}"]`);
    if (!svg) continue;
    const series = sliceSeries(entry, ind.key, firstYear, lastYear, fromYear);
    const geom = chartGeometry(series.values, series.years, CHART_BOX);
    if (!geom.hasData) continue;
    const idx = Math.max(0, Math.min(series.years.length - 1, series.years.indexOf(clamped)));
    const x = geom.xFor(idx).toFixed(1);
    const baselineY = geom.padTop + geom.plotHeight;
    const val = series.values[idx];
    const y = (val === null ? baselineY : geom.yFor(val)).toFixed(1);

    const cursor = svg.querySelector('.trends-cursor');
    if (cursor) {
      cursor.setAttribute('x1', x);
      cursor.setAttribute('x2', x);
    }
    const dot = svg.querySelector('.trends-active-dot');
    if (dot) {
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', y);
      dot.setAttribute('fill', val === null ? '#ffffff' : ind.color);
    }
  }

  for (const row of root.querySelectorAll('[data-trends-row]')) {
    row.classList.toggle('is-active', Number(row.dataset.trendsRow) === clamped);
  }
}

export function mountTrends(page, place) {
  if (!page || !place) return null;
  const section = page.querySelector('#money')?.closest('section');
  if (!section) return null;

  section.querySelector('.trends-mount')?.remove();

  const entry = data.countries[place.slug];
  const state = saved?.slug === place.slug
    ? { range: saved.range, activeYear: saved.activeYear }
    : { range: DEFAULT_RANGE, activeYear: lastYear };
  saved = { slug: place.slug, ...state };

  const mount = document.createElement('div');
  mount.className = 'trends-mount';

  const render = (focusRangeKey) => {
    const tableOpen = Boolean(mount.querySelector('.trends-table-details')?.open);
    mount.innerHTML = trendsView(place, entry, meta, state);
    if (tableOpen) {
      const details = mount.querySelector('.trends-table-details');
      if (details) details.open = true;
    }
    if (focusRangeKey) {
      mount.querySelector(`[data-trends-range="${focusRangeKey}"]`)?.focus({ preventScroll: true });
    }
  };

  render();

  if (entry) {
    mount.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-trends-range]');
      if (!btn || btn.dataset.trendsRange === state.range) return;
      state.range = btn.dataset.trendsRange;
      const fromYear = Math.max(firstYear, rangeFor(state.range).from);
      if (state.activeYear < fromYear || state.activeYear > lastYear) state.activeYear = lastYear;
      saved = { slug: place.slug, ...state };
      render(state.range);
    });

    mount.addEventListener('input', (event) => {
      if (event.target.id !== 'trends-year-slider') return;
      const year = Number(event.target.value);
      if (!Number.isFinite(year)) return;
      saved = { slug: place.slug, range: state.range, activeYear: year };
      updateActiveYear(mount, place.slug, entry, state, year);
    });

    const handlePointer = (event) => {
      const svg = event.target.closest?.('[data-trends-svg]');
      if (!svg) return;
      const fromYear = Math.max(firstYear, rangeFor(state.range).from);
      const count = lastYear - fromYear + 1;
      const rect = svg.getBoundingClientRect();
      const idx = yearIndexFromX(event.clientX, rect, CHART_BOX, count);
      const year = fromYear + idx;
      if (year !== state.activeYear) {
        saved = { slug: place.slug, range: state.range, activeYear: year };
        updateActiveYear(mount, place.slug, entry, state, year);
      }
    };
    mount.addEventListener('pointermove', handlePointer);
    mount.addEventListener('pointerdown', handlePointer);
  }

  const anchor = findAnchor(section);
  if (anchor) anchor.before(mount);
  else section.append(mount);
  return mount;
}
