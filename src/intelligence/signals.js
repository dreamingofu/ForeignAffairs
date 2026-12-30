// Conservative English and Spanish signal rules for escalation, emerging risk and diplomacy.
// Prioritizes main-clause concrete actions over background mentions and never classifies by severity alone.
import directory from '../countries/directory.json' with { type: 'json' };
import { countriesIn } from '../context/actors.js';
import { explainSeverity } from '../lib/estimate.js';
import { wholeWords } from '../lib/language.js';

const EDITORIAL_PREFIX = /^(?:live|breaking|replay|watch|video|updated?|en vivo|en direct[oa]|[úu]ltima hora|v[íi]deo)\s*[:–—-]\s*/iu;

const OPINION_OR_FEATURE = new RegExp([
  '^(?:opinion|opini[óo]n|comment|editorial|analysis|an[áa]lisis|viewpoint|essay|podcast|quiz|review|fact.?check|in pictures|how we got here)(?![\\p{L}\\d])',
  '^(?:why|how|what)\\b',
  '^[\'‘“"]',
  '\\?\\s*$',
  '(?<![\\p{L}\\d])(?:in maps and images|in pictures|in photos|photo gallery|what we know|what prompted|why now|how we got here|what a [\\p{L} ]+ saw|a year of (?:fighting|war|conflict)|tell of anxiety|fears over what could follow|offers shifting explanations|unprecedented[\'’]? escalation|hold up\\?)(?![\\p{L}\\d])',
  '(?<![\\p{L}\\d])(?:im[áa]genes satelitales|los testimonios de|la ansiedad y los temores|qu[ée] dicen los expertos|qu[ée] se sabe|por qu[ée] [\\p{L}. ]+ (?:atac[óo]|es tan significativo)|c[óo]mo responden)(?![\\p{L}\\d])',
].join('|'), 'iu');

const HISTORICAL = wholeWords([
  '(?:ten|twenty|thirty|fifty|\\d+) years? (?:after|since|ago|on)',
  '(?:one|two|three|four|five|six|seven|eight|nine) years? (?:after|since|ago)',
  'years? after the (?:war|invasion|attack|strike|coup)',
  'decades? (?:after|since|ago)',
  'anniversary of',
  'since the 19\\d{2}s',
  'look(?:s|ing)? back',
  'commemorat\\w+',
  'hace (?:\\w+ )?(?:a[ñn]os?|d[ée]cadas?)',
  'aniversario de',
].join('|'));

const HYPOTHETICAL = /^\s*(?:could|would|might|what if|if|¿?podr[íi]a[n]?)(?![\p{L}\d])/iu;

const NON_GEOPOLITICAL = wholeWords([
  'football|soccer|premier league|champions league|nba|nfl|mlb|world cup|olympics?|tennis|cricket|rugby|formula ?1|f1|box office|movie|film|album|concert|oscars?|grammys?|celebrity',
  'f[úu]tbol|liga|mundial|tenis|pel[íi]cula|concierto',
  'robbery|burglary|shoplifting|murder trial|serial killer|domestic violence|bank heist|gang shootout|carjacking|drunk driver|robo|hurto|apu[ñn]alamiento|homicidio',
].join('|'));

const DOMESTIC_REGULATORY = wholeWords('(?:state |financial |securities )?regulators?|accounting firm|law firm|disciplinary|ethics (?:panel|board)|court sanctions?|attorney|lawyer|fifa|uefa');
const LABOR_CONTEXT = wholeWords('workers?|unions?|employees?|teachers?|nurses?|doctors?|pilots?|drivers?|working conditions|wages?|pay|pensions?|huelga');
const BUSINESS_OR_LOCAL = wholeWords('compan(?:y|ies)|firms?|suppliers?|vendors?|brands?|sponsors?|accounting|corporate|city council|school(?:s)?|zoning|tuition');

const NON_EVENT_SUMMARY_LEAD = wholeWords('joining (?:[\\p{L}-]+ )?board|named to (?:[\\p{L}-]+ )?board|appointed to|protests? (?:continue|held|erupt|against|over)|manifestaciones|protestas');

const DENIED_OR_WARNING = wholeWords([
  'den(?:y|ies|ied|ying)|warns?|threatens? to|planning (?:a |an )?(?:significant |major )?(?:missile |drone )?attack|foils?|thwarts?|averts?|prevents?',
  'niega[n]?|neg[óo]|desmiente[n]?|advierte[n]?|amenaza con|frustra[n]?|evita[n]?',
].join('|'));

const PROTEST_OR_REACTION = wholeWords([
  'protests? (?:continue|held|against|over|march)|rally (?:against|over)|march(?:es)? against|position on|response to|spar over|urges? (?:an? )?end to|holding (?:[\\p{L}-]+ ){0,2}talks|having (?:[\\p{L}-]+ ){0,2}talks',
  'protestas? (?:contra|por|tras)|manifestaciones? (?:contra|por)|posici[óo]n oficial|mantiene[n]? conversaciones',
].join('|'));

