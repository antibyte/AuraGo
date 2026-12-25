    // The view "ports" in the bottom dock.
    //   pickPort()   chooses one of the ports, or takes a number, and opens it

    function pickPort() { sayNotAvailable(); }

    registerStudioCommands('run', [
        ['port-open', () => tr('codeStudio.portOpen', 'Open port…'), { icon: 'external', writes: true, why: notAvailable, when: () => false, run: () => pickPort() }]
    ]);
    registerStudioCommands('view', [
        ['ports-show', () => tr('codeStudio.portsShow', 'Ports'), {
            icon: 'ports', why: notAvailable, when: () => viewTable.has('ports'), checked: () => viewIsVisible('ports'), run: () => showView('ports', { focus: true })
        }]
    ]);
