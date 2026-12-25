/* Reads a shell line as far as the debugger needs its parts. Package D1. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugShellLine = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});
