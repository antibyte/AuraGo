    // The section "Breakpoints" of the Debug view. Package D2.
    //   mountBreakpointList(host) -> { update, focus }     for debug-view.js

    function mountBreakpointList(host) {
        host.textContent = notAvailable();
        return { update() {}, focus() {} };
    }

    registerStudioCommands('debug', [
        ['debug-exceptions', () => tr('codeStudio.debugExceptions', 'Stop at errors…'), { icon: 'error', why: notAvailable, when: () => false, run: () => sayNotAvailable() }],
        ['debug-mute', () => tr('codeStudio.debugMute', 'Switch off all breakpoints'), { icon: 'breakpoints-mute', why: notAvailable, when: () => false, checked: () => debugStore().muted, run: () => sayNotAvailable() }],
        ['debug-clear', () => tr('codeStudio.debugClear', 'Remove all breakpoints'), { icon: 'breakpoints-clear', why: notAvailable, when: () => false, run: () => sayNotAvailable() }]
    ]);
