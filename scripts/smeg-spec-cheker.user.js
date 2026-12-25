// ==UserScript==
// @name         Smeg: сверка характеристик (sm-rus ↔ smeg.com/ru + smeg-store)
// @namespace    sm.rus.spec-checker
// @version      1.3.1
// @description  Сверяет характеристики sm-rus.ru с официальными smeg.com/ru и smeg-store.ru. Подсветка расхождений на странице, попап с вердиктом, чипы «где найдено», CSV-отчёт, поддержка /compare/ и комплектов. Навигация по моделям и характеристикам, сворачивание отчёта.
// @author       internal
// @match        https://sm-rus.ru/*
// @match        https://www.sm-rus.ru/*
// @connect      smeg.com
// @connect      www.smeg.com
// @connect      smeg-store.ru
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

const VER = '1.3.1';
const FETCH_MS = 22000, OVERALL_MS = 60000, CACHE_TTL = 24 * 3600 * 1000;

const SOURCES = [
  {
    id: 'smeg', name: 'smeg.com/ru',
    direct: m => 'https://www.smeg.com/ru/' + encodeURIComponent('продукты') + '/' + encodeURIComponent(m),
    search: m => 'https://www.smeg.com/ru/search?query=' + encodeURIComponent(m),
    linkRe: /\/(?:продукты|%D0%BF%D1%80%D0%BE%D0%B4%D1%83%D0%BA%D1%82%D1%8B|products)\/([A-Za-z0-9\-\.]+)/i
  },
  {
    id: 'store', name: 'smeg-store.ru',
    direct: m => 'https://smeg-store.ru/' + encodeURIComponent(m.toLowerCase()) + '/',
    search: m => 'https://smeg-store.ru/search/' + encodeURIComponent(m) + '/',
    linkRe: /^\/([a-z0-9][a-z0-9\-]{1,40})\/$/i
  }
];

