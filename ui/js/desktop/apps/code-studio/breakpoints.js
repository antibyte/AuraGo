    // Breakpoints in the text and what the debugger gets of them. Package D2. So far only what is in the store reaches the
    // debugger, on the lines that are stored; nothing sets a breakpoint yet.
    //   breakpointsOf(path) -> [breakpoint]      see debug-store-model.js
    //   toggleBreakpoint(path, line)             sets one or takes it away
    //   runToLine(path, line)                    goes on and stops there once
    //   adapterBreakpoints(adapter) -> { files: [{ path, breakpoints }], functions, exceptions }     for debug-program.js: all
    //                                            that are on and fit the language, in the form of dap-breakpoints.js
    //   debugLineOnScreen(path, line) -> line    where a line of the program that is debugged stands in the text of the screen,
    //                                            and
    //   debugLineAtStart(path, line) -> line     the way back. 0 when nobody can know it. So far both are the same line

    const BREAKPOINT_FILES = { go: /\.go$/i, python: /\.pyw?$/i, node: /\.(?:[cm]?[jt]s|[jt]sx|vue|svelte|astro)$/i };

    function breakpointsOf(path) { return debugStore().files[path] || []; }

    function toggleBreakpoint() { sayNotAvailable(); }

    function runToLine() { sayNotAvailable(); }

    function debugLineOnScreen(_path, line) { return line; }

    function debugLineAtStart(_path, line) { return line; }

    function adapterBreakpoints(adapter) {
        const { files, functions, exceptions, muted } = debugStore();
        const wanted = items => (muted ? [] : items.filter(item => item.enabled));
        const lines = Object.entries(files).filter(([path]) => BREAKPOINT_FILES[adapter].test(path)).map(([path, items]) => ({
            path, breakpoints: wanted(items).map(({ id, line, condition, hit, log }) => ({ id, line, condition, hitCondition: hit, logMessage: log }))
        }));
        return {
            files: lines, functions: wanted(functions).map(({ id, name, condition, hit }) => ({ id, name, condition, hitCondition: hit })), exceptions: exceptions[adapter] || null
        };
    }

    const inCodeEditor = place => place.editor && !place.typing && isSourceTab(activeTab());

    registerStudioCommands('debug', [
        ['breakpoint-toggle', () => tr('codeStudio.breakpointToggle', 'Set or remove a breakpoint'), {
            icon: 'breakpoint', shortcut: 'F9', needsFile: true, takesKey: place => inCodeEditor(place), why: notAvailable, when: () => false, run: () => toggleBreakpoint(activeTab().path, codeStudioCursor().line)
        }],
        ['breakpoint-edit', () => tr('codeStudio.breakpointEdit', 'Edit the breakpoint…'), {
            icon: 'breakpoint-condition', shortcut: 'Shift+F9', needsFile: true, takesKey: place => inCodeEditor(place), why: notAvailable, when: () => false,
            run: () => editBreakpoint(activeTab().path, codeStudioCursor().line, 'condition')
        }],
        ['debug-cursor', () => tr('codeStudio.debugToCursor', 'Run to the cursor'), {
            icon: 'run-to-cursor', shortcut: 'Ctrl+F10', needsFile: true, takesKey: () => debugHasKeys(), why: () => debugWaitText() || notAvailable(), when: () => false, run: () => runToLine(activeTab().path, codeStudioCursor().line)
        }]
    ]);
