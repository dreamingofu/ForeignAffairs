// Sources used in the India, Pakistan and India-Pakistan material. Pages were checked for the review dated in sources.js.
const FACTBOOK = 'https://github.com/factbook/factbook.json/blob/144d6977b2b01ac1cbd220de754c0a005616760b';
const s = (publisher, title, date, kind, url, note) => ({ publisher, title, date, kind, url, ...(note && { note }) });

export const I = {
  // Reference and archived Factbook records
  factbookIn: s('CIA World Factbook (archived)', 'India', 'last updated by February 2026', 'Reference', `${FACTBOOK}/south-asia/in.json`),
  factbookPk: s('CIA World Factbook (archived)', 'Pakistan', 'last updated by February 2026', 'Reference', `${FACTBOOK}/south-asia/pk.json`),
  bbcIn: s('BBC News', 'India profile timeline', '', 'Reference', 'https://www.bbc.com/news/world-south-asia-12641776'),
  bbcPk: s('BBC News', 'Pakistan profile timeline', '', 'Reference', 'https://www.bbc.com/news/world-south-asia-12966786'),
  bbcKashmir: s('BBC News', 'Kashmir profile timeline', '', 'Reference', 'https://www.bbc.com/news/world-south-asia-16069078'),

  // Official records and treaties
  usIndia: s('US Office of the Historian', 'Relations with India', '', 'Official record', 'https://history.state.gov/countries/india'),
  usPakistan: s('US Office of the Historian', 'Relations with Pakistan', '', 'Official record', 'https://history.state.gov/countries/pakistan'),
  unSc47: s('United Nations Security Council', 'Resolution 47 on the India-Pakistan question', '21 April 1948', 'Official record', 'https://undocs.org/en/S/RES/47(1948)'),
  iwtUnts: s('UN Treaty Series', 'The Indus Waters Treaty 1960, volume 419, No. 6032', '19 September 1960', 'Official record', 'https://treaties.un.org/doc/Publication/UNTS/Volume%20419/v419.pdf#page=133'),
  iwtWorldBank: s('World Bank', 'Fact Sheet on the Indus Waters Treaty 1960 and the Role of the World Bank', '11 July 2018', 'Official record', 'https://www.worldbank.org/en/brief/2018/07/11/fact-sheet-the-indus-waters-treaty-1960-and-the-world-bank'),
  iwtArtV: s('UN Treaty Series', 'Indus Waters Treaty 1960, Article V financial provisions, PDF pp. 148 and 150', '19 September 1960', 'Official record', 'https://treaties.un.org/doc/Publication/UNTS/Volume%20419/v419.pdf#page=148', 'Sets India’s fixed £62,060,000 obligation in ten equal annual instalments to the Indus Basin Development Fund.'),
  war1965: s('US Office of the Historian', 'The India-Pakistan War of 1965', '', 'Official record', 'https://history.state.gov/milestones/1961-1968/india-pakistan-war'),
  tashkentFrus: s('US Office of the Historian', 'Foreign Relations of the United States, 1964–1968, volume XXV, document 278', 'January 1966', 'Official record', 'https://history.state.gov/historicaldocuments/frus1964-68v25/d278'),
  tashkentUn: s('UN Treaty Series', 'Tashkent Declaration, registration No. 8166', '10 January 1966', 'Official record', 'https://treaties.un.org/Pages/showDetails.aspx?objid=080000028012bc6e'),
  war1971: s('US Office of the Historian', 'The South Asia Crisis and the Founding of Bangladesh, 1971', '', 'Official record', 'https://history.state.gov/milestones/1969-1976/south-asia'),
  shimlaMea: s('Indian Ministry of External Affairs', 'Simla Agreement, July 2, 1972', '2 July 1972', 'Official record', 'https://www.mea.gov.in/bilateral-documents?dtl/19005/Simla+Agreement+July+2+1972'),
  shimlaUn: s('UN Peacemaker', 'Simla Agreement on Bilateral Relations', '2 July 1972', 'Official record', 'https://peacemaker.un.org/sites/default/files/document/files/2024/05/in20pk720702simla20agreement.pdf'),
  unSc1172: s('United Nations Security Council', 'Resolution 1172 on India and Pakistan nuclear tests', '6 June 1998', 'Official record', 'https://undocs.org/en/S/RES/1172(1998)'),
  lahoreUn: s('UN Peacemaker', 'The Lahore Declaration', '21 February 1999', 'Official record', 'https://peacemaker.un.org/sites/default/files/document/files/2024/05/in20pk990221the20lahore20declaration.pdf'),
  wtoIn: s('World Trade Organization', 'India and the WTO', '', 'Official record', 'https://www.wto.org/english/thewto_e/countries_e/india_e.htm'),
  wtoPk: s('World Trade Organization', 'Pakistan and the WTO', '', 'Official record', 'https://www.wto.org/english/thewto_e/countries_e/pakistan_e.htm'),
  iaeaIn: s('International Atomic Energy Agency', 'Country fact sheet for India', '', 'Official record', 'https://ola.iaea.org/Applications/FactSheets/Country/Detail?code=IN'),
  iaeaPk: s('International Atomic Energy Agency', 'Country fact sheet for Pakistan', '', 'Official record', 'https://ola.iaea.org/Applications/FactSheets/Country/Detail?code=PK'),
  gdpIn: s('World Bank', 'GDP in current US dollars for India, 2023–2025', '2026', 'Official record', 'https://api.worldbank.org/v2/country/IND/indicator/NY.GDP.MKTP.CD?format=json&date=2023:2025', 'Opens as raw data.'),
  gdpPk: s('World Bank', 'GDP in current US dollars for Pakistan, 2023–2025', '2026', 'Official record', 'https://api.worldbank.org/v2/country/PAK/indicator/NY.GDP.MKTP.CD?format=json&date=2023:2025', 'Opens as raw data.'),
  floodsPk: s('World Bank', 'Pakistan flood damages and economic losses assessment', '28 October 2022', 'Official record', 'https://www.worldbank.org/en/news/press-release/2022/10/28/pakistan-flood-damages-and-economic-losses-over-usd-30-billion-and-reconstruction-needs-over-usd-16-billion-new-assessme'),
  isroCh3: s('Indian Space Research Organisation', 'Chandrayaan-3 mission page', 'August 2023', 'Official record', 'https://www.isro.gov.in/Chandrayaan3.html'),
  pca284: s('Permanent Court of Arbitration', 'The Indus Waters Western Rivers Arbitration case page', '2023–2026', 'Official record', 'https://pca-cpa.org/en/cases/284/'),
  pcaPressRelease2026: s('Permanent Court of Arbitration', 'Press Release on Award on Treaty Status and Order on Interim Measures', '31 August 2026', 'Official record', 'https://docs.pca-cpa.org/2026/08/3c1dbc21-2023-01-20260831-pca-press-release.pdf'),

  // Research, legal analysis and rights groups
  acaIn: s('Arms Control Association', 'Arms Control and Proliferation Profile for India', '', 'Research', 'https://www.armscontrol.org/factsheets/arms-control-and-proliferation-profile-india'),
  acaPk: s('Arms Control Association', 'Arms Control and Proliferation Profile for Pakistan', 'August 2023 update', 'Research', 'https://www.armscontrol.org/factsheets/arms-control-and-proliferation-profile-pakistan'),
  iwtAward2026: s('American Society of International Law', 'Court of Arbitration Finds that the Indus Water Treaty Remains in Force', '21 September 2026', 'Analysis', 'https://asil.org/ilib/court-of-arbitration-finds-that-the-indus-water-treaty-remains-in-force/', 'Notes the 31 August 2026 award. The text mistakenly writes April 2026 for India’s April 2025 abeyance decision.'),
  hrwIn26: s('Human Rights Watch', 'World Report 2026 on India', '2026', 'Rights group', 'https://www.hrw.org/world-report/2026/country-chapters/india'),
  hrwPk26: s('Human Rights Watch', 'World Report 2026 on Pakistan', '2026', 'Rights group', 'https://www.hrw.org/world-report/2026/country-chapters/pakistan'),

  // News reports
  ajKartarpur: s('Al Jazeera', 'India-Pakistan corridor set to open for Sikh pilgrims', '8 November 2019', 'News report', 'https://www.aljazeera.com/news/2019/11/8/india-pakistan-corridor-set-to-open-for-sikh-pilgrims'),
  ajArt370: s('Al Jazeera', 'What to know about India top court verdict on Article 370 and Kashmir', '11 December 2023', 'News report', 'https://www.aljazeera.com/news/2023/12/11/whats-article-370-what-to-know-about-india-top-court-verdict-on-kashmir'),
  ajCh3: s('Al Jazeera', 'Chandrayaan-3 historic India mission for the Moon’s south pole', '23 August 2023', 'News report', 'https://www.aljazeera.com/news/2023/8/23/chandrayaan-3-historic-india-mission-for-moons-south-pole-set-for-landing'),
  ajImfPk: s('Al Jazeera', 'IMF approves $7bn funding agreement for Pakistan', '25 September 2024', 'News report', 'https://www.aljazeera.com/news/2024/9/25/imf-approves-7bn-funding-agreement-for-pakistan'),
  ajCeasefire: s('Al Jazeera', 'India and Pakistan agree to an immediate ceasefire after days of escalation', '10 May 2025', 'News report', 'https://www.aljazeera.com/news/2025/5/10/india-and-pakistan-agree-to-an-immediate-ceasefire-after-days-of-escalation'),
  ajTrade2026: s('Al Jazeera', 'How Pakistan’s imports from India are growing again despite tensions', '11 November 2026', 'News report', 'https://www.aljazeera.com/news/2026/11/11/how-are-pakistans-imports-from-india-growing-again-despite-tensions'),
};
