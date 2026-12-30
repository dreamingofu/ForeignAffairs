import test from 'node:test';
import assert from 'node:assert/strict';
import { combine, takeArchive } from '../src/context/archive.js';
import { groupCoverage } from '../src/lib/coverage.js';
import { estimateLocation, explainSeverity } from '../src/lib/estimate.js';
import { buildDaily } from '../src/intelligence/daily.js';
import { buildHistory } from '../src/intelligence/history.js';

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const TODAY = Date.parse('2026-12-30T00:00:00Z');
const NOW = TODAY + 9 * HOUR;
const HOSTS = { bbc: 'www.bbc.co.uk', dw: 'www.dw.com', aljazeera: 'www.aljazeera.com', fcdo: 'www.gov.uk' };
const SOURCES = Object.keys(HOSTS).map((id) => ({ id, fetchedAt: NOW, stale: false, error: null }));
const DATES = ['2026-12-29', '2026-12-28', '2026-12-27', '2026-12-26', '2026-12-25', '2026-12-24', '2026-12-23'];
const at = (text) => Date.parse(`${text}Z`);

let seq = 0;
/** A report as the archive returns it, first seen ten minutes after publication. */
const article = (time, title, { source = 'bbc', summary = '', ...rest } = {}) => {
  seq += 1;
  const publishedAt = typeof time === 'string' ? at(time) : time;
  return {
    id: `live-${String(seq).padStart(4, '0')}`, source, title, summary, topic: 'Security', term: null,
    link: `https://${HOSTS[source]}/news/${seq}`, publishedAt, archivedAt: publishedAt === null ? null : publishedAt + 10 * 60e3,
    severity: explainSeverity(`${title} ${summary}`).level, place: estimateLocation(title, summary, source), ...rest,
  };
};
/** An unrelated report every two hours from eight days ago until now, so that recording has no visible gap. */
const routine = (skip = () => false) => {
  const out = [];
  for (let time = TODAY - 8 * DAY; time < NOW; time += 2 * HOUR) if (!skip(time)) out.push(article(time, `Village choir number ${time / HOUR} wins a prize`));
  return out;
};
/** What the page holds after a response: the archive and one combined, grouped list. */
const build = (archived, options = {}, current = []) => {
  const archive = takeArchive(undefined, { archiveItems: archived, archiveSince: NOW - 7 * DAY, archiveError: false });
  return buildHistory(combine(current, archive), { now: NOW, sources: SOURCES, archive, ...options });
};
const titles = (edition) => edition.rows.map((r) => r.story.title);
const totals = (history) => Object.fromEntries(history.days.map((d) => [d.date, d.total]));

/* ---------- Dates ---------- */

test('lists the seven completed UTC dates, newest first, without today', () => {
  const history = build([...routine(), article('2026-12-30T01:00:00', 'Airstrikes hit military depot in Yemen')]);
  assert.deepEqual(history.days.map((d) => d.date), DATES);
  assert.ok(history.days.every((d) => d.total === 0), 'a report of today belongs to no completed date');
  const midnight = buildHistory([], { now: TODAY });
  assert.equal(midnight.days[0].date, '2026-12-29', 'the date that has just ended is complete');
  assert.equal(buildHistory([], { now: TODAY - 1 }).days[0].date, '2026-12-28');
});

test('a date runs from midnight UTC up to the next midnight', () => {
  const history = build([
    ...routine(),
    article('2026-12-28T00:00:00.000', 'Airstrikes hit military depot in Yemen'),
    article('2026-12-28T23:59:59.999', 'Kenya and Uganda hold border talks'),
    article('2026-12-29T00:00:00.000', 'EU imposes new sanctions on Belarus'),
  ], { day: '2026-12-28', compare: '2026-12-29' });
  assert.deepEqual(titles(history.primary).sort(), ['Airstrikes hit military depot in Yemen', 'Kenya and Uganda hold border talks']);
  assert.deepEqual(titles(history.secondary), ['EU imposes new sanctions on Belarus']);
  assert.equal(totals(history)['2026-12-27'], 0);
});