/* ============================ УТИЛИТЫ ============================ */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const L2C = { e: 'е', c: 'с', o: 'о', a: 'а', p: 'р', x: 'х', y: 'у', k: 'к', m: 'м', h: 'н', t: 'т', b: 'ь' };
function fixPresence(v) {
  const t = clean(v);
  const low = t.toLowerCase().replace(/[ecoapxykmhtb]/g, ch => L2C[ch] || ch);
  if (low === 'есть') return 'Есть';
  if (low === 'нет') return 'Нет';
  return t;
}
const normName = s => String(s || '').replace(/[«»"']/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').replace(/ё/g, 'е').trim().toLowerCase();
const nums = s => { const m = String(s == null ? '' : s).replace(/,/g, '.').match(/\d+(?:\.\d+)?/g); return m ? m.map(Number) : []; };
const num1 = s => { const a = nums(s); return a.length ? a[0] : null; };
function domOf(html) { return new DOMParser().parseFromString(html, 'text/html'); }
function txt(el) {
  if (!el) return '';
  const c = el.cloneNode(true);
  c.querySelectorAll('script,style,svg,.glossary-tooltip,.glossary-tooltip__icon,.hasModal,.icon-info,.sg-chip,.sg-inline').forEach(n => n.remove());
  return c.textContent.replace(/\s+/g, ' ').trim();
}
const YES = /^(да|есть|yes|ja|\+|включено|присутствует)(\s|,|$)/i;
const NO = /^(нет|не|no|nein|—|-|отсутствует)(\s|,|$)/i;
const isYes = s => YES.test(clean(s));
const isNo = s => NO.test(clean(s));

/* ============================ МОДЕЛИ ============================ */
const MODEL_OK = s => /^[A-Z0-9][A-Z0-9\.\-]{2,17}$/.test(s) && /[A-Z]/.test(s) && /\d/.test(s);
const TAIL = /(BELY|BELYY|WHITE|BLACK|CHERNY|CHERNYY|SERY|RED|CREAM|PASTEL|ROZOVY|ORANGE|BLUE|GREEN|SILVER|INOX|STAL|NEW|NOVY)$/;
function modelFromSlug(pathname) {
  const m = String(pathname || '').match(/\/([a-z0-9\-_\.]+)\.html/i);
  if (!m) return [];
  const mm = m[1].match(/smeg[-_]([a-z0-9\-_\.]+)/i);
  const cand = (mm ? mm[1] : m[1]).replace(/_/g, '-').toUpperCase();
  const out = [];
  for (let p of cand.split('-').filter(Boolean)) {
    while (TAIL.test(p) && p.length > 5) p = p.replace(TAIL, '');
    if (MODEL_OK(p) && !out.includes(p)) out.push(p);
  }
  if (!out.length && MODEL_OK(cand.replace(/-/g, ''))) out.push(cand.replace(/-/g, ''));
  return out;
}
function modelsFromTitle(title) {
  const out = [];
  const re = /Smeg\s+([A-Z0-9][A-Z0-9\.\-]{2,17})/gi;
  let m;
  while ((m = re.exec(String(title || '')))) { const c = m[1].toUpperCase().replace(/[\.\-]+$/, ''); if (MODEL_OK(c) && !out.includes(c)) out.push(c); }
  const par = String(title || '').match(/\(([^)]+)\)/);
  if (par) par[1].split(/[,\s]+/).forEach(t => { const c = t.trim().toUpperCase().replace(/[\.\-]+$/, ''); if (MODEL_OK(c) && !out.includes(c)) out.push(c); });
  return out;
}
function extractModels(title, url) {
  const a = modelFromSlug(url), b = modelsFromTitle(title), out = a.slice();
  b.forEach(m => { if (!out.includes(m)) out.push(m); });
  return out.filter(m => !out.some(o => o !== m && o.length > m.length && o.endsWith(m)));
}

/* ============================ ПАРСИНГ НАШЕЙ КАРТОЧКИ ============================ */
function parseOurCard(doc) {
  const h1 = doc.querySelector('h1');
  const title = txt(h1) || clean(doc.title);
  const wrap = (doc.querySelector('.characteristics__wrap') || doc.body).cloneNode(true);
  wrap.querySelectorAll('.glossary-tooltip,svg,script,style,.sg-inline').forEach(n => n.remove());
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
  return { title, specs, grouped };
}

/* ============================ ПАРСИНГ ОФИЦИАЛЬНЫХ ============================ */
function parseSmegCom(html, url) {
  const doc = domOf(html);
  const root = doc.querySelector('#productFeatures') || doc.body;
  const specs = {};
  root.querySelectorAll('script,style').forEach(n => n.remove());
  root.querySelectorAll('.detail').forEach(d => {
    const l = d.querySelector('.detail__label'), v = d.querySelector('.detail__txt');
    if (!l || !v) return;
    const n = clean(l.textContent).replace(/:$/, ''), val = clean(txt(v));
    if (n && val && !(n in specs)) specs[n] = val;
  });
  root.querySelectorAll('.product-subdetail').forEach(sd => {
    const st = sd.querySelector('.product-detail__subtitle');
    const sub = st ? clean(st.textContent) : 'Список';
    const items = [...sd.querySelectorAll('li.detail-list__list__li')].map(li => {
      const icon=li.querySelector('img');
      return txt(li) || clean(icon?.title || icon?.alt).split(':')[0];
    }).filter(Boolean);
    if (items.length) specs[sub] = [specs[sub],...items].filter(Boolean).join('; ');
  });
  const h1 = doc.querySelector('h1');
  if (!Object.keys(specs).length) return null;
  return { source: 'smeg', name: 'smeg.com/ru', url, title: clean(txt(h1)) || clean(doc.title), specs };
}
function parseSmegStore(html, url) {
  const doc = domOf(html);
  const specs = {};
  doc.querySelectorAll('script,style').forEach(n => n.remove());
  doc.querySelectorAll('tr.s-feature-column').forEach(tr => {
    const n = tr.querySelector('td.name .s-label span') || tr.querySelector('td.name');
    const v = tr.querySelector('td.value');
    if (!n || !v) return;
    const nm = clean(n.textContent).replace(/:$/, ''), val = clean(v.textContent);
    if (nm && val && !(nm in specs)) specs[nm] = val;
  });
  doc.querySelectorAll('tr.Product__features-item').forEach(tr => {
    const n = tr.querySelector('.Product__features-title'), v = tr.querySelector('.Product__features-value');
    if (!n || !v) return;
    const nm = clean(n.textContent).replace(/:$/, ''), val = clean(v.textContent);
    if (nm && val && !(nm in specs)) specs[nm] = val;
  });
  const h1 = doc.querySelector('h1');
  if (!Object.keys(specs).length) return null;
  return { source: 'store', name: 'smeg-store.ru', url, title: clean(txt(h1)) || clean(doc.title), specs };
}
const PARSERS = { smeg: parseSmegCom, store: parseSmegStore };

/* ============================ СЕТЬ ============================ */
function gmFetch(url) {
  return new Promise(res => {
    let done = false;
    const fin = v => { if (!done) { done = true; res(v); } };
    try {
      GM_xmlhttpRequest({
        method: 'GET', url, timeout: FETCH_MS,
        headers: { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'ru-RU,ru;q=0.9' },
        onload: r => fin({ status: r.status, text: r.responseText || '' }),
        onerror: () => fin({ status: 0, text: '' }),
        ontimeout: () => fin({ status: -1, text: '' })
      });
    } catch (e) { fin({ status: 0, text: '' }); }
    setTimeout(() => fin({ status: -1, text: '' }), FETCH_MS + 1500);
  });
}
const cGet = k => { try { const o = JSON.parse(GM_getValue('sgc_' + k, 'null')); if (!o) return null; if (Date.now() - o.t > CACHE_TTL) return null; return o.d; } catch (e) { return null; } };
const cSet = (k, d) => { try { GM_setValue('sgc_' + k, JSON.stringify({ t: Date.now(), d })); } catch (e) {} };
async function getHtml(url) {
  let d = cGet(url);
  if (d) return d;
  const r = await gmFetch(url);
  if (r.status === 404) { d = { nf: 1 }; cSet(url, d); return d; }
  if (r.status !== 200 || (r.text || '').length < 800) return null;
  d = { text: r.text }; cSet(url, d); return d;
}
function findOfficialLink(html, src, model) {
  const doc = domOf(html);
  const want = model.toUpperCase().replace(/[^A-Z0-9]/g, '');
  let loose = null;
  for (const a of doc.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') || '';
    const m = href.match(src.linkRe);
    if (!m) continue;
    const cand = decodeURIComponent(m[1]).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const full = src.id === 'smeg'
      ? 'https://www.smeg.com/ru/' + encodeURIComponent('продукты') + '/' + encodeURIComponent(decodeURIComponent(m[1]))
      : 'https://smeg-store.ru/' + m[1].toLowerCase() + '/';
    if (cand === want) return full;
    if (!loose && cand && (cand.startsWith(want) || want.startsWith(cand))) loose = full;
  }
  return loose;
}
async function loadSource(src, model, onStep) {
  if (onStep) onStep(model + ' → ' + src.name);
  const direct = src.direct(model);
  let r = await getHtml(direct);
  if (r && !r.nf) { const rec = PARSERS[src.id](r.text, direct); if (rec) return { ok: true, rec, tried: [src.name + ': прямо ✓'] }; }
  const tried = [src.name + ': прямо — ' + (r && r.nf ? '404' : 'нет таблицы')];
  const sRes = await getHtml(src.search(model));
  if (sRes && !sRes.nf) {
    const link = findOfficialLink(sRes.text, src, model);
    if (link && link !== direct) {
      const r2 = await getHtml(link);
      if (r2 && !r2.nf) { const rec = PARSERS[src.id](r2.text, link); if (rec) return { ok: true, rec, tried: tried.concat([src.name + ': поиск ✓']) }; }
    }
    tried.push(src.name + ': поиск — не найдено');
  } else tried.push(src.name + ': поиск — ' + (sRes && sRes.nf ? '404' : 'сбой'));
  return { ok: false, tried };
}

/* ============================ СЛОВАРЬ ИМЕН ПОЛЕЙ ============================ */
const ALIASES = {
  'класс энергопотребления': ['класс энергоэффективности', 'класс энергопотребления', 'энергетический класс'],
  'объем, л': ['полезный объем, л', 'общий объем, л', 'объем, л', 'объем холодильной камеры, л'],
  'объем барабана, л': ['объем барабана, л', 'вместимость барабана, л'],
  'уровень шума, дб': ['уровень шума, дб(а)', 'уровень шума, дб', 'шум, дб'],
  'скорость отжима, об/мин': ['максимальная скорость отжима, об/мин', 'скорость отжима, об/мин'],
  'количество программ': ['количество программ', 'число программ', 'программы'],
  'высота, см': ['высота, см', 'высота, мм', 'высота'],
  'ширина, см': ['ширина, см', 'ширина, мм', 'ширина'],
  'глубина, см': ['глубина, см', 'глубина, мм', 'глубина'],
  'вес, кг': ['вес нетто, кг', 'вес, кг', 'масса, кг'],
  'мощность, вт': ['мощность, вт', 'потребляемая мощность, вт', 'номинальная мощность, вт'],
  'мощность подключения, вт': ['мощность подключения, вт', 'присоединительная мощность, вт'],
  'длина кабеля, см': ['длина сетевого кабеля, см', 'длина кабеля, см', 'длина шнура, см'],
  'страна-производитель': ['страна производства', 'страна-производитель', 'страна изготовления'],
  'таймер отсрочки запуска': ['таймер отсрочки', 'отложенный старт', 'таймер отсрочки запуска'],
  'защита от детей': ['блокировка от детей', 'защита от детей', 'детский замок'],
  'габариты (вхшхг), см': ['размеры (вхшхг), мм', 'габаритные размеры (вхшхг)', 'габариты (вхшхг), см'],
  'размеры ниши для встраивания (вхшхг), см': ['размеры ниши для встраивания, см', 'габариты ниши (вхшхг), см', 'ниша для встраивания (вхшхг), см'],
  'количество стекол дверцы': ['число стекол дверцы', 'количество стекол в дверце'],
  'объем духовки, л': ['полезный объем духовки, л', 'объем духовки, л', 'объем камеры, л'],
  'количество конфорок': ['количество конфорок', 'число конфорок', 'количество зон нагрева'],
  'форма': ['форма', 'тип формы'],
  'количество чаш': ['количество чаш', 'число чаш'],
  'ширина тумбы, см': ['ширина тумбы, см', 'база, см', 'мин. ширина тумбы, см'],
  'установка': ['установка', 'способ установки', 'тип установки'],
  'тип': ['тип', 'вид'],
  'цвет': ['цвет', 'цветовое решение'],
  'материал': ['материал', 'основной материал'],
  'управление': ['управление', 'тип управления'],
  'дисплей': ['дисплей', 'наличие дисплея'],
  'гриль': ['гриль', 'наличие гриля'],
  'конвекция': ['конвекция', 'наличие конвекции'],
  'серия': ['серия', 'линейка', 'коллекция']
};
const COLOR_SYN = [
  [/нержавеющ|сталь|inox|steel/i, 'сталь'],
  [/черн|black|nero/i, 'черный'],
  [/бел|white|bianco/i, 'белый'],
  [/серебр|silver|argent/i, 'серебристый'],
  [/крем|cream|panna/i, 'кремовый'],
  [/красн|red|rosso/i, 'красный']
];
function synColor(s) { const t = String(s || ''); for (const [re, v] of COLOR_SYN) if (re.test(t)) return v; return normName(t); }

/* ============================ НОРМАЛИЗАЦИЯ ЗНАЧЕНИЙ ============================ */
const UNIT_TO = { мм: 0.1, см: 1, м: 100, г: 0.001, кг: 1, вт: 1, квт: 1000, л: 1 };
function unitOf(raw) {
  const s = String(raw || '').toLowerCase();
  if (/об\/мин/.test(s)) return 'об/мин';
  for (const u of ['квт', 'мм', 'см', 'кг', 'вт', 'дб', 'гц', 'л', 'м', 'г']) if (new RegExp('(^|[^а-я])'+u+'($|[^а-я])').test(s)) return u;
  return '';
}
function toBase(raw) {
  const n = num1(raw);
  if (n == null) return null;
  const u = unitOf(raw);
  if (u === 'мм') return { n: n / 10, u: 'см' };
  if (u === 'м') return { n: n * 100, u: 'см' };
  if (u === 'квт') return { n: n * 1000, u: 'вт' };
  if (u === 'г') return { n: n / 1000, u: 'кг' };
  return { n, u };
}
function listItems(s) { return String(s || '').split(/[;,\/]/).map(x => normName(x)).filter(Boolean); }
function setEq(a, b) {
  if (a.length !== b.length || !a.length) return false;
  const used = b.map(() => false);
  return a.every(x => { const i = b.findIndex((y, j) => !used[j] && y === x); if (i < 0) return false; used[i] = true; return true; });
}

/* ============================ СРАВНЕНИЕ ============================ */
function officialNameFor(ourName, specs) {
  const key = normName(ourName);
  const cands = ALIASES[key] || [ourName];
  for (const c of cands) {
    const cc = normName(c);
    for (const k of Object.keys(specs)) if (normName(k) === cc && specs[k] != null && specs[k] !== '') return k;
  }
  for (const k of Object.keys(specs)) if (normName(k) === key) return k;
  return null;
}
function compareField(ourName, ourVal, offVal) {
  const a = clean(ourVal), b = clean(offVal);
  const na = normName(a), nb = normName(b);
  // да/нет
  if ((isYes(a) || isNo(a)) && (isYes(b) || isNo(b))) {
    const ok = isYes(a) === isYes(b);
    return { status: ok ? 'ok' : 'diff', explain: 'у нас «' + a + '», оф. «' + b + '»' };
  }
  if (isYes(a) && !isNo(b) && !isYes(b)) return { status: 'partial', explain: 'оф. значение присутствует: «' + b + '»' };
  if (isNo(a) && !isNo(b) && !isYes(b)) return { status: 'diff', explain: 'у нас «нет», оф. указывает «' + b + '»' };
  // цвета
  if (/цвет/i.test(ourName) && (synColor(a) !== na || synColor(b) !== nb)) {
    if (synColor(a) === synColor(b)) return { status: 'ok', explain: 'цвета совпадают по синониму: ' + synColor(a) };
  }
  // числа с единицами
  const ta = toBase(a), tb = toBase(b);
  if (ta && tb && ta.u === tb.u && nums(a).length===1 && nums(b).length===1 && (ta.u || /^[\d.,]+$/.test(a+b))) {
    const tol = 1e-8;
    const ok = Math.abs(ta.n - tb.n) <= tol;
    return { status: ok ? 'ok' : 'diff', explain: 'у нас ' + ta.n + ' ' + ta.u + ', оф. ' + tb.n + ' ' + tb.u + (ta.u !== unitOf(a) || tb.u !== unitOf(b) ? ' (приведено к ' + ta.u + ')' : '') };
  }
  if (ta && tb && ta.u !== tb.u) {
    return { status: 'partial', explain: 'разные единицы: у нас ' + a + ', оф. ' + b };
  }
  // списки
  const la = listItems(a), lb = listItems(b);
  if (la.length > 1 && lb.length > 1) {
    const ok = setEq(la, lb);
    const inter = la.filter(x => lb.includes(x)).length;
    return { status: ok ? 'ok' : (inter ? 'partial' : 'diff'), explain: ok ? 'списки совпадают (' + la.length + ')' : 'совпало ' + inter + ' из ' + la.length };
  }
  // текст
  if (na === nb) return { status: 'ok', explain: '' };
  if ((na.includes(nb) || nb.includes(na)) && !nums(a+b).length) return result('partial','Уточните формулировку');
  return { status: 'diff', explain: 'у нас «' + a + '», оф. «' + b + '»' };
}
// Сопоставление выполняется независимо для каждой карточки источника.
const fieldKey = s => normName(s).replace(/\s*(?:,|\()\s*(?:к?вт|см|мм|кг|гц|°[сc]|в|а|л)\)?$/,'').trim();
const mappings = {
  'материал панели конфорок':['тип стекла','материал панели конфорок','материал','материал корпуса'],
  'элементы управления':['тип управления','управление'],
  'управление сенсорное (touch control)':['тип управления','управление'],
  'переключатели':['управление','тип управления'],
  'способ установки':['тип встраивания','встраивание'],
  'особенности дизайна':['тип края стекла'],
  'общее количество конфорок':['количество зон приготовления'],
  'количество индукционных зон нагрева':['количество индукционных зон приготовления'],
  'количество регулируемых уровней мощности':['уровни мощности'],
  'защита от перегрева':['автоматическое отключение при перегреве'],
  'блокировка управления от детей':['блокировка управления','защита от детей'],
  'мощность подключения к электричеству':['номинальная мощность'],
  'мощность подключения':['номинальная мощность'],
  'мощность':['номинальная мощность'],
  'система плавного закрытия дверцы (soft close)':['петли плавное закрывание','плавное закрывание'],
  'система плавного открывания дверцы (soft open)':['петли плавное открывание','плавное открывание'],
  'внутреннее освещение':['тип подсветки','тип ламп подсветки'],
  'количество ламп':['количество ламп подсветки'],
  'тангенциальное охлаждение':['система охлаждения'],
  'акустический сигнал в конце приготовления':['акустический сигнал окончания приготовления'],
  'электронный контроль температуры':['регулировка температуры'],
  'способ подключения':['источник питания'],
  'коллекция':['эстетика']
};
const modes = {
  'нижний нагрев':['нижний нагрев'],
  'верхний + нижний нагрев':['статический','традиционный'],
  'верхний + нижний нагрев + конвекция':['вентилируемый'],
  'конвекция + кольцевой нагрев':['нагрев сзади с конвекцией','термовентилируемый'],
  'нижний нагрев + кольцевой нагрев + конвекция':['нижний + задний нагрев + конвекция'],
  'турборежим':['турбо'],
  'эко (гриль + традиционный нагрев)':['экономичный','eco','эко'],
  'функция пицца':['пицца','функция пицца'],
  'гриль':['гриль большой','большой гриль'],
  'гриль с конвекцией':['гриль большой + конвекция','гриль + конвекция'],
  'поднятие теста':['расстойка','расстойка теста']
};
const splitFeatures = v => clean(v).split(/\s*[,;]\s*/).filter(Boolean);
const result = (status,explain='') => ({status,explain});
const equal = (yes,msg) => result(yes?'ok':'diff',msg);
const lengthUnit = s => /(?:^|[^а-яa-z])(мм|mm|см|cm)(?![а-яa-z])/i.exec(s)?.[1]?.toLowerCase();
const powerUnit = s => /(?:^|[^а-яa-z])(квт|kw|вт|w)(?![а-яa-z])/i.exec(s)?.[1]?.toLowerCase();
function scale(value,unit) {
  return Math.round(value * (/^(см|cm)$/.test(unit)?10:/^(квт|kw)$/.test(unit)?1000:1)*1e6)/1e6;
}
function numeric(a,b,unit) {
  if (!a.length || !b.length || a.length!==b.length) return result('partial','Не все значения удалось сопоставить');
  return equal(a.every((x,i)=>x===b[i]),a.join(' / ')+' и '+b.join(' / ')+' '+unit);
}
function position(s) {
  const x = /лев/.test(s)?'L':/прав/.test(s)?'R':'';
  const y = /фронт|перед/.test(s)?'F':/зад/.test(s)?'B':'';
  return x && y ? x+y : '';
}
function matchOne(name,value,rec,used) {
  const key=fieldKey(name), local=normName(value), specs=rec.specs;
  const keys=Object.keys(specs);
  const find=(...names)=>names.map(n=>keys.find(k=>fieldKey(k)===n)).find(Boolean);
  const val=k=>specs[k]||'';
  const row=(fields,off,r)=>{
    fields=fields.filter(Boolean);
    fields.forEach(k=>used.add(k));
    return {name,ours:value,off,offSrc:rec.name,...r,explain:[fields.join(' + '),r.explain].filter(Boolean).join(' · ')};
  };
  const yesMatch=ok=>equal(isNo(value)?!ok:ok);
  const cut=find('стандартный вырез');
  if(cut && /^(ширина|глубина) ниши для встраивания$/.test(key)){
    const parts=normName(val(cut)).split(/[xх×]/);
    const unit=lengthUnit(val(cut))||lengthUnit(cut), ourUnit=lengthUnit(value)||lengthUnit(name);
    if(parts.length===2 && unit && ourUnit){
      const segment=parts[key.startsWith('ширина')?1:0];
      return row([cut],nums(segment).join('–')+' '+unit,numeric(nums(value).map(n=>scale(n,ourUnit)),nums(segment).map(n=>scale(n,unit)),'мм'));
    }
  }
  if(key==='вид' && /индукц/.test(local) && /индукц/i.test(val(find('тип'))))return row([find('тип')],val(find('тип')),result('ok'));
  if(key==='работа на максимальной мощности (booster)'){
    const boost=keys.find(k=>/^количество зон приготовления с функцией максимальн/i.test(k));
    if(boost && num1(val(boost))!==null)return row([boost],val(boost),yesMatch(num1(val(boost))>0));
  }
  const axes=['высота','ширина','глубина'];
  const axis=axes.indexOf(key);
  if(axis>=0 || /^(размеры|габариты)( изделия)?( \([вшгхx× ]+\))?$/.test(key)){
    const all=keys.find(k=>/^(размеры|габариты)( изделия| продукта)?( \([вшгхx× ]+\))?$/.test(fieldKey(k)) && nums(val(k)).length===3);
    const order=s=>normName(s).match(/([вшг])\s*[xх×]\s*([вшг])\s*[xх×]\s*([вшг])/)?.slice(1).join('')||'вшг';
    const indices=axis>=0?[axis]:[...order(name)].map(x=>'вшг'.indexOf(x));
    const fields=[], mm=[], a=lengthUnit(value)||lengthUnit(name);
    for(const i of indices){
      const single=find(axes[i]+' изделия',axes[i]+' продукта',axes[i]);
      const k=single||all;
      if(!k) return null;
      const unit=lengthUnit(val(k))||lengthUnit(k)||(k===all && rec.source==='store'?'мм':'');
      const n=nums(val(k))[single?0:order(k).indexOf(axes[i][0])];
      if(!unit || n==null || (single && nums(val(k)).length!==1)) return row([k],val(k),result('partial','Проверьте единицы или диапазон'));
      mm.push(scale(n,unit));
      fields.push(k);
      if(single && all && scale(nums(val(all))[order(all).indexOf(axes[i][0])],lengthUnit(val(all))||lengthUnit(all)||'мм')!==mm.at(-1))
        return row([single,all],val(single)+' / '+val(all),result('partial','Разные размеры в одной карточке'));
      if(all) used.add(all);
    }
    return row([...new Set(fields)],mm.join(' × ')+' мм',a?numeric(nums(value).map(n=>scale(n,a)),mm,'мм'):result('partial','Не указана единица размера'));
  }
  if(position(key) && (powerUnit(name)||lengthUnit(name))){
    const places=keys.filter(k=>/^позиция .*зон/.test(normName(k)) && position(normName(val(k)))===position(key));
    if(places.length!==1) return null;
    const id=k=>num1(k)??1, zone=places[0];
    const related=keys.filter(k=>/зон/.test(normName(k)) && id(k)===id(zone));
    const power=!!powerUnit(name);
    const base=related.find(k=>power?/^мощность/i.test(k)&&!/максим|boost/i.test(k):/^размер|^диаметр/i.test(k));
    const boost=related.find(k=>/^мощность/i.test(k)&&/максим|boost/i.test(k));
    if(!base) return null;
    const parts=power&&boost&&nums(value).length>1?[base,boost]:[base];
    const getUnit=power?powerUnit:lengthUnit;
    const units=parts.map(k=>getUnit(val(k))||getUnit(k)||(rec.source==='store'?(power?'квт':'см'):''));
    const off=parts.map((k,i)=>val(k)+(getUnit(val(k))?'':' '+units[i])).join(' / ');
    const r=units.every(Boolean)&&parts.every(k=>nums(val(k)).length===1)?
      numeric(nums(value).map(n=>scale(n,getUnit(name))),parts.map((k,i)=>scale(num1(val(k)),units[i])),power?'Вт':'мм'):result('partial','Уточните параметры зоны');
    return row([zone,...parts],val(zone)+' · '+off,r);
  }
  if(key==='температурный диапазон'){
    const lo=find('минимальная температура'),hi=find('максимальная температура');
    if(lo&&hi) return row([lo,hi],num1(val(lo))+'–'+num1(val(hi))+' °C',numeric(nums(value),[num1(val(lo)),num1(val(hi))],'°C'));
    if(lo||hi) return row([lo||hi],val(lo||hi),result('partial','Есть только одна граница диапазона'));
  }
  if(key==='внутреннее стекло' && /сплошное/.test(local) && /съемное/.test(local)){
    const attrs={'сплошное':find('внутреннее стекло дверцы сплошное'),'съемное':find('внутренние стекла дверцы съемные')};
    const ks=Object.values(attrs).filter(Boolean);
    const unverified=splitFeatures(local).filter(x=>!isYes(val(attrs[x])));
    if(ks.length)return row(ks,ks.map(k=>k+' — '+val(k)).join('; '),ks.some(k=>isNo(val(k)))?result('diff'):
      {...result(unverified.length?'partial':'ok'),unverified});
  }
  if(key==='таймер'){
    const timer=find('таймер'), prog=find('программирование времени'), minute=find('таймер поминутный'), end=find('таймер окончания приготовления'), sound=find('акустический сигнал окончания приготовления','акустический сигнал в конце приготовления');
    const fields=[timer,prog,minute,end].filter(Boolean);
    if(!fields.length) return null;
    const desc=()=>fields.map(k=>k+' — '+val(k)).join('; ');
    if(isYes(value)||isNo(value))return row(fields,desc(),yesMatch(fields.some(k=>!isNo(val(k))&&val(k)!=='0')));
    if(timer&&local===normName(val(timer)))return row([timer],val(timer),result('ok'));
    if(sound && /звуков/.test(local))fields.push(sound);
    const missing=splitFeatures(local).filter(x=>{
      if(/звуков/.test(x))return !isYes(val(sound));
      if(/отлож|отсроч/.test(x))return !/отсроч|отлож/i.test(val(prog));
      if(/окончан/.test(x))return !/конце приготовления|автоматическое отключение/i.test(val(prog)) && (!end||isNo(val(end))||val(end)==='0');
      return true;
    });
    if((sound && /звуков/.test(local) && isNo(val(sound))) || (prog && /отлож|отсроч/.test(local)&&isNo(val(prog))))return row(fields,desc(),result('diff','Функция явно отключена или отсутствует'));
    return row(fields,desc(),{...result(missing.length?'partial':'ok',missing.length?'Нет подтверждения — '+missing.join(', '):''),unverified:missing});
  }
  const groups=keys.filter(k=>/функции приготовления|^другие функции$|^другие опции$|^режимы приготовления$/i.test(k));
  const options=groups.flatMap(k=>splitFeatures(val(k)).map(v=>({k,v,n:normName(v)})));
  const match=options.find(o=>[key,...(modes[key]||[])].includes(o.n));
  if(match && isNo(val(find(key))))return row([match.k,find(key)],match.v+' / '+val(find(key)),result('partial','Список режимов противоречит отдельному полю'));
  if(match && (isYes(value)||isNo(value)))return row([match.k],match.v,yesMatch(true));
  if(key==='размораживание'){
    const def=options.filter(o=>/разморажив|размороз/.test(o.n));
    if(def.length)return row(def.map(o=>o.k),def.map(o=>o.v).join('; '),isYes(value)||isNo(value)?yesMatch(true):equal(def.some(o=>o.n.includes(local))));
  }
  if(key==='дополнительные опции' && options.length){
    const hits=[],missing=[];
    for(const x of splitFeatures(local)){
      const opt=options.find(o=>o.n===x);
      if(opt)hits.push(opt);else missing.push(x);
    }
    if(hits.length)return row([...new Set(hits.map(o=>o.k))],hits.map(o=>o.v).join('; '),missing.length?result('partial','Не подтверждено — '+missing.join(', ')):result('ok'));
  }
  if(key==='очистка'){
    const ks=[find('функции очистки'),find('система очистки'),find('очистка')].filter(Boolean);
    const off=ks.map(val).join('; ');
    if(ks.length && /пироли/.test(local))return row(ks,off,/пироли/i.test(off)?result('ok'):result('partial','Пиролиз не подтверждён'));
    if(ks.length && /пар|гидролиз/.test(local) && /vapor clean|паровая|гидролиз/i.test(off))return row(ks,off,result('ok'));
  }
  if(key==='технологии безопасности' && /блокиров.*пиролиз/.test(local) && !find(key)){
    const lock=find('блокировка дверцы при пиролизе');
    if(lock)return row([lock],lock+' — '+val(lock),isNo(val(lock))?result('diff'):splitFeatures(local).length===1&&isYes(val(lock))?result('ok'):result('partial'));
  }
  const candidates=mappings[key]||[];
  const k=(key==='материал панели конфорок'?find(...candidates):null)||find(key)||find(...candidates)||officialNameFor(name,specs);
  if(!k)return null;
  const off=val(k), other=normName(off);
  const done=r=>row([k],off,r);
  if(key==='способ установки' && other.split(' или ').includes(local))return done(result('ok'));
  if(key==='коллекция' && local==='основная линейка' && other==='универсальный')return done(result('partial','Уточните название коллекции'));
  if(key==='цвет' && local==='серый' && /^(neptune gr[ae]y|серый нептун( \(neptune gr[ae]y\))?)$/.test(other))return done(result('ok','Совпадает основной цвет'));
  if(key==='материал внутренней камеры' && local.replace(/ *\(ever clean\)/,'')==='эмаль легкой очистки' && other==='эмаль легкой очистки')return done(result('ok'));
  if(/^решетка для противня$/.test(key) && (isYes(value)||isNo(value)) && /^\d+$/.test(other))return done(yesMatch(+other>0));
  if(key==='материал панели конфорок' && /стеклокерамик/.test(local) && other==='стекло')return done(result('partial','Тип стекла не указан'));
  if(/^(элементы управления|переключатели|управление сенсорное)/.test(key) && /сенсор|touch/.test(local+' '+key) && /сенсор|touch/.test(other))return done(isNo(value)?result('diff'):result('ok'));
  if(key==='тангенциальное охлаждение' && fieldKey(k)==='система охлаждения' && isYes(off))return done(result('partial','Уточните тип охлаждения'));
  if(key==='тангенциальное охлаждение' && !isYes(off)&&!isNo(off))return done(yesMatch(/тангенциал/.test(other)));
  if(key==='электронный контроль температуры' && !isYes(off)&&!isNo(off))return done(yesMatch(/электрон/.test(other)));
  if(key==='внутреннее освещение' && /галоген/.test(local)&&/галоген/.test(other))return done(result('ok'));
  if(key==='способ подключения' && /электр/.test(local)&&/электр/.test(other))return done(result('ok'));
  if(key==='страна-производитель')return done(equal(local.replace(/\*+$/,'')===other));
  if(powerUnit(name)||(/^мощность/.test(key)&&powerUnit(value))){
    const a=powerUnit(value)||powerUnit(name), b=powerUnit(off)||powerUnit(k);
    if(!b)return done(result('partial','Нет единицы мощности'));
    return row([k],off+(powerUnit(off)?'':' '+b),numeric(nums(value).map(n=>scale(n,a)),nums(off).map(n=>scale(n,b)),'Вт'));
  }
  if(['напряжение','частота тока','сила тока','полезный объем'].includes(key)){
    return done(numeric(nums(value),nums(off),{'напряжение':'В','частота тока':'Гц','сила тока':'А','полезный объем':'л'}[key]));
  }
  if(isYes(off)&&!isYes(value)&&!isNo(value))return done(result('partial','Подтверждено наличие, но не тип'));
  return done(compareField(name,value,off));
}
function compareSpecs(ours,sources,identity){
  const rows=[],matched=new Set();
  for(const s of sources){
    if(!s.ok)continue;
    const used=new Set();
    for(const [name,value] of Object.entries(ours)){
      const hit=matchOne(name,value,s.rec,used);
      if(hit){rows.push(hit);matched.add(name);}
    }
    for(const [name,off] of Object.entries(s.rec.specs)){
      if(used.has(name) && /функции приготовления|^другие функции$|^другие опции$|^режимы приготовления$/i.test(name)){
        const unused=splitFeatures(off).filter(v=>!rows.some(r=>r.offSrc===s.rec.name && r.ours && splitFeatures(r.off).includes(v)));
        if(unused.length)rows.push({name,ours:'',off:unused.join('; '),offSrc:s.rec.name,status:'only_off',explain:'Оставшиеся пункты списка'});
      }
      if(!used.has(name))rows.push({name,ours:'',off,offSrc:s.rec.name,status:'only_off',explain:'Нет сопоставленного поля у нас'});
    }
  }
  for(const [name,oursVal] of Object.entries(ours))if(!matched.has(name))
    rows.push({name,ours:oursVal,off:'',offSrc:'',status:'only_ours',explain:'Не найдено соответствие'});
  return reviewRows(rows,identity);
}
function groupRows(rows,name){
  return rows.filter(r=>r.status!=='only_off'&&normName(r.name)===normName(name));
}
function inlineResult(rows,name){
  const hits=groupRows(rows,name);
  const worst=hits.find(r=>r.status==='diff')||hits.find(r=>r.status==='partial')||hits[0];
  return worst && {...worst,hits};
}
function setManual(hits,checked){
  for(const r of hits){
    r.status=checked?'ok':r.auto;
    r.manual=checked;
    r.explain=(checked?'Подтверждено вручную. ':'')+r.reason;
  }
}
function reviewRows(rows,identity){
  for(const name of new Set(rows.filter(r=>r.ours && r.offSrc).map(r=>r.name))){
    const hits=groupRows(rows,name);
    if(hits.every(r=>Array.isArray(r.unverified)) &&
       !hits[0].unverified.some(x=>hits.every(r=>r.unverified.includes(x)))){
      for(const r of hits)if(r.status==='partial'){
        r.status='ok';
        r.explain='Подтверждено по двум источникам. '+r.offSrc+' не уточняет — '+r.unverified.join(', ');
        r.combined=true;
      }
    }
    if(!hits.some(r=>r.status==='partial')||hits.some(r=>r.status==='diff'))continue;
    const token='sg-confirm-v1:'+JSON.stringify([identity,name,hits[0].ours,hits.map(r=>[r.offSrc,r.off,r.status,r.explain])]);
    hits.forEach(r=>Object.assign(r,{token,auto:r.status,reason:r.explain}));
    try { if(GM_getValue(token,false)===true)setManual(hits,true); } catch {}
  }
  return rows;
}
/* ============================ ИКОНКИ / UI ============================ */
const SVG = {
  ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12.5l3.2 3.2L17 9"/></svg>',
  diff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 8l8 8M16 8l-8 8"/></svg>',
  partial: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.5v4.5"/><circle cx="12" cy="16" r="0.6"/><path d="M10.6 5.6L4.9 15.4a1.6 1.6 0 001.4 2.4h11.4a1.6 1.6 0 001.4-2.4L13.4 5.6a1.6 1.6 0 00-2.8 0z"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 11v4"/><circle cx="12" cy="8.6" r="0.6"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 8l8 8M16 8l-8 8"/></svg>',
  ext: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7h8v8"/><path d="M17 7l-9 9"/></svg>'
};
GM_addStyle(`
#sg-root{position:fixed;inset:0;z-index:2147483640;pointer-events:none;color:#f6ece6;font-family:'Segoe UI',system-ui,-apple-system,Arial,sans-serif;font-size:13px;line-height:1.45}
:where(#sg-root *){box-sizing:border-box;margin:0;padding:0;font-family:inherit;line-height:inherit}
#sg-toggle{pointer-events:auto;position:fixed;right:18px;bottom:18px;display:flex;align-items:center;gap:10px;background:linear-gradient(135deg,#2a1f1d,#1a1413);border:1px solid #4a3733;color:#f6ece6;padding:11px 18px;border-radius:999px;cursor:pointer;font-size:13px;font-weight:800;letter-spacing:.08em;box-shadow:0 8px 28px rgba(0,0,0,.55);transition:transform .18s}
#sg-toggle:hover{transform:translateY(-2px)}
#sg-toggle .led{width:9px;height:9px;border-radius:50%;background:#6b534d;flex-shrink:0}
#sg-toggle.ok .led{background:#4ec98a}#sg-toggle.diff .led{background:#e23b3b}#sg-toggle.partial .led{background:#f0a830}#sg-toggle.wait .led{background:#f0a830;animation:sgp 1s infinite}
@keyframes sgp{50%{opacity:.3}}
#sg-panel{pointer-events:auto;position:fixed;right:16px;bottom:70px;width:min(640px,calc(100vw - 24px));max-height:min(84vh,780px);display:none;flex-direction:column;background:radial-gradient(900px 340px at 100% 0%,rgba(226,59,59,.12),transparent 62%),linear-gradient(180deg,#1d1615,#120e0d);border:1px solid #4a3733;border-radius:18px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.65)}
#sg-panel.open{display:flex}
#sg-head{display:flex;align-items:center;gap:11px;padding:14px 16px;border-bottom:1px solid #3a2b28;background:linear-gradient(90deg,rgba(226,59,59,.16),transparent 72%)}
#sg-head .logo{width:34px;height:34px;border-radius:9px;background:linear-gradient(135deg,#e23b3b,#8c1f1f);display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff;font-size:15px;flex-shrink:0}
#sg-head b{font-size:14px;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap}
#sg-head .ver{font-size:10px;color:#b39a92;border:1px solid #4a3733;padding:3px 8px;border-radius:999px}
#sg-head .st{margin-left:auto;font-size:11px;font-weight:700;padding:5px 11px;border-radius:999px;border:1px solid #4a3733;color:#b39a92;white-space:nowrap}
#sg-head .st.ok{color:#4ec98a;border-color:#4ec98a}#sg-head .st.diff{color:#ff8a7a;border-color:#e23b3b}#sg-head .st.partial{color:#f0a830;border-color:#f0a830}
#sg-close{background:#241c1a;border:1px solid #4a3733;color:#b39a92;width:32px;height:32px;border-radius:9px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:8px;flex-shrink:0}
#sg-close:hover{color:#ff6b5b;border-color:#e23b3b}
#sg-close svg{width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}
#sg-body{overflow-y:auto;padding:16px;flex:1}
#sg-body::-webkit-scrollbar,.sg-scroll::-webkit-scrollbar{width:10px}
#sg-body::-webkit-scrollbar-track,.sg-scroll::-webkit-scrollbar-track{background:#120e0d}
#sg-body::-webkit-scrollbar-thumb,.sg-scroll::-webkit-scrollbar-thumb{background:linear-gradient(#e23b3b,#8c1f1f);border-radius:99px;border:2px solid #120e0d}
.sg-meta{font-size:11.5px;color:#b39a92;line-height:1.55;margin-bottom:10px}
.sg-meta b{color:#f6ece6}
.sg-chips{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:11px}
.sg-chip{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:700;padding:6px 12px;border-radius:999px;background:#241c1a;border:1px solid #3a2b28;color:#b39a92;line-height:1.2;white-space:nowrap}
.sg-chip i{font-style:normal;opacity:.75;font-weight:600}
.sg-chip.diff{background:rgba(226,59,59,.14);border-color:rgba(226,59,59,.55);color:#ff9d92}
.sg-chip.ok{background:rgba(78,201,138,.12);border-color:rgba(78,201,138,.5);color:#8fe6b8}
.sg-chip.partial{background:rgba(240,168,48,.12);border-color:rgba(240,168,48,.5);color:#ffd58a}
.sg-src{border:1px solid #3a2b28;border-radius:14px;overflow:hidden;margin-bottom:14px;background:rgba(18,14,13,.5)}
.sg-src-head{background:linear-gradient(90deg,#2e2422,#241c1a);padding:12px 15px;font-size:12px;font-weight:700;display:flex;justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid #3a2b28}
.sg-src-head span{color:#f6ece6}
.sg-src-head a{color:#ff8a7a;font-weight:600;font-size:10.5px;display:inline-flex;align-items:center;gap:5px;text-decoration:none;padding:4px 10px;border:1px solid rgba(255,138,122,.35);border-radius:999px;white-space:nowrap}
.sg-src-head a:hover{background:rgba(255,138,122,.12);border-color:#ff8a7a}
.sg-src-head a svg{width:11px;height:11px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
.sg-geo{padding:12px 15px;border-bottom:1px solid #2e2422;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.sg-geo .lbl{font-size:9.5px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:#7d635c;margin-right:4px}
.sg-loc{font-size:10px;font-weight:800;font-family:ui-monospace,Consolas,monospace;padding:4px 10px;border-radius:7px;border:1px solid #3a2b28;background:#241c1a;color:#b39a92;letter-spacing:.03em}
.sg-loc.hit{background:linear-gradient(135deg,#2e7d5b,#1f5c42);border-color:#4ec98a;color:#d9ffe9}
.sg-loc.miss{opacity:.55;text-decoration:line-through}
.sg-stats{padding:13px 15px}
.sg-table{width:100%;border-collapse:collapse;font-size:11.5px}
.sg-table th{background:#241c1a;color:#b39a92;text-align:left;padding:9px 12px;font-size:10px;text-transform:uppercase;letter-spacing:.06em;font-weight:700}
.sg-table td{padding:10px 12px;border-top:1px solid #2e2422;vertical-align:top;color:#f6ece6;word-break:break-word}
.sg-table tr.diff td{background:rgba(226,59,59,.07)}
.sg-table tr.partial td{background:rgba(240,168,48,.06)}
.sg-table td.f{color:#fff;font-weight:600;width:30%}
.sg-table td.o{width:19%}
.sg-table td.a{width:46px;text-align:right}
.sg-empty{padding:20px 16px;text-align:center;color:#8fe6b8;font-size:12px}
.sg-warn{background:rgba(240,168,48,.1);border:1px solid rgba(240,168,48,.4);border-radius:10px;padding:12px 14px;font-size:11.5px;color:#ffd58a;line-height:1.55;margin-bottom:12px}
.sg-btn{display:inline-flex;align-items:center;gap:7px;background:linear-gradient(135deg,#e23b3b,#a52626);color:#fff;border:0;border-radius:10px;padding:10px 17px;font-size:12px;font-weight:800;cursor:pointer;text-decoration:none}
.sg-btn:hover{filter:brightness(1.08)}
.sg-btn.ghost{background:#241c1a;color:#f6ece6;border:1px solid #3a2b28}
.sg-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:8px}
.sg-pop{position:absolute;z-index:2147483647;width:min(440px,calc(100vw - 24px));background:#241c1a;border:1px solid #4a3733;border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,.6);padding:16px;font-size:12px;color:#f6ece6;max-height:80vh;overflow-y:auto}
.sg-pop b{color:#fff}
.sg-pop .lbl{color:#b39a92;font-size:10px;text-transform:uppercase;letter-spacing:.06em;margin-top:11px;font-weight:700}
.sg-pop .val{margin-top:5px;padding:9px 11px;background:#120e0d;border-radius:8px;border-left:3px solid #e23b3b;line-height:1.55;word-break:break-word}
.sg-pop .val.off{border-left-color:#ff8a7a}
.sg-pop .verdict{margin-top:13px;padding:11px 12px;border-radius:10px;font-size:11.5px;line-height:1.55;display:flex;gap:9px;align-items:flex-start}
.sg-pop .verdict svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0;margin-top:2px}
.sg-pop .verdict.ok{background:rgba(78,201,138,.12);color:#8fe6b8;border:1px solid rgba(78,201,138,.4)}
.sg-pop .verdict.diff{background:rgba(226,59,59,.12);color:#ff9d92;border:1px solid rgba(226,59,59,.4)}
.sg-pop .verdict.partial{background:rgba(240,168,48,.12);color:#ffd58a;border:1px solid rgba(240,168,48,.4)}
.sg-pop .verdict.only_ours{background:rgba(179,154,146,.1);color:#b39a92;border:1px solid #3a2b28}
.sg-pop .act{display:flex;gap:7px;margin-top:14px;flex-wrap:wrap}
.sg-pop button{font-size:11px;padding:7px 12px;border-radius:8px;border:1px solid #3a2b28;background:#e23b3b;color:#fff;cursor:pointer;font-weight:700}
.sg-pop button.sec{background:#120e0d;color:#f6ece6}
.sg-inline{display:inline-flex;align-items:center;gap:5px;margin-left:8px;padding:4px 11px;border-radius:999px;font-size:10px;font-weight:700;line-height:1.5;cursor:pointer;border:1px solid;vertical-align:middle;background:#fff}
.sg-inline svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;display:block;flex-shrink:0}
.sg-inline:hover{filter:brightness(.96)}
.sg-st-ok{color:#15803d;border-color:#bbf7d0;background:#f0fdf4}
.sg-st-diff{color:#b91c1c;border-color:#fecaca;background:#fef2f2}
.sg-st-partial{color:#b45309;border-color:#fde68a;background:#fffbeb}
.sg-row-ok .characteristics__property{background:rgba(21,128,61,.06)!important;box-shadow:inset 3px 0 0 #22c55e}
.sg-row-diff .characteristics__property{background:rgba(185,28,28,.06)!important;box-shadow:inset 3px 0 0 #ef4444}
.sg-row-partial .characteristics__property{background:rgba(180,83,9,.06)!important;box-shadow:inset 3px 0 0 #f59e0b}
.sg-cell-ok{background:rgba(21,128,61,.07)!important;box-shadow:inset 3px 0 0 #22c55e}
.sg-cell-diff{background:rgba(185,28,28,.07)!important;box-shadow:inset 3px 0 0 #ef4444}
.sg-cell-partial{background:rgba(180,83,9,.07)!important;box-shadow:inset 3px 0 0 #f59e0b}
.compare-table-block__row.sg-cell-ok,.compare-table-block__row.sg-cell-diff,.compare-table-block__row.sg-cell-partial{background:none!important;box-shadow:none!important}
.compare-table-block__cell .sg-inline{margin:7px 0 0 0}
#sg-toast{pointer-events:auto;position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(16px);background:#241c1a;border:1px solid #e23b3b;color:#f6ece6;padding:12px 20px;border-radius:12px;font-size:13px;font-weight:600;opacity:0;visibility:hidden;transition:.25s;box-shadow:0 14px 40px rgba(0,0,0,.6);z-index:2147483647}
#sg-body .sg-more{padding:10px 14px;overflow-wrap:anywhere;border-top:1px solid #513a36}
#sg-body .sg-more summary{cursor:pointer;color:#ffc4a5;font-weight:700}
#sg-body .sg-more div{padding:8px 0;border-bottom:1px solid #41302c}
.sg-pop{box-sizing:border-box}
.sg-pop .val.sg-source-ok{border-color:#4ec98a}
.sg-pop .val.sg-source-partial{border-color:#f0a830}
.sg-pop .sg-caption,.sg-pop .sg-check{display:flex;align-items:center;gap:8px;font-weight:700}
.sg-pop .sg-caption{margin-top:7px;justify-content:space-between}
.sg-pop .sg-source-ok .sg-caption,.sg-pop .sg-check{color:#8fe6b8}
.sg-pop .sg-source-partial .sg-caption{color:#ffd58a}
.sg-pop .sg-source-diff .sg-caption{color:#ff9d92}
.sg-pop .sg-check{cursor:pointer;margin-right:auto}
.sg-pop .sg-check input{appearance:auto;position:static;width:18px;height:18px;opacity:1;accent-color:#34bb81;cursor:pointer}
.sg-pop .val small{color:#cdb6ac;display:block;margin-top:4px}
.sg-pop .val,.sg-pop .verdict span{white-space:pre-line;overflow-wrap:anywhere}
#sg-toast.show{opacity:1;visibility:visible;transform:translateX(-50%)}
`);
const stTitle = s => s === 'diff' ? 'Расхождение' : s === 'ok' ? 'Совпадает' : s === 'partial' ? 'Частичное совпадение' : 'Только у нас';
const stLabel = s => ({ ok: 'совпало', diff: 'расхождение', partial: 'частично', only_off: 'без соответствия у нас', only_ours: 'только у нас' })[s] || s;

const root = document.createElement('div');
root.id = 'sg-root';
root.innerHTML = '<button id="sg-toggle"><span class="led"></span><span id="sg-ttxt">Сверка Smeg v' + VER + '</span></button>' +
  '<div id="sg-panel"><div id="sg-head"><div class="logo">S</div><b>Smeg&nbsp;Сверка</b><span class="ver">v' + VER + '</span>' +
  '<span class="st" id="sg-st">idle</span><button id="sg-close" title="Закрыть">' + SVG.close + '</button></div><div id="sg-body"></div></div>' +
  '<div id="sg-toast"></div>';
document.body.appendChild(root);
const $ = id => document.getElementById(id);
const body = $('sg-body');
let lastReport = null, panelPops = [];
$('sg-toggle').onclick = () => { const p = $('sg-panel'); if (!p.classList.contains('open')) { p.classList.add('open'); if (!lastReport) runNow(); } else p.classList.remove('open'); };
$('sg-close').onclick = () => $('sg-panel').classList.remove('open');
let toastT = null;
function toast(m) { const t = $('sg-toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
function setSt(cls, txt) { const s = $('sg-st'); s.className = 'st ' + cls; s.textContent = txt; $('sg-toggle').className = cls; $('sg-ttxt').textContent = txt; }
function setBody(h) { body.innerHTML = h; }
function closePop() { document.querySelectorAll('.sg-pop').forEach(n => n.remove()); }
function makeInline(rec) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'sg-inline sg-st-' + rec.status;
  b.innerHTML = (SVG[rec.status] || SVG.info) + '<span>оф.</span>';
  b.title = stTitle(rec.status);
  b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); showPop(b, rec); };
  return b;
}
function showPop(anchor, rec) {
  closePop();
  const p = document.createElement('div');
  p.className = 'sg-pop sg-scroll';
  const hits=rec.hits||[rec];
  const title=rec.manual?'Подтверждено вручную':stTitle(rec.status);
  p.innerHTML='<b>'+esc(rec.name)+'</b><div class="lbl">У нас</div><div class="val">'+esc(rec.ours)+'</div>'+
    SOURCES.map(src=>{
      const hit=hits.find(r=>r.offSrc===src.name);
      if(!hit)return '<div class="lbl">'+esc(src.name)+'</div><div class="val">'+(rec.missing?.includes(src.name)?'Модель не найдена':'Нет сопоставленного поля')+'</div>';
      const label=hit.manual?'Подтверждено вручную':hit.combined?'Подтверждено по двум источникам':stTitle(hit.status);
      return '<div class="lbl">'+esc(src.name)+'</div><div class="val sg-source-'+hit.status+'">'+esc(hit.off)+
        '<div class="sg-caption">'+esc(label)+'<button type="button" class="sec cp" data-source="'+hits.indexOf(hit)+'">Копировать</button></div>'+
        (hit.explain?'<small>'+esc(hit.reason||hit.explain)+'</small>':'')+'</div>';
    }).join('')+
    '<div class="verdict '+rec.status+'">'+SVG[rec.status]+'<b>'+esc(title)+'</b></div>'+
    '<div class="act">'+(rec.token?'<label class="sg-check"><input type="checkbox" '+(rec.manual?'checked':'')+'> Совпадает</label>':'')+
    '<button type="button" class="sec cl">Закрыть</button></div>';
  p.querySelectorAll('.cp').forEach(button=>button.onclick=()=>{
    try {GM_setClipboard(hits[+button.dataset.source].off,'text');button.textContent='Скопировано';}
    catch {button.textContent='Ошибка копирования';}
  });
  const check=p.querySelector('input');
  if(check)check.onchange=()=>{
    try { GM_setValue(rec.token,check.checked); }
    catch {check.checked=!check.checked;toast('Не удалось сохранить отметку');return;}
    setManual(hits,check.checked);
    const top=body.scrollTop;
    const opened=[...body.querySelectorAll('.sg-src')].map(src=>[...src.querySelectorAll('details[open] summary')].map(el=>el.textContent.split(' · ')[0]));
    closePop();
    refreshReport();
    body.querySelectorAll('.sg-src').forEach((src,i)=>src.querySelectorAll('details').forEach(el=>{
      el.open=opened[i]?.includes(el.querySelector('summary').textContent.split(' · ')[0])||false;
    }));
    body.scrollTop=top;
    toast(check.checked?'Совпадение подтверждено':'Отметка снята');
  };
  document.body.appendChild(p);
  const r = anchor.getBoundingClientRect();
  p.style.left = scrollX + Math.max(8,Math.min(innerWidth - p.offsetWidth - 8,r.left)) + 'px';
  p.style.top = scrollY + Math.max(8,Math.min(r.bottom + 8,innerHeight - p.offsetHeight - 8)) + 'px';
  p.querySelector('.cl').onclick = closePop;
}
document.addEventListener('click', e => { if (!e.target.closest('.sg-pop,.sg-show,.sg-inline')) closePop(); });
window.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });

