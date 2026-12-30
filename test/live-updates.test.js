import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveUpdates } from '../src/lib/live-updates.js';

const flush = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); };

/** A page with a hand-driven clock, stream and server. Requests stay open until the test answers them. */
function setup({ supported = true, answer = true } = {}) {
  let clock = 0;
  let ids = 0;
  const timers = new Map();
  const streams = [];
  const requests = [];
  const connections = [];
  class Stream {
    constructor(url) { this.url = url; this.readyState = 0; streams.push(this); }
    close() { this.readyState = 2; }
    open() { this.readyState = 1; this.onopen?.({}); }
    message(data = '{}') { this.onmessage?.({ data }); }
    drop() { this.readyState = 0; this.onerror?.({}); }
    fail() { this.readyState = 2; this.onerror?.({}); }
  }
  const updates = createLiveUpdates({
    url: '/api/news/stream',
    load: () => new Promise((resolve, reject) => { requests.push({ at: clock, resolve, reject }); if (answer) resolve(); }),
    onConnection: () => connections.push(updates.connection),
    EventSource: supported ? Stream : undefined,
    setTimeout: (run, delay) => { ids += 1; timers.set(ids, { run, at: clock + delay }); return ids; },
    clearTimeout: (id) => timers.delete(id),
  });
  return {
    updates, streams, requests, connections, timers,
    live: () => streams.filter((s) => s.readyState !== 2),
    async advance(ms) {
      const end = clock + ms;
      for (;;) {
        await flush();
        const [id, timer] = [...timers].sort((a, b) => a[1].at - b[1].at)[0] ?? [];
        if (!timer || timer.at > end) break;
        clock = timer.at;
        timers.delete(id);
        timer.run();
      }
      clock = end;
      await flush();
    },
  };
}

const MINUTE = 60e3;

test('starting loads at once and opens one stream, however often it is asked', async () => {
  const page = setup();
  page.updates.set(true);
  page.updates.set(true);
  await flush();
  assert.equal(page.requests.length, 1);
  assert.deepEqual(page.streams.map((s) => s.url), ['/api/news/stream']);
});

test('the opened stream is followed by one load, so nothing published in between is missed', async () => {
  const page = setup();
  page.updates.set(true);
  await page.advance(100);
  page.streams[0].open();
  page.streams[0].message();
  await page.advance(1000);
  assert.equal(page.requests.length, 2);
  assert.equal(page.updates.connection, 'push');
});

test('a burst of messages leads to one prompt load', async () => {
  const page = setup();
  page.updates.set(true);
  page.streams[0].open();
  await page.advance(1000);
  const before = page.requests.length;
  for (let i = 0; i < 4; i += 1) { page.streams[0].message('not json'); await page.advance(50); }
  await page.advance(400);
  assert.equal(page.requests.length, before + 1);
});

test('messages during a load lead to exactly one more, after it', async () => {
  const page = setup({ answer: false });
  page.updates.set(true);
  page.streams[0].open();
  page.streams[0].message();
  page.streams[0].message();
  await page.advance(2000);
  assert.equal(page.requests.length, 1, 'requests never overlap');
  page.requests[0].resolve();
  await flush();
  assert.equal(page.requests.length, 2);
  page.requests[1].resolve();
  await page.advance(2000);
  assert.equal(page.requests.length, 2);
});

test('stopping closes the stream, leaves no timer and ignores late events', async () => {
  const page = setup({ answer: false });
  page.updates.set(true);
  const [stream] = page.streams;
  stream.open();
  stream.message();
  page.updates.set(false);
  page.requests[0].resolve();
  await flush();
  stream.message();
  stream.fail();
  await page.advance(30 * MINUTE);
  assert.equal(page.live().length, 0);
  assert.equal(page.timers.size, 0);
  assert.equal(page.requests.length, 1);
});

test('stopping during a burst cancels its load', async () => {
  const page = setup();
  page.updates.set(true);
  page.streams[0].open();
  await page.advance(1000);
  const before = page.requests.length;
  page.streams[0].message();
  page.updates.set(false);
  await page.advance(10 * MINUTE);
  assert.equal(page.requests.length, before);
  assert.equal(page.timers.size, 0);
});

test('resuming loads at once on a single new stream', async () => {
  const page = setup();
  page.updates.set(true);
  page.streams[0].open();
  await page.advance(1000);
  page.updates.set(false);
  const before = page.requests.length;
  page.updates.set(true);
  await flush();
  assert.equal(page.requests.length, before + 1);
  assert.equal(page.live().length, 1);
});

