import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { briefingTabs } from '../src/intelligence/daily-view.js';
import { combine, takeArchive } from '../src/context/archive.js';
import { buildHistory } from '../src/intelligence/history.js';
import { archivePath, editionNames, historyParts, nextFocus, readDates } from '../src/intelligence/history-view.js';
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
  assert.match(words(briefingTabs('daily')), /Daily briefing Your briefing All headlines Archive/);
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
  assert.match(words(picker), /A plus sign marks a partial record/);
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
  assert.match(words(unsafe.topics), /Talks 0 At least 2/, 'a count from a partial day is a minimum');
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

test('a partial day without a match is not a zero, in the day row and in every row of the table', () => {
  const partial = { ...data, comparable: false, days: data.days.map((d, i) => ({ ...d, partial: i === 5 || i === 6 || i === 1 })), secondary: { ...secondary, total: 0, partial: true, rows: [] },
    topics: [{ name: 'Strikes', primary: 5, secondary: 0 }, { name: 'Talks', primary: 0, secondary: 0 }] };
  const { topics, picker } = page({ data: partial });
  assert.match(words(topics), /All matching stories 12 None kept, partial record/);
  assert.match(words(topics), /Strikes 5 None kept, partial record/);
  assert.match(words(topics), /Talks 0 None kept, partial record/);
  const chips = words(String(picker).split('Compare with')[0]);
  assert.match(chips, /Tue 29 Dec 12 Mon 28 Dec 11\+ At least 11, partial record/);
  assert.match(chips, /Thu 24 Dec 0\+ None kept, partial record Wed 23 Dec – Not available/);
});

/* ---------- Subject timeline ---------- */

const quiet = { rows: [], partial: false, gap: null };
const subjectDays = [
  { date: DAYS[0], total: 0, ...quiet },
  { date: DAYS[1], total: 5, partial: false, gap: null, rows: ['p', 'q', 'r', 's', 't'].map((id) => row(id, DAYS[1])) },
  { date: DAYS[2], total: 1, partial: true, gap: 'the archive could not be read fully', rows: [row('u', DAYS[2])] },
  { date: DAYS[3], total: 0, ...quiet, partial: true, gap: 'no report was first seen for more than six hours' },
  { date: DAYS[4], total: null, ...quiet, partial: true },
  { date: DAYS[5], total: 0, ...quiet }, { date: DAYS[6], total: 0, ...quiet },
];
const subjects = [{ id: 'sanctions', name: 'Sanctions', total: 6 }, { id: 'military-activity', name: 'Military activity', total: 2 }];
const chosenSubject = { ...data, subjects, timeline: { id: 'sanctions', name: 'Sanctions', days: subjectDays } };
const subjectPage = (overrides) => page({ data: chosenSubject, requested: [DAYS[0], DAYS[1], 'sanctions'], ...overrides });
const dayParts = (part) => String(part).split('<li class="subject-day').slice(1);

test('the archive offers every subject as a link that keeps both dates', () => {
  assert.equal(archivePath(DAYS[0], DAYS[1], 'sanctions'), `#/briefings/archive/${DAYS[0]}/${DAYS[1]}/sanctions`);
  const plain = page({ data: { ...data, subjects, timeline: null } });
  assert.match(String(plain.picker), new RegExp(`href="#/briefings/archive/${DAYS[0]}/${DAYS[1]}/military-activity" data-id="subject-military-activity"`));
  assert.match(String(plain.picker), /data-id="subject-all" aria-current="true"/);
  assert.equal(words(plain.subject), '', 'the plain archive shows no timeline');
  const picker = String(subjectPage().picker);
  assert.match(picker, /data-id="subject-sanctions" aria-current="true"/);
  assert.match(picker, new RegExp(`href="#/briefings/archive/${DAYS[0]}/${DAYS[1]}" data-id="subject-all"`));
  const dates = [...picker.matchAll(/href="([^"]+)" data-id="(?:primary|secondary)-/g)].map(([, href]) => href);
  assert.equal(dates.length, 14);
  for (const href of dates) assert.match(href, /\/sanctions$/, 'other dates keep the subject');
});

test('the number beside a day is said to cover all subjects, also while one is chosen', () => {
  assert.match(words(subjectPage().picker), /number beside each day counts the matching stories on all subjects that are still held, not only those on Sanctions\./);
  assert.match(words(page().picker), /number beside each day counts the matching stories on all subjects that are still held\./);
});

