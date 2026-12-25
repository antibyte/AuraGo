    // The output of checks and formatters, as a view of the bottom dock. An entry of state.outputLines is one line:
    // { id, text, source, at, first }. first begins what one call has brought, and only there the time and the source stand.
    const MAX_OUTPUT_LINES = 5000;

    let outputLineIds = 0;

    function appendOutput(text, source) {
        const entries = state.outputLines;
        const at = Date.now();
        window.CodeStudioProblemsModel.outputLines(text).forEach((line, index) => entries.push({ id: ++outputLineIds, text: line, source: source || '', at, first: index === 0 }));
        if (entries.length > MAX_OUTPUT_LINES) entries.splice(0, entries.length - MAX_OUTPUT_LINES);
        if (viewIsVisible('output')) {
            renderOutputPanel();
            refreshHeads();
        }
    }

    function clearOutput() {
        state.outputLines = [];
        renderOutputPanel();
        refreshHeads();
    }

    // Lines are only added and taken away at the top, so a selection in them survives. The view follows the output while its
    // end is in sight.
    function renderOutputPanel() {
        const panel = viewHost('output');
        if (!panel) return;
        const list = panel.querySelector('[data-output-list]');
        const entries = state.outputLines;
        const atEnd = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 24;
        const kept = entries.length ? entries[0].id : Infinity;
        while (list.firstChild && Number(list.firstChild.dataset.line) < kept) list.firstChild.remove();
        const last = list.lastChild ? Number(list.lastChild.dataset.line) : 0;
        const added = document.createDocumentFragment();
        entries.forEach(entry => { if (entry.id > last) added.append(createOutputLine(entry)); });
        const grows = added.childNodes.length > 0;
        list.append(added);
        list.hidden = !entries.length;
        panel.querySelector('[data-output-empty]').hidden = entries.length > 0;
        if (grows && atEnd) panel.scrollTop = panel.scrollHeight;
    }

    function createOutputLine({ id, text, source, at, first }) {
        const line = document.createElement('div');
        line.className = `cs-output-line${first ? ' is-first' : ''}`;
        line.dataset.line = id;
        line.innerHTML = '<span class="cs-output-time"></span><span class="cs-output-source"></span><span class="cs-output-text"></span>';
        const [time, from, words] = line.children;
        if (first) {
            time.textContent = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { timeStyle: 'medium' }).format(at);
            setText(from, source);
            setAttribute(from, 'title', source);
        }
        let done = 0;
        TERMINAL_MODEL.findLinks(text).forEach(link => {
            if (!link.url && !link.line) return;
            const button = document.createElement('a');
            button.className = 'cs-output-link';
            button.textContent = text.slice(link.start, link.end);
            button.csLink = link;
            words.append(text.slice(done, link.start), button);
            done = link.end;
        });
        words.append(text.slice(done));
        return line;
    }

    function openOutputLink(event) {
        const element = event.target.closest('.cs-output-link');
        if (!element || String(document.getSelection())) return;
        const link = element.csLink;
        const files = link.url ? [] : terminalFiles(link);
        if (link.url) openWebAddress(link.url);
        else if (files.length) openTerminalPlace(event, files, link);
        else flashStatus(tr('codeStudio.placeUnknown', '{{name}} is not in this project', { name: link.path }));
    }

    function outputMenu() {
        const selected = String(document.getSelection());
        const text = () => state.outputLines.map(entry => entry.text).join('\n');
        return [
            { label: tr('desktop.copy', 'Copy'), icon: 'copy', disabled: !selected, run: () => copyTextToClipboard(selected) },
            { label: tr('codeStudio.copyAll', 'Copy everything'), icon: 'copy', disabled: !state.outputLines.length, run: () => copyTextToClipboard(text()) },
            { type: 'separator' },
            { label: tr('codeStudio.clearPanel', 'Clear'), icon: 'trash', disabled: !state.outputLines.length, run: clearOutput }
        ];
    }

    registerView({
        id: 'output', dock: 'bottom', order: 30, icon: 'output',
        title: () => tr('codeStudio.panelOutput', 'Output'),
        mount(host) {
            const label = tr('codeStudio.panelOutput', 'Output');
            host.classList.add('cs-scroll');
            host.dataset.outputPanel = '';
            host.innerHTML = `<div class="cs-output-list" data-output-list role="log" tabindex="0" aria-label="${esc(label)}" hidden></div>
                <div class="cs-empty" data-output-empty>${emptyPageParts('output', '', tr('codeStudio.outputEmpty', 'What checks and formatters print appears here.'))}</div>`;
            const list = host.querySelector('[data-output-list]');
            list.addEventListener('click', bind(openOutputLink));
            list.addEventListener('keydown', bind(event => {
                if (event.key !== 'Escape' || event.isComposing) return;
                event.preventDefault();
                event.stopPropagation();
                focusEditor();
            }));
            host.addEventListener('contextmenu', bind(event => {
                event.preventDefault();
                openMenu(event, outputMenu(), { label });
            }));
            renderOutputPanel();
            return {
                update: renderOutputPanel,
                focus() {
                    if (list.hidden) focusDockHead(host);
                    else list.focus({ preventScroll: true });
                },
                actions: () => [
                    ...outputFixActions(),
                    { id: 'copy', icon: 'copy', title: tr('codeStudio.copyAll', 'Copy everything'), disabled: !state.outputLines.length, run: () => copyTextToClipboard(state.outputLines.map(entry => entry.text).join('\n')) },
                    { id: 'clear', icon: 'trash', title: tr('codeStudio.clearPanel', 'Clear'), disabled: !state.outputLines.length, run: clearOutput }
                ]
            };
        }
    });
    viewShortcutOf('output', 'panel-output');

    // A view without anything to work on: the keyboard goes to the view itself, from where Tab goes on.
    function focusDockHead(host) {
        if (!host.hasAttribute('tabindex')) host.tabIndex = -1;
        host.focus({ preventScroll: true });
    }
