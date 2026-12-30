// Which stories and background the world map shows. Touches no page elements, so the tests can run it directly.
import { explainSeverity } from '../lib/estimate.js';

/**
 * Subjects a story can belong to, in the order they are listed. `words` finds them in the headline and summary.
 * `literal` skips words that the severity estimate ruled out, such as “heart attack” or “trade war”.
 */
export const SUBJECTS = {
  conflict: {
    label: 'Conflict', covers: 'War, strikes, fighting and ceasefires.', literal: true,
    words: 'wars?|air ?strikes?|(?:missile|drone|military|naval|precision|retaliatory|US|American|Russian|Israeli|Iranian|Ukrainian) (?:strikes?|attacks?)|strikes? (?:on|hits?|kills?|targets?)|invasion|invad(?:es?|ed|ing)|shell(?:ing|ed)|bombard\\w+|fighting|clash(?:es)?|offensive|frontlines?|front lines?|hostilities|insurgen\\w+|rebels?|militias?|cease-?fires?|truces?|guerras?|ataques?(?! al coraz(?:ón|ones?)| cardíac[oa]s?)|invasiones?|invad\\p{L}*|bombarde\\p{L}*|combates?|enfrentamientos?|ofensivas?|hostilidades|insurgentes?|rebeldes?|milicias?|alto el fuego|treguas?|ceses? al fuego',
  },
  diplomacy: {
    label: 'Diplomacy', covers: 'Talks, treaties, embassies and the United Nations.',
    words: 'diplomat\\w*|ambassadors?|embass(?:y|ies)|envoys?|foreign ministers?|foreign ministry|secretary of state|summits?|treat(?:y|ies)|accords?|negotiat\\w+|(?:peace|trade|nuclear|climate|ceasefire|border) (?:talks|deal|agreement)|security council|general assembly|united nations|bilateral|diplom\\p{L}*|embajador\\p{L}*|embajad\\p{L}*|enviados?|canciller\\p{L}*|ministros? de (?:relaciones exteriores|exteriores)|cumbres?|tratados?|acuerdos?|negoci\\p{L}*|conversaciones? de paz|consejo de seguridad|asamblea general|naciones unidas|bilateral\\p{L}*',
  },
  economy: {
    label: 'Economy and trade', covers: 'Prices, trade, energy, shipping and jobs.',
    words: 'econom\\p{L}+|inflation|interest rates?|central banks?|currenc(?:y|ies)|markets?|tariffs?|trade|exports?|exporters?|imports?|importers?|shipping|cargo(?:es)?|freight|container ships?|containers?|oil|natural gas|gas prices?|pipelines?|electricity|energy|mines?|copper|grain|harvests?|debt|investors?|budgets?|jobs|unemployment|econom\\p{L}*|inflaci\\p{L}*|tasas? de interés|bancos? centrales?|monedas?|mercados?|arancel\\p{L}*|comerci\\p{L}*|exportaci\\p{L}*|exportador\\p{L}*|importaci\\p{L}*|importador\\p{L}*|enví\\p{L}*|carg\\p{L}*|buques?|fletes?|contenedores?|petróleo|gas natural|oleoduct\\p{L}*|electricidad|energía|minas?|cobre|grano|cosecha\\p{L}*|deuda|inversores?|presupuestos?|empleos?|desempleo',
  },
  sanctions: {
    label: 'Sanctions', covers: 'Sanctions, embargoes and frozen assets.',
    words: 'sanctions?|sanctioned|(?<!sin )embargo(?:s|es)?|asset freezes?|frozen assets|blacklist(?:s|ed)?|export (?:bans?|controls?)|sanci(?:ón|ones)|sancionad\\p{L}*|congelamiento de activos|activos congelados|listas negras|prohibiciones? de exportación|controles? de exportación',
  },
  security: {
    label: 'Military and security', covers: 'Armed forces, weapons, defence pacts, coups and attacks outside a war.', literal: true,
    words: 'military|troops|army|navy|naval|air force|warships?|fighter jets?|missiles?|drones?|weapons?|arms (?:deals?|sales?|exports?)|NATO|defen[cs]e (?:minist\\w+|pacts?|spending|treat\\w+|agreements?)|security (?:forces?|pacts?|agreements?|guarantees?|incidents?)|uranium|enrichment|nuclear (?:weapons?|tests?|programmes?|programs?)|coups?|junta|terror\\w*|cyber-?attacks?|sabotage|espionage|bomb(?:s|ed|ings?)|militar\\p{L}*|tropas?|ejércit\\p{L}*|ejercit\\p{L}*|marina|fuerzas? armadas?|fuerza aérea|buques? de guerra|aviones? de combate|misiles?|drones?|armas?|ventas? de armas|OTAN|defens\\p{L}*|pactos? de defensa|gasto militar|seguridad (?:nacional|regional)|uranio|enriquecimiento|nuclear\\p{L}*|golpes? de estado|junta|terrorism\\p{L}*|ciberataques?|sabotaje|espionaje|ataques?(?! al coraz(?:ón|ones?)| cardíac[oa]s?)|bombas?|bombarde\\p{L}*',
  },
  humanitarian: {
    label: 'Humanitarian', covers: 'Refugees, evacuations, hunger, disease and aid.', literal: true,
    words: 'humanitarian|refugees?|displaced|displacement|asylum|evacuat\\w+|famine|hunger|starv\\w+|malnutrition|food (?:shortages?|crisis|insecurity|aid)|aid (?:access|convoys?|workers?|agenc\\w+|deliver\\w+|trucks?|groups?)|cholera|ebola|epidemic|outbreak|humanitari\\p{L}*|refugiad\\p{L}*|desplazad\\p{L}*|asilo|evacua\\p{L}*|hambruna|hambre|inanic\\p{L}*|desnutrici\\p{L}*|escasez de alimentos|crisis alimentaria|ayuda humanitaria|ayuda (?:de emergencia|alimentaria)|cólera|ebola|ébola|epidemia|brote\\p{L}*',
  },
  disasters: {
    label: 'Disasters and climate', covers: 'Earthquakes, storms, floods, fires, drought and climate.', literal: true,
    words: 'earthquakes?|tsunamis?|floods?|flooding|storms?|hurricanes?|typhoons?|cyclones?|tornado(?:es)?|wildfires?|heatwaves?|droughts?|landslides?|mudslides?|avalanches?|volcan\\w+|eruptions?|climate|terremot\\p{L}*|tsunami\\p{L}*|inund\\p{L}*|torment\\p{L}*|hurac\\p{L}*|tifon\\p{L}*|cicl(?:ón|ones)|tornad\\p{L}*|incendios? forestales?|olas? de calor|sequías?|deslizamientos?|avalanchas?|volcan\\p{L}*|erupci\\p{L}*|clima|cambio climático',
  },
  other: { label: 'Other stories', covers: 'Everything that matches no subject above.' },
};

