// Fixed background on well-known bases, pipelines and sea routes. General public knowledge, never live.
// `at` is an approximate label point and `path` a rough sketch, both to a tenth of a degree. See docs/layers.md before changing one.

const EIA = 'US Energy Information Administration';
const EIA_ROUTES = {
  source: EIA,
  url: 'https://www.eia.gov/international/content/analysis/special_topics/World_Oil_Transit_Chokepoints/',
};
const UNCTAD = {
  source: 'UN Trade and Development (UNCTAD)',
  url: 'https://unctad.org/system/files/official-document/rmt2024_en.pdf#page=37',
};
const namePattern = (words) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${words})(?![\\p{L}\\p{N}_])`, 'iu');

/** `short` is the name on the map. `match` finds the item in a story, and leaves out names that also mean something else. */
export const infrastructure = [
  /* ---------- Bases. A mark for the town or island, not for a facility. ---------- */
  {
    id: 'rota', kind: 'bases', name: 'Naval Station Rota', short: 'Rota', at: [36.6, -6.4],
    text: 'A Spanish Navy base in southern Spain that also supports United States and NATO ships. It lies near the way between the Atlantic and the Mediterranean.',
    source: 'US Navy', url: 'https://cnreurafcent.cnic.navy.mil/installations/navsta-rota/',
    match: namePattern('naval station rota|rota naval (?:base|station)|base (?:naval |militar )?de rota|estación naval de rota'),
  },
  {
    id: 'yokosuka', kind: 'bases', name: 'Yokosuka naval base', short: 'Yokosuka', at: [35.3, 139.7],
    text: 'A United States Navy base in Japan, at the entrance to Tokyo Bay. It supports the American fleet in the western Pacific.',
    source: 'US Navy', url: 'https://cnrj.cnic.navy.mil/installations/cfa-yokosuka/about/mission-and-vision/',
    match: namePattern('yokosuka (?:naval |navy )?base|(?:naval base|fleet activities) yokosuka|base (?:naval |militar )?(?:de |en )yokosuka'),
  },
  {
    id: 'portsmouth', kind: 'bases', name: 'Portsmouth Naval Base', short: 'Portsmouth', at: [50.8, -1.1],
    text: 'A home of the Royal Navy surface fleet, on the south coast of England. It faces the English Channel, one of the main sea approaches to northern Europe.',
    source: 'Royal Navy', url: 'https://www.royalnavy.mod.uk/locations-and-operations/bases-and-stations/hmnb-portsmouth',
    match: namePattern('portsmouth naval base|(?:hmnb|(?:his|her) majesty[\'’]s naval base,?|naval base,?) portsmouth|base naval (?:de|en) portsmouth'),
  },
  {
    id: 'pearl-harbor', kind: 'bases', name: 'Joint Base Pearl Harbor–Hickam', short: 'Pearl Harbor', at: [21.3, -158],
    text: 'A joint base of the United States Navy and Air Force in Hawaii. Its place in the middle of the ocean links the American mainland with Asia and the Pacific islands.',
    source: 'US Navy', url: 'https://cnrh.cnic.navy.mil/Installations/JB-Pearl-Harbor-Hickam/About/',
    match: namePattern('joint base pearl harbor|pearl harbor[ –-]+hickam|naval station pearl harbor|pearl harbor naval (?:base|station|shipyard)|base (?:naval |militar |conjunta )?(?:de |en )?pearl harbor'),
  },
  {
    id: 'camp-lemonnier', kind: 'bases', name: 'Camp Lemonnier', short: 'Djibouti', at: [11.5, 43.1],
    text: 'The main United States base in Africa, in the small country of Djibouti. It is near the southern entrance to the Red Sea, on the way between Asia and Europe.',
    source: 'US Navy', url: 'https://cnreurafcent.cnic.navy.mil/Installations/Camp-Lemonnier-Djibouti/About/',
    match: namePattern('(?:camp|campamento|campo) lemonnier'),
  },
  {
    id: 'hmas-stirling', kind: 'bases', name: 'HMAS Stirling', short: 'HMAS Stirling', at: [-32.2, 115.7],
    text: 'The main Royal Australian Navy base on the west coast, near Perth. It gives Australia a home port on the Indian Ocean, far from its larger cities in the east.',
    source: 'Australian Department of Defence', url: 'https://www.defence.gov.au/news-events/news/2022-08-10/stirling-marks-44-years-service',
    match: namePattern('hmas stirling|fleet base west'),
  },

  /* ---------- Pipelines. A sketch through a few towns or regions, not a survey. ---------- */
  {
    id: 'trans-alaska', kind: 'pipelines', name: 'Trans-Alaska Pipeline', short: 'Trans-Alaska', at: [66, -149.8],
    text: 'Carries crude oil across Alaska, from Prudhoe Bay in the Arctic to the port of Valdez in the south. Tankers take the oil on from there.',
    source: 'Alyeska Pipeline Service Company', url: 'https://alyeska-pipe.com/wp-content/uploads/2026/10/Pipeline_Fact_Sheet_2026.pdf#page=2',
    match: namePattern('trans[ -]?alaska(?:n)? (?:oil )?pipeline|alyeska pipeline|oleoducto (?:de )?trans[ -]?alaska'),
    path: [[70.2, -148.5], [68.1, -149.5], [66, -149.8], [64.9, -147.7], [64, -145.7], [62.1, -145.5], [61.1, -146.3]],
  },
  {
    id: 'baku-tbilisi-ceyhan', kind: 'pipelines', name: 'Baku–Tbilisi–Ceyhan pipeline', short: 'Baku–Ceyhan', at: [39.9, 41.3],
    text: 'Carries Caspian oil from Azerbaijan through Georgia to the Mediterranean coast of Turkey. It avoids both Russia and the crowded Turkish Straits.',
    source: 'BP', url: 'https://www.bp.com/content/dam/bp/country-sites/en_az/azerbaijan/home/pdfs/esias/btc/btc-esia-turkey-appendices.pdf#page=170',
    match: namePattern('bak[uú][ –—/-]+(?:tbilisi|tiflis)[ –—/-]+ceyhan'),
    path: [[40.2, 49.4], [40.8, 46.7], [41.5, 44.9], [41.6, 43.1], [39.9, 41.3], [39.7, 37.2], [37.9, 36.4], [36.9, 35.9]],
  },
  {
    id: 'trans-adriatic', kind: 'pipelines', name: 'Trans Adriatic Pipeline', short: 'Trans Adriatic', at: [40.6, 21.3],
    text: 'Carries natural gas from the Greek border with Turkey through Greece and Albania, then under the Adriatic Sea to Italy. It gives Europe a way to buy Caspian gas.',
    source: 'Trans Adriatic Pipeline', url: 'https://www.tap-ag.com/infrastructure-operation/tap-route-and-infrastructure',
    match: namePattern('trans[ -]?adriatic (?:gas )?pipeline|gasoducto (?:del )?trans[ -]?adri[aá]tico'),
    path: [[40.9, 26.3], [41.1, 24.6], [40.8, 22.8], [40.6, 21.3], [40.7, 19.6], [40.3, 18.5]],
  },
  {
    id: 'sumed', kind: 'pipelines', name: 'SUMED pipeline', short: 'SUMED', at: [30, 31],
    text: 'Carries crude oil across Egypt, from the Red Sea side to the Mediterranean. It gives tankers that are too large for the Suez Canal when full another way to move their oil.',
    ...EIA_ROUTES,
    match: namePattern('sumed (?:crude |oil )*pipeline|suez[ –—-]+mediterranean pipeline|oleoducto (?:de )?sumed|oleoducto suez[ –—-]+mediterr[aá]neo'),
    path: [[29.6, 32.3], [29.7, 31.3], [30.3, 30.6], [31.1, 29.8]],
  },
  {
    id: 'bolivia-brazil', kind: 'pipelines', name: 'Bolivia–Brazil gas pipeline', short: 'Bolivia–Brazil', at: [-20.5, -54.6],
    text: 'Carries natural gas from the area of Santa Cruz in Bolivia, past Corumbá, to southern Brazil. It ties the energy trade of the two neighbours together.',
    source: 'Transportadora Brasileira Gasoduto Bolívia-Brasil (TBG)', url: 'https://www.tbg.com.br/en/web/guest/route',
    match: namePattern('gasbol|bolivia[ –—/-]+bra[sz]il (?:natural )?(?:gas )?pipeline|gasoducto (?:entre )?bolivia[ –—/-]+(?:y )?brasil|gasoduto bol[ií]via[ –—/-]+brasil'),
    path: [[-17.9, -62.9], [-19, -57.7], [-20.5, -54.6], [-21.5, -50.5], [-22.8, -47.2], [-25.4, -49.4], [-27.2, -49.1], [-29.9, -51.2]],
  },
  {
    id: 'power-of-siberia', kind: 'pipelines', name: 'Power of Siberia pipeline', short: 'Power of Siberia', at: [56.7, 124.7],
    text: 'Carries natural gas from eastern Siberia in Russia to China. It gives Russia a large buyer outside Europe. A second pipeline with a similar name is a separate project.',
    source: EIA, url: 'https://www.eia.gov/international/content/analysis/countries_long/Russia/',
    match: namePattern('(?:power of|fuerza de|poder de) siberia(?![\'’]s)(?![ –—-]*(?:2|ii|two|dos)(?![\\p{L}\\p{N}]))'),
    path: [[60, 112.5], [60.4, 120.4], [58.6, 125.4], [56.7, 124.7], [54, 124], [51.4, 128.1], [50.3, 127.5]],
  },

  /* ---------- Sea routes. Sketches through open water, not shipping lanes. ---------- */
  {
    id: 'asia-europe-suez', kind: 'routes', name: 'Asia to Europe through Suez', short: 'Suez route', at: [34.2, 22],
    text: 'The short way by sea between Asia and Europe, through the Red Sea, the Suez Canal and the Mediterranean. Many goods sold in Europe come this way.',
    ...UNCTAD,
    match: namePattern('suez(?: canal)? (?:trade |shipping |sea )?routes?|asia[ –—-]+(?:to[ -])?europe (?:trade |shipping |sea )?routes? (?:via|through) (?:the )?suez|ruta (?:de|del canal de) suez'),
    path: [[6, 95], [5.4, 80.5], [7.7, 73], [14, 54], [12.2, 47], [12, 45], [12.6, 43.3], [15, 41.8], [20, 38.5], [27.5, 34.1], [28.5, 33.2], [29.8, 32.5], [31.6, 32.4], [33.2, 28], [34.2, 22], [36.4, 15], [37.6, 10.5], [37.3, 5], [36.1, -2.5], [35.9, -5.2], [35.9, -5.8], [36, -8], [37, -9.8], [43.5, -10.3], [48.8, -6], [50, -2], [50.9, 1.3], [52, 3]],
  },
  {
    id: 'cape-route', kind: 'routes', name: 'Asia to Europe round Africa', short: 'Round Africa', at: [-15, -3],
    text: 'The long way by sea between Asia and Europe, past the southern tip of Africa. Ships can use it to avoid the Red Sea, but it takes more time and fuel.',
    ...UNCTAD,
    match: namePattern('cape of good hope (?:trade |shipping |sea )?routes?|(?:round|around|via) the cape of good hope|ruta (?:del|por el) cabo de buena esperanza|(?:rodean?|rodear|rodeando) el cabo de buena esperanza'),
    path: [[6, 95], [0, 88], [-15, 70], [-24, 62], [-29, 50], [-35.5, 27], [-36, 19], [-30, 11], [-15, -3], [3, -13], [14, -19], [28, -19.5], [37, -10.6], [43.5, -10.8], [48.7, -6.4], [49.9, -2.2], [50.9, 1.3], [52, 3]],
  },
  {
    id: 'panama-route', kind: 'routes', name: 'Pacific South America to Europe through Panama', short: 'Panama route', at: [32, -42],
    text: 'Joins the Pacific coast of South America with Europe through the Panama Canal. Bananas from Ecuador are one example of the goods that travel this way.',
    source: 'Panama Canal Authority', url: 'https://pancanal.com/en/maritime-services/trade-routes/',
    match: namePattern('panam[aá] canal (?:trade |shipping |sea )?routes?|panam[aá] (?:trade|shipping) routes?|ruta del canal de panam[aá]'),
    path: [[-2.8, -81.2], [-1, -81.6], [4, -80.5], [7.5, -79.5], [9.1, -79.7], [10.2, -79.6], [15, -73], [18.2, -67.6], [19.5, -67.3], [32, -42], [43, -22], [48.9, -7], [49.9, -2.2], [50.9, 1.3], [52, 3]],
  },
  {
    id: 'gulf-east-asia', kind: 'routes', name: 'Persian Gulf to East Asia', short: 'Gulf–East Asia', at: [13, 70],
    text: 'Takes oil and gas from the Persian Gulf to Asian buyers, through the straits of Hormuz and Malacca. Trouble in either strait can affect fuel prices far away.',
    ...EIA_ROUTES,
    match: namePattern('hormuz[ –—-]+(?:to[ -])?(?:malacca|melaka)|persian gulf[ –—-]+(?:to[ -])?(?:east )?asia (?:oil |gas |tanker |trade |shipping |sea )+routes?|h?ormuz[ –—-]+(?:a )?malaca|ruta (?:mar[ií]tima|petrolera|comercial) del golfo p[eé]rsico a asia'),
    path: [[28.5, 49.8], [26.6, 52.5], [25.9, 55.3], [26.6, 56.4], [25, 57.5], [22.8, 60.5], [13, 70], [7.7, 73], [5.2, 80.5], [6.2, 95], [5.8, 97.5], [4.2, 99.5], [2.6, 101.2], [1.2, 103.5], [1.2, 104], [1.6, 104.8], [4.5, 105.3], [8, 110], [16, 114.5], [21, 121], [24.5, 127], [28.5, 132], [33.8, 138.5]],
  },
  {
    id: 'northern-sea-route', kind: 'routes', name: 'Northern Sea Route', short: 'Northern Sea Route', at: [74.5, 125],
    text: 'Follows the Arctic coast of Russia between the Barents Sea and the Bering Strait. It can be a shorter way between Europe and East Asia, but ice limits its use.',
    source: 'Arctic Council', url: 'https://arctic-council.org/news/significant-growth-arctic-shipping-northern-sea-route-and-northwest-passages-1/',
    match: namePattern('northern sea route|ruta (?:mar[ií]tima )?del mar del norte de rusia|ruta mar[ií]tima del norte(?! del? (?!rusia))'),
    path: [[69.8, 34], [71.5, 40], [76.5, 55], [77.5, 67], [77.6, 85], [77.4, 97], [77.9, 103], [77, 115], [74.5, 125], [73.6, 134], [72.8, 141], [73, 150], [71.5, 158], [70.7, 165], [70.1, 174], [69.8, 178]],
  },
];