test('resuming while an old request is still open loads again after it', async () => {
  const page = setup({ answer: false });
  page.updates.set(true);
  page.updates.set(false);
  page.updates.set(true);
  page.requests[0].resolve();
  await flush();
  assert.equal(page.requests.length, 2);
});

test('without stream support the page checks every minute', async () => {
  const page = setup({ supported: false });
  page.updates.set(true);
  assert.equal(page.updates.connection, 'polling');
  await page.advance(3 * MINUTE + 1000);
  assert.equal(page.requests.length, 4);
  assert.equal(page.timers.size, 1);
});

test('a brief drop recovers with a load and never claims to be polling', async () => {
  const page = setup();
  page.updates.set(true);
  page.streams[0].open();
  await page.advance(1000);
  const before = page.requests.length;
  page.streams[0].drop();
  await page.advance(3000);
  page.streams[0].open();
  await page.advance(1000);
  assert.equal(page.requests.length, before + 1);
  assert.equal(page.streams.length, 1, 'the browser reconnects by itself');
  assert.deepEqual(page.connections, ['push']);
});

test('a longer outage falls back to polling even while the browser keeps retrying, then recovers', async () => {
  const page = setup();
  page.updates.set(true);
  page.streams[0].open();
  await page.advance(1000);
  const before = page.requests.length;
  for (let i = 0; i < 40; i += 1) { page.streams[0].drop(); await page.advance(3000); }
  assert.equal(page.updates.connection, 'polling');
  assert.equal(page.requests.length, before + 2, 'one check soon after the drop, then one a minute');
  assert.equal(page.streams.length, 1);
  page.streams[0].open();
  await page.advance(1000);
  assert.equal(page.updates.connection, 'push');
  assert.equal(page.requests.length, before + 3);
  await page.advance(2 * MINUTE);
  assert.equal(page.requests.length, before + 3, 'polling has stopped');
});

test('a refused stream is opened again by the page, one at a time', async () => {
  const page = setup();
  page.updates.set(true);
  page.streams[0].fail();
  await page.advance(6000);
  assert.equal(page.streams.length, 2);
  page.streams[1].fail();
  await page.advance(MINUTE);
  assert.equal(page.streams.length, 3);
  assert.equal(page.live().length, 1);
  page.streams[2].open();
  await page.advance(1000);
  assert.equal(page.updates.connection, 'push');
});

test('a stream that never answers does not hold up the news', async () => {
  const page = setup();
  page.updates.set(true);
  await page.advance(2 * MINUTE);
  assert.equal(page.updates.connection, 'polling');
  assert.ok(page.requests.length >= 3);
  assert.equal(page.streams.length, 1);
});

test('returning online reconnects and loads without waiting', async () => {
  const page = setup();
  page.updates.retry();
  assert.equal(page.streams.length, 0, 'nothing happens outside Live');
  page.updates.set(true);
  page.streams[0].fail();
  await page.advance(6000);
  page.streams[1].fail();
  const before = page.requests.length;
  page.updates.retry();
  await flush();
  assert.equal(page.requests.length, before + 1);
  assert.equal(page.live().length, 1);
});

test('an open but silent stream is backed by a slow check', async () => {
  const page = setup();
  page.updates.set(true);
  page.streams[0].open();
  await page.advance(1000);
  const before = page.requests.length;
  await page.advance(5 * MINUTE);
  assert.equal(page.requests.length, before + 1);
});

test('a manual refresh loads at once, waits for fresh data and works outside Live', async () => {
  const page = setup({ answer: false });
  let done = false;
  page.updates.refresh().then(() => { done = true; });
  assert.equal(page.requests.length, 1);
  page.updates.refresh();
  page.requests[0].resolve();
  await flush();
  assert.equal(done, false, 'the second request has newer data');
  page.requests[1].resolve();
  await flush();
  assert.equal(done, true);
  assert.equal(page.streams.length, 0);
  assert.equal(page.timers.size, 0);
});

test('a load that throws does not stop later ones', async () => {
  const page = setup({ answer: false });
  page.updates.set(true);
  page.requests[0].reject(new Error('offline'));
  await flush();
  page.streams[0].open();
  await page.advance(1000);
  assert.equal(page.requests.length, 2);
});
