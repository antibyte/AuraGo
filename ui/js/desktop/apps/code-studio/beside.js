    // The other look of a text, in a tab of the kind 'beside' next to it: Markdown as a page, CSV as a table, SVG as a picture.
    // It shows the text of the open tab while it is typed, and the file on disk when nobody has it open. Its key is the path,
    // so there is one for each file; it follows a rename and goes with a deleted file.
    //
    //   registerBesideView('markdown', (page) => view)   view has update(text, { first }), and may have focus(), shown(),
    //                                                    hidden(), settings(), find(), zoom(step), destroy()
    //   page: { tab, element, body, target, alive(), textTab() }   textTab() is the open tab with the text, or null
    //   openBeside(path)      shows it, next to the text when that is in front
    //   toggleBeside()        for the file in front; the eye in the strip, Ctrl+Shift+V
    // Which files have one is in viewer-model.js (besideOf).

    const besideViews = new Map();
    const BESIDE_DELAY_MS = 150;     // after the last key
    const BESIDE_MOST_WAIT_MS = 700; // while somebody types without a pause
    const BESIDE_ROOM = 640;         // a narrower editor shows one of the two at a time

    function registerBesideView(mode, create) { besideViews.set(mode, create); }

    function isBesideTab(tab) { return !!tab && tab.kind === 'beside'; }
    function besideTabOf(path) { return state.openTabs.find(tab => isBesideTab(tab) && tab.path === path) || null; }
    function textTabOf(path, target = state) { return target.openTabs.find(tab => isSourceTab(tab) && tab.path === path) || null; }

    // The file in front that has another look, whether its text or that look is in front. '' for every other one. An SVG that is
    // open as a picture is its other look itself.
    function besidePath(tab = activeTab()) {
        if (isBesideTab(tab)) return tab.path;
        return isSourceTab(tab) && VIEWER.besideOf(tab.path) && (VIEWER.hasSource(tab.path) || !tabView(tab)) ? tab.path : '';
    }

    function newBesideTab(path) {
        return { title: '', path, language: '', content: '', kind: 'beside', key: path, modified: false, view: null, views: [] };
    }

    function besideTitle(path) {
        const name = baseName(path);
        return { markdown: tr('codeStudio.besideMarkdown', 'Preview: {{name}}', { name }), table: tr('codeStudio.besideTable', 'Table: {{name}}', { name }), picture: tr('codeStudio.besidePicture', 'Picture: {{name}}', { name }) }[VIEWER.besideOf(path)] || name;
    }

    /* ---- Opening and closing ---- */

    function openBeside(path) {
        path = normalizeCodeStudioPath(path);
        if (!VIEWER.besideOf(path)) return null;
        const text = activeTab();
        const editor = shellPart('[data-editor]');
        const beside = isSourceTab(text) && text.path === path && !!editor && editor.clientWidth >= BESIDE_ROOM;
        const pane = state.splitMode && state.splitFocus === 'secondary' ? 'secondary' : 'primary';
        const tab = openEditorKind('beside', { key: path, path }, { side: beside });
        // Whoever is writing goes on writing.
        if (tab && beside) {
            focusSplitPane(pane);
            focusEditor();
        }
        saveState();
        return tab;
    }

    function besideIsShown(path) {
        return !!path && [besideTabOf(path), textTabOf(path)].some(tab => !!tab && tabIsShown(tab) && (isBesideTab(tab) || !!tabView(tab)));
    }

    function toggleBeside() {
        const path = besidePath();
        if (!path) return;
        const tab = besideTabOf(path);
        if (isSourceTab(activeTab()) && tabView(activeTab())) openAsText(path);
        else if (tab && tabIsShown(tab)) {
            const alone = !state.splitMode;
            closeTab(state.openTabs.indexOf(tab));
            // On a phone the eye turns the page over: the text comes back.
            if (alone) openAsText(path);
        } else openBeside(path);
    }

    /* ---- The page ---- */

    registerEditorKind('beside', {
        title: tab => besideTitle(tab.path),
        icon: () => 'preview',
        mount(host, tab) {
            const page = tab.viewPage || (tab.viewPage = createBesidePage(tab));
            host.append(page.element);
            page.scrolled.forEach(([element, top, left]) => { element.scrollTop = top; element.scrollLeft = left; });
            page.shownNow();
            return {
                focus: () => page.focus(),
                dispose() {
                    page.scrolled = Array.from(page.element.querySelectorAll('[data-view-scroll]'), element => [element, element.scrollTop, element.scrollLeft]);
                    page.element.remove();
                    if (page.view && page.view.hidden) page.view.hidden();
                }
            };
        }
    });

    function createBesidePage(tab) {
        const target = state;
        const element = document.createElement('div');
        element.className = 'cs-viewer';
        element.dataset.viewer = VIEWER.besideOf(tab.path);
        element.tabIndex = -1;
        element.setAttribute('role', 'group');
        element.innerHTML = '<div class="cs-viewer-head" hidden><div class="cs-viewer-facts"></div><div class="cs-viewer-tools" role="toolbar"></div></div><div class="cs-viewer-body"></div>';
        const [head, body] = element.children;
        head.lastChild.setAttribute('aria-label', tr('codeStudio.viewerTools', 'View'));
        let timer = 0, waitsSince = 0, request = null, gone = false;
        const page = {
            tab, element, body, target, view: null, scrolled: [], shownText: null,
            alive: () => !gone && isLiveInstance(target) && target.openTabs.includes(tab),
            textTab() {
                const text = textTabOf(tab.path, target);
                return text && !text.problem ? text : null;
            },
            focus: () => (page.view && page.view.focus ? page.view.focus() : (body.querySelector('[data-view-focus], button') || element).focus({ preventScroll: true })),
            facts(...texts) {
                head.firstChild.replaceChildren(...texts.filter(Boolean).map(text => Object.assign(document.createElement('span'), { textContent: text })));
                head.hidden = false;
            },
            tools(...buttons) {
                const bar = head.lastChild;
                const focused = bar.contains(document.activeElement) && document.activeElement.dataset.tool;
                bar.replaceChildren(...buttons.filter(Boolean));
                head.hidden = false;
                const again = focused && bar.querySelector(`[data-tool="${focused}"]`);
                if (again) again.focus({ preventScroll: true });
            },
            shownNow() {
                page.refresh();
                if (page.view && page.view.shown) page.view.shown();
            },
            // The text may be another one now. now: do not wait for a pause of whoever is typing.
            changed(now) {
                clearTimeout(timer);
                if (!element.isConnected) return; // shownNow() looks again.
                const started = waitsSince || (waitsSince = performance.now());
                const wait = now ? 0 : Math.max(0, Math.min(BESIDE_DELAY_MS, started + BESIDE_MOST_WAIT_MS - performance.now()));
                timer = setTimeout(bindInstance(target, () => page.refresh()), wait);
            },
            refresh() {
                clearTimeout(timer);
                waitsSince = 0;
                const text = page.textTab();
                if (text) {
                    request = null;
                    page.show(editorValue(text));
                } else readBesideFile(page);
            },
            show(text) {
                if (page.view && page.shownText === text) return;
                const first = !page.view;
                if (first) {
                    body.replaceChildren();
                    body.className = 'cs-viewer-body';
                    page.view = besideViews.get(element.dataset.viewer)(page);
                }
                page.shownText = text;
                page.view.update(text, { first });
            },
            // A text in place of the content, which is built anew when the file is back.
            tell(message) {
                page.endView();
                head.hidden = true;
                tellInView(page, message);
            },
            endView() {
                if (page.view && page.view.destroy) page.view.destroy();
                page.view = null;
                page.shownText = null;
            },
            request: next => (next === undefined ? request : (request = next))
        };
        element.setAttribute('aria-label', besideTitle(tab.path));
        keepForTab(tab, () => {
            gone = true;
            clearTimeout(timer);
            page.endView();
            element.remove();
        });
        return page;
    }

    // The file is not open as text, so its version on disk is shown.
    async function readBesideFile(page) {
        const { tab, target } = page;
        const { path } = tab;
        const mine = page.request(Symbol());
        const read = await readTabFile(target, path, true);
        if (!read || !page.alive() || page.request() !== mine || tab.path !== path) return;
        runWithInstance(target, () => {
            if (page.textTab()) return page.refresh();
            const problem = read.gone ? { kind: 'gone' } : read.problem;
            if (!problem) return page.show(DOC.plainText(read.file.content).text);
            // What is on the page is worth more than the news that there is no connection just now.
            if (page.view && DOC.canRetry(problem.kind)) return undefined;
            const { icon, title, hint } = readProblemText(tab, problem);
            const actions = problem.kind === 'gone' || !DOC.canRetry(problem.kind) ? [['close', 'close', tr('codeStudio.closeTab', 'Close tab'), () => closeTab(state.openTabs.indexOf(tab))]]
                : [['retry', 'refresh', tr('codeStudio.tryAgain', 'Try again'), () => page.refresh()]];
            page.tell({ icon, title, hint, actions, role: 'alert' });
            return undefined;
        });
    }

    /* ---- Following the text, the file and its name ---- */

    const besidePageOf = (target, path) => {
        const tab = target.openTabs.find(item => isBesideTab(item) && item.path === path);
        return tab && tab.viewPage;
    };

    on('file-change', ({ path }, instance) => { const page = besidePageOf(instance, path); if (page) page.changed(); });
    on('file-open', ({ path }, instance) => { const page = besidePageOf(instance, path); if (page) page.changed(true); });
    on('file-save', ({ path }, instance) => {
        instances.forEach(other => {
            if (other.workspaceId !== instance.workspaceId) return;
            const page = besidePageOf(other, path);
            if (page && !page.textTab()) page.changed(true);
        });
    });
    on('files-changed', (change, instance) => {
        const paths = textsToRead(change);
        instance.openTabs.filter(tab => isBesideTab(tab) && tab.viewPage && !tab.viewPage.textTab() && (!paths || paths.includes(tab.path))).forEach(tab => tab.viewPage.changed(true));
    });
    on('settings', (_detail, instance) => {
        instance.openTabs.forEach(tab => {
            const page = tab.viewPage;
            const settings = page && (page.settings || (page.view && page.view.settings));
            if (settings) runWithInstance(instance, settings);
        });
    });

    // For the end of renderTabs(): the tab with the text may have been closed. Its text on disk counts from then on.
    function besideAfterTabs() {
        state.openTabs.forEach(tab => {
            if (!isBesideTab(tab) || !tab.viewPage) return;
            const text = !!textTabOf(tab.path);
            if (tab.viewPage.hadText && !text) tab.viewPage.changed(true);
            tab.viewPage.hadText = text;
        });
    }

    // For updateTabPaths(): remap(path) is the new path, or '' for a file that is gone; its tabs close by themselves then.
    function moveBesideTabs(remap) {
        state.openTabs.filter(isBesideTab).forEach(tab => {
            const path = remap(tab.path);
            if (!path || path === tab.path) return;
            // The file takes the place of another one that has a page, too. One of the two goes, not the one in front.
            const old = besideTabOf(path);
            if (old) takeTabsOut([tab === activeTab() ? old : tab]);
            if (!state.openTabs.includes(tab)) return;
            const mode = VIEWER.besideOf(tab.path);
            tab.path = tab.key = path;
            if (VIEWER.besideOf(path) === mode && tab.viewPage) tab.viewPage.element.setAttribute('aria-label', besideTitle(path));
            else if (tab.viewPage) releaseTab(tab); // It is no such file any more by its name.
        });
    }

    /* ---- What a workspace remembers ---- */

    // The fields for the session: the places of these tabs among all that are remembered, and the files that are open as text
    // although they have a view.
    function besideSession() {
        const kept = state.openTabs.filter(tab => isSourceTab(tab) || isBesideTab(tab));
        return {
            beside: kept.filter(isBesideTab).map(tab => ({ path: tab.path, at: kept.indexOf(tab), active: tab === activeTab() })),
            asText: kept.filter(tab => tab.asText).map(tab => tab.path)
        };
    }

    // After the file tabs of a workspace were made.
    function restoreBesideTabs(session) {
        if (!session) return;
        state.openTabs.forEach(tab => { if (session.asText.includes(tab.path)) tab.asText = true; });
        let front = state.openTabs[state.activeTabIndex] || null;
        session.beside.filter(item => VIEWER.besideOf(item.path)).forEach(item => {
            const tab = newBesideTab(item.path);
            state.openTabs.splice(item.at, 0, tab);
            if (item.active) front = tab;
        });
        state.activeTabIndex = state.openTabs.indexOf(front);
    }

    /* ---- An SVG beside its source ---- */

    registerBesideView('picture', page => {
        const { tab } = page;
        let shown = null, wanted = null, bytes = 0;
        const stage = createPictureStage({
            label: baseName(tab.path), place: tab.viewPlace || (tab.viewPlace = {}), changed: () => runWithInstance(page.target, tools)
        });
        const note = document.createElement('div');
        note.className = 'cs-viewer-strip';
        note.setAttribute('role', 'status');
        note.hidden = true;
        page.body.classList.add('is-picture');
        page.body.append(note, stage.element);
        const tools = () => {
            stage.grid(editorSettings().pictureGrid);
            page.tools(...pictureTools(stage, tools));
            if (stage.size.width) page.facts(pictureSizeText(stage.size), formatBytes(bytes));
        };
        return {
            async update(text) {
                const mine = wanted = Symbol();
                const blob = new Blob([text], { type: 'image/svg+xml' });
                try {
                    const address = await pictureAddress(blob);
                    if (wanted !== mine || !page.alive()) return;
                    if (!await stage.show(address.url, VIEWER.svgSize(text) || { width: 300, height: 150 })) return;
                    shown = address;
                    bytes = blob.size;
                    note.hidden = true;
                    runWithInstance(page.target, tools);
                } catch (_) {
                    if (!page.alive()) return;
                    // While somebody types, most versions are half a drawing. The last whole one stays.
                    note.innerHTML = runWithInstance(page.target, () => `${csIcon('warning', 14)}<span>${esc(shown ? tr('codeStudio.pictureOld', 'The source has a mistake just now. This is the last picture that worked.') : tr('codeStudio.pictureSourceBroken', 'The source has a mistake. Every tag of an SVG has to be closed.'))}</span>`);
                    note.hidden = false;
                }
            },
            settings: tools,
            zoom: stage.zoom,
            focus: () => stage.element.focus({ preventScroll: true }),
            destroy() {
                wanted = null;
                stage.destroy();
            }
        };
    });