test('missing or unusable input still gives dates and two distinct empty editions', () => {
  for (const history of [buildHistory(), buildHistory(null, { now: NOW }), buildHistory([null, {}], { now: NaN, archive: {} })]) {
    assert.equal(history.days.length, 7);
    assert.ok(history.days.every((d) => d.total === null));
    assert.notEqual(history.primary.date, history.secondary.date);
    assert.deepEqual([history.primary.total, history.primary.publishers, history.primary.official, history.primary.rows, history.primary.partial], [null, null, null, [], true]);
    assert.equal(history.comparable, false);
    assert.deepEqual(history.topics, []);
    assert.match(history.note, /not show that nothing happened/);
  }
});

/* ---------- Editions ---------- */

test('an edition is what the daily briefing selects from the reports of that date alone', () => {
  const day = [
    article('2026-12-28T08:00:00', 'Israeli airstrikes flatten Beirut suburb of Dahiyeh'),
    article('2026-12-28T09:00:00', 'Israeli airstrikes flatten Dahiyeh suburb in Beirut', { source: 'dw' }),
    article('2026-12-28T10:00:00', 'UK imposes new sanctions on Belarus', { source: 'fcdo' }),
    article('2026-12-28T11:00:00', 'Kenya and Uganda hold border talks'),
  ];
  const { primary } = build([...routine(), ...day], { day: '2026-12-28' });
  const expected = buildDaily(groupCoverage(day), { now: at('2026-12-28T23:59:59.999') });
  assert.deepEqual([primary.total, primary.publishers, primary.official], [3, 2, 1]);
  assert.deepEqual(titles(primary), expected.rows.map((r) => r.story.title));
  assert.deepEqual(Object.keys(primary.rows[0]).sort(), ['at', 'evidence', 'lane', 'place', 'point', 'reason', 'story']);
  const strike = primary.rows.find((r) => r.lane === 'conflict');
  assert.equal(strike.evidence.publishers, 2);
  assert.match(strike.point.text, /^Force against/);
  assert.deepEqual([strike.story.id, strike.story.link, strike.story.source, strike.story.archived], [day[1].id, day[1].link, 'dw', true]);
});

test('a story that runs past midnight takes nothing from the other date', () => {
  const late = article('2026-12-28T23:00:00', 'Israeli airstrikes flatten Beirut suburb of Dahiyeh');
  const next = article('2026-12-29T01:00:00', 'Israeli airstrikes flatten Dahiyeh suburb in Beirut', { source: 'dw' });
  const history = build([...routine(), late, next]);
  assert.equal(combine([], { items: [late, next] })[0].group, combine([], { items: [late, next] })[1].group, 'one group on the page');
  assert.deepEqual([history.primary.date, history.secondary.date], ['2026-12-29', '2026-12-28']);
  assert.deepEqual(history.primary.rows[0].story.coverage.map((c) => c.id), [next.id]);
  assert.deepEqual(history.secondary.rows[0].story.coverage.map((c) => c.id), [late.id], 'no later report leaks in');
  assert.equal(history.secondary.rows[0].evidence.publishers, 1);
});

test('a report of the date before does not split one story into two', () => {
  const [before, morning, evening] = [['2026-12-28T10:00:00', 'dw'], ['2026-12-29T09:00:00', 'bbc'], ['2026-12-29T18:00:00', 'aljazeera']]
    .map(([time, source]) => article(time, 'Israeli airstrikes flatten Beirut suburb of Dahiyeh', { source }));
  const groups = combine([], { items: [before, morning, evening] }).map((i) => i.group);
  assert.deepEqual(groups, [before.id, before.id, evening.id], 'the page has two groups, because the first and last are over a day apart');
  const { primary } = build([...routine(), before, morning, evening]);
  assert.equal(primary.total, 1);
  assert.deepEqual(primary.rows[0].story.coverage.map((c) => c.id), [evening.id, morning.id]);
});

test('one report or page counts once in a date', () => {
  const strike = article('2026-12-29T08:00:00', 'Airstrikes hit military depot in Yemen');
  const reissued = article('2026-12-29T10:00:00', 'Yemen depot hit in airstrikes, officials say', { link: `${strike.link}?utm_source=rss` });
  const archive = takeArchive(undefined, { archiveItems: routine(), archiveSince: NOW - 7 * DAY });
  const history = buildHistory([...combine([], archive), strike, { ...strike }, reissued], { now: NOW, sources: SOURCES, archive });
  assert.equal(history.primary.total, 1);
  assert.equal(history.primary.rows.length, 1);
});

