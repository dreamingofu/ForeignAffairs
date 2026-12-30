import regions from './regions.json' with { type: 'json' };

// Invented stories set in real places. The interface labels them as illustrative.
// minutes: age when the page opens. stops: guided tour, in order. labels: map text.
const stories = [
  {
    id: 'hormuz', place: ['Strait of Hormuz', 26.5, 56.4], topic: 'Trade', severity: 'high', minutes: 2, term: 'chokepoint', photo: '/images/tanker.webp',
    title: 'Shipping slows in the Strait of Hormuz',
    summary: 'Several major carriers are reducing transits through the Strait of Hormuz after recent security incidents, adding pressure to global energy and goods flows.',
    body: 'Commercial shipping has slowed in the Strait of Hormuz, a vital route for global energy and goods. The delay adds new pressure on already tight trade flows.',
    why: 'Much of the oil and gas exported from the Persian Gulf must pass here. Few pipelines can replace it, so delays can raise fuel and shipping costs worldwide.',
    ships: [0.27, 0.45, 0.585, 0.8],
    route: [[25.35, 52.6], [25.6, 53.6], [25.87, 54.5], [26.1, 55.2], [26.33, 55.85], [26.58, 56.3], [26.62, 56.62], [26.35, 56.88], [25.95, 56.95], [25.6, 57.15], [25.3, 57.8], [25.1, 58.6], [24.95, 59.6]],
    labels: [['I R A N', 27.62, 55.9, 'country'], ['O M A N', 25.08, 56.15, 'country'], ['Persian\nGulf', 25.72, 55.0, 'sea'], ['Gulf of\nOman', 25.2, 57.3, 'sea'], ['Qeshm\nIsland', 26.79, 55.78, 'island'], ['Hormuz\nIsland', 27.12, 56.66, 'small'], ['Musandam\nPeninsula', 26.0, 56.27, 'island'], ['Bandar Abbas', 27.18, 56.28, 'city'], ['Strait of Hormuz', 26.42, 56.86, 'callout']],
    stops: [
      { at: [25.95, 54.75], t: 0.3, title: 'Persian Gulf', text: 'Tankers load at terminals around the Gulf, then head east. There is no other way out by sea.' },
      { at: [26.6, 56.45], t: 0.57, title: 'The narrowest stretch', text: 'Ships bend around the Musandam Peninsula in two lanes, one for each direction, with a buffer between them.' },
      { at: [26.0, 56.94], t: 0.69, title: 'Turning south', text: 'Traffic from the whole Gulf shares this corner. A pause here quickly becomes a queue.' },
      { at: [25.2, 58.2], t: 0.88, title: 'Gulf of Oman', text: 'The route opens toward the Indian Ocean, and cargo continues to Asia, Europe and beyond.' },
    ],
  },
  {
    id: 'geneva', place: ['Geneva, Switzerland', 46.2, 6.14], topic: 'Trade', severity: 'low', minutes: 28, term: 'tariff',
    title: 'Trade talks resume in Geneva',
    summary: 'U.S. and Chinese officials have resumed trade talks in Geneva, focusing on tariffs and supply-chain access.',
    body: 'Negotiators are back at the table in Geneva. They are discussing tariffs and access to parts that factories on both sides need.',
    why: 'When two large economies tax each other’s goods, companies move suppliers and shoppers may pay more. Talks aim to make those costs predictable.',
    labels: [['F R A N C E', 46.75, 5.1, 'country'], ['A L P S', 46.05, 7.9, 'country']],
    stops: [
      { at: [46.2, 6.14], title: 'Geneva', text: 'Home to the World Trade Organization, the city often hosts talks between governments.' },
      { at: [46.95, 7.45], title: 'Bern', text: 'Switzerland’s federal government sits here. Its long tradition of neutrality helps make it a host.' },
    ],
  },
  {
    id: 'lamu', place: ['Lamu, Kenya', -2.27, 40.9], topic: 'Trade', severity: 'medium', minutes: 54, term: 'corridor',
    title: 'Kenya opens new rail corridor',
    summary: 'Kenya has opened a new rail corridor linking Nairobi to the port of Lamu, aiming to boost regional trade.',
    body: 'In this story, a new line connects Nairobi with the port of Lamu. Planners hope it will give inland markets a second route to the sea.',
    why: 'Relying on one port is risky. A second corridor can lower costs for inland neighbours, if there is enough cargo to pay for it.',
    route: [[-1.29, 36.82], [-1.05, 37.4], [-0.95, 38.3], [-0.6, 39.4], [-1.3, 40.2], [-2.27, 40.9]],
    labels: [['K E N Y A', 0.35, 38.3, 'country'], ['Indian\nOcean', -3.4, 41.4, 'sea']],
    stops: [
      { at: [-1.29, 36.82], t: 0, title: 'Nairobi', text: 'The capital is a hub for goods moving across East Africa.' },
      { at: [-0.6, 39.4], t: 0.6, title: 'Garissa County', text: 'New lines can bring jobs, but they also cross grazing land and wildlife routes.' },
      { at: [-2.27, 40.9], t: 1, title: 'Lamu', text: 'A deep natural harbour beside a historic island town.' },
    ],
  },
  {
    id: 'sierra', place: ['Northern California, US', 39.2, -121.1], topic: 'Climate', severity: 'high', minutes: 75, term: 'containment',
    title: 'Wildfire prompts evacuations in the Sierra foothills',
    summary: 'Dry winds are pushing a fast-moving fire through foothill communities as crews build control lines.',
    body: 'Residents of several foothill towns have been told to leave. Crews are using roads and rivers as lines to slow the fire.',
    why: 'Watch the containment figure as well as the acreage. It shows whether crews are gaining control or the fire can still run.',
    labels: [['SIERRA NEVADA', 38.75, -119.95, 'island'], ['Central\nValley', 38.9, -121.95, 'island']],
    stops: [
      { at: [39.22, -121.06], title: 'Grass Valley', text: 'Homes here mix with forest and dry grass, which makes them harder to protect.' },
      { at: [38.58, -121.49], title: 'Sacramento', text: 'The state capital, where emergency resources are coordinated.' },
    ],
  },
  {
    id: 'newyork', place: ['New York, US', 40.71, -74.0], topic: 'Politics', severity: 'low', minutes: 110, term: 'veto',
    title: 'Security Council schedules vote on aid access',
    summary: 'Diplomats at the United Nations are negotiating the wording of a resolution on humanitarian access.',
    body: 'Members are trading draft texts before a vote. Much of the work is finding words that no permanent member will block.',
    why: 'A single permanent member can stop a resolution. The bargaining before a vote often matters more than the vote.',
    labels: [['Atlantic\nOcean', 40.1, -72.9, 'sea'], ['Long Island', 40.88, -72.85, 'island']],
    stops: [
      { at: [40.75, -73.97], title: 'UN Headquarters', text: 'The Security Council’s 15 members meet here. Five are permanent and hold a veto.' },
      { at: [41.31, -72.92], title: 'New Haven', text: 'Up the coast, one of many cities whose residents follow and study UN decisions.' },
    ],
  },
  {
    id: 'mexico', place: ['Mexico City, Mexico', 19.43, -99.13], topic: 'Climate', severity: 'medium', minutes: 160, term: 'aquifer',
    title: 'Mexico City expands water rationing',
    summary: 'Low reservoirs have led officials to rotate water supply between neighbourhoods.',
    body: 'Reservoirs feeding the capital are low, so districts will take turns receiving piped water. More homes are turning to delivery trucks.',
    why: 'The city pumps much of its water from below ground. As the aquifer empties, soft soil compacts and streets and pipes can sink.',
    labels: [['M E X I C O', 20.3, -99.6, 'country']],
    stops: [
      { at: [19.43, -99.13], title: 'Mexico City', text: 'The city stands on the bed of a drained lake, in a high valley with no natural outlet.' },
      { at: [19.2, -100.13], title: 'Valle de Bravo', text: 'A reservoir in the Cutzamala system, which lifts water over mountains to the capital.' },
    ],
  },
  {
    id: 'chile', place: ['Central Chile', -33.15, -70.4], topic: 'Economy', severity: 'high', minutes: 205, term: 'criticalMineral',
    title: 'Copper mine walkout halts Andean output',
    summary: 'Workers at a large mine have stopped work over pay and safety, tightening copper supply.',
    body: 'A walkout has paused production at a mine high in the Andes. Buyers are checking how much refined copper they have in storage.',
    why: 'Copper carries electricity in homes, cars and power grids. Chile is the largest producer, so a halt there can move world prices.',
    labels: [['A N D E S', -32.4, -70.0, 'country'], ['Pacific\nOcean', -33.2, -72.2, 'sea']],
    stops: [
      { at: [-33.15, -70.3], title: 'High Andes', text: 'Large copper deposits lie in these mountains, often above 3,000 metres.' },
      { at: [-33.59, -71.61], title: 'San Antonio', text: 'One of Chile’s main ports, linking the central region to Pacific trade.' },
    ],
  },
  {
    id: 'baltic', place: ['Baltic Sea', 55.3, 15.2], topic: 'Security', severity: 'low', minutes: 260, term: 'subseaCable',
    title: 'Repair ship reaches damaged Baltic cable',
    summary: 'Data traffic has been rerouted while engineers inspect a fault on the seabed.',
    body: 'A repair vessel has arrived above a damaged data cable. Internet traffic is using other routes while engineers look for the cause.',
    why: 'Cables are hard to guard and faults have many causes, including anchors. Spare routes keep one break from becoming an outage.',
    labels: [['Baltic\nSea', 55.75, 16.4, 'sea'], ['S W E D E N', 56.75, 14.6, 'country'], ['D E N M A R K', 56.25, 9.3, 'country']],
    stops: [
      { at: [55.13, 14.92], title: 'Bornholm', text: 'This Danish island sits near busy shipping lanes, cables and energy links.' },
      { at: [55.68, 12.57], title: 'Copenhagen', text: 'The narrow straits here connect the Baltic to the wider ocean.' },
    ],
  },
  {
    id: 'odesa', place: ['Odesa, Ukraine', 46.48, 30.73], topic: 'Trade', severity: 'medium', minutes: 330, term: 'foodSecurity',
    title: 'Grain ships wait for safe passage in the Black Sea',
    summary: 'Insurers are reviewing risk before more grain cargoes leave Ukrainian ports.',
    body: 'Loaded ships are waiting while insurers and port officials assess the route. Exporters say each day of delay adds cost.',
    why: 'Many countries buy grain grown around the Black Sea. When it cannot move, bread prices can rise in places far from the conflict.',
    labels: [['U K R A I N E', 47.6, 31.7, 'country'], ['Black\nSea', 45.1, 31.4, 'sea'], ['Crimea', 45.25, 34.2, 'island']],
    stops: [
      { at: [46.48, 30.73], title: 'Odesa', text: 'Ukraine’s best-known port city and a main outlet for its grain.' },
      { at: [45.2, 29.7], title: 'Danube Delta', text: 'River ports here offer another way to move grain when the sea is risky.' },
    ],
  },
  {
    id: 'abidjan', place: ['Abidjan, Ivory Coast', 5.36, -4.0], topic: 'Economy', severity: 'medium', minutes: 420, term: 'farmgate',
    title: 'Cocoa growers seek a larger share of prices',
    summary: 'Farmer groups want the official price raised before the next harvest.',
    body: 'Growers say costs for fertiliser and labour have risen faster than their pay. Officials are reviewing the guaranteed price.',
    why: 'If farmers cannot earn enough, they plant less or switch crops. Chocolate prices years from now depend on that choice.',
    labels: [['IVORY  COAST', 6.9, -5.2, 'country'], ['Gulf of\nGuinea', 4.5, -3.9, 'sea']],
    stops: [
      { at: [5.36, -4.0], title: 'Abidjan', text: 'Ivory Coast is the largest cocoa producer, and much of the crop leaves through this port.' },
      { at: [6.7, -3.5], title: 'Abengourou', text: 'An eastern town in one of the country’s long-established cocoa regions.' },
    ],
  },
  {
    id: 'durban', place: ['Durban, South Africa', -29.87, 31.02], topic: 'Trade', severity: 'low', minutes: 510, term: 'bottleneck',
    title: 'Durban port clears container backlog',
    summary: 'New cranes and longer shifts have shortened waiting times for ships.',
    body: 'The queue of ships off Durban has shrunk. Managers credit repaired cranes, but say rail links inland still need work.',
    why: 'Fixing the port moves the pressure to the next slowest step. If trains cannot keep up, containers simply wait somewhere else.',
    labels: [['SOUTH  AFRICA', -28.6, 29.6, 'country'], ['Indian\nOcean', -30.5, 32.0, 'sea'], ['Drakensberg', -29.3, 29.3, 'island']],
    stops: [
      { at: [-29.87, 31.02], title: 'Durban', text: 'One of Africa’s busiest container ports.' },
      { at: [-29.6, 30.38], title: 'Pietermaritzburg', text: 'Freight climbs through here from the coast toward Johannesburg.' },
    ],
  },
  {
    id: 'wuhan', place: ['Wuhan, China', 30.59, 114.3], topic: 'Climate', severity: 'low', minutes: 640, term: 'draft',
    title: 'Low Yangtze levels lighten barge loads',
    summary: 'Barges are carrying less cargo through the middle river after a dry season.',
    body: 'After weeks of little rain, barge operators are cutting loads to avoid running aground. Some cargo is moving by rail.',
    why: 'Rivers move heavy goods cheaply. When barges carry less, factories pay for more trips or costlier transport.',
    labels: [['C H I N A', 31.6, 112.6, 'country'], ['Yangtze River', 29.95, 113.2, 'small']],
    stops: [
      { at: [30.59, 114.3], title: 'Wuhan', text: 'A river port where the Han joins the Yangtze, linking inland China to the coast.' },
      { at: [29.4, 113.15], title: 'Yueyang', text: 'Dongting Lake drains here and helps to steady the river’s level.' },
    ],
  },
  {
    id: 'tokyo', place: ['Tokyo, Japan', 35.68, 139.76], topic: 'Economy', severity: 'medium', minutes: 760, term: 'interestRate',
    title: 'Yen jumps on hints of higher rates',
    summary: 'Investors bought yen after policymakers signalled that borrowing costs could rise.',
    body: 'The yen strengthened after officials hinted at higher interest rates. A stronger yen makes imports cheaper and exports dearer.',
    why: 'Japan’s low rates made the yen a popular currency to borrow. If that changes, money can shift quickly around the world.',
    labels: [['J A P A N', 36.5, 138.7, 'country'], ['Pacific\nOcean', 34.6, 140.9, 'sea']],
    stops: [
      { at: [35.68, 139.76], title: 'Tokyo', text: 'The Bank of Japan sets interest rates from its headquarters here.' },
      { at: [35.44, 139.64], title: 'Yokohama', text: 'Exporters shipping from this port feel changes in the yen directly.' },
    ],
  },
  {
    id: 'nusantara', place: ['Nusantara, Indonesia', -0.97, 116.7], topic: 'Politics', severity: 'medium', minutes: 930, term: 'plannedCapital',
    title: 'Indonesia reviews timeline for its new capital',
    summary: 'Officials are weighing the pace of construction in Borneo against its cost.',
    body: 'Planners are reviewing how quickly ministries should move to Nusantara. Forest groups want stronger limits on clearing.',
    why: 'Jakarta is crowded and sinking. A new capital could ease the strain, but it brings roads and people into Borneo’s forests.',
    labels: [['B O R N E O', 0.1, 115.9, 'country'], ['Makassar\nStrait', -1.5, 118.0, 'sea']],
    stops: [
      { at: [-0.97, 116.7], title: 'Nusantara', text: 'The planned capital, on the east side of Borneo.' },
      { at: [-1.27, 116.83], title: 'Balikpapan', text: 'The nearest large city, with the port and airport that serve construction.' },
    ],
  },
  {
    id: 'basslink', place: ['Bass Strait, Australia', -38.3, 145.0], topic: 'Energy', severity: 'medium', minutes: 1140, term: 'interconnector',
    title: 'Victoria leans on Tasmanian hydropower in heat',
    summary: 'High demand for cooling is drawing more electricity across the Bass Strait.',
    body: 'Air conditioners are pushing up demand on the mainland. Hydropower from Tasmania is helping to fill the evening gap.',
    why: 'Solar output falls at sunset, just as homes need power. Links between grids can cover that gap without new power stations.',
    labels: [['Bass\nStrait', -39.75, 145.3, 'sea'], ['TASMANIA', -41.75, 146.6, 'island'], ['VICTORIA', -37.2, 146.3, 'island']],
    stops: [
      { at: [-37.81, 144.96], title: 'Melbourne', text: 'Victoria’s capital, and the largest source of demand in the state.' },
      { at: [-41.1, 146.8], title: 'Northern Tasmania', text: 'Undersea cable reaches land here, connecting the island’s hydropower.' },
    ],
  },
  {
    id: 'suva', place: ['Suva, Fiji', -18.14, 178.44], topic: 'Climate', severity: 'low', minutes: 1290, term: 'lossDamage',
    title: 'Pacific leaders press for climate funding',
    summary: 'Island governments want faster access to money for repairs after storms.',
    body: 'Leaders meeting in Suva say climate funds take too long to reach small islands. They want simpler applications and quicker payments.',
    why: 'A single storm can cost a small country a large share of its yearly income. Slow funding means rebuilding with debt.',
    labels: [['F I J I', -17.2, 177.2, 'country'], ['Koro Sea', -17.9, 179.4, 'sea']],
    stops: [
      { at: [-18.14, 178.44], title: 'Suva', text: 'Fiji’s capital hosts many of the Pacific’s regional organisations.' },
      { at: [-16.6, 179.2], title: 'Vanua Levu', text: 'Some coastal villages on Fiji’s islands have already moved inland.' },
    ],
  },
];

const opened = Date.now();

export const demoEvents = stories.map(({ place: [name, lat, lng], minutes, ...story }, i) => ({
  ...story,
  number: i + 1,
  region: regions[story.id],
  image: `/maps/${story.id}.webp`,
  place: { name, lat, lng },
  publishedAt: opened - minutes * 60e3,
}));
