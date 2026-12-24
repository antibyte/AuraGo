// Helpers of code_studio_code_intelligence_browser_test.go: what stands in the code, in words that can be compared.
window.lab = {
    same: (got, want) => (JSON.stringify(got) === JSON.stringify(want) ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`),
    // All of a file fits on the screen: only what can be seen is asked.
    async large() {
        Object.assign(csRoot().closest('.vd-window').style, { left: '0', top: '0', width: '100vw', height: '100vh' });
        CodeStudioApp.command('hideDock', ['bottom'], csState().windowId);
        window.dispatchEvent(new Event('resize'));
        await csFrame();
    },
    tab: () => csState().openTabs[csState().activeTabIndex],
    async open(path) {
        await CodeStudioApp.openFile(path, true, csState().windowId);
        await csWait(() => lab.tab().path === path && lab.tab().view && lab.tab().view.dom.isConnected, 5000);
        await csFrame();
        return lab.tab();
    },
    ready: language => csWait(() => csState().lsp?.connections[language]?.state === 'ready', 10000),
    lineOf: (view, element) => view.state.doc.lineAt(view.posAtDOM(element)).number,
    // The rows above the functions: { line, text, element }
    rows({ view } = lab.tab()) {
        return [...view.dom.querySelectorAll('.cs-lens')].map(element => ({ line: lab.lineOf(view, element), text: element.textContent.trim(), element }));
    },
    hints({ view } = lab.tab()) {
        return [...view.dom.querySelectorAll('.cs-hint')].map(element => lab.lineOf(view, element) + ' ' + element.textContent.trim());
    },
    top({ view }, text) {
        return Math.round(view.documentTop + view.lineBlockAt(view.state.doc.toString().indexOf(text)).bottom); // Also where nothing is drawn.
    },
    outline: () => [...csRoot().querySelectorAll('.cs-outline-item')].map(row => row.textContent.replace(/\s+/g, ' ').trim()).join(' '),
    notices: () => [...document.querySelectorAll('.cs-notice, .vd-toast')].filter(item => item.getClientRects().length).map(item => item.textContent.trim()).join(' | '),
    caret(text) {
        const { view } = lab.tab();
        const at = view.state.doc.toString().indexOf(text);
        view.focus();
        view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
    },
    // A click on a word, with keys held. Returns how many cursors there are then.
    async click(text, keys = {}) {
        const { view } = lab.tab();
        const { left, top, bottom } = view.coordsAtPos(view.state.doc.toString().indexOf(text) + 1, 1);
        const init = { bubbles: true, cancelable: true, button: 0, buttons: 1, detail: 1, clientX: left, clientY: (top + bottom) / 2, ...keys };
        const target = document.elementFromPoint(init.clientX, init.clientY);
        target.dispatchEvent(new MouseEvent('mousedown', init));
        target.dispatchEvent(new MouseEvent('mouseup', { ...init, buttons: 0 }));
        await csFrame();
        return view.state.selection.ranges.length;
    },
    place() {
        const { path, focusedView, view } = lab.tab();
        const { state } = focusedView || view;
        const line = state.doc.lineAt(state.selection.main.head);
        return `${path.split('/').pop()}:${line.number}:${state.selection.main.head - line.from + 1}`;
    },
    calls: () => [...(csView('call-hierarchy')?.querySelectorAll('.cs-calls-row') || [])].map(row => `${row.querySelector('.cs-row-label').textContent} ${row.querySelector('.cs-calls-place').textContent.split('/').pop()}`)
};
