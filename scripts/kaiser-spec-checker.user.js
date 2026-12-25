// ==UserScript==
// @name         Kaiser: сверка характеристик (kaiser-store ↔ kaiser.ru & kaiser-olan.de)
// @namespace    kaiser-store.spec-checker
// @version      2.9.1
// @description  Сверка в стиле kaiser-store.ru: спец.режимы по тексту описания, перевод DE, конфорки по точной позиции, инфракрасная=электрическая, объёмы камер отдельно, DOMINO по ширине, мм/см, цвет/модель, CSV, ручной URL Навигация по моделям и характеристикам, сворачивание отчёта.
// @author       internal
// @match        https://kaiser-store.ru/*
// @match        https://www.kaiser-store.ru/*
// @match        https://kaiser.ru/*
// @match        https://www.kaiser.ru/*
// @match        https://kaiser-olan.de/*
// @match        https://www.kaiser-olan.de/*
// @connect      kaiser.ru
// @connect      www.kaiser.ru
// @connect      kaiser-olan.de
// @connect      www.kaiser-olan.de
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_listValues
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @run-at       document-idle
// ==/UserScript==
(function () {
'use strict';
const SCRIPT_VERSION = '2.9.1';
const RU_ORIGIN = 'https://kaiser.ru';
const DE_ORIGIN = 'https://kaiser-olan.de';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_PREFIX_RU = 'ks_ru_v12_';
const CACHE_PREFIX_DE = 'ks_de_v12_';
let showTr = GM_getValue('ks_showtr', true);

function normKey(s) {
    return String(s || '').toLowerCase()
        .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
        .replace(/ё/g, 'е').replace(/[«»"'*:]/g, '').replace(/×/g, 'x')
        .replace(/\s*[\(\[,]\s*(см|cм|мм|m|л|l|кг|kg|квт|kw|вт|w|в|v|гц|hz|мес|дб|db|об\/мин|шт|°c|c)\.?\s*[\)\]]?/gi, '')
        .replace(/\s+/g, ' ').trim();
}
function unitScale(key, val) {
    const t = String(key || '') + ' ' + String(val || '');
    const mm = /мм|\bmm\b/i.test(t), cm = /см|\bcm\b/i.test(t);
    if (mm && !cm) return 0.1;
    if (cm && !mm) return 1;
    return null;
}
function toCmN(n, sc) { return sc != null ? n * sc : (n >= 150 ? n / 10 : n); }

/* ==================== ПЕРЕВОД DE ==================== */
const DE_TR_PHRASES = [
    ['Vollelektronische Touch control Schaltuhr mit Programmiereinheit', 'полностью электронный таймер Touch control с блоком программирования'],
    ['Vollelektronische Intelligent System Schaltuhr mit Programmiereinheit', 'полностью электронный таймер Intelligent System с блоком программирования'],
    ['Elektronische Steuerung über Touch control Bedienung', 'электронное управление сенсорными кнопками Touch control'],
    ['Elektronische FullTouch-Bedienung mit Drehknebel', 'электронное управление FullTouch с поворотной ручкой'],
    ['Safety Guard sicheres Abschalten nach Ablauf bestimmter Zeit', 'Safety Guard — безопасное отключение по истечении заданного времени'],
    ['Elektronische FullTouch-Bedienung', 'электронное управление FullTouch'],
    ['DrehknebelProgrammiereinheit', 'поворотная ручка, блок программирования'],
    ['FullTouch-Bedienung', 'управление FullTouch'],
    ['Schwarzes Glas / Dekor', 'черное стекло / декор'],
    ['Schwarzes Glas', 'черное стекло'],
    ['Schwarze Glaskeramik', 'черная стеклокерамика'],
    ['Antrazit-Glaskeramik', 'антрацитовая стеклокерамика'],
    ['Elfenbein-Glaskeramik', 'стеклокерамика цвета слоновой кости'],
    ['massives Metall Bronze', 'массивный металл бронза'],
    ['Massives Metall / Bronze', 'массивный металл / бронза'],
    ['massives Metall', 'массивный металл'],
    ['Multifunktions-Mikrowelle', 'многофункциональная микроволновая печь'],
    ['Entspricht den Sicherheitsvorschriften', 'соответствует нормам безопасности'],
    ['Anzahl/Leistung der Lampen', 'количество/мощность ламп'],
    ['Anzahl der Sonderfunktionen', 'количество специальных функций'],
    ['Anzahl der Automatik-Programmen', 'количество автопрограмм'],
    ['Anzahl der Programme', 'количество программ'],
    ['Automatik-Programmen', 'автопрограммы'],
    ['mit Programmiereinheit', 'с блоком программирования'],
    ['Programmiereinheit', 'блок программирования'],
    ['Intelligent System', 'интеллектуальная система Intelligent System'],
    ['bei Programmende', 'по окончании программы'],
    ['Heißluftsystem', 'система конвекции (горячий воздух)'],
    ['Heissluftsystem', 'система конвекции (горячий воздух)'],
    ['Heißluftleistung', 'мощность конвекции'],
    ['Mikrowellenleistung', 'мощность микроволн'],
    ['Grillleistung', 'мощность гриля'],
    ['Verpackungsmaße', 'габариты упаковки'],
    ['Gerätemaße', 'габариты прибора'],
    ['Einbaumaße', 'размеры для встраивания'],
    ['Nischenmaße', 'размеры ниши'],
    ['Kochfeldmaße', 'габариты варочной панели'],
    ['Multifunktionsgerät', 'многофункциональный прибор'],
    ['LED-Display', 'светодиодный дисплей'],
    ['LED Betriebsanzeige', 'светодиодный индикатор работы'],
    ['LED Anzeige', 'светодиодный индикатор'],
    ['Digitale Betriebsanzeige', 'цифровой индикатор работы'],
    ['Separate Restwärmeanzeige', 'отдельный индикатор остаточного тепла'],
    ['Restwärmeanzeigen', 'индикаторы остаточного тепла'],
    ['Restwärmeanzeige', 'индикатор остаточного тепла'],
    ['Restzeitanzeige', 'индикатор оставшегося времени'],
    ['Vorschlagstemperatur', 'рекомендуемая температура'],
    ['Innenbeleuchtung', 'внутреннее освещение'],
    ['Art der Beleuchtung', 'тип освещения'],
    ['Beleuchtungsart', 'тип освещения'],
    ['Warnsignalton', 'звуковой сигнал предупреждения'],
    ['Touch control Bedienung', 'сенсорное управление Touch control'],
    ['Touch control', 'сенсорное управление Touch control'],
    ['Touch Control', 'сенсорное управление Touch Control'],
    ['Sensor-Bedienung', 'сенсорное управление'],
    ['mit Drehknebel', 'с поворотной ручкой'],
    ['Drehknebel', 'поворотная ручка'],
    ['Zeitschaltuhr', 'таймер'],
    ['Schaltuhr', 'таймер'],
    ['Kurzzeitwecker', 'кухонный таймер'],
    ['Minutenzähler', 'счетчик минут'],
    ['Kombirost', 'комбинированная решетка'],
    ['verchromt', 'хромированный'],
    ['Drehteller', 'поворотный стол (блюдо)'],
    ['Bruttovolumen', 'объем брутто'],
    ['Nettogewicht', 'вес нетто'],
    ['Bruttogewicht', 'вес брутто'],
    ['Netzspannung', 'напряжение сети'],
    ['Netzfrequenz', 'частота сети'],
    ['Gesamtanschluss', 'мощность подключения'],
    ['Anschlusswert', 'мощность подключения'],
    ['Energiequelle', 'источник энергии'],
    ['Produktlinie', 'линейка (коллекция)'],
    ['Mikrowellentyp', 'тип микроволновой печи'],
    ['Backofentyp', 'тип духовки'],
    ['Gerätetyp', 'тип прибора'],
    ['Kochfeldtyp', 'тип варочной панели'],
    ['Ausführung', 'исполнение'],
    ['Oberfläche', 'поверхность'],
    ['Heizelemente', 'нагревательные элементы'],
    ['Glaskeramik-Kochfeld', 'стеклокерамическая варочная панель'],
    ['Glaskeramik-Kochfelder', 'стеклокерамические варочные панели'],
    ['Ceran-Kochfelder', 'стеклокерамические панели Ceran'],
    ['Glaskeramik', 'стеклокерамика'],
    ['QuickHeat Induktions-Kochzonen', 'индукционные конфорки QuickHeat'],
    ['Induktions-Kochzonen', 'индукционные конфорки'],
    ['Induktionskochzonen', 'индукционные конфорки'],
    ['Doppelkochzone rechts', 'двойная конфорка справа'],
    ['Doppelkochzone', 'двойная конфорка'],
    ['Kochzonensteuerung', 'управление конфорками'],
    ['Kochzonen', 'конфорки'],
    ['Kochzone', 'конфорка'],
    ['Kochfeld', 'варочная панель'],
    ['High speed Heizung', 'быстрый нагрев'],
    ['Boosterfunktion', 'функция Booster'],
    ['Power-Funktion', 'режим POWER'],
    ['Ankoch-Elektronik', 'электроника автоматического закипания'],
    ['Ankochautomatik', 'автоматика закипания'],
    ['Automatische Abschaltung', 'автоматическое отключение'],
    ['Abschaltautomatik', 'автоматическое отключение'],
    ['Warmhaltefunktion', 'поддержание тепла'],
    ['Auftauen nach Gewicht', 'размораживание по весу'],
    ['Auftaustufe', 'режим размораживания'],
    ['Leistungsstufen', 'уровней мощности'],
    ['Leistungsstufe', 'уровень мощности'],
    ['Sonderfunktionen', 'специальные функции'],
    ['Gefrohrenes Gemüse', 'замороженные овощи'],
    ['Gefrorenes Gemüse', 'замороженные овощи'],
    ['Frisches Gemüse', 'свежие овощи'],
    ['Kindersicherung', 'блокировка от детей'],
    ['Topferkennung', 'распознавание посуды'],
    ['Überhitzungsschutz', 'защита от перегрева'],
    ['Facettenschliff', 'фацетная шлифовка'],
    ['Facette vorne', 'фацет спереди'],
    ['Facetten', 'фацеты'],
    ['Facette', 'фацет'],
    ['Hinten links', 'сзади слева'],
    ['Hinten rechts', 'сзади справа'],
    ['Vorne links', 'спереди слева'],
    ['Vorne rechts', 'спереди справа'],
    ['Hinten zentral', 'сзади по центру'],
    ['Vorne zentral', 'спереди по центру'],
    ['hinten', 'сзади'],
    ['vorne', 'спереди'],
    ['links', 'слева'],
    ['rechts', 'справа'],
    ['zentral', 'по центру'],
    ['Mitte', 'центр'],
    ['für jede der drei Kochzonen', 'для каждой из трех конфорок'],
    ['für jede', 'для каждой'],
    ['Unabhängig', 'независимая'],
    ['Induktion', 'индукция'],
    ['Induktions', 'индукционные'],
    ['Elektronische', 'электронное'],
    ['Elektronischer', 'электронный'],
    ['Vollelektronische', 'полностью электронный'],
    ['Steuerung', 'управление'],
    ['Betriebsanzeige', 'индикатор работы'],
    ['Bedienung', 'управление'],
    ['Beleuchtung', 'освещение'],
    ['Garraum', 'рабочая камера'],
    ['Edelstahl', 'нержавеющая сталь'],
    ['Quarzgrill', 'кварцевый гриль'],
    ['Heißluft', 'горячий воздух (конвекция)'],
    ['Heissluft', 'горячий воздух (конвекция)'],
    ['Auftauen', 'размораживание'],
    ['Automatik', 'автоматика'],
    ['Schwarzes', 'черное'],
    ['Schwarze', 'черная'],
    ['Schwarz', 'черный'],
    ['Weisses', 'белое'],
    ['Weißes', 'белое'],
    ['Weiss', 'белый'],
    ['Weiß', 'белый'],
    ['Elfenbein', 'слоновая кость'],
    ['Anthrazit', 'антрацит'],
    ['Antrazit', 'антрацит'],
    ['Metall', 'металл'],
    ['Bronze', 'бронза'],
    ['Glas', 'стекло'],
    ['Dekor', 'декор'],
    ['Lampen', 'лампы'],
    ['Lampe', 'лампа'],
    ['Programmen', 'программ'],
    ['Programme', 'программы'],
    ['Mikrowelle', 'микроволновая печь'],
    ['Grill', 'гриль'],
    ['Elektro', 'электрический'],
    ['Display', 'дисплей'],
    ['Slider', 'слайдер'],
    ['Booster', 'бустер'],
    ['Boost', 'бустер'],
    ['Funktion', 'функция'],
    ['Leistung', 'мощность'],
    ['Durchmesser', 'диаметр'],
    ['Anzahl', 'количество'],
    ['Gewicht', 'вес'],
    ['Breite', 'ширина'],
    ['Höhe', 'высота'],
    ['Tiefe', 'глубина'],
    ['Stil', 'стиль'],
    ['Design', 'дизайн'],
    ['Domino', 'домино'],
    ['Timer', 'таймер'],
    ['Art Deco', 'Арт-Деко (Art Deco)'],
    ['Avantgarde', 'Авангард (Avantgarde)'],
    ['Modern', 'Модерн (Modern)'],
    ['Empire', 'Эмпайр (Empire)'],
    ['Retro', 'Ретро (Retro)'],
    ['Classico', 'Классико (Classico)'],
    ['Simplicity', 'Симплисити (Simplicity)'],
    ['3fach', 'тройной'],
    ['2fach', 'двойной'],
    ['4fach', 'четверной'],
    ['Separate', 'отдельный'],
    ['Anzeige', 'индикатор'],
    ['Digitale', 'цифровой'],
    ['Einbau', 'встраивание'],
    ['Ceran', 'Ceran (стеклокерамика)'],
    ['QuickHeat', 'QuickHeat (быстрый нагрев)'],
    ['FullTouch', 'FullTouch (сенсорное)'],
    ['Safety Guard', 'Safety Guard (защитное отключение)'],
    ['sicheres Abschalten', 'безопасное отключение'],
    ['nach Ablauf bestimmter Zeit', 'по истечении заданного времени'],
    ['Gebrauchsanleitung', 'инструкция по эксплуатации'],
    ['Einbauschema', 'схема встраивания'],
    ['Produktdatenblatt', 'лист данных продукта'],
    ['Konformitätserklärung', 'декларация соответствия'],
    ['Technische Daten', 'технические данные'],
    ['Beschreibung', 'описание'],
    ['Ausstattung', 'оснащение'],
    ['Produktdetails', 'детали продукта'],
    ['Vergleichen', 'сравнить'],
    ['Stück', 'шт.'],
    ['ja', 'да / есть'],
    ['nein', 'нет'],
    ['mit', 'с'],
    ['und', 'и'],
    ['oder', 'или'],
    ['über', 'через'],
    ['bei', 'по'],
    ['der', ''],
    ['die', ''],
    ['das', ''],
    ['kW', 'кВт'],
    ['St', 'шт.'],
    ['cm', 'см'],
    ['mm', 'мм'],
    ['kg', 'кг'],
    ['Hz', 'Гц'],
    ['W', 'Вт'],
    ['V', 'В'],
    ['L', 'л']
];
function escRe(s) { return s.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'); }
function translateDe(val) {
    const s = String(val || '').trim();
    if (!s || s === '—') return '';
    if (/^[\d\s.,×xX\-–—+\/()Ø]+$/.test(s)) return '';
    let out = s;
    for (const [from, to] of DE_TR_PHRASES) {
        const re = from.length <= 4 ? new RegExp('\\b' + escRe(from) + '\\b', 'gi') : new RegExp(escRe(from), 'gi');
        out = out.replace(re, to);
    }
    out = out.replace(/\s{2,}/g, ' ').replace(/\s+([,.;)])/g, '$1').trim();
    return out.toLowerCase() === s.toLowerCase() ? '' : out;
}
function offCell(val) {
    const s = String(val || '');
    const tr = translateDe(s);
    if (showTr && tr && /[a-zA-ZäöüßÄÖÜ]/.test(s)) return '<span class="ks-off-tr">' + escapeHtml(tr) + '</span><span class="ks-off-orig">' + escapeHtml(s) + '</span>';
    return '<span class="ks-off-tr">' + escapeHtml(s) + '</span>';
}

/* ==================== ЦВЕТА / МОДЕЛЬ ==================== */
const COLOR_DEFS = [
    { key: 'ivory', label: 'слоновая кость', re: /слоновая кость|elfenbein|ivory|бежев|beige|cream|кремов/i },
    { key: 'anthracite', label: 'антрацит', re: /антрацит|anthrazit|antrazit/i },
    { key: 'bronze', label: 'бронза/золото', re: /бронз|bronze|античное золото|altgold|\bgold\b|золот/i },
    { key: 'inox', label: 'нержавеющая сталь', re: /нерж|inox|edelstahl|stainless|silver|серебр|серый|\bgrey\b|\bgray\b/i },
    { key: 'black', label: 'черный', re: /черн|black|schwarz|noir/i },
    { key: 'white', label: 'белый', re: /бел|white|weiss|weiß|blanc/i },
    { key: 'red', label: 'красный', re: /красн|\brot\b|\bred\b/i },
    { key: 'brown', label: 'коричневый', re: /коричнев|braun|brown/i },
    { key: 'blue', label: 'синий', re: /синий|голуб|blau|\bblue\b/i },
    { key: 'green', label: 'зеленый', re: /зелен|grun|grün|\bgreen\b/i }
];
function detectColor(t) { const s = String(t || ''); if (!s) return null; for (const c of COLOR_DEFS) if (c.re.test(s)) return c; return null; }
function colorFromSpecs(sp) {
    if (!sp) return null;
    for (const k of Object.keys(sp)) {
        const kn = normKey(k);
        if (kn === 'цвет' || kn === 'farbe' || kn === 'цвет корпуса' || kn === 'ausfuehrung' || kn === 'исполнение') { const c = detectColor(sp[k]); if (c) return c; }
    }
    return null;
}
function colorHintFromModel(m) { return /elf/i.test(String(m || '')) ? COLOR_DEFS[0] : null; }
function latinize(s) {
    const m = { 'А': 'A', 'В': 'B', 'С': 'C', 'Е': 'E', 'Н': 'H', 'Р': 'P', 'Т': 'T', 'О': 'O', 'Х': 'X', 'К': 'K', 'М': 'M', 'а': 'A', 'е': 'E', 'о': 'O', 'р': 'P', 'с': 'C', 'х': 'X', 'к': 'K', 'м': 'M' };
    return String(s || '').replace(/[АВСЕНРТОХКМаеорсхкм]/g, c => m[c] || c);
}
const MODEL_STOP = /^(kaiser|духов|шкаф|панел|плит|вытяж|печь|холодильн|посудомоеч|кофемашин|чайник|тостер|open|foto|side|by|retro|modern|avantgarde|art|deco|empire|classico|simplicity|black|white|schwarz|weiss|elfenbein|anthrazit|bronze|inox|edelstahl|варочная|индукционная|электрическая|газовая|микроволновая|встраиваемый|встраиваемая)$/i;
function extractModel(text) {
    let s = String(text || '').replace(/https?:\/\/[^\s]+/gi, ' ').replace(/\.html?/gi, ' ');
    try { s = decodeURIComponent(s); } catch (e) {}
    const sM = s.match(/\b(S\s*\d{2}\s*[A-Z]{1,2}\s*\d{2,4}(?:\s+[A-Z0-9]+)?)\b/i);
    if (sM) return sM[1].replace(/\s+/g, ' ').toUpperCase().trim();
    const m = s.match(/\b([A-ZА-Я]{1,4})\s*[-_]?\s*(\d{2,5}[A-ZА-Я0-9]*)((?:\s+[A-ZА-Яa-zа-я]{1,6}){0,3})/i);
    if (m) {
        let res = latinize(m[1]).toUpperCase() + ' ' + latinize(m[2]).toUpperCase();
        if (m[3]) for (const t of m[3].trim().split(/\s+/)) {
            if (MODEL_STOP.test(t)) break;
            if (/[a-zа-я]/.test(t) && t.length > 6) break;
            res += ' ' + latinize(t).toUpperCase();
        }
        return res.trim();
    }
    return '';
}
function modelKey(m) { try { m = decodeURIComponent(m); } catch (e) {} return String(latinize(m) || '').toUpperCase().replace(/[^A-Z0-9]+/g, ''); }
function modelCore(m) { const k = modelKey(m); const mm = k.match(/^([A-Z]{1,4}\d{2,5})/); return mm ? mm[1] : k; }

/* ==================== ЧИСЛА / ТЕКСТ ==================== */
function parseFlexibleNumber(s) { const m = String(s || '').replace(',', '.').match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; }
function parseAllNumbers(s) { const m = String(s || '').replace(/,/g, '.').match(/\d+(?:\.\d+)?/g); return m ? m.map(Number).filter(isFinite) : []; }
function isYes(s) { return /^(да|есть|yes|ja|vorhanden|\+|включено)(\s*,|\s|$)/i.test(String(s || '').trim()); }
function isNo(s) { return /^(нет|отсутствует|no|nein|nicht vorhanden|—|-)(\s*,|\s|$)/i.test(String(s || '').trim()); }
function splitSubItems(v) { if (!v) return []; return String(v).split(/[\n,;•·\/]+/).map(s => s.replace(/^[-–—\s]+/, '').trim()).filter(s => s.length > 1 && !/^(и|или|с|со|в)$/i.test(s)); }
function canonicalTerm(s) {
    const l = String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
    if (/черн|black|schwarz/.test(l)) return 'черный';
    if (/бел|white|weiss|weiß/.test(l)) return 'белый';
    if (/нерж|inox|edelstahl|серебр|сталь|silver|серый/.test(l)) return 'нержавеющая сталь';
    if (/антрацит|anthrazit|antrazit/.test(l)) return 'антрацит';
    if (/слоновая кость|elfenbein|ivory|бежев|beige/.test(l)) return 'слоновая кость';
    if (/античное золото|antique gold|altgold|золото|bronze|бронза/.test(l)) return 'античное золото';
    if (/домино|domino/.test(l)) return 'домино';
    if (/арт[- ]?деко|art deco/.test(l)) return 'арт-деко';
    if (/авангард|avantgarde/.test(l)) return 'авангард';
    if (/ретро|retro/.test(l)) return 'ретро';
    if (/эмпайр|empire/.test(l)) return 'эмпайр';
    if (/классико|classico/.test(l)) return 'классико';
    if (/симплисити|simplicity/.test(l)) return 'симплисити';
    if (/модерн|modern/.test(l)) return 'модерн';
    if (/электрон|elektron|intelligent system|logic control/.test(l)) return 'электронное';
    if (/механич|mechan/.test(l)) return 'механическое';
    if (/поворотн|ручк|knebel|drehknebel|schalter/.test(l)) return 'поворотные';
    if (/сенсор|touch|sensorgesteuert|slider/.test(l)) return 'сенсорные';
    if (/led|lcd|digital|цифров/.test(l)) return 'цифровой';
    if (/quarz|кварц/.test(l)) return 'кварцевый';
    if (/heissluft|конвекц|hot air|umluf|горячего воздуха/.test(l)) return 'конвекция';
    if (/multifunktions/.test(l)) return 'многофункциональная';
    if (/verchromt|хром/.test(l)) return 'хромированная';
    if (/auftau|размороз/.test(l)) return 'размораживание';
    if (/kindersicherung/.test(l)) return 'блокировка от детей';
    if (/легкоочищ|легкая очистка|easy-clean|hypoallergen|antiallerg|self-clean/.test(l)) return 'легкоочищающаяся эмаль';
    if (/каталитич|katalytisch/.test(l)) return 'каталитическая';
    if (/пиролиз|pyrolyse/.test(l)) return 'пиролиз';
    if (/трехслойн|трёхслойн|dreifach|3fach|3 стекла|3-fach/.test(l)) return '3';
    if (/двухслойн|zweifach|2fach|2 стекла|2-fach/.test(l)) return '2';
    if (/четырехслойн|vierfach|4fach|4 стекла|4-fach/.test(l)) return '4';
    if (/nofrost|no frost|total no frost|full no-frost/.test(l)) return 'nofrost';
    if (/закаленное стекло|glaskochstelle/.test(l)) return 'закаленное стекло';
    if (/стеклокерамик|glaskeramik|schott ceran|керамик/.test(l)) return 'стеклокерамика';
    if (/чугун|gusseisen/.test(l)) return 'чугун';
    if (/встраиваем|einbau|vollintegriert/.test(l)) return 'встраиваемая';
    if (/отдельностоящ|freistehend/.test(l)) return 'отдельностоящий';
    if (/инвертор|inverter/.test(l)) return 'инверторный';
    if (/индукцион|induktion/.test(l)) return 'индукционная';
    return l;
}
function itemMatchesText(item, target) {
    const ci = canonicalTerm(item);
    for (const ct of [canonicalTerm(target), canonicalTerm(translateDe(target) || target)]) {
        if (!ct) continue;
        if (ct.includes(ci) || ci.includes(ct)) return true;
        const tk = ci.split(/\s+/).filter(t => t.length > 2);
        if (tk.length && tk.every(t => ct.includes(t))) return true;
    }
    return false;
}
function heatingClass(s) {
    const t = String(s || '');
    if (/индукц|indukt|induc/i.test(t)) return 'ind';
    if (/газ|\bgas\b/i.test(t)) return 'gas';
    if (/инфракрасн|infrared|hi-?light|hilight|radiant|радиант|ленточн|электр|elektro|electric|керам|glaskeramik|glass|vitro/i.test(t)) return 'elec';
    return null;
}
function heatingFromSpecs(sp, isDe) {
    if (!sp) return null;
    const keyRe = isDe ? /kochfeldtyp|heizelemente|oberflaeche|kochzonen|kochfeld|heizart/i : /тип|описание конфорок|конфорк|heizelemente|kochfeldtyp|поверхност/i;
    for (const [k, v] of Object.entries(sp)) {
        const kn = normKey(k);
        if (/geraetetyp|bauform|unabhaengig|независим/.test(kn)) continue;
        if (!keyRe.test(kn)) continue;
        const cls = heatingClass(v) || heatingClass(k);
        if (cls) return { cls, val: v };
    }
    return null;
}
function isHeatingRow(name, val) {
    const kn = normKey(name);
    if (/тип конфорок|тип варочной|тип поверхности|тип нагрева|тип панели/.test(kn)) return true;
    if (kn === 'тип' && heatingClass(val)) return true;
    return false;
}

/* ==================== СПЕЦ. РЕЖИМЫ / ПРОГРАММЫ ==================== */
const PROGRAMS = [
    { key: 'porridge', labels: ['каша', 'каши', 'овсянка', 'гречка', 'рисовая каша'], re: /каш|porridge|brei\b|congee/i },
    { key: 'meat', labels: ['мясо', 'мясные блюда', 'говядина', 'свинина', 'баранина'], re: /мяс|fleisch|meat|beef|pork|lamb/i },
    { key: 'poultry', labels: ['птица', 'курица', 'куриные блюда', 'индейка'], re: /птиц|куриц|индейк|poultry|geflügel|gefluegel|chicken|huhn|ente|duck/i },
    { key: 'fish', labels: ['рыба', 'рыбные блюда', 'морепродукты', 'креветки'], re: /рыб|морепродукт|креветк|fisch|fish|seafood|shrimp|prawn/i },
    { key: 'potato', labels: ['картошка', 'картофель', 'картофельные блюда'], re: /картоф|картош|potato|kartoffel/i },
    { key: 'pizza', labels: ['пицца'], re: /пицц|pizza/i },
    { key: 'veg', labels: ['овощи', 'свежие овощи', 'замороженные овощи', 'овощные блюда', 'зелень'], re: /овощ|зелен|gemüse|gemuse|vegetable|greens/i },
    { key: 'baby', labels: ['детское питание', 'питание для детей', 'стерилизация'], re: /детск|стерилизац|babyfood|babykost|babynahrung|säugling|saugling|infant|sterilis/i },
    { key: 'popcorn', labels: ['попкорн'], re: /попкорн|popcorn/i },
    { key: 'liquids', labels: ['жидкости', 'напитки', 'вода', 'молоко', 'чай', 'кофе'], re: /жидкост|напит|молоко|beverage|drink|liquid|flüssigkeit|flussigkeit|milk/i },
    { key: 'defrost', labels: ['размораживание', 'разморозка', 'оттаивание'], re: /размораж|размороз|оттаива|auftau|defrost|decongel/i },
    { key: 'reheat', labels: ['разогрев', 'подогрев', 'разогревание'], re: /разогрев|подогрев|reheat|aufwärm|aufwarm|erwärm|erwarm/i },
    { key: 'grill', labels: ['гриль'], re: /гриль|grill|gril/i },
    { key: 'convection', labels: ['конвекция', 'горячий воздух'], re: /конвекц|горяч(его|ий|ем) воздух|heißluft|heissluft|hot air|convection/i },
    { key: 'bake', labels: ['выпечка', 'хлеб', 'булочки', 'кексы', 'пирог', 'пирожки', 'тесто'], re: /выпечк|хлеб|булоч|кекс|пирог|пирожк|тест|backen|baking|bread|brot|brötchen|brotchen|dough|teig|cake/i },
    { key: 'yogurt', labels: ['йогурт', 'йогуртница'], re: /йогурт|yogurt|yoghurt|joghurt/i },
    { key: 'fruit', labels: ['фрукты', 'ягоды'], re: /фрукт|ягод|fruit|obst|berry|beeren/i },
    { key: 'soup', labels: ['суп', 'бульон'], re: /суп\b|бульон|soup|suppe|broth/i },
    { key: 'rice', labels: ['рис', 'рисовые блюда'], re: /\bрис\b|rice|reis/i },
    { key: 'pasta', labels: ['макароны', 'паста', 'лапша'], re: /макарон|паст|лапш|pasta|nudel|noodle/i },
    { key: 'egg', labels: ['яйца', 'омлет'], re: /яйц|омлет|egg|eier|omelet/i },
    { key: 'chocolate', labels: ['шоколад'], re: /шоколад|chocolate|schokolade/i },
    { key: 'cheese', labels: ['сыр', 'сырники'], re: /сыр|cheese|käse|kase/i },
    { key: 'sauce', labels: ['соус'], re: /соус|sauce|soße|sosse/i },
    { key: 'jam', labels: ['варенье', 'джем'], re: /варень|джем|jam|marmelade/i },
    { key: 'semi', labels: ['полуфабрикаты', 'замороженные продукты'], re: /полуфабрикат|замороженн(ые|ых) продукт|frozen food|tiefkühlkost|tiefkuhlkost/i },
    { key: 'steam', labels: ['приготовление на пару', 'пар', 'на пару'], re: /на пару|паровар|steam|dampf|vapeur/i },
    { key: 'stew', labels: ['тушение', 'томление', 'рагу'], re: /тушен|томлен|рагу|stew|schmoren|braising/i }
];
function findProgram(name) { const nn = normKey(name); return PROGRAMS.find(p => p.labels.includes(nn)) || null; }
function isProgramAlias(name) { return !!findProgram(name); }
const PROGRAM_GROUP_RE = /специальн|режим|программ|автопрограмм|special|program/i;
function programPool(src) {
    if (!src) return '';
    return ((src.descItems || []).join(' ; ') + ' ' + (src.descText || '')).trim();
}
function programPresence(name, src) {
    const pool = programPool(src);
    if (!pool) return null;
    const prog = findProgram(name);
    if (prog) return prog.re.test(pool);
    const nn = normKey(name);
    const low = pool.toLowerCase();
    if (low.includes(nn)) return true;
    const stem = nn.slice(0, Math.min(6, Math.max(4, nn.length - 2)));
    return stem.length >= 4 && low.includes(stem);
}

/* ==================== ГАБАРИТЫ ==================== */
function extractDimension(sp, axis) {
    for (const [k, rv] of Object.entries(sp)) {
        const kn = normKey(k);
        if (kn.includes('упаковк') || kn.includes('verpackung')) continue;
        const sc = unitScale(k, rv);
        if ((axis === 'height' && (kn === 'высота' || kn === 'hoehe' || kn === 'hohe')) ||
            (axis === 'width' && (kn === 'ширина' || kn === 'breite')) ||
            (axis === 'depth' && (kn === 'глубина' || kn === 'tiefe'))) {
            const n = parseFlexibleNumber(rv); if (n != null) return toCmN(n, sc);
        }
        if (kn.includes('габарит') || kn.includes('размер') || kn.includes('geraetema') || kn.includes('geratema') || kn.includes('abmessung') || kn.includes('kochfeldma')) {
            const nums = parseAllNumbers(rv).map(n => toCmN(n, sc));
            if (nums.length >= 2) {
                const hbt = kn.includes('h x b x t') || kn.includes('hxbxt') || kn.includes('вxшxг') || kn.includes('вхшхг');
                const bth = kn.includes('b x t x h') || kn.includes('bxtxh') || kn.includes('шxгxв') || kn.includes('шхгхв');
                const bt = kn.includes('b x t') || kn.includes('ш х г') || kn.includes('шxг');
                if (hbt && nums.length >= 3) { if (axis === 'height') return nums[0]; if (axis === 'width') return nums[1]; if (axis === 'depth') return nums[2]; }
                else if (hbt && nums.length === 2) { if (axis === 'width') return nums[0]; if (axis === 'depth') return nums[1]; return null; }
                else if (bth) { if (axis === 'width') return nums[0]; if (axis === 'depth') return nums[1]; if (axis === 'height' && nums[2]) return nums[2]; }
                else if (bt) { if (axis === 'width') return nums[0]; if (axis === 'depth') return nums[1]; }
                else {
                    if (axis === 'height' && nums.length >= 3) return nums.find(n => n > 3 && n < 205) || nums[0];
                    if (axis === 'width') return nums.find(n => n >= 28 && n <= 95) || nums[1];
                    if (axis === 'depth') return nums.find(n => n >= 30 && n <= 75) || nums[2];
                }
            }
        }
    }
    return null;
}
function extractPackageDimension(sp, axis) {
    for (const [k, rv] of Object.entries(sp)) {
        const kn = normKey(k);
        if (!kn.includes('упаковк') && !kn.includes('verpackung')) continue;
        const sc = unitScale(k, rv);
        if ((axis === 'height' && kn.includes('высота')) || (axis === 'width' && kn.includes('ширина')) || (axis === 'depth' && kn.includes('глубина'))) {
            const n = parseFlexibleNumber(rv); if (n != null) return toCmN(n, sc);
        }
        const nums = parseAllNumbers(rv).map(n => toCmN(n, sc));
        if (nums.length >= 3) {
            if (kn.includes('шxгxв') || kn.includes('шхгхв') || kn.includes('b x t x h') || kn.includes('bxtxh')) {
                if (axis === 'width') return nums[0]; if (axis === 'depth') return nums[1]; if (axis === 'height') return nums[2];
            } else { if (axis === 'height') return nums[0]; if (axis === 'width') return nums[1]; if (axis === 'depth') return nums[2]; }
        }
    }
    return null;
}
function mainDims(v) {
    const nums = parseAllNumbers(v).map(n => toCmN(n, null));
    const big = nums.filter(n => n >= 20);
    return (big.length >= 2 ? big : nums).slice().sort((a, b) => b - a);
}

/* ==================== КОНФОРКИ ==================== */
const BURNER_ROW_RE = /(передн|задн|прав|лев|центральн|ближн|дальн)/i;
const BURNER_AXIS_RE = /(квт|kw|см|cm|диаметр)/i;
function isBurnerRow(n) { return BURNER_ROW_RE.test(n) && BURNER_AXIS_RE.test(n); }
function posTokens(t) {
    const l = String(t || '').toLowerCase(); const s = new Set();
    if (/передн|ближн|vorne/.test(l)) s.add('front');
    if (/задн|дальн|hinten/.test(l)) s.add('back');
    if (/прав|rechts/.test(l)) s.add('right');
    if (/лев|links/.test(l)) s.add('left');
    if (/центральн|zentral|mitte|wok/.test(l)) s.add('center');
    return s;
}
function posLabel(s) { const m = { front: 'спереди', back: 'сзади', right: 'справа', left: 'слева', center: 'по центру' }; return Array.from(s).map(p => m[p]).join(' '); }
function setsEqual(a, b) { if (a.size !== b.size) return false; for (const p of a) if (!b.has(p)) return false; return true; }
function targetPosFor(ourPos, count) {
    const has = p => ourPos.has(p);
    if (count === 3) {
        if (has('left') && has('front')) return new Set(['front', 'left']);
        if (has('left') && has('back')) return new Set(['back', 'left']);
        if (has('right') && !has('left') && !has('front') && !has('back')) return new Set(['right']);
        return new Set(ourPos);
    }
    if (count === 2) {
        if (has('front') && !has('left') && !has('right')) return new Set(['front', 'center']);
        if (has('back') && !has('left') && !has('right')) return new Set(['back', 'center']);
        return new Set(ourPos);
    }
    return new Set(ourPos);
}
const BURNER_KEY_RE = /описание конфорок|конфорк|kochzonen|kochstellen|heizelemente|flammbereiche|brenner/i;
const BURNER_POS_KEY_RE = /^(hinten|vorne|links|rechts|mitte|zentral|doppel|передн|задн|прав|лев|центральн)/i;
const BURNER_SEG_RE = /(?:(\d+)\s*[×xх]\s*)?Ø\s*(\d+(?:[.,]\d+)?)\s*(?:см|cm)\s*[–—-]\s*(\d+(?:[.,]\d+)?)\s*(?:кВт|kW)?\s*(?:\(\s*(?:режим\s*)?(?:POWER|Power-Funktion|Boost(?:er)?)\s*[–—-]?\s*(\d+(?:[.,]\d+)?)\s*(?:кВт|kW)?\s*\))?/gi;
function parseBurners(sp) {
    const entries = []; let positional = false, declared = null;
    if (!sp) return { entries, positional, total: 0 };
    for (const [k, v] of Object.entries(sp)) {
        const kn = normKey(k);
        if (/количество конфорок|anzahl der kochstellen|anzahl der flammbereiche/.test(kn)) { const n = parseFlexibleNumber(v); if (n != null) declared = n; }
        const isKey = BURNER_KEY_RE.test(kn);
        const isPos = BURNER_POS_KEY_RE.test(k.trim()) && /Ø|кВт|kW/i.test(v);
        if (!isKey && !isPos) continue;
        const kp = posTokens(k); if (kp.size) positional = true;
        const str = String(v || ''); let m; BURNER_SEG_RE.lastIndex = 0;
        while ((m = BURNER_SEG_RE.exec(str)) !== null) {
            const cnt = m[1] ? parseInt(m[1], 10) : 1;
            const d = parseFloat(m[2].replace(',', '.')), p = parseFloat(m[3].replace(',', '.'));
            const boost = m[4] ? parseFloat(m[4].replace(',', '.')) : null;
            const pos = new Set([...kp, ...posTokens(str.slice(Math.max(0, m.index - 40), m.index))]);
            if (pos.size) positional = true;
            for (let i = 0; i < cnt; i++) entries.push({ d, p, boost, pos, label: (pos.size ? posLabel(pos) + ': ' : '') + `Ø ${d} см – ${p} кВт` + (boost ? ` (POWER – ${boost} кВт)` : '') });
        }
        if (!entries.length && /(\d+)\s*(?:quickheat|induktions|kochzonen|конфор)/i.test(str)) { const n = parseFlexibleNumber(str); if (n != null && declared == null) declared = n; }
    }
    return { entries, positional, total: entries.length || declared || 0 };
}
function burnerValueMatches(row, e) {
    const nums = parseAllNumbers(row.val); if (!nums.length) return false;
    if (row.axis === 'power') return nums.some(x => Math.abs(x - e.p) < 0.15 || (e.boost != null && Math.abs(x - e.boost) < 0.15));
    return nums.some(x => Math.abs(x - e.d) < 0.6);
}
function assignBurners(oursSpecs, names, burn) {
    const out = {};
    const rows = names.map(n => {
        const raw = String(oursSpecs[n] || '');
        return { name: n, val: raw, axis: /квт|kw/i.test(n) ? 'power' : 'diam', pos: posTokens(n), none: isNo(raw) || raw.trim() === '—' || raw.trim() === '' };
    });
    if (!burn || !burn.entries.length) {
        rows.forEach(r => { out[r.name] = r.none ? { val: 'нет', status: 'ok', note: '' } : { val: null, status: 'only_one', note: '' }; });
        return out;
    }
    const count = burn.total || burn.entries.length;
    for (const axis of ['power', 'diam']) {
        const group = rows.filter(r => r.axis === axis);
        const used = new Set();
        if (burn.positional) {
            for (const r of group) {
                const target = targetPosFor(r.pos, count);
                const present = target.size ? burn.entries.filter(e => setsEqual(e.pos, target)) : [];
                if (!present.length) {
                    out[r.name] = r.none ? { val: 'нет', status: 'ok', note: '' } : { val: null, status: 'only_one', note: 'на оф. сайте нет отдельной зоны с такой позицией' };
                    continue;
                }
                if (r.none) { out[r.name] = { val: present.map(e => e.label).join('; '), status: 'diff', note: 'на оф. сайте эта зона есть' }; continue; }
                let idx = burn.entries.findIndex((e, i) => !used.has(i) && setsEqual(e.pos, target));
                if (idx < 0) idx = burn.entries.findIndex(e => setsEqual(e.pos, target));
                used.add(idx);
                const e = burn.entries[idx];
                out[r.name] = { val: e.label, status: burnerValueMatches(r, e) ? 'ok' : 'diff', note: '' };
            }
        } else {
            const bound = new Map();
            for (const r of group) {
                if (r.none) continue;
                let best = -1, bs = -1;
                burn.entries.forEach((e, i) => {
                    if (used.has(i) || !burnerValueMatches(r, e)) return;
                    let ov = 0; r.pos.forEach(p => { if (e.pos.has(p)) ov++; });
                    const sc = ov * 10 + (e.pos.size ? 1 : 0);
                    if (sc > bs) { bs = sc; best = i; }
                });
                if (best >= 0) { used.add(best); bound.set(r.name, best); }
            }
            for (const r of group) {
                if (r.none) { out[r.name] = { val: 'нет', status: 'ok', note: '' }; continue; }
                if (bound.has(r.name)) { const e = burn.entries[bound.get(r.name)]; out[r.name] = { val: e.label, status: 'ok', note: '' }; }
                else {
                    const rem = burn.entries.filter((e, i) => !used.has(i));
                    out[r.name] = { val: (rem.length ? rem : burn.entries).map(e => e.label).join('; '), status: 'diff', note: 'нет совпадающей конфорки на оф. сайте' };
                }
            }
        }
    }
    return out;
}

/* ==================== ПРАВИЛА ==================== */
const SMART_RULES = [
    { id: 'height', matchOurs: k => k === 'высота' || (k.includes('высота') && !k.includes('упаковк')), extract: s => { const v = extractDimension(s, 'height'); return v != null ? v + ' см' : null; }, compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 1.0 },
    { id: 'width', matchOurs: k => k === 'ширина' || (k.includes('ширина') && !k.includes('упаковк')), extract: s => { const v = extractDimension(s, 'width'); return v != null ? v + ' см' : null; }, compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 1.0 },
    { id: 'depth', matchOurs: k => k === 'глубина' || (k.includes('глубина') && !k.includes('упаковк')), extract: s => { const v = extractDimension(s, 'depth'); return v != null ? v + ' см' : null; }, compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 1.5 },
    { id: 'pack_height', matchOurs: k => k.includes('высота упаковки'), extract: s => { const v = extractPackageDimension(s, 'height'); return v != null ? v + ' см' : null; }, compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 2.0 },
    { id: 'pack_width', matchOurs: k => k.includes('ширина упаковки'), extract: s => { const v = extractPackageDimension(s, 'width'); return v != null ? v + ' см' : null; }, compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 2.0 },
    { id: 'pack_depth', matchOurs: k => k.includes('глубина упаковки'), extract: s => { const v = extractPackageDimension(s, 'depth'); return v != null ? v + ' см' : null; }, compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 2.0 },
    { id: 'niche', matchOurs: k => k.includes('ниши для встраивания') || k.includes('размеры ниши') || k.includes('размеры для встраивания'),
      extract: s => { for (const [k, v] of Object.entries(s)) { const kn = normKey(k); if (kn.includes('ниши') || kn.includes('встраиван') || kn.includes('nischenma') || kn.includes('einbaumasse') || kn.includes('einbauma')) { const sc = unitScale(k, v); const nums = parseAllNumbers(v).map(n => toCmN(n, sc)); return nums.length ? nums.join(' x ') + ' см' : v; } } return null; },
      compare: (a, b) => { const na = mainDims(a), nb = mainDims(b); if (na.length >= 2 && nb.length >= 2) return na.slice(0, 2).every((v, i) => Math.abs(v - nb[i]) < 2.0); return null; } },
    { id: 'volume', matchOurs: k => (k.includes('объем') || k.includes('объём') || k.includes('вместимость')) && !/морозильн|холодильн|камер|gefrier|kuehl/.test(k),
      extract: s => { let fb = null; for (const [k, v] of Object.entries(s)) { const kn = normKey(k); if (kn.includes('объем') || kn.includes('объём') || kn.includes('volumen') || kn.includes('inhalt') || kn.includes('вместимость')) { if (/морозильн|gefrier|tiefkuehl|холодильн|kuehl|камера|raum|compart/.test(kn)) continue; if (/gesamt|total|brutto|общ/.test(kn)) return v; if (fb == null) fb = v; } } return fb; },
      compare: (a, b) => { const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b); if (na && nb) return Math.abs(na - nb) < 15; return null; } },
    { id: 'power_connection', matchOurs: k => k.includes('мощность подключения') || k.includes('потребляемая мощность') || k.includes('энергопотребление') || k.includes('gesamtanschluss'),
      extract: s => { for (const [k, v] of Object.entries(s)) { const kn = normKey(k); if (kn.includes('потребляемая мощность') || kn.includes('мощность подключения') || kn.includes('gesamtanschluss') || kn.includes('anschlusswert') || kn.includes('leistungsaufnahme') || kn.includes('energieverbrauch') || kn.includes('энергопотребление')) return v; } return null; },
      compare: (a, b) => { const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b); if (!na || !nb) return null; if (na < 50 && nb >= 100) return Math.abs(na * 1000 - nb) < 80; if (nb < 50 && na >= 100) return Math.abs(na - nb * 1000) < 80; return Math.abs(na - nb) < 0.6; } },
    { id: 'frequency', matchOurs: k => k.includes('частота'), extract: s => { for (const [k, v] of Object.entries(s)) if (normKey(k).includes('frequenz')) return v; return null; }, compare: (a, b) => { const na = parseAllNumbers(a), nb = parseAllNumbers(b); if (na.length && nb.length) return nb.some(y => na.some(x => Math.abs(x - y) < 6)); return null; } },
    { id: 'accessories', matchOurs: k => !k.includes('диаметр') && (k.includes('решетка') || k.includes('блюдо') || k.includes('тарелка')),
      extract: (s, n) => { const no = normKey(n); if (no.includes('диаметр')) return null; const dish = no.includes('блюдо') || no.includes('тарелка'); for (const [k, v] of Object.entries(s)) { const kn = normKey(k); if (dish && kn.includes('drehteller')) return v; if (!dish && (kn.includes('kombirost') || kn.includes('rost'))) return v; } return null; },
      compare: (a, b) => (isYes(a) && Boolean(b) && !isNo(b)) || (isNo(a) && isNo(b)) || null },
    { id: 'door_glasses', matchOurs: k => k.includes('стекол') || k.includes('остекление'),
      extract: s => { for (const [k, v] of Object.entries(s)) { const kn = normKey(k), vn = normKey(v); if (kn.includes('стекол') || kn.includes('остекление') || kn.includes('verglasung')) return v; if (vn.includes('dreifach') || vn.includes('3fach') || vn.includes('трехслойн') || vn.includes('3 стекла')) return '3 (трехслойное)'; } return null; },
      compare: (a, b) => canonicalTerm(a) === canonicalTerm(b) },
    { id: 'rails_telescopic', matchOurs: k => k.includes('телескопические направляющие'), extract: s => { for (const [k, v] of Object.entries(s)) { const full = normKey(k + ' ' + v); if (full.includes('телескоп') || full.includes('teleskop')) return isNo(v) ? 'нет' : v; } return null; }, compare: (a, b) => (isYes(a) && isYes(b)) || (isYes(a) && Boolean(b) && !isNo(b)) },
    { id: 'voltage_range', matchOurs: k => k.includes('напряжение'), extract: s => { for (const [k, v] of Object.entries(s)) { const kn = normKey(k); if (kn.includes('напряжение') || kn.includes('netzspannung') || kn.includes('spannung')) return v; } return null; },
      compare: (a, b) => { const na = parseFlexibleNumber(a), nb = parseAllNumbers(b); if (na && nb.length >= 2) return na >= Math.min(...nb) && na <= Math.max(...nb); if (na && nb.length === 1) return Math.abs(na - nb[0]) < 15; return null; } }
];
const DE_KEY_MAP = [
    ['geraetemaesse', 'габариты'], ['verpackungsmaesse', 'габариты упаковки'], ['abmessung', 'габариты'],
    ['nischenmasse', 'размеры ниши'], ['einbaumasse', 'размеры ниши'],
    ['netzspannung', 'напряжение'], ['spannung', 'напряжение'], ['netzfrequenz', 'частота'], ['frequenz', 'частота'],
    ['bruttovolumen', 'объем'], ['garraumvolumen', 'объем'], ['volumen', 'объем'], ['inhalt', 'объем'],
    ['mikrowellenleistung', 'мощность свч'], ['grillleistung', 'мощность гриля'], ['heissluftleistung', 'мощность конвекции'],
    ['gesamtanschluss', 'мощность подключения'], ['gesamtanschlusswert', 'мощность подключения'], ['anschlusswert', 'мощность подключения'],
    ['leistungsaufnahme', 'мощность подключения'], ['energieverbrauch', 'энергопотребление'],
    ['steuerung', 'управление'], ['bedienung', 'управление'], ['display', 'дисплей'],
    ['innenbeleuchtung', 'освещение'], ['beleuchtung', 'освещение'],
    ['anzahl der automatikprogramme', 'количество программ'], ['anzahl der programme', 'количество программ'],
    ['anzahl der sonderfunktionen', 'количество специальных функций'],
    ['zeitschaltuhr', 'таймер'], ['restzeitanzeige', 'таймер'], ['timer', 'таймер'], ['kurzzeitwecker', 'таймер'],
    ['drehteller', 'блюдо'], ['kombirost', 'решетка'], ['rost', 'решетка'],
    ['garraum', 'материал рабочей камеры'], ['tuergriff', 'открывание'], ['tueranschlag', 'сторона открывания двери'],
    ['produktlinie', 'коллекция'], ['kollektion', 'коллекция'], ['ausfuehrung', 'цвет'], ['farbe', 'цвет'],
    ['stil', 'стиль'],
    ['geraetetyp', 'тип'], ['mikrowellentyp', 'тип'], ['backofentyp', 'тип'], ['bauform', 'тип'], ['typ', 'тип'],
    ['kochfeldtyp', 'тип поверхности'], ['oberflaeche', 'материал поверхности'],
    ['nettogewicht', 'вес нетто'], ['bruttogewicht', 'вес брутто'], ['gewicht', 'вес'],
    ['kindersicherung', 'блокировка от детей'], ['energiequelle', 'источник энергии'], ['energieeffizienzklasse', 'класс энергоэффективности'],
    ['anzahl der kochstellen', 'количество конфорок'], ['anzahl der flammbereiche', 'количество конфорок'],
    ['kochzonen', 'конфорки'], ['heizelemente', 'конфорки'], ['restwaermeanzeige', 'индикатор остаточного тепла'],
    ['garantie', 'гарантия'], ['herstellungsland', 'страна-производитель'], ['ursprungsland', 'страна-производитель']
];
const OUR_ALIAS = {
    'стиль': ['стиль', 'stil', 'дизайн'],
    'коллекция': ['коллекция', 'produktlinie', 'kollektion'],
    'тип': ['тип', 'geraetetyp', 'bauform', 'mikrowellentyp', 'backofentyp'],
    'тип управления': ['тип управления', 'steuerung', 'bedienung', 'bedienungsart'],
    'управление': ['управление', 'steuerung', 'bedienung'],
    'количество программ': ['количество программ', 'anzahl der programme', 'anzahl der automatikprogramme', 'anzahl der automatik-programmen', 'количество автопрограмм', 'количество специальных функций'],
    'количество автопрограмм': ['количество автопрограмм', 'anzahl der automatikprogramme', 'количество специальных функций', 'anzahl der sonderfunktionen'],
    'количество специальных функций': ['количество специальных функций', 'anzahl der sonderfunktionen', 'количество автопрограмм'],
    'специальные функции': ['специальные функции', 'sonderfunktionen', 'автопрограммы', 'automatik-programmen'],
    'автоматические программы': ['автоматические программы', 'автопрограммы', 'специальные функции', 'automatikprogramme'],
    'программы': ['программы', 'programme', 'автопрограммы', 'специальные функции'],
    'количество уровней мощности': ['количество уровней мощности', 'anzahl der leistungsstufen', 'leistungsstufen', 'количество уровней мощности свч'],
    'количество уровней мощности свч': ['количество уровней мощности свч', 'anzahl der mikrowellenleistungsstufen'],
    'количество конфорок': ['количество конфорок', 'anzahl der kochstellen', 'anzahl der flammbereiche', 'kochzonen', 'heizelemente'],
    'конфорки': ['конфорки', 'kochzonen', 'описание конфорок'],
    'описание конфорок': ['описание конфорок', 'kochzonen'],
    'цвет': ['цвет', 'farbe', 'ausfuehrung', 'цвет корпуса'],
    'исполнение': ['исполнение', 'ausfuehrung'],
    'материал поверхности': ['материал поверхности', 'oberflaeche'],
    'материал рабочей камеры': ['материал рабочей камеры', 'garraum'],
    'внутреннее покрытие': ['внутреннее покрытие', 'garraum', 'innenbeschichtung'],
    'таймер': ['таймер', 'zeitschaltuhr', 'timer', 'schaltuhr', 'kurzzeitwecker'],
    'дисплей': ['дисплей', 'display'],
    'блокировка от детей': ['блокировка от детей', 'kindersicherung'],
    'индикатор остаточного тепла': ['индикатор остаточного тепла', 'restwaermeanzeige'],
    'конвекция': ['конвекция', 'heissluft', 'система горячего воздуха'],
    'гриль': ['гриль', 'grill', 'quarzgrill'],
    'размораживание по весу': ['размораживание по весу', 'разморозка по весу', 'auftauen nach gewicht'],
    'автоматическое размораживание': ['автоматическое размораживание', 'auftauautomatik'],
    'мощность подключения': ['мощность подключения', 'энергопотребление', 'gesamtanschlusswert', 'gesamtanschluss', 'anschlusswert', 'leistungsaufnahme'],
    'энергопотребление': ['энергопотребление', 'мощность подключения', 'energieverbrauch', 'gesamtanschluss'],
    'напряжение': ['напряжение', 'netzspannung', 'spannung'],
    'частота': ['частота', 'netzfrequenz', 'frequenz'],
    'вес нетто': ['вес нетто', 'nettogewicht'], 'вес брутто': ['вес брутто', 'bruttogewicht'], 'вес': ['вес', 'gewicht'],
    'габариты': ['габариты', 'geraetemaesse', 'abmessung'],
    'габариты упаковки': ['габариты упаковки', 'размер упаковки', 'verpackungsmaesse'],
    'размеры ниши': ['размеры ниши', 'минимальные размеры для встраивания', 'nischenmasse', 'einbaumasse'],
    'страна-производитель': ['страна-производитель', 'herstellungsland', 'ursprungsland'],
    'гарантия': ['гарантия', 'garantie'], 'источник энергии': ['источник энергии', 'energiequelle'],
    'класс энергоэффективности': ['класс энергоэффективности', 'energieeffizienzklasse'],
    'объем': ['объем', 'volumen', 'bruttovolumen', 'garraumvolumen', 'inhalt', 'вместимость'],
    'объем морозильной камеры': ['объем морозильной камеры', 'объем морозильного отделения', 'gefrierraumvolumen', 'volumen gefrierraum', 'gefrierraum', 'tiefkuehlfaecher', 'summe der volumen der tiefkuehlfaecher'],
    'объем холодильной камеры': ['объем холодильной камеры', 'объем холодильного отделения', 'kuehlraumvolumen', 'volumen kuehlraum', 'kuehlraum', 'summe der volumen der kuehlfaecher']
};
const QUALIFIERS = ['упаковк', 'verpackung', 'ниш', 'nischen', 'встраиван', 'einbau', 'подключен', 'anschluss', 'управлен', 'steuerung', 'bedienung', 'фурнитур', 'грил', 'grill', 'свч', 'mikrowelle', 'конвекц', 'heissluft', 'передн', 'vorne', 'задн', 'hinten', 'прав', 'rechts', 'лев', 'links', 'центральн', 'mitte', 'диаметр', 'durchmesser', 'камер', 'холодильн', 'морозильн', 'нетто', 'netto', 'брутто', 'brutto'];
function qualifierSig(kn) { const s = new Set(); for (const q of QUALIFIERS) if (kn.includes(q)) s.add(q); return s; }
function sigEqual(a, b) { if (a.size !== b.size) return false; for (const x of a) if (!b.has(x)) return false; return true; }
function extractOfficialValue(nameOurs, sp) {
    if (!sp || !Object.keys(sp).length) return null;
    const no = normKey(nameOurs);
    if (/объем|объём|volumen|volume/.test(no)) {
        const isFr = /морозильн|gefrier|tiefkuehl|freezer|congel/.test(no);
        const isCo = /холодильн|kuehl|kuhl|fridge|refriger|cool/.test(no);
        if (isFr || isCo) {
            const cre = isFr ? /морозильн|gefrier|tiefkuehl|freezer|congel/ : /холодильн|kuehl|kuhl|fridge|refriger|cool/;
            for (const [k, v] of Object.entries(sp)) {
                const kn = normKey(k);
                if (/gesamt|total|brutto|общ/.test(kn)) continue;
                if (cre.test(kn) && (/объем|объём|volumen|volume|inhalt|kapaz/.test(kn) || /камера|raum|compart|отделени/.test(kn))) return { val: v, rule: null };
            }
            return null;
        }
    }
    const rule = SMART_RULES.find(r => r.matchOurs(no));
    if (rule) { const v = rule.extract(sp, nameOurs); if (v) return { val: v, rule }; }
    for (const [k, v] of Object.entries(sp)) if (normKey(k) === no) return { val: v, rule: null };
    const al = OUR_ALIAS[no] || [];
    for (const [k, v] of Object.entries(sp)) if (al.includes(normKey(k))) return { val: v, rule: null };
    const so = qualifierSig(no);
    for (const [k, v] of Object.entries(sp)) { const kn = normKey(k); if (kn.length >= 4 && (kn.includes(no) || no.includes(kn)) && sigEqual(so, qualifierSig(kn))) return { val: v, rule: null }; }
    const hits = [];
    for (const [k, v] of Object.entries(sp)) {
        const kn = normKey(k);
        for (const [frag, alias] of DE_KEY_MAP) if (kn.includes(frag)) { if (no === alias || no.includes(alias) || (alias.includes(no) && no.length >= 6)) hits.push(v); break; }
    }
    if (hits.length) { const simple = hits.find(v => isYes(v) || isNo(v)); return { val: simple || hits.slice().sort((a, b) => String(a).length - String(b).length)[0], rule: null }; }
    return null;
}
function smartCompareValues(oursVal, offVal, rule) {
    if (!oursVal || !offVal || offVal === '—' || oursVal === '—') return { status: 'only_one', subItems: null };
    const subs = splitSubItems(oursVal);
    if (subs.length > 1) {
        const marks = subs.map(t => ({ text: t, ok: itemMatchesText(t, offVal) }));
        const p = marks.filter(m => m.ok).length;
        return { status: p === marks.length ? 'ok' : (p > 0 ? 'partial' : 'diff'), subItems: marks };
    }
    if (rule && rule.compare) { const r = rule.compare(oursVal, offVal); if (r !== null) return { status: r ? 'ok' : 'diff', subItems: null }; }
    const ca = canonicalTerm(oursVal), cb = canonicalTerm(offVal), cbT = canonicalTerm(translateDe(offVal) || offVal);
    if (ca === cb || cb.includes(ca) || ca.includes(cb) || ca === cbT || cbT.includes(ca) || ca.includes(cbT)) return { status: 'ok', subItems: null };
    const fa = parseFlexibleNumber(oursVal), fb = parseFlexibleNumber(offVal);
    if (fa != null && fb != null && Math.abs(fa - fb) < 0.051) return { status: 'ok', subItems: null };
    if (isYes(oursVal) && isYes(offVal)) return { status: 'ok', subItems: null };
    if (isNo(oursVal) && isNo(offVal)) return { status: 'ok', subItems: null };
    if ((isYes(oursVal) && isNo(offVal)) || (isNo(oursVal) && isYes(offVal))) return { status: 'diff', subItems: null };
    return { status: 'diff', subItems: null };
}
function combineStatus(a, b) { if (a === 'ok' && b === 'ok') return 'ok'; if (a === 'ok' || b === 'ok' || a === 'partial' || b === 'partial') return 'partial'; return 'diff'; }
function isDesignRow(n, v) { const kn = normKey(n); return kn.startsWith('дизайн') || /домино|domino/i.test(n) || canonicalTerm(v) === 'домино'; }
function compareAll(oursSpecs, ruSpecs, deSpecs, ctx) {
    ctx = ctx || {};
    const programNames = ctx.programNames || new Set();
    const rows = [];
    const bn = Object.keys(oursSpecs).filter(isBurnerRow);
    const aRu = assignBurners(oursSpecs, bn, parseBurners(ruSpecs));
    const aDe = assignBurners(oursSpecs, bn, parseBurners(deSpecs));
    const ourW = extractDimension(oursSpecs, 'width');
    for (const [name, valOurs] of Object.entries(oursSpecs)) {
        /* спец. режимы / программы: ищем в тексте описания оф. */
        if (programNames.has(name) || (isProgramAlias(name) && (isYes(valOurs) || isNo(valOurs)))) {
            const ruP = programPresence(name, ctx.ruSrc);
            const deP = programPresence(name, ctx.deSrc);
            const ourYes = isYes(valOurs), ourNo = isNo(valOurs);
            const stFor = p => p == null ? 'only_one' : (ourYes ? (p ? 'ok' : 'diff') : ourNo ? (p ? 'diff' : 'ok') : (p ? 'partial' : 'only_one'));
            const sr = stFor(ruP), sd = stFor(deP);
            let st = 'only_one';
            if (ruP != null && deP != null) st = combineStatus(sr, sd);
            else if (ruP != null) st = sr;
            else if (deP != null) st = sd;
            const disp = p => p == null ? '—' : (p ? 'есть (в описании)' : 'нет в описании');
            rows.push({ name, ours: valOurs || '—', ru: disp(ruP), de: disp(deP), status: st, subItemsRu: null, subItemsDe: null, note: 'по списку программ / спец. функций в описании оф.' });
            continue;
        }
        if (isDesignRow(name, valOurs)) {
            const dom = /домино|domino/i.test(name) || canonicalTerm(valOurs) === 'домино';
            if (dom) {
                const w = ourW != null ? ourW : (extractDimension(ruSpecs, 'width') || extractDimension(deSpecs, 'width'));
                const okW = w != null && Math.abs(w - 30) <= 3;
                rows.push({ name, ours: valOurs || '—', ru: w != null ? `домино (ширина ${w} см)` : 'домино', de: '—', status: okW ? 'ok' : 'only_one', subItemsRu: null, subItemsDe: null, note: okW ? '' : 'ширина не ~30 см, проверьте фото' });
            } else rows.push({ name, ours: valOurs || '—', ru: '—', de: '—', status: 'only_one', subItemsRu: null, subItemsDe: null, note: 'дизайн не сопоставляется со стилем' });
            continue;
        }
        if (isHeatingRow(name, valOurs)) {
            const ourCls = heatingClass(valOurs);
            const ru = heatingFromSpecs(ruSpecs, false), de = heatingFromSpecs(deSpecs, true);
            const found = [ru, de].filter(x => x && x.cls);
            let st = 'only_one', note = '';
            if (ourCls && found.length) {
                st = found.some(x => x.cls === ourCls) ? 'ok' : 'diff';
                if (st === 'ok' && ourCls === 'elec' && /инфракрасн/i.test(valOurs)) note = 'инфракрасная = электрическая (hi-light)';
            }
            rows.push({ name, ours: valOurs || '—', ru: ru ? ru.val : '—', de: de ? de.val : '—', status: st, subItemsRu: null, subItemsDe: null, note });
            continue;
        }
        if (isBurnerRow(name)) {
            const r = aRu[name] || { val: null, status: 'only_one', note: '' }, d = aDe[name] || { val: null, status: 'only_one', note: '' };
            let st = 'only_one';
            if (r.val && d.val) st = combineStatus(r.status, d.status);
            else if (r.val) st = r.status;
            else if (d.val) st = d.status;
            rows.push({ name, ours: valOurs || '—', ru: r.val || '—', de: d.val || '—', status: st, subItemsRu: null, subItemsDe: null, note: [r.note, d.note].filter(Boolean).join('; ') });
            continue;
        }
        const re = extractOfficialValue(name, ruSpecs), de = extractOfficialValue(name, deSpecs);
        const vr = re ? re.val : null, vd = de ? de.val : null;
        const rule = (re && re.rule) || (de && de.rule);
        const cr = smartCompareValues(valOurs, vr, rule), cd = smartCompareValues(valOurs, vd, rule);
        let st = 'only_one';
        if (vr && vd) st = combineStatus(cr.status, cd.status);
        else if (vr) st = cr.status;
        else if (vd) st = cd.status;
        rows.push({ name, ours: valOurs || '—', ru: vr || '—', de: vd || '—', status: st, subItemsRu: cr.subItems, subItemsDe: cd.subItems, note: '' });
    }
    return rows;
}

/* ==================== ПАРСИНГ ==================== */
function textOf(el) {
    if (!el) return '';
    const c = el.cloneNode(true);
    c.querySelectorAll('script,style,svg,.glossary-tooltip,.ks-status,.ks-showbtn,.ks-off-orig,.ks-inline').forEach(n => n.remove());
    return c.textContent.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}
function escapeHtml(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function copyText(s) { try { GM_setClipboard(s, 'text'); } catch (e) { navigator.clipboard && navigator.clipboard.writeText(s); } }
const APPEND_DUP_RE = /kochzonen|конфорк|ausstattung|особенности|программ|funktionen|zubehoer|комплект|sonderfunktionen/i;
function extractKeyValueMap(doc, groups) {
    const map = {};
    const skip = new Set(['характеристика', 'итог', 'параметр', 'свойство', 'наименование', 'у нас', 'kaiser-store', 'kaiser.ru', 'kaiser-olan.de']);
    const own = el => !!(el.closest && el.closest('#ks-root, #ks-panel, .ks-pop'));
    const put = (k, v, g) => { if (!k || !v || skip.has(normKey(k))) return; if (map[k] == null) map[k] = v; else if (APPEND_DUP_RE.test(k) && v !== map[k] && !map[k].includes(v)) map[k] += '; ' + v; if (groups && g && groups[k] == null) groups[k] = g; };
    doc.querySelectorAll('tr').forEach(tr => { if (own(tr)) return; const c = Array.from(tr.querySelectorAll('th,td')); if (c.length >= 2) put(textOf(c[0]), textOf(c[c.length - 1]), ''); });
    doc.querySelectorAll('.characteristics__row, .char-row, .tech-spec-row, [class*="param-row"]').forEach(row => {
        if (own(row)) return;
        const k = row.querySelector('.characteristics__name, .name, .param, [class*="name"]');
        const v = row.querySelector('.characteristics__property, .value, [class*="value"]');
        if (k && v) {
            const lis = v.querySelectorAll('li');
            const blk = row.closest('.characteristics__block');
            const g = blk ? textOf(blk.querySelector('.characteristics__title-text, .characteristics__title')) : '';
            put(textOf(k), lis.length ? Array.from(lis).map(li => textOf(li)).join('; ') : textOf(v), g);
        }
    });
    doc.querySelectorAll('dl').forEach(dl => { if (own(dl)) return; const dt = dl.querySelectorAll('dt'), dd = dl.querySelectorAll('dd'); dt.forEach((d, i) => { if (dd[i]) put(textOf(d), textOf(dd[i]), ''); }); });
    return map;
}
function extractDescriptionSpecs(doc) {
    const map = {};
    const cont = doc.querySelector('#tab-description, #tab-beschreibung, [itemprop="description"], .tab-content[id*="description"], .woocommerce-product-details__short-description, .product-description, .entry-content');
    if (!cont) return { map, count: 0, text: '', items: [] };
    const blocks = Array.from(cont.querySelectorAll('p,div,li')).filter(el => !el.querySelector('p,div,li,table,ul')).map(el => textOf(el)).filter(t => t && t !== '&nbsp;');
    const heads = [
        { re: /^(\d+)\s+(?:специальных?\s+функци\w*|sonderfunktionen|specialfunktionen)/i, key: 'Количество специальных функций', list: 'Специальные функции' },
        { re: /^(\d+)\s+(уровн\w+\s+мощности(?:\s+(.+))?|leistungsstufen(?:\s+(.+))?)/i, key: 'Количество уровней мощности', dyn: true },
        { re: /^разморозка по весу|^auftauen nach gewicht/i, key: 'Размораживание по весу', val: 'есть' },
        { re: /^кварцовый гриль|^quarzgrill/i, key: 'Гриль', val: 'кварцевый' },
        { re: /^система горячего воздуха|^hei[sß]luftsystem/i, key: 'Конвекция', val: 'есть' },
        { re: /^электронный таймер|^elektronische schaltuhr/i, key: 'Таймер', val: 'есть (электронный)' },
        { re: /^индикатор остаточного тепла|^restw[aä]rmeanzeige/i, key: 'Индикатор остаточного тепла', val: 'есть' },
        { re: /^ankoch-elektronik|^ankochautomatik/i, key: 'Автоматика закипания', val: 'есть' },
        { re: /^glaskeramik-kochfelder|^керамическая варочная поверхность/i, key: 'Материал поверхности', val: 'стеклокерамика' }
    ];
    const isHead = t => heads.some(h => h.re.test(t)) || /^пользовательские приложения/i.test(t) || /^\d+\s+(уровн|special|sonder|специальн)/i.test(t);
    let allItems = [];
    for (let i = 0; i < blocks.length; i++) {
        const t = blocks[i];
        const kv = t.match(/^([^:]{2,60}):\s*(.+)$/);
        if (kv && !/https?/i.test(kv[1])) { const k = kv[1].trim(), v = kv[2].trim(); if (k && v && map[k] == null) map[k] = v; }
        for (const h of heads) {
            const m = t.match(h.re); if (!m) continue;
            if (h.dyn) {
                const suf = (m[2] || m[3] || '').trim(); let key = h.key;
                if (/свч/i.test(suf)) key = 'Количество уровней мощности СВЧ';
                else if (/горяч|heissluft|конвекц/i.test(suf)) key = 'Количество уровней мощности микроволн + конвекция';
                else if (/грил|grill/i.test(suf)) key = 'Количество уровней мощности микроволн + гриль';
                else if (suf) key = h.key + ' ' + suf;
                if (map[key] == null) map[key] = m[1];
            } else if (h.list) {
                if (map[h.key] == null) map[h.key] = m[1];
                const items = [];
                for (let j = i + 1; j < blocks.length; j++) {
                    const nt = blocks[j];
                    if (isHead(nt) || /^[^:]{2,60}:\s/.test(nt)) break;
                    if (nt.includes('•')) nt.split('•').forEach(x => { const it = x.trim(); if (it.length > 1) { const tr = translateDe(it); items.push(tr && tr !== it ? it + ' (' + tr + ')' : it); } });
                }
                if (items.length) {
                    allItems = allItems.concat(items);
                    if (map[h.list] == null) map[h.list] = items.join('; ');
                    if (map['Автопрограммы'] == null) map['Автопрограммы'] = items.join('; ');
                    if (map['Количество автопрограмм'] == null) map['Количество автопрограмм'] = String(items.length);
                }
            } else if (h.val) {
                let v = h.val;
                if (h.key === 'Размораживание по весу') { const rng = blocks.slice(i + 1, i + 3).join(' ').match(/от\s*([\d.,]+)\s*до\s*([\d.,]+)\s*кг/i); if (rng) v += ` (${rng[1]}–${rng[2]} кг)`; }
                if (map[h.key] == null) map[h.key] = v;
            }
        }
        if (/^пользовательские приложения/i.test(t)) { const mm = blocks.slice(i + 1, i + 3).join(' ').match(/до\s*(\d+)\s*последовательных/i); if (mm && map['Пользовательские программы (шагов)'] == null) map['Пользовательские программы (шагов)'] = mm[1]; }
    }
    const rawText = blocks.join(' \n ');
    const text = translateDe(rawText) || rawText;
    return { map, count: Object.keys(map).length, text, items: allItems };
}
function mergeSpecs(doc) {
    const specs = extractKeyValueMap(doc);
    const d = extractDescriptionSpecs(doc);
    let added = 0;
    for (const [k, v] of Object.entries(d.map)) if (specs[k] == null) { specs[k] = v; added++; }
    return { specs, descAdded: added, descText: d.text, descItems: d.items };
}

/* ==================== СЕТЬ / ПОИСК ==================== */
function gmFetch(url, ms = 8500) {
    return new Promise((res, rej) => {
        try {
            GM_xmlhttpRequest({ method: 'GET', url, timeout: ms, headers: { 'User-Agent': navigator.userAgent, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'ru,en;q=0.9,de;q=0.8' }, onload: r => res(r), onerror: e => rej(e || new Error('net')), ontimeout: () => rej(new Error('timeout')) });
        } catch (e) { rej(e); }
    });
}
function evaluateCandidate(doc, url, model, ourColor) {
    const h1 = textOf(doc.querySelector('h1')) || doc.title || '';
    if (!h1 || /не найден|страница не найдена|404|каталог|suche|поиск/i.test(h1)) return null;
    const core = modelCore(model), full = modelKey(model);
    const info = textOf(doc.querySelector('.product-info, #product')) || '';
    const mf = (info.match(/Модель:\s*([A-Za-zА-Я0-9 \-]+)/i) || [])[1] || '';
    const cm = extractModel(mf) || extractModel(h1);
    const ck = modelKey(cm || h1);
    if (!core || !ck.includes(core)) return null;
    const mg = mergeSpecs(doc);
    if (Object.keys(mg.specs).length <= 2) return null;
    const color = colorFromSpecs(mg.specs) || detectColor(h1) || colorHintFromModel(cm);
    const exact = ck.includes(full);
    let score = exact ? 2 : 0;
    if (ourColor && color && color.key === ourColor.key) score += 2; else if (ourColor && color) score -= 1;
    return { ok: true, specs: mg.specs, descAdded: mg.descAdded, descText: mg.descText, descItems: mg.descItems, url, title: h1, modelOfficial: cm || h1, color, exact, score, ts: Date.now() };
}
function pickBest(b, c) { if (!c) return b; if (!b || c.score > b.score) return c; return b; }
async function searchKaiserRu(model, ourColor, onProgress) {
    const ck = CACHE_PREFIX_RU + modelKey(model) + '_' + (ourColor ? ourColor.key : 'x');
    const cached = GM_getValue(ck, null);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached;
    const clean = model.replace(/\s+/g, ' ').trim();
    const noSp = modelKey(clean), core = modelCore(clean);
    const cm = clean.match(/^([A-ZА-Я]{1,4}\s*\d{2,5})/i);
    const coreModel = cm ? cm[1] : clean;
    const queries = [clean, noSp]; if (coreModel && !queries.includes(coreModel)) queries.push(coreModel);
    if (onProgress) onProgress('Запрос к kaiser.ru (' + clean + ')...');
    const slug = clean.toLowerCase().replace(/\s+/g, '-');
    const direct = [
        RU_ORIGIN + '/vstraivaemaia_tehnika/' + encodeURIComponent(clean.toLowerCase()) + '.html',
        RU_ORIGIN + '/vstraivaemaia_tehnika/' + slug + '.html',
        RU_ORIGIN + '/vstraivaemaia_tehnika/' + noSp.toLowerCase() + '.html',
        RU_ORIGIN + '/otdelnostoiashchaia_tehnika/' + slug + '.html',
        RU_ORIGIN + '/mikrovoln/' + encodeURIComponent(clean.toLowerCase()) + '.html'
    ];
    let best = null;
    for (const u of direct) {
        try {
            const r = await gmFetch(u, 4000);
            if (r.status === 200) {
                const c = evaluateCandidate(new DOMParser().parseFromString(r.responseText, 'text/html'), u, model, ourColor);
                if (c) { if (c.score >= 4) { GM_setValue(ck, c); return c; } best = pickBest(best, c); }
            }
        } catch (e) {}
    }
    for (const q of queries) {
        const su = RU_ORIGIN + '/search/?search=' + encodeURIComponent(q);
        try {
            const r = await gmFetch(su, 6000);
            if (r.status === 403 || r.status === 429) return { ok: false, specs: {}, blocked: true, status: r.status, query: clean };
            if (r.responseText && (r.responseText.includes('SmartCaptcha') || r.responseText.includes('challenge-form'))) return { ok: false, specs: {}, captcha: true, query: clean };
            if (r.status !== 200) continue;
            const doc = new DOMParser().parseFromString(r.responseText, 'text/html');
            const urls = [], seen = new Set();
            for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
                const href = a.getAttribute('href') || '';
                if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
                let dec = href; try { dec = decodeURIComponent(href); } catch (e) {}
                const comb = (dec + ' ' + textOf(a)).toLowerCase();
                if (comb.includes('/search/') || comb.includes('route=product/search') || comb.includes('/cart') || comb.includes('/checkout')) continue;
                if (!modelKey(comb).includes(core)) continue;
                let abs; try { abs = new URL(href, RU_ORIGIN).href; } catch (e) { continue; }
                if (seen.has(abs)) continue; seen.add(abs);
                urls.push({ url: abs, exact: modelKey(comb).includes(noSp) });
            }
            urls.sort((a, b) => (b.exact ? 1 : 0) - (a.exact ? 1 : 0));
            for (const c of urls.slice(0, 4)) {
                try {
                    const pr = await gmFetch(c.url, 6000);
                    if (pr.status !== 200) continue;
                    const cand = evaluateCandidate(new DOMParser().parseFromString(pr.responseText, 'text/html'), c.url, model, ourColor);
                    if (cand) { if (cand.score >= 4) { GM_setValue(ck, cand); return cand; } best = pickBest(best, cand); }
                } catch (e) {}
            }
        } catch (e) {}
    }
    if (best) { GM_setValue(ck, best); return best; }
    return { ok: false, specs: {}, query: clean, notFound: true, searchUrl: RU_ORIGIN + '/search/?search=' + encodeURIComponent(clean) };
}
async function searchKaiserDe(model, ourColor, onProgress) {
    const ck = CACHE_PREFIX_DE + modelKey(model) + '_' + (ourColor ? ourColor.key : 'x');
    const cached = GM_getValue(ck, null);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) return cached;
    const clean = model.replace(/\s+/g, ' ').trim();
    const slug = clean.toLowerCase().replace(/\s+/g, '-');
    const core = modelCore(clean), mk = modelKey(clean);
    const cands = [DE_ORIGIN + '/produkt/' + slug + '/', DE_ORIGIN + '/einbaubackofen/' + slug + '/', DE_ORIGIN + '/kuhlschranke/' + slug + '/', DE_ORIGIN + '/' + slug + '/'];
    if (onProgress) onProgress('Запрос к kaiser-olan.de (' + clean + ')...');
    let best = null;
    for (const u of cands) {
        try {
            const r = await gmFetch(u);
            if (r.status === 404) continue;
            const c = evaluateCandidate(new DOMParser().parseFromString(r.responseText, 'text/html'), u, model, ourColor);
            if (c) { if (c.score >= 4) { GM_setValue(ck, c); return c; } best = pickBest(best, c); }
        } catch (e) {}
    }
    try {
        const r = await gmFetch(DE_ORIGIN + '/?s=' + encodeURIComponent(clean));
        const doc = new DOMParser().parseFromString(r.responseText, 'text/html');
        const urls = [], seen = new Set();
        for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
            const href = a.getAttribute('href') || '';
            let dec = href; try { dec = decodeURIComponent(href); } catch (e) {}
            if (!modelKey(dec + ' ' + a.textContent).includes(core)) continue;
            if (dec.includes('/?s=') || dec.includes('/category/')) continue;
            let abs; try { abs = new URL(href, DE_ORIGIN).href; } catch (e) { continue; }
            if (seen.has(abs)) continue; seen.add(abs);
            urls.push({ url: abs, exact: modelKey(dec + ' ' + a.textContent).includes(mk) });
        }
        urls.sort((a, b) => (b.exact ? 1 : 0) - (a.exact ? 1 : 0));
        for (const c of urls.slice(0, 4)) {
            try {
                const pr = await gmFetch(c.url);
                const cand = evaluateCandidate(new DOMParser().parseFromString(pr.responseText, 'text/html'), c.url, model, ourColor);
                if (cand) { if (cand.score >= 4) { GM_setValue(ck, cand); return cand; } best = pickBest(best, cand); }
            } catch (e) {}
        }
    } catch (e) {}
    if (best) { GM_setValue(ck, best); return best; }
    return { ok: false, specs: {} };
}
function colorNoteFor(res, ourColor) {
    if (!res || !res.ok || !ourColor) return '';
    if (res.color && res.color.key !== ourColor.key) return '⚠️ другой цвет: у нас «' + ourColor.label + '», на сайте «' + res.color.label + '»';
    if (!res.exact) return '⚠️ вариант модели: ' + (res.modelOfficial || '');
    return '';
}
function clearCache() {
    try { let n = 0; for (const k of GM_listValues()) if (/^ks_(ru|de)_v\d+_/.test(k)) { GM_deleteValue(k); n++; } return n; } catch (e) { return 0; }
}

