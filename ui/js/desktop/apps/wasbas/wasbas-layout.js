// Window-local layout and library. Only explicit size choices survive the window.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const KEY = 'aurago.wasbas.layout.v1.';
    const clamp = (v, min, max) => Math.min(Math.max(min, v), max);

    function createLayout(root, { readStore, writeStore, showcase }) {
        const part = name => root.querySelector('[data-wb="' + name + '"]');
        const bar = root.querySelector('.wb-console-bar');
        const side = root.querySelector('.wb-side');
        const filter = part('filter');
        const ready = part('ready');
        const library = part('library');
        const feature = part('feature');
        const consoleButton = part('toggle-console');
        const views = ['code', 'design', 'split', 'preview'];
        const layouts = views.map(mode => part('view-' + mode));
        const meta = root.querySelector('.wb-meta');
        let split = clamp(Number(readStore(KEY + 'split')) || 52, 25, 75);
        let height = clamp(Number(readStore(KEY + 'console')) || 150, 88, 800);
        let view = 'split';
        // The console folds separately for the Design view, where it starts folded to leave room for the form.
        const folds = { design: true, other: false };
        const fold = () => view === 'design' ? 'design' : 'other';
        let small = false;
        let sideOpen = true;
        let overlayOpen = false;
        let dragging = null;
        let loaded = false;
        bar.append(meta);

        function display() {
            const width = root.clientWidth;
            const narrow = width < 1040;
            small = width < 700;
            const overlay = view === 'design' || (loaded ? narrow : width < 680);
            if (!overlay) overlayOpen = false;
            const visible = overlay ? overlayOpen : sideOpen;
            const mode = small && view === 'split' ? (root.dataset.runState === 'idle' ? 'code' : 'preview') : view;
            root.dataset.welcome = String(!loaded);
            root.dataset.view = mode;
            root.dataset.library = !visible ? 'hidden' : overlay ? 'overlay' : 'open';
            const folded = folds[fold()];
            root.dataset.folded = String(folded);
            side.hidden = !visible;
            library.setAttribute('aria-expanded', String(visible));
            layouts.forEach((button, index) => {
                button.hidden = small && views[index] === 'split';
                button.setAttribute('aria-pressed', String(mode === views[index]));
            });
            consoleButton.setAttribute('aria-expanded', String(!folded));
            const avail = Math.max(0, width - (visible && !overlay ? side.offsetWidth : 0) - 6);
            const min = Math.min(50, Math.max(25, Math.ceil(27500 / Math.max(1, avail))));
            const percent = clamp(split, min, 100 - min);
            const max = Math.max(88, Math.floor(root.clientHeight * 0.48));
            const pixels = clamp(height, 88, max);
            root.style.setProperty('--wb-cols', percent + 'fr 6px ' + (100 - percent) + 'fr');
            root.style.setProperty('--wb-console', folded ? '36px' : pixels + 'px');
            function range(handle, minValue, maxValue, now) {
                handle.setAttribute('aria-valuemin', minValue);
                handle.setAttribute('aria-valuemax', maxValue);
                handle.setAttribute('aria-valuenow', now);
            }
            range(part('divider'), min, 100 - min, percent);
            range(part('console-divider'), 88, max, pixels);
        }

        function mode(next) {
            view = next;
            overlayOpen = false;
            display();
        }
        function editor() {
            if (view === 'preview' || view === 'design') mode(small ? 'code' : 'split');
        }
        function project(open = true) {
            loaded = open;
            ready.hidden = false;
            part('fullscreen').disabled = true;
            mode('split');
        }
        function running() {
            mode(small || view === 'design' ? 'preview' : view === 'code' ? 'split' : view);
        }
        function built() {
            ready.hidden = true;
            part('fullscreen').disabled = false;
        }
        function unfold() {
            folds[fold()] = false;
            display();
        }
        function problems() {
            editor();
            unfold();
        }

        function resize(handle, horizontal) {
            function apply(value, save) {
                const n = Math.round(clamp(value, Number(handle.getAttribute('aria-valuemin')), Number(handle.getAttribute('aria-valuemax'))));
                if (horizontal) {
                    folds[fold()] = false;
                    height = n;
                } else split = n;
                if (save) writeStore(KEY + (horizontal ? 'console' : 'split'), String(n));
                display();
            }
            function move(event) {
                if (dragging !== handle || !handle.hasPointerCapture(event.pointerId)) return;
                const bounds = root.getBoundingClientRect();
                const left = root.querySelector('.wb-main').getBoundingClientRect().left;
                const value = horizontal ? bounds.bottom - event.clientY : (event.clientX - left) * 100 / (bounds.right - left);
                apply(value, false);
            }
            handle.onpointerdown = event => {
                if (event.button !== 0 || dragging) return;
                handle.setPointerCapture(event.pointerId);
                dragging = handle;
                root.dataset.dragging = 'true';
            };
            handle.onpointermove = move;
            handle.onlostpointercapture = () => {
                if (dragging !== handle) return;
                dragging = null;
                delete root.dataset.dragging;
                apply(horizontal ? height : split, true);
            };
            handle.ondblclick = () => apply(horizontal ? 150 : 52, true);
            handle.onkeydown = event => {
                const step = horizontal ? 20 : 5;
                const now = Number(handle.getAttribute('aria-valuenow'));
                const choices = { Home: Number(handle.getAttribute('aria-valuemin')), End: Number(handle.getAttribute('aria-valuemax')),
                    [horizontal ? 'ArrowUp' : 'ArrowRight']: now + step,
                    [horizontal ? 'ArrowDown' : 'ArrowLeft']: now - step };
                if (!Object.hasOwn(choices, event.key)) return;
                event.preventDefault();
                apply(choices[event.key], true);
            };
        }

        function search() {
            const terms = filter.value.trim().toLocaleLowerCase().split(/\s+/);
            let count = 0;
            for (const row of side.querySelectorAll('li')) {
                const button = row.querySelector('button');
                const heading = row.closest('details')?.querySelector('summary')?.firstChild?.textContent || '';
                const value = [button.textContent, button.dataset.id || button.dataset.root, heading].join(' ').toLocaleLowerCase();
                row.hidden = !terms.every(term => value.includes(term));
                if (!row.hidden) count++;
            }
            for (const group of side.querySelectorAll('details[data-group]')) {
                group.hidden = !group.querySelector('li:not([hidden])');
                if (filter.value.trim()) {
                    group.dataset.filtered = '1';
                    group.open = !group.hidden;
                } else if (group.dataset.filtered) {
                    delete group.dataset.filtered;
                    group.open = group.dataset.expanded === '1';
                }
            }
            part('no-results').hidden = !filter.value.trim() || !!count;
            const pulse = side.querySelector('[data-id="pulse"]');
            feature.hidden = !pulse;
            if (pulse) {
                feature.title = pulse.title;
                feature.disabled = pulse.getAttribute('aria-busy') === 'true';
            }
        }

        function dismiss(event) {
            if (root.dataset.library === 'overlay' && !side.contains(event.target) && !library.contains(event.target)) {
                overlayOpen = false;
                display();
            }
        }
        function escape(event) {
            if (event.key !== 'Escape' || root.dataset.library !== 'overlay' || (event.target === filter && filter.value)) return;
            overlayOpen = false;
            display();
            library.focus();
        }
        function showLibrary(show) {
            if (view === 'design' || root.clientWidth < (loaded ? 1040 : 680)) overlayOpen = show;
            else sideOpen = show;
            display();
            if (show) filter.focus();
        }
        library.onclick = () => showLibrary(side.hidden);
        part('browse').onclick = () => {
            showLibrary(true);
            filter.select();
        };
        part('start-project')?.addEventListener('click', () => part('new-project').click());
        feature.onclick = showcase;
        layouts.forEach((button, index) => { if (views[index] !== 'design') button.onclick = () => mode(views[index]); });
        consoleButton.onclick = () => { folds[fold()] = !folds[fold()]; display(); };
        bar.addEventListener('click', event => {
            if (event.target.closest('.wb-console-tab')) unfold();
        });
        root.addEventListener('pointerdown', dismiss);
        root.addEventListener('keydown', escape);
        filter.oninput = () => {
            search();
            root.querySelector('.wb-directory').scrollTop = 0;
        };
        filter.onkeydown = event => {
            if (event.key === 'Enter' && !event.isComposing) side.querySelector('[data-wb="projects"] li:not([hidden]) button, details[open] li:not([hidden]) button')?.click();
        };
        resize(part('divider'), false);
        resize(part('console-divider'), true);
        const size = new ResizeObserver(display);
        const list = new MutationObserver(search);
        size.observe(root);
        list.observe(side, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
        display();
        search();
        return {
            project, running, built, editor, problems, mode,
            dispose() { size.disconnect(); list.disconnect(); }
        };
    }

    IDE.createLayout = createLayout;
})();
