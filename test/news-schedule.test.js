import test from 'node:test';
import assert from 'node:assert/strict';
import { afterFailure, afterSuccess } from '../server/schedule.js';

const NOW = Date.parse('2026-12-29T12:00:00Z');
const http = (ms) => new Date(ms).toUTCString();
const success = (headers, { sentAt = NOW, receivedAt = NOW } = {}) => afterSuccess(headers, { sentAt, receivedAt }) / 1000;
const failure = (failures, headers = {}) => afterFailure(failures, headers, NOW) / 1000;

test('a feed is asked again when its HTTP freshness ends', () => {
  assert.equal(success({ 'cache-control': 'max-age=40' }), 40);
  assert.equal(success({ 'cache-control': 'private, Max-Age="33"' }), 33);
  assert.equal(success({ 'cache-control': 'public, s-maxage=200, max-age=40' }), 40, 's-maxage is for shared caches');
  assert.equal(success({ 'cache-control': 'max-age=40', expires: http(NOW + 200e3), date: http(NOW) }), 40, 'max-age outranks Expires');
  assert.equal(success({ expires: http(NOW + 90e3), date: http(NOW) }), 90);
  assert.equal(success({ expires: http(NOW + 90e3) }), 90);
});

test('time already spent in a cache or in transit counts', () => {
  assert.equal(success({ 'cache-control': 'max-age=300', age: '100' }), 200);
  assert.equal(success({ 'cache-control': 'max-age=300', date: http(NOW - 120e3) }), 180);
  assert.equal(success({ 'cache-control': 'max-age=300', age: '100', date: http(NOW - 120e3) }), 180, 'the larger age wins');
  assert.equal(success({ 'cache-control': 'max-age=300', age: '100' }, { sentAt: NOW - 5e3 }), 195);
  assert.equal(success({ 'cache-control': 'max-age=300', age: 'old', date: 'yesterday' }), 300);
  assert.equal(success({ 'cache-control': 'max-age=300', date: http(NOW + 60e3) }), 300, 'a date ahead of this clock adds nothing');
});

test('waits stay between 15 seconds and five minutes, or one minute without a hint', () => {
  for (const headers of [{ 'cache-control': 'max-age=4' }, { 'cache-control': 'no-cache' }, { 'cache-control': 'no-store, max-age=60' },
    { expires: '0' }, { expires: http(NOW - 60e3), date: http(NOW) }, { 'cache-control': 'max-age=300', age: '900' }]) {
    assert.equal(success(headers), 15, JSON.stringify(headers));
  }
  assert.equal(success({ 'cache-control': 'max-age=31536000' }), 300);
  assert.equal(success({}), 60);
  assert.equal(success({ 'cache-control': 'public' }), 60);
});

test('failures back off from 15 seconds to five minutes', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 5000].map((n) => failure(n)), [15, 30, 60, 120, 240, 300, 300]);
});

test('Retry-After can lengthen a wait but not shorten it', () => {
  assert.equal(failure(1, { 'retry-after': '120' }), 120);
  assert.equal(failure(4, { 'retry-after': '1' }), 120);
  assert.equal(failure(1, { 'retry-after': '1200' }), 1200, 'longer than the usual maximum');
  assert.equal(failure(1, { 'retry-after': http(NOW + 90e3) }), 90);
  assert.equal(failure(1, { 'retry-after': http(NOW + 90e3), date: http(NOW + 30e3) }), 60, 'measured on the publisher’s own clock');
  assert.equal(failure(1, { 'retry-after': http(NOW - 90e3) }), 15);
  assert.equal(failure(1, { 'retry-after': 'soon' }), 15);
  assert.equal(failure(1, { 'retry-after': '99999999999' }), 24 * 3600, 'one day at most');
});
