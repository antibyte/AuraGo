    // The deck: menus, layouts, command center, run control and the switches of the docks. It lies in the title bar of the
    // window; where a window has none it is the first row of the app. What does not fit goes into a menu, step by step:
    //   1 the layouts become one button     2 the dock switches move into that button's menu
    //   3 the menus become one button       4 the layout button goes into that menu, the run control shows only its signs
    const DECK_GAP = 24;       // free on each side of the command center
    const DECK_CENTER = 260;   // the command center does not get smaller than this before the next step
    const DECK_CENTER_SMALL = 120;
    const DECK_CENTER_MAX = 500;
    const DECK_LEVELS = 4;
    const DECK_LAYOUTS = ['code', 'debug', 'review'];
    const DECK_DOCKS = [['sidebar', 'left'], ['bottom-dock', 'bottom'], ['right-dock', 'right']];

    function deckMarkup() {
        const menu = tr('codeStudio.menu', 'Menu');
        const command = (className, id, icon, size) => `<button type="button" class="${className}" data-command="${id}">${csIcon(icon, size)}</button>`;
        return `<div class="cs-deck-side" data-side="left">
                <span class="cs-deck-logo" aria-hidden="true">${csIcon('spark', 19)}</span>
                <button type="button" class="cs-iconbtn cs-deck-menu-button" data-deck-menu aria-haspopup="menu" title="${esc(menu)}" aria-label="${esc(menu)}">${csIcon('menu', 17)}</button>
                <div class="cs-deck-menus" role="menubar" aria-label="${esc(menu)}">${studioMenus().map((item, index) =>
                    `<button type="button" class="cs-deck-menu" role="menuitem" aria-haspopup="menu" aria-expanded="false" tabindex="${index ? -1 : 0}" data-deck-menu-id="${item.id}">${esc(item.label)}</button>`).join('')}</div>
                <div class="cs-seg cs-deck-layouts" role="group" aria-label="${esc(tr('codeStudio.layout', 'Layout'))}">${DECK_LAYOUTS.map(layout =>
                    `<button type="button" data-deck-layout="${layout}" data-command="layout-${layout}">${esc({ code: tr('codeStudio.layoutCodeShort', 'Code'), debug: tr('codeStudio.layoutDebugShort', 'Debug'), review: tr('codeStudio.layoutReviewShort', 'Review') }[layout])}</button>`).join('')}</div>
                <button type="button" class="cs-iconbtn cs-deck-layout-button" data-deck-layouts aria-haspopup="menu"></button>
            </div>
            <div class="cs-deck-center" data-deck-center data-titlebar-nodrag>
                ${csIcon('search', 14)}<button type="button" class="cs-deck-project" data-ws-switcher aria-haspopup="menu"><span></span></button>
                <button type="button" class="cs-deck-palette" data-action="command-palette">
                    <span class="cs-deck-hint">${esc(tr('codeStudio.commandCenter', 'File, command or symbol'))}</span><kbd class="cs-kbd">${esc(shortcutText('Ctrl+P'))}</kbd>
                </button>
            </div>
            <div class="cs-deck-side" data-side="right">
                <div class="cs-run" role="group" aria-label="${esc(tr('desktop.menu_run', 'Run'))}">
                    <button type="button" class="cs-run-entry" data-run-entry aria-haspopup="menu"><span class="cs-run-badge"></span><span class="cs-run-label"></span>${csIcon('chevron-down', 12)}</button>
                    <button type="button" class="cs-run-start" data-action="run">${csIcon('run', 14)}</button>
                </div>
                <div class="cs-deck-docks" role="group" aria-label="${esc(tr('codeStudio.docks', 'Panels'))}">${DECK_DOCKS.map(([id, dock]) => command('cs-iconbtn', id, 'panel-' + dock, 17)).join('')}</div>
                <button type="button" class="cs-sr" data-action="save" tabindex="-1">${esc(tr('codeStudio.save', 'Save'))}</button>
            </div>
            <div data-window-menu-host hidden></div>`;
    }

    // Called once for each new window, also when the desktop draws the app again: the slot is empty then.
    function mountDeck() {
        const instance = state;
        const element = document.createElement('header');
        element.className = 'cs-deck';
        element.dataset.deck = '';
        element.innerHTML = deckMarkup();
        const deck = instance.deck = { element, level: -1, width: 0, measured: '' };
        wireDeck(element);
        const setSlot = instance.context.setWindowTitlebarSlot;
        const inTitlebar = typeof setSlot === 'function' && setSlot(instance.windowId, element, { inlineMenus: true, aiButton: false }) !== false;
        element.dataset.place = inTitlebar ? 'titlebar' : 'app';
        if (!inTitlebar) studioRoot().prepend(element);
        renderDeckState();
        const observer = new ResizeObserver(bindInstance(instance, () => fitDeck()));
        observer.observe(element);
        registerDisposer(() => {
            observer.disconnect();
            if (inTitlebar) setSlot(instance.windowId, null);
            element.remove();
            deck.element = document.createElement('div');
        });
    }

    function wireDeck(element) {
        element.addEventListener('click', bind(event => {
            const button = event.target.closest('button[data-command]');
            if (button) runCommand(button.dataset.command);
            else if (!event.target.closest('button') && event.target.closest('[data-deck-center]')) runCommand('go-to-file'); // its icon and edges
        }));
        const click = (selector, fn) => {
            const button = element.querySelector(selector);
            button.addEventListener('click', bind(() => fn(button)));
        };
        click('[data-ws-switcher]', button => openWorkspaceMenu(button));
        click('[data-action="command-palette"]', () => runCommand('go-to-file'));
        click('[data-action="run"]', () => runCommand('run-entry'));
        click('[data-action="save"]', () => runCommand('save'));
        click('[data-run-entry]', button => openMenu(button, runEntryMenu, { label: tr('codeStudio.runWhat', 'Run'), minWidth: 240 }));
        click('[data-deck-layouts]', button => openMenu(button, () => deckLayoutMenu(state.deck.level >= 2), { label: tr('codeStudio.layout', 'Layout') }));
        click('[data-deck-menu]', button => openMenu(button, deckMenu, { label: tr('codeStudio.menu', 'Menu') }));
        element.addEventListener('contextmenu', bind(event => { if (event.target.closest('button')) event.preventDefault(); }));
        wireDeckMenubar(element.querySelector('[role="menubar"]'));
    }

    // A menu bar as everywhere: a press opens, then the pointer or the arrow keys walk through the bar.
    function wireDeckMenubar(bar) {
        const buttons = Array.from(bar.children);
        let open = null;
        const focus = button => {
            buttons.forEach(item => { item.tabIndex = item === button ? 0 : -1; });
            button.focus({ preventScroll: true });
        };
        const show = (button, enter) => {
            const menu = studioMenus().find(item => item.id === button.dataset.deckMenuId);
            const handle = openMenu(button, menu.items, {
                label: menu.label, enter, gap: 4, minWidth: 230,
                onSwitch: step => {
                    const next = buttons[(buttons.indexOf(button) + step + buttons.length) % buttons.length];
                    focus(next);
                    show(next, true);
                },
                onClose: () => { if (open && open.button === button) open = null; }
            });
            open = handle ? { button, handle } : null;
        };
        buttons.forEach(button => {
            button.addEventListener('click', bind(event => {
                focus(button);
                show(button, !event.detail); // Without a pointer the first item is active.
            }));
            button.addEventListener('pointerenter', bind(event => {
                if (!open || open.button === button || event.pointerType === 'touch') return;
                focus(button);
                show(button, false);
            }));
        });
        bar.addEventListener('keydown', bind(event => {
            const at = buttons.indexOf(document.activeElement);
            const to = { ArrowRight: (at + 1) % buttons.length, ArrowLeft: (at + buttons.length - 1) % buttons.length, Home: 0, End: buttons.length - 1 }[event.key];
            if (at < 0) return;
            if (event.key === 'ArrowDown') show(buttons[at], true);
            else if (to !== undefined) focus(buttons[to]);
            else return;
            event.preventDefault();
        }));
    }

    function deckLayoutMenu(withDocks) {
        return [...commandMenu(['layout-code', '?layout-debug', 'layout-review']), ...(withDocks ? commandMenu(['-', 'sidebar', 'bottom-dock', 'right-dock']) : []), ...commandMenu(['-', 'zen'])];
    }

    // The menu button: all menus as submenus, and what else had to go. Themes with a global menu bar show the menus there.
    function deckMenu() {
        const menus = document.body.dataset.globalMenus === 'true' ? [] : studioMenus().map(menu => ({ label: menu.label, items: menu.items }));
        return [...menus, { type: 'separator' }, ...(state.deck.level >= DECK_LEVELS ? deckLayoutMenu(true) : [])];
    }

    /* ---- State ---- */

    // Writes what can change into the deck. Cheap enough to be called after every step.
    function renderDeckState() {
        const deck = state && state.deck;
        if (!deck) return;
        const { element } = deck;
        const find = selector => element.querySelector(selector);
        const ready = state.phase === 'ready';
        element.dataset.zen = String(!!state.zenMode);
        const layout = currentLayout();
        element.querySelectorAll('[data-deck-layout]').forEach(button => {
            const id = button.dataset.deckLayout;
            button.hidden = !layoutAvailable(id);
            setAttribute(button, 'aria-pressed', String(id === layout));
            setAttribute(button, 'title', commandLabel('layout-' + id));
        });
        const layoutButton = find('[data-deck-layouts]');
        setIcon(layoutButton, layout === 'review' ? 'review' : layout === 'debug' ? 'debug' : 'layout', 17);
        const layoutTitle = `${tr('codeStudio.layout', 'Layout')}: ${commandLabel('layout-' + layout)}`;
        setAttribute(layoutButton, 'title', layoutTitle);
        setAttribute(layoutButton, 'aria-label', layoutTitle);
        DECK_DOCKS.forEach(([id, dock]) => {
            const button = find(`[data-command="${id}"]`);
            const visible = dockIsVisible(dock);
            button.classList.toggle('is-active', visible);
            setAttribute(button, 'aria-pressed', String(visible));
            setAttribute(button, 'title', commandTitle(id));
            setAttribute(button, 'aria-label', commandLabel(id));
        });
        const project = find('[data-ws-switcher]');
        const name = projectName();
        setText(project.firstChild, name);
        setAttribute(project, 'data-remote-state', workspaceChipState());
        const where = `${name} \u2013 ${workspaceIsRemote() ? workspaceHostLabel() : tr('codeStudio.container', 'Container')}`;
        setAttribute(project, 'title', `${where}\n${commandLabel('workspace-switch')}`);
        setAttribute(project, 'aria-label', `${tr('codeStudio.workspaceMenu', 'Workspaces')}: ${where}`);
        setAttribute(find('[data-action="command-palette"]'), 'title', commandTitle('go-to-file'));
        project.disabled = find('[data-run-entry]').disabled = find('[data-action="command-palette"]').disabled = !ready;
        renderDeckRun(element, ready);
        find('[data-action="save"]').disabled = !ready || policyDisables('save');
        fitDeck();
    }

    function renderDeckRun(element, ready) {
        const entry = selectedRunEntry();
        const label = runEntryLabel(entry);
        const button = element.querySelector('[data-run-entry]');
        const badge = button.querySelector('.cs-run-badge');
        const sign = entry === CURRENT_FILE_ENTRY ? '' : RUN_ENTRY_FILES[entry.kind];
        if (badge.dataset.sign !== sign + '|') {
            badge.dataset.sign = sign + '|';
            badge.innerHTML = sign ? fileBadge(sign) : csIcon('run-file', 14);
        }
        setText(button.querySelector('.cs-run-label'), label);
        const choose = tr('codeStudio.runChoose', 'Choose what to run: {{name}}', { name: label });
        setAttribute(button, 'title', choose);
        setAttribute(button, 'aria-label', choose);
        const start = element.querySelector('[data-action="run"]');
        start.disabled = !ready || !commandAvailable('run-entry');
        setAttribute(start, 'title', titleWithReason(commandTitle('run-entry'), entry === CURRENT_FILE_ENTRY ? 'run' : 'run-entry'));
        setAttribute(start, 'aria-label', commandLabel('run-entry'));
    }

    /* ---- Fitting ---- */

    // Finds the first step at which everything has its natural width and the command center enough room, and puts the center
    // in the middle of the window as far as the sides allow. It measures only when the width or a text has changed.
    function fitDeck() {
        const deck = state && state.deck;
        if (!deck) return;
        const { element } = deck;
        const width = element.clientWidth;
        if (!width) return;
        const texts = [width, projectName(), element.querySelector('.cs-run-label').textContent, document.body.dataset.theme, document.body.dataset.globalMenus, layoutAvailable('debug')].join('|');
        if (deck.measured === texts) return;
        deck.measured = texts;
        const sides = Array.from(element.querySelectorAll('.cs-deck-side'));
        const padding = parseFloat(getComputedStyle(element).paddingLeft) + parseFloat(getComputedStyle(element).paddingRight);
        const studio = parseFloat(getComputedStyle(studioRoot()).width) || width;
        for (let level = studio < LAYOUT_MODEL.BREAK_SIDES ? DECK_LEVELS : 0; level <= DECK_LEVELS; level += 1) {
            element.dataset.level = String(level);
            const used = sides.reduce((sum, side) => sum + side.offsetWidth, 0);
            const center = level < DECK_LEVELS ? DECK_CENTER : DECK_CENTER_SMALL;
            deck.level = level;
            if (used + center + 2 * DECK_GAP + padding <= width) break;
        }
        if (deck.level === DECK_LEVELS) {
            element.style.gridTemplateColumns = 'max-content minmax(0, 1fr) max-content';
            return;
        }
        const [left, right] = sides.map(side => side.offsetWidth);
        const center = Math.min(DECK_CENTER_MAX, width - padding - left - right - 2 * DECK_GAP);
        const bar = (element.closest('.vd-window-titlebar') || element).getBoundingClientRect();
        const middle = bar.left + bar.width / 2 - element.getBoundingClientRect().left;
        const wanted = middle - center / 2 - DECK_GAP - padding / 2;
        const first = Math.round(Math.max(left, Math.min(wanted, width - padding - right - 2 * DECK_GAP - center)));
        element.style.gridTemplateColumns = `${first}px ${Math.floor(center)}px minmax(max-content, 1fr)`;
    }
