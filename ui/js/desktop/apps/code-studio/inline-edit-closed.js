    // A proposal that nobody has decided about goes on waiting when its tab closes. Closing does not ask, but a notice says what was
    // open, and with the file the proposal comes back, by the notice as well as by "Reopen closed tab". It fits as long as the
    // lines are the same, wherever in the file they stand by then. What was typed and not sent waits in the field.
    //
    //   inlineOfClosedTab(tab)          what tab-history.js keeps with the closed file, or null. Before the tab gives up its view
    //   tellClosedProposals(entries)    entries: of rememberClosedTabs()
    //   restoreInlineEdit(tab, kept)    in a tab that has its editor

    function inlineOfClosedTab(tab) {
        const { inlineEdit: edit, inlineDraft = '' } = tab;
        const doc = edit && tabDoc(tab);
        if (!doc) return inlineDraft ? { words: inlineDraft, model: null } : null;
        const { card: { field }, diagnostics, source, from, to } = edit;
        // An answer that is still on its way is not waited for. Those that came before it stay.
        const model = INLINE_MODEL.step(edit.model, { type: 'stop' });
        const words = field.value.trim();
        if (model.phase !== 'result') return words ? { words, model: null } : null;
        // Seen is what was looked at in this editor. In the next one somebody looks again.
        const attempts = model.attempts.map(({ instruction, base, first, replacement, note }) => ({ instruction, base, first, replacement, note }));
        return { words, model: { ...model, attempts }, diagnostics, source, line: doc.lineAt(from).number, place: INLINE_MODEL.placeOf(doc, from, to) };
    }

    function tellClosedProposals(entries) {
        const open = entries.filter(({ inline }) => inline && inline.model);
        if (!open.length) return;
        showNotice({
            text: countedText('codeStudio.inlineClosed', ['{{names}} is closed. The proposal of Aura in it was still open.', '{{names}} is closed. The proposal of Aura in it was still open.',
                '{{names}} are closed. The proposals of Aura in them were still open.'], open.length, undefined, { names: fileNames(open) }),
            actions: [{ id: 'reopen', icon: 'tab-reopen', label: tr('codeStudio.openAgain', 'Open again'), run: () => reopenProposals(open) }]
        });
    }

    async function reopenProposals(entries) {
        const instance = state;
        for (const entry of [...entries].reverse()) {
            if (!isLiveInstance(instance)) return;
            // A file that was renamed meanwhile has another path here. One that was opened by hand is no closed one any more.
            const known = instance.tabNavigation.closed.find(({ inline }) => inline === entry.inline) || entry;
            await runWithInstance(instance, () => openFile(known.path, true, tab => {
                restoreTabLocation(tab, known);
                restoreInlineEdit(tab, known.inline);
            }));
        }
    }

    function restoreInlineEdit(tab, kept) {
        const view = kept && focusedEditorView(tab);
        const doc = view && tabDoc(tab);
        if (!doc || tab.inlineEdit) return;
        if (!kept.model) {
            tab.inlineDraft = tab.inlineDraft || kept.words;
            return;
        }
        const from = INLINE_MODEL.findPlace(doc, kept.place);
        const reason = from < 0 ? tr('codeStudio.inlineGone', 'These lines have changed since then. The proposal of Aura no longer fits.') : inlineReason(tab, '');
        const edit = openInlineEdit(view, Math.max(0, from), Math.max(0, from), reason);
        if (!edit) {
            flashStatus(reason, 8000);
            return;
        }
        const moved = doc.lineAt(from).number - kept.line;
        Object.assign(edit, {
            from, to: from + kept.place.text.length, model: kept.model, source: kept.source, diagnostics: kept.diagnostics.map(item => ({ ...item, line: item.line + moved }))
        });
        edit.card.field.value = kept.words;
        showInlineEdit(edit, { focus: false });
        growInlineField(edit);
        edit.card.take.focus({ preventScroll: true });
    }
