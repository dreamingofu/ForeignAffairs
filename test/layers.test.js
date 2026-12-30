import test from 'node:test';
import assert from 'node:assert/strict';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { EVIDENCE } from '../src/countries/evidence.js';
import { demoEvents } from '../src/data/demo.js';
import { filterEvents } from '../src/lib/events.js';
import { TYPES } from '../src/relationships/lib.js';
import { chokepoints, storiesNaming } from '../src/layers/chokepoints.js';
import { BACKGROUND, INFRASTRUCTURE, SUBJECTS, countSubjects, createState, hiddenStories, isDefault, resetState, setAll, setLayer, storiesOn, subjectsOf } from '../src/layers/lib.js';
import { isCurrent, tiesFor } from '../src/layers/ties.js';
import { chokepointDetail, openLabel, panel, rowDetail, storyCount, tieDetail } from '../src/layers/views.js';

const place = { name: 'Somewhere', lat: 1, lng: 2 };
const story = (title, topic = 'Society', extra = {}) => ({ id: title, title, summary: '', topic, place, publishedAt: 0, ...extra });
const text = (markup) => String(markup).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/* ---------- Subjects of a story ---------- */

test('stories are sorted into every subject the layers cover', () => {
  const cases = [
    ['Air strikes hit the capital overnight', 'Security', ['conflict']],
    ['Foreign ministers meet for a summit on borders', 'Politics', ['diplomacy']],
    ['Central bank raises interest rates', 'Economy', ['economy']],
    ['EU agrees new sanctions on banks', 'Trade', ['sanctions']],
    ['Navy sends a warship to a joint exercise', 'Society', ['security']],
    ['Refugees need shelter as winter arrives', 'Society', ['humanitarian']],
    ['Floods cover the valley', 'Climate', ['disasters']],
    ['Museum reopens after repairs', 'Society', ['other']],
  ];
  for (const [title, topic, expected] of cases) assert.deepEqual(subjectsOf(story(title, topic)), expected, title);
});

test('Spanish headlines without summaries are sorted into their subjects', () => {
  const cases = [
    ['Fuerzas rusas lanzan un ataque contra Kiev', ['conflict', 'security']],
    ['La UE impone sanciones a Rusia', ['sanctions']],
    ['Diplomáticos se reúnen en la cumbre regional', ['diplomacy']],
    ['Aumentan las exportaciones de petróleo', ['economy']],
    ['La OTAN despliega tropas en la frontera', ['security']],
    ['Refugiados necesitan ayuda humanitaria', ['humanitarian']],
    ['Un terremoto sacude la región', ['disasters']],
    ['Sin embargo, el debate continúa', ['other']],
    ['El cantante sufrió un ataque al corazón', ['other']],
  ];
  for (const [title, expected] of cases) assert.deepEqual(subjectsOf(story(title)), expected, title);
});

test('a story can belong to several subjects', () => {
  assert.deepEqual(subjectsOf(story('Wildfire forces thousands of evacuations', 'Climate')), ['humanitarian', 'disasters']);
  assert.deepEqual(subjectsOf(story('Sanctions return as fighting resumes', 'Security')), ['conflict', 'sanctions']);
});

test('words that do not describe the subject are ignored, as in the severity estimate', () => {
  assert.ok(!subjectsOf(story('Actor recovers from heart attack')).includes('conflict'));
  assert.ok(!subjectsOf(story('Trade war worries exporters', 'Trade')).includes('conflict'));
  assert.ok(!subjectsOf(story('Train strikes on Monday')).includes('conflict'));
});

test('a story with no matching word falls back to its topic, and an earthquake is always a disaster', () => {
  assert.deepEqual(subjectsOf(story('Repair ship reaches the cable', 'Security')), ['security']);
  assert.deepEqual(subjectsOf(story('Low river levels lighten loads', 'Climate')), ['disasters']);
  assert.deepEqual(subjectsOf(story('M 6.1 - 20 km south of Hualien', 'Earthquake')), ['disasters']);
  assert.deepEqual(subjectsOf(story('Parliament debates a new capital', 'Politics')), ['other']);
});

