    // The comparison of two versions of a file, as a tab of the kind "diff".
    //
    //   openEditorKind('diff', { key, title, path, left, right, reveal })        opened by the functions in diff-open.js
    //     left, right   sources: { type: 'git', ref, path, repository } | { type: 'file' | 'disk', path } | { type: 'history', id }
    //                   | { type: 'checkpoint', id, path, side: 'before' | 'after' } | { type: 'text', text, label }
    //                   A file on the right is the file itself and can be edited (diff-live.js).
    //     reveal        { line, side: 'a' | 'b' } | 'first' | 'last': where it opens, once
    //
    //     fromLastTime  it comes from the memory of the window: without its version the tab goes away again
    //
    // tab.diff is what is mounted: { live, surface, sides, … }. The parts are: diff-model.js (rules), diff-compare.js (what
    // differs), diff-view.js, diff-rows.js, diff-align.js and diff-overview.js (what one sees), diff-sides.js and diff-live.js
    // (the texts), diff-head.js (the row above and the pages without a text), diff-actions.js (staging, the way to the next one).

    const DIFF_NARROW = 900;      // pixels; below this there is no room for two columns
    const DIFF_TIGHT = 560;       // pixels; below this the numbers move together
    const DIFF_LONG = 200000;     // signs of both texts; from here on they are compared in a step of its own
    const DIFF_WAIT_MS = 180;     // a comparison that is there faster shows no waiting
    const DIFF_HINT_MS = 6000;

    registerEditorKind('diff', { title: diffTitle, icon: tab => (tab.left && tab.right && DIFF.pairKind(tab.left, tab.right) === 'conflict' ? 'compare' : 'diff'), mount: mountDiff });

    // Side by side or in one column: chosen for the window, and what a new window begins with is in the settings.
    function diffMode() {
        return state.diffMode || editorSettings().diffMode;
    }

    function setDiffMode(mode) {
        state.diffMode = mode === 'unified' ? 'unified' : 'split';
        saveState();
        state.openTabs.forEach(tab => { if (tab.kind === 'diff' && tab.diff) tab.diff.fit(); });
    }

    function mountDiff(host, tab) {
        const target = state;
        const cm = target.cmModule;
        const ask = requestsOf(target);
        const stop = new AbortController();
        const kind = DIFF.pairKind(tab.left, tab.right);
        const pair = tab.key;
        const page = diffElement('cs-diff');
        page.tabIndex = -1;
        page.dataset.diffKind = kind;
        const body = diffElement('cs-diff-body');
        const offs = [];
        let left = null;
        let right = null;
        let turn = null;
        let waiting = 0;
        let failed = false;
        let narrow = false;
        let hint = null;
        tab.language = languageForPath((tab.right.path || tab.left.path || tab.path));
        const alive = () => !stop.signal.aborted && ask.here() && target.openTabs.includes(tab) && tab.diff === diff;
        const later = fn => bindInstance(target, fn);

        const sides = {
            a: createDiffSide(tab.left, { signal: stop.signal, take: takeLeft, reload: () => load({ quiet: true }) }),
            b: createDiffSide(tab.right, { signal: stop.signal, take: takeRight, reload: () => load({ quiet: true }) })
        };

        const diff = tab.diff = {
            tab, kind, sides, page, body, surface: null, patch: null,
            live: sides.b.live,
            get left() { return left; },
            get right() { return right; },
            get list() { return diff.surface ? diff.surface.list : []; },
            // The text can be written: it is a file, it was read, and the desktop allows it.
            get writable() { return !!diff.live && !!right && !!right.tab && canWrite(); },
            get narrow() { return narrow; },
            // A file that has come or gone has one text: it stands in one column.
            get single() { return !!left && !!right && left.missing !== right.missing; },
            get unified() { return narrow || diff.single || diffMode() === 'unified'; },
            load, show, fit, tell, hint: showHint, hinted: () => (hint ? hint.id : ''),
            takeSide, focus, reveal, redraw
        };
        const head = mountDiffHead(diff);
        page.append(head.element, body);
        body.addEventListener('contextmenu', later(event => showDiffTextMenu(diff, event)));
        body.addEventListener('wheel', later(event => {
            if (!event.ctrlKey && !event.metaKey) return;
            event.preventDefault();
            adjustEditorZoom(event.deltaY < 0 ? 1 : -1);
        }), { passive: false });
        host.append(page);
        head.draw();

        /* ---- Loading ---- */

        async function load({ quiet = false } = {}) {
            if (tab.path.endsWith('/')) {
                tellFolder(diff);
                return;
            }
            const mine = turn = Symbol();
            const current = () => alive() && turn === mine;
            if (!quiet) {
                clearTimeout(waiting);
                waiting = setTimeout(later(() => { if (current() && !diff.surface) wait(); }), DIFF_WAIT_MS);
            }
            try {
                let broken = null;
                const answers = await Promise.all([sides.a, sides.b].map(side => runWithInstance(target, () => side.load()).catch(err => { broken = broken || err; return null; })));
                if (!current()) return;
                // What Git keeps as a commit is a folder on the disk.
                if (broken && answers[0] && answers[0].submodule) answers[1] = { missing: true, doc: cm.Text.empty };
                else if (broken) throw broken;
                clearTimeout(waiting);
                if (tab.fromLastTime && answers.some(answer => answer.gone)) {
                    runWithInstance(target, () => dropLostVersion(tab));
                    return;
                }
                tab.fromLastTime = false;
                runWithInstance(target, () => {
                    failed = false;
                    [left, right] = answers;
                });
                const ahead = await compareAhead();
                if (current()) runWithInstance(target, () => show(ahead));
            } catch (err) {
                if (!current() || err.name === 'AbortError') return;
                clearTimeout(waiting);
                // What is shown stays when nobody has asked for this look.
                if (quiet && !failed && (diff.surface || diff.patch)) return;
                failed = true;
                runWithInstance(target, () => tell({
                    icon: 'error', role: 'alert', title: tr('codeStudio.diffFailed', 'The versions could not be loaded'), hint: errorText(err),
                    actions: [{ label: tr('codeStudio.tryAgain', 'Try again'), icon: 'refresh', primary: true, run: () => load() }]
                }));
            }
        }

        // Long texts are compared here, and the editors come in the next step: in between the desktop can answer a key or a click.
        async function compareAhead() {
            if (diff.surface || !left.doc || !right.doc || left.doc.length + right.doc.length < DIFF_LONG) return null;
            const ahead = runWithInstance(target, () => compareDocs(cm, ...texts(), compareRule()));
            await new Promise(resolve => setTimeout(resolve));
            return ahead;
        }

        const compareRule = () => ({ blank: editorSettings().diffBlank, ends: !!right.mixed || !!left.mixed });

        function wait() {
            clear();
            body.innerHTML = `<div class="cs-diff-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span><span>${esc(tr('codeStudio.diffLoading', 'Loading both versions…'))}</span></div>`;
        }

        // Both texts are here: the editors, or a sentence that says why there is nothing to compare. ahead: they were compared
        // already, which counts as long as both are still the same.
        function show(ahead = null) {
            const { live } = diff;
            if (live && live.tab && right.tab) right = { ...right, doc: tabDoc(live.tab) || right.doc, tab: live.tab, raw: savedBytes(live.tab) };
            if (kind === 'unstaged' && left.conflicted) {
                tellConflict(diff);
                return;
            }
            if (diff.surface && left.missing === diff.surface.leftMissing && right.missing === diff.surface.rightMissing && !unreadable()) {
                const [a, b] = texts();
                diff.surface.takeOld(a);
                // The file may have got another tab: one that was opened with text of last time, or after a file was replaced.
                if (!live || right.missing || !diff.surface.editors.b.state.doc.eq(b)) diff.surface.takeNew(b, null, false);
                diff.surface.allowEdits(diff.writable);
                if (!diff.surface.changesNow().length && !page.contains(document.activeElement)) showEmpty();
                redraw();
                return;
            }
            if (unreadable()) {
                showEmpty();
                return;
            }
            const { blank, ends } = compareRule();
            const [a, b] = texts();
            const compared = ahead && ahead.a === a && ahead.b === b && ahead.blank === blank && ahead.ends === ends ? ahead : compareDocs(cm, a, b, { blank, ends });
            if (DIFF.isTooMuch(compared.list, left.doc.length, right.doc.length)) {
                showPatch();
                return;
            }
            const asked = tab.reveal;
            if (!compared.list.length && !(asked && asked.stay) && !(diff.live && tab.diffKept && tab.diffKept.edited)) {
                showEmpty();
                return;
            }
            build(compared, { blank, ends });
        }

        // The two texts in the order in which they are shown. Of a file that is gone the old one is the one to read.
        const texts = () => (right.missing ? [right.doc, left.doc] : [left.doc, right.doc]);

        const unreadable = () => !!DIFF.emptyReason(left, right, { equal: false });

        function showEmpty() {
            const { diffBlank: blank } = editorSettings();
            const reason = DIFF.emptyReason(left, right, { equal: true, blank: blank && !left.doc.eq(right.doc) });
            if (reason.why === 'large') showPatch();
            else tellDiffReason(diff, reason);
        }

        // Too much for two editors: the text that Git writes, only to read.
        function showPatch() {
            clear();
            diff.patch = mountDiffPatch(body, diff);
            redraw();
        }

        function build(compared, { blank, ends }) {
            const kept = tab.diffKept;
            clear();
            narrow = page.clientWidth > 0 && page.clientWidth < DIFF_NARROW;
            tighten();
            diff.surface = mountDiffViews(body, {
                tab, live: right.missing ? null : diff.live, compared, blank, ends, hide: editorSettings().diffFold, unified: diff.unified, single: diff.single, gone: right.missing, acts: diffActs(diff),
                names: diffLabels(), kept: kept && kept.keep, onAct: (id, key, button) => runDiffAct(diff, id, key, button), onChange: changed, onMove: head.place
            });
            Object.assign(diff.surface, { leftMissing: left.missing, rightMissing: right.missing });
            diff.surface.allowEdits(diff.writable);
            showReviewInDiff(diff);
            showNotes();
            if (activeTab() === tab) syncFindWidget();
            reveal(tab.reveal, kept && kept.keep);
            tab.reveal = null;
            redraw();
            if (page.contains(document.activeElement) || (document.activeElement === document.body && activeTab() === tab)) focus();
        }

        function diffLabels() {
            const names = diffNames(tab, left, right);
            const file = baseName(tab.path);
            return { ...names, a: `${file}, ${names.a}`, b: `${file}, ${names.b}` };
        }

        // The place it was asked for, else the one of before, else the first change.
        function reveal(asked, keep) {
            const { surface } = diff;
            if (!surface) return;
            const { list } = surface;
            if (asked && asked.text !== undefined) asked = { side: asked.side, line: placeOfLines(asked.side === 'a' ? left.doc.toString() : right.doc.toString(), asked.text) };
            if (asked === 'last' && list.length) surface.goToChange(list[list.length - 1], { focus: false });
            else if (asked && asked.line !== undefined) surface.goTo(asked.side === 'a' ? DIFF.lineAcross(list, asked.line, 'a') : asked.line, { focus: false });
            else if (keep && keep.top && asked !== 'first') surface.keepLine(keep.top);
            else if (list.length) surface.goToChange(list[0], { focus: false, y: 'nearest' });
        }

        /* ---- Another text on one side ---- */

        function takeRight(doc, changes, undone) {
            if (!right) return;
            right = { ...right, doc, tab: diff.live ? diff.live.tab : right.tab, raw: undefined };
            if (diff.surface) diff.surface.takeNew(doc, changes, undone);
            else if (!diff.patch) show();
        }

        function takeLeft(doc) {
            if (!left) return;
            left = { ...left, doc };
            if (diff.surface) diff.surface.takeOld(doc);
            else if (!diff.patch) show();
        }

        // Git has another text now, and it is known which: the one that was just handed over.
        function takeSide(side, answer) {
            const next = sides[side].now({ ...(side === 'a' ? left : right), ...answer, doc: null });
            if (side === 'a') left = next;
            else right = next;
            turn = null; // An answer that is on its way may still be the one of before.
            show();
        }

        function changed() {
            if (tab.preview && diff.live && diff.live.open && diff.live.tab.modified) keepTab(tab);
            clearHint();
            redraw();
            if (state.findOpen && activeTab() === tab) scheduleFindRefresh();
        }

        function redraw() {
            head.draw();
        }

        /* ---- One column or two ---- */

        // Not a container query: with one around them the editors would work out all of their styles anew inside of every layout,
        // which costs a third of the time of scrolling.
        function tighten() {
            page.classList.toggle('is-tight', page.clientWidth > 0 && page.clientWidth < DIFF_TIGHT);
        }

        function fit() {
            const width = page.clientWidth;
            if (!width) return;
            narrow = width < DIFF_NARROW;
            if (diff.surface && diff.surface.unified !== diff.unified) {
                const inside = page.contains(document.activeElement);
                diff.surface.changesNow();
                const { compared } = diff.surface;
                keep();
                build(compared, { blank: editorSettings().diffBlank, ends: !!right.mixed || !!left.mixed });
                if (inside) focus();
            }
            redraw();
        }

        function applySettings() {
            const { surface } = diff;
            if (!surface) {
                if (left && right && !diff.patch) show();
                return;
            }
            const { diffBlank: blank, diffFold: hide, wordWrap } = editorSettings();
            if (surface.blank !== blank) surface.set({ blank });
            if (surface.hide !== hide) surface.set({ hide });
            surface.setWrap(wordWrap);
            if (surface.unified !== diff.unified) fit();
            redraw();
        }

        /* ---- Pages without a text ---- */

        function clear() {
            clearTimeout(waiting);
            clearHint();
            if (diff.surface) diff.surface.dispose();
            if (diff.patch) diff.patch.dispose();
            diff.surface = diff.patch = null;
            body.replaceChildren();
            delete body.dataset.diffMode;
        }

        // told: what the buttons depend on. With another answer the page is made again.
        function tell({ icon, title, hint: text = '', actions = [], role = 'status', told }) {
            const inside = page.contains(document.activeElement);
            clear();
            diff.toldWith = told;
            body.innerHTML = emptyPage(icon, title, text, { role, actions: ' ' });
            const row = body.querySelector('.cs-empty-actions');
            row.replaceChildren(...actions.filter(Boolean).map(({ label, icon: sign, primary, run }) => {
                const button = studioButton('cs-btn' + (primary ? ' is-primary' : ''), run);
                button.innerHTML = (sign ? csIcon(sign, 14) : '') + `<span>${esc(label)}</span>`;
                return button;
            }));
            if (inside) focus();
            redraw();
        }

        // One sentence at the lower edge, with a way to go on: the last change of a file, the next file.
        function showHint({ text, keys = '', label = '', run = null, id = '' }) {
            clearHint();
            const element = diffElement('cs-diff-hint');
            element.setAttribute('role', 'status');
            element.innerHTML = `<span>${esc(text)}</span>`;
            if (run) {
                const button = studioButton('cs-btn is-small', () => { clearHint(); run(); });
                button.innerHTML = `<span>${esc(label)}</span>${keys ? `<kbd>${esc(keys)}</kbd>` : ''}`;
                element.append(button);
            }
            body.append(element);
            hint = { id, element, timer: setTimeout(clearHint, DIFF_HINT_MS) };
        }

        function clearHint() {
            if (!hint) return;
            clearTimeout(hint.timer);
            hint.element.remove();
            hint = null;
        }

        // What the tab of the file has to say (another text on disk, a save that failed) is said here too.
        function showNotes() {
            const file = diff.live && diff.live.tab;
            if (!file) return;
            file.hosts = [...(file.hosts || []).filter(element => element.isConnected && element !== body), body];
            renderTabNotice(file);
        }

        function focus() {
            if (diff.surface) diff.surface.focus();
            else (body.querySelector('.cs-empty-actions button, [tabindex="0"]') || page).focus({ preventScroll: true });
        }

        function keep() {
            if (!diff.surface || !left || !right || tab.key !== pair) return; // The tab is for another pair already.
            const { surface } = diff;
            tab.diffKept = {
                key: pair, left, right: right.missing ? right : { ...right, doc: surface.editors.b.state.doc }, edited: !!diff.live && !surface.changesNow().length, keep: surface.keep()
            };
        }

        /* ---- What happens around it ---- */

        offs.push(on('git-status', () => {
            head.draw();
            if ([sides.a, sides.b].some(side => side.stale === 'git')) load({ quiet: true });
        }));
        offs.push(on('file-save', ({ path }) => {
            if ([sides.a, sides.b].some(side => side.stale === 'disk' && side.source.path === path)) load({ quiet: true });
        }));
        offs.push(on('file-disk', ({ path }) => {
            if ([sides.a, sides.b].some(side => side.stale === 'disk' && side.source.path === path)) load({ quiet: true });
        }));
        offs.push(on('settings', applySettings));
        offs.push(on('file-open', ({ tab: file }) => { if (diff.live && diff.live.tab === file) showNotes(); }));
        const sizes = new ResizeObserver(later(() => {
            tighten();
            if (alive() && (page.clientWidth < DIFF_NARROW) !== narrow) fit();
        }));
        sizes.observe(page);

        // What was here before stands there at once, and is looked at again behind it.
        const kept = tab.diffKept && tab.diffKept.key === tab.key ? tab.diffKept : null;
        const known = sides.b.known();
        if (kept && (!diff.live || known)) {
            left = sides.a.known() || kept.left;
            right = known || kept.right;
            if (sides.a.source.type !== 'file') sides.a.now(left);
            if (!diff.live) sides.b.now(right);
            show();
            load({ quiet: true });
        } else {
            tab.diffKept = null;
            load();
        }

        return {
            focus, find: () => (diff.surface || tab.patchView ? openFindWidget(false) : false), replace: () => (diff.surface ? openFindWidget(true) : false), editor: name => runDiffCommand(diff, name), step: step => goInDiff(diff, step),
            dispose() {
                keep();
                stop.abort();
                clear();
                offs.forEach(off => off());
                sizes.disconnect();
                if (diff.live && diff.live.tab) diff.live.tab.hosts = (diff.live.tab.hosts || []).filter(element => element !== body);
                Object.values(sides).forEach(side => side.dispose());
                if (tab.diff === diff) tab.diff = null;
                tab.views = [];
                tab.focusedView = null;
            }
        };
    }

    /* ---- Commands of an editor in a comparison ---- */

    const DIFF_OLD_COMMANDS = ['selectNextOccurrence'];

    function runDiffCommand(diff, name) {
        const { surface, live, tab } = diff;
        if (!surface) return false;
        if (name === 'undo' || name === 'redo') return !!live && diff.writable && live[name]();
        const view = tab.focusedView || surface.editors.b;
        const cm = state.cmModule;
        if (typeof cm[name] !== 'function' || ((view !== surface.editors.b || !diff.writable) && !DIFF_OLD_COMMANDS.includes(name))) return false;
        if (name === 'foldCode') return false;
        if (name === 'unfoldCode') return surface.openFoldNear();
        view.focus();
        return cm[name](view);
    }
