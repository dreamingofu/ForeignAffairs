import test from 'node:test';
import assert from 'node:assert/strict';
import module from 'node:module';
import { readFileSync } from 'node:fs';
import { combine, takeArchive } from '../src/context/archive.js';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { briefingTabs } from '../src/intelligence/daily-view.js';
import { createVisits, VISIT_KEY } from '../src/intelligence/visits.js';
import { html } from '../src/lib/html.js';
import { sameMarkup } from '../src/lib/redraw.js';
import { buildPersonal, heldPages, PERSONAL_VISIT_KEY } from '../src/watch/personal.js';
import { personalParts } from '../src/watch/personal-view.js';

const HOUR = 3600e3;
const NOW = new Date(2026, 11, 30, 14, 5).getTime();
const words = (markup) => String(markup || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const HOSTS = { bbc: 'https://www.bbc.co.uk/news/', dw: 'https://www.dw.com/en/', aljazeera: 'https://www.aljazeera.com/news/' };
const item = (id, title, hoursAgo, { source = 'bbc', ...more } = {}) => ({
  id: `live-${id}`, source, title, summary: '', link: `${HOSTS[source]}${id}`, publishedAt: NOW - hoursAgo * HOUR, topic: 'World', severity: 'medium', place: null, ...more,
});
/** The list as main.js holds it: current reports and the archive, grouped. */
const all = (current, archived = []) => combine(current, takeArchive(undefined, { archiveItems: archived, archiveSince: NOW - 72 * HOUR }));
const source = (id, more) => ({ id, fetchedAt: NOW, error: null, stale: false, ...more });
const SOURCES = [source('bbc'), source('dw'), source('aljazeera')];
const INDIA = { countries: ['india'], subjects: [], level: 'high', paused: false, desktop: false };
const returning = (hoursAgo, held = []) => ({ status: 'returning', previous: NOW - hoursAgo * HOUR, held: new Set(held) });
const FIRST = { status: 'first', previous: null, held: new Set() };
const build = (items, more) => buildPersonal(items, { prefs: INDIA, sources: SOURCES, visit: returning(5), now: NOW, ...more });
const ids = (rows) => rows.map((row) => row.story.id.replace('live-', ''));

const flood = item('flood', 'India flood closes roads in Assam', 8);
const vote = item('vote', 'India parliament passes farm budget', 2);
const kenya = item('kenya', 'Kenya opens new railway line', 1);

/* ---------- Selection ---------- */

test('stories come from the watchlist rules, each with the reasons that matched', () => {
  const sanctions = item('sanctions', 'India sanctions two shipping firms', 3);
  const result = build(all([flood, vote, kenya, sanctions]), { prefs: { ...INDIA, subjects: ['sanctions'] } });
  assert.deepEqual(ids([...result.changed, ...result.known]), ['sanctions'], 'a country and a subject must both match');
  assert.deepEqual(result.changed[0].reasons, ['India', 'Sanctions']);
  assert.deepEqual([result.total, result.publishers], [1, 1]);
  assert.deepEqual(result.interests, { countries: ['India'], subjects: ['Sanctions'] });
  assert.equal(build(all([vote]), { prefs: { ...INDIA, countries: [] } }).interests, null);
  assert.equal(build(all([vote]), { prefs: { ...INDIA, countries: ['atlantis'] } }).interests, null, 'an unknown country is no interest');
});

test('every match is listed once, however many there are, and only from the last 24 hours', () => {
  const topics = ['railway', 'cricket', 'monsoon', 'satellite', 'vaccine', 'festival', 'cinema', 'mining', 'textile'];
  const many = topics.map((word, i) => item(word, `India ${word} plan announced`, i + 1));
  const old = item('old', 'India opens old museum', 25);
  const undated = item('undated', 'India undated report', 1, { dateOnly: true });
  const result = build(all([...many, undated], [old]));
  const listed = ids([...result.changed, ...result.known]);
  assert.equal(result.total, topics.length);
  assert.deepEqual([...listed].sort(), [...topics].sort());
});

test('reports of a source that could not be refreshed are left out', () => {
  const result = build(all([vote, { ...flood, source: 'dw', link: `${HOSTS.dw}flood` }]), { sources: [source('bbc'), source('dw', { stale: true })] });
  assert.deepEqual(ids([...result.changed, ...result.known]), ['vote']);
});

/* ---------- What changed ---------- */

test('only stories first published after the last visit are new', () => {
  const result = build(all([flood, vote]));
  assert.deepEqual([ids(result.changed), ids(result.known)], [['vote'], ['flood']]);
  assert.equal(result.changed[0].change, 'new');
  const first = build(all([flood, vote]), { visit: FIRST });
  assert.deepEqual([ids(first.changed), first.known.length], [[], 2], 'a first visit has nothing to compare with');
});

test('a changed interest does not turn older stories into news', () => {
  const items = all([flood, vote, item('kenya-old', 'Kenya holds border talks', 9), kenya]);
  const result = build(items, { prefs: { ...INDIA, countries: ['india', 'kenya'] } });
  assert.deepEqual([ids(result.changed).sort(), ids(result.known).sort()], [['kenya', 'vote'], ['flood', 'kenya-old']]);
});

test('a second report on a known story is new coverage, not a new story', () => {
  const early = item('beirut', 'Israeli airstrikes flatten Beirut suburb of Dahiyeh', 8);
  const late = item('beirut-dw', 'Israeli airstrikes flatten Dahiyeh suburb in Beirut', 1, { source: 'dw' });
  const prefs = { ...INDIA, countries: ['lebanon'] };
  const result = build(all([early, late]), { prefs });
  assert.equal(result.total, 1);
  assert.deepEqual(result.changed.map((row) => [row.change, row.added]), [['more', 1]]);
  const archived = build(all([late], [{ ...early, archivedAt: NOW - 8 * HOUR }]), { prefs });
  assert.equal(archived.changed[0].change, 'more', 'also when the first report has left its feed');
});

test('a page published again under a new id or time is not new', () => {
  const visit = returning(5, heldPages(all([flood]), NOW - 5 * HOUR));
  const again = { ...flood, id: 'live-flood-2', link: `${flood.link}?utm_source=rss`, publishedAt: NOW - HOUR };
  const result = build(all([again, vote]), { visit });
  assert.deepEqual([ids(result.changed), ids(result.known)], [['vote'], ['flood-2']]);
  assert.equal(result.known[0].change, 'again');
  const archived = build(all([again], [{ ...flood, archivedAt: NOW - 8 * HOUR }]));
  assert.deepEqual(archived.changed, [], 'the older copy is enough, even without a list of pages');
});

test('a report dated after a visit was not on the page then, so it is new once its time has come', () => {
  const T = NOW - 2 * HOUR;
  const early = item('early', 'India opens new river port', 1); // One hour after T, in the feed already.
  const box = memory();
  createVisits(() => box, PERSONAL_VISIT_KEY).enter(T, () => heldPages(all([early]), T));
  assert.equal(build(all([early]), { visit: returning(24), now: T }).total, 0, 'it is not shown at T');
  const visit = createVisits(() => box, PERSONAL_VISIT_KEY).enter(NOW, () => []);
  const result = build(all([early]), { visit });
  assert.deepEqual([result.changed.map((row) => row.change), ids(result.known)], [['new'], []]);
  const today = item('today', 'India dated report', 0, { dateOnly: true, publishedAt: T + 4 * HOUR });
  assert.equal(heldPages(all([today, { ...flood, publishedAt: null }]), T).length, 2, 'a date stands for its whole day, and undated reports are held too');
});

test('a story with a report that has only a date may be older, so it is not called new', () => {
  const dated = item('beirut-un', 'Israeli airstrikes flatten Beirut suburb of Dahiyeh', 3, { source: 'aljazeera', dateOnly: true });
  const late = item('beirut-dw', 'Israeli airstrikes flatten Dahiyeh suburb in Beirut', 1, { source: 'dw' });
  const result = build(all([dated, late]), { prefs: { ...INDIA, countries: ['lebanon'] } });
  assert.deepEqual(result.changed.map((row) => row.change), ['more']);
});

/* ---------- Visits ---------- */

const memory = (initial = {}) => {
  const held = new Map(Object.entries(initial));
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => { held.set(key, String(value)); }, held };
};

