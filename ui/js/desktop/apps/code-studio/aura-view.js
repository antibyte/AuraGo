    // Aura: the view of the right dock. state.aura holds its elements from the first showing on.

    registerView({
        id: 'aura', dock: 'right', order: 10, icon: 'spark', tabIcon: true, shortcut: 'Ctrl+Shift+A',
        title: () => tr('codeStudio.auraView', 'Aura'),
        mount(host) {
            host.classList.add('cs-agent');
            host.dataset.agentPanel = '';
            state.aura = { started: Date.now() };
            createAuraLog(host);
            createAuraComposer(host);
            renderAuraLog();
            renderAgentContext();
            return {
                update() {
                    renderAuraLog();
                    renderAgentContext();
                    growAuraField();
                },
                focus: focusAgentInput,
                actions: () => [{
                    id: 'new-chat', icon: 'plus', title: tr('codeStudio.agentNewChat', 'New chat'), disabled: state.agentBusy || !state.agentMessages.length, run: clearAgentChat
                }]
            };
        }
    });
