import test from 'node:test';
import assert from 'node:assert/strict';
import { compareCoverage, describeWording, formatLatency, latencyDetail } from '../src/lib/provenance.js';

const now = Date.parse('2026-12-29T20:00:00Z');
const MIN = 60e3;

test('marks reported claims, disputed wording and official statements in English', () => {
  const claimed = describeWording('Group claims responsibility for port blast', '', 'bbc');
  assert.deepEqual(claimed.map((f) => f.kind), ['claim']);
  assert.equal(claimed[0].cue.toLowerCase(), 'claims');

  const disputed = describeWording('Iran denies attack on tanker after US alleges link', '', 'bbc');
  assert.ok(disputed.some((f) => f.kind === 'disputed' && /denies/i.test(f.cue)));
  assert.ok(disputed.some((f) => f.kind === 'claim' && /alleges/i.test(f.cue)));

  const quotedOfficial = describeWording('Foreign ministry announces new visa rules', '', 'bbc');
  assert.ok(quotedOfficial.some((f) => f.kind === 'quoted-official' && f.label === 'Quotes official'));
  assert.ok(!quotedOfficial.some((f) => f.kind === 'official'));

  const un = describeWording('Aid convoy enters Gaza', '', 'un');
  assert.ok(un.some((f) => f.kind === 'official' && f.label === 'Official statement' && f.from === 'source'));
  assert.match(un.find((f) => f.kind === 'official').cue, /UN institution/);

  assert.deepEqual(describeWording('Astronauts complete spacewalk to fix pump', '', 'bbc'), []);
});

test('marks wording cues in Spanish without inferring verification', () => {
  const flags = describeWording('Rusia niega un ataque y afirma que hubo sabotaje', '', 'bbc');
  assert.ok(flags.some((f) => f.kind === 'disputed' && /niega/i.test(f.cue)));
  assert.ok(flags.some((f) => f.kind === 'claim' && /afirma/i.test(f.cue)));

  const quotedOfficial = describeWording('El gobierno anuncia nuevas medidas en un comunicado', '', 'dw');
  assert.ok(quotedOfficial.some((f) => f.kind === 'quoted-official' && f.label === 'Quotes official'));
  assert.ok(!quotedOfficial.some((f) => f.kind === 'official'));
});

test('compareCoverage separates publishers and official sources and highlights wording differences', () => {
  const story = {
    id: 'live-1',
    source: 'bbc',
    title: 'US warns Cuba over alleged drone strike',
    summary: 'Officials spoke in Washington.',
    publishedAt: now - 10 * MIN,
    coverage: [
      { id: 'live-1', source: 'bbc', title: 'US warns Cuba over alleged drone strike', summary: '', publishedAt: now - 10 * MIN },
      { id: 'live-2', source: 'dw', title: 'Cuba denies drone strike after US warning', summary: '', publishedAt: now - 40 * MIN },
      { id: 'live-3', source: 'un', title: 'UN urges restraint over Cuba drone reports', summary: '', publishedAt: now - 25 * MIN, dateOnly: true },
    ],
  };
  const info = compareCoverage(story);
  assert.equal(info.total, 3);
  assert.equal(info.publisherCount, 2);
  assert.equal(info.officialCount, 1);
  assert.equal(info.hasDisputed, true);
  assert.equal(info.hasClaim, true);
  assert.equal(info.hasOfficial, true);
  assert.equal(info.wordingDiffers, true);
  assert.equal(info.items.find((i) => i.id === 'live-2').offsetText, 'earliest report');
  assert.equal(info.items.find((i) => i.id === 'live-1').offsetText, '30m later');
  assert.equal(info.items.find((i) => i.id === 'live-3').offsetText, 'date only');
  assert.ok(info.items.find((i) => i.id === 'live-2').uniqueTerms.some((t) => /denies/i.test(t)));
  assert.doesNotMatch(info.summary, /[:;]/);
  assert.match(info.summary, /do not confirm|does not confirm/i);
});

test('compareCoverage handles a single article without inventing confirmation', () => {
  const info = compareCoverage({ id: 'live-1', source: 'bbc', title: 'Port reopens after storm', summary: '', publishedAt: now });
  assert.equal(info.total, 1);
  assert.equal(info.publisherCount, 1);
  assert.equal(info.officialCount, 0);
  assert.equal(info.wordingDiffers, false);
  assert.doesNotMatch(info.summary, /[:;]/);
});

