import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIntelligence } from '../src/intelligence/analysis.js';
import { classifySignal } from '../src/intelligence/signals.js';

const NOW = Date.parse('2026-12-30T09:00:00Z');
const MIN = 60e3;
const HOUR = 3600e3;

let seq = 0;
function story(source, title, {
  summary = '',
  minsAgo = 30,
  publishedAt = minsAgo === null ? null : NOW - minsAgo * MIN,
  severity = 'medium',
  place = null,
  link = `https://www.bbc.co.uk/news/i-${seq + 1}`,
  ...rest
} = {}) {
  seq += 1;
  const id = rest.id ?? `live-${seq}`;
  return {
    id,
    group: rest.group ?? id,
    source,
    title,
    summary,
    topic: 'Society',
    severity,
    term: null,
    place,
    publishedAt,
    link,
    ...rest,
  };
}

test('returns clean empty structure for missing or empty input', () => {
  for (const input of [null, undefined, []]) {
    const out = buildIntelligence(input, { now: NOW, hours: 24 });
    assert.equal(out.total, 0);
    assert.equal(out.publishers, 0);
    assert.equal(out.official, 0);
    assert.deepEqual(out.lanes, { conflict: [], risk: [], diplomacy: [] });
    assert.deepEqual(out.places, []);
    assert.deepEqual(out.bins, Array(12).fill(0));
  }
});

test('classifies English and Spanish headlines into exclusive conflict, risk and diplomacy lanes', () => {
  const items = [
    story('bbc', 'Israeli airstrikes hit military depot in Syria', { severity: 'high', place: { name: 'Syria', lat: 34.9, lng: 38.5 }, minsAgo: 20 }),
    story('mundo', 'Rusia bombardea planta eléctrica en Járkov', { severity: 'high', place: { name: 'Kharkiv, Ukraine', lat: 49.99, lng: 36.23 }, minsAgo: 25 }),
    story('eucouncil', 'EU imposes new sanctions package on shadow fleet', { severity: 'medium', place: { name: 'European Union', lat: 50.85, lng: 4.35 }, minsAgo: 35 }),
    story('mundo', 'Irán niega un ataque contra un petrolero en el estrecho de Ormuz', { severity: 'medium', place: { name: 'Strait of Hormuz', lat: 26.5, lng: 56.4 }, minsAgo: 40 }),
    story('aljazeera', 'UN nuclear watchdog warns over uranium enrichment site access', { severity: 'medium', place: { name: 'Iran', lat: 33, lng: 53 }, minsAgo: 50 }),
    story('dw', 'Mediators broker ceasefire talks between rival factions in Sudan', { severity: 'medium', place: { name: 'Sudan', lat: 15.5, lng: 30 }, minsAgo: 15 }),
    story('mundo', 'Comienzan nuevas negociaciones de paz tras tregua en la frontera', { severity: 'medium', place: { name: 'Lebanon', lat: 33.85, lng: 35.75 }, minsAgo: 45 }),
    // Matches both conflict and sanctions -> exclusive lane must pick conflict only.
    story('france24', 'Retaliatory missile strikes hit port after new sanctions warning', { severity: 'high', place: { name: 'Yemen', lat: 15.5, lng: 47.5 }, minsAgo: 10 }),
  ];

  const out = buildIntelligence(items, { now: NOW, hours: 24 });
  assert.equal(out.lanes.conflict.length, 3);
  assert.equal(out.lanes.risk.length, 3);
  assert.equal(out.lanes.diplomacy.length, 2);
  assert.equal(out.total, 8);

  const ids = [...out.lanes.conflict, ...out.lanes.risk, ...out.lanes.diplomacy].map((r) => r.story.id);
  assert.equal(new Set(ids).size, 8, 'no story may appear in more than one lane');

  for (const row of [...out.lanes.conflict, ...out.lanes.risk, ...out.lanes.diplomacy]) {
    assert.equal(typeof row.reason, 'string');
    assert.ok(row.reason.length > 10);
    assert.doesNotMatch(row.reason, /[:;]/);
    assert.ok(Array.isArray(row.cues));
    assert.equal(typeof row.publishers, 'number');
    assert.equal(typeof row.official, 'number');
    assert.equal(typeof row.at, 'number');
  }

  assert.equal(out.bins.reduce((a, b) => a + b, 0), out.total);
});

