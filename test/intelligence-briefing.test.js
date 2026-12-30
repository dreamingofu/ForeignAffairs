import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderIntelligenceDashboard } from '../src/intelligence/view.js';
import { selectDevelopments, SHORT_LIST, storyKey } from '../src/intelligence/briefing-view.js';
import { createVisits, VISIT_KEY } from '../src/intelligence/visits.js';

const HOUR = 3600e3;
const NOW = 1_800_000_000_000;
const words = (markup) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const part = (markup, start, end) => {
  const from = markup.indexOf(start);
  assert.ok(from >= 0, `${start} is on the page`);
  return markup.slice(from, markup.indexOf(end, from));
};

/* ---------- Fixtures in the shape of changes.js and evidence.js ---------- */

const row = (id, hoursAgo, overrides = {}) => {
  const at = NOW - hoursAgo * HOUR;
  const own = { id, source: 'bbc', title: `Headline ${id}`, link: `https://www.bbc.co.uk/news/${id}`, publishedAt: at };
  return {
    story: { ...own, severity: 'high', coverage: [own], ...overrides },
    reason: 'A conflict cue.', place: 'Kyiv, Ukraine', at, publishers: 1, official: 0,
    cues: [{ kind: 'claim', label: 'Reported claim' }],
  };
};
const entry = (lane, topic, theRow, fresh = false, timeline = []) => ({ row: theRow, lane, topic, fresh, timeline });

const strike = row('live-strike', 1);
const convoy = row('live-convoy', 3);
const sanctions = row('live-sanctions', 5);
const talks = row('live-talks', 8);
const older = row('live-older', 12);
const entries = [
  entry('conflict', 'Fighting', strike, true, [
    { id: 'live-first', source: 'dw', title: 'First report of the strike', at: NOW - 9 * HOUR },
    { id: 'live-strike', source: 'bbc', title: 'Headline live-strike', at: NOW - HOUR },
  ]),
  entry('conflict', 'Military activity', convoy, true),
  entry('risk', 'Sanctions', sanctions),
  entry('diplomacy', 'Talks', talks),
  entry('conflict', 'Military activity', older),
];
const data = {
  total: 5, publishers: 1, official: 0, places: [], bins: Array(12).fill(0),
  lanes: { conflict: [strike, convoy, older], risk: [sanctions], diplomacy: [talks] },
};
const changes = { previous: { total: 4, conflict: 1, risk: 3, diplomacy: 1 }, reason: '', since: NOW - 4 * HOUR, entries };
const visit = { status: 'returning', previous: NOW - 4 * HOUR };
const assessment = {
  label: 'Official and news accounts', summary: 'One official account and two publishers.', warnings: ['Death counts differ, with 3 (BBC News) and 5 (DW).', 'Headlines make opposing claims.'],
  publishers: 2, official: 1, repeated: true,
  items: [
    { id: 'a', source: 'fcdo', title: 'Statement <img src=x>', link: 'https://www.gov.uk/a', at: NOW - HOUR, official: true, repeated: false, flags: ['Official statement'] },
    { id: 'b', source: 'bbc', title: 'BBC account', link: 'https://www.bbc.co.uk/news/b', at: NOW - 2 * HOUR, official: false, repeated: false, flags: ['Disputed wording'] },
    { id: 'c', source: 'dw', title: 'Copied account', link: 'javascript:alert(1)', at: null, official: false, repeated: true, flags: [] },
  ],
};
const freshness = { checkedAt: NOW, error: null, sources: [{ id: 'bbc', fetchedAt: NOW, error: null }] };
const page = (overrides = {}) => String(renderIntelligenceDashboard({
  data, mode: 'live', hours: 24, now: NOW, freshness, changes, visit, evidence: new Map([['live-strike', assessment]]), ...overrides,
}));
const section = (overrides) => part(page(overrides), '<section class="intel-changes', '<section class="intel-overview');
const shown = (markup) => [...markup.matchAll(/data-change="([^"]+)"/g)].map(([, id]) => id);
const button = (markup, action, id) => markup.match(new RegExp(`<button[^>]*data-action="${action}" data-id="${id}"[^>]*>[\\s\\S]*?</button>`))?.[0];

/* ---------- Coverage against the previous window ---------- */

