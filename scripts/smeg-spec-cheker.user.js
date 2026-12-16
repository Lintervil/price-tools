// ==UserScript==
// @name         Smeg: сверка характеристик (sm-rus ↔ smeg.com/ru + smeg-store)
// @namespace    sm.rus.spec-checker
// @version      1.0.0
// @description  Сверяет характеристики sm-rus.ru с официальными smeg.com/ru и smeg-store.ru. Подсветка расхождений на странице, попап с вердиктом, чипы «где найдено», CSV-отчёт, поддержка /compare/ и комплектов.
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

const VER = '1.0.0';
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
    const items = [...sd.querySelectorAll('li.detail-list__list__li')].map(li => clean(li.textContent)).filter(Boolean);
    if (items.length) specs[sub] = items.join('; ');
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
  for (const u of ['квт', 'мм', 'см', 'кг', 'вт', 'дб', 'гц', 'л', 'м', 'г']) if (s.includes(u)) return u;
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
  if (isYes(a) && !isNo(b) && !isYes(b)) return { status: 'ok', explain: 'оф. значение присутствует: «' + b + '»' };
  if (isNo(a) && !isNo(b) && !isYes(b)) return { status: 'diff', explain: 'у нас «нет», оф. указывает «' + b + '»' };
  // цвета
  if (synColor(a) !== na || synColor(b) !== nb) {
    if (synColor(a) === synColor(b)) return { status: 'ok', explain: 'цвета совпадают по синониму: ' + synColor(a) };
  }
  // числа с единицами
  const ta = toBase(a), tb = toBase(b);
  if (ta && tb && ta.u === tb.u) {
    const tol = Math.max(0.51, Math.abs(tb.n) * 0.01);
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
  if (na.includes(nb) || nb.includes(na)) return { status: 'ok', explain: 'частичное текстовое совпадение' };
  const fa = num1(na), fb = num1(nb);
  if (fa != null && fb != null && Math.abs(fa - fb) < 0.51) return { status: 'ok', explain: 'числа совпадают' };
  return { status: 'diff', explain: 'у нас «' + a + '», оф. «' + b + '»' };
}
function compareSpecs(ours, sources) {
  const rows = [];
  const merged = {};
  sources.forEach(s => { if (s.ok) Object.entries(s.rec.specs).forEach(([k, v]) => { if (!(normName(k) in merged)) merged[normName(k)] = { k, v, src: s.rec }; }); });
  Object.entries(ours).forEach(([ourName, ourVal]) => {
    const key = normName(ourName);
    const hit = merged[key] || (() => {
      for (const s of sources) {
        if (!s.ok) continue;
        const nm = officialNameFor(ourName, s.rec.specs);
        if (nm) return { k: nm, v: s.rec.specs[nm], src: s.rec };
      }
      return null;
    })();
    if (!hit) { rows.push({ name: ourName, ours: ourVal, off: '', offSrc: '', status: 'only_ours', explain: 'на официальных сайтах поля нет' }); return; }
    const r = compareField(ourName, ourVal, hit.v);
    rows.push({ name: ourName, ours: ourVal, off: hit.v, offSrc: hit.src.name, status: r.status, explain: r.explain });
  });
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
#sg-toast.show{opacity:1;visibility:visible;transform:translateX(-50%)}
`);
const stTitle = s => s === 'diff' ? 'Расхождение' : s === 'ok' ? 'Совпадает' : s === 'partial' ? 'Частичное совпадение' : 'Только у нас';
const stLabel = s => ({ ok: 'совпало', diff: 'расхождение', partial: 'частично', only_ours: 'только у нас' })[s] || s;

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
  const verdict = rec.status === 'ok' ? 'Совпадает' : rec.status === 'diff' ? 'Расхождение — проверьте, какое значение верное' : rec.status === 'partial' ? 'Частичное совпадение' : 'Только на нашем сайте';
  p.innerHTML = '<b>' + esc(rec.name) + '</b>' + (rec.offSrc ? ' <span style="color:#b39a92;font-size:10px">(' + esc(rec.offSrc) + ')</span>' : '') +
    '<div class="lbl">У нас</div><div class="val">' + esc(rec.ours || '—') + '</div>' +
    '<div class="lbl">Официально</div><div class="val off">' + esc(rec.off || '—') + '</div>' +
    '<div class="verdict ' + rec.status + '">' + (SVG[rec.status] || SVG.info) + '<span><b>' + verdict + '</b>' + (rec.explain ? '<br>' + esc(rec.explain) : '') + '</span></div>' +
    '<div class="lbl">Модель найдена</div><div class="sg-chips" style="margin-top:6px">' + (rec.found || []).map(f => '<span class="sg-loc hit">' + esc(f.toUpperCase()) + '</span>').join('') + (rec.missing || []).map(f => '<span class="sg-loc miss">' + esc(f.toUpperCase()) + '</span>').join('') + '</div>' +
    '<div class="act"><button class="cp">Копировать оф.</button><button class="sec cl">Закрыть</button></div>';
  document.body.appendChild(p);
  const r = anchor.getBoundingClientRect();
  p.style.left = Math.min(innerWidth - 450, Math.max(8, r.left + scrollX)) + 'px';
  p.style.top = Math.min(r.bottom + scrollY + 8, scrollY + innerHeight - 420) + 'px';
  p.querySelector('.cp').onclick = () => { try { GM_setClipboard(String(rec.off || ''), 'text'); } catch (e) {} p.querySelector('.cp').textContent = 'Скопировано ✓'; };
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
  const trs = probs.map(r => {
    const i = panelPops.length; panelPops.push(r);
    return '<tr class="' + r.status + '"><td class="f">' + esc(r.name) + '</td><td class="o">' + esc(r.ours || '—') + '</td><td>' + esc(r.off || '—') + '</td>' +
      '<td class="a"><button class="sg-inline sg-st-' + r.status + '" data-pop="' + i + '" title="' + stTitle(r.status) + '" style="margin:0">' + (SVG[r.status] || SVG.info) + '</button></td></tr>';
  }).join('');
  return '<div class="sg-src">' + head +
    '<div class="sg-stats"><div class="sg-chips"><span class="sg-chip diff"><i>расхожд.</i> ' + diffs.length + '</span><span class="sg-chip partial"><i>частично</i> ' + part.length + '</span><span class="sg-chip ok"><i>совпало</i> ' + ok + '</span></div></div>' +
    (probs.length ? '<table class="sg-table"><thead><tr><th>Поле</th><th>У нас</th><th>Оф.</th><th></th></tr></thead><tbody>' + trs + '</tbody></table>' : '<div class="sg-empty">Расхождений по этому источнику нет ✔</div>') + '</div>';
}
function geoStrip(sources) {
  return '<div class="sg-geo"><span class="lbl">Наличие модели</span>' +
    SOURCES.map((s, i) => sources[i] && sources[i].ok ? '<span class="sg-loc hit">' + s.name.toUpperCase() + '</span>' : '<span class="sg-loc miss">' + s.name.toUpperCase() + '</span>').join('') + '</div>';
}
function renderReport() {
  if (!lastReport) return;
  panelPops = [];
  const rowsBySrc = name => lastReport.rows.filter(r => r.offSrc === name);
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
    const name = clean(n.textContent).replace(/:$/, '');
    const rec = rows.find(r => normName(r.name) === normName(name));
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
    cells.forEach((c, i) => { const v = fixPresence(txt(c)); if (v && products[i].specs[name] == null) products[i].specs[name] = v; });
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
      const rec = pack.rows.find(r => normName(r.name) === normName(pr.name));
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
  const rows = compareSpecs(card.specs, sources);
  const found = sources.filter(s => s.ok).map(s => s.rec.name);
  const missing = SOURCES.filter((s, i) => !(sources[i] && sources[i].ok)).map(s => s.name);
  rows.forEach(r => { r.found = found; r.missing = missing; });
  highlightCard(rows);
  lastReport = { type: 'product', title: card.title, models, url: location.href, rows, sources, nOurs: Object.keys(card.specs).length };
  renderReport();
  const d = rows.filter(r => r.status === 'diff').length, p = rows.filter(r => r.status === 'partial').length, nf = sources.filter(s => !s.ok).length;
  setSt(nf === SOURCES.length ? 'wait' : d ? 'diff' : p ? 'partial' : 'ok', nf === SOURCES.length ? 'Сверка: не найдено' : d || p ? [d ? d + ' расхожд.' : '', p ? p + ' частич.' : ''].filter(Boolean).join(', ') : 'Сверка: совпало');
  $('sg-panel').classList.add('open');
}
async function runCompare() {
  setSt('wait', 'Сверка: сравнение…');
  setBody('<div class="sg-meta">Читаю товары со страницы сравнения…</div>');
  let parsed = { products: [], rows: [] };
  for (let i = 0; i < 12; i++) { parsed = parseCompare(); if (parsed.products.length) break; await sleep(700); }
  if (!parsed.products.length) { setBody('<div class="sg-warn">Товары для сравнения не найдены.</div>'); setSt('', 'Сверка Smeg'); return; }
  const items = [], packs = [];
  let anyD = 0, anyP = 0, nfAll = 0;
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
    if (sources.every(s => !s.ok)) nfAll++;
    const rows = compareSpecs(it.specs, sources);
    rows.forEach(r => { r.found = found; r.missing = missing; });
    anyD += rows.filter(r => r.status === 'diff').length;
    anyP += rows.filter(r => r.status === 'partial').length;
    packs.push({ rows });
    items.push({ href: it.href, title: it.title, models: it.models, rows, sources });
  }
  highlightCompare(parsed, packs);
  lastReport = { type: 'compare', items };
  // отчёт по первому товару + сводка
  setBody(items.map((it, k) => '<div class="sg-meta" style="margin-top:8px"><b>' + esc(it.title) + '</b></div>' + geoStrip(it.sources) +
    SOURCES.map((s, i) => renderSource(s.name, it.sources[i], it.rows)).join('')).join('') +
    '<div class="sg-actions"><button class="sg-btn" id="sg-csv">⬇ Общий CSV</button></div>');
  $('sg-csv').onclick = exportCsv;
  body.querySelectorAll('[data-pop]').forEach(b => { b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); showPop(b, panelPops[+b.dataset.pop]); }; });
  setSt(anyD ? 'diff' : anyP ? 'partial' : nfAll ? 'wait' : 'ok', [anyD ? anyD + ' расхожд.' : '', anyP ? anyP + ' частич.' : '', nfAll ? nfAll + ' не найдено' : ''].filter(Boolean).join(', ') || 'Сверка: совпало');
  $('sg-panel').classList.add('open');
}
async function runNow() {
  $('sg-panel').classList.add('open');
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
