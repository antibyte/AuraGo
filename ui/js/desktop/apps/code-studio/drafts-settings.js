    // Drafts in the settings: the switch, what this browser keeps at the moment, and the way to delete all of it. See drafts.js.

    function draftSettingRows() {
        return [
            settingRow('drafts', {
                label: tr('codeStudio.settingsDrafts', 'Keep unsaved text'),
                hint: tr('codeStudio.settingsDraftsHint', 'This browser keeps a copy of what you type and brings it back after a crash or a reload. Files that hold secrets, such as .env, get no copy.'),
                words: ['draft', 'drafts', 'recover', 'crash', 'hot exit', 'entwurf', 'entwürfe', 'wiederherstellen', 'absturz']
            }, switchSetting()),
            storedDraftsRow()
        ];
    }

    function draftLabel(draft) {
        if (draft.kind === 'aura') return tr('codeStudio.auraMessage', 'Message to Aura');
        return draft.kind === 'commit' ? tr('codeStudio.gitMessage', 'Commit message') + (draft.path ? ': ' + draft.path : '') : codeStudioDesktopPath(draft.path);
    }

    function draftNames(drafts) { return fileNames(drafts.map(draft => (draft.kind === 'file' ? draft.path : draftLabel({ kind: draft.kind })))); }

    // It counts again whenever a copy is written or deleted.
    function storedDraftsRow() {
        let button = null;
        const row = {
            id: 'draftsStored', label: tr('codeStudio.settingsDraftsStored', 'Kept texts'), hint: '\u2026', words: ['draft', 'drafts', 'delete', 'entwürfe', 'löschen', 'privacy', 'datenschutz'],
            control() {
                button = studioButton('cs-btn is-small', askToDeleteDrafts);
                button.dataset.setting = 'draftsStored';
                button.innerHTML = `${csIcon('trash', 14)}<span>${esc(tr('codeStudio.draftsDeleteAll', 'Delete all drafts'))}</span>`;
                return button;
            },
            async update() {
                const drafts = await listDrafts();
                if (!button || !button.isConnected) return;
                const { trouble } = draftStore;
                const size = drafts.reduce((sum, draft) => sum + (draft.size || 0), 0);
                button.disabled = !drafts.length;
                const hint = row.element.querySelector('.cs-settings-hint');
                setAttribute(hint, 'data-draft-trouble', trouble || null);
                setText(hint, trouble === 'unavailable' ? tr('codeStudio.draftsUnavailable', 'This browser keeps nothing here, for example in a private window. Everything else works, but unsaved text is lost with the page.')
                    : trouble === 'full' ? tr('codeStudio.draftsFull', 'The storage of this browser is full, so new texts are not kept.')
                        : !drafts.length ? tr('codeStudio.draftsNone', 'There are none.')
                            : countedText('codeStudio.draftsKept', ['1 text, {{size}}. It stays in this browser for up to 30 days, also when you sign out.', '', '{{count}} texts, {{size}}. They stay in this browser for up to 30 days, also when you sign out.'], drafts.length, drafts.length, { size: formatBytes(size) }));
            }
        };
        return row;
    }

    // Text that is on screen stays there. What is nowhere else is named before it goes.
    async function askToDeleteDrafts() {
        const target = state;
        const drafts = await listDrafts();
        const shown = await shownDrafts(drafts.map(draft => draft.key));
        if (!isLiveInstance(target) || !drafts.length) return;
        const only = drafts.filter(draft => !shown.has(draft.key));
        const answer = await runWithInstance(target, () => askChoice({
            title: tr('codeStudio.draftsDeleteTitle', 'Delete all drafts?'),
            message: only.length ? tr('codeStudio.draftsDeleteOnly', 'These texts are not open anywhere and are gone for good then. What is open in a tab stays there.')
                : tr('codeStudio.draftsDeleteOpen', 'The text in your open tabs stays there. Until you go on typing there is no copy of it.'),
            details: only.map(draftLabel),
            choices: [{ id: 'delete', kind: 'danger', icon: 'trash', label: tr('desktop.delete', 'Delete') }]
        }));
        if (answer === 'delete') await deleteAllDrafts();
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