const PATTERNS = Object.entries(SUBJECTS).filter(([, s]) => s.words)
  .map(([id, { words, literal }]) => ({ id, literal, regex: new RegExp(`(?<![\\p{L}\\p{N}_])(?:${words})(?![\\p{L}\\p{N}_])`, 'iu') }));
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

/**
 * Dated background. `type` is a record type of the relationship map. Layers without one hold single places,
 * where `one` names a place in its details and `caveat` says how exact its mark is.
 */
export const BACKGROUND = {
  chokepoints: { label: 'Energy and trade chokepoints', color: '#0b5563', one: 'Chokepoint' },
  routes: { label: 'Sea routes', color: '#12406e', dash: '1 8', one: 'Sea route', caveat: 'The line is schematic. Ships choose their own course.' },
  pipelines: { label: 'Pipelines', color: '#55580c', pipe: true, one: 'Pipeline', caveat: 'The line is schematic, not a surveyed route.' },
  bases: { label: 'Military bases', color: '#2c3340', one: 'Military base', caveat: 'The mark is approximate and stands for the nearest city or region.' },
  'war-records': { type: 'conflict', label: 'War and armed action', color: '#c4141a' },
  'diplomatic-records': { type: 'diplomatic', label: 'Diplomatic relations', color: '#0f4fb5' },
  'sanctions-records': { type: 'sanctions', label: 'Sanctions', color: '#8a4a00', dash: '7 6' },
  'security-records': { type: 'security', label: 'Defence and security', color: '#5b2a86' },
  'money-records': { type: 'money', label: 'Money, aid and energy', color: '#a3246f' },
};
export const REVIEWED = '29 December 2026';
/** The layers of the Infrastructure panel. Those after the first come from infrastructure.js. */
export const INFRASTRUCTURE = ['chokepoints', 'routes', 'pipelines', 'bases'];
export const INFRASTRUCTURE_REVIEWED = '30 December 2026';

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

