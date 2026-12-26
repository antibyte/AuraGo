/* What the three languages share when the words of a command become a launch configuration.
     pathFrom(folder, word) -> '/workspace/…'    where a word of the command leads from this folder, '' outside of the workspace
     readOptions(words, values) -> { options: [{ name, value, words }], rest, at }    the options at the beginning. values: names
                            of those that take the next word. at: how many words they are. "--" ends them and is left out
     withoutOptions(words, plain, values) -> { words, dropped }    all words without these options, wherever they stand
     baseOf(word)           the name of the program: 'python' for /usr/bin/python.exe
     fromFolder(folder, path) -> './a/b.js'    the same place, seen from this folder. For what no backend translates into a path
                            of its own computer
   A launch says why not with { reason, ways }: reason is a label { key, text, vars }, ways what helps besides another program:
   'edit' the entry, 'run' it without the debugger, 'packages' to choose one of them.
   Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugLaunchWords = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const ROOT = '/workspace';

    // A path in the words of an entry is that of the computer the program runs on. In the local workspace both are the same.
    function pathFrom(folder, word) {
        const parts = [];
        for (const part of (word.startsWith('/') ? word : `${folder}/${word}`).split('/')) {
            if (part === '..') parts.pop();
            else if (part && part !== '.') parts.push(part);
        }
        const path = '/' + parts.join('/');
        return path === ROOT || path.startsWith(ROOT + '/') ? path : '';
    }

    function fromFolder(folder, path) {
        const [from, to] = [folder, path].map(one => one.split('/').filter(Boolean));
        let same = 0;
        while (same < from.length && same < to.length && from[same] === to[same]) same += 1;
        const up = from.slice(same).map(() => '..');
        return [...(up.length ? up : ['.']), ...to.slice(same)].join('/');
    }

    const nameOf = word => word.replace(/=[^]*$/, '');

    function readOptions(words, values) {
        const options = [];
        let at = 0;
        while (at < words.length && /^-[^]/.test(words[at])) {
            const word = words[at];
            at += 1;
            if (word === '--') break;
            const name = nameOf(word);
            if (word === name && values.includes(name) && at < words.length) {
                options.push({ name, value: words[at], words: [word, words[at]] });
                at += 1;
            } else {
                options.push({ name, value: word === name ? '' : word.slice(name.length + 1), words: [word] });
            }
        }
        return { options, rest: words.slice(at), at };
    }

    function withoutOptions(words, plain, values = []) {
        const left = [];
        const dropped = [];
        for (let at = 0; at < words.length; at += 1) {
            const name = nameOf(words[at]);
            const takesNext = values.includes(name) && words[at] === name;
            if (!takesNext && !plain.includes(name) && !values.includes(name)) left.push(words[at]);
            else {
                dropped.push(name);
                if (takesNext) at += 1;
            }
        }
        return { words: left, dropped };
    }

    const baseOf = word => word.split('/').pop().replace(/\.exe$/, '');

    return { ROOT, pathFrom, fromFolder, readOptions, withoutOptions, baseOf };
});
