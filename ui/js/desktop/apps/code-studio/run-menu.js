    // The menu behind the name in the run group: what runs now, with a button that stops it, everything that can be started,
    // and what belongs to it. It stays open while something is stopped and shows what happens meanwhile.
    //   openRunMenu(anchor)   anchor: the element it hangs on, the group in the deck without one
    // A click on an entry chooses it, as in every other choice of the studio; its own small button starts it at once. The rows
    // are buttons side by side, which openMenu() does not have, so this is a popover in the look of a menu.

    const RUN_MENU_FILTER = 12;   // from so many entries on it begins with a field

    function openRunMenu(anchor) {
        const instance = state;
        const menu = { filter: '', input: null, list: null, handle: null, timer: 0 };
        const button = anchor && anchor.isConnected ? anchor : state.deck.element.querySelector('[data-run-entry]');
        const label = tr('codeStudio.runWhat', 'Run');
        menu.handle = openPopover(button, body => buildRunMenu(menu, body), {
            label, title: label, className: 'cs-run-menu', maxHeight: 620, focus: false, sheet: true,
            onClose: () => {
                clearInterval(menu.timer);
                if (instance.runMenu === menu) instance.runMenu = null;
            }
        });
        if (!menu.handle) return null;
        instance.runMenu = menu;
        // A folder that another program has made meanwhile comes in while the menu is open.
        lookAtProjectsSoon();
        // A time that goes on is written anew while it is looked at.
        menu.timer = setInterval(bindInstance(instance, () => { if (activeRuns().length && !document.hidden) drawRunMenu(menu); }), 1000);
        const chosen = menu.list.querySelector('[aria-current="true"]');
        if (chosen) chosen.scrollIntoView({ block: 'nearest' });
        // The keyboard of a phone would cover what the user wants to see.
        const first = menu.input && !window.matchMedia('(pointer: coarse)').matches ? menu.input : chosen || menu.list.querySelector('.cs-run-pick');
        if (first) first.focus({ preventScroll: true });
        return menu.handle;
    }

    function buildRunMenu(menu, body) {
        const entries = projectRunEntries().length;
        if (entries >= RUN_MENU_FILTER) {
            const search = tr('codeStudio.runFilter', 'Filter by name or command');
            const head = document.createElement('div');
            head.className = 'cs-popover-head cs-tab-filter';
            head.innerHTML = `${csIcon('search', 15)}<input type="text" autocomplete="off" spellcheck="false" aria-label="${esc(search)}" placeholder="${esc(search)}">`;
            menu.input = head.lastChild;
            menu.input.addEventListener('input', bind(() => {
                menu.filter = menu.input.value;
                drawRunMenu(menu);
            }));
            body.append(head);
        }
        menu.list = document.createElement('div');
        menu.list.className = 'cs-popover-scroll cs-run-list';
        body.append(menu.list);
        body.addEventListener('keydown', bind(event => onRunMenuKey(event, menu)));
        drawRunMenu(menu);
    }

    /* ---- What stands in it ---- */

    // Rows { key, sign, label, detail, code, current, reason, run(), side: [{ id, icon, label, run, disabled }], stays },
    // { key, header } and { key, line: true }.
    function runMenuRows(filter) {
        const terms = filter.toLowerCase().split(/\s+/).filter(Boolean);
        const wanted = (...texts) => terms.every(term => texts.join(' ').toLowerCase().includes(term));
        const projects = studioProjects();
        const selected = pendingRunChoice() ? null : selectedRunEntry();
        const active = activeRuns().filter(run => wanted(run.name, run.command));
        const current = wanted(runEntryLabel(CURRENT_FILE_ENTRY)) ? [runMenuEntry(CURRENT_FILE_ENTRY, selected)] : [];
        const groups = new Map();
        projectRunEntries().forEach(entry => {
            const project = projects.find(other => other.dir === entry.dir);
            const name = projects.length > 1 && project ? shownName(PROJECTS.projectLabel(project, projects)) : '';
            if (!wanted(name, entry.label, entry.command)) return;
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(runMenuEntry(entry, selected, name));
        });
        const rows = [
            ...(active.length ? [{ key: 'now', header: tr('codeStudio.runNow', 'Running now') }, ...active.map(runMenuRun)] : []),
            ...(current.length || groups.has('') ? [{ key: 'run', header: tr('codeStudio.runWhat', 'Run') }, ...current, ...(groups.get('') || [])] : []),
            ...Array.from(groups).filter(([name]) => name).flatMap(([name, entries]) => [{ key: 'project:' + entries[0].dir, header: name }, ...entries])
        ];
        if (terms.length) return rows.length ? rows : [{ key: 'none', empty: tr('codeStudio.runNoMatch', 'No entry has this name or command.') }];
        const troubles = runConfigTroubles().map(({ key, text, action }) => ({ key, sign: csIcon('warning', 16), tone: 'warning', label: text, wraps: true, title: action.label, run: action.run }));
        const commands = commandMenu([...(active.length ? [] : ['?stop-run']), ...(activeRuns().length > 1 ? ['?run-stop-all'] : []), '?debug-pick', 'run-checks', 'tests-all', 'new-terminal', '-', 'run-new-entry', 'run-edit-config'])
            .map((item, index) => (item.type === 'separator' ? { key: 'line:' + index, line: true }
                : { key: 'command:' + item.id, sign: csIcon(item.icon, 16), label: item.label, keys: item.shortcut, reason: item.disabled ? item.reason || notAvailable() : '', run: item.run }));
        return [...rows, ...(troubles.length ? [{ key: 'line:trouble', line: true }, ...troubles] : []), { key: 'line', line: true }, ...commands];
    }

    function runMenuRun(run) {
        const view = viewOfRun(run);
        const port = portsOfRun(run.id)[0];
        const label = runName(run);
        const took = RUNS.lasted(run, runsNow());
        const sign = view.state === 'stopping' ? 'loading' : view.tone === 'warning' ? 'unknown' : 'running';
        return {
            key: 'run:' + run.id, sign: RUN_DECK_SIGNS[sign](), label, title: `${label}\n${runText(view.word)}`, port: port ? ':' + port : '',
            detail: view.state === 'running' && !Number.isNaN(took) ? runText(RUNS.duration(took, { coarse: true })) : runText(view.word), run: () => showRun(run.id),
            side: [{ id: 'stop', icon: 'stop', label: tr('codeStudio.stopNamed', 'Stop: {{name}}', { name: label }), disabled: view.state === 'stopping', stays: true, run: () => stopStudioRun(run) }]
        };
    }

    function runMenuEntry(entry, selected, group = '') {
        const file = entry === CURRENT_FILE_ENTRY;
        const tab = activeTab();
        const path = file && isSourceTab(tab) ? tab.path : '';
        const label = group ? (entry.kind === 'app' ? tr('codeStudio.runPublishApp', 'Publish and open') : entry.label) : runEntryLabel(entry);
        const command = file ? (path ? baseName(path) : '') : RUNS.cleanLabel(entry.command, 200);
        const reason = runEntryReason(entry);
        const pick = () => selectRunEntry(entry);
        return {
            key: 'entry:' + (file ? 'file' : RUN_ENTRY_MODEL.entryKey(entry)), dir: entry.dir, sign: path || !file ? fileBadge(path || runEntrySign(entry)) : csIcon('run-file', 16), label, detail: command, code: !file,
            title: [label, command].filter(Boolean).join('\n'), current: entry === selected, run: pick,
            side: [
                ...(canEditEntry(entry) && canWrite() ? [{ id: 'edit', icon: 'edit', label: entry.kind === 'own' ? tr('codeStudio.runEditNamed', 'Edit: {{name}}', { name: label }) : tr('codeStudio.runAdaptNamed', 'Adapt: {{name}}', { name: label }), run: () => openRunEntryDialog(entry) }] : []),
                ...(canDebug(entry).ok ? [{
                    id: 'debug', icon: 'debug-start', label: tr('codeStudio.debugNamed', 'Debug: {{name}}', { name: label }),
                    run() {
                        pick();
                        debugEntry(entry);
                    }
                }] : []),
                {
                    id: 'start', icon: 'run', label: tr('codeStudio.runNamed', 'Run: {{name}}', { name: label }), disabled: !!reason, reason,
                    run() {
                        pick();
                        runEntry(entry);
                    }
                }
            ]
        };
    }

    /* ---- Drawing ---- */

    function drawRunMenu(menu) {
        const { list, input } = menu;
        const focused = list.contains(document.activeElement);
        syncChildren(list, runMenuRows(menu.filter), item => createRunMenuRow(menu, item), updateRunMenuRow);
        const picks = Array.from(list.querySelectorAll('.cs-run-pick'));
        const stop = picks.find(pick => pick === document.activeElement) || picks.find(pick => pick.getAttribute('aria-current') === 'true') || picks[0];
        picks.forEach(pick => setTabStop(pick, pick === stop));
        // What had the keyboard is gone, for instance a program that has ended.
        if (focused && !list.contains(document.activeElement)) (stop || input || menu.handle.body).focus({ preventScroll: true });
        if (menu.handle) menu.handle.reposition();
    }

    function createRunMenuRow(menu, item) {
        const row = document.createElement('div');
        if (item.header || item.line || item.empty) {
            row.className = item.header ? 'cs-menu-header' : item.line ? 'cs-menu-separator' : 'cs-run-none';
            if (item.line) row.setAttribute('role', 'separator');
            return row;
        }
        row.className = 'cs-run-row';
        const pick = studioButton('cs-menu-item cs-run-pick', () => {
            const { reason, run } = row.menuItem;
            if (reason) return flashStatus(reason, 4000);
            menu.handle.close();
            return run();
        });
        pick.innerHTML = '<span class="cs-menu-lead"></span><span class="cs-menu-label"></span><span class="cs-menu-check"></span><span class="cs-run-port"></span><span class="cs-menu-detail"></span><kbd class="cs-menu-keys"></kbd>';
        const side = document.createElement('span');
        side.className = 'cs-run-side';
        side.addEventListener('click', bind(event => {
            const button = event.target.closest('button');
            const action = button && row.menuItem.side.find(entry => entry.id === button.dataset.key);
            if (!action || action.disabled) return;
            if (!action.stays) menu.handle.close();
            action.run();
        }));
        row.append(pick, side);
        return row;
    }

    function updateRunMenuRow(row, item) {
        row.menuItem = item;
        if (item.header || item.empty) return setText(row, item.header || item.empty);
        if (item.line) return undefined;
        const [pick, side] = row.children;
        const [lead, label, check, port, detail, keys] = pick.children;
        if (lead.csSign !== item.sign) {
            lead.csSign = item.sign;
            lead.innerHTML = item.sign;
        }
        setAttribute(lead, 'data-cs-tone', item.tone);
        setText(label, item.label);
        label.classList.toggle('is-whole', !!item.wraps);
        setText(port, item.port || '');
        setText(detail, item.detail || '');
        detail.classList.toggle('is-code', !!item.code);
        setText(keys, item.keys || '');
        setIcon(check, item.current ? 'check' : '', 16);
        setAttribute(pick, 'aria-current', item.current ? 'true' : null);
        setAttribute(pick, 'aria-disabled', item.reason ? 'true' : null);
        setAttribute(pick, 'title', [item.title, item.reason].filter(Boolean).join('\n') || null);
        syncChildren(side, (item.side || []).map(action => ({ key: action.id, action })), () => {
            const button = studioButton('cs-iconbtn is-small');
            button.tabIndex = -1;
            return button;
        }, (button, { action }) => {
            setIcon(button, action.icon, 14);
            setAttribute(button, 'title', [action.label, action.reason].filter(Boolean).join('\n'));
            setAttribute(button, 'aria-label', action.label);
            setAttribute(button, 'aria-disabled', action.disabled ? 'true' : null);
        });
        setAttribute(row, 'data-buttons', (item.side || []).length || null);
        return undefined;
    }

    /* ---- The keyboard: up and down from row to row, right and left to the buttons of a row ---- */

    function onRunMenuKey(event, menu) {
        if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
        const { list, input } = menu;
        const picks = Array.from(list.querySelectorAll('.cs-run-pick'));
        const { target } = event;
        const go = element => {
            event.preventDefault();
            event.stopPropagation();
            if (!element) return;
            picks.forEach(pick => setTabStop(pick, element === pick || (!picks.includes(element) && pick === element.parentElement?.previousElementSibling)));
            element.focus({ preventScroll: true });
            element.scrollIntoView({ block: 'nearest' });
        };
        if (target === input) {
            if (event.key === 'ArrowDown') go(picks[0]);
            else if (event.key === 'ArrowUp') go(picks[picks.length - 1]);
            else if (event.key === 'Enter') {
                event.preventDefault();
                if (menu.filter.trim() && picks[0]) picks[0].click();
            }
            return;
        }
        const row = target.closest('.cs-run-row');
        const at = picks.indexOf(row && row.firstChild);
        const cells = row ? Array.from(row.querySelectorAll('button')) : [];
        const cell = cells.indexOf(target);
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step) go(at < 0 ? picks[step > 0 ? 0 : picks.length - 1] : at + step < 0 && input ? input : picks[(at + step + picks.length) % picks.length]);
        else if (event.key === 'Home' || event.key === 'End') go(picks[event.key === 'Home' ? 0 : picks.length - 1]);
        else if (event.key === 'ArrowRight' && cell >= 0) go(cells[Math.min(cell + 1, cells.length - 1)]);
        else if (event.key === 'ArrowLeft' && cell >= 0) go(cells[Math.max(cell - 1, 0)]);
        else if (Array.from(event.key).length === 1 && event.key !== ' ') {
            if (input) input.focus(); // The letter lands in the field.
            else go([...picks.slice(at + 1), ...picks.slice(0, at + 1)].find(pick => pick.children[1].textContent.toLowerCase().startsWith(event.key.toLowerCase())) || target);
        }
    }

    ['runs', 'ports', 'projects', 'tools'].forEach(name => on(name, () => { if (state.runMenu) drawRunMenu(state.runMenu); }));
