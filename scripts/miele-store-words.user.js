// ==UserScript==
// @name         Miele-store: проверка английских слов
// @namespace    miele-store-content-check
// @version      1.0.1
// @description  Проверка латиницы на странице, в карточках и названиях тегов. Подборки по категориям, словарь и отчёты.
// @match        *://miele-store.ru/*
// @match        *://www.miele-store.ru/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  /* =====================================================================
     НАСТРОЙКИ
  ===================================================================== */
  const CONFIG = {
    links: [
      // === ГЛАВНЫЕ ССЫЛКИ (всегда видны) ===
      { name: 'Главная', url: '/' },
      { name: 'Карточка (пример)', url: '/market/washing-machine/frontalnaya-zagruzka/stiralnaya-mashina-miele-wei865-wps.html' },
      { name: 'Статьи', url: '/articles/' },
      { name: 'Глоссарий', url: '/glossary/' },
      { name: 'Отзывы магазина', url: '/reviews-store/' },
      { name: 'Акции', url: '/sales/' },
      { name: 'Рейтинги', url: '/ratings/reytingi-tekhniki-miele-2026-goda/' },

      // === МИР MIELE И СЕРВИС ===
      { name: 'Мир Miele и сервис', section: true, id: 'info' },
      { name: 'Глоссарий', url: '/glossary/' },
      { name: 'Шоу-рум', url: '/showroom/' },
      { name: 'Дизайнерам', url: '/dizayneram/' },
      { name: 'О Miele', url: '/about/' },
      { name: 'Доставка и оплата', url: '/delivery/' },
      { name: 'Подключение', url: '/podklyuchenie/' },
      { name: 'Гарантия', url: '/garantiya/' },
      { name: 'Инструкции', url: '/instructions/' },
      { name: 'Сервис', url: '/service/' },
      { name: 'Ремонт Miele', url: '/remont-miele/' },
      { name: 'Возврат и обмен', url: '/vozvrat/' },
      { name: 'Подборщик пылесосов', url: '/market/pylesosy/podbor/' },
      { name: 'Видео', url: '/video/' },
      { name: 'Контакты', url: '/contacts/' },

      // === СТИРАЛЬНАЯ И СУШИЛЬНАЯ ТЕХНИКА ===
      { name: 'Стиральная и сушильная техника', section: true, id: 'laundry' },
      { name: 'Стиральные машины', url: '/market/washing-machine/' },
      { name: 'Сушильные шкафы', url: '/market/sushilnye-shkafi/' },
      { name: 'Сушильные машины', url: '/market/sushilnye-mashiny/' },
      { name: 'Гладильные машины', url: '/market/gladilnye-mashiny/' },
      { name: 'Комплекты В/С', url: '/market/complects-miele/' },

      // === ВСТРАИВАЕМАЯ ТЕХНИКА ДЛЯ КУХНИ ===
      { name: 'Встраиваемая техника для кухни', section: true, id: 'kitchen' },
      { name: 'Духовые шкафы', url: '/market/duhovie-shkafy/' },
      { name: 'Посудомоечные машины', url: '/market/posudomojki/' },
      { name: 'Вытяжки', url: '/market/vytyazhki/' },
      { name: 'Пароварки', url: '/market/parovarki/' },
      { name: 'Микроволновые печи', url: '/market/mikrovolnovye-pechi/' },
      { name: 'Подогреватели посуды', url: '/market/podogrevateli/' },
      { name: 'Варочные центры', url: '/market/varochhnie-centri/' },
      { name: 'Варочные панели', url: '/market/varochnie-paneli/', hasSub: true, subId: 'varochnie' },
      { name: '└ Все варочные панели', url: '/market/varochnie-paneli/', sub: true, parent: 'varochnie' },
      { name: '└ Рекомендации', url: '/market/varochnie-paneli/recommend/', sub: true, parent: 'varochnie' },
      { name: '└ Серые варочные панели', url: '/market/varochnie-paneli/recommend/serye-varochnye-paneli/', sub: true, parent: 'varochnie' },

      // === ОТДЕЛЬНОСТОЯЩАЯ ТЕХНИКА ===
      { name: 'Отдельностоящая техника', section: true, id: 'standalone' },
      { name: 'Кофемашины', url: '/market/kofemashiny/' },
      { name: 'Холодильники', url: '/market/holodilniki/' },
      { name: 'Винные шкафы', url: '/market/holodilniki/vinnye/' },
      { name: 'Пылесосы', url: '/market/pylesosy/', hasSub: true, subId: 'pylesosy' },
      { name: '└ Без мешка (Blizzard)', url: '/market/pylesosy/bezmeshkovye-pylesosy/', sub: true, parent: 'pylesosy' },
      { name: '└ Серия Classic C1', url: '/market/pylesosy/seriya-classic-c/', sub: true, parent: 'pylesosy' },
      { name: '└ Вертикальные беспроводные', url: '/market/pylesosy/vertikalnye-besprovodnye/', sub: true, parent: 'pylesosy' },
      { name: '└ Роботы-пылесосы', url: '/market/pylesosy/robotpylesos1/', sub: true, parent: 'pylesosy' },
      { name: '└ Серия Complete C3 (S8)', url: '/market/pylesosy/seriya-complete-c3-s8/', sub: true, parent: 'pylesosy' },
      { name: '└ Серия Guard M1', url: '/market/pylesosy/pylesosy-serii-guard-m1/', sub: true, parent: 'pylesosy' },

      // === АКСЕССУАРЫ И СРЕДСТВА ===
      { name: 'Аксессуары и средства', section: true, id: 'accessories' },
      { name: 'Аксессуары', url: '/market/aksessuary/' },
      { name: 'Моющие и чистящие средства', url: '/market/moyushchie-i-chistyashchie-sredstva/' },

      // === ПРОФЕССИОНАЛЬНАЯ ТЕХНИКА ===
      { name: 'Профессиональная техника', section: true, id: 'professional' },
      { name: 'Проф. стиральные машины', url: '/market/professionalnye-stiralnye-mashiny/' },
      { name: 'Проф. сушильные машины', url: '/market/professionalnye-sushilnye-mashiny/' },
      { name: 'Проф. посудомоечные', url: '/market/professionalnye-posudomoechnye-mashiny/' },
    ],

    catalogs: [
      { name: 'Вакууматоры',url:'/market/vakuumatory/' },
      { name: 'Аксессуары для профтехники',url:'/market/aksessuary-dlya-proftekhniki/' },
      { name: 'Профессиональные стирально-сушильные машины',url:'/market/professionalnye-stiralno-sushilnie-mashiny/' },
      { name: 'Стиральные машины', url: '/market/washing-machine/' },
      { name: 'Сушильные шкафы', url: '/market/sushilnye-shkafi/' },
      { name: 'Сушильные машины', url: '/market/sushilnye-mashiny/' },
      { name: 'Гладильные машины', url: '/market/gladilnye-mashiny/' },
      { name: 'Комплекты', url: '/market/complects-miele/' },
      { name: 'Духовые шкафы', url: '/market/duhovie-shkafy/' },
      { name: 'Варочные панели', url: '/market/varochnie-paneli/' },
      { name: 'Посудомоечные машины', url: '/market/posudomojki/' },
      { name: 'Вытяжки', url: '/market/vytyazhki/' },
      { name: 'Пароварки', url: '/market/parovarki/' },
      { name: 'Кофемашины', url: '/market/kofemashiny/' },
      { name: 'Микроволновые печи', url: '/market/mikrovolnovye-pechi/' },
      { name: 'Варочные центры', url: '/market/varochhnie-centri/' },
      { name: 'Холодильники', url: '/market/holodilniki/' },
      { name: 'Пылесосы', url: '/market/pylesosy/' },
      { name: 'Аксессуары', url: '/market/aksessuary/' },
      { name: 'Моющие и чистящие средства', url: '/market/moyushchie-i-chistyashchie-sredstva/' },
      { name: 'Профессиональные стиральные', url: '/market/professionalnye-stiralnye-mashiny/' },
      { name: 'Профессиональные сушильные', url: '/market/professionalnye-sushilnye-mashiny/' },
      { name: 'Профессиональные посудомоечные', url: '/market/professionalnye-posudomoechnye-mashiny/' },
    ],

    bulk: {
      concurrency: 3,
      delayMs: 250,
      maxPages: 100,
      paginationRe: /(?:PAGEN_\d+|[?&]page|[?&]PAGE)=\d+/i,
    },

    exclude: [
      'header', 'footer', 'nav', 'script', 'style', 'noscript', 'textarea', 'select',
      '#fwc-panel', '[class*="cookie"]', '.card-type-and-title__title', '.page-title',
      '.characteristics__section-title', '.characteristics__sub-info',
      '.product-reviews__title', '.questions__title', '.sidebar-documentation__title',
      '.sidebar-options__subtitle', '.sidebar-credit__product-type',
    ].join(', '),

    wholePage: { id: 'page', name: 'Вся страница', selector: 'body' },

    pages: [
      {
        id: 'product',
        name: 'Карточка товара',
        urlRe: /^\/market\/.+\.html$/,
        blocks: [
          { id: 'desc', name: 'Описание', selector: '.product-description' },
          { id: 'specs', name: 'Технические характеристики', selector: '.characteristics__inner' },
          { id: 'reviews', name: 'Отзывы', selector: '.product-reviews' },
          {
            id: 'overs',
            name: 'Обзоры',
            heading: /^Обзор/i,
            stop: /^(С этим товаром|Вопросы и ответы|О бренде)/i,
          },
          {
            id: 'after',
            name: 'Текст после обзоров',
            heading: /^О бренде/i,
            stop: /^(Аксессуары|Видео о|Мы помним|Ответы на часто)/i,
          },
        ],
      },
      {
        id: 'catalog',
        name: 'Каталог',
        urlRe: /^\/market\//,
        blocks: [
          { id: 'cards', name: 'Карточки товаров на экране', selector: '.catalog-card, .product-card, .catalog-item' },
          { id:'intro',name:'Текст о категории или подборке',selector:'main .simple-text__content' },
          { id:'tags', name:'Названия тегов на странице', selector:'.catalog-tags .tags__item, .collection-tags .tags__item'  },
        ],
      },
      {
        id: 'article',
        name: 'Статья',
        urlRe: /^\/articles\/.+/,
        blocks: [
          { id: 'text', name: 'Текст статьи', selector: 'article, [class*="article__content"], [class*="article-content"]' },
        ],
      },
      {
        id: 'articles',
        name: 'Статьи (список)',
        urlRe: /^\/articles\/?$/,
        blocks: [
          { id: 'cards', name: 'Карточки статей', selector: '[class*="article-card"], [class*="article-item"]' },
        ],
      },
      {
        id: 'glossary',
        name: 'Глоссарий',
        urlRe: /^\/glossary/,
        blocks: [
          { id: 'text', name: 'Текст глоссария', selector: 'article, [class*="glossary"], main' },
        ],
      },
      {
        id: 'reviews',
        name: 'Отзывы',
        urlRe: /^\/reviews/,
        blocks: [
          { id: 'cards', name: 'Отзывы', selector: '[class*="review-card"], [class*="review-item"], [class*="reviews__item"]' },
        ],
      },
      {
        id: 'sales',
        name: 'Акции',
        urlRe: /^\/sales/,
        blocks: [
          { id: 'cards', name: 'Карточки акций', selector: '[class*="sale-card"], [class*="sales-item"], [class*="promo-card"]' },
        ],
      },
      {
        id: 'ratings',
        name: 'Рейтинги',
        urlRe: /^\/ratings\//,
        blocks: [
          { id: 'text', name: 'Текст рейтинга', selector: 'article, [class*="rating-content"], [class*="ratings__content"]' },
        ],
      },
      {
        id: 'home',
        name: 'Главная страница',
        urlRe: /^\/?$/,
        blocks: [
          { id: 'main', name: 'Основной контент', selector: 'main, [role="main"]' },
        ],
      },
    ],

    brands: [
      'Miele', 'Kvalitet', 'Trade', 'Artplay',
      'TwinDos', 'PowerWash', 'QuickPowerWash', 'CapDosing', 'AddLoad',
      'EcoFeedback', 'DirectSensor', 'ProfiEco', 'AutoClean', 'AllergoWash',
      'PreIroning', 'SingleWash', 'SoftSteam', 'StainRemoval', 'UltraPhase',
      'UltraColor', 'WoolCare', 'FragranceDos', 'Waterproof', 'MasterCool',
      'Dialog', 'Edition', 'Chrome', 'White', 'Lotus', 'Nova', 'Gala',
      'Side-by-Side', 'Wi-Fi', 'WiFi', 'USB', 'HDMI', 'LED', 'LCD', 'TFT',
      'jpg', 'pdf', 'mb', 'kb',
    ],

    forceFlag: ['wok'],
    ignoreWordsWithDigits: true,
    ignoreInParentheses: true,
    ignoreUrlsAndEmails: true,
    minLength: 2,
  };

  /* ===================================================================== */

  const STORE_ALLOW = 'fwc_allowlist';
  const STORE_COLLAPSED = 'fwc_collapsed';
  const STORE_SECTIONS = 'fwc_sections';
  const STORE_REPORT = 'fwc_report';
  const STORE_OPEN = 'fwc_open';
  const LS_BACKUP = 'fwc_allowlist_backup';

  function getUserWords() {
    let list = GM_getValue(STORE_ALLOW, []);
    if (!Array.isArray(list)) list = [];
    if (!list.length) {
      try {
        const b = JSON.parse(localStorage.getItem(LS_BACKUP) || '[]');
        if (Array.isArray(b) && b.length) {
          list = b;
          GM_setValue(STORE_ALLOW, list);
        }
      } catch (e) { /* ignore */ }
    }
    return list.filter(w=>typeof w==="string");
  }

  function saveUserWords(list) {
    GM_setValue(STORE_ALLOW, list);
    try {
      localStorage.setItem(LS_BACKUP, JSON.stringify(list));
    } catch (e) { /* ignore */ }
  }

  const getAllow = () => new Set([...CONFIG.brands, ...getUserWords()].map(w => w.toLowerCase()));

  function addWords(str) {
    const list = getUserWords();
    const have = new Set(list.map(w => w.toLowerCase()));
    const all = [];
    const added = [];

    String(str)
      .split(/[\s,;]+/)
      .map(w => w.replace(/^[\s"'`\[\]()]+|[\s"'`\[\](),]+$/g, '').trim())
      .filter(Boolean)
      .forEach(w => {
        const lower = w.toLowerCase();
        all.push(lower);
        if (!have.has(lower)) {
          list.push(w);
          have.add(lower);
          added.push(w);
        }
      });

    saveUserWords(list);
    return { all, added };
  }

  function removeWord(w) {
    saveUserWords(getUserWords().filter(x => x.toLowerCase() !== w.toLowerCase()));
  }

  const esc = s =>
    String(s || '').replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  GM_addStyle('mark.fwc-mark{background:#ffdf80!important;color:#30220a!important;outline:1px solid #e8ad29;border-radius:3px}body.fwc-picking,body.fwc-picking *{cursor:crosshair!important}');
  /* ===================== ПОИСК СЛОВ ===================== */

  const WORD_RE = /[A-Za-z0-9][A-Za-z0-9''-]*/g;
  const URL_RE = /(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
  const BLOCK_PARENT = 'p,li,div,tr,td,th,h1,h2,h3,h4,h5,h6,dd,dt,section,article';

  function isAllowedWord(w, allow) {
    if (allow.has(w.toLowerCase())) return true;
    return w.includes('-') && w.split('-').every(p => !p || allow.has(p.toLowerCase()) || /^\d+$/.test(p));
  }

  function findForeign(text, allow, st) {
    const skip = new Uint8Array(text.length);

    if (CONFIG.ignoreInParentheses) {
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '(' || c === '（') st.depth++;
        if (st.depth > 0) skip[i] = 1;
        if (c === ')' || c === '）') st.depth = Math.max(0, st.depth - 1);
      }
    }

    if (CONFIG.ignoreUrlsAndEmails) {
      for (const m of text.matchAll(URL_RE)) {
        skip.fill(1, m.index, m.index + m[0].length);
      }
    }

    const res = [];

    for (const m of text.matchAll(WORD_RE)) {
      const w = m[0].replace(/[-'']+$/, '');
      const start = m.index;
      const end = start + w.length;

      if (!/[A-Za-z]/.test(w)) continue;
      if (w.length < CONFIG.minLength) continue;
      if (CONFIG.ignoreWordsWithDigits && /\d/.test(w)) continue;

      const isForced = CONFIG.forceFlag && CONFIG.forceFlag.some(f => w.toLowerCase() === f.toLowerCase());

      if (!isForced) {
        if (skip[start] || skip[end - 1]) continue;
        if (isAllowedWord(w, allow)) continue;
      } else {
        if (allow.has(w.toLowerCase())) continue;
      }

      res.push({ word: w, start, end });
    }

    return res;
  }

  function clearMarks() {
    const parents=new Set();
    document.querySelectorAll('mark.fwc-mark').forEach(m=>{parents.add(m.parentNode);m.replaceWith(document.createTextNode(m.textContent))});
    parents.forEach(p=>p.normalize());

  }

  function scanElement(root, allow, found, blockId, st, highlight = true) {
    const doc = root.ownerDocument;

    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || p.closest('script, style, noscript, mark.fwc-mark, #fwc-panel')) return NodeFilter.FILTER_REJECT;

        const isExcluded = p.closest(CONFIG.exclude);
        if (isExcluded) {
          const hasForced = CONFIG.forceFlag && CONFIG.forceFlag.some(f => new RegExp('\\b' + f + '\\b', 'i').test(n.nodeValue));
          if (!hasForced) return NodeFilter.FILTER_REJECT;
        }

        return n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });

    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    let lastBp = null;

    for (const node of nodes) {
      const bp = node.parentElement.closest(BLOCK_PARENT);
      if (bp !== lastBp) {
        st.depth = 0;
        lastBp = bp;
      }

      const text = node.nodeValue;
      const hits = findForeign(text, allow, st);
      if (!hits.length) continue;

      if (!highlight) {
        hits.forEach(h => found.push({ word: h.word, block: blockId }));
        continue;
      }

      const frag = doc.createDocumentFragment();
      let pos = 0;

      for (const h of hits) {
        if (h.start > pos) frag.append(text.slice(pos, h.start));

        const mark = doc.createElement('mark');
        mark.className = 'fwc-mark';
        mark.textContent = h.word;
        frag.append(mark);

        found.push({ word: h.word, el: mark, block: blockId });
        pos = h.end;
      }

      if (pos < text.length) frag.append(text.slice(pos));

      node.replaceWith(frag);
    }
  }

  /* ===================== ПОИСК БЛОКОВ ===================== */

  function getRoots(block, doc = document) {
    if (block.selector) {
      const els = [...doc.querySelectorAll(block.selector)].filter(e => !e.closest('#fwc-panel'));
      return els.filter(a => !els.some(b => b !== a && b.contains(a)));
    }

    if (block.heading) {
      const head = [...doc.querySelectorAll('h1,h2,h3,h4')].find(
        h => !h.closest('#fwc-panel') && block.heading.test(h.textContent.trim())
      );

      if (!head) return [];

      const roots = [head];
      let sib = head.nextElementSibling;

      while (sib) {
        if (block.stop && block.stop.test(sib.textContent.trim().slice(0, 80))) break;
        roots.push(sib);
        sib = sib.nextElementSibling;
      }

      return roots;
    }

    return [];
  }

  /* ===================== СОСТОЯНИЕ ===================== */

  const pageType = CONFIG.pages.find(p => p.urlRe.test(location.pathname)) || null;
  const productBlocks = () => CONFIG.pages.find(p => p.id === 'product').blocks;

  const selected = new Set(pageType ? pageType.blocks.map(b => b.id) : []);
  let collapsed = GM_getValue(STORE_COLLAPSED, false);
  let result = null;
  let picking = false;
  let pickText = '';

  let sectionsState = GM_getValue(STORE_SECTIONS, {});
  if (typeof sectionsState !== 'object' || sectionsState === null) sectionsState = {};

  const isCatalogPage = pageType && pageType.id === 'catalog';

  const bulk = {
    sel: new Set(productBlocks().map(b => b.id)),
    paging: true,
    whole: false,
    limit: 0,
    catalog: isCatalogPage ? 'current' : CONFIG.catalogs[0].url,
    running: false,
    cancel: false,
    progress: '',
    report: null,
  };

  let openedFromReport = false;

  function saveReport() {
    try {
      GM_setValue(STORE_REPORT, bulk.report ? JSON.stringify(bulk.report) : '');
    } catch (e) {
      console.warn('[fwc] не удалось сохранить отчёт', e);
    }
  }

  try {
    const saved = GM_getValue(STORE_REPORT, '');
    if (saved) bulk.report = JSON.parse(saved);
  } catch (e) {
    bulk.report = null;
  }

  const blocksByIds = ids =>
    ids.includes('page')
      ? [CONFIG.wholePage]
      : productBlocks().filter(b => ids.includes(b.id));


  const host=document.createElement('div');
  host.id='fwc-panel';
  document.body.appendChild(host);
  const shadow=host.attachShadow({mode:'open'});
  const style=document.createElement('style');
  style.textContent=`:host{all:initial;color-scheme:light}
*{box-sizing:border-box}
#app{--red:#a31632;--ink:#212630;--soft:#66707e;--line:#e4e6eb;position:fixed;right:18px;bottom:18px;z-index:2147483647;font:14px/1.48 "Segoe UI",Arial,sans-serif;color:var(--ink);text-align:left}
.shell{width:min(474px,calc(100vw - 36px));max-height:min(820px,calc(100dvh - 36px));display:flex;flex-direction:column;border-radius:20px;overflow:hidden;background:white;box-shadow:0 12px 50px #12162133,0 1px 5px #12162121;border:1px solid #1b253318}
button,input,textarea,select{font:inherit;color:inherit}
button,a,summary,label{cursor:pointer}
button{border:none;background:none;padding:0}
a{text-decoration:none;color:#85223a}
a:hover{text-decoration:underline}
button:hover{filter:brightness(.93)}
:focus-visible{outline:3px solid #cb8494;outline-offset:1px}
button:disabled, input:disabled, select:disabled{opacity:.5;cursor:default}
.top,.launcher{display:flex;align-items:center;gap:12px;background:#20232b;color:white;padding:16px 19px}
.launcher{border-radius:100px;box-shadow:0 4px 20px #0003;padding:9px 16px 9px 10px;font-weight:650}
.logo{background:#b71936;color:white;border-radius:11px;width:36px;height:36px;display:grid;place-items:center;flex:none}
.top strong{font-size:17px;letter-spacing:-.3px}.top small{color:#c3c6ce;font-size:12px;display:block}
.spacer{flex:1}
.icon{font-size:17px;border-radius:9px;width:31px;height:31px;color:white;background:#ffffff19}
nav{display:flex;justify-content:space-between;padding:0 14px;border-bottom:1px solid var(--line);gap:3px}
nav button{padding:14px 5px 11px;color:#555e6e;font-weight:600;border-bottom:3px solid transparent;font-size:13px}
nav button.active{border-color:var(--red);color:var(--red)}
main{padding:18px 20px;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;scrollbar-width:thin;min-height:0}
h2,h4,p{margin:0}h2{font-size:19px;letter-spacing:-.35px;line-height:1.26;margin-bottom:6px}
h4,.eyebrow{font-size:12px;letter-spacing:.55px;text-transform:uppercase;color:var(--soft);margin:18px 0 7px;font-weight:700}
p,.hint,.fwc-ex-sub,small{font-size:13px;color:var(--soft)}
p{margin:6px 0 14px}
.box,details,.fwc-ex{border-radius:13px;border:1px solid var(--line);padding:12px 14px;margin:12px 0}
details>summary{font-weight:600}details p:last-child{margin-bottom:2px}
.fwc-sw-row,.fwc-row,.flex,.fwc-undo,.tagrow,.stats{display:flex;gap:9px;align-items:center}
.fwc-sw-row{padding:8px 0;border-bottom:1px solid #eef0f3}
.fwc-sw-row input{width:17px;height:17px;accent-color:var(--red);margin:0 2px;flex:none}
.fwc-sw{display:none}
.fwc-row,.tagrow{padding:10px 0;border-bottom:1px solid var(--line);justify-content:space-between}
.fwc-row:last-child,.tagrow:last-child{border:0}
.fwc-word,.tagrow a,.fwc-row a{font-weight:600;text-align:left;flex:1;min-width:0}
.fwc-word:hover{text-decoration:underline}
input:not([type=checkbox]),textarea,select{border:1px solid #cdd1da;background:#fff;border-radius:10px;padding:10px 11px;width:100%;margin:7px 0;min-width:0}
textarea{min-height:105px}
.fwc-btn,.fwc-small,.fwc-undo button,.refresh{border-radius:10px;font-weight:600;padding:11px 12px;background:var(--red);color:white;margin:6px 0;width:100%}
.sec,.fwc-small,.refresh,.fwc-undo button{background:#faedf0;color:#91203a}
.gray{background:#f0f2f5;color:#394255}
.fwc-small,.refresh,.fwc-undo button{flex:none;padding:7px 10px;font-size:12px;margin:0;width:auto}
.fwc-undo,.fwc-ok,.fwc-warn,#fwc-progress,.note{background:#e8f6f1;color:#14604a;border-radius:11px;padding:10px 12px;margin:9px 0;font-size:13px}
.fwc-warn{background:#fff3dd;color:#7e4c04}.note,#fwc-progress{background:#f0f3f8;color:#354052}
.fwc-undo{flex:none;margin:10px 14px 0;gap:6px;padding:8px 10px}
.fwc-undo span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fwc-ex-h{font-weight:650}.fwc-ex-list{max-height:210px;overflow:auto}
.fwc-section-header{display:flex;gap:7px;align-items:center;font-weight:600;margin-top:8px;background:#f3f4f7;padding:11px;border-radius:9px;cursor:pointer}
.fwc-arrow{font-size:10px;color:var(--red)}.collapsed .fwc-arrow{transform:rotate(-90deg)}
.fwc-links a{display:block;padding:8px 6px;border-bottom:1px solid var(--line)}
.fwc-links .fwc-sub-item{padding-left:16px;font-size:13px;color:#576275}
.hidden,[hidden]{display:none!important}
.stats{align-items:stretch;margin:12px 0}
.stats>div{background:#f4f5f7;flex:1;border-radius:12px;padding:10px;font-size:12px;color:#596171}
.stats b{display:block;font-size:23px;color:var(--ink)}
.stats>div:first-child{background:#faedf0}.stats>div:first-child b{color:var(--red)}
.tagrow a{color:var(--ink);font-weight:500}.tagrow a:hover{color:var(--red)}
mark{background:#ffdfa4;color:#442808;border-radius:3px}
.tagtools{position:sticky;top:-18px;background:white;padding:5px 0 8px;z-index:1;border-bottom:1px solid var(--line)}
.tagtools input[type=checkbox]{accent-color:var(--red)}
.foot{padding:10px 18px;font-size:12px;color:var(--soft);background:#f7f8fa;border-top:1px solid var(--line)}
.foot button{font-weight:600;color:var(--red)}
@media(max-width:500px){#app{right:7px;bottom:7px}.shell{width:calc(100vw - 14px);max-height:calc(100dvh - 14px)}main{padding:14px}.top{padding:12px}nav{padding:0 6px}nav button{font-size:12px;padding:10px 2px}.tagtools{top:-14px}.tagrow{gap:5px}.fwc-small{padding:6px}.flex{flex-wrap:wrap}}
`;
  const panel=document.createElement('div');
  panel.id='app';
  shadow.append(style,panel);
  /* ===================== ПРОВЕРКА ТЕКУЩЕЙ СТРАНИЦЫ ===================== */

  function run(blocks, title) {
    clearMarks();

    const allow = getAllow();
    const found = [];
    const stats = [];

    for (const b of blocks) {
      const roots = getRoots(b);
      const st = { depth: 0 };

      roots.forEach(r => scanElement(r, allow, found, b.id, st));

      stats.push({
        id: b.id,
        name: b.name,
        blocks: roots.length,
        hits: found.filter(f => f.block === b.id).length,
      });
    }

    result = { found, stats, title, blocks };
    render();
  }

  function runSelected() {
    if (!pageType) return;
    const blocks = pageType.blocks.filter(b => selected.has(b.id));
    if (blocks.length) run(blocks, pageType.name);
    else panel.querySelector('[data-act="run"]').textContent='Отметьте хотя бы один блок';
  }

  const runWhole = () => run([CONFIG.wholePage], 'Вся страница');
  const rerun = () => result && run(result.blocks, result.title);

  /* ===================== МАССОВАЯ ПРОВЕРКА КАТАЛОГА ===================== */


  async function fetchDoc(url,options={}) {
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),25000);
    try {
      const r=await fetch(url,{credentials:'same-origin',...options,signal:controller.signal});
      if(!r.ok)throw Error('HTTP '+r.status);
      if(r.url && new URL(r.url).origin!==location.origin)throw Error('Переход на другой сайт');
      return new DOMParser().parseFromString(await r.text(),'text/html');
    } finally {clearTimeout(timer)}
  }
  const pageKey = u => {
    const x = new URL(u);
    return x.pathname + x.search;
  };

  function collectProducts(doc, baseUrl, catalogPath, links) {
    const grid=doc.querySelector('.js-catalog_products,.catalog-list__main,.catalog-list');
    const scope=grid || doc.querySelector('main') || doc;
    const prefix=catalogPath.match(/^\/market\/[^/]+\//)?.[0] || catalogPath;
    scope.querySelectorAll('a[href]').forEach(a => {
      if (a.closest('header,footer,#fwc-panel') || (!grid && !a.closest('.catalog-card,.product-card,.catalog-item'))) return;

      let u;
      try {
        u = new URL(a.getAttribute('href'), baseUrl);
      } catch (e) {
        return;
      }

      if (u.origin !== location.origin) return;
      if (!/^\/market\/.+\.html$/.test(u.pathname)) return;
      if (!grid && !u.pathname.startsWith(prefix)) return;

      links.add(u.pathname);
    });
  }

  function paginationUrls(doc, baseUrl) {
    const basePath = new URL(baseUrl).pathname;
    const out = [];

    doc.querySelectorAll('a[href]').forEach(a => {
      let u;
      try {
        u = new URL(a.getAttribute('href'), baseUrl);
      } catch (e) {
        return;
      }

      if (u.origin !== location.origin || u.pathname !== basePath) return;
      if ([...u.searchParams].some(([key,val])=>/^(?:pagen_\d+|page)$/i.test(key) && val==='1') && !CONFIG.bulk.paginationRe.test(new URL(baseUrl).search)) return;
      if (CONFIG.bulk.paginationRe.test(u.search)) out.push(u.href);
    });

    return out;
  }

  const RAW_ALLOW = new Set();
  const visibleHits = (p, allow) => p.hits.filter(h => !isAllowedWord(h.word, allow));

  function analyzeDoc(doc, path, blocks) {
    const hits = [];
    const found = {};
    const blockTexts = {};

    for (const b of blocks) {
      const roots = getRoots(b, doc);
      found[b.id] = roots.length > 0;

      const st = { depth: 0 };
      const tmp = [];

      roots.forEach(r => scanElement(r, RAW_ALLOW, tmp, b.id, st, false));
      tmp.forEach(t => hits.push({ block: b.id, word: t.word }));

      const textNodes = roots.map(r=>{
        const copy=r.cloneNode(true);
        copy.querySelectorAll(CONFIG.exclude).forEach(n=>n.remove());
        copy.querySelectorAll('br,p,li,div,td').forEach(n=>n.append(' '));
        return copy.textContent.replace(/\s+/g,' ').trim();
      })
        .filter(Boolean);

      if (textNodes.length) {
        blockTexts[b.id] = textNodes.join(' ');
      }
    }

    const h1 = doc.querySelector('h1');

    return {
      url: path,
      title: h1 ? h1.textContent.trim() : path,
      hits,
      found,
      blockTexts,
      descText: blockTexts.desc || blockTexts.page || Object.values(blockTexts)[0] || '',
    };
  }

  function setProgress(text) {
    bulk.progress = text;
    const el = panel.querySelector('#fwc-progress');
    if (el) el.textContent = text;
  }

  async function runBulk() {
    if (bulk.running) return;

    const blocks = bulk.whole
      ? [{ id: 'page', name: 'Вся карточка целиком', selector: 'body' }]
      : productBlocks().filter(b => bulk.sel.has(b.id));

    if (!blocks.length) {
      bulk.progress = 'Выберите хотя бы один блок карточки';
      render();
      return;
    }

    bulk.running = true;
    bulk.cancel = false;
    bulk.report = null;
    bulk.progress = 'Старт…';

    clearMarks();
    result = null;
    render();

    const errors = [];
    const startUrl = bulk.catalog === 'current' ? location.href : new URL(bulk.catalog, location.origin).href;
    const catalogPath = new URL(startUrl).pathname;

    let catalogName;
    if (bulk.catalog === 'current') {
      const h1el = document.querySelector('h1');
      catalogName = h1el ? h1el.textContent.trim() : catalogPath;
    } else {
      const cat = CONFIG.catalogs.find(c => c.url === bulk.catalog);
      catalogName = tagSource?.url===bulk.catalog ? tagSource.name : cat?.name || catalogPath;
    }

    try {
      const links = new Set();
      const visited = new Set([pageKey(startUrl)]);
      const queue = [];

      queue.push({
        doc: bulk.catalog === 'current' ? document : await fetchDoc(startUrl),
        url: startUrl,
      });

      let pages = 0;

      while (queue.length && !bulk.cancel) {
        const item = queue.shift();
        const url = item.url;
        let doc = item.doc;
        if(!doc) {
          try { await sleep(CONFIG.bulk.delayMs); if(bulk.cancel)break; doc=await fetchDoc(url); }
          catch(e){errors.push(pageKey(url)+' · '+e.message);continue}
        }

        pages++;
        collectProducts(doc, url, catalogPath, links);

        if (bulk.paging && !bulk.cancel && (!bulk.limit || links.size<bulk.limit)) {
          for (const pu of paginationUrls(doc, url)) {
            const k = pageKey(pu);
            if (bulk.cancel) break;
            if (visited.has(k) || visited.size >= CONFIG.bulk.maxPages) continue;
            visited.add(k);
            queue.push({url:pu});
          }
        }

        if(bulk.limit && links.size>=bulk.limit)break;
        setProgress(`Сбор карточек: страниц каталога ${pages}, найдено ${links.size}`);
      }

      let urls = [...links];
      if (bulk.limit > 0) urls = urls.slice(0, bulk.limit);

      const products = [];
      let done = 0;
      let idx = 0;

      async function worker() {
        while (!bulk.cancel) {
          const i = idx++;
          if (i >= urls.length) return;

          const path = urls[i];

          try {
            products[i] = analyzeDoc(await fetchDoc(location.origin + path), path, blocks);
          } catch (e) {
            products[i] = { url: path, title: path, hits: [], found: {}, blockTexts: {}, descText: '', error: e.message };
            errors.push(path + ': ' + e.message);
          }

          done++;
          setProgress(`Проверено карточек: ${done} из ${urls.length}`);
          await sleep(CONFIG.bulk.delayMs);
        }
      }

      await Promise.all(Array.from({ length: CONFIG.bulk.concurrency }, worker));

      bulk.report = {
        catalogName,
        sourceUrl: startUrl,
        pages,
        blocks: blocks.map(b => ({ id: b.id, name: b.name })),
        products: products.filter(Boolean),
        cancelled: bulk.cancel,
        errors,
        linksFound: links.size,
      };
    } catch (e) {
      bulk.report = {
        catalogName,
        sourceUrl: startUrl,
        pages: 0,
        blocks: blocks.map(b => ({ id: b.id, name: b.name })),
        products: [],
        cancelled: false,
        errors: [String(e && e.message ? e.message : e)],
        linksFound: 0,
      };
    }

    bulk.running = false;
    bulk.progress = '';
    saveReport();
    render(tab==='catalog');
  }

  const UNDO_MS = 8000;
  let lastExcluded = null;
  let undoTimer = null;
  let exMsg = '';

  function clearUndo() {
    clearTimeout(undoTimer);
    lastExcluded = null;
  }

  function afterAllowChange(res) {
    exMsg = '';
    clearUndo();

    if (res.added.length) {
      const mine = lastExcluded = { words: res.added, t: Date.now() };

      undoTimer = setTimeout(() => {
        if (lastExcluded !== mine) return;
        lastExcluded = null;
        const el = panel.querySelector('.fwc-undo');
        if (el) el.remove();
      }, UNDO_MS);
    }

    if (result) rerun();
    else render();
  }

  function undoExclusion() {
    if (!lastExcluded) return;
    const words = lastExcluded.words;
    clearUndo();
    words.forEach(removeWord);
    if (result) rerun();
    else render();
  }

  function exportProfile() {
    const data = {
      type: 'fwc-exceptions',
      version: 1,
      exported: new Date().toISOString(),
      words: getUserWords(),
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'miele-store-exceptions-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(a.href), 5000);

    exMsg = 'Профиль сохранён в файл (слов: ' + data.words.length + ')';
    render();
  }

  function importProfile(file) {
    if (!file) return;

    const fr = new FileReader();

    fr.onload = () => {
      const txt = String(fr.result || '');
      let words;

      try {
        const j = JSON.parse(txt);
        words = Array.isArray(j) ? j : (Array.isArray(j.words) ? j.words : []);
      } catch (e) {
        words = txt.split(/[\s,;]+/);
      }

      const res = addWords(words.join(' '));
      exMsg = 'Загружено из файла: новых слов ' + res.added.length + ' (всего в файле: ' + res.all.length + ')';
      clearUndo();

      if (result) rerun();
      else render();
    };

    fr.readAsText(file, 'utf-8');
  }

  /* ===================== ФОРМАТИРОВАНИЕ СПИСКА СЛОВ ===================== */
  function formatWordsSummary(hits) {
    const counts = new Map();
    hits.forEach(h => {
      const k = h.word.toLowerCase();
      if (!counts.has(k)) {
        counts.set(k, { word: h.word, n: 0 });
      }
      counts.get(k).n++;
    });

    return [...counts.values()]
      .sort((a, b) => b.n - a.n)
      .map(item => item.n > 1 ? `${item.word} x${item.n}` : item.word)
      .join(', ');
  }

  /* ===================== ЭКСПОРТ В CSV (1 КАРТОЧКА = 1 СТРОКА) ===================== */
  function downloadCsv() {
    const rep = bulk.report;
    if (!rep) return;

    const q = v => '"' + String(v || '').replace(/^(?=\s*[=+@-])/,"'").replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
    const allow = getAllow();

    const headers = ['Страница', 'Название', 'Полный текст блока'];
    const rows = [headers.map(q).join(';')];

    const seenUrls = new Set();

    rep.products.forEach(p => {
      if (seenUrls.has(p.url)) return;

      const vh = visibleHits(p, allow);
      if (!vh.length) return; // Только товары с замечаниями

      seenUrls.add(p.url);

      const blockIdsWithHits = [...new Set(vh.map(h => h.block))];
      let fullBlockText = '';

      if (p.blockTexts) {
        fullBlockText = blockIdsWithHits
          .map(id => p.blockTexts[id])
          .filter(Boolean)
          .join(' | ');
      } else {
        fullBlockText = p.descText || '';
      }

      rows.push([
        location.origin + p.url,
        p.title,
        fullBlockText,
      ].map(q).join(';'));
    });

    const blob = new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'miele-products-' + rep.catalogName.replace(/[^\wА-Яа-я]+/g, '_') + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /* ===================== ОТКРЫТИЕ HTML-ОТЧЁТА ===================== */
  function openHtmlReport() {
    const rep = bulk.report;
    if (!rep) return;

    const allow = getAllow();
    const prods = rep.products.map(p => ({ ...p, hits: visibleHits(p, allow) }));
    const withHits = prods.filter(p => p.hits.length);
    const totalHits = prods.reduce((s, p) => s + p.hits.length, 0);

    const map = new Map();
    withHits.forEach(p => {
      p.hits.forEach(x => {
        const k = x.word.toLowerCase();
        if (!map.has(k)) map.set(k, { word: x.word, count: 0, prods: new Set() });
        const v = map.get(k);
        v.count++;
        v.prods.add(p.url);
      });
    });
    const words = [...map.values()].sort((a, b) => b.count - a.count);


    function highlightWordsInText(text,hits){
      const words=new Set(hits.map(h=>h.word.toLowerCase()));
      let html='',pos=0;
      for(const h of findForeign(text,new Set(),{depth:0})){
        if(!words.has(h.word.toLowerCase()))continue;
        html+=esc(text.slice(pos,h.start))+'<mark class="highlight">'+esc(h.word)+'</mark>';
        pos=h.end;
      }
      return html+esc(text.slice(pos));
    }

    const checkedCount=rep.products.filter(p=>!p.error && Object.values(p.found||{}).some(Boolean)).length;
    let html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <title>Отчёт: ${esc(rep.catalogName)}</title>
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background:#f4f6fa;color:#1e293b;margin:0;padding:24px 16px}
    .wrapper{max-width:1200px;margin:0 auto;background:#fff;border-radius:10px;box-shadow:0 4px 20px rgba(0,0,0,.08);padding:24px 30px}
    header{border-bottom:2px solid #e2e8f0;padding-bottom:16px;margin-bottom:20px}
    h1{font-size:22px;margin:0 0 6px;color:#0f172a}
    .meta{color:#64748b;font-size:13px}
    .stats-grid{display:flex;gap:14px;flex-wrap:wrap;margin:18px 0}
    .stat-card{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 18px;min-width:140px;flex:1}
    .stat-card .num{font-size:24px;font-weight:bold;color:#a31632}
    .stat-card .label{font-size:11px;text-transform:uppercase;color:#64748b;font-weight:600;margin-top:2px}
    .words-box{margin:20px 0;background:#fafafa;border:1px solid #e5e7eb;border-radius:8px;padding:16px}
    .words-box h3{margin:0 0 10px;font-size:14px;color:#334155;text-transform:uppercase}
    .word-cloud{display:flex;flex-wrap:wrap;gap:8px}
    .word-badge{background:#fee2e2;border:1px solid #fca5a5;color:#991b1b;padding:4px 10px;border-radius:16px;font-size:13px;font-weight:bold}
    .word-badge span{color:#b91c1c;font-size:11px;font-weight:normal;margin-left:4px}
    .search-input{width:100%;box-sizing:border-box;padding:12px 16px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;margin:18px 0;outline:none}
    .search-input:focus{border-color:#a31632;box-shadow:0 0 0 3px rgba(37,99,235,.15)}
    .items-list{margin-top:16px}
    .item-card{border:1px solid #e2e8f0;border-radius:8px;padding:16px 20px;margin-bottom:14px;background:#fff;transition:border-color .15s}
    .item-card:hover{border-color:#94a3b8}
    .item-card.hidden{display:none}
    .item-title{font-size:16px;font-weight:bold;margin-bottom:8px}
    .item-title a{color:#a31632;text-decoration:none}
    .item-title a:hover{text-decoration:underline}
    .words-line{margin:8px 0;font-size:13px;color:#b91c1c;background:#fff1f2;padding:6px 12px;border-radius:6px;display:inline-block}
    .item-text{margin-top:10px;padding:12px 16px;background:#f8fafc;border-left:4px solid #3b82f6;font-size:13px;line-height:1.6;color:#334155;border-radius:0 6px 6px 0;white-space:pre-wrap;max-height:300px;overflow-y:auto}
    mark.highlight{background:#fef08a;color:#854d0e;padding:2px 6px;border-radius:4px;font-weight:bold;margin:0 2px;border:1px solid #fde047}
    .empty-msg{padding:24px;text-align:center;color:#15803d;font-weight:bold;font-size:16px}
  </style>
</head>
<body>
  <div class="wrapper">
    <header>
      <h1>Отчёт: ${esc(rep.catalogName)} ${rep.cancelled ? '<span style="color:#ef4444;font-size:14px">(Прервано)</span>' : ''}</h1>
      <div class="meta">Сайт: <b>miele-store.ru</b> · Проверено карточек: <b>${checkedCount}</b> · С замечаниями: <b>${withHits.length}</b></div>
    </header>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="num">${rep.products.length}</div>
        <div class="label">Всего карточек</div>
      </div>
      <div class="stat-card">
        <div class="num" style="color:${withHits.length ? '#dc2626' : '#16a34a'}">${withHits.length}</div>
        <div class="label">С находками</div>
      </div>
      <div class="stat-card">
        <div class="num" style="color:${totalHits ? '#dc2626' : '#16a34a'}">${totalHits}</div>
        <div class="label">Всего слов</div>
      </div>
      <div class="stat-card">
        <div class="num">${words.length}</div>
        <div class="label">Уникальных слов</div>
      </div>
    </div>`;

    if (words.length) {
      html += `
    <div class="words-box">
      <h3>Топ найденных слов (${words.length}):</h3>
      <div class="word-cloud">
        ${words.map(w => `<div class="word-badge">${esc(w.word)}<span>×${w.count}</span></div>`).join('')}
      </div>
    </div>

    <input type="text" id="reportSearch" class="search-input" placeholder="Быстрый поиск по названию карточки, слову или тексту описания...">

    <div class="items-list" id="itemsList">`;

      withHits.sort((a, b) => b.hits.length - a.hits.length);

      withHits.forEach(p => {
        const wordsFormatted = formatWordsSummary(p.hits);
        const fullText=[...new Set(p.hits.map(h=>h.block))].map(id=>p.blockTexts?.[id]).filter(Boolean).join(' | ')||p.descText||'';
        const highlightedText = highlightWordsInText(fullText,p.hits);

        html += `
      <div class="item-card" data-search="${esc(p.title.toLowerCase())} ${esc(p.hits.map(h => h.word).join(' ').toLowerCase())} ${esc(fullText.toLowerCase())}">
        <div class="item-title"><a href="${esc(location.origin + p.url)}" target="_blank" rel="noopener">${esc(p.title)}</a></div>
        <div class="words-line"><b>Найденные слова:</b> ${esc(wordsFormatted)}</div>
        ${highlightedText ? `<div class="item-text">${highlightedText}</div>` : ''}
      </div>`;
      });

      html += `</div>`;
    } else {
      html += `<div class="empty-msg">✔ В проверенном тексте совпадений нет.</div>`;
    }

    html += `
  </div>
  <script>
    const inp = document.getElementById('reportSearch');
    if (inp) {
      inp.addEventListener('input', () => {
        const q = inp.value.trim().toLowerCase();
        document.querySelectorAll('.item-card').forEach(el => {
          el.classList.toggle('hidden', q && !el.dataset.search.includes(q));
        });
      });
    }
  </script>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const tabUrl = URL.createObjectURL(blob);
    window.open(tabUrl, '_blank');
    setTimeout(() => URL.revokeObjectURL(tabUrl), 60000);
  }

  /* ===================== ПАНЕЛЬ ===================== */

  function renderBulkReport() {
    const rep = bulk.report;
    if (!rep) return '';

    const allow = getAllow();
    const prods = rep.products.map(p => ({ ...p, hits: visibleHits(p, allow) }));
    const withHits = prods.filter(p => p.hits.length);
    const totalHits = prods.reduce((s, p) => s + p.hits.length, 0);

    let h = `<h4>Отчёт: ${esc(rep.catalogName)}${rep.cancelled ? ' (остановлено)' : ''}</h4>`;
    const skipped=rep.products.filter(p=>!p.error && !Object.values(p.found||{}).some(Boolean));
    const checked=rep.products.filter(p=>!p.error).length-skipped.length;
    h+='<div class="stats"><div><b>'+withHits.length+'</b>С находками</div><div><b>'+checked+'</b>Проверено</div><div><b>'+totalHits+'</b>Совпадений</div></div>';
    h+='<div class="hint">Страниц каталога — '+rep.pages+' · Найдено товаров — '+rep.linksFound+'</div>';
    const missed=rep.blocks.map(b=>[b.name,rep.products.filter(p=>!p.error && p.found?.[b.id]===false).length]).filter(x=>x[1]);
    if(missed.length)h+='<details><summary>Какие блоки не найдены</summary>'+missed.map(([name,n])=>'<p>'+esc(name)+' · '+n+' из '+rep.products.length+'</p>').join('')+'</details>';
    if(skipped.length)h+='<div class="fwc-warn">Ни один выбранный блок не найден в карточках ('+skipped.length+'). Повторите проверку целиком.</div>';
    if (!rep.linksFound) {
      h += `<div class="fwc-warn">⚠ Ссылки на карточки не найдены. Откройте каталог, где видны товары, и запустите с пункта «Текущая страница».</div>`;
    }

    if (rep.errors.length) {
      h += `<div class="fwc-warn">⚠ Ошибок загрузки: ${rep.errors.length}</div><details><summary>Показать ошибки</summary>${rep.errors.map(x=>'<p>'+esc(x)+'</p>').join('')}</details>`;
    }

    const map = new Map();

    withHits.forEach(p => {
      p.hits.forEach(x => {
        const k = x.word.toLowerCase();
        if (!map.has(k)) map.set(k, { word: x.word, n: 0, prods: new Set() });
        const v = map.get(k);
        v.n++;
        v.prods.add(p.url);
      });
    });

    const words = [...map.values()].sort((a, b) => b.n - a.n);

    if (words.length) {
      h += `<h4>Слова (топ ${Math.min(40, words.length)} из ${words.length})</h4>`;
      h += words.slice(0, 40).map(v =>
        `<div class="fwc-row"><span style="word-break:break-all"><b>${esc(v.word)}</b> <small style="color:#888">×${v.n}, карточек: ${v.prods.size}</small></span>` +
        `<button class="fwc-small" data-ballow="${esc(v.word)}">исключить</button></div>`
      ).join('');
    }


    if(withHits.length) h+='<details><summary>Карточки с замечаниями · '+withHits.length+'</summary>'+
      withHits.map(p=>'<div class="fwc-row"><a href="'+esc(p.url)+'" target="_blank" rel="noopener" data-open="'+esc(p.url)+'">'+esc(p.title)+'</a><b>'+p.hits.length+'</b></div>').join('')+'</details>';
    if (withHits.length) {
      h += `<button class="fwc-btn" data-act="html" style="background:#243242;border-color:#243242;margin-top:6px">Открыть HTML-отчёт с текстом и подсветкой</button>` +
           `<button class="fwc-btn sec" data-act="csv">Скачать CSV-отчёт (1 строка на товар)</button>`;
    } else if (rep.products.length && !rep.errors.length && !skipped.length && !rep.cancelled) {
      h += `<div class="fwc-ok" style="margin-top:6px">В проверенных блоках нет замечаний</div>`;
    }

    h += `<button class="fwc-btn gray" data-act="bulk-hide">Удалить отчёт</button>`;

    return h;
  }

  const sw = (attr, checked, disabled, text) =>
    `<label class="fwc-sw-row"><input type="checkbox" ${attr} ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>` +
    `<span class="fwc-sw"></span><span class="fwc-sw-t">${text}</span></label>`;

  function renderExceptions() {
    const user = getUserWords();

    return `<div class="fwc-ex">` +
      `<div class="fwc-ex-h">Исключения (слова, которые не считаются ошибкой)</div>` +
      `<div class="fwc-ex-sub">Своих: <b>${user.length}</b> · общих (зашиты в скрипт): ${CONFIG.brands.length}</div>` +
      `<input type="text" class="fwc-new" placeholder="добавить слова: через пробел или запятую">` +
      `<button class="fwc-btn sec" data-act="add">Добавить в исключения</button>` +
      `<div class="fwc-ex-list">` +
      (user.length
        ? user.slice().reverse().map(w =>
            `<div class="fwc-row"><span>${esc(w)}</span><button class="fwc-small fwc-ret" data-del="${esc(w)}">↩ Вернуть в проверку</button></div>`
          ).join('')
        : `<div style="color:#888;padding:4px 0">Своих исключений пока нет</div>`) +
      `</div>` +
      `<div class="fwc-ex-sub">Список запоминается в браузере сам.</div>` +
      `</div>`;
  }

  let showBackup = false;

  function renderBackup() {
    let h = `<div style="margin-top:14px;border-top:1px solid #ddd;padding-top:6px">` +
      `<span data-act="toggle-backup" style="cursor:pointer;color:#888;font-size:11px">${showBackup ? '▼' : '▶'} Резервная копия исключений</span>`;

    if (showBackup) {
      h += `<div class="fwc-backup" style="margin-top:4px">` +
        `<button class="fwc-btn gray" data-act="ex-export">⬇ Сохранить исключения в файл</button>` +
        `<button class="fwc-btn gray" data-act="ex-import">⬆ Загрузить исключения из файла</button>` +
        `<input type="file" class="fwc-import" accept=".json,.txt,text/plain,application/json" style="display:none">` +
        (exMsg ? `<div class="fwc-ok">${esc(exMsg)}</div>` : '') +
        `<div class="fwc-ex-sub">Нужно только для переноса на другой компьютер или как копия.</div></div>`;
    }

    return h + `</div>`;
  }

  /* ===================== РЕНДЕР СЕКЦИЙ ССЫЛОК ===================== */

  function renderLinks() {
    let h = '';

    const groups = [];
    let currentGroup = null;

    CONFIG.links.forEach(link => {
      if (link.section) {
        currentGroup = { id: link.id, name: link.name, links: [], subs: {} };
        groups.push(currentGroup);
      } else if (link.sub) {
        if (currentGroup) {
          if (!currentGroup.subs[link.parent]) currentGroup.subs[link.parent] = [];
          currentGroup.subs[link.parent].push(link);
        }
      } else {
        if (!currentGroup) {
          currentGroup = { id: '__top', name: '', links: [], subs: {}, noHeader: true };
          groups.push(currentGroup);
        }
        currentGroup.links.push(link);
      }
    });

    groups.forEach(g => {
      if (g.noHeader) {
        h += `<div class="fwc-links">` + g.links.map(l => `<a href="${esc(l.url)}">${esc(l.name)}</a>`).join('') + `</div>`;
      } else {
        const isCollapsed = sectionsState[g.id] !== false;
        h += `<div class="fwc-section-header${isCollapsed ? ' collapsed' : ''}" data-section="${esc(g.id)}">` +
          `<span class="fwc-arrow">▼</span> ${esc(g.name)}</div>`;
        h += `<div class="fwc-section-body fwc-links${isCollapsed ? ' hidden' : ''}">`;

        g.links.forEach(l => {
          h += `<a href="${esc(l.url)}" class="${l.hasSub ? 'fwc-parent-item' : ''}">${esc(l.name)}</a>`;

          if (l.hasSub && l.subId) {
            const subLinks = g.subs[l.subId] || [];
            subLinks.forEach(s => {
              h += `<a href="${esc(s.url)}" class="fwc-sub-item">${esc(s.name)}</a>`;
            });
          }
        });

        h += `</div>`;
      }
    });

    return h;
  }

  // Берём категории из меню и сохраняем известные разделы для страниц без меню.
  const categories = new Map(CONFIG.catalogs.map(c=>[c.url,c.name]));
  for (const link of CONFIG.links) {
    if (/^\/market\/[^/]+\/$/.test(link.url) && !link.sub) categories.set(link.url,link.name);
  }
  for (const a of document.querySelectorAll('header a[href*="/market/"], .dropdown-menu a[href]')) {
    if (a.origin!==location.origin || !/^\/market\/[^/]+\/$/.test(a.pathname)) continue;
    const label=a.textContent.replace(/\s+/g,' ').trim();
    if (label && label.length<85 && !categories.has(a.pathname)) categories.set(a.pathname,label);
  }
  CONFIG.catalogs=Array.from(categories,([url,name])=>({url,name})).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
  const currentCategory = location.pathname.replace(/^\/tags\//,'/market/').match(/^\/market\/[^/]+\//)?.[0];
  const tags = {category:categories.has(currentCategory)?currentCategory:'/market/washing-machine/',
    search:'',foreign:false,cache:new Map(),pending:new Set(),errors:new Map()};
  let tagSource=null;
  function collectTags(scope,category,map) {
    for (const a of scope.querySelectorAll('a.tags__item[href]')) {
      let u;
      try { u=new URL(a.getAttribute('href'),location.origin+category); } catch {continue}
      const name=a.textContent.replace(/\s+/g,' ').trim();
      if (u.origin!==location.origin || !u.pathname.startsWith('/market/') || u.pathname===category ||
          u.pathname.endsWith('.html') || !name || /^другие подборки$/i.test(name)) continue;
      const url=u.pathname+u.search;
      map.set(url,{name,url,other:!u.pathname.startsWith(category)});
    }
  }
  async function loadTags(category,refresh=false) {
    if(tags.pending.has(category) || (!refresh && tags.cache.has(category))) return;
    tags.pending.add(category);
    tags.errors.delete(category);
    if(tab==='tags') render();
    const items=new Map();
    let expected=0,partial=false;
    try {
      const doc=location.pathname===category && !refresh && document.querySelector('.catalog-tags')?
        document : await fetchDoc(category);
      const section=doc.querySelector('.catalog-tags.js-catalog-tags-move,.catalog-tags');
      if(!section && !doc.querySelector('.catalog,.catalog-list,main h1')) throw Error('Категория не загрузилась');
      if(section) {
        collectTags(section,category,items);
        const field=name=>section.querySelector('input[name="'+name+'"]')?.value;
        const id=field('BLOCK_ID');
        const url=field('BLOCK_URL');
        expected=Number(field('COUNT_ALL'))||0;
        if(id && /^\d+$/.test(id) && /^\/market\/[^/]+\/$/.test(url) && section.querySelector('.js-tags_data')) {
          // Тот же запрос, что у кнопки «Показать ещё».
          try {
            const all=await fetchDoc('/ajax/front.php',{method:'POST',
              headers:{'X-Requested-With':'XMLHttpRequest'},
              body:new URLSearchParams({action:'tagsListNew',BLOCK_URL:url,BLOCK_ID:id,COUNT:'ALL'})});
            collectTags(all,category,items);
          } catch { partial=true; }
        }
      }
      const numbered=()=>[...items.keys()].filter(k=>!/^\/market\/[^/]+\/type-(nov|hit|akcii)\/$/.test(k)).length;
      if(partial || numbered()<expected || section?.querySelector('a[href^="/tags/"]') && !expected) {
        try {
          const index=await fetchDoc(category.replace('/market/','/tags/'));
          collectTags(index,category,items);
          if(expected && numbered()>=expected) partial=false;
        } catch { partial=true; }
      }
      if(partial || numbered()<expected) tags.errors.set(category,'Список может быть неполным. Нажмите «Обновить», чтобы повторить загрузку.');
      if(items.size || !tags.cache.has(category)) tags.cache.set(category,[...items.values()]);
    } catch (e) {
      tags.errors.set(category,'Не удалось загрузить раздел. '+e.message+'. Повторите загрузку.');
    } finally {
      tags.pending.delete(category);
      if(tab==='tags' && tags.category===category) render();
    }
  }
  const normalized=s=>s.toLowerCase().replace(/ё/g,'е').trim();
  function tagRows() {
    const {category,cache,search,foreign}=tags;
    const list=cache.get(category)||[], allow=getAllow();
    let count=0,total=0;
    const html=list.map(({name,url,other},idx)=>{
      const hits=findForeign(name,allow,{depth:0});
      if(hits.length) total++;
      if(foreign&&!hits.length || !normalized(search).split(/\s+/).every(w=>normalized(name).includes(w)))return '';
      count++;
      let start=0,label='';
      for(const h of hits) {
        label+=esc(name.slice(start,h.start))+'<mark>'+esc(h.word)+'</mark>';
        start=h.end;
      }
      label+=esc(name.slice(start));
      return '<div class="tagrow"><a href="'+esc(url)+'" target="_blank" rel="noopener" title="Открыть подборку в новой вкладке">'+label+''+(other?'<br><small>Ссылка в другой раздел</small>':'')+'</a>'+
        '<button class="fwc-small" data-tag="'+idx+'" '+(bulk.running?'disabled':'')+' title="Настроить проверку товаров в подборке">Карточки →</button></div>';
    }).join('');
    if(!list.length) return tags.pending.has(category)||tags.errors.has(category)?'':'<p>Для этой категории на сайте нет тегов.</p>';
    return '<div class="hint">Показано '+count+' из '+list.length+' · С латиницей '+total+'</div>'+(html||'<p>Совпадений нет. Измените запрос или снимите фильтр.</p>');
  }
  function tagView() {
    const k=tags.category;
    return '<h2>Теги каталога</h2><p>Название открывает подборку в новой вкладке. Кнопка «Карточки» ведёт к настройкам проверки товаров. Слова для проверки выделены жёлтым.</p>'+
      '<label>Категория<select data-category>'+options(k)+'</select></label>'+
      '<div class="flex"><a href="'+esc(k)+'" target="_blank" rel="noopener">Открыть категорию</a><span class="spacer"></span><button class="refresh" data-act="refresh">Обновить</button></div>'+
      (tags.pending.has(k)?'<div class="note" role="status">Загружаю теги…</div>':'')+
      (tags.errors.has(k)?'<div class="fwc-warn">'+esc(tags.errors.get(k))+'</div>':'')+
      '<div class="tagtools"><input type="search" data-search aria-label="Поиск по тегам" placeholder="Поиск по тегам категории" value="'+esc(tags.search)+'">'+
      '<label><input type="checkbox" data-foreign '+(tags.foreign?'checked':'')+'> Только с латиницей</label></div>'+
      '<div id="tagrows">'+tagRows()+'</div>';
  }
  function options(value) {
    return CONFIG.catalogs.map(c=>'<option value="'+esc(c.url)+'" '+(c.url===value?'selected':'')+'>'+esc(c.name)+'</option>').join('');
  }
  let tab='page';
  const tabs={page:'Страница',catalog:'Каталог',tags:'Теги',links:'Ссылки',words:'Словарь'};
  const logo='<span class="logo"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16M4 11h10M4 17h5M13 17l3 3 5-7"/></svg></span>';
  function helpView(){
    return '<h2>Как проверить текст</h2><p>Скрипт находит слова с латинскими буквами. Каждую находку стоит прочитать в контексте. Скрипт не изменяет товары на сайте.</p>'+
      '<details open><summary>Проверить открытую страницу</summary><p>Во вкладке «Страница» отметьте нужные блоки и нажмите «Проверить выбранное». Нажмите на найденное слово, чтобы перейти к нему. Повторный клик покажет следующее совпадение.</p></details>'+
      '<details><summary>Проверить подборку по тегу</summary><p>В «Тегах» выберите категорию. Поиск работает по части названия. Подсветка показывает латиницу в самих названиях. Нажмите на название, чтобы открыть подборку, или «Карточки», чтобы проверить её товары.</p></details>'+
      '<details><summary>Проверить сразу несколько товаров</summary><p>В «Каталоге» выберите раздел, блоки и лимит. Для пробы укажите 5. Ноль означает все найденные карточки. Оставьте вкладку открытой до завершения. Остановка сохраняет частичный результат.</p></details>'+
      '<details><summary>Что означает результат</summary><p>Жёлтый цвет отмечает слова для проверки. Если блок не найден, его текст не проверен. Скрипт видит только загруженный текст, без изображений и PDF. В режиме «Вся страница» пропускаются меню, подвал и некоторые служебные элементы.</p></details>'+
      '<details><summary>Почему слово пропущено</summary><p>Пропускаются слова с цифрами, одиночные буквы, адреса, текст в круглых скобках и слова из словаря. Для wok действует отдельное правило, оно проверяется и в скобках.</p></details>'+
      '<details><summary>Как убрать лишние замечания</summary><p>«Исключить» разрешает слово во всех будущих проверках на этом компьютере. Сразу после клика доступна отмена. Позже слово можно вернуть во вкладке «Словарь».</p></details>'+
      '<details><summary>Где найти отчёт</summary><p>Результат остаётся в «Каталоге» до следующего запуска или удаления. HTML показывает тексты с подсветкой, CSV содержит по одной строке на товар с замечаниями.</p></details>';
  }
  function undoBanner(){
    if(!lastExcluded) return '';
    const words=lastExcluded.words;
    const label=words.slice(0,3).join(', ')+(words.length>3?' и ещё '+(words.length-3):'');
    return '<div class="fwc-undo"><span role="status" title="'+esc(label)+'">Исключено: <b>'+esc(label)+'</b></span>'+
      '<button data-act="undo">↩ Вернуть</button><button data-act="undo-close" aria-label="Закрыть" title="Закрыть">✕</button></div>';
  }
  function frame(body,reset){
    const y=reset?0:panel.querySelector('main')?.scrollTop||0;
    const search=panel.querySelector('[data-search]');
    const restore=search && shadow.activeElement===search;
    panel.innerHTML=collapsed?'<button class="launcher" data-act="collapse">'+logo+(bulk.running?'Проверка идёт…':'Проверка текста')+'</button>':
      '<section class="shell" aria-label="Проверка текста"><div class="top">'+logo+'<div><strong>Проверка текста</strong><small>Miele Store · 1.0.1</small></div><div class="spacer"></div>'+
      '<button class="icon" data-tab="help" aria-label="Как пользоваться" title="Как пользоваться">?</button><button class="icon" data-act="collapse" aria-label="Свернуть" title="Свернуть">−</button></div>'+
      '<nav>'+Object.entries(tabs).map(([id,name])=>'<button data-tab="'+id+'" class="'+(id===tab?'active':'')+'">'+name+(id==='catalog'&&bulk.running?' •':'')+'</button>').join('')+'</nav>'+
      undoBanner()+'<main>'+body+'</main><div class="foot flex"><span>'+(bulk.running?'Проверка каталога идёт…':'Тексты на сайте не меняются')+'</span><span class="spacer"></span><button data-tab="'+(bulk.running?'catalog':'help')+'">'+(bulk.running?'К проверке':'Как пользоваться')+'</button></div></section>';
    if(!collapsed) {
      panel.querySelector('main').scrollTop=y;
      if(restore) panel.querySelector('[data-search]')?.focus({preventScroll:true});
    }
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && picking){
      picking=false;pickText='';document.body.classList.remove('fwc-picking');render();
    }
  });
  function switchTab(id) {
    if(picking){picking=false;pickText='';document.body.classList.remove('fwc-picking')}
    tab=id;render(true);
    if(id==='tags')loadTags(tags.category);
  }
  function render(reset=false) {
    let body='';
    if(collapsed) return frame('',true);
    if(tab==='page'){
      body+='<h2>Проверить страницу</h2><p>Выберите, где искать слова на латинице. Найденные слова будут выделены жёлтым прямо на сайте.</p>';
    if (pageType && pageType.id === 'product' && bulk.report) {
      const rec = bulk.report.products.find(x => x.url === location.pathname);

      if (rec) {
        const names = Object.fromEntries(bulk.report.blocks.map(b => [b.id, b.name]));
        const per = {};
        const vh = visibleHits(rec, getAllow());

        vh.forEach(h => {
          per[h.block] = (per[h.block] || 0) + 1;
        });

        const parts = Object.entries(per).map(([b, n]) => `${esc(names[b] || b)}: ${n}`).join('; ');

        body += `<div style="background:#fff8e1;border:1px solid #f0d27a;border-radius:4px;padding:6px;margin-bottom:6px">` +
          (openedFromReport
            ? 'Открыто из отчёта каталога «' + esc(bulk.report.catalogName) + '».<br>'
            : 'Эта карточка есть в отчёте «' + esc(bulk.report.catalogName) + '».<br>') +
          (vh.length
            ? `В отчёте: <b>${vh.length}</b> (${parts})`
            : rec.error || !Object.values(rec.found||{}).some(Boolean) ? '<span class="fwc-warn">Не удалось проверить карточку</span>' : '<span class="fwc-ok">В проверенных блоках замечаний нет</span>') +
          `<button class="fwc-btn sec" data-act="rep-run">Подсветить на странице как в отчёте</button>` +
          (bulk.report.sourceUrl
            ? `<button class="fwc-btn gray" data-act="back">← Вернуться к каталогу и отчёту</button>`
            : '') +
          `</div>`;
      }
    }

    if (pageType) {
      body += `<h4>Эта страница: ${esc(pageType.name)}</h4>` +
        pageType.blocks.map(b => sw(`data-block="${b.id}"`, selected.has(b.id), false, esc(b.name))).join('') +
        `<button class="fwc-btn" data-act="run">Проверить выбранное</button>`;
    } else {
      body += `<h4>Эта страница</h4><p>Тип страницы не настроен — можно проверить её целиком.</p>`;
    }

    body += `<button class="fwc-btn sec" data-act="whole">Проверить всю страницу целиком</button>` +
            `<button class="fwc-btn gray" data-act="clear">Сбросить подсветку</button>`;

    if (result) {
      body += `<h4>Результат: ${esc(result.title)}</h4>`;

      body += result.stats.map(s => {
        if (!s.blocks) return `<div class="fwc-warn">⚠ ${esc(s.name)}: блок не найден — этот раздел не проверен</div>`;
        return `<div>${esc(s.name)}: проверено блоков <b>${s.blocks} шт.</b> (найдено замечаний: <b>${s.hits}</b> ${s.hits ? '' : '<span class="fwc-ok">✔</span>'})</div>`;
      }).join('');

      body+='<div class="note">Совпадений — <b>'+result.found.length+'</b>'+(result.found.length?'. Нажмите на слово, чтобы перейти к нему. Повторный клик покажет следующее совпадение.':'')+'</div>';

      const map = new Map();

      result.found.forEach(f => {
        const k = f.word.toLowerCase();
        if (!map.has(k)) map.set(k, { word: f.word, count: 0, el: f.el });
        map.get(k).count++;
      });

      body += [...map.values()].map(v =>
        `<div class="fwc-row"><span class="fwc-word" data-goto="${esc(v.word)}">${esc(v.word)} <small style="color:#888">×${v.count}</small></span>` +
        `<button class="fwc-small" data-allow="${esc(v.word)}">исключить</button></div>`
      ).join('');


      }
    } else if(tab==='catalog'){
      body+='<h2>Проверка карточек</h2><p>Выберите источник и нужные части карточки. Для первой проверки задайте лимит 5 товаров.</p>';
      if(bulk.report) body+='<details '+(bulk.report.sourceUrl===(bulk.catalog==='current'?location.href:new URL(bulk.catalog,location.origin).href)?'open':'')+'><summary>Последний отчёт</summary>'+renderBulkReport()+'</details>';
      if (tagSource && bulk.catalog===tagSource.url) body+='<div class="note"><b>Подборка</b><br>'+esc(tagSource.name)+'</div>';
      const opts=[];
      if(tagSource)opts.push('<option value="'+esc(tagSource.url)+'" '+(bulk.catalog===tagSource.url?'selected':'')+'>Подборка · '+esc(tagSource.name)+'</option>');
    if (isCatalogPage) {
      const h1el = document.querySelector('h1');
      const h1text = h1el ? h1el.textContent.trim() : location.pathname;
      opts.push(`<option value="current"${bulk.catalog === 'current' ? ' selected' : ''}>Текущая страница: ${esc(h1text)}</option>`);
    }

    CONFIG.catalogs.forEach(c => {
      opts.push(`<option value="${esc(c.url)}"${bulk.catalog === c.url ? ' selected' : ''}>${esc(c.name)}</option>`);
    });

    body += `<select data-bcatalog${bulk.running ? ' disabled' : ''}>${opts.join('')}</select>`;
    body += `<div style="color:#666;margin-top:2px">Что проверять в каждой карточке:</div>`;
    body += sw('data-bwhole', bulk.whole, bulk.running, '<b>Вся карточка целиком</b>');
    body += productBlocks().map(b =>
      sw(`data-bblock="${b.id}"`, bulk.sel.has(b.id), bulk.running || bulk.whole, esc(b.name))
    ).join('');
    body += sw('data-bpaging', bulk.paging, bulk.running, 'Обходить все страницы каталога');
    body += `<label>Максимум карточек (0 — все):<input type="number" min="0" data-blimit value="${bulk.limit}"${bulk.running ? ' disabled' : ''}></label>`;

    if (bulk.running) {
      body += `<div id="fwc-progress">${esc(bulk.progress)}</div><button class="fwc-btn red" data-act="bulk-stop">Остановить</button>`;
    } else {
      if (bulk.progress) body += `<div class="fwc-warn">${esc(bulk.progress)}</div>`;
      body += `<button class="fwc-btn" data-act="bulk-run">Начать проверку карточек</button>`;
    }


    } else if(tab==='links') body+='<h2>Разделы сайта</h2><p>Откройте раздел, затем выберите «Страница» для проверки текста.</p>'+renderLinks();
    else if(tab==='tags') body+=tagView();
    else if(tab==='help')body+=helpView();
    else if(tab==='words'){
      body+='<h2>Словарь исключений</h2><p>Добавляйте только те слова, которые можно оставлять во всех разделах.</p>'+renderExceptions()+
        '<details><summary>Встроенные исключения</summary><p>'+esc(CONFIG.brands.join(', '))+'</p></details>'+renderBackup();
      body+='<details '+(pickText?'open':'')+'><summary>Для разработчика</summary>';
    body += `<h4>Инструменты</h4><button class="fwc-btn gray" data-act="pick">Узнать класс блока (клик по странице)</button>`;

    if (pickText) body += `<textarea readonly>${esc(pickText)}</textarea>`;

      body+='</details>';
    }
    frame(body,reset);
  }
  panel.addEventListener('input',e=>{
    if(e.target.matches('[data-search],[data-foreign]')){
      if(e.target.matches('[data-search]')) tags.search=e.target.value;
      else tags.foreign=e.target.checked;
      panel.querySelector('#tagrows').innerHTML=tagRows();
      panel.querySelector('main').scrollTop=0;
    }
  });
  panel.addEventListener('click',e=>{
    const el=e.target.closest('[data-tab],[data-tag],[data-act="refresh"]');
    if(!el)return;
    const d=el.dataset;
    if(d.tab) switchTab(d.tab);
    else if(d.act==='refresh') loadTags(tags.category,true);
    else if(!bulk.running) {
      tagSource=tags.cache.get(tags.category)[+d.tag];
      bulk.catalog=tagSource.url;
      bulk.progress='';
      switchTab('catalog');
    }
  });
  panel.addEventListener('change', e => {
    if (e.target.classList && e.target.classList.contains('fwc-import')) {
      importProfile(e.target.files[0]);
      return;
    }

    const d = e.target.dataset || {};

    if('category' in d){
      tags.category=e.target.value;tags.search='';tags.foreign=false;switchTab('tags');
    } else if (d.block) {
      e.target.checked ? selected.add(d.block) : selected.delete(d.block);
      panel.querySelector('[data-act="run"]').textContent='Проверить выбранное';
    } else if (d.bblock) {
      e.target.checked ? bulk.sel.add(d.bblock) : bulk.sel.delete(d.bblock);
    } else if ('bwhole' in d) {
      bulk.whole = e.target.checked;
      render();
    } else if ('bpaging' in d) {
      bulk.paging = e.target.checked;
    } else if ('blimit' in d) {
      bulk.limit = Math.max(0, parseInt(e.target.value, 10) || 0);
    } else if ('bcatalog' in d) {
      bulk.catalog = e.target.value;
      bulk.progress = '';
      render();
    }
  });

  function markOpen(e) {
    const a = e.target.closest && e.target.closest('a[data-open]');
    if (!a || !bulk.report) return;

    GM_setValue(STORE_OPEN, {
      path: a.dataset.open,
      blockIds: bulk.report.blocks.map(b => b.id),
      t: Date.now(),
    });
  }

  panel.addEventListener('mousedown', markOpen);
  panel.addEventListener('click', markOpen);

  panel.addEventListener('click', e => {
    const t = e.target.closest('[data-act],[data-allow],[data-ballow],[data-del],[data-goto],[data-section]');
    if (!t) return;

    const d = t.dataset;

    if (d.section) {
      const id = d.section;
      const isCollapsed = sectionsState[id] !== false;
      sectionsState[id] = isCollapsed ? false : true;
      GM_setValue(STORE_SECTIONS, sectionsState);
      render();
    } else if (d.act === 'collapse') {
      if(picking){picking=false;pickText='';document.body.classList.remove('fwc-picking')}
      collapsed = !collapsed;
      GM_setValue(STORE_COLLAPSED, collapsed);
      render();
    } else if (d.act === 'run') {
      runSelected();
    } else if (d.act === 'whole') {
      runWhole();
    } else if (d.act === 'clear') {
      clearMarks();
      result = null;
      render();
    } else if (d.act === 'add') {
      const blk = t.closest('.fwc-ex');
      const inp = blk && blk.querySelector('.fwc-new');
      if (inp && inp.value.trim()) afterAllowChange(addWords(inp.value));
    } else if (d.act === 'undo') {
      undoExclusion();
    } else if (d.act === 'undo-close') {
      clearUndo();
      render();
    } else if (d.act === 'ex-export') {
      exportProfile();
    } else if (d.act === 'toggle-backup') {
      showBackup = !showBackup;
      render();
    } else if (d.act === 'ex-import') {
      const blk = t.closest('.fwc-backup');
      const f = blk && blk.querySelector('.fwc-import');
      if (f) f.click();
    } else if (d.act === 'pick') {
      picking = true;
      document.body.classList.add('fwc-picking');
      pickText = 'Кликните по нужному блоку на странице…';
      render();
    } else if (d.act === 'bulk-run') {
      runBulk();
    } else if (d.act === 'bulk-stop') {
      bulk.cancel = true;
      setProgress('Останавливаю…');
    } else if (d.act === 'bulk-hide') {
      if(!confirm("Удалить сохранённый отчёт?")) return;
      bulk.report = null;
      saveReport();
      render();
    } else if (d.act === 'html') {
      openHtmlReport();
    } else if (d.act === 'csv') {
      downloadCsv();
    } else if (d.act === 'back') {
      if (bulk.report?.sourceUrl) {GM_setValue('fwc_back',bulk.report.sourceUrl);location.href=bulk.report.sourceUrl;}
    } else if (d.act === 'rep-run') {
      if (bulk.report) run(blocksByIds(bulk.report.blocks.map(b => b.id)), 'Как в отчёте каталога');
    } else if (d.allow) {
      afterAllowChange(addWords(d.allow));
    } else if (d.ballow) {
      afterAllowChange(addWords(d.ballow));
    } else if (d.del) {
      removeWord(d.del);
      clearUndo();
      exMsg = '';
      if (result) rerun();
      else render();
    } else if (d.goto && result) {
      const hits=result.found.filter(f=>f.word.toLowerCase()===d.goto.toLowerCase());
      result.next ||= new Map();
      const n=result.next.get(d.goto)||0;
      const hit=hits[n%hits.length];
      result.next.set(d.goto,n+1);
      if (hit) hit.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  document.addEventListener('click', e => {
    if (!picking || e.target.closest('#fwc-panel')) return;

    e.preventDefault();
    e.stopPropagation();

    picking = false;
    document.body.classList.remove('fwc-picking');

    const path = [];
    let el = e.target;

    for (let i = 0; i < 6 && el && el !== document.body; i++, el = el.parentElement) {
      const cls = el.classList.length ? '.' + [...el.classList].join('.') : '';
      path.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls);
    }

    pickText = path.join('\n← ');
    render();
  }, true);

  if(GM_getValue('fwc_back','')===location.href){GM_setValue('fwc_back','');tab='catalog';collapsed=false}
  const pend = GM_getValue(STORE_OPEN, null);

  if (
    pend &&
    pageType &&
    pageType.id === 'product' &&
    pend.path === location.pathname &&
    Date.now() - pend.t < 5 * 60 * 1000
  ) {
    GM_setValue(STORE_OPEN, null);
    openedFromReport = true;
    collapsed = false;
    run(blocksByIds(pend.blockIds), 'Из отчёта каталога');

    if (result && result.found[0]) {
      setTimeout(() => result.found[0].el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 500);
    }
  } else {
    render();
  }
})();
