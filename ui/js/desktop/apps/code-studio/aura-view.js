    // Aura: the view of the right dock. state.auraPanel holds its elements from the first showing on, state.aura what is said.

    registerView({
        id: 'aura', dock: 'right', order: 10, icon: 'spark', tabIcon: true, shortcut: 'Ctrl+Shift+A',
        title: () => tr('codeStudio.auraView', 'Aura'),
        badge: () => (state.aura.running && openAuraQuestion(state.aura.running.conversation) && !viewIsVisible('aura') ? '?' : null),
        mount(host) {
            host.classList.add('cs-agent');
            host.dataset.agentPanel = '';
            state.auraPanel = { box: null };
            createAuraLog(host);
            createAuraComposer(host);
            renderAura();
            return {
                update: renderAura,
                focus: focusAgentInput,
                actions: () => [
                    { id: 'new-chat', icon: 'chat-new', title: tr('codeStudio.agentNewChat', 'New chat'), disabled: !state.aura.turns.length && !state.aura.conversation.phase, run: () => newAuraConversation() },
                    { id: 'conversations', icon: 'list', title: tr('codeStudio.auraConversations', 'Conversations'), run: button => openConversationList(button) }
                ]
            };
        }
    });
