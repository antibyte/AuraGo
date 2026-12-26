/* Takes the line of a start entry apart, for a debugger that needs the program and its arguments one by one. The line is only
   read here, nothing executes it.
     readShellLine(text) -> { env: { NAME: value }, words: [text] }    one simple command. words are what /bin/sh hands to the
                                                                       program, the program itself first; [] when only variables are set
                         or { no, part }                               why the line is more than that
       no    'part'   the shell would have to do something: part is that piece of the line, "&&" or "$HOME"
             'lines'  several commands below each other
             'open'   part is a quotation mark that nothing closes
             'empty'  nothing is there
   The shells behind /bin/sh do not agree on everything: "$'…'" and "{a,b}" mean one thing to dash and another to bash. Such a
   piece is a "no" as well, never a guess. What a wildcard stands for only the folder knows, so it is one too.
   Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugShellLine = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const OPERATORS = ['&&', '||', ';;', '>>', '<<', '>&', '<&', '&>', '|&', '&', '|', ';', '<', '>', '(', ')'];
    // Where a command begins these are no program. The last ones are words of bash only.
    const RESERVED = new Set(['!', '{', '}', 'case', 'do', 'done', 'elif', 'else', 'esac', 'fi', 'for', 'if', 'in', 'then', 'until', 'while', '[[', 'function', 'select', 'time', 'coproc']);
    const PART_MAX = 40;

    class No extends Error {
        constructor(no, part = '') {
            super(no);
            this.answer = { no, part: part.slice(0, PART_MAX) };
        }
    }

    // What begins with this "$" and is more than the sign itself, '' when it is only that.
    function expansionAt(text, at) {
        const rest = text.slice(at, at + 200);
        if (rest[1] === '{') return rest.slice(0, rest.indexOf('}') + 1 || rest.length);
        if (rest[1] === '(' || rest[1] === '[') return rest.slice(0, 2);
        const name = /^\$(?:[A-Za-z_][A-Za-z0-9_]*|[0-9@*#?$!-])/.exec(rest);
        return name ? name[0] : '';
    }

    function readShellLine(line) {
        try {
            return read(String(line === undefined || line === null ? '' : line));
        } catch (err) {
            if (err instanceof No) return err.answer;
            throw err;
        }
    }

    function read(text) {
        const env = [];
        const words = [];
        let word = null;   // { text, name, bare, last }. name: of the variable. bare: nothing quoted so far. last: its last sign when that stood alone
        let ended = false; // a line break came after the command
        let at = 0;

        function open() {
            if (ended) throw new No('lines');
            word = word || { text: '', name: '', bare: true, last: '' };
            return word;
        }
        function close() {
            if (!word) return;
            if (word.name) env.push([word.name, word.text]);
            else if (!words.length && word.bare && RESERVED.has(word.text)) throw new No('part', word.text);
            else words.push(word.text);
            word = null;
        }
        // What a quotation mark or a backslash protects means itself.
        function keep(signs) { Object.assign(open(), { text: word.text + signs, bare: false, last: 'quoted' }); }

        // Both begin at the quotation mark and end behind the closing one.
        function single() {
            const end = text.indexOf("'", at + 1);
            if (end < 0) throw new No('open', "'");
            keep(text.slice(at + 1, end));
            at = end + 1;
        }
        function double() {
            keep('');
            for (at += 1; text[at] !== '"'; at += 1) {
                const sign = text[at];
                if (sign === undefined) throw new No('open', '"');
                if (sign === '\0') throw new No('part', '\\0');
                if (sign === '`') throw new No('part', sign);
                if (sign === '$' && expansionAt(text, at)) throw new No('part', expansionAt(text, at));
                if (sign === '\\' && at + 1 < text.length && '$`"\\\n'.includes(text[at + 1])) {
                    at += 1;
                    if (text[at] !== '\n') keep(text[at]);
                } else {
                    keep(sign);
                }
            }
            at += 1;
        }

        function plain(sign) {
            open();
            if (sign === '~' && (!word.last || word.name && word.last === ':')) throw new No('part', sign);
            if (!word.name) {
                // Behind the command "A=1" is an argument like any other.
                const before = sign === '=' && word.bare && !words.length ? word.text : '';
                if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(before)) {
                    Object.assign(word, { text: '', name: before, last: '' });
                    return;
                }
                // Bash adds to a variable with it, dash looks for a program of that name.
                if (/^[A-Za-z_][A-Za-z0-9_]*\+$/.test(before)) throw new No('part', before + sign);
                if (sign === '*' || sign === '?') throw new No('part', sign);
                const rest = text.slice(at, at + 200);
                // No file has the name of a pytest test: tests/test_a.py::test_b[1-2].
                const list = sign === '[' && !word.text.includes('::') ? /^\[[^\s\]]+\]/.exec(rest) : null;
                const several = sign === '{' ? /^\{[^\s{}]*(?:,|\.\.)[^\s}]*\}/.exec(rest) : null;
                if (list || several) throw new No('part', (list || several)[0]);
            }
            Object.assign(word, { text: word.text + sign, last: sign });
        }

        while (at < text.length) {
            const sign = text[at];
            const next = text[at + 1];
            if (sign === "'") single();
            else if (sign === '"') double();
            else if (sign === '\\') {
                if (next === undefined) throw new No('open', sign);
                if (next !== '\n') keep(next); // else the line goes on below
                at += 2;
            } else if (sign === ' ' || sign === '\t' || sign === '\n') {
                close();
                ended = ended || sign === '\n' && words.length + env.length > 0;
                at += 1;
            } else if (sign === '#' && !word) {
                at = text.indexOf('\n', at) < 0 ? text.length : text.indexOf('\n', at);
            } else {
                if (ended) throw new No('lines');
                if (sign === '\0') throw new No('part', '\\0'); // no argument can hold it
                const quoted = sign === '$' && (next === "'" || next === '"') ? sign + next : '';
                const part = sign === '`' ? sign : sign === '$' ? quoted || expansionAt(text, at) : OPERATORS.find(one => text.startsWith(one, at));
                if (part) throw new No('part', part);
                plain(sign);
                at += 1;
            }
        }
        close();
        if (!words.length && !env.length) throw new No('empty');
        if ([...words, ...env.flat()].some(one => one.includes('\0'))) throw new No('part', '\\0');
        return { env: Object.fromEntries(env), words };
    }

    return { readShellLine };
});
