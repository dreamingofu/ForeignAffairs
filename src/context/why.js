// Plain-language consequences, each tied to a word the story uses. They explain what such events can lead to.
// They do not predict, and they say nothing about whether the report is right.
import { explainSeverity } from '../lib/estimate.js';
import { html } from '../lib/html.js';
import { wholeWords } from '../lib/language.js';

// Specific subjects come first, because only the first two that match are shown.
const RULES = [
  ['chokepoint', 'strait of \\w+|suez|panama canal|bab.el.mandeb|chokepoints?|blockades?|shipping lanes?|estrecho de \\w+|canal de panam[áa]|bloqueos?', 'Ships have few other routes. If this one becomes risky, voyages can take longer and insurance can cost more, and that can raise prices far from the region.', 'Watch whether ships change course and whether insurers raise their rates.'],
  ['nuclear', 'nuclear (?:weapons?|sites?|programme|program|deal|talks|plants?|facilit\\w+)|uranium|enrichment|IAEA|armas? nucleares?|planta nuclear|uranio|enriquecimiento|OIEA', 'Nuclear work can serve power stations or weapons, so inspections matter as much as statements. When inspectors lose access, other governments may act on suspicion.', 'Watch what inspectors say they were able to see.'],
  ['council', 'security council|veto(?:es|ed)?|international law|UN charter|consejo de seguridad|derecho internacional|carta de la ONU', 'The Security Council can order sanctions or approve force, but any of its five permanent members can block a decision. A debate can still show which governments accept the legal case.', 'Watch for a vote and for who abstains, not only for speeches.'],
  ['ceasefire', 'cease-?fires?|truces?|peace (?:talks|deal|agreement|plan)|treguas?|alto el fuego|acuerdo de paz', 'A pause in fighting can let aid in and civilians move. It often fails if the sides disagree about who withdraws and who checks.', 'Watch whether both sides describe the same terms, and who monitors them.'],
  ['strike', 'air ?strikes?|strikes? on|(?:military|precision|drone|missile|US|Russian|Israeli|Iranian|American) strikes?|struck|attack(?:s|ed|ing)?|invasion|bomb(?:ed|ings?)|missiles?|ataques?|bombardeos?|misiles?|invasi[óo]n', 'Force against another country or an armed group can bring retaliation, and the first accounts often come from the sides involved. Civilians nearby may lose homes, power or medical care even when the target is military.', 'Watch for independent accounts of who was harmed, and for the other side’s response.'],
  ['war', 'war|fighting|clash(?:es)?|troops|militias?|offensive|guerra|combates?|enfrentamientos?|tropas?|ofensiva', 'Longer fighting can push people across borders, disrupt farming and trade, and draw in countries that arm or fund a side.', 'Watch whether neighbouring countries close borders, take people in or send weapons.'],
  ['sanctions', 'sanctions?|embargo(?:es)?|asset freezes?|blacklist(?:s|ed)?|sanciones|embargos?', 'Sanctions limit trade or banking to press a government. Banks and firms elsewhere may also pull back to avoid penalties, so ordinary people can face shortages or higher prices.', 'Watch for exemptions for food and medicine, and for which countries refuse to take part.'],
  ['tariffs', 'tariffs?|trade (?:war|deal|talks|dispute)|export (?:ban|controls?)|aranceles?|guerra comercial', 'A tax or limit on trade can raise costs for buyers as well as sellers. Trading partners often answer with measures of their own.', 'Watch which goods are covered and when the measure starts.'],
  ['coup', 'coups?|junta|martial law|state of emergency|golpe de estado|ley marcial|estado de emergencia', 'When power changes hands outside the rules, courts, elections and foreign aid can be suspended. Neighbours may refuse to recognise the new leaders.', 'Watch whether the army is united and whether a date for elections is given.'],
  ['election', 'elections?|ballots?|run-?off|referendum|landslide|elecciones?|refer[ée]ndum|segunda vuelta', 'A new government can change alliances, budgets and treaties, but only as far as its parliament and courts allow. A disputed count can matter as much as the result.', 'Watch who accepts the result and whether the winner can pass laws.'],
  ['displacement', 'refugees?|displaced|flee(?:s|ing)?|fled|asylum|migrants?|deport\\w*|refugiad[oa]s?|desplazad[oa]s?|huyen|asilo|migrantes?', 'People who flee need shelter, schools and work where they arrive. Poorer neighbours often take in the most, and that can become a dispute between governments.', 'Watch whether borders stay open and whether aid is funded.'],
  ['protest', 'protests?|protesters|uprising|unrest|general strike|protestas?|manifestantes|huelga general', 'Protests can force a change of policy or bring a harder response. Their effect often depends on whether police, unions or the governing party change sides.', 'Watch for arrests, for concessions and for how long the crowds last.'],
  ['energy', 'oil|natural gas|gas (?:supply|supplies|pipelines?|prices?)|pipelines?|power (?:grid|cuts?|outages?)|blackouts?|OPEC|petr[óo]leo|gas natural|apagones?|OPEP', 'Fuel and power feed into the price of food, transport and heating. Countries that import most of their energy can feel a shortage first.', 'Watch prices and how much each country holds in reserve.'],
  ['disaster', 'earthquake|floods?|flooding|hurricane|typhoon|cyclone|wildfires?|drought|heatwave|famine|eruption|terremotos?|sismos?|inundaciones|hurac[áa]n|sequ[ií]a|incendios?|hambruna|erupci[óo]n', 'The damage often depends on buildings, warnings and aid as much as on the hazard. Lost harvests, roads or power can slow an economy long after the headlines.', 'Watch whether help reaches rural areas and whether outside aid is requested.'],
  ['health', 'outbreak|epidemic|pandemic|cholera|ebola|mpox|brote|epidemia|pandemia|c[óo]lera', 'Disease can cross borders before it is noticed. Early reporting helps other countries prepare, but governments may fear losing trade and travel.', 'Watch for laboratory confirmation and for travel or trade limits.'],
  ['inflation', 'inflation|interest rates?|central bank|debt (?:crisis|default)|default(?:s|ed)?|currency|bailout|IMF|inflaci[óo]n|banco central|deuda|rescate|FMI', 'When prices or debts climb, a government may have to choose between spending and repayment. The choice can cause unrest at home and affect lenders abroad.', 'Watch wages and food prices, not only the headline rate.'],
  ['minerals', 'critical minerals?|rare earths?|lithium|cobalt|copper|semiconductors?|microchips|tierras raras|litio|cobalto|cobre|semiconductores?', 'A few countries mine or process most of some materials. A limit in one of them can delay factories in many others.', 'Watch who refines the material, not only who mines it.'],
  ['cyber', 'cyber-?attacks?|hackers?|hacked|ransomware|data breach|ciberataques?', 'An attack on computer systems can cross borders without troops, and proving who did it is hard. Blame may come long before public evidence.', 'Watch for technical evidence from someone other than the victim or the accused.'],
  ['court', 'extradit\\w+|war crimes?|international (?:criminal )?court|ICC|ICJ|tribunal|extradici[óo]n|cr[ií]menes de guerra|CPI|CIJ', 'International courts can record facts and issue warrants or orders, but they rely on governments to carry them out.', 'Watch whether the countries involved accept the court’s authority.'],
  ['remittances', 'money transfers?|remittances?|remesas?', 'Many families depend on money sent home by relatives abroad. A limit can cut household income quickly, and can push transfers into channels that are harder to trace.', 'Watch who is exempt and how the rule would be enforced.'],
  ['treaty', 'NATO|treat(?:y|ies)|summit|alliance|OTAN|tratados?|cumbre|alianza', 'A promise between governments can deter others, but its force often depends on the exact wording and on money and troops behind it.', 'Watch for the published text, not only for the announcement.'],
  ['diplomacy', '(?:strains?|severed?|cut|restored?|diplomatic) (?:ties|relations)|ambassadors?|envoys?|embass(?:y|ies)|airspace|exiled?|ousted|embajador[ae]?s?|embajadas?|relaciones diplom[áa]ticas', 'When relations between governments change, visas, trade and security cooperation can change with them. Small steps, such as recalling an ambassador, often come before larger ones.', 'Watch what each government does, not only what it says.'],
].map(([id, words, text, watch]) => ({ id, text, watch, regex: wholeWords(words, id === 'strike' || id === 'cyber' ? 'gi' : 'i') }));

