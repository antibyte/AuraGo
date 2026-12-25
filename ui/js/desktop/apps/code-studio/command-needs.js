/* What a command line needs or does before its program says a word. A project can be several things at once, and a Go program beside
   a package.json needs none of the packages.
     packagesOfCommand(line)   'node', 'python' or ''. '' too for everything nobody can tell from here: make, a shell script, another
                               folder, a program that brings its packages along
     programsOf(line)          the first words of its commands, ['npm', 'go'] for "npm ci && PORT=1 go run .". [] for more than commands
                               in a row
     compilerOf(line)          'Go' or 'Cargo' when these compile the program first, which can take a minute without a word. Else ''
   Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioCommandNeeds) and under node. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioCommandNeeds = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const BEFORE = ['env', 'exec', 'time', 'nohup', 'cross-env'];    // They start what stands behind them.
    const NPM_RUNS = ['run', 'run-script', 'rum', 'urn', 'start', 'restart', 'stop', 'test', 'tst', 't', 'exec', 'x', 'dlx'];
    // Words of pnpm, yarn and bun that are no script. Everything else there is the name of one.
    const MANAGER_WORDS = ['install', 'i', 'ci', 'add', 'remove', 'rm', 'uninstall', 'update', 'up', 'upgrade', 'init', 'create', 'config', 'cache', 'store', 'link', 'unlink', 'why', 'list', 'ls', 'outdated', 'audit', 'info', 'pm', 'set', 'help', 'login', 'publish', 'pack', 'import', 'dlx', 'env'];
    const NODE_VALUES = ['-r', '--require', '--import', '--loader', '--experimental-loader', '-C', '--conditions', '--env-file', '--title'];
    const PYTHON_VALUES = ['-W', '-X', '--check-hash-based-pycs'];
    const PYTHON_OWN = ['venv', 'pip', 'ensurepip', 'http.server', 'json.tool', 'compileall', 'py_compile', 'zipfile', 'tarfile', 'calendar', 'site', 'sysconfig', 'platform'];
    const PYTHON_PROGRAMS = ['pytest', 'uvicorn', 'gunicorn', 'hypercorn', 'flask', 'fastapi', 'streamlit', 'celery', 'django-admin', 'jupyter', 'tox', 'nox'];

    // The commands of a line, each as its words: [[word, ...], ...]. null when more than that stands in it.
    function commandsOf(line) {
        const commands = [[]];
        let word = null;
        let quote = '';
        const end = () => {
            if (word !== null) commands[commands.length - 1].push(word);
            word = null;
        };
        for (let at = 0; at < line.length; at += 1) {
            const sign = line[at];
            if (quote) {
                if (sign === quote) quote = '';
                else word += sign === '\\' && quote === '"' && at + 1 < line.length ? line[at += 1] : sign;
            } else if (sign === "'" || sign === '"') {
                quote = sign;
                word = word || '';
            } else if (sign === '\\' && at + 1 < line.length) word = (word || '') + line[at += 1];
            else if (/[();`{}]/.test(sign) && sign !== ';' && !(sign === '{' && line[at - 1] === '$') && word === null) return null;
            else if (/[;&|\n]/.test(sign)) {
                end();
                if (commands[commands.length - 1].length) commands.push([]);
            } else if (/\s/.test(sign)) end();
            else word = (word || '') + sign;
        }
        end();
        return commands.filter(words => words.length);
    }

    const isOutside = path => /^(?:\/|~|\.\.(?:\/|$))/.test(path);

    // The first word that is no option. values: the options whose value is the next word.
    function firstPlain(words, values) {
        for (let at = 0; at < words.length; at += 1) {
            if (values.includes(words[at])) at += 1;
            else if (!words[at].startsWith('-')) return words[at];
        }
        return '';
    }

    function needOfNode(words) {
        if (words.some(word => /^(?:-[epvhc]|-pe|--eval|--print|--version|--help|--check)$/.test(word))) return '';
        if (words.some(word => /^--test\b/.test(word))) return 'node';
        const file = firstPlain(words, NODE_VALUES);
        return file && !isOutside(file) ? 'node' : '';
    }

    function needOfManager(program, words) {
        // Another folder has other packages.
        if (words.some(word => /^(?:-C|--prefix|--cwd|--dir|-w|--workspace|--workspaces|-F|--filter|-r|--recursive|-g|--global|-v|--version|-h|--help)(?:=|$)/.test(word))) return '';
        const [first = ''] = words.filter(word => !word.startsWith('-'));
        if (program === 'npm') return NPM_RUNS.includes(first) ? 'node' : '';
        return first && !MANAGER_WORDS.includes(first) && !isOutside(first) ? 'node' : '';
    }

    function needOfPython(words) {
        if (words.some(word => /^(?:-[cVh]+|--version|--help)$/.test(word))) return '';
        const at = words.indexOf('-m');
        const file = firstPlain(words, PYTHON_VALUES);
        if (at >= 0 && !words.slice(0, at).some(word => !word.startsWith('-'))) return words[at + 1] && !PYTHON_OWN.includes(words[at + 1].split(' ')[0]) ? 'python' : '';
        return file && !isOutside(file) ? 'python' : '';
    }

    // The words of a command from its program on.
    function fromProgram(words) {
        const at = words.findIndex(word => !/^[A-Za-z_]\w*=/.test(word) && !BEFORE.includes(word));
        return at < 0 ? [] : words.slice(at);
    }

    function programsOf(line) { return (commandsOf(String(line || '')) || []).map(fromProgram).map(([program]) => program).filter(Boolean); }

    function compilerOf(line) {
        const found = (commandsOf(String(line || '')) || []).map(fromProgram).find(([program, first]) => (program === 'go' ? /^(?:run|test|build|install|vet)$/ : program === 'cargo' ? /^(?:run|r|test|t|build|b|check|bench)$/ : /^$/).test(first || '-'));
        return found ? { go: 'Go', cargo: 'Cargo' }[found[0]] : '';
    }

    function packagesOfCommand(line) {
        for (const words of (commandsOf(String(line || '')) || []).map(fromProgram)) {
            const [program = '', ...rest] = words;
            const name = program.split('/').pop();
            if (program === 'cd' || program === 'pushd') return '';
            const need = program.startsWith('node_modules/.bin/') || program.startsWith('./node_modules/.bin/') ? 'node'
                : name === 'node' ? needOfNode(rest)
                    : ['npm', 'pnpm', 'yarn', 'bun'].includes(name) ? needOfManager(name, rest)
                        : ['npx', 'bunx', 'pnpx'].includes(name) ? (rest.length && !rest.some(word => /^(?:-y|--yes|-p|--package)(?:=|$)/.test(word)) ? 'node' : '')
                            : /^python[\d.]*$/.test(name) ? needOfPython(rest)
                                : /^(?:\.\/)?\.?venv\/bin\//.test(program) && !/^pip/.test(name) ? 'python'
                                    : name === 'poetry' || name === 'pipenv' ? (rest[0] === 'run' ? 'python' : '')
                                        : PYTHON_PROGRAMS.includes(program) ? 'python' : '';
            if (need) return need;
            // What comes after an installation finds its packages.
            if (/^(?:npm|pnpm|yarn|bun|pip3?|uv|poetry|pipenv)$/.test(name) && (!rest.length || /^(?:install|i|ci|sync|add)$/.test(rest[0]))) return '';
            if (/^python/.test(name) && rest.includes('pip') && rest.includes('install')) return '';
        }
        return '';
    }

    return { packagesOfCommand, compilerOf, programsOf };
});
