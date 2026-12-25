/* The lines of the debug console and what is left out when there are too many. Package D5. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugConsoleModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});