const DRILL_OR_AFTERMATH = wholeWords([
  'drills?|war ?games?|simulations?|military exercises?|simulacros?|maniobras?|ejercicios? militares?',
  'jailed for|sentenced (?:to|for)|on trial (?:over|for)|convicted of|funeral held for|condenad[oa] por|juicio por|funeral por',
].join('|'));

const NON_EVENT_SEVERITY = /drill or simulation|court case, a sentence or a funeral|background, opinion or fact-checking/i;

// Extract the main action clause before subordinate background phrases ("after US strikes", "over US air strikes").
const BACKGROUND_CLAUSE = /\s+\b(?:after|following|over|(?<!attacks? )against|amid|since|tras|despu[ée]s de|en medio de)\b[\s\S]*$/iu;
function mainClauseForConflict(text) {
  return text.replace(BACKGROUND_CLAUSE, '').trim();
}

// A bare "attack" is often a crime, a cyberattack or criticism. It counts only when one country's attack on another kills people.
const PEOPLE = '(?:\\d[\\d.,]*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens|scores|hundreds|thousands|several|many|people|civilians|soldiers|children|un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|decenas|cientos|varios|civiles|personas)';
const DEATHS = wholeWords([
  `(?<!(?:could|may|might|would|will|to) )kill(?:s|ed|ing)? (?:(?:at least|more than|about|around|nearly|up to) )?${PEOPLE}`,
  `(?<!(?:no|not) )${PEOPLE} (?:(?:people|civilians|soldiers|children|personas|civiles) )?(?:dead|killed|muert[oa]s)`,
  `mata[n]? (?:al menos )?(?:a )?(?:al menos )?${PEOPLE}`,
].join('|'));
const NOT_MILITARY = wholeWords('knife|stabb\\p{L}*|gunm[ae]n|shooter|suspects?|teenager|tourists?|migrants?|dissidents?|hackers?|ransomware|cyber-?attacks?|cuchillo|ciberataques?');
const ATTACK_EN = /(?<![\p{L}\d-])(?:(?:new|fresh|overnight|latest|massive|major|large-scale|mass|deadly|combined|military|air|aerial|rocket|ground|naval) )*attack(?:s|ed)?(?: on| against)? /giu;
const ATTACK_ES = /(?<![\p{L}\d-])ataques? (?:(?:nuevos?|masivos?|nocturnos?) )*(\p{L}+) (?:a|contra|sobre|en) /giu;

function isDeadlyAttackOnCountry(text) {
  if (!DEATHS.test(text) || NOT_MILITARY.test(text)) return false;
  // The full text goes along only to settle the language.
  const named = (part) => countriesIn(part, text, directory).filter((c) => c.from === 'headline');
  const target = (match) => named(text.slice(match.index + match[0].length).split(' ').slice(0, 4).join(' '))[0]?.country.slug;
  const between = (attacker, match) => Boolean(attacker && target(match) && attacker !== target(match));
  return [...text.matchAll(ATTACK_EN)].some((match) => {
    const head = text.slice(0, match.index).trimEnd().split(' ').slice(-3).join(' ');
    return between(named(head).find((c) => head.endsWith(c.word))?.country.slug, match);
  }) || [...text.matchAll(ATTACK_ES)].some((match) => between(named(match[1])[0]?.country.slug, match));
}

