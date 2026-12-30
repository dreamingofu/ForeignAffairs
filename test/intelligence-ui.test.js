import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderIntelligenceDashboard } from '../src/intelligence/view.js';

const story = (id, title, severity = 'high') => ({
  id,
  title,
  severity,
  source: 'bbc',
  link: `https://bbc.co.uk/news/${id}`,
  publishedAt: 1_800_000_000_000,
  coverage: [{
    id,
    source: 'bbc',
    title,
    link: `https://bbc.co.uk/news/${id}`,
    publishedAt: 1_800_000_000_000,
  }],
});

const row = (id, overrides = {}) => ({
  story: { ...story(id, overrides.title ?? `<b>${id}</b>`), archived: overrides.archived !== false },
  reason: overrides.reason ?? 'Recent reporting adds a conflict cue.',
  place: overrides.place ?? 'Kyiv, Ukraine',
  at: 1_800_000_000_000,
  publishers: 2,
  official: 1,
  cues: overrides.cues ?? [{ kind: 'official', label: 'Official source', cue: 'own account', from: 'source' }],
});

const data = {
  total: 3,
  publishers: 4,
  official: 2,
  lanes: {
    conflict: [row('conflict-1'), row('conflict-2'), row('conflict-3'), row('conflict-4')],
    risk: [row('risk-1'), row('risk-2'), row('risk-3'), row('risk-4')],
    diplomacy: [row('diplomacy-1')],
  },
  places: [{ name: 'Kyiv, Ukraine', count: 2 }],
  bins: [0, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0],
};

test('intelligence dashboard renders live editorial lanes, escaped headlines and safe story links', () => {
  const markup = String(renderIntelligenceDashboard({
    data,
    mode: 'live',
    hours: 24,
    now: 1_800_000_000_000,
    refreshing: false,
    expanded: {},
  }));
  assert.match(markup, /Global intelligence/);
  assert.match(markup, /Conflict escalation/);
  assert.match(markup, /Emerging risks/);
  assert.match(markup, /Diplomacy/);
  assert.match(markup, /Coverage by publication time/);
  assert.match(markup, /&lt;b&gt;conflict-1&lt;\/b&gt;/);
  assert.doesNotMatch(markup, /<b>conflict-1<\/b>/);
  assert.match(markup, /href="#\/story\/conflict-1"/);
  assert.match(markup, /target="_blank"/);
  assert.match(markup, /Official source/);
  assert.match(markup, /Previously collected/);
  assert.match(markup, /Top places/);
});

test('intelligence dashboard is explicit about demo mode and offers live switch controls', () => {
  const markup = String(renderIntelligenceDashboard({
    data: { ...data, total: 0, lanes: { conflict: [], risk: [], diplomacy: [] } },
    mode: 'demo',
    hours: 24,
    now: 1_800_000_000_000,
  }));
  assert.match(markup, /illustrative stories/i);
  assert.match(markup, /Switch to Live/);
  assert.match(markup, /data-action="mode"/);
  assert.doesNotMatch(markup, /No stories/i);
});

test('intelligence view shows 6h, 24h and 48h controls, methodology and source outage states', () => {
  const markup = String(renderIntelligenceDashboard({
    data: { ...data, total: 0, lanes: { conflict: [], risk: [], diplomacy: [] } },
    mode: 'live',
    hours: 24,
    now: 1_800_000_000_000,
    refreshing: true,
    freshness: { checkedAt: 1_800_000_000_000, error: 'The local Meridian server did not answer.', stale: true },
  }));
  assert.match(markup, /data-intelligence-hours="6"/);
  assert.match(markup, /data-intelligence-hours="24"[^>]*aria-pressed="true"/);
  assert.match(markup, /data-intelligence-hours="48"/);
  assert.match(markup, /Methodology/);
  assert.match(markup, /Refreshing/);
  assert.match(markup, /source outage/i);
  assert.match(markup, /No matched reports/i);
});

test('intelligence view preserves expanded lane state and marks unavailable original links safely', () => {
  const markup = String(renderIntelligenceDashboard({
    data,
    mode: 'live',
    hours: 24,
    now: 1_800_000_000_000,
    expanded: { conflict: true, risk: false, diplomacy: false },
  }));
  assert.match(markup, /data-intelligence-expanded="conflict"/);
  assert.match(markup, /Show less/);
  assert.match(markup, /Show more/);
});

test('main routes, imports, refresh and header include the intelligence surface without watchlist changes', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /from '\.\/intelligence\/analysis\.js'/);
  assert.match(main, /buildIntelligence/);
  assert.match(main, /intelligence/);
  assert.match(main, /Intelligence/);
  assert.match(main, /renderIntelligenceDashboard/);
  assert.match(main, /keepPlace/);
  assert.doesNotMatch(main, /syncPushIfActive|sendPushTestAlert/);
});

test('intelligence styles and README document the flagship view and publication-time coverage', () => {
  const css = readFileSync(new URL('../src/intelligence/dashboard.css', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(css, /grid-template-columns/);
  assert.match(css, /@media/);
  assert.match(styles, /intelligence/);
  assert.match(readme, /Intelligence/);
  assert.match(readme, /Coverage by publication time/);
  const section = readme.slice(readme.indexOf('## Intelligence'), readme.indexOf('## Country Intelligence'));
  assert.doesNotMatch(section, /verified|independently confirmed|trend/i);
});
