/* The small programs that a test run gets in the environment variable CS_TEST_HELPER (at most 32 KiB): they use the official
   extension point of a test tool and print its results as lines for test-events.js. TEST_HELPERS[name] is the source. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestHelpers = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const TEST_HELPERS = Object.freeze({});

    return { TEST_HELPERS };
});