// Lane 1: conflict (specific armed action or intensification in the main clause).
const CONFLICT_RULES = [
  {
    reason: 'describes airstrikes',
    pattern: wholeWords('air ?strikes?|ataques? a[ée]reos?'),
  },
  {
    reason: 'describes a missile strike',
    pattern: wholeWords('missile (?:strikes?|attacks?|barrage)|ataques? con misiles?|misiles? (?:alcanzan|impactan|golpean)'),
  },
  {
    reason: 'describes a drone strike',
    pattern: wholeWords('drone (?:strikes?|attacks?)|ataques? con drones?'),
  },
  {
    reason: 'describes shelling or bombardment',
    pattern: wholeWords('artillery (?:fire|strikes?|attacks?|shelling|barrage|duels?|hits?)|shelling|bombard(?:ed|ing|ment)|bombardeos?|bombardea[n]?'),
  },
  {
    reason: 'describes a ground offensive or invasion',
    pattern: wholeWords('invasion|invades?|invaded|ground offensive|counter-?offensive|new offensive|invasi[óo]n|invade[n]?|ofensiva (?:terrestre|militar)|contraofensiva'),
  },
  {
    reason: 'describes armed clashes or heavy fighting',
    pattern: wholeWords('heavy fighting|border clash(?:es)?|fuertes combates|enfrentamientos? armados?'),
  },
  {
    reason: 'describes intensified or renewed armed action',
    pattern: wholeWords('(?:strikes?|attacks?|fighting|clashes?|bombing|shelling|offensive|conflict|war) intensif(?:y|ies|ied)|intensif(?:y|ies|ied) (?:strikes?|attacks?|fighting|clashes?|bombing|shelling|offensive|air ?strikes?)|escalat(?:es|ed|ing) (?:strikes?|attacks?|fighting|conflict)|resumes? (?:strikes?|fighting|bombing|offensive)|intensifica[n]? (?:los )?(?:ataques?|combates?|bombardeos?)|reanuda[n]? (?:los )?(?:ataques?|bombardeos?|combates?)'),
  },
  {
    reason: 'describes a military strike',
    pattern: wholeWords([
      '(?:US|Israeli|Russian|Ukrainian|Iranian|Saudi|Turkish|military|retaliatory|precision|naval) strikes?',
      'launches? (?:strikes?|attacks?|missiles?|drones?|offensive)',
      'cross-border (?:raid|strike|attack|shelling)',
      'troops (?:enter|cross|advance|storm)',
      'struck (?:targets?|(?:a |the )?(?:shipyard|port|base|city|capital|depot|plant|facility|bridge|convoy))',
      'incursi[óo]n transfronteriza|lanza[n]? (?:ataques?|misiles?|drones?|una ofensiva)',
      'ataca[n]? (?:un |el |la )?(?:astillero|puerto|base|ciudad|capital|planta|buque|convoy)',
    ].join('|')),
  },
  {
    reason: 'describes deadly armed action against a country',
    skipIf: (text) => !isDeadlyAttackOnCountry(text),
    pattern: wholeWords('attack(?:s|ed)?|ataques?'),
  },
];

// Armed forces on the move. Relief work, withdrawals and "sends a message to troops" are not deployments.
const FORCES = 'troops|soldiers|paratroopers|warships?|naval (?:ships|vessels)|(?:aircraft )?carrier(?: strike)? group|aircraft carriers?|fighter jets|warplanes|air defen[cs]e (?:systems?|batter(?:y|ies)|units?)|missile (?:launchers|systems|batteries)';
const FORCE_GAP = '(?:(?:tens|hundreds|thousands|dozens|scores) of )?(?:(?!(?:to|for|with|of|from|by|in|on|and|aid|police|task|civil(?:ian)?|volunteer|security|medical|work|labou?r)(?![\\p{L}\\d]))[\\p{L}\\d.,’\'-]+ ){0,3}';
// "Tanks" and "forces" also have civilian meanings, so tanks take only military or neutral words before them.
const TANKS = '(?<!(?<![\\p{L}\\d])(?:water|transit|utility|fuel|gas|oxygen|hospital|sewage)(?![\\p{L}\\d])[^.;]*)(?:(?:\\d[\\d.,]*|more|new|its|dozens of|battle|main|heavy|army|military|armou?red|leopard|abrams|challenger|\\p{L}+(?:ian|ish|ese)) ){0,3}tanks(?! of)';
const MOVED = `(?:${FORCE_GAP}(?:${FORCES}|forces(?= (?:to|into|near|along|toward|towards|on|across|in|at|from)(?![\\p{L}\\d])|[,.;]|$))|${TANKS})`;
const RULED_OUT = '(?! (?:to(?: [\\p{L}-]+){1,3} )?(?:(?:is|are|was|were|has been|have been) )?ruled out)';
const RELIEF_WORK = wholeWords('floods?|flooding|earthquake|wildfires?|hurricane|storms?|rescue|relief|parade|inundaci\\p{L}*|terremoto|incendios?|hurac[áa]n|rescate|desfile');

