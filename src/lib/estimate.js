import { places } from '../data/gazetteer.js';
import { glossary } from '../data/glossary.js';
import { sources } from '../data/sources.js';
import { isSpanish, wholeWords } from './language.js';
import { meansSomethingElse, namePattern, sameCountry } from './names.js';

// Everything here is a keyword heuristic. The interface labels its results as estimates.

function indexOf(language) {
  const byName = new Map(places.flatMap((p) => [...p.names, ...(language === 'es' ? p.es : [])].map((name) => [name, p])));
  return { byName, pattern: namePattern(byName.keys()) };
}
const indexes = { en: indexOf('en'), es: indexOf('es') };

const NEAR = {
  en: /\b(?:(?:in|on|near|at|off|inside|across|over|hits?|strikes?|struck)\s+(?:the |an? |northern |southern |eastern |western |central )?|(?:city|town|region|province|capital) of )$/i,
  es: /(?<![\p{L}\d])(?:en|sobre|contra|cerca de|hacia|ciudad de|sacude|golpea) (?:el |la |los |las )?(?:(?:norte|sur|este|oeste|centro) de )?$/iu,
};
const NATIONALITY = /(?:ans?|ians?|ish|ese|ch|sh|i|is|Greeks?|Thai|Dutch|Czech|Slovak|Swiss|Cypriot|Icelandic|Greenlandic|Kazakh|Uzbek|Kyrgyz|Tajik|Turkmen|Filipino|Argentine|Maltese|Togolese)$/;
// Places and people whose names only end like a nationality.
const NAMES = new Set(['Tehran', 'Amman', 'Abidjan', 'Erdogan', 'Taliban', 'Delhi', 'Mumbai', 'Modi', 'Karachi', 'Nairobi', 'Helsinki', 'Tbilisi', 'Hanoi', 'Bali', 'Abu Dhabi', 'Orban', 'Bangui']);
// "An Italian dog", "a Ukrainian pilot", or "un piloto ucraniano" says who, not where.
const WHO_AFTER = {
  en: /^\s+(?:man|woman|men|women|dog|cat|pilot|tourists?|cop|chef|actor|actress|singer|player|star|student|footballer|teenager|nationals?|citizens?|billionaire|Space Agency|embassy|consulate|ambassador|envoy|delegation|NGO|charity|newspaper|broadcaster|company|firm)\b/i,
  es: /^\s+(?:hombre|mujer|perro|piloto|turista|ciudadano|embajada|consulado|embajador|delegación|empresa|agencia|ong|diario|canal|ministro|diplomático|gobierno|autoridades)\b/i,
};
const WHO_BEFORE_ES = /(?<![\p{L}\d])(?:hombre|mujer|perro|piloto|turistas?|ciudadan[oa]s?|nacionales?|embajada|consulado|embajador[ae]?|delegaci[óo]n|empresa|compañía|agencia|ong|diario|cadena|ministro|diplomátic[oa]|gobierno|autoridades)\s+$/iu;

// Scores are ordered: named place in the headline, named place in the summary, then nationality alone.
function scores(text, inTitle, language) {
  const { byName, pattern } = indexes[language];
  const best = new Map();
  for (const m of text.matchAll(pattern)) {
    const place = byName.get(m[0]);
    if (!place || meansSomethingElse(m[0], text, m.index)) continue;
    const before = text.slice(0, m.index);
    const after = text.slice(m.index + m[0].length);
    const near = NEAR[language].test(before);
    const nationality = m[0] !== place.names[0] && !place.city && !NAMES.has(m[0])
      && (place.es.includes(m[0]) && language === 'es' ? /^\p{Ll}/u.test(m[0]) : NATIONALITY.test(m[0]));
    if (nationality && !near && (WHO_AFTER[language].test(after) || (language === 'es' && WHO_BEFORE_ES.test(before)))) continue;
    let value = nationality ? (near ? 4 : 1) : 4;
    if (inTitle) value += nationality && !near ? 0.5 : 4;
    if (near && !nationality) value += 2;
    if (place.city) value += 1.5;
    if (place.actor) value -= 3;
    const basis = nationality ? 'nationality' : inTitle ? 'headline' : 'summary';
    if (!best.has(place) || value > best.get(place).value) best.set(place, { value, at: m.index + (inTitle ? 0 : 1000), basis, near, place });
  }
  return [...best.values()];
}

