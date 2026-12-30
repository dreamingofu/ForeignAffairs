import test from 'node:test';
import assert from 'node:assert/strict';
import { groupCoverage, mergeLive, publisherCount, publishersText, toStories } from '../src/lib/coverage.js';
import { estimateLocation } from '../src/lib/estimate.js';
import { filterEvents } from '../src/lib/events.js';
import { safeLink } from '../src/data/sources.js';

const now = Date.parse('2026-12-29T20:00:00Z');
const HOUR = 3600e3;
let n = 0;
const article = (source, title, { summary = '', hoursAgo = 1, ...rest } = {}) => ({
  id: `live-${n += 1}`, source, title, summary, link: `https://example.com/${n}`, topic: 'Society', severity: 'low', term: null,
  place: estimateLocation(title, summary), publishedAt: hoursAgo === null ? null : now - hoursAgo * HOUR, ...rest,
});
const together = (a, b) => { const [x, y] = groupCoverage([a, b]); return x.group === y.group; };

test('groups real headlines that describe the same event', () => {
  assert.ok(together(
    article('aljazeera', 'Astronauts complete spacewalk to repair ISS cooling system'),
    article('france24', 'Two astronauts complete third spacewalk to fix broken ISS pump'),
  ));
  assert.ok(together(
    article('aljazeera', 'UN Security Council members spar over US strike on Cuba, international law'),
    article('france24', 'Cuba warns UN Security Council that US strikes threaten regional security'),
  ));
  assert.ok(together(
    article('bbc', 'One dead and five injured after California Sikh temple shooting'),
    article('dw', 'Gunman kills one at Sikh temple in California'),
  ));
  // A city or state matches its own country.
  assert.ok(together(
    article('bbc', 'Rare Amur leopard escapes from Texas zoo'),
    article('dw', 'Amur leopard escapes from zoo in the United States'),
  ));
});

test('keeps different stories apart, even with the same place and vocabulary', () => {
  const pairs = [
    ['US strike on Havana in maps and images', 'US strikes on Havana: What prompted the attack and why now?'],
    ['Four dead in shooting at school in Texas', 'Four dead in shooting at school in Ohio'],
    ['Gunman kills four at Sikh temple festival in Texas', 'Gunman kills four at Sikh temple festival in California'],
    ['Floods kill 10 in Kenya as river bursts banks', 'Floods kill 10 in Nepal as river bursts banks'],
    ['Zelenskyy warns Russia planning significant New Year’s Eve missile attack', 'Russian missile attack hits Kyiv hours before New Year ceasefire'],
    ['Valparaiso school bus crash injures dozens of pupils in Chile', 'Concepcion school bus crash injures dozens of pupils in Chile', 'The crash in Valparaiso was on Monday', 'Police in Concepcion said so'],
    ['UN Security Council holds emergency meeting on Cuba', 'UN Security Council holds emergency meeting on Sudan'],
    ['Protests in Serbia after vote', 'Protests in Serbia after vote on mining law delayed by parliament in Belgrade'],
    ['India says Bangladesh’s ousted PM Hasina wants to return voluntarily', 'Hasina\'s failed return poses a dilemma for India'],
    ['Pope welcomes puppy to Vatican', 'Hawaii volcano breaks record'],
  ];
  for (const [a, b, sa = '', sb = ''] of pairs) {
    assert.ok(!together(article('bbc', a, { summary: sa }), article('dw', b, { summary: sb })), `${a} / ${b}`);
  }
});

test('similar headlines far apart in time, or undated, stay separate', () => {
  const title = 'Astronauts complete spacewalk to repair ISS cooling system';
  assert.ok(together(article('bbc', title), article('dw', title, { hoursAgo: 20 })));
  assert.ok(!together(article('bbc', title), article('dw', title, { hoursAgo: 30 })));
  assert.ok(!together(article('bbc', title), article('dw', title, { hoursAgo: null })));
});

test('every member must match every other, so chains do not form', () => {
  const title = 'Astronauts complete spacewalk to repair ISS cooling system';
  const items = groupCoverage([40, 20, 1].map((hoursAgo) => article('bbc', title, { hoursAgo })));
  assert.equal(new Set(items.map((i) => i.group)).size, 2);
});

