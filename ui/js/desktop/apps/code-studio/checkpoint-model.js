// What Aura has changed in a turn, and what can be taken back. Pure functions, see checkpoint-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioCheckpointModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});
