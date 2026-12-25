// ==UserScript==
// @name         Smeg: сверка характеристик (sm-rus ↔ smeg.com/ru + smeg-store)
// @namespace    sm.rus.spec-checker
// @version      1.4.9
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

const VER = '1.4.9';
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
function putOfficial(specs, sections, name, value, group='') {
  name=clean(name).replace(/:$/,''); value=clean(value);
  if(!name||!value)return;
  let key=name;
  if(Object.prototype.hasOwnProperty.call(specs,key)){
    if(specs[key]===value && sections[key]===group)return;
    if(!group)return;
    key=name+' — '+group;
    if(Object.prototype.hasOwnProperty.call(specs,key))return;
  }
  specs[key]=value;
  sections[key]=group;
}
function iconEvidence(img, group='') {
  const alt=clean(img.getAttribute('alt')||img.getAttribute('data-original-title')||img.getAttribute('title'));
  const src=img.getAttribute('src')||img.getAttribute('data-src')||'';
  const code=(src.split('?')[0].split('/').pop()||'').replace(/\.[^.]+$/,'').replace(/_(?:web|\d+dpi)$/i,'').toUpperCase();
  const heading=alt.split(':')[0].trim();
  return {name:heading&&heading.length<=85?heading:'',code,group};
}
function productFormText(doc,url) {
  const values=[];
  const keep=x=>{x=clean(x);if(x&&x.length<=600&&!values.includes(x))values.push(x);};
  const model=String(url||'').split(/[?#]/)[0].replace(/\/$/,'').split('/').pop()?.toUpperCase()||'';
  const hasModel=x=>model&&String(x||'').toUpperCase().split(/[^A-Z0-9]+/).includes(model);
  for(const md of doc.querySelectorAll('meta[property="og:description"],meta[name="description"],meta[property="og:title"]')){
    const value=md.getAttribute('content');
    if(hasModel(value))keep(value);
  }
  for(const el of doc.querySelectorAll('[itemtype$="/Product"] [itemprop="description"]')){
    const scope=el.closest('[itemtype$="/Product"]');
    const sku=scope?.querySelector('[itemprop="sku"],[itemprop="model"],[itemprop="name"]');
    if(hasModel(sku?.getAttribute('content')||sku?.textContent))keep(el.getAttribute('content')||txt(el));
  }
  return values;
}
function parseSmegCom(html, url) {
  const doc = domOf(html);
  const root = doc.querySelector('#productFeatures') || doc.body;
  const specs = {}, sections = {}, icons = [];
  root.querySelectorAll('script,style').forEach(n => n.remove());
  const groupOf = el => clean(el.closest('.product-detail')?.querySelector('.product-detail__title')?.textContent);
  root.querySelectorAll('.detail').forEach(d => {
    const l = d.querySelector('.detail__label'), v = d.querySelector('.detail__txt');
    if (!l || !v) return;
    putOfficial(specs,sections,l.textContent,txt(v),groupOf(d));
  });
  root.querySelectorAll('.product-subdetail').forEach(sd => {
    const st = sd.querySelector('.product-detail__subtitle');
    const sub = st ? clean(st.textContent) : 'Список';
    const items = [...sd.querySelectorAll('li.detail-list__list__li')].map(li => {
      const icon=li.querySelector('img');
      return txt(li) || clean(icon?.title || icon?.alt).split(':')[0];
    }).filter(Boolean);
    if(items.length) {
      if(specs[sub] && sections[sub]===groupOf(sd)) specs[sub]=[specs[sub],...items].filter(Boolean).join('; ');
      else putOfficial(specs,sections,sub,items.join('; '),groupOf(sd));
    }
  });
  root.querySelectorAll('.product-detail .detail_icons img[alt]').forEach(img=>icons.push(iconEvidence(img,groupOf(img))));
  const h1 = doc.querySelector('h1');
  if (!Object.keys(specs).length) return null;
  return { source: 'smeg', name: 'smeg.com/ru', url, title: clean(txt(h1)) || clean(doc.title), formText: productFormText(doc,url), specs, sections, icons };
}
function parseSmegStore(html, url) {
  const doc = domOf(html);
  const specs = {}, sections = {}, icons = [];
  doc.querySelectorAll('tr.s-feature-column').forEach(tr => {
    const n = tr.querySelector('td.name .s-label span') || tr.querySelector('td.name');
    const v = tr.querySelector('td.value');
    if (!n || !v) return;
    const group=clean(tr.closest('.s-features-table--box-table')?.querySelector('.s-divider')?.textContent);
    putOfficial(specs,sections,n.textContent,v.textContent,group);
  });
  doc.querySelectorAll('tr.Product__features-item').forEach(tr => {
    const n = tr.querySelector('.Product__features-title'), v = tr.querySelector('.Product__features-value');
    if (!n || !v) return;
    putOfficial(specs,sections,n.textContent,v.textContent,'Дополнительная информация');
  });
  doc.querySelectorAll('.featImgBox--Item img[alt]').forEach(img=>{
    const item=iconEvidence(img);
    const heading=clean(img.closest('.featImgBox--Item')?.querySelector('.featImgBox--Title')?.textContent);
    icons.push({...item,name:heading||item.name});
  });
  const h1 = doc.querySelector('h1');
  if (!Object.keys(specs).length) return null;
  return { source: 'store', name: 'smeg-store.ru', url, title: clean(txt(h1)) || clean(doc.title), formText: productFormText(doc,url), specs, sections, icons };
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
const fieldKey = s => normName(s).replace(/[“”„]/g,'').replace(/\s*(?:,|\()\s*(?:к?вт(?:\s*\/\s*(?:год|цикл|ч))?|л(?:\s*\/\s*цикл)?|кг(?:\/сут(?:ки)?)?|см|мм|гц|дб(?:\s*\([аa]\))?|°[сc]|в|а|ч|мин\.?|мес\.?|шт\.?)\)?$/i,'').trim();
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
  const find=(...names)=>names.map(n=>keys.find(k=>fieldKey(k)===fieldKey(n))).find(Boolean);
  const val=k=>specs[k]||'';
  const row=(fields,off,r)=>{
    fields=fields.filter(Boolean);
    fields.forEach(k=>used.add(k));
    return {name,ours:value,off,offSrc:rec.name,...r,explain:[fields.join(' + '),r.explain].filter(Boolean).join(' · ')};
  };
  const yesMatch=ok=>equal(isNo(value)?!ok:ok);

  // Узкие смысловые правила. Сначала ищем подходящее поле/группу, затем
  // сравниваем значение. Вне тематического контекста совпадение числа/слова
  // не является доказательством.
  const normFeature=x=>normName(x).replace(/[“”„]/g,'').replace(/^(?:функция|режим|опция)\s+/,'').replace(/[-–—]/g,' ').replace(/\s+/g,' ').trim();
  const matchFeature=(a,b)=>normFeature(a)===normFeature(b);
  const candidatesOf=(...names)=>[...new Set(names.map(n=>find(n)).filter(Boolean))];
  const groupedKey=(group,...names)=>{
    const escaped=names.map(fieldKey);
    const matches=keys.filter(k=>escaped.includes(fieldKey(k.split(' — ')[0])));
    return matches.find(k=>group.test(rec.sections?.[k]||''))||matches.find(k=>!rec.sections?.[k]);
  };
  const displayFields=keys.filter(k=>/^функции на дисплее$|^функции дисплея$/i.test(fieldKey(k)));
  const featureGroups=keys.filter(k=>/^(?:функции приготовления|другие функции|другие опции|режимы приготовления|функции очистки|функции на дисплее|функции дисплея|программы|дополнительные опции|дополнительные функции)$/i.test(fieldKey(k)));
  const listed=(names,groups=featureGroups)=>groups.flatMap(k=>splitFeatures(val(k)).filter(v=>names.some(n=>matchFeature(n,v))).map(v=>({k,v})));
  const iconFor=(codes,names=[]) => (rec.icons||[]).find(i=>codes.includes(i.code)||names.some(n=>matchFeature(n,i.name)));
  const iconRow=(icon)=>row(['Пиктограмма: '+(icon.name||icon.code)],icon.name||icon.code,yesMatch(true));
  const present=(fields,description='')=>{
    fields=fields.filter(Boolean);
    if(!fields.length)return null;
    const positive=fields.some(k=>!isNo(val(k))&&clean(val(k))!==''&&clean(val(k))!=='0');
    const negative=fields.some(k=>isNo(val(k))||clean(val(k))==='0');
    return row(fields,fields.map(k=>k+' — '+val(k)).join('; '),
      positive&&negative?result('partial','Источники внутри карточки противоречат друг другу'):yesMatch(positive));
  };
  const directNumeric=(k,unit='')=>k ? row([k],val(k),numeric(nums(value),nums(val(k)),unit)) : null;
  const cat=normName(val(find('семейство продуктов'))+' '+rec.title);
  const fridge=/холодильник|морозильник|refrigerator|freezer/.test(cat)||!!find('сумма объемов морозильников','тип компрессора','тип охлаждения');
  const dish=/посудомоеч|dishwasher/.test(cat)||!!find('температура мойки','количество комплектов посуды','загрузка, комплектов');
  // Варочные центры: различаем источник нагрева, тип поверхности и тип духовки.
  // В таблице SMEG две строки с одним названием "Тип варочной панели":
  // технология (индукция/газ) и источник энергии (электричество/газ).
  const baseKey=k=>fieldKey(k.split(' — ')[0]);
  const allFields=(...labels)=>keys.filter(k=>labels.map(fieldKey).includes(baseKey(k)));
  const hood=/вытяжка|cooker hood|range hood|\bhood\b/.test(cat)||!!find('тип вытяжки');
  if(hood){
    const uncertain=msg=>({...result('partial',msg),unconfirmed:true});
    const group=k=>rec.sections?.[k]||k.split(' — ')[1]||'';
    const model=String(rec.url||'').split(/[?#]/)[0].replace(/\/$/,'').split('/').pop()?.toUpperCase()||'';
    // Только проверенные монтажные чертежи (максимум, язык PDF, минимум, глубина).
    const drawings={
      KBT600XE:[1080,'en-ZW'],KBT700XE:[1080,'en-ZW'],KBT900XE:[1080,'en-ZW'],KBT1200XE:[1080,'en-ZW'],
      KBT600VE:[1075,'en-ZW',null,470],KBT900VE:[1075,'en-GB',null,470],
      KIV90XE:[1080,'en-GB',870]
    };
    const d=drawings[model];
    const drawingUrl=d?'https://pi-exchange.smeg.it/catalog/'+model+'/'+d[1]+'#page=3':'';
    const speed=t=>{
      const n=normName(t);
      if(/интенсивн|турбо|\bboost\b/.test(n))return 99;
      const d=n.match(/(?:^|\s)([1-9])\s*(?:[-–—]\s*(?:я|й|ая|ой|го|ую))?\s*скорост(?:ь|и)|\bspeed\s*([1-9])\b/);
      if(d)return +(d[1]||d[2]);
      const words=['перв','втор','треть','четверт','пят'];
      const i=words.findIndex(w=>new RegExp(w+'\\S*\\s+скорост').test(n));
      return i<0?0:i+1;
    };
    const fieldSpeed=k=>speed(group(k))||speed(baseKey(k));
    const ownKey=key.replace(/\s*(?:,|\()\s*(?:м[³ᶟ3]|m[³ᶟ3])\s*\/\s*(?:ч|h)\)?$/i,'').trim();
    const namedSpeed=speed(ownKey);
    const stepLabel=n=>n===99?'Интенсивный режим':n+'-я скорость';
    const bySpeed=(fs,n)=>fs.find(k=>fieldSpeed(k)===n);
    const measured=(k,unit,why='',extra=[])=>{
      const r=numeric(nums(value),nums(val(k)),unit);
      return row([k,...extra],val(k),{...r,explain:[why,r.explain].filter(Boolean).join(' · ')});
    };
    if(key==='освещение'||key==='тип освещения'){
      const k=find('тип подсветки','тип освещения','тип ламп подсветки');
      if(!k)return null;
      const lamp=x=>/светодиод|\bled\b/.test(normName(x))?'led':/галоген/.test(normName(x))?'halogen':/накаливан/.test(normName(x))?'incandescent':'';
      const a=lamp(value),b=lamp(val(k));
      return row([k],val(k),a&&b?equal(a===b,'Тип освещения'):compareField(name,value,val(k)));
    }
    if(/^(?:максимальный )?уровень шума(?:\b|$|\s)/.test(ownKey)){
      // В IEC один и тот же заголовок повторяется в каждой секции скорости.
      const fields=keys.filter(k=>/^уровень шума(?:\s|$|\()/.test(baseKey(k))&&nums(val(k)).length===1);
      const n=namedSpeed||1;
      if(/^максимальный уровень шума/.test(ownKey)&&!namedSpeed){
        const max=find('максимальный уровень шума');
        if(max)return measured(max,'дБ','Максимальный уровень шума');
        return null;
      }
      const k=bySpeed(fields,n);
      if(k)return measured(k,'дБ',stepLabel(n));
      // Декларируемый минимум/максимум — резерв, только если нет IEC данной скорости.
      const fallback=n===1?find('акустическое давление на минимальной скорости','уровень шума на минимальной скорости'):n===99?find('акустическое давление при интенсивном режиме'):null;
      if(fallback)return measured(fallback,'дБ',stepLabel(n)+' (энергетическая маркировка; IEC по скорости не указан)');
      return null;
    }
    if(/^(?:максимальная )?производительность(?:\s|$|\()/.test(ownKey)){
      const rates=keys.filter(k=>/^(?:максимальная )?производительность(?:\s|$|\()/.test(baseKey(k))&&fieldSpeed(k)&&nums(val(k)).length===1&&!/^производительность (?:в|при) интенсивном режиме$/.test(baseKey(k)));
      const regular=rates.filter(k=>fieldSpeed(k)!==99).sort((a,b)=>fieldSpeed(b)-fieldSpeed(a));
      const boost=bySpeed(rates,99);
      const qb=allFields('производительность в интенсивном режиме','производительность при интенсивном режиме').find(k=>num1(val(k))>0);
      const qm=allFields('производительность на максимальной скорости').find(k=>num1(val(k))>0);
      const free=keys.find(k=>baseKey(k)==='максимальная производительность'&&!fieldSpeed(k)&&num1(val(k))>0);
      const explicitFree=/свободн.*(?:выход|отвод)|free outlet/.test(ownKey);
      if(explicitFree)return free?measured(free,'м³/ч','Свободный выход воздуха'):null;
      if(namedSpeed){
        const k=bySpeed(rates,namedSpeed);
        if(k)return measured(k,'м³/ч',stepLabel(namedSpeed));
        if(namedSpeed===99&&qb)return measured(qb,'м³/ч','Интенсивный режим (энергетическая маркировка)');
        return null;
      }
      const maxRegular=/на максимальной скорости/.test(ownKey);
      const minRegular=/на минимальной скорости/.test(ownKey);
      const iecOnly=/\biec\b/i.test(ownKey);
      if(minRegular){
        const k=bySpeed(rates,1)||find('производительность на минимальной скорости');
        return k?measured(k,'м³/ч','1-я скорость'):null;
      }
      // Общая максимальная производительность = Qboost при наличии boost,
      // иначе Qmax. Не путаем с free outlet и скоростью 1.
      const useBoost=!maxRegular&&(qb||boost);
      const declared=useBoost?qb:qm;
      const iec=useBoost?boost:regular[0];
      const k=iecOnly?(iec||declared):(declared||iec);
      if(k){
        const count=find('количество скоростей');
        const intensity=find('интенсивный режим','интенсивная скорость');
        const missingBoost=!maxRegular&&!useBoost&&intensity&&isYes(val(intensity));
        const incomplete=!declared&&iec&&fieldSpeed(iec)!==99&&(count?num1(val(count))>fieldSpeed(iec):fieldSpeed(iec)===1);
        if(missingBoost||incomplete)return row([k],val(k),uncertain(missingBoost?'Указан максимум обычного режима, производительность интенсивного не подтверждена':'Найдена только первая скорость, общий максимум не подтверждён'));
        const why=useBoost?'Интенсивный режим':declared?'Максимальная обычная скорость':stepLabel(fieldSpeed(k));
        const alt=declared&&iec&&declared!==iec&&num1(val(declared))!==num1(val(iec))? (k===declared?iec:declared):null;
        const note=alt?' · '+(k===declared?'IEC ('+stepLabel(fieldSpeed(iec))+')':'Энергетическая маркировка')+': '+val(alt):'';
        return measured(k,'м³/ч',why+(k===declared?' (энергетическая маркировка)':' (данные скорости)')+note,alt?[alt]:[]);
      }
      if(free)return row([free],val(free),uncertain('Указана производительность свободного выхода; нормированный максимум по скоростям не найден'));
      return null;
    }
    // Не используем номинальную мощность из секций отдельных скоростей
    // для поля мощности подключения прибора.
    if(key==='мощность подключения'||key==='мощность подключения к электричеству'){
      const k=allFields('мощность подключения','номинальная мощность','присоединительная мощность').find(k=>!fieldSpeed(k)&&(/электрич.*подключен|электроподключен/i.test(group(k))||baseKey(k)!=='номинальная мощность'));
      if(k){
        const a=powerUnit(name)||powerUnit(value),b=powerUnit(k)||powerUnit(val(k))||(rec.source==='store'?'вт':'');
        if(a&&b)return row([k],val(k),numeric(nums(value).map(n=>scale(n,a)),nums(val(k)).map(n=>scale(n,b)),'Вт'));
      }
      return null;
    }
    // У стеклянных KBT600VE/KBT900VE полный выступ стекла 470 мм на чертеже,
    // даже если логистическая таблица указывает 450 мм.
    if(key==='глубина'&&d?.[3]){
      const u=lengthUnit(value)||lengthUnit(name);
      const n=nums(value);
      if(u&&n.length===1){
        const localMm=scale(n[0],u);
        const k=allFields('глубина изделия','глубина продукта','глубина').find(k=>!/упаков|ниша/i.test(group(k)));
        if(localMm===d[3])return row(['Монтажная схема '+model,k],d[3]+' мм',result('ok','Полная глубина по чертежу; в логистике может быть 450 мм · '+drawingUrl));
      }
    }
    if(key==='высота'||/^(?:максимальная|минимальная) высота(?: вытяжки| с коробом)?$/.test(key)||key==='высота с коробом'){
      const all=keys.find(k=>/^(размеры|габариты)( изделия| продукта)?( \([вшгхx× ]+\))?$/.test(baseKey(k))&&nums(val(k)).length===3);
      const body=allFields('высота изделия','высота продукта','высота').find(k=>!fieldSpeed(k)&&!/упаков|ниша/i.test(group(k)));
      const bkey=body||all;
      const bu=bkey&&(lengthUnit(val(bkey))||lengthUnit(bkey)||(rec.source==='store'?'мм':''));
      const bn=body?num1(val(body)):all?nums(val(all))[(normName(all).match(/([вшг])\s*[xх×]\s*([вшг])\s*[xх×]\s*([вшг])/)?.slice(1).join('')||'вшг').indexOf('в')]:null;
      const bmm=bu&&bn!=null?scale(bn,bu):null;
      const au=lengthUnit(value)||lengthUnit(name);
      const amm=au&&nums(value).length===1?scale(num1(value),au):null;
      const max=allFields('максимальная высота','максимальная высота вытяжки','максимальная высота с коробом','высота с коробом','высота с воздуховодом','высота вытяжки с коробом').find(k=>!fieldSpeed(k));
      const min=allFields('минимальная высота','минимальная высота вытяжки','минимальная высота с коробом').find(k=>!fieldSpeed(k));
      const explicitMin=/^минимальная/.test(key), explicitMax=/^максимальная|с коробом/.test(key);
      const heightRow=(k,v,why,mm,extra=[])=>row([k,...extra],v,amm==null?uncertain('Единицы/значение высоты не уточнены'): {...numeric([amm],[mm],'мм'),explain:why+' · '+amm+' и '+mm+' мм'});
      const chosen=explicitMin?min:max;
      if(chosen){
        const u=lengthUnit(val(chosen))||lengthUnit(chosen)||(rec.source==='store'?'мм':'');
        if(u&&nums(val(chosen)).length===1)return heightRow(chosen,val(chosen),'Полная высота вытяжки',scale(num1(val(chosen)),u));
      }
      // Монтажный габарит не равен высоте корпуса из логистической таблицы.
      if(d&&amm!=null&&(!explicitMin||d[2])){
        const target=explicitMin?d[2]:d[0];
        const src=drawingUrl;
        const note='По монтажной схеме '+(explicitMin?'минимальная':'максимальная')+' высота с коробом '+target+' мм'+(bmm!=null?'; в таблице '+bmm+' мм':'')+' · '+src;
        // Оба строго документированных габарита допустимы только для поля
        // без уточнения, при этом поясняем, какая именно высота приведена.
        if(!explicitMax&&!explicitMin&&bmm===amm)return heightRow(bkey,bmm+' мм','Высота по таблице; максимальная с коробом '+d[0]+' мм · '+src,bmm);
        return heightRow('Монтажная схема '+model,target+' мм',note,target,bkey?[bkey]:[]);
      }
      if(explicitMin||explicitMax)return bkey?row([bkey],val(bkey),uncertain('Полная/предельная высота с коробом отдельно не указана; требуется монтажная схема')):null;
      // Для настенной/островной модели с коробом расхождение "высота"
      // vs логистика не означает автоматически ошибку карточки.
      const type=normName(val(find('тип вытяжки'))+' '+val(find('дизайн')));
      if(bmm!=null&&amm!=null&&amm>bmm&&/настенн|островн|t-образ|т-образ|камин|купольн|decorative|island/.test(type)&&!/встраива|выдвижн|телескопическ.*встроен/.test(type))
        return row([bkey],bmm+' мм',uncertain('Указана высота продукта; полная высота с коробом не подтверждена. Проверить монтажную схему.'));
      // Для встроенной вытяжки без короба сохраняется обычное сравнение размеров.
    }
  }
  const cooker=/варочн.*центр|cooker|range cooker/.test(cat)||!!find('конфигурация плиты','количество духовок','тип основной духовки');
  const oven=cooker||/духов|oven/.test(cat);
  const hobList=/^(?:дополнительные )?(?:функции|опции|функции и опции) (?:(?:индукционной|электрической|стеклокерамической|газовой) )?варочной (?:панели|поверхности)$/.test(key);
  if(hobList){
    // Каждый пункт списка — отдельная заявленная возможность. Поиск сначала по
    // названию (включая настоящее официальное написание), затем по проверенным
    // синонимам и только затем по списку функций самой варочной панели.
    const normalize=x=>normFeature(x).replace(/^(?:функция|опция|режим)\s+/,'').replace(/^(?:автоматические)\s+/,'автоматическое ').trim();
    const groups=[
      ['автоматическое отключение при перегреве','защита от перегрева','автоотключение при перегреве'],
      ['автоматическое распознавание посуды','автоматическое определение посуды','автоматическое определение наличия посуды','автоматическое определение диаметра посуды','автоматические определение диаметра посуды','распознавание посуды','определение диаметра посуды'],
      ['акустический сигнал окончания приготовления','акустический сигнал в конце приготовления','звуковой сигнал окончания приготовления','звуковой сигнал в конце приготовления'],
      ['индикация выбранной зоны','индикация выбранной конфорки','индикация активной зоны'],
      ['индикация остаточного тепла','индикатор остаточного тепла','индикаторы остаточного тепла'],
      ['индикация минимального диаметра посуды','индикатор минимального диаметра посуды'],
      ['автоматическое отключение при проливании','защита при проливании','защита от перелива','защита от проливания','автоматическое отключение при переливе'],
      ['блокировка управления от детей','блокировка управления','защита от детей','блокировка от детей'],
      ['пауза','опция пауза','функция пауза','stop & go','stop&go','pause'],
      ['поддержание тепла','функция поддержание тепла','режим поддержания тепла','keep warm'],
      ['объединение зон нагрева','объединение зон','объединение двух зон','опция объединения двух зон (мост)','объединение двух зон (мост)','объединение зон нагрева (bridge)','объединение зон (bridge)','мост','bridge','функция bridge'],
      ['режим ограничения мощности','ограничение мощности','ограничение потребляемой мощности','режим ограничения потребляемой мощности','eco-logic','эко-логик','режим энергосбережения (eco-logic)'],
      ['режим ограничения мощности - пошаговый','пошаговое ограничение мощности','режим ограничения мощности пошаговый'],
      ['автоматическая синхронизация с вытяжками','синхронизация с вытяжкой','автоматическое управление вытяжкой','автовентиляция','auto-vent','autovent'],
      ['booster','интенсивный режим (booster)','интенсивный режим booster','работа на максимальной мощности (booster)','усиление мощности','максимальный нагрев','power boost','количество зон приготовления с функцией максимальный нагрев','количество зон приготовления с функцией booster'],
      ['double booster','двойной booster','двойной максимальный нагрев'],
      ['быстрый старт'],
      ['быстрый выбор уровня приготовления'],
      ['индикация оставшегося времени','индикация времени до конца приготовления'],
      ['таймер окончания приготовления','таймер отключения конфорок','таймер автоматического отключения конфорок'],
      ['поминутный таймер','таймер поминутный'],
      ['система автоматического отключения','автоматическое отключение с использованием остаточного тепла']
    ].map(a=>a.map(normalize));
    const aliases=item=>{
      const n=normalize(item),family=groups.find(a=>a.includes(n));
      return new Set(family||[n]);
    };
    const hobSection=k=>/варочн.*(?:панел|поверхност)|конфорк|зоны приготовления/i.test(rec.sections?.[k]||k.split(' — ')[1]||'');
    const ovenSection=k=>/духов|камера духов/i.test(rec.sections?.[k]||k.split(' — ')[1]||'');
    const hobOnly=!cooker&&(/варочн.*(?:панел|поверхност)|hob/.test(cat)||!!find('количество индукционных зон приготовления','количество зон приготовления'));
    const items=[...new Set(splitFeatures(value))];
    const fields=new Set(),shown=[],missing=[],denied=[],conflicts=[],notes=[];
    for(const item of items){
      const names=aliases(item), n=normalize(item);
      const signal=names.has('акустический сигнал окончания приготовления');
      let matches=keys.filter(k=>names.has(normalize(baseKey(k)))&&(signal||!ovenSection(k)));
      const preferred=matches.filter(hobSection);
      if(preferred.length)matches=preferred;
      else if(cooker&&!signal&&!groups.some(g=>g.includes(n)))matches=matches.filter(k=>!rec.sections?.[k]||hobSection(k));
      const isCount=k=>/^(?:количество зон приготовления с функцией|таймер окончания приготовления|таймер поминутный)$/.test(normalize(baseKey(k)))||/^(?:количество зон приготовления с функцией)/.test(normalize(baseKey(k)));
      const isSteps=k=>/ограничени[ея] мощности.*пошагов/.test(normalize(baseKey(k)));
      const positive=matches.filter(k=>isYes(val(k))||(isCount(k)&&num1(val(k))>0)||(isSteps(k)&&nums(val(k)).some(x=>x>0)));
      const negative=matches.filter(k=>!(signal&&ovenSection(k))&&(isNo(val(k))||(isCount(k)&&num1(val(k))===0)));
      const listFields=keys.filter(k=>{
        const f=baseKey(k);
        return /^(?:функции|опции|режимы)(?: индукционной| электрической)? варочной (?:панели|поверхности)$/.test(f)||
          (hobOnly&&!ovenSection(k)&&/^(?:функции|опции|программы|режимы|другие опции|дополнительные функции)$/.test(f));
      });
      const inLists=listFields.flatMap(k=>splitFeatures(val(k)).filter(v=>names.has(normalize(v))).map(v=>({k,v})));
      // Для неизвестных особенностей — только точное совпадение в названной
      // характеристике или тематическом списке; случайные числа/«Да» не доказательство.
      if(positive.length||negative.length||inLists.length){
        [...positive,...negative,...inLists.map(x=>x.k)].forEach(k=>fields.add(k));
        if(negative.length&&(positive.length||inLists.length))conflicts.push(item);
        else if(negative.length)denied.push(item);
        const desc=[...positive,...negative].map(k=>clean(k.split(' — ')[0])+' — '+val(k)).concat(inLists.map(x=>x.v));
        shown.push(desc.join(', '));
        if(signal&&positive.length&&positive.every(ovenSection))notes.push('Акустический сигнал указан в разделе духовки');
      }else missing.push(item);
    }
    if(!fields.size)return null;
    const message=[
      'Подтверждено '+(items.length-missing.length-denied.length-conflicts.length)+' из '+items.length,
      denied.length?'Указано отсутствие: '+denied.join(', '):'',
      conflicts.length?'Противоречивые данные: '+conflicts.join(', '):'',
      missing.length?'Не найдено: '+missing.join(', '):'',
      ...notes
    ].filter(Boolean).join('. ');
    const status=denied.length?'diff':missing.length||conflicts.length?'partial':'ok';
    // Не скрываем явное противоречие объединением двух источников.
    return row([...fields],shown.join('; '),{...result(status,message),...(conflicts.length||denied.length?{}:{unverified:missing})});
  }

  const scope=k=>normName(k+' '+(rec.sections?.[k]||''));
  const secondaryOven=k=>/втор(?:ая|ой|ую)|2[- ]?я|2[- ]?й|дополнительн.*духов|треть.*духов/.test(scope(k));
  const mainOven=k=>/основн.*духов|главн.*духов|1[- ]?я духов|первая духов/.test(scope(k));
  const ovenField=(...labels)=>{
    const fields=allFields(...labels).filter(k=>!secondaryOven(k)&&!/варочн.*панел|морозильн|холодильн/i.test(rec.sections?.[k]||''));
    const main=fields.filter(mainOven);
    const pick=main.length?main:fields;
    // Если есть дубли в одной духовке с разными значениями, не берём первый вслепую.
    if(!pick.length||new Set(pick.map(k=>normName(val(k)))).size>1)return null;
    return pick[0];
  };
  if(cooker){
    const typeOf=x=>{
      x=normName(x);
      if(/комбинир|mixed|dual fuel|газ.*электр|электр.*газ/.test(x))return 'mixed';
      if(/индукц|induction/.test(x))return 'induction';
      if(/стеклокерами|ceramic/.test(x))return 'ceramic';
      if(/газ|gas/.test(x))return 'gas';
      if(/электр|electric/.test(x))return 'electric';
      return '';
    };
    const typeText={mixed:'Комбинированный',induction:'Индукционная',ceramic:'Стеклокерамическая',gas:'Газовый',electric:'Электрический'};
    const configs=allFields('конфигурация плиты','конфигурация варочного центра','тип плиты');
    const config=configs.find(k=>['electric','gas','mixed'].includes(typeOf(val(k))));
    const hobFields=allFields('тип варочной панели','тип панели','тип варочной поверхности','источник питания варочной панели');
    const hobTech=hobFields.filter(k=>['induction','ceramic','gas','mixed'].includes(typeOf(val(k))));
    const hobTypes=[...new Set(hobTech.map(k=>typeOf(val(k))))];
    const hobEnergy=hobTypes.length===1?({induction:'electric',ceramic:'electric',gas:'gas',mixed:'mixed'}[hobTypes[0]]):
      hobFields.some(k=>typeOf(val(k))==='electric')?'electric':'';
    const explicitOven=ovenField('тип духового шкафа','тип прибора духовки','источник питания духовки','тип основной духовки','тип духовки');
    let ovenEnergy=explicitOven&&['gas','electric'].includes(typeOf(val(explicitOven)))?typeOf(val(explicitOven)):'';
    const source=allFields('источник питания').find(k=>['electric','gas','mixed'].includes(typeOf(val(k))));
    const conf=config?typeOf(val(config)):'';
    const chamberHeat=['мощность нижнего нагревательного элемента','мощность кольцевого нагревательного элемента','мощность верхнего нагревательного элемента'].map(n=>ovenField(n)).find(k=>k&&num1(val(k))>0);
    if(!ovenEnergy){
      if(conf==='electric'||conf==='gas')ovenEnergy=conf;
      else if(conf==='mixed'&&hobEnergy==='gas')ovenEnergy='electric';
      else if(conf==='mixed'&&hobEnergy==='electric')ovenEnergy='gas';
      else if(chamberHeat&&num1(val(chamberHeat))>0&&explicitOven&&!/газ/i.test(val(explicitOven)))ovenEnergy='electric';
      else if(source&&typeOf(val(source))==='electric'&&hobEnergy==='electric'&&explicitOven&&!/газ/i.test(val(explicitOven)))ovenEnergy='electric';
    }
    const show=(fields,display,ok,explain)=>row([...new Set(fields.filter(Boolean))],display,equal(ok,explain));
    if(key==='вид'&&['electric','gas','mixed'].includes(typeOf(local))){
      const combined=conf||(hobEnergy&&ovenEnergy?(hobEnergy===ovenEnergy?hobEnergy:'mixed'):'');
      if(!combined)return null;
      return show(config?[config]:[...hobFields,source,explicitOven,chamberHeat],typeText[combined],typeOf(local)===combined,'Конфигурация варочного центра');
    }
    if(key==='тип панели'||key==='тип варочной панели'){
      const want=typeOf(local);
      if(want==='electric'&&hobEnergy)return show(hobFields,typeText[hobEnergy],hobEnergy==='electric','Источник нагрева варочной панели');
      if(want&&hobTypes.length===1)return show(hobTech,typeText[hobTypes[0]],want===hobTypes[0],'Технология варочной панели');
      if(want&&hobTypes.length>1)return row(hobTech,hobTech.map(k=>val(k)).join('; '),result('partial','Указано несколько технологий панели'));
      return null;
    }
    if(key==='тип духового шкафа'&&['electric','gas'].includes(typeOf(local))){
      if(!ovenEnergy)return null;
      const fields=[explicitOven,...(config?[config]:[...hobFields,source,chamberHeat])];
      return show(fields,typeText[ovenEnergy],typeOf(local)===ovenEnergy,'Источник нагрева духовки; не тип варочной панели');
    }
  }
  if(key==='переключатели'){
    // Каждый заявленный вид управления проверяем отдельно. Стиль ручек
    // ("Классика") сам по себе не тип, но название поля "Поворотные переключатели" — доказательство.
    const controlType=x=>{
      x=normName(x);const types=[];
      if(/поворот|rotary|knob/.test(x))types.push('Поворотные');
      if(/сенсор|touch/.test(x))types.push('Сенсорные');
      if(/кнопочн|механическ.*кнопк|^кнопки$|push.button/.test(x))types.push('Кнопочные');
      return types;
    };
    const expected=[...new Set(splitFeatures(value).flatMap(controlType))];
    if(expected.length){
      const fields=allFields('переключатели','поворотные переключатели','сенсорные переключатели','тип управления','управление','элементы управления','тип переключателей','дисплей','тип дисплея');
      const evidence=new Map(),denied=new Map();
      for(const k of fields){
        if(!clean(val(k)))continue;
        if(isNo(val(k))||clean(val(k))==='0'){
          for(const t of controlType(k))denied.set(t,k);
          continue;
        }
        const got=controlType(k+' '+val(k));
        for(const t of got){
          if(!evidence.has(t))evidence.set(t,[]);
          evidence.get(t).push(k);
        }
      }
      const digi=iconFor(['DISPLAY_NAME_DIGISCREEN'],['DigiScreen']);
      if(digi)for(const t of ['Поворотные','Сенсорные']){
        if(!evidence.has(t))evidence.set(t,[]);
        evidence.get(t).push('Пиктограмма: DigiScreen');
      }
      const verified=expected.filter(x=>evidence.has(x)),missing=expected.filter(x=>!evidence.has(x));
      const negative=expected.filter(x=>denied.has(x));
      if(!verified.length&&!negative.length)return null;
      const matchedFields=[...new Set([...verified.flatMap(t=>evidence.get(t)),...negative.map(t=>denied.get(t))])];
      if(negative.length)return row(matchedFields,[...verified,...negative.map(t=>t+' — Нет')].join('; '),result(negative.some(t=>verified.includes(t))?'partial':'diff','Явно указано отсутствие: '+negative.join(', ')));
      return row(matchedFields,verified.join('; '),{...result(missing.length?'partial':'ok',missing.length?'Не подтверждено: '+missing.join(', '):'Подтверждён каждый вид переключателей'),unverified:missing});
    }
  }
  if(oven){
    if(['объем духового шкафа','объем духовки','объем камеры','полезный объем духовки'].includes(key)){
      const k=ovenField('полезный объем','полезный объем духовки','полезный объем духового шкафа','объем духовки','объем камеры');
      if(k)return directNumeric(k,'л');
      return null;
    }
    if(key==='внутреннее стекло дверцы'||key==='внутреннее стекло'){
      const claims=[];
      if(/съемн/.test(local))claims.push(['Съемное',ovenField('внутренние стекла дверцы съемные','внутреннее стекло дверцы съемное')]);
      if(/сплошн/.test(local))claims.push(['Сплошное',ovenField('внутреннее стекло дверцы сплошное','внутренние стекла дверцы сплошные')]);
      if(claims.length){
        const hits=claims.filter(([,k])=>k),missing=claims.filter(([,k])=>!k||!isYes(val(k))).map(([n])=>n);
        if(hits.length){
          const negative=hits.some(([,k])=>isNo(val(k)));
          return row(hits.map(([,k])=>k),hits.map(([n,k])=>n+' — '+val(k)).join('; '),{...result(negative?'diff':missing.length?'partial':'ok',missing.length?'Не подтверждено: '+missing.join(', '):''),unverified:missing});
        }
      }
    }
    if(key==='остекление дверцы'||key==='количество стекол дверцы'){
      const k=ovenField('количество стекол дверцы','количество стекол в дверце','число стекол дверцы');
      if(k){
        const n=num1(value)??(/двойн/.test(local)?2:/тройн/.test(local)?3:/четверн/.test(local)?4:null);
        if(n!==null)return row([k],val(k),equal(n===num1(val(k)),'Количество стекол'));
      }
      return null;
    }
    if(key==='внутреннее освещение'){
      const count=ovenField('количество ламп подсветки','количество ламп','число ламп подсветки');
      const kind=ovenField('тип подсветки','тип ламп подсветки','тип лампы','тип внутреннего освещения');
      const tech=x=>{x=normName(x);return /галоген/.test(x)?'Галогенная':/светодиод|(?:^|[^a-z])led(?:[^a-z]|$)/.test(x)?'LED':/накаливан/.test(x)?'Лампа накаливания':/люминесцент/.test(x)?'Люминесцентная':'';};
      const n=num1(value), t=tech(value), actual=kind&&tech(val(kind));
      if((n!==null||t)&&(count||kind)){
        const fields=[count,kind].filter(Boolean),missing=[];
        let diff=false;
        if(n!==null){if(!count||num1(val(count))===null)missing.push('количество ламп');else if(n!==num1(val(count)))diff=true;}
        if(t){if(!actual)missing.push('тип ламп');else if(t!==actual)diff=true;}
        const desc=[count?'Количество ламп: '+val(count):null,kind?'Тип: '+val(kind):null].filter(Boolean).join('; ');
        return row(fields,desc,{...result(diff?'diff':missing.length?'partial':'ok',missing.length?'Не подтверждено: '+missing.join(', '):''),unverified:missing});
      }
    }
    if(/^(?:мощность грилей|мощность гриля|мощность большого гриля|мощность малого гриля)$/.test(key)){
      const regular=ovenField('мощность гриля')||ovenField('мощность малого гриля');
      const large=ovenField('мощность большого гриля','мощность полного гриля');
      const k=key==='мощность грилей'?(large||regular):key==='мощность большого гриля'?large:key==='мощность малого гриля'?(ovenField('мощность малого гриля')||regular):regular;
      if(!k)return null;
      const a=powerUnit(value)||powerUnit(name), b=powerUnit(val(k))||powerUnit(k);
      if(!a||!b||nums(value).length!==1||nums(val(k)).length!==1)return row([k],val(k),result('partial','Уточните единицы и мощность'));
      const off=scale(num1(val(k)),b), our=scale(num1(value),a);
      const explain=key==='мощность грилей'&&large?'Суммарный режим большого гриля, не мощность малого гриля':'Мощность в ваттах';
      return row([k],off+' Вт',equal(our===off,explain));
    }
    const ovenCounts={
      'количество духовых шкафов':['количество духовок','количество духовых шкафов'],
      'уровни приготовления':['количество уровней приготовления','уровни приготовления'],
      'количество уровней приготовления':['количество уровней приготовления','уровни приготовления']
    };
    if(ovenCounts[key]){
      const k=ovenField(...ovenCounts[key]);if(k)return directNumeric(k,'шт.');
    }
  }
  if(cooker&&(key==='количество конфорок'||key==='общее количество конфорок')){
    const k=find('количество зон приготовления','количество конфорок','количество зон нагрева');if(k)return directNumeric(k,'шт.');
  }
  if(cooker&&(key==='интенсивный режим (booster)'||key==='booster')&&(isYes(value)||isNo(value))){
    const k=keys.find(k=>/^количество зон приготовления с функцией максимальн/i.test(k));
    if(k&&num1(val(k))!==null)return row([k],val(k),yesMatch(num1(val(k))>0));
  }

  // Старую и новую шкалы не конвертируем: на нашем сайте они уже указаны через "/".
  if(key==='класс энергопотребления (россия/европа)'||key==='класс энергоэффективности (россия/европа)'){
    const grades=clean(value).toUpperCase().replace(/А/g,'A').split('/').map(x=>x.trim());
    const grade=x=>clean(x).toUpperCase().replace(/А/g,'A').match(/^[A-G]\+{0,4}$/)?.[0];
    const fields=keys.filter(k=>/^(?:новый )?класс (?:энергоэффективности|энергопотребления)(?:\s*\([^)]*\))?$/i.test(fieldKey(k.split(' — ')[0])));
    if(grades.length===2&&grade(grades[0])&&/^[A-G]$/.test(grades[1])){
      const k=fields.find(k=>/2019|европ|новая шкала/i.test(k+' '+(rec.sections?.[k]||''))&&/^[A-G]$/.test(grade(val(k))||''))||
        fields.find(k=>!/росси|стар(?:ый|ая)|2010/i.test(k+' '+(rec.sections?.[k]||''))&&/^[A-G]$/.test(grade(val(k))||''));
      const legacy=fields.find(k=>/росси|стар(?:ый|ая)|2010/i.test(k+' '+(rec.sections?.[k]||''))||/\+/.test(grade(val(k))||''));
      if(k){
        const off=grade(val(k)), old=legacy&&grade(val(legacy));
        if(off!==grades[1])return row([k],val(k),result('diff','Европейский класс не совпадает'));
        if(old&&old!==grades[0])return row([legacy,k],old+'/'+off,result('diff','Старый класс не совпадает'));
        return row([k,legacy],old?old+'/'+off:val(k),result('ok',old?'Обе шкалы совпадают':'Совпадает класс по новой европейской шкале; старый отдельно не сравнивался'));
      }
      if(legacy)return row([legacy],val(legacy),equal(grade(val(legacy))===grades[0],'Сравнение по старой шкале; новая не указана'));
      return null;
    }
  }
  // Значение в градусах и механизм регулировки — принципиально разные поля.
  if((key==='регулировка температуры'||key==='температурный диапазон'||key==='диапазон температур')&&nums(value).length){
    const ranges=keys.filter(k=>/^(?:регулировка температуры|температурный диапазон|диапазон температур)$/i.test(fieldKey(k.split(' — ')[0]))&&nums(val(k)).length===2);
    const groupOf=k=>normName(rec.sections?.[k]||k.split(' — ')[1]||'');
    const secondary=k=>/(?:втор(?:ая|ой|ую)|2[- ]?я|2[- ]?й|дополнительн|треть)/i.test(k+' '+groupOf(k));
    const main=k=>/основн.*духов|главн.*духов|1[- ]?я духов/i.test(k+' '+groupOf(k));
    const primary=ks=>{const p=ks.filter(main);return p.length===1?p[0]:ks.length===1?ks[0]:null;};
    const range=primary(ranges.filter(k=>!secondary(k)));
    const tempKeys=(...labels)=>keys.filter(k=>labels.includes(fieldKey(k.split(' — ')[0]))&&!secondary(k)&&nums(val(k)).length===1);
    const lows=tempKeys('минимальная температура','минимальная температура духовки','температура минимальная');
    const highs=tempKeys('максимальная температура','максимальная температура духовки','температура максимальная');
    const pairs=lows.flatMap(l=>highs.filter(h=>groupOf(l)===groupOf(h)).map(h=>[l,h]));
    const mainPairs=pairs.filter(([l,h])=>main(l)||main(h));
    const pair=mainPairs.length===1?mainPairs[0]:pairs.length===1?pairs[0]:null;
    const lo=pair?.[0]||(!highs.length?primary(lows):null);
    const hi=pair?.[1]||(!lows.length?primary(highs):null);
    if(range)return row([range],val(range),numeric(nums(value),nums(val(range)),'°C'));
    if(lo&&hi&&nums(val(lo)).length===1&&nums(val(hi)).length===1)return row([lo,hi],num1(val(lo))+'–'+num1(val(hi))+' °C',numeric(nums(value),[num1(val(lo)),num1(val(hi))],'°C'));
    if((lo&&nums(val(lo)).length===1)||(hi&&nums(val(hi)).length===1)){
      const k=lo&&nums(val(lo)).length===1?lo:hi;
      const expected=k===lo?nums(value)[0]:nums(value).at(-1);
      return row([k],val(k),result(num1(val(k))===expected?'partial':'diff','Доступна только '+(k===lo?'нижняя':'верхняя')+' граница диапазона'));
    }
    return null;
  }
  // Тип дисплея (LED/LCD/TFT/OLED) не равен типу управления (Touch).
  if(key==='дисплей'||key==='тип дисплея'){
    const tech=x=>{
      x=normName(x);
      if(/oled|органическ.*светодиод/.test(x))return 'OLED';
      if(/tft/.test(x))return 'TFT';
      if(/lcd|жидкокристалл|(?:^|\s)жк(?:\s|$)/.test(x))return 'LCD';
      if(/(?:^|[^a-z])led(?:[^a-z]|$)|светодиод/.test(x))return 'LED';
      return '';
    };
    const t=tech(value);
    if(t){
      const fields=keys.filter(k=>/^(?:тип дисплея|дисплей|тип экрана|экран)$/i.test(fieldKey(k.split(' — ')[0])));
      const typed=fields.filter(k=>tech(val(k)));
      const display=typed.find(k=>fieldKey(k)==='тип дисплея')||typed[0];
      if(display){
        const o=tech(val(display));
        if(t===o)return row([display],val(display),result('ok','Тип дисплея совпадает'));
        // LED может означать подсветку LCD: не делаем вывод о технологии матрицы.
        if([t,o].includes('LCD')&&[t,o].includes('LED'))return row([display],val(display),result('partial','LED и LCD описывают разные свойства; требуется уточнение'));
        return row([display],val(display),result('diff','Тип дисплея отличается'));
      }
      const color=find('цвет светодиодного дисплея');
      if(t==='LED'&&color&&!isNo(val(color))&&clean(val(color)))return row([color],'Светодиодный (LED)',result('ok','Подтверждён полем цвета светодиодного дисплея: '+val(color)));
      const dName=find('название дисплея','display name');
      // Официальный английский SMEG описывает эту конкретную пиктограмму
      // DigiScreen как 4.3" LED. Сенсорное управление само по себе этого не доказывает.
      const digi=iconFor(['DISPLAY_NAME_DIGISCREEN'],['DigiScreen']);
      if(t==='LED'&&(digi||(dName&&/^digiscreen$/i.test(clean(val(dName)))))){
        return row([dName,digi?'Пиктограмма: DigiScreen':null],'Светодиодный (LED)',result('ok','Технология LED подтверждена производителем для DigiScreen'));
      }
      return null;
    }
  }
  if(key==='страна-производитель'){
    const k=find('страна производства','страна происхождения','страна-производитель');
    if(k){
      const countries={it:'италия',cn:'китай',tr:'турция',de:'германия',pl:'польша',es:'испания',fr:'франция',ro:'румыния',pt:'португалия',si:'словения'};
      const country=x=>{const n=normName(x).replace(/\*+$/,'').trim();return countries[n]||n;};
      return row([k],val(k),equal(country(value)===country(val(k))));
    }
  }
  if(fridge){
    // Группа камеры важнее совпадения числа. Не смешиваем полки и дверцы.
    const compartment=t=>{
      const n=normName(t);
      const f=/морозиль|freezer/.test(n), c=/холодиль|холодн(?:ого|ой|ая|ое)|\bfridge\b|refrigerator/.test(n);
      return f===c?'':f?'freezer':'fridge';
    };
    const fieldComp=k=>compartment(baseKey(k))||compartment(rec.sections?.[k]||'');
    const storageField=(side,...labels)=>allFields(...labels).find(k=>{
      const g=normName(rec.sections?.[k]||'');
      return !/дверц|двери|door/.test(g)&&fieldComp(k)===side;
    });
    const uncertain=msg=>({...result('partial',msg),unconfirmed:true});
    const exactModel=String(rec.url||'').split(/[?#]/)[0].replace(/\/$/,'').split('/').pop()?.toUpperCase()||'';
    if(key==='фиксированных полок в холодильной камере'){
      const k=storageField('fridge','количество фиксированных полок','количество фиксированных полок в холодильной камере','количество фиксированных полок холодильного отделения');
      if(k)return directNumeric(k);
      const all=storageField('fridge','количество полок','количество полок холодильной камеры','количество полок холодильного отделения');
      if(all)return row([all],val(all),uncertain('Указано общее количество полок, фиксированные отдельно не подтверждены'));
      const cover=storageField('fridge','крышка ящика для овощей','крышка ящика для овощей и фруктов');
      if(cover&&isYes(val(cover)))return row([],'Не указано',uncertain('Есть крышка ящика в холодильном отделении; количество фиксированных полок не указано. Полки морозильника не учитываются.'));
      return null;
    }
    if(key==='ящиков для овощей и фруктов'){
      const k=allFields('количество ящиков для овощей и фруктов','количество контейнеров для овощей и фруктов').find(k=>fieldComp(k)!=='freezer');
      if(!k)return null;
      const r=numeric(nums(value),nums(val(k)),'');
      const low=storageField('fridge','низкотемпературный отсек','низкотемпературное отделение');
      const total=storageField('fridge','количество отделений');
      // FQI48XD: один специализированный ящик; второй допускает режим овощей
      // (руководство 91477B355/RU, стр. 82, §3.6.3 и фото модели).
      if(exactModel==='FQI48XD'&&num1(value)===2&&num1(val(k))===1&&low&&isYes(val(low))&&total&&num1(val(total))===2)
        return row([k,low,total],val(k),result('partial','1 специализированный ящик + 1 зона свежести с режимом овощей (инструкция SMEG, стр. 82): https://doc.smeg.it/qr/91477B355/RU'));
      return row([k],val(k),r.status==='diff'&&low&&isYes(val(low))?result('diff','Указано число именно ящиков для овощей и фруктов; низкотемпературный отсек указан отдельно'):r);
    }
    if(key==='полок в морозильной камере'||key==='ящиков в морозильной камере'||key==='регулируемых полок в холодильной камере'){
      const k=key==='полок в морозильной камере'
        ?storageField('freezer','количество полок','количество полок морозильной камеры','количество полок морозильного отделения')
        :key==='ящиков в морозильной камере'
        ?storageField('freezer','количество ящиков','количество ящиков морозильной камеры','количество ящиков морозильного отделения')
        :storageField('fridge','количество регулируемых полок','количество регулируемых полок в холодильной камере','количество регулируемых полок холодильного отделения');
      return k?directNumeric(k):null;
    }
    const fridgeNums={
      'общий объем':['полный объем','общий объем','полезный объем общий'],
      'объем холодильной камеры':['сумма объемов холодильного отделения и незамерзающего отделения','объем холодильной камеры','объем холодильного отделения','полезный объем холодильной камеры'],
      'объем морозильной камеры':['сумма объемов морозильников','объем морозильной камеры','объем морозильного отделения','полезный объем морозильной камеры'],
      'регулируемых полок на двери':['количество регулируемых полок на дверце','количество регулируемых полок на двери'],
      'автономное сохранение холода':['поддержание температуры при отключении энергии','время автономного сохранения холода','автономное сохранение холода'],
      'эффективность замораживания':['4* - мощность замораживания','мощность замораживания','производительность замораживания'],
      'потребление электроэнергии':['годовое энергопотребление','годовое потребление энергии','энергопотребление в год'],
      'уровень шума':['эмиссия воздушного акустического шума','эмиссия воздушного акустического шума (дб)','уровень шума']
    };
    if(fridgeNums[key]){
      const group=key.includes('морозильной камере')?/морозильн/i:key.includes('холодильной камере')?/холодильн/i:null;
      const k=group?groupedKey(group,...fridgeNums[key]):find(...fridgeNums[key]);
      if(k){
        let offNums=nums(val(k));
        if(key==='уровень шума')offNums=offNums.slice(0,1); // re 1 пВт — справочная единица
        if(key==='потребление электроэнергии'&&!/год/i.test(name))return null;
        return row([k],val(k),numeric(nums(value),offNums,key==='уровень шума'?'дБ':key.includes('объем')?'л':''));
      }
    }
    if(key==='способ установки'){
      const k=find('установка','тип установки');
      if(k&&/отдельностоящ/.test(local)&&/отдельностоящ/.test(normName(val(k))))return row([k],val(k),result('ok'));
    }
    if(key==='вид холодильника'&&/морозильник/.test(local)){
      const family=find('семейство продуктов'), freezer=find('сумма объемов морозильников','объем морозильной камеры','объем морозильного отделения');
      if(family&&freezer&&/холодильник/i.test(val(family))&&num1(val(freezer))>0)return row([family,freezer],val(family)+'; '+val(freezer),result('ok','Морозильное отделение подтверждено'));
    }
    if(key==='форм-фактор'&&/side[\s–—-]*by[\s–—-]*side|бок\s*о\s*бок/.test(local)){
      const side=x=>/side[\s–—-]*by[\s–—-]*side|бок\s*о\s*бок/i.test(x);
      const entry=allFields('форм-фактор','тип холодильника','категория').find(k=>side(val(k)));
      if(entry)return row([entry],val(entry),result('ok','Официально указан Side-by-Side'));
      const exact=find('форм-фактор');
      if(exact&&/french door|французск.*двер|bottom mount|top mount|морозильн.*(?:сверху|снизу)/i.test(val(exact)))
        return row([exact],val(exact),result('diff','Указан другой форм-фактор'));
      const titleText=[rec.title,...(rec.formText||[])].find(side);
      if(titleText)return row(['Описание модели'],'Бок о бок (Side-by-Side)',result('ok','В описании модели: '+titleText));
      // Проверенные записи именно этих моделей в официальном каталоге.
      // Четыре двери сами по себе не доказывают Side-by-Side.
      const model=String(rec.url||'').split(/[?#]/)[0].replace(/\/$/,'').split('/').pop()?.toUpperCase()||'';
      const source=rec.source==='smeg'&&['FQI48XD','FQI48KD','FQI60KD','FQ60XDAIE','FQ60XDE','FQ960BL6','FQ960P6','FQ960PB6','FQ60CPO6'].includes(model)
        ?'SMEG France, раздел Side-by-Side: https://www.smeg.com/fr/refrigerateurs/refrigerateurs-side-by-side'
        :rec.source==='store'&&['FQI48XD','FQI48KD'].includes(model)
        ?'Описание модели в официальном каталоге smeg-store.ru: https://smeg-store.ru/category/holodilniki/kholodilniki/'
        :rec.source==='store'&&model==='FQI48XE'
        ?'Описание модели: https://smeg-store.ru/fqi48xe/':'';
      if(source)return row(['Подтверждённая официальная категория'],'Бок о бок (Side-by-Side)',result('ok',source));
      return null;
    }
    if(key==='обработка против отпечатков пальцев'){
      const fields=candidatesOf('отделка','тип нерж. стали двери','обработка против отпечатков пальцев');
      const hit=fields.find(k=>/против отпечатков|защит.*отпечатк/i.test(val(k))||isYes(val(k)));
      if(hit)return row([hit],val(hit),yesMatch(true));
      const icon=iconFor(['FINGERFRIENDLYSTAINLESSSTEEL'],['Нержавеющая сталь с защитой от отпечатков пальцев']);
      if(icon)return iconRow(icon);
    }
    if(key==='фурнитура'){
      const k=find('цвет ручек');
      if(k&&synColor(value)===synColor(val(k)))return row([k],val(k),result('partial','Цвет ручек подтверждён; остальная фурнитура не уточнена'));
    }
    if(key==='глубина с ручкой'){
      const k=find('глубина с ручкой','глубина с ручками');
      if(k){const u=lengthUnit(val(k))||lengthUnit(k);const a=lengthUnit(value)||lengthUnit(name);if(u&&a)return row([k],val(k),numeric(nums(value).map(n=>scale(n,a)),nums(val(k)).map(n=>scale(n,u)),'мм'));}
      const d=find('глубина без ручек'),h=find('ручка','тип ручки');
      if(d&&h&&/встроенн/i.test(val(h)))return row([d,h],val(d)+'; '+val(h),result('partial','Указана глубина без ручек; ручка встроенная'));
    }
    if(/^(?:размораживание|разморозка)(?: (?:холодильн|морозильн)\S* (?:камеры|отделения))?$/.test(key)){
      const side=compartment(key)||'freezer';
      const sideName=side==='fridge'?'Холодильное отделение':'Морозильное отделение';
      const defFields=keys.filter(k=>/^(?:размораживание|разморозка)(?:\s+(?:холодильн|морозильн)\S*(?:\s+(?:камеры|отделения))?)?$/.test(baseKey(k)));
      // Тип разморозки (авто/ручная) отдельно от технологии (капельная/No Frost).
      const mode=x=>{
        const n=normName(x);
        const manual=/ручн|manual/.test(n), nofrost=/no[\s-]*frost|без инея/.test(n), drip=/капельн|drip/.test(n), auto=/автоматическ|automatic/.test(n)||nofrost||drip;
        return manual===auto?'':manual?'manual':'auto';
      };
      const tech=x=>/no[\s-]*frost|без инея/i.test(x)?'nofrost':/капельн|drip/i.test(x)?'drip':'';
      const splitValue=t=>clean(t).split(/\s*[,;/]\s*|\s+(?:и|and)\s+/).filter(Boolean);
      const scoped=x=>compartment(x)||(/(?:^|\s)холод\.(?:$|\s)/i.test(x)?'fridge':'');
      const combine=(k,v,extra=[],why='')=>{
        const want=mode(value), other=mode(v);
        const expectedTech=tech(value), actualTech=tech(v);
        const r=!want||!other?uncertain('Тип разморозки не уточнён')
          :want!==other?result('diff')
          :expectedTech&&actualTech&&expectedTech!==actualTech?result('diff','Различается технология разморозки')
          :expectedTech&&!actualTech?uncertain('Автоматическое размораживание подтверждено, технология не уточнена')
          :result('ok');
        return row([k,...extra],v,{...r,explain:[sideName,why,r.explain].filter(Boolean).join(' · ')});
      };
      // Сначала точное поле камеры или одноимённая строка в её разделе.
      const explicit=defFields.filter(k=>fieldComp(k)===side);
      const direct=explicit.find(k=>mode(val(k)));
      if(direct)return combine(direct,val(direct));
      // Общая строка иногда содержит отдельные значения для каждой камеры:
      // FAB28RCR6: автоматическая для холод., ручная для морозильника.
      const common=defFields.filter(k=>!fieldComp(k));
      for(const k of common){
        const pieces=splitValue(val(k));
        const relevant=pieces.filter(p=>scoped(p)===side&&mode(p));
        if(relevant.length===1)return combine(k,relevant[0],[],'В общей строке значение указано отдельно для этой камеры');
      }
      const full=keys.find(k=>/^(?:полный.*без инея|полный.*no[\s-]*frost|total\s+no[\s-]*frost)/i.test(baseKey(k))&&isYes(val(k)));
      const nof=keys.find(k=>/^разморозка без инея$/.test(baseKey(k))&&scoped(val(k))===side&&!isNo(val(k)));
      const cool=allFields('тип охлаждения').find(k=>splitValue(val(k)).some(p=>scoped(p)===side&&tech(p)==='nofrost'));
      const cover=full||nof||cool;
      const same=common.find(k=>mode(val(k))&&!splitValue(val(k)).some(p=>scoped(p)));
      if(cover){
        if(same&&mode(val(same))==='manual')return row([same,cover],val(same)+'; '+val(cover),uncertain('Общее значение противоречит No Frost; проверить инструкцию'));
        return combine(same||cover,'Автоматическая (No Frost)',same?[cover]:[],full?'Полный No Frost для обеих камер':'No Frost указан для этой камеры');
      }
      // Официальный информационный лист точной модели подтверждает A/A.
      // У магазина иногда нет отдельной строки полного No Frost.
      if(exactModel==='FQI48XD'&&same&&mode(val(same))==='auto')
        return combine(same,'Автоматическая (No Frost)',[],'Обе камеры: информационный лист SMEG FQI48XD https://pi-exchange.smeg.it/productFiche/FQI48XD/ru-RU');
      // Одна камера: общее значение относится к ней. Для комбинированного
      // холодильника одиночная "Ручная" / "Автоматическая" без уточнения
      // НЕ доказывает метод обеих камер (пример C475VE).
      const fv=allFields('сумма объемов морозильников','полезный объем морозильного отделения','объем морозильной камеры').find(k=>num1(val(k))!==null);
      const cv=allFields('сумма объемов холодильного отделения и незамерзающего отделения','полезный объем холодильного отделения','объем холодильной камеры').find(k=>num1(val(k))!==null);
      const family=normName(val(find('семейство продуктов')));
      const one=side==='freezer'?(/^морозильник$|^freezer$/.test(family)||(cv&&num1(val(cv))===0)):fv&&num1(val(fv))===0;
      if(same&&one)return combine(same,val(same),[],'Общее значение для единственной камеры');
      const k=explicit[0]||same||common[0];
      if(k)return row([k],val(k),uncertain('Тип разморозки именно этой камеры не подтверждён: '+sideName));
      return null;
    }
    if(key==='динамическая система охлаждения'){
      const k=find('многопоточная система охлаждения','динамическая система охлаждения');
      if(k)return present([k]);
      const icon=iconFor(['METAL_MULTIFLOW'],['Многопоточная система охлаждения']);
      if(icon)return iconRow(icon);
    }
    if(key==='материал полок в холодильной камере'){
      const k=groupedKey(/холодильн/i,'материал полок','тип регулируемых полок','материал полок в холодильном отделении');
      if(k&&/закален.*стекл/.test(local)&&/стекло/i.test(val(k)))return row([k],val(k),/закален/i.test(val(k))?result('ok'):result('partial','Стекло подтверждено, закалённое — не уточнено'));
      if(k)return row([k],val(k),compareField(name,value,val(k)));
    }
    if(key==='фиксированных полок на двери'){
      // Назначение полки (для бутылок) не доказывает её фиксированность.
      const fields=allFields('количество фиксированных полок на дверце','количество фиксированных полок на двери','количество нерегулируемых полок на дверце','количество нерегулируемых полок на двери');
      const k=fields.find(k=>fieldComp(k)==='fridge')||fields.find(k=>!fieldComp(k));
      return k?directNumeric(k):null;
    }
    if(key==='оснащение холодильной камеры'){
      const k=groupedKey(/холодильн/i,'аксессуары','оснащение холодильной камеры');
      if(k){
        const off=splitFeatures(val(k)).map(normFeature), ours=splitFeatures(value).map(normFeature);
        const missing=ours.filter(x=>!off.includes(x));
        return row([k],val(k),result(missing.length?'partial':'ok',missing.length?'Не подтверждено: '+missing.join(', '):''));
      }
    }
    if(key==='ледогенератор'){
      const k=find('льдогенератор','ледогенератор');
      if(k&&/ручн/.test(local)&&/ручн/i.test(val(k)))return row([k],val(k),result('ok'));
    }
    if(key==='управление'){
      const k=find('тип контроля температуры','управление','тип управления');
      if(k&&/электрон/.test(local)&&/электрон/i.test(val(k)))return row([k],val(k),result('ok'));
    }
    if(key==='элементы управления'){
      const k=find('тип дисплея','дисплей'), ctrl=find('тип управления','управление');
      if(k&&/lcd|жидкокристалл/.test(local)&&/led|светодиод/i.test(val(k)))return row([k],val(k),result('partial','Официально указан светодиодный дисплей, LCD и сенсорное управление не уточнены'));
      if(k&&ctrl)return row([k,ctrl],val(k)+'; '+val(ctrl),result('partial','Проверить тип дисплея и управления отдельно'));
    }
    if(/^(?:система )?без инея|no frost|no-frost/.test(key)){
      const k=keys.find(k=>/^полный.*без инея|^total no.?frost/i.test(normName(k)));
      if(k&&/холодильн.*морозильн|total/.test(local))return row([k],val(k),equal(isYes(val(k)),'Полный No Frost'));
      const k2=find('тип охлаждения','разморозка без инея');
      if(k2&&(/no.?frost|без инея/i.test(val(k2))||(fieldKey(k2)==='разморозка без инея'&&isYes(val(k2)))))return row([k2],val(k2),result('partial','No Frost подтверждён, охват отделений не указан'));
    }
    if(key==='внутреннее освещение'){
      const k=find('тип подсветки холодильного отделения','тип внутреннего освещения','тип подсветки');
      if(k&&/светодиод|led/.test(local)&&/светодиод|led/i.test(val(k)))return row([k],val(k),result('ok'));
    }
    if(key==='индикация при открытой дверце'){
      const k=find('акустический сигнал при открытой дверце','сигнал открытой дверцы');
      if(k&&/акустическ|звуков/.test(local))return row([k],val(k),isNo(val(k))?result('diff'):isYes(val(k))?result('ok'):result('partial'));
    }
    if(key==='индикация при повышении температуры'){
      const k=find('акустический сигнал повышения температуры','сигнал повышения температуры','сигнал при повышении температуры');
      if(k&&/акустическ|звуков/.test(local))return row([k],val(k),isNo(val(k))?result('diff'):isYes(val(k))?result('ok'):result('partial'));
    }
    if(key==='климатический класс'){
      const k=find('климатический класс');
      if(k){const a=local.match(/\b(?:sn|st|n|t)\b/g)||[],b=normName(val(k)).match(/\b(?:sn|st|n|t)\b/g)||[];if(a.length&&b.length)return row([k],val(k),equal(setEq(a,b)));}
    }
    if(key==='дополнительные параметры'){
      const items=splitFeatures(value), hits=[], missing=[];
      for(const x of items){
        if(/антибактериальн.*фильтр/i.test(x)){
          const k=find('антибактериальный фильтр','антибактериальный фильтр запаха');
          if(k&&isYes(val(k))){hits.push(k);if(/запах/i.test(x)&&!/запах/i.test(k+' '+val(k)))missing.push(x+' (устранение запахов не уточнено)');continue;}
        }
        if(/металлическ.*стенк.*multiflow|multiflow.*металлическ/i.test(x)){
          const k=find('многопоточная система охлаждения');
          if(k&&/металл/i.test(val(k))){hits.push(k);continue;}
          const icon=iconFor(['METAL_MULTIFLOW']);if(icon){hits.push('Пиктограмма: '+(icon.name||icon.code));continue;}
        }
        missing.push(x);
      }
      if(hits.length)return row(hits,hits.map(k=>k+(val(k)?' — '+val(k):'')).join('; '),result(missing.length?'partial':'ok',missing.length?'Не подтверждено: '+missing.join(', '):''));
    }
    const featureRules=[
      [['блокировка управления от детей','защита от детей'],['блокировка управления','защита от детей'],['CHILD_SAFETY']],
      [['суперохлаждение','быстрое охлаждение'],['быстрое охлаждение','суперохлаждение'],[]],
      [['суперзаморозка','быстрая заморозка'],['быстрая заморозка','быстрое замораживание','зона быстрой заморозки','кнопка быстрой заморозки'],['FAST_FREEZING']],
      [['функция отпуск','отпуск'],['отпуск','функция отпуск','режим отпуск'],['HOLIDAY']],
      [['эко','eco','экономичный режим'],['экономичный','эко','eco','режим экономии энергии'],['ECONOMY']],
      [['таймер охлаждения'],['таймер охлаждения'],[]]
    ];
    const rule=featureRules.find(([names])=>names.some(n=>matchFeature(n,key)));
    if(rule&&(isYes(value)||isNo(value))){
      const [,names,codes]=rule;
      const found=listed(names,displayFields), direct=candidatesOf(...names);
      if(found.length){
        if(direct.some(k=>isNo(val(k))))return row([...new Set([...direct,...found.map(f=>f.k)])],found.map(f=>f.v).join('; '),result('partial','Список функций противоречит отдельному полю'));
        return row([...new Set(found.map(f=>f.k))],found.map(f=>f.v).join('; '),yesMatch(true));
      }
      if(direct.length)return present(direct);
      const icon=iconFor(codes,names);
      if(icon)return iconRow(icon);
      // Явное отсутствие термина в списке не доказывает отсутствие функции.
      return null;
    }
  }
  if(dish){
    if(key==='дополнительные параметры'){
      // В списке дополнительных параметров указывается само наличие функции,
      // а полный/одинарный AquaStop проверяется отдельно в поле уровня защиты.
      const fields=new Set(),shown=[],missing=[],denied=[],conflicts=[];
      const inputs=[...new Set(splitFeatures(value))];
      const featureName=x=>normFeature(x).replace(/a[c]?qua\s*stop/g,'aquastop');
      const noValue=x=>isNo(x)||/^(?:нет(?:\s|$)|no(?:\s|$)|none(?:\s|$)|отсутствует(?:\s|$)|не предусмотрен[а-я]*(?:\s|$)|без защиты(?:\s|$)|0$)/i.test(clean(x));
      const unknown=x=>/^(?:[-–—]+|n\/a|не указано|нет данных|нет информации|неизвестно|не уточнено)?$/i.test(clean(x));
      for(const item of inputs){
        const n=featureName(item);
        const leakage=/^(?:система\s+)?(?:защита от протечек(?:\s*\(aquastop\))?|aquastop)$/.test(n);
        const aliases=leakage?['система защиты от протечек','защита от протечек','защита от протечек (aquastop)','полная защита от протечек','полная защита от протечек (aquastop)','система aquastop','aquastop']:[n];
        const candidates=keys.filter(k=>aliases.includes(featureName(baseKey(k))));
        const described=candidates.filter(k=>!unknown(val(k)));
        const negative=described.filter(k=>noValue(val(k)));
        const positive=described.filter(k=>!noValue(val(k))&&(leakage||isYes(val(k))));
        if(positive.length||negative.length){
          [...positive,...negative].forEach(k=>fields.add(k));
          shown.push([...positive,...negative].map(k=>clean(k.split(' — ')[0])+' — '+val(k)).join(', '));
          if(positive.length&&negative.length)conflicts.push(item);
          else if(negative.length)denied.push(item);
        }else{
          candidates.forEach(k=>fields.add(k));
          if(candidates.length)shown.push(candidates.map(k=>clean(k.split(' — ')[0])+' — '+val(k)).join(', '));
          missing.push(item);
        }
      }
      if(!fields.size)return null;
      const explanation=[
        'Подтверждено '+(inputs.length-missing.length-denied.length-conflicts.length)+' из '+inputs.length,
        denied.length?'Указано отсутствие: '+denied.join(', '):'',
        conflicts.length?'Противоречивые данные: '+conflicts.join(', '):'',
        missing.length?'Не подтверждено: '+missing.join(', '):''
      ].filter(Boolean).join('. ');
      const status=denied.length?'diff':missing.length||conflicts.length?'partial':'ok';
      return row([...fields],shown.join('; '),{...result(status,explanation),...(denied.length||conflicts.length?{}:{unverified:missing}),...(missing.length===inputs.length?{unconfirmed:true}:{})});
    }
    if(key==='тип'&&/встраиваем/.test(local)){
      const k=find('установка','тип установки');if(k&&/встраиваем|интегрирован/i.test(val(k)))return row([k],val(k),result('ok'));
    }
    if(key==='вид'&&/полноразмер|узк/.test(local)){
      const k=find('коммерческая ширина','ширина (см)');
      if(k&&[45,60].includes(num1(val(k))))return row([k],val(k),equal(/полноразмер/.test(local)?num1(val(k))===60:num1(val(k))===45));
    }
    if(key==='загрузка комплектов посуды'){
      const k=find('количество комплектов посуды','загрузка, комплектов');if(k)return directNumeric(k,'компл.');
    }
    if(key==='количество стандартных программ'||key==='количество программ'){
      const k=find('количество программ');
      if(k){const off=clean(val(k)), values=nums(off);if(/^\d+(?:\s*\+\s*\d+)*$/.test(off))return row([k],off,equal(num1(value)===values.reduce((a,b)=>a+b,0),'Сумма программ'));}
    }
    if(/^(?:количество )?температурн.*режим/.test(key)){
      const k=find('температура мойки','температуры мойки');
      if(k){
        const values=[...new Set(nums(val(k)))].sort((a,b)=>a-b);
        return row([k],val(k),key.startsWith('количество')?equal(num1(value)===values.length,'Количество разных температур'):numeric([...new Set(nums(value))].sort((a,b)=>a-b),values,'°C'));
      }
    }
    const programAliases={
      'замачивание':['замачивание'], 'интенсивная':['интенсивная','интенсивный'], 'стекло':['хрусталь','стекло'],
      'эко':['экономичный','экономичная','eco','эко'], 'eco':['экономичный','экономичная','eco','эко'],
      'микс':['смешанное','смешанная','микс','mix'], 'mix':['смешанное','смешанная','микс','mix'],
      'тихая':['тихий','тихая','silent'], 'silent':['тихий','тихая','silent'],
      'гигиена':['гигиена','hygiene'], 'hygiene':['гигиена','hygiene'],
      'самоочистка':['программа самоочистки','самоочистка']
    };
    const programKey=x=>normFeature(x).replace(/\s*\([^)]*\)$/,'').replace(/\s+\d+(?:[,.]\d+)?\s*(?:°[сc]?|%)?$/i,'').trim();
    if(programAliases[key]&&(isYes(value)||isNo(value))){
      const names=programAliases[key];
      const k=keys.find(k=>!/^опция(?:\s|$)/i.test(normName(k))&&names.includes(programKey(k))&&(isYes(val(k))||isNo(val(k))));
      if(k)return row([k],k+' — '+val(k),yesMatch(isYes(val(k))));
      if(key==='стекло'){
        const option=keys.find(k=>/^(?:опция\s+)+стекло$/i.test(fieldKey(k))&&isYes(val(k)));
        if(option)return row([option],val(option),result('partial','Подтверждена опция, отдельная программа не указана'));
      }
    }
    if(key==='авто'){
      const k=keys.find(k=>/^авто\s*\d+\s*°?\s*[-–—]\s*\d+/.test(normName(k)));
      if(k){if(isNo(val(k)))return row([k],val(k),result('diff'));return row([k],k+' — '+val(k),isYes(value)||isNo(value)?yesMatch(isYes(val(k))):numeric(nums(value),nums(k),'°C'));}
    }
    if(key==='быстрая'||key==='быстрая программа'){
      const entries=keys.filter(k=>/^(?:экспресс|быстрый режим|полная мойка за)\s*\d+/.test(normName(k))&&(isYes(val(k))||isNo(val(k))));
      if(entries.length){
        if(isYes(value)||isNo(value))return row(entries,entries.map(k=>k+' — '+val(k)).join('; '),yesMatch(entries.some(k=>isYes(val(k)))));
        const mins=entries.flatMap(k=>isYes(val(k))?Array.from(k.matchAll(/(\d+)\s*(?:['’′]|минут|мин\b)/gi)).map(m=>Number(m[1])):[]);
        const requested=nums(value),missing=requested.filter(n=>!mins.includes(n));
        return row(entries,entries.map(k=>k+' — '+val(k)).join('; '),result(missing.length?'partial':'ok',missing.length?'Не подтверждены минуты: '+missing.join(', '):''));
      }
    }
    if(key==='дисплей'){
      const k=find('тип дисплея'),color=find('цвет светодиодного дисплея');
      if(k&&/светодиод|led/.test(local)){
        if(/светодиод|led/i.test(val(k)))return row([k],val(k),result('ok'));
        if(/цифров/i.test(val(k))&&color&&!isNo(val(color)))return row([k,color],val(k)+'; '+val(color),result('ok','Светодиодный тип подтверждается отдельным полем цвета дисплея'));
        return row([k],val(k),result('partial','Тип светодиодов не уточнён'));
      }
    }
    if(key==='функции дисплея'){
      const k=find('дисплей','функции дисплея');
      if(k){
        const off=normName(val(k)), items=splitFeatures(local);
        const missing=items.filter(x=>/отсроч/.test(x)?!/отсроч|отлож/.test(off):/длительност/.test(x)?!/времени программы|длительност/.test(off):/окончан/.test(x)?!/окончания цикла|до конца|оставш/.test(off):!off.includes(x));
        return row([k],val(k),result(missing.length?'partial':'ok',missing.length?'Не подтверждено: '+missing.join(', '):''));
      }
    }
    if(key==='индикаторы'){
      const ks=splitFeatures(local).map(x=>/соли/.test(x)?find('индикатор отсутствия соли'):/ополаскивателя/.test(x)?find('индикатор отсутствия ополаскивателя'):null);
      const hits=ks.filter(Boolean);if(hits.length)return row(hits,hits.map(k=>k+' — '+val(k)).join('; '),result(hits.some(k=>isNo(val(k)))?'diff':hits.length===ks.length?'ok':'partial'));
    }
    if(/^(отсрочка старта|время отсрочки старта|автоматическое споласкивание при отсрочке старта)$/.test(key)){
      const k=find('отсрочка включения','отсрочка старта');
      if(k){
        if(key.startsWith('автоматическое'))return row([k],val(k),/предварительн.*мойк/i.test(val(k))?yesMatch(true):result('partial','Предварительная мойка не уточнена'));
        if(isYes(value)||isNo(value))return present([k]);
        const off=nums(val(k)), ours=nums(value);
        return row([k],val(k),ours.length>1&&off.length===1&&ours.at(-1)===off[0]?result('partial','Максимальная отсрочка совпадает; минимальная не указана'):numeric(ours,off,'ч'));
      }
    }
    if(/^(?:½|1\/2|половинная)\s*загрузк/.test(key)){
      const k=keys.find(k=>/половинная загрузка|1\/2 загрузки/.test(normName(k)));
      if(k){
        if(isNo(val(k)))return row([k],val(k),result('diff'));
        if(/flexi|флекси/.test(local)){const icon=iconFor(['FLEXIZONE','FLEXYZONE'],['FlexiZone','Flexi Zone','FlyxiZone']);return row([k,...(icon?['Пиктограмма: '+(icon.name||icon.code)]:[])],val(k),icon?result('ok'):result('partial','Половинная загрузка подтверждена; название FlexiZone не уточнено'));}
        if(isYes(value)||isNo(value))return present([k]);
      }
    }
    if(key==='сушка'){
      const k=find('система сушки');
      if(k&&/конденсационн/.test(local)&&/конденсационн/i.test(val(k)))return row([k],val(k),result('ok'));
    }
    if(key==='регулировка смягчения воды'){
      const k=find('смягчитель воды');if(k&&/электрон/.test(local)&&/электрон/i.test(val(k)))return row([k],val(k),result('ok'));
    }
    if(/^автоматическое открывание дверц[ыи](?:\s|$)/.test(key)||/^(?:функция\s+|опция\s+)?(?:ассистент сушки|dry\s*[- ]?assist)(?:\s|\(|$)/.test(key)){
      const drying=find('система сушки','тип сушки'),opening=find('система открывания дверцы','система автоматического открывания дверцы','автоматическое открывание дверцы в конце цикла');
      const options=keys.filter(k=>/ассистент\s+сушки|dry\s*[- ]?assist/i.test(k)&&!/система сушки/i.test(k));
      const evidence=[...new Set([drying,opening,...options].filter(Boolean))];
      if(!evidence.length)return null;
      const isDryAssist=x=>/ассистент\s+сушки|dry\s*[- ]?assist/i.test(x);
      const autoOpening=x=>/автоматическ[а-я]*\s+(?:при)?откры(?:ва|т)[а-я]*\s+дверц/i.test(x)||/дверц[а-я]*\s+автоматическ[а-я]*\s+(?:при)?открыва/i.test(x);
      const negated=x=>isNo(x)||/\bno\s+dry\s*assist|без\s+(?:системы\s+)?(?:автоматическ[а-я]*\s+(?:при)?откры(?:ва|т)|ассистент|dry\s*[- ]?assist)|автоматическ[а-я]*\s+(?:при)?откры(?:ва|т)[а-я]*\s+дверц[а-я]*\s*(?:нет|отсутств)/i.test(x);
      const explicitlyBranded=isDryAssist(name+' '+value);
      const explicitNo=isNo(value);
      const positive=evidence.filter(k=>!negated(val(k))&&(
        (k===drying||k===opening)&&(autoOpening(val(k))||isDryAssist(val(k)))||
        (k===opening&&/автоматическ.*открыва/i.test(baseKey(k))&&isYes(val(k)))||
        options.includes(k)&&(isYes(val(k))||isDryAssist(val(k)))
      ));
      const negative=evidence.filter(k=>negated(val(k))&&(k===drying||options.includes(k)||k===opening&&/автоматическ/i.test(baseKey(k))));
      if(positive.length&&negative.length)return row([...positive,...negative],evidence.map(k=>baseKey(k)+' — '+val(k)).join('; '),{...result('partial','Официальные поля противоречат друг другу'),unconfirmed:true});
      if(negative.length)return row(negative,negative.map(k=>val(k)).join('; '),equal(explicitNo,'Автоматическое открывание явно отсутствует'));
      if(positive.length){
        const branded=positive.some(k=>isDryAssist(k+' '+val(k)));
        const desc=positive.map(k=>val(k)).join('; ');
        if(explicitNo)return row(positive,desc,result('diff','Автоматическое открывание подтверждено'));
        if(explicitlyBranded&&!branded)return row(positive,desc,{...result('partial','Открывание подтверждено; название DryAssist отдельно не указано'),unconfirmed:true});
        return row(positive,desc,result('ok','Автоматическое открывание в конце цикла'+(branded?' (DryAssist)':'')+' подтверждено'));
      }
      return row(evidence,evidence.map(k=>baseKey(k)+' — '+val(k)).join('; '),{...result('partial','Автоматическое открывание в конце цикла не подтверждено'),unconfirmed:true});
    }
    if(/аква тест|aquatest|aqua test/.test(key)){
      const k=find('сенсор чистоты воды','датчик контроля качества воды','датчик чистоты воды');
      if(k&&(isYes(value)||isNo(value)))return present([k]);
    }
    if(/защит.*протечек|a[c]?qua\s*stop/.test(key)){
      const k=find('система защиты от протечек','защита от протечек','система aquastop','aqua stop','aquastop','acquastop');
      if(!k)return null;
      // SMEG определяет одинарный Acquastop как поплавковый датчик в поддоне.
      // Total Acquastop дополнительно имеет устройство перекрытия заливного шланга.
      const level=x=>{
        const n=normName(x);
        if(isNo(x)||/без защиты|отсутствует/.test(n))return 'none';
        if(/частичн|одинарн|single|partial|прост(?:ой|ая)\s+a[c]?qua\s*stop/.test(n))return 'partial';
        if(/полн[а-я]*|total|full/.test(n))return 'full';
        return '';
      };
      const ours=level(value),theirs=level(val(k));
      if(ours&&theirs)return row([k],val(k),equal(ours===theirs,ours===theirs&&ours==='partial'?'Одинарная защита = частичная (поплавковый датчик)':'Сопоставление уровня защиты'));
      if(isNo(value)&&isYes(val(k)))return row([k],val(k),result('diff','Наличие защиты подтверждено'));
      if(isYes(value)&&theirs==='none')return row([k],val(k),result('diff','Защита отсутствует'));
      if(isYes(value)&&theirs&&theirs!=='none'&&!/^полная защита/.test(key))return row([k],val(k),result('ok','Наличие защиты подтверждено'));
      if(isYes(value)&&theirs==='full')return row([k],val(k),result('ok','Полная защита подтверждена'));
      if(isYes(value)&&isYes(val(k))&&!/^полная защита/.test(key))return row([k],val(k),result('ok'));
      return row([k],val(k),{...result('partial','Уровень защиты от протечек не подтверждён'),unconfirmed:true});
    }
    if(key==='материал внутренней камеры'){
      const k=find('материал чаши','материал внутренней камеры');if(k)return row([k],val(k),compareField(name,value,val(k)));
    }
    if(key==='цвет панели управления'){
      const k=find('цвет фронтальной панели','цвет панели управления');if(k)return row([k],val(k),compareField(name,value,val(k)));
    }
    if(key==='система мойки'){
      const k=find('система мойки','система мытья');
      if(k){
        const kind=x=>{
          const n=normName(x);
          if(/планетарн|planetarium|planetary/.test(n))return 'planetary';
          if(/орбитальн|orbital/.test(n))return 'orbital';
          if(/^стандартн(?:ый|ая|ое|ые)(?:\s+система мойки)?$|^standard(?:\s+wash(?:ing)?\s+system)?$/.test(n))return 'standard';
          return '';
        };
        const a=kind(value),b=kind(val(k));
        if(a&&b)return row([k],val(k),equal(a===b,a===b?'Тип системы мойки совпадает':'Типы систем мойки различаются'));
        return row([k],val(k),compareField(name,value,val(k)));
      }
    }
    if(key==='элементы управления'){
      const k=find('элементы управления','управление','тип управления');
      if(!k)return null;
      const physical=x=>{
        const n=normName(x);
        if(/сенсор|touch/.test(n))return 'touch';
        if(/кнопк|кнопочн|push.button/.test(n))return 'button';
        if(/поворот|rotary/.test(n))return 'rotary';
        return '';
      };
      const a=physical(value),b=physical(val(k));
      if(normName(value)===normName(val(k)))return row([k],val(k),result('ok'));
      if(a&&b)return row([k],val(k),equal(a===b,'Сопоставление физических органов управления'));
      const logical=x=>/электрон/i.test(x)?'electronic':/механическ/i.test(x)?'mechanical':'';
      const la=logical(value),lb=logical(val(k));
      if(!a&&!b&&la&&lb)return row([k],val(k),equal(la===lb,'Тип управления'));
      return row([k],val(k),{...result('partial','Указан тип управления, способ ввода отдельно не подтверждён'),unconfirmed:true});
    }
    if(key==='верхний разбрызгиватель'){
      const k=find('третий верхний разбрызгиватель','верхний разбрызгиватель');if(k&&(isYes(value)||isNo(value)))return present([k]);
    }
    if(key==='тип петель'&&/флекси|flexy|flexi/.test(local)){
      const k=find('петли','тип петель');
      if(k&&/слайдер|скользящ/i.test(val(k))&&/гибк.*монтаж/i.test(val(k)))return row([k],val(k),result('ok','Скользящее крепление для гибкого монтажа'));
    }
    if(key==='балансировка петель'){
      const k=find('петли');if(k&&/самобалансиров/i.test(val(k)))return row([k],val(k),yesMatch(true));
    }
    if(key==='регулируемые ножки'){
      const k=find('регулируемые по высоте ножки','регулируемые ножки');if(k&&(isYes(value)||isNo(value)))return present([k]);
    }
    if(key==='возможность подключения к горячей воде'){
      const k=find('водоснабжение','подключение к горячей воде');
      if(k){const temp=val(k).match(/(\d+(?:[.,]\d+)?)\s*°\s*[cс]/i);if(temp)return row([k],val(k),numeric(nums(value),[Number(temp[1].replace(',','.'))],'°C'));if(isYes(value)||isNo(value))return present([k]);}
    }
    if(key==='потребление воды'){
      const k=find('потребление воды [за цикл]','потребление воды [л/цикл]','потребление воды за цикл','потребление воды');
      if(k)return directNumeric(k,'л/цикл');
    }
    if(key==='потребление электроэнергии'){
      const k=keys.find(k=>/потребление (?:электро)?энергии.*100 циклов/i.test(k));
      if(k&&/цикл/i.test(name)&&num1(val(k))!==null)return row([k],val(k),equal(Math.abs(num1(value)-num1(val(k))/100)<1e-8,'Пересчёт: '+num1(val(k))/100+' кВт·ч/цикл'));
      const per=find('потребление электроэнергии за цикл','потребление энергии за цикл');if(per)return directNumeric(per,'кВт·ч/цикл');
    }
    if(key==='эталонный цикл'&&/эко|eco/.test(local)){
      const k=keys.find(k=>/тестовая программа экономичн/i.test(normName(k)));if(k)return row([k],k,result('ok','Эталонная программа Экономичная'));
    }
    if(key==='продолжительность эталонного цикла'){
      const k=find('продолжительность цикла','продолжительность эталонного цикла');
      if(k){const hm=val(k).match(/(\d+):(\d{2})/);if(hm)return row([k],val(k),numeric(nums(value),[+hm[1]*60 + +hm[2]],'мин'));if(/мин/i.test(val(k)))return directNumeric(k,'мин');}
    }
    if(key==='уровень шума'){
      const k=find('излучение воздушного шума (фаза вращения)','эмиссия воздушного акустического шума','эмиссия воздушного акустического шума (дб)');
      if(k)return row([k],val(k),numeric(nums(value),nums(val(k)).slice(0,1),'дБ'));
      const generic=find('уровень шума');
      if(generic&&/^[<>≥≤]=?/.test(clean(val(generic))))return row([generic],val(generic),result('partial','Категория шума, точное измерение не указано'));
    }
    if(key==='подключение к одной фазе'){
      const k=find('тип подключения');if(k&&/однофазн/i.test(val(k)))return row([k],val(k),yesMatch(true));
    }
    if(key==='корзины'&&/ручк|нержавеющ|сер[а-я]*/.test(local)){
      const color=find('цвет корзин'),handle=find('ручка','ручки корзин');
      const fields=[color,handle].filter(Boolean);
      if(fields.length){
        const off=normName(fields.map(val).join('; ')),missing=[];
        if(/сер[а-я]*/.test(local)&&!/(?:сер[а-я]*|серебр[а-я]*)/.test(off))missing.push('серый цвет');
        if(/пластик/.test(local)&&!/пластик/.test(off))missing.push('пластиковые ручки');
        if(/нержавеющ/.test(local)&&!/нержавеющ/.test(off))missing.push('вставки из нержавеющей стали');
        return row(fields,fields.map(k=>k+' — '+val(k)).join('; '),{...result(missing.length?'partial':'ok',missing.length?'Не подтверждено: '+missing.join(', '):''),unverified:missing});
      }
    }
    if(key==='верхняя корзина'||key==='нижняя корзина'){
      const k=find(key),height=key==='верхняя корзина'?find('верхняя корзина, регулируемая по высоте'):null;
      const fields=[k,height].filter(Boolean);
      if(fields.length){
        const off=normName(fields.map(val).join('; ')),items=splitFeatures(local);
        const antiDrop=key==='нижняя корзина'?iconFor(['BASKET_ANTI_DROP'],['Насадки против капель','Rompi-Goccia']):null;
        const antiField=key==='нижняя корзина'?find('насадки против капель','система насадок против капель','rompi-goccia'):null;
        const antiEvidence=antiDrop||antiField&&!isNo(val(antiField));
        const missing=items.filter(x=>{
          if(/уровн.*высот|уровн.*регулировк/.test(x))return !(height&&num1(x)===num1(val(height)));
          if(/фиксированн.*держател/.test(x))return !/фиксированн.*держател/.test(off);
          if(/регулируем.*держател/.test(x))return !/регулируем.*держател/.test(off);
          if(/складн.*держател/.test(x))return !(/складн.*(?:полк|держател)/.test(off)&&num1(x)===num1(off));
          if(/rompi.?goccia|насад.*против капель/.test(x))return !antiEvidence;
          return !off.includes(x);
        });
        const evidence=[...fields,...(antiField?[antiField]:[]),...(antiDrop?['Пиктограмма: Насадки против капель']:[])];
        const description=fields.map(k=>k+' — '+val(k)).concat(antiEvidence?['Насадки против капель (Rompi-Goccia)']:[]).join('; ');
        return row(evidence,description,{...result(missing.length?'partial':'ok',missing.length?'Не подтверждено: '+missing.join(', '):''),unverified:missing});
      }
    }
    if(/flexi duo|flexiduo|флекси дуо/.test(key)){
      const k=keys.find(k=>/flexi duo|flexiduo/i.test(k+' '+val(k)));
      const icon=iconFor(['FLEXIDUO','FLEXI_DUO'],['FlexiDuo','Flexi Duo']);
      if(k)return present([k]);
      if(icon)return iconRow(icon);
      const count=find('количество корзин');
      if(count&&num1(val(count))===3)return row([count],val(count),result('partial','Третья корзина подтверждена, модульная конструкция FlexiDuo не указана'));
      return null;
    }
  }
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
      const explicit=find(axes[i]+' изделия',axes[i]+' продукта');
      const single=explicit||((rec.source==='store'&&all)?null:find(axes[i]));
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
  const groups=keys.filter(k=>/функции приготовления|^другие функции$|^другие опции$|^режимы приготовления$|^функции на дисплее$/i.test(k));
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
  if(!k){
    // Ищем само значение только в именованных списках функций, а не
    // произвольным совпадением чисел/«Да» в соседней характеристике.
    const wanted=splitFeatures(value).filter(x=>x.length>=4&&!isYes(x)&&!isNo(x)&&/[а-яa-z]/i.test(x)&&!/^\d/.test(x));
    if(wanted.length&&wanted.length===splitFeatures(value).length&&/функци|режим|опци|программ|систем|оснащен|технологи/.test(key)){
      const hits=wanted.flatMap(v=>listed([v]));
      const verified=wanted.filter(v=>hits.some(h=>matchFeature(h.v,v)));
      if(hits.length){
        const missing=wanted.filter(v=>!verified.includes(v));
        return row([...new Set(hits.map(h=>h.k))],hits.map(h=>h.v).join('; '),
          result(missing.length?'partial':'ok',missing.length?'Не подтверждено: '+missing.join(', '):'Значение найдено в тематическом списке функций'));
      }
      if(wanted.length===1){
        const exact=keys.filter(k=>matchFeature(k,wanted[0])&&isYes(val(k)));
        if(exact.length===1)return row(exact,exact[0]+' — '+val(exact[0]),result('partial','Значение найдено как отдельная функция; соответствие названия требует проверки'));
      }
    }
    return null;
  }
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
  if(/^(?:вес|масса)(?: нетто| брутто)?$/.test(key)&&nums(value).length===1&&nums(off).length===1){const a=toBase(value+' '+(unitOf(value)||unitOf(name))), b=toBase(off+' '+(unitOf(off)||unitOf(k)));if(a&&b&&a.u&&a.u===b.u)return done(equal(Math.abs(a.n-b.n)<1e-8));}
  if(powerUnit(name)||(/^мощность/.test(key)&&powerUnit(value))){
    const a=powerUnit(value)||powerUnit(name), b=powerUnit(off)||powerUnit(k);
    if(!b)return done(result('partial','Нет единицы мощности'));
    return row([k],off+(powerUnit(off)?'':' '+b),numeric(nums(value).map(n=>scale(n,a)),nums(off).map(n=>scale(n,b)),'Вт'));
  }
  if(['напряжение','частота тока','сила тока','полезный объем'].includes(key)){
    const a=nums(value),b=nums(off),unit={'напряжение':'В','частота тока':'Гц','сила тока':'А','полезный объем':'л'}[key];
    if(key==='частота тока'&&a.length&&b.length&&a.length!==b.length)return done(result('diff','Указанные диапазоны частоты различаются: '+a.join('–')+' и '+b.join('–')+' Гц'));
    return done(numeric(a,b,unit));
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
      if(used.has(name) && /функции приготовления|^другие функции$|^другие опции$|^режимы приготовления$|^функции на дисплее$/i.test(name)){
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
const stTitle = (s,unconfirmed=false) => s === 'diff' ? 'Расхождение' : s === 'ok' ? 'Совпадает' : s === 'partial' ? (unconfirmed?'Не подтверждено':'Частичное совпадение') : 'Только у нас';
const stLabel = (s,unconfirmed=false) => s==='partial'&&unconfirmed?'не подтверждено':(({ ok: 'совпало', diff: 'расхождение', partial: 'частично', only_off: 'без соответствия у нас', only_ours: 'только у нас' })[s] || s);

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
  b.title = stTitle(rec.status,rec.unconfirmed);
  b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); showPop(b, rec); };
  return b;
}
function showPop(anchor, rec) {
  closePop();
  const p = document.createElement('div');
  p.className = 'sg-pop sg-scroll';
  const hits=rec.hits||[rec];
  const title=rec.manual?'Подтверждено вручную':stTitle(rec.status,rec.unconfirmed);
  p.innerHTML='<b>'+esc(rec.name)+'</b><div class="lbl">У нас</div><div class="val">'+esc(rec.ours)+'</div>'+
    SOURCES.map(src=>{
      const hit=hits.find(r=>r.offSrc===src.name);
      if(!hit)return '<div class="lbl">'+esc(src.name)+'</div><div class="val">'+(rec.missing?.includes(src.name)?'Модель не найдена':'Нет сопоставленного поля')+'</div>';
      const label=hit.manual?'Подтверждено вручную':hit.combined?'Подтверждено по двум источникам':stTitle(hit.status,hit.unconfirmed);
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
      '<td class="a"><button class="sg-inline sg-st-' + r.status + '" data-pop="' + i + '" title="' + stTitle(r.status,r.unconfirmed) + '" style="margin:0">' + (SVG[r.status] || SVG.info) + '</button></td></tr>';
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
  const push = (url, model, title, r) => lines.push([url, model, title, r.offSrc || '', r.name, r.ours, r.off, stLabel(r.status,r.unconfirmed), r.explain || ''].map(csvEsc).join(';'));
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
#sg-panel[data-ptn] button.ptn-btn,#sg-panel[data-ptn] button.ptn-link,#sg-panel[data-ptn] button.ptn-fold,.ptn-restore{box-sizing:border-box;cursor:pointer;appearance:none;font:600 12px/1.35 system-ui!important;text-transform:none!important;white-space:nowrap;letter-spacing:normal;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;padding:7px 10px!important;border-radius:8px!important;color:var(--t)!important;background:transparent!important;border:1px solid #5c4640!important;height:auto!important;min-width:0}
#sg-panel[data-ptn] .ptn-links .ptn-btn{max-width:min(290px,70vw);overflow:hidden;text-overflow:ellipsis;display:block}
#sg-panel[data-ptn] .ptn-btn:hover,#sg-panel[data-ptn] .ptn-btn[aria-current=true],#sg-panel[data-ptn] button.ptn-link:hover,.ptn-restore{background:#b72232!important;color:white!important;border-color:transparent!important}
#sg-panel[data-ptn] button.ptn-link{display:flex;margin-top:6px;gap:4px;padding:4px 7px!important;font-size:11px!important;color:#f0d7c7!important}
#sg-panel[data-ptn] button.ptn-fold{display:flex;width:100%;margin:12px 0 6px;justify-content:space-between;text-align:left;white-space:normal;background:var(--p)!important;border-left:4px solid #b72232!important;padding:12px!important;font-size:14px!important}
#sg-panel[data-ptn] .ptn-fold:after{content:'−';margin-left:8px;font-size:18px}
#sg-panel[data-ptn] .ptn-fold[aria-expanded=false]:after{content:'+'}
#sg-panel[data-ptn] .ptn-model-select{font:500 12px system-ui!important;max-width:100%;width:100%;height:32px!important;box-sizing:border-box;color:var(--t)!important;background:var(--p)!important;border:1px solid #57413c!important;padding:4px 8px;border-radius:7px}
.ptn-restore{position:fixed;right:14px;bottom:16px;z-index:2147483647;pointer-events:auto;box-shadow:0 6px 24px #0004;padding:12px 18px!important}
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
})({"brand": "SMEG", "id": "sg", "accent": "#b72232", "ink": "#2a1f1d", "light": false, "legacy": false, "version": "1.4.6", "file": "smeg-spec-cheker.user.js"});