/**
 * Best guess at where a story is set, or null when the text is silent or ambiguous.
 * `also` names another place in the headline that is just as likely.
 */
export function estimateLocation(title, summary = '', source = null) {
  const declared = source ? sources.find((s) => s.id === source)?.language : null;
  const language = declared?.startsWith('es') || isSpanish(`${title} ${summary}`) ? 'es' : 'en';
  const found = [...scores(title, true, language), ...scores(summary, false, language)].sort((a, b) => b.value - a.value || a.at - b.at);
  const [first] = found;
  if (!first) return null;
  // "A Ukrainian city" in the headline is made precise by the city that the summary names.
  const winner = (first.basis === 'nationality' && found.find((f) => f.place.city && f.near && sameCountry(f.place.label, first.place.label))) || first;
  const { label: name, lat, lng } = winner.place;
  const rivals = found.filter((f) => f.value === first.value && !sameCountry(f.place.label, name));
  const distinctRivals = [...new Set(rivals.map((f) => f.place.label))];
  // A list of countries in the summary, two nationalities, or 3+ tied headline places with no preposition does not say where.
  if (distinctRivals.length && (
    winner.basis === 'summary'
    || (winner.basis === 'nationality' && !winner.near)
    || (distinctRivals.length >= 2 && !winner.near)
  )) return null;
  const also = distinctRivals.slice(0, 2);
  return { name, lat, lng, basis: winner.basis, ...(also.length && { also }) };
}

// Wording that looks alarming but means something else. It is blanked before anything is scored.
const FIGURATIVE = new RegExp([
  'heart attacks?', 'panic attacks?', 'attack ads?', 'fighting to', '(?:trade|tariff|price|bidding|culture|cold|star|world) wars?(?: (?:one|two|ii?))?', 'wars? of words',
  'war (?:powers|chests?|rooms?|museums?|memorials?|films?|novels?|crimes?|veterans?)', 'war on (?:drugs|waste|plastic|obesity|crime|poverty)', '(?:pre|post)-?war',
  'box[- ]office bombs?', 'bath bombs?', 'photo ?bomb\\w*', 'death (?:sentences?|penalty|row|threats?|valley)', 'dead (?:sea|heat|end|line)s?', 'diplomatic coup', 'coup de grace',
  'shooting stars?', '(?:film|video|photo) shooting', 'kill(?:s|ed|ing)? (?:the |a )?(?:bill|deal|proposal|plan|time)',
  'str(?:ikes?|uck|iking) (?:an? |the )?(?:\\w+ )?(?:deals?|agreements?|accords?|balance|chord|tone)',
  '(?:rig|do|ride|win|live|fight|vote|sink) (?:and|or) die', '(?:do|ride|win|live)-or-die', 'never say die', 'die[- ]hard', 'to die for',
  '(?:general|rail|train|bus|tube|hunger|labou?r|transport|pilots?|teachers?|doctors?|nurses?|drivers?|workers?)[’\']?s?[’\']? strikes?',
  'strikes? (?:on|over) (?:mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|pay|pensions|wages)',
  'di(?:es|ed) (?:peacefully|(?:at |aged )(?:the age of )?\\d+)(?! (?:after|when|in (?:an? )?(?:attack|crash|strike|shooting)))',
  // Spanish figurative wording and labour strikes.
  'ataques? al coraz[óo]n', 'ataques? de p[áa]nico', 'guerra (?:comercial|arancelaria|de precios|cultural|fr[ií]a|de palabras)',
  'pena de muerte', 'huelga(?:s)? (?:de |general)?(?:maestros?|profesores?|m[ée]dicos?|conductores?|trabajadores?|transporte|hambre)?',
  'muere (?:en paz|a los \\d+ a[ñn]os)',
].map((p) => `(?<![\\p{L}\\d])${p}(?![\\p{L}\\d])`).join('|'), 'giu');