test('only live reports with an exact publication time count', () => {
  const title = 'Airstrikes hit military depot in Yemen';
  const history = build([
    ...routine(),
    article('2026-12-29T08:00:00', title, { dateOnly: true }),
    article(null, title, { occurredAt: at('2026-12-29T08:00:00'), archivedAt: at('2026-12-29T09:00:00') }),
    article('2026-12-29T08:00:00', title, { id: 'demo-1' }),
    article('2026-12-29T08:00:00', 'No airstrikes hit Yemen, officials say'),
  ]);
  assert.equal(totals(history)['2026-12-29'], 0);
});

/* ---------- Choosing dates ---------- */

const week = () => [...routine(),
  article('2026-12-28T08:00:00', 'Airstrikes hit military depot in Yemen'), article('2026-12-28T09:00:00', 'EU imposes new sanctions on Belarus'),
  article('2026-12-27T08:00:00', 'Kenya and Uganda hold border talks'), article('2026-12-25T08:00:00', 'Airstrikes hit military depot in Sudan')];
const chosen = ({ primary, secondary }) => [primary.date, secondary.date];

test('starts with the newest date that has matching stories and the date before it', () => {
  const history = build(week());
  assert.deepEqual(chosen(history), ['2026-12-28', '2026-12-27']);
  assert.deepEqual(totals(history), { '2026-12-29': 0, '2026-12-28': 2, '2026-12-27': 1, '2026-12-26': 0, '2026-12-25': 1, '2026-12-24': 0, '2026-12-23': 0 });
});

test('chosen dates are kept in the order given', () => {
  assert.deepEqual(chosen(build(week(), { day: '2026-12-25', compare: '2026-12-29' })), ['2026-12-25', '2026-12-29']);
  assert.deepEqual(chosen(build(week(), { day: '2026-12-27' })), ['2026-12-27', '2026-12-26']);
  assert.deepEqual(chosen(build(week(), { day: '2026-12-23' })), ['2026-12-23', '2026-12-24'], 'nothing is older than the oldest date');
});

test('dates that cannot be shown fall back to distinct ones, and the note says so', () => {
  for (const bad of ['2026-12-30', '2026-12-22', '2026-12-32', 'yesterday', '', 20261228, null, '__proto__']) {
    const history = build(week(), { day: bad, compare: bad });
    assert.deepEqual(chosen(history), ['2026-12-28', '2026-12-27'], String(bad));
  }
  assert.match(build(week(), { day: '2026-12-22' }).note, /last seven completed/);
  assert.doesNotMatch(build(week()).note, /last seven completed/);
  assert.deepEqual(chosen(build(week(), { day: '2026-12-27', compare: '2026-12-27' })), ['2026-12-27', '2026-12-26']);
  const [first, second] = chosen(build(week(), { compare: '2026-12-28' }));
  assert.equal(second, '2026-12-28');
  assert.notEqual(first, second);
});

test('the default comparison passes over a date without retained reports', () => {
  const missing = (time) => time >= at('2026-12-27T00:00:00') && time < at('2026-12-28T00:00:00');
  const history = build([...routine(missing), article('2026-12-28T08:00:00', 'Airstrikes hit military depot in Yemen')]);
  assert.deepEqual(chosen(history), ['2026-12-28', '2026-12-26']);
  assert.equal(totals(history)['2026-12-27'], null);
});

/* ---------- Gaps ---------- */

test('a date without retained reports is unavailable, and one without matches is zero', () => {
  const missing = (time) => time >= at('2026-12-27T00:00:00') && time < at('2026-12-28T00:00:00');
  const history = build([...routine(missing), article('2026-12-28T08:00:00', 'Airstrikes hit military depot in Yemen')], { day: '2026-12-27', compare: '2026-12-26' });
  assert.deepEqual([history.primary.total, history.primary.publishers, history.primary.official, history.primary.partial], [null, null, null, true]);
  assert.deepEqual([history.secondary.total, history.secondary.publishers, history.secondary.official, history.secondary.partial], [0, 0, 0, false]);
  assert.equal(history.comparable, false);
  assert.match(history.note, /27 December.*not show that nothing happened/);
});

test('two fully recorded dates can be compared', () => {
  const history = build(week());
  assert.equal(history.comparable, true);
  assert.deepEqual([history.primary.partial, history.secondary.partial], [false, false]);
  assert.match(history.note, /not saved copies/);
  assert.match(history.note, /not .*events/);
  assert.doesNotMatch(history.note, /[<>]|undefined|null|NaN/);
});

