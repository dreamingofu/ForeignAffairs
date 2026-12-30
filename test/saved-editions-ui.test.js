import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { historyParts } from '../src/intelligence/history-view.js';
import { needsEditions, noteEditions, NO_EDITIONS, takeEditions } from '../src/intelligence/saved.js';
import { html } from '../src/lib/html.js';
import { sameMarkup } from '../src/lib/redraw.js';

const words = (markup) => String(markup || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const NOW = Date.UTC(2026, 11, 30, 14, 5);
const DAYS = ['2026-12-29', '2026-12-28', '2026-12-27', '2026-12-26', '2026-12-25', '2026-12-24', '2026-12-23'];
const END = Date.UTC(2026, 11, 30);

/* ---------- Fixtures in the shape of server/editions.js, which has its own tests ---------- */

const report = (id, source = 'bbc') => ({ id: `live-${id}`, source, title: `Saved headline ${id}`, link: `https://www.${source === 'dw' ? 'dw.com' : 'bbc.co.uk'}/news/${id}`, publishedAt: Date.UTC(2026, 11, 29, 23, 40) });
const story = (id, overrides) => ({
  ...report(id), aliases: [], at: Date.UTC(2026, 11, 29, 23, 40), lane: 'conflict', place: 'Yemen', estimated: true, reason: 'Headline describes airstrikes',
  point: { text: 'Force can bring retaliation.', watch: 'Watch for independent accounts.', from: 'headline', word: 'airstrikes' },
  evidence: { label: 'Single publisher', summary: 'Only BBC News reports this.', warnings: [], publishers: 1, official: 0, repeated: false, items: [] },
  coverage: [report(id)], ...overrides,
});
const saved = (date, overrides) => ({
  format: 1, date, capturedAt: Date.parse(`${date}T00:00:00Z`) + 24 * 3600e3 + 4 * 60e3, total: 12, publishers: 5, official: 1, partial: false, gap: null, archiveSince: 0,
  sources: [{ id: 'bbc', fetchedAt: END + 60e3 }, { id: 'dw', fetchedAt: END + 60e3 }], stories: [story('a'), story('b')], versions: [], capped: false, ...overrides,
});
const state = (editions, overrides) => ({ ...NO_EDITIONS, supported: true, mark: 'm', loaded: 'm', items: editions, ...overrides });
const rebuilt = (date) => ({ date, total: 9, publishers: 3, official: 0, partial: false, rows: [{ story: { ...report('a'), title: 'Rebuilt headline a', coverage: [report('a')] }, at: NOW, lane: 'conflict', place: null, reason: null, point: null, evidence: null }] });
const data = {
  days: DAYS.map((date) => ({ date, total: 9, partial: false })), primary: rebuilt(DAYS[0]), secondary: rebuilt(DAYS[1]), comparable: true, note: '',
  topics: [], subjects: [], timeline: null,
};
const page = (overrides) => {
  const parts = historyParts({ mode: 'live', now: NOW, data, message: '', sources: [{ id: 'bbc', fetchedAt: NOW, error: null, stale: false }], saved: state([saved(DAYS[0])]), guideFor: (ids) => ids[0], ...overrides });
  return { ...parts, all: Object.values(parts).map((p) => String(p || '')).join('\n') };
};
const columns = (part) => String(part).split('<section class="history-edition').slice(1).map(words);

/* ---------- Reading ---------- */

test('the news answer says whether there is something to read, and an older server is never asked', () => {
  const older = noteEditions(NO_EDITIONS, { items: [], sources: [] });
  assert.deepEqual([older.supported, needsEditions(older)], [false, false]);
  const none = noteEditions(NO_EDITIONS, { editions: { mark: null, error: false } });
  assert.deepEqual([none.supported, needsEditions(none), none.items], [true, false, []]);
  const some = noteEditions(NO_EDITIONS, { editions: { mark: '1-5-0', error: false } });
  assert.equal(needsEditions(some), true);
  const read1 = takeEditions(some, { editions: [saved(DAYS[0])], error: false }, '1-5-0');
  assert.deepEqual([needsEditions(read1), read1.items.length, read1.failed], [false, 1, false]);
  assert.equal(needsEditions(noteEditions(read1, { editions: { mark: '1-5-0', error: false } })), false, 'the same mark needs no second request');
  assert.equal(needsEditions(noteEditions(read1, { editions: { mark: '1-5-1', error: false } })), true);
});

test('trouble keeps what was read, and is read again with the next answer', () => {
  const held = state([saved(DAYS[0])]);
  const trouble = noteEditions(held, { editions: { mark: null, error: true } });
  assert.deepEqual([trouble.items.length, trouble.failed, needsEditions(trouble)], [1, true, false]);
  for (const answer of [null, {}, { editions: 'x' }]) {
    const failed = takeEditions({ ...held, mark: 'n' }, answer, 'n');
    assert.deepEqual([failed.items.length, failed.failed, needsEditions(failed)], [1, true, true]);
  }
  assert.deepEqual(noteEditions(held, { editions: { mark: null, error: false } }).items, [], 'the last one has expired');
  assert.equal(takeEditions(held, { editions: [saved(DAYS[0])], error: true }, 'm').failed, true, 'the server could not read all of them');
});

test('editions of another form are left out', () => {
  const bad = [null, 1, {}, saved('<b>'), saved(DAYS[1], { stories: null }), saved(DAYS[1], { capturedAt: 'x' }), saved(DAYS[1], { format: 2 }), saved(DAYS[1], { stories: [null] }), saved(DAYS[1], { versions: [{}] })];
  const taken = takeEditions(state([]), { editions: [...bad, saved(DAYS[0])], error: false }, 'm');
  assert.deepEqual(taken.items.map((e) => e.date), [DAYS[0]]);
  assert.equal(taken.failed, true);
});

test('what the server writes can be read and shown', () => {
  // The fixture is an answer of the real service to synthetic feeds.
  const answer = JSON.parse(read('test/fixtures/saved-editions.json'));
  const taken = takeEditions(state([], { loaded: null }), answer, 'm');
  assert.deepEqual([taken.failed, taken.items.map((e) => e.date)], [false, [DAYS[0], DAYS[1], DAYS[2]]]);
  const [first, second] = columns(page({ saved: taken }).saved);
  assert.match(first, /Partial record.*because 1 source has not been read since the date ended.*Not read after the day ended: France 24.*moved “Airstrikes hit military depot in Yemen” to another address/);
  assert.match(second, /changed a headline from “Israeli airstrikes flatten Beirut suburb of Dahiyeh” to “Beirut suburb hit in overnight strikes”/);
});

test('no damaged field of an edition can stop the page or print a wrong value', () => {
  const answer = JSON.parse(read('test/fixtures/saved-editions.json'));
  const render = (edition) => page({ saved: takeEditions(state([], { loaded: null }), { editions: [edition], error: false }, 'm') }).saved;
  const reported = structuredClone(answer.editions[0]);
  reported.stories[0].evidence.items = [null];
  assert.match(words(render(reported)), /could not be read completely/);
  assert.doesNotMatch(words(render(reported)), /Looking for|No edition was saved/);

  const paths = [];
  const visit = (value, path) => {
    if (path.length) paths.push(path);
    if (value && typeof value === 'object') for (const key of Object.keys(value)) visit(value[key], [...path, key]);
  };
  visit(answer.editions[0], []);
  assert.ok(paths.length > 80);
  for (const path of paths) {
    for (const wrong of [null, undefined, {}, [null], -1.5]) {
      const edition = structuredClone(answer.editions[0]);
      path.slice(0, -1).reduce((value, key) => value[key], edition)[path.at(-1)] = wrong;
      const text = words(render(edition));
      assert.doesNotMatch(text, /undefined|\bnull\b|NaN|Invalid|\[object|-1\.5/, `${path.join('.')} as ${JSON.stringify(wrong)}`);
      assert.doesNotMatch(text, /\b0 matching/, `${path.join('.')} as ${JSON.stringify(wrong)}`);
    }
  }
});

/* ---------- Page ---------- */

test('a saved edition stands apart from the rebuilt one, with its capture time and version', () => {
  const { saved: part, editions, head, topics } = page();
  const [first, second] = columns(part);
  assert.match(words(part), /^Saved editions/);
  assert.match(first, /Saved edition Tuesday,? 29 December 2026 Captured 30 Dec 2026, 00:04 UTC\. Version 1, as saved\./);
  assert.match(first, /12 matching stories, 5 news publishers, 1 official source/);
  assert.match(first, /Saved headline a/);
  assert.match(first, /23:40 UTC/);
  assert.match(second, /Monday,? 28 December 2026 No edition was saved for this day/);
  assert.doesNotMatch(second, /Saved edition/, 'a day without one is not labelled as saved');
  assert.match(second, /shortly after midnight UTC if its server is running.*does not recreate missed days/);
  assert.doesNotMatch(words(part), /headlines of that moment|never afterwards/);
  assert.match(columns(editions)[0], /Rebuilt now Tuesday,? 29 December 2026.*Rebuilt headline a/);
  assert.doesNotMatch(words(editions), /Saved headline/);
  assert.match(words(head), /not saved copies/);
  assert.match(words(topics), /rebuilt now/i);
});

test('a timeline says that it is rebuilt too', () => {
  const timeline = { id: 'talks', name: 'Talks', days: DAYS.map((date) => ({ date, total: 0, partial: false, gap: null, rows: [] })) };
  assert.match(words(page({ data: { ...data, timeline } }).subject), /rebuilt now.*not taken from saved editions/i);
});

test('saved stories link to an original and to a guide only while Meridian still holds the report', () => {
  const held = String(page().saved);
  assert.match(held, /<h4 class="history-title"><a href="#\/story\/live-a" data-id="saved-story-2026-12-29-live-a">Saved headline a<\/a><\/h4>/);
  assert.match(held, /href="https:\/\/www\.bbc\.co\.uk\/news\/a" target="_blank" rel="noopener noreferrer"/);
  assert.match(held, /data-disclosure="evidence-saved-2026-12-29-live-a"/);
  assert.match(held, /data-disclosure="prompt-saved-2026-12-29-live-a"/);
  const gone = String(page({ guideFor: () => null }).saved);
  assert.doesNotMatch(gone, /#\/story\//);
  assert.match(gone, /<h4 class="history-title">Saved headline a<\/h4>/);
  assert.match(gone, /https:\/\/www\.bbc\.co\.uk\/news\/a/);
  const asked = [];
  const change = { version: 2, seenAt: END, changes: [{ report: 'live-a', source: 'bbc', from: report('a'), to: { ...report('a'), id: 'live-new' } }] };
  page({ saved: state([saved(DAYS[0], { stories: [story('a', { aliases: ['live-old'] })], versions: [change] })]), guideFor: (ids) => { asked.push(ids); return null; } });
  assert.deepEqual(asked[0], ['live-a', 'live-old', 'live-new'], 'a reissued report is still found');
});

test('later wording is listed as versions, without calling it a correction', () => {
  const versions = [
    { version: 2, seenAt: Date.UTC(2026, 11, 30, 8, 10), changes: [{ report: 'live-a', source: 'bbc', from: { title: 'Saved headline a', link: report('a').link }, to: { id: 'live-a2', title: 'New headline a', link: report('a').link } }] },
    { version: 3, seenAt: Date.UTC(2026, 11, 30, 9, 0), changes: [{ report: 'live-b', source: 'bbc', from: { title: 'Saved headline b', link: report('b').link }, to: { id: 'live-b', title: 'Saved headline b', link: 'https://www.bbc.co.uk/news/moved' } }] },
  ];
  const [first] = columns(page({ saved: state([saved(DAYS[0], { versions })]) }).saved);
  assert.match(first, /Version 1, as saved\. Changes up to version 3 follow below\./);
  assert.match(first, /Saved headline a.*Headline changed later/);
  assert.match(first, /Version 2 , noticed 30 Dec 2026, 08:10 UTC BBC News changed a headline from “Saved headline a” to “New headline a”/);
  assert.match(first, /Version 3 , noticed 30 Dec 2026, 09:00 UTC BBC News moved “Saved headline b” to another address/);
  assert.match(first, /does not know why.*update, a rewording or a correction/);
  assert.match(String(page({ saved: state([saved(DAYS[0], { versions })]) }).saved), /href="https:\/\/www\.bbc\.co\.uk\/news\/moved"/);
  assert.match(columns(page().saved)[0], /No later change to these headlines was noticed while they were in the feeds/);
  assert.match(columns(page({ saved: state([saved(DAYS[0], { versions, capped: true })]) }).saved)[0], /further changes are not recorded/i);
});

test('gaps at the time of saving are named, and unknown is not zero', () => {
  const show = (overrides) => columns(page({ saved: state([saved(DAYS[0], overrides)]) }).saved)[0];
  const partial = show({ partial: true, gap: '1 source has not been read since the date ended', sources: [{ id: 'bbc', fetchedAt: END + 1 }, { id: 'dw', fetchedAt: END - 1 }, { id: 'un', fetchedAt: null }] });
  assert.match(partial, /Partial record.*At least 12 matching stories/);
  assert.match(partial, /may have been missing, because 1 source has not been read since the date ended/);
  assert.match(partial, /Not read after the day ended: DW and UN News/);
  const none = show({ total: null, publishers: null, official: null, partial: true, gap: 'no archive is available', stories: [] });
  assert.match(none, /Not available/);
  assert.doesNotMatch(none, /\b0\b matching|null/);
  assert.match(show({ total: 0, publishers: 0, official: 0, stories: [] }), /0 matching stories.*None of the reports held then matched/);
  assert.match(show({ total: 0, partial: true, gap: 'x', stories: [] }), /None kept/);
});

test('a withdrawn story shows that something is missing, but not its wording', () => {
  const [first] = columns(page({ saved: state([saved(DAYS[0], { stories: [{ hidden: true }, story('b', { evidence: null, point: null, reason: null })] })]) }).saved);
  assert.match(first, /One selected story is not shown, because its source no longer lists it or its link can no longer be checked/);
  assert.match(first, /Saved headline b/);
});

test('older servers, loading, errors and dates without an edition each say what is known', () => {
  const show = (value) => words(page({ saved: value }).saved);
  assert.match(show({ ...NO_EDITIONS, supported: false }), /This Meridian server does not save editions/);
  assert.match(show(state([])), /No edition was saved for 29 Dec or 28 Dec.*shortly after midnight UTC/);
  assert.match(show(state([], { mark: 'n', loaded: null })), /Looking for saved editions/);
  assert.match(show(state([], { failed: true })), /could not be read.*not known whether/);
  assert.doesNotMatch(show(state([], { failed: true })), /No edition was saved/);
  const mixed = columns(page({ saved: state([saved(DAYS[0])], { failed: true }) }).saved);
  assert.match(mixed[0], /Saved headline a/);
  assert.match(mixed[1], /could not be read/);
  assert.equal(show(undefined), '');
  assert.equal(words(page({ mode: 'demo' }).saved), '');
  assert.equal(words(page({ loading: true }).saved), '');
});

test('other days with a saved edition can be opened, and keep the subject', () => {
  const timeline = { id: 'talks', name: 'Talks', days: DAYS.map((date) => ({ date, total: 0, partial: false, gap: null, rows: [] })) };
  const part = String(page({ data: { ...data, timeline }, saved: state([saved(DAYS[0]), saved(DAYS[2]), saved(DAYS[4])]) }).saved);
  assert.match(words(part), /Also saved: 27 Dec 25 Dec/);
  assert.match(part, new RegExp(`href="#/briefings/archive/${DAYS[2]}/${DAYS[1]}/talks" data-id="saved-day-${DAYS[2]}" data-target="history-saved"`));
  assert.match(part, /<h2 id="history-saved" tabindex="-1">/);
  assert.doesNotMatch(words(page().saved), /Also saved/);
});

test('hostile stored text is escaped and unsafe addresses are not links', () => {
  const nasty = { ...report('x'), title: '<img src=x>', link: 'javascript:alert(1)' };
  const versions = [{ version: 2, seenAt: END, changes: [{ report: 'live-x', source: 'bbc', from: { title: '<u>', link: 'javascript:1' }, to: { id: '"><i>', title: '<script>', link: 'javascript:2' } }] }];
  const edition = saved(DAYS[0], { gap: '<s>', partial: true, versions, stories: [story('x', { ...nasty, id: '"><i>', place: '<b>', reason: '<em>', coverage: [{ ...nasty, id: '"><i>' }], evidence: null })] });
  assert.doesNotMatch(page({ saved: state([edition]) }).all, /<img|<script|javascript:|"><i>|<b>|<u>|<s>|<em>/);
});

test('an unchanged refresh leaves the saved editions alone, and no state prints a missing value', () => {
  assert.ok(sameMarkup(String(page().saved), String(page({ now: NOW + 60e3 }).saved)));
  for (const value of [state([saved(DAYS[0], { stories: [], official: undefined })]), state([]), { ...NO_EDITIONS }]) {
    assert.doesNotMatch(words(page({ saved: value }).all), /undefined|\bnull\b|NaN|Invalid|\[object/);
  }
  assert.match(String(page({ credit: () => html`<span>By Ada</span>` }).saved), /By Ada/, 'the licence asks for the credit');
});

test('the page script reads editions only for the Archive and only when the mark is new', () => {
  const main = read('src/main.js');
  const body = main.slice(main.indexOf('async function loadEditions()'), main.indexOf('/** The reader\'s own refresh'));
  assert.match(body, /if \(!isArchive\(\) \|\| state\.mode !== 'live' \|\| !needsEditions\(live\.editions\)/);
  assert.match(body, /fetch\('\/api\/news\/editions'/);
  assert.equal(main.split("'/api/news/editions'").length, 2);
  assert.doesNotMatch(body.slice(0, body.indexOf('\n}\n')), /setInterval|setTimeout/);
  assert.match(read('src/lib/redraw.js'), /\.saved-story h4 a/);
});
