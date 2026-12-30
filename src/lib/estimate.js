import { places } from '../data/gazetteer.js';
import { glossary } from '../data/glossary.js';

// Everything here is a keyword heuristic. The interface labels its results as estimates.

const index = places.map((p) => ({ ...p, regex: new RegExp(`\\b(${p.names.join('|')})\\b`, 'g') }));

const NEAR = /\b(in|on|near|at|off|inside|across|over|hits?|strikes?|struck)\s+(the |an? |northern |southern |eastern |western |central )?$/i;
const NATIONALITY = /(an|ans|ian|ians|ish|ese|ch|sh|i|is|Greeks?|Thai|Dutch|Czech|Slovak|Kazakh|Filipino|Argentine)$/;
// "An Italian dog" or "a Ukrainian pilot" says who, not where.
const WHO = /^\s+(man|woman|men|women|dog|cat|pilot|tourists?|cop|chef|actor|actress|singer|player|star|student|footballer|teenager|national|citizen|billionaire)\b/i;

// Scores are ordered: named place in the headline, named place in the summary, then nationality alone.
function score(text, place, inTitle) {
  let best = null;
  for (const m of text.matchAll(place.regex)) {
    const near = NEAR.test(text.slice(0, m.index));
    const nationality = m[0] !== place.names[0] && !place.city && NATIONALITY.test(m[0]);
    if (nationality && !near && WHO.test(text.slice(m.index + m[0].length))) continue;
    let value = nationality ? (near ? 4 : 1) : 4;
    if (inTitle) value += nationality && !near ? 0.5 : 4;
    if (near && !nationality) value += 2;
    if (place.city) value += 1.5;
    if (place.actor) value -= 3;
    const basis = nationality ? 'nationality' : inTitle ? 'headline' : 'summary';
    if (!best || value > best.value) best = { value, at: m.index + (inTitle ? 0 : 1000), basis, near, place };
  }
  return best;
}

/** Best guess at where a story is set, or null when the text is silent or ambiguous. */
export function estimateLocation(title, summary = '') {
  const found = index
    .flatMap((place) => [score(title, place, true), score(summary, place, false)])
    .filter(Boolean)
    .sort((a, b) => b.value - a.value || a.at - b.at);
  const [winner] = found;
  if (!winner) return null;
  const rival = found.find((f) => f.place !== winner.place);
  if (winner.basis === 'nationality' && !winner.near && rival?.value === winner.value) return null;
  const { label: name, lat, lng } = winner.place;
  return { name, lat, lng, basis: winner.basis };
}

// Wording that looks alarming but means something else. It is blanked before anything is scored.
const FIGURATIVE = new RegExp([
  'heart attacks?', 'panic attacks?', 'attack ads?', 'fighting to', '(?:trade|tariff|price|bidding|culture|cold|star|world) wars?(?: (?:one|two|ii?))?', 'wars? of words',
  'war (?:powers|chests?|rooms?|museums?|memorials?|films?|novels?|crimes?|veterans?)', 'war on (?:drugs|waste|plastic|obesity|crime|poverty)', '(?:pre|post)-?war',
  'box[- ]office bombs?', 'bath bombs?', 'photo ?bomb\\w*', 'death (?:sentences?|penalty|row|threats?|valley)', 'dead (?:sea|heat|end|line)s?', 'diplomatic coup', 'coup de grace',
  'shooting stars?', '(?:film|video|photo) shooting', 'kill(?:s|ed|ing)? (?:the |a )?(?:bill|deal|proposal|plan|time)',
  'str(?:ikes?|uck|iking) (?:an? |the )?(?:\\w+ )?(?:deals?|agreements?|accords?|balance|chord|tone)',
  '(?:general|rail|train|bus|tube|hunger|labou?r|transport|pilots?|teachers?|doctors?|nurses?|drivers?|workers?)[’\']?s?[’\']? strikes?',
  'strikes? (?:on|over) (?:mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|pay|pensions|wages)',
  'di(?:es|ed) (?:peacefully|(?:at |aged )(?:the age of )?\\d+)(?! (?:after|when|in (?:an? )?(?:attack|crash|strike|shooting)))',
].map((p) => `\\b${p}(?![\\p{L}\\d])`).join('|'), 'giu');