// Lane 2: risk (emerging geopolitical risk, threats, warnings, sanctions, chokepoints, airspace/NATO, nuclear).
const RISK_RULES = [
  {
    reason: 'mentions sanctions or export restrictions',
    skipIf: (text) => DOMESTIC_REGULATORY.test(text),
    pattern: wholeWords([
      'sanctions?|embargo(?:es)?|asset freezes?|frozen assets|export (?:bans?|controls?)|blacklist(?:s|ed)?|restrictive measures',
      'tariffs? (?:on|against) (?:oil|gas|energy|chips|semiconductors|minerals)',
      'sanciones|embargo(?:s)?|congelamiento de activos|activos congelados|controles? de exportaci[óo]n|medidas restrictivas',
    ].join('|')),
  },
  {
    reason: 'reports airspace violations or NATO tension',
    pattern: wholeWords('airspace violations?|divide NATO|violaci[óo]n(?:es)? del espacio a[ée]reo'),
  },
  {
    reason: 'warns against escalation',
    pattern: wholeWords('warns? (?:against|of) (?:further |military )?escalation|advierte (?:contra |sobre )?(?:una )?(?:mayor )?escalada'),
  },
  {
    reason: 'mentions naval operations near a chokepoint',
    pattern: wholeWords([
      '(?:expanding )?naval operations?[\\s\\S]{0,40}(?:strait of hormuz|red sea|bab[ -]el[ -]mandeb|suez canal|panama canal|black sea|taiwan strait)',
      'operaciones navales[\\s\\S]{0,40}(?:estrecho de ormuz|mar rojo|canal de suez|canal de panam[áa]|mar negro|estrecho de taiw[áa]n)',
    ].join('|')),
  },
  {
    reason: 'mentions shipping or corridor disruption',
    pattern: wholeWords([
      '(?:strait of hormuz|red sea|bab[ -]el[ -]mandeb|suez canal|panama canal|black sea|taiwan strait)[\\s\\S]{0,60}(?:disrupt|block|close|halt|rerout|seiz|attack|threat|risk|suspend|tanker|ship)',
      'blockade|seizes? (?:a )?(?:tanker|vessel|ship)|halts? (?:shipping|tankers)|reroutes? (?:ships|vessels)|shipping (?:disruption|lanes?)',
      '(?:estrecho de ormuz|mar rojo|canal de suez|canal de panam[áa]|mar negro|estrecho de taiw[áa]n)[\\s\\S]{0,60}(?:interrump|bloque|cierr|suspende|amenaz|atac|buque|petrolero)',
      'bloqueo naval|incauta[n]? (?:un )?(?:buque|petrolero)|corte de gasoducto',
    ].join('|')),
  },
  {
    reason: 'mentions a military deployment or movement',
    skipIf: (text) => RELIEF_WORK.test(text) || BUSINESS_OR_LOCAL.test(text),
    pattern: wholeWords([
      `(?<!refus\\p{L}* to )(?:re)?deploy(?:s|ed|ing)? (?:${MOVED}|${FORCE_GAP}(?:missiles|jets|carrier))`,
      `(?<!refus\\p{L}* to )(?:sends?|sending|sent|mov(?:es?|ed|ing)|mass(?:es|ed|ing)|dispatch(?:es|ed|ing)?|reposition(?:s|ed|ing)?) ${MOVED}(?! home)`,
      `(?:(?:troop|military|naval) (?:deployments?|movements?|build-?ups?)|deployment of ${FORCE_GAP}(?:${FORCES}|missiles))${RULED_OUT}|(?:${FORCES}) (?:arrives?|deployed|massed|massing|gather)`,
      '(?:despliega|env[íi]a|mueve|moviliza|traslada)[n]? (?:(?!(?:a|al|para|con|de)(?![\\p{L}\\d]))[\\p{L}\\d.,-]+ ){0,3}(?:tropas|soldados|buques|portaaviones|cazas|tanques(?! de (?!guerra|combate))|misiles|sistemas de defensa a[ée]rea)',
      'despliegue (?:de (?:[\\d.]+ )?(?:tropas|soldados)|militar|naval)|tropas (?:desplegadas|enviadas)',
    ].join('|')),
  },
  {
    reason: 'warns of a military or security threat',
    skipIf: (text) => LABOR_CONTEXT.test(text),
    pattern: wholeWords([
      '(?:military|missile|nuclear|retaliat\\w+) threats?',
      'warns? (?:of |about )?(?:possible |potential |imminent |fresh )?(?:air ?|missile |drone |military |naval |cross-border )?(?:strikes?|attacks?)',
      'warns?[\\s\\S]{0,70}(?:threaten(?:s|ing)? (?:regional |global |international )?security|planning (?:a |an )?(?:significant |major )?(?:[\\p{L}’\']+ ){0,3}(?:missile |drone )?attack|could strike|retaliation|war\\b)',
      'threatens? (?:to )?(?:strike|attack|retaliate|invade|blockade|close|respond)',
      'mobili[sz](?:es?|ed|ation)|high alert',
      'amenazas? (?:militar(?:es)?|nucleares?|de ataque|de misiles)|advierte (?:de |sobre )?(?:posibles? )?(?:ataques?|guerra|represalias?)',
      'amenaza con (?:atacar|responder|represalias?|bloquear|cerrar)|movilizaci[óo]n|alerta m[áa]xima',
    ].join('|')),
  },
  {
    reason: 'mentions nuclear tensions or inspections',
    pattern: wholeWords([
      'nuclear (?:tensions?|weapons?|tests?|threat|escalation|standoff|enrichment|inspections?|watchdog|site|facility)',
      'uranium enrichment|IAEA|loses? access[\\s\\S]{0,30}nuclear',
      'tensiones? nucleares?|armas? nucleares?|ensayo nuclear|amenaza nuclear|enriquecimiento de uranio|OIEA|inspecciones? nucleares?',
    ].join('|')),
  },
  {
    reason: 'reports diplomatic rupture or closure',
    skipIf: (text) => BUSINESS_OR_LOCAL.test(text),
    pattern: wholeWords([
      '(?:severs?|breaks?|cuts?|suspends?) diplomatic (?:ties|relations)',
      '(?:countries|governments?|nations?|embassy|ministry|foreign minister|president|prime minister)[\\s\\S]{0,40}(?:severs?|breaks?|cuts?|suspends?) (?:diplomatic )?(?:ties|relations)',
      'expels? (?:diplomats?|ambassador|envoy)|recalls? (?:its )?(?:ambassador|envoy)',
      'closes? (?:its )?(?:embassy|airspace|border)|diplomatic (?:rift|rupture|crisis|standoff)|breaks? off relations|suspends? (?:cooperation|treaty|pact)',
      'rompe[n]? (?:relaciones(?: diplom[áa]ticas)?|lazos)|suspende[n]? relaciones|expulsa[n]? (?:a )?(?:diplom[áa]ticos|embajador)',
      'retira[n]? (?:a su )?embajador|cierra[n]? (?:su )?(?:embajada|espacio a[ée]reo|frontera)|ruptura diplom[áa]tica|crisis diplom[áa]tica',
    ].join('|')),
  },
  {
    reason: 'reports suspected infrastructure or cyber risk',
    pattern: wholeWords([
      '(?:cyber-?attack|ransomware|sabotage)[\\s\\S]{0,50}(?:grid|infrastructure|government|ministry|bank|cable|port|military|state)',
      'undersea cable|subsea cable|pipeline (?:sabotage|attack|shut)|power grid attack',
      '(?:ciberataque|sabotaje)[\\s\\S]{0,50}(?:infraestructura|gobierno|ministerio|banco|cable|puerto|militar)|cable submarino',
    ].join('|')),
  },
  {
    reason: 'reports a disputed military or security claim',
    pattern: wholeWords([
      'denies (?:an? )?(?:cyber-?attack|attack|strike|sabotage|raid|shelling)|accuses?[\\s\\S]{0,40}of (?:attack|strike|sabotage|drone)',
      'niega (?:un )?(?:ciberataque|ataque|bombardeo|sabotaje)|acusa[\\s\\S]{0,40}de (?:ataque|sabotaje)',
    ].join('|')),
  },
];