function renderSource(label, srcRes, rows) {
  const diffs = rows.filter(r => r.status === 'diff' && r.offSrc === (srcRes.ok ? srcRes.rec.name : null));
  const part = rows.filter(r => r.status === 'partial' && r.offSrc === (srcRes.ok ? srcRes.rec.name : null));
  const ok = rows.filter(r => r.status === 'ok' && r.offSrc === (srcRes.ok ? srcRes.rec.name : null)).length;
  let head = '<div class="sg-src-head"><span>' + esc(label) + '</span>';
  if (srcRes.ok) head += '<a href="' + esc(srcRes.rec.url) + '" target="_blank">открыть оф. ' + SVG.ext + '</a>';
  head += '</div>';
  if (!srcRes.ok) {
    return '<div class="sg-src">' + head + '<div class="sg-stats"><div class="sg-warn">Модель не найдена на этом источнике.' + (srcRes.tried ? '<br>' + esc(srcRes.tried.join(' · ')) : '') + '</div></div></div>';
  }
  const probs = diffs.concat(part);
  function register(r){
    panelPops.push(inlineResult(rows,r.name));
    return panelPops.length-1;
  }
  function details(status,title) {
    const list=rows.filter(r=>r.offSrc===srcRes.rec.name && r.status===status);
    if(!list.length)return '';
    return '<details class="sg-more"><summary>'+title+' · '+list.length+'</summary>'+
      list.map(r=>'<div><b>'+esc(r.name)+'</b>'+ (r.manual?'<button type="button" class="sg-btn" data-pop="'+register(r)+'">✓ Вручную · изменить</button>':'')+'<br>'+ (r.ours?esc(r.ours)+' → ':'')+esc(r.off)+
        (r.ours?'<br><small>'+esc(r.explain)+'</small>':'')+'</div>').join('')+'</details>';
  }
  const trs = probs.map(r => {
    const i = register(r);
    return '<tr class="' + r.status + '"><td class="f">' + esc(r.name) + '</td><td class="o">' + esc(r.ours || '—') + '</td><td>' + esc(r.off || '—') + '</td>' +
      '<td class="a"><button class="sg-inline sg-st-' + r.status + '" data-pop="' + i + '" title="' + stTitle(r.status) + '" style="margin:0">' + (SVG[r.status] || SVG.info) + '</button></td></tr>';
  }).join('');
  return '<div class="sg-src">' + head +
    '<div class="sg-stats"><div class="sg-chips"><span class="sg-chip diff"><i>расхожд.</i> ' + diffs.length + '</span><span class="sg-chip partial"><i>частично</i> ' + part.length + '</span><span class="sg-chip ok"><i>совпало</i> ' + ok + '</span></div></div>' +
    (probs.length ? '<table class="sg-table"><thead><tr><th>Поле</th><th>У нас</th><th>Оф.</th><th></th></tr></thead><tbody>' + trs + '</tbody></table>' : (ok?'<div class="sg-empty">В сопоставленных полях расхождений нет ✔</div>':'<div class="sg-empty">Нет сопоставленных полей</div>')) +
    details('ok','Совпадения') + details('only_off','Не сопоставлено с нашей карточкой') + '</div>';
}
function geoStrip(sources) {
  return '<div class="sg-geo"><span class="lbl">Наличие модели</span>' +
    SOURCES.map((s, i) => sources[i] && sources[i].ok ? '<span class="sg-loc hit">' + s.name.toUpperCase() + '</span>' : '<span class="sg-loc miss">' + s.name.toUpperCase() + '</span>').join('') + '</div>';
}
function renderReport() {
  if (!lastReport) return;
  panelPops = [];
  
  const blocks = SOURCES.map((s, i) => renderSource(s.name, lastReport.sources[i], lastReport.rows));
  setBody('<div class="sg-meta"><b>' + esc(lastReport.title) + '</b></div>' +
    '<div class="sg-meta">Модель: <b>' + esc(lastReport.models.join(' + ') || '—') + '</b> · полей у нас: ' + lastReport.nOurs + '</div>' +
    geoStrip(lastReport.sources) + blocks.join('') +
    '<div class="sg-actions"><button class="sg-btn" id="sg-csv">⬇ Скачать CSV</button></div>');
  $('sg-csv').onclick = exportCsv;
  body.querySelectorAll('[data-pop]').forEach(b => { b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); showPop(b, panelPops[+b.dataset.pop]); }; });
}

