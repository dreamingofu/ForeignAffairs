import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chokepoints, storiesNaming } from '../src/layers/chokepoints.js';
import {
  BACKGROUND, INFRASTRUCTURE, createState, detailLimits, detailSide, enterInfrastructure, freeRoom, isDefault, repeats, resetState, setAll, setInfrastructure, setLayer, tuckedNames,
} from '../src/layers/lib.js';
import { infrastructureDetail, infrastructurePanel, itemList, openInfrastructure, panel } from '../src/layers/views.js';

/** Stand-ins in the agreed shape. The real data has its own tests. */
const items = [
  { id: 'north-line', kind: 'pipelines', name: 'North Line', short: 'North', at: [55, 20], text: 'Carries gas to the coast.', source: 'Energy Agency', url: 'https://example.org/north', match: /(?<!\p{L})north line(?!\p{L})/iu, path: [[60, 28], [55, 20], [54, 13]] },
  { id: 'west-route', kind: 'routes', name: 'West Route', short: 'West', at: [10, -140], text: 'Joins two oceans.', source: 'Port Authority', url: 'https://example.org/west', match: /west route/iu, path: [[9, -80], [20, -200]] },
  { id: 'harbour', kind: 'bases', name: 'Harbour Base', short: 'Harbour', at: [11.5, 43], text: 'Hosts a navy.', source: 'Defence Ministry', url: 'https://example.org/base?a=1&b=2', match: /harbour base/iu },
];
const text = (markup) => String(markup).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const story = (id, title) => ({ id, title, summary: '' });
const boxes = (markup) => [...String(markup).matchAll(/<input type="checkbox" data-layer="([^"]+)" ([^>]*)>/g)].map(([, id, rest]) => [id, rest.includes('checked')]);

/* ---------- One shared state ---------- */

test('infrastructure is off at first, and all four layers belong to the background', () => {
  assert.deepEqual(INFRASTRUCTURE, ['chokepoints', 'routes', 'pipelines', 'bases']);
  assert.ok(INFRASTRUCTURE.every((id) => BACKGROUND[id] && !createState().background.has(id)));
});

test('infrastructure turns on and off together without touching stories or records', () => {
  const start = setLayer(setAll(createState(), false), 'war-records', true);
  const on = setInfrastructure(start, true);
  assert.deepEqual([...on.background].sort(), [...INFRASTRUCTURE, 'war-records'].sort());
  assert.equal(on.stories, start.stories, 'the same stories, so the map does not redraw its pins');
  assert.deepEqual([...setInfrastructure(on, false).background], ['war-records']);
  assert.deepEqual([...start.background], ['war-records'], 'the earlier state is unchanged');
  assert.ok(isDefault(resetState()));
});

test('both panels show the same state for the same layer', () => {
  const state = setLayer(setLayer(createState(), 'chokepoints', true), 'bases', true);
  const own = boxes(infrastructurePanel(state));
  assert.deepEqual(own.map(([id]) => id), INFRASTRUCTURE);
  const layers = new Map(boxes(panel(state)));
  for (const [id, on] of own) {
    assert.equal(on, state.background.has(id), id);
    assert.equal(layers.get(id), on, id);
  }
});

test('entering Infrastructure shows everything, unless a reader has already picked one of its layers', () => {
  assert.deepEqual([...enterInfrastructure(createState()).background].sort(), [...INFRASTRUCTURE].sort());
  const records = setLayer(createState(), 'war-records', true);
  assert.equal(enterInfrastructure(records).background.size, 5, 'records are not infrastructure');
  for (const id of INFRASTRUCTURE) {
    const picked = setLayer(records, id, true);
    assert.equal(enterInfrastructure(picked), picked, id);
  }
});

/* ---------- Finding and reading ---------- */

test('the button names itself and says how many layers are on', () => {
  assert.equal(text(openInfrastructure(createState())).trim(), 'Infrastructure');
  assert.match(text(openInfrastructure(setInfrastructure(createState(), true))), /Infrastructure 4 layers on/);
  assert.match(text(openInfrastructure(setLayer(createState(), 'bases', true))), /1 layer on/);
});