test('the personal visit has its own baseline, taken once per page load', () => {
  assert.notEqual(PERSONAL_VISIT_KEY, VISIT_KEY);
  const box = memory({ [VISIT_KEY]: '900' });
  const first = createVisits(() => box, PERSONAL_VISIT_KEY);
  assert.deepEqual(first.enter(1000, () => ['p:a']), { status: 'first', previous: null, held: new Set() }, 'a visit to Intelligence does not count');
  const second = createVisits(() => box, PERSONAL_VISIT_KEY);
  const visit = second.enter(5000, () => ['p:b']);
  assert.deepEqual(visit, { status: 'returning', previous: 1000, held: new Set(['p:a']) });
  assert.equal(second.enter(9000, () => assert.fail('redraws ask for nothing')), visit);
  assert.equal(second.current(), visit);
  assert.equal(box.held.get(VISIT_KEY), '900', 'and this one does not count for Intelligence');
});

test('damaged records count as a first visit, and blocked storage never throws', () => {
  for (const bad of ['{', '[]', 'true', '{}', '{"at":"soon"}', '{"at":99999}', '{"at":-1,"held":3}']) {
    assert.equal(createVisits(() => memory({ [PERSONAL_VISIT_KEY]: bad }), PERSONAL_VISIT_KEY).enter(5000, () => []).status, 'first', bad);
  }
  const partial = createVisits(() => memory({ [PERSONAL_VISIT_KEY]: '{"at":1000,"held":[1,"p:a",null]}' }), PERSONAL_VISIT_KEY).enter(5000, () => []);
  assert.deepEqual([partial.previous, [...partial.held]], [1000, ['p:a']]);
  const blocked = () => { throw new Error('SecurityError'); };
  assert.equal(createVisits(blocked, PERSONAL_VISIT_KEY).enter(5000, () => []).status, 'unavailable');
});

