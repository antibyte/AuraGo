    // The head of a dock: the name of its view or a tab for each view, then what the view can do. layout.js draws it.
    //
    // actions() of a view: { id, icon, title, run(button), active, disabled, text, more }. With a text the button shows it
    // instead of the icon. more stands behind it and stays when there is no room for the text.

    // Left: the name of the view. Right and bottom: one tab for each view. Then the actions of the view, then close.
    function renderDockHead(dock) {
        const head = dockPart(dock).querySelector('.cs-dock-head');
        const id = activeView(dock);
        const overlay = LAYOUT_MODEL.overlays(layoutMode(), dock);
        if (!head.firstChild) buildDockHead(head, dock);
        if (dock === 'left') {
            const view = viewDefinition(id);
            const heading = view ? String(callExtension(`heading() of view "${id}"`, view.heading, viewTitle(id))) : '';
            const title = head.querySelector('.cs-dock-title');
            setText(title, heading);
            setAttribute(title, 'title', heading);
        } else {
            const tabs = head.querySelector('[role="tablist"]');
            syncChildren(tabs, viewDefinitions(dock).map(view => ({ key: view.id, view, active: view.id === id })), createDockTab, updateDockTab);
        }
        const mounted = id && state.views.get(id);
        const actions = mounted && mounted.handle && state.phase === 'ready' ? mounted.handle.actions() : [];
        syncChildren(head.querySelector('.cs-dock-actions'), actions.map(action => ({ key: `${id}:${action.id}`, action, view: id })), createDockAction, updateDockAction);
        head.querySelector('[data-dock-close]').hidden = dock !== 'bottom' && !overlay;
        if (dock === 'left') fitDockHead(head);
        else showActiveDockTab(head.querySelector('[role="tablist"]'), id); // The buttons beside the tabs take their room first.
    }

    // The name of the view comes first: when it does not fit beside a button with text, the button shows its icon and what
    // stands behind the word. Measured only when something has changed.
    function fitDockHead(head) {
        const title = head.querySelector('.cs-dock-title');
        const content = [title.textContent, head.clientWidth, ...Array.from(head.querySelectorAll('.cs-action-text, .cs-action-more'), item => item.textContent)].join('|');
        if (!head.clientWidth || head.dataset.fitted === content) return;
        head.dataset.fitted = content;
        head.removeAttribute('data-tight');
        if (title.scrollWidth > title.clientWidth) head.setAttribute('data-tight', '');
    }

    // In a narrow window not all tabs fit. Once for each choice, so that scrolling by hand stays.
    function showActiveDockTab(tabs, id) {
        const tab = tabs.querySelector('.is-active');
        const now = `${id} ${tabs.clientWidth} ${tabs.scrollWidth}`; // A tab that got a number is wider.
        if (!tab || !tabs.clientWidth || tabs.dataset.shown === now) return;
        tabs.dataset.shown = now;
        const view = tabs.getBoundingClientRect();
        const box = tab.getBoundingClientRect();
        if (box.left < view.left || box.width > view.width) tabs.scrollLeft += box.left - view.left;
        else if (box.right > view.right) tabs.scrollLeft += box.right - view.right;
    }

    function buildDockHead(head, dock) {
        const label = tr('codeStudio.closeDock', 'Close');
        head.innerHTML = dock === 'left' ? '<h2 class="cs-dock-title"></h2>' : '<div class="cs-dock-tabs" role="tablist"></div>';
        const actions = document.createElement('div');
        actions.className = 'cs-dock-actions';
        const close = studioButton('cs-iconbtn is-small', () => hideDock(dock));
        close.dataset.dockClose = dock;
        close.innerHTML = csIcon('close', 14);
        close.setAttribute('aria-label', label);
        close.title = `${label} (${shortcutText(commandTable.get(DOCK_COMMANDS[dock]).shortcut)})`;
        head.append(actions, close);
        const tabs = head.querySelector('[role="tablist"]');
        if (!tabs) return;
        tabs.setAttribute('aria-label', DOCK_LABELS[dock]());
        tabs.addEventListener('keydown', bind(event => moveInToolbar(event, tabs, '[role="tab"]', true)));
    }

    const DOCK_LABELS = {
        right: () => tr('codeStudio.dockRightViews', 'Views on the right'),
        bottom: () => tr('codeStudio.dockBottomViews', 'Views at the bottom')
    };

    const DOCK_COMMANDS = { left: 'sidebar', right: 'right-dock', bottom: 'bottom-dock' };

    function createDockTab({ view }) {
        const tab = studioButton('cs-dock-tab', () => showView(view.id));
        tab.dataset.dockTab = view.id;
        tab.setAttribute('role', 'tab');
        tab.innerHTML = '<span class="cs-dock-tab-label"></span><span class="cs-count" hidden></span>';
        if (view.tabIcon) tab.insertAdjacentHTML('afterbegin', csIcon(view.icon, 14));
        return tab;
    }

    function updateDockTab(tab, { view, active }) {
        const badge = viewBadge(view.id);
        const count = tab.querySelector('.cs-count');
        tab.classList.toggle('is-active', active);
        setAttribute(tab, 'aria-selected', active ? 'true' : 'false');
        setAttribute(tab, 'aria-controls', state.views.has(view.id) ? state.views.get(view.id).host.id : null);
        tab.tabIndex = active ? 0 : -1;
        setAttribute(tab, 'title', viewTooltip(view));
        setText(tab.querySelector('.cs-dock-tab-label'), viewTitle(view.id));
        setText(count, badge);
        count.hidden = !badge;
    }

    function viewTooltip(view) {
        const title = viewTitle(view.id);
        return view.shortcut ? `${title} (${shortcutText(view.shortcut)})` : title;
    }

    function createDockAction({ view, action }) {
        const button = studioButton(action.text ? 'cs-btn is-ghost is-small' : 'cs-iconbtn is-small');
        button.dataset.viewAction = action.id;
        button.innerHTML = '<span class="cs-action-icon"></span>' + (action.text ? `<span class="cs-action-text"></span><span class="cs-action-more"></span>${action.menu ? csIcon('chevron-down', 11) : ''}` : '');
        if (action.menu) button.setAttribute('aria-haspopup', 'menu');
        button.addEventListener('click', bind(() => {
            const mounted = state.views.get(view);
            const current = mounted && mounted.handle.actions().find(item => item.id === action.id);
            if (current && !current.disabled && typeof current.run === 'function') current.run(button);
        }));
        return button;
    }

    function updateDockAction(button, { action }) {
        setIcon(button.querySelector('.cs-action-icon'), action.icon || '', 14);
        if (action.text) {
            setText(button.querySelector('.cs-action-text'), action.text);
            setText(button.querySelector('.cs-action-more'), action.more || '');
        }
        setAttribute(button, 'title', action.title || '');
        setAttribute(button, 'aria-label', action.title || '');
        setAttribute(button, 'aria-pressed', action.active === undefined ? null : String(!!action.active));
        button.classList.toggle('is-active', !!action.active);
        button.disabled = !!action.disabled;
    }
