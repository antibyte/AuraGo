/* What js-debug is told to start for a Node command, a file and a test.
     nodeLaunch(words, { dir, folder }) -> { launch, look } or { reason, ways }    a command of node, tsx, npm, npx, …
     nodeShellLaunch(line, { folder }) -> { launch }    any other line of a Node project: a shell starts it, and js-debug follows
                                          into every Node process below it
     nodeFileLaunch({ path, folder }) -> { launch, look }
     nodeTestLaunch({ id, parts, env, folder }) -> { launch }    parts of testParts() in test-runners.js. env: what the script
                                          "test" sets, null when a shell is needed for it. places: [{ raw, text }], what it
                                          names itself, for all tests
     isNodeWord(word)                     whether nodeLaunch() knows this program
     showsPages(text)                     a command or a script that brings a web page into the browser
   __workspaceFolder is what js-debug finds its patterns by. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioDebugLaunchWords, root && root.CodeStudioRuns);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugLaunchNode = api;
})(typeof window !== 'undefined' ? window : null, (WORDS, RUNS) => {
    'use strict';

    const { ROOT, pathFrom, fromFolder, readOptions, baseOf } = WORDS;
    const { shellQuote } = RUNS;
    const label = (name, text, vars) => ({ key: 'codeStudio.' + name, text, ...(vars ? { vars } : {}) });
    // Without resolveSourceMapLocations npm prints a warning for each of its own files whose map is not there.
    const common = folder => ({
        console: 'internalConsole', outputCapture: 'std', sourceMaps: true, skipFiles: ['<node_internals>/**', '**/node_modules/**'],
        resolveSourceMapLocations: [ROOT + '/**', '!**/node_modules/**'], __workspaceFolder: folder
    });

    const VALUES = ['-r', '--require', '--import', '--loader', '--experimental-loader', '-C', '--conditions', '--env-file', '--env-file-if-exists', '--title', '--tsconfig', '--input-type', '--stack-trace-limit', '--watch-path',
        '--test-name-pattern', '--test-skip-pattern', '--test-reporter', '--test-reporter-destination', '--test-concurrency', '--test-timeout', '--test-shard'];
    const PROGRAM = ['node', 'nodejs', 'tsx'];
    const RUN_FILES = ['nodemon', 'ts-node', 'ts-node-esm', 'ts-node-dev', 'ts-node-transpile-only', 'vite-node'];
    const STARTERS = ['npm', 'npx', 'pnpm', 'pnpx', 'yarn', 'yarnpkg', 'corepack', ...RUN_FILES, 'vitest', 'jest', 'mocha', 'ava'];
    // Words of npm that start nothing of the project.
    const NO_PROGRAM = ['install', 'i', 'ci', 'add', 'remove', 'rm', 'uninstall', 'update', 'up', 'upgrade', 'init', 'config', 'cache', 'link', 'list', 'ls', 'outdated', 'audit', 'publish', 'pack', 'login', 'why', 'store', 'prune', 'dedupe'];

    const isNodeWord = word => PROGRAM.includes(baseOf(word)) || STARTERS.includes(baseOf(word));
    const showsPages = text => /(?:^|[\s"'/])(?:vite|next|nuxt|nuxi|astro|webpack|webpack-dev-server|rspack|rsbuild|parcel|ng|react-scripts|vue-cli-service|svelte-kit|gatsby|storybook|remix)(?=$|[\s"'])/.test(text);

    const isInspect = ({ name }) => /^--(?:inspect|debug)(?:-|$)/.test(name);
    const noProgram = part => ({ reason: label('debugNoProgramIn', '“{{part}}” starts no program that could be debugged.', { part }), ways: ['edit', 'run'] });

    // A path to a program is one of the folder the command runs in, a name is looked up by js-debug itself.
    const executable = (word, dir) => (word.includes('/') ? pathFrom(dir, word) || word : word);
    // Without one js-debug takes node.
    const runtimeOf = (word, dir) => (word === 'node' ? {} : { runtimeExecutable: executable(word, dir) });

    function runtimeLaunch([word, ...args], { dir, folder }, look = '') { return { launch: { runtimeExecutable: executable(word, dir), runtimeArgs: args, args: [], ...common(folder) }, look }; }

    // The file that "npx tsx src/a.ts", "nodemon a.js" and "node --watch a.js" start in the end.
    function fileIn(words, { dir }) {
        const { rest } = readOptions(words, VALUES);
        const [first = ''] = rest;
        if (['watch', 'exec', ...PROGRAM, ...RUN_FILES].includes(baseOf(first))) return fileIn(rest.slice(1), { dir });
        return /\.[cm]?[jt]sx?$/.test(first) ? pathFrom(dir, first) : '';
    }

    function nodeLaunch(words, context) {
        const [word, ...args] = words;
        const name = baseOf(word);
        if (!PROGRAM.includes(name)) {
            const first = args.find(one => !one.startsWith('-')) || '';
            const isManager = ['npm', 'pnpm', 'yarn', 'yarnpkg'].includes(name);
            if (isManager && (NO_PROGRAM.includes(first) || !first)) return noProgram([name, first].filter(Boolean).join(' '));
            const starts = ['npx', 'pnpx', ...RUN_FILES].includes(name) || isManager && ['exec', 'dlx'].includes(first);
            return runtimeLaunch(words, context, starts ? fileIn(args, context) : '');
        }
        const { options, rest } = readOptions(args, VALUES);
        const has = (...names) => options.some(option => names.includes(option.name));
        const kept = options.filter(option => !isInspect(option)).flatMap(option => option.words);
        const [file] = rest;
        // Several files of tests, a piece of code and "tsx watch" are no single file: js-debug follows from the first process on.
        const isOther = has('--test', '--watch', '--watch-path', '-e', '--eval', '-p', '--print', '-pe', '--run') || name === 'tsx' && ['watch', 'repl'].includes(file);
        if (isOther) return runtimeLaunch([word, ...kept, ...rest], context, has('--watch') && !has('--test') || file === 'watch' ? fileIn(rest, context) : '');
        if (!file || file === '-') return noProgram(name);
        const program = pathFrom(context.dir, file);
        if (!program) return { reason: label('debugNotInWorkspace', 'The debugger starts programs of this workspace. “{{part}}” is none of them.', { part: file }), ways: ['edit', 'run'] };
        const given = rest.slice(1);
        // js-debug takes empty words out of args. A shell hands them on.
        if (given.includes('')) return { ...nodeShellLaunch([word, ...kept, fromFolder(context.dir, program), ...given].map(one => own(one).raw).join(' '), context), look: program };
        return { launch: { program, args: given, ...(kept.length ? { runtimeArgs: kept } : {}), ...runtimeOf(word, context.dir), ...common(context.folder) }, look: program };
    }

    function nodeShellLaunch(line, { folder }) { return { launch: { runtimeExecutable: '/bin/sh', runtimeArgs: ['-c', line], args: [], ...common(folder) }, look: '' }; }

    // The same programs as for a normal start: node for JavaScript, tsx for everything Node does not read by itself.
    const needsTsx = path => /\.(?:jsx|[cm]?tsx?)$/i.test(path);

    function nodeFileLaunch({ path, folder }) { return { launch: { program: path, args: [], ...(needsTsx(path) ? { runtimeExecutable: 'tsx' } : {}), ...common(folder) }, look: path }; }

    /* ---- Tests ---- */

    // What would end a test while somebody reads a value, or stands against LIMITS.
    const NOT_KEPT = {
        node: ['--test-timeout'],
        vitest: ['--testTimeout', '--hookTimeout', '--fileParallelism', '--no-file-parallelism', '--maxWorkers', '--minWorkers'],
        jest: ['--testTimeout', '--runInBand', '-i', '--maxWorkers', '-w']
    };
    const LIMITS = { node: [], vitest: ['run', '--no-file-parallelism', '--testTimeout=0', '--hookTimeout=0'], jest: ['--runInBand', '--testTimeout=3600000'] };
    const own = text => ({ text, raw: /^[\w./:=@%+,-]+$/.test(text) ? text : shellQuote(text) });

    function nodeTestLaunch({ id, parts, env, folder }) {
        const { before, prefix, start, early, options, files, places = [], pattern } = parts;
        const kept = list => list.filter(({ name }) => !NOT_KEPT[id].includes(name)).flatMap(({ words }) => words);
        const list = files.length ? files.map(file => own(file.startsWith('-') ? './' + file : file)) : places;
        const [program, ...inFront] = start;
        // Without a terminal Node writes a report for other programs. Here somebody reads it.
        const reports = [...early, ...options].some(({ name }) => name === '--test-reporter') ? [] : [own('--test-reporter=spec')];
        const words = id === 'node' ? [...kept(early), own('--test'), ...reports, ...kept(options), ...(pattern ? [own('--test-name-pattern=' + pattern)] : [])]
            : [...inFront, ...LIMITS[id].map(own), ...kept(options), ...(pattern ? [own('-t'), own(pattern)] : []), ...(id === 'jest' && files.length ? [own('--runTestsByPath')] : [])];
        const texts = some => some.map(({ text }) => text);
        // What has to run before the tests, or in front of them, only a shell can start.
        if (before.length || !env) return nodeShellLaunch([...before, [prefix, program.raw, ...[...words, ...list].map(({ raw }) => raw)].filter(Boolean).join(' ')].join(' && '), { folder });
        const more = { ...common(folder), ...(Object.keys(env).length ? { env } : {}) };
        if (id !== 'node' || !files.length) return { launch: { runtimeExecutable: executable(program.text, folder), runtimeArgs: texts([...words, ...list]), args: [], ...more } };
        return { launch: { program: `${folder}/${files[0]}`, args: files.slice(1), runtimeArgs: texts(words), ...runtimeOf(program.text, folder), ...more } };
    }

    return { nodeLaunch, nodeShellLaunch, nodeFileLaunch, nodeTestLaunch, isNodeWord, showsPages };
});
