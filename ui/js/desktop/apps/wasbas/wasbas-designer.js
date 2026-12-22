// Window-local designer. Changes flow through the normal editor buffer.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const F = window.WasBasForms;
    const S = IDE.formSource;
    const icons = 'Aa ab│ ▣ ☑ ◉ ▤ ☷ ▢ ▧ ◩ ↔ ↕ ─● ± ▰ ◷ ◯ ╱ 2D 3D T¶ ├─ ≡ ▦ ⊓ ⊞ ☰ ▁ 31 ◴ ◈ ↗ ¶'.split(' ');
    const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

    function createDesigner(host, { t, esc, write, reveal, assets = () => [] }) {
        const word = key => t('wasbas.form.' + key);
        const title = key => esc(word(key));
        const get = name => host.querySelector('[data-fd="' + name + '"]');
        function action(name, icon) {
            return '<button type="button" data-fd="' + name + '" title="' + title(name) + '" aria-label="' + title(name) + '">' +
                (icon || title(name)) + '</button>';
        }
        const themeLabels = {
            VB6: 'VB6', AuraGoDark: 'AuraGo · ' + word('dark'), AuraGoLight: 'AuraGo · ' + word('light'),
            iOS: 'iOS', Futuristic: word('future'), GlossyBlack: word('glossy'), Glass: word('glass')
        };
        function themeChoice(id) {
            const label = esc(themeLabels[id]);
            return '<button type="button" data-theme-choice="' + id + '" title="' + label + '" aria-label="' + label +
                '" aria-pressed="false"><i aria-hidden="true"></i>' +
                (id.startsWith('AuraGo') ? '' : '<span>' + label + '</span>') + '</button>';
        }
        const swatches = F.themes.map(id => {
            if (id === 'AuraGoLight') return '';
            if (id === 'AuraGoDark') return '<div class="wb-fd-pair">' + themeChoice(id) +
                themeChoice('AuraGoLight') + '<span>AuraGo</span></div>';
            return themeChoice(id);
        }).join('');
        host.innerHTML = '<div class="wb-fd-bar">' + action('tools', '▦') +
            '<select data-fd="windows" aria-label="' + title('windows') + '"></select>' + action('addWindow', '＋') +
            action('undo', '↶') + action('redo', '↷') +
            action('copy', '⧉') + action('remove', '×') + action('back', '⇤') + action('front', '⇥') + action('grid', '⠿') +
            '<span data-fd="info" role="status"></span>' + action('demo') + action('properties', '☷') + '</div>' +
            '<div class="wb-fd-themes" data-fd="themes" role="group" aria-label="' + title('theme') + '">' + swatches + '</div>' +
            '<section class="wb-fd-tools"><h3>' + title('tools') + '</h3><div class="wb-fd-list">' +
            '<h4>' + title('controls') + '</h4>' + F.types.slice(1).map((kind,i) => '<button type="button" draggable="true" data-tool="' + kind +
                '" title="' + kind + '" aria-label="' + kind + '"><b aria-hidden="true">' + (icons[i] || '▥') + '</b><span>' + kind + '</span></button>').join('') +
            [...new Set(Object.values(F.components).map(d => d.group))].map(group =>
                '<h4>' + title(group.replace(/ /g, '')) + '</h4>' +
                Object.entries(F.components).filter(([,d]) => d.group === group).map(([kind]) =>
                    '<button type="button" data-tool="' + kind + '" title="' + kind + '">' +
                    '<b aria-hidden="true">◇</b><span>' + kind + '</span></button>').join('')).join('') +
            '</div></section><div class="wb-fd-work" data-fd="work" tabindex="0">' +
            '<div class="wbf-window"><div class="wbf-title"><strong data-fd="caption"></strong><button type="button" disabled>×</button></div>' +
            '<div class="wbf-client" data-fd="sheet"></div><i class="wb-fd-corner" data-size="se"></i></div></div>' +
            '<div class="wb-fd-tray" data-fd="tray" role="group" aria-label="' + title('components') + '"></div>' +
            '<section class="wb-fd-props"><h3>' + title('properties') + '</h3><select data-fd="objects" aria-label="' + title('properties') + '"></select>' +
            '<div class="wb-fd-fields" data-fd="fields"></div><div class="wb-fd-events">' +
            '<label>' + title('events') + '<select data-fd="events"></select></label>' + action('edit') + '</div></section>';
        const sheet = get('sheet'), work = get('work'), fields = get('fields');
        const objects = get('objects'), events = get('events');
        const undo = [], redo = [];
        let model, index = 0, drag, saved, snap = true;
        const current = () => model.controls[index];
        // GuiAdd groups each form with its following controls. Keep the same indices in the DOM and history.
        const frame = sheet.parentElement, caption = get('caption'), picker = get('windows');
        const isForm = c => c.kind === 'Form';
        const first = () => model.controls.findLastIndex((c, i) => i <= index && isForm(c));
        const end = start => {
            const next = model.controls.findIndex((c, i) => i > start && (isForm(c) || F.components[c.kind]));
            return next < 0 ? model.controls.length : next;
        };
        const form = () => model.controls[first()];
        function createWindow() {
            mutate(() => {
                const count = model.controls.filter(isForm).length;
                const offset = (count % 8 + 1) * 24;
                const c = S.make('Form', freeNumber('Form'), offset, offset);
                c.w = 384;
                c.h = 240;
                if (form().props.Theme) c.props.Theme = form().props.Theme;
                const at = model.controls.findIndex(entry => F.components[entry.kind]);
                index = at < 0 ? model.controls.length : at;
                model.controls.splice(index, 0, c);
            });
            delete host.dataset.panel;
            frame.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            work.focus({ preventScroll: true });
        }
        function freeNumber(kind) {
            let n = 1;
            const names = new Set(model.controls.map(c => c.name.toLowerCase()));
            while (names.has(((F.kinds[kind] || F.components[kind]).prefix + n).toLowerCase())) n++;
            return n;
        }
        const grid = n => snap ? Math.round(n / 8) * 8 : Math.round(n);
        const note = value => { get('info').textContent = value; };
        function reset() {
            undo.length = redo.length = 0;
            model = drag = saved = null;
            index = 0;
            delete host.dataset.panel;
        }
        function open(text) {
            if (text !== saved) {
                reset();
                model = S.parse(text);
                if (!model) return false;
                saved = text;
            }
            render();
            return true;
        }
        const snapshot = () => ({ model: structuredClone(model), index });
        function commit(before) {
            if (before) {
                undo.push(before);
                if (undo.length > 50) undo.shift();
                redo.length = 0;
                model.fresh = false;
            }
            saved = model.fresh ? model.before : S.generate(model);
            write(saved);
            render();
        }
        function mutate(fn) {
            const before = snapshot();
            fn();
            commit(before);
        }
        function restore(from, to) {
            if (!from.length) return;
            to.push(snapshot());
            ({ model, index } = from.pop());
            commit();
        }
        function bounds(c, f = form()) {
            if (c === f) {
                c.w = clamp(c.w, 160, 2048);
                c.h = clamp(c.h, 96, 1536);
                c.x = clamp(c.x, 0, 4096);
                c.y = clamp(c.y, 0, 4096);
                const start = first();
                for (const child of model.controls.slice(start + 1, end(start))) bounds(child, f);
                return;
            }
            c.w = clamp(c.w, 8, f.w);
            c.h = clamp(c.h, 8, f.h);
            c.x = clamp(c.x, 0, f.w - c.w);
            c.y = clamp(c.y, 0, f.h - c.h);
        }
        function insert(kind, x, y, original) {
            if (F.components[kind]) {
                mutate(() => {
                    const c = S.make(kind, freeNumber(kind), 0, 0);
                    if (original) c.props = { ...original.props };
                    index = model.controls.push(c) - 1;
                });
                return;
            }
            if (!F.kinds[kind] || kind === 'Form') return;
            if (F.canvasKind(kind) && model.controls.some(c => F.canvasKind(c.kind))) return note(word('canvas'));
            const start = first(), stop = end(start);
            if (stop - start > 128) return note('128 / 128');
            mutate(() => {
                const c = S.make(kind, freeNumber(kind), grid(x), grid(y));
                if (original) Object.assign(c, { caption:original.caption, props:{...original.props}, w:original.w, h:original.h });
                bounds(c);
                const at = model.controls.findIndex((entry, i) => i > start && F.components[entry.kind]);
                const destination = at < 0 ? stop : Math.min(at, stop);
                model.controls.splice(destination, 0, c);
                index = destination;
            });
            delete host.dataset.panel;
            work.focus({ preventScroll:true });
        }
        function remove() {
            if (!index) return;
            mutate(() => {
                const start = first();
                const removingWindow = index === start;
                model.controls.splice(index, removingWindow ? end(start) - start : 1);
                index = removingWindow ? 0 : start;
            });
        }
        function hook() {
            let name;
            mutate(() => { name = S.bind(model, current(), events.value); });
            const match = S.handler(name).exec(saved);
            if (match) reveal(saved.slice(0, match.index).split('\n').length + 1);
        }
        function props(c) {
            const p = { kind:c.kind, name:c.name, caption:c.caption, left:0, top:0, width:c.w, height:c.h };
            for (const [k,v] of Object.entries(c.props)) p[k.toLowerCase()] = v;
            return p;
        }
        function position(node, c) {
            Object.assign(node.style, { left:c.x+'px', top:c.y+'px', width:c.w+'px', height:c.h+'px' });
        }
        function place(node, c) {
            node.style.left = c.x + 'px';
            node.style.top = c.y + 'px';
        }
        function paint(node, body, start, stop) {
            const f = model.controls[start];
            node.dataset.formIndex = start;
            node.dataset.form = f.name;
            place(node, f);
            F.applyTheme(null, f.props.Theme, node);
            F.style(body, props(f));
            body.dataset.snap = String(snap);
            for (let i = start + 1; i < stop; i++) {
                const c = model.controls[i];
                if (F.components[c.kind]) continue;
                const wrap = document.createElement('div');
                wrap.className = 'wb-fd-item';
                wrap.dataset.index = i;
                wrap.title = c.name + ' · ' + c.kind;
                position(wrap, c);
                const widget = F.widget(props(c), true);
                widget.inert = true;
                wrap.append(widget);
                body.append(wrap);
            }
        }
        function render() {
            sheet.replaceChildren();
            work.querySelectorAll('.wb-fd-inactive').forEach(node => node.remove());
            const start = first();
            const theme = F.applyTheme(work, form().props.Theme, frame);
            for (const choice of get('themes').querySelectorAll('button')) {
                choice.setAttribute('aria-pressed', String(choice.dataset.themeChoice === theme));
            }
            caption.textContent = form().caption;
            const starts = [];
            picker.replaceChildren();
            model.controls.forEach((c, i) => {
                if (!isForm(c)) return;
                starts.push(i);
                picker.add(new Option(c.name + (c.caption && c.caption !== c.name ? ' · ' + c.caption : ''), i));
            });
            picker.value = String(start);
            for (const [j, i] of starts.entries()) {
                const stop = starts[j + 1] ?? model.controls.length;
                if (i === start) {
                    paint(frame, sheet, i, stop);
                    continue;
                }
                const node = document.createElement('div');
                node.className = 'wbf-window wb-fd-inactive';
                node.innerHTML = '<div class="wbf-title"><strong></strong><button type="button" disabled>×</button></div><div class="wbf-client"></div>';
                node.querySelector('strong').textContent = model.controls[i].caption;
                paint(node, node.lastElementChild, i, stop);
                work.append(node);
            }
            get('undo').disabled = !undo.length;
            get('redo').disabled = !redo.length;
            const blank = S.make('Form', 1, 0, 0);
            if (form().props.Theme) blank.props.Theme = form().props.Theme;
            get('demo').hidden = model.controls.length !== 1 || !!model.before.trim() || !!model.after.trim() ||
                JSON.stringify(form()) !== JSON.stringify(blank);
            get('grid').setAttribute('aria-pressed', String(snap));
            sheet.dataset.snap = String(snap);
            const tray = get('tray');
            tray.replaceChildren();
            model.controls.forEach((c, i) => {
                if (!F.components[c.kind]) return;
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = '◇ ' + c.name;
                button.title = c.kind;
                button.setAttribute('aria-pressed', String(index === i));
                button.onclick = () => { select(i); render(); };
                tray.append(button);
            });
            tray.hidden = !tray.children.length;
            select(index);
        }
        function status(c) {
            note(c.name + '   ·   ' + c.x + ', ' + c.y + '     ' + c.w + ' × ' + c.h);
        }
        function select(i) {
            index = i;
            const c = current();
            for (const wrap of sheet.children) {
                const active = Number(wrap.dataset.index) === index;
                wrap.classList.toggle('wb-fd-selected', active);
                wrap.querySelectorAll('[data-size]').forEach(el => el.remove());
                if (active) for (const size of ['n','ne','e','se','s','sw','w','nw']) {
                    const handle = document.createElement('i');
                    handle.dataset.size = size;
                    wrap.append(handle);
                }
            }
            const start = first();
            objects.replaceChildren(...model.controls.map((entry,j) => ({ entry,j }))
                .filter(({entry,j}) => j >= start && j < end(start) || F.components[entry.kind])
                .map(({entry,j}) => new Option(entry.name + '   ·   ' + entry.kind, j)));
            objects.value = String(index);
            fields.replaceChildren();
            property('Name', c.name);
            if (isForm(c)) property('Theme', form().props.Theme || 'VB6');
            if (!F.components[c.kind]) {
                if (c.kind !== 'Timer' && !F.canvasKind(c.kind)) property('Caption', c.caption);
                property('Left', c.x);
                property('Top', c.y);
                if (c.kind !== 'Timer') { property('Width', c.w); property('Height', c.h); }
            }
            const defaults = F.components[c.kind] ? { ...F.components[c.kind].defaults } : { ...F.kinds[c.kind].defaults, Enabled:'1' };
            if (!F.components[c.kind] && c.kind !== 'Timer') Object.assign(defaults, { Visible:'1', BackColor:'', ForeColor:'', FontSize:'',
                Bold:'0', Italic:'0', Align:'', ToolTip:'', TabIndex:'' });
            for (const [key,value] of Object.entries(defaults)) property(key, c.props[key] ?? value);
            events.replaceChildren(...S.events(c).map(ev => new Option(ev, ev)));
            for (const name of ['copy','front','back']) get(name).disabled = isForm(c) || !!F.components[c.kind] && name !== 'copy';
            get('remove').disabled = index === 0;
            get('remove').title = isForm(c) ? word('removeWindow') : word('remove');
            status(c);
        }
        function property(key, value) {
            const row = document.createElement('label');
            const caption = document.createElement('span');
            caption.textContent = key;
            const flags = ['Visible','Enabled','ReadOnly','Password','Bold','Italic','Round'];
            let options;
            const choices = { ChartType:['Line','Bar'], Model:['auto','hf','local'], Mode:current().kind === 'DataSource' ? ['JSON','Database'] : ['Message','Confirm','Input'],
                Format:current().kind === 'Document' ? ['PDF','DOCX','XLSX'] : ['JSON','CSV'], Method:['GET','POST','PUT','PATCH','DELETE'] };
            if (key === 'Path' && ['ImageSource','AudioPlayer'].includes(current().kind)) {
                const ext = current().kind === 'ImageSource' ? /\.(png|jpe?g|webp|gif)$/i : /\.(wav|mp3|ogg|flac|m4a)$/i;
                const paths = assets().map(a => typeof a === 'string' ? a : a?.path).filter(path => typeof path === 'string' && ext.test(path));
                if (paths.length) options = [...new Set(['', value, ...paths])].map(path => [path, path || '—']);
            }
            if (key === 'Target' || key === 'GridTarget') {
                options = [['','—'], ...model.controls.filter(c => ['Chart','DataGrid','ListView','PictureBox','Image'].includes(c.kind))
                    .map(c => [c.name, c.name + ' · ' + c.kind])];
            }
            else if (choices[key]) options = choices[key].map(id => [id,id]);
            else if (key === 'Theme') options = F.themes.map(id => [id, themeLabels[id]]);
            else if (flags.includes(key) || key === 'Value' && ['CheckBox','OptionButton'].includes(current().kind)) {
                options = [['0','False'],['1','True']];
            } else if (key === 'Align') options = [['','—'],['left','Left'],['center','Center'],['right','Right']];
            const input = document.createElement(options ? 'select' : 'input');
            if (options) for (const [val,label] of options) input.add(new Option(label, val));
            else if (['Width','Height','Left','Top','FontSize','Interval','TabIndex','Min','Max','Step'].includes(key)) input.type = 'number';
            else input.maxLength = key === 'Name' ? 63 : 16384;
            input.value = value;
            input.dataset.prop = key;
            input.title = key === 'Items' ? 'Alpha|Beta|Gamma' : String(value);
            input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
            input.onchange = () => update(key, input);
            row.append(caption, input);
            if (key === 'ForeColor' || key === 'BackColor') {
                const picker = document.createElement('input');
                picker.type = 'color';
                picker.value = value || (key === 'ForeColor' ? '#141414' : '#d4d0c8');
                picker.setAttribute('aria-label', key);
                picker.onchange = () => update(key, picker);
                row.append(picker);
            }
            fields.append(row);
        }
        function chooseTheme(value) {
            if (!F.themes.includes(value) || value === (form().props.Theme || 'VB6')) return;
            mutate(() => {
                if (value === 'VB6') delete form().props.Theme;
                else form().props.Theme = value;
            });
        }
        get('themes').onclick = e => chooseTheme(e.target.closest('[data-theme-choice]')?.dataset.themeChoice);
        function update(key, input) {
            const value = input.value;
            if (key === 'Theme') {
                chooseTheme(value);
                fields.querySelector('[data-prop="Theme"]')?.focus({ preventScroll: true });
                return;
            }
            const c = current();
            if (key === 'Name' && (!F.identifier.test(value) || model.controls.some(other => other !== c && other.name.toLowerCase() === value.toLowerCase()))) {
                input.value = c.name;
                note(word('nameError'));
                return;
            }
            const scroll = fields.scrollTop;
            mutate(() => {
                const field = { Left:'x', Top:'y', Width:'w', Height:'h' }[key];
                if (field) { c[field] = Math.trunc(Number(value)); bounds(c); }
                else if (key === 'Name') S.rename(model, c, value);
                else if (key === 'Caption') c.caption = value;
                else c.props[key] = value;
            });
            fields.scrollTop = scroll;
        }

        const tools = host.querySelector('.wb-fd-list');
        const mime = 'application/x-wasbas-control';
        tools.ondragstart = e => {
            const b = e.target.closest('[data-tool]');
            if (!b) return;
            e.dataTransfer.setData(mime, b.dataset.tool);
            e.dataTransfer.effectAllowed = 'copy';
        };
        work.ondragover = e => {
            const target = e.target.closest('.wbf-client');
            if (!target || !e.dataTransfer.types.includes(mime)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            target.classList.add('wb-fd-over');
        };
        work.ondragleave = e => e.target.closest('.wbf-client')?.classList.remove('wb-fd-over');
        work.ondrop = e => {
            const target = e.target.closest('.wbf-client');
            if (!target || !e.dataTransfer.types.includes(mime)) return;
            e.preventDefault();
            target.classList.remove('wb-fd-over');
            const rect = target.getBoundingClientRect();
            const start = Number(target.parentElement.dataset.formIndex);
            if (start !== first()) { index = start; render(); }
            insert(e.dataTransfer.getData(mime), e.clientX - rect.left, e.clientY - rect.top);
        };
        tools.onclick = e => {
            const kind = e.target.closest('[data-tool]')?.dataset.tool;
            const start = first();
            const offset = ((end(start) - start) % 10) * 16;
            if (kind) insert(kind, offset, offset);
        };
        work.onpointerdown = e => {
            if (!model || e.button !== 0 || drag) return;
            const windowNode = e.target.closest('[data-form-index]');
            const start = windowNode ? Number(windowNode.dataset.formIndex) : first();
            const size = e.target.dataset.size || '';
            const title = e.target.closest('.wbf-title');
            const i = Number(e.target.closest('[data-index]')?.dataset.index ?? start);
            if (start !== first()) { index = i; render(); }
            else if (i !== index) select(i);
            work.focus({ preventScroll:true });
            if (isForm(current()) && !size && !title) return;
            drag = { id:e.pointerId, size, before:snapshot(), x:e.clientX, y:e.clientY };
            work.setPointerCapture(e.pointerId);
        };
        work.onpointermove = e => {
            if (!drag || drag.id !== e.pointerId) return;
            const initial = drag.before.model.controls[index];
            const c = current();
            const dx = grid(e.clientX - drag.x), dy = grid(e.clientY - drag.y);
            Object.assign(c, initial);
            if (!drag.size) {
                c.x += dx;
                c.y += dy;
            } else {
                if (drag.size.includes('e')) c.w += dx;
                if (drag.size.includes('s')) c.h += dy;
                if (drag.size.includes('w')) { const n = Math.min(c.w - 8, dx); c.w -= n; c.x += n; }
                if (drag.size.includes('n')) { const n = Math.min(c.h - 8, dy); c.h -= n; c.y += n; }
            }
            if (isForm(c) && drag.size) {
                const stop = end(index);
                const children = structuredClone(drag.before.model.controls.slice(index + 1, stop));
                model.controls.splice(index + 1, children.length, ...children);
            }
            bounds(c);
            if (!isForm(c)) {
                const wrap = sheet.children[index - first() - 1];
                position(wrap, c);
                wrap.firstChild.style.width = c.w + 'px';
                wrap.firstChild.style.height = c.h + 'px';
            } else {
                place(frame, c);
                sheet.style.width = c.w + 'px';
                sheet.style.height = c.h + 'px';
            }
            status(c);
        };
        function endDrag(e) {
            if (!drag || drag.id !== e.pointerId) return;
            const { before } = drag;
            drag = null;
            if (e.type !== 'pointerup') { model = before.model; render(); return; }
            if (JSON.stringify(before.model) !== JSON.stringify(model)) commit(before);
        }
        work.onpointerup = work.onpointercancel = work.onlostpointercapture = endDrag;
        work.ondblclick = e => { if (!e.target.dataset.size) hook(); };
        work.onkeydown = e => {
            if (drag) return;
            if (e.key === 'Enter') { e.preventDefault(); hook(); return; }
            if ((e.ctrlKey || e.metaKey) && ['z','y','d'].includes(e.key.toLowerCase())) {
                e.preventDefault();
                get(e.key.toLowerCase() === 'd' ? 'copy' : e.key.toLowerCase() === 'z' && !e.shiftKey ? 'undo' : 'redo').click();
                return;
            }
            if (e.key === 'Delete') { e.preventDefault(); remove(); return; }
            const delta = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
            if (!delta || F.components[current().kind]) return;
            e.preventDefault();
            const step = e.ctrlKey || !snap ? 1 : 8;
            mutate(() => {
                const c = current();
                c[e.shiftKey ? 'w':'x'] += delta[0] * step;
                c[e.shiftKey ? 'h':'y'] += delta[1] * step;
                bounds(c);
            });
        };
        picker.onchange = () => {
            index = Number(picker.value);
            render();
            frame.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            work.focus({ preventScroll: true });
        };
        get('addWindow').onclick = createWindow;
        objects.onchange = () => select(Number(objects.value));
        get('edit').onclick = hook;
        get('grid').onclick = () => { snap = !snap; render(); };
        get('undo').onclick = () => restore(undo, redo);
        get('redo').onclick = () => restore(redo, undo);
        get('remove').onclick = remove;
        get('copy').onclick = () => { const c = current(); insert(c.kind, c.x + 16, c.y + 16, c); };
        get('demo').onclick = () => mutate(() => {
            const theme = form().props.Theme;
            model = S.parse(S.template(true));
            if (theme) form().props.Theme = theme;
            index = 0;
        });
        for (const action of ['front','back']) get(action).onclick = () => mutate(() => {
            const start = first();
            const target = action === 'front' ? end(start) - 1 : start + 1;
            const c = model.controls.splice(index, 1)[0];
            index = target;
            model.controls.splice(index, 0, c);
        });
        for (const action of ['tools','properties']) get(action).onclick = () => {
            host.dataset.panel = host.dataset.panel === action ? '' : action;
        };
        return { open, reset, dispose: reset };
    }
    IDE.createDesigner = createDesigner;
})();
