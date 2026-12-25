/* What the debugger is told to start for a test. Package D1. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugLaunchTests = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});