test('possible gaps prevent a comparison but never hide the reports', () => {
  const held = week();
  const archive = takeArchive(undefined, { archiveItems: held, archiveSince: NOW - 7 * DAY });
  const down = (rest) => [...SOURCES.slice(1), { ...SOURCES[0], ...rest }];
  const stopped = (time) => time > at('2026-12-28T10:00:00') && time < at('2026-12-28T20:00:00');
  const cases = {
    'no archive': { archive: null },
    'unsupported archive': { archive: { ...archive, supported: false } },
    'failed archive': { archive: { ...archive, error: true } },
    'unknown start': { archive: { ...archive, since: null } },
    'late start': { archive: { ...archive, since: at('2026-12-28T00:00:00.001') } },
    'unknown sources': { sources: [] },
    'source not read since': { sources: down({ stale: true, error: 'offline', fetchedAt: at('2026-12-28T12:00:00') }) },
    'source never read': { sources: down({ stale: false, error: 'offline', fetchedAt: null }) },
    'recording stopped': { items: held.filter((i) => !stopped(i.publishedAt)) },
  };
  for (const [name, { items = held, ...options }] of Object.entries(cases)) {
    const history = buildHistory(combine([], { items }), { now: NOW, sources: SOURCES, archive, ...options });
    assert.equal(history.comparable, false, name);
    assert.equal(history.primary.date, '2026-12-28', name);
    assert.equal(history.primary.partial, true, name);
    assert.deepEqual([history.primary.total, history.primary.rows.length], [2, 2], name);
    assert.match(history.note, /28 December/, name);
  }
});

test('an outage that began after a date had ended leaves that date complete', () => {
  const sources = SOURCES.map((s) => ({ ...s, stale: true, error: 'offline', fetchedAt: TODAY + HOUR }));
  const history = build(week().map((i) => ({ ...i, stale: true })), { sources });
  assert.equal(history.primary.partial, false);
  assert.equal(history.primary.total, 2);
  assert.equal(history.comparable, true);
  const failed = build(week(), { error: 'The local Meridian server did not answer.' });
  assert.equal(failed.comparable, false);
  assert.equal(failed.primary.total, 2);
  assert.match(failed.note, /latest update failed/);
});

test('reports first seen long after publication show that recording had stopped', () => {
  const seenAt = at('2026-12-28T20:00:00');
  const late = week().map((i) => (i.publishedAt > at('2026-12-28T04:00:00') && i.publishedAt < seenAt ? { ...i, archivedAt: seenAt } : i));
  assert.equal(build(late).primary.partial, true);
});

test('the oldest date is always partial, because its first hours are no longer kept', () => {
  const history = build([...week(), article('2026-12-23T20:00:00', 'Airstrikes hit military depot in Syria')], { day: '2026-12-23', compare: '2026-12-25' });
  assert.equal(history.primary.partial, true);
  assert.equal(history.primary.total, 1);
  assert.equal(history.secondary.partial, false);
});

test('reports still in a feed count with the archived ones', () => {
  const current = [article('2026-12-29T08:00:00', 'EU imposes new sanctions on Belarus', { archivedAt: undefined })];
  const history = build(week(), {}, current);
  assert.deepEqual(chosen(history), ['2026-12-29', '2026-12-28']);
  assert.equal(history.primary.rows[0].story.archived, undefined);
  assert.equal(history.comparable, true);
});

/* ---------- Subjects ---------- */

