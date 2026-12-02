/* StarTrader ui-kit-text: pure text and number helpers of ST.kit (format, makeText, maxAffordable). Loads without DOM. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    const kit = ST.kit = ST.kit || {};

    const STARDATE_EPOCH = 3127;
    const MINUS = '−';
    const PARAM_ID = /\{([A-Za-z0-9_]+)\}/g;
    const COUNT_NAMES = ['n', 'count', 'qty', 'jumps', 'hops', 'units'];

    // Last-resort English templates, used only when a Fmt is built without a fill function.
    const EN = {
        'startrader.fmt.credits': '{n} cr', 'startrader.fmt.creditsK': '{n} k cr', 'startrader.fmt.creditsM': '{n} M cr',
        'startrader.fmt.stardate': 'SD {sd}', 'startrader.fmt.days': '{n} d', 'startrader.fmt.today': 'today',
        'startrader.fmt.ago': '{n} d ago', 'startrader.fmt.pct': '{n} %', 'startrader.fmt.ly': '{n} ly',
        'startrader.fmt.km': '{n} km', 'startrader.fmt.Mm': '{n} Mm', 'startrader.fmt.popK': '{n} k',
        'startrader.fmt.popM': '{n} M', 'startrader.fmt.popBn': '{n} bn'
    };

    function plainFill(key, params) {
        const tpl = Object.prototype.hasOwnProperty.call(EN, key) ? EN[key] : key;
        return tpl.replace(PARAM_ID, function (m, name) {
            return params && Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : m;
        });
    }

    function groupDigits(intPart) {
        let out = '';
        for (let i = 0; i < intPart.length; i++) {
            if (i > 0 && (intPart.length - i) % 3 === 0) out += ',';
            out += intPart.charAt(i);
        }
        return out;
    }

    // Number formatter factory: Intl when present (cached per locale and digit count), otherwise en grouping.
    function makeNum(locale) {
        const tag = locale === 'no' ? 'nb' : (locale || 'en');
        const cache = new Map();
        function formatter(digits) {
            if (cache.has(digits)) return cache.get(digits);
            let f = null;
            if (typeof Intl !== 'undefined' && Intl && typeof Intl.NumberFormat === 'function') {
                const opts = { minimumFractionDigits: digits, maximumFractionDigits: digits };
                try { f = new Intl.NumberFormat(tag, opts); } catch (e) {
                    try { f = new Intl.NumberFormat('en', opts); } catch (e2) { f = null; }
                }
            }
            cache.set(digits, f);
            return f;
        }
        return function num(n, digits) {
            let v = Number(n);
            if (!isFinite(v)) return '0';
            const d = Math.max(0, Math.min(6, digits | 0));
            const scale = Math.pow(10, d);
            v = Math.round(Math.abs(v) * scale) / scale * (v < 0 ? -1 : 1);
            const neg = v < 0 && v !== 0;
            const abs = Math.abs(v);
            const f = formatter(d);
            let s;
            if (f) s = f.format(abs);
            else {
                const parts = abs.toFixed(d).split('.');
                s = groupDigits(parts[0]) + (parts.length > 1 ? '.' + parts[1] : '');
            }
            return neg ? MINUS + s : s;
        };
    }

    function format(locale, fill) {
        const f = typeof fill === 'function' ? fill : plainFill;
        const num = makeNum(locale);
        const fmt = {};
        fmt.num = function (n, digits) { return num(n, digits || 0); };
        fmt.credits = function (n) { return f('startrader.fmt.credits', { n: num(Math.round(Number(n) || 0), 0) }); };
        fmt.creditsShort = function (n) {
            const v = Number(n) || 0;
            if (Math.abs(v) >= 1e6) return f('startrader.fmt.creditsM', { n: num(v / 1e6, 1) });
            if (Math.abs(v) >= 1e5) return f('startrader.fmt.creditsK', { n: num(v / 1e3, 0) });
            return fmt.credits(v);
        };
        fmt.date = function (day) { return f('startrader.fmt.stardate', { sd: num(STARDATE_EPOCH + (Number(day) || 0), 1) }); };
        fmt.days = function (d) {
            const v = Number(d) || 0;
            // a whole number of days has no decimals ("3 d"); a fraction under ten days keeps one
            return f('startrader.fmt.days', { n: num(v, Number.isInteger(v) || Math.abs(v) >= 10 ? 0 : 1) });
        };
        // a count of whole days (news and rumours): "3 d", in the unit of the language
        fmt.daysWhole = function (d) {
            const v = Math.max(0, Math.round(Number(d) || 0));
            return f('startrader.fmt.days', { n: num(v, 0) });
        };
        fmt.ago = function (day, today) {
            const gap = (Number(today) || 0) - (Number(day) || 0);
            return gap < 0.5 ? f('startrader.fmt.today', {}) : f('startrader.fmt.ago', { n: num(Math.round(gap), 0) });
        };
        fmt.pct = function (p) { return f('startrader.fmt.pct', { n: num(Math.round((Number(p) || 0) * 100), 0) }); };
        fmt.signed = function (n, digits) {
            const v = Number(n) || 0;
            const d = digits == null ? (Number.isInteger(v) ? 0 : 1) : digits;
            const shown = num(v, d);
            if (Number(shown.replace(MINUS, '-').replace(/,/g, '')) === 0) return '±0';
            return v > 0 ? '+' + shown : shown;
        };
        fmt.ly = function (u) { return f('startrader.fmt.ly', { n: num(u, 1) }); };
        fmt.dist = function (u) {
            const v = Number(u) || 0;
            return Math.abs(v) < 10000 ? f('startrader.fmt.km', { n: num(Math.round(v), 0) })
                : f('startrader.fmt.Mm', { n: num(v / 1000, 1) });
        };
        fmt.pop = function (m) {
            const e = Number(m) || 0;
            const key = e >= 9 ? 'popBn' : (e >= 6 ? 'popM' : 'popK');
            const scale = e >= 9 ? 9 : (e >= 6 ? 6 : 3);
            const v = Math.pow(10, e - scale);
            return f('startrader.fmt.' + key, { n: num(v, v < 10 ? 1 : 0) });
        };
        fmt.qty = function (n) { return num(Math.round(Number(n) || 0), 0); };
        return fmt;
    }

    const has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

    function makeText(opts) {
        const o = opts || {};
        const dict = o.dict && typeof o.dict === 'object' ? o.dict : {};
        const fallback = o.fallback && typeof o.fallback === 'object' ? o.fallback : {};
        const maxDepth = typeof o.depth === 'number' ? o.depth : 4;
        const extT = typeof o.extT === 'function' ? o.extT : null;
        const worldOf = typeof o.world === 'function' ? o.world : function () { return null; };
        const fmt = o.fmt || format(o.locale || 'en', function (k, p) { return fill(k, p); });

        function t(key) {
            if (typeof key !== 'string') return '';
            if (has(dict, key) && typeof dict[key] === 'string') return dict[key];
            if (has(fallback, key) && typeof fallback[key] === 'string') return fallback[key];
            if (extT) {
                let v;
                try { v = extT(key); } catch (e) { v = null; }
                if (typeof v === 'string' && v !== key) return v;
            }
            return key;
        }

        // English-style singular: a template with exactly one count placeholder (n, count, qty, jumps, hops, units) whose
        // value is one reads from key + '_one' when the same language has it (or when only English has the base key too).
        function oneKey(key, params) {
            if (!params || typeof params !== 'object') return key;
            let hit = '';
            for (let i = 0; i < COUNT_NAMES.length; i++) {
                if (!has(params, COUNT_NAMES[i])) continue;
                const v = params[COUNT_NAMES[i]];
                const one = v === 1 || v === '1' || (v && typeof v === 'object' && !v.digits && (v.qty === 1 || v.num === 1));
                if (!one) continue;
                hit = COUNT_NAMES[i];
                break;
            }
            if (!hit) return key;
            const alt = key + '_one';
            const inDict = has(dict, alt) && typeof dict[alt] === 'string';
            const inFb = has(fallback, alt) && typeof fallback[alt] === 'string';
            if (!inDict && !inFb) return key;
            if (!inDict && has(dict, key)) return key;
            // the template decides which count matters: exactly one distinct count placeholder, and its own value is one
            let name = '';
            for (const m of t(key).matchAll(PARAM_ID)) {
                if (COUNT_NAMES.indexOf(m[1]) < 0 || m[1] === name) continue;
                if (name) return key;
                name = m[1];
            }
            if (!name || !has(params, name)) return key;
            const v = params[name];
            return v === 1 || v === '1' || (v && typeof v === 'object' && !v.digits && (v.qty === 1 || v.num === 1)) ? alt : key;
        }

        function fillAt(key, params, depth) {
            const tpl = t(oneKey(key, params));
            return tpl.replace(PARAM_ID, function (m, name) {
                if (!params || typeof params !== 'object' || !has(params, name)) return m;
                // a parameter named days is a duration wherever it stands (the news and rumour templates pass a bare number)
                if (name === 'days' && typeof params[name] === 'number') return (fmt.daysWhole || fmt.days)(params[name]);
                return param(params[name], depth + 1);
            });
        }

        function textAt(ref, depth) {
            if (typeof ref === 'string') return t(ref);
            if (ref && typeof ref === 'object' && typeof ref.key === 'string') {
                return depth > maxDepth ? ref.key : fillAt(ref.key, ref.params, depth);
            }
            return '';
        }

        function nameOf(kind, id) {
            const w = worldOf();
            const seed = w && w.seed;
            try {
                if (kind === 'faction' && seed != null && ST.factions) {
                    const fc = ST.factions.get(seed, id);
                    if (fc && fc.name) return fc.name;
                } else if (kind === 'system' && seed != null && ST.galaxy) {
                    const p = ST.galaxy.parseId(id);
                    const sys = p && ST.galaxy.system(seed, p.g, p.s);
                    if (sys && sys.name) return sys.name;
                } else if (kind === 'dock' && seed != null && ST.galaxy) {
                    const dk = ST.galaxy.dock(seed, id);
                    if (dk && dk.name) return dk.name;
                }
            } catch (e) { /* raw id below */ }
            return String(id);
        }

        function keyOf(group, id, fn) {
            const g = ST[group];
            try {
                if (fn === 'nameKey' && g && typeof g.nameKey === 'function') return t(g.nameKey(id));
                if (fn === 'species' && g && g.BY_ID && g.BY_ID[id]) return t(g.BY_ID[id].nameKey);
            } catch (e) { /* raw id below */ }
            return String(id);
        }

        function param(v, depth) {
            if (v === null || v === undefined) return '';
            if (Array.isArray(v)) return v.map(function (x) { return param(x, depth + 1); }).join(t('startrader.ui.listSep'));
            const type = typeof v;
            if (type === 'string') return v;
            if (type === 'number') return fmt.num(v, Number.isInteger(v) ? 0 : 1);
            if (type === 'boolean') return t(v ? 'startrader.ui.yes' : 'startrader.ui.no');
            if (type !== 'object') return '';
            if (typeof v.key === 'string') return textAt(v, depth);
            if (has(v, 'cr')) return fmt.credits(v.cr);
            if (has(v, 'day')) return fmt.date(v.day);
            if (has(v, 'days')) return fmt.days(v.days);
            if (has(v, 'ly')) return fmt.ly(v.ly);
            if (has(v, 'dist')) return fmt.dist(v.dist);
            if (has(v, 'pct')) return fmt.pct(v.pct);
            if (has(v, 'qty')) return fmt.qty(v.qty);
            if (has(v, 'num')) return fmt.num(v.num, Number(v.digits) || 0);
            if (has(v, 'commodity')) return keyOf('goods', v.commodity, 'nameKey');
            if (has(v, 'hull')) return keyOf('hulls', v.hull, 'nameKey');
            if (has(v, 'item')) return keyOf('equipment', v.item, 'nameKey');
            if (has(v, 'species')) return keyOf('species', v.species, 'species');
            if (has(v, 'faction')) return nameOf('faction', v.faction);
            if (has(v, 'system')) return nameOf('system', v.system);
            if (has(v, 'dock')) return nameOf('dock', v.dock);
            if (has(v, 'rank')) return t(String(v.rank));
            if (has(v, 'list')) {
                const list = Array.isArray(v.list) ? v.list : [];
                return list.map(function (x) { return param(x, depth + 1); }).join(t('startrader.ui.listSep'));
            }
            if (has(v, 'raw')) return String(v.raw);
            return '';
        }

        function fill(key, params) { return fillAt(key, params, 0); }
        function text(ref) { return textAt(ref, 0); }
        return { t: t, fill: fill, text: text };
    }

    // Largest q in [0, limit] with totalFor(q) <= credits (totalFor non-decreasing); binary search.
    function maxAffordable(totalFor, limit, credits) {
        let lo = 0;
        let hi = Math.floor(Number(limit));
        if (!(hi > 0)) return 0;
        while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (totalFor(mid) <= credits) lo = mid; else hi = mid - 1;
        }
        return lo;
    }

    kit.format = { create: format, STARDATE_EPOCH: STARDATE_EPOCH };
    kit.makeText = makeText;
    kit.maxAffordable = maxAffordable;
})(typeof window !== 'undefined' ? window : globalThis);
