    // The output of checks and formatters, as a view of the bottom dock.
    const MAX_OUTPUT_LINES = 500;

    function appendOutput(text, source) {
        const entries = state.outputLines;
        String(text == null ? '' : text).split('\n').forEach(line => {
            if (!line && !entries.length) return;
            entries.push({ text: line, source: source || '' });
        });
        while (entries.length > MAX_OUTPUT_LINES) entries.shift();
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

    function renderOutputPanel() {
        const panel = viewHost('output');
        if (!panel) return;
        const entries = state.outputLines;
        panel.innerHTML = entries.length
            ? entries.map(entry => `<div class="cs-output-line"><span class="cs-output-source">${esc(entry.source)}</span><span class="cs-output-text">${esc(entry.text)}</span></div>`).join('')
            : `<div class="cs-empty">${csIcon('output', 28)}<div class="cs-empty-hint">${esc(tr('codeStudio.noOutput', 'No output yet. Run the program or the checks to see its output here.'))}</div></div>`;
        panel.scrollTop = panel.scrollHeight;
    }

    registerView({
        id: 'output', dock: 'bottom', order: 30, icon: 'output', shortcut: 'Ctrl+Shift+U',
        title: () => tr('codeStudio.panelOutput', 'Output'),
        mount(host) {
            host.classList.add('cs-scroll');
            host.dataset.outputPanel = '';
            renderOutputPanel();
            return {
                update: renderOutputPanel,
                actions: () => [{ id: 'clear', icon: 'trash', title: tr('codeStudio.clearPanel', 'Clear'), disabled: !state.outputLines.length, run: clearOutput }]
            };
        }
    });