// Lane 3: diplomacy (talks, mediation, treaties, ceasefires, Security Council, official diplomatic responses).
const DIPLOMATIC_ACTOR = wholeWords('foreign ministers?|ministers?|envoys?|ambassadors?|ministry|president|prime minister|secretar(?:y|ies) of state|state department|white house|kremlin|governments?|nations?|countries|un|nato|eu');

const DIPLOMACY_RULES = [
  {
    reason: 'reports diplomatic talks',
    skipIf: (text) => LABOR_CONTEXT.test(text) || BUSINESS_OR_LOCAL.test(text)
      || (!/(?:border|peace|cease-?fire|truce|nuclear|arms|security|sanctions|hostage|diplomatic|bilateral|high-level|ministerial) talks|security guarantees?|peace (?:process|negotiations?|summit)|mediat|broker|conversaciones|di[áa]logos|negociaciones|tregua|alto el fuego/iu.test(text)
        && !DIPLOMATIC_ACTOR.test(text)
        && countriesIn(text, '', directory, 2).length === 0),
    pattern: wholeWords([
      '(?:border|peace|cease-?fire|truce|nuclear|arms|security|sanctions|hostage|diplomatic|bilateral|high-level|ministerial) talks',
      '(?:holding|having|holds?|held|begins?|opens?|resumes?) (?:[\\p{L}-]+ ){0,3}talks (?:with|over|between|on)',
      'foreign ministers? (?:meet|meets|hold|held|discuss|gather)|security guarantees?',
      'peace (?:talks|process|negotiations?|summit)',
      'negotiat(?:es?|ed|ing|ions?) (?:a |to |over |for |with )?(?:cease-?fire|truce|peace|hostages?|deal|treaty|border|nuclear|sanctions|end to)',
      'mediat(?:es?|ed|ing|ion|ors?)|brokering|brokered (?:a )?(?:deal|truce|cease-?fire|agreement)|diplomatic (?:talks|solution|breakthrough|push|mediation)|hostage (?:deal|talks|release)',
      'mantiene[n]? conversaciones|sostiene[n]? di[áa]logos|negociaciones? de paz|conversaciones? de paz|mediaci[óo]n|mediador(?:es)?|negocia[n]? (?:una )?(?:tregua|alto el fuego|paz|acuerdo)',
    ].join('|')),
  },
  {
    reason: 'mentions ceasefire or truce efforts',
    pattern: wholeWords('cease-?fires?|truces?|alto el fuego|tregua'),
  },
  {
    reason: 'mentions a treaty or diplomatic agreement',
    pattern: wholeWords([
      'peace (?:deal|agreement|plan|treaty)|arms control (?:talks|treaty)|nuclear (?:talks|deal|agreement)|treat(?:y|ies)|de-?escalat(?:e|es|ed|ing|ion)',
      'acuerdo de paz|plan de paz|tratado|acuerdo (?:sobre rehenes|de alto el fuego|nuclear|fronterizo)|desescalada',
    ].join('|')),
  },
  {
    reason: 'reports an appeal for restraint or ending military action',
    pattern: wholeWords('urges? (?:an? )?(?:end to (?:military action|fighting|strikes?|hostilities)|restraint|de-?escalation|talks)|pide[n]? (?:el )?fin de (?:los ataques|las hostilidades|la acci[óo]n militar)'),
  },
  {
    reason: 'reports an official diplomatic response',
    pattern: wholeWords('(?:government|foreign ministry|official) (?:position|response) on|posici[óo]n oficial sobre'),
  },
  {
    reason: 'reports restored ties or a reopened crossing',
    pattern: wholeWords('restores? (?:diplomatic )?(?:ties|relations)|reopens? (?:embassy|border crossing)|reabre[n]? (?:su )?(?:embajada|paso fronterizo)|restablece[n]? (?:relaciones|lazos)'),
  },
  {
    reason: 'reports Security Council diplomacy',
    pattern: wholeWords('security council|consejo de seguridad|peacekeeping mandate'),
  },
];

