    // The frame of a window: rail, three docks around the editor, and the views in the docks. The arrangement itself is
    // calculated by layout-model.js; here it is drawn. Parts of the bundle hand in their views with registerView() while
    // the bundle loads. A view is built when it is shown for the first time and then stays where it is: it is only hidden,
    // never moved and never built again, so a preview keeps its page and a terminal its screen.
    //
    //   registerView({ id, dock, order, title, icon, badge, when, mount(host, instance) => { update, focus, dispose, actions } })
    //     also: heading() for the head of the left dock, tabIcon: true for a sign on the tab, shortcut for the tooltip
    //   showView(id, { focus })   hideDock(dock)   toggleDock(dock)   toggleView(id)   activeView(dock)   viewIsVisible(id)
    //   applyLayout('code' | 'debug' | 'review')   currentLayout()   refreshViews()   refreshHeads()
    const LAYOUT_MODEL = window.CodeStudioLayoutModel;
    const RESIZE_STEP = 16;
    const RESIZE_STEP_LARGE = 64;

    function registerView(view) {
        return registerViewDefinition(view);
    }

    /* ---- Markup ---- */

    function shellMarkup() {
        const dock = (name, tag, label) => `<${tag} class="cs-dock cs-isle" data-dock="${name}" aria-label="${esc(label)}" hidden>
                    <header class="cs-dock-head"></header>
                    <div class="cs-dock-body"></div>
                </${tag}>`;
        const resizer = (name, orientation, label) => `<div class="cs-resize" data-dock-resize="${name}" role="separator" tabindex="0"
                    aria-orientation="${orientation}" aria-label="${esc(label)}" title="${esc(tr('codeStudio.resizeHint', 'Drag to resize. Double-click for the standard size.'))}" hidden></div>`;
        return `<div class="code-studio" data-code-studio data-phase="loading">
            <div class="cs-ws-banner" data-ws-banner hidden></div>
            <div class="cs-body">
                <nav class="cs-rail" data-activity-bar aria-label="${esc(tr('codeStudio.views', 'Views'))}"></nav>
                ${dock('left', 'aside', tr('codeStudio.dockLeft', 'Left sidebar'))}
                ${resizer('left', 'vertical', tr('codeStudio.resizeLeft', 'Width of the left sidebar'))}
                <div class="cs-center">
                    <main class="cs-editor-isle cs-isle">
                        ${tabBarMarkup()}
                        <div class="cs-crumbs" data-breadcrumbs></div>
                        <div class="cs-editor" data-editor></div>
                        <div class="cs-find-widget" data-find-widget hidden></div>
                        <div class="cs-editor-cover" data-editor-cover></div>
                    </main>
                    ${resizer('bottom', 'horizontal', tr('codeStudio.resizeBottom', 'Height of the bottom panel'))}
                    ${dock('bottom', 'section', tr('codeStudio.dockBottom', 'Bottom panel'))}
                </div>
                ${resizer('right', 'vertical', tr('codeStudio.resizeRight', 'Width of the right sidebar'))}
                ${dock('right', 'aside', tr('codeStudio.dockRight', 'Right sidebar'))}
            </div>
            <footer class="cs-status" data-statusbar aria-label="${esc(tr('codeStudio.statusBar', 'Status bar'))}"></footer>
            <button type="button" class="cs-zen-exit cs-btn" data-zen-exit title="${esc(tr('codeStudio.exitZen', 'Exit Zen Mode'))}">
                ${csIcon('zen', 14)}<span>${esc(tr('codeStudio.exitZen', 'Exit Zen Mode'))}</span>
            </button>
        </div>`;
    }

    /* ---- Questions ---- */

    // Width and height of the app. getComputedStyle gives them without the scale of the window's opening animation.
    function studioBounds(instance = state) {
        const root = instance && instance.root && instance.root.querySelector('[data-code-studio]');
        if (!root) return { width: 0, height: 0 };
        const style = getComputedStyle(root);
        const body = getComputedStyle(root.querySelector('.cs-body'));
        const gap = parseFloat(body.getPropertyValue('--cs-gap'));
        const rail = root.querySelector('.cs-rail');
        return {
            width: parseFloat(style.width) || 0,
            height: parseFloat(body.height) || 0,
            gap: Number.isFinite(gap) ? gap : LAYOUT_MODEL.FRAME.gap,
            rail: rail && rail.offsetWidth || LAYOUT_MODEL.FRAME.rail
        };
    }

    function layoutMode(instance = state) {
        return instance.layoutMode || LAYOUT_MODEL.MODES.wide;
    }

    function dockIsVisible(dock, instance = state) {
        return !!instance && !!instance.layout && !instance.zenMode && instance.phase !== 'error'
            && LAYOUT_MODEL.isVisible(instance.layout, dock, layoutMode(instance))
            && runWithInstance(instance, () => viewDefinitions(dock).length > 0);
    }

    // The id of the view a dock shows, or would show when it opens. null for a dock without views.
    function activeView(dock) {
        if (!state || !state.layout) return null;
        return LAYOUT_MODEL.resolveView(state.layout, dock, viewDefinitions(dock).map(view => view.id));
    }

    function viewIsVisible(id) {
        const view = viewDefinition(id);
        return !!view && dockIsVisible(view.dock) && activeView(view.dock) === id;
    }

    function currentLayout() {
        return state && state.layout ? state.layout.layout : 'code';
    }

    /* ---- Changes ---- */

    // The one way to change the arrangement: draws it, remembers it and tells the others.
    function changeLayout(next, options) {
        if (!state || !next || next === state.layout) return false;
        const before = LAYOUT_MODEL.DOCKS.filter(dock => dockIsVisible(dock));
        const focused = document.activeElement;
        state.layout = next;
        renderLayout({ animate: LAYOUT_MODEL.DOCKS.filter(dock => !before.includes(dock)) });
        // A dock that closed under the keyboard must not leave it nowhere.
        if (focused && focused.closest && focused.closest('.cs-dock[hidden], .cs-view[hidden]')) focusEditor();
        if (!(options && options.save === false)) saveState();
        emit('layout', { layout: currentLayout() });
        return true;
    }

    function leaveZen() {
        if (!state.zenMode) return false;
        state.zenMode = false;
        return true;
    }

    // Opens the dock of a view and brings the view to the front. { focus: true } also puts the keyboard into it.
    function showView(id, options) {
        const view = viewDefinition(id);
        if (!state || !view || !viewAvailable(id)) return false;
        const zen = leaveZen();
        const changed = changeLayout(LAYOUT_MODEL.show(state.layout, view.dock, id, layoutMode()));
        if (zen && !changed) renderLayout();
        if (options && options.focus) focusView(id);
        return true;
    }

    function focusView(id) {
        const mounted = state.views.get(id);
        if (mounted && viewIsVisible(id)) mounted.handle.focus();
    }

    function hideDock(dock) {
        if (state) changeLayout(LAYOUT_MODEL.hide(state.layout, dock, layoutMode()));
    }

    function toggleDock(dock) {
        if (!state) return;
        if (leaveZen()) {
            renderLayout();
            if (dockIsVisible(dock)) return; // It was only covered by zen mode.
        }
        changeLayout(LAYOUT_MODEL.toggle(state.layout, dock, layoutMode()));
    }

    // For buttons and shortcuts that stand for one view: shows it, or closes its dock when it is in front already.
    function toggleView(id, options) {
        const view = viewDefinition(id);
        if (!view) return;
        if (viewIsVisible(id)) hideDock(view.dock);
        else showView(id, options || { focus: true });
    }

    function applyLayout(layout) {
        if (!state) return;
        const zen = leaveZen();
        if (!changeLayout(LAYOUT_MODEL.setLayout(state.layout, layout)) && zen) renderLayout();
    }

    // Can the layout be offered? Debug has no purpose before a debugger is there.
    function layoutAvailable(layout) {
        return layout !== 'debug' || viewAvailable('debug');
    }

    function toggleZenMode() {
        state.zenMode = !state.zenMode;
        renderLayout();
        focusEditor();
        emit('layout', { layout: currentLayout() });
    }

    function sectionIsOpen(name) {
        return state.layout.sections[name] === true;
    }

    function setSectionOpen(name, open) {
        const next = LAYOUT_MODEL.setSection(state.layout, name, open);
        if (next === state.layout) return;
        state.layout = next;
        saveState();
    }

    function closeDockOverlays() {
        if (state && state.layout) changeLayout(LAYOUT_MODEL.closeOverlays(state.layout), { save: false });
    }

    /* ---- Drawing ---- */

    function renderLayout(options) {
        const root = studioRoot();
        if (!root || !state.layout) return;
        const bounds = studioBounds();
        const fitted = LAYOUT_MODEL.fit(state.layout, bounds.width, bounds.height, bounds);
        state.layoutMode = fitted.mode;
        setAttribute(root, 'data-mode', fitted.mode);
        setAttribute(root, 'data-layout', state.layout.layout);
        setAttribute(root, 'data-zen', state.zenMode ? 'true' : 'false');
        LAYOUT_MODEL.DOCKS.forEach(dock => {
            const host = dockPart(dock);
            const resizer = root.querySelector(`[data-dock-resize="${dock}"]`);
            const visible = dockIsVisible(dock);
            const size = fitted[dock].size || LAYOUT_MODEL.dockState(state.layout, dock).size;
            root.style.setProperty(`--cs-${dock}-size`, size + 'px');
            setAttribute(root, `data-${dock}`, visible ? 'open' : 'closed');
            host.classList.toggle('is-overlay', fitted[dock].overlay);
            if (visible && host.hidden && options && options.animate && options.animate.includes(dock)) playDockEntrance(host);
            host.hidden = !visible;
            resizer.hidden = !visible;
            setAttribute(resizer, 'aria-valuenow', size);
            setAttribute(resizer, 'aria-valuemin', fitted[dock].min);
            setAttribute(resizer, 'aria-valuemax', Number.isFinite(fitted[dock].max) ? fitted[dock].max : size);
            renderDockViews(dock, visible);
        });
        renderRail();
        renderDeckState();
        renderWindowMenus();
        scheduleTerminalFit();
    }

    // Short and quiet, and only when the user opened the dock. The size is there at once, so nothing beside it moves twice.
    function playDockEntrance(host) {
        host.classList.remove('is-entering');
        void host.offsetWidth;
        host.classList.add('is-entering');
        host.addEventListener('animationend', () => host.classList.remove('is-entering'), { once: true });
    }

    // Back to the code: the editor of the active tab, or what the editor area shows instead of one.
    function focusEditor() {
        const tab = activeTab();
        const editor = tab && (tab.kindHandle || (state.splitMode && state.splitFocus === 'secondary' && tab === state.splitPrimaryTab && tab.secondaryView) || tab.view);
        if (editor && typeof editor.focus === 'function') {
            editor.focus();
            return;
        }
        const host = shellPart('[data-editor]');
        if (!host) return;
        host.tabIndex = -1;
        host.focus({ preventScroll: true });
    }

    function dockPart(dock) {
        return studioRoot().querySelector(`.cs-dock[data-dock="${dock}"]`);
    }

    function viewHost(id) {
        const mounted = state && state.views.get(id);
        return mounted ? mounted.host : null;
    }

    // Shows the active view of a dock, building it on its first appearance, and hides the others.
    function renderDockViews(dock, visible) {
        const active = activeView(dock);
        const body = dockPart(dock).querySelector('.cs-dock-body');
        const ready = state.phase === 'ready';
        const shown = visible && ready ? active : null;
        let mounted = active && state.views.get(active);
        if (shown && !mounted) {
            const host = document.createElement('section');
            host.className = 'cs-view';
            host.dataset.view = active;
            host.id = `cs-view-${studioDomId()}-${active}`;
            if (dock !== 'left') host.setAttribute('role', 'tabpanel');
            host.setAttribute('aria-label', viewTitle(active));
            body.append(host);
            mounted = { id: active, host, shown: false, handle: null };
            state.views.set(active, mounted);
            hideOtherViews(dock, active);
            mounted.shown = true;
            mounted.handle = mountView(active, host);
        } else {
            hideOtherViews(dock, active);
            if (mounted) {
                const returns = !!shown && !mounted.shown;
                mounted.host.hidden = false;
                mounted.shown = !!shown;
                if (returns) mounted.handle.update();
            }
        }
        setAttribute(body, 'aria-busy', visible && !ready ? 'true' : null);
        renderDockHead(dock);
    }

    function hideOtherViews(dock, active) {
        state.views.forEach(view => {
            const definition = viewDefinition(view.id);
            if (!definition || definition.dock !== dock || view.id === active) return;
            view.host.hidden = true;
            view.shown = false;
        });
    }

    let studioDomIds = 0;

    // A part of element ids: two windows of the app live in one document.
    function studioDomId() {
        if (!state.domId) state.domId = ++studioDomIds;
        return state.domId;
    }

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
        if (dock !== 'left') showActiveDockTab(head.querySelector('[role="tablist"]'), id); // The buttons beside the tabs take their room first.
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
        if (tabs) tabs.addEventListener('keydown', bind(event => moveInToolbar(event, tabs, '[role="tab"]', true)));
    }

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
        button.innerHTML = '<span class="cs-action-icon"></span>' + (action.text ? '<span class="cs-action-text"></span>' : '');
        button.addEventListener('click', bind(() => {
            const mounted = state.views.get(view);
            const current = mounted && mounted.handle.actions().find(item => item.id === action.id);
            if (current && !current.disabled && typeof current.run === 'function') current.run(button);
        }));
        return button;
    }

    function updateDockAction(button, { action }) {
        setIcon(button.querySelector('.cs-action-icon'), action.icon || '', 14);
        if (action.text) setText(button.querySelector('.cs-action-text'), action.text);
        setAttribute(button, 'title', action.title || '');
        setAttribute(button, 'aria-label', action.title || '');
        setAttribute(button, 'aria-pressed', action.active === undefined ? null : String(!!action.active));
        button.classList.toggle('is-active', !!action.active);
        button.disabled = !!action.disabled;
    }

    /* ---- Rail ---- */

    function renderRail() {
        const rail = shellPart('[data-activity-bar]');
        if (!rail) return;
        const visible = dockIsVisible('left');
        const active = activeView('left');
        const items = viewDefinitions('left').map(view => ({
            key: view.id, icon: view.icon, title: viewTooltip(view), badge: viewBadge(view.id), active: visible && view.id === active, pressed: true,
            run: () => toggleView(view.id)
        }));
        items.push({ key: 'spacer' });
        if (editorKindTable.has('start')) items.push({ key: 'home', icon: 'home', title: tr('codeStudio.home', 'Home'), run: () => runCommand('home') });
        items.push({ key: 'settings', icon: 'settings', title: commandTitle('open-settings'), run: () => runCommand('open-settings') });
        syncChildren(rail, items, item => {
            if (item.key === 'spacer') {
                const spacer = document.createElement('span');
                spacer.className = 'cs-rail-spacer';
                return spacer;
            }
            const button = studioButton('cs-rail-btn', item.run);
            button.dataset.activity = item.key;
            button.innerHTML = csIcon(item.icon, 19) + '<span class="cs-rail-badge" hidden></span>';
            return button;
        }, (button, item) => {
            if (item.key === 'spacer') return;
            const badge = button.querySelector('.cs-rail-badge');
            button.classList.toggle('is-active', !!item.active);
            setAttribute(button, 'title', item.title);
            setAttribute(button, 'aria-label', item.badge ? `${item.title}, ${item.badge}` : item.title);
            setAttribute(button, 'aria-pressed', item.pressed ? String(!!item.active) : null);
            setText(badge, item.badge && item.badge.length > 2 ? '99+' : item.badge || '');
            badge.hidden = !item.badge;
        });
        if (!rail.dataset.wired) {
            rail.dataset.wired = 'true';
            rail.setAttribute('role', 'toolbar');
            rail.setAttribute('aria-orientation', 'vertical');
            rail.addEventListener('keydown', bind(event => moveInToolbar(event, rail, '.cs-rail-btn')));
        }
        keepOneTabStop(rail, '.cs-rail-btn', '.is-active');
    }

    /* ---- Updates ---- */

    // Draws the views that are on screen again. The others catch up when they are shown.
    function refreshViews() {
        if (!state || state.phase !== 'ready') return;
        state.views.forEach(view => { if (view.shown && view.handle && viewIsVisible(view.id)) view.handle.update(); });
        refreshHeads();
    }

    // Names, badges and actions of the docks and the rail, without the content of the views.
    function refreshHeads() {
        if (!state || !studioRoot() || !state.layout) return;
        LAYOUT_MODEL.DOCKS.forEach(dock => { if (dockIsVisible(dock)) renderDockHead(dock); });
        renderRail();
    }

    /* ---- Sizes ---- */

    function wireResizers() {
        studioRoot().querySelectorAll('[data-dock-resize]').forEach(handle => wireResizer(handle, handle.dataset.dockResize));
    }

    function wireResizer(handle, dock) {
        const vertical = dock === 'bottom';
        // Towards the editor the dock grows.
        const direction = dock === 'left' ? 1 : -1;
        const resize = size => {
            const next = LAYOUT_MODEL.setSize(state.layout, dock, size, studioBounds());
            if (next === state.layout) return;
            state.layout = next;
            renderDockSizes();
        };
        const finish = () => {
            saveState();
            scheduleTerminalFit();
            emit('layout', { layout: currentLayout() });
        };
        const reset = () => { resize(LAYOUT_MODEL.defaultSize(currentLayout(), dock)); finish(); };
        let drag = null;
        handle.addEventListener('pointerdown', bind(event => {
            if (event.button) return;
            event.preventDefault();
            handle.setPointerCapture(event.pointerId);
            drag = { id: event.pointerId, from: vertical ? event.clientY : event.clientX, size: parseFloat(handle.getAttribute('aria-valuenow')), moved: false };
        }));
        handle.addEventListener('pointermove', bind(event => {
            if (!drag || event.pointerId !== drag.id) return;
            const delta = (vertical ? event.clientY : event.clientX) - drag.from;
            if (!drag.moved && Math.abs(delta) < 2) return;
            drag.moved = true;
            studioRoot().dataset.resizing = vertical ? 'row' : 'column'; // The preview frame must not swallow the pointer.
            resize(drag.size + delta * direction);
        }));
        const end = bind(event => {
            if (!drag || event.pointerId !== drag.id) return;
            const moved = drag.moved;
            drag = null;
            delete studioRoot().dataset.resizing;
            if (moved) finish();
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => handle.addEventListener(type, end));
        handle.addEventListener('dblclick', bind(reset));
        handle.addEventListener('keydown', bind(event => {
            const keys = vertical ? { ArrowUp: 1, ArrowDown: -1 } : { ArrowRight: direction, ArrowLeft: -direction };
            const step = event.shiftKey ? RESIZE_STEP_LARGE : RESIZE_STEP;
            if (keys[event.key]) resize(parseFloat(handle.getAttribute('aria-valuenow')) + keys[event.key] * step);
            else if (event.key === 'Home') resize(LAYOUT_MODEL.LIMITS[dock].min);
            else if (event.key === 'End') resize(Number(handle.getAttribute('aria-valuemax')) || 4000);
            else if (event.key === 'Enter') reset();
            else return;
            event.preventDefault();
            event.stopPropagation();
            finish();
        }));
    }

    // Only the numbers, many times a second while dragging.
    function renderDockSizes() {
        const root = studioRoot();
        const bounds = studioBounds();
        const fitted = LAYOUT_MODEL.fit(state.layout, bounds.width, bounds.height, bounds);
        LAYOUT_MODEL.DOCKS.forEach(dock => {
            if (!fitted[dock].visible) return;
            root.style.setProperty(`--cs-${dock}-size`, fitted[dock].size + 'px');
            const resizer = root.querySelector(`[data-dock-resize="${dock}"]`);
            setAttribute(resizer, 'aria-valuenow', fitted[dock].size);
            setAttribute(resizer, 'aria-valuemin', fitted[dock].min);
            if (Number.isFinite(fitted[dock].max)) setAttribute(resizer, 'aria-valuemax', fitted[dock].max);
        });
    }

    // Follows the size of the window. The model decides from the width whether docks lie beside the editor or above it.
    function watchStudioSize() {
        const instance = state;
        const root = studioRoot();
        if (typeof ResizeObserver !== 'function') return;
        let width = 0;
        let height = 0;
        const observer = new ResizeObserver(bindInstance(instance, entries => {
            const box = entries[entries.length - 1].contentRect;
            if (!box.width || (box.width === width && box.height === height)) return; // minimised, or nothing new
            width = box.width;
            height = box.height;
            if (LAYOUT_MODEL.mode(width) !== state.layoutMode) {
                state.layout = LAYOUT_MODEL.closeOverlays(state.layout);
                renderLayout();
                emit('layout', { layout: currentLayout() });
            } else {
                renderDockSizes();
            }
        }));
        observer.observe(root);
        registerDisposer(() => observer.disconnect());
    }

    // A dock that lies above the editor closes with a press beside it and with Escape.
    function wireDockOverlays() {
        const root = studioRoot();
        const open = () => ['left', 'right'].find(dock => LAYOUT_MODEL.overlays(layoutMode(), dock) && dockIsVisible(dock));
        root.addEventListener('pointerdown', bind(event => {
            const dock = open();
            if (!dock || event.target.closest(`.cs-dock[data-dock="${dock}"], [data-dock-resize="${dock}"], .cs-rail`)) return;
            closeDockOverlays();
        }), true);
        root.addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape' || event.defaultPrevented || !open()) return;
            event.preventDefault();
            closeDockOverlays();
            focusEditor();
        }));
    }

    // Opening a file is the end of what an overlay dock was opened for.
    on('file-open', ({ restored }) => { if (!restored) closeDockOverlays(); });
    on('git-status', () => refreshHeads());
    on('problems', () => refreshHeads());

    function disposeViews(instance) {
        runWithInstance(instance, () => instance.views.forEach(view => view.handle && view.handle.dispose()));
        instance.views.clear();
    }
