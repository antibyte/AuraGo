    // The side of a comparison that is a file: it is the text of the file's tab and not a copy of it. What is typed in the
    // comparison goes into the tab in the same step and comes back from there when somebody else changes it: the editor beside
    // it, a save that formats, "replace in all files", undo. The history of undo is the one of the tab.
    //
    //   const live = createDiffLive(path, { take(doc, changes, undone), reload() });
    //   live.known()               the same as load() where the file is open and nothing has to be read, else null
    //   await live.load()          { doc } or what the source of a comparison answers when there is no text
    //   live.edit(transaction)     a change that was made in the comparison
    //   live.undo(), live.redo()   as in the editor of the file
    //   live.tab                   the tab; a file that is not open has one that is in no strip
    //
    // Without a tab in the strip the text is only looked at. The first edit puts the tab there, in the background: from then on
    // there is text of the user, and everything that looks after such text (unsaved mark, question before closing, conflict with
    // the disk) sees it. take() is never called for a change that came from the comparison itself.

    function openFileTab(path) {
        return state.openTabs.find(tab => isSourceTab(tab) && tab.path === path) || null;
    }

    // The tab with the text of a file. One that shows its source as a picture has none, so the text is read for the comparison
    // alone, until somebody types there.
    function comparableTab(path) {
        const tab = openFileTab(path);
        return tab && tab.problem && tab.problem.kind === 'view' && VIEWER.hasSource(path) ? null : tab;
    }

    // The file that a comparison edits, for commands that work on a file: saving, undo. null for every other tab.
    function comparedTab(tab) {
        const live = tab && tab.kind === 'diff' && tab.diff && tab.diff.live;
        return live && live.tab && state.openTabs.includes(live.tab) ? live.tab : null;
    }

    function createDiffLive(path, { take, reload }) {
        const target = state;
        const ask = requestsOf(target);
        const offs = [];
        let gone = false;
        let own = false;     // The change that is on its way comes from the comparison.
        let undone = false;  // It is an undo or redo that was asked for there.
        let passed = [];     // The changes that the tab has taken over from there.
        let twins = [];      // Two documents with the same text, that of the comparison and that of the tab.
        let look = null;
        // What a tab that is in no strip was made from. It is there whenever putInStrip() finds a picture: a tab only leaves the
        // strip or enters it together with renderEditor(), which mounts the comparison anew, so its text was read here.
        let read = null;
        let later = 0;
        const alive = () => !gone && ask.here();
        const inStrip = () => !!live.tab && target.openTabs.includes(live.tab);

        // What this side is for the comparison.
        function answerOf(tab) {
            const label = tr('codeStudio.fileNow', 'File now');
            if (tab.problem) {
                const { kind } = tab.problem;
                if (kind === 'gone') return { label, missing: true };
                if (kind === 'binary' || kind === 'view') return { label, binary: true, size: tab.size };
                if (kind === 'too-large') return { label, truncated: true, size: tab.size };
                throw new Error(readProblemLine(tab, tab.problem));
            }
            return { label, doc: tabDoc(tab), raw: savedBytes(tab), mixed: !!tab.mixed, tab };
        }

        // The answer that is there without asking anybody: the text of an open tab. null when it has to be read first.
        function known() {
            const open = comparableTab(live.path);
            if (!open || tabIsUnread(open) || !tabDoc(open)) return null;
            live.tab = open;
            lookAgain(); // A tab behind the others may be older than the disk.
            return answerOf(open);
        }

        async function load() {
            const open = comparableTab(live.path);
            if (open && tabIsUnread(open)) await readUnreadTab(target, open);
            else if (!open) {
                const from = live.path;
                const { read: answer, draft } = await readWithDraft(target, from, true);
                if (!alive() || !answer) throw new DOMException('The comparison is gone', 'AbortError');
                if (from !== live.path) return load(); // The file was renamed meanwhile.
                return runWithInstance(target, () => {
                    // It was opened in the meantime, or somebody has typed in the text of before.
                    const now = comparableTab(from);
                    if (now) live.tab = now;
                    else if (draft) takeUnsaved(from, answer, draft);
                    else takeRead(from, answer.gone ? { gone: true } : answer);
                    return tabIsUnread(live.tab) ? load() : answerOf(live.tab);
                });
            }
            if (!alive()) throw new DOMException('The comparison is gone', 'AbortError');
            return runWithInstance(target, () => {
                live.tab = comparableTab(live.path);
                return live.tab ? answerOf(live.tab) : load();
            });
        }

        function takeRead(from, answer) {
            read = answer;
            live.tab = tabFromRead(from, answer);
        }

        // Text of last time that was never saved is the one of the file, and it gets its tab at once: nobody shall find it by
        // accident, and nothing that is typed here may take the place of its copy.
        function takeUnsaved(from, answer, draft) {
            const picture = openFileTab(from);
            if (!picture) {
                live.tab = tabFromDraft(from, answer, draft);
                putInStrip();
                return;
            }
            takeDraft(picture, draft);
            takeDiskState(picture, answer);
            showReplacedTab(picture);
            live.tab = picture;
        }

        // Whoever has this comparison open in another window or pane, and the strip itself, learn about the tab.
        function putInStrip() {
            const { tab } = live;
            const other = openFileTab(tab.path);
            if (other && other !== tab && !comparableTab(tab.path)) {
                showSourceInPlace(other, read);
                live.tab = other;
                emit('file-open', { tab: other, path: other.path, restored: true });
                return;
            }
            if (other) {
                live.tab = other;
                return;
            }
            tab.preview = false;
            if (VIEWER.hasSource(tab.path)) tab.asText = true;
            target.openTabs.push(tab);
            rememberRecentFile(tab.path);
            renderTabs();
            saveState();
            emit('file-open', { tab, path: tab.path, restored: true });
        }

        // transactions: those of the editor in the comparison, in their order. Each stays one, so typing is one step of undo and
        // a paste another.
        function edit(transactions, doc) {
            const cm = target.cmModule;
            if (!live.tab) return false;
            putInStrip();
            const { tab } = live;
            const steps = transactions.filter(transaction => transaction.docChanged);
            own = true;
            passed = [];
            try {
                if (isSame(transactions[0].startState.doc, tabDoc(tab))) steps.forEach(transaction => {
                    const annotations = [cm.isolateHistory, cm.Transaction.addToHistory].flatMap(type => {
                        const value = transaction.annotation(type);
                        return value === undefined ? [] : [type.of(value)];
                    });
                    applyTabChanges(tab, transaction.changes, transaction.annotation(cm.Transaction.userEvent) || 'input', { joined: true, annotations });
                });
            } finally {
                own = false;
            }
            // The same changes in the same text: nothing has to be compared, which would take longer than the key itself.
            if (passed.length === steps.length && steps.every((transaction, index) => transaction.changes === passed[index])) twins = [doc, tabDoc(tab)];
            else keepSame(doc);
            return true;
        }

        function isSame(doc, now) {
            if (doc === now || (doc === twins[0] && now === twins[1])) return true;
            if (!doc || !now || !doc.eq(now)) return false;
            twins = [doc, now];
            return true;
        }

        // A change that somebody asks for beside the text (the old lines come back): one step of undo, and the comparison takes
        // it over like every change of the tab.
        function change(changes, userEvent) {
            if (!live.tab || live.tab.problem) return false;
            putInStrip();
            return applyTabChanges(live.tab, changes, userEvent);
        }

        // Both texts have to be the same after every step. Something in the tab that changes an edit on its way wins.
        function keepSame(doc) {
            const now = tabDoc(live.tab);
            if (now && !isSame(doc, now)) take(now, null, false);
        }

        function history(name) {
            if (!inStrip()) return false;
            undone = true;
            try {
                return (name === 'undo' ? undoTab : redoTab)(live.tab);
            } finally {
                undone = false;
            }
        }

        // A file that nobody has open is looked at again when Git was, or when the window comes to the front.
        async function lookAgain() {
            if (inStrip()) {
                // The disk is not asked twice in a row, but the last word of Git is followed.
                clearTimeout(later);
                later = setTimeout(bind(() => { if (alive() && inStrip()) checkShownTabs(); }), Math.max(0, (live.tab.checkedAt || 0) + DISK_CHECK_GAP_MS - Date.now()));
            }
            if (!live.tab || inStrip() || look) return;
            const { tab } = live;
            const mine = look = Symbol();
            try {
                const answer = await readTabFile(target, tab.path, true);
                if (!alive() || look !== mine || live.tab !== tab || !answer) return;
                runWithInstance(target, () => {
                    if (inStrip()) {
                        // Somebody has begun to type while the answer was on its way.
                        if (!tab.pathMutation && !tab.pendingSave) takeDiskState(tab, answer);
                        return;
                    }
                    if (answer.problem && !answer.file) return; // The connection broke; what is shown stays.
                    const fresh = tabFromRead(tab.path, answer);
                    if (!!fresh.problem || !!tab.problem) {
                        if (!fresh.problem || !tab.problem || fresh.problem.kind !== tab.problem.kind) reload();
                        return;
                    }
                    if (fresh.mixed !== tab.mixed) {
                        reload();
                        return;
                    }
                    live.tab = fresh;
                    read = answer;
                    const doc = tabDoc(fresh);
                    if (!doc.eq(tabDoc(tab))) take(doc, null, false);
                });
            } catch (_) {
                // Nobody has asked for this look.
            } finally {
                if (look === mine) look = null;
            }
        }

        offs.push(on('file-change', ({ tab, changes }) => {
            if (tab !== live.tab) return;
            if (own) {
                passed.push(changes);
                return;
            }
            if (tab.problem) {
                reload();
                return;
            }
            take(tabDoc(tab), changes || null, undone);
        }));
        // The file was opened as a tab of its own: that one counts from now on.
        offs.push(on('file-open', ({ tab }) => {
            if (!isSourceTab(tab) || tab.path !== live.path || tab === live.tab || tab !== comparableTab(live.path)) return;
            if (tab.problem || !live.tab || live.tab.problem || tab.mixed !== live.tab.mixed) {
                reload();
                return;
            }
            const before = tabDoc(live.tab);
            live.tab = tab;
            const doc = tabDoc(tab);
            if (!doc.eq(before)) take(doc, null, false);
        }));
        // The same lines, and other bytes on the disk.
        offs.push(on('file-disk', ({ tab, ends }) => { if (ends && tab === live.tab) reload(); }));
        offs.push(on('git-status', () => { lookAgain(); }));

        const live = {
            path, tab: null, load, known, edit, change, lookAgain,
            undo: () => history('undo'),
            redo: () => history('redo'),
            get open() { return inStrip(); },
            dispose() {
                gone = true;
                clearTimeout(later);
                offs.forEach(off => off());
            }
        };
        return live;
    }

    // The tabs whose text a comparison on the screen shows: they are looked after like those that are shown themselves.
    function tabIsCompared(tab) {
        return state.openTabs.some(item => item.kind === 'diff' && item.diff && item.diff.live && item.diff.live.tab === tab);
    }