// Clause guard for every lane. A match does not count when its own clause says it did not happen, is denied,
// or (for restrictions) has been lifted. Setbacks, refusals and restrictions that stay in force still count.
const CLAUSE = new RegExp([
  '[;:!?–—]|(?<!(?<![\\p{L}\\d])\\p{Lu})[.,](?!\\d)|\\s-\\s',
  '(?<![\\p{L}\\d])(?:but|while|although|though|however|as|after|following|since|when|despite|amid|over|if|pero|mientras|aunque|tras|cuando|si)(?![\\p{L}\\d])',
  '(?<![\\p{L}\\d])(?:and|y) (?=(?:impos|extend|expand|tighten|announc|threaten|warn|clos|deploy|expel|sever|hold|resum|open|maintain|insist|launch|invad|intensif|escalat|impon|lanz|ampl[íi]|anunci|amenaz|cierr|reanud)\\p{L}*(?<!ing)(?![\\p{L}\\d]))',
].join('|'), 'iu');
const WORD = '[\\p{L}\\d.’\'-]+';
const gap = (max, stop) => `(?: (?!(?:${stop})(?![\\p{L}\\d]))${WORD}){0,${max}}`;
const before = (words) => new RegExp(`(?<![\\p{L}\\d])(?:${words})$`, 'iu');

// "No breakthrough in peace talks" and "no aceptará sanciones" say nothing against the talks or the sanctions.
const NOT_ABOUT_IT = 'in|on|at|of|to|for|from|with|without|sin|before|antes|under|through|en|de|del|para|con|ante|a|end|let-up|sign|progress|breakthrough|only|longer|one|matter|fewer|less|ships?|tankers?|vessels?|traffic|acept\\p{L}*|toler\\p{L}*|permit\\p{L}*|descart\\p{L}*|reconoc\\p{L}*|ced\\p{L}*|cumpl\\p{L}*|avances?|se[ñn]al(?:es)?|fin';
const PLANS = '(?: (?:plans?|intention|need|evidence|reports?|hay planes|planes|intenci[óo]n|pruebas?) (?:for|to|of|de|para))?';
const CARRIED = '(?: (?:currently|yet|to|a|an|any|the|new|fresh|further|formal|plan(?:ned|ning)?|intend(?:ing)?|seek(?:ing)?|consider(?:ing)?|going|be|been|being|have|having|hold(?:ing)?|held|in|under|facing|sign(?:ed|ing)?|impos(?:e|ed|ing)|launch(?:ed|ing)?|start(?:ed|ing)?)){0,5}';
// Denying a breach, a role or access confirms that the treaty, attack or site exists.
const NOT_DENIED = 'violat\\p{L}*|breach\\p{L}*|breaking|evad\\p{L}*|flout\\p{L}*|undermin\\p{L}*|delay\\p{L}*|stall\\p{L}*|derail\\p{L}*|leaving|quitting|involvement|role|responsibility|links?|behind|access|entry|violar|incumplir|evadir|participaci[óo]n|responsabilidad|acceso';
const DENIED_BEFORE = [
  `(?<!with )no${PLANS}${gap(3, NOT_ABOUT_IT)}`,
  `(?:not(?! to)|(?:decid|agree|opt|vow|pledg|promis|cho)\\p{L}* not to|never|cannot|\\p{L}+n[’']t|yet to|no longer)${CARRIED}`,
  `(?:den(?:y|ies|ied|ying)|denials? of|(?:reject|dismiss|refut)(?:s|es|ed)? (?:claims?|reports?|rumou?rs?|allegations?)|nieg[ao]n?|neg[óo]|desmiente[n]?|desminti[óo])${gap(7, NOT_DENIED)}`,
].join('|');
const NOT_HAPPENING = before(`${DENIED_BEFORE}|(?<=^\\s*)sin${gap(2, NOT_ABOUT_IT)}`);
const NEGATED = {
  conflict: NOT_HAPPENING,
  diplomacy: NOT_HAPPENING,
  // Talks that end "without a ceasefire" are a setback, but "without sanctions" means there are none.
  risk: before(`${DENIED_BEFORE}|(?:without|with no|sin|(?<!not |n[’']t |never |yet )(?:rul(?:es|ed) out|(?<!to )rule out|averts?|averted)|(?<!no )descarta[n]?)${gap(3, NOT_ABOUT_IT)}`),
};
const NEGATED_AFTER = new RegExp(`^(?: (?:on|with|for|between|of|against|in|con|contra|entre|de|a|en|sobre)(?: ${WORD}){1,4}?)?(?:${[
  '(?: (?:is|are|was|were|has|have|had|been|be))*(?: (?:not|never)|(?<=\\p{L})n[’\']t)(?: (?:yet|been|being|currently|be))* (?:in (?:place|force|effect)|under ?way|planned|scheduled|imposed|signed|happening|taking place|held|started|begun)',
  ' (?:is|are|was|were) (?:denied|false|untrue|baseless)| denied by',
  ' no (?:se |est[áa]n? |han? sido |fue(?:ron)? )*(?:firm|impus|impuest|planead|previst|en marcha|en vigor|celebr)\\p{L}*',
].join('|')})(?![\\p{L}\\d])`, 'iu');
// Long patterns can span the denial itself: "Government denies it suspends ties".
const NEGATED_INSIDE = /^(?!warn|adviert)[^.;]*\s(?:den(?:y|ies|ied)|nieg[ao]n?|not (?:sever|break|cut|suspend|block|clos|halt|seiz|attack|threat)\p{L}*)\s/iu;
const CONDITION = /^[^.;]* (?:if|unless|until|once|hasta|si|salvo)(?![\p{L}\d])/iu;

