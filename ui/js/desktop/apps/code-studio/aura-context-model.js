// What goes along with a message to Aura: the chips, their limits and the search behind "@". Pure functions, see
// aura-context-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioAuraContextModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});
