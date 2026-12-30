import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { briefingTabs, dailyParts, followUp } from '../src/intelligence/daily-view.js';
import { html } from '../src/lib/html.js';
import { sameMarkup } from '../src/lib/redraw.js';

const HOUR = 3600e3;
const NOW = new Date(2026, 11, 30, 14, 5).getTime();
const words = (markup) => String(markup).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/* ---------- Fixtures in the shape of daily.js. The real builder has its own tests. ---------- */

const assessment = (overrides = {}) => ({
  label: 'Single publisher', summary: 'Only BBC News reports this.', warnings: [], publishers: 1, official: 0, repeated: false, items: [], ...overrides,
});
const point = { text: 'Ships have few other routes.', watch: 'Watch whether ships change course.', from: 'headline', word: 'blockade' };
const row = (id, hoursAgo, { story = {}, ...overrides } = {}) => {
  const at = NOW - hoursAgo * HOUR;
  const own = { id: `live-${id}`, source: 'bbc', title: `Headline ${id}`, summary: `Summary ${id}.`, link: `https://www.bbc.co.uk/news/${id}`, publishedAt: at };
  return {
    story: { ...own, severity: 'high', coverage: [own], ...story },
    at, lane: 'conflict', place: 'Kyiv, Ukraine', reason: `Reason ${id}.`, point, evidence: assessment(), ...overrides,
  };
};
const rows = [
  row('lead', 1, { evidence: assessment({ warnings: ['Death counts differ, with 3 (BBC News) and 5 (DW).', 'Headlines make opposing claims.'] }) }),
  row('second', 2, { lane: 'risk', place: null, point: { ...point, text: 'Sanctions limit trade.', watch: 'Watch for exemptions.', from: 'summary', word: 'sanctions' } }),
  row('third', 5, { lane: 'diplomacy', point: null }),
];
const data = { total: 42, publishers: 9, official: 2, rows };
const source = (id, overrides) => ({ id, fetchedAt: NOW, error: null, stale: false, ...overrides });
const live = { mode: 'live', now: NOW, data, sources: [source('bbc'), source('dw')], message: 'Updated 14:05.' };
const page = (overrides) => { const parts = dailyParts({ ...live, ...overrides }); return { ...parts, all: Object.values(parts).map((p) => String(p || '')).join('\n') }; };

/* ---------- Reading ---------- */

test('the head names the page, its date and the rolling 24 hours', () => {
  const { head, date } = page();
  assert.match(String(head), /<h1 tabindex="-1">Daily Intelligence Briefing<\/h1>/);
  assert.match(words(date), /Wednesday,? 30 December 2026/);
  assert.match(words(date), /Last 24 hours.*29 Dec, 14:05 to 30 Dec, 14:05.*your local time/);
});

test('tabs lead to every headline and back, and mark the open page', () => {
  const daily = String(briefingTabs('daily'));
  assert.match(daily, /href="#\/briefings" aria-current="page">Daily briefing/);
  assert.match(daily, /href="#\/briefings\/all" ?>All headlines/);
  assert.match(String(briefingTabs('all')), /href="#\/briefings\/all" aria-current="page"/);
  assert.match(String(page().head), /href="#\/briefings\/all"/);
});

test('the lead and the ranked developments each appear once, in order, as headings that refreshes can find', () => {
  const { stories } = page({ data: { ...data, rows: [...rows, rows[0]] } });
  const found = [...String(stories).matchAll(/<h([23])[^>]*><a href="#\/story\/([^"]+)">([^<]+)<\/a>/g)].map(([, level, id]) => [level, id]);
  assert.deepEqual(found, [['2', 'live-lead'], ['3', 'live-second'], ['3', 'live-third']]);
  assert.equal(String(stories).match(/Headline lead/g).length, 1);
  const many = page({ data: { ...data, rows: Array.from({ length: 8 }, (_, i) => row(`n${i}`, i + 1)) } });
  assert.equal(String(many.stories).match(/<article/g).length, 5);
});

test('the overview gives the numbers for all stories and what the shortlist holds', () => {
  const overview = words(page().overview);
  assert.match(overview, /42 stories matched on conflict, risk or diplomacy/, 'the total is not all headlines');
  assert.match(overview, /9 news publishers/);
  assert.match(overview, /2 official sources/);
  assert.match(overview, /3 selected Conflict 1, Emerging risks 1, Diplomacy 1/);
  assert.match(words(page({ data: { total: 1, publishers: 1, official: 1, rows: [rows[0]] } }).overview), /1 story matched .*1 news publisher .*1 official source /);
});

