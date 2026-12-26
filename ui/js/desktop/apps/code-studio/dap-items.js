/* What the views get to see of an answer of the adapter: frames, scopes, values, threads. An item knows where it is from
   (`at`), so that it can be opened, and only for as long as that is right: Delve gives the same numbers again at every stop.
     placeOf(session, level) -> at      { session, socket, level, mark }; level as in dap-wire.js, '' for as long as the session lives
     isCurrent(at, session) -> bool     may the adapter still be asked about it?
     itemsOf(command, asked, body, session, more) -> what a view gets for this answer, see READERS
     outputOf(body, session) -> { category, text, group, ref, at, source, line, column, code, data }
     refusalOf(message) -> { text, code }    the words of the adapter, and the code when it is one of the bridge
   Every text is that of a stranger. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioDAPAdapters);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDAPItems = api;
})(typeof window !== 'undefined' ? window : null, ADAPTERS => {
    'use strict';

    const listOf = (body, name) => (body && Array.isArray(body[name]) ? body[name] : []);
    const text = value => (value === undefined || value === null ? '' : String(value));
    const count = value => (Number.isInteger(value) && value > 0 ? value : 0);

    function placeOf(session, level) {
        return { session: session.id, socket: session.socket, level, mark: level ? session.wire.marks[level] : 0 };
    }

    function isCurrent(at, session) {
        return !!at && !!session && at.socket === session.socket && (!at.level || session.wire.marks[at.level] === at.mark);
    }

    // Something that can have parts: a scope, a value, a result. ref 0 has none.
    const parts = (from, session, level = 'values') => ({
        ref: count(from.variablesReference), named: count(from.namedVariables), indexed: count(from.indexedVariables), at: placeOf(session, level)
    });

    function valueOf(from, session, more, level) {
        const value = { value: text(from.value === undefined ? from.result : from.value), type: text(from.type) };
        const hint = from.presentationHint || {};
        const attributes = Array.isArray(hint.attributes) ? hint.attributes : [];
        return {
            ...value, shown: ADAPTERS.tidyValue(session.adapter, value), ...parts(from, session, level),
            readOnly: attributes.includes('readOnly') || attributes.includes('constant'), internal: hint.visibility === 'internal', lazy: !!hint.lazy, ...more
        };
    }

    const READERS = {
        // { frames, total }. total is 0 when the adapter does not say how many there are.
        stackTrace: (asked, body, session) => ({
            total: count(body && body.totalFrames),
            frames: listOf(body, 'stackFrames').map((frame, i) => ({
                id: frame.id, index: (asked.startFrame || 0) + i, name: text(frame.name), line: count(frame.line), column: count(frame.column), endLine: count(frame.endLine),
                endColumn: count(frame.endColumn), source: frame.source || null, path: ADAPTERS.workspaceFileOf(frame.source), hint: text(frame.presentationHint),
                thread: asked.threadId, session: session.id, at: placeOf(session, 'stack')
            }))
        }),
        // [{ name, kind, expensive, … }]
        scopes: (asked, body, session) => listOf(body, 'scopes').map(scope => ({
            name: text(scope.name), kind: text(scope.presentationHint), expensive: !!scope.expensive, line: count(scope.line), endLine: count(scope.endLine), ...parts(scope, session)
        })),
        // [{ name, value, type, shown, path, … }]. path is an expression with this value, '' when there is none. inside: whose part it is.
        // A part is good for as long as the whole.
        variables: (asked, body, session, { cut, level }) => {
            const all = listOf(body, 'variables').map(variable => valueOf(variable, session, {
                name: text(variable.name), path: text(variable.evaluateName), inside: asked.variablesReference
            }, level));
            return cut ? all.slice(cut.start, cut.start + cut.count) : all;
        },
        // What stands in the console stays there while others are typed below it, so the next one does not make it old.
        evaluate: (asked, body, session) => valueOf(body || {}, session, { name: asked.expression, path: asked.expression, inside: 0 }, asked.context === 'repl' ? 'stack' : 'values'),
        setVariable: (asked, body, session, { item }) => valueOf(body || {}, session, { name: item.name, path: item.path, inside: item.inside }),
        // [{ id, name }]
        threads: (asked, body) => listOf(body, 'threads').map(thread => ({ id: thread.id, name: text(thread.name) })),
        exceptionInfo: (asked, body) => {
            const details = (body && body.details) || {};
            return {
                id: text(body && body.exceptionId), description: text(body && body.description), mode: text(body && body.breakMode), type: text(details.typeName),
                message: text(details.message), trace: text(details.stackTrace)
            };
        },
        completions: (asked, body) => listOf(body, 'targets'),
        gotoTargets: (asked, body, session) => listOf(body, 'targets').map(target => ({ id: target.id, label: text(target.label), line: count(target.line), at: placeOf(session, 'stack') })),
        source: (asked, body) => ({ content: text(body && body.content), mimeType: text(body && body.mimeType) })
    };

    function itemsOf(command, asked, body, session, more = {}) {
        const read = READERS[command];
        return read ? read(asked || {}, body, session, more) : null;
    }

    function outputOf(body, session) {
        const data = body.data && typeof body.data === 'object' ? body.data : null;
        return {
            category: text(body.category) || 'console', text: ADAPTERS.saidText(session.adapter, { ...body, output: text(body.output) }), group: text(body.group), ref: count(body.variablesReference),
            // js-debug keeps what console.log has shown until the end of the process.
            at: placeOf(session, session.adapter === 'node' ? '' : 'values'),
            source: body.source || null, path: ADAPTERS.workspaceFileOf(body.source), line: count(body.line), column: count(body.column),
            session: session.id, code: data && typeof data.code === 'string' ? data.code : '', data
        };
    }

    function refusalOf(message) {
        const error = message && message.body && message.body.error;
        const words = text(message && message.message);
        const variables = (error && error.variables) || {};
        const format = text(error && error.format).replace(/\{(\w+)\}/g, (all, name) => (Object.hasOwn(variables, name) ? text(variables[name]) : all));
        return { text: format || words, code: /^[a-z]+(?:_[a-z]+)+$/.test(words) ? words : '' };
    }

    return { placeOf, isCurrent, itemsOf, outputOf, refusalOf };
});
