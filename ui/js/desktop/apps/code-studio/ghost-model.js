// Suggestions while typing: what is asked, what is remembered and when it stays quiet. Pure functions, see ghost-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioGhostModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});
