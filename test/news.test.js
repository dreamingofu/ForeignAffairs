import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, parseQuakes } from '../server/news.js';
import { readFileSync } from 'node:fs';
import { estimateLocation, estimateSeverity, estimateTopic, matchTerm } from '../src/lib/estimate.js';
import { byline, publisherOf, safeLink, sourceLanguage, sourceNote, sourceRole, sources } from '../src/data/sources.js';

const [bbc, aljazeera] = sources;
const [un, usgs] = ['un', 'usgs'].map((id) => sources.find((s) => s.id === id));
const [mundo, globalvoices, eucouncil, fcdo, ofac] = ['mundo', 'globalvoices', 'eucouncil', 'fcdo', 'ofac'].map((id) => sources.find((s) => s.id === id));
const LINKS = { bbc: 'https://www.bbc.co.uk/news/1', aljazeera: 'https://www.aljazeera.com/news/1' };
const item = (title, link = LINKS.bbc, date = 'Tue, 29 Dec 2026 20:40:58 GMT', extra = '') =>
  `<item><title><![CDATA[${title}]]></title><description>Tom &amp; co</description><link>${link}</link><guid>${title}</guid><pubDate>${date}</pubDate>${extra}</item>`;
const feed = (...items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title>${items.join('')}</channel></rss>`;

test('every source has its own id, name and https feed', () => {
  assert.deepEqual(sources.map((s) => s.id), ['bbc', 'aljazeera', 'dw', 'france24', 'un', 'usgs', 'mundo', 'globalvoices', 'eucouncil', 'fcdo', 'ofac']);
  assert.equal(new Set(sources.map((s) => s.id)).size, sources.length);
  assert.equal(new Set(sources.map((s) => s.name)).size, sources.length);
  for (const s of sources) assert.equal(new URL(s.feed).protocol, 'https:');
});

test('parses feed items, keeping dates honest', () => {
  const [a, b] = parseFeed(feed(item('Flood in Kenya'), item('Undated', `${LINKS.bbc}2`, 'nonsense')), bbc);
  assert.equal(a.title, 'Flood in Kenya');
  assert.equal(a.summary, 'Tom & co');
  assert.equal(a.source, 'bbc');
  assert.equal(a.publishedAt, Date.parse('2026-12-29T20:40:58Z'));
  assert.equal(a.place.name, 'Kenya');
  assert.equal(a.severity, 'medium');
  assert.equal(b.publishedAt, null);
  assert.equal(b.place, null);
});

test('BBC ids are unchanged, so existing bookmarks still match', () => {
  // sha1('Flood in Kenya'), as the BBC-only version computed it.
  assert.equal(parseFeed(feed(item('Flood in Kenya')), bbc)[0].id, 'live-d21d2a94025a');
  assert.notEqual(parseFeed(feed(item('Flood in Kenya', LINKS.aljazeera)), aljazeera)[0].id, 'live-d21d2a94025a');
});

test('drops links that are not https pages on the publisher’s own site', () => {
  assert.equal(parseFeed(feed(item('One')), bbc).length, 1);
  const bad = ['javascript:alert(1)', 'data:text/html,x', 'http://www.bbc.co.uk/news/1', 'https://evil.example/bbc.co.uk',
    'https://bbc.co.uk.evil.example/', 'https://notbbc.co.uk/', 'https://bbc.co.uk@evil.example/', 'https://user:pass@www.bbc.co.uk/', LINKS.aljazeera, ''];
  for (const link of bad) assert.equal(parseFeed(feed(item('Bad', link)), bbc).length, 0, link);
});

test('feed text becomes plain, short text', () => {
  const xml = feed(`<item><title>Haiti&#039;s vote</title><link>${LINKS.bbc}</link><description>&lt;p&gt;It&#8217;s &amp;nbsp;&lt;b&gt;on&lt;/b&gt;&lt;/p&gt; ${'word '.repeat(200)}</description></item>`);
  const [story] = parseFeed(xml, bbc);
  assert.equal(story.title, 'Haiti\'s vote');
  assert.match(story.summary, /^It’s on word/);
  assert.ok(story.summary.length <= 301 && story.summary.endsWith('word…'));
});