test('each development separates the publisher’s account from general analysis', () => {
  const lead = String(page().stories).split('<article')[1];
  const [account, analysis] = lead.split('<div class="daily-analysis');
  assert.match(words(account), /Summary lead\./);
  assert.match(account, /href="https:\/\/www\.bbc\.co\.uk\/news\/lead" target="_blank" rel="noopener noreferrer"[^>]*>BBC News</);
  assert.match(words(account), /Reason lead\./);
  assert.doesNotMatch(account, /few other routes/);
  assert.match(words(analysis), /General analysis by Meridian.*Why it matters Ships have few other routes\. What to watch Watch whether ships change course\./);
  assert.match(words(analysis), /Because the headline says “blockade”/);
  assert.doesNotMatch(analysis, /Summary lead|Reason lead/);
});

test('without a point, live stories ask one question to follow instead of repeating an empty box', () => {
  const third = String(page().stories).split('<article')[3];
  assert.doesNotMatch(words(third), /Why it matters|No general point|judgement about its importance/);
  assert.equal(words(third).match(/What to watch/g).length, 1);
  assert.match(words(third), /General analysis by Meridian What to watch [^.?]+\?/);
  assert.equal(third.match(/<dt>/g).length, 1);
  const none = String(page({ data: { ...data, rows: [row('x', 1, { point: null, evidence: null })] } }).stories);
  assert.doesNotMatch(none, /daily-analysis/, 'nothing to ask about without evidence');
  const unknown = assessment({ label: 'No source information', publishers: 0 });
  assert.equal(followUp({ reason: 'Headline describes airstrikes', evidence: unknown }), null);
});

test('conflicting accounts come before the signal, and the signal before the state of the sources', () => {
  const ask = (reason, evidence) => followUp({ reason, evidence: assessment(evidence) });
  const sanctions = 'Headline mentions sanctions or export restrictions';
  assert.match(ask(sanctions, { warnings: ['Headlines make opposing claims (BBC News and DW).'] }), /opposing/);
  assert.match(ask(sanctions, { warnings: ['Disputed wording appears in 1 article, such as “denies” (DW).'] }), /disputed/);
  assert.match(ask(sanctions, { warnings: ['Death counts differ, with 3 (BBC News) and 5 (DW). Counts can change as reports are updated.'] }), /deaths/);
  assert.match(ask(sanctions, { warnings: ['Injury counts differ, with 3 (BBC News) and 5 (DW).'] }), /injured/);
  assert.match(ask('Headline reports a disputed military or security claim'), /disputed/);
  assert.match(ask(sanctions, { warnings: ['2 publishers credit Reuters.'] }), /legal text/);
  assert.match(ask('Something else', { publishers: 0, official: 1, label: 'Official source only' }), /news publisher/);
  assert.match(ask('Something else'), /second publisher/);
  assert.match(ask('Something else', { publishers: 3, repeated: true, label: 'Repeated headline' }), /shared/);
  assert.match(ask('Something else', { publishers: 3, label: 'Shared agency credit' }), /shared/);
  assert.match(ask('Something else', { publishers: 3, label: 'Differently worded reports' }), /later reports/);
});

test('every reason that the signal rules can give has a neutral question of its own subject', () => {
  const reasons = [...read('src/intelligence/signals.js').matchAll(/^\s+reason: '([^']+)'/gm)].map(([, reason]) => reason);
  assert.ok(reasons.length > 20);
  const bySource = followUp({ reason: '', evidence: assessment() });
  for (const reason of reasons) for (const from of ['Headline', 'Summary']) {
    const question = followUp({ reason: `${from} ${reason}`, evidence: assessment() });
    assert.notEqual(question, bySource, reason);
    assert.match(question, /^(Do|Does|Is|Are) [^.!?]+\?$/, reason);
    assert.doesNotMatch(question, /\b(will|likely|expected|escalate|retaliat\w*|soon)\b/i, reason);
  }
  const about = (reason) => followUp({ reason: `Headline ${reason}`, evidence: assessment() });
  assert.match(about('mentions a military deployment or movement'), /deployment|movement/);
  assert.match(about('mentions shipping or corridor disruption'), /shipping/);
  assert.match(about('reports airspace violations or NATO tension'), /accounts/);
  assert.match(about('mentions ceasefire or truce efforts'), /terms/);
});

