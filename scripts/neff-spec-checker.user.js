// ==UserScript==
// @name         NEFF: сверка характеристик (neff-centre ↔ neff-home)
// @namespace    neff.centre.spec-checker
// @version      1.2.5
// @updateURL    https://raw.githubusercontent.com/Lintervil/price-tools/main/scripts/neff-spec-checker.user.js
// @downloadURL  https://raw.githubusercontent.com/Lintervil/price-tools/main/scripts/neff-spec-checker.user.js
// @description  Сверка neff-centre.ru с neff-home.com: все локали (где найдено / где нет), переключение источника, перевод оф. значений, вердикт «почему», подсветка каждой ячейки карточки и страницы сравнения, CSV. Прямой поиск NEFF, резервные адреса категорий. Навигация по моделям и характеристикам, сворачивание отчёта.
// @author       internal
// @match        https://neff-centre.ru/*
// @match        https://www.neff-centre.ru/*
// @connect      www.neff-home.com
// @connect      neff-home.com
// @connect      api.allorigins.win
// @connect      api.codetabs.com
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
const VER = '1.2.5';
const OFF = 'https://www.neff-home.com';
const FETCH_MS = 25000, OVERALL_MS = 240000, CACHE_TTL = 24 * 3600 * 1000, BATCH = 4;
const PROXIES = [
    u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
    u => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u)
];
const LOCALES = [
    { c: 'de', langs: ['de'], tag: 'DE' }, { c: 'uk', langs: ['en'], tag: 'UK' },
    { c: 'at', langs: ['de'], tag: 'AT' }, { c: 'fr', langs: ['fr'], tag: 'FR' },
    { c: 'nl', langs: ['nl'], tag: 'NL' }, { c: 'it', langs: ['it'], tag: 'IT' },
    { c: 'es', langs: ['es'], tag: 'ES' }, { c: 'be', langs: ['nl', 'fr'], tag: 'BE' },
    { c: 'lu', langs: ['fr', 'de'], tag: 'LU' }, { c: 'ie', langs: ['en'], tag: 'IE' },
    { c: 'se', langs: ['sv'], tag: 'SE' }, { c: 'dk', langs: ['da'], tag: 'DK' },
    { c: 'no', langs: ['no'], tag: 'NO' }, { c: 'fi', langs: ['fi'], tag: 'FI' },
    { c: 'gr', langs: ['el'], tag: 'GR' }, { c: 'ee', langs: ['et'], tag: 'EE' },
    { c: 'lv', langs: ['lv'], tag: 'LV' }, { c: 'lt', langs: ['lt'], tag: 'LT' },
    { c: 'hu', langs: ['hu'], tag: 'HU' }, { c: 'bg', langs: ['bg'], tag: 'BG' },
    { c: 'ro', langs: ['ro'], tag: 'RO' }, { c: 'hr', langs: ['hr'], tag: 'HR' },
    { c: 'si', langs: ['sl'], tag: 'SI' }, { c: 'pt', langs: ['pt'], tag: 'PT' },
    { c: 'ch', langs: ['de', 'fr', 'it'], tag: 'CH' }
];
const LANG_HUE = { de:'#00c2c7', en:'#3ddc84', fr:'#5b8cff', it:'#7bd389', nl:'#ff9f43', es:'#ffb347', sv:'#ffe066', da:'#ff8fab', no:'#8ecae6', fi:'#b5e48c', et:'#a0e7e5', lv:'#ffaaa5', lt:'#dcedc1', hu:'#f38181', bg:'#fcbad3', ro:'#aa96da', el:'#6ec6ff', hr:'#a8d8ea', sl:'#ffd3b6', pt:'#f6c85f' };
let probeAll = GM_getValue('nc_probeall', false);
let useProxy = GM_getValue('nc_proxy', false);
let showTr = GM_getValue('nc_showtr', true);
let maxSrc = GM_getValue('nc_maxsrc', 4);