test('a story shows its newest article, keeps every link and counts publishers once', () => {
  const title = 'Astronauts complete spacewalk to repair ISS cooling system';
  const pool = groupCoverage([
    article('bbc', title, { hoursAgo: 5, severity: 'high' }), article('dw', title, { hoursAgo: 3 }), article('dw', `${title} again`, { hoursAgo: 2 }), article('bbc', 'Pope welcomes puppy to Vatican'),
  ]);
  const [story, other] = toStories(pool);
  assert.equal(story.id, pool[2].id);
  assert.deepEqual(story.coverage.map((c) => c.link), [pool[2].link, pool[1].link, pool[0].link]);
  assert.equal(publisherCount(story), 2);
  assert.equal(publisherCount(other), 1);
  // Filters pick the article shown; its companions keep their links.
  const [high] = toStories(filterEvents(pool, { now, hours: 24, severity: 'high' }), pool);
  assert.equal(high.id, pool[0].id);
  assert.equal(high.coverage.length, 3);
});

test('UN News is named beside the publishers and never counted as one of them', () => {
  const story = (...ids) => ({ coverage: ids.map((source) => ({ source })) });
  assert.equal(publishersText(story('bbc')), '1 publisher');
  assert.equal(publishersText(story('bbc', 'dw', 'bbc')), '2 publishers');
  assert.equal(publishersText(story('bbc', 'un')), '1 publisher and UN News (UN institution)');
  assert.equal(publishersText(story('un', 'un')), 'UN News (UN institution)');
  assert.equal(publisherCount(story('bbc', 'un')), 1);
});

test('UN articles still join an event, and their date stays only a date', () => {
  const title = 'Astronauts complete spacewalk to repair ISS cooling system';
  const [story] = toStories(groupCoverage([article('bbc', title), article('un', title, { hoursAgo: 3, dateOnly: true })]));
  assert.deepEqual(story.coverage.map((c) => [c.source, c.dateOnly]), [['bbc', undefined], ['un', true]]);
});

test('earthquakes are not joined with reports, because their time is not a publication time', () => {
  const title = 'M 5.8 - 34 km ESE of Ercis, Turkey';
  const items = groupCoverage([article('usgs', title, { hoursAgo: null }), article('bbc', title)]);
  assert.notEqual(items[0].group, items[1].group);
});

test('demo stories pass through untouched', () => {
  const demo = [{ id: 'a', publishedAt: now }, { id: 'b', publishedAt: now }];
  assert.deepEqual(toStories(demo), demo);
  assert.equal(publisherCount(demo[0]), 0);
});

test('a source that lost its server cache keeps its last headlines on the page, marked stale', () => {
  const before = { items: [article('bbc', 'Old BBC'), article('dw', 'Old DW')], sources: [{ id: 'bbc', fetchedAt: 1 }, { id: 'dw', fetchedAt: 2 }] };
  const after = mergeLive(before, { items: [article('bbc', 'New BBC')], sources: [{ id: 'bbc', fetchedAt: 9, stale: false, error: null }, { id: 'dw', fetchedAt: null, stale: false, error: 'offline' }] });
  assert.deepEqual(after.items.map((i) => i.title), ['New BBC', 'Old DW']);
  assert.deepEqual(after.sources[1], { id: 'dw', fetchedAt: 2, stale: true, error: 'offline' });
  assert.ok(after.items.every((i) => i.group));
});

test('links are checked again before display, including in older bookmarks', () => {
  assert.equal(safeLink('https://www.bbc.co.uk/news/1'), 'https://www.bbc.co.uk/news/1', 'bookmarks from before sources existed are BBC');
  assert.equal(safeLink('https://www.dw.com/en/a', 'dw'), 'https://www.dw.com/en/a');
  assert.equal(safeLink('javascript:alert(1)', 'dw'), null);
  assert.equal(safeLink('https://www.dw.com/en/a', 'bbc'), null);
  assert.equal(safeLink('https://www.dw.com/en/a', 'unknown'), null);
  assert.equal(safeLink('https://news.un.org/en/story/1', 'un'), 'https://news.un.org/en/story/1');
  assert.equal(safeLink('https://earthquake.usgs.gov/earthquakes/eventpage/us1', 'usgs'), 'https://earthquake.usgs.gov/earthquakes/eventpage/us1');
  for (const id of ['un', 'usgs']) for (const link of ['https://www.un.org/a', 'https://www.usgs.gov/a', 'https://news.un.org.evil.example/']) assert.equal(safeLink(link, id), null, link);
});

test('groups Spanish headlines for the same event and keeps unrelated ones apart', () => {
  assert.ok(together(
    article('bbc', 'Terremoto en Chile deja 12 muertos y decenas de heridos en Valparaíso'),
    article('dw', 'Un terremoto en Chile deja 12 muertos y varios heridos en Valparaíso'),
  ));
  assert.ok(!together(
    article('bbc', 'El gobierno anuncia nuevas medidas de seguridad tras protestas en Madrid'),
    article('dw', 'El gobierno anuncia nuevas medidas de seguridad tras protestas en Lima'),
  ));
  assert.ok(!together(
    article('bbc', 'Terremoto en Chile deja 12 muertos en la costa'),
    article('dw', 'Terremoto en Japón deja 12 muertos en la costa'),
  ));
});

