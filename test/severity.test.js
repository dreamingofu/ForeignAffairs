import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateSeverity, explainSeverity } from '../src/lib/estimate.js';

const level = (text) => explainSeverity(text).level;
const reasons = (text) => explainSeverity(text).reasons.join(' ');

test('the short estimate always agrees with the explained one', () => {
  for (const text of ['Four dead after storms', 'No deaths reported after storm', 'Puppy visits Vatican', 'Heart attack risk falls']) {
    const { level: l, matched } = explainSeverity(text);
    assert.deepEqual(estimateSeverity(text), { level: l, matched });
  }
});

test('every estimate gives at least one reason in words', () => {
  for (const text of ['Four dead after storms', 'Puppy visits Vatican', 'Floods close roads']) assert.ok(explainSeverity(text).reasons[0].length > 20, text);
  assert.match(reasons('Organisers detained after 21 die at concert crush'), /“21 die”/);
});

test('negated harm does not raise severity', () => {
  assert.equal(level('Ferry runs aground, no deaths reported'), 'low');
  assert.equal(level('Nobody was killed when the bridge closed'), 'low');
  assert.equal(level('Village celebrates a year without attacks'), 'low');
  assert.match(reasons('Ferry runs aground, no deaths reported'), /“deaths”.*did not happen/);
  // Words that only look like a negation.
  assert.equal(level('No end to war in Sudan'), 'high');
  assert.equal(level('No arrests after attack in Kenya'), 'high');
  assert.equal(level('No deal to end war'), 'high');
});

test('possible, prevented or denied violence is not scored as violence that happened', () => {
  for (const text of ['Zelenskyy warns Russia planning significant missile attack', 'Police foil bomb attack in Berlin', 'Iran denies attack on tanker', 'Diplomats race to prevent war']) {
    assert.equal(level(text), 'medium', text);
  }
  assert.equal(level('Fears over what could follow US strikes The US strike on a shipyard left people uncertain'), 'high');
});

test('figurative and unrelated uses are ignored, and the reason says so', () => {
  for (const text of ['Heart attack risk falls with exercise', 'Film is a box office bomb', 'Leaders trade blows in war of words', 'US strikes deal with Japan', 'Teachers’ strike on Monday closes classrooms', 'War museum opens new wing']) {
    assert.equal(level(text), 'low', text);
  }
  assert.match(reasons('Heart attack risk falls with exercise'), /“heart attack”/i);
  assert.equal(level('Google says code stolen in wave of cyber-attacks'), 'medium');
});

test('an obituary of one person is not a mass-casualty event', () => {
  assert.equal(level('Adoption rights campaigner dies aged 93'), 'low');
  assert.equal(level('Boy dies aged 9 after attack in Kenya'), 'high');
});

test('past events and background pieces score lower than new ones', () => {
  assert.equal(level('One year after the deadly fire in Crans-Montana, survivors rebuild'), 'low');
  assert.equal(level('In 1962 war seemed close, letters show'), 'low');
  assert.equal(level('How we got here: 7 moments. After a US strike on Cuba, we look back at the rivalry'), 'medium');
  assert.equal(level('Opinion: The attack on Cuba was a mistake'), 'medium');
  assert.equal(level('Fact check: Old videos falsely linked to US attack on Cuba'), 'medium');
  // A new toll is never discounted by a passing mention of the past.
  assert.equal(level('A year after the war began, strikes kill 12'), 'high');
  assert.equal(level('Earthquake kills 40, the worst since 1962'), 'high');
});

test('a question about a recent event keeps its level, with a note', () => {
  assert.equal(level('Why has the US struck Cuba and what do we know so far?'), 'high');
  assert.match(reasons('Why has the US struck Cuba and what do we know so far?'), /question/);
});

test('civilian harm and escalation count without a death', () => {
  assert.equal(level('Thousands flee fighting near border'), 'medium');
  assert.equal(level('Dozens injured in market collapse'), 'medium');
  assert.equal(level('Border row escalates as army mobilises'), 'medium');
  assert.match(reasons('Thousands flee as attack hits town'), /civilians/);
  assert.equal(level('US strikes hit Cuba'), 'high');
});

test('a hazard that hurt nobody drops a level', () => {
  assert.equal(level('Earthquake shakes Chile, no injuries reported'), 'medium');
  assert.equal(level('Earthquake shakes Chile'), 'high');
});

test('zero and denied numbers are not tolls', () => {
  for (const text of ['0 people killed in bus crash', 'Zero deaths after storm']) {
    assert.equal(level(text), 'medium', text); // The crash and the storm still count.
    assert.doesNotMatch(reasons(text), /number of deaths/);
  }
  assert.equal(level('Officials deny 50 people died'), 'medium');
  assert.match(reasons('Officials deny 50 people died'), /denies/);
  assert.equal(level('10 people killed in bus crash'), 'high');
  assert.equal(level('5,000 people killed'), 'high');
});

