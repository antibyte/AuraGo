    // The debug console at the bottom. Package D5.
    //   debugLog({ tone, text, action })     a line of Code Studio itself. tone: '' or 'warning', 'danger'; action: { label, run }.
    //                                        So far it goes to the status bar

    // In other layouts its tab would only be in the way until there is something in it.
    registerView({
        id: 'debug-console', dock: 'bottom', order: 5, icon: 'debug-console',
        title: () => tr('codeStudio.debugConsole', 'Debug console'),
        when: () => currentLayout() === 'debug' || debugPrograms().length > 0,
        mount(host) {
            host.innerHTML = emptyPage('debug-console', tr('codeStudio.debugConsole', 'Debug console'), notAvailable());
            return {};
        }
    });

    function debugLog({ text }) { flashStatus(text, 8000); }

    registerStudioCommands('debug', [
        ['debug-console-show', () => tr('codeStudio.debugConsole', 'Debug console'), {
            icon: 'debug-console', checked: () => viewIsVisible('debug-console'), when: () => viewAvailable('debug-console'), run: () => showView('debug-console', { focus: true })
        }]
    ]);