/** Skips a word the severity check ruled out, such as "no attack" or "heart attack". */
function match(rule, text, literal) {
  rule.regex.lastIndex = 0;
  const m = rule.regex.global ? [...text.matchAll(rule.regex)].find((x) => literal.slice(x.index, x.index + x[0].length).trim() === x[0]) : text.match(rule.regex);
  if (!m || (rule.id === 'strike' && /cyber[- ]?$/i.test(text.slice(0, m.index)))) return null;
  return literal.slice(m.index, m.index + m[0].length).trim() ? m[0] : null;
}

/** At most two points. Headline words come before summary words. None means nothing in the text supports one. */
export function whyPoints({ title, summary = '' }) {
  const points = [];
  for (const [text, from] of [[title, 'headline'], [summary, 'summary']]) {
    const { literal } = explainSeverity(text);
    for (const rule of RULES) {
      const word = match(rule, text, literal);
      if (word && !points.some((p) => p.id === rule.id)) points.push({ id: rule.id, word, from, text: rule.text, watch: rule.watch });
    }
  }
  return points.slice(0, 2);
}

export function whyView(story, term) {
  const points = whyPoints(story);
  return html`<h2 class="label-heading">Why it may matter</h2>
    ${points.map((p) => html`<div class="why-point"><p>${p.text}</p><p>${p.watch}</p>
      <p class="fine">Because the ${p.from} says “${p.word}”.</p></div>`)}
    ${!points.length && html`<p>${term ? term.why : 'Nothing in this headline or summary points to a wider consequence that Meridian can explain. That is not a judgement about its importance.'}</p>`}
    <p class="fine">General background by Meridian, not a forecast and not from the publisher.</p>`;
}