/* ============================ ПОДСВЕТКА ============================ */
function highlightCard(rows) {
  document.querySelectorAll('.characteristics__row').forEach(row => {
    row.classList.remove('sg-row-ok', 'sg-row-diff', 'sg-row-partial');
    row.querySelectorAll('.sg-inline').forEach(n => n.remove());
    const n = row.querySelector('.characteristics__name');
    if (!n) return;
    const name = txt(n).replace(/:$/, '');
    const rec = inlineResult(rows,name);
    if (!rec || rec.status === 'only_ours') return;
    row.classList.add(rec.status === 'diff' ? 'sg-row-diff' : rec.status === 'partial' ? 'sg-row-partial' : 'sg-row-ok');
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
    const a = card.querySelector('a.card-type-and-title[href]') || card.querySelector('a[href*="/smeg/"]');
    if (!a) return;
    const href = (a.href || '').split('?')[0];
    if (!/\.html$/i.test(href) || seen.has(href)) return;
    seen.add(href);
    const tEl = card.querySelector('.card-type-and-title__title');
    const title = clean((tEl && tEl.textContent) || a.getAttribute('title') || a.textContent);
    let models = modelFromSlug(new URL(href, location.origin).pathname);
    if (!models.length) models = modelsFromTitle(title);
    products.push({ href, title, models, specs: {} });
  });
  const N = products.length;
  if (!N) return { products: [], rows: [] };
  const rows = [];
  document.querySelectorAll(CMP_ROW).forEach(row => {
    const nEl = row.querySelector(CMP_NAME);
    if (!nEl) return;
    const name = clean(txt(nEl)).replace(/:$/, '');
    const cells = [...row.querySelectorAll(CMP_VAL)].slice(0, N);
    if (cells.length < N) return;
    cells.forEach((c, i) => { const v = fixPresence([...c.querySelectorAll('li')].map(txt).join('; ') || txt(c)); if (v && products[i].specs[name] == null) products[i].specs[name] = v; });
    rows.push({ name, cells });
  });
  return { products, rows };
}
function highlightCompare(parsed, packs) {
  document.querySelectorAll(CMP_ROW).forEach(r => { r.classList.remove('sg-cell-ok', 'sg-cell-diff', 'sg-cell-partial'); r.querySelectorAll(':scope > .sg-inline').forEach(n => n.remove()); });
  document.querySelectorAll(CMP_VAL).forEach(c => { c.classList.remove('sg-cell-ok', 'sg-cell-diff', 'sg-cell-partial'); c.querySelectorAll('.sg-inline').forEach(n => n.remove()); });
  parsed.rows.forEach(pr => {
    pr.cells.forEach((cell, i) => {
      const pack = packs[i]; if (!pack) return;
      const rec = inlineResult(pack.rows,pr.name);
      if (!rec || rec.status === 'only_ours') return;
      cell.classList.add(rec.status === 'diff' ? 'sg-cell-diff' : rec.status === 'partial' ? 'sg-cell-partial' : 'sg-cell-ok');
      cell.appendChild(makeInline(rec));
    });
  });
}

