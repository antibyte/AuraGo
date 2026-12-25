    // Drafts in the settings: the switch, what this browser keeps at the moment, and the way to delete all of it. See drafts.js.

    function draftSettingRows() {
        return [
            settingRow('drafts', {
                label: tr('codeStudio.settingsDrafts', 'Keep unsaved text'),
                hint: tr('codeStudio.settingsDraftsLockedHint', 'This browser keeps an encrypted copy of what you type and brings it back after a crash or a reload. It can only be read while you are signed in. Files that hold secrets, such as .env, get no copy.'),
                words: ['draft', 'drafts', 'recover', 'crash', 'hot exit', 'entwurf', 'entwürfe', 'wiederherstellen', 'absturz']
            }, switchSetting()),
            storedDraftsRow()
        ];
    }

    function draftLabel(draft) {
        if (draft.kind === 'aura') return tr('codeStudio.auraMessage', 'Message to Aura');
        return draft.kind === 'commit' ? tr('codeStudio.gitMessage', 'Commit message') + (draft.path ? ': ' + draft.path : '') : codeStudioDesktopPath(draft.path);
    }

    // Why nothing is kept here at the moment, in one sentence.
    function draftTroubleText(trouble) {
        return {
            insecure: () => tr('codeStudio.draftsInsecure', 'New texts are not kept but stay in this page only: it was opened over http, where the browser cannot encrypt them. Open AuraGo over https instead.'),
            'no-vault': () => tr('codeStudio.errorDraftsKey', 'AuraGo has no vault, so unsaved text is not kept in the browser. Save your files before you close the page.'),
            readonly: () => tr('codeStudio.draftsReadonly', 'Your login may only read here, so nothing new is kept. What you type stays in this page only.'),
            waiting: () => tr('codeStudio.draftsWaiting', 'New texts stay in this page only until AuraGo answers again: the key to encrypt them comes from there.'),
            unavailable: () => tr('codeStudio.draftsUnavailable', 'This browser keeps nothing here, for example in a private window. Everything else works, but unsaved text is lost with the page.'),
            full: () => tr('codeStudio.draftsFull', 'The storage of this browser is full, so new texts are not kept.')
        }[trouble]();
    }

    // What this browser has: { count, size } of the texts, and closed, those that nobody can open.
    function draftsKeptText({ count, size, closed }) {
        const kept = count ? countedText('codeStudio.draftsLocked', ['1 text, {{size}}. It stays in this browser for up to 30 days, encrypted.', '', '{{count}} texts, {{size}}. They stay in this browser for up to 30 days, encrypted.'], count, count, { size: formatBytes(size) }) : '';
        const other = closed ? countedText('codeStudio.draftsClosed', ['1 text cannot be read any more, because the key is another one now. It goes after 30 days.', '', '{{count}} texts cannot be read any more, because the key is another one now. They go after 30 days.'], closed, closed) : '';
        return [kept, other].filter(Boolean).join(' ') || tr('codeStudio.draftsNone', 'There are none.');
    }

    function draftNames(drafts) { return fileNames(drafts.map(draft => (draft.kind === 'file' ? draft.path : draftLabel({ kind: draft.kind })))); }

    // It counts again whenever a copy is written or deleted.
    function storedDraftsRow() {
        let button = null;
        const row = {
            id: 'draftsStored', label: tr('codeStudio.settingsDraftsStored', 'Kept texts'), hint: '\u2026', words: ['draft', 'drafts', 'delete', 'entwürfe', 'löschen', 'privacy', 'datenschutz'],
            control() {
                button = studioButton('cs-btn is-small', () => askToDeleteDrafts());
                button.dataset.setting = 'draftsStored';
                button.innerHTML = `${csIcon('trash', 14)}<span>${esc(tr('codeStudio.draftsDeleteAll', 'Delete all drafts'))}</span>`;
                return button;
            },
            async update() {
                const drafts = await listDrafts();
                if (!button || !button.isConnected) return;
                const trouble = draftTrouble();
                const closed = draftStore.closed.length;
                button.disabled = !drafts.length && !closed;
                const hint = row.element.querySelector('.cs-settings-hint');
                setAttribute(hint, 'data-draft-trouble', trouble || null);
                setText(hint, trouble ? draftTroubleText(trouble) : draftsKeptText({ count: drafts.length, size: drafts.reduce((sum, draft) => sum + (draft.size || 0), 0), closed }));
            }
        };
        return row;
    }

    // Text that is on screen stays there. What is nowhere else is named before it goes. When another window has left more of it
    // since, the question comes again with all of them. agreed: the keys of those that the user has read.
    async function askToDeleteDrafts(agreed = null) {
        const target = state;
        const drafts = await listDrafts();
        const shown = await shownDrafts(drafts.map(draft => draft.key));
        if (!isLiveInstance(target) || (!drafts.length && !draftStore.closed.length)) return;
        const only = drafts.filter(draft => !shown.has(draft.key));
        const names = only.map(draft => draft.key);
        if (agreed && !PLACE.listSince(agreed, names).fresh.length) return void await deleteAllDrafts();
        const answer = await runWithInstance(target, () => askChoice({
            title: tr('codeStudio.draftsDeleteTitle', 'Delete all drafts?'),
            message: !drafts.length ? tr('codeStudio.draftsDeleteClosed', 'Nobody can read these texts any more.') : only.length ? tr('codeStudio.draftsDeleteOnly', 'These texts are not open anywhere and are gone for good then. What is open in a tab stays there.')
                : tr('codeStudio.draftsDeleteOpen', 'The text in your open tabs stays there. Until you go on typing there is no copy of it.'),
            details: only.map(draftLabel),
            choices: [{ id: 'delete', kind: 'danger', icon: 'trash', label: tr('desktop.delete', 'Delete') }]
        }));
        if (answer === 'delete') await runAsyncStep(target, () => askToDeleteDrafts(names));
    }

    on('drafts', () => {
        const row = state.settingsPage && state.settingsPage.sections.flatMap(section => section.rows).find(item => item.id === 'draftsStored');
        if (row) row.update();
    });

    // Switched off: the copies of what is on screen go, and nothing new is kept. What is not open anywhere stays until it is
    // opened or deleted, because nobody would find it again. Switched on: everything unsaved gets its copy now.
    on('settings', () => {
        const wanted = draftsWanted();
        state.openTabs.filter(tab => tab.modified).forEach(tab => { if (wanted) followDraft(tab); else forgetCopy(tab); });
        const { messageDraft } = state.gitReview;
        if (wanted && state.gitCommitMessage && !(messageDraft && messageDraft.draft)) followCommitDraft();
        else if (!wanted && messageDraft) forgetCopy(messageDraft);
        const { field } = state.aura;
        if (!wanted) forgetCopy(field);
        else if (!field.draft) followAuraDraft();
    });

    function forgetCopy(owner) {
        const { restored } = owner;
        dropDraft(owner);
        owner.restored = restored; // The notice stays, only the copy goes.
    }
