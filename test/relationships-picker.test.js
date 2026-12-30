import test from 'node:test';
import assert from 'node:assert/strict';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { pageLink, parsePage } from '../src/relationships/lib.js';
import { isOldest, optionList, optionsFor, pickAddress, pickerView, step, withOrder } from '../src/relationships/picker.js';

test('an empty box offers all 200 places, and typing also finds other names', () => {
  assert.equal(optionsFor(directory, ' ').length, 200);
  assert.equal(optionsFor(directory, 'usa')[0].slug, 'united-states');
  assert.equal(optionsFor(directory, 'ukr')[0].slug, 'ukraine');
  assert.deepEqual(optionsFor(directory, 'atlantis'), []);
});

test('the country on the other side is listed but cannot be chosen again', () => {
  const options = optionsFor(directory, 'cuba', 'cuba');
  assert.deepEqual(options.map((o) => o.taken), [true]);
  assert.equal(step(options, -1, 'ArrowDown'), -1);
  assert.match(String(optionList('first', options, -1, 'cuba')), /aria-disabled="true"[\s\S]*Already chosen/);
});

test('arrow keys skip the taken country and go round, and page keys jump', () => {
  const options = [0, 1, 2, 3].map((n) => ({ slug: `s${n}`, taken: n === 1 }));
  assert.equal(step(options, -1, 'ArrowDown'), 0);
  assert.equal(step(options, 0, 'ArrowDown'), 2);
  assert.equal(step(options, 3, 'ArrowDown'), 0);
  assert.equal(step(options, 2, 'ArrowUp'), 0);
  assert.equal(step(options, 0, 'ArrowUp'), 3);
  const all = optionsFor(directory, '');
  assert.equal(step(all, 0, 'PageDown'), 8);
  assert.equal(step(all, 198, 'PageDown'), 199);
  assert.equal(step(all, 3, 'PageUp'), 0);
});

test('either side can change, for any pair, and filters stay', () => {
  const page = { slug: 'cuba', other: 'iran', types: ['money'] };
  assert.equal(pickAddress(page, 'first', 'kenya'), pageLink('kenya', 'iran', ['money']));
  assert.equal(pickAddress(page, 'second', 'tuvalu'), pageLink('cuba', 'tuvalu', ['money']));
  assert.equal(pickAddress({ slug: '', other: '', types: [] }, 'first', 'kenya'), pageLink('kenya'));
  assert.equal(pickAddress(page, 'first', 'iran'), pageLink('iran', '', ['money']), 'never the same country twice');
});

test('the reading order is part of the address, and other pages ignore it', () => {
  const address = withOrder(pageLink('cuba', 'iran', ['money']), true);
  assert.equal(address, 'relationships.html?country=cuba&with=iran&type=money&order=oldest');
  assert.ok(isOldest(address.split('html')[1]));
  assert.ok(!isOldest('?country=cuba'));
  assert.deepEqual(parsePage(address.split('html')[1], directory).types, ['money']);
  assert.equal(withOrder(address, true), address);
  assert.equal(withOrder('relationships.html', true), 'relationships.html');
  assert.equal(withOrder(address, false), pageLink('cuba', 'iran', ['money']));
});

test('both boxes are labelled comboboxes with their own list, and text is escaped', () => {
  const view = String(pickerView());
  for (const side of ['first', 'second']) {
    assert.match(view, new RegExp(`<label for="pick-${side}"`));
    assert.match(view, new RegExp(`id="pick-${side}"[^>]*role="combobox"[^>]*aria-controls="options-${side}"`));
    assert.match(view, new RegExp(`id="options-${side}" role="listbox"`));
  }
  const none = String(optionList('first', [], -1, '<img src=x>'));
  assert.ok(none.includes('&lt;img src=x&gt;') && !none.includes('<img'));
  const list = String(optionList('second', optionsFor(directory, 'ukraine'), 0, 'ukraine'));
  assert.match(list, /id="second-0" role="option" aria-selected="true" data-slug="ukraine"/);
});
