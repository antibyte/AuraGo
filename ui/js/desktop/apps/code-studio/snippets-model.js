// When a snippet is offered and how its text is shown. The snippets themselves are in snippets-data.js.
//
//   wordBefore(before, html)                  the word that is being written: { word, from, tag, start } or null after a dot
//   fittingSnippets(list, word, options)      the ones that begin with the word and may stand there
//   numberedFields(text)                      the text for CodeMirror, whose places need numbers to stay in their order
//   snippetLine(text), snippetText(text)      the text on one line and as it will look
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioSnippetsModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const FIELD = /\$\{([^{}]*)\}/g;
    const LEAST_LETTERS = 2; // One letter is often a name of its own.
    // Words that often are a whole line. Enter ends that line then and does not take a suggestion.
    const WHOLE_LINES = new Set(['do', 'else', 'try', 'loop', 'next', 'end', 'cls', 'flip', 'return', 'break', 'continue', 'pass', 'finally', 'default']);

    // before: the line up to the caret. start: nothing but the word is in the statement.
    function wordBefore(before, html = false) {
        const word = (html ? /[a-z]+$/i : /[a-z_]\w*$/i).exec(before);
        const from = word ? word.index : before.length;
        const rest = before.slice(0, from);
        const tag = html && rest.endsWith('<');
        if (/[\w$@#.\\]$|->$|::$|\?\.$/.test(rest) || (html && /<\/$|&$/.test(rest))) return null;
        return { word: word ? word[0] : '', from, tag, start: /^\s*$|[{};]\s*$/.test(rest) };
    }

    function fittingSnippets(list, { word, start, tag }, { explicit = false, html = false, place = '' } = {}) {
        const wanted = word.toLowerCase();
        if (!explicit && !tag && (html || wanted.length < LEAST_LETTERS || WHOLE_LINES.has(wanted))) return [];
        return list.filter(([label, , where]) => {
            if (!label.toLowerCase().startsWith(wanted)) return false;
            if (where === 'rule' || where === 'value') return start && where === place;
            return start || html || where === 'inside';
        });
    }

    function numberedFields(text) {
        const numbers = new Map();
        let last = 0;
        return text.replace(FIELD, (_all, name) => {
            if (!name) return '${' + (last += 1) + '}';
            if (!numbers.has(name)) numbers.set(name, last += 1);
            return '${' + numbers.get(name) + ':' + name + '}';
        });
    }

    const snippetText = text => text.replace(FIELD, '$1').trimEnd();

    function snippetLine(text, longest = 80) {
        const line = text.replace(FIELD, (_all, name) => name || '…').trim().replace(/\s+/g, ' ');
        return line.length > longest ? line.slice(0, longest - 1).trimEnd() + '…' : line;
    }

    return { fittingSnippets, numberedFields, snippetLine, snippetText, wordBefore };
});
