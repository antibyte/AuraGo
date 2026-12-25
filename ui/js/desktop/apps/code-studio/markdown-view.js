    // The page beside a Markdown text. After every pause of whoever types only the blocks that changed are drawn, in slices,
    // so neither the keys nor the page stand still; everything else keeps its element, its selection and its place. How a
    // block becomes elements is in markdown-render.js, how both sides scroll together in markdown-scroll.js.

    const MARKDOWN_SLICE_MS = 9;

    registerBesideView('markdown', page => {
        const { target, body, tab } = page;
        const parts = markdownParts();
        const model = window.CodeStudioMarkdownModel;
        const stop = new AbortController();
        body.classList.add('is-markdown');
        if (!parts) {
            const plain = Object.assign(document.createElement('pre'), { className: 'cs-viewer-plain', tabIndex: 0 });
            body.append(plain);
            return { update: text => { plain.textContent = text; } };
        }
        const strip = document.createElement('div');
        strip.className = 'cs-viewer-strip';
        strip.hidden = true;
        const scroller = document.createElement('div');
        scroller.className = 'cs-markdown';
        scroller.tabIndex = 0;
        scroller.dataset.viewFocus = '';
        scroller.dataset.viewScroll = '';
        scroller.setAttribute('role', 'document');
        scroller.setAttribute('aria-label', besideTitle(tab.path));
        const sheet = document.createElement('div');
        sheet.className = 'cs-markdown-page';
        sheet.dir = 'auto';
        scroller.append(sheet);
        body.append(strip, scroller);

        // Which pictures from the Internet may load is remembered for the file while the window is open.
        const allowed = target.markdownRemote || (target.markdownRemote = new Set());
        const allowedKey = () => `${target.workspaceId}:${tab.path}`;
        const view = page.markdown = {
            page, scroller, sheet, target, signal: stop.signal, document: null, units: [], references: {},
            places: new WeakMap(), links: new WeakMap(), anchors: new WeakMap(),
            pictures: new Map(), sizes: new Map(), addresses: [], queue: [], running: 0,
            hosts: new Set(), waiting: new Map(), remote: allowed.has(allowedKey()),
            path: () => tab.path,
            picturesChanged: () => sync.moved()
        };
        const sync = createMarkdownScroll(view);
        let timer = 0;

        /* ---- Drawing ---- */

        const drawStrip = () => {
            for (const holder of view.waiting.keys()) if (!holder.isConnected) view.waiting.delete(holder);
            const hosts = [...new Set([...view.waiting.values()].map(place => place.target.host))];
            strip.hidden = !hosts.length || view.stripClosed;
            if (strip.hidden) return;
            const names = hosts.slice(0, 3).join(', ') + (hosts.length > 3 ? ', …' : '');
            strip.innerHTML = `${csIcon('image', 14)}<span>${esc(tr('codeStudio.markdownRemote', 'Pictures from the Internet: {{hosts}}', { hosts: names }))}</span>
                <button type="button" class="cs-btn is-small" data-markdown-load>${esc(tr('codeStudio.markdownRemoteLoad', 'Load pictures'))}</button>
                <button type="button" class="cs-iconbtn is-small" data-markdown-later title="${esc(tr('desktop.close', 'Close'))}" aria-label="${esc(tr('desktop.close', 'Close'))}">${csIcon('close', 14)}</button>`;
        };
        const loadRemote = () => {
            allowed.add(allowedKey());
            loadRemoteMarkdownPictures(view);
            strip.hidden = true;
        };

        const draw = () => {
            clearTimeout(timer);
            const { blocks, references } = view.document;
            const known = new Map(view.units.map(unit => [unit.blocks[0], unit]));
            view.references = references;
            view.settled = false;
            const next = model.unitsOf(blocks).map(list => {
                const old = known.get(list[0]);
                return old && old.element && old.blocks.length === list.length && old.blocks.every((block, index) => block === list[index]) ? old : { blocks: list, element: null, old: null, marks: [] };
            });
            const first = !view.units.length;
            const kept = new Set(next.map(unit => unit.element));
            const rests = Array.from(sheet.children).filter(element => !kept.has(element));
            const fresh = next.filter(unit => !unit.element);
            // As many blocks as before: each takes the place of one, so that nothing on the page moves meanwhile.
            if (rests.length === fresh.length) fresh.forEach((unit, index) => { unit.old = rests[index]; });
            else rests.forEach(element => element.remove());
            view.units = next;
            const step = bindInstance(target, () => {
                const until = performance.now() + MARKDOWN_SLICE_MS;
                let after = null;
                let done = true;
                for (const unit of next) {
                    if (!unit.element) {
                        if (performance.now() > until) { done = false; break; }
                        Object.assign(unit, renderMarkdownUnit(view, unit.blocks));
                        if (unit.old) {
                            keepOpenDetails(unit.old, unit.element);
                            unit.old.replaceWith(unit.element);
                            unit.old = null;
                        }
                    }
                    if (unit.element.previousElementSibling !== after || unit.element.parentElement !== sheet) sheet.insertBefore(unit.element, after ? after.nextSibling : sheet.firstChild);
                    after = unit.element;
                }
                if (!done) {
                    sync.moved();
                    timer = setTimeout(step, 0);
                    return;
                }
                view.settled = true;
                scroller.removeAttribute('aria-busy');
                sheet.classList.toggle('is-empty', !next.length);
                if (!next.length) sheet.dataset.empty = tr('codeStudio.markdownEmpty', 'There is nothing to show yet.');
                drawStrip();
                sync.moved();
                if (!tab.anchor) return;
                showMarkdownAnchor(view, tab.anchor);
                tab.anchor = '';
            });
            if (first && next.length > 200) scroller.setAttribute('aria-busy', 'true');
            step();
        };
        // What somebody has unfolded stays open while the text in it changes.
        const keepOpenDetails = (old, fresh) => {
            const before = old.querySelectorAll('details');
            fresh.querySelectorAll('details').forEach((details, index) => { if (before[index]) details.open = before[index].open; });
        };

        /* ---- Clicks and keys ---- */

        const follow = (link, event) => {
            const goal = view.links.get(link);
            if (!goal) return;
            if (goal.kind === 'web' || goal.kind === 'mail') return; // The browser does it, in a page of its own.
            event.preventDefault();
            if (goal.kind === 'anchor' || (goal.path === view.path() && !goal.line)) showMarkdownAnchor(view, goal.anchor || 'top');
            else openMarkdownFile(view, goal, event.ctrlKey || event.metaKey || event.button === 1);
        };
        sheet.addEventListener('click', bind(event => {
            const element = event.target;
            const waiting = element.closest('[data-markdown-remote]');
            const link = element.closest('a');
            if (waiting) {
                event.preventDefault();
                loadRemote();
            } else if (link) follow(link, event);
            else if (element.matches('[data-markdown-task]')) {
                event.preventDefault(); // The text decides what the box shows.
                toggleMarkdownTask(view, element);
            }
        }));
        sheet.addEventListener('auxclick', bind(event => {
            const link = event.target.closest('a');
            if (link && event.button === 1) follow(link, event);
        }));
        sheet.addEventListener('keydown', bind(event => {
            const link = event.key === 'Enter' && event.target.closest('a');
            if (!link || link.href) return;
            follow(link, event);
        }));
        sheet.addEventListener('dblclick', bind(event => {
            if (event.target.closest('a, button, input, summary, .cs-markdown-code')) return;
            const line = markdownLineOf(view, event.target);
            if (line >= 0) showMarkdownSource(view, line);
        }));
        strip.addEventListener('click', bind(event => {
            if (event.target.closest('[data-markdown-load]')) loadRemote();
            if (event.target.closest('[data-markdown-later]')) { view.stripClosed = true; strip.hidden = true; }
        }));
        scroller.addEventListener('contextmenu', bind(event => {
            const link = event.target.closest('a[href]');
            if (link || String(document.getSelection())) return; // The menu of the browser copies both.
            event.preventDefault();
            event.stopPropagation();
            const together = editorSettings().markdownScroll;
            openMenu(event, [
                { id: 'source', label: tr('codeStudio.markdownShowSource', 'Show in the text'), icon: 'code', action: bind(() => showMarkdownSource(view, Math.max(0, markdownLineOf(view, event.target)))) },
                { id: 'scroll', label: tr('codeStudio.markdownScroll', 'Scroll text and preview together'), icon: 'link', checked: together, action: bind(() => updateEditorSettings({ markdownScroll: !together })) },
                { separator: true },
                { id: 'pictures', label: tr('codeStudio.markdownPicturesAgain', 'Load pictures again'), icon: 'refresh', action: bind(() => { forgetMarkdownPictures(view); redrawAll(); }) },
                ...(view.waiting.size ? [{ id: 'remote', label: tr('codeStudio.markdownRemoteMenu', 'Load pictures from the Internet'), icon: 'image', action: bind(loadRemote) }] : [])
            ], { label: besideTitle(tab.path) });
        }));

        const redrawAll = () => {
            view.units = [];
            draw();
        };

        return {
            update(text) {
                view.document = view.document ? parts.reader.update(view.document, text) : parts.reader.parse(text);
                if (view.path() !== view.drawnPath) {
                    // Links and pictures start from the folder of the file.
                    if (view.drawnPath && parentPath(view.drawnPath) !== parentPath(view.path())) {
                        forgetMarkdownPictures(view);
                        view.units = [];
                    }
                    view.drawnPath = view.path();
                }
                draw();
            },
            settings: () => sync.moved(),
            shown: () => sync.shown(),
            focus: () => scroller.focus({ preventScroll: true }),
            destroy() {
                clearTimeout(timer);
                stop.abort();
                sync.destroy();
                forgetMarkdownPictures(view);
                body.replaceChildren();
            }
        };
    });

    /* ---- Where things lead ---- */

    // The line in the text an element comes from, counted from 0; -1 for the empty room around the page.
    function markdownLineOf(view, element) {
        for (let at = element; at && at !== view.scroller; at = at.parentElement) {
            const place = view.places.get(at);
            if (place) return place.block.start + place.line;
            const unit = at.parentElement === view.sheet && view.units.find(item => item.element === at);
            if (unit) return unit.blocks[0].start; // It is HTML of the file.
        }
        return -1;
    }

    function showMarkdownSource(view, line) {
        const text = view.page.textTab();
        if (text && tabIsShown(text)) selectOpenTab(text);
        if (text && activeTab() === text) jumpToLine(line + 1, 1, true);
        else openAsText(view.path(), () => jumpToLine(line + 1, 1, true));
    }

    function openMarkdownFile(view, { path, line, anchor }, beside) {
        // A Markdown file opens the way this one is read: as a page. Everything else opens as it always does.
        if (!line && !beside && VIEWER.besideOf(path) === 'markdown') return openMarkdownPage(state, path, anchor);
        if (beside) return openToSide(path);
        // It takes the place of the text, so the page with the link stays in sight.
        if (state.splitMode && tabIsShown(view.page.tab)) focusSplitPane(state.splitPrimaryTab === view.page.tab ? 'secondary' : 'primary');
        return openFile(path, true, line ? () => jumpToLine(line, 1, true) : undefined);
    }

    async function openMarkdownPage(target, path, anchor) {
        if (await DOC.fileIsGone(path, WORKSPACE_ROOT, folder => runAsyncStep(target, () => apiClient.files(folder)))) {
            if (isLiveInstance(target)) runWithInstance(target, () => flashStatus(readProblemLine({ path }, { kind: 'gone' }), 8000));
            return;
        }
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => {
            const tab = openEditorKind('beside', { key: path, path, anchor });
            const view = tab && tab.viewPage && tab.viewPage.markdown;
            if (view && view.settled && tab.anchor) {
                tab.anchor = '';
                showMarkdownAnchor(view, anchor);
            }
            saveState();
        });
    }

    // Names of the file itself come first, then those the headings have, as on GitHub.
    function showMarkdownAnchor(view, name) {
        const { sheet, scroller } = view;
        const wanted = name.toLowerCase();
        let element = Array.from(sheet.querySelectorAll('*')).find(item => (view.anchors.get(item) || '').toLowerCase() === wanted);
        if (!element) {
            const used = new Map();
            element = Array.from(sheet.querySelectorAll('h1, h2, h3, h4, h5, h6')).find(heading => window.CodeStudioMarkdownModel.headingSlug(heading.textContent, used) === wanted);
        }
        if (!element && wanted !== 'top') {
            flashStatus(tr('codeStudio.markdownNoAnchor', 'This page has no place called {{name}}.', { name }), 6000);
            return;
        }
        for (let at = element; at && at !== sheet; at = at.parentElement) if (at.localName === 'details') at.open = true;
        const top = element ? element.getBoundingClientRect().top - scroller.getBoundingClientRect().top : -scroller.scrollTop;
        const scale = scroller.getBoundingClientRect().height / scroller.offsetHeight || 1;
        scroller.scrollTop += top / scale - 12;
        scroller.focus({ preventScroll: true });
    }

    // The box in the page is a sign in the text: a click changes the text, as one step that can be undone.
    function toggleMarkdownTask(view, box) {
        const line = markdownLineOf(view, box);
        const text = view.page.textTab();
        if (!canWrite()) return flashStatus(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'));
        if (!text) return flashStatus(tr('codeStudio.markdownTaskClosed', 'Open the text of this file to tick tasks off.'), 6000);
        const lines = editorValue(text).split('\n');
        // The browser has turned the box already when the click arrives. While somebody types, the page is a moment behind:
        // then the click may find no such task in the line, and nothing happens.
        const next = window.CodeStudioMarkdownModel.toggledTask(lines[line] || '', !box.checked);
        if (!next) return undefined;
        lines[line] = next;
        applyTabChanges(text, textChanges(text, lines.join('\n')), 'input');
        view.page.changed(true);
        return undefined;
    }
