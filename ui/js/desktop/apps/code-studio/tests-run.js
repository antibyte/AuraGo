    // Finding, starting and following tests. For the other parts:
    //   runTests(scope, { reveal, reason })   resolves with the run, or with null when none was started. scope: { project, files,
    //                                         tests, failed }, null for all tests of the active project; project is one of
    //                                         studioProjects(). reason: 'save' opens nothing and says nothing
    //   testAtCursor()                        the scope of the test the caret is in, or null
    //   testCommandReason(id)                 why one of the commands below is grey, '' while it can run
    //   event 'tests'                         results or the known tests have changed. { summary }, see testSummary()

    async function runTests() {
        sayNotAvailable();
        return null;
    }

    function testAtCursor() { return null; }

    function testCommandReason() { return notAvailable(); }

    function toggleTestsOnSave() { sayNotAvailable(); }

    registerStudioCommands('run', [
        ['tests-cursor', () => tr('codeStudio.testsCursor', 'Run test at cursor'), {
            writes: true, why: () => testCommandReason('tests-cursor'), when: () => !testCommandReason('tests-cursor'), icon: 'test', shortcut: 'F4', run: () => runTests(testAtCursor())
        }],
        ['tests-file', () => tr('codeStudio.testsFile', 'Run tests of this file'), {
            writes: true, why: () => testCommandReason('tests-file'), when: () => !testCommandReason('tests-file'), icon: 'run-file', run: () => runTests({ files: [codeStudioDesktopPath(activeTab().path)] })
        }],
        ['tests-all', () => tr('codeStudio.testsAll', 'Run all tests'), {
            writes: true, why: () => testCommandReason('tests-all'), when: () => !testCommandReason('tests-all'), icon: 'run-all', run: () => runTests(null)
        }],
        ['tests-failed', () => tr('codeStudio.testsFailed', 'Run failed tests again'), {
            writes: true, why: () => testCommandReason('tests-failed'), when: () => !testCommandReason('tests-failed'), icon: 'run-failed', shortcut: 'Shift+F4', run: () => runTests({ failed: true })
        }],
        ['tests-on-save', () => tr('codeStudio.testsOnSave', 'Run tests on save'), {
            writes: true, why: () => testCommandReason('tests-on-save'), when: () => !testCommandReason('tests-on-save'), icon: 'save', checked: () => false, run: () => toggleTestsOnSave()
        }]
    ]);