test('subjects count every matching story of both dates, with zero and unavailable kept apart', () => {
  const strikes = ['Yemen', 'Sudan', 'Syria', 'Lebanon', 'Somalia', 'Pakistan', 'Iraq'];
  const items = [
    ...routine((time) => time >= at('2026-12-26T00:00:00') && time < at('2026-12-27T00:00:00')),
    ...strikes.map((c, i) => article(at('2026-12-28T08:00:00') + i * HOUR, `Airstrikes hit military depot in ${c}`)),
    article('2026-12-28T09:30:00', 'EU imposes new sanctions on Belarus'),
    article('2026-12-27T08:00:00', 'Kenya and Uganda hold border talks'), article('2026-12-27T08:00:00', 'US imposes sanctions on Venezuela'),
  ];
  const history = build(items);
  assert.equal(history.primary.rows.length, 5);
  assert.deepEqual(history.topics, [
    { name: 'Strikes', primary: 7, secondary: 0 }, { name: 'Sanctions', primary: 1, secondary: 1 }, { name: 'Talks', primary: 0, secondary: 1 },
  ]);
  assert.deepEqual(build(items, { day: '2026-12-27', compare: '2026-12-28' }).topics[0], { name: 'Strikes', primary: 0, secondary: 7 });
  assert.deepEqual(build(items, { day: '2026-12-27', compare: '2026-12-26' }).topics, [
    { name: 'Sanctions', primary: 1, secondary: null }, { name: 'Talks', primary: 1, secondary: null },
  ]);
});

test('at most eight subjects are listed, the most reported first', () => {
  const day = (hour, title) => article(at('2026-12-28T00:00:00') + hour * HOUR, title);
  const history = build([...routine(), ...[
    'Airstrikes hit military depot in Yemen', 'Airstrikes hit military depot in Sudan', 'Heavy fighting reported near Khartoum in Sudan', 'China sends warships near Taiwan',
    'EU imposes new sanctions on Belarus', 'Tankers halt shipping in Red Sea', 'Iran limits IAEA access to Natanz enrichment site', 'Iran denies attack on tanker in Gulf of Oman',
    'Venezuela recalls its ambassador from Peru', 'Kenya and Uganda hold border talks', 'Israel and Lebanon agree ceasefire', 'UN Security Council meets on Haiti',
  ].map((title, i) => day(i + 1, title))]);
  assert.equal(history.topics.length, 8);
  assert.equal(history.topics[0].name, 'Strikes');
});

test('the result does not depend on the order of the input and leaves it unchanged', () => {
  const items = combine([], { items: week() });
  const archive = takeArchive(undefined, { archiveItems: items, archiveSince: NOW - 7 * DAY });
  const copy = structuredClone(items);
  const options = { now: NOW, sources: SOURCES, archive };
  assert.deepEqual(buildHistory([...items].reverse(), options), buildHistory(items, options));
  assert.deepEqual(items, copy);
});

/* ---------- Subject timelines ---------- */

const hole = (date) => (time) => time >= at(`${date}T00:00:00`) && time < at(`${date}T00:00:00`) + DAY;
/** Sanctions on three dates, Talks on one, nothing kept from 26 December. */
const subjectWeek = () => [...routine(hole('2026-12-26')),
  article('2026-12-29T08:00:00', 'Airstrikes hit military depot in Yemen'),
  article('2026-12-28T09:00:00', 'EU imposes new sanctions on Belarus'), article('2026-12-28T12:00:00', 'US imposes sanctions on Venezuela'),
  article('2026-12-25T08:00:00', 'UK imposes new sanctions on Belarus', { source: 'fcdo' }),
  article('2026-12-24T08:00:00', 'Kenya and Uganda hold border talks')];
const counted = ({ timeline }) => timeline.days.map((d) => [d.date.slice(8), d.total, d.partial]);

test('every subject of the seven dates can be chosen, even when neither chosen date has it', () => {
  const history = build(subjectWeek(), { day: '2026-12-29', compare: '2026-12-27' });
  assert.deepEqual(history.topics.map((t) => t.name), ['Strikes']);
  assert.deepEqual(history.subjects, [
    { id: 'sanctions', name: 'Sanctions', total: 3 }, { id: 'strikes', name: 'Strikes', total: 1 }, { id: 'talks', name: 'Talks', total: 1 },
  ]);
  assert.equal(history.timeline, null, 'the plain archive has no timeline');
  assert.deepEqual([buildHistory().subjects, buildHistory().timeline], [[], null]);
});

test('a timeline covers all seven dates and keeps unavailable, partial and zero apart', () => {
  const history = build(subjectWeek(), { day: '2026-12-29', compare: '2026-12-27', subject: 'sanctions' });
  assert.deepEqual([history.timeline.id, history.timeline.name], ['sanctions', 'Sanctions']);
  assert.deepEqual(counted(history), [
    ['29', 0, false], ['28', 2, false], ['27', 0, false], ['26', null, true], ['25', 1, false], ['24', 0, false], ['23', 0, true],
  ]);
  const oldest = history.timeline.days.at(-1);
  assert.match(oldest.gap, /does not reach back/);
  assert.equal(history.timeline.days[1].gap, null);
  assert.deepEqual(history.days.map((d) => d.partial), history.timeline.days.map((d) => d.partial), 'every date is checked, not only the pair');
  assert.deepEqual(chosen(history), ['2026-12-29', '2026-12-27'], 'the subject does not change the dates');
});

