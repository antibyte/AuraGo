/* What differs between the three debuggers: Delve ('go'), debugpy ('python') and js-debug ('node'). All of it is taken from
   the recordings in ui/testdata/code-studio-debug, whose README has the reasons.
     adapterInfo(adapter) -> { name, tool, builds, children, pages, firstThread, slowAfter, snapshots } or null. snapshots: a
                                                scope keeps the values of the moment of the stop, whatever is set afterwards
     helloArguments(adapter)                    the arguments of `initialize`
     launchArguments(adapter, launch, id)       those of `launch`, null for anything but the start of a program. id is that of
                                                the session: the program that Delve builds is named after it
     canDo(adapter, capabilities)               { conditions, counts, logs, functions, setVariable, completions, jump,
                                                exceptionInfo }. Without capabilities what the adapter could do when it was recorded
     exceptionChoices(adapter, capabilities)    [{ filter, label, on, fixed }]; fixed cannot be switched off
     exceptionFilters(adapter, chosen, capabilities) -> [filter] for `setExceptionBreakpoints`
     endSaidBy(adapter, output)                 what the body of an output event says about the end: { exitCode, crashed }, or null
     isChatter(adapter, output)                 a line of the debugger about itself that helps nobody
     saidText(adapter, output)                  its text without what the adapter puts before that of a log point
     conditionSaidBy(adapter, output)           what it says about a condition that cannot be evaluated: { condition, text, isBroken },
                                                or null. condition: '' when it is not named. isBroken: it is no expression at all
     failedCondition(adapter, stop)             the same for a stop that is only because of that: the words, or ''
     isPackageManager(name)                     a process of js-debug that only starts the program behind it
     tidyValue(adapter, { value, type })        both without what they repeat. The original is never changed anywhere
     workspaceFileOf(source)                    the path of a file of the workspace, or ''. Only this function may decide that
     ownFrame(frames)                           index of the first frame in a file of the workspace that is no library, or -1
   Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDAPAdapters = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const label = (name, text) => ({ key: 'codeStudio.' + name, text });

    const ADAPTERS = {
        go: {
            // slowAfter: how long the start may take before the page says that it is unusual. 0 for Delve, which builds first,
            // and for js-debug, of which every process has to be waited for.
            info: { name: 'Delve', tool: 'dlv', builds: true, children: false, pages: true, firstThread: 1, slowAfter: 0, snapshots: false },
            can: {
                supportsConditionalBreakpoints: true, supportsHitConditionalBreakpoints: true, supportsLogPoints: true, supportsFunctionBreakpoints: true,
                supportsSetVariable: true, supportsExceptionInfoRequest: true
            },
            // Without these two a panic ends the program without a stop.
            exceptions: [
                { filter: 'unrecovered-panic', label: label('debugStopPanic', 'At a panic'), on: true, fixed: true },
                { filter: 'runtime-fatal-throw', label: label('debugStopFatal', 'At a fatal error of the runtime'), on: true, fixed: true }
            ]
        },
        python: {
            info: { name: 'debugpy', tool: 'debugpy', builds: false, children: false, pages: false, firstThread: 1, slowAfter: 20000, snapshots: false },
            can: {
                supportsConditionalBreakpoints: true, supportsHitConditionalBreakpoints: true, supportsLogPoints: true, supportsFunctionBreakpoints: true,
                supportsSetVariable: true, supportsExceptionInfoRequest: true, supportsCompletionsRequest: true, supportsGotoTargetsRequest: true
            },
            exceptions: [
                { filter: 'raised', label: label('debugStopEvery', 'At every error'), on: false, fixed: false },
                { filter: 'uncaught', label: label('debugStopUnhandled', 'At errors that nothing handles'), on: true, fixed: false },
                { filter: 'userUnhandled', label: label('debugStopLeaving', 'At errors that leave your code'), on: false, fixed: false }
            ]
        },
        node: {
            info: { name: 'js-debug', tool: 'js_debug', builds: false, children: true, pages: true, firstThread: 0, slowAfter: 0, snapshots: true },
            can: {
                supportsConditionalBreakpoints: true, supportsHitConditionalBreakpoints: true, supportsLogPoints: true, supportsFunctionBreakpoints: false,
                supportsSetVariable: true, supportsExceptionInfoRequest: true, supportsCompletionsRequest: true
            },
            exceptions: [
                { filter: 'all', label: label('debugStopEvery', 'At every error'), on: false, fixed: false },
                { filter: 'uncaught', label: label('debugStopUnhandled', 'At errors that nothing handles'), on: true, fixed: false }
            ]
        }
    };
    const knows = adapter => Object.hasOwn(ADAPTERS, adapter);

    function adapterInfo(adapter) { return knows(adapter) ? ADAPTERS[adapter].info : null; }

    /* ---- The start ---- */

    function helloArguments(adapter) {
        return {
            clientID: 'aurago', adapterID: adapter, pathFormat: 'path', linesStartAt1: true, columnsStartAt1: true, locale: 'en',
            supportsRunInTerminalRequest: false, supportsStartDebuggingRequest: ADAPTERS[adapter].info.children,
            supportsVariableType: true, supportsVariablePaging: true, supportsInvalidatedEvent: true, supportsANSIStyling: true
        };
    }

    function launchArguments(adapter, launch, id) {
        if (!knows(adapter) || !launch || typeof launch !== 'object') return null;
        if (launch.request !== undefined && launch.request !== 'launch') return null;
        const all = { ...launch, request: 'launch' };
        if (adapter === 'node') all.type = 'pwa-node';
        if (adapter === 'go' && ['', 'debug', 'test'].includes(all.mode || '')) all.output = '/tmp/aurago-dlv-' + id;
        return all;
    }

    const isPackageManager = name => /^(?:npm|npx|pnpm|pnpx|yarn|yarnpkg|corepack)(?: \[\d+\])?$/.test(String(name || ''));

    /* ---- What it can do ---- */

    function canDo(adapter, capabilities) {
        const can = capabilities || (knows(adapter) ? ADAPTERS[adapter].can : {});
        return {
            conditions: !!can.supportsConditionalBreakpoints, counts: !!can.supportsHitConditionalBreakpoints, logs: !!can.supportsLogPoints,
            functions: !!can.supportsFunctionBreakpoints, setVariable: !!can.supportsSetVariable, completions: !!can.supportsCompletionsRequest,
            jump: !!can.supportsGotoTargetsRequest, exceptionInfo: !!can.supportsExceptionInfoRequest
        };
    }

    // A filter that nobody has written a text for has the words of the adapter.
    function exceptionChoices(adapter, capabilities) {
        const own = knows(adapter) ? ADAPTERS[adapter].exceptions : [];
        const offered = capabilities && Array.isArray(capabilities.exceptionBreakpointFilters) ? capabilities.exceptionBreakpointFilters : null;
        if (!offered) return own;
        return offered.map(({ filter, label: words, default: on }) => own.find(choice => choice.filter === filter)
            || { filter, label: { key: '', text: String(words || filter) }, on: !!on, fixed: false });
    }

    // chosen: null for those that are on by default.
    function exceptionFilters(adapter, chosen, capabilities) {
        return exceptionChoices(adapter, capabilities).filter(choice => choice.fixed || (Array.isArray(chosen) ? chosen.includes(choice.filter) : choice.on)).map(choice => choice.filter);
    }

    /* ---- What it says ---- */

    const CHATTER = {
        go: ['console', /^(?:Type 'dlv help' for list of commands\.|Detaching(?: and terminating target process)?)\n$/],
        node: ['stderr', /^(?:Debugger attached\.|Waiting for the debugger to disconnect\.\.\.)\n$/]
    };

    function isChatter(adapter, output) {
        const [category, lines] = Object.hasOwn(CHATTER, adapter) ? CHATTER[adapter] : [];
        return !!output && !!category && output.category === category && lines.test(output.output || '');
    }

    // Delve says it in the category that no program can write to. js-debug says it where the program writes its errors, and nothing
    // for the code 0 or when it has left too early. Node itself closes its words about an error that nothing catches with its
    // version. So with Node only the last word counts: whatever comes after it takes that back.
    function endSaidBy(adapter, output) {
        const { category = '', output: text = '' } = output || {};
        if (adapter === 'go') {
            const found = category === 'console' && /^Process \d+ has exited with status (-?\d+)\s*$/.exec(text);
            return found ? { exitCode: Number(found[1]) } : null;
        }
        if (adapter !== 'node' || !['stdout', 'stderr'].includes(category) || isChatter(adapter, output)) return null;
        const found = category === 'stderr' && /^Process exited with code (\d+)\r\n$/.exec(text);
        return found ? { exitCode: Number(found[1]) } : { exitCode: null, crashed: category === 'stderr' && /(?:^|\n)Node\.js v\d+\.\d+\.\d+\S*\n$/.test(text) };
    }

    // Delve puts the goroutine before the text of a log point. In a program with only one that says nothing.
    function saidText(adapter, { category = '', output = '', source = null } = {}) {
        const found = adapter === 'go' && category === 'stdout' && source && /^> \[Go (\d+)\]: /.exec(output);
        return found ? (found[1] === '1' ? '' : `[Go ${found[1]}] `) + output.slice(found[0].length) : output;
    }

    // debugpy and js-debug say it anew each time the program comes by, which can be thousands of times.
    const CONDITIONS = {
        python: [
            ['important', /^pydevd: Error while evaluating expression in conditional breakpoint: ([^]*?)\n(?: {2}File "[^]*?\n)?(?:[^]*\n)?([\w.]+(?:: [^\n]*)?)\s*$/, ([, condition, text]) => ({ condition, text, isBroken: /^SyntaxError/.test(text) })]
        ],
        node: [
            ['stderr', /^Breakpoint condition error: ([^]*?)\s*$/, ([, text]) => ({ condition: '', text, isBroken: false })],
            ['stderr', /^Syntax error setting breakpoint with condition "([^]*)" on line \d+: ([^]*?)\s*$/, ([, condition, text]) => ({ condition, text, isBroken: true })]
        ]
    };

    function conditionSaidBy(adapter, { category = '', output = '' } = {}) {
        if (output.length > 20000) return null;
        for (const [from, words, read] of (Object.hasOwn(CONDITIONS, adapter) ? CONDITIONS[adapter] : [])) {
            const found = category === from && words.exec(output);
            if (found) return read(found);
        }
        return null;
    }

    // Delve stops at the breakpoint then, and calls it a runtime error of the program.
    function failedCondition(adapter, { reason = '', text = '' }) {
        const found = adapter === 'go' && reason === 'exception' && /^error evaluating expression: ([^]+)$/.exec(String(text).trim());
        return found ? found[1] : '';
    }

    // example.com/orbit/internal/store.Satellite is store.Satellite in the code and in the values of Delve.
    const shortType = type => type.replace(/(?:[\w.~-]+\/)+(?=[\w~-]+\.)/g, '');

    function tidyValue(adapter, item) {
        let value = String(item.value === undefined || item.value === null ? '' : item.value);
        let type = String(item.type || '');
        if (adapter === 'python') return { value, type };
        if (adapter === 'go') {
            type = type.replace(/^[^{]*?: /, ''); // "string: float64" is an entry of a map
            const time = /^time\.Time\(([^)]+)\)\{/.exec(value);
            if (time) return { value: time[1], type };
        }
        const repeated = [type, shortType(type)].find(name => name && value.startsWith(name + ' ') && value.length > name.length + 1);
        if (repeated) value = value.slice(repeated.length + 1);
        return { value, type: shortType(type) };
    }

    /* ---- Where it is ---- */

    // On an SSH host a folder that is really called /workspace comes as //workspace. A source with a number is text that only
    // the adapter has, for example what a TypeScript file was compiled to: its lines are not those of the file with that name.
    function workspaceFileOf(source) {
        const path = source && source.path;
        if (typeof path !== 'string' || Number(source.sourceReference) > 0) return '';
        if (!path.startsWith('/workspace/') || path.length > 4096 || path.includes('\\')) return '';
        if (/[\p{Cc}\p{Cs}]/u.test(path)) return '';
        return path.slice(1).split('/').every(part => part && part !== '.' && part !== '..') ? path : '';
    }

    const FOREIGN = new Set(['subtle', 'deemphasize', 'label']);

    function ownFrame(frames) {
        return frames.findIndex(frame => !!workspaceFileOf(frame.source) && !FOREIGN.has(frame.presentationHint) && !FOREIGN.has(frame.source.presentationHint));
    }

    return {
        ADAPTERS: Object.keys(ADAPTERS), adapterInfo, helloArguments, launchArguments, isPackageManager, canDo, exceptionChoices, exceptionFilters,
        endSaidBy, isChatter, saidText, conditionSaidBy, failedCondition, tidyValue, workspaceFileOf, ownFrame
    };
});
