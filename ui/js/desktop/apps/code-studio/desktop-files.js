    // Files that come from the desktop: started there, dropped on the window, chosen in "Open file…". They are files of this
    // computer, so only a window that shows this computer opens them. The desktop asks showsThisComputer() before it hands
    // one over, and opens a new window when no window does.
    //
    //   state.launchPaths   what a window opens as soon as its workspace is there

    // Not a window that shows an SSH folder or is on its way to one.
    function showsThisComputer(windowId) {
        const instance = instances.get(windowId);
        return !instance || !(WS_MODEL.isRemote(instance.sessionWorkspace) || WS_MODEL.isRemote(instance.workspaceSwitchTarget));
    }

    // Called by the desktop. A window that still starts opens the file at the end, after the tabs of last time.
    function openWhenReady(path, persist, open) {
        if (state.booted) return open(path, persist);
        state.launchPaths.push(path);
        return undefined;
    }

    async function openLaunchPaths() {
        const target = state;
        while (isLiveInstance(target) && target.booted && target.launchPaths.length && !workspaceIsRemote(target)) {
            const path = target.launchPaths.shift();
            await runAsyncStep(target, () => openPath(path, true));
        }
        // The tabs know it from now on. A file that somebody has closed does not come back with the next reload.
        if (isLiveInstance(target)) forgetLaunchPath(target);
    }

    function forgetLaunchPath(target) {
        const { context, windowId } = target;
        target.launchPaths = [];
        if (context.path && typeof context.updateWindowContext === 'function') context.updateWindowContext(windowId, { path: '' });
        context.path = '';
    }

    async function openFileFromDialog() {
        const target = state;
        if (!isLiveInstance(target)) return;
        const { context } = target;
        if (typeof context.openFileDialog !== 'function') return;
        const remote = workspaceIsRemote(target);
        const result = await context.openFileDialog({
            title: remote ? tr('codeStudio.openLocalFile', 'Open a file of this computer') : tr('desktop.file_dialog_open', 'Open'),
            initialPath: remote ? '' : codeStudioDesktopPath(target.currentPath),
            filters: [{
                label: tr('codeStudio.files', 'Files'),
                extensions: ['.c', '.h', '.go', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.rs', '.json', '.html', '.css', '.md', '.txt', '.yaml', '.yml']
            }]
        });
        if (!result || result.canceled || !result.path || !isLiveInstance(target)) return;
        const path = desktopToCodeStudioPath(result.path);
        if (showsThisComputer(target.windowId)) await runAsyncStep(target, () => openFile(path));
        else if (typeof context.openApp === 'function') context.openApp('code-studio', { path });
    }
