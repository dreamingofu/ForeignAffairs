import test from 'node:test';
import assert from 'node:assert/strict';
import { isFollowing, mountCountryFollow, toggleFollow } from '../src/watch/country.js';

test('following a country changes only its preference and reads current settings', () => {
  let prefs = { countries: [], subjects: ['conflict'], level: 'all', paused: true, desktop: false, extra: 'keep' };
  const settings = {
    readPrefs: () => prefs,
    writePrefs: (next) => { prefs = next; },
  };

  const followed = toggleFollow('india', settings);
  assert.deepEqual(followed, { prefs, following: true, saved: true });
  assert.deepEqual(prefs, { countries: ['india'], subjects: ['conflict'], level: 'all', paused: true, desktop: false, extra: 'keep' });
  prefs = { ...prefs, subjects: ['sanctions'], paused: false };
  assert.equal(isFollowing(prefs, 'india'), true);
  const unfollowed = toggleFollow('india', settings);
  assert.deepEqual(unfollowed, { prefs, following: false, saved: true });
  assert.deepEqual(prefs, { countries: [], subjects: ['sanctions'], level: 'all', paused: false, desktop: false, extra: 'keep' });
});

test('unfollowing one country leaves other followed countries untouched', () => {
  let prefs = { countries: ['india', 'iran'], subjects: [], level: 'high', paused: false, desktop: true };
  assert.equal(toggleFollow('india', {
    readPrefs: () => prefs,
    writePrefs: (next) => { prefs = next; },
  }).saved, true);
  assert.deepEqual(prefs.countries, ['iran']);
});

test('a thrown storage error returns the actual unchanged preferences as a failed write', () => {
  const prefs = { countries: [], subjects: ['conflict'], level: 'high', paused: false, desktop: false };
  let reads = 0;
  assert.deepEqual(toggleFollow('kenya', {
    readPrefs: () => { reads += 1; return prefs; },
    writePrefs() { throw new Error('Storage is unavailable'); },
  }), { prefs, following: false, saved: false });
  assert.equal(reads, 2);
});

test('the country control updates accessibly and follows watchlist changes from other tabs', () => {
  class Element {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.attributes = {};
      this.listeners = {};
      this.isConnected = true;
    }
    append(...children) { this.children.push(...children); }
    addEventListener(name, handler) { this.listeners[name] = handler; }
    insertAdjacentElement(_position, element) { this.control = element; }
    setAttribute(name, value) { this.attributes[name] = value; }
  }

  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  const listeners = {};
  const heading = new Element('h1');
  let prefs = { countries: [], subjects: [], level: 'high', paused: false, desktop: false };
  globalThis.document = { createElement: (tag) => new Element(tag) };
  globalThis.window = { addEventListener: (name, handler) => { listeners[name] = handler; } };

  try {
    mountCountryFollow({ querySelector: () => heading }, { name: 'India', slug: 'india' }, {
      readPrefs: () => prefs,
      writePrefs: (next) => { prefs = next; },
    });
    const [button, link, feedback] = heading.control.children;
    assert.equal(button.textContent, 'Follow');
    assert.equal(button.attributes['aria-pressed'], 'false');
    assert.equal(link.href, './?mode=live#/watchlist');
    assert.equal(link.attributes['aria-label'], 'Manage alerts on the Live world map');

    button.listeners.click();
    assert.equal(button.textContent, 'Following');
    assert.equal(button.attributes['aria-pressed'], 'true');
    assert.equal(feedback.textContent, 'India added to followed countries.');

    prefs = { ...prefs, countries: [] };
    listeners.storage({ key: 'unrelated' });
    assert.equal(button.textContent, 'Following');
    listeners.storage({ key: 'meridian.watch.v1' });
    assert.equal(button.textContent, 'Follow');
    assert.equal(button.attributes['aria-pressed'], 'false');
    prefs = { ...prefs, countries: ['india'] };
    listeners.storage({ key: 'meridian.watch.v1' });
    assert.equal(button.textContent, 'Following');
    prefs = { ...prefs, countries: [] };
    listeners.storage({ key: null });
    assert.equal(button.textContent, 'Follow');
    button.isConnected = false;
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('a denied preference write does not claim to follow and shows a visible error', () => {
  class Element {
    constructor() { this.children = []; this.attributes = {}; this.listeners = {}; this.isConnected = true; }
    append(...children) { this.children.push(...children); }
    addEventListener(name, handler) { this.listeners[name] = handler; }
    insertAdjacentElement(_position, element) { this.control = element; }
    setAttribute(name, value) { this.attributes[name] = value; }
  }

  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  const heading = new Element();
  const prefs = { countries: [], subjects: [], level: 'high', paused: false, desktop: false };
  globalThis.document = { createElement: () => new Element() };
  globalThis.window = { addEventListener() {} };

  try {
    mountCountryFollow({ querySelector: () => heading }, { name: 'Kenya', slug: 'kenya' }, {
      readPrefs: () => prefs,
      writePrefs() {},
    });
    const [button, , feedback] = heading.control.children;
    button.listeners.click();
    assert.equal(button.textContent, 'Follow');
    assert.equal(button.attributes['aria-pressed'], 'false');
    assert.equal(feedback.className, 'country-follow__error');
    assert.match(feedback.textContent, /could not save/i);
    assert.doesNotMatch(feedback.textContent, /added to|removed from/i);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