/* ============================ CSV ============================ */
const csvEsc = v => '"' + String(v == null ? '' : v).replace(/\r\n|\r|\n/g, ' / ').replace(/"/g, '""') + '"';
function exportCsv() {
  if (!lastReport) return toast('Нет данных');
  const head = ['URL', 'Модель', 'Название', 'Источник', 'Поле', 'У нас', 'Официально', 'Статус', 'Пояснение'];
  const lines = [head.map(csvEsc).join(';')];
  const push = (url, model, title, r) => lines.push([url, model, title, r.offSrc || '', r.name, r.ours, r.off, stLabel(r.status), r.explain || ''].map(csvEsc).join(';'));
  if (lastReport.type === 'product') lastReport.rows.forEach(r => push(lastReport.url, lastReport.models.join('+'), lastReport.title, r));
  else lastReport.items.forEach(it => it.rows.forEach(r => push(it.href, it.models.join('+'), it.title, r)));
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'smeg-spec-' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('CSV скачан');
}

/* ============================ ЗАПУСК ============================ */
async function runProduct() {
  const card = parseOurCard(document);
  const isSet = /\/complects\//.test(location.pathname) || /^Комплект/i.test(card.title);
  let models = modelFromSlug(location.pathname);
  if (!models.length) models = modelsFromTitle(card.title);
  if (isSet && models.length < 2) modelsFromTitle(card.title).forEach(m => { if (!models.includes(m)) models.push(m); });
  panelPops = [];
  setSt('wait', 'Сверка: ищу…');
  setBody('<div class="sg-meta">Модель: <b>' + esc(models.join(' + ') || '—') + '</b>' + (isSet ? ' · комплект' : '') + '</div><div class="sg-meta" id="sg-step">Проверка официальных сайтов…</div>');
  const step = m => { const e = $('sg-step'); if (e) e.textContent = m; };
  const sources = [];
  for (const m of models) {
    for (const src of SOURCES) {
      let r;
      try { r = await Promise.race([loadSource(src, m, step), new Promise(res => setTimeout(() => res({ ok: false, tried: ['timeout'] }), OVERALL_MS))]); }
      catch (e) { r = { ok: false, tried: [String(e)] }; }
      const exist = sources.find(x => x.srcId === src.id);
      if (!exist) sources.push(Object.assign({ srcId: src.id }, r));
      else if (r.ok && !exist.ok) Object.assign(exist, r);
    }
  }
  while (sources.length < SOURCES.length) sources.push({ ok: false, tried: [] });
  const rows = compareSpecs(card.specs, sources, [location.pathname,models]);
  const found = sources.filter(s => s.ok).map(s => s.rec.name);
  const missing = SOURCES.filter((s, i) => !(sources[i] && sources[i].ok)).map(s => s.name);
  rows.forEach(r => { r.found = found; r.missing = missing; });
  lastReport = { type: 'product', title: card.title, models, url: location.href, rows, sources, nOurs: Object.keys(card.specs).length };
  refreshReport();
  $('sg-panel').classList.add('open');
}
async function runCompare() {
  setSt('wait', 'Сверка: сравнение…');
  setBody('<div class="sg-meta">Читаю товары со страницы сравнения…</div>');
  let parsed = { products: [], rows: [] };
  for (let i = 0; i < 12; i++) { parsed = parseCompare(); if (parsed.products.length) break; await sleep(700); }
  if (!parsed.products.length) { setBody('<div class="sg-warn">Товары для сравнения не найдены.</div>'); setSt('', 'Сверка Smeg'); return; }
  const items = [];
  panelPops = [];
  for (let i = 0; i < parsed.products.length; i++) {
    const it = parsed.products[i];
    setBody('<div class="sg-meta">Товар ' + (i + 1) + '/' + parsed.products.length + ': <b>' + esc(it.models.join('+') || it.title) + '</b>…</div>');
    const sources = [];
    for (const src of SOURCES) {
      let best = { ok: false, tried: [] };
      for (const m of it.models) {
        const r = await loadSource(src, m);
        if (r.ok) { best = Object.assign({ srcId: src.id }, r); break; }
        best = Object.assign({ srcId: src.id }, r);
      }
      sources.push(best);
    }
    const found = sources.filter(s => s.ok).map(s => s.rec.name);
    const missing = SOURCES.filter((s, k) => !(sources[k] && sources[k].ok)).map(s => s.name);

    const rows = compareSpecs(it.specs, sources, [new URL(it.href).pathname,it.models]);
    rows.forEach(r => { r.found = found; r.missing = missing; });
    items.push({ href: it.href, title: it.title, models: it.models, rows, sources });
  }
  lastReport = { type: 'compare', items, parsed };
  refreshReport();
  $('sg-panel').classList.add('open');
}
function refreshReport(){
  panelPops=[];
  const items=lastReport.type==='product'?[lastReport]:lastReport.items;
  let anyD=0,anyP=0,nfAll=0;
  for(const it of items){
    if(it.sources.every(s=>!s.ok))nfAll++;
    for(const name of new Set(it.rows.filter(r=>r.ours).map(r=>r.name))){
      const status=inlineResult(it.rows,name)?.status;
      if(status==='diff')anyD++;
      if(status==='partial')anyP++;
    }
  }
  if(lastReport.type==='product'){
    highlightCard(lastReport.rows);
    renderReport();
  }else{
    highlightCompare(lastReport.parsed,items);
    renderCompare(items);
  }
  setSt(anyD?'diff':anyP?'partial':nfAll?'wait':'ok',[anyD?anyD+' расхожд.':'',anyP?anyP+' частич.':'',nfAll?nfAll+' не найдено':''].filter(Boolean).join(', ')||'Сверка завершена');
}
function renderCompare(items){
  setBody(items.map((it, k) => '<div class="sg-meta" style="margin-top:8px" data-ptn-model><b>' + esc(it.title) + '</b></div>' + geoStrip(it.sources) +
    SOURCES.map((s, i) => renderSource(s.name, it.sources[i], it.rows)).join('')).join('') +
    '<div class="sg-actions"><button class="sg-btn" id="sg-csv">⬇ Общий CSV</button></div>');
  $('sg-csv').onclick = exportCsv;
  body.querySelectorAll('[data-pop]').forEach(b => { b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); showPop(b, panelPops[+b.dataset.pop]); }; });
}
async function runNow() {
  $('sg-panel').classList.add('open');
  closePop();
  if (location.pathname.includes('/compare/')) await runCompare(); else await runProduct();
}
function init() {
  if (!location.hostname.includes('sm-rus.ru')) return;
  const isCard = /\/smeg\/.+\.html$/i.test(location.pathname);
  const isCmp = location.pathname.includes('/compare/');
  if (!isCard && !isCmp) return;
  try { GM_registerMenuCommand('Сверить со Smeg official', runNow); } catch (e) {}
  setSt('', 'Сверка Smeg v' + VER);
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
   const css=make('style','ptn-style',`#sg-panel[data-ptn],.ptn-restore{--a:#b72232;--t:#f6ece6;--p:#241c1a}
#sg-panel[data-ptn]{box-sizing:border-box!important;overflow:hidden!important;border-radius:17px!important;border:1px solid #4a3733!important;box-shadow:0 18px 62px #0005!important;flex-direction:column!important;font-family:system-ui,Arial,sans-serif!important;max-height:min(86dvh,900px)!important;width:min(790px,calc(100vw - 24px))!important;right:12px!important;}
#sg-panel[data-ptn].open,#sg-panel[data-ptn]#gcv-panel:not(.gcv-collapsed){display:flex!important}
#sg-panel[data-ptn].gcv-collapsed{width:auto!important;max-width:96vw!important}
#sg-panel[data-ptn].gcv-collapsed .ptn-bar,#sg-panel[data-ptn].ptn-down,#sg-panel[data-ptn] .ptn-hidden,#sg-panel[data-ptn] .ptn-bar [hidden]{display:none!important}
#sg-panel[data-ptn]>:first-child{flex:none!important;display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#2a1f1d!important;border-bottom:3px solid #b72232!important;padding:13px 15px!important;color:white!important}
#sg-panel[data-ptn]>:first-child :is(b,.logo,.gcv-title,strong,#ms3-summary-counts){color:white!important}
#sg-panel[data-ptn]>:first-child .logo,#sg-panel[data-ptn] :is(.gcv-run,#kb-run,#kd-run,.omk-run,#run){background:#b72232!important;color:white!important;border:none!important;border-radius:9px!important}
#sg-panel[data-ptn] .ptn-scroll{min-height:0;overflow:auto!important;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#b72232 transparent;overflow-wrap:anywhere}
#sg-panel[data-ptn] .ptn-bar{display:flex;flex-direction:column;flex:none;gap:8px;background:var(--p);padding:10px 12px;color:var(--t);border-bottom:1px solid #3a2b28}
#sg-panel[data-ptn] .ptn-line,#sg-panel[data-ptn] .ptn-links{display:flex;gap:6px;align-items:center;min-width:0;overflow-x:auto;scrollbar-width:thin}
#sg-panel[data-ptn] .ptn-line{flex-wrap:wrap}
#sg-panel[data-ptn] .ptn-line strong{margin-right:auto;letter-spacing:.07em;font:700 11px system-ui;color:inherit}
#sg-panel[data-ptn] button.ptn-btn,#sg-panel[data-ptn] button.ptn-link,#sg-panel[data-ptn] button.ptn-fold,.ptn-restore,.ptn-pop-jump{box-sizing:border-box;cursor:pointer;appearance:none;font:600 12px/1.35 system-ui!important;text-transform:none!important;white-space:nowrap;letter-spacing:normal;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;padding:7px 10px!important;border-radius:8px!important;color:var(--t)!important;background:transparent!important;border:1px solid #5c4640!important;height:auto!important;min-width:0}
#sg-panel[data-ptn] .ptn-links .ptn-btn{max-width:min(290px,70vw);overflow:hidden;text-overflow:ellipsis;display:block}
#sg-panel[data-ptn] .ptn-btn:hover,#sg-panel[data-ptn] .ptn-btn[aria-current=true],#sg-panel[data-ptn] button.ptn-link:hover,.ptn-restore,.ptn-pop-jump{background:#b72232!important;color:white!important;border-color:transparent!important}
#sg-panel[data-ptn] button.ptn-link{display:flex;margin-top:6px;gap:4px;padding:4px 7px!important;font-size:11px!important;color:#f0d7c7!important}
#sg-panel[data-ptn] button.ptn-fold{display:flex;width:100%;margin:12px 0 6px;justify-content:space-between;text-align:left;white-space:normal;background:var(--p)!important;border-left:4px solid #b72232!important;padding:12px!important;font-size:14px!important}
#sg-panel[data-ptn] .ptn-fold:after{content:'−';margin-left:8px;font-size:18px}
#sg-panel[data-ptn] .ptn-fold[aria-expanded=false]:after{content:'+'}
#sg-panel[data-ptn] .ptn-model-select{font:500 12px system-ui!important;max-width:100%;width:100%;height:32px!important;box-sizing:border-box;color:var(--t)!important;background:var(--p)!important;border:1px solid #57413c!important;padding:4px 8px;border-radius:7px}
.ptn-restore{position:fixed;right:14px;bottom:16px;z-index:2147483647;pointer-events:auto;box-shadow:0 6px 24px #0004;padding:12px 18px!important}
.ptn-pop-jump{margin:8px 0}
#sg-panel[data-ptn] table{overflow-wrap:anywhere}
#sg-panel[data-ptn] .gcv-list{max-height:none!important}
#sg-panel[data-ptn] .ptn-gcell{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px;border-bottom:1px solid #4a3733}
#sg-panel[data-ptn] .ptn-gcell small{display:block;color:#b39a92}
@media(max-width:600px),(max-height:520px){#sg-panel[data-ptn] .ptn-line strong{display:none}#sg-panel[data-ptn] .ptn-line{flex-wrap:nowrap}#sg-panel[data-ptn] .ptn-bar{gap:4px;padding:6px}#sg-panel[data-ptn] .ptn-fold{font-size:12px!important}#sg-panel[data-ptn] .ptn-scroll{padding:7px!important}#sg-panel[data-ptn]>:first-child{padding:7px!important;max-height:22dvh;overflow:auto}#sg-panel[data-ptn] .ptn-scroll table{min-width:480px}}

#sg-panel[data-ptn] .ptn-model-select{display:none}
#sg-panel[data-ptn] .ptn-links .ptn-btn{max-width:calc((100% - 18px)/4);min-width:min(100%,140px)}
#sg-panel[data-ptn] .ptn-links .ptn-btn:focus-visible,#sg-panel[data-ptn] .ptn-btn:focus-visible{outline:2px solid #b72232;outline-offset:-2px}
@media(max-width:680px){#sg-panel[data-ptn] .ptn-model-select{display:block}#sg-panel[data-ptn] .ptn-model-select+.ptn-links{display:none}}

#sg-panel[data-ptn] .ptn-links{position:relative}
#sg-panel[data-ptn] .ptn-scroll{scroll-padding-top:8px}
#sg-panel[data-ptn] .ptn-model-select:focus-visible{outline:2px solid #b72232}
#sg-panel[data-ptn] .ptn-line .ptn-btn:last-child{margin-left:auto}
#sg-panel[data-ptn] .ptn-fold:hover{border-color:#b72232!important}
#sg-panel[data-ptn] .ptn-scroll[class*="ptn-scroll"] table{font-variant-numeric:tabular-nums}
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
})({"brand": "SMEG", "id": "sg", "accent": "#b72232", "ink": "#2a1f1d", "light": false, "legacy": false, "version": "1.3.1", "file": "smeg-spec-cheker.user.js"});
