    // Watch expressions. Package D3.
    //   addWatch(text)     puts it into the list; without a text the field for a new one gets the keyboard

    function addWatch() { sayNotAvailable(); }

    registerStudioCommands('debug', [
        ['debug-watch-add', () => tr('codeStudio.debugWatchAdd', 'Watch an expression…'), { icon: 'eye', why: notAvailable, when: () => false, run: () => addWatch() }]
    ]);