/* ==================== UI ==================== */
GM_addStyle(`
#ks-root{position:fixed;inset:0;z-index:2147483640;pointer-events:none;color:#212121;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:13px;line-height:1.45}
:where(#ks-root *){box-sizing:border-box;margin:0;padding:0;font-family:inherit;line-height:inherit}
#ks-toggle{pointer-events:auto;position:fixed;right:18px;bottom:18px;display:flex;align-items:center;gap:10px;background:linear-gradient(135deg,#e2001a,#b00016);border:1px solid #b00016;color:#fff;padding:11px 18px;border-radius:999px;cursor:pointer;font-size:13px;font-weight:700;box-shadow:0 8px 24px rgba(226,0,26,.35)}
#ks-toggle .led{width:9px;height:9px;border-radius:50%;background:rgba(255,255,255,.5)}
#ks-toggle.ok .led{background:#7CFC9A}#ks-toggle.diff .led{background:#ffd7d7}#ks-toggle.partial .led{background:#ffe08a}#ks-toggle.wait .led{background:#ffe08a;animation:ksp 1s infinite}
@keyframes ksp{50%{opacity:.3}}
#ks-panel{pointer-events:auto;position:fixed;right:16px;bottom:70px;width:min(760px,calc(100vw - 24px));max-height:min(86vh,820px);display:none;flex-direction:column;background:#fff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.18)}
#ks-panel.open{display:flex}
#ks-head{display:flex;align-items:center;gap:9px;padding:12px 15px;border-bottom:1px solid #eceff1;flex-wrap:wrap;background:#fff}
#ks-head .logo{width:32px;height:32px;border-radius:8px;background:linear-gradient(135deg,#e2001a,#b00016);display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff;font-size:15px}
#ks-head b{font-size:13.5px;letter-spacing:.04em;text-transform:uppercase;color:#212121}
#ks-head .ver{font-size:10px;color:#6b7280;border:1px solid #e5e7eb;padding:3px 8px;border-radius:999px}
#ks-head .st{margin-left:auto;font-size:11px;font-weight:700;padding:5px 11px;border-radius:999px;border:1px solid #e5e7eb;color:#6b7280}
#ks-head .st.ok{color:#16a34a;border-color:#bbf7d0;background:#f0fdf4}#ks-head .st.diff{color:#dc2626;border-color:#fecaca;background:#fef2f2}#ks-head .st.partial{color:#d97706;border-color:#fde68a;background:#fffbeb}
.ks-hbtn{background:#fff;border:1px solid #e5e7eb;color:#6b7280;border-radius:999px;padding:6px 12px;font-size:11px;font-weight:700;cursor:pointer}
.ks-hbtn.on{color:#fff;background:#e2001a;border-color:#e2001a}
#ks-close{background:#fff;border:1px solid #e5e7eb;color:#6b7280;width:32px;height:32px;border-radius:8px;cursor:pointer;font-size:14px}
#ks-body{overflow-y:auto;padding:14px 15px;flex:1;background:#fafafa}
#ks-body::-webkit-scrollbar{width:10px}#ks-body::-webkit-scrollbar-thumb{background:#e2001a;border-radius:99px;border:2px solid #fafafa}
.ks-meta{font-size:11.5px;color:#6b7280;margin-bottom:8px}.ks-meta b{color:#212121}
.ks-meta a{color:#e2001a;text-decoration:none;font-weight:600}.ks-meta a:hover{text-decoration:underline}
.ks-chips{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:10px}
.ks-chip{display:inline-flex;gap:6px;font-size:11px;font-weight:700;padding:6px 12px;border-radius:999px;background:#fff;border:1px solid #e5e7eb;color:#6b7280}
.ks-chip.diff{background:#fef2f2;border-color:#fecaca;color:#dc2626}
.ks-chip.ok{background:#f0fdf4;border-color:#bbf7d0;color:#16a34a}
.ks-chip.partial{background:#fffbeb;border-color:#fde68a;color:#d97706}
.ks-chip.warn{background:#fffbeb;border-color:#fde68a;color:#d97706}
.ks-src{border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;margin-bottom:12px;background:#fff}
.ks-src-head{background:#fff;padding:10px 14px;font-size:12px;font-weight:700;display:flex;justify-content:space-between;gap:10px;align-items:center;border-bottom:1px solid #eceff1;color:#212121}
.ks-src-head a{color:#e2001a;font-size:10.5px;text-decoration:none;padding:4px 9px;border:1px solid #fecaca;border-radius:999px;background:#fef2f2}
.ks-table{width:100%;border-collapse:collapse;font-size:11.5px;background:#fff}
.ks-table th{background:#f7f7f8;color:#6b7280;text-align:left;padding:8px 12px;font-size:10px;text-transform:uppercase}
.ks-table td{padding:9px 12px;border-top:1px solid #f0f0f0;vertical-align:top;word-break:break-word}
.ks-table tr.diff td{background:#fef2f2}.ks-table tr.partial td{background:#fffbeb}
.ks-table td.f{color:#212121;font-weight:600;width:28%}
.ks-off-tr{display:block}.ks-off-orig{display:block;color:#9ca3af;font-size:10px;margin-top:3px;font-style:italic}
.ks-note{color:#d97706;font-size:10px;margin-top:3px}
.ks-show{background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:5px 9px;cursor:pointer;font-size:11px;font-weight:700}
.ks-show.diff{color:#dc2626;border-color:#fecaca}.ks-show.partial{color:#d97706;border-color:#fde68a}.ks-show.ok{color:#16a34a;border-color:#bbf7d0}
.ks-empty{padding:16px;text-align:center;color:#16a34a;font-size:12px}
.ks-warn{background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:10px 12px;font-size:11.5px;color:#d97706;margin-bottom:10px}
.ks-btn{display:inline-flex;gap:7px;background:linear-gradient(135deg,#e2001a,#b00016);color:#fff;border:0;border-radius:10px;padding:9px 16px;font-size:12px;font-weight:800;cursor:pointer}
.ks-btn.ghost{background:#fff;color:#212121;border:1px solid #e5e7eb}
.ks-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.ks-pop{position:fixed;z-index:2147483647;width:min(420px,calc(100vw - 24px));background:#fff;border:1px solid #e5e7eb;border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,.2);padding:14px;font-size:12px;max-height:82vh;overflow-y:auto;color:#212121}
.ks-pop .lbl{color:#6b7280;font-size:10px;text-transform:uppercase;margin-top:10px;font-weight:700}
.ks-pop .val{margin-top:4px;padding:8px 10px;background:#f7f7f8;border-radius:8px;border-left:3px solid #e2001a;word-break:break-word;white-space:pre-line}
.ks-pop .val.orig{border-left-color:#9ca3af;color:#6b7280;font-style:italic;font-size:11px}
.ks-pop .verdict{margin-top:12px;padding:10px 12px;border-radius:10px;font-size:11.5px}
.ks-pop .verdict.ok{background:#f0fdf4;color:#16a34a}.ks-pop .verdict.diff{background:#fef2f2;color:#dc2626}
.ks-pop .verdict.partial{background:#fffbeb;color:#d97706}.ks-pop .verdict.only_one{background:#f7f7f8;color:#6b7280}
.ks-pop .note{color:#6b7280;font-size:10.5px;margin-top:6px}
.ks-pop .act{display:flex;gap:7px;margin-top:12px;flex-wrap:wrap}
.ks-pop button{font-size:11px;padding:6px 11px;border-radius:8px;border:1px solid #e2001a;background:#e2001a;color:#fff;cursor:pointer;font-weight:700}
.ks-pop button.sec{background:#fff;color:#212121;border-color:#e5e7eb}
.ks-inline{display:inline-flex;align-items:center;gap:5px;margin-left:8px;padding:3px 10px;border-radius:999px;font-size:10px;font-weight:700;cursor:pointer;border:1px solid;vertical-align:middle;background:#fff}
.ks-st-ok{color:#16a34a;border-color:#bbf7d0;background:#f0fdf4}
.ks-st-diff{color:#dc2626;border-color:#fecaca;background:#fef2f2}
.ks-st-partial{color:#d97706;border-color:#fde68a;background:#fffbeb}
.ks-st-only_one{color:#6b7280;border-color:#e5e7eb;background:#f7f7f8}
.characteristics__row.ks-row-ok .characteristics__property{background:rgba(22,163,74,.06)!important;box-shadow:inset 3px 0 0 #22c55e}
.characteristics__row.ks-row-diff .characteristics__property{background:rgba(220,38,38,.06)!important;box-shadow:inset 3px 0 0 #e2001a}
.characteristics__row.ks-row-partial .characteristics__property{background:rgba(217,119,6,.06)!important;box-shadow:inset 3px 0 0 #f59e0b}
.ks-cell-ok{background:rgba(22,163,74,.07)!important;box-shadow:inset 3px 0 0 #22c55e}
.ks-cell-diff{background:rgba(220,38,38,.07)!important;box-shadow:inset 3px 0 0 #e2001a}
.ks-cell-partial{background:rgba(217,119,6,.07)!important;box-shadow:inset 3px 0 0 #f59e0b}
#ks-toast{pointer-events:auto;position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(16px);background:#e2001a;border:1px solid #b00016;color:#fff;padding:11px 20px;border-radius:12px;font-size:13px;font-weight:600;opacity:0;visibility:hidden;transition:.25s;z-index:2147483647}
#ks-toast.show{opacity:1;visibility:visible;transform:translateX(-50%)}
`);
const root = document.createElement('div');
root.id = 'ks-root';
root.innerHTML = '<button id="ks-toggle"><span class="led"></span><span id="ks-ttxt">Сверка Kaiser v' + SCRIPT_VERSION + '</span></button>' +
    '<div id="ks-panel"><div id="ks-head"><div class="logo">K</div><b>Kaiser&nbsp;Сверка</b><span class="ver">v' + SCRIPT_VERSION + '</span>' +
    '<button id="ks-tr" class="ks-hbtn on">Перевод</button><button id="ks-cache" class="ks-hbtn">Кэш</button><button id="ks-run" class="ks-hbtn">Запустить</button>' +
    '<span class="st" id="ks-st">idle</span><button id="ks-close">✕</button></div><div id="ks-body"></div></div>' +
    '<div id="ks-toast"></div>';
