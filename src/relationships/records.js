// Researched relationships between two countries. Sources were opened on the review date in ../countries/deep/sources.js.
// Evidence labels follow ../countries/evidence.js: a label covers only the point in `covers`.
// Cuba and Iran are not repeated here. Their dated entries come from ../countries/deep/cuba-iran.js.
import { S } from '../countries/deep/sources.js';

const s = (publisher, title, date, kind, url, note) => ({ publisher, title, date, kind, url, ...(note && { note }) });
const AVALON = 'https://avalon.law.yale.edu/20th_century';

const R = {
  usUkraine: s('US Office of the Historian', 'Relations with Ukraine since 1776', '', 'Official record', 'https://history.state.gov/countries/ukraine'),
  usChina: s('US Office of the Historian', 'Relations with China since 1776', '', 'Official record', 'https://history.state.gov/countries/china'),
  usRussia: s('US Office of the Historian', 'Relations with Russia since 1776', '', 'Official record', 'https://history.state.gov/countries/russia'),
  budapest: s('UN Treaty Collection', 'Memorandum on security assurances, registration 52241', '5 December 1994', 'Official record', 'https://treaties.un.org/Pages/showDetails.aspx?objid=0800000280401fbb'),
  bsa: s('White House (archived)', 'Bilateral Security Agreement between the United States and Ukraine', '13 June 2024', 'Official record', 'https://bidenwhitehouse.archives.gov/briefing-room/statements-releases/2024/06/13/bilateral-security-agreement-between-the-united-states-of-america-and-ukraine/'),
  crsAid: s('US Congressional Research Service', 'U.S. Security Assistance to Ukraine', '11 December 2026', 'Official record', 'https://www.everycrsreport.com/reports/IF12040.html'),
  crsWar: s('US Congressional Research Service', 'Russia’s War Against Ukraine: Diplomatic Talks and U.S. Policy', '22 May 2026', 'Official record', 'https://www.everycrsreport.com/files/2026-05-22_IN12534_76e09608bc7e32681ebf9aaf6ca067dacfc4cf7a.html'),
  crsIran: s('US Congressional Research Service', 'U.S. Conflict with Iran', '18 September 2026', 'Official record', 'https://www.everycrsreport.com/files/2026-09-18_R48887_bfd76010a42a6c04dd7691ebd96d44b2dcb54418.pdf'),
  fund: s('US International Development Finance Corporation', 'Treasury Announces Agreement to Establish United States-Ukraine Reconstruction Investment Fund', '30 April 2025', 'Official record', 'https://www.dfc.gov/media/press-releases/treasury-announces-agreement-establish-united-states-ukraine-reconstruction'),
  fundFirst: s('US International Development Finance Corporation', 'URIF Announces First Investment', '2026', 'Official record', 'https://www.dfc.gov/media/press-releases/urif-announces-first-investment-strengthening-ukraines-security-and-unlocking'),
  ukraineBreak: s('Government of Ukraine', 'Statement on the severance of diplomatic relations with the Russian Federation', '24 February 2022', 'Official record', 'https://www.kmu.gov.ua/en/news/zayava-mzs-ukrayini-shchodo-rozrivu-diplomatichnih-vidnosin-z-rosijskoyu-federaciyeyu'),
  unVote: s('UN News', 'General Assembly resolution demands end to Russian offensive in Ukraine', '2 March 2022', 'Official record', 'https://news.un.org/en/story/2022/03/1113152'),
  truce: s('AP and Reuters via Al Jazeera', 'Russia says ceasefire holding as both sides report thousands of violations', '25 December 2026', 'News report', 'https://www.aljazeera.com/news/2026/12/25/russia-says-ceasefire-holding-as-both-sides-report-thousands-of-violations'),
  icjFlight: s('International Court of Justice', 'Aerial Incident of 8 January 2020', '2023 onwards', 'Official record', 'https://www.icj-cij.org/case/190'),
  iranDowngrade: s('Al Jazeera', 'Iran responds to Ukraine diplomatic demotion over Russia drones', '24 September 2022', 'News report', 'https://www.aljazeera.com/news/2022/9/24/iran-to-respond-to-ukraine-diplomatic-demotion-over-russia-drones'),
  osw: s('Centre for Eastern Studies (OSW)', 'A new Russian-Iranian treaty', '20 January 2025', 'Research', 'https://www.osw.waw.pl/en/publikacje/analyses/2025-01-20/a-new-russian-iranian-treaty-closing-ranks-ahead-trumps-presidency', 'A research centre funded by the Polish state.'),
  cubaEmbassy: s('Kyiv Independent', 'Ukraine closes embassy in Cuba over Russian military recruitment', '29 October 2025', 'News report', 'https://kyivindependent.com/ukraine-closes-embassy-in-cuba-over-russian-military-recruitment'),
  chernobyl: s('International Atomic Energy Agency', 'Peer review of Cuban studies of children from areas affected by Chernobyl, TECDOC-958', '1997', 'Research', 'https://www-pub.iaea.org/MTCD/Publications/PDF/te_0958_scr.pdf'),
  cubaTies: s('Al Jazeera', 'What ties does Cuba have to Russia and China, and could they act?', '29 December 2026', 'News report', 'https://www.aljazeera.com/news/2026/12/29/what-ties-does-cuba-have-to-russia-and-china-and-could-they-act'),
  chinaCuba: s('Chinese Ministry of Foreign Affairs', 'Establishment of diplomatic relations between China and Cuba', '', 'Official record', 'https://www.fmprc.gov.cn/eng/zy/jj/zggcddwjw100ggs/jszgddzg/202406/t20240606_11377946.html'),
  wilson: s('Wilson Center', 'Venezuela and Cuba: the ties that bind', 'January 2020', 'Research', 'https://www.wilsoncenter.org/sites/default/files/media/uploads/documents/Venezuela-Cuba%20FINAL.pdf'),
  mexicoOil: s('AP via NPR', 'Mexico will pause oil shipments to Cuba', '28 January 2026', 'News report', 'https://www.npr.org/2026/01/28/nx-s1-5691086/mexico-oil-shipments-cuba'),
  iranChina: s('Al Jazeera', 'Iran and China sign 25-year cooperation agreement', '27 March 2021', 'News report', 'https://www.aljazeera.com/news/2021/3/27/iran-and-china-sign-25-year-cooperation-agreement-in-tehran'),
  saudiCut: s('Al Jazeera', 'Saudi Arabia cuts diplomatic ties with Iran', '4 January 2016', 'News report', 'https://www.aljazeera.com/news/2016/1/4/saudi-arabia-cuts-diplomatic-ties-with-iran'),
  saudiBack: s('Al Jazeera', 'Iran and Saudi Arabia agree to restore relations', '10 March 2023', 'News report', 'https://www.aljazeera.com/news/2023/3/10/iran-and-saudi-agree-to-restore-relations'),
  saudiExpel: s('Saudi Press Agency', 'Saudi Arabia declares Iranian military attaché and embassy staff personae non gratae', 'March 2026', 'Official record', 'https://spa.gov.sa/en/N2543729'),
  saudiNews: s('Al Jazeera', 'Saudi Arabia expels Iran military attache, four embassy staff', '21 March 2026', 'News report', 'https://www.aljazeera.com/news/2026/3/21/saudi-arabia-expels-iran-military-attache-and-four-team-members'),
  century: s('UK Government', 'One Hundred Year Partnership Agreement with Ukraine (treaty text)', '16 January 2025', 'Official record', 'https://assets.publishing.service.gov.uk/media/67b871514ad141d9083533c4/CS_Ukraine_1.2025_One_Hundred_Year_Partnership_Agreement.pdf'),
  poland: s('Polish Prime Minister’s Office', 'Polish-Ukrainian Security Agreement', '8 July 2024', 'Official record', 'https://www.gov.pl/web/primeminister/polish-ukrainian-security-agreement'),
  japan: s('Japanese Ministry of Foreign Affairs', 'Treaty of Mutual Cooperation and Security between Japan and the United States', '19 January 1960', 'Official record', 'https://www.mofa.go.jp/region/n-america/us/q&a/ref/1.html'),
  korea: s('Yale Avalon Project', 'Mutual Defense Treaty Between the United States and the Republic of Korea', '1 October 1953', 'Official record', `${AVALON}/kor001.asp`),
  philippines: s('Yale Avalon Project', 'Mutual Defense Treaty Between the United States and the Republic of the Philippines', '30 August 1951', 'Official record', `${AVALON}/phil001.asp`),
  anzus: s('Yale Avalon Project', 'Security Treaty Between the United States, Australia, and New Zealand', '1 September 1951', 'Official record', `${AVALON}/usmu002.asp`),
  canadaAid: s('Canadian Department of National Defence', 'Canadian military support to Ukraine', '', 'Official record', 'https://www.canada.ca/en/department-national-defence/campaigns/canadian-military-support-to-ukraine.html'),
  ukTanks: s('UK Ministry of Defence', 'Defence Secretary oral statement on war in Ukraine', '16 January 2023', 'Official record', 'https://www.gov.uk/government/speeches/defence-secretary-oral-statement-on-war-in-ukraine--2'),
  ukLoan: s('UK Government', 'First £752 million tranche of loan sent to Ukraine for military equipment', '7 March 2025', 'Official record', 'https://www.gov.uk/government/news/first-752-million-tranche-of-loan-sent-to-ukraine-for-military-equipment'),
  polandTanks: s('Polish Ministry of National Defence', 'Korean military equipment already in Poland', '6 December 2022', 'Official record', 'https://www.gov.pl/web/national-defence/korean-military-equipment-already-in-poland'),
  indiaRafale: s('Indian Ministry of Defence', 'Induction Ceremony of Rafale Aircraft into Indian Air Force', '9 September 2020', 'Official record', 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=1652563&lang=2&reg=48'),
  brazilGripen: s('Brazilian Ministry of Defence', 'FAB assina contrato para aquisição de 36 caças Gripen NG', '27 October 2014', 'Official record', 'https://www.gov.br/defesa/pt-br/centrais-de-conteudo/noticias/ultimas-noticias/brasil-assina-contrato-para-aquisicao-de-36-cacas-gripen-ng/', 'In Portuguese.'),
  japanGrants: s('Japanese Ministry of Foreign Affairs', 'Exchange of Notes in Fiscal Year 2024, Grant Aid', '', 'Official record', 'https://www.mofa.go.jp/mofaj/gaiko/oda/files/100651720.pdf#page=10'),
};

/**
 * `now` marks a record that describes how things stood on the review date, for the summary line.
 * `also` names a narrower type that finds the record too, and that it is shown as. `type` keeps finding it.
 * `transfer` says who gives what to whom, and how far the cited sources say it got. Its direction is always written out, because
 * `between` has none. Leave it out when goods went both ways, or when the giver was a state that no longer exists.
 */
export const records = [
  /* Cuba and the United States */
  {
    id: 'cuba-us-relations', between: ['cuba', 'united-states'], type: 'diplomatic', date: '1961 – December 2026', sort: 2026.99,
    now: 'Break announced by Cuba on 28 December 2026. Both embassies were still staffed a day later.',
    title: 'Relations cut, restored, and cut again', evidence: 'documented', covers: 'The break of 1961 and the reopening in 2015. The 2026 announcement is from news reports.',
    text: 'Washington cut relations in January 1961, and embassies reopened in 2015. Cuba announced a new break after the US strike of 28 December 2026. It had not yet given US diplomats a deadline to leave.',
    sources: [S.usCuba, S.pbsStrike, S.apStrike],
  },
  {
    id: 'cuba-us-strike', between: ['cuba', 'united-states'], type: 'conflict', date: '28 December 2026', sort: 2026.98,
    title: 'US aircraft strike a Havana shipyard', evidence: 'corroborated', covers: 'That the strike took place, not the reason given for it.', origins: [['The US government, which announced it', S.ajStrike], ['AP reporting from Havana', S.apStrike]],
    text: 'Washington said it hit a drone and missile programme that threatened the United States. It gave no public evidence of an imminent threat, and Cuba denies having such weapons.',
    sources: [S.ajStrike, S.apStrike, S.pbsStrike],
  },
  {
    id: 'cuba-us-oil-order', between: ['cuba', 'united-states'], type: 'sanctions', date: '29 January 2026', sort: 2026.08,
    title: 'US order targets oil supplies to Cuba', evidence: 'documented', covers: 'The order and its terms.',
    text: 'An executive order set up tariffs on goods from countries that sell or provide oil to Cuba.',
    sources: [S.oilOrder],
  },
  {
    id: 'cuba-us-embargo', between: ['cuba', 'united-states'], type: 'sanctions', date: '1996 – today', sort: 1996,
    now: 'US embargo in force.',
    title: 'The embargo is fixed in US law', evidence: 'documented', covers: 'The 1996 law and the 2024 UN vote.',
    text: 'The LIBERTAD Act of 1996 wrote the existing embargo into law, so a president cannot end it alone. The UN General Assembly has called for its end every year since 1992, by 187 votes to 2 in 2024.',
    sources: [S.libertad, S.embargoVote],
  },
  {
    id: 'cuba-us-missiles', between: ['cuba', 'united-states'], type: 'conflict', date: '1961–1962', sort: 1961,
    title: 'Bay of Pigs and the missile crisis', evidence: 'documented', covers: 'The CIA-planned invasion, the missiles and the settlement.',
    text: 'A CIA-planned invasion by Cuban exiles failed in April 1961. In October 1962 the US found Soviet nuclear missiles in Cuba and imposed a naval “quarantine”. Moscow withdrew them after a US pledge not to invade.',
    sources: [S.bayOfPigs, S.missiles],
  },
  {
    id: 'cuba-us-guantanamo', between: ['cuba', 'united-states'], type: 'security', date: '1901–1934 – today', sort: 1934,
    title: 'The US base at Guantánamo Bay', evidence: 'documented', covers: 'The origin of the lease.',
    text: 'The lease dates from the Platt Amendment era. The US kept it when the amendment was repealed in 1934. It is a base on Cuban soil, not defence cooperation.',
    sources: [S.platt, S.usCuba],
  },

  /* Iran and the United States */
  {
    id: 'iran-us-relations', between: ['iran', 'united-states'], type: 'diplomatic', date: 'April 1980 – today', sort: 1980,
    now: 'No diplomatic relations since April 1980.',
    title: 'No diplomatic relations', evidence: 'documented', covers: 'The break and its date.',
    text: 'Washington cut relations during the hostage crisis. The International Court of Justice ruled in May 1980 that Iran had broken its obligations to protect the embassy.',
    sources: [S.usIran, S.icjHostages],
  },
  {
    id: 'iran-us-war', between: ['iran', 'united-states'], type: 'conflict', date: '28 February 2026 – today', sort: 2026.16,
    now: 'US naval blockade in place, and no direct talks under way.',
    title: 'War, a failed ceasefire and a blockade', evidence: 'documented', covers: 'The start of the war, the April ceasefire and the June memorandum. The December position is from news reports.',
    text: 'The US and Israel began striking Iran on 28 February 2026. A ceasefire in April and a memorandum in June did not hold. In late December the US still blockaded Iranian ports, while President Trump said it was “not fighting now with Iran”.',
    sources: [R.crsIran, S.cnbc],
  },
  {
    id: 'iran-us-sanctions', between: ['iran', 'united-states'], type: 'sanctions', date: '2018 – today', sort: 2018,
    now: 'US sanctions in force.',
    title: 'US sanctions return', evidence: 'documented', covers: 'The US withdrawal and the return of UN sanctions.',
    text: 'The US left the nuclear deal in May 2018 and restored its sanctions. UN sanctions returned on 27 September 2025, after France, Germany and the UK triggered them.',
    sources: [S.crsSnapback, S.nuclearTimeline],
  },
  {
    id: 'iran-us-deal', between: ['iran', 'united-states'], type: 'cooperation', date: '2015–2018', sort: 2015,
    title: 'The nuclear deal', evidence: 'documented', covers: 'The agreement and its UN backing.',
    text: 'Iran accepted limits and inspections in return for sanctions relief. Six other powers and the EU took part, so it was never a deal between two countries alone.',
    sources: [S.un2231, S.nuclearTimeline],
  },
  {
    id: 'iran-us-coup', between: ['iran', 'united-states'], type: 'security', date: '19 August 1953', sort: 1953,
    title: 'A US-backed coup', evidence: 'documented', covers: 'The CIA’s role.',
    text: 'Prime Minister Mohammad Mosaddegh was overthrown in a covert operation. Declassified US files confirm the American role.',
    sources: [S.ciaCoup, S.frusIran],
  },

  /* Ukraine and the United States */
  {
    id: 'ukraine-us-relations', between: ['ukraine', 'united-states'], type: 'diplomatic', date: '25 December 1991', sort: 1991,
    now: 'Diplomatic relations since 25 December 1991.',
    title: 'Recognition and relations on the same day', evidence: 'documented', covers: 'The dates of recognition, relations and the embassy.',
    text: 'The US recognised Ukraine and set up relations on 25 December 1991. Its embassy in Kyiv opened on 23 January 1992.',
    sources: [R.usUkraine],
  },
  {
    id: 'ukraine-us-budapest', between: ['ukraine', 'united-states'], type: 'cooperation', date: '5 December 1994', sort: 1994,
    title: 'The Budapest Memorandum', evidence: 'documented', covers: 'The signing, the parties and the subject.',
    text: 'The US, the UK and Russia gave Ukraine security assurances when it joined the Nuclear Non-Proliferation Treaty. These were assurances, not a promise of military defence.',
    sources: [R.budapest],
  },
  {
    id: 'ukraine-us-aid', between: ['ukraine', 'united-states'], type: 'security', date: 'February 2022 – September 2026', sort: 2022,
    transfer: { from: 'united-states', to: 'ukraine', stage: 'Committed' },
    title: 'More than $65.6 billion in military aid committed', evidence: 'documented', covers: 'The amount reported as committed, not the amount delivered.',
    text: 'The US committed more than $65.6 billion in defence articles and services from February 2022 through September 2026, according to the inspector general quoted in the report. A commitment is not a delivery. The Pentagon has not published the total value of the weapons delivered from its own stocks.',
    sources: [R.crsAid],
  },
  {
    id: 'ukraine-us-security', between: ['ukraine', 'united-states'], type: 'security', date: '13 June 2024', sort: 2024.45,
    title: 'Ten-year security agreement', evidence: 'documented', covers: 'The text of the agreement, not whether later governments act on it.',
    text: 'The two sides agreed to meet within 24 hours, where possible, if Ukraine is attacked again. The text does not commit US forces to fight.',
    sources: [R.bsa],
  },
  {
    id: 'ukraine-us-fund', between: ['ukraine', 'united-states'], type: 'money', date: '30 April 2025', sort: 2025.33,
    title: 'A joint reconstruction investment fund', evidence: 'documented', covers: 'The signing and the first approved investment.',
    text: 'The two governments agreed to set up a shared investment fund. In 2026 its joint board approved a first investment, in a Ukrainian maker of drone communications.',
    sources: [R.fund, R.fundFirst],
  },

  /* Ukraine and Russia */
  {
    id: 'ukraine-russia-relations', between: ['russia', 'ukraine'], type: 'diplomatic', date: '24 February 2022', sort: 2022.15,
    now: 'No diplomatic relations since February 2022.',
    title: 'Ukraine breaks off relations', evidence: 'documented', covers: 'The decision and the reason Ukraine gave.',
    text: 'Ukraine cut diplomatic relations on the day of Russia’s full-scale invasion.',
    sources: [R.ukraineBreak],
  },
  {
    id: 'ukraine-russia-war', between: ['russia', 'ukraine'], type: 'conflict', date: 'February 2022 – today', sort: 2026.97,
    now: 'At war, with short holiday truces in late December 2026.',
    title: 'Russia’s full-scale invasion', evidence: 'documented', covers: 'The invasion, the UN vote and the area held in May 2026. The truce is from news reports.',
    text: 'The UN General Assembly demanded a Russian withdrawal in March 2022, by 141 votes to 5. Russia held about 20% of Ukraine in May 2026. Each side accused the other of breaking a Christmas truce in December 2026.',
    sources: [R.unVote, R.crsWar, R.truce],
  },

  /* Iran and Ukraine */
  {
    id: 'iran-ukraine-relations', between: ['iran', 'ukraine'], type: 'diplomatic', date: '23 September 2022', sort: 2022.72,
    now: 'Relations downgraded by Ukraine in September 2022. We did not find a later change.',
    title: 'Ukraine downgrades relations over drones', reportedBy: 'President Zelenskyy, who announced the step, and Iran’s foreign ministry, which called it regrettable',
    text: 'Ukraine withdrew the Iranian ambassador’s accreditation and cut the embassy’s staff. It said that Russia was using Iranian drones against it.',
    sources: [R.iranDowngrade],
  },
  {
    id: 'iran-ukraine-flight', between: ['iran', 'ukraine'], type: 'cooperation', date: '8 January 2020 – today', sort: 2020,
    title: 'Court case over Flight PS752', evidence: 'documented', covers: 'The case, its parties and Iran’s objection. The Court has not ruled.',
    text: 'Canada, Sweden, Ukraine and the UK brought a joint case in July 2023 over the airliner shot down near Tehran. Iran has objected to the Court’s jurisdiction.',
    sources: [R.icjFlight],
  },

  /* Iran and Russia */
  {
    id: 'iran-russia-treaty', between: ['iran', 'russia'], type: 'cooperation', date: '17 January 2025', sort: 2025.05,
    title: 'Strategic partnership treaty', evidence: 'documented', covers: 'The signing and the lack of a mutual defence clause.',
    text: 'The treaty covers defence, energy and trade. Unlike Russia’s 2024 treaty with North Korea, it does not promise help if one side is attacked. Each agrees not to aid an aggressor.',
    sources: [R.osw],
  },
  {
    id: 'iran-russia-drones', between: ['iran', 'russia'], type: 'security', also: 'arms', date: '2022 – today', sort: 2022.7,
    transfer: { from: 'iran', to: 'russia', stage: 'Disputed' },
    title: 'Iranian drones for Russia’s war', evidence: 'disputed', covers: 'Whether Iran supplied drones for use in Ukraine.',
    claimant: 'Ukraine and the United States say Iran supplied attack drones. The research centre OSW reports the same, and says some production moved to Russia in 2023.',
    response: 'Iran has denied supplying drones for the war and says it is neutral.',
    text: 'Independent researchers support the claim, but Iran’s government rejects it.',
    sources: [R.osw, R.iranDowngrade],
  },

  /* Cuba and Ukraine */
  {
    id: 'cuba-ukraine-relations', between: ['cuba', 'ukraine'], type: 'diplomatic', date: '29 October 2025', sort: 2025.83,
    now: 'Relations downgraded and Ukraine’s Havana embassy closed since October 2025.',
    title: 'Ukraine closes its embassy in Havana', reportedBy: 'Ukraine’s foreign minister, Andrii Sybiha, who announced it',
    text: 'Ukraine downgraded relations over Cubans fighting for Russia. On the same day it voted against the UN resolution that calls for an end to the US embargo on Cuba.',
    sources: [R.cubaEmbassy],
  },
  {
    id: 'cuba-ukraine-recruits', between: ['cuba', 'ukraine'], type: 'conflict', date: '2022–2025', sort: 2025.8,
    title: 'Cubans fighting for Russia', evidence: 'disputed', covers: 'How many Cubans fought, and whether their government allowed it.',
    claimant: 'Ukraine’s military intelligence counted at least 1,076 Cuban nationals. A US cable estimated 1,000 to 5,000. Ukraine accuses Havana of complicity.',
    response: 'Cuba’s foreign ministry denied the reports and called the US accusations false.',
    text: 'This concerns individuals who signed Russian contracts. We found no evidence that Cuba sent its own forces.',
    sources: [R.cubaEmbassy],
  },
  {
    id: 'cuba-ukraine-chernobyl', between: ['cuba', 'ukraine'], type: 'cooperation', date: 'From March 1990', sort: 1990,
    title: 'Medical care for children from Chernobyl', evidence: 'documented', covers: 'The programme and its start date.',
    text: 'Cuba began a medical programme in March 1990 for children from affected areas of Ukraine, Belarus and Russia. An international panel later reviewed the Cuban studies for the UN nuclear agency.',
    sources: [R.chernobyl],
  },

  /* Cuba and others */
  {
    id: 'cuba-russia-military', between: ['cuba', 'russia'], type: 'security', date: '2025', sort: 2025.8,
    title: 'Military cooperation agreement', reportedBy: 'Al Jazeera, which says Moscow ratified the agreement in 2025',
    text: 'The agreement covers military cooperation. An analyst quoted in the report says it carries no automatic duty to defend Cuba.',
    sources: [R.cubaTies],
  },
  {
    id: 'cuba-russia-oil', between: ['cuba', 'russia'], type: 'money', date: 'March 2026', sort: 2026.2,
    transfer: { from: 'russia', to: 'cuba', stage: 'Delivered' },
    title: 'A Russian oil cargo reaches Cuba', reportedBy: 'Al Jazeera',
    text: 'A Russian-flagged tanker delivered 730,000 barrels after three months of a US fuel blockade.',
    sources: [R.cubaTies],
  },
  {
    id: 'cuba-russia-soviet', between: ['cuba', 'russia'], type: 'money', date: '1960s – 1991', sort: 1980,
    title: 'Soviet support', reportedBy: 'A declassified 1986 CIA assessment, quoted by Al Jazeera',
    text: 'The Soviet Union was Cuba’s main backer. The CIA put its economic aid at about $4.5 billion a year in the early 1980s. The support ended with the Soviet collapse in 1991.',
    sources: [R.cubaTies, S.bbcCuba],
  },
  {
    id: 'china-cuba-relations', between: ['china', 'cuba'], type: 'diplomatic', date: '28 September 1960', sort: 1960,
    now: 'Diplomatic relations since 28 September 1960.',
    title: 'First in Latin America to recognise Beijing', evidence: 'documented', covers: 'The opening of relations.',
    text: 'Cuba was the first Latin American country to open relations with the People’s Republic of China.',
    sources: [R.chinaCuba, R.cubaTies],
  },
  {
    id: 'china-cuba-aid', between: ['china', 'cuba'], type: 'money', date: 'January 2026', sort: 2026.05,
    transfer: { from: 'china', to: 'cuba', stage: 'Approved' },
    title: 'Aid during the fuel crisis', reportedBy: 'Al Jazeera. We found no record of how much has been delivered',
    text: 'China approved $80 million in aid and 60,000 tonnes of rice. Cuba has been part of the Belt and Road Initiative since 2018.',
    sources: [R.cubaTies],
  },
  {
    id: 'cuba-venezuela-oil', between: ['cuba', 'venezuela'], type: 'money', date: 'October 2000 – January 2026', sort: 2026.01,
    title: 'Oil for doctors, until 2026', evidence: 'documented', covers: 'The 2000 agreement and its terms. The end of shipments is from news reports.',
    text: 'Venezuela agreed to sell Cuba up to 53,000 barrels of oil a day at a reduced price, while Cuba sent medical staff. Shipments stopped after US forces captured Nicolás Maduro in January 2026.',
    sources: [R.wilson, R.cubaTies, R.mexicoOil],
  },
  {
    id: 'cuba-mexico-oil', between: ['cuba', 'mexico'], type: 'money', date: '27 January 2026', sort: 2026.07,
    transfer: { from: 'mexico', to: 'cuba', stage: 'Paused' },
    title: 'Mexico pauses oil shipments', reportedBy: 'President Claudia Sheinbaum, at a news briefing',
    text: 'Mexico stopped oil deliveries at least temporarily. Sheinbaum called it a “sovereign decision” and said that it was not made under US pressure.',
    sources: [R.mexicoOil],
  },

  /* Iran and others */
  {
    id: 'china-iran-plan', between: ['china', 'iran'], type: 'cooperation', date: '27 March 2021', sort: 2021.24,
    title: '25-year cooperation agreement', reportedBy: 'Al Jazeera, from the public signing in Tehran',
    text: 'The foreign ministers signed a long-term plan for trade and other cooperation. It is an outline for future deals, not a payment.',
    sources: [R.iranChina],
  },
  {
    id: 'iran-israel-war', between: ['iran', 'israel'], type: 'conflict', date: 'June 2025 and from February 2026', sort: 2026.16,
    title: 'Two wars in nine months', evidence: 'documented', covers: 'The start of each war.',
    text: 'Israel attacked Iran on 13 June 2025, which began twelve days of fighting. Israel and the US struck again on 28 February 2026, and Iran answered with attacks across the region.',
    sources: [S.crsSnapback, S.hrwIran26, R.crsIran],
  },
  {
    id: 'iran-iraq-war', between: ['iran', 'iraq'], type: 'conflict', date: '1980–1988', sort: 1980.7,
    title: 'The Iran–Iraq war', reportedBy: 'Encyclopaedia Britannica and the BBC',
    text: 'Iraq invaded in September 1980. The war lasted eight years and ended without a clear winner.',
    sources: [S.britannicaWar, S.bbcIran],
  },
  {
    id: 'iran-saudi-relations', between: ['iran', 'saudi-arabia'], type: 'diplomatic', date: '2016 – March 2026', sort: 2026.22,
    now: 'Relations restored in 2023, then strained by the 2026 war. We found no confirmed status for December 2026.',
    title: 'Cut, restored, then strained by war', evidence: 'documented', covers: 'The expulsions of March 2026. The earlier dates are from news reports.',
    text: 'Saudi Arabia cut ties in January 2016 after its embassy in Tehran was attacked. The two agreed in Beijing in March 2023 to restore them. In March 2026 Riyadh expelled Iran’s military attaché and four others over Iranian attacks.',
    sources: [R.saudiExpel, R.saudiNews, R.saudiBack, R.saudiCut],
  },

  /* Ukraine and others */
  {
    id: 'ukraine-uk-century', between: ['ukraine', 'united-kingdom'], type: 'security', date: '16 January 2025', sort: 2025.04,
    title: 'One Hundred Year Partnership', evidence: 'documented', covers: 'The treaty text.',
    text: 'The treaty deepens defence, industrial and technology cooperation. It is meant to last 100 years, but either side can end it with six months’ notice.',
    sources: [R.century],
  },
  {
    id: 'poland-ukraine-security', between: ['poland', 'ukraine'], type: 'security', date: '8 July 2024', sort: 2024.52,
    title: 'Security cooperation agreement', evidence: 'documented', covers: 'That the agreement was signed.',
    text: 'Prime Minister Donald Tusk and President Volodymyr Zelenskyy signed an agreement to strengthen security cooperation.',
    sources: [R.poland],
  },

  {
    id: 'canada-ukraine-leopards', between: ['canada', 'ukraine'], type: 'security', also: 'arms', date: '26 January and 24 February 2023', sort: 2023.15,
    transfer: { from: 'canada', to: 'ukraine', stage: 'Delivered' },
    title: 'Eight Leopard 2A4 tanks from Canada', evidence: 'documented', covers: 'The two announcement dates, and that Canada lists the tanks as delivered.',
    text: 'Canada announced the eight tanks on these two dates. Its list of military support shows them as delivered but gives no delivery date.',
    sources: [R.canadaAid],
  },
  {
    id: 'uk-ukraine-challengers', between: ['ukraine', 'united-kingdom'], type: 'security', also: 'arms', date: '16 January 2023', sort: 2023.04,
    transfer: { from: 'united-kingdom', to: 'ukraine', stage: 'Pledged' },
    title: 'UK pledges a squadron of Challenger 2 tanks', evidence: 'documented', covers: 'The pledge, not a delivery.',
    text: 'The defence secretary announced the tanks in Parliament. The cited statement is a promise and does not show that they were delivered.',
    sources: [R.ukTanks],
  },
  {
    id: 'uk-ukraine-loan', between: ['ukraine', 'united-kingdom'], type: 'money', date: '7 March 2025', sort: 2025.18,
    transfer: { from: 'united-kingdom', to: 'ukraine', stage: 'Disbursed' },
    title: 'First £752 million of a UK loan for military equipment', evidence: 'documented', covers: 'That the UK government reported sending this instalment, not what was bought with it.',
    text: 'The UK government said that it had sent the first instalment. It is a loan, not a grant.',
    sources: [R.ukLoan],
  },

  /* Other arms transfers */
  {
    id: 'korea-poland-tanks', between: ['poland', 'south-korea'], type: 'security', also: 'arms', date: '6 December 2022', sort: 2022.93,
    transfer: { from: 'south-korea', to: 'poland', stage: 'Delivered' },
    title: 'First Korean tanks and howitzers reach Poland', evidence: 'documented', covers: 'The arrival of the first batch only.',
    text: 'Poland’s defence ministry reported that a first batch of 10 K2 tanks and 24 K9 howitzers was unloaded in Poland.',
    sources: [R.polandTanks],
  },
  {
    id: 'france-india-rafales', between: ['france', 'india'], type: 'security', also: 'arms', date: 'Statement of 9 September 2020', sort: 2020.69,
    transfer: { from: 'france', to: 'india', stage: 'Delivered' },
    title: 'First five Rafale aircraft in India', evidence: 'documented', covers: 'That the first five had arrived by the date of the statement.',
    text: 'India’s defence ministry said that the first five Rafales had arrived. The date given here is that of its statement, not the day they arrived.',
    sources: [R.indiaRafale],
  },
  {
    id: 'brazil-sweden-gripen', between: ['brazil', 'sweden'], type: 'security', also: 'arms', date: '24 October 2014', sort: 2014.81,
    transfer: { from: 'sweden', to: 'brazil', stage: 'Contract signed' },
    title: 'Brazil orders 36 Gripen fighters from Saab', evidence: 'documented', covers: 'The signing of the contract, not a delivery.',
    text: 'The Brazilian Air Force signed a contract to buy 36 Gripen NG fighters from the Swedish company Saab, according to Brazil’s defence ministry. This is a company’s sale, not government aid. The cited statement does not show that any aircraft were delivered.',
    sources: [R.brazilGripen],
  },

  /* Other aid */
  {
    id: 'japan-tanzania-grant', between: ['japan', 'tanzania'], type: 'money', date: '14 March 2025', sort: 2025.2,
    transfer: { from: 'japan', to: 'tanzania', stage: 'Grant agreed' },
    title: 'Japanese grant for maternal and child health', evidence: 'documented', covers: 'The exchange of notes and the amount listed, not a payment.',
    text: 'The two governments exchanged notes on medical equipment for maternal and child health services. Japan lists the grant at ¥1.527 billion. The list does not show how much has been paid.',
    sources: [R.japanGrants],
  },

  /* The United States and others */
  {
    id: 'japan-us-treaty', between: ['japan', 'united-states'], type: 'security', also: 'alliance', date: '19 January 1960', sort: 1960,
    title: 'Mutual security treaty', evidence: 'documented', covers: 'The treaty text.',
    text: 'Each side treats an armed attack on territory under Japan’s administration as a danger to itself.',
    sources: [R.japan],
  },
  {
    id: 'korea-us-treaty', between: ['south-korea', 'united-states'], type: 'security', also: 'alliance', date: '1 October 1953', sort: 1953.7,
    title: 'Mutual defence treaty', evidence: 'documented', covers: 'The treaty text.',
    text: 'Each side agrees to act against an armed attack on the other in the Pacific area, following its own constitutional processes.',
    sources: [R.korea],
  },
  {
    id: 'philippines-us-treaty', between: ['philippines', 'united-states'], type: 'security', also: 'alliance', date: '30 August 1951', sort: 1951.6,
    title: 'Mutual defence treaty', evidence: 'documented', covers: 'The treaty text.',
    text: 'Each side agrees to act against an armed attack on the other in the Pacific area, following its own constitutional processes.',
    sources: [R.philippines],
  },
  {
    id: 'australia-us-anzus', between: ['australia', 'united-states'], type: 'security', also: 'alliance', date: '1 September 1951', sort: 1951.7,
    title: 'The ANZUS treaty', evidence: 'documented', covers: 'The treaty text.',
    text: 'Australia, New Zealand and the US each agreed to act against an armed attack on another in the Pacific area.',
    sources: [R.anzus],
  },
  {
    id: 'china-us-relations', between: ['china', 'united-states'], type: 'diplomatic', date: '1 January 1979', sort: 1979,
    now: 'Diplomatic relations since 1 January 1979.',
    title: 'Washington recognises Beijing', evidence: 'documented', covers: 'The date of recognition and relations.',
    text: 'The US recognised the People’s Republic of China and set up relations with it. The US embassy in Taipei closed that year.',
    sources: [R.usChina],
  },
  {
    id: 'russia-us-relations', between: ['russia', 'united-states'], type: 'diplomatic', date: 'December 1991', sort: 1991.9,
    title: 'Relations with the new Russian Federation', evidence: 'documented', covers: 'The dates of recognition and relations.',
    text: 'The US recognised Russia as the successor to the Soviet Union on 25 December 1991 and set up relations on 31 December.',
    sources: [R.usRussia],
  },
];
