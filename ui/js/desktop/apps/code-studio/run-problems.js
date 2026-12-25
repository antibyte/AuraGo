    // The places a failed run has printed, in the list of problems and in the text. Only of a run that is over and has failed:
    // a server that goes on writes places into its log that are no problem. The tests bring their own (tests-run.js).
    //   runOutputIsComplete(id)   everything the run has written is on its screen now
    //   outputProblems(text, source, base)     the problems a program has printed. base: the folder it ran in, from the workspace on
    //   withProjectFiles(fn)      fn() once the list of files is there, which says what of it is a file of the project
    // They have the source "Start: <name>" and go with the next start of the entry, or when the run leaves the list.

    const RUN_CRASH = window.CodeStudioRunCrash;
    const RUN_PROBLEM_LINES = 4000;    // from the end: what made it fail stands there
    const RUN_PROBLEM_MAX = 200;
    const RUN_PROBLEM_BASE = '/~run~'; // stands in front of names that were printed without a folder
    const RUN_FOREIGN_CODE = /(?:^|\/)(?:node_modules|site-packages|dist-packages|\.venv|venv)\//;

    // The runs whose problems are in the list, with their source.
    function runProblemSources() { return state.runProblems || (state.runProblems = new Map()); }

    function runOutputIsComplete(id) {
        const run = findRun(id);
        if (!run || ['test', 'clone'].includes(run.kind) || !Number.isInteger(run.exit_code) || viewOfRun(run).state !== 'failed') return;
        if (studioRuns().find(other => (run.entry ? RUNS.sameEntry(other, run.entry) : other.id === id)) !== run) return; // An older one says nothing about now.
        const instance = state;
        withProjectFiles(() => {
            if (!isLiveInstance(instance) || !findRun(id)) return; // started again meanwhile
            const source = tr('codeStudio.runProblemSource', 'Start: {{name}}', { name: runName(run) });
            const found = outputProblems(runOutput(id), source, codeStudioDesktopPath(run.cwd));
            dropRunProblems(source);
            if (!found.length) return;
            runProblemSources().set(source, id);
            setProblems([...state.problems, ...found]);
        });
    }

    function outputProblems(output, source, base) {
        const { crashes, rest } = RUN_CRASH.crashesIn(output.split('\n').slice(-RUN_PROBLEM_LINES).join('\n'));
        const found = [
            ...crashes.map(({ message, places }) => {
                const at = places.map(place => ({ ...place, file: runProblemFile(place, base) })).find(place => place.file);
                return at && { file: at.file, line: at.line, column: at.column, severity: 'error', message, source };
            }),
            ...parseDiagnosticOutput(rest, source, RUN_PROBLEM_BASE).map(problem => {
                const file = problem.file && runProblemFile({ path: problem.file.startsWith(RUN_PROBLEM_BASE + '/') ? problem.file.slice(RUN_PROBLEM_BASE.length + 1) : problem.file, line: problem.line }, base);
                return file && { ...problem, file };
            })
        ].filter(Boolean);
        const known = new Set();
        return found.filter(({ file, line, column, message }) => {
            const key = JSON.stringify([file, line, column, message]);
            return !known.has(key) && known.add(key);
        }).slice(0, RUN_PROBLEM_MAX);
    }

    function withProjectFiles(fn) {
        const instance = state;
        if (projectFiles().length) fn();
        else runAsyncStep(instance, () => refreshProjectIndex()).then(() => runWithInstance(instance, fn), () => {});
    }

    // The file a printed name means, as the list of problems names it; '' for one outside or of somebody else.
    function runProblemFile({ path, line }, base) {
        const [file] = RUN_FOREIGN_CODE.test(path) ? [] : terminalFiles({ path, line }, base);
        return file && !/\s/.test(file.replace(path, '')) ? desktopToCodeStudioPath(file) : '';
    }

    function dropRunProblems(source) {
        runProblemSources().delete(source);
        if (state.problems.some(problem => problem.source === source)) setProblems(state.problems.filter(problem => problem.source !== source));
    }

    on('run-start', ({ run }) => {
        if (!run || !run.entry) return;
        runProblemSources().forEach((id, source) => {
            const before = findRun(id);
            if (!before || RUNS.sameEntry(before, run.entry)) dropRunProblems(source);
        });
    });
    on('runs', () => runProblemSources().forEach((id, source) => { if (!findRun(id)) dropRunProblems(source); }));
    on('workspace', () => runProblemSources().clear());