test('ignores editorial prefixes and matches reversed tied places', () => {
  assert.ok(together(
    article('bbc', 'LIVE: Astronauts complete spacewalk to repair ISS cooling system'),
    article('dw', 'Astronauts complete spacewalk to repair ISS cooling system'),
  ));
  assert.ok(together(
    article('bbc', 'EN VIVO: Terremoto en Valparaíso deja daños en el puerto'),
    article('dw', 'Terremoto en Valparaíso deja daños en el puerto'),
  ));
  assert.ok(together(
    article('bbc', 'Pakistan and Iran reopen border crossing after talks'),
    article('dw', 'Iran and Pakistan reopen border crossing after talks'),
  ));
});

test('keeps different languages apart and keeps summary and place on coverage items', () => {
  assert.ok(!together(
    article('bbc', 'Chile earthquake Valparaíso hospital', { summary: 'Earthquake in Chile' }),
    article('dw', 'Chile terremoto Valparaíso hospital', { summary: 'Un terremoto en Chile' }),
  ));
  const pool = groupCoverage([
    article('bbc', 'Astronauts complete spacewalk to repair ISS cooling system', { summary: 'Crew fixed the loop.', author: 'Jane Doe', summaryTruncated: true }),
    article('dw', 'Astronauts complete spacewalk to repair ISS cooling system', { summary: 'Two astronauts worked outside.', hoursAgo: 2 }),
  ]);
  const [story] = toStories(pool);
  assert.equal(story.coverage[0].summary, 'Crew fixed the loop.');
  assert.equal(story.coverage[0].author, 'Jane Doe');
  assert.equal(story.coverage[0].summaryTruncated, true);
  assert.equal(story.coverage[1].summary, 'Two astronauts worked outside.');
});

test('dedupes one canonical page with tracking params and keeps aliases for bookmarks', () => {
  const a = article('bbc', 'Ferry sinks', { link: 'https://www.bbc.co.uk/news/1?at_medium=RSS&at_campaign=rss', hoursAgo: 40 });
  const b = article('bbc', 'Ferry sinks off Crete, captain held', { link: 'https://www.bbc.co.uk/news/1#top' });
  assert.ok(together(a, b));
  const [story] = toStories(groupCoverage([a, b]));
  assert.deepEqual(story.coverage.map((c) => c.id), [b.id]);
  assert.deepEqual(story.aliases, [a.id]);
  // Meaningful query params stay distinct.
  assert.ok(!together(
    article('un', 'Statement', { link: 'https://news.un.org/doc?id=1' }),
    article('un', 'Statement', { link: 'https://news.un.org/doc?id=2' }),
  ));
  // Filtered older copy stays in its own coverage.
  const pool = groupCoverage([
    article('bbc', 'Ferry sinks', { link: 'https://www.bbc.co.uk/news/2', hoursAgo: 3 }),
    article('bbc', 'Ferry sinks', { link: 'https://www.bbc.co.uk/news/2' }),
  ]);
  const [filtered] = toStories([pool[0]], pool);
  assert.deepEqual(filtered.coverage.map((c) => c.id), [pool[0].id]);
});

test('matches spelling variants and keeps recurring briefings and Spanish filler apart', () => {
  assert.ok(together(
    article('bbc', 'Zelensky meets Tusk in Warsaw over airspace pact'),
    article('dw', 'LIVE: Zelenskyy meets Tusk in Warsaw over airspace pact'),
  ));
  assert.ok(together(
    article('france24', 'REPLAY: Guterres urges end to blockade of Port Sudan aid convoys'),
    article('aljazeera', 'Guterres urges end to blockade of Port Sudan aid convoys'),
  ));
  for (const [a, b] of [
    ['Russia-Ukraine war: List of key events, day 1,037', 'Russia-Ukraine war: List of key events, day 1,038'],
    ['Department Press Briefing by Spokesperson Miller, December 28', 'Department Press Briefing by Spokesperson Miller, December 29'],
    ['Rueda de prensa del portavoz Miller, 28 de diciembre', 'Rueda de prensa del portavoz Miller, 29 de diciembre'],
  ]) {
    assert.ok(!together(article('aljazeera', a), article('aljazeera', b)), a);
  }
  assert.ok(!together(
    article('bbc', 'El presidente de Chile habla de la reforma de las pensiones en el Congreso'),
    article('dw', 'El presidente de Chile habla de la crisis de los incendios en el sur'),
  ));
  assert.ok(together(
    article('bbc', 'Terremoto en Chile derrumba el puente histórico de Valdivia'),
    article('dw', 'Un terremoto derrumba el puente histórico de Valdivia, en Chile'),
  ));
  assert.ok(together(
    article('bbc', 'Pakistan and Iran reopen Taftan border crossing after quarantine'),
    article('dw', 'Iran: Taftan border crossing reopens after quarantine'),
  ));
});