test('drops repeated items and sport', () => {
  const titles = parseFeed(feed(item('One'), item('One'), item('Same page, new guid'), item('Cup final', `${LINKS.bbc}3`, undefined, '<category>Sport</category>'), item('Two', `${LINKS.bbc}4`)), bbc).map((s) => s.title);
  assert.deepEqual(titles, ['One', 'Two']);
});

test('rejects something that is not RSS', () => {
  assert.throws(() => parseFeed('<html></html>', bbc), /not a readable RSS feed/);
});

const unItem = (n, date = 'Tue, 29 Dec 2026 12:00:00 +0000', guid = `https://news.un.org/en/story/2026/12/${n}`) =>
  `<item><title>UN story ${n}</title><link>https://news.un.org/feed/view/en/story/2026/12/${n}</link><description>Text&amp;nbsp;</description><guid isPermaLink="true">${guid}</guid><pubDate>${date}</pubDate></item>`;

test('UN News links go to the canonical page, not the feed’s redirect', () => {
  const [story] = parseFeed(feed(unItem(1)), un);
  assert.deepEqual([story.source, story.title, story.summary], ['un', 'UN story 1', 'Text']);
  assert.equal(story.link, 'https://news.un.org/en/story/2026/12/1');
  const [fallback] = parseFeed(feed(unItem(1, undefined, 'https://evil.example/1')), un);
  assert.equal(fallback.link, 'https://news.un.org/feed/view/en/story/2026/12/1', 'an address elsewhere is never used');
  assert.equal(parseFeed(feed(item('Elsewhere', 'https://shop.un.org/1')), un).length, 0);
});

test('the noon that UN News gives every article is kept as a date, not a time', () => {
  const [dated, timed] = parseFeed(feed(unItem(1), unItem(2, 'Tue, 29 Dec 2026 15:04:00 +0000')), un);
  assert.deepEqual([dated.publishedAt, dated.dateOnly], [Date.parse('2026-12-29T12:00:00Z'), true]);
  assert.equal('dateOnly' in timed, false);
  assert.equal('dateOnly' in parseFeed(feed(item('Noon', LINKS.bbc, 'Tue, 29 Dec 2026 12:00:00 GMT')), bbc)[0], false, 'other publishers mean it');
});

const significant = readFileSync(new URL('./fixtures/usgs-significant.json', import.meta.url), 'utf8');
/** The recorded answer with changes to its first earthquake. */
const changed = (change) => {
  const body = JSON.parse(significant);
  change(body.features[0], body);
  return JSON.stringify(body);
};

test('earthquakes keep the official title, page, time, position and magnitude', () => {
  const [ercis, hokkaido, california] = parseQuakes(significant, usgs);
  assert.match(ercis.id, /^live-[\da-f]{12}$/);
  assert.deepEqual({ ...ercis, id: null, summary: null }, {
    id: null, summary: null, source: 'usgs', title: 'M 5.8 - 34 km ESE of Erciş, Turkey',
    link: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7bn',
    publishedAt: null, occurredAt: 1797716182332, magnitude: 5.8,
    place: { name: '34 km ESE of Erciş, Turkey', lat: 38.91, lng: 43.7259, basis: 'reported' },
    severity: null, severityMatch: null, topic: 'Earthquake', term: null,
  });
  assert.equal(ercis.summary, 'Magnitude 5.8 earthquake: 34 km ESE of Erciş, Turkey. Depth 10 km. The USGS marks this record as reviewed.');
  assert.match(hokkaido.summary, /Depth 79\.7 km/);
  assert.equal(california.magnitude, 3.65);
  assert.match(california.summary, /^Magnitude 3\.7 /, 'rounded as in the USGS title');
  assert.equal(new Set([ercis.id, hokkaido.id, california.id]).size, 3);
});

test('impact figures and alert levels are not repeated, and an unreviewed record says so', () => {
  const [quake] = parseQuakes(changed((f) => { f.properties.status = 'automatic'; }), usgs);
  assert.match(quake.summary, /automatic result.*not been reviewed/);
  assert.doesNotMatch(JSON.stringify(quake), /yellow|felt|killed|662/);
});

test('an earthquake keeps its id when USGS revises it', () => {
  const revised = parseQuakes(changed((f) => { Object.assign(f.properties, { mag: 6, title: 'M 6.0 - Turkey', updated: 1 }); }), usgs);
  assert.equal(revised[0].id, parseQuakes(significant, usgs)[0].id);
  assert.equal(revised[0].magnitude, 6);
});

