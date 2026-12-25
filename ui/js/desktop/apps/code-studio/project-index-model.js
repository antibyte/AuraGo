// The symbols of the project: the pattern that finds a definition in the text, and what the answers of the search and of a
// language server mean. Pure functions, see project-index-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioProjectIndexModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const WORD = '[A-Za-z0-9_$]';
    const DEFINES = ['func', 'function', 'fn', 'def', 'class', 'interface', 'struct', 'enum', 'trait', 'type', 'const', 'let', 'var', 'val', 'sub', 'property', 'module', 'namespace', 'typedef', '#define'];

    // An extended regular expression as grep -E reads it. It finds the lines that define a name with the query in it, or, with
    // loose, with the letters of the query in order. A line is only a candidate: the rules of its language decide.
    function symbolPattern(query, loose) {
        const word = String(query || '').split(/[.#:\s]+/).pop().replace(/[^\p{L}\p{N}_$]/gu, '');
        if (word.length < 2) return '';
        const letters = Array.from(word, letter => (letter === '$' ? '[$]' : letter));
        const name = `${WORD}*${letters.join(loose ? WORD + '*' : '')}${WORD}*`;
        // The second half is a function in C: the type at the beginning of the line, then the name.
        return `(^|[^A-Za-z0-9_$])(${DEFINES.join('|')})[*]?[[:space:]]+([(][^)]*[)][[:space:]]*)?${name}|^[A-Za-z_][A-Za-z0-9_ *]*[ *]${name}[[:space:]]*[(]`;
    }

    // hits: the answer of the search. rulesFor(path) returns the rules of the outline: [{ kind, regex }]. containerOf(line) and
    // signOf(line) say what a line belongs to and which letter a type has.
    function symbolsFromHits(hits, rulesFor, { containerOf, signOf }) {
        const symbols = [];
        (hits || []).forEach(hit => {
            const line = String(hit.preview || '');
            for (const rule of rulesFor(hit.path) || []) {
                const match = rule.regex.exec(line);
                if (!match) continue;
                symbols.push({ name: match[1], kind: rule.kind, sign: rule.kind === 'type' ? signOf(line) : '', container: containerOf(line), path: hit.path, line: hit.line, column: Math.max(1, line.indexOf(match[1]) + 1) });
                break;
            }
        });
        return symbols;
    }

    // The answer of workspace/symbol. gopls writes "Store.Put" into the name and the package into the container. kindOf(kind)
    // returns [kind, sign] as in symbols-model.js.
    function symbolsFromServer(list, pathForUri, kindOf) {
        return (Array.isArray(list) ? list : []).map(item => {
            const path = item && item.location && pathForUri(item.location.uri);
            const start = path && item.location.range && item.location.range.start;
            if (!start || !item.name) return null;
            const parts = String(item.name).replace(/\(.*$/, '').split('.');
            const name = parts.pop();
            const [kind, sign] = kindOf(item.kind);
            return { name, kind, sign, container: parts.pop() || '', path, line: start.line + 1, column: start.character + 1 };
        }).filter(Boolean);
    }

    // One entry per place, the first source wins.
    function mergeSymbols(...lists) {
        const known = new Set();
        return lists.flat().filter(symbol => {
            const key = `${symbol.path}:${symbol.line}:${symbol.name}`;
            if (known.has(key)) return false;
            known.add(key);
            return true;
        });
    }

    return { symbolPattern, symbolsFromHits, symbolsFromServer, mergeSymbols };
});