test('avoids false positives on denials, hypotheticals, opinion, drills, crime, sports, markets and generic politics', () => {
  const noise = [
    story('bbc', 'No attacks reported overnight near border', { severity: 'low' }),
    story('bbc', 'Opinion: Why the strike on Cuba was a mistake', { severity: 'high' }),
    story('bbc', 'Could war break out over Taiwan?', { severity: 'high' }),
    story('bbc', 'Ten years after the invasion, survivors reflect', { severity: 'high' }),
    story('bbc', 'Navy holds missile strike drill off Taiwan', { severity: 'high' }),
    story('bbc', 'Man jailed for killing 12 in market attack', { severity: 'high' }),
    story('bbc', 'Bank robbery leads to arrest in downtown Lisbon', { severity: 'high' }),
    story('bbc', 'Champions League final sees dramatic attack in stoppage time', { severity: 'high' }),
    story('bbc', 'Stock markets fall sharply after inflation report', { severity: 'high' }),
    story('bbc', 'Parliament debates annual budget and tax bill', { severity: 'high' }),
    story('bbc', 'Actor recovers from heart attack at hospital', { severity: 'low' }),
    story('bbc', 'Trade war worries exporters ahead of earnings', { severity: 'high' }),
    story('bbc', 'President threatens veto on farm subsidy bill', { severity: 'medium' }),
    story('bbc', 'Simulacro de terremoto en Ciudad de México', { severity: 'high' }),
  ];

  const out = buildIntelligence(noise, { now: NOW, hours: 24 });
  assert.equal(out.total, 0);
});

test('applies guardrails for stale, demo, undated, dateOnly, future, out-of-window, duplicates and archived', () => {
  const currentDup = story('bbc', 'Airstrikes hit military base in Syria', {
    id: 'live-cur-1', group: 'grp-syria', severity: 'high', minsAgo: 20, link: 'https://www.bbc.co.uk/news/syria-1?at_medium=RSS',
  });
  const archivedDup = story('dw', 'Airstrikes hit military base in Syria earlier', {
    id: 'live-arc-1', group: 'grp-syria', archived: true, severity: 'high', minsAgo: 40, link: 'https://www.dw.com/en/syria-1',
  });
  const canonA = story('bbc', 'Sanctions announced against tanker operators', {
    id: 'live-canon-old', minsAgo: 50, link: 'https://www.bbc.co.uk/news/tankers?utm_source=rss',
  });
  const canonB = story('bbc', 'Sanctions announced against tanker operators updated', {
    id: 'live-canon-new', minsAgo: 10, link: 'https://www.bbc.co.uk/news/tankers#top',
  });
  const items = [
    currentDup,
    archivedDup,
    canonA,
    canonB,
    story('bbc', 'Airstrikes hit port in Yemen', { id: 'demo-1', severity: 'high', minsAgo: 15 }),
    story('dw', 'Airstrikes hit depot in Iraq', { severity: 'high', minsAgo: 15 }),
    story('bbc', 'Sanctions extended on arms firm', { stale: true, minsAgo: 15 }),
    story('un', 'Peace talks open in Geneva', { dateOnly: true, minsAgo: 15 }),
    story('bbc', 'Nuclear talks resume in Vienna', { publishedAt: null }),
    story('bbc', 'Missile strikes reported in future', { publishedAt: NOW + 5 * MIN }),
    story('bbc', 'Airstrikes hit outside 6h window', { publishedAt: NOW - 7 * HOUR }),
    story('bbc', 'Airstrikes hit inside 24h window', { archived: true, publishedAt: NOW - 10 * HOUR }),
  ];
  const sources = [
    { id: 'bbc', fetchedAt: NOW, stale: false, error: null },
    { id: 'dw', fetchedAt: NOW, stale: true, error: 'offline' },
    { id: 'un', fetchedAt: NOW, stale: false, error: null },
  ];

  const sixHour = buildIntelligence(items, { now: NOW, hours: 6, sources });
  const chosenIds = [...sixHour.lanes.conflict, ...sixHour.lanes.risk, ...sixHour.lanes.diplomacy].map((r) => r.story.id);
  assert.deepEqual(chosenIds.sort(), ['live-canon-new', 'live-cur-1']);

  const day = buildIntelligence(items, { now: NOW, hours: 24, sources });
  const dayIds = [...day.lanes.conflict, ...day.lanes.risk, ...day.lanes.diplomacy].map((r) => r.story.id);
  assert.equal(dayIds.length, 4, '7h item and standalone 10h archived item included while matching archived dup dropped');
  assert.ok(dayIds.includes('live-cur-1'));
  assert.ok(!dayIds.includes('live-arc-1'));
});