test('each of the seven days reads as counted, partial, zero or unavailable', () => {
  const { subject } = subjectPage();
  const days = dayParts(subject).map(words);
  assert.equal(days.length, 7);
  assert.match(days[0], /Tue 29 Dec 0 stories.*None of the retained reports from this day matched/);
  assert.doesNotMatch(days[0], /Partial|Not available/);
  assert.match(days[1], /Mon 28 Dec 5 stories/);
  assert.match(days[2], /At least 1 story Partial record.*may be missing, because the archive could not be read fully/);
  assert.match(days[3], /None kept Partial record.*because no report was first seen for more than six hours, so there may have been some/);
  assert.doesNotMatch(days[3], /\b0\b/);
  assert.match(days[4], /Not available.*does not mean that nothing was reported/);
  assert.doesNotMatch(days[4], /\b0\b|Partial record/);
  assert.match(words(subject), /6 matching stories are still held.*2 days have a partial record.*1 day is not available/);
});

test('a timeline gives no change, trend or rise', () => {
  const text = words(subjectPage().subject);
  assert.match(text, /not events/);
  assert.match(text, /does not show that a situation grew or eased/);
  assert.doesNotMatch(text, /\d+ (?:more|fewer)(?! stor)|no change|escalat|trend|[↑↓▲▼%]/i);
});

test('timeline stories link to the guide, the original and their evidence, and long days open further', () => {
  const [, busy] = dayParts(subjectPage().subject);
  assert.match(busy, /<h4><a href="#\/story\/live-p" data-id="subject-story-2026-12-28-live-p">Headline p<\/a><\/h4>/);
  assert.match(busy, /href="https:\/\/www\.bbc\.co\.uk\/news\/p" target="_blank" rel="noopener noreferrer"/);
  assert.match(busy, /data-disclosure="evidence-subject-2026-12-28-live-p"/);
  assert.match(busy, /23:40 UTC/);
  assert.equal(busy.split('<details class="subject-more"')[0].match(/<h4>/g).length, 3);
  assert.match(busy, /<details class="subject-more" data-disclosure="subject-more-sanctions-2026-12-28">\s*<summary data-id="subject-more-sanctions-2026-12-28">2 more stories/);
  const open = subjectPage({ disclosed: new Set(['subject-more-sanctions-2026-12-28']) });
  assert.match(String(open.subject), /data-disclosure="subject-more-sanctions-2026-12-28" open>/);
  // Editions own the h2 and h3 story links, by which redraw.js finds the reader's place.
  assert.doesNotMatch(String(subjectPage().subject), /<h[23][^>]*>\s*<a/);
});

test('each day leads to a comparison with its neighbour and keeps the subject', () => {
  const { subject } = subjectPage();
  const pairs = [...String(subject).matchAll(/<a class="subject-pair" href="([^"]+)" data-id="([^"]+)" data-target="history-topics"([^>]*)>/g)];
  assert.deepEqual(pairs.map(([, href]) => href), DAYS.map((d, i) => archivePath(d, DAYS[i + 1] ?? DAYS[5], 'sanctions')));
  assert.deepEqual(pairs.map(([, , , rest]) => rest.includes('aria-current')), [true, false, false, false, false, false, false]);
  assert.match(words(subject), /Compare 28 Dec with 27 Dec/);
  assert.match(String(subjectPage().topics), /<h2 id="history-topics" tabindex="-1">/);
  assert.match(String(subject), /<h2 id="history-subject" tabindex="-1">/);
});

test('subjects in the comparison lead to their timeline, and the chosen one is marked', () => {
  const { topics } = subjectPage();
  assert.match(String(topics), new RegExp(`<a href="#/briefings/archive/${DAYS[0]}/${DAYS[1]}/sanctions" data-id="topic-sanctions" data-target="history-subject"[^>]*aria-current="true"[^>]*>Sanctions</a>`));
  assert.match(String(topics), /<th scope="row">Talks<\/th>/, 'without a timeline there is no link');
});

test('an unknown subject and expired dates are explained without repeating the address', () => {
  const unknown = page({ data: { ...data, subjects, timeline: null }, requested: [DAYS[0], DAYS[1], '<b>x'] });
  assert.match(words(unknown.picker), /subject in the address is not known/);
  assert.doesNotMatch(unknown.all, /<b>x|&lt;b/);
  const expired = subjectPage({ requested: ['2020-01-01', '2020-01-02', 'sanctions'] });
  assert.match(words(expired.picker), /dates in the address.*29 Dec and 28 Dec/);
  assert.doesNotMatch(words(expired.picker), /subject in the address/);
  assert.match(words(expired.subject), /Sanctions/);
  assert.doesNotMatch(words(subjectPage().picker), /in the address/);
});