test('no demo story is lost, and each has a known subject', () => {
  for (const e of demoEvents) {
    assert.ok(subjectsOf(e).length && subjectsOf(e).every((s) => SUBJECTS[s]), e.id);
    assert.equal(subjectsOf(e).includes('other') && subjectsOf(e).length > 1, false, e.id);
  }
});

/* ---------- Turning layers on and off ---------- */

test('at first every story shows and no background does', () => {
  const state = createState();
  assert.ok(isDefault(state));
  assert.deepEqual(storiesOn(demoEvents, state), demoEvents);
  assert.deepEqual([...state.background], []);
});

test('each layer turns off and on by itself, and the original state is not changed', () => {
  const events = [story('Air strikes hit the capital', 'Security'), story('Floods cover the valley', 'Climate')];
  const start = createState();
  for (const id of [...Object.keys(SUBJECTS), ...Object.keys(BACKGROUND)]) {
    const before = start.stories.has(id) || start.background.has(id);
    const next = setLayer(start, id, !before);
    assert.equal(next.stories.has(id) || next.background.has(id), !before, id);
    const others = (s) => [...s.stories, ...s.background].filter((x) => x !== id).sort();
    assert.deepEqual(others(next), others(start), id);
  }
  assert.ok(isDefault(start));
  assert.deepEqual(storiesOn(events, setLayer(start, 'conflict', false)), [events[1]]);
});

test('an unknown layer changes nothing', () => {
  assert.ok(isDefault(setLayer(createState(), 'submarines', true)));
});

test('a story stays while any of its subjects is on', () => {
  const both = story('Wildfire forces thousands of evacuations', 'Climate');
  const without = setLayer(createState(), 'disasters', false);
  assert.deepEqual(storiesOn([both], without), [both]);
  assert.deepEqual(storiesOn([both], setLayer(without, 'humanitarian', false)), []);
});

test('all subjects can be cleared at once and reset brings back the first view', () => {
  const none = setAll(setLayer(createState(), 'chokepoints', true), false);
  assert.deepEqual(storiesOn(demoEvents, none), []);
  assert.ok(none.background.has('chokepoints'), 'background is a separate choice');
  assert.ok(isDefault(resetState()));
});

test('counts follow the timeline and leave out stories without a place', () => {
  const now = 10 * 3600e3;
  const events = [
    story('Air strikes hit the capital', 'Security', { publishedAt: 2 * 3600e3 }),
    story('Floods cover the valley', 'Climate', { publishedAt: 9 * 3600e3 }),
    story('Fighting spreads', 'Security', { publishedAt: 9 * 3600e3, place: null }),
  ];
  const at = (asOf) => countSubjects(filterEvents(events, { now, hours: 24, asOf }));
  assert.equal(at(now).conflict, 1);
  assert.equal(at(now).disasters, 1);
  assert.equal(at(5 * 3600e3).conflict, 1);
  assert.equal(at(5 * 3600e3).disasters, 0);
  assert.equal(at(now).sanctions, 0);
});

test('hidden stories are counted only when they could be on the map', () => {
  const events = [story('Floods cover the valley', 'Climate'), story('Floods recede', 'Climate', { place: null })];
  assert.equal(hiddenStories(events, createState()), 0);
  assert.equal(hiddenStories(events, setLayer(createState(), 'disasters', false)), 1);
});

/* ---------- Background: dated records ---------- */

const ties = Object.keys(BACKGROUND).filter((id) => BACKGROUND[id].type);

test('record layers share the names of the relationship map', () => {
  for (const id of ties) {
    const { label, color, type } = BACKGROUND[id];
    assert.equal(label, TYPES[type].label);
    assert.equal(color, TYPES[type].color);
  }
});