const RESTRICTION = /sanction|sancion|blockade|bloqueo|embargo|freeze|frozen|congela|export|restricti|tariff/iu;
const LIFTED_BEFORE = before(`(?:lift|end|eas|remov|suspend|waiv|scrapp?|revok|repeal|releas)(?:e|s|es|ed|ing)? ?(?:of|to)?${gap(5, 'with|by|new|fresh|more|impos\\p{L}*|truce|deal|talks|waivers?|relief')}|(?:levanta|alivia|elimina|suspende|retira)(?:n|r|ron)?${gap(5, 'con|nuev[oa]s?')}|levant[óo]${gap(5, 'con|nuev[oa]s?')}|fin (?:de|del|al?)${gap(3, 'con')}`);
const LIFTED_AFTER = new RegExp(`^(?: (?:relief|waivers?)|(?: (?:on|against|of|contra|a|de|sobre)${gap(4, 'not|no|never|may|might|could|podr[íi]an?')})?(?: (?:is|are|was|were|has|have|to|will|be|been|being|finally|partly|partially|officially|fueron|han sido|son))* (?:lifted|eased|ended|removed|suspended|waived|scrapped|revoked|expired?|levantad[oa]s?|suspendid[oa]s?))(?![\\p{L}\\d])`, 'iu');
// Relief that is refused, requested or only possible leaves the restriction in place.
const NOT_LIFTED = wholeWords('not|no|never|cannot|\\p{L}+n[’\']t|without|refus\\p{L}*|reject\\p{L}*|den(?:y|ies|ied|ying)|fail\\p{L}*|urg\\p{L}*|call(?:s|ed|ing)?|demand\\p{L}*|seek\\p{L}*|wants?|asks?|appeals?|press\\p{L}*|consider\\p{L}*|weigh\\p{L}*|mulls?|could|may|might|would|until|unless|oppos\\p{L}*|blocks?|bid|push\\p{L}*|talks|hopes?|efforts?|nieg[ao]n?|rechaza[n]?|pide[n]?|exige[n]?|insta[n]?|podr[íi]a[n]?|sin');

function isDismissed(text, match, lane) {
  const end = match.index + match[0].length;
  const head = text.slice(0, match.index).split(CLAUSE).at(-1).trimEnd();
  const tail = text.slice(end).split(CLAUSE)[0];
  const conditional = CONDITION.test(text.slice(end));
  if (lane === 'risk') {
    const lifting = head.match(LIFTED_BEFORE);
    const liftedBefore = Boolean(lifting) && RESTRICTION.test(lifting[0] + match[0]);
    const liftedAfter = RESTRICTION.test(match[0]) && LIFTED_AFTER.test(tail);
    // "Ends sanctions relief" tightens again, so two reversals cancel out.
    if (liftedBefore || liftedAfter) return liftedBefore !== liftedAfter && !conditional && !NOT_LIFTED.test(head);
  }
  // "No ceasefire until" is a live position, but "no offensive until" still means no offensive.
  if (conditional && lane !== 'conflict') return false;
  return NEGATED[lane].test(head) || NEGATED_AFTER.test(tail) || NEGATED_INSIDE.test(match[0]);
}

