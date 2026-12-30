import test from 'node:test';
import assert from 'node:assert/strict';
import { assessEvidence } from '../src/intelligence/evidence.js';

const NOW = Date.parse('2026-12-30T09:00:00Z');
const HOSTS = { bbc: 'https://www.bbc.co.uk/news/', mundo: 'https://www.bbc.com/mundo/', dw: 'https://www.dw.com/en/', france24: 'https://www.france24.com/en/', aljazeera: 'https://www.aljazeera.com/news/', un: 'https://news.un.org/en/', fcdo: 'https://www.gov.uk/government/news/' };
let serial = 0;
const article = (source, title, extra = {}) => {
  serial += 1;
  return { id: `live-${serial}`, source, title, summary: '', link: `${HOSTS[source]}${serial}`, publishedAt: NOW - serial * 60e3, ...extra };
};
const story = (...coverage) => ({ ...coverage[0], group: coverage[0].id, coverage });
const assess = (...coverage) => assessEvidence(story(...coverage));
const about = (result, pattern) => result.warnings.filter((w) => pattern.test(w));
const TOLL = /death counts/i;
const INJURY = /injury counts/i;
const OPPOSED = /opposing/i;
const DISPUTE = /disputed wording/i;

/* ---------- Who reports it ---------- */

test('one publisher is named as the only one, however many of its feeds or articles there are', () => {
  const one = assess(article('bbc', 'Port reopens in Odesa after storm damage'));
  assert.equal(one.label, 'Single publisher');
  assert.match(one.summary, /Only BBC News/);
  assert.deepEqual([one.publishers, one.official, one.repeated], [1, 0, false]);
  assert.deepEqual(one.warnings, []);

  const feeds = assess(article('bbc', 'Port reopens in Odesa after storm damage'), article('mundo', 'Reabre el puerto de Odesa tras la tormenta'), article('bbc', 'Port reopens in Odesa after storm damage'));
  assert.equal(feeds.label, 'Single publisher');
  assert.deepEqual([feeds.publishers, feeds.repeated], [1, false], 'a publisher does not repeat itself');
  assert.match(feeds.summary, /3 articles/);
});

test('official accounts are not counted as publishers', () => {
  const only = assess(article('fcdo', 'Foreign Secretary statement on Cuba'));
  assert.equal(only.label, 'Official source only');
  assert.deepEqual([only.publishers, only.official], [0, 1]);
  assert.match(only.summary, /UK Foreign Office \(UK government department\)/);
  assert.match(only.summary, /own account/);
  assert.equal(only.items[0].official, true);

  const mixed = assess(article('bbc', 'Aid convoy reaches northern Gaza after long delay'), article('un', 'First food trucks in weeks enter Gaza'));
  assert.equal(mixed.label, 'Single publisher plus official source');
  assert.deepEqual([mixed.publishers, mixed.official], [1, 1]);
  assert.match(mixed.summary, /unknown/);
});

test('differently worded reports are told apart from copies, and neither is called independent', () => {
  const result = assess(article('bbc', 'Kyiv hit by missiles hours before ceasefire'), article('dw', 'Russian strikes on Ukrainian capital precede New Year truce'));
  assert.equal(result.label, 'Differently worded reports');
  assert.deepEqual([result.publishers, result.repeated], [2, false]);
  assert.match(result.summary, /independently is unknown/);
  assert.deepEqual(result.warnings, [], 'different wording alone is not a conflict');
});

test('makes no claim of trust, confirmation or a score', () => {
  const results = [
    assess(article('bbc', 'Port reopens in Odesa')),
    assess(article('fcdo', 'Statement on Cuba')),
    assess(article('bbc', 'Kyiv hit by missiles hours before ceasefire'), article('dw', 'Russian strikes on Ukrainian capital precede truce'), article('un', 'Guterres condemns attack on Kyiv')),
  ];
  for (const { label, summary, warnings } of results) {
    assert.doesNotMatch([label, summary, ...warnings].join(' '), /trust|reliab|credib|verified|corroborat|confidence|score|%/i);
    assert.doesNotMatch(summary, /[:;]/);
  }
});