test('every record layer has lines between two real places, one per pair', () => {
  for (const id of ties) {
    const found = tiesFor(BACKGROUND[id].type, directory);
    assert.ok(found.length, id);
    assert.equal(new Set(found.map((t) => t.id)).size, found.length, id);
    for (const t of found) {
      assert.notEqual(t.between[0].slug, t.between[1].slug);
      assert.ok(t.records.length && t.records.every((r) => r.type === BACKGROUND[id].type), t.id);
      assert.ok(t.line.length > 2 && t.line.flat().every(Number.isFinite), t.id);
      assert.ok(t.href.startsWith('relationships.html?country='), t.id);
    }
  }
});

test('the four researched countries are joined, including the shared history of Cuba and Iran', () => {
  const pairs = (type) => tiesFor(type, directory).map((t) => t.id);
  assert.ok(pairs('conflict').includes('conflict/iran/united-states'));
  assert.ok(pairs('diplomatic').includes('diplomatic/cuba/iran'));
});

test('wars and deals that ended long ago are not drawn', () => {
  const titles = ties.flatMap((id) => tiesFor(BACKGROUND[id].type, directory)).flatMap((t) => t.records.map((r) => r.title));
  for (const old of ['The Iran–Iraq war', 'Bay of Pigs and the missile crisis', 'A US-backed coup', 'Soviet support']) assert.ok(!titles.includes(old), old);
  assert.ok(titles.includes('Mutual security treaty'), 'a treaty is kept with its date');
  assert.ok(!isCurrent({ sort: 1980, date: '1980–1988', title: 'A war' }));
  assert.ok(isCurrent({ sort: 1996, date: '1996 – today', title: 'A law' }));
});

test('a line across the Pacific is repeated so that both ends meet a coast', () => {
  const japan = tiesFor('security', directory).find((t) => t.id === 'security/japan/united-states');
  assert.equal(japan.copies.length, 2);
  const iraq = tiesFor('conflict', directory).find((t) => t.id === 'conflict/russia/ukraine');
  assert.deepEqual(iraq.copies, [0]);
});

/* ---------- Background: chokepoints ---------- */

test('every chokepoint has a position, a dated figure and a source', () => {
  assert.equal(new Set(chokepoints.map((c) => c.id)).size, chokepoints.length);
  for (const c of chokepoints) {
    const [lat, lng] = c.at;
    assert.ok(Math.abs(lat) <= 60 && Math.abs(lng) <= 180, c.id);
    assert.ok(c.oil > 0 && /20\d\d/.test(c.period) && c.text, c.id);
  }
});

test('a chokepoint lists the stories in view that name it, and no others', () => {
  const hormuz = chokepoints.find((c) => c.id === 'hormuz');
  assert.deepEqual(storiesNaming(hormuz, demoEvents).map((e) => e.id), ['hormuz']);
  assert.deepEqual(storiesNaming(hormuz, []), []);
  const suez = chokepoints.find((c) => c.id === 'suez');
  assert.deepEqual(storiesNaming(suez, demoEvents), []);
});

test('Spanish chokepoint names, including accented names, match their stories', () => {
  const cases = [
    ['hormuz', 'El estrecho de Ormuz vuelve a abrirse'],
    ['malacca', 'El estrecho de Malaca se reabre'],
    ['suez', 'El canal de Suez queda bloqueado'],
    ['bab-el-mandeb', 'El estrecho de Bab el Mandeb sigue cerrado'],
    ['turkish-straits', 'El Bósforo y los Dardanelos vuelven a operar'],
    ['danish-straits', 'El Öresund registra más tráfico'],
    ['panama', 'El canal de Panamá limita el paso de buques'],
    ['good-hope', 'Buques rodean el Cabo de Buena Esperanza'],
  ];
  for (const [id, title] of cases) {
    const c = chokepoints.find((item) => item.id === id);
    assert.deepEqual(storiesNaming(c, [story(title)]).map((e) => e.title), [title], title);
  }
});

/* ---------- What the reader sees ---------- */

const everything = Object.keys(BACKGROUND).reduce((s, id) => setLayer(s, id, true), createState());

