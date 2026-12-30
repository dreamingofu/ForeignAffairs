import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { archiveView, contextView } from '../src/context/view.js';
import { currentSection, jumpBar, jumpItems, returnPoint } from '../src/context/jumps.js';

const { profiles } = JSON.parse(readFileSync(new URL('../public/data/country-profiles.json', import.meta.url)));
const story = (title, rest = {}) => ({ id: 'live-1', source: 'bbc', title, summary: '', topic: 'Security', term: null, ...rest });
const keys = (markup) => [...String(markup).matchAll(/data-section="(\w+)"/g)].map(([, key]) => key);

test('each background section is marked, in reading order', () => {
  assert.deepEqual(keys(contextView(story('US strike on Cuba'), directory)), ['countries', 'history', 'money', 'sources']);
  assert.deepEqual(keys(contextView(story('Kenya and Uganda sign deal'), directory)), ['countries', 'sources']);
  assert.deepEqual(keys(contextView(story('Astronauts finish spacewalk'), directory)), ['countries', 'sources']);
});

test('archived facts add history and money for countries without researched pages', () => {
  const found = keys(archiveView(story('Ukraine reports Russian missile attack'), profiles, directory));
  assert.deepEqual(found, ['history', 'money']);
  assert.ok(keys(archiveView(story('Kenya and Uganda sign deal'), profiles, directory)).includes('money'));
});

test('marked headings can take focus, so keyboard readers continue from the section', () => {
  const text = String(contextView(story('US strike on Cuba'), directory)) + archiveView(story('US strike on Cuba'), profiles, directory);
  for (const [tag] of text.matchAll(/<[^>]*data-section[^>]*>/g)) assert.match(tag, /tabindex="-1"/);
});

test('a section is offered when present, held while loading and left out when absent', () => {
  const state = (items) => items.map((i) => [i.key, i.ready]);
  assert.deepEqual(state(jumpItems(['story'], true)), [['story', true], ['countries', false], ['history', false], ['money', false], ['sources', false]]);
  assert.deepEqual(state(jumpItems(['story', 'countries', 'money', 'history', 'money', 'sources'], false)).map(([k]) => k), ['story', 'countries', 'history', 'money', 'sources']);
  assert.deepEqual(state(jumpItems(['story', 'countries', 'sources'], false)), [['story', true], ['countries', true], ['sources', true]]);
  assert.deepEqual(jumpItems(['story'], false), [], 'one section needs no navigation');
});

test('the bar marks the current section and keeps loading ones out of reach', () => {
  const text = String(jumpBar(jumpItems(['story', 'countries'], true), 'countries'));
  assert.equal(text.match(/aria-current/g).length, 1);
  assert.match(text, /data-jump="countries"[^>]*aria-current="true"/);
  assert.match(text, /data-jump="money"[^>]*disabled/);
  assert.doesNotMatch(text, /href=/, 'jumping must not touch the route');
});

test('the current section is the last one passed', () => {
  const marks = [{ key: 'story', top: 0 }, { key: 'countries', top: 1300 }, { key: 'history', top: 1650 }, { key: 'sources', top: 3800 }];
  assert.equal(currentSection(marks, { top: 0, end: 3400 }), 'story');
  assert.equal(currentSection(marks, { top: 1300, end: 3400 }), 'countries');
  assert.equal(currentSection(marks, { top: 3000, end: 3400 }), 'history');
  assert.equal(currentSection(marks, { top: 3400, end: 3400 }), 'sources', 'the last section counts at the end, though it cannot reach the top');
  assert.equal(currentSection(marks, { top: 0, end: 0 }), 'story', 'a guide that does not scroll starts at the story');
});

test('returning leads to where the reader was, not to an earlier jump', () => {
  assert.equal(returnPoint(null, 420), 420);
  assert.equal(returnPoint({ from: 420, to: 1300 }, 1300), 420, 'several jumps in a row keep the reading place');
  assert.equal(returnPoint({ from: 420, to: 1300 }, 1800), 1800, 'reading on from a jump sets a new place');
});