const NATION = 'US|American|Russian|Israeli|Iranian|Ukrainian|Saudi|Turkish|Indian|Pakistani|Chinese|British|French';
/** Checked in this order. `why` completes the sentence “word” … */
const SIGNALS = [
  { level: 'high', kind: 'death', why: 'reports loss of life', words: 'dead|deadly|deadliest|dies?|died|deaths?|kill(?:s|ed|ing)?|massacre|famine' },
  { level: 'high', kind: 'force', why: 'describes violence or military force', words: `war|air ?strikes?|strikes? (?:on|hit|kill|target)|(?:${NATION}|military|precision|drone|missile|naval|retaliatory) strikes?|struck|(?<!cyber[- ])attack(?:s|ed)?|bomb(?:ed|ings?)|shooting|invasion|explosion|coup` },
  { level: 'high', kind: 'hazard', why: 'describes a major natural hazard', words: 'earthquake' },
  { level: 'medium', kind: 'civilian', why: 'describes harm or disruption to civilians', words: 'injur(?:ed|es|ies|y)|wounded|hospitali[sz]ed|casualties|displaced|flee(?:s|ing)?|fled|evacuat\\w*|stranded|hostages?|outages?' },
  { level: 'medium', kind: 'tension', why: 'points to tension or escalation', words: '(?<!de-)escalat\\w*|retaliat\\w*|mobili[sz](?:es|ed|ation)|cyber-?attacks?|missiles?|bombs?|troops|conflict|fighting|clash(?:es)?|threat\\w*|warns?|ceasefire' },
  { level: 'medium', kind: 'hazard', why: 'describes a natural hazard or accident', words: 'storms?|floods?|flooding|wildfires?|heatwave|hurricane|typhoon|eruption|crash|outbreak' },
  { level: 'medium', kind: 'politics', why: 'describes unrest or government pressure', words: 'protests?|sanctions?|tariffs?|crisis|detained|arrest(?:s|ed)?|emergency' },
].map((s) => ({ ...s, regex: new RegExp(`\\b(?:${s.words})\\b`, 'gi') }));

const NUMBER = '(?:(?!(?:19|20)\\d\\d\\b)\\d[\\d,]*|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens|hundreds|thousands)';
const TOLL = new RegExp(`\\b${NUMBER} (?:people |others |civilians |children )?(?:dead|killed|die[ds]?)\\b|\\b(?:kill(?:s|ed|ing)?|deaths? of) (?:at least |more than |over |nearly |about |around |some )?${NUMBER}\\b`, 'gi');

