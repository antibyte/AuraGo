// Left panel of the form designer: elements to drag or click in, and the structure of the active window.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const F = window.WasBasForms;
    const MOVE_TO_DRAG = 4;

    // Where long words of narrow tiles may break: '|' becomes a soft hyphen, '/' a break without a hyphen.
    const BREAKS = [
        'Kontroll|kästchen Options|feld Auswahl|liste Bild|rahmen Schalt|fläche Schiebe|regler Text|bereich Daten|quelle',
        'Ein|stellungen Sprach|ausgabe Bild|analyse Scroll|leiste Status|leiste Symbol|leiste Detail|liste Fort|schritt',
        'Mit|schrift Zahlen|feld Schwarz|glanz Futuris|tisch',
        'Afkryds|nings|felt Alternativ|knap Forma|teret Ind|stil|linger Trans|skrip|tion Live|for|bin|delse Web|anmod|ning',
        'Alternativ|knapp Rullnings|list Transkrip|tion Inställ|ningar Live|anslutning Forma|terad',
        'Avmerkings|boks Nedtrekks|liste Nett|fore|spørsel Transkrip|sjon Innstil|linger',
        'Keuze|rondje Selectie|vakje Afbeeldings|vak Schuif|regelaar Opge|maakte Dialoog|venster Afbeeldings|bron',
        'Spraak|uitvoer Gegevens|bron Instel|lingen Zaškrtá|vací Rozeví|rací Formáto|vaný sforma|towany przewi|jania',
        'szczegó|łowa Despla|za|miento Transcrip|ción Desple|gable rola|gem Tempori|zador Configu|rações Ferra|mentas',
        'desli|zante Connes|sione Scorri|mento Avanza|mento Imposta|zioni Trascri|zione Arbores|cence Trans|crip|tion',
        'Progres|sion Αναπτυσ|σόμενη Λεπτο|μερειών κατά|στασης Φουτουρι|στικό Futurysty|czny Högglans|svart',
        'チェック/ボックス スクロール/バー'
    ].join(' ').split(' ');
    const BY_WORD = new Map(BREAKS.map(entry => [entry.replace(/[|/]/g, ''), entry
        .replace(/\|/g, String.fromCharCode(173)).replace(/\//g, String.fromCharCode(8203))]));
    IDE.designerBreaks = text => String(text).split(' ').map(part => BY_WORD.get(part) || part).join(' ');

    // "Flaeche" finds "Fläche": case and accents do not matter.
    const fold = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

    function createDesignerPalette(core, node, canvas) {
        const C = core.C;
        const esc = value => core.esc(value);
        const word = (key, vars) => core.word(key, vars);
        let tab = 'elements', press = null, dragged = false, anchor = null, revealed = '';

        const tile = kind => '<button type="button" class="wb-fd-tile" data-tool="' + kind + '" tabindex="-1">' + C.art(kind) +
            '<span>' + esc(IDE.designerBreaks(core.name(kind))) + '</span></button>';
        const tabButton = (id, label) => '<button type="button" role="tab" data-tab="' + id + '">' + esc(word(label)) + '</button>';
        node.innerHTML = '<div class="wb-fd-seg" role="tablist">' + tabButton('elements', 'tabElements') +
            tabButton('structure', 'tabStructure') + '</div>' +
            '<div class="wb-fd-find">' + C.icon('search') + '<input type="text" spellcheck="false" autocomplete="off" placeholder="' +
            esc(word('find')) + '" aria-label="' + esc(word('find')) + '"></div>' +
            '<div class="wb-fd-list" data-page="elements" role="tabpanel">' + C.groups.map(group =>
                '<div role="group" data-group="' + group.id + '" aria-label="' + esc(word('group.' + group.id)) + '"><h4>' +
                esc(word('group.' + group.id)) + '</h4><div class="wb-fd-grid">' + group.kinds.map(tile).join('') + '</div></div>').join('') +
            '<p class="wb-fd-none" role="status" hidden>' + esc(word('findNone')) + '</p></div>' +
            '<div class="wb-fd-list wb-fd-tree" data-page="structure" role="tabpanel" hidden>' +
            '<div role="listbox" aria-multiselectable="true" aria-label="' + esc(word('tabStructure')) + '"></div>' +
            '<p class="wb-fd-none" hidden>' + esc(word('structureEmpty')) + '</p></div>';

        const tabs = [...node.querySelectorAll('[data-tab]')];
        const find = node.querySelector('.wb-fd-find');
        const search = find.querySelector('input');
        const elements = node.querySelector('[data-page="elements"]');
        const structure = node.querySelector('[data-page="structure"]');
        const rows = structure.querySelector('[role="listbox"]');
        const tiles = [...elements.querySelectorAll('[data-tool]')];
        const shown = () => tiles.filter(button => !button.hidden);

        // --- elements ------------------------------------------------------------------------------------------------

        // One tile is in the tab order; the arrow keys reach the others.
        function rove(button) {
            const list = shown();
            const target = button && !button.hidden ? button : list[0];
            for (const other of tiles) other.tabIndex = other === target ? 0 : -1;
        }

        function filter() {
            const query = fold(search.value.trim());
            for (const section of elements.querySelectorAll('[data-group]')) {
                const group = fold(word('group.' + section.dataset.group));
                let any = false;
                for (const button of section.querySelectorAll('[data-tool]')) {
                    const kind = button.dataset.tool;
                    button.hidden = !!query && ![core.name(kind), kind, group].some(text => fold(text).includes(query));
                    button.classList.remove('wb-fd-first');
                    any = any || !button.hidden;
                }
                section.hidden = !any;
            }
            const list = shown();
            elements.querySelector('.wb-fd-none').hidden = !!list.length;
            // Shows what Enter would insert.
            if (query) list[0]?.classList.add('wb-fd-first');
            rove(tiles.find(button => button.tabIndex === 0));
            if (query) elements.scrollTop = 0;
        }

        // A program holds one canvas, so both canvas tiles are spent once it has one.
        function marks() {
            const taken = !!core.model?.controls.some(c => F.canvasKind(c.kind));
            for (const button of tiles) {
                const kind = button.dataset.tool;
                const off = taken && F.canvasKind(kind);
                if (off) button.setAttribute('aria-disabled', 'true');
                else button.removeAttribute('aria-disabled');
                button.title = off ? word('canvas') : core.name(kind) + ' · ' + kind;
            }
        }

        function insert(button) {
            if (button.getAttribute('aria-disabled') === 'true') core.note(word('canvas'), 'error');
            else core.run('insert', { kind: button.dataset.tool });
        }

        function release() {
            if (!press) return;
            press = null;
            window.removeEventListener('pointermove', move, true);
            window.removeEventListener('pointerup', release, true);
            window.removeEventListener('pointercancel', release, true);
        }

        function move(event) {
            if (!press || event.pointerId !== press.id) return;
            if (Math.hypot(event.clientX - press.x, event.clientY - press.y) <= MOVE_TO_DRAG) return;
            const { kind } = press;
            release();
            dragged = true;
            canvas.drag(kind, event);
        }

        core.on(elements, 'pointerdown', event => {
            const button = event.target.closest('[data-tool]');
            release();
            dragged = false;
            if (!button || event.button !== 0 || button.getAttribute('aria-disabled') === 'true') return;
            press = { id: event.pointerId, x: event.clientX, y: event.clientY, kind: button.dataset.tool };
            window.addEventListener('pointermove', move, true);
            window.addEventListener('pointerup', release, true);
            window.addEventListener('pointercancel', release, true);
        });

        core.on(elements, 'click', event => {
            const button = event.target.closest('[data-tool]');
            if (!button) return;
            // The click that ends a drag must not insert a second time; a keyboard click has no detail.
            if (dragged && event.detail) {
                dragged = false;
                return;
            }
            rove(button);
            insert(button);
        });

        core.on(elements, 'focusin', event => {
            const button = event.target.closest('[data-tool]');
            if (button) rove(button);
        });

        // Up and down go to the nearest tile of the next row, across group headings.
        function neighbor(list, from, direction) {
            const a = from.getBoundingClientRect();
            let best = null, distance = Infinity;
            for (const button of list) {
                const b = button.getBoundingClientRect();
                const down = (b.top - a.top) * direction;
                if (down < a.height / 2) continue;
                const d = down * 1000 + Math.abs(b.left - a.left);
                if (d < distance) {
                    best = button;
                    distance = d;
                }
            }
            return best;
        }

        core.on(elements, 'keydown', event => {
            const button = event.target.closest('[data-tool]');
            if (!button || event.ctrlKey || event.metaKey || event.altKey) return;
            const list = shown();
            const at = list.indexOf(button);
            let next = null;
            if (event.key === 'ArrowRight') next = list[at + 1] || button;
            else if (event.key === 'ArrowLeft') next = list[at - 1] || button;
            else if (event.key === 'ArrowDown') next = neighbor(list, button, 1) || button;
            else if (event.key === 'ArrowUp') next = neighbor(list, button, -1) || search;
            else if (event.key === 'Home') next = list[0];
            else if (event.key === 'End') next = list.at(-1);
            else return;
            event.preventDefault();
            event.stopPropagation();
            next.focus();
            if (next === search) elements.scrollTop = 0;
        });

        core.on(search, 'input', filter);
        core.on(search, 'keydown', event => {
            if (event.key === 'Escape') {
                if (!search.value) return;
                event.preventDefault();
                event.stopPropagation();
                search.value = '';
                filter();
            } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                event.stopPropagation();
                shown()[0]?.focus();
            } else if (event.key === 'Enter') {
                event.preventDefault();
                event.stopPropagation();
                const first = shown()[0];
                if (!first || event.repeat) return;
                insert(first);
                // The new element is selected; Delete and the arrow keys should reach it.
                canvas.focus();
            }
        });

        // --- structure -----------------------------------------------------------------------------------------------

        const area = c => c.w * c.h;

        // The window, its elements from front to back with frame contents below their frame, then the components.
        function tree() {
            const kids = core.children(core.form);
            const parents = new Map();
            for (const frame of kids) {
                if (frame.kind !== 'Frame') continue;
                for (const c of core.contents(frame)) {
                    const old = parents.get(c);
                    if (!old || area(frame) <= area(old)) parents.set(c, frame);
                }
            }
            const list = [{ c: core.form, depth: 0, form: true }];
            const walk = (parent, depth) => {
                for (let i = kids.length - 1; i >= 0; i--) {
                    const c = kids[i];
                    if (parents.get(c) !== parent) continue;
                    list.push({ c, depth });
                    walk(c, depth + 1);
                }
            };
            walk(undefined, 1);
            const components = core.components();
            if (components.length) {
                list.push({ heading: word('group.components') });
                for (const c of components) list.push({ c, depth: 0 });
            }
            return list;
        }

        function makeRow(c) {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'wb-fd-node';
            row.setAttribute('role', 'option');
            row.dataset.kind = c.kind;
            row.innerHTML = C.art(c.kind) + '<span></span><small></small>';
            return row;
        }

        function describe(row, c, depth, isForm) {
            row.dataset.row = c.name;
            row.style.setProperty('--depth', depth);
            row.toggleAttribute('data-window', !!isForm);
            row.children[1].textContent = c.name;
            const caption = C.captioned(c.kind) && c.caption !== c.name ? c.caption : '';
            row.children[2].textContent = caption;
            row.title = core.name(c.kind) + ' · ' + c.kind;
        }

        const nodeRows = () => [...rows.querySelectorAll('[data-row]')];
        const controlOf = row => row.hasAttribute('data-window') ? null :
            core.model.controls.find(c => c.name === row.dataset.row) || null;

        function paintStructure() {
            if (!core.model || tab !== 'structure') return;
            const scroll = structure.scrollTop;
            const active = document.activeElement;
            const focused = rows.contains(active) ? active.dataset.row : null;
            const old = new Map([...rows.children].map(row => [row.dataset.row ?? '#heading', row]));
            const chosen = core.selection;
            const list = tree();
            list.forEach((entry, i) => {
                let row;
                if (entry.heading) {
                    row = old.get('#heading') || document.createElement('h4');
                    row.setAttribute('role', 'presentation');
                    row.textContent = entry.heading;
                } else {
                    row = old.get(entry.c.name);
                    if (!row || row.dataset.kind !== entry.c.kind) row = makeRow(entry.c);
                    describe(row, entry.c, entry.depth, entry.form);
                    row.setAttribute('aria-selected', String(entry.form ? !chosen.length : chosen.includes(entry.c)));
                }
                if (rows.children[i] !== row) rows.insertBefore(row, rows.children[i] || null);
            });
            while (rows.children.length > list.length) rows.lastElementChild.remove();
            structure.querySelector('.wb-fd-none').hidden = list.some(entry => entry.c && !entry.form);

            const all = nodeRows();
            const current = all.find(row => row.dataset.row === focused) ||
                all.find(row => row.getAttribute('aria-selected') === 'true') || all[0];
            for (const row of all) row.tabIndex = row === current ? 0 : -1;
            // Moving or deleting a focused row drops the focus; keys such as Delete must keep working.
            if (focused !== null && !rows.contains(document.activeElement)) current?.focus({ preventScroll: true });
            structure.scrollTop = scroll;
            const key = chosen.map(c => c.name).join(' ') || core.form.name;
            if (key !== revealed) {
                revealed = key;
                reveal(rows.contains(document.activeElement) ? document.activeElement :
                    all.find(row => row.getAttribute('aria-selected') === 'true'));
            }
        }

        // Scrolls only this list; scrollIntoView would also move the designer.
        function reveal(row) {
            if (!row) return;
            const a = row.getBoundingClientRect(), b = structure.getBoundingClientRect();
            if (a.top < b.top) structure.scrollTop -= b.top - a.top;
            else if (a.bottom > b.bottom) structure.scrollTop += a.bottom - b.bottom;
        }

        function choose(row, event) {
            const c = controlOf(row);
            if (!c) {
                anchor = null;
                core.select([]);
            } else if (event.shiftKey && anchor) {
                const order = nodeRows().filter(other => !other.hasAttribute('data-window'));
                const a = order.findIndex(other => other.dataset.row === anchor), b = order.indexOf(row);
                if (a < 0) core.select([c]);
                else core.select(order.slice(Math.min(a, b), Math.max(a, b) + 1).map(controlOf));
            } else if (event.ctrlKey || event.metaKey) {
                anchor = c.name;
                const chosen = core.selection;
                core.select(chosen.includes(c) ? chosen.filter(other => other !== c) : [...chosen, c]);
            } else {
                anchor = c.name;
                core.select([c]);
            }
        }

        function focusRow(name) {
            const row = nodeRows().find(other => other.dataset.row === name);
            if (!row) return;
            for (const other of nodeRows()) other.tabIndex = other === row ? 0 : -1;
            row.focus({ preventScroll: true });
            reveal(row);
        }

        core.on(rows, 'click', event => {
            const row = event.target.closest('[data-row]');
            if (!row) return;
            const name = row.dataset.row;
            choose(row, event);
            focusRow(name);
        });

        core.on(rows, 'dblclick', event => {
            if (event.target.closest('[data-row]') && !event.ctrlKey && !event.shiftKey && !event.metaKey) core.run('code');
        });

        core.on(rows, 'keydown', event => {
            const row = event.target.closest('[data-row]');
            if (!row || event.altKey) return;
            const all = nodeRows();
            const at = all.indexOf(row);
            const next = event.key === 'ArrowDown' ? all[at + 1] || row : event.key === 'ArrowUp' ? all[at - 1] || row :
                event.key === 'Home' ? all[0] : event.key === 'End' ? all.at(-1) : null;
            if (next) {
                event.preventDefault();
                event.stopPropagation();
                const name = next.dataset.row;
                choose(next, { shiftKey: event.shiftKey });
                focusRow(name);
            } else if (event.key === 'Enter') {
                event.preventDefault();
                event.stopPropagation();
                if (row.getAttribute('aria-selected') !== 'true') choose(row, {});
                core.run('code');
            }
        });

        // The same entries, words and icons as on the surface, without those that cannot apply.
        function menuItems(isForm) {
            const item = (command, icon, label, shortcut) => ({
                icon, label: word(label || command), shortcut: shortcut ? core.keys(shortcut) : '',
                disabled: !core.can(command), action: () => core.run(command)
            });
            const line = { separator: true };
            const chosen = core.selection;
            const lists = chosen.length === 1 && C.listed(chosen[0].kind);
            const paste = item('clipPaste', 'clipboard', '', 'Ctrl+V');
            const list = isForm ? [
                item('code', 'terminal', '', 'Enter'), line, paste, item('selectAll', 'check-square', '', 'Ctrl+A'),
                item('fitContent', 'maximize'), item('addWindow', 'file-plus'), item('removeWindow', 'trash')
            ] : [
                item('code', 'terminal', '', 'Enter'), item('editText', 'edit', lists ? 'editItems' : 'editText', 'F2'), line,
                item('clipCut', 'scissors', '', 'Ctrl+X'), item('clipCopy', 'copy', '', 'Ctrl+C'), paste,
                item('duplicate', 'plus', 'copy', 'Ctrl+D'), line,
                item('front', 'sort', '', 'PageUp'), item('back', 'sort', '', 'PageDown'), item('dissolve', 'square'), line,
                item('remove', 'trash', '', 'Delete')
            ];
            const usable = list.filter(entry => entry.separator || !entry.disabled);
            // No separator may lead, trail or repeat after the unusable entries are gone.
            return usable.filter((entry, i) => !entry.separator || i > 0 && i < usable.length - 1 && !usable[i - 1].separator);
        }

        core.on(rows, 'contextmenu', event => {
            const row = event.target.closest('[data-row]');
            if (!row) return;
            event.preventDefault();
            event.stopPropagation();
            const name = row.dataset.row, isForm = row.hasAttribute('data-window');
            if (row.getAttribute('aria-selected') !== 'true') choose(row, {});
            focusRow(name);
            const box = row.getBoundingClientRect();
            // The menu key reports no useful position.
            const pointer = event.clientX > 0 || event.clientY > 0;
            core.menu(pointer ? event.clientX : box.left + 24, pointer ? event.clientY : box.bottom, menuItems(isForm));
        });

        // --- tabs and life cycle -------------------------------------------------------------------------------------

        function show(next) {
            tab = next === 'structure' ? 'structure' : 'elements';
            for (const button of tabs) {
                const on = button.dataset.tab === tab;
                button.setAttribute('aria-selected', String(on));
                button.tabIndex = on ? 0 : -1;
            }
            find.hidden = tab !== 'elements';
            elements.hidden = tab !== 'elements';
            structure.hidden = tab !== 'structure';
            revealed = '';
            paintStructure();
        }

        core.on(node.querySelector('[role="tablist"]'), 'click', event => {
            const button = event.target.closest('[data-tab]');
            if (button) show(button.dataset.tab);
        });
        core.on(node.querySelector('[role="tablist"]'), 'keydown', event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            show(event.key === 'ArrowLeft' || event.key === 'Home' ? 'elements' : 'structure');
            tabs.find(button => button.dataset.tab === tab).focus();
        });

        function render(what) {
            if (!core.model || what === 'view') return;
            if (what !== 'live') marks();
            paintStructure();
        }

        function reset() {
            release();
            dragged = false;
            anchor = null;
            revealed = '';
            search.value = '';
            filter();
            rows.replaceChildren();
            elements.scrollTop = structure.scrollTop = 0;
        }

        marks();
        show('elements');
        rove();

        return { render, reset, dispose: reset, show, flush: release };
    }

    IDE.createDesignerPalette = createDesignerPalette;
})();
