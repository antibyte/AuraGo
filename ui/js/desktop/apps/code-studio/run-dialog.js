    // The dialog for an own entry of .code-studio/run.json: new, changed, or made from one that was found in the project.
    //   openRunEntryDialog(entry, { field, reason })   an entry of runEntries(), or null for a new one. field: 'name', 'command',
    //                                   'dir' or 'env' gets the keyboard, and reason stands below it: why the last start failed
    //   canEditEntry(entry)             the open file and "Publish and open" are no entries of a file
    // What was typed and not saved is there again the next time, until it is saved or thrown away by hand. Only this page knows it,
    // because the values of variables can be secrets.
    // It writes through changeRunConfig() of run-config-file.js: only this one entry, into the file as it is at that moment.

    const RUN_FORM_FIELDS = ['name', 'command', 'dir', 'env'];
    const RUN_FORM_COMMAND = 220;   // px the command may take before it scrolls

    function canEditEntry(entry) { return !!entry && !['file', 'app'].includes(entry.kind); }

    async function openRunEntryDialog(entry = null, { field = '', reason = '' } = {}) {
        const instance = state;
        if (!canWrite()) {
            flashStatus(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), 4000);
            return;
        }
        if (entry && !canEditEntry(entry)) return;
        const own = !!entry && entry.kind === 'own';
        const project = activeProject();
        const home = entry ? entry.dir : project ? project.dir : '';
        // Nothing is typed into a form that cannot be saved.
        const trouble = runConfigTrouble(home);
        if (trouble && !trouble.writable) {
            showNotice({ text: trouble.text, detail: tr('codeStudio.runConfigFirst', 'Entries can be changed here again once the file is in order.'), tone: 'danger', actions: [trouble.action] });
            return;
        }
        const drafts = instance.runDrafts || (instance.runDrafts = new Map());
        const key = `${instance.workspaceId}|${entry ? RUN_ENTRY_MODEL.entryKey(entry) : ''}`;
        const kept = drafts.get(key) || null;
        const found = RUN_START.draftOf(entry, home);
        found.name = RUNS.cleanLabel(window.CodeStudioHiddenSigns.without(found.name), 200); // What the form saves has no hidden signs.
        const form = { instance, entry, own, home, before: kept ? kept.before : own ? entry.entry : null, id: kept ? kept.id : '', kept, forget: () => drafts.delete(key), draft: kept ? kept.draft : found, first: JSON.stringify(found), busy: false, closed: false, rows: 0, next: null };
        const answer = askForRun(() => openStudioDialog({
            tag: 'form', className: 'cs-run-form', cancelValue: null, markup: runFormMarkup(form),
            wire(box, close) {
                Object.assign(form, { box, close: value => { form.closed = true; close(value); } });
                return wireRunForm(form, field, reason);
            }
        }));
        // It is there to be read and changed. Marked as a whole the first letter would replace it.
        const { activeElement } = document;
        if (form.box.contains(activeElement) && activeElement.value) activeElement.setSelectionRange(activeElement.value.length, activeElement.value.length);
        const saved = await answer;
        form.closed = true;
        const typed = readRunForm(form);
        if (saved || form.dropped || JSON.stringify(typed) === form.first) form.forget();
        else drafts.set(key, { draft: typed, before: form.before, id: form.id });
        if (saved && isLiveInstance(instance)) runWithInstance(instance, () => { if (saved.done) saved.done(); });
    }

    /* ---- What it looks like ---- */

    function runFormMarkup({ entry, own, draft, kept }) {
        const field = (name, label, control, more = '') => `<div class="cs-run-field" data-run-field="${name}"><label for="cs-run-f-${name}">${esc(label)}</label>${control(`id="cs-run-f-${name}" name="${name}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="cs-run-e-${name}"`)}
                <p class="cs-run-error" id="cs-run-e-${name}" data-run-error hidden></p>${more}</div>`;
        const choice = (name, label, options) => `<div class="cs-run-field is-choice"><span class="cs-run-name" id="cs-run-l-${name}">${esc(label)}</span><div class="cs-seg" role="radiogroup" aria-labelledby="cs-run-l-${name}" data-run-choice="${name}">${options.map(([id, text]) => `<button type="button" role="radio" data-value="${id}" aria-checked="${draft[name] === id}" tabindex="${draft[name] === id ? 0 : -1}">${esc(text)}</button>`).join('')}</div></div>`;
        const folders = tr('codeStudio.runFolders', 'Folders of the projects');
        return `<h2 class="cs-ask-title" data-dialog-title>${esc(!entry ? tr('codeStudio.runFormNew', 'New launch entry') : own ? tr('codeStudio.runFormEdit', 'Edit launch entry') : tr('codeStudio.runFormAdapt', 'Adapt launch entry'))}</h2>
            ${kept ? `<div class="cs-run-kept"><p class="cs-run-hint">${esc(tr('codeStudio.runFormKept', 'This is what you typed last time. It is not saved yet.'))}</p><button type="button" class="cs-btn is-small" data-run-drop>${esc(tr('codeStudio.discard', 'Discard'))}</button></div>` : ''}
            <div class="cs-run-fields cs-scroll">
                ${entry && !own ? `<p class="cs-run-hint">${esc(tr('codeStudio.runFormCopy', '“{{name}}” was found in the project. Your version is saved beside it, and the project stays as it is.', { name: runEntryLabel(entry) }))}</p>` : ''}
                ${field('name', tr('codeStudio.runFormName', 'Name'), attrs => `<input class="cs-field" ${attrs} maxlength="200" value="${esc(draft.name)}">`)}
                ${field('command', tr('codeStudio.runFormCommand', 'Command'), attrs => `<textarea class="cs-field" ${attrs} rows="1" dir="ltr" placeholder="npm run dev">${esc('\n' + draft.command)}</textarea>`, '<p class="cs-run-hint is-warning" data-run-hidden hidden></p>')}
                ${field('dir', tr('codeStudio.runFolder', 'Folder'), attrs => `<div class="cs-field cs-run-dir"><input type="text" ${attrs} dir="ltr" placeholder="${esc(tr('codeStudio.workspaceRoot', 'Workspace'))}" value="${esc(draft.dir)}"><button type="button" class="cs-iconbtn is-small" data-run-folders aria-haspopup="menu" title="${esc(folders)}" aria-label="${esc(folders)}">${csIcon('chevron-down', 14)}</button></div>`)}
                <div class="cs-run-field" data-run-field="env"><span class="cs-run-name" id="cs-run-l-env">${esc(tr('codeStudio.runFormEnv', 'Environment variables'))}</span>
                    <div class="cs-run-env" role="group" aria-labelledby="cs-run-l-env" data-run-env></div>
                    <p class="cs-run-error" id="cs-run-e-env" data-run-error hidden></p>
                    <button type="button" class="cs-btn is-small" data-run-add>${csIcon('plus', 14)}<span>${esc(tr('codeStudio.runFormAddEnv', 'Add variable'))}</span></button>
                    <p class="cs-run-hint" data-run-secret hidden><span>${esc(tr('codeStudio.runFormSecret', 'These values can be read by everybody who has the project file. Do not enter passwords here.'))}</span></p></div>
                ${choice('again', tr('codeStudio.runFormAgain', 'When it is running already'), [['restart', tr('codeStudio.runRestart', 'Restart')], ['parallel', tr('codeStudio.runBeside', 'Start another one')]])}
                ${choice('preview', tr('codeStudio.runFormPreview', 'When a port answers'), [['ask', tr('codeStudio.runPreviewAsk', 'Ask')], ['open', tr('codeStudio.runPreviewOpen', 'Open preview')], ['never', tr('codeStudio.runPreviewNever', 'Do nothing')]])}
                <p class="cs-run-hint cs-run-where" data-run-where></p>
            </div>
            <div class="cs-run-trouble" role="alert" data-run-trouble hidden></div>
            <div class="cs-modal-actions">
                ${own ? `<button type="button" class="cs-btn is-danger cs-run-delete" data-run-delete>${csIcon('trash', 15)}<span>${esc(tr('desktop.delete', 'Delete'))}</span></button>` : ''}
                <button type="button" class="cs-btn" data-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                <button type="submit" class="cs-btn is-primary" data-run-save><span>${esc(tr('codeStudio.save', 'Save'))}</span></button>
            </div>`;
    }

    // An empty row to begin with would look like something that has to be filled in.
    function addRunFormRow(form, { name = '', value = '' } = {}, before = null) {
        const [label, content, remove] = [tr('codeStudio.runEnvName', 'Name'), tr('codeStudio.runEnvValue', 'Value'), tr('codeStudio.runEnvRemove', 'Remove variable')];
        const id = 'cs-run-v-' + (++form.rows);
        const row = document.createElement('div');
        row.className = 'cs-run-variable';
        row.innerHTML = `<input class="cs-field" data-env-name dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(label)}" aria-label="${esc(label)}" aria-describedby="${id}">
            <input class="cs-field" data-env-value dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(content)}" aria-label="${esc(content)}">
            <button type="button" class="cs-iconbtn" data-env-remove title="${esc(remove)}" aria-label="${esc(remove)}">${csIcon('close', 14)}</button><p class="cs-run-error" id="${id}" data-run-error hidden></p>`;
        row.querySelector('[data-env-name]').value = name;
        row.querySelector('[data-env-value]').value = value;
        form.box.querySelector('[data-run-env]').insertBefore(row, before);
        return row;
    }

    /* ---- What happens in it ---- */

    function wireRunForm(form, field, reason) {
        const { box, draft, instance } = form;
        const part = selector => box.querySelector(selector);
        const listen = (target, name, fn) => target.addEventListener(name, bindInstance(instance, fn));
        draft.env.forEach(row => addRunFormRow(form, row));
        const command = part('[name="command"]');
        const grow = growingField(command, RUN_FORM_COMMAND);
        requestAnimationFrame(grow);
        listen(box, 'submit', event => {
            event.preventDefault();
            saveRunForm(form);
        });
        listen(box, 'input', event => {
            const { target } = event;
            if (target === command) grow();
            const place = target.closest('.cs-run-variable') || target.closest('[data-run-field]');
            if (place) setRunFormError(place, '');
            if (target.closest('.cs-run-variable')) setRunFormError(part('[data-run-field="env"]'), '');
            sayInRunForm(form, null);
            drawRunForm(form);
        });
        // Enter saves, as in the other fields. Whoever wants a second line has Shift+Enter.
        listen(command, 'keydown', event => {
            if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
            event.preventDefault();
            if (!form.busy) saveRunForm(form);
        });
        listen(box, 'click', event => {
            const button = event.target.closest('button');
            if (!button || form.busy) return;
            if (button.matches('[data-cancel]')) form.close(null);
            else if (button.matches('[data-run-drop]')) dropRunForm(form);
            else if (button.matches('[data-run-delete]')) deleteRunForm(form);
            else if (button.matches('[data-run-add]')) {
                addRunFormRow(form).querySelector('input').focus();
                drawRunForm(form);
            } else if (button.matches('[data-env-remove]')) {
                const row = button.parentElement;
                const next = row.nextElementSibling || row.previousElementSibling;
                row.remove();
                (next ? next.querySelector('[data-env-remove]') : part('[data-run-add]')).focus();
                drawRunForm(form);
            } else if (button.matches('[data-run-folders]')) openRunFolders(form, button);
            else if (button.matches('[role="radio"]')) chooseInRunForm(form, button);
        });
        box.querySelectorAll('[role="radiogroup"]').forEach(group => listen(group, 'keydown', event => moveInToolbar(event, group, '[role="radio"]', true)));
        // Somebody who has the lines of an .env file does not want to type them one by one.
        listen(part('[data-run-env]'), 'paste', event => {
            const row = event.target.closest('.cs-run-variable');
            const lines = String(event.clipboardData && event.clipboardData.getData('text/plain') || '');
            const variables = event.target.matches('[data-env-name]') ? RUN_START.variablesOf(lines) : [];
            if (!variables.length) return;
            event.preventDefault();
            variables.forEach(variable => addRunFormRow(form, variable, row));
            if (!row.querySelector('[data-env-name]').value && !row.querySelector('[data-env-value]').value) row.remove();
            drawRunForm(form);
            const names = box.querySelectorAll('[data-env-name]');
            names[names.length - 1].focus();
        });
        // A click beside the form throws nothing away that somebody has typed.
        box.parentElement.addEventListener('click', event => {
            if (event.target === box.parentElement && (form.busy || JSON.stringify(readRunForm(form)) !== form.first)) event.stopImmediatePropagation();
        }, true);
        drawRunForm(form);
        const wanted = RUN_FORM_FIELDS.includes(field) ? field : '';
        if (wanted && reason) setRunFormError(part(`[data-run-field="${wanted}"]`), reason);
        if (wanted === 'env') return part('[data-env-value]') || part('[data-run-add]');
        return wanted ? part(`[name="${wanted}"]`) : form.entry ? command : part('[name="name"]');
    }

    // The form as it is without the draft: empty, or the entry of the file.
    function dropRunForm(form) {
        form.dropped = true;
        form.close(null);
        requestAnimationFrame(bindInstance(form.instance, () => openRunEntryDialog(form.entry)));
    }

    function chooseInRunForm(form, button) {
        button.parentElement.querySelectorAll('[role="radio"]').forEach(other => {
            other.setAttribute('aria-checked', String(other === button));
            other.tabIndex = other === button ? 0 : -1;
        });
        drawRunForm(form);
    }

    function openRunFolders(form, button) {
        const input = form.box.querySelector('[name="dir"]');
        const take = dir => {
            input.value = dir;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.focus();
        };
        const dirs = new Set(['', ...studioProjects().map(project => project.dir)]);
        openMenu(button, () => Array.from(dirs, dir => ({ label: dir ? RUNS.cleanLabel(dir, 200) : tr('codeStudio.workspaceRoot', 'Workspace'), icon: 'folder', checked: runFormFolder(form) === dir, run: () => take(dir) })), {
            label: button.title, placement: 'bottom-end', returnFocus: input
        });
    }

    function readRunForm({ box }) {
        const value = name => box.querySelector(`[name="${name}"]`).value;
        const chosen = name => box.querySelector(`[data-run-choice="${name}"] [aria-checked="true"]`).dataset.value;
        return {
            name: value('name'), command: value('command'), dir: value('dir'),
            env: Array.from(box.querySelectorAll('.cs-run-variable'), row => ({ name: row.querySelector('[data-env-name]').value, value: row.querySelector('[data-env-value]').value })),
            again: chosen('again'), preview: chosen('preview')
        };
    }

    // null for a folder outside of the workspace.
    function runFormFolder(form) {
        const workspace = activeWorkspace();
        return RUN_START.folderOf(form.box.querySelector('[name="dir"]').value, [workspace.root, WS_MODEL.displayRoot(workspace)]);
    }

    // An entry stays in the file it is in. A new one goes to the project its program runs in.
    function runFormHome(form, folder = runFormFolder(form)) {
        return form.own ? form.home : RUN_START.homeOf(folder || '', studioProjects());
    }

    // The hint about passwords is there with the first variable, and louder when one is called like a password.
    function drawRunForm(form) {
        const { box } = form;
        const names = Array.from(box.querySelectorAll('[data-env-name]'), input => input.value);
        const hint = box.querySelector('[data-run-secret]');
        hint.hidden = !names.length;
        const loud = names.some(name => RUN_START.looksSecret(name.trim()));
        if (hint.classList.toggle('is-warning', loud) && !hint.querySelector('svg')) hint.insertAdjacentHTML('afterbegin', csIcon('warning', 14));
        else if (!loud && hint.querySelector('svg')) hint.querySelector('svg').remove();
        const field = box.querySelector('[name="command"]');
        const command = field.value.trim();
        drawHiddenSigns(form, field);
        setAttribute(box.querySelector('[name="name"]'), 'placeholder', RUNS.cleanLabel(command) || tr('codeStudio.runFormNameHint', 'As the command'));
        setText(box.querySelector('[data-run-where]'), tr('codeStudio.runFormWhere', 'Saved in {{file}}', { file: projectPath(runFormHome(form), RUN_CONFIG.CONFIG_NAME).replace(/^\/workspace\//, '') }));
    }

    // A sign that turns the direction of the text would show another command than the one that is started.
    function drawHiddenSigns(form, field) {
        const line = form.box.querySelector('[data-run-hidden]');
        const parts = window.CodeStudioHiddenSigns.parts(field.value);
        const signs = Array.from(new Set(parts.filter(part => part.sign).map(part => part.sign))).slice(0, 6).join(', ');
        if (line.dataset.signs === signs) return;
        line.dataset.signs = signs;
        line.hidden = !signs;
        line.innerHTML = signs ? `${csIcon('warning', 14)}<span>${esc(tr('codeStudio.runHiddenSigns', 'There are characters in it that cannot be seen: {{signs}}.', { signs }))} </span>` : '';
        if (signs) line.lastChild.append(runFormButton({
            label: tr('codeStudio.runHiddenRemove', 'Remove them'), run: () => {
                field.value = window.CodeStudioHiddenSigns.without(field.value);
                field.focus();
                field.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }));
    }

    /* ---- What is wrong ---- */

    // place: a field or the row of a variable, where wrong says which of its two fields is meant.
    function setRunFormError(place, text, action = null, wrong = 'input, textarea') {
        const line = place.querySelector(':scope > [data-run-error]');
        line.textContent = text;
        line.hidden = !text;
        place.classList.toggle('is-wrong', !!text);
        place.querySelectorAll(':scope > :is(input, textarea), :scope > .cs-run-dir > input').forEach(input => setAttribute(input, 'aria-invalid', text && input.matches(wrong) ? 'true' : null));
        if (text && action) line.append(' ', runFormButton(action));
    }

    function runFormButton({ label, run }) {
        const button = studioButton('cs-run-link', run);
        button.textContent = label;
        return button;
    }

    // What stands above the buttons: why it was not saved, and the way out of it.
    function sayInRunForm(form, trouble) {
        const line = form.box.querySelector('[data-run-trouble]');
        if (!trouble && line.hidden) return;
        line.hidden = !trouble;
        line.replaceChildren();
        if (!trouble) return;
        line.innerHTML = `${csIcon('error', 14)}<span>${esc(trouble.text)}</span>`;
        if (trouble.action) line.append(runFormButton(trouble.action));
    }

    function runFormProblem(field, code, draft) {
        switch (`${field}:${code}`) {
            case 'name:taken': return tr('codeStudio.runWrongTaken', 'Another entry of this file has this name.');
            case 'command:empty': return tr('codeStudio.runWrongEmpty', 'What should be started?');
            case 'command:signs': case 'row:signs': return tr('codeStudio.runWrongSigns', 'There is a character in it that no program can take.');
            case 'command:long': return tr('codeStudio.runWrongLong', 'This is longer than 100 KB. Put it into a script and start that.');
            case 'dir:outside': return tr('codeStudio.runWrongOutside', 'The folder has to be in the workspace.');
            case 'dir:missing': return tr('codeStudio.runWrongFolder', 'There is no such folder.');
            case 'env:many': return tr('codeStudio.runWrongMany', 'More than {{count}} variables are not possible.', { count: formatNumber(50) });
            case 'env:long': return tr('codeStudio.runWrongEnvLong', 'The variables are longer than 32 KB altogether.');
            case 'row:nameless': return tr('codeStudio.runWrongNameless', 'This value has no name.');
            case 'row:name': return tr('codeStudio.runWrongName', 'Only letters without accents, digits and _ are possible, and no digit at the beginning.');
            case 'row:reserved': return tr('codeStudio.runWrongReserved', 'Names with AURAGO_ belong to AuraGo.');
            case 'row:twice': return tr('codeStudio.runWrongTwice', 'This name is there twice.');
            default: return draft ? tr('codeStudio.runWrong', 'This cannot be saved.') : '';
        }
    }

    // Writes what is wrong to its field and goes to the first of them. True when nothing is.
    function checkRunForm(form, draft, folder) {
        const { box, before } = form;
        const others = runConfigOf(runFormHome(form, folder)).entries.filter(item => !before || item.id !== before.id).map(item => item.name || item.command);
        const wrong = RUN_START.checkDraft({ ...draft, name: draft.name.trim() || draft.command }, { others: draft.name.trim() ? others : [], folder });
        const rows = Array.from(box.querySelectorAll('.cs-run-variable'));
        RUN_FORM_FIELDS.forEach(field => setRunFormError(box.querySelector(`[data-run-field="${field}"]`), wrong[field] ? runFormProblem(field, wrong[field], draft) : ''));
        rows.forEach((row, index) => setRunFormError(row, wrong.rows[index] ? runFormProblem('row', wrong.rows[index], draft) : '', null, wrong.rows[index] === 'signs' ? '[data-env-value]' : '[data-env-name]'));
        const first = box.querySelector('[aria-invalid="true"]');
        if (first) first.focus();
        return !box.querySelector('.is-wrong');
    }

    /* ---- Saving ---- */

    function holdRunForm(form, busy) {
        form.busy = busy;
        const { box } = form;
        box.setAttribute('aria-busy', String(busy));
        box.querySelectorAll('input, textarea').forEach(input => { input.readOnly = busy; });
        const save = box.querySelector('[data-run-save]');
        const loader = save.querySelector('.cs-loader');
        if (busy && !loader) save.insertAdjacentHTML('afterbegin', '<span class="cs-loader"></span>');
        else if (!busy && loader) loader.remove();
    }

    // step() may ask the server. It returns what the dialog closes with, or nothing when it stays.
    async function stepOfRunForm(form, step) {
        const { instance } = form;
        if (form.busy) return;
        if (!canWrite()) {
            sayInRunForm(form, { text: tr('codeStudio.readOnlyReason', 'The desktop is read-only.') });
            return;
        }
        sayInRunForm(form, null);
        holdRunForm(form, true);
        try {
            const done = await step(requestsOf(instance));
            runWithInstance(instance, () => {
                holdRunForm(form, false);
                const { next } = form;
                form.next = null;
                if (next && !form.closed) next();
                if (!done) return;
                // Given up while the server was writing: it is saved all the same, and the list shows it.
                if (form.closed) {
                    form.forget();
                    done();
                } else form.close({ done });
            });
        } catch (err) {
            if (err.code === 'workspace_changed') return;
            runWithInstance(instance, () => {
                holdRunForm(form, false);
                if (!form.closed) sayInRunForm(form, { text: codeText('run', err) });
                else showNotice({ text: tr('codeStudio.runFormNotSaved', 'The entry was not saved'), detail: codeText('run', err), tone: 'danger' });
            });
        }
    }

    function saveRunForm(form, { force = false } = {}) {
        const draft = readRunForm(form);
        const folder = runFormFolder(form);
        if (form.busy || !checkRunForm(form, draft, folder)) return undefined;
        const home = runFormHome(form, folder);
        const { instance, before } = form;
        const id = before ? before.id : form.id || (form.id = RUN_CONFIG.newEntryId());
        return stepOfRunForm(form, async ask => {
            if (folder && !await folderIsThere(ask, folder)) {
                runWithInstance(instance, () => {
                    const place = form.box.querySelector('[data-run-field="dir"]');
                    setRunFormError(place, runFormProblem('dir', 'missing', draft), { label: tr('codeStudio.runMakeFolder', 'Create it'), run: () => makeRunFolder(form, folder) });
                    place.querySelector('input').focus();
                });
                return null;
            }
            const result = await runWithInstance(instance, () => changeRunConfig(home, { id, before, item: RUN_START.itemOfDraft(draft, id, home, folder), force }));
            return runWithInstance(instance, () => {
                if (result.kind !== 'ok') return refuseRunForm(form, result, home);
                return () => {
                    const saved = projectRunEntries().find(entry => entry.kind === 'own' && entry.dir === home && entry.entry.id === result.id);
                    if (!saved) return;
                    // Whoever has written it here has seen the command.
                    agreeToStart(specOfEntry(saved));
                    if (!before || RUN_ENTRY_MODEL.sameKey(state.runEntries[state.workspaceId] || '', RUN_ENTRY_MODEL.entryKey(form.entry))) selectRunEntry(saved);
                    flashStatus(tr('codeStudio.runFormSaved', '“{{name}}” is saved. F5 starts what is chosen.', { name: runEntryLabel(saved) }), 5000);
                };
            });
        });
    }

    async function folderIsThere(ask, folder) {
        try {
            await ask(() => apiClient.files(projectPath(folder)));
            return true;
        } catch (err) {
            // Everything else, such as a container that sleeps, is said when the file cannot be written.
            if (err.code === 'workspace_changed') throw err;
            return err.status !== 400 && err.status !== 404;
        }
    }

    function makeRunFolder(form, folder) {
        return stepOfRunForm(form, async ask => {
            await ask(() => apiClient.createDirectory(projectPath(folder)));
            runWithInstance(form.instance, () => filesChangedOnDisk([projectPath(folder)]));
            form.next = () => saveRunForm(form);
        });
    }

    // Nothing was written. The reason stands in the dialog, or somebody has to decide.
    function refuseRunForm(form, result, home) {
        const { instance } = form;
        const openFileInstead = line => ({
            label: tr('codeStudio.runConfigOpen', 'Open file'), run: () => {
                form.close(null);
                openRunConfig(home, line);
            }
        });
        const say = (text, action) => sayInRunForm(form, { text, action });
        if (result.kind === 'broken') say(result.line ? tr('codeStudio.runConfigBroken', '{{name}} cannot be read (line {{line}}).', { name: 'run.json', line: formatNumber(result.line) }) : tr('codeStudio.runConfigBrokenPlain', '{{name}} cannot be read.', { name: 'run.json' }), openFileInstead(result.line));
        else if (result.kind === 'newer') say(tr('codeStudio.runConfigNewer', '{{name}} was written by a newer AuraGo and is not changed here.', { name: 'run.json' }));
        else if (result.kind === 'full') say(tr('codeStudio.runConfigFull', '{{name}} has {{count}} entries already. More are not possible.', { name: 'run.json', count: formatNumber(200) }));
        else if (result.kind === 'unread') say(result.text);
        else if (result.kind === 'typed') {
            say(tr('codeStudio.runConfigTyped', 'run.json is open here and has changes that are not saved.'), {
                label: tr('codeStudio.runConfigSaveFirst', 'Save the file'), run: async () => {
                    await runWithInstance(instance, () => saveTabWithActions(instance, result.tab));
                    if (!form.closed) runWithInstance(instance, () => (result.tab.modified || result.tab.conflict ? showUnsavedTabs([result.tab]) : saveRunForm(form)));
                }
            });
        } else askAboutRunForm(form, result.kind);
        return null;
    }

    async function askAboutRunForm(form, kind) {
        const { instance } = form;
        const gone = kind === 'gone';
        const answer = await askForRun(() => askChoice({
            title: gone ? tr('codeStudio.runGoneTitle', 'Somebody has deleted this entry') : tr('codeStudio.runOtherTitle', 'Somebody has changed this entry as well'),
            message: gone ? tr('codeStudio.runGoneText', 'It is no longer in run.json. You can write it into the file again.') : tr('codeStudio.runOtherText', 'run.json has another version of it than the one you began with.'),
            choices: [{ id: 'mine', kind: 'primary', label: gone ? tr('codeStudio.runWriteAgain', 'Write it again') : tr('codeStudio.runKeepMine', 'Save mine') }, ...(gone ? [] : [{ id: 'theirs', label: tr('codeStudio.runTakeTheirs', 'Show the other one') }])],
            focus: 'cancel'
        }));
        if (answer === 'cancel' || form.closed || !isLiveInstance(instance)) return;
        runWithInstance(instance, () => {
            if (answer === 'mine') {
                saveRunForm(form, { force: true });
                return;
            }
            form.dropped = true;
            form.close(null);
            refreshProjects({ wait: true }).then(() => runWithInstance(instance, () => {
                const key = RUN_ENTRY_MODEL.entryKey(form.entry);
                const now = projectRunEntries().find(entry => RUN_ENTRY_MODEL.entryKey(entry) === key);
                if (now) openRunEntryDialog(now);
            }));
        });
    }

    /* ---- Deleting ---- */

    // Without a question, because it can be taken back.
    function deleteRunForm(form) {
        const { instance, before, home, entry } = form;
        const name = runEntryLabel(entry);
        return stepOfRunForm(form, async () => {
            const result = await runWithInstance(instance, () => changeRunConfig(home, { id: before.id, before, item: null, force: true }));
            return runWithInstance(instance, () => {
                if (result.kind !== 'ok') return refuseRunForm(form, result, home);
                return () => showNotice({
                    text: tr('codeStudio.runFormDeleted', '“{{name}}” was deleted from run.json', { name }), actions: result.raw ? [{ id: 'undo', icon: 'undo', label: tr('codeStudio.undo', 'Undo'), run: () => undoRunDelete(home, result, entry) }] : []
                });
            });
        });
    }

    async function undoRunDelete(home, { id, raw, at }, entry) {
        const instance = state;
        try {
            const result = await changeRunConfig(home, { id, raw, at });
            runWithInstance(instance, () => {
                const again = projectRunEntries().find(other => RUN_ENTRY_MODEL.entryKey(other) === RUN_ENTRY_MODEL.entryKey(entry));
                if (result.kind === 'ok' && again) selectRunEntry(again);
                else if (result.kind !== 'ok') showNotice({ text: tr('codeStudio.runFormNotBack', '“{{name}}” could not be brought back', { name: runEntryLabel(entry) }), detail: (runConfigTrouble(home) || {}).text || '', tone: 'danger' });
            });
        } catch (err) {
            if (err.code !== 'workspace_changed') runWithInstance(instance, () => showNotice({ text: tr('codeStudio.runFormNotBack', '“{{name}}” could not be brought back', { name: runEntryLabel(entry) }), detail: codeText('run', err), tone: 'danger' }));
        }
    }

    registerStudioCommands('run', [
        ['run-new-entry', () => tr('codeStudio.runNewEntry', 'New launch entry…'), { icon: 'plus', writes: true, run: () => openRunEntryDialog(null) }],
        ['run-edit-config', () => tr('codeStudio.runEditConfig', 'Edit run.json'), {
            icon: 'run-edit', why: () => tr('codeStudio.runNoConfig', 'This project has no entries of its own yet.'), when: () => hasRunConfig(), run: () => openRunConfig()
        }]
    ]);