test('the remembered pages are bounded and hold no addresses', () => {
  const pages = heldPages(Array.from({ length: 2000 }, (_, i) => item(`n${i}`, `Headline ${i}`, i / 100)), NOW);
  assert.equal(pages.length, 1500);
  assert.deepEqual(pages.slice(0, 1), heldPages([item('n0', 'Another headline', 3)], NOW), 'the newest are kept, by page');
  assert.ok(pages.every((page) => /^p:[0-9a-f]{32}$/.test(page)));
  assert.deepEqual(heldPages([{ id: 'live-x' }, null], NOW), []);
});

/* ---------- Page ---------- */

const page = ({ items = all([flood, vote]), visit = returning(5), prefs = INDIA, sources = SOURCES, ...more } = {}) => {
  const data = more.mode === 'demo' ? { ...build([], { prefs }) } : build(items, { prefs, sources, visit });
  const parts = personalParts({ data, visit, mode: 'live', now: NOW, sources, message: 'Updated 14:05.', archiveState: { items: [], since: NOW - 72 * HOUR, error: false, supported: true }, ...more });
  return { ...parts, all: Object.values(parts).map((p) => String(p || '')).join('\n') };
};

test('the page is one of the Briefings and says what it follows', () => {
  const { head, interests } = page({ prefs: { ...INDIA, countries: ['india', 'kenya'], subjects: ['sanctions'] } });
  assert.match(String(head), /<h1 tabindex="-1">Your briefing<\/h1>/);
  assert.match(String(head), /href="#\/briefings\/personal" aria-current="page">Your briefing/);
  for (const other of ['', '/all', '/archive']) assert.match(String(briefingTabs('personal')), new RegExp(`href="#/briefings${other}"`));
  assert.match(words(interests), /India, Kenya.*Sanctions.*one of the countries and one of the subjects/);
  assert.match(String(interests), /<button[^>]*data-action="watch-manage"[^>]*>Manage interests<\/button>/);
  assert.doesNotMatch(words(page().interests), /one of the subjects/);
});

test('it names the last visit and the 24 hours, and sets new stories apart', () => {
  const { visit, stories } = page();
  assert.match(words(visit), /Last 24 hours, 29 Dec, 14:05 to 30 Dec, 14:05/);
  assert.match(words(visit), /Your last visit to this briefing was 30 Dec, 09:05/);
  const [, changed, known] = String(stories).split('<section');
  assert.match(words(changed), /New since your last visit.*New.*India parliament passes farm budget/);
  assert.match(words(known), /Published before your last visit.*India flood closes roads/);
  assert.doesNotMatch(words(known), /\bNew\b/);
});

test('an old visit is not said to cover more than the 24 hours shown', () => {
  assert.match(words(page({ visit: returning(60) }).visit), /was 28 Dec, 02:05\. Stories from between then and 29 Dec, 14:05 are not shown/);
  assert.doesNotMatch(words(page().visit), /not shown/);
});