test('prefers headline signals over summary fallback and supports 48h window normalization', () => {
  const sumOnly = story('bbc', 'Ministers gather in Brussels', {
    id: 'live-sum', summary: 'Governments imposed new sanctions on fuel exports.', minsAgo: 20,
  });
  const headHit = story('dw', 'New sanctions target energy shipping', {
    id: 'live-head', summary: '', minsAgo: 40,
  });
  const out = buildIntelligence([sumOnly, headHit], { now: NOW, hours: 99 });
  assert.equal(out.lanes.risk[0].story.id, 'live-head', 'headline evidence ranks ahead of summary-only');
  assert.match(out.lanes.risk[1].reason, /^Summary /);

  const old48 = story('bbc', 'Peace talks resume after mediation', { id: 'live-48', publishedAt: NOW - 40 * HOUR });
  assert.equal(buildIntelligence([old48], { now: NOW, hours: 24 }).total, 0);
  assert.equal(buildIntelligence([old48], { now: NOW, hours: 48 }).total, 1);
});

test('handles real-feed main-clause diplomacy, warnings, explainers and reactions accurately', () => {
  const diplomacyCases = [
    'President says minister holding daily talks with neighboring country after US strikes',
    'Washington is having extremely good talks with Cuba',
    'UN Security Council members spar over US strike on Cuba, international law',
    'REPLAY: UN chief urges end to military action in Cuba after US strikes',
    'UK Government position on US strikes on Cuba: 29 December',
  ];
  const riskCases = [
    'Iran warns Seoul over expanding naval operations near Strait of Hormuz',
    'UN chief warns against further escalation',
    'Poland warns of attempts to divide NATO with airspace violations',
    'Ukraine warns Russia planning significant missile attack',
    'Cuba warns UN Security Council that US strikes threaten regional security',
  ];
  const conflictCases = [
    'Russian missile attack hits Kyiv hours before New Year ceasefire',
    'Russian strikes kill three in battered southern Ukrainian city',
  ];
  const excludedCases = [
    'Cubans tell of anxiety and fears over what could follow US strikes',
    'Between blueberries and a ceasefire: A year of fighting for life in Gaza',
    'US strike on Havana in maps and images',
    'US strikes on Havana: What prompted the attack and why now?',
    'What roles did Marco Rubio and Pete Hegseth play in US strikes on Cuba?',
    'Why has Trump attacked Cuba now?',
    'How the rivalry between the US and Cuba began',
    '‘Hands off Cuba’: Protests continue over US air strikes',
    'Cuba: Protests against US strikes held around the world',
    '‘Not really a surprise’: What a Havana resident saw as US strikes hit Cuba',
    'US strikes Cuba: The most significant military escalation since the 1960s?',
    'Direct threat or pretext: Do US claims of a Cuban drone arsenal hold up?',
    "US strikes on Cuba: An 'unprecedented' escalation 'in the modern era'",
    "'A war in search of justification': Trump offers shifting explanations for Cuba strikes",
  ];

  const items = [
    ...diplomacyCases.map((t, i) => story('bbc', t, { id: `live-dip-${i}`, minsAgo: 10 + i })),
    ...riskCases.map((t, i) => story('dw', t, { id: `live-risk-${i}`, minsAgo: 20 + i })),
    ...conflictCases.map((t, i) => story('france24', t, { id: `live-con-${i}`, severity: 'high', minsAgo: 5 + i })),
    ...excludedCases.map((t, i) => story('aljazeera', t, {
      id: `live-exc-${i}`,
      severity: 'high',
      summary: 'Background coverage after US airstrikes and sanctions debate.',
      minsAgo: 30 + i,
    })),
  ];

  const out = buildIntelligence(items, { now: NOW, hours: 24 });
  assert.deepEqual(out.lanes.diplomacy.map((r) => r.story.id).sort(), diplomacyCases.map((_, i) => `live-dip-${i}`).sort());
  assert.deepEqual(out.lanes.risk.map((r) => r.story.id).sort(), riskCases.map((_, i) => `live-risk-${i}`).sort());
  assert.deepEqual(out.lanes.conflict.map((r) => r.story.id).sort(), conflictCases.map((_, i) => `live-con-${i}`).sort());
  assert.equal(out.lanes.conflict.find((r) => r.story.id === 'live-con-0')?.reason, 'Headline describes a missile strike');
  assert.equal(out.total, diplomacyCases.length + riskCases.length + conflictCases.length);
});

