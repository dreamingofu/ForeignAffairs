// Escaped markup for the inline historical World Bank indicators panel.
import { html, raw } from '../lib/html.js';
import {
  CHART_BOX,
  INDICATORS,
  RANGES,
  chartGeometry,
  describeNotes,
  formatAxis,
  formatCompact,
  formatExact,
  longDate,
  rangeFor,
  sliceSeries,
  worldBankUrl,
} from './lib.js';

const outside = raw('target="_blank" rel="noopener noreferrer"');
const WORLD_BANK_HOME = 'https://data.worldbank.org/';
const LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';
const fmtCoord = (n) => Number(n.toFixed(1)).toString();

function chartAriaLabel(place, ind, series, fromYear, lastYear) {
  if (!series.latest) {
    return `${ind.title} for ${place.name} from ${fromYear} to ${lastYear}. No published figures.`;
  }
  return `${ind.title} for ${place.name} from ${fromYear} to ${lastYear}. ${series.reportedCount} of ${series.totalCount} years reported. Latest reported figure is ${formatCompact(ind.key, series.latest.value)} in ${series.latest.year}.`;
}

function renderSvg(place, ind, series, activeYear, fromYear, lastYear) {
  const geom = chartGeometry(series.values, series.years, CHART_BOX);
  if (!geom.hasData) {
    return html`<div class="trends-empty">No published figures for ${place.name} between ${fromYear} and ${lastYear}.</div>`;
  }
  const activeIdx = Math.max(0, Math.min(series.years.length - 1, series.years.indexOf(activeYear)));
  const activeVal = series.values[activeIdx];
  const cursorX = fmtCoord(geom.xFor(activeIdx));
  const baselineY = fmtCoord(geom.padTop + geom.plotHeight);
  const activeY = activeVal === null ? null : fmtCoord(geom.yFor(activeVal));
  const showAllDots = series.years.length <= 12;

  return html`<svg class="trends-svg" data-trends-svg="${ind.key}" viewBox="0 0 ${geom.width} ${geom.height}" role="img" aria-label="${chartAriaLabel(place, ind, series, fromYear, lastYear)}">
    ${geom.ticks.map((tick) => {
      const y = fmtCoord(geom.yFor(tick));
      return html`<g class="trends-grid">
        <line x1="${geom.padLeft}" y1="${y}" x2="${geom.width - geom.padRight}" y2="${y}"/>
        <text x="${geom.padLeft - 8}" y="${Number(y) + 4}" text-anchor="end">${formatAxis(ind.key, tick)}</text>
      </g>`;
    })}
    ${geom.gapIndices.map((idx) => {
      const gx = fmtCoord(geom.xFor(idx));
      return html`<line class="trends-gap-tick" x1="${gx}" y1="${Number(baselineY) - 6}" x2="${gx}" y2="${baselineY}"/>`;
    })}
    ${geom.segments.map((seg) => html`
      ${seg.path && html`<path class="trends-line" stroke="${ind.color}" d="${seg.path}"/>`}
      ${seg.points.length === 1 && html`<circle class="trends-dot" cx="${fmtCoord(seg.points[0].x)}" cy="${fmtCoord(seg.points[0].y)}" r="3.2" fill="${ind.color}"/>`}
      ${showAllDots && seg.points.length > 1 && seg.points.map((pt) => html`<circle class="trends-dot" cx="${fmtCoord(pt.x)}" cy="${fmtCoord(pt.y)}" r="2.6" fill="${ind.color}"/>`)}
      ${!showAllDots && seg.points.length > 1 && html`<circle class="trends-dot" cx="${fmtCoord(seg.points.at(-1).x)}" cy="${fmtCoord(seg.points.at(-1).y)}" r="3" fill="${ind.color}"/>`}
    `)}
    ${geom.xLabels.map((lbl) => html`<text class="trends-xlabel" x="${fmtCoord(lbl.x)}" y="${geom.height - 6}" text-anchor="${lbl.index === 0 ? 'start' : lbl.index === series.years.length - 1 ? 'end' : 'middle'}">${lbl.year}</text>`)}
    <line class="trends-cursor" x1="${cursorX}" y1="${geom.padTop}" x2="${cursorX}" y2="${baselineY}"/>
    <circle class="trends-active-dot" cx="${cursorX}" cy="${activeY ?? baselineY}" r="4.5" fill="${activeY === null ? '#ffffff' : ind.color}" stroke="${ind.color}"/>
  </svg>`;
}

function renderChartCard(place, ind, series, activeYear, fromYear, lastYear) {
  const coverage = series.reportedCount === 0
    ? 'No data reported'
    : series.reportedCount === series.totalCount
      ? `${series.reportedCount} of ${series.totalCount} years`
      : `${series.reportedCount} of ${series.totalCount} years, gaps left blank`;
  return html`<figure class="trends-chart" data-trends-chart="${ind.key}">
    <figcaption class="trends-chart-head">
      <div>
        <span class="trends-chart-title">${ind.title}</span>
        <span class="trends-chart-unit">${ind.unit}</span>
      </div>
      <div class="trends-chart-stat">
        ${series.latest
          ? html`<strong>${formatCompact(ind.key, series.latest.value)}</strong><span class="trends-stat-meta">Latest in ${series.latest.year} · ${coverage}</span>`
          : html`<strong>No data</strong><span class="trends-stat-meta">${coverage}</span>`}
      </div>
    </figcaption>
    ${renderSvg(place, ind, series, activeYear, fromYear, lastYear)}
    <p class="trends-explain">${ind.explanation}</p>
  </figure>`;
}

