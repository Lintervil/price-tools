// ==UserScript==
// @name         Miele Store: сверка характеристик с официальными сайтами
// @namespace    miele-store.spec-checker
// @version      3.29.1
// @description  Сверяет miele-store.ru только с официальными сайтами Miele DE, UK, COM и KZ по кнопке; показывает источник каждого найденного параметра. Навигация по моделям и характеристикам, сворачивание отчёта.
// @match        https://miele-store.ru/*
// @match        https://www.miele-store.ru/*
// @match        https://miele.de/*
// @match        https://www.miele.de/*
// @match        https://miele.co.uk/*
// @match        https://www.miele.co.uk/*
// @match        https://miele.com/*
// @match        https://www.miele.com/*
// @match        https://miele.kz/*
// @match        https://www.miele.kz/*
// @connect      miele.de
// @connect      www.miele.de
// @connect      miele.co.uk
// @connect      www.miele.co.uk
// @connect      miele.com
// @connect      www.miele.com
// @connect      miele.kz
// @connect      www.miele.kz
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  let runPromise = null;
  let captureWatch = null;
  let compareRunPromise = null;
  function bootBadge(message, failed) {
    try {
      let box = document.getElementById('ms3-run-status');
      if (!box) {
        box = document.createElement('div');
        box.id = 'ms3-run-status';
        box.innerHTML = '<strong>Сверка Miele v3.29.1</strong><div class="ms3-run-status__text"></div><button type="button">Повторить</button>';
        box.style.cssText = 'position:fixed;left:16px;top:16px;z-index:2147483647;width:min(460px,calc(100vw - 32px));padding:10px 12px;border:1px solid #d6dce4;border-radius:12px;background:#fffaf0;color:#17212b;box-shadow:0 8px 24px #0003;font:13px Arial,sans-serif';
        document.documentElement.appendChild(box);
        const button = box.querySelector('button');
        if (button) {
          button.style.cssText = 'margin-top:8px;padding:4px 9px;border:1px solid #c8d6e6;border-radius:6px;background:#fff;color:#1457aa;cursor:pointer';
          button.hidden = true;
          button.addEventListener('click', () => { if (window.__ms3Run) window.__ms3Run(); });
        }
      }
      const textNode = box.querySelector('.ms3-run-status__text');
      if (textNode) textNode.textContent = message;
      box.style.background = failed ? '#fff6f5' : '#fffaf0';
      const action = box.querySelector('button');
      if (action) action.hidden = !failed;
    } catch (_) {}
  }
  function ensureLaunchButton(label, onClick) {
    let button = document.getElementById('ms3-launch');
    if (!button) {
      button = document.createElement('button');
      button.id = 'ms3-launch';
      button.type = 'button';
      button.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;padding:11px 16px;border:0;border-radius:999px;background:#111;color:#fff;font:600 13px Arial,sans-serif;cursor:pointer;box-shadow:0 6px 18px #0004';
      document.documentElement.appendChild(button);
    }
    button.textContent = label;
    button.onclick = () => {
      button.disabled = true;
      button.textContent = 'Сверяю…';
      Promise.resolve(onClick()).finally(() => {
        button.disabled = false;
        button.textContent = label;
      });
    };
    return button;
  }


  const CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
  const CACHE_PREFIX = 'miele_spec_v328_';
  const DRYER_MODELS = ['TWD640WP', 'TEC645WP', 'TWC640WP'];
  const KZ_SEARCH_API_KEY = 'F866ZOrfIXBfteOTpG1CKW0A7YO9YehT';
  const VERIFIED_PRODUCT_URLS = {
    WEI865WPS: ['https://www.miele.kz/ru/product/11420860/w1-stiral-naya-mashina-s-frontal-noy-zagruzkoy-wei865-wps-pwashitdosi9kg'],
    G5481SCVI: ['https://www.miele.kz/ru/product/11494720/polnovstraivaemaya-posudomoechnaya-mashina-45-sm-g-5481-scvi-sl-active-nerzhaveyushchaya-stal'],
    H7464BPX: [
      'https://www.miele.de/product/11105780/griffloser-backofen-h-7464-bpx-obsidianschwarz',
      'https://www.miele.co.uk/product/11093640/handleless-oven-h-7464-bpx-obsidian-black',
      'https://www.miele.kz/ru/product/11124760/dukhovoy-shkaf-s-fasadom-bez-ruchek-h-7464-bpx-chyornyy-obsidian',
    ],
    KM8462FR: ['https://www.miele.de/product/12911370/herdunabhangiges-induktionskochfeld-km-8462-fr'],
    DA2558: ['https://www.miele.de/product/10751620/luefterbaustein-da-2558-edelstahl'],
    CVA7440OBSW: [
      'https://www.miele.de/product/11164050/einbau-kaffeevollautomat-cva-7440-obsidianschwarz',
      'https://www.miele.co.uk/product/11164620/built-in-coffee-machine-cva-7440-obsidian-black',
      'https://www.miele.kz/ru/product/11165710/vstraivaemaya-kofemashina-cva-7440-chyornyy-obsidian',
    ],
    DG2840OBSW: [
      'https://www.miele.kz/ru/product/11132860/vstraivaemaya-parovarka-dg-2840-chyornyy-obsidian',
    ],
    DG2840CLST: [
      'https://www.miele.kz/ru/product/11132820/vstraivaemaya-parovarka-dg-2840-nerzh-stal--clst',
      'https://www.miele.de/product/11106310/einbau-dampfgarer-dg-2840-edelstahl-cleansteel',
    ],
    DG2840EDST: [
      'https://www.miele.kz/ru/product/11132820/vstraivaemaya-parovarka-dg-2840-nerzh-stal--clst',
      'https://www.miele.de/product/11106310/einbau-dampfgarer-dg-2840-edelstahl-cleansteel',
    ],
    SKCR3: [
      'https://www.miele.kz/ru/product/10515060/napol-nyy-bezmeshkovoy-pylesos-blizzard-cx1-excellence-powerline-belyy-lotos',
    ],
    SWDL0: [
      'https://www.miele.de/product/12887850/akku-staubsauger-triflex-hx3-cat-und-dog-obsidianschwarz',
      'https://www.miele.co.uk/product/12878410/cordless-stick-vacuum-cleaners-triflex-hx3-cat-and-dog-obsidian-black',
      'https://www.miele.de/product/12887880/akku-staubsauger-triflex-hx3-aqua-obsidianschwarz',
      'https://www.miele.de/product/12887890/akku-staubsauger-triflex-hx3-plus-aqua-obsidianschwarz',
    ],
    M2230SCOBSW: ['https://www.miele.de/product/11103410/einbau-mikrowellengerat-m-2230-sc-obsidianschwarz'],
    KWTUS7074F: ['https://www.miele.de/product/12519510/unterbau-weintemperierschrank-82-88cm-nischenhohe-kwtus-7074-f-obsidianschwarz-glas'],
    TWD640WP: ['https://www.miele.co.uk/product/12719170/t1-heat-pump-dryer-twd640wp-9kg'],
    TEC645WP: ['https://www.miele.co.uk/product/12719160/t1-heat-pump-dryer-tec645wp-8kg'],
    TWC640WP: ['https://www.miele.co.uk/product/12719120/t1-heat-pump-dryer-twc640wp-8kg'],
    WWI880WPS: ['https://www.miele.de/product/12397170/w1-waschmaschine-frontlader-wwi880-wps-125-gala-edition-lotosweiss'],
  };
  const OFFICIAL_SITES = [
    {
      id: 'de', label: 'DE · miele.de', tier: 1, host: 'miele.de',
      searches: (m) => [
        'https://www.miele.de/experience-api/v0/occ/miele-de/search/suggestions?lang=de_DE&searchText=' + encodeURIComponent(m),
        'https://www.miele.de/search?q=' + encodeURIComponent(m),
      ],
      browse: (m) => 'https://www.miele.de/search?q=' + encodeURIComponent(m),
    },
    {
      id: 'uk', label: 'UK · miele.co.uk', tier: 1, host: 'miele.co.uk',
      searches: (m) => [
        'https://www.miele.co.uk/experience-api/v0/occ/miele-gb/search/suggestions?lang=en_GB&searchText=' + encodeURIComponent(m),
        'https://www.miele.co.uk/search?q=' + encodeURIComponent(m),
      ],
      browse: (m) => 'https://www.miele.co.uk/search?q=' + encodeURIComponent(m),
    },
    { id: 'com', label: 'COM · miele.com', tier: 1, host: 'miele.com', searches: (m) => ['https://www.miele.de/search?q=' + encodeURIComponent(m)], browse: null },
    {
      id: 'kz', label: 'KZ · miele.kz', tier: 2, host: 'miele.kz',
      searches: (m) => [
        'https://www.miele.kz/experience-api/v0/occ/miele-kz/search/suggestions?lang=ru_KZ&searchText=' + encodeURIComponent(m),
        'https://www.miele.kz/ru/search?text=' + encodeURIComponent(m),
      ],
      browse: (m) => 'https://www.miele.kz/ru/search?text=' + encodeURIComponent(m),
    },
  ];
  const MODEL_VARIANT_ALIASES = {
    CVA7440OBSW: { base: 'CVA7440', appearance: /obsidian(?:\s*black|\s*schwarz)/i },
    M2230SCOBSW: { base: 'M2230SC', appearance: /obsidian(?:\s*black|\s*schwarz)/i },
  };
  const COLOR_SUFFIX_DEFS = [
    { suffix: 'OBSW', id: 'obsidian-black', pattern: /obsidian|обсидиан|ч[её]рн\w*\s+обсидиан/i },
    { suffix: 'BRWS', id: 'brilliant-white', pattern: /brillantwei[ßs]{1,2}|brilliant\s*white|бриллиантов\w*\s+бел|белый\s+бриллиант/i },
    { suffix: 'GRGR', id: 'graphite-grey', pattern: /graphitgrau|graphite\s*gr[ae]y|сер\w*\s+графит|графитов\w*\s+сер/i },
    { suffix: 'CLST', id: 'steel', pattern: /edelstahl|clean\s*steel|nerzh|нерж|сталь/i },
    { suffix: 'EDST', id: 'steel', pattern: /edelstahl|clean\s*steel|nerzh|нерж|сталь/i },
    { suffix: 'HGSW', id: 'black', pattern: /schwarz|black|ч[её]рн/i },
    { suffix: 'HGWS', id: 'white', pattern: /wei[ßs]{1,2}|white|бел/i },
    { suffix: 'SW', id: 'black', pattern: /schwarz|black|ч[её]рн/i },
    { suffix: 'WS', id: 'white', pattern: /wei[ßs]{1,2}|white|бел/i },
  ];
  const NON_CODE_SUFFIXES = new Set([
    'BLIZZARD', 'TRIFLEX', 'DUOFLEX', 'BOOST', 'SCOUT', 'COMPLETE', 'COMPACT', 'CLASSIC', 'GUARD',
    'EXCELLENCE', 'POWERLINE', 'POWELINE', 'ECOLINE', 'SILENCE', 'PARQUET', 'ALLERGY', 'COMFORT', 'TOTALCARE',
    'CAT', 'DOG', 'AQUA', 'FLEX', 'EDITION', 'GALA', 'LOTUS', 'WHITE', 'LOTOSWEISS', 'OBSIDIAN', 'BLACK',
    'GRAPHITE', 'GREY', 'GRAY', 'RED', 'MANGOROT', 'INOX', 'STEEL', 'CHROME', 'BRILLIANT',
    'ACTIVE', 'PLUS', 'PRO', 'HOME', 'CARE', 'EXTRA', 'HYGIENE', 'SOFT', 'STEAM', 'PURE', 'FRESH',
    'POWER', 'WASH', 'DRY', 'SPEED', 'SMART', 'SUPER', 'MAX', 'MINI',
  ]);
  const VARIANT_RULES = [
    { id: 'aqua', pattern: /\baqua\b|аква/i },
    { id: 'cat-dog', pattern: /\bcat\b|\bdog\b|шерст/i },
    { id: 'excellence', pattern: /\bexcellence\b/i },
    { id: 'parquet', pattern: /\bparquet\b|\bparkett\b|паркет/i },
    { id: 'allergy', pattern: /\ballerg/i },
    { id: 'silence', pattern: /\bsilence\b|тихий/i },
    { id: 'comfort', pattern: /\bcomfort\b|\bkomfort\b|комфорт/i },
    { id: 'totalcare', pattern: /\btotal\s*care\b/i },
    { id: 'flex', pattern: /\bflex\b|гибк/i },
    { id: 'plus', pattern: /\bplus\b|плюс/i },
    { id: 'pro', pattern: /\bpro\b|про\b/i },
    { id: 'obsidian-black', pattern: /черный\s*обсидиан|чёрный\s*обсидиан|chernyy[- ]obsidian|obsidian\s*black|obsidianschwarz|\bobsw\b/i },
    { id: 'brilliant-white', pattern: /бриллиантов\w*\s*бел\w*|белый\s*бриллиант|brilliant\s*white|brillantwei[ßs]{1,2}|\bbrws\b/i },
    { id: 'graphite-grey', pattern: /серый\s*графит|графитов\w*\s*сер\w*|seryj[- ]grafit|graphite\s*gr[ae]y|graphitgrau|\bgrgr\b/i },
    { id: 'steel', pattern: /нерж\w*\s*сталь|nerzh[- ]stal|clean\s*steel|stainless\s*steel|edelstahl|\bclst\b|\bedst\b/i },
    { id: 'lotus-white', pattern: /белый\s*лотос|belyy[- ]lotos|lotus\s*white|lotoswei[ßs]{1,2}/i },
    { id: 'red', pattern: /\bred\b|\brot\b|mangorot|красн/i },
  ];
  const R = (id, label, ours, official, kind, models) => ({ id, label, ours, official, kind: kind || 'text', models: models || null });
  const FIELD_RULES = [
    R('warranty', 'Гарантия', ['Гарантия'], ['Warranty', 'Гарантія']),
    R('country', 'Страна производства', ['Страна производства', 'Страна-производитель'], ['Країна-виробник', 'Країна виробництва', 'Made in'], 'country'),
    R('load_type', 'Тип загрузки', ['Тип загрузки'], ['Тип завантаження'], 'loadType'),
    R('drying_type', 'Тип сушки', ['Тип сушки'], ['Тип сушіння', 'Heat pump dryer', 'Heat-pump dryer'], 'dryingType'),
    R('dryer_control_type', 'Выбор программ', ['Выбор программ'], ['Control type'], 'control', DRYER_MODELS),
    R('condensate_tank', 'Емкость для сбора конденсата', ['Емкость для сбора конденсата'], ['Condensate container'], 'presence', DRYER_MODELS),
    R('stackable', 'Установка в колонну', ['Установка в колонну'], ['Можливість установки в колону з сушильною машиною', 'Suitable for stacking', 'Можно установить в колонну'], 'presence'),
    R('side_by_side', 'Установка бок о бок', ['Установка бок о бок (Side-by-Side)', 'Возможна установка бок о бок (side-by-side)'], ['Можливість установки Side-by-Side', 'Side-by-side', 'Side-by-Side fähig'], 'presence'),
    R('built_under', 'Встраивается под столешницу', ['Встраивается под столешницу', 'Возможность встраивания под столешницу'], ['Можливість установки під стільницю (82 см)', 'Can be built-under', 'Slot-in', 'Einbaugerät untergebaut', 'Встраивается под столешницу'], 'presence'),
    R('door_hinge', 'Дверной упор', ['Дверной упор', 'Расположение петель двери'], ['Дверний упор', 'Door hinge', 'Türanschlag', 'Дверные петли'], 'door'),
    R('series', 'Серия', ['Серия'], ['Серія', 'Product brand', 'Серия', 'Produktmarke'], 'series'),
    R('model_code', 'Модель / тип прибора', ['Модель'], ['Модель', 'Model', 'Produkttyp', 'Product type'], 'text'),
    R('color', 'Цвет прибора', ['Цвет прибора', 'Цвет', 'Цвет панели конфорок', 'Цвет корпуса'], ['Колір приладу', 'Appliance colour', 'Appliance color', 'Farbe der Glaskeramik', 'Цвет керамической поверхности', 'Цвет панели управления', 'Farbe', 'Gehäusefarbe', 'Frontfarbe', 'Gerätefarbe', 'Цвет прибора'], 'color'),
    R('trim_color', 'Цвет отделки', ['Цвет отделки'], ['Колір оздоблення', 'Control panel colour', 'Control panel color', 'Колір фурнітури'], 'color'),
    R('door_design', 'Дизайн дверцы', ['Дизайн дверцы'], ['Дизайн дверцят', 'Door design'], 'doorDesign'),
    R('panel_type', 'Тип панели управления', ['Тип панели управления', 'Панель управления'], ['Тип панелі управління', 'Control panel version', 'Версия панели управления'], 'panel'),
    R('load', 'Загрузка, кг', ['Загрузка, кг'], ['Максимальне завантаження білизни', 'Load in kg', 'Загрузка в кг'], 'number'),
    R('spin', 'Максимальная скорость отжима', ['Максимальная скорость отжима, об/мин'], ['Максимальна швидкість віджиання, об/хв', 'Макс. скорость отжима'], 'number'),
    R('electronic_control', 'Электронное управление', ['Электронное управление'], ['Електронне керування'], 'presence'),
    R('display', 'Дисплей / тип дисплея', ['Дисплей', 'Тип дисплея'], ['Дисплей', 'Тип дисплея', 'Anzeigefarbe', 'Цвет дисплея', 'Display'], 'display'),
    R('delay_start', 'Отсрочка старта', ['Отсрочка старта', 'Отложенный старт'], ['Відстрочка старту (до 24 год)', 'Delay start up to 24 hours', 'Отсрочка старта до 24 часов'], 'presence'),
    R('delay_hours', 'Время отсрочки старта', ['Время отсрочки старта, ч.', 'Время отсрочки старта, ч'], ['Відстрочка старту (до 24 год)', 'Delay start up to 24 hours', 'Отсрочка старта до 24 часов'], 'delayRange'),
    R('load_dosage_indicator', 'Индикатор загрузки и дозировки', ['Индикатор загрузки и рекомендации по дозировке'], [], 'presence'),
    R('powerwash', 'PowerWash', ['Интенсивная стирка 2.0 (PowerWash 2.0)'], ['Система Power Wash', 'Инновационная технология PowerWash'], 'presence'),
    R('quick_powerwash', 'QuickPowerWash', ['Быстрая интенсивная стирка (QuickPowerWash)'], ['Прання Quick Power', 'QuickPowerWash'], 'presence'),
    R('twindos', 'TwinDos', ['Автоматическое дозирование моющих средств'], ['Дозування Twin Dos', 'Система автоматического дозирования моющих средств TwinDos'], 'presence'),
    R('capdosing', 'CapDosing', ['Капсулы для стирки (CapDosing)'], ['Дозування Cap Dosing', 'Оптимальное дозирование CapDosing'], 'presence'),
    R('stains', 'Опция удаления пятен', ['Опция «Пятна»'], ['Опція видалення плям', 'Опция «Пятна»'], 'presence'),
    R('no_drain', 'Функция «Без слива»', ['Функция «Без слива»'], ['Функція «Без зливу»'], 'presence'),
    R('no_spin', 'Функция «Без отжима»', ['Функция «Без отжима»'], ['Функція «Без віджимання»', 'Функция «Без отжима»'], 'presence'),
    R('addload', 'AddLoad', ['Функция дозагрузки белья (AddLoad)', 'Дозагрузка белья (AddLoad)'], ['Add laundry (додати білизну в процесі)', 'AddLoad'], 'presence'),
    R('eco_feedback', 'EcoFeedback', ['Контроль расхода воды и энергии (EcoFeedback)'], ['Функція Consumption Dashboard', 'Оценка потребления'], 'presence'),
    R('auto_load', 'Автоматический контроль загрузки', ['Автоматический контроль загрузки'], ['Автоматичний контроль завантаження', 'Автоматическое распознавание загрузки'], 'presence'),
    R('imbalance', 'Контроль дисбаланса', ['Контроль дисбаланса'], ['Контроль дисбалансу'], 'presence'),
    R('water_meter', 'Счётчик расхода воды', ['Счётчик расхода воды'], ['Витратомір'], 'presence'),
    R('foam_control', 'Контроль пенообразования', ['Контроль пенообразования'], ['Контроль піноутворення', 'Регулирование пенообразования'], 'presence'),
    R('drum_light', 'Подсветка барабана', ['Подсветка барабана'], ['Підсвічування барабану', 'Drum lighting'], 'presence'),
    R('perfect_dry', 'PerfectDry', ['Безупречная сушка (PerfectDry)'], ['Технологія Perfect Dry', 'PerfectDry precision drying'], 'presence'),
    R('fragrance_dos', 'FragranceDos', ['Ароматизированные капсулы (FragranceDos) FragranceDos', 'Ароматизированные капсулы (FragranceDos)'], ['Ароматизатор Fragrance Dos/FragranceDos2', 'FragranceDos fragrance system'], 'presence'),
    R('drum_reverse', 'Реверс барабана', ['Реверс барабана'], ['Інтелектуальний реверс барабана', 'Intelligent drum reversal'], 'presence'),
    R('crease_protection', 'Защита от сминания', ['Защита от сминания'], ['Захист від зминання', 'Anti-crease'], 'presence'),
    R('pin_lock', 'Блокировка ПИН-кодом', ['Блокировка ПИН-кодом'], ['Блокування Пін-кодом', 'PIN-Code'], 'presence'),
    R('wash2dry', 'Wash2Dry', ['Стирка и сушка (Wash2Dry)'], ['Wash2Dry'], 'presence'),
    R('hygiene_dry', 'HygieneDry', ['Гигиеничная сушка (HygieneDry)'], ['HygieneDry'], 'presence'),
    R('drycare_40', 'DryCare 40', ['Бережная сушка 40 (DryCare 40)'], ['DryCare 40'], 'presence'),
    R('condensate_drain', 'Встроенный отвод конденсата', ['Встроенная система отвода конденсата'], ['Інтегрований злив конденсату', 'Integrated condensed water drainage'], 'presence'),
    R('remaining_time', 'Индикатор остаточного времени', ['Индикатор остаточного времени'], ['Time left display'], 'presence'),
    R('program_sequence_indicator', 'Индикатор выполнения программы', ['Индикатор выполнения программы'], ['Programme sequence indicator'], 'presence'),
    R('condensate_indicator', 'Индикация заполнения контейнера', ['Индикация «Вылить конденсат»', 'Индикатор заполнения пылесборника'], ['Empty out container indicator', 'Dustbag change indicator', 'Filterwechselanzeige', 'Индикатор замены пылесборника'], 'presence'),
    R('clean_filter_indicator', 'Индикация очистки фильтра', ['Индикация «Очистить фильтр»'], ['Clean filter indication'], 'presence'),
    R('dry_protect', 'Технология DryProtect', ['Технология экономии электроэнергии (DryProtect)'], ['DryProtect'], 'presence'),
    R('warm_air', 'Тёплый обдув DryFresh', ['Теплый обдув (DryFresh)', 'Тёплый обдув (DryFresh)'], ['Warm air/DryFresh'], 'presence'),
    R('program_count', 'Количество программ', ['Количество программ стирки', 'Количество программ'], ['__official_program_count'], 'number'),
    R('program_mix', 'Микс / синтетика', ['Микс / Синтетика'], ['Мікс', 'Синтетика', 'Смешанная'], 'presence'),
    R('program_auto_plus', 'Автоматическая +', ['Автоматическая +'], ['Автоматична +'], 'presence'),
    R('program_cotton', 'Хлопок', ['Хлопок'], ['Бавовна', 'Cottons', 'Cottons (coloureds)', 'Cottons arrow', 'Хлопок (цветное бельё)', 'Хлопок со стрелкой'], 'presence'),
    R('program_cotton_hygiene', 'Хлопок Гигиена', ['Хлопок Гигиена'], ['Бавовна Гігієна', 'Гігієна'], 'presence'),
    R('program_bedding', 'Постельное бельё', ['Постельное белье'], ['Постільна білизна', 'Bed linen'], 'presence'),
    R('program_delicates', 'Тонкое бельё', ['Тонкое белье', 'Деликатная'], ['Тонка білизна', 'Delicates', 'Функція делікатної сушки', 'Тонкое бельё'], 'presence'),
    R('program_shirts', 'Сорочки', ['Сорочки'], ['Сорочки', 'Shirts'], 'presence'),
    R('program_silk', 'Шёлк / ручная стирка', ['Шелк / Ручная стирка'], ['Шовк', 'Шёлк (изделия, требующие ручной стирки)'], 'presence'),
    R('program_wool', 'Шерсть / ручная стирка', ['Шерсть / Ручная стирка', 'Шерсть'], ['Вовна', 'Woollens handcare', 'Woollens', 'Изделия из шерсти (требующие ручной стирки)'], 'presence'),
    R('program_express20', 'Экспресс 20', ['Экспресс 20', 'Экспресс'], ['Експрес 20', 'Express'], 'presence'),
    R('program_dark', 'Тёмные вещи', ['Темные вещи'], ['Темні речі'], 'presence'),
    R('program_jeans', 'Джинсы', ['Джинсы'], ['Джинси'], 'presence'),
    R('program_outerwear', 'Верхняя одежда', ['Верхняя одежда'], ['Верхній одяг'], 'presence'),
    R('program_impregnation', 'Пропитывание', ['Пропитывание'], ['Просочення', 'Proofing'], 'presence'),
    R('program_sports', 'Спортивное бельё', ['Спортивное белье'], ['Спортивна білизна'], 'presence'),
    R('program_duvets', 'Перины', ['Перины'], ['Перини', 'Пуховые одеяла'], 'presence'),
    R('program_pillows', 'Подушки', ['Подушки'], ['Подушки'], 'presence'),
    R('program_down', 'Пуховики', ['Пуховики'], ['Пухові вироби', 'Пух'], 'presence'),
    R('program_curtains', 'Гардины', ['Гардины'], ['Гардини'], 'presence'),
    R('easy_iron', 'Лёгкое разглаживание', ['Легкое разглаживание'], ['Легке розгладжування', 'Minimum iron', 'Лёгкое разглаживание паром'], 'presence'),
    R('machine_clean', 'Очистка машины', ['Очистка машины'], ['Очищення машини'], 'presence'),
    R('new_items', 'Новые вещи', ['Новые вещи'], ['Нові речі', 'Новые изделия'], 'presence'),
    R('rinse_only', 'Только полоскание', ['Только полоскание'], ['Тільки полоскання'], 'presence'),
    R('starch', 'Накрахмаливание', ['Накрахмаливание'], ['Накрохмалювання', 'Отдельное полоскание/накрахмаливание'], 'presence'),
    R('drain_spin', 'Слив / отжим', ['Слив / Отжим'], ['Злив / віджим'], 'presence'),
    R('single_wash', 'SingleWash', ['Стирка одной вещи (SingleWash)'], ['Технологія SingleWash'], 'presence'),
    R('eco40', 'ECO 40–60', ['ЭКО (ECO 40–60)'], ['Бавовна Eco', 'ECO 40-60'], 'presence'),
    R('quiet', 'Особенно тихо', ['Особенно тихо'], ['Особливо тихо'], 'presence'),
    R('cold_wash', 'Стирка в холодной воде / 20°', ['Стирка при низкой температуре «Холодная» и «20°С»'], ['Холодне прання', 'Прання 20°'], 'presence'),
    R('allergo', 'AllergoWash', ['Антиаллергенная (AllergoWash)'], ['AllergoWash'], 'presence'),
    R('short', 'Короткая', ['Короткая'], ['Коротка'], 'presence'),
    R('soak', 'Замачивание', ['Замачивание'], ['Замочування'], 'presence'),
    R('prewash', 'Предварительная стирка', ['Предварительная'], ['Попереднє прання', 'Предварительная стирка'], 'presence'),
    R('more_water', 'Больше воды', ['Больше воды'], ['Більше води'], 'presence'),
    R('extra_rinse', 'Дополнительное полоскание', ['Дополнительный цикл полоскания'], ['Додаткове полоскання'], 'presence'),
    R('buzzer', 'Звуковой сигнал', ['Звуковой сигнал'], ['Зумер', 'Buzzer'], 'presence'),
    R('energy_class', 'Класс энергоэффективности', ['Класс энергоэффективности', 'Класс энергопотребления'], ['Клас енергоспоживання', 'Energy efficiency class (A+++ - D)', 'Energy efficiency class (A - G)', 'Energieeffizienzklasse (A+++ - D)', 'Energieeffizienzklasse (A - G)'], 'energyClass'),
    R('honeycomb_drum', 'Сотовый барабан', ['Сотовый барабан из нержавеющей стали', 'Сотовый барабан'], ['Тип барабана', 'Honeycomb drum'], 'honeycomb'),
    R('motor_type', 'Тип двигателя', ['Мотор', 'Тип двигателя'], ['Тип двигуна', 'Motor', 'Motor type', 'DuraLife motor', 'ProfiEco motor', 'Мотор DuraLife'], 'motor'),
    R('profi_eco', 'Мотор ProfiEco', ['Мотор ProfiEco'], ['Мотор Profi Eco'], 'presence'),
    R('autoclean', 'AutoClean', ['Отсек для моющих средств (AutoClean)'], ['Відсік для миючих засобів Auto Clean'], 'presence'),
    R('child_lock', 'Защита от детей', ['Блокировка для защиты от детей'], ['Захист від дітей'], 'presence'),
    R('leak', 'Система защиты от протечек', ['Система защиты от протечек'], ['Система захисту від протікання', 'Система защиты от протечек воды'], 'leak'),
    R('height', 'Высота', ['Высота, см'], ['__official_height_mm', 'Висота (см)', 'Висота приладу (см)', 'Висота (мм)', 'Размеры в мм (высота)', 'Высота прибора в мм', 'Dimensions in mm (height)', 'Height in mm', 'Gerätehöhe in mm', 'Höhe des Haubenkörpers in mm', 'Abmessungen in mm (Höhe)'], 'dimension'),
    R('width', 'Ширина', ['Ширина, см'], ['__official_width_mm', 'Ширина (см)', 'Ширина приладу (см)', 'Ширина (мм)', 'Размеры в мм (ширина)', 'Ширина прибора в мм', 'Dimensions in mm (width)', 'Width in mm', 'Gerätebreite in mm', 'Breite in mm', 'Abmessungen in mm (Breite)'], 'dimension'),
    R('depth', 'Глубина', ['Глубина, см'], ['__official_depth_mm', 'Глибина (см)', 'Глибина приладу (см)', 'Глибина (мм)', 'Размеры в мм (глубина)', 'Глубина прибора в мм', 'Dimensions in mm (depth)', 'Depth in mm', 'Gerätetiefe in mm', 'Tiefe in mm', 'Abmessungen in mm (Tiefe)'], 'dimension'),
    R('weight', 'Вес', ['Вес, кг'], ['Вага (кг)', 'Вес нетто, кг', 'Вес в кг', 'Weight in kg', 'Gewicht in kg', 'Nettogewicht in kg'], 'number'),
    R('power', 'Общая потребляемая мощность', ['Общая потребляемая мощность, кВт', 'Общая потребляемая мощность, Вт', 'Максимальная потребляемая мощность, Вт', 'Мощность, кВт', 'Мощность, Вт'], ['Общая потребляемая мощность, кВт', 'Загальна споживана потужність (кВт)', 'Gesamtanschlusswert in kW', 'Total rated load in kW', 'Номинальная потребляемая мощность в Вт', 'Nominal power consumption in W', 'Nennleistungsaufnahme in W', 'Max. Leistung in W'], 'power'),
    R('voltage', 'Напряжение', ['Напряжение, В'], ['Напряжение, В', 'Напруга (В)', 'Напруження (В)', 'Voltage in V', 'Spannung in V'], 'range'),
    R('frequency', 'Частота', ['Частота, Гц'], ['Частота, Гц', 'Частота (Гц)', 'Frequency in Hz', 'Frequenz in Hz'], 'range'),
    R('fuse_rating', 'Предохранитель', ['Предохранитель, А', 'Номинал предохранителя, А'], ['Номинал предохранителя, А', 'Absicherung in A', 'Fuse rating in A'], 'number'),
    R('cord_length', 'Длина сетевого кабеля', ['Длина сетевого кабеля, м', 'Длина сетевого шнура, м'], ['Довжина мережевого кабелю (м)', 'Length of supply lead in m', 'Length of electrical supply cable in m', 'Länge der elektrischen Zuleitung in m', 'Длина сетевого кабеля в м'], 'number'),
    R('oven_volume', 'Объём рабочей камеры', ['Объем, л', 'Объем рабочей камеры, л'], ["Об'єм робочої камери (л)", 'Garraumvolumen in l', 'Oven compartment volume in l', 'Объём рабочей камеры в л'], 'number'),
    R('oven_levels', 'Количество уровней приготовления', ['Количество уровней приготовления'], ['Кількість рівнів бічних напрямних', 'Anzahl der Einschubebenen', 'No. of shelf levels', 'Кол-во уровней боковых направляющих'], 'number'),
    R('oven_mode_count', 'Количество режимов работы', ['Количество режимов работы'], ['__official_mode_count'], 'number'),
    R('niche_height', 'Высота ниши для встраивания', ['Высота ниши для встраивания, см', 'Высота ниши, см'], ['__official_niche_height_mm', 'Висота ніші (см)', 'Висота вбудовування з мережевою коробкою (см)', 'Высота ниши, см', 'Minimale Nischenhöhe in mm', 'Nischenhöhe min. in mm', 'Nischenhöhe in mm min.'], 'dimension'),
    R('niche_width', 'Ширина ниши для встраивания', ['Ширина ниши для встраивания, см', 'Ширина ниши, см'], ['__official_niche_width_mm', 'Ширина ніші (см)', 'Внешние размеры выреза в мм (ширина) для встраивания заподлицо', 'Ausschnittmaße in mm (Breite) bei aufliegendem Einbau', 'Minimale Nischenbreite in mm', 'Nischenbreite min. in mm', 'Nischenbreite in mm min.'], 'dimension'),
    R('niche_depth', 'Глубина ниши для встраивания', ['Глубина ниши для встраивания, см', 'Глубина ниши, см'], ['__official_niche_depth_mm', 'Глибина ніші (см)', 'Глубина ниши, см', 'Ausschnittmaße in mm (Tiefe) bei aufliegendem Einbau', 'Nischentiefe in mm'], 'dimension'),
    R('niche_dimensions', 'Габариты ниши для встраивания', ['Габариты ниши для встраивания (В х Ш х Г), см', 'Габариты ниши (В х Ш х Г), см'], ['Nischenmaße (B x H x T) in mm', 'Niche dimensions (W x H x D) in mm', 'Размеры ниши (Ш x В x Г), в мм'], 'dimensionSet'),
    R('steam_temp_range', 'Регулировка температуры пароварки', ['Регулировка температуры пароварки, °C', 'Диапазон температур, °C'], ['Регулировка температуры пароварки в °C', 'Temperaturen Dampfgarbetrieb in °C', 'Steam cooking temperature in °C'], 'range'),
    R('steam_dual', 'Технология DualSteam', ['Технология приготовления на пару (DualSteam)', 'DualSteam'], ['DualSteam'], 'presence'),
    R('steam_external', 'Внешнее парообразование', ['Внешнее парообразование', 'Внешний парогенератор'], ['Внешнее парообразование', 'Externe Dampferzeugung', 'External steam generation'], 'presence'),
    R('steam_menu_cooking', 'Приготовление блюд меню', ['Приготовление блюд меню без смешивания вкусов и запахов'], ['Приготовление блюд меню без смешивания вкусов и запахов', 'Menügaren ohne Geschmacksübertragung', 'Menu cooking without transfer of taste'], 'presence'),
    R('steam_reduction', 'Функция отвода пара', ['Отвод пара', 'Функция отвода пара'], ['Dampfreduktion', 'Steam reduction'], 'presence'),
    R('steam_water_tank', 'Объём контейнера для воды', ['Объем контейнера для воды, л', 'Объем резервуара для воды, л'], ['Fassungsvermögen Wasserbehälter in l', 'Water container volume in l', 'Объём контейнера для воды в л'], 'number'),
    R('oven_timer', 'Таймер', ['Таймер', 'Кухонный будильник'], ['Таймер', 'Таймер обратного отсчёта', 'Kurzzeitwecker', 'Minute minder'], 'presence'),
    R('actual_temperature', 'Индикация фактической температуры', ['Индикация фактической температуры'], ['Індикація фактичної температури', 'Actual temperature display', 'Индикация фактической температуры'], 'presence'),
    R('steam_schedule', 'Программируемое время подачи пара', ['Программируемое время подачи пара'], ['Програмована за часом подача пари', 'Programmable timed steam injection'], 'presence'),
    R('personal_settings', 'Индивидуальные установки', ['Индивидуальные установки', 'Индивидуальные настройки (например, звуковые сигналы)'], ['Індивідуальні настройки', 'Індивідуальні установки', 'Individuelle Einstellmöglichkeiten (z.B. Signaltöne)', 'Individuelle Einstellungen'], 'presence'),
    R('automatic_programs', 'Автоматические программы', ['Автоматические программы'], ['Автоматичні програми', 'Automatikprogramme', 'Automatic programmes', 'Автоматические программы с возможностью индивидуальной настройки'], 'presence'),
    R('taste_control', 'TasteControl', ['Контроль готовности (TasteControl', 'Контроль готовности (TasteControl)'], ['TasteControl', 'Функція TasteControl'], 'presence'),
    R('crisp', 'Функция Crisp', ['Запекание до хрустящей корочки (Crisp function)'], ['Функція Crisp для утворення хрусткої скоринки', 'Crisp function', 'Функция Crisp function'], 'presence'),
    R('keep_warm', 'Поддержание тепла', ['Поддержание тепла', 'Функция поддержания тепла'], ['Функція "Збереження тепла"', 'Warmhalten', 'Keeping warm', 'Поддержание тепла'], 'presence'),
    R('quick_heat', 'Быстрый разогрев', ['Быстрый разогрев'], ['Функція "Швидке розігрівання"', 'Rapid heat-up', 'Быстрый подогрев'], 'presence'),
    R('roasting_automation', 'Автоматика жарения', ['Автоматика жарения'], ['Автоматичне смаження', 'Auto roast', 'Автоматика жарения'], 'presence'),
    R('mode_convection_plus', 'Конвекция плюс', ['Конвекция плюс'], ['Обдув +', 'Fan plus', 'Конвекция плюс'], 'presence'),
    R('mode_intensive_bake', 'Интенсивное выпекание', ['Интенсивное выпекание'], ['Інтенсивне випікання', 'Intensive bake'], 'presence'),
    R('mode_steam_convection', 'Конвекция с паром', ['Конвекция с паром'], ['Конвекція з парою', 'Moisture plus', 'Конвекция с паром'], 'presence'),
    R('mode_top_bottom', 'Верхний / нижний жар', ['Верхний/нижний жар'], ['Верхній / Нижній жар', 'Conventional heat', 'Верхний/нижний жар'], 'presence'),
    R('mode_steam_top_bottom', 'Конвекция с паром + верхний и нижний жар', ['Конвекция с паром + верхний и нижний жар'], ['Klimagaren mit Ober-/Unterhitze', 'Moisture plus with Conventional heat', 'Конвекция с паром + Верхний/нижний жар'], 'presence', ['H7464BPX']),
    R('oven_built_in', 'Встраиваемый духовой шкаф', ['Вид прибора'], ['Einbau-Backofen', 'Built-in oven', 'Встраиваемый духовой шкаф'], 'presence', ['H7464BPX']),
    R('oven_rails', 'Телескопические направляющие PyroFit', ['Количество уровней телескопических направляющих', 'Тип телескопических направляющих'], ['FlexiClip-Vollauszug PyroFit (Paar)', 'PyroFit FlexiClip runners', 'Телескопические направляющие FlexiClip с покрытием PyroFit'], 'presence', ['H7464BPX']),
    R('oven_baking_roasting_rack', 'Решётка для выпечки и запекания PyroFit', ['Противень и решётка для выпечки и запекания с покрытием Pyrofit'], ['Back- und Bratrost PyroFit', 'Baking and roasting rack PyroFit'], 'presence', ['H7464BPX']),
    R('oven_descaling_tablets', 'Таблетки для удаления накипи', ['Таблетки для удаления накипи'], ['Entkalkungstabletten', 'Descaling tablets', 'Таблетки для удаления накипи'], 'presence', ['H7464BPX']),
    R('mode_bottom', 'Нижний жар', ['Нижний жар'], ['Нижній жар', 'Bottom heat'], 'presence'),
    R('mode_grill', 'Гриль', ['Гриль'], ['Гриль'], 'presence'),
    R('mode_grill_fan', 'Гриль с обдувом', ['Гриль с обдувом'], ['Гриль з обдувом', 'Fan grill'], 'presence'),
    R('mode_defrost', 'Размораживание', ['Размораживание'], ['Розморожування', 'Defrosting'], 'presence'),
    R('pyrolysis', 'Пиролитическая очистка', ['Очистка'], ['Піроліз', 'Pyrolytic self-cleaning', 'Пиролитическая самоочистка'], 'presence'),
    R('airclean', 'Катализатор AirClean', ['Нейтрализация неприятных запахов (AirClean)'], ['Каталізатор без обігріву'], 'presence'),
    R('clean_glass', 'Дверца CleanGlass', ['Дверца из стекла (CleanGlass)'], ['Дверцята зі склом CleanGlass', 'CleanGlass door', 'CleanGlass Tür'], 'presence'),
    R('oven_light', 'Освещение камеры', ['Тип освещения'], ['Освітлення камери', 'Oven light', 'Освещение духового шкафа'], 'text'),
    R('residual_heat', 'Индикатор остаточного тепла', ['Использование остаточного тепла', 'Индикатор остаточного тепла'], ['Використання залишкового тепла', 'Restwärmeanzeige', 'Automatic residual heat utilisation'], 'presence'),
    R('telescopic_rails', 'Телескопические направляющие', ['Телескопические направляющие'], ['Телескопічні направляючі FlexiClip PyroFit', 'PyroFit FlexiClip runners', 'Телескопические направляющие FlexiClip с покрытием PyroFit'], 'presence'),
    R('side_runners', 'Съёмные боковые направляющие', ['Съёмные боковые направляющие с пиролитическим покрытием (PyroFit) (пара)'], ["З'ємні бічні стійки"], 'presence'),
    R('baking_tray', 'Противень PerfectClean', ['Противень для выпечки легкой очистки (PerfectClean)'], ['Деко для випікання PerfectClean', 'Baking tray with PerfectClean HBB 71', 'Backblech mit PerfectClean HBB 71'], 'number'),
    R('universal_tray', 'Универсальный противень PerfectClean', ['Универсальный противень с покрытием легкой очистки (PerfectClean)'], ['Універсальне деко PerfectClean', 'Universal tray with PerfectClean HUBB 71', 'Universalblech mit PerfectClean HUBB 71'], 'number'),
    R('soft_close', 'Плавное закрытие дверцы', ['Плавное закрытие дверцы (SoftClose)'], ['Softclose', 'SoftClose'], 'presence'),
    R('touch_open', 'Открывание касанием', ['Открывание касанием (Touch2Open)', 'Дизайн без ручки'], ['Touch2open'], 'presence'),
    R('cold_front', 'Холодный фронт', ['Система охлаждения прибора с холодным фронтом'], ['Холодний фронт', 'Appliance cooling system and touch-cool front', 'Gerätekühlsystem mit kühler Front'], 'presence'),
    R('shutdown', 'Защитное отключение', ['Защитное отключение', 'Защитный выключатель'], ['Захисне відключення', 'Sicherheitsausschaltung', 'Sicherheitsschalter', 'Safety switch-off'], 'presence'),
    R('start_lock', 'Блокировка запуска', ['Блокировка запуска'], ['Блокування запуску', 'Inbetriebnahmesperre'], 'presence'),
    R('pyrolysis_door_lock', 'Блокировка дверцы при пиролизе', ['Блокировка дверцы во время пиролитической чистки'], ['Блокування дверцят при піролізі', 'Door lock during pyrolytic cleaning', 'Блокировка дверцы во время пиролитической очистки'], 'presence'),
    R('thermoprobe', 'Термощуп', ['Термощуп'], ['Термощуп', 'Food probe'], 'presence'),
    R('capsules', 'Капсулы в комплекте', ['3 капсулы'], ['Капсули в комплекті'], 'number'),
    R('ultraphase', 'UltraPhase 1 и 2', ['Ультра фаза 1 и 2 (UltraPhase 1 и 2)'], ['UltraPhase 1 і 2 у комплекті'], 'presence'),
    R('cooktop_independent', 'Независимая установка', ['Тип'], ['Unabhängig vom Herd', 'Тип приладу', 'Независимая от плиты'], 'presence'),
    R('cooktop_heating', 'Вид нагрева', ['Вид нагрева'], ['Beheizungsart', 'Тип нагрева'], 'heating'),
    R('cooktop_material', 'Материал панели', ['Материал панели конфорок'], ['Elegante Glaskeramikoberfläche', 'Элегантная стеклокерамическая поверхность', 'Поверхня'], 'presence'),
    R('cooktop_installation', 'Способ установки панели', ['Особенности установки'], ['Aufliegender Einbau', 'Flächenbündiger Einbau', 'Встраивание заподлицо'], 'installation'),
    R('cooktop_frame', 'Рамка панели', ['Особенности дизайна'], ['Edelstahlrahmen'], 'presence'),
    R('cooktop_controls', 'Элементы управления', ['Элементы управления', 'Переключатели'], ['Bedienung über Sensortasten', 'Bedienung', 'Сенсорное управление', 'Тип управления', 'Тип керування', 'Bedienkonzept', 'Вибір налаштувань'], 'control'),
    R('cooktop_zone_count', 'Количество конфорок', ['Количество конфорок'], ['Anzahl der Kochzonen', 'Кількість конфорок / зон'], 'number'),
    R('cooktop_powerflex_zone_count', 'Количество объединённых зон PowerFlex', ['Количество объединенных зон (PowerFlex)'], ['Anzahl der Kochbereiche'], 'number'),
    R('cooktop_powerflex', 'Объединение конфорок PowerFlex', ['Объединение конфорок (PowerFlex)'], ['__official_powerflex'], 'presence'),
    R('cooktop_cookware_detection', 'Распознавание посуды', ['Распознавание посуды/размера посуды'], ['Topf- und Topfgrößenerkennung'], 'presence'),
    R('cooktop_stop_go', 'Пауза Stop&Go', ['Функция Паузы (Stop&Go)'], ['Stop&Go-Funktion', 'Функция Stop & Go'], 'presence'),
    R('cooktop_recall', 'Восстановление настроек', ['Функция восстановления параметров', 'Восстановление настроек (ReStart)'], ['Recall-Funktion', 'Функция восстановления параметров'], 'presence'),
    R('cooktop_auto_off', 'Автоматическое отключение конфорок', ['Автоматическое выключение всех конфорок'], ['Abschaltautomatik'], 'presence'),
    R('cooktop_boil_automation', 'Автоматика закипания', ['Автоматика закипания'], ['Ankochautomatik', 'Автоматика закипания'], 'presence'),
    R('cooktop_booster', 'Усиление мощности Booster', ['Усиление мощности (Booster)'], ['Max. Booster-Leistung in W'], 'presence'),
    R('cooktop_lock', 'Блокировка панели', ['Функция блокировки'], ['Verriegelungsfunktion'], 'presence'),
    R('cooktop_cooling_fan', 'Охлаждающий вентилятор', ['Встроенный охлаждающий вентилятор'], ['Integriertes Kühlgebläse'], 'presence'),
    R('cooktop_overheat_protection', 'Защита от перегрева', ['Защита от перегрева'], ['Überhitzungsschutz'], 'presence'),
    R('cooktop_hood_sync', 'Синхронизация с вытяжкой Con@ctivity', ['Синхронизация с вытяжкой (Con@ctivity)'], ['Automatikfunktion Con@ctivity'], 'presence'),
    R('gas_cooktop_grates', 'Решётки', ['Решетки'], ['Знімні чавунні решітки'], 'presence'),
    R('gas_cooktop_ignition', 'Автоматический электроподжиг', ['Автоматический электроподжиг'], ['Електропідпал однією рукою'], 'presence'),
    R('gas_cooktop_stop', 'Остановка подачи газа GasStop', ['Функция остановки подачи газа (GasStop)'], ['Функція Gas Stop'], 'presence'),
    // G 5481 SCVi dishwasher
    R('dishwasher_installation', 'Исполнение посудомоечной машины', ['Вид'], ['Полновстраиваемая посудомоечная машина'], 'dishwasherInstall', ['G5481SCVI']),
    R('dishwasher_width', 'Ширина посудомоечной машины', ['Тип'], ['Посудомоечная машина шириной 45 см'], 'dishwasherWidth', ['G5481SCVI']),
    R('dishwasher_control', 'Тип управления', ['Элементы управления'], ['Тип управления'], 'control', ['G5481SCVI']),
    R('dishwasher_drying_class', 'Класс сушки', ['Класс сушки'], ['Класс сушки'], 'energyClass', ['G5481SCVI']),
    R('dishwasher_noise', 'Уровень шума', ['Уровень шума, дБ'], ['Уровень шума во время работы в дБ, dB (A) re 1 pW'], 'number', ['G5481SCVI']),
    R('dishwasher_remaining_time', 'Индикатор остаточного времени', ['Индикатор остаточного времени'], ['Отображение оставшегося времени'], 'presence', ['G5481SCVI']),
    R('dishwasher_work_indicator', 'Индикатор работы', ['Контроль работы'], ['Индикатор контроля работы', 'Индикатор рабочего состояния'], 'text', ['G5481SCVI']),
    R('dishwasher_ecopower', 'Технология EcoPower', ['Экономичный расход (EcoPower)'], ['Технология EcoPower'], 'presence', ['G5481SCVI']),
    R('dishwasher_half_load', 'Половинная загрузка', ['Половинная загрузка'], ['Половинная загрузка'], 'presence', ['G5481SCVI']),
    R('dishwasher_quick_program', 'Программа QuickPowerWash', ['Быстрая интенсивная мойка (QuickPowerWash)'], ['QuickPowerWash'], 'presence', ['G5481SCVI']),
    R('dishwasher_eco_program', 'Программа ECO', ['ЭКО (ECO)'], ['Опция ECO'], 'presence', ['G5481SCVI']),
    R('dishwasher_auto_program', 'Автоматическая программа', ['Автоматическая'], ['Автоматическая'], 'presence', ['G5481SCVI']),
    R('dishwasher_intensive_program', 'Программа 75 °C', ['Интенсивная 75°С'], ['Интенсивная 75 °C'], 'presence', ['G5481SCVI']),
    R('dishwasher_delicate_program', 'Деликатная программа', ['Деликатная'], ['Деликатная'], 'presence', ['G5481SCVI']),
    R('dishwasher_short_option', 'Короткая опция', ['Экспресс / Быстрая / Короткая'], ['Короткая'], 'presence', ['G5481SCVI']),
    R('dishwasher_clean_option', 'Опция «Особенно чисто»', ['Особенно чисто'], ['Особенно чисто'], 'presence', ['G5481SCVI']),
    R('dishwasher_dry_option', 'Опция дополнительной сушки', ['Особенно сухо / С дополнительной сушкой'], ['С дополнительной сушкой'], 'presence', ['G5481SCVI']),
    R('dishwasher_closer', 'Доводчик ComfortClose', ['Доводчик'], ['Доводчик'], 'text', ['G5481SCVI']),
    R('dishwasher_hot_water', 'Подключение горячей воды', ['Подключение к системе горячего водоснабжения'], ['Подключение горячей воды'], 'presence', ['G5481SCVI']),
    R('dishwasher_cutlery_tray', 'Размещение столовых приборов', ['Размещение столовых приборов'], ['Размещение столовых приборов'], 'text', ['G5481SCVI']),
    R('dishwasher_basket', 'Конструкция коробов', ['Конструкция коробов'], ['Конструкция короба'], 'text', ['G5481SCVI']),
    R('dishwasher_leak', 'Защита от протечек', ['Защита от протечек'], ['Система Waterproof', 'Waterproof'], 'presence', ['G5481SCVI']),
    R('dishwasher_open_depth', 'Глубина при открытой дверце', ['Глубина прибора с открытой дверцей, см'], ['Глубина с открытой дверцей в см', 'Depth with door open in cm'], 'dimension', ['G5481SCVI']),
    R('dishwasher_front_min', 'Минимальный вес фасада', ['Мин.-макс. вес фронтальной панели, кг'], ['Мин. вес фронтальной панели в кг'], 'number', ['G5481SCVI']),
    R('dishwasher_front_max', 'Максимальный вес фасада', ['Мин.-макс. вес фронтальной панели, кг'], ['Макс. вес фронтальной панели в кг'], 'number', ['G5481SCVI']),
    R('dishwasher_niche_height_min', 'Минимальная высота ниши', ['Высота ниши, см'], ['Минимальная высота ниши в мм'], 'dimension', ['G5481SCVI']),
    R('dishwasher_niche_height_max', 'Максимальная высота ниши', ['Высота ниши, см'], ['Максимальная высота ниши в мм'], 'dimension', ['G5481SCVI']),
    R('dishwasher_niche_width_min', 'Минимальная ширина ниши', ['Ширина ниши, см'], ['Минимальная ширина ниши в мм'], 'dimension', ['G5481SCVI']),
    R('dishwasher_niche_width_max', 'Максимальная ширина ниши', ['Ширина ниши, см'], ['Максимальная ширина ниши в мм'], 'dimension', ['G5481SCVI']),
    R('dishwasher_niche_depth', 'Глубина ниши', ['Глубина ниши, см'], ['Глубина ниши в мм'], 'dimension', ['G5481SCVI']),
    R('dishwasher_water_pipe', 'Длина шланга подачи воды', ['Длина шланга подачи воды, м'], ['Длина шланга подачи воды, м'], 'number', ['G5481SCVI']),
    R('dishwasher_drain_pipe', 'Длина шланга слива воды', ['Длина шланга слива воды, м'], ['Длина шланга слива воды, м'], 'number', ['G5481SCVI']),
    R('dishwasher_phases', 'Количество фаз', ['Количество фаз'], ['Количество фаз'], 'number', ['G5481SCVI']),
    R('dishwasher_frequency', 'Частота электрического тока', ['Частота, Гц'], ['Стандарт частоты электрического тока'], 'number', ['G5481SCVI']),
    R('dishwasher_fuse', 'Предохранитель', ['Предохранитель, А'], ['Номинал предохранителя, А'], 'number', ['G5481SCVI']),
    // DA 2558 cooker hood
    R('hood_type', 'Тип вытяжки', ['Тип вытяжки'], ['Lüfterbaustein'], 'hoodType', ['DA2558']),
    R('hood_extraction_mode', 'Режим отвода воздуха', ['Режим отвода'], ['Art der Luftführung'], 'airMode', ['DA2558']),
    R('hood_recirculation_mode', 'Режим рециркуляции', ['Режим рециркуляции'], ['Art der Luftführung'], 'airMode', ['DA2558']),
    R('hood_controls', 'Элементы управления вытяжкой', ['Элементы управления'], ['Bedienung'], 'control', ['DA2558']),
    R('hood_speed_count', 'Количество обычных уровней мощности', ['Уровни мощности (кроме интенсивной ступени)'], ['Leistungsstufen (Anzahl ohne Boosterstufe)'], 'number', ['DA2558']),
    R('hood_booster', 'Интенсивная ступень', ['Интенсивная ступень мощности'], ['Boosterstufen'], 'presence', ['DA2558']),
    R('hood_afterrun', 'Остаточный ход мотора', ['Остаточный ход мотора'], ['Nachlaufzeit 5/15 Min.'], 'presence', ['DA2558']),
    R('hood_filter_indicator', 'Индикатор загрязнения фильтра', ['Индикатор загрязнения фильтра'], ['Anzeige Fettfilter-Sättigung'], 'presence', ['DA2558']),
    R('hood_filter_count', 'Количество жироулавливающих фильтров', ['Количество жироулавливающих фильтров из нержавеющей стали'], ['Anzahl spülmaschinengeeign. EDST-Metallfettfilter (10-lagig)'], 'number', ['DA2558']),
    R('hood_filter_dishwasher', 'Фильтр можно мыть в посудомоечной машине', ['Жироулавливающие фильтры можно мыть в посудомоечной машине'], ['Anzahl spülmaschinengeeign. EDST-Metallfettfilter (10-lagig)'], 'presence', ['DA2558']),
    R('hood_clean_cover', 'Покрытие CleanCover', ['Удобное для чистки покрытие внутренней части корпуса (CleanCover)'], ['Reinigungsfreundlicher Haubeninnenraum CleanCover'], 'presence', ['DA2558']),
    R('hood_led_lighting', 'Светодиодная подсветка', ['Подсветка'], ['__official_led_lighting'], 'presence', ['DA2558']),
    R('hood_double_fan', 'Вентилятор двойного действия', ['Вентилятор двойного действия'], ['Doppelseitig saugendes Gebläse'], 'presence', ['DA2558']),
    R('hood_conactivity', 'Синхронизация с варочной панелью Con@ctivity', ['Синхронизация с варочной панелью (Con@ctivity)'], ['Con@ctivity'], 'presence', ['DA2558']),
    R('hood_extraction_flow', 'Производительность отвода на первой ступени', ['Вытяжная мощность на 1 ступени, м³/ч'], ['Luftleistung Stufe 1 (m³/h) nach EN 61591'], 'number', ['DA2558']),
    R('hood_booster_flow', 'Производительность на интенсивной ступени', ['Вытяжная мощность на интенсивной ступени, м³/ч'], ['Luftleistung Boosterstufe 1 (m³/h) nach EN 61591'], 'number', ['DA2558']),
    R('hood_noise_low', 'Шум на первой ступени', ['Звуковая мощность на 1 ступени, дБ'], ['Schallleistung Stufe 1 (dB(A) re1pW) nach EN 60704-3'], 'number', ['DA2558']),
    R('hood_noise_booster', 'Шум на интенсивной ступени', ['Звуковая мощность на интенсивной ступени, дБ'], ['Schallleistung Boosterstufe 1 (dB(A) re1pW) n. EN 60704-3'], 'number', ['DA2558']),
    // CVA 7440 coffee machine
    R('coffee_built_in', 'Встраиваемая кофемашина', ['Вид'], ['Einbau-Kaffeevollautomat mit Bohnensystem', 'Built-in bean-to-cup coffee machine', 'Встраиваемая зерновая кофемашина'], 'coffeeBuiltIn', ['CVA7440OBSW']),
    R('coffee_bean_type', 'Кофемашина с зерновой системой', ['Тип'], ['Einbau-Kaffeevollautomat mit Bohnensystem', 'Built-in bean-to-cup coffee machine', 'Встраиваемая зерновая кофемашина'], 'coffeeBeanType', ['CVA7440OBSW']),
    R('coffee_design', 'Дизайн VitroLine', ['Дизайн'], ['VitroLine'], 'presence', ['CVA7440OBSW']),
    R('coffee_profiles', 'Профили пользователей', ['Программирование профилей пользователей'], ['Genießerprofile programmierbar', 'Programmable User profiles', 'Программирование профилей пользователей'], 'number', ['CVA7440OBSW']),
    R('coffee_program_standby', 'Программирование режима ожидания', ['Программирование времени режима ожидания'], ['Stand-by-Zeit programmierbar', 'Programmable standby time'], 'presence', ['CVA7440OBSW']),
    R('coffee_grind_size', 'Настройка степени помола', ['Настройка степени помола'], ['Mahlgrad einstellbar', 'Selectable grinder setting', 'Выбор настроек помола'], 'presence', ['CVA7440OBSW']),
    R('coffee_grind_amount', 'Настройка количества кофе', ['Программирование количества молотого кофе'], ['Mahlmenge programmierbar', 'Programmable amount of coffee', 'Программируемое количество кофе'], 'presence', ['CVA7440OBSW']),
    R('coffee_water_amount', 'Настройка количества воды', ['Программирование количества воды'], ['Wassermenge programmierbar', 'Programmable amount of water', 'Программируемое количество воды'], 'presence', ['CVA7440OBSW']),
    R('coffee_water_temperature', 'Настройка температуры воды', ['Программирование температуры заваривания'], ['Wassertemperatur programmierbar', 'Programmable water temperature', 'Программируемая температура воды'], 'presence', ['CVA7440OBSW']),
    R('coffee_milk_amount', 'Настройка количества молока', ['Программирование количества молока'], ['Milchmenge programmierbar', 'Amount of milk can be programmed', 'Программирование количества молока'], 'presence', ['CVA7440OBSW']),
    R('coffee_foam_amount', 'Настройка количества молочной пены', ['Программирование количества молочной пены'], ['Milchschaummenge programmierbar', 'Programmable amount of milk froth', 'Программирование количества молочной пены'], 'presence', ['CVA7440OBSW']),
    R('coffee_eco_mode', 'Режим Eco', ['Режим Эко (Eco)'], ['Energiesparender Eco-Mode einschaltbar', 'Energy-saving eco-mode selectable', 'Возможность выбора энергосберегающего режима Eco'], 'presence', ['CVA7440OBSW']),
    R('coffee_cupsensor', 'Датчик чашки CupSensor', ['датчик высоты чашки (CupSensor)'], ['CupSensor'], 'presence', ['CVA7440OBSW']),
    R('coffee_aromatic_system', 'Система AromaticSystemFresh', ['Система помола с раскрытием аромата кофе (AromaticSystem)'], ['AromaticSystemFresh', 'Система AromaticSystemFresh'], 'presence', ['CVA7440OBSW']),
    R('coffee_one_touch', 'Приготовление одним касанием', ['Кофе одним касанием (OneTouch)'], ['OneTouch Zubereitung', 'OneTouch preparation', 'Приготовление в одно касание OneTouch'], 'presence', ['CVA7440OBSW']),
    R('coffee_one_touch_two', 'Одновременное приготовление двух чашек', ['Одновременное приготовление двух чашек'], ['OneTouch for Two Zubereitung', 'OneTouch for Two preparation', 'Функция OneTouch для приготовления двух порций'], 'presence', ['CVA7440OBSW']),
    R('coffee_double_shot', 'DoubleShot', ['Двойная крепость (DoubleShot)'], ['DoubleShot', 'Двойная крепость'], 'presence', ['CVA7440OBSW']),
    R('coffee_tea_timer', 'Таймер TeaTimer', ['Таймер для заваривания чая (TeaTimer)'], ['TeaTimer'], 'presence', ['CVA7440OBSW']),
    R('coffee_drink_amount', 'Объём напитка', ['Выбор размера порции напитка, мл'], ['Wählbare Getränkemengen in ml', 'Selectable beverage portion size in ml', 'Выбор размера порции напитка, мл'], 'range', ['CVA7440OBSW']),
    R('coffee_coffee_pot', 'Функция кофейника', ['Функция «Кофейник»'], ['Kaffeekanne', 'Coffee pot', 'Функция «Кофейник»'], 'presence', ['CVA7440OBSW']),
    R('coffee_tea_pot', 'Функция чайника', ['Функция «Чайник»'], ['Teekanne', 'Teapot', 'Функция «Чайник»'], 'presence', ['CVA7440OBSW']),
    R('coffee_prebrew', 'Предварительное заваривание', ['Предварительное заваривание'], ['Vorbrühen programmierbar', 'Pre-brewing programmable', 'Программируемое предварительное заваривание'], 'presence', ['CVA7440OBSW']),
    R('coffee_spout_height', 'Высота центральной насадки', ['Плавно регулируемая по высоте центральная насадка, см'], ['Höhenverstellbarer Getränkeauslauf in cm', 'Height adjustable central spout, range in cm', 'Height-adjustable serving spout in cm', 'Регулируемая по высоте центральная насадка в см'], 'range', ['CVA7440OBSW']),
    R('coffee_easyclick', 'Ёмкость для молока EasyClick', ['Легко извлекаемая емкость для молока (EasyClick)'], ['EasyClickMilchgefäß'], 'presence', ['CVA7440OBSW']),
    R('coffee_beans_count', 'Количество контейнеров для зёрен', ['Количество контейнеров для зерен'], ['Anzahl Bohnenbehälter', 'No. of bean containers', 'Кол-во контейнеров для зёрен'], 'number', ['CVA7440OBSW']),
    R('coffee_beans_capacity', 'Вместимость контейнеров для зёрен', ['Вместимость контейнера для зёрен, в граммах для каждого контейнера, гр'], ['Fassungsvermögen Bohnenbehälter gesamt in g', 'Bean container capacity, total in g', 'Вместимость контейнера для зёрен, всего в граммах'], 'sum', ['CVA7440OBSW']),
    R('coffee_water_capacity', 'Вместимость ёмкости для воды', ['Вместимость ёмкости для воды, л'], ['Fassungsvermögen Wassertank in l', 'Capacity of water container in l', 'Вместимость ёмкости для воды в л'], 'number', ['CVA7440OBSW']),
    R('coffee_milk_capacity', 'Вместимость ёмкости для молока', ['Емкость для молока, л'], ['Fassungsvermögen Milchbehälter in l', 'Milk container capacity in l', 'Вместимость ёмкости для молока в л'], 'number', ['CVA7440OBSW']),
    R('coffee_grounds_capacity', 'Вместимость контейнера для отходов', ['Вместимость сборного контейнера, капсул'], ['Fassungsvermögen Restebehälter in Stück', 'Capacity of waste container in capsules', 'Вместимость сборного контейнера в капсулах'], 'number', ['CVA7440OBSW']),
    R('coffee_drip_capacity', 'Вместимость поддона для жидкости', ['Вместимость поддона для жидкости, л'], ['Fassungsvermögen Abtropfschale in l', 'Drip tray capacity in l', 'Вместимость поддона для жидкости'], 'number', ['CVA7440OBSW']),
    R('coffee_easy_access', 'Доступ к контейнерам', ['Лёгкий доступ к контейнерам'], ['Leicht zugängliche Versorgungsbehälter'], 'presence', ['CVA7440OBSW']),
    R('coffee_grinder', 'Коническая кофемолка', ['Мельница, сохраняющая аромат кофе при помоле'], ['Kegelmahlwerk zur Erhaltung des Geschmacks'], 'presence', ['CVA7440OBSW']),
    R('coffee_comfort_door', 'Дверца ComfortDoor', ['Комфортная дверца (ComfortDoor)'], ['ComfortDoor'], 'presence', ['CVA7440OBSW']),
    R('coffee_hidden_handle', 'Скрытая ручка', ['Скрытая ручка'], ['Versteckter Türgriff'], 'presence', ['CVA7440OBSW']),
    R('coffee_cup_light', 'Подсветка чашек', ['Подсветка чашек'], ['BrilliantLight'], 'presence', ['CVA7440OBSW']),
    R('coffee_manual_descaling', 'Ручное удаление накипи', ['Удаление накипи вручную'], ['Manuelle Entkalkung'], 'presence', ['CVA7440OBSW']),
    R('coffee_milk_rinse', 'Промывание трубки подачи молока', ['Автоматическое промывание трубки подачи молока из ёмкости для воды'], ['Automatische Spülung der Milchleitung aus dem Wassertank'], 'presence', ['CVA7440OBSW']),
    R('coffee_cleaning_programs', 'Программы очистки', ['Удобные программы очистки'], ['Komfortable Reinigungsprogramme', 'Convenient cleaning programmes'], 'presence', ['CVA7440OBSW']),
    R('coffee_auto_rinse', 'Автоматическое промывание', ['Функция автоматического промывания'], ['Automatische Spülfunktion'], 'presence', ['CVA7440OBSW']),
    R('coffee_comfort_clean', 'ComfortClean', ['Комфортная очистка (ComfortClean)'], ['ComfortClean'], 'presence', ['CVA7440OBSW']),
    R('coffee_removable_milk_line', 'Съёмная трубка подачи молока', ['Съёмная трубка подачи молока'], ['Entnehmbare Milchleitung'], 'presence', ['CVA7440OBSW']),
    R('coffee_removable_brew_unit', 'Съёмный блок заваривания', ['Съёмный блок заваривания'], ['Entnehmbare Brüheinheit'], 'presence', ['CVA7440OBSW']),
    R('coffee_water_hardness', 'Настройка жёсткости воды', ['Регулируемая жёсткость воды'], ['Wasserhärte einstellbar', 'Programmable water hardness', 'Программируемая жёткость воды'], 'presence', ['CVA7440OBSW']),
    R('coffee_lock', 'Блокировка запуска', ['Блокировка запуска'], ['Inbetriebnahmesperre', 'System lock'], 'presence', ['CVA7440OBSW']),
    R('coffee_switch_on', 'Настройка времени включения', ['Настройка времени включения/выключения'], ['Einschaltzeit programmierbar', 'Programmable switch-on time', 'Программирование времени включения'], 'presence', ['CVA7440OBSW']),
    R('coffee_switch_off', 'Настройка времени выключения', ['Настройка времени включения/выключения'], ['Ausschaltzeit programmierbar', 'Programmable switch-off time', 'Программирование времени выключения'], 'presence', ['CVA7440OBSW']),
    R('coffee_program_settings', 'Программируемые настройки', ['Программируемые настройки'], ['Individuelle Einstellungen', 'Programmable settings', 'Программируемые настройки'], 'presence', ['CVA7440OBSW']),
    R('coffee_clock_display', 'Индикация текущего времени', ['Индикация даты и времени'], ['Tageszeitanzeige', 'Time of day display', 'Индикация текущего времени'], 'presence', ['CVA7440OBSW']),
    R('coffee_date_display', 'Индикация даты', ['Индикация даты и времени'], ['Anzeige Datum', 'Date display', 'Индикация даты'], 'presence', ['CVA7440OBSW']),
    R('coffee_appliance_dimensions', 'Размеры кофемашины', ['Размер, мм'], ['Gerätemaße (B x H x T) in mm', 'Appliance dimensions (W x H x D) in mm', 'Размеры прибора (Ш x В x Г), в мм'], 'dimensionSet', ['CVA7440OBSW']),
    R('coffee_open_depth', 'Глубина с открытой дверцей', ['Глубина с открытой дверцей, см'], ['Tiefe bei geöffneter Tür in cm', 'Depth with door open in cm', 'Глубина с открытой дверцей в см'], 'dimension', ['CVA7440OBSW']),
    R('coffee_fuse', 'Предохранитель', ['Предохранитель, A'], ['Absicherung in A', 'Fuse rating in A', 'Номинал предохранителя, А'], 'number', ['CVA7440OBSW']),
    R('coffee_phases', 'Количество фаз', ['Количество фаз'], ['Phasenanzahl', 'Number of phases', 'Количество фаз'], 'number', ['CVA7440OBSW']),
    R('coffee_milk_container', 'Стеклянная ёмкость для молока', ['Стеклянная ёмкость для молока'], ['Milchbehälter aus Glas'], 'presence', ['CVA7440OBSW']),
    R('coffee_descaling_tabs', 'Таблетки от накипи', ['Таблетки от накипи'], ['Entkalkungstabletten'], 'presence', ['CVA7440OBSW']),
    R('coffee_cleaning_tabs', 'Таблетки для очистки кофейных масел', ['Таблетки для очистки от кофейных масел'], ['Reinigungstabletten', 'Cleaning tablets'], 'presence', ['CVA7440OBSW']),
    R('coffee_milk_pipe_cleaner', 'Средство для очистки трубки молока', ['Чистящее средство для трубки подачи молока'], ['Reiniger für Milchleitungen'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_ristretto', 'Ристретто', ['Ристретто'], ['Ristretto einfach', 'Ristretto, single', 'Ристретто, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_espresso', 'Эспрессо', ['Эспрессо'], ['Espresso einfach', 'Espresso, single', 'Эспрессо, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_coffee', 'Кофе', ['Кофе'], ['Kaffee einfach', 'Coffee, single', 'Кофе, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_long_coffee', 'Кофе лонг', ['Кофе лонг'], ['Kaffee lang einfach', 'Long coffee, single', 'Кофе лунго, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_cappuccino', 'Капучино', ['Капучино'], ['Cappuccino einfach', 'Cappuccino, single', 'Капучино, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_latte_macchiato', 'Латте макиато', ['Латте макиато'], ['Latte Macchiato einfach', 'Latte macchiato, single', 'Латте макиато, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_hot_milk', 'Горячее молоко', ['Горячее молоко'], ['Heiße Milch einfach', 'Hot milk, single', 'Горячее молоко, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_milk_foam', 'Молочная пена', ['Молочная пена'], ['Milchschaum einfach', 'Milk froth, single', 'Молочная пена, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_espresso_macchiato', 'Эспрессо макиато', ['Эспрессо макиато'], ['Espresso Macchiato einfach', 'Espresso macchiato, single', 'Эспрессо макиато, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_cappuccino_italiano', 'Капучино Итальяно', ['Капучино Итальяно'], ['Cappuccino Italiano einfach', 'Cappuccino italiano, single', 'Капучино итальяно, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_flat_white', 'Флэт уайт', ['Флэт уайт (Flat white)'], ['Flat white einfach', 'Flat white, single', 'Flat White, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_cafe_au_lait', 'Кофе с молоком', ['Кофе с молоком (Café au lait)'], ['Café au lait einfach', 'Café au lait, single', 'Café au lait, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_caffe_latte', 'Кофе латте', ['Кофе латте'], ['Caffè Latte einfach', 'Caffè latte, single', 'Латте, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_americano', 'Кофе Американо', ['Кофе Американо'], ['Caffè americano einfach', 'Caffè americano, single', 'Американо, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_long_black', 'Кофе лонг черный', ['Кофе лонг черный (Long black)'], ['Long black einfach', 'Long black, single', 'Long Black, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_warm_water', 'Тёплая вода', ['Тёплая вода'], ['Warmwasser einfach', 'Warm water, single', 'Тёплая вода, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_hot_water', 'Горячая вода', ['Горячая вода'], ['Heißwasser einfach', 'Hot water, single', 'Горячая вода, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_black_tea', 'Чёрный чай', ['Чёрный чай'], ['Schwarzer Tee einfach', 'Black tea, single', 'Чёрный чай, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_herbal_tea', 'Травяной чай', ['Травяной чай'], ['Kräutertee einfach', 'Herbal tea, single', 'Травяной чай, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_fruit_tea', 'Фруктовый чай', ['Фруктовый чай'], ['Früchtetee einfach', 'Fruit tea, single', 'Фруктовый чай, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_green_tea', 'Зелёный чай', ['Зелёный чай'], ['Grüner Tee einfach', 'Green tea, single', 'Зелёный чай, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_white_tea', 'Белый чай', ['Белый чай'], ['Weißer Tee einfach', 'White tea', 'Белый чай, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_japanese_tea', 'Японский чай', ['Японский чай'], ['Japan Tee einfach', 'Japanese tea', 'Японский чай, одна порция'], 'presence', ['CVA7440OBSW']),
    R('coffee_beverage_chai_latte', 'Чай латте', ['Чай латте'], ['Chai Latte einfach', 'Chai latte', 'Чай латте, одна порция'], 'presence', ['CVA7440OBSW']),
    // Vacuum cleaners (cordless, bagless & bagged)
    R('vacuum_3in1', 'Тип пылесоса / конструкция 3 в 1', ['Тип пылесоса'], ['3in1 - Design', '3-in-1 design'], 'presence', ['SWDL0']),
    R('vacuum_battery_power', 'Питание от аккумулятора', ['Источник питания', 'Работа от аккумулятора'], ['Austauschbarer Li-Ion Akku', 'Exchangeable Li-Ion battery'], 'presence', ['SWDL0']),
    R('vacuum_suction_control', 'Электронная регулировка мощности', ['Электронная регулировка мощности', 'Регулировка мощности'], ['Elektronische Saugkraftregulierung', 'Electronic suction power control', 'Электронная регулировка мощности'], 'presence'),
    R('vacuum_power_display', 'Наличие дисплея регулировки мощности', ['Световой дисплей для индикации мощности'], ['Elektronische Saugkraftregulierung', 'Electronic suction power control'], 'presence', ['SWDL0']),
    R('vacuum_power_levels', 'Количество ступеней мощности', ['Количество ступеней мощности'], ['Elektronische Saugkraftregulierung', 'Electronic suction power control'], 'number', ['SWDL0']),
    R('vacuum_boost', 'Режим Boost', ['Усиление мощности (Boost-Mode)'], ['Boost-Mode'], 'presence', ['SWDL0']),
    R('vacuum_vortex', 'Технология Vortex', ['Вихревая технология (Vortex)', 'Технология Vortex'], ['Vortex-Technologie', 'Vortex Technology', 'Технология Vortex'], 'presence'),
    R('vacuum_parking', 'Система парковки', ['Система парковки для перерывов в уборке', 'Система парковки'], ['Park-System für Saugpausen', 'Park system for pauses during vacuuming', 'Система парковки для перерывов в уборке'], 'presence'),
    R('vacuum_brilliantlight', 'Подсветка BrilliantLight', ['Яркая подсветка (BrillantLight)'], ['Elektrobürste MultiFloor XXL mit Brilliant Light SEB 436', 'MultiFloor XXL SEB 436 electrobrush with BrilliantLight'], 'presence', ['SWDL0']),
    R('vacuum_filter', 'Фильтр выходящего воздуха', ['Фильтр выходящего воздуха'], ['Abluftfilter', 'Exhaust filter', 'Фильтр выходящего воздуха'], 'text'),
    R('vacuum_dust_capacity', 'Объём пылесборника', ['Объем пылесборника / контейнера для сбора пыли, л', 'Объем пылесборника, л'], ['Staubbehältervolumen in l', 'Dustbag volume in l', 'Объём пылесборника в л', 'Объем контейнера для сбора пыли, л'], 'number'),
    R('vacuum_radius', 'Радиус действия', ['Радиус действия, м'], ['Operating radius in m', 'Aktionsradius in m', 'Радиус действия в м', 'Радиус действия, м'], 'number'),
    R('vacuum_click2open', 'Click2open', ['Легкое извлечение контейнера (Click2open)', 'Click2open'], ['Click2open'], 'presence'),
    R('vacuum_comfort_handle', 'Ручка Comfort', ['Ручка Comfort', 'Эргономичная ручка'], ['Comfort-Handgriff', 'Comfort handle', 'Ручка Comfort'], 'presence'),
    R('vacuum_telescopic_tube', 'Телескопическая трубка', ['Телескопическая трубка', 'Всасывающая трубка'], ['Teleskoprohr', 'Telescopic suction tube', 'Comfort-Teleskoprohr', 'Comfort telescopic tube', 'Телескопическая трубка', 'Телескопическая трубка Comfort'], 'text'),
    R('vacuum_floorhead', 'Насадка для пола', ['Насадка для пола', 'Стандартная насадка'], ['Bodendüse', 'Floorhead', 'Насадка для пола'], 'text'),
    R('vacuum_parquet_brush', 'Паркетная щетка', ['Паркетная щетка', 'Щетка для паркета'], ['Parkettbürste', 'Parquet brush', 'Паркетная щетка', 'Паркетная щетка Parquet Twister'], 'presence'),
    R('vacuum_bumper', 'Бампер для защиты мебели', ['Бампер для защиты мебели'], ['Möbelschutzleiste', 'Furniture protection strip', 'Бампер для защиты мебели'], 'presence'),
    R('vacuum_comfortclean', 'ComfortClean', ['Комфортная уборка (ComfortClean)', 'Комфортная очистка (ComfortClean)'], ['ComfortClean'], 'presence'),
    R('vacuum_upholstery_nozzle', 'Насадка для мягкой мебели', ['Насадка для мягкой мебели'], ['Polsterdüse XL HX-UN', 'XL HX-UN upholstery nozzle', 'Polsterdüse', 'Upholstery nozzle', 'Насадка для мягкой мебели'], 'presence'),
    R('vacuum_crevice_nozzle', 'Щелевая насадка', ['Щелевая насадка'], ['Fugendüse HX-CN', 'HX-CN crevice nozzle', 'Fugendüse', 'Crevice nozzle', 'Щелевая насадка'], 'presence'),
    R('vacuum_electrobrush', 'Электрощётка', ['Электрощетка'], ['Elektrobürste MultiFloor XXL mit Brilliant Light SEB 436', 'MultiFloor XXL SEB 436 electrobrush with BrilliantLight'], 'presence', ['SWDL0']),
    R('vacuum_dusting_brush', 'Насадка для пыли', ['Насадка для пыли'], ['Saugpinsel HX-DB', 'HX-DB dusting brush', 'Saugpinsel', 'Dusting brush', 'Насадка для пыли'], 'presence'),
    R('vacuum_charger', 'Зарядное устройство', ['Зарядное устройство'], ['Netzteil', 'Power supply unit'], 'presence', ['SWDL0']),
    R('vacuum_noise', 'Уровень шума', ['Уровень шума, дБ'], ['Lautstärke in dB', 'Volume in dB', 'Sound power in dB(A) re 1 pW', 'Schallleistung in dB(A) re 1 pW', 'Уровень шума, дБ', 'Уровень шума в дБ'], 'number'),
    R('vacuum_runtime', 'Время работы', ['Продолжительность работы, мин'], ['Laufzeit LOW-Stufe PowerUnit solo', 'LOW level running time PowerUnit solo'], 'number', ['SWDL0']),
    R('vacuum_charge_time', 'Время зарядки', ['Время зарядки аккумулятора, мин'], ['Ladezeit in Min.', 'Recharging time in min.'], 'number', ['SWDL0']),
    R('vacuum_cleaning_area', 'Площадь уборки без подзарядки', ['Площадь уборки без подзарядки, кв. м.'], ['Flächenleistung in m²', 'Cleaning area in m²'], 'number', ['SWDL0']),
    R('vacuum_battery_type', 'Тип аккумулятора', ['Тип аккумулятора'], ['Akkutyp', 'Battery type'], 'text', ['SWDL0']),
    R('vacuum_battery_capacity', 'Ёмкость аккумулятора', ['Номинальная емкость аккумулятора, мА/ч'], ['Nennkapazität Akku in mAh', 'Nominal battery capacity in mAh'], 'number', ['SWDL0']),
    // M 2230 SC microwave
    R('microwave_type', 'Встраиваемая микроволновая печь', ['Тип'], ['Einbau-Mikrowellengerät'], 'microwaveType', ['M2230SCOBSW']),
    R('microwave_interior', 'Камера из нержавеющей стали', ['Рабочая камера из нержавеющей стали'], ['Edelstahl-Garraum'], 'presence', ['M2230SCOBSW']),
    R('microwave_light', 'Светодиодная подсветка камеры', ['Светодиодная подсветка'], ['Garraumbeleuchtung'], 'presence', ['M2230SCOBSW']),
    R('microwave_side_control', 'Боковое управление SideControl', ['Расположение панели управления'], ['SideControl'], 'presence', ['M2230SCOBSW']),
    R('microwave_cook_time', 'Программирование времени приготовления', ['Программируемое время приготовления пищи'], ['Programmierung Garzeitdauer'], 'presence', ['M2230SCOBSW']),
    R('microwave_clock', 'Индикация текущего времени', ['Индикация текущего времени'], ['Tageszeitanzeige'], 'presence', ['M2230SCOBSW']),
    R('microwave_quick_start', 'Быстрый старт', ['Быстрый старт'], ['Quick-Mikrowelle'], 'presence', ['M2230SCOBSW']),
    R('microwave_function', 'Функция микроволн', ['Микроволны'], ['Mikrowelle'], 'presence', ['M2230SCOBSW']),
    R('microwave_door_indicator', 'Индикатор открытой дверцы Door', ['Индикатор открытой дверцы (Door)'], ['Sicherheitssperre "Door"-Hinweis'], 'presence', ['M2230SCOBSW']),
    R('microwave_ventilation', 'Независимая вентиляция ниши', ['Независимая вентиляция ниши'], ['Nischenunabhängige Belüftung'], 'presence', ['M2230SCOBSW']),
    R('microwave_power_levels', 'Уровни мощности микроволн', ['Уровни мощности, Вт'], ['Mikrowellenleistungsstufen in W'], 'number', ['M2230SCOBSW']),
    R('microwave_turntable_diameter', 'Диаметр вращающегося поддона', ['Диаметр вращающегося поддона, см'], ['Durchmesser des Drehtellers in cm'], 'dimension', ['M2230SCOBSW']),
    R('microwave_turntable', 'Поворотный стол', ['Поворотный стол'], ['Drehteller'], 'presence', ['M2230SCOBSW']),
    // KWTUS 7074 F wine cabinet
    R('wine_cabinet_type', 'Винный холодильник', ['Вид'], ['Weinschrank'], 'presence', ['KWTUS7074F']),
    R('wine_built_in', 'Встраиваемая установка', ['Тип холодильника'], ['Einbaugerät'], 'wineBuiltIn', ['KWTUS7074F']),
    R('wine_uv_glass', 'Тонированная стеклянная дверь с УФ-фильтром', ['Тонированная стеклянная дверь с УФ-фильтром'], ['Getönte Glastür'], 'presence', ['KWTUS7074F']),
    R('wine_total_volume', 'Общий полезный объём', ['Общий полезный объем, л'], ['Gesamtnutzinhalt in l'], 'number', ['KWTUS7074F']),
    R('wine_volume', 'Объём винного шкафа', ['Полезный объем винного шкафа, л'], ['Weinzone in l'], 'number', ['KWTUS7074F']),
    R('wine_bottle_capacity', 'Вместимость бутылок', ['Вместимость винного шкафа в количестве бутылок бордо 0.75 л'], ['Platzangebot für die Anzahl von 0,75l Bordeauxflaschen'], 'number', ['KWTUS7074F']),
    R('wine_cooling', 'Система динамического охлаждения', ['Система охлаждения'], ['DynaCool'], 'presence', ['KWTUS7074F']),
    R('wine_dynacool', 'DynaCool', ['Динамическое охлаждение (DynaCool)'], ['DynaCool'], 'presence', ['KWTUS7074F']),
    R('wine_sabbath', 'Режим «Шаббат»', ['Режим «Шаббат»'], ['Sabbat-Modus'], 'presence', ['KWTUS7074F']),
    R('wine_control', 'Сенсорное управление FreshTouch', ['Элементы управления'], ['Bedienkonzept'], 'control', ['KWTUS7074F']),
    R('wine_shelves', 'Количество полок', ['Количество полок'], ['Anzahl Ablageflächen gesamt'], 'number', ['KWTUS7074F']),
    R('wine_wooden_shelves', 'Количество деревянных полок', ['Количество деревянных полок'], ['Anzahl der Roste'], 'number', ['KWTUS7074F']),
    R('wine_flexiframe', 'Полки FlexiFrame Plus', ['Количество деревянных регулируемых полок Плюс (FlexiFrame Plus)'], ['Anzahl FlexiFrame Roste'], 'number', ['KWTUS7074F']),
    R('wine_back_wall', 'Сухая задняя стенка', ['Сухая задняя стенка'], ['Trockene Rückwand'], 'text', ['KWTUS7074F']),
    R('wine_acoustic_door_alarm', 'Акустический сигнал открытой двери', ['Акустический сигнал открытой двери'], ['Akustischer Türalarm'], 'presence', ['KWTUS7074F']),
    R('wine_acoustic_temp_alarm', 'Акустический сигнал изменения температуры', ['Акустический сигнал изменения температуры'], ['Akustischer Temperaturalarm'], 'presence', ['KWTUS7074F']),
    R('wine_optical_door_alarm', 'Оптический сигнал открытой двери', ['Оптический сигнал открытой двери'], ['Optischer Türalarm'], 'presence', ['KWTUS7074F']),
    R('wine_optical_temp_alarm', 'Оптический сигнал изменения температуры', ['Оптический сигнал изменения температуры'], ['Optischer Temperaturalarm'], 'presence', ['KWTUS7074F']),
    R('wine_self_close', 'Функция SelfClose FlexiFrame', ['Безопасное закрытие (SelfClose)'], ['SelfClose FlexiFrame'], 'presence', ['KWTUS7074F']),
    R('wine_front_open', 'Открывание FrontOpen', ['Фронтальное открывание (FrontOpen)'], ['Türöffnungshilfe'], 'presence', ['KWTUS7074F']),
    R('wine_vibration', 'Вибрационно-устойчивое хранение', ['Компрессор с низким уровнем вибраций'], ['Vibrationsarme Lagerung'], 'presence', ['KWTUS7074F']),
    R('wine_temperature_zones', 'Количество температурных зон', ['Количество температурных зон'], ['Anzahl Temperaturzonen'], 'number', ['KWTUS7074F']),
    R('wine_climate_class', 'Климатический класс', ['Климатический класс'], ['Klimaklasse'], 'text', ['KWTUS7074F']),
    R('wine_air_clean_filter', 'Фильтр Active AirClean', ['Активный угольный фильтр (Active AirClean)'], ['Active AirClean Filter'], 'presence', ['KWTUS7074F']),
    R('wine_noteboard', 'Магнитная планка NoteBoard', ['Магнитная планка (NoteBoard)'], ['NoteBoard'], 'presence', ['KWTUS7074F']),
    R('article', 'Артикул', ['Артикул'], ['Артикул', 'Номер матеріалу', 'Materialnummer', 'Material number'], 'text'),
  ];
  const PRESENCE_VALUES = new Set(['есть', 'да', 'так', 'є', 'yes', 'ja', 'vorhanden', 'available', '+', '•', '✔', '✓', 'true']);
  const ABSENCE_VALUES = new Set(['нет', 'ні', 'no', 'nein', 'відсутня', 'відсутній', 'отсутствует', '-', '—', '–', 'false']);
  const VALUE_GROUPS = [
    { id: 'white-lotus', values: ['белый лотос', 'білий лотос', 'lotus white', 'lotosweiß', 'lotosweiss'] },
    { id: 'black-white-ring', values: ['черный обсидиан с белой окантовкой', 'чёрный обсидиан с белой окантовкой', 'obsidian black with white ring', 'obsidianschwarz mit weißem ring', 'obsidianschwarz mit weissem ring'] },
    { id: 'white-edition', values: ['белая коллекция', 'white edition', 'whiteedition', 't1 white edition'] },
    { id: 'chrome-edition', values: ['хромированная коллекция', 'chrome edition', 'chromeedition', 't1 chrome edition'] },
    { id: 'brilliant-white', values: ['бриллиантовый белый', 'белый бриллиант', 'brilliant white', 'brillantweiß', 'brillantweiss'] },
    { id: 'graphite-grey', values: ['серый графит', 'графитовый серый', 'graphite grey', 'graphite gray', 'graphitgrau'] },
    { id: 'obsidian-black', values: ['чёрный обсидиан', 'черный обсидиан', 'obsidian black', 'обсидиан блек', 'obsidianschwarz'] },
    { id: 'steel', values: ['нержавеющая сталь', 'нержавіюча сталь', 'нерж. сталь clst', 'нерж.сталь clst', 'stainless steel', 'edelstahl', 'cleansteel', 'clst', 'edst'] },
    { id: 'white', values: ['белый', 'білий', 'white', 'weiß', 'weiss'] },
    { id: 'gray', values: ['серый', 'серая', 'серое', 'серые', 'сірий', 'сіра', 'сіре', 'сірі', 'gray', 'grey', 'grau'] },
    { id: 'black', values: ['чёрный', 'черный', 'чорний', 'black', 'schwarz'] },
    { id: 'induction', values: ['индукционный', 'индукция', 'induction', 'induktion'] },
    { id: 'electric', values: ['электрический', 'электричество', 'electric', 'elektrisch'] },
    { id: 'gas', values: ['газовый', 'газова', 'gas', 'gasherd', 'gasbetrieb'] },
    { id: 'rotary-controls', values: ['поворотные', 'поворотный переключатель', 'поворотні перемикачі', 'rotary'] },
    { id: 'display-7segment', values: ['трехразрядный семисегментный', 'семисегментный', '7-сегментный', '7-segment', 'easysensor', '3-разрядный 7-сегментный', '3-digit 7-segment', '7-segment display', '7-segment-anzeige'] },
    { id: 'front-loader', values: ['фронтальная', 'фронтальне завантаження', 'front-loader', 'frontlader'] },
    { id: 'right', values: ['справа', 'правый', 'правий', 'right', 'rechts'] },
    { id: 'left', values: ['слева', 'левый', 'лівий', 'left', 'links'] },
    { id: 'germany', values: ['германия', 'німеччина', 'germany', 'deutschland'] },
    { id: 'czechia', values: ['чехия', 'чехія', 'czech republic', 'czechia', 'tschechien'] },
    { id: 'inverter', values: ['инверторный', 'інверторний', 'инвенторный', 'інвенторний', 'inverter'] },
    { id: 'honeycomb', values: ['сотовый барабан', 'стільниковий барабан', 'honeycomb drum', 'schontrommel'] },
  ];
  const OFFICIAL_PROGRAM_NAMES = [
    'Бавовна Eco', 'Прання Quick Power', 'Тонка білизна', 'Перини', 'Очищення машини', 'Нові речі',
    'Тільки полоскання', 'Mobilestart', 'Автоматична +', 'Делікатна', 'Експрес 20', 'Джинси', 'Вовна',
    'Шовк', 'Сорочки', 'Верхній одяг', 'Подушки', 'Гардини', 'Накрохмалювання', 'Просочення',
    'Спортивна білизна', 'Пухові вироби', 'Злив / віджим', 'Темні речі',
  ];
  const norm = (s) => String(s || '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/ё/g, 'е').replace(/(?:загрузка|loading)\s*\.{0,3}$/i, '').replace(/[«»"']/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const identity = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  function splitColorSuffix(model) {
    const compact = identity(model);
    if (!compact) return null;
    for (const def of COLOR_SUFFIX_DEFS) {
      if (!compact.endsWith(def.suffix)) continue;
      const base = compact.slice(0, -def.suffix.length);
      if (def.suffix.length === 2 && !/^[A-Z]{1,6}\d{3,5}(?:SC|BP|TC|DG|C)?$/.test(base)) continue;
      if (base.length >= 4 && /\d/.test(base)) {
        return { base, suffix: def.suffix, colorId: def.id, pattern: def.pattern };
      }
    }
    return null;
  }

  function formatSpacedCode(code) {
    const compact = identity(code);
    const family = compact.match(/^(GUARD|CLASSIC|COMPLETE|COMPACT|BLIZZARD|BOOST|TRIFLEX|DUOFLEX|SCOUT)([A-Z]{1,2}\d)$/);
    if (family) return family[1] + ' ' + family[2];
    const match = compact.match(/^([A-Z]{1,6})(\d{1,5})([A-Z][A-Z0-9]{0,9})?$/);
    return match ? [match[1], match[2], match[3]].filter(Boolean).join(' ') : compact;
  }

  function modelCandidates(text) {
    const src = String(text || '').toUpperCase().replace(/https?:\/\/\S+/g, ' ');
    const re = /(?:^|[^A-Z0-9])([A-Z]{1,6})\s*-?\s*(\d{1,5})(?:\s*[-) ]*\s*([A-Z][A-Z0-9]{0,9}))?(?=$|[^A-Z0-9])/g;
    const result = [];
    let m;
    while ((m = re.exec(src))) {
      if (/^(HTML|HTTP|MIELE|GOST|ECO)$/.test(m[1])) continue;
      const base = m[1] + m[2];
      if (base.length < 4 && !m[3]) continue;
      let suffix = m[3] || '';
      if (suffix && (NON_CODE_SUFFIXES.has(suffix) || (suffix.length > 5 && !/\d/.test(suffix)))) {
        suffix = '';
      }
      let variant = '';
      if (suffix && !/(OBSW|BRWS|GRGR|CLST|EDST)$/.test(suffix)) {
        variant = src.slice(re.lastIndex).match(/^\s*[-_ ]\s*(OBSW|BRWS|GRGR|CLST|EDST)(?=$|[^A-Z0-9])/)?.[1] || '';
      }
      const value = base + suffix + variant;
      if (!result.includes(value)) result.push(value);
      if ((suffix || variant) && !result.includes(base)) result.push(base);
    }
    const familyRe = /\b(GUARD|CLASSIC|COMPLETE|COMPACT|BLIZZARD|BOOST|TRIFLEX|DUOFLEX|SCOUT)\s+([A-Z]{1,2}\d)\b/g;
    while ((m = familyRe.exec(src))) {
      const value = m[1] + ' ' + m[2];
      if (!result.includes(value)) result.push(value);
    }
    return result;
  }

  function extractModel(text) {
    return modelCandidates(text).sort((a, b) => b.length - a.length)[0] || '';
  }

  function extractSeriesPhrases(text) {
    const src = String(text || '').replace(/https?:\/\/\S+/g, ' ').replace(/[-_/]+/g, ' ');
    const phrases = [];
    const re = /\b(Blizzard|Boost|Triflex|Duoflex|Complete|Compact|Classic|Guard|Scout)\s+([A-Za-z]{1,2}\d)(?:\s+(Excellence|PowerLine|EcoLine|Cat\s*(?:&|and|und)?\s*Dog|Parquet|Allergy|Silence|Comfort|TotalCare|Aqua|Flex|Plus|Pro))?/gi;
    let m;
    while ((m = re.exec(src))) {
      const series = (m[1] + ' ' + m[2]).replace(/\s+/g, ' ').trim();
      const full = m[3] ? (series + ' ' + m[3]).replace(/\s+/g, ' ').trim() : '';
      if (full && !phrases.some((p) => norm(p) === norm(full))) phrases.push(full);
      if (series && !phrases.some((p) => norm(p) === norm(series))) phrases.push(series);
    }
    return phrases;
  }

  function extractVariantTokens(text) {
    const src = String(text || '');
    return VARIANT_RULES.filter((rule) => rule.pattern.test(src)).map((rule) => rule.id);
  }

  function buildProductContext(info) {
    const model = info.model || '';
    const title = info.title || '';
    const href = info.href || '';
    const specs = info.specs || {};
    const colorSplit = splitColorSuffix(model);
    const combined = [model, title, href, specs['Серия'], specs['Цвет'], specs['Цвет прибора'], specs['Цвет корпуса']].filter(Boolean).join(' ');
    const articleRaw = specs['Артикул'] || '';
    const article = (String(articleRaw).match(/\b\d{7,9}\b/) || [''])[0];
    const seriesPhrases = extractSeriesPhrases(combined);
    const variantTokens = extractVariantTokens(combined);
    if (colorSplit && !variantTokens.includes(colorSplit.colorId)) variantTokens.push(colorSplit.colorId);
    return { model, baseModel: colorSplit ? colorSplit.base : '', colorSplit, title, href, specs, article, seriesPhrases, variantTokens };
  }

  function contextCacheSuffix(context) {
    if (!context) return '';
    const bits = [];
    if (context.article) bits.push('art' + context.article);
    if (context.variantTokens && context.variantTokens.length) bits.push(context.variantTokens.slice().sort().join('_'));
    return bits.length ? '_' + bits.join('_').toLowerCase().replace(/[^a-z0-9_]/g, '') : '';
  }

  function hasConflictingColor(text, context) {
    const colorIds = ['obsidian-black', 'brilliant-white', 'graphite-grey', 'steel', 'lotus-white', 'red'];
    const wantedColors = (context && context.variantTokens || []).filter((t) => colorIds.includes(t));
    if (!wantedColors.length) return false;
    const foundColors = extractVariantTokens(text).filter((t) => colorIds.includes(t));
    if (!foundColors.length) return false;
    return !foundColors.some((c) => wantedColors.includes(c));
  }

  function scoreVariantMatch(text, context) {
    if (!context) return 0;
    const src = String(text || '');
    let score = 0;
    if (context.article && src.includes(context.article)) score += 50;
    if (context.seriesPhrases) {
      context.seriesPhrases.forEach((phrase, idx) => {
        if (norm(src).includes(norm(phrase))) score += idx === 0 ? 15 : 8;
      });
    }
    const targetVariants = extractVariantTokens(src);
    (context.variantTokens || []).forEach((token) => {
      if (targetVariants.includes(token)) score += 12;
    });
    const exclusiveTokens = ['aqua', 'cat-dog', 'excellence', 'parquet', 'allergy', 'silence', 'obsidian-black', 'brilliant-white', 'graphite-grey', 'steel'];
    exclusiveTokens.forEach((token) => {
      const oursHas = (context.variantTokens || []).includes(token);
      const theirsHas = targetVariants.includes(token);
      if (oursHas && !theirsHas) score -= 8;
      if (!oursHas && theirsHas) score -= 12;
    });
    return score;
  }

  function modelSearchTerms(model, context) {
    const compact = identity(model);
    const list = [formatSpacedCode(compact), compact];
    const colorSplit = (context && context.colorSplit) || splitColorSuffix(compact);
    if (colorSplit) {
      list.push(formatSpacedCode(colorSplit.base), colorSplit.base);
    }
    if (context) {
      if (context.article) list.push(context.article);
      (context.seriesPhrases || []).forEach((phrase) => list.push(phrase));
    }
    return [...new Set(list.filter(Boolean))];
  }

  function exactModelMatch(expected, text, context) {
    const wanted = identity(expected);
    if (!wanted) return false;
    const candidates = modelCandidates(text).map(identity);
    if (candidates.includes(wanted)) return true;
    if (wanted.length >= 6 && identity(text).includes(wanted)) return true;
    const alias = MODEL_VARIANT_ALIASES[wanted];
    if (alias && candidates.includes(alias.base) && alias.appearance.test(String(text || ''))) return true;
    const colorSplit = (context && context.colorSplit) || splitColorSuffix(wanted);
    if (colorSplit && candidates.includes(colorSplit.base)) {
      if (!hasConflictingColor(text, context || { variantTokens: [colorSplit.colorId] })) return true;
    }
    if (context) {
      if (context.article && String(text || '').includes(context.article)) return true;
      if (context.seriesPhrases && context.seriesPhrases.length) {
        const primarySeries = context.seriesPhrases[0];
        if (norm(primarySeries).length >= 10 && norm(text).includes(norm(primarySeries)) && !hasConflictingColor(text, context)) return true;
      }
    }
    return false;
  }

  function textOf(el) {
    if (!el) return '';
    const clone = el.cloneNode(true);
    clone.querySelectorAll('script,style,svg,noscript,.tooltip,[class*="tooltip"],.ms3-spec-added').forEach((n) => n.remove());
    return clone.textContent.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function officialValueOf(el) {
    if (!el) return '';
    const labeled = [...(el.matches('[aria-label]') ? [el] : []), ...el.querySelectorAll('[aria-label]')]
      .map((node) => node.getAttribute('aria-label').trim())
      .find((value) => value && boolState(value) != null);
    return labeled || textOf(el);
  }

  function parseDealer(doc) {
    const map = {};
    doc.querySelectorAll('.characteristics__row').forEach((row) => {
      const name = textOf(row.querySelector('.characteristics__name'));
      const valueEl = row.querySelector('.characteristics__property');
      if (!name || !valueEl) return;
      if (map[name] != null) return;
      const list = valueEl.querySelector('ul');
      map[name] = list ? [...list.querySelectorAll('li')].map(textOf).join('; ') : textOf(valueEl);
    });
    return map;
  }

  function parseOfficial(doc) {
    const specs = {};
    const add = (name, value) => { if (name && value && specs[name] == null) specs[name] = value; };
    const shortDesc = textOf(doc.querySelector('.product_short_desc'));
    const title = textOf(doc.querySelector('h1')) || doc.title || '';
    const warranty = shortDesc.match(/(?:гарантія|warranty)\s*:?\s*(\d+\s*(?:рок(?:и|ів)?|рік|years?|jahr(?:e)?))/i);
    if (warranty) add('Гарантія', warranty[1]);
    if (/TasteControl/i.test(shortDesc)) add('TasteControl', 'Так');
    if (/DA\s*2558/i.test(title) && /LED[- ]Beleuchtung/i.test(textOf(doc.body))) add('__official_led_lighting', 'Ja');
    doc.querySelectorAll('.table__item').forEach((item) => {
      add(textOf(item.querySelector('.table__label, dt')), officialValueOf(item.querySelector('.table__value, dd')));
    });
    doc.querySelectorAll('tr.table__row').forEach((row) => {
      add(textOf(row.querySelector('.table__row-name')), officialValueOf(row.querySelector('.table__row-value')));
    });
    doc.querySelectorAll('details dl').forEach((dl) => {
      dl.querySelectorAll('dt').forEach((dt) => add(textOf(dt), officialValueOf(dt.nextElementSibling)));
    });
    doc.querySelectorAll('table tr').forEach((row) => {
      const cells = row.querySelectorAll('td');
      if (cells.length >= 2) add(textOf(cells[0]), officialValueOf(cells[1]));
    });
    Object.entries(specs).forEach(([name, value]) => {
      const n = norm(name);
      const nums = (String(value || '').replace(/,/g, '.').match(/\d+(?:\.\d+)?/g) || []).map(Number);
      if (nums.length < 3) return;
      const isWHD = /\(\s*(?:ш\s*[xх×]\s*в\s*[xх×]\s*г|w\s*[xх×]\s*h\s*[xх×]\s*d|b\s*[xх×]\s*h\s*[xх×]\s*t)\s*\)/i.test(name);
      const isHWD = /\(\s*(?:в\s*[xх×]\s*ш\s*[xх×]\s*г|h\s*[xх×]\s*w\s*[xх×]\s*d|h\s*[xх×]\s*b\s*[xх×]\s*t)\s*\)/i.test(name);
      if (!isWHD && !isHWD) return;
      const [w, h, d] = isWHD ? [nums[0], nums[1], nums[2]] : [nums[1], nums[0], nums[2]];
      if (/ниши|niche|nischenma/i.test(n)) {
        add('__official_niche_width_mm', String(w));
        add('__official_niche_height_mm', String(h));
        add('__official_niche_depth_mm', String(d));
      } else if (/прибор|appliance|gerät|gerat|размеры/i.test(n)) {
        add('__official_width_mm', String(w));
        add('__official_height_mm', String(h));
        add('__official_depth_mm', String(d));
      }
    });
    if ([...doc.querySelectorAll('.table__value, dd')].some((el) => /PowerFlex-Koch(?:zone|bereich)/i.test(textOf(el)))) {
      add('__official_powerflex', 'Ja');
    }
    const article = textOf(doc.querySelector('.art_single .sku') || doc.querySelector('.sku'));
    if (article) add('Артикул', article);
    const programNames = new Set(OFFICIAL_PROGRAM_NAMES.map(norm));
    doc.querySelectorAll('.accordion-item').forEach((section) => {
      const heading = textOf(section.querySelector('.accordion-item_head h5'));
      if (!/програм/i.test(heading)) return;
      const found = new Set();
      section.querySelectorAll('table tr').forEach((row) => {
        const cells = row.querySelectorAll('td');
        if (cells.length < 2) return;
        const name = textOf(cells[0]);
        if (programNames.has(norm(name)) && boolState(officialValueOf(cells[1])) === true) found.add(norm(name));
      });
      if (found.size) add('__official_program_count', String(found.size));
    });
    doc.querySelectorAll('table.technicalData tbody').forEach((section) => {
      if (!/программ/i.test(textOf(section.querySelector('th')))) return;
      const count = [...section.querySelectorAll('tr')].filter((row) => {
        const cells = row.querySelectorAll('td');
        return cells.length >= 2 && boolState(officialValueOf(cells[1])) === true;
      }).length;
      if (count) add('__official_program_count', String(count));
    });
    doc.querySelectorAll('.accordion-item').forEach((section) => {
      const heading = textOf(section.querySelector('.accordion-item_head h5'));
      if (!/режим/i.test(heading)) return;
      const found = new Set();
      section.querySelectorAll('table tr').forEach((row) => {
        const cells = row.querySelectorAll('td');
        if (cells.length >= 2 && boolState(officialValueOf(cells[1])) === true) found.add(norm(textOf(cells[0])));
      });
      if (found.size) add('__official_mode_count', String(found.size));
    });
    return { specs, title };
  }

  function getEntry(map, aliases) {
    for (const alias of aliases) {
      const found = Object.keys(map).find((name) => norm(name) === norm(alias));
      if (found && map[found] !== '') return { name: found, value: map[found] };
    }
    return null;
  }

  function boolState(value) {
    const n = norm(value).replace(/[.!:;,]+$/g, '');
    const yes = [...PRESENCE_VALUES].some((word) => n === word || n.startsWith(word + ' '));
    if (yes) return true;
    const no = [...ABSENCE_VALUES].some((word) => n === word || n.startsWith(word + ' '));
    return no ? false : null;
  }

  function canonicalValue(value, kind) {
    let n = norm(value).replace(/ё/g, 'е');
    if (kind === 'class') n = n.replace(/[а]/g, 'a').replace(/[в]/g, 'b').replace(/[с]/g, 'c').replace(/[е]/g, 'e');
    for (const group of VALUE_GROUPS) {
      if (group.values.some((word) => n.includes(norm(word)))) return group.id;
    }
    return n;
  }

  function numericValues(value) {
    return (String(value || '').replace(/,/g, '.').match(/\d+(?:\.\d+)?/g) || []).map(Number);
  }

  function numericMatch(a, b, tolerance) {
    if (!a.length || !b.length) return false;
    if (a.length === b.length) return a.every((value, i) => Math.abs(value - b[i]) < tolerance);
    if (a.length === 1 && b.length > 1) return a[0] >= Math.min(...b) - tolerance && a[0] <= Math.max(...b) + tolerance;
    if (b.length === 1 && a.length > 1) return b[0] >= Math.min(...a) - tolerance && b[0] <= Math.max(...a) + tolerance;
    return false;
  }

  function unitFactor(label, value, type) {
    const n = norm(label) + ' ' + norm(value);
    if (type === 'dimension') {
      if (/\bmm\b|мм|millimeters?/i.test(n)) return 1;
      if (/\bcm\b|см|centimeters?/i.test(n)) return 10;
      if (/\bm\b|метр/i.test(n)) return 1000;
    }
    if (type === 'power') {
      if (/\bkw\b|квт/i.test(n)) return 1;
      if (/\bw\b|вт/i.test(n)) return 0.001;
    }
    return null;
  }

  function dimensionEqual(a, b, aName, bName, asSet) {
    const A = numericValues(a);
    const B = numericValues(b);
    if (!A.length || !B.length) return false;
    const factorA = unitFactor(aName, a, 'dimension');
    const factorB = unitFactor(bName, b, 'dimension');
    if (factorA == null || factorB == null) {
      if (numericMatch(A, B, 0.6)) return true;
      return numericMatch(A.map((n) => n * 10), B, 1.5) || numericMatch(A, B.map((n) => n * 10), 1.5);
    }
    const scaledA = A.map((n) => n * factorA);
    const scaledB = B.map((n) => n * factorB);
    if (asSet) {
      scaledA.sort((x, y) => x - y);
      scaledB.sort((x, y) => x - y);
    }
    return numericMatch(scaledA, scaledB, 6);
  }

  function powerEqual(a, b, aName, bName) {
    const A = numericValues(a);
    const B = numericValues(b);
    if (!A.length || !B.length) return false;
    const factorA = unitFactor(aName, a, 'power');
    const factorB = unitFactor(bName, b, 'power');
    return factorA == null || factorB == null
      ? numericMatch(A, B, 0.051)
      : numericMatch(A.map((n) => n * factorA), B.map((n) => n * factorB), 0.01);
  }

  function energyGrades(value) {
    const source = String(value || '').toUpperCase();
    const normalizeGrade = (grade) => grade.replace(/А/g, 'A').replace(/В/g, 'B').replace(/С/g, 'C').replace(/Е/g, 'E');
    const old = source.match(/(?:СТАРЫЙ|СТАРОЕ|OLD|ALT)\s*([A-GАВСЕ](?:\+{1,3})?)/)?.[1] || '';
    const currentText = source.split(/\(|СТАРЫЙ|СТАРОЕ|OLD|ALT/)[0];
    const current = (currentText.match(/[A-GАВСЕ](?:\+{1,3})?/g) || []).map(normalizeGrade);
    return { current, old: old ? normalizeGrade(old) : '' };
  }

  function energyClassEqual(a, b, aName, bName, model) {
    const gradesA = energyGrades(a);
    const gradesB = energyGrades(b);
    const oldScaleA = /A\+{0,3}\s*[-–]\s*D/i.test(aName);
    const oldScaleB = /A\+{0,3}\s*[-–]\s*D/i.test(bName);
    if (oldScaleA || oldScaleB) {
      const gradeA = oldScaleA ? gradesA.current.at(-1) : gradesA.old;
      const gradeB = oldScaleB ? gradesB.current.at(-1) : gradesB.old;
      return !!gradeA && !!gradeB && gradeA === gradeB;
    }
    if (gradesA.current.some((grade) => gradesB.current.includes(grade))) return true;
    const legacyDryerGrade = gradesA.old || gradesB.old;
    if (DRYER_MODELS.includes(identity(model)) && legacyDryerGrade === 'A+++' && (gradesA.current.includes('C') || gradesB.current.includes('C'))) return true;
    return !gradesA.current.length && !gradesB.current.length && canonicalValue(a, 'text') === canonicalValue(b, 'text');
  }

  function controlValue(value) {
    const n = norm(value);
    for (const [id, pattern] of [
      ['smartselect', /smart\s*select/],
      ['singleslide', /single\s*slide/],
      ['easyselect', /easy\s*select/],
      ['directsensor', /directsensor/],
      ['easysensor', /easysensor/],
      ['freshtouch', /freshtouch/],
    ]) if (pattern.test(n)) return id;
    if (/tipptasten.*led|кноп\w*.*(?:светодиод|led)|touch\s*buttons?.*led/i.test(n)) return 'led-buttons';
    if (/кноп\w*|button|programmwahltaste/i.test(n)) return 'buttons';
    if (/сенсор\w*|sensor|touch/i.test(n)) return 'touch';
    return canonicalValue(value, 'text');
  }

  function labeledState(value, name, patterns, fallback) {
    const text = norm(String(value || '') + ' ' + String(name || ''));
    return patterns.some((pattern) => pattern.test(text)) ? fallback : '';
  }

  function valuesEqual(rule, a, b, aName, bName, model) {
    if (rule.kind === 'energyClass') {
      return energyClassEqual(a, b, aName, bName, model);
    }
    if (rule.kind === 'dimension' || rule.kind === 'dimensionSet') {
      return dimensionEqual(a, b, aName, bName, rule.kind === 'dimensionSet');
    }
    if (rule.kind === 'power') {
      return powerEqual(a, b, aName, bName);
    }
    if (rule.kind === 'sum') {
      const A = numericValues(a);
      const B = numericValues(b);
      return A.length > 0 && B.length > 0 && Math.abs(A.reduce((sum, n) => sum + n, 0) - B.reduce((sum, n) => sum + n, 0)) < 0.051;
    }
    if (rule.kind === 'control') {
      return controlValue(a) === controlValue(b);
    }
    if (rule.kind === 'dryingType') {
      const state = (value, name) => labeledState(value, name, [/heat[- ]pump|тепловой (?:насос|помп)/], 'heat-pump')
        || labeledState(value, name, [/конденсац|condensation/], 'condensation')
        || canonicalValue(value, 'text');
      return state(a, aName) === state(b, bName);
    }
    if (rule.kind === 'installation') {
      const state = (value, name) => labeledState(value, name, [/flächenbündig|flush|заподлицо|на уровне со столешницей|вровень/], 'flush')
        || labeledState(value, name, [/aufliegend|surface[- ]mounted|накладн/], 'surface')
        || canonicalValue(value, 'text');
      return state(a, aName) === state(b, bName);
    }
    if (rule.kind === 'panel') {
      const state = (value, name) => labeledState(value, name, [/полновстраиваем|полностью встраиваем|скрытая|fully[- ]integrated|vollintegriert/], 'integrated')
        || labeledState(value, name, [/наклонн|inclined|tilted/], 'inclined')
        || labeledState(value, name, [/прям(ая|ой)|straight/], 'straight')
        || canonicalValue(value, 'text');
      return state(a, aName) === state(b, bName);
    }
    if (rule.kind === 'dishwasherInstall') {
      const state = (value, name) => labeledState(value, name, [/полновстраиваем|полностью встраиваем|fully[- ]integrated|vollintegriert/], 'integrated')
        || canonicalValue(value, 'text');
      return state(a, aName) === state(b, bName);
    }
    if (rule.kind === 'dishwasherWidth') {
      const state = (value, name) => labeledState(value, name, [/узк|45\s*см|45\s*cm/], '45cm') || canonicalValue(value, 'text');
      return state(a, aName) === state(b, bName);
    }
    if (rule.kind === 'microwaveType' || rule.kind === 'coffeeBuiltIn' || rule.kind === 'wineBuiltIn') {
      const state = (value, name) => labeledState(value, name, [/встраиваем|built[- ]in|einbau/], 'built-in') || canonicalValue(value, 'text');
      return state(a, aName) === state(b, bName);
    }
    if (rule.kind === 'coffeeBeanType') {
      const state = (value, name) => labeledState(value, name, [/зернов|bohnensystem|bean[- ]to[- ]cup/], 'bean-system') || canonicalValue(value, 'text');
      return state(a, aName) === state(b, bName);
    }
    if (rule.kind === 'hoodType') {
      const state = (value, name) => labeledState(value, name, [/встраиваем|lüfterbaustein|built[- ]in/], 'built-in') || canonicalValue(value, 'text');
      return state(a, aName) === state(b, bName);
    }
    if (rule.kind === 'airMode') {
      const aState = boolState(a);
      const bState = boolState(b);
      if (/umrüstbar|convertible|переключаем/i.test(String(a) + ' ' + String(b))) return aState !== false && !!norm(a);
      return (aState == null ? !!norm(a) : aState) === (bState == null ? !!norm(b) : bState);
    }
    if (rule.kind === 'presence' || rule.kind === 'display') {
      if (rule.kind === 'display' && /direct\s*sensor/i.test(String(a)) && /direct\s*sensor/i.test(String(b))) return true;
      const av = boolState(a);
      const bv = boolState(b);
      if (rule.kind === 'display' && av == null && bv == null) {
        const na = canonicalValue(a, 'text');
        const nb = canonicalValue(b, 'text');
        const compactA = na.replace(/[^a-zа-я0-9]/gi, '');
        const compactB = nb.replace(/[^a-zа-я0-9]/gi, '');
        return na === nb || (Math.min(compactA.length, compactB.length) >= 5 && (compactA.includes(compactB) || compactB.includes(compactA)));
      }
      const aExists = av == null ? !!norm(a) : av;
      const bExists = bv == null ? !!norm(b) : bv;
      return aExists === bExists;
    }
    if (rule.kind === 'delayRange' && numericValues(a).includes(24) && boolState(b) === true) return true;
    if (rule.kind === 'leak') {
      const na = canonicalValue(a, 'text');
      const nb = canonicalValue(b, 'text');
      return na === nb || na.replace(/[^a-zа-я0-9]/g, '') === nb.replace(/[^a-zа-я0-9]/g, '');
    }
    if (rule.kind === 'honeycomb') {
      const aState = boolState(a);
      const bState = boolState(b);
      const aHasDrum = aState == null ? canonicalValue(a, 'honeycomb') === 'honeycomb' : aState;
      const bHasDrum = bState == null ? canonicalValue(b, 'honeycomb') === 'honeycomb' : bState;
      return aHasDrum === bHasDrum;
    }
    if (rule.kind === 'motor') {
      const motorValue = (value, name) => /duralife/i.test(String(value) + ' ' + String(name)) ? 'duralife'
        : /profieco/i.test(String(value) + ' ' + String(name)) ? 'profieco' : canonicalValue(value, 'motor');
      const na = motorValue(a, aName);
      const nb = motorValue(b, bName);
      return na === nb || (na === 'inverter' && nb === 'inverter');
    }
    const na = canonicalValue(a, rule.kind);
    const nb = canonicalValue(b, rule.kind);
    if (na === nb) return true;
    const A = numericValues(a);
    const B = numericValues(b);
    if (A.length && B.length) {
      const tolerance = rule.kind === 'dimension' ? 0.6 : 0.051;
      if (numericMatch(A, B, tolerance)) return true;
      if (rule.kind === 'dimension') return numericMatch(A.map((n) => n * 10), B, 1.5) || numericMatch(A, B.map((n) => n * 10), 1.5);
      return false;
    }
    const compactA = na.replace(/[^a-zа-я0-9]/gi, '');
    const compactB = nb.replace(/[^a-zа-я0-9]/gi, '');
    return Math.min(compactA.length, compactB.length) >= 5 && (compactA.includes(compactB) || compactB.includes(compactA));
  }

  function canonicalRows(ours, official, model) {
    const rows = [];
    const usedOurs = new Set();
    const usedOfficial = new Set();
    const isCooktop = Object.keys(ours).some((name) => ['вид нагрева', 'особенности установки', 'материал панели конфорок', 'количество конфорок'].includes(norm(name)));
    for (const rule of FIELD_RULES) {
      if (rule.models && !rule.models.includes(identity(model))) continue;
      if ((rule.id.startsWith('cooktop_') || rule.id.startsWith('gas_cooktop_')) && !isCooktop) continue;
      const a = getEntry(ours, rule.ours);
      const b = getEntry(official && official.specs || official, rule.official);
      if (!a && !b) continue;
      if (a) usedOurs.add(a.name);
      if (b) usedOfficial.add(b.name);
      const sites = fieldSites(official, b && b.name);
      const status = !a ? 'only-official' : !b ? 'only-store' : fieldStatus(rule, a, b, sites, model);
      rows.push({ id: rule.id, name: rule.label, oursName: a && a.name, officialName: b && b.name, ours: a && a.value, official: b && b.value, status, sites });
    }
    Object.entries(ours).forEach(([name, value]) => {
      if (!usedOurs.has(name)) rows.push({ id: 'unmapped-store', name, oursName: name, officialName: null, ours: value, official: null, status: 'only-store', sites: [] });
    });
    Object.entries(official && official.specs || official || {}).forEach(([name, value]) => {
      if (!usedOfficial.has(name) && !name.startsWith('__official_')) rows.push({ id: 'unmapped-official', name, oursName: null, officialName: name, ours: null, official: value, status: 'only-official', sites: fieldSites(official, name) });
    });
    return rows;
  }
  function fieldSites(official, name) {
    const cards = official && official.sites || [];
    const hits = name && official && official.specSources && official.specSources[name] || [];
    return cards.map((site) => {
      const hit = hits.find((item) => item.url === site.url);
      return { label: site.label, url: site.url, tier: site.tier, value: hit ? hit.value : null };
    });
  }
  function fieldStatus(rule, ours, officialEntry, sites, model) {
    const comparable = sites.filter((site) => site.value != null && site.value !== '');
    if (!comparable.length) return valuesEqual(rule, ours.value, officialEntry.value, ours.name, officialEntry.name, model) ? 'same' : 'different';
    return comparable.every((site) => valuesEqual(rule, ours.value, site.value, ours.name, officialEntry.name, model)) ? 'same' : 'different';
  }

  function cacheKey(model, context) {
    return CACHE_PREFIX + identity(model).toLowerCase() + contextCacheSuffix(context);
  }
  function sharedCacheElementId(model, context) {
    return 'ms3-shared-cache-v328-' + identity(model).toLowerCase() + contextCacheSuffix(context);
  }
  function getCache(model, context) {
    const isValid = (item) => item && item.ts && Date.now() - item.ts < CACHE_TTL
      && item.sites && item.sites.length
      && exactModelMatch(model, item.title + ' ' + item.sites.map((site) => site.url).join(' '), context);
    const keys = [cacheKey(model, context)];
    const sharedIds = [sharedCacheElementId(model, context)];
    if (!context || (!context.article && !(context.variantTokens || []).length)) {
      keys.push(cacheKey(model, null));
      sharedIds.push(sharedCacheElementId(model, null));
    }
    const candidates = [];
    keys.forEach((k) => {
      try {
        const item = JSON.parse(GM_getValue(k, 'null') || 'null');
        if (isValid(item)) candidates.push(item);
      } catch (_) {}
    });
    sharedIds.forEach((id) => {
      const shared = document.getElementById(id);
      if (shared) {
        try {
          const item = JSON.parse(shared.textContent || 'null');
          if (isValid(item)) candidates.push(item);
        } catch (_) {}
      }
    });
    return candidates.sort((a, b) => b.ts - a.ts)[0] || null;
  }
  function setCache(model, result, context) {
    const item = { ...result, ts: Date.now(), model };
    try { GM_setValue(cacheKey(model, context), JSON.stringify(item)); } catch (_) {}
    const id = sharedCacheElementId(model, context);
    let shared = document.getElementById(id);
    if (!shared) {
      shared = document.createElement('script');
      shared.id = id;
      shared.type = 'application/json';
      shared.hidden = true;
      document.documentElement.appendChild(shared);
    }
    shared.textContent = JSON.stringify(item);
  }

  function request(url, extraHeaders) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET', url, timeout: 15000,
        headers: { Accept: 'application/json, text/html', 'Accept-Language': 'ru-RU,ru;q=0.9,de;q=0.7,en;q=0.5', ...(extraHeaders || {}) },
        onload: (r) => r.status >= 200 && r.status < 400 ? resolve(r) : reject(new Error('HTTP ' + r.status)),
        onerror: reject, ontimeout: () => reject(new Error('timeout')),
      });
    });
  }

  function siteByHost(hostname) {
    const host = String(hostname || '').replace(/^www\./, '').toLowerCase();
    return OFFICIAL_SITES.find((site) => host === site.host) || null;
  }
  function siteByUrl(url) {
    try { return siteByHost(new URL(url).hostname); } catch (_) { return null; }
  }
  async function mapPool(items, limit, worker) {
    const results = new Array(items.length);
    let cursor = 0;
    async function run() {
      while (cursor < items.length) {
        const index = cursor++;
        try { results[index] = await worker(items[index], index); }
        catch (_) { results[index] = null; }
      }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
    return results;
  }
  function isSuggestionCompatible(labelAndUrl, model, context, searchTerm) {
    if (exactModelMatch(model, labelAndUrl, context)) return true;
    const termNorm = norm(searchTerm);
    if (termNorm && (termNorm === norm(model) || identity(termNorm) === identity(model))) return true;
    if (context && context.article && termNorm === context.article) return true;
    if (context && context.seriesPhrases) {
      if (context.seriesPhrases.some((phrase) => norm(labelAndUrl).includes(norm(phrase)) && !hasConflictingColor(labelAndUrl, context))) return true;
    }
    return false;
  }
  function productLinks(html, base, model, context, searchTerm) {
    if (/\/experience-api\/v0\/occ\/[^/]+\/search\/suggestions/i.test(base)) {
      let data;
      try { data = JSON.parse(html); } catch (_) { return []; }
      const origin = new URL(base).origin;
      return [...new Set((data.results || []).flatMap((group) => group.children || [])
        .filter((item) => item.type === 'PRODUCT' && item.url && isSuggestionCompatible(item.title + ' ' + item.url, model, context, searchTerm))
        .sort((a, b) => scoreVariantMatch(b.title + ' ' + b.url, context) - scoreVariantMatch(a.title + ' ' + a.url, context))
        .map((item) => new URL(item.url, origin).href))].slice(0, 6);
    }
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scored = [];
    const seen = new Set();
    const add = (raw, label) => {
      let url;
      try { url = new URL(raw, base).href.split('#')[0]; } catch (_) { return; }
      if (seen.has(url) || !siteByUrl(url)) return;
      if (!/(\/product\/\d+|product-details|\/e\/[^/]+-\d+-p|[?&]mat=\d+)/i.test(url)) return;
      const combined = (label || '') + ' ' + url;
      if (!isSuggestionCompatible(combined, model, context, searchTerm)) return;
      seen.add(url);
      scored.push({ url, score: scoreVariantMatch(combined, context) });
    };
    doc.querySelectorAll('a[href]').forEach((a) => add(a.getAttribute('href'), textOf(a)));
    const raw = String(html || '');
    const urlRe = /(?:https?:\/\/[^"'\\\s<>]+|\/[^"'\\\s<>]+)\/product\/\d+\/[^"'\\\s<>]+/gi;
    let found;
    while ((found = urlRe.exec(raw))) add(found[0].replace(/\\u002[fF]/g, '/').replace(/\\\//g, '/'), found[0]);
    return scored.sort((a, b) => b.score - a.score).map((item) => item.url).slice(0, 6);
  }
  function mergeOfficialCards(cards, context) {
    const valid = cards.filter((card) => card && card.specs && Object.keys(card.specs).length);
    if (!valid.length) return null;
    const bySite = new Map();
    valid.forEach((card) => {
      const score = scoreVariantMatch(card.title + ' ' + card.url, context);
      const prev = bySite.get(card.label);
      if (!prev || score > prev.score) bySite.set(card.label, { card, score });
    });
    const sites = [...bySite.values()].map((item) => item.card)
      .sort((a, b) => a.tier - b.tier || a.label.localeCompare(b.label));
    const specs = {};
    const specSources = {};
    sites.forEach((site) => {
      Object.entries(site.specs).forEach(([name, value]) => {
        if (specs[name] == null) specs[name] = value;
        if (!specSources[name]) specSources[name] = [];
        specSources[name].push({ label: site.label, url: site.url, tier: site.tier, value });
      });
    });
    return { specs, specSources, sites, url: sites[0].url, title: sites.map((site) => site.title).filter(Boolean)[0] || '' };
  }
  async function officialProduct(model, progress, context) {
    const cached = getCache(model, context);
    if (cached) return cached;
    const report = (status, message) => { if (progress) progress(status, message); };
    async function loadCard(url) {
      const site = siteByUrl(url);
      if (!site) return null;
      const response = await request(url);
      const doc = new DOMParser().parseFromString(response.responseText || '', 'text/html');
      const parsed = parseOfficial(doc);
      const modelText = parsed.title + ' ' + Object.entries(parsed.specs).flat().join(' ') + ' ' + url;
      if (!Object.keys(parsed.specs).length || !exactModelMatch(model, modelText, context)) return null;
      if (hasConflictingColor(modelText, context)) return null;
      return { specs: parsed.specs, url, title: parsed.title, label: site.label, tier: site.tier, id: site.id };
    }
    const verified = (VERIFIED_PRODUCT_URLS[identity(model)] || []).filter((url) => !hasConflictingColor(url, context));
    const terms = modelSearchTerms(model, context);
    const searchJobs = OFFICIAL_SITES.filter((site) => site.id !== 'com').flatMap((site) =>
      terms.flatMap((term) => site.searches(term).map((url) => ({ site, term, url })))
    );
    const foundBySite = new Map();
    const failedSites = [];
    let done = 0;
    report('searching', 'Ищу ' + model + ': 0/' + searchJobs.length + ' на DE, UK, COM и KZ.');
    const searchHits = await mapPool(searchJobs, 4, async (job) => {
      const url = job.url;
      let links = [];
      let error = '';
      try {
        const isOcc = /\/experience-api\/v0\/occ\//i.test(url);
        const response = await request(url, isOcc ? { apikey: KZ_SEARCH_API_KEY } : null);
        links = productLinks(response.responseText || '', response.finalUrl || url, model, context, job.term);
      } catch (e) { error = e && e.message || 'ошибка'; }
      done += 1;
      if (links.length) foundBySite.set(job.site.label, (foundBySite.get(job.site.label) || 0) + links.length);
      else if (error) failedSites.push(job.site.label + ' (' + error + ')');
      const found = [...foundBySite.keys()];
      report('searching', 'Ищу ' + model + ': ' + done + '/' + searchJobs.length
        + (found.length ? '. Нашёл: ' + found.join(', ') : '. Пока карточек нет')
        + (failedSites.length ? '. Ошибки: ' + failedSites.slice(-3).join('; ') : ''));
      return links;
    });
    const urls = [...new Set(verified.concat(searchHits.flat().filter(Boolean)))].filter(siteByUrl);
    if (!urls.length) {
      report('failed', 'Карточка ' + model + ' не найдена ни на одном официальном сайте. Проверено запросов: ' + searchJobs.length + '.');
      return null;
    }
    let loaded = 0;
    const rejected = [];
    report('loading', 'Загружаю карточки ' + model + ': 0/' + urls.length + '.');
    const cards = (await mapPool(urls, 4, async (url) => {
      let card = null;
      let error = '';
      try { card = await loadCard(url); }
      catch (e) { error = e && e.message || 'ошибка'; }
      loaded += 1;
      if (!card) rejected.push((siteByUrl(url) || {}).label || url);
      report('loading', 'Загружаю карточки ' + model + ': ' + loaded + '/' + urls.length
        + (rejected.length ? '. Без характеристик: ' + rejected.slice(-3).join(', ') : '')
        + (error ? '. Последняя ошибка: ' + error : ''));
      return card;
    })).filter(Boolean);
    const merged = mergeOfficialCards(cards, context);
    if (!merged) {
      report('failed', 'Не удалось прочитать точную карточку на DE, UK, COM или KZ. Проверено запросов: ' + searchJobs.length + '.');
      return null;
    }
    report('verified', 'Загружено официальных карточек: ' + merged.sites.length + ' (' + merged.sites.map((site) => site.label).join(', ') + ').');
    setCache(model, merged, context);
    return merged;
  }

  function officialLookups(model, official, context) {
    const found = new Map();
    (official && official.sites || []).forEach((site) => {
      const byUrl = site.url ? siteByUrl(site.url) : null;
      const id = site.id || (byUrl && byUrl.id);
      if (id && site.url) found.set(id, { ...site, id, url: site.url, label: site.label || (byUrl && byUrl.label) || id });
    });
    if (official && official.url && !found.size) {
      const byUrl = siteByUrl(official.url);
      if (byUrl) found.set(byUrl.id, { id: byUrl.id, url: official.url, label: byUrl.label });
    }
    const baseTerm = context && context.baseModel ? formatSpacedCode(context.baseModel) : '';
    const term = baseTerm || (context && context.seriesPhrases && context.seriesPhrases[0]) || modelSearchTerms(model, context)[0] || model;
    return OFFICIAL_SITES.map((site) => {
      const hit = found.get(site.id);
      const searchUrl = hit ? hit.url : (site.browse ? site.browse(term) : '');
      return { id: site.id, label: site.label, searchUrl, url: hit ? hit.url : '', found: !!hit };
    }).filter((item) => item.found || item.searchUrl);
  }
  function fillOfficialLinks(box, model, official, context) {
    box.textContent = '';
    const title = document.createElement('strong');
    title.textContent = 'Официальные сайты · ' + model;
    const list = document.createElement('div');
    list.className = 'ms3-official-links__list';
    officialLookups(model, official, context).forEach((item) => {
      const link = document.createElement('a');
      link.className = 'ms3-official-link ' + (item.found ? 'ms3-official-link--found' : 'ms3-official-link--search');
      link.target = '_blank';
      link.rel = 'noopener';
      link.href = item.found ? item.url : item.searchUrl;
      link.textContent = item.found ? item.label + ' · карточка' : item.label + ' · поиск';
      list.appendChild(link);
    });
    const note = document.createElement('span');
    note.textContent = 'Зелёные ссылки открывают найденную карточку. Жёлтые — поиск на miele.de, miele.co.uk и miele.kz/ru/search. miele.com в ручной поиск не ставлю: это не витрина, /search там отвечает 404.';
    box.append(title, list, note);
    return box;
  }
  function renderOfficialLinks(model, official, context) {
    const host = document.querySelector('.characteristics') || document.querySelector('.characteristics__row')?.parentElement;
    if (!host) return null;
    let box = document.getElementById('ms3-official-links');
    if (!box) {
      box = document.createElement('div');
      box.id = 'ms3-official-links';
      box.className = 'ms3-official-links';
      host.prepend(box);
    }
    return fillOfficialLinks(box, model, official, context);
  }

  function captureOfficialPage() {
    const parsed = parseOfficial(document);
    if (!parsed.title || Object.keys(parsed.specs).length < 4) return false;
    const specModel = parsed.specs['Модель'] || parsed.specs['Model'] || parsed.specs['Produkttyp'] || parsed.specs['Product type'] || '';
    const model = extractModel(specModel + ' ' + parsed.title);
    if (!model) return false;
    const site = siteByUrl(location.href) || { id: 'page', label: location.hostname.replace(/^www\./, ''), tier: 2 };
    const url = location.href.split('#')[0];
    const ctx = buildProductContext({ model, title: parsed.title, href: url, specs: parsed.specs });
    const merged = mergeOfficialCards([{ specs: parsed.specs, url, title: parsed.title, label: site.label, tier: site.tier }], ctx);
    setCache(model, merged, ctx);
    setCache(model, merged, null);
    let badge = document.getElementById('ms3-captured');
    if (!badge) {
      badge = document.createElement('div');
      badge.id = 'ms3-captured';
      badge.style.cssText = 'position:fixed;z-index:2147483647;right:14px;bottom:14px;background:#067647;color:#fff;border-radius:16px;padding:8px 12px;font:700 12px Arial,sans-serif;box-shadow:0 5px 18px #0003';
      document.body.appendChild(badge);
    }
    badge.textContent = 'Miele: характеристики сохранены (' + model + ')';
    return true;
  }

  function initOfficialCapture() {
    let attempts = 0;
    const timer = setInterval(() => {
      attempts++;
      if (captureOfficialPage() || attempts >= 24) clearInterval(timer);
    }, 500);
  }

  function watchForOfficialCapture(model, context) {
    if (captureWatch) clearInterval(captureWatch);
    let attempts = 0;
    captureWatch = setInterval(() => {
      attempts++;
      if (getCache(model, context) || getCache(model, null)) {
        clearInterval(captureWatch);
        captureWatch = null;
        run();
      } else if (attempts >= 180) {
        clearInterval(captureWatch);
        captureWatch = null;
      }
    }, 1000);
  }

  function specStatus(rows) {
    if (rows.some((row) => row.status === 'different')) return 'different';
    if (rows.length && rows.every((row) => row.status === 'same')) return 'same';
    if (rows.length && rows.every((row) => row.status === 'only-official')) return 'only-official';
    return 'only-store';
  }

  function statusLabel(status) {
    if (status === 'same') return 'Совпадает';
    if (status === 'different') return 'Есть расхождение';
    if (status === 'only-official') return 'Параметра нет в магазине';
    return 'Параметр не найден на официальной странице';
  }

  function officialSpecUrl(url, name) {
    if (!url || !name) return '';
    return String(url).split('#')[0] + '#ms3-spec=' + encodeURIComponent(name);
  }

  function officialFieldLabel(name) {
    if (name === '__official_program_count') return 'Количество программ (подсчёт по списку)';
    if (name === '__official_mode_count') return 'Количество режимов (подсчёт по списку)';
    if (name === '__official_powerflex') return 'Наличие зоны PowerFlex (по списку зон)';
    if (name === '__official_height_mm') return 'Высота (из габаритов прибора, мм)';
    if (name === '__official_width_mm') return 'Ширина (из габаритов прибора, мм)';
    if (name === '__official_depth_mm') return 'Глубина (из габаритов прибора, мм)';
    if (name === '__official_niche_height_mm') return 'Высота ниши (из габаритов ниши, мм)';
    if (name === '__official_niche_width_mm') return 'Ширина ниши (из габаритов ниши, мм)';
    if (name === '__official_niche_depth_mm') return 'Глубина ниши (из габаритов ниши, мм)';
    return name || '';
  }

  function findOfficialSpecNode(name) {
    if (name === 'Артикул') return document.querySelector('.art_single .sku') || document.querySelector('.sku') || null;
    if (name === '__official_program_count') {
      return [...document.querySelectorAll('.accordion-item')].find((section) => /програм/i.test(textOf(section.querySelector('.accordion-item_head h5')))) || null;
    }
    if (name === '__official_mode_count') {
      return [...document.querySelectorAll('.accordion-item')].find((section) => /режим/i.test(textOf(section.querySelector('.accordion-item_head h5')))) || null;
    }
    if (name === '__official_powerflex') {
      return [...document.querySelectorAll('.table__item')].find((item) => /PowerFlex-Koch(?:zone|bereich)/i.test(textOf(item.querySelector('.table__value, dd')))) || null;
    }
    if (/^__official_(height|width|depth)_mm$/.test(name)) {
      for (const row of document.querySelectorAll('.table__item, tr.table__row, table tr')) {
        const label = row.querySelector('.table__label, .table__row-name, dt, td:first-child');
        if (label && /прибор|appliance|gerät|gerat|размеры/i.test(textOf(label)) && /[xх×]/i.test(textOf(label))) return row;
      }
    }
    if (/^__official_niche_(height|width|depth)_mm$/.test(name)) {
      for (const row of document.querySelectorAll('.table__item, tr.table__row, table tr')) {
        const label = row.querySelector('.table__label, .table__row-name, dt, td:first-child');
        if (label && /ниши|niche|nischenma/i.test(textOf(label)) && /[xх×]/i.test(textOf(label))) return row;
      }
    }
    const selectors = '.table__item, tr.table__row, table tr';
    for (const row of document.querySelectorAll(selectors)) {
      const label = row.querySelector('.table__label, .table__row-name, dt, td:first-child');
      if (label && norm(textOf(label)) === norm(name)) return row;
    }
    for (const label of document.querySelectorAll('details dl dt')) {
      if (norm(textOf(label)) === norm(name)) return label.closest('tr') || label.parentElement;
    }
    return null;
  }

  function initOfficialDeepLink() {
    const prefix = '#ms3-spec=';
    if (!location.hash.startsWith(prefix)) return;
    let name;
    try { name = decodeURIComponent(location.hash.slice(prefix.length)); } catch (_) { return; }
    if (!name) return;
    let attempts = 0;
    const timer = setInterval(() => {
      attempts++;
      const node = findOfficialSpecNode(name);
      if (!node) {
        if (attempts >= 80) clearInterval(timer);
        return;
      }
      clearInterval(timer);
      const section = node.closest('.accordion-item');
      let delay = 0;
      if (section && !section.classList.contains('open')) {
        const heading = section.querySelector('.accordion-item_head');
        if (heading) {
          heading.click();
          delay = 450;
        }
      }
      setTimeout(() => {
        const target = node.isConnected ? node : findOfficialSpecNode(name);
        if (!target) return;
        target.classList.add('ms3-deeplink-highlight');
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => target.classList.remove('ms3-deeplink-highlight'), 8000);
      }, delay);
    }, 500);
  }

  function miniIcon(status) {
    if (status === 'different') return '❌';
    if (status === 'same') return '✔️';
    return '❕';
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }

  function copyText(value) {
    const text = String(value == null ? '' : value);
    try { GM_setClipboard(text, 'text'); return; } catch (_) {}
    if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
  }

  function closeSpecPop() {
    document.querySelectorAll('.ms3-pop').forEach((node) => node.remove());
  }

  function sourceLines(row) {
    const sites = row.sites || [];
    if (!sites.length) return row.official ? [row.official] : ['Соответствующий параметр не найден на официальных сайтах.'];
    return sites.map((site) => site.label + ': ' + (site.value == null || site.value === '' ? 'нет на этом сайте' : site.value));
  }
  function officialPopupText(rows) {
    return rows.map((row) => {
      const title = row.officialName ? officialFieldLabel(row.officialName) : row.name;
      return title + '\n' + sourceLines(row).join('\n');
    }).join('\n');
  }
  function showSpecPop(anchor, name, rows, officialUrl) {
    closeSpecPop();
    const status = specStatus(rows);
    const oursText = [...new Set(rows.map((row) => row.ours).filter((value) => value != null && value !== ''))].join('\n') || 'Нет значения';
    const officialText = officialPopupText(rows);
    const matched = rows.find((row) => row.officialName);
    const siteLinks = rows.flatMap((row) => (row.sites || []).filter((site) => site.value != null && site.value !== '' && site.url));
    const jump = siteLinks[0] ? officialSpecUrl(siteLinks[0].url, matched && matched.officialName) : (officialUrl || '');
    const pop = document.createElement('div');
    pop.className = 'ms3-pop';
    pop.innerHTML = '<b>' + escapeHtml(name) + '</b>'
      + '<div class="ms3-pop-status">' + miniIcon(status) + ' ' + escapeHtml(statusLabel(status)) + '</div>'
      + '<div>У нас:</div><div class="ms3-offval">' + escapeHtml(oursText) + '</div>'
      + '<div>На официальных сайтах:</div><div class="ms3-offval">' + escapeHtml(officialText) + '</div>'
      + '<div class="ms3-actions">'
      + '<button type="button" class="ms3-copy">Копировать</button>'
      + (jump ? '<a class="ms3-btn" target="_blank" rel="noopener" href="' + escapeHtml(jump) + '">Открыть на оф.</a>' : '')
      + '<button type="button" class="sec ms3-close-pop">Закрыть</button></div>';
    document.body.appendChild(pop);
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 16);
    pop.style.width = width + 'px';
    pop.style.left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.left + window.scrollX)) + 'px';
    pop.style.top = (rect.bottom + window.scrollY + 6) + 'px';
    pop.querySelector('.ms3-copy').addEventListener('click', () => {
      copyText(officialText);
      pop.querySelector('.ms3-copy').textContent = 'Скопировано';
    });
    pop.querySelector('.ms3-close-pop').addEventListener('click', closeSpecPop);
  }
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.ms3-pop, .ms3-showbtn')) closeSpecPop();
  });

  function ensureSummaryDialog() {
    let dialog = document.getElementById('ms3-summary-dialog');
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.id = 'ms3-summary-dialog';
    dialog.innerHTML = '<div class="ms3-summary-head"><div><strong id="ms3-summary-title"></strong><div id="ms3-summary-counts"></div></div><button id="ms3-summary-close" type="button" aria-label="Закрыть">×</button></div>'
      + '<div class="ms3-summary-link-wrap"><a id="ms3-summary-link" target="_blank" rel="noopener">Открыть официальную карточку</a></div>'
      + '<div class="ms3-summary-table-wrap"><table class="ms3-summary-table"><thead><tr><th>Параметр</th><th>На сайте магазина</th><th>На официальном сайте</th><th>Результат</th></tr></thead><tbody id="ms3-summary-body"></tbody></table></div>';
    document.body.appendChild(dialog);
    dialog.querySelector('#ms3-summary-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
      const launcher = document.getElementById('ms3-summary-launcher');
      if (launcher) launcher.setAttribute('aria-expanded', 'false');
    });
    return dialog;
  }

  function renderSummaryPopup(model, rows, officialUrl, showLauncher) {
    if (!rows.length) return;
    const dialog = ensureSummaryDialog();
    const counts = rows.reduce((result, row) => { result[row.status] = (result[row.status] || 0) + 1; return result; }, {});
    const parts = identity(model).match(/^([A-Z]{1,6})(\d{1,5})([A-Z][A-Z0-9]*)?$/);
    const displayModel = parts ? [parts[1], parts[2], parts[3]].filter(Boolean).join(' ') : model;
    dialog.querySelector('#ms3-summary-title').textContent = 'Сверка характеристик: ' + displayModel;
    dialog.querySelector('#ms3-summary-counts').textContent = 'Совпадает: ' + (counts.same || 0)
      + ' | Расхождений: ' + (counts.different || 0)
      + ' | Только в магазине: ' + (counts['only-store'] || 0)
      + ' | Только на официальном сайте: ' + (counts['only-official'] || 0);
    dialog.querySelector('#ms3-summary-link').href = officialUrl;
    const body = dialog.querySelector('#ms3-summary-body');
    body.textContent = '';
    rows.forEach((row) => {
      const tr = document.createElement('tr');
      tr.className = 'ms3-summary-row--' + row.status;
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = row.name || row.oursName || row.officialName || 'Характеристика';
      const ours = document.createElement('td');
      ours.dataset.label = 'На сайте магазина';
      ours.textContent = row.ours == null || row.ours === '' ? '—' : row.ours;
      const official = document.createElement('td');
      official.dataset.label = 'На официальном сайте';
      if (row.officialName && norm(row.officialName) !== norm(row.name)) {
        const officialName = document.createElement('small');
        officialName.className = 'ms3-summary-official-name';
        officialName.textContent = officialFieldLabel(row.officialName);
        official.appendChild(officialName);
      }
      const officialValue = document.createElement('span');
      officialValue.textContent = row.official == null || row.official === '' ? '—' : row.official;
      official.appendChild(officialValue);
      if (row.sites && row.sites.length) {
        const sources = document.createElement('small');
        sources.className = 'ms3-summary-official-name';
        sources.textContent = row.sites.map((site) => site.label + (site.value == null || site.value === '' ? ': нет' : '')).join(' · ');
        official.appendChild(sources);
      }
      const result = document.createElement('td');
      result.dataset.label = 'Результат';
      result.textContent = statusLabel(row.status);
      tr.append(name, ours, official, result);
      tr.dataset.ptnField=row.oursName||row.name||'';
      body.appendChild(tr);
    });
    if (showLauncher === false) return dialog;
    let launcher = document.getElementById('ms3-summary-launcher');
    if (!launcher) {
      launcher = document.createElement('button');
      launcher.id = 'ms3-summary-launcher';
      launcher.className = 'ms3-summary-launcher';
      launcher.type = 'button';
      launcher.setAttribute('aria-controls', 'ms3-summary-dialog');
      launcher.setAttribute('aria-expanded', 'false');
      launcher.innerHTML = '<span>Сверка</span><span id="ms3-summary-launcher-count"></span><span class="ms3-summary-launcher-icon" aria-hidden="true">+</span>';
      launcher.addEventListener('click', () => {
        if (!dialog.open) {
          dialog.showModal();
          launcher.setAttribute('aria-expanded', 'true');
        }
      });
      document.body.appendChild(launcher);
    }
    const different = counts.different || 0;
    const mod100 = different % 100;
    const mod10 = different % 10;
    const noun = mod100 >= 11 && mod100 <= 14 ? 'расхождений' : mod10 === 1 ? 'расхождение' : mod10 >= 2 && mod10 <= 4 ? 'расхождения' : 'расхождений';
    const countText = different ? different + ' ' + noun : (counts.same || 0) + ' совпадений';
    launcher.querySelector('#ms3-summary-launcher-count').textContent = countText;
    launcher.classList.toggle('ms3-summary-launcher--different', different > 0);
    launcher.setAttribute('aria-label', 'Открыть сводку сверки: ' + countText);
    launcher.setAttribute('aria-expanded', String(dialog.open));
    return dialog;
  }

  function decorateDealerRows(rows, officialUrl) {
    const byStoreName = new Map();
    rows.forEach((result) => {
      if (!result.oursName) return;
      if (!byStoreName.has(result.oursName)) byStoreName.set(result.oursName, []);
      byStoreName.get(result.oursName).push(result);
    });
    const handled = new Set();
    document.querySelectorAll('.characteristics__row').forEach((row) => {
      const label = row.querySelector('.characteristics__name');
      const value = row.querySelector('.characteristics__property');
      if (!label || !value) return;
      row.querySelectorAll('.ms3-spec-added').forEach((node) => node.remove());
      const name = textOf(label);
      const matches = byStoreName.get(name);
      if (!matches || handled.has(name)) return;
      handled.add(name);
      row.classList.remove('ms3-spec-row--same', 'ms3-spec-row--different', 'ms3-spec-row--only-store', 'ms3-spec-row--only-official');
      label.classList.remove('ms3-spec-label--same', 'ms3-spec-label--different', 'ms3-spec-label--only-store', 'ms3-spec-label--only-official');
      value.classList.remove('ms3-spec-value--same', 'ms3-spec-value--different', 'ms3-spec-value--only-store', 'ms3-spec-value--only-official');
      const status = specStatus(matches);
      row.classList.add('ms3-spec-row', 'ms3-spec-row--' + status);
      label.classList.add('ms3-spec-label--' + status);
      value.classList.add('ms3-spec-value--' + status);

      const mark = document.createElement('span');
      mark.className = 'ms3-spec-added ms3-status ms3-spec-mark ms3-spec-mark--' + status;
      mark.title = statusLabel(status);
      mark.setAttribute('aria-label', statusLabel(status));
      mark.textContent = miniIcon(status);
      label.appendChild(mark);

      const info = document.createElement('button');
      info.className = 'ms3-spec-added ms3-showbtn';
      info.type = 'button';
      info.title = 'Показать значение с официального сайта Miele и скопировать';
      info.setAttribute('aria-label', 'Показать официальную характеристику: ' + name);
      info.textContent = 'оф. сайт';
      info.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        showSpecPop(info, name, matches, officialUrl);
      });
      label.appendChild(info);
    });
  }

  GM_addStyle(`
    .ms3-spec-mark{display:inline-flex;align-items:center;justify-content:center;margin-left:7px;font:700 16px/1 Arial,sans-serif;vertical-align:middle}.ms3-spec-mark--same{color:#07833b}.ms3-spec-mark--different{color:#c4261d}.ms3-spec-mark--only-store{color:#159bd0}
    .ms3-spec-info{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;margin-left:6px;padding:0;border:0;border-radius:3px;background:#17a4d6;color:#fff;font:700 12px Arial,sans-serif;cursor:pointer;vertical-align:middle}.ms3-spec-official-link,.ms3-spec-popup-jump{display:inline-flex;align-items:center;border:1px solid #c8d6e6;border-radius:14px;background:#fff;color:#1457aa;padding:3px 10px;font:12px Arial,sans-serif;text-decoration:none;white-space:nowrap;cursor:pointer}.ms3-spec-official-link{margin-left:7px}.ms3-spec-official-link:hover,.ms3-spec-popup-jump:hover{background:#eff6ff}
    .ms3-spec-label--same{color:#087536}.ms3-spec-label--different{color:#b42318}.ms3-spec-label--only-store{color:#167ea5}.ms3-spec-value--same{background:#eaf7ef!important;box-shadow:inset 4px 0 #07833b;padding-left:10px!important}.ms3-spec-value--different{background:#fff0ef!important;box-shadow:inset 4px 0 #c4261d;padding-left:10px!important}.ms3-spec-value--only-store{background:#eef9fd!important;box-shadow:inset 4px 0 #159bd0;padding-left:10px!important}
    .ms3-official-links{box-sizing:border-box;margin:0 0 14px;padding:12px 14px;border:1px solid #d6dfe8;border-radius:10px;background:#f8fbfd;color:#17212b;font:13px Arial,sans-serif}.ms3-official-links strong{display:block;margin-bottom:8px;font-size:14px}.ms3-official-links__list{display:flex;flex-wrap:wrap;gap:8px}.ms3-official-link{display:inline-flex;align-items:center;padding:6px 10px;border-radius:999px;border:1px solid #c8d6e6;background:#fff;color:#1457aa;font-weight:700;text-decoration:none}.ms3-official-link--found{border-color:#b7e0c4;background:#f3fbf6;color:#087536}.ms3-official-link--search{border-color:#f0d48a;background:#fffaf0;color:#805900}.ms3-official-links span{display:block;margin-top:8px;color:#607080;font-size:12px;line-height:1.4}.ms3-compare-board__head{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 12px;margin-bottom:11px}.ms3-compare-board__head strong{font-size:15px}.ms3-compare-board__head span{color:#607080;font-size:12px}.ms3-compare-board__list{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:9px}.ms3-compare-status-card{box-sizing:border-box;min-width:0;padding:10px 11px;border:1px solid #e2e8ef;border-radius:8px;background:#fff}.ms3-compare-status-card>strong{display:block;margin-bottom:7px;font-size:13px}.ms3-compare-state{display:inline-flex;align-items:center;min-height:22px;padding:3px 8px;border-radius:999px;background:#edf1f5;color:#4c5c6d;font-size:11px;font-weight:700}.ms3-compare-state--searching{background:#fff5da;color:#805900}.ms3-compare-state--loading,.ms3-compare-state--checking{background:#eaf4ff;color:#125e9d}.ms3-compare-state--verified{background:#eaf7ef;color:#087536}.ms3-compare-state--failed{background:#fff0ef;color:#b42318}.ms3-compare-status-detail{min-height:30px;margin:6px 0 8px;color:#526171;font-size:11px;line-height:1.4}.ms3-compare-action{padding:5px 9px;border:1px solid #c8d6e6;border-radius:5px;background:#fff;color:#1457aa;font:600 11px Arial,sans-serif;cursor:pointer}.ms3-compare-action:hover{background:#eff6ff}.ms3-compare-action[hidden]{display:none}.ms3-compare-cell--same{background-color:#eef8f1!important;box-shadow:inset 0 0 0 2px #6fb88a!important}.ms3-compare-cell--different{background-color:#fff1ef!important;box-shadow:inset 0 0 0 2px #e88b84!important}.ms3-compare-cell--only-store,.ms3-compare-cell--only-official{background-color:#eff9fc!important;box-shadow:inset 0 0 0 2px #75bfd5!important}.ms3-compare-mark{float:right;display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;margin-left:5px;border-radius:50%;background:#fff;font:700 13px/18px Arial,sans-serif}.ms3-compare-mark--same{color:#07833b}.ms3-compare-mark--different{color:#c4261d}.ms3-compare-mark--only-store,.ms3-compare-mark--only-official{color:#1592b8}
    .ms3-summary-official-name{display:block;margin-bottom:3px;color:#607080;font-size:11px;font-weight:400}
    .ms3-compare-cell--same{background:#eaf7ef!important;box-shadow:inset 4px 0 #07833b!important;padding-left:10px!important}.ms3-compare-cell--different{background:#fff0ef!important;box-shadow:inset 4px 0 #c4261d!important;padding-left:10px!important}.ms3-compare-cell--only-store,.ms3-compare-cell--only-official{background:#eef9fd!important;box-shadow:inset 4px 0 #159bd0!important;padding-left:10px!important}.ms3-compare-actions{display:inline-flex;align-items:center;gap:5px;margin-left:7px;vertical-align:middle;white-space:nowrap}.ms3-compare-actions .ms3-spec-mark{margin:0}.ms3-compare-actions .ms3-spec-info{margin:0}.ms3-compare-actions .ms3-spec-official-link{margin:0;padding:3px 8px}.ms3-compare-actions .ms3-compare-mark{float:none;min-width:0;height:auto;margin:0;background:transparent;line-height:1}
    #ms3-spec-dialog{box-sizing:border-box;width:min(460px,calc(100vw - 30px));max-width:none;max-height:80vh;overflow:auto;padding:0;border:1px solid #d6dce4;border-radius:12px;box-shadow:0 18px 55px #0004;color:#171717;font:14px Arial,sans-serif}#ms3-spec-dialog::backdrop{background:#14202f77}.ms3-spec-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 16px;background:#f5f8fb;border-bottom:1px solid #e4e9ef}.ms3-spec-dialog-head strong{font-size:16px}.ms3-spec-dialog-head button{width:30px;height:30px;border:0;border-radius:50%;background:#e7edf3;font-size:22px;cursor:pointer}.ms3-spec-dialog-body{padding:16px}.ms3-spec-popup-status{margin-bottom:14px;padding:9px 11px;border-radius:7px;font-weight:700}.ms3-spec-popup-status--same{background:#eaf7ef;color:#087536}.ms3-spec-popup-status--different{background:#fff0ef;color:#b42318}.ms3-spec-popup-status--only-store,.ms3-spec-popup-status--only-official{background:#eef9fd;color:#126d90}.ms3-spec-side{display:grid;gap:6px;margin:12px 0}.ms3-spec-side>span{color:#607080;font-size:12px}.ms3-spec-side>strong{font-size:15px;line-height:1.45}.ms3-spec-official-item{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 10px;padding:7px 0;border-bottom:1px solid #edf0f3;line-height:1.4}.ms3-spec-official-item strong{grid-column:1/-1;font-weight:600}.ms3-spec-official-item span{text-align:left}.ms3-spec-popup-jump{grid-column:2;grid-row:2;padding:3px 9px}
    #ms3-summary-dialog{box-sizing:border-box;width:min(1120px,calc(100vw - 28px));max-width:none;max-height:88vh;overflow:hidden;padding:0;border:1px solid #d6dce4;border-radius:12px;box-shadow:0 18px 55px #0004;color:#171717;font:13px Arial,sans-serif}#ms3-summary-dialog[open]{display:flex;flex-direction:column}#ms3-summary-dialog::backdrop{background:#14202f77}.ms3-summary-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:15px 18px;background:#f5f8fb;border-bottom:1px solid #e4e9ef}.ms3-summary-head strong{display:block;font-size:17px;margin-bottom:7px}.ms3-summary-head #ms3-summary-counts{color:#526171;line-height:1.45}.ms3-summary-head button{flex:0 0 30px;width:30px;height:30px;border:0;border-radius:50%;background:#e7edf3;font-size:22px;cursor:pointer}.ms3-summary-link-wrap{padding:10px 18px;border-bottom:1px solid #e4e9ef}.ms3-summary-link-wrap a{color:#1457aa;font-weight:700;text-decoration:none}.ms3-summary-table-wrap{overflow:auto;overscroll-behavior:contain}.ms3-summary-table{width:100%;border-collapse:collapse;table-layout:fixed;min-width:0}.ms3-summary-table th,.ms3-summary-table td{padding:9px 11px;border-bottom:1px solid #edf0f3;text-align:left;vertical-align:top;line-height:1.4}.ms3-summary-table thead th{position:sticky;top:0;background:#f9fbfd;color:#526171;font-size:12px;z-index:1}.ms3-summary-table tbody th{width:20%;font-weight:600}.ms3-summary-table td:last-child{white-space:normal;font-weight:600;min-width:130px}.ms3-summary-row--same td:last-child{color:#087536}.ms3-summary-row--different td:last-child{color:#b42318}.ms3-summary-row--only-store td:last-child,.ms3-summary-row--only-official td:last-child{color:#126d90}
    .ms3-deeplink-highlight{outline:3px solid #f0ae2a!important;outline-offset:3px!important;background:#fff4cc!important;box-shadow:0 0 0 6px #f0ae2a33!important;transition:background .3s ease}
    .ms3-summary-launcher{position:fixed;right:18px;bottom:18px;z-index:2147483646;display:flex;align-items:center;gap:9px;max-width:calc(100vw - 24px);padding:10px 14px;border:1px solid #c7d2df;border-radius:999px;background:#fff;color:#17212b;box-shadow:0 6px 22px #0003;font:600 13px Arial,sans-serif;cursor:pointer}.ms3-summary-launcher:hover{background:#f5f8fb}.ms3-summary-launcher:focus-visible{outline:3px solid #7bb8ff;outline-offset:2px}.ms3-summary-launcher #ms3-summary-launcher-count{padding:3px 7px;border-radius:999px;background:#eaf7ef;color:#087536;font-size:11px;white-space:nowrap}.ms3-summary-launcher--different #ms3-summary-launcher-count{background:#fff0ef;color:#b42318}.ms3-summary-launcher-icon{display:inline-flex;align-items:center;justify-content:center;width:19px;height:19px;border-radius:50%;background:#f0f4f8;color:#435262;font-size:15px;line-height:1}
    .ms3-status{margin-left:6px;font-size:13px;line-height:1;vertical-align:middle;cursor:default}
    .ms3-showbtn{margin-left:6px;font-size:10px;line-height:1.5;border:1px solid #d0d7de;background:#fff;border-radius:10px;padding:1px 8px;cursor:pointer;color:#1254b3;vertical-align:middle;white-space:nowrap}
    .ms3-showbtn:hover{background:#f0f6ff;border-color:#1254b3}
    .ms3-spec-value--same{background:#e9f7ef!important;box-shadow:inset 4px 0 #067647!important}
    .ms3-spec-value--different{background:#fdecea!important;box-shadow:inset 4px 0 #b42318!important}
    .ms3-spec-value--only-store,.ms3-spec-value--only-official{background:#fff8e1!important;box-shadow:inset 4px 0 #f59e0b!important}
    .ms3-compare-cell--same{background:#e9f7ef!important;box-shadow:inset 0 -2px 0 #067647!important}
    .ms3-compare-cell--different{background:#fdecea!important;box-shadow:inset 0 -2px 0 #b42318!important}
    .ms3-compare-cell--only-store,.ms3-compare-cell--only-official{background:#fff8e1!important;box-shadow:inset 0 -2px 0 #f59e0b!important}
    .ms3-pop{position:absolute;z-index:2147483647;width:300px;background:#fff;border:1px solid #ddd;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:10px;font:12px Arial,sans-serif;color:#111}
    .ms3-pop b{font-size:13px}
    .ms3-pop-status{margin:6px 0 8px;font-weight:700}
    .ms3-offval{margin:6px 0;padding:6px;background:#f6f6f6;border-radius:4px;white-space:pre-line}
    .ms3-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
    .ms3-pop button,.ms3-pop a.ms3-btn{font-size:11px;padding:4px 8px;border-radius:4px;border:1px solid #ccc;background:#111;color:#fff;text-decoration:none;cursor:pointer}
    .ms3-pop button.sec{background:#fff;color:#111}
    #ms3-run-status{position:fixed;left:16px;top:16px;z-index:2147483646;width:min(460px,calc(100vw - 32px));padding:10px 12px;border:1px solid #d6dce4;border-radius:12px;background:#fff;color:#17212b;box-shadow:0 8px 24px #0003;font:13px Arial,sans-serif}
    #ms3-run-status strong{display:block;margin-bottom:4px;font-size:13px}
    .ms3-run-status__text{color:#526171;line-height:1.4}
    #ms3-run-status button{margin-top:8px;padding:4px 9px;border:1px solid #c8d6e6;border-radius:6px;background:#fff;color:#1457aa;font:600 12px Arial,sans-serif;cursor:pointer}
    #ms3-run-status button[hidden]{display:none}
    .ms3-run-status--searching,.ms3-run-status--loading,.ms3-run-status--checking{border-color:#f0d48a;background:#fffaf0}
    .ms3-run-status--verified{border-color:#b7e0c4;background:#f3fbf6}
    .ms3-run-status--failed{border-color:#f0b4ae;background:#fff6f5}
    @media(max-width:520px){#ms3-spec-dialog{max-height:84vh}#ms3-summary-dialog{width:calc(100vw - 12px);max-height:92vh}.ms3-summary-head{padding:12px}.ms3-summary-head strong{font-size:15px}.ms3-summary-link-wrap{padding:9px 12px}.ms3-summary-table{min-width:0;table-layout:auto}.ms3-summary-table thead{display:none}.ms3-summary-table tbody{display:block}.ms3-summary-table tbody tr{display:grid;grid-template-columns:1fr 1fr;gap:0 8px;padding:6px 0;border-bottom:1px solid #edf0f3}.ms3-summary-table tbody th{grid-column:1/-1;width:auto;padding:6px 9px;border:0}.ms3-summary-table tbody td{display:block;min-width:0;padding:5px 9px;border:0}.ms3-summary-table tbody td::before{content:attr(data-label);display:block;margin-bottom:3px;color:#607080;font-size:10px;font-weight:600}.ms3-summary-table td:last-child{grid-column:1/-1;min-width:0}.ms3-summary-launcher{right:12px;bottom:12px;gap:7px;padding:9px 12px;font-size:12px}.ms3-spec-dialog-head{padding:11px 12px}.ms3-spec-dialog-body{padding:12px}.ms3-spec-official-link{margin-left:5px;padding:3px 7px;font-size:11px}.ms3-spec-info{width:17px;height:17px;margin-left:4px}.ms3-compare-board{margin:12px 0;padding:12px}.ms3-compare-board__list{grid-template-columns:1fr;gap:7px}.ms3-compare-status-card{padding:9px}.ms3-compare-status-detail{min-height:0}}
  `);
  function pageModel() {
    const title = textOf(document.querySelector('h1')) || document.title;
    return extractModel(title + ' ' + location.pathname);
  }

  function slideIdentity(slide) {
    const link = slide.querySelector('a[href]');
    return slide.getAttribute('data-id') || slide.dataset.id || (link && link.pathname) || extractModel(textOf(slide) + ' ' + (link ? link.href : ''));
  }
  function compareProductsFromPage() {
    const itemSlider = document.querySelector('.js-comparison-items-slider');
    const cards = itemSlider
      ? [...itemSlider.querySelectorAll('.swiper-slide')].filter((slide) => !slide.classList.contains('swiper-slide-duplicate'))
      : [...document.querySelectorAll('.comparison-card, .js-comparison-item')];
    const blocks = [...document.querySelectorAll('.js-comparison-table-block, .comparison-table-block')];
    if (!cards.length || !blocks.length) return [];
    const seen = new Set();
    return cards.map((card, column) => {
      const link = card.querySelector('a[href]');
      const title = textOf(card.querySelector('.comparison-card__type-and-title, .js-comparison-item-title, a') || card);
      const href = link ? link.href : '';
      const rawId = card.dataset.id || card.getAttribute('data-id') || (link && link.pathname) || String(column);
      const model = extractModel(title + ' ' + href + ' ' + rawId);
      if (!model || seen.has(rawId)) return null;
      seen.add(rawId);
      const specs = {};
      const cellMap = new Map();
      blocks.forEach((block) => {
        const headers = [...block.querySelectorAll('.js-comparison-table-block-header, .comparison-table-block__headers-column .comparison-table-block__header, .comparison-table-block__header')];
        const slides = [...block.querySelectorAll('.swiper-slide')].filter((slide) => !slide.classList.contains('swiper-slide-duplicate'));
        const matched = slides.find((slide) => slideIdentity(slide) === rawId);
        const slide = matched || slides[column];
        if (!slide) return;
        const cells = [...slide.querySelectorAll('.js-comparison-table-block-cell, .js-comparison-cell')];
        headers.forEach((header, index) => {
          const name = textOf(header);
          const cell = cells[index];
          const value = cell ? textOf(cell) : '';
          if (name && value && specs[name] == null) {
            specs[name] = value;
            cellMap.set(name, cell);
          }
        });
      });
      const context = buildProductContext({ model, title, href, specs });
      return { model, title, href, card, column, specs, cellMap, context };
    }).filter((product) => product && Object.keys(product.specs).length);
  }

  function ensureCompareBoard(products) {
    const root = document.querySelector('.js-compare_page') || document.querySelector('.js-comparison-table') || document.querySelector('main') || document.body;
    let board = document.getElementById('ms3-compare-board');
    if (!board) {
      board = document.createElement('section');
      board.id = 'ms3-compare-board';
      board.className = 'ms3-compare-board';
      const head = document.createElement('div');
      head.className = 'ms3-compare-board__head';
      const title = document.createElement('strong');
      title.textContent = 'Проверка характеристик по официальному сайту Miele';
      const note = document.createElement('span');
      note.textContent = 'Модели проверяются по очереди, статус обновляется отдельно';
      head.append(title, note);
      const list = document.createElement('div');
      list.className = 'ms3-compare-board__list';
      board.append(head, list);
      const heading = root && root.querySelector('h1');
      const top = root && root.querySelector('.comparison__top');
      if (heading) heading.insertAdjacentElement('afterend', board);
      else if (top) top.insertAdjacentElement('afterbegin', board);
      else if (root) root.prepend(board);
    }

    const list = board.querySelector('.ms3-compare-board__list');
    list.textContent = '';
    products.forEach((product) => {
      const card = document.createElement('div');
      card.className = 'ms3-compare-status-card';
      const title = document.createElement('strong');
      title.textContent = product.model + (product.context && product.context.seriesPhrases[0] ? ' · ' + product.context.seriesPhrases[0] : '');
      const state = document.createElement('span');
      state.className = 'ms3-compare-state';
      const detail = document.createElement('div');
      detail.className = 'ms3-compare-status-detail';
      const action = document.createElement('button');
      action.className = 'ms3-compare-action';
      action.type = 'button';
      action.hidden = true;
      action.addEventListener('click', () => {
        if (product.state === 'failed') {
          runCompareProduct(product);
          return;
        }
        if (product.state === 'verified' && product.rows) {
          const dialog = renderSummaryPopup(product.model, product.rows, product.officialUrl, false);
          if(dialog){
            dialog.ptnProducts=products;
            dialog.ptnIndex=products.indexOf(product);
            dialog.querySelector('.ms3-summary-table-wrap').classList.remove('ptn-hidden');
            if(!dialog.open)dialog.showModal();
          }
        }
      });
      card.append(title, state, detail, action);
      const links = document.createElement('div');
      links.className = 'ms3-official-links__list';
      links.style.marginTop = '8px';
      card.appendChild(links);
      list.appendChild(card);
      product.statusNodes = { card, state, detail, action, links };
    });
    return board;
  }

  function updateCompareStatus(product, status, detail) {
    if (!product.statusNodes) return;
    const labels = {
      queued: 'В очереди', searching: 'Ищу официальную карточку', loading: 'Загружаю карточку',
      checking: 'Сверяю характеристики', verified: 'Проверено', failed: 'Не удалось проверить',
    };
    product.state = status;
    product.statusNodes.state.className = 'ms3-compare-state ms3-compare-state--' + status;
    product.statusNodes.state.textContent = labels[status] || status;
    product.statusNodes.detail.textContent = detail || '';
    const action = product.statusNodes.action;
    action.hidden = status !== 'verified' && status !== 'failed';
    action.textContent = status === 'failed' ? 'Повторить' : 'Подробная сверка';
  }

  function decorateCompareCells(product, rows) {
    const byStoreName = new Map();
    rows.forEach((row) => {
      if (!row.oursName) return;
      if (!byStoreName.has(row.oursName)) byStoreName.set(row.oursName, []);
      byStoreName.get(row.oursName).push(row);
    });
    byStoreName.forEach((matches, name) => {
      const cell = product.cellMap && product.cellMap.get(name);
      if (!cell) return;
      cell.querySelectorAll('.ms3-spec-added, .ms3-compare-actions, .ms3-compare-mark, .ms3-status, .ms3-showbtn').forEach((node) => node.remove());
      cell.classList.remove('ms3-compare-cell--same', 'ms3-compare-cell--different', 'ms3-compare-cell--only-store', 'ms3-compare-cell--only-official');
      const status = specStatus(matches);
      cell.classList.add('ms3-compare-cell--' + status);
      cell.setAttribute('data-ms3-verification', status);
      const title = name + ' (' + product.model + ')';

      const mark = document.createElement('span');
      mark.className = 'ms3-spec-added ms3-status ms3-spec-mark ms3-spec-mark--' + status;
      mark.title = statusLabel(status);
      mark.setAttribute('aria-label', statusLabel(status));
      mark.textContent = miniIcon(status);
      cell.appendChild(mark);

      const info = document.createElement('button');
      info.className = 'ms3-spec-added ms3-showbtn';
      info.type = 'button';
      info.title = 'Показать значение с официального сайта Miele и скопировать';
      info.setAttribute('aria-label', 'Показать официальную характеристику: ' + title);
      info.textContent = 'оф. сайт';
      info.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        showSpecPop(info, title, matches, product.officialUrl);
      });
      cell.appendChild(info);
    });
  }

  function compareCountSummary(rows) {
    const counts = rows.reduce((result, row) => {
      result[row.status] = (result[row.status] || 0) + 1;
      return result;
    }, {});
    return 'Совпадений: ' + (counts.same || 0)
      + ' · расхождений: ' + (counts.different || 0)
      + ' · только в магазине: ' + (counts['only-store'] || 0)
      + ' · только на оф. сайте: ' + (counts['only-official'] || 0);
  }

  function runCompareProduct(product) {
    if (product.pending) return product.pending;
    updateCompareStatus(product, 'searching', 'Ищу точную модель на официальном сайте…');
    const pending = (async () => {
      if (!Object.keys(product.specs).length) throw new Error('Не удалось прочитать параметры из таблицы сравнения.');
      const official = await officialProduct(product.model, (status, message) => updateCompareStatus(product, status, message), product.context);
      if (!official) throw new Error('Не найдена или не загрузилась точная официальная карточка.');
      updateCompareStatus(product, 'checking', 'Сравниваю данные магазина с официальной карточкой…');
      const rows = canonicalRows(product.specs, official, product.model);
      if (!rows.length) throw new Error('Не удалось сопоставить характеристики этой модели.');
      product.rows = rows;
      product.officialUrl = official.url;
      decorateCompareCells(product, rows);
      if (product.statusNodes && product.statusNodes.links) fillOfficialLinks(product.statusNodes.links, product.model, official, product.context);
      updateCompareStatus(product, 'verified', compareCountSummary(rows));
      return rows;
    })().catch((error) => {
      product.rows = null;
      if (product.statusNodes && product.statusNodes.links) fillOfficialLinks(product.statusNodes.links, product.model, null, product.context);
      updateCompareStatus(product, 'failed', error && error.message || 'Проверка завершилась ошибкой.');
      return null;
    }).finally(() => { product.pending = null; });
    product.pending = pending;
    return pending;
  }

  async function runComparePage() {
    if (compareRunPromise) return compareRunPromise;
    const products = compareProductsFromPage();
    if (!products.length) {
      setRunStatus('failed', 'На странице сравнения не нашёл модели. Нужны карточки товаров и таблица характеристик.');
      return;
    }
    ensureCompareBoard(products);
    products.forEach((product) => updateCompareStatus(product, 'queued', 'Ожидаю очереди. Модели проверяются по одной, чтобы не упираться в лимит запросов.'));
    const pending = (async () => {
      for (const product of products) await runCompareProduct(product);
    })();
    compareRunPromise = pending;
    try { await pending; }
    finally { if (compareRunPromise === pending) compareRunPromise = null; }
  }

  async function run() {
    window.__ms3Run = run;
    if (runPromise) return runPromise;
    const pending = runOnce();
    runPromise = pending;
    try { return await pending; }
    finally { if (runPromise === pending) runPromise = null; }
  }

  function ensureRunStatus() {
    let box = document.getElementById('ms3-run-status');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'ms3-run-status';
    box.innerHTML = '<strong></strong><div class="ms3-run-status__text"></div><button type="button">Повторить</button>';
    box.querySelector('button').addEventListener('click', () => run());
    document.body.appendChild(box);
    return box;
  }
  function setRunStatus(state, message) {
    const box = ensureRunStatus();
    if (!box) return;
    const titles = { searching: 'Ищу официальные карточки', loading: 'Загружаю характеристики', checking: 'Сверяю', verified: 'Сверка готова', failed: 'Сверка не выполнена' };
    box.className = 'ms3-run-status ms3-run-status--' + state;
    const title = box.querySelector('strong');
    const text = box.querySelector('.ms3-run-status__text');
    const button = box.querySelector('button');
    if (title) title.textContent = titles[state] || state;
    if (text) text.textContent = message || '';
    if (button) button.hidden = state !== 'failed';
  }
  async function runOnce() {
    const model = pageModel();
    if (!model) {
      setRunStatus('failed', 'Модель в заголовке страницы не распознана. Откройте карточку товара.');
      return;
    }
    const ours = parseDealer(document);
    if (!Object.keys(ours).length) {
      setRunStatus('failed', 'Характеристики магазина ещё не загрузились или блок .characteristics__row не найден.');
      return;
    }
    const title = textOf(document.querySelector('h1')) || document.title;
    const context = buildProductContext({ model, title, href: location.href, specs: ours });
    setRunStatus('searching', 'Модель ' + model + '. Запускаю поиск на официальных сайтах…');
    let official = null;
    try {
      official = await officialProduct(model, (state, message) => setRunStatus(state, message), context) || getCache(model, context);
    } catch (error) {
      setRunStatus('failed', error && error.message || 'Поиск завершился ошибкой.');
      return;
    }
    if (!official) {
      renderOfficialLinks(model, null, context);
      setRunStatus('failed', 'Официальная карточка ' + model + ' не загрузилась. Над характеристиками есть поиск по DE, UK, COM и KZ.');
      watchForOfficialCapture(model, context);
      return;
    }
    setRunStatus('checking', 'Сверяю ' + Object.keys(ours).length + ' полей магазина с ' + (official.sites || []).length + ' официальными карточками…');
    const rows = canonicalRows(ours, official, model);
    if (!rows.length) {
      renderOfficialLinks(model, official, context);
      setRunStatus('failed', 'Карточки загрузились, но сопоставить характеристики не удалось.');
      return;
    }
    renderOfficialLinks(model, official, context);
    decorateDealerRows(rows, official.url);
    renderSummaryPopup(model, rows, official.url);
    const counts = rows.reduce((result, row) => { result[row.status] = (result[row.status] || 0) + 1; return result; }, {});
    setRunStatus('verified', 'Готово: совпало ' + (counts.same || 0) + ', расхождений ' + (counts.different || 0) + ', только в магазине ' + (counts['only-store'] || 0) + '. Источники: ' + (official.sites || []).map((site) => site.label).join(', '));
  }

  function initDealer() {
    try { GM_registerMenuCommand('Сверить характеристики v3.29.1', run); } catch (_) {}
    ensureLaunchButton('Сверить с оф. сайтом', run);
  }

  function initCompare() {
    try { GM_registerMenuCommand('Сверить модели на странице сравнения Miele', runComparePage); } catch (_) {}
    ensureLaunchButton('Сверить все модели', runComparePage);
  }

  function init() {
    const officialHost = !!siteByHost(location.hostname);
    const officialProduct = /(?:\/product\/|product-details|\/e\/[^/]+-\d+-p|[?&]mat=\d+)/i.test(location.href);
    if (officialHost && officialProduct) {
      initOfficialCapture();
      initOfficialDeepLink();
      return;
    }
    if (!/miele-store\.ru$/.test(location.hostname.replace(/^www\./, ''))) return;
    if (/^\/compare(?:\/|$)/i.test(location.pathname) || document.querySelector('.js-compare_page') || document.querySelector('.js-comparison-table')) {
      initCompare();
      return;
    }
    initDealer();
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
   const css=make('style','ptn-style',`#ms3-summary-dialog[data-ptn],.ptn-restore{--a:#990019;--t:#1e2b38;--p:#f1f4f8}
#ms3-summary-dialog[data-ptn]{box-sizing:border-box!important;overflow:hidden!important;border-radius:17px!important;border:1px solid #82909c55!important;box-shadow:0 18px 62px #0005!important;flex-direction:column!important;font-family:system-ui,Arial,sans-serif!important;}
#ms3-summary-dialog[data-ptn].open,#ms3-summary-dialog[data-ptn]#gcv-panel:not(.gcv-collapsed){display:flex!important}
#ms3-summary-dialog[data-ptn].gcv-collapsed{width:auto!important;max-width:96vw!important}
#ms3-summary-dialog[data-ptn].gcv-collapsed .ptn-bar,#ms3-summary-dialog[data-ptn].ptn-down,#ms3-summary-dialog[data-ptn] .ptn-hidden,#ms3-summary-dialog[data-ptn] .ptn-bar [hidden]{display:none!important}
#ms3-summary-dialog[data-ptn]>:first-child{flex:none!important;display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#670014!important;border-bottom:3px solid #990019!important;padding:13px 15px!important;color:white!important}
#ms3-summary-dialog[data-ptn]>:first-child :is(b,.logo,.gcv-title,strong,#ms3-summary-counts){color:white!important}
#ms3-summary-dialog[data-ptn]>:first-child .logo,#ms3-summary-dialog[data-ptn] :is(.gcv-run,#kb-run,#kd-run,.omk-run,#run){background:#990019!important;color:white!important;border:none!important;border-radius:9px!important}
#ms3-summary-dialog[data-ptn] .ptn-scroll{min-height:0;overflow:auto!important;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#990019 transparent;overflow-wrap:anywhere}
#ms3-summary-dialog[data-ptn] .ptn-bar{display:flex;flex-direction:column;flex:none;gap:8px;background:var(--p);padding:10px 12px;color:var(--t);border-bottom:1px solid #8797a538}
#ms3-summary-dialog[data-ptn] .ptn-line,#ms3-summary-dialog[data-ptn] .ptn-links{display:flex;gap:6px;align-items:center;min-width:0;overflow-x:auto;scrollbar-width:thin}
#ms3-summary-dialog[data-ptn] .ptn-line{flex-wrap:wrap}
#ms3-summary-dialog[data-ptn] .ptn-line strong{margin-right:auto;letter-spacing:.07em;font:700 11px system-ui;color:inherit}
#ms3-summary-dialog[data-ptn] button.ptn-btn,#ms3-summary-dialog[data-ptn] button.ptn-link,#ms3-summary-dialog[data-ptn] button.ptn-fold,.ptn-restore,.ptn-pop-jump{box-sizing:border-box;cursor:pointer;appearance:none;font:600 12px/1.35 system-ui!important;text-transform:none!important;white-space:nowrap;letter-spacing:normal;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;padding:7px 10px!important;border-radius:8px!important;color:var(--t)!important;background:transparent!important;border:1px solid #8896a664!important;height:auto!important;min-width:0}
#ms3-summary-dialog[data-ptn] .ptn-links .ptn-btn{max-width:min(290px,70vw);overflow:hidden;text-overflow:ellipsis;display:block}
#ms3-summary-dialog[data-ptn] .ptn-btn:hover,#ms3-summary-dialog[data-ptn] .ptn-btn[aria-current=true],#ms3-summary-dialog[data-ptn] button.ptn-link:hover,.ptn-restore,.ptn-pop-jump{background:#990019!important;color:white!important;border-color:transparent!important}
#ms3-summary-dialog[data-ptn] button.ptn-link{display:flex;margin-top:6px;gap:4px;padding:4px 7px!important;font-size:11px!important;color:#990019!important}
#ms3-summary-dialog[data-ptn] button.ptn-fold{display:flex;width:100%;margin:12px 0 6px;justify-content:space-between;text-align:left;white-space:normal;background:var(--p)!important;border-left:4px solid #990019!important;padding:12px!important;font-size:14px!important}
#ms3-summary-dialog[data-ptn] .ptn-fold:after{content:'−';margin-left:8px;font-size:18px}
#ms3-summary-dialog[data-ptn] .ptn-fold[aria-expanded=false]:after{content:'+'}
#ms3-summary-dialog[data-ptn] .ptn-model-select{font:500 12px system-ui!important;max-width:100%;width:100%;height:32px!important;box-sizing:border-box;color:var(--t)!important;background:var(--p)!important;border:1px solid #8797a55c!important;padding:4px 8px;border-radius:7px}
.ptn-restore{position:fixed;right:14px;bottom:16px;z-index:2147483647;pointer-events:auto;box-shadow:0 6px 24px #0004;padding:12px 18px!important}
.ptn-pop-jump{margin:8px 0}
#ms3-summary-dialog[data-ptn] table{overflow-wrap:anywhere}
#ms3-summary-dialog[data-ptn] .gcv-list{max-height:none!important}
#ms3-summary-dialog[data-ptn] .ptn-gcell{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px;border-bottom:1px solid #cad4df}
#ms3-summary-dialog[data-ptn] .ptn-gcell small{display:block;color:#546476}
@media(max-width:600px),(max-height:520px){#ms3-summary-dialog[data-ptn] .ptn-line strong{display:none}#ms3-summary-dialog[data-ptn] .ptn-line{flex-wrap:nowrap}#ms3-summary-dialog[data-ptn] .ptn-bar{gap:4px;padding:6px}#ms3-summary-dialog[data-ptn] .ptn-fold{font-size:12px!important}#ms3-summary-dialog[data-ptn] .ptn-scroll{padding:7px!important}#ms3-summary-dialog[data-ptn]>:first-child{padding:7px!important;max-height:22dvh;overflow:auto}#ms3-summary-dialog[data-ptn] .ptn-scroll table{min-width:480px}}

#ms3-summary-dialog[data-ptn] .ptn-model-select{display:none}
#ms3-summary-dialog[data-ptn] .ptn-links .ptn-btn{max-width:calc((100% - 18px)/4);min-width:min(100%,140px)}
#ms3-summary-dialog[data-ptn] .ptn-links .ptn-btn:focus-visible,#ms3-summary-dialog[data-ptn] .ptn-btn:focus-visible{outline:2px solid #990019;outline-offset:-2px}
@media(max-width:680px){#ms3-summary-dialog[data-ptn] .ptn-model-select{display:block}#ms3-summary-dialog[data-ptn] .ptn-model-select+.ptn-links{display:none}}

#ms3-summary-dialog[data-ptn] .ptn-links{position:relative}
#ms3-summary-dialog[data-ptn] .ptn-scroll{scroll-padding-top:8px}
#ms3-summary-dialog[data-ptn] .ptn-model-select:focus-visible{outline:2px solid #990019}
#ms3-summary-dialog[data-ptn] .ptn-line .ptn-btn:last-child{margin-left:auto}
#ms3-summary-dialog[data-ptn] .ptn-fold:hover{border-color:#990019!important}
#ms3-summary-dialog[data-ptn] .ptn-scroll[class*="ptn-scroll"] table{font-variant-numeric:tabular-nums}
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
   if(tv)panel.ptnDetail=node=>scope.querySelector('#modalBody').prepend(btn('↗ К характеристике',()=>jump(node),'ptn-pop-jump'));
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
   scope.addEventListener('click',e=>{
     const row=e.target.closest('tr,.characteristics__row,.js-compare-row,.sg-more > div,.js-comparison-table-block-cell,.js-comparison-cell');
     if(!row)return;
     const link=row.querySelector('.ptn-link'),target=panel.contains(row)?null:e.target.closest(cells)||row;
     if(!link&&!target)return;
     setTimeout(()=>{
       const pop=scope.querySelector(tv?'#modal.open #modalBody':g?'.gcv-popover':'.'+id+'-pop');
       if(pop&&!pop.querySelector('.ptn-pop-jump'))pop.prepend(btn('↗ К характеристике',()=>link?link.click():jump(target),'ptn-pop-jump'));
     },0);
   },true);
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
})({"brand": "Miele", "id": "ms3", "accent": "#990019", "ink": "#670014", "light": true, "legacy": false, "version": "3.29.1", "file": "miele-store-spec-checker.user.js"});
