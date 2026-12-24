// The symbols of a file from the answer of a language server, in the shape that the scan of the outline has, so that nobody
// who shows symbols has to know where they come from:
//
//   { name, kind, sign, line, column, level, endLine, container, detail, counted }
//
// kind is one of function, class, type, variable, module. line and column begin at 1 and point at the name. endLine is the last
// line of the symbol, 0 when the server does not say. counted: the symbol has the number of its references above it, see
// lsp-counts.js.
//
// Every server answers in its own way (see lsp-config.js for the versions that were looked at): gopls lists a method beside
// its type as "(*Store).Put", TypeScript sorts by name and lists callbacks as "sats.map() callback", Pyright lists the local
// variables of a function, and wasbas-lsp gives the first line as the place of a whole function.
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioSymbolsModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const KINDS = {
        2: ['module', '{}'], 3: ['module', '{}'], 4: ['module', '{}'], 5: ['class', ''], 6: ['function', ''], 9: ['function', ''], 10: ['type', 'E'],
        11: ['type', 'I'], 12: ['function', ''], 23: ['type', 'S'], 25: ['function', ''], 26: ['type', '']
    };
    const COUNTED = ['function', 'class', 'type'];
    // Called by the system, the test runner or the language itself: nobody refers to them, and that says nothing.
    const ENTRY_POINTS = {
        go: /^(?:main|init|(?:Test|Benchmark|Example|Fuzz)(?:[^a-z].*)?)$/, python: /^(?:main|__\w+__|test_\w*|setUp|tearDown)$/, cpp: /^(?:main|WinMain|~.*)$/, wasbas: /^main$/i
    };
    const CONSTRUCTOR = 9;
    const CONSTRUCTORS = ['constructor', '__init__']; // Pyright and the scan only know the name.
    const isCounted = (kind, name, language) => COUNTED.includes(kind) && !CONSTRUCTORS.includes(name) && !(ENTRY_POINTS[language] || /^$/).test(name);
    const INTERFACE = 11;
    // const kindOf = (sat: Satellite) => …   For the server it is a constant, for a reader a function.
    const FUNCTION_VALUE = /^[^=]*=\s*(?:async\s+)?(?:function\b|(?:<[^>]*>\s*)?(?:\([^)]*\)|[\w$]+)\s*(?::[^=]*)?=>)/;

    // [kind, sign] of one symbol. gopls calls a type that is neither a struct nor an interface a class.
    function kindOf(symbol, language) {
        const [kind, sign] = KINDS[symbol.kind] || ['variable', ''];
        return language === 'go' && kind === 'class' ? ['type', ''] : [kind, sign];
    }

    // The name as people write it, and what it belongs to when the server puts that into the name. '' for a callback that has
    // no name of its own. A test keeps what it is called: describe("Store").
    function splitName(name, language) {
        const text = String(name || '').trim();
        if (language === 'go') {
            const method = /^\(\*?([^)[\]]+)(?:\[[^)]*\])?\)\.(.+)$/.exec(text) || /^([A-Za-z_]\w*)\.([A-Za-z_]\w*)$/.exec(text);
            return method ? { name: method[2], container: method[1] } : { name: text, container: '' };
        }
        const callback = /^(.*) callback$/.exec(text);
        if (callback) return { name: /^[\w$.]+\((["'`]).+\1/.test(callback[1]) ? callback[1] : '', container: '', call: true };
        return { name: /^[<("'`]/.test(text) ? '' : text, container: '' };
    }

    // A flat answer (SymbolInformation) becomes a tree again by what contains what.
    function nested(list) {
        const flat = list.map(item => ({ name: item.name, kind: item.kind, containerName: item.containerName, range: item.location.range, selectionRange: item.location.range, children: [] }))
            .sort((a, b) => before(a.range.start, b.range.start) || before(b.range.end, a.range.end));
        const top = [];
        const above = [];
        flat.forEach(item => {
            while (above.length && before(above[above.length - 1].range.end, item.range.end) < 0) above.pop();
            (above.length ? above[above.length - 1].children : top).push(item);
            above.push(item);
        });
        return top;
    }

    const before = (a, b) => a.line - b.line || a.character - b.character;
    // The bare name as the range of a function says nothing about how far it reaches. wasbas-lsp gives the line of its head.
    const onlyName = ({ name, range }) => range.start.line === range.end.line && range.end.character - range.start.character <= String(name).length;
    const isPlace = range => !!(range && range.start && range.end && range.start.line >= 0);

    // answer: DocumentSymbol[] or SymbolInformation[]. lineText(line) returns a line of the text that was asked about.
    function symbolsFromAnswer(answer, { language, lineText }) {
        const list = Array.isArray(answer) ? answer : [];
        const tree = list.length && list.every(item => item && item.location) ? nested(list.filter(item => isPlace(item.location.range))) : list;
        const symbols = [];
        // around: { level, container, inFunction, inInterface, inValue } of the symbol that the entries stand in.
        const walk = (entries, around) => {
            (Array.isArray(entries) ? entries : []).filter(item => item && isPlace(item.range))
                .sort((a, b) => before((a.selectionRange || a.range).start, (b.selectionRange || b.range).start))
                .forEach(item => take(item, around));
        };
        const take = (item, around) => {
            const place = isPlace(item.selectionRange) ? item.selectionRange : item.range;
            const { name, container, call } = splitName(item.name, language);
            let [kind, sign] = kindOf(item, language);
            const line = place.start.line + 1;
            if (kind === 'variable' && FUNCTION_VALUE.test(String(lineText(line) || '').slice(place.start.character))) kind = 'function';
            const inside = kind === 'function' || call;
            // What a function declares for itself is no part of an overview, nor are the fields of a value.
            const local = kind === 'variable' && (around.inFunction || around.inValue);
            if (name && !local) {
                const last = item.range.end.line + 1;
                symbols.push({
                    name, kind, sign, line, column: place.start.character + 1, level: around.level,
                    endLine: kind !== 'variable' && (onlyName(item) || (language === 'wasbas' && last === line)) ? 0 : Math.max(line, item.range.end.character === 0 && last > line ? last - 1 : last),
                    container: container || item.containerName || around.container, detail: String(item.detail || ''),
                    counted: !call && isCounted(kind, name, language) && item.kind !== CONSTRUCTOR && !around.inFunction && !around.inInterface && !around.inValue
                });
            }
            walk(item.children, {
                level: around.level + (name && !local ? 1 : 0), container: name && !local && !call ? name : around.container,
                inFunction: around.inFunction || inside, inInterface: item.kind === INTERFACE, inValue: around.inValue || (kind === 'variable' && !inside)
            });
        };
        walk(tree, { level: 0, container: '', inFunction: false, inInterface: false, inValue: false });
        // One line can hold several; what comes first in the text comes first in the list.
        return symbols.sort((a, b) => a.line - b.line || a.column - b.column);
    }

    // "func (s *Store) Put(" belongs to Store.
    function receiverOf(line) {
        const match = /^\s*func\s+\(\s*(?:[A-Za-z_]\w*\s+)?\*?\s*([A-Za-z_]\w*)/.exec(line);
        return match ? match[1] : '';
    }

    // The scan tells names and levels. This adds what the server says about them as well: container and counted. The rows for
    // the references are there from the first moment then, and stay when the server answers.
    function completeScan(symbols, { language, lineText }) {
        const above = [];
        return symbols.map(symbol => {
            while (above.length && above[above.length - 1].level >= symbol.level) above.pop();
            const parent = above[above.length - 1];
            const holder = above.every(({ kind, sign }) => kind === 'class' || kind === 'module' || (kind === 'type' && sign !== 'I'));
            above.push(symbol);
            return Object.assign({
                container: receiverOf(String(lineText(symbol.line) || '')) || (parent && parent.kind !== 'function' ? parent.name : ''),
                counted: holder && isCounted(symbol.kind, symbol.name, language) && !(parent && parent.kind === 'class' && parent.name === symbol.name)
            }, symbol);
        });
    }

    // After an edit: line and toLine have moved with the text already (moveMarks of marks-model.js). A symbol whose line was
    // edited is kept while its name still stands there. null when most of them are gone: that is another text.
    function afterEdit(before, moved, lineText) {
        const kept = [];
        moved.forEach(symbol => {
            const endLine = symbol.endLine ? symbol.toLine : 0;
            // "edited" says that one of its lines was, from the name to the end.
            const at = symbol.edited ? placeOfName(String(lineText(symbol.line) || ''), symbol.name, symbol.column - 1) : symbol.column - 1;
            if (at < 0) return;
            kept.push(symbol.edited || endLine !== symbol.endLine ? Object.assign({}, symbol, { column: at + 1, endLine, edited: false }) : symbol);
        });
        return before.length && kept.length * 2 < before.length ? null : kept;
    }

    // Where a name stands in a line, the place nearest to where it was. -1 when it is not there as a whole word.
    function placeOfName(text, name, near) {
        let best = -1;
        for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
            const whole = !/[\w$]/.test(text[at - 1] || '') && !/[\w$]/.test(text[at + name.length] || '');
            if ((whole || !/^[\w$]+$/.test(name)) && (best < 0 || Math.abs(at - near) < Math.abs(best - near))) best = at;
        }
        return best;
    }

    // [kind, sign] for an entry of workspace/symbol and for one of a call hierarchy.
    const signOfKind = (kind, language) => kindOf({ kind }, language);

    return { symbolsFromAnswer, completeScan, afterEdit, placeOfName, receiverOf, signOfKind, splitName };
});
