// Fixed background on the sea routes that carry much of the world's oil. Points mark the general area only.
// Oil figures are total oil in million barrels a day, from the EIA analysis below. See docs/layers.md before changing one.

export const EIA = {
  publisher: 'US Energy Information Administration', title: 'World Oil Transit Chokepoints', date: '3 March 2026',
  url: 'https://www.eia.gov/international/analysis/special-topics/World_Oil_Transit_Chokepoints',
  copy: 'https://datahub.io/core/oil-chokepoints',
};
const HALF = 'the first half of 2025';
const namePattern = (words) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${words})(?![\\p{L}\\p{N}_])`, 'iu');

/** `short` is the name on the map. `match` finds the place in a story. */
export const chokepoints = [
  {
    id: 'hormuz', name: 'Strait of Hormuz', short: 'Hormuz', at: [26.5, 56.4], oil: 20.9, period: HALF, match: namePattern('hormuz|ormuz|estrecho de hormuz|estrecho de ormuz'),
    text: 'The only way out of the Persian Gulf by sea. Few pipelines can replace it.',
    note: 'The figure is from before the 2026 war, which disrupted this route.',
  },
  {
    id: 'malacca', name: 'Strait of Malacca', short: 'Malacca', at: [2.8, 100.8], oil: 23.2, period: HALF, match: namePattern('(?:malacca|melaka) strait|straits? of (?:malacca|melaka)|estrechos? de malaca|estrechos? de malacca|estrechos? de melaka'),
    text: 'The shortest sea route from Middle East suppliers to East and Southeast Asia. Ships can go round through the Sunda or Lombok straits in Indonesia.',
  },
  {
    id: 'suez', name: 'Suez Canal and SUMED pipeline', short: 'Suez', at: [30.4, 32.4], oil: 4.9, period: HALF, match: namePattern('suez|sumed'),
    text: 'The canal joins the Red Sea to the Mediterranean, and an oil pipeline crosses Egypt nearby. The flow was 8.8 million barrels a day in 2023.',
  },
  {
    id: 'bab-el-mandeb', name: 'Bab el-Mandeb Strait', short: 'Bab el-Mandeb', at: [12.6, 43.3], oil: 4.2, period: HALF, match: namePattern('bab[ -](?:el|al)[ -]mand[ae]b|estrecho de bab[ -](?:el|al)[ -]mand[ae]b'),
    text: 'The southern entrance to the Red Sea. Ships between Asia and the Suez Canal pass here. The flow was 9.3 million barrels a day in 2023.',
  },
  {
    id: 'turkish-straits', name: 'Turkish Straits', short: 'Turkish Straits', at: [40.7, 28.2], oil: 3.7, period: HALF, match: namePattern('bosph?orus|bósforo|bosforo|dardanelles|dardanelos|turkish straits|estrechos? turcos|estrecho del bósforo|estrecho del bosforo|estrecho de los dardanelos'),
    text: 'The Bosporus and the Dardanelles are the only way by sea from the Black Sea to the Mediterranean. Oil from Russia, Azerbaijan and Kazakhstan passes here. The figure is for the Dardanelles.',
  },
  {
    id: 'danish-straits', name: 'Danish Straits', short: 'Danish Straits', at: [55.8, 11], oil: 4.9, period: HALF, match: namePattern('danish straits|great belt|gran belt|[øöo]resund|estrechos? daneses'),
    text: 'The channels between the Baltic Sea and the North Sea. They are an important route for Russian oil exports.',
  },
  {
    id: 'panama', name: 'Panama Canal', short: 'Panama', at: [9.1, -79.7], oil: 2.3, period: 'the year to September 2025', match: namePattern('panama canal|panamá canal|canal de panama|canal de panamá'),
    text: 'Joins the Atlantic and the Pacific. Its locks use fresh water from a lake, so a drought can limit the number of ships.',
  },
  {
    id: 'good-hope', name: 'Cape of Good Hope', short: 'Cape route', at: [-35.4, 18.6], oil: 9.1, period: HALF, match: namePattern('cape of good hope|cabo de buena esperanza'),
    text: 'Not a chokepoint but the long way round Africa. Ships use it when they avoid the Red Sea, and the voyage takes much longer.',
  },
];

export const storiesNaming = (place, events) => events.filter((e) => place.match.test(`${e.title} ${e.summary ?? ''}`));