test('total and lane coverage are compared in words with the previous window of equal length', () => {
  const markup = section();
  assert.match(words(button(markup, 'changes-lane', 'all')), /All coverage 5 1 more/);
  assert.match(words(button(markup, 'changes-lane', 'conflict')), /Conflict 3 2 more/);
  assert.match(words(button(markup, 'changes-lane', 'risk')), /Emerging risks 1 2 fewer/);
  assert.match(words(button(markup, 'changes-lane', 'diplomacy')), /Diplomacy 1 no change/);
  assert.match(words(markup), /previous 24 hours/);
  assert.match(words(markup), /not .*escalation/i);
});

test('an incomplete comparison gives its reason and no differences', () => {
  for (const previous of [null, changes.previous]) {
    const markup = section({ changes: { ...changes, previous, reason: 'The archive starts too late' } });
    assert.match(words(markup), /Comparison incomplete The archive starts too late\./);
    assert.doesNotMatch(words(markup), /\d (more|fewer)|no change/);
    assert.match(words(button(markup, 'changes-lane', 'conflict')), /Conflict 3/, 'current coverage is still shown');
  }
});

/* ---------- Developments ---------- */

test('developments are listed newest first, with lane, topic, guide and original links', () => {
  const markup = section({ briefing: { expanded: true } });
  assert.deepEqual(shown(markup), ['live-strike', 'live-convoy', 'live-sanctions', 'live-talks', 'live-older']);
  assert.match(words(markup), /Military activity/);
  assert.match(words(markup), /Sanctions/);
  assert.match(markup, /href="#\/story\/live-convoy"/);
  assert.match(markup, /href="https:\/\/www\.bbc\.co\.uk\/news\/live-convoy" target="_blank" rel="noopener noreferrer"/);
});

test('the list starts short and says how many there are', () => {
  const short = section();
  assert.equal(shown(short).length, 4);
  assert.match(button(short, 'changes-expanded', 'list'), /aria-expanded="false"[^>]*>Show all 5</);
  assert.match(button(section({ briefing: { expanded: true } }), 'changes-expanded', 'list'), /aria-expanded="true"[^>]*>Show fewer</);
});

test('lane, topic and since-visit filters combine, and one control goes back to everything', () => {
  assert.deepEqual(selectDevelopments(changes, visit, { lane: 'conflict' }).shown.map((e) => e.row.story.id), ['live-strike', 'live-convoy', 'live-older']);
  assert.deepEqual(selectDevelopments(changes, visit, { lane: 'conflict', scope: 'new', topic: 'Military activity' }).shown.map((e) => e.row.story.id), ['live-convoy']);
  assert.equal(button(section(), 'changes-clear', 'all'), undefined);
  const markup = section({ briefing: { lane: 'conflict', scope: 'new' } });
  assert.deepEqual(shown(markup), ['live-strike', 'live-convoy']);
  assert.match(button(markup, 'changes-lane', 'conflict'), /aria-pressed="true"/);
  assert.match(button(markup, 'changes-scope', 'new'), /aria-pressed="true"/);
  assert.equal(button(markup, 'changes-topic', 'Sanctions'), undefined, 'topics belong to the chosen lane');
  assert.ok(button(markup, 'changes-clear', 'all'));
});

test('a chosen topic that has left the window stays visible, with a way back', () => {
  const markup = section({ briefing: { topic: 'Ceasefire' } });
  assert.match(button(markup, 'changes-topic', 'Ceasefire'), /aria-pressed="true"/);
  assert.match(words(markup), /No developments match/);
  assert.ok(button(markup, 'changes-clear', 'all'));
});

test('related reports run from first to latest, and link the original where its address is known', () => {
  const links = new Map([['live-first', 'https://www.dw.com/en/first/a-1'], ['live-strike', 'https://evil.example/x']]);
  const related = part(section({ links }), 'data-disclosure="related-live-strike"', '</details>');
  assert.match(words(related), /2 reports.*First report of the strike.*Headline live-strike/);
  assert.match(related, /href="https:\/\/www\.dw\.com\/en\/first\/a-1"/);
  assert.doesNotMatch(related, /evil\.example/);
  assert.doesNotMatch(section(), /data-disclosure="related-live-convoy"/, 'one report is no timeline');
});

/* ---------- Since the last visit ---------- */

test('the last visit is named and its new developments are marked', () => {
  const markup = section();
  assert.match(words(markup), /Your last visit .*\d\d:\d\d/);
  assert.match(words(button(markup, 'changes-scope', 'new')), /Since last visit 2/);
  assert.equal(markup.match(/class="intel-new"/g).length, 2);
});