const NEGATED = /(?<![\p{L}\d.,])(?:(?:no|not|without|never|zero|0)(?! (?:end|only|let-up|sign)\b)(?: [\p{L}’'-]+){0,2}|no ?(?:one|body)(?: [\p{L}]+){0,3})\s*$/iu;
const DENIED = /\bden(?:y|ies|ied|ying)(?: [\p{L}\d,’'-]+){0,4}\s*$/iu;
const PREVENTED = /\b(?:avert|avoid|prevent|foil|thwart|rul(?:e|es|ed|ing) out)(?:s|ed|ing)?(?: [\p{L}’'-]+){0,3}\s*$/iu;
// Only "may" is case-sensitive, because "May" is a month.
const POSSIBLE = /\b(?:[Ww]arn(?:s|ed|ing)?|[Tt]hreat(?:s|ens?|ened|ening)?|[Cc]ould|may|[Mm]ight|[Ww]ould|[Pp]lan(?:s|ned|ning)?|[Ff]ears?|[Rr]isks?|[Ii]f|[Pp]otential|[Pp]ossible)\b/;
const NOT_YET = /^ (?:(?:was|were|is) )?(?:averted|avoided|foiled|thwarted|ruled out|threats?|plots?|fears?|warnings?|drills?|exercises?)\b/i;
// "Cuba warns that US strikes threaten the region": the strikes are the cause of the warning, not its subject.
const ALREADY = /^ (?:threatens?|risks?|has|have|are|were|hit|killed|caused|left)\b/i;
const PAST_BEFORE = /\b(?:\w+ (?:years?|decades?|centur(?:y|ies)) (?:after|since|on from)|anniversary of|look(?:s|ing)? back|commemorat\w+)\b/i;
const PAST_AFTER = /^[^.!?]{0,30}\b(?:(?:years?|decades?|centur(?:y|ies)) (?:ago|on))\b|^ anniversary\b/i;
const YEAR_BEFORE = /\b(?:in|of|the) (1\d{3}|20\d\d)\b/i;
const YEAR_AFTER = /^[^.!?]{0,30}\b(?:in|of) (1\d{3}|20\d\d)\b/i;
/** In January and February, last year still counts as recent. */
const recentYear = (now) => new Date(now - 60 * 86400e3).getUTCFullYear();

const BACKGROUND = /^(?:opinion|comment|editorial|analysis|viewpoint|essay|letters?|podcast|quiz|review|fact.?check|in pictures)\b|\b(?:how we got here|look(?:s|ing)? back)\b/i;
const UNHARMED = /\b(?:no|without) (?:\w+ ){0,2}(?:casualties|injuries|deaths)\b|\bno ?one (?:was |is )?(?:hurt|injured|killed)\b/i;

/** Why a word does not count in full here, or null when it does. */
function discount(text, at, word, since) {
  // Only the same clause can change a word's meaning. "No arrests after attack" says nothing against the attack.
  const before = text.slice(0, at).split(/[;:!?–—]|[.,](?!\d)|\b(?:after|following|follow|since|as|when|despite|amid|over)\b/i).at(-1);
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

/**
 * A level with the reasons for it, in words a reader can check against the text.
 * `matched` is the first word that set the level. `literal` is the text without the words that were ruled out.
 */
export function explainSeverity(text, now = Date.now()) {
  const since = recentYear(now);
  const ruledOut = [];
  const blank = (word) => ' '.repeat(word.length);
  let literal = text.replace(FIGURATIVE, (word) => {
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
  const tension = found.find((f) => /escalat|retaliat|mobili/i.test(f.word) && f !== main && !f.lowered);
  if (tension) reasons.push(`“${tension.word}” ${tension.why}.`);

  if (level === 'high' && !toll && BACKGROUND.test(text)) {
    level = 'medium';
    reasons.push('It reads as background, opinion or fact-checking, not a new event, so it is one level lower.');
  } else if (level === 'high' && !toll && found.every((f) => f.level !== 'high' || f.kind === 'hazard') && UNHARMED.test(text)) {
    level = 'medium';
    reasons.push('The text says nobody was hurt, so it is one level lower.');
  }
  if (found.length && /^[^.!]*\?/.test(text)) reasons.push('The headline asks a question, so the level reflects the subject and not a confirmed development.');
  reasons.push(...unique(ruledOut).slice(0, 2));
  if (!found.length) reasons.unshift('No words about current deaths, violence, disasters or unrest were found.');
  return { level, matched: main?.word.toLowerCase() ?? null, reasons: unique(reasons), literal };
}

export function estimateSeverity(text) {
  const { level, matched } = explainSeverity(text);
  return { level, matched };
}

const TOPICS = [
  ['Security', /\b(war|military|strikes?|attack\w*|missiles?|troops|bomb\w*|ceasefire|conflict|drones?|hezbollah|hamas|shooting)\b/i],
  ['Climate', /\b(climate|storms?|flood\w*|wildfires?|heatwave|hurricane|typhoon|el ni[ñn]o|drought|volcano|eruption|earthquake|avalanches?)\b/i],
  ['Trade', /\b(trade|tariffs?|shipping|exports?|imports?|sanctions?|port)\b/i],
  ['Energy', /\b(energy|oil|gas|nuclear|electricity|power outages?)\b/i],
  ['Economy', /\b(econom\w+|inflation|bank\w*|market|currency|store|jobs)\b/i],
  ['Politics', /\b(elections?|vote|president|prime minister|parliament|government|minister|democrats|republicans|court|un)\b/i],
];
export const estimateTopic = (text) => TOPICS.find(([, pattern]) => pattern.test(text))?.[0] ?? 'Society';

const terms = Object.entries(glossary).map(([id, t]) => ({ id, ...t, regex: new RegExp(`\\b(${t.match ?? t.term})\\b`, 'i') }));

/** Glossary entry whose wording appears in the story. Headline matches win. */
export function matchTerm(title, summary = '') {
  return terms.find((t) => t.regex.test(title)) ?? terms.find((t) => t.regex.test(summary)) ?? null;
}
