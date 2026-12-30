// Sources used in the Japan, Philippines and Japan-Philippines material, checked on the date in REVIEWED_JP_PH.
// Several Japanese foreign ministry texts are cited through the University of Tokyo database that republishes them.
const FACTBOOK = 'https://github.com/factbook/factbook.json/blob/144d6977b2b01ac1cbd220de754c0a005616760b';
const TEXTS = 'https://worldjpn.net/documents/texts';
const JICA = 'https://www.jica.go.jp/english';
const s = (publisher, title, date, kind, url, note) => ({ publisher, title, date, kind, url, ...(note && { note }) });
const text = (title, date, path, note) => s('Japanese Ministry of Foreign Affairs via The World and Japan Database', title, date, 'Official record', `${TEXTS}/${path}`, note);
const jica = (title, date, path) => s('Japan International Cooperation Agency', title, date, 'Official record', `${JICA}/${path}`);
const bank = (title, url) => s('World Bank', title, '2026', 'Official record', url, 'Opens as raw data.');

export const REVIEWED_JP_PH = '2026-12-30';

export const J = {
  // War, peace and reparations
  attack1941: s('US National Archives', 'Joint Address to Congress Leading to a Declaration of War Against Japan', '8 December 1941', 'Official record', 'https://www.archives.gov/milestone-documents/joint-address-to-congress-declaration-of-war-against-japan'),
  manila1945: s('US Army Center of Military History via HyperWar', 'Triumph in the Philippines, chapter 16', '1963', 'Official record', 'https://www.ibiblio.org/hyperwar/USA/USA-P-Triumph/USA-P-Triumph-16.html'),
  peace1951: text('Treaty of Peace with Japan', '8 September 1951', 'docs/19510908.T1E.html'),
  reparations: s('UN Treaty Series', 'Reparations Agreement between the Republic of the Philippines and Japan, volume 285, No. 4148', '9 May 1956', 'Official record', 'https://treaties.un.org/doc/Publication/UNTS/Volume%20285/v285.pdf#page=32'),
  reparationsDone: text('Completion of reparations to the Philippines', '22 July 1976', 'JPSEA/19760722.O1J.html', 'In Japanese.'),
  reparationsFaq: s('Japanese Ministry of Foreign Affairs', 'Questions and answers on postwar settlement', '', 'Official record', 'https://www.mofa.go.jp/policy/q_a/faq16.html'),
  awf: s('Asian Women’s Fund', 'Projects in the Philippines, background', '', 'Reference', 'https://www.awf.or.jp/e3/philippine-00.html', 'The fund’s own account.'),
  awfProjects: s('Asian Women’s Fund', 'Projects in the Philippines, delivery of the letter and payments', '', 'Reference', 'https://www.awf.or.jp/e3/philippine-01.html', 'The fund’s own account.'),
  awfEnd: s('Asian Women’s Fund', 'Closing of the Asian Women’s Fund', '2007', 'Reference', 'https://www.awf.or.jp/e3/dissolution.html', 'The fund’s own account.'),
  vinuya: s('Supreme Court of the Philippines via The Lawphil Project', 'Vinuya v. Executive Secretary, G.R. No. 162230', '28 April 2010', 'Official record', 'https://lawphil.net/judjuris/juri2010/apr2010/gr_162230_2010.html'),
  cedaw: s('UN Committee on the Elimination of Discrimination against Women', 'Views on communication No. 155/2020', '17 February 2023', 'Official record', 'https://digitallibrary.un.org/record/4010181/files/CEDAW_C_84_D_155_2020-EN.pdf'),

  // Relations and trade
  fukuda: text('Speech by Prime Minister Takeo Fukuda in Manila', '18 August 1977', 'docs/19770818.S1E.html'),
  amity1979: text('Treaty of Amity, Commerce and Navigation between Japan and the Philippines', '10 May 1979', 'JPSEA/19790510.T1J.html', 'In Japanese.'),
  jpepa: s('Asian Development Bank', 'Japan–Philippines Economic Partnership Agreement, key dates', '', 'Research', 'https://aric.adb.org/fta/japan-philippines-economic-partnership-agreement'),
  jpepaCourt: s('The Philippine Star', 'SC upholds Philippines-Japan economic pact', '26 January 2024', 'News report', 'https://www.philstar.com/headlines/2024/01/26/2328581/sc-upholds-philippines-japan-economic-pact'),
  partnership2011: text('Joint Statement on the Strategic Partnership', '27 September 2011', 'JPSEA/20110927.D1E.html'),
  kishida2023: text('Policy speech by Prime Minister Fumio Kishida to the Philippine Congress', '4 November 2023', 'exdpm/20231104.S1E.html'),
  trilateral2024: text('Joint Vision Statement from the Leaders of Japan, the Philippines and the United States', '11 April 2024', 'JPUS/20240411.D1E.html'),
  ishiba2025: text('Article by Prime Minister Shigeru Ishiba for Philippine readers', '29 April 2025', 'exdpm/20250429.O2E.html'),
  statement2026: text('Japan–Philippines Joint Statement', '28 May 2026', 'JPSEA/20260528.D1E.html'),
  tax2026: text('Convention for the Elimination of Double Taxation', '28 May 2026', 'JPSEA/20260528.T1E.html'),
  award2026: text('Joint Statement on the Tenth Anniversary of the South China Sea Award', '12 July 2026', 'FOIP/20260712.D1E.html'),
  boundaryChina: s('PhilNews', 'China reacts strongly as Japan, Philippines move ahead with sea border talks', '30 May 2026', 'News report', 'https://philnews.ph/2026/05/30/china-reacts-strongly-as-japan-philippines-move-ahead-w-sea-border-talks/'),

  // Security
  tc90: s('Naval News', 'Japan in talks to transfer warships, surveillance aircraft to the Philippines', 'July 2025', 'News report', 'https://www.navalnews.com/naval-news/2025/07/japan-in-talks-to-transfer-warships-surveillance-aircraft-to-the-philippines/'),
  patrolShips: s('Naval News', 'Philippines and Japan finalize largest coast guard project to date', 'May 2024', 'News report', 'https://www.navalnews.com/naval-news/2024/05/philippines-and-japan-finalize-largest-coast-guard-project-to-date/'),
  osaGrant: s('Japanese Ministry of Foreign Affairs', 'Signing and exchange of notes for Official Security Assistance to the Philippines', '3 November 2023', 'Official record', 'https://www.mofa.go.jp/press/release/press4e_003330.html'),
  osaHandover: s('Embassy of Japan in the Philippines', 'Handover ceremony for coastal radar systems', '11 February 2026', 'Official record', 'https://www.ph.emb-japan.go.jp/itpr_en/11_000001_021621.html'),
  osaNaval: s('Naval News', 'Japan hands over 5 coastal radar systems to Philippines', '13 February 2026', 'News report', 'https://www.navalnews.com/naval-news/2026/02/japan-hands-over-5-coastal-radar-systems-to-philippines/'),
  raaNotes: s('Japanese Ministry of Foreign Affairs', 'Exchange of notes for the entry into force of the Japan–Philippines Reciprocal Access Agreement', '12 August 2025', 'Official record', 'https://www.mofa.go.jp/press/release/pressite_000001_01536.html'),
  raaForce: s('Japanese Ministry of Foreign Affairs', 'Press release confirming that the Reciprocal Access Agreement is in force', '7 October 2025', 'Official record', 'https://www.mofa.go.jp/press/release/pressite_000001_01720.html'),
  raaStar: s('The Philippine Star', 'Philippines-Japan military pact takes effect Sept. 11', '12 August 2025', 'News report', 'https://www.philstar.com/headlines/2025/08/12/2465018/philippines-japan-military-pact-takes-effect-sept-11'),
  acsaCnn: s('CNN', 'Japan and the Philippines sign a new defense pact', '15 January 2026', 'News report', 'https://www.cnn.com/2026/01/15/asia/japan-philippines-pact-intl-hnk'),
  acsaForce: s('Philippine Daily Inquirer via The Star', 'Philippines-Japan defence logistics pact enters into force', '22 August 2026', 'News report', 'https://www.thestar.com.my/aseanplus/aseanplus-news/2026/08/22/philippines-japan-defence-logistics-pact-enters-into-force'),
  acsaText: s('Japanese Ministry of Foreign Affairs', 'Japan–Philippines Acquisition and Cross-Servicing Agreement, Article 7', '15 January 2026', 'Official record', 'https://www.mofa.go.jp/mofaj/files/100962093.pdf#page=5'),
  acsaNotes: s('Japanese Ministry of Foreign Affairs', 'Exchange of notes for the entry into force of the Acquisition and Cross-Servicing Agreement', '23 July 2026', 'Official record', 'https://www.mofa.go.jp/press/release/pressite_000001_02533.html'),
  shipsGroup: s('Naval News', 'Japan, Philippines launch working group on transfer of Abukuma-class destroyer escorts', 'May 2026', 'News report', 'https://www.navalnews.com/naval-news/2026/05/japan-philippines-launch-working-group-on-transfer-of-abukuma-class-destroyer-escorts/'),
  shipsDeal: s('Naval News', 'Philippines confirms deal to acquire five Japanese Abukuma-class destroyer escorts', 'July 2026', 'News report', 'https://www.navalnews.com/naval-news/2026/07/philippines-confirms-deal-to-acquire-five-japanese-abukuma-class-destroyer-escorts/'),
  balikatan: s('Naval News', 'Japan to deploy troops for biggest Balikatan drills to date', 'March 2026', 'News report', 'https://www.navalnews.com/naval-news/2026/03/japan-to-deploy-troops-for-biggest-balikatan-drills-to-date/'),

  // Development finance
  jicaCountry: jica('Data on cooperation with the Philippines', 'fiscal year 2023 figures', 'overseas/n_files/philippine.pdf'),
  jicaMar24: jica('Signing of loan agreements for the Dalton Pass road and Metro Manila Subway', '26 March 2024', 'information/press/2023/20240327_10.html'),
  jicaShips: jica('Signing of a loan agreement for the Philippine Coast Guard', '10 June 2024', 'information/press/2024/20240611_10.html'),
  jicaMar25: jica('Signing of five loan agreements with the Philippines', '24 March 2025', 'information/press/2024/1565573_52276.html'),
  jicaMar26: jica('Signing of loan agreements for the Metro Manila Subway and Central Mindanao highway', '27 March 2026', 'information/press/2025/20260326_11.html'),
  jicaDec26: jica('Signing of budget support and health loan agreements', '9 December 2026', 'information/press/2026/20261209_11.html'),
  jicaDisaster: jica('Final tranche of post-disaster financing for the Philippines', '13 November 2026', 'overseas/philippine/information/press/2026/PDSL3Final_11132026.html'),
  jicaTunnel: jica('Metro Manila Subway tunnel breakthrough', '23 September 2026', 'overseas/philippine/information/press/2026/JICA_MMSP_TunnelBreakthroughCP102.html'),
  jicaTrains: jica('More trainsets for the North-South Commuter Railway', 'September 2026', 'overseas/philippine/information/press/2026/JICA_NSCR_ThirdTrainsetTurnover.html'),

  // Japan
  factbookJp: s('CIA World Factbook (archived)', 'Japan', 'last updated by February 2026', 'Reference', `${FACTBOOK}/east-n-southeast-asia/ja.json`),
  bbcJp: s('BBC News', 'Japan profile timeline', '26 April 2019, with later additions', 'Reference', 'https://www.bbc.com/news/world-asia-pacific-15219730'),
  usJapan: s('US Office of the Historian', 'Relations with Japan', '', 'Official record', 'https://history.state.gov/countries/japan'),
  perry: s('US Office of the Historian', 'The United States and the Opening to Japan, 1853', '', 'Official record', 'https://history.state.gov/milestones/1830-1860/opening-to-japan'),
  mukden: s('US Office of the Historian', 'The Mukden Incident of 1931 and the Stimson Doctrine', '', 'Official record', 'https://history.state.gov/milestones/1921-1936/mukden-incident'),
  pearlHarbor: s('US Office of the Historian', 'Japan, China, the United States and the Road to Pearl Harbor, 1937–41', '', 'Official record', 'https://history.state.gov/milestones/1937-1945/pearl-harbor'),
  constitution: s('National Diet Library of Japan', 'The Constitution of Japan', '1947', 'Official record', 'https://www.ndl.go.jp/constitution/e/etc/c01.html'),
  usTreaty: s('Japanese Ministry of Foreign Affairs', 'Treaty of Mutual Cooperation and Security between Japan and the United States', '19 January 1960', 'Official record', 'https://www.mofa.go.jp/region/n-america/us/q&a/ref/1.html'),
  whaling: s('International Court of Justice', 'Whaling in the Antarctic (Australia v. Japan)', '31 March 2014', 'Official record', 'https://www.icj-cij.org/case/148'),
  fukushima: s('International Atomic Energy Agency', 'The Fukushima Daiichi Accident, report by the Director General', '2015', 'Official record', 'https://www-pub.iaea.org/MTCD/Publications/PDF/Pub1710-ReportByTheDG-Web.pdf'),
  wtoJp: s('World Trade Organization', 'Japan and the WTO', '', 'Official record', 'https://www.wto.org/english/thewto_e/countries_e/japan_e.htm'),
  iaeaJp: s('International Atomic Energy Agency', 'Country fact sheet for Japan', '', 'Official record', 'https://ola.iaea.org/Applications/FactSheets/Country/Detail?code=JP'),
  hrwJp: s('Human Rights Watch', 'World Report 2026 on Japan', '2026', 'Rights group', 'https://www.hrw.org/world-report/2026/country-chapters/japan'),
  gdpJp: bank('GDP in current US dollars for Japan, 2023–2025', 'https://api.worldbank.org/v2/country/JPN/indicator/NY.GDP.MKTP.CD?format=json&date=2023:2025'),

  // Philippines
  factbookPh: s('CIA World Factbook (archived)', 'Philippines', 'last updated by February 2026', 'Reference', `${FACTBOOK}/east-n-southeast-asia/rp.json`),
  bbcPh: s('BBC News', 'Philippines profile timeline', '9 January 2018', 'Reference', 'https://www.bbc.com/news/world-asia-15581450'),
  usPhilippines: s('US Office of the Historian', 'Relations with the Philippines', '', 'Official record', 'https://history.state.gov/countries/philippines'),
  paris1898: s('Yale Avalon Project', 'Treaty of Peace Between the United States and Spain, Article III', '10 December 1898', 'Official record', 'https://avalon.law.yale.edu/19th_century/sp1898.asp'),
  usDefence: s('Yale Avalon Project', 'Mutual Defense Treaty Between the United States and the Republic of the Philippines', '30 August 1951', 'Official record', 'https://avalon.law.yale.edu/20th_century/phil001.asp'),
  scsAward: s('Permanent Court of Arbitration', 'Press release No. 11 on the South China Sea Arbitration', '12 July 2016', 'Official record', 'https://docs.pca-cpa.org/2016/07/PH-CN-20160712-Press-Release-No-11-English.pdf'),
  scsChina: s('Chinese Ministry of Foreign Affairs', 'Statement on the Award of 12 July 2016 of the Arbitral Tribunal', '12 July 2016', 'Official record', 'https://www.fmprc.gov.cn/nanhai/eng/snhwtlcwj_1/201607/t20160712_8527294.htm'),
  iccSituation: s('International Criminal Court', 'Situation in the Republic of the Philippines', '', 'Official record', 'https://www.icc-cpi.int/philippines'),
  iccDuterte: s('International Criminal Court', 'The Prosecutor v. Rodrigo Roa Duterte', '', 'Official record', 'https://www.icc-cpi.int/philippines/duterte'),
  iccOpening: s('International Criminal Court', 'Duterte trial opens at International Criminal Court', '30 November 2026', 'Official record', 'https://www.icc-cpi.int/news/duterte-trial-opens-international-criminal-court'),
  dutertePlea: s('Al Jazeera', 'Ex-Philippine leader Duterte pleads not guilty at ICC trial', '30 November 2026', 'News report', 'https://www.aljazeera.com/news/2026/11/30/ex-philippine-leader-duterte-pleads-not-guilty-at-icc-trial'),
  wtoPh: s('World Trade Organization', 'Philippines and the WTO', '', 'Official record', 'https://www.wto.org/english/thewto_e/countries_e/philippines_e.htm'),
  iaeaPh: s('International Atomic Energy Agency', 'Country fact sheet for the Philippines', '', 'Official record', 'https://ola.iaea.org/Applications/FactSheets/Country/Detail?code=PH'),
  hrwPh: s('Human Rights Watch', 'World Report 2026 on the Philippines', '2026', 'Rights group', 'https://www.hrw.org/world-report/2026/country-chapters/philippines'),
  gdpPh: bank('GDP in current US dollars for the Philippines, 2023–2025', 'https://api.worldbank.org/v2/country/PHL/indicator/NY.GDP.MKTP.CD?format=json&date=2023:2025'),
  remittances: bank('Personal remittances received by Japan and the Philippines, 2023–2025', 'https://api.worldbank.org/v2/country/JPN;PHL/indicator/BX.TRF.PWKR.CD.DT?format=json&date=2023:2025'),
  spending: bank('Military spending of Japan and the Philippines, 2022–2025', 'https://api.worldbank.org/v2/country/JPN;PHL/indicator/MS.MIL.XPND.CD?format=json&date=2022:2025'),
  bankPh: s('World Bank', 'Philippines overview', '2026', 'Official record', 'https://www.worldbank.org/en/country/philippines/overview'),
};
