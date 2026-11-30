// ==UserScript==
// @name         Kaiser: сверка характеристик (kaiser-store ↔ kaiser.ru & kaiser-olan.de)
// @namespace    kaiser-store.spec-checker
// @version      2.4.0
// @description  Сверка характеристик kaiser-store.ru с kaiser.ru и kaiser-olan.de: точный подбор модификаций, перевод DE, разбор конфорок и списков программ
// @author       internal
// @updateURL    https://lintervil.github.io/price-tools/scripts/kaiser-spec-checker.user.js
// @downloadURL  https://lintervil.github.io/price-tools/scripts/kaiser-spec-checker.user.js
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
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const SCRIPT_VERSION = '2.4.0';
    const RU_ORIGIN = 'https://kaiser.ru';
    const DE_ORIGIN = 'https://kaiser-olan.de';
    const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

    function normKey(s) {
        return String(s || '')
            .toLowerCase()
            .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
            .replace(/ё/g, 'е')
            .replace(/[«»"'*:]/g, '')
            .replace(/×/g, 'x')
            .replace(/\s*[\(\[,]\s*(см|cм|мм|m|л|l|кг|kg|квт|kw|вт|w|в|v|гц|hz|мес|дб|db|об\/мин|шт|°c|c)\.?\s*[\)\]]?/gi, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    const DE_KEY_MAP = [
        ['geraetemaesse', 'габариты'], ['verpackungsmaesse', 'габариты упаковки'], ['abmessung', 'габариты'],
        ['nischenmasse', 'размеры ниши'], ['einbaumasse', 'размеры ниши'],
        ['netzspannung', 'напряжение'], ['spannung', 'напряжение'],
        ['netzfrequenz', 'частота'], ['frequenz', 'частота'],
        ['bruttovolumen', 'общий объем'], ['nutzinhalt', 'полезный объем'], ['garraumvolumen', 'объем рабочей камеры'],
        ['gefrierteil', 'объем морозильной камеры'], ['gefrierfach', 'объем морозильной камеры'],
        ['kuehlteil', 'объем холодильной камеры'],
        ['mikrowellenleistung', 'мощность свч'], ['grillleistung', 'мощность гриля'], ['heissluftleistung', 'мощность конвекции'],
        ['gesamtanschlusswert', 'мощность подключения'], ['anschlusswert', 'мощность подключения'],
        ['leistungsaufnahme', 'мощность подключения'], ['energieverbrauch', 'энергопотребление'],
        ['steuerung', 'управление'], ['bedienung', 'управление'], ['display', 'дисплей'],
        ['innenbeleuchtung', 'освещение'], ['beleuchtung', 'освещение'],
        ['anzahl der automatikprogramme', 'количество программ'], ['anzahl der programme', 'количество программ'],
        ['anzahl der sonderfunktionen', 'количество специальных функций'],
        ['zeitschaltuhr', 'таймер'], ['restzeitanzeige', 'таймер'], ['timer', 'таймер'],
        ['drehteller', 'блюдо'], ['kombirost', 'решетка'], ['rost', 'решетка'],
        ['garraum', 'материал рабочей камеры'], ['tuergriff', 'открывание'], ['tueranschlag', 'сторона открывания двери'],
        ['produktlinie', 'коллекция'], ['kollektion', 'коллекция'], ['farbe', 'цвет'],
        ['bauform', 'тип монтажа'],
        ['geraetetyp', 'тип прибора'], ['mikrowellentyp', 'тип прибора'], ['backofentyp', 'тип прибора'], ['typ', 'тип прибора'],
        ['nettogewicht', 'вес нетто'], ['bruttogewicht', 'вес брутто'], ['gewicht', 'вес'],
        ['kindersicherung', 'блокировка от детей'], ['energiequelle', 'источник энергии'],
        ['energieeffizienzklasse', 'класс энергоэффективности'],
        ['anzahl der kochstellen', 'количество конфорок'], ['anzahl der flammbereiche', 'количество конфорок'], ['kochzonen', 'конфорки'],
        ['garantie', 'гарантия'], ['herstellungsland', 'страна-производитель'], ['ursprungsland', 'страна-производитель']
    ];

    const DE_TR_PHRASES = [
        ['Vollelektronische Touch control Schaltuhr mit Programmiereinheit', 'полностью электронный таймер Touch control с блоком программирования'],
        ['Elektronische Steuerung über Touch control Bedienung', 'электронное управление сенсорными кнопками Touch control'],
        ['DrehknebelProgrammiereinheit', 'поворотная ручка, блок программирования'],
        ['Elektronische FullTouch-Bedienung mit Drehknebel', 'электронное управление FullTouch с поворотной ручкой'],
        ['Elektronische FullTouch-Bedienung', 'электронное управление FullTouch'],
        ['FullTouch-Bedienung', 'управление FullTouch'],
        ['Siebträger-Espressomaschine 3 in 1', 'рожковая эспрессо-кофемашина 3 в 1'],
        ['Siebträger-Espressomaschine', 'рожковая эспрессо-кофемашина'],
        ['Vollintegrierter Geschirrspüler', 'полновстраиваемая посудомоечная машина'],
        ['Teilintegrierter Geschirrspüler', 'частично встраиваемая посудомоечная машина'],
        ['Moiré Scratch Guard (Anti Scratch) Glaskeramik', 'матовая стеклокерамика с защитой от царапин Moiré Scratch Guard'],
        ['Moire Scratch Guard (Anti Scratch) Glaskeramik', 'матовая стеклокерамика с защитой от царапин Moiré Scratch Guard'],
        ['Moiré Scratch Guard', 'матовая поверхность с защитой от царапин Moiré Scratch Guard'],
        ['Moire Scratch Guard', 'матовая поверхность с защитой от царапин Moiré Scratch Guard'],
        ['Schwarzes Glas / Dekor', 'черное стекло / декор'],
        ['Schwarzes Glas', 'черное стекло'],
        ['massives Metall Bronze', 'массивный металл бронза'],
        ['Massives Metall / Bronze', 'массивный металл / бронза'],
        ['massives Metall', 'массивный металл'],
        ['Multifunktions-Mikrowelle', 'многофункциональная микроволновая печь'],
        ['Entspricht den Sicherheitsvorschriften', 'соответствует нормам безопасности'],
        ['Anzahl/Leistung der Lampen', 'количество/мощность ламп'],
        ['Anzahl der Sonderfunktionen', 'количество специальных функций'],
        ['Anzahl der Automatik-Programmen', 'количество автопрограмм'],
        ['Automatik-Programmen', 'автопрограммы'],
        ['Anzahl der Programme', 'количество программ'],
        ['mit Programmiereinheit', 'с блоком программирования'],
        ['Programmiereinheit', 'блок программирования'],
        ['Intelligent System', 'интеллектуальная система Intelligent System'],
        ['bei Programmende', 'по окончании программы'],
        ['Heißluftsystem', 'система конвекции (горячий воздух)'],
        ['Heißluftleistung', 'мощность конвекции'],
        ['Mikrowellenleistung', 'мощность микроволн'],
        ['Grillleistung', 'мощность гриля'],
        ['Verpackungsmaße', 'габариты упаковки'],
        ['Gerätemaße', 'габариты прибора'],
        ['Multifunktionsgerät', 'многофункциональный прибор'],
        ['Weinkühlschrank', 'винный шкаф'],
        ['Weintemperierschrank', 'винный шкаф'],
        ['Kaminhaube', 'каминная (купольная) вытяжка'],
        ['Wandhaube', 'настенная вытяжка'],
        ['Inselhaube', 'островная вытяжка'],
        ['Flachschirmhaube', 'вытяжка с выдвижным экраном'],
        ['Lüfterbaustein', 'встраиваемая вытяжка'],
        ['Vollintegriert', 'полновстраиваемая'],
        ['Teilintegriert', 'частично встраиваемая'],
        ['Freistehend', 'отдельностоящий'],
        ['Einbaugerät', 'встраиваемый прибор'],
        ['Unabhängig', 'независимая (автономная)'],
        ['Power-Funktion', 'режим повышенной мощности Power'],
        ['Gefrorenes Gemüse', 'замороженные овощи'],
        ['Frisches Gemüse', 'свежие овощи'],
        ['Kartoffeln', 'картофель'],
        ['Geflügel', 'птица'],
        ['Fleisch', 'мясо'],
        ['Fisch', 'рыба'],
        ['Popcorn', 'попкорн'],
        ['Pizza', 'пицца'],
        ['Milchaufschäumer', 'капучинатор'],
        ['Kaffeepads', 'чалды (кофейные таблетки)'],
        ['Machkaffee', 'молотый кофе'],
        ['Mahlkaffee', 'молотый кофе'],
        ['Kapseln', 'капсулы'],
        ['LED-Display', 'светодиодный дисплей'],
        ['LED Betriebsanzeige', 'светодиодный индикатор работы'],
        ['Digitale Betriebsanzeige', 'цифровой индикатор работы'],
        ['Restzeitanzeige', 'индикатор оставшегося времени'],
        ['Vorschlagstemperatur', 'рекомендуемая температура'],
        ['Innenbeleuchtung', 'внутреннее освещение'],
        ['Art der Beleuchtung', 'тип освещения'],
        ['Beleuchtungsart', 'тип освещения'],
        ['Warnsignalton', 'звуковой сигнал предупреждения'],
        ['Touch control Bedienung', 'сенсорное управление Touch control'],
        ['Touch control', 'сенсорное управление Touch control'],
        ['mit Drehknebel', 'с поворотной ручкой'],
        ['Drehknebel', 'поворотная ручка'],
        ['Zeitschaltuhr', 'таймер'],
        ['Schaltuhr', 'таймер'],
        ['Kombirost', 'комбинированная решетка'],
        ['verchromt', 'хромированный'],
        ['Drehteller', 'поворотный стол (блюдо)'],
        ['Bruttovolumen', 'объем брутто'],
        ['Nettogewicht', 'вес нетто'],
        ['Bruttogewicht', 'вес брутто'],
        ['Netzspannung', 'напряжение сети'],
        ['Netzfrequenz', 'частота сети'],
        ['Energiequelle', 'источник энергии'],
        ['Produktlinie', 'линейка (коллекция)'],
        ['Mikrowellentyp', 'тип микроволновой печи'],
        ['Backofentyp', 'тип духовки'],
        ['Gerätetyp', 'тип прибора'],
        ['Ausführung', 'исполнение'],
        ['Elektronische', 'электронное'],
        ['Elektronischer', 'электронный'],
        ['Steuerung', 'управление'],
        ['Betriebsanzeige', 'индикатор работы'],
        ['Bedienung', 'управление'],
        ['Beleuchtung', 'освещение'],
        ['Sonderfunktionen', 'специальные функции'],
        ['Glaskeramik', 'стеклокерамика'],
        ['Induktion', 'индукционная'],
        ['Gusseisen', 'чугун'],
        ['Garraum', 'рабочая камера'],
        ['Edelstahl', 'нержавеющая сталь'],
        ['Quarzgrill', 'кварцевый гриль'],
        ['Heißluft', 'горячий воздух (конвекция)'],
        ['Auftauen', 'размораживание'],
        ['Automatik', 'автоматика'],
        ['Schwarzes', 'черное'],
        ['Schwarz', 'черный'],
        ['Weisses', 'белое'],
        ['Weißes', 'белое'],
        ['Weiss', 'белый'],
        ['Weiß', 'белый'],
        ['Elfenbein', 'слоновая кость'],
        ['Anthrazit', 'антрацит'],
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
        ['Empire', 'Эмпайр (Empire)'],
        ['Retro', 'Ретро (Retro)'],
        ['Classico', 'Классико (Classico)'],
        ['Simplicity', 'Симплисити (Simplicity)'],
        ['Stück', 'шт.'],
        ['ja', 'да / есть'],
        ['nein', 'нет'],
        ['mit', 'с'],
        ['für', 'для'],
        ['und', 'и'],
        ['oder', 'или'],
        ['über', 'через'],
        ['bei', 'по'],
        ['der', ''],
        ['die', ''],
        ['das', ''],
        ['St', 'шт.'],
        ['cm', 'см'],
        ['kg', 'кг'],
        ['Hz', 'Гц'],
        ['kW', 'кВт'],
        ['W', 'Вт'],
        ['V', 'В'],
        ['L', 'л']
    ];

    function escRe(s) { return s.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'); }

    function translateDe(val) {
        const s = String(val || '').trim();
        if (!s || s === '—') return '';
        if (/^[\d\s.,×xX\-–—+\/()]+$/.test(s)) return '';
        let out = s;
        for (const [from, to] of DE_TR_PHRASES) {
            const re = from.length <= 4 ? new RegExp('\\b' + escRe(from) + '\\b', 'gi') : new RegExp(escRe(from), 'gi');
            out = out.replace(re, to);
        }
        out = out.replace(/\s{2,}/g, ' ').replace(/\s+([,.;)])/g, '$1').trim();
        return out.toLowerCase() === s.toLowerCase() ? '' : out;
    }

    function deCell(val) {
        const tr = translateDe(val);
        return escapeHtml(val) + (tr ? `<div class="ks-de-tr">↳ ${escapeHtml(tr)}</div>` : '');
    }

    function latinize(s) {
        const m = { 'А': 'A', 'В': 'B', 'С': 'C', 'Е': 'E', 'Н': 'H', 'Р': 'P', 'Т': 'T', 'О': 'O', 'Х': 'X', 'К': 'K', 'М': 'M',
                    'а': 'A', 'е': 'E', 'о': 'O', 'р': 'P', 'с': 'C', 'х': 'X', 'к': 'K', 'м': 'M' };
        return String(s || '').replace(/[АВСЕНРТОХКМаеорсхкм]/g, c => m[c] || c);
    }

    function parseFlexibleNumber(s) {
        const m = String(s || '').replace(',', '.').match(/-?\d+(?:\.\d+)?/);
        return m ? Number(m[0]) : null;
    }

    function parseAllNumbers(s) {
        const m = String(s || '').replace(/,/g, '.').match(/\d+(?:\.\d+)?/g);
        return m ? m.map(Number).filter(n => isFinite(n)) : [];
    }

    function isYes(s) {
        const v = String(s || '').toLowerCase().trim();
        return /^(да|есть|yes|ja|\+|включено)(\s*,|\s|$)/.test(v);
    }

    function isNo(s) {
        const v = String(s || '').toLowerCase().trim();
        return /^(нет|отсутствует|no|nein|—|-)(\s*,|\s|$)/.test(v);
    }

    function splitSubItems(val) {
        if (!val) return [];
        return String(val)
            .split(/[\n,;•·\/]+/)
            .map(s => s.replace(/^[-–—\s]+/, '').trim())
            .filter(s => s.length > 1 && !/^(и|или|с|со|в)$/i.test(s));
    }

    function canonicalTerm(s) {
        const l = String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
        if (/черн|black|schwarz/.test(l)) return 'черный';
        if (/бел|white|weiss|weiß/.test(l)) return 'белый';
        if (/нерж|inox|edelstahl|серебр|сталь|silver|серый/.test(l)) return 'нержавеющая сталь';
        if (/антрацит|anthrazit/.test(l)) return 'антрацит';
        if (/слоновая кость|elfenbein|ivory/.test(l)) return 'слоновая кость';
        if (/античное золото|antique gold|altgold|золото|bronze|бронза/.test(l)) return 'античное золото';
        if (/электрон|elektron|intelligent system|logic control/.test(l)) return 'электронное';
        if (/механич|mechan/.test(l)) return 'механическое';
        if (/поворотн|ручк|knebel|drehknebel|schalter/.test(l)) return 'поворотные';
        if (/сенсор|touch|sensorgesteuert|slider/.test(l)) return 'сенсорные';
        if (/led|lcd|digital|цифров/.test(l)) return 'цифровой';
        if (/quarz|кварц/.test(l)) return 'кварцевый';
        if (/heissluft|конвекц|hot air|umluf/.test(l)) return 'конвекция';
        if (/multifunktions/.test(l)) return 'многофункциональная';
        if (/verchromt|хром/.test(l)) return 'хромированная';
        if (/auftau|размороз/.test(l)) return 'размораживание';
        if (/kindersicherung/.test(l)) return 'блокировка от детей';
        if (/легкоочищ|легкая очистка|easy-clean|hypoallergen|antiallerg|self-clean/.test(l)) return 'легкоочищающаяся эмаль';
        if (/каталитич|katalytisch/.test(l)) return 'каталитическая';
        if (/пиролиз|pyrolyse/.test(l)) return 'пиролиз';
        if (/трехслойн|трёхслойн|dreifach|3 стекла|3-fach/.test(l)) return '3';
        if (/двухслойн|zweifach|2 стекла|2-fach/.test(l)) return '2';
        if (/четырехслойн|vierfach|4 стекла|4-fach/.test(l)) return '4';
        if (/nofrost|no frost|total no frost|full no-frost/.test(l)) return 'nofrost';
        if (/закаленное стекло|glaskochstelle/.test(l)) return 'закаленное стекло';
        if (/стеклокерамик|glaskeramik|schott ceran/.test(l)) return 'стеклокерамика';
        if (/чугун|gusseisen/.test(l)) return 'чугун';
        if (/встраиваем|einbau|vollintegriert/.test(l)) return 'встраиваемая';
        if (/отдельностоящ|freistehend/.test(l)) return 'отдельностоящий';
        if (/инвертор|inverter/.test(l)) return 'инверторный';
        if (/kaminhaube|каминн|купольн/.test(l)) return 'купольная';
        if (/unabhaengig|unabhängig|независим/.test(l)) return 'независимая';
        if (/siebtraeger|siebträger|рожков/.test(l)) return 'рожковая';
        if (/weinkuehlschrank|weinkühlschrank|винный шкаф/.test(l)) return 'винный шкаф';
        return l;
    }

    function itemMatchesText(item, targetText) {
        const ci = canonicalTerm(item);
        const ct = canonicalTerm(targetText);
        if (ct.includes(ci) || ci.includes(ct)) return true;
        const tokens = ci.split(/\s+/).filter(t => t.length > 2);
        if (tokens.length && tokens.every(t => ct.includes(t))) return true;
        return false;
    }

    function extractDimension(specsMap, axis) {
        for (const [k, rawVal] of Object.entries(specsMap)) {
            const kn = normKey(k);
            const isPackage = kn.includes('упаковк') || kn.includes('verpackung');
            if (isPackage) continue;

            if ((axis === 'height' && (kn === 'высота' || kn === 'hoehe' || kn === 'hohe')) ||
                (axis === 'width' && (kn === 'ширина' || kn === 'breite')) ||
                (axis === 'depth' && (kn === 'глубина' || kn === 'tiefe'))) {
                const n = parseFlexibleNumber(rawVal);
                if (n != null) return n >= 150 ? n / 10 : n;
            }

            if (kn.includes('габарит') || kn.includes('размер') || kn.includes('geraetema') || kn.includes('geratema') || kn.includes('abmessung') || kn.includes('kochfeldma')) {
                const nums = parseAllNumbers(rawVal);
                if (nums.length >= 2) {
                    const normNums = nums.map(n => n >= 150 ? n / 10 : n);
                    if (kn.includes('шxгxв') || kn.includes('шхгхв') || kn.includes('b x t x h') || kn.includes('bxtxh')) {
                        if (axis === 'width') return normNums[0];
                        if (axis === 'depth') return normNums[1];
                        if (axis === 'height' && normNums[2]) return normNums[2];
                    } else if (kn.includes('вxшxг') || kn.includes('вхшхг') || kn.includes('h x b x t') || kn.includes('hxbxt')) {
                        if (axis === 'height') return normNums[0];
                        if (axis === 'width') return normNums[1];
                        if (axis === 'depth') return normNums[2];
                    } else if (kn.includes('b x t') || kn.includes('ш х г')) {
                        if (axis === 'width') return normNums[0];
                        if (axis === 'depth') return normNums[1];
                    } else {
                        if (axis === 'height' && normNums.length >= 3) return normNums.find(n => n > 58 && n < 205) || normNums[0];
                        if (axis === 'width') return normNums.find(n => (n >= 28 && n <= 95)) || normNums[1];
                        if (axis === 'depth') return normNums.find(n => (n >= 30 && n <= 75)) || normNums[2];
                    }
                }
            }
        }
        return null;
    }

    function extractPackageDimension(specsMap, axis) {
        for (const [k, rawVal] of Object.entries(specsMap)) {
            const kn = normKey(k);
            if (!kn.includes('упаковк') && !kn.includes('verpackung')) continue;

            if ((axis === 'height' && kn.includes('высота')) || (axis === 'width' && kn.includes('ширина')) || (axis === 'depth' && kn.includes('глубина'))) {
                const n = parseFlexibleNumber(rawVal);
                if (n != null) return n >= 150 ? n / 10 : n;
            }

            const nums = parseAllNumbers(rawVal);
            if (nums.length >= 3) {
                const normNums = nums.map(n => n >= 150 ? n / 10 : n);
                if (kn.includes('шxгxв') || kn.includes('шхгхв') || kn.includes('b x t x h') || kn.includes('bxtxh')) {
                    if (axis === 'width') return normNums[0];
                    if (axis === 'depth') return normNums[1];
                    if (axis === 'height') return normNums[2];
                } else {
                    if (axis === 'height') return normNums[0];
                    if (axis === 'width') return normNums[1];
                    if (axis === 'depth') return normNums[2];
                }
            }
        }
        return null;
    }

    // ===== Разбор конфорок (исправление п. 3: без дублирования на все строки) =====
    function zoneDirectionTokens(text) {
        const k = normKey(text);
        const tokens = [];
        if (/(?:^|[^а-яa-z])(?:передн[а-я]*|ближн[а-я]*|vorne|front)(?:[^а-яa-z]|$)/.test(k)) tokens.push('front');
        if (/(?:^|[^а-яa-z])(?:задн[а-я]*|дальн[а-я]*|hinten|rear|back)(?:[^а-яa-z]|$)/.test(k)) tokens.push('back');
        if (/(?:^|[^а-яa-z])(?:центральн[а-я]*|средн[а-я]*|mitte|zentral|center)(?:[^а-яa-z]|$)/.test(k)) tokens.push('center');
        if (/(?:^|[^а-яa-z])(?:прав[а-я]*|rechts|right)(?:[^а-яa-z]|$)/.test(k) && !/управлени|справа|направлени/.test(k)) tokens.push('right');
        if (/(?:^|[^а-яa-z])(?:лев[а-я]*|links|left)(?:[^а-яa-z]|$)/.test(k)) tokens.push('left');
        return tokens;
    }

    function splitBurnerSegments(rawText) {
        const s = String(rawText || '').replace(/\u00a0/g, ' ').trim();
        if (!s) return [];
        return s
            .split(/\n|;|(?=\b\d+\s*[×xх]\s*Ø)|(?=(?<!\d\s*[×xх]\s*)Ø\s*\d)/i)
            .map(part => part.replace(/\s+/g, ' ').trim())
            .filter(part => part.length >= 4 && /\d/.test(part));
    }

    function extractBurnerInfo(specsMap, nameOurs, oursVal) {
        const ourDirs = zoneDirectionTokens(nameOurs);
        if (!ourDirs.length) return null;

        // 1. Сначала ищем точное совпадение позиции среди отдельных ключей
        for (const [k, v] of Object.entries(specsMap)) {
            const kDirs = zoneDirectionTokens(k);
            if (kDirs.length && kDirs.length === ourDirs.length && ourDirs.every(d => kDirs.includes(d))) {
                return v;
            }
        }

        // 2. Если на оф. сайте конфорки даны одной общей строкой (Описание конфорок / Kochzonen):
        // если у нас стоит «Нет» — не дублируем общий список в пустые строки!
        if (!oursVal || isNo(oursVal) || oursVal === '—') return null;

        const combined = specsMap['Описание конфорок'] || specsMap['Kochzonen'] || '';
        if (!combined) return null;

        const segments = splitBurnerSegments(combined);
        if (!segments.length) return combined;

        const isDiameterRow = /\(\s*(?:см|мм|cm|mm)\s*\)|диаметр/i.test(nameOurs);
        const ourNums = parseAllNumbers(oursVal);

        if (ourNums.length) {
            const hit = segments.find(seg => {
                if (isDiameterRow) {
                    const dm = seg.match(/Ø\s*(\d+(?:[.,]\d+)?)/i);
                    if (!dm) return false;
                    let d = Number(dm[1].replace(',', '.'));
                    if (d >= 100) d = d / 10;
                    return ourNums.some(on => {
                        const oNorm = on >= 100 ? on / 10 : on;
                        return Math.abs(d - oNorm) < 1.0;
                    });
                } else {
                    const segWithoutDiam = seg.replace(/Ø\s*\d+(?:[.,]\d+)?\s*(?:см|мм|cm|mm)?/gi, '');
                    const segNums = parseAllNumbers(segWithoutDiam).map(n => n >= 100 ? n / 1000 : n);
                    return ourNums.some(on => {
                        const oNorm = on >= 100 ? on / 1000 : on;
                        return segNums.some(sn => Math.abs(sn - oNorm) < 0.15);
                    });
                }
            });
            if (hit) return hit;
        }

        return null;
    }

    // ===== Словарь программ и специальных функций (исправление п. 5 и 7) =====
    const PROGRAM_SYNONYMS = [
        ['авто', ['авто', 'auto', 'автоматическая', 'автоматический']],
        ['бережная', ['бережная', 'деликатная', 'glas', 'fein', 'delicate']],
        ['быстрая', ['быстрая', 'экспресс', 'kurz', 'rapid', 'quick', '30 мин']],
        ['интенсивная', ['интенсивная', 'intensiv', 'intensive']],
        ['нормальная', ['нормальная', 'стандартная', 'универсальная', 'normal', 'universal']],
        ['1 час', ['1 час', 'один час', '60 мин', '1 h', '1 stunde', '1 час']],
        ['предварительная мойка', ['предварительная мойка', 'замачивание', 'ополаскивание', 'vorspuelen', 'vorspülen', 'pre-wash', 'rinse']],
        ['экономичная', ['экономичная', 'эко', 'eco', 'spar']],
        ['стекло', ['стекло', 'хрусталь', 'glas', 'glass']],
        ['мясо', ['мясо', 'fleisch', 'meat', 'говядина', 'свинина']],
        ['птица', ['птица', 'гефлюгель', 'gefluegel', 'geflügel', 'курица', 'poultry']],
        ['рыба', ['рыба', 'фиш', 'fisch', 'fish']],
        ['картошка', ['картошка', 'картофель', 'kartoffeln', 'potatoes']],
        ['пицца', ['пицца', 'pizza']],
        ['овощи', ['овощи', 'свежие овощи', 'замороженные овощи', 'gemuese', 'gemüse', 'vegetables']],
        ['каша', ['каша', 'крупа', 'brei', 'gruetze', 'grütze', 'porridge']],
        ['попкорн', ['попкорн', 'popcorn']],
        ['жидкости', ['жидкости', 'напитки', 'вода', 'fluessigkeiten', 'flüssigkeiten', 'getraenke', 'getränke', 'beverages', 'liquids']],
        ['размораживание', ['размораживание', 'разморозка', 'auftauen', 'defrost']]
    ];

    function findProgramGroup(labelNorm) {
        for (const [canon, variants] of PROGRAM_SYNONYMS) {
            if (variants.some(v => labelNorm === normKey(v))) return { canon, variants };
        }
        return null;
    }

    function collectOfficialProgramTexts(specsMap) {
        const listKeys = ['перечень программ', 'специальные функции', 'программы', 'автопрограммы', 'автоматические программы', 'sonderfunktionen', 'automatikprogramme', 'programme', 'programs'];
        const found = [];
        for (const [k, v] of Object.entries(specsMap)) {
            const kn = normKey(k);
            if (listKeys.some(lk => kn.includes(lk)) && !kn.includes('количество') && !kn.includes('anzahl')) {
                found.push(v);
            }
        }
        return found.join('; ');
    }

    const SMART_RULES = [
        {
            id: 'height',
            matchOurs: k => k === 'высота' || (k.includes('высота') && !k.includes('упаковк')),
            extract: s => { const v = extractDimension(s, 'height'); return v != null ? `${v} см` : null; },
            compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 1.0
        },
        {
            id: 'width',
            matchOurs: k => k === 'ширина' || (k.includes('ширина') && !k.includes('упаковк')),
            extract: s => { const v = extractDimension(s, 'width'); return v != null ? `${v} см` : null; },
            compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 1.0
        },
        {
            id: 'depth',
            matchOurs: k => k === 'глубина' || (k.includes('глубина') && !k.includes('упаковк')),
            extract: s => { const v = extractDimension(s, 'depth'); return v != null ? `${v} см` : null; },
            compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 1.5
        },
        {
            id: 'pack_height',
            matchOurs: k => k.includes('высота упаковки'),
            extract: s => { const v = extractPackageDimension(s, 'height'); return v != null ? `${v} см` : null; },
            compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 2.0
        },
        {
            id: 'pack_width',
            matchOurs: k => k.includes('ширина упаковки'),
            extract: s => { const v = extractPackageDimension(s, 'width'); return v != null ? `${v} см` : null; },
            compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 2.0
        },
        {
            id: 'pack_depth',
            matchOurs: k => k.includes('глубина упаковки'),
            extract: s => { const v = extractPackageDimension(s, 'depth'); return v != null ? `${v} см` : null; },
            compare: (a, b) => Math.abs(parseFlexibleNumber(a) - parseFlexibleNumber(b)) < 2.0
        },
        {
            id: 'niche',
            matchOurs: k => k.includes('ниши для встраивания') || k.includes('размеры ниши') || k.includes('размеры для встраивания'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if (kn.includes('ниши') || kn.includes('встраиван') || kn.includes('nischenma') || kn.includes('einbauma')) return v;
                }
                return null;
            },
            compare: (a, b) => {
                const na = parseAllNumbers(a).map(n => n >= 150 ? n / 10 : n);
                const nb = parseAllNumbers(b).map(n => n >= 150 ? n / 10 : n);
                if (na.length >= 2 && nb.length >= 2) return na.slice(0, 2).every((v, i) => Math.abs(v - nb[i]) < 2.0);
                return null;
            }
        },
        {
            // п. 8, 9: Объем морозильной камеры ищет СТРОГО морозильное отделение (не общий объем!)
            id: 'freezer_volume',
            matchOurs: k => (k.includes('объем') || k.includes('объём')) && k.includes('морозил'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if (kn.includes('морозил') || kn.includes('gefrier') || kn.includes('freezer')) return v;
                }
                return null;
            },
            compare: (a, b) => {
                const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b);
                if (na != null && nb != null) return Math.abs(na - nb) < 5;
                return null;
            }
        },
        {
            // п. 8: Объем холодильной камеры ищет СТРОГО холодильное отделение
            id: 'fridge_volume',
            matchOurs: k => (k.includes('объем') || k.includes('объём')) && k.includes('холодильн'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if (kn.includes('холодильн') || kn.includes('kuehl') || kn.includes('fridge')) return v;
                }
                return null;
            },
            compare: (a, b) => {
                const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b);
                if (na != null && nb != null) return Math.abs(na - nb) < 5;
                return null;
            }
        },
        {
            // п. 8, 9: Вместимость бутылок — только по бутылкам, не по литрам
            id: 'bottle_capacity',
            matchOurs: k => k.includes('бутыл'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if (kn.includes('бутыл') || kn.includes('flaschen') || kn.includes('bottle')) return v;
                }
                return null;
            },
            compare: (a, b) => {
                const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b);
                if (na != null && nb != null) return Math.abs(na - nb) < 1;
                return null;
            }
        },
        {
            // п. 8: Вместимость банок — только по банкам, не по литрам
            id: 'can_capacity',
            matchOurs: k => k.includes('банк'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if (kn.includes('банк') || kn.includes('dosen')) return v;
                }
                return null;
            },
            compare: (a, b) => {
                const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b);
                if (na != null && nb != null) return Math.abs(na - nb) < 1;
                return null;
            }
        },
        {
            id: 'dishwasher_capacity',
            matchOurs: k => k.includes('вместимость') && (k.includes('комплект') || k.includes('посуд')),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if (kn.includes('вместимость') || kn.includes('комплект') || kn.includes('massgedecke')) return v;
                }
                return null;
            },
            compare: (a, b) => {
                const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b);
                if (na != null && nb != null) return Math.abs(na - nb) < 1;
                return null;
            }
        },
        {
            id: 'total_volume',
            matchOurs: k => (k.includes('объем') || k.includes('объём')) && !k.includes('морозил') && !k.includes('холодильн'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if (kn.includes('морозил') || kn.includes('холодильн') || kn.includes('gefrier') || kn.includes('kuehl')) continue;
                    if (kn.includes('объем') || kn.includes('объём') || kn.includes('volumen') || kn.includes('inhalt')) return v;
                }
                return null;
            },
            compare: (a, b) => {
                const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b);
                if (na && nb) return Math.abs(na - nb) < 15;
                return null;
            }
        },
        {
            // п. 2: Дизайн ДОМИНО не должен цеплять общую коллекцию «Дизайн»
            id: 'domino_design',
            matchOurs: k => k.includes('домино'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const full = normKey(k + ' ' + v);
                    if (full.includes('домино') || full.includes('domino')) return v;
                }
                return null;
            },
            compare: (a, b) => (isYes(a) && Boolean(b) && !isNo(b)) || (isNo(a) && isNo(b)) || null
        },
        {
            // п. 6: Тип кофе для кофемашин
            id: 'coffee_type',
            matchOurs: k => k === 'тип кофе' || k.includes('используемый кофе'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if (kn.includes('тип кофе') || kn.includes('используемый кофе') || kn.includes('kaffeeart')) return v;
                }
                for (const v of Object.values(s)) {
                    const vn = normKey(v);
                    if (vn.includes('machkaffee') || vn.includes('mahlkaffee') || vn.includes('kapseln') || vn.includes('kaffeepads')) return v;
                }
                return null;
            },
            compare: (a, b) => {
                const items = splitSubItems(a);
                if (!items.length) return null;
                const mapWord = w => {
                    const l = normKey(w);
                    if (l.includes('молот')) return /молот|machkaffee|mahlkaffee|pulver/.test(normKey(b));
                    if (l.includes('капсул')) return /капсул|kapsel|nespresso|dolce gusto/.test(normKey(b));
                    if (l.includes('чалд')) return /чалд|pad/.test(normKey(b));
                    if (l.includes('зерн')) return /зерн|bohn/.test(normKey(b));
                    return itemMatchesText(w, b);
                };
                return items.every(mapWord);
            }
        },
        {
            // п. 5, 7: Отдельные строки программ в сравнении (Авто, Бережная, Рыба, Картошка и т.д.)
            id: 'program_item',
            matchOurs: k => Boolean(findProgramGroup(k)),
            extract: (s, nameOurs) => {
                const group = findProgramGroup(normKey(nameOurs));
                if (!group) return null;
                const progText = collectOfficialProgramTexts(s);
                if (!progText) return null;
                const pNorm = normKey(progText);
                const present = group.variants.some(v => pNorm.includes(normKey(v)));
                return present ? `да (в перечне: ${progText})` : `нет в перечне (${progText})`;
            },
            compare: (a, b) => {
                const offHas = /^да\b/i.test(String(b || '').trim());
                if (isYes(a)) return offHas;
                if (isNo(a)) return !offHas;
                return null;
            }
        },
        {
            id: 'programs_count',
            matchOurs: k => k === 'количество программ' || k === 'количество программ мойки' || k === 'количество автоматических программ',
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if ((kn === 'количество программ' || kn === 'количество программ мойки' || kn === 'anzahl der programme' || kn === 'anzahl der automatikprogramme')) return v;
                }
                const progText = collectOfficialProgramTexts(s);
                if (progText) {
                    const items = splitSubItems(progText);
                    if (items.length >= 2) return `${items.length} (по перечню: ${progText})`;
                }
                return null;
            },
            compare: (a, b) => {
                const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b);
                if (na != null && nb != null) return Math.abs(na - nb) < 0.1;
                return null;
            }
        },
        {
            id: 'power_connection',
            matchOurs: k => k.includes('мощность подключения') || k.includes('потребляемая мощность') || k.includes('энергопотребление') || k.includes('gesamtanschluss'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if (kn.includes('потребляемая мощность') || kn.includes('мощность подключения') || kn.includes('gesamtanschluss') || kn.includes('anschlusswert') || kn.includes('leistungsaufnahme') || kn.includes('energieverbrauch') || kn.includes('энергопотребление')) return v;
                }
                return null;
            },
            compare: (a, b) => {
                const na = parseFlexibleNumber(a), nb = parseFlexibleNumber(b);
                if (!na || !nb) return null;
                if (na < 50 && nb >= 100) return Math.abs(na * 1000 - nb) < 80;
                if (nb < 50 && na >= 100) return Math.abs(na - nb * 1000) < 80;
                return Math.abs(na - nb) < 0.6;
            }
        },
        {
            id: 'frequency',
            matchOurs: k => k.includes('частота'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    if (normKey(k).includes('frequenz') || normKey(k).includes('частота')) return v;
                }
                return null;
            },
            compare: (a, b) => {
                const na = parseAllNumbers(a), nb = parseAllNumbers(b);
                if (na.length && nb.length) return nb.some(y => na.some(x => Math.abs(x - y) < 6));
                return null;
            }
        },
        {
            id: 'accessories',
            matchOurs: k => !k.includes('диаметр') && (k.includes('решетка') || k.includes('блюдо') || k.includes('тарелка')),
            extract: (s, nameOurs) => {
                const no = normKey(nameOurs);
                if (no.includes('диаметр')) return null;
                const wantDish = no.includes('блюдо') || no.includes('тарелка');
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if (wantDish && (kn.includes('drehteller') || kn.includes('блюдо') || kn.includes('тарелк'))) return v;
                    if (!wantDish && (kn.includes('kombirost') || kn === 'rost' || kn.includes('решетк'))) return v;
                }
                return null;
            },
            compare: (a, b) => (isYes(a) && Boolean(b) && !isNo(b)) || (isNo(a) && isNo(b)) || null
        },
        {
            // п. 3: Конфорки без повторения на чужие и отсутствующие строки
            id: 'burners_power_range',
            matchOurs: k => zoneDirectionTokens(k).length > 0 && !k.includes('открыван'),
            extract: (s, nameOurs, oursVal) => extractBurnerInfo(s, nameOurs, oursVal),
            compare: (a, b) => {
                const numsA = parseAllNumbers(a), numsB = parseAllNumbers(b);
                if (numsA.length && numsB.length) return numsA.some(x => numsB.some(y => Math.abs(x - y) < 0.15));
                return null;
            }
        },
        {
            id: 'door_glasses',
            matchOurs: k => k.includes('стекол') || k.includes('остекление'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k), vn = normKey(v);
                    if (kn.includes('стекол') || kn.includes('остекление') || kn.includes('verglasung')) return v;
                    if (vn.includes('dreifach') || vn.includes('трехслойн') || vn.includes('3 стекла')) return '3 (трехслойное)';
                }
                return null;
            },
            compare: (a, b) => canonicalTerm(a) === canonicalTerm(b)
        },
        {
            id: 'rails_telescopic',
            matchOurs: k => k.includes('телескопические направляющие'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const full = normKey(k + ' ' + v);
                    if (full.includes('телескоп') || full.includes('teleskop')) return isNo(v) ? 'нет' : v;
                }
                return null;
            },
            compare: (a, b) => (isYes(a) && isYes(b)) || (isYes(a) && Boolean(b) && !isNo(b))
        },
        {
            id: 'voltage_range',
            matchOurs: k => k.includes('напряжение'),
            extract: s => {
                for (const [k, v] of Object.entries(s)) {
                    const kn = normKey(k);
                    if (kn.includes('напряжение') || kn.includes('netzspannung') || kn.includes('spannung')) return v;
                }
                return null;
            },
            compare: (a, b) => {
                const na = parseFlexibleNumber(a), numsB = parseAllNumbers(b);
                if (na && numsB.length >= 2) return na >= Math.min(...numsB) && na <= Math.max(...numsB);
                if (na && numsB.length === 1) return Math.abs(na - numsB[0]) < 15;
                return null;
            }
        }
    ];

    const GENERIC_SINGLE_KEYS = new Set(['тип', 'дизайн', 'цвет', 'материал', 'объем', 'объём', 'мощность', 'вес', 'размер', 'класс', 'система', 'количество', 'функция', 'режим', 'управление']);

    function extractOfficialValue(nameOurs, specsMap, oursVal) {
        if (!specsMap || !Object.keys(specsMap).length) return null;
        const normOurs = normKey(nameOurs);

        const rule = SMART_RULES.find(r => r.matchOurs(normOurs));
        if (rule) {
            const v = rule.extract(specsMap, nameOurs, oursVal);
            if (v) return { val: v, rule };
            return null;
        }

        // 1. Точное совпадение нормализованного названия
        for (const [k, v] of Object.entries(specsMap)) {
            if (normKey(k) === normOurs) return { val: v, rule: null };
        }

        // 2. Частичное совпадение только для специфичных многословных ключей (не общих слов вроде «тип» или «дизайн»)
        if (!GENERIC_SINGLE_KEYS.has(normOurs)) {
            for (const [k, v] of Object.entries(specsMap)) {
                const kn = normKey(k);
                if (GENERIC_SINGLE_KEYS.has(kn)) continue;
                if (kn.length >= 5 && (kn.includes(normOurs) || normOurs.includes(kn))) return { val: v, rule: null };
            }
        }

        // 3. Немецкий словарь ключей (строго без ложного захвата подстрок для общих слов)
        const aliasHits = [];
        for (const [k, v] of Object.entries(specsMap)) {
            const kn = normKey(k);
            for (const [frag, alias] of DE_KEY_MAP) {
                if (kn.includes(frag)) {
                    if (normOurs === alias) {
                        aliasHits.push(v);
                    } else if (!GENERIC_SINGLE_KEYS.has(alias) && (normOurs.includes(alias) || (alias.includes(normOurs) && normOurs.length >= 6))) {
                        aliasHits.push(v);
                    }
                    break;
                }
            }
        }
        if (aliasHits.length) {
            const simple = aliasHits.find(v => isYes(v) || isNo(v));
            const val = simple || aliasHits.slice().sort((a, b) => String(a).length - String(b).length)[0];
            return { val, rule: null };
        }

        return null;
    }

    function smartCompareValues(oursVal, offVal, rule) {
        if (!oursVal || !offVal || offVal === '—' || oursVal === '—') return { status: 'only_one', subItems: null };

        if (rule && rule.id === 'program_item' && rule.compare) {
            const res = rule.compare(oursVal, offVal);
            if (res !== null) return { status: res ? 'ok' : 'diff', subItems: null };
        }

        const subItemsOurs = splitSubItems(oursVal);
        if (subItemsOurs.length > 1 && !(rule && (rule.id === 'burners_power_range' || rule.id === 'coffee_type'))) {
            const marks = subItemsOurs.map(item => ({ text: item, ok: itemMatchesText(item, offVal) }));
            const passed = marks.filter(m => m.ok).length;
            const status = passed === marks.length ? 'ok' : (passed > 0 ? 'partial' : 'diff');
            return { status, subItems: marks };
        }

        if (rule && rule.compare) {
            const res = rule.compare(oursVal, offVal);
            if (res !== null) return { status: res ? 'ok' : 'diff', subItems: null };
        }

        const ca = canonicalTerm(oursVal), cb = canonicalTerm(offVal);
        if (ca === cb || cb.includes(ca) || ca.includes(cb)) return { status: 'ok', subItems: null };

        const fa = parseFlexibleNumber(oursVal), fb = parseFlexibleNumber(offVal);
        if (fa != null && fb != null && Math.abs(fa - fb) < 0.051) return { status: 'ok', subItems: null };

        if (isYes(oursVal) && isYes(offVal)) return { status: 'ok', subItems: null };
        if (isNo(oursVal) && isNo(offVal)) return { status: 'ok', subItems: null };
        if ((isYes(oursVal) && isNo(offVal)) || (isNo(oursVal) && isYes(offVal))) return { status: 'diff', subItems: null };

        return { status: 'diff', subItems: null };
    }

    function compareAll(oursSpecs, ruSpecs, deSpecs) {
        const rows = [];
        for (const [name, valOurs] of Object.entries(oursSpecs)) {
            const ruExt = extractOfficialValue(name, ruSpecs, valOurs);
            const deExt = extractOfficialValue(name, deSpecs, valOurs);
            const valRu = ruExt ? ruExt.val : null;
            const valDe = deExt ? deExt.val : null;
            const rule = (ruExt && ruExt.rule) || (deExt && deExt.rule);
            const cmpRu = smartCompareValues(valOurs, valRu, rule);
            const cmpDe = smartCompareValues(valOurs, valDe, rule);

            let status = 'only_one';
            if (valRu && valDe) {
                status = (cmpRu.status === 'ok' && cmpDe.status === 'ok') ? 'ok' :
                         ((cmpRu.status === 'ok' || cmpDe.status === 'ok' || cmpRu.status === 'partial' || cmpDe.status === 'partial') ? 'partial' : 'diff');
            } else if (valRu) status = cmpRu.status;
            else if (valDe) status = cmpDe.status;

            rows.push({ name, ours: valOurs || '—', ru: valRu || '—', de: valDe || '—', status, subItemsRu: cmpRu.subItems, subItemsDe: cmpDe.subItems });
        }
        return rows;
    }

    function textOf(el) {
        if (!el) return '';
        const c = el.cloneNode(true);
        c.querySelectorAll('script, style, svg, .glossary-tooltip, .ks-status, .ks-showbtn, .ks-de-tr').forEach(n => n.remove());
        return c.textContent.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function escapeHtml(s) {
        return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function copyText(s) {
        try { GM_setClipboard(s, 'text'); } catch (e) { navigator.clipboard && navigator.clipboard.writeText(s); }
    }

    // ===== Полное извлечение артикула с индексами (EM Sil Eco, U 88 XL EM, FI AD и др.) =====
    const STOP_MODEL_WORDS = /^(kaiser|духов\w*|шкаф\w*|панел\w*|плит\w*|вытяж\w*|холод\w*|посуд\w*|стир\w*|суш\w*|кофем\w*|микров\w*|винн\w*|open|foto|side|by|retro|modern|avantgarde|empire|classico|simplicity|la|perle|noire|belle|epoque)$/i;

    function extractModel(text) {
        let s = String(text || '').replace(/https?:\/\/[^\s]+/gi, ' ').replace(/\.html?/gi, ' ');
        try { s = decodeURIComponent(s); } catch (e) {}

        // Посудомойки вида S 60 U 88 XL EM / S 45 I 60 XL
        const sMatch = s.match(/\b(S\s*\d{2}\s*[A-ZА-Я]{1,2}\s*\d{2,4}(?:\s+[A-Za-zА-Яа-я0-9]{1,8}){0,3})\b/i);
        if (sMatch) {
            const parts = sMatch[1].trim().split(/\s+/).filter(w => !STOP_MODEL_WORDS.test(w));
            return latinize(parts.join(' ')).toUpperCase().trim();
        }

        // Остальные приборы: A 6315 EM Sil Eco, KCT 4795 FI AD, KA 2005 EM, KS 80420 RS, EM 2510
        const m = s.match(/\b([A-ZА-Я]{1,4})\s*[-_]?\s*(\d{2,5}[A-ZА-Я0-9]*)((?:\s+[A-Za-zА-Яа-я0-9]{1,8}){0,4})/i);
        if (m) {
            const head = `${latinize(m[1]).toUpperCase()} ${latinize(m[2]).toUpperCase()}`;
            const tailWords = (m[3] || '').trim().split(/\s+/)
                .filter(w => w && !STOP_MODEL_WORDS.test(w))
                .map(w => latinize(w).toUpperCase());
            return [head, ...tailWords].join(' ').trim();
        }
        return '';
    }

    function modelKey(m) {
        try { m = decodeURIComponent(m); } catch (e) {}
        return String(latinize(m) || '').toUpperCase().replace(/[^A-Z0-9]+/g, '');
    }

    function modelTokens(m) {
        try { m = decodeURIComponent(m); } catch (e) {}
        return String(latinize(m) || '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
    }

    // Оценка релевантности найденного товара (исправление п. 4 и 7: выбор правильной модификации/цвета)
    function scoreCandidate(candidateText, targetModel, oursSpecs) {
        const candKey = modelKey(candidateText);
        const targKey = modelKey(targetModel);
        const targTokens = modelTokens(targetModel);
        const digits = (targetModel.match(/\d{2,5}/) || [''])[0];
        if (digits && !candKey.includes(digits)) return -100;

        let score = 0;
        if (targKey && candKey.includes(targKey)) score += 100;

        // Проверяем индексы модификации/цвета (EM, SIL, ELF, BE, XL, AD, RS, W, B, S, IX и т.д.)
        const variantTokens = targTokens.filter(t => !/^\d+$/.test(t) && t.length >= 1);
        variantTokens.forEach(tok => {
            if (candKey.includes(tok)) score += 18;
        });

        // Штрафуем за чужие цветовые индексы
        const exclusiveVariants = [
            { tok: 'SIL', conflict: /\bELF\b|слонов|elfenbein|ivory|\bBE\b|бежев/i },
            { tok: 'ELF', conflict: /\bSIL\b|антрац|anthrazit|черн|schwarz|black/i },
            { tok: 'EM',  conflict: /\bW\b|\bB\b|бел|weiss/i },
        ];
        exclusiveVariants.forEach(rule => {
            if (variantTokens.includes(rule.tok) && rule.conflict.test(candidateText)) score -= 35;
        });

        // Сверяем с цветом из наших характеристик (если переданы)
        if (oursSpecs) {
            const ourColor = canonicalTerm(oursSpecs['Цвет'] || oursSpecs['Цвет прибора'] || '');
            if (ourColor && ourColor !== 'нет') {
                const candTerm = canonicalTerm(candidateText);
                if (candTerm.includes(ourColor)) score += 25;
                else if (
                    (ourColor === 'антрацит' && /слоновая кость|elfenbein|белый|weiss/.test(candTerm)) ||
                    (ourColor === 'черный' && /слоновая кость|elfenbein|белый|weiss/.test(candTerm)) ||
                    (ourColor === 'слоновая кость' && /антрацит|черный|schwarz/.test(candTerm))
                ) {
                    score -= 40;
                }
            }
        }

        return score;
    }

    function gmFetch(url, ms = 8500) {
        return new Promise((resolve, reject) => {
            try {
                GM_xmlhttpRequest({
                    method: 'GET', url: url, timeout: ms,
                    headers: { 'User-Agent': navigator.userAgent, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'ru,en;q=0.9,de;q=0.8' },
                    onload: r => resolve(r),
                    onerror: e => reject(e || new Error('Network error')),
                    ontimeout: () => reject(new Error('Timeout'))
                });
            } catch (e) { reject(e); }
        });
    }

    function extractKeyValueMap(doc) {
        const map = {};
        const skipKeys = new Set(['характеристика', 'итог', 'параметр', 'свойство', 'наименование', 'у нас', 'kaiser-store', 'kaiser.ru', 'kaiser-olan.de']);
        const isOwn = el => !!(el.closest && el.closest('#ks-spec-root, #ks-spec-panel, .ks-pop'));

        doc.querySelectorAll('tr').forEach(tr => {
            if (isOwn(tr)) return;
            const cells = Array.from(tr.querySelectorAll('th, td'));
            if (cells.length >= 2) {
                const k = textOf(cells[0]);
                const v = textOf(cells[cells.length - 1]);
                if (k && v && !skipKeys.has(normKey(k)) && map[k] == null) map[k] = v;
            }
        });

        doc.querySelectorAll('.characteristics__row, .char-row, .tech-spec-row, [class*="param-row"]').forEach(row => {
            if (isOwn(row)) return;
            const kEl = row.querySelector('.characteristics__name, .name, .param, [class*="name"]');
            const vEl = row.querySelector('.characteristics__property, .value, [class*="value"]');
            if (kEl && vEl) {
                const k = textOf(kEl);
                let v = '';
                const lis = vEl.querySelectorAll('li');
                v = lis.length > 0 ? Array.from(lis).map(li => textOf(li)).join('; ') : textOf(vEl);
                if (k && v && !skipKeys.has(normKey(k)) && map[k] == null) map[k] = v;
            }
        });

        doc.querySelectorAll('dl').forEach(dl => {
            if (isOwn(dl)) return;
            const dts = dl.querySelectorAll('dt'), dds = dl.querySelectorAll('dd');
            dts.forEach((dt, i) => {
                if (dds[i]) {
                    const k = textOf(dt), v = textOf(dds[i]);
                    if (k && v && !skipKeys.has(normKey(k)) && map[k] == null) map[k] = v;
                }
            });
        });

        // п. 5: Извлечение списков специальных функций / перечня программ вне таблиц (например: «8 специальных функций • Каша • Рыба...»)
        doc.querySelectorAll('#tab-attribute, #tab-description, .product-info, .tab-content, .prod-desc, section').forEach(container => {
            if (isOwn(container)) return;
            container.querySelectorAll('p, div, h3, h4, strong, b').forEach(el => {
                const txt = textOf(el);
                if (!txt || txt.length > 500) return;
                const m = txt.match(/^(\d+\s+)?(специальн\w+\s+функци\w*|перечень\s+программ|автоматическ\w+\s+программ\w*|sonderfunktionen|automatik-?programme)\s*:?\s*(.*)$/i);
                if (!m) return;
                const countStr = m[1] ? m[1].trim() : '';
                const heading = m[2].trim();
                let body = (m[3] || '').trim();
                if (!body && el.nextElementSibling) {
                    const sibTxt = textOf(el.nextElementSibling);
                    if (sibTxt && sibTxt.length < 400 && (sibTxt.includes('•') || sibTxt.includes(','))) body = sibTxt;
                }
                if (body && body.length >= 4) {
                    if (map[heading] == null) map[heading] = body;
                    if (countStr && map['Количество специальных функций'] == null) map['Количество специальных функций'] = countStr;
                }
            });
        });

        return map;
    }

    function isRealKaiserRuProduct(doc, targetModel) {
        const hasTabs = !!doc.querySelector('#tab-attribute, table.attribute, .product-info, #product');
        const h1 = textOf(doc.querySelector('h1')) || doc.title;
        if (!h1 || /не найден|страница не найдена|404|каталог/i.test(h1)) return false;
        const digits = (targetModel.match(/\d{2,5}/) || [''])[0];
        if (digits && !h1.includes(digits) && !modelKey(doc.location ? doc.location.href : '').includes(digits)) return false;
        return hasTabs;
    }

    async function searchKaiserRu(model, onProgress, oursSpecs = null) {
        const cacheKey = 'kaiser_ru_v8_' + modelKey(model);
        const cached = GM_getValue(cacheKey, null);
        if (cached && (Date.now() - cached.ts < CACHE_TTL_MS)) return cached;

        const clean = model.replace(/\s+/g, ' ').trim();
        const noSpaces = modelKey(clean);
        const digits = (clean.match(/\d{2,5}/) || [''])[0];
        const coreMatch = clean.match(/^([A-ZА-Я]{1,4}\s*\d{2,5})/i);
        const coreModel = coreMatch ? coreMatch[1] : clean;
        const queries = [clean, noSpaces];
        if (coreModel && !queries.includes(coreModel)) queries.push(coreModel);
        if (digits && digits.length >= 3 && !queries.includes(digits)) queries.push(digits);

        if (onProgress) onProgress(`Запрос к kaiser.ru (${clean})...`);

        const slug = clean.toLowerCase().replace(/\s+/g, '-');
        const directUrls = [
            `${RU_ORIGIN}/vstraivaemaia_tehnika/${encodeURIComponent(clean.toLowerCase())}.html`,
            `${RU_ORIGIN}/vstraivaemaia_tehnika/${clean.toLowerCase().replace(/\s+/g, '%20')}.html`,
            `${RU_ORIGIN}/vstraivaemaia_tehnika/${slug}.html`,
            `${RU_ORIGIN}/vstraivaemaia_tehnika/${noSpaces.toLowerCase()}.html`,
            `${RU_ORIGIN}/otdelnostoiashchaia_tehnika/${slug}.html`,
            `${RU_ORIGIN}/vitiazhki/${encodeURIComponent(clean.toLowerCase())}.html`,
            `${RU_ORIGIN}/posudomoiki/${noSpaces.toLowerCase()}.html`,
            `${RU_ORIGIN}/mikrovoln/${encodeURIComponent(clean.toLowerCase())}.html`
        ];

        for (const dUrl of directUrls) {
            try {
                const res = await gmFetch(dUrl, 4000);
                if (res.status === 200) {
                    const doc = new DOMParser().parseFromString(res.responseText, 'text/html');
                    if (isRealKaiserRuProduct(doc, model)) {
                        const specs = extractKeyValueMap(doc);
                        if (Object.keys(specs).length > 2) {
                            const title = textOf(doc.querySelector('h1')) || clean;
                            if (scoreCandidate(title + ' ' + JSON.stringify(specs), model, oursSpecs) >= 0) {
                                const result = { ok: true, specs, url: dUrl, title, ts: Date.now() };
                                GM_setValue(cacheKey, result);
                                return result;
                            }
                        }
                    }
                }
            } catch (e) {}
        }

        const scoredLinks = new Map();
        for (const q of queries) {
            const searchUrl = `${RU_ORIGIN}/search/?search=${encodeURIComponent(q)}`;
            try {
                const res = await gmFetch(searchUrl, 6000);
                if (res.status === 403 || res.status === 429) return { ok: false, specs: {}, blocked: true, status: res.status, query: clean };
                if (res.responseText && (res.responseText.includes('SmartCaptcha') || res.responseText.includes('challenge-form'))) return { ok: false, specs: {}, captcha: true, query: clean };
                if (res.status !== 200) continue;

                const doc = new DOMParser().parseFromString(res.responseText, 'text/html');
                for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
                    const href = a.getAttribute('href') || '';
                    if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
                    let decHref = href;
                    try { decHref = decodeURIComponent(href); } catch (e) {}
                    const combined = (decHref + ' ' + textOf(a)).toLowerCase();
                    if (combined.includes('/search/') || combined.includes('route=product/search') || combined.includes('/cart') || combined.includes('/checkout')) continue;
                    const keyMatches = (noSpaces && modelKey(combined).includes(noSpaces)) || (digits && digits.length >= 3 && modelKey(combined).includes(digits));
                    if (keyMatches) {
                        try {
                            const fullUrl = new URL(href, RU_ORIGIN).href;
                            const sc = scoreCandidate(decHref + ' ' + textOf(a), model, oursSpecs);
                            if (!scoredLinks.has(fullUrl) || sc > scoredLinks.get(fullUrl)) scoredLinks.set(fullUrl, sc);
                        } catch (e) {}
                    }
                }
                if ([...scoredLinks.values()].some(sc => sc >= 100)) break;
            } catch (e) {}
        }

        const orderedCandidates = [...scoredLinks.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(entry => entry[0])
            .slice(0, 5);

        let bestLoaded = null;
        let bestLoadedScore = -999;

        for (const targetUrl of orderedCandidates) {
            try {
                const prodRes = await gmFetch(targetUrl, 6000);
                if (prodRes.status !== 200) continue;
                const prodDoc = new DOMParser().parseFromString(prodRes.responseText, 'text/html');
                if (isRealKaiserRuProduct(prodDoc, model)) {
                    const specs = extractKeyValueMap(prodDoc);
                    if (Object.keys(specs).length > 2) {
                        const title = textOf(prodDoc.querySelector('h1')) || clean;
                        const pageScore = scoreCandidate(title + ' ' + targetUrl + ' ' + Object.values(specs).join(' '), model, oursSpecs);
                        if (pageScore > bestLoadedScore) {
                            bestLoadedScore = pageScore;
                            bestLoaded = { ok: true, specs, url: targetUrl, title, ts: Date.now() };
                        }
                        if (pageScore >= 110) break;
                    }
                }
            } catch (e) {}
        }

        if (bestLoaded) {
            GM_setValue(cacheKey, bestLoaded);
            return bestLoaded;
        }

        return { ok: false, specs: {}, query: clean, notFound: true, searchUrl: `${RU_ORIGIN}/search/?search=${encodeURIComponent(clean)}` };
    }

    async function searchKaiserDe(model, onProgress, oursSpecs = null) {
        const cacheKey = 'kaiser_de_v8_' + modelKey(model);
        const cached = GM_getValue(cacheKey, null);
        if (cached && (Date.now() - cached.ts < CACHE_TTL_MS)) return cached;

        const clean = model.replace(/\s+/g, ' ').trim();
        const slug = clean.toLowerCase().replace(/\s+/g, '-');
        const coreMatch = clean.match(/^([A-ZА-Я]{1,4}\s*\d{2,5})/i);
        const coreClean = coreMatch ? coreMatch[1] : clean;
        const digits = (clean.match(/\d{2,5}/) || [''])[0];
        const candidates = [
            `${DE_ORIGIN}/produkt/${slug}/`,
            `${DE_ORIGIN}/einbaubackofen/${slug}/`,
            `${DE_ORIGIN}/kuhlschranke/${slug}/`,
            `${DE_ORIGIN}/${slug}/`,
            `${DE_ORIGIN}/?s=${encodeURIComponent(clean)}`
        ];
        if (coreClean !== clean) candidates.push(`${DE_ORIGIN}/?s=${encodeURIComponent(coreClean)}`);

        if (onProgress) onProgress(`Запрос к kaiser-olan.de (${clean})...`);

        for (const url of candidates) {
            try {
                const res = await gmFetch(url);
                if (res.status === 404) continue;
                const doc = new DOMParser().parseFromString(res.responseText, 'text/html');

                if (url.includes('/?s=')) {
                    const linkScores = new Map();
                    for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
                        const href = a.getAttribute('href') || '';
                        let dec = href;
                        try { dec = decodeURIComponent(href); } catch (e) {}
                        if (dec.includes('/?s=') || dec.includes('/category/')) continue;
                        if (digits && (modelKey(dec).includes(digits) || modelKey(a.textContent).includes(digits))) {
                            const target = new URL(href, DE_ORIGIN).href;
                            const sc = scoreCandidate(dec + ' ' + textOf(a), model, oursSpecs);
                            if (!linkScores.has(target) || sc > linkScores.get(target)) linkScores.set(target, sc);
                        }
                    }
                    const topLinks = [...linkScores.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]).slice(0, 4);
                    let bestDe = null, bestDeScore = -999;
                    for (const target of topLinks) {
                        const prodRes = await gmFetch(target);
                        const prodDoc = new DOMParser().parseFromString(prodRes.responseText, 'text/html');
                        const specs = extractKeyValueMap(prodDoc);
                        if (Object.keys(specs).length > 2) {
                            const title = textOf(prodDoc.querySelector('h1')) || prodDoc.title;
                            const sc = scoreCandidate(title + ' ' + target + ' ' + Object.values(specs).join(' '), model, oursSpecs);
                            if (sc > bestDeScore) {
                                bestDeScore = sc;
                                bestDe = { ok: true, specs, url: target, title, ts: Date.now() };
                            }
                            if (sc >= 110) break;
                        }
                    }
                    if (bestDe) {
                        GM_setValue(cacheKey, bestDe);
                        return bestDe;
                    }
                } else {
                    const specs = extractKeyValueMap(doc);
                    if (Object.keys(specs).length > 2) {
                        const title = textOf(doc.querySelector('h1')) || doc.title;
                        if (scoreCandidate(title + ' ' + url, model, oursSpecs) >= 0) {
                            const result = { ok: true, specs, url: url, title, ts: Date.now() };
                            GM_setValue(cacheKey, result);
                            return result;
                        }
                    }
                }
            } catch (e) {}
        }
        return { ok: false, specs: {} };
    }

    GM_addStyle(`
        #ks-spec-root { position: fixed !important; right: 105px !important; bottom: 22px !important; z-index: 2147483647 !important; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif !important; }
        #ks-spec-toggle { background: #0f172a !important; color: #ffffff !important; border: 2px solid #38bdf8 !important; border-radius: 20px !important; padding: 8px 16px !important; cursor: pointer !important; font-size: 12px !important; font-weight: 700 !important; box-shadow: 0 4px 18px rgba(0,0,0,0.45) !important; transition: 0.2s !important; display: inline-block !important; }
        #ks-spec-toggle:hover { transform: scale(1.04); background: #1e293b !important; }
        #ks-spec-toggle.diff { background: #dc2626 !important; border-color: #fca5a5 !important; }
        #ks-spec-toggle.ok { background: #16a34a !important; border-color: #86efac !important; }
        #ks-spec-toggle.wait { background: #d97706 !important; border-color: #fde68a !important; }
        #ks-spec-panel { display: none; position: fixed !important; right: 20px !important; bottom: 75px !important; width: min(780px, calc(100vw - 30px)) !important; max-height: min(80vh, 670px) !important; overflow: auto !important; background: #ffffff !important; color: #1e293b !important; border-radius: 12px !important; box-shadow: 0 20px 50px rgba(0,0,0,0.5) !important; border: 1px solid #cbd5e1 !important; z-index: 2147483647 !important; }
        #ks-spec-panel.open { display: block !important; }
        #ks-spec-panel header { position: sticky; top: 0; background: #0f172a; color: #f8fafc; padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; z-index: 2; font-size: 13px; font-weight: 600; }
        #ks-spec-panel header button { background: transparent; color: #f8fafc; border: 1px solid #475569; border-radius: 5px; padding: 4px 9px; cursor: pointer; font-size: 11px; }
        .ks-meta { padding: 6px 12px; font-size: 11px; color: #475569; border-bottom: 1px solid #f1f5f9; }
        .ks-meta a { color: #2563eb; text-decoration: none; font-weight: 500; }
        .ks-meta a:hover { text-decoration: underline; }
        .ks-chip { display: inline-block; padding: 2px 7px; border-radius: 6px; background: #f1f5f9; margin-right: 6px; font-size: 11px; font-weight: 500; }
        .ks-table { width: 100%; border-collapse: collapse; font-size: 11px; }
        .ks-table th, .ks-table td { padding: 5px 8px; border-bottom: 1px solid #f1f5f9; vertical-align: top; text-align: left; }
        .ks-table th { background: #f8fafc; position: sticky; top: 35px; font-weight: 600; color: #334155; }
        .ks-st-diff { background: #fef2f2; }
        .ks-st-partial { background: #fffbeb; }
        .ks-de-tr { color: #0f766e; font-size: 10px; font-style: italic; margin-top: 2px; line-height: 1.3; }
        .characteristics__row.ks-row-ok { background: #dcfce7 !important; border-radius: 4px !important; }
        .characteristics__row.ks-row-ok .characteristics__property { background: #dcfce7 !important; color: #166534 !important; font-weight: 600 !important; }
        .characteristics__row.ks-row-diff { background: #fee2e2 !important; border-radius: 4px !important; }
        .characteristics__row.ks-row-diff .characteristics__name { color: #dc2626 !important; font-weight: 700 !important; }
        .characteristics__row.ks-row-diff .characteristics__property { background: #fee2e2 !important; color: #991b1b !important; font-weight: 600 !important; }
        .characteristics__row.ks-row-partial { background: #fef3c7 !important; border-radius: 4px !important; }
        .characteristics__row.ks-row-partial .characteristics__name { color: #d97706 !important; font-weight: 700 !important; }
        .characteristics__row.ks-row-partial .characteristics__property { background: #fef3c7 !important; color: #92400e !important; font-weight: 600 !important; }
        .ks-cell-ok { background: #dcfce7 !important; font-weight: 600 !important; }
        .ks-cell-diff { background: #fee2e2 !important; font-weight: 600 !important; box-shadow: inset 0 -3px 0 #dc2626 !important; }
        .ks-cell-partial { background: #fef3c7 !important; font-weight: 600 !important; box-shadow: inset 0 -3px 0 #d97706 !important; }
        .ks-showbtn { margin-left: 6px; font-size: 10px; border: 1px solid #cbd5e1; background: #ffffff; border-radius: 8px; padding: 2px 8px; cursor: pointer; color: #2563eb; vertical-align: middle; font-weight: 500; }
        .ks-showbtn:hover { background: #eff6ff; border-color: #2563eb; }
        .ks-status { margin-left: 6px; font-size: 13px; vertical-align: middle; }
        .ks-pop { position: fixed !important; z-index: 2147483647 !important; width: 360px !important; max-width: 90vw !important; background: #ffffff !important; border: 1px solid #94a3b8 !important; border-radius: 10px !important; box-shadow: 0 16px 36px rgba(0,0,0,0.35) !important; padding: 12px !important; font-size: 12px !important; color: #1e293b !important; }
        .ks-pop-val { margin: 4px 0; padding: 6px; background: #f8fafc; border-radius: 5px; border: 1px solid #e2e8f0; font-size: 11px; white-space: pre-line; }
        .ks-sub-item { margin: 2px 0; font-size: 11px; }
        .ks-inline-btn { display: inline-block; margin-left: 6px; padding: 2px 7px; border-radius: 5px; font-size: 11px; font-weight: 500; text-decoration: none; cursor: pointer; border: 1px solid #cbd5e1; background: #f1f5f9; color: #1e293b; }
        .ks-inline-btn:hover { background: #e2e8f0; }
    `);

    function ensureUI() {
        if (document.getElementById('ks-spec-root')) return;
        const root = document.createElement('div');
        root.id = 'ks-spec-root';
        root.innerHTML = `
            <button type="button" id="ks-spec-toggle">🔍 Сверка Kaiser v${SCRIPT_VERSION}</button>
            <div id="ks-spec-panel">
                <header>
                    <span>Сверка с kaiser.ru & kaiser-olan.de v${SCRIPT_VERSION}</span>
                    <div style="display:flex; gap:5px;">
                        <button type="button" id="ks-clear-cache" title="Очистить кэш">🔄 Кэш</button>
                        <button type="button" id="ks-run">Запустить</button>
                        <button type="button" id="ks-close">Закрыть</button>
                    </div>
                </header>
                <div id="ks-spec-body"><div class="ks-meta">Нажмите «Запустить» для проверки.</div></div>
            </div>
        `;
        document.body.appendChild(root);
        document.getElementById('ks-spec-toggle').onclick = () => document.getElementById('ks-spec-panel').classList.toggle('open');
        document.getElementById('ks-close').onclick = () => document.getElementById('ks-spec-panel').classList.remove('open');
        document.getElementById('ks-run').onclick = () => runNow();
        document.getElementById('ks-clear-cache').onclick = () => { alert('Кэш ответов сброшен!'); runNow(); };
    }

    function setBody(html) {
        const b = document.getElementById('ks-spec-body');
        if (b) b.innerHTML = html;
    }

    function showPop(anchor, row, ruUrl, deUrl) {
        document.querySelectorAll('.ks-pop').forEach(p => p.remove());
        const pop = document.createElement('div');
        pop.className = 'ks-pop';
        let subItemsHtml = '';
        const subList = row.subItemsRu || row.subItemsDe;
        if (subList && subList.length) {
            subItemsHtml = '<div style="margin-top:5px; font-size:11px;"><b>Разбивка подпунктов:</b>' +
                subList.map(m => `<div class="ks-sub-item">${m.ok ? '✅' : '❌'} ${escapeHtml(m.text)}</div>`).join('') + '</div>';
        }
        const deTr = translateDe(row.de);
        pop.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:4px;">
                <b>${escapeHtml(row.name)}</b>
                <button type="button" class="ks-pop-close" style="background:none; border:none; color:#64748b; font-size:14px; cursor:pointer;">✕</button>
            </div>
            <div style="margin-top:6px; font-size:11px; color:#64748b;">У нас (kaiser-store.ru):</div>
            <div class="ks-pop-val">${escapeHtml(row.ours)}</div>
            ${subItemsHtml}
            <div style="font-size:11px; color:#64748b;">kaiser.ru:</div>
            <div class="ks-pop-val">${escapeHtml(row.ru)}</div>
            <div style="font-size:11px; color:#64748b;">kaiser-olan.de:</div>
            <div class="ks-pop-val">${escapeHtml(row.de)}${deTr ? `<div class="ks-de-tr">↳ ${escapeHtml(deTr)}</div>` : ''}</div>
            <div style="display:flex; gap:6px; margin-top:8px;">
                <button type="button" class="ks-copy-ru" style="padding:4px 8px; font-size:11px; background:#0f172a; color:#fff; border:none; border-radius:4px; cursor:pointer;">Копировать RU</button>
                <button type="button" class="ks-copy-de" style="padding:4px 8px; font-size:11px; background:#475569; color:#fff; border:none; border-radius:4px; cursor:pointer;">Копировать DE</button>
            </div>
        `;
        document.body.appendChild(pop);
        const r = anchor.getBoundingClientRect();
        let left = r.left, top = r.bottom + 6;
        if (top + 280 > window.innerHeight) top = Math.max(10, r.top - 290);
        if (left + 370 > window.innerWidth) left = window.innerWidth - 380;
        pop.style.left = Math.max(10, left) + 'px';
        pop.style.top = Math.max(10, top) + 'px';
        pop.querySelector('.ks-copy-ru').onclick = () => { copyText(row.ru); pop.querySelector('.ks-copy-ru').textContent = 'Скопировано'; };
        pop.querySelector('.ks-copy-de').onclick = () => { copyText(row.de); pop.querySelector('.ks-copy-de').textContent = 'Скопировано'; };
        pop.querySelector('.ks-pop-close').onclick = () => pop.remove();
    }

    document.addEventListener('click', e => {
        if (!e.target.closest('.ks-pop, .ks-showbtn')) document.querySelectorAll('.ks-pop').forEach(p => p.remove());
    });

    function highlightSingleCard(rows, ruUrl, deUrl) {
        document.querySelectorAll('.characteristics__row, tr').forEach(row => {
            if (row.closest('#ks-spec-root, .ks-pop')) return;
            const nameEl = row.querySelector('.characteristics__name, td:first-child');
            if (!nameEl) return;
            const targetNorm = normKey(textOf(nameEl));
            const rec = rows.find(r => normKey(r.name) === targetNorm);
            if (!rec) return;

            row.classList.remove('ks-row-ok', 'ks-row-diff', 'ks-row-partial');
            row.querySelectorAll('.ks-status, .ks-showbtn').forEach(n => n.remove());
            if (rec.status === 'ok') row.classList.add('ks-row-ok');
            else if (rec.status === 'diff') row.classList.add('ks-row-diff');
            else if (rec.status === 'partial') row.classList.add('ks-row-partial');

            const st = document.createElement('span');
            st.className = 'ks-status';
            st.textContent = rec.status === 'diff' ? '❌' : (rec.status === 'ok' ? '✔️' : '⚠️');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ks-showbtn';
            btn.textContent = 'оф. сайты';
            btn.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); showPop(btn, rec, ruUrl, deUrl); };
            nameEl.appendChild(st);
            nameEl.appendChild(btn);
        });
    }

    async function promptManualRuUrl(model) {
        const manual = prompt(`Вставьте прямую ссылку на товар "${model}" с сайта kaiser.ru:`);
        if (!manual || !manual.includes('kaiser.ru')) return;
        try {
            setBody(`<div class="ks-meta">Загрузка карточки по указанной ссылке: ${escapeHtml(manual)}...</div>`);
            const res = await gmFetch(manual);
            const doc = new DOMParser().parseFromString(res.responseText, 'text/html');
            const specs = extractKeyValueMap(doc);
            if (Object.keys(specs).length > 2) {
                const title = textOf(doc.querySelector('h1')) || model;
                GM_setValue('kaiser_ru_v8_' + modelKey(model), { ok: true, specs, url: manual, title, ts: Date.now() });
                alert('Характеристики с kaiser.ru сохранены! Запускаю повторную сверку.');
                runOurProduct();
            } else alert('На указанной странице не найдены характеристики товара.');
        } catch (e) { alert('Ошибка при загрузке ссылки: ' + e.message); }
    }

    async function runOurProduct() {
        const title = textOf(document.querySelector('h1')) || document.title;
        const model = extractModel(title) || extractModel(location.pathname);
        if (!model) { setBody('<div class="ks-meta">Не удалось определить модель Kaiser из названия или URL.</div>'); return; }

        const ours = extractKeyValueMap(document);
        const t = document.getElementById('ks-spec-toggle');
        if (t) { t.className = 'wait'; t.textContent = 'Сверка: опрос kaiser.ru & de...'; }
        setBody(`<div class="ks-meta">Модель: <b>${escapeHtml(model)}</b>. Опрашиваю kaiser.ru и kaiser-olan.de...</div>`);

        const [ruRes, deRes] = await Promise.all([
            searchKaiserRu(model, msg => setBody(`<div class="ks-meta">${escapeHtml(msg)}</div>`), ours),
            searchKaiserDe(model, msg => setBody(`<div class="ks-meta">${escapeHtml(msg)}</div>`), ours)
        ]);

        const rows = compareAll(ours, ruRes.specs, deRes.specs);
        const diffs = rows.filter(r => r.status === 'diff');
        const part = rows.filter(r => r.status === 'partial');
        const ok = rows.filter(r => r.status === 'ok');
        const deMatched = rows.filter(r => r.de !== '—').length;

        highlightSingleCard(rows, ruRes.url, deRes.url);

        if (t) {
            t.className = diffs.length > 0 ? 'diff' : (part.length > 0 ? 'wait' : 'ok');
            t.textContent = diffs.length > 0 ? `Сверка: ${diffs.length} расхожд.` : (part.length > 0 ? `Сверка: ${part.length} частич.` : 'Сверка: совпало ✔️');
        }

        const tableHtml = rows.map(r => `
            <tr class="${r.status === 'diff' ? 'ks-st-diff' : (r.status === 'partial' ? 'ks-st-partial' : '')}">
                <td><b>${escapeHtml(r.name)}</b></td>
                <td>${escapeHtml(r.ours)}</td>
                <td>${escapeHtml(r.ru)}</td>
                <td>${deCell(r.de)}</td>
                <td style="text-align:center;">${r.status === 'diff' ? '❌' : (r.status === 'ok' ? '✔️' : '⚠️')}</td>
            </tr>
        `).join('');

        let ruStatusText = '';
        if (ruRes.url) ruStatusText = `<a href="${ruRes.url}" target="_blank">🔗 kaiser.ru</a> (${Object.keys(ruRes.specs).length} хар.)`;
        else if (ruRes.blocked) ruStatusText = `⚠️ kaiser.ru блокирует (HTTP ${ruRes.status})`;
        else {
            const sUrl = ruRes.searchUrl || `${RU_ORIGIN}/search/?search=${encodeURIComponent(model)}`;
            ruStatusText = `❌ kaiser.ru: не найден в каталоге <a href="${sUrl}" target="_blank" class="ks-inline-btn">🔍 Проверить поиск</a> <button type="button" class="ks-inline-btn" id="ks-btn-manual-ru">✏️ Задать URL</button>`;
        }

        setBody(`
            <div class="ks-meta">Товар: <b>${escapeHtml(title)}</b> (Модель: <b>${escapeHtml(model)}</b>)</div>
            <div class="ks-meta" style="line-height: 22px;">
                ${ruStatusText} |
                ${deRes.url ? `<a href="${deRes.url}" target="_blank">🔗 kaiser-olan.de</a> (${Object.keys(deRes.specs).length} хар., сопоставлено: ${deMatched})` : '❌ kaiser-olan.de не найден'}
            </div>
            <div class="ks-meta">
                <span class="ks-chip" style="color:#dc2626;">Расхождений: ${diffs.length}</span>
                <span class="ks-chip" style="color:#d97706;">Частично: ${part.length}</span>
                <span class="ks-chip" style="color:#16a34a;">Совпало: ${ok.length}</span>
            </div>
            <table class="ks-table">
                <thead><tr><th>Характеристика</th><th>kaiser-store</th><th>kaiser.ru</th><th>kaiser-olan.de</th><th>Итог</th></tr></thead>
                <tbody>${tableHtml || '<tr><td colspan="5" style="text-align:center; padding:10px;">Нет данных для отображения</td></tr>'}</tbody>
            </table>
        `);

        const manualBtn = document.getElementById('ks-btn-manual-ru');
        if (manualBtn) manualBtn.onclick = () => promptManualRuUrl(model);
    }

    function isComparePage() { return /\/compare\//.test(location.pathname); }

    function getCompareRowsDom() {
        const rows = [];
        document.querySelectorAll('.compare-table-block__row.js-compare-row').forEach(row => {
            const nameEl = row.querySelector('.js-compare-cell-title');
            if (!nameEl) return;
            const name = textOf(nameEl);
            if (!name) return;
            const cells = Array.from(row.querySelectorAll('.js-compare-cell:not(.js-compare-cell-title)'));
            if (cells.length > 0) rows.push({ name, rowEl: row, cells });
        });
        return rows;
    }

    function parseCompareProducts(rowsDom) {
        const cards = document.querySelectorAll('.comparison-card');
        if (!cards.length) return [];
        const products = [];
        cards.forEach((card, idx) => {
            const titleEl = card.querySelector('.card-type-and-title__title, a.card-type-and-title, [class*="title"], a');
            const linkEl = card.querySelector('a[href*=".html"], a');
            const title = titleEl ? textOf(titleEl) : '';
            const href = linkEl ? linkEl.getAttribute('href') : '';
            const fullUrl = href ? new URL(href, location.origin).href : '';
            const model = extractModel(title) || extractModel(href);
            const specs = {};
            rowsDom.forEach(r => { if (r.cells[idx]) specs[r.name] = textOf(r.cells[idx]); });
            products.push({ index: idx, title: title || model, model, url: fullUrl, specs });
        });
        return products;
    }

    function highlightCompareTable(products, rowsDom) {
        rowsDom.forEach(r => {
            const targetNorm = normKey(r.name);
            r.cells.forEach((cell, idx) => {
                const prod = products[idx];
                if (!prod || !prod.comparisonRows) return;
                cell.querySelectorAll('.ks-status, .ks-showbtn').forEach(n => n.remove());
                cell.classList.remove('ks-cell-ok', 'ks-cell-diff', 'ks-cell-partial');
                const rec = prod.comparisonRows.find(row => normKey(row.name) === targetNorm);
                if (!rec) return;
                if (rec.status === 'ok') cell.classList.add('ks-cell-ok');
                else if (rec.status === 'diff') cell.classList.add('ks-cell-diff');
                else if (rec.status === 'partial') cell.classList.add('ks-cell-partial');
                const st = document.createElement('span');
                st.className = 'ks-status';
                st.textContent = rec.status === 'diff' ? '❌' : (rec.status === 'ok' ? '✔️' : '⚠️');
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'ks-showbtn';
                btn.textContent = 'оф. сайты';
                btn.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); showPop(btn, rec, prod.ruRes ? prod.ruRes.url : '', prod.deRes ? prod.deRes.url : ''); };
                cell.appendChild(st);
                cell.appendChild(btn);
            });
        });
    }

    async function runCompare() {
        const rowsDom = getCompareRowsDom();
        const products = parseCompareProducts(rowsDom);
        if (!products.length) { setBody('<div class="ks-meta">Товары на странице сравнения пока не загружены.</div>'); return; }

        const t = document.getElementById('ks-spec-toggle');
        if (t) { t.className = 'wait'; t.textContent = `Сверка (${products.length} тов.): опрос оф. сайтов...`; }

        let totalDiffs = 0, totalParts = 0;
        const panelBlocks = [];

        for (let i = 0; i < products.length; i++) {
            const p = products[i];
            setBody(`<div class="ks-meta">Проверяю товар ${i + 1}/${products.length}: <b>${escapeHtml(p.model || p.title)}</b>...</div>`);
            const [ruRes, deRes] = await Promise.all([searchKaiserRu(p.model, null, p.specs), searchKaiserDe(p.model, null, p.specs)]);
            p.ruRes = ruRes; p.deRes = deRes;
            p.comparisonRows = compareAll(p.specs, ruRes.specs, deRes.specs);
            const diffs = p.comparisonRows.filter(r => r.status === 'diff');
            const part = p.comparisonRows.filter(r => r.status === 'partial');
            const ok = p.comparisonRows.filter(r => r.status === 'ok');
            totalDiffs += diffs.length; totalParts += part.length;

            const tableHtml = p.comparisonRows.map(r => `
                <tr class="${r.status === 'diff' ? 'ks-st-diff' : (r.status === 'partial' ? 'ks-st-partial' : '')}">
                    <td><b>${escapeHtml(r.name)}</b></td>
                    <td>${escapeHtml(r.ours)}</td>
                    <td>${escapeHtml(r.ru)}</td>
                    <td>${deCell(r.de)}</td>
                    <td style="text-align:center;">${r.status === 'diff' ? '❌' : (r.status === 'ok' ? '✔️' : '⚠️')}</td>
                </tr>
            `).join('');

            panelBlocks.push(`
                <div style="border-top: 2px solid #e2e8f0; margin-top: 10px; padding-top: 6px;">
                    <div class="ks-meta"><b>${escapeHtml(p.title)}</b> (${escapeHtml(p.model)})</div>
                    <div class="ks-meta">
                        ${ruRes.url ? `<a href="${ruRes.url}" target="_blank">🔗 kaiser.ru</a>` : '❌ kaiser.ru не найден'} |
                        ${deRes.url ? `<a href="${deRes.url}" target="_blank">🔗 kaiser-olan.de</a>` : '❌ kaiser-olan.de не найден'}
                    </div>
                    <div class="ks-meta">
                        <span class="ks-chip" style="color:#dc2626;">Расхождений: ${diffs.length}</span>
                        <span class="ks-chip" style="color:#d97706;">Частично: ${part.length}</span>
                        <span class="ks-chip" style="color:#16a34a;">Совпало: ${ok.length}</span>
                    </div>
                    <table class="ks-table">
                        <thead><tr><th>Характеристика</th><th>У нас</th><th>kaiser.ru</th><th>kaiser-olan.de</th><th>Итог</th></tr></thead>
                        <tbody>${tableHtml || '<tr><td colspan="5" style="text-align:center; padding:10px;">Нет данных</td></tr>'}</tbody>
                    </table>
                </div>
            `);
        }

        highlightCompareTable(products, rowsDom);
        if (t) {
            t.className = totalDiffs > 0 ? 'diff' : (totalParts > 0 ? 'wait' : 'ok');
            t.textContent = totalDiffs > 0 ? `Сверка: ${totalDiffs} расхожд.` : (totalParts > 0 ? `Сверка: ${totalParts} частич.` : 'Сверка: всё совпало ✔️');
        }
        setBody(`<div class="ks-meta" style="font-size:12px; font-weight:600;">Сверка сравнения (${products.length} товаров)</div>${panelBlocks.join('')}`);
    }

    async function runNow() {
        const panel = document.getElementById('ks-spec-panel');
        if (panel) panel.classList.add('open');
        if (isComparePage()) await runCompare();
        else await runOurProduct();
    }

    function init() {
        if (!/kaiser-store\.ru$/.test(location.hostname.replace(/^www\./, ''))) return;
        ensureUI();
        try { GM_registerMenuCommand('Сверить с kaiser.ru & de', runNow); } catch (e) {}
        setTimeout(runNow, 900);
    }

    init();
})();
