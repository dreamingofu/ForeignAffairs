import test from 'node:test';
import assert from 'node:assert/strict';
import { countriesIn } from '../src/context/actors.js';
import directory from '../src/countries/directory.json' with { type: 'json' };
import { estimateLocation, estimateTopic, matchTerm } from '../src/lib/estimate.js';
import { whyPoints } from '../src/context/why.js';
import { isSpanish } from '../src/lib/language.js';
import { startingMode } from '../src/lib/mode.js';

const place = (title, summary = '') => estimateLocation(title, summary);

/* ---------- First visit ---------- */

test('Live opens first, and a stored choice of Demo is kept', () => {
  assert.equal(startingMode(null), 'live');
  assert.equal(startingMode('live'), 'live');
  assert.equal(startingMode('demo'), 'demo');
  assert.equal(startingMode({ odd: 1 }), 'live');
});

test('explicit mode in the URL overrides the stored choice for that visit', () => {
  assert.equal(startingMode(null, '?mode=demo'), 'demo');
  assert.equal(startingMode('live', '?mode=demo'), 'demo');
  assert.equal(startingMode('demo', '?mode=live'), 'live');
  assert.equal(startingMode('demo', '?mode=unknown'), 'demo');
});

/* ---------- Places ---------- */

test('a city that is named wins over a capital that only speaks', () => {
  assert.equal(place('Russian strikes kill three in southern Ukrainian city', 'Strikes on the city of Zaporizhzhia killed three. A truce Moscow and Kyiv have agreed to is next.').name, 'Zaporizhzhia, Ukraine');
});

test('names inside longer names do not count', () => {
  assert.equal(place('Wildfire grows in New Mexico'), null);
  assert.equal(place('Leaders of Latin America meet'), null);
  assert.equal(place('Oil spill in Gulf of Mexico'), null);
  assert.equal(place('Ships cross the Indian Ocean'), null);
  assert.equal(place('Vote in Northern Ireland').name, 'United Kingdom');
  assert.equal(place('Floods in the Dominican Republic').name, 'Dominican Republic');
  assert.equal(place('Clinics close in South Sudan').name, 'South Sudan');
});

test('people and US states that share a country’s name are not that country', () => {
  assert.equal(place('Michael Jordan opens clinic'), null);
  assert.equal(place('Jordan Peterson gives talk'), null);
  assert.equal(place('Storm in Atlanta, Georgia, as governor speaks'), null);
  assert.equal(place('Georgia votes', 'Crowds in Tbilisi').name, 'Georgia');
  assert.equal(place('Chad closes border').name, 'Chad');
});

test('two equally likely places are both named, and a list in the summary gives none', () => {
  const both = place('Pakistan and Iran reopen border crossing');
  assert.deepEqual([both.name, both.also], ['Pakistan', ['Iran']]);
  assert.equal(place('Can robots help schools?', 'From classrooms in Kenya to laboratories in Ethiopia'), null);
  assert.equal(place('Spain, Italy and Greece condemn tariffs'), null, 'three or more tied headline places do not settle where');
  assert.equal(place('US strike on Cuba').also, undefined);
  assert.equal(place('Kyiv power fails', 'Ukraine says').also, undefined, 'a city and its own country agree');
});

test('brands, food words and Spanish US-state cues are not treated as places', () => {
  assert.equal(place('Turkish Airlines adds flights'), null);
  assert.equal(place('Best Roast Turkey Recipe for the holidays'), null);
  assert.equal(place('Tormenta en el estado de Georgia según el gobernador'), null);
  assert.equal(place('Receta de ceviche con zumo de Lima'), null);
});

test('an organisation named after a country is not a place', () => {
  assert.equal(place('Astronauts fix pump', 'The Canadian Space Agency said so'), null);
  assert.equal(place('Report ranks costliest disasters', 'A report by British NGO Christian Aid'), null);
});

