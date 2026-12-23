    // Quick Connect console deck helpers: status bar and session timer, device
    // list visibility, phosphor switch, xterm theme resolution, boot and end
    // screens, notices, dialog accessibility, field errors and list keys. Bundled
    // inside the Desktop shell IIFE (shared esc/iconMarkup); renderQuickConnect in
    // quickconnect-launchpad-chat.js owns the session state and calls them. The
    // serial modules do not depend on this file.
    const QuickConnectConsole = (() => {
        const PHOSPHORS = ['auto', 'green', 'amber', 'ice'];
        const PHOSPHOR_STORAGE_KEY = 'aurago.quickConnect.phosphor';
        const LIST_STORAGE_KEY = 'aurago.quickConnect.list';
        const STATES = ['idle', 'connecting', 'connected', 'disconnected', 'error'];
        const ANSI_PALETTE = {
            black: '#0d1117', red: '#ff7b72', green: '#3fb950', yellow: '#d29922',
            blue: '#58a6ff', magenta: '#bc8cff', cyan: '#39c5cf', white: '#c9d1d9',
            brightBlack: '#484f58', brightRed: '#ffa198', brightGreen: '#56d364',
            brightYellow: '#e3b341', brightBlue: '#79c0ff', brightMagenta: '#d2a8ff',
            brightCyan: '#56d4dd', brightWhite: '#f0f6fc'
        };
        const FALLBACK_THEME = {
            background: '#0d1117', foreground: '#c9d1d9', cursor: '#58a6ff',
            cursorAccent: '#0d1117', selectionBackground: 'rgba(88, 166, 255, 0.3)'
        };
        const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
        let memoryPhosphor = 'auto';
        let memoryList = 'shown';
        let dialogSeq = 0;

        // C0 (0x00-0x1F, 0x7F) and C1 (0x80-0x9F) control characters; built from
        // char codes so the source holds no literal control characters.
        const CONTROL_CHARS = new RegExp('[' + String.fromCharCode(0) + '-' + String.fromCharCode(0x1f) + String.fromCharCode(0x7f) + '-' + String.fromCharCode(0x9f) + ']', 'g');

        // Strips control characters from text that Quick Connect itself writes
        // to the SSH terminal (device names, server messages), so it cannot
        // carry escape sequences. The binary terminal stream is not filtered.
        function cleanTerminalText(value) {
            return String(value == null ? '' : value).replace(CONTROL_CHARS, '');
        }

        // Phosphor choice. localStorage may be blocked (sandboxed frames, opaque
        // origins), so the last value is also kept in memory for re-renders.
        function readPhosphor() {
            let value = memoryPhosphor;
            try { value = localStorage.getItem(PHOSPHOR_STORAGE_KEY) || value; } catch (_) {}
            return PHOSPHORS.includes(value) ? value : 'auto';
        }

        function writePhosphor(value) {
            memoryPhosphor = value;
            try { localStorage.setItem(PHOSPHOR_STORAGE_KEY, value); } catch (_) {}
        }

        function nextPhosphor(current) {
            const index = PHOSPHORS.indexOf(current);
            return PHOSPHORS[(index + 1) % PHOSPHORS.length];
        }

        // mm:ss, or hh:mm:ss from one hour on.
        function formatDuration(ms) {
            const total = Math.max(0, Math.floor(Number(ms) / 1000)) || 0;
            const pad = value => String(value).padStart(2, '0');
            const hours = Math.floor(total / 3600);
            const minutes = Math.floor((total % 3600) / 60);
            const seconds = total % 60;
            return hours ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
        }

        function statusBarMarkup(tr, listId) {
            return `<div class="vd-qc-statusbar" data-qc-statusbar data-state="idle">
                <button class="vd-qc-status-btn vd-qc-list-btn" type="button" data-qc-list-toggle aria-expanded="true" aria-controls="${esc(listId)}">${iconMarkup('columns', 'L', 'vd-qc-btn-icon', 13)}<span>${esc(tr('desktop.qc_list_label'))}</span></button>
                <span class="vd-qc-status-state" role="status"><span class="vd-qc-led" aria-hidden="true"></span><span class="vd-qc-status-label" data-qc-status-label>${esc(tr('desktop.qc_status_ready'))}</span></span>
                <span class="vd-qc-status-item" data-qc-status-proto hidden></span>
                <span class="vd-qc-status-item vd-qc-status-target" data-qc-status-target hidden></span>
                <span class="vd-qc-status-item" data-qc-status-time title="${esc(tr('desktop.qc_session_time'))}" aria-hidden="true" hidden></span>
                <span class="vd-qc-status-spacer"></span>
                <span class="vd-qc-status-item" data-qc-status-size title="${esc(tr('desktop.qc_terminal_size'))}" hidden></span>
                <button class="vd-qc-status-btn vd-qc-phosphor-btn" type="button" data-qc-phosphor-toggle>
                    <span class="vd-qc-phosphor-swatch" aria-hidden="true"></span><span data-qc-phosphor-label></span>
                </button>
            </div>`;
        }

        function bootMarkup(tr) {
            const logoPath = '/img/quick-connect-home.webp';
            const logoSrc = window.AuraLazyAssets?.versionedURL(logoPath) || logoPath;
            return `<div class="vd-qc-placeholder vd-qc-boot" data-qc-boot>
                <img class="vd-qc-boot-logo" src="${esc(logoSrc)}" alt="" width="768" height="384" decoding="async" draggable="false">
                <div class="vd-qc-boot-inner">
                    <div class="vd-qc-boot-title">${esc(tr('desktop.app_quick_connect'))}</div>
                    <div class="vd-qc-boot-sub">${['desktop.qc_protocol_ssh', 'desktop.qc_protocol_vnc', 'desktop.qc_protocol_rdp', 'desktop.qc_serial_filter'].map(key => esc(tr(key))).join(' · ')}</div>
                    <div class="vd-qc-boot-rule" aria-hidden="true"></div>
                    <div class="vd-qc-boot-line"><span class="vd-qc-boot-prompt" aria-hidden="true">&gt;</span><span class="vd-qc-placeholder-text">${esc(tr('desktop.qc_select_device'))}</span><span class="vd-qc-cursor" aria-hidden="true"></span></div>
                    <div class="vd-qc-boot-keys">
                        <span><kbd>↑</kbd><kbd>↓</kbd> ${esc(tr('desktop.qc_hint_navigate'))}</span>
                        <span><kbd>Enter</kbd> ${esc(tr('desktop.qc_connect'))}</span>
                        <span><kbd>/</kbd> ${esc(tr('desktop.qc_hint_search'))}</span>
                    </div>
                </div>
            </div>`;
        }

        // The end of a session: translated sentence, dim technical detail and the
        // ways on. Returns the element with its buttons wired.
        function endScreen(tr, { state, text, detail, onReconnect, onEdit }) {
            const holder = document.createElement('div');
            const more = detail ? `<span class="vd-qc-placeholder-detail">${esc(tr('desktop.qc_error_detail').replace('{{detail}}', () => cleanTerminalText(detail)))}</span>` : '';
            const edit = onEdit ? `<button class="vd-qc-btn vd-qc-reconnect-btn" type="button" data-action="edit-device">${iconMarkup('edit', 'E', 'vd-qc-btn-icon', 14)}<span>${esc(tr('desktop.qc_edit'))}</span></button>` : '';
            holder.innerHTML = `<div class="vd-qc-placeholder vd-qc-disconnected" data-state="${state === 'error' ? 'error' : 'disconnected'}">
                <span class="vd-qc-led" aria-hidden="true"></span>
                <div class="vd-qc-end-message" role="status"><span class="vd-qc-placeholder-text">${esc(text)}</span>${more}</div>
                <div class="vd-qc-reconnect-actions">${edit}<button class="vd-qc-btn vd-qc-btn-primary vd-qc-reconnect-btn" type="button" data-action="reconnect">${iconMarkup('refresh', 'R', 'vd-qc-btn-icon', 14)}<span>${esc(tr('desktop.qc_reconnect'))}</span></button></div>
            </div>`;
            const screen = holder.firstElementChild;
            screen.querySelector('[data-action="reconnect"]').addEventListener('click', onReconnect);
            screen.querySelector('[data-action="edit-device"]')?.addEventListener('click', onEdit);
            return screen;
        }

        // One notice at a time. Longer texts stay longer, the pointer holds it
        // and a click closes it.
        function createNotifier(root) {
            let element = null;
            let timer = 0;
            const drop = () => {
                clearTimeout(timer);
                if (element) { element.remove(); element = null; }
            };
            function show(message) {
                drop();
                const notice = element = document.createElement('div');
                notice.className = 'vd-qc-notify';
                notice.setAttribute('role', 'status');
                root.appendChild(notice);
                notice.textContent = String(message || '');
                const wait = Math.min(10000, Math.max(4000, notice.textContent.length * 70));
                const arm = () => { clearTimeout(timer); timer = setTimeout(drop, wait); };
                notice.addEventListener('mouseenter', () => clearTimeout(timer));
                notice.addEventListener('mouseleave', arm);
                notice.addEventListener('click', drop);
                arm();
            }
            return { show, dispose: drop };
        }

        // Which of device list and session is on screen. The stylesheet says with
        // --qc-layout whether they share the window; side by side the choice to
        // hide the list is remembered. The covered session keeps its size.
        function createListView({ root, sidebar, main, button, tr, hasSession, focusSession, onChange }) {
            let stacked = null;
            let listOnTop = true;
            let shown = readList() !== 'hidden';

            const visible = () => stacked ? listOnTop || !hasSession() : shown;

            function apply() {
                const open = visible();
                sidebar.hidden = !open;
                main.inert = !!stacked && open;
                button.disabled = !!stacked && !hasSession();
                button.setAttribute('aria-expanded', open ? 'true' : 'false');
                button.title = tr(open ? 'desktop.qc_list_hide' : 'desktop.qc_list_show');
                onChange();
            }

            function sync() {
                if (!root.clientWidth) return;
                const next = getComputedStyle(root).getPropertyValue('--qc-layout').trim() === 'stacked';
                if (next === stacked) return;
                stacked = next;
                if (stacked) listOnTop = !hasSession() || sidebar.contains(document.activeElement);
                apply();
            }

            function set(open) {
                if (stacked) listOnTop = open;
                else {
                    shown = open;
                    memoryList = open ? 'shown' : 'hidden';
                    try { localStorage.setItem(LIST_STORAGE_KEY, memoryList); } catch (_) {}
                }
                apply();
            }

            function focusList() {
                if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
                const row = sidebar.querySelector('[data-device-id].active, .vd-qc-serial-profile.active [data-serial-profile]')
                    || sidebar.querySelector('[data-device-id], [data-serial-profile]')
                    || sidebar.querySelector('input');
                if (row) row.focus();
            }

            function toggle() {
                const open = !visible();
                set(open);
                if (open) { focusList(); return; }
                focusSession();
                // Without a session the focus must not stay in the hidden list.
                if (sidebar.contains(document.activeElement)) button.focus();
            }

            button.addEventListener('click', toggle);
            const observer = new ResizeObserver(sync);
            observer.observe(root);
            sync();

            return {
                toggle,
                sync,
                refresh: apply,
                // Brings the list up without changing what is remembered.
                open() {
                    if (visible()) return;
                    if (stacked) listOnTop = true;
                    else shown = true;
                    apply();
                },
                // A device or the serial view was opened: a stacked window shows it.
                reveal() {
                    listOnTop = false;
                    apply();
                },
                dispose: () => observer.disconnect(),
                get visible() { return visible(); },
                get stacked() { return !!stacked; }
            };
        }

        function readList() {
            let value = memoryList;
            try { value = localStorage.getItem(LIST_STORAGE_KEY) || value; } catch (_) {}
            return value;
        }

        // Messages below the fields of a dialog: [data-qc-error="name"] belongs to
        // [name="name"]. A message goes when its field changes.
        function createFieldErrors(overlay) {
            const field = name => overlay.querySelector('[name="' + name + '"]');
            const message = name => overlay.querySelector('[data-qc-error="' + name + '"]');
            function clear(name) {
                const node = name && message(name);
                if (!node || node.hidden) return;
                node.hidden = true;
                node.textContent = '';
                field(name).removeAttribute('aria-invalid');
                field(name).removeAttribute('aria-describedby');
            }
            function set(name, text) {
                const node = message(name);
                if (!node) return;
                node.id = node.id || 'vd-qc-field-error-' + (++dialogSeq);
                node.textContent = text;
                node.hidden = false;
                field(name).setAttribute('aria-invalid', 'true');
                field(name).setAttribute('aria-describedby', node.id);
            }
            ['input', 'change'].forEach(type => overlay.addEventListener(type, event => clear(event.target.name)));
            return {
                set,
                clear,
                focusFirst() {
                    const first = overlay.querySelector('[aria-invalid="true"]');
                    if (first) first.focus();
                    return !!first;
                }
            };
        }

        // Status bar controller. set() takes { state, protocol, target }; the timer
        // runs only while the state is "connected".
        function createStatusBar(bar, tr) {
            const part = name => bar.querySelector('[data-qc-status-' + name + ']');
            const label = part('label');
            const proto = part('proto');
            const target = part('target');
            const time = part('time');
            const size = part('size');
            let state = 'idle';
            let timer = null;
            let startedAt = 0;

            function stopTimer() {
                if (timer !== null) { clearInterval(timer); timer = null; }
            }
            function tick() { time.textContent = formatDuration(Date.now() - startedAt); }

            function set(next) {
                const nextState = STATES.includes(next && next.state) ? next.state : 'idle';
                const active = nextState !== 'idle';
                bar.dataset.state = nextState;
                label.textContent = tr('desktop.qc_status_' + (nextState === 'idle' ? 'ready' : nextState));
                proto.textContent = active ? (next.protocol || '') : '';
                proto.hidden = !proto.textContent;
                target.textContent = active ? (next.target || '') : '';
                target.title = target.textContent;
                target.hidden = !target.textContent;
                if (nextState === 'connected') {
                    if (state !== 'connected' || timer === null) {
                        stopTimer();
                        startedAt = Date.now();
                        tick();
                        timer = setInterval(tick, 1000);
                    }
                    time.hidden = false;
                } else {
                    stopTimer();
                    time.hidden = true;
                    time.textContent = '';
                }
                if (!active) setSize();
                state = nextState;
            }

            function setSize(cols, rows) {
                const known = Number(cols) > 0 && Number(rows) > 0;
                size.textContent = known ? `${cols}×${rows}` : '';
                size.hidden = !known;
            }

            return { set, setSize, dispose: stopTimer, get state() { return state; } };
        }

        // Cycles the phosphor switch and keeps the label, aria-label and the
        // data-qc-phosphor attribute on the app root in step.
        function wirePhosphor(root, bar, tr, onChange) {
            const button = bar.querySelector('[data-qc-phosphor-toggle]');
            const labelEl = bar.querySelector('[data-qc-phosphor-label]');
            function apply(id) {
                root.dataset.qcPhosphor = id;
                const name = tr('desktop.qc_phosphor_' + id);
                const text = tr('desktop.qc_phosphor_label').replace('{{name}}', () => name);
                labelEl.textContent = name;
                button.setAttribute('aria-label', text);
                button.title = text;
            }
            apply(readPhosphor());
            button.addEventListener('click', () => {
                const id = nextPhosphor(root.dataset.qcPhosphor);
                writePhosphor(id);
                apply(id);
                if (typeof onChange === 'function') onChange(id);
            });
        }

        // Resolves the --qc-term-* custom properties to concrete colours. A probe
        // element gives the computed colour; a 1x1 canvas turns oklch() and
        // color-mix() results into rgb. Any failure returns the old theme.
        function quickConnectTerminalTheme(root) {
            try {
                const styles = getComputedStyle(root);
                const probe = document.createElement('span');
                probe.style.display = 'none';
                root.appendChild(probe);
                const canvas = document.createElement('canvas');
                canvas.width = 1;
                canvas.height = 1;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                const resolve = (name, fallback) => {
                    if (!styles.getPropertyValue(name).trim() || !ctx) return fallback;
                    probe.style.color = '';
                    probe.style.color = 'var(' + name + ')';
                    const computed = getComputedStyle(probe).color;
                    ctx.clearRect(0, 0, 1, 1);
                    ctx.fillStyle = '#000000';
                    ctx.fillStyle = computed;
                    ctx.fillRect(0, 0, 1, 1);
                    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
                    return a === 255 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Math.round(a / 255 * 100) / 100})`;
                };
                const theme = {
                    background: resolve('--qc-term-bg', FALLBACK_THEME.background),
                    foreground: resolve('--qc-term-fg', FALLBACK_THEME.foreground),
                    cursor: resolve('--qc-term-cursor', FALLBACK_THEME.cursor),
                    selectionBackground: resolve('--qc-term-selection', FALLBACK_THEME.selectionBackground)
                };
                probe.remove();
                theme.cursorAccent = theme.background;
                return theme;
            } catch (_) {
                return { ...FALLBACK_THEME };
            }
        }

        // Dialog accessibility: role, labelled title, focus in, Tab trap and
        // Escape. Returns release(), which puts focus back on the opener; call it
        // before removing the overlay.
        function openDialog(overlay, options) {
            const opts = options || {};
            const dialog = overlay.firstElementChild;
            const title = dialog.querySelector('.vd-qc-modal-title, .vd-qc-confirm-title');
            const opener = document.activeElement;
            dialog.setAttribute('role', 'dialog');
            dialog.setAttribute('aria-modal', 'true');
            if (title) {
                if (!title.id) title.id = 'vd-qc-dialog-title-' + (++dialogSeq);
                dialog.setAttribute('aria-labelledby', title.id);
            }
            const focusable = () => Array.from(dialog.querySelectorAll(FOCUSABLE)).filter(node => node.getClientRects().length > 0);
            overlay.addEventListener('keydown', event => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    if (typeof opts.onCancel === 'function') opts.onCancel();
                    return;
                }
                if (event.key !== 'Tab') return;
                const nodes = focusable();
                if (!nodes.length) { event.preventDefault(); return; }
                const first = nodes[0];
                const last = nodes[nodes.length - 1];
                if (!dialog.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
                else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
            });
            const initial = opts.initialFocus || focusable()[0];
            if (initial) initial.focus();
            return function release() {
                const current = document.activeElement;
                const stranded = !current || current === document.body || overlay.contains(current);
                if (stranded && opener && opener !== document.body && opener.isConnected && typeof opener.focus === 'function') opener.focus();
            };
        }

        // Keyboard model of the sidebar: "/" focuses the search, ArrowDown leaves
        // the search for the first row, rows move with arrows/Home/End, Enter in
        // the search connects the first device and Escape clears the query.
        function wireKeyboard({ root, searchInput, deviceList, serialList, getFilter, revealList }) {
            const visibleRows = () => [
                ...(deviceList.hidden ? [] : deviceList.querySelectorAll('[data-device-id]')),
                ...(serialList.hidden ? [] : serialList.querySelectorAll('[data-serial-profile]'))
            ];
            const firstRow = () => {
                const rows = visibleRows();
                return getFilter() === 'serial' ? rows[0] : rows.find(row => row.matches('[data-device-id]')) || rows[0];
            };
            root.addEventListener('keydown', event => {
                if (event.target.closest && event.target.closest('.vd-qc-modal-overlay')) return;
                if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
                if (event.target.closest && event.target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
                event.preventDefault();
                revealList();
                searchInput.focus();
                searchInput.select();
            });
            searchInput.addEventListener('keydown', event => {
                if (event.key === 'ArrowDown') {
                    const row = firstRow();
                    if (row) { event.preventDefault(); row.focus(); }
                } else if (event.key === 'Enter') {
                    const row = deviceList.hidden ? null : deviceList.querySelector('[data-device-id]');
                    if (row) { event.preventDefault(); row.click(); }
                } else if (event.key === 'Escape' && searchInput.value) {
                    event.preventDefault();
                    event.stopPropagation();
                    searchInput.value = '';
                    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
                }
            });
            const onRowKey = event => {
                if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
                const rows = visibleRows();
                const index = rows.indexOf(event.target.closest('[data-device-id], [data-serial-profile]'));
                if (index < 0) return;
                let next = null;
                if (event.key === 'ArrowDown') next = rows[Math.min(index + 1, rows.length - 1)];
                else if (event.key === 'ArrowUp') next = index === 0 ? searchInput : rows[index - 1];
                else if (event.key === 'Home') next = rows[0];
                else if (event.key === 'End') next = rows[rows.length - 1];
                if (!next) return;
                event.preventDefault();
                next.focus();
            };
            deviceList.addEventListener('keydown', onRowKey);
            serialList.addEventListener('keydown', onRowKey);
        }

        // ArrowLeft/ArrowRight move between the visible tabs.
        function wireTabs(tabs, activate) {
            tabs.addEventListener('keydown', event => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                const nodes = Array.from(tabs.querySelectorAll('[role="tab"]')).filter(node => !node.hidden);
                const index = nodes.indexOf(event.target.closest('[role="tab"]'));
                if (index < 0) return;
                event.preventDefault();
                const next = nodes[(index + (event.key === 'ArrowRight' ? 1 : nodes.length - 1)) % nodes.length];
                next.focus();
                activate(next.dataset.tab);
            });
        }

        return {
            ANSI_PALETTE, PHOSPHORS, cleanTerminalText, readPhosphor, writePhosphor, nextPhosphor, formatDuration,
            statusBarMarkup, bootMarkup, endScreen, createStatusBar, createListView, createNotifier, createFieldErrors,
            wirePhosphor, quickConnectTerminalTheme, openDialog, wireKeyboard, wireTabs
        };
    })();