test('the panel has one labelled checkbox per layer, with its state', () => {
  const markup = String(panel(setLayer(createState(), 'conflict', false)));
  const boxes = [...markup.matchAll(/<label[^>]*>\s*<input type="checkbox" data-layer="([^"]+)" ([^>]*)>/g)];
  assert.deepEqual(boxes.map(([, id]) => id), [...Object.keys(SUBJECTS), ...Object.keys(BACKGROUND)]);
  const checked = boxes.filter(([, , rest]) => rest.includes('checked')).map(([, id]) => id);
  assert.deepEqual(checked, Object.keys(SUBJECTS).filter((id) => id !== 'conflict'));
  assert.match(markup, /data-layers="reset"/);
  assert.doesNotMatch(markup, /data-action|data-filter/, 'those belong to the page script');
});

test('the panel keeps stories and fixed background apart and says which is not live', () => {
  const [stories, background] = String(panel(createState())).split('data-group="background"').map(text);
  assert.match(stories, /follow the timeline/);
  assert.match(background, /do not follow the timeline/);
  assert.match(background, /not live/);
  assert.match(background, /29 December 2026/);
  assert.match(String(panel(createState())), /data-layers="infrastructure"/, 'a way to the list of places');
});

test('the closed button says how many stories are hidden', () => {
  assert.equal(text(openLabel(0)).trim(), 'Layers');
  assert.match(text(openLabel(1)), /1 hidden/);
  assert.equal(storyCount(1), '1 story');
  assert.equal(storyCount(3), '3 stories');
});

test('the details of a tie give dates, evidence and a link, and escape their text', () => {
  const [tie] = tiesFor('conflict', directory).filter((t) => t.id === 'conflict/russia/ukraine');
  const seen = text(tieDetail(tie));
  assert.match(seen, /Russia and Ukraine/);
  assert.match(seen, /February 2022 – today/);
  assert.match(seen, new RegExp(EVIDENCE.documented.label));
  assert.match(String(tieDetail(tie)), /href="relationships\.html\?country=russia&amp;with=ukraine&amp;type=conflict"/);
  const odd = { ...tie, records: [{ ...tie.records[0], title: '<img src=x>' }] };
  assert.doesNotMatch(String(tieDetail(odd)), /<img/);
});

test('the details of a chokepoint name the period, the source and that the figure is not live', () => {
  for (const c of chokepoints) {
    const seen = text(chokepointDetail(c, []));
    assert.ok(seen.includes(c.period) && seen.includes('US Energy Information Administration') && /not a live reading/.test(seen), c.id);
    assert.match(String(chokepointDetail(c, [])), /href="https:\/\/www\.eia\.gov\//);
  }
  const hormuz = chokepoints.find((c) => c.id === 'hormuz');
  assert.match(text(chokepointDetail(hormuz, [])), /before the 2026 war/);
  const story = { ...demoEvents[0], id: 'x"y', title: '<b>Hormuz</b>' };
  const markup = String(chokepointDetail(hormuz, [story]));
  assert.ok(markup.includes('#/story/x&quot;y') && !markup.includes('<b>Hormuz'));
});

test('everything drawn on the map is also listed in the panel', () => {
  for (const id of everything.background) {
    if (INFRASTRUCTURE.includes(id) && id !== 'chokepoints') continue; // Listed in the Infrastructure panel. See infrastructure-ui.test.js.
    const items = BACKGROUND[id].type ? tiesFor(BACKGROUND[id].type, directory) : chokepoints;
    const list = String(rowDetail(id, items));
    assert.equal(list.match(/<li>/g).length, items.length, id);
  }
});

test('no layer text prints a missing value, or uses a colon or semicolon', () => {
  const shown = [panel(everything), ...chokepoints.map((c) => chokepointDetail(c, [])), rowDetail('chokepoints', chokepoints)].map(text);
  for (const t of shown) {
    assert.doesNotMatch(t, /undefined|\bnull\b|NaN|\[object/);
    assert.doesNotMatch(t.replace(/&[a-z#\d]+;/g, ''), /[:;]/);
  }
});

test('chokepoint text gives no positions, bases or force details', () => {
  for (const c of chokepoints) assert.doesNotMatch(text(chokepointDetail(c, [])), /\b(base|warships?|patrols?|convoy|coordinates|latitude|longitude|minefields?)\b/i, c.id);
});
