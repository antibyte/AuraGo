    // The tab "Tools": which programs the workspace has and what the active project needs, an editor of the kind "tools".
    //   showTools()   opens it

    function showTools() { sayNotAvailable(); }

    registerStudioCommands('view', [
        ['tools-show', () => tr('codeStudio.toolsShow', 'Tools of the workspace'), { icon: 'build', why: notAvailable, when: () => editorKindTable.has('tools'), run: () => showTools() }]
    ]);
