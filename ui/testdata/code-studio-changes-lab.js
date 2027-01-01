// What the tests about Aura's changes, reviews, messages and pull requests look at, see code_studio_changes_lab_test.go. It
// stands in for two parts that belong to others: Aura's panel, which mounts the card, and the place in the editor in which a
// change is described.
(() => {
    const shown = element => !!element && element.getClientRects().length > 0;
    const all = (selector, index = 0) => [...ks.root(index).querySelectorAll(selector)].filter(shown);
    window.csView = id => ks.root(0).querySelector('[data-view="' + id + '"]');
    window.kc = {
        // The words of the studio, in English while they are not in the language files yet.
        word: (key, english, vars = {}) => Object.entries(vars).reduce((text, [name, value]) => text.replaceAll('{{' + name + '}}', value), t('codeStudio.' + key) === 'codeStudio.' + key ? english : t('codeStudio.' + key)),
        all, one: (selector, index = 0) => all(selector, index)[0] || null,
        id: 'cp1', mounted: null,
        async mount(index = 0) {
            if (kc.mounted) kc.mounted.dispose();
            if (kc.host) kc.host.remove();
            kc.host = document.createElement('div');
            kc.host.style.cssText = 'position:absolute;right:12px;top:52px;width:300px;z-index:30';
            ks.root(index).append(kc.host);
            kc.mounted = csInside.within(() => csInside.mountChangeCard(kc.host, { checkpointId: kc.id }), index);
            await csFrame();
        },
        card: () => kc.host && kc.host.querySelector('.cs-changes'),
        // The card is marked 'reset' from the press on; while the request is on its way, its sign still turns.
        state: () => {
            const card = kc.card();
            if (!card) return card;
            return card.dataset.changes === 'reset' && card.querySelector('.cs-changes-sign.cs-loader') ? 'resetting' : card.dataset.changes;
        },
        title: () => kc.card().querySelector('.cs-changes-head .cs-row-label').textContent,
        button: id => kc.card() && kc.card().querySelector('.cs-changes-actions [data-changes="' + id + '"]'),
        rows: () => (kc.card() ? [...kc.card().querySelectorAll('.cs-changes-file')].filter(shown) : []),
        row: name => kc.rows().find(row => row.dataset.key.endsWith('/' + name)),
        // Name, state, numbers and reason of a file, as they can be read.
        told: name => { const row = kc.row(name); return row && [row.dataset.state, row.querySelector('.cs-changes-state').textContent, row.querySelector('.cs-git-numbers').textContent, row.querySelector('.cs-changes-trouble').hidden ? '' : row.querySelector('.cs-changes-trouble').textContent].join('|'); },
        notes: () => [...kc.card().querySelectorAll('.cs-changes-notes p')].filter(shown).map(note => note.firstElementChild.textContent).join(' | '),
        question: () => { const dialog = ks.dialog(); return dialog ? dialog.innerText : ''; },
        // The texts of a comparison: what was before, what is now.
        diff: () => { const { diff } = ks.front(0); const editors = diff && diff.surface && diff.surface.editors; return editors ? [diff.left.doc.toString(), editors.b.state.doc.toString()] : null; },
        tabs: () => ks.windows()[0].openTabs.map(tab => tab.title || tab.path),
        edits: [],
        // The place in the editor: what it was asked for. takes: whether it takes the task.
        takes: true,
        // The findings of a review, as the list shows them.
        findings: () => all('.cs-review-row').map(row => [row.dataset.where, row.querySelector('.cs-review-line').textContent, row.querySelector('.cs-review-title').textContent, row.querySelector('.cs-finding-where')?.textContent || ''].join('|')),
        finding: text => all('.cs-review-row').find(row => row.textContent.includes(text)),
        sign: () => all('.cs-gutter-sign[data-sign="review"]')[0] || null,
        message: () => ks.root(0).querySelector('[data-git-commit-msg]'),
        pull: name => ks.root(0).querySelector('[data-pull-' + name + ']'),
        opened: []
    };
    csInside.inlineEdit((view, options) => {
        kc.edits.push({ from: view.state.doc.lineAt(options.from).number, to: view.state.doc.lineAt(options.to).number, instruction: options.instruction, diagnostics: options.diagnostics, send: options.send, text: view.state.doc.sliceString(options.from, options.to) });
        return kc.takes;
    });
    window.open = (url, target, features) => { kc.opened.push([String(url), target, features].join(' ')); return null; };
    kc.copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { kc.copied.push(text); }, readText: async () => kc.copied.at(-1) || '' } });
})();
