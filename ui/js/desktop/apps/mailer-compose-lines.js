// The composer's line model: in the editor every line is its own paragraph and a blank line is an
// empty paragraph, as in any mail program. Stored markdown (and the HTML built from it) stays the
// usual kind: lines of one paragraph are hard breaks, one blank line is the paragraph border.
(function () {
    'use strict';

    // Keeps a deliberate extra blank line in markdown, where blank lines collapse.
    const MARK = '\u00a0';

    const isParagraph = node => node.type.name === 'paragraph';
    const isBlank = node => isParagraph(node) && (!node.childCount || (node.textContent === MARK && node.childCount === 1 && node.firstChild.isText));

    const childrenOf = node => {
        const list = [];
        node.forEach(child => list.push(child));
        return list;
    };

    const rebuild = (node, content) => node.type.create(node.attrs, content, node.marks);

    function splitAtBreaks(paragraph) {
        const lines = [[]];
        paragraph.forEach(child => {
            if (child.type.name === 'hardbreak') lines.push([]);
            else lines[lines.length - 1].push(child);
        });
        return lines.length === 1 ? [paragraph] : lines.map(content => rebuild(paragraph, content));
    }

    const isList = node => node.type.name === 'bullet_list' || node.type.name === 'ordered_list';

    // Parsed blocks -> editor lines. Inside a list item blocks get no blank line between them.
    function explodeNodes(nodes, inItem) {
        const out = [];
        // The border between two blocks is one blank line; a marker adds one, a plain empty
        // paragraph (older drafts, pasted HTML) is that border line itself.
        let previous = null, bordered = false;
        for (const node of nodes) {
            if (isBlank(node)) {
                out.push(node.type.schema.nodes.paragraph.create());
                if (!node.childCount) bordered = true;
                continue;
            }
            if (previous && !bordered && (!inItem || (isParagraph(previous) && isParagraph(node)))) {
                out.push(node.type.schema.nodes.paragraph.create());
            }
            if (isParagraph(node)) out.push(...splitAtBreaks(node));
            else out.push(inside(node, explodeNodes));
            previous = node;
            bordered = false;
        }
        return out;
    }

    function inside(node, convert) {
        const name = node.type.name;
        if (name === 'blockquote') return rebuild(node, convert(childrenOf(node), false));
        if (name === 'list_item') return rebuild(node, convert(childrenOf(node), true));
        if (isList(node)) return rebuild(node, childrenOf(node).map(item => inside(item, convert)));
        return node;
    }

    // Editor lines -> blocks to serialise.
    function implodeNodes(nodes) {
        const out = [];
        let blanks = 0, open = null;
        const close = () => {
            if (open) out.push(rebuild(open.first, open.content));
            open = null;
        };
        const lines = [];
        for (const node of nodes) lines.push(...(isParagraph(node) ? splitAtBreaks(node) : [node]));
        for (const node of lines) {
            if (isBlank(node)) { blanks++; continue; }
            const schema = node.type.schema;
            if (open && isParagraph(node) && !blanks) {
                open.content.push(schema.nodes.hardbreak.create({ isInline: false }), ...childrenOf(node));
                continue;
            }
            const had = open || out.length;
            close();
            // One blank line is the border itself; blank lines at the start and end are dropped.
            for (let at = 1; had && at < blanks; at++) out.push(schema.nodes.paragraph.create(null, schema.text(MARK)));
            blanks = 0;
            if (isParagraph(node)) open = { first: node, content: childrenOf(node) };
            else out.push(inside(node, implodeNodes));
        }
        close();
        return out;
    }

    const explode = doc => {
        const nodes = explodeNodes(childrenOf(doc), false);
        return nodes.length ? rebuild(doc, nodes) : doc;
    };

    // null for a mail without any content.
    const implode = doc => {
        const nodes = implodeNodes(childrenOf(doc));
        return nodes.length ? rebuild(doc, nodes) : null;
    };

    // A mail that begins with its signature or its quote gets the line for the own words back.
    function openDoc(doc) {
        const nodes = childrenOf(explode(doc));
        const first = nodes[0];
        if (first && (first.type.name === 'blockquote' || (isParagraph(first) && (first.textContent === '--' || first.textContent.startsWith('-----'))))) {
            const blank = first.type.schema.nodes.paragraph.create();
            return rebuild(doc, [blank, blank, ...nodes]);
        }
        return nodes.length ? rebuild(doc, nodes) : doc;
    }

    // --- Plain source mode (the rich editor did not load) --------------------

    const BLOCK_LINE = /^\s*(?:$|[-*+>#]|\d+[.)]\s)/;

    // Typed lines -> markdown: a single line break between two plain lines is meant.
    function toSource(text) {
        const lines = String(text || '').replace(/\r/g, '').split('\n');
        return lines.map((line, at) => at + 1 < lines.length && !BLOCK_LINE.test(line) && !BLOCK_LINE.test(lines[at + 1]) ? line + '\\' : line).join('\n');
    }

    const fromSource = markdown => String(markdown || '').replace(/\\$/gm, '');

    // Markdown as a person reads it: no break backslashes, no blank line markers.
    const plain = markdown => fromSource(markdown).replace(/^(?:\u00a0|&nbsp;|&#xA0;|<br\s*\/?>)$/gim, '');

    window.MailerComposeLines = { explode, implode, explodeNodes, openDoc, toSource, fromSource, plain };
})();
