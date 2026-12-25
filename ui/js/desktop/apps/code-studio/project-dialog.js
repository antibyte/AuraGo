    // The dialog "New project" with the templates and the clone form.
    //   openProjectDialog({ template, clone })   template: 'go-service', 'web-app', 'python', 'desktop-app' or 'wasbas' is chosen
    //                                            already; clone: true begins with the form for a repository

    function openProjectDialog() { sayNotAvailable(); }

    registerStudioCommands('file', [
        ['project-new', () => tr('codeStudio.projectNew', 'New project…'), { icon: 'package', writes: true, why: notAvailable, when: () => false, run: () => openProjectDialog({}) }],
        ['project-clone', () => tr('codeStudio.projectClone', 'Clone repository…'), { icon: 'clone', writes: true, why: notAvailable, when: () => false, run: () => openProjectDialog({ clone: true }) }]
    ]);
