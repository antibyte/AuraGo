// Pure string operations shared by the runner, Node and exported applications.
// Keep bounds, pointer semantics and canonical serialization aligned with interp.
(function () {
    'use strict';
    const R = globalThis.WasBasRuntime;
    const utf8 = new TextEncoder();
    const limit = 1048576;
    const invalid = () => { throw new SyntaxError(); };
    function bounded(s) {
        if (s.length > limit || utf8.encode(s).length > limit) invalid();
        return s;
    }
    function compare(a, b) {
        for (let i = 0; i < a.length && i < b.length; i++) {
            const diff = a.codePointAt(i) - b.codePointAt(i);
            if (diff) return diff;
        }
        return a.length - b.length;
    }
    function quote(s) {
        return JSON.stringify(s.toWellFormed()).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    }
    function check(v, depth = 0) {
        if (depth > 64 || (typeof v === 'number' && !Number.isFinite(v))) invalid();
        if (v && typeof v === 'object') {
            for (const k of Object.keys(v)) check(v[k], depth + 1);
        }
        return v;
    }
    function parse(s) {
        return check(JSON.parse(bounded(s)));
    }
    function encode(v, pretty = false, indent = '') {
        if (typeof v === 'string') return quote(v);
        if (!v || typeof v !== 'object') return JSON.stringify(v);
        const array = Array.isArray(v);
        const keys = Object.keys(v);
        if (!array) keys.sort(compare);
        const inner = pretty ? indent + '  ' : '';
        const sep = pretty && keys.length ? '\n' : '';
        const rows = keys.map(k => inner + (array ? '' : quote(k) + (pretty ? ': ' : ':')) + encode(v[k], pretty, inner));
        return (array ? '[' : '{') + sep + rows.join(',' + sep) + sep + (sep ? indent : '') + (array ? ']' : '}');
    }
    function pointer(path) {
        if (!path) return [];
        if (path[0] !== '/' || /~(?![01])/.test(path)) invalid();
        const parts = path.slice(1).split('/', 65);
        if (parts.length > 64) invalid();
        return parts.map(k => k.replace(/~1/g, '/').replace(/~0/g, '~'));
    }
    function member(v, k) {
        if (!v || typeof v !== 'object' || !Object.hasOwn(v, k) || (Array.isArray(v) && k === 'length')) invalid();
        return v[k];
    }
    const lookup = (s, path) => pointer(path).reduce(member, parse(s));
    function edit(s, path, value) {
        const remove = value === undefined;
        const root = parse(s);
        const parts = pointer(path);
        if (!parts.length) return remove ? '' : encode(parse(value));
        const key = parts.pop();
        const v = parts.reduce(member, root);
        if (!v || typeof v !== 'object') invalid();
        if (remove) {
            member(v, key);
            if (Array.isArray(v)) v.splice(Number(key), 1);
            else delete v[key];
        } else if (Array.isArray(v)) {
            if (key === '-') v.push(parse(value));
            else {
                member(v, key);
                v[key] = parse(value);
            }
        } else {
            // "__proto__" is an ordinary JSON key.
            Object.defineProperty(v, key, { value: parse(value), enumerable: true, configurable: true, writable: true });
        }
        return encode(check(root));
    }

    // Only the five predefined entities and scalar character references.
    // No browser document, external resource, DTD or entity expansion.
    const entities = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'" };
    const name = /^[A-Za-z_:][A-Za-z0-9_.:-]*$/;
    function chars(s) {
        if (/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff\ud800-\udfff]/u.test(s)) invalid();
        return s;
    }
    function escape(s) {
        return chars(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
            .replace(/"/g,'&quot;').replace(/'/g,'&apos;').replace(/\r/g,'&#13;');
    }
    function decode(s) {
        return chars(s.replace(/&(?:(amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)?/g, (_, key) => {
            if (!key) invalid();
            return key[0] === '#' ? String.fromCodePoint(Number(key[1] === 'x' ? '0' + key.slice(1) : key.slice(1))) : entities[key];
        }));
    }
    function xml(input) {
        const s = chars(bounded(input)).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
        const stack = [];
        let root, pos = 0, count = 0;
        function take(pattern) {
            pattern.lastIndex = pos;
            const result = pattern.exec(s);
            if (!result) invalid();
            pos = pattern.lastIndex;
            return result[0];
        }
        function until(n, marker) {
            const stop = s.indexOf(marker, pos + n);
            if (stop < 0) invalid();
            const value = s.slice(pos + n, stop);
            pos = stop + marker.length;
            return value;
        }
        function readName() {
            return take(/[A-Za-z_:][A-Za-z0-9_.:-]*/y);
        }
        while (pos < s.length) {
            const parent = stack.at(-1);
            if (s[pos] !== '<') {
                const text = take(/[^<]+/y);
                if (text.includes(']]>') || (!parent && /[^ \t\n]/.test(text))) invalid();
                if (parent) parent.content.push(decode(text));
            } else if (s.startsWith('<!--', pos)) {
                const comment = until(4, '-->');
                if (comment.includes('--') || comment.endsWith('-')) invalid();
            } else if (s.startsWith('<?', pos)) {
                if (!/^[A-Za-z_:][A-Za-z0-9_.:-]*(?:[ \t\n]|$)/.test(until(2, '?>'))) invalid();
            } else if (s.startsWith('<![CDATA[', pos)) {
                if (!parent) invalid();
                parent.content.push(until(9, ']]>'));
            } else if (s.startsWith('</', pos)) {
                pos += 2;
                if (!parent || readName() !== parent.name) invalid();
                take(/[ \t\n]*>/y);
                stack.pop();
            } else {
                if (++count > 16384 || stack.length >= 64 || (!parent && root)) invalid();
                pos++;
                const node = { name:readName(), attrs:Object.create(null), content:[] };
                while (true) {
                    const space = take(/[ \n\t]*/y);
                    if (s[pos] === '>' || s[pos] === '/') break;
                    if (!space) invalid();
                    const key = readName();
                    if (Object.hasOwn(node.attrs, key)) invalid();
                    take(/[ \t\n]*=[ \t\n]*/y);
                    const value = take(/"[^"<]*"|'[^'<]*'/y);
                    node.attrs[key] = decode(value.slice(1, -1));
                }
                if (take(/\/?>/y) === '>') stack.push(node);
                if (parent) parent.content.push(node);
                else root = node;
            }
        }
        if (stack.length || !root) invalid();
        return root;
    }
    const children = n => n.content.filter(v => typeof v !== 'string');
    function find(root, path) {
        if (path === '' || path === '/') return root;
        const parts = path.split('/', 66);
        if (parts.length > 65 || parts[0] !== '' || parts[1] !== root.name) invalid();
        let node = root;
        for (const step of parts.slice(2)) {
            const match = /^([A-Za-z_:][A-Za-z0-9_.:-]*)(?:\[([1-9]\d*)\])?$/.exec(step);
            if (!match) invalid();
            node = children(node).filter(c => c.name === match[1])[Number(match[2] || 1) - 1];
            if (!node) invalid();
        }
        return node;
    }
    const element = (s, path) => find(xml(s), path);
    function serialize(n, text = false) {
        if (typeof n === 'string') return text ? n : escape(n);
        const body = n.content.map(v => serialize(v, text)).join('');
        if (text) return body;
        const attrs = Object.keys(n.attrs).sort().map(k => ' ' + k + '="' + escape(n.attrs[k]) + '"').join('');
        return '<' + n.name + attrs + (body ? '>' + body + '</' + n.name + '>' : '/>');
    }

    R.modules.data = function (host) {
        host.imports.wb_data = {};
        const def = (key, sig, f) => R.defineImport(host, 'wb_data', key, sig, (...args) => {
            let result;
            try { result = f(...args); } catch { return 0; }
            return typeof result === 'string' ? host.writeStr(result) : result || 0;
        });
        def('json_valid', 's', s => { parse(s); return 1; });
        def('json_error', 's', s => { try { parse(s); return ''; } catch { return 'Invalid JSON'; } });
        def('json_type', 'ss', (s, p) => {
            const v = lookup(s, p);
            return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
        });
        def('json_has', 'ss', (s, p) => { lookup(s, p); return 1; });
        def('json_get', 'ss', (s, p) => {
            const v = lookup(s, p);
            return typeof v === 'string' ? v : encode(v);
        });
        def('json_value', 'ss', (s, p) => encode(lookup(s, p)));
        def('json_count', 'ss', (s, p) => {
            const v = lookup(s, p);
            return v && typeof v === 'object' ? Object.keys(v).length : 0;
        });
        def('json_key', 'ssi', (s, p, i) => {
            const v = lookup(s, p);
            return v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort(compare)[i] : '';
        });
        def('json_set', 'sss', edit);
        def('json_remove', 'ss', edit);
        def('json_quote', 's', quote);
        def('json_pretty', 's', s => encode(parse(s), true));
        def('json_compact', 's', s => encode(parse(s)));
        def('xml_valid', 's', s => { xml(s); return 1; });
        def('xml_error', 's', s => { try { xml(s); return ''; } catch { return 'Invalid XML'; } });
        def('xml_name', 'ss', (s, p) => element(s, p).name);
        def('xml_text', 'ss', (s, p) => serialize(element(s, p), true));
        def('xml_attr', 'sss', (s, p, k) => element(s, p).attrs[k] || '');
        def('xml_count', 'ss', (s, p) => children(element(s, p)).length);
        def('xml_child', 'ssi', (s, p, i) => serialize(children(element(s, p))[i]));
        def('xml_get', 'ss', (s, p) => serialize(element(s, p)));
        def('xml_set_text', 'sss', (s, p, v) => {
            const root = xml(s);
            find(root, p).content = [v];
            return serialize(root);
        });
        def('xml_set_attr', 'ssss', (s, p, k, v) => {
            if (!name.test(k)) invalid();
            const root = xml(s);
            find(root, p).attrs[k] = v;
            return serialize(root);
        });
        def('xml_escape', 's', escape);
        def('url_encode', 's', s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()));
        def('url_decode', 's', decodeURIComponent);
    };
})();
