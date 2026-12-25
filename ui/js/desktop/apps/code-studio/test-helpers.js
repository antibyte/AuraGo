/* The small programs that a test run gets in the environment variable CS_TEST_HELPER (at most 32 KiB): they use the official
   extension point of a test tool and print its results as lines for test-events.js. TEST_HELPERS[name] is the source:
     node      a reporter for node --test, given as an address: node --test --test-reporter="$CS_TEST_HELPER" ...
     js        node -e "$CS_TEST_HELPER" vitest run ...: starts vitest or jest with a reporter and ends as they end
     pytest    python -c "$CS_TEST_HELPER" [folder | file | file::Class::test[case] ...], in test-helpers-python.js
     unittest  the same without pytest
   testHelper(name, key) is what goes into the variable. The key makes the lines of this run different from everything that a
   test could print. Nothing is written into the project: the reporter for vitest and jest lies in the folder for temporary
   files while they run.
   The functions of this file up to assemble() never run in the page. They go to Node as text, so each one uses only what it
   is given and what Node has by itself. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioTestHelpersPython);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestHelpers = api;
})(typeof window !== 'undefined' ? window : null, PYTHON => {
    'use strict';

    /* ---- Shared by the programs for Node ---- */

    function nodeTools(key, util, path, url) {
        const cwd = process.cwd();
        const counts = { failed: 0 };
        const plain = text => String(text).replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
        const slashes = name => (path.sep === '/' ? name : name.split(path.sep).join('/'));

        // A file as seen from the folder of the project; one outside of it keeps its whole name.
        function fileOf(name) {
            let file = String(name || '');
            try { if (file.startsWith('file:')) file = url.fileURLToPath(file); } catch (_) { /* It stays as it is. */ }
            if (!file || !path.isAbsolute(file)) return slashes(file);
            const inside = path.relative(cwd, file);
            return slashes(inside && !inside.startsWith('..') && !path.isAbsolute(inside) ? inside : file);
        }

        // One event for the page. The server passes on lines of up to 64 KB in one piece, so long texts give way.
        function line(event) {
            if (event.type === 'end' && event.state === 'failed') counts.failed += 1;
            for (let most = 16000; ; most = Math.floor(most / 2)) {
                const cut = text => (typeof text === 'string' && text.length > most ? text.slice(0, most) + '…' : text);
                const failure = event.failure && Object.fromEntries(Object.entries(event.failure).map(([name, value]) => [name, cut(value)]));
                const text = JSON.stringify({ ...event, ...(event.text ? { text: cut(event.text) } : {}), ...(failure ? { failure } : {}) });
                if (most < 100 || Buffer.byteLength(text) < 60000) return `\x1eaurago-test:${key} ${text}\n`;
            }
        }

        // The places of a stack, without those in Node and in packages.
        function frames(stack) {
            return stack.split('\n').map(text => {
                const place = /^\s*at (?:.*\()?(?:async )?((?:file:\/\/|[A-Za-z]:|\/|\.)[^()]*?):(\d+):(\d+)\)?$/.exec(text);
                return place && !/[\\/]node_modules[\\/]/.test(place[1]) ? { text, file: fileOf(place[1]), line: Number(place[2]) } : null;
            }).filter(Boolean);
        }

        function show(value, other) {
            if (typeof value === 'string' && typeof other === 'string' && (value + other).includes('\n')) return value;
            return util.inspect(value, { depth: 12, breakLength: 80, sorted: true, maxArrayLength: 1000, maxStringLength: 20000 });
        }

        // For an error without a stack, whose text names the place: "src/a.test.ts:2:29".
        function lineIn(text, file) {
            const at = file ? text.indexOf(file + ':') : -1;
            return at < 0 ? 0 : Number((/^\d+/.exec(text.slice(at + file.length + 1)) || [0])[0]);
        }

        // error: whatever a test has thrown. file: the one of the test. A place in it is better than one in a helper.
        // isText: the tool has made texts of the values already.
        function failureOf(error, file, isText) {
            const isError = !!error && typeof error === 'object';
            const stack = isError && typeof error.stack === 'string' ? plain(error.stack) : '';
            const name = isError && typeof error.name === 'string' ? error.name : '';
            let message = plain(isError && typeof error.message === 'string' ? error.message : typeof error === 'string' ? error : util.inspect(error)).trim();
            if (name && !/^Error$|Assertion/.test(name) && !message.startsWith(name)) message = `${name}: ${message}`;
            const places = frames(stack);
            const place = places.find(frame => frame.file === file) || places[0] || {};
            const failure = { message, file: place.file || '', line: place.line || 0, stack: [message, ...places.map(frame => frame.text)].join('\n') };
            // "Not equal" has the same value twice, and that ok(false) wanted true says nothing.
            const operator = isError ? String(error.operator || '') : '';
            const compares = isError && 'actual' in error && 'expected' in error && !(error.actual === undefined && error.expected === undefined);
            if (compares && !/^not/i.test(operator) && !(operator === '==' && error.expected === true)) {
                failure.expected = isText ? String(error.expected) : show(error.expected, error.actual);
                failure.actual = isText ? String(error.actual) : show(error.actual, error.expected);
            }
            return failure;
        }

        // Which one a test is among those of the same name in the same place: 1 for almost all.
        function counter() {
            const seen = new Map();
            return ({ file, path: above, name }) => {
                const id = JSON.stringify([file, above, name]);
                seen.set(id, (seen.get(id) || 0) + 1);
                return seen.get(id);
            };
        }

        return { cwd, plain, fileOf, line, lineIn, failureOf, counter, counts };
    }

    /* ---- node --test ---- */

    // Results are told at once, with test:complete. That event does not name the group of a test: it is the open test one
    // level above. When several are open, the result waits for test:pass or test:fail, which come in the order of the file.
    function nodeReporter({ cwd, plain, fileOf, line, lineIn, failureOf, counter, counts }) {
        const files = new Map();
        let tests = 0;
        let broken = 0;

        function stateOf(name) {
            const file = fileOf(name);
            if (!files.has(file)) files.set(file, { file, kinds: new Map(), open: [], order: [], told: new Map(), live: counter(), ordered: counter(), errors: [] });
            return files.get(file);
        }
        const keyOf = data => JSON.stringify([data.nesting, data.line, data.column, data.name]);
        // Each file is reported as a test around those that are in it.
        const isFile = data => data.nesting === 0 && fileOf(data.name) === fileOf(data.file);

        // groups: how many names at the beginning of the path are groups. What lies in another test runs only with all of it.
        function childOf(state, parent, data, isGroup, number) {
            const path = parent ? [...parent.path, parent.name] : [];
            const groups = !parent ? 0 : parent.isGroup && parent.groups === parent.path.length ? path.length : parent.groups;
            return { name: data.name, path, line: data.line, isGroup, groups, key: keyOf(data), n: number({ file: state.file, path, name: data.name }) };
        }
        const identOf = (state, { name, path, line: at, groups, n }) => ({ name, path, file: state.file, line: at || 0, ...(groups < path.length ? { groups } : {}), ...(n > 1 ? { n } : {}) });
        // null at the top, undefined when nobody knows which one it is.
        const aboveOf = (state, data) => (data.nesting ? ((state.open[data.nesting - 1] || []).length === 1 ? state.open[data.nesting - 1][0] : undefined) : null);

        function begins(data) {
            const state = stateOf(data.file);
            const above = aboveOf(state, data);
            const isGroup = state.kinds.get(keyOf(data)) === 'suite';
            const known = above === null || !!above && !!above.path;
            const node = known ? childOf(state, above, data, isGroup, state.live) : { key: keyOf(data) };
            (state.open[data.nesting] = state.open[data.nesting] || []).push(node);
            return isGroup || !known ? '' : line({ type: 'start', ...identOf(state, node) });
        }

        function ends(state, node, data, failed) {
            const { details = {}, skip, todo } = data;
            const { error, type, duration_ms: ms } = details;
            const cause = error && error.cause !== undefined ? error.cause : error;
            const own = failed && !(error && error.failureType === 'subtestsFailed');
            if (type === 'suite') {
                // A group has no result of its own, unless something went wrong around its tests.
                if (!own || error && error.failureType === 'cancelledByParent') return '';
                return line({ type: 'end', group: true, ...identOf(state, node), state: 'failed', ms, failure: failureOf(cause, state.file) });
            }
            tests += 1;
            const left = !!skip || !!todo || skip === '' || todo === '';
            const reason = [skip, todo].find(text => text && typeof text === 'string');
            return line({ type: 'end', ...identOf(state, node), state: left ? 'skipped' : failed ? 'failed' : 'passed', ms, ...(reason ? { reason } : {}), failure: own && !left ? failureOf(cause, state.file) : null });
        }

        function completes(data) {
            const state = stateOf(data.file);
            const list = state.open[data.nesting] || [];
            const key = keyOf(data);
            const at = list.findIndex(node => node.key === key);
            let node = at < 0 ? null : list.splice(at, 1)[0];
            if (!node) {
                // It was cancelled before it began.
                const above = aboveOf(state, data);
                if (above !== null && !(above && above.path)) return '';
                node = childOf(state, above, data, data.details.type === 'suite', state.live);
            }
            if (!node.path) return '';
            state.told.set(key, (state.told.get(key) || 0) + 1);
            return ends(state, node, data, data.details.passed === false);
        }

        function starts(data) {
            const state = stateOf(data.file);
            state.order.length = data.nesting;
            state.order[data.nesting] = childOf(state, data.nesting ? state.order[data.nesting - 1] : null, data, state.kinds.get(keyOf(data)) === 'suite', state.ordered);
        }

        function reports(data, failed) {
            const state = stateOf(data.file);
            const key = keyOf(data);
            const node = state.order[data.nesting];
            const told = state.told.get(key) || 0;
            if (told) state.told.set(key, told - 1);
            return told || !node || node.key !== key ? '' : ends(state, node, data, failed);
        }

        // A file that cannot be read or that ends the process has no results, only what it wrote.
        function fileFails(data) {
            const { failureType, exitCode } = data.details && data.details.error || {};
            if (failureType === 'subtestsFailed') return '';
            broken += 1;
            const { file, errors } = stateOf(data.file);
            const text = plain(errors.join('')).replace(/^node:internal[^]*?\n\n/, '').replace(/^\s+at .*\bnode:.*\n/gm, '').replace(/^Node\.js v\S+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
            return line({ type: 'notice', code: 'collection_error', text, file, line: lineIn(text, file), ...(exitCode ? { exitCode } : {}) });
        }

        function read(type, data) {
            if (!data || !data.file) return '';
            if (type === 'test:stderr') {
                const { errors } = stateOf(data.file);
                if (errors.length < 200) errors.push(String(data.message));
                return '';
            }
            if (typeof data.name !== 'string') return '';
            if (isFile(data)) return type === 'test:fail' ? fileFails(data) : '';
            if (type === 'test:enqueue') stateOf(data.file).kinds.set(keyOf(data), data.type);
            if (type === 'test:start') starts(data);
            if (type === 'test:dequeue') return begins(data);
            if (type === 'test:complete') return completes(data);
            return type === 'test:pass' || type === 'test:fail' ? reports(data, type === 'test:fail') : '';
        }

        return async function* report(source) {
            yield line({ type: 'run', cwd });
            for await (const { type, data } of source) {
                const text = read(type, data);
                if (text) yield text;
            }
            if (!tests && !broken) yield line({ type: 'notice', code: 'no_tests', text: '' });
            yield line({ type: 'finish', ...counts });
        };
    }

    /* ---- vitest and jest ---- */

    // With a pattern for names (-t) both tell about the tests it left out as if they had been skipped.
    function namePattern(pattern) {
        if (!pattern) return () => true;
        const wanted = typeof pattern === 'string' ? new RegExp(pattern, 'i') : new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ''));
        return names => wanted.test(names.join(' ')) || wanted.test(names.join(' > '));
    }

    // vitest 3 and later tell about each test at once. The versions before call onFinished() at the end.
    function vitestReporter({ plain, fileOf, line, lineIn, failureOf, counter }, put, done, pattern) {
        const states = { passed: 'passed', failed: 'failed', skipped: 'skipped', pass: 'passed', fail: 'failed', skip: 'skipped' };
        const idents = new Map();
        const told = new Set();
        let isWanted = pattern(null);
        let isNew = false;
        let tests = 0;
        let broken = 0;

        function groupsOf(one) {
            const path = [];
            for (let above = one.parent; above && above.type === 'suite'; above = above.parent) path.unshift(above.name);
            return path;
        }
        function collect(module) {
            const number = counter();
            const file = fileOf(module.moduleId);
            for (const one of module.children.allTests()) {
                const ident = { name: one.name, path: groupsOf(one), file, line: one.location ? one.location.line : 0 };
                const n = number(ident);
                idents.set(one.id, n > 1 ? { ...ident, n } : ident);
            }
        }
        function identOf(test) {
            if (!idents.has(test.id)) collect(test.module);
            return idents.get(test.id);
        }
        const first = (errors, file) => (errors && errors.length ? failureOf(errors[0], file, true) : { message: '', file: '', line: 0, stack: '' });

        function result(test) {
            const { state, errors } = test.result();
            const ident = identOf(test);
            if (!ident || !states[state] || told.has(test.id) || state === 'skipped' && !isWanted([...ident.path, ident.name])) return;
            told.add(test.id);
            tests += 1;
            const { duration } = test.diagnostic() || {};
            put(line({ type: 'end', ...ident, state: states[state], ms: duration, failure: state === 'failed' ? first(errors, ident.file) : null }));
        }
        function fails(code, failure, file) {
            broken += 1;
            put(line({ type: 'notice', code, text: failure.message, file, line: failure.file === file ? failure.line : lineIn(failure.message, file) }));
        }
        function finish(errors) {
            for (const error of errors || []) {
                const failure = failureOf(error, '');
                fails('run_error', failure, failure.file);
            }
            if (!tests && !broken) put(line({ type: 'notice', code: 'no_tests', text: '' }));
            done();
        }
        function oldTasks(tasks, path, file, number) {
            for (const { type, name, mode, location, result: { state: ended, duration, error, errors } = {}, tasks: below } of tasks || []) {
                if (type === 'suite') {
                    oldTasks(below, [...path, name], file, number);
                    continue;
                }
                const ident = { name, path, file, line: location ? location.line : 0 };
                const n = number(ident);
                const state = states[ended] || (mode === 'skip' || mode === 'todo' ? 'skipped' : '');
                if (!state || state === 'skipped' && !isWanted([...path, name])) continue;
                tests += 1;
                put(line({ type: 'end', ...ident, ...(n > 1 ? { n } : {}), state, ms: duration, failure: state === 'failed' ? first(errors || (error ? [error] : []), file) : null }));
            }
        }

        return class {
            onInit(vitest) { isWanted = pattern(vitest && vitest.config && vitest.config.testNamePattern); }

            onTestRunStart() { isNew = true; }

            onTestModuleCollected(module) { collect(module); }

            onTestCaseReady(test) { if (test.result().state === 'pending') put(line({ type: 'start', ...identOf(test) })); }

            onTestCaseResult(test) { result(test); }

            onTestSuiteResult(suite) {
                const errors = suite.errors();
                if (!errors.length) return;
                const file = fileOf(suite.module.moduleId);
                put(line({ type: 'end', group: true, name: suite.name, path: groupsOf(suite), file, line: suite.location ? suite.location.line : 0, state: 'failed', failure: first(errors, file) }));
            }

            onTestModuleEnd(module) {
                const file = fileOf(module.moduleId);
                if (module.errors().length) fails('collection_error', first(module.errors(), file), file);
                for (const test of module.children.allTests()) result(test);
            }

            onUserConsoleLog({ taskId, content }) { if (idents.has(taskId)) put(line({ type: 'output', ...idents.get(taskId), text: plain(content) })); }

            onTestRunEnd(modules, errors) { finish(errors); }

            onFinished(all, errors) {
                if (isNew) return;
                for (const { filepath, tasks, result: { error, errors: more } = {} } of all || []) {
                    const file = fileOf(filepath);
                    if (error || more && more.length) fails('collection_error', first(more || [error], file), file);
                    oldTasks(tasks, [], file, counter());
                }
                finish(errors);
            }
        };
    }

    function jestReporter({ plain, fileOf, line, lineIn, failureOf, counter, counts }, put, done, pattern) {
        const states = { passed: 'passed', failed: 'failed', pending: 'skipped', skipped: 'skipped', todo: 'skipped', disabled: 'skipped' };
        const files = new Map();
        let isWanted = pattern(null);
        let tests = 0;
        let broken = 0;

        function listOf(file) {
            if (!files.has(file)) files.set(file, { told: new Set(), starts: counter(), ends: counter(), last: 1, state: '' });
            return files.get(file);
        }
        const identOf = (one, file) => ({ name: one.title, path: one.ancestorTitles, file, line: one.location ? one.location.line : 0 });
        const keyOf = ({ path, name }, n) => JSON.stringify([path, name, n]);

        // jest has the values themselves only for some comparisons. The others stand in the message, see test-events.js.
        function failure(one, file) {
            const stack = plain((one.failureMessages || [])[0] || '');
            const from = stack.search(/\n\s+at /);
            const { pass, expected, actual } = (one.failureDetails || []).map(detail => detail && detail.matcherResult).find(Boolean) || {};
            return failureOf({ message: (from < 0 ? stack : stack.slice(0, from)).replace(/^Error: /, ''), stack, ...(pass === false ? { expected, actual } : {}) }, file);
        }

        // again: the same test after a try that failed. What it says now is what counts.
        function result(ident, one, n, again) {
            const state = states[one.status];
            if (!state || state === 'skipped' && !isWanted([...ident.path, ident.name])) return;
            const list = listOf(ident.file);
            tests += 1;
            if (again && list.state === 'failed') counts.failed -= 1;
            list.state = state;
            put(line({ type: 'end', ...ident, ...(n > 1 ? { n } : {}), ...(again ? { again } : {}), state, ms: one.duration === null ? undefined : one.duration, failure: state === 'failed' ? failure(one, ident.file) : null }));
        }

        return class {
            constructor(config) { isWanted = pattern(config && config.testNamePattern); }

            onTestCaseStart(test, one) {
                const ident = identOf(one, fileOf(test.path));
                if (one.mode === 'skip' || one.mode === 'todo' || !isWanted([...ident.path, ident.name])) return;
                const n = listOf(ident.file).starts(ident);
                put(line({ type: 'start', ...ident, ...(n > 1 ? { n } : {}) }));
            }

            onTestCaseResult(test, one) {
                const ident = identOf(one, fileOf(test.path));
                const list = listOf(ident.file);
                const again = one.invocations > 1;
                if (!again) list.last = list.ends(ident);
                list.told.add(keyOf(ident, list.last));
                result(ident, one, list.last, again);
            }

            onTestFileResult(test, all) {
                const file = fileOf(all.testFilePath || test.path);
                const { told } = listOf(file);
                const number = counter();
                for (const one of all.testResults || []) {
                    const ident = identOf(one, file);
                    const n = number(ident);
                    if (!told.has(keyOf(ident, n))) result(ident, one, n);
                }
                files.delete(file);
                if (!all.testExecError) return;
                broken += 1;
                const error = failureOf(all.testExecError, file);
                const text = plain(all.failureMessage || error.message).replace(/^\s*● Test suite failed to run\s*/, '').replace(/^ {4}/gm, '').replace(/(?:\s*\n\s*at [^\n]*)+\s*$/, '').trim();
                put(line({ type: 'notice', code: 'collection_error', text, file, line: error.file === file ? error.line : lineIn(text, file) }));
            }

            // Its name before jest 27.
            onTestResult(test, all) { this.onTestFileResult(test, all); }

            onRunComplete() {
                if (!tests && !broken) put(line({ type: 'notice', code: 'no_tests', text: '' }));
                done();
            }
        };
    }

    // Everything the tests print goes through the same pipe, so a line is written at once and as a whole.
    function writer(fs) {
        return text => {
            for (let bytes = Buffer.from(text); bytes.length;) {
                try {
                    bytes = bytes.subarray(fs.writeSync(1, bytes));
                } catch (error) {
                    if (error.code !== 'EAGAIN') throw error;
                    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
                }
            }
        };
    }

    // Starts the tool as it was called, with the reporter added, and ends with its code or its signal.
    function toolRunner(key, tools, parts) {
        const { spawn } = require('node:child_process');
        const fs = require('node:fs');
        const os = require('node:os');
        const path = require('node:path');
        const put = parts.writer(fs);
        const words = process.argv.slice(1);
        const isJest = words.some(word => /^jest(?:\.[cm]?js)?$/.test(path.basename(word)));
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-test-'));
        const inFolder = name => path.join(folder, name);
        const remove = () => fs.rmSync(folder, { recursive: true, force: true });
        const [reporter, done, report] = [inFolder(isJest ? 'reporter.cjs' : 'reporter.mjs'), inFolder('done'), inFolder('report.json')];

        function writeReporter() {
            const names = ['fs', 'util', 'path', 'url'];
            fs.writeFileSync(reporter, [
                ...names.map(name => (isJest ? `const ${name} = require('node:${name}');` : `import * as ${name} from 'node:${name}';`)),
                `const tools = (${parts.nodeTools})(${JSON.stringify(key)}, util, path, url);`,
                `const reporter = (${isJest ? parts.jestReporter : parts.vitestReporter})(tools, (${parts.writer})(fs), () => fs.writeFileSync(${JSON.stringify(done)}, String(tools.counts.failed)), ${parts.namePattern});`,
                isJest ? 'module.exports = reporter;' : 'export default reporter;'
            ].join('\n'));
        }

        function argumentsOf() {
            const has = name => words.some(word => word === name || word.startsWith(name + '=') || word.startsWith(name + '.'));
            const option = isJest ? '--reporters' : '--reporter';
            const more = [...(has(option) ? [] : [`${option}=default`]), `${option}=${reporter}`];
            // The report of the tool itself stands in when this version of it does not know the reporter.
            if (!has('--outputFile')) more.push(...(isJest ? ['--json', `--outputFile=${report}`] : ['--reporter=json', `--outputFile.json=${report}`]));
            if (isJest && !has('--testLocationInResults')) more.push('--testLocationInResults');
            const end = words.indexOf('--');
            return end < 0 ? [...words.slice(1), ...more] : [...words.slice(1, end), ...more, ...words.slice(end)];
        }

        // As npm does it: the programs of the packages here and in every folder above.
        function environment() {
            const folders = [];
            for (let at = tools.cwd, last = ''; at !== last; last = at, at = path.dirname(at)) folders.push(path.join(at, 'node_modules', '.bin'));
            const env = { ...process.env, PATH: [...folders, process.env.PATH].join(path.delimiter) };
            delete env.CS_TEST_HELPER;
            return env;
        }

        // How many tests have failed, null when the tool did not come to its end. A test that ends the process may take the tool
        // with it.
        function tellReport() {
            if (fs.existsSync(done)) return Number(fs.readFileSync(done, 'utf8'));
            let found = null;
            try { found = JSON.parse(fs.readFileSync(report, 'utf8')); } catch (_) { return null; }
            let failed = 0;
            for (const { name, status, message, assertionResults = [] } of found.testResults || []) {
                failed += assertionResults.filter(one => one.status === 'failed').length;
                for (let at = 0; at === 0 || at < assertionResults.length; at += 20) {
                    const some = assertionResults.slice(at, at + 20).map(one => ({
                        ancestorTitles: one.ancestorTitles, title: one.title, status: one.status, duration: one.duration, location: one.location,
                        failureMessages: (one.failureMessages || []).slice(0, 1).map(text => tools.plain(text).slice(0, 2000))
                    }));
                    put(tools.line({ type: 'report', name, status, message: tools.plain(message || '').slice(0, 4000), assertionResults: some }));
                }
            }
            return failed;
        }

        writeReporter();
        put(tools.line({ type: 'run', cwd: tools.cwd }));
        const tool = spawn(words[0], argumentsOf(), { stdio: 'inherit', env: environment() });
        const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
        signals.forEach(signal => process.on(signal, () => tool.kill(signal)));
        tool.on('error', error => {
            remove();
            const missing = error.code === 'ENOENT';
            console.error(`${words[0]}: ${missing ? 'not found' : error.message}`);
            put(tools.line({ type: 'notice', code: 'tool_missing', tool: words[0], text: '' }));
            process.exitCode = missing ? 127 : 126;
        });
        tool.on('exit', (code, signal) => {
            const failed = tellReport();
            remove();
            if (signal) {
                signals.forEach(name => process.removeAllListeners(name));
                process.kill(process.pid, signal);
                return;
            }
            if (failed !== null) put(tools.line({ type: 'finish', failed }));
            process.exitCode = code;
        });
    }

    /* ---- As text ---- */

    const KEY = '@KEY@';

    function assemble() {
        const parts = { nodeTools, namePattern, vitestReporter, jestReporter, writer };
        return {
            node: ['util', 'path', 'url'].map(name => `import * as ${name} from 'node:${name}';\n`).join('') + `export default (${nodeReporter})((${nodeTools})('${KEY}', util, path, url));\n`,
            js: `const parts = {\n${Object.entries(parts).map(([name, part]) => `${name}: ${part}`).join(',\n')}\n};\n`
                + `(${toolRunner})('${KEY}', parts.nodeTools('${KEY}', require('node:util'), require('node:path'), require('node:url')), parts);\n`
        };
    }

    const TEST_HELPERS = Object.freeze({ ...assemble(), pytest: PYTHON.pytest, unittest: PYTHON.unittest });

    // key: letters and digits only, because it stands in the source as it is. Of the characters in an address only these mean
    // something; encoding the others too would make it longer than a variable may be.
    function testHelper(name, key) {
        const source = TEST_HELPERS[name].replaceAll(KEY, String(key).replace(/[^A-Za-z0-9]/g, ''));
        return name === 'node' ? 'data:text/javascript;charset=utf-8,' + source.replace(/[%#?\s]/g, sign => (sign === ' ' ? sign : encodeURIComponent(sign))) : source;
    }

    return { TEST_HELPERS, testHelper };
});
