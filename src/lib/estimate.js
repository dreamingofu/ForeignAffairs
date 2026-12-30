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

const HIGH = /\b(dead|dies?|died|deaths?|kill(?:s|ed|ing)?|war|air ?strikes?|strikes? on|struck(?! (?:an? |the )?(?:deal|agreement|accord|balance))|attack(?:s|ed)?|missiles?|bomb(?:s|ing|ings)?|shooting|invasion|explosion|earthquake|massacre|famine|coup)\b/i;
const MEDIUM = /\b(storms?|floods?|flooding|wildfires?|heatwave|hurricane|typhoon|eruption|protests?|sanctions?|tariffs?|crisis|detained|arrest(?:s|ed)?|evacuat\w*|outages?|crash|conflict|emergency|outbreak|threat\w*|warns?|ceasefire|troops)\b/i;

export function estimateSeverity(text) {
  for (const [level, pattern] of [['high', HIGH], ['medium', MEDIUM]]) {
    const m = text.match(pattern);
    if (m) return { level, matched: m[0].toLowerCase() };
  }
  return { level: 'low', matched: null };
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
