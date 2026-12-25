/* The tests of a project from its source lines, without running anything.
     testSearch(runner, project) -> { query, regex, include, limit, read } for GET /search, or null when the runner has no single
       tests. read: the hits only say in which files tests are; read these files and hand over all of their lines
     testsInLines(runner, matches) -> [{ id, name, path: [], file, line, place, n, groups, group, template }], in the order of the
       lines. id, place, n and groups are those of the events of the runner, see test-events.js.
       matches: [{ file, line, text }], text with its indentation, file below the folder of the project. Either the hits of the
       search or all lines of a file, which finds a little more. Files that are none of runner.files are left out
         group     true: a describe, a class or a module that has tests. It can be run, and has no result of its own
         template  true: a test with a table, for example test.each. Only a run knows its cases
     caseOf(runner, tests, event) -> the template of the list that an event is a case of, or null
     splitSearch(include, files) -> [{ include, files }], the same search in smaller parts for when the server has cut its answer
       off, or null when the names of the files are too much alike. Without include each file has to be read by itself
     testAtLine(tests, lines, line) -> the innermost of the tests of a file that the line (from 1 on) belongs to, or null. lines:
       the texts of the file
   A test whose name is not written out is left out, and so is everything in comments and in texts. Pure functions without DOM
   access. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioTestEvents);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestScan = api;
})(typeof window !== 'undefined' ? window : null, EVENTS => {
    'use strict';

    const { testId, nameParts, fitsParts } = EVENTS;
    const LIMIT = 2000;    // The most the server gives.
    const LONGEST = 2000;  // Nobody writes a test in a longer line, and its spaces alone could keep an expression busy.
    const ODD_BACKTICKS = '^[^`]*`([^`]*`[^`]*`)*[^`]*$';
    const COMMENT = '/\\*|\\*/';

    /* ---- Lines without comments and without the inside of long texts ---- */

    const LANGUAGES = {
        go: { comment: '//', long: { '/*': '*/', '`': '`' }, quotes: '"\'', signs: /["'`/]/g },
        js: { comment: '//', long: { '/*': '*/', '`': '`' }, quotes: '"\'', signs: /["'`/]/g },
        python: { comment: '#', long: { '"""': '"""', "'''": "'''" }, quotes: '"\'', signs: /["'#]/g },
        rust: { comment: '//', long: { '/*': '*/', '"': '"', 'r"': '"', 'r#"': '"#', 'r##"': '"##' }, quotes: '', signs: /["r/]/g }
    };

    // Reads the lines of a file one after the other and remembers what is still open at the end of each.
    function lineReader(language) {
        const { comment, long, quotes, signs } = LANGUAGES[language];
        const starts = Object.keys(long).sort((a, b) => b.length - a.length);
        let open = '';

        function find(text, closer, from) {
            const hasEscapes = closer === '"' || closer === "'" || closer === '`' && language === 'js';
            for (let at = from; at < text.length; at += 1) {
                if (text[at] === '\\' && hasEscapes) at += 1;
                else if (text.startsWith(closer, at)) return at;
            }
            return -1;
        }
        const read = text => {
            let code = '';
            let at = 0;
            while (at < text.length) {
                if (open) {
                    const end = find(text, open, at);
                    if (end < 0) return code;
                    code += ' '.repeat(end + open.length - at);
                    at = end + open.length;
                    open = '';
                    continue;
                }
                // Nothing of interest stands before the next of these signs.
                signs.lastIndex = at;
                const next = signs.exec(text);
                if (!next) return code + text.slice(at);
                code += text.slice(at, next.index);
                at = next.index;
                if (text.startsWith(comment, at)) return code;
                const start = starts.find(one => text.startsWith(one, at) && !(one[0] === 'r' && /\w/.test(text[at - 1] || '')));
                const quote = !start && quotes.includes(text[at]) ? text[at] : '';
                if (!start && !quote) {
                    code += text[at];
                    at += 1;
                    continue;
                }
                const from = at + (start || quote).length;
                const closer = start ? long[start] : quote;
                const end = find(text, closer, from);
                if (end < 0) {
                    // A text in quotes ends with its line, whatever is missing.
                    if (start) open = closer;
                    return code + (start || quote);
                }
                code += start === '/*' ? ' '.repeat(end + closer.length - at) : text.slice(at, end + closer.length);
                at = end + closer.length;
            }
            return code;
        };
        return text => read(text).slice(0, LONGEST);
    }

    const indentOf = text => /^\s*/.exec(text)[0].replace(/\t/g, '    ').length;

    // What a text in the source stands for, null when it is not written out.
    function literal(source) {
        const quote = source[0];
        const inside = source.slice(1, -1);
        if (!inside.includes('\\')) return inside;
        const signs = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0', a: '\x07' };
        let isKnown = true;
        const text = inside.replace(/\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([^]))/g, (all, long, four, two, sign) => {
            const code = long || four || two;
            if (code) return String.fromCodePoint(Math.min(parseInt(code, 16), 0x10ffff));
            if (/[1-9ux]/.test(sign)) isKnown = false;
            return sign in signs ? signs[sign] : sign;
        });
        return isKnown || quote === '`' ? text : null;
    }

    /* ---- Collecting ---- */

    // The tests of one file. A group is only one when a test is in it.
    function collector(file, place) {
        const found = [];
        const seen = new Map();
        const add = (test, { counts = true } = {}) => {
            const { name, path } = test;
            const key = testId(place, path, name);
            const n = counts && !test.group ? (seen.get(key) || 0) + 1 : 1;
            seen.set(key, n);
            const entry = { id: testId(place, path, name, n), name, path, file, line: test.line, place };
            if (n > 1) entry.n = n;
            if (Number.isInteger(test.groups) && test.groups < path.length) entry.groups = test.groups;
            if (test.group) entry.group = true;
            if (test.template) entry.template = true;
            found.push(entry);
            return entry;
        };
        const done = () => {
            const used = new Set();
            found.forEach(test => { if (!test.group) test.path.forEach((name, at) => used.add(testId(place, test.path.slice(0, at), name))); });
            return found.filter(test => !test.group || used.has(testId(place, test.path, test.name)));
        };
        return { add, done, found };
    }

    /* ---- Go ---- */

    // As the package testing writes the name of a test below another one.
    function goName(name) {
        return Array.from(name).map(sign => {
            if (/\s/.test(sign) || sign === '\u0085') return '_';
            if (sign >= ' ' && !/[\u007f-\u00a0\u00ad\u200b-\u200f\u2028-\u202e\ufeff]/.test(sign)) return sign;
            const code = sign.codePointAt(0);
            const short = { 7: '\\a', 8: '\\b' }[code];
            return short || (code < 0x80 ? '\\x' + code.toString(16).padStart(2, '0') : '\\u' + code.toString(16).padStart(4, '0'));
        }).join('');
    }

    function goTests(file, lines) {
        const { add, done } = collector(file, file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '');
        const read = lineReader('go');
        let example = null;
        let above = [];                   // the test and the t.Run around a line: { indent, path }
        const names = new Map();
        for (const { line, text } of lines) {
            // The output of an example stands in a comment.
            if (example && /^\s*\/\/\s*(?:unordered )?output:/i.test(text)) {
                add(example);
                example = null;
            }
            const code = read(text);
            const func = /^func\s+(\w*)\s*\(([^)]*)\)/u.exec(code) || /^func\b/.exec(code);
            if (func) {
                above = [];
                example = null;
                const [, kind = ''] = /^(Test|Fuzz|Example)(?![\p{Ll}])/u.exec(func[1] || '') || [];
                const name = /^func\s+([\p{L}\p{N}_]+)/u.exec(code);
                if (!kind || !name || name[1] === 'TestMain') continue;
                const test = { name: name[1], path: [], line };
                if (kind === 'Example' && !func[2].trim()) example = test;
                if (kind === 'Example' || !new RegExp(`^\\s*\\w+\\s+\\*(?:\\w+\\.)?${kind === 'Fuzz' ? 'F' : 'T'}\\s*$`).test(func[2])) continue;
                add(test);
                if (/\{\s*$/.test(code)) above = [{ indent: 0, path: [name[1]] }];
                continue;
            }
            const indent = indentOf(text);
            const run = /^\s*(?:(?:if\s+)?\w+\s*:?=\s*|if\s+!?)?(?:t|tt|st|t\d|subT|tb)\.Run\(\s*("(?:[^"\\]|\\.)*"|`[^`]*`)?\s*(,)?/.exec(code);
            if (!run && !/^\s*\}/.test(code)) continue;
            while (above.length > 1 && above[above.length - 1].indent >= indent) above.pop();
            if (!run || !above.length) continue;
            const parent = above[above.length - 1];
            const name = run[1] && run[2] ? (run[1][0] === '`' ? run[1].slice(1, -1) : literal(run[1])) : null;
            const path = parent.path;
            let full = null;
            if (name !== null && path) {
                const key = JSON.stringify([path, name]);
                const n = names.get(key) || 0;
                names.set(key, n + 1);
                full = goName(name) + (n || !name ? '#' + String(n).padStart(2, '0') : '');
                add({ name: full, path, line, groups: 0 });
            }
            // What is below a test without a known name has none either.
            if (/\{\s*$/.test(code)) above.push({ indent, path: full === null ? null : [...path, full] });
        }
        return done();
    }

    /* ---- Node, vitest, jest ---- */

    const JS_TEXT = '(\'(?:[^\'\\\\]|\\\\.)*\'|"(?:[^"\\\\]|\\\\.)*"|`(?:[^`\\\\]|\\\\.)*`)';
    const JS_CALL = /^(\s*)(?:await\s+|void\s+|return\s+)?(?:(describe|suite|xdescribe|fdescribe)|(test|it|xit|xtest|fit)|([A-Za-z_$][\w$]*)\.(?:test|it))((?:\.(?:only|skip|todo|concurrent|sequential|shuffle|fails|failing|expectFailure|skipIf\([^()]*\)|runIf\([^()]*\)))*)(\.(?:each|for)\b)?\s*([^]*)$/;
    const JS_FIRST = new RegExp(`^\\(\\s*${JS_TEXT}\\s*([,)])`);
    const JS_AFTER_TABLE = new RegExp(`^[^]*\\)\\s*\\(\\s*${JS_TEXT}\\s*[,)]`);
    const JS_END_OF_TABLE = new RegExp(`^\\s*(?:[\\]}][^(]*\\))?\\s*\\(\\s*${JS_TEXT}\\s*[,)]`);

    function jsTests(file, lines, tool) {
        const { add, done } = collector(file, file);
        const read = lineReader('js');
        let above = [];        // { indent, path, groups, isGroup, template }
        let table = null;      // test.each([ over several lines: the name comes behind it
        let call = null;       // test( with the name in the next line

        function found(kind, indent, line, source, isTable, code) {
            while (above.length && above[above.length - 1].indent >= indent) above.pop();
            const parent = above[above.length - 1] || { path: [], groups: 0, isGroup: true, template: false };
            const isGroup = kind === 'group';
            const text = source ? literal(source) : null;
            const name = text === '' && tool === 'node' ? '<anonymous>' : text;
            const isOpen = /[{(,]\s*$/.test(code) || /=>\s*$/.test(code);
            if (name === null || !parent.path) {
                if (isOpen) above.push({ indent, path: null });
                return;
            }
            const template = parent.template || isTable || source[0] === '`' && /(?:^|[^\\])\$\{/.test(source);
            const groups = parent.groups;
            // Only Node knows tests in tests.
            if (tool !== 'node' && !parent.isGroup) return;
            add({ name, path: parent.path, line, groups, group: isGroup, template }, { counts: !template });
            if (isOpen) above.push({ indent, path: [...parent.path, name], groups: isGroup && parent.isGroup ? groups + 1 : groups, isGroup: isGroup && parent.isGroup, template });
        }

        lines.forEach(({ line, text }) => {
            const code = read(text);
            if (!code.trim()) return;
            const indent = indentOf(text);
            if (call) {
                const { kind, indent: from, line: first } = call;
                const name = line === call.at + 1 && new RegExp(`^\\s*${JS_TEXT}\\s*,`).exec(code);
                call = null;
                found(kind, from, first, name ? name[1] : '', false, ',');
                if (name) return;
            }
            if (table && indent <= table.indent) {
                const end = JS_END_OF_TABLE.exec(code);
                const { kind, indent: from, line: first } = table;
                table = null;
                found(kind, from, first, end ? end[1] : '', true, code);
                if (end) return;
            }
            const match = JS_CALL.exec(code);
            if (!match) {
                if (/^\s*[})]/.test(code)) while (above.length && above[above.length - 1].indent >= indent) above.pop();
                return;
            }
            const [, , group, test, receiver, , each, rest] = match;
            if (receiver && (tool !== 'node' || !/^(?:t|tt|ctx|context|test|suite)\d?$/.test(receiver) || !above.length)) return;
            const kind = group ? 'group' : 'test';
            if (!test && !group && !receiver || !/^[(`]/.test(rest)) return;
            if (each) {
                const name = JS_AFTER_TABLE.exec(rest);
                if (name) found(kind, indent, line, name[1], true, code);
                else table = { kind, indent, line };
                return;
            }
            const name = JS_FIRST.exec(rest);
            if (!name && /^\(\s*$/.test(rest)) call = { kind, indent, line, at: line };
            else found(kind, indent, line, name ? name[1] : '', false, code);
        });
        return done();
    }

    /* ---- Python ---- */

    function pythonTests(file, lines, tool) {
        const { add, done, found } = collector(file, file);
        const read = lineReader('python');
        let above = [];               // { indent, path, isCase, isTest, template }: the classes around a line, or { isFunction }
        let isTable = false;
        const cases = new Set();      // the classes of this file that are a TestCase
        const withInit = new Set();
        for (const { line, text } of lines) {
            const code = read(text);
            if (!code.trim()) continue;
            const indent = indentOf(text);
            if (/^\s*@/.test(code)) {
                isTable = isTable || /\bparametrize\b/.test(code);
                continue;
            }
            const match = /^\s*(?:async\s+)?(def|class)\s+([^\s(:[]+)\s*(?:\[[^\]]*\])?\s*(?:\(([^]*))?/.exec(code);
            if (!match) continue;
            while (above.length && above[above.length - 1].indent >= indent) above.pop();
            const parent = above[above.length - 1] || { path: [], isTest: true, template: false };
            const [, kind, name, more = ''] = match;
            const template = isTable || !!parent.template;
            isTable = false;
            if (kind === 'class') {
                const bases = more.replace(/\)\s*:[^]*$/, '').split(',').map(base => base.trim().split('.').pop());
                const isCase = bases.some(base => /TestCase$/.test(base) || cases.has(base));
                if (isCase) cases.add(name);
                // unittest looks only for classes that stand alone.
                const isTest = !!parent.path && (tool === 'unittest' ? isCase && !above.length : isCase && !above.length || parent.isTest && !parent.isCase && /^Test/.test(name));
                const path = parent.path ? [...parent.path, name] : null;
                if (isTest) add({ name, path: parent.path, line, group: true, template });
                above.push({ indent, path, isCase, isTest, template });
                continue;
            }
            if (name === '__init__' && parent.path && !parent.isCase) withInit.add(JSON.stringify(parent.path));
            const isMine = parent.path && parent.isTest && /^test/.test(name) && (tool === 'pytest' || parent.isCase);
            if (isMine) {
                // The last one of the same name is the one Python knows.
                const before = found.findIndex(test => test.name === name && JSON.stringify(test.path) === JSON.stringify(parent.path));
                if (before >= 0) found.splice(before, 1);
                add({ name, path: parent.path, line, template }, { counts: false });
            }
            above.push({ indent, path: null });
        }
        // pytest leaves out classes that need values to be made.
        return done().filter(test => tool !== 'pytest' || !withInit.has(JSON.stringify(test.group ? [...test.path, test.name] : test.path)));
    }

    /* ---- Rust ---- */

    // The first file of the program that a file belongs to, and the modules on the way to it.
    function rustPlace(file, files) {
        const parts = file.replace(/\.rs$/, '').split('/');
        const has = name => files.includes(name);
        const base = parts[0] === 'src' && parts[1] === 'bin' ? 2 : 1;
        if (parts[0] === 'src' && base === 1) {
            const root = has('src/lib.rs') || !has('src/main.rs') ? 'src/lib.rs' : 'src/main.rs';
            if (file === 'src/lib.rs' || file === 'src/main.rs') return { place: file, path: [] };
            return { place: root, path: parts.slice(1).filter((part, at, list) => !(part === 'mod' && at === list.length - 1)) };
        }
        if (parts.length === base + 1) return { place: file, path: [] };
        const root = [...parts.slice(0, base + 1), 'main.rs'].join('/');
        if (!has(root)) return null;
        return { place: root, path: file === root ? [] : parts.slice(base + 1).filter((part, at, list) => !(part === 'mod' && at === list.length - 1)) };
    }

    function rustTests(file, lines, files) {
        const where = rustPlace(file, files);
        if (!where) return [];
        const { add, done } = collector(file, where.place);
        const read = lineReader('rust');
        let above = [];
        let isTest = false;
        let isTable = false;
        for (const { line, text } of lines) {
            const code = read(text);
            if (!code.trim()) continue;
            const indent = indentOf(text);
            const path = above.length ? above[above.length - 1].path : where.path;
            // An attribute can stand in the line of what it is for.
            const attributes = /^\s*((?:#\[[^]*?\]\s*)*)([^]*)$/.exec(code);
            if (/#\[(?:\w+::)*test(?:\([^]*\))?\]|#\[(?:rstest|test_case\b)/.test(attributes[1])) isTest = true;
            if (/#\[(?:rstest|case\b|test_case\b)/.test(attributes[1])) isTable = true;
            const rest = attributes[2];
            if (!rest.trim()) continue;
            const module = /^(?:pub(?:\([^)]*\))?\s+)?mod\s+(?:r#)?([\p{L}\p{N}_]+)\s*\{/u.exec(rest);
            const func = /^(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+(?:r#)?([\p{L}\p{N}_]+)/u.exec(rest);
            if (module) {
                add({ name: module[1], path, line, group: true });
                if (!/\}\s*$/.test(rest)) above.push({ indent, path: [...path, module[1]] });
            } else if (func && isTest) {
                add({ name: func[1], path, line, template: isTable }, { counts: false });
            } else if (/^\}/.test(rest)) {
                while (above.length && above[above.length - 1].indent >= indent) above.pop();
            }
            isTest = false;
            isTable = false;
        }
        return done();
    }

    /* ---- For all of them ---- */

    const JS_NAMES = 'x?describe|fdescribe|suite|x?test|x?it|fit';
    const PYTHON_SEARCH = { query: '^[[:space:]]*((async[[:space:]]+)?def|class)[[:space:]]|^[[:space:]]*@.*parametrize|"""|\'\'\'|^(import|from)[[:space:]]+(pytest|unittest)', include: '*.py' };
    const SEARCHES = {
        go: { query: `^func[[:space:]]|^[[:space:]]+.*\\.Run\\(|^[[:space:]]+\\}\\)|^[[:space:]]*//[[:space:]]*([Uu]nordered )?[Oo]utput:|${COMMENT}|${ODD_BACKTICKS}`, include: '*_test.go' },
        js: { query: `^[[:space:]]*(await |void |return )?([A-Za-z_$][A-Za-z0-9_$]*\\.)?(${JS_NAMES})[.(]|^[[:space:]]*[]})\`].*[(;)]|${COMMENT}|${ODD_BACKTICKS}` },
        pytest: PYTHON_SEARCH, unittest: PYTHON_SEARCH,
        rust: { query: '#\\[([a-z_]+::)*(test|rstest)|#\\[test_case', include: '*.rs', read: true }
    };
    const isJS = id => id === 'node' || id === 'vitest' || id === 'jest';

    // One pattern for names is all the server takes: the shortest that has all files of the runner.
    function jsInclude(files) {
        const names = files.map(file => file.split('/').pop());
        return ['*.test.*', '*.spec.*', '*test*', '*.*s'].find(pattern => {
            const all = new RegExp('^' + pattern.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$');
            return names.every(name => all.test(name));
        }) || '*.*s*';
    }

    function testSearch(runner) {
        const search = SEARCHES[isJS(runner.id) ? 'js' : runner.id];
        if (!search || !runner.files.length) return null;
        return { query: search.query, regex: true, include: search.include || jsInclude(runner.files), limit: LIMIT, ...(search.read ? { read: true } : {}) };
    }

    function testsInLines(runner, matches) {
        const files = new Map();
        const mine = new Set(runner.files);
        for (const match of matches) {
            if (!mine.has(match.file)) continue;
            if (!files.has(match.file)) files.set(match.file, []);
            files.get(match.file).push(match);
        }
        return [...files].flatMap(([file, some]) => {
            const lines = some.sort((a, b) => a.line - b.line).map(({ line, text }) => ({ line, text: String(text).replace(/\r$/, '') }));
            if (runner.id === 'go') return goTests(file, lines);
            if (isJS(runner.id)) return jsTests(file, lines, runner.id);
            if (runner.id === 'pytest' || runner.id === 'unittest') return pythonTests(file, lines, runner.id);
            return runner.id === 'rust' ? rustTests(file, lines, runner.files) : [];
        });
    }

    function caseOf(runner, tests, event) {
        const here = tests.filter(test => test.place === event.place && test.id !== event.id);
        // test_a[1-2] is told as [1-2] below test_a, also when a fixture makes the cases.
        if (runner.id === 'pytest') return /^\[/.test(event.name) && here.find(test => !test.group && test.id === testId(test.place, event.path.slice(0, -1), event.path[event.path.length - 1])) || null;
        const names = [...event.path, event.name];
        return here.find(test => test.template && !!test.group === !!event.group && test.path.length === event.path.length && [...test.path, test.name].every((name, at) => fitsParts(nameParts(name), names[at]))) || null;
    }

    /* ---- A large project ---- */

    const nameOf = file => file.slice(file.lastIndexOf('/') + 1);

    // The pattern of a runner begins with *, so what the names begin with can stand before it: *_test.go becomes a[k-p]*_test.go.
    // The first place where the names differ decides.
    function splitSearch(include, files) {
        const names = [...new Set(files.map(nameOf))].sort();
        if (names.length < 2 || include[0] !== '*') return null;
        const first = names[0];
        const last = names[names.length - 1];
        let same = 0;
        while (same < first.length && first[same] === last[same]) same += 1;
        const start = first.slice(0, same).replace(/[*?[\]\\!-]/g, '?');
        const bySign = new Map();
        for (const file of files) {
            const sign = nameOf(file)[same] || '';
            const key = /\w/.test(sign) ? sign : '';    // The others together: some mean something in a pattern.
            if (!bySign.has(key)) bySign.set(key, []);
            bySign.get(key).push(file);
        }
        const parts = [];
        const most = files.length / 4;
        [...bySign].sort(([a], [b]) => (a < b ? -1 : 1)).forEach(([sign, some]) => {
            const part = parts[parts.length - 1];
            if (sign && part && part.signs && part.files.length + some.length <= most) {
                part.signs += sign;
                part.files.push(...some);
            } else {
                parts.push({ signs: sign, files: some });
            }
        });
        const alone = [];
        const list = parts.map(({ signs, files: some }) => {
            const pattern = `${start}[${signs || '!A-Za-z0-9_'}]${include}`;
            const fits = new RegExp('^' + pattern.replace(/[.]/g, '\\.').replace(/\?/g, '.').replace(/\*/g, '.*').replace('[!', '[^') + '$');
            // A name can be too short for the pattern, such as a_test.go beside a_two_test.go.
            alone.push(...some.filter(file => !fits.test(nameOf(file))));
            return { include: pattern, files: some.filter(file => fits.test(nameOf(file))) };
        }).filter(part => part.files.length);
        if (list.some(part => part.files.length === files.length)) return null;
        return alone.length ? [...list, { include: '', files: alone }] : list;
    }

    /* ---- The test around a line ---- */

    // A test ends before the next line that is not further in than itself, but for the brackets that close it.
    function testAtLine(tests, lines, line) {
        let at = line;
        while (at < lines.length && /^\s*(?:@\w|#\[)/.test(lines[at - 1])) at += 1;    // What stands above a test belongs to it.
        const before = tests.filter(test => test.line <= at).sort((a, b) => b.line - a.line);
        return before.find(test => {
            if (test.line === at) return true;
            const own = indentOf(lines[test.line - 1] || '');
            for (let next = test.line; next < at; next += 1) {
                const text = lines[next] || '';
                if (!text.trim() || indentOf(text) > own) continue;
                // The head of a function can go over several lines, and its end belongs to it.
                const isBracket = /^\s*[)\]}]/.test(text);
                if (!isBracket || next + 1 < at && !/[{(:[,]\s*$/.test(text)) return false;
            }
            return !!(lines[at - 1] || '').trim() || !isBehind(lines, own, at);
        }) || null;
    }

    // An empty line between two tests belongs to neither of them.
    function isBehind(lines, own, line) {
        const next = lines.slice(line).find(text => text.trim());
        return next === undefined || indentOf(next) <= own && !/^\s*[)\]}]/.test(next);
    }

    return { testSearch, testsInLines, caseOf, splitSearch, testAtLine };
});
