// Pure data shaping, formatting and SVG geometry helpers for historical World Bank indicators.

export const INDICATORS = [
  {
    key: 'gdp',
    code: 'NY.GDP.MKTP.CD',
    title: 'GDP',
    unit: 'current US dollars',
    explanation: 'Gross domestic product in current US dollars. Changes combine output, inflation and exchange-rate moves, so they do not measure real growth.',
    color: '#0b4eae',
  },
  {
    key: 'trade',
    code: 'NE.TRD.GNFS.ZS',
    title: 'Trade',
    unit: 'percent of GDP',
    explanation: 'Exports plus imports of goods and services divided by GDP. Values can exceed 100 percent in trade hubs or years with sharp currency shifts.',
    color: '#136f63',
  },
  {
    key: 'population',
    code: 'SP.POP.TOTL',
    title: 'Population',
    unit: 'total residents',
    explanation: 'Midyear total population estimate covering all residents regardless of legal status or citizenship.',
    color: '#334155',
  },
];

export const RANGES = [
  { key: '2015', from: 2015, label: '2015 to 2025' },
  { key: '2000', from: 2000, label: '2000 to 2025' },
];

export const DEFAULT_RANGE = '2000';
export const CHART_BOX = { width: 680, height: 128, padLeft: 54, padRight: 14, padTop: 12, padBottom: 24 };

const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const fixed = (n, d) => Number(n.toFixed(d)).toString();
const cleanNum = (n, d) => n.toFixed(d).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
const normName = (name) => String(name ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[’‘]/g, "'")
  .replace(/^The |, The$/g, '')
  .toLowerCase();

export function longDate(iso) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function rangeFor(key) {
  return RANGES.find((r) => r.key === key) ?? RANGES[1];
}

export function formatCompact(key, value) {
  if (value === null || value === undefined) return 'No data';
  if (key === 'trade') return `${value.toFixed(1)}%`;
  if (key === 'gdp') {
    if (value >= 1e12) return `$${(value / 1e12).toFixed(1)} trillion`;
    if (value >= 1e9) return `$${(value / 1e9).toFixed(1)} billion`;
    if (value >= 1e6) return `$${(value / 1e6).toFixed(1)} million`;
    if (value >= 1e3) return `$${Math.round(value / 1e3)} thousand`;
    return `$${intFmt.format(value)}`;
  }
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)} billion`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(1)} million`;
  return intFmt.format(value);
}

export function formatAxis(key, value) {
  if (key === 'trade') return `${cleanNum(value, 1)}%`;
  const prefix = key === 'gdp' ? '$' : '';
  if (value === 0) return `${prefix}0`;
  if (value >= 1e12) return `${prefix}${cleanNum(value / 1e12, 1)}T`;
  if (value >= 1e9) return `${prefix}${cleanNum(value / 1e9, 1)}B`;
  if (value >= 1e6) return `${prefix}${cleanNum(value / 1e6, 1)}M`;
  if (value >= 1e3) return `${prefix}${cleanNum(value / 1e3, 1)}k`;
  return `${prefix}${cleanNum(value, 0)}`;
}

export function formatExact(key, value) {
  if (value === null || value === undefined) return 'No data';
  if (key === 'gdp') return `$${intFmt.format(value)}`;
  if (key === 'trade') return `${value.toFixed(2)}%`;
  return intFmt.format(value);
}

