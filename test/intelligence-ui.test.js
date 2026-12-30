import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as view from '../src/intelligence/view.js';

const { renderIntelligenceDashboard } = view;
const NOW = 1_800_000_000_000;
const nothing = { total: 0, publishers: 0, official: 0, lanes: { conflict: [], risk: [], diplomacy: [] }, places: [], bins: Array(12).fill(0) };
const live = (overrides = {}) => String(renderIntelligenceDashboard({ data, mode: 'live', hours: 24, now: NOW, ...overrides }));
/** What a reader sees or hears, without machine-readable attributes. */
const words = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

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

/* ---------- Freshness ---------- */

test('only a source that answered counts as a successful check', () => {
  assert.equal(view.lastSuccessfulCheck([]), null);
  assert.equal(view.lastSuccessfulCheck([{ id: 'bbc', fetchedAt: null, error: 'x' }]), null);
  assert.equal(view.lastSuccessfulCheck([{ id: 'bbc', fetchedAt: 5 }, { id: 'dw', fetchedAt: 9 }, { id: 'un', fetchedAt: null }]), 9);
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /checkedAt: lastSuccessfulCheck\(live\.sources\)/, 'a failed load must not pass its own time as a check');
});

test('a first load that fails shows neither a check time nor zero counts', () => {
  const server = { checkedAt: null, error: 'The local Meridian server did not answer.', sources: [] };
  const feeds = { checkedAt: NOW, error: null, sources: [{ id: 'bbc', fetchedAt: null, stale: false, error: 'Timed out.' }, { id: 'dw', fetchedAt: null, stale: false, error: 'Timed out.' }] };
  for (const freshness of [server, feeds]) {
    const markup = live({ data: nothing, freshness });
    assert.match(markup, /Source outage/);
    assert.match(markup, /No successful check yet/);
    assert.doesNotMatch(markup, /[Cc]hecked \d/);
    assert.doesNotMatch(markup, /<strong>0<\/strong>|0 reports|No matched reports|No place estimates/);
    assert.doesNotMatch(markup, /intel-histogram/);
  }
});

test('loading and demo do not claim zero reports either', () => {
  for (const markup of [live({ data: nothing, freshness: { checkedAt: null, error: null, sources: [], loading: true } }), live({ data: nothing, mode: 'demo' })]) {
    assert.doesNotMatch(markup, /<strong>0<\/strong>|0 reports|No matched reports|intel-histogram/);
  }
});

test('a successful check that matched nothing does report zero', () => {
  const markup = live({ data: nothing, freshness: { checkedAt: NOW, error: null, sources: [{ id: 'bbc', fetchedAt: NOW, error: null }] } });
  assert.match(markup, /Checked \d\d:\d\d/);
  assert.match(markup, /<strong>0<\/strong>/);
  assert.match(markup, /No matched reports/);
  assert.doesNotMatch(markup, /Source outage/);
});

test('when every source is stale, the last check is labelled as past and nothing is reported as zero', () => {
  const stale = (id) => ({ id, fetchedAt: NOW - 60e3, stale: true, error: 'Timed out.' });
  const markup = live({ data: nothing, freshness: { checkedAt: NOW - 60e3, error: null, stale: true, sources: [stale('bbc'), stale('dw')] } });
  assert.match(markup, /Last checked [^<]*\d\d:\d\d/);
  assert.match(markup, /Source outage/);
  assert.doesNotMatch(markup, /<strong>0<\/strong>|0 reports|No matched reports|No place estimates|intel-histogram|not checked yet/i);
});

test('a partial outage names sources that never answered or went stale, and says their reports are left out', () => {
  const markup = live({ freshness: { checkedAt: NOW, error: null, stale: true, sources: [
    { id: 'bbc', fetchedAt: NOW, stale: false, error: null },
    { id: 'dw', fetchedAt: NOW - 3600e3, stale: true, error: 'Timed out.' },
    { id: 'fcdo', fetchedAt: null, stale: false, error: 'Timed out.' },
  ] } });
  const banner = words(markup.match(/<div class="intel-outage"[\s\S]*?<\/div>/)[0]);
  assert.match(banner, /2 of 3 sources/);
  assert.match(banner, /DW/);
  assert.match(banner, /UK Foreign Office/);
  assert.match(banner, /left out/);
  assert.doesNotMatch(markup, /remain visible|Showing retained reports/);
  const list = words(markup.match(/<details class="intel-source-freshness"[\s\S]*?<\/details>/)[0]);
  assert.match(list, /BBC News/);
  assert.match(list, /UK Foreign Office \(UK government department\)/);
  assert.doesNotMatch(list, /\bfcdo\b|\bbbc\b/);
});

/* ---------- Reading ---------- */

