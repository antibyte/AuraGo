    // The view "ports" in the bottom dock: every port a program of the workspace listens on, also those that are not offered.
    //   pickPort()   asks for a port and opens it

    function mountPortsView(host) {
        host.classList.add('cs-ports');
        host.innerHTML = `
            <div class="cs-ports-note" data-ports-note role="status" hidden></div>
            <div class="cs-ports-scroll cs-scroll" tabindex="-1"><div class="cs-ports-list" role="grid" aria-label="${esc(tr('codeStudio.portsShow', 'Ports'))}"></div></div>
            <div class="cs-empty" data-ports-empty hidden></div>`;
        const list = createRowList(host.querySelector('.cs-ports-list'), {
            scroller: host.querySelector('.cs-ports-scroll'), create: createPortRow, update: updatePortRow,
            activate: ({ entry }) => openPort(entry.port), menu: (event, { entry }) => openMenu(event, () => portRowMenu(entry.port)),
            emptied: () => host.querySelector('.cs-ports-scroll').focus({ preventScroll: true })
        });
        const draw = () => drawPorts(host, list);
        portsShownChanged();
        draw();
        return {
            update: draw,
            focus() {
                if (list.items.length) list.focus(list.active);
                else (host.querySelector('[data-ports-empty] button') || host.querySelector('.cs-ports-scroll')).focus({ preventScroll: true });
            },
            actions: portsActions,
            dispose: () => list.dispose()
        };
    }

    function drawPorts(host, list) {
        const book = portBook();
        const ports = studioPorts();
        const why = portsTrouble(book);
        const code = why ? portTrouble(book.trouble).code : '';
        const steps = why ? portSteps(PORTS.portErrorInfo(code).steps, 0, lookForAllPorts, null) : [];
        list.set(ports.map(entry => ({ key: String(entry.port), entry })));
        host.classList.toggle('is-old', !!why);
        // Above a list: why it may be old. Without one the same stands where the list would be.
        const note = host.querySelector('[data-ports-note]');
        note.hidden = !why || !ports.length;
        drawPortsText(note, note.hidden ? '' : why, () => `<span class="cs-ports-note-icon">${csIcon('warning', 14)}</span><span class="cs-ports-note-text">${esc(why)}</span><span class="cs-ports-note-steps" data-steps></span>`, steps);
        const empty = host.querySelector('[data-ports-empty]');
        const title = why || (book.known ? tr('codeStudio.portsEmpty', 'No program is waiting for a connection.') : '');
        empty.hidden = ports.length > 0 || !title;
        drawPortsText(empty, empty.hidden ? '' : title, () => emptyPageParts(why ? 'warning' : 'ports', title, why ? '' : tr('codeStudio.portsEmptyHint', 'Start a server, and it appears here.'), why && steps.length ? ' ' : ''), why ? steps : []);
        host.querySelector('.cs-ports-scroll').hidden = !ports.length;
    }

    function drawPortsText(element, text, markup, steps) {
        if (element.dataset.shown !== text) {
            element.dataset.shown = text;
            element.innerHTML = text ? markup() : '';
        }
        const host = text && element.querySelector('[data-steps], .cs-empty-actions');
        if (host) drawPortSteps(host, steps, { small: host.dataset.steps !== undefined });
    }

    const PORT_ROW_ACTIONS = [
        ['preview', 'preview', () => tr('codeStudio.portPreview', 'Preview'), port => openPort(port)],
        ['tab', 'external', () => tr('codeStudio.portOwnTab', 'Open in its own tab'), port => openPort(port, { target: 'tab' })],
        ['copy', 'copy', () => tr('codeStudio.portCopy', 'Copy address'), port => copyPortAddress(port)]
    ];

    function createPortRow() {
        const row = document.createElement('div');
        row.className = 'cs-row cs-port-row';
        row.setAttribute('role', 'row');
        row.innerHTML = '<span class="cs-port-row-number" role="gridcell"></span><span class="cs-port-row-program" role="gridcell"></span><span class="cs-port-row-audience" role="gridcell"></span><span class="cs-port-row-pid" role="gridcell"></span><span class="cs-port-row-actions" role="gridcell"></span>';
        PORT_ROW_ACTIONS.forEach(([id, icon, label, run]) => {
            const button = studioButton('cs-iconbtn is-small', () => run(Number(row.dataset.key)));
            button.dataset.portRow = id;
            button.tabIndex = -1;
            button.innerHTML = csIcon(icon, 14);
            button.title = label();
            button.setAttribute('aria-label', label());
            row.lastChild.append(button);
        });
        return row;
    }

    function updatePortRow(row, { entry }) {
        const run = runOfPort(entry);
        const [number, program, audience, pid] = row.children;
        setText(number, String(entry.port));
        setText(program, portProgram(entry));
        program.classList.toggle('is-run', !!run);
        setAttribute(program, 'title', run && entry.process ? entry.process : null);
        setText(audience, runText(PORTS.audienceText(entry.addresses, workspaceIsRemote())));
        setAttribute(audience, 'title', entry.addresses.join(', ') || null);
        setText(pid, entry.pid ? 'PID ' + entry.pid : '');
        row.lastChild.querySelectorAll('[data-port-row="preview"], [data-port-row="tab"]').forEach(button => {
            button.disabled = !canWrite();
            setAttribute(button, 'title', canWrite() ? button.getAttribute('aria-label') : tr('codeStudio.readOnlyReason', 'The desktop is read-only.'));
        });
    }

    function portRowMenu(port) {
        const run = runOfPort(portEntry(port));
        const reason = canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        return [
            ...PORT_ROW_ACTIONS.map(([id, icon, label, act]) => ({ icon, label: label(), disabled: id !== 'copy' && !!reason, reason, run: () => act(port) })),
            ...(run ? [
                { type: 'separator' },
                { icon: run.debugged ? 'debug-console' : 'terminal', label: tr('codeStudio.portOutput', 'View output'), run: () => (run.debugged ? showView('debug-console', { focus: true }) : showRun(run.id, { focus: true })) },
                { icon: 'stop', label: tr('codeStudio.stopNamed', 'Stop: {{name}}', { name: RUNS.cleanLabel(run.name) }), disabled: !RUNS.isActive(run) || run.stopping, run: () => (run.debugged ? run.debugged.stop() : stopStudioRun(run)) }
            ] : [])
        ];
    }

    function portsActions() {
        const { mode } = portBook();
        const shown = runText(PORTS.modeText(mode));
        return [
            ...(shown ? [{ id: 'mode', icon: 'info', text: shown, title: `${tr('codeStudio.portInfo', 'How this page is shown')}: ${shown}`, run: button => openPortInfo(button, null) }] : []),
            { id: 'open', icon: 'external', title: titleWithReason(commandTitle('port-open'), 'port-open'), disabled: !commandAvailable('port-open'), run: () => runCommand('port-open') }
        ];
    }

    /* ---- Asking for a port ---- */

    async function pickPort() {
        const instance = state;
        const ports = studioPorts();
        const first = offeredPorts()[0] || ports[0];
        const label = tr('codeStudio.portPick', 'Which port?');
        const answer = await openStudioDialog({
            tag: 'form', className: 'cs-port-pick', label, cancelValue: null,
            markup: `<label>${esc(label)}<input name="value" value="${first ? first.port : ''}" placeholder="8080" inputmode="url" autocomplete="off" spellcheck="false"></label>
                <p class="cs-port-pick-hint" data-dialog-text>${esc(tr('codeStudio.portPickHint', 'A number, or an address such as localhost:8080/admin.'))}</p>
                ${ports.length ? `<div class="cs-port-pick-list cs-scroll" role="group" aria-label="${esc(tr('codeStudio.portsShow', 'Ports'))}">${ports.map(entry => `<button type="button" class="cs-row" data-port="${entry.port}"><span class="cs-port-row-number">${entry.port}</span><span class="cs-row-label">${esc(portProgram(entry))}</span></button>`).join('')}</div>` : ''}
                <div class="cs-modal-actions">
                    <button type="button" class="cs-btn" data-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                    <button type="button" class="cs-btn" data-own-tab>${esc(tr('codeStudio.portOwnTabShort', 'Own tab'))}</button>
                    <button type="submit" class="cs-btn is-primary">${esc(tr('codeStudio.portPreview', 'Preview'))}</button>
                </div>`,
            wire(form, close) {
                const input = form.querySelector('input');
                const hint = form.querySelector('[data-dialog-text]');
                const take = target => {
                    const typed = PORTS.typedPort(input.value);
                    if (typed) {
                        close({ ...typed, target });
                        return;
                    }
                    input.setAttribute('aria-invalid', 'true');
                    hint.setAttribute('role', 'alert');
                    hint.textContent = runWithInstance(instance, () => tr('codeStudio.portPickWrong', 'This is no port of the workspace. Enter a number between 1 and 65535.'));
                    input.focus();
                    input.select();
                };
                form.addEventListener('submit', event => {
                    event.preventDefault();
                    take('preview');
                });
                input.addEventListener('input', () => input.removeAttribute('aria-invalid'));
                form.querySelector('[data-own-tab]').addEventListener('click', () => take('tab'));
                form.querySelector('[data-cancel]').addEventListener('click', () => close(null));
                form.querySelectorAll('[data-port]').forEach(button => button.addEventListener('click', () => close({ port: Number(button.dataset.port), path: undefined, target: 'preview' })));
                return input;
            }
        });
        if (answer && isLiveInstance(instance)) runWithInstance(instance, () => openPort(answer.port, { path: answer.path, target: answer.target, focus: true }));
    }

    registerView({
        id: 'ports', dock: 'bottom', order: 35, icon: 'ports',
        title: () => tr('codeStudio.portsShow', 'Ports'),
        badge: () => (studioPorts().length ? formatNumber(studioPorts().length) : ''),
        mount: mountPortsView
    });

    on('ports', () => {
        const mounted = state.views.get('ports');
        if (mounted && mounted.shown) mounted.handle.update();
        refreshHeads();
    });
    // The names of the programs come with the runs.
    on('runs', () => {
        const mounted = state.views.get('ports');
        if (mounted && mounted.shown && studioPorts().length) mounted.handle.update();
    });

    registerStudioCommands('run', [
        ['port-open', () => tr('codeStudio.portOpen', 'Open port…'), { icon: 'external', writes: true, run: () => pickPort() }]
    ]);
    registerStudioCommands('view', [
        ['ports-show', () => tr('codeStudio.portsShow', 'Ports'), { icon: 'ports', checked: () => viewIsVisible('ports'), run: () => showView('ports', { focus: true }) }]
    ]);
