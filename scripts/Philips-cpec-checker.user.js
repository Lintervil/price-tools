// ==UserScript==
// @name         Philips-TV: сверка характеристик PRO
// @namespace    philips-tv.spec-checker
// @version      4.3.4
// @updateURL    https://lintervil.github.io/price-tools/scripts/Philips-cpec-checker.user.js
// @downloadURL  https://lintervil.github.io/price-tools/scripts/Philips-cpec-checker.user.js
// @description  Сверка телевизоров Philips, Samsung, LG и TCL: Next.js Flight, логика наличия, второй официальный источник, компактная подсветка, CSV/JSON, диагностика. Навигация по моделям и характеристикам, сворачивание отчёта.
// @author       internal
// @match        https://philips-tv.ru/*
// @match        https://www.philips-tv.ru/*
// @connect      philips.co.uk
// @connect      www.philips.co.uk
// @connect      philips.com
// @connect      www.philips.com
// @connect      philips.bg
// @connect      www.philips.bg
// @connect      philips.ua
// @connect      www.philips.ua
// @connect      acc.philips.ua
// @connect      philips.ie
// @connect      www.philips.ie
// @connect      acc.philips.ie
// @connect      samsung.com
// @connect      www.samsung.com
// @connect      lg.com
// @connect      www.lg.com
// @connect      tcl.com
// @connect      www.tcl.com
// @connect      r.jina.ai
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    /* =========================================================
       01. НАСТРОЙКИ
    ========================================================= */

    const VERSION = '4.3.4';

    const bxAdmin = location.pathname === '/bitrix/admin/iblock_element_edit.php' &&
        new URLSearchParams(location.search).get('IBLOCK_ID') === '1110';
    if (location.pathname.startsWith('/bitrix/') && !bxAdmin) return;

    const CONFIG = {
        cachePrefix: 'pt434_',
        cacheTTL: 12 * 60 * 60 * 1000,
        requestTimeout: 16000,
        readerTimeout: 35000,
        overallTimeout: 120000,
        maxCandidates: 12,
        minPhilipsFields: 4,
        minOtherFields: 4,
        maxLog: 500
    };

    const BRANDS = {
        philips: {
            title: 'Philips',
            hosts: [
                'philips.co.uk',
                'philips.com',
                'philips.bg',
                'philips.ua',
                'acc.philips.ua',
                'philips.ie',
                'acc.philips.ie'
            ]
        },
        samsung: {
            title: 'Samsung',
            hosts: ['samsung.com']
        },
        lg: {
            title: 'LG',
            hosts: ['lg.com']
        },
        tcl: {
            title: 'TCL',
            hosts: ['tcl.com']
        }
    };

    const STATUS = {
        ok: {
            title: 'Подтверждено',
            icon: '✓',
            color: '#35d58a'
        },
        diff: {
            title: 'Расхождение',
            icon: '✕',
            color: '#ff626c'
        },
        partial: {
            title: 'Частично',
            icon: '⚠',
            color: '#ffb547'
        },
        only_ours: {
            title: 'Нет подтверждения',
            icon: '○',
            color: '#a0b4c0'
        },
        only_official: {
            title: 'Можно добавить',
            icon: '+',
            color: '#50b7ff'
        },
        unknown: {
            title: 'Уточнить',
            icon: '?',
            color: '#c89cff'
        },
        ambiguous: {
            title: 'Неоднозначно',
            icon: '≈',
            color: '#ffdb66'
        }
    };

    let useReader = GM_getValue('pt361_reader', false);
    let showTranslation = GM_getValue('pt361_translation', true);

    let lastResult = null;
    let currentFilter = 'all';
    let activeJob = null;

    const LOG = [];
    const ORIGINAL = new Map();

    /* =========================================================
       02. УТИЛИТЫ
    ========================================================= */

    const clean = value =>
        String(value == null ? '' : value)
            .replace(/\u00a0/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

    const norm = value =>
        clean(value)
            .toLowerCase()
            .replace(/ё/g, 'е')
            .replace(/[™®©«»„“”"']/g, '')
            .replace(/[–—]/g, '-')
            .replace(/×/g, 'x')
            .replace(/\s+/g, ' ')
            .trim();

    const keyNorm = value =>
        norm(value).replace(/\u0307/g, '')
            .replace(/\*/g, '')
            .replace(/:$/, '')
            .replace(/\s+/g, ' ')
            .trim();

    const esc = value =>
        String(value == null ? '' : value)
            .replace(/[&<>"']/g, ch => ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            })[ch]);

    const unique = arr => [...new Set(arr)];

    const nums = value => {
        const list = String(value ?? '')
            .replace(/(\d),(\d)/g, '$1.$2')
            .match(/\d+(?:\.\d+)?/g);
        return list ? list.map(Number) : [];
    };

    const firstNum = value => {
        const list = nums(value);
        return list.length ? list[0] : null;
    };

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

    function log(message) {
        LOG.push('[' + new Date().toLocaleTimeString() + '] ' + String(message));
        if (LOG.length > CONFIG.maxLog) LOG.shift();
    }

    function safeDecode(value) {
        try {
            return decodeURIComponent(String(value || ''));
        } catch {
            return String(value || '');
        }
    }

    function copyText(value) {
        try {
            GM_setClipboard(String(value), 'text');
        } catch {
            navigator.clipboard?.writeText(String(value));
        }
    }

    function normalizeHost(value) {
        return String(value || '')
            .toLowerCase()
            .replace(/^www\./, '')
            .replace(/\.$/, '');
    }

    function isOfficialUrl(url, brand) {
        try {
            const u = new URL(url);
            if (u.protocol !== 'https:') return false;
            if (u.username || u.password || u.port) return false;
            const host = normalizeHost(u.hostname);
            return !!BRANDS[brand]?.hosts.includes(host);
        } catch {
            return false;
        }
    }

    function textOf(el, multiline = false) {
        if (!el) return '';
        const clone = el.cloneNode(true);
        clone.querySelectorAll(
            'script,style,svg,img,sup,noscript,.pt361-status-button,.pt361-extra'
        ).forEach(n => n.remove());
        clone.querySelectorAll('br').forEach(br => {
            br.replaceWith(multiline ? '; ' : ' ');
        });
        if (multiline) {
            const li = [...clone.querySelectorAll('li')];
            if (li.length) {
                return li.map(n => clean(n.textContent)).filter(Boolean).join('; ');
            }
        }
        return clean(clone.textContent);
    }

    function listParts(value) {
        return unique(
            String(value ?? '')
                .split(/\s*;\s*|\n+|\s*[•●]\s*/)
                .map(clean)
                .filter(Boolean)
        );
    }

    function download(name, data, type) {
        const blob = new Blob([data], { type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    function diagnostics() {
        return [
            'PHILIPS TV CHECKER DIAGNOSTICS',
            'Version: ' + VERSION,
            'Page: ' + location.href,
            'Time: ' + new Date().toISOString(),
            'Reader: ' + useReader,
            '',
            'LOG:',
            ...LOG
        ].join('\n');
    }

    /* =========================================================
       03. КЭШ И РУЧНЫЕ ССЫЛКИ
    ========================================================= */

    function cacheGet(key) {
        const storageKey = CONFIG.cachePrefix + key;
        try {
            const raw = GM_getValue(storageKey, '');
            if (!raw) return null;
            const obj = JSON.parse(raw);
            if (!obj || !obj.time || Date.now() - obj.time > CONFIG.cacheTTL) {
                GM_deleteValue(storageKey);
                return null;
            }
            return obj.data;
        } catch {
            return null;
        }
    }

    function cacheSet(key, data) {
        try {
            GM_setValue(
                CONFIG.cachePrefix + key,
                JSON.stringify({ time: Date.now(), data })
            );
        } catch (e) {
            log('[CACHE WRITE ERROR] ' + e);
        }
    }

    function clearCache() {
        let removed = 0;
        const prefixes = [
            'pt434_off:', 'pt434_url:', 'pt434_raw:',
            'pt431_off:', 'pt431_url:', 'pt431_raw:',
            'pt390_off:', 'pt390_url:', 'pt390_raw:',
            'pt381_off:', 'pt381_url:', 'pt381_raw:',
            'pt380_off:', 'pt380_url:', 'pt380_raw:',
            'pt371_off:', 'pt371_url:', 'pt371_raw:',
            'pt370_off:', 'pt370_url:', 'pt370_raw:',
            'pt361_off:',
            'pt361_url:',
            'pt361_raw:',
            'pt360_off:',
            'pt360_url:',
            'pt360_raw:',
            'pt3_off:',
            'pt3_url:',
            'pt3_raw:'
        ];
        for (const key of GM_listValues()) {
            if (prefixes.some(prefix => key.startsWith(prefix))) {
                GM_deleteValue(key);
                removed++;
            }
        }
        log('[CACHE CLEAR] removed=' + removed);
        return removed;
    }

    function manualKey(brand, model) {
        return 'pt361_manual:' + brand + ':' + String(model || '').toUpperCase();
    }

    function getManualUrl(brand, model) {
        if (!brand || !model) return '';
        return GM_getValue(manualKey(brand, model), '');
    }

    function setManualUrl(brand, model, url) {
        if (!brand || !model) return;
        const key = manualKey(brand, model);
        if (clean(url)) GM_setValue(key, clean(url));
        else GM_deleteValue(key);
    }

    /* =========================================================
       04. МОДЕЛИ И БРЕНДЫ
    ========================================================= */

    const MODEL_RE = {
        philips:
            /\b(\d{2,3}(?:PUS|PQS|PML|OLED|PHD|PUT|PMS|MLED|HFL|THE|PFS|PFT|PFL|PHS|PHT)\d{3,5}(?:[\/_-]\d{2})?)\b/i,
        samsung:
            /\b((?:LH|QE|UE|GU|TQ|GQ|UA|LS|QN)\d{2,3}[A-Z0-9]{4,16})\b/i,
        lg:
            /\b((?:OLED\d{2,3}|QNED\d{2,3}|\d{2,3}(?:MRGB|QNED|NANO|UR|UQ|UP|UM|UN|SM|SK|SJ|ART|UT|NU|UA|QN|LX|LR|LM|UK|UJ|UHD|NQ))[A-Z0-9]{2,14})\b/i,
        tcl:
            /\b(\d{2,3}(?:RM|[CPVXSAQM])\d[A-Z0-9]{1,8}(?:[ -]PRO)?)\b/i
    };

    const BRAND_NAMES = {
        philips: /philips|филипс/i,
        samsung: /samsung|самсунг/i,
        lg: /(?:^|[^a-z])lg(?:[^a-z]|$)|элджи|эльджи/i,
        tcl: /(?:^|[^a-z])tcl(?:[^a-z]|$)/i
    };

    function normalizeModel(brand, model) {
        let m = clean(model).toUpperCase();
        if (brand === 'philips') m = m.replace(/[_-](\d{2})$/, '/$1');
        if (brand === 'tcl') m = m.replace(/[ -]?PRO$/, ' PRO');
        return m;
    }

    function philipsBase(model) {
        return normalizeModel('philips', model).replace(/\/\d{2}$/, '');
    }

    function detectBrand(specs, title, url) {
        const explicit = specs.find(s =>
            /^(бренд|производитель|марка)$/i.test(clean(s.name))
        );
        if (explicit) {
            for (const [brand, re] of Object.entries(BRAND_NAMES)) {
                if (re.test(explicit.value)) return brand;
            }
        }

        const titleBrands = Object.entries(BRAND_NAMES)
            .filter(([, re]) => re.test(title || ''));
        if (titleBrands.length === 1) return titleBrands[0][0];

        const modelFields = specs
            .filter(s => /модель|артикул/i.test(s.name))
            .map(s => s.value)
            .join(' ');
        const source = [title, url, modelFields].join(' ');

        const slugBrand = safeDecode(url || '').match(/(?:televizor|professionalnyy-displey(?:-[a-z0-9]+)?)-(philips|lg|samsung|tcl)-/i);
        if (slugBrand) return slugBrand[1].toLowerCase();
        if (MODEL_RE.philips.test(source)) return 'philips';

        const detected = Object.entries(MODEL_RE)
            .filter(([, re]) => re.test(source));
        if (detected.length === 1) return detected[0][0];

        return null;
    }

    function extractModel(brand, specs, title, url) {
        if (!MODEL_RE[brand]) return '';
        const candidates = [
            ...specs.filter(s => /^модель$/i.test(s.name)).map(s => s.value),
            ...specs.filter(s => /артикул|маркет.*модель/i.test(s.name)).map(s => s.value),
            title,
            safeDecode(url)
        ];
        if (brand === 'tcl') {
            const codes = candidates.flatMap(v => modelTokens(v, brand));
            if (codes.length && codes.includes(codes[0] + ' PRO')) return codes[0] + ' PRO';
        }
        for (const candidate of candidates) {
            const source = brand === 'philips' ? String(candidate || '').replace(/\b(\d{2,3})[\s-]+(?=(?:PUS|PQS|PML|OLED|PHD|PUT|PMS|MLED|HFL|THE|PFS|PFT|PFL|PHS|PHT)\s*\d)/gi,'$1').replace(/((?:PUS|OLED|MLED|PML|PQS|PHD|PUT|PMS|HFL|THE|PFS|PFT|PFL|PHS|PHT))[\s-]+(?=\d)/gi,'$1') : String(candidate || '');
            const m = source.match(MODEL_RE[brand]);
            if (m) return normalizeModel(brand, m[1]);
        }
        return '';
    }

    /* =========================================================
       05. ЧТЕНИЕ НАШЕГО САЙТА
    ========================================================= */

    const SKIP =
        /^(ean13|глав склад|новинка|sale|ym|seo|маржа|аксессуары|к этой модели|похожие модели|фотографии|видео$|документация|описание|иконки|лейблы|бренд|производитель$|марка$|модель$|_unid|стоимость доставки|склад|я\.маркет|поисковой индекс|артикул|видеообложка|мрц|оценка|полный обзор|популярные|основные преимущества|символьный код|сортировка|активность|интерьерная серия)/i;

    // Битрикс. Работаем только с элементами формы. Не вызываем submit или сохранение.
    let bxUndo = [];
    const bxTitle = () => document.querySelector('input#NAME[name="NAME"]');
    const bxModel = () => document.querySelector('#tr_PROPERTY_41452 input[type=text]')?.value || '';
    const bxId = () => {
        const id = new URLSearchParams(location.search).get('ID');
        const rows = [...document.querySelectorAll('#edit1_edit_table tr')].filter(tr=>tr.cells.length===2 && /^ID:?$/i.test(clean(tr.cells[0].textContent)));
        if (!/^\d+$/.test(id||'') || rows.some(tr=>clean(tr.cells[1].textContent)!==id)) return '';
        return id;
    };
    const bxIdentity = () => JSON.stringify([location.origin,bxId(),bxTitle()?.value,bxModel()]);
    const BX_QUEUE = 'pt430_repair_queue', BX_MARKS = 'pt430_repair_marks';
    const bxQueue = () => { const q = GM_getValue(BX_QUEUE,[]); return Array.isArray(q) ? q : []; };
    const bxHref = id => '/bitrix/admin/iblock_element_edit.php?IBLOCK_ID=1110&type=philips_catalog&lang=ru&ID='+encodeURIComponent(id)+'&find_section_section=-1&WF=Y';
    const bxMarkKey = (row,product) => JSON.stringify([product.adminId,product.brand,product.model,row.local.bx.id,row.off,row.offOriginalName,row.status==='ambiguous']);
    const bxMarks = () => GM_getValue(BX_MARKS,{}) || {};
    function bxMarked(row,product) { return Boolean(row.local?.bx && bxMarks()[bxMarkKey(row,product)]?.value===bxState(row.local.bx)); }
    function bxRemember(products) {
        const valid=products.filter(p=>/^\d+$/.test(p.adminId||'') && p.brand && p.model && p.official?.ok && isOfficialUrl(p.official.url,p.brand));
        if (!valid.length) return;
        // Только текущая сверка; никаких персональных списков в исходном коде.
        GM_setValue(BX_QUEUE,valid.map(p=>({id:p.adminId,title:p.title,brand:p.brand,model:p.model,official:p.official,time:Date.now()})));
    }
    function bxCached(product) {
        const brand=detectBrand(product.specs,product.title,''), model=extractModel(brand,product.specs,product.title,'');
        return bxQueue().find(p=>p.id===product.adminId && p.brand===brand && compareModelIdentity(p.model,model,brand) &&
            p.official?.ok && p.official.brand===brand && compareModelIdentity(p.official.model,model,brand) && isOfficialUrl(p.official.url,brand) && Date.now()-p.time<CONFIG.cacheTTL);
    }
    const bxLabel = s => clean(s).replace(/\s*\[\d+\]$/,'').trim();
    const bxState = f => f.manual ? JSON.stringify(f.inputs.map(e=>e.value)) : f.text ? f.inputs[0].value :
        f.options.map(o=>o.el[o.prop] ? '1':'0').join('');
    const bxValue = (f,state) => f.manual ? JSON.parse(state).map(clean).filter(Boolean).join('; ') : f.text ? state :
        f.options.filter((o,i)=>state[i]==='1' && o.el.value).map(o=>o.label).join('; ');

    function bxRead() {
        const title = clean(bxTitle()?.value);
        const brand = detectBrand([],title,'');
        const model = extractModel(brand,[],title,'');
        const prop = extractModel(brand,[],bxModel(),'');
        if (model && bxModel() && (!prop || !compareModelIdentity(model,prop,brand)))
            throw Error('Модель в названии не совпадает с полем «Модель». Проверьте карточку.');
        const specs = [];
        let group = '';
        if (!title || !bxId()) throw Error('Откройте существующий товар и вкладку характеристик. ID карточки должен совпадать с формой.');
        if (!model || !prop) throw Error('Не удалось подтвердить модель по названию и полю «Модель».');
        for (const tr of document.querySelectorAll('tr[id^="tr_PROPERTY_"]')) {
            const id = tr.id.match(/^tr_PROPERTY_(\d+)$/)?.[1];
            if (!id || tr.cells.length !== 2) continue;
            const name = bxLabel(tr.cells[0].textContent).replace(/:$/,'').trim();
            if (id === '41471' || (group && /^(41478|41496|41501|41598|41709|41510|41525|41530|41538)$/.test(id))) {
                group = name;
                continue;
            }
            if (!name || (!group && !identifyField(name)) || SKIP.test(name) || /^(41452|41463|41451)$/.test(id)) continue;
            const inputs = [...tr.cells[1].querySelectorAll('input,select,textarea')].filter(e=>
                e.name.startsWith('PROP['+id+']') && e.type!=='hidden');
            const type = inputs[0]?.type;
            if (!['text','textarea','select-one','select-multiple','radio','checkbox'].includes(type) || inputs.some(e=>e.type!==type)) continue;
            const manual=type==='textarea' || (inputs.length>1 && type==='text');
            if (inputs.length>1 && !manual && !['radio','checkbox'].includes(type)) continue;
            const f = {tr,inputs,id,manual,text:type==='text' && !manual,multi:['checkbox','select-multiple'].includes(type)};
            const select = type.startsWith('select');
            const nodes = select ? [...inputs[0].options] : inputs;
            if (!f.text && !f.manual) f.options = nodes.map(el=>({
                el,prop:select?'selected':'checked',
                label:bxLabel(select ? el.text : [...el.labels].map(l=>l.textContent).join(' ')) ||
                    (type==='checkbox' && inputs.length===1 ? 'Есть' : '')
            }));
            f.before = bxState(f);
            f.signature = bxSignature(f);
            specs.push({name,group:group||'Характеристики',value:bxValue(f,f.before),bx:f});
        }
        if (!specs.length) throw Error('Свойства Битрикса не найдены. Проверьте вкладку характеристик.');
        if (bxModel()) specs.push({name:'Модель',group:'Товар',value:bxModel()});
        return {title,href:location.href,specs,identity:bxIdentity(),adminId:bxId()};
    }
    function bxSignature(f) {
        return JSON.stringify([f.tr.id,f.tr.cells[0].textContent,f.inputs.map(e=>[e.name,e.type]),
            f.options?.map(o=>[o.el.value,o.el.textContent])]);
    }
    function bxWritable(f) {
        return f.tr.isConnected && f.inputs.every(e=>f.tr.contains(e) && !e.matches(':disabled') && !e.readOnly) &&
            (!f.options || f.options.every(o=>f.tr.contains(o.el) && !o.el.matches(':disabled'))) &&
            bxSignature(f)===f.signature;
    }
    function bxText(row) {
        const s = clean(row.off), n = keyNorm(row.name);
        const num = v => String(Number(v.toFixed(5)));
        if (['vrr_range','dlg_rate'].includes(identifyField(row.name)?.id)) { const hz=maxRefresh(s); return hz==null?undefined:String(hz); }
        if (/^разрешение экрана$/.test(n)) return parseResolution(s)?.join(' х ');
        if (/^контрастность$/.test(n) && /^\d{1,3}(?:[ ,]\d{3})+:1$|^\d+:1$/.test(s)) return s.replace(/[ ,]/g,'');
        if (/^габариты.*,\s*см$/.test(n) && /^[\d.,\sхx×]+(?:mm|мм|см|cm)$/i.test(s))
            return dimensions(s)?.map(x=>num(x/10)).join(' х ');
        if (/^(ширина|высота|глубина), см$/.test(n) && /^\d+([.,]\d+)?\s*(mm|мм|см|cm)$/i.test(s))
            return num(numericValue(s,'length')/10);
        if (/^вес.*,\s*кг$/.test(n) && /^\d+([.,]\d+)?\s*(kg|кг)$/i.test(s)) return s.replace(/[^\d.,]/g,'').replace(',','.');
        if (/,\s*гц$/.test(n) && /^\d+\s*(hz|гц)$/i.test(s)) return s.match(/\d+/)[0];
        if (/,\s*вт$/.test(n) && /^\d+([.,]\d+)?\s*(w|вт)$/i.test(s)) return s.replace(/[^\d.,]/g,'').replace(',','.');
        if (/^количество.*(hdmi|usb)|,\s*шт\.?$/.test(n)) return portCount(s)?.toString();
    }
    function bxProposal(row,official) {
        const f = row.local?.bx;
        if (!f || f.manual || !row.off || row.secondaryUrl || ['ok','ambiguous'].includes(row.status) || row.duplicateLocals?.length || !bxWritable(f)) return;
        const matches = findMatchingFields(row.local,official.fields);
        if (matches.length!==1 || matches[0].value!==row.off || official.regionConfirmed===false) return;
        if (!identifyField(row.name) || matches[0].id!==identifyField(row.name).id) return;
        if (/^(?:n\/?a|not applicable|не применимо|не указано|—|-)$/i.test(clean(row.off))) return;
        if (/^[<>≤≥]|(?:less than|up to|до |менее |не более )/i.test(clean(row.off))) return;
        if (f.text) {
            const s = bxText(row);
            return s && s!==f.before && (f.inputs[0].maxLength<0 || s.length<=f.inputs[0].maxLength) ? s : undefined;
        }
        const tokens = f.multi ? listParts(row.off.replace(/,\s+(?!\d)/g,'; ')) : [row.off];
        if (!tokens.length) return;
        const state = f.multi ? f.options.map((o,i)=>o.el.value?f.before[i]:'0') : f.options.map(()=>'0');
        const key = v => keyNorm(v).replace(/^hdr10\+ compatible$/,'hdr10+').replace(/[х×]/g,'x').replace(/\s+/g,'').replace(/(мм|mm)$/,'');
        for (const token of tokens) {
            const hits = f.options.filter(o=>{
                if (!o.el.value || !o.label) return false;
                if (key(o.label)===key(token)) return true;
                const b = featureBoolean(token);
                if (b!==null && b===featureBoolean(o.label)) return true;
                if (/^Диагональ экрана$/i.test(row.name) && /^\d{2,3}\s*(?:"|inch|дюйм)/i.test(token))
                    return parseInt(o.label,10)===parseInt(token,10);
                return false;
            });
            if (f.multi && !hits.length && f.options.length>1) return;
            if (hits.length!==1) return;
            state[f.options.indexOf(hits[0])]='1';
        }
        const after = state.join('');
        return after!==f.before && bxValue(f,after)!==row.ours && bxValue(f,after) ? after : undefined;
    }
    function bxBuild(product) {
        const rows = buildRows(product.specs,product.official.fields);
        applySecondaryEvidence(rows,product.official);
        product.rows = rows.filter(r=>!r.local || r.ours || r.off);
        for (const r of product.rows) {
            if (!r.local?.bx) continue;
            if (!r.ours && r.off && r.status!=='ambiguous') r.status='unknown';
            if (identifyField(r.name)?.id==='off_power' && /^(?:n\/?a|not applicable|не применимо|не указано)$/i.test(clean(r.off))) {
                r.status=r.ours?'unknown':'ok';
                r.notes.push('Производитель не указывает значение off mode. Не подставляйте мощность сетевого ожидания или ноль; поле оставляют пустым.');
            }
            r.bxNext = bxProposal(r,product.official);
        }
    }
    function bxRefresh() {
        const product=lastResult?.products[0];
        if (!product || activeJob || product.identity!==bxIdentity()) return toast('Карточка изменилась. Запустите сверку.');
        const pos=$('content').scrollTop;
        try { Object.assign(product,bxRead()); bxBuild(product); bxPaint(product.rows); render(); updateFinalStatus(); $('content').scrollTop=pos; }
        catch(e) { toast(e.message); }
    }
    function bxCopyValue(row) {
        if (row.bxNext!=null) return bxValue(row.local.bx,row.bxNext);
        return row.off ? bxDisplay(row.off) : '';
    }
    function bxCopy(row) {
        const product=lastResult?.products[0];
        if (!product || product.identity!==bxIdentity() || !row.local?.bx || !bxWritable(row.local.bx))
            return toast('Карточка изменилась. Перепроверьте.');
        copyText(bxCopyValue(row)); toast('Скопировано');
    }
    function bxJump(row) {
        const product=lastResult?.products[0], f=row.local?.bx;
        if (!f || !product || product.identity!==bxIdentity() || !bxWritable(f))
            return toast('Поле или карточка изменились. Перепроверьте.');
        if (!f.tr.getClientRects().length) return toast('Откройте вкладку характеристик, затем нажмите якорь.');
        closeDetails(); $('panel').classList.remove('open');
        f.tr.scrollIntoView({block:'center',behavior:'instant'});
        f.tr.animate?.([{outline:'3px solid #19d8cd',backgroundColor:'#d5f9f6'},{outline:'3px solid transparent'}],2000);
        f.inputs.find(el=>el.getClientRects().length)?.focus({preventScroll:true});
    }
    function bxClear() {
        document.querySelectorAll('[data-pt-bx-mark]').forEach(e=>e.remove());
    }
    function bxDisplay(value) {
        return showTranslation ? translate(value) : value;
    }
    function bxPaint(rows) {
        bxClear();
        for (const row of rows) {
            const f = row.local?.bx;
            if (!f || (!row.off && !row.ours)) continue;
            const box=document.createElement('div');
            box.dataset.ptBxMark=f.id;
            const state=STATUS[row.status], product=lastResult?.products[0];
            box.style.cssText='display:block;margin:6px 0;padding:8px 10px;border:1px solid #cad6df;border-left:4px solid '+state.color+';border-radius:6px;background:#f4f9fc;color:#163548;font:12px/1.45 Arial;max-width:580px;overflow-wrap:anywhere';
            const line=(text)=>{const e=document.createElement('div');e.textContent=text;box.append(e);return e;};
            const button=(label,fn)=>{const e=document.createElement('button');e.type='button';e.textContent=label;e.style.cssText='margin:5px 5px 0 0;padding:4px 8px;border:1px solid #83aeb9;border-radius:4px;background:#e3f4f6;color:#16404d;cursor:pointer';e.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();fn()});box.append(e);};
            line(state.icon+' '+state.title);
            line('У нас: '+(row.ours||'(пусто)'));
            if(identifyField(row.name)?.id==='off_power' && /^(?:n\/?a|not applicable|не применимо|не указано)$/i.test(clean(row.off))) line('N/A: оставить поле пустым, не подставлять 0 Вт.');
            if(row.off) {
                line((row.bxNext!=null?'Рекомендуемое значение: ':'Официальный источник (проверьте): ')+bxCopyValue(row));
                button(row.bxNext!=null?'Копировать значение':'Копировать источник',()=>bxCopy(row));
            }
            if(product && row.status!=='ok'){
                button(bxMarked(row,product)?'✓ Отмечено · снять':'Отметить проверенным',()=>bxToggleMark(row));
            }
            f.tr.cells[1].appendChild(box);
        }
    }
    function bxToggleMark(row) {
        const product=lastResult?.products[0], f=row.local?.bx;
        if (!product || !f || product.identity!==bxIdentity() || !bxWritable(f)) return toast('Проверьте текущую карточку.');
        if (bxState(f)!==f.before) { bxRefresh(); return toast('Значения обновлены. Проверьте результат и отметьте повторно.'); }
        const marks=bxMarks(), key=bxMarkKey(row,product);
        if (marks[key]) delete marks[key]; else marks[key]={time:Date.now(),value:bxState(f)};
        GM_setValue(BX_MARKS,marks); bxPaint(product.rows); render();
    }
    function bxWrite(f,state) {
        const prev=bxState(f);
        if (f.text) f.inputs[0].value=state;
        else f.options.forEach((o,i)=>{o.el[o.prop]=state[i]==='1'});
        for (const el of f.inputs) {
            if (el.type==='radio' && !el.checked) continue;
            if (el.type==='checkbox' && prev[f.inputs.indexOf(el)]===state[f.inputs.indexOf(el)]) continue;
            el.dispatchEvent(new Event('input',{bubbles:true}));
            el.dispatchEvent(new Event('change',{bubbles:true}));
        }
    }
    function bxApply(changes,undo=false) {
        const product = lastResult?.products[0];
        if (activeJob || !product || (undo && product.identity!==bxUndo.identity) || product.identity!==bxIdentity() || !changes.length ||
            changes.some(({f,before})=>!bxWritable(f) || bxState(f)!==before)) {
            closeDetails();
            toast('Форма изменилась. Перепроверьте карточку.');
            return;
        }
        const done=[];
        for (const c of changes) {
            if (!bxWritable(c.f) || bxState(c.f)!==c.before || bxIdentity()!==product.identity) break;
            bxWrite(c.f,c.after);
            done.push({f:c.f,before:c.after,after:c.before});
        }
        bxUndo=undo ? [] : done;
        bxUndo.identity=product.identity;
        closeDetails();
        const pos=$('content').scrollTop;
        Object.assign(product,bxRead());
        bxBuild(product);
        bxPaint(product.rows);
        render();
        updateFinalStatus();
        $('content').scrollTop=pos;
        toast((undo?'Отменено':'Внесено')+' '+done.length+' из '+changes.length+'. Карточка не сохранена.');
    }
    function bxPreview(rows,single=false) {
        if (activeJob || !rows.length) return;
        const row=rows[0], f=row.local.bx;
        const changes=rows.map(r=>({f:r.local.bx,before:r.local.bx.before,after:r.bxNext}));
        const edit=single && !f.manual && bxWritable(f);
        const hint=edit && f.multi?'Для нескольких вариантов удерживайте Ctrl или ⌘. ':'';
        const stale = lastResult?.products[0]?.identity!==bxIdentity() || changes.some(c=>bxState(c.f)!==c.before);
        if (stale) return toast('В форме есть новые данные. Нажмите «Перепроверить».');
        const control= !edit ? '' : f.text ?
            '<input id="bxEditor" type="text" value="'+esc(row.bxNext??f.before)+'">' :
            '<select id="bxEditor" '+(f.multi?'multiple size="8"':'')+'>'+f.options.map((o,i)=>
                '<option value="'+i+'" '+((row.bxNext??f.before)[i]==='1'?'selected ':'')+
                (!o.el.value?'disabled':'')+'>'+esc(o.label||'Не выбрано')+'</option>').join('')+'</select>';
        $('modalBody').innerHTML='<div class="card-title">'+(single?'Правка характеристики':'Проверка изменений · '+rows.length)+'</div>'+
            '<div class="warning">Проверьте модель, регион и единицы измерения. Изменения попадут только в форму Битрикса.</div>'+
            rows.map((r,i)=>'<div class="value-box"><b>'+esc(r.name)+'</b><br>Сейчас — '+esc(r.ours||'пусто')+
                '<br>Официальный сайт — <span title="'+esc(r.off||'')+'">'+esc(bxDisplay(r.off)||'нет данных')+'</span>'+(edit?'':'<br>Внести — '+esc(bxValue(changes[i].f,changes[i].after??changes[i].before)))+'</div>').join('')+
            (edit?'<label>'+hint+(row.bxNext==null?'Укажите значение вручную':'Значение для Битрикса')+control+'</label>':'')+
            '<div id="bxError" style="color:#ffb547;margin:10px 0"></div><button id="bxCancel" class="btn">Закрыть</button> '+
            (edit||!single?'<button id="bxCommit" class="btn primary">Внести в форму</button>':'');
        $('modal').classList.add('open');
        $('modalBody').scrollTop=0;
        $('bxCancel').onclick=closeDetails;
        if ($('bxCommit')) $('bxCommit').onclick=()=>{
            if (edit) {
                const editor=$('bxEditor');
                const ids=[...editor.selectedOptions||[]].filter(o=>!o.disabled).map(o=>Number(o.value));
                const value=f.text ? editor.value.trim() : f.options.map((_,i)=>ids.includes(i)?'1':'0').join('');
                if (!bxValue(f,value) || value===f.before || (f.text && f.inputs[0].maxLength>=0 && value.length>f.inputs[0].maxLength)) {
                    $('bxError').textContent='Укажите новое непустое значение допустимой длины.';
                    return;
                }
                changes[0].after=value;
            }
            bxApply(changes);
        };
    }
    function bxBind() {
        const boxes=[...shadow.querySelectorAll('[data-bx-pick]')];
        const picked=()=>boxes.filter(b=>b.checked).map(b=>DETAILS_ROWS[+b.dataset.bxPick]);
        shadow.querySelectorAll('[data-bx-edit]').forEach(b=>b.onclick=()=>bxPreview([DETAILS_ROWS[+b.dataset.bxEdit]],true));
        shadow.querySelectorAll('[data-bx-copy]').forEach(b=>b.onclick=()=>bxCopy(DETAILS_ROWS[+b.dataset.bxCopy]));
        shadow.querySelectorAll('[data-bx-jump]').forEach(b=>b.onclick=()=>bxJump(DETAILS_ROWS[+b.dataset.bxJump]));
        shadow.querySelectorAll('[data-bx-mark]').forEach(b=>b.onchange=()=>bxToggleMark(DETAILS_ROWS[+b.dataset.bxMark]));
        if($('bxRefresh')) $('bxRefresh').onclick=bxRefresh;
        if (!$('bxAll')) return;
        const update=()=>{
            const n=picked().length;
            $('bxAll').checked=n>0 && n===boxes.length;
            $('bxAll').indeterminate=n>0 && n<boxes.length;
            $('bxBatch').disabled=!n;
            $('bxBatch').textContent='Проверить выбранные ('+n+')';
        };
        $('bxAll').onchange=()=>{boxes.forEach(b=>b.checked=$('bxAll').checked);update()};
        boxes.forEach(b=>b.onchange=update);
        $('bxBatch').onclick=()=>bxPreview(picked());
        $('bxUndo').onclick=()=>bxApply(bxUndo,true);
        update();
    }

    function parseOurs(doc) {
        const specs = [];
        const seen = new Set();

        function add(name, value, group, nameEl, valueEl) {
            name = clean(name).replace(/:$/, '');
            value = clean(value);
            if (!name || !value) return;
            const id = keyNorm(group) + ':' + keyNorm(name);
            if (seen.has(id)) return;
            seen.add(id);
            specs.push({
                name,
                value,
                group: group || 'Прочее',
                nameEl,
                valueEl
            });
        }

        doc.querySelectorAll('.props-list__item').forEach(row => {
            const cells = row.querySelectorAll('.props-list__item-value');
            if (cells.length < 2) return;
            const group = row.closest('.accordeons__item,.accordeon');
            const groupTitle = textOf(group?.querySelector('.accordeon__title'));
            add(
                textOf(cells[0]),
                textOf(cells[1], true),
                groupTitle,
                cells[0],
                cells[1]
            );
        });

        doc.querySelectorAll('.characteristics__row,.spec-row').forEach(row => {
            const nameEl = row.querySelector('.characteristics__name,.spec-name,.name');
            const valueEl = row.querySelector('.characteristics__property,.spec-value,.value');
            if (!nameEl || !valueEl) return;
            add(
                textOf(nameEl),
                textOf(valueEl, true),
                'Прочее',
                nameEl,
                valueEl
            );
        });

        doc.querySelectorAll('.product-info__props tr,table.props tr').forEach(row => {
            const cells = row.querySelectorAll('th,td');
            if (cells.length < 2) return;
            add(
                textOf(cells[0]),
                textOf(cells[cells.length - 1], true),
                'Прочее',
                cells[0],
                cells[cells.length - 1]
            );
        });

        return {
            title: textOf(doc.querySelector('h1')) || clean(doc.title),
            href: location.href,
            specs
        };
    }

    /* =========================================================
       06. СЛОВАРЬ ХАРАКТЕРИСТИК И КОДОВ PHILIPS
    ========================================================= */

    const FIELD_DEFINITIONS = [
        // ЭКРАН
        ['diag', 'Диагональ экрана', 'diag', [
            'размер экрана',
            'диагональ',
            'диагональ экрана (дюймы)',
            'размер экрана по диагонали',
            'diagonal screen size (inch)',
            'screen size',
            'screen size (inch)',
            'размер на екрана по диагонал (инчове)',
            'діагональ екрана (у дюймах)'
        ]],
        ['diag_cm', 'Диагональ экрана в см', 'diag', [
            'диагональ экрана (в метрической системе)',
            'диагональ экрана (см)',
            'diagonal screen size (metric)',
            'размер на екрана по диагонал (метрична с-ма)'
        ]],
        ['resolution', 'Разрешение экрана', 'resolution', [
            'разрешение',
            'разрешение панели',
            'panel resolution',
            'display resolution',
            'screen resolution',
            'разделителна способност на екрана',
            'роздільна здатність екрана'
        ]],
        ['panel', 'Тип экрана', 'panel', [
            'тип матрицы',
            'тип панели',
            'отображать',
            'display',
            'panel technology',
            'display technology',
            'дисплей',
            'тип дисплея'
        ]],
        ['refresh', 'Собственная частота обновления', 'hz', [
            'встроенная частота обновления',
            'частота обновления экрана',
            'частота обновления',
            'нативная частота обновления',
            'native refresh rate',
            'refresh rate',
            'основна скорост на обновяване',
            'власна частота оновлення'
        ]],
        ['vrr', 'Переменная частота обновления', 'feature', [
            'vrr',
            'variable refresh rate',
            'vrr (переменная смена кадров)',
            'игры с поддержкой переменной частоты обновления (vrr)'
        ]],
        ['picture_processor', 'Процессор изображения', 'text', [
            'процессор',
            'видеопроцессор',
            'видеопроцессор изображения',
            'процессор обработки изображения',
            'видео процесор',
            'система обработки изображений',
            'picture engine',
            'picture processor',
            'picture processing',
            'picture processing engine',
            'processor',
            'блок за обработка на картината'
        ]],
        ['picture_enhancement', 'Улучшение изображения', 'list', [
            'технологии улучшения изображения',
            'улучшения изображения',
            'улучшение качества изображения',
            'picture enhancement',
            'picture enhancements',
            'подобрение на картината',
            'подобрения на картината',
            'покращення зображення'
        ]],
        ['hdr', 'Тип HDR', 'list', [
            'hdr',
            'поддержка hdr',
            'форматы hdr',
            'поддерживаемые форматы hdr',
            'hdr технологии',
            'hdr формат',
            'hdr support',
            'hdr formats',
            'hdr поддръжка',
            'hdr (расширенный динамический диапазон)'
        ]],
        ['brightness', 'Яркость', 'number', [
            'brightness',
            'яркост'
        ]],
        ['contrast', 'Контрастность', 'text', [
            'contrast ratio',
            'contrast'
        ]],
        ['backlight', 'Тип подсветки', 'text', [
            'backlight',
            'backlight type'
        ]],
        ['view_angle', 'Угол обзора', 'number', [
            'viewing angle','Viewing Angle (H/V)','Угол обзора, °','Угол обзора (Г/В)','Угол обзора, ° (горизонталь/ вертикаль)',
            'зрителен ъгъл'
        ]],
        ['resolution_rate', 'Разрешение - частота обновления', 'list', [
            'разделителна способност - скорост на обновяване',
            'resolution - refresh rate',
            'resolution and refresh rate'
        ]],

        // AMBILIGHT
        ['ambilight', 'Функции Ambilight', 'list', [
            'возможности ambilight',
            'функции подсветки ambilight',
            'ambilight features',
            'функции на ambilight',
            'функції ambilight'
        ]],
        ['ambilight_version', 'Версия Ambilight', 'text', [
            'подсветка ambilight',
            'тип ambilight',
            'версия подсветки ambilight',
            'тип подсветки ambilight',
            'версия с подсветкой ambilight',
            'ambilight version',
            'версия на ambilight',
            'версия с ambilight',
            'версия ambilight'
        ]],

        // SMART TV
        ['os', 'Операционная система', 'os', [
            'ос',
            'операционная система (ос)',
            'операционная система smart tv',
            'платформа smart tv',
            'smart tv платформа',
            'ос телевизора',
            'smart tv os',
            'operating system',
            'os',
            'операционна система',
            'операційна система'
        ]],
        ['apps', 'Приложения для Smart TV', 'list', [
            'приложения для smarttv',
            'приложения для смарт тв',
            'smart tv apps',
            'smart tv applications',
            'приложения от smart tv'
        ]],
        ['memory', 'Объём памяти', 'memory', [
            'объем памяти',
            'размер памяти',
            'размер памяти (флэш-память)',
            'memory size (flash)',
            'размер на паметта (флаш)'
        ]],
        ['voice_assistant', 'Голосовой помощник', 'list', [
            'voice assistant',
            'voice assistants',
            'гласов асистент',
            'голосовий помічник'
        ]],
        ['browser', 'Веб-браузер', 'feature', [
            'web browser',
            'internet browser',
            'уеб браузър'
        ]],
        ['interactive_tv', 'Интерактивное телевидение', 'list', [
            'interactive tv',
            'интерактивна телевизия'
        ]],
        ['tts', 'Поддержка TTS', 'feature', [
            'tts support',
            'tts поддръжка'
        ]],
        ['smart_home', 'Умный дом', 'list', [
            'управление умным домом',
            'smart home',
            'smart home experience',
            'изживяване тип интелигентен дом'
        ]],

        // МУЛЬТИМЕДИА
        ['video_formats', 'Форматы воспроизведения видео', 'list', [
            'video playback formats',
            'video playback format',
            'формати за възпроизвеждане на видеоклипове',
            'формати відтворення відео'
        ]],
        ['music_formats', 'Форматы воспроизведения музыки', 'list', [
            'music playback formats',
            'audio playback formats',
            'формати за възпроизвеждане на музика',
            'формати відтворення музики'
        ]],
        ['subtitle_formats', 'Поддержка форматов субтитров', 'list', [
            'форматы субтитров',
            'subtitles formats support',
            'subtitle formats support',
            'поддържани формати на субтитрите'
        ]],
        ['image_formats', 'Форматы воспроизведения изображений', 'list', [
            'picture playback formats',
            'image playback formats',
            'формати за възпроизвеждане на изображения'
        ]],

        // ЗВУК
        ['audio', 'Аудио', 'text', [
            'audio'
        ]],
        ['audio_power', 'Выходная мощность', 'power', [
            'мощность аудиосистемы',
            'мощность звука',
            'мощность динамиков',
            'общая мощность звука',
            'суммарная мощность звука',
            'выходная мощность (rms)',
            'выходная мощность (среднеквадратичная)',
            'вых. мощность звука (ср.кв.значение)',
            'output power (rms)',
            'sound output (rms)',
            'изходна мощност (rms)'
        ]],
        ['speakers', 'Конфигурация динамиков', 'text', [
            'система динамиков',
            'конфигурация аудиосистемы',
            'speaker configuration',
            'конфигурация на високоговорител'
        ]],
        ['speaker_type', 'Тип динамика', 'text', [
            'speaker type',
            'main speaker',
            'основен високоговорител'
        ]],
        ['audio_codec', 'Кодек', 'list', [
            'аудио кодек',
            'audio codec',
            'codec'
        ]],
        ['sound_enhancement', 'Улучшение звука', 'list', [
            'sound enhancement',
            'sound enhancements',
            'подобрение на звука'
        ]],
        ['headphones', 'Характеристики наушников', 'list', [
            'headphone features',
            'функции на слушалки'
        ]],
        ['sound_engine', 'Звуковой движок', 'text', [
            'sound engine',
            'звукова система'
        ]],
        ['dolby_atmos', 'Dolby Atmos', 'feature', [
            'поддержка dolby atmos'
        ]],

        // ПОДКЛЮЧЕНИЯ
        ['hdmi_count', 'Количество HDMI-подключений', 'count', [
            'количество разъемов hdmi',
            'количество входов hdmi',
            'количество hdmi',
            'наличие hdmi',
            'разъем hdmi',
            'разъём hdmi',
            'hdmi-вход',
            'hdmi вход',
            'hdmi-входы',
            'порт hdmi',
            'порты hdmi',
            'интерфейс hdmi',
            'hdmi разъем',
            'hdmi',
            'number of hdmi connections',
            'number of hdmi ports',
            'number of hdmi inputs',
            'hdmi connections',
            'брой hdmi връзки',
            'брой hdmi входове'
        ]],
        ['usb_count', 'Количество USB-портов', 'count', [
            'количество usb',
            'количество usb-накопителей',
            'количество разъемов usb',
            'количество usb разъемов',
            'наличие usb',
            'usb',
            'usb-вход',
            'usb вход',
            'разъем usb',
            'разъём usb',
            'usb порт',
            'usb-порты',
            'usb connections',
            'number of usb ports',
            'брой usb портове'
        ]],
        ['hdmi_features', 'Функции HDMI', 'list', [
            'характеристики hdmi',
            'hdmi features',
            'hdmi функции'
        ]],
        ['hdmi21', 'Функции HDMI 2.1', 'list', [
            'hdmi 2.1 features',
            'hdmi 2.1 функции'
        ]],
        ['hdmi_arc', 'HDMI ARC', 'arc', [
            'hdmi с каналом возврата звука',
            'обратный звуковой канал (hdmi)',
            'audio return channel','HDMI Audio Return Channel',
            'hdmi earc'
        ]],
        ['hdcp', 'HDCP', 'text', [
            'hdcp 2.3',
            'hdcp 2,3'
        ]],
        ['easylink', 'EasyLink (HDMI-CEC)', 'list', [
            'easylink',
            'easylink (hdmi-cec)',
            'anynet плюс (hdmi-cec)',
            'simplink (hdmi cec)'
        ]],
        ['easylink2', 'EasyLink 2.0', 'list', [
            'easylink 2.0'
        ]],
        ['wireless', 'Беспроводное соединение', 'list', [
            'беспроводные подключения',
            'беспроводная связь',
            'беспроводные соединения',
            'wireless connection',
            'wireless connections',
            'wireless connectivity',
            'безжична връзка',
            'безжични връзки'
        ]],
        ['wifi', 'Wi-Fi', 'text', [
            'wifi',
            'вай-фай'
        ]],
        ['bluetooth', 'Bluetooth', 'text', [
            'поддержка bluetooth',
            'bluetooth support'
        ]],
        ['ethernet', 'Ethernet', 'feature', [
            'порт ethernet (lan)',
            'ethernet-вход',
            'ethernet-lan rj-45'
        ]],

        // ИГРЫ
        ['gaming', 'Игровые функции', 'list', [
            'игры',
            'gaming',
            'gaming features',
            'игри'
        ]],
        ['gamebar', 'Игровая панель', 'feature', [
            'панель управления игрой',
            'game bar',
            'gaming bar','Gaming Control Bar','Gamebar','Игровая панель (Game Bar)','Game Dashboard','Игровая панель Game Bar',
            'гейминг лента за управление'
        ]],
        ['allm', 'ALLM', 'feature', [
            'автовключение игрового режима (allm)',
            'allm (режим низкой задержки)',
            'auto low latency mode'
        ]],
        ['freesync', 'FreeSync', 'text', [
            'технология freesync amd',
            'freesync совместимость (amd)'
        ]],
        ['gsync', 'G-SYNC', 'feature', [
            'g-sync совместимость (nvidia)'
        ]],
        ['hgig', 'Режим HGIG', 'feature', [
            'hgig'
        ]],

        // ТЮНЕР
        ['digital_tv', 'Цифровое телевидение', 'list', [
            'цифровое телевещание',
            'цифровой тюнер',
            'цифровые тюнеры',
            'тюнер dvb',
            'тюнеры цифрового телевидения',
            'digital tv',
            'digital tv reception',
            'цифров телевизор'
        ]],
        ['signal', 'Индикация уровня сигнала', 'feature', [
            'signal strength indication',
            'индикатор за силата на сигнала'
        ]],
        ['teletext', 'Телетекст', 'text', [
            'teletext',
            'телетекст (ttxt)'
        ]],
        ['hevc', 'Поддержка HEVC', 'feature', [
            'hevc support',
            'hevc поддръжка'
        ]],
        ['epg', 'Электронный телегид', 'feature', [
            'epg',
            'electronic programme guide'
        ]],

        // ЭНЕРГОПОТРЕБЛЕНИЕ
        ['energy_sdr', 'Энергетический класс для SDR', 'text', [
            'energy class for sdr',
            'energy efficiency class (sdr)', 'Energy efficiency class for SDR', 'Класс энергоэффективности SDR','Класс энергоэффективности (SDR)','Класс энергоэффективности в режиме SDR',
            'енергиен клас за sdr'
        ]],
        ['energy_hdr', 'Энергетический класс для HDR', 'text', [
            'класс энергии для hdr',
            'energy class for hdr',
            'energy efficiency class (hdr)', 'Класс энергоэффективности HDR','Класс энергоэффективности (HDR)',
            'енергиен клас за hdr'
        ]],
        ['energy_class', 'Класс энергоэффективности', 'text', [
            'класс энергопотребления',
            'energy efficiency class'
        ]],
        ['standby_power', 'Потребление в режиме ожидания', 'power', [
            'энергопотребление (в режиме ожидания)',
            'потребление в режиме ожидания (вт)',
            'потребление энергии в режиме ожидания',
            'standby power consumption',
            'консумация в режим на готовност'
        ]],
        ['off_power', 'Энергопотребление в выключенном состоянии', 'power', ['off mode power demand','power consumption in off mode','off mode power consumption','потребляемая мощность в выключенном состоянии']],
        ['network_standby', 'Потребление в сетевом режиме ожидания', 'power', [
            'энергопотребление в сетевом режиме ожидания', 'networked standby mode power demand',
            'power consumption in networked standby',
            'networked standby power consumption','Networked standby mode'
        ]],
        ['max_power', 'Максимальная потребляемая мощность', 'power', [
            'энергопотребление (макс.)',
            'maximum power consumption'
        ]],
        ['typical_power', 'Типичная потребляемая мощность', 'power', [
            'потребляемая мощность (типичное значение)',
            'typical power consumption'
        ]],
        ['power_sdr', 'Потребляемая мощность SDR', 'power', [
            'power consumption in sdr',
            'on mode power demand for sdr'
        ]],
        ['power_hdr', 'Потребляемая мощность HDR', 'power', [
            'потребляемая мощность в режиме hdr',
            'power consumption in hdr',
            'on mode power demand for hdr'
        ]],
        ['mains', 'Сетевое питание', 'text', [
            'блок питания',
            'mains power',
            'power supply'
        ]],
        ['eprel', 'Номер регистрации EPREL', 'text', [
            'eprel registration numbers',
            'eprel registration number',
            'eprel регистрационни номера'
        ]],
        ['eco', 'Функции энергосбережения', 'list', [
            'энергосбережение',
            'power saving features',
            'energy saving features'
        ]],
        ['light_sensor', 'Датчик освещенности', 'feature', [
            'ambient light sensor','Eco Sensor','Эко сенсор','Эко-сенсор',
            'light sensor'
        ]],

        // ГАБАРИТЫ И ВЕС
        ['dims_stand', 'Размеры с подставкой', 'dimensions', [
            'габариты с подставкой',
            'размер с подставкой (шxвxг)',
            'размеры с подставкой (шxвxг)',
            'телевизор с подставкой (ш x в x г)',
            'dimensions with stand','TV with stand (W x H x D)','TV with stand (WxHxD)',
            'set dimensions with stand'
        ]],
        ['dims_no_stand', 'Размеры без подставки', 'dimensions', [
            'габариты без подставки',
            'размер без подставки (шxвxг)',
            'телевизор без подставки (ш x в x г)',
            'dimensions without stand','TV without stand (W x H x D)','TV without stand (WxHxD)',
            'set dimensions without stand'
        ]],
        ['dims_pack', 'Размеры в упаковке', 'dimensions', [
            'габариты в упаковке',
            'размеры в упаковке (шxвxг)',
            'размер в упаковке (шxвxг)',
            'упаковочная коробка (ш x в x г)',
            'packaging dimensions','Package carton (W x H x D)'
        ]],
        ['width', 'Ширина телевизора', 'length', [
            'ширина','ширина, см','ширина устройства',
            'ширина без подставки',
            'set width',
            'width of device'
        ]],
        ['height', 'Высота телевизора', 'length', [
            'высота','высота, см','высота устройства',
            'высота без подставки',
            'set height'
        ]],
        ['depth', 'Глубина телевизора', 'length', [
            'глубина','глубина, см','глубина устройства',
            'глубина без подставки',
            'set depth'
        ]],
        ['width_stand', 'Ширина с подставкой', 'length', [
            'set width (with stand)',
            'set width with stand'
        ]],
        ['height_stand', 'Высота с подставкой', 'length', [
            'set height (with stand)',
            'set height with stand'
        ]],
        ['depth_stand', 'Глубина с подставкой', 'length', [
            'set depth (with stand)',
            'set depth with stand'
        ]],
        ['weight', 'Вес без подставки', 'weight', [
            'вес телевизора без подставки',
            'вес изделия',
            'product weight',
            'weight without stand','Weight of TV without stand',
            'тегло на изделието'
        ]],
        ['weight_stand', 'Вес с подставкой', 'weight', [
            'вес телевизора с подставкой',
            'product weight (+stand)',
            'product weight with stand',
            'weight with stand','Weight of TV with stand'
        ]],
        ['weight_pack', 'Вес в упаковке', 'weight', [
            'вес, включая упаковку.',
            'вес с упаковкой',
            'weight incl. packaging',
            'weight including packaging'
        ]],
        ['vesa', 'Крепление VESA', 'vesa', [
            'настенное крепление vesa',
            'размер vesa',
            'стандарт vesa',
            'размер настенного крепления',
            'vesa',
            'vesa mount',
            'спецификации vesa',
            'крепление стандарта vesa (шxв)',
            'совместимость с настенным креплением',
            'vesa wall mount compatible',
            'wall mount compatible'
        ]],

        // КОМПЛЕКТАЦИЯ И ДИЗАЙН
        ['accessories', 'Комплектация', 'list', [
            'в комплект входят аксессуары',
            'в комплект входят',
            'included accessories',
            'accessories included'
        ]],
        ['remote', 'Пульт ДУ', 'text', [
            'пульт дистанционного управления',
            'remote control'
        ]],
        ['power_cable', 'Сетевой кабель', 'feature', [
            'power cable',
            'power cord'
        ]],
        ['color', 'Цвет телевизора', 'text', [
            'цвет передней панели',
            'цвета телевидения',
            'tv colour',
            'tv color'
        ]],
        ['stand_color', 'Цвет подставки', 'text', [
            'stand colour',
            'stand color'
        ]],
        ['stand_type', 'Тип подставки', 'text', [
            'дизайн стенда',
            'stand design',
            'stand type'
        ]]
    ];

    // Сопоставлять параметры только по явным названиям и синонимам.
    FIELD_DEFINITIONS.push(
        ['hva_matrix','Технология панели HVA','text',[]],
        ['dts_virtual','DTS Premium Sound','text',[]],
        ['filmmaker','Режиссёрский режим','feature',['Filmmaker Mode','Filmmaker Mode™','Режим Режиссер','Режим режиссера','Режим FILMMAKER MODE']],
        ['image_modes','Режимы изображений','number',['Режимы изображений, шт','Количество режимов изображения']],
        ['upscale','Масштабирование изображения','text',['Масштабирование изображения (ИИ)','AI Upscaling']],
        ['dimming','Микрозатемнение','text',['Микро затемнение','Micro Dimming']],
        ['motion_processing','Улучшение динамического изображения','text',['Улучшение плавности передачи движения','Motion Processing','Motion Enhancement','Motion Rate','Motion Clarity','Motion Xcelerator']],
        ['antiglare','Безбликовый экран','text',['Антибликовое покрытие']],
        ['tone_mapping','Динамическое отображение тонов','feature',['Dynamic Tone Mapping']],
        ['airplay_tv','Поддержка Apple AirPlay','feature',['Работает с Apple AirPlay','AirPlay','Apple AirPlay']],
        ['chatbot_tv','ИИ Чатбот','feature',['AI Чатбот','AI Chatbot']],
        ['shield_tv','Технология LG Shield','feature',['LG Shield']],
        ['bt_audio','Передача звука по Bluetooth','feature',['Bluetooth Audio','Bluetooth Audio Playback','Bluetooth Ses Oynatma']],
        ['rf_count','Вход RF','count',['Вход для антены/кабеля (RF)','Вход для антенны/кабеля (RF)']],
        ['ci_count','CI-слот','count',['CI слот','CI-слот, шт.','CI Slot']],
        ['lan_count','Ethernet-вход, шт.','count',['Ethernet-вход','Ethernet-вход, шт']],
        ['sound_share','Поделиться режимом звука (Sound Mode Share)','feature',['Функция «Поделиться режимом звука» (Sound Mode Share)']],
        ['voice_clarity','Алгоритм обработки голоса','text',['Алгоритм обработки голоса (Clear Voice Pro)']],
        ['analog_tv','Аналоговый тюнер','feature',['Аналоговый ТВ-прием']],
        ['google_cast','Google Cast','feature',['Поддержка Google Cast']],
        ['vrr_range','Переменная частота обновления, Гц','maxhz',['VRR Range','VRR (Hz)','VRR Refresh Rate','Variable Refresh Rate (Hz)','Maximum VRR','Максимальная частота VRR','Диапазон VRR']],
        ['dlg_rate','Технология DLG, Гц','hz',['DLG','DLG (Hz)','DLG Refresh Rate','Dual Line Gate','Технология DLG']],
        ['art_store','Магазин Искусства','feature',['Art Store','Samsung Art Store','Магазин произведений искусства']],
        ['karaoke_mic','Караоке микрофон','feature',['Karaoke Mic','Karaoke Microphone','Karaoke микрофон','Караоке-микрофон','Микрофон для караоке']],
        ['game_optimizer','Оптимизация игры','feature',['Game Optimizer','Оптимизатор игр','Оптимизатор игр с ИИ','Режим «Оптимизации игры» (Game Optimizer)','Режим оптимизации игры','Оптимизация игр','Game Optimiser','Game Optimizer (Game Dashboard)','Game Dashboard & Optimizer']],
        ['accessibility_vision','Поддержка слабовидящих','list',['Low Vision Support','Accessibility - Low Vision Support','Accessibility – Low Vision Support','Поддержка людей с нарушениями зрения']],
        ['hdmi_input_rate','Максимальная частота входа HDMI','text',['HDMI Maximum Input Rate','HDMI (High Frame Rate)','HDMI макс. значение Input Rate']],
        ['hdmi_version','Версия HDMI','text',['HDMI Version']],
        ['pixel_pitch','Шаг пикселей','text',['Шаг пикселей (по горизонтали х по вертикали)']],
        ['response_ms','Время отклика','number',['Время отклика, мс','Response Time (ms)']],
        ['operation_time','Режим работы','text',['Время работы','Operation Hour Support']],
        ['dp_count','Вход DP','count',['Количество разъемов DisplayPort']],
        ['frame_color','Цвет рамки','text',['Bezel Color']],
        ['bezel_width','Ширина рамки','text',['Bezel Width']]
    );
    for (const name of ['Высокий контраст','Оттенки серого','Инверсия цветов','Apple Home',
        'Синхронизация звука (LG Sound Sync)','Одновременный аудио-выход','Автовыключение питания',
        'Поддержка крепления без зазора','Поддержка дополнительных рамок (The Frame)','Режим «Кино»',
        'Режим «Картина»','Датчик движения (в режиме «Картина»)','Samsung Q-Symphony','Технология Multiroom Link']) {
        const accessAliases = {'Высокий контраст':['High Contrast'], 'Оттенки серого':['Grayscale','Greyscale','Черно-белый режим','Чёрно-белый режим','Черно-белый'], 'Инверсия цветов':['Color Inversion','Colour Inversion','Invert Colors','Invert Colours','Инверсия цвета']};
        FIELD_DEFINITIONS.push(['tv_' + keyNorm(name), name, 'feature', accessAliases[name]||[]]);
    }

    FIELD_DEFINITIONS.push(
        ['tcl_family','Линейка','text',['Family','Семейство']],
        ['tcl_year','Год модели','text',[]],
        ['tcl_color','Цветовая гамма','text',[]],
        ['tcl_shape','Плоский / изогнутый','text',['Flat/Curved','Flat / Curved','Flat or Curved','Плоский/изогнутый']],
        ['tcl_quick','Быстрые настройки','feature',[]],
        ['tcl_hlg','Регулировка HLG (Hybrid Log Gamma)','feature',[]],
        ['tcl_imax','IMAX Enhanced','feature',[]],
        ['tcl_cast','Поддержка Miracast','feature',[]],
        ['tcl_cec','Anynet Плюс (HDMI-CEC)','feature',[]],
        ['safety_certs','Сертификаты безопасности','list',[]],
        ['lg_eco','Экономичный режим','feature',['Enerji Tasarrufu Modu']],
        ['screen_share','Screen Share','feature',[]],
        ['ci14','Разъем для карточки CI+(1.4)','feature',[]],
        ['scan_h','Частота развертки по горизонтали','text',['Частота развертки по горизонтали, кГц']],
        ['scan_v','Частота развертки по вертикали','text',[]],
        ['pixel_clock','Частота синхронизации пикселей','text',['Частота синхронизации пикселей, МГц']]
    );
    const FIELD_MAP = new Map();
    const FIELD_BY_ID = new Map();

    for (const [id, title, type, aliases] of FIELD_DEFINITIONS) {
        const field = { id, title, type, aliases };
        FIELD_BY_ID.set(id, field);
        for (const alias of [title, ...aliases]) {
            FIELD_MAP.set(keyNorm(alias), field);
        }
    }

    const tvAliases = {
        freesync: ['Технология FreeSync AMD'],
        digital_tv: ['Диджитал / Цифровое телевидение'],
        teletext: ['Телетекст (TTXT)'],
        audio_codec: ['Аудио Кодек'],
        allm: ['ALLM (Режим низкой задержки)'],
        vrr: ['Переменная частота обновления (VRR)'],
        hdr: ['HDR (Расширенный динамический диапазон)'],
        brightness: ['Яркость экрана','Яркость (среднее значение)', 'Brightness (Typ.)', 'Parlaklık (Tip.)'],
        view_angle: ['Угол обзора (Г/В)'],
        hdcp: ['Версия HDCP'],
        mains: ['Блок питания'],
        max_power: ['Энергопотребление (максимальное значение)'],
        standby_power: ['Потребление в режиме ожидания (Вт)','Энергопотребление (в режиме ожидания)'],
        ethernet: ['Вход RJ45'],
        diag: ['Size (Inch)', 'Размер экрана','Размер экрана (дюймы)','Диагональ телевизора (в дюймах)','Screen Size','Screen Size (inch)'],
        resolution: ['Çözünürlük','Разрешение','Разрешение дисплея','Display Resolution','Screen Resolution'],
        refresh: ['Частота обновления экрана','Частота обновления','Частота обновления матрицы','Refresh Rate','Native Refresh Rate'],
        picture_processor: ['Тип процессора','Процессор обработки изображения','Picture Engine'],
        audio_power: ['Вых. мощность звука (ср.кв.значение)','Мощность звука','Sound Output (RMS)','Audio Output'],
        speakers: ['Динамики','Система динамиков','Speaker System'],
        os: ['Версия ОС','Операционная система (ОС)','Операционная система Smart TV','Operating System (OS)'],
        hdmi_count: ['Вход HDMI','HDMI In','HDMI Girişi','HDMI-вход','HDMI Input','Входы HDMI','Количество разъемов HDMI'],
        usb_count: ['USB (Ver.)','USB-вход','USB Input','Входы USB','Количество разъемов USB'],
        hdmi_arc: ['Обратный звуковой канал','Обратный звуковой канал (HDMI)','HDMI с каналом возврата звука'],
        bluetooth: ['Поддержка Bluetooth','Bluetooth Support'],
        vesa: ['Подходит для настенного крепления / Спецификации VESA','Настенный кронштейн VESA','VESA Compatible','VESA Uyumluluğu','Крепление VESA (ШxВ)','VESA Spec','VESA Mounting (W x H)'],
        typical_power: ['Потребляемая мощность (типичное значение)'],
        dims_stand: ['Set Size with Stand (WxHxD)','TV Dimensions with Stand (WxHxD)'],
        dims_no_stand: ['Set Size without Stand (WxHxD)','TV Dimensions without Stand (WxHxD)'],
        weight_stand: ['Stantlı Ağırlık','Set Weight with Stand','TV Weight with Stand'],
        weight: ['Stantsız Ağırlık','Set Weight without Stand','TV Weight without Stand']
    };
    const regionalAliases = {
        dims_stand:['Stantlı Boyut (G x Y x D)'], dims_no_stand:['Stantsız Boyut (G x Y x D)'],
        dims_pack:['Sevkiyat Boyutu (G x Y x D)'], weight_pack:['Sevkiyat Ağırlığı'],
        browser:['Web Tarayıcı'], os:['webOS sürümü'], bt_audio:['Bluetooth Ses Oynatma'],
        audio_power:['Hoparlör (Ses Çıkışı)','Мощность аудиосистемы, Вт'],
        ['tv_' + keyNorm('Синхронизация звука (LG Sound Sync)')]:['LG Ses Senkronizasyonu'],
        rf_count:['RF Girişi'], easylink:['Simplink (HDMI-CEC) (Sürüm)','Simplink (HDMI CEC)'],
        hdmi_arc:['HDMI-ARC'], standby_power:['Bekleme Güç Tüketimi'],
        typical_power:['Güç Tüketimi (Tip.)'], max_power:['Güç Tüketimi (Maks)'],
        mains:['Güç Kaynağı (Voltaj, Hz)'], view_angle:['Угол обзора, ° (горизонталь/ вертикаль)'],
        memory:['Объем встроенной флеш-памяти','Объем памяти, Гб (флэш память)']
    };
    for (const [id, names] of Object.entries(regionalAliases)) (tvAliases[id] ||= []).push(...names);
    for (const [id, names] of Object.entries(tvAliases)) {
        for (const name of names) if (!FIELD_MAP.has(keyNorm(name))) FIELD_MAP.set(keyNorm(name), FIELD_BY_ID.get(id));
    }

    // Подтверждённые внутренние коды Philips (пополняется по JSON-выгрузкам).
    const PHILIPS_CODES = Object.assign(Object.create(null), {
        'TPV_TVP-IT4034274': 'picture_processor',
        'TPV_TVP-IT4006781': 'hdmi_count'
    });

    function identifyField(name, code = '') {
        if (code && Object.hasOwn(PHILIPS_CODES, code)) {
            return FIELD_BY_ID.get(PHILIPS_CODES[code]) || null;
        }
        const n = keyNorm(name);
        if (FIELD_MAP.has(n)) return FIELD_MAP.get(n);
        if (/^энергопотребление в выключенном состоянии(, вт)?$/.test(n)) return FIELD_BY_ID.get('off_power');
        if (/^(?:энергопотребление|потребление) в сетевом режиме ожидания(, вт)?$/.test(n)) return FIELD_BY_ID.get('network_standby');
        if (/^энергопотребление в режиме ожидания(, вт)?$/.test(n)) return FIELD_BY_ID.get('standby_power');
        const bare = n.replace(/,\s*(?:гц|кг|мм|см|вт|гб|дб|°|шт\.?)$/, '');
        if (FIELD_MAP.has(bare)) return FIELD_MAP.get(bare);

        const rules = [
            [/габарит.*без подстав|размер.*без подстав/, 'dims_no_stand'],
            [/габарит.*с подстав|размер.*с подстав/, 'dims_stand'],
            [/габарит.*упаков|размер.*упаков/, 'dims_pack'],
            [/вес.*без подстав/, 'weight'],
            [/вес.*с подстав/, 'weight_stand'],
            [/вес.*упаков/, 'weight_pack'],
            [/количество.*hdmi/, 'hdmi_count'],
            [/количество.*usb/, 'usb_count'],
            [/формат.*воспроизведения видео/, 'video_formats'],
            [/формат.*воспроизведения музыки/, 'music_formats'],
            [/формат.*изображений/, 'image_formats'],
            [/формат.*субтитр/, 'subtitle_formats'],
            [/^версия.*ambilight/, 'ambilight_version'],
            [/^функции.*ambilight/, 'ambilight'],
            [/^диагональ.*(?:см|метрическ)/, 'diag_cm'],
            [/^диагональ.*экрана/, 'diag']
        ];

        for (const [re, id] of rules) {
            if (re.test(n)) return FIELD_BY_ID.get(id);
        }
        return null;
    }

    /* =========================================================
       07. ПЕРЕВОД ЗНАЧЕНИЙ (BG / EN / UA -> RU)
    ========================================================= */

    const TRANSLATIONS = [
        [/(?:съвместим[ао]? с|compatible with)\s*hdr\s*10\s*\+|hdr\s*10\s*\+\s*compatible/gi, 'Поддержка HDR10+'],
        [/^evet(?=\s|$)/i, 'Да'],
        [/^(?:hayır|hayir|yok)$/i, 'Нет'],
        [/(\d+)\s*adet\b/gi, '$1 шт.'],
        [/(\d+)\s*[- ]sided$/i, '$1-сторонняя'],
        [/audio return channel/gi, 'Обратный звуковой канал'],
        [/on all hdmi ports/gi, 'на всех портах HDMI'],
        [/yes on all hdmi\b/gi, 'Да, на всех портах HDMI'],
        [/yes on hdmi\s*(\d+)/gi, 'Да, на HDMI $1'],
        [/dual band/gi, 'Два диапазона'],
        [/full[- ]range speakers/gi, 'широкополосные динамики'],
        [/auto switch-off timer/gi, 'Таймер автоотключения'],
        [/eco mode/gi, 'Экономичный режим'],
        [/light sensor/gi, 'Датчик освещённости'],
        [/works with/gi, 'Работает с'],
        [/(\d)\s*inch(?:es)?\b/gi, '$1″'],
        [/(\d)\s*Hz\b/gi, '$1 Гц'],
        [/(\d)\s*W(?:att)?\b/gi, '$1 Вт'],
        [/(\d)\s*kg\b/gi, '$1 кг'],
        [/(\d)\s*mm\b/gi, '$1 мм'],
        [/(\d)\s*cm\b/gi, '$1 см'],
        [/готовност за автоматично калибриране с calman и ръчно калибриране/gi, 'Готовность к автоматической калибровке с Calman и ручная калибровка'],
        [/готовност за автоматично калибриране с calman/gi, 'Готовность к автоматической калибровке с Calman'],
        [/ръчно калибриране/gi, 'Ручная калибровка'],
        [/автоматично калибриране/gi, 'Автоматическая калибровка'],
        [/вградена memc\s*\/\s*frc/gi, 'Встроенный MEMC / FRC'],
        [/вграден memc\s*\/\s*frc/gi, 'Встроенный MEMC / FRC'],
        [/built-in memc\s*\/\s*frc/gi, 'Встроенный MEMC / FRC'],
        [/съвместим с/gi, 'Совместим с'],
        [/съвместима с/gi, 'Совместима с'],
        [/crystal clear/gi, 'Кристальная прозрачность'],
        [/естествено/gi, 'Естественный'],
        [/персонален/gi, 'Персональный'],
        [/домашно кино/gi, 'Домашний кинотеатр'],
        [/home cinema/gi, 'Домашний кинотеатр'],
        [/natural motion/gi, 'Естественное движение'],
        [/видео процесор/gi, 'Видеопроцессор'],
        [/разделителна способност ultra/gi, 'Разрешение Ultra'],
        [/анимация при стартиране на ambilight/gi, 'Анимация при запуске Ambilight'],
        [/ambilight boot-up animation/gi, 'Анимация при запуске Ambilight'],
        [/адаптиране към цвета на стената/gi, 'Адаптация к цвету стены'],
        [/wall colou?r adaptive/gi, 'Адаптация к цвету стены'],
        [/ambilight music/gi, 'Музыкальный режим Ambilight'],
        [/адаптивен режим/gi, 'Адаптивный режим'],
        [/режим за игри/gi, 'Игровой режим'],
        [/game mode/gi, 'Игровой режим'],
        [/режим за пестене на енергия/gi, 'Режим энергосбережения'],
        [/енергоспестяване/gi, 'Энергосбережение'],
        [/енергоспестяващ/gi, 'Энергосберегающий'],
        [/нощен режим/gi, 'Ночной режим'],
        [/night mode/gi, 'Ночной режим'],
        [/ясен диалог/gi, 'Чёткий диалог'],
        [/clear dialogue/gi, 'Чёткий диалог'],
        [/усилване на басите/gi, 'Усиление басов'],
        [/manual calibration/gi, 'Ручная калибровка'],
        [/auto calibration/gi, 'Автоматическая калибровка'],
        [/(\d+)[-\s]*sided ambilight/gi, '$1-сторонняя Ambilight'],
        [/(\d+)[-\s]*странен ambilight/gi, '$1-сторонняя Ambilight'],
        [/изходна мощност/gi, 'Выходная мощность'],
        [/безжична връзка/gi, 'Беспроводное соединение'],
        [/брой hdmi връзки/gi, 'Количество HDMI'],
        [/брой usb портове/gi, 'Количество USB'],
        [/блок за обработка на картината/gi, 'Процессор изображения'],
        [/подобрение на картината/gi, 'Улучшение изображения'],
        [/подобрение на звука/gi, 'Улучшение звука'],
        [/основна скорост на обновяване/gi, 'Собственная частота обновления'],
        [/разделителна способност на екрана/gi, 'Разрешение экрана'],
        [/поддръжка на/gi, 'Поддержка'],
        [/поддържа/gi, 'Поддерживает'],
        [/вграден[ао]?/gi, 'Встроенный'],
        [/включено/gi, 'Включено'],

        [/^yes$/i, 'Да'],
        [/^no$/i, 'Нет'],
        [/^true$/i, 'Да'],
        [/^false$/i, 'Нет'],
        [/^да$/i, 'Да'],
        [/^не$/i, 'Нет'],
        [/^так$/i, 'Да'],
        [/^ні$/i, 'Нет'],

        [/\bblack\b/gi, 'Чёрный'],
        [/\bwhite\b/gi, 'Белый'],
        [/\bsilver\b/gi, 'Серебристый'],
        [/\bgraphite\b/gi, 'Графит'],
        [/\btitanium\b/gi, 'Титан'],
        [/\bgrey\b|\bgray\b/gi, 'Серый'],
        [/черен/gi, 'Чёрный'],
        [/бял/gi, 'Белый'],
        [/сребрист/gi, 'Серебристый'],

        [/remote control/gi, 'Пульт ДУ'],
        [/power cable/gi, 'Сетевой кабель'],
        [/power cord/gi, 'Сетевой кабель'],
        [/quick start guide/gi, 'Краткое руководство'],
        [/table top stand/gi, 'Настольная подставка'],
        [/user manual/gi, 'Руководство пользователя'],

        [/\binches\b/gi, 'дюймов'],
        [/\binch\b/gi, 'дюйм'],
        [/\bmm\b/gi, 'мм'],
        [/\bcm\b/gi, 'см'],
        [/\bkg\b/gi, 'кг'],
        [/\bHz\b/gi, 'Гц'],
        [/\bWatt\b/gi, 'Вт']
    ];

    function translate(value) {
        let result = clean(value);
        for (const [re, replacement] of TRANSLATIONS) {
            result = result.replace(re, replacement);
        }
        return result;
    }

    /* =========================================================
       08. СЕТЕВЫЕ ЗАПРОСЫ И УПРАВЛЕНИЕ ЗАДАЧЕЙ
    ========================================================= */

    function createJob() {
        const job = {
            stopped: false,
            reason: '',
            handles: new Set(),
            started: Date.now()
        };
        job.timer = setTimeout(() => {
            job.timedOut=true;
            stopJob(job, 'Превышено время поиска');
        }, CONFIG.overallTimeout);
        return job;
    }

    function stopJob(job, reason = 'Проверка остановлена') {
        if (!job || job.stopped) return;
        job.stopped = true;
        job.reason = reason;
        clearTimeout(job.timer);
        for (const abort of [...job.handles]) {
            try { abort(); } catch {}
        }
        job.handles.clear();
        log('[STOP] ' + reason);
    }

    function checkJob(job) {
        if (!job || job.stopped) {
            throw new Error(job?.reason || 'Проверка остановлена');
        }
        if (Date.now() - job.started > CONFIG.overallTimeout) {
            job.timedOut=true;
            stopJob(job, 'Таймаут поиска');
            throw new Error(job.reason);
        }
    }

    function gmFetch(url, job, timeout = CONFIG.requestTimeout, headers = {}) {
        checkJob(job);
        return new Promise(resolve => {
            let finished = false;
            let request = null;
            let timer = null;

            const finish = result => {
                if (finished) return;
                finished = true;
                clearTimeout(timer);
                job.handles.delete(abort);
                resolve(result);
            };

            const abort = () => {
                try { request?.abort(); } catch {}
                finish({ status: -2, text: '', url });
            };

            job.handles.add(abort);
            timer = setTimeout(abort, timeout + 1000);

            try {
                request = GM_xmlhttpRequest({
                    method: 'GET',
                    url,
                    timeout,
                    anonymous: true,
                    headers: {
                        Accept: 'text/html,application/json,text/plain,*/*',
                        'Accept-Language': 'ru,en;q=0.9',
                        ...headers
                    },
                    onload: r => finish({
                        status: r.status,
                        text: r.responseText || '',
                        url: r.finalUrl || url
                    }),
                    onerror: () => finish({ status: 0, text: '', url }),
                    ontimeout: () => finish({ status: -1, text: '', url }),
                    onabort: () => finish({ status: -2, text: '', url })
                });
            } catch (e) {
                log('[HTTP ERROR] ' + e);
                finish({ status: 0, text: '', url });
            }
        });
    }

    async function getOfficialPage(url, brand, job, reader = false) {
        checkJob(job);
        if (!isOfficialUrl(url, brand)) {
            throw new Error('Неофициальный адрес: ' + url);
        }
        if (reader && !useReader) return null;

        const requestUrl = reader ? 'https://r.jina.ai/' + url : url;
        const headers = reader
            ? { 'X-Return-Format': 'html', 'X-Timeout': '25' }
            : {};

        const response = await gmFetch(
            requestUrl,
            job,
            reader ? CONFIG.readerTimeout : CONFIG.requestTimeout,
            headers
        );
        checkJob(job);

        log(
            '[HTTP] via=' + (reader ? 'reader' : 'direct') +
            ' status=' + response.status +
            ' bytes=' + response.text.length +
            ' requested=' + url +
            ' final=' + response.url
        );

        if (response.status !== 200 || response.text.length < 300) return null;

        if (!reader && !isOfficialUrl(response.url, brand)) {
            log('[REJECT] Неофициальное перенаправление');
            return null;
        }

        const doc = new DOMParser().parseFromString(response.text, 'text/html');
        const title = clean(doc.title);

        if (/404 not found|page not found|web\.pages\.notfound|страница не найдена/i.test(title)) {
            log('[REJECT] Страница не найдена');
            return null;
        }

        return {
            html: response.text,
            doc,
            title,
            requested: url,
            url: reader ? url : response.url,
            source: reader ? 'reader' : 'direct'
        };
    }

    /* =========================================================
       09. ПРОВЕРКА МОДЕЛИ НА ОФИЦИАЛЬНОЙ СТРАНИЦЕ
    ========================================================= */

    function resolveUrl(value, base) {
        try {
            return new URL(value, base).href;
        } catch {
            return '';
        }
    }

    function modelTokens(value, brand) {
        const re = MODEL_RE[brand];
        if (!re) return [];
        const global = new RegExp(re.source, 'gi');
        return [...String(value || '').matchAll(global)]
            .map(m => normalizeModel(brand, m[1]));
    }

    function compareModelIdentity(expected, actual, brand) {
        expected = normalizeModel(brand, expected);
        actual = normalizeModel(brand, actual);
        if (expected === actual) return true;
        if (brand !== 'philips') return false;
        if (philipsBase(expected) !== philipsBase(actual)) return false;

        const expectedSuffix = expected.match(/\/(\d{2})$/)?.[1];
        const actualSuffix = actual.match(/\/(\d{2})$/)?.[1];
        if (expectedSuffix && actualSuffix && expectedSuffix !== actualSuffix) {
            return false;
        }
        return true;
    }

    function productJsonLd(doc) {
        const products = [];
        function walk(node, depth = 0) {
            if (depth > 12 || !node) return;
            if (Array.isArray(node)) {
                node.forEach(x => walk(x, depth + 1));
                return;
            }
            if (typeof node !== 'object') return;
            const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
            if (types.includes('Product')) products.push(node);
            if (node['@graph']) walk(node['@graph'], depth + 1);
            if (node.mainEntity) walk(node.mainEntity, depth + 1);
        }
        doc.querySelectorAll('script[type="application/ld+json"]').forEach(script => {
            try { walk(JSON.parse(script.textContent)); } catch {}
        });
        return products;
    }

    function verifyModel(page, brand, model) {
        const doc = page.doc;
        const canonicalEl = doc.querySelector('link[rel="canonical"]');
        const canonical = canonicalEl
            ? resolveUrl(canonicalEl.getAttribute('href'), page.url)
            : '';
        const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
        const h1 = textOf(doc.querySelector('h1'));
        const jsonProducts = productJsonLd(doc);

        if (canonical && !isOfficialUrl(canonical, brand)) {
            return { ok: false, why: 'Неофициальный canonical' };
        }
        if (brand === 'philips' && canonical && !/\/c-p\//i.test(new URL(canonical).pathname)) {
            return { ok: false, why: 'Canonical ведёт не на товарную карточку' };
        }

        const strongSources = [
            page.title,
            h1,
            ogTitle,
            ...jsonProducts.flatMap(product => [
                product.name,
                product.sku,
                product.mpn,
                product.model
            ])
        ].filter(Boolean);

        const found = unique(strongSources.flatMap(v => modelTokens(v, brand)));
        const canonicalModels = canonical ? modelTokens(safeDecode(new URL(canonical).pathname), brand) : [];

        // У TCL заголовок часто содержит только серию. Используем конечный
        // адрес конкретной диагонали, но не имя из поисковой строки.
        if (brand !== 'philips') {
            const path = safeDecode(new URL(page.url).pathname);
            if (/\/(search|support|support-tv|compare)(\/|$)/i.test(path)) return {ok:false, why:'Не товарная карточка'};
            const samePath = !canonical || new URL(canonical).pathname.replace(/\/$/, '') === new URL(page.url).pathname.replace(/\/$/, '');
            if (brand === 'tcl' && !canonicalModels.length && !samePath && !found.length) {
                const end = path.replace(/\/$/, '').split('/').pop();
                const family = new URL(canonical).pathname.replace(/\/$/, '').split('/').pop();
                if (normalizeModel(brand,end) === model && normalizeModel(brand,family) === model.replace(/^\d{2,3}/,'')) {
                    const labels = doc.querySelectorAll('h1,h2,[class*="model" i],[class*="sku" i]');
                    if ([...labels].some(el => !el.closest('a,nav,footer,aside') && normalizeModel(brand, textOf(el)) === model)) found.push(model);
                }
            }
            if (!canonicalModels.length && samePath && /\/(tvs|televisions|lifestyle-tvs|smart-signage|commercial-tvs)\//i.test(path)) {
                const end = path.replace(/\/$/, '').split('/').pop();
                const ids = modelTokens(end, brand);
                if (ids.length === 1 && (brand !== 'tcl' || normalizeModel(brand,end) === ids[0])) {
                    canonicalModels.push(ids[0]);
                }
            }
        }
        const canonicalMatch = canonicalModels.some(m => compareModelIdentity(model, m, brand));
        const strongMatch = found.some(m => compareModelIdentity(model, m, brand));

        log(
            '[MODEL VERIFY] expected=' + model +
            ' title=' + page.title +
            ' h1=' + h1 +
            ' canonical=' + canonical +
            ' found=' + found.join(', ')
        );

        if (canonicalModels.length && !canonicalMatch) {
            return { ok: false, why: 'Canonical указывает на другую модель' };
        }
        if (found.length && !strongMatch) {
            return { ok: false, why: 'На странице указана другая модель' };
        }
        if (!strongMatch && !canonicalMatch) {
            return { ok: false, why: 'Модель не подтверждена содержимым страницы' };
        }

        if (brand === 'philips') {
            const productUrl = canonical || page.url;
            if (!/\/c-p\//i.test(new URL(productUrl).pathname)) {
                return { ok: false, why: 'Вместо карточки открыт каталог' };
            }

            const expectedSuffix = model.match(/\/(\d{2})$/)?.[1];
            const observed = [...found, ...canonicalModels]
                .filter(m => philipsBase(m) === philipsBase(model));
            const suffixes = unique(
                observed.map(m => m.match(/\/(\d{2})$/)?.[1]).filter(Boolean)
            );

            if (expectedSuffix && suffixes.length && !suffixes.includes(expectedSuffix)) {
                return { ok: false, why: 'Не совпадает региональная модификация' };
            }

            return {
                ok: true,
                url: productUrl,
                observed,
                regionConfirmed: !expectedSuffix || suffixes.includes(expectedSuffix)
            };
        }

        return {
            ok: true,
            url: canonical || page.url,
            observed: unique([...found, ...canonicalModels]),
            regionConfirmed: true
        };
    }

    /* =========================================================
       10. ХРАНИЛИЩЕ ОФИЦИАЛЬНЫХ ХАРАКТЕРИСТИК
    ========================================================= */

    function createCollector() {
        const fields = [];
        const seen = new Set();

        function add({
            name,
            value,
            group = '',
            code = '',
            values = [],
            unit = '',
            source = 'DOM'
        }) {
            name = clean(name).replace(/:$/, '');
            value = clean(value);
            if (!name || !value || /definable spec only/i.test(value)) return;
            if (name.length > 180 || value.length > 5000) return;
            if (norm(name) === norm(value)) return;

            const field = identifyField(name, code);
            const identity = [field?.id || keyNorm(name), norm(value)].join('|');
            if (seen.has(identity)) return;
            seen.add(identity);

            fields.push({
                id: field?.id || '',
                canonical: field?.title || name,
                type: field?.type || 'text',
                originalName: name,
                value,
                group: clean(group),
                code: clean(code),
                unit: clean(unit),
                values,
                source
            });
        }

        return { fields, add };
    }

    /* =========================================================
       11. ПАРСЕР NEXT.JS FLIGHT (PHILIPS)
    ========================================================= */

    function extractFlightPayloads(doc) {
        const payloads = [];
        const re = /(?:self\.)?__next_f\.push\(\s*\[\s*1\s*,\s*("(?:\\.|[^"\\])*")\s*\]\s*\)/g;

        doc.querySelectorAll('script:not([src])').forEach(script => {
            const content = script.textContent || '';
            if (!content.includes('__next_f')) return;
            re.lastIndex = 0;
            let match;
            while ((match = re.exec(content))) {
                try {
                    const decoded = JSON.parse(match[1]);
                    if (typeof decoded === 'string') payloads.push(decoded);
                } catch (e) {
                    log('[FLIGHT CHUNK ERROR] ' + e);
                }
            }
        });
        return payloads;
    }

    function parseFlightRows(payloads) {
        const rows = new Map();
        const stream = payloads.join('');
        let position = 0;
        let failed = 0;
        const encoder = new TextEncoder();
        const decoder = new TextDecoder();

        while (position < stream.length) {
            const header = /^([0-9a-f]+):/i.exec(stream.slice(position, position + 32));
            if (!header) {
                const next = stream.indexOf('\n', position);
                if (next < 0) break;
                position = next + 1;
                continue;
            }

            const id = header[1].toLowerCase();
            position += header[0].length;

            const special = /^([TAOoUSsLlGgMmV])([0-9a-f]+),/i.exec(
                stream.slice(position, position + 32)
            );
            if (special && special[1] === 'T') {
                const byteLength = parseInt(special[2], 16);
                position += special[0].length;
                if (!Number.isFinite(byteLength) || byteLength > 10000000) {
                    failed++;
                    break;
                }
                let end = position;
                let bytes = 0;
                while (end < stream.length && bytes < byteLength) {
                    const cp = stream.codePointAt(end);
                    const char = String.fromCodePoint(cp);
                    bytes += encoder.encode(char).length;
                    end += char.length;
                }
                if (bytes === byteLength) {
                    rows.set(
                        id,
                        decoder.decode(encoder.encode(stream.slice(position, end)))
                    );
                } else {
                    failed++;
                }
                position = end;
                if (stream[position] === '\n') position++;
                continue;
            }

            const newline = stream.indexOf('\n', position);
            const end = newline < 0 ? stream.length : newline;
            const raw = stream.slice(position, end).replace(/\r$/, '');
            position = end + 1;

            if (!raw) continue;
            try {
                rows.set(id, JSON.parse(raw));
            } catch {
                if (/^[\[{"]/.test(raw)) failed++;
            }
        }

        log(
            '[FLIGHT ROWS] chunks=' + payloads.length +
            ' chars=' + stream.length +
            ' parsed=' + rows.size +
            ' failed=' + failed
        );
        return rows;
    }

    function createFlightResolver(rows) {
        function resolve(value, depth = 0, chain = new Set()) {
            if (depth > 25 || typeof value !== 'string' || !value.startsWith('$')) {
                return value;
            }
            if (value.startsWith('$$')) return value.slice(1);

            const match = /^\$(?:L|@)?([0-9a-f]+)(?::(.+))?$/i.exec(value);
            if (!match) return value;

            const id = match[1].toLowerCase();
            if (!rows.has(id) || chain.has(value)) return value;

            const nextChain = new Set(chain);
            nextChain.add(value);
            let result = rows.get(id);

            if (match[2]) {
                for (const part of match[2].split(':')) {
                    result = resolve(result, depth + 1, nextChain);
                    if (result == null) return undefined;
                    if (part === 'props' && Array.isArray(result) && result[0] === '$') {
                        result = result[3];
                    } else if (typeof result === 'object' && Object.hasOwn(result, part)) {
                        result = result[part];
                    } else {
                        return undefined;
                    }
                }
            }
            return resolve(result, depth + 1, nextChain);
        }

        function array(value) {
            const resolved = resolve(value);
            return Array.isArray(resolved) ? resolved.map(v => resolve(v)) : [];
        }

        function scalar(value) {
            const resolved = resolve(value);
            if (resolved == null || typeof resolved === 'object') return '';
            if (
                typeof resolved === 'string' &&
                /^\$(?:L|@)?[0-9a-f]+(?::.*)?$/i.test(resolved)
            ) {
                return '';
            }
            return clean(resolved);
        }

        return { resolve, array, scalar };
    }

    function findFlightSpecBlocks(rows, resolver) {
        const found = [];
        const seen = new WeakSet();
        let visited = 0;

        function walk(node, depth = 0) {
            if (depth > 40 || visited > 180000 || node == null) return;
            node = resolver.resolve(node);
            if (!node || typeof node !== 'object') return;
            if (seen.has(node)) return;
            seen.add(node);
            visited++;

            if (!Array.isArray(node)) {
                const chapters = resolver.array(node.csChapter);
                if (chapters.length) {
                    let itemCount = 0;
                    for (const chapter of chapters) {
                        if (!chapter) continue;
                        itemCount += resolver.array(chapter.csItem).length;
                    }
                    if (itemCount > 0) found.push({ node, chapters, itemCount });
                }
            }

            for (const value of Object.values(node)) {
                walk(value, depth + 1);
            }
        }

        for (const row of rows.values()) walk(row);
        found.sort((a, b) => b.itemCount - a.itemCount);

        log(
            '[FLIGHT SPEC BLOCKS] found=' + found.length +
            ' visited=' + visited +
            ' sizes=' + found.map(x => x.itemCount).join(',')
        );
        return found;
    }

    function addUnit(value, unit) {
        value = clean(value);
        unit = clean(unit);
        if (!unit || /^(none|null|string|undefined|n\/a)$/i.test(unit)) return value;
        if (norm(value).endsWith(norm(unit))) return value;
        return value + ' ' + unit;
    }

    function parsePhilipsFlight(doc, collector, expectedModel) {
        const payloads = extractFlightPayloads(doc);
        const rows = parseFlightRows(payloads);
        if (!rows.size) {
            log('[FLIGHT] No readable rows');
            return;
        }

        const resolver = createFlightResolver(rows);
        const blocks = findFlightSpecBlocks(rows, resolver);
        if (!blocks.length) {
            log('[FLIGHT] Блоки csChapter не найдены');
            return;
        }

        const signatures = new Map();
        for (const block of blocks) {
            const sample = block.chapters.map(ch =>
                resolver.array(ch?.csItem).map(item => ({
                    name: resolver.scalar(item?.csItemName),
                    values: resolver.array(item?.csValue)
                        .map(v => resolver.scalar(v?.csValueName ?? v))
                }))
            );
            const signature = JSON.stringify(sample);
            if (!signatures.has(signature)) signatures.set(signature, block);
        }

        const distinct = [...signatures.values()];
        let selected = distinct[0];

        if (distinct.length > 1) {
            const explicit = distinct.filter(block => {
                const node = block.node;
                const codes = [
                    node.model,
                    node.productCode,
                    node.productId,
                    node.ctn,
                    node.sku
                ].map(v => resolver.scalar(v));
                return codes.some(v =>
                    modelTokens(v, 'philips').some(m =>
                        compareModelIdentity(expectedModel, m, 'philips')
                    )
                );
            });
            if (explicit.length === 1) {
                selected = explicit[0];
            } else {
                log('[FLIGHT AMBIGUOUS] Найдено несколько разных блоков спецификаций.');
                return;
            }
        }

        let added = 0;
        let unmapped = 0;
        const rawItems = [];

        for (const chapter of selected.chapters) {
            if (!chapter) continue;
            const chapterName = resolver.scalar(chapter.csChapterName);
            const items = resolver.array(chapter.csItem);

            for (const item of items) {
                if (!item || typeof item !== 'object') continue;
                const name = resolver.scalar(item.csItemName);
                const code = resolver.scalar(item.csItemCode);
                const unitObj = resolver.resolve(item.unitOfMeasure);
                const unit = resolver.scalar(unitObj?.unitOfMeasureSymbol);

                const values = resolver.array(item.csValue)
                    .map(v => {
                        if (v && typeof v === 'object') {
                            return {
                                name: resolver.scalar(
                                    v.csValueName ?? v.value ?? v.displayValue
                                ),
                                code: resolver.scalar(v.csValueCode),
                                rank: resolver.scalar(v.csValueRank)
                            };
                        }
                        return { name: resolver.scalar(v), code: '', rank: '' };
                    })
                    .filter(v => v.name);

                let value = values.map(v => addUnit(v.name, unit)).join('; ');
                if (!value) {
                    value = addUnit(
                        resolver.scalar(
                            item.value ?? item.csItemValue ?? item.displayValue
                        ),
                        unit
                    );
                }
                if (!name || !value) continue;

                const before = collector.fields.length;
                collector.add({
                    name,
                    value,
                    group: chapterName,
                    code,
                    values,
                    unit,
                    source: 'Next.js Flight'
                });
                if (collector.fields.length > before) added++;
                if (!identifyField(name, code)) unmapped++;

                rawItems.push({ chapter: chapterName, name, code, unit, values });
            }
        }

        log(
            '[FLIGHT SPEC EXTRACT] chapters=' + selected.chapters.length +
            ' added=' + added +
            ' unmapped=' + unmapped
        );

        for (let i = 0; i < rawItems.length; i += 12) {
            log('[FLIGHT SPEC ITEMS ' + i + '] ' + JSON.stringify(rawItems.slice(i, i + 12)));
        }

        const unknown = rawItems.filter(item => !identifyField(item.name, item.code));
        log(
            '[FLIGHT UNMAPPED] ' +
            unknown.map(item => item.name + ' [' + item.code + ']').join(' | ')
        );
    }

    /* =========================================================
       12. DOM-ПАРСЕРЫ
    ========================================================= */

    function parsePhilipsDOM(doc, collector) {
        doc.querySelectorAll('p[data-testid^="specification-section-item"]').forEach(label => {
            const valueEl = label.nextElementSibling;
            if (!valueEl) return;
            const group = label.closest('[data-testid^="specification-section-"]');
            collector.add({
                name: textOf(label),
                value: textOf(valueEl, true),
                group: textOf(group?.querySelector('h2,h3,h4')),
                source: 'Philips DOM'
            });
        });

        doc.querySelectorAll(
            '[data-testid^="specification-section-"],[class*="technical-spec"]'
        ).forEach(section => {
            section.querySelectorAll('dt').forEach(dt => {
                const dd = dt.nextElementSibling;
                if (!dd || dd.tagName !== 'DD') return;
                collector.add({
                    name: textOf(dt),
                    value: textOf(dd, true),
                    source: 'Philips DL'
                });
            });
            section.querySelectorAll('tr').forEach(tr => {
                const cells = [...tr.querySelectorAll('th,td')];
                if (cells.length < 2) return;
                collector.add({
                    name: textOf(cells[0]),
                    value: cells.slice(1).map(c => textOf(c, true)).filter(Boolean).join('; '),
                    source: 'Philips table'
                });
            });
        });

        doc.querySelectorAll('table tr').forEach(tr => {
            const cells = [...tr.querySelectorAll('th,td')];
            if (cells.length < 2) return;
            const name = textOf(cells[0]);
            if (!identifyField(name)) return;
            collector.add({
                name,
                value: cells.slice(1).map(c => textOf(c, true)).join('; '),
                source: 'Philips table fallback'
            });
        });

        doc.querySelectorAll('dt').forEach(dt => {
            const dd = dt.nextElementSibling;
            if (!dd || dd.tagName !== 'DD') return;
            const name = textOf(dt);
            if (!identifyField(name)) return;
            collector.add({
                name,
                value: textOf(dd, true),
                source: 'Philips DL fallback'
            });
        });
    }

    function parseSamsungDOM(doc, collector) {
        // В Business параметры идут списком, в том числе без разметки таблицы.
        const labels = ['Диагональ','Тип матрицы','Разрешение','Яркость (среднее значение)',
            'Контрастность','Угол обзора (Г/В)','Вход HDMI','Версия HDCP','USB','Вход RJ45',
            'WiFi','Bluetooth','Блок питания','Энергопотребление (максимальное значение)',
            'Энергопотребление (в режиме ожидания)','Размеры в упаковке (ШxВxГ)',
            'Вес в упаковке','Настенный кронштейн VESA','Версия ОС','Ширина рамки','Цвет рамки',
            'Материал рамки','Вход DP','Версия DP','Режим работы','Время отклика, мс','Матовость',
            'Шаг пикселей (по горизонтали х по вертикали)','Цветовой охват','Версия HDMI',
            'Вход DVI','Вход тюнера','Вход ИК приемника','Вход HDBaseT','Аудиовход','Аудиовыход',
            'Видеовыход','Вход RS232','Выход RS232','Выход RJ45','Температура','Влажность',
            'Частота развертки по горизонтали','Частота развертки по вертикали','Частота синхронизации пикселей',
            'Размеры (ШxВxГ)','Вес'];
        if (/\bLH\d{2,3}[A-Z0-9]{4,16}\b/i.test(doc.title + ' ' + textOf(doc.querySelector('h1')))) {
            for (const li of doc.querySelectorAll('li')) {
                if (li.querySelector('li') || li.closest('header,footer,nav,aside') || li.childElementCount > 6) continue;
                const line = clean([...li.childNodes].map(n => n.textContent).join(' '));
                if (line.length > 150) continue;
                const name = labels.find(n => line.startsWith(n + ' ') || line.startsWith(n + ':'));
                if (!name) continue;
                const value = line.slice(name.length).replace(/^[:\s]+/, '');
                if (value.startsWith('(') || !value || (name === 'USB' && !/^\d{1,2}$/.test(value))) continue;
                collector.add({name, value, source:'Samsung Business'});
            }
        }
        doc.querySelectorAll('.pdd32-product-spec__content-item').forEach(item => {
            const name = textOf(item.querySelector('.pdd32-product-spec__content-item-title'));
            const value = [...item.querySelectorAll('.pdd32-product-spec__content-item-desc')]
                .map(el => textOf(el, true))
                .filter(Boolean)
                .join('; ');
            collector.add({ name, value, source: 'Samsung DOM' });
        });
        doc.querySelectorAll('li[class*="pdd43-master-compare__feature-item"]').forEach(item => {
            collector.add({
                name: textOf(item.querySelector('[class*="feature-title-text"]')),
                value: textOf(item.querySelector('[class*="feature-value"]'), true),
                source: 'Samsung DOM'
            });
        });
    }

    function parseLGDOM(doc, collector) {
        doc.querySelectorAll(
            '.tech-spacs dl,.tech-specs dl,[class*="specification"] dl'
        ).forEach(dl => {
            for (const dt of dl.querySelectorAll('dt')) {
                const dd = dt.nextElementSibling;
                if (!dd || dd.tagName !== 'DD') continue;
                collector.add({
                    name: textOf(dt),
                    value: textOf(dd, true),
                    source: 'LG DOM'
                });
            }
        });
    }

    // TCL renders an empty Knockout template. The selected SKU determines
    // both the diagonal and the resource requested by the specifications tab.
    async function readTCLSpecs(page, model, job) {
        const input = page.doc.querySelector('#pageData');
        if (!input) return;
        const selected = JSON.parse(input.value).allproducts?.filter(x => x.selected === true);
        if (selected?.length !== 1) return;
        const {productDataPath:path, productInfo:info} = selected[0];
        const url = new URL(page.url);
        const region = url.pathname.split('/')[1].toUpperCase();
        const matches = value => {
            const sku = clean(value).toUpperCase();
            return [sku, sku.endsWith('-'+region) ? sku.slice(0,-region.length-1) : sku]
                .some(v => normalizeModel('tcl',v) === model);
        };
        if (!info || !matches(info.customerModel)) {
            log('[TCL] Выбран другой вариант модели');
            return false;
        }
        page.tclInfo = info;
        const api = page.doc.querySelector('#product-spec-component[data-api]')?.dataset.api;
        if (!/^\/content\/brandsite\/[\w/:-]+\/product_spec$/.test(api) ||
            !/^\/content\/brandsite-product\/[\w/-]+$/.test(path)) return;
        const endpoint = url.origin + api + '.' + btoa(path) + '.json';
        const response = await gmFetch(endpoint,job,CONFIG.requestTimeout);
        checkJob(job);
        log('[TCL API] ' + model + ' status=' + response.status);
        if (response.status !== 200 || response.url !== endpoint) return;
        const result = JSON.parse(response.text);
        if (result.code !== 200 || !Array.isArray(result.data)) return;
        const pairs = result.data.flatMap(group => Array.isArray(group?.specItems) ? group.specItems : [])
            .filter(x => x && typeof x.name === 'string' && ['number','string'].includes(typeof x.value))
            .map(x => [clean(x.name).normalize('NFKC'),clean(x.value).normalize('NFKC')]);
        const ids = pairs.filter(([k])=>/^(customer model|модель)$/i.test(k));
        if (!ids.length || ids.some(([,v])=>!matches(v))) {
            log('[TCL API] Не подтверждена модель ' + model);
            return;
        }
        page.tclSpecs = new Map(pairs);
        log('[TCL API] Получено полей: ' + pairs.length);
    }

    function parseTCLSpecs(page, collector, model) {
        const info = page.tclInfo;
        if (!info) return;
        const specs = page.tclSpecs || new Map();
        const get = (...names) => names.map(k=>specs.get(k)).find(Boolean) || '';
        const add = (name,value,key) => {
            if (value) collector.add({name,value,source:'TCL · '+(key || name)});
        };
        if (info.specTag === model.match(/^\d+/)?.[0]) add('Диагональ экрана',info.specTag+'"','specTag');
        const title = info.productTitle || '';
        const screen=get('Screen Type','Тип экрана');
        if (screen) add('Тип экрана',screen,'Screen Type');
        if (/Mini[ -]LED/i.test(title)) {
            add('Тип подсветки',/QD[ -]?Mini[ -]?LED/i.test(title)?'QD-Mini LED':'Mini LED','productTitle');
            if(!screen) add('Тип экрана','Mini LED','productTitle');
        } else if (!screen && /\bQLED\b/i.test(title)) add('Тип экрана','QLED','productTitle');
        const map = {
            'Линейка':['Family'], 'Год модели':['Year','Год'], 'Серия':['Series','Серия'],
            'Цветовая гамма':['Color Gamut','Цветовая гамма'], 'Операционная система':['Operation System','Операционная система'],
            'Быстрые настройки':['Quick Settings','Быстрые настройки'], 'Видеочат':['Видео чат','Video Chat'],
            'IMAX Enhanced':['IMAX Enhanced'], 'Wi-Fi':['Wi-Fi'], 'Bluetooth':['BlueTooth','Bluetooth'],
            'Поддержка Miracast':['Miracast (Wireless Display)'], 'Dolby Atmos':['Dolby Atmos'],
            'DTS Premium Sound':['DTS Premuim Sound','DTS Premium Sound'],
            'Регулировка HLG (Hybrid Log Gamma)':['HLG'], 'Anynet Плюс (HDMI-CEC)':['HDMI CEC'],
            'Контрастность':['Contrast Ratio','Контрастность'], 'Соотношение сторон':['Aspect Ratio','Соотношение сторон'],
            'Электронная программа передач (EPG)':['Электронная программа передач (EPG)']
        };
        for (const [name,keys] of Object.entries(map)) add(name,get(...keys),keys.find(k=>specs.has(k)));
        const yes = (...keys) => featureBoolean(get(...keys)) === true;
        const shape = get('Flat/Curved','Плоский/изогнутый');
        add('Плоский / изогнутый',({Flat:'Плоский',Curved:'Изогнутый'})[shape] || shape,'Flat/Curved');
        const panel = get('Panel Type','Тип панели').replace(/ Panel$/i,'');
        if (/^HVA/i.test(panel)) add('Технология панели HVA',panel,'Panel Type');
        add('Разрешение экрана',get('Panel Resolution','Разрешение экрана').replace(/\*/g,' x '),'Panel Resolution');
        const refresh = get('Refresh Rate','Частота обновления');
        add('Частота обновления',refresh.match(/^(\d+\s*(?:Hz|Гц))(?:$|\s*\()/i)?.[1],refresh);
        if (/\bVRR\b/i.test(refresh)) add('Переменная частота обновления','Да',refresh);
        const dlg = get('DLG','DLG (Hz)','DLG Refresh Rate','Dual Line Gate','Технология DLG');
        if (dlg) add('Технология DLG, Гц',dlg,'DLG');
        const dlgInRefresh=refresh.match(/(\d{2,3})\s*(?:Hz|Гц)\s*(?:\(\s*)?(?:DLG|Dual Line Gate)\b|(?:DLG|Dual Line Gate)\s*[:=]?\s*(\d{2,3})\s*(?:Hz|Гц)/i);
        if(dlgInRefresh) add('Технология DLG, Гц',(dlgInRefresh[1]||dlgInRefresh[2])+' Гц',refresh);
        const vrr = get('VRR Range','VRR Refresh Rate','Variable Refresh Rate (Hz)','VRR');
        if (maxRefresh(vrr)!=null) add('Переменная частота обновления, Гц',vrr,'VRR Range');
        const vrrInRefresh=refresh.match(/VRR\s*[:=]?\s*(\d{2,3}(?:\s*[-–—]\s*\d{2,3})?)\s*(?:Hz|Гц)/i) ||
            refresh.match(/(\d{2,3}(?:\s*[-–—]\s*\d{2,3})?)\s*(?:Hz|Гц)\s+VRR\b/i);
        if(vrrInRefresh) add('Переменная частота обновления, Гц',vrrInRefresh[1]+' Гц',refresh);
        if (yes('Game Bar','Gaming Bar')) add('Игровая панель','Да','Game Bar');
        // Game Master is a suite, not proof of a particular Game Bar or Game Optimizer.
        if (get('Game Optimizer')) add('Оптимизация игры',get('Game Optimizer'),'Game Optimizer');
        for (const [label,keys] of [
            ['Процессор',['Picture Processor','Processor','Picture Engine']],
            ['Улучшение динамического изображения',['Motion Processing','MEMC','Motion Clarity']],
            ['Режиссёрский режим',['Filmmaker Mode']],
            ['Цвет подставки',['Stand Color','Stand Colour']],
            ['Угол обзора, °',['Viewing Angle','Viewing Angle (H/V)']],
            ['Передача звука по Bluetooth',['Bluetooth Audio','Bluetooth Audio Playback']],
            ['Класс энергоэффективности SDR',['Energy Efficiency Class (SDR)','Energy Efficiency Class for SDR']],
            ['Датчик освещенности',['Ambient Light Sensor','Light Sensor']]
        ]) add(label,get(...keys),keys.find(k=>specs.has(k)));
        if (yes('Google Assistant Built-in','Google Ассистент')) add('Голосовой помощник','Google Ассистент','Google Assistant');
        if (yes('Dolby Atmos')) add('Кодек','Dolby Atmos','Dolby Atmos');
        const audio = get('Audio Power','Мощность звука');
        if (audio) {
            add('Динамики',audio.replace(/\*/g,'×').replace(/W/gi,' Вт'),'Audio Power');
            const terms = audio.split('+').map(t=>t.trim().match(/^(?:(\d+)\s*[*×x]\s*)?(\d+)\s*(?:Вт|W)$/i));
            if (terms.every(Boolean)) add('Мощность звука',terms.reduce((s,t)=>s+Number(t[1]||1)*Number(t[2]),0)+' Вт',audio);
        }
        const hdr = get('HDR Formats') || [
            /^Dolby Vision/i.test(get('Dolby Vision')) && get('Dolby Vision'),
            yes('HDR 10+','HDR10+') && 'HDR10+', yes('HLG') && 'HLG'
        ].filter(Boolean).join('; ');
        add('Поддержка HDR',hdr.replace(/,\s*/g,'; ').replace(/HDR 10/g,'HDR10'),'HDR');
        const hdmi = get('HDMI Version');
        const arc = yes('HDMI2.1 (eARC&ARC)','HDMI2. 1 (eARC&ARC)','HDMI 2.1 (eARC / ARC)','eARC&ARC');
        const version = hdmi.match(/^HDMI\s*(\d\.\d)(?:\*(\d+))?$/i);
        if (version?.[2]) add('Количество разъемов HDMI',version[2],hdmi);
        if(arc) add('HDMI с каналом возврата звука','eARC/ARC','HDMI2.1 (eARC&ARC)');
        if (version || arc) add('Характеристики HDMI','HDMI '+(version?.[1]||'2.1')+(arc?' (eARC/ARC)':''),'HDMI Version / ARC');
        if (yes('AMD FreeSync Premium Pro')) add('Технология FreeSync AMD','FreeSync Premium Pro','AMD FreeSync Premium Pro');
        const bright = get('Brightness (nits)','System Brightness','Яркость экрана');
        add('Яркость экрана',bright.replace(/nits?\s*\(Peak\)/i,'нит (пиковая)'),'Brightness');
        const vesa = get('VESA Wall-mounting (mm)','VESA Wall-mounting','Крепление VESA (мм)');
        if (/^\d+\s*[*×x]\s*\d+(?:\s*\(mm\))?$/i.test(vesa)) add('Крепление VESA (ШxВ)',vesa.replace(/\(mm\)/i,'').replace('*',' x ')+' мм',vesa);
        for (const [label,keys] of [
            ['Вес с подставкой',['Net Weight With Stand(Kg)','Net Weight with Stand','Масса нетто с подставкой (кг)']],
            ['Вес без подставки',['Net Weight Without Stand(Kg)','Net Weight without Stand','Масса нетто без подставки (кг)']],
            ['Вес в упаковке',['Gross Weight With Packaging (Kg)','Gross Weight With Packaging(Kg)','Gross Weight with Packaging','Масса брутто (кг)']]
        ]) {
            const value = get(...keys);
            const kg = value.match(/^([\d.,]+)\s*(?:kg|\(kg\))?$/i);
            if (kg) add(label,kg[1]+' кг',value);
        }
        for (const [id,key,ru] of [
            ['dims_stand','Set Size with Stand (WxHxD)','Размер с подставкой (мм)'],
            ['dims_no_stand','Set Size without Stand (WxHxD)','Размер без подставки (мм)'],
            ['dims_pack','Package Dimensions (LxWxH)','Размер упаковки (мм)']
        ]) {
            const value = get(key+' (mm)',key+'(mm)',key,ru);
            const m = value.match(/^([\d.,]+)\s*[*×x]\s*([\d.,]+)\s*[*×x]\s*([\d.,]+)(?:\s*\(mm\))?(?:\s*\(with out [^)]+\))?$/i);
            if (!m) continue;
            const parts = m.slice(1);
            // TCL sometimes puts depth second even under WxHxD. Keep the raw order in the source.
            if (id==='dims_pack' || Number(parts[1]) < Number(parts[2])/2) [parts[1],parts[2]]=[parts[2],parts[1]];
            const source = key+' · '+value+' → Ш×В×Г, мм';
            add(FIELD_BY_ID.get(id).title,parts.join(' x ')+' мм',source);
            if (id==='dims_no_stand') ['width','height','depth'].forEach((axis,i)=>
                add(FIELD_BY_ID.get(axis).title,parts[i]+' мм',source+' без подставки'));
        }
    }

    function parseTCLDOM(doc, collector) {
        doc.querySelectorAll('.feature-item,[class*="spec"] [class*="item"]').forEach(item => {
            const name = item.querySelector('.feature-item-name,[class*="name"],dt');
            const value = item.querySelector('.feature-item-value,[class*="value"],dd');
            if (!name || !value) return;
            collector.add({
                name: textOf(name),
                value: textOf(value, true),
                source: 'TCL DOM'
            });
        });
    }

    // Некоторые версии страниц содержат обычные таблицы или пары без фирменных классов.
    function parseTVSpecs(doc, collector, brand) {
        const source = BRANDS[brand].title + ' · характеристики';
        function pair(label, val) {
            if (!label || !val || label === val || label.contains(val) || val.contains(label)) return;
            const name = textOf(label);
            if (!name || name.length > 130 || label.querySelector('a,button,input,li,table') ||
                val.querySelector('input,button,table') || /definable spec only/i.test(val.textContent)) return;
            // Не теряем пары с неизвестной подписью: у магазина она может совпасть дословно.
            if (!identifyField(name) && !label.closest('[class*="spec" i],.tech-spacs') &&
                !label.matches('dt,th')) return;
            if (!identifyField(name) && (val.nextElementSibling || label.parentElement.childElementCount > 2) && !label.matches('dt,th')) return;
            const value = textOf(val, true);
            if (value.length < 450) collector.add({name, value, source});
        }
        const excluded = 'nav,header,footer,aside,[class*="related"],[class*="recommend"],[class*="compare-card"]';
        for (const el of doc.querySelectorAll('dt,tr')) {
            if (el.closest(excluded)) continue;
            if (el.tagName === 'DT') {
                const dd = el.nextElementSibling;
                if (dd?.tagName === 'DD') pair(el, dd);
            } else if (el.cells.length === 2) pair(...el.cells);
        }
        // LG использует также пару соседних блоков без dt и dd.
        for (const label of doc.querySelectorAll('[class*="spec" i] :is(strong,b,p,span,div)')) {
            if (label.childElementCount || !label.nextElementSibling || label.closest(excluded)) continue;
            if (label.parentElement.childElementCount === 2) pair(label, label.nextElementSibling);
        }
        const rowSelectors = [
            '[class*="spec" i] li', '[class*="spec" i] [class*="row"]',
            '[class*="spec" i] [class*="item"]', '[class*="spec" i] [class*="list"]',
            '[class*="spec" i] [class*="detail"]', '.c-product-spec__item',
            '.c-specification__item', '.cmp-text', '.tech-spacs li'
        ];
        for (const el of doc.querySelectorAll(rowSelectors.join(','))) {
            if (el.closest(excluded) || el.childElementCount > 8 || el.querySelector('li,dt,tr')) continue;
            if (el.childElementCount === 2 && !el.querySelector('li,dt,tr')) pair(...el.children);
            pair(el.querySelector('[class*="title"],[class*="label"],[class*="name"],strong'),
                 el.querySelector('[class*="value"],[class*="desc"],[class*="content-text"]'));
        }
    }

    // На некоторых страницах TCL таблица догружается после открытия страницы.
    // Берём только явно названные функции, без вывода об отсутствии остальных.
    function parseTCLHeadings(doc, collector, info) {
        const add = (id, value) => {
            if (!value || collector.fields.some(f => f.id === id)) return;
            collector.add({ name: FIELD_BY_ID.get(id).title, value, source: 'TCL · описание функций' });
        };
        for (const el of doc.querySelectorAll('h1,h2,h3,h4,h5')) {
            if (el.closest('nav,footer,aside,[class*="recommend"],[class*="related"]')) continue;
            const t = textOf(el).replace(/[™®*]/g,'').trim();
            if (!info && el.tagName === 'H1' && /^TCL .*\bMini[ -]LED TV$/i.test(t)) add('backlight','Mini LED');
            const peak = t.match(/^Up to HDR\s+(\d+)\s*nits$/i);
            if (peak) add('brightness',peak[1]+' нит (пиковая)');
            if (/^DTS Virtual[: ]\s*X$/i.test(t)) add('dts_virtual',t);
            if (/^Dolby Vision(?: IQ)?$/i.test(t)) add('hdr',t);
            if (/^Dolby Atmos$/i.test(t)) {
                add('audio_codec', 'Dolby Atmos');
            }
            if (/^Высокая яркость HDR$/i.test(t)) add('brightness', t);
            if (/^Технологии DTS Virtual:X и DTS-HD$/i.test(t)) add('dts_virtual','DTS Virtual:X');
            if (/^Экран HVA$/i.test(t)) add('hva_matrix', 'HVA');
            if (/^\d+ VRR Game Accelerator/i.test(t)) add('vrr','Да');
            if (/^HDMI 2\.1$/i.test(t)) add('hdmi_features', t);
            if (/^(Google TV|Android TV)$/i.test(t)) add('os', t);
            if (/^AMD FreeSync( Premium( Pro)?)?$/i.test(t)) add('freesync', t);
            if (/^(Игровая панель|Game ?Bar)$/i.test(t)) add('gamebar', 'Да');
            add('refresh', t.match(/(?:^|\/\s*)(\d+\s*Hz)\s+Native Refresh Rate$/i)?.[1]);
            add('hva_matrix', t.match(/^(HVA(?: Pro)?) Panel$/i)?.[1]);
            add('picture_processor', t.match(/^(TSR AiPQ) Processor$/i)?.[1]);
            add('audio', t.match(/^(ONKYO [0-9.]+ Hi-Fi System)$/i)?.[1]);
            add('refresh', t.match(/^(?:Собственная частота обновления|Native Refresh Rate)\s*:?\s*(\d+\s*(?:Гц|Hz))$/i)?.[1]);
            add('picture_processor', t.match(/^(?:Процессор )?(AiPQ(?: [a-z0-9.]+){0,3})(?: Processor)?$/i)?.[1]);
        }
        for (const el of doc.querySelectorAll('p,blockquote,li,div')) {
            if (el.childElementCount > 3 || el.textContent.length > 700 ||
                el.closest('nav,footer,aside,[class*="related"],[class*="recommend"]')) continue;
            const t = clean(el.textContent);
            const contrast = t.match(/собственную контрастность\s+(\d+\s*:\s*1)\b/i);
            if (contrast) add('contrast',contrast[1]);
            const formats = t.match(/поддерживает (?:почти все )?форматы HDR, включая ([^.]{3,110})/i);
            if (formats) {
                const list = formats[1].split(/,\s*/).filter(x=>/^(Dolby Vision|HDR10\+?|HLG)$/i.test(x));
                if (list.length) add('hdr',list.join('; '));
            }
            if (/Google TV is the name of this device.s software experience/i.test(t)) add('os','Google TV');
            if (/^(?:Google Cast\s*\|\s*AirPlay 2\s*\|\s*Chromecast\s*\|\s*HDMI)$/i.test(t)) {
                add('google_cast','Да');
                add('airplay_tv','Да');
            }
        }
    }

    function parseAdditionalProperties(doc, collector, brand, model) {
        for (const product of productJsonLd(doc)) {
            const identity = [product.name, product.sku, product.model, product.mpn].join(' ');
            const models = modelTokens(identity, brand);
            if (!models.some(m => compareModelIdentity(model, m, brand))) continue;

            const props = Array.isArray(product.additionalProperty)
                ? product.additionalProperty
                : [];
            for (const prop of props) {
                if (!prop?.name || prop.value == null || typeof prop.value === 'object') continue;
                collector.add({
                    name: prop.name,
                    value: addUnit(String(prop.value), prop.unitText || ''),
                    source: 'JSON-LD'
                });
            }
        }
    }

    function enrichTVFields(fields, brand, model) {
        const extra = [];
        const get = name => fields.find(f => keyNorm(f.originalName) === keyNorm(name));
        const add = (name, value, sources) => {
            const def = identifyField(name);
            if (!value || fields.concat(extra).some(f => def ? f.id === def.id : keyNorm(f.originalName) === keyNorm(name))) return;
            extra.push({id:def?.id || '', canonical:def?.title || name, originalName:name,
                type:def?.type || 'text', value, code:'', source:brand.toUpperCase() + ' · ' + sources.join(' / ')});
        };
        if (brand === 'samsung' && /^LH/i.test(model)) {
            for (const [key,id] of [['Размеры (ШxВxГ)','dims_no_stand'],['Вес','weight']]) {
                const f = get(key), def = FIELD_BY_ID.get(id);
                if (f && !f.id) Object.assign(f,{id,type:def.type,canonical:def.title});
            }
        }
        for(const f of fields.filter(x=>/^(?:game optimizer \(game dashboard\)|game dashboard & optimizer)$/i.test(clean(x.originalName)))) {
            if(featureBoolean(f.value)===true) add('Игровая панель','Да',[f.originalName]);
        }
        // Accessibility is often one explicit list; never interpret absence as 'нет'.
        for (const f of fields.filter(x=>x.id==='accessibility_vision')) {
            const entries=splitOfficialList(f.value).map(keyNorm);
            for (const [label,aliases] of [
                ['Высокий контраст',['High Contrast','Высокий контраст']],
                ['Оттенки серого',['Grayscale','Greyscale','Оттенки серого','Черно-белый режим','Черно-белый']],
                ['Инверсия цветов',['Color Inversion','Colour Inversion','Invert Colors','Инверсия цвета','Инверсия цветов']]
            ]) if(aliases.some(alias=>entries.includes(keyNorm(alias)))) add(label,'Да',[f.originalName+' — '+f.value]);
        }
        for(const f of fields.filter(x=>x.id==='eco')) {
            if(splitOfficialList(f.value).some(v=>/^(?:light sensor|ambient light sensor|датчик освещенности|датчик света)$/i.test(keyNorm(v)))) add('Датчик освещенности','Да',[f.originalName+' — '+f.value]);
        }
        for(const f of fields.filter(x=>x.id==='stand_type')) {
            const color=clean(f.value).match(/^(black|silver|white|grey|gray|черный|чёрный|белый|серебристый|серый)(?:\s|$)/i);
            if(color) add('Цвет подставки',color[1],[f.originalName+' — '+f.value]);
        }
        // Separate axes derived only from explicitly without-stand dimensions.
        for (const dim of fields.filter(x=>x.id==='dims_no_stand')) {
            let value=dim.value;
            if (/^(?:samsung|lg)$/.test(brand) && /^[\d.,\sхx×]+$/i.test(value) && nums(value).length===3 && firstNum(value)>=300)
                value+=' мм'; // these official WxHxD tables are in millimetres
            const parts=dimensions(value);
            if(parts) ['width','height','depth'].forEach((id,i)=>add(FIELD_BY_ID.get(id).title,parts[i]+' мм',[dim.originalName+' — '+dim.value]));
        }
        // A labelled VRR field with a numeric value is distinct from a yes/no flag.
        for(const f of fields.filter(x=>x.id==='vrr')) if(maxRefresh(f.value)!=null)
            add('Переменная частота обновления, Гц',f.value,[f.originalName]);
        if (brand !== 'lg') return fields.concat(extra);
        const yes = key => featureBoolean(get(key)?.value) === true;
        const combine = (name, pairs) => {
            const present = pairs.filter(([key]) => yes(key));
            add(name,present.map(x=>x[1]).join('; '),present.map(x=>x[0]));
        };
        combine('Поддержка HDR',[['HDR_HLG (Hybrid Log Gamma)','HLG'],['HDR_HDR 10 Pro','HDR10 Pro']]);
        combine('Дополнительно',[['Kulaklık Çıkışı','Выход для наушников'],['Dijital Ses Çıkışı (Optik)','Оптический выход']]);
        if (/^EVET\s*\(CI\+\s*1[.,]4\b/i.test(get('CI Slot')?.value))
            add('Разъем для карточки CI+(1.4)','Есть',['CI Slot']);
        
        return fields.concat(extra);
    }

    function extractOfficialFields(page, brand, model) {
        const collector = createCollector();

        if (brand === 'philips') {
            try {
                parsePhilipsFlight(page.doc, collector, model);
            } catch (e) {
                log('[FLIGHT ERROR] ' + String(e.stack || e));
            }
            parsePhilipsDOM(page.doc, collector);
        } else if (brand === 'samsung') {
            parseSamsungDOM(page.doc, collector);
        } else if (brand === 'lg') {
            parseLGDOM(page.doc, collector);
        } else if (brand === 'tcl') {
            parseTCLSpecs(page, collector, model);
            parseTCLDOM(page.doc, collector);
        }

        parseAdditionalProperties(page.doc, collector, brand, model);
        if (brand !== 'philips') parseTVSpecs(page.doc, collector, brand);
        if (brand === 'tcl') parseTCLHeadings(page.doc, collector, page.tclInfo);

        if (brand==='philips') {
            const title=clean(page.doc.querySelector('h1')?.textContent||page.doc.title);
            const modelTitle=clean(page.doc.title);
            if(/QD[ -]?Mini[ -]?LED/i.test(title+' '+modelTitle)) {
                if(!collector.fields.some(f=>f.id==='panel')) collector.add({name:'Тип экрана',value:'QD-Mini LED',source:'Philips · название товара '+modelTitle});
                if(!collector.fields.some(f=>f.id==='backlight')) collector.add({name:'Тип подсветки',value:'Mini LED',source:'Philips · название товара '+modelTitle});
            } else if(/\bOLED\b/i.test(title+' '+modelTitle)&&!collector.fields.some(f=>f.id==='panel')) collector.add({name:'Тип экрана',value:'OLED',source:'Philips · название товара '+modelTitle});
        }
        const fields = enrichTVFields(collector.fields, brand, model);
        // Exact explicit VRR statement from the verified model page, not native/DLG input rates.
        const candidates=[];
        const sections = page.doc.querySelectorAll('main p,main h2,main h3,main h4,[data-testid="product-description"] p,.feature-benefit__desc');
        for (const el of sections) {
            if(el.closest('header,footer,aside,nav,[class*="related" i],[class*="recommend" i]')) continue;
            const value=textOf(el); if(value.length>500 || /not support|no vrr|не поддерж|without vrr/i.test(value)) continue;
            const matches=[...value.matchAll(/(\d{2,3})\s*(?:Hz|Гц)\s+VRR\b|VRR[- ]?(?:games?|играх)?[^.]{0,70}?(?:up to|до)\s*(\d{2,3})\s*(?:Hz|Гц)|VRR\s+(?:to deliver|обеспечивает)[^.]{0,180}?(?:4K[^.]{0,20}?(?:\d{2,3})\s*(?:Hz|Гц))[^.]{0,40}?1080p[^.]{0,15}?(\d{2,3})\s*(?:Hz|Гц)/gi)];
            for(const m of matches) {const num=Number(m[1]||m[2]||m[3]);if(num>=24&&num<=1000)candidates.push({num,value});}
        }
        if(!fields.some(f=>f.id==='vrr_range') && candidates.length) {
            const top=candidates.sort((a,b)=>b.num-a.num)[0];
            const def=FIELD_BY_ID.get('vrr_range');
            fields.push({id:def.id,canonical:def.title,originalName:def.title,type:def.type,value:top.num+' Гц',code:'',source:brand.toUpperCase()+' · описание модели: '+top.value});
        }
        const recognized = fields.filter(f => f.id);

        log(
            '[PARSE FINAL] total=' + fields.length +
            ' recognized=' + recognized.length +
            ' unknown=' + (fields.length - recognized.length)
        );
        log('[PARSE NAMES] ' + fields.map(f => f.originalName).join(' | '));
        return fields;
    }

    /* =========================================================
       13. ПОИСК ОФИЦИАЛЬНЫХ КАРТОЧЕК И ВТОРОГО ИСТОЧНИКА
    ========================================================= */

    function philipsSlugs(model) {
        const m = normalizeModel('philips', model);
        const base = philipsBase(m);
        if (/\/\d{2}$/.test(m)) return [m.replace('/', '_')];
        return [base + '_12', base];
    }

    function philipsCandidates(model) {
        const list = [];
        const base = philipsBase(model);
        const region = model.match(/\/(\d{2})$/)?.[1];

        // EU card for this exact variant explicitly includes separate SDR and HDR classes.
        if (base === '65MLED920' && (!region || region === '12')) {
            list.push('https://acc.philips.ie/c-p/65MLED920_12/qd-miniled-4k-ambilight-tv');
        }

        if (base === '75MLED810' && (!region || region === '12')) {
            list.push(
                'https://www.philips.bg/c-p/75MLED810_12/qd-miniled-4k-tv',
                'https://acc.philips.ua/ru/c-p/75MLED810_12/qd-miniled-4k-tv',
                'https://acc.philips.ie/c-p/75MLED810_12/qd-miniled-4k-tv',
                'https://www.philips.ie/c-p/75MLED810_12/qd-miniled-4k-tv',
                'https://www.philips.co.uk/c-p/75MLED810_12/-'
            );
        }
        if (base === '55OLED910' && (!region || region === '12')) {
            list.push(
                'https://www.philips.co.uk/c-p/55OLED910_12/oled-4k-ambilight-tv'
            );
        }

        for (const slug of philipsSlugs(model)) {
            list.push(
                `https://www.philips.co.uk/c-p/${slug}/`,
                `https://www.philips.bg/c-p/${slug}/`,
                `https://www.philips.ie/c-p/${slug}/`,
                `https://www.philips.com/c-p/${slug}/`,
                `https://www.philips.ua/ru/c-p/${slug}/`
            );
        }
        return unique(list);
    }

    function otherCandidates(brand, model) {
        const m = model.toLowerCase();
        if (brand === 'lg') {
            const hotel = /^\d{2,3}[a-z]{2}\d{3,4}h[a-z0-9]*$/.test(m);
            return [
                ...(hotel ? [
                    `https://www.lg.com/ru/business/hotel-tv/lg-${m}`,
                    `https://www.lg.com/za/business/commercial-display/commercial-tv/hotel-tv/${m}/`,
                    `https://www.lg.com/tr/business/ticari-ekranlar/ticari-tv/otel-tv/${m}/`
                ] : []),
                `https://www.lg.com/ru/televisions/lg-${m}`,
                `https://www.lg.com/ru/televisions/lg-${m}-aru`,
                `https://www.lg.com/ru/tvs/lg-${m}`,
                `https://www.lg.com/ru/business/hotel-tv/lg-${m}`
            ];
        }
        if (brand === 'tcl') {
            const slug = m.replace(/ /g, '-');
            const eu = 'https://www.tcl.com/eu/en/tvs/' + slug;
            const rm = /^\d{2,3}rm/.test(slug);
            return [
                ...(rm ? [eu] : []),
                `https://www.tcl.com/ru/ru/tvs/${slug}`,
                `https://www.tcl.com/ru/ru/tvs/${slug.replace(/-/g,'')}`,
                `https://www.tcl.com/uk/en/tvs/${slug}`,
                `https://www.tcl.com/global/en/tvs/${slug}`,
                ...(rm ? [] : [eu])
            ];
        }
        if (brand === 'samsung') {
            // Профессиональные панели Samsung продаются в разделе Business.
            if (m.startsWith('lh')) {
                const qm = m.match(/^lh(\d{2,3})(q[bmh][a-z])/);
                const be = m.match(/^lh(\d{2,3})(be[a-z])([a-z])/);
                const urls = [];
                for (const country of ['ru', 'kz_ru']) {
                    const root = 'https://www.samsung.com/' + country + '/business/';
                    const signage = root + 'smart-signage/uhd-4k-signage/';
                    if (qm) urls.push(signage + 'crystal-uhd-signage-' + qm[2] + '-' + m + '/');
                    if (be) {
                        const family = 'business-tv-' + be[2] + '-' + be[3];
                        urls.push(signage + family + '-' + m + '/',
                            root + 'commercial-tvs/business-tv/' + family + '-' + be[1] + '-inch-4k-uhd-' + m + '/');
                    }
                }
                return urls;
            }
            const parts = m.match(/^(qe|ue|gu|tq|gq|ua|ls|qn)(\d{2,3})(.+)$/);
            if (!parts) return [];
            const size = parts[2];
            const tail = parts[3];
            const base = 'https://www.samsung.com/ru/';
            const urls = [];
            function add(category, series, feature = '') {
                urls.push(base + category + '/' + series + '-' + size + '-inch-' +
                    (feature ? feature + '-' : '') + m + '/');
            }
            const frame = tail.match(/^ls03[a-z]/)?.[0];
            if (frame) {
                // У новых The Frame (например, LS03HA) в официальном URL
                // используется полная серия без диагонали перед ней и без описания.
                const fullFrame = tail.match(/^ls03[a-z][a-z](?=u|t|f|x)/)?.[0];
                if (fullFrame) add('lifestyle-tvs/the-frame', fullFrame);
                add('lifestyle-tvs/the-frame', size + frame, 'the-frame-qled-smart-tv-black');
                add('lifestyle-tvs/the-frame', frame);
            }
            const series = tail.match(/^(?:qn\d{2,3}[a-z]|[qs]\d{1,2}[a-z]|[a-z]{1,2}\d{4}f?)/)?.[0];
            if (series) {
                if (/^h\d/.test(series)) add('tvs/hd-tv', series.replace(/f$/, ''));
                const neo = /^qn/.test(series);
                const uhd = !/^[qs]/.test(series);
                const category = uhd ? 'uhd-4k-tv' : /^s/.test(series) ? 'oled-tv' : 'qled-tv';
                const panel = uhd ? 'crystal-uhd' : neo ? 'neo-qled' : category.replace('-tv','');
                const res = /^qn\d{3}/.test(series) ? '8k' : '4k';
                const families = unique([series, series.replace(/^([a-z]+\d)\d{3}$/, (_, prefix) => prefix + '000')]);
                for (const family of families) {
                    const prefix = panel + '-' + res;
                    const variants = [prefix, prefix + '-tizen-os'];
                    if (neo) variants.unshift(prefix + '-mini-led');
                    for (const v of variants) add('tvs/' + category, family, v + '-smart-tv');
                    add('tvs/' + category, family);
                }
            }
            return urls;
        }
        return [];
    }

    function searchUrls(brand, model) {
        const q = encodeURIComponent(model);
        if (brand === 'philips') {
            return [
                `https://www.philips.co.uk/c-w/search?q=${q}`,
                `https://www.philips.co.uk/search?q=${q}`,
                `https://www.philips.bg/c-w/search?q=${q}`
            ];
        }
        if (brand === 'samsung') return [`https://www.samsung.com/ru/search/?searchvalue=${q}`];
        if (brand === 'lg') return [`https://www.lg.com/ru/search?search=${q}`];
        if (brand === 'tcl') return [`https://www.tcl.com/ru/ru/search?query=${q}`];
        return [];
    }

    function extractProductLinks(page, brand, model) {
        const result = new Set();
        for (const a of page.doc.querySelectorAll('a[href]')) {
            const href = resolveUrl(a.getAttribute('href'), page.url);
            if (!isOfficialUrl(href, brand)) continue;
            const pathname = new URL(href).pathname;
            if (brand === 'philips' && !/\/c-p\//i.test(pathname)) continue;
            if (brand !== 'philips' && /\/(?:support|search|compare)\//i.test(pathname)) continue;
            const models = modelTokens(safeDecode(pathname) + ' ' + textOf(a), brand);
            if (models.some(m => compareModelIdentity(model, m, brand))) {
                result.add(href);
            }
        }
        return [...result];
    }

    function refreshFieldDefs(fields) {
        return (fields || []).map(field => {
            const def = identifyField(field.originalName, field.code);
            return {
                ...field,
                id: def?.id || field.id || '',
                canonical: def?.title || field.canonical || field.originalName,
                type: def?.type || field.type || 'text'
            };
        });
    }

    async function loadSecondaryPhilips(primary, model, job, step) {
        if (!primary?.ok || job.stopped) return primary;

        const secondaryKey = 'off:secondary:' + model + ':' + primary.url;
        const cached = cacheGet(secondaryKey);
        if (cached?.fields?.length) {
            primary.secondary = {
                ...cached,
                fields: refreshFieldDefs(cached.fields)
            };
            log('[SECONDARY CACHE] ' + cached.url);
            return primary;
        }

        if (Date.now() - job.started > CONFIG.overallTimeout - 25000) {
            log('[SECONDARY] Пропущено из-за лимита времени');
            return primary;
        }

        const mainHost = normalizeHost(new URL(primary.url).hostname);
        const expectedRegion = model.match(/\/(\d{2})$/)?.[1];
        const primaryRegions = unique([
            ...(primary.observed || []).map(m => m.match(/\/(\d{2})$/)?.[1]),
            safeDecode(primary.url).match(/_(\d{2})(?:\/|$)/)?.[1]
        ].filter(Boolean));

        const candidates = philipsCandidates(model).filter(url => {
            try {
                const host = normalizeHost(new URL(url).hostname);
                return host !== mainHost && url !== primary.url;
            } catch {
                return false;
            }
        });

        const started = Date.now();
        for (const url of candidates.slice(0, 2)) {
            if (job.stopped) break;
            if (Date.now() - started > 19000) break;
            if (Date.now() - job.started > CONFIG.overallTimeout - 19000) break;

            try {
                step?.('Уточняю характеристики на втором официальном сайте Philips…');
                const page = await getOfficialPage(url, 'philips', job, false);
                if (!page) continue;

                const verified = verifyModel(page, 'philips', model);
                if (!verified.ok) continue;

                const secondaryHost = normalizeHost(new URL(verified.url).hostname);
                if (secondaryHost === mainHost || verified.url === primary.url) continue;

                const secondaryRegions = unique([
                    ...(verified.observed || []).map(m => m.match(/\/(\d{2})$/)?.[1]),
                    safeDecode(verified.url).match(/_(\d{2})(?:\/|$)/)?.[1]
                ].filter(Boolean));

                const region = expectedRegion ||
                    (primaryRegions.length === 1 ? primaryRegions[0] : '');

                if (
                    !region ||
                    !primaryRegions.includes(region) ||
                    !secondaryRegions.includes(region)
                ) {
                    log('[SECONDARY REJECT] Региональная версия не подтверждена');
                    continue;
                }

                const fields = extractOfficialFields(page, 'philips', model);
                if (fields.filter(f => f.id).length < 4) continue;

                primary.secondary = {
                    url: verified.url,
                    fields,
                    region,
                    source: page.source
                };
                cacheSet(secondaryKey, primary.secondary);
                log('[SECONDARY FOUND] ' + verified.url + ' fields=' + fields.length);
                break;
            } catch (e) {
                log('[SECONDARY ERROR] ' + String(e.message || e));
            }
        }
        return primary;
    }

    async function loadOfficial(brand, model, manualUrl, job, step) {
        if (!brand || !BRANDS[brand]) {
            return { ok: false, why: 'Бренд не определён' };
        }
        if (!model) {
            return { ok: false, why: 'Модель не определена' };
        }

        const key = 'off:' + brand + ':' + model + ':' + (manualUrl || 'auto');
        const cached = cacheGet(key);

        if (
            cached?.ok &&
            isOfficialUrl(cached.url, brand) &&
            cached.model === model &&
            Array.isArray(cached.fields) &&
            cached.fields.length
        ) {
            log('[CACHE HIT] model=' + model + ' fields=' + cached.fields.length);
            const result = {
                ...cached,
                fields: refreshFieldDefs(cached.fields),
                cacheHit: true
            };
            return brand === 'philips'
                ? loadSecondaryPhilips(result, model, job, step)
                : result;
        }

        if (manualUrl && !isOfficialUrl(manualUrl, brand)) {
            return { ok: false, why: 'Ссылка не относится к официальному сайту бренда' };
        }

        const cachedUrl = cacheGet('url:' + brand + ':' + model);
        const candidates = manualUrl
            ? [manualUrl]
            : unique([
                ...(cachedUrl && isOfficialUrl(cachedUrl, brand) ? [cachedUrl] : []),
                ...(brand === 'philips'
                    ? philipsCandidates(model)
                    : otherCandidates(brand, model))
            ]).slice(0, CONFIG.maxCandidates);

        let lastReason = 'Карточка не найдена';
        let incomplete = null;
        let best = null;
        const tried = new Set();

        async function tryUrl(url, reader = false) {
            checkJob(job);
            const identity = url + ':' + reader;
            if (tried.has(identity)) return null;
            tried.add(identity);

            step?.(
                (reader ? 'Reader: ' : 'Проверяю: ') +
                url.replace(/^https:\/\//, '').slice(0, 95)
            );

            const page = await getOfficialPage(url, brand, job, reader);
            if (!page) {
                lastReason = 'Официальная страница не загрузилась';
                return null;
            }

            const verified = verifyModel(page, brand, model);
            if (!verified.ok) {
                lastReason = verified.why;
                log('[MODEL REJECT] ' + verified.why);
                return null;
            }

            if (brand === 'tcl' && !reader) {
                try {
                    if (await readTCLSpecs(page,model,job) === false) {
                        lastReason = 'TCL выбрал другую модель';
                        return null;
                    }
                } catch (e) {
                    checkJob(job);
                    log('[TCL API] ' + e.message + ' · проверяю HTML');
                }
            }
            let fields;
            try {
                fields = extractOfficialFields(page, brand, model);
            } catch (e) {
                lastReason = 'Ошибка чтения характеристик: ' + e.message;
                log(lastReason);
                return null;
            }
            const recognized = fields.filter(f => f.id).length;
            const technical = brand === 'philips' ? recognized :
                new Set(fields.map(f => f.id).filter(Boolean)).size;
            const min = brand === 'philips'
                ? CONFIG.minPhilipsFields
                : CONFIG.minOtherFields;

            if (technical < min) {
                lastReason = 'Недостаточно распознанных характеристик: ' + technical;
                if (!incomplete || incomplete.count < technical) incomplete = {url:verified.url, count:technical};
                return null;
            }

            return {
                ok: true,
                brand,
                model,
                url: verified.url,
                incompleteTCL: brand === 'tcl' && !page.tclSpecs?.size && !!page.doc.querySelector('#product-spec-component[data-api]'),
                source: page.source,
                fields,
                recognized,
                regionConfirmed: verified.regionConfirmed,
                observed: verified.observed,
                cacheHit: false,
                loadedAt: new Date().toISOString()
            };
        }

        function accept(result) {
            if (!result) return;
            if (!best || result.recognized > best.recognized) best = result;
        }

        for (const url of candidates) {
            checkJob(job);
            const result = await tryUrl(url);
            accept(result);
            if (result && (result.recognized >= 20 || brand !== 'philips')) break;
            if (manualUrl && result) break;
        }

        if (!best && !manualUrl) {
            for (const url of searchUrls(brand, model)) {
                checkJob(job);
                step?.('Официальный поиск: ' + model);
                const page = await getOfficialPage(url, brand, job);
                if (!page) continue;

                const links = extractProductLinks(page, brand, model);
                log('[SEARCH RESULTS] ' + links.length + ' links');
                for (const link of links.slice(0, 5)) {
                    accept(await tryUrl(link));
                    if (best) break;
                }
                if (best) break;
            }
        }

        if (useReader && (!best || best.recognized < 12)) {
            const readerCandidates = best ? [best.url] : candidates.slice(0, 2);
            for (const url of readerCandidates) {
                checkJob(job);
                accept(await tryUrl(url, true));
                if (best?.recognized >= 20) break;
            }
        }

        if (!best && incomplete && brand !== 'philips') {
            return {ok:false, brand, model, reference:incomplete.url,
                why:'Карточка найдена, но распознано полей: ' + incomplete.count + '. Полная сверка недоступна.'};
        }
        if (!best && !manualUrl && brand === 'samsung' && /^LH/.test(model)) {
            const locale = model.includes('BEDH') ? 'kz_ru' : 'ru';
            const url = 'https://www.samsung.com/' + locale + '/support/model/' + model + '/';
            const support = await getOfficialPage(url, brand, job);
            if (support && modelTokens([support.title, textOf(support.doc.querySelector('h1'))].join(' '),brand).includes(model)) {
                log('[SUPPORT ONLY] ' + model + ' ' + support.url);
                return {ok:false, brand, model, reference:support.url,
                    why:'Samsung подтверждает модель в разделе поддержки. Таблицу характеристик для этой модификации получить не удалось.'};
            }
        }
        if (!best) {
            return {
                ok: false,
                brand,
                model,
                url: manualUrl || '',
                why: lastReason + '. Попробуйте указать точную официальную ссылку вручную.'
            };
        }

        checkJob(job);
        if (!best.incompleteTCL) cacheSet(key, best);
        cacheSet('url:' + brand + ':' + model, best.url);

        log(
            '[LOAD RESULT] fields=' + best.fields.length +
            ' recognized=' + best.recognized +
            ' source=' + best.source +
            ' url=' + best.url
        );

        return brand === 'philips'
            ? loadSecondaryPhilips(best, model, job, step)
            : best;
    }

    /* =========================================================
       14. НОРМАЛИЗАЦИЯ ЗНАЧЕНИЙ И СЕМАНТИЧЕСКИЕ СИНОНИМЫ
    ========================================================= */

    function featureBoolean(value) {
        const n = norm(value);
        if (/^evet$/.test(n)) return true;
        if (/^(hayır|hayir|yok)$/.test(n)) return false;
        if (
            /^(да|есть|yes|true|так|поддерживается|поддерживает|включено|встроен|встроена|встроено|имеется|присутствует|в наличии|доступно|доступен|предусмотрено|available|supported|included|\+|●)$/.test(n)
        ) {
            return true;
        }
        if (
            /^(нет|no|false|не|ні|не поддерживается|отсутствует|отсутствуют|не имеется|не предусмотрено|недоступно|not supported|not available)$/.test(n)
        ) {
            return false;
        }
        return null;
    }

    function portCount(value) {
        const n = norm(value);
        const quantity = n.match(/^(?:evet|yes)\s*\((\d+)\s*(?:adet|pcs)(?:\s*\/\s*\d+(?:\.\d+)?)?\)$/);
        if (quantity) return Number(quantity[1]);
        const labelled = n.match(/^(\d{1,2})\s*(?:шт\.?\s*:|x\s*(?:usb|hdmi)\b)/);
        if (labelled) return Number(labelled[1]);
        const m = n.match(
            /^(\d{1,2})(?:\s*(?:шт\.?|порта?|портов|ports?|входа?|разъема?|разъемов|x))?(?:\s*\([^)]*\))?$/
        );
        return m ? Number(m[1]) : null;
    }

    function numericValue(value, type) {
        let s = norm(value).replace(/(\d),(\d)/g, '$1.$2');
        let x = firstNum(s);
        if (x == null) return null;

        if (type === 'power') {
            if (/квт.?ч|kwh|kw.?h|1000\s*h/.test(s)) return null;
            if (/(?:квт|kw)(?![a-zа-я])/.test(s)) x *= 1000;
            else if (/(?:мвт|mw)(?![a-zа-я])/.test(s)) x /= 1000;
            else if (!/(?:вт|watt|w)(?![a-zа-я])/.test(s) && !/^\d+(?:\.\d+)?$/.test(s)) return null;
            return x;
        }
        if (type === 'length') {
            if (/(?:мм|mm)(?![a-zа-я])/.test(s)) return x;
            if (/(?:см|cm)(?![a-zа-я])/.test(s)) return x * 10;
            if (/(?:^|\s)(?:м|m)(?:\s|$)/.test(s)) return x * 1000;
            return null;
        }
        if (type === 'weight') {
            if (/(?:кг|kg)(?![a-zа-я])/.test(s)) return x;
            if (/(?:^|\s)(?:г|g)(?:\s|$)/.test(s)) return x / 1000;
            return null;
        }
        if (type === 'memory') {
            if (/тб|tb/.test(s)) return x * 1024;
            if (/мб|mb/.test(s)) return x / 1024;
            if (/гб|gb/.test(s)) return x;
            return null;
        }
        if (type === 'hz') return nums(s).length === 1 ? x : null;
        if (type === 'count') return portCount(s);
        return nums(s).length === 1 ? x : null;
    }

    function dimensions(value, needed = 3) {
        const s = norm(value)
            .replace(/(\d),(\d)/g, '$1.$2')
            .replace(/[х×]/g, 'x');
        const values = nums(s);
        if (values.length !== needed) return null;

        const units = [...s.matchAll(/мм|mm|см|cm|(?:^|\s)(?:м|m)(?=\s|$)/gi)]
            .map(m => clean(m[0]));

        let multiplier;
        if (needed === 2 && !units.length) {
            multiplier = 1;
        } else if (!units.length) {
            return null;
        } else {
            const factors = units.map(u => {
                if (/^(мм|mm)$/i.test(u)) return 1;
                if (/^(см|cm)$/i.test(u)) return 10;
                if (/^(м|m)$/i.test(u)) return 1000;
                return null;
            });
            if (factors.length === needed) return values.map((v, i) => v * factors[i]);
            if (new Set(factors).size !== 1) return null;
            multiplier = factors[0];
        }
        return values.map(v => v * multiplier);
    }

    function diagInches(value, fieldId = '') {
        const s = norm(value);
        const cm = s.match(/(\d+(?:[.,]\d+)?)\s*(?:см|cm)/);
        const inch = String(value).match(/(\d+(?:[.,]\d+)?)\s*(?:"|″|inch|дюйм|инч)/i);
        if (inch) return Number(inch[1].replace(',', '.'));
        if (cm) return Number(cm[1].replace(',', '.')) / 2.54;
        const values = nums(s);
        if (values.length !== 1) return null;
        return fieldId === 'diag_cm' ? values[0] / 2.54 : values[0];
    }

    function parseResolution(value) {
        const s = norm(value).replace(/(\d)[.,\u00a0 ](?=\d{3}\b)/g, '$1').replace(/[х×]/g, 'x').replace(/\s+/g, '');
        const m = s.match(/(\d{3,5})x(\d{3,5})/);
        if (m) return [Number(m[1]), Number(m[2])];
        if (/^(?:8k|8kuhd)$/.test(s)) return [7680, 4320];
        if (/^(?:4k|4kuhd|uhd|ultrahd)$/.test(s)) return [3840, 2160];
        if (/^(?:fullhd|fhd)$/.test(s)) return [1920, 1080];
        return null;
    }

    function normalizePanel(value) {
        const s = norm(value);
        if (/^hva(?: pro)?$/.test(s)) return s;
        if (/qd[-\s]?oled/.test(s)) return 'qd-oled';
        if (/oled/.test(s)) return 'oled';
        if (/mini[-\s]?led|mled/.test(s)) return 'mini-led';
        if (/qled|quantum dot/.test(s)) return 'qled';
        if (/micro[-\s]?led/.test(s)) return 'micro-led';
        if (/\bled\b/.test(s)) return 'led';
        if (/\blcd\b/.test(s)) return 'lcd';
        return '';
    }

    function normalizeOS(value) {
        const s = norm(value);
        if (/google\s*tv/.test(s)) return 'google-tv';
        if (/android\s*tv/.test(s)) return 'android-tv';
        if (/titan\s*os|титан ос/.test(s)) return 'titan-os';
        if (/web\s*os/.test(s)) return 'webos';
        if (/tizen/.test(s)) return 'tizen';
        if (/saphi/.test(s)) return 'saphi';
        return '';
    }

    function normalizeProcessor(value) {
        return norm(translate(value))
            .replace(/видеопроцессор/g, '')
            .replace(/видео процессор/g, '')
            .replace(/процессор изображения/g, '')
            .replace(/процессор/g, '')
            .replace(/picture engine/g, 'picture')
            .replace(/picture processor/g, 'picture')
            .replace(/\bengine\b/g, '')
            .replace(/\bprocessor\b/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function ambilightSides(value) {
        const s = norm(value);
        const m = s.match(/([234])\s*[- ]?\s*(?:сторон|стран|sided|side)/i);
        if (m) return Number(m[1]);
        if (/трехсторон|трёхсторон|three[- ]sided/i.test(s)) return 3;
        if (/четырехсторон|four[- ]sided/i.test(s)) return 4;
        return null;
    }

    const SEMANTIC_ITEMS = [
        ['hdr10plus', /^(?:поддержка |совместим(?:а)? с |compatible with |supports? )?hdr\s*10\s*(?:\+|plus)$/i],
        ['hdr10', /^(?:поддержка |совместим(?:а)? с |compatible with |supports? )?hdr\s*10$/i],
        ['dolbyvisioniq', /^(?:поддержка )?dolby\s*vision\s*iq$/i],
        ['dolbyvision', /^(?:поддержка )?dolby\s*vision$/i],
        ['dolbyatmos', /^(?:поддержка )?dolby\s*atmos$/i],
        ['hlg', /^(?:поддержка )?(?:hlg|hybrid log gamma)$/i],
        ['memcfrc', /^(?:встроенн(?:ый|ая|ое) |built[- ]in )?memc\s*[\/+]\s*frc$/i],
        ['crystalclear', /^(?:кристальная прозрачность|crystal clear)$/i],
        ['natural', /^(?:естественн(?:ый|ое)|естествено|natural)$/i],
        ['personal', /^(?:персональный|персонален|personal)$/i],
        ['monitor', /^(?:режим )?(?:монитор|monitor)$/i],
        ['eco', /^(?:режим )?(?:eco|эко|еко)$/i],
        ['homecinema', /^(?:домашний кинотеатр|домашно кино|home cinema)$/i],
        ['manualcalibration', /^(?:ручная калибровка|manual calibration|ръчно калибриране)$/i],
        ['microdimmingpro', /^(?:micro dimming pro|микрозатемнение pro|микро затемнение pro)$/i],
        ['microdimming', /^(?:micro dimming|микрозатемнение|микро затемнение)$/i],
        ['perfectnaturalmotion', /^(?:perfect natural motion|идеальное естественное движение)$/i],
        ['game', /^(?:игровой режим|режим игры|game mode|game|игра)$/i],
        ['night', /^(?:ночной режим|night mode)$/i],
        ['cleardialogue', /^(?:четкий диалог|четкие диалоги|clear dialogue)$/i],
        ['walladaptive', /^(?:адаптация к цвету стены|адаптивная настройка по цвету стены|wall colou?r adaptive)$/i],
        ['ambilightboot', /^(?:анимация при запуске ambilight|анимация запуска ambilight|ambilight boot-up animation)$/i],
        ['earc', /^(?:hdmi )?earc$/i],
        ['arc', /^(?:hdmi )?arc$/i],
        ['allm', /^(?:allm|auto low latency mode|автоматический режим низкой задержки)$/i],
        ['vrr', /^(?:vrr|variable refresh rate|переменная частота обновления)$/i],
        ['hgig', /^(?:режим )?hgig$/i],
        ['hevc', /^(?:hevc|h\.?265|hevc\s*\/\s*h\.?265)$/i],
        ['avc', /^(?:avc|h\.?264|avc\s*\/\s*h\.?264)$/i],
        ['jpeg', /^(?:jpeg|jpg)$/i],
        ['chromecast', /^(?:chromecast|google cast|chromecast built-in)$/i]
    ];

    function normalizeItem(value) {
        let s = norm(translate(value))
            .replace(/(\d),(\d)/g, '$1.$2')
            .replace(/\s*\/\s*/g, '/')
            .replace(/\s+/g, ' ')
            .trim();

        for (const [id, re] of SEMANTIC_ITEMS) {
            if (re.test(s)) return id;
        }

        return s
            .replace(/\bwi[\s-]?fi\b/g, 'wifi')
            .replace(/\bhdmi\s*2[.,]1\b/g, 'hdmi2.1')
            .replace(/\bhdr\s*10\s*\+/g, 'hdr10plus')
            .replace(/\bhdr\s*10\b/g, 'hdr10')
            .replace(/\bdolby\s+digital\s*\+/g, 'dolby digital plus')
            .replace(/\bdvb[\s-]?s2\b/g, 'dvbs2')
            .replace(/\bdvb[\s-]?s\b/g, 'dvbs')
            .replace(/\bdvb[\s-]?t2\b/g, 'dvbt2')
            .replace(/\bdvb[\s-]?t\b/g, 'dvbt')
            .replace(/\bdvb[\s-]?c\b/g, 'dvbc')
            .replace(/\bh[.\s-]?265\b/g, 'hevc')
            .replace(/\bh[.\s-]?264\b/g, 'avc')
            .replace(/\bjpg\b/g, 'jpeg')
            .replace(/\bg[\s-]?sync\b/g, 'gsync')
            .replace(/\bfree[\s-]?sync\b/g, 'freesync')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function splitOfficialList(value) {
        return unique(
            String(value || '')
                .split(/\s*;\s*|\n+|\s*[•●]\s*|,\s+(?!\d)/)
                .map(clean)
                .filter(Boolean)
        );
    }

    /* =========================================================
       15. ИНТЕЛЛЕКТУАЛЬНОЕ СРАВНЕНИЕ
    ========================================================= */

    function technicalPresence(id, value) {
        const s = norm(value);
        const bool = featureBoolean(value);
        if (bool !== null) return bool;
        if (/^(?:нет|no|не поддерживается|not supported)\b/i.test(s)) return false;

        if (id === 'hdmi_count' || id === 'usb_count') {
            const count = portCount(value);
            return count == null ? null : count > 0;
        }
        if (id === 'allm' && /\ballm\b/i.test(s) && !/нет|без|no |не поддерж/i.test(s)) return true;
        if (id === 'hdr' && /^(поддержка hdr контента|hdr10\+?|hlg|dolby vision)$/i.test(s)) return true;
        if (['wifi','bluetooth'].includes(id) && /^(да|yes)\s*\([^)]+\)$/.test(s)) return true;
        if (id === 'game_optimizer') {
            const dashboard = s.match(/^(да|yes|нет|no)\s*\(game dashboard\)$/);
            if (dashboard) return /^(да|yes)$/.test(dashboard[1]);
        }
        if (id === 'vesa') {
            return dimensions(value, 2) ? true : null;
        }

        const patterns = {
            bluetooth: /\bbluetooth\b|\bbt\s*[3456]\./i,
            wifi: /\bwi[\s-]?fi\b|802\.11/i,
            ethernet: /\bethernet\b|\brj-?45\b|\blan\b/i,
            dolby_atmos: /\bdolby\s+atmos\b/i,
            allm: /\ballm\b|auto low latency/i,
            vrr: /\bvrr\b|variable refresh rate/i,
            freesync: /\bfreesync\b/i,
            gsync: /\bg[\s-]?sync\b/i,
            hgig: /\bhgig\b/i,
            hevc: /\bhevc\b|h\.?265/i,
            ambilight_version: /ambilight|сторон|стран|sided/i,
            ambilight: /ambilight/i,
            browser: /web browser|internet browser|веб-браузер/i,
            voice_assistant: /alexa|google assistant|bixby/i,
            hdmi_arc: /\bearc\b|\barc\b/i,
            filmmaker: /filmmaker mode|режиссерский режим/i,
            gamebar: /game\s*bar|game dashboard|игровая панель/i,
            game_optimizer: /game optimi[sz]er|оптимизация игры/i,
            art_store: /art store|магазин искусства/i,
            karaoke_mic: /karaoke mic|караоке[- ]микрофон/i,
            epg: /\bepg\b|programme guide|телегид/i,
            teletext: /teletext|телетекст|страниц|pages/i
        };

        if (patterns[id] && patterns[id].test(s)) return true;
        return null;
    }

    function evidenceCompare(id, ours, official) {
        const claimed = featureBoolean(ours);
        if (claimed === null) return null;
        const confirmed = technicalPresence(id, official);
        if (confirmed === null) return null;
        return {
            status: claimed === confirmed ? 'ok' : 'diff',
            note: 'Логическая проверка наличия: ' + clean(ours) + ' ↔ ' + clean(official)
        };
    }

    function compareProcessors(a, b) {
        const A = normalizeProcessor(a);
        const B = normalizeProcessor(b);
        if (!A || !B) return 'unknown';
        if (A === B) return 'ok';

        const genA = A.match(/\bp\s*(\d+)\b/i)?.[1];
        const genB = B.match(/\bp\s*(\d+)\b/i)?.[1];
        if (genA && genB && genA !== genB) return 'diff';
        if (genA && genB && genA === genB) {
            const aiA = /\bai\b/i.test(A);
            const aiB = /\bai\b/i.test(B);
            if (aiA !== aiB) return 'partial';
            const sig = v => v.replace(/[\s_-]+/g, '');
            return sig(A) === sig(B) ? 'ok' : 'partial';
        }
        return 'unknown';
    }

    function maxRefresh(value) {
        const v=norm(value).replace(/(\d),(\d)/g,'$1.$2').replace(/^[~≈]/,'').trim();
        const m=v.match(/^(?:vrr\s*[:=]?\s*)?(?:up to\s+|до\s+|max(?:imum)?\s*[:=]?\s*)?(\d{2,3})(?:\s*[-–—~]\s*(\d{2,3}))?\s*(?:hz|гц)?(?:\s*vrr)?$/i);
        if(!m) return null; const a=Number(m[1]),b=Number(m[2]||m[1]);return a>=20 && b>=a && b<=1000 ? b:null;
    }
    function compareScalar(type, ours, official, ourId = '', officialId = '') {
        const a = clean(ours);
        const b = clean(official);
        if (!a || !b) return 'unknown';
        if (/^(?:—|-|n\/a|нет данных|не указано)$/i.test(a)) return 'unknown';
        if (/^(?:—|-|n\/a|нет данных|не указано)$/i.test(b)) return 'unknown';

        const id = ourId || officialId;

        // VRR: the requested card stores only maximum; never substitute native rate/DLG.
        if(id==='vrr_range' || id==='dlg_rate') {
            const A=maxRefresh(a), B=maxRefresh(b);
            return A==null||B==null?'unknown':A===B?'ok':'diff';
        }
        if(id==='view_angle') {
            const axes=v=>{const m=norm(v).match(/^(\d{1,3}(?:[.,]\d+)?)\s*°?(?:\s*[xх×/]\s*(\d{1,3}(?:[.,]\d+)?)\s*°?)?(?:\s*\([hvгв]\/[hvгв]\))?$/i);return m?[Number(m[1].replace(',','.')),Number((m[2]||m[1]).replace(',','.'))]:null};
            const A=axes(a),B=axes(b);if(!A||!B)return 'unknown';return A[0]===B[0]&&A[1]===B[1]?'ok':'diff';
        }
        if(id==='tcl_shape') {
            const shape=v=>({'flat':'flat','плоский':'flat','плоская':'flat','curved':'curved','изогнутый':'curved','изогнутая':'curved'})[norm(v)];
            const A=shape(a),B=shape(b);if(A&&B)return A===B?'ok':'diff';
        }
        if(id==='backlight') {
            const tidy=v=>norm(v).replace(/[\s-]/g,'').replace(/^quantumminiled$/,'qdminiled');
            const A=tidy(a), B=tidy(b);
            if(A===B)return 'ok';
            if([A,B].includes('qdminiled')&&[A,B].includes('miniled'))return 'partial';
        }
        if (id === 'speakers') {
            const tidy = v => norm(v).replace(/\s/g,'').replace(/[х*]/g,'x').replace(/w/g,'вт');
            if (tidy(a) === tidy(b)) return 'ok';
        }
        if (id === 'dts_virtual' && [a,b].every(v=>/^DTS Virtual[: ]\s*X$/i.test(v))) return 'ok';
        if (id === 'freesync') {
            const tidy = v => norm(v).replace(/премиум/g,'premium').replace(/про$/,'pro');
            if (tidy(a) === tidy(b)) return 'ok';
        }
        if (id === 'contrast') {
            const ratio = v => {
                const m = v.match(/^(\d{1,3}(?:([ ,\.])\d{3})(?:\2\d{3})*|\d+)\s*[:：]\s*(\d+)$/);
                return m && m[3] !== '0' ? m[1].replace(/[ ,.]/g,'') + ':' + m[3] : null;
            };
            const x = ratio(a), y = ratio(b);
            return x && y ? (x === y ? 'ok' : 'diff') : norm(a) === norm(b) ? 'ok' : 'unknown';
        }
        if (officialId === 'hva_matrix' && /^HVA$/i.test(a) && /^HVA Pro$/i.test(b)) return 'partial';
        if (id === 'standby_power' && /altında/i.test(b)) return 'unknown';
        if (id === 'easylink' && /^EVET\s*\(\d+\.\d+\)$/i.test(b)) return featureBoolean(a) === true ? 'ok' : 'unknown';
        if (id === 'hdmi_arc' && /^EVET/i.test(b) && /earc/i.test(a)) return 'unknown';
        if (['scan_h','scan_v','pixel_clock'].includes(id)) {
            const unit = {scan_h:'кгц', scan_v:'гц', pixel_clock:'мгц'}[id];
            const tidy = v => norm(v).replace(/\s/g,'');
            return tidy(a)+unit === tidy(b) ? 'ok' : 'unknown';
        }
        const evidence = evidenceCompare(id, a, b);
        if (evidence) return evidence.status;

        const boolA = featureBoolean(a);
        const boolB = featureBoolean(b);
        if (boolA !== null && boolB !== null) {
            return boolA === boolB ? 'ok' : 'diff';
        }

        if (id === 'dimming' || id === 'motion_processing') {
            const technology = v => norm(v).replace(/^(?:функция|технология)\s+/, '').replace(/^микро \(([^)]+)\)$/, '$1').replace(/^плавное движение(?=\s+\d)/,'motion xcelerator').replace(/\s*hz$/,' гц');
            if (technology(a) === technology(b)) return 'ok';
            return 'unknown';
        }
        if (id === 'image_modes' && (!/^\d+(?:\s*режим[а-я]*)?$/i.test(a) ||
            !/^\d+(?:\s*режим[а-я]*)?$/i.test(b))) return 'unknown';
        if (id === 'upscale' && [norm(a),norm(b)].every(v => /^(4k super upscaling|супер масштабирование 4k)$/.test(v))) return 'ok';
        if (id === 'picture_processor') {
            if (norm(a).replace(/\s/g,'') === norm(b).replace(/\s/g,'')) return 'ok';
            return compareProcessors(a, b);
        }

        if (id === 'ambilight_version') {
            const A = ambilightSides(a);
            const B = ambilightSides(b);
            if (A != null && B != null) return A === B ? 'ok' : 'diff';
        }

        if (id === 'hdmi_count' || id === 'usb_count') {
            const A = portCount(a);
            const B = portCount(b);
            if (A != null && B != null) return A === B ? 'ok' : 'diff';
            if (A != null && boolB === true) return 'unknown';
        }

        if (
            normalizeItem(a) === normalizeItem(b) &&
            !(type === 'diag' && ourId !== officialId)
        ) {
            return 'ok';
        }

        if (type === 'feature') {
            if (boolA === false && boolB === true) return 'diff';
            if (boolA === true && boolB === false) return 'diff';
            return 'unknown';
        }

        if (type === 'resolution') {
            const A = parseResolution(a);
            const B = parseResolution(b);
            if (!A || !B) return 'unknown';
            return A[0] === B[0] && A[1] === B[1] ? 'ok' : 'diff';
        }

        if (type === 'diag') {
            const A = diagInches(a, ourId);
            const B = diagInches(b, officialId);
            if (A == null || B == null) return 'unknown';
            return Math.abs(A - B) <= 0.5 ? 'ok' : 'diff';
        }

        if (type === 'dimensions' || type === 'vesa') {
            const needed = type === 'vesa' ? 2 : 3;
            const A = dimensions(a, needed);
            const B = dimensions(b, needed);
            if (!A || !B) return 'unknown';
            const tolerance = type === 'vesa' ? 0 : 2;
            return A.every((v, i) => Math.abs(v - B[i]) <= tolerance) ? 'ok' : 'diff';
        }

        if (['hz', 'count', 'number', 'length', 'weight', 'memory', 'power'].includes(type)) {
            const A = numericValue(a, type);
            const B = numericValue(b, type);
            if (A == null || B == null) return 'unknown';
            const qualifier = value => norm(value).match(/^(?:<=|>=|<|>|≤|≥)/)?.[0] || '';
            if (qualifier(a) !== qualifier(b)) return 'unknown';

            const tolerance = {
                hz: 0,
                count: 0,
                number: 0.001,
                length: ['width','height','depth'].includes(id)?0.5:2,
                weight: 0.05,
                memory: 0,
                power: 0.01
            }[type];

            return Math.abs(A - B) <= tolerance + 1e-9 ? 'ok' : 'diff';
        }

        if (type === 'panel') {
            const A = normalizePanel(a);
            const B = normalizePanel(b);
            if (!A || !B) return 'unknown';
            if (A === B) return 'ok';
            if ([A, B].includes('qled') && [A, B].includes('mini-led')) return 'ambiguous';
            if ([A, B].includes('led') && [A, B].includes('mini-led')) return 'partial';
            return 'diff';
        }

        if (type === 'os') {
            const A = normalizeOS(a);
            const B = normalizeOS(b);
            if (!A || !B) return 'unknown';
            if (A !== B) return 'diff';
            const va = nums(a);
            const vb = nums(b);
            if (va.length && vb.length) return va[0] === vb[0] ? 'ok' : 'diff';
            if (va.length && !vb.length) return 'partial';
            return 'ok';
        }

        if (type === 'arc') {
            const arcStd = v => /\bearc\b/.test(norm(v)) ? 'earc' : /\barc\b/.test(norm(v)) ? 'arc' : '';
            const A = arcStd(a);
            const B = arcStd(b);
            if (!A || !B) return 'unknown';
            return A === B ? 'ok' : 'diff';
        }

        const na = normalizeItem(a);
        const nb = normalizeItem(b);
        if (na === nb) return 'ok';

        if (/bluetooth|wifi|hdcp|freesync|dolby|hdr10|dvbs|dvbt|earc|arc/i.test(na + ' ' + nb)) {
            const va = nums(na);
            const vb = nums(nb);
            if (va.length && vb.length && va.join('|') !== vb.join('|')) return 'diff';
            if (na.includes(nb) || nb.includes(na)) return 'partial';
        }

        if (boolA !== null || boolB !== null) return 'unknown';

        if (na.length >= 5 && nb.length >= 5 && (na.includes(nb) || nb.includes(na))) {
            return 'partial';
        }

        const russianA = /[а-я]/i.test(na);
        const russianB = /[а-я]/i.test(nb);
        if (russianA !== russianB) return 'unknown';

        return 'diff';
    }

    function itemEvidence(item, officialItems) {
        const localNorm = normalizeItem(item);

        for (const original of officialItems) {
            const normalized = normalizeItem(original);
            if (localNorm && localNorm === normalized) {
                return {
                    ok: true,
                    evidence: original,
                    method: 'Совпадение с учётом перевода и синонимов'
                };
            }

            const translated = norm(translate(original));
            const negated = /не поддерж|not supported|без поддержки|без ручной/i.test(translated);
            if (negated) continue;

            if (
                localNorm === 'manualcalibration' &&
                /ручная калибровка|ръчно калибриране|manual calibration/i.test(translated)
            ) {
                return {
                    ok: true,
                    evidence: original,
                    method: 'Функция явно указана в составе официального описания'
                };
            }

            if (localNorm === 'hdr10plus' && /hdr\s*10\s*\+/i.test(translated)) {
                return {
                    ok: true,
                    evidence: original,
                    method: 'Подтверждена поддержка HDR10+'
                };
            }

            if (localNorm === 'memcfrc' && /memc\s*\/\s*frc/i.test(translated)) {
                return {
                    ok: true,
                    evidence: original,
                    method: 'Подтверждено MEMC / FRC'
                };
            }

            if (localNorm === 'dolbyvision' && /dolby\s*vision/i.test(translated)) {
                return {
                    ok: true,
                    evidence: original,
                    method: 'Подтверждено Dolby Vision'
                };
            }

            if (localNorm === 'dolbyatmos' && /dolby\s*atmos/i.test(translated)) {
                return {
                    ok: true,
                    evidence: original,
                    method: 'Подтверждено Dolby Atmos'
                };
            }
        }

        return {
            ok: false,
            evidence: '',
            method: 'Не удалось подтвердить по этому полю'
        };
    }

    function compareLists(ours, official) {
        const ourItems = splitOfficialList(ours);
        const offItems = splitOfficialList(official);

        if (!ourItems.length || !offItems.length) {
            return { status: 'unknown', items: [], missing: [] };
        }

        const used = new Set();
        const items = ourItems.map(text => {
            const ev = itemEvidence(text, offItems);
            if (ev.ok) used.add(ev.evidence);
            return {
                text,
                ok: ev.ok,
                evidence: ev.evidence,
                method: ev.method
            };
        });

        const missing = offItems.filter(item => !used.has(item));
        const passed = items.filter(item => item.ok).length;

        let status = 'unknown';
        if (items.length > 0 && passed === items.length) {
            // Все наши пункты подтверждены — дополнительные пункты производителя не считаются ошибкой.
            status = 'ok';
        } else if (passed > 0) {
            status = 'partial';
        } else if (featureBoolean(official) === false) {
            status = 'diff';
        }

        return { status, items, missing };
    }

    /* =========================================================
       16. ПРОИЗВОДНЫЕ И СВЯЗАННЫЕ ХАРАКТЕРИСТИКИ
    ========================================================= */

    const FEATURE_SOURCES = [
        { local: /^домашний кинотеатр$|^режим домашний кинотеатр$/, source: 'picture_enhancement', pattern: /home cinema|домашно кино|домашний кинотеатр/i },
        { local: /^эко$|^режим эко$/, source: 'picture_enhancement', pattern: /(?:^|[^\p{L}])(?:eco|еко|эко)(?:$|[^\p{L}])/iu },
        { local: /^монитор$|^режим монитор$/, source: 'picture_enhancement', pattern: /монитор|monitor/i },
        { local: /^персональный$|^режим персональный$/, source: 'picture_enhancement', pattern: /персонален|персональный|personal/i },
        { local: /идеальное естественное движение/, source: 'picture_enhancement', pattern: /perfect natural motion|идеальное естественное движение/i },
        { local: /^dolby atmos$|поддержка dolby atmos/, source: 'sound_enhancement', pattern: /dolby\s+atmos/i },
        { local: /поддержка dolby vision|^dolby vision$/, source: 'hdr', pattern: /dolby\s+vision/i },
        { local: /^(?:поддержка )?hdr10\+$/, source: 'hdr', pattern: /\bhdr\s*10\s*\+/i },
        { local: /^(?:поддержка )?hdr10$/, source: 'hdr', pattern: /\bhdr\s*10\b(?!\s*\+)/i },
        { local: /^allm(?: |$)/, source: 'hdmi_count', pattern: /(?:поддержка|supports?) [^;]*\ballm\b/i },
        { local: /^allm$|автовключение игрового режима/, source: 'hdmi21', pattern: /\ballm\b|auto low latency/i },
        { local: /^vrr$|переменная частота обновления/, source: 'hdmi21', pattern: /\bvrr\b|variable refresh rate/i },
        { local: /freesync/, source: 'gaming', pattern: /freesync/i },
        { local: /^g-sync$/, source: 'gaming', pattern: /g-sync/i },
        { local: /поддержка hevc/, source: 'video_formats', pattern: /\bhevc\b|h\.?265/i }
    ];

    const RELATED_EVIDENCE = [
        { local: /^(?:поддержка )?bluetooth$/i, id: 'bluetooth', sources: ['wireless', 'bluetooth'] },
        { local: /^(?:поддержка )?(?:wi[\s-]?fi|вай-фай)$/i, id: 'wifi', sources: ['wireless', 'wifi'] },
        { local: /^(?:поддержка )?(?:hdmi|hdmi вход)$/i, id: 'hdmi_count', sources: ['hdmi_count'] },
        { local: /^(?:поддержка )?usb$/i, id: 'usb_count', sources: ['usb_count'] },
        { local: /dolby atmos/i, id: 'dolby_atmos', sources: ['sound_enhancement', 'audio_codec', 'dolby_atmos'] },
        { local: /allm/i, id: 'allm', sources: ['hdmi21', 'gaming', 'hdmi_features', 'allm'] },
        { local: /переменная частота обновления|^vrr$/i, id: 'vrr', sources: ['hdmi21', 'gaming', 'vrr'] },
        { local: /freesync/i, id: 'freesync', sources: ['gaming', 'hdmi21', 'freesync'] },
        { local: /g-sync/i, id: 'gsync', sources: ['gaming', 'hdmi21', 'gsync'] },
        { local: /hgig/i, id: 'hgig', sources: ['gaming', 'hdmi21', 'hgig'] },
        { local: /^(?:поддержка )?hevc$/i, id: 'hevc', sources: ['video_formats', 'hevc'] },
        { local: /^(?:подсветка )?ambilight$/i, id: 'ambilight', sources: ['ambilight_version', 'ambilight'] }
    ];

    function findDerivedFeature(local, fields) {
        const n = keyNorm(local.name);
        for (const rule of FEATURE_SOURCES) {
            if (!rule.local.test(n)) continue;
            const matches = fields.filter(f =>
                f.id === rule.source &&
                rule.pattern.test(f.value) &&
                !/^(?:нет|no|не поддерживается)/i.test(f.value)
            );
            if (!matches.length) continue;
            if (identifyField(local.name)?.id==='vrr_range' && rule.source === 'hdmi21') continue;
            const bool = featureBoolean(local.value);
            return {
                field: matches[0],
                status: bool === true ? 'ok' : bool === false ? 'diff' : 'unknown',
                note: 'Признак найден в составе характеристики: ' + matches[0].canonical
            };
        }
        return null;
    }

    function relatedEvidence(local, fields) {
        const name = keyNorm(local.name);
        const claim = featureBoolean(local.value);
        if (claim === null || identifyField(local.name)?.id==='vrr_range') return null;

        for (const rule of RELATED_EVIDENCE) {
            if (!rule.local.test(name)) continue;
            for (const field of fields) {
                if (!rule.sources.includes(field.id)) continue;
                const officialValue = field.value;
                if (field.id !== rule.id && featureBoolean(officialValue) !== null) continue;
                const match = technicalPresence(rule.id, officialValue);
                if (match !== true) continue;

                return {
                    field,
                    status: claim ? 'ok' : 'diff',
                    reason: 'Наличие подтверждено через связанное поле «' +
                        field.canonical + '»: ' + officialValue
                };
            }
        }
        return null;
    }

    /* =========================================================
       17. СОПОСТАВЛЕНИЕ ПОЛЕЙ И ПРИМЕНЕНИЕ ВТОРОГО ИСТОЧНИКА
    ========================================================= */

    function findMatchingFields(local, fields) {
        if (/^тип (панели|матрицы)$/.test(keyNorm(local.name)) && fields.some(f => f.id === 'hva_matrix')) {
            return fields.filter(f => f.id === 'hva_matrix');
        }
        const axis = {'ширина, см':'width','высота, см':'height','глубина, см':'depth'}[keyNorm(local.name)];
        if (axis && fields.some(f=>f.id===axis && /^(LG|TCL) · /.test(f.source))) return fields.filter(f=>f.id===axis);
        const definition = identifyField(local.name);
        if(definition?.id==='hdmi_arc') {
            const explicit=fields.filter(f=>['hdmi_arc','hdmi21','hdmi_features'].includes(f.id)&& /^(?:eARC|ARC)(?:\s*\/\s*(?:eARC|ARC))?(?:\s+on\s+HDMI\s*\d+)?$/i.test(clean(f.value)));
            if(explicit.length===1)return explicit;
        }
        let matches = [];

        if (definition) {
            matches = fields.filter(f => f.id === definition.id);
            if (!matches.length && definition.id === 'energy_class') matches=fields.filter(f=>f.id==='energy_sdr');
            if (!matches.length && definition.id === 'diag') {
                matches = fields.filter(f => f.id === 'diag_cm');
            }
            if (!matches.length && definition.id === 'diag_cm') {
                matches = fields.filter(f => f.id === 'diag');
            }
        }

        if (!matches.length) {
            matches = fields.filter(f =>
                keyNorm(f.originalName) === keyNorm(local.name) ||
                keyNorm(f.canonical) === keyNorm(local.name)
            );
        }

        const flight = matches.filter(f => f.source === 'Next.js Flight');
        return flight.length ? flight : matches;
    }

    function makeRow(local, patch = {}) {
        return {
            name: local.name,
            group: local.group || '',
            ours: local.value,
            offName: '',
            offOriginalName: '',
            off: '',
            code: '',
            status: 'unknown',
            notes: [],
            items: [],
            missing: [],
            local,
            duplicateLocals: [],
            duplicateGroups: [],
            ...patch
        };
    }

    function buildSingleLocalRow(local, officialFields, used) {
        if(identifyField(local.name)?.id==='hdmi_features' && featureBoolean(local.value)===null && !/^(?:—|-|n\/a|нет данных)$/i.test(clean(local.value))) {
            const sources=officialFields.filter(f=>['hdmi_features','hdmi21','hdmi_version','hdmi_arc','hdmi_input_rate','allm'].includes(f.id) && featureBoolean(f.value)!==false);
            if(sources.length) {
                const direct=sources.map(f=>f.value).join('; ');
                const explicit21=sources.some(f=>f.id==='hdmi21' || /\bhdmi\s*2[.,]1\b/i.test(f.value));
                const hasARC=sources.some(f=>/\bearc\b/i.test(f.value));
                const items=splitOfficialList(local.value).map(text=>{
                    let ev=itemEvidence(text,splitOfficialList(direct));
                    if(!ev.ok && /^hdmi\s*2[.,]1\s*\(\s*earc\s*\/\s*arc\s*\)$/i.test(text) && explicit21 && hasARC)
                        ev={ok:true,evidence:sources.filter(f=>f.id==='hdmi21'||f.id==='hdmi_version'||f.id==='hdmi_arc'||/\bhdmi\s*2[.,]1\b|audio return channel/i.test(f.value)).map(f=>f.originalName+' — '+f.value).join('; '),method:'Версия HDMI и возврат звука указаны явно'};
                    if(!ev.ok && /^4k$/i.test(text) && sources.some(f=>['hdmi_features','hdmi_input_rate'].includes(f.id)&&/\b4k\b/i.test(f.value))) ev={ok:true,evidence:sources.filter(f=>['hdmi_features','hdmi_input_rate'].includes(f.id)&&/\b4k\b/i.test(f.value)).map(f=>f.value).join('; '),method:'4K указан в характеристиках HDMI'};
                    if(!ev.ok && /^allm$/i.test(text)&&sources.some(f=>(f.id==='allm'&&featureBoolean(f.value)===true)||/\ballm\b/i.test(f.value))) ev={ok:true,evidence:sources.filter(f=>f.id==='allm'||/\ballm\b/i.test(f.value)).map(f=>f.originalName+' — '+f.value).join('; '),method:'ALLM подтвержден явно'};
                    return {text,...ev};
                });
                if(items.some(x=>x.ok)){
                    sources.forEach(f=>used?.add(f));
                    return makeRow(local,{status:items.every(x=>x.ok)?'ok':'partial',off:sources.map(f=>f.originalName+' — '+f.value).join('; '),offOriginalName:'Характеристики HDMI',offName:'Характеристики HDMI',items,notes:sources.map(f=>'Источник: '+f.source+' / '+f.originalName)});
                }
            }
        }
        const matches = findMatchingFields(local, officialFields);
        const localDefinition = identifyField(local.name);
        const localId = localDefinition?.id || '';

        if (!matches.length) {
            if(localId==='hdmi_count' && featureBoolean(local.value)!==null) {
                const evidence=officialFields.find(f=>['hdmi_features','hdmi_version','hdmi_arc'].includes(f.id)&&featureBoolean(f.value)!==false && /(?:\bhdmi\s*\d(?:[.,]\d)?\b|\bearc\b|\barc\b)/i.test(f.value));
                if(evidence) {used?.add(evidence);return makeRow(local,{status:featureBoolean(local.value)?'ok':'diff',off:evidence.value,offName:evidence.canonical,offOriginalName:evidence.originalName,notes:['Подтверждено наличие HDMI, количество портов не указано: '+evidence.source]});}
            }
            if (keyNorm(local.name) === 'потребляемая мощность, вт') {
                const f = officialFields.find(x=>x.id==='typical_power' && x.originalName==='Güç Tüketimi (Tip.)');
                if (f) {
                    used?.add(f);
                    return makeRow(local,{status:'unknown',off:f.value,offName:f.canonical,offOriginalName:f.originalName,
                        notes:['LG указывает типичную мощность. В магазине режим не указан.']});
                }
            }
            const derived = findDerivedFeature(local, officialFields);
            if (derived) {
                used?.add(derived.field);
                return makeRow(local, {
                    status: derived.status,
                    offName: derived.field.canonical,
                    offOriginalName: derived.field.originalName,
                    off: derived.field.value,
                    code: derived.field.code,
                    notes: [derived.note]
                });
            }

            const related = relatedEvidence(local, officialFields);
            if (related) {
                used?.add(related.field);
                return makeRow(local, {
                    status: related.status,
                    offName: related.field.canonical,
                    offOriginalName: related.field.originalName,
                    off: related.field.value,
                    code: related.field.code,
                    notes: [related.reason, 'Метод: логическая проверка наличия']
                });
            }

            return makeRow(local, {
                status: 'only_ours',
                notes: ['Подходящая официальная характеристика не найдена']
            });
        }

        matches.forEach(f => used?.add(f));

        const distinctValues = unique(matches.map(f => normalizeItem(f.value)));
        if (distinctValues.length > 1) {
            return makeRow(local, {
                status: 'ambiguous',
                offName: matches.map(f => f.canonical).join(' / '),
                offOriginalName: matches.map(f => f.originalName).join(' / '),
                off: matches.map(f => f.value).join(' | '),
                notes: ['Найдено несколько различных официальных значений']
            });
        }

        const field = matches[0];
        const type = localDefinition?.type || field.type || 'text';

        const record = makeRow(local, {
            offName: field.canonical,
            offOriginalName: field.originalName,
            off: field.value,
            code: field.code,
            notes: [
                'Источник: ' + field.source,
                'Официальное поле: ' + field.originalName
            ]
        });

        if (['width','height','depth'].includes(field.id) && field.source?.startsWith('LG · '))
            record.notes.push('Для сверки использованы размеры без подставки');
        if (field.code) record.notes.push('Код Philips: ' + field.code);

        if (localId !== 'contrast' && (
            (type === 'list' && featureBoolean(local.value) === null) ||
            (listParts(local.value).length > 1 && listParts(field.value).length > 1))
        ) {
            const splitHdr = v => localId === 'safety_certs' ? v.replace(/,\s*/g,'; ') : localId === 'hdr' ? v.replace(/\s*\/\s*/g,'; ') : v;
            const comparison = compareLists(splitHdr(local.value), splitHdr(field.value));
            record.status = comparison.status;
            record.items = comparison.items;
            record.missing = comparison.missing;
            record.notes.push('Список проверен внутри соответствующей характеристики');
            if (record.status === 'ok' && record.missing.length) {
                record.notes.push(
                    'Все указанные у нас пункты подтверждены. Производитель дополнительно указывает ' +
                    record.missing.length + ' пунктов.'
                );
            }
        } else {
            const evidence = evidenceCompare(localId || field.id, local.value, field.value);
            if (evidence) {
                record.status = evidence.status;
                record.notes.push(evidence.note);
            } else {
                // Единицы магазина часто находятся в названии, а не в значении.
                const withUnit = (name, value) => {
                    if (/^Объем памяти, Гб \(флэш память\)$/i.test(name) && /^\d+$/.test(value)) return value+' ГБ';
                    const unit = clean(name).match(/,\s*(гц|кг|мм|см|вт|гб|дб)$/i)?.[1];
                    return unit && /^[\d.,\sхx×]+$/i.test(value) ? addUnit(value, unit) : value;
                };
                let ref = withUnit(field.originalName, field.value);
                if (/^(LG|Samsung)\b/.test(field.source) && /^[\d.,\sхx×]+$/i.test(ref)) {
                    const unit = type === 'dimensions' && nums(ref).length === 3 && firstNum(ref) >= 300
                        ? 'мм' : type === 'weight' && /^LG/.test(field.source) ? 'кг' : '';
                    if (unit) {
                        ref = addUnit(ref, unit);
                        record.notes.push('На странице производителя единица не указана. Для сверки приняты ' + unit);
                    }
                }
                record.status = compareScalar(
                    type,
                    withUnit(local.name, local.value),
                    ref,
                    localDefinition?.id,
                    field.id
                );
            }
        }

        if (['unknown', 'partial'].includes(record.status)) {
            const related = relatedEvidence(local, officialFields);
            if (related) {
                record.status = related.status;
                record.off = related.field.value;
                record.offName = related.field.canonical;
                record.offOriginalName = related.field.originalName;
                record.code = related.field.code;
                record.notes.push(related.reason);
            }
        }

        return record;
    }

    function buildRows(localSpecs, officialFields) {
        const rawRows = [];
        const used = new Set();
        const locals = localSpecs.filter(local => !SKIP.test(local.name) ||
            (local.compareCell && keyNorm(local.name)==='линейка'));

        for (const local of locals) {
            rawRows.push(buildSingleLocalRow(local, officialFields, used));
        }

        // Обратное сравнение: официальные поля, которых у нас нет.
        const added = new Set();
        for (const field of officialFields) {
            if (used.has(field)) continue;
            const id = field.id || keyNorm(field.originalName);
            if (added.has(id)) continue;
            if (field.id && [...used].some(u => u.id === field.id)) continue;
            added.add(id);

            rawRows.push({
                name: field.canonical,
                group: field.group || 'Официальные характеристики',
                ours: '',
                offName: field.canonical,
                offOriginalName: field.originalName,
                off: field.value,
                code: field.code,
                status: field.id ? 'only_official' : 'unknown',
                notes: [
                    field.id
                        ? 'Соответствующее поле у нас не найдено'
                        : 'Официальное поле пока не добавлено в словарь',
                    'Источник: ' + field.source
                ],
                items: [],
                missing: [],
                local: null,
                duplicateLocals: [],
                duplicateGroups: []
            });
        }

        // Дедупликация повторяющихся характеристик на странице (сохраняем все DOM-узлы для подсветки).
        const result = [];
        const seen = new Map();

        for (const row of rawRows) {
            if (!row.local) {
                result.push(row);
                continue;
            }
            const identity = [
                keyNorm(row.name),
                norm(row.ours),
                norm(row.off),
                row.status
            ].join('|');

            if (seen.has(identity)) {
                const prev = seen.get(identity);
                prev.duplicateLocals.push(row.local);
                if (row.group && row.group !== prev.group && !prev.duplicateGroups.includes(row.group)) {
                    prev.duplicateGroups.push(row.group);
                }
                continue;
            }
            seen.set(identity, row);
            result.push(row);
        }

        return result;
    }

    function applySecondaryEvidence(rows, official) {
        const secondary = official?.secondary;
        if (!secondary?.fields?.length) return;

        let confirmed = 0;
        let conflicts = 0;

        for (const row of rows) {
            if (!row.local) continue;
            if (!['unknown', 'only_ours', 'partial', 'diff'].includes(row.status)) continue;

            const alternative = buildSingleLocalRow(row.local, secondary.fields, null);
            if (!alternative) continue;

            if (row.status === 'diff' && alternative.status === 'ok') {
                row.status = 'ambiguous';
                row.notes.push('Основной и второй официальные сайты Philips расходятся.');
                row.notes.push('Второй источник: ' + secondary.url);
                conflicts++;
                continue;
            }

            if (row.status === 'partial' && row.items?.length && alternative.items?.length) {
                for (const item of row.items) {
                    if (item.ok) continue;
                    const extra = alternative.items.find(
                        x => normalizeItem(x.text) === normalizeItem(item.text) && x.ok
                    );
                    if (!extra) continue;
                    item.ok = true;
                    item.evidence = extra.evidence;
                    item.method = 'Подтверждено вторым официальным источником';
                }
                if (row.items.every(item => item.ok)) {
                    row.status = 'ok';
                    row.secondaryUrl = secondary.url;
                    row.notes.push('Оставшиеся пункты подтверждены: ' + secondary.url);
                    confirmed++;
                }
                continue;
            }

            if (['unknown', 'only_ours'].includes(row.status) && alternative.status === 'ok') {
                row.status = 'ok';
                row.off = alternative.off;
                row.offName = alternative.offName;
                row.offOriginalName = alternative.offOriginalName;
                row.code = alternative.code;
                row.items = alternative.items || [];
                row.missing = alternative.missing || [];
                row.secondaryUrl = secondary.url;
                row.notes = [
                    'Подтверждено вторым официальным источником Philips',
                    secondary.url,
                    ...(alternative.notes || [])
                ];
                confirmed++;
            }
        }

        log('[SECONDARY RESULT] confirmed=' + confirmed + ' conflicts=' + conflicts);
    }

    /* =========================================================
       18. СТАТИСТИКА
    ========================================================= */

    function statistics(rows) {
        const counts = {};
        for (const key of Object.keys(STATUS)) counts[key] = 0;
        for (const row of rows) counts[row.status] = (counts[row.status] || 0) + 1;

        const localRows = rows.filter(row => row.local);
        const checked = localRows.filter(row =>
            ['ok', 'diff', 'partial'].includes(row.status)
        ).length;
        const total = localRows.length;
        const coverage = total ? Math.round((checked / total) * 100) : 0;

        return { counts, total, checked, coverage };
    }

    /* =========================================================
       19. ПОДСВЕТКА НА САЙТЕ (КОМПАКТНАЯ, БЕЗ НАЛОЖЕНИЯ ЛИНИЙ)
    ========================================================= */

    function rememberOriginal(el) {
        if (!el || ORIGINAL.has(el)) return;
        ORIGINAL.set(el, {
            nodes: [...el.childNodes],
            className: el.className
        });
    }

    function restoreOriginals() {
        clearCompareMarks();
        if (bxAdmin) bxClear();
        for (const [el, original] of ORIGINAL) {
            if (!el.isConnected) continue;
            el.replaceChildren(...original.nodes);
            el.className = original.className;
        }
        ORIGINAL.clear();
    }

    function makeCompactButton(row) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pt361-status-button pt361-' + row.status;
        button.textContent = STATUS[row.status]?.icon || '?';
        button.title = STATUS[row.status]?.title || 'Подробнее';
        button.setAttribute('aria-label', button.title);
        button.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            showDetails(row);
        });
        return button;
    }

    function drawSingle(local, row) {
        const valueEl = local.valueEl;
        if (!valueEl || !valueEl.isConnected) return;
        rememberOriginal(valueEl);

        const single = document.createElement('div');
        single.className = 'pt361-single pt361-' + row.status;

        const text = document.createElement('span');
        text.className = 'pt361-single-text';
        const original = ORIGINAL.get(valueEl);
        if (original) text.append(...original.nodes);
        else text.textContent = local.value;

        single.append(text, makeCompactButton(row));
        valueEl.replaceChildren(single);
    }

    function drawList(local, row) {
        const valueEl = local.valueEl;
        if (!valueEl || !valueEl.isConnected) return;
        rememberOriginal(valueEl);

        const wrap = document.createElement('div');
        wrap.className = 'pt361-value-wrap';

        for (const item of row.items) {
            const line = document.createElement('div');
            const lineState = item.ok
                ? 'ok'
                : row.status === 'diff'
                    ? 'diff'
                    : 'unknown';

            line.className = 'pt361-line pt361-line-' + lineState;

            const icon = document.createElement('span');
            icon.className = 'pt361-line-icon';
            icon.textContent = item.ok ? '✓' : lineState === 'diff' ? '✕' : '?';

            const text = document.createElement('span');
            text.className = 'pt361-line-text';
            text.textContent = item.text;

            line.append(icon, text);
            line.title = item.evidence
                ? 'Официальное подтверждение: ' + item.evidence
                : 'Нажмите для уточнения';

            line.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                showDetails(row);
            });
            wrap.appendChild(line);
        }

        if (row.missing?.length) {
            const extra = document.createElement('button');
            extra.type = 'button';
            extra.className = 'pt361-extra';
            extra.textContent = '+ Ещё у производителя: ' + row.missing.length;
            extra.title = row.missing.map(item => translate(item)).join('\n');
            extra.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                showDetails(row);
            });
            wrap.appendChild(extra);
        }

        valueEl.replaceChildren(wrap);
    }

    function highlightRows(rows) {
        if (bxAdmin) return bxPaint(rows);
        for (const row of rows) {
            if (!row.local) continue;
            const locals = [row.local, ...(row.duplicateLocals || [])];
            for (const local of locals) {
                if (!local?.valueEl) continue;
                if (lastResult?.compareMode) {
                    markCompareCell(local.compareCell || local.valueEl,row);
                    continue;
                }
                if (row.items?.length > 1 && listParts(local.value).length > 1) {
                    drawList(local, row);
                } else {
                    drawSingle(local, row);
                }
            }
        }
    }

    /* =========================================================
       20. СТРАНИЦА СРАВНЕНИЯ
    ========================================================= */

    // The header repeats the full carousel in each column. The params-ID
    // controls identify the body columns, regardless of the visible slide.
    function readCompareSliders(root) {
        const cards = new Map();
        for (const card of root.querySelectorAll('.compare__header .item-compare__slider-slide[data-id]')) {
            const id = card.dataset.id;
            const a = card.querySelector('a.item-compare__title');
            if (!id || !a || cards.has(id)) continue;
            const title = textOf(a) || textOf(card.querySelector('.item-compare__model'));
            if (title) cards.set(id,{title,href:a.href,adminId:/^\d+$/.test(id)?id:'',specs:[]});
        }
        const groups = [...root.querySelectorAll('.compare__body .subslider-compare__wrapper')].map(wrapper=>{
            const slides = [...wrapper.children].filter(el=>el.matches('.subslide-compare:not(.swiper-slide-duplicate)'));
            const ids = slides.map(el=>el.querySelector('input[name^="params-"]')?.name.slice(7) || el.dataset.id);
            return {slides,ids,group:textOf(wrapper.closest('.accordeon')?.querySelector('.accordeon__title')) || 'Сравнение'};
        });
        const complete = ids=>ids.length===cards.size && new Set(ids).size===ids.length && ids.every(id=>cards.has(id));
        const pathIds = location.pathname.split('/').filter(Boolean).pop()?.split('-') || [];
        if (!cards.size) return [];
        const order = groups.find(g=>complete(g.ids))?.ids || (complete(pathIds) ? pathIds : [...cards.keys()]);
        for (const {slides,ids,group} of groups) {
            if (slides.length!==order.length || ids.some((id,i)=>id && id!==order[i]) && !complete(ids)) return [];
            slides.forEach((slide,i)=>{
                const product = cards.get(ids[i] || order[i]);
                for (const cell of slide.querySelectorAll('.subslide-compare__cell')) {
                    const label = cell.querySelector('.subslide-compare__cell-title');
                    const el = cell.querySelector('.subslide-compare__cell-value');
                    const name = textOf(label).replace(/:$/,'');
                    if (!name || !el) continue;
                    let value = textOf(el,true);
                    if (!value && el.querySelector('svg[viewBox="0 0 16 11"] path,svg[aria-label="Есть"]')) value='Есть';
                    if (!value) value='—';
                    product.specs.push({name,value,group,nameEl:label,valueEl:el,compareCell:cell});
                }
            });
        }
        return order.map(id=>cards.get(id)).filter(p=>p.specs.length);
    }

    const markedCompare = new Map();
    function clearCompareMarks() {
        for (const [el,{attrs,open}] of markedCompare) {
            for (const [k,v] of attrs) v===null ? el.removeAttribute(k) : el.setAttribute(k,v);
            el.removeEventListener('click',open);
            el.removeEventListener('keydown',open);
        }
        markedCompare.clear();
    }
    function markCompareCell(el,row) {
        if (!el?.isConnected || markedCompare.has(el)) return;
        const product = currentProductForRow(row);
        const state = STATUS[row.status];
        const description = [product.model,row.name,state.title,row.off && 'Оф. сайт — '+translate(row.off)].filter(Boolean).join(' · ');
        const attrs = new Map();
        const props = {'data-pt-compare':row.status,title:description};
        if (!el.querySelector('button,a,input,select,textarea')) {
            Object.assign(props,{tabindex:'0',role:'button','aria-label':description+' · У нас — '+row.ours});
        }
        for (const [k,v] of Object.entries(props)) {
            attrs.set(k,el.getAttribute(k));
            el.setAttribute(k,v);
        }
        const open = event=>{
            if (event.target.closest('a,button,input,select,textarea,label')) return;
            if (event.type==='keydown') {
                if (event.target!==el || !['Enter',' '].includes(event.key)) return;
                event.preventDefault();
            } else if (window.getSelection()?.toString()) return;
            showDetails(row);
        };
        el.addEventListener('click',open);
        el.addEventListener('keydown',open);
        markedCompare.set(el,{attrs,open});
    }

    function parseCompare() {
        const root = document.querySelector('.compare__content');
        if (root?.querySelector('.item-compare__slider-slide')) return readCompareSliders(root);
        const cards = [
            ...document.querySelectorAll(
                '.comparison-card.comparison__items-card,.comparison-card,.compare-item'
            )
        ];
        const products = cards.map(card => {
            const a = card.querySelector('a[href*=".html"]') || card.querySelector('a[href]');
            const title = textOf(card.querySelector('[class*="title"]') || a || card);
            return { title, href: a?.href || '', specs: [] };
        });
        if (!products.length) return [];

        const rows = document.querySelectorAll(
            '.compare-table-block__row.js-compare-row,.compare-table__row,.compare-row'
        );
        for (const row of rows) {
            const label = row.querySelector('.js-compare-cell-title,.compare-table__name,th');
            if (!label) continue;
            const name = textOf(label).replace(/:$/, '');
            if (!name) continue;

            const cells = [
                ...row.querySelectorAll(
                    '.js-compare-cell:not(.js-compare-cell-title),.compare-table__value,td:not(:first-child)'
                )
            ].filter(cell => cell !== label && !cell.contains(label) && !label.contains(cell));

            cells.slice(0, products.length).forEach((cell, index) => {
                const value = textOf(cell, true);
                if (!value) return;
                products[index].specs.push({
                    name,
                    value,
                    group: 'Сравнение',
                    nameEl: cell,
                    valueEl: cell
                });
            });
        }
        return products.filter(p => p.title && p.specs.length);
    }

    /* =========================================================
       21. ВЫГРУЗКА CSV / JSON
    ========================================================= */

    function csvEscape(value) {
        let s = String(value ?? '').replace(/[\r\n]+/g, ' / ');
        if (/^[\s]*[=+\-@]/.test(s)) s = "'" + s;
        return '"' + s.replace(/"/g, '""') + '"';
    }

    function exportCsv() {
        if (!lastResult?.products?.length) {
            toast('Нет данных для экспорта');
            return;
        }
        const headers = [
            'URL товара',
            'Бренд',
            'Модель',
            'Официальный URL',
            'Группа',
            'Поле',
            'У нас',
            'Официальное поле',
            'Официальное оригинальное название',
            'Код Philips',
            'Официальное значение',
            'Перевод',
            'Статус',
            'Не подтверждено',
            'Дополнительно у производителя',
            'Комментарий'
        ];
        const lines = [headers.map(csvEscape).join(';')];

        for (const product of lastResult.products) {
            for (const row of product.rows) {
                lines.push([
                    product.href,
                    BRANDS[product.brand]?.title || '',
                    product.model,
                    product.official?.url || '',
                    row.group,
                    row.name,
                    row.ours,
                    row.offName,
                    row.offOriginalName,
                    row.code,
                    row.off,
                    translate(row.off),
                    STATUS[row.status]?.title || '',
                    row.items?.filter(item => !item.ok).map(item => item.text).join(' | ') || '',
                    row.missing?.join(' | ') || '',
                    row.notes?.join(' | ') || ''
                ].map(csvEscape).join(';'));
            }
        }

        const name = lastResult.products.length === 1
            ? lastResult.products[0].model
            : 'compare';

        download(
            'Philips-TV-' + String(name || 'report').replace(/[^\w-]/g, '_') + '.csv',
            '\ufeff' + lines.join('\r\n'),
            'text/csv;charset=utf-8'
        );
        toast('CSV сохранён');
    }

    function exportJson() {
        if (!lastResult?.products?.length) {
            toast('Нет данных для экспорта');
            return;
        }
        const data = lastResult.products.map(product => ({
            title: product.title,
            brand: product.brand,
            model: product.model,
            url: product.href,
            official: product.official,
            local: product.specs.map(s => ({
                group: s.group,
                name: s.name,
                value: s.value
            })),
            comparison: product.rows.map(row => ({
                name: row.name,
                ours: row.ours,
                official: row.off,
                originalName: row.offOriginalName,
                code: row.code,
                status: row.status,
                notes: row.notes,
                items: row.items,
                missing: row.missing
            }))
        }));

        download(
            'Philips-TV-diagnostics.json',
            JSON.stringify({
                version: VERSION,
                date: new Date().toISOString(),
                products: data
            }, null, 2),
            'application/json;charset=utf-8'
        );
        toast('JSON сохранён');
    }

    /* =========================================================
       22. СТИЛИ ПОДСВЕТКИ НА СТРАНИЦЕ
    ========================================================= */

    GM_addStyle(`
        [data-pt-compare] {
            --pt-mark:#8495a4;
            box-shadow:inset 3px 0 var(--pt-mark);
            cursor:pointer;
        }
        [data-pt-compare="ok"] { --pt-mark:#13905e; }
        [data-pt-compare="diff"] { --pt-mark:#d83346; background-color:#fff0f2; }
        [data-pt-compare="partial"],[data-pt-compare="ambiguous"],[data-pt-compare="unknown"] { --pt-mark:#bd7405; }
        [data-pt-compare]:hover,[data-pt-compare]:focus-visible { outline:2px solid var(--pt-mark); outline-offset:-2px; }
        .subslide-compare__cell[data-pt-compare] { position:relative; }
        .subslide-compare__cell[data-pt-compare]::before {
            content:"?"; position:absolute; left:4px; top:3px; pointer-events:none;
            color:var(--pt-mark); font:700 11px/12px Arial,sans-serif;
        }
        .subslide-compare__cell[data-pt-compare="ok"]::before { content:"✓"; }
        .subslide-compare__cell[data-pt-compare="diff"]::before { content:"×"; }
        .subslide-compare__cell[data-pt-compare="partial"]::before { content:"≈"; }

        .pt361-value-wrap {
            display:flex !important;
            flex-direction:column !important;
            align-items:stretch !important;
            justify-content:flex-start !important;
            width:100% !important;
            max-width:100% !important;
            min-width:0 !important;
            padding:4px 0 !important;
            margin:0 !important;
            gap:6px !important;
            text-align:left !important;
            box-sizing:border-box !important;
            background:transparent !important;
            border:0 !important;
            box-shadow:none !important;
        }

        .pt361-single {
            display:flex !important;
            align-items:center !important;
            justify-content:space-between !important;
            gap:10px !important;
            box-sizing:border-box !important;
            width:100% !important;
            min-width:0 !important;
            max-width:100% !important;
            min-height:30px !important;
            padding:6px 10px !important;
            border:0 !important;
            border-radius:7px !important;
            margin:2px 0 !important;
            box-shadow:none !important;
            text-align:left !important;
        }

        .pt361-single-text {
            display:block !important;
            flex:1 1 auto !important;
            min-width:0 !important;
            text-align:left !important;
            line-height:1.45 !important;
            overflow-wrap:anywhere !important;
            margin:0 !important;
            padding:0 !important;
            font-size:inherit !important;
            font-weight:inherit !important;
            background:none !important;
            border:0 !important;
        }

        .pt361-single.pt361-ok { background:#edf9f1 !important; }
        .pt361-single.pt361-diff { background:#fff0f0 !important; }
        .pt361-single.pt361-partial { background:#fff8e8 !important; }
        .pt361-single.pt361-unknown { background:#f8f3ff !important; }
        .pt361-single.pt361-only_ours { background:#f4f7f9 !important; }
        .pt361-single.pt361-ambiguous { background:#fffbe9 !important; }

        .pt361-line {
            display:flex !important;
            align-items:flex-start !important;
            gap:8px !important;
            width:100% !important;
            max-width:100% !important;
            min-width:0 !important;
            box-sizing:border-box !important;
            margin:0 !important;
            padding:7px 10px !important;
            border:0 !important;
            border-radius:7px !important;
            box-shadow:none !important;
            text-align:left !important;
            font-size:12px !important;
            font-weight:500 !important;
            line-height:1.45 !important;
            white-space:normal !important;
            overflow-wrap:anywhere !important;
            cursor:pointer !important;
        }

        .pt361-line:hover { filter:brightness(.97) !important; }

        .pt361-line-icon {
            display:inline-flex !important;
            flex:0 0 18px !important;
            justify-content:center !important;
            align-items:center !important;
            width:18px !important;
            height:18px !important;
            border-radius:50% !important;
            font-weight:800 !important;
            line-height:1 !important;
            font-size:11px !important;
            padding:0 !important;
            margin:1px 0 0 !important;
        }

        .pt361-line-text {
            display:block !important;
            flex:1 1 auto !important;
            min-width:0 !important;
            text-align:left !important;
            overflow-wrap:anywhere !important;
            white-space:normal !important;
            line-height:1.45 !important;
            padding:0 !important;
            margin:0 !important;
        }

        .pt361-line-ok { background:#eaf8ef !important; color:#17643c !important; }
        .pt361-line-ok .pt361-line-icon { background:#c7ecd5 !important; color:#126d39 !important; }

        .pt361-line-unknown { background:#fff5e1 !important; color:#92600e !important; }
        .pt361-line-unknown .pt361-line-icon { background:#ffe5ad !important; color:#956103 !important; }

        .pt361-line-diff { background:#fff0f0 !important; color:#a9212e !important; }
        .pt361-line-diff .pt361-line-icon { background:#ffd3d7 !important; color:#ac1e2c !important; }

        button.pt361-status-button {
            all:initial !important;
            display:inline-flex !important;
            flex:0 0 22px !important;
            align-items:center !important;
            justify-content:center !important;
            width:22px !important;
            min-width:22px !important;
            max-width:22px !important;
            height:22px !important;
            min-height:22px !important;
            max-height:22px !important;
            border-radius:50% !important;
            box-sizing:border-box !important;
            border:0 !important;
            outline:0 !important;
            box-shadow:none !important;
            padding:0 !important;
            margin:0 !important;
            font-family:Arial,sans-serif !important;
            font-size:12px !important;
            font-weight:800 !important;
            line-height:1 !important;
            cursor:pointer !important;
            position:static !important;
            transform:none !important;
        }

        button.pt361-status-button::before,
        button.pt361-status-button::after {
            content:none !important;
            display:none !important;
        }

        button.pt361-status-button:hover { filter:brightness(.92) !important; }
        button.pt361-status-button:focus-visible { outline:2px solid #4288ba !important; outline-offset:2px !important; }

        button.pt361-status-button.pt361-ok { background:#ccefd9 !important; color:#157844 !important; }
        button.pt361-status-button.pt361-diff { background:#ffd6db !important; color:#b52132 !important; }
        button.pt361-status-button.pt361-partial { background:#ffe6b0 !important; color:#9b6300 !important; }
        button.pt361-status-button.pt361-unknown { background:#eadbff !important; color:#7541af !important; }
        button.pt361-status-button.pt361-only_ours { background:#e3e9ef !important; color:#5c7186 !important; }
        button.pt361-status-button.pt361-ambiguous { background:#ffedaf !important; color:#927000 !important; }

        button.pt361-extra {
            all:initial !important;
            display:inline-flex !important;
            align-self:flex-start !important;
            align-items:center !important;
            justify-content:flex-start !important;
            box-sizing:border-box !important;
            max-width:100% !important;
            padding:6px 10px !important;
            margin:2px 0 0 !important;
            border:0 !important;
            box-shadow:none !important;
            border-radius:6px !important;
            background:#edf5ff !important;
            color:#286896 !important;
            font-family:Arial,sans-serif !important;
            font-size:11px !important;
            font-weight:600 !important;
            line-height:1.35 !important;
            white-space:normal !important;
            text-align:left !important;
            cursor:pointer !important;
        }

        button.pt361-extra:hover { background:#dceeff !important; }
        button.pt361-extra::before,
        button.pt361-extra::after { content:none !important; display:none !important; }
    `);

    /* =========================================================
       23. ИНТЕРФЕЙС ПАНЕЛИ (SHADOW DOM)
    ========================================================= */

    const host = document.createElement('div');
    host.id = 'pt361-root';
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });

    shadow.innerHTML = `
        <style>
            :host {
                all:initial;
                font-family:"Segoe UI",Arial,sans-serif;
                color:#deebfa;
                font-size:13px;
                line-height:1.45;
            }
            * { box-sizing:border-box; }
            button,input { font-family:inherit; }
            button { cursor:pointer; transition:background .15s,border-color .15s; }
            button:hover { filter:brightness(1.08); }
            button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible { outline:2px solid #a3d8ff; outline-offset:2px; }
            button:disabled { opacity:.5; cursor:default; }
            a { color:#91c9ff; text-decoration:none; }

            #toggle {
                position:fixed;
                z-index:2147483638;
                right:18px;
                bottom:18px;
                display:flex;
                align-items:center;
                gap:10px;
                padding:12px 18px;
                border:1px solid #6185ac;
                border-radius:30px;
                background:linear-gradient(135deg,#1c4066,#142d49);
                color:#f0f6ff;
                font-size:13px;
                font-weight:700;
                box-shadow:0 9px 35px #0005;
            }
            #led {
                width:10px;
                height:10px;
                border-radius:50%;
                background:#7ea9ce;
            }

            #panel {
                position:fixed;
                z-index:2147483639;
                right:16px;
                bottom:72px;
                width:min(1040px,calc(100vw - 32px));
                height:min(88vh,920px);
                display:none;
                flex-direction:column;
                background:#142b46;
                border:1px solid #567da4;
                border-radius:16px;
                overflow:hidden;
                box-shadow:0 25px 90px #0009;
            }
            #panel.open { display:flex; }
            /* Slightly reduce only the checker UI brightness, not the website. */
            #panel, #toggle, #modalBody, #toast { filter:brightness(.9); }

            .header {
                display:flex;
                gap:8px;
                align-items:center;
                flex-wrap:wrap;
                padding:12px 15px;
                background:#1c4066;
                border-bottom:1px solid #42678a;
            }
            .logo {
                padding:7px 9px;
                background:linear-gradient(135deg,#316b9e,#235583);
                color:#ffffff;
                font-size:12px;
                font-weight:900;
                border-radius:9px;
            }
            .title { font-size:14px; font-weight:800; margin-right:4px; }
            .version {
                padding:3px 8px;
                background:#183553;
                border:1px solid #7098bd;
                border-radius:12px;
                font-size:10px;
                color:#b6cde4;
            }

            .btn {
                padding:8px 12px;
                font-size:12px;
                font-weight:700;
                color:#e6f1ff;
                background:#23496f;
                border:1px solid #7098bd;
                border-radius:9px;
            }
            .btn.primary,.btn.active {
                background:#0065b3;
                color:#ffffff;
                border-color:#0065b3;
            }
            .btn.red {
                background:#532832;
                border-color:#9c3b48;
                color:#ffb7bd;
            }
            .btn.small { padding:6px 10px; font-size:11px; }
            #close { margin-left:auto; }

            #content { flex:1; overflow:auto; padding:14px 16px; }
            #content::-webkit-scrollbar,
            #modalBody::-webkit-scrollbar { width:10px; height:10px; }
            #content::-webkit-scrollbar-thumb,
            #modalBody::-webkit-scrollbar-thumb { background:#6d96bb; border-radius:10px; }
            #content::-webkit-scrollbar-track { background:#142b46; }

            .card {
                padding:14px 16px;
                background:#15304d;
                border:1px solid #385b7e;
                border-radius:12px;
                margin-bottom:12px;
            }
            .card-title {
                font-weight:800;
                color:#f3f7ff;
                font-size:14.5px;
                margin:0 0 8px;
                overflow-wrap:anywhere;
            }
            .muted {
                color:#b0c7e2;
                font-size:11.5px;
                line-height:1.5;
                margin:3px 0;
                overflow-wrap:anywhere;
            }
            .muted b { color:#e3efff; }

            .summary-bar {
                display:flex;
                flex-wrap:wrap;
                gap:10px 20px;
                padding:11px 14px;
                margin:0 0 12px;
                background:#17314f;
                border:1px solid #41668d;
                border-radius:10px;
                font-size:12px;
                font-weight:600;
            }

            .urlrow { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
            .urlrow input {
                min-width:180px;
                flex:1;
                padding:9px 10px;
                color:#e5efff;
                background:#122941;
                border:1px solid #6e90ad;
                border-radius:9px;
                font-size:12px;
                outline:none;
            }
            .urlrow input:focus { border-color:#a3d8ff; }

            .chips { display:flex; gap:7px; flex-wrap:wrap; margin:11px 0 14px; }
            .chip {
                display:flex;
                gap:6px;
                align-items:center;
                padding:6px 10px;
                font-size:11px;
                font-weight:700;
                border-radius:9px;
                background:#15304d;
                border:1px solid #7098bd;
                color:#d0e1f4;
            }
            .chip.selected { outline:2px solid currentColor; outline-offset:1px; }

            .progress-track {
                background:#122941;
                height:8px;
                border-radius:8px;
                overflow:hidden;
                margin:8px 0;
            }
            .progress-value {
                height:100%;
                border-radius:8px;
                background:linear-gradient(90deg,#287fc7,#63b8f2);
            }
            .progress-text {
                display:flex;
                justify-content:space-between;
                gap:12px;
                font-size:12px;
                font-weight:600;
                color:#c0d8f0;
            }

            .table-box {
                overflow:auto;
                border:1px solid #385b7e;
                border-radius:10px;
                margin-bottom:12px;
            }
            table {
                width:100%;
                border-collapse:collapse;
                font-size:12px;
                table-layout:fixed;
            }
            th {
                text-align:left;
                background:#24476b;
                color:#bfd6ee;
                padding:10px 12px;
                font-size:10.5px;
                text-transform:uppercase;
                letter-spacing:.035em;
            }
            td {
                vertical-align:top;
                padding:10px 12px;
                border-top:1px solid #355672;
                overflow-wrap:anywhere;
                white-space:normal;
                line-height:1.45;
                color:#dce9fa;
                text-align:left;
            }
            tr:hover td { background:#17314f; }

            .field { color:#f2f7ff; font-weight:600; }
            .original {
                color:#a9c4dd;
                font-size:10px;
                margin-top:4px;
                line-height:1.35;
            }

            .status {
                display:inline-flex;
                align-items:center;
                justify-content:center;
                gap:5px;
                padding:5px 9px;
                background:#142b46;
                border:1px solid currentColor;
                border-radius:8px;
                font-size:10.5px;
                font-weight:700;
                max-width:100%;
                white-space:normal;
                line-height:1.25;
            }

            .item {
                padding:5px 8px;
                margin:0 0 4px;
                border-radius:6px;
                font-size:11.5px;
                line-height:1.4;
            }
            .item.ok { color:#97edbf; background:#123b2d; }
            .item.diff { color:#ffd49b; background:#3d2f18; }
            .item.new { color:#9ed8ff; background:#102f49; }

            .extra-pill {
                display:inline-flex;
                padding:4px 8px;
                background:#10354b;
                border-radius:6px;
                color:#85ceff;
                font-size:10.5px;
                font-weight:600;
                margin-top:3px;
            }

            .warning {
                padding:11px 14px;
                border-radius:10px;
                border:1px solid #8b6829;
                background:#382d1d;
                color:#ffd895;
                font-size:12px;
                margin:10px 0;
            }
            .success {
                padding:11px 14px;
                border:1px solid #236846;
                background:#103527;
                border-radius:10px;
                color:#9feec1;
                margin:10px 0;
            }

            .actions { display:flex; gap:8px; flex-wrap:wrap; margin:12px 0; }

            .footer {
                display:flex;
                flex-wrap:wrap;
                align-items:center;
                gap:8px;
                padding:11px 15px;
                background:#1c4066;
                border-top:1px solid #42678a;
            }

            .log {
                max-height:340px;
                overflow:auto;
                white-space:pre-wrap;
                overflow-wrap:anywhere;
                font-size:10.5px;
                color:#b4cbe3;
                background:#122941;
                padding:12px;
                border-radius:8px;
                font-family:Consolas,monospace;
            }

            details {
                margin:11px 0;
                background:#15304d;
                border:1px solid #385b7e;
                border-radius:10px;
                overflow:hidden;
            }
            summary {
                padding:11px 14px;
                font-size:12px;
                font-weight:700;
                color:#b9d8f5;
                cursor:pointer;
            }

            .empty { padding:26px; text-align:center; color:#acc5e0; }

            #modal {
                display:none;
                position:fixed;
                inset:0;
                z-index:2147483646;
                align-items:center;
                justify-content:center;
                padding:15px;
                background:#0008;
            }
            #modal.open { display:flex; }
            #modalBody {
                width:min(660px,95vw);
                max-height:85vh;
                overflow:auto;
                padding:20px;
                background:#15304d;
                border:1px solid #557da5;
                border-radius:16px;
                box-shadow:0 25px 80px #0009;
            }

            .value-box {
                padding:11px 13px;
                background:#122941;
                border-left:3px solid #65baff;
                border-radius:8px;
                margin:5px 0 12px;
                color:#e8f0ff;
                white-space:normal;
                line-height:1.5;
                overflow-wrap:anywhere;
            }

            .proof-box {
                padding:8px 11px;
                background:#10372d;
                color:#a8efcb;
                border-radius:8px;
                margin:6px 0;
                line-height:1.45;
                font-size:11.5px;
            }
            .proof-box span {
                display:block;
                color:#80b7a1;
                margin-top:3px;
                font-size:10px;
            }

            .search-link {
                display:inline-flex;
                align-items:center;
                justify-content:center;
                color:#a5dbff;
                border:1px solid #5f89af;
                border-radius:8px;
                background:#1d4167;
                padding:8px 12px;
                font-size:11.5px;
                font-weight:700;
                text-decoration:none;
            }
            .search-link:hover { background:#245681; }

            #toast {
                display:none;
                position:fixed;
                z-index:2147483647;
                bottom:25px;
                left:50%;
                transform:translateX(-50%);
                padding:12px 18px;
                background:#1c4066;
                border:1px solid #80bfff;
                border-radius:11px;
                font-size:13px;
                font-weight:700;
                color:#f0f6ff;
                box-shadow:0 12px 40px #0007;
            }
            #toast.open { display:block; }

            .loader {
                width:24px;
                height:24px;
                border:3px solid #456d93;
                border-top-color:#77c5ff;
                border-radius:50%;
                animation:spin .7s linear infinite;
                margin:14px auto;
            }
            @keyframes spin { to { transform:rotate(360deg); } }

            .compareTabs { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px; }
            .compareTabs button { max-width:100%; overflow-wrap:anywhere; }
            #panel {max-height:calc(100dvh - 82px)}
            @media(max-width:650px) {
                .header,.footer {padding:6px; gap:4px; flex-wrap:wrap}
                .header .btn,.footer .btn {padding:5px 7px;font-size:11px}
                .urlrow input {min-width:0;flex-basis:100%}
                .card {padding:10px}
                #panel { right:6px; bottom:70px; width:calc(100vw - 12px); }
                #content { padding:9px; }
                table { min-width:620px; }
            }
            .bxBar {display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:12px 0;padding:12px;background:#1b3c60;border-radius:10px;color:#e4efff}
            .bxBar label, .bxPick {cursor:pointer;display:inline-flex;align-items:center;gap:6px}
            .bxBar input,.bxPick input {width:17px;height:17px;accent-color:#6dbaff;cursor:pointer}
            #bxEditor {display:block;width:100%;margin:8px 0;background:#122941;color:white;padding:10px;border:1px solid #719bc1;border-radius:6px}
            .bxPick {margin-top:7px;color:#a8d3ff;font-size:12px;overflow-wrap:anywhere}
            [data-bx-edit],[data-bx-jump],[data-bx-copy] {margin-top:6px}
            .bxRecommend {border-left:3px solid #6dbaff;padding:5px 7px;margin-top:6px;color:#a8d3ff;background:#1b3c60;border-radius:4px}
            .bxBar a[aria-current=page] {border-color:#6dbaff;color:#a8d3ff}
        </style>

        <button id="toggle">
            <span id="led"></span>
            <span id="toggleText">Сверка TV v${VERSION}</span>
        </button>

        <div id="panel">
            <div class="header">
                <div class="logo">TV</div>
                <div class="title">PHILIPS-TV СВЕРКА</div>
                <span class="version">v${VERSION}</span>
                <button class="btn primary" id="run">Запустить</button>
                <button class="btn red" id="stop" disabled>Стоп</button>
                <button class="btn" id="translate">Перевод</button>
                <button class="btn" id="reader">Reader</button>
                <button class="btn" id="close">✕</button>
            </div>

            <div id="content"></div>

            <div class="footer">
                <button class="btn small" id="csv">Скачать CSV</button>
                <button class="btn small" id="json">JSON</button>
                <button class="btn small" id="copylog">Копировать диагностику</button>
                <button class="btn small" id="rerun">Перепроверить</button>
                <button class="btn small" id="clear">Сброс кэша</button>
            </div>
        </div>

        <div id="modal"><div id="modalBody"></div></div>
        <div id="toast"></div>
    `;

    const $ = id => shadow.getElementById(id);
    let toastTimer = null;

    function toast(message) {
        $('toast').textContent = message;
        $('toast').classList.add('open');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => $('toast').classList.remove('open'), 3000);
    }

    function setStatus(text, color = '#6993a4') {
        $('toggleText').textContent = text;
        $('led').style.background = color;
    }

    function setContent(html) {
        $('content').innerHTML = html;
    }

    function setBusy(busy) {
        $('run').disabled = busy;
        $('rerun').disabled = busy;
        $('clear').disabled = busy;
        $('stop').disabled = !busy;
        $('reader').disabled = busy;
    }

    function syncSettings() {
        $('translate').classList.toggle('active', showTranslation);
        $('reader').classList.toggle('active', useReader);
    }

    function currentProductForRow(row) {
        if (!lastResult?.products) return null;
        return lastResult.products.find(p => p.rows.includes(row)) || lastResult.products[0];
    }

    function renderCompactItems(row) {
        const itemsHtml = (row.items || []).map(item =>
            `<div class="item ${item.ok ? 'ok' : 'diff'}">${item.ok ? '✓' : '?'} ${esc(item.text)}</div>`
        ).join('');
        const extraHtml = row.missing?.length
            ? `<div class="extra-pill">+ Ещё у производителя: ${row.missing.length}</div>`
            : '';
        return itemsHtml + extraHtml;
    }

    function showDetails(row) {
        const state = STATUS[row.status];
        const translated = translate(row.off);
        const product = currentProductForRow(row);

        const confirmedItems = (row.items || []).filter(item => item.ok && item.evidence);
        const proofHtml = confirmedItems.length
            ? `<div class="muted" style="margin-top:12px">ПОДТВЕРЖДЕНИЯ ПРОИЗВОДИТЕЛЯ</div>` +
              confirmedItems.map(item =>
                  `<div class="proof-box">✓ ${esc(item.text)}<span>${esc(item.evidence)}</span><span>${esc(item.method || '')}</span></div>`
              ).join('')
            : '';

        const missingHtml = row.missing?.length
            ? `<div class="muted" style="margin-top:12px">ДОПОЛНИТЕЛЬНО У ПРОИЗВОДИТЕЛЯ (${row.missing.length})</div>` +
              row.missing.map(item => {
                  const tr = translate(item);
                  return `<div class="item new">+ ${esc(tr)}${tr !== item ? `<div class="original">${esc(item)}</div>` : ''}</div>`;
              }).join('')
            : '';

        let searchHtml = '';
        if (
            product?.model &&
            ['partial', 'unknown', 'only_ours', 'ambiguous', 'diff'].includes(row.status)
        ) {
            const brandTitle = BRANDS[product.brand]?.title || '';
            const query = [brandTitle, '"' + product.model + '"', row.name, row.ours].join(' ');
            const officialQuery = [
                '"' + product.model + '"',
                row.name,
                product.brand === 'philips'
                    ? '(site:philips.co.uk OR site:philips.bg OR site:philips.com OR site:philips.ie OR site:philips.ua)'
                    : 'site:' + (BRANDS[product.brand]?.hosts[0] || '')
            ].join(' ');
            const manualQuery = ['"' + product.model + '"', row.name, 'filetype:pdf'].join(' ');

            searchHtml = `
                <div class="muted" style="margin-top:14px">УТОЧНИТЬ В ИНТЕРНЕТЕ</div>
                <div class="actions">
                    <a class="search-link" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=${encodeURIComponent(officialQuery)}">Официальные сайты</a>
                    <a class="search-link" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=${encodeURIComponent(manualQuery)}">Инструкция PDF</a>
                    <a class="search-link" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=${encodeURIComponent(query)}">Поиск в Google</a>
                </div>
            `;
        }

        $('modalBody').innerHTML = `
            ${lastResult?.compareMode ? '<div class="muted">'+esc(product.title)+'</div>' : ''}
            <div class="card-title">${esc(row.name)}</div>
            <div style="color:${state.color};font-weight:800">${state.icon} ${esc(state.title)}</div>

            <div class="muted" style="margin-top:14px">У НАС</div>
            <div class="value-box">${esc(row.ours || '—')}</div>

            <div class="muted">ОФИЦИАЛЬНОЕ НАЗВАНИЕ</div>
            <div class="value-box">${esc(row.offOriginalName || row.offName || '—')}</div>

            <div class="muted">ОФИЦИАЛЬНОЕ ЗНАЧЕНИЕ</div>
            <div class="value-box">${esc(row.off || '—')}</div>

            ${translated && translated !== row.off
                ? `<div class="muted">ПЕРЕВОД</div><div class="value-box">${esc(translated)}</div>`
                : ''}

            ${row.code ? `<div class="muted">Код Philips: <b>${esc(row.code)}</b></div>` : ''}
            ${row.items?.length ? `<div class="muted" style="margin-top:10px">ПРОВЕРКА ПУНКТОВ</div>${renderCompactItems(row)}` : ''}
            ${proofHtml}
            ${missingHtml}
            ${(row.notes || []).map(note => `<div class="muted">${esc(note)}</div>`).join('')}
            ${searchHtml}

            <div class="actions">
                <button class="btn primary" id="copyOriginal">Копировать оригинал</button>
                <button class="btn" id="copyTranslated">Копировать перевод</button>
                <button class="btn" id="modalClose">Закрыть</button>
            </div>
        `;

        $('modal').classList.add('open');

        $('modalBody').scrollTop=0;
        $('copyOriginal').onclick = () => {
            copyText(row.off || '');
            toast('Оригинал скопирован');
        };
        $('copyTranslated').onclick = () => {
            copyText(translated || '');
            toast('Перевод скопирован');
        };
        $('modalClose').onclick = closeDetails;
    }

    function closeDetails() {
        $('modal').classList.remove('open');
    }

    function renderOfficialValue(row) {
        const value = row.off || '—';
        const translated = translate(value);
        if (showTranslation && translated && translated !== value) {
            return `${esc(translated)}<div class="original">${esc(value)}</div>`;
        }
        return esc(value);
    }

    function renderStats(rows) {
        const stats = statistics(rows);
        const activeRows = rows.filter(r => r.local);
        const confirmed = activeRows.filter(r => r.status === 'ok').length;
        const contradictions = activeRows.filter(r => r.status === 'diff').length;
        const unresolved = activeRows.filter(r =>
            ['unknown', 'partial', 'only_ours', 'ambiguous'].includes(r.status)
        ).length;
        const extras = activeRows.reduce((sum, r) => sum + (r.missing?.length || 0), 0);

        const chips = Object.entries(STATUS).map(([key, state]) =>
            `<button class="chip ${currentFilter === key ? 'selected' : ''}" data-filter="${key}" style="color:${state.color};border-color:${state.color}66">${state.icon} ${esc(state.title)} <b>${stats.counts[key]}</b></button>`
        ).join('');

        return `
            <div class="summary-bar">
                <span style="color:#8de9b6">✓ Подтверждено: ${confirmed}</span>
                <span style="color:#ff939c">✕ Противоречия: ${contradictions}</span>
                <span style="color:#ffd28a">? Уточнить: ${unresolved}</span>
                <span style="color:#8bcfff">+ Дополнительно: ${extras}</span>
            </div>
            <div class="progress-text">
                <span>Полнота проверки: ${stats.checked} из ${stats.total}</span>
                <span>${stats.coverage}%</span>
            </div>
            <div class="progress-track">
                <div class="progress-value" style="width:${stats.coverage}%"></div>
            </div>
            <div class="chips">
                <button class="chip ${currentFilter === 'all' ? 'selected' : ''}" data-filter="all">Все ${rows.length}</button>
                <button class="chip ${currentFilter === 'issues' ? 'selected' : ''}" data-filter="issues">Требуют внимания</button>
                ${chips}
            </div>
        `;
    }

    function filteredRows(rows) {
        if (bxAdmin && currentFilter==='transfer') return rows.filter(r=>r.bxNext!=null);
        if (bxAdmin && currentFilter==='pending') return rows.filter(r=>r.local?.bx && r.status!=='ok' && !bxMarked(r,lastResult.products[0]));
        if (currentFilter === 'all') return rows;
        if (currentFilter === 'issues') return rows.filter(r => r.status !== 'ok');
        return rows.filter(r => r.status === currentFilter);
    }

    const DETAILS_ROWS = [];

    function bxBar() {
        const product=lastResult.products[0], issues=product.rows.filter(r=>r.local?.bx && r.status!=='ok'), done=issues.filter(r=>bxMarked(r,product)).length;
        return '<div class="bxBar"><b>Исправление характеристик · '+done+' из '+issues.length+' проверено</b><button class="btn small" data-filter="pending">Не отмеченные</button><button class="btn small" id="bxRefresh">Обновить значения формы</button><button class="btn small" data-filter="transfer">К переносу</button><label><input id="bxAll" type="checkbox">Все доступные по фильтру</label>'+
            '<button class="btn primary" id="bxBatch">Проверить выбранные</button><button class="btn" id="bxUndo" '+(bxUndo.length?'':'disabled')+'>Отменить перенос</button>'+
            '<span>Сохранение вручную в Битриксе</span></div>';
    }

    function bxQueueHtml() {
        const queue=bxQueue(), id=bxId();
        if(!queue.length) return '';
        return '<div class="bxBar"><b>Товары последней сверки</b>'+queue.map((p,i)=>
            '<a class="btn small" '+(p.id===id?'aria-current="page"':'')+' href="'+esc(bxHref(p.id))+'" target="_blank" rel="noopener">'+esc((i+1)+'. '+p.model)+'</a>').join('')+'</div>';
    }
    function renderTable(rows) {
        const list = filteredRows(rows);
        if (!list.length) {
            return `<div class="empty">В выбранном разделе нет характеристик.</div>`;
        }

        const html = list.map(row => {
            const state = STATUS[row.status];
            const index = DETAILS_ROWS.length;
            DETAILS_ROWS.push(row);

            const groups = unique([row.group, ...(row.duplicateGroups || [])].filter(Boolean));
            const metaLine = [groups.join(' · '), row.code].filter(Boolean).join(' · ');

            const pick = bxAdmin && row.bxNext!=null ? '<br><label class="bxPick"><input type="checkbox" data-bx-pick="'+index+'">Внести '+esc(bxValue(row.local.bx,row.bxNext))+'</label>' : '';
            const product=bxAdmin?lastResult.products[0]:null;
            const edit = bxAdmin && row.local?.bx ? (!row.local.bx.manual ? '<br><button type="button" class="btn small" data-bx-edit="'+index+'">'+(pick?'Внести…':'Править…')+'</button>' : '')+
                (row.off?'<br><button type="button" class="btn small" data-bx-copy="'+index+'">'+(row.bxNext!=null?'Копировать значение':'Копировать источник')+'</button>':'')+
                (row.status!=='ok'?'<br><label class="bxPick"><input type="checkbox" data-bx-mark="'+index+'" '+(bxMarked(row,product)?'checked':'')+'>Проверено</label>':'') : '';
            const anchor=bxAdmin && row.local?.bx?'<br><button type="button" class="btn small" data-bx-jump="'+index+'">↗ К полю</button>':'';
            const recommendation=bxAdmin && row.bxNext!=null?'<div class="bxRecommend">Внести: '+esc(bxCopyValue(row))+'</div>':'';
            return `<tr>` +
                `<td class="field">${esc(row.name)}${metaLine ? `<div class="original">${esc(metaLine)}</div>` : ''}${anchor}</td>` +
                `<td>${row.items?.length ? renderCompactItems(row) : esc(row.ours || '—')}${pick}</td>` +
                `<td>${renderOfficialValue(row)}${recommendation}${row.offOriginalName && keyNorm(row.offOriginalName) !== keyNorm(row.name) ? `<div class="original">${esc(row.offOriginalName)}</div>` : ''}</td>` +
                `<td><button class="status" style="color:${state.color}" data-details="${index}">${state.icon} ${esc(state.title)}</button>${edit}</td>` +
                `</tr>`;
        }).join('');

        return `
            <div class="table-box">
                <table>
                    <thead>
                        <tr>
                            <th style="width:25%">Характеристика</th>
                            <th style="width:25%">У нас</th>
                            <th style="width:33%">Официальный сайт</th>
                            <th style="width:17%">Статус</th>
                        </tr>
                    </thead>
                    <tbody>${html}</tbody>
                </table>
            </div>
        `;
    }

    function renderOfficialFields(fields) {
        if (!fields?.length) return '';
        const rows = fields.map(field =>
            `<tr>` +
            `<td>${esc(field.originalName)}${field.group ? `<div class="original">${esc(field.group)}</div>` : ''}</td>` +
            `<td>${esc(field.canonical)}${!field.id ? `<div class="original">Нет в словаре</div>` : ''}</td>` +
            `<td>${esc(field.value)}</td>` +
            `<td>${esc(field.code || '—')}<div class="original">${esc(field.source)}</div></td>` +
            `</tr>`
        ).join('');

        return `
            <details>
                <summary>Все полученные официальные характеристики (${fields.length})</summary>
                <div class="table-box">
                    <table>
                        <thead>
                            <tr>
                                <th>Оригинал</th>
                                <th>Распознано как</th>
                                <th>Значение</th>
                                <th>Код / источник</th>
                            </tr>
                        </thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            </details>
        `;
    }

    const REQUIRED_TV_FIELDS = [
        ['tcl_family','Линейка','tcl'],['hdmi_count','HDMI'],['hdmi_features','Характеристики HDMI'],['picture_processor','Процессор'],
        ['motion_processing','Улучшение динамического изображения'],['filmmaker','Режиссёрский режим'],
        ['tv_высокий контраст','Высокий контраст'],['tv_оттенки серого','Оттенки серого'],['tv_инверсия цветов','Инверсия цветов'],
        ['tcl_shape','Плоский / изогнутый'],['panel','Тип экрана'],['backlight','Тип подсветки'],['stand_color','Цвет подставки'],
        ['view_angle','Угол обзора, °'],['dlg_rate','Технология DLG, Гц','tcl'],['vrr_range','Переменная частота обновления, Гц'],
        ['art_store','Магазин Искусства','samsung'],['karaoke_mic','Караоке микрофон','samsung'],['gamebar','Игровая панель'],['game_optimizer','Оптимизация игры'],
        ['hdmi_arc','HDMI с каналом возврата звука'],['bt_audio','Передача звука по Bluetooth'],['energy_sdr','Класс энергоэффективности SDR'],
        ['light_sensor','Датчик освещенности'],['height','Высота'],['width','Ширина'],['depth','Глубина']
    ];
    function renderRequired(product) {
        if (!product.official?.ok) return '';
        const items=REQUIRED_TV_FIELDS.filter(([id,_,brand])=>!brand || product.brand===brand ||
            product.specs.some(s=>identifyField(s.name)?.id===id && !/^(?:—|-|нет данных)?$/.test(clean(s.value))))
            .map(([id,label])=>{
                const matches=product.rows.filter(r=>r.local && (identifyField(r.name)?.id===id ||
                    id==='energy_sdr'&&identifyField(r.name)?.id==='energy_class'));
                if (!matches.length) return {label,state:'Нет строки в карточке / сравнении',css:'#ffd28a'};
                const supplied=matches.filter(r=>r.ours&&!/^(?:—|-|n\/a|нет данных|не указано)$/i.test(clean(r.ours)));
                if (!supplied.length) return {label,state:'Поле пустое',css:'#ffd28a'};
                if (supplied.some(r=>r.status==='diff')) return {label,state:'Расхождение',css:STATUS.diff.color};
                if (supplied.some(r=>r.status==='ok')) return {label,state:'Подтверждено',css:STATUS.ok.color};
                if (supplied.some(r=>r.status==='partial')) return {label,state:'Частично подтверждено',css:STATUS.partial.color};
                return {label,state:'Нужно уточнение у производителя',css:STATUS.unknown.color};
            });
        const ok=items.filter(x=>x.state==='Подтверждено').length;
        return '<details><summary>Обязательные свойства · '+ok+' из '+items.length+' подтверждено</summary><div class="muted">Пустые и отсутствующие строки показаны для контроля. Это не означает, что функция поддерживается или должна быть заполнена без официального подтверждения.</div><div class="table-box"><table><tbody>'+
            items.map(x=>'<tr><td>'+esc(x.label)+'</td><td style="color:'+esc(x.css)+'">'+esc(x.state)+'</td></tr>').join('')+'</tbody></table></div></details>';
    }

    function renderProduct(product, index) {
        const official = product.official || {};
        const brandName = BRANDS[product.brand]?.title || 'Не определён';
        const manual = getManualUrl(product.brand, product.model);

        let sourceInfo = '';
        if (official.ok) {
            const sources = unique(official.fields.map(f => f.source?.startsWith('TCL · ') ? 'TCL' : f.source));
            sourceInfo = `
                <div class="muted">
                    Официальных полей: <b>${official.fields.length}</b>
                    · Распознано: <b>${official.recognized}</b>
                    ${official.fields.some(f => f.source === 'TCL · описание функций') ? '<br>Часть данных TCL взята из описания функций. Проверьте неполные данные вручную.' : ''}
                    ${product.brand !== 'philips' && !new URL(official.url).pathname.startsWith('/ru/')
                        ? '<br>Другой регион (' + esc(new URL(official.url).pathname.split('/')[1].toUpperCase()) + '). Комплектация может отличаться.' : ''}
                    · Источник: <b>${esc(sources.join(', '))}</b>
                    · Загрузка: <b>${official.cacheHit ? 'Кэш' : esc(official.source)}</b>
                </div>
                <div class="muted">
                    Официальная карточка:
                    <a href="${esc(official.url)}" target="_blank" rel="noopener noreferrer">${esc(official.url)}</a>
                </div>
                ${official.secondary?.url
                    ? `<div class="muted">Второй официальный источник: <a href="${esc(official.secondary.url)}" target="_blank" rel="noopener noreferrer">${esc(new URL(official.secondary.url).hostname)}</a> · Полей: <b>${official.secondary.fields.length}</b></div>`
                    : ''}
                ${official.regionConfirmed === false
                    ? `<div class="warning">Базовая модель совпадает, но региональная модификация не подтверждена.</div>`
                    : ''}
            `;
        }

        const matchedLocal = product.rows.filter(r => r.local && r.off).length;
        const localCount = product.rows.filter(r => r.local).length ||
            product.specs.filter(s => !SKIP.test(s.name)).length;

        return `
            <div class="card" data-ptn-model="${esc(product.title||product.model)}">
                <div class="card-title">${esc(product.title)}</div>
                ${!bxAdmin && product.adminId && official.ok ? `<a class="btn small" href="${esc(bxHref(product.adminId))}" target="_blank" rel="noopener">↗ Исправить в админке</a>` : ''}
                <div class="muted">
                    Бренд: <b>${esc(brandName)}</b>
                    · Модель: <b>${esc(product.model || '—')}</b>
                    · Наших уникальных полей: <b>${localCount}</b>
                    ${official.ok ? ' · Сопоставлено: <b>' + matchedLocal + ' из ' + localCount + '</b>' : ''}
                </div>
                ${sourceInfo}
                <div class="urlrow">
                    <input data-url="${index}" value="${esc(manual)}" placeholder="Точная ссылка на официальную карточку">
                    <button class="btn primary" data-save-url="${index}">Проверить URL</button>
                    <button class="btn" data-auto-url="${index}">Автопоиск</button>
                </div>
            </div>
            ${official.ok
                ? `${renderStats(product.rows)}${renderRequired(product)}${bxAdmin?bxBar():''}${renderTable(product.rows)}${renderOfficialFields(official.fields)}`
                : `<div class="warning">${esc(official.why || 'Не удалось получить характеристики')}
                    ${official.reference && isOfficialUrl(official.reference, product.brand)
                        ? `<br><a href="${esc(official.reference)}" target="_blank" rel="noopener noreferrer">Открыть источник производителя ↗</a>` : ''}</div>`}
        `;
    }


    function render() {
        if (!lastResult) return;
        DETAILS_ROWS.length = 0;

        const {products,compareMode} = lastResult;

        const nav = '';
        const hint = compareMode ? '<div class="muted" style="margin-bottom:10px">Сверены в том числе скрытые строки. Чтобы увидеть все отметки на сайте, отключите «Только отличия». Нажмите на ячейку для подробностей.</div>' : '';
        const html = nav + hint + (bxAdmin?bxQueueHtml():'') + products.map((product,index)=>
            renderProduct(product,index)).join('');

        setContent(`
            ${html}
            <details data-ptn-end>
                <summary>Диагностика и журнал загрузки (${LOG.length})</summary>
                <div class="log">${esc(LOG.join('\n'))}</div>
            </details>
        `);

        $('panel').ptnFields=products.map(p=>p.specs.map(f=>({name:f.name,node:f.compareCell||f.bx?.tr||f.valueEl||f.nameEl})).filter(f=>f.node?.isConnected));
        if (bxAdmin) bxBind();
        shadow.querySelectorAll('[data-filter]').forEach(button => {
            button.onclick = () => {
                const scrollTop = $('content').scrollTop;
                currentFilter = button.dataset.filter;
                render();
                $('content').scrollTop = scrollTop;
            };
        });

        shadow.querySelectorAll('[data-details]').forEach(button => {
            button.onclick = () => {
                const row = DETAILS_ROWS[Number(button.dataset.details)];
                if (row) showDetails(row);
            };
        });

        shadow.querySelectorAll('[data-save-url]').forEach(button => {
            button.onclick = () => {
                const index = Number(button.dataset.saveUrl);
                const product = lastResult.products[index];
                if (!product.brand || !product.model) {
                    toast('Сначала необходимо определить модель');
                    return;
                }
                const input = shadow.querySelector(`[data-url="${index}"]`);
                const url = clean(input.value);
                if (url && !isOfficialUrl(url, product.brand)) {
                    toast('Укажите официальный сайт производителя');
                    return;
                }
                setManualUrl(product.brand, product.model, url);
                runNow();
            };
        });

        shadow.querySelectorAll('[data-auto-url]').forEach(button => {
            button.onclick = () => {
                const index = Number(button.dataset.autoUrl);
                const product = lastResult.products[index];
                setManualUrl(product.brand, product.model, '');
                runNow();
            };
        });
    }

    function updateFinalStatus() {
        if (!lastResult?.products?.length) {
            setStatus('Нет данных', '#ffb547');
            return;
        }
        const failed = lastResult.products.filter(p => !p.official?.ok).length;
        const rows = lastResult.products.flatMap(p => p.rows);
        const stats = statistics(rows);

        if (failed === lastResult.products.length) {
            setStatus('Не проверено', '#ffb547');
            return;
        }
        if (stats.counts.diff > 0) {
            setStatus(stats.counts.diff + ' расхожд. · ' + stats.coverage + '%', '#ff626c');
            return;
        }
        if (
            failed ||
            stats.counts.partial ||
            stats.coverage < 100 ||
            stats.counts.unknown ||
            stats.counts.ambiguous
        ) {
            setStatus(
                'Проверено ' + stats.coverage + '%' + (failed ? ' · ошибок: ' + failed : ''),
                '#ffb547'
            );
            return;
        }
        if (!stats.total) {
            setStatus('Нет полей', '#ffb547');
            return;
        }
        if (stats.counts.only_official > 0) {
            setStatus('Подтверждено · +' + stats.counts.only_official, '#50b7ff');
            return;
        }
        setStatus('Подтверждено: ' + stats.counts.ok, '#35d58a');
    }

    /* =========================================================
       24. ОСНОВНОЙ ЗАПУСК
    ========================================================= */

    function progress(title, message) {
        setContent(`
            <div class="card">
                <div class="card-title">${esc(title)}</div>
                <div class="loader"></div>
                <div class="muted" style="text-align:center">${esc(message)}</div>
            </div>
        `);
    }

    function bxUseCached() {
        if (!bxAdmin || activeJob) return;
        try {
            const product=bxRead(), cached=bxCached(product);
            if(!cached) return toast('Нет свежей сверки для этой карточки. Нажмите «Запустить».');
            product.brand=cached.brand;product.model=cached.model;product.official=cached.official;
            bxBuild(product); lastResult={compareMode:false,products:[product]}; currentFilter='all';
            $('panel').classList.add('open'); bxPaint(product.rows); render(); updateFinalStatus();
        } catch(e) { toast(e.message); }
    }

    async function runNow() {
        if (activeJob) {
            toast('Проверка уже выполняется');
            return;
        }

        $('panel').classList.add('open');
        closeDetails();
        restoreOriginals();

        LOG.length = 0;

        lastResult = null;
        currentFilter = 'all';

        let job = createJob();
        const runStart = job.started;
        activeJob = job;
        setBusy(true);
        setStatus('Выполняется сверка…', '#ffb547');

        const compareMode = /\/compare(?:\/|$)/i.test(location.pathname);
        let products = [];

        try {
            log('[START] version=' + VERSION);
            log('[PAGE] ' + location.href);
            log('[MODE] ' + (compareMode ? 'compare' : 'product'));

            if (compareMode) {
                progress('Страница сравнения', 'Ожидаю загрузку списка товаров…');
                for (let i = 0; i < 12; i++) {
                    checkJob(job);
                    products = parseCompare();
                    if (products.length) break;
                    await sleep(600);
                }
            } else {
                products = [bxAdmin ? bxRead() : parseOurs(document)];
            }

            if (!products.length) {
                throw new Error('Товары для проверки не найдены');
            }

            for (let i = 0; i < products.length; i++) {
                if (compareMode && i && (!job.stopped || job.timedOut)) {
                    clearTimeout(job.timer);
                    job = createJob();
                    activeJob = job;
                }
                const product = products[i];
                product.rows = [];
                product.brand = detectBrand(product.specs, product.title, product.href);
                product.model = extractModel(product.brand, product.specs, product.title, product.href);

                const label =
                    (products.length > 1 ? `${i + 1}/${products.length} · ` : '') +
                    (product.model || product.title);

                log(
                    '[PRODUCT] title=' + product.title +
                    ' brand=' + product.brand +
                    ' model=' + product.model +
                    ' local=' + product.specs.length
                );

                if (job.stopped) {
                    product.official = { ok: false, why: job.reason };
                    continue;
                }
                if (!product.brand || !product.model) {
                    product.official = {
                        ok: false,
                        why: !product.brand
                            ? 'Не удалось определить бренд'
                            : 'Не удалось определить модель'
                    };
                    continue;
                }
                if (!product.specs.length) {
                    product.official = {
                        ok: false,
                        why: 'На странице не найдены характеристики товара'
                    };
                    continue;
                }

                const manual = getManualUrl(product.brand, product.model);

                try {
                    progress(label, 'Поиск официальной карточки…');
                    product.official = await loadOfficial(
                        product.brand,
                        product.model,
                        manual,
                        job,
                        message => progress(label, message)
                    );

                    if (product.official.ok) {
                        if (bxAdmin) bxBuild(product);
                        else {
                            product.rows = buildRows(product.specs, product.official.fields);
                            applySecondaryEvidence(product.rows, product.official);
                        }

                        const unmatched = product.rows.filter(r => r.local && !r.off).map(r => r.name);
                        log('[UNMATCHED] ' + unmatched.join(' | '));
                        const stats = statistics(product.rows);
                        log(
                            '[COMPARISON] model=' + product.model +
                            ' coverage=' + stats.coverage +
                            '% counts=' + JSON.stringify(stats.counts)
                        );
                    } else {
                        log('[RESULT ERROR] ' + product.official.why);
                    }
                } catch (e) {
                    product.official = { ok: false, why: String(e.message || e) };
                    log('[PRODUCT ERROR] ' + String(e.stack || e));
                }
            }

            lastResult = { compareMode, products };
            if (!bxAdmin && compareMode) bxRemember(products);

            for (const product of products) {
                if (product.official?.ok) highlightRows(product.rows);
            }

            log('[FINISHED] duration=' + ((Date.now() - runStart) / 1000).toFixed(1) + 's');
            render();
            updateFinalStatus();
        } catch (e) {
            log('[RUN ERROR] ' + String(e.stack || e));
            setContent(`
                <div class="warning">${esc(e.message || e)}</div>
                <details open>
                    <summary>Диагностика</summary>
                    <div class="log">${esc(LOG.join('\n'))}</div>
                </details>
            `);
            setStatus('Ошибка проверки', '#ff626c');
        } finally {
            clearTimeout(job.timer);
            for (const abort of [...job.handles]) {
                try { abort(); } catch {}
            }
            job.handles.clear();
            activeJob = null;
            setBusy(false);
        }
    }

    /* =========================================================
       25. ОБРАБОТЧИКИ И ИНИЦИАЛИЗАЦИЯ
    ========================================================= */

    $('toggle').onclick = () => $('panel').classList.toggle('open');
    $('close').onclick = () => $('panel').classList.remove('open');
    $('run').onclick = runNow;
    $('rerun').onclick = runNow;

    $('stop').onclick = () => {
        if (activeJob) {
            stopJob(activeJob);
            toast('Проверка остановлена');
        }
    };

    $('translate').onclick = () => {
        showTranslation = !showTranslation;
        GM_setValue('pt361_translation', showTranslation);
        syncSettings();
        if (lastResult && !activeJob) {
            if (bxAdmin) bxPaint(lastResult.products[0]?.rows || []);
            render();
        }
        toast(showTranslation ? 'Перевод включён' : 'Перевод выключен');
    };

    $('reader').onclick = () => {
        useReader = !useReader;
        GM_setValue('pt361_reader', useReader);
        syncSettings();
        toast(useReader ? 'Reader включён' : 'Reader выключен');
    };

    $('csv').onclick = exportCsv;
    $('json').onclick = exportJson;

    $('copylog').onclick = () => {
        copyText(diagnostics());
        toast('Диагностика скопирована');
    };

    $('clear').onclick = () => {
        if (activeJob) return;
        const removed = clearCache();
        toast('Удалено записей кэша: ' + removed);
        runNow();
    };

    $('modal').addEventListener('click', event => {
        if (event.target === $('modal')) closeDetails();
    });

    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeDetails();
    });

    function init() {
        syncSettings();

        setContent(`
            <div class="card">
                <div class="card-title">Philips-TV Spec Checker PRO</div>
                <div class="muted">
                    Версия: <b>${VERSION}</b><br>
                    Телевизоры <b>Philips, Samsung, LG и TCL</b>.
                </div>
                <div class="success">Готов к проверке характеристик.</div>
                ${bxAdmin?'<button class="btn primary" id="bxCached">Использовать последнюю сверку</button>'+bxQueueHtml():''}
                <div class="muted">
                    ${bxAdmin?'Редактор Битрикса. Нажмите «Запустить», чтобы сравнить текущие значения формы. Якоря, значения и отметки находятся в отчёте и под полями. Сохранение только вручную.':'Откройте карточку телевизора и нажмите «Запустить».'}
                    Скрипт проверит соответствие ваших характеристик официальным данным,
                    включая логические подтверждения (например, «HDMI: Есть» при наличии портов)
                    и уточнение по второму официальному сайту Philips.
                </div>
            </div>
            <div class="card">
                <div class="card-title">Обозначения</div>
                ${Object.values(STATUS).map(state =>
                    `<div style="color:${state.color};margin:6px 0;font-weight:600">${state.icon} ${esc(state.title)}</div>`
                ).join('')}
            </div>
        `);

        if ($('bxCached')) $('bxCached').onclick=bxUseCached;
        if(bxAdmin) {
            let timer;
            document.addEventListener('change',event=>{
                if(!event.target.matches('input[name^="PROP["],select[name^="PROP["],textarea[name^="PROP["]') || !lastResult || activeJob) return;
                clearTimeout(timer);timer=setTimeout(bxRefresh,200);
            });
        }
        try {
            GM_registerMenuCommand('Сверить характеристики телевизора', runNow);
            GM_registerMenuCommand('Очистить кэш сверки', () => {
                if (activeJob) return;
                toast('Кэш очищен: ' + clearCache() + ' записей');
            });
            GM_registerMenuCommand('Убрать подсветку характеристик', () => {
                restoreOriginals();
                toast('Подсветка удалена');
            });
            GM_registerMenuCommand('Скопировать диагностику', () => {
                copyText(diagnostics());
                toast('Диагностика скопирована');
            });
        } catch (e) {
            log('[MENU ERROR] ' + e);
        }

        setStatus('Сверка TV v' + VERSION, '#5991a6');
        log('[INIT] Philips-TV Checker ' + VERSION);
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
   const css=make('style','ptn-style',`#panel[data-ptn],.ptn-restore{--a:#0065b3;--t:#e6f1ff;--p:#1c4066}
#panel[data-ptn]{box-sizing:border-box!important;overflow:hidden!important;border-radius:17px!important;border:1px solid #567da4!important;box-shadow:0 18px 62px #0005!important;flex-direction:column!important;font-family:system-ui,Arial,sans-serif!important;}
#panel[data-ptn].open,#panel[data-ptn]#gcv-panel:not(.gcv-collapsed){display:flex!important}
#panel[data-ptn].gcv-collapsed{width:auto!important;max-width:96vw!important}
#panel[data-ptn].gcv-collapsed .ptn-bar,#panel[data-ptn].ptn-down,#panel[data-ptn] .ptn-hidden,#panel[data-ptn] .ptn-bar [hidden]{display:none!important}
#panel[data-ptn]>:first-child{flex:none!important;display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:var(--p)!important;border-bottom:1px solid #42678a!important;padding:13px 15px!important;color:white!important}
#panel[data-ptn]>:first-child :is(b,.logo,.gcv-title,strong,#ms3-summary-counts){color:white!important}
#panel[data-ptn]>:first-child .logo,#panel[data-ptn] :is(.gcv-run,#kb-run,#kd-run,.omk-run,#run){background:#0065b3!important;color:white!important;border:none!important;border-radius:9px!important}
#panel[data-ptn] .ptn-scroll{min-height:0;overflow:auto!important;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#6d96bb transparent;overflow-wrap:anywhere}
#panel[data-ptn] .ptn-bar{display:flex;flex-direction:column;flex:none;gap:8px;background:var(--p);padding:10px 12px;color:var(--t);border-bottom:1px solid #42678a}
#panel[data-ptn] .ptn-line,#panel[data-ptn] .ptn-links{display:flex;gap:6px;align-items:center;min-width:0;overflow-x:auto;scrollbar-width:thin}
#panel[data-ptn] .ptn-line{flex-wrap:wrap}
#panel[data-ptn] .ptn-line strong{margin-right:auto;letter-spacing:.07em;font:700 11px system-ui;color:inherit}
#panel[data-ptn] button.ptn-btn,#panel[data-ptn] button.ptn-link,#panel[data-ptn] button.ptn-fold,.ptn-restore{box-sizing:border-box;cursor:pointer;appearance:none;font:600 12px/1.35 system-ui!important;text-transform:none!important;white-space:nowrap;letter-spacing:normal;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;padding:7px 10px!important;border-radius:8px!important;color:var(--t)!important;background:transparent!important;border:1px solid #6e90ad!important;height:auto!important;min-width:0}
#panel[data-ptn] .ptn-links .ptn-btn{max-width:min(290px,70vw);overflow:hidden;text-overflow:ellipsis;display:block}
#panel[data-ptn] .ptn-btn:hover,#panel[data-ptn] .ptn-btn[aria-current=true],#panel[data-ptn] button.ptn-link:hover,.ptn-restore{background:#0065b3!important;color:white!important;border-color:transparent!important}
#panel[data-ptn] button.ptn-link{display:flex;margin-top:6px;gap:4px;padding:4px 7px!important;font-size:11px!important;color:#e6f1ff!important}
#panel[data-ptn] button.ptn-fold{display:flex;width:100%;margin:12px 0 6px;justify-content:space-between;text-align:left;white-space:normal;background:var(--p)!important;border-left:4px solid #63aaf0!important;padding:12px!important;font-size:14px!important}
#panel[data-ptn] .ptn-fold:after{content:'−';margin-left:8px;font-size:18px}
#panel[data-ptn] .ptn-fold[aria-expanded=false]:after{content:'+'}
#panel[data-ptn] .ptn-model-select{font:500 12px system-ui!important;max-width:100%;width:100%;height:32px!important;box-sizing:border-box;color:var(--t)!important;background:var(--p)!important;border:1px solid #6e90ad!important;padding:4px 8px;border-radius:7px}
.ptn-restore{position:fixed;right:14px;bottom:16px;z-index:2147483647;pointer-events:auto;box-shadow:0 6px 24px #0004;padding:12px 18px!important}
#panel[data-ptn] table{overflow-wrap:anywhere}
#panel[data-ptn] .gcv-list{max-height:none!important}
#panel[data-ptn] .ptn-gcell{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:9px;border-bottom:1px solid #42678a}
#panel[data-ptn] .ptn-gcell small{display:block;color:#b0c7e2}
@media(max-width:600px),(max-height:520px){#panel[data-ptn] .ptn-line strong{display:none}#panel[data-ptn] .ptn-line{flex-wrap:nowrap}#panel[data-ptn] .ptn-bar{gap:4px;padding:6px}#panel[data-ptn] .ptn-fold{font-size:12px!important}#panel[data-ptn] .ptn-scroll{padding:7px!important}#panel[data-ptn]>:first-child{padding:7px!important;max-height:22dvh;overflow:auto}#panel[data-ptn] .ptn-scroll table{min-width:480px}}

#panel[data-ptn] .ptn-model-select{display:none}
#panel[data-ptn] .ptn-links .ptn-btn{max-width:calc((100% - 18px)/4);min-width:min(100%,140px)}
#panel[data-ptn] .ptn-links .ptn-btn:focus-visible,#panel[data-ptn] .ptn-btn:focus-visible{outline:2px solid #a3d8ff;outline-offset:-2px}
@media(max-width:680px){#panel[data-ptn] .ptn-model-select{display:block}#panel[data-ptn] .ptn-model-select+.ptn-links{display:none}}

#panel[data-ptn] .ptn-links{position:relative}
#panel[data-ptn] .ptn-scroll{scroll-padding-top:8px}
#panel[data-ptn] .ptn-model-select:focus-visible{outline:2px solid #a3d8ff}
#panel[data-ptn] .ptn-line .ptn-btn:last-child{margin-left:auto}
#panel[data-ptn] .ptn-fold:hover{border-color:#80bfff!important}
#panel[data-ptn] .ptn-scroll[class*="ptn-scroll"] table{font-variant-numeric:tabular-nums}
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
     if(tv&&location.pathname==='/bitrix/admin/iblock_element_edit.php')return [];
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
})({"brand": "Philips-TV", "id": "tv", "accent": "#0065b3", "ink": "#003658", "light": false, "legacy": false, "version": "4.3.4", "file": "Philips-cpec-checker.user.js"});
