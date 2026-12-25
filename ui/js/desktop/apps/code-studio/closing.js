    // Closing tabs and windows, and everything else that takes text off the screen. One rule holds for all of them: text goes
    // only when it is on disk, or when the user has seen this very text named in a question and has given it up. Whoever waits
    // for anything after the question, a save, a connection, another question, asks again afterwards for what is there then.
    //
    // What runs and ends with the window or its workspace, Aura's task or a debugged program, is asked about in the same question.
    //
    //   await textMayGo(target, () => tabs, { question, given, all, failed, way })
    //       True when the text of the tabs may go at this moment; what follows without another await is safe. The tabs are
    //       named again after every wait. question(dirty) returns the texts for askUnsaved(). given remembers what was given up:
    //       hand in the same Map to ask only about what is newer. all: the whole window goes, so older questions end. failed() is
    //       called when the user wanted to save and it did not work. way: { closing } or { next } for registerCloseGuard(), when
    //       more than text ends.

    const CLOSE_WAIT_NOTE_MS = 300;

    function textWouldBeLost(tab, given) {
        return isSourceTab(tab) && !!tab.modified && !(given && given.has(tab) && DOC.sameText(given.get(tab), tab.text));
    }

    async function textMayGo(target, which, { question = () => ({}), given = new Map(), all = false, failed = () => {}, way = null } = {}) {
        const here = sameWorkspace(target);
        if (all) target.leaving = {};
        const { leaving } = target;
        const stays = () => !here() || target.leaving !== leaving;
        const tried = new Map();
        while (!stays()) {
            if (!await savesHaveEnded(target, which) || stays()) return false;
            const dirty = which().filter(tab => textWouldBeLost(tab, given));
            const ending = way ? whatEnds(target, way).filter(item => given.get(item.key) !== item.value) : [];
            if (!dirty.length && !ending.length) return true;
            const revisions = dirty.map(tab => tab.revision);
            // With auto save on, the text would have been written a moment later anyway.
            const ready = editorSettings().autoSave !== 'afterDelay' || !canWrite(target) ? [] : dirty.filter(tab => !tab.conflict && !tab.saveError && !(tried.has(tab) && tried.get(tab) === tab.revision));
            if (ready.length) {
                ready.forEach(tab => tried.set(tab, tab.revision));
                await Promise.all(ready.map(tab => runWithInstance(target, () => saveTab(target, tab))));
                continue;
            }
            const texts = dirty.map(tab => tab.text);
            if (all) runWithInstance(target, bringWindowToFront);
            const choice = await runWithInstance(target, () => (dirty.length ? askUnsaved(dirty, { ...question(dirty), also: alsoEnds(ending) }) : askAboutEnds(ending, way)));
            if (stays()) return false;
            if (choice === 'cancel') {
                if (ending.length === 1 && ending[0].solves && !dirty.length && !whatEnds(target, way).some(item => item.key === ending[0].key)) continue;
                return false;
            }
            ending.forEach(item => given.set(item.key, item.value));
            if (choice === 'end') continue;
            if (choice === 'discard') {
                dirty.forEach((tab, index) => given.set(tab, texts[index]));
                continue;
            }
            await Promise.all(dirty.map(tab => runWithInstance(target, () => saveForGood(target, tab))));
            if (stays()) return false;
            // What was typed while it was saved is asked about again. What could not be saved shows the reason.
            const left = dirty.filter((tab, index) => target.openTabs.includes(tab) && tab.modified && (tab.conflict || tab.saveError || tab.revision === revisions[index]));
            if (left.length) {
                runWithInstance(target, () => {
                    showUnsavedTabs(left);
                    failed();
                });
                return false;
            }
        }
        return false;
    }

    function alsoEnds(ending) {
        return ending.length ? { text: tr('codeStudio.endsAsWell', 'This ends with it:'), details: ending.map(item => item.line) } : null;
    }

    // Nothing is lost that could be saved. One thing has a question of its own, several are a list.
    function askAboutEnds(ending, { closing }) {
        const [first] = ending;
        const alike = ending.length > 1 && !!first.many && ending.every(item => item.message === first.message);
        const end = ending.length === 1 || alike ? { ...first, label: first.confirm, title: alike ? first.many(ending.length) : first.title, details: ending.flatMap(item => item.details || []) } : {
            title: tr('codeStudio.endSeveralTitle', 'End what is still running?'), details: ending.map(item => item.line), prose: true,
            message: closing ? tr('codeStudio.endSeveralClose', 'If you close the window now, this ends:') : tr('codeStudio.endSeveralTurn', 'If the window turns to another workspace now, this ends:'),
            label: closing ? tr('codeStudio.auraCloseAnyway', 'End and close') : tr('codeStudio.terminalEnd', 'End and open')
        };
        const { title, message, details, prose, icon, label, cancel: cancelLabel } = end;
        return askChoice({ title, message, details, prose, focus: 'cancel', cancelLabel, choices: [{ id: 'end', kind: 'danger', icon, label }] });
    }

    // The window may be closed from the taskbar while it is behind others or minimised.
    function bringWindowToFront() {
        if (!windowIsActive() && typeof state.context.focusWindow === 'function') state.context.focusWindow(state.windowId);
    }

    // Saves and renames that are under way end first: only then is it known what the disk has. Somebody who waits longer than
    // a moment sees for what, and may stay or stop waiting. False when the user stays.
    async function savesHaveEnded(target, which) {
        const running = () => which().flatMap(tabWork);
        if (!running().length) return true;
        let answer;
        const answered = new Promise(resolve => { answer = resolve; });
        const ended = (async () => {
            while (isLiveInstance(target) && running().length) await Promise.allSettled(running());
            return true;
        })();
        let notice = null;
        const note = setTimeout(bindInstance(target, () => {
            const waiting = which().filter(tab => tabWork(tab).length);
            if (!waiting.length) return;
            notice = showNotice({
                text: waiting.length === 1 ? tr('codeStudio.closeWaits', '{{name}} is still being saved', { name: baseName(waiting[0].path) }) : tr('codeStudio.closeWaitsMany', '{{count}} files are still being saved', { count: formatNumber(waiting.length) }),
                detail: tr('codeStudio.closeWaitsHint', 'It closes as soon as that is done.'), stays: true,
                actions: [
                    { id: 'stay', label: tr('codeStudio.keepOpen', 'Keep open'), run: () => answer(false) },
                    { id: 'now', label: tr('codeStudio.doNotWait', 'Do not wait'), run: () => answer(true) }
                ]
            });
        }), CLOSE_WAIT_NOTE_MS);
        const leave = () => answer(false);
        addDisposer(target, leave);
        const result = await Promise.race([ended, answered]);
        clearTimeout(note);
        target.disposers = target.disposers.filter(item => item !== leave);
        if (notice && notice.isConnected && isLiveInstance(target)) runWithInstance(target, hideNotice);
        return result && isLiveInstance(target);
    }

    // A save the user asked for. A deleted file is written again with the text that somebody has typed, which auto save never
    // does. For a text that nobody has touched there is a button in the notice.
    function saveForGood(target, tab) {
        if (tabIsLeftOver(tab)) return Promise.resolve(false);
        if (tab.conflict && tab.conflict.kind === 'deleted') return overwriteConflictedTab(tab);
        return saveTabWithActions(target, tab);
    }

    // Brings the first of the tabs that could not be saved to the front, where its notice says why, and names them all.
    function showUnsavedTabs(tabs) {
        if (!tabs.includes(activeTab())) activateTab(state.openTabs.indexOf(tabs[0]));
        closeDockOverlays();
        pointAtNotice(activeTab());
        flashStatus(tabs.length === 1 ? saveFailureLine(tabs[0])
            : tr('codeStudio.notSavedMany', 'Not saved: {{names}}', { names: tabs.map(tab => baseName(tab.path)).join(', ') }), 8000);
    }

    /* ---- The window ---- */

    async function confirmWindowClose(instance) {
        if (!isLiveInstance(instance)) return true;
        cancelQuestions(instance); // This one takes the place of any other.
        const given = new Map();
        const ok = await textMayGo(instance, () => instance.openTabs, {
            given, all: true, way: { closing: true },
            question: () => ({ message: canWrite() ? tr('codeStudio.unsavedWindowText', 'Code Studio is about to close. Without saving, your changes are lost.') : '' })
        });
        if (ok) instance.givenUp = given;
        return ok;
    }

    // For dispose(): text that nobody has given up keeps its copy, everything else is done with.
    function settleDraftsOfWindow() {
        state.openTabs.filter(tab => tab.modified).forEach(tab => {
            if (textWouldBeLost(tab, state.givenUp)) {
                if (tab.draftSince) writeTabDraft(tab);
            } else {
                dropDraft(tab);
            }
        });
        leaveCommitDraft();
        leaveAuraDraft();
    }

    /* ---- Tabs ---- */

    async function closeTab(index, force) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        const tab = target.openTabs[index];
        if (!tab || tab.leaving) return false;
        if (!force && tabHasLocalState(tab) && !isVirtualTab(tab)) {
            tab.leaving = true;
            const ok = await textMayGo(target, () => target.openTabs.filter(item => item === tab)).finally(() => { tab.leaving = false; });
            index = target.openTabs.indexOf(tab);
            if (!ok || index < 0) return false;
        }
        runWithInstance(target, () => {
            const wasActive = state.activeTabIndex === index;
            const restoreFocus = shellPart('[data-tabs]')?.contains(document.activeElement)
                || shellPart('[data-editor]')?.contains(document.activeElement);
            const closed = rememberClosedTabs([tab]);
            // Closing the secondary pane's tab closes the split; the primary pane's tab stays active.
            const splitKeep = closeSplitForTab(tab);
            destroyTabView(tab, true);
            dropDraft(tab);
            state.openTabs.splice(index, 1);
            if (splitKeep) state.activeTabIndex = state.openTabs.indexOf(splitKeep);
            else if (wasActive) state.activeTabIndex = Math.min(index, state.openTabs.length - 1);
            else if (state.activeTabIndex > index) state.activeTabIndex -= 1;
            if (state.activeTabIndex >= state.openTabs.length) state.activeTabIndex = state.openTabs.length - 1;
            renderTabs();
            renderBreadcrumbs();
            renderEditor();
            renderStatus();
            saveState();
            if (restoreFocus) focusAfterTabClose();
            tellClosedProposals(closed);
        });
        return true;
    }

    async function closeTabs(predicate) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        const victims = target.openTabs.filter(predicate);
        if (!victims.length || victims.some(tab => tab.leaving)) return false;
        if (victims.some(tab => tabHasLocalState(tab) && !isVirtualTab(tab))) {
            victims.forEach(tab => { tab.leaving = true; });
            const ok = await textMayGo(target, () => victims.filter(tab => target.openTabs.includes(tab))).finally(() => { victims.forEach(tab => { tab.leaving = false; }); });
            if (!ok || victims.some(tab => !target.openTabs.includes(tab) || !predicate(tab))) return false;
        }
        runWithInstance(target, () => {
            const keep = activeTab();
            const closed = rememberClosedTabs(victims);
            victims.forEach(tab => {
                destroyTabView(tab, true);
                dropDraft(tab);
            });
            state.openTabs = state.openTabs.filter(tab => !victims.includes(tab));
            const keepIndex = state.openTabs.indexOf(keep);
            state.activeTabIndex = keepIndex >= 0 ? keepIndex : Math.min(Math.max(state.activeTabIndex, 0), state.openTabs.length - 1);
            renderTabs();
            renderBreadcrumbs();
            renderEditor();
            renderStatus();
            saveState();
            tellClosedProposals(closed);
        });
        return true;
    }
