    // What the preview dock can show besides an HTML page of the workspace, such as the page of a server that runs in it. Each
    // source has an address row and a stage of its own, and its frame stays in its place: another source, a hidden dock or a
    // changed layout only hides it, because a frame that moves loads its page again.
    //
    //   registerPreviewSource({
    //     id, order, icon, label()       name in the menu that chooses between the sources
    //     available()                    false while there is nothing to choose; without it the source is always offered
    //     mount(host, bar)               builds it when it is shown for the first time: bar is the address row (its first
    //                                    button, the choice of the source, is there already), host the stage below it
    //     show(), hide()                 it comes to the front, or another one does. A closed dock is no reason for either
    //     reload(), openOutside()        the command "Reload preview" and the button for a browser tab
    //     focus()                        the keyboard goes to it
    //     canReload(), canOpenOutside()  false disables them
    //     reset()                        the window turns to another workspace: drop the page and every address
    //   })
    //   showPreviewSource(id, { focus })   opens the dock with this source; 'page' is the HTML preview (preview.js)
    //   previewSourceId()                  the one in front, 'page' at first

    const previewSourceTable = new Map();

    function registerPreviewSource(source) {
        return registerExtensionPoint(previewSourceTable, 'preview source', source.id, { order: 100, icon: 'preview', ...source }, ['label', 'mount']);
    }

    function previewSourceId() { return state.previewSource || 'page'; }

    function callPreviewSource(id, name, fallback, ...args) {
        const source = previewSourceTable.get(id);
        return callExtension(`${name}() of preview source "${id}"`, source && source[name], fallback, ...args);
    }

    // { host, bar } of the sources that were on screen in this window, by id.
    function previewSourceParts() { return state.previewSourceParts || (state.previewSourceParts = new Map()); }

    function previewSourceElement(id) {
        const pane = viewHost('preview');
        const parts = previewSourceParts();
        const known = parts.get(id);
        if (!pane || (known && known.element.parentNode === pane)) return known || null;
        const element = document.createElement('div');
        element.className = 'cs-preview-source';
        element.dataset.previewSource = id;
        element.innerHTML = '<div class="cs-hp-bar"></div><div class="cs-preview-stage"></div>';
        const [bar, host] = element.children;
        bar.append(createPreviewSourceButton());
        pane.append(element);
        const part = { element, bar, host };
        parts.set(id, part);
        callPreviewSource(id, 'mount', undefined, host, bar);
        return part;
    }

    function showPreviewSource(id, { focus = false } = {}) {
        if (id !== 'page' && !previewSourceTable.has(id)) return;
        const before = previewSourceId();
        state.previewSource = id;
        showView('preview');
        renderPreviewSource();
        if (before !== id) {
            callPreviewSource(before, 'hide');
            callPreviewSource(id, 'show');
            refreshHeads();
            syncPreviewEyeButton();
        }
        if (focus) callPreviewSource(id, 'focus');
    }

    function renderPreviewSource() {
        const pane = viewHost('preview');
        if (!pane) return;
        const id = previewSourceId();
        if (id !== 'page') previewSourceElement(id);
        setAttribute(pane, 'data-source', id);
        previewSourceParts().forEach((part, other) => { part.element.hidden = other !== id; });
        renderPreviewSourceButtons();
    }

    /* ---- The choice ---- */

    function offeredPreviewSources() {
        return byExtensionOrder(previewSourceTable).filter(source => source.id === previewSourceId() || callPreviewSource(source.id, 'available', true));
    }

    function createPreviewSourceButton() {
        const button = studioButton('cs-iconbtn cs-preview-choose', () => openMenu(button, () => [
            { header: tr('codeStudio.previewSource', 'What the preview shows') },
            { type: 'radio', icon: 'preview', label: tr('codeStudio.previewSourcePage', 'Page of the workspace'), checked: previewSourceId() === 'page', run: () => showPreviewSource('page') },
            ...offeredPreviewSources().map(source => ({ type: 'radio', icon: source.icon, label: callPreviewSource(source.id, 'label', source.id), checked: source.id === previewSourceId(), run: () => showPreviewSource(source.id) }))
        ], { label: tr('codeStudio.previewSource', 'What the preview shows') }));
        button.setAttribute('aria-haspopup', 'menu');
        button.title = tr('codeStudio.previewSource', 'What the preview shows');
        button.setAttribute('aria-label', button.title);
        return button;
    }

    // With nothing but pages there is no choice, and the row looks as it always did.
    function renderPreviewSourceButtons() {
        const pane = viewHost('preview');
        if (!pane) return;
        const id = previewSourceId();
        const source = previewSourceTable.get(id);
        pane.querySelectorAll('.cs-preview-choose').forEach(button => {
            button.hidden = id === 'page' && !offeredPreviewSources().length;
            setIcon(button, source ? source.icon : 'preview', 15);
        });
    }

    // For resetPreview(): the addresses name things of the old workspace.
    function resetPreviewSources() {
        previewSourceParts().forEach((_part, id) => callPreviewSource(id, 'reset'));
        if (previewSourceId() === 'page') return;
        callPreviewSource(previewSourceId(), 'hide');
        state.previewSource = 'page';
        renderPreviewSource();
    }

    on('ports', renderPreviewSourceButtons);
