    // "Explain this stop": what Aura gets to see. Package D5.
    //   explainStop()     opens Aura with what is known about the stop. Nothing is sent without the user

    function explainStop() { sayNotAvailable(); }

    registerStudioCommands('debug', [
        ['debug-explain', () => tr('codeStudio.debugExplain', 'Explain this stop'), { icon: 'spark', why: () => debugWaitText() || notAvailable(), when: () => false, run: () => explainStop() }]
    ]);