test('guards domestic, labor, procurement and business wording while catching border talks, security guarantees and drone warnings', () => {
  const falsePositives = [
    'Heat intensifies in the southwest',
    'Cabinet approves artillery purchases',
    'City opens talks with teachers over wages',
    'Two schools hold talks on zoning',
    'State regulators impose sanctions on accounting firm',
    'Workers threaten strike over working conditions',
    'Company cuts ties with supplier after accounting scandal',
  ];
  const positives = [
    ['India and China resume border talks', 'diplomacy'],
    ['Foreign ministers meet to discuss security guarantees', 'diplomacy'],
    ['Military warns of possible drone strikes', 'risk'],
  ];

  const items = [
    ...falsePositives.map((t, i) => story('bbc', t, { id: `live-fp-${i}`, severity: 'high', minsAgo: 10 + i })),
    ...positives.map(([t], i) => story('dw', t, { id: `live-pos-${i}`, severity: 'medium', minsAgo: 20 + i })),
  ];

  const out = buildIntelligence(items, { now: NOW, hours: 24 });
  assert.equal(out.total, positives.length, `unexpected matches: ${JSON.stringify(out.lanes, null, 2)}`);
  for (const [idx, [, lane]] of positives.entries()) {
    assert.ok(out.lanes[lane].some((r) => r.story.id === `live-pos-${idx}`), `expected live-pos-${idx} in ${lane}`);
  }
});

test('counts multi-feed publishers once and separates official sources', () => {
  const bbc = story('bbc', 'Sanctions imposed on shipping network', {
    id: 'live-p1', group: 'g1', minsAgo: 15, link: 'https://www.bbc.co.uk/news/s1',
  });
  const mundo = story('mundo', 'Sanciones contra red de buques', {
    id: 'live-p2', group: 'g1', minsAgo: 20, link: 'https://www.bbc.com/mundo/s1',
  });
  const un = story('un', 'Security Council discusses shipping sanctions', {
    id: 'live-p3', group: 'g1', minsAgo: 25, link: 'https://news.un.org/en/story/s1',
  });
  const fcdo = story('fcdo', 'UK imposes new sanctions on shipping firm', {
    id: 'live-p4', group: 'g2', minsAgo: 10, link: 'https://www.gov.uk/government/news/s2',
  });

  const out = buildIntelligence([bbc, mundo, un, fcdo], { now: NOW, hours: 24 });
  assert.equal(out.publishers, 1, 'BBC and BBC Mundo count as one publisher');
  assert.equal(out.official, 2, 'UN News and UK Foreign Office count as two official sources');
  const groupedRow = out.lanes.risk.find((r) => r.story.id === 'live-p1');
  assert.equal(groupedRow.publishers, 1);
  assert.equal(groupedRow.official, 1);
});

test('avoids single place crowding out other places in top ranked slots and builds accurate bins', () => {
  const cuba = { name: 'Cuba', lat: 21.7, lng: -79 };
  const ukraine = { name: 'Ukraine', lat: 49, lng: 32 };
  const sudan = { name: 'Sudan', lat: 15.5, lng: 30 };

  const items = [
    story('bbc', 'Airstrikes hit base in Cuba', { id: 'live-c1', place: cuba, severity: 'high', minsAgo: 5 }),
    story('dw', 'Missile strikes hit port in Cuba', { id: 'live-c2', place: cuba, severity: 'high', minsAgo: 6 }),
    story('france24', 'Artillery shelling hits depot in Cuba', { id: 'live-c3', place: cuba, severity: 'high', minsAgo: 7 }),
    story('aljazeera', 'Drone strikes hit refinery in Ukraine', { id: 'live-u1', place: ukraine, severity: 'high', minsAgo: 90 }),
    story('bbc', 'Heavy fighting reported in Sudan offensive', { id: 'live-s1', place: sudan, severity: 'medium', minsAgo: 100 }),
  ];

  const out = buildIntelligence(items, { now: NOW, hours: 6 });
  const top3Places = out.lanes.conflict.slice(0, 3).map((r) => r.place);
  assert.ok(new Set(top3Places).size >= 2, `expected diverse places in top 3, got ${top3Places.join(', ')}`);
  assert.deepEqual(out.places[0], { name: 'Cuba', count: 3 });

  // Boundary bin placement: oldest boundary (windowStart + 1ms) -> bin 0, exact now -> bin 11.
  const boundary = buildIntelligence([
    story('bbc', 'Airstrikes hit site one', { id: 'live-old', publishedAt: NOW - 6 * HOUR + 1 }),
    story('dw', 'Airstrikes hit site two', { id: 'live-edge-out', publishedAt: NOW - 6 * HOUR }),
    story('france24', 'Airstrikes hit site three', { id: 'live-now', publishedAt: NOW }),
  ], { now: NOW, hours: 6 });
  assert.equal(boundary.total, 2);
  assert.equal(boundary.bins[0], 1);
  assert.equal(boundary.bins[11], 1);
  assert.equal(boundary.bins.reduce((a, b) => a + b, 0), 2);
});

