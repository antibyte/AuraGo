/* What can be started in a workspace, and with which command. An entry is
     { id, dir, kind, label, command }
   id is kind + ':' + name, dir the folder of its project ('' is the root of the workspace), command a line for a shell that
   stands in dir, so it never holds a path of the computer. label is what the user reads, '' for the kinds 'app' and 'file',
   which run-choice.js names. Own entries (kind 'own', see run-config.js) also have cwd, env, again and preview.
   Pure functions without DOM access. Runs in the code-studio bundle (window.CodeStudioRunEntries, behind run-model.js) and
   under node (run-entries.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioRuns, root && root.CodeStudioFingerprint);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioRunEntries = api;
})(typeof window !== 'undefined' ? window : null, (RUNS, FINGERPRINT) => {
    'use strict';

    const { shellQuote, cleanLabel, isNameless } = RUNS;

    // npm runs these by itself; starting them by hand is never what the user wants from a run menu.
    const LIFECYCLE = ['install', 'preinstall', 'postinstall', 'prepare', 'preprepare', 'postprepare', 'prepublish', 'prepublishOnly',
        'publish', 'postpublish', 'prepack', 'postpack', 'preversion', 'version', 'postversion', 'dependencies'];
    // The scripts that start something come first, in this order; the others keep the order of the file.
    const START_SCRIPTS = ['dev', 'start', 'serve', 'preview', 'build'];
    const MAX_PER_SOURCE = 200;
    const MAX_KEY = 200;

    // A word of a command line. What a shell could read as more than a word is quoted. '' for a name that cannot be one: a
    // leading "-" would be an option, and a control character is no part of a name anybody chose.
    function word(name) {
        if (!name || name.startsWith('-') || /[\u0000-\u001f\u007f]/.test(name)) return '';
        return /^[A-Za-z0-9_.][A-Za-z0-9_.:/@+-]*$/.test(name) ? name : shellQuote(name);
    }

    // The same for a file, seen from the folder the command runs in. Compilers read "@name" as a file with options.
    function fileWord(name) { return word(/^[-@]/.test(name) ? './' + name : name); }

    // isNameless: the name is there and nobody can see it.
    function entry(kind, name, command, label = name) { return { id: kind + ':' + name, kind, label: cleanLabel(label), command, ...(isNameless(label) ? { isNameless: true } : {}) }; }

    // The key of an entry in its workspace. It goes along with each run it starts, and the server takes 200 characters without
    // control characters. For any other key its fingerprint stands, with the kind of the entry and no name behind it, so it is
    // never the key of another one.
    function entryKey(item) {
        if (!item) return '';
        const key = `${item.dir || ''}|${item.id}`;
        return key.length <= MAX_KEY && !/[\u0000-\u001f\u007f-\u009f]/.test(key) ? key : `~${FINGERPRINT.sha256(key)}|${String(item.id).split(':')[0]}:`;
    }

    // Earlier versions knew only the root and stored "npm:dev" for "|npm:dev".
    function sameKey(stored, key) { return !!stored && (stored === key || (!stored.includes('|') && '|' + stored === key)); }

    /* ---- What a project offers ---- */

    // "test" belongs to the tests.
    function packageEntries({ scripts, manager }) {
        const names = scripts.map(script => script.name);
        const rank = name => (START_SCRIPTS.includes(name) ? START_SCRIPTS.indexOf(name) : START_SCRIPTS.length);
        return names.filter(name => {
            const hook = /^(?:pre|post)(.+)$/.exec(name);
            return word(name) && name !== 'test' && !LIFECYCLE.includes(name) && !(hook && names.includes(hook[1]));
        }).sort((a, b) => rank(a) - rank(b)).map(name => entry('npm', name, `${manager || 'npm'} run ${word(name)}`));
    }

    function goEntries({ files, kinds }) {
        if (!kinds.includes('go')) return [];
        const programs = files.map(path => /^cmd\/([^/]+)\/main\.go$/.exec(path)).filter(match => match && word(match[1])).map(match => match[1]).sort();
        return [...(files.includes('main.go') ? [entry('go', '.', 'go run .', 'go run .')] : []), ...programs.map(name => entry('go', 'cmd/' + name, 'go run ' + word('./cmd/' + name)))];
    }

    // Cargo refuses a plain "cargo run" when a package has several programs, so each one is then named.
    function cargoEntries({ files, kinds, cargo }) {
        if (!kinds.includes('rust')) return [];
        const { name = '', defaultRun = '', programs: declared = [] } = cargo || {};
        const found = files.map(path => /^src\/bin\/(?:([^/]+)\.rs|([^/]+)\/main\.rs)$/.exec(path)).filter(Boolean).map(match => match[1] || match[2]);
        const own = declared.filter(program => program.path);
        const main = files.includes('src/main.rs');
        // The program in src/main.rs has the name of the package, unless Cargo.toml gives it another one.
        const mainName = (own.find(program => program.path === 'src/main.rs') || { name }).name;
        const programs = [...new Set([...found, ...own.filter(program => program.path !== 'src/main.rs').map(program => program.name)])].filter(word).sort();
        const plain = entry('cargo', 'run', 'cargo run', 'cargo run');
        if (programs.length + (main ? 1 : 0) <= 1) return main || programs.length ? [plain] : [];
        const named = [...(main && word(mainName) ? [mainName] : []), ...programs].filter(program => program !== defaultRun).map(program => entry('cargo', program, 'cargo run --bin ' + word(program)));
        return defaultRun ? [plain, ...named] : named;
    }

    function pythonOf(project) { return project && project.environment ? project.environment + '/bin/python' : 'python3'; }

    // Nothing is guessed from a dependency: only a file that is there can be started. The programs of the project itself lie
    // in its environment.
    function pythonEntries(project) {
        const { files, kinds, environment, python } = project;
        if (!kinds.includes('python')) return [];
        const program = ['main.py', 'app.py', 'app/main.py'].find(name => files.includes(name));
        const entries = files.includes('manage.py') ? [entry('python', 'manage.py', `${pythonOf(project)} manage.py runserver 127.0.0.1:8000`, 'manage.py runserver')] : program ? [entry('python', program, `${pythonOf(project)} ${program}`)] : [];
        const scripts = environment && python ? python.scripts.filter(script => word(script.name) && !script.name.includes('/')) : [];
        return entries.concat(scripts.map(({ name }) => entry('python', 'script/' + name, word(`${environment}/bin/${name}`), name)));
    }

    // project: from describeProject() of project-model.js. docker: whether the workspace has Docker. local: apps of the
    // desktop lie in the local workspace only.
    function detectRunEntries(project, { docker = false, local = false } = {}) {
        const has = kind => project.kinds.includes(kind);
        const seen = new Set();
        return [
            packageEntries(project), goEntries(project), cargoEntries(project), pythonEntries(project),
            has('wasbas') ? [entry('wasbas', '.', 'wasbas-dev run .', 'wasbas-dev run')] : [],
            has('app') && local ? [entry('app', 'publish', '', '')] : [],
            project.targets.map(name => entry('make', name, 'make ' + name)),
            has('compose') && docker ? [entry('compose', 'up', 'docker compose up', 'docker compose up')] : []
        ].flatMap(entries => entries.slice(0, MAX_PER_SOURCE)).filter(item => !seen.has(item.id) && seen.add(item.id)).map(item => ({ dir: project.dir, ...item }));
    }

    // own: what the user has written down comes first and takes the place of a found entry that does the same. With variables of
    // its own it does something else, and both are there.
    function mergeEntries(detected, own) {
        const taken = new Set((own || []).filter(item => !Object.keys(item.env || {}).length).map(item => `${item.cwd || ''}|${item.command}`));
        return [...(own || []), ...(detected || []).filter(item => item.kind === 'app' || !taken.has(`${item.dir}|${item.command}`))];
    }

    // For a short list: what starts the program comes before what builds or checks it.
    function startersFirst(entries) {
        const starts = item => ['own', 'go', 'cargo', 'python', 'wasbas', 'app'].includes(item.kind) || item.label === 'run' || START_SCRIPTS.slice(0, 4).includes(item.label);
        return [...entries.filter(starts), ...entries.filter(item => !starts(item))];
    }

    /* ---- One file ---- */

    // Compiles into a folder that goes away with the program.
    function compiled(compiler) {
        return `(cs_run_dir=$(mktemp -d /tmp/cs-run.XXXXXX) && trap 'rm -rf "$cs_run_dir"' EXIT && ${compiler} -o "$cs_run_dir/program" && "$cs_run_dir/program")`;
    }

    function folderWord(path) {
        const folder = path.split('/').slice(0, -1).join('/');
        return folder ? fileWord('./' + folder) : '.';
    }

    // The shell a script asks for in its first line, with the options that change what it does: "#!/bin/bash -eu". Without
    // such a line it is bash. Anything else there (fish, python) is not a script of a shell, and '' says so.
    function shellOf(text) {
        const [first] = String(text || '').split(/\r?\n/, 1);
        if (!first.startsWith('#!')) return 'bash';
        const found = /^#!\s*(?:\S*\/env\s+(?:-S\s+)?)?(?:\S*\/)?(sh|bash|dash|ksh|zsh)((?:\s+-[A-Za-z]+)*)\s*$/.exec(first);
        return found ? found[1] + found[2].replace(/\s+/g, ' ') : '';
    }

    // How a file is started. path: from the workspace on. language: as languageForPath() names it. project: the one it
    // belongs to, or null. asFolder: Go builds the program from all the files beside it, see goBuildsFolder(). text: what the
    // file holds; the first line of a script names its shell.
    // => { command, dir } or null when nothing starts such a file
    function runCommandFor(path, language, project, asFolder = false, text = '') {
        const dir = project ? project.dir : '';
        const file = fileWord(dir ? path.slice(dir.length + 1) : path);
        const ext = path.split('.').pop().toLowerCase();
        const line = command => (file ? { command, dir } : null);
        if (language === 'go') return line('go run ' + (asFolder ? folderWord(dir ? path.slice(dir.length + 1) : path) : file));
        if (language === 'python') return line(`${pythonOf(project)} ${file}`);
        // A module of a WasBas project is not started by itself: the program of the project imports it.
        if (language === 'wasbas') return line('wasbas-dev run ' + (project && project.kinds.includes('wasbas') ? '.' : file));
        if (['js', 'mjs', 'cjs'].includes(ext)) return line('node ' + file);
        if (['jsx', 'ts', 'tsx'].includes(ext)) return line('tsx ' + file);
        if (ext === 'c') return line(compiled(`gcc -std=c17 -Wall -Wextra -x c ${file}`));
        if (language === 'rust') return line(compiled(`rustc ${file}`));
        if (language === 'shell' && shellOf(text)) return line(`${shellOf(text)} ${file}`);
        return null;
    }

    return { detectRunEntries, mergeEntries, startersFirst, entryKey, sameKey, runCommandFor };
});
