// Ctrl+I: what goes along with an instruction, and what the answer changes. Pure functions, see inline-edit-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioInlineEditModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});
