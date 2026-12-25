    // The Debug view on the left. Package D3. So far it says how the last program has ended, and nothing else.
    //   showDebug(section)     brings it to the front: '' or 'variables', 'watch', 'stack', 'breakpoints'

    registerView({
        id: 'debug', dock: 'left', order: 40, icon: 'debug',
        title: () => tr('codeStudio.debugShow', 'Debug'),
        mount: mountDebugView
    });

    function mountDebugView(host) {
        const update = () => {
            const program = debugProgram();
            const over = program && program.end ? debugEndText(program.end) : '';
            host.innerHTML = emptyPage('debug', program ? program.label : tr('codeStudio.debugShow', 'Debug'), over || notAvailable());
        };
        update();
        return { update };
    }

    function showDebug() { return showView('debug', { focus: true }); }

    registerStudioCommands('debug', [
        ['debug-show', () => tr('codeStudio.debugShow', 'Debug'), { icon: 'debug', checked: () => viewIsVisible('debug'), run: () => showDebug('') }],
        ['debug-libraries', () => tr('codeStudio.debugLibraries', 'Debug libraries too'), { icon: 'package', why: notAvailable, when: () => false, checked: () => debugStore().libraries, run: () => sayNotAvailable() }]
    ]);

    on('debug-state', ({ program, change }) => {
        if (!program || !['state', 'stop', 'resume', 'end'].includes(change)) return;
        const mounted = state.views.get('debug');
        if (mounted && mounted.shown) mounted.handle.update();
        if (change === 'end' && debugEndText(program.end)) flashStatus(`${program.label}: ${debugEndText(program.end)}`, 8000);
    });
