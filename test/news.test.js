import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewsService, FEED_URL, parseFeed } from '../server/news.js';

const item = (title, link = 'https://www.bbc.co.uk/news/1', date = 'Tue, 29 Dec 2026 20:40:58 GMT') =>
  `<item><title><![CDATA[${title}]]></title><description>Tom &amp; co</description><link>${link}</link><guid>${title}</guid><pubDate>${date}</pubDate></item>`;
const feed = (...items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>BBC</title>${items.join('')}</channel></rss>`;
const reply = (body, status = 200) => new Response(body, { status });

test('parses feed items, keeping dates honest', () => {
  const [a, b] = parseFeed(feed(item('Flood in Kenya'), item('Undated', undefined, 'nonsense')));
  assert.equal(a.title, 'Flood in Kenya');
  assert.equal(a.summary, 'Tom & co');
  assert.equal(a.publishedAt, Date.parse('2026-12-29T20:40:58Z'));
  assert.equal(a.place.name, 'Kenya');
  assert.equal(a.severity, 'medium');
  assert.equal(b.publishedAt, null);
  assert.equal(b.place, null);
});

test('handles a single-item feed and drops links that are not BBC https', () => {
  assert.equal(parseFeed(feed(item('One'))).length, 1);
  assert.equal(parseFeed(feed(item('Bad', 'javascript:alert(1)'), item('Other', 'https://evil.example/bbc.co.uk'))).length, 0);
});

test('rejects something that is not RSS', () => {
  assert.throws(() => parseFeed('<html></html>'), /not a readable RSS feed/);
});

test('caches for five minutes and shares concurrent requests', async () => {
  let time = 0;
  const urls = [];
  const service = createNewsService({ now: () => time, fetch: async (url) => (urls.push(url), reply(feed(item('One')))) });
  await Promise.all([service.get(), service.get()]);
  time = 299e3;
  const cached = await service.get();
  assert.deepEqual(urls, [FEED_URL]);
  assert.equal(cached.body.fetchedAt, 0);
  time = 301e3;
  await service.get();
  assert.equal(urls.length, 2);
});

test('an outage serves the old copy marked stale, with its original time', async () => {
  let time = 0;
  let up = true;
  let calls = 0;
  const service = createNewsService({ now: () => time, fetch: async () => (calls++, up ? reply(feed(item('One'))) : reply('', 503)) });
  await service.get();
  up = false;
  time = 400e3;
  const { status, body } = await service.get();
  assert.equal(status, 200);
  assert.equal(body.stale, true);
  assert.equal(body.fetchedAt, 0);
  assert.match(body.error, /503/);
  await service.get();
  assert.equal(calls, 2, 'does not hammer a failing feed');
});

test('an outage with no cache is an error, not invented news', async () => {
  const service = createNewsService({ fetch: async () => { throw new Error('offline'); } });
  const { status, body } = await service.get();
  assert.equal(status, 502);
  assert.deepEqual(body.items, []);
  assert.match(body.error, /offline/);
});
