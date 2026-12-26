    // What the Go compiler says when it builds a program for the debugger, in the list of problems and in the text. The same words as
    // those of a run, see run-problems.js.
    //   openDebugProblem(program) -> bool     goes to the first one; false when none of them names a file of the workspace
    // They have the source "Debug: <name>" and go with the next start of the same program.

    function debugProblemSource(label) { return tr('codeStudio.debugNamed', 'Debug: {{name}}', { name: label }); }

    // source -> key of the program
    function debugProblems() { return state.debugProblems || (state.debugProblems = new Map()); }

    function dropDebugProblems(source) {
        debugProblems().delete(source);
        if (state.problems.some(problem => problem.source === source)) setProblems(state.problems.filter(problem => problem.source !== source));
    }

    on('debug-state', ({ program, change }) => {
        if (!program || !program.entryKey) return;
        if (change === 'state') debugProblems().forEach((key, source) => { if (key === program.entryKey) dropDebugProblems(source); });
        if (change !== 'end' || !program.end || program.end.code !== 'build_failed') return;
        const instance = state;
        const { output, detail } = program.end;
        const source = debugProblemSource(program.label);
        const take = () => {
            if (!isLiveInstance(instance) || shownDebugProgram() !== program) return; // something else was started meanwhile
            const found = outputProblems(output || detail, source, codeStudioDesktopPath(program.cwd));
            dropDebugProblems(source);
            if (!found.length) return;
            debugProblems().set(source, program.entryKey);
            setProblems([...state.problems, ...found]);
        };
        withProjectFiles(take);
    });
    on('workspace', () => debugProblems().clear());

    function openDebugProblem({ label }) {
        const first = state.problems.find(problem => problem.source === debugProblemSource(label));
        if (!first) return false;
        openFilePreview(first.file, () => jumpToLine(first.line, first.column || 1));
        return true;
    }