const NATION = 'US|American|Russian|Israeli|Iranian|Ukrainian|Saudi|Turkish|Indian|Pakistani|Chinese|British|French';
/** Checked in this order. `why` completes the sentence “word” … */
const SIGNALS = [
  { level: 'high', kind: 'death', why: 'reports loss of life', words: 'dead|deadly|deadliest|dies?|died|deaths?|kill(?:s|ed|ing)?|massacre|famine|muert[oa]s?|muere|muri[óo]|murieron|fallecid[oa]s?|falleci[óo]|fallecieron|masacre|hambruna' },
  { level: 'high', kind: 'force', why: 'describes violence or military force', words: `war|air ?strikes?|strikes? (?:on|hit|kill|target)|(?:${NATION}|military|precision|drone|missile|naval|retaliatory) strikes?|struck|(?<!cyber[- ])attack(?:s|ed)?|bomb(?:ed|ings?)|shooting|invasion|explosion|coup|guerra|ataques?|ataca|bombardeos?|tiroteo|invasi[óo]n|explosi[óo]n|golpe de estado` },
  { level: 'high', kind: 'hazard', why: 'describes a major natural hazard', words: 'earthquake|terremotos?|sismos?' },
  { level: 'medium', kind: 'civilian', why: 'describes harm or disruption to civilians', words: 'injur(?:ed|es|ies|y)|wounded|hospitali[sz]ed|casualties|displaced|flee(?:s|ing)?|fled|evacuat\\w*|stranded|hostages?|outages?|herid[oa]s?|hospitalizad[oa]s?|desplazad[oa]s?|huyen|huyeron|evac[úu]an?|evacuar|rehenes?|apag[óo]n|apagones' },
  { level: 'medium', kind: 'tension', why: 'points to tension or escalation', words: '(?<!de-)escalat\\w*|retaliat\\w*|mobili[sz](?:es|ed|ation)|cyber-?attacks?|missiles?|bombs?|troops|conflict|fighting|clash(?:es)?|threat\\w*|warns?|ceasefire|escalada|represalia|ciberataques?|misiles?|bombas?|tropas?|conflicto|combates?|enfrentamientos?|amenazas?|advierte|tregua|alto el fuego' },
  { level: 'medium', kind: 'hazard', why: 'describes a natural hazard or accident', words: 'storms?|floods?|flooding|wildfires?|heatwave|hurricane|typhoon|eruption|crash|outbreak|tormentas?|inundaciones|inundaci[óo]n|incendios?|ola de calor|hurac[áa]n|tif[óo]n|erupci[óo]n|choque|brote' },
  { level: 'medium', kind: 'politics', why: 'describes unrest or government pressure', words: 'protests?|sanctions?|tariffs?|crisis|detained|arrest(?:s|ed)?|emergency|protestas?|sanciones|aranceles|detenid[oa]s?|arrestad[oa]s?|emergencia' },
].map((s) => ({ ...s, regex: wholeWords(s.words, 'gi') }));

const NUMBER = '(?:(?!(?:19|20)\\d\\d\\b)\\d[\\d,]*|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens|hundreds|thousands|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|docenas|cientos|miles)';
const TOLL = new RegExp(`(?<![\\p{L}\\d])${NUMBER} (?:people |others |civilians |children |personas )?(?:dead|killed|die[ds]?|muert[oa]s?|fallecid[oa]s?|murieron|fallecieron)(?![\\p{L}\\d])|(?<![\\p{L}\\d])(?:kill(?:s|ed|ing)?|deaths? of|deja(?:n)?(?: al menos)?|mat[óo] a) (?:at least |more than |over |nearly |about |around |some )?${NUMBER}(?: muert[oa]s?| personas)?(?![\\p{L}\\d])`, 'giu');