test('the panel is a key, says that nothing is live, and offers all, none and the whole map', () => {
  const markup = String(infrastructurePanel(createState()));
  assert.equal(markup.match(/class="sample/g).length, 4);
  assert.equal(new Set([...markup.matchAll(/<svg class="sample[\s\S]*?<\/svg>/g)].map(([svg]) => svg)).size, 4, 'four different marks');
  assert.match(text(markup), /not live/);
  assert.match(text(markup), /schematic/);
  assert.match(text(markup), /approximate/);
  assert.match(text(markup), /operating/);
  assert.match(text(markup), /30 December 2026/);
  for (const action of ['infrastructure-all', 'infrastructure-none', 'world', 'close']) assert.match(markup, new RegExp(`data-layers="${action}"`));
  assert.doesNotMatch(markup, /data-action|data-filter/, 'those belong to the page script');
});

test('every item has a button that finds it on the map', () => {
  for (const id of INFRASTRUCTURE) {
    const own = id === 'chokepoints' ? chokepoints : items.filter((i) => i.kind === id);
    const markup = String(itemList(id, own));
    assert.deepEqual([...markup.matchAll(/<button type="button" data-find="([^"]+)">/g)].map(([, key]) => key), own.map((i) => `${id}/${i.id}`));
    assert.match(text(markup), new RegExp(`${own.length} `));
  }
  assert.doesNotMatch(String(itemList('bases', [{ ...items[2], name: '<img src=x>' }])), /<img/);
});

test('details explain the item, name its source and keep background apart from stories', () => {
  const events = [story('a', 'Repairs on the North Line begin'), story('b', 'Northern lights seen')];
  const [pipeline, route, base] = items;
  const markup = String(infrastructureDetail(pipeline, storiesNaming(pipeline, events)));
  assert.match(text(markup), /North Line.*Pipeline.*Carries gas to the coast\./);
  assert.match(markup, /href="https:\/\/example\.org\/north" target="_blank" rel="noopener noreferrer">Energy Agency</);
  assert.match(markup, /href="#\/story\/a"/);
  assert.doesNotMatch(markup, /#\/story\/b/);
  assert.match(text(markup), /Stories in view that name it/);
  assert.match(text(infrastructureDetail(pipeline, [])), /Background, not live.*schematic.*not show whether/);
  assert.doesNotMatch(text(infrastructureDetail(pipeline, [])), /Stories in view/);
  assert.match(text(infrastructureDetail(route, [])), /Sea route.*schematic/);
  assert.match(text(infrastructureDetail(base, [])), /Military base.*approximate/);
  assert.match(String(infrastructureDetail(base, [])), /a=1&amp;b=2/);
  const odd = String(infrastructureDetail({ ...base, text: '<script>' }, [story('x"y', '<b>Harbour Base</b>')]));
  assert.ok(!odd.includes('<script>') && !odd.includes('<b>Harbour') && odd.includes('#/story/x&quot;y'));
});

test('no infrastructure text prints a missing value, or uses a colon or semicolon', () => {
  const shown = [infrastructurePanel(setInfrastructure(createState(), true)), ...items.map((i) => infrastructureDetail(i, [])), ...items.map((i) => itemList(i.kind, [i]))].map(text);
  for (const t of shown) {
    assert.doesNotMatch(t, /undefined|\bnull\b|NaN|\[object/);
    assert.doesNotMatch(t.replace(/&[a-z#\d]+;/g, ''), /[:;]/);
  }
});

/* ---------- Room for details ---------- */

const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });
/** The controls of the world map as the page places them, for a map that starts below a 64px header. */
const controls = (width, height, barTop) => ({
  stage: rect(0, 64, width, height),
  top: [rect(18, 85, 430, 44), rect(width - 316, 64 + barTop, 300, 44)],
  left: [rect(19, 152, 42, 83)],
  bottom: [rect(17, 64 + height - 82, width - 33, 67)],
});

test('details stay clear of the buttons, the zoom control, the timeline and the open panel', () => {
  const { stage, ...around } = controls(640, 656, 76); // A 1024 by 720 window, where the buttons sit below the filters.
  const room = freeRoom(stage, around, 0);
  assert.ok(room.top >= 76 + 44, 'below the buttons');
  assert.ok(room.left >= 61 && room.bottom >= 82 && room.right > 0);
  assert.equal(room.width, 640 - room.left - room.right);
  assert.equal(room.height, 656 - room.top - room.bottom);
  assert.ok(freeRoom(stage, around, 352).right >= 352);
  const wide = controls(924, 704, 21);
  assert.ok(freeRoom(wide.stage, wide, 0).top < room.top, 'no space is lost where the buttons share a row with the filters');
});

test('controls that are hidden take no room', () => {
  const { stage, ...around } = controls(640, 656, 76);
  const hidden = rect(0, 0, 0, 0);
  assert.deepEqual(freeRoom(stage, { ...around, top: [...around.top, hidden] }, 0), freeRoom(stage, around, 0));
  const bare = freeRoom(stage, { top: [hidden], left: [], bottom: [] }, 0);
  assert.ok([bare.left, bare.top, bare.right, bare.bottom].every((n) => n > 0 && n < 20));
});

test('long details scroll inside the free room, and short windows shrink them', () => {
  const limits = (width, height) => detailLimits({ width, height }, 280);
  assert.deepEqual(limits(560, 440), { maxWidth: 280, maxHeight: 270 });
  assert.ok(limits(560, 220).maxHeight + 48 <= 220);
  assert.ok(limits(250, 440).maxWidth + 46 <= 250);
  assert.ok(limits(10, 10).maxHeight > 0 && limits(10, 10).maxWidth > 0);
});

test('the map can move further only while a panel covers part of it', () => {
  const index = readFileSync(new URL('../src/layers/index.js', import.meta.url), 'utf8');
  assert.match(index, /current && !root\.hidden \? stretched : bounds/);
  assert.equal(index.match(/ stretch\(\);/g).length, 2, 'when a panel opens or closes, and when the view changes');
});

test('details open on the side of a mark where the map can make room', () => {
  const side = (height, lowest, highest, top = 130, bottom = 564) => detailSide({ height, lowest, highest, top, bottom });
  assert.deepEqual(side(220, 420, -900), { below: false, height: 220 }, 'above is the usual side');
  assert.deepEqual(side(220, 166, -60, 75, 612), { below: true, height: 220 }, 'the Northern Sea Route at the smallest zoom');
  const low = side(298, 420, 330);
  assert.deepEqual(low, { below: false, height: 277 }, 'a map that can hardly move leaves neither side enough, so the text scrolls');
  assert.ok(side(298, 342, 278).height <= 564 - 16 - 278);
  assert.ok(side(298, 10, 700).height > 60, 'never without a height');
});

/* ---------- Drawing ---------- */

test('a path that leaves the map on one side is repeated on the other', () => {
  assert.deepEqual(repeats(items[0].path), [0]);
  assert.deepEqual(repeats(items[1].path), [0, 360]);
  assert.deepEqual(repeats([[0, 170], [0, 200]]), [0, -360]);
});

test('names give way to marks and to names placed before them, and chokepoint names always stay', () => {
  const box = (left, top, right = left + 40, bottom = top + 10) => ({ left, top, right, bottom });
  const marks = [box(0, 0, 10, 10), box(100, 0, 110, 10), box(20, 20, 30, 30), box(300, 0, 310, 10)];
  const names = [
    { rect: box(0, 12), mark: 0, fixed: true }, // Lies on the third mark, but stays.
    { rect: box(100, 12), mark: 1 },
    { rect: box(10, 15), mark: 2 }, // Lies on the first name.
    { rect: box(300, 5), mark: 3 }, // Only its own mark is near.
    { rect: box(0, 0, 0, 0), mark: 0 }, // Not shown at this zoom.
  ];
  assert.deepEqual([...tuckedNames(names, marks)], [2]);
});

test('reset, the timeline and a failed load all go through the one state', () => {
  const index = readFileSync(new URL('../src/layers/index.js', import.meta.url), 'utf8');
  assert.match(index, /reset: .*change\(resetState\(\)/);
  assert.match(index, /for \(const layer of drawn\.values\(\)\) layer\.setEvents\?\.\(next\)/);
  assert.match(index, /catch \{\s+waiting\.delete\(id\);\s+state = setLayer\(state, id, false\)/);
});

test('the open item is marked in the list and on the map until its details close', () => {
  const read = (name) => readFileSync(new URL(`../src/layers/${name}`, import.meta.url), 'utf8');
  const draw = read('draw.js');
  assert.match(draw, /on\('popupopen', \(\) => choose\(item, true\)\)/);
  assert.match(draw, /on\('popupclose', \(\) => choose\(item, false\)\)/);
  assert.match(read('index.js'), /aria-current/);
  assert.match(read('layers.css'), /\[aria-current/);
  assert.match(read('layers.css'), /\.choke\.chosen/);
});

test('pipelines, sea routes and record lines differ by more than colour', () => {
  assert.ok(BACKGROUND.pipelines.pipe && !BACKGROUND.pipelines.dash);
  assert.ok(BACKGROUND.routes.dash && !BACKGROUND.routes.pipe);
  const colors = Object.values(BACKGROUND).map((b) => b.color);
  assert.equal(new Set(colors).size, colors.length);
});

test('the data loads only when a reader asks for it, and stays out of modules other pages use', () => {
  const read = (name) => readFileSync(new URL(`../src/layers/${name}`, import.meta.url), 'utf8');
  assert.match(read('index.js'), /import\('\.\/infrastructure\.js'\)/);
  for (const name of ['index.js', 'lib.js', 'views.js', 'draw.js']) assert.doesNotMatch(read(name), /from '\.\/infrastructure\.js'/, name);
  assert.equal(read('index.js').match(/createState\(\)/g).length, 1, 'one state for both panels');
});
