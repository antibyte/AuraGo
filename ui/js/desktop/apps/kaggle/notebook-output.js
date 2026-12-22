// KaggleNotebookOutput: draws the outputs of one code cell and patches them in place while a run streams.
// Everything from a notebook is data: text goes through textContent, other HTML into an empty-sandbox frame.
(function () {
    'use strict';

    const FOLD_LINES = 24;
    const FOLD_PIXELS = 400;
    const TRACE_LINES = 12;
    const CHUNK_LINES = 200;
    const IMAGE_LIMIT = 2 * 1024 * 1024;
    const HTML_TAGS = ['div', 'span', 'p', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'b', 'strong', 'em', 'i', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'br', 'hr'];
    const HTML_ATTRS = ['colspan', 'rowspan'];

    function create({ kit, model }) {
        const h = kit.h;
        const t = (key, ...args) => kit.t(key, ...args);
        const views = new Set();
        const watched = new WeakMap();
        // One observer for every foldable block and frame: it reports the natural height or a new width.
        // The handlers change heights, so they run in the next frame; inside the callback the browser would
        // report an observer loop as an error.
        const resized = new Map();
        let resizeFrame = 0;
        const sizes = new ResizeObserver(entries => {
            for (const entry of entries) resized.set(entry.target, entry.contentRect);
            if (resizeFrame) return;
            resizeFrame = requestAnimationFrame(() => {
                resizeFrame = 0;
                const batch = [...resized];
                resized.clear();
                for (const [target, rect] of batch) watched.get(target)?.(rect);
            });
        });
        const watch = (element, handler) => {
            watched.set(element, handler);
            sizes.observe(element);
        };

        function ansiInto(parent, text, style) {
            const parsed = model.ansi(text, style);
            for (const segment of parsed.segments) {
                const classes = model.classesOf(segment.style);
                parent.append(classes ? h('span', { class: classes, text: segment.text }) : document.createTextNode(segment.text));
            }
            return parsed.style;
        }

        function copyButton(value) {
            const button = h('button', { type: 'button', class: 'kg-btn is-quiet is-icon is-small kg-output-copy', title: t('copy_output'), 'aria-label': t('copy_output') }, kit.icon('copy'));
            button.addEventListener('click', () => kit.copy(value(), button));
            return button;
        }

        // A block that is cut at 24 lines or 400 px until "Show all" opens it.
        function fold(content, { follow = false, lines = () => 0 } = {}) {
            const scroller = h('div', { class: 'kg-fold' }, content);
            const toggle = h('button', { type: 'button', class: 'kg-fold-toggle', hidden: true, 'aria-expanded': 'false' });
            let open = false;
            let stick = follow;
            let natural = 0;
            const sync = () => {
                const long = natural > FOLD_PIXELS || lines() > FOLD_LINES;
                toggle.hidden = !long;
                scroller.classList.toggle('is-folded', long && !open);
                toggle.textContent = open ? t('nb_show_less') : lines() > FOLD_LINES ? t('nb_show_all_lines', kit.number(lines())) : t('nb_show_all');
                toggle.setAttribute('aria-expanded', String(open));
                if (stick && long && !open) scroller.scrollTop = scroller.scrollHeight;
            };
            toggle.addEventListener('click', () => {
                open = !open;
                scroller.classList.toggle('is-open', open);
                sync();
            });
            // A reader who scrolls up keeps the place; back at the end the newest line is followed again.
            if (follow) scroller.addEventListener('scroll', () => { stick = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 8; }, { passive: true });
            watch(content, rect => {
                natural = rect.height;
                sync();
            });
            return { nodes: [scroller, toggle], sync, stop: () => sizes.unobserve(content) };
        }

        // Text of a stream or a plain display. Finished lines are appended once; only the last line is redrawn.
        function textBlock(read, { follow }) {
            const pre = h('pre', { class: 'kg-text' });
            const tail = h('span', { class: 'kg-tail' });
            pre.append(tail);
            let shown = null;
            let done = '';
            let style = {};
            let chunk = null;
            let chunkLines = 0;
            let count = 0;
            const folding = fold(pre, { follow, lines: () => count });
            function commit(text) {
                if (!chunk || chunkLines >= CHUNK_LINES) {
                    chunk = h('span', { class: 'kg-chunk' });
                    chunkLines = 0;
                    pre.insertBefore(chunk, tail);
                }
                style = ansiInto(chunk, text, style);
                const added = text.split('\n').length - 1;
                chunkLines += added;
                // Only a full block may be skipped by the layout: its placeholder size is then close to true.
                if (chunkLines >= CHUNK_LINES) chunk.classList.add('is-full');
                done += text;
            }
            function update() {
                const text = read();
                if (text === shown) return true;
                if (!text.startsWith(done)) return false;
                const rest = text.slice(done.length);
                const cut = rest.lastIndexOf('\n') + 1;
                if (cut) {
                    // A long first batch is split so that unseen blocks can be skipped by the layout.
                    const lines = rest.slice(0, cut).split(/(?<=\n)/);
                    for (let at = 0; at < lines.length; at += CHUNK_LINES) commit(lines.slice(at, at + CHUNK_LINES).join(''));
                }
                tail.replaceChildren();
                ansiInto(tail, rest.slice(cut), style);
                shown = text;
                count = done.split('\n').length - 1 + (rest.length > cut ? 1 : 0);
                folding.sync();
                return true;
            }
            update();
            return { nodes: folding.nodes, update, stop: folding.stop };
        }

        function streamEntry(out) {
            const error = out.name === 'stderr';
            // A stored progress bar still holds its carriage returns; they are applied for the display only.
            const text = () => model.applyControls(model.textOf(out.text));
            const block = textBlock(text, { follow: true });
            const box = h('div', { class: 'kg-output is-stream' + (error ? ' is-stderr' : '') },
                error ? h('span', { class: 'kg-output-label', text: t('stderr') }) : null,
                block.nodes,
                copyButton(() => model.stripAnsi(text())));
            return { box, update: block.update, stop: block.stop };
        }

        function textEntry(out, data) {
            const plain = data['text/plain'];
            const value = () => model.applyControls(model.textOf(plain));
            const block = textBlock(value, { follow: false });
            const box = h('div', { class: 'kg-output is-text' }, block.nodes, copyButton(() => model.stripAnsi(value())));
            return { box, update: () => out.data === data, stop: block.stop };
        }

        function errorEntry(out) {
            const parts = model.errorParts(out);
            const head = h('p', { class: 'kg-error-head' }, h('strong', { text: parts.name || t('error') }), parts.value ? h('span', { text: ': ' + parts.value }) : null);
            const box = h('div', { class: 'kg-output is-error' }, head);
            if (parts.traceback) {
                const pre = h('pre', { class: 'kg-text kg-trace' });
                ansiInto(pre, parts.traceback, {});
                box.append(parts.lines > TRACE_LINES
                    ? h('details', { class: 'kg-trace-fold' }, h('summary', { text: t('nb_traceback_lines', kit.number(parts.lines)) }), pre)
                    : pre);
            }
            box.append(copyButton(() => model.stripAnsi(parts.traceback || parts.name + ': ' + parts.value)));
            return { box, update: () => true };
        }

        function imageEntry(out, data, mime, payload) {
            const source = 'data:' + mime + ';base64,' + payload.replace(/\s/g, '');
            const image = h('img', { alt: t('cell_output'), src: source });
            const open = h('button', { type: 'button', class: 'kg-image', title: t('nb_enlarge_image'), 'aria-label': t('nb_enlarge_image') }, image);
            open.addEventListener('click', () => kit.dialog({ title: t('nb_output_image'), wide: true, body: h('img', { class: 'kg-image-large', alt: t('cell_output'), src: source }) }));
            return { box: h('div', { class: 'kg-output is-image' }, open), update: () => out.data === data };
        }

        function tableEntry(out, data, table) {
            const element = h('table', { class: 'kg-df' });
            if (table.caption) element.append(h('caption', { text: table.caption }));
            for (const [part, tag] of [['head', 'thead'], ['body', 'tbody']]) {
                if (!table[part].length) continue;
                element.append(h(tag, null, table[part].map(cells => h('tr', null, cells.map(cell => h(cell.header ? 'th' : 'td', {
                    class: cell.numeric ? 'is-number' : null,
                    colspan: cell.colspan > 1 ? cell.colspan : null,
                    rowspan: cell.rowspan > 1 ? cell.rowspan : null,
                    text: cell.text
                }))))));
            }
            const folding = fold(element);
            const box = h('div', { class: 'kg-output is-table' },
                folding.nodes,
                table.note ? h('p', { class: 'kg-df-note', text: table.note }) : null,
                copyButton(() => model.tableText(table)));
            return { box, update: () => out.data === data, stop: folding.stop };
        }

        // Styles of the frame, taken from the theme around it. The frame cannot read the page.
        function frameStyle(element) {
            const computed = getComputedStyle(element);
            const scheme = computed.getPropertyValue('--nb-scheme').trim() || 'dark';
            const line = computed.getPropertyValue('--nb-line').trim() || 'rgba(128,128,128,.35)';
            const mono = computed.getPropertyValue('--nb-mono').trim() || 'monospace';
            const css = 'html,body{margin:0;padding:0;background:transparent;overflow:auto}' +
                '.kg-doc{display:flow-root;font:13.5px/1.55 system-ui,sans-serif;color:' + computed.color + ';overflow-wrap:break-word}' +
                '.kg-doc table{border-collapse:collapse;font-variant-numeric:tabular-nums}' +
                '.kg-doc td,.kg-doc th{border:1px solid ' + line + ';padding:5px 10px;text-align:left}' +
                '.kg-doc pre,.kg-doc code{font-family:' + mono + ';white-space:pre-wrap}' +
                '.kg-doc p{margin:0 0 8px}.kg-doc h1,.kg-doc h2,.kg-doc h3{margin:4px 0 8px;line-height:1.25}';
            return { scheme: /^(light|dark)$/.test(scheme) ? scheme : 'dark', css };
        }

        function frameEntry(out, data, raw) {
            const cleaned = window.DOMPurify.sanitize(raw, { ALLOWED_TAGS: HTML_TAGS, ALLOWED_ATTR: HTML_ATTRS });
            const frame = h('iframe', { class: 'kg-html-output', sandbox: '', title: t('cell_output') });
            const toggle = h('button', { type: 'button', class: 'kg-fold-toggle', hidden: true, 'aria-expanded': 'false' });
            const box = h('div', { class: 'kg-output is-html' }, frame, toggle, copyButton(() => raw));
            let open = false;
            let natural = 0;
            let width = 0;
            let style = null;
            function size() {
                const long = natural > FOLD_PIXELS;
                frame.style.height = (long && !open ? FOLD_PIXELS : natural) + 'px';
                toggle.hidden = !long;
                toggle.textContent = open ? t('nb_show_less') : t('nb_show_all');
                toggle.setAttribute('aria-expanded', String(open));
            }
            // The frame has no access to its own height, so the same clean markup is measured in a shadow tree.
            function measure() {
                if (!width || !style) return;
                const probe = h('div', { class: 'kg-measure', 'aria-hidden': 'true' });
                probe.style.width = width + 'px';
                const shadow = probe.attachShadow({ mode: 'open' });
                shadow.innerHTML = '<style>' + style.css + '</style><div class="kg-doc">' + cleaned + '</div>';
                box.append(probe);
                natural = Math.ceil(shadow.querySelector('.kg-doc').getBoundingClientRect().height) + 2;
                probe.remove();
                size();
            }
            function paint() {
                if (!box.isConnected) return;
                style = frameStyle(box);
                frame.style.colorScheme = style.scheme;
                frame.srcdoc = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">' +
                    '<meta name="color-scheme" content="' + style.scheme + '"><style>' + style.css + '</style><div class="kg-doc">' + cleaned + '</div>';
                measure();
            }
            toggle.addEventListener('click', () => {
                open = !open;
                size();
            });
            watch(box, rect => {
                const next = Math.floor(rect.width) - 28;
                if (next === width || next <= 0) return;
                width = next;
                if (style) measure();
                else paint();
            });
            return { box, update: () => out.data === data, stop: () => sizes.unobserve(box), retheme: paint };
        }

        function dataEntry(out) {
            const data = out.data || {};
            for (const mime of ['image/png', 'image/jpeg']) {
                const payload = data[mime] === undefined ? '' : model.textOf(data[mime]);
                if (payload && payload.length < IMAGE_LIMIT && /^[A-Za-z0-9+/=\s]+$/.test(payload)) return imageEntry(out, data, mime, payload);
            }
            if (data['text/html']) {
                const html = model.textOf(data['text/html']);
                const table = model.tableModel(html);
                if (table) return tableEntry(out, data, table);
                if (window.DOMPurify) return frameEntry(out, data, html);
            }
            if (data['text/plain'] !== undefined) return textEntry(out, data);
            return { box: h('div', { class: 'kg-output is-inert' }, h('p', { text: t('inert_output') })), update: () => out.data === data };
        }

        function entryFor(out) {
            const entry = out.output_type === 'stream' ? streamEntry(out) : out.output_type === 'error' ? errorEntry(out) : dataEntry(out);
            entry.out = out;
            return entry;
        }

        function mount(container) {
            let entries = [];
            const drop = entry => {
                entry.stop?.();
                entry.box.remove();
            };
            const view = {
                sync(cell) {
                    const outputs = cell.outputs || [];
                    outputs.forEach((out, index) => {
                        const current = entries[index];
                        if (current && current.out === out && current.update()) return;
                        const next = entryFor(out);
                        if (current) {
                            current.stop?.();
                            current.box.replaceWith(next.box);
                        } else {
                            container.append(next.box);
                        }
                        entries[index] = next;
                    });
                    entries.splice(outputs.length).forEach(drop);
                },
                retheme() {
                    entries.forEach(entry => entry.retheme?.());
                },
                dispose() {
                    entries.splice(0).forEach(drop);
                    views.delete(view);
                }
            };
            views.add(view);
            return view;
        }

        return {
            mount,
            retheme: () => views.forEach(view => view.retheme()),
            dispose() {
                views.forEach(view => view.dispose());
                sizes.disconnect();
                cancelAnimationFrame(resizeFrame);
                resized.clear();
            }
        };
    }

    window.KaggleNotebookOutput = { create };
})();
