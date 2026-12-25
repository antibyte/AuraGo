/* Which tool runs the tests of a project, what it can do and with which command.
     testRunnersOf(project, { files, tools }) -> [{ id, label, format, can }], [] when the project has no tests. project is one
       of project-model.js, files the paths below its folder, tools the answer of GET /tools or null
       can: { live, times, lines, compare, file, one }, true for what the tool reports or can be asked for
     testCommand(runner, project, scope) -> { command, env, context } for startRun(), or null when the tool cannot run just that.
       scope: { files, tests, failed }, as in runTests() of tests-run.js; context is for createTestParser()
   Every name and path in a command goes through shellQuote of run-model.js. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestRunners = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    function testRunnersOf() { return []; }

    function testCommand() { return null; }

    return { testRunnersOf, testCommand };
});
