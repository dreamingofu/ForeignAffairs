// Pieces that rebuilt and saved editions share.
import { html, raw } from '../lib/html.js';
import { count, storyKey } from './briefing-view.js';
import { analysis, selection } from './daily-view.js';

export const isCount = (value) => typeof value === 'number' && Number.isFinite(value);

/** Editions are UTC days, so their names must not shift with the reader's time zone. */
export const inUtc = (date, options) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
export const short = (date) => inUtc(date, { day: 'numeric', month: 'short' });
export const full = (date) => inUtc(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const utcClock = (at) => `${new Date(at).toISOString().slice(11, 16)} UTC`;
export const utcMoment = (at) => `${inUtc(new Date(at).toISOString().slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })}, ${utcClock(at)}`;

/** The address holds both dates and the subject, so links, Back and a reload need nothing else. */
export const archivePath = (day, compare, subject) => `#/briefings/archive/${day}/${compare}${subject ? `/${subject}` : ''}`;

/** The counts of an edition in words, or '' when nothing is known. A partial day without a match is not a zero. */
export function figuresOf({ total, publishers, official, partial }) {
  if (!isCount(total) || (partial && total === 0)) return '';
  return [
    `${partial ? 'At least ' : ''}${count(total, 'matching story', 'matching stories')}`,
    isCount(publishers) && count(publishers, 'news publisher', 'news publishers'),
    isCount(official) && count(official, 'official source', 'official sources'),
  ].filter(Boolean).join(', ');
}

/** `place` keeps the same story in different editions apart. */
export function prompt(row, place, { disclosed, question }) {
  const box = analysis(row.point, question);
  if (!box) return '';
  const id = `prompt-${place}-${storyKey(row.story)}`;
  return html`<details class="intel-evidence history-prompt" data-disclosure="${id}"${disclosed.has(id) ? raw(' open') : ''}>
    <summary data-id="${id}">${row.point?.text ? `Why it matters${row.point.watch ? ' and what to watch' : ''}` : 'What to watch'}</summary>
    ${box}${row.reason && html`<p class="fine">${selection(row.reason)}</p>`}
  </details>`;
}