test('an unchanged refresh leaves the timeline alone, and Demo and loading show none', () => {
  assert.ok(sameMarkup(String(subjectPage().subject), String(subjectPage({ now: NOW + 60e3, message: 'Updated 14:06.' }).subject)));
  assert.equal(words(subjectPage({ mode: 'demo' }).subject), '');
  assert.equal(words(subjectPage({ loading: true }).subject), '');
});

test('hostile subject text is escaped', () => {
  const bad = row('x', DAYS[0], { place: '"><i>', story: { title: '<img src=x>', link: 'javascript:alert(1)', coverage: undefined } });
  const timeline = { id: '"><u>', name: '<u>t</u>', days: subjectDays.map((d) => ({ ...d, total: 1, rows: [bad], gap: '<s>' })) };
  assert.doesNotMatch(page({ data: { ...chosenSubject, subjects: [{ id: '"><u>', name: '<u>', total: 1 }], timeline } }).all, /<img|javascript:|"><i>|<u>|<s>/);
});

/* ---------- Routing ---------- */

test('every link of a real archive page opens the dates and subject that it names', () => {
  const HOUR = 3600e3;
  const today = Date.UTC(2026, 11, 30);
  const item = (time, i, title) => ({ id: `live-${i}`, source: 'bbc', title, summary: '', link: `https://www.bbc.co.uk/news/${i}`, publishedAt: time, archivedAt: time, place: null, severity: 'low' });
  const items = Array.from({ length: 96 }, (_, i) => item(today - 191 * HOUR + i * 2 * HOUR, i, i % 24 === 5 ? 'EU imposes new sanctions on Belarus' : `Village choir number ${i} wins a prize`));
  const archive = takeArchive(undefined, { archiveItems: items, archiveSince: today - 191 * HOUR });
  const open = (address) => {
    const requested = address.replace(/^#\/briefings\/archive\/?/, '').split('/');
    const built = buildHistory(combine([], archive), { now: NOW, sources: live.sources, archive, ...readDates(requested), subject: requested[2] });
    return { built, parts: page({ data: built, requested }) };
  };
  const start = open(`#/briefings/archive/${DAYS[1]}/${DAYS[4]}/sanctions`);
  const links = [...new Set([...start.parts.all.matchAll(/href="(#\/briefings\/archive\/[^"]+)"/g)].map(([, href]) => href))];
  assert.ok(links.length > 14);
  for (const href of links) {
    const { built, parts } = open(href);
    assert.equal(archivePath(built.primary.date, built.secondary.date, built.timeline?.id), href);
    assert.doesNotMatch(words(parts.picker), /in the address/, href);
  }
});

test('focus stays on the used link, follows it to another part of the page and returns with Back', () => {
  const [a, b] = [archivePath(DAYS[0], DAYS[1], 'talks'), archivePath(DAYS[2], DAYS[3], 'talks')];
  assert.deepEqual(nextFocus({ address: b, pressed: { to: b, id: 'primary-x' } }), { id: 'primary-x' });
  assert.deepEqual(nextFocus({ address: b, pressed: { to: b, id: 'pair-x', target: 'history-topics' } }), { target: 'history-topics' });
  const origin = { from: a, id: 'pair-x', top: 420 };
  assert.deepEqual(nextFocus({ address: a, pressed: null, origin }), { id: 'pair-x', top: 420 });
  assert.deepEqual(nextFocus({ address: a, pressed: { to: b, id: 'primary-x' }, origin, active: 'secondary-y' }), { id: 'pair-x', top: 420 }, 'a link opened elsewhere does not count');
  assert.deepEqual(nextFocus({ address: b, pressed: null, origin, active: 'secondary-y' }), { id: 'secondary-y' });
  assert.deepEqual(nextFocus({ address: b }), {});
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
  assert.match(body, /buildHistory\(live\.all, \{ now, sources: live\.sources, archive: live\.archive, error: live\.error, day, compare, subject: route\(\)\.rest\[2\] \}\)/);
  assert.match(main, /else if \(isArchive\(\)\) \{ keepPlace\(\$\('#page'\), renderHistory\); return; \}/, 'saving updates every edition that holds the story');
  assert.doesNotMatch(body, /visits|fetch\(|store\./);
  assert.doesNotMatch(read('src/intelligence/history-view.js'), /from '\.\/history\.js'/);
});

test('the page script moves focus by the used link and finds timeline stories again', () => {
  const main = read('src/main.js');
  assert.match(main, /nextFocus\(\{ address: location\.hash, pressed: link, origin/);
  assert.match(main, /event\.metaKey \|\| event\.ctrlKey \|\| event\.shiftKey/, 'a link opened in a new tab does not move focus here');
  assert.match(read('src/lib/redraw.js'), /\.subject-day h4 a/, 'a refresh keeps the place in a timeline');
});
