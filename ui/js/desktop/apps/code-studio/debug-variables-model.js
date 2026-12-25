/* The tree of values: what is open, what has changed, what is covered. Package D3. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugVariablesModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});