test('a first visit, blocked storage and a load still to come are explained, without a since-visit filter', () => {
  const texts = ['first', 'unavailable', 'waiting'].map((status) => {
    const markup = section({ visit: { status, previous: null }, briefing: { scope: 'new', expanded: true } });
    assert.equal(button(markup, 'changes-scope', 'new'), undefined);
    assert.equal(shown(markup).length, 5, 'a remembered filter does not hide everything');
    assert.doesNotMatch(markup, /class="intel-new"/);
    return words(markup);
  });
  assert.match(texts[0], /First visit\. Reopen this page in this browser to see what is new/);
  assert.match(texts[1], /browser does not let Meridian remember/);
  assert.match(texts[2], /when a live source answers/);
});

const memory = (initial = {}) => {
  const held = new Map(Object.entries(initial));
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => { held.set(key, String(value)); }, held };
};

test('one visit keeps its snapshot, and the next one starts from it', () => {
  const box = memory();
  const first = createVisits(() => box);
  assert.deepEqual(first.current(), { status: 'waiting', previous: null });
  assert.equal(box.held.size, 0, 'nothing is stored before live reports are shown');
  assert.deepEqual(first.enter(1000), { status: 'first', previous: null });
  const second = createVisits(() => box);
  assert.deepEqual(second.enter(5000), { status: 'returning', previous: 1000 });
  assert.deepEqual(second.enter(9000), { status: 'returning', previous: 1000 }, 'redraws do not move it');
  assert.equal(box.held.get(VISIT_KEY), '5000');
});

test('unusable stored times count as a first visit, and blocked storage never throws', () => {
  for (const bad of ['soon', '-5', '99999', 'null', '']) {
    assert.deepEqual(createVisits(() => memory({ [VISIT_KEY]: bad })).enter(5000), { status: 'first', previous: null }, bad);
  }
  const blocked = () => { throw new Error('SecurityError'); };
  assert.deepEqual(createVisits(blocked).enter(5000), { status: 'unavailable', previous: null });
  assert.deepEqual(createVisits(() => ({ getItem: () => null, setItem: blocked })).enter(5000), { status: 'unavailable', previous: null });
  assert.deepEqual(createVisits(() => ({ getItem: () => '1000', setItem: blocked })).enter(5000), { status: 'returning', previous: 1000 }, 'a time that was read is still true');
});

/* ---------- Evidence ---------- */

test('the source assessment is visible before opening, in developments and in lanes', () => {
  const markup = page();
  for (const place of ['change', 'lane']) {
    const block = part(markup, `data-disclosure="evidence-${place}-live-strike"`, '</details>');
    const summary = words(part(block, '<summary', '</summary>'));
    assert.match(summary, /Official and news accounts.*Repeated headline.*2 points to check/);
    assert.match(words(block), /One official account and two publishers\..*Death counts differ, with 3.*opposing claims.*Disputed wording/);
    assert.match(block, /Official accounts[\s\S]*UK Foreign Office \(UK government department\)[\s\S]*Publisher accounts[\s\S]*BBC account[\s\S]*Copied account/);
    assert.match(words(block), /Copied account.*DW.*time not given.*Repeated headline/);
  }
});

test('evidence is escaped and links only to the source’s own site', () => {
  const markup = page();
  assert.doesNotMatch(markup, /<img src=x>|javascript:/);
  assert.match(markup, /Statement &lt;img src=x&gt;/);
  const hostile = '"><script>x</script>';
  const bad = page({
    changes: { ...changes, reason: hostile, entries: [entry(hostile, hostile, strike, true)] },
    evidence: new Map([['live-strike', { ...assessment, label: hostile, summary: hostile, warnings: [hostile] }]]),
  });
  assert.doesNotMatch(bad, /<script>/);
});

test('a repeated headline is not named twice, and one warning is counted in the singular', () => {
  const markup = page({ evidence: new Map([['live-strike', { ...assessment, label: 'Repeated headline', warnings: ['One.'] }]]) });
  const summary = words(part(markup, 'data-disclosure="evidence-change-live-strike"', '</summary>'));
  assert.equal(summary.match(/Repeated headline/g).length, 1);
  assert.match(summary, /1 point to check/);
});

