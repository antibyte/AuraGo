/* Code Studio, Aura: the text of the model, without DOM access - what of it is an answer, its split into finished blocks and the
   growing end, how much of it may become elements of the page, its code blocks, and where a link may lead. The text is not
   trusted and can be of any length, so every function here reads it a fixed number of times, whatever it is made of.
   Runs in the code-studio bundle (window.CodeStudioAuraTextModel) and under node (aura-text-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioAuraTextModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    /* ---- What of it is an answer ---- */

    // Models without native tool calls write them into the text, and some leave marks behind. Neither is an answer. Code that
    // the user asked for stays: a call in a code block goes only when the turn ran it (see addStep in aura-model.js).
    function visibleText(text) {
        let seen = String(text || '');
        if (seen.includes('<')) {
            seen = withoutTags(seen, /<(think|thinking)>/gi, true);
            seen = withoutTags(seen, /<((?:minimax:)?tool_call|invoke)\b/gi, true);
            seen = withoutTags(seen, /<\/?(?:minimax:)?tool_call/gi);
            seen = withoutTags(seen, /<\/?external_data\b/gi);
            seen = seen.replace(/<done\s*\/?>/gi, '');
        }
        return seen.replace(/^\s*\{\s*"(?:action|tool|tool_call|tool_name)"\s*:[\s\S]*$/, '').trim();
    }

    // start finds where a tag may begin; it goes to the next ">". block: with everything up to the closing tag, or to the end.
    // Without a ">" behind it, it is no tag, and neither is any other after it.
    function withoutTags(text, start, block = false) {
        const kept = [];
        let done = 0;
        let end = -1;
        for (const match of text.matchAll(start)) {
            if (match.index < done) continue;
            if (end < match.index) end = text.indexOf('>', match.index);
            if (end < 0) break;
            kept.push(text.slice(done, match.index));
            done = end + 1;
            if (!block) continue;
            const close = new RegExp(`</${match[1]}>`, 'gi');
            close.lastIndex = done;
            done = close.exec(text) ? close.lastIndex : text.length;
        }
        return done ? kept.join('') + text.slice(done) : text;
    }

    function withoutCall(text) {
        return text.replace(/(?:^|\n)(?:```(?:json)?\s*)?\{\s*"(?:action|tool|tool_call|tool_name)"\s*:[\s\S]*$/, '').trimEnd();
    }

    /* ---- Blocks ---- */

    // Finished blocks never change again, so each is drawn once; only the end is drawn anew while it grows. A block ends at an
    // empty line, unless the next line continues a list, and code is a block of its own. known: the last result for the same
    // text when it was shorter; then only what came after its finished blocks is read.
    function splitMarkdown(source, known = null) {
        const text = String(source || '').replace(/\r\n?/g, '\n');
        const goesOn = !!known && text.startsWith(known.text);
        const closed = goesOn ? known.closed.slice() : [];
        let start = goesOn ? known.start : 0; // where the block at hand begins
        const lines = text.slice(start).split('\n');
        let at = start;
        let block = [];
        let fence = '';
        let gap = false;
        let list = false;
        for (const [index, line] of lines.entries()) {
            const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
            const from = at;
            at += line.length + 1;
            if (!fence && !line.trim()) {
                gap = block.length > 0;
                if (gap) block.push(line);
                continue;
            }
            if (!fence && gap) {
                // The last line may still be on its way: a mark without its text can become an item.
                const item = /^\s*(?:[-*+]|\d{1,9}[.)])\s/.test(line) || (index === lines.length - 1 && /^\s*(?:[-*+]|\d{1,9}[.)]?)?$/.test(line));
                if (!(list && (item || /^\s{2,}\S/.test(line)))) {
                    closed.push(block.join('\n').trimEnd());
                    block = [];
                    list = false;
                }
            }
            gap = false;
            if (mark && !fence && block.length && !list) {
                closed.push(block.join('\n').trimEnd());
                block = [];
            }
            if (!block.length) {
                start = from;
                list = /^\s*(?:[-*+]|\d{1,9}[.)])\s/.test(line);
            }
            block.push(line);
            if (mark && !fence) fence = mark[1];
            else if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) {
                fence = '';
                if (list || index === lines.length - 1) continue; // The last line may still get more signs.
                closed.push(block.join('\n'));
                block = [];
                start = at;
            }
        }
        return { closed, tail: block.join('\n').trimEnd(), text, start };
    }

    // The code of a block that is still being written, { info, code }, or null when the text ends with something else. What may
    // become the closing mark is not shown yet.
    function growingCode(tail) {
        const open = /^ {0,3}(`{3,}|~{3,})([^\n`]*)(?:\n|$)/.exec(tail);
        if (!open) return null;
        const code = tail.slice(open[0].length);
        const last = code.lastIndexOf('\n') + 1;
        const closing = new RegExp(`^ {0,3}${open[1][0]}+\\s*$`).test(code.slice(last));
        return { info: open[2].trim(), code: closing ? code.slice(0, Math.max(0, last - 1)) : code };
    }

    // The growing end without half a mark: a word becomes bold with its first letter, not with the closing stars.
    function healTail(tail) {
        if (/^[^\S\n]*(`{3,}|~{3,})/m.test(tail)) return tail;
        const at = tail.lastIndexOf('\n') + 1;
        let line = withoutHalfLink(tail.slice(at));
        if ((line.match(/`/g) || []).length % 2) line = /`$/.test(line) ? line.slice(0, -1) : line + '`';
        const words = line.replace(/`[^`]*`/g, '');
        if ((words.match(/\*\*/g) || []).length % 2) line = line.endsWith('**') ? line.slice(0, -2) : line.replace(/\*$/, '').trimEnd() + '**';
        else if (/(^|\s)\*$/.test(line) && line.trim() !== '*') line = line.slice(0, -1);
        return tail.slice(0, at) + line;
    }

    // "[store](inter" is "store", and "[sto" is "sto".
    function withoutHalfLink(line) {
        const words = (open, to) => line.slice(0, open > 0 && line[open - 1] === '!' ? open - 1 : open) + line.slice(open + 1, to);
        const lastClosed = line.lastIndexOf(')');
        let open = -1;
        for (let at = 0; at < line.length; at += 1) {
            if (line[at] === '[' && open < 0) open = at;
            else if (line[at] === ']') {
                if (open >= 0 && line[at + 1] === '(' && lastClosed < at) {
                    line = words(open, at);
                    break;
                }
                open = -1;
            }
        }
        for (let at = line.indexOf('[', line.lastIndexOf(']') + 1); at >= 0; at = line.indexOf('[', at + 1)) {
            const before = line[at - 1] === '!' ? line[at - 2] : line[at - 1];
            if (before === undefined || /\s/.test(before)) return words(at);
        }
        return line;
    }

    /* ---- How much of it becomes elements ---- */

    // A model can write in a few KB what needs a million elements: a table fills up every row to the width of its first one. What
    // is beyond a limit is shown as the text it is, see aura-markdown.js. line and block are signs, cells those of one table,
    // elements those of a whole answer.
    const LIMITS = { line: 10000, block: 40000, code: 60000, cells: 4000, elements: 12000, runs: 1e7 };

    // Does this block stay text? A code block is one text for the parser, however long it is.
    function isTooMuch(block) {
        if (/^ {0,3}(`{3,}|~{3,})/.test(block)) return false;
        return block.length > LIMITS.block || longestLine(block) > LIMITS.line || cellsOf(block) > LIMITS.cells || wrapsUntil(block) < block.length;
    }

    // How far the browser breaks the text into lines quickly. Its time grows with the square of every run without a place to break
    // (10000 letters: 0.3 s), and other writings can break anywhere.
    function wrapsUntil(text, from = 0, to = text.length) {
        let [run, cost] = [0, 0];
        for (let at = from; at < to; at++) {
            const code = text.charCodeAt(at);
            run = code <= 32 || code >= 0x2e80 ? 0 : run + 1;
            cost += 2 * run;
            if (cost > LIMITS.runs) return at;
        }
        return to;
    }

    function longestLine(text) {
        let longest = 0;
        for (let at = 0; at <= text.length;) {
            const end = text.indexOf('\n', at);
            const to = end < 0 ? text.length : end;
            longest = Math.max(longest, to - at);
            at = to + 1;
        }
        return longest;
    }

    // Every table has a line of strokes below its first row, also in a list or a quote.
    function cellsOf(block) {
        const lines = block.split('\n');
        return lines.reduce((sum, line, index) => {
            if (index < 1 || !line.includes('-') || !/[|:]/.test(line) || /[^\s|:>*+-]/.test(line)) return sum;
            return sum + line.split('|').length * (lines.length - index);
        }, 0);
    }

    // A long text in pieces of about size signs, cut behind a line where there is one, and never inside of a sign.
    function pieces(text, size) {
        const found = [];
        for (let at = 0; at < text.length;) {
            let to = wrapsUntil(text, at, Math.min(text.length, at + size));
            if (to < text.length) {
                const line = text.lastIndexOf('\n', to - 1) + 1;
                if (line > at + size / 2) to = line;
                else if (text.codePointAt(to - 1) > 0xffff) to -= 1;
            }
            found.push(text.slice(at, to));
            at = to;
        }
        return found;
    }

    /* ---- Code blocks ---- */

    // The code blocks of an answer that are complete.
    function codeBlocks(text) {
        const found = [];
        let fence = '';
        let body = null;
        String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach(line => {
            const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
            if (body && mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) {
                found.push(body.join('\n').trimEnd());
                body = null;
            } else if (body) body.push(line);
            else if (mark) { fence = mark[1]; body = []; }
        });
        return found;
    }

    // What stands behind the opening marks of a code block: the language as a file ending, and a file name when there is one.
    const LANGUAGE_ENDINGS = {
        javascript: 'js', typescript: 'ts', python: 'py', python3: 'py', golang: 'go', rust: 'rs', bash: 'sh', shell: 'sh', zsh: 'sh', console: 'sh', 'shell-session': 'sh',
        powershell: 'ps1', yaml: 'yml', markdown: 'md', 'c++': 'cpp', jsonc: 'json', json5: 'json', svg: 'xml', patch: 'diff', text: 'txt', plaintext: 'txt', plain: 'txt', wasbas: 'bas'
    };

    const LANGUAGE_FILES = { dockerfile: 'Dockerfile', docker: 'Dockerfile', makefile: 'Makefile', make: 'Makefile' };
    const INFO_CHARACTERS = 300;

    function codeInfo(info) {
        const text = String(info || '').trim().slice(0, INFO_CHARACTERS);
        const path = (/(?:^|[\s:="'])((?:[\w@.-]+\/)*[\w@.-]*\w\.\w{1,8})(?=$|[\s"'])/.exec(text) || [])[1] || '';
        const word = path && text === path ? '' : ((/^[\w+#-]+/.exec(text) || [])[0] || '').toLowerCase();
        const known = map => (Object.hasOwn(map, word) ? map[word] : '');
        return { word, path, name: path || known(LANGUAGE_FILES) || (word ? 'x.' + (known(LANGUAGE_ENDINGS) || word) : '') };
    }

    /* ---- Links ---- */

    // Controls and the separators of lines and paragraphs, also when they come out of "%0a". A name of a file has none.
    const BREAKS = /[\p{Cc}\p{Zl}\p{Zp}]/u;

    // Where a link of an answer leads: { kind: 'web' | 'mail', url }, { kind: 'file', path, line }, or null for nowhere.
    function linkTarget(href) {
        const value = String(href || '').trim();
        if (!value || value.startsWith('#') || value.startsWith('//') || BREAKS.test(value)) return null;
        const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value);
        if (scheme && !/^[^/]+\.\w+:\d+$/.test(value)) {
            const name = scheme[1].toLowerCase();
            if (name !== 'http' && name !== 'https' && name !== 'mailto') return null;
            try { return { kind: name === 'mailto' ? 'mail' : 'web', url: new URL(value).href }; } catch (_) { return null; }
        }
        let path = value;
        try { path = decodeURIComponent(value); } catch (_) { /* a stray percent sign belongs to the name */ }
        const place = BREAKS.test(path) ? null : /^(.*?)(?:#L(\d+)(?:-L?\d+)?|:(\d+)(?::\d+)?)?$/.exec(path);
        if (!place) return null;
        path = place[1].replace(/[?#].*$/, '');
        if (!path || path.includes('\\') || path.split('/').includes('..')) return null;
        if (path.startsWith('/') && !path.startsWith('/workspace/')) return null;
        return { kind: 'file', path, line: Number(place[2] || place[3]) || 0 };
    }

    return { LIMITS, longestLine, visibleText, withoutCall, splitMarkdown, growingCode, healTail, isTooMuch, wrapsUntil, pieces, codeBlocks, codeInfo, linkTarget };
});
