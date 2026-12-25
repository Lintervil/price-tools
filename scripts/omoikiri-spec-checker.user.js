// ==UserScript==
// @name         Omoikiri: сверка характеристик (moikishop ↔ omoikiri.ru)
// @namespace    moikishop.omoikiri.spec-checker
// @version      1.7.1
// @description  Сверяет характеристики moikishop.ru с omoikiri.ru: мойки, смесители, комплекты, измельчители, аксессуары. Карточка + /compare/. Подсветка каждой ячейки, попап со значением оф. сайта, CSV. Навигация по моделям и характеристикам, сворачивание отчёта.
// @author       internal
// @match        https://moikishop.ru/*
// @match        https://www.moikishop.ru/*
// @match        https://omoikiri.ru/*
// @match        https://www.omoikiri.ru/*
// @connect      omoikiri.ru
// @connect      www.omoikiri.ru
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

const SCRIPT_VERSION = '1.7.1';
const OFF_ORIGIN = 'https://omoikiri.ru';
const FETCH_TIMEOUT = 20000;
const OVERALL_TIMEOUT = 90000;
const MAX_CANDIDATES = 6;
const CACHE_TTL = 24 * 3600 * 1000;

/* ============================================================
   1. ПОЛЯ
============================================================ */
const F = (id, grp, ours, off, kind) => ({ id, grp, namesOurs: ours, namesOff: off || [], kind: kind || 'text' });
const SPEC_FIELDS = [
  F('material',      'sink', ['Материал'], ['материал'], 'material'),
  F('method',        'sink', ['Метод производства'], ['метод производства']),
  F('thickness',     'sink', ['Толщина материала, мм'], ['толщина материала, мм'], 'num'),
  F('color',         'any',  ['Цвет', 'Цвет комплекта'], [], 'color'),
  F('width',         'sink', ['Ширина, мм', 'Ширина, см'], [], 'dim_w'),
  F('depth_len',     'sink', ['Глубина, мм'], [], 'dim_l'),
  F('bowl_depth',    'sink', ['Глубина основных чаш, мм'], [], 'dim_depth'),
  F('bowl_size',     'sink', ['Размер основных чаш, мм'], [], 'bowl'),
  F('cutout',        'sink', ['Размер выреза, мм'], [], 'cutout'),
  F('cabinet',       'sink', ['Ширина тумбы, см'], [], 'base'),
  F('mount_type',    'sink', ['Способ установки'], [], 'mount'),
  F('warranty',      'sink', ['Гарантия, лет', 'Гарантия мойки, лет'], ['гарантия'], 'years'),
  F('article',       'sink', ['Артикул', 'Артикул мойки'], [], 'sku'),
  F('siphon',        'sink', ['Сифон'], ['комплектация'], 'compl:сифон'),
  F('mounts',        'sink', ['Крепления для монтажа'], ['комплектация'], 'compl:креплен'),
  F('overflow',      'sink', ['Cливная арматура с переливом', 'Сливная арматура с переливом'], ['комплектация'], 'compl:перелив'),
  F('form',          'sink', ['Форма'], []),
  F('radius',        'sink', ['Радиус скругления мойки, мм'], []),
  F('bowls_count',   'sink', ['Количество чаш, шт.'], []),
  F('noise',         'sink', ['Шумоподавление'], []),
  F('basket',        'sink', ['Декоративный корзинчатый элемент'], []),
  F('seal_pad',      'sink', ['Уплотнительная подкладка'], []),
  F('weight',        'sink', ['Вес, кг'], []),
  F('country',       'sink', ['Страна-производитель', 'Страна-производитель мойки'], []),
  F('wing',          'sink', ['Крыло'], []),
  F('f_material',    'faucet', ['Материал'], ['материал'], 'material'),
  F('cartridge',     'faucet', ['Керамический картридж'], ['картридж'], 'compl:керамическ'),
  F('cartridge_d',   'faucet', ['Диаметр картриджа, мм'], ['картридж'], 'cart_d'),
  F('aerator',       'faucet', ['Аэратор'], ['аэратор'], 'presence'),
  F('filter',        'faucet', ['Подключение фильтра Пьюр Лайф (pure life)', 'Подключение фильтра'], ['подключение фильтра'], 'yesno'),
  F('pullout',       'faucet', ['Выдвижной излив'], ['вытяжной шланг'], 'yesno'),
  F('hose',          'faucet', ['Подводка'], ['подводка'], 'contains:гибк'),
  F('f_warranty',    'faucet', ['Гарантия смесителя, лет', 'Гарантия, лет'], ['гарантия'], 'years'),
  F('f_article',     'faucet', ['Артикул смесителя', 'Артикул'], [], 'sku'),
  F('f_country',     'faucet', ['Страна-производитель смесителя', 'Страна-производитель'], []),
  F('f_kind',        'faucet', ['Вид'], []),
  F('f_height',      'faucet', ['Высота, мм', 'Высота, см'], []),
  F('spout_height',  'faucet', ['Высота излива, мм'], []),
  F('spout_len',     'faucet', ['Длина излива, мм'], []),
  F('swivel',        'faucet', ['Поворотный излив'], []),
  F('swivel_angle',  'faucet', ['Угол поворота излива, °'], []),
  F('full_set',      'faucet', ['Полный комплект для подключения'], []),
  F('motor',         'any', ['Тип двигателя'], ['тип мотора'], 'contains:магнит'),
  F('hp',            'any', ['Мощность двигателя, л.с.'], ['мощность'], 'hp'),
  F('rpm',           'any', ['Скорость вращения диска, об/мин.'], ['скорость вращения диска'], 'num'),
  F('voltage',       'any', ['Напряжение, В'], ['напряжение'], 'volt'),
  F('watt',          'any', ['Потребляемая мощность Вт/час'], ['потребляемая мощность'], 'num'),
  F('ring',          'any', ['Материал дробильного кольца'], ['материал дробильного кольца'], 'material'),
  F('hammers',       'any', ['Дробильные кулачки'], ['материал дробильных кулачков'], 'material'),
  F('overload',      'any', ['Защита от перегрузок'], ['защита от перегрузок']),
  F('sound',         'any', ['Звукоизоляция'], ['звукоизоляция'], 'presence'),
  F('feed',          'any', ['Способ переработки отходов'], ['способ переработки отходов']),
  F('lid',           'any', ['Крышка-толкатель/сливная'], ['крышка-толкатель/сливная']),
  F('d_complect',    'any', ['Комплектация'], []),
  F('volume',        'any', ['Емкость, мл'], ['бутылка', 'Объем'], 'ml'),
  F('hole',          'any', ['Отверстие для установки, мм'], ['диаметр отверстия в столешнице', 'монтажное отверстие'], 'num'),
  F('max_top',       'any', ['Максимальная толщина столешницы/мм'], ['макс. толщина столешницы'], 'num'),
  F('design',        'any', ['Дизайн'], []),
  F('series',        'any', ['Серия'], []),
  F('type',          'any', ['Тип'], []),
  F('blade_mat',     'any', ['Материал клинка'], []),
  F('handle_mat',    'any', ['Материал рукояти'], []),
  F('hardness',      'any', ['Твердость'], []),
  F('blade_len',     'any', ['Длина клинка, мм'], []),
  F('blade_th',      'any', ['Толщина клинка, мм'], []),
  F('comment',       'any', ['Комментарий'], [])
];

const COLOR_CODES = {
  in: 'нержавеющая сталь', be: 'ваниль', ma: 'марципан', mo: 'мокко', wh: 'белый',
  gb: 'графит', bl: 'черный', 'wh-glossy': 'белый глянцевый',
  cn: 'canyon', gm: 'вороненая сталь', c: 'хром', bn: 'нержавеющая сталь', ab: 'античная латунь',
  dc: 'темный шоколад', gr: 'leningrad grey', az: 'azur blue', oc: 'ocean',
  mi: 'мятный', ol: 'olive', r: 'красный', bk: 'черный', sg: 'графит',
  ch: 'хром', pk: 'пастила', bg: 'бежевый', lg: 'leningrad grey', wg: 'wind green'
};
const FAUCET_SERIES = ['tateyama', 'umi', 'shinagawa', 'nagano', 'karatsu', 'asakawa', 'akisame', 'tovada', 'kashiogawa', 'akegata', 'kitagawa', 'asida', 'omi', 'june', 'nagare', 'kinaru', 'sintesi', 'omishima'];
const COLOR_WORDS = new Set(['canyon', 'leningrad', 'grey', 'gray', 'azur', 'blue', 'olive', 'ocean', 'white', 'black', 'green', 'wind', 'espresso', 'toscana', 'sicilian', 'lemon', 'indigo', 'royal', 'platinum', 'graphite', 'vanilla', 'beige', 'marzipan', 'mocha', 'chrome', 'purple', 'orange', 'red']);
const COLOR_PHRASES = ['leningrad grey', 'azur blue', 'wind green', 'sicilian lemon', 'indigo blue', 'royal green'];

