// WasBas IDE checker (Part 0 §8.1). It holds two things:
// - WasBasIDE.reference(api, lang): the reference document (§4.4), fetched once per language and shared by the whole
//   page;
// - WasBasIDE.createChecker(cm, options), the Part-F-internal engine behind WasBasIDE.createEditor (wasbas-editor.js).
//   It provides:
//   - live check: POST /api/wasbas/check 300 ms after the last change, with request sequence numbers and an abort of
//     the previous request; a stale answer is dropped;
//   - lint marks for the current file; all diagnostics go to onDiagnostics;
//   - completion: keywords, types and builtins from the reference, with snippets, plus the declarations in scope
//     from the last index (inside a method also the members of its class); members after "."; labels after
//     GoTo/Restore; types, classes, interfaces and enums after As;
//   - hover: builtin signature, doc and example; user symbols with kind, name, type and doc;
//   - F12 through index refs and decls;
//   - format: POST /api/wasbas/format, which replaces the document only when ok && changed.
// Index and diagnostic ranges are 1-based line + UTF-16 column with an exclusive end. A position maps to an offset
// through doc.line(n).from + col - 1, clamped. The pure helpers sit on WasBasIDE.checkInternal for
// scripts/wasbas/test-editor-unit.mjs. Classic script.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    const CHECK_DELAY_MS = 300;
    const PROC_SCAN_LIMIT = 5000;
    const JSON_HEADERS = { 'Content-Type': 'application/json' };
    const QUIET_NODES = new Set(['string', 'lineComment', 'docComment', 'blockComment', 'meta']);
    const SEVERITIES = new Set(['error', 'warning', 'info', 'hint']);
    const WORD_BEFORE_RE = /[\p{L}_][\p{L}\p{Nd}_]*[$%!#]?$/u;
    const WORD_VALID_RE = /^[\p{L}_][\p{L}\p{Nd}_]*[$%!#]?$/u;
    const WORD_RE = /[\p{L}_][\p{L}\p{Nd}_]*[$%!#]?/gu;
    const MEMBER_RE = /((?:[\p{L}_][\p{L}\p{Nd}_]*(?:\([^()]*\))?\.)+)([\p{L}_][\p{L}\p{Nd}_]*)?$/u;
    const SEGMENT_RE = /([\p{L}_][\p{L}\p{Nd}_]*)(?:\([^()]*\))?\./gu;
    const IDENT_CHAR_RE = /[\p{L}\p{Nd}_]/u;
    const NUMBER_TAIL_RE = /[\p{Nd}&.]$/u;
    const GOTO_RE = /(?:^|[^\p{L}\p{Nd}_])(?:goto|restore)\s+$/iu;
    const AS_RE = /(?:^|[^\p{L}\p{Nd}_])as\s+$/iu;
    // A method header may start with modifiers (P4a); MustOverride and interface members have no body, so they are
    // not listed here.
    const PROC_START_RE = /^\s*(?:(?:public|private|protected|shared|static|overridable|overrides)\s+)*(?:sub|function)\s+([\p{L}_][\p{L}\p{Nd}_]*)/iu;
    const PROC_END_RE = /^\s*end\s+(?:sub|function)(?![\p{L}\p{Nd}_])/iu;
    const END_BLOCK_RE = /^\s+(?:if|select|sub|function|type|class|interface|enum|property|get|set|operator|try)(?![\p{L}\p{Nd}_])/iu;
    const RESULT_TYPE_RE = /\)\s*As\s+([\p{L}_][\p{L}\p{Nd}_]*)\s*$/iu;
    const PROC_TYPE_RE = /^(?:sub|function)\s*\(/i;
    const DECL_ICONS = {
        variable: 'variable', constant: 'constant', parameter: 'variable', sub: 'function', function: 'function', type: 'class',
        class: 'class', interface: 'interface', enum: 'enum', method: 'method', property: 'property', field: 'property', label: 'text'
    };
    // TYPE_KINDS name a declared type; MEMBER_KINDS follow "x." (constants: enum members and class or TYPE Consts).
    // Constructors (New) and operators are "method" declarations that no code reaches by name.
    const TYPE_KINDS = new Set(['type', 'class', 'interface', 'enum']);
    const MEMBER_KINDS = new Set(['field', 'method', 'property', 'constant']);
    const NOT_MEMBER_NAMES = new Set(['new', 'mod', 'not', 'and', 'or', 'xor']);

    function list(value) {
        return Array.isArray(value) ? value : [];
    }

    function lower(value) {
        return String(value == null ? '' : value).toLowerCase();
    }

    // ---- reference -----------------------------------------------------------------------------------------------------

    const referenceCache = new Map();

    // reference(api, lang) -> Promise<reference document>. "de…" asks for German, everything else for English. A
    // failed request is forgotten, so the next call tries again.
    function reference(api, lang) {
        const key = lower(lang).slice(0, 2) === 'de' ? 'de' : 'en';
        let promise = referenceCache.get(key);
        if (!promise) {
            promise = Promise.resolve()
                .then(() => api('/api/wasbas/reference?lang=' + key))
                .then(body => {
                    if (!body || typeof body !== 'object') throw new Error('wasbas: invalid reference document');
                    return body;
                });
            referenceCache.set(key, promise);
            promise.catch(() => {
                if (referenceCache.get(key) === promise) referenceCache.delete(key);
            });
        }
        return promise;
    }

    const derivedCache = new WeakMap();
    const EMPTY = Object.freeze({ builtins: new Map(), keywords: new Map(), types: new Map(), topics: new Map() });

    // derive(reference) -> lower-case lookups: builtins (names and aliases), keywords and types (to their spelling),
    // topics (by keyword).
    function derive(ref) {
        if (!ref || typeof ref !== 'object') return EMPTY;
        let d = derivedCache.get(ref);
        if (d) return d;
        d = { builtins: new Map(), keywords: new Map(), types: new Map(), topics: new Map() };
        list(ref.builtins).forEach(b => {
            if (!b || typeof b.name !== 'string') return;
            [b.name].concat(list(b.aliases)).forEach(name => {
                const key = lower(name);
                if (key && !d.builtins.has(key)) d.builtins.set(key, b);
            });
        });
        list(ref.keywords).forEach(word => d.keywords.set(lower(word), String(word)));
        list(ref.types).forEach(word => d.types.set(lower(word), String(word)));
        list(ref.topics).forEach(topic => list(topic && topic.keywords).forEach(word => {
            const key = lower(word);
            if (!d.topics.has(key)) d.topics.set(key, topic);
        }));
        derivedCache.set(ref, d);
        return d;
    }

    // ---- positions and lint ------------------------------------------------------------------------------------------

    // toOffset(doc, line, col): 1-based line and UTF-16 column to a document offset, clamped to the document.
    function toOffset(doc, line, col) {
        const number = Math.min(Math.max(1, Math.floor(Number(line)) || 1), doc.lines);
        const target = doc.line(number);
        const offset = Math.max(1, Math.floor(Number(col)) || 1) - 1;
        return Math.min(target.from + offset, target.to);
    }

    function toLineCol(doc, pos) {
        const line = doc.lineAt(pos);
        return { line: line.number, col: pos - line.from + 1 };
    }

    function kindLabel(t, kind) {
        switch (kind) {
            case 'constant': return t('wasbas.editor.kind_constant');
            case 'parameter': return t('wasbas.editor.kind_parameter');
            case 'sub': return t('wasbas.editor.kind_sub');
            case 'function': return t('wasbas.editor.kind_function');
            case 'type': return t('wasbas.editor.kind_type');
            case 'field': return t('wasbas.editor.kind_field');
            case 'label': return t('wasbas.editor.kind_label');
            case 'class': return t('wasbas.editor.kind_class');
            case 'interface': return t('wasbas.editor.kind_interface');
            case 'enum': return t('wasbas.editor.kind_enum');
            case 'method': return t('wasbas.editor.kind_method');
            case 'property': return t('wasbas.editor.kind_property');
            default: return t('wasbas.editor.kind_variable');
        }
    }

    // diagMessage: the localized catalog text (wasbas.diag.<code>, Part D) when that key exists, else the server
    // message, like the console panel (§8.2).
    function diagMessage(t, d) {
        const fallback = d && typeof d.message === 'string' ? d.message : '';
        const code = d && typeof d.code === 'string' ? d.code : '';
        if (!code) return fallback;
        const key = 'wasbas.diag.' + code;
        const text = t(key, d.args && typeof d.args === 'object' ? d.args : {});
        return text && text !== key ? text : fallback;
    }

    // lintItems(doc, diagnostics, path, messageOf) -> CodeMirror diagnostics for one file, sorted. An empty range is
    // widened to one character when the line has one.
    function lintItems(doc, diags, path, messageOf) {
        const items = [];
        for (const d of list(diags)) {
            if (!d || d.file !== path || !d.range || !d.range.start) continue;
            const start = d.range.start;
            const end = d.range.end || start;
            const from = toOffset(doc, start.line, start.col);
            let to = Math.max(from, toOffset(doc, end.line, end.col));
            if (to === from && from < doc.lineAt(from).to) to = from + 1;
            items.push({
                from,
                to,
                severity: SEVERITIES.has(d.severity) ? d.severity : 'info',
                message: messageOf(d),
                source: typeof d.code === 'string' && d.code ? d.code : 'wasbas'
            });
        }
        return items.sort((a, b) => a.from - b.from || a.to - b.to);
    }

    // ---- index scope rules -------------------------------------------------------------------------------------------

    function rangeHas(range, line, col, inclusiveEnd) {
        if (!range || !range.start || !range.end) return false;
        const s = range.start;
        const e = range.end;
        if (line < s.line || (line === s.line && col < s.col)) return false;
        if (line > e.line) return false;
        if (line === e.line) return inclusiveEnd ? col <= e.col : col < e.col;
        return true;
    }

    // An empty scope span (the global scope is 1:1-1:1) means "the whole file".
    function wholeFile(scope) {
        return !scope || !scope.start || !scope.end || (scope.start.line === scope.end.line && scope.start.col === scope.end.col);
    }

    const declMaps = new WeakMap();

    function declMap(index) {
        let map = declMaps.get(index);
        if (!map) {
            map = new Map();
            list(index.decls).forEach(d => {
                if (d) map.set(d.id, d);
            });
            declMaps.set(index, map);
        }
        return map;
    }

    // declAt(index, path, line, col, inclusiveEnd) -> the declaration of the reference or declaration name there.
    function declAt(index, path, line, col, inclusiveEnd) {
        if (!index) return null;
        const byId = declMap(index);
        for (const r of list(index.refs)) {
            if (r && r.file === path && rangeHas(r.range, line, col, inclusiveEnd)) {
                const d = byId.get(r.decl);
                if (d) return d;
            }
        }
        for (const d of list(index.decls)) {
            if (d && d.file === path && rangeHas(d.range, line, col, inclusiveEnd)) return d;
        }
        return null;
    }

    // enclosingProc(getLine, lineNumber) -> name of the Sub/Function around the line, or "" at the top level. It walks
    // up to the nearest procedure start or end, ignoring comments and strings.
    function enclosingProc(getLine, lineNumber) {
        const internal = IDE.lang && IDE.lang.internal;
        const strip = internal && typeof internal.stripLine === 'function' ? internal.stripLine : null;
        for (let n = lineNumber, seen = 0; n >= 1 && seen < PROC_SCAN_LIMIT; n--, seen++) {
            const raw = String(getLine(n) == null ? '' : getLine(n));
            const code = strip ? strip(raw, false).code : raw;
            if (PROC_END_RE.test(code)) return '';
            const m = PROC_START_RE.exec(code);
            if (m) return m[1];
        }
        return '';
    }

    // containerOf(index, procName, path) -> decl id of the top-level Sub/Function or the method procName (the same
    // file first), or -1. Methods of different classes may share a name; then the first one wins.
    function containerOf(index, procName, path) {
        if (!index || !procName) return -1;
        const name = lower(procName);
        let found = -1;
        for (const d of list(index.decls)) {
            if (!d || lower(d.name) !== name) continue;
            const proc = (d.kind === 'sub' || d.kind === 'function') && d.container === -1;
            if (!proc && d.kind !== 'method') continue;
            if (d.file === path) return d.id;
            if (found < 0) found = d.id;
        }
        return found;
    }

    // ownerOf(index, container) -> id of the class or TYPE whose method or property is container, or -1.
    function ownerOf(index, container) {
        if (container < 0) return -1;
        const d = list(index.decls).find(x => x && x.id === container);
        return d && (d.kind === 'method' || d.kind === 'property') ? d.container : -1;
    }

    // visibleDecls(index, {container, path, line, col, fresh}) -> declarations usable at the cursor: the top level,
    // the enclosing procedure and, inside a method, the members of its class or TYPE (no other fields or members, no
    // labels). With a fresh index, block scopes of the current file must contain the cursor. Locals come first, then
    // the members; both shadow globals of the same name.
    function visibleDecls(index, scope) {
        if (!index) return [];
        const s = scope || {};
        const container = typeof s.container === 'number' ? s.container : -1;
        const owner = ownerOf(index, container);
        const picked = list(index.decls).filter(d => {
            if (!d || d.kind === 'label') return false;
            if (owner >= 0 && d.container === owner) return namedMember(d);
            if (d.kind === 'field') return false;
            if (d.container !== -1 && d.container !== container) return false;
            if (s.fresh && d.file === s.path && !wholeFile(d.scope)) return rangeHas(d.scope, s.line, s.col, true);
            return true;
        });
        const rank = d => (d.container === container ? 0 : owner >= 0 && d.container === owner ? 1 : 2);
        const ordered = [0, 1, 2].flatMap(r => picked.filter(d => rank(d) === r));
        const seen = new Set();
        return ordered.filter(d => {
            const key = lower(d.name);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    // typeNameOf(type) -> the TYPE name a value of that index type string has: "Point" and "Point()" give "Point";
    // "Function(Double) As Body" gives "Body"; a Sub gives "".
    function typeNameOf(type) {
        const text = String(type == null ? '' : type).trim();
        if (!text) return '';
        if (PROC_TYPE_RE.test(text)) {
            const m = RESULT_TYPE_RE.exec(text);
            return m ? m[1] : '';
        }
        return text.replace(/\(.*\)$/, '');
    }

    // namedMember(d): a member that code reaches by name; constructors and operators are not.
    function namedMember(d) {
        return !NOT_MEMBER_NAMES.has(lower(d.name)) && WORD_VALID_RE.test(String(d.name == null ? '' : d.name));
    }

    // fieldsOf(index, typeName) -> what may follow "x." for a value of the declared TYPE, class, interface or enum
    // typeName: its fields, methods, properties and constants (enum members). Inherited members are not listed.
    function fieldsOf(index, typeName) {
        if (!index || !typeName) return [];
        const name = lower(typeName);
        const type = list(index.decls).find(d => d && TYPE_KINDS.has(d.kind) && lower(d.name) === name);
        if (!type) return [];
        return list(index.decls).filter(d => d && MEMBER_KINDS.has(d.kind) && d.container === type.id && namedMember(d));
    }

    // memberChain(textBefore) -> {names, partial, from} for "a(i).pos.x" before the cursor, or null. from is the
    // offset of the partial member name in textBefore.
    function memberChain(textBefore) {
        const text = String(textBefore == null ? '' : textBefore);
        const m = MEMBER_RE.exec(text);
        if (!m) return null;
        if (m.index > 0 && (IDENT_CHAR_RE.test(text[m.index - 1]) || text[m.index - 1] === '.')) return null;
        const names = Array.from(m[1].matchAll(SEGMENT_RE), s => s[1]);
        return { names, partial: m[2] || '', from: m.index + m[1].length };
    }

    // chainFields(index, names, visible) -> the fields after names[0].names[1]…; names[0] is a visible declaration.
    function chainFields(index, names, visible) {
        if (!index || !names.length) return [];
        const first = lower(names[0]);
        const head = list(visible).find(d => lower(d.name) === first);
        if (!head) return [];
        let type = typeNameOf(head.type);
        for (let i = 1; i < names.length && type; i++) {
            const name = lower(names[i]);
            const field = fieldsOf(index, type).find(f => lower(f.name) === name);
            type = field ? typeNameOf(field.type) : '';
        }
        return type ? fieldsOf(index, type) : [];
    }

    function procParams(index, id) {
        return list(index && index.decls)
            .filter(d => d && d.kind === 'parameter' && d.container === id && d.range && d.range.start)
            .sort((a, b) => (a.range.start.line - b.range.start.line) || (a.range.start.col - b.range.start.col));
    }

    // The short scene helpers are ordinary BASIC procedures in the prelude.
    // Offer them even before the user has typed their first reference.
    function physicsOptions(cm, ref, t) {
        const options = [];
        const helpers = {
            Physics2D: 'sprite', Physics3D: 'model',
            PhysicsFrame2D: '', PhysicsScene3D: '', PhysicsFrame3D: '',
            Floor3D: 'y', Ball3D: 'x y z radius', Box3D: 'x y z w h depth', Cylinder3D: 'x y z radius h'
        };
        for (const [label, fields] of Object.entries(helpers)) {
            const topic = ref.topics.get(lower(label));
            if (!topic || topic.id !== 'physics' || ref.builtins.has(lower(label))) continue;
            const base = { label, type: 'function', detail: t('wasbas.editor.kind_builtin'), info: () => topicInfo(t, topic) };
            if (fields) {
                const text = label + '(' + fields.split(' ').map(snippetField).join(', ') + ')';
                options.push(cm.snippetCompletion(text, base));
            } else options.push(base);
        }
        return options;
    }

    function snippetField(name) {
        return '${' + String(name == null ? '' : name).replace(/[{}$\\]/g, '') + '}';
    }

    // snippetFor(builtin): functions with required parameters "Mid(${s}, ${start})"; subs with their required
    // parameters (all when none is required) "Locate ${row}, ${col}"; otherwise "".
    function snippetFor(b) {
        if (!b) return '';
        const sig = list(b.signatures)[0];
        const params = sig ? list(sig.params).filter(Boolean) : [];
        const required = params.filter(p => !p.optional);
        if (b.kind === 'function') return required.length ? b.name + '(' + required.map(p => snippetField(p.name)).join(', ') + ')' : '';
        if (b.kind === 'sub') {
            const used = required.length ? required : params;
            return used.length ? b.name + ' ' + used.map(p => snippetField(p.name)).join(', ') : '';
        }
        return '';
    }

    // returnsValue(decl): a Function, or a method whose index type is a Function type ("Function(Integer) As Long").
    function returnsValue(decl) {
        return decl.kind === 'function' || (decl.kind === 'method' && /^function/i.test(String(decl.type || '')));
    }

    function procSnippet(index, decl) {
        const params = procParams(index, decl.id);
        if (!params.length) return '';
        const fields = params.map(p => snippetField(p.name)).join(', ');
        return returnsValue(decl) ? decl.name + '(' + fields + ')' : decl.name + ' ' + fields;
    }

    // wordAt(text, at) -> {from, to, text} of the identifier around offset at (both ends count), or null.
    function wordAt(text, at) {
        WORD_RE.lastIndex = 0;
        let m;
        while ((m = WORD_RE.exec(text)) !== null) {
            const from = m.index;
            const to = from + m[0].length;
            if (at >= from && at <= to) return { from, to, text: m[0] };
            if (from > at) break;
        }
        return null;
    }

    // declByName(index, name, scope) -> a visible declaration, else a label of the enclosing procedure, or null.
    function declByName(index, name, scope) {
        if (!index || !name) return null;
        const key = lower(name);
        const visible = visibleDecls(index, scope).find(d => lower(d.name) === key);
        if (visible) return visible;
        const container = scope && typeof scope.container === 'number' ? scope.container : -1;
        return list(index.decls).find(d => d && d.kind === 'label' && d.container === container && lower(d.name) === key) || null;
    }

    function declText(decl) {
        const name = String((decl && decl.name) || '');
        const type = String((decl && decl.type) || '');
        switch (decl && decl.kind) {
            case 'sub': return 'Sub ' + name + (PROC_TYPE_RE.test(type) ? type.slice(3).trim() : '');
            case 'function': return 'Function ' + name + (PROC_TYPE_RE.test(type) ? type.slice(8).trim() : (type ? ' As ' + type : ''));
            case 'type': return 'Type ' + name;
            case 'class': return 'Class ' + name;
            case 'interface': return 'Interface ' + name;
            case 'enum': return 'Enum ' + name;
            case 'property': return 'Property ' + name + (type ? ' As ' + type : '');
            case 'method': return declText({ name, type, kind: returnsValue(decl) ? 'function' : 'sub' });
            case 'label': return name + ':';
            case 'constant': return 'Const ' + name + (type ? ' As ' + type : '');
            default: return type ? name + ' As ' + type : name;
        }
    }

    function paramText(p) {
        if (!p) return '';
        const text = String(p.name == null ? '' : p.name) + (p.type ? ' As ' + p.type : '');
        if (!p.optional) return text;
        return '[' + text + (p.default !== undefined && p.default !== null && p.default !== '' ? ' = ' + p.default : '') + ']';
    }

    // ---- info blocks (hover and completion info; styled by the editor theme) ---------------------------------------------

    function node(tag, className, text) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (text !== undefined && text !== null && text !== '') el.textContent = String(text);
        return el;
    }

    function infoBox(signature, kind) {
        const box = node('div', 'wb-cm-info');
        const head = node('div', 'wb-cm-info-head');
        head.appendChild(node('span', 'wb-cm-info-sig', signature));
        head.appendChild(node('span', 'wb-cm-info-kind', kind));
        box.appendChild(head);
        return box;
    }

    function appendList(box, t, items) {
        if (!items.length) return;
        box.appendChild(node('div', 'wb-cm-info-label', t('wasbas.editor.parameters')));
        const ul = node('ul', 'wb-cm-info-params');
        items.forEach(text => ul.appendChild(node('li', '', text)));
        box.appendChild(ul);
    }

    function appendExample(box, t, example) {
        if (!example) return;
        box.appendChild(node('div', 'wb-cm-info-label', t('wasbas.editor.example')));
        box.appendChild(node('pre', 'wb-cm-info-example', example));
    }

    function builtinInfo(t, b) {
        const sigs = list(b.signatures).filter(Boolean);
        const first = sigs[0] || null;
        const box = infoBox(first && first.label ? first.label : b.name, t('wasbas.editor.kind_builtin'));
        sigs.slice(1).forEach(s => {
            if (s.label) box.appendChild(node('div', 'wb-cm-info-sig', s.label));
        });
        if (b.doc) box.appendChild(node('div', 'wb-cm-info-doc', b.doc));
        appendList(box, t, (first ? list(first.params) : []).filter(Boolean).map(paramText));
        if (first && first.returns) box.appendChild(node('div', 'wb-cm-info-returns', t('wasbas.editor.returns', { type: first.returns })));
        appendExample(box, t, b.example);
        return box;
    }

    function declInfo(t, decl, index) {
        const box = infoBox(declText(decl), kindLabel(t, decl.kind));
        if (decl.doc) box.appendChild(node('div', 'wb-cm-info-doc', decl.doc));
        if (decl.kind === 'sub' || decl.kind === 'function' || decl.kind === 'method') {
            appendList(box, t, procParams(index, decl.id).map(p => p.name + (p.type ? ' As ' + p.type : '')));
            const result = returnsValue(decl) ? RESULT_TYPE_RE.exec(String(decl.type || '')) : null;
            if (result) box.appendChild(node('div', 'wb-cm-info-returns', t('wasbas.editor.returns', { type: result[1] })));
        }
        return box;
    }

    function topicInfo(t, topic) {
        const box = infoBox(topic.title || topic.id || '', t('wasbas.editor.kind_keyword'));
        if (topic.body) box.appendChild(node('div', 'wb-cm-info-doc', topic.body));
        appendExample(box, t, topic.example);
        return box;
    }

    // ---- checker -----------------------------------------------------------------------------------------------------

    // createChecker(cm, o) -> {extensions, docChanged, pathChanged, checkNow, goToDefinition, format, dispose}.
    // o: {t, api, reference, getFiles, onDiagnostics, getView, getPath, isReadonly, setStatus, flash}.
    function createChecker(cm, o) {
        const ref = derive(o.reference);
        let timer = 0;
        let seq = 0;
        let docGen = 0;
        let inflight = null;
        let controller = null;
        let disposed = false;
        let lastIndex = null;
        let indexGen = -1;
        let indexPath = null;
        let lastDiagnostics = [];
        let staticOptions = null;

        function isFresh() {
            return !!lastIndex && indexGen === docGen && indexPath === o.getPath();
        }

        function scopeAt(state, pos) {
            const line = state.doc.lineAt(pos);
            const path = o.getPath();
            const proc = enclosingProc(n => state.doc.line(n).text, line.number);
            return { container: containerOf(lastIndex, proc, path), path, line: line.number, col: pos - line.from + 1, fresh: isFresh() };
        }

        function mergeOptions(first, second) {
            const seen = new Set();
            return first.concat(second).filter(option => {
                const key = lower(option.label);
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            });
        }

        function staticList() {
            if (staticOptions) return staticOptions;
            const builtins = physicsOptions(cm, ref, o.t);
            list(o.reference && o.reference.builtins).forEach(b => {
                if (!b || typeof b.name !== 'string') return;
                const base = {
                    label: b.name,
                    type: b.kind === 'const' ? 'constant' : b.kind === 'statement' ? 'keyword' : 'function',
                    detail: o.t('wasbas.editor.kind_builtin'),
                    info: () => builtinInfo(o.t, b)
                };
                const snippet = snippetFor(b);
                builtins.push(snippet ? cm.snippetCompletion(snippet, base) : base);
                list(b.aliases).forEach(alias => {
                    if (WORD_VALID_RE.test(String(alias))) builtins.push(Object.assign({}, base, { label: String(alias), boost: -1 }));
                });
            });
            const types = [];
            ref.types.forEach(name => types.push({ label: name, type: 'type', detail: o.t('wasbas.editor.kind_type') }));
            const keywords = [];
            ref.keywords.forEach((name, key) => {
                const topic = ref.topics.get(key);
                const option = { label: name, type: 'keyword', detail: o.t('wasbas.editor.kind_keyword') };
                if (topic) option.info = () => topicInfo(o.t, topic);
                keywords.push(option);
            });
            staticOptions = mergeOptions(mergeOptions(builtins, types), keywords);
            return staticOptions;
        }

        function declOption(decl, index) {
            const option = { label: decl.name, type: DECL_ICONS[decl.kind] || 'variable', detail: kindLabel(o.t, decl.kind), info: () => declInfo(o.t, decl, index), boost: 1 };
            const snippet = decl.kind === 'sub' || decl.kind === 'function' || decl.kind === 'method' ? procSnippet(index, decl) : '';
            return snippet ? cm.snippetCompletion(snippet, option) : option;
        }

        function typeOptions(index) {
            const user = index ? list(index.decls).filter(d => d && TYPE_KINDS.has(d.kind) && d.container === -1).map(d => declOption(d, index)) : [];
            const builtin = [];
            ref.types.forEach(name => builtin.push({ label: name, type: 'type', detail: o.t('wasbas.editor.kind_type') }));
            return mergeOptions(user, builtin);
        }

        function complete(context) {
            const state = context.state;
            const pos = context.pos;
            if (QUIET_NODES.has(cm.syntaxTree(state).resolveInner(pos, -1).name)) return null;
            const line = state.doc.lineAt(pos);
            const before = line.text.slice(0, pos - line.from);
            const index = lastIndex;
            const member = memberChain(before);
            if (member) {
                if (!index) return null;
                const fields = chainFields(index, member.names, visibleDecls(index, scopeAt(state, pos)));
                if (!fields.length) return null;
                return { from: line.from + member.from, options: fields.map(f => declOption(f, index)), validFor: WORD_VALID_RE };
            }
            const word = context.matchBefore(WORD_BEFORE_RE);
            if (!word && !context.explicit) return null;
            const from = word ? word.from : pos;
            const prefix = before.slice(0, from - line.from);
            if (NUMBER_TAIL_RE.test(prefix)) return null;
            const scope = scopeAt(state, pos);
            let options;
            if (GOTO_RE.test(prefix)) {
                options = index ? list(index.decls).filter(d => d && d.kind === 'label' && d.container === scope.container).map(d => declOption(d, index)) : [];
            } else if (AS_RE.test(prefix)) {
                options = typeOptions(index);
            } else {
                options = mergeOptions(index ? visibleDecls(index, scope).map(d => declOption(d, index)) : [], staticList());
            }
            return options.length ? { from, options, validFor: WORD_VALID_RE } : null;
        }

        // findDecl: a fresh index answers by position; otherwise (or when that finds nothing) the word under the
        // cursor is looked up as a member or by name.
        function findDecl(state, pos) {
            const index = lastIndex;
            if (!index) return null;
            const scope = scopeAt(state, pos);
            if (scope.fresh) {
                const hit = declAt(index, scope.path, scope.line, scope.col, true);
                if (hit) return hit;
            }
            const line = state.doc.lineAt(pos);
            const word = wordAt(line.text, pos - line.from);
            if (!word) return null;
            const member = memberChain(line.text.slice(0, word.from));
            if (member && member.partial === '') {
                const key = lower(word.text);
                return chainFields(index, member.names, visibleDecls(index, scope)).find(f => lower(f.name) === key) || null;
            }
            return declByName(index, word.text, scope);
        }

        function describe(state, pos, word, line) {
            const decl = findDecl(state, pos);
            if (decl) return declInfo(o.t, decl, lastIndex);
            const key = lower(word.text);
            const builtin = ref.builtins.get(key);
            const blockEnd = key === 'end' && END_BLOCK_RE.test(line.text.slice(word.to));
            if (builtin && !blockEnd) return builtinInfo(o.t, builtin);
            const topic = ref.topics.get(key);
            if (topic) return topicInfo(o.t, topic);
            if (ref.keywords.has(key)) return infoBox(ref.keywords.get(key), o.t('wasbas.editor.kind_keyword'));
            if (ref.types.has(key)) return infoBox(ref.types.get(key), o.t('wasbas.editor.kind_type'));
            return null;
        }

        function hover(view, pos, side) {
            const state = view.state;
            if (QUIET_NODES.has(cm.syntaxTree(state).resolveInner(pos, side).name)) return null;
            const line = state.doc.lineAt(pos);
            const word = wordAt(line.text, pos - line.from);
            if (!word) return null;
            const dom = describe(state, pos, word, line);
            if (!dom) return null;
            return { pos: line.from + word.from, end: line.from + word.to, above: true, create: () => ({ dom }) };
        }

        // buildRequest: the project files with the editor text for the current path; only path and text are sent
        // (the server rejects unknown fields).
        function buildRequest(view) {
            const given = o.getFiles() || {};
            const path = o.getPath();
            const server = path.startsWith('server/');
            const text = view.state.doc.toString();
            const files = [];
            let seen = false;
            for (const f of list(given.files)) {
                if (!f || typeof f.path !== 'string') continue;
                if (server ? f.path !== path : f.path.startsWith('server/')) continue;
                if (f.path === path) {
                    files.push({ path, text });
                    seen = true;
                } else {
                    files.push({ path: f.path, text: String(f.text == null ? '' : f.text) });
                }
            }
            if (!seen && /\.bas$/i.test(path)) files.push({ path, text });
            if (!files.length) return null;
            const request = { files };
            if (server) request.entry = path;
            else if (typeof given.entry === 'string' && given.entry) request.entry = given.entry;
            return request;
        }

        function applyLint() {
            const view = o.getView();
            if (disposed || !view) return;
            const items = lintItems(view.state.doc, lastDiagnostics, o.getPath(), d => diagMessage(o.t, d));
            view.dispatch(cm.setDiagnostics(view.state, items));
        }

        function apply(body, gen, path) {
            const diagnostics = body && Array.isArray(body.diagnostics) ? body.diagnostics : [];
            lastDiagnostics = diagnostics;
            const index = body && body.index;
            if (index && Array.isArray(index.decls) && Array.isArray(index.refs)) {
                lastIndex = index;
                indexGen = gen;
                indexPath = path;
            }
            applyLint();
            o.setStatus({ count: diagnostics.length });
            o.onDiagnostics(diagnostics);
        }

        function run() {
            clearTimeout(timer);
            timer = 0;
            const view = o.getView();
            if (disposed || !view) return Promise.resolve();
            const request = buildRequest(view);
            if (!request) return Promise.resolve();
            const id = ++seq;
            const gen = docGen;
            const path = o.getPath();
            if (controller) controller.abort();
            const ctl = typeof AbortController === 'function' ? new AbortController() : null;
            controller = ctl;
            o.setStatus({ checking: true });
            const options = { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(request) };
            if (ctl) options.signal = ctl.signal;
            const job = { gen, path, promise: null };
            job.promise = Promise.resolve()
                .then(() => o.api('/api/wasbas/check', options))
                .then(body => {
                    if (!disposed && id === seq && gen === docGen && path === o.getPath()) apply(body, gen, path);
                }, () => {
                    // Network errors, aborts and 4xx answers keep the previous marks.
                })
                .then(() => {
                    if (inflight === job) inflight = null;
                    if (id !== seq || disposed) return;
                    controller = null;
                    o.setStatus({ checking: false });
                });
            inflight = job;
            return job.promise;
        }

        function schedule(delay) {
            if (disposed) return;
            clearTimeout(timer);
            timer = setTimeout(run, delay);
        }

        function docChanged() {
            docGen++;
            schedule(CHECK_DELAY_MS);
        }

        function pathChanged() {
            docGen++;
            applyLint();
            schedule(0);
        }

        // checkNow -> Promise that settles when a check of the current text has finished (reusing one in flight).
        function checkNow() {
            if (disposed) return Promise.resolve();
            if (inflight && inflight.gen === docGen && inflight.path === o.getPath() && !timer) return inflight.promise;
            return run();
        }

        function goToDefinition() {
            if (disposed || !o.getView()) return Promise.resolve(false);
            const gen = docGen;
            const ready = isFresh() ? Promise.resolve() : checkNow();
            return ready.then(() => {
                const view = o.getView();
                if (disposed || !view || docGen !== gen) return false;
                const decl = findDecl(view.state, view.state.selection.main.head);
                if (!decl || decl.file !== o.getPath() || !decl.range || !decl.range.start) {
                    o.flash(o.t('wasbas.editor.no_definition'));
                    return false;
                }
                const doc = view.state.doc;
                const from = toOffset(doc, decl.range.start.line, decl.range.start.col);
                const end = decl.range.end || decl.range.start;
                const to = Math.max(from, toOffset(doc, end.line, end.col));
                view.dispatch({ selection: { anchor: from, head: to }, effects: cm.EditorView.scrollIntoView(from, { y: 'center' }) });
                view.focus();
                return true;
            });
        }

        // format -> Promise<boolean>: true when the server formatted the text (the document changes only if
        // ok && changed). The caret keeps its line and its distance from the first non-blank character.
        function format() {
            const view = o.getView();
            if (disposed || !view || o.isReadonly()) return Promise.resolve(false);
            const path = o.getPath();
            const text = view.state.doc.toString();
            const gen = docGen;
            const request = { text };
            if (path) request.path = path;
            return Promise.resolve()
                .then(() => o.api('/api/wasbas/format', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(request) }))
                .then(body => {
                    const current = o.getView();
                    if (disposed || !current || docGen !== gen || o.getPath() !== path || current.state.doc.toString() !== text) return false;
                    if (!body || body.ok !== true) {
                        o.flash(o.t('wasbas.editor.format_failed'));
                        return false;
                    }
                    if (body.changed === true && typeof body.text === 'string' && body.text !== text) {
                        const head = current.state.selection.main.head;
                        const oldLine = current.state.doc.lineAt(head);
                        const oldIndent = /^[ \t]*/.exec(oldLine.text)[0].length;
                        const inCode = Math.max(0, head - oldLine.from - oldIndent);
                        const lines = body.text.split(/\r\n?|\n/);
                        const number = Math.min(oldLine.number, lines.length);
                        let lineFrom = 0;
                        for (let i = 0; i < number - 1; i++) lineFrom += lines[i].length + 1;
                        const lineText = lines[number - 1];
                        const caret = Math.min(lineFrom + /^[ \t]*/.exec(lineText)[0].length + inCode, lineFrom + lineText.length);
                        current.dispatch({
                            changes: { from: 0, to: current.state.doc.length, insert: body.text },
                            selection: { anchor: caret },
                            scrollIntoView: true,
                            userEvent: 'input.format'
                        });
                    }
                    o.flash(o.t('wasbas.editor.formatted'));
                    return true;
                }, () => false);
        }

        function extensions() {
            return [
                cm.autocompletion({ override: [complete], activateOnTypingDelay: 120, maxRenderedOptions: 80 }),
                cm.hoverTooltip(hover, { hoverTime: 350 })
            ];
        }

        function dispose() {
            disposed = true;
            seq++;
            clearTimeout(timer);
            timer = 0;
            if (controller) controller.abort();
            controller = null;
            inflight = null;
        }

        return { extensions, docChanged, pathChanged, checkNow, goToDefinition, format, dispose };
    }

    IDE.reference = reference;
    IDE.createChecker = createChecker;
    IDE.checkInternal = {
        derive, toOffset, toLineCol, kindLabel, diagMessage, lintItems, rangeHas, declAt, enclosingProc, containerOf,
        visibleDecls, typeNameOf, fieldsOf, memberChain, chainFields, snippetFor, physicsOptions, procSnippet, wordAt, declByName,
        declText, paramText
    };
})();
