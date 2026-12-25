    // Aura: the view of the right dock. state.auraPanel holds its elements from the first showing on, state.aura what is said.

    registerView({
        id: 'aura', dock: 'right', order: 10, icon: 'spark', tabIcon: true, shortcut: 'Ctrl+Shift+A',
        title: () => tr('codeStudio.auraView', 'Aura'),
        mount(host) {
            host.classList.add('cs-agent');
            host.dataset.agentPanel = '';
            state.auraPanel = {};
            createAuraLog(host);
            createAuraComposer(host);
            renderAuraLog();
            renderAgentContext();
            return {
                update() {
                    renderAuraLog();
                    renderAgentContext();
                },
                focus: focusAgentInput,
                actions: () => [{
                    id: 'new-chat', icon: 'plus', title: tr('codeStudio.agentNewChat', 'New chat'), disabled: !!state.aura.running || !state.aura.turns.length, run: clearAgentChat
                }]
            };
        }
    });
