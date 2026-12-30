import { sourceName, sourceRole } from '../data/sources.js';
import { publisherOf } from './coverage.js';
import { isSpanish, wholeWords } from './language.js';

// Reader-facing wording signals and coverage comparison.
// Everything here reflects wording in the feed text or source metadata. It verifies nothing.

const DISPUTED = wholeWords([
  'den(?:y|ies|ied|ying)(?! (?:the |an? )?(?:entry|visa|bail|asylum|permit|access|parole|permission|request|care|appeal|petition|motion|bid))',
  'reject(?:s|ed|ing)?(?! (?:the |an? )?(?:ceasefire|peace|truce|deal|offer|proposal|plan|bill|bid|pact|agreement|treaty|appeal|request|petition|motion|lawsuit|suit|application|bail|entry|visa|asylum|nomination|budget|demand|sanctions|tariffs))',
  'disputed(?! (?:islands?|waters?|territory|territories|border|region|zone|sea|area|land))',
  'disputes?|dismiss(?:es|ed)?|contradicts?|conflicting|unverified|unconfirmed|refutes?|rebuts?|false(?:ly)?|accus(?:es?|ed|ations?)|counter-?claims?|contested',
  'question(?:s|ed|ing)? (?:whether|that) (?:that |this |it )?is true',
  '(?:niega|niegan|neg[óo])(?! (?:el |la |los |las |un |una )?(?:entrada|acceso|visa|visado|asilo|fianza|permiso|apelaci[óo]n|solicitud|petici[óo]n|recurso))',
  '(?:rechaza[n]?|rechaz[óo])(?! (?:el |la |los |las |un |una )?(?:apelaci[óo]n|recurso|solicitud|petici[óo]n|oferta|propuesta|acuerdo|tregua|ley|plan|entrada|visa|visado|asilo|fianza|demanda|presupuesto))',
  'desmiente[n]?|contradice[n]?|versiones encontradas|sin confirmar|no confirmad[oa]|acusa[n]?|acusaci[óo]n|disputa',
].join('|'));
const CLAIM = wholeWords([
  'claims?|claimed|claiming|alleges?|alleged(?:ly)?|reportedly|reports? (?:say|suggest|indicate|show)|according to|says?|said|tells?|told|sources? (?:say|said|told)|insists?|argues?|asserts?',
  'seg[úu]n|afirma[n]?|asegura[n]?|sostiene[n]?|dice[n]?|dijo|denuncia[n]?|presunt[oa]s?|supuest[oa]s?|al parecer|fuentes (?:dicen|aseguran|se[ñn]alan)',
].join('|'));
const OFFICIAL = wholeWords([
  'official statement|press release|communiqu[eé]|spokesperson|spokesman|spokeswoman',
  '(?:ministry|government|white house|kremlin|pentagon|state department|foreign office|officials?|embassy|security council|army|military|police) (?:says?|said|announces?|announced|confirms?|confirmed|denies|denied|warns?|warned|urges?|urged|rejects?|rejected|issues?|issued|orders?|ordered|declares?|declared)',
  'comunicado|portavoz|vocer[oa]',
  '(?:gobierno|ministerio|canciller[ií]a|embajada|casa blanca|kremlin|pent[áa]gono|ej[ée]rcito|polic[ií]a|autoridades|oficiales?) (?:dice[n]?|dijo|anuncia|anunci[óo]|confirma|confirm[óo]|niega|neg[óo]|advierte|advirti[óo]|rechaza|rechaz[óo]|afirma|afirm[óo]|informa|inform[óo]|se[ñn]ala|se[ñn]al[óo])',
].join('|'));

const RULES = [
  { kind: 'disputed', label: 'Disputed wording', pattern: DISPUTED },
  { kind: 'claim', label: 'Reported claim', pattern: CLAIM },
  { kind: 'quoted-official', label: 'Quotes official', pattern: OFFICIAL },
];

const STOP = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'from', 'by', 'with', 'over', 'after', 'before', 'as', 'is', 'are', 'was', 'were',
  'el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'al', 'en', 'por', 'para', 'con', 'sin', 'sobre', 'tras', 'entre', 'contra', 'y', 'e', 'o',
]);

