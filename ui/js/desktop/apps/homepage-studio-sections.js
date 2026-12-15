/* Section library of the Homepage Studio builder: category chips, search, live thumbnails, insertion by
   click, by drag (drag.startPalette) and through a floating panel next to a "+" button (openAt).
   The presets themselves live in homepage-studio-presets.js.

   Thumbnails use the technique of the template gallery: a scaled shadow DOM frame that renders the real page
   renderer with the current page colours and fonts. They are painted lazily, when a tile comes near the
   viewport, and at most once per theme state. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const Ic = window.HomepageStudioIcons;
    const esc = B.esc;
    const FRAME = 1280;
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

    function create(ed, container) {
        const Presets = window.HomepageStudioPresets;
        const presets = Presets ? Presets.list : [];
        const categories = Presets ? Presets.categories : [];
        const label = key => ed.label(key);
        const life = new AbortController();
        const { signal } = life;
        const lists = new Set();
        const offs = [];
        let panel = null, restyleTimer = 0, fitFrame = 0, closedAt = 0, closedFor = -1, disposed = false;

        // ---- thumbnails ---------------------------------------------------------------------------
        const themeKey = () => {
            const p = ed.state.page;
            return p ? [p.paper, p.ink, p.accent, p.autoInk, p.font, p.headingFont ?? '', p.width, p.lang].join('|') : '';
        };
        const frameWidth = () => Math.max(FRAME, (ed.state.page?.width || 0) + 160);
        // The sample page wears the colours and fonts of the page being edited.
        function samplePage(blocks) {
            const p = ed.state.page;
            const page = { title: '', description: '', lang: p.lang, paper: p.paper, ink: p.ink, accent: p.accent, autoInk: p.autoInk,
                font: p.font, width: p.width, blocks };
            if (p.headingFont != null) page.headingFont = p.headingFont;
            return page;
        }

        const pending = new Set();
        function fit(shot) {
            const frame = shot.firstElementChild;
            if (!frame?.shadowRoot || !shot.clientWidth) return;
            const scale = shot.clientWidth / Number(frame.dataset.width);
            frame.style.transform = 'scale(' + scale + ')';
            const height = Math.ceil(frame.offsetHeight * scale);
            if (height > 0 && shot.style.height !== height + 'px') shot.style.height = height + 'px';
        }
        // Resizing children inside the observation pass would loop, so it waits for the next frame.
        const sizes = new ResizeObserver(entries => {
            for (const { target } of entries) pending.add(target);
            if (!fitFrame) {
                fitFrame = requestAnimationFrame(() => {
                    fitFrame = 0;
                    for (const shot of pending) fit(shot);
                    pending.clear();
                });
            }
        });

        function paint(tile) {
            const page = ed.state.page, key = themeKey();
            if (!page || !tile.visible || tile.key === key || disposed) return;
            let sample;
            try { sample = samplePage(tile.preset.build(ed.label, page)); } catch (_) { return; }
            const frame = document.createElement('div');
            frame.className = 'hps-frame';
            frame.style.width = frameWidth() + 'px';
            frame.dataset.width = frameWidth();
            frame.lang = page.lang;
            frame.inert = true;
            // designCSS(page, true): no entrance, hover or sticky rules, which would depend on the sidebar's scroll position.
            frame.attachShadow({ mode: 'open' }).innerHTML = '<style>' + B.styles + B.designCSS(sample, true) + '</style>' + B.render(sample);
            tile.shot.replaceChildren(frame);
            tile.key = key;
            fit(tile.shot);
        }

        // ---- insertion ----------------------------------------------------------------------------
        // After the selected top-level section, otherwise at the end.
        function defaultIndex() {
            const { page, paths, slot } = ed.state;
            const first = parseInt(paths.length ? paths[paths.length - 1] : slot, 10);
            return Number.isInteger(first) ? Math.min(first + 1, page.blocks.length) : page.blocks.length;
        }

        function insert(preset, index) {
            if (!ed.canEdit()) return false;
            const blocks = preset.build(ed.label, ed.state.page);
            const at = clamp(index, 0, ed.state.page.blocks.length);
            const ok = ed.commit(page => {
                page.blocks.splice(at, 0, ...blocks);
                Object.assign(ed.state, { paths: [String(at)], slot: '', group: '' });
            }, { scroll: true });
            if (ok) {
                ed.canvas?.reveal?.(String(at));
                // On a narrow shell the library is a drawer over the stage.
                if (ed.shell.dataset.panel === 'blocks') ed.act?.('blocks');
            }
            return ok;
        }

        // ---- a list of tiles (sidebar and floating panel) ------------------------------------------
        // opts: { search: boolean, scroller: Element, pick(preset), drag(event, preset) }
        function makeList(host, opts) {
            const own = new AbortController();
            const tiles = [];
            let category = '', query = '';
            const chips = ['', ...categories].map(id =>
                `<button type="button" class="hps-chip" data-cat="${id}" aria-pressed="false">${esc(label(id ? 'cat_' + id : 'sec_all'))}</button>`).join('');
            host.innerHTML = (opts.search ? `<input type="search" class="hps-search" placeholder="${esc(label('sec_search'))}" aria-label="${esc(label('sec_search'))}">` : '') +
                `<div class="hps-chips" role="group" aria-label="${esc(label('sec_chips'))}">${chips}</div>` +
                '<div class="hps-grid"></div>' +
                `<p class="hps-empty" hidden>${esc(label('sec_empty'))}</p>`;
            const grid = host.querySelector('.hps-grid');
            const empty = host.querySelector('.hps-empty');
            const search = host.querySelector('.hps-search');

            const seen = new IntersectionObserver(entries => {
                for (const { target, isIntersecting } of entries) {
                    const tile = tiles.find(t => t.el === target);
                    if (!tile) continue;
                    tile.visible = isIntersecting;
                    if (isIntersecting) paint(tile);
                }
            }, { root: opts.scroller || null, rootMargin: '240px 0px' });

            for (const preset of presets) {
                const name = label('sec_' + preset.id);
                const el = document.createElement('button');
                el.type = 'button';
                el.className = 'hps-tile';
                el.dataset.preset = preset.id;
                el.dataset.cat = preset.cat;
                el.title = label('sec_hint');
                el.setAttribute('aria-label', label('sec_insert') + ': ' + name);
                el.innerHTML = `<span class="hps-shot" aria-hidden="true"></span><span class="hps-name">${esc(name)}</span>`;
                grid.append(el);
                const tile = { el, shot: el.firstElementChild, preset, key: '', visible: false,
                    text: (name + ' ' + label('cat_' + preset.cat)).toLocaleLowerCase() };
                tiles.push(tile);
                seen.observe(el);
                sizes.observe(tile.shot);
            }

            function filter() {
                let shown = 0;
                const q = query.toLocaleLowerCase().trim();
                for (const tile of tiles) {
                    const show = (!category || tile.preset.cat === category) && (!q || tile.text.includes(q));
                    tile.el.hidden = !show;
                    if (show) shown++;
                }
                empty.hidden = shown > 0;
                for (const chip of host.querySelectorAll('.hps-chip')) chip.setAttribute('aria-pressed', String(chip.dataset.cat === category));
            }

            host.addEventListener('click', e => {
                const chip = e.target.closest('.hps-chip');
                if (chip) { category = chip.dataset.cat; filter(); return; }
                const el = e.target.closest('.hps-tile');
                if (!el || ed.drag?.consumeClick?.()) return;
                opts.pick(tiles.find(t => t.el === el).preset);
            }, { signal: own.signal });
            host.addEventListener('pointerdown', e => {
                const el = e.target.closest('.hps-tile');
                if (!el || e.button !== 0 || !ed.canEdit() || !ed.drag) return;
                opts.drag(e, tiles.find(t => t.el === el).preset);
            }, { signal: own.signal });
            search?.addEventListener('input', () => { query = search.value; filter(); }, { signal: own.signal });
            filter();

            const list = {
                setQuery(value) { query = value; filter(); },
                // The theme changed: repaint what is on screen, the rest repaints when it comes near.
                restyle() { for (const tile of tiles) if (tile.visible) paint(tile); },
                focus() { (search || host.querySelector('.hps-chip')).focus({ preventScroll: true }); },
                dispose() {
                    own.abort();
                    seen.disconnect();
                    for (const tile of tiles) sizes.unobserve(tile.shot);
                    lists.delete(list);
                }
            };
            lists.add(list);
            return list;
        }

        // ---- sidebar ------------------------------------------------------------------------------
        container.innerHTML = `<h4 class="hps-head">${esc(label('sections'))}</h4><div class="hps-host"></div>`;
        const side = makeList(container.querySelector('.hps-host'), {
            scroller: container.closest('.hpb-blocks'),
            pick: preset => insert(preset, defaultIndex()),
            drag: (e, preset) => ed.drag.startPalette(e, () => ({ from: 'new', blocks: preset.build(ed.label, ed.state.page), section: true }))
        });
        // The builder's search field serves the library as well.
        ed.shell.addEventListener('input', e => {
            if (e.target.hasAttribute?.('data-search')) side.setQuery(e.target.value);
        }, { signal });

        // ---- floating panel ----------------------------------------------------------------------------
        function closePanel(restore) {
            if (!panel) return;
            const { el, list, opener, stop, index } = panel;
            panel = null;
            stop.abort();
            list.dispose();
            el.remove();
            closedAt = performance.now();
            closedFor = index;
            if (!restore) return;
            if (opener?.isConnected) opener.focus({ preventScroll: true });
            else if (ed.state.path) ed.canvas?.focus?.(ed.state.path);
        }

        function openAt(index) {
            if (disposed || !ed.canEdit() || !ed.state.page) return;
            // A click on the "+" that closed the panel must not open it again.
            if (performance.now() - closedAt < 250 && closedFor === index) return;
            closePanel(false);
            const at = clamp(Number(index) || 0, 0, ed.state.page.blocks.length);
            const stop = new AbortController();
            const el = document.createElement('div');
            el.className = 'hps-panel';
            el.setAttribute('role', 'dialog');
            el.setAttribute('aria-label', label('sec_title'));
            el.innerHTML = `<header><h3>${esc(label('sec_title'))}</h3><button type="button" class="hps-close" aria-label="${esc(label('close'))}" title="${esc(label('close'))}">${Ic.svg('x')}</button></header><div class="hps-scroll"><div class="hps-host"></div></div>`;
            const opener = document.activeElement;
            const anchor = ed.shell.querySelector('.hpb-plus[data-gap="' + at + '"]');
            ed.shell.append(el);
            const scroller = el.querySelector('.hps-scroll');
            const list = makeList(el.querySelector('.hps-host'), {
                search: true,
                scroller,
                pick(preset) { closePanel(false); insert(preset, at); },
                drag(e, preset) { ed.drag.startPalette(e, () => ({ from: 'new', blocks: preset.build(ed.label, ed.state.page), section: true })); }
            });
            panel = { el, list, opener, stop, index: at };

            // The panel stays on the stage (below the top bar) and opens on the side of the "+" with more room.
            const bounds = ed.shell.getBoundingClientRect();
            const stage = ed.q('.hpb-stage').getBoundingClientRect();
            const near = anchor ? anchor.getBoundingClientRect() : { left: stage.left + stage.width / 2, width: 0, top: stage.top + 56, bottom: stage.top + 56 };
            const margin = 8, gap = 10;
            const roomBelow = stage.bottom - near.bottom - gap - margin, roomAbove = near.top - stage.top - gap - margin;
            const below = roomBelow >= 480 || roomBelow >= roomAbove;
            const width = Math.min(440, stage.width - 2 * margin);
            el.style.width = width + 'px';
            el.style.maxHeight = Math.max(160, Math.min(580, stage.height - 2 * margin, below ? roomBelow : roomAbove)) + 'px';
            const height = el.offsetHeight;
            const left = clamp(near.left + near.width / 2 - width / 2, stage.left + margin, stage.right - width - margin);
            const top = clamp(below ? near.bottom + gap : near.top - gap - height, stage.top + margin, stage.bottom - height - margin);
            el.style.left = left - bounds.left + 'px';
            el.style.top = top - bounds.top + 'px';

            // The panel keeps its keys to itself: the editor's shortcuts must not see typing in the search field.
            el.addEventListener('keydown', e => {
                e.stopPropagation();
                if (e.key !== 'Escape') return;
                e.preventDefault();
                closePanel(true);
            }, { signal: stop.signal });
            el.querySelector('.hps-close').addEventListener('click', () => closePanel(true), { signal: stop.signal });
            document.addEventListener('pointerdown', e => {
                if (!el.contains(e.target)) closePanel(false);
            }, { capture: true, signal: stop.signal });
            list.focus();
        }

        // A drag that starts in the panel uses the stage as its target: let the pointer through and close afterwards.
        offs.push(ed.on('gesture', ({ active }) => {
            if (!panel) return;
            if (active) panel.el.classList.add('is-dragging');
            else closePanel(false);
        }));
        // Indices and selection change under the panel.
        offs.push(ed.on('commit', () => closePanel(false)));

        // ---- theme state ----------------------------------------------------------------------------
        let lastKey = themeKey();
        function schedule() {
            const key = themeKey();
            if (key === lastKey) return;
            lastKey = key;
            clearTimeout(restyleTimer);
            // Colour sliders commit on every input event: wait for the pointer to rest.
            restyleTimer = setTimeout(() => { for (const list of lists) list.restyle(); }, 160);
        }
        for (const type of ['draw', 'commit']) offs.push(ed.on(type, schedule));

        return {
            // Called by the builder when the library becomes visible.
            refresh() { schedule(); for (const list of lists) list.restyle(); },
            openAt,
            close: () => closePanel(false),
            dispose() {
                if (disposed) return;
                closePanel(false);
                disposed = true;
                life.abort();
                clearTimeout(restyleTimer);
                cancelAnimationFrame(fitFrame);
                for (const list of [...lists]) list.dispose();
                sizes.disconnect();
                for (const off of offs) if (typeof off === 'function') off();
                container.replaceChildren();
            }
        };
    }

    window.HomepageStudioSections = { create, get presets() { return window.HomepageStudioPresets ? window.HomepageStudioPresets.list : []; } };
})();