test('missing details are left out, and zero is a real value', () => {
  const [quake] = parseQuakes(changed((f) => { f.geometry.coordinates = [0, 0]; Object.assign(f.properties, { mag: null, place: null, title: '', status: undefined }); }), usgs);
  assert.deepEqual([quake.place.lat, quake.place.lng, quake.place.name], [0, 0, '0.00, 0.00']);
  assert.deepEqual([quake.magnitude, quake.title, quake.summary], [null, 'Earthquake - 0.00, 0.00', 'Earthquake: 0.00, 0.00. Magnitude not given.']);
});

test('an earthquake without a usable time, position or official page is dropped alone', () => {
  const bad = [
    (f) => { f.properties.time = null; }, (f) => { f.properties.time = '1797716182332'; }, (f) => { f.properties.time = 1e18; },
    (f) => { f.geometry = null; }, (f) => { f.geometry.coordinates = {}; }, (f) => { f.geometry.coordinates = [43.7, null]; }, (f) => { f.geometry.coordinates = [43.7, 91, 10]; }, (f) => { f.geometry.coordinates = [181, 38.9, 10]; },
    (f) => { f.properties.url = 'javascript:alert(1)'; }, (f) => { f.properties.url = 'https://evil.example/earthquakes/eventpage/us7000u7bn'; },
    (f) => { f.properties.url = 'https://earthquake.usgs.gov/earthquakes/eventpage/us1'; }, (f) => { f.properties.url = 'https://earthquake.usgs.gov/'; },
    (f) => { f.id = null; }, (f) => { f.properties = null; }, (f) => { f.properties.type = 'quarry blast'; }, (f) => { f.properties.status = 'deleted'; },
    (f, body) => { body.features[0] = null; }, (f, body) => { body.features[0] = body.features[1]; },
  ];
  for (const change of bad) assert.equal(parseQuakes(changed(change), usgs).length, 2, String(change));
});

test('an empty list is a valid answer, but an unreadable one is not', () => {
  assert.deepEqual(parseQuakes(changed((f, body) => { body.features = []; }), usgs), []);
  const unreadable = ['', '<html></html>', 'null', '{}', '{"type":"FeatureCollection"}', '{"features":[]}',
    changed((f, body) => { body.features = body.features.map(({ id }) => ({ id, properties: { type: 'earthquake' } })); })];
  for (const body of unreadable) assert.throws(() => parseQuakes(body, usgs), /not a readable earthquake feed/, body.slice(0, 40));
});

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('official sources carry a role, and BBC Mundo belongs to the BBC', () => {
  assert.deepEqual(sources.filter((s) => sourceRole(s.id)).map((s) => s.id), ['un', 'usgs', 'eucouncil', 'fcdo', 'ofac']);
  assert.deepEqual([publisherOf('mundo'), publisherOf('bbc'), publisherOf('globalvoices'), publisherOf(undefined)], ['bbc', 'bbc', 'globalvoices', 'bbc']);
});

test('a source in another language says so beside its name', () => {
  assert.deepEqual([sourceLanguage('mundo'), sourceLanguage('bbc'), sourceLanguage('unknown'), sourceLanguage(undefined)], ['es', 'en', 'en', 'en']);
  assert.equal(byline('mundo'), 'BBC Mundo (in Spanish)');
  assert.equal(byline('bbc'), 'BBC News');
  assert.equal(byline('eucouncil'), 'EU Council (EU institution)');
});

test('new sources accept only their own exact origins', () => {
  const good = { mundo: 'https://www.bbc.com/mundo/articles/a', globalvoices: 'https://globalvoices.org/2026/a', eucouncil: 'https://www.consilium.europa.eu/en/press/a', fcdo: 'https://www.gov.uk/government/news/a', ofac: 'https://www.federalregister.gov/documents/a' };
  for (const [id, link] of Object.entries(good)) {
    assert.equal(safeLink(link, id), link);
    const { host, pathname } = new URL(link);
    for (const bad of [
      link.replace('https:', 'http:'),
      link.replace(/(https:..[^/]+)/, '$1.evil.example'),
      `https://sub.${host}${pathname}`,
      `https://${host}:8443${pathname}`,
      'https://europa.eu/a',
      'https://service.gov.uk/a',
    ]) assert.equal(safeLink(bad, id), null, bad);
  }
  assert.equal(safeLink('https://sub.globalvoices.org/path', 'globalvoices'), null);
  assert.equal(safeLink('https://www.gov.uk:8443/test', 'fcdo'), null);
  assert.equal(safeLink('https://m.bbc.com/mundo/articles/a', 'mundo'), null);
  // Older feeds keep trusted subdomains while rejecting custom ports.
  assert.equal(safeLink('https://news.bbc.co.uk/news/1', 'bbc'), 'https://news.bbc.co.uk/news/1');
  assert.equal(safeLink('https://www.dw.com/en/a', 'dw'), 'https://www.dw.com/en/a');
  assert.equal(safeLink('https://www.bbc.co.uk:8443/news/1', 'bbc'), null);
});

