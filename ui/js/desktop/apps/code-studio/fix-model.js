// "Fix it with Aura": what is said about a problem, a failed run or a failed test. Pure functions, see fix-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioFixModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    return {};
});
