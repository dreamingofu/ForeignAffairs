import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyBriefing } from '../src/watch/briefing.js';
import { renderDaily } from '../src/watch/daily-view.js';

const NOW = Date.parse('2026-12-29T20:00:00Z');
const HOUR = 3600e3;
const item = (id, title, {
  source = 'bbc',
  publishedAt = NOW - HOUR,
  occurredAt,
  dateOnly = false,
  stale = false,
  archived = false,
  topic = 'Society',
  severity = 'low',
  place = null,
  summary = '',
  link = `https://example.com/${id}`,
} = {}) => ({
  id, source, title, publishedAt, ...(occurredAt !== undefined && { occurredAt }),
  dateOnly, stale, ...(archived && { archived }), topic, severity, place, summary, link,
});

test('daily briefing groups live and archive matches, keeps only the rolling window and caps the view', () => {
  const current = [
    item('live-1', 'India approves new sanctions', { severity: 'high', topic: 'Trade', place: { name: 'India', lat: 20.5, lng: 78.9 } }),
    item('live-2', 'India flood closes roads', { publishedAt: NOW - 2 * HOUR, severity: 'medium', topic: 'Climate', place: { name: 'India', lat: 20.5, lng: 78.9 } }),
  ];
  const archiveItems = [
    item('live-3', 'India and Japan hold sanctions talks', { publishedAt: NOW - 3 * HOUR, severity: 'high', topic: 'Trade', archived: true, place: { name: 'India', lat: 20.5, lng: 78.9 } }),
    item('live-4', 'Future India strike', { publishedAt: NOW + 1000, severity: 'high', place: { name: 'India', lat: 20.5, lng: 78.9 } }),
    item('demo-1', 'Demo India story', { publishedAt: NOW - HOUR, place: { name: 'India', lat: 20.5, lng: 78.9 } }),
  ];
  const prefs = { countries: ['india'], subjects: [], level: 'all', paused: true, desktop: false };
  const result = dailyBriefing({ items: current, archiveItems }, prefs, NOW);

  assert.equal(result.total, 3);
  assert.equal(result.high, 2);
  assert.equal(result.publishers, 1);
  assert.equal(result.rows.length, 3);
  assert.ok(result.rows.every((row) => row.reasons.includes('India')));
  assert.ok(result.rows.every((row) => !row.story.title.includes('Future')));
  assert.equal(dailyBriefing(
    { items: current, archiveItems },
    { ...prefs, level: 'high', paused: true },
    NOW,
  ).total, result.total, 'level and pause settings do not filter the briefing');
});

test('daily briefing rejects stale, undated, date-only, future and 24-hour-old reports', () => {
  const bad = [
    item('live-a', 'India stale', { stale: true }),
    item('live-b', 'India undated', { publishedAt: null }),
    item('live-c', 'India date only', { dateOnly: true }),
    item('live-d', 'India future', { publishedAt: NOW + 1 }),
    item('live-e', 'India old', { publishedAt: NOW - 24 * HOUR - 1 }),
  ];
  const ok = item('live-f', 'India happened now', { publishedAt: null, occurredAt: NOW - 30 * 60e3, place: { name: 'India', lat: 20.5, lng: 78.9 } });

  const result = dailyBriefing([...bad, ok], { countries: ['india'], subjects: [] }, NOW);
  assert.equal(result.total, 1);
  assert.deepEqual(result.rows.map((row) => row.story.id), ['live-f']);
});

test('daily briefing stops at six ranked rows while preserving distinct totals and publisher counts', () => {
  const items = Array.from({ length: 8 }, (_, i) => item(
    `live-${i + 20}`,
    `India report ${i}`,
    {
      source: i % 2 ? 'dw' : 'bbc',
      publishedAt: NOW - (i + 1) * 10 * 60e3,
      severity: i < 3 ? 'high' : i < 5 ? 'medium' : 'low',
      place: { name: 'India', lat: 20.5, lng: 78.9 },
    },
  ));
  const result = dailyBriefing(items, { countries: ['india'], subjects: [] }, NOW);
  assert.equal(result.rows.length, 6);
  assert.equal(result.total, 8);
  assert.equal(result.high, 3);
  assert.equal(result.publishers, 2);
  assert.equal(new Set(result.rows.map((row) => row.story.id)).size, 6);
});

test('daily view has useful states and escapes titles, links and source text', () => {
  const empty = String(renderDaily({ items: [], prefs: { countries: [], subjects: [] }, now: NOW, loaded: true }));
  assert.match(empty, /Pick countries or subjects under Manage/);

  const loading = String(renderDaily({ items: [], prefs: { countries: ['india'], subjects: [] }, now: NOW, loaded: false }));
  assert.match(loading, /Loading Daily briefing/);

  const markup = String(renderDaily({
    items: { items: [], archiveItems: [item('live-x', '<img src=x> India talks', { place: { name: 'India', lat: 20.5, lng: 78.9 } })] },
    prefs: { countries: ['india'], subjects: [] },
    now: NOW,
    loaded: true,
  }));
  assert.doesNotMatch(markup, /<img/);
  assert.match(markup, /&lt;img src=x&gt;/);
  assert.match(markup, /data-watch-open-story="live-x"/);
  assert.match(markup, /watch-daily/);
  assert.match(markup, /Last 24 hours/);
  assert.match(markup, /Previously collected/);
  assert.match(markup, /Low severity \(estimated\)/);
  assert.doesNotMatch(markup, /independent publisher/i);
  assert.doesNotMatch(markup, /BBC News · 1/);
});

test('Daily briefing distinguishes named news reporting from official accounts', () => {
  const markup = String(renderDaily({
    items: [
      item('live-news', 'India opens major new rail line', { source: 'bbc', place: { name: 'India', lat: 20.5, lng: 78.9 } }),
      item('live-official', 'India government issues rail safety notice', { source: 'un', place: { name: 'India', lat: 20.5, lng: 78.9 } }),
    ],
    prefs: { countries: ['india'], subjects: [] },
    now: NOW,
  }));
  assert.match(markup, /BBC News/);
  assert.match(markup, /Official account/);
  assert.match(markup, /UN News \(UN institution\)/);
  assert.doesNotMatch(markup, /independent publisher/i);
  assert.doesNotMatch(markup, /BBC News · 1/);
  assert.equal(dailyBriefing([
    item('live-reporting', 'India reports rail opening', { source: 'bbc' }),
    item('live-official-2', 'India government issues separate rail notice', { source: 'un' }),
  ], { countries: ['india'], subjects: [] }, NOW).publishers, 1);
});
