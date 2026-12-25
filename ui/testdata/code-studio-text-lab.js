// What the tests about text that must not get lost look at, see code_studio_text_lab_test.go. Everything here only reads the
// page, apart from opening a file and putting the windows side by side: keys and clicks come from the browser.
(() => {
    const shown = element => !!element && element.getClientRects().length > 0;
    window.ks = {
        windows: () => [...CodeStudioApp.instances.values()],
        frame: index => [...document.querySelectorAll('.vd-window')].find(element => element.dataset.windowId === ks.windows()[index].windowId),
        root: index => ks.windows()[index].root.querySelector('[data-code-studio]'),
        editor: index => [...ks.root(index).querySelectorAll('.cm-content')].find(shown),
        tab: (index, path) => ks.windows()[index].openTabs.find(tab => tab.path === path),
        front: index => ks.windows()[index].openTabs[ks.windows()[index].activeTabIndex],
        // The text of a file as a window has it, null without a tab.
        text: (index, path) => { const tab = ks.tab(index, path); return !tab ? null : tab.view && tab.view.state ? tab.view.state.doc.toString() : tab.content; },
        async open(index, path) {
            const { windowId } = ks.windows()[index];
            await CodeStudioApp.openFile(path, true, windowId);
            await csWait(() => ks.front(index).path === path && ks.editor(index), 9000);
            await csFrame();
        },
        command: (index, id, ...args) => CodeStudioApp.command(id, args, ks.windows()[index].windowId),
        row: (index, path) => ks.root(index).querySelector('.cs-tree-item[data-file-path="' + path + '"]'),
        // The question on screen, wherever it is mounted.
        dialog: () => [...document.querySelectorAll('.cs-modal')].filter(shown).pop() || null,
        choice: id => { const dialog = ks.dialog(); return dialog && dialog.querySelector('[data-choice="' + id + '"]'); },
        notice: index => ks.root(index).querySelector('.cs-notice'),
        docNotice: index => [...ks.root(index).querySelectorAll('.cs-doc-notice')].find(shown),
        // What the browser keeps: the paths and texts of the drafts.
        drafts: () => new Promise((resolve, reject) => {
            const request = indexedDB.open('aurago.codeStudio.drafts');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains('drafts')) { db.close(); resolve([]); return; }
                const work = db.transaction(['drafts', 'texts']);
                const [drafts, keys, texts] = [work.objectStore('drafts').getAll(), work.objectStore('texts').getAllKeys(), work.objectStore('texts').getAll()];
                work.oncomplete = () => { db.close(); resolve(drafts.result.map(draft => [draft.path, texts.result[keys.result.indexOf(draft.key)]])); };
            };
        }),
        async until(fn, ms) {
            for (const end = Date.now() + ms; ;) {
                let done = false;
                try { done = await fn(); } catch (_) { /* not there yet */ }
                if (done) return;
                if (Date.now() > end) throw new Error('timeout waiting');
                await new Promise(resolve => setTimeout(resolve, 40));
            }
        },
        // The window that has the keyboard, -1 for a question or the page.
        focus: () => ks.windows().findIndex((_window, index) => ks.root(index).contains(document.activeElement) && !document.activeElement.closest('.cs-modal')),
        beside() {
            ks.windows().forEach((_window, index) => Object.assign(ks.frame(index).style, { left: index * 720 + 'px', top: '0px', width: '710px', height: '820px' }));
            dispatchEvent(new Event('resize'));
        },
        about: () => ({
            errors: window.fixtureErrors, dialog: ks.dialog() && ks.dialog().innerText, focus: ks.focus(),
            windows: ks.windows().map((window, index) => ({ workspace: window.workspaceId, booted: window.booted, notice: ks.notice(index) && ks.notice(index).innerText,
                tabs: window.openTabs.map(tab => [tab.path || tab.kind, tab.modified ? 'unsaved' : '', tab.conflict ? tab.conflict.kind : '', tab.problem ? tab.problem.kind : '', String(ks.text(index, tab.path)).slice(0, 80)].filter(Boolean)) }))
        })
    };
})();
