/* Markdown for the preview beside the text: it is cut into blocks, and after a change only the blocks around it are cut anew.
   Everything outside of them keeps its object, so the view keeps their elements, and typing in a long file stays quick.
   Nothing here touches the page: the HTML that render() makes is a proposal that markdown-view.js cleans before it is shown.
   Runs in the code-studio bundle (window.CodeStudioMarkdownModel) and under node (markdown-model.test.cjs).

   A block is { start, end, tokens, source, raw, open }: its lines in the file (end is not part of it), raw when it has HTML of
   its own, open the number of HTML elements it leaves open. A unit is a run of blocks that belong into one element of the
   page: one block, or all from <details> to </details>. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioMarkdownModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const FRONT_END = /^(?:---|\.\.\.)[ \t]*$/;
    const REFERENCE = /\[[^\]\n]+\]:/;
    const CONTAINERS = 'div|p|details|summary|table|thead|tbody|tr|td|th|center|section|article|figure|dl|dt|dd|ul|ol|li|blockquote|a|b|i|em|strong|sub|sup|span|h[1-6]|picture|pre|header|footer|aside|main';
    const GROUP_MOST = 2000; // blocks between an opening tag and its end
    const NOTES = ['note', 'tip', 'important', 'warning', 'caution'];

    /* ---- The parser ---- */

    // markdownit is the factory of the library. The answer has parse(text), update(document, text) and render(blocks, slots, mark).
    function createMarkdown(markdownit) {
        const md = markdownit({ html: true, linkify: true });
        md.linkify.set({ fuzzyLink: false, fuzzyEmail: false }); // "main.rs" is a file and no address
        // The settings between two lines of "---" at the start of a file, as generators of web pages read them.
        md.block.ruler.before('fence', 'front_matter', (state, startLine, endLine, silent) => {
            const line = number => state.src.slice(state.bMarks[number], state.eMarks[number]);
            if (startLine !== 0 || state.env.base || state.level || !/^---[ \t]*$/.test(line(0))) return false;
            let end = 1;
            while (end < endLine && !FRONT_END.test(line(end))) end += 1;
            if (end >= endLine || end === 1) return false;
            if (silent) return true;
            const token = state.push('fence', 'code', 0);
            token.info = 'yaml';
            token.markup = '---';
            token.content = state.getLines(1, end, 0, true);
            token.map = [0, end + 1];
            state.line = end + 1;
            return true;
        });
        const stage = names => {
            md.core.ruler.enableOnly(names);
            const rules = md.core.ruler.getRules('');
            return (text, tokens, env) => {
                const run = new md.core.State(text, md, env);
                if (tokens) run.tokens = tokens;
                rules.forEach(rule => rule(run));
                return run.tokens;
            };
        };
        const cut = stage(['normalize', 'block']);
        const fill = stage(['inline', 'linkify', 'text_join']);
        setRules(md);

        function parse(text) {
            const lines = splitLines(text);
            const env = {};
            const blocks = blocksOf(cut(lines.join('\n'), null, env), lines, 0);
            return { lines, blocks, references: env.references || {}, names: JSON.stringify(env.references || {}) };
        }

        // The document after a change. Blocks that are the same keep their object, only their lines move.
        function update(before, text) {
            const lines = splitLines(text);
            const old = before.lines;
            let head = 0;
            while (head < lines.length && head < old.length && lines[head] === old[head]) head += 1;
            if (head === lines.length && head === old.length) return before;
            let tail = 0;
            while (tail < lines.length - head && tail < old.length - head && lines[lines.length - 1 - tail] === old[old.length - 1 - tail]) tail += 1;
            return updatePart(before, lines, head, tail) || updateAll(before, lines);
        }

        // Cuts only from one block before the change to one block after it. When that last block comes out as it was, the
        // parser stands where it stood there, and everything after it is the same too. Otherwise the answer is null.
        function updatePart(before, lines, head, tail) {
            const { blocks } = before;
            if (!blocks.length) return null;
            const oldEnd = before.lines.length - tail, shift = lines.length - before.lines.length;
            const first = Math.max(0, blockBefore(blocks, head) - 1);
            const next = blocks.findIndex(block => block.start > oldEnd);
            // A change near the end is cut up to the end. Then there is nothing after it that has to stay the same.
            const last = next < 0 ? blocks.length - 1 : Math.min(next + 1, blocks.length - 1);
            const from = first ? blocks[first].start : 0;
            const part = lines.slice(from, next < 0 ? lines.length : blocks[last].end + shift);
            // A name for an address counts in the whole file, and settings at the start can end far below.
            const changed = [...before.lines.slice(head, oldEnd), ...lines.slice(head, lines.length - tail)].join('\n');
            if (REFERENCE.test(changed) || (/^---/.test(lines[0]) && (!head || /^(?:---|\.\.\.)/m.test(changed))) || defines(blocks.slice(first, last + 1))) return null;
            const fresh = blocksOf(cut(part.join('\n'), null, { base: from, references: { ...before.references } }), part, from);
            if (defines(fresh)) return null; // Text that was code until now can be a name for an address.
            const end = fresh[fresh.length - 1], was = blocks[last];
            if (next >= 0 && (!end || end.start !== was.start + shift || end.end !== was.end + shift || end.source !== was.source || end.tokens.length !== was.tokens.length)) return null;
            blocks.slice(last + 1).forEach(block => {
                block.start += shift;
                block.end += shift;
            });
            const middle = keepSame(blocks.slice(first, last + 1), fresh);
            return { ...before, lines, blocks: [...blocks.slice(0, first), ...middle, ...blocks.slice(last + 1)], part: true };
        }

        function updateAll(before, lines) {
            const next = parse(lines.join('\n'));
            const same = next.names === before.names;
            next.blocks = keepSame(before.blocks, next.blocks, block => same || !block.source.includes('['));
            return next;
        }

        // The tokens of a block with the texts in them cut too. That is the slow part, so it waits until a block is shown.
        function filled(block, references) {
            if (!block.filled) {
                fill('', block.tokens, { references });
                block.filled = true;
                markTasks(block.tokens);
                markNote(block.tokens);
            }
            return block.tokens;
        }

        // The HTML of some blocks. slots takes what has to be built instead of written: { kind, ... }; an element with the title
        // mark + ' ' + index stands in its place. Nobody who writes a file can know the mark.
        function render(blocks, slots, mark, references) {
            const place = slot => { slots.push(slot); return `title="${mark} ${slots.length - 1}"`; };
            return blocks.map(block => md.renderer.render(filled(block, references), md.options, { place, block, references })).join('');
        }

        return { parse, update, render };
    }

    function defines(blocks) { return blocks.some(block => block.tokens.some(token => token.type === 'reference_definition')); }

    function splitLines(text) { return String(text || '').replace(/\r\n?/g, '\n').replace(/\0/g, '\ufffd').split('\n'); }

    // The index of the last block that begins at or before a line.
    function blockBefore(blocks, line) {
        let low = 0, high = blocks.length - 1;
        while (low < high) {
            const middle = (low + high + 1) >> 1;
            if (blocks[middle].start <= line) low = middle;
            else high = middle - 1;
        }
        return low;
    }

    function blocksOf(tokens, lines, base) {
        const blocks = [];
        let from = 0;
        for (let index = 0; index < tokens.length; index += 1) {
            const token = tokens[index];
            if (token.level || token.nesting === 1) continue;
            const own = tokens.slice(from, index + 1);
            from = index + 1;
            const [start, stop] = own[0].map;
            let end = stop;
            while (end > start + 1 && !lines[end - 1].trim()) end -= 1; // A list takes the empty lines behind it with it.
            const html = own.filter(item => item.type === 'html_block');
            const raw = html.length > 0 || own.some(item => item.type === 'inline' && item.content.includes('<'));
            blocks.push({ start: start + base, end: end + base, tokens: own, source: lines.slice(start, end).join('\n'), raw, open: html.length ? openTags(html.map(item => item.content).join('')) : 0, filled: false });
        }
        return blocks;
    }

    // Takes the old object for every block that has the same source. Of several equal ones the first is taken first.
    function keepSame(old, fresh, may = () => true) {
        const known = new Map();
        const nameOf = block => `${block.tokens[0].type} ${block.tokens.length} ${block.source}`;
        old.forEach(block => {
            const name = nameOf(block);
            if (known.has(name)) known.get(name).push(block);
            else known.set(name, [block]);
        });
        return fresh.map(next => {
            const block = may(next) && (known.get(nameOf(next)) || []).shift();
            return block ? Object.assign(block, { start: next.start, end: next.end }) : next;
        });
    }

    /* ---- HTML in the text ---- */

    function openTags(html) {
        let open = 0;
        const clean = html.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
        const tag = new RegExp(`<(/?)(?:${CONTAINERS})(?=[\\s/>])(?:[^<>"']|"[^"]{0,2000}"|'[^']{0,2000}')*>`, 'gi');
        for (const [text, close] of clean.matchAll(tag)) if (!text.endsWith('/>')) open += close ? -1 : 1;
        return open;
    }

    // The runs of blocks that have to become elements together. An element that nobody closes stays with its own block.
    function unitsOf(blocks) {
        const units = [];
        let failed = 0;
        for (let index = 0; index < blocks.length;) {
            let end = index + 1;
            if (blocks[index].open > 0 && failed < 20) {
                let open = blocks[index].open;
                const most = Math.min(blocks.length, index + GROUP_MOST);
                while (open > 0 && end < most) {
                    open += blocks[end].open;
                    end += 1;
                }
                if (open > 0) {
                    end = index + 1;
                    failed += 1;
                }
            }
            units.push(blocks.slice(index, end));
            index = end;
        }
        return units;
    }

    /* ---- How tokens become HTML ---- */

    function setRules(md) {
        const { rules } = md.renderer;
        const escape = md.utils.escapeHtml;
        const code = (tokens, index, _options, env) => {
            const token = tokens[index];
            return `<pre ${env.place({ kind: 'code', info: token.info || '', content: token.content, line: token.map ? token.map[0] : 0, block: env.block })}></pre>`;
        };
        rules.fence = code;
        rules.code_block = code;
        rules.image = (tokens, index, options, env) => {
            const token = tokens[index];
            const alt = md.renderer.renderInlineAsText(token.children || [], options, env);
            return `<span ${env.place({ kind: 'picture', src: token.attrGet('src') || '', alt, title: token.attrGet('title') || '' })}></span>`;
        };
        rules.softbreak = () => '\n';
        // Places in the file, for scrolling both sides together.
        const placed = (tokens, index, options, env, self) => {
            const token = tokens[index];
            if (token.map && !token.hidden) {
                const slot = { kind: token.meta && token.meta.task ? 'task' : token.meta && token.meta.note ? 'note' : 'line', line: token.map[0], block: env.block };
                if (slot.kind === 'task') slot.done = token.meta.task === 'x';
                if (slot.kind === 'note') slot.note = token.meta.note;
                const place = env.place(slot);
                const start = token.attrGet('start');
                return `<${token.tag}${start === null ? '' : ` start="${Number(start) || 0}"`} ${place}>`;
            }
            return self.renderToken(tokens, index, options);
        };
        ['paragraph', 'heading', 'list_item', 'blockquote', 'bullet_list', 'ordered_list', 'table', 'tr'].forEach(name => { rules[name + '_open'] = placed; });
        // The library writes the side of a column as a style. A style is nothing the preview lets through.
        const cell = (tokens, index) => {
            const side = /text-align:(left|center|right)/.exec(tokens[index].attrGet('style') || '');
            return `<${tokens[index].tag}${side ? ` align="${side[1]}"` : ''}>`;
        };
        rules.th_open = cell;
        rules.td_open = cell;
        rules.link_open = (tokens, index) => `<a href="${escape(tokens[index].attrGet('href') || '')}"${tokens[index].attrGet('title') ? ` title="${escape(tokens[index].attrGet('title'))}"` : ''}>`;
        rules.reference_definition = () => '';
    }

    // "- [x] done": the brackets go out of the text and become a mark of the item.
    function markTasks(tokens) {
        for (let index = 2; index < tokens.length; index += 1) {
            if (tokens[index].type !== 'inline' || tokens[index - 1].type !== 'paragraph_open' || tokens[index - 2].type !== 'list_item_open') continue;
            const first = (tokens[index].children || [])[0];
            const found = first && first.type === 'text' && /^\[([ xX])\](?:[ \u00a0]|$)/.exec(first.content);
            if (!found) continue;
            first.content = first.content.slice(found[0].length);
            tokens[index - 2].meta = { task: found[1] === ' ' ? 'open' : 'x' };
        }
    }

    // A quote that begins with [!NOTE] is a note, as on GitHub.
    function markNote(tokens) {
        if (tokens.length < 4 || tokens[0].type !== 'blockquote_open' || tokens[1].type !== 'paragraph_open') return;
        const { children } = tokens[2];
        const found = children && children[0] && children[0].type === 'text' && /^\[!(\w+)\]\s*$/.exec(children[0].content);
        const name = found ? found[1].toLowerCase() : '';
        if (!NOTES.includes(name) || (children[1] && children[1].type !== 'softbreak')) return;
        tokens[2].children = children.slice(2);
        tokens[0].meta = { note: name };
    }

    // The line of a task in the text, with the other sign: '' when there is no task any more.
    function toggledTask(line, done) {
        const found = /^([ \t]*(?:(?:>|[-+*]|\d+[.)])[ \t]*)+)\[([ xX])\](?=[ \u00a0]|$)/.exec(line);
        if (!found || (found[2] !== ' ') !== done) return '';
        return found[1] + (done ? '[ ]' : '[x]') + line.slice(found[0].length);
    }

    /* ---- Where links and pictures lead ---- */

    // An address relative to the folder of the file, as a path below the workspace; '' when it leads out of it. A path that
    // begins with "/" means the project, as on GitHub.
    function pathFrom(folder, address, top = '/workspace') {
        let path = address.replace(/[?#].*$/, '');
        try { path = decodeURIComponent(path); } catch (_) { /* a stray percent sign belongs to the name */ }
        if (!path || /[\\\u0000-\u001f]/.test(path)) return '';
        const parts = path.startsWith('/') ? (path === top || path.startsWith(top + '/') ? [] : top.split('/').filter(Boolean)) : folder.split('/').filter(Boolean);
        for (const part of path.split('/')) {
            if (part === '..') {
                if (parts.length <= top.split('/').length - 1) return '';
                parts.pop();
            } else if (part && part !== '.') parts.push(part);
        }
        return '/' + parts.join('/');
    }

    // Addresses as a browser reads them: without spaces around them and without the signs it drops.
    function cleanAddress(address) { return String(address || '').replace(/[\t\n\r]/g, '').replace(/^[\u0000- ]+|[\u0000- ]+$/g, ''); }

    // { kind: 'web' | 'mail', url }, { kind: 'file', path, line, anchor }, { kind: 'anchor', anchor }, or null for a link that
    // leads nowhere: any other scheme, such as javascript:, and a path out of the workspace.
    function linkTarget(address, folder, top) {
        const value = cleanAddress(address);
        if (!value) return null;
        const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value);
        if (scheme || value.startsWith('//')) {
            const name = scheme ? scheme[1].toLowerCase() : 'https';
            if (!['http', 'https', 'mailto'].includes(name)) return null;
            try { return { kind: name === 'mailto' ? 'mail' : 'web', url: new URL(scheme ? value : 'https:' + value).href }; } catch (_) { return null; }
        }
        const hash = value.includes('#') ? value.slice(value.indexOf('#') + 1) : '';
        let anchor = hash;
        try { anchor = decodeURIComponent(hash); } catch (_) { /* as above */ }
        if (value.startsWith('#')) return anchor ? { kind: 'anchor', anchor } : null;
        const path = pathFrom(folder, value, top);
        const line = /^L(\d+)(?:C\d+)?(?:-L?\d+)?$/.exec(hash);
        return path ? { kind: 'file', path, line: line ? Number(line[1]) : 0, anchor: line ? '' : anchor } : null;
    }

    // { kind: 'remote', url, host }, { kind: 'file', path }, { kind: 'inline', url } for a small picture in the text itself, or null.
    function pictureTarget(address, folder, top) {
        const value = cleanAddress(address);
        if (/^data:/i.test(value)) return /^data:image\/(png|jpe?g|gif|webp|avif|bmp|x-icon|svg\+xml)[;,]/i.test(value) ? { kind: 'inline', url: value } : null;
        const target = linkTarget(value, folder, top);
        if (!target || !['web', 'file'].includes(target.kind)) return null;
        return target.kind === 'file' ? { kind: 'file', path: target.path } : { kind: 'remote', url: target.url, host: new URL(target.url).host };
    }

    // The name of a heading in a link, as GitHub makes it. used counts the names so far.
    function headingSlug(text, used = new Map()) {
        const base = String(text).trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');
        const count = used.get(base) || 0;
        used.set(base, count + 1);
        return count ? `${base}-${count}` : base;
    }

    /* ---- Scrolling both sides together ---- */

    // marks: [{ line, top }] in rising order, at least the start and the end. From a line, which may lie between two, to the
    // place on the page, and back.
    function placeOfLine(marks, line) { return between(marks, line, 'line', 'top'); }
    function lineOfPlace(marks, top) { return between(marks, top, 'top', 'line'); }

    function between(marks, value, from, to) {
        if (!marks.length) return 0;
        let low = 0, high = marks.length - 1;
        if (value <= marks[0][from]) return marks[0][to];
        if (value >= marks[high][from]) return marks[high][to];
        while (high - low > 1) {
            const middle = (low + high) >> 1;
            if (marks[middle][from] <= value) low = middle;
            else high = middle;
        }
        const [a, b] = [marks[low], marks[high]];
        const part = b[from] > a[from] ? (value - a[from]) / (b[from] - a[from]) : 0;
        return a[to] + (b[to] - a[to]) * part;
    }

    return { NOTES, createMarkdown, unitsOf, openTags, toggledTask, pathFrom, linkTarget, pictureTarget, headingSlug, placeOfLine, lineOfPlace };
});