document.body.appendChild(root);
const $ = id => document.getElementById(id);
const body = $('ks-body');
let lastReport = null, toastT = null;
$('ks-tr').classList.toggle('on', showTr);
$('ks-tr').onclick = () => { showTr = !showTr; GM_setValue('ks_showtr', showTr); $('ks-tr').classList.toggle('on', showTr); if (lastReport) renderReport(); };
$('ks-cache').onclick = () => { const n = clearCache(); toast('Кэш очищен (' + n + ')'); lastReport = null; runNow(); };
$('ks-run').onclick = () => { lastReport = null; runNow(); };
$('ks-toggle').onclick = () => { const p = $('ks-panel'); if (!p.classList.contains('open')) { p.classList.add('open'); if (!lastReport) runNow(); } else p.classList.remove('open'); };
$('ks-close').onclick = () => $('ks-panel').classList.remove('open');
function toast(m) { const t = $('ks-toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
function setSt(cls, txt) { $('ks-st').className = 'st ' + cls; $('ks-st').textContent = txt; $('ks-toggle').className = cls; $('ks-ttxt').textContent = txt; }
function setBody(h) { body.innerHTML = h; }
function closePop() { document.querySelectorAll('.ks-pop').forEach(n => n.remove()); }
const stTitle = s => s === 'diff' ? 'Расхождение' : s === 'ok' ? 'Совпадает' : s === 'partial' ? 'Частичное совпадение' : 'Только с одной стороны';
function makeInline(rec) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ks-inline ks-st-' + rec.status;
    b.textContent = rec.status === 'diff' ? '❌ оф.' : rec.status === 'ok' ? '✔️ оф.' : rec.status === 'partial' ? '⚠️ оф.' : '· оф.';
    b.title = stTitle(rec.status);
    b.onclick = e => { e.preventDefault(); e.stopPropagation(); showPop(b, rec); };
    return b;
}
function showPop(anchor, rec) {
    closePop();
    const p = document.createElement('div'); p.className = 'ks-pop';
    const ruTr = translateDe(rec.ru), deTr = translateDe(rec.de);
    const vt = stTitle(rec.status);
    let subs = '';
    const sl = rec.subItemsRu || rec.subItemsDe;
    if (sl && sl.length) subs = '<div class="lbl">Подпункты</div>' + sl.map(m => '<div class="note">' + (m.ok ? '✅' : '❌') + ' ' + escapeHtml(m.text) + '</div>').join('');
    p.innerHTML = '<b>' + escapeHtml(rec.name) + '</b>' +
        '<div class="lbl">У нас (kaiser-store.ru)</div><div class="val">' + escapeHtml(rec.ours) + '</div>' + subs +
        '<div class="lbl">kaiser.ru</div><div class="val">' + escapeHtml(rec.ru) + (ruTr ? '<div class="ks-off-orig">↳ ' + escapeHtml(ruTr) + '</div>' : '') + '</div>' +
        '<div class="lbl">kaiser-olan.de — оригинал</div><div class="val orig">' + escapeHtml(rec.de) + '</div>' +
        (deTr ? '<div class="lbl">kaiser-olan.de — перевод</div><div class="val">' + escapeHtml(deTr) + '</div>' : '') +
        '<div class="verdict ' + rec.status + '"><b>' + vt + '</b>' + (rec.note ? '<br>' + escapeHtml(rec.note) : '') + '</div>' +
        '<div class="act"><button class="cp-ru">Копировать RU</button><button class="cp-de">Копировать DE</button><button class="sec cl">Закрыть</button></div>';
    document.body.appendChild(p);
    const r = anchor.getBoundingClientRect();
    let left = r.left, top = r.bottom + 6;
    if (top + 320 > innerHeight) top = Math.max(10, r.top - 330);
    if (left + 430 > innerWidth) left = innerWidth - 440;
    p.style.left = Math.max(10, left) + 'px'; p.style.top = Math.max(10, top) + 'px';
    p.querySelector('.cp-ru').onclick = () => { copyText(rec.ru); p.querySelector('.cp-ru').textContent = 'Скопировано ✓'; };
    p.querySelector('.cp-de').onclick = () => { copyText(rec.de); p.querySelector('.cp-de').textContent = 'Скопировано ✓'; };
    p.querySelector('.cl').onclick = closePop;
}
document.addEventListener('click', e => { if (!e.target.closest('.ks-pop,.ks-show,.ks-inline')) closePop(); });
window.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });
function rowsTableHtml(rows) {
    if (!rows.length) return '<div class="ks-empty">Нет данных</div>';
    return '<table class="ks-table"><thead><tr><th>Характеристика</th><th>kaiser-store</th><th>kaiser.ru</th><th>kaiser-olan.de</th><th></th></tr></thead><tbody>' +
        rows.map(r => '<tr class="' + r.status + '"><td class="f">' + escapeHtml(r.name) + (r.note ? '<div class="ks-note">⚠️ ' + escapeHtml(r.note) + '</div>' : '') + '</td><td>' + escapeHtml(r.ours) + '</td><td>' + offCell(r.ru) + '</td><td>' + offCell(r.de) + '</td><td><button class="ks-show ' + r.status + '" data-name="' + escapeHtml(r.name) + '">' + (r.status === 'diff' ? '❌' : r.status === 'ok' ? '✔️' : '⚠️') + '</button></td></tr>').join('') +
        '</tbody></table>';
}
function bindTablePops(container, rows) {
    container.querySelectorAll('.ks-show[data-name]').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation(); const rec = rows.find(r => r.name === b.dataset.name); if (rec) showPop(b, rec); });
}
function srcLine(res, origin, model, manualId) {
    if (res && res.url) {
        const note = res.colorNote ? ' <span class="ks-chip warn">' + escapeHtml(res.colorNote) + '</span>' : '';
        const d = res.descAdded ? ', из описания: ' + res.descAdded : '';
        return '<a href="' + res.url + '" target="_blank">🔗 ' + origin + '</a> (' + Object.keys(res.specs).length + ' хар.' + d + ')' + note;
    }
    if (res && res.blocked) return '⚠️ ' + origin + ' блокирует (HTTP ' + res.status + ')';
    if (res && res.captcha) return '⚠️ ' + origin + ': капча';
    const su = (res && res.searchUrl) || RU_ORIGIN + '/search/?search=' + encodeURIComponent(model);
    return '❌ ' + origin + ': не найден <a href="' + su + '" target="_blank">🔍 поиск</a>' + (manualId ? ' <button class="ks-btn ghost" id="' + manualId + '" style="padding:4px 10px;font-size:11px">✏️ URL</button>' : '');
}
function chipsHtml(rows) {
    const d = rows.filter(r => r.status === 'diff').length, p = rows.filter(r => r.status === 'partial').length, o = rows.filter(r => r.status === 'ok').length, only = rows.filter(r => r.status === 'only_one').length;
    return '<div class="ks-chips"><span class="ks-chip diff">расхожд. ' + d + '</span><span class="ks-chip partial">частично ' + p + '</span><span class="ks-chip ok">совпало ' + o + '</span><span class="ks-chip">только у нас ' + only + '</span></div>';
}
function renderReport() {
    if (!lastReport) return;
    if (lastReport.type === 'product') {
        const R = lastReport;
        const manualId = (R.ruRes && !R.ruRes.ok) ? 'ks-manual-ru' : '';
        setBody('<div class="ks-meta"><b>' + escapeHtml(R.title) + '</b></div><div class="ks-meta">Модель: <b>' + escapeHtml(R.model) + '</b></div>' +
            '<div class="ks-meta">' + srcLine(R.ruRes, 'kaiser.ru', R.model, manualId) + ' &nbsp;|&nbsp; ' + srcLine(R.deRes, 'kaiser-olan.de', R.model, '') + '</div>' +
            chipsHtml(R.rows) + '<div class="ks-src"><div class="ks-src-head"><span>Сверка характеристик</span></div>' + rowsTableHtml(R.rows) + '</div>' +
            '<div class="ks-actions"><button class="ks-btn" id="ks-csv">Скачать CSV</button><button class="ks-btn ghost" id="ks-rerun">Перепроверить</button></div>');
        bindTablePops(body, R.rows);
        const mb = $('ks-manual-ru'); if (mb) mb.onclick = () => promptManualRuUrl(R.model);
    } else {
        let html = '';
        lastReport.items.forEach(it => {
            html += '<div class="ks-meta" style="margin-top:8px" data-ptn-model><b>' + escapeHtml(it.title) + '</b> (' + escapeHtml(it.model) + ')</div>' +
                '<div class="ks-meta">' + srcLine(it.ruRes, 'kaiser.ru', it.model, '') + ' &nbsp;|&nbsp; ' + srcLine(it.deRes, 'kaiser-olan.de', it.model, '') + '</div>' +
                chipsHtml(it.rows) + '<div class="ks-src"><div class="ks-src-head"><span>Сверка</span></div>' + rowsTableHtml(it.rows) + '</div>';
        });
        setBody(html + '<div class="ks-actions"><button class="ks-btn" id="ks-csv">Общий CSV</button><button class="ks-btn ghost" id="ks-rerun">Перепроверить</button></div>');
        lastReport.items.forEach(it => bindTablePops(body, it.rows));
    }
    const rr = $('ks-rerun'); if (rr) rr.onclick = () => { lastReport = null; runNow(); };
    const cv = $('ks-csv'); if (cv) cv.onclick = exportCsv;
}
function updateStatus() {
    if (!lastReport) return;
    let d = 0, p = 0, nf = 0;
    const acc = it => { d += it.rows.filter(r => r.status === 'diff').length; p += it.rows.filter(r => r.status === 'partial').length; nf += (it.ruRes && !it.ruRes.ok ? 1 : 0) + (it.deRes && !it.deRes.ok ? 1 : 0); };
    if (lastReport.type === 'product') acc(lastReport); else lastReport.items.forEach(acc);
    setSt(nf ? 'wait' : d ? 'diff' : p ? 'partial' : 'ok', nf ? nf + ' не найдено' : (d || p) ? [d ? d + ' расхожд.' : '', p ? p + ' частич.' : ''].filter(Boolean).join(', ') : 'Сверка: совпало');
}
const csvEsc = v => '"' + String(v == null ? '' : v).replace(/[\r\n]+/g, ' / ').replace(/"/g, '""') + '"';
function exportCsv() {
    if (!lastReport) return toast('Нет данных');
    const head = ['URL', 'Модель', 'Название', 'Поле', 'У нас', 'kaiser.ru', 'kaiser-olan.de', 'Перевод DE', 'Статус', 'Пояснение'];
    const lines = [head.map(csvEsc).join(';')];
    const push = (url, model, title, r) => lines.push([url, model, title, r.name, r.ours, r.ru, r.de, translateDe(r.de), stTitle(r.status), r.note || ''].map(csvEsc).join(';'));
    if (lastReport.type === 'product') lastReport.rows.forEach(r => push(lastReport.url, lastReport.model, lastReport.title, r));
    else lastReport.items.forEach(it => it.rows.forEach(r => push(it.url || '', it.model, it.title, r)));
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'kaiser-spec-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('CSV скачан');
}
async function promptManualRuUrl(model) {
    const manual = prompt('Вставьте прямую ссылку на товар "' + model + '" с сайта kaiser.ru:');
    if (!manual || !manual.includes('kaiser.ru')) return;
    try {
        setBody('<div class="ks-meta">Загрузка карточки: ' + escapeHtml(manual) + '...</div>');
        const res = await gmFetch(manual);
        const doc = new DOMParser().parseFromString(res.responseText, 'text/html');
        const mg = mergeSpecs(doc);
        if (Object.keys(mg.specs).length > 2) {
            const title = textOf(doc.querySelector('h1')) || model;
            GM_setValue(CACHE_PREFIX_RU + modelKey(model) + '_manual', { ok: true, specs: mg.specs, descAdded: mg.descAdded, descText: mg.descText, descItems: mg.descItems, url: manual, title, ts: Date.now(), exact: true });
            toast('Карточка kaiser.ru сохранена');
            lastReport = null; runNow();
        } else toast('На странице не найдены характеристики');
    } catch (e) { toast('Ошибка загрузки: ' + e.message); }
}

/* ==================== ПОДСВЕТКА ==================== */
function highlightCard(rows) {
    document.querySelectorAll('.characteristics__row, tr').forEach(row => {
        if (row.closest('#ks-root, .ks-pop')) return;
        row.classList.remove('ks-row-ok', 'ks-row-diff', 'ks-row-partial');
        row.querySelectorAll('.ks-inline').forEach(n => n.remove());
        const n = row.querySelector('.characteristics__name, td:first-child'); if (!n) return;
        const rec = rows.find(r => normKey(r.name) === normKey(textOf(n)));
        if (!rec || rec.status === 'only_one') return;
        row.classList.add(rec.status === 'diff' ? 'ks-row-diff' : rec.status === 'partial' ? 'ks-row-partial' : 'ks-row-ok');
        n.appendChild(makeInline(rec));
    });
}
function highlightCompare(products, rowsDom) {
    rowsDom.forEach(r => {
        const tn = normKey(r.name);
        r.cells.forEach((cell, idx) => {
            const p = products[idx]; if (!p || !p.rows) return;
            cell.querySelectorAll('.ks-inline').forEach(n => n.remove());
            cell.classList.remove('ks-cell-ok', 'ks-cell-diff', 'ks-cell-partial');
            const rec = p.rows.find(x => normKey(x.name) === tn);
            if (!rec || rec.status === 'only_one') return;
            cell.classList.add(rec.status === 'diff' ? 'ks-cell-diff' : rec.status === 'partial' ? 'ks-cell-partial' : 'ks-cell-ok');
            cell.appendChild(makeInline(rec));
        });
    });
}

/* ==================== ЗАПУСК ==================== */
function buildProgramNames(specs, groups) {
    const set = new Set();
    for (const name of Object.keys(specs)) {
        const g = (groups && groups[name]) || '';
        if (PROGRAM_GROUP_RE.test(g) || isProgramAlias(name)) set.add(name);
    }
    return set;
}
async function runOurProduct() {
    const title = textOf(document.querySelector('h1')) || document.title;
    const model = extractModel(title) || extractModel(location.pathname);
    if (!model) { setBody('<div class="ks-warn">Не удалось определить модель Kaiser.</div>'); return; }
    const groups = {};
    const ours = extractKeyValueMap(document, groups);
    const programNames = buildProgramNames(ours, groups);
    const ourColor = colorFromSpecs(ours) || detectColor(title) || colorHintFromModel(model);
    setSt('wait', 'Сверка: ищу…');
    setBody('<div class="ks-meta">Модель: <b>' + escapeHtml(model) + '</b>' + (ourColor ? ', цвет: <b>' + escapeHtml(ourColor.label) + '</b>' : '') + '</div><div class="ks-meta" id="ks-step">Опрос оф. сайтов…</div>');
    const step = m => { const e = $('ks-step'); if (e) e.textContent = m; };
    const [ruRes, deRes] = await Promise.all([searchKaiserRu(model, ourColor, step), searchKaiserDe(model, ourColor, step)]);
    ruRes.colorNote = colorNoteFor(ruRes, ourColor); deRes.colorNote = colorNoteFor(deRes, ourColor);
    const ctx = { programNames, ruSrc: ruRes.ok ? ruRes : null, deSrc: deRes.ok ? deRes : null };
    const rows = compareAll(ours, ruRes.specs, deRes.specs, ctx);
    highlightCard(rows);
    lastReport = { type: 'product', title, model, url: location.href, rows, ruRes, deRes };
    renderReport(); updateStatus(); $('ks-panel').classList.add('open');
}
function isComparePage() { return /\/compare\//.test(location.pathname); }
function getCompareRowsDom() {
    const rows = [];
    document.querySelectorAll('.compare-table-block__row.js-compare-row').forEach(row => {
        const n = row.querySelector('.js-compare-cell-title'); if (!n) return;
        const name = textOf(n); if (!name) return;
        const cells = Array.from(row.querySelectorAll('.js-compare-cell:not(.js-compare-cell-title)'));
        if (!cells.length) return;
        const blk = row.closest('.compare-table-block');
        const group = blk ? textOf(blk.querySelector('.compare-table-block__title')) : '';
        rows.push({ name, cells, group });
    });
    return rows;
}
function parseCompareProducts(rowsDom) {
    const cards = document.querySelectorAll('.comparison-card');
    const products = [];
    cards.forEach((card, idx) => {
        const t = card.querySelector('.card-type-and-title__title, a.card-type-and-title, [class*="title"], a');
        const l = card.querySelector('a[href*=".html"], a');
        const title = t ? textOf(t) : '';
        const href = l ? l.getAttribute('href') : '';
        const url = href ? new URL(href, location.origin).href : '';
        const model = extractModel(title) || extractModel(href);
        const specs = {}, groups = {};
        rowsDom.forEach(r => { if (r.cells[idx]) { specs[r.name] = textOf(r.cells[idx]); groups[r.name] = r.group || ''; } });
        products.push({ index: idx, title: title || model, model, url, specs, groups });
    });
    return products;
}
async function runCompare() {
    const rowsDom = getCompareRowsDom();
    const products = parseCompareProducts(rowsDom);
    if (!products.length) { setBody('<div class="ks-warn">Товары сравнения не загружены.</div>'); return; }
    setSt('wait', 'Сверка: сравнение…');
    const items = [];
    for (let i = 0; i < products.length; i++) {
        const p = products[i];
        const programNames = buildProgramNames(p.specs, p.groups);
        const ourColor = colorFromSpecs(p.specs) || detectColor(p.title) || colorHintFromModel(p.model);
        setBody('<div class="ks-meta">Товар ' + (i + 1) + '/' + products.length + ': <b>' + escapeHtml(p.model || p.title) + '</b></div>');
        const [ruRes, deRes] = await Promise.all([searchKaiserRu(p.model, ourColor, null), searchKaiserDe(p.model, ourColor, null)]);
        ruRes.colorNote = colorNoteFor(ruRes, ourColor); deRes.colorNote = colorNoteFor(deRes, ourColor);
        p.ruRes = ruRes; p.deRes = deRes;
        const ctx = { programNames, ruSrc: ruRes.ok ? ruRes : null, deSrc: deRes.ok ? deRes : null };
        p.rows = compareAll(p.specs, ruRes.specs, deRes.specs, ctx);
        items.push(p);
    }
    highlightCompare(products, rowsDom);
    lastReport = { type: 'compare', items };
    renderReport(); updateStatus(); $('ks-panel').classList.add('open');
}
async function runNow() { $('ks-panel').classList.add('open'); if (isComparePage()) await runCompare(); else await runOurProduct(); }
(function init() {
    if (!/kaiser-store\.ru$/.test(location.hostname.replace(/^www\./, ''))) return;
    try { GM_registerMenuCommand('Сверить с kaiser.ru & de', runNow); } catch (e) {}
    setSt('', 'Сверка Kaiser v' + SCRIPT_VERSION);
    setTimeout(runNow, 900);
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
   const css=make('style','ptn-style',`#ks-panel[data-ptn],.ptn-restore{--a:#976528;--t:#f5f7fa;--p:#202830}
#ks-panel[data-ptn]{box-sizing:border-box!important;overflow:hidden!important;border-radius:17px!important;border:1px solid #82909c55!important;box-shadow:0 18px 62px #0005!important;flex-direction:column!important;font-family:system-ui,Arial,sans-serif!important;max-height:min(86dvh,900px)!important;width:min(790px,calc(100vw - 24px))!important;right:12px!important;}
#ks-panel[data-ptn].open,#ks-panel[data-ptn]#gcv-panel:not(.gcv-collapsed){display:flex!important}
#ks-panel[data-ptn].gcv-collapsed{width:auto!important;max-width:96vw!important}
#ks-panel[data-ptn].gcv-collapsed .ptn-bar,#ks-panel[data-ptn].ptn-down,#ks-panel[data-ptn] .ptn-hidden,#ks-panel[data-ptn] .ptn-bar [hidden]{display:none!important}
#ks-panel[data-ptn]>:first-child{flex:none!important;display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#2a2420!important;border-bottom:3px solid #976528!important;padding:13px 15px!important;color:white!important}
#ks-panel[data-ptn]>:first-child :is(b,.logo,.gcv-title,strong,#ms3-summary-counts){color:white!important}
#ks-panel[data-ptn]>:first-child .logo,#ks-panel[data-ptn] :is(.gcv-run,#kb-run,#kd-run,.omk-run,#run){background:#976528!important;color:white!important;border:none!important;border-radius:9px!important}
#ks-panel[data-ptn] .ptn-scroll{min-height:0;overflow:auto!important;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#976528 transparent;overflow-wrap:anywhere}
#ks-panel[data-ptn] .ptn-bar{display:flex;flex-direction:column;flex:none;gap:8px;background:var(--p);padding:10px 12px;color:var(--t);border-bottom:1px solid #8797a538}
#ks-panel[data-ptn] .ptn-line,#ks-panel[data-ptn] .ptn-links{display:flex;gap:6px;align-items:center;min-width:0;overflow-x:auto;scrollbar-width:thin}
#ks-panel[data-ptn] .ptn-line{flex-wrap:wrap}
#ks-panel[data-ptn] .ptn-line strong{margin-right:auto;letter-spacing:.07em;font:700 11px system-ui;color:inherit}
#ks-panel[data-ptn] button.ptn-btn,#ks-panel[data-ptn] button.ptn-link,#ks-panel[data-ptn] button.ptn-fold,.ptn-restore,.ptn-pop-jump{box-sizing:border-box;cursor:pointer;appearance:none;font:600 12px/1.35 system-ui!important;text-transform:none!important;white-space:nowrap;letter-spacing:normal;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;padding:7px 10px!important;border-radius:8px!important;color:var(--t)!important;background:transparent!important;border:1px solid #8896a664!important;height:auto!important;min-width:0}
#ks-panel[data-ptn] .ptn-links .ptn-btn{max-width:min(290px,70vw);overflow:hidden;text-overflow:ellipsis;display:block}
#ks-panel[data-ptn] .ptn-btn:hover,#ks-panel[data-ptn] .ptn-btn[aria-current=true],#ks-panel[data-ptn] button.ptn-link:hover,.ptn-restore,.ptn-pop-jump{background:#976528!important;color:white!important;border-color:transparent!important}
#ks-panel[data-ptn] button.ptn-link{display:flex;margin-top:6px;gap:4px;padding:4px 7px!important;font-size:11px!important;color:#d6e5f1!important}
#ks-panel[data-ptn] button.ptn-fold{display:flex;width:100%;margin:12px 0 6px;justify-content:space-between;text-align:left;white-space:normal;background:var(--p)!important;border-left:4px solid #976528!important;padding:12px!important;font-size:14px!important}
#ks-panel[data-ptn] .ptn-fold:after{content:'−';margin-left:8px;font-size:18px}
#ks-panel[data-ptn] .ptn-fold[aria-expanded=false]:after{content:'+'}
#ks-panel[data-ptn] .ptn-model-select{font:500 12px system-ui!important;max-width:100%;width:100%;height:32px!important;box-sizing:border-box;color:var(--t)!important;background:var(--p)!important;border:1px solid #8797a55c!important;padding:4px 8px;border-radius:7px}
.ptn-restore{position:fixed;right:14px;bottom:16px;z-index:2147483647;pointer-events:auto;box-shadow:0 6px 24px #0004;padding:12px 18px!important}
.ptn-pop-jump{margin:8px 0}
#ks-panel[data-ptn] table{overflow-wrap:anywhere}
#ks-panel[data-ptn] .gcv-list{max-height:none!important}
#ks-panel[data-ptn] .ptn-gcell{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px;border-bottom:1px solid #cad4df}
#ks-panel[data-ptn] .ptn-gcell small{display:block;color:#546476}
@media(max-width:600px),(max-height:520px){#ks-panel[data-ptn] .ptn-line strong{display:none}#ks-panel[data-ptn] .ptn-line{flex-wrap:nowrap}#ks-panel[data-ptn] .ptn-bar{gap:4px;padding:6px}#ks-panel[data-ptn] .ptn-fold{font-size:12px!important}#ks-panel[data-ptn] .ptn-scroll{padding:7px!important}#ks-panel[data-ptn]>:first-child{padding:7px!important;max-height:22dvh;overflow:auto}#ks-panel[data-ptn] .ptn-scroll table{min-width:480px}}

#ks-panel[data-ptn] .ptn-model-select{display:none}
#ks-panel[data-ptn] .ptn-links .ptn-btn{max-width:calc((100% - 18px)/4);min-width:min(100%,140px)}
#ks-panel[data-ptn] .ptn-links .ptn-btn:focus-visible,#ks-panel[data-ptn] .ptn-btn:focus-visible{outline:2px solid #976528;outline-offset:-2px}
@media(max-width:680px){#ks-panel[data-ptn] .ptn-model-select{display:block}#ks-panel[data-ptn] .ptn-model-select+.ptn-links{display:none}}

#ks-panel[data-ptn] .ptn-links{position:relative}
#ks-panel[data-ptn] .ptn-scroll{scroll-padding-top:8px}
#ks-panel[data-ptn] .ptn-model-select:focus-visible{outline:2px solid #976528}
#ks-panel[data-ptn] .ptn-line .ptn-btn:last-child{margin-left:auto}
#ks-panel[data-ptn] .ptn-fold:hover{border-color:#976528!important}
#ks-panel[data-ptn] .ptn-scroll[class*="ptn-scroll"] table{font-variant-numeric:tabular-nums}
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
})({"brand": "Kaiser", "id": "ks", "accent": "#976528", "ink": "#2a2420", "light": false, "legacy": false, "version": "2.9.1", "file": "kaiser-spec-checker.user.js"});
