# Country Intelligence

A searchable section at `countries.html`: 200 places, researched pages for China, Cuba, India, Iran, Japan, Pakistan, the Philippines, Russia, Ukraine and the United States, and shared histories for China and Russia, Cuba and Iran, India and Pakistan, and Japan and the Philippines.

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
| `countries.html#/india/pakistan`, `#/pakistan/india` | Shared history of India and Pakistan, from either side |
| `countries.html#/japan/philippines`, `#/philippines/japan` | Shared history of Japan and the Philippines, from either side |
| `countries.html#/cuba/iran/credit-line` | One dated entry |

From the home page: **Countries** in the navigation, **Country Intelligence** in the Explore menu, or the search box.

## Files

| Path | Holds |
| --- | --- |
| `src/countries/roster.js` | The 200 places, former names and UN status. Edit this by hand. |
| `src/countries/directory.json`, `public/data/country-profiles.json` | Generated. Do not edit. |
| `scripts/bake-countries.mjs` | Builds both generated files from a pinned Factbook revision |
| `src/countries/deep/` | Researched entries, one file per country or pair. `sources.js` lists the Cuba and Iran sources and the review date; `sources-us-ukraine.js` lists the United States and Ukraine sources; `sources-china-russia.js` lists the China and Russia sources; `sources-india-pakistan.js` lists the India and Pakistan sources; `sources-japan-philippines.js` lists the Japan and Philippines sources and their own review date. |
| `src/countries/evidence.js` | Evidence labels and the rules for using them |
| `src/countries/lib.js`, `match.js` | Search, routes and links between countries |
| `src/countries/views.js`, `main.js`, `countries.css` | The pages |
| `test/countries.test.js` | Coverage, search, evidence and money rules |
| `test/countries-us-ukraine.test.js` | Section, source, date-order and money rules for the United States and Ukraine |
| `test/countries-china-russia.test.js` | Section, source, date-order, money, shared-history and dated-event rules for China, Russia and unnamed countries |
| `test/countries-india-pakistan.test.js` | Section, source, date-order, money, shared-history and Indus Waters Treaty status rules for India and Pakistan |
| `test/countries-japan-philippines.test.js` | Section, source, date-order and money rules for Japan and the Philippines, with signing kept apart from entry into force, promises from deliveries, and map directions |

To rebuild the data: `node scripts/bake-countries.mjs`. It downloads the pinned revision and checks Wikipedia article titles.

## Coverage

- All 193 UN members, both UN observer States (Holy See, Palestine), and Cook Islands, Kosovo, Niue, Taiwan and Western Sahara, each with a status line.
- Every place except China, Cuba, India, Iran, Japan, Pakistan, the Philippines, Russia, Ukraine and the United States relies on one source: the archived CIA World Factbook. It is a US government view, in the public domain, and closed on 4 February 2026. The pages say so, and say that controversies were not researched.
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

### India and Pakistan, 29 December 2026

- India and Pakistan draw on UN records, World Bank assessments and GDP series, US diplomatic histories, Arms Control Association estimates, PCA docket records, Indian official pages, legal commentary and independent news reports. No Indian or Pakistani state archive was consulted.
- The historical 1960 Indus Waters Treaty is kept separate from current implementation. The April 2025 abeyance decision, the 10 May 2025 ceasefire, the 31 August 2026 unanimous Court of Arbitration award in the Indus Waters Western Rivers Arbitration and India’s rejection of arbitral jurisdiction sit as separate dated entries with competing positions attributed to each party.
- Indus Waters Treaty Article V (UNTS Vol. 419, PDF pp. 148 and 150) committed India to a fixed £62,060,000 in ten equal annual instalments payable to the World Bank for the Indus Basin Development Fund. That clause establishes a treaty obligation rather than verified receipts, so annual receipts and final closeout figures remain unstated, and the ledger dates the obligation to `1960`. Pakistan’s 2022 flood assessment stays on Pakistan’s profile rather than the bilateral ledger, using the live World Bank press release URL ending in `new-assessme`.
- Verified supplemental references include the World Bank Indus Waters Treaty fact sheet dated 11 July 2018, the UN Peacemaker Simla Agreement PDF, the PCA case page (`https://pca-cpa.org/en/cases/284/`), and the direct 31 August 2026 PCA press release PDF (`https://docs.pca-cpa.org/2026/08/3c1dbc21-2023-01-20260831-pca-press-release.pdf`).
- The ASIL summary dated 21 September 2026 contains a date typo saying April 2026 for India’s abeyance decision. Al Jazeera reporting from 11 November 2026 and the 31 August 2026 PCA press release confirm April 2025, which the pages use and note in `sources-india-pakistan.js`.
- Reader-facing profiles state editorial gaps directly. Primary IMF programme documents were not reviewed, so Pakistan’s 37-month Extended Fund Facility reported at about $7 billion is cited to Al Jazeera with attribution and exact cumulative disbursements are left unstated.
- Searching for both names returns `#/india/pakistan` first, ahead of individual timeline hits from any pair including `#/china/russia/sco`, independent of pair registration order.
- In the shared ledger, the 1960 Article V payment obligation (`indus-waters`), the IMF facility (`imf-eff`), FY 2025–2026 central bank import payments (`trade-halt`, $203.8 million despite formal trade suspension) and hydroelectric project arbitration orders (`indus-award-2026`) are separated so non-comparable figures are never summed.
- Review first for freshness, namely the Neutral Expert decision on Ratle and Kishenganga expected in July 2027, bilateral trade figures, IMF review disbursements, nuclear warhead estimates and GDP figures.