test('a question about what could happen is not an event, and the month May is not a modal', () => {
  assert.equal(level('Could a war erupt?'), 'medium');
  assert.equal(level('Would an attack on the port change trade?'), 'medium');
  assert.equal(level('On 3 May attack in Kabul hurt dozens'), 'high');
});

test('an earlier year marks a past event, with grace just after New Year', () => {
  const at = (text, date) => explainSeverity(text, Date.parse(date)).level;
  assert.equal(at('The president died in 2023', '2026-12-29'), 'low');
  assert.equal(at('Forty killed in 2026 attack', '2026-12-29'), 'high');
  assert.equal(at('Forty people died in 2026', '2027-01-03'), 'high');
  assert.equal(at('Forty people died in 2026', '2027-06-03'), 'low');
});

test('Spanish headlines score severity and respect negation, denial and figurative wording', () => {
  assert.equal(level('Terremoto en Chile deja 12 muertos'), 'high');
  assert.equal(level('Un ataque ruso en Ucrania deja tres muertos'), 'high');
  assert.equal(level('Inundaciones en España obligan a evacuar a cientos'), 'medium');
  assert.equal(level('No hay muertos tras el terremoto en México'), 'medium');
  assert.equal(level('Rusia niega un ataque contra un barco'), 'medium');
  assert.equal(level('Huelga de maestros en Madrid cierra escuelas'), 'low');
  assert.equal(level('Líderes en una guerra comercial'), 'low');
  assert.equal(level('¿Podría estallar una guerra en la región?'), 'medium');
  assert.equal(level('Opinión El ataque en el puerto fue un error'), 'medium');
  assert.equal(level('Un niño muere en paz a los 93 años'), 'low');
  assert.match(reasons('Terremoto en Chile deja 12 muertos'), /muertos|Terremoto/);
});

test('unconfirmed or disputed wording adds an uncertainty note without inferring verification', () => {
  assert.match(reasons('Alleged attack kills five in border town'), /unconfirmed|disputed/i);
  assert.match(reasons('Disputed reports of strikes on port'), /unconfirmed|disputed/i);
  assert.match(reasons('Presunto ataque deja tres muertos en la capital'), /unconfirmed|disputed/i);
});

test('aftermath of old cases, drills and simulations do not rate high', () => {
  for (const text of [
    'Man jailed for killing 12 in market attack',
    'Japan executes man who stabbed 19 people to death',
    'Funeral held for commander killed in strike',
    'Ex-general on trial over massacre',
  ]) {
    assert.equal(level(text), 'medium', text);
  }
  assert.match(reasons('Man jailed for killing 12 in market attack'), /court case, a sentence or a funeral/);
  assert.equal(level('Attack kills 12 at funeral in Kabul'), 'high');
  assert.equal(level('Strike kills 5 as court meets'), 'high');
  assert.notEqual(level('Navy holds missile strike drill off Taiwan'), 'high');
  assert.notEqual(level('Simulacro de terremoto en México'), 'high');
  assert.equal(level('Al menos 5 personas murieron en un ataque en Kabul'), 'high');
  assert.equal(level('Miles de personas huyen de los combates en Sudán'), 'medium');
  assert.equal(level('El ferry encalló sin muertos ni heridos'), 'low');
});

test('slogan idioms with die do not raise severity while real counts still rate high', () => {
  for (const text of [
    'Nigeria voting slogan ‘Rig and die’ sparks debate',
    'Campaigners call the election a do or die moment',
    'Lawmakers face a do-or-die vote on funding',
    'Party rallies around never say die motto',
  ]) {
    assert.equal(level(text), 'low', text);
  }
  assert.equal(level('21 die in crowd crush at stadium'), 'high');
  assert.equal(level('Organisers detained after 21 die at concert crush'), 'high');
});

test('two-item roundup summaries do not assign a later story death toll to the headline', () => {
  const roundup = 'Trump plans to ban money transfers from the US to Somalia First, Somalia urges the US Trump administration to roll back plans to stop Somalis living in the United States from sending money back home to support their families. Then, the families of the victims of a stampede at the Yaoundé Military Stadium on December 26, which left at least 21 people dead…';
  assert.equal(level(roundup), 'low');
  assert.match(reasons(roundup), /roundup/i);
  assert.doesNotMatch(reasons(roundup), /21/);
  assert.equal(level('Stampede at stadium leaves at least 21 people dead'), 'high');
});
