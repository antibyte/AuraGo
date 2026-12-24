/* Tasks in the code of Code Studio: what counts as TODO, FIXME and the like, and what the list of them shows. No DOM access,
   no requests and no texts. Runs in the code-studio bundle (window.CodeStudioTodoModel) and under node (todo-model.test.cjs).

   A task is { path, line, column, tag, author, text, code, preview }. The list of a workspace is an array of
   { path, tasks }, in the order in which it is shown. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTodoModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const STANDARD_TAGS = ['TODO', 'FIXME', 'HACK', 'XXX'];
    const MAX_TAGS = 12;
    const MAX_TEXT = 300;
    const MAX_LINE = 2000;
    const NEAR_LINES = 400;
    // Folders that hold the work of others. They only matter where Git does not say what belongs to the project.
    const FOREIGN = new Set('.git .svn .hg node_modules bower_components .venv venv .tox site-packages __pycache__ .cache .next .nuxt'.split(' '));

    /* ---- The tags ---- */

    // From what the user typed: { tags, refused, text }. Nothing usable gives the standard.
    function readTags(value) {
        const words = Array.from(new Set(String(value === undefined || value === null ? '' : value).split(/[\s,;]+/).filter(Boolean)));
        const good = words.filter(word => word.length <= 24 && /^[\p{L}][\p{L}\p{N}_-]*$/u.test(word));
        const tags = good.length ? good.slice(0, MAX_TAGS) : STANDARD_TAGS;
        return { tags, refused: words.filter(word => !tags.includes(word)), text: tags.join(', ') };
    }

    // For the search of the server, which knows POSIX expressions only. taskReader() sorts out what is no task.
    function taskQuery(tags) { return tags.join('|'); }

    /* ---- Comments ---- */

    // line: signs of a comment to the end of the line. spaced: those that need a space or the beginning before them.
    // block: signs that open a longer one. words: whole words at the beginning. bare: a line can lie inside a longer
    // comment without any sign, or the file is a text.
    const C_LIKE = { line: ['//'], block: ['/*'], quotes: '"\'`', bare: true };
    const HASH = { line: ['#'], quotes: '"\'' };
    const SPACED_HASH = { spaced: ['#'], quotes: '"\'' };
    const MARKUP = { block: ['<!--'], quotes: '', bare: true };
    const MIXED = { spaced: ['//'], block: ['<!--', '/*'], quotes: '', bare: true };
    const PROSE = { block: ['<!--'], quotes: '', prose: true };
    const LANGUAGES = [
        ['js mjs cjs jsx ts mts cts tsx go java c h cc cpp cxx hpp hxx hh inl ino cs kt kts swift scala dart groovy gradle proto glsl vert frag wgsl zig v sv scss less styl m mm', C_LIKE],
        ['rs', { ...C_LIKE, quotes: '"' }], // A single ' names a lifetime.
        ['php phtml', { ...C_LIKE, line: ['//', '#'] }],
        ['json jsonc json5', { ...C_LIKE, quotes: '"', bare: false }],
        ['css', { block: ['/*'], quotes: '"\'', bare: true }],
        ['py pyi pyw', { ...HASH, block: ['"""', "'''"], docstring: true, bare: true }],
        ['rb r jl ex exs nim cr pl pm coffee graphql gql', HASH],
        ['ps1 psm1', { ...HASH, block: ['<#'] }],
        ['tf hcl nix', { ...SPACED_HASH, line: ['//'], block: ['/*'] }],
        ['sh bash zsh fish yml yaml toml mk make cmake tcl awk conf cfg env properties service dockerfile makefile gnumakefile gemfile rakefile justfile procfile gitignore dockerignore editorconfig', SPACED_HASH],
        ['ini reg', { spaced: [';', '#'], quotes: '"' }],
        ['sql', { line: ['--'], block: ['/*'], quotes: '"\'', bare: true }],
        ['lua', { line: ['--'], quotes: '"\'', bare: true }],
        ['hs elm purs adb ads vhd vhdl', { line: ['--'], block: ['{-'], quotes: '"' }],
        ['lisp lsp cl clj cljs cljc edn el scm rkt asm s', { line: [';'], quotes: '"' }],
        ['tex sty cls erl hrl', { line: ['%'], quotes: '' }],
        ['ml mli fs fsi fsx', { line: ['//'], block: ['(*'], quotes: '"', bare: true }],
        ['pas pp', { line: ['//'], block: ['(*', '{'], quotes: "'", bare: true }],
        ['bas vb vbs', { line: ["'"], words: ['REM'], quotes: '"' }],
        ['bat cmd', { words: ['REM', '::'], quotes: '' }],
        ['html htm vue svelte astro', MIXED],
        ['xml svg xsl xslt xaml plist', MARKUP],
        ['md markdown mdx txt text rst adoc org', PROSE]
    ];
    const BY_ENDING = new Map(LANGUAGES.flatMap(([endings, rules]) => endings.split(' ').map(ending => [ending, rules])));
    // A file that nobody knows: every usual sign counts, with a space before those that also mean something else.
    const UNKNOWN = { line: ['//'], spaced: ['#', '--', ';', '%'], block: ['/*', '<!--'], words: ['REM'], quotes: '"\'' };
    const CLOSERS = { '/*': ['*/'], '<!--': ['-->'], '"""': ['"""'], "'''": ["'''"], '<#': ['#>'], '{-': ['-}'], '(*': ['*)'], '{': ['}'] };

    function rulesFor(path) {
        const name = String(path || '').split('/').pop().toLowerCase();
        if (/^(dockerfile|makefile)\b/.test(name)) return SPACED_HASH;
        const dot = name.lastIndexOf('.');
        // README and LICENSE are texts, .gitignore has its name as ending.
        if (dot < 0) return BY_ENDING.get(name) || (/^(readme|todo|changelog|changes|notes|contributing)$/.test(name) ? PROSE : UNKNOWN);
        return BY_ENDING.get(name.slice(dot + 1)) || UNKNOWN;
    }

    // The end of the text in quotes that begins at from; -1 when the line has none, then the sign is an apostrophe.
    function quoteEnd(line, from) {
        for (let i = from + 1; i < line.length; i += 1) {
            if (line[i] === '\\') i += 1;
            else if (line[i] === line[from]) return i;
        }
        return -1;
    }

    // The comment in a line: { from, to, start } with from behind its sign, or null.
    function commentIn(line, rules) {
        const start = line.length - line.trimStart().length;
        const body = line.slice(start);
        const word = (rules.words || []).find(sign => body.slice(0, sign.length).toUpperCase() === sign && /^\W?$/.test(body.slice(sign.length, sign.length + 1)));
        if (word) return { from: start + word.length, to: line.length, start };
        // A line in the middle of a block comment.
        if ((rules.block || []).includes('/*') && /^\*(?:[\s*]|$)/.test(body)) return { from: start + 1, to: blockEnd(line, start + 1, '/*'), start };
        const lineSigns = rules.line || [];
        const spaced = rules.spaced || [];
        const blocks = rules.block || [];
        for (let i = start; i < line.length; i += 1) {
            const sign = lineSigns.find(text => line.startsWith(text, i));
            if (sign) return { from: i + sign.length, to: line.length, start: i };
            const block = blocks.find(text => line.startsWith(text, i));
            // Three quotes are a comment only where nothing stands before them, otherwise they are a value.
            if (block && (!rules.docstring || i === start)) return { from: i + block.length, to: blockEnd(line, i + block.length, block), start: i };
            const own = spaced.find(text => line.startsWith(text, i));
            if (own && (i === start || /\s/.test(line[i - 1]))) return { from: i + own.length, to: line.length, start: i };
            if (rules.quotes.includes(line[i])) {
                const end = quoteEnd(line, i);
                if (end >= 0) i = end;
            }
        }
        return null;
    }

    function blockEnd(line, from, sign) {
        const ends = CLOSERS[sign].map(text => line.indexOf(text, from)).filter(at => at >= 0);
        return ends.length ? Math.min(...ends) : line.length;
    }

    /* ---- One task ---- */

    // Returns (path, line, number) => task or null. A tag is one at the beginning of a comment, or later in it when a colon
    // or an author follows or a sentence ends before it. So a variable, a text and "the TODO list" are none.
    function taskReader(tags) {
        const names = tags.slice().sort((a, b) => b.length - a.length).join('|');
        const tail = '(?![\\p{L}\\p{N}_-])(?:\\*\\*|__)?(?:\\s?\\(([^()]{0,60})\\))?(?:\\*\\*|__)?(\\s*[:\u2013\u2014-])?';
        const first = new RegExp(`^([\\s*#/!<>=+~.@|:;-]*(?:\\[ ?\\]\\s*)?(?:\\*\\*|__)?)(${names})${tail}`, 'u');
        const later = new RegExp(`(^|.*?[\\s([{*])(${names})${tail}`, 'u');
        const listed = new RegExp(`^(\\s*(?:>\\s*)*(?:[-*+]\\s+|\\d+[.)]\\s+)?(?:\\[ ?\\]\\s*)?(?:\\*\\*|__)?)(${names})${tail}`, 'u');

        function inComment(text) {
            const match = first.exec(text);
            if (match) return match;
            for (let from = 0; from < text.length;) {
                const next = later.exec(text.slice(from));
                if (!next) return null;
                const before = text.slice(0, from) + next[1];
                if (/\[[xX]\]\s*$/.test(before)) return null; // done
                if (next[3] !== undefined || (next[4] || '').trim() === ':' || /[.!?;]\s+$|[-\u2013\u2014]\s+$/.test(before)) {
                    next[0] = text.slice(0, from) + next[0];
                    next[1] = before;
                    return next;
                }
                from += next[1].length + next[2].length;
            }
            return null;
        }

        // Without a sign: a line of a text, or one inside of a longer comment. A key in an object looks almost the same.
        function withoutSign(text, rules) {
            const match = rules.prose || rules.bare ? listed.exec(text) : null;
            if (!match) return null;
            const marked = match[3] !== undefined || !!match[4];
            const rest = text.slice(match[0].length).trim();
            if (rules.prose) return rest && (marked || /[-*+\d]/.test(match[1])) ? match : null;
            return marked && /^\p{L}.*\s/u.test(rest) && !/[,;{([]$/.test(rest) ? match : null;
        }

        return (path, line, number) => {
            const text = String(line === undefined || line === null ? '' : line).slice(0, MAX_LINE);
            const rules = rulesFor(path);
            const comment = commentIn(text, rules);
            const from = comment ? comment.from : 0;
            const to = comment ? comment.to : text.length;
            const match = comment ? inComment(text.slice(from, to)) : withoutSign(text, rules);
            // "TODO, FIXME and XXX" speaks about the tags.
            const rest = match ? text.slice(from + match[0].length, to) : '';
            if (!match || (!match[4] && match[3] === undefined && /^(?:\s*[,|]|["'`])/.test(rest))) return null;
            return {
                path, line: Math.max(1, Number(number) || 1), column: from + match[1].length + 1, tag: match[2], author: (match[3] || '').trim(),
                text: rest.replace(/^[\s:*]+|[\s*]+$/g, '').slice(0, MAX_TEXT), code: comment ? text.slice(0, comment.start).trim().slice(0, MAX_TEXT) : '', preview: text
            };
        };
    }

    /* ---- The list ---- */

    const names = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

    // Files of one folder stay together and stand before its subfolders.
    function comparePaths(a, b) {
        if (a === b) return 0;
        const [left, right] = [a.split('/'), b.split('/')];
        const same = left.findIndex((part, index) => part !== right[index]);
        if (same < 0 || same === right.length) return left.length - right.length;
        const [last, other] = [same === left.length - 1, same === right.length - 1];
        if (last !== other) return last ? -1 : 1;
        return names.compare(left[same], right[same]) || (left[same] < right[same] ? -1 : 1);
    }

    function isInside(path, folder) { return path === folder || path.startsWith(folder + '/'); }

    // results: [{ path, line, preview }] of the search.
    function readList(results, read) {
        const files = new Map();
        (Array.isArray(results) ? results : []).forEach(hit => {
            const task = hit && hit.path ? read(String(hit.path), hit.preview, hit.line) : null;
            if (!task) return;
            if (!files.has(task.path)) files.set(task.path, new Map());
            files.get(task.path).set(task.line, task);
        });
        return Array.from(files, ([path, tasks]) => ({ path, tasks: Array.from(tasks.values()).sort((a, b) => a.line - b.line) })).sort((a, b) => comparePaths(a.path, b.path));
    }

    // The list with other tasks for these paths, which can also be folders.
    function replacePaths(list, paths, files) {
        const rest = list.filter(file => !paths.some(path => isInside(file.path, path)));
        return files.length ? rest.concat(files).sort((a, b) => comparePaths(a.path, b.path)) : rest;
    }

    function movePath(list, from, to) {
        const moved = list.filter(file => isInside(file.path, from)).map(file => {
            const path = to + file.path.slice(from.length);
            return { path, tasks: file.tasks.map(task => ({ ...task, path })) };
        });
        return moved.length ? replacePaths(list, [from, to], moved) : list;
    }

    function countTasks(list) { return list.reduce((sum, file) => sum + file.tasks.length, 0); }

    // Path of a folder that belongs to somebody else, as far as its name tells.
    function isForeign(path) { return String(path || '').split('/').slice(0, -1).some(part => FOREIGN.has(part)); }

    /* ---- What is shown ---- */

    // words: every one has to occur in the text, the author, the tag or the path of a task. hidden: tags that are switched
    // off. counts tells for each tag how many tasks the words leave, also of those that are switched off.
    function findTasks(list, { words = [], hidden = new Set(), fold }) {
        const counts = new Map();
        const files = [];
        let shown = 0;
        list.forEach(file => {
            const tasks = file.tasks.filter(task => {
                if (words.length) {
                    if (task.folded === undefined) task.folded = fold(`${task.tag} ${task.author} ${task.text || task.code} ${task.path}`);
                    if (!words.every(word => task.folded.includes(word))) return false;
                }
                counts.set(task.tag, (counts.get(task.tag) || 0) + 1);
                return !hidden.has(task.tag);
            });
            if (!tasks.length) return;
            shown += tasks.length;
            files.push({ path: file.path, tasks });
        });
        return { files, counts, shown };
    }

    // The parts of a text as [{ text, hit }], hit where one of the words stands. fold keeps the number of letters.
    function markWords(text, words, fold) {
        const folded = fold(text);
        const hits = new Array(text.length).fill(false);
        words.forEach(word => {
            for (let at = folded.indexOf(word); at >= 0 && word; at = folded.indexOf(word, at + word.length)) hits.fill(true, at, at + word.length);
        });
        const parts = [];
        for (let i = 0; i < text.length; i += 1) {
            const last = parts[parts.length - 1];
            if (last && last.hit === hits[i]) last.text += text[i];
            else parts.push({ text: text[i], hit: hits[i] });
        }
        return parts;
    }

    // For the start page: the tasks that say something, those in the files used last first.
    function recentTasks(list, recent) {
        const rank = new Map((recent || []).map((path, index) => [path, index]));
        const place = file => (rank.has(file.path) ? rank.get(file.path) : rank.size);
        return list.map((file, index) => ({ file, index })).sort((a, b) => place(a.file) - place(b.file) || a.index - b.index)
            .flatMap(({ file }) => file.tasks.filter(task => task.text));
    }

    // The task before or after a place { path, line }, round and round. Without a place the first or the last one.
    function nextTask(files, place, step) {
        const tasks = files.flatMap(file => file.tasks);
        if (!tasks.length) return null;
        const away = task => comparePaths(task.path, place.path) || task.line - place.line;
        const at = !place ? -1 : step > 0 ? tasks.findIndex(task => away(task) > 0) : tasks.findLastIndex(task => away(task) < 0);
        return tasks[at >= 0 ? at : step > 0 ? 0 : tasks.length - 1];
    }

    // Where the line stands by now, when something was typed above it: the nearest one with the same text. lineAt(number).
    function currentLine(task, count, lineAt) {
        const same = number => number >= 1 && number <= count && lineAt(number).slice(0, MAX_LINE).trimEnd() === task.preview.trimEnd();
        for (let away = 0; away <= NEAR_LINES; away += 1) {
            if (same(task.line - away)) return task.line - away;
            if (same(task.line + away)) return task.line + away;
        }
        return Math.max(1, Math.min(count, task.line));
    }

    /* ---- Where to look ---- */

    // entries: what lies in a folder, repositories: the paths of all repositories. Returns the places no repository covers,
    // and the folders that hold a repository somewhere, which have to be looked into the same way.
    function placesBeside(entries, repositories) {
        const outside = entries.filter(entry => !FOREIGN.has(entry.name) && !repositories.some(repository => isInside(entry.path, repository)));
        const mixed = entry => entry.type === 'directory' && repositories.some(repository => isInside(repository, entry.path));
        return { places: outside.filter(entry => !mixed(entry)).map(entry => entry.path), folders: outside.filter(mixed).map(entry => entry.path) };
    }

    return {
        STANDARD_TAGS, readTags, taskQuery, taskReader, comparePaths, readList, replacePaths, movePath, countTasks, isForeign, findTasks, markWords, recentTasks, nextTask,
        currentLine, placesBeside
    };
});
