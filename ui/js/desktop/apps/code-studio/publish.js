    // Publishing a desktop app of the local workspace.
    //   publishApp(projectDir, { open })   saves, asks about the permissions, publishes Apps/<id> and with open: true shows it. It
    //                                      says what went wrong and resolves with true or false

    async function publishApp() {
        sayNotAvailable();
        return false;
    }

    registerStudioCommands('run', [
        ['app-publish', () => tr('codeStudio.runPublishApp', 'Publish and open'), {
            icon: 'upload', writes: true, when: () => { const project = activeProject(); return !!project && project.kinds.includes('app') && !workspaceIsRemote(); }, run: () => publishApp(activeProject().dir, { open: true })
        }]
    ]);
