# Country Intelligence

A searchable section at `countries.html`: 200 places, researched pages for China, Cuba, Iran, Russia, Ukraine and the United States, and shared histories for China and Russia and for Cuba and Iran.

## Run it

```sh
npm ci
npm test
npm run build
PORT=4196 npm run serve   # then open http://127.0.0.1:4196/countries.html
```

`npm run dev` also serves it at `/countries.html`.

| Address | Shows |
| --- | --- |
| `countries.html` | Search and directory |
| `countries.html#/find/copper` | Search results |
| `countries.html#/kenya`, `#/kenya/money` | A country, or one section of it |
| `countries.html#/united-states`, `#/ukraine/controversies` | A researched country, or one section of it |
| `countries.html#/cuba/iran`, `#/iran/cuba` | Shared history, from either side |
| `countries.html#/china/russia`, `#/russia/china` | Shared history of China and Russia, from either side |
| `countries.html#/cuba/iran/credit-line` | One dated entry |

From the home page: **Countries** in the navigation, **Country Intelligence** in the Explore menu, or the search box.

## Files

| Path | Holds |
| --- | --- |
| `src/countries/roster.js` | The 200 places, former names and UN status. Edit this by hand. |
| `src/countries/directory.json`, `public/data/country-profiles.json` | Generated. Do not edit. |
| `scripts/bake-countries.mjs` | Builds both generated files from a pinned Factbook revision |
| `src/countries/deep/` | Researched entries, one file per country or pair. `sources.js` lists the Cuba and Iran sources and the review date; `sources-us-ukraine.js` lists the United States and Ukraine sources; `sources-china-russia.js` lists the China and Russia sources. |
| `src/countries/evidence.js` | Evidence labels and the rules for using them |
| `src/countries/lib.js`, `match.js` | Search, routes and links between countries |
| `src/countries/views.js`, `main.js`, `countries.css` | The pages |
| `test/countries.test.js` | Coverage, search, evidence and money rules |
| `test/countries-us-ukraine.test.js` | Section, source, date-order and money rules for the United States and Ukraine |
| `test/countries-china-russia.test.js` | Section, source, date-order, money, shared-history and dated-event rules for China, Russia and unnamed countries |

To rebuild the data: `node scripts/bake-countries.mjs`. It downloads the pinned revision and checks Wikipedia article titles.

## Coverage

- All 193 UN members, both UN observer States (Holy See, Palestine), and Cook Islands, Kosovo, Niue, Taiwan and Western Sahara, each with a status line.
- Every place except China, Cuba, Iran, Russia, Ukraine and the United States relies on one source: the archived CIA World Factbook. It is a US government view, in the public domain, and closed on 4 February 2026. The pages say so, and say that controversies were not researched.
- Countries without their own researched profile also show dated, sourced events from Meridian’s researched pages that name them, labelled as a partial selection rather than a full history.
- Palestine combines two Factbook pages. Every value names the part it describes, because the two sets of figures cannot be merged.
- "Countries named in this history" is a name match, not a judgement about the relationship.
- The longer Wikipedia history loads only when a reader asks for it. It is not reviewed.

## Evidence rules

`checkEvidence` enforces these, and the tests run it on every researched entry.

- A label must say what it covers. It never covers the whole entry.
- **Documented** needs an official record or published research.
- **Corroborated** needs two different origins, each cited through a different publisher or agency. Two outlets repeating one statement do not count.
- **Alleged** and **Disputed** must name the claimant and give the other side.
- **Disproven** is defined but unused. No entry justified it.
- Anything resting on one side has no label and reads "Reported by …".

The test checks that origins are named and differ. It cannot tell whether two origins are truly independent, so an editor must judge that.

### Judgements made on 29 December 2026

- Iran's credit to Cuba, its use (about €80 million of €200 million), the 2016 debt and the 550 wagons all trace to Iranian officials or the manufacturer. They carry no label.
- The €500 million ceiling was reported in 2008, 2009 and 2011. It is one ceiling, not three loans.
- No source was found showing whether Cuba cleared the debt by the 2019 target.
- One analyst's figures ($60 million plant, €20 million a year in credit) had no second origin. The first is attributed and the second is left out.
- ISNA dates Castro's visit to Tehran to June 1991. Reuters and AFP date it to May 2001, which the page uses.
- US claims about germ weapons are Disputed. Claims about Iranian drones are Alleged.
- No evidence was found for Iranian funding of nuclear weapons work in Cuba, so the section does not mention the idea.
- The US strike on Havana of 28 December 2026 was still developing. Review it first.

### United States and Ukraine, 29 December 2026

- These pages favour settled history. Ukraine's leaves out front lines, military casualty claims and peace talks. The US page stops at 2021, apart from the 2025 pardons, dated debt figures and the expiry of New START.
- The two US military aid totals ($66.9 billion provided to January 2025, $65.6 billion committed to September 2026) count differently and overlap. Never add them or read the difference as money returned.
- The EU's €266 billion is the Commission's own total and includes loans and guarantees. The $588 billion recovery figure is an estimate of need, not a pledge.
- Crimea's status, Russia's genocide claim and the value of CIA interrogation are Disputed. The International Criminal Court warrants are Alleged, because a warrant is not a verdict.
- The Holodomor label covers the famine and the European Parliament's recognition. The page gives one reference work's death toll, about four million; estimates vary, and the Factbook's total of over eight million covers two famines.
- The IMF's own pages block automated reading, so both loans are cited to news reports and carry no label. The findings in Ukraine's 2017 World Court case come from a legal society's summary; the court's page confirms only the judgment.
- UN, Kremlin, UNESCO and CIA pages that block automated reading or have moved are cited through the archived copies that were read.
- Review first: the US debt and its foreign holders, EU support, US aid, EU accession and the open World Court case.

### China and Russia, 29 December 2026

- China and Russia draw on English-language archives, UN records, US government histories, Arms Control Association estimates, World Bank GDP series and accessible official statements. No Chinese or Russian state archive was consulted.
- Contract values, loans and yearly trade totals are kept separate in the shared China and Russia ledger. The reported $400 billion Power of Siberia contract covers 30 years of future sales, the $25 billion oil loans lack published repayment figures, and China’s $228.1 billion customs figure for 2025 is not reconciled with President Putin’s nearly $240 billion figure.
- Controversies including Xinjiang, Hong Kong national security laws, the South China Sea arbitration award and EU sanctions over trade with Russia carry the Disputed label with both sides stated. ICC arrest warrants carry the Alleged label because a warrant is not a verdict.
- Some primary pages returned automated access blocks or maintenance notices during review, including Air University CASI, Asia Times and two Chinese ministry URLs. Where an accessible copy of an official text was readable, such as the Wayback capture of Khrushchev’s July 1960 letter, the University of Cagliari PDF of the May 1989 Gorbachev and Deng transcript, and China’s archived 12 July 2016 South China Sea statement, that copy is linked and marked. The Hong Kong Joint Declaration uses the full UN Treaty Series volume PDF at page 39.
- Review first for freshness, namely bilateral trade totals, Power of Siberia 2 price talks, EU sanctions listings, nuclear warhead estimates and GDP figures.

## Adding a researched country

1. Add its sources to a source file in `deep/` and its entries to a new file in `deep/`.
2. Register it in `deep/index.js`. A shared history is keyed by both slugs in alphabetical order.
3. Run `npm test`.
