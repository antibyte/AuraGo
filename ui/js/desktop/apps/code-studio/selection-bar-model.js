// The bar at a selection: when it shows and where. Pure functions, see selection-bar-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioSelectionBarModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});