const WORDS_TO_NUM = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
};
const NUM_PART = '(?:\\d[\\d,]*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)';
const NON_PERSON_OBJECT = '(?! (?:the |a )?(?:proposals?|bills?|deals?|plans?|laws?|measures?|motions?|rules?|jobs?|projects?|budgets?|taxes|tax|subsidies|program(?:me)?s?|time|hopes?|talks?|bids?|votes?|efforts?|chances?)(?![\\p{L}\\d]))';
const TOLL_PATTERN = new RegExp([
  `(?:kill(?:s|ed|ing)?|deaths? of) (?:at least |more than |over |nearly |about |around |some )?(${NUM_PART})${NON_PERSON_OBJECT}`,
  `(?:deja(?:n)?|saldo de) (?:al menos |m[áa]s de |unos |unas |cerca de )?(${NUM_PART}) (?:personas )?(?:muert[oa]s?|fallecid[oa]s?|v[íi]ctimas mortales)`,
  `(?:mat[óo] a|murieron|mueren|fallecieron) (?:al menos |m[áa]s de |unos |unas )?(${NUM_PART})(?: personas)?`,
  `(${NUM_PART}) (?:people |others |civilians |children |personas )?(?:dead|killed|die[ds]?|muert[oa]s?|fallecid[oa]s?)`,
].map((p) => `(?<![\\p{L}\\d])${p}(?![\\p{L}\\d])`).join('|'), 'giu');
const NEGATED_TOLL_BEFORE = /(?<![\p{L}\d])(?:no|not|without|zero|sin|ning[úu]n[oa]?)(?: [\p{L}’'-]+){0,1}\s+$/iu;

function tollCount(text) {
  const source = String(text ?? '');
  for (const match of source.matchAll(TOLL_PATTERN)) {
    if (NEGATED_TOLL_BEFORE.test(source.slice(0, match.index))) continue;
    const raw = match[1] ?? match[2] ?? match[3] ?? match[4];
    if (!raw) continue;
    const key = raw.toLowerCase().replace(/,/g, '');
    const value = WORDS_TO_NUM[key] ?? Number(key);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return null;
}

const plainWord = (word) => word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const normHeadline = (title) => (String(title ?? '').match(/[\p{L}\d]+/gu) ?? []).map(plainWord).join(' ');
const contentWords = (title) => (String(title ?? '').match(/[\p{L}\d]{3,}/gu) ?? [])
  .filter((word) => !STOP.has(plainWord(word)));

/** Wording cues in a single item. Source role cues come from source metadata, never from guessed names. */
export function describeWording(title, summary = '', source = null) {
  const found = [];
  const role = source ? sourceRole(source) : null;
  if (role) found.push({ kind: 'official', label: 'Official statement', cue: role, from: 'source' });

  for (const rule of RULES) {
    if (found.some((f) => f.kind === rule.kind)) continue;
    const inTitle = String(title ?? '').match(rule.pattern);
    const inSummary = !inTitle && String(summary ?? '').match(rule.pattern);
    const match = inTitle || inSummary;
    if (match) {
      found.push({
        kind: rule.kind,
        label: rule.label,
        cue: match[0].trim(),
        from: inTitle ? 'headline' : 'summary',
      });
    }
  }
  return found;
}

/** Human-readable duration with no colons or semicolons. */
export function formatLatency(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return null;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

/** Publication-to-detection latency summary from `/api/news/status` for one source. */
export function latencyDetail(status, sourceId) {
  const latency = status?.sources?.find((s) => s.id === sourceId)?.latency;
  if (!latency || typeof latency !== 'object') return null;
  if (latency.samples > 0) {
    const medianText = formatLatency(latency.medianMs);
    const p95Text = formatLatency(latency.p95Ms);
    if (!medianText) return null;
    const tail = p95Text && p95Text !== medianText ? `, ${p95Text} at the slower end` : '';
    return {
      samples: latency.samples,
      medianText,
      p95Text,
      since: latency.since ?? null,
      summary: `Measured delay from publication to server detection is ${medianText} median${tail} across ${latency.samples} recent ${latency.samples === 1 ? 'item' : 'items'}.`,
    };
  }
  if (latency.since !== null && latency.since !== undefined) {
    return {
      samples: 0,
      medianText: null,
      p95Text: null,
      since: latency.since,
      summary: 'No new timed items have appeared since monitoring began in this run, so detection delay is not measured yet.',
    };
  }
  return null;
}

function offsetTextFor(item, earliestAt) {
  if (item.dateOnly) return 'date only';
  if (item.publishedAt === null && item.occurredAt !== undefined && item.occurredAt !== null) return 'event time';
  if (typeof item.publishedAt !== 'number' || !Number.isFinite(item.publishedAt)) return 'time not given';
  if (earliestAt === null) return 'time recorded';
  const diff = item.publishedAt - earliestAt;
  if (diff <= 60e3) return 'earliest report';
  const span = formatLatency(diff);
  return span ? `${span} later` : 'earliest report';
}

function buildSummary({ total, publisherCount, officialRoles, wordingDiffers, hasDisputed, tollsDiffer, copies }) {
  if (total <= 1) return 'One source in this group so far. That does not show whether the report is accurate.';
  const parts = [];
  if (publisherCount > 0) parts.push(`${publisherCount} ${publisherCount === 1 ? 'publisher' : 'publishers'}`);
  if (officialRoles.length > 0) {
    const label = officialRoles.length === 1 ? `1 official source (${officialRoles[0]})` : `${officialRoles.length} official sources`;
    parts.push(label);
  }
  const wording = copies.length > 0
    ? 'Identical headlines appear at more than one publisher.'
    : wordingDiffers ? 'Headline wording differs across articles.' : 'Headlines use nearly identical wording.';
  const dispute = hasDisputed ? ' Disputed wording appears in at least one report.' : '';
  const tollNote = tollsDiffer ? ' Reported death counts differ across articles.' : '';
  return `${total} articles from ${parts.join(' and ')}. ${wording}${dispute}${tollNote} Grouped headlines do not confirm one another.`;
}

/** Structured comparison across every article in a story group. */
export function compareCoverage(story) {
  const list = story?.coverage?.length ? story.coverage : [story];
  const exactTimes = list
    .filter((c) => !c.dateOnly && typeof c.publishedAt === 'number' && Number.isFinite(c.publishedAt))
    .map((c) => c.publishedAt);
  const earliestAt = exactTimes.length ? Math.min(...exactTimes) : null;
  const latestAt = exactTimes.length ? Math.max(...exactTimes) : null;
  const spanMs = earliestAt !== null && latestAt !== null && exactTimes.length >= 2 ? latestAt - earliestAt : null;

  const sourceIds = [...new Set(list.map((c) => c.source))];
  const publisherCount = new Set(sourceIds.filter((id) => !sourceRole(id)).map((id) => publisherOf(id))).size;
  const officialRoles = [...new Set(sourceIds.map((id) => sourceRole(id)).filter(Boolean))];
  const officialCount = sourceIds.filter((id) => Boolean(sourceRole(id))).length;

  const normalizedSets = list.map((c) => new Set(contentWords(c.title).map(plainWord)));
  const items = list.map((c, idx) => {
    const others = new Set(normalizedSets.flatMap((set, j) => (j === idx ? [] : [...set])));
    const seen = new Set();
    const uniqueTerms = list.length > 1
      ? contentWords(c.title).filter((w) => {
        const key = plainWord(w);
        if (others.has(key) || seen.has(key)) return false;
        seen.add(key);
        return true;
      }).slice(0, 3)
      : [];
    const role = sourceRole(c.source);
    const flags = describeWording(c.title, c.summary ?? '', c.source);
    return {
      ...c,
      name: sourceName(c.source),
      role,
      isOfficial: Boolean(role),
      language: isSpanish(`${c.title ?? ''} ${c.summary ?? ''}`) ? 'es' : 'en',
      flags,
      offsetText: offsetTextFor(c, earliestAt),
      uniqueTerms,
    };
  });

  // Detect identical headlines shared across different publishers.
  const byNorm = new Map();
  for (const c of list) {
    const key = normHeadline(c.title);
    if (!key) continue;
    byNorm.set(key, [...(byNorm.get(key) ?? []), c.source]);
  }
  const copies = [];
  for (const srcs of byNorm.values()) {
    if (new Set(srcs.map((id) => publisherOf(id))).size >= 2) {
      for (const id of srcs) if (!copies.includes(id)) copies.push(id);
    }
  }

  // Extract headline/summary death counts so readers see disagreements immediately.
  const tolls = list.flatMap((c) => {
    const count = tollCount(`${c.title ?? ''} ${c.summary ?? ''}`);
    return count === null ? [] : [{ source: c.source, count }];
  });
  const tollsDiffer = new Set(tolls.map((t) => t.count)).size >= 2;

  const wordingDiffers = list.length > 1 && items.some((item) => item.uniqueTerms.length > 0);
  const hasDisputed = items.some((i) => i.flags.some((f) => f.kind === 'disputed'));
  const hasClaim = items.some((i) => i.flags.some((f) => f.kind === 'claim'));
  const hasOfficial = items.some((i) => i.flags.some((f) => f.kind === 'official'));
  const hasQuotedOfficial = items.some((i) => i.flags.some((f) => f.kind === 'quoted-official'));

  return {
    total: list.length,
    distinctSources: sourceIds.length,
    publisherCount,
    officialCount,
    officialRoles,
    earliestAt,
    latestAt,
    spanMs,
    wordingDiffers,
    hasDisputed,
    hasClaim,
    hasOfficial,
    hasQuotedOfficial,
    tolls,
    tollsDiffer,
    copies,
    items,
    summary: buildSummary({ total: list.length, publisherCount, officialRoles, wordingDiffers, hasDisputed, tollsDiffer, copies }),
  };
}