test('each story has its reasons, original reports, credit and a save button', () => {
  const gv = item('gv', 'India activists win court case', 1, { source: 'globalvoices', link: 'https://globalvoices.org/2026/12/30/gv/', summary: 'A summary.' });
  const { stories } = page({
    items: all([vote, gv]), sources: [...SOURCES, source('globalvoices')],
    save: (story) => html`<button data-action="save" data-id="${story.id}"></button>`, credit: (story) => story.source === 'globalvoices' && html`<span>By Ada, CC BY</span>`,
  });
  const text = String(stories);
  assert.match(text, /<h3><a href="#\/story\/live-vote">India parliament passes farm budget<\/a><\/h3>/);
  assert.match(text, /href="https:\/\/www\.bbc\.co\.uk\/news\/vote" target="_blank" rel="noopener noreferrer"[^>]*>BBC News</);
  assert.match(text, /data-action="save" data-id="live-vote"/);
  assert.match(words(stories), /Matches India/);
  assert.match(words(stories), /A summary\..*By Ada, CC BY/);
});

test('new coverage and republished pages are named as such', () => {
  const early = item('beirut', 'Israeli airstrikes flatten Beirut suburb of Dahiyeh', 8);
  const late = item('beirut-dw', 'Israeli airstrikes flatten Dahiyeh suburb in Beirut', 1, { source: 'dw' });
  const more = page({ items: all([early, late]), prefs: { ...INDIA, countries: ['lebanon'] } });
  assert.match(words(more.stories), /1 new report.*Known story/i);
  assert.match(words(more.overview), /0 new stories.*1 story with new reports/);
  const again = { ...flood, publishedAt: NOW - HOUR };
  assert.match(words(page({ items: all([again]), visit: returning(5, heldPages(all([flood]), NOW - 5 * HOUR)) }).stories), /Published again since your last visit/);
});

test('long lists open on request, and stay open', () => {
  const many = ['railway', 'cricket', 'monsoon', 'satellite', 'vaccine', 'festival', 'cinema'].map((word, i) => item(word, `India ${word} plan announced`, i / 2 + 1));
  const closed = String(page({ items: all(many) }).stories);
  assert.match(closed, /<details[^>]*data-disclosure="personal-more-changed">\s*<summary[^>]*>2 more stories/);
  assert.equal(closed.match(/<h3>/g).length, 7);
  assert.match(String(page({ items: all(many), disclosed: new Set(['personal-more-changed']) }).stories), /data-disclosure="personal-more-changed" open/);
});

test('without interests the page explains itself and leads to the choice', () => {
  for (const mode of ['live', 'demo']) {
    const none = page({ prefs: { ...INDIA, countries: [] }, visit: { status: 'waiting', previous: null }, mode });
    assert.match(words(none.interests), /Choose the countries or subjects/);
    assert.match(String(none.interests), /data-action="watch-manage"/);
    assert.match(none.all, /href="#\/briefings"/);
    assert.doesNotMatch(words(none.all), /\b0\b|No report|last visit/);
  }
});

