/* Values behind the code: which of them stand in which line, and how much of them. Package D4. It draws nothing and asks nothing.
   Where names stand and what they mean is known by debug-names-model.js, values and covers by debug-variables-model.js.
     knownValue(tree, parts) -> node or null     what the tree of values has loaded for a, a.b or a["x"]; only of this stop
     shortValue(text, type, limit) -> text, or '' when nothing in it says something: a function, an address, only brackets
     watchedPaths(text) -> [[part]]              the variables a watch expression needs
     placeValues({ uses, stop, find(parts), watches }) -> [{ line, values }]
         uses      from usesUpTo()
         stop      the line of the stop
         find      -> { text, type, changed, … } or null. text: covered already
         watches   [{ name, text, type, changed, … }]
         values    [{ label, text, changed, from }]. from: what find() or watches gave
     LIMITS */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugInlineModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const LIMITS = { values: 3, value: 60, line: 200, lines: 60, structures: 4 };
    const NEAR = 20;        // lines in which a value need not be said twice
    const INSIDE = 24;      // letters of a text inside a value
    const LABEL = 40;
    const OPEN = '{[(<';
    const CLOSE = '}])>';
    const QUOTES = '"\'`';

    /* ---- What is loaded ---- */

    function knownValue(tree, parts) {
        const { nodes } = tree;
        const kidsOf = node => (node.kids && node.done ? node.kids.map(path => nodes.get(path)) : []);
        const usable = node => node.kind === 'value' && node.fresh && !!node.item && !node.item.lazy;
        let at = null;
        for (const path of tree.roots) { // The nearest scope comes first.
            const scope = nodes.get(path);
            at = scope.kind === 'scope' && scope.fresh ? kidsOf(scope).find(node => node.name === parts[0].name && usable(node)) : null;
            if (at) break;
        }
        for (const part of parts.slice(1)) {
            if (!at) return null;
            const names = part.index === undefined ? [part.name] : namesOfIndex(part.index);
            // A pointer of Go can have what it points to as its only part, without a name.
            const kids = kidsOf(at).filter(usable);
            const own = kids.length === 1 && !kids[0].name ? kidsOf(kids[0]).filter(usable) : kids;
            at = own.find(node => names.includes(node.name)) || null;
        }
        return at || null;
    }

    // Which name an element has in the list of the debugger. Of a variable as index nobody knows it here.
    function namesOfIndex(index) {
        if (/^\d+$/.test(index)) return [index, `[${index}]`];
        const quoted = /^(["'])([^"'\\]*)\1$/.exec(index);
        return quoted ? [`"${quoted[2]}"`, `'${quoted[2]}'`, quoted[2]] : [];
    }

    /* ---- How much of a value ---- */

    function cut(text, limit) {
        if (text.length <= limit) return text;
        const end = /[\ud800-\udbff]/.test(text[limit - 2]) ? limit - 2 : limit - 1; // not through the middle of a letter
        return text.slice(0, end).trimEnd() + '…';
    }

    // Behind a text in quotation marks or something in brackets that begins here.
    function behind(text, at) {
        if (QUOTES.includes(text[at])) {
            for (let i = at + 1; i < text.length; i++) {
                if (text[i] === '\\') i++;
                else if (text[i] === text[at]) return i + 1;
            }
            return text.length;
        }
        let depth = 0;
        for (let i = at; i < text.length; i++) {
            if (QUOTES.includes(text[i])) i = behind(text, i) - 1;
            else if (OPEN.includes(text[i])) depth++;
            else if (CLOSE.includes(text[i]) && text[i - 1] !== '=' && !--depth) return i + 1;
        }
        return text.length;
    }

    // The parts of what stands in brackets, one after the other: they are read only until there is no room for more.
    function* partsIn(text) {
        let start = 0;
        for (let at = 0; at <= text.length; at++) {
            if (at === text.length || (text[at] === ',' && !/(?:^|\s)(?:len|cap): \d+$/.test(text.slice(Math.max(start, at - 24), at)))) {
                const part = text.slice(start, at).trim();
                if (part) yield part;
                start = at + 1;
            } else if (QUOTES.includes(text[at]) || OPEN.includes(text[at])) {
                at = behind(text, at) - 1;
            }
        }
    }

    const quoteAt = text => { const at = text.search(/["'`]/); return at < 0 ? text.length : at; };
    const DATE = /^[\w./*]+\((\d{4}-\d\d-\d\d[^()]*)\)/;                   // time.Time(2026-12-24T18:42:11Z){…}
    const EMPTY = /^(?:[^"'`{[]*\s)?(nil|\{\}|\[\])$/;                       // *time.Location nil
    const NO_WORDS = /^(?:…|[{[(<]…?[}\])>])$/;

    // A value inside of another one: as a word, or its brackets with nothing in them.
    function innerValue(text) {
        const date = DATE.exec(text);
        if (date) return date[1];
        const empty = EMPTY.exec(text);
        if (empty) return empty[1];
        const bracket = text.search(/[{[<]/);
        if (bracket >= 0 && bracket < quoteAt(text)) {
            // interface {}(string) "x": the brackets belong to the type.
            const type = /^[^"'`]*\binterface \{\}(?:\([^()]*\))? */.exec(text);
            if (type && type[0].length < text.length) return innerValue(text.slice(type[0].length));
            return `${text[bracket]}…${CLOSE[OPEN.indexOf(text[bracket])]}`;
        }
        if (/0x[0-9a-f]+\)?$/i.test(text) || /\.\.\.$|^ƒ|^\(unreadable/.test(text)) return '…';
        // A type stands before a text in the values of Go: string "x".
        return cut(/^[\w.*/()]+ $/.test(text.slice(0, quoteAt(text))) ? text.slice(quoteAt(text)) : text, INSIDE);
    }

    const KEYED = /^([\p{L}_$#][\p{L}\p{N}_$.-]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\d+) ?(?::|=>) ?/u;
    const SILENT_TYPE = /^(?:func\(|function$|Function$|AsyncFunction$|GeneratorFunction$|module$|type$|method$|builtin_function_or_method$|\*?sync\.(?:Mutex|RWMutex|WaitGroup|Once|Cond|Pool)$)/;
    const SILENT = [
        /^(?:ƒ|function\b|class [A-Z]|\(unreadable)/,
        /^<(?:function|module|class|bound method|built-in|method|cell|code|generator)\b/,
        /^<?[^"'`]* at 0x[0-9a-f]+>?$/i,                    // <__main__.Satellite object at 0x7f…>
        /^(?:[*\w./]*\(|\(\*[^()]*\)\()?0x[0-9a-f]+\)?$/i,   // (*sync.Mutex)(0xc000…)
        /^(?:Object|global|process|Window|0\/0)$/            // 0/0: a channel without a buffer
    ];

    function shortValue(value, type = '', limit = LIMITS.value) {
        const text = String(value || '').trim().replace(/^\*(?=[{["'])/, '');
        if (!text || SILENT_TYPE.test(type) || SILENT.some(pattern => pattern.test(text))) return '';
        if (/^len: 0(?:, cap: \d+)?(?:, (?:nil|\[\]))?$/.test(text)) return '[]';
        if (/^[rbuf]{0,2}["'`]/i.test(text)) return cut(text, limit);
        // len: 3, cap: 3, [1,2,3] and (3) [1, 2, 3] and Map(2) {…}
        const counted = /^len: (\d+)(?:, cap: \d+)?, (?=\[)/.exec(text);
        const rest = counted ? text.slice(counted[0].length) : text;
        const at = rest.search(/[{[]/);
        if (at < 0 || at > LABEL) return cut(text, limit);
        const head = counted ? `(${counted[1]}) ` : rest.slice(0, at);
        const end = behind(rest, at);
        const close = CLOSE[OPEN.indexOf(rest[at])];
        const whole = rest.length <= end; // 10:42 [UTC] is a text, not a list
        if (!whole && !/^\s*…?$/.test(rest.slice(end))) return cut(text, limit);
        let shown = '';
        let says = !!head.trim();
        let count = 0;
        for (const part of partsIn(rest.slice(at + 1, rest[end - 1] === close ? end - 1 : end))) {
            const key = KEYED.exec(part);
            const own = innerValue(key ? part.slice(key[0].length) : part);
            const next = (count ? ', ' : '') + (key ? `${key[1]}: ` : '') + own;
            if (/^(?:\.\.\.|…)/.test(part) || head.length + shown.length + next.length + 5 > limit) {
                if (!count) return cut(text, limit);
                return says ? `${head}${rest[at]}${shown}, …${close}` : '';
            }
            says = says || !NO_WORDS.test(own) || (!!key && /^["'\d]/.test(key[1])); // the keys of a map are data as well
            shown += next;
            count++;
        }
        return count && !says ? '' : head + rest[at] + shown + close;
    }

    /* ---- Watch expressions ---- */

    const TOKEN = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|[\p{L}_$][\p{L}\p{N}_$]*(?:\??\.[\p{L}_$][\p{L}\p{N}_$]*)*|\.[\p{L}_$][\p{L}\p{N}_$]*|\d[\w.]*/gu;
    const KEYWORDS = new Set('and or not in is if else for None True False true false null undefined nil new typeof instanceof void lambda'.split(' '));

    // What is called is not needed: len(s.sats) needs s.sats. The member of something in brackets has no variable of its own.
    function watchedPaths(text) {
        const found = [];
        for (const match of String(text).matchAll(TOKEN)) {
            const [word] = match;
            const names = word.split(/\??\./);
            if (/^["'`.\d]/.test(word) || KEYWORDS.has(names[0])) continue;
            if (/^\s*\(/.test(String(text).slice(match.index + word.length))) names.pop();
            if (names.length) found.push(names.map(name => ({ name })));
        }
        return found;
    }

    /* ---- Which value in which line ---- */

    const keyOf = parts => parts.map(({ name, index }) => (index === undefined ? name : `[${index}]`)).join('.');
    const nameOf = parts => parts.map(({ name, index }, i) => (index !== undefined ? `[${index}]` : (i ? '.' : '') + name)).join('');
    const lastName = parts => { // Seen, passes[1]
        const from = parts.findLastIndex(({ index }) => index === undefined);
        return nameOf(parts.slice(from));
    };

    // A watch expression, a field, a changed value, a plain one, a structure: in this order when there is no room for all.
    const RANK = { watch: 0, field: 1, changed: 2, plain: 3, structure: 4 };
    const isStructure = text => /[{[]/.test(text) && !QUOTES.includes(text[0]);
    const rankOf = ({ changed, structure }) => (changed ? RANK.changed : structure ? RANK.structure : RANK.plain);

    function placeValues({ uses, stop, find, watches = [] }) {
        const lines = new Map();        // line -> Map(key -> value)
        const known = new Map();
        const value = parts => {
            const key = keyOf(parts);
            if (!known.has(key)) {
                const found = find(parts);
                const text = found ? shortValue(found.text, found.type) : '';
                known.set(key, text ? { key, parts, text, changed: !!found.changed, from: found, structure: isStructure(text) } : null);
            }
            return known.get(key);
        };
        const put = (line, own) => {
            if (!lines.has(line)) lines.set(line, new Map());
            if (!lines.get(line).has(own.key)) lines.get(line).set(own.key, own);
        };

        // Where each of them is read last.
        const last = new Map();
        const heads = new Map();
        const inLine = new Map();
        uses.filter(({ line }) => line <= stop).forEach(use => {
            if (!inLine.has(use.line)) inLine.set(use.line, new Set());
            use.paths.forEach((parts, i) => {
                if (use.defines && use.line === stop && !i) return;     // it gets its value only now
                const key = keyOf(parts);
                inLine.get(use.line).add(key);
                if (use.head) heads.set(key, { line: use.line, parts });
                else if (!last.has(key) || last.get(key).line <= use.line) last.set(key, { line: use.line, parts });
            });
        });

        // A parameter stands at the head of the function, and once more where it is read far below.
        heads.forEach(({ line, parts }) => {
            const own = value(parts);
            if (own) put(line, { ...own, rank: rankOf(own) });
        });
        const read = [...last.values()];
        read.filter(({ parts }) => parts.length === 1).forEach(({ line, parts }) => {
            const own = value(parts);
            const head = own && heads.get(own.key);
            if (own && !(head && line - head.line < NEAR)) put(line, { ...own, rank: rankOf(own) });
        });
        // The nearest to the stop first: of more than four structures those are the interesting ones.
        const structures = new Set();
        read.filter(({ parts }) => parts.length > 1).sort((a, b) => b.line - a.line).forEach(({ line, parts }) => {
            const own = value(parts);
            const structure = keyOf(parts.slice(0, -1));
            if (!own || (!structures.has(structure) && structures.size >= LIMITS.structures)) return;
            structures.add(structure);
            if (own.changed || !isSaidNear(lines, line, structure, parts.at(-1), own)) put(line, { ...own, rank: RANK.field });
        });
        watches.forEach(watch => {
            const text = shortValue(watch.text, watch.type);
            const needs = watchedPaths(watch.name).map(keyOf);
            if (!text || !needs.length) return;
            const line = Math.max(0, ...[...inLine].filter(([, keys]) => needs.every(key => keys.has(key))).map(([at]) => at));
            const plain = needs.length === 1 && needs[0] === watch.name;
            if (line) put(line, { key: plain ? watch.name : `${watch.name} `, label: cut(watch.name, LABEL), text, changed: !!watch.changed, from: watch, rank: RANK.watch });
        });
        return arrange(lines);
    }

    // sat = {ID: "hubble"} stands a few lines above, so ID = "hubble" would only say it once more.
    function isSaidNear(lines, line, structure, { name }, { text }) {
        for (let at = line; at > line - NEAR; at--) {
            const own = lines.has(at) && lines.get(at).get(structure);
            if (own) return name !== undefined && own.text.includes(`${name}: ${text}`);
        }
        return false;
    }

    function arrange(lines) {
        const placed = [];
        [...lines.keys()].sort((a, b) => b - a).slice(0, LIMITS.lines).forEach(line => {
            const own = [...lines.get(line).values()].map((value, i) => ({ ...value, i })).sort((a, b) => a.rank - b.rank || a.i - b.i);
            // Two structures with a field of the same name in one line.
            const short = own.map(value => value.label || lastName(value.parts));
            let room = LIMITS.line;
            const values = [];
            own.forEach((value, i) => {
                const twice = !value.label && short.filter(name => name === short[i]).length > 1;
                const label = cut(twice ? nameOf(value.parts) : short[i], LABEL);
                const length = label.length + 3 + value.text.length;
                if (values.length >= LIMITS.values || length > room) return;
                room -= length + 2;
                values.push({ label, text: value.text, changed: value.changed, from: value.from });
            });
            if (values.length) placed.push({ line, values });
        });
        return placed.reverse();
    }

    return { LIMITS, knownValue, shortValue, watchedPaths, placeValues };
});
