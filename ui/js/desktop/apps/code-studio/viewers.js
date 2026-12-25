    // Pages in the place of the editor for files that are no text to edit: pictures, sound, films, PDF, and the first bytes or
    // lines of everything else. This part has what they share: the bar above, loading with its progress, a file that is too
    // large or broken. Which file gets which view is in viewer-source.js.
    //
    //   registerFileView('picture', { icon, run(view) })
    // run() gets the view and fills it. view has
    //   tab, body, signal                 the tab, the element below the bar, and a signal that ends with the view
    //   facts(...texts), tools(...)       what stands in the bar; viewTool() makes a button for it
    //   blob()                            the whole file, null when it is not shown; asks before a large one and says why not
    //   tell({ icon, title, hint, actions, role })   a text in place of the content
    //   broken(title)                     the browser cannot read this file: offers its bytes
    //   ends(release)                     something that has to be given back with the view
    //   place                             zoom and place, an empty object at first
    //   focus, zoom(step), shown(), hidden(), menu()  the view may set these; zoom(0) is the size at which all is seen
    // The page stays with its tab while another tab is on screen, so zoom, place and sound are the same afterwards.

    const fileViews = new Map();
    const VIEW_NOTE_DELAY_MS = 200;

    function registerFileView(name, definition) { fileViews.set(name, definition); }

    // For mountProblemPage(): the tab has a problem, and a view that shows something all the same.
    // second: the page in the other half of a split editor, with a zoom and a place of its own.
    function mountFileView(host, tab, second = false) {
        const name = tabView(tab);
        const kept = second ? 'viewTwin' : 'viewPage';
        if (tab[kept] && tab[kept].name !== name) releaseTab(tab);
        const view = tab[kept] || (tab[kept] = createFileView(tab, name, second));
        host.append(view.element);
        view.scrolled.forEach(([element, top, left]) => { element.scrollTop = top; element.scrollLeft = left; });
        if (view.shown) view.shown();
        return {
            page: view.element,
            focus: () => view.focus(),
            destroy() {
                view.scrolled = Array.from(view.element.querySelectorAll('[data-view-scroll]'), element => [element, element.scrollTop, element.scrollLeft]);
                if (view.hidden) view.hidden();
                view.element.remove();
            }
        };
    }

    // The same file in both halves.
    function mountFileViewTwice(first, second, tab) {
        tab.hosts = [first, second];
        const pages = [mountFileView(first, tab), mountFileView(second, tab, true)];
        tab.kindHandle = {
            focus: () => pages[state.splitFocus === 'secondary' ? 1 : 0].focus(),
            dispose: () => pages.forEach(page => page.destroy())
        };
    }

    // The page of a tab that the keys work on.
    function viewPageOf(tab) {
        return state.splitMode && state.splitFocus === 'secondary' && tab.viewTwin && tab.viewTwin.element.isConnected ? tab.viewTwin : tab.viewPage;
    }

    // Builds the page of a tab anew, for another way to look at the same file.
    function rebuildFileView(tab) {
        releaseTab(tab);
        if (!tabIsShown(tab)) return;
        renderEditor();
        focusEditor();
        renderStatus();
    }

    // The frame of a view: a bar with facts(...texts) and tools(...buttons), and the body below it. The bar shows once it has something.
    function viewerFrame(name, label) {
        const element = document.createElement('div');
        element.className = 'cs-viewer';
        element.dataset.viewer = name;
        element.tabIndex = -1;
        element.setAttribute('role', 'group');
        element.setAttribute('aria-label', label);
        element.innerHTML = '<div class="cs-viewer-head" hidden><div class="cs-viewer-facts"></div><div class="cs-viewer-tools" role="toolbar"></div></div><div class="cs-viewer-body"></div>';
        const [head, body] = element.children;
        const [facts, tools] = head.children;
        tools.setAttribute('aria-label', tr('codeStudio.viewerTools', 'View'));
        return {
            element, head, body,
            facts(...texts) {
                facts.replaceChildren(...texts.filter(Boolean).map(text => Object.assign(document.createElement('span'), { textContent: text })));
                head.hidden = false;
            },
            tools(...buttons) {
                const focused = tools.contains(document.activeElement) && document.activeElement.dataset.tool;
                tools.replaceChildren(...buttons.filter(Boolean));
                head.classList.toggle('has-many', tools.childElementCount > 3); // No :has(:nth-child()) for it: that costs every key in the editor.
                head.hidden = false;
                const again = focused && tools.querySelector(`[data-tool="${focused}"]`);
                if (again) again.focus({ preventScroll: true });
            }
        };
    }

    function createFileView(tab, name, second) {
        const target = state;
        const stop = new AbortController();
        const { element, body, facts, tools } = viewerFrame(name, baseName(tab.path));
        element.classList.add('cs-kind');
        const view = {
            name, tab, element, body, target, signal: stop.signal, scrolled: [],
            // Zoom and place, kept for the next version of the file. Each half of a split editor has its own.
            place: second ? { ...tab.viewPlace } : tab.viewPlace || (tab.viewPlace = {}),
            focus: () => (body.querySelector('[data-view-focus], button') || element).focus({ preventScroll: true }),
            alive: () => !stop.signal.aborted && isLiveInstance(target) && target.openTabs.includes(tab),
            ends: release => keepForTab(tab, release),
            facts, tools,
            tell(page) { tellInView(view, page); },
            broken(title, hint = '') {
                view.tell({ icon: 'warning', role: 'alert', title, hint: hint || tr('codeStudio.viewerBrokenHint', 'The file is damaged, or this browser does not know the format.'),
                    actions: [['bytes', 'file-binary', tr('codeStudio.viewerShowBytes', 'Show bytes'), () => showFileAs(tab, 'bytes')], downloadAction(tab)] });
            },
            blob: () => loadViewedFile(view),
            fail: err => viewFailed(view, err)
        };
        element.addEventListener('contextmenu', bind(event => {
            event.preventDefault();
            event.stopPropagation();
            showViewMenu(event, view);
        }));
        keepForTab(tab, () => {
            if (element.isConnected) element.remove();
            stop.abort();
        });
        const definition = fileViews.get(name);
        Promise.resolve(callExtension(`view "${name}"`, definition.run, null, view)).catch(err => { if (view.alive()) runWithInstance(target, () => view.fail(err)); });
        return view;
    }

    /* ---- The bar and texts in place of the content ---- */

    function viewTool(id, icon, label, run, { pressed, text = '', keys = '' } = {}) {
        const button = studioButton(text ? 'cs-btn is-small is-ghost' : 'cs-iconbtn is-small', run);
        button.dataset.tool = id;
        button.title = label + (keys ? ` (${keys})` : '');
        if (!text) button.setAttribute('aria-label', label);
        if (pressed !== undefined) button.setAttribute('aria-pressed', String(pressed));
        button.innerHTML = (icon ? csIcon(icon, 14) : '') + (text ? `<span>${esc(text)}</span>` : '');
        return button;
    }

    function viewSeparator() {
        const line = document.createElement('i');
        line.className = 'cs-viewer-line';
        line.setAttribute('aria-hidden', 'true');
        return line;
    }

    const downloadTabFile = tab => downloadFile({ type: 'file', path: tab.path, name: baseName(tab.path) });
    const downloadAction = tab => ['download', 'download', tr('codeStudio.download', 'Download'), () => downloadTabFile(tab)];
    const downloadTool = tab => viewTool('download', 'download', tr('codeStudio.download', 'Download'), () => downloadTabFile(tab));

    // actions: [[id, icon, label, run], ...], the first one is the one to choose.
    function tellInView(view, { icon, title, hint = '', actions = [], role = '' }) {
        const { body } = view;
        const focused = body.contains(document.activeElement);
        body.className = 'cs-viewer-body';
        body.innerHTML = emptyPage(icon, title, hint, {
            role, actions: actions.map(([id, sign, label], index) => `<button type="button" class="cs-btn${index ? '' : ' is-primary'}" data-view-action="${id}">${csIcon(sign, 14)}<span>${esc(label)}</span></button>`).join('')
        });
        actions.forEach(([id, , , run]) => body.querySelector(`[data-view-action="${id}"]`).addEventListener('click', bind(run)));
        if (focused) view.focus();
    }

    /* ---- Loading ---- */

    // The whole file as a Blob of its type, or null when the page says something instead.
    async function loadViewedFile(view) {
        const { tab, target } = view;
        const { size, mime } = tab.problem;
        const name = baseName(tab.path);
        if (!size) {
            view.tell({ icon: 'file', title: tr('codeStudio.viewerEmpty', '{{name}} is empty', { name }), hint: tr('codeStudio.viewerEmptyHint', 'The file has no content yet.') });
            return null;
        }
        if (size > VIEWER.LIMITS.most) {
            view.tell({ icon: 'file-large', title: tr('codeStudio.viewerTooLarge', '{{name}} is too large to show it here', { name }),
                hint: tr('codeStudio.viewerTooLargeHint', '{{size}}. Files of up to {{limit}} can be shown.', { size: formatBytes(size), limit: formatBytes(VIEWER.LIMITS.most) }), actions: [downloadAction(tab)] });
            return null;
        }
        if (size > VIEWER.LIMITS.self && !tab.viewWanted) {
            await new Promise(resolve => {
                view.signal.addEventListener('abort', resolve, { once: true });
                view.tell({ icon: 'file-large', title: tr('codeStudio.viewerLarge', '{{name}} is large', { name }),
                    hint: tr('codeStudio.viewerLargeHint', 'To show it, {{size}} are loaded into this browser.', { size: formatBytes(size) }),
                    actions: [['load', 'eye', tr('codeStudio.viewerLoad', 'Show anyway'), () => { tab.viewWanted = true; resolve(); }], downloadAction(tab)] });
            });
            if (!view.alive()) return null;
        }
        const quit = new AbortController();
        view.signal.addEventListener('abort', () => quit.abort(), { once: true });
        const progress = runWithInstance(target, () => showViewProgress(view, size, () => quit.abort()));
        try {
            const read = await readBytes(target, tab.path, { signal: quit.signal, progress: progress.set });
            if (!read || !view.alive()) return null;
            view.body.replaceChildren();
            return new Blob(read.parts, { type: mime || '' });
        } catch (err) {
            if (view.alive() && quit.signal.aborted) {
                tab.viewWanted = false;
                runWithInstance(target, () => view.tell({ icon: 'file', title: tr('codeStudio.viewerStopped', 'Loading was stopped'), actions: [['load', 'refresh', tr('codeStudio.viewerLoadAgain', 'Load'), () => { tab.viewWanted = true; rebuildFileView(tab); }], downloadAction(tab)] }));
                return null;
            }
            throw err;
        } finally {
            progress.end();
        }
    }

    // A fast answer needs no word about it. A slow one says how far it is and can be stopped.
    function showViewProgress(view, size, stop) {
        let bar = null;
        let last = 0;
        const text = bytes => tr('codeStudio.viewerProgress', '{{done}} of {{size}}', { done: formatBytes(bytes), size: formatBytes(size) });
        const timer = setTimeout(bindInstance(view.target, () => {
            const box = document.createElement('div');
            box.className = 'cs-viewer-wait';
            box.innerHTML = `<span>${esc(tr('codeStudio.openingFile', 'Opening {{name}}…', { name: baseName(view.tab.path) }))}</span>
                <div class="cs-viewer-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(tr('codeStudio.viewerLoading', 'Loading'))}"><i></i></div><span data-view-done></span>`;
            const quit = studioButton('cs-btn is-small', stop);
            quit.textContent = tr('desktop.cancel', 'Cancel');
            box.append(quit);
            view.body.className = 'cs-viewer-body';
            view.body.replaceChildren(box);
            bar = box;
            draw(last);
        }), VIEW_NOTE_DELAY_MS);
        const draw = bytes => {
            if (!bar) return;
            const part = Math.min(100, Math.round(bytes / size * 100));
            const line = bar.querySelector('[role="progressbar"]');
            line.setAttribute('aria-valuenow', part);
            line.firstElementChild.style.width = part + '%';
            bar.querySelector('[data-view-done]').textContent = runWithInstance(view.target, () => text(bytes));
        };
        return {
            set(bytes) { last = bytes; draw(bytes); },
            end() { clearTimeout(timer); if (bar) bar.remove(); }
        };
    }

    // The file could not be read. The tab then says why, exactly like one with a text; with the connection the view comes back.
    function viewFailed(view, err) {
        const { tab } = view;
        if (!view.alive() || (err && err.name === 'AbortError')) return;
        if (!err || (err instanceof Error && !err.status && !err.code && err.name !== 'TypeError')) console.warn('Code Studio: showing a file failed', err);
        const kind = DOC.readErrorKind(err);
        takeReadResult(tab, { problem: { kind: kind === 'missing' ? 'gone' : kind, size: tab.problem.size } });
        showReplacedTab(tab);
    }

    /* ---- Another way to look at the file ---- */

    function showFileAs(tab, name) {
        tab.viewAs = name;
        rebuildFileView(tab);
    }

    // The menu of the page: what the view offers itself, then what every file offers.
    function showViewMenu(event, view) {
        const { tab } = view;
        const name = tabView(tab);
        const item = (id, label, icon, run) => ({ id, label, icon, action: bind(run) });
        const own = view.menu ? view.menu() : [];
        const more = [
            VIEWER.hasSource(tab.path) && item('source', tr('codeStudio.viewerSource', 'Show source'), 'code', () => openAsText(tab.path)),
            tab.problem.kind === 'view' && (name === 'bytes'
                ? item('view', tr('codeStudio.viewerShowView', 'Show as before'), 'eye', () => showFileAs(tab, tab.problem.view))
                : item('bytes', tr('codeStudio.viewerShowBytes', 'Show bytes'), 'file-binary', () => showFileAs(tab, 'bytes'))),
            item('download', tr('codeStudio.download', 'Download'), 'download', () => downloadTabFile(tab))
        ].filter(Boolean);
        openMenu(event, own.length ? [...own.map(entry => item(...entry)), { separator: true }, ...more] : more, { label: baseName(tab.path), title: baseName(tab.path) });
    }

    // Zooming in the menu, the palette and with the keys means the picture when a picture is in front.
    function zoomFileView(step) {
        const tab = activeTab();
        const page = tab && (isBesideTab(tab) || tabView(tab)) && viewPageOf(tab);
        const zoom = page && (page.zoom || (page.view && page.view.zoom));
        if (!zoom) return false;
        zoom(step);
        return true;
    }