export function setInfrastructure(state, on) {
  const background = new Set(state.background);
  for (const id of INFRASTRUCTURE) background[on ? 'add' : 'delete'](id);
  return { ...state, background };
}

/** What the first visit to Infrastructure shows. A layer the reader has already picked stays the only one. */
export const enterInfrastructure = (state) => (INFRASTRUCTURE.some((id) => state.background.has(id)) ? state : setInfrastructure(state, true));

/* ---------- Room for details ---------- */

/**
 * The part of the map that no control covers, as distances from its four sides and a size. The controls are
 * lists of screen rectangles, and `edge` is the width that an open panel covers on the right.
 */
export function freeRoom(stage, { top, left, bottom }, edge) {
  const GAP = 10;
  const far = (rects, reach) => Math.max(0, ...rects.filter((r) => r.bottom > r.top).map(reach)) + GAP;
  const room = {
    top: far(top, (r) => r.bottom - stage.top),
    left: far(left, (r) => r.right - stage.left),
    bottom: far(bottom, (r) => stage.bottom - r.top),
    right: edge + GAP,
  };
  return { ...room, width: stage.right - stage.left - room.left - room.right, height: stage.bottom - stage.top - room.top - room.bottom };
}

/** How large the text of a popup may be. The frame and the tip around it take 46 by 48 pixels. */
export const detailLimits = ({ width, height }, maxWidth) => ({
  maxWidth: Math.min(maxWidth, Math.max(120, width - 46)),
  maxHeight: Math.min(270, Math.max(60, height - 48)),
});

/**
 * On which side of its mark a popup opens, and how tall it may be there. The map stops at its edges, so a mark
 * can only come so far down the screen (`lowest`) or up (`highest`). `top` and `bottom` are the ends of the free
 * room. Above is the usual side. The tip takes 13 pixels above a mark, and 16 below it to clear the mark itself.
 */
export function detailSide({ height, lowest, highest, top, bottom }) {
  const above = Math.min(lowest, bottom) - 13 - top;
  const under = bottom - 16 - Math.max(highest, top);
  const below = height > above && under > above;
  return { below, height: Math.min(height, Math.max(88, below ? under : above)) };
}

/* ---------- Drawing ---------- */

/** A line that leaves the map on one side is drawn again where it comes back on the other. */
export function repeats(line) {
  const lngs = line.map(([, lng]) => lng);
  return Math.min(...lngs) < -180 ? [0, 360] : Math.max(...lngs) > 180 ? [0, -360] : [0];
}

/**
 * Which names to tuck away because they would cover a mark or a name before them. `mark` is the index of the
 * mark that a name belongs to. A `fixed` name always stays, and a name without a size is not on show.
 */
export function tuckedNames(names, marks) {
  const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const placed = [];
  const tucked = new Set();
  names.forEach(({ rect, mark, fixed }, i) => {
    if (rect.right <= rect.left) return;
    const covers = placed.some((r) => meet(rect, r)) || marks.some((r, m) => m !== mark && meet(rect, r));
    if (covers && !fixed) tucked.add(i);
    else placed.push(rect);
  });
  return tucked;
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