test('times are written for people and the histogram gives a count for each period', () => {
  const markup = live({ freshness: { checkedAt: NOW, error: null, sources: [{ id: 'bbc', fetchedAt: NOW }] } });
  assert.doesNotMatch(words(markup), /\d{4}-\d\d-\d\dT/);
  assert.match(markup, /Last 24 hours/);
  const tips = [...markup.matchAll(/class="intel-tip"[^>]*><b>([^<]+)<\/b>/g)].map(([, text]) => text);
  assert.equal(tips.length, 12);
  assert.deepEqual([tips[0], tips[1], tips[3]], ['0 stories', '1 story', '2 stories']);
  assert.match(markup, /role="img" aria-label="[^"]*1 story[^"]*2 stories/);
});

test('each source is listed once per story, with its number of reports', () => {
  const twice = row('conflict-1');
  twice.story.coverage.push({ ...twice.story.coverage[0], id: 'b', link: 'https://bbc.co.uk/news/other' }, { ...twice.story.coverage[0], id: 'c', source: 'fcdo', link: 'https://example.com/elsewhere' });
  const markup = live({ data: { ...data, lanes: { conflict: [twice], risk: [], diplomacy: [] } } });
  assert.equal(markup.match(/>BBC News</g).length, 1);
  assert.match(words(markup), /BBC News , 2 reports/);
  assert.match(markup, /UK Foreign Office \(UK government department\)/, 'a source without a safe link is still named');
  assert.doesNotMatch(markup, /example\.com/);
});

test('lists in the dashboard have no browser indent or bullets', () => {
  const css = readFileSync(new URL('../src/intelligence/dashboard.css', import.meta.url), 'utf8');
  for (const list of ['.intel-cues', '.intel-original', '.intel-source-freshness ul']) {
    const rule = css.slice(css.indexOf(`\n${list} {`)).match(/\{[^}]*\}/)[0];
    assert.match(rule, /padding: 0;/, list);
    assert.match(rule, /list-style: none;/, list);
  }
});

/* ---------- Focus and layout ---------- */

test('every redrawn control can be told apart, and refreshing does not disable the focused button', () => {
  const markup = live({ refreshing: true, freshness: { checkedAt: NOW, error: null, sources: [{ id: 'bbc', fetchedAt: NOW }] }, sourcesOpen: true });
  const controls = [...markup.matchAll(/<(button|summary)\b[^>]*>/g)].map(([tag]) => tag);
  const keys = controls.map((tag) => `${tag.match(/^<\w+/)[0]} ${tag.match(/data-action="[^"]*"/) ?? ''} ${tag.match(/data-id="[^"]*"/) ?? ''}`);
  assert.equal(new Set(keys).size, keys.length, keys.join('\n'));
  const refresh = controls.find((tag) => tag.includes('data-action="refresh"'));
  assert.match(refresh, /aria-disabled="true"/);
  assert.doesNotMatch(refresh, /\sdisabled/);
  assert.match(markup, /<details class="intel-source-freshness" open>/);
});

test('#page is the only scroll container of the dashboard', () => {
  const css = readFileSync(new URL('../src/intelligence/dashboard.css', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /overflow-y/);
  assert.doesNotMatch(styles, /intelligence[^{]*\{[^}]*overflow: hidden/);
});

test('header controls keep their size and the placeholder follows the window width', () => {
  const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(styles, /\.saved-link \{[^}]*flex: none;/);
  assert.match(styles, /:placeholder-shown::-webkit-search-cancel-button \{ display: none; \}/);
  const resize = main.slice(main.indexOf("addEventListener('resize'"), main.indexOf("addEventListener('hashchange'"));
  assert.match(resize, /placeholder = searchPlaceholder\(\)/);
});

test('narrow desktop windows get their own compact header, with a search box that widens in use', () => {
  const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const start = styles.indexOf('@media (min-width: 861px) and (max-width: 1023px) {');
  assert.ok(start >= 0, 'only 861 to 1023px is affected');
  const block = styles.slice(start, styles.indexOf('\n}', start));
  const selectors = [...block.matchAll(/^ {2}([^\s/@][^{]*) \{/gm)].map(([, selector]) => selector);
  assert.ok(selectors.length);
  // Country pages share these styles but have no Saved link, and guides have their own header.
  for (const selector of selectors) assert.ok(selector.startsWith(':is(.world, .pages) .top:has(.saved-link)'), selector);
  assert.match(block, /\.search \{[^}]*flex: 1 1 0;/, 'search takes the room that is left');
  assert.match(block, /\.search:focus-within \{[^}]*position: absolute;[^}]*width: 320px;/);
  assert.match(block, /\.watch-trigger \{[^}]*margin: 0 0 0 auto;/, 'the bell and Saved stay put while search is out of the row');
  assert.doesNotMatch(block, /display: none/, 'nothing is hidden to make room');
});
