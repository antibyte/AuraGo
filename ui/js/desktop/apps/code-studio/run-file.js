    // Running the open file: which command starts it, and how a command gets into the terminal.

    // Brings the terminal to the front and returns the session to write into: the given one, else one where nothing runs and
    // nothing is typed, else a new one. A shell that has ended, for example after a restart of the container, is started again.
    function focusRunTerminal(session) {
        showView('terminal');
        const terminal = session && state.terminalSessions.includes(session) ? session : terminalForRun();
        if (!terminal) addTerminalSession();
        else if (terminal.status === 'closed') restartTerminalSession(terminal);
        else switchTerminalSession(state.terminalSessions.indexOf(terminal));
        return activeTerminalSession();
    }

    // Types a command into the terminal. detail goes along with 'run-start', for example { kind: 'file', path }.
    function runInTerminal(command, detail) {
        if (!canWrite()) return;
        const terminal = focusRunTerminal();
        if (!terminal) return;
        state.runSession = terminal;
        command = workspaceShellCommand(command);
        renderStatus(tr('codeStudio.running', 'Running…'));
        writeTerminalBytes(command + '\n', terminal);
        renderTerminal();
        emit('run-start', Object.assign({ command, session: terminal }, detail));
    }

    async function runCurrentFile() {
        const target = state;
        if (!canWrite(target)) return;
        const tab = activeTab();
        if (!tab || isVirtualTab(tab)) return;
        const path = tab.path;
        let content = editorValue(tab);
        if (tab.modified || tab.pendingSave) {
            // The save runs the save actions, which may change the text that gets saved and run.
            if (!await saveTabWithActions(target, tab)) return;
            content = editorValue(tab);
        }
        if (!canWrite(target) || !target.openTabs.includes(tab) || tab.path !== path || tab.pathMutation || tab.modified || editorValue(tab) !== content) return;
        runWithInstance(target, () => {
            const command = runCommandFor(path);
            if (command) runInTerminal(command, { kind: 'file', path });
            else flashStatus(tr('codeStudio.noRunner', 'No runner for this file'));
        });
    }

    // A WasBas project is the workspace root with its entry file (wasbas.json, src/main.bas or main.bas) and the
    // modules it imports. Run starts the project when the workspace has such an entry, so that the modules of the
    // entry resolve; without one it runs the file alone, like the other languages.
    function wasbasProjectRoot() {
        const current = normalizeCodeStudioPath(state.currentPath);
        const root = current === WORKSPACE_ROOT ? state.files : state.treeCache[WORKSPACE_ROOT];
        const names = (root || []).map(entry => entry.name || '');
        const src = (state.treeCache[WORKSPACE_ROOT + '/src'] || []).map(entry => entry.name || '');
        return names.includes('wasbas.json') || names.includes('main.bas') || src.includes('main.bas') ? WORKSPACE_ROOT : '';
    }

    function runCommandFor(path) {
        const quoted = "'" + String(path).replaceAll("'", "'\"'\"'") + "'";
        const ext = String(path || '').split('.').pop().toLowerCase();
        const lang = languageForPath(path);
        if (lang === 'go') return 'go run ' + quoted;
        if (lang === 'python') return 'python3 ' + quoted;
        if (lang === 'wasbas') {
            const project = wasbasProjectRoot();
            return 'wasbas-dev run ' + (project ? "'" + project + "'" : quoted);
        }
        if (ext === 'js' || ext === 'mjs' || ext === 'cjs') return 'node ' + quoted;
        if (ext === 'jsx' || ext === 'ts' || ext === 'tsx') return 'tsx ' + quoted;
        if (ext === 'c') {
            return '(cs_run_dir=$(mktemp -d /tmp/cs-run.XXXXXX) && ' +
                'trap \'rm -rf "$cs_run_dir"\' EXIT && ' +
                'gcc -std=c17 -Wall -Wextra -x c ' + quoted + ' -o "$cs_run_dir/program" && "$cs_run_dir/program")';
        }
        if (lang === 'rust') {
            return '(cs_run_dir=$(mktemp -d /tmp/cs-run.XXXXXX) && ' +
                'trap \'rm -rf "$cs_run_dir"\' EXIT && ' +
                'rustc ' + quoted + ' -o "$cs_run_dir/program" && "$cs_run_dir/program")';
        }
        return null;
    }
