/* What debugpy is told to start for a Python command, a Python file and a test.
     isPythonWord(word), pythonProgram(name)    whether a word is an interpreter; the module behind a program such as uvicorn, or ''
     pythonLaunch(words, { dir, folder, environment, settings }) -> { launch, look, notes } or { reason, ways }
       words        the command from its program on: python, a program of Python such as flask, or a script beside an interpreter
       environment  '.venv', 'venv' or '' of the project. settings: { coverage, workers } from pytestSettings()
     pythonFileLaunch({ path, folder, environment }) -> { launch, look }
     pythonTestLaunch({ id, tests, folder, environment, settings }) -> { launch } or { reason, ways }
       tests        [{ file, names, last }]: the file below the project, the classes and the test, [1-2] behind a parametrized one
     pytestSettings(texts) -> { coverage, workers }    from { name: text } of the files that pytest reads
   debugpy sees one process only. So a program must not reload itself in a child, and pytest must not hand its tests out to
   workers. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioDebugLaunchWords);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugLaunchPython = api;
})(typeof window !== 'undefined' ? window : null, WORDS => {
    'use strict';

    const { pathFrom, readOptions, withoutOptions, baseOf } = WORDS;
    const label = (name, text, vars) => ({ key: 'codeStudio.' + name, text, ...(vars ? { vars } : {}) });
    const COMMON = { console: 'internalConsole', redirectOutput: true, subProcess: false };

    // The programs whose module has the same name. Everything else in the folder of an interpreter is a script of Python.
    const PROGRAMS = { uvicorn: 'uvicorn', flask: 'flask', 'django-admin': 'django', fastapi: 'fastapi', streamlit: 'streamlit', celery: 'celery', gunicorn: 'gunicorn', pytest: 'pytest', 'py.test': 'pytest' };
    const RUNNERS = ['uv', 'poetry', 'pdm', 'pipenv', 'rye', 'hatch'];

    const no = (reason, ways = ['edit', 'run']) => ({ reason, ways });
    const noProgram = part => no(label('debugNoProgramIn', '“{{part}}” starts no program that could be debugged.', { part }));
    const noPart = part => no(label('debugShellPart', 'This line uses “{{part}}”. The debugger needs a simple command.', { part }));
    const reloadNote = () => label('debugReloadOff', 'Reloading by itself is off while debugging. Start again after a change.');

    const isPythonWord = word => /^python(?:\d+(?:\.\d+)*)?$/.test(baseOf(word));
    const pythonProgram = name => (Object.hasOwn(PROGRAMS, name) ? PROGRAMS[name] : '');

    // A path is that of the folder the command runs in; debugpy itself stands in the folder of the project.
    const interpreterOf = (word, dir) => (word.includes('/') ? pathFrom(dir, word) || word : word);
    const ownPython = ({ folder, environment }) => (environment ? `${folder}/${environment}/bin/python` : 'python3');

    /* ---- What the well-known programs need ---- */

    function pytestArgs(args, { coverage = false, workers = false } = {}) {
        const { words, dropped } = withoutOptions(args, [], ['-n', '--numprocesses', '--dist']);
        const joined = words.filter(word => !/^-n\d+$/.test(word));
        const spread = workers || dropped.length > 0 || joined.length < words.length;
        const covers = (coverage || joined.some(word => /^--cov\b/.test(word))) && !joined.includes('--no-cov');
        return [...joined, ...(covers ? ['--no-cov'] : []), ...(spread ? ['-n0'] : [])];
    }

    const isTrue = value => !!value && !/^(?:0|false|no)$/i.test(value);

    function moduleWords(module, args, { settings, env = {} }) {
        const same = { args, notes: [] };
        const reload = () => [reloadNote()];
        if (module === 'pytest') return { args: pytestArgs(args, settings), notes: [] };
        if (module === 'gunicorn') return null;
        if (module === 'celery') {
            const pool = args.map((word, at) => (/^(?:-P|--pool)$/.test(word) ? args[at + 1] : (/^(?:-P|--pool=)(.+)$/.exec(word) || [])[1])).find(Boolean);
            return args.includes('worker') && !['solo', 'threads'].includes(pool) ? null : same;
        }
        if (module === 'uvicorn') {
            const { words, dropped } = withoutOptions(args, ['--reload'], ['--reload-dir', '--reload-include', '--reload-exclude', '--reload-delay', '--workers']);
            const notes = [...(dropped.some(name => name.startsWith('--reload')) ? reload() : []), ...(dropped.includes('--workers') ? [label('debugOneWorker', 'While debugging there is one process and no further workers.')] : [])];
            return { args: words, notes };
        }
        if (module === 'flask' && args.includes('run')) {
            const { words, dropped } = withoutOptions(args, ['--reload', '--no-reload']);
            const reloads = dropped.includes('--reload') || !dropped.includes('--no-reload') && (words.includes('--debug') || isTrue(env.FLASK_DEBUG));
            return { args: [...words, '--no-reload'], notes: reloads ? reload() : [] };
        }
        if (module === 'fastapi' && ['dev', 'run'].some(word => args.includes(word))) {
            const { words, dropped } = withoutOptions(args, ['--reload', '--no-reload'], ['--workers']);
            const isDev = args.includes('dev');
            return { args: isDev ? [...words, '--no-reload'] : words, notes: isDev && !dropped.includes('--no-reload') || dropped.includes('--reload') ? reload() : [] };
        }
        if (module === 'django' && args[0] === 'runserver') return djangoServer(args);
        return same;
    }

    function djangoServer(args) {
        const has = args.includes('--noreload');
        return { args: has ? args : [...args, '--noreload'], notes: has ? [] : [reloadNote()] };
    }

    function launchModule(module, args, python, context) {
        const read = moduleWords(module, args, context);
        if (!read) return no(label('debugNoChildren', 'This program works in child processes, which the debugger does not see in Python.'), ['run']);
        return { launch: { module, python, ...COMMON, args: read.args }, notes: read.notes, look: '' };
    }

    /* ---- A command ---- */

    // "python -um pytest": the letters of short options can stand together, and m, c, W and X take what comes after them.
    function readInterpreter(words) {
        const flags = [];
        for (let at = 0; at < words.length; at += 1) {
            const word = words[at];
            if (word === '-' || !word.startsWith('-')) return { flags, file: word, args: words.slice(at + 1) };
            if (word.startsWith('--')) {
                flags.push(word);
                if (word === '--check-hash-based-pycs' && at + 1 < words.length) flags.push(words[at += 1]);
                continue;
            }
            const found = /^-([A-Za-z]*?)([mcWX])([^]*)$/.exec(word);
            if (!found) {
                flags.push(word);
                continue;
            }
            const [, before, letter, behind] = found;
            const value = behind || words[at + 1] || '';
            if (!behind) at += 1;
            if (letter === 'm' || letter === 'c') return { flags: [...flags, ...(before ? ['-' + before] : [])], [letter === 'm' ? 'module' : 'code']: value, args: words.slice(at + 1) };
            flags.push(...(behind ? [word] : [word, value]));
        }
        return { flags, args: [] };
    }

    function interpreterLaunch(words, context) {
        const read = readInterpreter(words.slice(1));
        const python = [interpreterOf(words[0], context.dir), ...read.flags];
        if (read.code !== undefined) return noPart('-c');
        if (read.module) return launchModule(read.module, read.args, python, context);
        if (!read.file || read.file === '-') return noProgram(baseOf(words[0]));
        return launchScript(read.file, read.args, python, context);
    }

    function launchScript(file, args, python, { dir }) {
        const program = pathFrom(dir, file);
        if (!program) return no(label('debugNotInWorkspace', 'The debugger starts programs of this workspace. “{{part}}” is none of them.', { part: file }));
        const django = baseOf(file) === 'manage.py' && args[0] === 'runserver' ? djangoServer(args) : { args, notes: [] };
        return { launch: { program, python, ...COMMON, args: django.args }, notes: django.notes, look: program };
    }

    function pythonLaunch(words, context) {
        const [word, ...args] = words;
        const name = baseOf(word);
        if (RUNNERS.includes(name)) {
            const inside = args[0] === 'run' ? args.slice(args[1] === '--' ? 2 : 1) : [];
            if (!inside.length) return noProgram([name, args[0]].filter(Boolean).join(' '));
            if (inside[0].startsWith('-')) return noPart(inside[0]);
            if (!context.environment) return no(label('debugNoEnvironment', '“{{tool}}” keeps the Python of this project in a place Code Studio does not know. With a folder .venv in the project it can be debugged.', { tool: name }));
            // uv starts a file itself, the others know programs only.
            if (inside[0].endsWith('.py')) return launchScript(inside[0], inside.slice(1), [ownPython(context)], context);
            return pythonLaunch(isPythonWord(inside[0]) || inside[0].includes('/') ? [isPythonWord(inside[0]) ? ownPython(context) : inside[0], ...inside.slice(1)] : [`${context.folder}/${context.environment}/bin/${inside[0]}`, ...inside.slice(1)], context);
        }
        if (isPythonWord(word)) return interpreterLaunch(words, context);
        const path = word.includes('/') ? pathFrom(context.dir, word) : '';
        const python = [path ? path.slice(0, path.lastIndexOf('/')) + '/python' : ownPython(context)];
        const module = pythonProgram(name);
        if (module) return launchModule(module, args, python, context);
        const script = path || (context.environment ? `${context.folder}/${context.environment}/bin/${name}` : '');
        return script ? { launch: { program: script, python, ...COMMON, args }, notes: [], look: '' } : noProgram(name);
    }

    /* ---- A file and a test ---- */

    function pythonFileLaunch({ path, ...context }) { return { launch: { program: path, python: [ownPython(context)], ...COMMON, args: [] }, look: path }; }

    function pythonTestLaunch({ id, tests, settings, ...context }) {
        const python = [ownPython(context)];
        if (id === 'pytest') {
            const ids = tests.map(({ file, names }) => [file.startsWith('-') ? './' + file : file, ...names].join('::'));
            return { launch: { module: 'pytest', python, ...COMMON, args: pytestArgs([...new Set(ids)], settings) } };
        }
        // unittest wants tests.test_main.ReadTest.test_a, so no part of it may have a dot.
        const names = tests.map(({ file, names: own }) => ({ file, parts: [...file.replace(/\.py$/, '').split('/'), ...own] }));
        const odd = names.find(({ parts }) => parts.some(part => part.includes('.')));
        if (odd) return no(label('debugTestName', 'unittest cannot start a single test from “{{file}}”, because its path has a dot.', { file: odd.file }), ['run']);
        return { launch: { module: 'unittest', python, ...COMMON, args: [...new Set(names.map(({ parts }) => parts.join('.')))] } };
    }

    // addopts of pytest.ini, pyproject.toml, tox.ini and setup.cfg. Whatever stands there is given to every start.
    function pytestSettings(texts) {
        const all = Object.values(texts || {}).filter(text => typeof text === 'string').map(text => {
            const found = /^[ \t]*addopts[ \t]*=[ \t]*([^]*?)(?=^(?:[A-Za-z_][\w.-]*[ \t]*=|\[)|(?![^]))/m.exec(text.replace(/\r/g, ''));
            return found ? found[1].replace(/^[ \t]*#.*$/gm, '') : '';
        }).join('\n');
        return { coverage: /(?:^|[\s"',[])--cov\b/.test(all), workers: /(?:^|[\s"',[])(?:-n[\s"',=]*(?:\d+|auto|logical)|--numprocesses|--dist)\b/.test(all) };
    }

    return { isPythonWord, pythonProgram, pythonLaunch, pythonFileLaunch, pythonTestLaunch, pytestSettings, RUNNERS };
});
