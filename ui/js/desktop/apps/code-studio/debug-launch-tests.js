/* What the debugger is told to start for tests. The parts come from testParts() of test-runners.js, so the debugger starts the
   very tests that a normal run of them would.
     launchOfTests(found, context) -> { adapter, cwd, launch, notes, look } or { reason, ways, packages }
       found     what testParts() says, not null. context as for launchOfLine() in debug-launch.js, dir is the folder of the project
     testsStopAt(runnerId, test, folder) -> stopAt for startDebugProgram(): the beginning of this test
   Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioDebugLaunch, root && root.CodeStudioDebugShellLine, root && root.CodeStudioDebugLaunchGo, root && root.CodeStudioDebugLaunchPython, root && root.CodeStudioDebugLaunchNode);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugLaunchTests = api;
})(typeof window !== 'undefined' ? window : null, (LAUNCH, LINE, GO, PYTHON, NODE) => {
    'use strict';

    const label = (name, text, vars) => ({ key: 'codeStudio.' + name, text, ...(vars ? { vars } : {}) });
    const no = (reason, ways = ['run'], more = {}) => ({ reason, ways, ...more });

    // What the script "test" writes in front of its tool: variables, and c8 or nyc, which count lines and are no use here. null for
    // everything else, a shell has to do that.
    function prefixEnv(prefix) {
        if (!prefix) return {};
        const read = LINE.readShellLine(prefix + ' x');
        if (read.no) return null;
        const words = read.words.slice(0, -1);
        const env = { ...read.env };
        const [first] = words;
        if (first === 'cross-env' || first === 'env') {
            words.shift();
            for (let pair; words.length && (pair = /^([A-Za-z_]\w*)=([^]*)$/.exec(words[0])); words.shift()) env[pair[1]] = pair[2];
        }
        while (['c8', 'nyc'].includes(words[0])) words.shift();
        return words.length ? null : env;
    }

    // A word without the shell, null when that would make something else of it: "test/*.js" are many.
    function plainWord(raw) {
        const read = LINE.readShellLine('x ' + raw);
        return !read.no && read.words.length === 2 ? read.words[1] : null;
    }

    function nodeTests(id, part, { folder }) {
        const words = [...part.start, ...[...part.early, ...part.options].flatMap(option => option.words)];
        const places = (part.places || []).map(raw => ({ raw, text: plainWord(raw) }));
        const isPlain = words.every(({ raw, text }) => plainWord(raw) === text) && (part.files.length > 0 || places.every(({ text }) => text !== null));
        return NODE.nodeTestLaunch({ id, parts: { ...part, places }, env: isPlain ? prefixEnv(part.prefix) : null, folder });
    }

    const inFolder = (folder, place) => (place ? `${folder}/${place}` : folder);

    function launchOfTests({ runner, line, parts }, context) {
        // A tool without single tests is started by its command, as in the view of the tests.
        if (line) return LAUNCH.launchOfLine(line, context);
        const { folder, environment, settings } = context;
        if (runner === 'rust') return LAUNCH.launchOfLine('cargo test', context);
        if (runner === 'go') {
            if (parts.length !== 1) return no(label('debugWhichPackage', 'The debugger runs the tests of one package. Which one?'), ['packages'], { packages: parts.length ? parts.map(({ place }) => inFolder(folder, place)) : null });
            return LAUNCH.finished('go', GO.goTestLaunch({ folder: inFolder(folder, parts[0].place), pattern: parts[0].pattern }), context);
        }
        if (parts.length > 1) return no(label('debugOneTestFile', 'The debugger runs the tests of one file at a time.'), []);
        if (runner === 'pytest' || runner === 'unittest') {
            const { tests } = parts[0] || { tests: [] };
            return LAUNCH.finished('python', PYTHON.pythonTestLaunch({ id: runner, tests, folder, environment, settings }), context);
        }
        return LAUNCH.finished('node', nodeTests(runner, parts[0], context), context);
    }

    // A line of Python with "def" counts when the file is loaded, the name when the test begins. In JavaScript the first line
    // only announces the test.
    function testsStopAt(id, { name, path = [], file, line, group = false }, folder) {
        // The case of a test, [1-2], runs the function around it.
        const called = name.startsWith('[') && path.length ? path[path.length - 1] : name;
        if ((id === 'pytest' || id === 'unittest') && !group && /^[\p{L}_][\p{L}\p{N}_]*$/u.test(called)) return { name: called };
        return { path: `${folder}/${file}`, line: ['node', 'vitest', 'jest'].includes(id) ? line + 1 : line };
    }

    return { launchOfTests, testsStopAt };
});
