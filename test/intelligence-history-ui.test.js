import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { briefingTabs } from '../src/intelligence/daily-view.js';
import { archivePath, editionNames, historyParts, readDates } from '../src/intelligence/history-view.js';
import { html } from '../src/lib/html.js';
import { sameMarkup } from '../src/lib/redraw.js';

const words = (markup) => String(markup || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const NOW = Date.UTC(2026, 11, 30, 14, 5);

/* ---------- Fixtures in the shape of history.js. The real builder has its own tests. ---------- */

const assessment = (overrides = {}) => ({
  label: 'Single publisher', summary: 'Only BBC News reports this.', warnings: ['Headlines make opposing claims.'], publishers: 1, official: 0, repeated: false, items: [], ...overrides,
});
const point = { text: 'Ships have few other routes.', watch: 'Watch whether ships change course.', from: 'headline', word: 'blockade' };
const row = (id, date, { story = {}, ...overrides } = {}) => {
  const at = Date.parse(`${date}T23:40:00Z`);
  const own = { id: `live-${id}`, source: 'bbc', title: `Headline ${id}`, summary: `Summary ${id}.`, link: `https://www.bbc.co.uk/news/${id}`, publishedAt: at };
  return { story: { ...own, coverage: [own], ...story }, at, lane: 'conflict', place: 'Kyiv, Ukraine', reason: 'Headline describes airstrikes', point, evidence: assessment(), ...overrides };
};
const DAYS = ['2026-12-29', '2026-12-28', '2026-12-27', '2026-12-26', '2026-12-25', '2026-12-24', '2026-12-23'];
const edition = (date, rows, overrides) => ({ date, total: 12, publishers: 5, official: 1, rows, partial: false, ...overrides });
const primary = edition(DAYS[0], [row('a', DAYS[0]), row('b', DAYS[0], { lane: 'diplomacy', point: null, evidence: assessment({ warnings: [] }), reason: 'Headline reports diplomatic talks' })]);
const secondary = edition(DAYS[1], [row('c', DAYS[1])], { total: 9, publishers: 1, official: 0 });
const data = {
  days: DAYS.map((date, i) => ({ date, total: i === 6 ? null : i === 5 ? 0 : 12 - i })),
  primary, secondary, comparable: true, note: 'Late reports can still be added.',
  topics: [{ name: 'Strikes', primary: 5, secondary: 2 }, { name: 'Sanctions', primary: 1, secondary: 4 }, { name: 'Talks', primary: 0, secondary: 0 }],
};
const live = {
  mode: 'live', now: NOW, data, message: 'Updated 14:05.',
  sources: [{ id: 'bbc', fetchedAt: NOW, error: null, stale: false }, { id: 'dw', fetchedAt: NOW, error: null, stale: false }],
};
const page = (overrides) => { const parts = historyParts({ ...live, ...overrides }); return { ...parts, all: Object.values(parts).map((p) => String(p || '')).join('\n') }; };

/* ---------- Finding the page and its dates ---------- */

test('Archive is a tab beside the daily briefing and all headlines', () => {
  assert.match(words(briefingTabs('daily')), /Daily briefing All headlines Archive/);
  assert.match(String(briefingTabs('archive')), /href="#\/briefings\/archive" aria-current="page">Archive/);
  assert.match(String(page().head), /<h1 tabindex="-1">Briefing Archive<\/h1>/);
  assert.equal(archivePath('2026-12-28', '2026-12-25'), '#/briefings/archive/2026-12-28/2026-12-25');
});

test('only real calendar dates are read from an address', () => {
  assert.deepEqual(readDates(['2026-12-28', '2026-12-25']), { day: '2026-12-28', compare: '2026-12-25' });
  assert.deepEqual(readDates(['2026-02-31', '<img>']), { day: undefined, compare: undefined });
  assert.deepEqual(readDates([]), { day: undefined, compare: undefined });
});

test('each edition has a row of seven days, whose links keep the other edition and never pair a day with itself', () => {
  const picker = String(page().picker);
  const links = [...picker.matchAll(/<a href="#\/briefings\/archive\/([^/]+)\/([^"]+)" data-id="([a-z]+)-([^"]+)"([^>]*)>/g)].map(([, day, compare, side, date, rest]) => ({ day, compare, side, date, current: rest.includes('aria-current="true"') }));
  assert.equal(links.length, 14);
  for (const { day, compare } of links) assert.notEqual(day, compare);
  assert.deepEqual(links.filter((l) => l.current).map((l) => [l.side, l.date]), [['primary', DAYS[0]], ['secondary', DAYS[1]]]);
  const at = (side, date) => links.find((l) => l.side === side && l.date === date);
  assert.deepEqual([at('primary', DAYS[3]).day, at('primary', DAYS[3]).compare], [DAYS[3], DAYS[1]]);
  assert.deepEqual([at('secondary', DAYS[3]).day, at('secondary', DAYS[3]).compare], [DAYS[0], DAYS[3]]);
  assert.deepEqual([at('primary', DAYS[1]).day, at('primary', DAYS[1]).compare], [DAYS[1], DAYS[0]], 'the other edition’s day swaps the two');
  assert.match(words(picker), /Tue 29 Dec/);
  assert.match(words(picker), /Wed 23 Dec – Not available/);
  assert.match(words(picker), /Thu 24 Dec 0/);
  assert.match(words(picker), /Any day can be incomplete, and only the two chosen days are checked/);
});

test('an address that cannot be shown as asked says so without repeating it', () => {
  const asked = (day, compare) => words(page({ requested: [day, compare] }).picker);
  assert.doesNotMatch(asked(DAYS[0], DAYS[1]), /address/);
  assert.doesNotMatch(asked(), /address/);
  assert.match(asked('2020-01-01', DAYS[1]), /dates in the address.*29 Dec and 28 Dec/);
  assert.match(asked(DAYS[0], DAYS[0]), /dates in the address/);
  assert.doesNotMatch(String(page({ requested: ['<b>x', ''] }).picker), /<b>x|&lt;b/);
});

/* ---------- Two editions ---------- */

test('two dated editions stand side by side, with developments before the comparison', () => {
  const { editions, all } = page();
  assert.equal(String(editions).match(/<section class="history-edition/g).length, 2);
  assert.match(words(editions), /Tuesday,? 29 December 2026 12 matching stories, 5 news publishers, 1 official source/);
  assert.match(words(editions), /Monday,? 28 December 2026 9 matching stories, 1 news publisher, 0 official sources/);
  assert.ok(all.indexOf('Headline a') < all.indexOf('<table'));
  assert.equal(editionNames(data), '29 Dec and 28 Dec');
});

test('each story links to its guide and original report, with evidence and prompts to open', () => {
  const [, a, b] = String(page().editions).split('<article');
  assert.match(a, /<h3><a href="#\/story\/live-a">Headline a<\/a><\/h3>/);
  assert.match(a, /href="https:\/\/www\.bbc\.co\.uk\/news\/a" target="_blank" rel="noopener noreferrer"/);
  assert.match(a, /datetime="2026-12-29T23:40:00.000Z">23:40 UTC</);
  assert.match(a, /data-disclosure="evidence-2026-12-29-live-a"/);
  assert.match(a, /<details[^>]*data-disclosure="prompt-2026-12-29-live-a">\s*<summary data-id="prompt-2026-12-29-live-a">Why it matters and what to watch/);
  assert.match(words(a), /General analysis by Meridian Why it matters Ships have few other routes\. What to watch/);
  assert.match(b, /<summary[^>]*>What to watch</);
  assert.match(words(b), /Do all parties confirm the talks/);
  assert.doesNotMatch(words(b), /Why it matters/);
});

test('opened details and save buttons survive, and a story in both editions keeps its own controls', () => {
  const shared = { ...data, secondary: edition(DAYS[1], [row('a', DAYS[1])]) };
  const { editions } = page({ data: shared, disclosed: new Set(['prompt-2026-12-29-live-a']), save: (story) => html`<button data-action="save" data-id="${story.id}"></button>` });
  assert.match(String(editions), /data-disclosure="prompt-2026-12-29-live-a" open>/);
  assert.doesNotMatch(String(editions), /data-disclosure="prompt-2026-12-28-live-a" open>/);
  assert.equal(String(editions).match(/data-action="save"/g).length, 3);
  // redraw.js finds the reader's place by h2 and h3 story links, so each may appear there once.
  assert.equal(String(editions).match(/<h3><a href="#\/story\/live-a"/g).length, 1);
  assert.match(String(editions), /role="heading" aria-level="3"><a href="#\/story\/live-a"/);
});

test('an unchanged refresh leaves the picker and the editions alone', () => {
  const later = page({ now: NOW + 60e3, message: 'Updated 14:06.' });
  for (const part of ['head', 'picker', 'editions', 'topics']) assert.ok(sameMarkup(String(page()[part]), String(later[part])), part);
});

test('hostile text is escaped and unsafe links are not links', () => {
  const bad = row('x', DAYS[0], { place: '"><i>', story: { title: '<img src=x>', summary: '<script>', link: 'javascript:alert(1)', coverage: undefined } });
  const { all } = page({ data: { ...data, primary: edition(DAYS[0], [bad]), note: '<b>n</b>', topics: [{ name: '<u>t</u>', primary: 1, secondary: 1 }] } });
  assert.doesNotMatch(all, /<img|<script|javascript:|"><i>|<b>n|<u>/);
});

/* ---------- Comparison ---------- */

test('a safe comparison gives differences in words, for retained stories and not for events', () => {
  const topics = words(page().topics);
  assert.match(topics, /Subject 29 Dec 28 Dec 29 Dec against 28 Dec/);
  assert.match(topics, /All matching stories 12 9 3 more/);
  assert.match(topics, /Strikes 5 2 3 more/);
  assert.match(topics, /Sanctions 1 4 3 fewer/);
  assert.match(topics, /Talks 0 0 no change/);
  assert.match(topics, /not.*events/i);
});

test('without a safe comparison there is no difference, and unknown is not zero', () => {
  const unsafe = page({ data: { ...data, comparable: false, note: 'The archive starts on 28 December.', secondary: { ...secondary, partial: true }, topics: [{ name: 'Strikes', primary: 5, secondary: null }, { name: 'Talks', primary: 0, secondary: 2 }] } });
  assert.doesNotMatch(words(unsafe.topics), /more|fewer|no change|against|[+↑↓▲▼]/);
  assert.match(words(unsafe.topics), /Strikes 5 – Not available/);
  assert.match(words(unsafe.topics), /Talks 0 2/);
  assert.match(words(unsafe.topics), /cannot be compared safely/);
  assert.match(words(unsafe.topics), /The archive starts on 28 December\./);
  assert.doesNotMatch(words(unsafe.picker), /The archive starts/, 'the long note stays below the developments');
  // A builder that says "comparable" without both totals is not believed.
  assert.doesNotMatch(words(page({ data: { ...data, secondary: { ...secondary, total: null } } }).topics), /more|fewer/);
});

test('partial, unavailable and truly empty days each read differently', () => {
  const show = (overrides) => words(page({ data: { ...data, primary: edition(DAYS[0], [], { publishers: 0, official: 0, ...overrides }) } }).editions).split(/Monday,? 28/)[0];
  const none = show({ total: null });
  assert.match(none, /Not available.*no usable record.*does not mean that nothing was reported/);
  assert.doesNotMatch(none, /\b0\b/);
  const partial = show({ total: 0, partial: true });
  assert.match(partial, /Partial record/);
  assert.match(partial, /No matching report is retained.*incomplete/);
  assert.doesNotMatch(partial, /0 matching/);
  const zero = show({ total: 0 });
  assert.match(zero, /0 matching stories/);
  assert.match(zero, /None of the retained reports from this day matched/);
  assert.doesNotMatch(zero, /Partial|incomplete|Not available/);
  const some = words(page({ data: { ...data, primary: { ...primary, partial: true } } }).editions);
  assert.match(some, /Partial record.*at least 12 matching stories.*may be missing/i);
});

/* ---------- States ---------- */

test('the page says that editions are rebuilt now, from the last seven completed UTC days', () => {
  const text = words(page().head);
  assert.match(text, /last seven completed days.*UTC/);
  assert.match(text, /rebuilt.*latest available wording/);
  assert.match(text, /not saved copies/);
  assert.doesNotMatch(words(page().all), /snapshot|frozen/i);
});

test('Demo has no history and offers Live', () => {
  const demo = page({ mode: 'demo', data: null, sources: [], message: '' });
  assert.match(words(demo.status), /no past editions/);
  assert.match(String(demo.status), /data-action="mode" data-mode="live"/);
  for (const part of ['picker', 'editions', 'topics']) assert.equal(words(demo[part]), '');
  assert.doesNotMatch(demo.all, /data-action="refresh"/);
});

test('loading shows no editions, and a failure keeps what is held and says how old it is', () => {
  const loading = page({ data: null, sources: [], loading: true, message: 'Loading headlines…' });
  assert.match(words(loading.status), /Loading headlines…/);
  assert.equal(words(loading.editions), '');
  assert.doesNotMatch(words(loading.all), /Not available/);
  const failed = page({ error: 'No answer.', message: 'Could not get news from the Meridian server.' });
  assert.match(words(failed.status), /Could not get news.*Refresh.*Last successful check/);
  assert.match(words(failed.editions), /Headline a/);
});

test('no state prints a missing value', () => {
  const odd = { days: [], primary: null, secondary: null, comparable: false, note: '', topics: [] };
  const bare = { ...data, note: null, primary: edition(DAYS[0], [{ story: { id: 'live-x', title: 'X' }, at: null, lane: 'other', place: null, reason: null, point: null, evidence: null }]) };
  for (const state of [page(), page({ data: null }), page({ data: odd }), page({ data: bare })]) assert.doesNotMatch(words(state.all), /undefined|\bnull\b|NaN|Invalid|\[object/);
});

/* ---------- On the page ---------- */

test('the page script routes to the archive, asks the network for nothing and marks no visit', () => {
  const main = read('src/main.js');
  assert.match(main, /import \{ buildHistory \} from '\.\/intelligence\/history\.js'/);
  assert.match(main, /import '\.\/intelligence\/history\.css'/);
  const body = main.slice(main.indexOf('function renderHistory()'), main.indexOf('const renderBriefingsPage'));
  assert.match(body, /buildHistory\(live\.all, \{ now, sources: live\.sources, archive: live\.archive, error: live\.error, day, compare \}\)/);
  assert.match(main, /else if \(isArchive\(\)\) \{ keepPlace\(\$\('#page'\), renderHistory\); return; \}/, 'saving updates every edition that holds the story');
  assert.doesNotMatch(body, /visits|fetch\(|store\./);
  assert.doesNotMatch(read('src/intelligence/history-view.js'), /from '\.\/history\.js'/);
});
