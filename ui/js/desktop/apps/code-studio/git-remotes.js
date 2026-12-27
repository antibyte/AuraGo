    // Dialogs with a list from Git: the frame they share, and the one with the remotes. The other one is in git-tags.js.
    // What goes wrong is said inside the dialog, because the notes of source control lie behind it.

    registerStudioCommands('git', [
        ['git-remotes', () => tr('codeStudio.gitRemotesCommand', 'Git: Remotes…'), { icon: 'remote', why: gitWhy(), when: () => state.gitIsRepo === true, run: () => openGitRemotes() }]
    ]);

    // options: title, hint, label (of the list), empty, below (markup after the list), read() => items with a key,
    //          create(), update(row, item), activate(item, event), menu(event, item), wire(view)
    // view:    box, items, list, close(result), load(), say(text), change(label, execute) => the answer, or null when it failed
    function openGitListDialog(options) {
        const target = state;
        const review = target.gitReview;
        const live = () => gitOwnerLive(target, review);
        return openStudioDialog({
            className: 'cs-ask cs-git-dialog',
            markup: `<h2 class="cs-ask-title" data-dialog-title>${signHTML(options.title)}</h2><p data-dialog-text>${signHTML(options.hint)}</p>
                <div class="cs-git-dialog-tools" data-git-dialog-tools hidden></div>
                <div class="cs-git-dialog-list cs-scroll" data-git-dialog-scroll><div role="grid" aria-label="${esc(options.label)}" data-git-dialog-list></div><div data-git-dialog-note></div></div>
                ${options.below || ''}
                <div class="cs-git-dialog-error" role="alert" data-git-dialog-error hidden></div>
                <div class="cs-modal-actions"><button type="button" class="cs-btn" data-cancel>${esc(tr('desktop.close', 'Close'))}</button></div>`,
            wire(box, close) {
                const part = name => box.querySelector(`[data-git-dialog-${name}]`);
                const view = { box, items: null, list: null, busy: false, close };
                const note = html => { part('note').innerHTML = html; };
                // done: it is good news. The status bar lies behind the dialog.
                view.say = (text, done) => {
                    part('error').hidden = !text;
                    part('error').classList.toggle('is-done', !!done);
                    setText(part('error'), text || '');
                };
                view.show = items => {
                    view.items = items;
                    view.list.set(items);
                    note(items.length ? '' : emptyPage(options.icon, '', options.empty(view)));
                };
                view.load = async () => {
                    if (!view.items) note('<div class="cs-git-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span></div>');
                    try {
                        const items = await requestsOf(target)(options.read);
                        if (box.isConnected && live()) runWithInstance(target, () => options.loaded ? options.loaded(view, items) : view.show(items));
                    } catch (err) {
                        if (!box.isConnected || !live()) return;
                        const again = `<button type="button" class="cs-btn is-small">${csIcon('refresh', 14)}<span>${esc(tr('codeStudio.tryAgain', 'Try again'))}</span></button>`;
                        note(emptyPage('error', '', runWithInstance(target, () => errorText(err)), { actions: again, role: 'alert' }));
                        part('note').querySelector('button').addEventListener('click', bindInstance(target, view.load));
                    }
                };
                view.change = async (label, execute) => {
                    if (view.busy || !live()) return null;
                    const blocked = runWithInstance(target, gitBlockedReason);
                    if (blocked) {
                        view.say(blocked);
                        return null;
                    }
                    view.say('');
                    view.busy = true;
                    box.setAttribute('aria-busy', 'true');
                    let answer = null;
                    let failure = null;
                    await runWithInstance(target, () => gitMutation(label, () => execute().then(result => { answer = result || {}; }, err => { failure = err; })));
                    view.busy = false;
                    box.removeAttribute('aria-busy');
                    if (failure && box.isConnected) {
                        // Without an answer nobody knows what became of it, but the list does.
                        const lost = LOST.isLost(failure);
                        if (lost) await view.load();
                        view.say(runWithInstance(target, () => (lost ? tr('codeStudio.gitLostLook', 'The list was read again and shows what is there now. Look at it before you try again.') : errorText(failure))));
                    }
                    return failure ? null : answer;
                };
                runWithInstance(target, () => {
                    view.list = createRowList(part('list'), {
                        scroller: part('scroll'), create: options.create, update: options.update, menu: options.menu && ((event, item) => options.menu(event, item, view)),
                        activate: (item, event) => options.activate(item, view, event)
                    });
                    registerDisposer(() => view.list.dispose());
                    if (options.wire) options.wire(view);
                    view.load();
                });
                const cancel = box.querySelector('[data-cancel]');
                cancel.addEventListener('click', () => close());
                return box.querySelector('[data-git-dialog-first]') || cancel;
            }
        });
    }

    // A row of these lists: a name, something about it, and buttons that belong to it.
    function createGitDialogRow(icon, buttons) {
        const row = document.createElement('div');
        row.className = 'cs-row cs-git-dialog-row';
        row.setAttribute('role', 'row');
        row.innerHTML = `${csIcon(icon, 14)}<span class="cs-git-dialog-name" role="gridcell" dir="auto"></span><span class="cs-git-dialog-about" role="gridcell" dir="auto"></span><span class="cs-git-dialog-end" role="gridcell"></span>`;
        const end = row.querySelector('.cs-git-dialog-end');
        buttons.forEach(({ icon: sign, label, run }) => {
            const button = studioButton('cs-iconbtn is-small', () => run(row.csItem));
            button.tabIndex = -1;
            button.title = label;
            button.setAttribute('aria-label', label);
            button.innerHTML = csIcon(sign, 14);
            end.append(button);
        });
        return row;
    }

    /* ---- Remotes ---- */

    // Resolves when the dialog is closed.
    function openGitRemotes() {
        const workspace = state.workspaceId;
        const name = tr('codeStudio.gitRemoteName', 'Name');
        const address = tr('codeStudio.gitRemoteAddress', 'Address');
        const writes = canWrite();
        let view = null;
        let edited = '';
        const field = part => view.box.querySelector(`[data-git-remote-${part}]`);
        // Without an item the fields are for a new one.
        const edit = item => {
            edited = item ? item.name : '';
            field('name').value = item ? item.name : view.items && view.items.length ? '' : 'origin';
            field('name').readOnly = !!item;
            field('url').value = item ? item.url : '';
            setText(field('save').querySelector('span'), item ? tr('codeStudio.gitRemoteSave', 'Save address') : tr('codeStudio.gitRemoteAdd', 'Add'));
            field('new').hidden = !item;
            field('note').hidden = !item || !item.redacted;
            view.say('');
            if (item) {
                field('url').focus();
                field('url').select();
            }
        };
        const change = async (label, body) => {
            // Invalidate even on an uncertain answer, including syncs in another window.
            windowsOnWorkspace(workspace).forEach(instance => {
                instance.gitPushes?.clear();
                instance.gitRemoteRevision = (instance.gitRemoteRevision || 0) + 1;
            });
            const answer = await view.change(label, () => apiClient.gitRemote(body));
            if (!answer || !view.box.isConnected) return false;
            view.show(gitRemoteRows(answer));
            edit(null);
            return true;
        };
        const remove = async item => {
            const text = tr('codeStudio.gitRemoteRemoveAsk', 'Remove {{name}}? Its branches disappear from this repository. On the server everything stays.', { name: item.name });
            if (await confirmValue(text, { confirmLabel: tr('codeStudio.gitRemoteRemove', 'Remove') }) && view.box.isConnected) await change(tr('codeStudio.gitRemoteRemoving', 'Removing the remote'), { action: 'remove', name: item.name });
        };
        return openGitListDialog({
            title: tr('codeStudio.gitRemotes', 'Remotes'), label: tr('codeStudio.gitRemotes', 'Remotes'),
            hint: tr('codeStudio.gitRemotesHint', 'Other copies of this repository, for example on GitHub. Sync fetches from them and pushes to them.'),
            icon: 'remote', empty: () => tr('codeStudio.gitRemotesNone', 'This repository only exists here.'),
            read: async () => gitRemoteRows(await apiClient.gitRemotes()),
            loaded(shown, items) {
                shown.show(items);
                if (writes && !field('name').value && !field('url').value) edit(null);
            },
            create: () => createGitDialogRow('remote', writes ? [
                { icon: 'edit', label: tr('codeStudio.gitRemoteEdit', 'Change the address'), run: item => edit(item) },
                { icon: 'trash', label: tr('codeStudio.gitRemoteRemove', 'Remove'), run: remove }
            ] : []),
            update(row, item) {
                row.csItem = item;
                setAttribute(row, 'data-git-remote', item.name);
                setAttribute(row, 'title', [item.name, item.url, item.push_url && tr('codeStudio.gitRemotePushes', 'Pushes to {{url}}', { url: item.push_url })].filter(Boolean).join('\n'));
                setText(row.querySelector('.cs-git-dialog-name'), item.name);
                setText(row.querySelector('.cs-git-dialog-about'), item.push_url ? `${item.url} · ${item.push_url}` : item.url);
            },
            activate: item => { if (writes) edit(item); },
            below: writes ? `<form class="cs-git-dialog-form" data-git-remote-form>
                    <label>${esc(name)}<input data-git-remote-name data-git-dialog-first maxlength="100" autocomplete="off" spellcheck="false" required></label>
                    <label>${esc(address)}<input data-git-remote-url placeholder="https://github.com/name/project.git" autocomplete="off" spellcheck="false" inputmode="url" required></label>
                    <button type="submit" class="cs-btn is-primary" data-git-remote-save><span>${esc(tr('codeStudio.gitRemoteAdd', 'Add'))}</span></button>
                    <button type="button" class="cs-btn" data-git-remote-new hidden>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                    <p class="cs-git-dialog-hint" data-git-remote-note hidden>${esc(tr('codeStudio.gitRemoteHidden', 'The saved address holds more, for example a password. It is not shown, and saving here replaces it.'))}</p>
                </form>` : `<p class="cs-git-dialog-hint">${esc(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'))}</p>`,
            wire(shown) {
                view = shown;
                if (!writes) return;
                field('new').addEventListener('click', bind(() => {
                    edit(null);
                    field('name').focus();
                }));
                field('form').addEventListener('submit', bind(async event => {
                    event.preventDefault();
                    const remote = { name: field('name').value.trim(), url: field('url').value.trim() };
                    const fresh = !edited;
                    if (!remote.name || !remote.url) return;
                    const label = fresh ? tr('codeStudio.gitRemoteAdding', 'Adding the remote') : tr('codeStudio.gitRemoteSaving', 'Saving the address');
                    if (await change(label, { action: fresh ? 'add' : 'set-url', ...remote })) flashStatus(fresh ? tr('codeStudio.gitRemoteAdded', '{{name}} added', { name: remote.name }) : tr('codeStudio.gitRemoteSaved', 'Address saved'), 4000);
                }));
            }
        });
    }

    function gitRemoteRows(answer) {
        return (answer.remotes || []).map(remote => ({ key: remote.name, ...remote }));
    }
