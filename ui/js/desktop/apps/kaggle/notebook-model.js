// KaggleNotebookModel: pure document and output functions of the notebook editor. No DOM, so Node can test them.
(function () {
    'use strict';

    const CELL_ID = /^[a-zA-Z0-9_-]{1,64}$/;
    const MAX_CELLS = 10000;
    // Jupyter's display handles live only as long as the kernel, so they never reach the saved file.
    const displayIds = new WeakMap();

    const textOf = value => (Array.isArray(value) ? value.join('') : String(value ?? ''));
    const sourceOf = cell => textOf(cell.source);
    const clone = value => JSON.parse(JSON.stringify(value));
    const newId = () => globalThis.crypto.randomUUID().replaceAll('-', '');

    // Keeps the shape the cell already uses: a list of lines or one string.
    function setSource(cell, value) {
        cell.source = Array.isArray(cell.source) ? value.split(/(?<=\n)/) : value;
    }

    // Validates a version 4 notebook and gives every cell a unique id. With cellIDs (the server's list)
    // the result also has to match it, so a later run addresses the cell the server knows.
    function normalizeCells(doc, cellIDs) {
        if (doc?.nbformat !== 4 || !Array.isArray(doc.cells) || doc.cells.length > MAX_CELLS) return false;
        const ids = new Set();
        for (const cell of doc.cells) {
            if (!cell?.cell_type || typeof cell.cell_type !== 'string') return false;
            const source = cell.source;
            if (source !== undefined && typeof source !== 'string' && !(Array.isArray(source) && source.every(line => typeof line === 'string'))) return false;
            if (cell.outputs !== undefined) {
                if (!Array.isArray(cell.outputs)) return false;
                if (cell.outputs.some(out => !out?.output_type || (out.traceback && !Array.isArray(out.traceback)))) return false;
            }
            if (cell.id === undefined || cell.id === '' || cell.id === null) continue;
            if (typeof cell.id !== 'string' || !CELL_ID.test(cell.id) || ids.has(cell.id)) return false;
            ids.add(cell.id);
        }
        doc.cells.forEach((cell, index) => {
            if (cell.id) return;
            const base = 'cell-' + index;
            cell.id = base;
            for (let suffix = 1; ids.has(cell.id); suffix++) cell.id = base + '-' + suffix;
            ids.add(cell.id);
        });
        return !cellIDs || (cellIDs.length === doc.cells.length && doc.cells.every((cell, index) => cell.id === cellIDs[index]));
    }

    // ---- cells ------------------------------------------------------------------------------------------------------

    function newCell(kind, id = newId()) {
        const cell = { id, cell_type: kind, metadata: {}, source: '' };
        if (kind === 'code') Object.assign(cell, { execution_count: null, outputs: [] });
        return cell;
    }

    function insertCell(doc, index, cell) {
        const at = Math.max(0, Math.min(index, doc.cells.length));
        doc.cells.splice(at, 0, cell);
        return at;
    }

    function moveCell(doc, index, delta) {
        const target = index + delta;
        if (index < 0 || index >= doc.cells.length || target < 0 || target >= doc.cells.length) return -1;
        const [cell] = doc.cells.splice(index, 1);
        doc.cells.splice(target, 0, cell);
        return target;
    }

    // Returns the record that restoreCell needs, or null.
    function removeCell(doc, index) {
        if (index < 0 || index >= doc.cells.length) return null;
        const [cell] = doc.cells.splice(index, 1);
        return { cell, index, previous: index > 0 ? doc.cells[index - 1].id : null };
    }

    // Puts a removed cell back after the neighbour it had, even when other cells moved meanwhile.
    function restoreCell(doc, record) {
        if (!record || doc.cells.some(cell => cell.id === record.cell.id)) return -1;
        let at = 0;
        if (record.previous !== null) {
            const found = doc.cells.findIndex(cell => cell.id === record.previous);
            at = found < 0 ? record.index : found + 1;
        }
        return insertCell(doc, at, record.cell);
    }

    // A new object for the same cell id. Attachments belong to Markdown, outputs to code.
    function changeType(cell, kind) {
        if (cell.cell_type === kind) return cell;
        const next = { ...cell, cell_type: kind };
        delete next.outputs;
        delete next.execution_count;
        if (kind === 'code') {
            delete next.attachments;
            next.execution_count = null;
            next.outputs = [];
        }
        return next;
    }

    // ---- control characters -------------------------------------------------------------------------------------------

    // Applies backspace and carriage return the way Jupyter does. A carriage return at the very end stays,
    // because it is the next chunk that overwrites the line.
    function applyControls(text) {
        let value = String(text);
        if (value.indexOf('\r') < 0 && value.indexOf('\b') < 0) return value;
        value = value.replace(/\r+\n/g, '\n');
        if (value.indexOf('\b') >= 0) {
            const kept = [];
            for (const char of value) {
                const last = kept[kept.length - 1];
                if (char === '\b' && kept.length && last !== '\n' && last !== '\b') kept.pop();
                else kept.push(char);
            }
            value = kept.join('');
        }
        return value.split('\n').map(line => {
            if (line.indexOf('\r') < 0) return line;
            const pending = line.endsWith('\r');
            const body = line.replace(/\r+$/, '');
            return body.slice(body.lastIndexOf('\r') + 1) + (pending ? '\r' : '');
        }).join('\n');
    }

    // Only the last line can still change, so a long stream is never processed again.
    function mergeStream(existing, chunk) {
        const current = textOf(existing);
        const start = current.lastIndexOf('\n') + 1;
        return current.slice(0, start) + applyControls(current.slice(start) + textOf(chunk));
    }

    // ---- ANSI ---------------------------------------------------------------------------------------------------------

    const PALETTE = [[0, 0, 0], [205, 49, 49], [13, 188, 121], [229, 229, 16], [36, 114, 200], [188, 63, 188], [17, 168, 205], [204, 204, 204],
        [118, 118, 118], [241, 76, 76], [35, 209, 139], [245, 245, 67], [59, 142, 234], [214, 112, 214], [41, 184, 219], [242, 242, 242]];

    // Every colour ends up as one of the sixteen theme classes, so it stays readable on any surface.
    function nearest(red, green, blue) {
        let best = 7;
        let distance = Infinity;
        PALETTE.forEach(([r, g, b], index) => {
            const next = (r - red) ** 2 + (g - green) ** 2 + (b - blue) ** 2;
            if (next < distance) {
                distance = next;
                best = index;
            }
        });
        return best;
    }

    function indexed(code) {
        if (code < 16) return code;
        if (code > 231) {
            const level = 8 + (code - 232) * 10;
            return nearest(level, level, level);
        }
        const cube = code - 16;
        const level = value => (value ? 55 + value * 40 : 0);
        return nearest(level(Math.floor(cube / 36)), level(Math.floor(cube / 6) % 6), level(cube % 6));
    }

    function selectGraphic(style, parameters) {
        const codes = parameters === '' ? [0] : parameters.split(/[;:]/).map(Number);
        let next = { ...style };
        for (let i = 0; i < codes.length; i++) {
            const code = codes[i];
            if (code === 0) next = {};
            else if (code === 1) next.bold = true;
            else if (code === 2) next.dim = true;
            else if (code === 3) next.italic = true;
            else if (code === 4) next.underline = true;
            else if (code === 7) next.inverse = true;
            else if (code === 22) { delete next.bold; delete next.dim; }
            else if (code === 23) delete next.italic;
            else if (code === 24) delete next.underline;
            else if (code === 27) delete next.inverse;
            else if (code >= 30 && code <= 37) next.fg = code - 30;
            else if (code >= 90 && code <= 97) next.fg = code - 90 + 8;
            else if (code >= 40 && code <= 47) next.bg = code - 40;
            else if (code >= 100 && code <= 107) next.bg = code - 100 + 8;
            else if (code === 39) delete next.fg;
            else if (code === 49) delete next.bg;
            else if (code === 38 || code === 48) {
                const key = code === 38 ? 'fg' : 'bg';
                if (codes[i + 1] === 5 && codes[i + 2] >= 0 && codes[i + 2] < 256) {
                    next[key] = indexed(codes[i + 2]);
                    i += 2;
                } else if (codes[i + 1] === 2 && i + 4 < codes.length) {
                    next[key] = nearest(codes[i + 2], codes[i + 3], codes[i + 4]);
                    i += 4;
                } else break;
            }
        }
        return next;
    }

    // CSI, OSC, two-byte escapes and a lone escape at the end of a chunk.
    const ESCAPE = /\x1b(?:\[([0-?]*)[ -/]*([@-~])|\][^\x07\x1b]*(?:\x07|\x1b\\)?|[ -/]*[0-~])?/g;

    // Splits text into runs of one style. Pass the returned style back in to continue a stream.
    function ansi(text, start = {}) {
        const segments = [];
        let style = start;
        let from = 0;
        const value = String(text).replace(/\r/g, '');
        const push = to => {
            if (to > from) segments.push({ text: value.slice(from, to), style });
        };
        ESCAPE.lastIndex = 0;
        for (let match = ESCAPE.exec(value); match; match = ESCAPE.exec(value)) {
            push(match.index);
            from = match.index + match[0].length;
            if (match[2] === 'm' && /^[\d;:]*$/.test(match[1])) style = selectGraphic(style, match[1]);
        }
        push(value.length);
        return { segments, style };
    }

    const stripAnsi = text => ansi(text).segments.map(segment => segment.text).join('');

    function classesOf(style) {
        const names = [];
        const fg = style.inverse ? style.bg ?? 'base' : style.fg;
        const bg = style.inverse ? style.fg ?? 'ink' : style.bg;
        if (fg !== undefined) names.push('kg-a-fg-' + fg);
        if (bg !== undefined) names.push('kg-a-bg-' + bg);
        for (const flag of ['bold', 'dim', 'italic', 'underline']) if (style[flag]) names.push('kg-a-' + flag);
        return names.join(' ');
    }

    // ---- outputs --------------------------------------------------------------------------------------------------------

    const displayId = out => displayIds.get(out);

    // A file may hold one output per chunk. Consecutive chunks of one stream become one output, as Jupyter saves them.
    // Two documents with the same content, whatever the order of their keys.
    function sameDocument(a, b) {
        const ordered = value => JSON.stringify(value, (key, part) => (part && typeof part === 'object' && !Array.isArray(part)
            ? Object.fromEntries(Object.keys(part).sort().map(name => [name, part[name]])) : part));
        return ordered(a) === ordered(b);
    }

    function mergeStoredStreams(doc) {
        for (const cell of doc.cells) {
            if (!Array.isArray(cell.outputs) || cell.outputs.length < 2) continue;
            const merged = [];
            for (const out of cell.outputs) {
                const last = merged[merged.length - 1];
                if (out.output_type === 'stream' && last?.output_type === 'stream' && last.name === out.name) last.text = mergeStream(last.text, out.text);
                else merged.push(out);
            }
            cell.outputs = merged;
        }
    }

    // Applies one kernel output to a cell. run holds the pending "clear before the next output".
    // Returns the cells that changed.
    function applyOutput(doc, cell, type, content = {}, run = {}) {
        if (type === 'clear_output') {
            if (content.wait) {
                run.clearPending = true;
                return [];
            }
            run.clearPending = false;
            cell.outputs = [];
            return [cell];
        }
        if (type === 'update_display_data') {
            const id = content.transient?.display_id;
            const changed = [];
            if (!id) return changed;
            for (const candidate of new Set([...doc.cells, cell])) {
                for (const out of candidate.outputs || []) {
                    if (displayIds.get(out) !== id) continue;
                    out.data = clone(content.data || {});
                    out.metadata = clone(content.metadata || {});
                    if (!changed.includes(candidate)) changed.push(candidate);
                }
            }
            return changed;
        }
        if (!['stream', 'display_data', 'execute_result', 'error'].includes(type)) return [];
        if (run.clearPending) {
            run.clearPending = false;
            cell.outputs = [];
        }
        cell.outputs = cell.outputs || [];
        appendOutput(cell.outputs, type, content);
        return [cell];
    }

    function appendOutput(outputs, type, content) {
        const out = { output_type: type, ...clone(content) };
        out.output_type = type;
        delete out.transient;
        if (type === 'stream') {
            out.name = out.name || 'stdout';
            const last = outputs[outputs.length - 1];
            if (last?.output_type === 'stream' && last.name === out.name) {
                last.text = mergeStream(last.text, out.text);
                return last;
            }
            out.text = applyControls(textOf(out.text));
        }
        outputs.push(out);
        if (content.transient?.display_id) displayIds.set(out, content.transient.display_id);
        return out;
    }

    function errorParts(out) {
        // IPython opens a traceback with a row of dashes as wide as a terminal; on screen it only wraps into noise.
        const traceback = (out.traceback || []).join('\n').split('\n').filter(line => !/^-{20,}$/.test(stripAnsi(line).trim())).join('\n');
        return {
            name: stripAnsi(out.ename || ''),
            value: stripAnsi(out.evalue || ''),
            traceback,
            lines: traceback ? traceback.split('\n').length : 0
        };
    }

    // ---- pandas tables ---------------------------------------------------------------------------------------------------

    const TABLE_TAGS = new Set(['div', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'p', 'br', 'colgroup', 'col', 'caption', 'style']);
    const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: '\u00a0', hellip: '…', times: '×' };
    const NUMBER = /^[+-]?(?:\$|€)?(?:\d[\d,]*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?\s?%?$/;
    const MISSING = /^(?:NaN|NaT|None|<NA>|inf|-inf|…|\.\.\.|)$/;
    const MAX_TABLE_CELLS = 20000;

    const decode = text => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name) => {
        if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? match;
        const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    });

    const spanOf = (attributes, name) => {
        const match = new RegExp('\\b' + name + '\\s*=\\s*["\']?(\\d+)', 'i').exec(attributes);
        return match ? Math.min(1000, Number(match[1])) : 1;
    };

    // Reads HTML that is nothing but one plain table, the shape of DataFrame._repr_html_. Anything else
    // (images, links, a styled table, text around it) returns null and stays in the sandboxed frame.
    function tableModel(html) {
        let source = textOf(html);
        if (source.length > 2000000) return null;
        source = source.replace(/<!--[\s\S]*?-->/g, '');
        source = source.replace(/<style\s+scoped[^>]*>([\s\S]*?)<\/style>/gi, (match, rules) => (/\.dataframe/.test(rules) ? '' : match));
        const table = { head: [], body: [], note: '' };
        const open = [];
        let section = 'body';
        let row = null;
        let cell = null;
        let tables = 0;
        let count = 0;
        const token = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=<>\/"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]+))?)*)\s*\/?>|([^<]+)|(<)/g;
        for (let match = token.exec(source); match; match = token.exec(source)) {
            const [, closing, rawName, attributes, text, stray] = match;
            if (stray) return null;
            if (text !== undefined) {
                if (cell) cell.text += text;
                else if (open.includes('p')) table.note += text;
                else if (open.includes('caption')) table.caption = (table.caption || '') + text;
                else if (text.trim()) return null;
                continue;
            }
            const name = rawName.toLowerCase();
            if (!TABLE_TAGS.has(name) || name === 'style') return null;
            if (name === 'br') {
                if (cell) cell.text += '\n';
                continue;
            }
            if (name === 'col') continue;
            if (closing) {
                const at = open.lastIndexOf(name);
                if (at < 0) return null;
                open.length = at;
                if (name === 'td' || name === 'th') cell = null;
                if (name === 'tr') row = null;
                if (name === 'thead') section = 'body';
                continue;
            }
            open.push(name);
            if (name === 'table' && ++tables > 1) return null;
            if (name === 'thead') section = 'head';
            if (name === 'tbody' || name === 'tfoot') section = 'body';
            if (name === 'tr') {
                row = [];
                cell = null;
                table[section].push(row);
            }
            if (name === 'td' || name === 'th') {
                if (!row || ++count > MAX_TABLE_CELLS) return null;
                cell = { header: name === 'th', text: '', colspan: spanOf(attributes, 'colspan'), rowspan: spanOf(attributes, 'rowspan') };
                row.push(cell);
            }
        }
        if (tables !== 1 || !count) return null;
        for (const cells of [...table.head, ...table.body]) for (const entry of cells) entry.text = decode(entry.text.trim());
        table.note = decode(table.note.trim());
        if (table.caption) table.caption = decode(table.caption.trim());
        markNumbers(table);
        return table;
    }

    // Numbers align to the right: a column counts as numeric when every value in it is a number or missing.
    function markNumbers(table) {
        const columns = new Map();
        const occupied = [];
        const place = (rows, visit) => {
            occupied.length = 0;
            rows.forEach(cells => {
                let column = 0;
                for (const cell of cells) {
                    while (occupied[column] > 0) {
                        occupied[column]--;
                        column++;
                    }
                    visit(cell, column);
                    for (let i = 0; i < cell.colspan; i++) {
                        if (cell.rowspan > 1) occupied[column] = cell.rowspan - 1;
                        column++;
                    }
                }
                for (; column < occupied.length; column++) if (occupied[column] > 0) occupied[column]--;
            });
        };
        place(table.body, (cell, column) => {
            if (cell.header) return;
            const state = columns.get(column) || { numbers: 0, other: 0 };
            if (NUMBER.test(cell.text)) state.numbers++;
            else if (!MISSING.test(cell.text)) state.other++;
            columns.set(column, state);
        });
        const numeric = column => {
            const state = columns.get(column);
            return !!state && state.numbers > 0 && state.other === 0;
        };
        for (const rows of [table.head, table.body]) place(rows, (cell, column) => { cell.numeric = numeric(column); });
    }

    // Tab separated text of a table model, for the copy button.
    function tableText(table) {
        return [...table.head, ...table.body].map(cells => cells.map(cell => cell.text.replace(/\s+/g, ' ')).join('\t')).join('\n');
    }

    // ---- scripts ------------------------------------------------------------------------------------------------------------

    // A Python script kernel becomes a notebook with one code cell. Any other language returns null.
    function fromScript(source, language) {
        if (!/^(?:i?python[0-9.]*)$/i.test(String(language || '').trim())) return null;
        const cell = newCell('code');
        cell.source = textOf(source);
        return {
            nbformat: 4,
            nbformat_minor: 5,
            metadata: { kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' }, language_info: { name: 'python' } },
            cells: [cell]
        };
    }

    globalThis.KaggleNotebookModel = {
        textOf, sourceOf, setSource, clone, newId, normalizeCells,
        newCell, insertCell, moveCell, removeCell, restoreCell, changeType,
        applyControls, mergeStream, ansi, stripAnsi, classesOf,
        applyOutput, displayId, mergeStoredStreams, sameDocument, errorParts,
        tableModel, tableText, fromScript
    };
})();
