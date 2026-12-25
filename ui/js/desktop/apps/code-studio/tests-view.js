    // The view "tests" in the left dock and what the rest of the window says about them.
    //   testSummary()    { passed, failed, skipped, running, total, at } of the last results of the workspace, or null
    //   testStartRow()   the row "All tests" of the start page, as drawStartList() takes it, or null without tests

    function testSummary() { return null; }

    function testStartRow() { return null; }

    // null while there is nothing to say.
    function testStatus() { return null; }

    registerStudioCommands('view', [
        ['tests-show', () => tr('codeStudio.testsShow', 'Tests'), {
            icon: 'test', why: notAvailable, when: () => viewTable.has('tests'), checked: () => viewIsVisible('tests'), run: () => showView('tests', { focus: true })
        }]
    ]);
    registerStatusItem({ id: 'tests', side: 'left', order: 35, render: () => testStatus() });
    on('tests', () => {
        renderStatus();
        refreshStartPage('run');
    });