test('stories with the same reason do not all ask the same question', () => {
  const same = ['a', 'b'].map((id, i) => row(id, i + 1, { reason: 'Headline mentions sanctions or export restrictions', point: null }));
  const asked = [...String(page({ data: { ...data, rows: same } }).stories).matchAll(/<dt>What to watch<\/dt><dd>([^<]+)/g)].map(([, text]) => text);
  assert.equal(asked.length, 2);
  assert.notEqual(asked[0], asked[1]);
});

test('the reason for the selection reads as a sentence', () => {
  const first = (reason, more) => words(page({ data: { ...data, rows: [row('x', 1, { reason })] }, ...more }).stories);
  assert.match(first('Headline mentions sanctions or export restrictions'), /Selected because the headline mentions sanctions or export restrictions\./);
  assert.match(first('Summary describes airstrikes'), /Selected because the summary describes airstrikes\./);
  assert.doesNotMatch(first('Headline describes airstrikes'), /Why selected/);
  assert.match(first('Another kind of reason'), /Another kind of reason\./);
});

test('times, places, severity and evidence caveats are visible without opening anything', () => {
  const [, lead, second] = String(page().stories).split('<article');
  assert.match(lead, new RegExp(`<time data-time="${NOW - HOUR}" datetime="`));
  assert.match(words(lead), /1h ago.*13:05/);
  assert.match(words(lead), /Kyiv, Ukraine \(estimated\)/);
  assert.match(words(lead), /High severity \(estimated\)/);
  const visible = words(lead.replace(/<details[\s\S]*?<\/details>/g, ''));
  assert.match(visible, /Death counts differ, with 3/);
  assert.match(lead, /<details class="intel-evidence" data-disclosure="evidence-daily-live-lead">/);
  assert.match(words(lead), /Single publisher 2 points to check/);
  assert.doesNotMatch(second, /estimated\)<\/span><span><\/span>|null|undefined/);
});

test('open evidence stays open, and an unchanged refresh leaves the stories alone', () => {
  const disclosed = new Set(['evidence-daily-live-lead']);
  assert.match(String(page({ disclosed }).stories), /data-disclosure="evidence-daily-live-lead" open>/);
  const later = page({ now: NOW + 60e3, message: 'Updated 14:06.' });
  assert.ok(sameMarkup(String(page().stories), String(later.stories)), 'only the relative times differ');
  assert.equal(String(page().head), String(later.head), 'focus on the title survives');
  assert.ok(!sameMarkup(String(page().date), String(later.date)));
});

test('save, archive and credit pieces come from the page, for each selected story', () => {
  const seen = [];
  const piece = (name) => (story) => { seen.push(`${name} ${story.id}`); return html`<i data-piece="${name}"></i>`; };
  const { stories } = page({ save: piece('save'), archive: piece('archive'), credit: piece('credit') });
  assert.equal(String(stories).match(/data-piece="save"/g).length, 3);
  for (const id of ['live-lead', 'live-second', 'live-third']) for (const name of ['save', 'archive', 'credit']) assert.ok(seen.includes(`${name} ${id}`));
});