/* ---------- Repeated text ---------- */

test('identical and near-identical headlines of different publishers count as repeated', () => {
  const title = 'Russian missile attack hits Kyiv hours before New Year ceasefire';
  for (const other of [title, `LIVE: ${title}`, `${title} | DW`, title.replace('missile attack', 'missile attacks'), title.replace('Kyiv', 'Kyiv city')]) {
    const result = assess(article('france24', title), article('dw', other));
    assert.equal(result.label, 'Repeated headline', other);
    assert.equal(result.repeated, true);
    assert.ok(result.items.every((i) => i.repeated));
    assert.match(result.summary, /shared text/);
  }
});

test('a change of number, name, actor, outcome or negation is not a repeated headline', () => {
  const pairs = [
    ['Russian strikes kill three people in Zaporizhzhia city market', 'Russian strikes kill five people in Zaporizhzhia city market'],
    ['Iran strikes Israel oil depot near Haifa port overnight', 'Israel strikes Iran oil depot near Haifa port overnight'],
    ['Opposition wins parliamentary election in Moldova after recount', 'Opposition loses parliamentary election in Moldova after recount'],
    ['Cuba power plant hit in overnight US strikes', 'Cuba power plant not hit in overnight US strikes'],
    ['Russian strikes kill people in Zaporizhzhia city market', 'Russian strikes kill three people in Zaporizhzhia city market'],
  ];
  for (const [a, b] of pairs) assert.equal(assess(article('bbc', a), article('dw', b)).repeated, false, b);
});

test('one own report among copies is described as partly repeated', () => {
  const title = 'Russian missile attack hits Kyiv hours before New Year ceasefire';
  const own = article('bbc', 'Ukrainian capital under fire on eve of truce');
  const result = assess(article('france24', title), article('dw', title), own);
  assert.equal(result.label, 'Partly repeated headlines');
  assert.equal(result.items.find((i) => i.id === own.id).repeated, false);
});

test('a publisher that repeats an official headline is marked', () => {
  const title = 'UN chief urges end to military action in Cuba';
  const result = assess(article('bbc', title), article('un', title));
  assert.equal(result.label, 'Single publisher plus official source');
  assert.equal(result.repeated, true);
  assert.equal(about(result, /repeats an official/i).length, 1);
});

test('a shared agency credit is reported only when text credits the agency as the source', () => {
  const credited = assess(
    article('bbc', 'Kyiv hit by missiles hours before ceasefire', { summary: 'Officials told Reuters that two sites were hit.' }),
    article('dw', 'Russian strikes on Ukrainian capital precede truce', { summary: 'Two sites were hit (Reuters).' }),
  );
  assert.equal(credited.label, 'Shared agency credit');
  assert.equal(credited.repeated, false, 'the headlines themselves differ');
  assert.equal(about(credited, /Reuters/).length, 1);
  assert.ok(credited.items.every((i) => i.flags.includes('Credits Reuters')));

  const subject = assess(article('bbc', 'Reuters journalist killed in Lebanon'), article('dw', 'Lebanon strike hits car of Reuters crew'));
  assert.equal(subject.label, 'Differently worded reports');
  assert.deepEqual(about(subject, /credit/i), []);
});

/* ---------- Conflicts ---------- */

test('flags disputes with the wording that shows them', () => {
  const result = assess(article('bbc', 'Iran denies attack on tanker'));
  assert.equal(about(result, DISPUTE).length, 1);
  assert.match(about(result, DISPUTE)[0], /denies/);
  assert.match(about(result, DISPUTE)[0], /BBC News/);
  assert.ok(result.items[0].flags.includes('Disputed wording'));
  assert.deepEqual(about(assess(article('bbc', 'Reporter denied entry to Kashmir')), DISPUTE), []);
});

