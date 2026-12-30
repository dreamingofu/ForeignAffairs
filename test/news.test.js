import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed } from '../server/news.js';
import { sources } from '../src/data/sources.js';

const [bbc, aljazeera] = sources;
const LINKS = { bbc: 'https://www.bbc.co.uk/news/1', aljazeera: 'https://www.aljazeera.com/news/1' };
const item = (title, link = LINKS.bbc, date = 'Tue, 29 Dec 2026 20:40:58 GMT', extra = '') =>
  `<item><title><![CDATA[${title}]]></title><description>Tom &amp; co</description><link>${link}</link><guid>${title}</guid><pubDate>${date}</pubDate>${extra}</item>`;
const feed = (...items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title>${items.join('')}</channel></rss>`;

test('every source is a distinct publisher with an https feed', () => {
  assert.ok(sources.length >= 3);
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