test('a timeline date holds its stories, newest first, with evidence and original links', () => {
  const day = build(subjectWeek(), { subject: 'sanctions' }).timeline.days[1];
  assert.deepEqual(day.rows.map((r) => r.story.title), ['US imposes sanctions on Venezuela', 'EU imposes new sanctions on Belarus']);
  for (const row of day.rows) {
    assert.deepEqual(Object.keys(row).sort(), ['at', 'evidence', 'lane', 'place', 'reason', 'story']);
    assert.equal(row.evidence.publishers, 1);
    assert.match(row.story.link, /^https:\/\/www\.bbc\.co\.uk\//);
  }
});

test('a timeline splits at midnight UTC, leaves today out and counts a repeated page once', () => {
  const first = article('2026-12-28T00:00:00.000', 'EU imposes new sanctions on Belarus');
  const history = build([...routine(), first, { ...first },
    article('2026-12-28T10:00:00', 'Belarus hit by new EU sanctions', { link: `${first.link}?utm_source=rss` }),
    article('2026-12-28T23:59:59.999', 'US imposes sanctions on Venezuela'),
    article('2026-12-29T00:00:00.000', 'Canada imposes sanctions on Iran'),
    article('2026-12-30T00:00:00.000', 'Japan imposes sanctions on Russia'),
  ], { subject: 'sanctions' });
  assert.deepEqual(counted(history).slice(0, 3), [['29', 1, false], ['28', 2, false], ['27', 0, false]]);
  assert.equal(history.subjects[0].total, 3);
});

test('two publishers of one story make one story in the timeline', () => {
  const day = build([...routine(),
    article('2026-12-28T08:00:00', 'Israeli airstrikes flatten Beirut suburb of Dahiyeh'),
    article('2026-12-28T09:00:00', 'Israeli airstrikes flatten Dahiyeh suburb in Beirut', { source: 'dw' }),
  ], { subject: 'strikes' }).timeline.days[1];
  assert.deepEqual([day.total, day.rows[0].evidence.publishers, day.rows[0].story.coverage.length], [1, 2, 2]);
});

test('a source that stopped on one date makes that date and every later one partial, not zero', () => {
  const sources = [...SOURCES.slice(1), { ...SOURCES[0], stale: true, error: 'offline', fetchedAt: at('2026-12-27T12:00:00') }];
  const history = build(subjectWeek(), { sources, subject: 'sanctions' });
  assert.deepEqual(counted(history), [
    ['29', 0, true], ['28', 2, true], ['27', 0, true], ['26', null, true], ['25', 1, false], ['24', 0, false], ['23', 0, true],
  ]);
  assert.match(history.timeline.days[0].gap, /1 source has not been read/);
});

test('a known subject without stories still has a timeline, and an unknown one has none', () => {
  const expired = build(subjectWeek(), { subject: 'military-activity' });
  assert.deepEqual([expired.timeline.name, expired.timeline.days.map((d) => d.total)], ['Military activity', [0, 0, 0, null, 0, 0, 0]]);
  assert.deepEqual(expired.subjects.at(-1), { id: 'military-activity', name: 'Military activity', total: 0 }, 'it stays among the choices');
  for (const subject of ['weather', 'Sanctions', '', null, 7, '__proto__', '<b>']) assert.equal(build(subjectWeek(), { subject }).timeline, null, String(subject));
});

test('the chosen subject always has a row in the comparison, also when neither date has it', () => {
  const options = { day: '2026-12-29', compare: '2026-12-27', subject: 'talks' };
  assert.deepEqual(build(subjectWeek(), options).topics, [{ name: 'Strikes', primary: 1, secondary: 0 }, { name: 'Talks', primary: 0, secondary: 0 }]);
  assert.deepEqual(build(subjectWeek(), { ...options, compare: '2026-12-26' }).topics.at(-1), { name: 'Talks', primary: 0, secondary: null });
});
