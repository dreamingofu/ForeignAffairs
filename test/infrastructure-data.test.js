import test from 'node:test';
import assert from 'node:assert/strict';
import landPath from '../src/data/land-path.json' with { type: 'json' };
import { chokepoints, storiesNaming } from '../src/layers/chokepoints.js';
import { infrastructure } from '../src/layers/infrastructure.js';

const KINDS = ['bases', 'pipelines', 'routes'];
const ofKind = (kind) => infrastructure.filter((item) => item.kind === kind);
const story = (title, summary) => ({ id: title, title, summary });
const named = (title, summary) => infrastructure.filter((item) => storiesNaming(item, [story(title, summary)]).length).map((item) => item.id);
const coarse = (n) => Number.isFinite(n) && Math.abs(n * 10 - Math.round(n * 10)) < 1e-6;
const isPoint = (at) => Array.isArray(at) && at.length === 2 && at.every(coarse) && Math.abs(at[0]) <= 85 && Math.abs(at[1]) <= 180;

/* The simplified land outline of the site, as rings of [longitude + 180, 90 - latitude]. */
const rings = landPath.split('Z').filter(Boolean).map((ring) => ring.replace(/^M/, '').split('L').map((pair) => pair.trim().split(' ').map(Number)));
function onLand([lat, lng]) {
  const x = lng + 180;
  const y = 90 - lat;
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
  }
  return inside;
}
/** Points along a path, at most a quarter of a degree apart. */
const samples = (path) => path.slice(1).flatMap((to, i) => {
  const from = path[i];
  const steps = Math.ceil(Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])) * 4) || 1;
  return Array.from({ length: steps + 1 }, (_, n) => [from[0] + ((to[0] - from[0]) * n) / steps, from[1] + ((to[1] - from[1]) * n) / steps]);
});
const apart = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180));

test('there are five or six items of each kind, with unique ids and names', () => {
  assert.deepEqual([...new Set(infrastructure.map((item) => item.kind))].sort(), KINDS);
  for (const kind of KINDS) assert.ok(ofKind(kind).length >= 5 && ofKind(kind).length <= 6, kind);
  for (const field of ['id', 'name', 'short', 'text']) assert.equal(new Set(infrastructure.map((item) => item[field])).size, infrastructure.length, field);
  for (const { id } of infrastructure) {
    assert.match(id, /^[a-z]+(?:-[a-z]+)*$/);
    assert.ok(!chokepoints.some((c) => c.id === id), `${id} is also a chokepoint`);
  }
});

