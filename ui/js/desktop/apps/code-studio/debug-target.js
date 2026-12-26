    // What can be debugged, and what the bug and Ctrl+Shift+F5 take. How it is started: debug-start.js.
    //   debugTarget() -> target          first what is chosen in the deck, then the file in front, then the only entry of the
    //                                    project that a debugger can take. Asked after every key, so it only looks
    //     { kind, label, detail, adapter, reason, ways, instead, … }     adapter is null and reason says why when there is nothing.
    //                                    ways as in debug-launch.js. instead: what was chosen, when it cannot be debugged and
    //                                    this is taken in its place. kind and what belongs to it: 'entry' entry; 'file' path;
    //                                    'tests' scope, as for runTests()
    //   canDebug(entry) -> { ok, reason, adapter }     an entry of runEntries()
    //   debugLocked() -> text            why nothing can be started at this moment, whatever it is
    //   debugChoosing() -> text          why the chosen entry cannot: a new project whose start entry is still being looked for
    //   debugEntryPlan(entry, settings), debugTestsPlan(owner, scope, name, settings)     what debug-launch.js says of it
    //   debugsSingleTests(owner)         an owner of testOwnerOf(): whether a debugger knows its tool
    //   openDebugMenu(anchor, target)    why it is not possible, and everything that is. target: the one it is about, else
    //                                    debugTarget()

    const DEBUG_LAUNCH = window.CodeStudioDebugLaunch;
    const DEBUG_LAUNCH_TESTS = window.CodeStudioDebugLaunchTests;
    const DEBUG_GO_HEAD = 20000;            // characters in which the line "package main" stands
    const debugPlansKnown = new WeakMap();  // entry -> { libraries, plan }. The entries are new when their projects change
    const debugGoTexts = new WeakMap();     // document -> why it is no program, '' when it is one

    function debugLocked() { return canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.'); }

    // Until then the entry chosen before is still the chosen one, and it belongs to another project. Unlike F5 the debugger does
    // not wait for it: a breakpoint has to be set first anyway.
    function debugChoosing() {
        const held = pendingRunChoice();
        return held ? tr('codeStudio.runChoosing', 'Still looking for what starts {{name}}.', { name: held.name }) : '';
    }

    /* ---- Entries ---- */

    function debugEntryPlan(entry, settings = null) {
        const { libraries } = debugStore();
        const known = debugPlansKnown.get(entry);
        if (!settings && known && known.libraries === libraries) return known.plan;
        const project = projectOfEntry(entry);
        const plan = entry.kind === 'app' ? { reason: { key: 'codeStudio.debugNoApp', text: 'This entry publishes the app. It starts no program.' }, ways: ['run'] }
            : DEBUG_LAUNCH.launchOfLine(entry.command, {
                label: runEntryLabel(entry), dir: projectPath(entry.cwd === undefined ? entry.dir : entry.cwd), folder: projectPath((project || entry).dir), project, env: entry.env || {}, settings, libraries
            });
        if (!settings) debugPlansKnown.set(entry, { libraries, plan });
        return plan;
    }

    function debugEntryTarget(entry) {
        const { adapter = null, reason, ways = [], packages } = debugEntryPlan(entry);
        return { kind: 'entry', entry, label: runEntryLabel(entry), detail: RUNS.cleanLabel(entry.command, 200), adapter: reason ? null : adapter, reason: reason ? runText(reason) : '', ways, packages, dir: entry.dir };
    }

    // The tests of one package of Go, for a line that means several. It is no entry of the project and behaves like one.
    function debugPackageEntry(dir, folder) {
        const place = dir ? folder.slice(dir.length + 1) : folder;
        const command = `go test ./${/^[\w@%+=:,./-]*$/.test(place) ? place : RUNS.shellQuote(place)}`;
        return { id: 'package:' + place, dir, kind: 'package', label: command, command };
    }

    // Which one it is now: the entries are read anew all the time.
    function debugEntryOfKey(key) {
        const found = projectRunEntries().find(entry => RUN_ENTRY_MODEL.entryKey(entry) === key);
        const [, dir, place] = /^([^|]*)\|package:([^]*)$/.exec(key) || [];
        return found || (dir === undefined ? null : debugPackageEntry(dir, joinNames(dir, place)));
    }

    /* ---- The file in front ---- */

    function debugFileTarget(tab = activeTab()) {
        const target = { kind: 'file', path: '', label: '', detail: '', adapter: null, reason: '', ways: [] };
        if (!isSourceTab(tab)) return { ...target, reason: tr('codeStudio.noFileOpen', 'No file open') };
        const path = codeStudioDesktopPath(tab.path);
        const { adapter = null, isTest = false, reason, ways = [] } = DEBUG_LAUNCH.adapterOfFile(tab.path, languageForPath(tab.path));
        Object.assign(target, { path: tab.path, label: baseName(tab.path), detail: path, adapter, reason: reason ? runText(reason) : '', ways });
        if (!adapter) return target;
        const owner = testOwnerOf(tab.path);
        if (owner ? debugsSingleTests(owner) : isTest) return { ...target, kind: 'tests', scope: { files: [path] } };
        const why = adapter === 'go' ? whyNoGoProgram(tab) : '';
        return why ? { ...target, adapter: null, reason: why, language: 'go' } : target;
    }

    function whyNoGoProgram(tab) {
        const doc = tabDoc(tab);
        if (!doc) return '';
        if (!debugGoTexts.has(doc)) debugGoTexts.set(doc, runText(DEBUG_GO.goFileLaunch({ path: tab.path, text: doc.sliceString(0, DEBUG_GO_HEAD) }).reason));
        return debugGoTexts.get(doc);
    }

    /* ---- Tests ---- */

    function debugsSingleTests(owner) { return owner.runner.can.one && owner.runner.id !== 'rust'; }

    function debugTestsPlan(owner, scope, name = '', settings = null) {
        const parts = TESTS.testParts(owner.runner, owner.project, scope && { ...scope, known: testBook().model.known(owner.key) });
        if (!parts) return { reason: { key: 'codeStudio.testsCannotOne', text: '{{tool}} cannot run just these tests.', vars: { tool: owner.runner.label } }, ways: [] };
        const folder = projectPath(owner.dir);
        return DEBUG_LAUNCH_TESTS.launchOfTests(parts, { label: name || owner.runner.label, dir: folder, folder, project: owner.project, env: {}, settings, libraries: debugStore().libraries });
    }

    /* ---- What is taken ---- */

    function debugTarget() {
        const choosing = debugChoosing();
        if (choosing) return { kind: 'choosing', label: '', detail: '', adapter: null, reason: choosing, ways: [] };
        const chosen = selectedRunEntry();
        const file = debugFileTarget();
        const own = chosen === CURRENT_FILE_ENTRY ? null : debugEntryTarget(chosen);
        if (own && own.adapter) return own;
        if (file.adapter) return own ? { ...file, instead: own } : file;
        const only = onlyDebugEntry(file.language || '');
        if (only) return own || file.label ? { ...only, instead: own || file } : only;
        return own || file;
    }

    // One that starts the program to which a Go file without one belongs, or the only thing there is to debug.
    function onlyDebugEntry(adapter) {
        const list = projectRunEntries();
        const { dir = null } = activeProject() || {};
        const { libraries } = debugStore();
        const known = state.debugOnly;
        if (known && known.list === list && known.dir === dir && known.adapter === adapter && known.libraries === libraries) return known.target;
        const found = list.filter(entry => dir === null || (projectOfEntry(entry) || entry).dir === dir).map(debugEntryTarget).filter(target => target.adapter && (!adapter || target.adapter === adapter));
        const target = found.length === 1 ? found[0] : null;
        state.debugOnly = { list, dir, adapter, libraries, target };
        return target;
    }

    function canDebug(entry) {
        const locked = debugLocked();
        const { adapter, reason } = entry === CURRENT_FILE_ENTRY ? debugFileTarget() : debugEntryTarget(entry);
        return { ok: !locked && !!adapter, reason: locked || reason, adapter };
    }

    /* ---- The menu ---- */

    // The button that was pressed, else the bug, and on a phone, where there is none, the name of what is chosen.
    function debugMenuAnchor() {
        const { element } = state.deck;
        const { activeElement: focused } = document;
        if (focused && focused.closest('.cs-debug-card')) return focused;
        const bug = element.querySelector('[data-action="debug"]');
        return bug && bug.offsetParent ? bug : element.querySelector('[data-run-entry]');
    }

    function debugMenuReason({ label, reason }) { return label ? `${label}: ${reason}` : reason; }

    function debugMenuItems(about) {
        const target = about || debugTarget();
        const why = target.instead || (target.adapter ? null : target);
        const item = (icon, { label, detail = '', ...found }) => ({ label, icon, hint: detail === label ? '' : detail, run: () => startDebugTarget(found) });
        const entries = projectRunEntries().map(debugEntryTarget);
        const file = debugFileTarget();
        const last = debugLastLabel();
        const front = [
            ...(file.adapter ? [item('file', { ...file, label: tr('codeStudio.debugCardFile', 'Current file: {{name}}', { name: file.label }), detail: '' })] : []),
            ...(commandAvailable('debug-test') ? commandMenu(['debug-test']) : []),
            ...(last && last !== file.label ? [{ label: tr('codeStudio.debugCardLast', 'Last: {{name}}', { name: last }), icon: 'history', run: () => debugAgain() }] : [])
        ];
        const cannot = entries.filter(entry => !entry.adapter && !(why && why.entry === entry.entry)).map(({ label, reason }) => ({ label, disabled: true, reason, run() {} }));
        const parts = [
            why ? debugPackageItems(why) : [], front, entries.filter(entry => entry.adapter).map(entry => item('debug-start', entry)), [...(why ? debugOtherWays(why) : []), ...(cannot.length ? [{ label: tr('codeStudio.debugCannot', 'Cannot be debugged'), icon: 'info', items: () => cannot }] : [])]
        ].filter(part => part.length);
        if (!parts.length) parts.push(commandMenu(['run-new-entry']));
        return [...(why ? [{ type: 'header', label: debugMenuReason(why) }] : []), ...parts.flatMap((part, index) => (index ? [{ type: 'separator' }, ...part] : part))];
    }

    // "go test ./..." means several packages, and the debugger takes one.
    function debugPackageItems({ ways, packages, dir = '' }) {
        if (!ways.includes('packages')) return [];
        const folders = packages ? packages.map(codeStudioDesktopPath) : debugTestPackages(dir);
        return folders.map(folder => {
            const entry = debugPackageEntry(dir, folder);
            return { label: entry.id.slice('package:'.length) || tr('codeStudio.debugPackageRoot', 'The folder of the project'), icon: 'folder', run: () => debugEntry(entry) };
        });
    }

    function debugOtherWays({ kind, entry, ways }) {
        if (kind !== 'entry' || entry.kind === 'package') return [];
        const edit = entry.kind === 'own' ? tr('codeStudio.runEditEntry', 'Edit launch entry…') : tr('codeStudio.runAdaptEntry', 'Adapt launch entry…');
        return [
            ...(ways.includes('edit') && canEditEntry(entry) ? [{ label: edit, icon: 'edit', run: () => openRunEntryDialog(entry, { field: 'command', reason: runText(debugEntryPlan(entry).reason) }) }] : []),
            ...(ways.includes('run') ? [{ label: debugActionText('run'), icon: 'run', run: () => runEntry(entry) }] : [])
        ];
    }

    async function openDebugMenu(anchor = null, about = null) {
        const instance = state;
        const { ways, packages, dir = '' } = (about || debugTarget().instead || debugTarget());
        // Which packages have tests is known once the tests were looked for.
        if (ways.includes('packages') && !packages && !debugTestPackages(dir).length) {
            const { here } = requestsOf(instance);
            flashStatus(tr('codeStudio.testsLooking', 'Looking for tests…'), 4000);
            await findTests();
            if (!here()) return null;
        }
        const place = anchor && anchor.isConnected ? anchor : runWithInstance(instance, debugMenuAnchor);
        return runWithInstance(instance, () => openMenu(place, () => debugMenuItems(about), { label: tr('codeStudio.debugPick', 'Choose what to debug…'), className: 'cs-debug-menu' }));
    }