test('open panels stay open on redraw, also when newer coverage takes the headline', () => {
  const newer = { ...strike.story.coverage[0], id: 'live-newer', publishedAt: NOW };
  const story = { ...newer, severity: 'high', coverage: [newer, ...strike.story.coverage] };
  assert.equal(storyKey(story), storyKey(strike.story));
  const updated = { ...strike, story };
  const markup = page({
    changes: { ...changes, entries: [entry('conflict', 'Fighting', updated, true)] },
    evidence: new Map([['live-newer', assessment]]),
    disclosed: new Set(['evidence-change-live-strike']),
  });
  assert.match(markup, /data-disclosure="evidence-change-live-strike" open>/);
  assert.doesNotMatch(markup, /data-disclosure="evidence-lane-live-strike" open>/);
});

/* ---------- Demo, offline and focus ---------- */

test('demo and an outage without reports show no counts and no filters', () => {
  const nothing = { total: 0, publishers: 0, official: 0, lanes: { conflict: [], risk: [], diplomacy: [] }, places: [], bins: [] };
  const demo = section({ data: nothing, mode: 'demo', changes: null, visit: undefined, freshness: null });
  const offline = section({
    data: nothing, changes: { previous: null, reason: 'x', since: null, entries: [] }, visit: { status: 'waiting', previous: null },
    freshness: { checkedAt: null, error: 'The local Meridian server did not answer.', sources: [] },
  });
  for (const markup of [demo, offline]) {
    assert.doesNotMatch(markup, /<button|<strong>0/);
    assert.match(words(markup), /What changed/);
  }
  assert.match(words(demo), /Live/);
  assert.match(words(offline), /source answers/);
  assert.doesNotMatch(page({ data: nothing, changes: null, freshness: { checkedAt: null, error: null, sources: [], loading: true } }), /intel-changes/);
});

test('every control has its own key, so focus survives a redraw', () => {
  const markup = page({ briefing: { expanded: true, lane: 'conflict' } });
  const keys = [...markup.matchAll(/<(button|summary)\b[^>]*>/g)].map(([tag, name]) => `${name} ${tag.match(/data-action="[^"]*"/)} ${tag.match(/data-id="[^"]*"/)}`);
  assert.equal(new Set(keys).size, keys.length, keys.join('\n'));
  assert.doesNotMatch(markup, /<select/, 'redraw.js does not restore focus to a select');
  // redraw.js keeps the reader's place by h2 and h3 story links, which must therefore be unique.
  const anchors = [...markup.matchAll(/<h[23]><a href="(#\/story\/[^"]+)"/g)].map(([, href]) => href);
  assert.equal(new Set(anchors).size, anchors.length);
});

test('main takes the visit only from a successful Live view and keeps panels and filters across redraws', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /import \{ buildChanges \} from '\.\/intelligence\/changes\.js'/);
  assert.match(main, /import \{ assessEvidence \} from '\.\/intelligence\/evidence\.js'/);
  assert.equal(main.match(/visits\.enter\(/g).length, 1);
  const render = main.slice(main.indexOf('function renderIntelligence('), main.indexOf('function renderLearn('));
  assert.match(render, /!live\.error && live\.sources\.some\(isCurrent\)[^\n]*visits\.enter\(now\)/);
  for (const name of ['lane', 'topic', 'scope', 'clear', 'expanded']) assert.match(main, new RegExp(`'changes-${name}'`));
  for (const module of ['view.js', 'briefing-view.js']) {
    assert.doesNotMatch(readFileSync(new URL(`../src/intelligence/${module}`, import.meta.url), 'utf8'), /from '\.\/(changes|evidence)\.js'/, module);
  }
});

test('Show all leads to the first newly shown story, and Show fewer back to its button', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const body = part(main, "'changes-expanded'() {", '\n  },').replace("'changes-expanded'() {", '');
  const press = new Function('intelligenceBriefing', 'filterDevelopments', 'SHORT_LIST', 'document', '$', body);
  const run = (expanded) => {
    const calls = [];
    const element = (name) => ({
      focus: (options) => calls.push([name, 'focus', options]),
      scrollIntoView: (options) => calls.push([name, 'scroll', options]),
      querySelector: () => element(`${name} headline`),
    });
    const briefing = { expanded };
    press(briefing, (change) => Object.assign(briefing, change), SHORT_LIST,
      { querySelectorAll: () => Array.from({ length: 14 }, (_, i) => element(`story ${i + 1}`)) }, () => element('button'));
    return calls;
  };
  assert.deepEqual(run(false), [['story 5 headline', 'focus', { preventScroll: true }], ['story 5', 'scroll', { block: 'nearest' }]]);
  assert.deepEqual(run(true), [['button', 'scroll', { block: 'nearest' }]]);
});
