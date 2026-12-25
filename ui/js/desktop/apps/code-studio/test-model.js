/* What is known about the tests of a workspace: found in the source, waiting, running, passed, failed, skipped, no result.
     createTestModel() -> { discover(project, tests), begin(runId, scope), apply(event), finish(run), rows({ filter, open }),
       counts(), byFile(path), failed() }
   A run changes only the tests of its scope, and what was still running when it ended has no result. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});
