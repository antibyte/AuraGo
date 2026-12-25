    // The view "test-results" in the bottom dock: the failed tests, and what the chosen one says.
    //   showTestResult(id)   opens it with this test, or as it was without an id

    function showTestResult() { sayNotAvailable(); }

    registerStudioCommands('view', [
        ['tests-results', () => tr('codeStudio.testsResults', 'Test results'), {
            icon: 'output', why: notAvailable, when: () => viewTable.has('test-results'), checked: () => viewIsVisible('test-results'), run: () => showView('test-results', { focus: true })
        }]
    ]);