test('formats publication-to-detection latency honestly and omits missing data', () => {
  assert.equal(formatLatency(45e3), '45s');
  assert.equal(formatLatency(4 * MIN), '4m');
  assert.equal(formatLatency(80 * MIN), '1h 20m');
  assert.equal(formatLatency(120 * MIN), '2h');
  assert.equal(formatLatency(null), null);

  assert.equal(latencyDetail(null, 'bbc'), null);
  const measured = latencyDetail({ sources: [{ id: 'bbc', latency: { since: now - 3600e3, samples: 12, medianMs: 180e3, p95Ms: 600e3 } }] }, 'bbc');
  assert.equal(measured.samples, 12);
  assert.equal(measured.medianText, '3m');
  assert.equal(measured.p95Text, '10m');
  assert.doesNotMatch(measured.summary, /[:;]/);

  const empty = latencyDetail({ sources: [{ id: 'usgs', latency: { since: now - 3600e3, samples: 0, medianMs: null, p95Ms: null } }] }, 'usgs');
  assert.equal(empty.samples, 0);
  assert.doesNotMatch(empty.summary, /[:;]/);
});

test('avoids false disputed flags on access denials, treaty rejections and territories', () => {
  for (const title of [
    'Reporter denied entry to Kashmir',
    'EU denies entry to tourists',
    'Court rejects appeal in Ecuador',
    'El tribunal rechaza la apelación en Ecuador',
    'La UE niega la entrada a turistas',
    'Hamas rejects ceasefire offer',
    'Ships near disputed islands',
    'He was denied bail',
  ]) {
    assert.ok(!describeWording(title, '', 'bbc').some((f) => f.kind === 'disputed'), title);
  }
  assert.ok(describeWording('Minister rejects claims of vote fraud', '', 'bbc').some((f) => f.kind === 'disputed'));
  assert.ok(describeWording('Trump said drones were a threat', 'Some experts have questioned whether that is true.', 'bbc').some((f) => f.kind === 'disputed'));
});

test('requires explicit deaths for toll comparison and ignores injured, displaced or bills', () => {
  const injuryVsDeath = compareCoverage({
    id: 'live-1',
    source: 'bbc',
    title: 'Terremoto deja dos muertos',
    coverage: [
      { id: 'live-1', source: 'bbc', title: 'El temblor deja 12 heridos', summary: '', publishedAt: now },
      { id: 'live-2', source: 'dw', title: 'Terremoto deja dos muertos', summary: '', publishedAt: now - 5 * MIN },
    ],
  });
  assert.deepEqual(injuryVsDeath.tolls.map((t) => [t.source, t.count]), [['dw', 2]]);
  assert.equal(injuryVsDeath.tollsDiffer, false);

  const nonDeaths = compareCoverage({
    id: 'live-1',
    source: 'bbc',
    title: 'Senate kills 3 proposals',
    coverage: [
      { id: 'live-1', source: 'bbc', title: 'Senate kills 3 proposals', summary: '', publishedAt: now },
      { id: 'live-2', source: 'dw', title: 'Storm leaves 50 displaced and 12 injured', summary: '', publishedAt: now },
      { id: 'live-3', source: 'france24', title: 'La tormenta deja 40 desplazados y 10 personas heridas', summary: '', publishedAt: now },
    ],
  });
  assert.deepEqual(nonDeaths.tolls, []);
  assert.equal(nonDeaths.tollsDiffer, false);
});

test('compareCoverage surfaces differing death tolls and copied headlines across publishers', () => {
  const story = {
    id: 'live-1',
    source: 'bbc',
    title: 'Strikes kill three in Zaporizhzhia market',
    summary: '',
    publishedAt: now,
    coverage: [
      { id: 'live-1', source: 'bbc', title: 'Strikes kill three in Zaporizhzhia market', summary: '', publishedAt: now },
      { id: 'live-2', source: 'dw', title: 'Zaporizhzhia market strikes kill at least 5', summary: '', publishedAt: now - 5 * MIN },
    ],
  };
  const info = compareCoverage(story);
  assert.deepEqual(info.tolls.map((t) => [t.source, t.count]), [['bbc', 3], ['dw', 5]]);
  assert.equal(info.tollsDiffer, true);
  assert.deepEqual(info.copies, []);

  const copied = compareCoverage({
    ...story,
    coverage: [
      story.coverage[0],
      { ...story.coverage[0], id: 'live-2', source: 'dw' },
    ],
  });
  assert.deepEqual(copied.copies, ['bbc', 'dw']);
  assert.equal(copied.tollsDiffer, false);

  const repeatSame = compareCoverage({
    ...story,
    coverage: [
      story.coverage[0],
      { ...story.coverage[0], id: 'live-2' },
    ],
  });
  assert.deepEqual(repeatSame.copies, []);
});

test('counts multi-feed publishers once when publisher metadata is present', async () => {
  const { publisherOf } = await import('../src/lib/coverage.js');
  const feedList = [
    { id: 'bbc', name: 'BBC News' },
    { id: 'mundo', name: 'BBC Mundo', publisher: 'bbc', language: 'es' },
    { id: 'dw', name: 'DW' },
    { id: 'un', name: 'UN News', role: 'UN institution' },
  ];
  assert.equal(publisherOf('mundo', feedList), 'bbc');
  assert.equal(publisherOf('bbc', feedList), 'bbc');
  assert.equal(publisherOf('dw', feedList), 'dw');
  assert.equal(publisherOf('un', feedList), 'un');
});
