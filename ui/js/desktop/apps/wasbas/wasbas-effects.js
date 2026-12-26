// The generated commands and the sandbox read the same tuples. Only preset indices
// and numbers cross the frame boundary. No user source or project store is loaded.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const common = 'fire sparkles lightning explosion spellcast smoke fireworks portal shockwave healing ';
    const names = [
        (common + 'rain snow confetti bubbles hearts slash laser muzzleflash comet fireflies aurora plasma nebula ripple sunburst vortex hologram frost toxic eclipse ' +
            'blur motionblur zoomblur spinblur transform smudge swirl pinch bulge wave ripplewarp heatwave frostedglass pixelate mirror kaleidoscope shear squeeze tunnel slices').split(' '),
        (common + 'meteorshower blizzard crystalburst fountain spiritwisps tornado orbitalstrike thruster meteor galaxy northernlights reactor supernova waterfall lightpillars singularity forcefield icespikes lavageyser wormhole').split(' ')
    ];
    const defaults = world => [1, world ? 0 : 320, world ? 0 : 180, 0, world ? 1 : 110, -1, -1, 1, 1, 0, 1, 1];

    const maxLayers = 8;
    const keyFor = world => 'aurago.wasbas.effects.v1.' + (world ? '3d' : '2d');
    const mixName = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]{0,39}$/u;
    const isLens = v => v[0] > 30;
    // Keep this editable recipe in sync with Fx_SolarTide in Glassworks.
    const solarTide = { name: 'SolarTide', layers: [
        [2, 320, 180, 0, 132, -1, 0xffda79, 0.6, 0.75, 0, 0.85, 7],
        [37, 320, 180, 0, 169, -1, -1, 0.85, 0.67, 0, 1, 1],
        [41, 320, 180, 0, 149, -1, -1, 0.46, 0.52, 0, 0.65, 1]
    ] };

    function validLayer(world, v) {
        return Array.isArray(v) && v.length === 12 && v.every(Number.isFinite) &&
            Number.isInteger(v[0]) && v[0] >= 1 && v[0] <= names[+world].length &&
            (world ? Math.abs(v[1]) <= 2 && Math.abs(v[2]) <= 1.4 && Math.abs(v[3]) <= 2 && v[4] >= 0.05 && v[4] <= 2.5 :
                v[1] >= 0 && v[1] <= 640 && v[2] >= 0 && v[2] <= 360 && v[3] === 0 && v[4] >= 1 && v[4] <= 320) &&
            (v[5] === -1 || (v[5] >= 0 && v[5] <= 1.49)) && Number.isInteger(v[6]) && v[6] >= -1 && v[6] <= 0xffffff &&
            v[7] >= 0 && v[7] <= 4 && v[8] >= 0 && v[8] <= 4 && Math.abs(v[9]) <= 180 &&
            v[10] >= 0 && v[10] <= 1 && Number.isInteger(v[11]) && v[11] >= 0 && v[11] <= 9999;
    }

    function readMixes(world, raw) {
        if (!raw) return [];
        try {
            const items = JSON.parse(raw);
            if (Array.isArray(items) && items.length <= 64 && items.every(m =>
                m && typeof m.name === 'string' && mixName.test(m.name) &&
                Array.isArray(m.layers) && m.layers.length && m.layers.length <= maxLayers &&
                m.layers.every(v => validLayer(world, v)))) return items;
        } catch { /* Leave unreadable storage intact. */ }
        return null;
    }

    function command(world, v, origin) {
        const args = v.slice(1);
        args[5] = isLens(v) || v[6] === -1 ? '-1' : '&H' + v[6].toString(16).toUpperCase().padStart(6, '0');
        if (origin) {
            for (let i = 0; i < (world ? 3 : 2); i++) {
                const delta = Math.round((v[i+1] - origin[i+1])*100) / 100;
                args[i] = 'xyz'[i] + (delta === 0 ? '' : (delta < 0 ? ' - ' : ' + ') + Math.abs(delta));
            }
        }
        if (!world) args.splice(2, 1);
        return (world ? 'Effect3D' : 'Effect2D') + ' "' + names[+world][v[0] - 1] + '", ' + args.join(', ');
    }

    // Keep saved mixes portable. A call at the cursor and a private procedure at
    // module scope travel together, including in an offline build with no IDE.
    function mixSource(world, layers, name, source) {
        if (!name && layers.length === 1) return { call: command(world, layers[0]) };
        const slug = (name || 'Mix').normalize('NFKD').replace(/\p{M}/gu, '')
            .replace(/[ .-]+/g, '_').replace(/[^a-zA-Z0-9_]/gu, ch => 'u' + ch.codePointAt(0).toString(16)).slice(0, 48);
        const args = world ? 'x As Double, y As Double, z As Double' : 'x As Double, y As Double';
        const body = layers.map(v => '    ' + command(world, v, layers[0])).join('\n');
        const base = 'Fx_' + slug;
        for (let n = 1; ; n++) {
            const id = n === 1 ? base : base + '_' + n;
            const call = id + ' ' + layers[0].slice(1, world ? 4 : 3).join(', ');
            const declaration = 'Private Sub ' + id + '(' + args + ')\n' + body + '\nEnd Sub';
            if (('\n' + source + '\n').includes('\n' + declaration + '\n')) return { call };
            if (!new RegExp('\\b' + id + '\\b', 'i').test(source)) return { call, declaration };
        }
    }

    function program(world) {
        const stage = world ? `Dim cam As Integer = CreateCamera(42)
PositionEntity cam, 1.15, 1.03, 3.95
LookAt cam, 0, 0, 0
WorldClearColor &H0A1020
WorldBloom 0.16, 0.32, 0.89
For j As Integer = -9 To 9
    Dim a As Integer = CreateCube()
    Dim b As Integer = CreateCube()
    PositionEntity a, j * 0.5, -1.32, 0
    PositionEntity b, 0, -1.32, j * 0.5
    ScaleEntity a, 0.007, 0.004, 9
    ScaleEntity b, 9, 0.004, 0.007
    EntityEmissive a, &H345588, 0.35
    EntityEmissive b, &H345588, 0.35
Next` : '';
        const grid = world ? '' : `Cls &H0A1020
    For j As Integer = 0 To 16
        Line j * 40, 0, j * 40, 360, &H101B31
        Line 0, j * 40 + 20, 640, j * 40 + 20, &H101B31
    Next
    Circle 320, 180, 140, &H182743, False
    For j As Integer = 0 To UBound(v) Step 12
        If Val(v(j)) > 30 Then
            For stripe As Integer = -12 To 32
                Line stripe * 24, 0, stripe * 24 + 120, 360, &H277295
                Line 0, stripe * 24, 640, stripe * 24 - 110, &H204864
            Next
            Circle 255, 155, 64, &HE9675C
            Circle 383, 191, 55, &H189C96
            Circle 320, 180, 95, &HFFD692, False
            TextSize 42
            DrawText 245, 153, "WasBas", &HFFFFFF
            Exit For
        End If
    Next`;
        const draw = world ? 'Effect3D EffectName3D(CInt(Val(v(n)))), Val(v(n+1)), Val(v(n+2)), Val(v(n+3))' :
            'Effect2D EffectName2D(CInt(Val(v(n)))), Val(v(n+1)), Val(v(n+2))';
        return `Screen 640, 360
${stage}
Do
    Dim v() As String = Split(LoadData("fx"), " ")
    ${grid}
    For n As Integer = 0 To UBound(v) Step 12
        ${draw}, Val(v(n+4)), Val(v(n+5)), CInt(Val(v(n+6))), Val(v(n+7)), Val(v(n+8)), Val(v(n+9)), Val(v(n+10)), CInt(Val(v(n+11)))
    Next
    ${world ? 'RenderWorld cam' : ''}
    Flip
Loop
`;
    }

    IDE.effectCatalog = { names, defaults, command, program, mixSource, readMixes, solarTide };

    IDE.openEffects = function ({ root, api, t, esc, insert, onClose, readStore, writeStore, getSource }) {
        const dialog = document.createElement('dialog');
        const label = key => t('wasbas.effects.' + key);
        const text = key => esc(label(key));
        const get = selector => dialog.querySelector(selector);
        const button = (action, title, content) => '<button type="button" class="wb-btn" data-action="' + action +
            '" title="' + esc(title) + '" aria-label="' + esc(title) + '">' + (content || esc(title)) + '</button>';
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const fresh = world => {
            const v = defaults(world);
            if (reducedMotion) v[5] = 0.39;
            return v;
        };
        const drafts = [false, true].map(world => ({ layers: [fresh(world)], selected: 0, name: '' }));
        let world = false, runner = null, closed = false, values, controls, draft, mixes;
        dialog.className = 'wb-agent wb-fx';
        dialog.setAttribute('aria-label', label('title'));
        dialog.innerHTML = '<header><h2>' + text('title') + '</h2>' +
            '<div class="wb-views">' + button('2d', '2D') +
            button('distort', label('distort'), '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">' +
                '<path d="M1 6Q5 2 10 5T19 4 M1 11Q5 7 10 10T19 9 M1 16Q5 12 10 15T19 14"/></svg><span>' + text('distort') + '</span>') +
            button('3d', '3D') + '</div>' +
            '<select class="wb-select wb-fx-pick" aria-label="' + text('title') + '"></select>' +
            '<span class="wb-fill"></span>' + button('close', t('wasbas.form.close'), '×') + '</header>' +
            '<div class="wb-fx-work"><aside><input type="search" class="wb-select" placeholder="' +
            esc(t('wasbas.form.icon.search')) + '" aria-label="' + esc(t('wasbas.form.icon.search')) + '">' +
            '<div class="wb-fx-list"></div><p hidden>' + text('empty') + '</p></aside>' +
            '<section class="wb-fx-view"><div class="wb-fx-bar"><strong></strong><span class="wb-fill"></span>' +
            '<label><input type="checkbox" data-auto> ' + text('live') + '</label></div>' +
            '<div class="wb-fx-canvas"><div class="wb-fx-host" inert></div><div role="status"></div></div>' +
            '<div class="wb-fx-info"><span>640 × 360</span><span></span></div>' +
            '<div class="wb-fx-mixer"><div class="wb-fx-tools"><b>' + text('layers') + '</b><small></small>' +
            '<span class="wb-fill"></span>' + button('earlier', label('earlier'), '←') + button('later', label('later'), '→') +
            button('remove', t('wasbas.form.icon.remove'), '−') + button('add', label('add'), '+') + '</div>' +
            '<div class="wb-fx-track" role="group" aria-label="' + text('layers') + '"></div>' +
            '<div class="wb-fx-tools wb-fx-save"><input class="wb-select" data-name maxlength="40" aria-label="' + text('name') +
            '" placeholder="' + text('name') + '">' + button('save', t('wasbas.toolbar.save')) +
            '<select class="wb-select" data-mixes aria-label="' + text('mixes') + '"></select>' +
            button('forget', t('wasbas.form.icon.delete'), '×') + '</div>' +
            '<p class="wb-fx-message" aria-live="polite"></p></div></section>' +
            '<section class="wb-fx-controls"><div class="wb-fx-bar" data-label="' + text('distort') + '"><label><input type="checkbox" data-custom> ' +
            text('color') + '</label><input type="color" aria-label="' + text('color') + '"><span class="wb-fill"></span>' +
            button('reset', t('wasbas.form.reset'), '↺') + '</div><div class="wb-fx-sliders"></div></section></div>' +
            '<footer><div><code dir="ltr"></code><p></p></div><button type="button" class="wb-btn" data-variant="primary" data-action="insert">' +
            text('insert') + '</button></footer>';
        const list = get('.wb-fx-list'), pick = get('select'), search = get('[type=search]');
        const auto = get('[data-auto]'), custom = get('[data-custom]'), color = get('[type=color]');
        const host = get('.wb-fx-host'), status = get('[role=status]'), code = get('code');
        const action = name => get('[data-action="' + name + '"]');

        const title = get('[data-name]'), saved = get('[data-mixes]'), track = get('.wb-fx-track');
        const message = get('.wb-fx-message');
        const hint = () => label(isLens(values) ? 'hintLens' : world ? 'hint3d' : 'hint2d');
        const source = getSource();
        const generated = () => mixSource(world, draft.layers, title.value.trim(), source);

        function update() {
            values[5] = auto.checked ? -1 : Number(controls[5].range.value);
            values[6] = !isLens(values) && custom.checked ? parseInt(color.value.slice(1), 16) : -1;
            color.classList.toggle('wb-fx-muted', !custom.checked);
            draft.name = title.value;
            const selectedMix = saved.value === '@glassworks' ? solarTide : mixes?.find(m => m.name === saved.value);
            if (selectedMix && (selectedMix.name !== draft.name.trim() || JSON.stringify(selectedMix.layers) !== JSON.stringify(draft.layers))) {
                saved.value = '';
                action('forget').disabled = true;
                message.textContent = label('local');
            }
            code.textContent = generated().call;
            get('footer p').textContent = hint();
            get('.wb-fx-info span:last-child').textContent = values.slice(1, world ? 4 : 3).join('  /  ');
            runner?.updateEffect();
        }

        function showLayer(i) {
            draft.selected = i;
            values = draft.layers[i];
            const index = values[0], lens = isLens(values);
            dialog.dataset.lens = String(lens);
            action('2d').setAttribute('aria-pressed', String(!world && !lens));
            action('distort').setAttribute('aria-pressed', String(lens));
            action('3d').setAttribute('aria-pressed', String(world));
            if (list.dataset.mode !== (world ? '3d' : lens ? 'distort' : '2d')) catalogue();
            pick.value = String(index);
            const name = names[+world][index - 1];
            get('strong').textContent = name;
            for (const item of list.children) item.setAttribute('aria-pressed', String(Number(item.dataset.index) === index));
            list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
            track.replaceChildren();
            draft.layers.forEach((v, j) => {
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'wb-btn';
                chip.textContent = (j + 1) + '  ' + names[+world][v[0]-1];
                chip.setAttribute('aria-pressed', String(i === j));
                chip.onclick = () => showLayer(j);
                track.appendChild(chip);
            });
            track.children[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
            get('.wb-fx-tools small').textContent = draft.layers.length + ' / ' + maxLayers;
            action('earlier').disabled = i === 0;
            action('later').disabled = i === draft.layers.length - 1;
            action('remove').disabled = draft.layers.length === 1;
            action('add').disabled = draft.layers.length >= maxLayers;
            message.textContent = label('local');
            setupControls();
        }

        function setupControls() {
            controls = {};
            auto.checked = values[5] === -1;
            custom.checked = values[6] !== -1;
            color.value = custom.checked ? '#' + values[6].toString(16).padStart(6, '0') : '#62daff';
            const specs = [
                [4, label('size'), ...(world ? [0.05, 2.5, 0.05] : [1, 320, 1])],
                [7, label(isLens(values) ? 'strength' : 'density'), 0, 4, 0.01], [8, label('speed'), 0, 4, 0.01],
                [9, label('rotation'), -180, 180, 1], [10, label('opacity'), 0, 1, 0.01],
                [5, label('age'), 0, 1.49, 0.01], [11, label('seed'), 0, 9999, 1],
                [1, 'X', ...(world ? [-2, 2, 0.01] : [0, 640, 1])],
                [2, 'Y', ...(world ? [-1.4, 1.4, 0.01] : [0, 360, 1])]
            ];
            if (world) specs.push([3, 'Z', -2, 2, 0.01]);
            const sliders = get('.wb-fx-sliders');
            sliders.replaceChildren();
            for (const [id, title, min, max, step] of specs) {
                const row = document.createElement('div');
                row.dataset.param = String(id);
                const attrs = ' min="' + min + '" max="' + max + '" step="' + step + '" aria-label="' + esc(title) + '"';
                row.innerHTML = '<span>' + esc(title) + '</span><input type="range"' + attrs + '><input type="number"' + attrs + '>';
                const [range, number] = row.querySelectorAll('input');
                controls[id] = { range, number };
                range.value = number.value = String(id === 5 && auto.checked ? 0.39 : values[id]);
                function change(fromRange) {
                    if (id === 5) auto.checked = false;
                    if (!fromRange) range.value = number.value;
                    if (fromRange) number.value = range.value;
                    values[id] = Number(range.value);
                    update();
                }
                range.oninput = () => change(true);
                number.oninput = () => { if (Number.isFinite(number.valueAsNumber)) change(false); };
                number.onchange = number.onblur = () => { number.value = range.value; };
                sliders.appendChild(row);
            }
            update();
        }

        function filter() {
            const query = search.value.toLowerCase().trim();
            let count = 0;
            for (const item of list.children) {
                item.hidden = !item.textContent.includes(query);
                if (!item.hidden) count++;
            }
            get('aside p').hidden = count > 0;
        }

        function select(index) {
            values[0] = index;
            showLayer(draft.selected);
        }

        function catalogue() {
            const lens = isLens(values);
            const mode = world ? '3d' : lens ? 'distort' : '2d';
            list.dataset.mode = mode;
            search.value = '';
            list.replaceChildren();
            pick.replaceChildren();
            const offset = lens ? 30 : 0;
            names[+world].slice(offset, lens ? 50 : 30).forEach((name, i) => {
                const index = offset + i + 1;
                const tile = document.createElement('button');
                tile.type = 'button';
                tile.dataset.index = String(index);
                const image = document.createElement('img');
                image.alt = '';
                image.src = '/img/wasbas-effects-' + mode + '.webp';
                image.style.transform = 'translate(' + (-20 * (i % 5)) + '%, ' + (-100 * Math.floor(i / 5) / (lens ? 4 : 6)) + '%)';
                const thumb = document.createElement('span');
                thumb.appendChild(image);
                tile.append(thumb, name);
                tile.onclick = () => select(index);
                list.appendChild(tile);
                pick.add(new Option(name, String(index)));
            });
            filter();
            list.scrollTop = 0;
        }

        function refreshMixes(name) {
            mixes = readMixes(world, readStore(keyFor(world)));
            saved.replaceChildren(new Option(label('mixes'), ''));
            if (!world) saved.add(new Option('Glassworks · Solar Tide', '@glassworks'));
            for (const mix of mixes || []) saved.add(new Option(mix.name, mix.name));
            saved.value = name || '';
            if (saved.selectedIndex < 0) saved.selectedIndex = 0;
            saved.disabled = world && !mixes?.length;
            action('forget').disabled = !saved.value;
            action('forget').textContent = '×';
            if (!mixes) message.textContent = label('unavailable');
        }

        function storeMix(remove) {
            const name = remove ? saved.value : title.value.trim();
            const items = readMixes(world, readStore(keyFor(world)));
            if (!items) return message.textContent = label('unavailable');
            if (!mixName.test(name)) {
                title.focus();
                return message.textContent = label('invalid');
            }
            if (remove) {
                const i = items.findIndex(m => m.name === name);
                if (i < 0) return refreshMixes();
                if (action('forget').textContent !== '✓') {
                    action('forget').textContent = '✓';
                    message.textContent = label('confirm') + ' · ' + name;
                    return;
                }
                items.splice(i, 1);
            } else {
                if (items.some(m => m.name.toLowerCase() === name.toLowerCase())) return message.textContent = label('exists');
                if (items.length >= 64) return message.textContent = label('full');
                items.push({ name, layers: draft.layers });
            }
            const raw = JSON.stringify(items);
            writeStore(keyFor(world), raw);
            if (readStore(keyFor(world)) !== raw) return message.textContent = label('unavailable');
            refreshMixes(remove ? '' : name);
            message.textContent = remove ? label('local') : t('wasbas.app.saved') + ' · ' + name;
        }

        function start(isWorld, lens = false) {
            runner?.dispose();
            runner = null;
            host.replaceChildren();
            world = isWorld;
            draft = drafts[+world];
            title.value = draft.name;
            if (!world && lens !== isLens(draft.layers[draft.selected])) {
                const match = draft.layers.findIndex(v => isLens(v) === lens);
                if (match >= 0) draft.selected = match;
                else if (lens) draft.layers[draft.selected][0] = 31;
            }
            showLayer(draft.selected);
            refreshMixes(title.value.trim());
            status.textContent = t('wasbas.run.building');
            status.hidden = false;
            const current = IDE.createRunner({
                host, api, t, effectValues: () => draft.layers.flat(),
                onStatus(state) {
                    if (runner === current && state === 'running') status.hidden = true;
                },
                onExit(info) {
                    if (closed || runner !== current) return;
                    status.hidden = false;
                    status.textContent = info.error?.message || info.detail || info.diagnostics?.[0]?.message || t('wasbas.run.ready_timeout');
                }
            });
            runner = current;
            current.run({ entry: 'main.bas', files: [{ path: 'main.bas', text: program(world) }], profile: 'release' });
        }

        function dispose() {
            if (closed) return;
            closed = true;
            runner?.dispose();
            runner = null;
            dialog.close();
            dialog.remove();
            onClose();
        }

        action('2d').onclick = () => { if (world) start(false); else if (isLens(values)) select(1); };
        action('distort').onclick = () => { if (world) start(false, true); else if (!isLens(values)) select(31); };
        action('3d').onclick = () => { if (!world) start(true); };
        action('close').onclick = dispose;
        action('reset').onclick = () => {
            const v = fresh(world);
            v[0] = values[0];
            draft.layers[draft.selected] = v;
            showLayer(draft.selected);
        };
        action('add').onclick = () => {
            if (draft.layers.length >= maxLayers) return;
            const v = fresh(world);
            v[0] = values[0] === 2 ? 1 : 2;
            v.splice(1, 3, ...values.slice(1, 4));
            draft.layers.splice(draft.selected + 1, 0, v);
            showLayer(draft.selected + 1);
        };
        action('remove').onclick = () => {
            if (draft.layers.length < 2) return;
            draft.layers.splice(draft.selected, 1);
            showLayer(Math.min(draft.selected, draft.layers.length - 1));
        };
        function move(step) {
            const i = draft.selected;
            if (!draft.layers[i + step]) return;
            draft.layers.splice(i + step, 0, draft.layers.splice(i, 1)[0]);
            showLayer(i + step);
        }
        action('earlier').onclick = () => move(-1);
        action('later').onclick = () => move(1);
        action('save').onclick = () => storeMix(false);
        action('forget').onclick = () => storeMix(true);
        action('forget').onblur = () => { action('forget').textContent = '×'; };
        title.oninput = update;
        saved.onchange = () => {
            const mix = saved.value === '@glassworks' ? solarTide : mixes?.find(m => m.name === saved.value);
            action('forget').disabled = !mix || mix === solarTide;
            if (!mix) return;
            draft.layers = mix.layers.map(v => v.slice());
            title.value = mix.name;
            showLayer(0);
        };
        action('insert').onclick = () => {
            const { call, declaration } = mixSource(world, draft.layers, title.value.trim(), getSource());
            dispose();
            insert(call, declaration);
        };
        auto.onchange = custom.onchange = update;
        color.oninput = () => { custom.checked = true; update(); };
        pick.onchange = () => select(Number(pick.value));
        search.oninput = filter;
        dialog.addEventListener('keydown', e => {
            e.stopPropagation();
            if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's')) e.preventDefault();
        });
        dialog.addEventListener('close', dispose);
        root.appendChild(dialog);
        dialog.showModal();
        start(false);
        return { dispose };
    };
})();