test('abbreviations with dots are read', () => {
  assert.deepEqual(countriesIn('U.S. and Kenya sign pact', '', directory).map((c) => c.country.slug), ['united-states', 'kenya']);
  assert.equal(place('Storm hits the U.S.').name, 'United States');
});

test('a city in the headline is a place, not a nationality', () => {
  assert.equal(place('Nairobi floods kill four').basis, 'headline');
});

/* ---------- Spanish ---------- */

test('recognises Spanish from its common words, not from a name', () => {
  for (const text of ['El Gobierno de Cuba denuncia un ataque de Estados Unidos', 'Terremoto en Chile deja 12 muertos', '¿Qué pasó en La Habana?', 'Sanciones contra Irán']) assert.ok(isSpanish(text), text);
  for (const text of ['El Niño-linked heatwave in Bolivia kills 13', 'Los Angeles fire spreads', 'El Salvador votes on new law', 'Cuba’s Díaz-Canel meets UN chief', 'Governo do Brasil não aceita acordo em São Paulo', 'De la Rosa wins', '']) assert.ok(!isSpanish(text), text);
});

test('Spanish headlines get a place, topic and countries', () => {
  assert.equal(place('Estados Unidos ataca un astillero en La Habana').name, 'Havana, Cuba');
  assert.equal(place('Un ataque ruso en Ucrania deja tres muertos').name, 'Ukraine');
  assert.equal(place('Un piloto ucraniano muere en un accidente en Nigeria').name, 'Nigeria');
  assert.equal(place('La embajada rusa emite un comunicado'), null);
  assert.equal(place('Terremoto en Japón').name, 'Japan');
  assert.equal(place('Ataque en Járkov deja dos heridos').name, 'Kharkiv, Ukraine');
  assert.equal(estimateTopic('Terremoto en Chile deja 12 muertos'), 'Climate');
  assert.equal(estimateTopic('Un terremoto sacude el norte de Chile'), 'Climate');
  assert.equal(estimateTopic('Ataque con misiles en la frontera'), 'Security');
  assert.equal(estimateTopic('Nuevos aranceles y sanciones al comercio'), 'Trade');
  assert.equal(estimateTopic('Elecciones presidenciales este domingo'), 'Politics');
  assert.equal(matchTerm('La Unión Europea aprueba nuevas sanciones contra Rusia')?.id, 'sanctions');
  assert.equal(whyPoints({ title: 'La Unión Europea aprueba nuevas sanciones contra Rusia' })[0]?.word, 'sanciones');
  assert.deepEqual(countriesIn('El Gobierno de España habla con Rusia sobre Ucrania', '', directory).map((c) => c.country.slug), ['spain', 'russia', 'ukraine']);
});

test('ordinary Spanish child references do not match El Niño climate topic or glossary term', () => {
  for (const title of [
    'El niño de 11 años elegido como líder budista de Mongolia',
    'Christopher Robin, el niño que inspiró los libros',
    'El nino de 8 anos gana concurso de ajedrez',
  ]) {
    assert.notEqual(estimateTopic(title), 'Climate', title);
    assert.notEqual(matchTerm(title)?.id, 'elNino', title);
  }
  for (const title of [
    'El Niño-linked heatwave in Bolivia kills 13',
    'El fenómeno de El Niño afecta a Perú',
    'El Nino brings heavy rain to Ecuador',
  ]) {
    assert.equal(estimateTopic(title), 'Climate', title);
    assert.equal(matchTerm(title)?.id, 'elNino', title);
  }
});

test('Spanish detection catches common news headlines without catching English or Portuguese', () => {
  for (const text of ['Sismo en Oaxaca deja heridos', 'Tensión entre Israel e Irán', 'Protestas contra el alza de precios']) {
    assert.ok(isSpanish(text), text);
  }
  assert.ok(!isSpanish('El Salvador elections draw crowds'));
  assert.ok(!isSpanish('O governo anunciou medidas em Lisboa'));
});