/* ============================================================
   2. УТИЛИТЫ
============================================================ */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LATIN2CYR = { C: 'С', c: 'с', O: 'О', o: 'о', A: 'А', a: 'а', E: 'Е', e: 'е', P: 'Р', p: 'р', H: 'Н', K: 'К', k: 'к', M: 'М', T: 'Т', t: 'т', B: 'В', y: 'у', x: 'х' };
const CYR2LAT = { 'О': 'O', 'о': 'o', 'С': 'C', 'с': 'c', 'Т': 'T', 'т': 't', 'А': 'A', 'а': 'a', 'Е': 'E', 'е': 'e', 'К': 'K', 'к': 'k', 'М': 'M', 'м': 'm', 'Н': 'H', 'н': 'h', 'Р': 'P', 'р': 'p', 'В': 'B', 'в': 'b', 'У': 'Y', 'у': 'y', 'Х': 'X', 'х': 'x' };
function cyrLookalikes(s) { return String(s || '').replace(/[CcOoAaEePpHKkMTtByx]/g, ch => LATIN2CYR[ch] || ch); }
function toLatinLookalikes(s) { return String(s || '').replace(/[ОоСсТтАаЕеКкМмНнРрВвУуХх]/g, ch => CYR2LAT[ch] || ch); }
function normName(s) {
  return cyrLookalikes(String(s || ''))
    .replace(/[«»"']/g, '').replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ').replace(/ё/g, 'е').trim().toLowerCase();
}
function nums(s) { const m = String(s == null ? '' : s).replace(/,/g, '.').match(/\d+(?:\.\d+)?/g); return m ? m.map(Number) : []; }
function num1(s) { const a = nums(s); return a.length ? a[0] : null; }
function textOf(el) {
  if (!el) return '';
  const c = el.cloneNode(true);
  c.querySelectorAll('script,style,svg,.glossary-tooltip,.k-tooltip,.omk-chip,.omk-status,.omk-inline-btn').forEach(n => n.remove());
  return c.textContent.replace(/\s+/g, ' ').trim();
}
/* значение ячейки: текст, либо «Есть/Нет» из иконки (img alt) */
function cellValue(el) {
  const t = textOf(el);
  if (t) return t;
  const img = el.querySelector('img[alt]');
  if (img) {
    const a = (img.getAttribute('alt') || '').trim();
    if (/^есть$/i.test(a)) return 'Есть';
    if (/^нет$/i.test(a)) return 'Нет';
    return a;
  }
  return '';
}
function isYes(s) { return /^(да|есть|yes|\+|вкл|полная|имеется)(\s|,|$)/i.test(String(s || '').trim()); }
function isNo(s) { return /^(нет|отсутствует|no|—|-)(\s|,|$)/i.test(String(s || '').trim()); }
function escapeHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function copyText(s) { try { GM_setClipboard(s, 'text'); } catch (e) { if (navigator.clipboard) navigator.clipboard.writeText(s); } }
function setEq(a, b, tol) {
  if (!a.length || a.length !== b.length) return false;
  const used = b.map(() => false);
  return a.every(x => { const i = b.findIndex((y, j) => !used[j] && Math.abs(x - y) <= tol); if (i < 0) return false; used[i] = true; return true; });
}
function getByNames(map, names) {
  for (const n of names) {
    for (const k of Object.keys(map)) {
      if (normName(k) === normName(n) && map[k] != null && map[k] !== '') return map[k];
    }
  }
  return null;
}
function findFieldByName(name) {
  const nn = normName(name);
  return SPEC_FIELDS.find(f => f.namesOurs.some(n => normName(n) === nn));
}

/* ============================================================
   3. ПАРСИНГ НАШЕЙ КАРТОЧКИ
============================================================ */
const OUR_ROW_SEL = '.characteristics__row, .spec-row, .product-specs li, .props__item, .characteristics-list__item, tr';
const OUR_NAME_SEL = '.characteristics__name, .spec-name, dt, .name, .characteristics-list__name, th';
const OUR_VAL_SEL = '.characteristics__property, .spec-value, dd, .value, .characteristics-list__value, td:last-child';
function parseOursDocument(doc) {
  const map = {};
  doc.querySelectorAll(OUR_ROW_SEL).forEach(row => {
    const nameEl = row.querySelector(OUR_NAME_SEL);
    const valEl = row.querySelector(OUR_VAL_SEL);
    if (nameEl && valEl && nameEl !== valEl) {
      const name = textOf(nameEl).replace(/:$/, '').trim();
      let val = textOf(valEl);
      const ul = valEl.querySelector('ul');
      if (ul) val = [...ul.querySelectorAll('li')].map(textOf).join('\n');
      if (name && val && map[name] == null) map[name] = val;
    }
  });
  if (Object.keys(map).length < 3) {
    doc.querySelectorAll('div,li,dl').forEach(row => {
      const kids = [...row.children];
      if (kids.length === 2 && kids[0].children.length === 0) {
        const name = textOf(kids[0]).replace(/:$/, '').trim();
        const val = textOf(kids[1]);
        if (name && val && name.length < 60 && map[name] == null) map[name] = val;
      }
    });
  }
  return map;
}

/* ============================================================
   4. МОДЕЛЬ ИЗ ЗАГОЛОВКА / URL
============================================================ */
function trimColorWords(tokens) {
  let t = tokens.slice();
  while (t.length > 1) {
    const last2 = t.slice(-2).join(' ').toLowerCase();
    if (COLOR_PHRASES.includes(last2)) { t = t.slice(0, -2); continue; }
    const last = t[t.length - 1].toLowerCase().replace(/,$/, '');
    if ((last === 'canyon' || /^[a-z]/.test(t[t.length - 1])) && COLOR_WORDS.has(last)) { t = t.slice(0, -1); continue; }
    break;
  }
  return t;
}
function modelsFromTitle(title) {
  let s = String(title || '').replace(/\([^)]*\)/g, ' ');
  s = s.replace(/\bOmoikiri\b/gi, ' ').replace(/\bMikadzo\b/gi, ' ');
  /* склеенный код цвета + модель: «INOMI» → «IN OMI», «INAsida» → «IN Asida» */
  s = s.replace(/\b(IN|BE|MA|MO|WH|GM|BN|AB|DC|GR|AZ|OC|MI|OL|BK|SG|CH|PK|BG|LG|WG)(?=[A-Z][A-Za-z])/g, '$1 ');
  const tokens = s.split(/\s+/).filter(Boolean).map(t => /[A-Za-z0-9]/.test(t) ? toLatinLookalikes(t) : t);
  const isLatinTok = t => /^[A-Za-z0-9][A-Za-z0-9\/\-]*,?$/.test(t);
  const runs = [];
  let cur = [];
  for (const tok of tokens) {
    if (isLatinTok(tok)) {
      if (!cur.length && !/^[A-Z]/.test(tok)) continue;
      cur.push(tok);
    } else {
      if (cur.length) runs.push(cur);
      cur = [];
    }
  }
  if (cur.length) runs.push(cur);
  const cleaned = [];
  for (let run of runs) {
    while (run.length > 1) {
      const t0 = run[0].replace(/,$/, '').toLowerCase();
      const base0 = t0.split('-')[0];
      if (COLOR_CODES[t0] || (COLOR_CODES[base0] && /^[a-z]{1,4}(-[a-z]{1,4})?$/.test(t0))) run = run.slice(1);
      else break;
    }
    if (run.length >= 2 && run.length % 2 === 0) {
      const h = run.length / 2;
      if (run.slice(0, h).join(' ').toLowerCase() === run.slice(h).join(' ').toLowerCase()) run = run.slice(0, h);
    }
    run = run.filter((t, i) => !(i === run.length - 1 && /^\d{7},?$/.test(t)));
    run = trimColorWords(run);
    const str = run.join(' ').replace(/,\s*$/, '').trim();
    if (!str) continue;
    const hasDigit = /\d/.test(str);
    const hasSeries = /[A-Z]{2,}[ \-]/.test(str) || /[A-Za-z]{2,}-[A-Z]/.test(str) || /^[A-Z][a-z]+ [A-Z][a-z]+$/.test(str) || /^(WK|IMARI|OMOIKANE)$/i.test(str);
    if (hasDigit || hasSeries) cleaned.push(str);
  }
  cleaned.sort((a, b) => b.length - a.length);
  if (!cleaned.length) return [];
  return cleaned[0].split(/\s*,\s*/).map(x => x.trim()).filter(Boolean);
}
function modelFromSlug(pathname) {
  const m = String(pathname || '').match(/\/([a-z0-9\-]+)\.html/i);
  if (!m) return '';
  return m[1]
    .replace(/^(moyka|smesitel|rakovina|komplekt|izmelchitel|dozator|pereliv|protalkivatel|nozh|vstavka|bokaly|podstavki|perekhodnik|gibkaya|smennyy|derzhatel)[a-z0-9\-]*?-(omoikiri|mikadzo)-/, '')
    .replace(/-dlya-[a-z0-9\-]+$/, '')
    .replace(/-\d{7}$/, '')
    .replace(/^[a-z\-]+?-(\d{7})$/, '$1');
}
function splitSetSlug(slug) {
  for (const s of FAUCET_SERIES) {
    const i = slug.indexOf('-' + s + '-');
    if (i > 0) return [slug.slice(0, i), slug.slice(i + 1)];
  }
  return [slug];
}
// WH-U Glossy и U-WH-glyantsevyy-glossy обозначают одно исполнение.
// U относится к модели, а WH Glossy — к цвету.
function normalizeFinish(value) {
  return String(value || '').trim()
    .replace(/[ -]glyantsev(?:yy|y|iy)[ -]glossy$/i, '-glossy')
    .replace(/[ -]matov(?:yy|y|iy)[ -](matte?)$/i, '-$1')
    .replace(/(\d[a-z]?)[ -]([a-z]{2,4})[ -](u|i)[ -](glossy|matte?)$/i, '$1-$3 $2-$4');
}
function colorCodeOf(model) {
  model = normalizeFinish(model);
  const finish = String(model || '').match(/[ -]([a-z]{1,4})[ -](glossy|matte?)$/i);
  if (finish) return finish.slice(1).join('-').toLowerCase();
  const m = String(model || '').match(/[ \-]([A-Za-z]{1,4})$/);
  if (m && COLOR_CODES[m[1].toLowerCase()]) return m[1].toLowerCase();
  const m2 = String(model || '').match(/[ \-]([A-Za-z]{1,4})-[A-Za-z]{1,2}$/);
  if (m2 && COLOR_CODES[m2[1].toLowerCase()]) return m2[1].toLowerCase();
  return '';
}
function stripColorSuffix(model) {
  const base = normalizeFinish(model);
  const finish = colorCodeOf(base);
  if (finish.includes('-')) return base.slice(0, -finish.length - 1);
  const m = base.match(/[ \-]([A-Za-z]{1,4})$/);
  if (m && COLOR_CODES[m[1].toLowerCase()]) return base.slice(0, m.index);
  const m2 = base.match(/[ \-]([A-Za-z]{1,4})-[A-Za-z]{1,2}$/);
  if (m2 && COLOR_CODES[m2[1].toLowerCase()]) return base.slice(0, m2.index);
  return base;
}
function modelCore(model) {
  let base = stripColorSuffix(model).replace(/[ \-]WOOD$/i, '').replace(/[ \-]+$/, '');
  return base.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
function normKey(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
const dehy = s => String(s || '').replace(/[-\/]+/g, ' ').replace(/\s+/g, ' ').trim();

/* ============================================================
   5. ПАРСИНГ ОФ. САЙТА
============================================================ */
function cleanColorName(s) {
  return String(s || '').replace(/^\s*\d{1,3}\.\s*/, '').replace(/\s*\((BN|022|[A-Z]{1,4})\)\s*$/i, '').replace(/\s+/g, ' ').trim();
}
function parseOfficialHtml(html, url) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const map = {};
  doc.querySelectorAll('.add_info_att p, .add_info_half p').forEach(p => {
    const st = p.querySelector('strong');
    if (!st) return;
    const name = textOf(st).replace(/:\s*$/, '').trim();
    const val = textOf(p).slice(textOf(st).length).replace(/^\s*:\s*/, '').trim();
    if (!name || normName(name) === 'цвет') return;
    if (val && map[name] == null) map[name] = val;
  });
  const data = { specs: map, dims: null, bowl: null, mounts: [], colors: [], variants: [], sku: '', title: '', url: url || '' };
  doc.querySelectorAll('.dimensions').forEach(block => {
    const h3 = block.querySelector('h3');
    if (!h3) return;
    const head = textOf(h3);
    const body = block.querySelector('.dimensions_text');
    const txt = textOf(body || block);
    if (/^размеры чаши/i.test(head)) {
      data.bowl = nums(txt);
    } else if (/^размеры/i.test(head)) {
      const d = {};
      (body ? body.querySelectorAll(':scope > span') : []).forEach(sp => {
        const inner = sp.querySelectorAll('span');
        if (inner.length >= 2) {
          const k = normName(inner[0].textContent);
          const v = num1(inner[1].textContent);
          if (k && v != null) d[k] = v;
        }
      });
      if (!Object.keys(d).length) {
        const n = nums(txt);
        if (n.length >= 2) { d['ширина'] = n[0]; d['длина'] = n[1]; if (n[2] != null) d['глубина'] = n[2]; }
      }
      data.dims = d;
      map['Размеры'] = txt;
    } else if (/монтаж|накладная/i.test(head)) {
      const cut = /шаблон|образец/i.test(txt) ? 'template' : nums((txt.match(/вырез[^;]*/i) || [''])[0]);
      const baseEl = block.querySelector('.bowl_size');
      const base = baseEl ? num1(baseEl.textContent) : num1((txt.match(/(\d+)\s*см\s*база/i) || [])[1] || '');
      const kind = /подстольн/i.test(head) ? 'under' : (/врезн/i.test(head) ? 'vrez' : 'top');
      data.mounts.push({ kind, cut, base, raw: txt });
      map[head] = txt;
    }
  });
  const form = doc.querySelector('form.variations_form');
  if (form) {
    try {
      const raw = form.getAttribute('data-product_variations');
      if (raw) {
        JSON.parse(raw).forEach(v => {
          const code = v && v.attributes && (v.attributes.attribute_pa_color || v.attributes.attribute_color);
          if (v && v.sku) data.variants.push({ code: String(code || '').toLowerCase(), sku: String(v.sku).trim() });
          if (code && !data.colors.some(c => c.code === code)) data.colors.push({ code: String(code), name: '' });
        });
      }
    } catch (e) {}
  }
  doc.querySelectorAll('select[name="attribute_pa_color"] option, select#pa_color option').forEach(op => {
    const code = (op.getAttribute('value') || '').trim();
    const name = cleanColorName(op.textContent);
    if (!code) return;
    const hit = data.colors.find(c => c.code === code);
    if (hit) hit.name = name; else data.colors.push({ code, name });
  });
  if (!data.colors.length) {
    doc.querySelectorAll('.thwvs-wrapper-item-li[data-value]').forEach(li => {
      const code = li.getAttribute('data-value');
      const name = cleanColorName(li.getAttribute('title') || '');
      if (code && !data.colors.some(c => c.code === code)) data.colors.push({ code, name });
    });
  }
  const skuEl = doc.querySelector('.sku');
  if (skuEl) { const n = nums(textOf(skuEl)); if (n.length) data.sku = String(n[0]); }
  const h1 = doc.querySelector('h1');
  if (h1) {
    const c = h1.cloneNode(true);
    c.querySelectorAll('.current_color,.painted,span').forEach(n => n.remove());
    data.title = c.textContent.replace(/\s+/g, ' ').trim();
  }
  if (!data.title || /^-p$/i.test(data.title)) data.title = (doc.title || '').replace(/\s*-\s*OMOIKIRI.*$/i, '').trim();
  return data;
}

/* ============================================================
   6. ПОИСК НА ОФ. САЙТЕ
============================================================ */
function gmFetch(url, ms) {
  const wait = ms || FETCH_TIMEOUT;
  return new Promise((resolve, reject) => {
    let done = false;
    const fin = (fn, v) => { if (!done) { done = true; fn(v); } };
    try {
      GM_xmlhttpRequest({
        method: 'GET', url, timeout: wait,
        headers: { 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Referer': OFF_ORIGIN + '/' },
        onload: r => fin(resolve, r),
        onerror: e => fin(reject, e || new Error('net')),
        ontimeout: () => fin(reject, new Error('timeout'))
      });
    } catch (e) { fin(reject, e); }
    setTimeout(() => fin(reject, new Error('timeout')), wait + 800);
  });
}
async function fetchRetry(url, tries) {
  let err = null;
  for (let i = 0; i < (tries || 2); i++) {
    try {
      const r = await gmFetch(url);
      if (r && (r.status === 200 || r.status === 0) && (r.responseText || '').length > 500) return r;
      err = new Error('http ' + (r && r.status));
      if (r && r.status === 404) break;
    } catch (e) { err = e; }
    await sleep(700);
  }
  throw err || new Error('fetch failed');
}
function cacheGet(key) {
  try {
    const raw = GM_getValue('omk_v15_' + key, '');
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (Date.now() - obj.t > CACHE_TTL) return null;
    return obj.d;
  } catch (e) { return null; }
}
function cacheSet(key, data) { try { GM_setValue('omk_v15_' + key, JSON.stringify({ t: Date.now(), d: data })); } catch (e) {} }
function searchLinks(doc) {
  const out = [];
  doc.querySelectorAll('ul.products li.product a[href], a.woocommerce-LoopProduct-link[href]').forEach(a => {
    const href = a.getAttribute('href') || '';
    if (!/\/product\//.test(href)) return;
    const titleEl = a.querySelector('.woocommerce-loop-product__title, h2, h3');
    const title = titleEl ? textOf(titleEl) : textOf(a);
    const abs = (href.startsWith('http') ? href : OFF_ORIGIN + href).split('?')[0].replace(/\/$/, '');
    if (!out.some(x => x.url === abs)) out.push({ url: abs, title });
  });
  return out;
}
// У моек GM-R — цвет GM и исполнение R. У других товаров R может быть красным.
function directionalSink(value) {
  const clean = dehy(value).trim().toLowerCase()
    .replace(/ (?:krylo (?:sleva|sprava)|крыло (?:слева|справа))$/, '')
    .replace(/ new$/, '');
  const match = clean.match(/^([a-z][a-z0-9 ]* \d+)(?: ([a-z]{1,4}))? ([rl])$/);
  if (!match || (match[2] && !COLOR_CODES[match[2]])) return null;
  return { base: match[1] + ' ' + match[3], code: match[2] || '' };
}
function articleOf(specs, isSet, index) {
  const names = isSet ? [index ? 'Артикул смесителя' : 'Артикул мойки']
    : ['Артикул', 'Артикул мойки', 'Артикул смесителя'];
  const value = String(getByNames(specs, names) || '').trim();
  return /^\d{7}$/.test(value) ? value : '';
}
function selectVariant(raw, code, article) {
  const data = { ...raw };
  const variants = raw.variants || [];
  const exact = article && variants.filter(v => v.sku === article && v.code);
  if (!code && exact && exact.length === 1) code = exact[0].code;
  const selected = raw.colors.find(c => c.code.toLowerCase() === code);
  if (selected) {
    const skus = [...new Set(variants.filter(v => v.code === code).map(v => v.sku))];
    // Общий артикул родительской карточки может относиться к другому цвету.
    data.sku = skus.length === 1 ? skus[0] : (raw.colors.length === 1 ? raw.sku : '');
    data.url = raw.url.split('?')[0] + '?attribute_pa_color=' + encodeURIComponent(selected.code);
    data.colors = [selected];
  }
  data.colorCode = code;
  return data;
}
function uiSink(value) {
  const s = dehy(value).toLowerCase().replace(/ canyon$/, '');
  const m = s.match(/^([a-z][a-z0-9 ]* \d{2,3}) u( i)?(?: ([a-z]{1,4}))?$/);
  if (!m || (!m[2] && !/^kinaru(?: pro)? \d+$/.test(m[1]))) return null;
  return { base: m[1] + ' u i', code: m[3] || '' };
}
// Дубли серии встречаются в адресах магазина (omishima-omishima).
// Сохраняем буквенные индексы и номера чаш, например 41A и 86-2.
function numberedModel(value) {
  const s = dehy(normalizeFinish(value)).toLowerCase().replace(/^([a-z]+) \1 /, '$1 ');
  const m = s.match(/^([a-z]+(?: [a-z]+)* \d{2,3}[a-z]?(?: \d+)?)(?: (u i|u|i))? ([a-z]{1,4})(?: (glossy|matte?))?$/);
  if (!m || (!m[4] && !COLOR_CODES[m[3]]) || (m[3] === 'r' && !m[2])) return null;
  const code = m[3] + (m[4] ? '-' + m[4] : '');
  const base = m[1] + (m[2] ? ' ' + m[2] : '');
  return { base, code, allowUI: !m[2] };
}
// Store API возвращает и самостоятельные товары, и цветовые варианты.
// Фильтр type=variation исключил бы товары с собственным артикулом.
const skuRetryAfter = new Map();
async function productBySku(article, onProgress, attempts) {
  if (!/^\d{7}$/.test(article)) return null;
  const key = 'store-sku:' + article;
  if (skuRetryAfter.get(article) > Date.now()) return null;
  const cached = cacheGet(key);
  if (cached) return cached;
  if (onProgress) onProgress('Поиск по артикулу ' + article + ' на omoikiri.ru…');
  try {
    const res = await gmFetch(OFF_ORIGIN + '/wp-json/wc/store/v1/products?sku=' + article, 6500);
    if (res.status !== 200 || new URL(res.finalUrl || OFF_ORIGIN).origin !== OFF_ORIGIN)
      throw new Error('HTTP ' + res.status);
    const rows = JSON.parse(res.responseText);
    const hits = rows.filter(p => String(p?.sku) === article);
    if (hits.length !== 1) throw new Error('точных совпадений: ' + hits.length);
    const p = hits[0];
    const u = new URL(p.permalink);
    const color = (u.searchParams.get('attribute_pa_color') || '').toLowerCase();
    if (u.origin !== OFF_ORIGIN || !/^\/product\/[^/]+\/?$/.test(u.pathname) ||
        (color && !/^[a-z0-9_-]+$/.test(color))) throw new Error('неверная ссылка');
    const hit = { url: OFF_ORIGIN + u.pathname.replace(/\/$/, ''), color, sku: String(p.sku) };
    cacheSet(key, hit);
    return hit;
  } catch (err) {
    skuRetryAfter.set(article, Date.now() + 60000);
    attempts.push({ u: 'Артикул ' + article, r: 'Store API: ' + err.message });
    return null;
  }
}

async function loadOfficial(model, slug, onProgress, article = '') {
  const attempts = [];
  // Магазин сокращает 86-U/I до 86-u в адресе. Учитываем обе записи.
  const mount = uiSink(model) || uiSink(slug);
  const byTitle = directionalSink(model);
  const bySlug = directionalSink(slug);
  const directional = byTitle?.code ? byTitle : bySlug?.code ? bySlug :
    (/krylo-(sleva|sprava)/i.test(slug) ? bySlug : null);
  const numbered = numberedModel(slug) || numberedModel(model);
  const side = mount || directional || numbered;
  const wanted = normKey(side ? side.base : model);
  const core = side ? wanted : modelCore(model);
  const code = side ? side.code : colorCodeOf(model);
  /* WooCommerce не ищет по дефисным многословным запросам («omi-20-u» → пусто),
     зато находит по пробелам без кода цвета («omi 20 u»). Основной запрос — без дефисов и без цвета. */
  const queries = [];
  const stripped = side ? side.base : stripColorSuffix(model || slug || '');
  if (stripped) queries.push(dehy(stripped));
  if (article) queries.push(article);
  if (model) {
    queries.push(dehy(model));
    queries.push(model.replace(/\//g, ' '));
    if (stripped !== model) queries.push(stripped.replace(/\//g, ' '));
  }
  if (slug) {
    queries.push(dehy(slug));
    queries.push(slug);
  }
  if (model) queries.push(model.toLowerCase().replace(/[ \/]+/g, '-'));
  const uniq = [...new Set(queries.filter(q => q && q.length >= 2))];
  // Артикулы ранее загруженных вариантов можно искать без обращения к поиску сайта.
  const store = await productBySku(article, onProgress, attempts);
  const indexed = article && cacheGet('article:' + article);
  const direct = side ? OFF_ORIGIN + '/product/' + side.base.replace(/ +/g, '-') : '';
  const seen = new Set();
  // Сначала точный адрес модели. При отсутствии карточки используем штатный поиск.
  const uiUrl = side?.allowUI ? direct + '-u-i' : '';
  const preferUI = uiUrl && side.base.startsWith('torishima ');
  const directUrls = [...new Set([store?.url, indexed, ...(preferUI ? [uiUrl, direct] : [direct, uiUrl])].filter(Boolean))];
  for (const q of [...directUrls.map(url => ({ url })), ...uniq]) {
    let cands = [];
    if (typeof q === 'object') {
      cands.push({ url: q.url, title: stripped });
    } else {
      if (onProgress) onProgress('Поиск на omoikiri.ru: «' + q + '»');
      try {
        const res = await fetchRetry(OFF_ORIGIN + '/?s=' + encodeURIComponent(q) + '&post_type=product');
        const doc = new DOMParser().parseFromString(res.responseText || '', 'text/html');
        const final = new URL(res.finalUrl || OFF_ORIGIN);
        if (final.origin === OFF_ORIGIN && final.pathname.startsWith('/product/')) {
          cands.push({ url: final.origin + final.pathname.replace(/\/$/, ''), title: doc.title });
        } else cands = searchLinks(doc);
        attempts.push({ u: 'search: ' + q, r: 'найдено: ' + cands.length });
      } catch (e) { attempts.push({ u: 'search: ' + q, r: 'ошибка: ' + (e.message || e) }); }
    }
    cands = cands.filter(c => !seen.has(c.url) && c.url.startsWith(OFF_ORIGIN + '/product/'));
    cands.sort((a, b) => {
      const ka = normKey(a.title), kb = normKey(b.title);
      const sa = (ka === wanted ? 2 : (core && ka.indexOf(core) === 0 ? 1 : 0));
      const sb = (kb === wanted ? 2 : (core && kb.indexOf(core) === 0 ? 1 : 0));
      return sb - sa;
    });
    for (let i = 0; i < Math.min(cands.length, MAX_CANDIDATES) && seen.size < MAX_CANDIDATES; i++) {
      const c = cands[i];
      seen.add(c.url);
      const short = c.url.replace(OFF_ORIGIN, '');
      if (onProgress) onProgress('Карточка ' + (i + 1) + '/' + Math.min(cands.length, MAX_CANDIDATES) + ': ' + short);
      let data = cacheGet(c.url);
      if (!data) {
        try {
          const res = await fetchRetry(c.url);
          data = parseOfficialHtml(res.responseText || '', c.url);
          if (data.title && (Object.keys(data.specs).length || data.dims)) cacheSet(c.url, data);
        } catch (e) { attempts.push({ u: short, r: 'ошибка: ' + (e.message || e) }); continue; }
      } else { attempts.push({ u: short, r: 'из кэша' }); }
      const pageKey = normKey(data.title);
      const pageCore = modelCore(data.title);
      const titleKey = normKey(data.title.replace(/^мойка\s+/i, '').replace(/\s*-p\s*$/i, ''));
      const skuHit = !!article && (data.variants.some(v => v.sku === article && (!code || code === v.code)) ||
        (!data.variants.length && data.colors.length <= 1 && data.sku === article));
      const apiHit = store?.url === c.url;
      const variant = apiHit && data.variants.find(v => v.sku === article && v.code);
      const officialCode = apiHit && (store.color || variant?.code || '');
      // Не подменять явно заданный размер, сторону крыла или цвет при ошибке в артикуле.
      if (apiHit) {
        const dimsOf = s => (s.match(/\d+/g) || []).join('-');
        const wingOf = s => dehy(s).toLowerCase().match(/\b([lr])\b/)?.[1];
        if ((side && dimsOf(side.base) && dimsOf(data.title) && dimsOf(side.base) !== dimsOf(data.title)) ||
            (directional && wingOf(directional.base) && wingOf(data.title) && wingOf(directional.base) !== wingOf(data.title)) ||
            (officialCode && code && officialCode !== code) ||
            (store.color && variant && store.color !== variant.code) ||
            (!officialCode && data.colors.length > 1) ||
            (officialCode && data.variants.some(v => v.code === officialCode) && !variant) ||
            (!data.variants.length && data.colors.length <= 1 && data.sku && data.sku !== article && !store.color)) {
          attempts.push({ u: short, r: 'артикул противоречит исполнению или цвет не определён' });
          continue;
        }
      }
      const articleLookup = q === article || (typeof q === 'object' && q.url === indexed && q.url !== direct && q.url !== uiUrl);
      if (!apiHit && articleLookup && !skuHit) {
        seen.delete(c.url);
        attempts.push({ u: short, r: 'артикул не подтверждён' });
        continue;
      }
      // У общей карточки в заголовке бывает цвет по умолчанию.
      const matchesBase = key => titleKey === key || (code && titleKey === key + normKey(code)) ||
        data.colors.some(c => titleKey === key + normKey(c.code));
      const uiMatch = uiUrl && matchesBase(wanted + 'UI');
      const exactBase = matchesBase(wanted) || (uiMatch && (preferUI || skuHit || !article));
      if (!apiHit && (side ? !exactBase : core && pageCore && pageCore !== core && pageKey.indexOf(core) !== 0)) {
        attempts.push({ u: short, r: 'другая модель: ' + data.title });
        continue;
      }
      const fields = Object.keys(data.specs).length + (data.dims ? 3 : 0) + data.mounts.length;
      attempts.push({ u: short, r: 'полей: ' + fields + ', цветов: ' + data.colors.length });
      if (fields < 2) continue;
      for (const v of data.variants) {
        if (/^\d{7}$/.test(v.sku) && v.code) cacheSet('article:' + v.sku, c.url);
      }
      data = selectVariant(data, officialCode || code, article);
      if (apiHit) {
        data.sku = store.sku;
        if (officialCode || (side && code && !data.colors.length))
          data.url = c.url + '?attribute_pa_color=' + encodeURIComponent(officialCode || code);
      } else if (side && code && !data.colors.length) {
        data.url = c.url + '?attribute_pa_color=' + encodeURIComponent(code);
        if (!skuHit) data.sku = '';
      }
      data.model = side ? side.base + (uiMatch ? ' u i' : '') : model || slug;
      return { found: true, data, url: data.url, title: data.title, attempts, model: model || slug };
    }
    if (seen.size >= MAX_CANDIDATES) break;
  }
  return { notFound: true, attempts, model: model || slug };
}

/* ============================================================
   7. СРАВНЕНИЕ
============================================================ */
const MAT_ALIASES = [
  [/артгранит|artgranit/g, 'artgranit'],
  [/арткерамик|artceramic/g, 'artceramic'],
  [/наткерамик|natceramic/g, 'natceramic'],
  [/нерж\.?\s*сталь|нержавейк[аи]|нержавеющ[а-я]*|inox|stainless/g, 'нержавеющая сталь'],
  [/латунь|brass/g, 'латунь'],
  [/силикон|silicone/g, 'силикон'],
  [/дерево|wood/g, 'дерево']
];
/* v1.2.1: БЕЗ cyrLookalikes — иначе латинские Artgranit/Artceramic превращались
   в кириллические двойники и алиас не срабатывал (ложное расхождение). */
function normMat(s) {
  let x = String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  MAT_ALIASES.forEach(([re, to]) => { x = x.replace(re, to); });
  x = x.replace(/[()]/g, ' ');
  return [...new Set(x.split(/\s+/).filter(Boolean))].join(' ');
}
function yearsOf(s) {
  const t = String(s || '');
  if (/пожизнен|lifetime/i.test(t)) return 'life';
  return num1(t);
}
function hpOf(s) {
  const t = String(s || '').replace(',', '.');
  const fr = t.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (fr) return Number(fr[1]) / Number(fr[2]);
  return num1(t);
}
function mountSetOf(s) {
  const t = normName(s);
  const set = new Set();
  if (/под столешниц|подстольн|undermount/.test(t)) set.add('under');
  if (/врезн|в уровень/.test(t)) set.add('vrez');
  if (/накладн/.test(t)) set.add('top');
  return set;
}
function colorMatch(ourColor, ourCode, off) {
  const colors = off.colors || [];
  if (!colors.length) return { status: 'only_ours', offText: 'на оф. сайте цвет не указан вариантами' };
  const ourN = normName(cleanColorName(ourColor));
  const byCode = ourCode ? colors.find(c => c.code.toLowerCase() === ourCode.toLowerCase()) : null;
  const byName = colors.find(c => {
    const n = normName(cleanColorName(c.name));
    const alias = normName(COLOR_CODES[c.code] || '');
    return n && (n === ourN || (alias && alias === ourN) || (ourN && (n.includes(ourN) || ourN.includes(n)) && Math.min(n.length, ourN.length) >= 4));
  });
  const offText = colors.map(c => (c.name || COLOR_CODES[c.code] || c.code) + ' [' + c.code + ']').join('; ');
  if (byCode && byName) return { status: 'ok', offText, note: 'совпал код и название цвета' };
  if (byCode) return { status: 'ok', offText, note: 'совпал код цвета [' + byCode.code + ']' };
  if (byName) return { status: 'ok', offText, note: 'совпало название цвета' };
  if (ourCode && !colors.some(c => c.code.toLowerCase() === ourCode.toLowerCase()))
    return { status: 'diff', offText, note: 'кода [' + ourCode + '] нет в вариантах оф. сайта' };
  return { status: 'diff', offText, note: 'цвет не найден среди вариантов оф. сайта' };
}
function compareOne(field, oursMap, off) {
  const oursVal = getByNames(oursMap, field.namesOurs);
  const specs = off && off.specs ? off.specs : {};
  let offVal = field.namesOff.length ? getByNames(specs, field.namesOff) : null;
  let offDisplay = offVal == null ? '' : String(offVal);
  let note = '';
  const kind = field.kind;

  if (kind === 'dim_w' && off && off.dims) { offVal = off.dims['ширина']; offDisplay = offVal != null ? offVal + ' мм' : ''; }
  if (kind === 'dim_l' && off && off.dims) {
    const isSink = getByNames(oursMap, ['Размер основных чаш, мм', 'Глубина основных чаш, мм']) != null;
    offVal = isSink ? off.dims['длина'] : off.dims['глубина'];
    offDisplay = offVal != null ? offVal + ' мм' + (isSink ? ' (длина)' : ' (глубина)') : '';
    note = isSink ? 'на оф. «длина» = наша «глубина»' : '';
  }
  if (kind === 'dim_depth' && off && off.dims) { offVal = off.dims['глубина']; offDisplay = offVal != null ? offVal + ' мм' : ''; }
  if (kind === 'bowl' && off) { offVal = off.bowl ? off.bowl.join(' x ') : null; offDisplay = offVal ? offVal + ' мм' : ''; }
  if (kind === 'cutout' && off) {
    const ms = (off.mounts || []).filter(m => m.cut);
    if (ms.length) { offVal = ms.map(m => m.cut === 'template' ? 'по шаблону' : m.cut.join(' x ')).join(' / '); offDisplay = offVal; }
  }
  if (kind === 'base' && off) {
    const bases = (off.mounts || []).map(m => m.base).filter(b => b != null);
    if (bases.length) { offVal = [...new Set(bases)].join(' / '); offDisplay = offVal + ' см'; }
  }
  if (kind === 'mount' && off) {
    const kinds = (off.mounts || []).map(m => m.kind);
    if (kinds.length) { offVal = kinds.map(k => k === 'under' ? 'под столешницу' : (k === 'vrez' ? 'врезная' : 'накладная')).join(', '); offDisplay = offVal; }
  }
  if (kind === 'color') {
    if (oursVal == null) return null;
    if (!off) return { id: field.id, name: field.namesOurs[0], ours: oursVal, off: '', offDisplay: '', status: 'only_ours', notes: [] };
    const code = off.colorCode ?? colorCodeOf(off.model || '');
    const r = colorMatch(oursVal, code, off);
    return { id: field.id, name: field.namesOurs[0], ours: oursVal, off: r.offText, offDisplay: r.offText, status: r.status, notes: r.note ? [r.note] : [] };
  }
  if (kind === 'sku') { offVal = off && off.sku ? off.sku : null; offDisplay = offVal || ''; }

  if (oursVal == null && offVal == null) return null;
  if (oursVal == null || offVal == null || offVal === '') {
    return { id: field.id, name: field.namesOurs[0], ours: oursVal, off: offVal, offDisplay, status: oursVal != null ? 'only_ours' : 'only_off', notes: note ? [note] : [] };
  }

  let status = 'diff';
  const a = String(oursVal), b = String(offVal);
  if (kind === 'num') {
    const na = num1(a), nb = num1(b);
    status = (na != null && nb != null && Math.abs(na - nb) < 0.051) ? 'ok' : 'diff';
  } else if (kind === 'dim_w' || kind === 'dim_l' || kind === 'dim_depth') {
    let na = num1(a), nb = num1(b);
    if (/,\s*см/.test(field.namesOurs[0]) && na != null) na = na * 10;
    status = (na != null && nb != null && Math.abs(na - nb) < 0.51) ? 'ok' : 'diff';
  } else if (kind === 'bowl' || kind === 'cutout') {
    /* v1.2.1: оф. может писать вырез в 3 числах (Ш х Д х Глубина) — глубину не сверяем;
       при нескольких типах монтажа сверяем по любому из них. */
    if (/шаблон|образец/i.test(a) && /шаблон|образец/i.test(b)) status = 'ok';
    else if (kind === 'cutout' && /шаблон|образец/i.test(b)) status = nums(a).length ? 'partial' : 'diff';
    else {
      const pa = nums(a).slice(0, 2);
      const cuts = (kind === 'cutout' && off && (off.mounts || []).length)
        ? off.mounts.map(m => m.cut).filter(c => Array.isArray(c))
        : [];
      if (cuts.length) {
        status = cuts.some(c => setEq(pa, c.slice(0, 2), 0.51)) ? 'ok' : 'diff';
        if (cuts.some(c => c.length > 2)) note = 'глубина (3-е число) на оф. не учитывается';
        if (cuts.length > 1) note = 'на оф. несколько типов монтажа — сверено по любому из них';
      } else {
        const pb = nums(b);
        if (pb.length > 2) note = 'глубина (3-е число) на оф. не учитывается';
        status = setEq(pa, pb.slice(0, 2), 0.51) ? 'ok' : 'diff';
      }
    }
  } else if (kind === 'base') {
    status = setEq(nums(a), nums(b), 0.01) ? 'ok' : 'diff';
  } else if (kind === 'mount') {
    const sa = mountSetOf(a);
    const sb = new Set((off.mounts || []).map(m => m.kind));
    status = (sa.size && sb.size && [...sa].every(x => sb.has(x)) && sa.size === sb.size) ? 'ok' : ([...sa].some(x => sb.has(x)) ? 'partial' : 'diff');
  } else if (kind === 'years') {
    const ya = yearsOf(a), yb = yearsOf(b);
    status = (ya != null && ya === yb) ? 'ok' : 'diff';
  } else if (kind === 'hp') {
    const ha = hpOf(a), hb = hpOf(b);
    status = (ha != null && hb != null && Math.abs(ha - hb) < 0.01) ? 'ok' : 'diff';
  } else if (kind === 'volt') {
    const pa = nums(a), pb = nums(b);
    if (pa.length && pb.length) {
      if (setEq(pa, pb, 0.01)) status = 'ok';
      else if (pb.length === 1 && pa.length === 2 && pb[0] >= Math.min(...pa) && pb[0] <= Math.max(...pa)) { status = 'ok'; note = 'оф. указал одно значение из диапазона'; }
      else if (pa.length === 1 && pb.length === 2 && pa[0] >= Math.min(...pb) && pa[0] <= Math.max(...pb)) { status = 'ok'; note = 'наше значение внутри диапазона оф.'; }
    }
  } else if (kind === 'ml') {
    status = (num1(a) != null && num1(a) === num1(b)) ? 'ok' : 'diff';
  } else if (kind === 'cart_d') {
    const na = num1(a), nb = num1(b);
    status = (na != null && nb != null && na === nb) ? 'ok' : 'diff';
    note = 'оф.: ' + b;
  } else if (kind === 'material') {
    const ma = normMat(a), mb = normMat(b);
    status = (ma && mb && (ma === mb || ma.includes(mb) || mb.includes(ma))) ? 'ok' : 'diff';
  } else if (kind === 'yesno') {
    status = ((isYes(a) && isYes(b)) || (isNo(a) && isNo(b))) ? 'ok' : 'diff';
  } else if (kind === 'presence') {
    status = (isNo(a) === isNo(b)) ? 'ok' : 'diff';
    note = 'оф.: ' + b;
  } else if (kind.indexOf('compl:') === 0) {
    const kw = kind.slice(6);
    const has = normName(b).indexOf(kw) >= 0;
    status = (isYes(a) === has) ? 'ok' : 'diff';
    offDisplay = has ? 'есть в комплектации оф.' : 'нет в комплектации оф.';
    note = 'оф. комплектация: ' + b;
  } else if (kind.indexOf('contains:') === 0) {
    const kw = kind.slice(9);
    status = normName(b).indexOf(kw) >= 0 ? (isNo(a) ? 'diff' : 'ok') : (isNo(a) ? 'ok' : 'diff');
  } else if (kind === 'sku') {
    status = normKey(a) === normKey(b) ? 'ok' : 'diff';
  } else {
    const na = normName(a), nb = normName(b);
    if (na === nb || na.replace(/\s/g, '') === nb.replace(/\s/g, '')) status = 'ok';
    else if ((na.indexOf(nb) >= 0 || nb.indexOf(na) >= 0) && Math.min(na.length, nb.length) >= 3) status = 'ok';
    else {
      const fa = num1(na), fb = num1(nb);
      status = (fa != null && fb != null && Math.abs(fa - fb) < 0.051 && na.length < 20 && nb.length < 20) ? 'ok' : 'diff';
    }
  }
  return { id: field.id, name: field.namesOurs[0], ours: oursVal, off: offVal, offDisplay: offDisplay || String(offVal), status, notes: note ? [note] : [] };
}
function compareSpecs(oursMap, sources, isSet) {
  const rows = [];
  const seen = new Set();
  SPEC_FIELDS.forEach(field => {
    if (seen.has(field.id)) return;
    if (isSet && field.id === 'f_material') return;
    seen.add(field.id);
    let src = sources[0] || null;
    if (isSet && field.grp === 'faucet' && sources[1]) src = sources[1];
    const offData = src && src.found ? src.data : null;
    const rec = compareOne(field, oursMap, offData);
    if (rec) {
      if (isSet) rec.src = field.grp === 'faucet' ? 'смеситель' : (field.grp === 'sink' ? 'мойка' : '');
      rows.push(rec);
    }
  });
  return rows;
}

/* ============================================================
   8. UI
============================================================ */
GM_addStyle(`
#omk-root{position:fixed;right:16px;bottom:16px;z-index:2147483646;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif}
#omk-toggle{display:flex;align-items:center;gap:8px;background:#1c1917;color:#f5f0eb;border:1px solid #44403c;border-radius:999px;padding:9px 16px;cursor:pointer;font-size:12px;font-weight:700;letter-spacing:.02em;box-shadow:0 6px 20px rgba(0,0,0,.35);transition:transform .15s ease}
#omk-toggle:hover{transform:translateY(-2px)}
#omk-toggle .omk-dot{width:8px;height:8px;border-radius:50%;background:#a8a29e}
#omk-toggle.ok .omk-dot{background:#22c55e}#omk-toggle.diff .omk-dot{background:#e34234}
#omk-toggle.partial .omk-dot{background:#f59e0b}#omk-toggle.wait .omk-dot{background:#f59e0b;animation:omk-pulse 1s infinite}
@keyframes omk-pulse{50%{opacity:.3}}
#omk-panel{display:none;position:fixed;right:12px;bottom:60px;width:min(520px,calc(100vw - 16px));max-height:min(70vh,600px);overflow:auto;background:#1c1917;color:#e7e5e4;border:1px solid #44403c;border-radius:16px;box-shadow:0 24px 60px rgba(0,0,0,.5)}
#omk-panel.open{display:block}
#omk-panel header{position:sticky;top:0;z-index:3;background:#292524;border-bottom:1px solid #44403c;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px}
#omk-panel header b{font-size:13px;color:#fafaf9}
#omk-panel header .omk-ver{font-size:10px;color:#a8a29e;margin-left:6px;font-weight:400}
#omk-panel header button{background:#1c1917;color:#e7e5e4;border:1px solid #57534e;border-radius:8px;padding:5px 10px;cursor:pointer;font-size:11px;font-weight:600}
#omk-panel header button:hover{border-color:#e34234;color:#fca5a5}
#omk-panel header button.omk-run{background:#e34234;border-color:#e34234;color:#fff}
#omk-panel header button.omk-run:hover{background:#c73a2e}
.omk-body{padding:12px 14px;display:flex;flex-direction:column;gap:12px}
.omk-meta{font-size:11px;color:#a8a29e;line-height:1.5}
.omk-meta b{color:#fafaf9}
.omk-meta a{color:#fca5a5}
.omk-chips{display:flex;flex-wrap:wrap;gap:6px}
.omk-chip{font-size:10px;font-weight:700;padding:3px 9px;border-radius:999px;background:#292524;border:1px solid #44403c;color:#d6d3d1}
.omk-chip.diff{background:rgba(227,66,52,.15);border-color:#e34234;color:#fca5a5}
.omk-chip.ok{background:rgba(34,197,94,.12);border-color:#22c55e;color:#86efac}
.omk-chip.partial{background:rgba(245,158,11,.12);border-color:#f59e0b;color:#fcd34d}
.omk-progress{height:3px;background:#292524;border-radius:2px;overflow:hidden}
.omk-progress i{display:block;height:100%;width:40%;background:#e34234;border-radius:2px;animation:omk-slide 1.1s infinite ease-in-out}
@keyframes omk-slide{0%{transform:translateX(-100%)}100%{transform:translateX(320%)}}
.omk-src{border:1px solid #44403c;border-radius:12px;overflow:hidden}
.omk-src-head{background:#292524;padding:8px 12px;font-size:11px;font-weight:700;color:#fafaf9;display:flex;justify-content:space-between;gap:8px;align-items:center}
.omk-src-head a{color:#fca5a5;font-weight:400;font-size:10px}
.omk-table{width:100%;border-collapse:collapse;font-size:11px}
.omk-table th{background:#292524;color:#a8a29e;text-align:left;padding:6px 10px;font-size:10px;text-transform:uppercase;letter-spacing:.05em}
.omk-table td{padding:6px 10px;border-top:1px solid #292524;vertical-align:top;color:#e7e5e4;white-space:pre-line}
.omk-table tr.diff td{background:rgba(227,66,52,.08)}
.omk-table tr.partial td{background:rgba(245,158,11,.07)}
.omk-table td.omk-f{color:#fafaf9;font-weight:600}
.omk-showbtn{background:#1c1917;border:1px solid #57534e;color:#fca5a5;border-radius:8px;padding:2px 8px;cursor:pointer;font-size:11px}
.omk-showbtn:hover{border-color:#e34234}
.omk-empty{padding:14px;text-align:center;color:#86efac;font-size:12px}
.omk-warn{background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.4);border-radius:10px;padding:10px 12px;font-size:11px;color:#fcd34d;line-height:1.5}
.omk-btn{display:inline-flex;align-items:center;gap:6px;background:#e34234;color:#fff;border:0;border-radius:10px;padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer;text-decoration:none}
.omk-btn:hover{background:#c73a2e}
.omk-btn.sec{background:#292524;border:1px solid #57534e;color:#e7e5e4}
.omk-btn.sec:hover{border-color:#e34234;color:#fca5a5}
.omk-actions{display:flex;gap:8px;flex-wrap:wrap}
details.omk-debug{font-size:10px;color:#a8a29e}
details.omk-debug summary{cursor:pointer;color:#fca5a5;font-size:11px}
details.omk-debug div{padding:6px 0 0 8px;white-space:pre-line;font-family:ui-monospace,Consolas,monospace}
.omk-pop{position:absolute;z-index:2147483647;width:min(380px,calc(100vw - 24px));background:#292524;border:1px solid #57534e;border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.5);padding:12px;font-size:12px;color:#e7e5e4}
.omk-pop b{color:#fafaf9}
.omk-pop .omk-val{margin:6px 0;padding:8px;background:#1c1917;border-radius:8px;white-space:pre-line;border-left:3px solid #e34234}
.omk-pop .omk-note{color:#a8a29e;font-size:11px;margin-top:4px;white-space:pre-line}
.omk-pop .omk-pop-actions{display:flex;gap:6px;margin-top:10px}
.omk-pop button{font-size:11px;padding:5px 10px;border-radius:8px;border:1px solid #57534e;background:#e34234;color:#fff;cursor:pointer;font-weight:600}
.omk-pop button.sec{background:#1c1917;color:#e7e5e4}
/* инлайн-чип на странице: один аккуратный элемент вместо эмодзи+кнопки */
.omk-chip{display:inline-flex;align-items:center;gap:4px;margin-left:8px;padding:1px 8px;border-radius:999px;font-size:10px;font-weight:700;line-height:1.7;cursor:pointer;border:1px solid;vertical-align:middle;background:#fff;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif}
.omk-chip svg{width:11px;height:11px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}
.omk-chip:hover{filter:brightness(.96)}
.omk-st-ok{color:#15803d;border-color:#bbf7d0;background:#f0fdf4}
.omk-st-diff{color:#b91c1c;border-color:#fecaca;background:#fef2f2}
.omk-st-partial{color:#b45309;border-color:#fde68a;background:#fffbeb}
/* мягкая подсветка значения в карточке */
.omk-row-ok .characteristics__property,.omk-row-ok .spec-value,.omk-row-ok dd{background:rgba(21,128,61,.05)!important;box-shadow:inset 3px 0 0 #22c55e}
.omk-row-diff .characteristics__property,.omk-row-diff .spec-value,.omk-row-diff dd{background:rgba(185,28,28,.05)!important;box-shadow:inset 3px 0 0 #ef4444}
.omk-row-partial .characteristics__property,.omk-row-partial .spec-value,.omk-row-partial dd{background:rgba(180,83,9,.05)!important;box-shadow:inset 3px 0 0 #f59e0b}
.omk-cell-ok{background:rgba(21,128,61,.05)!important;box-shadow:inset 3px 0 0 #22c55e}
.omk-cell-diff{background:rgba(185,28,28,.05)!important;box-shadow:inset 3px 0 0 #ef4444}
.omk-cell-partial{background:rgba(180,83,9,.05)!important;box-shadow:inset 3px 0 0 #f59e0b}
/* сравнение: снимаем подсветку со строки/блока — красим только ячейки значений */
.compare-table-block__row.omk-cell-ok,.compare-table-block__row.omk-cell-diff,.compare-table-block__row.omk-cell-partial{background:none!important;box-shadow:none!important}
.compare-table-block__cell.omk-cell-ok{background:rgba(21,128,61,.06)!important;box-shadow:inset 3px 0 0 #22c55e}
.compare-table-block__cell.omk-cell-diff{background:rgba(185,28,28,.06)!important;box-shadow:inset 3px 0 0 #ef4444}
.compare-table-block__cell.omk-cell-partial{background:rgba(180,83,9,.06)!important;box-shadow:inset 3px 0 0 #f59e0b}
.compare-table-block__cell .omk-chip{margin:6px 0 0 0}
`);

const CHIP_SVG = {
  ok: '<svg viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>',
  diff: '<svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
  partial: '<svg viewBox="0 0 24 24"><path d="M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/></svg>'
};
function makeChip(rec) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'omk-chip omk-st-' + rec.status;
  b.innerHTML = (CHIP_SVG[rec.status] || CHIP_SVG.diff) + '<span>оф.</span>';
  b.title = statusTitle(rec.status);
  b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); showPop(b, rec); };
  return b;
}

let lastReport = null;
let panelPops = [];

function ensureUI() {
  if (document.getElementById('omk-root')) return;
  const root = document.createElement('div');
  root.id = 'omk-root';
  root.innerHTML =
    '<button type="button" id="omk-toggle"><span class="omk-dot"></span><span id="omk-toggle-text">Сверка Omoikiri v' + SCRIPT_VERSION + '</span></button>' +
    '<div id="omk-panel"><header><b>moikishop ↔ omoikiri.ru<span class="omk-ver">v' + SCRIPT_VERSION + '</span></b>' +
    '<span><button type="button" class="omk-run" id="omk-run">Запустить</button> <button type="button" id="omk-close">Закрыть</button></span></header>' +
    '<div class="omk-body" id="omk-body"><div class="omk-meta">Нажмите «Запустить» — скрипт найдёт товар на omoikiri.ru и сверит характеристики.</div></div></div>';
  document.body.appendChild(root);
  document.getElementById('omk-toggle').onclick = () => document.getElementById('omk-panel').classList.toggle('open');
  document.getElementById('omk-close').onclick = () => document.getElementById('omk-panel').classList.remove('open');
  document.getElementById('omk-run').onclick = () => runNow();
}
function setBody(html) { const el = document.getElementById('omk-body'); if (el) el.innerHTML = html; }
function setToggle(cls, text) {
  const t = document.getElementById('omk-toggle');
  if (!t) return;
  t.className = cls || '';
  document.getElementById('omk-toggle-text').textContent = text;
}
function closePop() { document.querySelectorAll('.omk-pop').forEach(n => n.remove()); }
function showPop(anchor, rec) {
  closePop();
  const pop = document.createElement('div');
  pop.className = 'omk-pop';
  pop.innerHTML = '<b>' + escapeHtml(rec.name) + '</b>' +
    (rec.src ? ' <span style="color:#a8a29e;font-size:10px">(' + escapeHtml(rec.src) + ')</span>' : '') +
    '<div style="margin-top:6px;color:#a8a29e;font-size:11px">У нас:</div><div class="omk-val">' + escapeHtml(rec.ours == null ? '—' : rec.ours) + '</div>' +
    '<div style="color:#a8a29e;font-size:11px">На оф. сайте:</div><div class="omk-val">' + escapeHtml(rec.offDisplay || rec.off || '—') + '</div>' +
    (rec.notes || []).map(n => '<div class="omk-note">' + escapeHtml(n) + '</div>').join('') +
    '<div class="omk-pop-actions"><button type="button" class="omk-copy">Копировать оф.</button><button type="button" class="sec omk-pop-close">Закрыть</button></div>';
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(innerWidth - 400, Math.max(8, r.left + scrollX)) + 'px';
  pop.style.top = (r.bottom + scrollY + 6) + 'px';
  pop.querySelector('.omk-copy').onclick = () => { copyText(String(rec.offDisplay || rec.off || '')); pop.querySelector('.omk-copy').textContent = 'Скопировано ✓'; };
  pop.querySelector('.omk-pop-close').onclick = closePop;
}
document.addEventListener('click', e => { if (!e.target.closest('.omk-pop, .omk-chip, .omk-showbtn')) closePop(); });
window.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });

function statusTitle(s) { return s === 'diff' ? 'Расхождение' : (s === 'ok' ? 'Совпадает' : (s === 'partial' ? 'Частичное совпадение' : 'Только с одной стороны')); }
function statusLabel(s) { return ({ ok: 'совпало', diff: 'расхождение', partial: 'частично', only_ours: 'только у нас', only_off: 'только оф.' })[s] || s; }
function statusIcon(s) { return s === 'diff' ? '❌' : (s === 'ok' ? '✔️' : (s === 'partial' ? '⚠️' : '❕')); }

function renderSourceBlock(label, official, rows) {
  const diffs = rows.filter(r => r.status === 'diff');
  const partials = rows.filter(r => r.status === 'partial');
  const ok = rows.filter(r => r.status === 'ok').length;
  const only = rows.filter(r => r.status === 'only_ours' || r.status === 'only_off').length;
  let head = '<div class="omk-src-head"><span>' + escapeHtml(label) + '</span>';
  if (official && official.found) head += '<a href="' + escapeHtml(official.url) + '" target="_blank" rel="noopener">открыть оф. ↗</a>';
  head += '</div>';
  if (!official || official.notFound) {
    const dbg = (official && official.attempts || []).map(a => '🔗 ' + escapeHtml(a.u) + '\n➡️ ' + escapeHtml(a.r)).join('\n\n');
    const q = official && official.model ? official.model : '';
    return '<div class="omk-src">' + head +
      '<div class="omk-body"><div class="omk-warn">⚠ Не удалось найти карточку на omoikiri.ru автоматически.</div>' +
      (dbg ? '<details class="omk-debug" open><summary>Журнал попыток</summary><div>' + dbg + '</div></details>' : '') +
      '<div class="omk-actions"><a class="omk-btn sec" target="_blank" rel="noopener" href="' + OFF_ORIGIN + '/?s=' + encodeURIComponent(dehy(stripColorSuffix(q))) + '&post_type=product">🔎 Искать «' + escapeHtml(q) + '» вручную</a></div></div></div>';
  }
  const problems = diffs.concat(partials);
  const trs = problems.map(r => {
    const idx = panelPops.length;
    panelPops.push({ rec: r });
    return '<tr class="' + r.status + '"><td class="omk-f">' + escapeHtml(r.name) + '</td><td>' + escapeHtml(r.ours == null ? '—' : r.ours) + '</td><td>' + escapeHtml(r.offDisplay || r.off || '—') + '</td>' +
      '<td><button type="button" class="omk-showbtn" data-pop="' + idx + '">' + statusIcon(r.status) + '</button></td></tr>';
  }).join('');
  return '<div class="omk-src">' + head +
    '<div class="omk-body"><div class="omk-chips">' +
    '<span class="omk-chip diff">расхожд.: ' + diffs.length + '</span>' +
    '<span class="omk-chip partial">частично: ' + partials.length + '</span>' +
    '<span class="omk-chip ok">совпало: ' + ok + '</span>' +
    '<span class="omk-chip">односторонние: ' + only + '</span></div></div>' +
    (problems.length
      ? '<table class="omk-table"><thead><tr><th>Поле</th><th>У нас</th><th>Оф.</th><th></th></tr></thead><tbody>' + trs + '</tbody></table>'
      : '<div class="omk-empty">Расхождений не найдено ✔️</div>') +
    '</div>';
}
function bindPops() {
  document.querySelectorAll('#omk-body .omk-showbtn[data-pop]').forEach(b => {
    b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); const p = panelPops[+b.getAttribute('data-pop')]; if (p) showPop(b, p.rec); };
  });
}

/* ============================================================
   9. ПОДСВЕТКА КАРТОЧКИ
============================================================ */
function highlightProduct(rows) {
  document.querySelectorAll(OUR_ROW_SEL).forEach(row => {
    row.classList.remove('omk-row-ok', 'omk-row-diff', 'omk-row-partial');
    row.querySelectorAll('.omk-chip,.omk-status,.omk-inline-btn').forEach(n => n.remove());
    const nameEl = row.querySelector(OUR_NAME_SEL);
    if (!nameEl) return;
    const name = textOf(nameEl).replace(/:$/, '');
    const field = findFieldByName(name);
    const rec = rows.find(r => (field && r.id === field.id) || normName(r.name) === normName(name));
    if (!rec || rec.status === 'only_ours' || rec.status === 'only_off') return;
    row.classList.add(rec.status === 'diff' ? 'omk-row-diff' : (rec.status === 'partial' ? 'omk-row-partial' : 'omk-row-ok'));
    nameEl.appendChild(makeChip(rec));
  });
}

/* ============================================================
   10. CSV
============================================================ */
function csvEsc(v) { return '"' + String(v == null ? '' : v).replace(/\r\n|\r|\n/g, ' / ').replace(/"/g, '""') + '"'; }
function buildCsv(entries) {
  const head = ['URL', 'Модель', 'Название товара', 'Источник', 'Поле', 'У нас', 'Оф. сайт', 'Статус', 'Заметки'];
  const lines = [head.map(csvEsc).join(';')];
  entries.forEach(e => lines.push([e.url, e.model, e.title, e.rec.src || '', e.rec.name, e.rec.ours, e.rec.offDisplay || e.rec.off, statusLabel(e.rec.status), (e.rec.notes || []).join(' | ')].map(csvEsc).join(';')));
  return lines.join('\r\n');
}
function downloadCsv(text, filename) {
  const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function safeFn(s) { return String(s || 'report').replace(/[^\wА-Яа-я\-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'report'; }

/* ============================================================
   11. ЗАПУСК: КАРТОЧКА
============================================================ */
async function runProduct() {
  const title = textOf(document.querySelector('h1')) || document.title;
  const ours = parseOursDocument(document);
  const isSet = /\/complects\//.test(location.pathname) || /^комплект/i.test(title);
  let models = modelsFromTitle(title);
  const slug = modelFromSlug(location.pathname);
  if (!isSet && uiSink(slug) && !models.some(uiSink)) models = [slug];
  if (!models.length && slug) models = isSet ? splitSetSlug(slug) : [slug];
  if (isSet && models.length === 1 && slug) {
    const parts = splitSetSlug(slug);
    if (parts.length === 2) models = parts;
  }
  panelPops = [];
  setToggle('wait', 'Сверка: ищу…');
  setBody('<div class="omk-meta">Модель: <b>' + escapeHtml(models.join(' + ') || 'не определена') + '</b>' + (isSet ? ' · комплект' : '') + '</div>' +
    '<div class="omk-progress"><i></i></div><div class="omk-meta" id="omk-step">Поиск на omoikiri.ru…</div>' +
    (Object.keys(ours).length < 3 ? '<div class="omk-warn">⚠ Мало характеристик распознано на странице (' + Object.keys(ours).length + '). Если блок не подсветился — пришлите HTML карточки, добавлю селекторы.</div>' : ''));
  const step = msg => { const el = document.getElementById('omk-step'); if (el) el.textContent = msg; };
  const sources = [];
  const slugs = isSet && slug ? splitSetSlug(slug) : [slug];
  for (let i = 0; i < Math.max(models.length, 1); i++) {
    const m = models[i] || '';
    let off;
    try {
      off = await Promise.race([
        loadOfficial(m, slugs[i] || '', step, articleOf(ours, isSet, i)),
        new Promise(res => setTimeout(() => res({ notFound: true, attempts: [{ u: 'timeout', r: 'Превышено время ожидания' }], model: m }), OVERALL_TIMEOUT))
      ]);
    } catch (e) { off = { notFound: true, attempts: [{ u: 'error', r: String(e) }], model: m }; }
    sources.push(off);
  }
  const rows = compareSpecs(ours, sources, isSet);
  highlightProduct(rows);
  lastReport = { type: 'product', title, model: models.join(' + '), url: location.href, rows };
  const blocks = sources.map((s, i) => renderSourceBlock(isSet ? (i === 0 ? 'Мойка / основной товар' : 'Смеситель') : 'Официальный сайт', s, rows.filter(r => !isSet || (i === 0 ? r.src !== 'смеситель' : r.src === 'смеситель'))));
  const d = rows.filter(r => r.status === 'diff').length;
  const p = rows.filter(r => r.status === 'partial').length;
  const nf = sources.filter(s => s.notFound).length;
  setBody(
    '<div class="omk-meta"><b>' + escapeHtml(title) + '</b></div>' +
    '<div class="omk-meta">Модель: <b>' + escapeHtml(models.join(' + ') || '—') + '</b> · полей у нас: ' + Object.keys(ours).length + '</div>' +
    blocks.join('') +
    '<div class="omk-actions"><button type="button" class="omk-btn" data-act="csv-product">⬇ Скачать отчёт CSV</button></div>'
  );
  bindPops();
  setToggle(nf ? 'wait' : (d ? 'diff' : (p ? 'partial' : 'ok')),
    nf ? 'Сверка: не найдено' : (d || p ? 'Сверка: ' + [d ? d + ' расхожд.' : '', p ? p + ' частич.' : ''].filter(Boolean).join(', ') : 'Сверка: совпало'));
  document.getElementById('omk-panel').classList.add('open');
}

/* ============================================================
   12. ЗАПУСК: /compare/  (точные селекторы шаблона moikishop)
============================================================ */
const CMP_CARD = '.comparison-card.comparison__items-card, .comparison-card, .js-item';
const CMP_ROW  = '.compare-table-block__row.js-compare-row, .compare-table-block__row, .js-compare-row';
const CMP_NAME = '.js-compare-cell-title, .compare-table-block__cell--title';
const CMP_VAL  = '.js-compare-cell:not(.js-compare-cell-title), .compare-table-block__cell:not(.compare-table-block__cell--title)';

function parseCompare() {
  /* товары — из карточек слайдера; модель из URL (в заголовках сравнения нет латинской модели) */
  const seen = new Set();
  const products = [];
  document.querySelectorAll(CMP_CARD).forEach(card => {
    const a = card.querySelector('a.card-type-and-title[href]') || card.querySelector('a[href*="/catalog/"]');
    if (!a) return;
    const href = (a.href || '').split('?')[0];
    if (!/\.html$/i.test(href) || seen.has(href)) return;
    seen.add(href);
    const titleEl = card.querySelector('.card-type-and-title__title');
    const title = String((titleEl && titleEl.textContent) || a.getAttribute('title') || a.textContent || '').replace(/\s+/g, ' ').trim();
    let slug = '';
    try { slug = modelFromSlug(new URL(href, location.origin).pathname); } catch (e) {}
    const isSet = /\/complects\//.test(href);
    const uiTitle = !isSet && modelsFromTitle(title).find(uiSink);
    const models = uiTitle ? [uiTitle] : slug ? (isSet ? splitSetSlug(slug) : [slug]) : modelsFromTitle(title);
    products.push({ href, title, slug, isSet, model: models[0] || '', models, specs: {} });
  });
  const N = products.length;
  if (!N) return { products: [], rows: [] };

  /* строки: название + N ячеек значений (значения лежат внутри swiper-wrapper) */
  const rows = [];
  document.querySelectorAll(CMP_ROW).forEach(row => {
    const nameEl = row.querySelector(CMP_NAME);
    if (!nameEl) return;
    const name = textOf(nameEl).replace(/:$/, '').trim();
    const field = findFieldByName(name);
    if (!field) return;
    const cells = [...row.querySelectorAll(CMP_VAL)].slice(0, N);
    if (cells.length < N) return;
    cells.forEach((c, i) => {
      const v = cellValue(c);
      if (products[i].specs[field.namesOurs[0]] == null) products[i].specs[field.namesOurs[0]] = v;
    });
    rows.push({ name, field, cells, row });
  });
  return { products, rows };
}

/* подсветка ОДНОЙ ячейки значения (не строки!) */
function decorateCell(cell, rec) {
  cell.querySelectorAll('.omk-chip,.omk-status,.omk-inline-btn').forEach(n => n.remove());
  cell.classList.remove('omk-cell-ok', 'omk-cell-diff', 'omk-cell-partial');
  cell.classList.add(rec.status === 'diff' ? 'omk-cell-diff' : (rec.status === 'partial' ? 'omk-cell-partial' : 'omk-cell-ok'));
  cell.appendChild(makeChip(rec));
}
function clearCompareMarks() {
  document.querySelectorAll(CMP_ROW).forEach(r => {
    r.classList.remove('omk-cell-ok', 'omk-cell-diff', 'omk-cell-partial');
    r.querySelectorAll(':scope > .omk-chip').forEach(n => n.remove());
  });
  document.querySelectorAll(CMP_VAL).forEach(c => {
    c.classList.remove('omk-cell-ok', 'omk-cell-diff', 'omk-cell-partial');
    c.querySelectorAll('.omk-chip,.omk-status,.omk-inline-btn').forEach(n => n.remove());
  });
}

async function runCompare() {
  setToggle('wait', 'Сверка: сравнение…');
  setBody('<div class="omk-meta">Читаю товары со страницы сравнения…</div><div class="omk-progress"><i></i></div>');
  let parsed = { products: [], rows: [] };
  for (let i = 0; i < 12; i++) { parsed = parseCompare(); if (parsed.products.length) break; await sleep(700); }
  const items = parsed.products;
  if (!items.length) { setBody('<div class="omk-warn">Товары для сравнения не найдены. Пришлите HTML страницы сравнения — добавлю селекторы.</div>'); setToggle('', 'Сверка Omoikiri'); return; }
  clearCompareMarks();
  const blocks = [];
  const packs = [];
  const all = [];
  let anyDiff = 0, anyPartial = 0, nf = 0;
  panelPops = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    setBody('<div class="omk-meta">Проверка ' + (i + 1) + '/' + items.length + ': <b>' + escapeHtml(it.model || it.title) + '</b>…</div><div class="omk-progress"><i></i></div>');
    const models = it.models && it.models.length ? it.models : [it.model];
    const slugs = it.isSet && it.slug ? splitSetSlug(it.slug) : [it.slug];
    const sources = [];
    for (let j = 0; j < Math.max(models.length, 1); j++) {
      let off;
      try { off = await loadOfficial(models[j] || '', slugs[j] || '', null, articleOf(it.specs, it.isSet, j)); }
      catch (e) { off = { notFound: true, attempts: [], model: models[j] }; }
      sources.push(off);
      if (off.notFound) nf++;
    }
    const rows = compareSpecs(it.specs || {}, sources, it.isSet);
    anyDiff += rows.filter(r => r.status === 'diff').length;
    anyPartial += rows.filter(r => r.status === 'partial').length;
    packs.push({ rows });
    all.push({ title: it.title, model: models.join(' + '), href: it.href, rows });
    blocks.push('<div class="omk-meta" style="margin-top:4px" data-ptn-model><b>' + escapeHtml(it.title) + '</b></div>' +
      sources.map((s, k) => renderSourceBlock(it.isSet ? (k === 0 ? 'Мойка' : 'Смеситель') : 'Оф. сайт', s, rows.filter(r => !it.isSet || (k === 0 ? r.src !== 'смеситель' : r.src === 'смеситель')))).join(''));
  }
  /* подсветка КАЖДОЙ ячейки значения своим статусом */
  parsed.rows.forEach(pr => {
    pr.cells.forEach((cell, i) => {
      const pack = packs[i];
      if (!pack) return;
      const rec = pack.rows.find(r => r.id === pr.field.id);
      if (!rec || rec.status === 'only_ours' || rec.status === 'only_off') return;
      decorateCell(cell, rec);
    });
  });
  lastReport = { type: 'compare', items: all };
  setBody(blocks.join('') + '<div class="omk-actions"><button type="button" class="omk-btn" data-act="csv-compare">⬇ Общий отчёт CSV</button></div>');
  bindPops();
  setToggle(anyDiff ? 'diff' : (anyPartial ? 'partial' : (nf ? 'wait' : 'ok')),
    [anyDiff ? anyDiff + ' расхожд.' : '', anyPartial ? anyPartial + ' частич.' : '', nf ? nf + ' не найдено' : ''].filter(Boolean).join(', ') || 'Сверка: совпало');
  document.getElementById('omk-panel').classList.add('open');
}

async function runNow() {
  document.getElementById('omk-panel').classList.add('open');
  if (location.pathname.includes('/compare/')) await runCompare();
  else await runProduct();
}

/* ============================================================
   13. CSV-КНОПКИ + INIT
============================================================ */
function bindActions() {
  document.getElementById('omk-body').addEventListener('click', e => {
    const btn = e.target.closest('[data-act]');
    if (!btn || !lastReport) return;
    if (btn.getAttribute('data-act') === 'csv-product') {
      const entries = lastReport.rows.map(r => ({ url: lastReport.url, model: lastReport.model, title: lastReport.title, rec: r }));
      downloadCsv(buildCsv(entries), 'omoikiri-spec-' + safeFn(lastReport.model || lastReport.title) + '.csv');
      btn.textContent = '✓ Скачано'; setTimeout(() => { btn.textContent = '⬇ Скачать отчёт CSV'; }, 2000);
    } else if (btn.getAttribute('data-act') === 'csv-compare') {
      const entries = [];
      lastReport.items.forEach(it => (it.rows || []).forEach(r => entries.push({ url: it.href || location.href, model: it.model, title: it.title, rec: r })));
      downloadCsv(buildCsv(entries), 'omoikiri-compare-' + new Date().toISOString().slice(0, 10) + '.csv');
      btn.textContent = '✓ Скачано'; setTimeout(() => { btn.textContent = '⬇ Общий отчёт CSV'; }, 2000);
    }
  });
}
function init() {
  if (!location.hostname.includes('moikishop.ru')) return;
  const isCard = /\/catalog\/.+\.html$/i.test(location.pathname);
  const isCompare = location.pathname.includes('/compare/');
  if (!isCard && !isCompare) return;
  ensureUI();
  bindActions();
  try { GM_registerMenuCommand('Сверить с omoikiri.ru', runNow); } catch (e) {}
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
   const css=make('style','ptn-style',`#omk-panel[data-ptn],.ptn-restore{--a:#946321;--t:#f5f7fa;--p:#202830}
#omk-panel[data-ptn]{box-sizing:border-box!important;overflow:hidden!important;border-radius:17px!important;border:1px solid #82909c55!important;box-shadow:0 18px 62px #0005!important;flex-direction:column!important;font-family:system-ui,Arial,sans-serif!important;max-height:min(86dvh,900px)!important;width:min(790px,calc(100vw - 24px))!important;right:12px!important;}
#omk-panel[data-ptn].open,#omk-panel[data-ptn]#gcv-panel:not(.gcv-collapsed){display:flex!important}
#omk-panel[data-ptn].gcv-collapsed{width:auto!important;max-width:96vw!important}
#omk-panel[data-ptn].gcv-collapsed .ptn-bar,#omk-panel[data-ptn].ptn-down,#omk-panel[data-ptn] .ptn-hidden,#omk-panel[data-ptn] .ptn-bar [hidden]{display:none!important}
#omk-panel[data-ptn]>:first-child{flex:none!important;display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#272523!important;border-bottom:3px solid #946321!important;padding:13px 15px!important;color:white!important}
#omk-panel[data-ptn]>:first-child :is(b,.logo,.gcv-title,strong,#ms3-summary-counts){color:white!important}
#omk-panel[data-ptn]>:first-child .logo,#omk-panel[data-ptn] :is(.gcv-run,#kb-run,#kd-run,.omk-run,#run){background:#946321!important;color:white!important;border:none!important;border-radius:9px!important}
#omk-panel[data-ptn] .ptn-scroll{min-height:0;overflow:auto!important;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#946321 transparent;overflow-wrap:anywhere}
#omk-panel[data-ptn] .ptn-bar{display:flex;flex-direction:column;flex:none;gap:8px;background:var(--p);padding:10px 12px;color:var(--t);border-bottom:1px solid #8797a538}
#omk-panel[data-ptn] .ptn-line,#omk-panel[data-ptn] .ptn-links{display:flex;gap:6px;align-items:center;min-width:0;overflow-x:auto;scrollbar-width:thin}
#omk-panel[data-ptn] .ptn-line{flex-wrap:wrap}
#omk-panel[data-ptn] .ptn-line strong{margin-right:auto;letter-spacing:.07em;font:700 11px system-ui;color:inherit}
#omk-panel[data-ptn] button.ptn-btn,#omk-panel[data-ptn] button.ptn-link,#omk-panel[data-ptn] button.ptn-fold,.ptn-restore,.ptn-pop-jump{box-sizing:border-box;cursor:pointer;appearance:none;font:600 12px/1.35 system-ui!important;text-transform:none!important;white-space:nowrap;letter-spacing:normal;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;padding:7px 10px!important;border-radius:8px!important;color:var(--t)!important;background:transparent!important;border:1px solid #8896a664!important;height:auto!important;min-width:0}
#omk-panel[data-ptn] .ptn-links .ptn-btn{max-width:min(290px,70vw);overflow:hidden;text-overflow:ellipsis;display:block}
#omk-panel[data-ptn] .ptn-btn:hover,#omk-panel[data-ptn] .ptn-btn[aria-current=true],#omk-panel[data-ptn] button.ptn-link:hover,.ptn-restore,.ptn-pop-jump{background:#946321!important;color:white!important;border-color:transparent!important}
#omk-panel[data-ptn] button.ptn-link{display:flex;margin-top:6px;gap:4px;padding:4px 7px!important;font-size:11px!important;color:#d6e5f1!important}
#omk-panel[data-ptn] button.ptn-fold{display:flex;width:100%;margin:12px 0 6px;justify-content:space-between;text-align:left;white-space:normal;background:var(--p)!important;border-left:4px solid #946321!important;padding:12px!important;font-size:14px!important}
#omk-panel[data-ptn] .ptn-fold:after{content:'−';margin-left:8px;font-size:18px}
#omk-panel[data-ptn] .ptn-fold[aria-expanded=false]:after{content:'+'}
#omk-panel[data-ptn] .ptn-model-select{font:500 12px system-ui!important;max-width:100%;width:100%;height:32px!important;box-sizing:border-box;color:var(--t)!important;background:var(--p)!important;border:1px solid #8797a55c!important;padding:4px 8px;border-radius:7px}
.ptn-restore{position:fixed;right:14px;bottom:16px;z-index:2147483647;pointer-events:auto;box-shadow:0 6px 24px #0004;padding:12px 18px!important}
.ptn-pop-jump{margin:8px 0}
#omk-panel[data-ptn] table{overflow-wrap:anywhere}
#omk-panel[data-ptn] .gcv-list{max-height:none!important}
#omk-panel[data-ptn] .ptn-gcell{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px;border-bottom:1px solid #cad4df}
#omk-panel[data-ptn] .ptn-gcell small{display:block;color:#546476}
@media(max-width:600px),(max-height:520px){#omk-panel[data-ptn] .ptn-line strong{display:none}#omk-panel[data-ptn] .ptn-line{flex-wrap:nowrap}#omk-panel[data-ptn] .ptn-bar{gap:4px;padding:6px}#omk-panel[data-ptn] .ptn-fold{font-size:12px!important}#omk-panel[data-ptn] .ptn-scroll{padding:7px!important}#omk-panel[data-ptn]>:first-child{padding:7px!important;max-height:22dvh;overflow:auto}#omk-panel[data-ptn] .ptn-scroll table{min-width:480px}}

#omk-panel[data-ptn] .ptn-model-select{display:none}
#omk-panel[data-ptn] .ptn-links .ptn-btn{max-width:calc((100% - 18px)/4);min-width:min(100%,140px)}
#omk-panel[data-ptn] .ptn-links .ptn-btn:focus-visible,#omk-panel[data-ptn] .ptn-btn:focus-visible{outline:2px solid #946321;outline-offset:-2px}
@media(max-width:680px){#omk-panel[data-ptn] .ptn-model-select{display:block}#omk-panel[data-ptn] .ptn-model-select+.ptn-links{display:none}}

#omk-panel[data-ptn] .ptn-links{position:relative}
#omk-panel[data-ptn] .ptn-scroll{scroll-padding-top:8px}
#omk-panel[data-ptn] .ptn-model-select:focus-visible{outline:2px solid #946321}
#omk-panel[data-ptn] .ptn-line .ptn-btn:last-child{margin-left:auto}
#omk-panel[data-ptn] .ptn-fold:hover{border-color:#946321!important}
#omk-panel[data-ptn] .ptn-scroll[class*="ptn-scroll"] table{font-variant-numeric:tabular-nums}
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
})({"brand": "OMOIKIRI", "id": "omk", "accent": "#946321", "ink": "#272523", "light": false, "legacy": false, "version": "1.7.1", "file": "omoikiri-spec-checker.user.js"});
