# Event analysis and provenance

Meridian uses keyword heuristics to estimate locations, topics, severity, coverage groups, and wording cues. None of these estimates verify whether a report is true.

## Default mode

Live opens first on a bare visit with no stored preference. An explicit `?mode=demo` or `?mode=live` query parameter overrides the starting mode for that visit, and choosing Demo or Live in the header stores the choice for later visits.

## Language and location cues

`src/lib/language.js` detects Spanish headlines and summaries by common function words and news terms while excluding Portuguese, French, and Italian markers. `src/lib/estimate.js` uses English and Spanish place names from `src/data/gazetteer.js`, checks `WHO` patterns so nationalities naming a person or organization do not become the location, and avoids picking a single country when three or more headline places tie without a preposition.

## Severity and topic heuristics

`explainSeverity` and `estimateTopic` support both English and Spanish news wording, including figurative exclusions, negation, denial, prevention, past-event references, and background labels. When unconfirmed or disputed wording appears alongside a severity signal, Meridian adds a note rather than implying confirmation.

## Grouping and deduplication

`src/lib/coverage.js` normalizes editorial prefixes such as `LIVE` and `EN VIVO`, keeps Spanish and English stopwords separate, prevents cross-language grouping, and allows reversed tied places (`Pakistan and Iran` and `Iran and Pakistan`) to match. Grouped entries retain `summary`, `place`, and timestamps so coverage comparison can inspect differences without claiming corroboration.

## Source provenance and detection timing

`src/lib/provenance.js` marks four kinds of cues from feed wording and source roles without inferring truth.

- **Disputed wording** marks denials, rejections, contradictions, and unconfirmed language while excluding access denials, court appeal rejections, ceasefire offer rejections, and disputed territory phrases.
- **Reported claim** marks attribution and allegation terms such as `claims`, `alleges`, `according to`, `según`, and `afirma`.
- **Quotes official** marks news reporting that cites statements from ministries, spokespeople, or government bodies without implying the officials published the article.
- **Official statement** is reserved for sources that carry a `role` in `src/data/sources.js`.

Death toll comparison requires explicit death wording after verbs such as `deja` so injured, displaced, or legislative counts (`kills 3 proposals`) are never treated as deaths.

When `/api/news/status` provides measured `sources[].latency`, Meridian shows median publication-to-detection timing inside unobtrusive expandable source details. When no new timed items have been observed in the current run, Meridian states that delay is not measured yet.

## Intelligence lanes

`src/intelligence/analysis.js` exports `buildIntelligence(items, { now, hours, sources })` for rolling 6, 24, and 48 hour windows over combined grouped live and archive items. `src/intelligence/signals.js` applies conservative English and Spanish keyword rules with headline priority and reuses `explainSeverity` literal masking to ignore figurative, negated, denied, hypothetical, historical, drill, court aftermath, sports, crime, and routine market wording. In every lane, a clause check ignores matches that are negated or denied (`No ceasefire talks planned`) and restrictions that have clearly been lifted (`EU lifts sanctions`), while refusals, stalled talks, conditional relief, and restrictions that stay in force still count. Deployments and movements of armed forces enter the risk lane, while relief work, refusals, and withdrawals do not. When every match for a rule in the headline is ruled out, the summary cannot select the story through that same rule. Each selected story enters at most one lane (`conflict`, `risk`, or `diplomacy`), requires a publication time even when an event time exists, excludes stale, demo, undated, date-only, future, and duplicate canonical items, and preserves current stories over matching archived copies. Ranking weighs evidence source, recency, estimated severity, and publisher variety while penalizing repeated places in top slots. The 12 returned `bins` represent coverage by publication time only and never claim event counts, verification, or trend.

### What changed

`src/intelligence/changes.js` exports `buildChanges(items, { now, hours, sources, archive, previousVisit, error, current })`, which returns `{ previous, reason, since, entries }`. It compares coverage, not events, and never states a trend.

- **Comparison.** `previous` holds grouped story counts for the equal window that ends where the selected one starts. A story with reports in both windows counts in each. `previous` is `null`, and `reason` says why, when the last load failed, the archive is missing, failed, or does not reach the start of the earlier window, any source is stale or failed, no report is held from the earlier window, or first-seen times leave open whether anything was recorded then. A zero therefore means that other reports were held but none entered that lane. Other gaps in the archive can go unnoticed.
- **Since the last visit.** `since` is the previous visit or the start of the window, whichever is later, and `null` without a valid earlier visit. Entries published after it are `fresh`, even when no comparison is possible.
- **Timeline.** Each entry lists its own grouped reports and the first report of up to eight closely related groups, including those before the window. Stale items and stale or failed sources are left out, as in the lanes. Related groups share a place and a subject. A shared sanctions sender, talks venue, or nationality alone does not link two reports, and neither do headlines that name different other countries. Sanctions on the same country are linked whoever imposes them.