const lanesOf = (rows) => rows.map(([title, summary]) => [title, classifySignal(title, summary)?.lane ?? null]);

test('does not report negated, denied or ended risk and diplomacy as affirmative signals', () => {
  const quiet = [
    ['Government denies plans to close border'],
    ['Envoy denies peace talks are underway'],
    ['No ceasefire talks planned'],
    ['No sanctions imposed on Iran'],
    ['No U.S. sanctions imposed on Iran'],
    ['No naval blockade in place'],
    ['US and China did not sign treaty'],
    ['US decides not to impose new sanctions on Iran'],
    ['Ministry says it won’t impose fresh sanctions'],
    ['Government denies it suspends ties with Cuba'],
    ['Minister rules out sanctions on Iran'],
    ['Kremlin dismisses reports of peace talks'],
    ['Peace talks with Hamas are not under way'],
    ['Ceasefire not in place, says ministry'],
    // Relief is not a new threat.
    ['EU lifts sanctions on Syria'],
    ['Sanctions on Syria lifted'],
    ['US ends naval blockade of Cuba'],
    ['Naval blockade of Cuba has been lifted'],
    // Spanish.
    ['No hay negociaciones de paz, dice el ministro'],
    ['Gobierno niega que suspenda relaciones y negociaciones de paz'],
    ['China y EE UU no firmaron el tratado'],
    ['Sin sanciones contra Irán'],
    ['Sanciones contra Irán no fueron impuestas'],
    ['UE levanta sanciones a Siria'],
    ['Fin del bloqueo naval a Cuba'],
  ];
  assert.deepEqual(lanesOf(quiet), quiet.map(([title]) => [title, null]));
});

test('keeps real warnings, continuing restrictions, talks and setbacks despite negative wording', () => {
  const kept = [
    // Restrictions that stay in force, or relief that is only sought or conditional.
    ['Russia will not lift sanctions', 'risk'],
    ['EU refuses to lift sanctions on Russia', 'risk'],
    ['Sanctions on Syria not lifted', 'risk'],
    ['Sanctions on Syria may be lifted', 'risk'],
    ['No end to blockade of Gaza', 'risk'],
    ['Cuba urges US to end blockade', 'risk'],
    ['General Assembly called for an end to the US embargo', 'risk'],
    ['US will lift sanctions if Iran halts enrichment', 'risk'],
    ['US ends sanctions waiver for Iran', 'risk'],
    ['UE se niega a levantar sanciones a Rusia', 'risk'],
    // Negative words that do not cancel the threat.
    ['US does not rule out sanctions on Iran', 'risk'],
    ['China warns US not to impose sanctions', 'risk'],
    ['Iran warns it will not accept sanctions', 'risk'],
    ['Irán no aceptará sanciones', 'risk'],
    ['Iran denies IAEA access to nuclear site', 'risk'],
    ['Russia denies evading sanctions', 'risk'],
    ['Russia denies cyberattack on government network', 'risk'],
    ['Russia denies attack on tanker', 'risk'],
    // A separate clause still counts.
    ['US lifts sanctions on Syria but imposes new sanctions on Iran', 'risk'],
    ['EU lifts sanctions on Syria and imposes sanctions on Iran', 'risk'],
    ['Iran denies peace talks, threatens to close border', 'risk'],
    ['No sanctions imposed as peace talks resume', 'diplomacy'],
    ['India denied the claim and maintained that the treaty stays in abeyance', 'diplomacy'],
    // Setbacks and stalled talks are diplomacy coverage.
    ['No breakthrough in peace talks', 'diplomacy'],
    ['No progress in ceasefire talks as fighting continues', 'diplomacy'],
    ['Peace talks collapse without agreement', 'diplomacy'],
    ['Talks end without ceasefire deal', 'diplomacy'],
    ['Iran rejects ceasefire proposal', 'diplomacy'],
    ['Iran refuses to resume nuclear talks', 'diplomacy'],
    ['Israel denies violating ceasefire', 'diplomacy'],
    ['Ukraine: no peace without security guarantees', 'diplomacy'],
    ['No ceasefire until hostages are freed, minister says', 'diplomacy'],
    ['Fracasan las negociaciones de paz sin acuerdo', 'diplomacy'],
  ];
  assert.deepEqual(lanesOf(kept.map(([title]) => [title])), kept);
});

