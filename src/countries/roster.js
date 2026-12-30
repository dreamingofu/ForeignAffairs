// Every place in Country Intelligence.
// Each row: Factbook file(s) | name | other names people search for | status
// Status: blank = UN member. observer = UN non-member observer State. Anything else is shown as written.
const rows = `
africa/ag|Algeria|Algérie|
africa/ao|Angola||
africa/bn|Benin|Dahomey|
africa/bc|Botswana|Bechuanaland|
africa/uv|Burkina Faso|Upper Volta|
africa/by|Burundi||
africa/cv|Cabo Verde|Cape Verde|
africa/cm|Cameroon||
africa/ct|Central African Republic|CAR|
africa/cd|Chad||
africa/cn|Comoros||
africa/cg|Democratic Republic of the Congo|DRC,DR Congo,Congo-Kinshasa,Zaire|
africa/cf|Republic of the Congo|Congo,Congo-Brazzaville|
africa/iv|Côte d’Ivoire|Ivory Coast,Cote d'Ivoire|
africa/dj|Djibouti||
africa/eg|Egypt||
africa/ek|Equatorial Guinea||
africa/er|Eritrea||
africa/wz|Eswatini|Swaziland|
africa/et|Ethiopia|Abyssinia|
africa/gb|Gabon||
africa/ga|The Gambia|Gambia|
africa/gh|Ghana|Gold Coast|
africa/gv|Guinea||
africa/pu|Guinea-Bissau|Guinea Bissau|
africa/ke|Kenya||
africa/lt|Lesotho|Basutoland|
africa/li|Liberia||
africa/ly|Libya||
africa/ma|Madagascar||
africa/mi|Malawi|Nyasaland|
africa/ml|Mali||
africa/mr|Mauritania||
africa/mp|Mauritius||
africa/mo|Morocco||
africa/mz|Mozambique||
africa/wa|Namibia|South West Africa|
africa/ng|Niger||
africa/ni|Nigeria||
africa/rw|Rwanda||
africa/tp|Sao Tome and Principe|São Tomé and Príncipe|
africa/sg|Senegal||
africa/se|Seychelles||
africa/sl|Sierra Leone||
africa/so|Somalia||
africa/sf|South Africa|RSA|
africa/od|South Sudan||
africa/su|Sudan||
africa/tz|Tanzania|Tanganyika,Zanzibar|
africa/to|Togo||
africa/ts|Tunisia||
africa/ug|Uganda||
africa/wi|Western Sahara|Sahrawi|On the UN list of non-self-governing territories. Not a UN member.
africa/za|Zambia|Northern Rhodesia|
africa/zi|Zimbabwe|Rhodesia|
australia-oceania/as|Australia||
australia-oceania/cw|Cook Islands||Self-governing in free association with New Zealand. Not a UN member.
australia-oceania/fj|Fiji||
australia-oceania/kr|Kiribati||
australia-oceania/rm|Marshall Islands||
australia-oceania/fm|Micronesia|Federated States of Micronesia,FSM|
australia-oceania/nr|Nauru|Naoero|
australia-oceania/nz|New Zealand|Aotearoa|
australia-oceania/ne|Niue||Self-governing in free association with New Zealand. Not a UN member.
australia-oceania/ps|Palau|Belau|
east-n-southeast-asia/pp|Papua New Guinea|PNG|
australia-oceania/ws|Samoa|Western Samoa|
australia-oceania/bp|Solomon Islands||
australia-oceania/tn|Tonga||
australia-oceania/tv|Tuvalu||
australia-oceania/nh|Vanuatu|New Hebrides|
central-america-n-caribbean/ac|Antigua and Barbuda||
central-america-n-caribbean/bf|The Bahamas|Bahamas|
central-america-n-caribbean/bb|Barbados||
central-america-n-caribbean/bh|Belize|British Honduras|
central-america-n-caribbean/cs|Costa Rica||
central-america-n-caribbean/cu|Cuba|Republic of Cuba|
central-america-n-caribbean/do|Dominica||
central-america-n-caribbean/dr|Dominican Republic||
central-america-n-caribbean/es|El Salvador||
central-america-n-caribbean/gj|Grenada||
central-america-n-caribbean/gt|Guatemala||
central-america-n-caribbean/ha|Haiti||
central-america-n-caribbean/ho|Honduras||
central-america-n-caribbean/jm|Jamaica||
central-america-n-caribbean/nu|Nicaragua||
central-america-n-caribbean/pm|Panama||
central-america-n-caribbean/sc|Saint Kitts and Nevis|St Kitts and Nevis|
central-america-n-caribbean/st|Saint Lucia|St Lucia|
central-america-n-caribbean/vc|Saint Vincent and the Grenadines|St Vincent and the Grenadines|
central-america-n-caribbean/td|Trinidad and Tobago||
north-america/ca|Canada||
north-america/mx|Mexico||
north-america/us|United States|USA,US,United States of America,America|
south-america/ar|Argentina||
south-america/bl|Bolivia||
south-america/br|Brazil||
south-america/ci|Chile||
south-america/co|Colombia||
south-america/ec|Ecuador||
south-america/gy|Guyana|British Guiana|
south-america/pa|Paraguay||
south-america/pe|Peru||
south-america/ns|Suriname|Dutch Guiana|
south-america/uy|Uruguay||
south-america/ve|Venezuela||
central-asia/am|Armenia||
central-asia/aj|Azerbaijan||
central-asia/gg|Georgia||
central-asia/kz|Kazakhstan||
central-asia/kg|Kyrgyzstan||
central-asia/rs|Russia|Russian Federation,Soviet Union,USSR|
central-asia/ti|Tajikistan||
central-asia/tx|Turkmenistan||
central-asia/uz|Uzbekistan||
south-asia/af|Afghanistan||
south-asia/bg|Bangladesh|East Pakistan|
south-asia/bt|Bhutan||
south-asia/in|India|Bharat|
south-asia/mv|Maldives||
south-asia/np|Nepal||
south-asia/pk|Pakistan||
south-asia/ce|Sri Lanka|Ceylon|
east-n-southeast-asia/bx|Brunei|Brunei Darussalam|
east-n-southeast-asia/cb|Cambodia|Kampuchea|
east-n-southeast-asia/ch|China|PRC,People's Republic of China|
east-n-southeast-asia/id|Indonesia|Dutch East Indies|
east-n-southeast-asia/ja|Japan||
east-n-southeast-asia/la|Laos|Lao People's Democratic Republic|
east-n-southeast-asia/my|Malaysia|Malaya|
east-n-southeast-asia/mg|Mongolia||
east-n-southeast-asia/bm|Myanmar|Burma|
east-n-southeast-asia/kn|North Korea|DPRK,Democratic People's Republic of Korea|
east-n-southeast-asia/rp|Philippines||
east-n-southeast-asia/sn|Singapore||
east-n-southeast-asia/ks|South Korea|ROK,Republic of Korea|
east-n-southeast-asia/tw|Taiwan|Republic of China,ROC,Formosa|Not a UN member. Administered by its own government; claimed by the People’s Republic of China.
east-n-southeast-asia/th|Thailand|Siam|
east-n-southeast-asia/tt|Timor-Leste|East Timor|
east-n-southeast-asia/vm|Vietnam|Viet Nam|
europe/al|Albania||
europe/an|Andorra||
europe/au|Austria||
europe/bo|Belarus|Byelorussia|
europe/be|Belgium||
europe/bk|Bosnia and Herzegovina|Bosnia|
europe/bu|Bulgaria||
europe/hr|Croatia||
europe/cy|Cyprus||
europe/ez|Czechia|Czech Republic|
europe/da|Denmark||
europe/en|Estonia||
europe/fi|Finland||
europe/fr|France||
europe/gm|Germany|West Germany,East Germany|
europe/gr|Greece||
europe/vt|Holy See|Vatican,Vatican City|observer
europe/hu|Hungary||
europe/ic|Iceland||
europe/ei|Ireland||
europe/it|Italy||
europe/kv|Kosovo||Not a UN member. Declared independence from Serbia in 2008, which some UN members recognise and Serbia does not.
europe/lg|Latvia||
europe/ls|Liechtenstein||
europe/lh|Lithuania||
europe/lu|Luxembourg||
europe/mt|Malta||
europe/md|Moldova||
europe/mn|Monaco||
europe/mj|Montenegro||
europe/nl|Netherlands|Holland|
europe/mk|North Macedonia|Macedonia|
europe/no|Norway||
europe/pl|Poland||
europe/po|Portugal||
europe/ro|Romania||
europe/sm|San Marino||
europe/ri|Serbia||
europe/lo|Slovakia||
europe/si|Slovenia||
europe/sp|Spain||
europe/sw|Sweden||
europe/sz|Switzerland||
europe/up|Ukraine||
europe/uk|United Kingdom|UK,Britain,Great Britain,England,Scotland,Wales|
middle-east/ba|Bahrain||
middle-east/ir|Iran|Persia,Islamic Republic of Iran|
middle-east/iz|Iraq||
middle-east/is|Israel||
middle-east/jo|Jordan|Transjordan|
middle-east/ku|Kuwait||
middle-east/le|Lebanon||
middle-east/mu|Oman||
middle-east/we,middle-east/gz|Palestine|State of Palestine,West Bank,Gaza,Gaza Strip|observer
middle-east/qa|Qatar||
middle-east/sa|Saudi Arabia||
middle-east/sy|Syria||
middle-east/tu|Türkiye|Turkey,Turkiye|
middle-east/ae|United Arab Emirates|UAE|
middle-east/ym|Yemen||
`;

const REGIONS = {
  africa: 'Africa', 'australia-oceania': 'Oceania', 'central-america-n-caribbean': 'Central America and Caribbean',
  'north-america': 'North America', 'south-america': 'South America', 'central-asia': 'Russia, Caucasus and Central Asia',
  'south-asia': 'South Asia', 'east-n-southeast-asia': 'East and Southeast Asia', europe: 'Europe', 'middle-east': 'Middle East',
};
const OCEANIA = new Set(['Papua New Guinea']);

export const slugify = (name) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/^the /, '').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const roster = rows.trim().split('\n').map((row) => {
  const [files, name, aliases, status] = row.split('|');
  return {
    slug: slugify(name),
    name,
    aliases: aliases ? aliases.split(',') : [],
    region: OCEANIA.has(name) ? 'Oceania' : REGIONS[files.split('/')[0]],
    un: !status ? 'member' : status === 'observer' ? 'observer' : 'none',
    status: !status ? 'UN member state' : status === 'observer' ? 'UN non-member observer State' : status,
    files: files.split(','),
  };
});
