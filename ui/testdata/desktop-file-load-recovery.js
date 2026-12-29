async docxBase64 => {
    const check = (condition, message) => { if (!condition) throw Error(message); };
    const wait = fn => csWait(fn, 30000);
    const docx = Uint8Array.from(atob(docxBase64), c => c.charCodeAt(0));
    const files = new Map([
        ['Documents/existing.txt', 'Existing text remains intact.'],
        ['Documents/existing.docx', docx],
        ['Documents/Notes/existing.md', '# Existing note'],
    ]);
    const versions = new Map([...files.keys()].map(path => [path, '"1"']));
    const failures = new Map();
    const writes = [];
    const writeConditions = [];
    const fileReads = [];
    const reads = [];
    let delayedFileReadPath = '', releaseFileRead = null, conflictAfterFileReadPath = '';
    let holdNextFileWrite = false, releaseFileWrite = null;
    const fetchOriginal = window.fetch;
    const json = (data, status = 200) => new Response(JSON.stringify(data), {status, headers: {'Content-Type': 'application/json', ETag: data?.version || '"1"'}});
    const note = path => ({path, content: files.get(path), version: '"1"', title: 'Existing note', modified: new Date().toISOString()});
    window.fetch = async (input, options = {}) => {
        const url = new URL(typeof input === 'string' ? input : input.url, location.href);
        const path = url.searchParams.get('path'), method = options.method || 'GET';
        if (url.pathname === '/api/desktop/bootstrap') return json(codeStudioTest.state.bootstrap);
        if (url.pathname === '/api/desktop/files') return path?.includes('missing') ? json({error: 'Folder not found'}, 404) : json({files: [
            {path: 'Documents/existing.txt', name: 'existing.txt', type: 'file', size: 29},
            ...(files.has('Documents/loading.txt') ? [{path: 'Documents/loading.txt', name: 'loading.txt', type: 'file', size: 30}] : [])
        ]});
        if (['/api/desktop/file', '/api/desktop/office/document', '/api/desktop/notes'].includes(url.pathname)) {
            if (failures.has(path)) return json({error: 'Temporary read failure'}, failures.get(path));
            if (method === 'PUT' || method === 'POST') {
                const body = url.pathname.endsWith('/document') ? null : JSON.parse(options.body);
                const target = path || body?.path || 'Documents/Notes/new.md';
                const headers = new Headers(options.headers);
                const currentVersion = versions.get(target);
                if (method === 'PUT') writeConditions.push({target, currentVersion, ifMatch: headers.get('If-Match'), ifNone: headers.get('If-None-Match')});
                if (method === 'PUT' && (currentVersion ? headers.get('If-Match') !== currentVersion : headers.get('If-None-Match') !== '*')) return json({error: 'Write precondition missing'}, 412);
                const content = body?.content ?? new Uint8Array(await new Blob([options.body]).arrayBuffer());
                const version = currentVersion ? '"' + (Number(currentVersion.replaceAll('"', '')) + 1) + '"' : '"1"';
                const completeWrite = resolve => {
                    writes.push(target);files.set(target, content);versions.set(target, version);
                    resolve(json(url.pathname.endsWith('/notes') ? note(target) : {path: target, version}));
                };
                if (method === 'PUT' && url.pathname === '/api/desktop/file' && holdNextFileWrite) {
                    holdNextFileWrite = false;
                    return new Promise(resolve => { releaseFileWrite = () => completeWrite(resolve); });
                }
                writes.push(target);files.set(target, content);versions.set(target, version);
                return json(url.pathname.endsWith('/notes') ? note(target) : {path: target, version});
            }
            if (url.pathname.endsWith('/notes') && !path) return json({notes: [...files.keys()].filter(p => p.endsWith('.md')).map(note), folders: [], total: 1});
            if (!files.has(path)) return json({error: 'File not found'}, 404);
            if (url.pathname.endsWith('/document')) return new Response(files.get(path), {headers: {ETag: '"1"'}});
            const result = url.pathname.endsWith('/notes') ? note(path) : {path, content: files.get(path), version: versions.get(path) || '"1"'};
            if (url.pathname === '/api/desktop/file') fileReads.push(result);
            if (url.pathname === '/api/desktop/file' && delayedFileReadPath === path) {
                delayedFileReadPath = '';
                return new Promise(resolve => { releaseFileRead = () => resolve(json(result)); });
            }
            if (url.pathname === '/api/desktop/file' && conflictAfterFileReadPath === path) {
                conflictAfterFileReadPath = '';
                files.set(path, 'Parallel external update');versions.set(path, '"2"');
                return json(result);
            }
            return json(result);
        }
        if (url.pathname === '/api/desktop/archive/list') return path.includes('missing') ? json({error: 'File not found'}, 404) : json({entries: []});
        if (url.pathname === '/api/desktop/archive') { writes.push(JSON.parse(options.body).dest); return json({path: 'Documents/new.zip'}); }
        if (url.pathname === '/api/desktop/viewer/content') return path.includes('missing') ? json({error: 'File not found'}, 404) : json({type: 'markdown', content: '# Existing preview'});
        if (url.pathname === '/api/desktop/preview') {
            if (path.includes('missing')) return json({error: 'File not found'}, 404);
            const canvas = document.createElement('canvas');canvas.width = 8;canvas.height = 8;
            return new Response(await new Promise(resolve => canvas.toBlob(resolve)), {headers: {ETag: '"1"'}});
        }
        if (url.pathname === '/api/desktop/download' && path?.endsWith('.stl')) {
            reads.push(path);
            return path.includes('missing') ? json({error: 'File not found'}, 404) : new Response('solid example\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid example');
        }
        return fetchOriginal(input, options);
    };
    const api = async (url, options) => { const response = await fetch(url, options);const body = await response.json();if (!response.ok) throw Object.assign(Error(body.error), {status: response.status});return body; };
    const host = id => { const el = document.createElement('div');el.id = id;el.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#141922';document.body.append(el);return el; };
    let chosen = '', menus = [], contextPath = '', dialogs = 0, notices = [];
    const context = extra => ({t: window.t, api, path: '', notify: value => notices.push(value), confirmDialog: async () => true,
        setWindowMenus: (_, value) => { menus = value; }, clearWindowMenus() {}, setWindowBeforeClose() {},
        updateWindowContext: (_, patch) => { contextPath = patch.path; },
        promptDialog: async () => 'new.zip', saveFileDialog: async () => ({path: chosen}),
        openFileDialog: async () => { dialogs++;return {path: chosen, paths: [chosen]}; }, ...extra});
    const load = id => AuraDesktopModules.loadAppAssets(id);
    window.recoveryCases = {
        async writer() {
            await load('writer');const el = host('recovery-writer');
            const missing = 'Documents/missing.docx';chosen = 'Documents/existing.docx';
            const ctx = context({path: missing});WriterApp.render(el, 'recovery', ctx);
            const app = () => WriterApp.instances.get('recovery');
            await wait(() => el.querySelector('[data-load-actions]')?.hidden === false);
            check(contextPath === '' && !app().editor && !app().session, 'Writer did not detach the missing file');
            check(el.querySelector('[data-notice] [data-action="saveAs"]').hidden, 'Writer offered saving an unloaded document');
            el.querySelector('[data-load-actions] [data-action="new"]').click();
            await wait(() => app().editor && el.querySelector('[data-loading]').hidden);
            const newPath = app().path;
            check(newPath !== missing && contextPath === '' && !files.has(newPath), 'Writer New retained the missing path or wrote a blank file');
            await app().act('save');check(!files.has(missing) && files.has(newPath) && contextPath === newPath, 'Writer Save recreated the missing document or failed to register the new file');
            WriterApp.render(el, 'recovery', ctx);await wait(() => !el.querySelector('[data-load-actions]').hidden);
            el.querySelector('[data-load-actions] [data-action="open"]').click();
            await wait(() => app().editor && el.querySelector('[data-loading]').hidden);
            check(app().editor.surface.session.bodyText().includes('Existing document'), 'Writer Open did not recover');
            failures.set(chosen, 503);WriterApp.render(el, 'recovery', context({path: chosen}));
            await wait(() => !el.querySelector('[data-load-actions]').hidden);
            check(contextPath === chosen, 'Writer forgot the path after a temporary error');
            failures.delete(chosen);await app().act('retry');
            check(app().editor && el.querySelector('[data-notice]').hidden && el.querySelector('[data-load-actions]').hidden, 'Writer retry retained the error state');
            WriterApp.render(el, 'recovery', context({path: missing, readonly: true}));
            await wait(() => !el.querySelector('[data-load-actions]').hidden);
            check(el.querySelector('[data-load-actions] [data-action="new"]').disabled, 'Writer recovery bypassed readonly');
            WriterApp.dispose('recovery');el.remove();
        },
        async editor() {
            const shell = codeStudioTest;
            let editorStep = 'start';
            const wait = fn => csWait(fn, 30000).catch(error => { throw Error(editorStep + ': ' + error.message); });
            const waitFor = (label, condition, details) => { editorStep = label; return csWait(condition, 10000).catch(error => { throw Error(label + ': ' + (details ? details() + ' · ' : '') + error.message); }); };
            shell.state.bootstrap.builtin_apps.push({id: 'editor', name: 'Text Editor', icon: 'text'});
            const missing = 'Documents/missing.txt';shell.openApp('editor', {path: missing});
            const win = [...shell.state.windows.values()].find(w => w.appId === 'editor');
            const el = win.element, fileItems = () => shell.state.windowMenus.get(win.id).rawMenus.find(m => m.id === 'file').items, save = () => fileItems().find(i => i.id === 'save');
            await wait(() => el.querySelector('[data-load-actions]')?.hidden === false);
            check(win.context.path === '' && el.querySelector('textarea').readOnly && save().disabled && el.querySelector('[data-new]').getBoundingClientRect().width > 0, 'Editor did not block saving an unloaded file or show recovery controls');
            await save().action();check(!files.has(missing), 'Editor silently recreated the missing file');
            el.querySelector('[data-new]').click();await wait(() => !el.querySelector('textarea').readOnly);
            check(win.context.path && win.context.path !== missing, 'Editor New retained the missing path');
            el.querySelector('textarea').value = 'New text';await save().action();
            check(files.get(win.context.path) === 'New text', 'Editor New could not save');
            // The existing-window route must retain load intent, including empty files.
            const path = win.context.path;failures.set(path, 503);shell.openApp('editor', {path});
            await wait(() => !el.querySelector('[data-load-actions]').hidden);
            check(win.context.path === path && save().disabled, 'Editor discarded a transient failure or enabled Save');
            failures.delete(path);el.querySelector('[data-retry]').click();await wait(() => !el.querySelector('textarea').readOnly);
            check(el.querySelector('textarea').value === 'New text' && !el.querySelector('[data-load-actions]').getClientRects().length, 'Editor retry did not recover or hide its recovery controls');
            failures.set(path, 503);shell.openApp('editor', {path});await wait(() => !el.querySelector('[data-load-actions]').hidden);
            el.querySelector('[data-open]').click();
            await wait(() => document.querySelector('[data-file-dialog-list] [data-path="Documents/existing.txt"]'));
            document.querySelector('[data-file-dialog-list] [data-path="Documents/existing.txt"]').click();document.querySelector('[data-file-dialog-confirm]').click();
            await wait(() => el.querySelector('textarea').value === files.get('Documents/existing.txt'));
            check(win.context.path === 'Documents/existing.txt' && !save().disabled, 'Editor Open failed');failures.delete(path);
            const editorField = el.querySelector('textarea');
            const editorLabel = editorField.getAttribute('aria-label'), visiblePath = el.querySelector('.vd-path').textContent;
            check(editorLabel?.includes('Documents/existing.txt'), 'Editor textarea has the wrong accessible name: ' + editorLabel);
            check(visiblePath === 'Documents/existing.txt', 'Editor shows the wrong active path: ' + visiblePath);
            check(fileItems().some(item => item.id === 'new-file') && fileItems().some(item => item.id === 'save-as'), 'Editor New or Save As menu action is missing');
            const existingText = files.get('Documents/existing.txt');
            editorField.value = 'Copied text from the active editor';editorField.dispatchEvent(new Event('input', {bubbles: true}));
            const editorSaveAs = el.querySelector('[data-editor-save-as]');
            editorSaveAs.focus();
            check(document.activeElement === editorSaveAs, 'Save As was not focusable');
            editorSaveAs.click();
            await waitFor('cancelable Save As picker', () => document.querySelector('[data-file-dialog-filename]'));
            document.querySelector('.vd-button[data-file-dialog-cancel]').click();
            await waitFor('canceled Save As', () => !editorSaveAs.disabled);
            check(document.activeElement === editorSaveAs, 'Canceling Save As did not return focus to its button');
            check(editorField.value === 'Copied text from the active editor' && win.context.path === 'Documents/existing.txt' && files.get(win.context.path) === existingText, 'Canceling Save As changed the draft or its file');
            editorSaveAs.click();
            const saveName = await waitFor('initial Save As picker', () => document.querySelector('[data-file-dialog-filename]'));
            saveName.value = 'copy.txt';saveName.dispatchEvent(new Event('input', {bubbles: true}));
            document.querySelector('[data-file-dialog-confirm]').click();
            await waitFor('initial Save As completion', () => win.context.path === 'Documents/copy.txt' && files.get('Documents/copy.txt') === editorField.value && !el.querySelector('[data-editor-save-as]').disabled);
            check(files.get('Documents/existing.txt') === existingText && editorField.getAttribute('aria-label')?.includes('Documents/copy.txt'), 'Editor Save As changed the source or lost its accessible filename');
            el.querySelector('[data-editor-new]').click();
            await waitFor('New after Save As', () => win.context.path.startsWith('Documents/untitled-') && el.querySelector('textarea')?.value === '' && !el.querySelector('textarea').readOnly);
            check(files.get('Documents/existing.txt') === existingText && files.get('Documents/copy.txt') === 'Copied text from the active editor', 'Editor New changed an existing document');

            const conflictSourcePath = win.context.path;
            const conflictSourceField = el.querySelector('textarea');
            conflictSourceField.value = 'Draft stays in the source after a target conflict';conflictSourceField.dispatchEvent(new Event('input', {bubbles: true}));
            conflictAfterFileReadPath = 'Documents/existing.txt';
            el.querySelector('[data-editor-save-as]').click();
            const conflictName = await waitFor('parallel target Save As picker', () => document.querySelector('[data-file-dialog-filename]'));
            conflictName.value = 'existing.txt';conflictName.dispatchEvent(new Event('input', {bubbles: true}));
            document.querySelector('[data-file-dialog-confirm]').click();
            const overwriteConfirm = await waitFor('Save As overwrite confirmation', () => document.querySelector('.vd-modal-backdrop .vd-modal [type="submit"]'));
            overwriteConfirm.click();
            await waitFor('Save As changed-target rejection', () => win.context.path === conflictSourcePath && files.get('Documents/existing.txt') === 'Parallel external update' && !document.querySelector('[data-file-dialog-mode="save-file"]') && !el.querySelector('[data-editor-save-as]').disabled, () => JSON.stringify({path: win.context.path, source: files.get(conflictSourcePath), target: files.get('Documents/existing.txt'), status: el.querySelector('[data-status]').textContent, saveAsDisabled: el.querySelector('[data-editor-save-as]').disabled, dialog: !!document.querySelector('[data-file-dialog-mode="save-file"]')}));
            check(win.context.path === conflictSourcePath && !files.has(conflictSourcePath) && conflictSourceField.value === 'Draft stays in the source after a target conflict' && files.get('Documents/existing.txt') === 'Parallel external update', 'Save As overwrote a target changed after confirmation or replaced its source draft');
            await save().action();
            check(files.get(conflictSourcePath) === conflictSourceField.value && win.context.path === conflictSourcePath, 'The source draft could not be saved after the target conflict');

            el.querySelector('[data-open]').click();
            await waitFor('open dialog after target conflict', () => document.querySelector('[data-file-dialog-list] [data-path="Documents/existing.txt"]'));
            document.querySelector('[data-file-dialog-list] [data-path="Documents/existing.txt"]').click();document.querySelector('[data-file-dialog-confirm]').click();
            await waitFor('reopen externally changed source', () => el.querySelector('textarea')?.value === 'Parallel external update' && !el.querySelector('textarea').readOnly, () => JSON.stringify({path: win.context.path, shown: el.querySelector('.vd-path')?.textContent, text: el.querySelector('textarea')?.value, readOnly: el.querySelector('textarea')?.readOnly, modal: !!document.querySelector('.vd-modal-backdrop'), status: el.querySelector('[data-status]')?.textContent}));
            check(fileReads.at(-1)?.path === 'Documents/existing.txt' && fileReads.at(-1)?.version === '"2"', 'Reopened external target did not load its current version: ' + JSON.stringify(fileReads.at(-1)));
            const guardedEditorField = el.querySelector('textarea');
            guardedEditorField.value = 'Draft before creating a new document';guardedEditorField.dispatchEvent(new Event('input', {bubbles: true}));
            el.querySelector('[data-editor-new]').click();
            const cancelNew = await waitFor('dirty New cancel dialog', () => document.querySelector('.vd-modal-backdrop [data-cancel]'));
            cancelNew.click();
            await waitFor('dirty New cancel return', () => !document.querySelector('.vd-modal-backdrop'));
            check(win.context.path === 'Documents/existing.txt' && guardedEditorField.value === 'Draft before creating a new document' && files.get('Documents/existing.txt') === 'Parallel external update', 'Cancel New replaced or saved the dirty document');
            el.querySelector('[data-editor-new]').click();
            const saveBeforeNew = await waitFor('dirty New save dialog', () => document.querySelector('.vd-modal-backdrop [data-choice="save"]'));
            const writeCountBeforeNewSave = writeConditions.length;
            saveBeforeNew.click();
            await waitFor('dirty New save request', () => writeConditions.length > writeCountBeforeNewSave, () => JSON.stringify({action: guardedEditorField.__auragoSessionAction?.inspect?.(), path: win.context.path, status: el.querySelector('[data-status]')?.textContent, versions: [...versions], fileReads, writeConditions, modal: document.querySelector('.vd-modal-backdrop')?.textContent}));
            await waitFor('dirty New after explicit save', () => win.context.path.startsWith('Documents/untitled-') && el.querySelector('textarea')?.value === '', () => JSON.stringify({path: win.context.path, shown: el.querySelector('.vd-path')?.textContent, text: el.querySelector('textarea')?.value, readOnly: el.querySelector('textarea')?.readOnly, modal: !!document.querySelector('.vd-modal-backdrop'), status: el.querySelector('[data-status]')?.textContent, existing: files.get('Documents/existing.txt'), newDisabled: el.querySelector('[data-editor-new]')?.disabled, lastWrite: writeConditions.at(-1), latestFileRead: fileReads.at(-1)}));
            check(files.get('Documents/existing.txt') === 'Draft before creating a new document', 'New did not save the prior text after explicit confirmation');

            const inFlightPath = win.context.path;
            const inFlightField = el.querySelector('textarea');
            inFlightField.value = 'Text saved while New waits';inFlightField.dispatchEvent(new Event('input', {bubbles: true}));
            holdNextFileWrite = true;
            const pendingSave = save().action();
            await waitFor('held Save request', () => typeof releaseFileWrite === 'function');
            check(el.querySelector('[data-editor-new]').disabled && fileItems().find(item => item.id === 'new-file').disabled, 'New remained enabled during an in-flight save');
            el.querySelector('[data-open]').click();
            await waitFor('Open picker during in-flight save', () => document.querySelector('[data-file-dialog-list] [data-path="Documents/existing.txt"]'));
            document.querySelector('[data-file-dialog-list] [data-path="Documents/existing.txt"]').click();document.querySelector('[data-file-dialog-confirm]').click();
            await waitFor('Open picker close during in-flight save', () => !document.querySelector('[data-file-dialog-mode="open-file"]'));
            check(win.context.path === inFlightPath && el.querySelector('textarea') === inFlightField && inFlightField.value === 'Text saved while New waits', 'Open replaced the editor while Save was in flight');
            releaseFileWrite();
            await pendingSave;
            check(win.context.path === inFlightPath && files.get(inFlightPath) === 'Text saved while New waits', 'Late Save did not finish in the original document');

            files.set('Documents/loading.txt', 'Loaded after the Save As guard');versions.set('Documents/loading.txt', '"1"');
            delayedFileReadPath = 'Documents/loading.txt';
            el.querySelector('[data-open]').click();
            await waitFor('loading document in Open picker', () => document.querySelector('[data-file-dialog-list] [data-path="Documents/loading.txt"]'));
            document.querySelector('[data-file-dialog-list] [data-path="Documents/loading.txt"]').click();document.querySelector('[data-file-dialog-confirm]').click();
            await waitFor('delayed initial file load', () => typeof releaseFileRead === 'function' && el.querySelector('.vd-path').textContent === 'Documents/loading.txt');
            check(el.querySelector('textarea').readOnly && el.querySelector('[data-editor-save-as]').disabled, 'Save As was enabled while the document was loading');
            el.querySelector('[data-editor-save-as]').click();
            check(!document.querySelector('[data-file-dialog-mode="save-file"]'), 'Save As opened while the document was loading');
            releaseFileRead();
            await waitFor('document load completion', () => el.querySelector('textarea')?.value === 'Loaded after the Save As guard' && !el.querySelector('textarea').readOnly);
            check(!el.querySelector('[data-editor-save-as]').disabled, 'Save As stayed disabled after the document loaded');
            await shell.closeWindow(win.id);
            shell.openApp('editor', {path: 'Documents/created.txt', content: ''});
            const fresh = [...shell.state.windows.values()].find(w => w.appId === 'editor');
            await waitFor('explicit empty new document', () => fresh.element.querySelector('textarea')?.readOnly === false, () => JSON.stringify({context: fresh.context, path: fresh.element.querySelector('.vd-path')?.textContent, value: fresh.element.querySelector('textarea')?.value, readOnly: fresh.element.querySelector('textarea')?.readOnly, status: fresh.element.querySelector('[data-status]')?.textContent, loads: fileReads.slice(-3)}));
            check(fresh.element.querySelector('[data-load-actions]').hidden, 'Explicit empty new file failed');await shell.closeWindow(fresh.id);
            shell.state.bootstrap.readonly = true;shell.openApp('editor', {path: missing});
            const locked = [...shell.state.windows.values()].filter(w => w.appId === 'editor').at(-1);
            await waitFor('readonly editor recovery', () => locked.element.querySelector('[data-load-actions]')?.hidden === false, () => JSON.stringify({path: locked.context.path, shown: locked.element.querySelector('.vd-path')?.textContent, readonly: locked.element.querySelector('textarea')?.readOnly, status: locked.element.querySelector('[data-status]')?.textContent, actionsHidden: locked.element.querySelector('[data-load-actions]')?.hidden, windows: [...shell.state.windows.values()].map(item => ({id:item.id,appId:item.appId,path:item.context.path}))}));
            check(locked.element.querySelector('[data-new]').disabled, 'Editor recovery bypassed readonly');
            await shell.closeWindow(locked.id);shell.state.bootstrap.readonly = false;
        },
        async notes() {
            await load('notes');const el = host('recovery-notes');chosen = 'Documents/Notes/existing.md';
            const ctx = context({path: 'Documents/Notes/missing.md'});
            await NotesApp.render(el, 'recovery', ctx).ready;
            check(!el.querySelector('[data-action="new"]').disabled && el.querySelector('[data-loading]').hidden, 'Notes remained busy');
            await NotesApp.instances.get('recovery').act('new');
            check(NotesApp.instances.get('recovery').editor && !files.has(ctx.path), 'Notes New failed or recreated the missing note');
            NotesApp.dispose('recovery');await NotesApp.render(el, 'recovery', ctx).ready;
            await NotesApp.instances.get('recovery').act('open');
            check(NotesApp.instances.get('recovery').path === chosen, 'Notes Open failed');NotesApp.dispose('recovery');el.remove();
        },
        async codeStudio() {
            await wait(() => csState()?.booted && csRoot().querySelector('.cs-tree-item'));
            const id = csState().windowId, api = CodeStudioApp.api;
            await api.writeFile('/workspace/missing.go', 'package main\n');
            await CodeStudioApp.openFile('/workspace/main.go', true, id);
            await CodeStudioApp.openFile('/workspace/missing.go', true, id);
            const remembered = (await csKept.sessions()).local;
            check(remembered.openTabs[remembered.activeTabIndex] === '/workspace/missing.go', 'Code Studio did not remember its open files');
            await api.deletePath('/workspace/missing.go');
            await CodeStudioApp.render(csState().root, id, {...csState().context, path: '/workspace/missing.go'});
            await wait(() => csState().booted && csRoot()?.querySelector('.cs-tree-item'));
            const restored = csState().openTabs.map(tab => tab.path);
            check(csRoot().dataset.phase === 'ready' && restored.includes('/workspace/main.go') && !restored.includes('/workspace/missing.go'), 'Code Studio failed to skip a missing restored tab: ' + csRoot().dataset.phase + ' ' + restored);
            const creating = CodeStudioApp.command('createNewFile', [], id);
            const field = await wait(() => csRoot().querySelector('[data-tree-name]'));field.value = 'recovered.go';field.dispatchEvent(new Event('input', {bubbles: true}));csKey(field, {key: 'Enter'});await creating;
            check(csState().openTabs.some(tab => tab.path === '/workspace/recovered.go'), 'Code Studio New failed');
            await CodeStudioApp.openFile('/workspace/main.go', true, id);
            check(csState().openTabs[csState().activeTabIndex].path === '/workspace/main.go', 'Code Studio Open failed');
        },
        async pixel() {
            await load('pixel');const el = host('recovery-pixel');notices = [];chosen = 'Pictures/existing.png';
            let prompts = 0;
            const before = writes.length;
            const canvas = () => el.querySelector('[data-canvas]');
            PixelApp.render(el, 'recovery', context({path: 'Pictures/missing.png', modalDialog: async ({choices}) => {
                check(choices.some(c => c.value === 'discard') && choices.some(c => c.value === 'save'), 'Missing Pixel protection choices');
                return ++prompts === 1 ? null : 'discard';
            }}));
            await wait(() => notices.length);
            el.querySelector('[data-action="new-image"]').click();
            const form = document.querySelector('.vd-modal-backdrop form');check(form, 'Pixel New did not open');form.requestSubmit();
            await wait(() => canvas()?.width === 1024);
            const open = el.querySelector('[data-action="open"]');
            open.click();
            await wait(() => prompts === 1);
            check(canvas().width === 1024, 'Pixel replaced an unsaved image on cancel');
            open.click();
            await wait(() => canvas()?.width === 8);
            check(prompts === 2 && writes.length === before, 'Pixel recovery must ask again and never save on discard');
            PixelApp.dispose('recovery');el.remove();
        },
        async zipper() {
            await load('zipper');const el = host('recovery-zipper');notices = [];chosen = 'Documents/existing.zip';
            ZipperApp.render(el, 'recovery', context({path: 'Documents/missing.zip'}));await wait(() => notices.length);
            el.querySelector('[data-action="open"]').click();await wait(() => el.querySelector('.zipper-path').textContent === chosen);
            // The save picker returns the whole path, so the new archive goes exactly where it says.
            chosen = 'Documents/new.zip';el.querySelector('[data-action="new-archive"]').click();await wait(() => writes.includes(chosen));
            ZipperApp.dispose('recovery');el.remove();
        },
        async viewer() {
            await load('viewer');const el = host('recovery-viewer');
            ViewerApp.render(el, 'recovery', context({path: 'Documents/missing.md'}));await wait(() => el.querySelector('.vd-viewer-error'));
            ViewerApp.render(el, 'recovery', context({path: 'Documents/existing.md'}));await wait(() => el.querySelector('.vd-viewer-content')?.textContent.includes('Existing preview'));
            ViewerApp.dispose('recovery');el.remove();
        },
        async viewer3d() {
            await load('viewer-3d');const el = host('recovery-viewer3d');notices = [];
            Viewer3DApp.render(el, 'recovery', context({path: 'Documents/missing.stl'}));await wait(() => notices.length);
            check(reads.includes('Documents/missing.stl'), '3D fixture did not reach the file read');
            Viewer3DApp.render(el, 'recovery', context({path: 'Documents/existing.stl'}));await wait(() => !el.querySelector('[data-loading]'));
            Viewer3DApp.dispose('recovery');el.remove();
            check(!document.getElementById('recovery-viewer3d'), '3D viewer could not close after a missing file');
        },
    };
    window.showRecoveryScreenshot = async () => {
        const el = host('recovery-screenshot');
        WriterApp.render(el, 'recovery', context({path: 'Documents/missing.docx'}));
        await wait(() => !el.querySelector('[data-load-actions]').hidden);
    };
}