test('source notes carry required attribution, EU year, and explicit truncation', () => {
  const [euLong] = parseFeed(feed(item('Decision', 'https://www.consilium.europa.eu/en/press/a', 'Fri, 18 Dec 2026 12:00:00 GMT').replace('Tom &amp; co', 'word '.repeat(100))), eucouncil);
  const [euShort] = parseFeed(feed(item('Brief', 'https://www.consilium.europa.eu/en/press/b', 'Fri, 18 Dec 2026 12:00:00 GMT')), eucouncil);
  assert.equal(euLong.summaryTruncated, true);
  assert.equal('summaryTruncated' in euShort, false);
  assert.match(sourceNote('eucouncil', euLong), /© European Union, 2026\./);
  assert.match(sourceNote('eucouncil', euLong), /shortened.*300 characters.*original meaning preserved/i);
  assert.match(sourceNote('eucouncil', euShort), /© European Union, 2026\./);
  assert.doesNotMatch(sourceNote('eucouncil', euShort), /shortened/i);
  assert.match(sourceNote('eucouncil', { publishedAt: null }), /© European Union\./);
  assert.doesNotMatch(sourceNote('eucouncil', { publishedAt: null }), /202\d/);
  assert.match(sourceNote('globalvoices', { author: 'Jane Doe', summaryTruncated: true }), /Author: Jane Doe\..*Attributed to Global Voices.*Creative Commons Attribution 3\.0 licence \(https:\/\/creativecommons\.org\/licenses\/by\/3\.0\/\).*shortened/i);
  assert.doesNotMatch(sourceNote('globalvoices', {}), /Author:|shortened/i);
  assert.match(sourceNote('globalvoices', {}), /https:\/\/creativecommons\.org\/licenses\/by\/3\.0\//);
  const [gvAuthor] = parseFeed(feed(item('Community report', 'https://globalvoices.org/a', undefined, '<dc:creator>Ana &amp; Leo</dc:creator>')), globalvoices);
  const [gvMulti] = parseFeed(feed(item('Joint report', 'https://globalvoices.org/b', undefined, '<dc:creator>Ana</dc:creator><dc:creator>&lt;b&gt;Leo&lt;/b&gt;</dc:creator>')), globalvoices);
  const [gvObj] = parseFeed(feed(item('Nested report', 'https://globalvoices.org/d', undefined, '<dc:creator><b>Leo</b></dc:creator>')), globalvoices);
  const [gvNone] = parseFeed(feed(item('Plain report', 'https://globalvoices.org/c')), globalvoices);
  assert.equal(gvAuthor.author, 'Ana & Leo');
  assert.equal(gvMulti.author, 'Ana, Leo');
  assert.equal('author' in gvObj, false);
  assert.equal('author' in gvNone, false);
  assert.equal('author' in parseFeed(feed(item('BBC report', LINKS.bbc, undefined, '<dc:creator>Ignored</dc:creator>')), bbc)[0], false);
  assert.match(sourceNote('fcdo', {}), /Open Government Licence v3\.0/);
  assert.match(sourceNote('fcdo', { summaryTruncated: true }), /Open Government Licence v3\.0.*shortened/i);
});

test('Spanish reports go through the same estimates as English ones', () => {
  const title = 'Mueren 40 personas en un ataque en Cuba';
  const [story] = parseFeed(feed(item(title, 'https://www.bbc.com/mundo/articles/a')), mundo);
  const { level, matched } = estimateSeverity(`${title} `);
  assert.deepEqual([story.severity, story.severityMatch, story.topic, story.term, story.place],
    [level, matched, estimateTopic(title), matchTerm(title)?.id ?? null, estimateLocation(title)]);
  assert.equal(story.place.name, 'Cuba');
  assert.equal(story.publishedAt, Date.parse('2026-12-29T20:40:58Z'));
});

test('a feed without clear permission for its summaries gives only headlines and links', () => {
  const [story] = parseFeed(feed(item('Titular', 'https://www.bbc.com/mundo/articles/a')), mundo);
  assert.deepEqual([story.title, story.summary, story.link], ['Titular', '', 'https://www.bbc.com/mundo/articles/a']);
  assert.equal(parseFeed(feed(item('Headline', 'https://globalvoices.org/a')), globalvoices)[0].summary, 'Tom & co');
});

test('US dollars do not place a story in the United States', () => {
  const [story] = parseFeed(feed(item('Ringgit reserves rise by US$7 billion', 'https://globalvoices.org/a')), globalvoices);
  assert.equal(story.title, 'Ringgit reserves rise by US$7 billion');
  assert.equal(story.place, null);
});

test('the Atom feed of the UK Foreign Office is read like RSS', () => {
  const [position, vote, ...rest] = parseFeed(fixture('uk-fcdo.atom'), fcdo);
  assert.equal(rest.length, 0);
  assert.equal(position.title, 'UK Government position on US strikes on Cuba: 29 December');
  assert.equal(position.summary, 'The UK Government has set out its position following US military strikes on Cuba on 28 December.');
  assert.equal(position.link, 'https://www.gov.uk/government/news/uk-government-position-on-us-strikes-on-cuba-29-december');
  assert.equal(position.publishedAt, Date.parse('2026-12-29T21:45:00Z'));
  assert.equal('dateOnly' in position, false);
  assert.notEqual(position.id, vote.id);
});

test('Atom entries survive several links and missing text, and unsafe ones are dropped', () => {
  const entry = (links, rest = '') => `<entry><title type="html">A &amp;amp; B</title>${links}${rest}</entry>`;
  const atom = (...entries) => `<feed xmlns="http://www.w3.org/2005/Atom"><title>F</title>${entries.join('')}</feed>`;
  const own = '<link rel="alternate" type="text/html" href="https://www.gov.uk/a"/>';
  const [story, ...rest] = parseFeed(atom(
    entry(`<link rel="self" href="https://www.gov.uk/a.atom"/>${own}`, '<summary type="html"/><updated>soon</updated>'),
    entry(own), entry('<link href="https://evil.example/a"/>'), entry(''),
  ), fcdo);
  assert.deepEqual([story.title, story.link, story.summary, story.publishedAt, rest.length], ['A & B', 'https://www.gov.uk/a', '', null, 0]);
  assert.deepEqual(parseFeed(atom(), fcdo), []);
});

test('EU Council times are read, and its midnight stands for a day without a time', () => {
  const [guatemala, remarks] = parseFeed(fixture('eu-council.xml'), eucouncil);
  assert.equal(guatemala.title, 'Guatemala: Council upholds restrictive measures for another year');
  assert.equal(guatemala.publishedAt, Date.parse('2026-12-18T13:00:00+01:00'));
  assert.equal('dateOnly' in guatemala, false);
  assert.deepEqual([remarks.publishedAt, remarks.dateOnly], [Date.parse('2026-12-17T12:00:00Z'), true], 'the day in Brussels, not the day before in UTC');
});

test('sanctions notices carry the day of the Federal Register issue, in winter and in summer', () => {
  const winter = parseFeed(fixture('us-federal-register-ofac.xml'), ofac);
  assert.deepEqual(winter.map((s) => [s.publishedAt, s.dateOnly]), [[Date.parse('2026-12-29T12:00:00Z'), true], [Date.parse('2026-12-28T12:00:00Z'), true]]);
  assert.equal(new Set(winter.map((s) => s.id)).size, 2, 'notices often share one title');
  assert.match(winter[0].link, /^https:\/\/www\.federalregister\.gov\/documents\/2026\/12\/29\//);
  const [summer] = parseFeed(feed(item('Notice', 'https://www.federalregister.gov/a', 'Wed, 01 Jul 2026 04:00:00 GMT')), ofac);
  assert.deepEqual([summer.publishedAt, summer.dateOnly], [Date.parse('2026-07-01T12:00:00Z'), true]);
});