### Japan and Philippines, 30 December 2026

- The 1956 Reparations Agreement (UN Treaty Series volume 285, PDF page 32 onward) is an obligation of $550 million in goods and services. That Japan supplied all of it is Japan's own report of 1976, so that entry is attributed and has no label. No Philippine audit was found. The page makes no inference about individual claims. The BBC's figure of $800 million has no breakdown and is left out.
- Signing and entry into force are separate entries. The access agreement was signed on 8 July 2024 and has been in force since 11 September 2025. The supply agreement was signed on 15 January 2026 and has been in force since 22 August 2026, the thirtieth day after notes were exchanged on 23 July. A Japanese defence ministry statement of 28 October 2026 gives July instead, which does not fit Article 7.
- The access and supply agreements are not mutual defence treaties, so they do not appear under `alliance`.
- The ¥600 million coastal radar grant of 3 November 2023 and the handover of 11 February 2026 are separate entries. No source gives the exact delivery date or shows that all five systems are working. The air surveillance radar delivered in October 2023 is a different project, a company's sale.
- Loan sums are limits. The coast guard loan is given as ¥64.38 billion from the lender's notice, not as the dollar figure in news reports. Only the ¥30 billion disaster loan was reported as fully paid out. The ¥171.6 billion for March 2025 is our sum of five limits.
- The five Abukuma-class warships rest on the word of the Philippine defence secretary. No contract, price or handover was found.
- The UN committee's decision of 17 February 2023 on the Malaya Lolas is a finding against the Philippines, not Japan. It is Documented for the finding alone, and the page keeps the women's claim and the Philippine denial.
- The opening of Rodrigo Duterte's trial on 30 November 2026 is Documented. The charges of murder and attempted murder are Alleged. He pleaded not guilty and is presumed innocent. Later hearings were not reviewed.
- Some pages could not be opened from the terminal used for this research. The supervisor read these originals and confirmed what is cited: five Japanese foreign ministry notices (`press4e_003330`, `pressite_000001_01536`, `pressite_000001_01720`, `pressite_000001_02533` and `faq16`), Article 7 of the supply agreement, the International Criminal Court's notice that the trial had opened, and the embassy's page on the radar handover.
- Other Japanese foreign ministry texts are cited through The World and Japan Database of the University of Tokyo, which republishes them. Two are in Japanese only.
- Gaps: Philippine government and Senate pages, the 2020 air radar contract, sums drawn and repaid on most loans, the first subway loan of 2018, entry into force of the 1979 trade treaty and the 2026 tax convention, and security aid agreed in November 2026, which was seen only in headlines.
- Review first: the warship transfer, later security grants, the sea boundary talks, the Duterte trial, subway progress and GDP figures.

## Adding a researched country

1. Add its sources to a source file in `deep/` and its entries to a new file in `deep/`.
2. Register it in `deep/index.js`. A shared history is keyed by both slugs in alphabetical order.
3. Run `npm test`.
