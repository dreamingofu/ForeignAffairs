// Plain, escaped, size-bounded Web Push payload builders. Never logs notification content.
import { sourceName } from '../src/data/sources.js';

export const MAX_PAYLOAD_BYTES = 1800; // Comfortably below the 4KB Web Push encrypted limit.

const LEVEL_LABELS = {
  high: 'High (estimated)',
  medium: 'Medium (estimated)',
  low: 'Low (estimated)',
};

const STORY_ID = /^live-[a-zA-Z0-9_-]+$/;

function sanitize(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function trimToBytes(text, maxBytes) {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text;
  const chars = [...text];
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const candidate = `${chars.slice(0, mid).join('')}…`;
    if (Buffer.byteLength(candidate, 'utf8') <= maxBytes) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? `${chars.slice(0, lo).join('')}…` : '';
}

function clampPayload(payload) {
  const out = {
    kind: payload.kind === 'daily' ? 'daily' : 'breaking',
    title: sanitize(payload.title),
    body: sanitize(payload.body),
    tag: sanitize(payload.tag),
    url: sanitize(payload.url),
  };
  if (Buffer.byteLength(JSON.stringify(out), 'utf8') <= MAX_PAYLOAD_BYTES) return out;

  // Shrink body first, then title, keeping tag/url/kind intact.
  const baseBytes = Buffer.byteLength(JSON.stringify({ ...out, body: '' }), 'utf8');
  if (baseBytes < MAX_PAYLOAD_BYTES) {
    out.body = trimToBytes(out.body, Math.max(0, MAX_PAYLOAD_BYTES - baseBytes - 4));
  } else {
    out.body = '';
    const titleBase = Buffer.byteLength(JSON.stringify({ ...out, title: '' }), 'utf8');
    out.title = trimToBytes(out.title, Math.max(0, MAX_PAYLOAD_BYTES - titleBase - 4));
  }
  while (Buffer.byteLength(JSON.stringify(out), 'utf8') > MAX_PAYLOAD_BYTES && out.body.length > 0) {
    out.body = trimToBytes(out.body, Math.max(0, Buffer.byteLength(out.body, 'utf8') - 16));
  }
  while (Buffer.byteLength(JSON.stringify(out), 'utf8') > MAX_PAYLOAD_BYTES && out.title.length > 0) {
    out.title = trimToBytes(out.title, Math.max(0, Buffer.byteLength(out.title, 'utf8') - 16));
  }
  return out;
}

function levelLabel(severity) {
  return LEVEL_LABELS[severity] ?? 'Not rated';
}

function storyUrl(story) {
  const id = typeof story?.id === 'string' ? story.id : '';
  return STORY_ID.test(id) ? `/?mode=live#/story/${id}` : '/?mode=live#/watchlist';
}

export function buildBreakingPayload(alerts) {
  const list = Array.isArray(alerts) ? alerts : [];
  const [top] = list;
  const source = sourceName(top?.story?.source);
  const level = levelLabel(top?.story?.severity);
  if (list.length <= 1) {
    const reasons = Array.isArray(top?.reasons) && top.reasons.length ? top.reasons.join(', ') : '';
    const body = [source, level, reasons].filter(Boolean).join(' · ');
    return clampPayload({
      kind: 'breaking',
      title: top?.story?.title ?? 'Breaking match',
      body,
      tag: `meridian-breaking-${STORY_ID.test(top?.story?.id ?? '') ? top.story.id : 'single'}`,
      url: storyUrl(top?.story),
    });
  }
  const rest = list.length - 1;
  return clampPayload({
    kind: 'breaking',
    title: `${list.length} breaking matches`,
    body: `${sanitize(top?.story?.title)} (${source}, ${level}) and ${rest} more`,
    tag: 'meridian-breaking-batch',
    url: '/?mode=live#/watchlist',
  });
}

export function buildDailyPayload(briefing, nowEpochMs, dayKey) {
  const total = Number.isFinite(briefing?.total) ? briefing.total : 0;
  const [top] = Array.isArray(briefing?.rows) ? briefing.rows : [];
  const source = sourceName(top?.story?.source);
  const level = levelLabel(top?.story?.severity);
  const countLabel = `${total} ${total === 1 ? 'story' : 'stories'}`;
  const more = total > 1 ? ` and ${total - 1} more` : '';
  const highNote = Number.isFinite(briefing?.high) && briefing.high > 0 ? `, ${briefing.high} high estimated` : '';
  const epoch = Number.isFinite(nowEpochMs) ? Math.floor(nowEpochMs) : Date.now();
  return clampPayload({
    kind: 'daily',
    title: `Daily briefing · ${countLabel}`,
    body: `${sanitize(top?.story?.title)} (${source}, ${level})${more}${highNote}`,
    tag: `meridian-daily-${dayKey || 'today'}`,
    url: `/?mode=live#/daily/${epoch}`,
  });
}
