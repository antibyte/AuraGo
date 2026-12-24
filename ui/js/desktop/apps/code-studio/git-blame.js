    // Who wrote a line: a gutter beside the code with author, date and hash. A click opens the commit.

    let gitBlameMarkerType = null;
    let gitBlameMarkerBase = null;

    function gitBlameUncommitted(entry) {
        return !entry || /^0+$/.test(String(entry.hash || ''));
    }

    // GutterMarker comes from the dynamically imported CodeMirror bundle, so the subclass is built on first use.
    function gitBlameMarkerClass(cm) {
        if (gitBlameMarkerType && gitBlameMarkerBase === cm.GutterMarker) return gitBlameMarkerType;
        gitBlameMarkerBase = cm.GutterMarker;
        gitBlameMarkerType = class GitBlameMarker extends cm.GutterMarker {
            constructor(entry, first) {
                super();
                this.entry = entry;
                this.first = first;
            }

            eq(other) {
                return other.entry === this.entry && other.first === this.first;
            }

            toDOM() {
                const element = document.createElement('div');
                const entry = this.entry;
                element.className = 'cs-blame-entry' + (this.first ? ' first' : '');
                const uncommitted = gitBlameUncommitted(entry);
                if (uncommitted) element.classList.add('uncommitted');
                element.title = uncommitted ? tr('codeStudio.gitNotCommitted', 'Not committed yet') : String(entry.summary || '');
                if (this.first) {
                    element.textContent = uncommitted
                        ? tr('codeStudio.gitNotCommitted', 'Not committed yet')
                        : [entry.author || '', gitRelativeDate(entry.date), entry.short || String(entry.hash || '').slice(0, 7)].filter(Boolean).join(' · ');
                }
                return element;
            }
        };
        return gitBlameMarkerType;
    }

    // Content of the per-view blame compartment: a gutter that shows author, relative date and
    // short hash on the first line of each run of lines from one commit; a click opens the commit.
    function gitBlameExtensions(cm, tab) {
        if (!cm || typeof cm.gutter !== 'function' || typeof cm.GutterMarker !== 'function') return [];
        if (!tab || !tab.blameOn || !Array.isArray(tab.blameLines)) return [];
        const Marker = gitBlameMarkerClass(cm);
        const byLine = [];
        tab.blameLines.forEach(entry => {
            if (entry && entry.line > 0) byLine[entry.line] = entry;
        });
        const markers = [];
        const markerAt = number => {
            const entry = byLine[number];
            if (!entry) return null;
            if (!markers[number]) {
                const previous = byLine[number - 1];
                markers[number] = new Marker(entry, !previous || previous.hash !== entry.hash);
            }
            return markers[number];
        };
        const instance = state;
        return [cm.gutter({
            class: 'cs-blame-gutter',
            lineMarker: (view, line) => markerAt(view.state.doc.lineAt(line.from).number),
            lineMarkerChange: update => update.docChanged,
            domEventHandlers: {
                click: bindInstance(instance, (view, line) => {
                    const entry = byLine[view.state.doc.lineAt(line.from).number];
                    if (!entry || gitBlameUncommitted(entry)) return false;
                    openGitCommit(entry.hash, { path: tab.blamePath, repository: tab.blameRepository });
                    return true;
                })
            }
        })];
    }

    function applyGitBlame(tab) {
        const cm = state.cmModule;
        if (!cm || !tab) return;
        (tab.views || []).forEach(view => {
            if (!view || !view.csBlame) return;
            // The gutter moves the text. CodeMirror draws the selection again only when it is set.
            try { view.dispatch({ effects: view.csBlame.reconfigure(gitBlameExtensions(cm, tab)), selection: view.state.selection }); } catch (_) {}
        });
    }

    // Command "Git: Toggle Blame" for the active editor.
    function toggleGitBlame() {
        const tab = activeTab();
        if (!tab || isVirtualTab(tab)) return undefined;
        tab.blameOn = !tab.blameOn;
        // A modified buffer no longer matches the blamed lines: the gutter stays empty until the post-save refresh.
        if (tab.blameOn) return tab.modified ? undefined : refreshGitBlame(tab);
        tab.blameRequest = null;
        tab.blameLines = null;
        applyGitBlame(tab);
        return undefined;
    }

    async function refreshGitBlame(tab) {
        const target = state;
        if (!isLiveInstance(target) || !tab || !tab.blameOn || isVirtualTab(tab)) return;
        const path = tab.path;
        const request = tab.blameRequest = Symbol();
        try {
            // The file can belong to another repository than the one the panel shows.
            tab.blameRepository = gitRepositoryFor(path);
            tab.blamePath = path.slice(GIT_MODEL.workspacePath(tab.blameRepository, '').length + 1);
            const result = await apiClient.gitBlame(tab.blamePath, tab.blameRepository);
            if (!isLiveInstance(target) || !target.openTabs.includes(tab) || tab.blameRequest !== request || tab.path !== path || !tab.blameOn) return;
            runWithInstance(target, () => {
                tab.blameLines = Array.isArray(result.lines) ? result.lines : [];
                applyGitBlame(tab);
            });
        } catch (err) {
            if (!isLiveInstance(target) || tab.blameRequest !== request) return;
            runWithInstance(target, () => {
                tab.blameOn = false;
                tab.blameLines = null;
                applyGitBlame(tab);
                showGitError(err);
            });
        }
    }