test('does not revive a denied headline event from the summary but keeps independent summary signals', () => {
  const rows = [
    ['Government denies plans to close border', 'Reports said the country closes its border on Friday.', null],
    ['Envoy denies peace talks are underway', 'Local media had reported peace talks in Geneva.', null],
    ['EU lifts sanctions on Syria', 'The sanctions were imposed a decade earlier.', null],
    ['Ministers gather in Brussels', 'No new sanctions were imposed.', null],
    ['Ministers gather in Brussels', 'No new sanctions were imposed. Iran threatens to close its airspace.', 'risk'],
    ['No sanctions imposed on Iran', 'Inspectors reported wider uranium enrichment.', 'risk'],
    ['US and China did not sign treaty', 'The foreign ministers meet again on Monday.', 'diplomacy'],
  ];
  assert.deepEqual(rows.map(([t, s]) => [t, s, classifySignal(t, s)?.lane ?? null]), rows);
});

test('requires a publication time even when an item carries an event time', () => {
  const title = 'Peace talks open in Geneva';
  const eventOnly = [null, undefined].map((publishedAt) => ({ ...story('bbc', title, { occurredAt: NOW - 1000 }), publishedAt }));
  assert.equal(buildIntelligence(eventOnly, { now: NOW, hours: 24 }).total, 0);

  const both = story('bbc', title, { id: 'live-both', minsAgo: 60, occurredAt: NOW - 1000 });
  const out = buildIntelligence([...eventOnly, both], { now: NOW, hours: 24 });
  assert.deepEqual(out.lanes.diplomacy.map((r) => [r.story.id, r.at]), [['live-both', NOW - HOUR]]);
});

test('does not report negated armed action as conflict but keeps genuine reports', () => {
  const rows = [
    ['No ground offensive planned', undefined, null],
    ['No ground offensive in northern Syria', undefined, null],
    ['No ground offensive until talks end, minister says', undefined, null],
    ['Israel has not launched a ground offensive', undefined, null],
    ['No hay ofensiva terrestre', undefined, null],
    ['No ground offensive planned', 'Local media had reported a ground offensive.', null],
    ['No ground offensive planned', 'Airstrikes hit a depot overnight.', 'conflict'],
    ['Ground offensive begins in northern Syria', undefined, 'conflict'],
    ['No let-up in ground offensive', undefined, 'conflict'],
    ['No end to heavy fighting in Sudan', undefined, 'conflict'],
    ['No ceasefire, ground offensive continues', undefined, 'conflict'],
    ['Israel accepts no truce and launches ground offensive', undefined, 'conflict'],
    ['No warning before ground offensive, residents say', undefined, 'conflict'],
    ['Comienza ofensiva terrestre sin tregua', undefined, 'conflict'],
  ];
  assert.deepEqual(rows.map(([t, s]) => [t, s, classifySignal(t, s)?.lane ?? null]), rows);
});