test('flags death and injury counts that cannot both be right', () => {
  const deaths = assess(article('bbc', 'Strikes kill three in Zaporizhzhia market'), article('dw', 'Zaporizhzhia market strikes kill 5'));
  assert.equal(about(deaths, TOLL).length, 1);
  assert.match(about(deaths, TOLL)[0], /3.*BBC News.*5.*DW/);
  assert.ok(deaths.items.some((i) => i.flags.includes('Deaths reported 3')));

  const injuries = assess(article('bbc', 'Kharkiv drone attack injures 12'), article('dw', 'Drone attack on Kharkiv leaves 30 wounded'));
  assert.equal(about(injuries, INJURY).length, 1);
});

test('does not call compatible, unrelated or updated figures a conflict', () => {
  const pairs = [
    ['Strikes kill at least 3 in Zaporizhzhia', 'Zaporizhzhia strikes kill 5'],
    ['Strikes kill more than 40 in Rafah', 'Rafah strikes kill about 45'],
    ['Up to 15 people killed in bombing', '4 people killed in bombing'],
    ['No more than 15 people killed in bombing', '4 people killed in bombing'],
    ['At least 20 injured in bombing', 'At least 30 injured in bombing'],
    ['Strikes kill three in Zaporizhzhia', 'Zaporizhzhia strikes injure 12'],
    ['Strikes kill three in Zaporizhzhia', 'Day 1,400 of war as Zaporizhzhia is hit'],
    ['Strikes kill three in Zaporizhzhia', 'Zaporizhzhia market struck'],
  ];
  for (const [a, b] of pairs) {
    const result = assess(article('bbc', a), article('dw', b));
    assert.deepEqual([...about(result, TOLL), ...about(result, INJURY)], [], b);
  }
  const summary = assess(article('bbc', 'Strikes kill three in Zaporizhzhia'), article('dw', 'Zaporizhzhia market struck', { summary: 'The war has killed 15,000 civilians.' }));
  assert.deepEqual(about(summary, TOLL), [], 'a summary often gives the toll of the whole war');
  const update = assess(article('bbc', 'Zaporizhzhia strikes kill 5'), article('bbc', 'Strikes kill three in Zaporizhzhia'), article('dw', 'Five dead in Zaporizhzhia'));
  assert.deepEqual(about(update, TOLL), [], 'only the newest count of each publisher is compared');
});

test('a qualifier belongs only to its own number, and is shown with it', () => {
  const pair = (a, b) => assess(article('bbc', a), article('dw', b));
  const exact = pair('At least 20 injured as attack kills 3', 'At least 30 injured as attack kills 6');
  assert.equal(about(exact, TOLL).length, 1);
  assert.deepEqual(about(exact, INJURY), []);
  assert.doesNotMatch(about(exact, TOLL)[0], /at least/i);

  const sameNumber = pair('At least 3 injured as attack kills 3', 'Attack kills 6');
  assert.equal(about(sameNumber, TOLL).length, 1, 'the two numbers are equal, but only one is qualified');

  const qualified = pair('At least 20 people killed in bombing', '4 people killed in bombing');
  assert.match(about(qualified, TOLL)[0], /4 \(DW\) and at least 20 \(BBC News\)/);
  assert.ok(qualified.items.some((i) => i.flags.includes('Deaths reported at least 20')));
  assert.equal(about(pair('Up to 15 people killed in bombing', '40 people killed in bombing'), TOLL).length, 1);
});

test('flags a denial beside the accusation, and opposite answers from the same party', () => {
  const pairs = [
    ['Iran denies attacking tanker in Gulf', 'US says Iran attacked tanker with drones'],
    ['Iran denies tanker attack', 'Iran confirms tanker attack'],
    ['Hamas rejects Gaza ceasefire proposal', 'Hamas accepts Gaza ceasefire proposal'],
    ['Cuba power plant hit in overnight US strikes', 'Cuba power plant not hit in overnight US strikes'],
  ];
  for (const [a, b] of pairs) {
    const result = assess(article('bbc', a), article('dw', b));
    assert.equal(about(result, OPPOSED).length, 1, b);
    assert.ok(result.items.every((i) => i.flags.includes('Opposing claim')));
  }
});