export function renderReadout(entry, firstYear, lastYear, year) {
  return html`<span class="trends-readout-year">${year}</span>${INDICATORS.map((ind) => {
    const val = entry?.[ind.key]?.[year - firstYear] ?? null;
    return html`<span class="trends-readout-item">
      <span class="trends-swatch" style="background:${ind.color}" aria-hidden="true"></span>
      <span class="trends-readout-label">${ind.title}</span>
      <strong class="${val === null ? 'is-missing' : ''}">${formatCompact(ind.key, val)}</strong>
    </span>`;
  })}`;
}

function renderTable(place, entry, firstYear, lastYear, fromYear, activeYear) {
  const years = Array.from({ length: lastYear - fromYear + 1 }, (_, i) => fromYear + i);
  return html`<details class="trends-table-details">
    <summary>Exact annual figures, ${fromYear} to ${lastYear}</summary>
    <div tabindex="0" role="region" aria-labelledby="trends-table-caption" class="trends-table-wrap">
      <table class="trends-table">
        <caption id="trends-table-caption">${place.name} annual World Development Indicators from ${fromYear} to ${lastYear}. Dollar values are nominal current US dollars.</caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">GDP, current US$</th>
            <th scope="col">Trade, % of GDP</th>
            <th scope="col">Population</th>
          </tr>
        </thead>
        <tbody>
          ${years.map((year) => {
            const idx = year - firstYear;
            const gdp = entry?.gdp?.[idx] ?? null;
            const trade = entry?.trade?.[idx] ?? null;
            const pop = entry?.population?.[idx] ?? null;
            return html`<tr data-trends-row="${year}" class="${year === activeYear ? 'is-active' : ''}">
              <th scope="row">${year}</th>
              <td class="${gdp === null ? 'is-missing' : ''}">${formatExact('gdp', gdp)}</td>
              <td class="${trade === null ? 'is-missing' : ''}">${formatExact('trade', trade)}</td>
              <td class="${pop === null ? 'is-missing' : ''}">${formatExact('population', pop)}</td>
            </tr>`;
          })}
        </tbody>
      </table>
    </div>
  </details>`;
}

export function trendsView(place, entry, meta, state = {}) {
  const [firstYear, lastYear] = meta.years;
  const updated = longDate(meta.updated);

  if (!entry) {
    return html`<div class="trends trends-unavailable" data-trends-country="${place.slug}">
      <h3 class="trends-heading" id="trends-heading">Historical economic context</h3>
      <p class="trends-lead">The World Bank does not publish World Development Indicators series for ${place.name}. Missing coverage does not mean economic activity or population was zero.</p>
      <p class="trends-credit">Source is <a href="${WORLD_BANK_HOME}" ${outside}>World Development Indicators</a> from the World Bank, licensed under <a href="${LICENSE_URL}" ${outside}>CC BY 4.0</a>. Snapshot updated ${updated}.</p>
    </div>`;
  }

  const range = rangeFor(state.range);
  const fromYear = Math.max(firstYear, range.from);
  const activeYear = state.activeYear >= fromYear && state.activeYear <= lastYear ? state.activeYear : lastYear;
  const seriesMap = Object.fromEntries(INDICATORS.map((ind) => [ind.key, sliceSeries(entry, ind.key, firstYear, lastYear, fromYear)]));
  const notes = describeNotes(place, entry, fromYear, lastYear);
  const hasAnyGaps = INDICATORS.some((ind) => seriesMap[ind.key].gaps.length > 0);

  return html`<div class="trends" data-trends-country="${place.slug}" data-trends-from="${fromYear}" data-trends-to="${lastYear}">
    <div class="trends-head">
      <h3 class="trends-heading" id="trends-heading">Historical economic context</h3>
      <div class="trends-ranges" role="group" aria-label="Years shown">
        ${RANGES.map((r) => html`<button type="button" data-trends-range="${r.key}" aria-pressed="${String(r.key === range.key)}">${r.label}</button>`)}
      </div>
    </div>
    <p class="trends-lead">Annual World Development Indicators from the World Bank, updated ${updated}. Dollar figures are nominal and do not adjust for inflation or exchange-rate shifts. Lines break across missing years.</p>

    <div class="trends-inspect">
      <div class="trends-slider-row">
        <label for="trends-year-slider">Inspect year</label>
        <input id="trends-year-slider" type="range" min="${fromYear}" max="${lastYear}" step="1" value="${activeYear}" aria-describedby="trends-readout"/>
      </div>
      <output class="trends-readout" id="trends-readout" for="trends-year-slider" aria-live="polite">${renderReadout(entry, firstYear, lastYear, activeYear)}</output>
    </div>

    <div class="trends-charts">
      ${INDICATORS.map((ind) => renderChartCard(place, ind, seriesMap[ind.key], activeYear, fromYear, lastYear))}
    </div>

    ${hasAnyGaps && html`<p class="trends-gap-key">Short marks along the zero line show years with no published figure.</p>`}
    ${notes.length > 0 && html`<ul class="trends-notes" aria-label="Data notes">${notes.map((n) => html`<li>${n}</li>`)}</ul>`}

    ${renderTable(place, entry, firstYear, lastYear, fromYear, activeYear)}

    <div class="trends-sources">
      <p class="trends-credit">Source is World Development Indicators from the World Bank, licensed under <a href="${LICENSE_URL}" ${outside}>CC BY 4.0</a>. Snapshot updated ${updated}.</p>
      <ul class="trends-source-links" aria-label="World Bank indicator links">
        ${INDICATORS.map((ind) => html`<li><a href="${worldBankUrl(entry.code, ind.code)}" ${outside}>${ind.title} (${ind.code})</a></li>`)}
      </ul>
    </div>
  </div>`;
}
