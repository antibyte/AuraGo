/* What Delve is told to start for "go run …", "go test …", a Go file and the tests of a package.
     goLaunch(words, { dir, folder, module }) -> { launch, look } or { reason, ways, packages }
       words    the command from "go" on. dir: the folder it is executed in, folder: that of the project, both from /workspace on
       look     the file that can tell whether the program reads its input
     goFileLaunch({ path, text, mains, folder, module }) -> the same for a file that is open. mains: how many files of its folder
              have a main. module: '' when no go.mod is above it
     goTestLaunch({ folder, pattern }) -> { launch } for the tests of the package in this folder, all of them without a pattern
     isGoProgram(text), isBuiltAlone(text)     of the text of a file: package main; only somebody who names the file builds it
   Delve builds the program itself, without optimization. What would take the names and lines out of it again is left away: -s and
   -w for the linker, -trimpath, -gcflags. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioDebugLaunchWords);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugLaunchGo = api;
})(typeof window !== 'undefined' ? window : null, WORDS => {
    'use strict';

    const { pathFrom, readOptions } = WORDS;
    const label = (name, text, vars) => ({ key: 'codeStudio.' + name, text, ...(vars ? { vars } : {}) });
    const COMMON = { outputMode: 'remote', hideSystemGoroutines: true };

    const BUILD_VALUES = ['C', 'p', 'asmflags', 'buildmode', 'compiler', 'covermode', 'coverpkg', 'exec', 'gccgoflags', 'gcflags', 'installsuffix', 'ldflags', 'mod', 'modfile', 'overlay', 'pgo', 'pkgdir', 'tags', 'toolexec'];
    const BUILD_PLAIN = ['a', 'asan', 'buildvcs', 'cover', 'json', 'linkshared', 'modcacherw', 'msan', 'n', 'race', 'trimpath', 'v', 'work', 'x'];
    const TEST_VALUES = ['bench', 'benchtime', 'blockprofile', 'blockprofilerate', 'count', 'coverprofile', 'cpu', 'cpuprofile', 'fuzz', 'fuzztime', 'fuzzminimizetime', 'list', 'memprofile', 'memprofilerate', 'mutexprofile',
        'mutexprofilefraction', 'o', 'outputdir', 'parallel', 'run', 'shuffle', 'skip', 'timeout', 'trace', 'vet'];
    // They only say what the build prints, or they stand against the debugger.
    const NOT_FOR_DELVE = ['C', 'cover', 'covermode', 'coverpkg', 'gcflags', 'json', 'trimpath', 'v', 'work', 'x'];
    // Another program would start the one that is to be debugged, or nothing would be built.
    const REFUSED = ['exec', 'toolexec', 'n'];
    // What the program of the tests understands itself. A time limit would end it while somebody reads a value.
    const FOR_TESTS = ['bench', 'benchmem', 'benchtime', 'count', 'cpu', 'failfast', 'fullpath', 'list', 'parallel', 'run', 'short', 'shuffle', 'skip'];

    const no = (reason, ways = ['edit', 'run'], more = {}) => ({ reason, ways, ...more });
    const noPart = part => no(label('debugShellPart', 'This line uses “{{part}}”. The debugger needs a simple command.', { part }));
    const noCommand = part => no(label('debugNoProgramIn', '“{{part}}” starts no program that could be debugged.', { part }));

    // -X main.version=1.2 stays, -s and -w do not. The value can have quotes of its own.
    function linkerFlags(value) {
        const flags = value.match(/(?:'[^']*'|"[^"]*"|[^\s'"])+/g) || [];
        return flags.filter(flag => !/^--?[sw](?:=(?:true|1))?$/.test(flag)).join(' ');
    }

    // -tags, --tags and -tags=x are the same flag.
    function readFlags(words, values) {
        const spelled = values.flatMap(name => ['-' + name, '--' + name]);
        const { options, rest } = readOptions(words, spelled);
        return { flags: options.map(({ name, value, words: own }) => ({ name: name.replace(/^--?/, ''), value, hasValue: own.length > 1 || own[0].includes('=') })), rest };
    }

    function buildFlags(flags) {
        return flags.filter(({ name }) => !NOT_FOR_DELVE.includes(name)).map(({ name, value, hasValue }) => {
            const wanted = name === 'ldflags' ? linkerFlags(value) : value;
            return name === 'ldflags' && !wanted ? '' : `-${name}${hasValue ? '=' + wanted : ''}`;
        }).filter(Boolean);
    }

    const withFlags = flags => (flags.length ? { buildFlags: flags } : {});

    // The folder of a package: ./cmd/orbit, or its whole name below that of the module.
    function packageFolder(word, dir, { folder, module }) {
        if (/^(?:\.{1,2}(?:\/|$)|\/)/.test(word)) return pathFrom(dir, word);
        if (module && (word === module || word.startsWith(module + '/'))) return pathFrom(folder, '.' + word.slice(module.length));
        return '';
    }

    function goLaunch(all, context) {
        // Behind -args everything belongs to the program of the tests.
        const cut = all[1] === 'run' ? -1 : all.findIndex(word => /^--?args$/.test(word));
        const [words, own] = cut < 0 ? [all, []] : [all.slice(0, cut), all.slice(cut + 1)];
        // "go -C folder run ." and "go run -C folder ." go there first.
        const front = readFlags(words.slice(1), ['C']);
        const [command = ''] = front.rest;
        if (command !== 'run' && command !== 'test') return noCommand(`go ${command}`.trim());
        const values = command === 'test' ? [...BUILD_VALUES, ...TEST_VALUES] : BUILD_VALUES;
        const read = readFlags(front.rest.slice(1), values);
        const flags = [...front.flags, ...read.flags];
        const goes = flags.find(({ name }) => name === 'C');
        const base = goes ? pathFrom(context.dir, goes.value) : context.dir;
        const refused = flags.find(({ name }) => REFUSED.includes(name));
        if (refused) return noPart('-' + refused.name);
        if (!base) return noOutside(goes.value);
        return command === 'test' ? testLine(read.rest, flags, own, base, context) : runLine(read.rest, flags, base, context);
    }

    const noOutside = part => no(label('debugNotInWorkspace', 'The debugger starts programs of this workspace. “{{part}}” is none of them.', { part }));

    function runLine(rest, flags, base, context) {
        const count = rest.findIndex(word => !word.endsWith('.go'));
        const files = rest.slice(0, count < 0 ? rest.length : count);
        const [word = ''] = rest;
        if (!word) return noCommand('go run');
        if (word.includes('...')) return noPart('...');
        const paths = files.map(file => pathFrom(base, file));
        const program = !files.length ? packageFolder(word, base, context) : files.length === 1 ? paths[0] : paths.every(Boolean) ? paths[0].slice(0, paths[0].lastIndexOf('/')) : '';
        if (!program) return noOutside(word);
        return {
            launch: { mode: 'debug', program, cwd: base, ...COMMON, ...withFlags(buildFlags(flags)), args: rest.slice(files.length || 1) },
            look: files.length ? paths[0] : program + '/main.go'
        };
    }

    // go test [flags] [packages] [flags] [-args …]
    function testLine(rest, early, own, base, context) {
        const split = rest.findIndex(word => word.startsWith('-'));
        const packages = split < 0 ? rest : rest.slice(0, split);
        const late = readFlags(split < 0 ? [] : rest.slice(split), [...BUILD_VALUES, ...TEST_VALUES]);
        const flags = [...early, ...late.flags];
        const [word = '.'] = packages;
        const refused = flags.find(({ name }) => REFUSED.includes(name) || name === 'c');
        if (refused) return noPart('-' + refused.name);
        if (packages.length > 1 || word.includes('...')) {
            const named = packages.map(one => (one.includes('...') ? '' : packageFolder(one, base, context)));
            return no(label('debugWhichPackage', 'The debugger runs the tests of one package. Which one?'), ['packages', 'edit', 'run'], { packages: named.every(Boolean) ? named : null });
        }
        const program = packageFolder(word, base, context);
        if (!program) return noOutside(word);
        const isBuild = ({ name }) => BUILD_VALUES.includes(name) || BUILD_PLAIN.includes(name);
        const written = ({ name, value, hasValue }) => name + (hasValue ? '=' + value : '');
        const args = flags.filter(flag => !isBuild(flag) && (FOR_TESTS.includes(flag.name) || !TEST_VALUES.includes(flag.name))).map(flag => (FOR_TESTS.includes(flag.name) ? '-test.' : '-') + written(flag));
        return { launch: { mode: 'test', program, cwd: program, ...COMMON, ...withFlags(buildFlags(flags.filter(isBuild))), args: ['-test.v', ...args, ...late.rest, ...own] } };
    }

    /* ---- A file ---- */

    // The first of these words counts, a text further below could hold it as well.
    const isGoProgram = text => (/^\uFEFF?package[ \t]+([\p{L}\p{N}_]+)/mu.exec(text.replace(/\/\*[^]*?\*\//g, '')) || [])[1] === 'main';

    // Whether "//go:build …" keeps the file out of its package, as "ignore" does for helpers that are started one by one. For which
    // processor is not known here, so every name of one fits.
    function isBuiltAlone(text) {
        const head = text.slice(0, Math.max(0, text.search(/^package\b/m)));
        const line = /^\/\/go:build[ \t]+(.+)$/m.exec(head);
        if (!line) return false;
        const tokens = line[1].match(/&&|\|\||[!()]|[^\s!()&|]+/g) || [];
        if (tokens.length > 200) return false;
        const fits = tag => /^(?:linux|unix|gc|cgo|amd64|arm64|go1(?:\.\d+)*)$/.test(tag);
        let at = 0;
        const one = () => {
            const token = tokens[at];
            at += 1;
            if (token === '!') return !one();
            if (token !== '(') return token !== undefined && fits(token);
            const inside = any();
            at += 1;
            return inside;
        };
        const all = () => {
            let value = one();
            while (tokens[at] === '&&') {
                at += 1;
                value = one() && value;
            }
            return value;
        };
        function any() {
            let value = all();
            while (tokens[at] === '||') {
                at += 1;
                value = all() || value;
            }
            return value;
        }
        return !any();
    }

    // Go builds no package without a module, and none whose folder has a name with a space or an umlaut. It builds a file there.
    const isPackage = (inside, module) => !!module && /^[\w./~+-]*$/.test(inside);

    function goFileLaunch({ path, text, mains = 0, folder = '', module = '' }) {
        if (!isGoProgram(text)) return no(label('debugNoGoProgram', 'This Go file does not belong to a program of its own (package main).'), []);
        const own = path.slice(0, path.lastIndexOf('/'));
        const alone = isBuiltAlone(text) || mains > 1 || !isPackage(own.slice(folder.length), module);
        return { launch: { mode: 'debug', program: alone ? path : own, ...COMMON, args: [] }, look: path };
    }

    function goTestLaunch({ folder, pattern = '' }) {
        return { launch: { mode: 'test', program: folder, cwd: folder, ...COMMON, args: ['-test.v', ...(pattern ? ['-test.run', pattern] : [])] } };
    }

    return { goLaunch, goFileLaunch, goTestLaunch, isGoProgram, isBuiltAlone };
});
