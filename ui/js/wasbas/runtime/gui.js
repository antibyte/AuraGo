// Form schema and native widgets shared by the designer, sandbox and standalone player.
// No DOM access during module installation or headless execution.
(function () {
    'use strict';
    const kinds = Object.create(null);
    function control(kind, prefix, w, h, caption, event = 'Click', defaults = {}) {
        kinds[kind] = { kind, prefix, w, h, caption, event, defaults };
    }
    const items = { Items: 'Alpha|Beta|Gamma', Value: '0' };
    const range = { Min: '0', Max: '100', Value: '40', Step: '1' };
    control('Form', 'Form', 560, 352, 'Form1', 'Load');
    control('Label', 'Label', 112, 24, 'Label');
    control('TextBox', 'Text', 144, 26, '', 'Change', { Password: '0', ReadOnly: '0' });
    control('CommandButton', 'Command', 112, 32, 'Command');
    control('CheckBox', 'Check', 120, 24, 'Check', 'Click', { Value: '0' });
    control('OptionButton', 'Option', 120, 24, 'Option', 'Click', { Value: '0', Group: 'Options' });
    control('ComboBox', 'Combo', 144, 26, '', 'Change', items);
    control('ListBox', 'List', 144, 96, '', 'Change', items);
    control('Frame', 'Frame', 208, 128, 'Frame');
    control('PictureBox', 'Picture', 128, 96, '', 'Click', { Picture: '0' });
    control('Image', 'Image', 96, 80, '', 'Click', { Picture: '0' });
    control('HScrollBar', 'HScroll', 144, 22, '', 'Change', range);
    control('VScrollBar', 'VScroll', 22, 128, '', 'Change', range);
    control('Slider', 'Slider', 144, 24, '', 'Change', range);
    control('SpinButton', 'Spin', 88, 26, '', 'Change', range);
    control('ProgressBar', 'Progress', 176, 20, '', 'Click', { Value: '60', Max: '100' });
    control('Timer', 'Timer', 32, 32, '', 'Timer', { Interval: '1000' });
    control('Shape', 'Shape', 72, 64, '', 'Click', { BackColor: '#4386ce', Round: '0' });
    control('Line', 'Line', 144, 8, '', 'Click', { ForeColor: '#555555' });
    control('Canvas2D', 'Canvas', 256, 160, '', 'Paint');
    control('Canvas3D', 'Scene', 256, 160, '', 'Paint');
    control('RichTextBox', 'RichText', 192, 96, '', 'Change', { ReadOnly: '0' });
    control('TreeView', 'Tree', 168, 128, '', 'Change', { Items: 'A/Alpha|A/Beta|B/Gamma', Value: '0' });
    control('ListView', 'ListView', 192, 104, '', 'Change', { Items: 'ID,Name|1,Alpha|2,Beta', Value: '0' });
    control('DataGrid', 'Grid', 224, 120, '', 'Change', { Items: 'ID,Name|1,Alpha|2,Beta', Value: '0' });
    control('TabStrip', 'Tabs', 216, 32, '', 'Change', items);
    control('ToolBar', 'Tools', 216, 32, '', 'Click', items);
    control('MenuBar', 'Menu', 216, 28, '', 'Click', items);
    control('StatusBar', 'Status', 240, 24, 'Ready');
    control('DatePicker', 'Date', 144, 28, '', 'Change', { Value: '2026-01-01' });
    control('TimePicker', 'Time', 112, 28, '', 'Change', { Value: '12:00' });
    control('ColorPicker', 'Color', 72, 28, '', 'Change', { Value: '#126ac0' });
    control('LinkLabel', 'Link', 112, 24, 'Link');
    control('TextArea', 'Memo', 192, 88, '', 'Change', { ReadOnly: '0' });
    control('Chart', 'Chart', 280, 160, '', 'Click', { Series: '20|45|30|65', ChartType: 'Line' });

    // Nonvisual designer components describe generated BASIC helpers. They never
    // acquire resources when a project is opened or previewed.
    const components = {
        DataSource: { group:'Data', prefix:'Data', events:['Loaded','Error'], defaults:{ Source:'[20,45,30,65]', Mode:'JSON', Target:'', GridTarget:'', Database:'', Table:'' } },
        Settings: { group:'Data', prefix:'Settings', events:['Loaded','Saved'], defaults:{ Key:'settings', Default:'{}' } },
        FileTransfer: { group:'Data', prefix:'Files', events:['Imported','Exported','Cancelled','Error'], defaults:{ Format:'JSON' } },
        Dialog: { group:'Interaction', prefix:'Dialog', events:['Accepted','Cancelled'], defaults:{ Mode:'Message', Title:'', Text:'' } },
        HttpClient: { group:'Network', prefix:'Http', events:['Response','Error','Cancelled'], defaults:{ Url:'', Method:'GET', Timeout:'10000' } },
        WebSocket: { group:'Network', prefix:'Socket', events:['Opened','Message','Error','Closed'], defaults:{ Url:'' } },
        AudioPlayer: { group:'Media', prefix:'Audio', events:['Started','Stopped','Error'], defaults:{ Path:'', Volume:'100' } },
        ImageSource: { group:'Media', prefix:'ImageSource', events:['Loaded','Error'], defaults:{ Path:'', Target:'' } },
        Speech: { group:'Media', prefix:'Speech', events:['Finished','Error'], defaults:{ Voice:'', Text:'' } },
        Camera: { group:'Devices', prefix:'Camera', events:['Ready','Frame','Error','Stopped'], defaults:{ Target:'' } },
        Microphone: { group:'Devices', prefix:'Mic', events:['Ready','Recorded','Error','Stopped'], defaults:{} },
        TextAI: { group:'Local AI', prefix:'TextAI', events:['Ready','Completed','Error','Cancelled'], defaults:{ Model:'auto', Tokens:'128', Temperature:'0.6' } },
        Transcription: { group:'Local AI', prefix:'Transcribe', events:['Completed','Error','Cancelled'], defaults:{ Language:'' } },
        ImageDescription: { group:'Local AI', prefix:'Describe', events:['Completed','Error','Cancelled'], defaults:{ Language:'' } },
        Document: { group:'Output', prefix:'Document', events:['Created','Error'], defaults:{ Format:'PDF', Path:'report.pdf' } }
    };

    // These are also the public BASIC values. No program-supplied CSS or class names.
    const themes = Object.freeze(['VB6', 'AuraGoDark', 'AuraGoLight', 'iOS', 'Futuristic', 'GlossyBlack', 'Glass', 'Ubuntu', 'Amiga']);
    function themeName(value) {
        const key = String(value).toLowerCase();
        return themes.find(name => name.toLowerCase() === key);
    }
    function applyTheme(stage, value, frame = stage.querySelector('.wbf-window')) {
        const name = themeName(value) || 'VB6';
        if (stage) stage.dataset.wbfTheme = name;
        frame.dataset.skin = name;
        frame.classList.toggle('wbf-modern', name !== 'VB6');
        return name;
    }
    const types = Object.keys(kinds);
    const identifier = /^[a-z][a-z0-9_]{0,62}$/i;
    const on = v => !/^(?:0|false|off|no|)$/i.test(String(v ?? ''));
    const number = (v, min, max) => Math.min(max, Math.max(min, Math.trunc(Number(v)) || 0));
    const color = v => /^#[0-9a-f]{6}$/i.test(v) ? v : '';
    const px = v => number(v, -4096, 4096) + 'px';
    const canvasKind = kind => kind === 'Canvas2D' || kind === 'Canvas3D';
    function element(tag, text) {
        const node = document.createElement(tag);
        if (text != null) node.textContent = text;
        return node;
    }
    function style(node, p) {
        const s = node.style;
        s.left = px(p.left);
        s.top = px(p.top);
        s.width = px(p.width);
        s.height = px(p.height);
        s.backgroundColor = color(p.backcolor);
        node.toggleAttribute('data-backcolor', !!s.backgroundColor);
        s.color = color(p.forecolor);
        s.fontSize = p.fontsize ? px(number(p.fontsize, 7, 96)) : '';
        s.fontWeight = on(p.bold) ? 'bold' : '';
        s.fontStyle = on(p.italic) ? 'italic' : '';
        s.textAlign = ['left', 'center', 'right'].includes(p.align) ? p.align : '';
        node.title = p.tooltip || '';
    }

    // Property values are text, numbers or enumerated choices, never markup, selectors or URLs.
    function widget(p, design, change, fire) {
        const k = p.kind;
        const check = k === 'CheckBox' || k === 'OptionButton';
        const list = k === 'ListBox' || k === 'ComboBox';
        const group = ['TabStrip', 'ToolBar', 'MenuBar', 'TreeView', 'ListView', 'DataGrid'].includes(k);
        const input = { TextBox:'text', DatePicker:'date', TimePicker:'time', ColorPicker:'color',
            SpinButton:'number', HScrollBar:'range', VScrollBar:'range', Slider:'range' }[k];
        const memo = k === 'TextArea';
        const rich = k === 'RichTextBox';
        const tag = check ? 'label' : input ? 'input' : list ? 'select' : memo ? 'textarea' :
            k === 'CommandButton' || k === 'LinkLabel' ? 'button' : k === 'ProgressBar' ? 'progress' :
            k === 'Frame' ? 'fieldset' : k === 'Chart' ? 'canvas' : 'div';
        const node = element(tag);
        node.className = 'wbf-control wbf-' + k;
        node.dataset.control = p.name;
        const field = check ? element('input') : node;
        if (check) {
            field.type = k === 'OptionButton' ? 'radio' : 'checkbox';
            node.append(field, element('span', p.caption));
        } else if (input) field.type = input;
        if (list && k === 'ListBox') field.size = 3;
        if (rich) {
            node.contentEditable = !design && !on(p.readonly) ? 'true' : 'false';
            node.setAttribute('role', 'textbox');
            node.setAttribute('aria-multiline', 'true');
            // Accept plain text only. Local selection formatting uses browser editing shortcuts.
            node.ondrop = event => event.preventDefault();
            node.onpaste = event => {
                event.preventDefault();
                const selection = document.getSelection();
                if (!selection?.rangeCount || !node.contains(selection.anchorNode)) return;
                const text = event.clipboardData.getData('text/plain').slice(0, 16384);
                const range = selection.getRangeAt(0);
                range.deleteContents();
                range.insertNode(document.createTextNode(text));
                selection.collapseToEnd();
                node.dispatchEvent(new Event('input'));
            };
            node.oninput = () => {
                if (node.innerText.length > 16384) node.textContent = node.innerText.slice(0, 16384);
                change('caption', node.innerText);
            };
        }
        field.setAttribute('aria-label', p.tooltip || p.caption || p.name);
        if (list || group) {
            const values = (p.items || '').split('|', 512);
            const branches = new Map();
            const table = k === 'ListView' || k === 'DataGrid' ? element('table') : null;
            if (table) node.append(table);
            values.forEach((value, i) => {
                if (list) {
                    const option = element('option', value);
                    option.value = String(i);
                    node.append(option);
                    return;
                }
                let parent = table || node;
                if (k === 'TreeView' && value.includes('/')) {
                    const path = value.split('/');
                    value = path.pop();
                    let key = '';
                    for (const part of path.slice(0, 8)) {
                        key += '/' + part;
                        if (!branches.has(key)) {
                            const branch = element('details');
                            branch.open = true;
                            branch.append(element('summary', part));
                            parent.append(branch);
                            branches.set(key, branch);
                        }
                        parent = branches.get(key);
                    }
                }
                const entry = element(table ? 'tr' : 'button');
                if (table) {
                    value.split(',', 32).forEach((cell, index) => {
                        const td = element(i ? 'td' : 'th', cell);
                        if (i && k === 'DataGrid' && !design) {
                            const edit = element('input');
                            edit.value = cell;
                            edit.maxLength = 16384;
                            edit.setAttribute('aria-label', (i + 1) + ', ' + (index + 1));
                            edit.oninput = () => {
                                const cells = values[i].split(',');
                                const room = 16384 - p.items.length + cells[index].length;
                                cells[index] = edit.value.replace(/[|,]/g, ' ').slice(0, room);
                                if (edit.value !== cells[index]) edit.value = cells[index];
                                values[i] = cells.join(',');
                                p.items = values.join('|');
                                p.row = String(i);
                                p.col = String(index);
                                p.cell = cells[index];
                                fire('Change');
                            };
                            td.replaceChildren(edit);
                        }
                        entry.append(td);
                    });
                } else entry.textContent = value;
                if (!table || i) {
                    entry.dataset.index = String(i);
                    entry.classList.toggle('wbf-selected', Number(p.value) === i);
                    entry.onclick = () => {
                        for (const old of node.querySelectorAll('.wbf-selected')) old.classList.remove('wbf-selected');
                        entry.classList.add('wbf-selected');
                        change('value', String(i));
                    };
                }
                parent.append(entry);
            });
        } else if (k === 'Chart') {
            const w = node.width = Math.max(8, number(p.width, 8, 2048));
            const h = node.height = Math.max(8, number(p.height, 8, 1536));
            const ctx = node.getContext('2d');
            const values = String(p.series || '').split('|', 512).filter(v => v.trim() && Number.isFinite(Number(v))).map(Number);
            if (ctx) {
                ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
                const lo = Math.min(0, ...values), hi = Math.max(1, ...values), pad = 12;
                const y = v => h - pad - (v - lo) / (hi - lo) * Math.max(1, h - 2 * pad);
                ctx.strokeStyle = '#9ca3af'; ctx.beginPath(); ctx.moveTo(pad, y(hi)); ctx.lineTo(pad, y(lo)); ctx.lineTo(w-pad, y(lo)); ctx.stroke();
                ctx.strokeStyle = ctx.fillStyle = '#4386ce'; ctx.lineWidth = 2; ctx.beginPath();
                values.forEach((v, i) => {
                    const x = pad + (i + .5) * Math.max(1, w-2*pad) / values.length;
                    if (String(p.charttype).toLowerCase() === 'bar') ctx.fillRect(x-4, Math.min(y(v), y(0)), 8, Math.abs(y(v)-y(0)));
                    else if (!i) ctx.moveTo(x, y(v)); else ctx.lineTo(x, y(v));
                });
                ctx.stroke();
            }
        } else if (k === 'Frame') node.append(element('legend', p.caption));
        else if (k === 'Timer') node.textContent = '◷';
        else if (k === 'Shape') node.style.borderRadius = on(p.round) ? '50%' : '';
        else if (canvasKind(k) && design) node.textContent = k === 'Canvas3D' ? '3D' : '2D';
        else if ((k === 'Image' || k === 'PictureBox') && design) node.textContent = '▧';
        else if (!input && !memo && !check) node.textContent = p.caption;
        style(node, p);
        if (input || k === 'ProgressBar') {
            if (p.min != null) field.min = p.min;
            if (p.max != null) field.max = p.max;
            if (p.step != null) field.step = p.step;
        }
        const text = memo || k === 'TextBox';
        if (k === 'TextBox' && on(p.password)) field.type = 'password';
        if (text) {
            field.readOnly = on(p.readonly);
            field.maxLength = 16384;
            field.value = p.caption;
        } else if (check) {
            field.checked = on(p.value);
            if (k === 'OptionButton') field.name = p.parent + ':' + (p.group || 'Options');
        } else if (input || list || k === 'ProgressBar') field.value = p.value;
        if (!design) {
            node.hidden = !on(p.visible) || k === 'Timer';
            node.inert = !on(p.enabled);
            if ('disabled' in field) field.disabled = node.inert;
            if (p.tabindex != null) field.tabIndex = number(p.tabindex, -1, 32767);
            if (input || memo || list || check) field.oninput = () =>
                change(text ? 'caption' : 'value', check ? (field.checked ? '1' : '0') : field.value);
            node.onclick = e => { if (!check || e.target === field) fire('Click'); };
            node.ondblclick = () => fire('DblClick');
            node.addEventListener('focusin', () => fire('GotFocus'));
            node.addEventListener('focusout', () => fire('LostFocus'));
            node.onkeydown = e => { p.key = e.key; fire('KeyDown'); };
            node.onpointerdown = e => { p.mousex = String(e.offsetX); p.mousey = String(e.offsetY); fire('MouseDown'); };
            node.onpointerup = () => fire('MouseUp');
        }
        return node;
    }

    function downloadResultMessage(msg) {
        return typeof msg.name === 'string' && identifier.test(msg.name) && typeof msg.ok === 'boolean'
            ? { type:msg.type, runId:msg.runId, name:msg.name, ok:msg.ok } : null;
    }
    globalThis.WasBasForms = { kinds, types, components, widget, style, canvasKind, identifier, themes, applyTheme, downloadResultMessage };
    const R = globalThis.WasBasRuntime;
    if (!R) return;
    R.modules.gui = function (host, opts) {
        const controls = new Map();
        const queue = [];
        const surface = opts.guiCanvas;
        // The current parent (declaration order) is independent of the foreground window.
        const windows = new Set();
        const visible = new Set();
        const timers = new Set();
        const dialogs = new Set();
        let binaryOwner;
        // A WasBas string holds one code unit per byte, including NUL and 0x80..0xff.
        // Decoding as text would change both data and offsets.
        function binaryString(bytes) {
            const chunks = [];
            for (let i = 0; i < bytes.length; i += 8192) {
                chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
            }
            return chunks.join('');
        }
        let main, parent, active, viewport, desktop, strip, canvasOwner, observer, depth = 0, picturePixels = 0;
        function enqueue(p, event) {
            const key = p.name + '_' + event;
            if (event === 'Close' && p === main.p) { queue.length = 0; queue.push(key); }
            else if (queue.length < 256 && (event !== 'Change' || queue[queue.length - 1] !== key)) queue.push(key);
        }

        function activate(item) {
            if (active === item) return;
            if (active && surface) {
                active.frame.dataset.active = 'false';
                active.tab.setAttribute('aria-pressed', 'false');
            }
            active = item;
            if (!item) return;
            visible.delete(item);
            visible.add(item);
            if (!surface) return;
            item.frame.style.zIndex = String(++depth);
            item.frame.dataset.active = 'true';
            item.tab.setAttribute('aria-pressed', 'true');
            item.tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }

        function show(item, open) {
            if (surface) {
                item.frame.hidden = !open;
                item.tab.hidden = !open && !item.closed;
                if (open) delete item.tab.dataset.closed;
                else if (item.closed) item.tab.dataset.closed = 'true';
            }
            if (open) {
                item.closed = false;
                activate(item);
            } else {
                visible.delete(item);
                if (active === item) activate(Array.from(visible).at(-1));
            }
        }

        function position(item, x, y, moved) {
            const frame = item.frame;
            const left = Math.round(Math.max(0, Math.min(item.maxX, x)));
            const top = Math.round(Math.max(0, Math.min(item.maxY, y)));
            frame.style.left = left + 'px';
            frame.style.top = top + 'px';
            if (moved) {
                item.auto = false;
                item.p.left = String(left);
                item.p.top = String(top);
            }
        }
        function fit(item) {
            const { frame, p } = item;
            if (frame.hidden || !desktop.clientWidth || !desktop.clientHeight) return;
            const w = frame.offsetWidth, h = frame.offsetHeight;
            const scale = Math.max(.02, Math.min(1, (desktop.clientWidth - 8) / w, (desktop.clientHeight - 8) / h));
            frame.style.transform = 'scale(' + scale + ')';
            item.maxX = Math.max(0, desktop.clientWidth - Math.ceil(w * scale));
            item.maxY = Math.max(0, desktop.clientHeight - Math.ceil(h * scale));
            const offset = item.number * 28;
            const start = space => windows.size === 1 ? space / 2 : offset % Math.max(1, space);
            position(item, item.auto ? start(item.maxX) : number(p.left, 0, item.maxX),
                item.auto ? start(item.maxY) : number(p.top, 0, item.maxY));
        }

        function makeDesktop() {
            viewport = element('div');
            viewport.className = 'wbf-viewport';
            desktop = element('div');
            desktop.className = 'wbf-desktop';
            strip = element('div');
            strip.className = 'wbf-switcher';
            strip.hidden = true;
            viewport.append(desktop, strip);
            document.body.append(viewport);
            observer = new ResizeObserver(() => visible.forEach(fit));
            observer.observe(desktop);
        }

        function movable(item, title) {
            let drag;
            title.tabIndex = 0;
            title.onpointerdown = e => {
                if (drag || e.button !== 0 || e.target.closest('button')) return;
                const frame = item.frame;
                drag = { id: e.pointerId, x: e.clientX - frame.offsetLeft, y: e.clientY - frame.offsetTop,
                    left: item.p.left, top: item.p.top, auto: item.auto };
                title.setPointerCapture(e.pointerId);
            };
            title.onpointermove = e => {
                if (drag?.id === e.pointerId) position(item, e.clientX - drag.x, e.clientY - drag.y, true);
            };
            title.onpointerup = title.onlostpointercapture = e => {
                if (drag?.id !== e.pointerId) return;
                if (drag.left !== item.p.left || drag.top !== item.p.top) enqueue(item.p, 'Move');
                drag = null;
            };
            title.onpointercancel = e => {
                if (drag?.id !== e.pointerId) return;
                item.p.left = drag.left;
                item.p.top = drag.top;
                item.auto = drag.auto;
                drag = null;
                fit(item);
            };
            title.onkeydown = e => {
                if (e.target !== title) return;
                const delta = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }[e.key];
                if (!delta) return;
                e.preventDefault();
                const step = e.shiftKey ? 1 : 8;
                position(item, item.frame.offsetLeft + delta[0] * step, item.frame.offsetTop + delta[1] * step, true);
                enqueue(item.p, 'Move');
            };
        }

        function createForm(item) {
            if (!viewport) makeDesktop();
            const p = item.p;
            const frame = item.frame = element('div');
            frame.className = 'wbf-window';
            frame.dataset.form = p.name;
            frame.setAttribute('role', 'group');
            const title = element('div');
            title.className = 'wbf-title';
            const close = element('button', '×');
            close.setAttribute('aria-label', p.name + ' Close');
            close.onclick = () => {
                if (item !== main) {
                    p.visible = '0';
                    item.closed = true;
                    show(item, false);
                }
                enqueue(p, 'Close');
            };
            title.append(element('strong', p.caption), close);
            const client = item.client = element('div');
            client.className = 'wbf-client';
            frame.append(title, client);
            frame.addEventListener('pointerdown', () => activate(item), true);
            frame.addEventListener('focusin', () => activate(item));
            movable(item, title);
            desktop.append(frame);
            const tab = item.tab = element('button');
            tab.dataset.form = p.name;
            tab.onclick = () => {
                p.visible = '1';
                show(item, true);
                fit(item);
                title.focus({ preventScroll: true });
            };
            strip.append(tab);
            strip.hidden = windows.size < 2;
            observer.observe(frame);
            item.auto = p.left === '0' && p.top === '0';
        }
        function picture(node, item) {
            const p = item.p;
            picturePixels -= item.pixels || 0;
            item.pixels = 0;
            const im = host.gfx?.images.get(Number(p.picture));
            if (!im || picturePixels + im.w * im.h > 8388608) return;
            item.pixels = im.w * im.h;
            picturePixels += item.pixels;
            host.gfx.materialize?.(im); // a live camera image keeps its newest frame as a bitmap until something reads the pixels
            const bitmap = element('canvas');
            bitmap.width = im.w;
            bitmap.height = im.h;
            const ctx = bitmap.getContext('2d');
            const img = ctx.createImageData(im.w, im.h);
            for (let i = 0; i < im.pixels.length; i++) {
                const c = im.pixels[i];
                img.data.set([c >> 16 & 255, c >> 8 & 255, c & 255, c < 0 ? 0 : 255], i * 4);
            }
            ctx.putImageData(img, 0, 0);
            node.append(bitmap);
        }
        function componentAction(item, action) {
            const p = item.p;
            const done = event => {
                if (!item.closed) enqueue(p, event);
            };
            if (!surface || item.dialog) return;
            const panel = item.dialog = element('dialog');
            dialogs.add(panel);
            const finish = event => {
                if (!dialogs.delete(panel)) return;
                item.dialog = null;
                panel.close();
                panel.remove();
                done(event);
            };
            const button = (label, fn) => {
                const b = element('button', label);
                b.type = 'button';
                b.onclick = fn;
                panel.append(b);
            };
            if (p.kind === 'Dialog' && action === 'show') {
                panel.append(element('h3', p.title || 'Dialog'), element('p', p.caption || p.text || ''));
                let input;
                if (String(p.mode).toLowerCase() === 'input') {
                    input = element('input');
                    input.value = p.text || '';
                    panel.append(input);
                }
                button('OK', () => { p.result = input ? input.value : '1'; finish('Accepted'); });
                if (String(p.mode).toLowerCase() !== 'message') button('×', () => { p.result = '0'; finish('Cancelled'); });
            } else if (p.kind === 'FileTransfer' && ['import','export'].includes(action)) {
                const format = String(p.format).toUpperCase();
                const binary = format === 'BINARY';
                if ((binary && action !== 'import') || (format === 'P8' && action !== 'export')) { finish('Error'); return; }
                panel.append(element('h3', p.title || (action === 'import' ? 'Import' : 'Export')));
                if (action === 'import') {
                    const input = element('input');
                    input.type = 'file';
                    if (binary) {
                        if (/^\.[a-z0-9]{1,8}(,\.[a-z0-9]{1,8}){0,15}$/i.test(p.accept)) input.accept = p.accept;
                    } else input.accept = format === 'CSV' ? '.csv,text/csv' : '.json,application/json';
                    input.onchange = async () => {
                        const file = input.files?.[0];
                        if (!file) return;
                        if (input.disabled || !dialogs.has(panel)) return;
                        input.disabled = true;
                        if (file.size > (binary ? 4194304 : 16384)) { finish('Error'); return; }
                        try {
                            const data = binary ? await file.arrayBuffer() : await file.text();
                            if (!dialogs.has(panel)) return;
                            if (binary) {
                                if (data.byteLength !== file.size) { finish('Error'); return; }
                                // Bound retained binary storage to one image per run.
                                if (binaryOwner) binaryOwner.result = '';
                                binaryOwner = p;
                                p.result = binaryString(new Uint8Array(data));
                            } else {
                                if (data.length > 16384) { finish('Error'); return; }
                                if (format !== 'CSV') JSON.parse(data);
                                if (binaryOwner === p) binaryOwner = null;
                                p.result = data;
                            }
                            p.filename = String(file.name || '').split(/[\\/]/).pop().slice(-255);
                            p.size = String(file.size);
                            finish('Imported');
                        } catch (_) { finish('Error'); }
                    };
                    panel.append(input);
                } else button('Download', () => {
                    const ext = format === 'P8' ? 'p8' : format === 'CSV' ? 'csv' : 'json';
                    let text = p.caption || '';
                    // A complete text cartridge spans several bounded GUI properties.
                    if (ext === 'p8') {
                        for (let i = 1; i <= 7; i++) text += p['part' + i] || '';
                        if (!text.startsWith('pico-8 cartridge // ') || text.includes('\0')) { finish('Error'); return; }
                    }
                    if (!host.downloadText) { finish('Error'); return; }
                    host.downloadText(p.name, ext, text);
                    if (dialogs.delete(panel)) { item.dialog = null; panel.close(); panel.remove(); }
                });
                button('×', () => finish('Cancelled'));
            } else { item.dialog = null; dialogs.delete(panel); return; }
            // Escape belongs to the dialog, even when the guest binds it to Exit.
            panel.addEventListener('keydown', e => e.stopPropagation());
            panel.oncancel = e => { e.preventDefault(); finish('Cancelled'); };
            document.body.append(panel);
            panel.showModal();
        }

        function render(item, prop) {
            if (components[item.p.kind]) return;
            const p = item.p;
            if (p.kind === 'Form') {
                if (surface) {
                    if (!item.frame) createForm(item);
                    if (item.frame.dataset.skin !== p.theme) applyTheme(item === main ? viewport : null, p.theme, item.frame);
                    style(item.client, p);
                    item.client.style.left = item.client.style.top = '0px';
                    item.frame.querySelector('strong').textContent = p.caption;
                    item.frame.setAttribute('aria-label', p.caption || p.name);
                    item.tab.textContent = p.caption || p.name;
                    item.tab.title = p.name + ' · ' + (p.caption || p.name);
                    item.client.inert = !on(p.enabled);
                    if (prop === 'left' || prop === 'top') item.auto = false;
                }
                if (!prop || prop === 'visible' || prop === 'active') show(item, on(p.visible));
                if (surface) {
                    fit(item);
                    if (!prop && windows.size === 2) fit(main);
                }
                return;
            }
            if (!surface) return;
            if (p.kind === 'Timer') {
                if (!prop || prop === 'interval' || prop === 'enabled') item.next = performance.now() + number(p.interval, 10, 86400000);
                return;
            }
            // Keep the native editing node alive while an event handler styles or edits it.
            if (item.node && (canvasKind(p.kind) || ['left','top','width','height','backcolor','forecolor',
                'fontsize','bold','italic','align','tooltip','visible'].includes(prop))) {
                style(item.node, p);
                item.node.hidden = !on(p.visible);
                item.node.inert = !on(p.enabled);
                return;
            }
            if (item.node && ['TextBox','TextArea'].includes(p.kind) && prop === 'caption') {
                const input = item.node;
                const start = input.selectionStart, end = input.selectionEnd;
                input.value = p.caption;
                input.setAttribute('aria-label', p.tooltip || p.caption || p.name);
                if (document.activeElement === input) input.setSelectionRange(start, end);
                return;
            }
            if (item.node && p.kind === 'ProgressBar' && prop === 'value') {
                item.node.value = p.value;
                return;
            }
            const node = widget(p, false, (key, value) => {
                if (p.kind === 'OptionButton' && on(value)) uncheckPeers(item);
                if (p[key] !== value) {
                    p[key] = value;
                    enqueue(p, 'Change');
                }
            }, event => enqueue(p, event));
            if (canvasKind(p.kind)) node.append(surface);
            if (p.kind === 'PictureBox' || p.kind === 'Image') picture(node, item);
            if (item.node) item.node.replaceWith(node);
            else item.owner.client.append(node);
            item.node = node;
        }
        function uncheckPeers(item) {
            for (const other of item.owner.options) {
                if (other !== item && other.p.group === item.p.group) other.p.value = '0';
            }
        }
        host.gui = { downloadResult(name, ok) {
            const item = controls.get(String(name).toLowerCase());
            if (item?.p.kind === 'FileTransfer') enqueue(item.p, ok ? 'Exported' : 'Cancelled');
        }, dispose() {
            for (const dialog of dialogs) { dialog.close(); dialog.remove(); }
            dialogs.clear();
            binaryOwner = null;
            observer?.disconnect();
            if (surface && canvasOwner) document.getElementById('wb-screen').after(surface);
            viewport?.remove();
            controls.clear();
            windows.clear();
            visible.clear();
            timers.clear();
            active = parent = main = canvasOwner = null;
            queue.length = 0;
        } };
        host.imports.wb_gui = {};
        const def = (name, sig, fn) => R.defineImport(host, 'wb_gui', name, sig, fn);
        def('add', 'sssiiii', (kind, name, caption, left, top, width, height) => {
            const key = name.toLowerCase();
            kind = types.find(type => type.toLowerCase() === kind.toLowerCase()) ||
                ['Dialog','FileTransfer'].find(type => type.toLowerCase() === kind.toLowerCase());
            if (!kind || !identifier.test(name) || (kind !== 'Form' && (!parent || parent.count >= 128)) || controls.has(key) || caption.length > 16384 || (canvasKind(kind) && canvasOwner)) return 5;
            const p = Object.assign(Object.create(null), { kind, name, caption, left: String(left), top: String(top),
                width: String(width), height: String(height), visible: '1', enabled: '1', value: '0' });
            for (const [k,v] of Object.entries(kinds[kind]?.defaults || components[kind]?.defaults || {})) p[k.toLowerCase()] = v;
            const item = { p };
            if (kind === 'Form') {
                parent = item;
                main ||= item;
                item.number = windows.size;
                item.count = 0;
                item.options = new Set();
                windows.add(item);
                p.theme = 'VB6';
            } else {
                item.owner = parent;
                p.parent = parent.p.name;
                parent.count++;
                if (kind === 'OptionButton') parent.options.add(item);
                if (kind === 'Timer') timers.add(item);
            }
            if (canvasKind(kind)) canvasOwner = item;
            controls.set(key, item);
            render(item);
            return 0;
        });
        const property = key => key.toLowerCase() === 'text' ? 'caption' : key.toLowerCase();
        def('set', 'sss', (name, prop, value) => {
            const item = controls.get(name.toLowerCase());
            const k = property(prop);
            if (!item || !identifier.test(k) || k === 'name' || k === 'kind' || k === 'parent' || value.length > 16384 ||
                (!(k in item.p) && Object.keys(item.p).length >= 32)) return 5;
            const p = item.p;
            if (canvasKind(p.kind) && k === 'focus') {
                if (surface && on(value)) {
                    surface.tabIndex = 0;
                    surface.focus({ preventScroll:true });
                }
                return 0;
            }
            if (binaryOwner === p && k === 'result') binaryOwner = null;
            if (['Dialog','FileTransfer'].includes(p.kind) && k === 'action') {
                componentAction(item, value.toLowerCase());
                return 0;
            }
            if (p.kind === 'Form' && k === 'active') {
                if (!on(value)) return 5;
                p.visible = '1';
                render(item, k);
                return 0;
            }
            if (p.kind === 'Form' && k === 'theme') {
                value = themeName(value);
                if (!value) return 5;
            }
            if (p.kind === 'OptionButton' && k === 'value' && on(value)) uncheckPeers(item);
            if (p.kind === 'Form' && k === 'visible') {
                if (on(value) === on(p.visible) && !item.closed) { p.visible = value; return 0; }
                item.closed = false;
            }
            if (p[k] !== value || k === 'picture' || (p.kind === 'Form' && ['left', 'top', 'visible'].includes(k))) {
                p[k] = value;
                render(item, k);
            }
            return 0;
        });
        def('get', 'ss', (name, prop) => {
            const p = controls.get(name.toLowerCase())?.p;
            const k = property(prop);
            if (p?.kind === 'Form' && k === 'active') return host.writeStr(active?.p === p ? '1' : '0');
            if (p?.items != null && prop.toLowerCase() === 'text') {
                return host.writeStr(p.items.split('|', 512)[Number(p.value)] ?? '');
            }
            return host.writeStr(p?.[k] ?? '');
        });
        def('event', '', () => {
            if (!surface) return host.writeStr(main ? main.p.name + '_Close' : '');
            const now = performance.now();
            for (const item of timers) {
                const { p } = item;
                if (!on(p.enabled) || !(Number(p.interval) > 0) || !on(item.owner.p.visible)) continue;
                if (now >= item.next) {
                    item.next = now + number(p.interval, 10, 86400000);
                    if (!queue.includes(p.name + '_Timer')) enqueue(p, 'Timer');
                }
            }
            return host.writeStr(queue.shift() || '');
        });
    };
})();