const NEGATED = /(?<![\p{L}\d.,])(?:(?:no|not|without|never|zero|0|sin|ning[úu]n[oa]?|no hay)(?! (?:end|only|let-up|sign)\b)(?: [\p{L}’'-]+){0,2}|no ?(?:one|body|nadie)(?: [\p{L}]+){0,3})\s*$/iu;
const DENIED = /(?<![\p{L}\d])(?:den(?:y|ies|ied|ying)|nieg[ao]n?|neg[óo]|desmiente[n]?)(?: [\p{L}\d,’'-]+){0,4}\s*$/iu;
const PREVENTED = /(?<![\p{L}\d])(?:avert|avoid|prevent|foil|thwart|rul(?:e|es|ed|ing) out|evit[ao]n?|frustr[ao]n?|descart[ao]n?)(?:s|ed|ing)?(?: [\p{L}’'-]+){0,3}\s*$/iu;
// Only "may" is case-sensitive, because "May" is a month.
const POSSIBLE = /(?<![\p{L}\d])(?:[Ww]arn(?:s|ed|ing)?|[Tt]hreat(?:s|ens?|ened|ening)?|[Cc]ould|may|[Mm]ight|[Ww]ould|[Pp]lan(?:s|ned|ning)?|[Ff]ears?|[Rr]isks?|[Ii]f|[Pp]otential|[Pp]ossible|[Pp]odr[íi]a[n]?|[Aa]dvierte[n]?|[Tt]eme[n]?|[Rr]iesgo|[Pp]osible)(?![\p{L}\d])/u;
const NOT_YET = /^ (?:(?:was|were|is) )?(?:averted|avoided|foiled|thwarted|ruled out|threats?|plots?|fears?|warnings?|drills?|exercises?|evitad[oa]|frustrad[oa]|descartad[oa])\b/i;
// "Cuba warns that US strikes threaten the region": the strikes are the cause of the warning, not its subject.
const ALREADY = /^ (?:threatens?|risks?|has|have|are|were|hit|killed|caused|left|amenaza[n]?|dej[óo]|caus[óo])\b/i;
const PAST_BEFORE = /(?<![\p{L}\d])(?:\w+ (?:years?|decades?|centur(?:y|ies)) (?:after|since|on from)|anniversary of|look(?:s|ing)? back|commemorat\w+|hace (?:\w+ )?(?:a[ñn]os?|d[ée]cadas?)|aniversario de)(?![\p{L}\d])/iu;
const PAST_AFTER = /^[^.!?]{0,30}\b(?:(?:years?|decades?|centur(?:y|ies)) (?:ago|on))\b|^ anniversary\b/i;
const YEAR_BEFORE = /(?<![\p{L}\d])(?:in|of|the|en|de) (1\d{3}|20\d\d)(?![\p{L}\d])/i;
const YEAR_AFTER = /^[^.!?]{0,30}(?:in|of|en|de) (1\d{3}|20\d\d)(?![\p{L}\d])/i;
/** In January and February, last year still counts as recent. */
const recentYear = (now) => new Date(now - 60 * 86400e3).getUTCFullYear();

const BACKGROUND = /^(?:opinion|opini[óo]n|comment|editorial|analysis|an[áa]lisis|viewpoint|essay|letters?|podcast|quiz|review|fact.?check|in pictures)(?![\p{L}\d])|\b(?:how we got here|look(?:s|ing)? back)\b/iu;
const AFTERMATH = wholeWords('jailed for|sentenced (?:to|for)|executes?|executed|on trial (?:over|for)|convicted of|funeral held for|condenad[oa] por|juicio por|ejecut[ao] a|funeral por');
const NEW_ATTACK_AT_EVENT = wholeWords('(?:attack|strike|bombing|blast|shooting)s? (?:kills?|hits?|strikes?|targets?)|(?:ataque|bombardeo|tiroteo) (?:deja|mata)');
const DRILL = wholeWords('drills?|exercises?|war ?games?|simulations?|simulacros?|maniobras?|ejercicio militar');
const UNHARMED = /(?<![\p{L}\d])(?:no|without|sin) (?:\w+ ){0,2}(?:casualties|injuries|deaths|herid[oa]s|muert[oa]s|v[íi]ctimas)(?![\p{L}\d])|\bno ?one (?:was |is )?(?:hurt|injured|killed)\b/iu;
const UNCONFIRMED = wholeWords('alleged(?:ly)?|unconfirmed|unverified|disputed|reportedly|presunt[oa]s?|supuest[oa]s?|sin confirmar|no confirmad[oa]');

/** Why a word does not count in full here, or null when it does. */
function discount(text, at, word, since) {
  // Only the same clause can change a word's meaning. "No arrests after attack" says nothing against the attack.
  const before = text.slice(0, at).split(/[;:!?–—]|[.,](?!\d)|\b(?:after|following|follow|since|as|when|despite|amid|over|tras|despu[ée]s de)\b/i).at(-1);
  const pastBefore = text.slice(0, at).split(/[;:!?–—]|[.,](?!\d)/).at(-1);
  const after = text.slice(at + word.length);
  if (NEGATED.test(before)) return { to: null, note: 'is mentioned as something that did not happen' };
  const year = pastBefore.match(YEAR_BEFORE)?.[1] ?? after.match(YEAR_AFTER)?.[1];
  if (PAST_BEFORE.test(pastBefore) || PAST_AFTER.test(after) || (year && Number(year) < since)) return { to: null, note: 'refers to an earlier event' };
  if (DENIED.test(before)) return { to: 'medium', note: 'is a claim that one side denies' };
  if (PREVENTED.test(before) || (POSSIBLE.test(before.slice(-48)) && !ALREADY.test(after)) || NOT_YET.test(after)) return { to: 'medium', note: 'is described as planned, possible or prevented' };
  return null;
}

const RANK = { high: 2, medium: 1, low: 0 };
const unique = (list) => [...new Set(list)];

const ROUNDUP_FIRST = /(?<![\p{L}\d])First,\s+/u;
const ROUNDUP_THEN = /\.\s+Then,\s+/u;

function roundupStart(text) {
  const first = text.match(ROUNDUP_FIRST);
  if (!first) return -1;
  const afterFirst = first.index + first[0].length;
  const then = text.slice(afterFirst).match(ROUNDUP_THEN);
  return then ? afterFirst + then.index : -1;
}

/**
 * A level with the reasons for it, in words a reader can check against the text.
 * `matched` is the first word that set the level. `literal` is the text without the words that were ruled out.
 */
export function explainSeverity(text, now = Date.now()) {
  const since = recentYear(now);
  const ruledOut = [];
  const blank = (word) => ' '.repeat(word.length);
  // Two-item roundup summaries ("First, ... . Then, ...") attach an unrelated story after "Then,".
  const cut = roundupStart(text);
  let literal = cut >= 0
    ? `${text.slice(0, cut)}${blank(text.slice(cut))}`
    : text;
  if (cut >= 0) ruledOut.push('A later item in this roundup summary was ignored so another story does not set this level.');
  literal = literal.replace(FIGURATIVE, (word) => {
    ruledOut.push(`“${word}” was ignored, because it does not describe an attack or a disaster here.`);
    return blank(word);
  });
  const scanned = literal;
  const found = [];
  for (const { regex, level, kind, why } of SIGNALS) {
    for (const m of scanned.matchAll(regex)) {
      let less = discount(scanned, m.index, m[0], since);
      if (less?.to === level) less = null; // A warning or a threat is already scored as one.
      if (less) ruledOut.push(`“${m[0]}” ${less.note}.`);
      const counted = less ? less.to : level;
      if (counted) found.push({ word: m[0], at: m.index, level: counted, kind, why, lowered: Boolean(less) });
      else literal = literal.slice(0, m.index) + blank(m[0]) + literal.slice(m.index + m[0].length);
    }
  }
  found.sort((a, b) => a.at - b.at);

  let level = found.reduce((top, f) => (RANK[f.level] > RANK[top] ? f.level : top), 'low');
  const main = found.find((f) => f.level === level && !f.lowered) ?? found.find((f) => f.level === level);
  const toll = [...literal.matchAll(TOLL)].find((m) => !discount(scanned, m.index, m[0], since));
  const reasons = [];
  if (toll) reasons.push(`“${toll[0].trim()}” gives a number of deaths.`);
  else if (main && !main.lowered) reasons.push(`“${main.word}” ${main.why}.`);
  const civilian = found.find((f) => f.kind === 'civilian' && f !== main && !f.lowered);
  if (civilian) reasons.push(`“${civilian.word}” ${civilian.why}.`);
  const tension = found.find((f) => /escalat|retaliat|mobili|represalia/i.test(f.word) && f !== main && !f.lowered);
  if (tension) reasons.push(`“${tension.word}” ${tension.why}.`);

  if (level === 'high' && !toll && BACKGROUND.test(text)) {
    level = 'medium';
    reasons.push('It reads as background, opinion or fact-checking, not a new event, so it is one level lower.');
  } else if (level === 'high' && AFTERMATH.test(text) && !NEW_ATTACK_AT_EVENT.test(text)) {
    level = 'medium';
    reasons.push('It reports a court case, a sentence or a funeral for past violence, not a new attack, so it is one level lower.');
  } else if (level === 'high' && !toll && DRILL.test(text)) {
    level = 'medium';
    reasons.push('It describes a drill or simulation rather than a real attack or disaster, so it is one level lower.');
  } else if (level === 'high' && !toll && found.every((f) => f.level !== 'high' || f.kind === 'hazard') && UNHARMED.test(text)) {
    level = 'medium';
    reasons.push('The text says nobody was hurt, so it is one level lower.');
  }
  if (found.length && /^[^.!]*\?/.test(text)) reasons.push('The headline asks a question, so the level reflects the subject and not a confirmed development.');
  if (found.length && UNCONFIRMED.test(text)) reasons.push('The wording signals an unconfirmed or disputed claim rather than a verified event.');
  reasons.push(...unique(ruledOut).slice(0, 2));
  if (!found.length) reasons.unshift('No words about current deaths, violence, disasters or unrest were found.');
  return { level, matched: main?.word.toLowerCase() ?? null, reasons: unique(reasons), literal };
}

export function estimateSeverity(text) {
  const { level, matched } = explainSeverity(text);
  return { level, matched };
}

const EL_NINO = wholeWords('El Ni[ñn]o', '');
const TOPICS = [
  ['Security', wholeWords('war|military|strikes?|attack\\w*|missiles?|troops|bomb\\w*|ceasefire|conflict|drones?|hezbollah|hamas|shooting|guerra|militar|ataques?|misiles?|tropas?|bombardeos?|tregua|alto el fuego|conflicto|tiroteo')],
  ['Climate', wholeWords('climate|storms?|flood\\w*|wildfires?|heatwave|hurricane|typhoon|drought|volcano|eruption|earthquake|avalanches?|clima|tormentas?|inundaciones|incendios?|ola de calor|hurac[áa]n|tif[óo]n|sequ[ií]a|volc[áa]n|erupci[óo]n|terremotos?|sismos?'), EL_NINO],
  ['Trade', wholeWords('trade|tariffs?|shipping|exports?|imports?|sanctions?|port|comercio|aranceles|exportaciones|importaciones|sanciones|puerto')],
  ['Energy', wholeWords('energy|oil|gas|nuclear|electricity|power outages?|energ[ií]a|petr[óo]leo|electricidad|apagones?')],
  ['Economy', wholeWords('econom\\w+|inflation|bank\\w*|market|currency|store|jobs|econom[ií]a|inflaci[óo]n|bancos?|mercado|moneda|empleo')],
  ['Politics', wholeWords('elections?|vote|president|prime minister|parliament|government|minister|democrats|republicans|court|un|elecciones|voto|presidente|primer ministro|parlamento|gobierno|ministro|tribunal|onu')],
];
export const estimateTopic = (text) => TOPICS.find(([, ...patterns]) => patterns.some((pattern) => pattern.test(text)))?.[0] ?? 'Society';

const ES_TERMS = {
  sanctions: 'sanciones|embargo',
  tariff: 'aranceles?',
  ceasefire: 'tregua|alto el fuego',
  inflation: 'inflaci[óo]n|costo de vida',
  coup: 'golpe de estado|junta militar',
  refugee: 'refugiad[oa]s?|asilo',
  extradition: 'extradici[óo]n',
  internationalLaw: 'derecho internacional|cr[ií]menes de guerra',
  airstrike: 'ataques? a[ée]reos?|bombardeos?',
  humanitarian: 'ayuda humanitaria',
  veto: 'consejo de seguridad|veto',
  mandate: 'elecciones?|elecci[óo]n',
  coalition: 'coalici[óo]n',
  interestRate: 'tasas? de inter[ée]s|banco central',
  nato: 'otan|defensa colectiva',
  foodSecurity: 'seguridad alimentaria|hambruna',
  chokepoint: 'estrecho',
  corridor: 'corredor comercial',
  aquifer: 'acu[ií]fero',
  lossDamage: 'p[ée]rdidas y da[ñn]os',
};
const terms = Object.entries(glossary).map(([id, t]) => ({
  id,
  ...t,
  regex: wholeWords([t.match ?? t.term, ES_TERMS[id]].filter(Boolean).join('|'), id === 'elNino' ? '' : 'i'),
}));

/** Glossary entry whose wording appears in the story. Headline matches win. */
export function matchTerm(title, summary = '') {
  return terms.find((t) => t.regex.test(title)) ?? terms.find((t) => t.regex.test(summary)) ?? null;
}
