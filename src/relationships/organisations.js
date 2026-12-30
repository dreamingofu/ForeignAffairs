// Members of regional and political organisations, copied from the page named in `source`.
// The archived Factbook also lists memberships, but several are out of date (it still has the United Kingdom in the
// EU and Russia in the Council of Europe), so these lists replace it. Shared membership is not a bilateral tie.
export const CHECKED = '2026-12-29';

const org = (id, short, name, what, publisher, url, members, note) => ({ id, short, name, what, source: { publisher, url }, members: members.trim().split(/\s+/), note });

export const organisations = [
  org('nato', 'NATO', 'North Atlantic Treaty Organization', 'A defence treaty. Its Article 5 treats an attack on one member as an attack on all.', 'NATO', 'https://www.nato.int/en/about-us/organization/nato-member-countries',
    'albania belgium bulgaria canada croatia czechia denmark estonia finland france germany greece hungary iceland italy latvia lithuania luxembourg montenegro netherlands north-macedonia norway poland portugal romania slovakia slovenia spain sweden turkiye united-kingdom united-states'),
  org('eu', 'EU', 'European Union', 'A political and economic union with shared laws and a single market.', 'European Union', 'https://european-union.europa.eu/principles-countries-history/eu-countries_en',
    'austria belgium bulgaria croatia cyprus czechia denmark estonia finland france germany greece hungary ireland italy latvia lithuania luxembourg malta netherlands poland portugal romania slovakia slovenia spain sweden'),
  org('coe', 'Council of Europe', 'Council of Europe', 'A human rights and rule of law body, separate from the EU.', 'Ministry of Foreign Affairs of Türkiye', 'https://www.mfa.gov.tr/council-of-europe.en.mfa',
    'albania andorra armenia austria azerbaijan belgium bosnia-and-herzegovina bulgaria croatia cyprus czechia denmark estonia finland france georgia germany greece hungary iceland ireland italy latvia liechtenstein lithuania luxembourg malta moldova monaco montenegro netherlands north-macedonia norway poland portugal romania san-marino serbia slovakia slovenia spain sweden switzerland turkiye ukraine united-kingdom'),
  org('csto', 'CSTO', 'Collective Security Treaty Organization', 'A defence treaty led by Russia.', 'CSTO', 'https://en.odkb-csto.org/countries/',
    'armenia belarus kazakhstan kyrgyzstan russia tajikistan', 'A listing does not show how active a member is.'),
  org('eaeu', 'Eurasian Economic Union', 'Eurasian Economic Union', 'A customs union and common market.', 'Eurasian Economic Union', 'http://www.eaeunion.org/?lang=en#about-countries',
    'armenia belarus kazakhstan kyrgyzstan russia'),
  org('sco', 'SCO', 'Shanghai Cooperation Organisation', 'A forum for security, political and economic cooperation. It has no mutual defence promise.', 'SCO', 'https://eng.sectsco.org/20170109/192193.html',
    'belarus china india iran kazakhstan kyrgyzstan pakistan russia tajikistan uzbekistan'),
  org('brics', 'BRICS', 'BRICS', 'A forum of large emerging economies, without a founding treaty.', 'BRICS India 2026', 'https://www.brics2026.gov.in/about-us/',
    'brazil china egypt ethiopia india indonesia iran russia saudi-arabia south-africa united-arab-emirates', 'The official list includes Saudi Arabia. Some reports question whether it has formally joined.'),
  org('asean', 'ASEAN', 'Association of Southeast Asian Nations', 'A regional body for trade, politics and security talks.', 'Ministry of Foreign Affairs of Türkiye', 'https://www.mfa.gov.tr/asean.en.mfa',
    'brunei cambodia indonesia laos malaysia myanmar philippines singapore thailand timor-leste vietnam'),
  org('au', 'African Union', 'African Union', 'The continental body for Africa.', 'African Union', 'https://au.int/en/member_states/countryprofiles2',
    'algeria angola benin botswana burkina-faso burundi cabo-verde cameroon central-african-republic chad comoros cote-divoire democratic-republic-of-the-congo djibouti egypt equatorial-guinea eritrea eswatini ethiopia gabon gambia ghana guinea guinea-bissau kenya lesotho liberia libya madagascar malawi mali mauritania mauritius morocco mozambique namibia niger nigeria republic-of-the-congo rwanda sao-tome-and-principe senegal seychelles sierra-leone somalia south-africa south-sudan sudan tanzania togo tunisia uganda western-sahara zambia zimbabwe', 'The list includes members that may be suspended from its meetings.'),
  org('ecowas', 'ECOWAS', 'Economic Community of West African States', 'A West African economic and political community.', 'ECOWAS', 'https://www.ecowas.int/member-states/',
    'benin cabo-verde cote-divoire gambia ghana guinea guinea-bissau liberia nigeria senegal sierra-leone togo'),
  org('sadc', 'SADC', 'Southern African Development Community', 'A Southern African development and trade community.', 'SADC', 'https://www.sadc.int/member-states',
    'angola botswana comoros democratic-republic-of-the-congo eswatini lesotho madagascar malawi mauritius mozambique namibia seychelles south-africa tanzania zambia zimbabwe'),
  org('eac', 'East African Community', 'East African Community', 'A customs union and common market in East Africa.', 'East African Community', 'https://www.eac.int/overview-of-eac',
    'burundi democratic-republic-of-the-congo kenya rwanda somalia south-sudan tanzania uganda'),
  org('las', 'Arab League', 'League of Arab States', 'A political body of Arabic-speaking states.', 'League of Arab States', 'http://www.lasportal.org/en/aboutlas/Pages/CountryData.aspx',
    'algeria bahrain comoros djibouti egypt iraq jordan kuwait lebanon libya mauritania morocco oman palestine qatar saudi-arabia somalia sudan syria tunisia united-arab-emirates yemen'),
  org('gcc', 'GCC', 'Gulf Cooperation Council', 'A political and economic union of six Gulf monarchies.', 'European External Action Service', 'https://www.eeas.europa.eu/eeas/gulf-cooperation-council-gcc-and-eu_en',
    'bahrain kuwait oman qatar saudi-arabia united-arab-emirates'),
  org('caricom', 'CARICOM', 'Caribbean Community', 'A Caribbean common market and political community.', 'CARICOM', 'https://caricom.org/member-states-and-associate-members/',
    'antigua-and-barbuda bahamas barbados belize dominica grenada guyana haiti jamaica saint-kitts-and-nevis saint-lucia saint-vincent-and-the-grenadines suriname trinidad-and-tobago', 'Montserrat, a UK territory, is also a member.'),
  org('sica', 'SICA', 'Central American Integration System', 'A body for Central American political and economic integration.', 'Ministry of Foreign Affairs of Türkiye', 'https://www.mfa.gov.tr/sica.en.mfa',
    'belize costa-rica dominican-republic el-salvador guatemala honduras nicaragua panama'),
  org('mercosur', 'Mercosur', 'Southern Common Market', 'A South American customs union.', 'Ministry of Foreign Affairs of Türkiye', 'https://www.mfa.gov.tr/mercosur.en.mfa',
    'argentina bolivia brazil paraguay uruguay', 'Venezuela’s membership has been suspended since 2016.'),
  org('usmca', 'USMCA', 'United States–Mexico–Canada Agreement', 'A trade agreement in force since 1 July 2020.', 'US Trade Representative', 'https://ustr.gov/trade-agreements/free-trade-agreements/united-states-mexico-canada-agreement',
    'canada mexico united-states'),
  org('pif', 'Pacific Islands Forum', 'Pacific Islands Forum', 'The main political body of the Pacific islands.', 'Pacific Islands Forum', 'https://forumsec.org/pacific-islands-forum',
    'australia cook-islands fiji kiribati marshall-islands micronesia nauru new-zealand niue palau papua-new-guinea samoa solomon-islands tonga tuvalu vanuatu', 'French Polynesia and New Caledonia are also members.'),
];
