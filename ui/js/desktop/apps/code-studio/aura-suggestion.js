    // Aura: taking over the code of an answer. Only Refactor and Comments answer with a replacement for the text they were given,
    // and only as long as that text was not changed since. Every other code is copied or inserted by hand.

    function auraSuggestion(message, answer, source) {
        const blocks = AURA_MODEL.codeBlocks(answer);
        if (!blocks.length || !blocks[0]) return null;
        return { ...source, messageId: message.id, text: blocks[0], canReplace: ['refactor', 'comments'].includes(source.intent) && blocks.length === 1 };
    }

    function suggestionCanApply(suggestion) {
        return canWrite() && !isVirtualTab(activeTab()) && suggestion && suggestion.canReplace && suggestion.tab && !isVirtualTab(suggestion.tab) && suggestion.windowId === state.windowId &&
            state.openTabs.includes(suggestion.tab) && suggestion.tab.path === suggestion.path &&
            !suggestion.tab.pathMutation && (suggestion.tab.revision || 0) === suggestion.revision;
    }

    function suggestionNote(suggestion) {
        if (suggestion.applied) return tr('codeStudio.auraApplied', 'Taken over into {{file}}. Undo takes it back.', { file: baseName(suggestion.path) });
        if (suggestionCanApply(suggestion)) return tr('codeStudio.auraReplaces', 'Replaces the text in {{file}}.', { file: baseName(suggestion.path) });
        return canWrite() ? tr('codeStudio.suggestionStale') : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
    }

    function createAuraSuggestion() {
        const card = document.createElement('div');
        card.className = 'cs-agent-suggestion';
        const apply = studioButton('cs-btn is-ai', applyAgentSuggestion);
        apply.dataset.agentApply = '';
        apply.textContent = tr('codeStudio.auraApply', 'Take over');
        const discard = studioButton('cs-btn is-ghost', () => {
            state.pendingSuggestion = null;
            renderAuraLog();
            focusAgentInput();
        });
        discard.dataset.agentDiscard = '';
        discard.textContent = tr('codeStudio.discardChanges', 'Discard Changes');
        const note = document.createElement('p');
        note.dataset.agentSuggestionNote = '';
        setAttribute(note, 'role', 'status');
        card.append(note, apply, discard);
        return card;
    }

    function updateAuraSuggestion(card, suggestion) {
        const apply = card.querySelector('[data-agent-apply]');
        apply.disabled = !suggestionCanApply(suggestion);
        apply.hidden = card.querySelector('[data-agent-discard]').hidden = !!suggestion.applied;
        setText(card.querySelector('[data-agent-suggestion-note]'), suggestionNote(suggestion));
    }

    function updateSuggestionStatus() {
        const card = state.pendingSuggestion && state.aura && state.aura.list.querySelector('.cs-agent-suggestion');
        if (card) updateAuraSuggestion(card, state.pendingSuggestion);
    }

    function applyAgentSuggestion() {
        const suggestion = state.pendingSuggestion;
        if (!suggestion || suggestion.applied) return;
        if (!suggestionCanApply(suggestion)) {
            updateSuggestionStatus();
            return;
        }
        const tab = suggestion.tab;
        if (activeTab() !== tab) activateTab(state.openTabs.indexOf(tab));
        if (tab.view && tab.view.state && tab.view.state.doc) {
            tab.view.dispatch({ changes: { from: suggestion.from, to: suggestion.to, insert: suggestion.text }, userEvent: 'input' });
        } else if (tab.view && tab.view.textarea) {
            tab.view.setValue(tab.content.slice(0, suggestion.from) + suggestion.text + tab.content.slice(suggestion.to));
        }
        suggestion.applied = true;
        renderTabs();
        renderStatus();
        renderAuraLog();
        focusAgentInput();
    }
