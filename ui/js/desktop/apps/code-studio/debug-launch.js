/* What the debugger is told to start. Package D1. So far a single file in the form that the recordings have proven.
     adapterOfFile(path, language) -> { adapter } or { reason }       without its text, so it can be asked after every key
     launchOfFile({ path, language, text, folder }) -> { adapter, cwd, launch } or { reason }
       path, folder   of the file and of its project, both from /workspace on. reason: a label { key, text }
   Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugLaunch = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const label = (name, text) => ({ key: 'codeStudio.' + name, text });
    const NODE = { console: 'internalConsole', outputCapture: 'std', sourceMaps: true, skipFiles: ['<node_internals>/**', '**/node_modules/**'] };

    const ADAPTERS = { go: 'go', python: 'python', javascript: 'node', typescript: 'node' };
    const noProgram = () => ({ reason: label('debugNoGoProgram', 'This Go file does not belong to a program of its own (package main).') });

    function adapterOfFile(path, language) {
        if (!Object.hasOwn(ADAPTERS, language)) return { reason: label('debugNoDebugger', 'There is no debugger for this file') };
        return path.endsWith('_test.go') ? noProgram() : { adapter: ADAPTERS[language] };
    }

    function launchOfFile({ path, language, text, folder }) {
        const { adapter, reason } = adapterOfFile(path, language);
        if (reason) return { reason };
        const common = { request: 'launch', name: path.split('/').pop(), cwd: folder, args: [] };
        const start = launch => ({ adapter, cwd: folder, launch: { ...common, ...launch } });
        if (adapter === 'python') return start({ program: path, console: 'internalConsole', redirectOutput: true, subProcess: false });
        if (adapter === 'node') return start({ ...NODE, program: path, __workspaceFolder: folder, ...(language === 'typescript' ? { runtimeExecutable: 'tsx' } : {}) });
        if (!/^package main\b/m.test(text)) return noProgram();
        return start({ mode: 'debug', program: path.slice(0, path.lastIndexOf('/')), outputMode: 'remote', hideSystemGoroutines: true });
    }

    return { adapterOfFile, launchOfFile };
});