function hasActiveMatch(rule, text, lane, dismissed) {
  if (dismissed.has(rule) || rule.skipIf?.(text) || !rule.pattern.test(text)) return false;
  const matches = [...text.matchAll(new RegExp(rule.pattern, 'giu'))];
  if (matches.some((match) => !isDismissed(text, match, lane))) return true;
  dismissed.add(rule);
  return false;
}

const SIGNAL_CACHE = new Map();
const MAX_CACHE = 1500;

// `dismissed` collects rules whose event the headline denies, so the summary cannot bring the same one back.
function matchText(text, sourceLabel, { allowConflict, literal, dismissed }) {
  if (allowConflict) {
    const clause = mainClauseForConflict(literal);
    for (const rule of CONFLICT_RULES) {
      if (hasActiveMatch(rule, clause, 'conflict', dismissed)) {
        return { lane: 'conflict', from: sourceLabel, reason: `${sourceLabel} ${rule.reason}` };
      }
    }
  }
  // Check diplomacy before broad warning/risk when the main clause is an active UN Security Council / talks headline.
  // Keep explicit warnings/threats in risk first (e.g. "Cuba warns UN Security Council that US strikes threaten...").
  const isWarning = /\b(?:warns?|advierte)\b/iu.test(text);
  const firstRules = isWarning
    ? [['risk', RISK_RULES], ['diplomacy', DIPLOMACY_RULES]]
    : [['diplomacy', DIPLOMACY_RULES], ['risk', RISK_RULES]];

  for (const [lane, rules] of firstRules) {
    for (const rule of rules) {
      if (hasActiveMatch(rule, text, lane, dismissed)) {
        return { lane, from: sourceLabel, reason: `${sourceLabel} ${rule.reason}` };
      }
    }
  }
  return null;
}

/**
 * Classifies one story headline and summary into an exclusive lane (`conflict`, `risk`, `diplomacy`) or `null`.
 * Prioritizes main-clause concrete headline signals over background mentions and ignores explainers/reactions.
 */
export function classifySignal(title = '', summary = '') {
  const rawTitle = String(title ?? '').trim();
  const cleanTitle = rawTitle.replace(EDITORIAL_PREFIX, '').trim();
  const cleanSummary = String(summary ?? '').trim();
  const key = `${rawTitle}\0${cleanSummary}`;
  if (SIGNAL_CACHE.has(key)) return SIGNAL_CACHE.get(key);

  let result = null;
  if (cleanTitle && !OPINION_OR_FEATURE.test(cleanTitle) && !HISTORICAL.test(cleanTitle) && !NON_GEOPOLITICAL.test(cleanTitle)) {
    const dismissed = new Set();
    const titleEval = explainSeverity(cleanTitle);
    const titleSkipConflict = HYPOTHETICAL.test(cleanTitle)
      || DENIED_OR_WARNING.test(cleanTitle)
      || PROTEST_OR_REACTION.test(cleanTitle)
      || DRILL_OR_AFTERMATH.test(cleanTitle)
      || titleEval.reasons.some((r) => NON_EVENT_SEVERITY.test(r));

    result = matchText(cleanTitle, 'Headline', { allowConflict: !titleSkipConflict, literal: titleEval.literal, dismissed });

    // Use summary only when the headline is not a routine/non-event lead or protest reaction.
    if (!result && cleanSummary && !HYPOTHETICAL.test(cleanTitle) && !NON_GEOPOLITICAL.test(cleanSummary)
      && !NON_EVENT_SUMMARY_LEAD.test(cleanTitle) && !PROTEST_OR_REACTION.test(cleanTitle)) {
      const sumEval = explainSeverity(`${cleanTitle} ${cleanSummary}`);
      const summaryLiteral = sumEval.literal.slice(cleanTitle.length + 1);
      const summarySkipConflict = titleSkipConflict
        || DENIED_OR_WARNING.test(cleanSummary)
        || DRILL_OR_AFTERMATH.test(cleanSummary)
        || sumEval.reasons.some((r) => NON_EVENT_SEVERITY.test(r));
      result = matchText(cleanSummary, 'Summary', { allowConflict: !summarySkipConflict, literal: summaryLiteral, dismissed });
    }
  }

  if (SIGNAL_CACHE.size >= MAX_CACHE) SIGNAL_CACHE.clear();
  SIGNAL_CACHE.set(key, result);
  return result;
}