test('every item has its text, its label point and a safe link to a named publisher', () => {
  for (const item of infrastructure) {
    for (const field of ['name', 'short', 'text', 'source']) assert.ok(typeof item[field] === 'string' && item[field] && item[field] === item[field].trim(), `${item.id} ${field}`);
    assert.ok(item.short.length <= 20, item.id);
    assert.ok(isPoint(item.at), `${item.id} label point`);
    const url = new URL(item.url);
    assert.equal(url.protocol, 'https:', item.id);
    assert.ok(!url.username && !url.password && !url.port && !url.search && /^(?:#page=\d+)?$/.test(url.hash), item.id);
  }
});

test('the kinds are spread over the world', () => {
  for (const kind of KINDS) {
    const lngs = ofKind(kind).map((item) => item.at[1]);
    assert.ok(Math.max(...lngs) - Math.min(...lngs) > 150, kind);
  }
});

test('bases are single points, and pipelines and routes have a coarse path without a jump', () => {
  for (const base of ofKind('bases')) assert.ok(!('path' in base), base.id);
  for (const item of [...ofKind('pipelines'), ...ofKind('routes')]) {
    assert.ok(item.path.length >= 3 && item.path.length <= 40, item.id);
    for (const [i, at] of item.path.entries()) {
      assert.ok(isPoint(at), `${item.id} ${at}`);
      if (i) {
        assert.notDeepEqual(at, item.path[i - 1], item.id);
        assert.ok(Math.abs(at[1] - item.path[i - 1][1]) < 60, `${item.id} jumps at ${at}`);
      }
    }
    assert.ok(samples(item.path).some((point) => apart(point, item.at) < 2), `${item.id} label is away from its path`);
  }
});

test('sea routes stay off land, except at the two canals', () => {
  // The outline is too simple for the two canals and the Gulf of Suez. [latitude, longitude, degrees around it]
  const narrow = [[29.5, 32.6, 2.5], [9.1, -79.7, 1]];
  for (const route of ofKind('routes')) {
    const ashore = samples(route.path).filter((point) => onLand(point) && !narrow.some((passage) => apart(point, passage) < passage[2]));
    assert.deepEqual(ashore, [], route.id);
  }
});

test('a story is matched by an explicit English or Spanish name', () => {
  const cases = [
    ['rota', 'Destroyer arrives at Naval Station Rota'],
    ['rota', 'La base naval de Rota recibe un nuevo buque'],
    ['yokosuka', 'Ship returns to Yokosuka naval base'],
    ['yokosuka', 'La base de Yokosuka abre sus puertas'],
    ['portsmouth', 'Portsmouth Naval Base welcomes visitors'],
    ['portsmouth', 'La base naval de Portsmouth recibe al rey'],
    ['pearl-harbor', 'Ceremony at Joint Base Pearl Harbor–Hickam'],
    ['pearl-harbor', 'La base naval de Pearl Harbor cambia de mando'],
    ['trans-alaska', 'Trans-Alaska Pipeline marks an anniversary'],
    ['trans-alaska', 'El oleoducto Trans-Alaska cumple años'],
    ['baku-tbilisi-ceyhan', 'Oil flows through the Baku–Tbilisi–Ceyhan pipeline'],
    ['baku-tbilisi-ceyhan', 'El oleoducto Bakú-Tiflis-Ceyhan cumple años'],
    ['trans-adriatic', 'Trans Adriatic Pipeline signs a contract'],
    ['trans-adriatic', 'El gasoducto Transadriático firma un contrato'],
    ['sumed', 'Egypt plans work on the SUMED pipeline'],
    ['sumed', 'Egipto amplía el oleoducto Suez-Mediterráneo'],
    ['camp-lemonnier', 'Minister visits Camp Lemonnier'],
    ['camp-lemonnier', 'El ministro visita Camp Lemonnier, en Yibuti'],
    ['hmas-stirling', 'Work begins at HMAS Stirling'],
    ['hmas-stirling', 'La base naval HMAS Stirling amplía sus muelles'],
    ['bolivia-brazil', 'Bolivia–Brazil gas pipeline changes its tariffs'],
    ['bolivia-brazil', 'El gasoducto Bolivia-Brasil cambia sus tarifas'],
    ['power-of-siberia', 'Power of Siberia pipeline reaches a milestone'],
    ['power-of-siberia', 'El gasoducto Fuerza de Siberia alcanza una meta'],
    ['asia-europe-suez', 'Carriers return to the Suez route'],
    ['asia-europe-suez', 'Las navieras vuelven a la ruta del canal de Suez'],
    ['asia-europe-suez', 'Asia–Europe trade route through the Suez Canal gets busier'],
    ['asia-europe-suez', 'Suez shipping routes are busier'],
    ['cape-route', 'Ships sail around the Cape of Good Hope'],
    ['cape-route', 'Asia–Europe trade route shifts around the Cape of Good Hope'],
    ['cape-route', 'Las navieras eligen la ruta por el cabo de Buena Esperanza'],
    ['cape-route', 'Buques rodean el cabo de Buena Esperanza'],
    ['panama-route', 'Exporters choose the Panama Canal route'],
    ['panama-route', 'Los exportadores eligen la ruta del canal de Panamá'],
    ['gulf-east-asia', 'Tankers on the Hormuz–Malacca route pay more'],
    ['gulf-east-asia', 'Persian Gulf to Asia shipping route gets longer'],
    ['gulf-east-asia', 'La ruta marítima del golfo Pérsico a Asia se encarece'],
    ['northern-sea-route', 'Northern Sea Route opens for the summer'],
    ['northern-sea-route', 'La Ruta Marítima del Norte abre en verano'],
  ];
  for (const [id, title] of cases) {
    assert.deepEqual(named(title), [id], title);
    assert.deepEqual(named('Morning briefing', title.toUpperCase()), [id], `${title} in a summary`);
  }
  assert.deepEqual(new Set(cases.map(([id]) => id)), new Set(infrastructure.map((item) => item.id)), 'every item has a case');
});

test('similar names, short forms and parts of words are not matched', () => {
  const others = [
    'BTC falls after a record week', 'Water comes from the tap again', 'La negociación queda rota', 'Staff ask for a new rota',
    'Storm nears the island of Rota', 'Portsmouth win at home', 'Portsmouth Naval Shipyard in Maine hires staff', 'A digital Pearl Harbor, says the minister', 'Pearl Harbor film stars Hickam',
    'Suez Canal reopens to large ships', 'El estrecho de Ormuz se reabre', 'Strait of Malacca traffic slows', 'El canal de Panamá limita el paso',
    'Yokosuka elects a mayor', 'Stirling council meets in Scotland', 'Djibouti holds an election', 'Power of Siberia 2 talks continue', 'Fuerza de Siberia II sigue sin acuerdo',
    'Bolivia and Brazil sign a trade deal', 'Northern Ireland sea route to Scotland closes', 'La ruta del mar del Norte une dos puertos',
    'Alaska oil sale opens', 'Baku-Tbilisi-Kars railway carries grain',
    'Baku–Tbilisi–Erzurum gas pipeline is repaired', 'Suez city opens a museum', 'Cape Town elects a mayor', 'Panama elects a president', 'Boat trips leave from Hormuz island',
    'Presumed pipeline fault is found', 'PreYokosukan pottery goes on show',
  ];
  for (const title of others) assert.deepEqual(named(title), [], title);
});

test('a place or a journey that is not the base or the sea route is not matched', () => {
  const others = [
    'Festival opens in Rota, Spain', 'La feria llega a Rota, Cádiz', 'La estación de Rota estrena autobuses', 'Ferry leaves Yokosuka port',
    'Asia–Europe trade route gets busier', 'Asia to Europe shipping route costs rise', 'Persian Gulf to Asia flights resume', 'Persian Gulf–Asia talks open',
    'Persian Gulf to East Asia air route reopens', 'La ruta del golfo Pérsico a Asia suma vuelos', 'Migrants avoid the Panama route', 'Airline drops its Panama route',
    'La ruta de Panamá suma vuelos', 'Un paseo por el cabo de Buena Esperanza', 'La ruta marítima del norte de España suma barcos', 'Photos show the power of Siberia’s winter',
  ];
  for (const title of others) assert.deepEqual(named(title), [], title);
});

test('a story that names two routes is matched to both', () => {
  assert.deepEqual(named('Ships leave the Suez route and sail around the Cape of Good Hope'), ['asia-europe-suez', 'cape-route']);
});

test('no list of separators in a pattern is a range of characters by accident', () => {
  for (const { id, match } of infrastructure) {
    for (const [list] of match.source.matchAll(/\[[^\]]*\]/g)) assert.doesNotMatch(list, /[^[]-[^\]]/, `${id} ${list}`);
  }
  assert.deepEqual(named('Pearl Harbor film stars Hickam'), []);
  for (const dash of ['-', '–', ' ', ' – ']) assert.deepEqual(named(`Pearl Harbor${dash}Hickam opens its gates`), ['pearl-harbor'], dash);
});

test('patterns keep no state between stories', () => {
  for (const { id, match } of infrastructure) assert.ok(match instanceof RegExp && match.unicode && match.ignoreCase && !match.global && !match.sticky, id);
  assert.equal(storiesNaming({ match: /x/u }, []).length, 0);
});

test('texts are short general background, without figures, live status or tactical detail', () => {
  for (const { id, name, text } of infrastructure) {
    assert.ok(text.length >= 60 && text.length <= 260 && text.endsWith('.'), id);
    assert.doesNotMatch(`${name} ${text}`, /[:;\d]|undefined/, id);
    assert.doesNotMatch(text, /\b(?:currently|now|today|vulnerab\w+|weak\w*|targets?|attack\w*|patrols?|squadrons?|warships?|submarines?|missiles?|troops|personnel|capacity|coordinates|latitude|longitude|pump(?:ing)? stations?)\b/i, id);
  }
});