test('no match, nothing new and nothing known are three different things', () => {
  const none = page({ items: all([kenya]) });
  assert.match(words(none.stories), /No report from the last 24 hours matches your interests/);
  assert.match(String(none.stories), /watch-manage.*#\/briefings/s);
  const quiet = page({ items: all([flood]) });
  assert.match(words(quiet.stories), /Nothing new on your interests since your last visit/);
  assert.match(words(quiet.stories), /India flood closes roads/);
  const down = page({ items: [], sources: [source('bbc', { fetchedAt: null, error: 'x' })], visit: { status: 'waiting', previous: null } });
  assert.match(words(down.stories), /cannot say whether/);
  assert.doesNotMatch(words(down.all), /No report from|Nothing new|\b0 /);
  assert.match(words(down.visit), /compared when a live source answers/);
});

test('failures and gaps stay visible, and a partial check limits what it claims', () => {
  const partial = page({ items: all([flood]), sources: [source('bbc'), source('dw', { stale: true })] });
  assert.match(words(partial.status), /1 of 2 sources could not be refreshed\. Reports from DW may be missing here/);
  assert.match(words(partial.stories), /Nothing new on your interests since your last visit from the sources that answered/);
  assert.match(words(page({ error: 'x', message: 'Could not get news.' }).status), /Could not get news\..*may be out of date/);
  assert.match(words(page({ archiveState: { items: [], since: NOW - HOUR, error: false, supported: true } }).status), /archive does not reach back 24 hours/);
  assert.match(words(page({ error: 'x', message: 'Could not get news.', items: all([flood]) }).stories), /cannot say whether there is anything new/);
});

test('an archive that does not cover the time since the last visit leaves open whether anything is new', () => {
  const archive = (overrides) => ({ items: [], since: NOW - 72 * HOUR, error: false, supported: true, ...overrides });
  const show = (archiveState, more) => page({ items: all([flood]), archiveState, ...more });
  for (const state of [archive({ error: true, since: NOW - HOUR }), archive({ error: true }), archive({ since: NOW - HOUR }), archive({ since: null }), archive({ supported: false })]) {
    const { overview, stories } = show(state);
    assert.doesNotMatch(words(overview), /\b0 /, JSON.stringify(state));
    assert.match(words(overview), /1 story matches/);
    assert.match(words(stories), /Nothing new on your interests is held since your last visit, but the archive does not cover all of that time, so there may have been some/);
    const none = show(state, { items: all([kenya]) });
    assert.doesNotMatch(words(none.overview), /\b0 /);
    assert.doesNotMatch(String(none.overview), /<ul/, 'no empty row');
    assert.match(words(none.stories), /No report held from the last 24 hours matches your interests, but the archive does not cover all of that time/);
    assert.match(words(show(state, { items: all([flood, vote]) }).overview), /1 new story/, 'what is known still counts');
  }
  // The archive starts within the 24 hours, but before the last visit.
  const enough = show(archive({ since: NOW - 10 * HOUR }));
  assert.match(words(enough.overview), /0 new stories/);
  assert.match(words(enough.stories), /Nothing new on your interests since your last visit\./);
  assert.match(words(show(archive({ since: NOW - 10 * HOUR }), { items: all([kenya]) }).stories), /does not cover all of that time/);
  // After an older visit only the 24 hours shown count.
  const older = { items: all([kenya]), visit: returning(60) };
  assert.match(words(show(archive({ since: NOW - 30 * HOUR }), older).stories), /No report from the last 24 hours matches your interests\./);
  assert.match(words(show(archive({ since: NOW - 30 * HOUR }), older).overview), /0 new stories/);
  assert.match(words(show(archive({ since: NOW - 20 * HOUR }), older).stories), /does not cover all of that time/);
});

test('first visits, blocked storage, loading and Demo each say what is known', () => {
  assert.match(words(page({ visit: FIRST }).visit), /First visit to this briefing/);
  assert.match(words(page({ visit: FIRST }).stories), /^In the last 24 hours/);
  assert.match(words(page({ visit: { status: 'unavailable', previous: null } }).visit), /does not let Meridian remember/);
  const loading = page({ loading: true, message: 'Loading headlines…', visit: { status: 'waiting', previous: null } });
  assert.match(words(loading.status), /Loading headlines/);
  assert.equal(words(loading.stories), '');
  const demo = page({ mode: 'demo' });
  assert.match(String(demo.status), /data-action="mode" data-mode="live"/);
  assert.match(words(demo.status), /uses Live reports/);
  assert.deepEqual([demo.stories, demo.overview, demo.visit].map(words), ['', '', '']);
  assert.match(words(demo.interests), /India/);
});

test('hostile text is escaped, and no state prints a missing value', () => {
  const nasty = item('x', 'India <img src=x onerror=1>', 1, { link: 'javascript:alert(1)', summary: '<script>' });
  assert.doesNotMatch(page({ items: all([nasty]) }).all, /<img|<script|javascript:/);
  for (const state of [page(), page({ visit: undefined }), page({ data: null }), page({ items: [] }), page({ loading: true }), page({ mode: 'demo' })]) {
    assert.doesNotMatch(words(state.all), /undefined|\bnull\b|NaN|Invalid|\[object/);
  }
});

test('an unchanged refresh leaves the stories alone', () => {
  assert.ok(sameMarkup(String(page().stories), String(page({ now: NOW + 60e3 }).stories)));
});

/* ---------- Watchlist and page script ---------- */

const canLoad = { skip: typeof module.registerHooks !== 'function' && 'needs module.registerHooks' };
/** The Watchlist controller with a stand-in for its dialog. */
async function watchlist(t, options) {
  const hooks = module.registerHooks({ load: (url, context, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context)) });
  const box = memory({ 'meridian.watch.v1': JSON.stringify(INDIA) });
  const listeners = {};
  const handlers = {};
  const dialog = {
    open: false, isConnected: true, setAttribute() {}, addEventListener: (type, fn) => { handlers[type] = fn; }, querySelector: () => null,
    showModal() { this.open = true; }, close() { this.open = false; handlers.close(); },
  };
  const document = { querySelector: () => null, createElement: () => dialog, body: { append() {}, isConnected: true }, activeElement: null };
  const globals = { localStorage: box, addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); }, removeEventListener() {}, document };
  const before = Object.fromEntries(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  t.after(() => {
    hooks.deregister();
    for (const [key, own] of Object.entries(before)) { if (own) Object.defineProperty(globalThis, key, own); else delete globalThis[key]; }
  });
  const { createWatch } = await import('../src/watch/ui.js');
  const watch = createWatch({ directory, ...options });
  const pick = (subject) => handlers.change({ target: { dataset: { watchSubject: subject }, matches: () => false } });
  const otherTab = (prefs) => { box.setItem('meridian.watch.v1', JSON.stringify(prefs)); for (const listen of listeners.storage) listen({ key: 'meridian.watch.v1' }); };
  return { watch, document, pick, otherTab };
}

