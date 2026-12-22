// KaggleKit controls: buttons, local states, toast, dialogs, menus, tabs, markdown, covers, gauges, clipboard.
(function () {
    'use strict';

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const PROSE_TAGS = ['a', 'b', 'blockquote', 'br', 'caption', 'code', 'dd', 'del', 'div', 'dl', 'dt', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'kbd', 'li', 'mark', 'ol', 'p', 'pre', 's', 'span', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'u', 'ul'];
    const PROSE_ATTRS = ['align', 'alt', 'colspan', 'href', 'rowspan', 'src', 'start', 'title'];
    const MARKDOWN_LIMIT = 200000;
    const CODE_LIMIT = 100000;
    // Width of the fade at the end of a strip that goes on (see .kg-app .has-after).
    const STRIP_FADE = 30;
    const CODE_TOKENS = /(#[^\n]*)|([rbfuRBFU]{0,2}(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?))|\b(and|as|assert|async|await|break|class|continue|def|del|elif|else|except|False|finally|for|from|global|if|import|in|is|lambda|None|nonlocal|not|or|pass|raise|return|True|try|while|with|yield)\b|\b(\d[\d_.]*)\b|([A-Za-z_]\w*)(?=\s*\()/g;
    const CODE_CLASSES = ['kg-tk-comment', 'kg-tk-string', 'kg-tk-keyword', 'kg-tk-number', 'kg-tk-call'];
    let sequence = 0;
    let markdownParser = null;

    window.KaggleKit.extend(kit => {
        const h = kit.h;
        const nextId = prefix => prefix + '-' + (++sequence);
        const label = options => (options.label !== undefined ? options.label : options.key ? kit.t(options.key) : '');

        // ---- buttons and links ----------------------------------------------------------------------------------------
        kit.block = function (button, reason) {
            button.disabled = !!reason;
            const title = reason || button.kgTitle || '';
            if (title) button.title = title;
            else button.removeAttribute('title');
        };

        // A command that repaints its surroundings ("Load more", "Refresh") removes the button that has the focus.
        // The new copy of the button takes it over, else the element before it, else the page.
        const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex="0"]';
        function keepFocus(button, action) {
            const scope = document.activeElement === button ? button.closest('.kg-view, dialog') : null;
            if (!scope) return () => {};
            const all = [...scope.querySelectorAll(FOCUSABLE)];
            const before = all[all.indexOf(button) - 1];
            return () => {
                if (button.isConnected || !scope.isConnected || document.activeElement !== document.body) return;
                const again = action && scope.querySelector('[data-action="' + action + '"]');
                (again || (before?.isConnected && before) || scope).focus({ preventScroll: true });
            };
        }

        kit.button = function (options = {}) {
            const text = label(options);
            const classes = ['kg-btn'];
            if (options.variant) classes.push('is-' + options.variant);
            if (options.size === 'small') classes.push('is-small');
            if (!text) classes.push('is-icon');
            const button = h('button', { type: options.type || 'button', class: classes.join(' '), data: options.action ? { action: options.action } : null },
                options.icon ? kit.icon(options.icon) : null,
                text ? h('span', { class: 'kg-btn-label', text }) : null);
            button.kgTitle = options.title || '';
            if (!text) button.setAttribute('aria-label', options.title || '');
            kit.block(button, options.reason);
            if (options.onClick) {
                button.addEventListener('click', async event => {
                    event.stopPropagation();
                    if (button.getAttribute('aria-busy') === 'true') return;
                    const refocus = keepFocus(button, options.action);
                    let result;
                    try {
                        result = options.onClick(event);
                        if (result && typeof result.then === 'function') {
                            button.setAttribute('aria-busy', 'true');
                            await result;
                        }
                    } catch (error) {
                        kit.fail(error, button);
                    } finally {
                        button.removeAttribute('aria-busy');
                        refocus();
                    }
                });
            }
            return button;
        };

        kit.link = function (options = {}) {
            const text = label(options);
            const classes = options.variant ? 'kg-btn is-' + options.variant : 'kg-link';
            const link = h('a', { class: classes + (text ? '' : ' is-icon'), href: options.href, target: '_blank', rel: 'noopener noreferrer', title: options.title, data: options.action ? { action: options.action } : null },
                options.icon ? kit.icon(options.icon) : null,
                text ? h('span', { class: 'kg-btn-label', text }) : null);
            if (!text) link.setAttribute('aria-label', options.title || '');
            return link;
        };

        // ---- states inside a section ----------------------------------------------------------------------------------
        kit.empty = function ({ icon, title, text, action } = {}) {
            const node = action && !(action instanceof Node) ? kit.button(action) : action;
            return h('div', { class: 'kg-empty' },
                icon ? h('span', { class: 'kg-empty-icon' }, kit.icon(icon)) : null,
                title ? h('h3', { class: 'kg-empty-title', text: title }) : null,
                text ? h('p', { class: 'kg-empty-text', text }) : null,
                node ? h('div', { class: 'kg-empty-action' }, node) : null);
        };

        kit.failure = function (error, retry) {
            const box = kit.empty({
                icon: 'warn',
                title: kit.t('load_failed'),
                text: error && error.message ? error.message : '',
                action: retry ? { key: 'retry', icon: 'refresh', action: 'retry', onClick: () => retry() } : null
            });
            box.classList.add('is-failure');
            box.setAttribute('role', 'alert');
            return box;
        };

        kit.skeleton = function (kind, count = 1) {
            const line = width => h('i', { class: 'kg-bone', vars: { '--w': width } });
            const shapes = {
                card: () => h('div', { class: 'kg-skel-card' }, h('i', { class: 'kg-bone kg-skel-cover' }), h('div', { class: 'kg-skel-body' }, line('72%'), line('38%'), line('92%'), line('56%'))),
                row: () => h('div', { class: 'kg-skel-row' }, h('i', { class: 'kg-bone kg-skel-tile' }), h('div', { class: 'kg-skel-body' }, line('64%'), line('40%'))),
                text: () => line(['94%', '88%', '96%', '61%'][sequence++ % 4]),
                gauge: () => h('div', { class: 'kg-skel-gauge' }, h('i', { class: 'kg-bone kg-skel-ring' }), line('70%'), line('46%'))
            };
            const shape = shapes[kind] || shapes.text;
            return h('div', { class: 'kg-skeleton is-' + kind, 'aria-hidden': 'true' }, Array.from({ length: count }, shape));
        };

        // ---- toast and failures ----------------------------------------------------------------------------------------
        const toaster = h('div', { class: 'kg-toaster' });
        kit.root.append(toaster);
        let toastTimer = null;
        let toastElement = null;
        function dismissToast() {
            clearTimeout(toastTimer);
            if (toastElement) toastElement.remove();
            toastElement = null;
        }
        kit.onDispose(dismissToast);

        kit.toast = function (text, { tone = 'info', action, sticky } = {}) {
            if (kit.disposed) return { dismiss() {} };
            dismissToast();
            const stays = sticky || tone === 'bad';
            const element = h('div', { class: 'kg-toast', data: { tone }, role: tone === 'bad' ? 'alert' : 'status' },
                kit.icon(tone === 'ok' ? 'check' : tone === 'info' ? 'info' : 'warn'),
                h('span', { class: 'kg-toast-text', text }),
                action ? kit.button({ label: action.label, variant: 'quiet', size: 'small', action: 'toast_action', onClick: () => { dismissToast(); return action.run(); } }) : null,
                kit.button({ icon: 'close', title: kit.t('close'), variant: 'quiet', size: 'small', action: 'toast_close', onClick: dismissToast }));
            toastElement = element;
            toaster.append(element);
            const arm = () => { if (!stays && toastElement === element) toastTimer = setTimeout(dismissToast, action ? 8000 : 4500); };
            element.addEventListener('pointerenter', () => clearTimeout(toastTimer));
            element.addEventListener('pointerleave', arm);
            element.addEventListener('focusin', () => clearTimeout(toastTimer));
            element.addEventListener('focusout', arm);
            arm();
            return { dismiss: () => { if (toastElement === element) dismissToast(); } };
        };

        kit.fail = function (error, source) {
            if (kit.disposed || !error || error.name === 'AbortError') return;
            const dialog = (source && source.closest && source.closest('dialog.kg-dialog')) || kit.root.querySelector('dialog.kg-dialog[open]');
            const inline = dialog && dialog.querySelector('.kg-dialog-error');
            const message = error.message || String(error);
            if (inline) {
                inline.textContent = message;
                return;
            }
            kit.toast(message, { tone: 'bad' });
        };

        // ---- dialogs -------------------------------------------------------------------------------------------------
        const openDialogs = new Set();
        kit.onDispose(() => openDialogs.forEach(close => close(null)));

        kit.dialog = function ({ title, body, submit, cancelKey, wide } = {}) {
            return new Promise(resolve => {
                const opener = document.activeElement;
                const headingId = nextId('kg-dialog-title');
                const error = h('p', { class: 'kg-dialog-error', role: 'alert' });
                const content = h('div', { class: 'kg-dialog-body' }, body);
                const cancel = kit.button({ key: cancelKey || (submit ? 'cancel' : 'close'), action: 'dialog_cancel', onClick: () => finish(null) });
                const confirm = submit ? kit.button({ key: submit.key, label: submit.label, variant: submit.variant || 'primary', action: submit.action || 'dialog_submit', type: 'submit', icon: submit.icon, reason: submit.reason }) : null;
                const form = h('form', { novalidate: true },
                    h('header', { class: 'kg-dialog-head' }, h('h2', { id: headingId, text: title })),
                    content,
                    error,
                    h('footer', { class: 'kg-dialog-foot' }, cancel, confirm));
                const dialog = h('dialog', { class: 'kg-dialog' + (wide ? ' is-wide' : ''), 'aria-labelledby': headingId }, form);
                // The dialog sits over the app window, not over the middle of the screen. Of a window that reaches
                // past the edge only the visible part counts, else its buttons could end up out of reach.
                const visible = (from, to, screen, least) => {
                    const start = Math.max(0, from), size = Math.min(screen, to) - start;
                    return size >= Math.min(least, to - from) ? [start, size] : [0, screen];
                };
                const place = () => {
                    const box = kit.root.getBoundingClientRect();
                    const [x, w] = visible(box.left, box.right, window.innerWidth, 340);
                    const [y, height] = visible(box.top, box.bottom, window.innerHeight, 420);
                    for (const [name, value] of Object.entries({ x, y, w, h: height })) dialog.style.setProperty('--kg-win-' + name, Math.round(value) + 'px');
                    dialog.classList.toggle('is-sheet', w < 560);
                };
                let done = false;
                function finish(value) {
                    if (done) return;
                    done = true;
                    openDialogs.delete(finish);
                    window.removeEventListener('resize', place);
                    dialog.close();
                    dialog.remove();
                    if (opener && opener.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
                    resolve(value);
                }
                form.addEventListener('submit', async event => {
                    event.preventDefault();
                    if (!submit || confirm.disabled || confirm.getAttribute('aria-busy') === 'true') return;
                    error.textContent = '';
                    confirm.setAttribute('aria-busy', 'true');
                    try {
                        const value = await submit.run({ dialog, body: content, button: confirm });
                        finish(value);
                    } catch (failure) {
                        // Some failures are already told: by the dialog's own content (quiet) or at the field itself.
                        const message = failure.message || String(failure);
                        const told = failure.quiet || [...content.querySelectorAll('.kg-field-error')].some(entry => entry.textContent === message);
                        if (!done && !told) error.textContent = message;
                    } finally {
                        confirm.removeAttribute('aria-busy');
                    }
                });
                dialog.addEventListener('cancel', event => {
                    event.preventDefault();
                    finish(null);
                });
                // Escape stays inside the dialog: the page behind must not react to it.
                dialog.addEventListener('keydown', event => { if (event.key === 'Escape') event.stopPropagation(); });
                openDialogs.add(finish);
                kit.root.append(dialog);
                place();
                window.addEventListener('resize', place);
                dialog.showModal();
                const field = content.querySelector('input:not([type=hidden]):not(:disabled), select:not(:disabled), textarea:not(:disabled)');
                (field || (submit && submit.variant === 'danger' ? cancel : confirm || cancel)).focus();
            });
        };

        kit.confirm = async function ({ title, text, detail, key, danger }) {
            const result = await kit.dialog({
                title,
                body: [h('p', { text }), detail ? h('p', { class: 'kg-dialog-detail', text: detail }) : null],
                submit: { key, variant: danger ? 'danger' : 'primary', run: () => true }
            });
            return result === true;
        };

        kit.field = function ({ label: caption, control, hint, required, error } = {}) {
            const input = control.matches('input, select, textarea') ? control : control.querySelector('input, select, textarea') || control;
            if (!input.id) input.id = nextId('kg-field');
            if (required) {
                input.required = true;
                input.setAttribute('aria-required', 'true');
            }
            const hintElement = hint ? h('small', { class: 'kg-field-hint', id: input.id + '-hint', text: hint }) : null;
            const errorElement = h('small', { class: 'kg-field-error', id: input.id + '-error', role: 'alert' });
            const field = h('div', { class: 'kg-field' },
                h('label', { for: input.id }, caption, required ? h('span', { class: 'kg-required', 'aria-hidden': 'true', text: ' *' }) : null),
                control, hintElement, errorElement);
            field.setError = message => {
                errorElement.textContent = message || '';
                input.setAttribute('aria-invalid', message ? 'true' : 'false');
                const described = [hintElement && hintElement.id, message ? errorElement.id : null].filter(Boolean).join(' ');
                if (described) input.setAttribute('aria-describedby', described);
                else input.removeAttribute('aria-describedby');
            };
            field.setError(error);
            input.addEventListener('input', () => { if (errorElement.textContent) field.setError(''); });
            return field;
        };

        // ---- menu ---------------------------------------------------------------------------------------------------
        let openMenu = null;
        kit.onDispose(() => openMenu && openMenu.close(false));

        kit.menu = function (anchor, items) {
            const again = openMenu && openMenu.anchor === anchor;
            if (openMenu) openMenu.close(false);
            if (again) return { close() {} };
            const menu = h('div', { class: 'kg-menu', role: 'menu' });
            const close = focus => {
                if (openMenu !== handle) return;
                openMenu = null;
                document.removeEventListener('pointerdown', outside, true);
                menu.remove();
                anchor.setAttribute('aria-expanded', 'false');
                if (focus && anchor.isConnected) anchor.focus({ preventScroll: true });
            };
            const handle = { anchor, close };
            const outside = event => { if (!menu.contains(event.target) && !anchor.contains(event.target)) close(false); };
            for (const item of items.filter(Boolean)) {
                const content = [
                    item.icon ? kit.icon(item.icon) : null,
                    h('span', { class: 'kg-menu-text' }, label(item), item.reason ? h('small', { text: item.reason }) : null)
                ];
                const common = { class: 'kg-menu-item' + (item.danger ? ' is-danger' : ''), role: 'menuitem', tabindex: '-1', data: item.action ? { action: item.action } : null };
                const entry = item.href && !item.reason
                    ? h('a', { ...common, href: item.href, target: '_blank', rel: 'noopener noreferrer' }, content)
                    : h('button', { ...common, type: 'button', 'aria-disabled': item.reason ? 'true' : null }, content);
                entry.addEventListener('click', event => {
                    event.stopPropagation();
                    if (item.reason) return;
                    close(true);
                    if (item.run) Promise.resolve().then(item.run).catch(error => kit.fail(error, anchor));
                });
                menu.append(entry);
            }
            menu.addEventListener('keydown', event => {
                const entries = [...menu.querySelectorAll('[role=menuitem]')];
                const index = entries.indexOf(document.activeElement);
                const moves = { ArrowDown: (index + 1) % entries.length, ArrowUp: (index - 1 + entries.length) % entries.length, Home: 0, End: entries.length - 1 };
                if (event.key in moves) {
                    event.preventDefault();
                    entries[moves[event.key]].focus();
                } else if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    close(true);
                } else if (event.key === 'Tab') {
                    close(true);
                }
            });
            menu.addEventListener('focusout', event => { if (event.relatedTarget && !menu.contains(event.relatedTarget)) close(false); });
            openMenu = handle;
            (anchor.closest('dialog') || kit.root).append(menu);
            anchor.setAttribute('aria-haspopup', 'menu');
            anchor.setAttribute('aria-expanded', 'true');
            const frame = menu.offsetParent ? menu.offsetParent.getBoundingClientRect() : kit.root.getBoundingClientRect();
            const box = anchor.getBoundingClientRect();
            const below = box.bottom - frame.top + 4;
            const above = box.top - frame.top - menu.offsetHeight - 4;
            menu.style.top = Math.max(6, below + menu.offsetHeight > frame.height - 6 ? above : below) + 'px';
            menu.style.left = Math.max(6, Math.min(box.right - frame.left - menu.offsetWidth, frame.width - menu.offsetWidth - 6)) + 'px';
            document.addEventListener('pointerdown', outside, true);
            const first = menu.querySelector('[role=menuitem]');
            if (first) first.focus();
            return handle;
        };

        // ---- strips and tabs ----------------------------------------------------------------------------------------
        // A row wider than its window fades out where it goes on, and keeps the chosen entry in sight.
        // Returns the function that brings the chosen entry into view.
        kit.strip = function (row, chosen) {
            const rest = () => row.scrollWidth - row.clientWidth - row.scrollLeft;
            const edges = () => {
                row.classList.toggle('has-before', row.scrollLeft > 1);
                row.classList.toggle('has-after', rest() > 1);
            };
            const reveal = () => {
                const entry = row.querySelector(chosen);
                if (entry && row.scrollWidth > row.clientWidth) {
                    const box = row.getBoundingClientRect();
                    const own = entry.getBoundingClientRect();
                    const before = own.left < box.left + (row.scrollLeft > 1 ? STRIP_FADE : 0);
                    const after = own.right > box.right - (rest() > 1 ? STRIP_FADE : 0);
                    if (before || after) row.scrollLeft += own.left - box.left - (box.width - own.width) / 2;
                }
                edges();
            };
            row.addEventListener('scroll', edges, { passive: true });
            new ResizeObserver(reveal).observe(row);
            return reveal;
        };

        kit.tabs = function (items, active, onSelect) {
            const list = h('div', { class: 'kg-tabs', role: 'tablist' });
            const buttons = items.map(item => h('button', { type: 'button', role: 'tab', data: { tab: item.id }, id: nextId('kg-tab'), 'aria-controls': item.panel },
                label(item),
                item.count === undefined ? null : h('span', { class: 'kg-tab-count', text: kit.count(item.count) })));
            const reveal = kit.strip(list, '[aria-selected="true"]');
            list.select = id => {
                for (const button of buttons) {
                    const selected = button.dataset.tab === id;
                    button.setAttribute('aria-selected', String(selected));
                    button.tabIndex = selected ? 0 : -1;
                }
            };
            const choose = button => {
                list.select(button.dataset.tab);
                reveal();
                if (onSelect) onSelect(button.dataset.tab);
            };
            for (const button of buttons) button.addEventListener('click', () => choose(button));
            list.addEventListener('keydown', event => {
                const index = buttons.indexOf(document.activeElement);
                if (index < 0) return;
                const moves = { ArrowRight: (index + 1) % buttons.length, ArrowLeft: (index - 1 + buttons.length) % buttons.length, Home: 0, End: buttons.length - 1 };
                if (!(event.key in moves)) return;
                event.preventDefault();
                buttons[moves[event.key]].focus();
                choose(buttons[moves[event.key]]);
            });
            list.append(...buttons);
            list.select(items.some(item => item.id === active) ? active : items[0] && items[0].id);
            return list;
        };

        // ---- code -------------------------------------------------------------------------------------------------------
        // Source to read, in the colours of the editor: text and spans, never markup. Only Python is coloured.
        kit.code = function (source, language = 'python') {
            const text = String(source || '');
            if (!/^python/i.test(language) || text.length > CODE_LIMIT) return [text];
            const nodes = [];
            let last = 0;
            for (const match of text.matchAll(CODE_TOKENS)) {
                const group = match.slice(1).findIndex(value => value !== undefined);
                nodes.push(text.slice(last, match.index), h('span', { class: CODE_CLASSES[group], text: match[0] }));
                last = match.index + match[0].length;
            }
            nodes.push(text.slice(last));
            return nodes;
        };

        // ---- markdown ----------------------------------------------------------------------------------------------
        function address(value, base) {
            if (!value || value.startsWith('#')) return '';
            try {
                const url = base ? new URL(value, base) : new URL(value);
                return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
            } catch (_) {
                return '';
            }
        }

        kit.markdown = function (source, { html, base } = {}) {
            const element = h('div', { class: 'kg-prose' });
            const text = String(source || '').slice(0, MARKDOWN_LIMIT);
            if (!window.DOMPurify || (!html && !window.markdownit)) {
                element.textContent = text;
                return element;
            }
            if (!html && !markdownParser) markdownParser = window.markdownit({ html: false, linkify: true });
            // The fragment belongs to DOMPurify's inert document: nothing in it loads before it is rewritten below.
            const fragment = window.DOMPurify.sanitize(html ? text : markdownParser.render(text), { ALLOWED_TAGS: PROSE_TAGS, ALLOWED_ATTR: PROSE_ATTRS, ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, RETURN_DOM_FRAGMENT: true });
            const inert = fragment.ownerDocument;
            for (const image of fragment.querySelectorAll('img')) {
                const target = address(image.getAttribute('src'), base);
                const node = inert.createElement(target && !image.closest('a') ? 'a' : 'span');
                if (node.nodeName === 'A') node.setAttribute('href', target);
                node.textContent = image.getAttribute('alt') || kit.t('image');
                image.replaceWith(node);
            }
            for (const link of fragment.querySelectorAll('a')) {
                const target = address(link.getAttribute('href'), base);
                if (!target) {
                    link.replaceWith(...link.childNodes);
                    continue;
                }
                link.setAttribute('href', target);
                link.setAttribute('target', '_blank');
                link.setAttribute('rel', 'noopener noreferrer');
            }
            for (const table of fragment.querySelectorAll('table')) {
                const scroller = inert.createElement('div');
                scroller.setAttribute('class', 'kg-scroll-x');
                table.replaceWith(scroller);
                scroller.append(table);
            }
            element.append(fragment);
            return element;
        };

        // ---- covers --------------------------------------------------------------------------------------------------
        const covers = new WeakMap();
        function paint(canvas) {
            const art = covers.get(canvas);
            const width = canvas.clientWidth;
            const height = canvas.clientHeight;
            if (!art || !art.visible || !width || !height) return;
            const size = width + 'x' + height + '@' + (window.devicePixelRatio || 1);
            if (size === art.size) return;
            art.size = size;
            window.KaggleCovers.paint(canvas, art.kind, art.seed, art.at);
        }
        const seen = new IntersectionObserver(entries => {
            for (const entry of entries) {
                const art = covers.get(entry.target);
                if (!art) continue;
                art.visible = entry.isIntersecting;
                paint(entry.target);
            }
        });
        const sized = new ResizeObserver(entries => entries.forEach(entry => paint(entry.target)));
        kit.onDispose(() => {
            seen.disconnect();
            sized.disconnect();
        });

        kit.cover = function (kind, seed, { at, class: extra } = {}) {
            const canvas = h('canvas', { class: 'kg-art' + (extra ? ' ' + extra : ''), 'aria-hidden': 'true' });
            covers.set(canvas, { kind, seed: String(seed), at: at || null, visible: false, size: '' });
            seen.observe(canvas);
            sized.observe(canvas);
            return canvas;
        };

        // ---- gauge ---------------------------------------------------------------------------------------------------
        function shape(tag, attributes) {
            const element = document.createElementNS(SVG_NS, tag);
            for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
            return element;
        }

        kit.ring = function ({ value, tone, label: text, size }) {
            const length = 2 * Math.PI * 28;
            const share = Math.max(0, Math.min(1, Number(value) || 0));
            const color = { ok: 'var(--kg-ok)', info: 'var(--kg-info)', warn: 'var(--kg-warn)', bad: 'var(--kg-bad)' }[tone] || tone || 'var(--kg-info)';
            const svg = shape('svg', { class: 'kg-ring', viewBox: '0 0 74 74', width: size || 74, height: size || 74, 'aria-hidden': 'true', focusable: 'false' });
            svg.append(shape('circle', { cx: 37, cy: 37, r: 28, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '.16', 'stroke-width': 7 }));
            if (share > 0) svg.append(shape('circle', { cx: 37, cy: 37, r: 28, fill: 'none', stroke: color, 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-dasharray': length * share + ' ' + length, transform: 'rotate(-90 37 37)' }));
            const caption = shape('text', { x: 37, y: 42, 'text-anchor': 'middle', fill: 'currentColor', 'font-size': '15.5', 'font-weight': '680' });
            caption.textContent = text === undefined ? '' : text;
            svg.append(caption);
            return svg;
        };

        // ---- clipboard -----------------------------------------------------------------------------------------------
        async function writeClipboard(value) {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                try {
                    await navigator.clipboard.writeText(value);
                    return true;
                } catch (_) {}
            }
            const area = h('textarea', { readonly: true, class: 'kg-sr-only' });
            area.value = value;
            const host = kit.root.querySelector('dialog[open]') || kit.root;
            host.append(area);
            area.select();
            let copied = false;
            try { copied = document.execCommand('copy'); } catch (_) {}
            area.remove();
            return copied;
        }

        kit.copy = async function (value, button) {
            const copied = await writeClipboard(String(value));
            if (!copied) {
                kit.toast(kit.t('copy_failed'), { tone: 'bad' });
                return false;
            }
            kit.announce(kit.t('copied'));
            if (!button) {
                kit.toast(kit.t('copied'), { tone: 'ok' });
                return true;
            }
            if (!button.kgCopy) button.kgCopy = { nodes: [...button.childNodes], aria: button.getAttribute('aria-label') };
            clearTimeout(button.kgCopy.timer);
            const iconOnly = button.kgCopy.aria !== null;
            button.replaceChildren(kit.icon('check'), ...(iconOnly ? [] : [h('span', { class: 'kg-btn-label', text: kit.t('copied') })]));
            if (iconOnly) button.setAttribute('aria-label', kit.t('copied'));
            button.dataset.confirmed = 'true';
            button.kgCopy.timer = setTimeout(() => {
                button.replaceChildren(...button.kgCopy.nodes);
                if (iconOnly) button.setAttribute('aria-label', button.kgCopy.aria);
                delete button.dataset.confirmed;
            }, 1600);
            return true;
        };
    });
})();
