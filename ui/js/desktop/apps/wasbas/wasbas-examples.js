/* WasBas examples panel: the demo gallery in the left column (Part 0 §8.4). It lists GET /api/wasbas/examples?lang=
   as buttons with title and description and, on click, fetches GET /api/wasbas/examples/<id>?lang= and hands the body
   to onOpen as an in-memory preview. Expansion preferences are local to the browser. */
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    let serial = 0;
    const groups = {
        gui: ['wavescope', 'orbitlab', 'stepgrid'],
        music: ['velvetkeys', 'nighttrain', 'coppertide', 'arcadefx', 'voicelink'],
        sprites: ['koigarden', 'prismpass', 'silksky'],
        network: ['webjson', 'webxml', 'socketlab'],
        performance: ['pulse', 'swarm', 'cascade'],
        games: ['snake', 'catcher', 'breaker', 'cave', 'adventure', 'glowdigger'],
        world: ['orrery', 'neoncity', 'voxelflight', 'raytracer'],
        graphics: ['mandelbrot', 'life', 'stargarden', 'zxspectrum'],
        retro: [],
        algorithms: ['primes', 'hanoi', 'queens', 'sortlab', 'pidigits', 'calc']
    };

    function category(example) {
        if (example.id.startsWith('qb-')) return 'retro';
        if (example.tags?.includes('network')) return 'network';
        if (example.tags?.includes('gui')) return 'gui';
        return Object.keys(groups).find(key => groups[key].includes(example.id)) || 'graphics';
    }

    // The house translator inserts {{name}}; the WasBas texts use {name}. fill handles both.
    function fill(text, vars) {
        let out = String(text);
        for (const [name, value] of Object.entries(vars || {})) out = out.split('{{' + name + '}}').join(String(value)).split('{' + name + '}').join(String(value));
        return out;
    }

    function createExamples(host, options) {
        const opts = options || {};
        const api = opts.api;
        const rawT = typeof opts.t === 'function' ? opts.t : key => key;
        const t = (key, vars) => fill(rawT(key, vars), vars);
        const lang = String(opts.lang || 'en');
        const onOpen = typeof opts.onOpen === 'function' ? opts.onOpen : () => {};
        const titleKey = opts.readonly ? 'wasbas.examples.preview_title' : 'wasbas.examples.open_title';
        const uid = 'wb-examples-' + (++serial);
        const controller = new AbortController();
        let seq = 0;
        let disposed = false;
        let busy = false;

        host.classList.add('wb-examples');
        const head = document.createElement('div');
        head.className = 'wb-side-head';
        const title = document.createElement('h2');
        title.className = 'wb-side-title';
        title.id = uid + '-title';
        title.textContent = t('wasbas.examples.heading');
        head.append(title);
        const note = document.createElement('p');
        note.className = 'wb-side-note';
        note.dataset.wb = 'examples-status';
        note.setAttribute('role', 'status');
        const list = document.createElement('div');
        list.className = 'wb-groups';
        list.dataset.wb = 'examples';
        list.setAttribute('aria-labelledby', title.id);
        host.replaceChildren(head, note, list);

        function setNote(text, kind) {
            note.textContent = text || '';
            note.hidden = !text;
            if (kind) note.dataset.kind = kind;
            else delete note.dataset.kind;
        }

        function item(example) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'wb-item';
            button.dataset.wb = 'example';
            button.dataset.id = String(example.id);
            const name = String(example.title || example.id);
            button.title = t(titleKey, { title: name });
            const label = document.createElement('span');
            label.className = 'wb-item-title';
            label.textContent = name;
            button.append(label);
            if (example.description) {
                const desc = document.createElement('span');
                desc.className = 'wb-item-desc';
                desc.textContent = String(example.description);
                button.title += '\n' + desc.textContent;
                button.append(desc);
            }
            const li = document.createElement('li');
            li.append(button);
            return li;
        }

        async function refresh() {
            const token = ++seq;
            list.replaceChildren();
            setNote(t('wasbas.examples.loading'));
            let body;
            try {
                body = await api('/api/wasbas/examples?lang=' + encodeURIComponent(lang));
            } catch (err) {
                if (token === seq && !disposed) setNote(t('wasbas.examples.load_failed'), 'error');
                return;
            }
            if (token !== seq || disposed) return;
            const examples = (Array.isArray(body && body.examples) ? body.examples : []).filter(example => example && example.id)
                .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
            if (!examples.length) {
                setNote(t('wasbas.examples.empty'));
                return;
            }
            setNote('');
            for (const key of Object.keys(groups)) {
                const members = examples.filter(example => category(example) === key);
                if (!members.length) continue;
                const group = document.createElement('details');
                group.dataset.group = key;
                const heading = document.createElement('summary');
                const count = document.createElement('span');
                heading.textContent = t('wasbas.group.' + key);
                count.textContent = String(members.length);
                heading.append(count);
                const rows = document.createElement('ul');
                rows.className = 'wb-list';
                rows.replaceChildren(...members.map(item));
                group.append(heading, rows);
                const storeKey = 'aurago.wasbas.group.' + key;
                group.dataset.expanded = opts.readStore(storeKey) || (key === 'gui' ? '1' : '0');
                group.open = group.dataset.expanded === '1';
                group.ontoggle = () => {
                    if (group.dataset.filtered || group.open === (group.dataset.expanded === '1')) return;
                    group.dataset.expanded = group.open ? '1' : '0';
                    opts.writeStore(storeKey, group.dataset.expanded);
                };
                list.append(group);
            }
        }

        async function open(button, play = false) {
            const id = button.dataset.id;
            if (!id || busy || disposed) return;
            busy = true;
            button.setAttribute('aria-busy', 'true');
            let detail = null;
            try {
                detail = await api('/api/wasbas/examples/' + encodeURIComponent(id) + '?lang=' + encodeURIComponent(lang));
            } catch (err) {
                if (!disposed) setNote(t('wasbas.examples.load_failed'), 'error');
            }
            try {
                if (detail && !disposed) await onOpen(detail, play);
            } catch (err) {
                console.warn('WasBas example open failed', err);
            } finally {
                busy = false;
                button.removeAttribute('aria-busy');
            }
        }

        list.addEventListener('click', event => {
            const button = event.target instanceof Element ? event.target.closest('[data-wb="example"]') : null;
            if (button && list.contains(button)) open(button);
        }, { signal: controller.signal });

        function dispose() {
            disposed = true;
            seq++;
            controller.abort();
            host.replaceChildren();
            host.classList.remove('wb-examples');
        }

        function showcase() {
            const button = list.querySelector('[data-id="pulse"]');
            if (button) return open(button, true);
        }
        return { refresh, showcase, dispose };
    }

    IDE.createExamples = createExamples;
})();
