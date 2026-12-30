// Approximate centre points used to estimate where a headline is set.
// Each row: label | names to match (first is the plain name) | lat | lng | flags (c = city or region, a = frequent actor)
const rows = `
United States|US,USA,U.S.,United States,America,American,Americans,Trump|39.5|-98.4|a
United Kingdom|UK,U.K.,Britain,British,United Kingdom,England,Scotland,Wales,Northern Ireland,London,Belfast|53.5|-1.9|a
Russia|Russia,Russian,Russians,Kremlin,Putin,Moscow|56.5|41|a
China|China,Chinese,Beijing,Shanghai,Xinjiang|35|104|a
Israel|Israel,Israeli,Israelis,Tel Aviv|31.6|34.9|a
European Union|EU,European Union,Brussels|50.85|4.35|a
Vatican City|Vatican,Pope|41.9|12.45|c
Gaza|Gaza,Hamas,Rafah,Khan Younis|31.42|34.36|c
West Bank|West Bank|32|35.25|c
Lebanon|Lebanon,Lebanese,Hezbollah,Beirut|33.85|35.75|
Syria|Syria,Syrian,Syrians,Damascus,Aleppo|34.9|38.5|
Iran|Iran,Iranian,Iranians,Tehran|33|53|
Iraq|Iraq,Iraqi,Iraqis,Baghdad|33.2|43.7|
Yemen|Yemen,Yemeni,Houthi,Houthis,Sanaa,Hodeidah|15.5|47.5|
Saudi Arabia|Saudi Arabia,Saudi,Saudis,Riyadh|24.2|45|
Qatar|Qatar,Qatari,Doha|25.3|51.3|
United Arab Emirates|UAE,Dubai,Abu Dhabi,Emirati|24.3|54.4|
Oman|Oman,Omani|21.5|57|
Strait of Hormuz|Strait of Hormuz,Hormuz|26.5|56.4|c
Red Sea|Red Sea|20|38.5|c
Jordan|Jordan,Jordanian,Amman|31.2|36.6|
Turkey|Turkey,Türkiye,Turkish,Ankara,Istanbul,Erdogan|39|35|
Ukraine|Ukraine,Ukrainian,Ukrainians,Zelensky,Zelenskyy|49|32|
Kyiv, Ukraine|Kyiv,Kiev|50.45|30.52|c
Kharkiv, Ukraine|Kharkiv|49.99|36.23|c
Odesa, Ukraine|Odesa,Odessa|46.48|30.73|c
Zaporizhzhia, Ukraine|Zaporizhzhia|47.84|35.14|c
Dnipro, Ukraine|Dnipro|48.46|35.05|c
Lviv, Ukraine|Lviv|49.84|24.03|c
Jerusalem|Jerusalem|31.78|35.22|c
Black Sea|Black Sea|43.3|34|c
Baltic Sea|Baltic Sea|57.5|19.5|c
South China Sea|South China Sea|13|114|c
Taiwan Strait|Taiwan Strait|24.5|119.5|c
Crimea|Crimea|45.3|34.4|c
Belarus|Belarus,Belarusian,Minsk|53.6|28|
Poland|Poland,Polish,Warsaw|52|19.4|
Germany|Germany,German,Germans,Berlin|51.1|10.4|
Paris, France|Paris|48.86|2.35|c
France|France,French,Macron|46.6|2.4|
Spain|Spain,Spanish,Madrid,Catalonia|40.2|-3.6|
Portugal|Portugal,Portuguese,Lisbon|39.6|-8|
Italy|Italy,Italian,Italians,Rome,Sicily|42.8|12.8|
Greece|Greece,Greek,Greeks,Athens|39|22|
Cyprus|Cyprus,Cypriot|35.05|33.2|
Switzerland|Switzerland,Swiss,Crans-Montana|46.8|8.2|
Geneva, Switzerland|Geneva|46.2|6.14|c
Austria|Austria,Austrian,Vienna|47.6|14.1|
Hungary|Hungary,Hungarian,Budapest,Orban|47.1|19.4|
Czech Republic|Czech Republic,Czech,Prague|49.8|15.5|
Slovakia|Slovakia,Slovak|48.7|19.7|
Romania|Romania,Romanian,Bucharest|45.9|25|
Bulgaria|Bulgaria,Bulgarian|42.7|25.4|
Serbia|Serbia,Serbian,Serbians,Belgrade|44|20.9|
Kosovo|Kosovo|42.6|20.9|
Moldova|Moldova,Moldovan|47.2|28.5|
Netherlands|Netherlands,Dutch,Amsterdam,The Hague|52.2|5.4|
Belgium|Belgium,Belgian|50.6|4.6|
Ireland|Ireland,Irish,Dublin|53.3|-7.8|
Denmark|Denmark,Danish,Copenhagen|56|9.6|
Greenland|Greenland,Greenlandic,Nuuk|67|-45|c
Norway|Norway,Norwegian,Oslo|61.5|9|
Sweden|Sweden,Swedish,Stockholm|61|15.5|
Finland|Finland,Finnish,Helsinki|62.8|26|
Estonia|Estonia,Estonian|58.7|25.5|
Latvia|Latvia,Latvian|56.9|25|
Lithuania|Lithuania,Lithuanian|55.3|23.9|
Iceland|Iceland,Icelandic|64.9|-18.6|
Georgia|Georgia,Georgian,Tbilisi|42.1|43.5|
Armenia|Armenia,Armenian|40.2|44.8|
Azerbaijan|Azerbaijan,Azerbaijani,Baku|40.3|47.7|
Kazakhstan|Kazakhstan,Kazakh|48|67|
Afghanistan|Afghanistan,Afghan,Afghans,Taliban,Kabul|33.8|66|
Pakistan|Pakistan,Pakistani,Karachi,Islamabad,Lahore|30|69.5|
India|India,Indian,Indians,Delhi,Mumbai,Modi|22.5|79|
Kashmir|Kashmir|34.2|75.5|c
Himalayas|Himalayas,Himalayan,Himalaya|29|84|c
Nepal|Nepal,Nepali,Nepalese,Kathmandu|28.2|84|
Bangladesh|Bangladesh,Bangladeshi,Dhaka|23.8|90.3|
Sri Lanka|Sri Lanka,Sri Lankan|7.6|80.7|
Myanmar|Myanmar,Burmese,Rohingya,Yangon|21|96|
Thailand|Thailand,Thai,Bangkok|15.5|101|
Cambodia|Cambodia,Cambodian|12.6|105|
Vietnam|Vietnam,Vietnamese,Hanoi|16|107.8|
Malaysia|Malaysia,Malaysian|4|102|
Singapore|Singapore,Singaporean|1.35|103.8|
Indonesia|Indonesia,Indonesian,Jakarta,Bali|-2.5|118|
Philippines|Philippines,Philippine,Filipino,Manila|12.5|122|
Hong Kong|Hong Kong|22.3|114.2|c
Taiwan|Taiwan,Taiwanese,Taipei|23.7|121|
Mongolia|Mongolia,Mongolian|46.8|103.5|
Japan|Japan,Japanese,Tokyo|36.5|138.5|
South Korea|South Korea,South Korean,Seoul|36.4|127.9|
North Korea|North Korea,North Korean,Pyongyang|40|127|
Australia|Australia,Australian,Australians,outback,Outback,Sydney,Melbourne,Queensland|-25.5|134.5|
New Zealand|New Zealand,Auckland,Wellington|-41|173.5|
Papua New Guinea|Papua New Guinea|-6.5|144.5|
Fiji|Fiji,Fijian|-17.8|178|
Egypt|Egypt,Egyptian,Egyptians,Cairo|27|30|
Libya|Libya,Libyan|27|17.5|
Tunisia|Tunisia,Tunisian|34.2|9.5|
Algeria|Algeria,Algerian|28.5|2.6|
Morocco|Morocco,Moroccan|32|-6.3|
South Sudan|South Sudan,South Sudanese|7.3|30.3|c
Sudan|Sudan,Sudanese,Khartoum,Darfur,Port Sudan,El Fasher|15.5|30|
Ethiopia|Ethiopia,Ethiopian,Tigray,Addis Ababa|9|39.5|
Eritrea|Eritrea,Eritrean|15.3|38.8|
Somalia|Somalia,Somali,Mogadishu|4.5|45.8|
Kenya|Kenya,Kenyan,Kenyans,Nairobi|0.2|37.9|
Uganda|Uganda,Ugandan|1.3|32.4|
Rwanda|Rwanda,Rwandan|-2|29.9|
Tanzania|Tanzania,Tanzanian|-6.3|34.9|
DR Congo|DR Congo,Democratic Republic of Congo,Congolese,Goma,Kinshasa|-3|23.7|
Nigeria|Nigeria,Nigerian,Nigerians,Lagos,Abuja|9.1|8.1|
Ghana|Ghana,Ghanaian|7.9|-1.2|
Ivory Coast|Ivory Coast,Ivorian,Abidjan|7.6|-5.6|
Cameroon|Cameroon,Cameroonian|5.7|12.7|
Mali|Mali,Malian|17|-3.5|
Niger|Niger|17.4|9.4|
Burkina Faso|Burkina Faso|12.3|-1.7|
Senegal|Senegal,Senegalese|14.4|-14.5|
Chad|Chad,Chadian|15.4|18.6|
South Africa|South Africa,South African,South Africans,Johannesburg,Cape Town|-29|25|
Zimbabwe|Zimbabwe,Zimbabwean|-19|29.8|
Mozambique|Mozambique,Mozambican|-17.5|35.5|
Madagascar|Madagascar,Malagasy|-19.4|46.7|
Canada|Canada,Canadian,Canadians,Ottawa,Toronto|56|-100|
Washington DC, US|Washington,White House|38.9|-77.04|a
New York, US|New York|40.71|-74|c
California, US|California,Los Angeles,San Francisco|36.8|-119.6|c
Texas, US|Texas,Texan|31.3|-99.3|c
Florida, US|Florida,Miami|28|-81.7|c
Minnesota, US|Minnesota,Minneapolis|45|-93.3|c
Hawaii, US|Hawaii,Hawaiian|19.6|-155.5|c
Alaska, US|Alaska,Alaskan|64|-152|c
Mexico|Mexico,Mexican,Mexicans|23.6|-102.5|
Cuba|Cuba,Cuban,Cubans|21.7|-79|
Havana, Cuba|Havana|23.1|-82.4|c
Haiti|Haiti,Haitian,Port-au-Prince|19|-72.4|
Jamaica|Jamaica,Jamaican|18.1|-77.3|
Guatemala|Guatemala,Guatemalan|15.7|-90.2|
Honduras|Honduras,Honduran|14.8|-86.5|
El Salvador|El Salvador,Salvadoran|13.8|-88.9|
Panama|Panama,Panamanian|8.5|-80|
Venezuela|Venezuela,Venezuelan,Venezuelans,Caracas,Maduro|7.5|-66|
Colombia|Colombia,Colombian,Colombians,Bogota|4.3|-73.5|
Ecuador|Ecuador,Ecuadorean|-1.4|-78.5|
Peru|Peru,Peruvian,Lima|-9.5|-75|
Bolivia|Bolivia,Bolivian|-16.7|-64.7|
Brazil|Brazil,Brazilian,Brazilians,Brasilia,Rio de Janeiro|-10|-52|
Chile|Chile,Chilean,Chileans,Santiago|-33.5|-70.8|
Argentina|Argentina,Argentine,Buenos Aires|-35|-65|
Antarctica|Antarctica,Antarctic|-78|20|
Croatia|Croatia,Croatian,Zagreb|45.2|15.6|
Slovenia|Slovenia,Slovenian|46.1|14.8|
Bosnia and Herzegovina|Bosnia and Herzegovina,Bosnia,Bosnian,Sarajevo|44.2|17.8|
Montenegro|Montenegro,Montenegrin|42.8|19.3|
North Macedonia|North Macedonia|41.6|21.7|
Albania|Albania,Albanian,Albanians,Tirana|41.1|20.1|
Luxembourg|Luxembourg|49.8|6.1|
Malta|Malta,Maltese|35.9|14.4|
Kuwait|Kuwait,Kuwaiti|29.3|47.6|
Bahrain|Bahrain,Bahraini|26.05|50.55|
Uzbekistan|Uzbekistan,Uzbek,Tashkent|41.8|63.5|
Turkmenistan|Turkmenistan,Turkmen|39.1|59.4|
Kyrgyzstan|Kyrgyzstan,Kyrgyz,Bishkek|41.5|74.6|
Tajikistan|Tajikistan,Tajik|38.6|71|
Bhutan|Bhutan,Bhutanese|27.4|90.4|
Maldives|Maldives,Maldivian|3.7|73.2|
Laos|Laos,Laotian|18.5|103.8|
Brunei|Brunei|4.5|114.6|
Timor-Leste|Timor-Leste,East Timor|-8.8|125.8|
Solomon Islands|Solomon Islands|-9.2|160|
Vanuatu|Vanuatu|-16.2|167.5|
Samoa|Samoa,Samoan|-13.7|-172.4|
Tonga|Tonga,Tongan|-21.2|-175.2|
Angola|Angola,Angolan,Luanda|-12.3|17.5|
Zambia|Zambia,Zambian,Lusaka|-13.5|27.8|
Botswana|Botswana|-22.2|23.8|
Namibia|Namibia,Namibian|-22.1|17.2|
Malawi|Malawi,Malawian|-13.2|34.3|
Burundi|Burundi,Burundian|-3.4|29.9|
Central African Republic|Central African Republic,Bangui|6.6|20.9|
Gabon|Gabon,Gabonese|-0.6|11.8|
Equatorial Guinea|Equatorial Guinea|1.6|10.3|
Togo|Togo,Togolese|8.6|0.9|
Benin|Benin,Beninese|9.6|2.3|
Guinea|Guinea,Guinean,Conakry|10.4|-10.9|
Guinea-Bissau|Guinea-Bissau|12|-15|
Sierra Leone|Sierra Leone,Sierra Leonean|8.6|-11.8|
Liberia|Liberia,Liberian,Monrovia|6.5|-9.3|
Gambia|Gambia,Gambian|13.4|-15.4|
Mauritania|Mauritania,Mauritanian|20.3|-10.3|
Djibouti|Djibouti|11.7|42.6|
Lesotho|Lesotho|-29.6|28.2|
Eswatini|Eswatini|-26.6|31.5|
Mauritius|Mauritius,Mauritian|-20.3|57.6|
Seychelles|Seychelles|-4.7|55.5|
Nicaragua|Nicaragua,Nicaraguan,Managua|12.9|-85|
Costa Rica|Costa Rica,Costa Rican|9.9|-84.2|
Dominican Republic|Dominican Republic,Santo Domingo|18.9|-70.5|
Puerto Rico, US|Puerto Rico,Puerto Rican|18.2|-66.4|c
Trinidad and Tobago|Trinidad and Tobago,Trinidad|10.5|-61.3|
Bahamas|Bahamas,Bahamian|24.7|-77.8|
Barbados|Barbados|13.2|-59.55|
Belize|Belize,Belizean|17.2|-88.7|
Guyana|Guyana,Guyanese|4.8|-58.9|
Suriname|Suriname,Surinamese|4.1|-55.9|
Paraguay|Paraguay,Paraguayan|-23.2|-58.4|
Uruguay|Uruguay,Uruguayan,Montevideo|-32.8|-56|
Saint Kitts and Nevis|Saint Kitts and Nevis,St Kitts and Nevis,Nevis|17.3|-62.7|`;

