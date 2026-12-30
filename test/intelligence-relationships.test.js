import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { evidencePanel } from '../src/intelligence/briefing-view.js';
import { tiesLink, tiesOf } from '../src/intelligence/ties.js';
import { renderIntelligenceDashboard } from '../src/intelligence/view.js';
import { pageLink, parsePage } from '../src/relationships/lib.js';

const NOW = 1_800_000_000_000;
const story = (title, summary = '', rest = {}) => ({ id: 'live-1', source: 'bbc', title, summary, link: 'https://www.bbc.co.uk/news/1', publishedAt: NOW, ...rest });
const named = (title, summary, rest) => tiesOf(story(title, summary, rest)).map((c) => c.slug);
const unescaped = (href) => href.replaceAll('&amp;', '&');
const hrefs = (markup) => [...String(markup).matchAll(/href="(relationships\.html[^"]*)"/g)].map(([, href]) => unescaped(href));

/* ---------- Which countries ---------- */

test('a pair needs exactly two countries in the headline, or two in the whole report', () => {
  assert.deepEqual(named('US strike on Cuba'), ['united-states', 'cuba']);
  assert.deepEqual(named('US strike on Cuba', 'China and Russia criticised the attack.'), ['united-states', 'cuba']);
  assert.deepEqual(named('Cubans tell of anxiety', 'It follows a US strike.'), ['cuba', 'united-states']);
  assert.deepEqual(named('Ceasefire holds for a third day', 'India and Pakistan agreed to it.'), ['india', 'pakistan']);
});

test('a report that names one country leads to that country', () => {
  assert.deepEqual(named('Protests grow in Kenya'), ['kenya']);
  assert.deepEqual(named('EU extends sanctions on Russia'), ['russia'], 'the EU has no country page');
  assert.deepEqual(named('Protests grow in Kenya', 'Uganda and Tanzania are watching.'), ['kenya'], 'no partner is picked from several');
});

test('stories with several countries, or none, get no link', () => {
  for (const [title, summary] of [
    ['India, Pakistan and China meet'],
    ['Leaders meet', 'India, Pakistan and China took part.'],
    ['Oil prices rise'],
    ['Congo rebels advance'], // Two countries share the name.
    ['Storm in Atlanta, Georgia, as governor speaks'],
    ['Wildfire grows in New Mexico'],
  ]) {
    assert.deepEqual(named(title, summary), [], title);
    assert.equal(String(tiesLink(story(title, summary), { id: 'x' })), '', title);
  }
});

test('an estimated place is never enough', () => {
  const place = { name: 'Kyiv, Ukraine', lat: 50.4, lng: 30.5, basis: 'summary' };
  assert.deepEqual(named('Power cuts continue', '', { place }), []);
  assert.deepEqual(named('Russia launches satellite', '', { place }), ['russia']);
});

/* ---------- Links ---------- */

test('addresses are the public ones of the relationship map', () => {
  const [pair] = hrefs(tiesLink(story('US strike on Cuba'), { id: 'x' }));
  assert.equal(pair, pageLink('united-states', 'cuba'));
  const { slug, other } = parsePage(pair.slice(pair.indexOf('?')), directory);
  assert.deepEqual([slug, other], ['united-states', 'cuba']);
  assert.deepEqual(hrefs(tiesLink(story('Protests grow in Kenya'), { id: 'x' })), [pageLink('kenya')]);
});

test('the link names both countries, keeps its id and escapes everything', () => {
  const markup = String(tiesLink(story('US strike on Cuba <img src=x>'), { id: 'a"b' }));
  assert.match(markup, />Explore ties: United States and Cuba</);
  assert.match(markup, /data-id="a&quot;b"/);
  assert.match(markup, /named in this report/i);
  assert.doesNotMatch(markup, /<img|allies|enemies|rivals/);
  assert.match(String(tiesLink(story('Protests grow in Kenya'), { id: 'x' })), />Explore ties: Kenya</);
});

test('a guide asks for pairs only, because its country list already links each country', () => {
  assert.equal(String(tiesLink(story('Protests grow in Kenya'), { id: 'x', pairOnly: true })), '');
  assert.equal(hrefs(tiesLink(story('US strike on Cuba'), { id: 'x', pairOnly: true })).length, 1);
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /live && tiesLink\(e, \{ id: 'guide-ties', pairOnly: true \}\)/);
});

/* ---------- Pages ---------- */

const assessment = { label: 'Single publisher', summary: 'One publisher.', warnings: [], publishers: 1, official: 0, repeated: false, items: [] };

test('the expanded assessment holds one link, with the id of its own panel', () => {
  const panel = (place) => String(evidencePanel(assessment, { story: story('US strike on Cuba'), place, disclosed: new Set() }));
  for (const place of ['lane', 'change']) {
    const markup = panel(place);
    assert.equal(hrefs(markup).length, 1);
    assert.ok(markup.indexOf('relationships.html') > markup.indexOf('</summary>'), 'inside the part that opens');
    assert.match(markup, new RegExp(`<a href="relationships\\.html[^>]*data-id="evidence-${place}-live-1"`));
  }
  assert.equal(hrefs(evidencePanel(assessment, { story: story('Oil prices rise'), place: 'lane', disclosed: new Set() })).length, 0);
});

test('the Global intelligence heading links to the relationship map once, in every mode', () => {
  for (const mode of ['live', 'demo']) {
    const markup = String(renderIntelligenceDashboard({ data: null, mode, now: NOW }));
    assert.deepEqual(hrefs(markup), ['relationships.html'], mode);
    const head = markup.slice(markup.indexOf('<header'), markup.indexOf('</header>'));
    assert.match(head, /<a class="intel-map-link" href="relationships\.html" data-id="relationship-map">Relationship map<\/a>/);
  }
});

test('the news page loads neither the records nor the relationship map at start', () => {
  const seen = new Set();
  const visit = (url) => {
    if (seen.has(url.href) || !url.pathname.endsWith('.js') || !existsSync(url)) return;
    seen.add(url.href);
    for (const [, path] of readFileSync(url, 'utf8').matchAll(/^(?:import|export)\b[^;]*?from '(\.[^']+)'/gm)) visit(new URL(path, url));
  };
  visit(new URL('../src/main.js', import.meta.url));
  assert.ok([...seen].some((href) => href.endsWith('/intelligence/ties.js')));
  assert.deepEqual([...seen].filter((href) => /\/src\/(?:relationships|countries\/deep)\//.test(href)), []);
});
