/* Which tool runs the tests of a project, what it can do and with which command.
     testRunnersOf(project, { files, lines }) -> [{ id, label, format, can, files, tool }], [] without tests: one for each
       language. project is one of project-model.js, files the paths below its folder. lines: [{ file, line, text }], what the
       search of test-scan.js has found; with them pytest and unittest are told apart for sure, so ask again once they are there
         id     'go', 'node', 'vitest', 'jest', 'pytest', 'unittest', 'rust', or for a run without single tests 'script',
                'django' and 'wasbas'
         can    { live, times, lines, compare, output, file, one }, true for what the tool reports or can be asked for
         files  its test files. tool: its name for hasTool() of tools.js, '' for one of the project itself, which is not listed there
     testProjects(projects, paths, { lines }) -> [{ project, runners }] for a whole workspace. A test file belongs to the
       innermost project that can run it. paths are those of the workspace, lines has them too
     mattersForTests(path) -> false for a file that changes nothing in these answers. Most of a large workspace can be left out by it
     testCommand(runner, project, scope) -> { command, env, entry, context } for startRun() in the folder of the project, or null
       when the tool cannot run just that. scope is null for everything or
         { files: [paths below the project] }
         { tests: [{ name, path, place, file, groups, template, group }], failed }   tests of the scan or of a run. With failed a
           test is left out when one below it is in the list, without it when one above it is
         known: all tests that are known in these files; some tools ask by name, and only this shows who else has it
       context is for createTestParser(). context.asked says what will really run: 'exact', or more than was asked for:
         'name'     also tests with the same name
         'around'   the test around the chosen one, because it is a part of it
         'file'     the whole file, 'files' also files whose path contains the chosen one
         'package'  the whole Go package, 'all' everything
     testParts(runner, project, scope) -> what testCommand() makes its line of, for a debugger that starts the tests itself:
       { runner, asked, line, parts }, one part for each start. null as there. line is a whole command without single tests
         Go      { place, pattern }                              the folder of the package, what -run gets
         Node    { files, pattern, prefix, before: [commands], start, early, options }    in the words of the script "test":
                 start the tool, early and options [{ name, words: [{ raw, text }] }] in front of and behind --test
         Python  { tests: [{ file, names }] }                    the classes, the test, and its case at its end: test_a[1-2]
     testContextOf(run, project) -> the context of a run that was found again, null when it is none of these
     testEntryKey(entry) -> what the entries of all runs of a runner have in common
     testUnit(id, file, place) -> what the runner loads or compiles as one piece: the package of Go, else the file. '' for all of it
   Every name and path in a command goes through shellQuote of run-model.js. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioRuns, root && root.CodeStudioTestScript, root && root.CodeStudioTestHelpers, root && root.CodeStudioTestEvents, root && root.CodeStudioLimits);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestRunners = api;
})(typeof window !== 'undefined' ? window : null, (RUNS, SCRIPTS, HELPERS, EVENTS, SERVER) => {
    'use strict';

    const { shellQuote } = RUNS;
    const { readTestScript, argumentsOf } = SCRIPTS;

    const ALL = { live: true, times: true, lines: true, compare: true, output: true, file: true, one: true };
    const NOTHING = { live: false, times: false, lines: false, compare: false, output: false, file: false, one: false };
    const RUNNERS = {
        go: { label: 'Go', format: 'go-json', tool: 'go', can: ALL },
        // Their output says from which file it is, not from which test.
        node: { label: 'Node', format: 'lines', tool: 'node', can: { ...ALL, output: false } },
        vitest: { label: 'Vitest', format: 'jest-json', tool: 'node', can: ALL },
        jest: { label: 'Jest', format: 'jest-json', tool: 'node', can: { ...ALL, output: false } },
        pytest: { label: 'pytest', format: 'lines', tool: 'pytest', can: ALL },
        unittest: { label: 'unittest', format: 'lines', tool: 'python3', can: ALL },
        // Only the output of failed tests is shown, and stable Rust says no times.
        rust: { label: 'Rust', format: 'rust-text', tool: 'cargo', can: { ...ALL, times: false } },
        django: { label: 'Django', format: '', tool: 'python3', can: NOTHING },
        script: { label: '', format: '', tool: '', can: NOTHING },
        wasbas: { label: 'WasBas', format: '', tool: 'wasbas_dev', can: NOTHING }
    };

    /* ---- Which files ---- */

    const OTHERS_CODE = /(?:^|\/)(?:node_modules|vendor|testdata|target|dist|build|coverage|__pycache__|site-packages|\.[^/]+|venv)\//;
    const MATTERS = /_test\.go$|\.(?:py|rs|[cm]?[jt]sx?)$|(?:^|\/)\.?pytest\.(?:ini|toml)$/;
    const mattersForTests = path => MATTERS.test(path);
    const JS_TEST = /(?:^|\/)__tests__\/.+\.[cm]?[jt]sx?$|[^/]\.(?:test|spec)\.[cm]?[jt]sx?$/;
    // Where node --test looks by itself.
    const NODE_TEST = /(?:^|\/)test\/.+\.[cm]?[jt]s$|(?:^|\/)(?:test|test-[^/]+|[^/]+[._-]test)\.[cm]?[jt]s$/;

    // A pattern for files, as a shell and Node read it.
    function globOf(pattern) {
        const text = pattern.replace(/^\.\//, '').replace(/[.+^$()|\\]/g, '\\$&').replace(/\{([^{}]*)\}/g, (all, list) => `(?:${list.split(',').join('|')})`)
            .replace(/\*\*\/|\*\*|\*|\?/g, sign => ({ '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' }[sign]));
        try { return new RegExp(/[*?{[]/.test(pattern) || /\.\w+$/.test(pattern) ? `^${text}$` : `^${text.replace(/\/$/, '')}/`); } catch (_) { return null; }
    }

    function nodeFiles(files, script) {
        const { places } = argumentsOf('node', script.words.slice(1));
        const patterns = places.map(raw => globOf(raw.replace(/^(["'])([^]*)\1$/, '$2'))).filter(Boolean);
        const mine = patterns.length ? file => patterns.some(pattern => pattern.test(file)) && /\.[cm]?[jt]sx?$/.test(file) : file => NODE_TEST.test(file);
        return files.filter(mine);
    }

    /* ---- Which tool ---- */

    const scriptOf = (project, name) => ((project.scripts || []).find(script => script.name === name) || { command: '' }).command;

    // The script "test" decides when it calls one tool. What the packages say comes after it.
    function nodeRunner(project, files) {
        const scripts = [scriptOf(project, 'test'), ...(project.scripts || []).filter(({ name }) => /^(?:test|unit)\b/.test(name) && name !== 'test').map(({ command }) => command)];
        const read = scripts.map(readTestScript);
        const own = files.filter(file => JS_TEST.test(file));
        if (read[0] && read[0].tool === 'node') return { id: 'node', files: nodeFiles(files, read[0]) };
        const tool = read[0] ? read[0].tool : ['vitest', 'jest'].find(name => (project.dependencies || []).includes(name));
        if (tool) return { id: tool, files: own };
        const command = scripts[0].trim();
        // What npm init writes.
        const isEmpty = !command || /^echo\s.*no test specified/.test(command);
        return isEmpty ? null : { id: 'script', files: own, label: `${project.manager || 'npm'} test` };
    }

    function pythonRunner(project, files, lines) {
        const python = files.filter(file => /(?:^|\/)(?:test_[^/]*|[^/]*_test)\.py$/.test(file));
        const mine = new Set(python);
        const imports = (lines || []).filter(({ file, text }) => mine.has(file) && /^(?:import pytest|from pytest\b|(?:async )?def test_)/.test(text));
        const { tables = [] } = project.python || {};
        const hasPytest = tables.some(name => /^tool\.pytest\b/.test(name)) || (project.dependencies || []).includes('pytest') || imports.length > 0
            || files.some(file => /(?:^|\/)conftest\.py$|^\.?pytest\.(?:ini|toml)$/.test(file)) || python.length > 0 && !python.some(file => /(?:^|\/)test_[^/]*$/.test(file));
        if (hasPytest) return python.length ? { id: 'pytest', files: python } : null;
        if (files.includes('manage.py') && (project.dependencies || []).includes('django')) return { id: 'django', files: files.filter(file => /(?:^|\/)tests?(?:\/.*|_[^/]*)?\.py$/.test(file)) };
        const found = python.filter(file => /(?:^|\/)test[^/]*\.py$/.test(file));
        return found.length ? { id: 'unittest', files: found } : null;
    }

    function rustRunner(project, files) {
        // The root of a workspace without a package has no tests, its members are projects of their own.
        if (project.cargo && !project.cargo.name) return null;
        return { id: 'rust', files: files.filter(file => /^(?:src|tests|examples|benches)\/.+\.rs$/.test(file)) };
    }

    function testRunnersOf(project, { files = [], lines = null } = {}) {
        const kinds = (project && project.kinds) || [];
        const all = files.filter(file => !OTHERS_CODE.test(file));
        const found = [];
        if (kinds.includes('go')) found.push({ id: 'go', files: all.filter(file => /[^/]_test\.go$/.test(file) && !/(?:^|\/)_/.test(file)) });
        if (kinds.includes('node')) found.push(nodeRunner(project, all));
        if (kinds.includes('python')) found.push(pythonRunner(project, all, lines));
        if (kinds.includes('rust')) found.push(rustRunner(project, all));
        if (kinds.includes('wasbas')) found.push({ id: 'wasbas', files: [] });
        return found.filter(runner => runner && (runner.files.length || !RUNNERS[runner.id].can.one)).map(runner => {
            const { label, format, can, tool } = RUNNERS[runner.id];
            // What lies in the environment of the project is not in the list of the tools.
            const own = project.environment && ['pytest', 'unittest', 'django'].includes(runner.id);
            return { id: runner.id, label: runner.label || label, format, can: { ...can }, files: runner.files, tool: own ? '' : tool };
        });
    }

    function testProjects(projects, paths, { lines = null } = {}) {
        const taken = {};
        const result = new Map();
        const depth = ({ dir }) => (dir ? dir.split('/').length : 0);
        for (const project of [...projects].sort((a, b) => depth(b) - depth(a))) {
            const below = project.dir ? project.dir + '/' : '';
            const inside = path => path.startsWith(below);
            const files = paths.filter(inside);
            const short = path => path.slice(below.length);
            const mine = lines && lines.filter(({ file }) => inside(file)).map(line => ({ ...line, file: short(line.file) }));
            // Each language for itself: a project can hold a second one of another kind.
            const runners = project.kinds.flatMap(kind => {
                const others = taken[kind] = taken[kind] || new Set();
                const free = files.filter(path => !others.has(path)).map(short);
                const found = testRunnersOf({ ...project, kinds: [kind] }, { files: free, lines: mine });
                found.forEach(runner => runner.files.forEach(file => others.add(below + file)));
                return found;
            });
            if (runners.length) result.set(project, runners);
        }
        return projects.filter(project => result.has(project)).map(project => ({ project, runners: result.get(project) }));
    }

    /* ---- Which tests ---- */

    const keyOf = ({ place, file, path, name }) => JSON.stringify([place === undefined ? file : place, ...path, name]).slice(0, -1);
    const isBelow = (test, other) => keyOf(test).startsWith(keyOf(other) + ',');
    // The keys of everything around a test.
    const keysAbove = test => test.path.map((name, at) => keyOf({ ...test, path: test.path.slice(0, at), name }));

    function chosenTests(tests, failed) {
        const byKey = new Map(tests.map(test => [keyOf(test), test]));
        const leave = new Set();
        byKey.forEach((test, key) => {
            const parents = keysAbove(test).filter(one => byKey.has(one));
            if (failed) parents.forEach(parent => leave.add(parent));
            else if (parents.length) leave.add(key);
        });
        return [...byKey].filter(([key]) => !leave.has(key)).map(([, test]) => test);
    }

    // The worst of several answers.
    const ASKED = ['exact', 'around', 'name', 'file', 'files', 'package', 'all'];
    const worst = list => ASKED[Math.max(0, ...list.map(asked => ASKED.indexOf(asked)))];

    function groupBy(list, key) {
        const groups = new Map();
        for (const item of list) {
            const name = key(item);
            if (groups.has(name)) groups.get(name).push(item);
            else groups.set(name, [item]);
        }
        return groups;
    }

    /* ---- Words of a command ---- */

    // "-name" would be an option, and "@name" a file with options.
    const pathWord = path => shellQuote(/^[-@]/.test(path) ? './' + path : path);
    const escapeJS = text => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, sign => '\\u' + sign.charCodeAt(0).toString(16).padStart(4, '0'));
    const escapeGo = text => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
    // The name of test.each stands for those of its cases: "adds %i to $name".
    const templateJS = text => text.split(/(%%|%[a-zA-Z#$]|\$\{[^}]*\}|\$[\w.#]+)/).map((part, at) => (at % 2 ? (part === '%%' ? '%' : '[^]*?') : escapeJS(part))).join('');

    // One command after the other. The run has failed when one of them has.
    function joined(before, commands) {
        const start = before.filter(Boolean).map(command => command + ' && ').join('');
        if (commands.length === 1) return start + commands[0];
        const all = `s=0; ${commands.map(command => `${command} || s=$?; `).join('')}exit $s`;
        return start ? `${start}{ ${all}; }` : all;
    }

    /* ---- Go ---- */

    const packageWord = dir => (dir ? shellQuote('./' + dir) : '.');
    const folderOf = file => (file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '');

    function goCommand(runner, project, { files, tests, known = [] }) {
        if (!tests && files) {
            const mine = file => known.filter(test => test.file === file && !test.path.length);
            const list = files.filter(file => file.endsWith('.go'));
            if (!list.length) return null;
            if (list.every(file => mine(file).length)) return goCommand(runner, project, { tests: list.flatMap(mine) });
            const places = [...new Set(list.map(folderOf))];
            return { commands: [`go test -json ${places.map(packageWord).join(' ')}`], asked: 'package', parts: places.map(place => ({ place, pattern: '' })) };
        }
        if (!tests) return { commands: ['go test -json ./...'], asked: 'exact' };
        // Go goes down the names one after the other, also through a "/" inside of one.
        const pattern = test => [...test.path, test.name].join('/').split('/').map(name => `^${escapeGo(name)}$`).join('/');
        const parts = [...groupBy(tests, test => test.place)].map(([place, some]) => ({ place, pattern: some.map(pattern).join('|') }));
        return { commands: parts.map(part => `go test -json -count=1 -run ${shellQuote(part.pattern)} ${packageWord(part.place)}`), asked: 'exact', parts };
    }

    /* ---- Node, vitest, jest ---- */

    // npm finds the programs of the packages, also those in the folders above.
    function packagePrograms(project) {
        const ups = project.dir ? project.dir.split('/').map((part, at) => '/..'.repeat(at + 1)) : [];
        return `PATH="${['', ...ups].map(up => `$PWD${up}/node_modules/.bin`).join(':')}:$PATH"; export PATH`;
    }

    function scriptFor(tool, project) {
        const scripts = [...(project.scripts || [])].sort((a, b) => (b.name === 'test') - (a.name === 'test')).filter(({ name }) => /^(?:test|unit)\b/.test(name));
        const own = scripts.map(({ name, command }) => ({ name, ...readTestScript(command) })).find(script => script.tool === tool);
        return own || { name: '', tool, before: '', prefix: '', words: [{ raw: tool, text: tool }], usesPackages: false };
    }

    // Whether other tests would run too, because the tool only knows names. chosen: the parts of each name with all groups before
    // it, see nameParts(). Node takes a pattern for the name alone as well, jest does not mind capitals.
    function askedByName(tool, tests, known, chosen) {
        const fold = name => (tool === 'jest' ? name.toLowerCase() : name);
        const whole = new Set(chosen.filter(parts => parts.length === 1).map(([name]) => fold(name)));
        const tables = chosen.filter(parts => parts.length > 1).map(parts => parts.map(fold));
        const isMeant = name => whole.has(fold(name)) || tables.some(parts => EVENTS.fitsParts(parts, fold(name)));
        const mine = new Set(tests.map(keyOf));
        const around = new Set(tests.flatMap(keysAbove));
        const others = known.filter(test => {
            const key = keyOf(test);
            return (!mine.has(key) || test.n > 1) && !around.has(key) && !keysAbove(test).some(one => mine.has(one));
        });
        const runs = test => isMeant([...test.path, test.name].join(' ')) || tool === 'node' && isMeant(test.name);
        return others.some(runs) || tests.some(test => test.n > 1) ? 'name' : 'exact';
    }

    const NOT_FOR_ONE = {
        node: ['--test-name-pattern', '--test-skip-pattern', '--test-only', '--experimental-test-coverage', '--test-shard'],
        vitest: ['--testNamePattern', '-t', '--coverage', '--changed', '--shard', '--dir'],
        jest: ['--testNamePattern', '-t', '--coverage', '--collectCoverage', '--onlyChanged', '-o', '--onlyFailures', '-f', '--changedSince', '--lastCommit', '--shard', '--testPathPattern', '--testPathPatterns']
    };
    const NEVER = ['--watch', '--watchAll', '-w', '--ui', '--open', '--no-watch', '--run', '--test'];
    const isNever = (tool, name) => NEVER.includes(name) && !(tool === 'jest' && name === '-w');

    // What stays of the script "test", in its own words.
    function scriptParts(tool, script, some) {
        const isKept = ({ name }) => !isNever(tool, name) && !(some && NOT_FOR_ONE[tool].some(one => name === one || tool !== 'node' && name.startsWith(one + '.')));
        const test = script.words.findIndex(word => word.text === '--test');
        const at = tool === 'node' ? 0 : script.words.findIndex(word => new RegExp(`(?:^|/)${tool}(?:\\.[cm]?js)?$`).test(word.text));
        const { options, places } = argumentsOf(tool, script.words.slice(at + 1));
        const early = tool === 'node' ? argumentsOf('node', script.words.slice(1, test)).options.length : 0;
        return { start: script.words.slice(0, at + 1), early: options.slice(0, early).filter(isKept), options: options.slice(early).filter(isKept), places };
    }

    const rawOf = list => list.map(({ raw }) => raw);

    function nodeWords(script, some, names) {
        const { start, early, options, places } = scriptParts('node', script, some);
        const reporters = options.filter(({ name }) => name === '--test-reporter').length;
        const targets = options.filter(({ name }) => name === '--test-reporter-destination').length;
        const to = '--test-reporter-destination=stdout';
        // Every reporter needs a place to write to, in the same order. Without one of its own the run shows what Node would.
        const own = reporters ? (targets < reporters ? [to] : []) : ['--test-reporter=spec', to];
        const pattern = names ? [`--test-name-pattern=${shellQuote(names)}`] : [];
        return [...rawOf([...start, ...early]), '--test', '--test-reporter="$CS_TEST_HELPER"', to, ...rawOf(options), ...own, ...pattern, ...(some ? some.map(pathWord) : places)];
    }

    function toolWords(tool, script, some, names) {
        const { start, options, places } = scriptParts(tool, script, some);
        const [own, keep] = [start, options].map(rawOf);
        const left = places.filter(raw => !(tool === 'vitest' && ['run', 'watch', 'dev'].includes(raw)));
        const pattern = names ? [`--testNamePattern=${shellQuote(names)}`] : [];
        const list = some ? some.map(pathWord) : left;
        if (tool === 'vitest') return [...own, 'run', ...keep, ...pattern, ...list];
        return [...own, ...keep, ...pattern, ...(some ? ['--runTestsByPath'] : []), ...list];
    }

    function nodeCommand(runner, project, { files, tests, known = [] }) {
        const tool = runner.id;
        const script = scriptFor(tool, project);
        const make = (some, names) => {
            const words = tool === 'node' ? nodeWords(script, some, names) : ['node -e "$CS_TEST_HELPER"', ...toolWords(tool, script, some, names)];
            return [script.prefix, ...words].filter(Boolean).join(' ');
        };
        const first = [scriptOf(project, 'pre' + script.name) && script.name ? `${project.manager || 'npm'} run ${shellQuote('pre' + script.name)}` : '', script.before].filter(Boolean);
        const before = [script.usesPackages ? packagePrograms(project) : '', ...first];
        const partOf = (some, pattern) => ({ files: some, pattern, prefix: script.prefix, before: first, ...scriptParts(tool, script, some) });
        // vitest takes a part of a path for the path.
        const alike = list => (tool === 'vitest' && runner.files.some(file => !list.includes(file) && list.some(one => file.toLowerCase().includes(one.toLowerCase()))) ? 'files' : 'exact');
        if (!tests) {
            const some = files && files.filter(file => runner.files.includes(file));
            if (some && !some.length) return null;
            return { before, commands: [make(some || null)], asked: some ? alike(some) : 'exact', parts: [partOf(some || [], '')] };
        }
        const between = tool === 'vitest' ? '(?: > | )' : ' ';
        const asked = [];
        // The names around a test and its own, how a pattern names it, and the same in parts for askedByName().
        const namesOf = test => {
            // A test inside of another one runs only with all of it.
            const isPart = Number.isInteger(test.groups) && test.groups < test.path.length;
            if (isPart) asked.push('around');
            const names = isPart ? test.path.slice(0, test.groups + 1) : [...test.path, test.name];
            const last = names[names.length - 1];
            const isTable = test.template && !isPart;
            const isAll = test.group && tool !== 'node';
            const text = [...names.slice(0, -1).map(escapeJS), isTable ? templateJS(last) : escapeJS(last)].join(between);
            const parts = isTable ? EVENTS.nameParts(last) : [last];
            parts[0] = [...names.slice(0, -1), parts[0]].join(' ');
            if (isAll) parts.push(parts.pop() + ' ', '');
            return { pattern: isAll ? `${text}${between}[^]*` : text, parts };
        };
        const patternOf = some => `^(?:${[...new Set(some.map(({ pattern }) => pattern))].join('|')})$`;
        const byFile = [...groupBy(tests, test => test.file)].map(([file, some]) => ({ file, some, names: some.map(namesOf) }));
        const knownIn = groupBy(known, test => test.file);
        const check = (some, names, list) => askedByName(tool, some, list.flatMap(file => knownIn.get(file) || []), names.map(({ parts }) => parts));
        // One start for all files is enough when no name of one file means something in another one.
        const together = byFile.flatMap(({ names }) => names);
        const all = byFile.map(({ file }) => file);
        if (all.length > 1 && known.length && check(tests, together, all) === 'exact') return { before, commands: [make(all, patternOf(together))], asked: worst([...asked, alike(all)]), parts: [partOf(all, patternOf(together))] };
        byFile.forEach(({ file, some, names }) => asked.push(check(some, names, [file]), alike([file])));
        return { before, commands: byFile.map(({ file, names }) => make([file], patternOf(names))), asked: worst(asked), parts: byFile.map(({ file, names }) => partOf([file], patternOf(names))) };
    }

    /* ---- Python ---- */

    const pythonOf = project => (project.environment ? shellQuote(`${project.environment}/bin/python`) : 'python3');

    function pythonCommand(runner, project, { files, tests }) {
        const start = `${pythonOf(project)} -c "$CS_TEST_HELPER"`;
        if (!tests && !files) return { commands: [start], asked: 'exact' };
        if (!tests) {
            const some = files.filter(file => runner.files.includes(file));
            return some.length ? { commands: [`${start} ${some.map(pathWord).join(' ')}`], asked: 'exact', parts: [{ tests: some.map(file => ({ file, names: [] })) }] } : null;
        }
        const asked = [];
        const chosen = tests.map(test => {
            // subTest: a part of its test.
            const isPart = Number.isInteger(test.groups) && test.groups < test.path.length;
            if (isPart) asked.push('around');
            const names = isPart ? test.path : [...test.path, test.name];
            const last = names[names.length - 1];
            // The case of a parametrized test stands behind its name: test_a[1-2].
            const isCase = !isPart && names.length > 1 && last.startsWith('[');
            return { file: test.file, names: isCase ? [...names.slice(0, -2), names[names.length - 2] + last] : names };
        });
        const ids = chosen.map(({ file, names }) => [file, ...names].join('::'));
        return { commands: [`${start} ${[...new Set(ids)].map(pathWord).join(' ')}`], asked: worst(asked), parts: [{ tests: chosen }] };
    }

    /* ---- Rust ---- */

    // The option for the program that has a file as its first one. null when Cargo.toml says something this does not know.
    function cargoTarget(place, project) {
        const { name = '', programs = [] } = project.cargo || {};
        const own = programs.find(({ path }) => path && path.replace(/^\.\//, '') === place);
        if (own) return `--bin ${shellQuote(own.name)}`;
        if (place === 'src/lib.rs') return '--lib';
        if (place === 'src/main.rs') return name ? `--bin ${shellQuote(name)}` : null;
        const found = /^(src\/bin|tests|examples|benches)\/([^/]+?)(?:\.rs|\/main\.rs)$/.exec(place);
        return found ? `--${{ 'src/bin': 'bin', tests: 'test', examples: 'example', benches: 'bench' }[found[1]]} ${shellQuote(found[2])}` : null;
    }

    function rustCommand(runner, project, { files, tests, known = [] }) {
        if (!tests && !files) return { commands: ['cargo test --no-fail-fast 2>&1'], asked: 'exact' };
        if (!tests) {
            const some = files.filter(file => runner.files.includes(file));
            if (!some.length) return null;
            const found = known.filter(test => some.includes(test.file) && !test.group);
            if (some.every(file => found.some(test => test.file === file))) return rustCommand(runner, project, { tests: found });
            const targets = some.map(file => (/^src\/(?!bin\/|lib\.rs$|main\.rs$)/.test(file) ? null : cargoTarget(file, project)));
            if (targets.every(target => target && target !== '--lib')) return { commands: [`cargo test --no-fail-fast ${targets.join(' ')} 2>&1`], asked: 'exact' };
            return { commands: ['cargo test --no-fail-fast 2>&1'], asked: 'all' };
        }
        const isDoc = test => /\(line \d+\)$/.test(test.name);
        const commands = [];
        const asked = [];
        const groups = tests.filter(test => test.group);
        const singles = tests.filter(test => !test.group);
        for (const [place, some] of groupBy(singles.filter(test => !isDoc(test)), test => test.place)) {
            const target = cargoTarget(place, project);
            asked.push(target ? 'exact' : 'name');
            commands.push(`cargo test --no-fail-fast ${target ? target + ' ' : ''}-- --exact ${some.map(test => shellQuote([...test.path, test.name].join('::'))).join(' ')} 2>&1`);
        }
        // A module: everything whose name begins with it.
        for (const test of groups) {
            const target = cargoTarget(test.place, project);
            const start = [...test.path, test.name].join('::') + '::';
            asked.push(target && !known.some(other => other.place === test.place && !isBelow(other, test) && [...other.path, other.name].join('::').includes(start)) ? 'exact' : 'name');
            commands.push(`cargo test --no-fail-fast ${target ? target + ' ' : ''}-- ${shellQuote(start)} 2>&1`);
        }
        // rustdoc takes what it gets apart at the spaces. Of "src/lib.rs - add (line 9)" the end says the most.
        const docs = singles.filter(isDoc);
        if (docs.length) {
            const words = docs.map(({ name }) => name.split(' ').pop());
            const keys = docs.map(keyOf);
            if (known.some(test => isDoc(test) && !keys.includes(keyOf(test)) && words.some(word => test.name.endsWith(word)))) asked.push('name');
            commands.push(`cargo test --no-fail-fast --doc -- ${words.map(shellQuote).join(' ')} 2>&1`);
        }
        return { commands, asked: worst(asked) };
    }

    /* ---- The command ---- */

    const COMMANDS = {
        go: goCommand, node: nodeCommand, vitest: nodeCommand, jest: nodeCommand, pytest: pythonCommand, unittest: pythonCommand, rust: rustCommand,
        django: (runner, project) => ({ commands: [`${pythonOf(project)} manage.py test`], asked: 'exact' }),
        script: (runner, project) => ({ commands: [`${project.manager || 'npm'} run test`], asked: 'exact' }),
        wasbas: () => ({ commands: ['wasbas-dev check .'], asked: 'exact' })
    };
    const HELPER = { node: 'node', vitest: 'js', jest: 'js', pytest: 'pytest', unittest: 'unittest' };

    // New for every run, so that no test can print a line that counts by accident.
    function newKey() {
        const bytes = new Uint8Array(12);
        if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
        else bytes.forEach((_, at) => { bytes[at] = Math.floor(Math.random() * 256); });
        return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    }

    const contextOf = (id, project, key, runs, asked) => ({ format: RUNNERS[id].format, runner: id, key, runs, asked, dir: project.dir || '', module: project.module || '', tool: id === 'pytest' ? 'python3' : RUNNERS[id].tool });

    function planOf(runner, project, scope) {
        const make = COMMANDS[runner.id];
        const { files = null, tests = null, failed = false, known = [] } = scope || {};
        const isWhole = !files && !tests && !failed;
        if (!make || !isWhole && !runner.can.one) return null;
        if (isWhole) return make(runner, project, {});
        if (failed && !(tests && tests.length)) return null;
        const chosen = tests ? chosenTests(tests, failed) : null;
        if (chosen && !chosen.length || !chosen && !files.length) return null;
        const plan = make(runner, project, { files, tests: chosen, known });
        const fits = one => SERVER.bytesOf(joined(one.before || [], one.commands)) <= SERVER.LIMITS.command;
        if (!plan || fits(plan)) return plan;
        // Too many names for one command. A name can have more bytes than letters.
        const whole = [...new Set((chosen || []).map(test => test.file).filter(Boolean))];
        const wide = whole.length ? make(runner, project, { files: whole, known: [] }) : null;
        if (wide && fits(wide)) return { ...wide, asked: worst(['file', wide.asked]) };
        return { ...make(runner, project, {}), asked: 'all' };
    }

    function testCommand(runner, project, scope) {
        const plan = planOf(runner, project, scope);
        if (!plan) return null;
        const key = newKey();
        const helper = HELPER[runner.id];
        const { commands, asked } = plan;
        return {
            command: joined(plan.before || [], commands), env: helper ? { CS_TEST_HELPER: HELPERS.testHelper(helper, key) } : {},
            entry: `test:${runner.id}:${asked}:${commands.length}:${key}`, context: contextOf(runner.id, project, key, commands.length, asked)
        };
    }

    function testParts(runner, project, scope) {
        const plan = planOf(runner, project, scope);
        if (!plan) return null;
        const { commands, asked, parts = [] } = plan;
        return { runner: runner.id, asked, line: runner.can.one ? '' : joined([], commands), parts };
    }

    function testUnit(id, file, place) {
        if (id === 'go') return typeof place === 'string' ? place : (file || '').split('/').slice(0, -1).join('/');
        return id === 'rust' ? '' : file || place || '';
    }

    function testContextOf(run, project) {
        const [, id, asked, runs, key] = /^test:(\w+):(\w+):(\d+):(\w+)$/.exec((run && run.entry) || '') || [];
        return id && RUNNERS[id] && ASKED.includes(asked) ? contextOf(id, project || {}, key, Number(runs), asked) : null;
    }

    function testEntryKey(entry) {
        const found = /^test:(\w+):/.exec(entry || '');
        return found ? 'test:' + found[1] : '';
    }

    return { testRunnersOf, testProjects, mattersForTests, testCommand, testParts, testContextOf, testEntryKey, testUnit };
});
