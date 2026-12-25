// The generated command and the sandbox read the same tuple. Only preset indices
// and numbers cross the frame boundary. No user source or project store is loaded.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const common = 'fire sparkles lightning explosion spellcast smoke fireworks portal shockwave healing ';
    const names = [
        (common + 'rain snow confetti bubbles hearts slash laser muzzleflash comet fireflies aurora plasma nebula ripple sunburst vortex hologram frost toxic eclipse').split(' '),
        (common + 'meteorshower blizzard crystalburst fountain spiritwisps tornado orbitalstrike thruster meteor galaxy northernlights reactor supernova waterfall lightpillars singularity forcefield icespikes lavageyser wormhole').split(' ')
    ];
    const defaults = world => [1, world ? 0 : 320, world ? 0 : 180, 0, world ? 1 : 110, -1, -1, 1, 1, 0, 1, 1];

    function command(world, v) {
        const args = v.slice(1);
        args[5] = v[6] === -1 ? '-1' : '&H' + v[6].toString(16).toUpperCase().padStart(6, '0');
        if (!world) args.splice(2, 1);
        return (world ? 'Effect3D' : 'Effect2D') + ' "' + names[+world][v[0] - 1] + '", ' + args.join(', ');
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
    Circle 320, 180, 140, &H182743, False`;
        const draw = world ? 'Effect3D EffectName3D(CInt(Val(v(0)))), Val(v(1)), Val(v(2)), Val(v(3))' :
            'Effect2D EffectName2D(CInt(Val(v(0)))), Val(v(1)), Val(v(2))';
        return `Screen 640, 360
${stage}
Do
    Dim v() As String = Split(LoadData("fx"), " ")
    ${grid}
    ${draw}, Val(v(4)), Val(v(5)), CInt(Val(v(6))), Val(v(7)), Val(v(8)), Val(v(9)), Val(v(10)), CInt(Val(v(11)))
    ${world ? 'RenderWorld cam' : ''}
    Flip
Loop
`;
    }

    IDE.effectCatalog = { names, defaults, command, program };

    IDE.openEffects = function ({ root, api, t, esc, insert, onClose }) {
        const dialog = document.createElement('dialog');
        const label = key => t('wasbas.effects.' + key);
        const text = key => esc(label(key));
        const get = selector => dialog.querySelector(selector);
        const button = (action, title, content) => '<button type="button" class="wb-btn" data-action="' + action +
            '" title="' + esc(title) + '" aria-label="' + esc(title) + '">' + (content || esc(title)) + '</button>';
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let world = false, runner = null, closed = false, values, controls;
        dialog.className = 'wb-agent wb-fx';
        dialog.setAttribute('aria-label', label('title'));
        dialog.innerHTML = '<header><h2>' + text('title') + '</h2>' +
            '<div class="wb-views">' + button('2d', '2D') + button('3d', '3D') + '</div>' +
            '<select class="wb-select wb-fx-pick" aria-label="' + text('title') + '"></select>' +
            '<span class="wb-fill"></span>' + button('close', t('wasbas.form.close'), '×') + '</header>' +
            '<div class="wb-fx-work"><aside><input type="search" class="wb-select" placeholder="' +
            esc(t('wasbas.form.icon.search')) + '" aria-label="' + esc(t('wasbas.form.icon.search')) + '">' +
            '<div class="wb-fx-list"></div><p hidden>' + text('empty') + '</p></aside>' +
            '<section class="wb-fx-view"><div class="wb-fx-bar"><strong></strong><span class="wb-fill"></span>' +
            '<label><input type="checkbox" data-auto> ' + text('live') + '</label></div>' +
            '<div class="wb-fx-canvas"><div class="wb-fx-host" inert></div><div role="status"></div></div>' +
            '<div class="wb-fx-info"><span>640 × 360</span><span></span></div></section>' +
            '<section class="wb-fx-controls"><div class="wb-fx-bar"><label><input type="checkbox" data-custom> ' +
            text('color') + '</label><input type="color" aria-label="' + text('color') + '"><span class="wb-fill"></span>' +
            button('reset', t('wasbas.form.reset'), '↺') + '</div><div class="wb-fx-sliders"></div></section></div>' +
            '<footer><div><code dir="ltr"></code><p></p></div><button type="button" class="wb-btn" data-variant="primary" data-action="insert">' +
            text('insert') + '</button></footer>';
        const list = get('.wb-fx-list'), pick = get('select'), search = get('[type=search]');
        const auto = get('[data-auto]'), custom = get('[data-custom]'), color = get('[type=color]');
        const host = get('.wb-fx-host'), status = get('[role=status]'), code = get('code');
        const action = name => get('[data-action="' + name + '"]');

        function update() {
            values[5] = auto.checked ? -1 : Number(controls[5].range.value);
            values[6] = custom.checked ? parseInt(color.value.slice(1), 16) : -1;
            color.classList.toggle('wb-fx-muted', !custom.checked);
            code.textContent = command(world, values);
            get('.wb-fx-info span:last-child').textContent = values.slice(1, world ? 4 : 3).join('  /  ');
            runner?.updateEffect();
        }

        function select(index) {
            values[0] = index;
            pick.value = String(index);
            const name = names[+world][index - 1];
            get('strong').textContent = name;
            for (const item of list.children) item.setAttribute('aria-pressed', String(Number(item.dataset.index) === index));
            const chosen = list.children[index - 1];
            if (chosen.offsetTop < list.scrollTop || chosen.offsetTop + chosen.offsetHeight > list.scrollTop + list.clientHeight) {
                chosen.scrollIntoView({ block: 'nearest' });
            }
            update();
        }

        function setupControls() {
            controls = {};
            auto.checked = !reducedMotion;
            custom.checked = false;
            color.value = '#62daff';
            const selected = values?.[0] || 1;
            values = defaults(world);
            values[0] = selected;
            const specs = [
                [4, label('size'), ...(world ? [0.05, 2.5, 0.05] : [1, 320, 1])],
                [7, label('density'), 0, 4, 0.05], [8, label('speed'), 0, 4, 0.05],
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
                range.value = number.value = String(id === 5 ? 0.39 : values[id]);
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

        function start(isWorld) {
            runner?.dispose();
            runner = null;
            host.replaceChildren();
            world = isWorld;
            values = null;
            setupControls();
            action('2d').setAttribute('aria-pressed', String(!world));
            action('3d').setAttribute('aria-pressed', String(world));
            get('footer p').textContent = label(world ? 'hint3d' : 'hint2d');
            search.value = '';
            list.replaceChildren();
            pick.replaceChildren();
            names[+world].forEach((name, i) => {
                const tile = document.createElement('button');
                tile.type = 'button';
                tile.dataset.index = String(i + 1);
                const image = document.createElement('img');
                image.alt = '';
                image.src = '/img/wasbas-effects-' + (world ? '3d' : '2d') + '.webp';
                image.style.transform = 'translate(' + (-20 * (i % 5)) + '%, ' + (-100 * Math.floor(i / 5) / 6) + '%)';
                const thumb = document.createElement('span');
                thumb.appendChild(image);
                tile.append(thumb, name);
                tile.onclick = () => select(i + 1);
                list.appendChild(tile);
                pick.add(new Option(name, String(i + 1)));
            });
            filter();
            list.scrollTop = 0;
            select(1);
            status.textContent = t('wasbas.run.building');
            status.hidden = false;
            const current = IDE.createRunner({
                host, api, t, effectValues: () => values,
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

        action('2d').onclick = () => { if (world) start(false); };
        action('3d').onclick = () => { if (!world) start(true); };
        action('close').onclick = dispose;
        action('reset').onclick = setupControls;
        action('insert').onclick = () => { const source = code.textContent; dispose(); insert(source); };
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
