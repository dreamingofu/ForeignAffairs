// Which stories and background the world map shows. Touches no page elements, so the tests can run it directly.
import { explainSeverity } from '../lib/estimate.js';

/**
 * Subjects a story can belong to, in the order they are listed. `words` finds them in the headline and summary.
 * `literal` skips words that the severity estimate ruled out, such as “heart attack” or “trade war”.
 */
export const SUBJECTS = {
  conflict: {
    label: 'Conflict', covers: 'War, strikes, fighting and ceasefires.', literal: true,
    words: 'wars?|air ?strikes?|(?:missile|drone|military|naval|precision|retaliatory|US|American|Russian|Israeli|Iranian|Ukrainian) (?:strikes?|attacks?)|strikes? (?:on|hits?|kills?|targets?)|invasion|invad(?:es?|ed|ing)|shell(?:ing|ed)|bombard\\w+|fighting|clash(?:es)?|offensive|frontlines?|front lines?|hostilities|insurgen\\w+|rebels?|militias?|cease-?fires?|truces?',
  },
  diplomacy: {
    label: 'Diplomacy', covers: 'Talks, treaties, embassies and the United Nations.',
    words: 'diplomat\\w*|ambassadors?|embass(?:y|ies)|envoys?|foreign ministers?|foreign ministry|secretary of state|summits?|treat(?:y|ies)|accords?|negotiat\\w+|(?:peace|trade|nuclear|climate|ceasefire|border) (?:talks|deal|agreement)|security council|general assembly|united nations|bilateral',
  },
  economy: {
    label: 'Economy and trade', covers: 'Prices, trade, energy, shipping and jobs.',
    words: 'econom\\w+|inflation|interest rates?|central banks?|currenc(?:y|ies)|markets?|tariffs?|trade|exports?|exporters?|imports?|importers?|shipping|cargo(?:es)?|freight|container ships?|containers?|oil|natural gas|gas prices?|pipelines?|electricity|energy|mines?|copper|grain|harvests?|debt|investors?|budgets?|jobs|unemployment',
  },
  sanctions: {
    label: 'Sanctions', covers: 'Sanctions, embargoes and frozen assets.',
    words: 'sanctions?|sanctioned|embargo(?:es)?|asset freezes?|frozen assets|blacklist(?:s|ed)?|export (?:bans?|controls?)',
  },
  security: {
    label: 'Military and security', covers: 'Armed forces, weapons, defence pacts, coups and attacks outside a war.', literal: true,
    words: 'military|troops|army|navy|naval|air force|warships?|fighter jets?|missiles?|drones?|weapons?|arms (?:deals?|sales?|exports?)|NATO|defen[cs]e (?:minist\\w+|pacts?|spending|treat\\w+|agreements?)|security (?:forces?|pacts?|agreements?|guarantees?|incidents?)|uranium|enrichment|nuclear (?:weapons?|tests?|programmes?|programs?)|coups?|junta|terror\\w*|cyber-?attacks?|sabotage|espionage|bomb(?:s|ed|ings?)',
  },
  humanitarian: {
    label: 'Humanitarian', covers: 'Refugees, evacuations, hunger, disease and aid.', literal: true,
    words: 'humanitarian|refugees?|displaced|displacement|asylum|evacuat\\w+|famine|hunger|starv\\w+|malnutrition|food (?:shortages?|crisis|insecurity|aid)|aid (?:access|convoys?|workers?|agenc\\w+|deliver\\w+|trucks?|groups?)|cholera|ebola|epidemic|outbreak',
  },
  disasters: {
    label: 'Disasters and climate', covers: 'Earthquakes, storms, floods, fires, drought and climate.', literal: true,
    words: 'earthquakes?|tsunamis?|floods?|flooding|storms?|hurricanes?|typhoons?|cyclones?|tornado(?:es)?|wildfires?|heatwaves?|droughts?|landslides?|mudslides?|avalanches?|volcan\\w+|eruptions?|climate',
  },
  other: { label: 'Other stories', covers: 'Everything that matches no subject above.' },
};

const PATTERNS = Object.entries(SUBJECTS).filter(([, s]) => s.words)
  .map(([id, { words, literal }]) => ({ id, literal, regex: new RegExp(`\\b(?:${words})\\b`, 'i') }));
/** Used only when no word matches, because the topic is a broader estimate. */
const FROM_TOPIC = { Security: 'security', Climate: 'disasters', Trade: 'economy', Energy: 'economy', Economy: 'economy' };

const LIMIT = 2000;
const known = new Map(); // Playback asks about the same stories many times a second.

/** Every subject of a story, in list order. A keyword estimate, like the topic and the severity. */
export function subjectsOf({ title, summary = '', topic }) {
  if (topic === 'Earthquake') return ['disasters'];
  const text = `${title} ${summary}`;
  const key = `${topic}\n${text}`;
  if (!known.has(key)) {
    const { literal } = explainSeverity(text);
    const found = PATTERNS.filter((p) => p.regex.test(p.literal ? literal : text)).map((p) => p.id);
    if (known.size >= LIMIT) known.clear();
    known.set(key, found.length ? found : [FROM_TOPIC[topic] ?? 'other']);
  }
  return known.get(key);
}

/** Dated background. `type` is a record type of the relationship map. Layers without one have their own data. */
export const BACKGROUND = {
  chokepoints: { label: 'Energy and trade chokepoints', color: '#0b5563' },
  'war-records': { type: 'conflict', label: 'War and armed action', color: '#c4141a' },
  'diplomatic-records': { type: 'diplomatic', label: 'Diplomatic relations', color: '#0f4fb5' },
  'sanctions-records': { type: 'sanctions', label: 'Sanctions', color: '#8a4a00', dash: '7 6' },
  'security-records': { type: 'security', label: 'Defence and security', color: '#5b2a86' },
  'money-records': { type: 'money', label: 'Money, aid and energy', color: '#a3246f' },
};
export const REVIEWED = '29 December 2026';

/* ---------- State ---------- */

const ALL = Object.keys(SUBJECTS);

export const createState = () => ({ stories: new Set(ALL), background: new Set() });
export const resetState = createState;
export const isDefault = (state) => state.stories.size === ALL.length && state.background.size === 0;
export const setAll = (state, on) => ({ ...state, stories: new Set(on ? ALL : []) });

export function setLayer(state, id, on) {
  const part = Object.hasOwn(SUBJECTS, id) ? 'stories' : Object.hasOwn(BACKGROUND, id) ? 'background' : null;
  if (!part) return state;
  const next = new Set(state[part]);
  if (on) next.add(id);
  else next.delete(id);
  return { ...state, [part]: next };
}

/* ---------- Stories ---------- */

/** A story stays while any of its subjects is on. */
export const storiesOn = (events, { stories }) => events.filter((e) => subjectsOf(e).some((s) => stories.has(s)));

/** Stories without a place are never on the map, so no count includes them. */
const located = (events) => events.filter((e) => e.place);
export const hiddenStories = (events, state) => located(events).length - located(storiesOn(events, state)).length;

export function countSubjects(events) {
  const counts = Object.fromEntries(ALL.map((id) => [id, 0]));
  for (const e of located(events)) for (const id of subjectsOf(e)) counts[id] += 1;
  return counts;
}
