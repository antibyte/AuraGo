/* The events of a test run, whatever the tool: the parsers make them, test-model.js reads them.
     createTestParser(format, context) -> { push(text), end(run) }, both give { events, text }: text is the output without
     the lines that were events. format: 'lines' (the helpers of test-helpers.js) or one of registerTestFormat().
     An event is one of
       { type: 'start', id, name, path: [], file, line }
       { type: 'end', id, name, path, file, line, state: 'passed' | 'failed' | 'skipped', ms, cached, failure }
       { type: 'output', id, text }
       { type: 'notice', code: 'build_failed' | 'collection_error' | 'no_tests' | 'incomplete', text, file, line }
     failure: { message, file, line, expected, actual, labels, from: 'runner' | 'text', stack }; file is as the tool names it,
     and context.dir is the folder it ran in. ms is null when the tool does not say. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestEvents = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const formats = new Map();

    function registerTestFormat(format, create) { formats.set(format, create); }

    // An unknown format has no events: everything is output.
    function createTestParser(format, context) {
        const create = formats.get(format);
        return create ? create(context || {}) : { push: text => ({ events: [], text }), end: () => ({ events: [], text: '' }) };
    }

    return { createTestParser, registerTestFormat };
});
