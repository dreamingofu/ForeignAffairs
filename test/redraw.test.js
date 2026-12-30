import test from 'node:test';
import assert from 'node:assert/strict';
import { findAgain, sameMarkup, scrollShift } from '../src/lib/redraw.js';
import { liveMessage } from '../src/lib/live-message.js';

const control = (tagName, attributes = {}) => ({ tagName, getAttribute: (name) => attributes[name] ?? null });

/* ---------- Redrawing ---------- */

test('a passing minute is not a change, but new wording is', () => {
  const row = (title, ago, at = 1) => `<h3>${title}</h3><time data-time="${at}">${ago}</time>`;
  assert.ok(sameMarkup(row('A', '5m ago'), row('A', '6m ago')));
  assert.ok(!sameMarkup(row('A', '5m ago'), row('B', '5m ago')));
  assert.ok(!sameMarkup(row('A', '5m ago', 1), row('A', '5m ago', 2)));
  assert.ok(!sameMarkup(undefined, ''));
});

test('focus returns to the same control after a redraw, wherever it moved', () => {
  const old = control('A', { href: '#/story/live-2' });
  const next = [control('BUTTON', { 'data-action': 'refresh' }), control('A', { href: '#/story/live-9' }), control('A', { href: '#/story/live-2' })];
  assert.equal(findAgain([old], old, next), next[2]);
  assert.equal(findAgain([old], old, next.slice(0, 2)), null, 'a story that left the list has no stand-in');
});

test('controls that repeat are told apart by order', () => {
  const twice = () => [control('A', { href: '#/story/live-1' }), control('A', { href: '#/story/live-1' })];
  const [before, after] = [twice(), twice()];
  assert.equal(findAgain(before, before[1], after), after[1]);
  const save = (id) => control('BUTTON', { 'data-action': 'save', 'data-id': id });
  const buttons = [save('a'), save('b')];
  assert.equal(findAgain([save('x')], buttons[1], buttons), buttons[1]);
});

test('the first story still listed keeps its place on screen', () => {
  const before = [{ key: 'gone', top: 10 }, { key: 'b', top: 200 }];
  assert.equal(scrollShift(before, new Map([['b', 320]])), 120);
  assert.equal(scrollShift(before, new Map([['z', 5]])), null);
});

/* ---------- Status wording ---------- */

const ok = { fetchedAt: Date.parse('2026-12-29T20:00:00Z'), error: null };
const down = { fetchedAt: null, error: 'x' };
const say = (live, connection = 'push') => liveMessage({ sources: [], error: null, ...live }, connection);

test('says how new headlines arrive, only when that is known', () => {
  assert.match(say({ sources: [ok] }), /^Updated .*\. New headlines appear automatically\.$/);
  assert.match(say({ sources: [ok] }, 'polling'), /checks every minute/);
  assert.doesNotMatch(say({ sources: [ok] }, 'connecting'), /automatically|minute/);
  for (const connection of ['push', 'polling', 'connecting']) assert.doesNotMatch(say({ sources: [ok] }, connection), /5 minutes/);
});

test('says plainly what failed', () => {
  assert.equal(say({}), 'Loading headlines…');
  assert.match(say({ sources: [ok, down] }), /^1 of 2 publishers’ feeds could not be refreshed/);
  assert.match(say({ sources: [down, down] }), /None of the publishers/);
  assert.match(say({ sources: [ok], error: 'x' }), /Meridian server.*last headlines received/);
  const lost = say({ error: 'x' });
  assert.match(lost, /Meridian server/);
  assert.doesNotMatch(lost, /last headlines/);
  assert.doesNotMatch(say({ sources: [ok], error: 'x' }), /appear automatically/, 'an unreachable server delivers nothing');
});
