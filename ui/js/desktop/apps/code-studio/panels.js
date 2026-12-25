    function showProjectKnowledge() {
        const instance = state;
        if (!instance || (!window.AuraGoLearnings || typeof window.AuraGoLearnings.open !== 'function')) return;
        if (instance.knowledgeClose) instance.knowledgeClose();
        const tab = activeTab();
        instance.knowledgeClose = window.AuraGoLearnings.open({
            project: 'code-studio', graph: true, file: tab && tab.path,
            parent: instance.root, title: tr('codeStudio.knowledge', 'Insights'),
            openSource: (file, line) => {
                if (instance.knowledgeClose) instance.knowledgeClose();
                return runAsyncStep(instance, () => openSearchResult(desktopToCodeStudioPath(file), line));
            }
        });
    }

    // What can stand in the halves, for tab-drop-model.js: the start page always has the whole editor, and what has no file to
    // look at is there only once.
    const SPLIT_RULES = { alone: tab => tab.kind === 'start', twice: tab => isSourceTab(tab) && (!tab.problem || !!tabView(tab)) };

    // The halves as they are now, and the tab used before the active one, which takes its place when that goes to the side.
    function splitPanes() {
        const active = activeTab();
        const { splitFocus: focus, splitPrimaryTab: primary, splitSecondaryTab: secondary } = state;
        const mode = primary && primary === secondary && !SPLIT_RULES.twice(primary) ? null : state.splitMode;
        const at = state.openTabs.indexOf(active);
        const fits = tab => !!tab && tab !== active && state.openTabs.includes(tab) && !SPLIT_RULES.alone(tab);
        const used = state.tabNavigation.back.map(place => place.tab).reverse();
        const before = [...used, state.openTabs[at + 1], state.openTabs[at - 1], ...state.openTabs].find(fits) || null;
        return { mode, focus, primary, secondary, active, before };
    }

    // Shows the tab where a drag or a command wants it. next comes from panesAfter() of tab-drop-model.js.
    function arrangeSplit(tab, next) {
        keepTab(tab);
        if (next.mode) {
            if (!state.splitMode) state.splitRatio = 0.5;
            Object.assign(state, { splitMode: next.mode, splitPrimaryTab: next.primary, splitSecondaryTab: next.secondary, splitFocus: next.focus, splitRestore: null });
        }
        activateTab(state.openTabs.indexOf(tab));
        renderWindowMenus();
    }

    // Settings, a comparison and the like go to the side of another tab, so they need one.
    function canSplitEditor(direction) {
        const tab = activeTab();
        return !!state.splitMode || isSourceTab(tab) || (!!tab && !!TAB_DROP.panesAfter(splitPanes(), tab, direction, SPLIT_RULES));
    }

    function splitEditor(direction) {
        if (!state || !canSplitEditor(direction)) return;
        const next = direction === 'down' ? 'down' : 'right';
        const tab = activeTab();
        if (!state.splitMode && isVirtualTab(tab)) return arrangeSplit(tab, TAB_DROP.panesAfter(splitPanes(), tab, next, SPLIT_RULES));
        // Switching between right and down keeps both pane tabs; the same direction closes the split.
        if (state.splitMode === next) resetSplitState();
        else state.splitMode = next;
        renderEditor();
        renderWindowMenus();
        saveState();
    }

    const SPLIT_MIN = 0.2;
    const SPLIT_MAX = 0.8;

    // The stylesheet makes the columns or rows of it. Under 640 pixels both are rows: two columns would be too narrow to read.
    function applySplitRatio(editor, ratio) {
        state.splitRatio = Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, Number(ratio) || 0.5));
        editor.style.setProperty('--cs-split', state.splitRatio);
        const divider = editor.querySelector('.code-studio-split-divider');
        if (divider) setAttribute(divider, 'aria-valuenow', Math.round(state.splitRatio * 100));
    }

    function renderSplitPanes(editor, tab) {
        const panes = resolveSplitPaneTabs(tab);
        const twice = panes.primary === panes.secondary;
        if (twice && !SPLIT_RULES.twice(tab)) {
            mountTabEditor(editor, tab);
            return;
        }
        editor.classList.add('code-studio-split', state.splitMode === 'right' ? 'split-right' : 'split-down');
        const pane1 = document.createElement('div');
        pane1.className = 'code-studio-split-pane';
        pane1.dataset.splitPane = 'primary';
        const divider = document.createElement('div');
        divider.className = 'code-studio-split-divider';
        divider.setAttribute('role', 'separator');
        divider.tabIndex = 0;
        divider.setAttribute('aria-label', tr('codeStudio.resizeSplit', 'Size of the two editors'));
        divider.setAttribute('aria-valuemin', SPLIT_MIN * 100);
        divider.setAttribute('aria-valuemax', SPLIT_MAX * 100);
        divider.title = tr('codeStudio.resizeHint', 'Drag to resize. Double-click for the standard size.');
        const pane2 = document.createElement('div');
        pane2.className = 'code-studio-split-pane';
        pane2.dataset.splitPane = 'secondary';
        editor.append(pane1, divider, pane2);
        applySplitRatio(editor, state.splitRatio);
        // Every pane shows its own tab and the focused pane shows the active tab. The same tab in both panes keeps the
        // linked views (one history, the second view follows the first).
        if (twice && tab.problem) {
            mountFileViewTwice(pane1, pane2, tab);
        } else if (twice) {
            const shared = panes.primary;
            const link = { views: [], syncing: false };
            shared.viewLink = link;
            shared.hosts = [pane1, pane2];
            shared.view = createEditorView(pane1, shared, link);
            shared.secondaryView = createEditorView(pane2, shared, link);
            shared.views = [shared.view, shared.secondaryView];
            link.views = shared.views;
            renderTabNotice(shared);
            editorsMounted(shared);
        } else {
            mountTabEditor(pane1, panes.primary);
            mountTabEditor(pane2, panes.secondary);
        }
        updateSplitPaneFocus(editor);
        pane1.addEventListener('focusin', bind(() => focusSplitPane('primary')));
        pane2.addEventListener('focusin', bind(() => focusSplitPane('secondary')));
        wireSplitDivider(divider, editor);
    }

    // Like the dividers of the docks: drag, arrow keys (more with Shift), Home and End, and Enter or a double click for half and
    // half.
    function wireSplitDivider(divider, editor) {
        const rows = () => divider.offsetWidth > divider.offsetHeight;
        const length = () => Math.max(1, rows() ? editor.clientHeight : editor.clientWidth);
        const place = event => (rows() ? event.clientY : event.clientX);
        const orient = () => setAttribute(divider, 'aria-orientation', rows() ? 'horizontal' : 'vertical');
        const finish = () => {
            measureVisibleEditors();
            saveState();
        };
        const reset = () => { applySplitRatio(editor, 0.5); finish(); };
        let drag = null;
        orient();
        divider.addEventListener('focus', orient);
        divider.addEventListener('pointerdown', bind(event => {
            if (event.button) return;
            event.preventDefault();
            orient();
            divider.setPointerCapture(event.pointerId);
            drag = { id: event.pointerId, from: place(event), ratio: state.splitRatio, moved: false };
        }));
        divider.addEventListener('pointermove', bind(event => {
            if (!drag || event.pointerId !== drag.id) return;
            const delta = place(event) - drag.from;
            if (!drag.moved && Math.abs(delta) < 2) return;
            drag.moved = true;
            divider.classList.add('dragging');
            studioRoot().dataset.resizing = rows() ? 'row' : 'column'; // The preview frame must not swallow the pointer.
            applySplitRatio(editor, drag.ratio + delta / length());
        }));
        const end = bind(event => {
            if (!drag || event.pointerId !== drag.id) return;
            const { moved } = drag;
            drag = null;
            divider.classList.remove('dragging');
            delete studioRoot().dataset.resizing;
            if (moved) finish();
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => divider.addEventListener(type, end));
        divider.addEventListener('dblclick', bind(reset));
        divider.addEventListener('keydown', bind(event => {
            const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            if (step) applySplitRatio(editor, state.splitRatio + step * (event.shiftKey ? RESIZE_STEP_LARGE : RESIZE_STEP) / length());
            else if (event.key === 'Home') applySplitRatio(editor, SPLIT_MIN);
            else if (event.key === 'End') applySplitRatio(editor, SPLIT_MAX);
            else if (event.key === 'Enter') { applySplitRatio(editor, 0.5); }
            else return;
            event.preventDefault();
            event.stopPropagation();
            finish();
        }));
    }

    // Split view with two different files. The primary pane is left or top, the secondary pane
    // right or bottom. state.splitPrimaryTab and state.splitSecondaryTab hold the tab of each pane, state.splitFocus the
    // focused one. The focused pane's tab is always the active tab, so every activeTab() caller (save, run, find, agent)
    // works on the pane the user is in.

    function resetSplitState() {
        state.splitMode = null;
        state.splitRatio = 0.5;
        state.splitPrimaryTab = null;
        state.splitSecondaryTab = null;
        state.splitFocus = 'primary';
    }

    // The active tab goes into the focused pane; the other pane keeps its tab, or shows the same tab when it has none.
    function resolveSplitPaneTabs(activeSourceTab) {
        const usable = candidate => (candidate && state.openTabs.includes(candidate) ? candidate : null);
        let primary = usable(state.splitPrimaryTab);
        let secondary = usable(state.splitSecondaryTab);
        if (state.splitFocus === 'secondary') secondary = activeSourceTab;
        else primary = activeSourceTab;
        if (!primary) primary = secondary;
        if (!secondary) secondary = primary;
        state.splitPrimaryTab = primary;
        state.splitSecondaryTab = secondary;
        return { primary, secondary };
    }

    function updateSplitPaneFocus(editor) {
        if (!editor) return;
        const separate = !!state.splitPrimaryTab && state.splitPrimaryTab !== state.splitSecondaryTab;
        editor.querySelectorAll('[data-split-pane]').forEach(pane => {
            pane.classList.toggle('cs-split-pane-focused', separate && pane.dataset.splitPane === state.splitFocus);
        });
    }

    // Focusing a pane makes its tab the active tab without rebuilding the editors.
    function focusSplitPane(pane) {
        if (!state.splitMode) return;
        const next = pane === 'secondary' ? 'secondary' : 'primary';
        const changed = state.splitFocus !== next;
        state.splitFocus = next;
        updateSplitPaneFocus(shellPart('[data-editor]'));
        const tab = next === 'secondary' ? state.splitSecondaryTab : state.splitPrimaryTab;
        const index = tab ? state.openTabs.indexOf(tab) : -1;
        if (index < 0 || index === state.activeTabIndex) {
            if (changed) saveState();
            return;
        }
        rememberTabLocation();
        state.activeTabIndex = index;
        renderTabs();
        renderBreadcrumbs();
        renderStatus();
        syncFindWidget(); // The editor had the focus before its half did.
        saveState();
    }

    // Closing either pane's tab ends the split. Returns the other pane's tab, which then becomes active.
    function closeSplitForTab(tab) {
        if (!state.splitMode || !tab || (tab !== state.splitSecondaryTab && tab !== state.splitPrimaryTab)) return null;
        const other = tab === state.splitSecondaryTab ? state.splitPrimaryTab : state.splitSecondaryTab;
        const keep = other && other !== tab && state.openTabs.includes(other) ? other : null;
        resetSplitState();
        return keep;
    }

    // Close others, close all and delete remove tabs without closeTab; a missing pane tab ends the split here.
    function pruneClosedSplitPane() {
        if (!state.splitMode || state.splitRestore) return;
        const missing = pane => pane && !state.openTabs.includes(pane);
        if (!missing(state.splitSecondaryTab) && !missing(state.splitPrimaryTab)) return;
        resetSplitState();
        renderWindowMenus();
        saveState();
    }

    function splitStatePayload() {
        const ratio = Math.max(0.2, Math.min(0.8, Number(state.splitRatio) || 0.5));
        const focus = state.splitFocus === 'secondary' ? 'secondary' : 'primary';
        if (state.splitMode && state.splitRestore) {
            return { mode: state.splitMode, ratio, ...state.splitRestore, focus };
        }
        const primary = state.splitPrimaryTab;
        const secondary = state.splitSecondaryTab;
        if (!state.splitMode || !splitTabName(primary) || !splitTabName(secondary) || !state.openTabs.includes(primary) || !state.openTabs.includes(secondary)) return null;
        return { mode: state.splitMode, ratio, primary: splitTabName(primary), secondary: splitTabName(secondary), focus };
    }

    // What a tab in a pane is found by after a reload: files, the page beside a text and comparisons come back.
    function splitTabName(tab) {
        if (isSourceTab(tab)) return tab.path;
        return isBesideTab(tab) ? 'beside:' + tab.path : tab && tab.kind === 'diff' && DIFF.storedTab(tab) ? 'diff:' + tab.key : '';
    }

    // loadState: remember the saved split until restoreTabs has reopened the files.
    function restoreSplitPreference(saved) {
        const split = saved && typeof saved === 'object' ? saved : null;
        const mode = split && (split.mode === 'right' || split.mode === 'down') ? split.mode : null;
        state.splitPrimaryTab = null;
        state.splitSecondaryTab = null;
        if (!mode) {
            state.splitMode = null;
            state.splitRatio = 0.5;
            state.splitFocus = 'primary';
            state.splitRestore = null;
            return;
        }
        state.splitMode = mode;
        state.splitRatio = Math.max(0.2, Math.min(0.8, Number(split.ratio) || 0.5));
        state.splitFocus = split.focus === 'secondary' ? 'secondary' : 'primary';
        const [primary, secondary] = [split.primary, split.secondary].map(name => (/^(?:beside|diff):/.test(name) ? name : normalizeCodeStudioPath(name)));
        state.splitRestore = { primary, secondary };
    }

    // restoreTabs: map the saved paths onto the reopened tabs; without both files the split is dropped.
    function restoreSplitTabs() {
        const saved = state.splitRestore;
        state.splitRestore = null;
        if (!state.splitMode || !saved) return;
        const find = name => state.openTabs.find(tab => splitTabName(tab) === name) || null;
        const primary = find(saved.primary);
        const secondary = find(saved.secondary);
        if (!primary || !secondary) {
            resetSplitState();
            return;
        }
        state.splitPrimaryTab = primary;
        state.splitSecondaryTab = secondary;
    }

    // Ctrl+\ toggles the split in its current direction (right when it is off).
    function toggleSplitEditor() {
        splitEditor(state.splitMode === 'down' ? 'down' : 'right');
    }

    // Opens the split when it is off and moves the focus to the pane beside the current one, which keeps its tab.
    function prepareSplitSide() {
        const current = activeTab();
        const side = state.splitMode && state.splitFocus === 'secondary' ? 'primary' : 'secondary';
        if (!state.splitMode) {
            state.splitMode = 'right';
            state.splitRatio = 0.5;
        }
        if (current) {
            if (side === 'secondary') state.splitPrimaryTab = current;
            else state.splitSecondaryTab = current;
        }
        state.splitFocus = side;
    }

    // For openEditorKind(..., { side: true }): an open tab goes beside the current one.
    function openTabBeside(index) {
        const tab = state.openTabs[index];
        if (tab && activeTab() && tab !== activeTab()) prepareSplitSide();
        activateTab(index);
    }

    // Open to the Side: the file goes into the pane that is not focused; the split opens to the right when it is off.
    async function openToSide(path) {
        const target = state;
        if (!isLiveInstance(target)) return;
        const panes = () => ({
            splitMode: state.splitMode, splitRatio: state.splitRatio, splitFocus: state.splitFocus, splitPrimaryTab: state.splitPrimaryTab, splitSecondaryTab: state.splitSecondaryTab
        });
        const before = panes();
        const current = activeTab();
        prepareSplitSide();
        const prepared = panes();
        if (await openFile(path) || !isLiveInstance(target)) return;
        // Nothing opened, and openFile has said why. The editors stay as they were, unless the user has gone on meanwhile.
        runWithInstance(target, () => {
            const now = panes();
            if (activeTab() !== current || Object.keys(now).some(key => now[key] !== prepared[key])) return;
            Object.assign(state, before);
            renderWindowMenus();
        });
    }

    // Every mounted editor re-measures after a zoom or a divider drag; with two files both panes need it.
    function measureVisibleEditors() {
        state.openTabs.forEach(openTab => (openTab.views || []).forEach(view => {
            if (view && typeof view.requestMeasure === 'function') view.requestMeasure();
            if (view && view.textarea) view.textarea.getBoundingClientRect();
        }));
    }