test('never groups distinct official notices from the same institution even with identical templates', () => {
  const unA = article('un', 'Security Council briefing on peacekeeping mandate', {
    link: 'https://news.un.org/en/story/2026/12/1001',
  });
  const unB = article('un', 'Security Council briefing on peacekeeping mandate', {
    link: 'https://news.un.org/en/story/2026/12/1002',
  });
  assert.ok(!together(unA, unB), 'distinct UN URLs stay separate');

  const unSameA = article('un', 'Security Council briefing on peacekeeping mandate', {
    link: 'https://news.un.org/en/story/2026/12/1001?utm_source=rss',
    hoursAgo: 2,
  });
  const unSameB = article('un', 'Security Council briefing on peacekeeping mandate', {
    link: 'https://news.un.org/en/story/2026/12/1001#top',
    hoursAgo: 1,
  });
  const [deduped] = toStories(groupCoverage([unSameA, unSameB]));
  assert.deepEqual(deduped.coverage.map((c) => c.id), [unSameB.id]);
  assert.deepEqual(deduped.aliases, [unSameA.id]);

  // Verify the generic sourceRole rule with OFAC and EU Council fixtures matching expanded.json.
  const expandedSources = [
    { id: 'ofac', name: 'Federal Register', role: 'US government sanctions notices' },
    { id: 'eucouncil', name: 'EU Council', role: 'EU institution' },
  ];
  const ofacA = article('ofac', 'Notice of OFAC Sanctions Action', {
    link: 'https://www.federalregister.gov/documents/2026/12/11/2026-25230/notice-of-ofac-sanctions-action',
  });
  const ofacB = article('ofac', 'Notice of OFAC Sanctions Action', {
    link: 'https://www.federalregister.gov/documents/2026/12/11/2026-25214/notice-of-ofac-sanctions-action',
  });
  const euRussia = article('eucouncil', 'Statement by the High Representative on behalf of the EU on the alignment of certain countries concerning restrictive measures in view of Russia’s destabilising activities', {
    link: 'https://www.consilium.europa.eu/en/press/press-releases/2026/12/23/russia/',
  });
  const euCyber = article('eucouncil', 'Statement by the High Representative on behalf of the EU on the alignment of certain countries concerning restrictive measures against cyber-attacks threatening the Union or its Member States', {
    link: 'https://www.consilium.europa.eu/en/press/press-releases/2026/12/23/cyber/',
  });
  const euDrc = article('eucouncil', 'Statement by the High Representative on behalf of the EU on the alignment of certain countries concerning restrictive measures in view of the situation in the Democratic Republic of the Congo', {
    link: 'https://www.consilium.europa.eu/en/press/press-releases/2026/12/23/drc/',
  });
  const grouped = groupCoverage([ofacA, ofacB, euRussia, euCyber, euDrc], expandedSources);
  assert.equal(new Set(grouped.map((i) => i.group)).size, 5);
});

test('keeps distinct same-publisher Spanish explainers apart while keeping canonical dedupe', () => {
  const explainerA = article('mundo', 'Qué dicen los expertos sobre la supuesta amenaza de los drones de Cuba a EE.UU. (y cuál es la capacidad militar de la isla)', {
    link: 'https://www.bbc.com/mundo/articles/c65yyv12n15no?at_medium=RSS&at_campaign=rss',
  });
  const explainerB = article('mundo', 'Por qué EE.UU atacó a Cuba y otras preguntas sobre la operación militar contra la isla', {
    link: 'https://www.bbc.com/mundo/watch/cv988380jre2o?at_medium=RSS&at_campaign=rss',
  });
  assert.ok(!together(explainerA, explainerB));

  const samePageA = article('mundo', 'Por qué EE.UU atacó a Cuba', {
    link: 'https://www.bbc.com/mundo/watch/cv988380jre2o?at_medium=RSS',
    hoursAgo: 2,
  });
  const samePageB = article('mundo', 'Por qué EE.UU atacó a Cuba y otras preguntas', {
    link: 'https://www.bbc.com/mundo/watch/cv988380jre2o#top',
    hoursAgo: 1,
  });
  const [deduped] = toStories(groupCoverage([samePageA, samePageB]));
  assert.deepEqual(deduped.coverage.map((c) => c.id), [samePageB.id]);
});