/** Spanish names by label, used only for Spanish text. A lower-case word is a nationality. */
const spanish = `
United States|Estados Unidos,EE.UU.,EE. UU.,EEUU,estadounidense,estadounidenses,norteamericano,norteamericana
United Kingdom|Reino Unido,Gran Bretaña,Inglaterra,Escocia,Gales,Irlanda del Norte,Londres,británico,británica,británicos
Russia|Rusia,Moscú,ruso,rusa,rusos,rusas
China|Pekín,chino,china,chinos,chinas
Israel|israelí,israelíes
European Union|Unión Europea,UE,Bruselas
Vatican City|Vaticano,Papa
Gaza|Hamás,Franja de Gaza
West Bank|Cisjordania
Lebanon|Líbano,Hezbolá,libanés,libanesa
Syria|Siria,Damasco,sirio,siria,sirios
Iran|Irán,Teherán,iraní,iraníes
Iraq|Irak,iraquí,iraquíes
Yemen|Yemen,hutí,hutíes,yemení
Saudi Arabia|Arabia Saudí,Arabia Saudita,saudí,saudita
Qatar|Catar,catarí
United Arab Emirates|Emiratos Árabes Unidos
Strait of Hormuz|Estrecho de Ormuz,estrecho de Ormuz,Ormuz
Red Sea|Mar Rojo,mar Rojo
Black Sea|Mar Negro,mar Negro
Jordan|Jordania,jordano,jordana
Turkey|Turquía,Estambul,turco,turca,turcos
Ukraine|Ucrania,ucraniano,ucraniana,ucranianos
Kyiv, Ukraine|Kiev
Kharkiv, Ukraine|Járkov
Odesa, Ukraine|Odesa
Zaporizhzhia, Ukraine|Zaporiyia
Lviv, Ukraine|Leópolis
Jerusalem|Jerusalén
Belarus|Bielorrusia
Poland|Polonia,Varsovia,polaco,polaca
Germany|Alemania,Berlín,alemán,alemana,alemanes
Paris, France|París
France|Francia,francés,francesa,franceses
Spain|España,Cataluña,Barcelona,español,española,españoles
Italy|Italia,Roma,italiano,italiana,italianos
Greece|Grecia,Atenas,griego,griega
Switzerland|Suiza,suizo,suiza
Netherlands|Países Bajos,neerlandés
Belgium|Bélgica
Hungary|Hungría
Ireland|Irlanda
Denmark|Dinamarca
Greenland|Groenlandia
Norway|Noruega
Sweden|Suecia
Finland|Finlandia
Afghanistan|Afganistán,afgano,afgana,talibanes
Pakistan|Pakistán,pakistaní
India|Nueva Delhi,Bombay,indio,india
Kashmir|Cachemira
Myanmar|Birmania
Thailand|Tailandia
Philippines|Filipinas,filipino,filipina
Taiwan|Taiwán,Taipéi
Japan|Japón,Tokio,japonés,japonesa
South Korea|Corea del Sur,Seúl,surcoreano,surcoreana
North Korea|Corea del Norte,norcoreano,norcoreana
New Zealand|Nueva Zelanda
Egypt|Egipto,El Cairo,egipcio,egipcia
Libya|Libia
Tunisia|Túnez
Algeria|Argelia
Morocco|Marruecos,marroquí,marroquíes
Sudan|Sudán,Jartum,sudanés
South Sudan|Sudán del Sur
Ethiopia|Etiopía
Kenya|Kenia
DR Congo|República Democrática del Congo
Niger|Níger
Cameroon|Camerún
South Africa|Sudáfrica,sudafricano,sudafricana
Canada|Canadá,canadiense
Washington DC, US|Casa Blanca
New York, US|Nueva York
California, US|Los Ángeles
Mexico|México,Ciudad de México,mexicano,mexicana,mexicanos
Cuba|cubano,cubana,cubanos,cubanas
Havana, Cuba|La Habana,Habana
Haiti|Haití,haitiano,haitiana,haitianos
Dominican Republic|República Dominicana,dominicano,dominicana
Guatemala|guatemalteco,guatemalteca
Honduras|hondureño,hondureña
El Salvador|salvadoreño,salvadoreña
Nicaragua|nicaragüense,nicaragüenses
Panama|Panamá,panameño,panameña
Venezuela|venezolano,venezolana,venezolanos
Colombia|Bogotá,colombiano,colombiana,colombianos
Ecuador|Quito,Guayaquil,ecuatoriano,ecuatoriana
Peru|Perú,peruano,peruana,peruanos
Bolivia|La Paz,boliviano,boliviana
Brazil|Brasil,Río de Janeiro,brasileño,brasileña
Chile|chileno,chilena,chilenos
Argentina|argentino,argentina,argentinos
Uruguay|uruguayo,uruguaya
Paraguay|Asunción,paraguayo,paraguaya`;
const spanishNames = new Map(spanish.trim().split('\n').map((row) => { const [label, names] = row.split('|'); return [label, names.split(',')]; }));

export const places = rows.trim().split('\n').map((row) => {
  const [label, names, lat, lng, flag] = row.split('|');
  return { label, names: names.split(','), es: spanishNames.get(label) ?? [], lat: Number(lat), lng: Number(lng), city: flag === 'c', actor: flag === 'a' };
});