test('interests changed here or in another tab reach the page at once', canLoad, async (t) => {
  const seen = [];
  const { watch, pick, otherTab } = await watchlist(t, { onPrefsChange: () => seen.push(watch.preferences()) });
  assert.deepEqual(watch.preferences().countries, ['india']);
  watch.open('manage');
  pick('sanctions');
  assert.deepEqual(seen.at(-1).subjects, ['sanctions']);
  otherTab({ ...INDIA, countries: ['kenya'] });
  assert.deepEqual([seen.length, seen.at(-1).countries, seen.at(-1).subjects], [2, ['kenya'], []]);
});

test('closing the dialog says whether the control that opened it is gone', canLoad, async (t) => {
  const closed = [];
  const { watch, document, pick } = await watchlist(t, { onClose: (info) => closed.push(info), onPrefsChange: () => { manage.isConnected = false; } });
  const manage = { isConnected: true };
  const bell = { isConnected: true };
  const checkbox = { isConnected: true }; // It keeps the focus until the closed dialog is next drawn.
  document.activeElement = manage;
  watch.open('manage');
  document.activeElement = checkbox;
  watch.open('manage'); // Opened again while open, as a route change does.
  pick('sanctions');
  watch.close();
  document.activeElement = bell;
  watch.open();
  document.activeElement = checkbox;
  pick('sanctions');
  watch.close();
  assert.deepEqual(closed, [{ openerGone: true }, { openerGone: false }], 'the browser itself returns focus to a control that is still there');
});

test('the page gives focus to the new Manage control only when the old one is gone', () => {
  const main = read('src/main.js');
  const start = main.indexOf('  onClose: ') + '  onClose: '.length;
  const make = new Function('isWatchOverlay', 'isPersonal', '$', 'history', 'location', `return ${main.slice(start, main.indexOf('\n  },', start) + 4)}`);
  const run = (personal, info) => {
    const calls = [];
    make(() => false, () => personal, (selector) => ({ focus: () => calls.push(selector) }), {}, {})(info);
    return calls;
  };
  assert.deepEqual(run(true, { openerGone: true }), ['#page [data-action="watch-manage"]']);
  assert.deepEqual(run(true, { openerGone: false }), []);
  assert.deepEqual(run(false, { openerGone: true }), [], 'a story opened from the dialog keeps its own focus');
});

test('the page script counts a visit only while Live results for the reader’s interests are shown', () => {
  const main = read('src/main.js');
  assert.match(main, /import '\.\/watch\/personal\.css'/);
  assert.match(main, /createVisits\(undefined, PERSONAL_VISIT_KEY\)/);
  assert.match(main, /isPersonal\(\) \? renderPersonal\(\)/);
  assert.equal(main.match(/personalVisits\.enter\(/g).length, 1);
  const body = main.slice(main.indexOf('function renderPersonal()'), main.indexOf('/** What changed is null in Demo'));
  assert.match(body, /if \(isLiveMode && interestsOf\(prefs\) && !live\.error && live\.sources\.some\(isCurrent\)\) personalVisits\.enter\(now, \(\) => heldPages\(live\.all, now\)\)/);
  assert.match(body, /watch\.preferences\(\)/);
  assert.doesNotMatch(body, /fetch\(|store\.|readPrefs|setInterval|setTimeout/);
  assert.match(main, /'watch-manage': \(\) => watch\.open\('manage'\)/);
  assert.match(main, /onPrefsChange: \(\) => \{ if \(isPersonal\(\) && shown === 'pages'\) keepPlace\(\$\('#page'\), renderPersonal\); \}/);
});