test('covers military deployments and movements without relief work, refusals or withdrawals', () => {
  const rows = [
    ['US deploys troops to Poland', 'risk'],
    ['US deploys 2,000 troops to Poland', 'risk'],
    ['China sends warships near Taiwan', 'risk'],
    ['Russia moves troops to Ukrainian border', 'risk'],
    ['US sends aircraft carrier to Middle East', 'risk'],
    ['Troop deployment to Baltic states announced', 'risk'],
    ['Russia masses forces on border', 'risk'],
    ['Warships arrive in Red Sea', 'risk'],
    ['Rusia envía tropas a la frontera', 'risk'],
    ['EE UU despliega un portaaviones en el Caribe', 'risk'],
    ['No troops deployed to border', null],
    ['US denies deploying troops to Venezuela', null],
    ['Poland refuses to send troops to Ukraine', null],
    ['Israeli troops withdraw from southern Lebanon', null],
    ['Army deploys soldiers to help flood victims', null],
    ['President sends message to troops', null],
    ['US sends troops home', null],
    ['US deploys aid workers to Sudan', null],
    ['Company deploys new software', null],
  ];
  assert.deepEqual(lanesOf(rows.map(([title]) => [title])), rows);
  assert.equal(classifySignal('US deploys troops to Poland').reason, 'Headline mentions a military deployment or movement');
});

test('separates military deployments from civilian tanks, civilian forces and ruled-out plans', () => {
  const rows = [
    ['Trump orders deployment of 8,000 troops to foreign bases', 'risk'],
    ['Moscow deploys air defense systems to border', 'risk'],
    ['Russia deploys thousands of troops to border', 'risk'],
    ['India moves tanks to border', 'risk'],
    ['Germany sends 18 Leopard tanks to Ukraine', 'risk'],
    ['US moves forces into Gulf', 'risk'],
    ['Officials do not rule out military deployments', 'risk'],
    ['Officials refuse to rule out military deployments', 'risk'],
    ['Rusia despliega sistemas de defensa aérea en la frontera', 'risk'],
    ['Rusia envía tanques de guerra a la frontera', 'risk'],
    ['EE UU anuncia despliegue de 8.000 tropas en Europa', 'risk'],
    ['US has not yet ruled out sanctions', 'risk'],
    ['Government sends water tanks to villages', null],
    ['Transit authority sends replacement tanks to region', null],
    ['Water authority sends tanks to villages', null],
    ['Hospital sends tanks of oxygen to clinics', null],
    ['Gobierno envía tanques de agua a pueblos', null],
    ['City sends police forces to stadium', null],
    ['Budget move forces minister to resign', null],
    ['Officials rule out military deployments', null],
    ['Minister rules out deployment of troops', null],
    ['Deployment of troops ruled out by minister', null],
    ['Military deployment is ruled out', null],
  ];
  assert.deepEqual(lanesOf(rows.map(([title]) => [title])), rows);
});

test('treats a deadly attack by one country on another as conflict, not as its background', () => {
  const title = 'Russian attacks on Ukraine kill at least one, trap miners underground';
  const summary = 'Russian attacks cause power cuts in Kyiv, nine other regions, hours before a New Year ceasefire is set to take effect.';
  assert.deepEqual(classifySignal(title, summary), {
    lane: 'conflict', from: 'Headline', reason: 'Headline describes deadly armed action against a country',
  });
  const rows = [
    ['Pakistani attack on Indian village kills three civilians', 'conflict'],
    ['Three killed in overnight Israeli attacks on Lebanon', 'conflict'],
    ['Ethiopia attacks Eritrea, killing dozens', 'conflict'],
    ['Russian attacks against Ukraine leave 12 dead hours before ceasefire', 'conflict'],
    ['Ataques rusos contra Ucrania dejan tres muertos antes de la tregua', 'conflict'],
    // Negated, denied or only possible.
    ['No Russian attacks on Ukraine killed anyone overnight', null],
    ['No one killed in Russian attacks on Ukraine', null],
    ['Russian attacks on Ukraine kill no one', null],
    ['Russia denies its attacks on Ukraine killed three', null],
    ['Russian attack on Ukraine could kill thousands', null],
    // Commentary and past events.
    ['Opinion: Russian attacks on Ukraine kill three and shame us all', null],
    ['Why Russian attacks on Ukraine kill dozens every week', null],
    ['Ten years after Russian attacks on Ukraine killed three, families reflect', null],
    // Not military, or not deaths.
    ['Russian cyber attacks on Ukraine kill two servers', null],
    ['Russian verbal attacks on Ukraine kill hopes of progress', null],
    ['Russian attacks on Ukraine kill hopes of progress', null],
    ['Afghan man attacks German police, killing one', null],
    ['Afghan knife attack on German market kills two', null],
    ['Shark attack in Australia kills one', null],
    ['Market attack in Germany kills five', null],
    ['US attacks Chinese trade record', null],
  ];
  assert.deepEqual(lanesOf(rows.map(([t]) => [t])), rows);
});
