// What the terminal has to work out, without a page around it: addresses and files in a line of output, whether the shell
// waits at its prompt, and what may be pasted. Pure functions, see terminal-model.test.cjs.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTerminalModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    /* ---- Links ---- */

    const WEB = /\bhttps?:\/\/[^\s<>"'`]+/gi;
    // A name of a file, and behind it the place: :12:5, (12,5) or the words of a Python traceback.
    const PLACE = /((?:file:\/\/)?[^\s"'`()<>[\]{}:,;|=*?!&$]+)(?::(\d+)(?::(\d+))?|\((\d+)(?:,\s*(\d+))?\)|", line (\d+))?/g;
    const NAMED = /[^/.]\.[a-z][a-z0-9_+-]{0,11}$/i;

    // Punctuation behind an address belongs to the sentence, a bracket only when it was opened inside the address.
    function trimAddress(address) {
        let text = address;
        for (;;) {
            const last = text[text.length - 1];
            const open = { ')': '(', ']': '[', '}': '{' }[last];
            if (/[.,;:!?]/.test(last) || (open && text.split(last).length > text.split(open).length)) text = text.slice(0, -1);
            else return text;
        }
    }

    // [{ start, end, url }] and [{ start, end, path, line, column }] in the order of the text. line is 0 without a place.
    // Whether the file exists is for the caller to find out.
    function findLinks(text) {
        const links = [];
        for (const match of text.matchAll(WEB)) {
            const url = trimAddress(match[0]);
            if (/^https?:\/\/[^/]/i.test(url)) links.push({ start: match.index, end: match.index + url.length, url });
        }
        for (const match of text.matchAll(PLACE)) {
            const start = match.index;
            if (links.some(link => link.url && start < link.end && start + match[0].length > link.start)) continue;
            const line = Number(match[2] || match[4] || match[6] || 0);
            const path = line ? match[1] : match[1].replace(/\.+$/, '');
            if (!line && !path.includes('/') && !NAMED.test(path)) continue;
            if (!/[^./~\\-]/.test(path) || path.length > 1024) continue;
            links.push({ start, end: start + (line ? match[0].length : path.length), path, line, column: Number(match[3] || match[5] || 0) });
        }
        return links.sort((a, b) => a.start - b.start);
    }

    // What a tooltip or a menu says about an address: { text, host }. text has no signs in it that nobody sees or that turn the
    // rest around. host is the one it really leads to, when the address or the words in front of it look like another one, as
    // http://localhost:8080@example.com/ does, else ''.
    const UNSEEN = /[\p{C}\p{Zl}\p{Zp}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2800\u3164\ufe00-\ufe0f\uffa0]/gu;
    const HOST_IN_WORDS = /(?:^|[\s/(<"'[])((?:[\p{L}\p{N}-]+\.)+\p{L}{2,}|localhost|\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?(?![\p{L}\p{N}.@-])/iu;

    function describeAddress(url, words = '') {
        const text = String(url).replace(UNSEEN, '');
        let address;
        try {
            address = new URL(url);
        } catch (_) {
            return { text, host: '' };
        }
        const [, written = ''] = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(String(url)) || [];
        const plain = written.toLowerCase().replace(address.protocol === 'https:' ? /:443$/ : /:80$/, '');
        const [, name = '', port = ''] = HOST_IN_WORDS.exec(String(words).replace(UNSEEN, '')) || [];
        const other = name && (name.toLowerCase() !== address.hostname || port && port !== (address.port || (address.protocol === 'https:' ? '443' : '80')));
        return { text, host: plain !== address.host || other ? address.host : '' };
    }

    function joinPath(base, path) {
        const parts = [];
        for (const part of `${base}/${path}`.split('/')) {
            if (part === '..') {
                if (!parts.length) return '';
                parts.pop();
            } else if (part && part !== '.') parts.push(part);
        }
        return parts.join('/');
    }

    const namesOf = new WeakMap();

    function filesNamed(files, name) {
        if (!namesOf.has(files)) {
            const names = new Map();
            files.forEach(file => {
                const key = file.slice(file.lastIndexOf('/') + 1);
                if (names.has(key)) names.get(key).push(file);
                else names.set(key, [file]);
            });
            namesOf.set(files, names);
        }
        return namesOf.get(files).get(name) || [];
    }

    // The files a printed name can mean. files: all names from the project root on. base: the folder the program ran in, when
    // it is known. roots: what stands before those names on the computer. A tool prints names from its own folder, which
    // nobody can know for sure, so a name that ends the same way counts as well.
    function resolveFile(printed, { files, base = '', roots = [] }) {
        const path = printed.replace(/^file:\/\//, '').replace(/\\/g, '/');
        const exists = name => !!name && filesNamed(files, name.slice(name.lastIndexOf('/') + 1)).includes(name);
        if (path.startsWith('/') || path.startsWith('~/')) {
            const root = roots.find(entry => entry && path.startsWith(entry.replace(/\/+$/, '') + '/'));
            const inside = root ? joinPath('', path.slice(root.replace(/\/+$/, '').length)) : '';
            return exists(inside) ? [inside] : [];
        }
        const clean = joinPath('', path.replace(/^(?:\.\.?\/)+/, ''));
        const diff = /^[ab]\//.test(path) ? path.slice(2) : '';
        const direct = [joinPath(base, path), joinPath('', path), joinPath(base, diff), diff].find(exists);
        if (direct) return [direct];
        const last = clean.slice(clean.lastIndexOf('/') + 1);
        return last ? filesNamed(files, last).filter(file => file.endsWith('/' + clean)) : [];
    }

    /* ---- Pasting ---- */

    // Text for the shell: no control characters, which could end the frame of a paste or press keys, and no line break at the
    // end, which would run a command before anyone has seen it.
    function cleanPaste(text) {
        const clean = String(text || '').replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '').replace(/\n$/, '');
        return { text: clean, lines: clean ? clean.split('\n').length : 0 };
    }

    // A command that is typed for someone else to start: one line without control characters.
    function plainCommand(text) {
        const command = String(text || '').trim();
        return command && command.length <= 8192 && !/[\x00-\x1f\x7f-\x9f]/.test(command) ? command : '';
    }

    // The server takes frames up to a size. Pairs of surrogates stay together.
    function splitFrames(text, size = 16000) {
        const frames = [];
        for (let at = 0; at < text.length;) {
            let end = Math.min(text.length, at + size);
            const code = text.charCodeAt(end - 1);
            if (end < text.length && code >= 0xd800 && code < 0xdc00) end -= 1;
            frames.push(text.slice(at, end));
            at = end;
        }
        return frames;
    }

    /* ---- Is something running? ---- */

    // The shell tells nobody when a program starts or ends. What can be seen: the prompt that stands before the cursor when
    // someone begins to type, the Enter key, and a prompt of the same kind when the output rests.
    const PROMPT_END = /[$#%>\u276f\u279c]\s*$/;

    function promptShape(prompt) {
        return prompt.replace(/\([^()]*\)/g, '()').replace(/(?:~|\.{0,2}\/)[^\s:$#>%\])]*|~/g, '/').replace(/\d+/g, '0').trimEnd();
    }

    // Folder, branch, time and exit code may have changed.
    function samePrompt(known, line) {
        const a = promptShape(known);
        const b = promptShape(line);
        if (!a || !b) return false;
        if (a === b) return true;
        if (a.length < 3) return false;
        if (b.endsWith(a) || b.startsWith(a)) return true;
        const head = text => text.split(/[\s:]/)[0];
        return head(a).length > 2 && head(a) === head(b) && a.at(-1) === b.at(-1) && PROMPT_END.test(a);
    }

    // Answers of the terminal to the program and focus reports are no keys.
    const TERMINAL_ANSWER = /^\x1b(?:\[[?>]?[\d;]*[cRnty]|\[[IO]|[\]P])/;

    function newActivity() {
        return { prompt: '', typing: false, running: false, command: '', keys: '', answered: false };
    }

    // The typed line as the keys alone tell it: null after a key that lets the shell change the line, such as Tab or an arrow.
    function typedKeys(before, keys) {
        if (before === null) return null;
        return Array.from(keys).reduce((line, key) => (line === null || /[\x00-\x1f]/.test(key) ? null : key === '\x7f' ? line.slice(0, -1) : line + key), before);
    }

    // line: the text before the cursor when the keys go out. True when a program starts.
    function activityInput(activity, data, line) {
        if (activity.running || TERMINAL_ANSWER.test(data)) return false;
        if (!activity.typing) {
            activity.prompt = line;
            activity.typing = true;
            activity.keys = '';
        }
        if (data.startsWith('\x1b[200~')) {
            activity.keys = null;
            return false;
        }
        if (data.includes('\x03')) {
            activity.typing = false;
            return false;
        }
        const enter = data.search(/[\r\n]/);
        activity.keys = typedKeys(activity.keys, enter < 0 ? data : data.slice(0, enter));
        if (enter < 0) return false;
        // The screen may be behind the keys, so it is only asked when they do not tell.
        const typed = activity.keys !== null ? activity.keys : line.startsWith(activity.prompt) ? line.slice(activity.prompt.length) : '';
        Object.assign(activity, { running: true, answered: false, command: typed.replace(/[\x00-\x1f\x7f]/g, '').trim() });
        return true;
    }

    // A shell without a screen shows no prompt of its own and does not tell when a program ends. Only half a line is known.
    function activityLine(activity, data) {
        const rest = data.split(/[\r\n\x03]/);
        activity.keys = typedKeys(rest.length > 1 ? '' : activity.keys, rest.at(-1));
        activity.typing = true;
    }

    function activityOutput(activity, hasLineBreak) {
        if (activity.running && hasLineBreak) activity.answered = true;
    }

    // The output rests and line stands before the cursor. True when the program has ended.
    function activityRest(activity, line, fullScreen) {
        if (!activity.running || !activity.answered || fullScreen) return false;
        if (!(activity.prompt.trim() ? samePrompt(activity.prompt, line) : PROMPT_END.test(line))) return false;
        activity.running = false;
        activity.typing = false;
        return true;
    }

    // Commands that write no file, as far as the typed line can tell. After every other one files may be others than the page knows.
    const LOOKING = new Set(['bat', 'cat', 'cd', 'clear', 'date', 'df', 'diff', 'du', 'echo', 'env', 'exit', 'file', 'free', 'grep', 'head', 'help', 'history', 'htop', 'id', 'jobs', 'la', 'less', 'll',
        'logout', 'ls', 'man', 'more', 'printenv', 'ps', 'pwd', 'rg', 'sleep', 'stat', 'tail', 'top', 'tree', 'type', 'uname', 'uptime', 'wc', 'which', 'whoami']);
    const GIT_LOOKING = new Set(['blame', 'diff', 'grep', 'log', 'ls-files', 'reflog', 'shortlog', 'show', 'status']);

    function onlyLooks(command) {
        if (!command.trim() || /[<>;&`$()\r\n]/.test(command)) return false;
        return command.split('|').every(part => {
            const [name, first] = part.trim().split(/\s+/);
            return name === 'git' ? GIT_LOOKING.has(first) : LOOKING.has(name);
        });
    }

    // Does the shell wait for a command? For text that must not be typed before the prompt is there.
    function endsWithPrompt(line) {
        return PROMPT_END.test(line);
    }

    /* ---- Sessions ---- */

    // One more than the highest, so that a new shell never gets the name of one that is open and the list stays in order.
    function nextNumber(used) {
        return Math.max(0, ...used) + 1;
    }

    return {
        findLinks, describeAddress, resolveFile, cleanPaste, plainCommand, splitFrames,
        samePrompt, endsWithPrompt, newActivity, activityInput, activityLine, activityOutput, activityRest, onlyLooks, nextNumber
    };
});
