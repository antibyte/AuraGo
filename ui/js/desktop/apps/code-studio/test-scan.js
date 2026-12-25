/* The tests of a project from its source lines, without running anything.
     testSearch(runner, project) -> { query, regex, include, limit } for GET /search, or null
     testsInLines(runner, matches) -> [{ id, name, path: [], file, line }], the ids are those of the events of the runner.
       matches: [{ file, line, text }], text with its indentation */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestScan = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    function testSearch() { return null; }

    function testsInLines() { return []; }

    return { testSearch, testsInLines };
});
