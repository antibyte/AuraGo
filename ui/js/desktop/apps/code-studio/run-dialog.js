    // The dialog for an own entry of .code-studio/run.json, and the question before one is started for the first time.
    //   openRunEntryDialog(entry, { field })   an entry of runEntries() to change (a found one becomes an own copy), or null for
    //                                          a new one; field: 'command', 'dir' or 'env' gets the keyboard
    //   openRunConfig()                        the file itself in the editor
    // run-config.js reads and changes the text of the file, projects.js knows its content: runConfigOf(dir).

    function openRunEntryDialog() { sayNotAvailable(); }

    function openRunConfig() {
        const project = activeProject();
        const config = project && runConfigOf(project.dir);
        if (config && config.path) openFile(desktopToCodeStudioPath(config.path));
        else flashStatus(tr('codeStudio.runNoConfig', 'This project has no entries of its own yet.'), 4000);
    }

    registerStudioCommands('run', [
        ['run-new-entry', () => tr('codeStudio.runNewEntry', 'New launch entry…'), { icon: 'plus', writes: true, why: notAvailable, when: () => false, run: () => openRunEntryDialog(null) }],
        ['run-edit-config', () => tr('codeStudio.runEditConfig', 'Edit run.json'), {
            icon: 'run-edit', why: () => tr('codeStudio.runNoConfig', 'This project has no entries of its own yet.'),
            when: () => { const project = activeProject(); return !!(project && runConfigOf(project.dir) && runConfigOf(project.dir).path); }, run: () => openRunConfig()
        }]
    ]);
