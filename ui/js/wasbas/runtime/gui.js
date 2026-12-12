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

    // These are also the public BASIC values. No program-supplied CSS or class names.
    const themes = Object.freeze(['VB6', 'AuraGoDark', 'AuraGoLight', 'iOS', 'Futuristic', 'GlossyBlack', 'Glass']);
    function themeName(value) {
        const key = String(value).toLowerCase();
        return themes.find(name => name.toLowerCase() === key);
    }
    function applyTheme(stage, value) {
        const name = themeName(value) || 'VB6';
        stage.dataset.wbfTheme = name;
        const frame = stage.querySelector('.wbf-window');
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
            k === 'Frame' ? 'fieldset' : 'div';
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
            if (k === 'OptionButton') field.name = p.group || 'Options';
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

    globalThis.WasBasForms = { kinds, types, widget, style, canvasKind, identifier, themes, applyTheme };
    const R = globalThis.WasBasRuntime;
    if (!R) return;
    R.modules.gui = function (host, opts) {
        const controls = new Map();
        const queue = [];
        const surface = opts.guiCanvas;
        let windowNode, form, client, viewport, canvasOwner, observer, picturePixels = 0;
        function enqueue(p, event) {
            const key = p.name + '_' + event;
            if (event === 'Close') { queue.length = 0; queue.push(key); }
            else if (queue.length < 256 && (event !== 'Change' || queue[queue.length - 1] !== key)) queue.push(key);
        }
        function fit() {
            const scale = Math.min(1, (viewport.clientWidth - 8) / windowNode.offsetWidth, (viewport.clientHeight - 8) / windowNode.offsetHeight);
            windowNode.style.transform = 'scale(' + Math.max(.05, scale) + ')';
        }
        function createForm(p) {
            viewport = element('div');
            viewport.className = 'wbf-viewport';
            windowNode = element('div');
            windowNode.className = 'wbf-window';
            const title = element('div');
            title.className = 'wbf-title';
            const close = element('button', '×');
            close.setAttribute('aria-label', p.name + ' Close');
            close.onclick = () => enqueue(p, 'Close');
            title.append(element('strong', p.caption), close);
            client = element('div');
            client.className = 'wbf-client';
            windowNode.append(title, client);
            viewport.append(windowNode);
            document.body.append(viewport);
            observer = new ResizeObserver(fit);
            observer.observe(viewport);
            observer.observe(windowNode);
        }
        function picture(node, item) {
            const p = item.p;
            picturePixels -= item.pixels || 0;
            item.pixels = 0;
            const im = host.gfx?.images.get(Number(p.picture));
            if (!im || picturePixels + im.w * im.h > 8388608) return;
            item.pixels = im.w * im.h;
            picturePixels += item.pixels;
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
        function render(item, prop) {
            if (!surface) return;
            const p = item.p;
            if (p === form) {
                if (!client) createForm(p);
                if (viewport.dataset.wbfTheme !== p.theme) applyTheme(viewport, p.theme);
                style(client, p);
                windowNode.querySelector('strong').textContent = p.caption;
                windowNode.hidden = !on(p.visible);
                client.inert = !on(p.enabled);
                return;
            }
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
                if (p.kind === 'OptionButton') {
                    for (const other of controls.values()) {
                        if (other.p.kind === p.kind && other.p.group === p.group) other.p.value = '0';
                    }
                }
                if (p[key] !== value) {
                    p[key] = value;
                    enqueue(p, 'Change');
                }
            }, event => enqueue(p, event));
            if (canvasKind(p.kind)) node.append(surface);
            if (p.kind === 'PictureBox' || p.kind === 'Image') picture(node, item);
            if (item.node) item.node.replaceWith(node);
            else client.append(node);
            item.node = node;
        }
        host.gui = { dispose() {
            observer?.disconnect();
            if (surface && canvasOwner) document.getElementById('wb-screen').after(surface);
            viewport?.remove();
            controls.clear();
            queue.length = 0;
        } };
        host.imports.wb_gui = {};
        const def = (name, sig, fn) => R.defineImport(host, 'wb_gui', name, sig, fn);
        def('add', 'sssiiii', (kind, name, caption, left, top, width, height) => {
            const key = name.toLowerCase();
            kind = types.find(type => type.toLowerCase() === kind.toLowerCase());
            if (!kind || !identifier.test(name) || (kind === 'Form') !== !form || controls.has(key) ||
                controls.size >= 129 || caption.length > 16384 || (canvasKind(kind) && canvasOwner)) return 5;
            const p = Object.assign(Object.create(null), { kind, name, caption, left: String(left), top: String(top),
                width: String(width), height: String(height), visible: '1', enabled: '1', value: '0' });
            for (const [k,v] of Object.entries(kinds[kind].defaults)) p[k.toLowerCase()] = v;
            const item = { p };
            if (kind === 'Form') {
                form = p;
                p.theme = 'VB6';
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
            if (!item || !identifier.test(k) || k === 'name' || k === 'kind' || value.length > 16384 ||
                (!(k in item.p) && Object.keys(item.p).length >= 32)) return 5;
            const p = item.p;
            if (p === form && k === 'theme') {
                value = themeName(value);
                if (!value) return 5;
            }
            if (p.kind === 'OptionButton' && k === 'value' && on(value)) {
                for (const other of controls.values()) {
                    if (other.p.kind === p.kind && other.p.group === p.group) other.p.value = '0';
                }
            }
            if (p[k] !== value || k === 'picture') {
                p[k] = value;
                render(item, k);
            }
            return 0;
        });
        def('get', 'ss', (name, prop) => {
            const p = controls.get(name.toLowerCase())?.p;
            const k = property(prop);
            if (p?.items != null && prop.toLowerCase() === 'text') {
                return host.writeStr(p.items.split('|', 512)[Number(p.value)] ?? '');
            }
            return host.writeStr(p?.[k] ?? '');
        });
        def('event', '', () => {
            if (!surface) return host.writeStr(form ? form.name + '_Close' : '');
            const now = performance.now();
            for (const { p } of controls.values()) {
                if (p.kind !== 'Timer' || !on(p.enabled) || !(Number(p.interval) > 0)) continue;
                const item = controls.get(p.name.toLowerCase());
                if (now >= item.next) {
                    item.next = now + number(p.interval, 10, 86400000);
                    if (!queue.includes(p.name + '_Timer')) enqueue(p, 'Timer');
                }
            }
            return host.writeStr(queue.shift() || '');
        });
    };
})();