/* ============================ ПЕРЕВОД ============================ */
const TR = {
 'ja':'есть','nein':'нет','-ja.':'есть','ja.':'есть','nein.':'нет','yes':'есть','no':'нет','oui':'есть','non':'нет','si':'есть','sì':'есть','igen':'есть','nem':'нет','jah':'есть','ei':'нет','jā':'есть','nē':'нет','да':'есть','не':'нет','kyllä':'есть','ναι':'есть','όχι':'нет','sim':'есть','não':'нет','tak':'есть','nie':'нет','ano':'есть','ne':'нет','nej':'нет','ja ':'есть',
 'nicht zutreffend':'не применимо','non applicable':'не применимо','non disponibile':'не применимо','n/a':'не применимо','general.n_a':'не применимо','ej relevant':'не применимо','ikke tilgængeligt':'не применимо','ikke tilgjengelig':'не применимо','ei saatavilla':'не применимо','ei kohaldu':'не применимо','няма':'нет','nicht verfügbar':'недоступно','non disponible':'недоступно','saknas':'отсутствует','brak':'нет','-':'—',
 'schwarz':'чёрный','black':'чёрный','noir':'чёрный','nero':'чёрный','zwart':'чёрный','svart':'чёрный','sort':'чёрный','fekete':'чёрный','μαύρο':'чёрный','черен':'чёрный','negru':'чёрный','preto':'чёрный','must':'чёрный','melns':'чёрный','juoda':'чёрный',
 'weiss':'белый','weiß':'белый','white':'белый','blanc':'белый','bianco':'белый','wit':'белый','vit':'белый','hvid':'белый','hvit':'белый','valkoinen':'белый','fehér':'белый','бял':'белый','alb':'белый','branco':'белый','balts':'белый',
 'edelstahl':'нержавеющая сталь','stainless steel':'нержавеющая сталь','acier inox':'нержавеющая сталь','acciaio inox':'нержавеющая сталь','inox':'нержавеющая сталь','roestvrij staal':'нержавеющая сталь','rostfritt stål':'нержавеющая сталь','rustfrit stål':'нержавеющая сталь','rustfritt stål':'нержавеющая сталь','ruostumaton teräs':'нержавеющая сталь','roostevaba teras':'нержавеющая сталь','nerūsējošais tērauds':'нержавеющая сталь','неръждаема стомана':'нержавеющая сталь','nemesacél':'нержавеющая сталь','ανοξείδωτο':'нержавеющая сталь','szálcsiszolt acél':'шлифованная сталь','brushed steel':'шлифованная сталь',
 'graphite-grey':'графитовый серый','graphite grey':'графитовый серый','grafite':'графит','graphit':'графит','grafit':'графит','grafitt':'графит','anthracite':'антрацит','grau':'серый','grey':'серый','gray':'серый','gris':'серый','grigio':'серый','grijs':'серый','grå':'серый','szürke':'серый','сив':'серый','gri':'серый','pelēks':'серый',
 'glaskeramik':'стеклокерамика','glass ceramic':'стеклокерамика','vitrocéramique':'стеклокерамика','vitroceramica':'стеклокерамика','glaskeramik':'стеклокерамика','glaskeramisk':'стеклокерамика','üvegkerámia':'стеклокерамика','υαλοκεραμική':'стеклокерамика','стъклокерамика':'стеклокерамика','stikla keramika':'стеклокерамика','keramiikka':'керамика','ceramic':'керамика','céramique':'керамика','ceramica':'керамика',
 'induktionskochfeld':'индукционная','induction hob':'индукционная','induction cooktop':'индукционная','table induction':'индукционная','piano cottura a induzione':'индукционная','inductiekookplaat':'индукционная','indukciós főzőlap':'индукционная','indukcinė':'индукционная','indukcijos':'индукционная','ηλεκτρική εστία':'электрическая',
 'elektrokochfeld':'электрическая (hi-light)','electric hob':'электрическая (hi-light)','table vitrocéramique':'электрическая (hi-light)','zona cottura flex induction':'индукционная','hagyományos üvegkerámia főzőlap':'электрическая (hi-light)','keramische kookplaat':'электрическая (hi-light)','placa vitrocerâmica':'электрическая (hi-light)',
 'induction with hood':'индукционная со встроенной вытяжкой','induktion mit abzug':'индукционная со встроенной вытяжкой','venting hob':'индукционная со встроенной вытяжкой',
 'standardrahmen':'стандартная рамка','designrahmen':'дизайнерская рамка','flächenbündig':'вровень со столешницей','flush mounted':'вровень со столешницей','facet':'фаска','frameless':'без рамки','cadre décor':'дизайнерская рамка','cadre standard':'стандартная рамка','cornice design':'дизайнерская рамка','design standard':'стандартная рамка','normál keret':'стандартная рамка','prémium keret':'премиум рамка','περιμετρικό πλαίσιο':'рамка по периметру','top mounted':'над столешницей','over worktop':'над столешницей',
 'twist pad flex®':'Twist Pad Flex','twist pad flex':'Twist Pad Flex','twistpad flex':'Twist Pad Flex','twist pad®':'Twist Pad','twistpad':'Twist Pad','twist pad':'Twist Pad','touch-steuerung':'сенсорное управление','touch control':'сенсорное управление','touchcontrol':'сенсорное управление','controllo touch':'сенсорное управление','beröringskontrol':'сенсорное управление','drehkontrolle':'поворотный регулятор','draaiknoppen':'поворотные регуляторы','vridreglage':'поворотный регулятор','drejeknap':'поворотный регулятор','dreiekontroll':'поворотный регулятор','controllo a rotazione':'поворотный регулятор','rotary control':'поворотный регулятор','manopola':'поворотный регулятор','bouton':'кнопка','button':'кнопка','taste':'кнопка','tasto':'кнопка','gomb':'кнопка','nupp':'кнопка','poga':'кнопка','griff':'ручка','handgreep':'ручка','maniglia':'ручка','poignée':'ручка','mâner':'ручка','fogantyú':'ручка','ръкохватка':'ручка',
 'ober-/unterhitze':'верхний/нижний жар','convection naturelle':'верхний/нижний жар','riscaldamento statico':'верхний/нижний жар','conventional heat':'верхний/нижний жар','felső/alsó fűtés':'верхний/нижний жар','traditionellt varmvatten':'верхний/нижний жар','tradisjonell varme':'верхний/нижний жар','perinteinen ylä-/alalämpö':'верхний/нижний жар','tavaline kuumutus':'верхний/нижний жар','tradicionālā sildīšana':'верхний/нижний жар','традиционно нагряване':'верхний/нижний жар','încălzire superioară/inferioară':'верхний/нижний жар','πάνω και κάτω θέρμανση':'верхний/нижний жар','boven- en onderwarmte':'верхний/нижний жар',
 'ober-/unterhitze sanft':'верх/низ деликатный','convection naturelle douce':'верх/низ деликатный','riscaldamento statico delicato':'верх/низ деликатный','conventional heat gentle':'верх/низ деликатный','hagyományos melegítés (kímélő)':'верх/низ деликатный','convecție delicată':'верх/низ деликатный',
 'unterhitze':'нижний жар','chaleur de sole':'нижний жар','riscaldamento inferiore':'нижний жар','bottom heat':'нижний жар','alsó fűtés':'нижний жар','dolno naгряване':'нижний жар','долно нагряване':'нижний жар','încălzire inferioară':'нижний жар','κάτω θέρμανση':'нижний жар','onderwarmte':'нижний жар',
 'heißluft':'конвекция / горячий воздух','heissluft':'конвекция / горячий воздух','hot air':'конвекция / горячий воздух','hotair':'конвекция / горячий воздух','chaleur tournante':'конвекция / горячий воздух','aria calda':'конвекция / горячий воздух','hetelucht':'конвекция / горячий воздух','varmluft':'конвекция / горячий воздух','varmluft ':'конвекция / горячий воздух','kuuma ilma':'конвекция / горячий воздух','kuum õhk':'конвекция / горячий воздух','karstais gaiss':'конвекция / горячий воздух','горещ въздух':'конвекция / горячий воздух','forrólevegő':'конвекция / горячий воздух','θερμός αέρας':'конвекция / горячий воздух','convectie aer':'конвекция / горячий воздух','ar quente':'конвекция / горячий воздух',
 'circotherm®':'CircoTherm (кольцевой нагрев)','circotherm':'CircoTherm (кольцевой нагрев)','circo therm®':'CircoTherm (кольцевой нагрев)','3d hotair plus':'3D горячий воздух','4d heißluft':'4D горячий воздух','4d hot air':'4D горячий воздух','4d hőlégbefúvás':'4D горячий воздух','4d горещ въздух':'4D горячий воздух',
 'heißluft sanft':'горячий воздух деликатный','hotair gentle':'горячий воздух деликатный','chaleur tournante douce':'горячий воздух деликатный','aria calda delicata':'горячий воздух деликатный','hotair kímélő':'горячий воздух деликатный',
 'großflächengrill':'большой гриль','grossflachengrill':'большой гриль','full width grill':'большой гриль','gril grande surface':'большой гриль','grill a superficie grande':'большой гриль','grootvlakgrill':'большой гриль','nagyfelületű grill':'большой гриль','грил по цялата ширина':'большой гриль','grill cu suprafaţă mare':'большой гриль','γκριλ μεγάλης επιφάνειας':'большой гриль',
 'kleinflächengrill':'малый гриль','half width grill':'малый гриль','gril petite surface':'малый гриль','grill a superficie piccola':'малый гриль','kleinvlakgrill':'малый гриль','kisfelületű grill':'малый гриль','грил на половината ширина':'малый гриль','grill cu suprafaţă mică':'малый гриль','γκριλ μικρής επιφάνειας':'малый гриль',
 'umluftgrill':'гриль + конвекция','gril chaleur tournante':'гриль + конвекция','grill ventilato':'гриль + конвекция','circulatiegrill':'гриль + конвекция','légkeverős grill':'гриль + конвекция','грил с циркулация на въздуха':'гриль + конвекция','grill cu convecţie aer':'гриль + конвекция','συνδυασμός θερμού αέρα με γκριλ':'гриль + конвекция',
 'pizzastufe':'пицца','position pizza':'пицца','funzione pizza':'пицца','pizza setting':'пицца','pizzafokozat':'пицца','настройки за пица':'пицца','treaptă pentru pizza':'пицца','βαθμίδα για πίτσα':'пицца','pizzastand':'пицца',
 'air fry':'аэрогриль','air-fry-funktion':'аэрогриль','funzione frittura ad aria':'аэрогриль','frittura ad aria':'аэрогриль','fonction air fry':'аэрогриль','air fry funkció':'аэрогриль','functie air fry':'аэрогриль','λειτουργία air fry':'аэрогриль',
 'brotbackstufe':'выпечка хлеба','niveau de cuisson du pain':'выпечка хлеба','impostazione cottura pane':'выпечка хлеба','bread baking':'выпечка хлеба','kenyérsütési fokozat':'выпечка хлеба','настройка за печене на хляб':'выпечка хлеба','treaptă coacere pâine':'выпечка хлеба','βαθμίδα ψησίματος ψωμιού':'выпечка хлеба',
 'gärstufe':'подъём теста','position de fermentation':'подъём теста','lievitazione':'подъём теста','proofing':'подъём теста','dospasztás':'подъём теста','втестыане':'подъём теста','βαθμίδα για φούσκωμα ζύμης':'подъём теста',
 'sanftgaren':'бережное тушение (низкая температура)','cuisson basse température':'бережное тушение (низкая температура)','cottura a bassa temperatura':'бережное тушение (низкая температура)','low temperature cooking':'бережное тушение (низкая температура)','alacsony hőmérsékletű párolás':'бережное тушение (низкая температура)','готвене при ниска температура':'бережное тушение (низкая температура)','gătire la temperatură redusă':'бережное тушение (низкая температура)','μαγείρεμα σε χαμηλή θερμοκρασία':'бережное тушение (низкая температура)','tillagning vid låg temperatur':'бережное тушение (низкая температура)','skånsom tilberedning ved lav temperatur':'бережное тушение (низкая температура)','langzaam garen':'бережное тушение (низкая температура)',
 'warmhalten':'поддержание тепла','maintenir au chaud':'поддержание тепла','scaldavivande':'поддержание тепла','warming':'поддержание тепла','warmhouden':'поддержание тепла','varmhållning':'поддержание тепла','holde-varm-funktion':'поддержание тепла','holde varm':'поддержание тепла','lämpimänä pito':'поддержание тепла','soojashoid':'поддержание тепла','siltuma uzturēšana':'поддержание тепла','поддържане на температура':'поддержание тепла','menţinere caldă':'поддержание тепла','διατήρηση θερμοκρασίας':'поддержание тепла','melegentartás':'поддержание тепла',
 'vorwärmen':'подогрев','préchauffer':'подогрев','pre-riscaldamento':'подогрев','pre-heating':'подогрев','előmelegítés':'подогрев','предварително затопляне':'подогрев','preîncălzire':'подогрев','προθέρμανση':'подогрев','förvärmning':'подогрев','forvarmning':'подогрев','forvarme':'подогрев','esikuumutus':'подогрев','priekšsildīšana':'подогрев','voorverwarmen':'подогрев',
 'regenerieren':'регенерация','régénération à la vapeur':'регенерация','regenerálás gőzzel':'регенерация','regenereerimine':'регенерация','регенериране':'регенерация','regenerare cu abur':'регенерация',
 'auftauen':'размораживание','décongélation':'размораживание','scongelamento':'размораживание','defrost':'размораживание','upptining':'размораживание','optøning':'размораживание','tining':'размораживание','sulatus':'размораживание','sulatamine':'размораживание','atkausēšana':'размораживание','размразяване':'размораживание','decongelare':'размораживание','ontdooistand':'размораживание',
 'tassen vorwärmen':'подогрев чашек','koppvärmare':'подогрев чашек','kopvarmer':'подогрев чашек','cup warmer':'подогрев чашек','scaldatazze':'подогрев чашек','préchauffage des tasses':'подогрев чашек','voorverwarmen van kopjes':'подогрев чашек',
 'teller wärmen':'подогрев тарелок','tallriksvärmare':'подогрев тарелок','tallerkenvarmer':'подогрев тарелок','plate warmer':'подогрев тарелок','chauffe-assiette':'подогрев тарелок','bordenwarmer':'подогрев тарелок',
 'pyrolytisch':'пиролитическая','pyrolyse':'пиролитическая','pirolisi':'пиролитическая','pyrolytic':'пиролитическая','pirolitikus':'пиролитическая','пиролитичен':'пиролитическая','pirolitic':'пиролитическая','pyrolytisch+hydrolytisch':'пиролитическая + паровая','pyrolyse + easy clean®':'пиролитическая + паровая','pirolisi+idrolisi':'пиролитическая + паровая','pyrolyse + hydrolyse':'пиролитическая + паровая',
 'hydrolytisch':'паровая (easy clean)','hydrolyse':'паровая (easy clean)','idrolisi':'паровая (easy clean)','hydrolytic':'паровая (easy clean)','hidrolitikus':'паровая (easy clean)','хидролитичен':'паровая (easy clean)','hidrolitic':'паровая (easy clean)','easy clean®':'паровая (easy clean)','easy clean':'паровая (easy clean)','ecolyse':'каталитическая (ecoClean)','ecoclean':'каталитическая (ecoClean)','clean coating':'каталитическая задняя стенка',
 'zeolith-trocknung':'цеолитная сушка','zeolith':'цеолит','zeolith®':'цеолит','zeolīts':'цеолит','zeoliitti':'цеолит','wärmetauscher':'теплообменник','varmeveksler':'теплообменник','värmeväxlare':'теплообменник','varmeudveksler':'теплообменник','lämmönvaihdin':'теплообменник','soojusvaheti':'теплообменник','siltummainis':'теплообменник','топлообменник':'теплообменник','schimbător de căldură':'теплообменник','echangeur thermique':'теплообменник','heat exchanger':'теплообменник','εναλλάκτης θερμότητας':'теплообменник',
 'open dry':'автооткрывание двери (open dry)','opendry':'автооткрывание двери (open dry)','open dry (autom. türöffnung) mit wärmetauscher':'автооткрывание + теплообменник',
 'eco 50°c':'Эко 50°C','eco':'Эко','øko':'Эко','ekonomi':'Эко','οικονομικό':'Эко','икономично':'Эко','eco 50':'Эко 50°C',
 'auto 45-65°c':'Авто 45-65°C','auto':'Авто','automatik':'Авто','automaattinen':'Авто','automatico':'Авто',
 'chef 70°c':'Интенсивная 70°C','intensive plus 70 °c':'Интенсивная 70°C','intensiveplus':'Интенсивная','intensiv plus 70°c':'Интенсивная 70°C','intense plus 70 °c':'Интенсивная 70°C','εντατικό 70°c':'Интенсивная 70°C','интензивна 70 c плюс':'Интенсивная 70°C','intensive 70':'Интенсивная 70°C',
 'kurz 60°c':'Короткая 60°C','kort 60 °c':'Короткая 60°C','kortprogram 60 °c':'Короткая 60°C','court 60°c':'Короткая 60°C','lyhyt':'Короткая','īss':'Короткая','scurt':'Короткая','short':'Короткая','κρύσταλλα 40°c':'Стекло 40°C',
 'schnell 45°c':'Быстрая 45°C','snabb 45°c':'Быстрая 45°C','hurtig vask 45 °c':'Быстрая 45°C','hurtigvask 45 °c':'Быстрая 45°C','pika 45°':'Быстрая 45°C','quick s':'Быстрая','schnell':'Быстрая',
 'glas 40°c':'Стекло 40°C','glass 40 °c':'Стекло 40°C','lasi 40 °c':'Стекло 40°C','verre 40°c':'Стекло 40°C','delikat':'Стекло (деликатная)','delikāts':'Стекло (деликатная)','õrnpesu':'Стекло (деликатная)','pahare 40°c':'Стекло 40°C','стъкло 40 c':'Стекло 40°C',
 'favorite':'Избранное','favourite':'Избранное','favoritprogram':'Избранное','suosikki':'Избранное','lemmik':'Избранное','favoriet':'Избранное','programme personnalisé':'Избранное','program personalizat':'Избранное','προσωποποιημένο πρόγραμμα':'Избранное','персонализирана програма':'Избранное','brugerdefineret program':'Избранное','egendefinert program':'Избранное','kohandatud programm':'Избранное','pielāgotā programma':'Избранное',
 'hygiene plus':'Гигиена+','hygiejne plus':'Гигиена+','hygien plus':'Гигиена+','hügieen pluss':'Гигиена+','hygieneplus':'Гигиена+','υγιεινή+':'Гигиена+','igiena':'Гигиена+',
 'silence on demand':'тишина по запросу','silence':'тихая','stille':'тихая','hiljainen':'тихая','vaikus nõudmisel':'тишина по запросу','klusa':'тихая','αθόρυβο':'тихая',
 'extra speed':'ускорение (varioSpeed)','vario speed plus':'ускорение (varioSpeed Plus)','variospeed plus':'ускорение (varioSpeed Plus)','speedperfect plus':'ускорение (SpeedPerfect Plus)','extra dry':'экстра-сушка','extra trocknen':'экстра-сушка','extradry':'экстра-сушка','extra torr':'экстра-сушка','eriti kuiv':'экстра-сушка','papildus žāvēšana':'экстра-сушка','uscace pahare':'экстра-сушка',
 'shine & dry':'блеск и сушка','shine &dry':'блеск и сушка','extra shine':'блеск и сушка','glans och torkning':'блеск и сушка','séchage brillance plus':'блеск и сушка','uscace pahare':'блеск и сушка','έξτρα λάμψη':'блеск и сушка',
 'power zone':'интенсивная зона','intensivzon':'интенсивная зона','intensivezone':'интенсивная зона','intensivezone-tehoalue':'интенсивная зона','интeнзивнa зoнa':'интенсивная зона','zone intensive':'интенсивная зона','ζώνη εντατικής πλύσης':'интенсивная зона',
 'easy clean':'очистка машины (easy clean)','machine care':'очистка машины','maschinenpflege':'очистка машины','maskinpleje program':'очистка машины','program för skötsel av maskiner':'очистка машины','seadmehooldus':'очистка машины','mašīnu kopšanas programma':'очистка машины','програма за почистване на съдомиялната':'очистка машины','program igienizare':'очистка машины','entretien de la machine':'очистка машины','program de întreținere':'очистка машины',
 'remote start':'удалённый старт','fernstart':'удалённый старт','fjärrkontroll':'удалённое управление','fjernbetjening af produktet':'удалённое управление','attālā palaišana':'удалённый старт','kaugjuhtimine':'удалённое управление','отдалечен контрол':'удалённое управление','départ à distance':'удалённый старт',
 'rackmatic':'rackMatic (регулировка короба)','rackmatic 3-stufig':'rackMatic 3 уровня','rackmatik 3-läges':'rackMatic 3 уровня','rackmatic 3 trin':'rackMatic 3 уровня','rackmatic 3-trinns':'rackMatic 3 уровня','rackmatic 3-portainen':'rackMatic 3 уровня','rackmatic 3-tasandiline':'rackMatic 3 уровня','rackmatic 3 pakāpju':'rackMatic 3 уровня','rackmatic 3-степенен':'rackMatic 3 уровня','rackmatik 3 trepte':'rackMatic 3 уровня','rackmatic 3 positions':'rackMatic 3 уровня','rackmatic 3 στάδια':'rackMatic 3 уровня',
 'flex besteckschublade':'vario-ящик для приборов','variodrawer':'vario-ящик','vario drawer':'vario-ящик','besteck-schublade oben':'ящик для приборов сверху','cutlery drawer':'ящик для приборов','toppkorg':'ящик для приборов','topkurv':'ящик для приборов','söögiriistade sahtel':'ящик для приборов','galda piederumu atvilktne':'ящик для приборов','sertar tacâmuri':'ящик для приборов','tiroir à couverts':'ящик для приборов','συρτάρι για μαχαιροπίρουνα':'ящик для приборов','ruokailuvälinetaso':'ящик для приборов',
 'timelight':'timeLight (проекция на пол)','time light':'timeLight (проекция на пол)','infolight':'infoLight (индикатор)','info light':'infoLight (индикатор)','info-lys':'infoLight (индикатор)','programstatuslys':'infoLight (индикатор)','tilannenäyttö':'infoLight (индикатор)','programmi olekutuli':'infoLight (индикатор)','programmas statusa indikators':'infoLight (индикатор)',
 'emotion light weiß':'emotionLight (белая подсветка)','emotion light white':'emotionLight (белая)','emotion light hvidt':'emotionLight (белая)','emotion light hvitt':'emotionLight (белая)','emotion light balta':'emotionLight (белая)','emotion light - valge':'emotionLight (белая)',
 'vollintegriert':'полновстраиваемая','fully integrated':'полновстраиваемая','tout intégrable':'полновстраиваемая','completamente integrabile':'полновстраиваемая','fuldintegreret':'полновстраиваемая','fullt integrert':'полновстраиваемая','kalustepeitteinen':'полновстраиваемая','täisintegreeritav':'полновстраиваемая','pilnībā integrēts':'полновстраиваемая','изцяло вградена':'полновстраиваемая','complet integrabil(ă)':'полновстраиваемая','πλήρως εντοιχιζόμενο':'полновстраиваемая','volledig geïntegreerd':'полновстраиваемая',
 'integrierbar':'встраиваемая','built-in':'встраиваемая','encastrable':'встраиваемая','da incasso':'встраиваемая','inbouw':'встраиваемая','inbyggd':'встраиваемая','indbygning':'встраиваемая','integrert':'встраиваемая','kalusteisiin sijoitettava':'встраиваемая','integreeritav':'встраиваемая','iebūvēts':'встраиваемая','за вграждане':'встраиваемая','incorporabil(ă)':'встраиваемая',
 'wandmontage':'настенная','wall-mounted':'настенная','mural':'настенная','montaggio a parete':'настенная','väggmonterad':'настенная','vægmonteret':'настенная','wandmodel':'настенная','seinään kiinnitettävä':'настенная',
 'klapptür':'откидная дверца','abattante':'откидная дверца','a ribalta':'откидная дверца','drop down':'откидная дверца','lecsukható':'откидная дверца','προς τα κάτω':'откидная дверца',
 'rechts wechselbar':'справа, перенавешиваемая','right reversible':'справа, перенавешиваемая','droite réversible':'справа, перенавешиваемая','reversibile a destra':'справа, перенавешиваемая','höger omhängbar':'справа, перенавешиваемая','højrehængt og vendbar':'справа, перенавешиваемая','høyre, kan hengsles om':'справа, перенавешиваемая','oikealle, kätisyys vaihdettavissa':'справа, перенавешиваемая','paremal ümberpööratav':'справа, перенавешиваемая','десен с обръщане':'справа, перенавешиваемая','inversabil la dreapta':'справа, перенавешиваемая','jobb oldalt megcserélhető':'справа, перенавешиваемая',
 'sliding hinge':'скользящее крепление (sliding)','glidskenor':'скользящее крепление','glidende hængsel':'скользящее крепление','glidehengsel':'скользящее крепление','liukusaranat':'скользящее крепление','libiseva hingega':'скользящее крепление','cerniera a traino':'скользящее крепление','charnières pantographes':'скользящее крепление','zsanér típusa':'тип петли',
 'flachscharnier':'плоские шарниры (flat)','flat hinge':'плоские шарниры','cerniera piatta':'плоские шарниры','balama plată':'плоские шарниры','lapos zsanér':'плоские шарниры','platt gångjärn':'плоские шарниры',
 'erweiterter gemäßigter temperaturbereich':'SN (расширенный умеренный)','extended temperate':'SN (расширенный умеренный)','tempéré élargi':'SN (расширенный умеренный)','temperato esteso':'SN (расширенный умеренный)','utökad temperatur':'SN (расширенный умеренный)','udvidet tempereret':'SN (расширенный умеренный)','utvidet temperert':'SN (расширенный умеренный)','pitkäkestoinen lauhkea':'SN (расширенный умеренный)','laiendatud paraskliima':'SN (расширенный умеренный)','удължена умерена':'SN (расширенный умеренный)','temperat extins':'SN (расширенный умеренный)','kiterjesztett mérsékelt':'SN (расширенный умеренный)',
 'gemäßigter temperaturbereich':'N (умеренный)','temperate':'N (умеренный)','tempéré':'N (умеренный)','temperato':'N (умеренный)','tempererad':'N (умеренный)','tempereret':'N (умеренный)','temperert':'N (умеренный)','lauhkea':'N (умеренный)','paraskliima':'N (умеренный)','умерена температура':'N (умеренный)','lauhkea ':'N (умеренный)',
 'subtropisch':'ST (субтропический)','subtropical':'ST (субтропический)','subtropical ':'ST (субтропический)','subtropicale':'ST (субтропический)','subtropisk':'ST (субтропический)','subtrooppinen':'ST (субтропический)','subtroopiline':'ST (субтропический)','субтропичен':'ST (субтропический)','szubtrópusi':'ST (субтропический)','υποτροπικό':'ST (субтропический)',
 'tropisch':'T (тропический)','tropical':'T (тропический)','tropicale':'T (тропический)','trooppinen':'T (тропический)','тропичен':'T (тропический)',
 'fresh safe':'зона свежести Fresh Safe','fresh safe 1':'зона свежести Fresh Safe 1','no frost':'без инея (No Frost)','full nofrost':'полный No Frost','nofrost':'No Frost',
 'metallfettfilter, waschbar':'металлический, моющийся','washable stainless steel':'нерж., моющийся','inox résistant au lave-vaisselle':'нерж., моющийся в ПММ','acciaio lavabile':'сталь, моющийся','tvättbart rostfritt stål':'нерж., моющийся','vaskbart rustfrit stål':'нерж., моющийся','roestvrijstaal, uitwasbaar':'нерж., моющийся',
 'led':'светодиодное','led mit softstart':'LED с плавным пуском','led with soft start':'LED с плавным пуском','led med mjukstart':'LED с плавным пуском','led med blød start':'LED с плавным пуском','led med myk start':'LED с плавным пуском','pehmeästi syttyvä led-valaistus':'LED с плавным пуском','pehme käivitusega led':'LED с плавным пуском','led с плавно включване':'LED с плавным пуском',
 'abl':'отвод','abluft':'отвод','umluf':'рециркуляция','exhaust':'отвод','recirculation':'рециркуляция','convertible':'отвод + рециркуляция','recyclage ou évacuation':'отвод + рециркуляция','luchtuitlaat / recirculatie':'отвод + рециркуляция','aftræk / recirkulation':'отвод + рециркуляция','både evakuering & kolfilter':'отвод + рециркуляция',
 'push &pull':'push&pull (открывание нажатием)','push&pull':'push&pull (открывание нажатием)','push-pull':'push&pull (открывание нажатием)',
 'tft touchdisplay':'TFT сенсорный дисплей','tft-touchdisplay':'TFT сенсорный дисплей','full touch tft':'TFT сенсорный дисплей','ecran tft tactile':'TFT сенсорный дисплей','display full touch':'TFT сенсорный дисплей','tft érintőkijelző':'TFT сенсорный дисплей','οθόνη αφής tft':'TFT сенсорный дисплей','afisat tft touchcontrol':'TFT сенсорный дисплей','weißes led-display mit drehknebel':'LED-дисплей + поворотный регулятор','wit led-display met knopbediening':'LED-дисплей + кнопки','white led display':'LED-дисплей','lcd':'ЖК-дисплей',
 'kindersicherung':'защита от детей','child-proof lock':'защита от детей','sécurité enfant':'защита от детей','blocco di sicurezza bambini':'защита от детей','gyermekbiztos zár':'защита от детей','κλείδωμα για τα παιδιά':'защита от детей','заключване, защитено от деца':'защита от детей','încuietoare protejată la accesul de către copii':'защита от детей','barnsäkring':'защита от детей','børnesikring':'защита от детей','lapsilukko':'защита от детей','lapse ohutusseadmed':'защита от детей','bērnu drošības ierīces':'защита от детей','türsperre':'блокировка дверцы','verrou de porte':'блокировка дверцы','chiusura dello sportello':'блокировка дверцы','ajtózár':'блокировка дверцы',
 'abschaltung nach inaktivitätsdauer':'отключение при бездействии','inactivity time shut off':'отключение при бездействии','spegnimento per inattività':'отключение при бездействии','temps d’inactivité désactivé':'отключение при бездействии',
 'getrennt':'раздельная','separate':'раздельная','indépendant':'раздельная','separato':'раздельная','leválasztott':'раздельная','ξεχωριστή':'раздельная',
 'alle':'все зоны','all':'все зоны','toutes les zones de cuisson':'все зоны','tutte le zone cottura':'все зоны','minden főzőzóna':'все зоны','vorne rechts':'справа спереди','zona cottura anteriore destra':'справа спереди','zone de cuisson avant droite':'справа спереди','jobb-első főzőzóna':'справа спереди','εμπρός δεξιά':'справа спереди',
 'zweikreis-zone':'двухконтурная зона','bräterzone':'зона для утятницы','zone cottura a doppio circuito':'двухконтурная зона','zona cottura arrosto':'зона для утятницы','foyer double zone de cuisson':'двухконтурная зона','zone de rotissage':'зона для утятницы','kétkörös bővíthető főzőzóna':'двухконтурная зона','sütő zóna':'зона для утятницы','διπλή ζώνη μαγειρέματος':'двухконтурная зона','ζώνη ψησίματος':'зона для утятницы',
 'flexinduction':'flexInduction (гибкая зона)','flex induction':'гибкая зона','flex zone':'гибкая зона','flexzonen':'гибкие зоны','flex zones':'гибкие зоны','zone flex':'гибкие зоны','zone cottura flexi':'гибкие зоны','flexinduction zóna':'гибкие зоны','flex zónák':'гибкие зоны',
 'bratsensor pro':'сенсор жарки Pro','extended frying sensor':'сенсор жарки (расширенный)','frying sensor':'сенсор жарки','perfectfry':'сенсор жарки',
 'aqua stop':'aquaStop (защита от протечек)','aquastop':'aquaStop (защита от протечек)','aquasensor':'aquaSensor (сенсор чистоты)','aqua sensor':'aquaSensor (сенсор чистоты)',
 'efficient silent drive':'тихий мотор (Efficient Silent Drive)','silentpowerdrive':'тихий мотор (SilentPowerDrive)','efficient drive motor':'тихий мотор','moteur eco silence drive':'тихий мотор','hiiliharjaton moottori':'тихий мотор (без щёток)',
 'ohne stecker (anschluss durch elektrofachkraft)':'без вилки (подключение электриком)','no plug (electrical connection by electrician)':'без вилки (подключение электриком)','sans fiche (raccordement électrique par un électricien)':'без вилки (подключение электриком)','senza spina (connessione elettrica a cura di un elettricista)':'без вилки','nincs csatlakozó (elektromos bekötés szakember által)':'без вилки','χωρίς πρίζα':'без вилки','schuko-/gardy.m.erdung':'вилка Schuko с заземлением','schuko':'вилка Schuko','fiche cont.terre/gard.fil ter.':'вилка с заземлением','gardy щепсел със заземяване':'вилка с заземлением','schuko-/gardy cu împământare':'вилка с заземлением','jordad stickkontakt':'вилка с заземлением','schukostik med jord':'вилка с заземлением',
 '1-phase, neutralleiter':'1 фаза + нейтраль','1-phase':'1 фаза','monofase, conduttore neutro':'1 фаза + нейтраль','1-phase, conducteur neutre':'1 фаза + нейтраль','монофазен, неутрален проводник':'1 фаза + нейтраль','1 fază, conductor neutru':'1 фаза + нейтраль','1 fázisú, nullavezető':'1 фаза + нейтраль','monofase':'1 фаза',
 'auszug nachrüstbar':'направляющие (доукомплектовка)','en option':'направляющие (опция)','accessorio supplementare':'направляющие (доп. аксессуар)','külön megvásárolható tartozék':'направляющие (доп. аксессуар)','принадлежност':'направляющие (аксессуар)','disponibil ca accesoriu':'направляющие (аксессуар)','flexibel platzierbare teleskopschienen':'телескопические направляющие','varicoclip flex':'телескопические направляющие',
 '1 x backblech emailliert':'1 эмалированный противень','1 x kombirost':'1 комбинированная решётка','1 x universalpfanne':'1 универсальный противень','1 x air fry & grillblech':'1 противень Air Fry','1 x rost':'1 решётка','1 x einschubrost':'1 решётка','1 x plateau tournant':'1 стеклянная тарелка','1 x piatto girevole':'1 стеклянная тарелка','1 x twist pad':'1 Twist Pad','1 x eiswürfelschale':'1 ванночка для льда','1 x ice cube tray':'1 ванночка для льда',
 'keramik':'керамика','ceramic':'керамика','ceramique':'керамика','ceramica':'керамика','inverter':'инверторная технология','innowave':'InnoWave (инвертор)','plateau tournant':'вращающаяся тарелка','piatto girevole':'вращающаяся тарелка','suport rotativ':'вращающаяся тарелка','въртяща се чиния':'вращающаяся тарелка',
 'pumpendruck':'давление помпы','pump pressure':'давление помпы','füllmenge wasserbehälter':'объём бака воды','water tank volume':'объём бака воды','füllmenge kaffeebohnenbehälter (g)':'ёмкость зёрен (г)','capacity bean container (g)':'ёмкость зёрен (г)','material des mahlwerks':'материал жерновов','material of grinder':'материал жерновов','brüheinheit herausnehmbar':'съёмный заварочный блок','tassenbeleuchtung':'подсветка чашек','cup lighting':'подсветка чашек','milchsystemreinigung':'очистка молочной системы','aromadoubleshot':'aromaDoubleShot','onetouch doublecup':'oneTouch DoubleCup','höhenverstellbarer kaffeeauslauf':'регулируемая высота носика',
 'vakuumierstufen':'степени вакуумации','externes vakuumieren':'внешнее вакуумирование','nettofassungsvermögen':'объём','maximale beladung':'макс. загрузка','anzahl teller maximal':'макс. тарелок','fassungsvermögen: espressotassen':'макс. чашек эспрессо','griffart':'тип ручки'
};
const TR_KEYS = Object.keys(TR).sort((a, b) => b.length - a.length);
const normTr = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function trText(s) {
    const t = clean(s); if (!t) return '';
    const k = normTr(t); if (TR[k]) return TR[k];
    if (/[,;]/.test(t)) return t.split(/\s*[,;]\s*/).map(x => trText(x)).join(', ');
    let out = t;
    for (const key of TR_KEYS) {
        if (key.length < 3) continue;
        const isWord = /^[a-z0-9 ]+$/.test(key);
        out = out.replace(new RegExp(isWord ? '\\b' + escRe(key) + '\\b' : escRe(key), 'gi'), TR[key]);
    }
    return out;
}
/* ============================ УТИЛИТЫ ============================ */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clean = s => String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const L2C = { C:'С',c:'с',O:'О',o:'о',A:'А',a:'а',E:'Е',e:'е',P:'Р',p:'р',H:'Н',K:'К',k:'к',M:'М',T:'Т',t:'т',B:'В',y:'у',x:'х' };
// Repair lookalikes only inside Cyrillic words; never corrupt Latin/German terms.
const normName = s => String(s || '').normalize('NFC').replace(/[\p{L}]+/gu, word =>
    /\p{Script=Cyrillic}/u.test(word) ? word.replace(/[CcOoAaEePpHKkMTtByx]/g, ch => L2C[ch] || ch) : word
).replace(/[«»"']/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().replace(/ё/g, 'е').replace(/(?<=[а-я0-9])(\s*)x(?=\s*[а-я0-9])/g,'$1х');
const nums = s => { const m = String(s == null ? '' : s).replace(/,/g, '.').match(/\d+(?:\.\d+)?/g); return m ? m.map(Number) : []; };
const num1 = s => { const a = nums(s); return a.length ? a[0] : null; };
function fixPresence(v) {
    const t = clean(v);
    const low = t.toLowerCase().replace(/[ecoapxykmhtb]/g, ch => ({ e:'е',c:'с',o:'о',a:'а',p:'р',x:'х',y:'у',k:'к',m:'м',h:'н',t:'т',b:'ь' }[ch] || ch));
    if (low === 'есть') return 'Есть';
    if (low === 'нет') return 'Нет';
    return t;
}
function textOf(el) {
    if (!el) return '';
    const c = el.cloneNode(true);
    c.querySelectorAll('script,style,svg,sup,button,.glossary-tooltip,.glossary-tooltip__icon,.nc-chip,.nc-inline,.nc-pop').forEach(n => n.remove());
    c.querySelectorAll('br').forEach(b => b.replaceWith(' '));
    return clean(c.textContent);
}
function cellValue(el) {
    const list = [...el.querySelectorAll('li')].filter(li => !li.closest('.glossary-tooltip,.nc-pop,.nc-inline') && !li.querySelector('li'));
    if (list.length) return list.map(li => textOf(li)).filter(Boolean).join('; ');
    const t = textOf(el);
    if (t) return fixPresence(t);
    const img = el.querySelector('img[alt]');
    if (img) { const a = clean(img.getAttribute('alt')); if (/^есть$/i.test(a)) return 'Есть'; if (/^нет$/i.test(a)) return 'Нет'; return a; }
    return '';
}
const YES = /^(да|есть|yes|-?ja\.?|oui|si|sì|igen|jah|jā|kyllä|ναι|sim|tak|ano|true|\+)(\s|,|\.|$)/i;
const NO = /^(нет|nein\.?|no|non|nem|ei|nē|не|όχι|não|nie|ne|nej|false)(\s|,|\.|$)/i;
const NA = /^(nicht zutreffend|non applicable|non disponibile|non disponible|n\/a|general\.n_a|ej relevant|ikke tilgængeligt|ikke tilgjengelig|ei saatavilla|ei kohaldu|saknas|няма|brak|nicht verfügbar|-|—|neplati|não disponível)$/i;
const isYes = s => YES.test(clean(s));
const isNo = s => NO.test(clean(s));
const isNA = s => NA.test(clean(s).replace(/\.$/, ''));
function setEq(a, b, tol) {
    if (!a.length || a.length !== b.length) return false;
    const used = b.map(() => false);
    return a.every(x => { const i = b.findIndex((y, j) => !used[j] && Math.abs(x - y) <= tol); if (i < 0) return false; used[i] = true; return true; });
}
function getBy(map, names) {
    for (const n of names) { const nn = normName(n); for (const k of Object.keys(map)) if (normName(k) === nn && map[k] != null && map[k] !== '') return map[k]; }
    return null;
}
function getRe(map, re) { for (const k of Object.keys(map)) if (re.test(k) && map[k]) return map[k]; return null; }
/* ============================ МОДЕЛИ ============================ */
const MODEL_RE = /^[A-Z]{1,5}\d{1,3}[A-Z0-9]{3,9}$/;
function validModel(s) { return MODEL_RE.test(s) && s.length >= 8 && s.length <= 11 && /[A-Z]/.test(s.replace(/^[A-Z]{1,5}\d{1,3}/, '')); }
function modelsFromUrl(path) {
    const m = String(path || '').match(/\/([a-z0-9\-_]+)\.html/i); if (!m) return [];
    const out = [], slug = m[1];
    const mm = slug.match(/neff[-_]([a-z0-9]+)$/i);
    if (mm && validModel(mm[1].toUpperCase())) out.push(mm[1].toUpperCase());
    slug.split(/[-_]/).forEach(t => { const c = t.toUpperCase(); if (validModel(c) && !out.includes(c)) out.push(c); });
    return out;
}
function modelsFromTitle(title) {
    const out = [], t = String(title || '').replace(/\([^)]*\)/g, ' ').toUpperCase();
    const re = /(?<![A-Z])([A-Z]{1,5})\s?(\d{1,3})\s?([A-Z0-9]{3,9})(?![A-Z0-9])/g; let g;
    while ((g = re.exec(t))) { const c = g[1] + g[2] + g[3]; if (validModel(c) && !out.includes(c)) out.push(c); }
    return out.filter(x => !out.some(y => y !== x && y.startsWith(x) && y.length === x.length + 1));
}
function modelType(m) {
    if (/^(T|V)/.test(m)) return 'hob';
    if (/^B/.test(m)) return 'oven';
    if (/^(C17|CL)/.test(m)) return 'coffee';
    if (/^(C|HLAWD)/.test(m)) return 'micro';
    if (/^S/.test(m)) return 'dish';
    if (/^(K|G)/.test(m)) return 'fridge';
    if (/^N[LR]\d/.test(m)) return 'micro';
    if (/^N\d\dXH/.test(m)) return 'vacuum';
    if (/^N/.test(m)) return 'warming';
    if (/^(D|I)/.test(m)) return 'hood';
    return 'other';
}
const GROUP_TYPE = [
    [/варочн/i, 'hob'], [/духов/i, 'oven'], [/микроволн/i, 'micro'], [/кофемаш/i, 'coffee'],
    [/посудомо/i, 'dish'], [/холодиль|винн/i, 'fridge'], [/вытяж/i, 'hood'],
    [/подогрев/i, 'warming'], [/вакуум/i, 'vacuum']
];
/* ============================ ПОЛЯ ============================ */
const F = (id, type, ours, off, kind, extra) => Object.assign({ id, type, namesOurs: ours, namesOff: off || [], kind: kind || 'text' }, extra || {});
const DIMS = ['Abmessungen des Gerätes (H x B x T)','Dimensions','Dimensioni (AxLxP)','Dimensions appareil H x L x P','A készülék méretei','Διαστάσεις : (ΥxΠxΒ)','Afmetingen apparaat (hxbxd)','Produktmått (H x B x D)','Produktmål (HxBxD)','Mål (HxBxD)','Mitat (KxLxS)','Toote mõõdud','Produkta izmēri','Размери на уреда','Dimensiuni aparat','Abmessungen des Gerätes'];
const PACK = ['Abmessungen des verpackten Gerätes','Dimensions of the packed product (HxWxD)','Dimensioni del prodotto imballato (AxLxP)','Dimensions du produit emballé','A becsomagolt készülék méretei (ma x szé x mé)','Emballagemått (H x B x D)','Dimension af pakket produkt','Emballasjemål (H x B x D)','Pakkauksen mitat','Pakitud toote mõõdud (k x l x s)','Iepakotā produkta izmēri (XxYxZ)','Размери на опакован уред (В х Ш х Д)','Dimensiuni aparat ambalat','Afmetingen inclusief verpakking (hxbxd)'];
const POWER = ['Anschlusswert','Connection Rating','Puissance de raccordement','Potenza','Teljesítményigény','Ονομαστική ισχύς','Aansluitwaarde','Anslutningseffekt','Tilslutningseffekt','Tilkoblingsgrad','Liitetty teho','Elektriline võimsus','Pievienotā jauda','Присъединителна мощност','Putere de conectare nominală','Potência da ligação'];
const VOLT = ['Spannung','Voltage','Tension','Tensione','Feszültség','Τάση','Spänning','Elementspænding','Spenning','Jännite','Pinge','Spriegums','Напрежение','Tensiune','Voltagem','Spanning'];
const CORD = ['Länge Anschlusskabel','Length electrical supply cord','Longueur du cordon électrique','Lunghezza del cavo di alimentazione elettrica','Csatlakozókábel hossza','Anslutningskabelns längd','Længde på elledning','Lengden på strømledningen','Virtajohdon pituus','Elektrijuhtme pikkus','Дължина на захранващия кабел','Lungime cablu de alimentare','Lengte elektriciteitssnoer','Comprimento do cabo de ligação'];
const WEIGHT = ['Nettogewicht','Net weight','Poids net','Peso netto','Nettó súly','Καθαρό βάρος','Nettovikt','Nettovægt','Nettovekt','Nettopaino','Netokaal','Neto svars','Нето тегло','Greutate netă','Peso líquido','Nettogewicht (kg)'];
const ENERGY = ['Energieeffizienzklasse','Energy efficiency rating','Energy Efficiency Class','Classe d\'efficacité énergétique','Classe di efficienza energetica','Energiahatékonysági osztály (2010/30/EC)','Ενεργειακή κλάση','Energiklass','Energieklasse','Energieffektivitetsklasse','Energiatehokkuusluokka (EU 2017/1369)1','Energiaklass','Energoefektivitātes klase (Regula (ES) 2017/1369)','Клас на енергийна ефективност','Clasa de eficiență energetică (Regulament (UE) 2017/1369)','Classe de eficiência energética','Energie-efficiëntieklasse'];
const HOMECONN = ['Vernetzte Hausgeräte mit Home Connect','Home Connect','Home Connect - Commande et diagnostic à distance','Home Connect per connessione Wi-Fi','Home Connect - uppkopplade vitvaror','Home Connect - Wi-Fi tilslutning','Tilkoblede hvitevarer med Home Connect','Home Connect - verkkoon liitettävä kodinkone','Wifi ja Home Connect','Savienotas ierīces ar Home Connect','Compatibil Home Connect','Съвместим Home Connect','Home Connect - Commande'];
const NOISE = ['Geräuschwert','Airborne acoustical noise emissions','Niveau sonore','Emissioni di rumore aereo','Ljudnivå, dB','Lydniveau, dB','Lydutslipp','Äänitaso','Õhus leviva müra tase','Gaisvadītā trokšņa emisijas','Въздушни шумови емисии','Emisiile acustice în aer','Εκπομπές θορύβου μέσω αέρα','Levegőben terjedő akusztikus zajkibocsátás','Geluidsniveau'];
const HCPOOL = ['Programme die ausschließlich über die HomeConnect App verfügbar sind','Programme die ausschließlich über die Home Connect App verfügbar sind','Programmes that can be downloaded via Home Connect','Programmes that are only available via the Home Connect app','Programmes exclusively available via Home Connect app','Extra funktioner via Home Connect-appen','Tillægsfunktioner via Home Connect appen','Tilleggsfunksjoner i Home Connect appen','Lisätoiminnot Home Connect -sovelluksessa','Add-On funktsioonid rakenduse Home Connect kaudu','Papildfunkcijas no Home Connect lietotnes','Допълнителни опции чрез приложението Home Connect','Activare prin intermediul aplicației Home Connect','Πρόσθετες λειτουργίες μέσω της εφαρμογής Home Connect','Fonctions complémentaires via l\'application Home Connect','Funzioni aggiuntive tramite app Home Connect'];
const DISHLIST = ['Programme','List of programmes','Programmes de base','Lista de programe','Programlista','Liste over programmer','Programliste','Ohjelmat','Programmide loend','Programmu saraksts','Списък на програмите','Λίστα προγραμμάτων','Specialprogram/funktion','Programmi'];
const DISHOPT = ['Zusätzliche Programme','Additional operational options','Tilläggsfunktioner','Yderligere driftsmuligheder','Tilleggsfunksjoner','Lisätoiminnot','Täiendavad töösuvandid','Papildu lietošanas opcijas','Допълнителни операции','Optiuni de funcționare suplimentare','Επιπρόσθετες επιλογές λειτουργίας','Autres options possibles','Funzioni aggiuntive'];
const MODES = ['Beheizungsarten','Heating Types','Modes de cuisson','Tipo di cottura','Főzési eljárások','Τρόποι θέρμανσης','Verwarmingssystemen','Tillagningsmetod','Tilberedningsmetode','Ovnsfunksjoner','Типове нагряване','Tipuri de încălzire','Modos de aquecimento','Kuumutusviisid','Sildīšanas veidi'];
const SAFETY = ['Sicherheitsvorrichtungen','Safety device','Dispositif de sécurité','Dispositivo di sicurezza','Biztonsági berendezés','Ασφάλεια','Veiligheidssysteem','Säkerhetsfunktioner','Sikkerhedsenhed','Sikkerhetsfunksjon','Turvalisusseadmed','Drošības ierīces','Предпазно устройство','Dispozitiv de siguranță','Funções de segurança'];
const CLEAN = ['Integriertes Reinigungssystem','Integrated Cleaning system','Système de nettoyage intégré','Sistema di pulizia','Integrált tisztítási rendszer','Ενσωματωμένο σύστημα καθαρισμού','Geïntegreerde reiniging','Rengöringssystem','Rengøringssystem','Rengjøringssystem','Puhdistusjärjestelmä','Puhastussüsteem','Tīrīšanas sistēma','Интегрирана система за почистване','Sistem de autocurățare','Sistema de limpeza'];
const NICHE_H_MIN = ['Nischenhöhe minimal','Minimum height for installation','Hauteur minimum de la niche d\'encastrement','Altezza minima della nicchia','Beépítéshez szükséges minimális magasság','Min inbyggnadshöjd i nisch','Minimumshøjde for installation','Minimum nisjehøyde','Asennustilan korkeus min.','Minimaalne paigaldamiskõrgus','Minimālais uzstādīšanas augstums','Минимална височина за монтиране','Înălțime minimă pentru instalare','Ελάχιστο ύψος εγκατάστασης','Minimale nishoogte'];
const NICHE_H_MAX = ['Nischenhöhe maximal','Maximum height for installation','Hauteur maximum de la niche d\'encastrement','Altezza massima della nicchia','Beépítéshez szükséges maximális magasság','Max inbyggnadshöjd i nisch','Maksimal højde for installation','Maksimal nisjehøyde','Asennustilan korkeus max.','Maksimaalne paigaldamiskõrgus','Maksimālais uzstādīšanas augstums','Максимална височина за монтиране','Înălțime maximă pentru instalare','Μέγιστο ύψος εγκατάστασης','Maximale nishoogte'];
const NICHE_W_MIN = ['Nischenbreite minimal','Minimum width for installation','Largeur minimum de la niche d\'encastrement','Larghezza minima della nicchia','Beépítéshez szükséges minimális szélesség','Min inbyggnadsbredd i nisch','Minimum nichebredde','Minimum nisjebredde','Asennustilan leveys min.','Minimaalne laius paigaldamiseks','Minimālais uzstādīšanas platums','Мин. широчина за монтиране','Latime minimă pentru instalare','Ελάχιστο πλάτος εγκατάστασης','Minimale nisbreedte'];
const NICHE_W_MAX = ['Nischenbreite maximal','Maximum width for installation','Largeur max de la niche','Larghezza massima della nicchia','Beépítéshez szükséges maximális szélesség','Max inbyggnadsbredd i nisch','Maksimal nichebredde','Maks. nisjebredde','Asennustilan leveys max.','Maksimaalne laius paigaldamiseks','Maksimālais uzstādīšanas platums','Макс. широчина за монтиране','Latime maximă pentru instalare','Μέγιστο πλάτος εγκατάστασης','Maximale nisbreedte'];
const NICHE_D = ['Nischentiefe','Depth for installation','Profondeur de la niche d\'encastrement','Profondità della nicchia','Beépítéshez szükséges mélység','Inbyggnadsdjup i nisch','Nichedybde','Dybde for installasjon','Asennustilan syvyys','Paigaldussügavus','Uzstādīšanas dziļums','Дълбочина за инсталация','Adâncime pentru instalare','Βάθος εγκατάστασης','Nisdiepte'];

const SPEC_FIELDS = [
/* --- общее --- */
F('color','any',['Цвет','Цвет комплекта'],['Farbe','Colour of appliance','Color body','Couleur','Couleur et finition','Colore principale','Kleur','Färg','Farve','Hovedfarge på produkt','Tuotteen väri','Toote põhivärv','Produkta galvenā krāsa','Основен цвят на продукта','Culoare principală aparat','Készülék színe','Χρώμα συσκευής','Cor'],'color'),
F('width','any',['Ширина (см)','Ширина'],['Gerätebreite','Type of appliance width','Width of the appliance','Largeur','Larghezza','Breedte','Bredd','Készülékszélesség','Πλάτος','Breite'],'dimW'),
F('height','any',['Высота (см)','Высота'],DIMS,'dimH'),
F('depth','any',['Глубина (см)','Глубина'],DIMS,'dimD'),
F('dims','any',['Габариты (В х Ш х Г), см','Размер (В х Ш х Г), см','Размеры (ВхШхГ), см','Габариты (ВхШхГ), см','Размеры (ВxШxГ), см'],DIMS,'dims'),
F('pack','any',['Габариты в упаковке (ВхШхГ)'],PACK,'pack'),
F('niche','any',['Размеры ниши для встраивания, см (В х Ш х Г)','Размеры ниши для встраивания (В х Ш х Г), см','Размеры ниши для встраивания (ВхШхГ), см','Размеры ниши для встраивания (ВxШxГ), см'],[],'nicheMinMax'),
F('weight','any',['Вес (кг)'],WEIGHT,'num'),
F('power_w','any',['Мощность подключения (Вт)','Мощность подключения, Вт'],POWER,'powerW'),
F('power_kw','any',['Мощность подключения (кВт)'],POWER,'powerKW'),
F('volt','any',['Напряжение (В)','Напряжение в сети (В)'],VOLT,'range'),
F('cord_m','any',['Длина кабеля (м)','Кабель для подключения (м)'],CORD,'cordM'),
F('cord_cm','any',['Длина кабеля (см)','Длина сетевого кабеля (см)','Длина кабеля с вилкой (см)'],CORD,'cordCm'),
F('energy','any',['Класс энергопотребления','Класс энергоэффективности'],ENERGY,'energy'),
F('homeconn','any',['Технология удалённого управления (home connect)','Удалённое управление (home connect)'],HOMECONN,'presence'),
F('child','any',['Блокировка от детей','Функция «Блокировка от детей»'],SAFETY,'safetyChild'),
F('noise','any',['Уровень шума (дБ)'],NOISE,'num'),
F('fuse','any',['Сила тока (А)'],['Absicherung','Fuse protection','Intensité','Amperaj','Corrente','Biztosíték'],'num'),
/* --- панели --- */
F('hob_type','hob',['Тип варочной панели','Вид варочной поверхности'],['Kochfeldart','Cooktop type','Type de table de cuisson','Type de tables de cuisson','Tipo di piano','Főzőlap fajtája','Τύπος εστίας','Type kookplaat','Tipo de placa'],'hobtype'),
F('hob_mat','hob',['Материал панели конфорок'],['Oberflächenmaterial','Basic surface material','Matériau de la surface','Felület anyaga','Βασικό υλικό επιφανειών','Material da superfície'],'material'),
F('hob_frame','hob',['Обработка края'],['Einbaudesign','Frame type','Type de finition','Tipo di cornice','Keret típusa','Πλαίσιο','Tipo de moldura'],'frame'),
F('hob_install','hob',['Установка'],['Einbaudesign','Frame type','Type de finition','Tipo di cornice'],'hobinstall'),
F('hob_fittings','hob',['Цвет фурнитуры'],['Rahmenfarbe','Colore della cornice','Couleur du cadre','Keret színe','Χρώμα πλαισίου'],'color'),
F('hob_zones','hob',['Количество конфорок'],['Anzahl der Kochzonen','Number of cooking zones','Nombre de foyers','Numero di zone','Egyidejűleg használható főzőfelületek száma','Συνολικός αριθμός ζωνών που μπορούν να χρησιμοποιηθούν ταυτόχρονα','Número de zonas'],'num'),
F('hob_levels','hob',['Количество уровней мощности'],['Anzahl der Leistungsstufen','hotplate control settings','Niveaux de puissance','Numero di potenze di cottura','Főzőhely-vezérlés fokozatai','Αριθμός επιπέδων ισχύος','Número de níveis de potência'],'num'),
F('hob_boost','hob',['Мгновенный нагрев (booster)'],['Heizungen mit Booster','powerBoost','Power Boost','PowerBoost','Ταχεία θέρμανση'],'boost'),
F('hob_pan','hob',['Быстрый нагрев сковороды (pan boost)'],['Pan boost','PanBoost'],'presence'),
F('hob_transfer','hob',['Автоматическое перемещение настроек (power transfer)'],['Power Transfer','Power Transfer - Trasferimento delle impostazioni','transfer function'],'presence'),
F('hob_fry','hob',['Сенсор жарки (frying sensor)'],['Bratsensor 70 °C bis 220 °C verhindert Anbrennen','Frying Sensor - Sensore di frittura','Frying Sensor - Finies les surcuissons, plusieurs niveaux au choix','PerfectFry sütőszenzor','Capteur de cuisson (frying sensor)','Avoid scorching with frying sensor','Brat Sensor verhindert Anbrennen'],'fry'),
F('hob_quick','hob',['Быстрый старт (quick start)'],['Quick Start','Quick start'],'presence'),
F('hob_restart','hob',['Сохранение настроек пользователя (restart)'],['Neustart','Restart','ReStart','Επανεκκίνηση'],'presence'),
F('hob_pan_detect','hob',['Определение наличия посуды'],['Automatische Zonenauswahl','Automatic zone selection','Sélection des zones automatique','Selezione automatica della zona','Automata zónakiválasztás','Επιλογή αυτόματης ζώνης'],'presence'),
F('hob_residual','hob',['Индикация остаточного тепла'],['Restwärmeanzeige','Residual heat indicator','Témoin de chaleur résiduelle','Indicatore di calore residuo','Maradékhő kijelzés','Ενδεικτική λυχνία εναπομένουσας θερμότητας'],'presence'),
F('hob_shutoff','hob',['Защитное отключение'],SAFETY,'safetyShutdown'),
F('hob_control','hob',['Переключатели'],['Bedienung','Type of control','Système de commande','Tipologia di comandi','Kezelőszerv','Χειρισμός','Type of control setting devices'],'twistpad'),
F('hob_removable','hob',['Съемный переключатель'],['Bedienung','Type of control','Système de commande','Tipologia di comandi','Kezelőszerv','Χειρισμός','Type of control setting devices'],'twistRemovable'),
F('hob_timer','hob',['Таймер'],['Art des Timers','Timer','Minuterie','Időzítő','Τύπος χρονοδιακόπτη'],'timer'),
F('hob_flex','hob',['Гибкие зоны нагрева (flex zone)'],['Art der Kochzonen','Cooking zone flexibility','Flessibilità delle zone di cottura','Zone de cuisson flexible','Főzőzóna flexibilitás','Ευελιξία μαγειρικών ζωνών'],'flex'),
F('hob_dual','hob',['Конфорки с зонами расширения'],['Art der Kochzonen','Cooking zone flexibility','Flessibilità delle zone di cottura','Zone de cuisson flexible','Főzőzóna flexibilitás','Ευελιξία μαγειρικών ζωνών'],'zonekinds'),
F('hob_keepwarm','hob',['Поддержание тепла'],['Warmhaltestufe','Keep warm function','Fonction maintien au chaud','Funzione scaldavivande','Melegentartás funkció','Διατήρηση θερμότητας'],'presence'),
F('hob_hoodctl','hob',['Функция управления вытяжкой через варочную поверхность (cooktop-based-hood-control)'],['Haubensteuerung via Kochfeld','Control your hood with your Home Connect hob','Contrôle de la hotte via la table de cuisson','Controllo della cappa dal piano','Főzőlapról vezérelhető elszívás','CookConnect'],'presence'),
F('hob_zpower','hob',['Задняя левая (кВт)','Задняя правая (кВт)','Передняя левая (кВт)','Передняя правая (кВт)','Центральная (кВт)','Мощность гибкой зоны нагрева (flex zone), кВт'],['Leistung der Kochzonen','Power of the heating elements','Puissance max. des zones','Puissance des éléments chauffants (valeurs maximales indiquées, en fonction du type de gaz)','Potenza dei bruciatori (valori massimi, a seconda del tipo di gas)','A fűtőelemek teljesítménye (maximális értékek a gáz típusától függően)','Ισχύς των ζωνών μαγειρέματος'],'zpower'),
F('hob_zsize','hob',['Задняя левая (см)','Задняя правая (см)','Передняя левая (см)','Передняя правая (см)','Центральная (см)','Размеры гибкой зоны нагрева (flex zone), см'],['Größe der Kochzonen','Dimensions of the heating elements','Dimension des zones de cuisson','Dimensioni delle zone cottura','A fűtőtestek méretei','Διαστάσεις των ζωνών μαγειρέματος'],'zsize'),
F('hob_niche','hob',['Размеры ниши для встраивания (Ш х Г), см'],['Nischenmaße für Installation mm (HxBxT)','Niche d\'encastrement (HxLxP)','Dimensioni del vano per l\'installazione (AxLxP)','Beépítési méretigény (ma x szé x mé)','Διαστάσεις εντοιχισμού (υ x π x β)','Required niche size for installation (HxWxD)'],'niche'),
F('hob_phases','hob',['Количество фаз'],['Anschlusskabelart','Connecting cable type','Type de câble de connexion','Tipo di cavo elettrico','Csatlakozókábel típusa','Тип свързващ кабел','Tip cablu de conectare'],'phases'),
F('hob_plug','hob',['Кабель'],['Steckerart','Plug type','Type de prise','Tipo di spina','Csatlakozó típusa','Τύπος πρίζας','Elkontakt','Stiktype','Støpseltype','Вид щепсел','Tip stecher'],'plug'),
F('hob_minwork','hob',['Минимальная толщина столешницы, см'],['Minimale Höhe der Arbeitsplatte','Minimum worktop thickness','Épaisseur minimale du plan de travail','Spessore minimo del piano di lavoro','Minimális munkalapvastagság'],'mmcm'),
/* --- духовки --- */
F('oven_coll','oven',['Коллекция'],['Flex Design','Design flex','Design Flex'],'flexdesign'),
F('oven_door','oven',['Особенности дверцы'],['Türanschlag','Door hinge','Charnière de porte','Posizione cerniera','Ajtónyitás','Φορά ανοίγματος πόρτας','Panta на вратата'],'door'),
F('oven_vol','oven',['Объем (л)'],['Nutzinhalt (des Innenraums) (2010/30/EC)','Usable volume (of cavity) - NEW (2010/30/EC)','Volume utile de la cavité','Volume utile (dei vani) - NUOVO (2010/30/CE)','Sütőtér nettó térfogata','Ωφέλιμος όγκος θαλάμου - ΝΕΟ (2010/30/ΕΚ)','Garraumfassungsvermögen','Използваем обем (на раб. камера) – НОВ (2010/30/EC)','Volum util (interior) - NOU (2010/30/EC)','Inhoud','Capacidade da cavidade (l)'],'num'),
F('oven_clean','oven',['Очистка','Очистка духового шкафа'],CLEAN,'clean'),
F('oven_modes','oven',['Количество режимов нагрева'],['Anzahl Beheizungsarten','Number of heating & combination modes','Nombre de modes de cuisson','Numero di funzioni e combinazioni di cottura','Fűtési és kombinációs módok száma','Αριθμός λειτουργιών θέρμασης & συνδυασμών','Брой режими на нагряване и комбинирани режими','Număr tipuri de încălzire și moduri combi'],'modesCount'),
F('oven_fast','oven',['Автоматический быстрый разогрев','Быстрый разогрев'],['Schnellvorheizen','Préchauffage rapide','Preriscaldamento rapido','Gyorsfelfűtés','Γρήγορη προθέρμανση','Бързо загряване','Preîncălzire rapidă','Less time needed for preheating'],'presence'),
F('oven_coolstart','oven',['Функция холодного старта (cool start)'],['Kein Vorheizen dank coolStart','coolStart','Cuisson rapide des surgelés (plus de préchauffage)'],'presence'),
F('oven_temp','oven',['Диапазон регулировки температуры, °С'],['Verfügbarer Temperaturbereich','Range of temperature','Plage de températures possibles (minimum/maximum)','Intervallo di temperatura','Beállítható hőmérséklet-tartomány','Εύρος θερμοκρασίας (°C)','Диапазон на температурата (°C)','Interval de temperatură (°C)','Temperatuurbereik'],'range'),
F('oven_rails','oven',['Телескопические направляющие'],['Auszugssystem','Rails télescopiques','Sistema di guide estraibili','Sütő kihúzórendszer','Τηλεσκοπικός μηχανισμός','телескопични водачи','Sistem telescopic','Telescooprails'],'rails'),
F('oven_rails_n','oven',['Количество уровней телескопических направляющих'],['Auszugssystem','Rails télescopiques','Sistema di guide estraibili','Τηλεσκοπικός μηχανισμός'],'railsCount'),
F('oven_soft','oven',['Дверца духовки с амортизатором'],[],'softFromHl'),
F('oven_probe','oven',['Термощуп'],['Sensoren','Sonde de cuisson','Sensori','Érzékelők','Сензори','Senzori','Sensors'],'probe'),
F('oven_steam','oven',['Приготовление на пару'],['Dampf-Technologie','Fonctions vapeur supplémentaires','Tecnologia a vapore','Gőztechnológia','Технология пара','Tehnologie cu abur','Steam technology'],'steam'),
F('oven_light','oven',['Освещение'],['Innenbeleuchtung','Interior light','Invändig belysning','Indvendigt lys','Innvendig lys','Sisävalaistus','Interiør lys','Интериорно осветление','Lumină interioară'],'presence'),
F('oven_display','oven',['Дисплей'],['Bedienkonzept','Type de commande','Tipo di display','Kezelőfelület','Потребителски интерфейс','Panou de control / Afișaj','Display','Type of control'],'display'),
F('oven_controls','oven',['Переключатели'],['Bedienkonzept','Type de commande','Type of control','Control concept'],'control'),
F('oven_complect','oven',['Принадлежности'],['Integriertes Zubehör','Included accessories','Accessoires inclus','Accessori inclusi','Beépített tartozékok','Συμπεριλαμβανόμενα εξαρτήματα','Включени аксесоари','Accesorii incluse','Meegeleverde toebehoren'],'complect'),
F('oven_auto','oven',['Количество автоматических программ (шт.)','Автоматические программы (шт.)'],['Unterstützende Funktionen','Systèmes d\'aide','Programmi automatici','Tartó rendszerek','Поддържащи системи','Sisteme compatibile','Supporting systems','Anzahl Programme','Nombre de programmes automatiques','Numero di programmi automatici','Automata programok száma','брой автоматични програми','Număr programe automate'],'autoCount'),
F('m_bottom','oven',['Нижний жар'],MODES,'pool',{pool:['unterhitze','chaleur de sole','riscaldamento inferiore','bottom heat','alsó fűtés','долно нагряване','încălzire inferioară','κάτω θέρμανση','onderwarmte']}),
F('m_topbottom','oven',['Верхний и нижний жар'],MODES,'pool',{pool:['ober-/unterhitze','convection naturelle','riscaldamento statico','conventional heat','felső/alsó fűtés','traditionellt','tradisjonell','tavaline','традиционно нагряване','încălzire superioară/inferioară','πάνω και κάτω θέρμανση']}),
F('m_topbottom_eco','oven',['Верхний и нижний жар с экономией энергии (eco)'],MODES,'pool',{pool:['ober-/unterhitze sanft','convection naturelle douce','riscaldamento statico delicato','conventional heat gentle','kímélő','delicată']}),
F('m_hotair','oven',['Конвекция / Горячий воздух'],MODES,'pool',{pool:['heißluft','hotair','hot air','circo therm','circotherm','chaleur tournante','aria calda','hetelucht','forrólevegő','горещ въздух','convectie','θερμός αέρας','varmluft']}),
F('m_gentle','oven',['Бережный нагрев горячим воздухом (gentle)'],MODES,'pool',{pool:['heißluft sanft','hotair gentle','hot air gentle','chaleur tournante douce','aria calda delicata','hotair kímélő']}),
F('m_grill_big','oven',['Большой гриль'],MODES,'pool',{pool:['großflächengrill','full width grill','gril grande surface','grill a superficie grande','grootvlakgrill','nagyfelületű','грил по цялата ширина','grill cu suprafaţă mare','γκριλ μεγάλης']}),
F('m_grill_small','oven',['Малый гриль'],MODES,'pool',{pool:['kleinflächengrill','half width grill','gril petite surface','grill a superficie piccola','kisfelületű','грил на половината','grill cu suprafaţă mică','γκριλ μικρής']}),
F('m_grill_fan','oven',['Гриль + Конвекция / Горячий воздух','Конвекция + гриль'],MODES,'pool',{pool:['umluftgrill','gril chaleur tournante','grill ventilato','circulatiegrill','légkeverős','грил с циркулация','grill cu convecţie','συνδυασμός θερμού αέρα με γκριλ']}),
F('m_bread','oven',['Выпечка хлеба'],MODES,'pool',{pool:['brotbackstufe','cuisson du pain','cottura pane','bread','kenyérsütési','печене на хляб','coacere pâine','ψησίματος ψωμιού']}),
F('m_preheat','oven',['Предварительный нагрев','Предварительный разогрев'],MODES,'pool',{pool:['vorwärmen','preheating','preheat','préchauffage','preriscaldamento']}),
F('m_keepwarm','oven',['Подогрев готовых блюд / Поддержание температуры','Поддержание тепла'],MODES,'pool',{pool:['warmhalten','maintenir au chaud','scaldavivande','warming','warmhouden','varmhållning','holde varm','поддържане на температура','menţinere caldă','διατήρηση θερμοκρασίας','melegentartás']}),
F('m_dough','oven',['Режим для подъёма теста / Брожение','Подъем дрожжевого теста'],MODES,'pool',{pool:['gärstufe','fermentation','lievitazione','proofing','dospasztás','фούσκωμα ζύμης']}),
F('m_pizza','oven',['Пицца'],MODES,'pool',{pool:['pizzastufe','position pizza','funzione pizza','pizza','pizzafokozat','пица','βαθμίδα για πίτσα']}),
F('m_airfry','oven',['Аэрогриль'],MODES,'pool',{pool:['air fry','air-fry','frittura ad aria','air fry funkció','λειτουργία air fry']}),
F('m_lowtemp','oven',['Режим «Низкая температура»'],MODES,'pool',{pool:['sanftgaren','basse température','bassa temperatura','low temperature','alacsony hőmérséklet','ниска температура','temperatură redusă','χαμηλή θερμοκρασία','låg temperatur','lav temperatur']}),
F('m_defrost','oven',['Оттаивание продуктов','Размораживание'],MODES,'pool',{pool:['auftauen','décongélation','scongelamento','defrost','upptining','optøning','tining','sulatus','размразяване','decongelare','ontdooi']}),
F('m_micro','oven',['Микроволны'],MODES,'pool',{pool:['mikrowelle','micro-ondes','microonde','microwave','mikrohullám','микровълни','microunde','μικροκύματα','mikrofal']}),
F('m_grill','oven',['Гриль'],MODES,'pool',{pool:['grill','gril','grelhar','γκριλ','грил']}),
/* --- вытяжки --- */
F('hood_type','hood',['Тип вытяжки','Способ монтажа'],['Gerätetyp','Installation typology','Type d\'installation','Tipo di installazione','Installationstyp','Type af installation','Type installatie','Asennuksen tyyppi','Paigaldamise tüüp','Uzstādīšanas veids','Типология на инсталиране','Tip de instalare'],'hoodtype'),
F('hood_flap','hood',['Антивозвратный клапан','Обратный клапан'],['No-return airflow flap','Rückstauklappe','Non-return flap','Backflow flap'],'strictPresence'),
F('hood_motor','hood',['Мотор'],['Efficient Silent Drive','SilentPowerDrive','Efficient Drive motor','Moteur Eco silence drive','Efficient Silence Drive','Ekstra stillegående apparater','Hiiliharjaton moottori','Äärmiselt vaiksed seadmed','Īpaši kluss','Super silent','Extrem leise','Zeer stille werking','Super silenzioso','Extra silencieux'],'motor'),
F('hood_airmode','hood',['Режимы работы'],['Art der Luftführung','Operating Mode','Mode d\'aspiration','Funzionamento','Driftsläge','Driftstilstand','Bedieningsmodus','Driftsätt','Toimintatapa','Režiems','Режим на работа','Mod de funcționare'],'airmode'),
F('hood_speeds','hood',['Количество ступеней мощности','Количество ступеней мощности вытяжки'],['Anzahl der Leistungsstufen','Number of speed settings','Nombre de vitesses','Velocità di funzionamento','Antal hastighetsinställningar','Antal hastighedsindstillinger','Antall effektinnstillinger','Instelling afzuigvermogen','Nopeusasetukset','Kiiruste arv','Ātrumu skaits','Брой степени','Număr trepte de viteză'],'speeds'),
F('hood_intensive','hood',['Интенсивный режим'],['Intensivstufe','Boost position','Position intensive','Funzione Boost','Intensivläge','Intensiv','Intensivstand','Intensiivne','Intensīvais','Интензивен','Intensiv'],'presence'),
F('hood_int_n','hood',['Количество ступеней интенсивного режима'],['Anzahl der Leistungsstufen','Number of speed settings','Nombre de vitesses','Velocità di funzionamento','Antal hastighetsinställningar','Antal hastighedsindstillinger','Instelling afzuigvermogen'],'intensiveCount'),
F('hood_runon','hood',['Автоматическое отключение интенсивного режима','Остаточный ход'],['Nachlauffunktion mit automatischer Abschaltung','Delay Shut off modes','Mode d\'arrêt différé','Funzione post-cottura','Eftergångsläge','Vertraging uitschakeling','Udsæt indstillinger for slukning','Jälkikäyttö','Viivitatud väljalülitamine','Aizkavēta izslēgšana','Забавено изключване','Oprire întârziată'],'presence'),
F('hood_airsensor','hood',['Датчик контроля микроклимата (climat control sensor)','Автоматический датчик воздуха (automatic air sensor)','Автоматическая регулировка мощности'],['Automatic Air Luftgütesensor','climatecontrol sensor','Automatic Air Sensor','Sensor Air Pur - Adapte automatiquement la puissance aux fumées','Automatic Air Sensor - Regolazione automatica della potenza','Luftsensor - justerar effekten automatiskt efter mängden matos','Automatisk luftsensor - justerer automatisk effekten efter mængden af mad og damp','Automatisk luftsensor','Ilmanlaatuanturi','Õhukvaliteedi andur','Gaisa kvalitātes sensors','Сензор за качество на въздуха','Senzor de aer'],'presence'),
F('hood_control','hood',['Переключатели','Система управления'],['Bedienelemente','Type of control setting devices','Système de commandes','Tipo di comandi ed indicatori','Typ av styrning','Betjeningspanel, type','Soort bedieningselementen','Ohjaustapa','Juhtimise tüüp','Vadības tips','Тип управление','Tip control'],'control'),
F('hood_filtind','hood',['Индикатор насыщения жироулавливающего фильтра','Индикация насыщения металлического жироулавливающего фильтра'],['Filterwechsel-Erinnerung','Clean filter reminders','Indicateur de changement de filtre','Indicazione saturazione filtro','Påminnelse om filterrengöring','Filter reinigen meldingen','Påmindelse for filterrengøringer','Suodattimen puhdistusmuistutus','Filtri puhastuse meeldetuletus','Filtra tīrīšanas atgādinājums','Напомняне за филтър','Memento curățare filtru'],'presence'),
F('hood_lamp','hood',['Освещение'],['Art der Lampen','Type of lamps used','Type de lampes utilisées','Tipo di lampadine utilizzate','Typ av lampor','Lampe type','Soort lamp','Lampputyyppi','Lambi tüüp','Lampu tips','Тип лампи','Tip lampă'],'lamp'),
F('hood_softlight','hood',['Особенности освещения'],['Beleuchtungsart Softlight','Illumination type softlight','Eclairage SoftLight','Tipo illuminazione Soft Light','softLight - dimmerfunktion','SoftLight','Soort verlichting SoftLight','Pehmeä valaistus','Pehme valgus','Maigā gaisma','Мека светлина','Iluminare soft'],'presence'),
F('hood_grease','hood',['Жироулавливающий фильтр','Тип жироулавливающего фильтра'],['Material des Fettfilters','Grease filter material','Matériau du filtre à graisses','Materiale del filtro grassi','Material för fettfilter','Fedtfiltermateriale','Materiaal vetfilter','Rasvasuodattimen materiaali','Rasvafiltrite materjal','Tauku filtra materiāls','Материал на масления филтър','Material filtru grăsime'],'grease'),
F('hood_noise','hood',['Уровень шума (дБ)','Минимальный уровень шума в режиме отвода / рециркуляции (дБ)','Максимальный уровень шума в режиме отвода / рециркуляции (дБ)'],[],'hoodNoise'),
F('hood_flow','hood',['Максимальная производительность, м?/ч','Максимальная производительность, м³/ч'],['Max. Gebläseleistung-Abluftbetrieb','Maximum output air extraction','Débit d\'aspiration max en évacuation en m³/h','Potenza massima (modalità espulsione)','Kapacitet frånluft','Maksimalt udsugningsluft','Maks. utblåsningskapasitet','Max. afzuigcapaciteit in normaalstand bij luchtafvoer','Maksimi-ilmavirta','Maksimaalne õhuvool','Maksimālā gaisa plūsma','Макс. дебит','Debit maxim'],'num'),
F('hood_flow_boost','hood',['Максимальная производительность на интенсивной ступени, м?/ч','Максимальная производительность на интенсивной ступени (м3/ч)'],['Lüfterleistung bei Intensivstufe Abluft','Boost position air extraction','Débit d\'air position intensive en évacuation','Potenza massima espulsione aria con livello intensivo','Luftflöde, intensivläge','Maksimalt udsugningsluft intensiv','Maks. utblåsningskapasitet intensiv','Max. afzuigcapaciteit in intensiefstand bij luchtafvoer','Tehokas ilmanvirta','Maksimaalne õhuvool intensiivne','Maksimālā intensīvā plūsma','Макс. дебит интензивен','Debit maxim intensiv'],'num'),
F('hood_duct','hood',['Диаметр воздуховода (мм)'],['Durchmesser des Abluftstutzens','Diameter of air outlet','Diamètre du réducteurd\'évacuation d\'air','Diametro dello sbocco d\'uscita dell\'aria','Diameter på luftutlopp','Diameter af luftudtag','Diameter luchtafvoer min/max','Poistoilmakanavan halkaisija','Õhuväljundi läbimõõt','Gaisa izvada diametrs','Диаметър на въздуховода','Diametru evacuare aer'],'num'),
F('hood_annual','hood',['Среднегодовое энергопотребление (кВтч/год)'],['Durchschn. Jahresverbrauch Energie','Total annual energy consumption','Consommation d\'énergie','Consumo di energia totale','Total årlig energiförbrukning','Samlet årligt energiforbrug','Årlig energiforbruk','Energieverbruik','Vuosittainen energiankulutus','Aastane energiatarve','Gada enerģijas patēriņš','Годишно потребление на енергия','Consum anual de energie'],'num'),
F('hood_motorpower','hood',['Мощность подключения (Вт)'],['Gesamtgebläseleistung','Total power of the motors','Puissance totale des moteurs','Potenza totale dei motori','Motorernas totala effekt','Samlet effekt i motorerne','Total motoreffekt','Totaal vermogen van de motoren','Moottorin kokonaisteho','Mootorite koguvõimsus','Kopējā motore jauda','Обща мощност на моторите','Putere totală motoare'],'powerW'),
F('hood_h','hood',['Высота (см)'],['Gerätehöhe','Height of the appliance','Hauteur du tiroir','Altezza','Höjd','Højde på produkt','Høyde på produkt','Korkeus','Kõrgus','Augstums','Височина','Înălțime','Gerätehöhe Abluft min'],'dimHoodH'),
F('hood_w','hood',['Ширина (см)'],['Breite','Width of the appliance','Largeur','Larghezza','Bredd','Bredde','Breedte','Leveys','Laius','Platums','Широчина','Lățime'],'mmcm'),
F('hood_d','hood',['Глубина (см)'],['Gerätetiefe','Depth','Profondeur appareil','Profondità','Djup','Dybde på produkt','Diepte','Syvyys','Sügavus','Dziļums','Дълбочина','Adâncime'],'mmcm'),
F('hood_niche','hood',['Размеры ниши для встраивания (В х Ш х Г), см','Ширина ниши для встраивания (см)'],[],'hoodNiche'),
/* --- посудомойки --- */
F('dish_install','dish',['Панель управления','Тип'],['Gerätetyp','Installation typology','Type d\'installation','Tipo di installazione','Installationstyp','Type af installation','Asennuksen tyyppi','Paigaldamise tüüp','Uzstādīšanas veids','Типология на инсталиране','Tip de instalare'],'install'),
F('dish_sets','dish',['Вместимость, комплектов'],['Höchste Anzahl von Maßgedecken (EU 2017/1369)','Maximum number of place settings','Nombre maximum de couverts','Numero massimo di coperti','Max antal kuvert','Maksimalt antal kuverter','Maks antall standardkuverter','Astiastojen enimmäismäärä','Nõudekomplektide maksimaalne arv','Maksimālais trauku komplektu skaits','Максимален брой настройки','Număr maxim de seturi de vase','Μέγιστος αριθμός σερβίτσιων'],'num'),
F('dish_dry','dish',['Сушка'],['Trocknungsart','Drying system','Système de séchage','Sistema di asciugatura','Torksystem','Tørresystem','Type tørkesystem','Kuivausjärjestelmä','Kuivatussüsteem','Žāvēšanas sistēma','Система на сушене','Mod de uscare','Σύστημα στεγνώματος'],'drytype'),
F('dish_opendry','dish',['Эко сушка (open dry)'],['Trocknungsart','Drying system','Système de séchage','Torksystem','Tørresystem','Type tørkesystem','Kuivausjärjestelmä','Kuivatussüsteem','Žāvēšanas sistēma'],'opendry'),
F('dish_progcount','dish',['Количество программ'],DISHLIST,'count'),
F('dish_tempcount','dish',['Количество температур мытья'],DISHLIST,'tempCount'),
F('dish_baskets','dish',['Количество корзин'],['3. Beladungsebene','3rd Rack','3. kurv - topkurv','3. stativ','3. koritaso','3. raam','3. plaukts','Зареждане на три нива','al treilea sertar','3º επίπεδο φόρτωσης','Tiroir à couverts (3ème niveau de chargement)'],'baskets'),
F('dish_basketsys','dish',['Короба'],['Korbsystem / Flexibilität bei der Beladung','Korgsystem','Kurvsystem','Korijärjestelmä','Korvisüsteem','Grozu sistēma','Система от кошници','Sistem de coșuri','Σύστημα καλαθιών','Système de panier'],'basketsys'),
F('dish_rackmatic','dish',['Переставляемый по высоте верхний короб'],['Höhenverstellbarer Oberkorb mit Rackmatik','rackMatic: høydejusterbar overkurv','Rackmatic - höj- och sänkbara korgar','Rackmatisk normal','rackMatic - korkeussäädettävät koritasot','Rackmatic','Regulējams augšējais grozs','Регулируема горна кошница','Sertar superior reglabil','Ρυθμιζόμενο πάνω καλάθι','Panier supérieur réglable en hauteur rackmatic'],'rackmatic'),
F('dish_third','dish',['Третий уровень загрузки'],['3. Beladungsebene','3rd Rack','3. kurv - topkurv','3. stativ','3. koritaso','3. raam','3. plaukts','Зареждане на три нива','al treilea sertar','3º επίπεδο φόρτωσης','Tiroir à couverts (3ème niveau de chargement)'],'thirdrack'),
F('dish_flip_low','dish',['Складные направляющие для тарелок в нижнем коробе, шт'],['Anzahl der Klappstacheln im Unterkorb','Number of Flip Tines in Lower Rack','Antal vikbara pinnar i underkorg','Antal foldbare vippeelementer i nederste kurv','Antall sammenleggbare pinner i nedre kurv','Alakoria taitettavat piikit','Alumise raami pöördharude arv','Stieņu skaits apakšējā plauktā','Брой сгъваеми редове за чинии в долната кошница','Numar de brate rotative pe raftul inferior','Αριθμός αναστροφής κάτω συρταριού','Nombre de picots rabattables sur le panier inférieur'],'num'),
F('dish_cup_up','dish',['Полочки для чашечек эспрессо в верхнем коробе, шт'],['Anzahl der Tassenablagen im Oberkorb','Number of cup racks in the upper basket','Antal kopphållare i överkorgen','Antal kopholdere i øverste kurv','Antall koppholdere i den øvre kurven','Kuppitelineet yläkorissa','Tassihoidikute arv ülemises korvis','Krūzīšu plauktu skaits augšējā grozā','Брой поставки за чаши в горната кошница','Număr de suporturi pentru cești în coșul superior','Αριθμός ραφιών για φλιτζάνια στο πάνω καλάθι'],'num'),
F('dish_motor','dish',['Мотор с пониженным уровнем шума (eco silence drive)'],['Efficient Silent Drive','SilentPowerDrive','Moteur Eco silence drive','Ekstremt stillegående - SilentPowerDrive','Hiiliharjaton moottori','Ülimalt vaikne - SilentPowerDrive','Īpaši kluss - SilentPowerDrive','Super silent','Extrem leise'],'presence'),
F('dish_aquasensor','dish',['Сенсор контроля воды (aqua sensor)'],['AquaSensor: Sensor zur Schmutzerkennung für glänzend sauberes Geschirr.','Aqua Sensor','Aquasensor','Vesi- ja täyttömäärän tunnistin','aquasensor','Αισθητήρας ρυπαρότητας','AquaSensor'],'presence'),
F('dish_light','dish',['Внутреннее освещение'],['Innenbeleuchtung','Invändig belysning','Indvendigt lys','Innvendig lys','Sisävalaistus','Sisemine valgustus','Salona apgaismojums','Интериорно осветление','Lumină interioară','Interior light'],'emotion'),
F('dish_display','dish',['Дисплей'],['TFT-Display','TFT display','TFT-näyttö','TFT-ekraan','TFT display ','Afișaj TFT','TFT дисплей','TFT Display'],'presence'),
F('dish_status','dish',['Индикация работы'],['Programmstatus-Anzeige','Program status indication','Programstatus indikator','Programstatusindikator','Programstatusvisning','Ohjelmatilan näyttö','Programmi oleku indikaator','Programmas statusa indikācija','Индикация за статуса на програмата','Indicator stare program','Ένδειξη κατάστασης προγράμματος','Indication statut cycle'],'statuslight'),
F('dish_end','dish',['Индикация окончания программы'],['Programmablaufanzeige','Programförloppsindikering','Indikator for programforløb','Programindikator','Ohjelman seuranta','Edenemisnäidik','Progresa rādītājs','Индикатор на процеса на сушене','Indicator de progres a programului','Ενδεικτική λυχνία εξέλιξης στεγνώματος','Indicateur de déroulement de cycle'],'presence'),
F('dish_delay','dish',['Отложенный старт'],['Startzeitvorwahl max. (h)','Start delay time max (h)','Fördröjd start, max. tid (tim)','Forskudt starttid max. (h)','Utsatt start timer maks. (t)','Ajastusmahdollisuus maksimi (h)','Max käivitamisviivituse aeg (h)','Sākuma atlikšanas maksimālais laiks (h)','Отложен старт макс. (h)','intarzierea maxima a momentului de Start (h)','Μέγιστος χρόνος καθυστέρησης έναρξης (h)','Délai maximum de départ retardé (h)'],'delay24'),
F('dish_aquastop','dish',['Защита от протечек'],['Aqua Stop','AquaStop - säkert skydd mot vattenskador','AquaStop - sikker beskyttelse mod vandskader','Vannbeskyttelse med garanti - AquaStop','Vesisuojaus takuulla - AquaStop','Veekaitse koos garantiiga - AquaStop','Ūdens aizsardzība ar garantiju - AquaStop','AquaStop - protecție multiplă împotriva inundațiilor','aquaStop'],'presence'),
F('dish_tub','dish',['Материал внутреннего резервуара'],['Werkstoff Innenbehälter','Tub material','Material diskutrymme','Karmateriale','Materiale i karet','Altaan materiaali','Vanni materjal','Caurules materiāls','Материал на резервоара','Material cuvă interioară','Υλικό κάδου','Matériau de la cuve'],'material'),
F('dish_water','dish',['Потребление воды на цикл мытья (л)'],['Wasserverbrauch in Litern im Eco 50°C Programm pro Betriebszyklus (EU 2017/1369)','The water consumption of the eco programme in liters per cycle','Ekoprogrammets vattenförbrukning i liter per cykel','Vandforbrug for eco-programmet i liter pr. cyklus','Vannforbruk i liter per syklus med økonomiprogram','Vedenkulutus eco-ohjelmalla','Veetarbimine liitrites tsükli kohta programmiga „eco“','Eko programmas ūdens patēriņš litros uz ciklu','Консумацията на вода по екопрограмата в литри за цикъл','Consumul de apă în litri per ciclu pe baza programul eco','Κατανάλωση νερού σε λίτρα ανά κύκλο πλύσης, στο πρόγραμμα Eco','Consommation d\'eau du programme Eco'],'num'),
F('dish_kwh','dish',['Потребление энергии за цикл (кВт/ч)'],['Energieverbrauch des eco-Programms pro Betriebszyklus in kWh (EU 2017/1369)','The energy consumption of the eco programme in kWH per cycle','Ekoprogrammets energiförbrukning i kWh per cykel','Eco-programmets energiforbrug i kWH pr. cyklus','Energiforbruket til økonomiprogrammet i kWh per syklus','Eco-ohjelman energiankulutus mittayksikössä kWh per sykli (EU 2017/1369)','Energiatarbimine kWh tsükli kohta programmiga „eco“','Ekoloģiskās programmas enerģijas patēriņš kWH uz ciklu','Потреблението на енергия от екопрограмата в kWH на цикъл','Consumul de energie al programului "eco" în kWH per ciclu','Η κατανάλωση ενέργειας του προγράμματος eco σε kWH ανά κύκλο','Consommation énergétique du programme Eco en kWh par cycle'],'num01'),
F('dish_hinge','dish',['Скользящий фасад (vario hinge)'],['Vario Scharnier für besondere Einbausituationen','VarioHinge - för justerbar lucka','VarioHinge - justerbar dørfront','Variabelt hengsel for spesielle monteringssituasjoner','VarioHinge-joustosarana erityisiä asennustilanteita varten','Muudetav hing eriliste paigaldusolukordade jaoks','Maināmas viras īpašām uzstādīšanas situācijām','Vario hinge','VarioHinge - balamale culisante (pentru instalare cu plinte joase si panouri extrainalte)','Porte à glissières - Plinthes basses, installation en hauteur','Vario Hinge'],'presence'),
F('dish_detergent','dish',['Распознавание моющего средства Автоматика «3 в 1»'],['Reiniger Automatik','Détection de détergent','Αναγνώριση είδους απορρυπαντικού','Разпознаване на препарата','Detectarea detergentului'],'presence'),
F('dp_eco','dish',['Эко'],DISHLIST,'pool',{pool:['eco 50','eco','øko','οικονομικό','икономично','ekonomi']}),
F('dp_auto','dish',['Автоматическая'],DISHLIST,'pool',{pool:['auto 45-65','auto','automatik']}),
F('dp_chef','dish',['Интенсивная (chef)'],DISHLIST,'pool',{pool:['chef 70','intensive plus 70','intensiveplus','intense plus 70','εντατικό 70','интензивна 70']}),
F('dp_quick','dish',['Быстрая / один час / ускоренная (extra speed)'],DISHLIST,'pool',{pool:['kurz 60','schnell 45','kort 60','snabb 60','hurtig','kortprogram','lyhyt','īss','quick s','scurt','short']}),
F('dp_glass','dish',['Стекло (crystal)'],DISHLIST,'pool',{pool:['glas 40','glass 40','lasi 40','verre 40','delikat','delikāts','õrnpesu','pahare 40','стъкло 40','κρύσταλλα']}),
F('dp_silence','dish',['Ночная программа / тихая (silence), только с удалённым управлением (home connect)'],HCPOOL,'pool',{pool:['silence','stille','hiljainen','vaikus','klusa','αθόρυβο','silence on demand']}),
F('dp_fav','dish',['Избранная программа'],DISHLIST,'pool',{pool:['favorite','favourite','favoritprogram','suosikki','lemmik','favoriet','personnalisé','personalizat','προσωποποιημένο','персонализирана','brugerdefineret','egendefinert','kohandatud','pielāgotā']}),
F('dp_zone','dish',['Интенсивная зона (power zone)'],DISHOPT,'pool',{pool:['power zone','intensivzon','intensivezone','intensive zone','zone intensive','интeнзивнa','ζώνη εντατικής']}),
F('dp_speed','dish',['Ускорение программы'],DISHOPT,'pool',{pool:['extra speed','vario speed','variospeed','speedperfect']}),
F('dp_extradry','dish',['Дополнительная сушка / Экстра сушка'],DISHOPT,'pool',{pool:['extra dry','extra trocknen','extradry','extra torr','eriti kuiv','papildus žāvēšana','shine','glans','brillance','uscace','λάμψη']}),
F('dp_hygiene','dish',['Специальный уход (с удалённым управлением (home connect))'],HCPOOL,'pool',{pool:['hygiene plus','hygiejne plus','hygien plus','hügieen pluss','hygieneplus','υγιεινή','igiena']}),
F('dp_machinecare','dish',['Режим очистки машины (machine care / easy clean)','Функция самоочистки'],DISHOPT,'pool',{pool:['easy clean','machine care','maschinenpflege','maskinpleje','skötsel av maskiner','seadmehooldus','mašīnu kopšanas','почистване на съдомиялната','igienizare','entretien','φροντίδας']}),
/* --- холодильники --- */
F('fr_total','fridge',['Общий полезный объем (л)'],['Total volume of the product','Gesamtvolumen des Produkts (EU 2017/1369)','Volume total du produit','Volume totale del prodotto','Produktens totala volym','Total volumen for produktet','Produktets totale volum','Tuotteen kokonaistilavuus (EU 2017/1369)','Toote kogumahutavus','Общ обем на продукта','Volumul total al produsului','A termék teljes űrtartalma'],'num'),
F('fr_fridge_vol','fridge',['Объем холодильного отделения (л)'],['Sum of volume of chill compartments','Summe der Volumen der Kaltlagerfächer und Kühlfächer','Volume utile partie réfrigération','Somma del volume degli scomparti refrigerazione','Kylfackens totala volym','Samlet volumen af kølerum','Summen av volumet i kjølerom','Jääkaapin tilavuus','Jahutuskambrite kogumaht','Полезен обем охлаждане','Suma volumului compartimentelor pentru alimente necongelate','A chill rekeszek űrtartalma'],'num'),
F('fr_freezer_vol','fridge',['Объем морозильного отделения (л)'],['Sum of volume of frozen compartments','Summe der Volumen der Tiefkühlfächer (EU 2017/1369)','Volume utile partie congélation','Somma del volume degli scomparti di congelazione','Frysfackens totala volym','Samlet volumen af fryserum','Summen av volumet i fryserom','Pakastinosan tilavuus','Külmutuskambrite kogumaht','Полезен обем замразяване','Suma volumului compartimentelor pentru alimente congelate','A fagyasztórekeszek teljes űrtalma'],'num'),
F('fr_display','fridge',['Дисплей'],['Type of display','Art Display','Type d\'affichage','Tipo di display','Typ av display','Displaytype','Type display','Näytön tyyppi','Näidiku tüüp','Вид на дисплея','Tipul de afișajului','Kijelző típusa'],'display'),
F('fr_light','fridge',['Освещение в холодильной камере'],['Light Wattage - Refrigerator','Beleuchtung im Kühlteil','Eclairage réfrigérateur','Tipologia di luce','Watt lyse, Kylskåp','Lys effekt - køleskab','Wattstyrke lys - kjøleskap','Jääkaapin valaistus','Külmiku valguse võimsus','Електрическа мощност на осветлението - хладилник','Putere iluminare (W) - Frigider','Világítás teljesítményigénye (W), hűtőrész'],'lamp'),
F('fr_ecoair','fridge',['Функция экономичного распределения воздуха (eco air flow)','Система охлаждения в холодильном отделении'],[],'coolAirFromHl'),
F('fr_defrost','fridge',['Система размораживания в холодильном отделении','Система размораживания в морозильном отделении'],['Automatisches Abtauen','Automatic defrosting','Sbrinamento automatico','Automatisk avfrostning','Automatisk afrimning','Automaattinen sulatustoiminto','Automaatne sulatamine','Automātiskā atkausēšana','Автоматично размразяване','Decongelare automată','No Frost'],'defrost'),
F('fr_nofrost','fridge',['Система охлаждения в морозильном отделении'],['Total No Frost','NoFrost','No Frost','Never defrost again with Full NoFrost'],'nofrost'),
F('fr_supercool','fridge',['Функция суперохлаждения'],['Supercooling','Super Cooling','Supercooling ','Superkylning','Superkøl','SuperKjøl','Pikajäähdytystoiminto','Superjahutus','SuperCooling','Super réfrigération','Super kühlen','Szuperhűtés'],'presence'),
F('fr_shelves','fridge',['Количество полок из ударопрочного стекла (шт.)'],['Number of shelves in fridge compartment','Anzahl Ablageflächen Kühlteil','Clayettes dans le réfrigérateur','Numero di ripiani nel frigorifero','Antal hyllor','Antal hylder i køleafsnit','Antall hyller i kjøleskapet','Hyllyjen määrä jääkaapissa','Külmikuosa riiulite arv','Брой рафтове в хладилното отделение','Număr de rafturi în frigider','Polcok száma a hűtőtérben'],'num'),
F('fr_shelves_adj','fridge',['Из них переставляемых по высоте (шт.)'],['Number of Adjustable Shelves in fridge compartment','Anzahl verstellbarer Ablagen-Kühlteil (Stck)','Clayettes réglables - réfrigérateur','Numero di ripiani regolabili nel frigorifero','Antal flyttbara hyllor','Antal justerbare hylder i køleafsnit','Antall justerbare hyller i kjøleskapet','Säädettävien hyllyjen määrä jääkaapissa','Külmikuosa kohandatavate riiulite arv','Брой регулируеми рафтове в хладилното отделение','Număr rafturi reglabile - Frigider','Állítható polcok száma - hűtőtér (Stck)'],'num'),
F('fr_doorbins','fridge',['Количество полок на двери (шт.)'],['Number of Door Bins - Refrigerator','Anzahl Türabsteller - Kühlteil','Compartiments de porte - réfrigérateur (hors beurre et fromage)','Numero di balconcini nel frigorifero','Antal dörrfack - Kylskåp','Antal dørhylder - køleskab','Antall dørhyller - kjøleskap','Ovihyllyjen lukumäärä jääkaapissa','Külmiku uksesalvede arv','Брой контейнери на вратата - хладилник','Număr de suporturi pe ușă - Frigider','Tartórekeszek az ajtón - Hűtő'],'num'),
F('fr_bottlerack','fridge',['Решётка для бутылок'],['Type of bottle rack','Art des Flaschenhalters','Type de rack à bouteilles','Tipo di portabottiglie','Flaskhylla','Type faskehylde','Type flaskehylle','Pullotelineen tyyppi','Pudelihoidiku tüüp','Тип поставка за бутилки','Tip raft suport sticle','Palacktartó típusa'],'presence'),
F('fr_fresh','fridge',['Зона свежести'],['Freshness system','Frischesystem','Système de fraîcheur','Mantenimento della freschezza dei cibi','Färskhetssystem/lådor','Friskhedssystem','Ferskhetssystem','Tuoresäilytysjärjestelmä','Värskussüsteem','Система за свежест','Sistem de prospețime','Frissentartó rendszerek'],'freshsafe'),
F('fr_freezedrawers','fridge',['Количество ящиков в морозильном отделении (шт.)'],['Freezing drawers (Stck)','Anzahl Gefrierschubladen (Stck)','Tiroirs de congélation','Numero di cassetti o cesti nel freezer','Fryslådor (Stck)','Antal fryseskuffer/-kurve','Fryseskuffer','Pakastelaatikoiden/korien määrä','Külmutussahtlid (tk)','Чекмеджета за замразяване (Stck)','Număr sertare de congelare','Fagyasztófiókok száma (db)'],'num'),
F('fr_icetray','fridge',['Ванночка для льда'],['No. of ice cube trays','Anzahl Eiswürfelschalen','Nombre de bacs à glaçons','Numero vaschette ghiaccio','Antal istärningslådor','Antal isterningsbakker','Antall isterningsbrett','Jääpalarasioiden määrä','Jääkuubikurestide arv','Брой форми за лед','Număr tavite pentru cuburi gheata','Jégkockatartók száma','Integriertes Zubehör','Included accessories'],'iceTray'),
F('fr_hinge_side','fridge',['Дверной упор','Перенавешиваемая дверь'],['Door hinge','Türanschlag','Charnière de porte','Posizione cerniera','Dörrhängning','Dørhængsling','Dørhengsel','Oven sarana','Uksehing','Панта на вратата','Deschidere ușă (poziție balamale)','Ajtónyitás'],'doorhinge'),
F('fr_hinge_type','fridge',['Крепление фасада'],['Hinge type','Scharnierart','Type de charnières','Tipo di cerniera','Typ av gångjärn','Type hængsel','Type hengsel','Saranatyyppi','Uksehinge tüüp','Тип панта','Tip balama','Zsanér típusa'],'hinge'),
F('fr_annual','fridge',['Энергопотребление (кВтч в год)'],['Average annual energy consumption in kilowatt hour per year (kWh/a)','Durchschnittlicher Energieverbrauch in Kilowattstunden pro Jahr (kWh/a) (EU 2017/1369)','Consommation énergétique annuelle moyenne','Consumo medio annuale di energia in chilowattora per anno (kWh/a)','Genomsnittlig årlig energiförbrukning i kilowattimmar (kWh/a)','Gennemsnitligt, årligt energiforbrug i kilowatt-timer pr. år (kWh/a)','Gjennomsnittlig årlig energiforbruk i kilowattimer i året (kWh/a)','Keskimääräinen energiankulutus kilowattitunteina vuodessa (kWh/a) (EU 2017/1369)','Keskmine aastane energiatarve kilovatti tunni kohta aastas (kWh/a)','Средно годишно потребление на енергия в киловат часа годишно (kWh / a)','Consumul mediu anual de energie în kWh/a','Átlagos éves energiafogyasztás, kWh/év'],'num'),
F('fr_storage','fridge',['Время хранения в случае отключения, ч'],['Storage Period in Event of Power Failure (h)','Lagerung bei Stromausfall (h)','Autonomie si coupure de courant','Autonomia di conservazione senza energia elettrica (h)','Säkerhet vid strömavbrott (timmar)','Lagerperiode i tilfælde af strømsvigt (h)','Lagringstid ved strømbrudd (t)','Varastointiaika sähkökatkoksen sattuessa (h)','Hoiuperioodi kestus voolukatkestuse korral (h)','Съхраняване при нарушение на захранването (h)','Durata păstrare alimente în cazul unei pene de curent (h)','Visszamelegedési idő (h)'],'num'),
F('fr_climate','fridge',['Климатический класс'],['Climate Class','Klimaklasse (EU 2017/1369)','Classe climatique','Classe climatica','Klimatklass','Klimaklasse','Ilmastoluokka (EU) 2017/1369','Kliimaklass','Климатичен клас','Clasa Climatică','Klímaosztály','Κλιματική κλάση'],'climate'),
F('fr_warnings','fridge',['Сигнализация открытой дверцы','Сигнализация неисправностей'],['List of warnings','Liste der Warnmeldungen','Liste des avertissements','Elenco delle avvertenze','Lista över varningar','Advarselsliste','Liste over advarsler','Varoitukset','Hoiatuste loend','Списък с предупрежденията','Lista de avertizări','Figyelmeztetések listája'],'warnings'),
F('fr_stars','fridge',['Количество звёзд морозильного отделения'],['Star Rating','Sternekennzeichnung','Nombre d\'étoiles (pouvoir de congélation)','Numero di stelle','Stjärnmärkning','Stjernemærkning','Stjerneklassifisering','Tähtiluokitus','Tähtreiting','Оценка в звезди','Marcaj stele','Csillag-jelölés'],'num'),
/* --- СВЧ --- */
F('mw_vol','micro',['Объем камеры (л)'],['Garraumfassungsvermögen','Oven capacity','Volume de la cavité','Volume della cavità','Párolótér űrtartalma','вместимост на кухината','Capacitate cuptor','Inhoud binnenruimte'],'num'),
F('mw_levels','micro',['Количество уровней мощности микроволн (шт.)'],['Anzahl der Leistungsstufen','Nombre de puissances','Numero di livelli di potenza','Teljesítményfokozatok száma','Брой нива на мощност','Număr trepte de putere','Aantal vermogensstanden'],'num'),
F('mw_list','micro',['Уровни мощности микроволн (Вт)'],['Mikrowellen Leistungsstufen (W)','Niveaux de puissance micro-ondes','Livelli di potenza del microonde (W)','Mikrohullám teljesítményszintek (W)','Нива на мощност микровълнова (W)','Trepte de putere pentru microunde (W)','Vermogensstanden magnetron'],'mwlist'),
F('mw_max','micro',['Максимальная мощность микроволн (Вт)'],['Max. Mikrowellenleistung','Maximum microwave power','Puissance max du micro-ondes en W','Massima potenza del microonde','Max. mikrohullámú teljesítmény','Максимална мощност на микровълните','Putere maximă microunde','Max. magnetronvermogen'],'num'),
F('mw_tech','micro',['Технология распределения микроволн'],[],'mwtech'),
F('mw_grill_type','micro',['Тип гриля'],[],'onlyOurs'),
F('mw_grill_power','micro',['Мощность гриля (Вт)'],[],'onlyOurs'),
F('mw_turntable','micro',['Диаметр стеклянной вращающейся тарелки (см)'],[],'onlyOurs'),
F('mw_clean','micro',['Система лёгкой очистки (easy clean)'],CLEAN,'clean'),
F('mw_display','micro',['Дисплей','Панель управления','Тип управления'],['Bedienkonzept','Type de commande','Tipo di display','Kezelőfelület','Потребителски интерфейс','Panou de control / Afișaj','Display'],'display'),
F('mw_complect','micro',['Принадлежности'],['Integriertes Zubehör','Included accessories','Accessoires inclus','Accessori inclusi','Beépített tartozékok','Включени аксесоари','Accesorii incluse','Meegeleverde toebehoren'],'complect'),
F('mw_door','micro',['Дверной упор'],['Türöffnung','Ouverture de la porte','Apertura porta','Ajtónyitó','Отваряне на вратата','Mod deschidere ușă','Deurtype'],'dooropen'),
/* --- подогреватели --- */
F('wd_vol','warming',['Объем (л)'],['Nettofassungsvermögen','Capacité nette','Volume netto','Nettovolym','Nettovolumen','Netto volum','Netto-inhoud','Nettotilavuus','Neto tilavuus'],'num'),
F('wd_load','warming',['Максимальная загрузка (кг)','Максимальная загрузка до (кг)'],['Maximale Beladung','Capacity load (max)','Capacità di carico (max)','Kapacitet (max)','Kapacitet (maks.)','Kapasitetsbelastning (maks)','Max. draagvermogen','Maksimaalne kandevõime','Maksimālā slodze','Максимално тегло','Capacitate maximă de încărcare'],'num'),
F('wd_capacity','warming',['Вместимость'],[],'wdCapacity'),
F('wd_modes','warming',['Количество режимов нагрева'],MODES,'modesFromList'),
F('wd_control','warming',['Переключатели','Сенсорное управление'],['Bedienelemente','Soort bedieningselementen','Typ av styrning','Betjeningspanel, type','Type betjening','Tipo di comandi ed indicatori','Système de commandes','Ohjaustapa','Juhtimise tüüp','Vadības tips'],'control'),
F('wd_pushpull','warming',['Система открывания нажатием (push / pull)'],['Griffart','Type handgreep','Typ av handtag','Type af håndtag','Type håndtak','Tipo di maniglia','Typ madla'],'pushpull'),
F('wd_temp','warming',['Диапазон температур, С','Регулировка температуры (°C)'],['Verfügbarer Temperaturbereich','Temperatuurbereik','Temperaturintervall max-min (°C)','Temperaturområde (°C)','Temperaturskala (°C)','Intervallo di temperatura','Plage de températures possibles (minimum/maximum)'],'range'),
/* --- кофемашины --- */
F('cf_pressure','coffee',['Максимальное давление помпы, бар'],['Pumpendruck','Pump pressure','Pression de la pompe','Pressione della pompa','Pumptryck','Pumpetryk','Pumppupaine','Pumba rõhk'],'num'),
F('cf_tank','coffee',['Съемный контейнер для воды (л)'],['Füllmenge Wasserbehälter','Water tank volume','Capacité du réservoir d\'eau','Capacità serbatoio acqua','Vattentank volym','Vandtank volumen','Vanntank volum','Veesäiliö maht','Veepaagi maht'],'num'),
F('cf_beans','coffee',['Отсек для кофейных зерен (г)'],['Füllmenge Kaffeebohnenbehälter (g)','Capacity bean container (g)','Capacité du bac à grains','Capacità contenitore chicchi','Bönbehållarens kapacitet','Bønnebeholder kapacitet','Pavutankin tilavuus','Ubade mahuti maht'],'num'),
F('cf_grinder','coffee',['Кофемолка с жерновами из высококачественной керамики (silent ceram drive)'],['Material des Mahlwerks','Material of grinder','Matériau des meules','Materiale delle macine','Material på kvarn','Materiale på kværn'],'grinder'),
F('cf_display','coffee',['Графический дисплей с возможностью выбора языка','Дисплей'],['Displaykonzept','Display type','Type d\'écran','Tipo di display','Displaytyp','Näyttötyyppi'],'display'),
F('cf_drinks','coffee',['Выбор напитков в меню'],['Selection of beverages','Getränkeauswahl','Auswahl der Getränke','Sélection de boissons','Selezione di bevande','Antal drycker','Antal drikkevarianter','Summe Getränke offline/online','Beverage variety amount','Nombre de boissons','Numero di bevande'],'drinks'),
F('cf_profiles','coffee',['Программирование персональных рецептов (my coffee)'],['Speicher für individuelle Einstellungen','Mémoire recettes','Memoria impostazioni','Antal personliga inställningar'],'num'),
F('cf_double','coffee',['Функция приготовления эспрессо двойной крепости (aroma double shot)'],['aromaDoubleShot','aromaDouble Shot Funktion','AromaDoubleShot','Double Shot'],'presence'),
F('cf_twocups','coffee',['Функция приготовления двух чашек одним нажатием (one touch double cup)'],['oneTouch DoubleCup','OneTouch DoubleCup','oneTouch Double Cup'],'presence'),
F('cf_cuplight','coffee',['Подсветка чашек'],['Tassenbeleuchtung','Cup lighting','Éclairage des tasses','Illuminazione tazze','Koppbelysning','Kopbelysning'],'presence'),
F('cf_milkclean','coffee',['Функция автоматической чистки молочной системы паром (auto milk clean)'],['Milchsystemreinigung','Milk system cleaning','Nettoyage du système lait','Pulizia sistema latte','Mjölksystemrengöring','Mælkesystemrengøring'],'presence'),
F('cf_brew','coffee',['Съемная заварочная камера'],['Brüheinheit herausnehmbar','Removable brewing unit','Groupe café amovible','Unità di infusione estraibile','Bryggenhet uttagbar','Bryggeenhed udtagelig'],'presence'),
F('cf_desc','coffee',['Автоматическая программа удаления накипи и чистки'],['Art der Entkalkungsmethode','Descaling method','Programme de détartrage','Programma di decalcificazione','Avkalkningsprogram','Afkalkningsprogram'],'presence'),
F('cf_outlet','coffee',['Высота капучинатора (см)'],['Höhenverstellbarer Kaffeeauslauf','Height adjustable coffee outlet','Hauteur réglable de la sortie café','Altezza regolabile erogazione caffè'],'num'),
/* --- вакууматоры --- */
F('vc_vol','vacuum',['Объем (л)'],['Nettofassungsvermögen','Nutzinhalt','Volume utile','Nettovolym','Netto-inhoud','Capacità'],'num'),
F('vc_load','vacuum',['Максимальная загрузка до (кг)'],['Maximale Beladung','Capacity load (max)','Capacità di carico (max)','Kapacitet (max)'],'num'),
F('vc_levels','vacuum',['Степени вакуумации (максимально - 99%)'],['Vakuumierstufen','Number of vacuum levels','Niveaux de vide','Livelli di vuoto','Antal vakuumlägen','Vacuümniveaus'],'num'),
F('vc_external','vacuum',['Внешнее вакуумирование'],['Externes Vakuumieren','External vacuuming','Vide externe','Vuoto esterno','Extern vacuum','Uitwendig vacuüm'],'presence'),
F('vc_pumpdry','vacuum',['Программа сушки вакуумного насоса'],['Trocknungsprogramm für Vakuumpumpe','Pump drying program','Programme de séchage de la pompe','Programma asciugatura pompa'],'presence'),
F('vc_control','vacuum',['Сенсорное управление'],['Bedienelemente','Type of control','Système de commandes','Tipo di comandi'],'control'),
F('vc_pushpull','vacuum',['Система открывания нажатием (push / pull)'],['Griffart','Type handgreep','Typ av handtag','Tipo di maniglia'],'pushpull'),
F('vc_complect','vacuum',['В комплекте'],['Integriertes Zubehör','Included accessories','Accessoires inclus','Accessori inclusi'],'complect')
];
const SKIP_OURS = [/^гарантия/i, /^страна производства/i, /^способ подключения/i, /^тип прибора$/i, /^тип$/i, /^вид встраивания/i, /^ширина тумбы/i, /^частота/i, /^индикация включения/i, /^цифровая индикация/i, /^часы$/i, /^тип управления$/i, /^главный выключатель/i, /^экономия электроэнергии/i, /^функция паузы/i, /^число стекол/i, /^максимальная температура наружного/i, /^система охлаждения прибора/i, /^электронный контроль температуры/i, /^индикация фактической температуры/i, /^автоматическое защитное отключение/i, /^количество компрессоров/i, /^количество камер/i, /^контуров охлаждения/i, /^количество дверей/i, /^установка$/i, /^ручка$/i, /^регулировка температуры$/i, /^количество ящиков для овощей/i, /^особенность зоны свежести/i, /^объем замораживания/i, /^циркуляция воздуха/i, /^цвет панели управления/i, /^класс мытья/i, /^подводящий шланг/i, /^отводящий шланг/i, /^элементы управления$/i, /^электронные индикаторы/i, /^отсек для моющего средства/i, /^материал камеры$/i, /^система охлаждения$/i, /^из них /i, /^направляющие$/i, /^дополнительные принадлежности/i, /^изоляция отсека/i, /^съемный отсек/i, /^быстрый разогрев системы/i, /^подсветка кнопок$/i, /^индикация наличия воды/i, /^отображение на дисплее/i, /^регулировка/i, /^объём порции/i, /^эспрессо$/i, /^автоматический капучинатор/i, /^автоматическое ополаскивание/i, /^программа сушки$/i];
    /* ============================ ПАРСИНГ ============================ */
function domOf(html) { return new DOMParser().parseFromString(html, 'text/html'); }
function parseOurCard(doc) {
    const title = textOf(doc.querySelector('h1')) || clean(doc.title);
    const art = clean(doc.body.textContent).match(/Код товара[:\s]*(\d{5,})/);
    const wrap = doc.querySelector('.characteristics__wrap') || doc.body;
    wrap.querySelectorAll('.glossary-tooltip,svg,script,style').forEach(n => n.remove());
    const specs = {}, grouped = {};
    const rowVal = row => {
        const v = row.querySelector('.characteristics__property'); if (!v) return '';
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
    wrap.querySelectorAll('.characteristics__row').forEach(r => { if (!r.closest('.characteristics__block,.characteristics__header')) { const n = r.querySelector('.characteristics__name'); if (n) add(n.textContent, rowVal(r)); } });
    return { title, article: art ? art[1] : '', specs, grouped };
}
const LIST_RE = /programme|program|modes de cuisson|tipo di cottura|beheizungsarten|főzési|типове нагряване|tipuri de încălzire|τρόποι|verwarmingssystemen|tillagningsmetod|tilberedningsmetode|ovnsfunksjoner|heating types|zusätzliche|additional|tilläggsfunktioner|yderligere|tilleggsfunksjoner|lisätoiminnot|täiendavad|papildu|допълнителни|optiuni|επιπρόσθετες|autres options|fonctions complémentaires|extra funktioner|sicherheitsvorrichtungen|safety device|dispositif de sécurité|dispositivo di sicurezza|biztonsági|ασφάλεια|предпазно|list of warnings|warnmeldungen|avertissements|avvertenze|varningar|advarsler|varoitukset|hoiatuste|предупрежденията|avertizări|art der kochzonen|cooking zone flexibility|flessibilità|zone de cuisson flexible|főzőzóna|ευελιξία|heizarten|kuumutusviisid|sildīšanas|getränke|bebidas|boissons|bevande/i;
function parseOfficial(html, url, locale, lang) {
    const doc = domOf(html);
    const specs = {}, grouped = {}, hl = [];
    const add = (n, v, g) => {
        n = clean(n).replace(/:$/, ''); v = clean(v);
        if (!n || !v) return;
        if (!(n in specs)) specs[n] = v;
        if (g) { (grouped[g] = grouped[g] || {}); if (!(n in grouped[g])) grouped[g][n] = v; }
    };
    doc.querySelectorAll('[data-testid="technical-overview-item"]').forEach(it => add(textOf(it.querySelector(':scope > span')), textOf(it.querySelector(':scope > div')), 'Обзор'));
    doc.querySelectorAll('[data-testid="feature-list-headline"]').forEach(h => {
        const row = h.closest('div[data-testid^="item-"]') || h.parentElement;
        const v = row ? row.querySelector('[data-testid="feature-list-content"]') : null;
        let g = 'Прочее', a = h.parentElement;
        while (a && a !== doc.body) { const t = a.getAttribute && a.getAttribute('data-testid'); if (t && /^accordion-item-\d+$/.test(t)) break; a = a.parentElement; }
        if (a && a !== doc.body) { const b = a.querySelector('button[data-testid^="accordion-item-button"]'); g = textOf(b) || g; }
        add(textOf(h), textOf(v), g);
    });
    let prod = null;
    doc.querySelectorAll('script[type="application/ld+json"]').forEach(sc => {
        if (prod) return;
        let d; try { d = JSON.parse(sc.textContent); } catch (e) { return; }
        const walk = it => { if (!it || typeof it !== 'object') return null; const t = it['@type']; if (t === 'Product' || (Array.isArray(t) && t.includes('Product'))) return it; if (Array.isArray(it['@graph'])) for (const g of it['@graph']) { const r = walk(g); if (r) return r; } return null; };
        for (const it of (Array.isArray(d) ? d : [d])) { const r = walk(it); if (r) { prod = r; break; } }
    });
    let title = '', mpn = '';
    if (prod) { [].concat(prod.additionalProperty || []).forEach(p => { if (p) add(p.name, p.value, 'JSON-LD'); }); title = clean(prod.name); mpn = clean(prod.mpn); }
    if (!title) title = textOf(doc.querySelector('h1')) || clean(doc.title);
    doc.querySelectorAll('.bsh-feature-tile').forEach(b => { const a = clean(b.getAttribute('aria-label')); if (a && !hl.includes(a)) hl.push(a); });
    Object.keys(specs).forEach(k => { if (String(specs[k]).length > 160) { hl.push(k + ' ' + specs[k]); } });
    if (!Object.keys(specs).length) return null;
    const pool = [];
    Object.entries(specs).forEach(([k, v]) => {
        if (isYes(v)) pool.push(normName(k));
        if (LIST_RE.test(k) && !isYes(v) && !isNo(v) && !isNA(v)) String(v).split(/[,;]/).forEach(x => { const t = normName(x); if (t) pool.push(t); });
        if (String(v).length < 60 && !isNo(v) && !isNA(v)) pool.push(normName(v));
    });
    hl.forEach(t => pool.push(normName(t)));
    const dimsRaw = getBy(specs, DIMS) || getRe(specs, /abmessungen des gerätes|dimensions appareil|dimensioni \(axlxp\)|a készülék méretei|produktmått|produktmål|mitat \(kxlxs\)|размери на уреда|dimensiuni aparat|^dimensions$|^mål \(hxbxd\)$/i);
    const packRaw = getBy(specs, PACK);
    const niche = {
        h: [num1(getBy(specs, NICHE_H_MIN)), num1(getBy(specs, NICHE_H_MAX))],
        w: [num1(getBy(specs, NICHE_W_MIN)), num1(getBy(specs, NICHE_W_MAX))],
        d: [num1(getBy(specs, NICHE_D)), null]
    };
    return { locale, lang, url, title, mpn, specs, grouped, pool, hl, dims: dimsRaw ? nums(dimsRaw) : null, pack: packRaw ? nums(packRaw) : null, niche };
}
/* ============================ HTTP ============================ */
function gmFetch(url, ms) {
    ms = ms || FETCH_MS;
    return new Promise(res => {
        let done = false; const fin = v => { if (!done) { done = true; res(v); } };
        try {
            GM_xmlhttpRequest({ method: 'GET', url, timeout: ms, headers: { Accept: 'text/html,*/*;q=0.8' },
                onload: r => fin({ status: r.status, text: r.responseText || '', finalUrl: r.finalUrl || url }),
                onerror: () => fin({ status: 0, text: '' }), ontimeout: () => fin({ status: -1, text: '' }) });
        } catch (e) { fin({ status: 0, text: '' }); }
        setTimeout(() => fin({ status: -1, text: '' }), ms + 2000);
    });
}
const cGet = k => { try { const o = JSON.parse(GM_getValue('ncc_' + k, 'null')); if (!o) return null; if (Date.now() - o.t > CACHE_TTL) return null; return o.d; } catch (e) { return null; } };
const cSet = (k, d) => { try { GM_setValue('ncc_' + k, JSON.stringify({ t: Date.now(), d })); } catch (e) {} };
function officialUrls(locale, model) {
    const root = OFF + '/' + locale + '/';
    const paths = [];
    if (locale === 'de/de' && /^[VT]\d/.test(model)) {
        paths.push('mkt-product/kochfelder/induktions-kochfelder/');
        if (model.startsWith('V')) {
            paths.push('mkt-product/dunstabzugshauben/kochfeldabzuege/extractorhoodsworktopinstallationintegratedhobextractor/');
        }
    }
    paths.push('mkt-product/', 'product/');
    return paths.map(p => root + p + model);
}
function localeOrder() { return LOCALES; }
async function probeLocale(L, lang, model) {
    const locale = L.c + '/' + lang;
    const key = 'specs-v123:' + locale + ':' + model;
    const cached = cGet(key);
    if (cached) return cached;
    let why = '404';
    const urls = officialUrls(locale, model);
    const failed = [];
    async function read(url, proxy) {
        const r = await gmFetch(proxy ? proxy(url) : url, 9000);
        if (r.status === 404) return null;
        if (r.status !== 200) {
            why = r.status > 0 ? 'HTTP ' + r.status : r.status < 0 ? 'тайм-аут' : 'ошибка сети';
            if (!proxy && (r.status <= 0 || r.status >= 500)) failed.push(url);
            return null;
        }
        try {
            const final = new URL(proxy ? url : r.finalUrl || url);
            if (final.origin !== OFF || !/\/(?:mkt-product|product)\//.test(final.pathname)) {
                why = 'перенаправление вне карточки';
                return null;
            }
            const data = parseOfficial(r.text, final.href, locale, lang);
            if (!data) { why = 'нет доступных характеристик'; return null; }
            const title = (r.text.match(/<title\b[^>]*>([^<]*)/i) || [])[1] || '';
            const id = modelsFromTitle(title)[0] || modelsFromTitle(data.mpn)[0] || modelsFromTitle(data.title)[0];
            const pathId = final.pathname.split('/').filter(Boolean).pop().toUpperCase();
            if ((id && id !== model) || (validModel(pathId) && pathId !== model) || (!id && pathId !== model)) {
                why = 'другая модель';
                return null;
            }
            data.model = model;
            const result = { locale, tag: L.tag, lang, url: final.href, data, ok: true };
            cSet(key, result);
            return result;
        } catch (e) { why = 'ошибка чтения характеристик'; return null; }
    }
    for (const url of urls) {
        const result = await read(url);
        if (result) return result;
        if (why === 'HTTP 403' || why === 'HTTP 429' || why === 'тайм-аут') break;
    }
    if (useProxy && failed.length && !/^HTTP (403|429)$/.test(why)) {
        for (const proxy of PROXIES) {
            const result = await read(failed[0], proxy);
            if (result) return result;
        }
    }
    return { locale, tag: L.tag, ok: false, why };
}
function applyActive(src) { const v = src.variants[src.activeIndex]; src.found = !!v; src.data = v ? v.data : null; src.url = v ? v.url : ''; src.locale = v ? v.locale : ''; }
async function loadOfficial(model, onStep) {
    const order = localeOrder(), tasks = [];
    order.forEach(L => L.langs.forEach(lang => tasks.push([L, lang])));
    const variants = [], missing = [];
    const start = Date.now();
    let done = 0;
    while (done < tasks.length) {
        const width = probeAll ? BATCH : Math.min(BATCH, maxSrc - variants.length);
        if (width <= 0 || (!probeAll && done && Date.now() - start >= (variants.length ? 12000 : 45000))) break;
        const chunk = tasks.slice(done, done + width);
        if (onStep) onStep(model + ' → ' + chunk.map(([L, lang]) => L.c + '/' + lang).join(', '));
        const res = await Promise.all(chunk.map(([L, lang]) => probeLocale(L, lang, model)));
        res.forEach(r => (r.ok ? variants : missing).push(r));
        done += chunk.length;
        if (onStep) onStep(model + ' · локали ' + done + '/' + tasks.length + ' (найдено ' + variants.length + ')');
        await sleep(60);
    }
    const src = { model, variants, missing, activeIndex: 0, checked: done };
    applyActive(src);
    return src;
}
/* ============================ СРАВНЕНИЕ ============================ */
function ourMm(name, val) { const n = num1(val); if (n == null) return null; if (/\(см\)|,\s*см/i.test(name)) return n * 10; if (/\(м\)|,\s*м(?![а-яё])/i.test(name)) return n * 1000; return n; }
function expandZones(str) {
    const out = []; const re = /(\d+)\s*x\s*\(([^)]*)\)/g; let m;
    while ((m = re.exec(str))) { const c = Number(m[1]); const inner = nums(m[2]); for (let i = 0; i < c; i++) inner.forEach(v => out.push(v)); }
    if (!out.length) return nums(str);
    return out;
}
function expandPower(str) {
    const out = []; const re = /(\d+)\s*x\s*([\d.]+)(?:\s*\(([\d.]+)\))?/g; let m;
    while ((m = re.exec(str))) { const c = Number(m[1]); for (let i = 0; i < c; i++) out.push([Number(m[2]), m[3] ? Number(m[3]) : null]); }
    if (!out.length) { const single = String(str).match(/([\d.]+)\s*\(([\d.]+)\)/); if (single) out.push([Number(single[1]), Number(single[2])]); }
    return out;
}
function poolHas(pool, aliases) { return aliases.some(a => (pool || []).some(p => normName(p).includes(normName(a)))); }
function listParts(v) { return String(v || '').split(/[,;\n•]+/).map(clean).filter(Boolean); }
function listKey(v) { return normName(v).replace(/[®™]/g,'').normalize('NFD').replace(/\p{M}/gu,'').replace(/ß/g,'ss').replace(/[\s-]+/g,' ').trim(); }
const DRINK_MENU = ['Selection of beverages','Getränkeauswahl','Auswahl der Getränke','Sélection de boissons','Selezione di bevande','Valg af drikke','Val av drycker'];
const DRINK_MILK = ['List of milk-beverages that can be obtained with the press of one button without moving the cup','Liste der Milchgetränke, die mit dem Druck einer Taste ohne Bewegen der Tasse erhalten werden können'];
const DRINK_COUNT = ['Summe Getränke offline/online','Beverage variety amount','Nombre de boissons','Numero di bevande','Antal drycker','Antal drikkevarianter'];
const DRINK_GROUPS = [
 ['ристретто','ristretto'],['эспрессо','espresso','expresso'],
 ['эспрессо макиато','эспрессо маккиато','espresso macchiato'],
 ['кофе','coffee','small black coffee','large black coffee','caffe crema','caffe grande','кафе крема','kaffee','xl kaffee'],
 ['капучино','cappuccino'],['латте макиато','латте маккиато','latte macchiato'],
 ['кафе латте','каффе латте','caffe latte','cafe latte','caffè latte','latte'],
 ['кофе с молоком','white coffee','milk coffee','coffee with milk','milchkaffee','café au lait','café con leche','koffie verkeerd'],
 ['молочная пенка','молочная пена','milk foam','milk froth','milchschaum','geschäumte milch'],
 ['теплое молоко','тёплое молоко','warm milk','hot milk','warme milch'],
 ['горячая вода','hot water','heisswasser','heißwasser','heißes wasser'],
 ['американо','americano'],['флэт уайт','флет уайт','flat white'],['доппио','doppio'],
 ['кортадо','cortado','cafe cortado'],['колд брю','cold brew'],['cold brew macchiato','колд брю макиато']
].map(g=>g.map(listKey));
function drinkKey(v) { const t=listKey(v), i=DRINK_GROUPS.findIndex(g=>g.includes(t)); return i<0?t:'drink:'+i; }
function mkRec(f, oursVal, offVal, offDisplay, status, notes, explain) {
    return { id: f.id, name: f.namesOurs[0], ours: oursVal, off: offVal, offDisplay: offDisplay || String(offVal == null ? '' : offVal), offTr: trText(offDisplay || offVal || ''), status, notes: notes || [], explain: explain || '' };
}
function listCount(v) { return String(v).split(/[,;]/).map(clean).filter(x => x && x.length > 1).length; }
function climateSet(s) {
    const t = normName(s); const out = new Set();
    if (/\bsn\b|erweiterter|extended|élargi|esteso|utökad|udvidet|utvidet|pitkäkestoinen|laiendatud|удължена|extins|kiterjesztett/.test(t)) out.add('SN');
    if (/\bst\b|subtrop|subtro|субтроп|szubtró|υποτρο/.test(t)) out.add('ST');
    if (/\bt\b|tropic(?!al ext)|тропич|troopp|tropisk/.test(t) && !/subtrop|subtro|субтроп|szubtró|υποτρο/.test(t)) out.add('T');
    if (/\bn\b|gemäßigter|temperate|tempéré|temperato|tempererad|tempereret|temperert|lauhkea|paraskliima|умерена|mérsékelt/.test(t) && !/erweiterter|extended|élargi|esteso|utökad|udvidet|utvidet|pitkäkestoinen|laiendatud|удължена|extins|kiterjesztett/.test(t)) out.add('N');
    const m = t.toUpperCase().match(/\b(SN|N|ST|T)\b/g); if (m) m.forEach(x => out.add(x));
    return [...out];
}
function compareOne(f, oursVal, off, ctx) {
    if (oursVal == null || oursVal === '') return null;
    const specs = off ? off.specs : {};
    let offVal = f.namesOff.length ? getBy(specs, f.namesOff) : null;
    let offDisplay = offVal == null ? '' : String(offVal);
    const na = normName(oursVal), k = f.kind;
    const only = () => mkRec(f, oursVal, offVal || '', offVal || '—', 'only_ours', [], 'на оф. сайте поле не публикуется');
    if (k === 'onlyOurs') return only();
    if (!off) return mkRec(f, oursVal, '', '—', 'only_ours', [], 'нет данных для сверки с NEFF');
    if (k === 'dimH' || k === 'dimW' || k === 'dimD') {
        if (off.dims && off.dims.length >= 3) {
            const i = k === 'dimH' ? 0 : k === 'dimW' ? 1 : 2;
            const cm = off.dims[i] / 10, our = num1(oursVal);
            return mkRec(f, oursVal, cm, off.dims.join('×') + ' мм → ' + cm + ' см', Math.abs(our - cm) <= 0.35 ? 'ok' : 'diff', [], 'оф. ' + off.dims.join('×') + ' мм; у нас ' + our + ' см');
        }
        if (k === 'dimW' && offVal != null) { const o = num1(offVal), u = num1(oursVal); return mkRec(f, oursVal, offVal, offVal, Math.abs(u - o) <= 1.5 ? 'ok' : 'diff', [], 'оф. ширина класса ' + o + ' см, у нас ' + u + ' см'); }
        return only();
    }
    if (k === 'dims') {
        if (!off.dims || off.dims.length < 3) return only();
        const cm = off.dims.map(v => v / 10), our = nums(oursVal);
        const ok = our.length >= 3 && Math.abs(our[0] - cm[0]) <= .35 && Math.abs(our[1] - cm[1]) <= .35 && Math.abs(our[2] - cm[2]) <= .35;
        return mkRec(f, oursVal, cm.join('×'), off.dims.join('×') + ' мм → ' + cm.join('×') + ' см', ok ? 'ok' : 'diff', [], 'оф. ' + off.dims.join('×') + ' мм');
    }
    if (k === 'dimHoodH') {
        const hmin = num1(getRe(specs, /gerätehöhe abluft min|appliance height exhaust air min|hauteur minimum de l'appareil|altezza minima canna|apparat höjd utblås luft min|app\. højde udsugning min|min\. høyde|asennuskorkeus min|höjd min/i));
        const hmax = num1(getRe(specs, /geraetehöhe abluft max|appliance height exhaust air max|altezza massima canna|apparat höjd utblås luft max|app\. højde udsugning maks|maks\. høyde/i));
        const base = num1(offVal);
        const our = nums(oursVal);
        const lo = hmin != null ? hmin / 10 : (base != null ? base / 10 : null);
        const hi = hmax != null ? hmax / 10 : lo;
        if (lo == null) return only();
        const ok = our.every(v => v >= lo - 1 && v <= hi + 1) && (our.length === 1 || hi > lo);
        return mkRec(f, oursVal, lo + '–' + hi, lo + '–' + hi + ' см', ok ? 'ok' : 'diff', [], 'оф. высота ' + lo + '–' + hi + ' см (с трубой)');
    }
    if (k === 'mmcm') { if (offVal == null) return only(); const o = num1(offVal), u = ourMm(f.namesOurs[0], oursVal); return mkRec(f, oursVal, offVal, offVal, u != null && o != null && Math.abs(u - o) <= 1.5 ? 'ok' : 'diff', [], 'у нас ' + u + ' мм, оф. ' + o + ' мм'); }
    if (k === 'pack') { if (!off.pack) return only(); const our = nums(oursVal).map(v => v < 200 ? v * 10 : v); const ok = our.length >= 3 && setEq(our.slice(0, 3), off.pack.slice(0, 3), 8); return mkRec(f, oursVal, off.pack.join('×'), off.pack.join('×') + ' мм', ok ? 'ok' : 'diff', [], 'оф. упаковка ' + off.pack.join('×') + ' мм'); }
    if (k === 'nicheMinMax') {
        const n = off.niche, our = nums(oursVal);
        const offArr = [].concat(n.h.filter(x => x != null), n.w.filter(x => x != null), n.d.filter(x => x != null)).map(v => v / 10);
        if (!offArr.length) return only();
        const ok = our.every(v => offArr.some(o => Math.abs(o - v) <= 0.6));
        return mkRec(f, oursVal, offArr.join(' / '), 'ниша: В ' + (n.h[0] || '?') + '–' + (n.h[1] || '?') + ', Ш ' + (n.w[0] || '?') + '–' + (n.w[1] || '?') + ', Г ' + (n.d[0] || '?') + ' мм', ok ? 'ok' : 'diff', [], 'оф. ниша в мм → ' + offArr.join(' / ') + ' см');
    }
    if (k === 'niche') { if (offVal == null) return only(); const offN = nums(offVal).map(v => v >= 100 ? v / 10 : v), our = nums(oursVal); const ok = our.every(v => offN.some(o => Math.abs(o - v) <= 1.2)); return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф. ниша → ' + offN.join(' / ') + ' см'); }
    if (k === 'hoodNiche') {
        const w = num1(getBy(specs, NICHE_W_MAX)) || num1(getBy(specs, NICHE_W_MIN)), d = num1(getBy(specs, NICHE_D));
        const our = nums(oursVal); if (w == null && d == null) return only();
        const offArr = [w, d].filter(x => x != null).map(v => v / 10);
        const ok = our.every(v => offArr.some(o => Math.abs(o - v) <= 1.2));
        return mkRec(f, oursVal, offArr.join(' / '), 'ниша Ш ' + (w ? w / 10 : '?') + ', Г ' + (d ? d / 10 : '?') + ' см', ok ? 'ok' : 'diff', [], 'оф. ниша в мм → см');
    }
    if (k === 'powerW' || k === 'powerKW') {
        if (offVal == null) return only();
        const o = num1(offVal), u = k === 'powerKW' ? num1(oursVal) * 1000 : num1(oursVal);
        return mkRec(f, oursVal, offVal, offVal, Math.abs(u - o) <= Math.max(15, o * .012) ? 'ok' : 'diff', [], 'у нас ' + u + ' Вт, оф. ' + o + ' Вт');
    }
    if (k === 'cordM' || k === 'cordCm') { if (offVal == null) return only(); const o = num1(offVal), u = k === 'cordM' ? num1(oursVal) * 100 : num1(oursVal); return mkRec(f, oursVal, offVal, offVal, Math.abs(u - o) <= 3 ? 'ok' : 'diff', [], 'у нас ' + u + ' см, оф. ' + o + ' см'); }
    if (k === 'range') {
        if (offVal == null) return only();
        const a = nums(oursVal), b = nums(offVal);
        if (!a.length || !b.length) return only();
        const ok = setEq(a, b, .5) || (a.length === 1 && b.length >= 2 && a[0] >= b[0] && a[0] <= b[b.length - 1]) || (b.length === 1 && a.length >= 2 && b[0] >= a[0] && b[0] <= a[a.length - 1]);
        return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'у нас ' + a.join('–') + ', оф. ' + b.join('–'));
    }
    if (k === 'energy') {
        if (offVal == null) return only();
        const a = (clean(oursVal).match(/[A-G]\+{0,3}/) || [''])[0], b = (clean(offVal).match(/[A-G]\+{0,3}/) || [''])[0];
        const st = a === b ? 'ok' : (a.replace(/\+/g, '') === b.replace(/\+/g, '') ? 'partial' : 'diff');
        return mkRec(f, oursVal, offVal, offVal, st, [], 'у нас класс ' + a + ', оф. ' + b + (/старое обозначение/i.test(oursVal) ? ' (у нас указана и старая шкала)' : ''));
    }
    if (k === 'color') {
        if (offVal == null || isNA(offVal)) return mkRec(f, oursVal, offVal || '', offVal || '—', 'only_ours', [], 'оф. цвет не указан (встраиваемая техника / панель furniture)');
        const map = [[/schwarz|black|noir|nero|zwart|svart|sort|fekete|μαύρο|черен|negru|must|melns/, 'черный'], [/weiß|weiss|white|blanc|bianco|wit|vit|hvid|hvit|valkoinen|fehér|бял|alb|balts/, 'белый'], [/edelstahl|stainless|inox|acciaio|roestvrij|rostfri|rustfri|ruostumaton|roostevaba|nerūsē|неръждаем|nemesacél|ανοξείδωτο/, 'нержавеющая сталь'], [/graphit|grafit|grafit|anthracite|grau|grey|gray|gris|grigio|grijs|grå|szürke|сив|gri|pelēks/, 'серый']];
        const oc = (/черн/.test(na) ? 'черный' : /бел/.test(na) ? 'белый' : /нерж|стал/.test(na) ? 'нержавеющая сталь' : /сер|графит/.test(na) ? 'серый' : /флекс|flex/.test(na) ? 'flex' : na);
        let fc = normName(offVal); map.forEach(([re, to]) => { if (re.test(fc)) fc = to; });
        if (/flex design/.test(normName(offVal)) && oc === 'flex') return mkRec(f, oursVal, offVal, offVal, 'ok', [], 'обе стороны: Flex Design (выбор цвета)');
        return mkRec(f, oursVal, offVal, offVal, oc === fc ? 'ok' : 'diff', [], 'у нас «' + oc + '», оф. «' + fc + '»');
    }
    if (k === 'presence' || k === 'motor' || k === 'lamp' || k === 'grease' || k === 'freshsafe' || k === 'defrost' || k === 'nofrost' || k === 'iceTray' || k === 'probe' || k === 'steam' || k === 'grinder') {
        if (offVal == null || isNA(offVal)) {
            if (k === 'iceTray') { const has = poolHas(off.pool, ['eiswürfelschale', 'ice cube tray', 'bac à glaçons', 'vaschetta cubetti', 'istärningsfack', 'isterningsbakke', 'isterningsbrett', 'jääpalalokero', 'jääkuubikute', 'форми за лед', 'cuburi gheaţă']); return mkRec(f, oursVal, has ? 'есть в комплекте' : '—', has ? 'есть в комплекте' : '—', isYes(oursVal) === has ? 'ok' : 'diff', [], 'по комплектации оф.'); }
            return only();
        }
        let has;
        if (k === 'motor') has = isYes(offVal) || /drive|silenc|silent/i.test(offVal);
        else if (k === 'lamp') has = /led|lcd|lamp/i.test(offVal);
        else if (k === 'grease') has = /waschbar|washable|lavabile|lavable|tvättbar|vaskbar|uitwasbaar|металл|metall|steel|acciaio|inox|stål/i.test(offVal);
        else if (k === 'freshsafe') has = /fresh|frische|fraîcheur|freschezza|fräsch|frisk|fersk|tuore|värske|свежест|prospețime/i.test(offVal);
        else if (k === 'defrost' || k === 'nofrost') has = /no frost|nofrost|automat|auto|no-frost/i.test(offVal);
        else if (k === 'probe') has = /thermometer|sonda|sonde|maghőmérő|мясо|meat|bratenthermometer|maghőmérő|sondă/i.test(offVal);
        else if (k === 'steam') has = /dampf|steam|vapeur|vapore|gőz|пара|abur|ατμ|ång|damp|höyry|auru|tvaika/i.test(offVal);
        else if (k === 'grinder') has = /keram|ceram|ceramic|керам/i.test(offVal);
        else has = isYes(offVal) || (!isNo(offVal) && !isNA(offVal));
        const oy = isYes(oursVal) || (!isNo(oursVal) && !/нет/i.test(na));
        return mkRec(f, oursVal, offVal, offVal, oy === has ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'safetyChild' || k === 'safetyShutdown') {
        if (offVal == null || isNA(offVal)) return only();
        const has = k === 'safetyChild' ? /kind|child|enfant|bambini|gyermek|παιδ|деца|copii|barn|laps|bērn|kinder/i.test(offVal) : /abschaltung|shut off|spegnimento|inactiv|arrêt|kikapcsol|изключване|oprire|avstängning|afbrydelse|katkestus|izslēg/i.test(offVal);
        return mkRec(f, oursVal, offVal, offVal, isYes(oursVal) === has ? 'ok' : 'diff', ['сверено по списку защит оф.'], 'оф.: ' + trText(offVal));
    }
    if (k === 'strictPresence') {
        if (offVal == null || isNA(offVal) || (!isYes(offVal) && !isNo(offVal))) return only();
        if (!isYes(oursVal) && !isNo(oursVal)) return only();
        return mkRec(f,oursVal,offVal,offVal,isYes(oursVal)===isYes(offVal)?'ok':'diff',[],'оф.: '+trText(offVal));
    }
    if (k === 'pool') {
        // For actual heating modes and Home Connect options use their labelled list,
        // not unrelated marketing text or a similarly named mode.
        if (f.id.startsWith('m_') || ['dp_hygiene','dp_silence'].includes(f.id)) {
            if (offVal == null || isNA(offVal)) return only();
            const values = listParts(offVal), keys = values.map(listKey);
            const aliases = (f.pool || []).map(listKey);
            const has = keys.some(x => aliases.includes(x));
            const oy = !isNo(oursVal);
            const evidence = values.filter(x=>aliases.includes(listKey(x)));
            // Silence on Demand confirms the remote feature but not a claimed wash temperature.
            const temp = f.id === 'dp_silence' && /\d+\s*°/.test(oursVal) && has && !/\d+\s*°/.test(evidence.join(' '));
            return mkRec(f,oursVal,offVal,offVal,oy===has?(temp?'partial':'ok'):'diff',
                temp?['Название подтверждено, температура не указана в списке Home Connect']:[],
                has?'оф. подтверждено: '+evidence.join(', '):'оф. в явном списке не найдено');
        }
        const has = poolHas(off.pool, f.pool || []);
        const oy = isYes(oursVal) || (!isNo(oursVal) && !/нет/i.test(na));
        return mkRec(f, oursVal, has ? 'есть в списке оф.' : 'нет в списке оф.', has ? 'есть в списке оф.' : 'нет в списке оф.', oy === has ? 'ok' : 'diff', ['по списку режимов/опций оф.'], '');
    }
    if (k === 'count') { if (offVal == null) return only(); const c = listCount(offVal), u = num1(oursVal); return mkRec(f, oursVal, offVal, offVal + ' → ' + c + ' шт', u === c ? 'ok' : 'diff', [], 'оф. список: ' + c + ' шт; у нас ' + u); }
    if (k === 'tempCount') { if (offVal == null) return only(); const t = [...new Set((String(offVal).match(/\d{2}\s*°/g) || []).map(x => parseInt(x)))]; const u = num1(oursVal); return mkRec(f, oursVal, offVal, 'температуры: ' + t.join(', '), u === t.length ? 'ok' : 'partial', [], 'оф. температуры: ' + t.join(', ') + ' (' + t.length + '); у нас ' + u); }
    if (k === 'modesCount') { if (offVal == null) return only(); const u = num1(oursVal), o = num1(offVal); const lst = getBy(specs, MODES); const lc = lst ? listCount(lst) : null; const ok = u === o || (lc != null && u === lc); return mkRec(f, oursVal, offVal, offVal + (lc ? ' (список: ' + lc + ')' : ''), ok ? 'ok' : 'diff', [], 'оф. счётчик ' + o + (lc ? ', список ' + lc : '') + '; у нас ' + u); }
    if (k === 'modesFromList') { const lst = getBy(specs, MODES); if (!lst) return only(); const c = listCount(lst), u = num1(oursVal); return mkRec(f, oursVal, lst, lst + ' → ' + c + ' шт', u === c ? 'ok' : (Math.abs(u - c) <= 1 ? 'partial' : 'diff'), ['оф. счётчик режимов ненадёжен — считаем по списку'], 'оф. список: ' + c + ' режимов; у нас ' + u); }
    if (k === 'zsize') {
        if (offVal == null) return only();
        const offS = expandZones(offVal), our = nums(oursVal);
        ctx.zs = ctx.zs || {}; const key = f.id;
        ctx.zs[key] = ctx.zs[key] || { off: offS.slice(), used: [] };
        const ok = our.every(v => { const i = ctx.zs[key].off.findIndex((o, j) => !ctx.zs[key].used[j] && Math.abs(o - v) <= 0.7); if (i >= 0) { ctx.zs[key].used[i] = true; return true; } return false; });
        return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'diff', ['оф. размеры зон: ' + offS.join(', ') + ' см'], 'оф. ' + offVal);
    }
    if (k === 'zpower') {
        if (offVal == null) return only();
        const offP = expandPower(offVal), our = nums(oursVal);
        const ok = our.every(v => offP.some(p => p.some(x => x != null && Math.abs(x - v) <= .08)));
        return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'diff', ['оф. мощности: ' + offP.map(p => p.filter(x => x != null).join('/')).join(', ') + ' кВт'], 'оф. ' + offVal);
    }
    if (k === 'mwlist') {
        if (offVal == null) return only();
        const offL = nums(offVal), our = nums(oursVal), boost = /boost/i.test(offVal);
        const ok = setEq(our, offL, 1) || (boost && Math.max(...our) >= Math.max(...offL));
        return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'partial', boost ? ['оф. вместо макс. ступени указывает boost'] : [], 'оф. ступени: ' + offL.join(', ') + ' Вт');
    }
    if (k === 'mwtech') {
        const inv = poolHas(off.pool, ['inverter', 'innowave', 'инвертор']), turn = poolHas(off.pool, ['plateau tournant', 'piatto girevole', 'suport rotativ', 'въртяща се чиния', 'turntable', 'drehteller']);
        const our = /инвертор|inno/i.test(na) ? 'inv' : /тарелк|вращающ/i.test(na) ? 'turn' : na;
        const offT = inv ? 'inv' : turn ? 'turn' : '—';
        if (offT === '—') return only();
        return mkRec(f, oursVal, offT, offT === 'inv' ? 'инверторная технология' : 'вращающаяся тарелка', our === offT ? 'ok' : 'diff', [], 'по описанию/комплектации оф.');
    }
    if (k === 'hobtype') {
        if (offVal == null) return only();
        const ind = /induk|induc|induct|indukci/i.test(offVal), hood = /hood|abzug|hotte|cappa|elszív|ασπиратор|вытяж/i.test(offVal);
        const our = /индук/.test(na) ? 'ind' : /электр|керам|hi-light/.test(na) ? 'elec' : /газ/.test(na) ? 'gas' : na;
        const offT = ind ? 'ind' : /elektro|electric|vitro|keram|üvegkerám|ηλεκτρ|стъклокерам|hi-light|glass/i.test(offVal) ? 'elec' : 'gas';
        const ok = our === offT;
        return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'diff', hood ? ['оф. модель со встроенной вытяжкой'] : [], 'оф.: ' + trText(offVal));
    }
    if (k === 'material') {
        if (offVal == null || isNA(offVal)) return only();
        const glass = /glaskeramik|glas|ceram|keram|üveg|υαλο|стъкло|stikla|keramiik|vitro/i.test(offVal);
        const steel = /edelstahl|stainless|inox|acciaio|roestvrij|rostfri|rustfri|ruostumaton|roostevaba|nerūsē|неръждаем|nemesacél|ανοξ|stal/i.test(offVal);
        const plastic = /plast|plastic|polinox|muovi|plastmasa|műanyag/i.test(offVal);
        const our = /стекло|керам/.test(na) ? 'glass' : /нерж|стал/.test(na) ? 'steel' : /пластик/.test(na) ? 'plastic' : na;
        const offT = glass ? 'glass' : steel ? (plastic ? 'steel+plastic' : 'steel') : plastic ? 'plastic' : normName(offVal);
        const ok = our === offT || (our === 'steel' && offT === 'steel+plastic') || (our === 'steel+plastic' && offT === 'steel');
        return mkRec(f, oursVal, offVal, offVal, ok ? (our === offT ? 'ok' : 'partial') : 'diff', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'frame' || k === 'hobinstall') {
        if (offVal == null) return only();
        const flush = /flächenbündig|flush|filo|encastrement à filo|süllyesztett|υποκαθήμενη|вровень/i.test(offVal);
        const bevel = /facet|schlif|bevel|фаск/i.test(offVal);
        const frame = /rahmen|frame|cadre|cornice|keret|πλαίσιο|ramk|moldura/i.test(offVal);
        const design = /design|décor|decor|prémium|premium/i.test(offVal);
        if (k === 'hobinstall') {
            const our = /уровень|вровень|flush/.test(na) ? 'flush' : 'over';
            return mkRec(f, oursVal, offVal, offVal, (our === 'flush') === flush ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal) + (flush ? ' (вровень)' : ' (над столешницей)'));
        }
        const our = /без рамки|frameless/.test(na) ? 'none' : /фаск|скошен/.test(na) ? 'bevel' : /flex|планк/.test(na) ? 'flex' : /рамка/.test(na) ? 'frame' : na;
        const offT = flush ? 'none' : bevel ? 'bevel' : frame ? (design ? 'design' : 'frame') : normName(offVal);
        const ok = our === offT || (our === 'frame' && (offT === 'design' || offT === 'frame')) || (our === 'flex' && design);
        return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'partial', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'flexdesign') {
        if (offVal == null) return only();
        const has = isYes(offVal) || /ja \(|oui \(|si \(|да \(|igen|flex/i.test(offVal);
        const our = /flex/i.test(na);
        return mkRec(f, oursVal, offVal, offVal, our === has ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'twistRemovable') {
        if (offVal == null || isNA(offVal)) return only();
        const t = normName(offVal);
        const hasTwist = /twist\s*pad|twistpad/.test(t);
        const touchOnly = !hasTwist && /touch|slider|senzor|dotyk|beröring|touchcontrol/.test(t);
        if (!hasTwist && !touchOnly && !isNo(offVal)) return only();
        const ourHas = isYes(oursVal) || /twist\s*pad|twistpad|поворотн/.test(na);
        if (!ourHas && !isNo(oursVal)) return only();
        const differsFlex = hasTwist && ourHas && /flex/.test(na) && !/flex/.test(t);
        return mkRec(f, oursVal, offVal, offVal, ourHas === hasTwist ? (differsFlex ? 'partial' : 'ok') : 'diff', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'twistpad' || k === 'control' || k === 'display') {
        if (offVal == null || isNA(offVal)) return only();
        const t = normName(offVal);
        if (k === 'twistpad') {
            const flex = /flex/.test(t), twist = /twist/.test(t), touch = /touch|slider|senzor|dotyk|beröring|touchcontrol/.test(t);
            const our = /flex/.test(na) ? 'flex' : /twist|поворот/.test(na) ? 'twist' : /сенсор|touch/.test(na) ? 'touch' : na;
            const offT = flex ? 'flex' : twist ? 'twist' : touch ? 'touch' : t;
            const ok = our === offT || (our === 'twist' && offT === 'flex') || (our === 'flex' && offT === 'twist');
            return mkRec(f, oursVal, offVal, offVal, ok ? (our === offT ? 'ok' : 'partial') : 'diff', [], 'оф.: ' + trText(offVal));
        }
        if (k === 'display') {
            const tft = /tft|тфт|full touch tft/.test(t), lcd = /lcd|flüssigkristall/.test(t), led = /\bled\b/.test(t);
            const our = /tft|тфт/.test(na) ? 'tft' : /lcd|жк|жидкокрист/.test(na) ? 'lcd' : /led|светодиод/.test(na) ? 'led' : (isYes(oursVal) ? 'any' : na);
            const offT = tft ? 'tft' : lcd ? 'lcd' : led ? 'led' : 'any';
            const ok = our === 'any' ? (tft || lcd || led) : our === offT || (our === 'lcd' && tft);
            return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
        }
        const touch = /touch|slider|beröring|controllo touch|touchcontrol|senzor|érintő|αφής|dohov|pieskārien|sensor/i.test(t);
        const knob = /dreh|knob|rotat|manopola|vrid|dreje|pöör|rotаци|повор| forgiveness/i.test(t);
        const our = /сенсор|touch|электрон/.test(na) ? 'touch' : /поворот|кнопк|механ/.test(na) ? 'knob' : na;
        const offT = touch ? 'touch' : knob ? 'knob' : t;
        const ok = our === offT || (our === 'touch' && knob) || (our === 'knob' && /button|bouton|tasto|gomb|кнопк/i.test(t));
        return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'boost') { if (offVal == null || isNA(offVal)) return only(); const has = !isNo(offVal) && /alle|all|toutes|tutte|minden|всички|toate|όλες|vor|rechts|front|destra|droite|jobb|εμπρός|zone|zóna|zon/i.test(offVal); return mkRec(f, oursVal, offVal, offVal, isYes(oursVal) === has ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
    if (k === 'fry') { if (offVal == null || isNA(offVal)) return only(); const has = /bratsensor|frying|perfectfry|sütőszenzor|capteur|sensore|sensor|αισθητήρα|sütő|fry/i.test(offVal) && !isNo(offVal); const our = !/нет/i.test(na); return mkRec(f, oursVal, offVal, offVal, our === has ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
    if (k === 'timer') {
        if (offVal == null || isNA(offVal)) return only();
        const t = normName(offVal);
        const parts = [['с отключением', /ausschalter|off switch|spegniment|arrêt|kikapcsol|διακόπτης απενεργοποίησης|afbryder|avstängning|väljalülit|izslēdz|изключв|oprire/], ['обратного отсчета', /count-?down|countdown|odlicz|minuterie|compte à rebours|倒计时|visszaszáml|αντίστροφης|nedtælling|nedtell|ajastus|atpakaļ|обратно|numărătoare inversă/], ['прямого отсчета', /count-?up|countup|növekvő|μέτρησης|opad|ülespoole|augšup|нарастващ/], ['без отключения', /signal|sound|suono|signal sonore|hangjelzés|ηχητικό|lyd|ääni|heli|сигнал/]];
        const our = parts.filter(([ru]) => na.includes(ru)).map(([ru]) => ru);
        const offHas = parts.filter(([, re]) => re.test(t)).map(([ru]) => ru);
        const missing = our.filter(x => !offHas.includes(x));
        const st = !our.length ? (isNo(offVal) ? 'diff' : 'ok') : missing.length === 0 ? 'ok' : (missing.length < our.length ? 'partial' : 'diff');
        return mkRec(f, oursVal, offVal, offVal, st, missing.length ? ['оф. не подтверждает: ' + missing.join(', ')] : [], 'оф.: ' + trText(offVal));
    }
    if (k === 'flex' || k === 'zonekinds') {
        if (offVal == null || isNA(offVal)) return only();
        const t = normName(offVal);
        if (k === 'flex') {
            const has = !isNo(offVal) && !/\b(?:nicht|no|without|non)\s+(?:flex|flexi)/i.test(t) && /flex|flexi|flexib|ευελιξ|flexibel|joustav|paindlik|elastīg/i.test(t);
            const our = !/нет/i.test(na);
            const ourN = num1(oursVal), offN = (t.match(/(\d+)\s*(?:erweiterbare\s+|expandable\s+)?(flex|zone|zóna|flexi)/) || [])[1];
            const st = our === has ? (ourN && offN && ourN !== Number(offN) ? 'partial' : 'ok') : 'diff';
            return mkRec(f, oursVal, offVal, offVal, st, [], 'оф.: ' + trText(offVal));
        }
        const dual = /zweikreis|double|doppio|dual|kétkörös|διπλή|двуконтур|doublu|kaksitasoinen|divkārš/i.test(t);
        const roast = /bräter|roasting|arrosto|rotissage|sütő zóna|ψησίματος|утятниц|rost|cepša|paist/i.test(t);
        const ourDual = /двухконтур|двуконтур/.test(na), ourRoast = /овальн|утятниц|bräter/.test(na);
        if (isNo(oursVal)) return mkRec(f,oursVal,offVal,offVal,dual||roast?'diff':'ok',[],'оф.: '+trText(offVal));
        const expected = [ourDual && 'dual',ourRoast && 'roast'].filter(Boolean);
        if (!expected.length) return mkRec(f,oursVal,offVal,offVal,dual||roast?'ok':'diff',[],'оф.: '+trText(offVal));
        const kinds = [
            {present:dual, ours:ourDual, pattern:/zweikreis|double|doppio|dual|kétkörös|διπλή|двуконтур|doublu|kaksitasoinen|divkārš/i, our:/двухконтур|двуконтур/i},
            {present:roast, ours:ourRoast, pattern:/bräter|roasting|arrosto|rotissage|sütő zóna|ψησίματος|утятниц|rost|cepša|paist/i, our:/овальн|утятниц|bräter/i}
        ];
        let matched=0;
        for (const t of kinds.filter(t=>t.ours)) {
            const count=(v,re)=>listParts(v).filter(p=>re.test(p)).reduce((n,p)=>n+(Number((p.match(/^\s*(\d+)\s*(?:x|×|х)?\s*/)||[])[1])||1),0);
            if (t.present && count(oursVal,t.our)===count(offVal,t.pattern)) matched++;
        }
        const st=matched===expected.length?'ok':matched?'partial':'diff';
        return mkRec(f,oursVal,offVal,offVal,st,['сверено отдельно по типам и количеству зон'],'оф.: '+trText(offVal));
    }
    if (k === 'phases') { if (offVal == null) return only(); const o = nums(offVal), u = num1(oursVal); const ok = o.includes(u); return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф. фазы: ' + o.join('/')); }
    if (k === 'plug') {
        if (offVal == null || isNA(offVal)) return only();
        const no = /ohne stecker|no plug|sans fiche|senza spina|nincs csatlakozó|χωρίς πρίζα|bez wtyczki|fără|без щепсел|nav kontaktnes|ilman pistoke|pistikuta|bez spraudņa/i.test(offVal);
        const ourNo = /без вилки/i.test(na), ourYes = /есть/i.test(na);
        const st = ourNo ? (no ? 'ok' : 'diff') : ourYes ? 'ok' : 'diff';
        return mkRec(f, oursVal, offVal, offVal, st, [], 'оф.: ' + trText(offVal));
    }
    if (k === 'hoodtype') {
        if (offVal == null) return only();
        const t = normName(offVal);
        const wall = /wand|wall|mural|parete|vägg|væg|seinä|seinään|fal|стена|perete|τοίχ/i.test(t);
        const built = /integrier|built|encastr|incasso|inbouw|inbygg|indbyg|integrert|kaluste|integreer|iebūvē|вград|incorpor|εντοιχ/i.test(t);
        const our = /наклон/.test(na) ? 'inclined' : /настен/.test(na) ? 'wall' : /столешниц|встраиваем/.test(na) ? 'built' : na;
        const offT = wall ? 'wall' : built ? 'built' : t;
        const ok = (our === 'inclined' && wall) || our === offT;
        return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'airmode') {
        if (offVal == null) return only();
        const t = normName(offVal);
        const ex = /abluft|exhaust|évacuation|espulsione|evakuering|aftræk|utblås|poisto|väljajuhe|izplūde|отвод|evacuare|εξαγωγή|luchtuitlaat/i.test(t);
        const rec = /umluf|recirc|recyclage|ricircolo|kolfilter|recirkulation|recirk|kierrätys|ringlus|recirkul|рециркул|recirculare|ανακυκλ|recirculatie/i.test(t);
        const conv = /convertible|convertibile|kombi|both|både|sia|mõlemad|abus|и двете|ambele/i.test(t);
        const ourEx = /отвод/.test(na), ourRec = /рециркул/.test(na);
        const ok = (ourEx && (ex || conv)) && (ourRec && (rec || conv)) || (ourEx === ex && ourRec === rec);
        return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'speeds' || k === 'intensiveCount') {
        if (offVal == null) return only();
        const n = nums(offVal), u = num1(oursVal);
        const base = n[0], intens = n.length > 1 ? n[1] : 0;
        const val = k === 'speeds' ? base : intens;
        return mkRec(f, oursVal, offVal, offVal + ' → ' + (k === 'speeds' ? 'основных ' + base : 'интенсивных ' + intens), u === val ? 'ok' : 'diff', [], 'оф.: ' + (k === 'speeds' ? 'основных ступеней ' : 'интенсивных ') + val + '; у нас ' + u);
    }
    if (k === 'hoodNoise') {
        const normal = num1(getRe(specs, /^geräusch$|^noise level$|^niveau sonore$|^livello sonoro$|^ljudnivå, dB$|^lydniveau$|^lydutslipp$|^äänitaso$|müra tase|trokšņa emisijas|шумови емисии|emisiile acustice/i)) || num1(getRe(specs, /lautstärke bei max|sound power at max|puissance acoustique à vitesse max|potenza sonora alla velocità max|ljudeffekt vid högsta|lydniveau ved udsugning \(højeste/i));
        const intens = num1(getRe(specs, /intensivstufe \(umluft\)|boost \(recirculation\)|recyclage.*boost|ricircolo.*boost|intensivläge|boost \(recirkulation\)|recirkulation\).*boost|powerboost \(recirculatie\)/i)) || num1(getRe(specs, /intensivstufe|boost|intensive|intensiv/i));
        const our = nums(oursVal);
        if (normal == null) return only();
        const offArr = [normal, intens].filter(x => x != null);
        let ok, ex;
        if (our.length >= 2) { ok = Math.abs(our[0] - normal) <= 1.5 && (intens == null || Math.abs(our[1] - intens) <= 2.5); ex = 'оф. норм. ' + normal + ' дБ, интенсив ' + (intens == null ? '?' : intens) + ' дБ; у нас ' + our.join('–'); }
        else { ok = offArr.some(o => Math.abs(o - our[0]) <= 1.5); ex = 'оф. ' + offArr.join(' / ') + ' дБ; у нас ' + our[0]; }
        return mkRec(f, oursVal, offArr.join(' / '), offArr.join(' / ') + ' дБ', ok ? 'ok' : 'diff', [], ex);
    }
    if (k === 'install') {
        if (offVal == null) return only();
        const full = /vollintegriert|fully integrated|tout intégrable|completamente|fuldintegreret|fullt integrert|kalustepeitteinen|täisintegreeritav|pilnībā integrēts|изцяло вградена|complet integrabil|πλήρως|volledig/i.test(offVal);
        const our = /закрыт|полновстраив|полноразмер/.test(na) ? 'full' : /открыт/.test(na) ? 'semi' : na;
        return mkRec(f, oursVal, offVal, offVal, our === 'full' ? (full ? 'ok' : 'partial') : 'partial', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'drytype' || k === 'opendry') {
        if (offVal == null) return only();
        const t = normName(offVal);
        const zeo = /zeolith|zeolit|zeolīt|zeoliit|ζεόλιθ|зеолит/i.test(t), heat = /wärmetauscher|varmeveksler|värmeväxlare|lämmönvaihdin|soojusvaheti|siltummainis|топлообменник|schimbător|echangeur|heat exchanger|εναλλάκτη/i.test(t), open = /open ?dry|autom. türöffnung|dörröppning|døråbning|автоматично отваряне/i.test(t);
        if (k === 'opendry') {
            if (isNA(offVal) || (!open && !zeo && !heat && !isYes(offVal) && !isNo(offVal))) return only();
            const has = !isNo(offVal) && (open || isYes(offVal));
            return mkRec(f, oursVal, offVal, offVal, isYes(oursVal) === has ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
        }
        const our = /цеолит/.test(na) ? 'zeo' : /теплообмен/.test(na) ? 'heat' : /open/.test(na) ? 'open' : na;
        const offT = zeo ? 'zeo' : open ? 'open' : heat ? 'heat' : t;
        const ok = our === offT || (our === 'heat' && open) || (our === 'zeo' && heat);
        return mkRec(f, oursVal, offVal, offVal, ok ? (our === offT ? 'ok' : 'partial') : 'diff', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'baskets' || k === 'thirdrack' || k === 'basketsys') {
        if (offVal == null || isNA(offVal)) return only();
        const t = normName(offVal);
        if (k === 'basketsys') { const flex = /flex/i.test(t); const our = /вариофлекс|vario ?flex|flex/.test(na); return mkRec(f, oursVal, offVal, offVal, our === flex ? 'ok' : 'partial', [], 'оф.: ' + trText(offVal)); }
        const has = /schublade|drawer|sahtel|atvilktne|sertar|tiroir|συρτάρι|чекмедже|toppkorg|topkurv|varioflex|variodrawer|3rd|kolmas|3\./i.test(t);
        if (k === 'baskets') { const u = num1(oursVal); return mkRec(f, oursVal, offVal, offVal, (u === 3) === has ? 'ok' : 'diff', [], 'оф. 3-й уровень: ' + (has ? 'есть' : 'нет')); }
        return mkRec(f, oursVal, offVal, offVal, isYes(oursVal) === has || (/лоток|ящик|drawer/i.test(na) && has) ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'rackmatic') { if (offVal == null) return only(); const has = isYes(offVal) || /rackmat|rack ?matic/i.test(offVal); const lvlO = num1(oursVal), lvlF = (String(offVal).match(/(\d)/) || [])[1]; const ourHas = isYes(oursVal) || (!isNo(oursVal) && /rack.?mati|rack.?matic|регулировк.*высот/i.test(oursVal)); const st = ourHas === (!isNo(offVal) && has) ? (lvlO && lvlF && lvlO !== Number(lvlF) ? 'partial' : 'ok') : 'diff'; return mkRec(f, oursVal, offVal, offVal, st, [], 'оф.: ' + trText(offVal)); }
    if (k === 'emotion') { if (offVal == null || isNA(offVal)) return only(); const has = /emotion/i.test(offVal); const our = /emotion|подсветк/i.test(na); return mkRec(f, oursVal, offVal, offVal, our === has ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
    if (k === 'statuslight') {
        if (offVal == null || isNA(offVal)) return only();
        const tl = /time ?light|проекц|projection|heijast|projektsioon|projicē|проекция|проектира|proiecție|heijastuva|projitseeritakse|προβάλ|προβάλλεται/i.test(offVal);
        const il = /info ?light|info-lys|statuslys|tilannenäyttö|olekutuli|statusa indikators|индикатор/i.test(offVal);
        const our = /time|проекц|луч времени/.test(na) ? 'tl' : /info|индикатор/.test(na) ? 'il' : 'any';
        const offT = tl ? 'tl' : il ? 'il' : 'none';
        return mkRec(f, oursVal, offVal, offVal, our === 'any' ? (tl || il ? 'ok' : 'diff') : our === offT ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
    }
    if (k === 'delay24') { if (offVal == null) return only(); const o = num1(offVal), u = Math.max(...nums(oursVal)); return mkRec(f, oursVal, offVal, offVal, u === o ? 'ok' : 'diff', [], 'оф. макс. ' + o + ' ч; у нас ' + u + ' ч'); }
    if (k === 'clean') {
        if (offVal == null || isNA(offVal)) return only();
        const t = normName(offVal);
        const pyr = /pyrol|pirol|πυρολ|пирол/i.test(t), hyd = /hydro|idrol|hidrol|hydroly|easy clean|паров|хидрол|υδρόλ/i.test(t), cat = /ecolyse|ecoclean|clean coating|katal|катал|catalit/i.test(t);
        const ourP = /пирол/.test(na), ourH = /паров|easy clean|гидрол/.test(na), ourC = /катал|eco ?clean/.test(na);
        const ok = (ourP === pyr) && (!ourH || hyd) && (!ourC || cat);
        const st = ok ? 'ok' : (ourP === pyr || ourH === hyd ? 'partial' : 'diff');
        return mkRec(f, oursVal, offVal, offVal, st, [], 'оф.: ' + trText(offVal));
    }
    if (k === 'rails' || k === 'railsCount') {
        if (offVal == null || isNA(offVal)) return only();
        const t = normName(offVal);
        const has = /telescop|auszug|rails|guide|kihúzó|τηλεσκοπ|телескоп|telescopic|estraibili/i.test(t);
        const optional = /nachrüstbar|option|accessor| supplement|külön|принадлежност|opțional|optie/i.test(t);
        if (k === 'railsCount') { const n = (t.match(/(\d)[- ]?(fach|fach|násob|voud|tasand|level|stup)/) || [])[1] || (/einfach|single|1/.test(t) ? '1' : null); const u = num1(oursVal); return mkRec(f, oursVal, offVal, offVal, n && u === Number(n) ? 'ok' : 'partial', [], 'оф.: ' + trText(offVal)); }
        const our = isYes(oursVal);
        return mkRec(f, oursVal, offVal, offVal, our === has ? (optional ? 'partial' : 'ok') : 'diff', optional ? ['оф. направляющие — доп. аксессуар, не в базе'] : [], 'оф.: ' + trText(offVal));
    }
    if (k === 'softFromHl' || k === 'coolAirFromHl') {
        const key = k === 'softFromHl' ? ['soft close', 'softclose', 'soft move', 'softmove', 'soft open', 'dämpfung', 'амортиз', 'csillapító', 'ammortizz', 'amortie'] : ['cool air flow', 'eco air flow', 'coolairflow', 'luftzirkulation', 'circolazione dell\'aria', 'ilmankierto', 'õhuvool', 'gaisa plūsma', 'въздух'];
        const has = poolHas(off.pool, key);
        return mkRec(f, oursVal, has ? 'подтверждено описанием оф.' : '—', has ? 'подтверждено описанием оф.' : '—', isYes(oursVal) === has || (!isNo(oursVal) && has) ? 'ok' : 'partial', ['по маркетинговому описанию оф.'], '');
    }
    if (k === 'door' || k === 'doorhinge' || k === 'dooropen' || k === 'hinge' || k === 'pushpull') {
        if (offVal == null || isNA(offVal)) return only();
        const t = normName(offVal);
        if (k === 'door') { const drop = /klapp|abattante|ribalta|drop|lecsuk|κάτω|rabat|klappbar|t rabat|спускане|rabattabil/i.test(t); const our = /откидн/.test(na); return mkRec(f, oursVal, offVal, offVal, our === drop ? 'ok' : 'partial', [], 'оф.: ' + trText(offVal)); }
        if (k === 'dooropen') { const handle = /griff|handle|maniglia|poignée|mâner|fogantyú|ръкохватка|handtag|håndtak|kahva|käepide|rokturis/i.test(t); const button = /taste|button|bouton|tasto|gomb|nupp|poga|кнопк|buton|μπουτόν|knop|knap/i.test(t); const our = /снизу|откидн/.test(na) ? 'drop' : /слева|справа/.test(na) ? 'side' : na; return mkRec(f, oursVal, offVal, offVal, 'partial', ['оф. указывает тип открывания, не сторону'], 'оф.: ' + trText(offVal) + (handle ? ' (ручка)' : button ? ' (кнопка)' : '')); }
        if (k === 'hinge') { const flat = /flach|flat|piatta|plată|lapos|platt|πλακέ|плоск|festtür|fixed hinge|fixed door|door.on.door|жестк|фиксирован/i.test(t); const slid = /slide|sliding|glid|traino|pantograph|liuku|libisev|culisan|скользящ|gliss/i.test(t); const our = /скользящ|слайдер|sliding/.test(na) ? 'slid' : /плоск|жестк|фиксирован|flach|flat|door.on.door/.test(na) ? 'flat' : na; const offT = slid ? 'slid' : flat ? 'flat' : t; return mkRec(f, oursVal, offVal, offVal, our === offT ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
        if (k === 'pushpull') { const has = /push|antippen|druck|nyom|spingere|push&pull|tryck|tryk|suruty|нажим|apas|πάτημα/i.test(t); return mkRec(f, oursVal, offVal, offVal, (isYes(oursVal) || /нажат/.test(na)) === has ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal)); }
        const right = /rechts|right|droite|destra|höger|højre|høyre|oikea|parem|labi|дяс|dreapta|jobb|δεξι/i.test(t);
        const rev = /wechselbar|reversible|réversible|reversibile|omhängbar|vendbar|hengsles|vaihdettav|ümberpööratav|обръщане|inversabil|megcserélhető|αναστρέφ/i.test(t);
        const ourR = /справа/.test(na), ourRev = /перенавеш/.test(na);
        const ok = ourR === right && (!ourRev || rev);
        return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : (ourR === right ? 'partial' : 'diff'), [], 'оф.: ' + trText(offVal));
    }
    if (k === 'climate') {
        if (offVal == null) return only();
        const our = climateSet(oursVal), offS = climateSet(offVal);
        const ok = our.length && offS.length && our.every(x => offS.includes(x)) && our.length === offS.length;
        return mkRec(f, oursVal, offVal, offVal + ' → ' + offS.join('-'), ok ? 'ok' : (our.some(x => offS.includes(x)) ? 'partial' : 'diff'), [], 'оф. классы: ' + offS.join('-') + '; у нас ' + our.join('-'));
    }
    if (k === 'warnings') {
        if (offVal == null || isNA(offVal)) return only();
        const t = normName(offVal);
        const door = /tür|door|porte|sportello|ajtó|πόρτα|врата|ușă|uks|durv|ovi|двер|porta/i.test(t);
        const temp = /temperatur|temperature|температур|lämpö|temperatuur|temperatūra|hőmérsék|θερμοκρασ/i.test(t);
        const our = /открытой дверцы/.test(f.namesOurs[0]) ? door : temp;
        return mkRec(f, oursVal, offVal, offVal, our ? 'ok' : 'partial', ['сверено по списку предупреждений оф.'], 'оф.: ' + trText(offVal));
    }
    if (k === 'wdCapacity') {
        const plates = num1(getRe(specs, /anzahl teller maximal|nombre maximal d'assiettes|numero massimo di piatti|kapacitet, antal tallrikar|kapacitet, antal tallerkener|maksimalt antall referansetallerkner|max\. aantal borden|numero maximo de pratos|maximalni pocet|tallrikar|tallerkener/i));
        const cups = num1(getRe(specs, /espressotassen|espressokoppar|espressokopper|espressokopper|tazzine|tasses à espresso|espresso cups|espressokopjes|чашки/i));
        const dia = num1(getRe(specs, /durchmesser teller|diametro del piatto|diameter på tallerkener|diameter van de referentieborden|max tallriksstorlek|диаметър|diametru/i));
        if (plates == null && cups == null) return only();
        const our = nums(oursVal);
        const ok = (plates == null || our.includes(plates)) && (cups == null || our.includes(cups)) && (dia == null || our.includes(dia));
        return mkRec(f, oursVal, [plates, cups, dia].filter(x => x != null).join(' / '), 'тарелок ' + plates + ' (Ø' + dia + ' см), чашек ' + cups, ok ? 'ok' : 'diff', [], 'оф.: ' + plates + ' тарелок Ø' + dia + ' см, ' + cups + ' чашек');
    }
    if (k === 'complect') {
        if (offVal == null || isNA(offVal)) return only();
        const offItems = String(offVal).split(/,\s*(?=\d\s*x)/).map(clean).filter(Boolean);
        const ourItems = String(oursVal).split(/[;]/).map(clean).filter(Boolean);
        const st = ourItems.length <= offItems.length ? 'ok' : 'partial';
        return mkRec(f, oursVal, offVal, offVal, st, ['оф. ' + offItems.length + ' поз., у нас ' + ourItems.length], 'оф.: ' + trText(offVal));
    }
    if (k === 'drinks') {
        const numeric = /^\s*\d+(?:\s*\([^)]*\))?\s*$/.test(String(oursVal));
        if (numeric) offVal = getBy(specs, DRINK_COUNT);
        else {
        const menu = getBy(specs, DRINK_MENU), milk = getBy(specs, DRINK_MILK);
        offVal = menu || milk;
        if (offVal == null || isNA(offVal)) return only();
        const ours = [...new Map(listParts(oursVal).map(v=>[drinkKey(v),v])).entries()];
        const official = listParts(offVal);
        if (!ours.length || !official.length || official.every(v=>/^\d+$/.test(v))) return only();
        const available = new Set(official.map(drinkKey));
        const missing = ours.filter(([key])=>!available.has(key)).map(([,v])=>v);
        const st = !missing.length?'ok':!menu?'partial':missing.length===ours.length?'diff':'partial';
        return mkRec(f,oursVal,offVal,offVal,st,
            [...(menu?[]:['Использован отдельный список напитков в одно касание, не полное меню']),...(missing.length?['Не подтверждены: '+missing.join(', ')]:[])], 'Подтверждено '+(ours.length-missing.length)+' из '+ours.length+' напитков');
        }
    }
    if (k === 'autoCount' || k === 'drinks') {
        if (offVal == null || isNA(offVal)) return only();
        const m = String(offVal).match(/\((\d+)\)/), o = m ? Number(m[1]) : num1(offVal), u = num1(oursVal);
        if (o == null) return mkRec(f, oursVal, offVal, offVal, 'partial', [], 'оф.: ' + trText(offVal));
        return mkRec(f, oursVal, offVal, offVal, u === o ? 'ok' : 'diff', [], 'оф. ' + o + '; у нас ' + u);
    }
    if (k === 'num' || k === 'num01') {
        if (offVal == null || isNA(offVal)) return only();
        const u = num1(oursVal), o = num1(offVal), tol = k === 'num01' ? .012 : .051;
        return mkRec(f, oursVal, offVal, offVal, Math.abs(u - o) <= tol ? 'ok' : 'diff', [], 'у нас ' + u + ', оф. ' + o);
    }
    if (offVal == null) return only();
    const nb = normName(offVal);
    const ok = na === nb || (na.includes(nb) || nb.includes(na)) && Math.min(na.length, nb.length) >= 3;
    return mkRec(f, oursVal, offVal, offVal, ok ? 'ok' : 'diff', [], 'оф.: ' + trText(offVal));
}
function findField(name) { const nn = normName(name); return SPEC_FIELDS.find(f => f.namesOurs.some(n => normName(n) === nn)); }
function compareSpecs(oursMap, sources, isSet, grouped) {
    const rows = [], ctx = {}, seen = new Set();
    let route = null;
    if (isSet) {
        route = {};
        SPEC_FIELDS.forEach(f => {
            const t = GROUP_TYPE.find(([re]) => f.namesOurs.some(n => re.test(n)));
            if (t) { const src = sources.find(s => s.found && modelType(s.model) === t[1]); if (src) f.namesOurs.forEach(n => route[normName(n)] = src); }
        });
        if (grouped) Object.keys(grouped).forEach(g => {
            const gt = GROUP_TYPE.find(([re]) => re.test(g)); if (!gt) return;
            const src = sources.find(s => s.found && modelType(s.model) === gt[1]);
            if (src) Object.keys(grouped[g]).forEach(n => { if (!route[normName(n)]) route[normName(n)] = src; });
        });
    }
    const actualNames = new Set();
    const type = !isSet && sources.length === 1 ? modelType(sources[0].model || '') : null;
    const priority = f => f.type === type || (type==='micro' && f.id.startsWith('m_')) ? 0 : f.type==='any'?1:2;
    const fields = type && type!=='other' ? [...SPEC_FIELDS].sort((a,b)=>priority(a)-priority(b)) : SPEC_FIELDS;
    fields.forEach(f => {
        if (seen.has(f.id)) return; seen.add(f.id);
        // A stand-alone hob's power levels are not extractor fan speeds.
        if (f.id === 'hood_speeds' && type === 'hob' && /^T/i.test(sources[0]?.model || '')) return;
        const oursVal = getBy(oursMap, f.namesOurs);
        const actualName = f.namesOurs.map(n=>Object.keys(oursMap).find(x=>normName(x)===normName(n) && oursMap[x]!=null && oursMap[x]!=='' )).find(Boolean);
        if (!isSet && actualName && actualNames.has(normName(actualName))) return;
        if (oursVal == null) return;
        if (SKIP_OURS.some(re => re.test(f.namesOurs[0]))) return;
        let src = sources.find(s => s.found) || null;
        if (route) { const r = route[normName(f.namesOurs[0])]; if (r) src = r; }
        else if (!isSet) { const t = sources.find(s => s.found && modelType(s.model) === f.type); if (t) src = t; }
        let rec = compareOne(f, oursVal, src && src.found ? src.data : null, ctx);
        // The task specifies the official English menu: use that verified same-model
        // locale just for this field when the default source differs.
        let fieldLocale = '';
        if (f.id==='cf_drinks' && src?.found && (src.activeIndex===0 || rec?.status==='only_ours') && !/^\s*\d+\s*$/.test(oursVal)) {
            const english = src.variants.find(v=>v.locale==='uk/en' && v.data && getBy(v.data.specs||{}, DRINK_MENU));
            if (english && english.locale!==src.locale) {
                const alt = compareOne(f,oursVal,english.data,ctx);
                if (alt && alt.status!=='only_ours') { rec=alt; fieldLocale=english.locale; rec.notes.push('Список напитков: официальный источник '+english.locale+' (другой регион)'); }
            }
        }
        if (isSet && rec && rec.status !== 'ok') {
            for (const s of sources) { if (!s.found || s === src) continue; const alt = compareOne(f, oursVal, s.data, ctx); if (alt && alt.status === 'ok') { rec = alt; src = s; break; } }
        }
        if (rec) { if(actualName) { rec.name=actualName; if(!isSet) actualNames.add(normName(actualName)); } rec.src = fieldLocale || (src && src.found ? src.locale : ''); rec.model = src ? src.model : ''; rec.localesFound = src ? src.variants.map(v => v.locale) : []; rec.localesMissing = src ? src.missing.map(v => v.locale) : []; rows.push(rec); }
    });
    return rows;
}
/* ============================ ИКОНКИ / UI ============================ */
const SVG = {
 ok:'<svg viewBox="0 0 24 24"><path d="M7 12.5l3.2 3.2L17 9"/></svg>',
 diff:'<svg viewBox="0 0 24 24"><path d="M8 8l8 8M16 8l-8 8"/></svg>',
 partial:'<svg viewBox="0 0 24 24"><path d="M12 8.5v4.5"/><circle cx="12" cy="16" r=".6"/><path d="M10.6 5.6L4.9 15.4a1.6 1.6 0 001.4 2.4h11.4a1.6 1.6 0 001.4-2.4L13.4 5.6a1.6 1.6 0 00-2.8 0z"/></svg>',
 info:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 11v4"/><circle cx="12" cy="8.6" r=".6"/></svg>',
 close:'<svg viewBox="0 0 24 24"><path d="M8 8l8 8M16 8l-8 8"/></svg>',
 ext:'<svg viewBox="0 0 24 24"><path d="M9 7h8v8"/><path d="M17 7l-9 9"/></svg>',
 globe:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/><path d="M4.5 12h15M12 4.5c2.2 2.4 2.2 12.6 0 15M12 4.5c-2.2 2.4-2.2 12.6 0 15"/></svg>'
};
const stTitle = s => s === 'diff' ? 'Расхождение' : s === 'ok' ? 'Совпадает' : s === 'partial' ? 'Частичное совпадение' : 'Только с одной стороны';
const stLabel = s => ({ ok:'совпало', diff:'расхождение', partial:'частично', only_ours:'только у нас', only_off:'только оф.' })[s] || s;
GM_addStyle(`
#nc-root{position:fixed;inset:0;z-index:2147483640;pointer-events:none;color:#e1e1e1;font-family:'Segoe UI',system-ui,Arial,sans-serif;font-size:13px;line-height:1.45}
:where(#nc-root *){box-sizing:border-box;margin:0;padding:0;font-family:inherit;line-height:inherit}
#nc-toggle{pointer-events:auto;position:fixed;right:18px;bottom:18px;display:flex;align-items:center;gap:10px;background:linear-gradient(135deg,#292929,#252525);border:1px solid #4b4b4b;color:#e1e1e1;padding:11px 18px;border-radius:999px;cursor:pointer;font-size:13px;font-weight:700;box-shadow:0 8px 28px rgba(0,0,0,.5)}
#nc-toggle .led{width:9px;height:9px;border-radius:50%;background:#858585}
#nc-toggle.ok .led{background:#3ddc84}#nc-toggle.diff .led{background:#ff5d5d}#nc-toggle.partial .led{background:#ffb020}#nc-toggle.wait .led{background:#ffb020;animation:ncp 1s infinite}
@keyframes ncp{50%{opacity:.3}}
#nc-panel{pointer-events:auto;position:fixed;right:16px;bottom:70px;width:min(680px,calc(100vw - 24px));max-height:min(86vh,840px);display:none;flex-direction:column;background:linear-gradient(180deg,#252525,#1d1d1d);border:1px solid #4b4b4b;border-radius:18px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.6)}
#nc-panel.open{display:flex}
#nc-head{display:flex;align-items:center;gap:9px;padding:13px 15px;border-bottom:1px solid #4b4b4b;flex-wrap:wrap;background:#321820}
#nc-head .logo{width:32px;height:32px;border-radius:9px;background:#ae2033;display:flex;align-items:center;justify-content:center;font-weight:900;color:#f1f1f1;font-size:14px}
#nc-head b{font-size:13.5px;letter-spacing:.06em;text-transform:uppercase}
#nc-head .ver{font-size:10px;color:#b4b4b4;border:1px solid #4b4b4b;padding:3px 8px;border-radius:999px}
#nc-head .st{margin-left:auto;font-size:11px;font-weight:700;padding:5px 11px;border-radius:999px;border:1px solid #4b4b4b;color:#b4b4b4}
#nc-head .nc-hbtn:hover,#nc-close:hover,.nc-loc:not(.miss):hover,.nc-btn:hover,.nc-pop button:hover{filter:brightness(1.1)}
#nc-panel button:focus-visible,.nc-pop button:focus-visible,#nc-toggle:focus-visible{outline:2px solid #d0d0d0;outline-offset:2px}
#nc-head .st.ok{color:#3ddc84;border-color:#3ddc84}#nc-head .st.diff{color:#ff5d5d;border-color:#ff5d5d}#nc-head .st.partial{color:#ffb020;border-color:#ffb020}
.nc-hbtn{background:#292929;border:1px solid #4b4b4b;color:#b4b4b4;border-radius:999px;padding:6px 12px;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.nc-hbtn svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
.nc-hbtn.on{color:#f1f1f1;background:#666666;border-color:#666666}
#nc-close{background:#292929;border:1px solid #4b4b4b;color:#b4b4b4;width:32px;height:32px;border-radius:9px;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:8px}
#nc-close svg{width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}
#nc-vpn-note{flex:none;padding:9px 15px;background:#302716;color:#ffdb99;border-bottom:1px solid #725625;font-size:12px;line-height:1.45;overflow-wrap:anywhere}
#nc-body{overflow-y:auto;padding:16px;flex:1}
#nc-body::-webkit-scrollbar,.nc-scroll::-webkit-scrollbar{width:10px}
#nc-body::-webkit-scrollbar-thumb,.nc-scroll::-webkit-scrollbar-thumb{background:linear-gradient(#666666,#4e4e4e);border-radius:99px;border:2px solid #1d1d1d}
.nc-meta{font-size:11.5px;color:#b4b4b4;margin-bottom:10px}.nc-meta b{color:#e1e1e1}
.nc-chips{display:flex;flex-wrap:wrap;gap:8px}
.nc-chip{display:inline-flex;gap:6px;font-size:11px;font-weight:700;padding:7px 13px;border-radius:999px;background:#292929;border:1px solid #4b4b4b;color:#c8c8c8}
.nc-chip i{font-style:normal;opacity:.75}
.nc-chip.diff{background:rgba(255,93,93,.14);border-color:rgba(255,93,93,.55);color:#ff9d9d}
.nc-chip.ok{background:rgba(61,220,132,.12);border-color:rgba(61,220,132,.5);color:#8ce8b4}
.nc-chip.partial{background:rgba(255,176,32,.12);border-color:rgba(255,176,32,.5);color:#ffd58a}
.nc-src{border:1px solid #4b4b4b;border-radius:14px;overflow:hidden;margin-bottom:14px;background:rgba(29,29,29,.5)}
.nc-src-head{background:linear-gradient(90deg,#343434,#292929);padding:12px 15px;font-size:12px;font-weight:700;display:flex;justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid #4b4b4b}
.nc-src-head a{color:#d1d1d1;font-size:10.5px;display:inline-flex;gap:5px;text-decoration:none;padding:4px 9px;border:1px solid rgba(190,190,190,.35);border-radius:999px}
.nc-src-head a svg{width:11px;height:11px;fill:none;stroke:currentColor;stroke-width:2}
.nc-stats{padding:13px 15px}
.nc-geo{padding:12px 15px;border-top:1px solid #343434;border-bottom:1px solid #343434;background:rgba(41,41,41,.4)}
.nc-geo-row{display:flex;gap:9px;margin-bottom:9px}.nc-geo-row:last-child{margin-bottom:0}
.nc-geo-lbl{font-size:9.5px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;padding-top:5px;min-width:74px}
.nc-geo-lbl.hit{color:#3ddc84}.nc-geo-lbl.miss{color:#ababab}
.nc-geo-list{display:flex;flex-wrap:wrap;gap:5px}
.nc-loc{font-size:10px;font-weight:800;font-family:ui-monospace,Consolas,monospace;padding:4px 9px;border-radius:7px;border:1px solid #4b4b4b;background:#292929;color:#b4b4b4;cursor:pointer}
.nc-loc.on{background:linear-gradient(135deg,#666666,#525252);border-color:#666666;color:#f1f1f1}
.nc-loc.miss{cursor:default;opacity:.5;text-decoration:line-through;background:transparent}
.nc-table{width:100%;border-collapse:collapse;font-size:11.5px}
.nc-table th{background:#292929;color:#b4b4b4;text-align:left;padding:9px 12px;font-size:10px;text-transform:uppercase}
.nc-table td{padding:10px 12px;border-top:1px solid #343434;vertical-align:top;word-break:break-word}
.nc-table tr.diff td{background:rgba(255,93,93,.07)}.nc-table tr.partial td{background:rgba(255,176,32,.06)}
.nc-table td.f{color:#fff;font-weight:600;width:30%}.nc-table td.o{width:19%}.nc-table td.a{width:46px;text-align:right}
.nc-off-tr{display:block}.nc-off-orig{display:block;color:#ababab;font-size:10px;margin-top:4px;font-style:italic}
.nc-show{background:#292929;border:1px solid #4b4b4b;border-radius:9px;padding:7px 10px;cursor:pointer;display:inline-flex;min-width:34px;min-height:30px;justify-content:center}
.nc-show svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}
.nc-show.diff{color:#ff5d5d;border-color:rgba(255,93,93,.5)}.nc-show.partial{color:#ffb020;border-color:rgba(255,176,32,.5)}.nc-show.ok{color:#3ddc84;border-color:rgba(61,220,132,.5)}
.nc-empty{padding:20px 16px;text-align:center;color:#8ce8b4;font-size:12px}
.nc-warn{background:rgba(255,176,32,.1);border:1px solid rgba(255,176,32,.4);border-radius:10px;padding:12px 14px;font-size:11.5px;color:#ffd58a;margin-bottom:12px}
.nc-btn{display:inline-flex;gap:7px;background:linear-gradient(135deg,#666666,#525252);color:#f1f1f1;border:0;border-radius:10px;padding:10px 17px;font-size:12px;font-weight:800;cursor:pointer;text-decoration:none}
.nc-btn.ghost{background:#292929;color:#e1e1e1;border:1px solid #4b4b4b}
.nc-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:10px}
.nc-pop{position:absolute;z-index:2147483647;width:min(440px,calc(100vw - 24px));background:#292929;border:1px solid #4b4b4b;border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,.55);padding:16px;font-size:12px;max-height:82vh;overflow-y:auto}
.nc-pop .lbl{color:#b4b4b4;font-size:10px;text-transform:uppercase;margin-top:11px;font-weight:700}
.nc-pop .val{margin-top:5px;padding:9px 11px;background:#1d1d1d;border-radius:8px;border-left:3px solid #666666;word-break:break-word}
.nc-pop .val.orig{border-left-color:#858585;color:#c8c8c8;font-style:italic;font-size:11px}
.nc-pop{color:#c8c8c8}
.nc-pop b{color:#c8c8c8}
.nc-pop .val{color:#c8c8c8}
.nc-pop .val.tr{color:#c8c8c8}
.nc-pop .val.tr{border-left-color:#d1d1d1}
.nc-pop .verdict{margin-top:13px;padding:11px 12px;border-radius:10px;font-size:11.5px;display:flex;gap:9px}
.nc-pop .verdict svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.2;flex-shrink:0;margin-top:2px}
.nc-pop .verdict.ok{background:rgba(61,220,132,.12);color:#8ce8b4}.nc-pop .verdict.diff{background:rgba(255,93,93,.12);color:#ff9d9d}
.nc-pop .verdict.partial{background:rgba(255,176,32,.12);color:#ffd58a}.nc-pop .verdict.only_ours{background:rgba(170,170,170,.1);color:#c8c8c8}
.nc-pop .note{color:#b4b4b4;font-size:10.5px;margin-top:7px}
.nc-pop .act{display:flex;gap:7px;margin-top:14px;flex-wrap:wrap}
.nc-pop button{font-size:11px;padding:7px 12px;border-radius:8px;border:1px solid #4b4b4b;background:#666666;color:#f1f1f1;cursor:pointer;font-weight:700}
.nc-pop button.sec{background:#1d1d1d;color:#e1e1e1}
.nc-inline{display:inline-flex;align-items:center;gap:5px;margin-left:8px;padding:4px 11px;border-radius:999px;font-size:10px;font-weight:700;cursor:pointer;border:1px solid;vertical-align:middle;background:#fff}
.nc-inline svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}
.nc-st-ok{color:#15803d;border-color:#bbf7d0;background:#f0fdf4}
.nc-st-diff{color:#b91c1c;border-color:#fecaca;background:#fef2f2}
.nc-st-partial{color:#b45309;border-color:#fde68a;background:#fffbeb}
.nc-row-ok .characteristics__property{background:rgba(21,128,61,.06)!important;box-shadow:inset 3px 0 0 #22c55e}
.nc-row-diff .characteristics__property{background:rgba(185,28,28,.06)!important;box-shadow:inset 3px 0 0 #ef4444}
.nc-row-partial .characteristics__property{background:rgba(180,83,9,.06)!important;box-shadow:inset 3px 0 0 #f59e0b}
.nc-cell-ok{background:rgba(21,128,61,.07)!important;box-shadow:inset 3px 0 0 #22c55e}
.nc-cell-diff{background:rgba(185,28,28,.07)!important;box-shadow:inset 3px 0 0 #ef4444}
.nc-cell-partial{background:rgba(180,83,9,.07)!important;box-shadow:inset 3px 0 0 #f59e0b}
#nc-toast{pointer-events:auto;position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(16px);background:#292929;border:1px solid #666666;color:#e1e1e1;padding:12px 20px;border-radius:12px;font-size:13px;font-weight:600;opacity:0;visibility:hidden;transition:.25s;z-index:2147483647}
#nc-toast.show{opacity:1;visibility:visible;transform:translateX(-50%)}
@media(max-width:640px){.nc-table td.f{width:auto}.nc-geo-row{flex-direction:column}}
`);
const root = document.createElement('div');
root.id = 'nc-root';
root.innerHTML = '<button id="nc-toggle"><span class="led"></span><span id="nc-ttxt">Сверка NEFF v' + VER + '</span></button>' +
 '<div id="nc-panel"><div id="nc-head"><div class="logo">N</div><b>Neff&nbsp;Сверка</b><span class="ver">v' + VER + '</span>' +
 '<button id="nc-all" class="nc-hbtn" title="Проверять все локали">' + SVG.globe + 'Все локали</button>' +
 '<button id="nc-proxy" class="nc-hbtn" title="Резервный прокси при сетевой ошибке">Прокси</button>' +
 '<button id="nc-tr" class="nc-hbtn on">Перевод</button>' +
 '<span class="st" id="nc-st">idle</span><button id="nc-close">' + SVG.close + '</button></div><div id="nc-vpn-note" role="note">Если скрипт не нашёл товар на сайте NEFF, попробуйте включить VPN и повторить сверку.</div><div id="nc-body"></div></div>' +
 '<div id="nc-toast"></div>';
document.body.appendChild(root);
const $ = id => document.getElementById(id);
const body = $('nc-body');
let lastReport = null, panelPops = [], SRC_MAP = {}, srcSeq = 0, toastT = null;
$('nc-tr').classList.toggle('on', showTr); $('nc-all').classList.toggle('on', probeAll); $('nc-proxy').classList.toggle('on', useProxy);
$('nc-tr').onclick = () => { showTr = !showTr; GM_setValue('nc_showtr', showTr); $('nc-tr').classList.toggle('on', showTr); if (lastReport) renderReport(); };
$('nc-all').onclick = () => { probeAll = !probeAll; GM_setValue('nc_probeall', probeAll); $('nc-all').classList.toggle('on', probeAll); toast(probeAll ? 'Все локали: следующий запуск проверит все страны' : 'Быстрый режим: до ' + maxSrc + ' источников'); };
$('nc-proxy').onclick = () => { useProxy = !useProxy; GM_setValue('nc_proxy', useProxy); $('nc-proxy').classList.toggle('on', useProxy); toast(useProxy ? 'Резервный прокси включён' : 'Только прямые запросы'); };
$('nc-toggle').onclick = () => { const p = $('nc-panel'); if (!p.classList.contains('open')) { p.classList.add('open'); if (!lastReport) runNow(); } else p.classList.remove('open'); };
$('nc-close').onclick = () => $('nc-panel').classList.remove('open');
function toast(m) { const t = $('nc-toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800); }
function setSt(cls, txt) { $('nc-st').className = 'st ' + cls; $('nc-st').textContent = txt; $('nc-toggle').className = cls; $('nc-ttxt').textContent = txt; }
function closePop() { document.querySelectorAll('.nc-pop').forEach(n => n.remove()); }
function makeInline(rec) { const b = document.createElement('button'); b.type = 'button'; b.className = 'nc-inline nc-st-' + rec.status; b.innerHTML = (SVG[rec.status] || SVG.info) + '<span>оф.</span>'; b.title = stTitle(rec.status); b.onclick = e => { e.preventDefault(); e.stopPropagation(); showPop(b, rec); }; return b; }
function locListHtml(list, cls) { if (!list || !list.length) return '<span style="color:#ababab">—</span>'; return list.map(l => '<span class="' + cls + '">' + esc(String(l).toUpperCase()) + '</span>').join(''); }
function showPop(anchor, rec) {
    closePop();
    const p = document.createElement('div'); p.className = 'nc-pop nc-scroll';
    const orig = rec.offDisplay || rec.off || '—', tr = rec.offTr || trText(orig);
    const vt = rec.status === 'ok' ? 'Совпадает' : rec.status === 'diff' ? 'Расхождение — проверьте, какое значение верное' : rec.status === 'partial' ? 'Частичное совпадение' : 'Только у нас (оф. не публикует поле)';
    p.innerHTML = '<b>' + esc(rec.name) + '</b>' + (rec.src ? ' <span style="color:#b4b4b4;font-size:10px">(' + esc(rec.src) + ')</span>' : '') +
        '<div class="lbl">У нас</div><div class="val">' + esc(rec.ours == null ? '—' : rec.ours) + '</div>' +
        '<div class="lbl">Оф. — оригинал</div><div class="val orig">' + esc(orig) + '</div>' +
        '<div class="lbl">Оф. — перевод</div><div class="val tr">' + esc(tr) + '</div>' +
        '<div class="verdict ' + rec.status + '">' + (SVG[rec.status] || SVG.info) + '<span><b>' + vt + '</b>' + (rec.explain ? '<br>' + esc(rec.explain) : '') + '</span></div>' +
        (rec.notes || []).map(n => '<div class="note">' + esc(n) + '</div>').join('') +
        '<div class="lbl">Найдена (' + (rec.localesFound || []).length + ')</div><div class="nc-geo-list" style="margin-top:6px">' + locListHtml(rec.localesFound, 'nc-loc') + '</div>' +
        '<div class="lbl">Не найдена (' + (rec.localesMissing || []).length + ')</div><div class="nc-geo-list" style="margin-top:6px">' + locListHtml(rec.localesMissing, 'nc-loc miss') + '</div>' +
        '<div class="act"><button class="cp">Копировать оригинал</button><button class="cptr">Копировать перевод</button><button class="sec cl">Закрыть</button></div>';
    document.body.appendChild(p);
    const r = anchor.getBoundingClientRect();
    p.style.left = Math.min(innerWidth - 450, Math.max(8, r.left + scrollX)) + 'px';
    p.style.top = Math.min(r.bottom + scrollY + 8, scrollY + innerHeight - 420) + 'px';
    p.querySelector('.cp').onclick = () => { GM_setClipboard(String(orig), 'text'); p.querySelector('.cp').textContent = 'Скопировано ✓'; };
    p.querySelector('.cptr').onclick = () => { GM_setClipboard(String(tr), 'text'); p.querySelector('.cptr').textContent = 'Скопировано ✓'; };
    p.querySelector('.cl').onclick = closePop;
}
document.addEventListener('click', e => { if (!e.target.closest('.nc-pop,.nc-show,.nc-inline')) closePop(); });
window.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });
function offCellHtml(rec) {
    const orig = rec.offDisplay || rec.off || '—', tr = rec.offTr || trText(orig);
    if (showTr && tr && tr !== orig) return '<span class="nc-off-tr">' + esc(tr) + '</span><span class="nc-off-orig">' + esc(orig) + '</span>';
    return '<span class="nc-off-tr">' + esc(orig) + '</span>';
}
function geoBlock(src, sid) {
    const hits = src.variants.map((v, i) => '<button class="nc-loc' + (i === src.activeIndex ? ' on' : '') + '" data-sid="' + sid + '" data-idx="' + i + '">' + esc(v.locale.toUpperCase()) + '</button>').join('');
    const miss = src.missing.map(v => '<span class="nc-loc miss" title="' + esc(v.why || '404') + '">' + esc(v.locale.toUpperCase()) + '</span>').join('');
    return '<div class="nc-geo"><div class="nc-geo-row"><span class="nc-geo-lbl hit">Найдено ' + src.variants.length + '</span><div class="nc-geo-list">' + (hits || '<span style="color:#ababab;font-size:10.5px">нигде</span>') + '</div></div>' +
        '<div class="nc-geo-row"><span class="nc-geo-lbl miss">Нет ' + src.missing.length + '</span><div class="nc-geo-list">' + (miss || '—') + '</div></div></div>';
}
function renderSource(label, src, rows, sid) {
    const diffs = rows.filter(r => r.status === 'diff'), part = rows.filter(r => r.status === 'partial');
    const ok = rows.filter(r => r.status === 'ok').length, only = rows.filter(r => r.status === 'only_ours').length;
    let head = '<div class="nc-src-head"><span>' + esc(label) + (src && src.found ? ' · ' + esc(src.locale) : '') + '</span>';
    if (src && src.found) head += '<a href="' + esc(src.url) + '" target="_blank">открыть оф. ' + SVG.ext + '</a>';
    head += '</div>';
    if (!src || !src.found) return '<div class="nc-src">' + head + (src ? geoBlock(src, sid) : '') + '<div class="nc-stats"><div class="nc-warn">Не удалось получить характеристики «' + esc(src ? src.model : '') + '». Проверено локалей: ' + (src ? src.checked : 0) + '. ' + esc(src && src.missing.length ? [...new Set(src.missing.map(v => v.why))].join(', ') : 'Проверка прервана') + '.</div></div></div>';
    const probs = diffs.concat(part);
    const trs = probs.map(r => { const i = panelPops.length; panelPops.push(r); return '<tr class="' + r.status + '"><td class="f">' + esc(r.name) + '</td><td class="o">' + esc(r.ours) + '</td><td class="v">' + offCellHtml(r) + '</td><td class="a"><button class="nc-show ' + r.status + '" data-pop="' + i + '">' + (SVG[r.status] || SVG.info) + '</button></td></tr>'; }).join('');
    return '<div class="nc-src">' + head + geoBlock(src, sid) + '<div class="nc-stats"><div class="nc-chips">' +
        '<span class="nc-chip diff"><i>расхожд.</i> ' + diffs.length + '</span><span class="nc-chip partial"><i>частично</i> ' + part.length + '</span>' +
        '<span class="nc-chip ok"><i>совпало</i> ' + ok + '</span><span class="nc-chip"><i>только у нас</i> ' + only + '</span></div></div>' +
        (probs.length ? '<table class="nc-table"><thead><tr><th>Поле</th><th>У нас</th><th>Оф. ' + (showTr ? '(перевод / оригинал)' : '(оригинал)') + '</th><th></th></tr></thead><tbody>' + trs + '</tbody></table>' : '<div class="nc-empty">Расхождений не найдено ✔</div>') + '</div>';
}
function compLabel(m, i) { const map = { hob:'Варочная панель', oven:'Духовой шкаф', coffee:'Кофемашина', micro:'Микроволновка', dish:'Посудомоечная машина', fridge:'Холодильник / винный шкаф', hood:'Вытяжка', warming:'Подогреватель посуды', vacuum:'Вакууматор' }; return (map[modelType(m)] || 'Компонент ' + (i + 1)) + ' · ' + m; }
function renderReport() {
    if (!lastReport) return;
    panelPops = []; SRC_MAP = {}; srcSeq = 0;
    const reg = src => { const sid = 's' + (srcSeq++); SRC_MAP[sid] = src; return sid; };
    if (lastReport.type === 'product') {
        const blocks = lastReport.sources.map((s, i) => renderSource(lastReport.isSet ? compLabel(s.model, i) : 'Официальный сайт', s, lastReport.rows.filter(r => !lastReport.isSet || r.model === s.model || !r.model), reg(s)));
        body.innerHTML = '<div class="nc-meta"><b>' + esc(lastReport.title) + '</b></div><div class="nc-meta">Модель: <b>' + esc(lastReport.models.join(' + ')) + '</b> · полей у нас: ' + lastReport.nOurs + ' · сверено: ' + lastReport.rows.length + '</div>' + blocks.join('') +
            '<div class="nc-actions"><button class="nc-btn" id="nc-csv">Скачать CSV</button><button class="nc-btn ghost" id="nc-rerun">Перепроверить</button></div>';
    } else {
        const blocks = lastReport.items.map(it => '<div class="nc-meta" style="margin-top:8px" data-ptn-model><b>' + esc(it.title) + '</b></div>' + it.sources.map((s, i) => renderSource(it.isSet ? compLabel(s.model, i) : s.model, s, it.rows.filter(r => r.model === s.model || !r.model), reg(s))).join(''));
        body.innerHTML = blocks.join('') + '<div class="nc-actions"><button class="nc-btn" id="nc-csv">Общий CSV</button><button class="nc-btn ghost" id="nc-rerun">Перепроверить</button></div>';
    }
    $('nc-rerun').onclick = () => { lastReport = null; runNow(); };
    $('nc-csv').onclick = exportCsv;
    body.querySelectorAll('.nc-show[data-pop]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); showPop(b, panelPops[+b.dataset.pop]); });
    body.querySelectorAll('.nc-loc[data-sid]').forEach(b => b.onclick = e => {
        e.preventDefault(); e.stopPropagation();
        const src = SRC_MAP[b.dataset.sid]; if (!src) return;
        src.activeIndex = Number(b.dataset.idx); applyActive(src); recompute(); toast('Источник: ' + src.locale.toUpperCase());
    });
}
function updateStatus() {
    if (!lastReport) return;
    let d = 0, p = 0, nf = 0;
    const acc = it => { d += it.rows.filter(r => r.status === 'diff').length; p += it.rows.filter(r => r.status === 'partial').length; nf += it.sources.filter(s => !s.found).length; };
    if (lastReport.type === 'product') acc(lastReport); else lastReport.items.forEach(acc);
    setSt(nf ? 'wait' : d ? 'diff' : p ? 'partial' : 'ok', nf ? nf + ' не найдено' : (d || p) ? [d ? d + ' расхожд.' : '', p ? p + ' частич.' : ''].filter(Boolean).join(', ') : 'Сверка: совпало');
}
function recompute() {
    if (!lastReport) return;
    if (lastReport.type === 'product') { lastReport.rows = compareSpecs(lastReport.specs, lastReport.sources, lastReport.isSet, lastReport.grouped); highlightCard(lastReport.rows); }
    else { lastReport.items.forEach(it => { it.rows = compareSpecs(it.specs, it.sources, it.isSet, null); }); highlightCompare(lastReport.parsed, lastReport.items); }
    renderReport(); updateStatus();
}
/* ============================ ПОДСВЕТКА ============================ */
function highlightCard(rows) {
    document.querySelectorAll('.characteristics__row').forEach(row => {
        row.classList.remove('nc-row-ok', 'nc-row-diff', 'nc-row-partial');
        row.querySelectorAll('.nc-inline').forEach(n => n.remove());
        const n = row.querySelector('.characteristics__name'); if (!n) return;
        const name = textOf(n).replace(/:$/, ''), f = findField(name);
        const rec = rows.find(r => normName(r.name) === normName(name)) || rows.find(r => f && r.id === f.id);
        if (!rec || rec.status === 'only_ours') return;
        row.classList.add(rec.status === 'diff' ? 'nc-row-diff' : rec.status === 'partial' ? 'nc-row-partial' : 'nc-row-ok');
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
        const a = card.querySelector('a.card-type-and-title[href]') || card.querySelector('a[href*="/neff/"]');
        if (!a) return;
        const href = (a.href || '').split('?')[0];
        if (!/\.html$/i.test(href) || seen.has(href)) return;
        seen.add(href);
        const title = clean((card.querySelector('.card-type-and-title__title') || {}).textContent || a.getAttribute('title') || a.textContent);
        let models = modelsFromUrl(new URL(href, location.origin).pathname);
        if (!models.length) models = modelsFromTitle(title);
        products.push({ href, title, models, isSet: /complects/.test(href), specs: {} });
    });
    const N = products.length; if (!N) return { products: [], rows: [] };
    const rows = [];
    document.querySelectorAll(CMP_ROW).forEach(row => {
        const nEl = row.querySelector(CMP_NAME); if (!nEl) return;
        const name = clean(textOf(nEl)).replace(/:$/, '');
        const cells = [...row.querySelectorAll(CMP_VAL)].slice(0, N);
        if (cells.length < N) return;
        cells.forEach((c, i) => { const v = cellValue(c); if (v && products[i].specs[name] == null) products[i].specs[name] = v; });
        rows.push({ name, cells });
    });
    return { products, rows };
}
function highlightCompare(parsed, items) {
    document.querySelectorAll(CMP_VAL).forEach(c => { c.classList.remove('nc-cell-ok', 'nc-cell-diff', 'nc-cell-partial'); c.querySelectorAll('.nc-inline').forEach(n => n.remove()); });
    parsed.rows.forEach(pr => {
        const f = findField(pr.name);
        pr.cells.forEach((cell, i) => {
            const it = items[i]; if (!it) return;
            const rec = it.rows.find(r => normName(r.name) === normName(pr.name)) || it.rows.find(r => f && r.id === f.id);
            if (!rec || rec.status === 'only_ours') return;
            cell.classList.add(rec.status === 'diff' ? 'nc-cell-diff' : rec.status === 'partial' ? 'nc-cell-partial' : 'nc-cell-ok');
            cell.appendChild(makeInline(rec));
        });
    });
}
/* ============================ CSV ============================ */
const csvEsc = v => '"' + String(v == null ? '' : v).replace(/\r\n|\r|\n/g, ' / ').replace(/"/g, '""') + '"';
function exportCsv() {
    if (!lastReport) return toast('Нет данных');
    const head = ['URL', 'Модель', 'Название', 'Локаль', 'Найдено в', 'Не найдено в', 'Поле', 'У нас', 'Оф. оригинал', 'Оф. перевод', 'Статус', 'Пояснение'];
    const lines = [head.map(csvEsc).join(';')];
    const push = (url, model, title, r) => lines.push([url, model, title, r.src || '', (r.localesFound || []).join(' '), (r.localesMissing || []).join(' '), r.name, r.ours, r.offDisplay || r.off, r.offTr || '', stLabel(r.status), r.explain || (r.notes || []).join(' | ')].map(csvEsc).join(';'));
    if (lastReport.type === 'product') lastReport.rows.forEach(r => push(lastReport.url, lastReport.models.join('+'), lastReport.title, r));
    else lastReport.items.forEach(it => it.rows.forEach(r => push(it.href, it.models.join('+'), it.title, r)));
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'neff-spec-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('CSV скачан');
}
/* ============================ ЗАПУСК ============================ */
async function runProduct() {
    const card = parseOurCard(document);
    const isSet = /complects/.test(location.pathname) || /^Комплект/i.test(card.title);
    let models = modelsFromUrl(location.pathname);
    modelsFromTitle(card.title).forEach(m => { if (!models.includes(m)) models.push(m); });
    models = models.filter(x => !models.some(y => y !== x && y.startsWith(x) && y.length === x.length + 1));
    setSt('wait', 'Сверка: ищу…');
    body.innerHTML = '<div class="nc-meta">Модель: <b>' + esc(models.join(' + ') || '—') + '</b>' + (isSet ? ' · комплект' : '') + '</div><div class="nc-meta" id="nc-step">Проверка оф. сайтов…</div>';
    const step = m => { const e = $('nc-step'); if (e) e.textContent = m; };
    const sources = [];
    for (const m of models) {
        let r;
        try { r = await Promise.race([loadOfficial(m, step), new Promise(res => setTimeout(() => res({ model: m, variants: [], missing: [], activeIndex: 0, checked: 0, found: false }), OVERALL_MS))]); }
        catch (e) { r = { model: m, variants: [], missing: [], activeIndex: 0, checked: 0, found: false }; }
        sources.push(r);
    }
    const rows = compareSpecs(card.specs, sources, isSet, card.grouped);
    highlightCard(rows);
    lastReport = { type: 'product', title: card.title, models, url: location.href, rows, sources, isSet, specs: card.specs, grouped: card.grouped, nOurs: Object.keys(card.specs).length };
    renderReport(); updateStatus(); $('nc-panel').classList.add('open');
}
async function runCompare() {
    setSt('wait', 'Сверка: сравнение…');
    body.innerHTML = '<div class="nc-meta">Читаю товары со страницы сравнения…</div>';
    let parsed = { products: [], rows: [] };
    for (let i = 0; i < 12; i++) { parsed = parseCompare(); if (parsed.products.length) break; await sleep(700); }
    if (!parsed.products.length) { body.innerHTML = '<div class="nc-warn">Товары для сравнения не найдены.</div>'; setSt('', 'Сверка NEFF'); return; }
    const items = [];
    for (let i = 0; i < parsed.products.length; i++) {
        const it = parsed.products[i];
        body.innerHTML = '<div class="nc-meta">Товар ' + (i + 1) + '/' + parsed.products.length + ': <b>' + esc(it.models.join('+') || it.title) + '</b></div><div class="nc-meta" id="nc-step">Проверка оф. сайтов…</div>';
        const step = m => { const e = $('nc-step'); if (e) e.textContent = m; };
        const sources = [];
        for (const m of it.models) { let r; try { r = await loadOfficial(m, step); } catch (e) { r = { model: m, variants: [], missing: [], activeIndex: 0, checked: 0, found: false }; } sources.push(r); }
        items.push({ href: it.href, title: it.title, models: it.models, rows: compareSpecs(it.specs, sources, it.isSet, null), sources, isSet: it.isSet, specs: it.specs });
    }
    highlightCompare(parsed, items);
    lastReport = { type: 'compare', items, parsed };
    renderReport(); updateStatus(); $('nc-panel').classList.add('open');
}
async function runNow() { $('nc-panel').classList.add('open'); if (location.pathname.includes('/compare/')) await runCompare(); else await runProduct(); }
(function init() {
    if (!/neff-centre\.ru$/.test(location.hostname)) return;
    const isCard = /\/neff\/.+\.html$/i.test(location.pathname), isCmp = location.pathname.includes('/compare/');
    if (!isCard && !isCmp) return;
    try { GM_registerMenuCommand('Сверить с NEFF', runNow); } catch (e) {}
    setSt('', 'Сверка NEFF v' + VER);
})();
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
   const css=make('style','ptn-style',`#nc-panel[data-ptn],.ptn-restore{--a:#ae2033;--t:#ededed;--p:#303030}
#nc-panel[data-ptn]{box-sizing:border-box!important;overflow:hidden!important;border-radius:17px!important;border:1px solid #85858555!important;box-shadow:0 18px 62px #0005!important;flex-direction:column!important;font-family:system-ui,Arial,sans-serif!important;max-height:min(86dvh,900px)!important;width:min(790px,calc(100vw - 24px))!important;right:12px!important;}
#nc-panel[data-ptn].open,#nc-panel[data-ptn]#gcv-panel:not(.gcv-collapsed){display:flex!important}
#nc-panel[data-ptn].gcv-collapsed{width:auto!important;max-width:96vw!important}
#nc-panel[data-ptn].gcv-collapsed .ptn-bar,#nc-panel[data-ptn].ptn-down,#nc-panel[data-ptn] .ptn-hidden,#nc-panel[data-ptn] .ptn-bar [hidden]{display:none!important}
#nc-panel[data-ptn]>:first-child{flex:none!important;display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#321820!important;border-bottom:3px solid #ae2033!important;padding:13px 15px!important;color:white!important}
#nc-panel[data-ptn]>:first-child :is(b,.logo,.gcv-title,strong,#ms3-summary-counts){color:white!important}
#nc-panel[data-ptn]>:first-child .logo,#nc-panel[data-ptn] :is(.gcv-run,#kb-run,#kd-run,.omk-run,#run){background:#ae2033!important;color:white!important;border:none!important;border-radius:9px!important}
#nc-panel[data-ptn] .ptn-scroll{min-height:0;overflow:auto!important;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#707070 transparent;overflow-wrap:anywhere}
#nc-panel[data-ptn] .ptn-bar{display:flex;flex-direction:column;flex:none;gap:8px;background:var(--p);padding:10px 12px;color:var(--t);border-bottom:1px solid #81818138}
#nc-panel[data-ptn] .ptn-line,#nc-panel[data-ptn] .ptn-links{display:flex;gap:6px;align-items:center;min-width:0;overflow-x:auto;scrollbar-width:thin}
#nc-panel[data-ptn] .ptn-line{flex-wrap:wrap}
#nc-panel[data-ptn] .ptn-line strong{margin-right:auto;letter-spacing:.07em;font:700 11px system-ui;color:inherit}
#nc-panel[data-ptn] button.ptn-btn,#nc-panel[data-ptn] button.ptn-link,#nc-panel[data-ptn] button.ptn-fold,.ptn-restore{box-sizing:border-box;cursor:pointer;appearance:none;font:600 12px/1.35 system-ui!important;text-transform:none!important;white-space:nowrap;letter-spacing:normal;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;padding:7px 10px!important;border-radius:8px!important;color:var(--t)!important;background:transparent!important;border:1px solid #90909064!important;height:auto!important;min-width:0}
#nc-panel[data-ptn] .ptn-links .ptn-btn{max-width:min(290px,70vw);overflow:hidden;text-overflow:ellipsis;display:block}
#nc-panel[data-ptn] .ptn-btn:hover,#nc-panel[data-ptn] .ptn-btn[aria-current=true],#nc-panel[data-ptn] button.ptn-link:hover,.ptn-restore{background:#555555!important;color:white!important;border-color:#777777!important}
#nc-panel[data-ptn] button.ptn-link{display:flex;margin-top:6px;gap:4px;padding:4px 7px!important;font-size:11px!important;color:#d9d9d9!important}
#nc-panel[data-ptn] button.ptn-fold{display:flex;width:100%;margin:12px 0 6px;justify-content:space-between;text-align:left;white-space:normal;background:var(--p)!important;border-left:4px solid #777777!important;padding:12px!important;font-size:14px!important}
#nc-panel[data-ptn] .ptn-fold:after{content:'−';margin-left:8px;font-size:18px}
#nc-panel[data-ptn] .ptn-fold[aria-expanded=false]:after{content:'+'}
#nc-panel[data-ptn] .ptn-model-select{font:500 12px system-ui!important;max-width:100%;width:100%;height:32px!important;box-sizing:border-box;color:var(--t)!important;background:var(--p)!important;border:1px solid #8181815c!important;padding:4px 8px;border-radius:7px}
.ptn-restore{position:fixed;right:14px;bottom:16px;z-index:2147483647;pointer-events:auto;box-shadow:0 6px 24px #0004;padding:12px 18px!important}
#nc-panel[data-ptn] table{overflow-wrap:anywhere}
#nc-panel[data-ptn] .gcv-list{max-height:none!important}
#nc-panel[data-ptn] .ptn-gcell{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px;border-bottom:1px solid #bdbdbd}
#nc-panel[data-ptn] .ptn-gcell small{display:block;color:#797979}
@media(max-width:600px),(max-height:520px){#nc-panel[data-ptn] .ptn-line strong{display:none}#nc-panel[data-ptn] .ptn-line{flex-wrap:nowrap}#nc-panel[data-ptn] .ptn-bar{gap:4px;padding:6px}#nc-panel[data-ptn] .ptn-fold{font-size:12px!important}#nc-panel[data-ptn] .ptn-scroll{padding:7px!important}#nc-panel[data-ptn]>:first-child{padding:7px!important;max-height:22dvh;overflow:auto}#nc-panel[data-ptn] .ptn-scroll table{min-width:480px}}

#nc-panel[data-ptn] .ptn-model-select{display:none}
#nc-panel[data-ptn] .ptn-links .ptn-btn{max-width:calc((100% - 18px)/4);min-width:min(100%,140px)}
#nc-panel[data-ptn] .ptn-links .ptn-btn:focus-visible,#nc-panel[data-ptn] .ptn-btn:focus-visible{outline:2px solid #bdbdbd;outline-offset:-2px}
@media(max-width:680px){#nc-panel[data-ptn] .ptn-model-select{display:block}#nc-panel[data-ptn] .ptn-model-select+.ptn-links{display:none}}

#nc-panel[data-ptn] .ptn-links{position:relative}
#nc-panel[data-ptn] .ptn-scroll{scroll-padding-top:8px}
#nc-panel[data-ptn] .ptn-model-select:focus-visible{outline:2px solid #bdbdbd}
#nc-panel[data-ptn] .ptn-line .ptn-btn:last-child{margin-left:auto}
#nc-panel[data-ptn] .ptn-fold:hover{border-color:#888888!important}
#nc-panel[data-ptn] .ptn-scroll[class*="ptn-scroll"] table{font-variant-numeric:tabular-nums}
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
       line.append(btn('− Свернуть окно',minimize));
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
})({"brand": "NEFF", "id": "nc", "accent": "#ae2033", "ink": "#321820", "light": false, "legacy": false, "version": "1.2.5", "file": "neff-spec-checker.user.js"});
