    // The strip over the editor: the tabs, the button of the list while not all of them fit, the eye, split and "more". What
    // a tab holds is in documents.js, the places inside the files in tab-history.js, the list in tab-picker.js.

    const TAB_NAME_MAX = 30;
    const TAB_SCROLL_EDGE = 26;

    /* ---- Names ---- */

    // A name for a row of any width. When it does not fit it loses its middle: the first part shrinks, the end with the file
    // type stays. The full name belongs into the tooltip of the element around it.
    function cutNameHtml(name, tail = 12) {
        const parts = DOC.splitName(name, tail);
        return `<span class="cs-cut"><span class="cs-cut-head">${esc(parts.head)}</span>${parts.tail ? `<span class="cs-cut-tail">${esc(parts.tail)}</span>` : ''}</span>`;
    }

    // Add just enough parent components to distinguish e.g. client/src/index.js and server/src/index.js.
    function tabContexts() {
        const groups = new Map();
        const labels = new Map();
        for (const tab of state.openTabs) {
            if (!isSourceTab(tab)) continue;
            const name = baseName(tab.path);
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(tab);
        }
        for (const group of groups.values()) {
            if (group.length < 2) continue;
            const dirs = group.map(tab => parentPath(tab.path).split('/').slice(2));
            const suffix = (parts, depth) => parts.slice(-depth).join('/') || '/';
            group.forEach((tab, index) => {
                const dir = dirs[index];
                let depth = 1;
                while (depth < dir.length && dirs.some((other, i) => i !== index && suffix(dir, depth) === suffix(other, depth))) depth++;
                labels.set(tab, suffix(dir, depth));
            });
        }
        return labels;
    }

    function tabSign(tab) {
        return isSourceTab(tab) ? fileBadge(tab.path) : csIcon(editorKindIcon(tab) || 'file', 14);
    }

    // What the dot or the sign at the end of a tab means, for the tooltip and for screen readers.
    function tabStateText(tab) {
        if (tab.conflict || tab.saveError) return saveFailureLine(tab);
        if (tabProblem(tab)) return readProblemLine(tab, tab.problem);
        return tab.modified ? tr('codeStudio.unsavedChanges', 'Unsaved changes') : '';
    }

    /* ---- The strip ---- */

    function tabBarMarkup() {
        const picker = tr('codeStudio.tabPicker', 'Switch tabs');
        const more = tr('codeStudio.moreActions', 'More');
        const split = tr('codeStudio.splitRight', 'Split Right');
        const eye = tr('codeStudio.previewToggle', 'Toggle HTML Preview');
        const button = (hook, icon, label, attributes = '') => `<button type="button" class="cs-iconbtn is-small" ${hook} title="${esc(label)}" aria-label="${esc(label)}"${attributes}>${csIcon(icon, 14)}</button>`;
        return `<div class="cs-tab-bar">
            <div class="cs-tabs" data-tabs role="tablist" aria-label="${esc(tr('codeStudio.openTabs', 'Open tabs'))}"></div>
            <button type="button" class="cs-tab-toggle cs-iconbtn is-small" data-tab-toggle aria-haspopup="dialog" aria-expanded="false" title="${esc(picker)} (${esc(shortcutText('Ctrl+Shift+E'))})" aria-label="${esc(picker)}" hidden>${csIcon('chevron-down', 12)}<span data-tab-count></span></button>
            <div class="cs-tab-tools">
                ${button('data-hp-eye', 'eye', `${eye} (${shortcutText('Ctrl+Shift+V')})`, ' aria-pressed="false"')}
                ${button('data-tab-split', 'split-right', `${split} (${shortcutText('Ctrl+\\')})`, ' aria-pressed="false"')}
                ${button('data-tab-more', 'more', more, ' aria-haspopup="menu" aria-expanded="false"')}
            </div>
        </div>`;
    }

    function wireTabBar() {
        shellPart('[data-tab-toggle]').addEventListener('click', bind(toggleTabPicker));
        shellPart('[data-hp-eye]').addEventListener('click', bind(togglePreviewOfActiveTab));
        shellPart('[data-tab-split]').addEventListener('click', bind(() => runCommand('toggle-split')));
        const more = shellPart('[data-tab-more]');
        more.addEventListener('click', bind(() => openMenu(more, () => commandMenu(['navigate-back', 'navigate-forward', 'switch-tab', '-', 'pin-tab',
            'reopen-tab', '-', 'close-tab', 'close-others', 'close-saved', 'close-all', '-', 'split-right', 'split-down', '-', 'send-email']), { label: more.title })));
        const tabs = shellPart('[data-tabs]');
        wireTabPointer(tabs);
        wireTabDrag(tabs);
        tabs.addEventListener('keydown', bind(event => onTabKey(event, tabs)));
        // The wheel scrolls the strip sideways, there is no other direction in it.
        tabs.addEventListener('wheel', event => {
            if (event.deltaX || event.ctrlKey || tabs.scrollWidth <= tabs.clientWidth) return;
            event.preventDefault();
            tabs.scrollLeft += event.deltaY;
        }, { passive: false });
        tabs.addEventListener('scroll', () => fadeTabEdges(tabs), { passive: true });
        const observer = new ResizeObserver(bind(() => {
            syncTabOverflow(tabs);
            revealActiveTab(tabs);
        }));
        observer.observe(tabs);
        registerDisposer(() => observer.disconnect());
    }

    // Arrow keys walk, Ctrl+Shift with them moves the tab, Delete closes it.
    function onTabKey(event, tabs) {
        const element = event.target.closest('[data-tab]');
        if (!element) return;
        const index = Number(element.dataset.tab);
        const count = state.openTabs.length;
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (step && (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey) {
            event.preventDefault();
            event.stopPropagation();
            moveTab(state.openTabs[index], step);
            element.focus({ preventScroll: true });
            return;
        }
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const keys = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1 };
        if (event.key === 'Delete') {
            event.preventDefault();
            closeTab(index);
        } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            keepTab(state.openTabs[index]);
            selectOpenTab(state.openTabs[index]);
        } else if (Object.hasOwn(keys, event.key)) {
            event.preventDefault();
            activateTab(keys[event.key]);
            tabs.querySelector('[data-tab="' + keys[event.key] + '"]')?.focus();
        }
    }

    // The button of the list appears when tabs are cut off. It takes room itself, so it only goes when they fit beside it.
    function syncTabOverflow(tabs) {
        const toggle = shellPart('[data-tab-toggle]');
        if (toggle) toggle.hidden = tabs.scrollWidth <= tabs.clientWidth;
        fadeTabEdges(tabs);
    }

    function fadeTabEdges(tabs) {
        const rest = tabs.scrollWidth - tabs.clientWidth;
        tabs.classList.toggle('is-cut-start', rest > 0 && tabs.scrollLeft > 1);
        tabs.classList.toggle('is-cut-end', rest > 0 && tabs.scrollLeft < rest - 1);
    }

    function revealActiveTab(tabs) {
        const selected = tabs.querySelector('.cs-tab.active');
        if (!selected || tabs.scrollWidth <= tabs.clientWidth) return;
        const edge = tabs.getBoundingClientRect();
        const rect = selected.getBoundingClientRect();
        if (rect.left < edge.left + TAB_SCROLL_EDGE) tabs.scrollLeft -= edge.left + TAB_SCROLL_EDGE - rect.left;
        else if (rect.right > edge.right - TAB_SCROLL_EDGE) tabs.scrollLeft += rect.right - edge.right + TAB_SCROLL_EDGE;
    }

    function updateTabNavigation() {
        const toggle = shellPart('[data-tab-toggle]');
        if (!toggle) return;
        setText(toggle.querySelector('[data-tab-count]'), String(state.openTabs.length));
        const split = shellPart('[data-tab-split]');
        const disabled = !state.splitMode && policyDisables('split-right');
        if (split.disabled !== disabled) split.disabled = disabled;
        setAttribute(split, 'aria-pressed', state.splitMode ? 'true' : 'false');
        renderWindowMenus();
    }

    /* ---- Drawing: an element stays as long as its tab, with its focus and its hover ---- */

    let tabSerial = 0;

    function renderTabs() {
        const tabs = shellPart('[data-tabs]');
        if (!tabs) return;
        // This runs with every key. Nothing below happens before something in the strip is really different.
        const signature = JSON.stringify([state.activeTabIndex, state.readOnly, state.openTabs.map(tab => [tab.path, tab.kind, isSourceTab(tab) ? '' : studioTabLabel(tab),
            !!tab.modified, !!tab.pinned, !!tab.preview, tab.conflict && tab.conflict.kind, tab.saveError, tab.problem && tab.problem.kind])]);
        if (tabs.dataset.signature === signature) return;
        tabs.dataset.signature = signature;
        const contexts = tabContexts();
        const items = state.openTabs.map((tab, index) => {
            tab.stripKey = tab.stripKey || 'tab-' + (++tabSerial);
            return { key: tab.stripKey, tab, index, context: contexts.get(tab) || '' };
        });
        syncChildren(tabs, items, createTabElement, updateTabElement);
        syncTabOverflow(tabs);
        revealActiveTab(tabs);
        updateTabNavigation();
        renderTabPicker();
        highlightActiveTreeRow();
        updateSuggestionStatus();
        renderAgentContext();
        previewAfterTabs();
        renderDeckState();
    }

    function createTabElement() {
        const element = document.createElement('div');
        element.setAttribute('role', 'tab');
        element.draggable = true;
        element.innerHTML = `<span class="cs-tab-sign"></span><span class="cs-tab-name"></span>
            <span class="cs-tab-end"><span class="cs-tab-pin"></span><span class="cs-tab-modified cs-dot"></span><span class="cs-tab-alert"></span><span class="cs-tab-close">${csIcon('close', 12)}</span></span>`;
        return element;
    }

    function updateTabElement(element, { tab, index, context }) {
        const active = index === state.activeTabIndex;
        const label = studioTabLabel(tab);
        const note = tabStateText(tab);
        const alert = !!(tab.conflict || tab.saveError);
        const names = ['cs-tab', active && 'active', tab.modified && 'modified', tab.pinned && 'pinned', tab.preview && 'is-preview', alert && 'is-alert',
            tab.conflict && tab.conflict.kind === 'deleted' && 'is-gone', tabProblem(tab) && 'is-problem'].filter(Boolean).join(' ');
        // The classes of a running drag are not part of the state and stay.
        const drag = ['dragging', 'drop-before', 'drop-after'].filter(name => element.classList.contains(name));
        if (element.className !== [names, ...drag].join(' ')) element.className = [names, ...drag].join(' ');
        setAttribute(element, 'data-tab', index);
        setAttribute(element, 'aria-selected', active ? 'true' : 'false');
        setAttribute(element, 'tabindex', active || (state.activeTabIndex < 0 && !index) ? '0' : '-1');
        setAttribute(element, 'title', (tab.path || label) + (note ? '\n' + note : ''));
        setAttribute(element, 'aria-label', [label, context, tab.pinned && tr('codeStudio.pinned', 'Pinned'), note].filter(Boolean).join(', '));
        const [sign, name] = element.children;
        const end = element.lastElementChild;
        const folder = element.querySelector('.cs-tab-context');
        const drawn = JSON.stringify([tab.path, tab.kind, label]);
        if (element.dataset.drawn !== drawn) {
            element.dataset.drawn = drawn;
            sign.innerHTML = tabSign(tab);
            setText(name, DOC.cutMiddle(label, TAB_NAME_MAX));
        }
        if (folder && !context) folder.remove();
        else if (context) {
            const place = folder || end.insertAdjacentElement('beforebegin', document.createElement('small'));
            place.className = 'cs-tab-context';
            setText(place, context);
        }
        const [pin, dot, warning, close] = end.children;
        pin.hidden = !tab.pinned || tab.modified || alert;
        if (!pin.hidden) setIcon(pin, 'tab-pin', 12);
        setAttribute(pin, 'title', pinTabLabel(tab));
        dot.hidden = !tab.modified || alert;
        warning.hidden = !alert;
        if (alert) setIcon(warning, 'warning', 13);
        setAttribute(close, 'data-close', index);
        setAttribute(close, 'title', tr('codeStudio.closeTab', 'Close tab'));
    }

    /* ---- Mouse ---- */

    function wireTabPointer(tabs) {
        const tabOf = event => {
            const element = event.target.closest('[data-tab]');
            return element ? state.openTabs[Number(element.dataset.tab)] : null;
        };
        tabs.addEventListener('click', bind(event => {
            const tab = tabOf(event);
            if (!tab) return;
            if (event.target.closest('[data-close]')) closeTab(state.openTabs.indexOf(tab));
            else if (event.target.closest('.cs-tab-pin')) toggleTabPin(tab);
            else selectOpenTab(tab);
        }));
        tabs.addEventListener('mousedown', event => { if (event.button === 1) event.preventDefault(); }); // no autoscroll
        tabs.addEventListener('auxclick', bind(event => {
            const tab = tabOf(event);
            if (event.button !== 1 || !tab) return;
            event.preventDefault();
            closeTab(state.openTabs.indexOf(tab));
        }));
        tabs.addEventListener('dblclick', bind(event => {
            const tab = tabOf(event);
            if (tab) keepTab(tab);
            else if (event.target === tabs) runCommand('new-file');
        }));
        tabs.addEventListener('contextmenu', bind(event => {
            event.preventDefault();
            event.stopPropagation();
            const tab = tabOf(event);
            if (tab) showTabContextMenu(state.openTabs.indexOf(tab), event);
        }));
    }

    // A tab is dragged inside its own strip. The line stands where it would really land: pinned tabs stay in front.
    function wireTabDrag(tabs) {
        const line = [];
        const clear = () => { line.splice(0).forEach(element => element.classList.remove('drop-before', 'drop-after')); };
        const place = event => {
            const from = state.openTabs.indexOf(state.draggedTab);
            if (from < 0) return null;
            const elements = Array.from(tabs.children);
            const over = elements.findIndex(element => event.clientX < element.getBoundingClientRect().right);
            const rect = over >= 0 ? elements[over].getBoundingClientRect() : null;
            let to = over < 0 ? elements.length : over + (event.clientX > rect.left + rect.width / 2 ? 1 : 0);
            const pinned = state.openTabs.filter(tab => tab.pinned).length;
            to = state.draggedTab.pinned ? Math.min(to, pinned) : Math.max(to, pinned);
            return { from, to, elements, moves: to !== from && to !== from + 1 };
        };
        tabs.addEventListener('dragstart', bind(event => {
            const element = event.target.closest('[data-tab]');
            const tab = element && state.openTabs[Number(element.dataset.tab)];
            if (!tab) return;
            state.draggedTab = tab;
            // Not as plain text: dropped on the editor it would become a part of the code.
            event.dataTransfer.setData('application/x-aurago-code-studio-tab', tab.path || tab.key || '');
            event.dataTransfer.effectAllowed = 'move';
            element.classList.add('dragging');
        }));
        tabs.addEventListener('dragend', bind(() => {
            clear();
            state.draggedTab = null;
            tabs.querySelectorAll('.dragging').forEach(element => element.classList.remove('dragging'));
        }));
        tabs.addEventListener('dragover', bind(event => {
            const target = place(event);
            if (!target) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            const edge = tabs.getBoundingClientRect();
            if (event.clientX < edge.left + TAB_SCROLL_EDGE) tabs.scrollLeft -= 9;
            else if (event.clientX > edge.right - TAB_SCROLL_EDGE) tabs.scrollLeft += 9;
            clear();
            if (!target.moves) return;
            const element = target.elements[target.to] || target.elements[target.elements.length - 1];
            element.classList.add(target.elements[target.to] ? 'drop-before' : 'drop-after');
            line.push(element);
        }));
        tabs.addEventListener('dragleave', event => { if (!tabs.contains(event.relatedTarget)) clear(); });
        tabs.addEventListener('drop', bind(event => {
            const target = place(event);
            clear();
            if (!target) return;
            event.preventDefault();
            if (target.moves) reorderTab(target.from, target.to);
        }));
    }

    /* ---- Order and menu ---- */

    registerStudioCommands('tabs', [
        ['keep-tab', () => tr('codeStudio.keepTab', 'Keep open'), { icon: 'check', when: () => !!activeTab() && !!activeTab().preview, run: () => keepTab() }],
        ['move-tab-left', () => tr('codeStudio.moveTabLeft', 'Move tab to the left'), { icon: 'back', when: () => tabCanMove(activeTab(), -1), run: () => moveTab(activeTab(), -1) }],
        ['move-tab-right', () => tr('codeStudio.moveTabRight', 'Move tab to the right'), { icon: 'forward', when: () => tabCanMove(activeTab(), 1), run: () => moveTab(activeTab(), 1) }]
    ]);

    // Puts the tab in front of the one that is at this place now; the number of tabs means the end.
    function reorderTab(from, to) {
        const tab = state.openTabs[from];
        if (!tab) return;
        const current = activeTab();
        const before = state.openTabs[to] || null;
        if (before === tab) return;
        state.openTabs.splice(from, 1);
        state.openTabs.splice(before ? state.openTabs.indexOf(before) : state.openTabs.length, 0, tab);
        state.openTabs.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
        state.activeTabIndex = state.openTabs.indexOf(current);
        renderTabs();
        saveState();
    }

    function tabCanMove(tab, step) {
        const from = state.openTabs.indexOf(tab);
        const other = from < 0 ? null : state.openTabs[from + step];
        return !!other && !!other.pinned === !!tab.pinned;
    }

    function moveTab(tab, step) {
        const from = state.openTabs.indexOf(tab);
        if (tabCanMove(tab, step)) reorderTab(from, step > 0 ? from + 2 : from - 1);
    }

    function showTabContextMenu(index, event) {
        const tab = state.openTabs[index];
        if (!tab) return;
        const file = isSourceTab(tab);
        const at = () => state.openTabs.indexOf(tab);
        const items = [
            { id: 'keep-tab', label: tr('codeStudio.keepTab', 'Keep open'), icon: 'check', hidden: !tab.preview, action: bind(() => keepTab(tab)) },
            { id: 'pin-tab', label: pinTabLabel(tab), icon: tab.pinned ? 'unpin' : 'pin', hidden: !file, action: bind(() => toggleTabPin(tab)) },
            { id: 'save', label: tr('codeStudio.save', 'Save'), icon: 'save', shortcut: 'Ctrl+S', hidden: !file, disabled: !tab.modified || !canWrite(), reason: canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), action: bind(() => { activateTab(at()); saveCurrentFile(); }) },
            { id: 'copy-path', label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', hidden: !file, action: bind(() => copyTextToClipboard(tab.path)) },
            { id: 'compare-saved', label: tr('codeStudio.diffWithSaved', 'Compare with saved'), icon: 'compare', hidden: !file || !tab.modified, action: bind(() => compareWithSaved(tab)) },
            { id: 'git-file-history', label: tr('codeStudio.gitFileHistoryShort', 'File history'), icon: 'git-history', hidden: !file || !commandAvailable('git-file-history'), action: bind(() => showGitFileHistory(tab.path)) },
            { separator: true },
            { id: 'close', label: tr('codeStudio.closeTab', 'Close tab'), icon: 'close', action: bind(() => closeTab(at())) },
            { id: 'close-others', label: tr('codeStudio.closeOthers', 'Close others'), icon: 'close-others', disabled: !state.openTabs.some(other => other !== tab && !other.pinned), action: bind(() => closeOtherTabs(at())) },
            { id: 'close-right', label: tr('codeStudio.closeTabsRight', 'Close tabs to the right'), icon: 'close-others', disabled: !state.openTabs.some((other, i) => i > index && !other.pinned), action: bind(() => closeTabs(other => state.openTabs.indexOf(other) > at() && !other.pinned)) },
            { id: 'close-saved', label: tr('codeStudio.closeSavedTabs', 'Close saved tabs'), icon: 'close-saved', disabled: !state.openTabs.some(canCloseSavedTab), action: bind(closeSavedTabs) },
            { id: 'close-all', label: closeAllLabel(), icon: 'close-all', disabled: !state.openTabs.some(item => !item.pinned), action: bind(closeAllTabs) },
            { id: 'reopen-tab', label: tr('codeStudio.reopenTab', 'Reopen closed tab'), icon: 'tab-reopen', shortcut: 'Alt+Shift+T', disabled: !state.tabNavigation.closed.length, action: bind(() => reopenClosedTab()) },
            { separator: true },
            { id: 'open-to-side', label: tr('codeStudio.openToSide', 'Open to the Side'), icon: 'split-right', hidden: !file, action: bind(() => openToSide(tab.path)) },
            { id: 'split-right', label: tr('codeStudio.splitRight', 'Split Right'), icon: 'split-right', hidden: !file, checked: state.splitMode === 'right', action: bind(() => { activateTab(at()); splitEditor('right'); }) },
            { id: 'split-down', label: tr('codeStudio.splitDown', 'Split Down'), icon: 'split-down', hidden: !file, checked: state.splitMode === 'down', action: bind(() => { activateTab(at()); splitEditor('down'); }) }
        ];
        showStudioContextMenu(event, items);
    }

    function closeOtherTabs(index) {
        const keep = state.openTabs[Number.isInteger(index) ? index : state.activeTabIndex];
        if (!keep) return false;
        return closeTabs(tab => tab !== keep && !tab.pinned);
    }

    function closeAllTabs() {
        return closeTabs(tab => !tab.pinned);
    }