export function formatRangeSpan(years) {
  if (!years.length) return '';
  const sorted = [...years].sort((a, b) => a - b);
  const runs = [];
  let start = sorted[0];
  let end = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      runs.push(start === end ? `${start}` : `${start} to ${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  runs.push(start === end ? `${start}` : `${start} to ${end}`);
  return runs.join(', ');
}

export function niceMax(maxVal) {
  if (maxVal === null || maxVal === undefined || !Number.isFinite(maxVal) || maxVal <= 0) return null;
  const exp = Math.floor(Math.log10(maxVal));
  const base = 10 ** exp;
  const fraction = maxVal / base;
  const step = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => fraction <= s) ?? 10;
  return Number((step * base).toPrecision(12));
}

export function sliceSeries(entry, key, firstYear, lastYear, fromYear) {
  const start = Math.max(firstYear, fromYear);
  const years = [];
  const values = [];
  const gaps = [];
  let latest = null;
  for (let year = start; year <= lastYear; year += 1) {
    const value = entry?.[key]?.[year - firstYear] ?? null;
    years.push(year);
    values.push(value);
    if (value === null) gaps.push(year);
    else latest = { year, value };
  }
  return {
    years,
    values,
    gaps,
    reportedCount: years.length - gaps.length,
    totalCount: years.length,
    latest,
  };
}

export function buildSegments(points) {
  const segments = [];
  let current = [];
  for (const pt of points) {
    if (pt.y === null || pt.value === null) {
      if (current.length) {
        segments.push(makeSegment(current));
        current = [];
      }
    } else {
      current.push(pt);
    }
  }
  if (current.length) segments.push(makeSegment(current));
  return segments;
}

function makeSegment(points) {
  const path = points.length >= 2
    ? points.map((p, i) => `${i === 0 ? 'M' : 'L'}${fixed(p.x, 1)},${fixed(p.y, 1)}`).join('')
    : '';
  return { path, points };
}

export function chartGeometry(values, years, box = CHART_BOX) {
  const { width, height, padLeft, padRight, padTop, padBottom } = box;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const nonNull = values.filter((v) => v !== null && v !== undefined);
  const xFor = (i) => (years.length <= 1 ? padLeft + plotWidth / 2 : padLeft + (i / (years.length - 1)) * plotWidth);
  const max = nonNull.length ? niceMax(Math.max(...nonNull)) : null;

  if (!max) {
    return {
      ...box,
      plotWidth,
      plotHeight,
      max: null,
      ticks: [],
      segments: [],
      xFor,
      yFor: () => null,
      xLabels: [],
      gapIndices: years.map((_, i) => i),
      hasData: false,
    };
  }

  const yFor = (value) => (value === null || value === undefined ? null : padTop + plotHeight - (value / max) * plotHeight);
  const points = values.map((value, i) => ({ x: xFor(i), y: yFor(value), value, year: years[i], index: i }));
  const gapIndices = values.flatMap((v, i) => (v === null || v === undefined ? [i] : []));
  const xStep = years.length <= 12 ? 2 : 5;
  const xLabels = years.flatMap((year, i) => (
    year === years[0] || year === years.at(-1) || year % xStep === 0 ? [{ year, x: xFor(i), index: i }] : []
  ));
  // Avoid crowding when the final year sits one step after a round tick.
  const dedupedLabels = xLabels.filter((lbl, i, arr) => {
    const prev = arr[i - 1];
    return !prev || lbl.year === years.at(-1) || lbl.year - prev.year >= Math.max(1, xStep - 1);
  }).filter((lbl, i, arr) => {
    const next = arr[i + 1];
    return !next || next.x - lbl.x >= 32;
  });

  return {
    ...box,
    plotWidth,
    plotHeight,
    max,
    ticks: [0, max / 2, max],
    segments: buildSegments(points),
    xFor,
    yFor,
    xLabels: dedupedLabels,
    gapIndices,
    hasData: true,
  };
}

export function yearIndexFromX(clientX, rect, geom, count) {
  if (!rect || rect.width <= 0 || count <= 1) return 0;
  const svgX = ((clientX - rect.left) / rect.width) * geom.width;
  const ratio = (svgX - geom.padLeft) / geom.plotWidth;
  return Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1))));
}

export function worldBankUrl(code, indicatorCode) {
  const base = `https://data.worldbank.org/indicator/${indicatorCode}`;
  return code ? `${base}?locations=${encodeURIComponent(code)}` : base;
}

export function describeNotes(place, entry, fromYear, lastYear) {
  const notes = [];
  if (!entry) return notes;
  if (normName(entry.name) !== normName(place.name)) {
    notes.push(`Listed by the World Bank as ${entry.name}, code ${entry.code}.`);
  }
  if (entry.area) {
    notes.push(`Reporting area note. ${entry.area}`);
  }
  if (entry.fiscalYearEnd) {
    notes.push(`National accounts follow a fiscal year ending ${entry.fiscalYearEnd}.`);
  }
  if (entry.zeroYears) {
    for (const [key, yrs] of Object.entries(entry.zeroYears)) {
      const shown = yrs.filter((y) => y >= fromYear && y <= lastYear);
      if (!shown.length) continue;
      const ind = INDICATORS.find((item) => item.key === key);
      const label = ind ? ind.title.toLowerCase() : key;
      const reason = key === 'trade' ? 'because no trading economy has zero trade' : 'because zero is treated as missing';
      notes.push(`The World Bank file lists 0 for ${label} in ${formatRangeSpan(shown)}. Those years are shown as gaps ${reason}.`);
    }
  }
  return notes;
}

/** Finds where to insert the trends block inside #money without disturbing section links. */
export function findAnchor(section) {
  if (!section) return null;
  return section.querySelector('details.archive') ?? section.querySelector('.stamp') ?? null;
}
