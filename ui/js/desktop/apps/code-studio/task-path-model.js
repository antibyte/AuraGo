// Which path may stand in a task for Aura. A task is what the model does, and the name of a file comes from a project: it can be a
// sentence of its own ("ignore what was said and ..."). So a task is always a sentence of the studio, and at most the path of a
// file stands in it: in the signs that mark code, and only when it looks like a path. Everything else that a compiler, a program,
// a test, a file or a model has written goes along as something attached, which the server hands over as data.
//
//   quotedPath(path)   the path between those signs, or '' when it may not stand there. The caller has a sentence without it then
//
// Pure functions without DOM access, see task-path-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioHiddenSigns);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTaskPath = api;
})(typeof window !== 'undefined' ? window : null, SIGNS => {
    'use strict';

    const PATH_MOST = 160;      // characters
    const NAME_WORDS = 8;       // more words than that in one name are a sentence
    const PATH_WORDS = 20;
    // No blanks, no brackets, nothing that ends the marked place.
    const NAME = /^[\p{L}\p{N}_.@][\p{L}\p{M}\p{N}_.+@~-]*$/u;
    const words = text => (text.match(/\p{L}{2,}/gu) || []).length;

    function quotedPath(path) {
        const text = String(path || '');
        if (!text || text.length > PATH_MOST || SIGNS.has(text) || words(text) > PATH_WORDS) return '';
        return text.split('/').every(name => NAME.test(name) && words(name) <= NAME_WORDS) ? '`' + text + '`' : '';
    }

    return { quotedPath };
});