test('hostile text is escaped and unsafe links are not links', () => {
  const bad = row('bad', 1, { reason: '<b>r</b>', place: '"><i>', story: { title: '<img src=x>', summary: '<script>', link: 'javascript:alert(1)', coverage: undefined }, point: { ...point, text: '<u>t</u>', word: '<s>' } });
  const { stories } = page({ data: { ...data, rows: [bad] } });
  assert.doesNotMatch(String(stories), /<img|<script|<b>r|<u>|<s>|javascript:|"><i>/);
});

/* ---------- States ---------- */

test('live freshness shows the message and a refresh button, also while it works', () => {
  assert.match(words(page().status), /Updated 14:05\. Refresh/);
  assert.match(String(page({ refreshing: true }).status), /data-action="refresh" aria-disabled="true">Refreshing…/);
});

test('a partial outage names the sources whose reports may be missing', () => {
  const partial = page({ sources: [source('bbc'), source('dw', { stale: true, error: 'x' }), source('un', { fetchedAt: null, error: 'x' })] });
  assert.match(words(partial.status), /Reports from DW and UN News may be missing/);
  assert.match(String(partial.status), /problem/);
  assert.match(words(partial.stories), /Headline lead/);
  assert.doesNotMatch(words(page().status), /missing/);
});

test('loading, silence and an empty window read differently, and only a real check gives a zero', () => {
  const none = { total: 0, publishers: 0, official: 0, rows: [] };
  const loading = page({ data: null, sources: [], loading: true, message: 'Loading headlines…' });
  assert.match(words(loading.status), /Loading headlines…/);
  assert.equal(words(loading.stories), '');
  assert.match(words(loading.overview), /Not available/);
  const silent = page({ data: none, sources: [source('bbc', { fetchedAt: null, error: 'x' })], error: 'No answer.' });
  assert.match(words(silent.stories), /Until a source answers/);
  assert.doesNotMatch(words(silent.overview), /\b0\b/);
  const quiet = page({ data: none });
  assert.match(words(quiet.stories), /No headline from the last 24 hours matched the screen for conflict, emerging risks or diplomacy\./);
  assert.match(words(quiet.stories), /All headlines lists reports on every subject/, 'other subjects are not reported as absent');
  assert.doesNotMatch(words(quiet.all), /No dated headlines/);
  assert.match(words(quiet.overview), /0 stories matched/);
  assert.match(words(page({ data: none, sources: [source('bbc'), source('dw', { stale: true })] }).stories), /from the sources that answered/);
  const unselected = page({ data: { ...none, total: 7 } });
  assert.match(words(unselected.stories), /7 matching stories.*none was selected/);
  for (const state of [silent, quiet, unselected]) assert.match(String(state.stories), /#\/briefings\/all/);
});

test('stories from the last good check stay when the server stops answering', () => {
  const kept = page({ error: 'The local Meridian server did not answer.', message: 'Could not get news from the Meridian server.' });
  assert.match(words(kept.stories), /Headline lead/);
  assert.match(String(kept.status), /problem/);
  assert.match(words(kept.status), /Last successful check 14:05/);
});

test('a server failure without stories never reads as a zero, although its sources were current at the last check', () => {
  const failed = page({ data: { total: 0, publishers: 0, official: 0, rows: [] }, error: 'No answer.', message: 'Could not get news from the Meridian server.' });
  assert.match(words(failed.status), /Could not get news from the Meridian server\..*Last successful check 14:05/);
  assert.match(words(failed.overview), /Not available/);
  assert.doesNotMatch(words(failed.overview), /\b0\b/);
  assert.match(words(failed.stories), /Until a source answers/);
  assert.doesNotMatch(words(failed.stories), /No headline/);
  assert.match(words(page({ error: 'No answer.' }).overview), /42 stories matched.*From the last successful check/, 'kept numbers say how old they are');
  assert.doesNotMatch(words(page().overview), /last successful check/);
});

test('sources that are all stale never pass as an update, whatever the shared message says', () => {
  const stale = [source('bbc', { stale: true, fetchedAt: NOW - HOUR }), source('dw', { stale: true, fetchedAt: NOW - 2 * HOUR })];
  const all = page({ sources: stale, data: { total: 0, publishers: 0, official: 0, rows: [] }, message: 'Updated 13:05. New headlines appear automatically.' });
  assert.match(words(all.status), /None of the sources could be refreshed\..*Last successful check 13:05/);
  assert.doesNotMatch(words(all.status), /Updated|automatically/);
  assert.match(String(all.status), /problem/);
  assert.match(words(all.overview), /Not available/);
  assert.match(words(all.stories), /Until a source answers/);
  const one = words(page({ sources: [source('bbc'), stale[1]], message: 'Updated 14:05.' }).status);
  assert.match(one, /1 of 2 sources could not be refreshed\. Reports from DW may be missing/);
  assert.doesNotMatch(one, /Updated/);
  const failed = words(page({ sources: stale, error: 'No answer.', message: 'Could not get news from the Meridian server.' }).status);
  assert.match(failed, /Could not get news/, 'a silent server is not the same as stale sources');
  assert.doesNotMatch(failed, /None of the sources/);
});

test('a missing, failed or short archive warns that earlier headlines may be absent', () => {
  const kept = { items: [], since: NOW - 48 * HOUR, error: false, supported: true };
  const text = (archiveState, more) => words(page({ archiveState, ...more }).status);
  assert.doesNotMatch(text(kept), /absent/);
  assert.match(text({ ...kept, error: true }), /archive could not be read fully.*Earlier headlines may be absent/);
  assert.match(text({ ...kept, supported: false, since: null }), /No archive is available.*Earlier headlines may be absent/);
  assert.match(text({ ...kept, supported: false, since: null, error: true }), /could not be read fully/);
  assert.match(text({ ...kept, since: null }), /does not reach back 24 hours.*Earlier headlines may be absent/);
  assert.match(text({ ...kept, since: NOW - 3 * HOUR }), /does not reach back 24 hours/);
  assert.match(String(page({ archiveState: { ...kept, error: true } }).status), /problem/);
  const none = { items: [], since: null, error: false, supported: false };
  assert.doesNotMatch(text(none, { loading: true, data: null, sources: [] }), /absent/, 'not known yet');
  assert.doesNotMatch(text(none, { sources: [], error: 'No answer.' }), /absent/, 'the server has never answered');
  assert.doesNotMatch(text(none, { mode: 'demo' }), /absent/);
});

test('Demo is an example with no publisher, evidence or live claims', () => {
  const story = { id: 'hormuz', title: 'Shipping slows', summary: 'Several carriers wait.', severity: 'high', publishedAt: NOW - HOUR };
  const demo = page({ mode: 'demo', sources: [], message: '', data: { total: 8, publishers: 0, official: 0, rows: [{ story, at: NOW - HOUR, lane: 'demo', place: 'Strait of Hormuz', reason: 'Example.', point, evidence: null }] } });
  assert.match(words(demo.date), /Example edition/);
  assert.match(words(demo.status), /invented/);
  assert.match(String(demo.status), /data-action="mode" data-mode="live"/);
  assert.match(words(demo.stories), /Illustrative/);
  assert.match(words(demo.overview), /1 of 8 illustrative stories/);
  const bare = page({ mode: 'demo', sources: [], message: '', data: { total: 8, publishers: 0, official: 0, rows: [{ story, at: NOW - HOUR, lane: 'demo', place: null, reason: 'Example', point: null, evidence: null }] } });
  assert.doesNotMatch(String(bare.stories), /daily-analysis|What to watch|Why it matters/, 'no empty box');
  assert.doesNotMatch(demo.all, /BBC|intel-evidence|data-action="refresh"|Last 24 hours|news publishers/);
});

test('the foot explains the method and links onwards', () => {
  const { foot } = page();
  assert.match(words(foot), /not verif/i);
  assert.match(words(foot), /screened for wording about conflict, emerging risks or diplomacy/);
  assert.match(words(foot), /count every match, not every headline/);
  assert.match(words(foot), /not forecasts/);
  assert.match(String(foot), /href="#\/intelligence"/);
});

test('no state prints a missing value', () => {
  const odd = { story: { id: 'live-x', title: 'X' }, at: null, lane: 'other', place: null, reason: null, point: null, evidence: null };
  for (const state of [page(), page({ data: null }), page({ data: { rows: [odd] } }), page({ mode: 'demo', data: { rows: [odd] } })]) {
    assert.doesNotMatch(words(state.all), /undefined|\bnull\b|NaN|Invalid|\[object/);
  }
});

/* ---------- On the page ---------- */

test('Daily is the default of Briefings and the full list keeps its own address', () => {
  const main = read('src/main.js');
  assert.match(main, /import \{ buildDaily \} from '\.\/intelligence\/daily\.js'/);
  assert.match(main, /import '\.\/intelligence\/daily\.css'/);
  assert.match(main, /route\(\)\.id === 'all' \? renderBriefings\(false\) : renderDaily\(\)/);
  assert.match(main, /if \(name === 'briefings'\) keepPlace\(\$\('#page'\), renderBriefingsPage\)/);
  const body = main.slice(main.indexOf('function renderDaily()'), main.indexOf('const renderBriefingsPage'));
  assert.ok(body.includes('buildDaily('));
  assert.match(body, /archiveState: live\.archive/);
  assert.doesNotMatch(body, /visits|fetch\(|store\./, 'reading Daily marks no visit, asks for nothing and stores nothing');
  assert.doesNotMatch(read('src/intelligence/daily-view.js'), /from '\.\/daily\.js'/, 'the view takes its data as an argument');
});