test('does not call different angles opposing claims', () => {
  const pairs = [
    ['Iran denies role in tanker attack', 'US says tanker attack killed three'],
    ['Iran denies attacking tanker', 'US says Iran did not attack tanker'],
    ['Iran denies tanker attack', 'Tehran denies tanker attack in Gulf'],
    ['Hamas rejects hostage proposal', 'Hamas accepts ceasefire proposal'],
    ['Hamas rejects Gaza ceasefire proposal', 'Israel accepts Gaza ceasefire proposal'],
    ['Kyiv hit by missiles hours before ceasefire', 'Russian strikes on Ukrainian capital precede truce'],
    ['Reporter denied entry to Kashmir', 'India says reporter lacked Kashmir permit'],
    ['Israeli officials approve US ceasefire proposal', 'Hamas officials reject US ceasefire proposal'],
    ['Iran government accepts new border peace deal', 'Iraq government rejects new border peace deal'],
    ['US accepts Gaza ceasefire proposal', 'US-backed militia rejects Gaza ceasefire proposal'],
    ['Government accepts border peace deal', 'Government rejects border peace deal'],
    ['Iran officials deny attacking tanker', 'US says Iraq officials attacked tanker'],
  ];
  for (const [a, b] of pairs) assert.deepEqual(about(assess(article('bbc', a), article('dw', b)), OPPOSED), [], b);
});

/* ---------- Evidence for review ---------- */

test('lists every original once, newest first, with its own headline, link and time', () => {
  const first = article('bbc', 'Port reopens in Odesa', { link: `${HOSTS.bbc}abc?at_medium=RSS`, publishedAt: NOW - 60e3 });
  const samePage = article('bbc', 'Odesa port reopens', { link: `${HOSTS.bbc}abc`, publishedAt: NOW - 120e3 });
  const other = article('dw', 'Ships return to Odesa', { publishedAt: NOW });
  const result = assess(first, samePage, other, { ...other });
  assert.deepEqual(result.items.map((i) => i.id), [other.id, first.id]);
  assert.deepEqual(Object.keys(result.items[0]).sort(), ['at', 'flags', 'id', 'link', 'official', 'repeated', 'source', 'title']);
  assert.deepEqual([result.items[0].title, result.items[0].source, result.items[0].at], ['Ships return to Odesa', 'dw', NOW]);
  assert.equal(result.items[0].link, other.link);
});

test('unsafe links and unknown times are null, and an event time stands in for a missing publication time', () => {
  const [unsafe] = assess(article('bbc', 'Port reopens', { link: 'https://example.com/x' })).items;
  assert.equal(unsafe.link, null);
  assert.equal(assess(article('un', 'Report on Gaza', { dateOnly: true })).items[0].at, null, 'only the day is known');
  assert.equal(assess(article('bbc', 'Port reopens', { publishedAt: null })).items[0].at, null);
  assert.equal(assess(article('bbc', 'Port reopens', { publishedAt: null, occurredAt: NOW })).items[0].at, NOW);
});

test('accepts a story without coverage, adds a story missing from its coverage, and changes nothing', () => {
  const alone = article('bbc', 'Port reopens in Odesa');
  assert.equal(assessEvidence(alone).items.length, 1);
  const missing = Object.freeze({ ...alone, coverage: Object.freeze([Object.freeze(article('dw', 'Ships return to Odesa'))]) });
  assert.equal(assessEvidence(missing).items.length, 2);
  for (const nothing of [null, undefined, {}]) {
    const result = assessEvidence(nothing);
    assert.equal(result.label, 'No source information');
    assert.deepEqual([result.publishers, result.official, result.repeated, result.warnings, result.items], [0, 0, false, [], []]);
  }
});
