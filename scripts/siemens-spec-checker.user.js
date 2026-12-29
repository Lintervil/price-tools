// ==UserScript==
// @name         Siemens: сверка характеристик (siemens-centre ↔ BSH)
// @namespace    siemens.centre.spec-checker
// @version      1.4.4
// @description  Сверка siemens-centre.ru с siemens-home.bsh-group.com: все локали (где найдено / где нет), переключение источника, перевод оф. значений, вердикт «почему», подсветка каждой ячейки, CSV. Навигация по моделям и характеристикам, сворачивание отчёта.
// @author       internal
// @match        https://siemens-centre.ru/*
// @match        https://www.siemens-centre.ru/*
// @connect      www.siemens-home.bsh-group.com
// @connect      siemens-home.bsh-group.com
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @run-at       document-idle
// ==/UserScript==
(function () {
'use strict';

const VER = '1.4.4';
const OFF = 'https://www.siemens-home.bsh-group.com';
const FETCH_MS = 22000, OVERALL_MS = 180000, CACHE_TTL = 24 * 3600 * 1000, BATCH = 4;

const LOCALES = [
  { c: 'de', langs: ['de'], tag: 'DE' }, { c: 'pl', langs: ['pl'], tag: 'PL' },
  { c: 'nl', langs: ['nl'], tag: 'NL' }, { c: 'fr', langs: ['fr'], tag: 'FR' },
  { c: 'uk', langs: ['en'], tag: 'UK' }, { c: 'cz', langs: ['cs'], tag: 'CZ' },
  { c: 'sk', langs: ['sk'], tag: 'SK' }, { c: 'hu', langs: ['hu'], tag: 'HU' },
  { c: 'ro', langs: ['ro'], tag: 'RO' }, { c: 'bg', langs: ['bg'], tag: 'BG' },
  { c: 'hr', langs: ['hr'], tag: 'HR' }, { c: 'si', langs: ['sl'], tag: 'SI' },
  { c: 'lt', langs: ['lt'], tag: 'LT' }, { c: 'lv', langs: ['lv'], tag: 'LV' },
  { c: 'ee', langs: ['et'], tag: 'EE' }, { c: 'es', langs: ['es'], tag: 'ES' },
  { c: 'it', langs: ['it'], tag: 'IT' }, { c: 'pt', langs: ['pt'], tag: 'PT' },
  { c: 'gr', langs: ['el'], tag: 'GR' }, { c: 'se', langs: ['sv'], tag: 'SE' },
  { c: 'dk', langs: ['da'], tag: 'DK' }, { c: 'no', langs: ['no'], tag: 'NO' },
  { c: 'fi', langs: ['fi'], tag: 'FI' }, { c: 'ie', langs: ['en'], tag: 'IE' },
  { c: 'at', langs: ['de'], tag: 'AT' }, { c: 'ch', langs: ['de', 'fr'], tag: 'CH' },
  { c: 'be', langs: ['nl', 'fr'], tag: 'BE' }, { c: 'lu', langs: ['fr', 'de'], tag: 'LU' },
  { c: 'tr', langs: ['tr'], tag: 'TR' }, { c: 'ua', langs: ['uk', 'ru'], tag: 'UA' }
];
let probeAll = GM_getValue('sc_probeall', true);

/* ============================ ПЕРЕВОД ============================ */
const TR = {
  'ja': 'есть', 'nein': 'нет', 'tak': 'есть', 'nie': 'нет', 'nee': 'нет', 'ano': 'есть', 'ne': 'нет',
  'sim': 'есть', 'nao': 'нет', 'yes': 'есть', 'no': 'нет', 'n/a': 'не применимо',
  'nicht zutreffend': 'не применимо', 'nie dotyczy': 'не относится', 'neplati': 'не применимо',
  'nao disponivel': 'недоступно', 'general.n_a': 'не применимо', 'brak': 'нет', 'indisponivel': 'недоступно',
  'schwarz': 'чёрный', 'weiss': 'белый', 'edelstahl': 'нержавеющая сталь',
  'gebuersteter stahl': 'шлифованная сталь', 'gebuersteter': 'шлифованная', 'gebürsteter stahl': 'шлифованная сталь',
  'inox': 'нержавеющая сталь', 'stalowy': 'стальной', 'stal szlachetna': 'нержавеющая сталь',
  'stal szczotkowana': 'шлифованная сталь', 'zwart': 'чёрный', 'wit': 'белый', 'roestvrij staal': 'нержавеющая сталь',
  'cerna': 'чёрная', 'bila': 'белая', 'nerez': 'нержавеющая сталь', 'preto': 'чёрный', 'branco': 'белый',
  'black': 'чёрный', 'white': 'белый', 'stainless steel': 'нержавеющая сталь', 'brushed steel': 'шлифованная сталь',
  'sapphire black metallic': 'сапфирово-чёрный металлик', 'geborsteld staal': 'шлифованная сталь',
  'brousena ocel': 'шлифованная сталь', 'broušená ocel': 'шлифованная сталь', 'metalicka safirove cerna': 'сапфирово-чёрный металлик',
  'glaskeramik': 'стеклокерамика', 'keramik': 'керамика', 'ceramika': 'керамика', 'sklokeramika': 'стеклокерамика',
  'ceramica': 'керамика', 'ceramic': 'керамика', 'glaskeramisch': 'стеклокерамика', 'ceramiczny': 'керамический',
  'keramiek': 'керамика', 'keramika': 'керамика', 'cerâmica': 'керамика', 'edelstahl mit polinox-boden': 'нерж. сталь с дном Polinox',
  'stal szlachetna z dnem polinox': 'нерж. сталь с дном Polinox', 'polinox': 'Polinox',
  'warmepumpen-trockner': 'сушилка с тепловым насосом', 'wärmepumpen-trockner': 'сушилка с тепловым насосом',
  'pompa ciepla': 'тепловой насос', 'pompa ciepła': 'тепловой насос', 'zeolith-trocknung': 'цеолитная сушка',
  'turbosuszenie zeolith': 'цеолитная сушка', 'zeolith': 'цеолит', 'zeolith®': 'цеолит', 'warmetauscher': 'теплообменник',
  'wärmetauscher': 'теплообменник', 'wymiennik ciepla': 'теплообменник', 'wymiennik ciepła': 'теплообменник',
  'warmtewisselaar': 'теплообменник', 'vymenik tepla': 'теплообменник', 'výměník tepla': 'теплообменник',
  'autoopen dry': 'автооткрывание двери',
  'baumwolle': 'хлопок', 'bawelna': 'хлопок', 'bawełna': 'хлопок', 'katoen': 'хлопок', 'bavlna': 'хлопок', 'algodao': 'хлопок', 'algodão': 'хлопок', 'cotton': 'хлопок',
  'synthetik': 'синтетика', 'syntetyki': 'синтетика', 'synthetisch': 'синтетика', 'syntetika': 'синтетика', 'sinteticos': 'синтетика', 'sintéticos': 'синтетика', 'synthetics': 'синтетика',
  'mix': 'смешанное', 'mieszane': 'смешанное', 'gemengd': 'смешанное', 'smisene': 'смешанное', 'smíšené': 'смешанное', 'mistura': 'смешанное', 'mixed': 'смешанное',
  'blusen/hemden': 'рубашки/блузки', 'koszule/bluzki': 'рубашки/блузки', 'koszule/business': 'рубашки/бизнес', 'hemden/blusen': 'рубашки/блузки',
  'overhemden': 'рубашки', 'kosile': 'рубашки', 'košile': 'рубашки', 'camisas': 'рубашки', 'shirts': 'рубашки', 'bluzki': 'блузки',
  'super 40': 'супер 40', 'schnellprogramm 40min': 'быстрая 40 мин', 'szybki program (40 min)': 'быстрая 40 мин', 'super40': 'супер 40',
  'kopfkissen': 'подушки', 'daunen': 'пух', 'odziez puchowa': 'пуховая одежда', 'odzież puchowa': 'пуховая одежда', 'pierza lub puchu': 'перо/пух', 'pillow': 'подушки', 'down': 'пух',
  'dessous': 'тонкое бельё', 'delikatne': 'деликатное', 'fijn wasgoed': 'тонкое бельё', 'jemne': 'деликатное', 'jemné': 'деликатное', 'lingerie': 'тонкое бельё', 'delicates': 'тонкое бельё',
  'outdoor': 'верхняя одежда', 'outdoorbekleidung': 'верхняя одежда', 'odziez outdoor': 'верхняя одежда', 'odzież outdoor': 'верхняя одежда', 'tekstyliow typu outdoor': 'верхняя одежда', 'tekstyliów typu outdoor': 'верхняя одежда',
  'hygiene': 'гигиена', 'hygieniczny': 'гигиена', 'hygieneplus': 'гигиена+', 'hygiëne': 'гигиена', 'hygiena': 'гигиена', 'higiene': 'гигиена', 'hygienic': 'гигиена',
  'sport': 'спорт', 'sportbekleidung': 'спортивная одежда', 'sportowy': 'спорт', 'ubran sportowych': 'спортивная одежда', 'ubrań sportowych': 'спортивная одежда',
  'handtucher': 'полотенца', 'handtücher': 'полотенца', 'reczniki': 'полотенца', 'ręczniki': 'полотенца', 'handdoeken': 'полотенца', 'rucniky': 'полотенца', 'ručníky': 'полотенца', 'toalhas': 'полотенца', 'towels': 'полотенца',
  'wolle': 'шерсть', 'welna': 'шерсть', 'wełna': 'шерсть', 'wol': 'шерсть', 'vlna': 'шерсть', 'la': 'шерсть', 'lã': 'шерсть', 'wool': 'шерсть',
  'welna w koszu': 'шерсть в корзине', 'wełna w koszu': 'шерсть в корзине', 'wolle finish': 'шерсть (финиш)',
  'zeitprogramm warm': 'по времени (тёплая)', 'program czasowy cieply': 'по времени (тёплая)', 'program czasowy ciepły': 'по времени (тёплая)',
  'zeitprogramm kalt': 'по времени (холодная)', 'sheets': 'простыни', 'baumwolle eco': 'хлопок эко', 'eco': 'Эко', 'economy': 'Эко',
  'autrodry': 'автосушка', 'autodry': 'автосушка', 'smart dry': 'умная сушка', 'intelligentdry': 'умная сушка',
  'selfcleaning condenser': 'самоочистка конденсатора', 'selbstreinigender kondensator': 'самоочищающийся конденсатор',
  'automatyczne czyszczenie wymiennika ciepla selfcleaning condenser': 'самоочистка теплообменника',
  'nachlegefunktion': 'дозагрузка', 'opcja dolozenia lub wyjecia prania w trakcie trwania cyklu': 'дозагрузка',
  'startzeitvorwahl': 'отсрочка старта', 'funkcja umozliwiajaca opoznienie zakonczenia programu': 'отсрочка завершения',
  'anti-vibration-seitenwande': 'антивибрационные стенки', 'anti-vibration-seitenwände': 'антивибрационные стенки', 'boczne panele tlumiace wibracje': 'антивибрационные панели',
  'innenbeleuchtung': 'подсветка барабана', 'oswietlenie wnetrza': 'подсветка барабана', 'oświetlenie wnętrza': 'подсветка барабана', 'binnenverlichting': 'подсветка', 'vnitrni osvetleni': 'подсветка', 'iluminacao no interior': 'подсветка',
  'verflusungsanzeige': 'индикатор ворса', 'wskaznik koniecznosci wyczyszczenia filtra': 'индикатор чистки фильтра',
  'kontrollanzeige "behalter entleeren"': 'индикатор опорожнения бака', 'sygnalizator pelnego zbiornika na skropliny': 'индикатор полного бака',
  'ablauf-schlauch fur kondenswasser': 'сливной шланг конденсата', 'ablauf-schlauch für kondenswasser': 'сливной шланг конденсата', 'waz odpływowy': 'сливной шланг', 'wąż odpływowy': 'сливной шланг',
  'wolle-/schuhkorb': 'корзина для шерсти/обуви', 'kosz do suszenia welny lub butow': 'корзина для шерсти/обуви', 'kosz do suszenia wełny lub butów': 'корзина для шерсти/обуви',
  'reversierfunktion': 'реверс барабана', 'opcja zmiany kierunku obrotow bebna': 'реверс барабана',
  'schongang': 'деликатный ход', 'schon': 'деликатный', 'program delikatny': 'деликатная программа', 'opcja delikatnego suszenia': 'деликатная сушка',
  'trocknungszeitwahl': 'выбор времени сушки', 'wybor czasu suszenia': 'выбор времени сушки', 'wybór czasu suszenia': 'выбор времени сушки',
  'turanschlag': 'навеска двери', 'türanschlag': 'навеска двери', 'otwieranie drzwi': 'открывание двери', 'rechts wechselbar': 'справа, перенавешиваемая', 'prawostronnie': 'справа',
  'programmablaufanzeige': 'индикация хода программы', 'wskaznik postepu': 'индикатор хода', 'wskaźnik postępu': 'индикатор хода',
  'led-display': 'LED-дисплей', 'na wyswietlaczu led': 'на LED-дисплее', 'na wyświetlaczu LED': 'на LED-дисплее',
  'bedienelemente': 'элементы управления', 'elementy obslugi': 'элементы управления', 'elementy obsługi': 'элементы управления',
  'drehkontrolle': 'поворотный регулятор', 'przelacznik obrotowy': 'поворотный переключатель', 'przełącznik obrotowy': 'поворотный переключатель',
  'touch-steuerung': 'сенсорное управление', 'sterowanie dotykowe': 'сенсорное управление', 'per app': 'через приложение', 'przez aplikacje': 'через приложение', 'przez aplikację': 'через приложение',
  'vernetzte hausgerate mit home connect': 'Home Connect', 'urzadzenia smart z home connect': 'Home Connect', 'urządzenia smart z Home Connect': 'Home Connect',
  'home connect': 'Home Connect', 'kombinierbar als wasch-trocken-saule (mit verbindungssatz)': 'установка в колонну', 'mozliwosc postawienia na pralce z wykorzystaniem lacznika': 'установка в колонну',
  'extrem leise': 'сверхтихая', 'wyjatkowo ciche': 'сверхтихая', 'wyjątkowo ciche': 'сверхтихая',
  'ober-/unterhitze': 'верхний/нижний жар', 'grzanie gorne/dolne': 'верхний/нижний жар', 'grzanie górne/dolne': 'верхний/нижний жар',
  'boven- en onderwarmte': 'верхний/нижний жар', 'standardni ohrev': 'обычный нагрев', 'standardní ohřev': 'обычный нагрев',
  'calor superior/inferior': 'верхний/нижний жар', 'conventional heat': 'обычный нагрев', 'konvenčni ohrev': 'обычный нагрев',
  'heissluft': 'горячий воздух', 'heißluft': 'горячий воздух', 'termoobieg': 'конвекция', 'hetelucht': 'конвекция', 'horky vzduch': 'горячий воздух', 'horký vzduch': 'горячий воздух', 'ar quente': 'конвекция', 'hot air': 'конвекция', 'hotair': 'конвекция',
  '4d heissluft': '4D горячий воздух', '4d heißluft': '4D горячий воздух', 'termoobieg 4d': '4D конвекция', '4d-hetelucht': '4D конвекция', '4d horky vzduch': '4D гор. воздух', '4d horký vzduch': '4D гор. воздух', 'ar quente 4d': '4D конвекция', '4d hot air': '4D конвекция',
  'grossflachengrill': 'гриль большой площади', 'großflächengrill': 'гриль большой площади', 'grill o duzej powierzchni': 'гриль большой площади', 'grill o dużej powierzchni': 'гриль большой площади',
  'grootvlakgrill': 'гриль большой площади', 'velkoplosny gril': 'гриль большой площади', 'velkoplošný gril': 'гриль большой площади', 'grelhar (grande superficie)': 'гриль большой площади', 'grelhar (grande superfície)': 'гриль большой площади', 'full width grill': 'гриль большой площади',
  'kleinflachengrill': 'гриль малой площади', 'kleinflächengrill': 'гриль малой площади', 'grill o malej powierzchni': 'гриль малой площади', 'grill o małej powierzchni': 'гриль малой площади',
  'kleinvlakgrill': 'гриль малой площади', 'maloplosny gril': 'гриль малой площади', 'maloplošný gril': 'гриль малой площади', 'grelhar (pequena superficie)': 'гриль малой площади', 'grelhar (pequena superfície)': 'гриль малой площади', 'half width grill': 'гриль малой площади',
  'umluitgrill': 'гриль с конвекцией', 'umluftgrill': 'гриль с конвекцией', 'grill z obiegiem powietrza': 'гриль с конвекцией', 'circulatiegrill': 'гриль с конвекцией', 'horky vzduch s grilem': 'гриль с конвекцией', 'horký vzduch s grilem': 'гриль с конвекцией', 'grelhar com ar quente': 'гриль с конвекцией', 'hot air grilling': 'гриль с конвекцией',
  'pizzastufe': 'режим пиццы', 'ustawienie pizza': 'режим пиццы', 'pizzastand': 'режим пиццы', 'nastaveni pizza': 'режим пиццы', 'nastavení pizza': 'режим пиццы', 'modo pizza': 'режим пиццы', 'pizza setting': 'режим пиццы', 'funkcja pizza': 'режим пиццы',
  'sanftgaren': 'бережное тушение', 'pieczenie w niskiej temperaturze': 'бережное тушение', 'langzaam garen': 'бережное тушение', 'vareni pri nizke teplote': 'бережное тушение', 'vaření při nízké teplotě': 'бережное тушение', 'estufar lentamente': 'бережное тушение', 'low temperature cooking': 'бережное тушение',
  'coolstart': 'холодный старт', 'unterhitze': 'нижний жар', 'dolne grzanie': 'нижний жар', 'onderwarmte': 'нижний жар', 'dolni ohrev': 'нижний жар', 'dolní ohřev': 'нижний жар', 'calor inferior': 'нижний жар', 'bottom heat': 'нижний жар',
  'vorwarmen': 'подогрев', 'vorwärmen': 'подогрев', 'wstepne nagrzewanie': 'подогрев', 'wstępne nagrzewanie': 'подогрев', 'voorverwarmen': 'подогрев', 'predehrivani': 'подогрев', 'předehřívání': 'подогрев', 'pre-aquecimento': 'подогрев', 'pré-aquecimento': 'подогрев', 'pre-heating': 'подогрев', 'preheating': 'подогрев',
  'warmhalten': 'поддержание тепла', 'podtrzymywanie ciepla': 'поддержание тепла', 'podtrzymywanie ciepła': 'поддержание тепла', 'warmhouden': 'поддержание тепла', 'udrzovani tepla': 'поддержание тепла', 'udržování tepla': 'поддержание тепла', 'manter quente': 'поддержание тепла', 'warming': 'поддержание тепла',
  'air fry': 'аэрофритюр', 'airfry': 'аэрофритюр', 'air-fry-funktion': 'аэрофритюр', 'funkcja air fry': 'аэрофритюр', 'air fry-functie': 'аэрофритюр', 'funkce air fry': 'аэрофритюр', 'modo airfry': 'аэрофритюр',
  'mikrowelle': 'микроволны', 'mikrofale': 'микроволны', 'magnetron': 'микроволны', 'mikrovlnny ohrev': 'микроволны', 'mikrovlnný ohřev': 'микроволны', 'micro-ondas': 'микроволны', 'microwave': 'микроволны',
  'quarzgrill': 'кварцевый гриль', 'grill kwarcowy': 'кварцевый гриль', 'kremenny gril': 'кварцевый гриль', 'křemenný gril': 'кварцевый гриль', 'grelhador quartz': 'кварцевый гриль',
  'heissluft sanft': 'горячий воздух деликатный', 'heißluft sanft': 'горячий воздух деликатный', 'gorace powietrze delikatne': 'горячий воздух деликатный', 'gorące powietrze delikatne': 'горячий воздух деликатный', 'milde hetelucht': 'горячий воздух деликатный', 'horky vzduch jemny': 'горячий воздух деликатный', 'horký vzduch jemný': 'горячий воздух деликатный', 'ar quente suave': 'горячий воздух деликатный', 'hotair gentle': 'горячий воздух деликатный',
  'ober-/unterhitze sanft': 'верх/низ деликатный', 'delikatne grzanie gorne/dolne': 'верх/низ деликатный', 'boven- en onderwarmte zacht': 'верх/низ деликатный', 'konvenčni ohrev jemny': 'верх/низ деликатный', 'calor suave convencional': 'верх/низ деликатный', 'conventional heat gentle': 'верх/низ деликатный',
  'auftauen': 'размораживание', 'rozmrazanie za pomoca pary': 'размораживание паром', 'ontdooien met stoom': 'размораживание паром', 'rozmrazovani': 'размораживание', 'descongelar': 'размораживание', 'defrost': 'размораживание',
  'regenerieren': 'регенерация', 'regeneracja z zastosowaniem pary': 'регенерация паром', 'regenereren met stoom': 'регенерация паром', 'ohrivani pokrmu': 'регенерация', 'ohřívání pokrmů': 'регенерация', 'regeneracao': 'регенерация', 'regeneration': 'регенерация',
  'pyrolytisch': 'пиролитическая', 'piroliza': 'пиролиз', 'pyrolytisch+hydrolytisch': 'пиролитическая + гидролитическая', 'piroliza + hydroliza': 'пиролиз + гидролиз',
  'hydrolytisch': 'гидролитическая', 'hydroliza': 'гидролиз', 'hydrolyticky': 'гидролитический', 'hydrolytický': 'гидролитический', 'hidrolitico': 'гидролитический', 'hidrolítico': 'гидролитический', 'hydrolytic': 'гидролитическая',
  'beschichtete ruckwand': 'каталитическая задняя стенка', 'beschichtete rückwand': 'каталитическая задняя стенка', 'coated backwall': 'каталитическая задняя стенка', 'powlekana tylna scianka': 'каталитическая задняя стенка', 'powlekana tylna ścianka': 'каталитическая задняя стенка',
  'ecoclean plus': 'ecoClean Plus', 'activeclean': 'activeClean (пиролиз)', 'activeclean®': 'activeClean (пиролиз)', 'humidclean': 'humidClean (гидролиз)', 'humidclean plus': 'humidClean Plus', 'steam clean': 'паровая очистка', 'steamclean': 'паровая очистка', 'limpeza a vapor': 'паровая очистка',
  'eco 50°c': 'Эко 50°C', 'eco 50 °c': 'Эко 50°C', 'auto 45-65°c': 'Авто 45-65°C', 'auto 45-65 °c': 'Авто 45-65°C',
  'intensive 70°c': 'Интенсивная 70°C', 'intensywna': 'интенсивная', 'intensief': 'интенсивная', 'intenzivni 70 °c': 'Интенсивная 70°C', 'intenzivní 70 °c': 'Интенсивная 70°C', 'intensive': 'интенсивная', 'garnki': 'интенсивная (кастрюли)', 'intensive 70': 'Интенсивная 70°C',
  'kurz 60°c': 'Короткая 60°C', 'krotki 60°c': 'Короткая 60°C', 'krótki 60°c': 'Короткая 60°C', 'kort 60°c': 'Короткая 60°C', 'krtky': 'короткая', 'krátký': 'короткая', 'short': 'короткая', 'kurz': 'короткая',
  'speed 45°c': 'Быстрая 45°C', 'szybki 45°c': 'Быстрая 45°C', 'snel programma 45°c': 'Быстрая 45°C', 'krtky 45 °c': 'Быстрая 45°C', 'krátký 45 °c': 'Быстрая 45°C', 'schnell 65ºc': 'Быстрая 65°C', 'szybki 65ºc': 'Быстрая 65°C',
  'glas shine': 'Стекло Shine', 'szklo': 'стекло', 'szkło': 'стекло', 'glass shine': 'Стекло Shine', 'leskle sklo': 'стекло', 'lesklé sklo': 'стекло', 'glas': 'стекло', 'glass': 'стекло',
  'silence 50°c': 'Тихая 50°C', 'cichy 50°c': 'Тихая 50°C', 'nachtprogramma 50°c': 'Ночная 50°C', 'tichy': 'тихая', 'tichý': 'тихая', 'night program': 'ночная', 'silence': 'тихая',
  'favorite': 'Избранное', 'ulubiony': 'Избранное', 'favoriet': 'Избранное', 'oblíbeny': 'Избранное', 'oblíbený': 'Избранное', 'custom program': 'своя программа', 'myfavourite': 'Избранное',
  'intelligentprogramm': 'Интеллектуальная', 'inteligentny': 'интеллектуальная', 'inteligentní': 'интеллектуальная', 'intelligent': 'интеллектуальная',
  'vorspulen': 'Предварительное ополаскивание', 'vorspülen': 'Предварительное ополаскивание', 'plukanie wstepne': 'предв. ополаскивание', 'płukanie wstępne': 'предв. ополаскивание', 'prerinse': 'предв. ополаскивание', 'predmyti': 'предв. ополаскивание', 'předmytí': 'предв. ополаскивание',
  'variospeed plus': 'varioSpeed Plus (ускорение)', 'variospeed': 'varioSpeed (ускорение)', 'intensivezone': 'интенсивная зона', 'strefa intensywna': 'интенсивная зона',
  'shine & dry': 'блеск и сушка', 'extra polysk': 'экстра-блеск', 'extra połysk': 'экстра-блеск', 'extra trocknen': 'экстра-сушка', 'suszenie ekstra': 'экстра-сушка', 'extra dry': 'экстра-сушка',
  'maschinenpflege': 'уход за машиной', 'machinecare': 'уход за машиной', 'machine care': 'уход за машиной', 'program czyszczenia zmywarki': 'программа очистки', 'program pece o mycku': 'уход за машиной', 'program péče o myčku': 'уход за машиной',
  'fernstart': 'удалённый старт', 'zdalny start': 'удалённый старт', 'remote start': 'удалённый старт', 'vzdalene ovladani': 'удалённое управление', 'vzdálené ovládání': 'удалённое управление',
  'silence on demand': 'тишина по запросу', 'ztiseni na prani': 'тишина по запросу', 'ztišení na přání': 'тишина по запросу', 'czasowe wyciszanie': 'временное затихание',
  'rackmatic': 'rackMatic (регулировка короба)', 'rackmatic 3-stufig': 'rackMatic 3 уровня', 'rackmatic 3-stopniowy': 'rackMatic 3 уровня', 'rackmatic 3 standen': 'rackMatic 3 уровня', 'rackmatic 3stupňovy': 'rackMatic 3 уровня',
  'varioschublade': 'vario-ящик для приборов', 'varioschublade pro': 'vario-ящик Pro', 'szuflada vario3': 'vario-ящик', 'variodrawer': 'vario-ящик', 'variodrawer pro': 'vario-ящик Pro', 'priborova zasuvka': 'ящик для приборов', 'příborová zásuvka': 'ящик для приборов',
  'besteck-schublade oben': 'ящик для приборов сверху', 'szuflada na sztucce': 'ящик для приборов', 'szuflada na sztućce': 'ящик для приборов', 'besteklade': 'ящик для приборов', 'cutlery drawer': 'ящик для приборов',
  'glasszone': 'зона для стекла', 'emotionlight blau': 'emotionLight (синяя подсветка)', 'emotion light blue': 'emotionLight (синяя)', 'emotionlight modre': 'emotionLight (синяя)', 'emotionlight blue': 'emotionLight (синяя)',
  'timelight': 'timeLight (проекция на пол)', 'time light': 'timeLight (проекция)', 'infolight': 'infoLight (индикатор)', 'openassist': 'openAssist (открывание нажатием)',
  'iqdrive': 'iQdrive (инверторный мотор)', 'iqdrive - effizient, langlebig und leise': 'iQdrive (инверторный мотор)', 'cichy silnik bezszczotkowy - iqdrive': 'iQdrive (инверторный мотор)', 'iqdrive motor': 'iQdrive (инверторный мотор)',
  'aquasensor': 'aquaSensor (сенсор чистоты)', 'aquasensor: sensor zur schmutzerkennung fur glanzend sauberes geschirr.': 'aquaSensor (сенсор чистоты)', 'senzor znecisteni vody': 'aquaSensor (сенсор чистоты)', 'senzor znečištění vody': 'aquaSensor (сенсор чистоты)',
  'aquastop': 'aquaStop (защита от протечек)', 'system zabezpieczajacy przed zalaniem: aquastop': 'aquaStop (защита от протечек)', 'ochrana proti vode se zarukou - aquastop': 'aquaStop (защита от протечек)',
  'dosierassistent': 'помощник дозирования', 'asystent dozowania': 'помощник дозирования', 'flexcomfort': 'flexComfort (короба)', 'flexcomfort pro': 'flexComfort Pro (короба)', 'varioflex': 'varioFlex (короба)',
  'pumpendruck': 'давление помпы', 'cisnienie': 'давление', 'ciśnienie': 'давление', 'pompdruk': 'давление помпы', 'tlak cerpadla': 'давление помпы', 'tlak čerpadla': 'давление помпы', 'pressao da bomba': 'давление помпы', 'pressão da bomba': 'давление помпы', 'pump pressure': 'давление помпы',
  'tft': 'TFT', 'led': 'LED', 'lcd': 'LCD', 'tft-touchdisplay': 'TFT сенсорный дисплей', 'tft touchdisplay': 'TFT сенсорный дисплей', 'dotykovy tft displej': 'TFT сенсорный дисплей', 'dotykový TFT displej': 'TFT сенсорный дисплей', 'wyswietlacz dotykowy tft': 'TFT сенсорный дисплей', 'wyświetlacz dotykowy TFT': 'TFT сенсорный дисплей',
  'aromadouble shot': 'aromaDoubleShot (двойной помол)', 'aromadouble shot funktion': 'aromaDoubleShot (двойной помол)', 'aroma double shot funkcja': 'aromaDoubleShot (двойной помол)', 'aromadoubleshot-funkce pritomnia': 'aromaDoubleShot (двойной помол)', 'aromadoubleshot-funkce přítomna': 'aromaDoubleShot (двойной помол)', 'funcao aroma cafe duplo': 'aromaDoubleShot (двойной помол)', 'função aroma café duplo': 'aromaDoubleShot (двойной помол)', 'aromadoubleshot-function present': 'aromaDoubleShot (двойной помол)',
  'onetouch doublecup': 'oneTouchDoubleCup (две чашки)', 'funcao onetouch doublecup': 'oneTouchDoubleCup (две чашки)', 'função onetouch doublecup': 'oneTouchDoubleCup (две чашки)',
  'tassenbeleuchtung': 'подсветка чашек', 'podswietlenie filizanek': 'подсветка чашек', 'podświetlenie filiżanek': 'подсветка чашек', 'kopjesverlichting': 'подсветка чашек', 'osvetleni hrnku': 'подсветка чашек', 'osvětlení hrnků': 'подсветка чашек', 'iluminacao da chavena': 'подсветка чашек', 'iluminação da chávena': 'подсветка чашек', 'cup lighting': 'подсветка чашек',
  'milchsystemreinigung': 'очистка молочной системы', 'plukanie systemu mlecznego': 'очистка молочной системы', 'płukanie systemu mlecznego': 'очистка молочной системы', 'reiniging melksysteem': 'очистка молочной системы', 'cisteni mlecneho systemu': 'очистка молочной системы', 'čištění mléčného systému': 'очистка молочной системы', 'sistema limpeza de leite': 'очистка молочной системы', 'milk system rinse': 'очистка молочной системы',
  'bruheinheit herausnehmbar': 'съёмный заварочный блок', 'wyjmowana jednostka zaparzania': 'съёмный заварочный блок', 'koffiezetsysteem demonteerbaar': 'съёмный заварочный блок', 'demontovatelny varny system': 'съёмный заварочный блок', 'demontovatelný varný systém': 'съёмный заварочный блок', 'sistema de fermentacao desmontavel': 'съёмный заварочный блок', 'sistema de fermentação desmontável': 'съёмный заварочный блок', 'brewing system dismountable': 'съёмный заварочный блок',
  'entkalkerprogramm': 'программа декальцинации', 'program odkamieniania': 'программа декальцинации', 'ontkalkingsprogramma': 'программа декальцинации', 'odvapnovaci program': 'программа декальцинации', 'odvápňovací program': 'программа декальцинации', 'programa de descalcificacao': 'программа декальцинации', 'programa de descalcificação': 'программа декальцинации', 'descaling program': 'программа декальцинации',
  'hohenverstellbarer kaffeeauslauf': 'регулируемая высота носика', 'regulowana wysokosc dozownika': 'регулируемая высота носика', 'regulowana wysokość dozownika': 'регулируемая высота носика', 'hoogteverstelbare koffietuit aanwezig': 'регулируемая высота носика', 'height adjustable coffee outlet present': 'регулируемая высота носика', 'saida de cafe com altura ajustavel': 'регулируемая высота носика', 'saída de café com altura ajustável': 'регулируемая высота носика',
  'espresso': 'эспрессо', 'cappuccino': 'капучино', 'latte macchiato': 'латте макиато', 'flat white': 'флэт уайт',
  'milchkaffee': 'кофе с молоком', 'biala kawa': 'кофе с молоком', 'biała kawa': 'кофе с молоком', 'koffie verkeerd': 'кофе с молоком', 'caffe latte': 'кофе с молоком', 'caffé latte': 'кофе с молоком', 'cafe com leite': 'кофе с молоком', 'café com leite': 'кофе с молоком', 'white coffee': 'кофе с молоком',
  'geschaumte milch': 'молочная пена', 'geschäumte milch': 'молочная пена', 'pianka z mleka': 'молочная пена', 'melkschuim': 'молочная пена', 'mlecna pena': 'молочная пена', 'mléčná pěna': 'молочная пена', 'espuma de leite': 'молочная пена', 'milk foam': 'молочная пена',
  'warme milch': 'тёплое молоко', 'cieple mleko': 'тёплое молоко', 'ciepłe mleko': 'тёплое молоко', 'warme melk': 'тёплое молоко', 'teple mleko': 'тёплое молоко', 'teplé mléko': 'тёплое молоко', 'leite morno': 'тёплое молоко', 'warm milk': 'тёплое молоко',
  'heisswasser': 'горячая вода', 'heißwasser': 'горячая вода', 'ciepla woda': 'горячая вода', 'ciepła woda': 'горячая вода', 'heet water': 'горячая вода', 'horka voda': 'горячая вода', 'horká voda': 'горячая вода', 'agua quente': 'горячая вода', 'água quente': 'горячая вода', 'hot water': 'горячая вода',
  'kaffee': 'кофе', 'kawa': 'кофе', 'koffie': 'кофе', 'kava': 'кофе', 'káva': 'кофе', 'cafe': 'кофе', 'café': 'кофе', 'coffee': 'кофе',
  'americano': 'американо', 'ristretto': 'ристретто', 'caffe crema': 'кафе крема', 'crema caffe': 'кафе крема', 'espresso macchiato': 'эспрессо макиато', 'espresso doppio': 'двойной эспрессо', 'expresso doppio': 'двойной эспрессо',
  'touchslider': 'touchSlider (сенсорный слайдер)', 'dual lightslider': 'dual lightSlider', 'dual lightslider-bedienung': 'dual lightSlider', 'multitouch+': 'Multitouch+', 'touchslider bediening': 'touchSlider', 'sterowanie touchslider': 'touchSlider', 'senzorove ovladani touchslider': 'touchSlider', 'senzorové ovládání touchSlider': 'touchSlider', 'controlo touchslider': 'touchSlider',
  'flexinduction': 'flexInduction (гибкая зона)', 'flexinductie kookzone': 'flexInduction (гибкая зона)', 'flexibilita varnych zon': 'flexZone', 'flexibilita varných zón': 'flexZone', 'flexzone': 'flexZone',
  'zweikreis-zone': 'двухконтурная зона', 'dwuobwodowa strefa grzewcza': 'двухконтурная зона', 'twee-rings kookzone': 'двухконтурная зона', 'dvouokruhova varna zona': 'двухконтурная зона', 'dvouokruhová varná zóna': 'двухконтурная зона', 'two-ring cooking zone': 'двухконтурная зона',
  'braterzone': 'зона для утятницы', 'bräterzone': 'зона для утятницы', 'strefa brytfanny': 'зона для утятницы', 'braadzone': 'зона для утятницы', 'pecici varna zona': 'зона для утятницы', 'pečicí varná zóna': 'зона для утятницы', 'zona oval': 'овальная зона',
  'powerboost': 'powerBoost (усиление)', 'heizungen mit booster': 'усиление зон', 'funkcje boost': 'усиление зон', 'funkce boost': 'усиление зон', 'heating with booster': 'усиление зон',
  'bratsensor plus': 'сенсор жарки Plus', 'czujnik smazenia': 'сенсор жарки', 'czujnik smażenia': 'сенсор жарки', 'fryingsensor pro': 'сенсор жарки Pro', 'anti-anbrenn-sensor': 'сенсор жарки', 'voorkom aanbranding met de sensor': 'сенсор жарки', 'senzor proti pripaleni': 'сенсор жарки', 'senzor proti připálení': 'сенсор жарки', 'avoid scorching with frying sensor': 'сенсор жарки',
  'vorn rechts': 'справа спереди', 'strefa grzewcza przednia prawa strona': 'справа спереди', 'kookzone rechtsvoor': 'справа спереди', 'vpredu vpravo': 'справа спереди', 'vpředu vpravo': 'справа спереди', 'zona de cozedura frente direita': 'справа спереди',
  'alle': 'все', 'wszystkie strefy grzewcze': 'все зоны', 'alle kookzones': 'все зоны', 'vsechny varne zony': 'все зоны', 'všechny varné zóny': 'все зоны', 'all': 'все', 'all cooking zones': 'все зоны',
  'automatisches vereinen und trennen der kochzonen': 'авто объединение зон', 'automatyczne laczenie / rozlaczanie stref grzewczych': 'авто объединение зон', 'automatisch samenvoegen/splitsen van kookzones': 'авто объединение зон', 'automaticke spojeni/oddeleni varnych zon': 'авто объединение зон', 'automatické spojení/oddělení varných zón': 'авто объединение зон', 'automatic linking/ separating of cooking zones': 'авто объединение зон',
  'automatische zonenauswahl': 'авто выбор зоны', 'automatyczny wybor pola': 'авто выбор зоны', 'automatische zone selectie': 'авто выбор зоны', 'automaticky vyber zony': 'авто выбор зоны', 'automatický výběr zóny': 'авто выбор зоны', 'automatic zone selection': 'авто выбор зоны',
  'quick start': 'быстрый старт', 'quickstart': 'быстрый старт', 'neustart': 'восстановление настроек', 'restart': 'восстановление настроек', 'opnieuw opstarten': 'восстановление настроек',
  'warmhaltestufe': 'поддержание тепла', 'funkcja podtrzymywania ciepla': 'поддержание тепла', 'warmhoudfunctie': 'поддержание тепла', 'funkce udrzovani tepla': 'поддержание тепла', 'keep warm function': 'поддержание тепла',
  'tassen vorwarmen': 'подогрев чашек', 'tassen vorwärmen': 'подогрев чашек', 'podgrzewanie filizanek': 'подогрев чашек', 'podgrzewanie filiżanek': 'подогрев чашек', 'voorverwarmen van kopjes': 'подогрев чашек', 'nahrivani hrnku': 'подогрев чашек', 'nahřívání hrnků': 'подогрев чашек', 'aquecer tacas': 'подогрев чашек', 'aquecer taças': 'подогрев чашек',
  'teller warmen': 'подогрев тарелок', 'teller wärmen': 'подогрев тарелок', 'podgrzewanie talerzy': 'подогрев тарелок', 'voorverwarmen van borden': 'подогрев тарелок', 'warming plates': 'подогрев тарелок', 'aquecer pratos': 'подогрев тарелок',
  'push &pull': 'push&pull (открывание нажатием)', 'push&pull': 'push&pull (открывание нажатием)',
  'einbau': 'встраиваемый', 'freistehend': 'отдельностоящий', 'do czesciowej zabudowy': 'с открытой панелью', 'do częściowej zabudowy': 'с открытой панелью', 'do pelnej zabudowy': 'полновстраиваемая', 'do pełnej zabudowy': 'полновстраиваемая',
  'teilintegriert': 'с открытой панелью', 'vollintegriert': 'полновстраиваемая', 'half geintegreerd': 'с открытой панелью', 'half geïntegreerd': 'с открытой панелью', 'volledig geintegreerd': 'полновстраиваемая', 'volledig geïntegreerd': 'полновстраиваемая',
  'castecne vestavny': 'с открытой панелью', 'částečně vestavný': 'с открытой панелью', 'plne vestavny': 'полновстраиваемая', 'plně vestavný': 'полновстраиваемая', 'semi-integrated': 'с открытой панелью', 'fully integrated': 'полновстраиваемая',
  'klapptur': 'откидная дверца', 'klapptür': 'откидная дверца', 'opuszczane': 'откидная', 'klapdeur': 'откидная', 'vyklapaci dvirka': 'откидная', 'vyklápěcí dvířka': 'откидная', 'descendente': 'откидная', 'drop down': 'откидная',
  'griff': 'ручка', 'uchwyt': 'ручка', 'handgreep': 'ручка', 'drzadlo': 'ручка', 'držadlo': 'ручка', 'manusear': 'ручка', 'handle': 'ручка',
  'taste': 'кнопка', 'przycisk': 'кнопка', 'knop': 'кнопка', 'tlacitko': 'кнопка', 'tlačítko': 'кнопка', 'botao': 'кнопка', 'botão': 'кнопка', 'button': 'кнопка',
  'seitlich': 'сбоку', 'dzrwi obrotowe': 'поворотная', 'draaideur': 'поворотная', 'postranni': 'сбоку', 'postranní': 'сбоку', 'lateral': 'сбоку',
  'geratetyp': 'тип прибора', 'gerätetyp': 'тип прибора', 'bauform': 'конструкция', 'farbe': 'цвет', 'kolor': 'цвет', 'kleur': 'цвет', 'barva spotrebice': 'цвет', 'barva spotřebiče': 'цвет', 'cor': 'цвет', 'colour of appliance': 'цвет',
  'blendenfarbe': 'цвет панели', 'kolorowy wyswietlacz': 'цвет панели', 'kleur bedieningspaneel': 'цвет панели', 'barva / material panelu': 'цвет панели', 'cor / material do painel': 'цвет панели', 'color / material panel': 'цвет панели',
  'anschlusswert': 'мощность подключения', 'moc przylaczeniowa': 'мощность подключения', 'moc przyłączeniowa': 'мощность подключения', 'aansluitvermogen': 'мощность подключения', 'prikon': 'мощность подключения', 'příkon': 'мощность подключения', 'potencia da ligacao': 'мощность подключения', 'potência da ligação': 'мощность подключения', 'connection rating': 'мощность подключения',
  'spannung': 'напряжение', 'napiecie': 'напряжение', 'napięcie': 'напряжение', 'spanning': 'напряжение', 'napeti': 'напряжение', 'napětí': 'напряжение', 'voltagem': 'напряжение', 'nominal power': 'напряжение',
  'absicherung': 'предохранитель', 'natezenie': 'предохранитель', 'natężenie': 'предохранитель', 'minimale smeltveiligheid': 'предохранитель', 'jisteni': 'предохранитель', 'jištění': 'предохранитель', 'protetor de fusivel': 'предохранитель', 'protetor de fusível': 'предохранитель', 'fuse protection': 'предохранитель',
  'lange anschlusskabel': 'длина кабеля', 'länge anschlusskabel': 'длина кабеля', 'dlugosc kabla przylaczeniowego': 'длина кабеля', 'długość kabla przyłączeniowego': 'длина кабеля', 'lengte elektriciteitssnoer': 'длина кабеля', 'delka privodniho kabelu': 'длина кабеля', 'délka přívodního kabelu': 'длина кабеля', 'comprimento do cabo de ligacao': 'длина кабеля', 'comprimento do cabo de ligação': 'длина кабеля', 'length electrical supply cord': 'длина кабеля',
  'nettogewicht': 'вес нетто', 'ciezar netto': 'вес нетто', 'ciężar netto': 'вес нетто', 'hmotnost netto': 'вес нетто', 'peso liquido': 'вес нетто', 'peso líquido': 'вес нетто', 'weight': 'вес',
  'energieeffizienzklasse': 'класс энергоэффективности', 'klasa efektywnosci energetycznej': 'класс энергоэффективности', 'klasa efektywności energetycznej': 'класс энергоэффективности', 'energieklasse': 'класс энергоэффективности', 'trida energeticke ucinnosti': 'класс энергоэффективности', 'třída energetické účinnosti': 'класс энергоэффективности', 'classe de eficiencia energetica': 'класс энергоэффективности', 'classe de eficiência energética': 'класс энергоэффективности', 'energy efficiency class': 'класс энергоэффективности',
  'gerauschwert': 'уровень шума', 'poziom halasu': 'уровень шума', 'poziom hałasu': 'уровень шума', 'geluidsniveau': 'уровень шума', 'emise hluku sireneho vzduchem': 'уровень шума', 'airborne acoustical noise emissions': 'уровень шума',
  'nutzinhalt (des innenraums)': 'объём камеры', 'pojemnosc uzytkowa (komory) - nowa dyrektywa (2010/30/ec)': 'объём камеры', 'inhoud': 'объём', 'uzitny objem (varny prostor) - novinka (2010/30/es)': 'объём камеры', 'volume util da cavidade': 'объём камеры', 'usable volume (of cavity) - new (2010/30/ec)': 'объём камеры', 'garraumfassungsvermogen': 'объём камеры', 'garraumfassungsvermögen': 'объём камеры', 'pojemnosc wnetrza': 'объём камеры', 'pojemność wnętrza': 'объём камеры', 'capacidade da cavidade (l)': 'объём камеры', 'objem varneho prostoru': 'объём камеры', 'objem varného prostoru': 'объём камеры',
  'anzahl beheizungsarten': 'число режимов', 'ilosc rodzajow grzania': 'число режимов', 'ilość rodzajów grzania': 'число режимов', 'aantal verwarmingssystemen': 'число режимов', 'pocet druhu ohrevu a kombinaci': 'число режимов', 'počet druhů ohřevů a kombinací': 'число режимов', 'numero de modos de aquecimento': 'число режимов', 'número de modos de aquecimento': 'число режимов', 'number of heating & combination modes': 'число режимов',
  'verfugbarer temperaturbereich': 'диапазон температур', 'verfügbarer temperaturbereich': 'диапазон температур', 'zakres temperatur (°c)': 'диапазон температур', 'temperatuurbereik': 'диапазон температур', 'rozsah teploty': 'диапазон температур', 'intervalo de temperaturas': 'диапазон температур', 'range of temperature': 'диапазон температур',
  'integriertes reinigungssystem': 'система очистки', 'zintegrowany system oczyszczania': 'система очистки', 'geintegreerde reiniging': 'система очистки', 'geïntegreerde reiniging': 'система очистки', 'integrovany cistici system': 'система очистки', 'integrovaný čisticí systém': 'система очистки', 'sistema de limpeza': 'система очистки', 'integrated cleaning system': 'система очистки',
  'maximale mikrowellenleistung': 'макс. мощность СВЧ', 'maksymalna moc mikrofali': 'макс. мощность СВЧ', 'max. magnetronvermogen': 'макс. мощность СВЧ', 'max. prikon mikrovlnneho ohrevu': 'макс. мощность СВЧ', 'max. příkon mikrovlnného ohřevu': 'макс. мощность СВЧ', 'nivel maximo de potencia do micro-ondas': 'макс. мощность СВЧ', 'nível máximo de potência do micro-ondas': 'макс. мощность СВЧ', 'maximum microwave power': 'макс. мощность СВЧ',
  'anzahl der leistungsstufen': 'число ступеней мощности', 'ilosc poziomow mocy': 'число ступеней мощности', 'ilość poziomów mocy': 'число ступеней мощности', 'aantal vermogensstanden': 'число ступеней мощности', 'pocet urovni vykonu': 'число ступеней мощности', 'počet úrovní výkonу': 'число ступеней мощности', 'počet úrovní výkonu': 'число ступеней мощности', 'numero de niveis de potencia': 'число ступеней мощности', 'número de níveis de potência': 'число ступеней мощности',
  'mikrowellen leistungsstufen (w)': 'ступени мощности СВЧ (Вт)', 'poziom mocy mikrofal (w)': 'ступени мощности СВЧ (Вт)', 'vermogensstanden magnetron': 'ступени мощности СВЧ (Вт)', 'urovne mikrovlnneho vykonu (w)': 'ступени мощности СВЧ (Вт)', 'úrovně mikrovlnného výkonu (W)': 'ступени мощности СВЧ (Вт)', 'niveis de potencia do micro-ondas': 'ступени мощности СВЧ (Вт)', 'níveis de potência do micro-ondas': 'ступени мощности СВЧ (Вт)',
  'sicherheitsvorrichtungen': 'защита', 'zabezpieczenia': 'защита', 'veiligheidssysteem': 'защита', 'bezpecnostni zarizeni': 'защита', 'bezpečnostní zařízení': 'защита', 'funcoes de seguranca': 'защита', 'funções de segurança': 'защита', 'safety device': 'защита',
  'kindersicherung': 'защита от детей', 'blokada przed uruchomieniem przez dzieci': 'защита от детей', 'kinderslot': 'защита от детей', 'detska pojistka': 'защита от детей', 'dětská pojistka': 'защита от детей', 'bloqueio de seguranca para criancas': 'защита от детей', 'bloqueio de segurança para crianças': 'защита от детей', 'child-proof lock': 'защита от детей',
  'turoffnung': 'открывание дверцы', 'türöffnung': 'открывание дверцы', 'deurtype': 'тип дверцы', 'otevirani dvirek': 'открывание дверцы', 'otevírání dvířek': 'открывание дверцы', 'abertura da porta': 'открывание дверцы', 'door opening': 'открывание дверцы',
  'auszugssystem': 'направляющие', 'prowadnice': 'направляющие', 'telescooprails': 'направляющие', 'vysuvny system': 'направляющие', 'výsuvný systém': 'направляющие', 'sistema de calhas': 'направляющие',
  'auszug nachrustbar': 'направляющие (доукомплектовка)', 'auszug nachrüstbar': 'направляющие (доукомплектовка)', 'wyposazenie dodatkowe': 'доп. оснащение', 'wyposażenie dodatkowe': 'доп. оснащение', 'achteraf uit te rusten': 'доукомплектовка', 'k dodani jako zvlastni prislusenstvi': 'доп. оснащение', 'k dodání jako zvláštní příslušenství': 'доп. оснащение', 'equipavel posteriormente': 'доукомплектовка', 'equipável posteriormente': 'доукомплектовка',
  '1-fach auszug': '1 уровень направляющих', 'prowadnica (1 poziom)': '1 уровень направляющих', '1-voudig telescooprails': '1 уровень направляющих', '1nasobny teleskopicky vysuv': '1 уровень направляющих', '1násobný teleskopický výsuv': '1 уровень направляющих', '1 nivel': '1 уровень',
  'sensoren': 'сенсоры', 'czujniki': 'сенсоры', 'druh sensoru': 'тип сенсора', 'sensores': 'сенсоры', 'sensors': 'сенсоры',
  'bratenthermometer': 'термощуп', 'termosonda': 'термощуп', 'roastingsensor': 'термощуп', 'teplotni sonda': 'термощуп', 'teplotní sonda': 'термощуп',
  'termoobieg hotair': 'конвекция',
  'unterstutzende funktionen': 'автопрограммы', 'unterstützende funktionen': 'автопрограммы', 'system wyboru potrawy': 'автопрограммы', 'ondersteunende systemen': 'автопрограммы', 'podpurne systemy': 'автопрограммы', 'podpůrné systémy': 'автопрограммы', 'assistentes de preparacao': 'автопрограммы', 'assistentes de preparação': 'автопрограммы', 'supporting systems': 'автопрограммы',
  'gerichte': 'блюда (автопрограммы)', 'potrawy': 'блюда (автопрограммы)', 'nadobi': 'блюда', 'nádobí': 'блюда', 'receitas': 'рецепты', 'dishes': 'блюда',
  'automatische programme (30)': 'автопрограммы (30)', 'programy automatyczne (8)': 'автопрограммы (8)', 'automatische programme (8)': 'автопрограммы (8)', 'programy automatyczne (10)': 'автопрограммы (10)', 'automatische programme (10)': 'автопрограммы (10)', 'automaticke programy (10)': 'автопрограммы (10)', 'automatické programy (10)': 'автопрограммы (10)', 'programas automaticos (10)': 'автопрограммы (10)', 'programas automáticos (10)': 'автопрограммы (10)',
  'anzahl programme': 'число программ', 'ilosc programow': 'число программ', 'ilość programów': 'число программ', 'pocet programu': 'число программ', 'počet programů': 'число программ', 'numero de programas': 'число программ', 'número de programas': 'число программ', 'number of programmes': 'число программ',
  'anzahl automatik-programme': 'число автопрограмм', 'ilosc programow automatycznych': 'число автопрограмм', 'ilość programów automatycznych': 'число автопрограмм', 'pocet automatickych programu': 'число автопрограмм', 'počet automatických programů': 'число автопрограмм', 'numero de programas automaticos': 'число автопрограмм', 'número de programas automáticos': 'число автопрограмм', 'number of automatic programmes': 'число автопрограмм',
  'wassertank volumen': 'объём бака воды', 'pojemnosc zbiornika na wode': 'объём бака воды', 'pojemność zbiornika na wodę': 'объём бака воды', 'inhoud waterreservoir': 'объём бака воды', 'objem zasobniku na vodu': 'объём бака воды', 'objem zásobníku na vodu': 'объём бака воды', 'volume do deposito da agua': 'объём бака воды', 'volume do depósito da água': 'объём бака воды', 'water tank volume': 'объём бака воды',
  'fullmenge wasserbehalter': 'объём бака воды', 'füllmenge wasserbehälter': 'объём бака воды', 'pojemnosc pojemnika na wode': 'объём бака воды', 'pojemność pojemnika na wodę': 'объём бака воды', 'volume waterreservoir': 'объём бака воды', 'objemova nadrz na vodu': 'объём бака воды', 'objemová nádrž na vodu': 'объём бака воды', 'capacidade do deposito da agua': 'объём бака воды', 'capacidade do depósito da água': 'объём бака воды', 'capacity water container': 'объём бака воды', 'volume water tank': 'объём бака воды',
  'fullmenge kaffeebohnenbehalter (g)': 'ёмкость зёрен (г)', 'füllmenge kaffeebohnenbehälter (g)': 'ёмкость зёрен (г)', 'pojemnosc pojemnika na kawe ziarnista': 'ёмкость зёрен (г)', 'pojemność pojemnika na kawę ziarnistą': 'ёмкость зёрен (г)', 'capaciteit bonenreservoir': 'ёмкость зёрен (г)', 'mnozstvi naplneni zasobniku na zrnkovou kavu (g)': 'ёмкость зёрен (г)', 'množství naplnění zásobníku na zrnkovou kávu (g)': 'ёмкость зёрен (г)', 'capacidade do deposito para graos de cafe': 'ёмкость зёрен (г)', 'capacidade do depósito para grãos de café': 'ёмкость зёрен (г)', 'capacity bean container (g)': 'ёмкость зёрен (г)',
  'fullmenge des behalters fur frische kaffeebohnen': 'ёмкость зёрен (г)', 'füllmenge des behälters für frische kaffeebohnen': 'ёмкость зёрен (г)', 'pojemnosc pojemnika na swieze ziarna': 'ёмкость зёрен (г)', 'pojemność pojemnika na świeże ziarna': 'ёмкость зёрен (г)', 'capaciteit verse-koffiebonenreservoir': 'ёмкость зёрен (г)', 'kapacita zasobniku na kavove zrno': 'ёмкость зёрен (г)', 'kapacita zásobníku na kávové zrno': 'ёмкость зёрен (г)', 'capacidade do deposito de cafe em grao': 'ёмкость зёрен (г)', 'capacidade do depósito de café em grão': 'ёмкость зёрен (г)', 'capacity of fresh bean container': 'ёмкость зёрен (г)',
  'summe getranke offline/online': 'число напитков', 'summe getränke offline/online': 'число напитков', 'rodzaje kaw': 'число напитков', 'aantal drankvariaties (combi van apparaat + home connect)': 'число напитков', 'beverage variety amount': 'число напитков', 'variedade de bebidas': 'число напитков',
  'material des mahlwerks': 'материал жерновов', 'material mlynka': 'материал жерновов', 'materiał młynka': 'материал жерновов', 'materiaal van maalinrichting': 'материал жерновов', 'material of grinder': 'материал жерновов', 'material do moinho': 'материал жерновов',
  'milchsystem': 'молочная система', 'system spieniania mleka': 'молочная система', 'melksysteem': 'молочная система', 'mlecny system': 'молочная система', 'mléčný systém': 'молочная система', 'sistema de leite': 'молочная система', 'milk system': 'молочная система',
  'displaykonzept': 'тип дисплея', 'wyswietlacz': 'дисплей', 'wyświetlacz': 'дисплей', 'display': 'дисплей', 'koncept displeje': 'тип дисплея', 'conceito do visor': 'тип дисплея', 'display type': 'тип дисплея',
  'bedienkonzept': 'панель управления', 'uzytkowe rozhrani': 'панель управления', 'uživatelské rozhraní': 'панель управления', 'interfejs uzytkownika': 'панель управления', 'interfejs użytkownika': 'панель управления', 'soort bediening': 'панель управления', 'typ ovladani': 'панель управления', 'typ ovládání': 'панель управления', 'interface do utilizador': 'панель управления', 'type of control': 'панель управления',
  'kochfeldart': 'тип поверхности', 'rodzaj plyty': 'тип поверхности', 'rodzaj płyty': 'тип поверхности', 'type kookplaat': 'тип поверхности', 'typ varne desky': 'тип поверхности', 'typ varné desky': 'тип поверхности', 'tipo de placa': 'тип поверхности', 'cooktop type': 'тип поверхности',
  'elektrokochfeld': 'электрическая', 'plyta elektryczna': 'электрическая', 'płyta elektryczna': 'электрическая', 'keramische kookplaat': 'керамическая', 'elektricka varna deska': 'электрическая', 'elektrická varná deska': 'электрическая', 'placa vitroceramica': 'керамическая', 'placa vitrocerâmica': 'керамическая',
  'induktionskochfeld': 'индукционная', 'plyta indukcyjna': 'индукционная', 'płyta indukcyjna': 'индукционная', 'inductiekookplaat': 'индукционная', 'indukcni varna deska': 'индукционная', 'indukční varná deska': 'индукционная', 'cooker top induction': 'индукционная',
  'hauptoberflachenmaterial': 'материал поверхности', 'hauptoberflächenmaterial': 'материал поверхности', 'material powierzchni plyty grzewczej': 'материал поверхности', 'materiał powierzchni płyty grzewczej': 'материал поверхности', 'oppervlakmateriaal': 'материал поверхности', 'material desky': 'материал поверхности', 'materiál desky': 'материал поверхности', 'material da superficie da placa': 'материал поверхности', 'basic surface material': 'материал поверхности',
  'einbaudesign': 'дизайн рамки', 'rodzaj obramowania': 'дизайн рамки', 'randafwerking': 'дизайн рамки', 'typ ramecku': 'дизайн рамки', 'typ rámečku': 'дизайн рамки', 'tipo de moldura': 'дизайн рамки', 'frame type': 'дизайн рамки',
  'standardrahmen': 'стандартная рамка', 'designrahmen': 'дизайнерская рамка', 'szlif i ozdobne listwy po bokach': 'скошенный фронт', 'nerezovy ramecek': 'нерж. рамка', 'nerezový rámeček': 'нерж. рамка', 'studioline blacksteel profiellijsten': 'рамка blackSteel', 'comfort profiellijsten': 'рамка Comfort', 'standard design': 'стандартная рамка', 'design da moldura': 'дизайнерская рамка',
  'geratebreite': 'ширина', 'gerätebreite': 'ширина', 'szerokosc': 'ширина', 'szerokość': 'ширина', 'breedte': 'ширина', 'sirka': 'ширина', 'šířka': 'ширина', 'largura': 'ширина', 'width': 'ширина',
  'minimale hohe der arbeitsplatte': 'мин. толщина столешницы', 'minimale höhe der arbeitsplatte': 'мин. толщина столешницы', 'minimalna grubosc blatu roboczego': 'мин. толщина столешницы', 'minimalna grubość blatu roboczego': 'мин. толщина столешницы', 'minimale dikte werkblad': 'мин. толщина столешницы', 'minimalni tloustka pracovni desky': 'мин. толщина столешницы', 'minimální tloušťka pracovní desky': 'мин. толщина столешницы', 'espessura minima da bancada': 'мин. толщина столешницы', 'espessura mínima da bancada': 'мин. толщина столешницы', 'minimum worktop thickness': 'мин. толщина столешницы',
  'anzahl der kochzonen': 'число зон', 'liczba pol grzewczych': 'число зон', 'liczba pól grzewczych': 'число зон', 'aantal kookzones': 'число зон', 'pocet varnych zon, ktere mohou byt pouzity soucasne': 'число зон', 'počet varných zón, které mohou být použity současně': 'число зон', 'numero de zonas': 'число зон', 'número de zonas': 'число зон', 'number of cooking zones': 'число зон',
  'grosse der kochzonen': 'размеры зон', 'größe der kochzonen': 'размеры зон', 'wymiary elementow grzewczych': 'размеры зон', 'wymiary elementów grzewczych': 'размеры зон', 'afmetingen kookzones': 'размеры зон', 'rozmery varnych zon': 'размеры зон', 'rozměry varných zón': 'размеры зон', 'dimensoes das zonas': 'размеры зон', 'dimensões das zonas': 'размеры зон', 'dimensions of the heating elements': 'размеры зон',
  'leistung der kochzonen': 'мощность зон', 'moc elementow grzewczych': 'мощность зон', 'moc elementów grzewczych': 'мощность зон', 'vermogen van de kookzones': 'мощность зон', 'vykon varnych zon': 'мощность зон', 'výkon varných zón': 'мощность зон', 'potencia das zonas': 'мощность зон', 'potência das zonas': 'мощность зон', 'power of the heating elements': 'мощность зон',
  'art des timers': 'таймер', 'timer': 'таймер', 'casovac': 'таймер', 'časovač': 'таймер', 'funcoes do temporizador': 'таймер', 'funções do temporizador': 'таймер',
  'ausschalter': 'выключатель', 'wylacznik': 'выключатель', 'wyłącznik': 'выключатель', 'uitschakel-timer': 'таймер выключения', 'vypinac': 'выключатель', 'vypínač': 'выключатель', 'interruptor de desactivacao': 'выключатель', 'off switch': 'выключатель',
  'count-down timer (am gerat)': 'таймер обратного отсчёта', 'count-down timer (am gerät)': 'таймер обратного отсчёта', 'minutnik odliczajacy w dol (na urzadzeniu)': 'таймер обратного отсчёта', 'minutnik odliczający w dół (na urządzeniu)': 'таймер обратного отсчёта', 'count-down timer (op apparaat)': 'таймер обратного отсчёта', 'casovac odpocitavani (na spotrebici)': 'таймер обратного отсчёта', 'časovač odpočítávání (na spotřebiči)': 'таймер обратного отсчёта', 'temporizador de contagem decrescente (no aparelho)': 'таймер обратного отсчёта', 'count-down timer (on appliance)': 'таймер обратного отсчёта',
  'hochste anzahl von massgedecken (eu 2017/1369)': 'вместимость комплектов', 'höchste anzahl von maßgedecken (eu 2017/1369)': 'вместимость комплектов', 'maksymalna ilosc kompletow naczyn': 'вместимость комплектов', 'maksymalna ilość kompletów naczyń': 'вместимость комплектов', 'aantal couverts': 'вместимость комплектов', 'maximalni pocet sad nadobi': 'вместимость комплектов', 'maximální počet sad nádobí': 'вместимость комплектов', 'maximum number of place settings': 'вместимость комплектов',
  'programme': 'программы', 'wykaz programow': 'программы', 'wykaz programów': 'программы', 'seznam programu': 'программы', 'seznam programů': 'программы', 'list of programmes': 'программы',
  'zusatzliche programme': 'доп. функции', 'zusätzliche programme': 'доп. функции', 'funkcje dodatkowe': 'доп. функции', 'functies en opties': 'доп. функции', 'dalsi moznosti ovladani': 'доп. функции', 'další možnosti ovládání': 'доп. функции', 'additional operational options': 'доп. функции',
  'trocknungsart': 'тип сушки', 'sposob suszenia': 'тип сушки', 'droogtechniek': 'тип сушки', 'zpusob suseni': 'тип сушки', 'způsob sušení': 'тип сушки', 'drying system': 'тип сушки',
  'hohenverstellbarer oberkorb mit rackmatik': 'регулировка верхнего короба', 'rackmatic - regulacja wysokosci kosza': 'регулировка верхнего короба', 'vyskove nastavitelny horni kos rackmatic': 'регулировка верхнего короба', 'výškově nastavitelný horní koš rackMatic': 'регулировка верхнего короба',
  'werkstoff innenbehalter (boden)': 'материал камеры', 'werkstoff innenbehälter (boden)': 'материал камеры', 'material komory wewnetrznej': 'материал камеры', 'materiał komory wewnętrznej': 'материал камеры', 'kuipmateriaal': 'материал камеры', 'material vnitrniho prostoru': 'материал камеры', 'materiál vnitřního prostoru': 'материал камеры', 'tub material': 'материал камеры',
  '3. beladungsebene': '3-й уровень', 'trzeci poziom zaladunku': '3-й уровень', 'trzeci poziom załadunku': '3-й уровень', 'derde laadniveau': '3-й уровень', '3. zasuvka': '3-й уровень', '3. zásuvka': '3-й уровень', '3rd rack': '3-й уровень',
  'spezielle reinigungszone im oberkorb': 'зона для стекла', 'dodatkowa strefa czyszczaca w gornym koszu': 'зона для стекла', 'speciale reinigingszone in de bovenste korf': 'зона для стекла', 'specialni myci zona v hornim kosi': 'зона для стекла', 'speciální mycí zóna v horním koši': 'зона для стекла',
  'anzahl der klappstacheln im oberkorb': 'складные держатели (верх)', 'ilosc skladanych stojakow w gornym koszu': 'складные держатели (верх)', 'neerklapbare bordenhouders bovenkorf': 'складные держатели (верх)', 'pocet sklopnych trnu v hornim kosi': 'складные держатели (верх)', 'number of flip tines in upper rack': 'складные держатели (верх)',
  'anzahl der klappstacheln im unterkorb': 'складные держатели (низ)', 'ilosc skladanych stojakow w dolnym koszu': 'складные держатели (низ)', 'neerklapbare bordenhouders onderkorf': 'складные держатели (низ)', 'pocet sklopnych trnu v dolnim kosi': 'складные держатели (низ)', 'number of flip tines in lower rack': 'складные держатели (низ)',
  'anzahl der tassenablagen im oberkorb': 'полочки для чашек (верх)', 'ilosc polek na filizanki w gornym koszu': 'полочки для чашек (верх)', 'aantal kopjeshouders in de bovenste korf': 'полочки для чашек (верх)', 'pocet etazeru na salky v hornim kosi': 'полочки для чашек (верх)',
  'anzahl der tassenablagen im unterkorb': 'полочки для чашек (низ)', 'ilosc polek na filizanki w dolnym koszu': 'полочки для чашек (низ)', 'aantal kopjeshouders in de onderste korf': 'полочки для чашек (низ)', 'pocet etazeru na salky v dolnim kosi': 'полочки для чашек (низ)',
  'tur offnung durch antippen': 'открывание нажатием', 'türöffnung durch antippen': 'открывание нажатием', 'otwieranie urzadzenia przez nacisniecie drzwiczek': 'открывание нажатием', 'openassist: deur openen met een duwtje': 'открывание нажатием', 'asistent otevirani openassist': 'открывание нажатием',
  'tft-display': 'TFT-дисплей', 'wyswietlacz tft': 'TFT-дисплей', 'tft display': 'TFT-дисплей',
  'programmstatus-anzeige': 'индикация статуса', 'wskaznik stanu programu': 'индикация статуса', 'programmastatus-indicatie': 'индикация статуса', 'indikace stavu programu': 'индикация статуса', 'program status indication': 'индикация статуса',
  'startzeitvorwahl max. (h)': 'отсрочка старта (ч)', 'opoznienie czasu startu max.(h)': 'отсрочка старта (ч)', 'maximale tijd voorprogrammering (uren)': 'отсрочка старта (ч)', 'casova predvolba max. (h)': 'отсрочка старта (ч)', 'start delay time max (h)': 'отсрочка старта (ч)',
  'wasserzufuhrung': 'подача воды', 'wasserzuführung': 'подача воды', 'podlaczenie wody': 'подача воды', 'podłączenie wody': 'подача воды', 'watertoevoer': 'подача воды', 'privod vody': 'подача воды', 'přívod vody': 'подача воды', 'entrada de agua': 'подача воды', 'entrada de água': 'подача воды', 'water intake': 'подача воды',
  'wassertank': 'бак воды', 'pojemnik na wode': 'бак воды', 'pojemnik na wodę': 'бак воды', 'waterreservoir': 'бак воды', 'zasobnik na vodu': 'бак воды', 'zásobník na vodu': 'бак воды', 'deposito de agua': 'бак воды', 'depósito de água': 'бак воды', 'watertank': 'бак воды',
  'dampf-technologie': 'технология пара', 'technologia pary': 'технология пара', 'extra stoomfunctionaliteiten': 'технология пара', 'parni technologie': 'технология пара', 'parní technologie': 'технология пара', 'tecnologia de vapor': 'технология пара', 'steam technology': 'технология пара',
  'beheizungsarten': 'режимы нагрева', 'sposoby grzania': 'режимы нагрева', 'verwarmingssystemen': 'режимы нагрева', 'druhy ohrevu': 'режимы нагрева', 'modos de aquecimento': 'режимы нагрева', 'heating types': 'режимы нагрева',
  'heizarten kombinierbar mit mikrowellenfunktion': 'режимы с СВЧ', 'funkcje grzania z zastosowaniem funkcji mikrofal': 'режимы с СВЧ', 'verwarmingsmethoden te combineren met magnetronfunctie': 'режимы с СВЧ', 'druhy ohrevu kombinovatelne s mikrovlnnou funkci': 'режимы с СВЧ', 'modos de aquecimento combinaveis com a funcao de micro-ondas': 'режимы с СВЧ',
  'heizarten, welche nur uber die home connect app angewahlt werden konnen': 'режимы только через приложение', 'heizarten, welche nur über die home connect app angewählt werden können': 'режимы только через приложение', 'tryby grzania dostepne tylko za pomoca aplikacji home connect': 'режимы только через приложение', 'verwarmingsmethoden via home connect-app': 'режимы только через приложение', 'druhy ohrevu pouze prostrednictvim aplikace home connect': 'режимы только через приложение', 'modos de aquecimento apenas via app home connect': 'режимы только через приложение', 'heating methods only via home connect app': 'режимы только через приложение',
  'ruhen lassen': 'томление', 'pozwol odpoczac': 'томление', 'pozwól odpocząć': 'томление', 'laten rusten': 'томление', 'nechte odpocivat': 'томление', 'nechte odpočívat': 'томление', 'repousar': 'томление', 'let rest': 'томление',
  'anzahl teller maximal': 'макс. тарелок', 'maksymalna ilosc talerzy referencyjnych': 'макс. тарелок', 'max. aantal borden': 'макс. тарелок', 'maximalni pocet taliru': 'макс. тарелок', 'numero maximo de pratos': 'макс. тарелок',
  'fassungsvermogen: espressotassen': 'макс. чашек эспрессо', 'fassungsvermögen: espressotassen': 'макс. чашек эспрессо', 'maksymalna ilosc filizanek do espresso': 'макс. чашек эспрессо', 'max. aantal espressokopjes': 'макс. чашек эспрессо', 'objem: salky na espreso': 'макс. чашек эспрессо', 'numero maximo de chavenas de cafe': 'макс. чашек эспрессо',
  'maximale beladung': 'макс. загрузка', 'capacity load (max)': 'макс. загрузка', 'max. draagvermogen': 'макс. загрузка', 'capacidade de carga': 'макс. загрузка',
  'nettofassungsvermogen': 'объём', 'nettofassungsvermögen': 'объём', 'pojemnosc netto': 'объём', 'pojemność netto': 'объём', 'netto inhoud': 'объём', 'objem netto': 'объём', 'capacidade': 'объём',
  'griffart': 'тип ручки', 'typ uchwytu': 'тип ручки', 'type handgreep': 'тип ручки', 'typ madla': 'тип ручки', 'tipo de puxador': 'тип ручки',
  'maximale beladungsmenge': 'макс. загрузка', 'wielkosc w kg dla programu eco przy pelnym zaladunku (ue 2017/1369)': 'макс. загрузка',
  'energieverbrauch des eco-programms pro betriebszyklus in kwh (eu 2017/1369)': 'расход энергии за цикл (кВт·ч)', 'pobor energii w kwh na cykl programu eco (ue 2017/1369)': 'расход энергии за цикл (кВт·ч)', 'spotreba energie eco programu v kwh na cyklus': 'расход энергии за цикл (кВт·ч)', 'the energy consumption of the eco programme in kwh per cycle': 'расход энергии за цикл (кВт·ч)',
  'wasserverbrauch in litern im eco 50°c programm pro betriebszyklus (eu 2017/1369)': 'расход воды за цикл (л)', 'zuzycie wody w litrach na cykl programu eco': 'расход воды за цикл (л)', 'waterverbruik ecoprogramma': 'расход воды за цикл (л)', 'spotreba vody eco programu v litrech na cyklus': 'расход воды за цикл (л)', 'the water consumption of the eco programme in liters per cycle': 'расход воды за цикл (л)',
  'abmessungen des gerates (h x b x t)': 'габариты (В×Ш×Г)', 'abmessungen des gerätes (h x b x t)': 'габариты (В×Ш×Г)', 'wymiary urzadzenia (wxsxg)': 'габариты (В×Ш×Г)', 'wymiary urządzenia (WxSxG)': 'габариты (В×Ш×Г)', 'afmetingen apparaat (hxbxd)': 'габариты (В×Ш×Г)', 'rozmery spotrebice': 'габариты (В×Ш×Г)', 'rozměry spotřebiče': 'габариты (В×Ш×Г)', 'dimensoes do produto': 'габариты (В×Ш×Г)', 'dimensões do produto': 'габариты (В×Ш×Г)', 'dimensions': 'габариты (В×Ш×Г)',
  'abmessungen des verpackten gerates': 'габариты упаковки', 'abmessungen des verpackten gerätes': 'габариты упаковки', 'wymiary zapakowanego urzadzenia (wxsxg) (mm)': 'габариты упаковки', 'wymiary zapakowanego urządzenia (WxSxG) (mm)': 'габариты упаковки', 'afmetingen inclusief verpakking (hxbxd)': 'габариты упаковки', 'rozmery zabaleneho spotrebice (v x s x h)': 'габариты упаковки', 'rozměry zabaleného spotřebice (v x š x h)': 'габариты упаковки', 'dimensoes do produto embalado': 'габариты упаковки', 'dimensões do produto embalado': 'габариты упаковки', 'dimensions of the packed product (hxwxd)': 'габариты упаковки',
  'nischenhohe minimal': 'мин. высота ниши', 'nischenhöhe minimal': 'мин. высота ниши', 'minimalna wysokosc instalacyjna (mm)': 'мин. высота ниши', 'minimalna wysokość instalacyjna (mm)': 'мин. высота ниши', 'minimale nishoogte': 'мин. высота ниши', 'minimalni vyska niky': 'мин. высота ниши', 'minimální výška niky': 'мин. высота ниши', 'altura minima de instalacao': 'мин. высота ниши', 'altura mínima de instalação': 'мин. высота ниши', 'minimum height for installation': 'мин. высота ниши',
  'nischenhohe maximal': 'макс. высота ниши', 'nischenhöhe maximal': 'макс. высота ниши', 'maksymalna wysokosc niszy': 'макс. высота ниши', 'maksymalna wysokość niszy': 'макс. высота ниши', 'maximale nishoogte': 'макс. высота ниши', 'maximalni vyska niky': 'макс. высота ниши', 'maximální výška niky': 'макс. высота ниши', 'altura maxima de instalacao': 'макс. высота ниши', 'altura máxima de instalação': 'макс. высота ниши', 'maximum height for installation': 'макс. высота ниши',
  'nischenbreite minimal': 'мин. ширина ниши', 'minimalna szerokosc instalacyjna (mm)': 'мин. ширина ниши', 'minimale nisbreedte': 'мин. ширина ниши', 'minimalni sirka niky': 'мин. ширина ниши', 'largura minima de instalacao': 'мин. ширина ниши', 'minimum width for installation': 'мин. ширина ниши',
  'nischenbreite maximal': 'макс. ширина ниши', 'maksymalna szerokosc niszy': 'макс. ширина ниши', 'maximale nisbreedte': 'макс. ширина ниши', 'maximalni sirka niky': 'макс. ширина ниши', 'largura maxima de instalacao': 'макс. ширина ниши', 'maximum width for installation': 'макс. ширина ниши',
  'nischentiefe': 'глубина ниши', 'glębokosc instalacyjna (mm)': 'глубина ниши', 'głębokość instalacyjna (mm)': 'глубина ниши', 'nisdiepte': 'глубина ниши', 'hloubka niky': 'глубина ниши', 'profundidade de instalacao': 'глубина ниши', 'depth for installation': 'глубина ниши',
  'nischenmasse fur installation mm (hxbxt)': 'ниша (В×Ш×Г)', 'nischenmaße für installation mm (hxbxt)': 'ниша (В×Ш×Г)', 'wymagana przestrzen instalacyjna (wxsxg)': 'ниша (В×Ш×Г)', 'inbouwafmetingen (hxbxd)': 'ниша (В×Ш×Г)', 'pozadovana velikost otvoru pro instalaci (v x s x h)': 'ниша (В×Ш×Г)', 'dimensoes do nicho para instalacao (axlxp)': 'ниша (В×Ш×Г)', 'required niche size for installation (hxwxd)': 'ниша (В×Ш×Г)',
  'integriertes zubehor': 'комплектация', 'integriertes zubehör': 'комплектация', 'wyposazenie standardowe': 'комплектация', 'wyposażenie standardowe': 'комплектация', 'meegeleverde toebehoren': 'комплектация', 'dodavane prislusenstvi': 'комплектация', 'dodávané příslušenství': 'комплектация', 'acessorios incluidos': 'комплектация', 'acessórios incluídos': 'комплектация', 'included accessories': 'комплектация',
  '1 x backblech emailliert': '1 эмалированный противень', '1 x emaliowana blacha do pieczenia': '1 эмалированный противень', '1 x geemailleerd bakblik': '1 эмалированный противень', '1 x smaltovany plech': '1 эмалированный противень', '1 x tabuleiro esmaltado': '1 эмалированный противень',
  '1 x kombirost': '1 решётка', '1 x ruszt kombinowany': '1 решётка', '1 x combi rooster': '1 решётка', '1 x kombinovany rost': '1 решётка', '1 x grelha': '1 решётка', '1 x grid': '1 решётка', '1 x rooster': '1 решётка', '1 x rost': '1 решётка',
  '1 x universalpfanne': '1 универсальный противень', '1 x brytfanka (blacha) uniwersalna': '1 универсальный противень', '1 x universele braadslede': '1 универсальный противень', '1 x univerzalni panev': '1 универсальный противень', '1 x assadeira universal': '1 универсальный противень', '1 x universal pan': '1 универсальный противень',
  '1 x air fry & grillblech': '1 противень Air Fry', '1 x blacha air fry': '1 противень Air Fry', '1 x air fry bakplaat': '1 противень Air Fry', '1 x pecici plech air fry': '1 противень Air Fry', '1 x assadeira air fry': '1 противень Air Fry',
  '1 x schwamm': '1 губка', '1 x gabka': '1 губка', '1 x gąbka': '1 губка', '1 x spons': '1 губка', '1 x myci houba': '1 губка', '1 x mycí houba': '1 губка', '1 x esponja': '1 губка', '1 x sponge': '1 губка',
  '1 x dampfbehalter, gelocht, grosse l': '1 паросборник с отв. L', '1 x dampfbehälter, gelocht, größe l': '1 паросборник с отв. L', '1 x pojemnik do gotowan. na parze perfor., l': '1 паросборник с отв. L', '1 x zasobnik pary, derovany, velikost l': '1 паросборник с отв. L',
  '1 x dampfbehalter, ungelocht, grosse l': '1 паросборник без отв. L', '1 x dampfbehälter, ungelocht, größe l': '1 паросборник без отв. L', '1 x pojemnik do goto. na parze nieperfor., l': '1 паросборник без отв. L', '1 x zasobnik pary, nederovany, velikost l': '1 паросборник без отв. L',
  '1 x ede behalter-gn1/2-gelocht-40 mm tief': '1 паросборник GN1/2 с отв.', '1 x ede behälter-gn1/2-gelocht-40 mm tief': '1 паросборник GN1/2 с отв.', '1 x sts tray-gn1/2-punched-40 mm deep': '1 паросборник GN1/2 с отв.',
  '1 x ede behalter-gn1/2-ungelocht-40 mm tief': '1 паросборник GN1/2 без отв.', '1 x ede behälter-gn1/2-ungelocht-40 mm tief': '1 паросборник GN1/2 без отв.', '1 x sts tray-gn1/2-unpunched-40 mm deep': '1 паросборник GN1/2 без отв.',
  '1 x einschubrost': '1 решётка', '1 x vkladaci rost': '1 решётка',
  'gebrauchsanweisungen': 'инструкции в комплекте', 'dolaczone instrukcje obslugi': 'инструкции в комплекте', 'dołączone instrukcje obsługi': 'инструкции в комплекте', 'meegeleverde gebruikershandleidingen': 'инструкции в комплекте', 'prilozene uzivatelske prirucky': 'инструкции в комплекте', 'přiložené uživatelské příručky': 'инструкции в комплекте', 'manuais de instrucoes incluidos': 'инструкции в комплекте', 'manuais de instruções incluídos': 'инструкции в комплекте', 'included user manuals': 'инструкции в комплекте',
  'steckerart': 'тип вилки', 'rodzaj wtyczki': 'тип вилки', 'type stekker': 'тип вилки', 'typ zastrcky': 'тип вилки', 'typ zástrčky': 'тип вилки', 'tipo de ficha': 'тип вилки', 'plug type': 'тип вилки',
  'schuko-/gardy mit erdung': 'вилка Schuko с заземлением', 'wtyczka schuko/gardy z uziemieniem': 'вилка Schuko с заземлением', 'zalita zastrcka s uzemnenim': 'вилка с заземлением', 'zalitá zástrčka s uzemněním': 'вилка с заземлением', 'ficha schuko/gardy c/ terra': 'вилка Schuko с заземлением', 'gardy plug w/ earthing': 'вилка с заземлением',
  'ohne stecker (anschluss durch elektrofachkraft)': 'без вилки (подключение электриком)', 'brak wtyczki (podlaczenie elektryczne przez elektryka)': 'без вилки (подключение электриком)', 'stekker niet standaard meegeleverd (aansluiten door elektricien)': 'без вилки (подключение электриком)', 'bez zastrcky (elektricke pripojeni elektrikarem)': 'без вилки (подключение электриком)', 'sem ficha (necessario eletricista para ligacao eletrica)': 'без вилки (подключение электриком)', 'no plug (electrical connection by electrician)': 'без вилки (подключение электриком)',
  'anschlusskabelart': 'тип кабеля', 'rodzaj kabla przylaczeniowego': 'тип кабеля', 'aansluitkabel': 'тип кабеля', 'typ pripojovaciho kabelu': 'тип кабеля', 'tipo de cabo de ligacao': 'тип кабеля', 'connecting cable type': 'тип кабеля',
  '1-phase': '1 фаза', '1-fase': '1 фаза', '1-fazowe': '1 фаза', '1 fase': '1 фаза', '1-phase, neutralleiter': '1 фаза + нейтраль', '1-fase, neutrale geleider': '1 фаза + нейтраль', '1-fazowe, przewod neutralny': '1 фаза + нейтраль', '1 faze, neutralni vodic': '1 фаза + нейтраль', '1 fase, neutro': '1 фаза + нейтраль', '1-phase, neutral conductor': '1 фаза + нейтраль',
  'home connect features': 'функции Home Connect', 'funkcje home connect': 'функции Home Connect', 'home connect toepassingen': 'функции Home Connect', 'funkce home connect': 'функции Home Connect', 'caracteristicas da home connect': 'функции Home Connect',
  'remote diagnostics, remote monitoring und control': 'удалённая диагностика, мониторинг, управление', 'iservice - zdalna diagnostyka, zdalna kontrola i sterowanie': 'удалённая диагностика, мониторинг, управление', 'remote diagnostics, bediening op afstand': 'удалённая диагностика, управление', 'vzdaleny servis, vzdalene monitorovani a ovladani': 'удалённая диагностика, мониторинг, управление', 'iservice (diagnostico remoto), monitorizacao e controlo a distancia': 'удалённая диагностика, мониторинг, управление', 'iservice remote, remote monitoring and control': 'удалённая диагностика, мониторинг, управление', 'remote monitoring und control': 'удалённый мониторинг и управление', 'remote monitoring and control': 'удалённый мониторинг и управление', 'zdalna kontrola i sterowanie': 'удалённый мониторинг и управление', 'bediening op afstand': 'удалённое управление', 'vzdalene monitorovani a ovladani': 'удалённый мониторинг и управление', 'monitorizacao e controlo a distancia': 'удалённый мониторинг и управление',
  'programme die ausschliesslich uber die homeconnect app verfugbar sind': 'программы только через приложение', 'programme die ausschließlich über die homeconnect app verfügbar sind': 'программы только через приложение', 'opcje dodatkowe dostepne za pomoca aplikacji home connect': 'программы только через приложение', 'add-on functies via home appliance-app': 'программы только через приложение', 'doplnkove funkce dostupne v aplikaci home connect': 'программы только через приложение', 'add-on functions via home connect app': 'программы только через приложение',
  'kochassistent in der home connect app': 'помощник готовки в приложении', 'asystent gotowania w aplikacji home connect': 'помощник готовки в приложении', 'kookassistent in de home connect-app': 'помощник готовки в приложении', 'cooking assistant v aplikaci home connect': 'помощник готовки в приложении', 'assistente de receitas na aplicacao home connect': 'помощник готовки в приложении', 'cooking-assistant in home connect app': 'помощник готовки в приложении',
  'sprachsteuerung uber sprachassistent': 'голосовое управление', 'sprachsteuerung über sprachassistent': 'голосовое управление', 'sterowanie glosowe za pomoca asystenta glosowego': 'голосовое управление', 'spraakbesturing via spraakassistent': 'голосовое управление', 'ovladani hlasem pomoci hlasoveho asistenta': 'голосовое управление', 'controlo por voz atraves de um assistente de voz': 'голосовое управление', 'voice control via voice assistant': 'голосовое управление',
  'ja (verfugbar mit verbundenem homce connect account)': 'да (нужен аккаунт Home Connect)', 'ja (verfügbar mit verbundenem homce connect account)': 'да (нужен аккаунт Home Connect)', 'tak (dostepne z polaczonym kontem home connect)': 'да (нужен аккаунт Home Connect)', 'ja (beschikbaar met gekoppeld home connect-account)': 'да (нужен аккаунт Home Connect)', 'ano (k dispozici s pripojenym uctem home connect)': 'да (нужен аккаунт Home Connect)', 'sim (disponivel via app home connect)': 'да (нужен аккаунт Home Connect)', 'yes (available with connected home connect account)': 'да (нужен аккаунт Home Connect)',
  'automatische tur offnung uber sprachsteuerung': 'авто открывание голосом', 'automatische türöffnung über sprachsteuerung': 'авто открывание голосом', 'openassist - otwieranie drzwi ze sterowaniem glosowym': 'авто открывание голосом', 'openassist - deur openen met spraakbesturing': 'авто открывание голосом', 'automaticke otevirani dveri pomoci hlasoveho ovladani': 'авто открывание голосом', 'abertura automatica da porta por controlo por voz': 'авто открывание голосом', 'automatic door opening via voice control': 'авто открывание голосом',
  'speicher fur individuelle einstellungen (1 einstellung)': 'память настроек', 'speicher für individuelle einstellungen (1 einstellung)': 'память настроек', 'funkcja memory z mozliwoscia indywidualnego ustawienia (1 ustawienie)': 'память настроек', 'geheugenfunctie voor individuele settings (1 instelling)': 'память настроек', 'pamet pro individualni nastaveni (1 nastaveni)': 'память настроек', 'memoria de definicoes individuais (1 definicao)': 'память настроек',
  'crisp funktion': 'функция Crisp', 'funkcja crisp': 'функция Crisp', 'crisp-functie': 'функция Crisp', 'funkce crisp': 'функция Crisp', 'funcao crisp': 'функция Crisp', 'crisp function': 'функция Crisp',
  'schnellvorheizen': 'быстрый разогрев', 'szybkie nagrzewanie': 'быстрый разогрев', 'snel voorverwarmen': 'быстрый разогрев', 'rychly predehrev': 'быстрый разогрев', 'rychlý předehřev': 'быстрый разогрев', 'pre-aquecimento rapido': 'быстрый разогрев', 'pré-aquecimento rápido': 'быстрый разогрев', 'less time needed for preheating': 'быстрый разогрев',
  'kein vorheizen dank coolstart': 'холодный старт', 'funzione': 'функция'
};
Object.assign(TR, {
 'weiß':'белый','biały':'белый','freistehend':'отдельностоящий','frontlader':'фронтальная загрузка',
 'flächenbündig':'вровень со столешницей','getrennt':'раздельная','alle kochzonen':'все зоны нагрева',
 '1 kabelloser sensor':'1 беспроводной сенсор','abschaltung nach inaktivitätsdauer':'отключение после периода бездействия',
 'ober-/unterhitze':'верхний и нижний жар','ober-/unterhitze sanft':'щадящий верхний и нижний жар',
 'unterhitze':'нижний жар','dörren':'сушка','intensivhitze':'интенсивный жар','sanftgaren':'томление',
 'warmhalten':'поддержание температуры','dampfstoß zum backen und braten':'подача пара для выпекания и жарки',
 '1-fach auszug':'одноуровневые телескопические направляющие','backsensor mit zeitprognose':'сенсор выпечки с прогнозированием времени',
 'wandmontage':'настенный монтаж','abluft':'отвод','umluft':'циркуляция','touch-steuerung':'сенсорное управление',
 'schnell/mix':'быстрая / смешанное бельё','schleudern / abpumpen':'отжим / слив','start / pause mit nachlegefunktion':'старт / пауза с дозагрузкой',
 'odświeżanie zimne 1 sztuka ubrania':'холодное освежение 1 предмета одежды','odświeżanie zimne 5 sztuk ubrań':'холодное освежение 5 предметов одежды',
 'silence 50°c':'тихая 50°C','kurz 60°c':'короткая 60°C','speed 45°c':'быстрая 45°C',
 'maschinenpflege':'уход за машиной','rechts wechselbar':'справа, перенавешиваемая дверь','3-fach verglasung':'тройное остекление',
 'vertikaler stangengriff':'вертикальная ручка-штанга','hydrolytisch':'гидролизная',
 'geschäumte milch':'молочная пена','warme milch':'тёплое молоко','heißwasser':'горячая вода',
 'stärke':'крепость','flachscharnier mit softeinzug':'плоские шарниры с доводчиком','made in germany':'сделано в Германии',
 'wall-mounted':'настенный монтаж','convertible':'отвод или циркуляция'
});
const TR_KEYS = Object.keys(TR).sort((a, b) => b.length - a.length);
const normTr = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function trText(s) {
  const t = clean(s);
  if (!t) return '';
  const k = normTr(t);
  if (TR[k]) return TR[k];
  if (/[,;]/.test(t)) return t.split(/\s*[,;]\s*/).map(x => trText(x)).join(', ');
  let out = t;
  for (const key of TR_KEYS) {
    if (key.length < 3) continue;
    const isWord = /^[a-z0-9 ]+$/.test(key);
    const re = new RegExp(isWord ? '\\b' + escRe(key) + '\\b' : escRe(key), 'gi');
    out = out.replace(re, TR[key]);
  }
  return out;
}

/* ============================ УТИЛИТЫ ============================ */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const L2C = { C: 'С', c: 'с', O: 'О', o: 'о', A: 'А', a: 'а', E: 'Е', e: 'е', P: 'Р', p: 'р', H: 'Н', K: 'К', k: 'к', M: 'М', T: 'Т', t: 'т', B: 'В', y: 'у', x: 'х' };
const normName = s => String(s || '').normalize('NFC').replace(/[\p{L}\p{N}]+/gu, word => /[а-яё]/i.test(word) ? word.replace(/[CcOoAaEePpHKkMTtByx]/g, ch => L2C[ch] || ch) : word).replace(/[«»"']/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').replace(/ё/g, 'е').trim().toLowerCase();
const nums = s => { const m = String(s == null ? '' : s).replace(/,/g, '.').match(/\d+(?:\.\d+)?/g); return m ? m.map(Number) : []; };
const num1 = s => { const a = nums(s); return a.length ? a[0] : null; };
function fixPresence(v) {
  const t = clean(v);
  const low = t.toLowerCase().replace(/[ecoapxykmhtb]/g, ch => ({ e: 'е', c: 'с', o: 'о', a: 'а', p: 'р', x: 'х', y: 'у', k: 'к', m: 'м', h: 'н', t: 'т', b: 'ь' }[ch] || ch));
  if (low === 'есть') return 'Есть';
  if (low === 'нет') return 'Нет';
  return t;
}
function textOf(el) {
  if (!el) return '';
  const c = el.cloneNode(true);
  c.querySelectorAll('script,style,svg,.glossary-tooltip,.glossary-tooltip__icon,.sc-chip,.sc-status,.sc-inline').forEach(n => n.remove());
  return c.textContent.replace(/\s+/g, ' ').trim();
}
function cellValue(el) {
  const t = textOf(el);
  if (t) return fixPresence(t);
  const img = el.querySelector('img[alt]');
  if (img) { const a = clean(img.getAttribute('alt')); if (/^есть$/i.test(a)) return 'Есть'; if (/^нет$/i.test(a)) return 'Нет'; return a; }
  return '';
}
const YES = /^(да|есть|yes|ja|tak|ano|sim|oui|evet|true|\+)(\s|,|$)/i;
const NO = /^(нет|nein|nie|ne|não|nao|no|non|hayır|false|—|-)(\s|,|$)/i;
const NA = /^(nicht zutreffend|nie dotyczy|n\/a|neplatí|não disponível|indisponível|brak|not applicable|general\.n_a|-|—)$/i;
const isYes = s => YES.test(clean(s));
const isNo = s => NO.test(clean(s));
const isNA = s => NA.test(clean(s));
function setEq(a, b, tol) {
  if (!a.length || a.length !== b.length) return false;
  const used = b.map(() => false);
  return a.every(x => { const i = b.findIndex((y, j) => !used[j] && Math.abs(x - y) <= tol); if (i < 0) return false; used[i] = true; return true; });
}
function getBy(map, names) {
  for (const n of names) { const nn = normName(n); for (const k of Object.keys(map)) if (normName(k) === nn && map[k] != null && map[k] !== '') return map[k]; }
  return null;
}

/* ============================ МОДЕЛИ ============================ */
const MODEL_RE = /^[A-Z]{2}\d[A-Z0-9]{5,11}$/;
function modelsFromTitle(title) {
  const out = [];
  const s = String(title || '').replace(/\([^)]*\)/g, ' ');
  const re = /([A-Z]{2})\s?(\d{2,3})\s?([A-Z0-9]{2,8})/g;
  let m;
  while ((m = re.exec(s))) { const cand = (m[1] + m[2] + m[3]).toUpperCase(); if (MODEL_RE.test(cand) && !out.includes(cand)) out.push(cand); }
  return out;
}
function modelFromSlug(pathname) {
  const m = String(pathname || '').match(/\/([a-z0-9\-_]+)\.html/i);
  if (!m) return [];
  const slug = m[1];
  const mm = slug.match(/siemens[-_]([a-z0-9\-_]+)/i);
  const cand = (mm ? mm[1] : slug).replace(/[-_]/g, '').toUpperCase();
  if (MODEL_RE.test(cand)) return [cand];
  const out = [];
  (cand.match(/[A-Z]{2}\d{2}[A-Z0-9]{4,10}/g) || []).forEach(h => { if (MODEL_RE.test(h) && !out.includes(h)) out.push(h); });
  return out;
}
function resolveModels(title,pathname,isSet=false) {
  const named=modelsFromTitle(title),slug=modelFromSlug(pathname);
  if(isSet)return [...new Set([...named,...slug])];
  if(named.length===1)return named;
  if(named.length>1)return slug.length===1&&named.includes(slug[0])?slug:[];
  return slug;
}
function modelType(m, title='') {
  if (/weinkühl|wine cooler|винный шкаф/i.test(title)) return 'wine';
  if (/^KU/.test(m) && !/wein|wine|винный/i.test(title) && title) return 'fridge';
  if (/^(HB25D|HB26D|CD|HS)/.test(m)) return 'steamer';
  if (/^(HB|HM|HR|CS|CM|HN)/.test(m)) return 'oven';
  if (/^(CE|BE|BF|FF|CF)/.test(m)) return 'micro';
  if (/^(CT|TI|TE|TK)/.test(m)) return 'coffee';
  if (/^(EX|ET|EH|EA|ER|EZ|EP|EC|ED|EU)/.test(m)) return 'hob';
  if (/^(LC|LF|LI|LB|LD|LU|LZ|LR)/.test(m)) return 'hood';
  if (/^KU/.test(m)) return 'wine';
  if (/^(KI|KG|KA|KS|GS|GU|GI|KF)/.test(m)) return 'fridge';
  if (/^(WG|WM|WI|WU)/.test(m)) return 'washer';
  if (/^(WQ|WT|WR)/.test(m)) return 'dryer';
  if (/^(SN|SR|SX|SK)/.test(m)) return 'dish';
  if (/^(BI|HW)/.test(m)) return 'warming';
  return 'other';
}
const GROUP_TYPE = [
  [/ВАРОЧНОЙ ПАНЕЛИ/i, 'hob'], [/ДУХОВОГО ШКАФА/i, 'oven'], [/КОФЕМАШИНЫ/i, 'coffee'],
  [/МИКРОВОЛНОВКИ/i, 'micro'], [/СТИРАЛЬНОЙ МАШИНЫ/i, 'washer'], [/СУШИЛЬНОЙ МАШИНЫ/i, 'dryer'],
  [/ПОСУДОМОЕЧНОЙ/i, 'dish'], [/ПАРОВАРКИ/i, 'steamer'], [/ПОДОГРЕВАТЕЛЯ/i, 'warming']
];

/* ============================ ПОЛЯ ============================ */
const F = (id, grp, ours, off, kind, extra) => Object.assign({ id, grp, namesOurs: ours, namesOff: off || [], kind: kind || 'text' }, extra || {});
const DIMS_OFF = ['Abmessungen des Gerätes (H x B x T)', 'Wymiary urządzenia (WxSxG)', 'Afmetingen apparaat (hxbxd)', 'Rozměry spotřebiče', 'Dimensões do produto', 'Dimensions'];
const PACK_OFF = ['Abmessungen des verpackten Gerätes', 'Wymiary zapakowanego urządzenia (WxSxG) (mm)', 'Afmetingen inclusief verpakking (hxbxd)', 'Rozměry zabaleného spotřebice (v x š x h)', 'Dimensões do produto embalado', 'Dimensions of the packed product (HxWxD)'];
const SPEC_FIELDS = [
  F('series', 'any', ['Серия'], [], 'series'),
  F('color', 'any', ['Цвет', 'Цвет комплекта'], ['Farbe', 'Gehäusefarbe/-material', 'Color body', 'Kolor', 'Kleur', 'Barva spotřebiče', 'Cor', 'Colour of appliance'], 'color'),
  F('width', 'any', ['Ширина, см'], ['Gerätebreite', 'Szerokość', 'Breedte', 'Šířka', 'Largura', 'Width'], 'dimW'),
  F('height', 'any', ['Высота, см'], [], 'dimH'),
  F('depth', 'any', ['Глубина, см'], [], 'dimD'),
  F('pack', 'any', ['Габариты в упаковке (ВхШхГ)', 'Высота упаковки, см', 'Ширина упаковки, см', 'Глубина упаковки, см'], PACK_OFF, 'pack'),
  F('weight', 'any', ['Вес, кг', 'Вес нетто, кг'], ['Nettogewicht', 'Ciężar netto', 'Hmotnost netto', 'Peso líquido', 'Weight'], 'num'),
  F('power', 'any', ['Мощность подключения, Вт', 'Мощность подключения, кВт', 'Мощность, Вт'], ['Anschlusswert', 'Moc przyłączeniowa', 'Aansluitvermogen', 'Příkon', 'Potência da ligação', 'Connection Rating'], 'power'),
  F('volt', 'any', ['Напряжение, В', 'Напряжение (В)'], ['Spannung', 'Napięcie', 'Spanning', 'Napětí', 'Voltagem', 'Nominal power'], 'range'),
  F('fuse', 'any', ['Предохранители, А', 'Предохранитель, А'], ['Absicherung', 'Natężenie', 'Minimale smeltveiligheid', 'Jištění', 'Protetor de fusível', 'Fuse protection'], 'num'),
  F('cord', 'any', ['Длина сетевого кабеля, м', 'Длина сетевого кабеля, см', 'Длина сетевого шнура, см', 'Длина кабеля, см', 'Длина шнура питания, см'], ['Länge Anschlusskabel', 'Długość kabla przyłączeniowego', 'Lengte elektriciteitssnoer', 'Délka přívodního kabelu', 'Comprimento do cabo de ligação', 'Length electrical supply cord'], 'cord'),
  F('energy', 'any', ['Класс энергопотребления', 'Класс потребления электроэнергии'], ['Energieeffizienzklasse', 'Klasa efektywności energetycznej', 'Energieklasse', 'Třída energetické účinnosti', 'Classe de eficiência energética', 'Energy Efficiency Class', 'Energy efficiency rating'], 'energy'),
  F('child', 'any', ['Защита от детей', 'Функция блокировки от детей', 'Блокировка от детей'], ['Kindersicherung', 'Blokada przed uruchomieniem przez dzieci', 'Kinderslot', 'Dětská pojistka', 'Bloqueio de segurança para crianças', 'Child-proof lock', 'Sicherheitsvorrichtungen', 'Zabezpieczenia', 'Veiligheidssysteem', 'Bezpečnostní zařízení', 'Funções de segurança', 'Safety device'], 'child'),
  F('homeconnect', 'any', ['Управление через приложение (home connect)'], ['Vernetzte Hausgeräte mit Home Connect', 'Urządzenia smart z Home Connect', 'Home Connect', 'Připojené spotřebiče s Home Connect'], 'presence'),
  F('dry_type', 'dryer', ['Тип сушки'], ['Wärmepumpen-Trockner', 'Pompa ciepła'], 'drytype'),
  F('dry_load', 'dryer', ['Загрузка, кг'], ['Maximale Beladungsmenge', 'Wielkość w kg dla programu eco przy pełnym załadunku (UE 2017/1369)'], 'num'),
  F('dry_noise', 'dryer', ['Уровень шума, Дб'], ['Geräuschwert', 'Poziom hałasu'], 'num'),
  F('dry_autodry', 'dryer', ['Автоматическая сушка (auto dry)', 'Контроль влажности белья', 'Интеллектуальная регулировка сушки (auto dry)'], ['Besonders schonende Trocknung mit autoDry', 'Sensor wilgotności autoDry monitorujący proces suszenia'], 'presence'),
  F('dry_intell', 'dryer', ['Интеллектуальная сушка (intelligent dry)'], ['Automatische Programmauswahl mit intelligentDry', 'Smart Dry'], 'presence'),
  F('dry_delay', 'dryer', ['Таймер отсрочки старта'], ['Startzeitvorwahl', 'Funkcja umożliwiająca opóźnienie zakończenia programu'], 'presence'),
  F('dry_antivib', 'dryer', ['Антивибрационная конструкция (anti vibration)'], ['Anti-Vibration-Seitenwände', 'Boczne panele tłumiące wibracje'], 'presence'),
  F('dry_light', 'dryer', ['Подсветка барабана'], ['Innenbeleuchtung', 'Oświetlenie wnętrza'], 'presence'),
  F('dry_selfcond', 'dryer', ['Самоочищающийся конденсатор'], ['Selbstreinigender Kondensator', 'Automatyczne czyszczenie wymiennika ciepła selfCleaning Condenser'], 'presence'),
  F('dry_reload', 'dryer', ['Возможность дозагрузки белья'], ['Nachlegefunktion', 'Opcja dołożenia lub wyjęcia prania w trakcie trwania cyklu'], 'presence'),
  F('dry_condind', 'dryer', ['Индикация заполнения контейнера для конденсата', 'Контейнер для конденсата'], ['Kontrollanzeige "Behälter entleeren"', 'Sygnalizator pełnego zbiornika na skropliny'], 'presence'),
  F('dry_hose', 'dryer', ['Возможность подключения к водопроводу отвода конденсата'], ['Ablauf-Schlauch für Kondenswasser', 'Wąż odpływowy'], 'presence'),
  F('dry_basket', 'dryer', ['Корзина для сушки в комплекте'], ['Wolle-/Schuhkorb', 'Kosz do suszenia wełny lub butów'], 'presence'),
  F('dry_door', 'dryer', ['Дверь навешивается'], ['Türanschlag', 'Otwieranie drzwi'], 'door'),
  F('dry_reverse', 'dryer', ['Функция антисминания'], ['Reversierfunktion', 'Opcja zmiany kierunku obrotów bębna'], 'presence'),
  F('dry_gentle', 'dryer', ['Барабан для бережной сушки (soft dry)'], ['Schongang', 'Program delikatny', 'Opcja delikatnego suszenia'], 'presence'),
  F('dry_filtind', 'dryer', ['Индикация заполнения ворсового фильтра', 'Индикация необходимости замены фильтров', 'Ворсовый фильтр'], ['Verflusungsanzeige', 'Wskaźnik konieczności wyczyszczenia filtra'], 'presence'),
  F('dry_progind', 'dryer', ['Индикация хода программы', 'Тип дисплея', 'Дисплей'], ['Programmablaufanzeige', 'Wskaźnik postępu'], 'display'),
  F('dry_time', 'dryer', ['Сушка по времени'], [], 'pool', { pool: ['zeitprogramm', 'program czasowy', 'time program', 'tijdprogramma'] }),
  F('dry_count', 'dryer', ['Количество программ сушки'], ['Zusätzliche Programme', 'Funkcje dodatkowe'], 'count'),
  F('p_cotton', 'dryer', ['Хлопок'], [], 'pool', { pool: ['baumwolle', 'cotton', 'bawelna', 'bawełna', 'katoen', 'bavlna', 'algodao', 'algodão'] }),
  F('p_synth', 'dryer', ['Синтетика'], [], 'pool', { pool: ['synthetik', 'synthetics', 'syntetyki', 'synthetisch', 'syntetika', 'sinteticos', 'sintéticos'] }),
  F('p_mix', 'dryer', ['Смешанное белье'], [], 'pool', { pool: ['mix', 'mieszane', 'mixed', 'gemengd', 'smisene', 'smíšené', 'mistura'] }),
  F('p_shirts', 'dryer', ['Рубашки / Бизнес'], [], 'pool', { pool: ['hemden', 'blusen', 'koszule', 'shirts', 'bluzki', 'overhemden', 'kosile', 'košile', 'camisas'] }),
  F('p_quick40', 'dryer', ["Супер 40' / Быстрая"], [], 'pool', { pool: ['super 40', 'super40', 'schnellprogramm 40', 'szybki program (40', '40 min'] }),
  F('p_down', 'dryer', ['Подушки / Пух'], [], 'pool', { pool: ['kopfkissen', 'daunen', 'puch', 'odziez puchowa', 'odzież puchowa', 'pillow', 'down', 'perina', 'pluma'] }),
  F('p_delic', 'dryer', ['Тонкое белье', 'Женское белье'], [], 'pool', { pool: ['dessous', 'delicates', 'delikatne', 'fijn wasgoed', 'jemne', 'jemné', 'lingerie'] }),
  F('p_outdoor', 'dryer', ['Верхняя одежда'], [], 'pool', { pool: ['outdoor', 'outdoorbekleidung', 'odziez outdoor', 'odzież outdoor', 'tekstyliow', 'tekstyliów', 'outdoorowy'] }),
  F('p_hygiene', 'dryer', ['Гигиеническая'], [], 'pool', { pool: ['hygiene', 'hygieniczny', 'hygieneplus', 'hygiëne', 'hygiena', 'higiene'] }),
  F('p_sport', 'dryer', ['Спорт'], [], 'pool', { pool: ['sport', 'sportbekleidung', 'sportowy', 'ubran sportowych', 'ubrań sportowych'] }),
  F('p_towels', 'dryer', ['Полотенца'], [], 'pool', { pool: ['handtucher', 'handtücher', 'reczniki', 'ręczniki', 'handdoeken', 'rucniky', 'ručníky', 'toalhas'] }),
  F('p_wool', 'dryer', ['Шерсть'], [], 'pool', { pool: ['wolle', 'welna', 'wełna', 'wol', 'vlna', 'la', 'lã'] }),
  F('hob_type', 'hob', ['Тип поверхности', 'Тип варочной поверхности'], ['Kochfeldart', 'Rodzaj płyty', 'Type kookplaat', 'Typ varné desky', 'Tipo de placa', 'Cooktop type'], 'hobtype'),
  F('hob_mat', 'hob', ['Материал поверхности'], ['Hauptoberflächenmaterial', 'Materiał powierzchni płyty grzewczej', 'Oppervlakmateriaal', 'Materiál desky', 'Material da superfície da placa', 'Basic surface material'], 'material'),
  F('hob_zones', 'hob', ['Количество конфорок'], ['Anzahl der Kochzonen', 'Liczba pól grzewczych', 'Aantal kookzones', 'Počet varných zón, které mohou být použity současně', 'Número de zonas', 'Number of cooking zones'], 'num'),
  F('hob_levels', 'hob', ['Количество ступеней мощности'], ['Anzahl der Leistungsstufen', 'Liczba poziomów mocy', 'Aantal kookstanden', 'Počet stupňů výkonu', 'Número de níveis de potência', 'hotplate control settings'], 'num'),
  F('hob_boost', 'hob', ['Функция усиления мощности (power boost)', 'Увеличение мощности конфорок'], ['Heizungen mit Booster', 'powerBoost', 'Funkcje Boost', 'Funkce Boost', 'heating with booster'], 'boost'),
  F('hob_flex', 'hob', ['Гибкая индукционная зона (flex induction)', 'Зона объединения конфорок (flex zone)', 'Гибкая зона нагрева (flex zone)'], ['Automatisches Vereinen und Trennen der Kochzonen', 'Automatyczne łączenie / rozłączenie stref grzewczych', 'Automatisch samenvoegen/splitsen van kookzones', 'Automatické spojení/oddělení varných zón', 'Automatic linking/ separating of cooking zones'], 'presence'),
  F('hob_timer', 'hob', ['Таймер'], ['Art des Timers', 'Timer', 'Časovač', 'Funções do temporizador'], 'timer'),
  F('hob_keepwarm', 'hob', ['Функция поддержания тепла для всех зон нагрева'], ['Warmhaltestufe', 'Funkcja podtrzymywania ciepła', 'Warmhoudfunctie', 'Funkce udržování tepla', 'Keep warm function'], 'presence'),
  F('hob_quick', 'hob', ['Быстрый запуск (quick start)'], ['Quick Start', 'quickStart', 'Automatické spuštění varu'], 'presence'),
  F('hob_restart', 'hob', ['Функция восстановления настроек (re-start)'], ['Neustart', 'Restart', 'Opnieuw opstarten', 'reStart'], 'presence'),
  F('hob_pan', 'hob', ['Определение наличия посуды'], ['Automatische Zonenauswahl', 'Automatyczny wybór pola', 'Automatische zone selectie', 'Automatický výběr zóny', 'Automatic zone selection'], 'presence'),
  F('hob_fry', 'hob', ['Сенсор жарки (frying sensor plus)'], ['Anti-Anbrenn-Sensor', 'Czujnik smażenia', 'Voorkom aanbranding met de sensor', 'Senzor proti připálení', 'Avoid scorching with frying sensor'], 'fry'),
  F('hob_control', 'hob', ['Тип управления', 'Переключатели', 'Особенности управления', 'Элементы управления'], ['Bedienung', 'Interfejs użytkownika', 'Soort bediening', 'Typ ovládání', 'Interface do utilizador', 'Type of control'], 'control'),
  F('hob_frame', 'hob', ['Дизайн'], ['Einbaudesign', 'Rodzaj obramowania', 'Randafwerking', 'Typ rámečku', 'Tipo de moldura', 'Frame type'], 'frame'),
  F('hob_minwork', 'hob', ['Минимальная толщина столешницы, см'], ['Minimale Höhe der Arbeitsplatte', 'Minimalna grubość blatu roboczego', 'Minimale dikte werkblad', 'Minimální tloušťka pracovní desky', 'Espessura mínima da bancada', 'Minimum worktop thickness'], 'mmcm'),
  F('hob_niche', 'hob', ['Размеры ниши для встраивания (ШхГ), см'], ['Nischenmaße für Installation mm (HxBxT)', 'Wymagana przestrzeń instalacyjna (WxSxG)', 'Inbouwafmetingen (hxbxd)', 'Požadovaná velikost otvoru pro instalaci (v x š x h)', 'Dimensões do nicho para instalação (AxLxP)', 'Required niche size for installation (HxWxD)'], 'niche'),
  F('hob_zsize', 'hob', ['Левая дальняя, см', 'Левая ближняя, см', 'Правая дальняя, см', 'Правая ближняя, см', 'Центральная, см'], ['Größe der Kochzonen', 'Wymiary elementów grzewczych', 'Afmetingen kookzones', 'Rozměry varných zón', 'Dimensões das zonas', 'Dimensions of the heating elements'], 'zsize'),
  F('hob_zpower', 'hob', ['Левая дальняя, кВт', 'Левая ближняя, кВт', 'Правая дальняя, кВт', 'Правая ближняя, кВт', 'Центральная, кВт'], ['Leistung der Kochzonen', 'Moc elementów grzewczych', 'Vermogen van de kookzones', 'Výkon varných zón', 'Potência das zonas', 'Power of the heating elements'], 'zpower'),
  F('oven_vol', 'oven', ['Объем, л', 'Объём, л', 'Внутренний объем, л'], ['Nutzinhalt (des Innenraums)', 'Pojemność użytkowa (komory) - NOWA DYREKTYWA (2010/30/EC)', 'Inhoud', 'Užitný objem (varný prostor) - NOVINKA (2010/30/ES)', 'Volume útil da cavidade', 'Usable volume (of cavity) - NEW (2010/30/EC)', 'Garraumfassungsvermögen', 'Pojemność wnętrza', 'Capacidade da cavidade (l)', 'Objem varného prostoru'], 'num'),
  F('oven_modes', 'oven', ['Количество режимов работы', 'Количество функций'], ['Anzahl Beheizungsarten', 'Ilość rodzajów grzania', 'Aantal verwarmingssystemen', 'Počet druhů ohřevů a kombinací', 'Número de modos de aquecimento', 'Number of heating & combination modes'], 'num'),
  F('oven_temp', 'oven', ['Температурный диапазон, °С', 'Температурный диапазон, °C', 'Диапазон температур, С'], ['Verfügbarer Temperaturbereich', 'Zakres temperatur (°C)', 'Temperatuurbereik', 'Rozsah teploty', 'Intervalo de temperaturas', 'Range of temperature'], 'range'),
  F('oven_clean', 'oven', ['Очистка духовки', 'Очистка'], ['Integriertes Reinigungssystem', 'Zintegrowany system oczyszczania', 'Geïntegreerde reiniging', 'Integrovaný čisticí systém', 'Sistema de limpeza', 'Integrated Cleaning system'], 'clean'),
  F('oven_coolstart', 'oven', ['Функция холодного старта (cool start)'], ['Kein Vorheizen dank coolStart', 'coolStart', 'Função coolStart'], 'presence'),
  F('oven_fast', 'oven', ['Функция быстрый разогрев'], ['Schnellvorheizen', 'Szybkie nagrzewanie', 'Snel voorverwarmen', 'Rychlý předehřev', 'Pré-aquecimento rápido', 'Less time needed for preheating'], 'presence'),
  F('oven_pizza', 'oven', ['Режим для пиццы'], ['Pizzastufe', 'Ustawienie Pizza', 'Pizzastand', 'Nastavení pizza', 'Modo Pizza', 'Pizza setting'], 'presence'),
  F('oven_airfry', 'oven', ['Air Fry'], ['Air-Fry-Funktion', 'Funkcja Air Fry', 'Air fry-functie', 'Funkce Air Fry', 'Modo airFry', 'Air Fry function'], 'presence'),
  F('oven_probe', 'oven', ['Термощуп'], ['Sensoren', 'Czujniki', 'Druh sensoru', 'Sensores', 'Sensors'], 'probe'),
  F('oven_rails', 'oven', ['Телескопические направляющие'], ['Auszugssystem', 'Prowadnice', 'Telescooprails', 'Výsuvný systém', 'Sistema de calhas'], 'rails'),
  F('oven_door', 'oven', ['Дверца духовки с амортизатором'], ['Türanschlag', 'Otwieranie drzwi', 'Deurtype', 'Závěs dvířek', 'Dobradiça da porta', 'Door opening'], 'doorsoft'),
  F('oven_light', 'oven', ['Освещение духовки', 'Освещение', 'Освещение внутренней камеры'], ['Innenbeleuchtung', 'Oświetlenie wnętrza', 'Binnenverlichting', 'Vnitřní osvětlení', 'Iluminação no interior'], 'presence'),
  F('oven_hotair', 'oven', ['Конвекция'], ['Heißluft', 'termoobieg hotAir', 'Hetelucht', 'Horký vzduch', 'Ar quente', 'Hotair'], 'hotair'),
  F('oven_grill', 'oven', ['Гриль с конвекцией', 'Гриль большой площади (vario)', 'Гриль малой площади (vario)', 'Вид гриля'], ['Beheizungsarten', 'Sposoby grzania', 'Verwarmingssystemen', 'Druhy ohřevu', 'Modos de aquecimento', 'Heating Types'], 'grill'),
  F('oven_auto', 'oven', ['Количество автоматических программ (cook control)', 'Количество рецептов автоприготовления', 'Количество автопрограмм', 'Количество программ приготовления'], ['Unterstützende Funktionen', 'System wyboru potrawy', 'Ondersteunende systemen', 'Podpůrné systémy', 'Assistentes de preparação', 'Supporting systems'], 'autocount'),
  F('oven_micro_w', 'oven', ['Мощность микроволн, Вт'], ['Maximale Mikrowellenleistung', 'Maksymalna moc mikrofali', 'Max. magnetronvermogen', 'Max. příkon mikrovlnného ohřevu', 'Nível máximo de potência do micro-ondas', 'Maximum microwave power'], 'num'),
  F('oven_micro_levels', 'oven', ['Количество ступеней мощности'], ['Anzahl der Leistungsstufen', 'Ilość poziomów mocy', 'Aantal vermogensstanden', 'Počet úrovní výkonu', 'Número de níveis de potência'], 'num'),
  F('oven_micro_list', 'oven', ['Мощность микроволн, Вт'], ['Mikrowellen Leistungsstufen (W)', 'Poziom mocy mikrofal (W)', 'Vermogensstanden magnetron', 'Úrovně mikrovlnného výkonu (W)', 'Níveis de potência do micro-ondas'], 'mwlist'),
  F('oven_steam', 'oven', ['Приготовление на пару'], ['Dampf-Technologie', 'Technologia pary', 'Extra stoomfunctionaliteiten', 'Parní technologie', 'Tecnologia de vapor', 'Steam technology'], 'steam'),
  F('oven_tank', 'oven', ['Объем резервуара для воды, л'], ['Wassertank Volumen', 'Pojemność zbiornika na wodę', 'Inhoud waterreservoir', 'Objem zásobníku na vodu', 'Volume do depósito da água', 'Water tank volume'], 'num'),
  F('oven_complect', 'oven', ['Комплектация'], ['Integriertes Zubehör', 'Wyposażenie standardowe', 'Meegeleverde toebehoren', 'Dodávané příslušenství', 'Acessórios incluídos', 'Included accessories'], 'complect'),
  F('dish_install', 'dish', ['Установка'], ['Gerätetyp', 'Sposób zabudowy', 'Type installatie', 'Způsob montáže', 'Installation type'], 'install'),
  F('dish_sets', 'dish', ['Вместимость комплектов'], ['Höchste Anzahl von Maßgedecken (EU 2017/1369)', 'Maksymalna ilość kompletów naczyń', 'Aantal couverts', 'Maximální počet sad nádobí', 'Maximum number of place settings'], 'num'),
  F('dish_noise', 'dish', ['Уровень шума, Дб'], ['Geräuschwert', 'Poziom hałasu', 'Geluidsniveau', 'Emise hluku šířeného vzduchem', 'Airborne acoustical noise emissions'], 'num'),
  F('dish_water', 'dish', ['Расход воды при программе ЭКО, л'], ['Wasserverbrauch in Litern im Eco 50°C Programm pro Betriebszyklus (EU 2017/1369)', 'Zużycie wody w litrach na cykl programu Eco', 'Waterverbruik Ecoprogramma', 'Spotřeba vody eco programu v litrech na cyklus', 'The water consumption of the eco programme in liters per cycle'], 'num'),
  F('dish_energy', 'dish', ['Энергопотребление за цикл при программе ЭКО, кВт·ч'], ['Energieverbrauch des eco-Programms pro Betriebszyklus in kWh (EU 2017/1369)', 'Pobór energii w kWh na cykl programu Eco (UE 2017/1369)', 'Spotřeba energie eco programu v kWh na cyklus', 'The energy consumption of the eco programme in kWH per cycle'], 'num01'),
  F('dish_count', 'dish', ['Количество программ'], ['Programme', 'Wykaz programów', 'Standaardprogramma\'s', 'Seznam programů', 'List of programmes'], 'count'),
  F('dish_zeolith', 'dish', ['Сушка с цеолитом (zeolite)'], ['Trocknungsart', 'Sposób suszenia', 'Droogtechniek', 'Způsob sušení', 'Drying system'], 'zeolith'),
  F('dish_heatex', 'dish', ['Технология сушки теплообменник'], ['Trocknungsart', 'Sposób suszenia', 'Droogtechniek', 'Způsob sušení', 'Drying system'], 'heatex'),
  F('dish_rackmatic', 'dish', ['Переставляемый по высоте верхний короб'], ['Höhenverstellbarer Oberkorb mit Rackmatik', 'rackMatic - regulacja wysokości kosza', 'rackMatic', 'Výškově nastavitelný horní koš rackMatic'], 'presence'),
  F('dish_3rd', 'dish', ['Корзина для столовых приборов'], ['3. Beladungsebene', 'Trzeci poziom załadunku', 'Derde laadniveau', '3. zásuvka', '3rd Rack'], 'thirdrack'),
  F('dish_tub', 'dish', ['Материал внутренней камеры'], ['Werkstoff Innenbehälter (Boden)', 'Materiał komory wewnętrznej', 'Kuipmateriaal', 'Materiál vnitřního prostoru', 'Tub material'], 'material'),
  F('dish_iqdrive', 'dish', ['Двигатель (iqdrive)'], ['iQdrive - Effizient, langlebig und leise', 'Cichy silnik bezszczotkowy - iQdrive', 'iQdrive motor', 'iQdrive'], 'presence'),
  F('dish_aquasensor', 'dish', ['Сенсор чистоты воды (aqua sensor)'], ['AquaSensor: Sensor zur Schmutzerkennung für glänzend sauberes Geschirr.', 'aquaSensor', 'Senzor znečištění vody', 'aquasensor'], 'presence'),
  F('dish_aquastop', 'dish', ['Встроенный предохранительный клапан', 'Защита от протечек'], ['aquaStop', 'System zabezpieczający przed zalaniem: AquaStop', 'Ochrana proti vodě se zárukou - aquaStop'], 'presence'),
  F('dish_emotion', 'dish', ['Освещение (emotion light)'], ['Innenbeleuchtung', 'Oświetlenie wnętrza', 'Binnenverlichting', 'Vnitřní osvětlení'], 'emotion'),
  F('dish_status', 'dish', ['Проекция времени на пол (time light)', 'Индикация'], ['Programmstatus-Anzeige', 'Wskaźnik stanu programu', 'Programmastatus-indicatie', 'Indikace stavu programu', 'Program status indication'], 'statuslight'),
  F('dish_tft', 'dish', ['Цветной ТФТ (tft) дисплей', 'Цифровой дисплей'], ['TFT-Display', 'Wyświetlacz TFT', 'TFT-display', 'TFT display'], 'presence'),
  F('dish_openassist', 'dish', ['Открывание двери'], ['Türöffnung durch Antippen', 'Otwieranie urządzenia przez naciśnięcie drzwiczek', 'openAssist: deur openen met één duwtje', 'Asistent otevírání openAssist', 'openAssist'], 'presence'),
  F('dish_delay', 'dish', ['Таймер отсрочки запуска'], ['Startzeitvorwahl max. (h)', 'Opóźnienie czasu startu max.(h)', 'Maximale tijd voorprogrammering (uren)', 'Časová předvolba max. (h)', 'Start delay time max (h)'], 'delay24'),
  F('dish_glasszone', 'dish', ['Зона для стекла (glass zone)'], ['Spezielle Reinigungszone im Oberkorb', 'Dodatkowa strefa czyszcząca w górnym koszu', 'Speciale reinigingszone in de bovenste korf', 'Speciální mycí zóna v horním koši'], 'glasszone'),
  F('dish_panel', 'dish', ['Цвет панели управления'], ['Blendenfarbe', 'Kolorowy wyświetlacz', 'Kleur bedieningspaneel', 'Barva / materiál panelu', 'Color / Material panel'], 'color'),
  F('dish_flip_up', 'dish', ['Складные направляющие для тарелок'], ['Anzahl der Klappstacheln im Oberkorb', 'Ilość składanych stojaków w górnym koszu', 'Neerklapbare bordenhouders bovenkorf', 'Počet sklopných trnů v horním koši', 'Number of Flip Tines in Upper Rack'], 'flip'),
  F('dish_cup', 'dish', ['Полочка для чашек'], ['Anzahl der Tassenablagen im Oberkorb', 'Ilość półek na filiżanki w górnym koszu', 'Aantal kopjeshouders in de bovenste korf', 'Počet etažérů na šálky v horním koši'], 'cup'),
  F('dp_eco', 'dish', ['Эко 50 °C'], [], 'pool', { pool: ['eco 50', 'eco', 'eko', 'economy'] }),
  F('dp_auto', 'dish', ['Авто'], [], 'pool', { pool: ['auto 45-65', 'auto', 'automatik'] }),
  F('dp_night', 'dish', ['Ночная / тихая 50 °C'], [], 'pool', { pool: ['silence 50', 'silence', 'cichy', 'nachtprogramma', 'tichy', 'tichý', 'night'] }),
  F('dp_glass', 'dish', ['Бокалы и тонкое стекло 40 °C'], [], 'pool', { pool: ['glas', 'glass', 'szklo', 'szkło', 'sklo', 'leskle sklo', 'lesklé sklo'] }),
  F('dp_quick', 'dish', ['Быстрая'], [], 'pool', { pool: ['kurz', 'schnell', 'speed', 'krotki', 'krótki', 'kort', 'snel', 'krtky', 'krátký', 'short'] }),
  F('dp_intens', 'dish', ['Интенсивная 70°С'], [], 'pool', { pool: ['intensive 70', 'intensive', 'intensiv', 'garnki', 'intenzivni', 'intenzivní', 'intensivezone'] }),
  F('dp_prerinse', 'dish', ['Предварительное ополаскивание'], [], 'pool', { pool: ['vorspulen', 'vorspülen', 'plukanie wstepne', 'płukanie wstępne', 'prerinse', 'predmyti', 'předmytí'] }),
  F('dp_vario', 'dish', ['Ускорение мойки (vario speed plus)'], [], 'pool', { pool: ['variospeed', 'vario speed'] }),
  F('dp_zone', 'dish', ['Интенсивная зона (intensive zone)'], [], 'pool', { pool: ['intensivezone', 'strefa intensywna', 'intensive zone'] }),
  F('dp_hygiene', 'dish', ['Гигиеничная мойка (hygiene plus)'], [], 'pool', { pool: ['hygieneplus', 'hygiene plus', 'hygiena', 'higiena'] }),
  F('dp_shine', 'dish', ['Блеск и сушка (shine and dry)', 'Экстрасушка'], [], 'pool', { pool: ['shine', 'extra polysk', 'extra połysk', 'extra trocknen', 'suszenie ekstra', 'extra dry'] }),
  F('dp_fav', 'dish', ['Кнопка «Избранное» (favourite)'], [], 'pool', { pool: ['favorite', 'favourite', 'ulubiony', 'favoriet', 'oblíbeny', 'oblíbený'] }),
  F('dp_machinecare', 'dish', ['Уход за машиной (machine care)'], [], 'pool', { pool: ['maschinenpflege', 'machinecare', 'machine care', 'pece o mycku', 'péče o myčku', 'czyszczenia zmywarki'] }),
  F('cof_pressure', 'coffee', ['Максимальное давление, бар'], ['Pumpendruck', 'Ciśnienie', 'Pompdruk', 'Tlak čerpadla', 'Pressão da bomba', 'Pump pressure'], 'num'),
  F('cof_tank', 'coffee', ['Объем резервуара для воды, л', 'Съемная емкость для воды, л'], ['Füllmenge Wasserbehälter', 'Pojemność zbiornika na wodę', 'Inhoud waterreservoir', 'Objem zásobníku na vodu', 'Capacidade do depósito da água', 'Capacity water container', 'Volume water tank', 'Volume do depósito da água'], 'num'),
  F('cof_beans', 'coffee', ['Емкость контейнера для зерен, гр'], ['Füllmenge Kaffeebohnenbehälter (g)', 'Pojemność pojemnika na kawę ziarnistą', 'Capaciteit bonenreservoir', 'Množství naplnění zásobníku na zrnkovou kávu (g)', 'Capacidade do depósito para grãos de café', 'Capacity bean container (g)', 'Capacity of fresh bean container'], 'num'),
  F('cof_grinder', 'coffee', ['Встроенная бесшумная кофемолка (silent ceram drive)'], ['Material des Mahlwerks', 'Materiał młynka', 'Materiaal van maalinrichting', 'Material of grinder', 'Material do moinho'], 'grinder'),
  F('cof_display', 'coffee', ['Дисплей'], ['Displaykonzept', 'Wyświetlacz', 'Display', 'Koncept displeje', 'Conceito do visor', 'Display type'], 'display'),
  F('cof_double', 'coffee', ['Двойной крепкий эспрессо (aroma double shot)'], ['aromaDouble Shot Funktion', 'Aroma double shot funkcja', 'aromaDouble Shot', 'AromaDoubleShot-funkce přítomna', 'Função Aroma café duplo', 'AromaDoubleShot-function present'], 'presence'),
  F('cof_twocups', 'coffee', ['Приготовление молочных напитков для двух чашек (one touch double cup)', 'Одновременное приготовление двух чашек'], ['oneTouch DoubleCup', 'OneTouch DoubleCup', 'Função oneTouch DoubleCup'], 'presence'),
  F('cof_cuplight', 'coffee', ['Подсветка'], ['Tassenbeleuchtung', 'Podświetlenie filiżanek', 'Kopjesverlichting', 'Osvětlení hrnků', 'Iluminação da chávena', 'Cup lighting'], 'presence'),
  F('cof_milkclean', 'coffee', ['Паровая очистка молочной системы (auto milk clean)'], ['Milchsystemreinigung', 'Płukanie systemu mlecznego', 'Reiniging melksysteem', 'Čištění mléčného systému', 'Sistema limpeza de leite', 'Milk system rinse'], 'presence'),
  F('cof_brew', 'coffee', ['Съемный заварочный блок'], ['Brüheinheit herausnehmbar', 'Wyjmowana jednostka zaparzania', 'Koffiezetsysteem demonteerbaar', 'Demontovatelný varný systém', 'Sistema de fermentação desmontável', 'Brewing system dismountable'], 'presence'),
  F('cof_desc', 'coffee', ['Автоматическая декальцинация'], ['Art der Entkalkungsmethode', 'Rodzaj metody odkamieniania', 'Type ontkalkingsmethode', 'Způsob odstraňování vodního kamene', 'Tipo de método de descalcificação', 'Kind of descaling method'], 'descaling'),
  F('cof_drinks', 'coffee', ['Сохранение рецептов (my coffee)'], ['Summe Getränke offline/online', 'Rodzaje kaw', 'Aantal drankvariaties (Combi van apparaat + Home Connect)', 'Beverage variety amount', 'Variedade de bebidas', 'Selection of beverages'], 'drinks'),
  F('cof_outlet', 'coffee', ['Капучинатор'], ['Höhenverstellbarer Kaffeeauslauf', 'Regulowana wysokość dozownika', 'Hoogteverstelbare koffietuit aanwezig', 'Height adjustable coffee outlet present', 'Saída de café com altura ajustável'], 'presence'),
  F('warm_temp', 'warming', ['Диапазон температур, С'], ['Verfügbarer Temperaturbereich', 'Zakres temperatur (°C)', 'Temperatuurbereik', 'Rozsah teploty', 'Intervalo de temperaturas'], 'range'),
  F('warm_vol', 'warming', ['Объем, л'], ['Nettofassungsvermögen', 'Pojemność netto', 'Netto inhoud', 'Objem netto', 'Capacidade'], 'num'),
  F('warm_load', 'warming', ['Максимальная загрузка, кг'], ['Maximale Beladung', 'Capacity load (max)', 'Max. draagvermogen', 'Capacidade de carga'], 'num'),
  F('warm_plates', 'warming', ['Максимальное количество тарелок (диаметр 26 см)'], ['Anzahl Teller maximal', 'Maksymalna ilość talerzy referencyjnych', 'Max. aantal borden', 'Maximální počet talířů', 'Número máximo de pratos'], 'num'),
  F('warm_cups', 'warming', ['Максимальное количество чашек для эспрессо'], ['Fassungsvermögen: Espressotassen', 'Maksymalna ilość filiżanek do espresso', 'Max. aantal espressokopjes', 'Objem: šálky na espreso', 'Número máximo de chávenas de café'], 'num'),
  F('warm_handle', 'warming', ['Плавное открывание дверцы (push pull)'], ['Griffart', 'Typ uchwytu', 'Type handgreep', 'Typ madla', 'Tipo de puxador'], 'pushpull'),
  F('warm_modes', 'warming', ['Размораживание', 'Подогрев посуды', 'Поддержание блюд в теплом состоянии', 'Бережное тушение', 'Приготовление опары'], ['Beheizungsarten', 'Sposoby grzania', 'Verwarmingssystemen', 'Druhy ohřevu', 'Modos de aquecimento'], 'warmmodes'),
  F('warm_levels', 'warming', ['Количество уровней нагрева'], ['Anzahl der Leistungsstufen', 'Ilość poziomów mocy', 'Aantal vermogensstanden', 'Počet úrovní výkonu', 'Número de níveis de potência'], 'num')
];

const COLOR_MAP = [
  [/schwarz|czarny|zwart|černá|preto|black|cerna/, 'черный'],
  [/weiß|weiss|biały|wit|bílá|branco|white|bila/, 'белый'],
  [/edelstahl|stalowy|inox|nerez|stainless|roestvrij|stal szczotkowana|gebürsteter|geborsteld|broušená|brushed|stal szlachetna/, 'нержавеющая сталь'],
  [/grau|szary|grijs|šedá|cinzento|gray|grey/, 'серый'],
  [/sapphire|safírov|safiro/, 'черный']
];
function normColor(s) { const t = normName(s); for (const [re, to] of COLOR_MAP) if (re.test(t)) return to; return t; }
function ourColor(s) { const t = normName(s); if (/черн/.test(t)) return 'черный'; if (/бел/.test(t)) return 'белый'; if (/нерж|стал/.test(t)) return 'нержавеющая сталь'; if (/сер/.test(t)) return 'серый'; return t; }

/* ============================ ПАРСИНГ ============================ */
function parseOurCard(doc) {
  const h1 = doc.querySelector('h1');
  const title = textOf(h1) || clean(doc.title);
  const art = clean(doc.body.textContent).match(/Код товара[:\s]*(\d{5,})/);
  const wrap = doc.querySelector('.characteristics__wrap') || doc.body;
  wrap.querySelectorAll('.glossary-tooltip,svg,script,style').forEach(n => n.remove());
  const specs = {}, grouped = {};
  const rowVal = row => {
    const v = row.querySelector('.characteristics__property');
    if (!v) return '';
    const lis = v.querySelectorAll('li');
    if (lis.length) return [...lis].map(li => clean(li.textContent)).join('; ');
    return fixPresence(v.textContent);
  };
  const add = (name, val, group) => {
    name = clean(name).replace(/:$/, ''); val = fixPresence(val);
    if (!name || !val) return;
    if (!(name in specs)) specs[name] = val;
    if (group) { (grouped[group] = grouped[group] || {}); if (!(name in grouped[group])) grouped[group][name] = val; }
  };
  wrap.querySelectorAll('.characteristics__header .characteristics__row').forEach(r => { const n = r.querySelector('.characteristics__name'); if (n) add(n.textContent, rowVal(r), 'Шапка'); });
  wrap.querySelectorAll('.characteristics__block').forEach(b => {
    const g = b.querySelector('.characteristics__title-text') || b.querySelector('.characteristics__title');
    const gn = g ? clean(g.textContent) : 'Прочее';
    b.querySelectorAll('.characteristics__row').forEach(r => { const n = r.querySelector('.characteristics__name'); if (n) add(n.textContent, rowVal(r), gn); });
  });
  wrap.querySelectorAll('.characteristics__row').forEach(r => { const n = r.querySelector('.characteristics__name'); if (n) add(n.textContent, rowVal(r)); });
  return { title, article: art ? art[1] : '', specs, grouped };
}
function parseOfficial(html, url, locale, lang, model) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const pageModel = modelsFromTitle(doc.title)[0];
  if (pageModel && pageModel !== model && !modelsFromTitle(doc.title).includes(model)) return null;
  const isProduct = p => p && [].concat(p['@type']).includes('Product') &&
    [p.mpn, p.sku, p.name].every(v => {
      const ids = modelsFromTitle(v);
      return !ids.length || ids.includes(model);
    }) && (modelsFromTitle(p.mpn).includes(model) || modelsFromTitle(p.sku).includes(model) ||
      modelsFromTitle(p.name).includes(model) || modelsFromTitle(doc.title).includes(model));
  // Никаких характеристик от соседней модели даже при похожем URL.
  const pageIdentity = modelsFromTitle(doc.title).concat(modelsFromTitle(textOf(doc.querySelector('h1'))));
  if (pageIdentity.length && !pageIdentity.includes(model)) return null;
  let prod = null;
  doc.querySelectorAll('script[type="application/ld+json"]').forEach(sc => {
    if (prod) return;
    let d; try { d = JSON.parse(sc.textContent); } catch (e) { return; }
    const items = Array.isArray(d) ? d : [d];
    for (const it of items) {
      if (isProduct(it)) { prod = it; break; }
      if (it && Array.isArray(it['@graph'])) for (const g of it['@graph']) if (isProduct(g)) { prod = g; break; }
      if (prod) break;
    }
  });
  if (!prod && pageModel !== model && !modelsFromTitle(textOf(doc.querySelector('h1'))).includes(model)) return null;
  prod = prod || {};
  const specs = {};
  const add = (name, value) => {
    const n = clean(name).replace(/:$/, ''), v = clean(value);
    if (n && v && !(n in specs)) specs[n] = v;
  };
  [].concat(prod.additionalProperty || []).forEach(p => { if (p) add(p.name, p.value); });
  doc.querySelectorAll('[data-testid="feature-list-headline"]').forEach(h => {
    const row = h.closest('div[data-testid^="item-"]') || h.parentElement;
    if (row) add(textOf(h), textOf(row.querySelector('[data-testid="feature-list-content"]')));
  });
  doc.querySelectorAll('[data-testid="technical-overview-item"]').forEach(it =>
    add(textOf(it.querySelector(':scope > span')), textOf(it.querySelector(':scope > div'))));
  if (!Object.keys(specs).length) return null;
  const title = clean(prod.name) || textOf(doc.querySelector('h1')) || clean(doc.title);
  const series = (title.match(/iQ\d+/) || [])[0] || '';
  const dimsRaw = getBy(specs, DIMS_OFF);
  const dims = dimsRaw ? nums(dimsRaw) : null;
  const packRaw = getBy(specs, PACK_OFF);
  const pack = packRaw ? nums(packRaw) : null;
  const pool = [];
  const LIST_RE = /programme|programów|programy|programma|napojów|dranken|nápojů|bebidas|funkcje dodatkowe|zusätzliche|additional|functies en opties|możliwości|možnosti|opções|beheizungsarten|sposoby grzania|verwarmingssystemen|druhy ohřevu|modos de aquecimento|heating types|heating & combination|wykaz programów|standaardprogramma|seznam programů|list of programmes|selection of beverages|auswahl der getränke|selectie van dranken|výběr nápojů|lista napojów|drying|suszenia|droogtechniek|sušení|grzania|ohřevu|aquecimento/i;
  Object.entries(specs).forEach(([k, v]) => {
    if (isYes(v)) pool.push(normName(k));
    if (LIST_RE.test(k) && !isYes(v) && !isNo(v) && !isNA(v)) String(v).split(/[,;]/).forEach(x => { const t = normName(x); if (t) pool.push(t); });
  });
  return { locale, lang, url, title, series, specs, dims, pack, pool, mpn: clean(prod.mpn), gtin: clean(prod.gtin) };
}

/* ============================ HTTP / ЛОКАЛИ ============================ */
function gmFetch(url, timeout = FETCH_MS) {
  return new Promise(res => {
    let done = false;
    const fin = v => { if (!done) { done = true; res(v); } };
    try {
      GM_xmlhttpRequest({ method: 'GET', url, timeout, headers: { Accept: 'text/html,*/*;q=0.8' },
        onload: r => fin({ status: r.status, finalUrl: r.finalUrl || url, text: r.responseText || '' }),
        onerror: () => fin({ status: 0, text: '' }), ontimeout: () => fin({ status: -1, text: '' }) });
    } catch (e) { fin({ status: 0, text: '' }); }
    setTimeout(() => fin({ status: -1, text: '' }), timeout + 1500);
  });
}
const cGet = k => { try { const o = JSON.parse(GM_getValue('sc_' + k, 'null')); if (!o) return null; if (Date.now() - o.t > CACHE_TTL) return null; return o.d; } catch (e) { return null; } };
const cSet = (k, d) => { try { GM_setValue('sc_' + k, JSON.stringify({ t: Date.now(), d })); } catch (e) {} };
function localeOrder(model) {
  const hints = [];
  if (/PL$/.test(model)) hints.push('pl');
  if (/^L[A-Z]\d.*B$/.test(model)) hints.push('uk');
  if (/TR$/.test(model)) hints.push('tr');
  if (/^(WQ|WT|WG|WM|HW|HB2)/.test(model)) hints.push('de', 'pl');
  const head = [...new Set(hints)].map(c=>LOCALES.find(l=>l.c===c)).filter(Boolean);
  return head.concat(LOCALES.filter(l => !hints.includes(l.c)));
}
function productUrls(locale, model) {
  const root = OFF + '/' + locale + '/product/';
  const urls = [root + model];
  if(locale==='uk/en')urls.push(OFF+'/'+locale+'/mkt-product/'+model);
  if (locale === 'de/de' && /^(EX|EH)\d/.test(model)) {
    urls.unshift(root + 'kochen-backen/kochfelder-kochstellen/induktionskochfelder/' + model);
  }
  return urls;
}
async function probeLocale(L, lang, model, deadline) {
  const locale = L.c + '/' + lang;
  const key = 'specs-v144:' + locale + ':' + model;
  const cached = cGet(key);
  if (cached && cached.data && (!cached.data.mpn || modelsFromTitle(cached.data.mpn).includes(model))) return cached;
  let why = '404';
  for (const url of productUrls(locale, model)) {
    const left = deadline - Date.now();
    if (left <= 0) { why = 'тайм-аут'; break; }
    const r = await gmFetch(url, Math.min(FETCH_MS, left));
    if (r.status === 404) continue;
    if (r.status !== 200) {
      why = r.status > 0 ? 'HTTP ' + r.status : r.status < 0 ? 'тайм-аут' : 'ошибка сети';
      if (r.status === 403 || r.status === 429) break;
      continue;
    }
    try {
      const final = new URL(r.finalUrl);
      if (final.origin !== OFF || !/\/(?:mkt-)?product\//.test(final.pathname) ||
          final.pathname.split('/').filter(Boolean).pop().toUpperCase() !== model) {
        why = 'перенаправление на другую страницу';
        continue;
      }
      const data = parseOfficial(r.text, final.href, locale, lang, model);
      if (!data) { why = 'нет характеристик нужной модели'; continue; }
      const result = { locale, tag: L.tag, lang, url: final.href, data, ok: true };
      cSet(key, result);
      return result;
    } catch (e) { why = 'ошибка чтения карточки'; }
  }
  return { locale, tag: L.tag, ok: false, why };
}
function applyActive(src) {
  const v = src.variants[src.activeIndex];
  src.found = !!v;
  src.data = v ? v.data : null;
  src.url = v ? v.url : '';
  src.locale = v ? v.locale : '';
}
async function loadOfficial(model, onStep) {
  const order = localeOrder(model);
  const tasks = [];
  order.forEach(L => L.langs.forEach(lang => tasks.push([L, lang])));
  const variants = [], missing = [];
  // Ограничиваем время запросов, сохраняя уже найденные источники.
  const deadline = Date.now() + OVERALL_MS;
  const width = probeAll ? BATCH : 1;
  let done = 0;
  while (done < tasks.length && Date.now() < deadline) {
    const chunk = tasks.slice(done, done + width);
    if (onStep) onStep(model + ' → ' + chunk.map(([L, lang]) => L.c + '/' + lang).join(', '));
    const results = await Promise.all(chunk.map(([L, lang]) => probeLocale(L, lang, model, deadline)));
    results.forEach(r => (r.ok ? variants : missing).push(r));
    done += chunk.length;
    if (onStep) onStep(model + ' · локали ' + done + '/' + tasks.length + ' (найдено ' + variants.length + ')');
    if (width === 1 && variants.length) break;
    await sleep(40);
  }
  const src = { model, variants, missing, activeIndex: 0, checked: done };
  applyActive(src);
  return src;
}

/* ============================ СРАВНЕНИЕ ============================ */
function unitOur(name, val) {
  const n = num1(val);
  if (n == null) return null;
  if (/,\s*см/i.test(name)) return n * 10;
  if (/,\s*м(?![а-яё])/i.test(name)) return n * 100;
  if (/кВт/i.test(name)) return n * 1000;
  return n;
}
function cmpNum(a, b, tol) { const x = num1(a), y = num1(b); if (x == null || y == null) return null; return Math.abs(x - y) <= (tol || 0.051); }
function rangeEq(a, b) {
  const pa = nums(a), pb = nums(b);
  if (!pa.length || !pb.length) return null;
  if (setEq(pa, pb, 0.01)) return true;
  if (pb.length === 1 && pa.length === 2 && pb[0] >= Math.min(...pa) && pb[0] <= Math.max(...pa)) return true;
  if (pa.length === 1 && pb.length === 2 && pa[0] >= Math.min(...pb) && pa[0] <= Math.max(...pb)) return true;
  return false;
}
function poolHas(pool, aliases) { return aliases.some(a => pool.some(p => qaKey(p).includes(qaKey(a)))); }
function expandZones(str) {
  const out = [];
  const re = /(\d+)\s*x\s*\(([^)]*)\)/g;
  let m;
  while ((m = re.exec(str))) { const count = Number(m[1]); const inner = nums(m[2]); for (let i = 0; i < count; i++) inner.forEach(v => out.push(v)); }
  if (!out.length) return nums(str);
  return out;
}
function expandPower(str) {
  const out = [];
  const re = /(\d+)\s*x\s*([\d.]+)(?:\s*\(([\d.]+)\))?/g;
  let m;
  while ((m = re.exec(str))) { const c = Number(m[1]); for (let i = 0; i < c; i++) out.push([Number(m[2]), m[3] ? Number(m[3]) : null]); }
  return out;
}
function mkRec(field, oursVal, offVal, offDisplay, status, notes, explain) {
  return { id: field.id, name: field.namesOurs[0], ours: oursVal, off: offVal, offDisplay: offDisplay || String(offVal == null ? '' : offVal), offTr: trText(offDisplay || offVal || ''), status, notes: notes || [], explain: explain || '' };
}
function compareOne(field, oursVal, off, ctx) {
  if (oursVal == null || oursVal === '') return null;
  const specs = off ? off.specs : {};
  let offVal = field.namesOff.length ? getBy(specs, field.namesOff) : null;
  let offDisplay = offVal == null ? '' : String(offVal);
  let explain = '';
  const k = field.kind;
  const na = normName(oursVal);

  if (k === 'series') { offVal = off ? off.series : null; offDisplay = offVal || ''; }
  if (k === 'dimW' || k === 'dimH' || k === 'dimD') {
    if (off && off.dims && off.dims.length >= 3) {
      const idx = k === 'dimH' ? 0 : k === 'dimW' ? 1 : 2;
      offVal = off.dims[idx] / 10; offDisplay = offVal + ' см';
      explain = 'оф. ' + off.dims.join('×') + ' мм → ' + offVal + ' см';
    } else if (k === 'dimW' && offVal != null) { offVal = num1(offVal); offDisplay = offVal + ' см'; }
    else offVal = null;
  }
  if (k === 'pack') {
    if (off && off.pack && off.pack.length >= 3) {
      const ours = nums(oursVal).map(v => v < 200 ? v * 10 : v);
      const offp = off.pack;
      offDisplay = offp.join(' × ') + ' мм';
      explain = 'оф. ' + offp.join('×') + ' мм; у нас ' + ours.join('×') + ' мм';
      if (ours.length >= 3) {
        const pos = Math.abs(ours[0] - offp[0]) <= 6 && Math.abs(ours[1] - offp[1]) <= 6 && Math.abs(ours[2] - offp[2]) <= 6;
        const swap = setEq(ours.slice(0,3), offp.slice(0,3), 6);
        return mkRec(field, oursVal, offDisplay, offDisplay, pos ? 'ok' : (swap ? 'partial' : 'diff'), !pos && swap ? ['Размеры совпадают, но порядок осей В/Ш/Г отличается'] : [], explain);
      }
      offVal = offp.join(' x ');
    } else offVal = null;
  }
  if (k === 'color') {
    if (offVal == null || isNA(offVal)) return mkRec(field, oursVal, offVal || '', offVal || '—', 'only_ours', [], 'на оф. цвет не указан');
    const oc = qaColors(oursVal), fc = qaColors(offVal), front=getBy(specs,['Türfarbe/-material']);
    const same=oc.length&&oc.length===fc.length&&oc.every(c=>fc.includes(c));
    const frontMatch=field.id==='color'&&front&&oc.length===1&&qaColors(front).includes(oc[0]);
    const overlap=oc.some(c=>fc.includes(c));
    explain = 'у нас «' + oc.join(', ') + '», оф. «' + fc.join(', ') + '» (' + trText(offVal) + ')';
    return mkRec(field, oursVal, offVal, offVal, same||frontMatch?'ok':overlap?'partial':'diff', frontMatch&&!same?['Цвет фасада подтверждён: '+front+'; общий цвет/материал: '+offVal]:[], explain);
  }
  if (k === 'pool') {
    if (!off) return null;
    const has = poolHas(off.pool, field.pool || []);
    if (!has && !off.pool.length) return mkRec(field, oursVal, '', '—', 'only_ours', [], 'Список программ не найден');
    const oursYes = isYes(oursVal) || !isNo(oursVal);
    explain = has ? 'на оф. есть в списке программ/функций' : 'на оф. нет в списке программ/функций';
    return mkRec(field, oursVal, has ? 'есть в списке оф.' : 'нет в списке оф.', has ? 'есть в списке оф.' : 'нет в списке оф.', (oursYes === has) ? 'ok' : 'diff', ['сверено по списку оф.'], explain);
  }
  if (k === 'count') {
    if (offVal == null) return mkRec(field, oursVal, '', '—', 'only_ours', [], '');
    const cnt = String(offVal).split(/[,;]/).filter(x => clean(x)).length;
    const our = num1(oursVal);
    explain = 'оф. список: ' + cnt + ' шт.; у нас ' + our;
    return mkRec(field, oursVal, offVal, offVal, our === cnt ? 'ok' : 'diff', ['оф. список: ' + cnt + ' шт'], explain);
  }
  if (k === 'zsize') {
    if (offVal == null) return null;
    const offSizes = expandZones(offVal);
    const ourSizes = nums(oursVal);
    ctx.zsize = ctx.zsize || { off: offSizes.slice(), used: [] };
    const allFound = ourSizes.every(v => { const i = ctx.zsize.off.findIndex((o, j) => !ctx.zsize.used[j] && Math.abs(o - v) <= 0.6); if (i >= 0) { ctx.zsize.used[i] = true; return true; } return false; });
    explain = 'оф. размеры зон: ' + offSizes.join(', ') + ' см';
    return mkRec(field, oursVal, offVal, offVal, allFound ? 'ok' : 'diff', ['оф. зоны: ' + offSizes.join(', ')], explain);
  }
  if (k === 'zpower') {
    if (offVal == null) return null;
    const offP = expandPower(offVal);
    const ourP = nums(oursVal);
    const ok = ourP.every(v => offP.some(pair => pair.some(p => p != null && Math.abs(p - v) <= 0.06)));
    explain = 'оф. мощности зон (ном/буст): ' + offP.map(p => p.filter(x => x != null).join('/')).join(', ') + ' кВт';
    return mkRec(field, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], explain);
  }
  if (k === 'mwlist') {
    if (offVal == null) return null;
    const offL = nums(offVal), ourL = nums(oursVal);
    const boost = /boost/i.test(offVal);
    const ourMax = Math.max(...ourL), offMax = Math.max(...offL);
    const status = (setEq(ourL, offL, 1) || (boost && ourMax >= offMax)) ? 'ok' : 'partial';
    explain = boost ? 'оф. указывает boost вместо макс. ступени (' + offL.join(', ') + ' Вт)' : 'оф. ступени: ' + offL.join(', ') + ' Вт';
    return mkRec(field, oursVal, offVal, offVal, status, boost ? ['оф. boost вместо макс. ступени'] : [], explain);
  }
  if (k === 'niche') {
    if (offVal == null) return null;
    const offN = nums(offVal), ourN = nums(oursVal);
    const offCm = offN.map(v => v >= 100 ? v / 10 : v);
    const ok = ourN.every(v => offCm.some(o => Math.abs(o - v) <= 1.2));
    explain = 'оф. ниша: ' + offCm.join('×') + ' см';
    return mkRec(field, oursVal, offVal, offVal, ok ? 'ok' : 'diff', ['оф. ниша в мм → см'], explain);
  }
  if (k === 'mmcm') {
    if (offVal == null) return null;
    const offMm = num1(offVal), ourMm = unitOur(field.namesOurs[0], oursVal);
    offDisplay = offVal + ' мм';
    explain = 'у нас ' + ourMm + ' мм, оф. ' + offMm + ' мм';
    return mkRec(field, oursVal, offDisplay, offDisplay, ourMm != null && offMm != null && Math.abs(ourMm - offMm) <= 1 ? 'ok' : 'diff', [], explain);
  }
  if (k === 'cord') {
    if (offVal == null) return null;
    const offCm = num1(offVal);
    let ourCm = num1(oursVal);
    const isM = /,\s*м(?![а-яё])/i.test(field.namesOurs[0]);
    if (isM && ourCm != null) ourCm = ourCm * 100;
    offDisplay = offCm == null ? offVal : offCm + ' см';
    explain = 'у нас ' + oursVal + (isM ? ' м → ' + Math.round(ourCm) + ' см' : ' см') + '; оф. ' + offCm + ' см';
    return mkRec(field, oursVal, offDisplay, offDisplay, ourCm != null && offCm != null && Math.abs(ourCm - offCm) <= 2 ? 'ok' : 'diff', [], explain);
  }
  if (k === 'power') {
    if (offVal == null) return null;
    const offW = qaPower(offVal, 'Вт'), ourW = qaPower(oursVal, field.namesOurs[0]);
    offDisplay = offW == null ? offVal : offW + ' Вт';
    explain = 'у нас ' + ourW + ' Вт, оф. ' + offW + ' Вт';
    return mkRec(field, oursVal, offDisplay, offDisplay, ourW != null && offW != null && Math.abs(ourW - offW) <= Math.max(10, offW * 0.01) ? 'ok' : 'diff', [], explain);
  }
  if (k === 'range') {
    const r = rangeEq(oursVal, offVal);
    if (r == null) return mkRec(field, oursVal, offVal || '', offVal || '—', 'only_ours', [], '');
    explain = 'у нас ' + nums(oursVal).join('–') + ', оф. ' + nums(offVal).join('–');
    return mkRec(field, oursVal, offVal, offVal, r ? 'ok' : 'diff', [], explain);
  }
  if (k === 'energy') {
    if (offVal == null) return null;
    const a = qaEnergy(oursVal), b = qaEnergy(offVal);
    explain = 'у нас класс ' + a + ', оф. класс ' + b;
    return mkRec(field, oursVal, offVal, offVal, a === b ? 'ok' : 'diff', [], explain);
  }
  if (k === 'num' || k === 'num01') {
    if (offVal == null) return null;
    const tol = k === 'num01' ? 0.011 : 0.051;
    const r = cmpNum(oursVal, offVal, tol);
    explain = 'у нас ' + num1(oursVal) + ', оф. ' + num1(offVal);
    return mkRec(field, oursVal, offVal, offVal, r ? 'ok' : 'diff', [], explain);
  }
  if (k === 'presence' || k === 'child') {
    if (offVal == null || isNA(offVal)) {
      if (k === 'child' && offVal != null) {
        const has = /kind|dzieci|kinder|dětsk|crian|child/i.test(offVal);
        return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
      }
      return mkRec(field, oursVal, offVal || '', offVal || '—', 'only_ours', [], 'на оф. не применимо / не указано');
    }
    const fy = isYes(offVal), fn = isNo(offVal);
    const oy = isYes(oursVal), on = isNo(oursVal);
    let status;
    if (fy) status = oy ? 'ok' : 'diff';
    else if (fn) status = on ? 'ok' : 'diff';
    else status = oy ? 'ok' : 'diff';
    explain = 'оф.: ' + trText(offVal) + (fy ? ' (= есть)' : fn ? ' (= нет)' : '');
    return mkRec(field, oursVal, offVal, offVal, status, [], explain);
  }
  if (k === 'drytype') {
    if (offVal == null) return null;
    const heat = isYes(offVal);
    const our = /тепловой насос/.test(na) ? 'насос' : /конденсац/.test(na) ? 'конденс' : na;
    const offT = heat ? 'насос' : 'конденс';
    offDisplay = offVal + (heat ? ' (тепловой насос)' : '');
    explain = 'оф.: ' + trText(offVal) + ' → ' + (heat ? 'тепловой насос' : 'конденсационная');
    return mkRec(field, oursVal, offDisplay, offDisplay, our === offT ? 'ok' : 'diff', [], explain);
  }
  if (k === 'door') {
    if (offVal == null) return null;
    const right = /rechts|prawo|prawa|vpravo|direita|right/i.test(offVal);
    const our = /справа/.test(na) ? 'right' : /слева/.test(na) ? 'left' : na;
    explain = 'оф.: ' + trText(offVal) + ' → ' + (right ? 'справа' : 'слева');
    return mkRec(field, oursVal, offVal, offVal, our === (right ? 'right' : 'left') ? 'ok' : 'diff', [], explain);
  }
  if (k === 'display') {
    if (offVal == null) return null;
    const tft = /tft/i.test(offVal), led = /led|lcd/i.test(offVal);
    const our = /tft|тфт/.test(na) ? 'tft' : /led|светодиод|жк|lcd/.test(na) ? 'led' : (isYes(oursVal) ? 'any' : na);
    const offT = tft ? 'tft' : led ? 'led' : 'any';
    const ok = our === 'any' ? (tft || led) : our === offT || (our === 'led' && tft);
    return mkRec(field, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'hobtype') {
    if (offVal == null) return null;
    const ind = /induk|induc|induct/i.test(offVal);
    const our = /индук/.test(na) ? 'ind' : /электр|керам/.test(na) ? 'elec' : /газ/.test(na) ? 'gas' : na;
    const offT = ind ? 'ind' : /elektro|elektr|ceram|keram|vitro|electric/i.test(offVal) ? 'elec' : 'gas';
    return mkRec(field, oursVal, offVal, offVal, our === offT ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'material') {
    if (offVal == null) return null;
    const glass = /glaskeramik|ceram|keram|sklo|glás|vidro|ceramic/i.test(offVal);
    const steel = /edelstahl|stal|inox|nerez|staal|aço|steel/i.test(offVal);
    const our = /стекло|керам/.test(na) ? 'glass' : /нерж|стал/.test(na) ? 'steel' : na;
    const offT = glass ? 'glass' : steel ? 'steel' : normName(offVal);
    return mkRec(field, oursVal, offVal, offVal, our === offT ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'boost') {
    if (offVal == null) return null;
    const has = /alle|wszystkie|все|all|všechny|todas|vor|rechts|prawa|front|strefa|zone|kookzone|varné/i.test(offVal) && !isNo(offVal);
    return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'timer') {
    if (offVal == null) return null;
    const has = /timer|минutnik|časovač|temporizador|count/i.test(offVal) && !isNo(offVal);
    return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'control') {
    if (offVal == null) return null;
    const touch = /touch|slider|senzor|dotyk|dotykov|sens/i.test(offVal);
    const our = /сенсор|электрон|slider/.test(na) ? 'touch' : /поворот|механ/.test(na) ? 'knob' : na;
    const offT = touch ? 'touch' : /dreh|pokręt|knob|otočn|rotat/i.test(offVal) ? 'knob' : normName(offVal);
    const ok = our === offT || (our === 'touch' && /dreh|knob/i.test(offVal) && touch);
    return mkRec(field, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'frame') {
    if (offVal == null) return null;
    const our = /рамка|периметр/.test(na) ? 'frame' : /скошен|фронт/.test(na) ? 'bevel' : na;
    const offT = /standardrahmen|designrahmen|ramka|rame|nerezový|moldura|frame|profiellijsten|listwy/i.test(offVal) ? 'frame' : /schlif|szlif|bevel|facet/i.test(offVal) ? 'bevel' : normName(offVal);
    return mkRec(field, oursVal, offVal, offVal, our === offT ? 'ok' : 'partial', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'install') {
    if (offVal == null) return null;
    const full = /vollintegriert|pełnej zabudowy|volledig|plně|fully/i.test(offVal);
    const semi = /teilintegriert|częściowej|half|částečně|semi/i.test(offVal);
    const our = /полновстраив/.test(na) ? 'full' : /открытой панелью/.test(na) ? 'semi' : na;
    const offT = full ? 'full' : semi ? 'semi' : normName(offVal);
    return mkRec(field, oursVal, offVal, offVal, our === offT ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'clean') {
    if (offVal == null) return null;
    const pyr = /pyrol|pirol|activeclean/i.test(offVal);
    const cat = /katal|ecoClean|coated|powlek|katality/i.test(offVal);
    const hyd = /hydro|humid|hydroliz|hydrolyt/i.test(offVal);
    const our = /пирол/.test(na) ? 'pyr' : /катал/.test(na) ? 'cat' : /гидро|гидролит/.test(na) ? 'hyd' : na;
    const offT = pyr ? 'pyr' : cat ? 'cat' : hyd ? 'hyd' : normName(offVal);
    const ok = our === offT || (our === 'hyd' && (pyr || cat)) || (our === 'cat' && pyr);
    return mkRec(field, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'rails') {
    if (offVal == null) return null;
    const has = /nachrüstbar|wyposażenie|achteraf|k dodání|equipável|1-fach|1násobný|1 nível|telescop/i.test(offVal) && !/nicht|nie dotyczy|neplatí|não/i.test(offVal);
    return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'doorsoft') {
    if (offVal == null) return null;
    const soft = /klap|opuszczane|klapdeur|vyklápěcí|descendente|drop/i.test(offVal);
    return mkRec(field, oursVal, offVal, offVal, soft ? 'ok' : 'partial', ['softMove подтверждается описанием оф.'], 'оф.: ' + trText(offVal));
  }
  if (k === 'hotair') {
    if (offVal == null) return null;
    const d4 = /4d/i.test(offVal), d3 = /3d/i.test(offVal);
    const our = /4д|4d/.test(na) ? '4d' : /3д|3d/.test(na) ? '3d' : na;
    const offT = d4 ? '4d' : d3 ? '3d' : normName(offVal);
    return mkRec(field, oursVal, offVal, offVal, our === offT ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'grill') {
    if (offVal == null) return null;
    const pool = off.pool;
    const our = /конвекц/.test(na) ? 'uml' : /большой/.test(na) ? 'full' : /малой/.test(na) ? 'half' : /электр/.test(na) ? 'any' : na;
    const has = our === 'uml' ? poolHas(pool, ['uml', 'circulatie', 'obieg', 'horký vzduch s grilem', 'ar quente', 'hot air grill'])
      : our === 'full' ? poolHas(pool, ['großflächen', 'dużej powierzchni', 'grootvlak', 'velkoplošný', 'grande superfície', 'full width'])
      : our === 'half' ? poolHas(pool, ['kleinflächen', 'małej powierzchni', 'kleinvlak', 'maloplošný', 'pequena superfície', 'half width'])
      : poolHas(pool, ['grill', 'grelhar', 'gril']);
    return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', ['сверено по списку режимов оф.'], 'оф.: ' + trText(offVal));
  }
  if (k === 'autocount') {
    if (offVal == null) return null;
    const m = String(offVal).match(/\((\d+)\)/);
    const cnt = m ? Number(m[1]) : null;
    const our = num1(oursVal);
    explain = cnt != null ? 'оф. автопрограмм: ' + cnt + '; у нас ' + our : 'оф.: ' + trText(offVal);
    return mkRec(field, oursVal, offVal, offVal, cnt != null && our === cnt ? 'ok' : (cnt != null ? 'diff' : 'partial'), [], explain);
  }
  if (k === 'steam') {
    if (offVal == null || isNA(offVal)) return mkRec(field, oursVal, offVal || '', offVal || '—', 'only_ours', [], '');
    const has = /120|100|steam|para|pára|dampf|stoom|vapor/i.test(offVal);
    return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
  }
  if (k === 'complect') {
    if (offVal == null) return null;
    const offItems = String(offVal).split(/,\s*(?=\d\s*x)/).map(clean).filter(Boolean);
    const ourItems = String(oursVal).split(/[;]/).map(clean).filter(Boolean);
    explain = 'оф.: ' + offItems.length + ' поз.; у нас: ' + ourItems.length;
    return mkRec(field, oursVal, offVal, offVal, ourItems.length <= offItems.length ? 'ok' : 'partial', ['оф.: ' + offItems.length + ' поз., у нас: ' + ourItems.length], explain);
  }
  if (k === 'zeolith') { if (offVal == null) return null; const has = /zeolith|zeolit/i.test(offVal); return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
  if (k === 'heatex') { if (offVal == null) return null; const has = /wärmetauscher|wymiennik|warmtewisselaar|výměník|heat exchanger/i.test(offVal); return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
  if (k === 'thirdrack') { if (offVal == null) return null; const has = /schublade|szuflada|drawer|zásuvka|lade/i.test(offVal); return mkRec(field, oursVal, offVal, offVal, has ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
  if (k === 'emotion') { if (offVal == null) return null; const has = /emotion/i.test(offVal); return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
  if (k === 'statuslight') { if (offVal == null) return null; const tl = /time\s?light|timeLight|projekce|projection/i.test(offVal); const il = /info\s?light|infoLight/i.test(offVal); const our = /time|проекц/.test(na) ? 'tl' : /info/.test(na) ? 'il' : 'any'; const offT = tl ? 'tl' : il ? 'il' : 'none'; const ok = our === 'any' ? (tl || il) : our === offT; return mkRec(field, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
  if (k === 'glasszone') { if (offVal == null) return null; const has = /glasszone/i.test(offVal); return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
  if (k === 'delay24') { if (offVal == null) return null; const offH = num1(offVal); const ourH = Math.max(...nums(oursVal)); return mkRec(field, oursVal, offVal, offVal + ' ч', ourH === offH ? 'ok' : 'diff', [], 'оф. макс. ' + offH + ' ч; у нас ' + ourH + ' ч'); }
  if (k === 'flip') { if (offVal == null) return null; const offN = num1(offVal); const ourN = nums(oursVal); const ok = ourN.some(v => v === offN); return mkRec(field, oursVal, offVal, offVal, ok ? 'ok' : 'partial', ['оф. верхний короб: ' + offN], 'оф. верхний короб: ' + offN); }
  if (k === 'cup') { if (offVal == null) return null; const offN = num1(offVal); const ourN = nums(oursVal); const ok = ourN.some(v => v === offN); return mkRec(field, oursVal, offVal, offVal, ok ? 'ok' : 'partial', [], 'оф.: ' + offN); }
  if (k === 'grinder') { if (offVal == null) return null; const cer = /keram|ceram/i.test(offVal); return mkRec(field, oursVal, offVal, offVal, cer ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
  if (k === 'descaling') { if (offVal == null) return null; const has = /program|programm|programa/i.test(offVal); return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
  if (k === 'drinks') { if (offVal == null) return null; const offN = num1(offVal); const ourN = num1(oursVal); if (ourN == null) return mkRec(field, oursVal, offVal, offVal, 'ok', [], 'оф.: ' + trText(offVal)); return mkRec(field, oursVal, offVal, offVal, ourN === offN ? 'ok' : 'diff', [], 'оф. ' + offN + '; у нас ' + ourN); }
  if (k === 'pushpull') { if (offVal == null) return null; const has = /push/i.test(offVal); return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
  if (k === 'warmmodes') {
    if (offVal == null) return null;
    const pool = off.pool;
    const our = /размораж/.test(na) ? 'defrost' : /подогрев посуды|тарел/.test(na) ? 'plates' : /поддержан|тепл/.test(na) ? 'warm' : /тушен/.test(na) ? 'slow' : /опар/.test(na) ? 'dough' : na;
    const has = our === 'defrost' ? poolHas(pool, ['auftauen', 'rozmraż', 'ontdooi', 'rozmr', 'descongel', 'defrost'])
      : our === 'plates' ? poolHas(pool, ['teller', 'talerz', 'borden', 'talíř', 'pratos', 'plates'])
      : our === 'warm' ? poolHas(pool, ['warmhalten', 'podtrzymywanie', 'warmhouden', 'udržování', 'manter quente', 'warming'])
      : our === 'slow' ? poolHas(pool, ['sanftgaren', 'niskiej temperaturze', 'langzaam', 'nízké teplotě', 'estufar', 'low temperature'])
      : poolHas(pool, ['gären', 'ferment', 'kynutí', 'fermentação', 'dough']);
    return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', ['сверено по списку режимов оф.'], 'оф.: ' + trText(offVal));
  }
  if (k === 'probe') { if (offVal == null || isNA(offVal)) return mkRec(field, oursVal, offVal || '', offVal || '—', 'only_ours', [], ''); const has = /thermometer|sonda|termosonda|roasting|teplotní/i.test(offVal); return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
  if (k === 'fry') { if (offVal == null || isNA(offVal)) return mkRec(field, oursVal, offVal || '', offVal || '—', 'only_ours', [], ''); const has = /bratsensor|frying|smażenia|připálení|braadsensor/i.test(offVal); return mkRec(field, oursVal, offVal, offVal, (isYes(oursVal) === has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }

  if (offVal == null) return mkRec(field, oursVal, '', '—', 'only_ours', [], '');
  const nb = normName(offVal);
  const ok = na === nb || na.replace(/\s/g, '') === nb.replace(/\s/g, '') || (na.includes(nb) || nb.includes(na)) && Math.min(na.length, nb.length) >= 3;
  return mkRec(field, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
}
function findField(name) { const nn = normName(name); return SPEC_FIELDS.find(f => f.namesOurs.some(n => normName(n) === nn)); }
/* Сопоставления по типу техники: точные поля и элементы официальных списков. */
const QA_RULES = [];
const qa = (grp, name, keys, kind, arg) => QA_RULES.push({id:'qa_'+grp+'_'+QA_RULES.length,grp,namesOurs:[name],namesOff:keys.split('|').filter(Boolean),kind,arg});
const washList='Programme|Zusatzprogramme Waschen und Tasten';
const dryList='Funkcje dodatkowe|Zusätzliche Programme';
const ovenList='Beheizungsarten|Heating Types|Sposoby grzania';
const dishList='Programme|List of programmes|Wykaz programów';
const dishExtra='Zusätzliche Programme|Additional programmes';
const coffeeList='Auswahl der Getränke|Selection of beverages|Wybór napojów';
const coffeeApp='Programme in Home Connect App|Programmes in Home Connect App';
const simple = (grp,kind,rows) => rows.forEach(([n,k,a])=>qa(grp,n,k,kind,a));
simple('washer','num',[
 ['Максимальная загрузка при стирке, кг','Maximale Beladungsmenge'],
 ['Максимальная скорость вращения при отжиме, об/мин','Maximale Schleuderdrehzahl'],
 ['Уровень шума при стирке, Дб','Geräusch Waschen'],
 ['Уровень шума при отжиме, Дб','Geräusch Schleudern']
]);
simple('washer','class',[
 ['Класс потребления электроэнергии','Energieeffizienzklasse'],
 ['Класс отжима','Schleudereffizienzklasse']
]);
simple('washer','flag',[
 ['Деликатная','Fein/Seide'],
 ['Сокращение времени стирки (vario speed)','Zeit sparen mit varioSpeed'],
 ['Предварительная стирка','Vorwäsche'],
 ['Контроль расхода воды (water perfect plus)','waterPerfect Plus'],
 ['Индикация оставшегося времени','Restzeitanzeige'],
 ['Контроль дисбаланса','Unwuchtkontrolle'],
 ['Мотор (iqdrive)','iQdrive|iQdrive - Effizient, langlebig und leise'],
 ['Освещение барабана','Innenbeleuchtung'],
 ['Шерсть','Wolle/Handwäsche'],
 ['Быстрая','Schnellprogramm 15min/30min']
]);
qa('washer','Тип установки','Bauform','enum',[['отдельностоя','freistehend'],['встраива','integrierbar|einbau']]);
qa('washer','Тип загрузки','','titleEnum',[['фронтал','frontlader|front load'],['вертикал','toplader|top load']]);
qa('washer','Дополнительные программы',washList,'features',[['отжим','schleudern'],['слив','abpumpen']]);
qa('washer','Разглаживание паром (smart finish)',washList,'item',['smartFinish']);
qa('washer','Старт / Пауза',washList,'item',['Start / Pause mit Nachlegefunktion','Start / Pause']);
qa('washer','Автоматическое дозирование (i-dos)','Intelligentes Dosiersystem','feature','i-Dos');
qa('washer','Защита от протечек','Wassersicherheitssystem','feature','aquaStop');
qa('washer','Хлопок','Programm Baumwolle','programRange');
qa('washer','Смешанное белье',washList,'item',['Schnell/Mix','Mix']);
simple('dryer','flag',[
 ['Бережная сушка','Opcja delikatnego suszenia|Schongang'],
 ['Сушка с паром','Program parowy usuwający zagniecenia'],
 ['Полотенца','Program do suszenia ręczników']
]);
qa('dryer','Разглаживание (smart finish)',dryList,'refresh');
qa('dryer','Особенности модели','Poziom hałasu|Geräuschwert','detailsNoise');
simple('dryer','item',[
 ['Хлопок',dryList,['Bawełna','Baumwolle']],['Синтетика',dryList,['Syntetyki','Synthetik']],
 ['Смешанное белье',dryList,['Mieszane','Mix']],['Рубашки / Бизнес',dryList,['Koszule / bluzki','Hemden / Blusen']],
 ['Шерсть',dryList,['Wełna w koszu','Wolle']],['Гигиеническая',dryList,['Higiena Plus','Hygiene Plus']]
]);
qa('hob','Монтаж','Einbaudesign','enum',[['вровень','flächenbündig'],['наклад','aufliegend']]);
qa('hob','Дисплей','Bedienung','feature','display');
qa('hob','Индикатор остаточного тепла','Restwärmeanzeige','flagNonempty');
qa('hob','Функция кратковременного усиления мощности (short boost)','Pan boost','flagNonempty');
qa('hob','Сенсор жарки (frying sensor plus)','Bratsensor verhindert Anbrennen|Anti-Anbrenn-Sensor','flag');
qa('hob','Сенсор приготовления (cooking sensor plus)','Kochsensor Plus','feature','sensor');
qa('hob','Защитное отключение','Sicherheitsvorrichtungen','feature','Abschaltung nach Inaktivitätsdauer');
qa('hob','Размеры ниши для встраивания (ШхГ), см','Nischenmaß für flächenbündige Installation (H x B x T)|Nischenmaße für Installation mm (HxBxT)','nicheHW');
qa('hob','Особенности модели','Haubensteuerung via Kochfeld','detailsFlag','интеграция с вытяжкой');
qa('oven','Тип духовки','','ovenType');
simple('oven','item',[
 ['Верхний и нижний жар',ovenList,['Ober-/Unterhitze']],
 ['Верхний и нижний жар с экономией энергии (eco)',ovenList,['Ober-/Unterhitze sanft']],
 ['Нижний жар',ovenList,['Unterhitze']],['Сушка',ovenList,['Dörren']],
 ['Интенсивный жар',ovenList,['Intensivhitze']],['Томление',ovenList,['Sanftgaren']],
 ['Поддержание температуры',ovenList,['Warmhalten']]
]);
qa('oven','Добавление пара (pulse steam)','Dampf-Technologie','feature','Dampfstoß');
qa('oven','Уровни телескопических направляющих','Auszugssystem','railsNumber');
qa('oven','Экономия времени (vario speed)','','headlineFlag','varioSpeed');
qa('oven','Количество ступеней мощности микроволн','Anzahl der Leistungsstufen','num');
qa('oven','Ступени мощности микроволн, Вт','Mikrowellen Leistungsstufen (W)','mwExact');
qa('oven','Сенсор выпечки (baking sensor)','Sensoren','feature','Backsensor');
qa('oven','Переключатели','Bedienkonzept','enum',[['сенсор','touch'],['поворот','dreh|knob']]);
qa('oven','Дисплей','Bedienkonzept','tft');
qa('oven','Меню','','headlineValue','cookControl Pro');
qa('oven','Размеры ниши для встраивания (ВхШхГ), см','','nicheRange');
qa('hood','Способ монтажа', 'Gerätetyp|Installation type','enum',[['настен','wandmontage|wall-mounted'],['остров','insel'],['встраив','integrier']]);
qa('hood','Режимы работы','Art der Luftführung|Ventilation type','features',[['отвод','abluft'],['циркуляц','umluft']]);
simple('hood','flagNonempty',[
 ['Мотор (iqdrive)', 'iQdrive - Effizient, langlebig und leise|iQdrive'],
 ['Автоматический режим','Automatische Haubensteuerung|Smart Hood Automatic'],
 ['Интенсивный режим','Intensivstufe|Boost position'],
 ['Связь с варочной панелью (cook connect system)','Haubensteuerung via Kochfeld|cookConnect'],
 ['Заслонка обратного напора','Rückstauklappe|No-return airflow flap']
]);
simple('hood','num',[
 ['Максимальная производительность, м3/ч','Lüfterleistung bei Intensivstufe Abluft|Boost position air extraction'],
 ['Максимальный уровень шума, дБ','Lautstärke (Schallleistung) bei Intensivstufe (Abluft)|Sound power boost (2010/30/EC)'],
 ['Освещенность, лк','Gesamtlichtstärke|Total luminance'],
 ['Мощность, Вт','Gesamtgebläseleistung|Total power of the motors'],
 ['Количество ламп','Anzahl der Lampen (Stck)|Number of lights']
]);
qa('hood','Диаметр воздухоотвода','Durchmesser des Abluftstutzens|Diameter of air outlet','oneOfNumbers');
qa('hood','Тип освещения','Art der Lampen|Type of lamps used','enum',[['светодиод','led'],['галоген','halogen']]);
qa('hood','Переключатели','Bedienelemente|Controls','enum',[['сенсор','touch'],['поворот','dreh'],['кноп','taste']]);
qa('hood','Высота, см','Gerätehöhe|Height of the appliance','hoodHeight');
qa('hood','Глубина, см','Gerätetiefe|Dimensions','dimCm');
qa('hood','Высота в режиме циркуляции, см','Gerätehöhe Umluft min|Appliance height recirculating min|Gerätehöhe Umluft max|Appliance height recirculating max','hoodRange');
qa('hood','Особенности модели','Vernetzte Hausgeräte mit Home Connect|Home Connect|Nettogewicht|Weight','detailsHood');
qa('dish','Размеры ниши для встраивания (ВхШхГ), см','','nicheRange');
qa('dish','Количество специальных функций',dishExtra,'count');
simple('dish','item',[
 ['Авто',dishList,['Auto 45-65°C','Auto']],['Эко 50 °C',dishList,['Eco 50°C']],
 ['Ночная / тихая 50 °C',dishList,['Silence 50°C']],['Быстрая',dishList,['Kurz 60°C','Speed 45°C','Kurz','Speed']],
 ['Интенсивная 70°С',dishList,['Intensive 70°C']],['Ускорение мойки (vario speed plus)',dishExtra,['varioSpeed Plus']],
 ['Интенсивная зона (intensive zone)',dishExtra,['intensiveZone']],
 ['Гигиеничная мойка (hygiene plus)',dishExtra+'|Programme die ausschließlich über die HomeConnect App verfügbar sind',['hygienePlus']],
 ['Блеск и сушка (shine and dry)',dishExtra,['Shine & Dry']],['Кнопка «Избранное» (favourite)',dishList,['Favorite','Favourite']],
 ['Уход за машиной (machine care)',dishExtra,['Maschinenpflege']]
]);
qa('dish','Эталонная программа',dishList,'ecoRef');
qa('fridge','Страна производства','','country');
qa('fridge','Тип','','titleEnum',[['встраива','einbau-kühlschrank|einbau'],['отдельностоя','freistehend']]);
qa('fridge','Общий полезный объем, л','Summe der Volumen der Kaltlagerfächer und Kühlfächer','fridgeTotal');
qa('fridge','Объем холодильной камеры, л','Summe der Volumen der Kaltlagerfächer und Kühlfächer','num');
qa('fridge','Зона свежести','Frischesystem','flagNonempty');
qa('fridge','Тип зоны свежести','','headlineValue','hyperFresh Premium');
qa('fridge','Крепление фасадов','Scharnierart','enum',[['плоских шарнир|плоские шарнир|жестк','flachscharnier'],['скользя','schleppscharnier']]);
simple('wine','num',[
 ['Вместимость бутылок 0.75 л, шт','Mögliche Anzahl von 0,75-l-Flaschen'],
 ['Количество температурных зон','Anzahl Temperaturzonen'],
 ['Количество деревянных полок','Anzahl der Holzgitter'],
 ['Годовой расход электроэнергии, кВт/ч','Durchschnittlicher Energieverbrauch in Kilowattstunden pro Jahr (kWh/a) (EU 2017/1369)']
]);
qa('wine','Цвет','Gehäusefarbe/-material','color');
qa('wine','Освещение','LED Beleuchtung mit Präsentationsmodus','typedFlag','светодиод');
qa('wine','Дверной упор','Türanschlag','door');
qa('wine','Возможность перевешивания двери','Türanschlag','feature','wechselbar');
qa('wine','Тип двери','Tür mit Glasdesign','typedFlag','стеклян');
qa('wine','Количество стёкол дверцы','Art der Glasstür','num');
qa('wine','Фильтр защиты от ультрафиолетового излучения в двери','Art der Glasstür','feature','UV-Filter');
qa('wine','Тип ручки','Türgriff','enum',[['внешн','stangengriff'],['встроен','integriert']]);
qa('wine','Габариты ниши для встраивания (ВхШхГ), см','','nicheRange');
qa('wine','Габариты ниши для встраивания (В?Ш?Г), см','','nicheRange');
qa('wine','Диапазон температур','Temperaturbereich','range');
qa('wine','Длина шнура питания, см','Länge Anschlusskabel','cord');
qa('micro','Вид','Gerätetyp','enum',[['встраива','integrierbar|einbau'],['отдельностоя','freistehend']]);
qa('micro','Гидролизная очистка','Integriertes Reinigungssystem','feature','hydrolytisch');
simple('coffee','item',[
 ['Ристретто',coffeeList,['Ristretto']],['Эспрессо',coffeeList,['Espresso']],['Эспрессо Макиато',coffeeList,['Espresso Macchiato']],
 ['Капучино',coffeeList,['Cappuccino']],['Латте Макиато',coffeeList,['Latte Macchiato']],
 ['Кофе с молоком',coffeeList,['Milchkaffee','Café au lait','Café con leche']],
 ['Молочная пена',coffeeList,['Geschäumte Milch','Milk foam']],['Теплое молоко',coffeeList,['Warme Milch','Warm milk']],
 ['Горячая вода',coffeeList,['Heißwasser','Hot water']],['Флэт Уайт',coffeeList,['Flat white']],['Американо',coffeeList,['Americano']],
 ['Кофе крема (caffe crema)',coffeeList,['Caffe Crema']],['Большой кофе (caffe grande)',coffeeList,['Caffe Grande']],
 ['Холодный кофе',coffeeList,['Cold Brew']],['Эспрессо Допио',coffeeList,['Espresso doppio']],
 ['Кофе кортадо',coffeeList+'|'+coffeeApp,['Café cortado','Cortado']],
 ['Медленное заваривание',coffeeList,['Slow Brew']],['Большой кофе (xl)',coffeeList,['XL Kaffee']],
 ['Подача горячей воды',coffeeList,['Heißwasser','Heißes Wasser XL','Hot water']]
]);
qa('coffee','Функция Кофейник','Kannenfunktion','flag');
qa('coffee','Контроль крепости кофе','Individuell einstellbare Parameter','item',['Stärke']);
qa('coffee','Регулировка степени помола','Mahlgrad-Einstellung','flagNonempty');

const qaKey = x => normName(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss').replace(/ł/g,'l').replace(/[‐‑–—−]/g,'-').replace(/\s*\/\s*/g,'/').replace(/\s*°\s*/g,'°').replace(/\s+/g,' ').trim();
const qaCompact = x=>qaKey(x).replace(/[^\p{L}\p{N}]+/gu,'');
const qaHas = (value, wanted) => wanted.split('|').some(x=>qaKey(value).includes(qaKey(x)));
const qaList = x=>String(x||'').split(/[,;]\s*/).map(clean).filter(Boolean);
const qaBoolean = v=>isNo(v)?false:(isYes(v)?true:null);
function qaCompare(f, ours, off) {
 const s=off?.specs||{}, arg=f.arg, kind=f.kind;
 const pairs=f.namesOff.map(n=>[n,getBy(s,[n])]).filter(p=>p[1]!=null&&!isNA(p[1]));
 let v=pairs[0]?.[1]??null, evidence=pairs.map(p=>p[0]+': '+p[1]).join('; ');
 const finish=(status,value=v,why='',notes=[])=>mkRec(f,ours,value??'',value??'—',status,notes,why||evidence);
 const unknown=(why='Нет подтверждающих данных производителя')=>finish('only_ours',v,why);
 const flag=(value,why)=>value==null?unknown():finish((!isNo(ours))===value?'ok':'diff',v,why);
 const title=off?.title||'';
 const head = prefix=>Object.keys(s).find(k=>qaKey(k).startsWith(qaKey(prefix)) && !isNo(s[k])&&!isNA(s[k]));
 const enumCompare=(raw)=>{
   if(!raw) return unknown();
   const entry=arg.find(([a])=>qaHas(ours,a));
   return entry?finish(qaHas(raw,entry[1])?'ok':'diff',raw):unknown('Нет правила для этого значения');
 };
 if(!off) return unknown();
 if(kind==='titleEnum')return enumCompare(title);
 if(kind==='ovenType'){
   let requirements=[];
   if(/свч|микроволн/i.test(ours))requirements.push(/mikrowell|microwave/i);
   if(/пар/i.test(ours))requirements.push(/dampf|steam/i);
   if(!requirements.length)return unknown('Не определён состав функций духовки');
   return finish(requirements.every(re=>re.test(title))?'ok':'diff',title);
 }
 if(kind==='headlineFlag'||kind==='headlineValue'||kind==='country'){
   let key=head(kind==='country'?'Made in Germany':arg);
   if(kind==='country'&&!/герман/i.test(ours))return unknown('Страна не подтверждена');
   if(!key)return unknown();
   if(kind==='headlineValue'&&!qaCompact(ours).includes(qaCompact(arg)))return finish('diff',key);
   return finish(kind==='headlineFlag'&&isNo(ours)?'diff':'ok',key);
 }
 if(kind==='fridgeTotal'){
   if(v==null)return unknown();
   // Суммируем объёмы только при наличии характеристики морозильного отделения;
   // для однокамерного холодильника берём его объём.
   const freezer=Object.keys(s).find(k=>/summe der volumen.*gefrier|total volume.*frozen/i.test(k));
   const total=Object.keys(s).find(k=>/gesamtnutzinhalt|gesamter nutzinhalt|total volume of compartments/i.test(k));
   if(total)return finish(cmpNum(ours,s[total])?'ok':'diff',s[total]+' l');
   const extra=freezer&&!isNA(s[freezer])?num1(s[freezer]):null;
   if(extra==null&&!/einbau-kühlschrank|refrigerator/i.test(title))return unknown();
   const n=num1(v)+(extra||0);
   return finish(cmpNum(ours,n)?'ok':'diff',String(n)+' l',evidence);
 }
 if(kind==='nicheRange'){
   const keys=['Nischenhöhe minimal','Nischenhöhe maximal','Nischenbreite minimal','Nischenbreite maximal','Nischentiefe'];
   const n=keys.map(k=>num1(getBy(s,[k])));
   if(n.some(x=>x==null))return unknown();
   const groups=String(ours).split(/\s*[xх×]\s*/i).map(nums);
   if(groups.length!==3||groups.some(g=>!g.length||g.length>2))return unknown('Не распознаны размеры ниши');
   const ranges=[[n[0]/10,n[1]/10],[n[2]/10,n[3]/10],[n[4]/10,n[4]/10]];
   const statuses=groups.map((g,i)=>g.length===2?(Math.abs(g[0]-ranges[i][0])<0.051&&Math.abs(g[1]-ranges[i][1])<0.051):(g[0]>=ranges[i][0]-0.051&&g[0]<=ranges[i][1]+0.051));
   const display=ranges.map(([a,b])=>a===b?String(a):a+'–'+b).join(' х ')+' см';
   return finish(statuses.every(Boolean)?'ok':'diff',display,keys.map((k,i)=>k+': '+n[i]+' mm').join('; '));
 }
 if(kind==='detailsNoise'){
   const match=String(ours).match(/(?:уровень\s*шума|шум)\s*[-–:]?\s*(\d+(?:[.,]\d+)?)\s*дб/i);
   if(!match||v==null)return unknown();
   return finish(cmpNum(match[1],v)?'ok':'diff',v+' дБ',evidence);
 }
 if(kind==='detailsFlag'){
   if(!qaHas(ours,arg)||v==null)return unknown();
   return finish(isNo(v)?'diff':isYes(v)?'ok':'partial',v,evidence);
 }
 if(kind==='detailsHood'){
   const results=[];
   if(/home\s*connect/i.test(ours)){const a=getBy(s,['Vernetzte Hausgeräte mit Home Connect','Home Connect']);if(a!=null)results.push([isYes(a)?'ok':isNo(a)?'diff':'partial','Home Connect: '+a]);}
   const m=String(ours).match(/вес\s*[-–:]?\s*(\d+(?:[.,]\d+)?)\s*кг/i);
   if(m){const a=getBy(s,['Nettogewicht','Weight']);if(a!=null)results.push([cmpNum(m[1],a)?'ok':'diff','Вес: '+a+' кг']);}
   if(!results.length)return unknown();
   const remaining=String(ours).replace(/home\s*connect/ig,'').replace(/вес\s*[-–:]?\s*\d+(?:[.,]\d+)?\s*кг/ig,'').replace(/[\s;,.]/g,'');
   return finish(results.some(x=>x[0]==='diff')?'diff':remaining||results.some(x=>x[0]==='partial')?'partial':'ok',results.map(x=>x[1]).join('; '));
 }
 if(v==null)return unknown();
 if(kind==='num'||kind==='color'||kind==='door'||kind==='range'||kind==='cord'||kind==='count')return compareOne(f,ours,off,{});
 if(kind==='class')return finish(qaEnergy(ours)===qaEnergy(v)?'ok':'diff');
 if(kind==='enum'){if(f.grp==='hood'&&f.namesOurs[0]==='Переключатели'&&/via app/i.test(v)&&!qaHas(v,'touch|dreh|taste'))return unknown('Указано управление через приложение, тип физических переключателей не подтверждён');return enumCompare(v);}
 if(kind==='flag')return flag(qaBoolean(v));
 if(kind==='flagNonempty')return flag(isNo(v)?false:true);
 if(kind==='typedFlag')return isNo(v)?finish('diff'):!qaHas(ours,arg)?finish('diff'):finish(isYes(v)?'ok':'partial');
 if(kind==='feature'){
   if(isNo(v))return finish(isNo(ours)?'ok':'diff');
   const has=qaHas(v,arg);
   return finish(has===(!isNo(ours))?'ok':'diff');
 }
 if(kind==='features'){
   const chosen=arg.filter(([a])=>qaHas(ours,a));
   if(!chosen.length)return unknown('Не распознан заявленный набор функций');
   const actual=pairs.map(p=>p[1]).join('; ');
   if(f.grp==='hood'&&f.namesOurs[0]==='Режимы работы'&&/convertible/i.test(actual))return finish(chosen.length===2?'ok':'partial',actual,'Convertible: режимы отвода и циркуляции');
   const hits=chosen.filter(([,a])=>qaHas(actual,a));
   const remaining=String(ours).split(/[;,]/).filter(t=>t.trim()&&!arg.some(([a])=>qaHas(t,a)));
   return finish(hits.length!==chosen.length?'diff':remaining.length?'partial':'ok',actual);
 }
 if(kind==='item'){
   const items=pairs.flatMap(([k,val])=>qaList(val).map(item=>({k,item})));
   const hits=items.filter(({item})=>arg.some(a=>qaCompact(item)===qaCompact(a)));
   // Режим с конкретной температурой подтверждаем не по имени, а по числовому диапазону именно этого режима.
   const expected=nums(ours);
   let status=hits.length?(!isNo(ours)?'ok':'diff'):(isNo(ours)?'ok':'diff');
   if(hits.length&&expected.length&&/°/.test(ours)&&!hits.some(h=>setEq(expected,nums(h.item),0.01)))status='diff';
   return finish(status,hits.length?hits.map(h=>h.item).join('; '):pairs.map(p=>p[1]).join('; '),hits.length?hits.map(h=>h.k+': '+h.item).join('; '):'Не найдено точного режима в указанных списках');
 }
 if(kind==='programRange'){
   const n=nums(ours),a=nums(v);
   if(isNo(v))return finish(isNo(ours)?'ok':'diff');
   if(isNo(ours))return finish('diff');
   return finish(n.length?(a.length&&n.every(x=>x===Math.max(...a))?'ok':'diff'):'ok');
 }
 if(kind==='refresh'){
   const items=pairs.flatMap(p=>qaList(p[1]));
   const allowed=items.filter(x=>/odświeżanie zimne|auffrischen|refresh/i.test(x));
   const n=nums(ours),confirmed=n.filter(x=>allowed.some(a=>nums(a).includes(x)));
   return finish(n.length&&confirmed.length===n.length?'ok':'diff',allowed.join('; ')||v);
 }
 if(kind==='railsNumber'){
   const m=String(v).match(/(\d+)\s*-?fach\s+Auszug/i);
   if(!m)return unknown('В источнике не указано число установленных уровней');
   return finish(cmpNum(ours,m[1])?'ok':'diff');
 }
 if(kind==='tft'){
   const advertised=head('TFT-Full-Touchdisplay');
   const raw=[v,advertised||''].join('; ');
   return finish(/тфт|tft/i.test(ours)&&/tft/i.test(raw)?'ok':'diff',raw);
 }
 if(kind==='mwExact'){
   const offN=nums(v), ourN=nums(ours);
   if(/boost/i.test(v)){const max=num1(getBy(s,['Maximale Mikrowellenleistung']));if(max==null)return finish('partial',v,'Усиленная ступень без указанной мощности');offN.push(max);}
   return finish(setEq(ourN,offN,0.01)?'ok':'diff',offN.join(', ')+' Вт',evidence);
 }
 if(kind==='nicheHW'){
   const a=nums(v),b=nums(ours);
   if(a.length!==3||b.length!==2)return unknown('Не распознаны Ш×Г');
   return finish(b.every((x,i)=>Math.abs(x-a[i+1]/10)<0.051)?'ok':'diff',a.slice(1).map(x=>x/10).join(' х ')+' см');
 }
 if(kind==='oneOfNumbers')return finish(nums(v).includes(num1(ours))?'ok':'diff');
 if(kind==='dimCm')return finish(Math.abs(num1(ours)-num1(v)/10)<0.051?'ok':'diff',String(num1(v)/10)+' см');
 if(kind==='hoodHeight'){
   if(nums(ours).length!==1){const limits=['Gerätehöhe Abluft min','Appliance height exhaust air min','Gerätehöhe Umluft max','Appliance height recirculating max'];const candidates=limits.map(k=>num1(getBy(s,[k]))).filter(x=>x!=null).map(x=>x/10);return finish(candidates.length>=2&&setEq(nums(ours),candidates,0.051)?'partial':'only_ours',String(num1(v)/10)+' см','Высота корпуса и полный габарит с коробом — разные параметры');}
   return finish(Math.abs(num1(ours)-num1(v)/10)<0.051?'ok':'diff',String(num1(v)/10)+' см');
 }
 if(kind==='hoodRange'){
   const vals=pairs.map(p=>num1(p[1])/10), actual=nums(ours);
   if(vals.length!==2)return unknown();
   // Единственная цифра проверяется по соответствующему максимуму, а не произвольной точке диапазона.
   return finish(actual.length===1?(Math.abs(actual[0]-vals[1])<0.051?'ok':'diff'):setEq(actual,vals,0.051)?'ok':'diff',vals.join('–')+' см');
 }
 if(kind==='ecoRef'){
   const eco=qaList(v).find(x=>/^eco\s*50/i.test(x));
   return eco?finish(/^эко|^eco/i.test(ours)?'ok':'diff',eco):unknown();
 }
 return unknown();
}

function qaEnergy(s) {
 return clean(s).toUpperCase().replace(/[АВСКМТЕНРХ]/g,ch=>({'А':'A','В':'B','С':'C','К':'K','М':'M','Т':'T','Е':'E','Н':'H','Р':'P','Х':'X'}[ch]||ch)).replace(/\s+/g,'');
}
function qaPower(v,label) { const n=num1(v); if(n==null)return null;return /(?:квт|kw)/i.test(v)||(!/(?:вт|\bw\b)/i.test(v)&&/(?:квт|kw)/i.test(label))?n*1000:n; }
function qaColors(value){
 const t=qaKey(value),colors=[];
 if(/черн|schwarz|czarn|zwart|cern|preto|black|sapphire/i.test(t))colors.push('черный');
 if(/бел|weiss|bial|wit|bila|branco|white/i.test(t))colors.push('белый');
 if(/нерж|edelstahl|stalowy|inox|nerez|stainless|roestvrij|stal szlachetna|brushed/i.test(t))colors.push('нержавеющая сталь');
 if(/сер[ыо]|grau|szary|grijs|seda|cinzento|gray|grey/i.test(t))colors.push('серый');
 return colors.length?colors:[t];
}
function compareSpecs(oursMap,sources,isSet,grouped) {
 const rows=[],ctxBySource=new Map();
 const route={};
 if(isSet&&grouped)Object.keys(grouped).forEach(g=>{
  const gt=GROUP_TYPE.find(([re])=>re.test(g));
  if(gt){const src=sources.find(s=>modelType(s.model,s.data?.title)===gt[1]);if(src)Object.keys(grouped[g]).forEach(n=>{route[normName(n)]=src;});}
 });
 for(const [name,value] of Object.entries(oursMap)){
  const nn=normName(name);
  if(!value)continue;
  const candidates=route[nn]?[route[nn]]:sources.length?sources:[null];
  let choices=[];
  for(const src of candidates){
   const type=src?modelType(src.model,src.data?.title):'other';
   const qaField=QA_RULES.find(f=>f.grp===type&&f.namesOurs.some(n=>normName(n)===nn));
   const candidatesOld=SPEC_FIELDS.filter(f=>(f.grp===type||f.grp==='any'||type==='micro'&&f.grp==='oven')&&f.namesOurs.some(n=>normName(n)===nn));
   // Actual name, not the first alias, is needed for units and highlighting.
   const off=src?.found?src.data:null;
   const ctx=ctxBySource.get(src)||{};ctxBySource.set(src,ctx);
   const fields=qaField?[qaField]:candidatesOld.sort((a,b)=>(b.grp===type)-(a.grp===type));
   let rec=null;
   for(const base of fields){
    const field={...base,namesOurs:[name]};
    const result=qaField?qaCompare(field,value,off):compareOne(field,value,off,ctx);
    if(result&&(!rec||rec.status==='only_ours'&&result.status!=='only_ours'))rec=result;
    if(rec&&rec.status!=='only_ours')break;
   }
   if(rec)choices.push({rec,src});
  }
  if(!choices.length)continue;
  let {rec,src}=choices[0];
  if(isSet&&!route[nn]&&choices.length>1){
   const usable=choices.filter(x=>x.rec.status!=='only_ours');
   if(usable.length===1)({rec,src}=usable[0]);
   else if(usable.length>1){rec={...rec,status:'partial',notes:[...(rec.notes||[]),'Неоднозначная принадлежность характеристики к модели комплекта']};}
  }
  rec.src=src?.found?src.locale:'';
  rec.model=src?.model||'';
  rec.localesFound=(src?.variants||[]).map(v=>v.locale);
  rec.localesMissing=(src?.missing||[]).map(v=>v.locale);
  rows.push(rec);
 }
 return rows;
}

/* ============================ ИКОНКИ ============================ */
const SVG = {
  ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12.5l3.2 3.2L17 9"/></svg>',
  diff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 8l8 8M16 8l-8 8"/></svg>',
  partial: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.5v4.5"/><circle cx="12" cy="16" r="0.6"/><path d="M10.6 5.6L4.9 15.4a1.6 1.6 0 001.4 2.4h11.4a1.6 1.6 0 001.4-2.4L13.4 5.6a1.6 1.6 0 00-2.8 0z"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 11v4"/><circle cx="12" cy="8.6" r="0.6"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 8l8 8M16 8l-8 8"/></svg>',
  ext: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7h8v8"/><path d="M17 7l-9 9"/></svg>',
  globe: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><path d="M4.5 12h15M12 4.5c2.2 2.4 2.2 12.6 0 15M12 4.5c-2.2 2.4-2.2 12.6 0 15"/></svg>'
};
const stTitle = s => s === 'diff' ? 'Расхождение' : s === 'ok' ? 'Совпадает' : s === 'partial' ? 'Частичное совпадение' : 'Только с одной стороны';
const stLabel = s => ({ ok: 'совпало', diff: 'расхождение', partial: 'частично', only_ours: 'только у нас', only_off: 'только оф.' })[s] || s;

/* ============================ UI ============================ */
GM_addStyle(`
#sc-root{position:fixed;inset:0;z-index:2147483640;pointer-events:none;color:#dff4f6;
  font-family:'Segoe UI',system-ui,-apple-system,Arial,sans-serif;font-size:13px;line-height:1.45}
:where(#sc-root *){box-sizing:border-box;margin:0;padding:0;font-family:inherit;line-height:inherit}
#sc-toggle{pointer-events:auto;position:fixed;right:18px;bottom:18px;display:flex;align-items:center;gap:10px;
  background:linear-gradient(135deg,#0d2530,#0a1e26);border:1px solid #1b4152;color:#dff4f6;padding:11px 18px;border-radius:999px;
  cursor:pointer;font-size:13px;font-weight:700;letter-spacing:.04em;box-shadow:0 8px 28px rgba(0,0,0,.5);transition:transform .18s}
#sc-toggle:hover{transform:translateY(-2px)}
#sc-toggle .led{width:9px;height:9px;border-radius:50%;background:#4d7482;flex-shrink:0}
#sc-toggle.ok .led{background:#3ddc84}#sc-toggle.diff .led{background:#ff5d5d}
#sc-toggle.partial .led{background:#ffb020}#sc-toggle.wait .led{background:#ffb020;animation:scp 1s infinite}
@keyframes scp{50%{opacity:.3}}
#sc-panel{pointer-events:auto;position:fixed;right:16px;bottom:70px;width:min(660px,calc(100vw - 24px));max-height:min(86vh,820px);
  display:none;flex-direction:column;background:radial-gradient(1000px 380px at 100% 0%,rgba(0,194,199,.10),transparent 60%),linear-gradient(180deg,#0a1e26,#06141a);
  border:1px solid #1b4152;border-radius:18px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.6)}
#sc-panel.open{display:flex}
#sc-head{display:flex;align-items:center;gap:9px;padding:13px 15px;border-bottom:1px solid #1b4152;flex-wrap:wrap;
  background:linear-gradient(90deg,rgba(0,194,199,.14),transparent 70%)}
#sc-head .logo{width:32px;height:32px;border-radius:9px;background:linear-gradient(135deg,#00c2c7,#007a8a);display:flex;align-items:center;
  justify-content:center;font-weight:900;color:#04222b;font-size:14px;flex-shrink:0}
#sc-head b{font-size:13.5px;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
#sc-head .ver{font-size:10px;color:#7fa8b3;border:1px solid #1b4152;padding:3px 8px;border-radius:999px;white-space:nowrap}
#sc-head .st{margin-left:auto;font-size:11px;font-weight:700;padding:5px 11px;border-radius:999px;border:1px solid #1b4152;color:#7fa8b3;white-space:nowrap}
#sc-head .st.ok{color:#3ddc84;border-color:#3ddc84}#sc-head .st.diff{color:#ff5d5d;border-color:#ff5d5d}#sc-head .st.partial{color:#ffb020;border-color:#ffb020}
.sc-hbtn{background:#0d2530;border:1px solid #1b4152;color:#7fa8b3;border-radius:999px;padding:6px 12px;font-size:11px;font-weight:700;
  cursor:pointer;transition:.15s;white-space:nowrap;display:inline-flex;align-items:center;gap:6px}
.sc-hbtn svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
.sc-hbtn.on{color:#04222b;background:#00c2c7;border-color:#00c2c7}
.sc-hbtn:hover{border-color:#00c2c7}
#sc-close{background:#0d2530;border:1px solid #1b4152;color:#7fa8b3;width:32px;height:32px;border-radius:9px;cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;padding:8px;transition:.15s;flex-shrink:0}
#sc-close:hover{color:#ff5d5d;border-color:#ff5d5d}
#sc-close svg{width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}
#sc-vpn-note{flex:none;padding:9px 15px;background:#302716;color:#ffdb99;border-bottom:1px solid #725625;font-size:12px;line-height:1.45;overflow-wrap:anywhere}
#sc-body{overflow-y:auto;padding:16px;flex:1}
#sc-body::-webkit-scrollbar,.sc-scroll::-webkit-scrollbar{width:10px;height:10px}
#sc-body::-webkit-scrollbar-track,.sc-scroll::-webkit-scrollbar-track{background:#06141a}
#sc-body::-webkit-scrollbar-thumb,.sc-scroll::-webkit-scrollbar-thumb{background:linear-gradient(#00c2c7,#007a8a);border-radius:99px;border:2px solid #06141a}
#sc-body::-webkit-scrollbar-thumb:hover,.sc-scroll::-webkit-scrollbar-thumb:hover{background:#38e1ff}
.sc-meta{font-size:11.5px;color:#7fa8b3;line-height:1.55;margin-bottom:10px}
.sc-meta b{color:#dff4f6}
.sc-chips{display:flex;flex-wrap:wrap;gap:8px}
.sc-chip{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:700;padding:7px 13px;border-radius:999px;
  background:#0d2530;border:1px solid #1b4152;color:#9fc3cd;line-height:1.2;white-space:nowrap}
.sc-chip i{font-style:normal;opacity:.75;font-weight:600}
.sc-chip.diff{background:rgba(255,93,93,.14);border-color:rgba(255,93,93,.55);color:#ff9d9d}
.sc-chip.ok{background:rgba(61,220,132,.12);border-color:rgba(61,220,132,.5);color:#8ce8b4}
.sc-chip.partial{background:rgba(255,176,32,.12);border-color:rgba(255,176,32,.5);color:#ffd58a}
.sc-src{border:1px solid #1b4152;border-radius:14px;overflow:hidden;margin-bottom:14px;background:rgba(6,20,26,.5)}
.sc-src-head{background:linear-gradient(90deg,#11303c,#0d2530);padding:12px 15px;font-size:12px;font-weight:700;display:flex;
  justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid #1b4152}
.sc-src-head span{color:#dff4f6;letter-spacing:.02em}
.sc-src-head a{color:#38e1ff;font-weight:600;font-size:10.5px;display:inline-flex;align-items:center;gap:5px;text-decoration:none;
  padding:4px 9px;border:1px solid rgba(56,225,255,.3);border-radius:999px;white-space:nowrap;transition:.15s}
.sc-src-head a:hover{background:rgba(56,225,255,.12);border-color:#38e1ff}
.sc-src-head a svg{width:11px;height:11px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
.sc-stats{padding:13px 15px}
.sc-geo{padding:12px 15px;border-top:1px solid #11303c;border-bottom:1px solid #11303c;background:rgba(13,37,48,.4)}
.sc-geo-row{display:flex;gap:9px;align-items:flex-start;margin-bottom:9px}
.sc-geo-row:last-child{margin-bottom:0}
.sc-geo-lbl{font-size:9.5px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;padding-top:5px;min-width:74px;flex-shrink:0}
.sc-geo-lbl.hit{color:#3ddc84}
.sc-geo-lbl.miss{color:#5f8794}
.sc-geo-list{display:flex;flex-wrap:wrap;gap:5px}
.sc-loc{font-size:10px;font-weight:800;font-family:ui-monospace,Consolas,monospace;padding:4px 9px;border-radius:7px;
  border:1px solid #1b4152;background:#0d2530;color:#7fa8b3;cursor:pointer;transition:.14s;letter-spacing:.03em}
.sc-loc:hover{border-color:#38e1ff;color:#38e1ff;transform:translateY(-1px)}
.sc-loc.on{background:linear-gradient(135deg,#00c2c7,#0090a0);border-color:#00c2c7;color:#04222b;box-shadow:0 3px 12px rgba(0,194,199,.35)}
.sc-loc.miss{cursor:default;opacity:.5;text-decoration:line-through;background:transparent}
.sc-loc.miss:hover{transform:none;border-color:#1b4152;color:#7fa8b3}
.sc-geo-none{font-size:10.5px;color:#5f8794;font-style:italic;padding-top:4px}
.sc-table{width:100%;border-collapse:collapse;font-size:11.5px;table-layout:auto}
.sc-table th{background:#0d2530;color:#7fa8b3;text-align:left;padding:9px 12px;font-size:10px;text-transform:uppercase;letter-spacing:.06em;font-weight:700}
.sc-table td{padding:10px 12px;border-top:1px solid #11303c;vertical-align:top;color:#dff4f6;word-break:break-word}
.sc-table tr.diff td{background:rgba(255,93,93,.07)}
.sc-table tr.partial td{background:rgba(255,176,32,.06)}
.sc-table td.f{color:#fff;font-weight:600;width:30%}
.sc-table td.o{width:19%}
.sc-table td.a{width:46px;text-align:right}
.sc-off-tr{display:block;color:#dff4f6;line-height:1.5}
.sc-off-orig{display:block;color:#5f8794;font-size:10px;line-height:1.4;margin-top:4px;font-style:italic}
.sc-show{background:#0d2530;border:1px solid #1b4152;border-radius:9px;padding:7px 10px;cursor:pointer;display:inline-flex;
  align-items:center;justify-content:center;transition:.15s;min-width:34px;min-height:30px}
.sc-show svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;display:block}
.sc-show.diff{color:#ff5d5d;border-color:rgba(255,93,93,.5)}
.sc-show.partial{color:#ffb020;border-color:rgba(255,176,32,.5)}
.sc-show.ok{color:#3ddc84;border-color:rgba(61,220,132,.5)}
.sc-show.only_ours,.sc-show.only_off{color:#7fa8b3}
.sc-show:hover{background:#11303c;transform:translateY(-1px)}
.sc-empty{padding:20px 16px;text-align:center;color:#8ce8b4;font-size:12px}
.sc-warn{background:rgba(255,176,32,.1);border:1px solid rgba(255,176,32,.4);border-radius:10px;padding:12px 14px;font-size:11.5px;
  color:#ffd58a;line-height:1.55;margin-bottom:12px}
.sc-btn{display:inline-flex;align-items:center;gap:7px;background:linear-gradient(135deg,#00c2c7,#0090a0);color:#04222b;border:0;
  border-radius:10px;padding:10px 17px;font-size:12px;font-weight:800;cursor:pointer;text-decoration:none;transition:.15s}
.sc-btn:hover{filter:brightness(1.08);transform:translateY(-1px)}
.sc-btn.ghost{background:#0d2530;color:#dff4f6;border:1px solid #1b4152}
.sc-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:10px}
.sc-pop{position:absolute;z-index:2147483647;width:min(440px,calc(100vw - 24px));background:#0d2530;border:1px solid #1b4152;
  border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,.55);padding:16px;font-size:12px;color:#dff4f6;max-height:82vh;overflow-y:auto}
.sc-pop b{color:#fff}
.sc-pop .lbl{color:#7fa8b3;font-size:10px;text-transform:uppercase;letter-spacing:.06em;margin-top:11px;font-weight:700}
.sc-pop .val{margin-top:5px;padding:9px 11px;background:#06141a;border-radius:8px;border-left:3px solid #00c2c7;line-height:1.55;word-break:break-word}
.sc-pop .val.orig{border-left-color:#4d7482;color:#9fc3cd;font-style:italic;font-size:11px}
.sc-pop .val.tr{border-left-color:#38e1ff}
.sc-pop .verdict{margin-top:13px;padding:11px 12px;border-radius:10px;font-size:11.5px;line-height:1.55;display:flex;gap:9px;align-items:flex-start}
.sc-pop .verdict svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0;margin-top:2px}
.sc-pop .verdict.ok{background:rgba(61,220,132,.12);color:#8ce8b4;border:1px solid rgba(61,220,132,.4)}
.sc-pop .verdict.diff{background:rgba(255,93,93,.12);color:#ff9d9d;border:1px solid rgba(255,93,93,.4)}
.sc-pop .verdict.partial{background:rgba(255,176,32,.12);color:#ffd58a;border:1px solid rgba(255,176,32,.4)}
.sc-pop .verdict.only_ours,.sc-pop .verdict.only_off{background:rgba(127,168,179,.1);color:#9fc3cd;border:1px solid #1b4152}
.sc-pop .note{color:#7fa8b3;font-size:10.5px;margin-top:7px;line-height:1.5}
.sc-pop .act{display:flex;gap:7px;margin-top:14px;flex-wrap:wrap}
.sc-pop button{font-size:11px;padding:7px 12px;border-radius:8px;border:1px solid #1b4152;background:#00c2c7;color:#04222b;cursor:pointer;font-weight:700}
.sc-pop button.sec{background:#06141a;color:#dff4f6}
.sc-pop button:hover{filter:brightness(1.1)}
.sc-inline{display:inline-flex;align-items:center;gap:5px;margin-left:8px;padding:4px 11px;border-radius:999px;font-size:10px;
  font-weight:700;line-height:1.5;cursor:pointer;border:1px solid;vertical-align:middle;background:#fff;transition:.15s}
.sc-inline svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;display:block;flex-shrink:0}
.sc-inline:hover{filter:brightness(.96);transform:translateY(-1px)}
.sc-st-ok{color:#15803d;border-color:#bbf7d0;background:#f0fdf4}
.sc-st-diff{color:#b91c1c;border-color:#fecaca;background:#fef2f2}
.sc-st-partial{color:#b45309;border-color:#fde68a;background:#fffbeb}
.sc-row-ok .characteristics__property{background:rgba(21,128,61,.06)!important;box-shadow:inset 3px 0 0 #22c55e}
.sc-row-diff .characteristics__property{background:rgba(185,28,28,.06)!important;box-shadow:inset 3px 0 0 #ef4444}
.sc-row-partial .characteristics__property{background:rgba(180,83,9,.06)!important;box-shadow:inset 3px 0 0 #f59e0b}
.sc-cell-ok{background:rgba(21,128,61,.07)!important;box-shadow:inset 3px 0 0 #22c55e}
.sc-cell-diff{background:rgba(185,28,28,.07)!important;box-shadow:inset 3px 0 0 #ef4444}
.sc-cell-partial{background:rgba(180,83,9,.07)!important;box-shadow:inset 3px 0 0 #f59e0b}
.compare-table-block__row.sc-cell-ok,.compare-table-block__row.sc-cell-diff,.compare-table-block__row.sc-cell-partial{background:none!important;box-shadow:none!important}
.compare-table-block__cell .sc-inline{margin:7px 0 0 0}
#sc-toast{pointer-events:auto;position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(16px);background:#0d2530;
  border:1px solid #00c2c7;color:#dff4f6;padding:12px 20px;border-radius:12px;font-size:13px;font-weight:600;opacity:0;visibility:hidden;
  transition:.25s;box-shadow:0 14px 40px rgba(0,0,0,.5);z-index:2147483647}
#sc-toast.show{opacity:1;visibility:visible;transform:translateX(-50%)}
@media(max-width:640px){
  #sc-head .st{margin-left:0}
  .sc-table td.f{width:auto}
  .sc-geo-row{flex-direction:column;gap:5px}
  .sc-geo-lbl{min-width:0}
}
`);

const root = document.createElement('div');
root.id = 'sc-root';
root.innerHTML = '<button id="sc-toggle"><span class="led"></span><span id="sc-ttxt">Сверка Siemens v' + VER + '</span></button>' +
  '<div id="sc-panel"><div id="sc-head"><div class="logo">S</div><b>Siemens&nbsp;Сверка</b><span class="ver">v' + VER + '</span>' +
  '<button id="sc-all" class="sc-hbtn" title="Проверять все локали и показывать, где найдено / где нет">' + SVG.globe + 'Все локали</button>' +
  '<button id="sc-tr" class="sc-hbtn on" title="Показывать перевод оф. значений">Перевод</button>' +
  '<span class="st" id="sc-st">idle</span><button id="sc-close" title="Закрыть">' + SVG.close + '</button></div><div id="sc-vpn-note" role="note">Если скрипт не нашёл товар на сайте Siemens, попробуйте включить VPN и повторить сверку.</div><div id="sc-body"></div></div>' +
  '<div id="sc-toast"></div>';
document.body.appendChild(root);
const $ = id => document.getElementById(id);
const body = $('sc-body');
let lastReport = null, panelPops = [], showTr = GM_getValue('sc_showtr', true), SRC_MAP = {}, srcSeq = 0;
$('sc-tr').classList.toggle('on', showTr);
$('sc-all').classList.toggle('on', probeAll);
$('sc-tr').onclick = () => { showTr = !showTr; GM_setValue('sc_showtr', showTr); $('sc-tr').classList.toggle('on', showTr); if (lastReport) renderReport(); };
$('sc-all').onclick = () => {
  probeAll = !probeAll; GM_setValue('sc_probeall', probeAll); $('sc-all').classList.toggle('on', probeAll);
  toast(probeAll ? 'Все локали: следующий запуск проверит все страны' : 'Быстрый режим: остановка на первой найденной');
};
$('sc-toggle').onclick = () => { const p = $('sc-panel'); if (!p.classList.contains('open')) { p.classList.add('open'); if (!lastReport) runNow(); } else p.classList.remove('open'); };
$('sc-close').onclick = () => $('sc-panel').classList.remove('open');
let toastT = null;
function toast(m) { const t = $('sc-toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800); }
function setSt(cls, txt) { const s = $('sc-st'); s.className = 'st ' + cls; s.textContent = txt; $('sc-toggle').className = cls; $('sc-ttxt').textContent = txt; }
function setBody(h) { body.innerHTML = h; }
function closePop() { document.querySelectorAll('.sc-pop').forEach(n => n.remove()); }
function makeInline(rec) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'sc-inline sc-st-' + rec.status;
  b.innerHTML = (SVG[rec.status] || SVG.info) + '<span>оф.</span>';
  b.title = stTitle(rec.status);
  b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); showPop(b, rec); };
  return b;
}
function locListHtml(list, cls) {
  if (!list || !list.length) return '<span class="sc-geo-none">—</span>';
  return list.map(l => '<span class="' + cls + '">' + esc(String(l).toUpperCase()) + '</span>').join('');
}
function showPop(anchor, rec) {
  closePop();
  const p = document.createElement('div');
  p.className = 'sc-pop sc-scroll';
  const orig = rec.offDisplay || rec.off || '—';
  const tr = rec.offTr || trText(orig);
  const verdictTxt = rec.status === 'ok' ? 'Совпадает' : rec.status === 'diff' ? 'Расхождение — проверьте, какое значение верное' : rec.status === 'partial' ? 'Частичное совпадение' : rec.status === 'only_ours' ? 'Только у нас (на оф. не указано / не применимо)' : 'Только на оф. сайте';
  p.innerHTML = '<b>' + esc(rec.name) + '</b>' + (rec.src ? ' <span style="color:#7fa8b3;font-size:10px">(' + esc(rec.src) + ')</span>' : '') +
    '<div class="lbl">У нас</div><div class="val">' + esc(rec.ours == null ? '—' : rec.ours) + '</div>' +
    '<div class="lbl">Оф. сайт — оригинал</div><div class="val orig">' + esc(orig) + '</div>' +
    '<div class="lbl">Оф. сайт — перевод</div><div class="val tr">' + esc(tr) + '</div>' +
    '<div class="verdict ' + rec.status + '">' + (SVG[rec.status] || SVG.info) + '<span><b>' + verdictTxt + '</b>' + (rec.explain ? '<br>' + esc(rec.explain) : '') + '</span></div>' +
    (rec.notes || []).map(n => '<div class="note">' + esc(n) + '</div>').join('') +
    '<div class="lbl">Модель найдена (' + (rec.localesFound || []).length + ')</div><div class="sc-geo-list" style="margin-top:6px">' + locListHtml(rec.localesFound, 'sc-loc') + '</div>' +
    '<div class="lbl">Не найдена (' + (rec.localesMissing || []).length + ')</div><div class="sc-geo-list" style="margin-top:6px">' + locListHtml(rec.localesMissing, 'sc-loc miss') + '</div>' +
    '<div class="act"><button class="cp">Копировать оригинал</button><button class="cptr">Копировать перевод</button><button class="sec cl">Закрыть</button></div>';
  document.body.appendChild(p);
  const r = anchor.getBoundingClientRect();
  p.style.left = Math.min(innerWidth - 450, Math.max(8, r.left + scrollX)) + 'px';
  const top = r.bottom + scrollY + 8;
  p.style.top = Math.min(top, scrollY + innerHeight - 420) + 'px';
  p.querySelectorAll('.sc-geo-list .sc-loc:not(.miss)').forEach(el => {
    el.style.cursor = 'default';
    el.onclick = ev => ev.stopPropagation();
  });
  p.querySelector('.cp').onclick = () => { try { GM_setClipboard(String(orig), 'text'); } catch (e) {} p.querySelector('.cp').textContent = 'Скопировано ✓'; };
  p.querySelector('.cptr').onclick = () => { try { GM_setClipboard(String(tr), 'text'); } catch (e) {} p.querySelector('.cptr').textContent = 'Скопировано ✓'; };
  p.querySelector('.cl').onclick = closePop;
}
document.addEventListener('click', e => { if (!e.target.closest('.sc-pop,.sc-show,.sc-inline')) closePop(); });
window.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });

function offCellHtml(rec) {
  const orig = rec.offDisplay || rec.off || '—';
  const tr = rec.offTr || trText(orig);
  if (showTr && tr && tr !== orig) return '<span class="sc-off-tr">' + esc(tr) + '</span><span class="sc-off-orig">' + esc(orig) + '</span>';
  return '<span class="sc-off-tr">' + esc(orig) + '</span>';
}
function geoBlock(src, sid) {
  const hits = src.variants.map((v, i) => '<button class="sc-loc' + (i === src.activeIndex ? ' on' : '') + '" data-sid="' + sid + '" data-idx="' + i + '" title="Сверять по ' + esc(v.locale) + '">' + esc(v.locale.toUpperCase()) + '</button>').join('');
  const miss = src.missing.map(v => '<span class="sc-loc miss" title="' + esc(v.why || '404') + '">' + esc(v.locale.toUpperCase()) + '</span>').join('');
  return '<div class="sc-geo">' +
    '<div class="sc-geo-row"><span class="sc-geo-lbl hit">Найдено ' + src.variants.length + '</span><div class="sc-geo-list">' + (hits || '<span class="sc-geo-none">нигде — модель отсутствует на всех проверенных сайтах</span>') + '</div></div>' +
    '<div class="sc-geo-row"><span class="sc-geo-lbl miss">Нет ' + src.missing.length + '</span><div class="sc-geo-list">' + (miss || '<span class="sc-geo-none">—</span>') + '</div></div>' +
    '</div>';
}
function renderSource(label, src, rows, sid) {
  const diffs = rows.filter(r => r.status === 'diff'), part = rows.filter(r => r.status === 'partial');
  const ok = rows.filter(r => r.status === 'ok').length, only = rows.filter(r => r.status === 'only_ours' || r.status === 'only_off').length;
  let head = '<div class="sc-src-head"><span>' + esc(label) + (src && src.found ? ' · ' + esc(src.locale) : '') + '</span>';
  if (src && src.found) head += '<a href="' + esc(src.url) + '" target="_blank">открыть оф. ' + SVG.ext + '</a>';
  head += '</div>';
  const geo = src ? geoBlock(src, sid) : '';
  if (!src || !src.found) {
    return '<div class="sc-src">' + head + geo + '<div class="sc-stats"><div class="sc-warn">Не удалось получить характеристики «' + esc(src ? src.model : '') + '». Проверено локалей: ' + (src ? src.checked : 0) + '. ' + esc(src && src.missing.length ? [...new Set(src.missing.map(v => v.why))].join(', ') : 'Проверка прервана') + '.</div>' +
      '<div class="sc-actions"><a class="sc-btn ghost" target="_blank" href="' + esc(productUrls('de/de', src ? src.model : '')[0]) + '">DE</a><a class="sc-btn ghost" target="_blank" href="' + OFF + '/pl/pl/product/' + esc(src ? src.model : '') + '">PL</a><a class="sc-btn ghost" target="_blank" href="' + OFF + '/uk/en/product/' + esc(src ? src.model : '') + '">UK</a></div></div></div>';
  }
  const probs = diffs.concat(part);
  const trs = probs.map(r => {
    const i = panelPops.length; panelPops.push(r);
    return '<tr class="' + r.status + '"><td class="f">' + esc(r.name) + '</td><td class="o">' + esc(r.ours == null ? '—' : r.ours) + '</td><td class="v">' + offCellHtml(r) + '</td>' +
      '<td class="a"><button class="sc-show ' + r.status + '" data-pop="' + i + '" title="' + stTitle(r.status) + '">' + (SVG[r.status] || SVG.info) + '</button></td></tr>';
  }).join('');
  return '<div class="sc-src">' + head + geo +
    '<div class="sc-stats"><div class="sc-chips">' +
    '<span class="sc-chip diff"><i>расхожд.</i> ' + diffs.length + '</span>' +
    '<span class="sc-chip partial"><i>частично</i> ' + part.length + '</span>' +
    '<span class="sc-chip ok"><i>совпало</i> ' + ok + '</span>' +
    '<span class="sc-chip"><i>одностор.</i> ' + only + '</span>' +
    '</div></div>' +
    (probs.length ? '<table class="sc-table"><thead><tr><th>Поле</th><th>У нас</th><th>Оф. ' + (showTr ? '(перевод / оригинал)' : '(оригинал)') + '</th><th></th></tr></thead><tbody>' + trs + '</tbody></table>' : '<div class="sc-empty">Расхождений не найдено ✔</div>') + '</div>';
}
function bindReport() {
  body.querySelectorAll('.sc-show[data-pop]').forEach(b => { b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); showPop(b, panelPops[+b.dataset.pop]); }; });
  body.querySelectorAll('.sc-loc[data-sid]').forEach(b => {
    b.onclick = ev => {
      ev.preventDefault(); ev.stopPropagation();
      const src = SRC_MAP[b.dataset.sid]; if (!src) return;
      src.activeIndex = Number(b.dataset.idx); applyActive(src);
      recompute();
      toast('Источник: ' + src.locale.toUpperCase());
    };
  });
  const csv = $('sc-csv'); if (csv) csv.onclick = exportCsv;
}
function compLabel(m, i) {
  const t = modelType(m);
  const map = { hob: 'Варочная панель', oven: 'Духовой шкаф', coffee: 'Кофемашина', micro: 'Микроволновка', washer: 'Стиральная машина', dryer: 'Сушильная машина', dish: 'Посудомоечная машина', steamer: 'Пароварка', warming: 'Подогреватель посуды' };
  return (map[t] || 'Компонент ' + (i + 1)) + ' · ' + m;
}
function renderReport() {
  if (!lastReport) return;
  panelPops = []; SRC_MAP = {}; srcSeq = 0;
  const reg = src => { const sid = 's' + (srcSeq++); SRC_MAP[sid] = src; return sid; };
  if (lastReport.type === 'product') {
    const blocks = lastReport.sources.map((s, i) => renderSource(lastReport.isSet ? compLabel(s.model, i) : 'Официальный сайт', s, lastReport.rows.filter(r => !lastReport.isSet || r.model === s.model || !r.model), reg(s)));
    setBody('<div class="sc-meta"><b>' + esc(lastReport.title) + '</b></div><div class="sc-meta">Модель: <b>' + esc(lastReport.models.join(' + ') || '—') + '</b> · полей у нас: ' + lastReport.nOurs + '</div>' + blocks.join('') + '<div class="sc-actions"><button class="sc-btn" id="sc-csv">Скачать CSV</button><button class="sc-btn ghost" id="sc-rerun">Перепроверить</button></div>');
  } else {
    const blocks = lastReport.items.map(it => '<div class="sc-meta" style="margin-top:8px" data-ptn-model><b>' + esc(it.title) + '</b></div>' + it.sources.map((s, i) => renderSource(it.isSet ? compLabel(s.model, i) : s.model, s, it.rows.filter(r => r.model === s.model || !r.model), reg(s))).join(''));
    setBody(blocks.join('') + '<div class="sc-actions"><button class="sc-btn" id="sc-csv">Общий CSV</button><button class="sc-btn ghost" id="sc-rerun">Перепроверить</button></div>');
  }
  const rr = $('sc-rerun'); if (rr) rr.onclick = () => { lastReport = null; runNow(); };
  bindReport();
}
function updateStatus() {
  if (!lastReport) return;
  let d = 0, p = 0, nf = 0;
  if (lastReport.type === 'product') {
    d = lastReport.rows.filter(r => r.status === 'diff').length;
    p = lastReport.rows.filter(r => r.status === 'partial').length;
    nf = lastReport.sources.filter(s => !s.found).length;
  } else {
    lastReport.items.forEach(it => {
      d += it.rows.filter(r => r.status === 'diff').length;
      p += it.rows.filter(r => r.status === 'partial').length;
      nf += it.sources.filter(s => !s.found).length;
    });
  }
  setSt(nf ? 'wait' : d ? 'diff' : p ? 'partial' : 'ok', nf ? nf + ' не найдено' : d || p ? [d ? d + ' расхожд.' : '', p ? p + ' частич.' : ''].filter(Boolean).join(', ') : 'Сверка: совпало');
}
function recompute() {
  if (!lastReport) return;
  if (lastReport.type === 'product') {
    lastReport.rows = compareSpecs(lastReport.specs, lastReport.sources, lastReport.isSet, lastReport.grouped);
    highlightCard(lastReport.rows);
  } else {
    lastReport.items.forEach(it => { it.rows = compareSpecs(it.specs, it.sources, it.isSet, null); });
    highlightCompare(lastReport.parsed, lastReport.items.map(it => ({ rows: it.rows })));
  }
  renderReport(); updateStatus();
}

/* ============================ ПОДСВЕТКА ============================ */
function highlightCard(rows) {
  document.querySelectorAll('.characteristics__row').forEach(row => {
    row.classList.remove('sc-row-ok', 'sc-row-diff', 'sc-row-partial');
    row.querySelectorAll('.sc-inline,.sc-status').forEach(n => n.remove());
    const n = row.querySelector('.characteristics__name');
    if (!n) return;
    const name = textOf(n).replace(/:$/, '');
    const f = findField(name);
    const rec = rows.find(r => normName(r.name) === normName(name));
    if (!rec || rec.status === 'only_ours' || rec.status === 'only_off') return;
    row.classList.add(rec.status === 'diff' ? 'sc-row-diff' : rec.status === 'partial' ? 'sc-row-partial' : 'sc-row-ok');
    n.appendChild(makeInline(rec));
  });
}
const CMP_ROW = '.compare-table-block__row.js-compare-row, .compare-table-block__row';
const CMP_NAME = '.js-compare-cell-title, .compare-table-block__cell--title';
const CMP_VAL = '.js-compare-cell:not(.js-compare-cell-title), .compare-table-block__cell:not(.compare-table-block__cell--title)';
const CMP_CARD = '.comparison-card.comparison__items-card, .comparison-card';
function parseCompare() {
  const seen = new Set(), products = [];
  document.querySelectorAll(CMP_CARD).forEach(card => {
    const a = card.querySelector('a.card-type-and-title[href]') || card.querySelector('a[href*="/catalog/"]');
    if (!a) return;
    const href = (a.href || '').split('?')[0];
    if (!/\.html$/i.test(href) || seen.has(href)) return;
    seen.add(href);
    const tEl = card.querySelector('.card-type-and-title__title');
    const title = clean((tEl && tEl.textContent) || a.getAttribute('title') || a.textContent);
    let models = resolveModels(title, new URL(href, location.origin).pathname, /complects-siemens/.test(href));
    products.push({ href, title, models, isSet: /complects-siemens/.test(href), specs: {} });
  });
  const N = products.length;
  if (!N) return { products: [], rows: [] };
  const rows = [];
  document.querySelectorAll(CMP_ROW).forEach(row => {
    const nEl = row.querySelector(CMP_NAME);
    if (!nEl) return;
    const name = clean(textOf(nEl)).replace(/:$/, '');
    const cells = [...row.querySelectorAll(CMP_VAL)].slice(0, N);
    if (cells.length < N) return;
    cells.forEach((c, i) => { const v = cellValue(c); if (v && products[i].specs[name] == null) products[i].specs[name] = v; });
    rows.push({ name, cells });
  });
  return { products, rows };
}
function highlightCompare(parsed, packs) {
  document.querySelectorAll(CMP_ROW).forEach(r => { r.classList.remove('sc-cell-ok', 'sc-cell-diff', 'sc-cell-partial'); r.querySelectorAll(':scope > .sc-inline').forEach(n => n.remove()); });
  document.querySelectorAll(CMP_VAL).forEach(c => { c.classList.remove('sc-cell-ok', 'sc-cell-diff', 'sc-cell-partial'); c.querySelectorAll('.sc-inline').forEach(n => n.remove()); });
  parsed.rows.forEach(pr => {
    const f = findField(pr.name);
    pr.cells.forEach((cell, i) => {
      const pack = packs[i]; if (!pack) return;
      const rec = pack.rows.find(r => normName(r.name) === normName(pr.name));
      if (!rec || rec.status === 'only_ours' || rec.status === 'only_off') return;
      cell.classList.add(rec.status === 'diff' ? 'sc-cell-diff' : rec.status === 'partial' ? 'sc-cell-partial' : 'sc-cell-ok');
      cell.appendChild(makeInline(rec));
    });
  });
}

/* ============================ CSV ============================ */
const csvEsc = v => '"' + String(v == null ? '' : v).replace(/\r\n|\r|\n/g, ' / ').replace(/"/g, '""') + '"';
function download(name, text) {
  const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exportCsv() {
  if (!lastReport) return toast('Нет данных');
  const head = ['URL', 'Модель', 'Название', 'Активная локаль', 'Найдено в', 'Не найдено в', 'Поле', 'У нас', 'Оф. оригинал', 'Оф. перевод', 'Статус', 'Пояснение'];
  const lines = [head.map(csvEsc).join(';')];
  const push = (url, model, title, r) => lines.push([url, model, title, r.src || '', (r.localesFound || []).join(' '), (r.localesMissing || []).join(' '), r.name, r.ours, r.offDisplay || r.off, r.offTr || trText(r.offDisplay || r.off || ''), stLabel(r.status), r.explain || (r.notes || []).join(' | ')].map(csvEsc).join(';'));
  if (lastReport.type === 'product') lastReport.rows.forEach(r => push(lastReport.url, lastReport.models.join('+'), lastReport.title, r));
  else lastReport.items.forEach(it => it.rows.forEach(r => push(it.href, it.models.join('+'), it.title, r)));
  download('siemens-spec-' + new Date().toISOString().slice(0, 10) + '.csv', lines.join('\r\n'));
  toast('CSV скачан');
}

/* ============================ ЗАПУСК ============================ */
async function runProduct() {
  const card = parseOurCard(document);
  const isSet = /complects-siemens/.test(location.pathname) || /^Комплект/i.test(card.title);
  let models = resolveModels(card.title, location.pathname, isSet);
  if (isSet && models.length < 2) { modelsFromTitle(card.title).forEach(m => { if (!models.includes(m)) models.push(m); }); }
  panelPops = [];
  setSt('wait', 'Сверка: ищу…');
  setBody('<div class="sc-meta">Модель: <b>' + esc(models.join(' + ') || '—') + '</b>' + (isSet ? ' · комплект' : '') + '</div><div class="sc-meta" id="sc-step">Проверка оф. сайтов…</div>');
  const step = m => { const e = $('sc-step'); if (e) e.textContent = m; };
  const sources = [];
  for (const m of models) {
    let r;
    try { r = await loadOfficial(m, step); }
    catch (e) { r = { model: m, variants: [], missing: [], activeIndex: 0, checked: 0, found: false }; }
    sources.push(r);
  }
  const rows = compareSpecs(card.specs, sources, isSet, card.grouped);
  highlightCard(rows);
  lastReport = { type: 'product', title: card.title, models, url: location.href, rows, sources, isSet, specs: card.specs, grouped: card.grouped, nOurs: Object.keys(card.specs).length };
  renderReport(); updateStatus();
  $('sc-panel').classList.add('open');
}
async function runCompare() {
  setSt('wait', 'Сверка: сравнение…');
  setBody('<div class="sc-meta">Читаю товары со страницы сравнения…</div>');
  let parsed = { products: [], rows: [] };
  for (let i = 0; i < 12; i++) { parsed = parseCompare(); if (parsed.products.length) break; await sleep(700); }
  if (!parsed.products.length) { setBody('<div class="sc-warn">Товары для сравнения не найдены.</div>'); setSt('', 'Сверка Siemens'); return; }
  const items = [];
  panelPops = [];
  for (let i = 0; i < parsed.products.length; i++) {
    const it = parsed.products[i];
    setBody('<div class="sc-meta">Товар ' + (i + 1) + '/' + parsed.products.length + ': <b>' + esc(it.models.join('+') || it.title) + '</b></div><div class="sc-meta" id="sc-step">Проверка оф. сайтов…</div>');
    const step = m => { const e = $('sc-step'); if (e) e.textContent = m; };
    const sources = [];
    for (const m of it.models) {
      let r; try { r = await loadOfficial(m, step); } catch (e) { r = { model: m, variants: [], missing: [], activeIndex: 0, checked: 0, found: false }; }
      sources.push(r);
    }
    const rows = compareSpecs(it.specs, sources, it.isSet, null);
    items.push({ href: it.href, title: it.title, models: it.models, rows, sources, isSet: it.isSet, specs: it.specs });
  }
  highlightCompare(parsed, items.map(it => ({ rows: it.rows })));
  lastReport = { type: 'compare', items, parsed };
  renderReport(); updateStatus();
  $('sc-panel').classList.add('open');
}
async function runNow() {
  $('sc-panel').classList.add('open');
  if (location.pathname.includes('/compare/')) await runCompare(); else await runProduct();
}
function init() {
  if (!location.hostname.includes('siemens-centre.ru')) return;
  const isCard = /\/catalog\/.+\.html$/i.test(location.pathname);
  const isCmp = location.pathname.includes('/compare/');
  if (!isCard && !isCmp) return;
  try { GM_registerMenuCommand('Сверить с BSH', runNow); } catch (e) {}
  setSt('', 'Сверка Siemens v' + VER);
}
init();
})();

// Автономная навигация Price Tools
;(function navigate({id,brand,accent,ink,light,legacy}){
 const tv=id==='tv', ms=id==='ms3', g=id==='gcv', prefix=tv?'':id+(legacy?'-spec-':'-');
 const root=()=>tv?document.getElementById('pt361-root')?.shadowRoot:document;
 const all=(d,s)=>Array.from(d.querySelectorAll(s));
 const make=(tag,cls,t='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=t;return n};
 function btn(t,click,cls='ptn-btn'){
   const n=make('button',cls,t);n.type='button';
   n.onclick=e=>{e.preventDefault();e.stopPropagation();click(n)};return n;
 }
 const key=s=>String(s||'').toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]/g,'');
 function label(n){
   if(!n)return '';
   const c=n.cloneNode(true);
   all(c,'button,script,style,svg,.original,.glossary-tooltip,.ks-note,.hasModal,[class$="-status"],[class$="-inline"],[class$="-chip"],.gcv-badge,.gcv-cell-source').forEach(x=>x.remove());
   return c.textContent.trim().replace(/\s+/g,' ').replace(/:$/,'');
 }
 const rowSel='.js-compare-row,.compare-table-block__row,.compare-table__row,.compare-row';
 const single='.characteristics__row,.spec-row,.char-row,.tech-spec-row,.product-specs li,.props__item';
 const names='.js-compare-cell-title,.compare-table-block__cell--title,.compare-table__name,.compare-cell--title,.compare-cell-title,.compare-table__cell-title,.characteristics__name,.spec-name,.props__name,th';
 const cells='.js-compare-cell,.compare-table-block__cell,.compare-table__value,.compare-cell--value,.compare-cell,.compare-table__cell,td';
 const selector=ms?'#ms3-summary-dialog':'#'+prefix+'panel';
 function mount(panel,body,scope){
   panel.dataset.ptn=id;
   const toggle=scope.querySelector('#'+prefix+'toggle');
   const css=make('style','ptn-style',`#sc-panel[data-ptn],.ptn-restore{--a:#007c86;--t:#f5f7fa;--p:#202830}
#sc-panel[data-ptn]{box-sizing:border-box!important;overflow:hidden!important;border-radius:17px!important;border:1px solid #82909c55!important;box-shadow:0 18px 62px #0005!important;flex-direction:column!important;font-family:system-ui,Arial,sans-serif!important;max-height:min(86dvh,900px)!important;width:min(790px,calc(100vw - 24px))!important;right:12px!important;}
#sc-panel[data-ptn].open,#sc-panel[data-ptn]#gcv-panel:not(.gcv-collapsed){display:flex!important}
#sc-panel[data-ptn].gcv-collapsed{width:auto!important;max-width:96vw!important}
#sc-panel[data-ptn].gcv-collapsed .ptn-bar,#sc-panel[data-ptn].ptn-down,#sc-panel[data-ptn] .ptn-hidden,#sc-panel[data-ptn] .ptn-bar [hidden]{display:none!important}
#sc-panel[data-ptn]>:first-child{flex:none!important;display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#003c48!important;border-bottom:3px solid #007c86!important;padding:13px 15px!important;color:white!important}
#sc-panel[data-ptn]>:first-child :is(b,.logo,.gcv-title,strong,#ms3-summary-counts){color:white!important}
#sc-panel[data-ptn]>:first-child .logo,#sc-panel[data-ptn] :is(.gcv-run,#kb-run,#kd-run,.omk-run,#run){background:#007c86!important;color:white!important;border:none!important;border-radius:9px!important}
#sc-panel[data-ptn] .ptn-scroll{min-height:0;overflow:auto!important;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#007c86 transparent;overflow-wrap:anywhere}
#sc-panel[data-ptn] .ptn-bar{display:flex;flex-direction:column;flex:none;gap:8px;background:var(--p);padding:10px 12px;color:var(--t);border-bottom:1px solid #8797a538}
#sc-panel[data-ptn] .ptn-line,#sc-panel[data-ptn] .ptn-links{display:flex;gap:6px;align-items:center;min-width:0;overflow-x:auto;scrollbar-width:thin}
#sc-panel[data-ptn] .ptn-line{flex-wrap:wrap}
#sc-panel[data-ptn] .ptn-line strong{margin-right:auto;letter-spacing:.07em;font:700 11px system-ui;color:inherit}
#sc-panel[data-ptn] button.ptn-btn,#sc-panel[data-ptn] button.ptn-link,#sc-panel[data-ptn] button.ptn-fold,.ptn-restore{box-sizing:border-box;cursor:pointer;appearance:none;font:600 12px/1.35 system-ui!important;text-transform:none!important;white-space:nowrap;letter-spacing:normal;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;padding:7px 10px!important;border-radius:8px!important;color:var(--t)!important;background:transparent!important;border:1px solid #8896a664!important;height:auto!important;min-width:0}
#sc-panel[data-ptn] .ptn-links .ptn-btn{max-width:min(290px,70vw);overflow:hidden;text-overflow:ellipsis;display:block}
#sc-panel[data-ptn] .ptn-btn:hover,#sc-panel[data-ptn] .ptn-btn[aria-current=true],#sc-panel[data-ptn] button.ptn-link:hover,.ptn-restore{background:#007c86!important;color:white!important;border-color:transparent!important}
#sc-panel[data-ptn] button.ptn-link{display:flex;margin-top:6px;gap:4px;padding:4px 7px!important;font-size:11px!important;color:#d6e5f1!important}
#sc-panel[data-ptn] button.ptn-fold{display:flex;width:100%;margin:12px 0 6px;justify-content:space-between;text-align:left;white-space:normal;background:var(--p)!important;border-left:4px solid #007c86!important;padding:12px!important;font-size:14px!important}
#sc-panel[data-ptn] .ptn-fold:after{content:'−';margin-left:8px;font-size:18px}
#sc-panel[data-ptn] .ptn-fold[aria-expanded=false]:after{content:'+'}
#sc-panel[data-ptn] .ptn-model-select{font:500 12px system-ui!important;max-width:100%;width:100%;height:32px!important;box-sizing:border-box;color:var(--t)!important;background:var(--p)!important;border:1px solid #8797a55c!important;padding:4px 8px;border-radius:7px}
.ptn-restore{position:fixed;right:14px;bottom:16px;z-index:2147483647;pointer-events:auto;box-shadow:0 6px 24px #0004;padding:12px 18px!important}
#sc-panel[data-ptn] table{overflow-wrap:anywhere}
#sc-panel[data-ptn] .gcv-list{max-height:none!important}
#sc-panel[data-ptn] .ptn-gcell{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px;border-bottom:1px solid #cad4df}
#sc-panel[data-ptn] .ptn-gcell small{display:block;color:#546476}
@media(max-width:600px),(max-height:520px){#sc-panel[data-ptn] .ptn-line strong{display:none}#sc-panel[data-ptn] .ptn-line{flex-wrap:nowrap}#sc-panel[data-ptn] .ptn-bar{gap:4px;padding:6px}#sc-panel[data-ptn] .ptn-fold{font-size:12px!important}#sc-panel[data-ptn] .ptn-scroll{padding:7px!important}#sc-panel[data-ptn]>:first-child{padding:7px!important;max-height:22dvh;overflow:auto}#sc-panel[data-ptn] .ptn-scroll table{min-width:480px}}

#sc-panel[data-ptn] .ptn-model-select{display:none}
#sc-panel[data-ptn] .ptn-links .ptn-btn{max-width:calc((100% - 18px)/4);min-width:min(100%,140px)}
#sc-panel[data-ptn] .ptn-links .ptn-btn:focus-visible,#sc-panel[data-ptn] .ptn-btn:focus-visible{outline:2px solid #007c86;outline-offset:-2px}
@media(max-width:680px){#sc-panel[data-ptn] .ptn-model-select{display:block}#sc-panel[data-ptn] .ptn-model-select+.ptn-links{display:none}}

#sc-panel[data-ptn] .ptn-links{position:relative}
#sc-panel[data-ptn] .ptn-scroll{scroll-padding-top:8px}
#sc-panel[data-ptn] .ptn-model-select:focus-visible{outline:2px solid #007c86}
#sc-panel[data-ptn] .ptn-line .ptn-btn:last-child{margin-left:auto}
#sc-panel[data-ptn] .ptn-fold:hover{border-color:#007c86!important}
#sc-panel[data-ptn] .ptn-scroll[class*="ptn-scroll"] table{font-variant-numeric:tabular-nums}
`);
   (tv?scope:document.head).append(css);
   body.classList.add('ptn-scroll');
   const bar=make('div','ptn-bar');body.before(bar);
   let groups=[],active=0,entries=[],restore,rememberTop=0;
   const folded=new Map();
   function minimize(){
     if(restore)return;
     rememberTop=body.scrollTop;
     if(ms){if(panel.open)panel.close()}else panel.classList.add('ptn-down');
     toggle?.style.setProperty('display','none','important');
     restore=btn('↑ Вернуться к сверке · '+brand,back,'ptn-restore');
     (tv?scope:document.body).append(restore);
   }
   function back(){
     if(!restore)return;
     restore.remove();restore=null;
     panel.classList.remove('ptn-down');toggle?.style.removeProperty('display');
     if(ms&&!panel.open)panel.showModal();
     body.scrollTop=rememberTop;
   }
   if(ms)panel.addEventListener('toggle',()=>{if(panel.open&&restore)back()});
   function jump(node){
     if(!node?.isConnected){alert('Строка изменилась. Запустите сверку заново.');return}
     for(let n=node;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;
     const slide=node.closest('.swiper-slide,.subslide-compare'),swiper=slide?.closest('.swiper,.swiper-container')?.swiper;
     if(swiper?.slideTo&&swiper.slides){const i=[...swiper.slides].indexOf(slide);if(i>=0)swiper.slideTo(i,0)}
     if(!node.getClientRects().length){alert('Строка скрыта. Откройте характеристики или отключите «Только отличия» на сайте.');return}
     scope.querySelector('#modal.open')?.classList.remove('open');
     all(document,'.'+id+'-pop,.gcv-popover').forEach(n=>n.remove());
     if(ms?panel.open:g?!panel.classList.contains("gcv-collapsed"):panel.classList.contains("open"))minimize();
     requestAnimationFrame(()=>{
       node.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
       node.animate?.([{outline:'3px solid '+accent,backgroundColor:accent+'33'},{outline:'3px solid '+accent,offset:.75},{outline:'3px solid transparent'}],2800);
     });
   }
   function collect(){
     if(tv&&panel.ptnFields?.some(x=>x.length))return panel.ptnFields;
     if(ms&&panel.ptnProducts?.length)return panel.ptnProducts.map(p=>[...p.cellMap].map(([name,node])=>({name,node})));
     const result=[];let rows=all(document,rowSel);
     if(!rows.length)rows=all(document,single);
     if(!rows.length&&location.pathname.includes('/compare/'))rows=all(document,'main table tr').filter(r=>!panel.contains(r)&&r.cells.length>1);
     for(const row of rows){
       const title=row.querySelector(names)||row.firstElementChild,name=label(title);
       if(!name)continue;
       const targets=row.matches(single)?[row]:all(row,cells).filter(c=>c!==title&&!c.contains(title)&&!title.contains(c)&&!c.closest('.swiper-slide-duplicate'));
       targets.forEach((node,i)=>(result[i]??=[]).push({name,node,alias:node.dataset.ptnAlias||row.dataset.ptnAlias}));
     }
     return result;
   }
   function attach(cell,node,name){
     if(!node||cell.querySelector('.ptn-link'))return;
     const b=btn('↗ На сайте',()=>jump(node),'ptn-link');
     b.title='Перейти к строке «'+name+'»';cell.append(b);
   }
   function decorate(container,i){
     const targets=new Map();
     for(const x of entries[i]||[])for(const s of [x.name,x.alias])if(s&&!targets.has(key(s)))targets.set(key(s),x.node);
     all(container,'tbody tr').forEach(tr=>{
       if(!tr.cells||tr.cells.length<2||tr.classList.contains('ms3-summary-row--only-official'))return;
       const c=tr.cells[0],name=tr.dataset.ptnField||label(c);
       attach(c,tr.ptnTarget||targets.get(key(name)),name);
     });
     all(container,'.sg-more > div > b').forEach(b=>{
       if(b.parentNode.querySelector('small'))attach(b.parentNode,targets.get(key(b.textContent)),b.textContent);
     });
   }
   function focusModel(i){
     active=i;
     groups.forEach((group,j)=>group.tab?.setAttribute('aria-current',String(i===j)));
     const activeTab=groups[i]?.tab;
     if(activeTab){
       const strip=activeTab.parentNode;
       if(activeTab.offsetLeft+activeTab.offsetWidth>strip.scrollLeft+strip.clientWidth||activeTab.offsetLeft<strip.scrollLeft)
         strip.scrollLeft=activeTab.offsetLeft-(strip.clientWidth-activeTab.offsetWidth)/2;
     }
   }
   function fold(group,closed){
     folded.set(group.key,closed);
     group.head.setAttribute('aria-expanded',String(!closed));
     group.nodes.forEach(n=>n.classList.toggle('ptn-hidden',closed));
   }
   function update(){
     observer.disconnect();
     try{
       const top=body.scrollTop, left=bar.querySelector('.ptn-links')?.scrollLeft||0;
       all(body,".ptn-fold").forEach(n=>n.remove());
       entries=collect();
       groups=[];
       const children=[...(g?body.querySelector(".gcv-output"):body).children];
       for(const n of children){
         if(n.hasAttribute('data-ptn-model')){
           const name=n.dataset.ptnModel||label(n)||'Товар '+(groups.length+1);
           const i=groups.length;
           const group={key:i+name,name,nodes:[]};
           const head=btn((i+1)+'. '+name,()=>{fold(group,head.getAttribute('aria-expanded')==='true');focusModel(i)},'ptn-fold');
           group.head=head;n.before(head);groups.push(group);
           if(!n.dataset.ptnModel){n.classList.add('ptn-hidden');continue}
         }
         if(groups.length&&!n.matches('[class$="-actions"],[data-ptn-end]'))groups.at(-1).nodes.push(n);
       }
       if(ms)active=panel.ptnIndex||0;
       else if(active>=groups.length)active=0;
       const line=make('div','ptn-line'),links=make('div','ptn-links');
       bar.replaceChildren(line,links);
       line.append(make('strong','',brand.toUpperCase()+'  /  СВЕРКА'));
       if(groups.length)line.append(btn('Свернуть все',()=>groups.forEach(x=>fold(x,true))),btn('Раскрыть все',()=>groups.forEach(x=>fold(x,false))));
       if(ms)line.append(btn(body.classList.contains('ptn-hidden')?'Раскрыть':'Скрыть характеристики',b=>{body.classList.toggle('ptn-hidden');b.textContent=body.classList.contains('ptn-hidden')?'Раскрыть':'Скрыть характеристики'}));
       if(ms&&panel.ptnProducts?.length){
         groups=panel.ptnProducts.map((p,i)=>{
           const tab=btn((i+1)+'. '+p.model,()=>{if(p.state==='verified'){body.classList.remove('ptn-hidden');p.statusNodes.action.click();body.scrollTop=0}else alert('Проверка этой модели ещё не завершена.')});
           links.append(tab);return {tab};
         });
       }else groups.forEach((group,i)=>{
         const short=group.name.length>31?'…'+group.name.slice(-28):group.name;
         const tab=btn((i+1)+'. '+short,()=>{
           fold(group,false);focusModel(i);
           body.scrollTop+=group.head.getBoundingClientRect().top-body.getBoundingClientRect().top-6;
         });
         tab.title=group.name;links.append(tab);group.tab=tab;
         fold(group,!!folded.get(group.key));
         group.nodes.forEach(n=>{decorate(n,i);all(n,".ptn-gcell").forEach(c=>attach(c,c.ptnTarget,label(c))) });
       });
       if(!groups.length||ms)decorate(body,active);
       links.hidden=!groups.length;
       if(groups.length>1){
         const picker=make('select','ptn-model-select');
         picker.setAttribute('aria-label','Перейти к товару');
         picker.add(new Option('Все товары ('+groups.length+')',''));
         groups.forEach((group,i)=>picker.add(new Option(group.tab.textContent,String(i))));
         picker.onchange=()=>{if(picker.value!=='')groups[+picker.value].tab.click();picker.value=''};
         links.before(picker);
       }
       focusModel(active);
       body.scrollTop=top;links.scrollLeft=left;
     }finally{observer.observe(ms?body.querySelector('tbody'):g?body.querySelector('.gcv-output'):body,{childList:true})}
   }
   const observer=new MutationObserver(update);
   update();
 }
 function check(){
   const scope=root(),panel=scope?.querySelector(selector);
   const body=panel?.querySelector(ms?'.ms3-summary-table-wrap':g?'.gcv-body':tv?'#content':'#'+prefix+'body');
   if(!body)return false;
   if(!panel.dataset.ptn)mount(panel,body,scope);
   return true;
 }
 if(!check()){
   const watch=new MutationObserver(()=>{if(check())watch.disconnect()});
   watch.observe(document.body||document.documentElement,{childList:true,subtree:!document.body});
 }
})({"brand": "Siemens", "id": "sc", "accent": "#007c86", "ink": "#003c48", "light": false, "legacy": false, "version": "1.4.4", "file": "siemens-spec-checker.user.js"});
