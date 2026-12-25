/* What the debugger is told to start: for a start entry, a line or a file. Or why it cannot be debugged, and what helps.
     launchOfLine(line, context) -> { adapter, cwd, launch, notes, look } or { reason, ways, packages }
       context   { label, dir, folder, project, env, settings, libraries }. dir is the folder of the entry, folder that of its project,
                 both from /workspace on. project as project-model.js describes it, or null. settings from pytestSettings().
                 libraries: steps go into libraries too
       cwd       the folder of the debugger itself. notes: labels to be said when it starts. look: the file whose text can tell
                 what the program expects, '' when nobody knows it
       reason    a label { key, text, vars }. ways: 'edit' the entry, 'run' it normally, 'packages' to choose one of them, all of
                 the project when packages is null
     adapterOfFile(path, language) -> { adapter, isTest } or { reason, ways }    without its text, so it can be asked after every key
     launchOfFile({ path, language, text, mains }, context) -> as launchOfLine()
     finished(adapter, found, context) -> found with everything that all launches have in common
     startsAtBeginning({ adapter, launch, look }) -> { launch, stopAt }    the same start, but it stops at the beginning. null when
                                          nobody knows where that is: js-debug has to be told the file
     programHints(text, adapter) -> { reads, reloads }    whether the program seems to read its input, or to restart itself in a
                                          child where no breakpoint counts
   Only a line that the shell would not change is taken apart, see debug-shell-line.js. In a Node project any other line may stay
   with the shell, because js-debug follows from there into every Node process. Nothing here is ever guessed: what no debugger can
   take is a reason. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioDebugLaunchWords, root && root.CodeStudioDebugShellLine, root && root.CodeStudioCommandNeeds, root && root.CodeStudioDebugLaunchGo, root && root.CodeStudioDebugLaunchPython,
        root && root.CodeStudioDebugLaunchNode, root && root.CodeStudioRuns);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugLaunch = api;
})(typeof window !== 'undefined' ? window : null, (WORDS, LINE, NEEDS, GO, PYTHON, NODE, RUNS) => {
    'use strict';

    const { shellQuote } = RUNS;
    const { baseOf, fromFolder } = WORDS;
    const SCRIPTS_DEEP = 5;    // a script that starts a script …
    const label = (name, text, vars) => ({ key: 'codeStudio.' + name, text, ...(vars ? { vars } : {}) });
    const no = (reason, ways = ['run'], more = {}) => ({ reason, ways, ...more });

    // Programs that Code Studio can start and no debugger here understands.
    const LANGUAGES = {
        Rust: ['cargo', 'rustc'], C: ['gcc', 'cc', 'clang', 'tcc'], 'C++': ['g++', 'c++', 'clang++'], Java: ['java', 'javac', 'mvn', 'mvnw', 'gradle', 'gradlew'], '.NET': ['dotnet'], Ruby: ['ruby', 'bundle', 'rails', 'rake'],
        PHP: ['php', 'composer'], Deno: ['deno'], Swift: ['swift'], Zig: ['zig'], Dart: ['dart', 'flutter'], Elixir: ['elixir', 'mix'], Lua: ['lua'], Perl: ['perl'], R: ['Rscript']
    };
    const FILE_LANGUAGES = { rust: 'Rust', c: 'C', cpp: 'C++', java: 'Java', csharp: 'C#', ruby: 'Ruby', php: 'PHP', swift: 'Swift', kotlin: 'Kotlin', dart: 'Dart', lua: 'Lua', perl: 'Perl' };
    const CONTAINERS = ['docker', 'docker-compose', 'podman', 'podman-compose', 'nerdctl', 'kubectl'];
    const MAKE = ['make', 'gmake', 'nmake'];

    const noLanguage = language => no(label('debugNoLanguage', 'There is no debugger for {{language}} here.', { language }));
    const noMake = () => no(label('debugNoMake', 'Make targets cannot be debugged, because Code Studio does not know which program they start.'));
    const noWasBas = () => no(label('debugNoWasBas', 'WasBas programs cannot be debugged in Code Studio.'));

    // The reason that lies in the program itself, whatever stands around it. null when there is none.
    function reasonOfProgram(name) {
        if (MAKE.includes(name)) return noMake();
        if (CONTAINERS.includes(name)) return no(label('debugNoContainer', 'The debugger does not reach programs in other containers.'));
        if (name === 'bun' || name === 'bunx') return no(label('debugNoBun', 'Bun cannot be debugged here.'));
        if (/^wasbas(?:-dev)?$/.test(name)) return noWasBas();
        const language = Object.keys(LANGUAGES).find(one => LANGUAGES[one].includes(name));
        return language ? noLanguage(language) : null;
    }

    const isGo = word => baseOf(word) === 'go';
    const isPython = word => PYTHON.isPythonWord(word) || !!PYTHON.pythonProgram(baseOf(word)) || PYTHON.RUNNERS.includes(baseOf(word)) || /^(?:\.\/)?\.?venv\/bin\//.test(word);

    /* ---- What all have in common ---- */

    function finished(adapter, found, { label: name = '', dir, folder, env = {}, libraries = false }) {
        if (found.reason) return found;
        const launch = { request: 'launch', name, cwd: dir, args: [], ...found.launch };
        const all = { ...env, ...found.launch.env };
        if (Object.keys(all).length) launch.env = all;
        if (libraries && adapter === 'python') launch.justMyCode = false;
        if (libraries && adapter === 'node') {
            launch.skipFiles = launch.skipFiles.filter(pattern => !pattern.includes('node_modules'));
            delete launch.resolveSourceMapLocations;
        }
        return { adapter, cwd: folder, launch, notes: found.notes || [], look: found.look || '' };
    }

    /* ---- A line ---- */

    // "exec go run ." and "env NAME=x go run ." start the same program without them.
    function unwrapped(words, env) {
        const [first, second = ''] = words;
        if (first === 'exec' && !second.startsWith('-')) return unwrapped(words.slice(1), env);
        if (first !== 'env' && first !== 'cross-env' || second.startsWith('-')) return { words, env };
        const at = words.findIndex((word, index) => index > 0 && !/^[A-Za-z_]\w*=/.test(word));
        if (at < 0) return { words, env };
        const pairs = words.slice(1, at).map(word => [word.slice(0, word.indexOf('=')), word.slice(word.indexOf('=') + 1)]);
        return unwrapped(words.slice(at), { ...env, ...Object.fromEntries(pairs) });
    }

    // Behind "npm run dev" can stand a program of any language. line: the script with the words that npm puts behind it.
    function scriptOf(words, project) {
        const [manager] = words;
        if (!['npm', 'pnpm', 'yarn'].includes(manager) || !project) return null;
        const at = words.findIndex((word, index) => index > 0 && !word.startsWith('-') && word !== 'run' && word !== 'run-script');
        const script = (project.scripts || []).find(({ name }) => name === words[at]);
        if (!script) return null;
        const cut = words.indexOf('--', at);
        const own = cut >= 0 ? words.slice(cut + 1) : manager === 'npm' ? words.slice(at + 1).filter(word => !word.startsWith('-')) : words.slice(at + 1);
        return { ...script, line: [script.command, ...own.map(shellQuote)].join(' ') };
    }

    function shellReason({ no: why, part }) {
        if (why === 'lines') return label('debugShellLines', 'This entry has several lines. The debugger needs one simple command.');
        if (why === 'open') return label('debugShellOpen', 'A quotation mark in this line is not closed.');
        if (why === 'empty') return label('debugShellEmpty', 'This line starts no program.');
        return label('debugShellPart', 'This line uses “{{part}}”. The debugger needs a simple command.', { part });
    }

    const isNodeProject = project => !!project && project.kinds.includes('node');

    // The last program that anybody knows says what the line is about: "npm run build && go run ." is a Go program.
    function longLine(line, read, context) {
        const names = NEEDS.programsOf(line);
        const last = [...names].reverse().find(word => NODE.isNodeWord(word) || isGo(word) || isPython(word) || reasonOfProgram(baseOf(word)));
        const why = last && !NODE.isNodeWord(last) ? reasonOfProgram(baseOf(last)) : null;
        if (why) return why;
        if (read.no !== 'open' && (last ? NODE.isNodeWord(last) : isNodeProject(context.project))) return withPages(finished('node', NODE.nodeShellLaunch(line, context), context), line, context);
        return no(shellReason(read), ['edit', 'run']);
    }

    function withPages(found, line, { project }) {
        const script = scriptOf(line.trim().split(/\s+/), project);
        if (!found.launch || !NODE.showsPages(line + (script ? ' ' + script.command : ''))) return found;
        return { ...found, notes: [...found.notes, label('debugNotBrowser', 'It stops in the Node part, not in the browser.')] };
    }

    // What npm runs in front of a script, it does not run for the debugger.
    function withoutPre(found, { name }, { project }) {
        const pre = (project.scripts || []).find(script => script.name === 'pre' + name);
        if (!found.launch || !pre) return found;
        return { ...found, notes: [...found.notes, label('debugNoPre', 'The script “{{name}}” does not run first when debugging.', { name: pre.name })] };
    }

    function launchOfLine(line, context, depth = 0) {
        const read = LINE.readShellLine(line);
        if (read.no === 'empty') return no(shellReason(read), ['edit']);
        if (read.no) return longLine(line, read, context);
        const { words, env } = unwrapped(read.words, { ...context.env, ...read.env });
        if (!words.length) return no(shellReason({ no: 'empty' }), ['edit']);
        const all = { ...context, env };
        const [word] = words;
        const name = baseOf(word);
        const why = reasonOfProgram(name);
        if (why) return why;
        const { project } = context;
        if (isGo(word)) return finished('go', GO.goLaunch(words, { ...all, module: project ? project.module : '' }), all);
        const environment = project ? project.environment : '';
        if (isPython(word) || project && project.python && project.python.scripts.some(script => script.name === word)) return finished('python', PYTHON.pythonLaunch(words, { ...all, environment }), all);
        if (NODE.isNodeWord(word)) {
            const script = depth < SCRIPTS_DEEP ? scriptOf(words, project) : null;
            const inside = script && launchOfLine(script.line, { ...all, dir: context.folder }, depth + 1);
            const other = script && NEEDS.programsOf(script.command).pop();
            // js-debug would find no Node program behind it.
            if (inside && (inside.launch && inside.adapter !== 'node' || inside.reason && other && !NODE.isNodeWord(other))) return withoutPre(inside, script, context);
            const found = finished('node', NODE.nodeLaunch(words, all), all);
            return withPages(inside && inside.look ? { ...found, look: inside.look } : found, line, context);
        }
        // Some program of the project or the computer. Whether Node is behind it only js-debug finds out.
        if (isNodeProject(project)) return withPages(finished('node', NODE.nodeShellLaunch(line, context), context), line, context);
        return no(label('debugUnknownProgram', 'The debugger does not know “{{part}}”. It starts programs of Go, Python and Node.', { part: name }), ['edit', 'run']);
    }

    /* ---- A file ---- */

    const ADAPTERS = { go: 'go', python: 'python', javascript: 'node', typescript: 'node' };

    function adapterOfFile(path, language) {
        if (Object.hasOwn(ADAPTERS, language)) return { adapter: ADAPTERS[language], isTest: path.endsWith('_test.go') };
        if (language === 'wasbas') return noWasBas();
        if (Object.hasOwn(FILE_LANGUAGES, language)) return noLanguage(FILE_LANGUAGES[language]);
        return no(label('debugNoDebugger', 'There is no debugger for this file'), []);
    }

    function launchOfFile({ path, language, text, mains }, context) {
        const { adapter, reason, ways } = adapterOfFile(path, language);
        if (reason) return { reason, ways };
        const { environment = '', module = '' } = context.project || {};
        const found = adapter === 'go' ? GO.goFileLaunch({ path, text, mains, folder: context.folder, module }) : adapter === 'python' ? PYTHON.pythonFileLaunch({ path, folder: context.folder, environment }) : NODE.nodeFileLaunch({ path, folder: context.folder });
        return finished(adapter, found, { ...context, dir: context.folder });
    }

    /* ---- Before it starts ---- */

    function startsAtBeginning({ adapter, launch, look = '' }) {
        if (adapter === 'go') return { launch, stopAt: { name: 'main.main' } };
        if (adapter !== 'node' || launch.program) return { launch: { ...launch, stopOnEntry: true }, stopAt: null };
        return look ? { launch: { ...launch, stopOnEntry: fromFolder(launch.cwd, look) }, stopAt: null } : null;
    }

    const READS = { go: /\bos\.Stdin\b|\bfmt\.Scan(?:f|ln)?\(/, python: /(?:^|[^\w.])input\(|\bsys\.stdin\b/m, node: /\bprocess\.stdin\b/ };
    const RELOADS = { python: /\.run\([^)]{0,400}\b(?:debug|reload|use_reloader)\s*=\s*True\b/ };

    // Remarks are left out, as far as a line alone can tell.
    function programHints(text, adapter) {
        const code = String(text || '').slice(0, 400000).replace(adapter === 'python' ? /(?:^|[ \t])#.*$/gm : /(?:^|[ \t])\/\/.*$/gm, '');
        const reloads = Object.hasOwn(RELOADS, adapter) && RELOADS[adapter].test(code) && !/\buse_reloader\s*=\s*False\b/.test(code);
        return { reads: Object.hasOwn(READS, adapter) && READS[adapter].test(code), reloads };
    }

    return { launchOfLine, adapterOfFile, launchOfFile, finished, startsAtBeginning, programHints };
});
