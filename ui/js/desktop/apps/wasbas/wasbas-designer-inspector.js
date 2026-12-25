// Right panel of the form designer: properties and events of the selection.
// Fields are built once per selection and then only updated, so typing, focus and scrolling survive every change.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const F = window.WasBasForms;

    const GEOMETRY = { Left: 'x', Top: 'y', Width: 'w', Height: 'h' };
    const MIXED = '*mixed*';
    const on = value => !/^(?:0|false|off|no|)$/i.test(String(value ?? ''));
    let instances = 0;

    function createDesignerInspector(core, node) {
        const C = core.C;
        const word = (key, vars) => core.word(key, vars);
        const uid = 'wb-fd-' + (++instances) + '-';
        const scrolls = new Map();
        const fieldOf = new WeakMap();
        let tab = 'props', built = '', chosen = '', scrollKey = '', counter = 0, unfolded = false;
        let syncers = [], session = null, scrub = null, renaming = null;

        function el(tag, className, text) {
            const element = document.createElement(tag);
            if (className) element.className = className;
            if (text != null) element.textContent = text;
            return element;
        }
        // Text, markup of the catalog's own icons and nothing from the program.
        function button(className, text, icon) {
            const element = el('button', className);
            element.type = 'button';
            if (icon) element.innerHTML = C.icon(icon);
            if (text != null) element.append(el('span', '', text));
            return element;
        }

        const head = el('div', 'wb-fd-head');
        head.innerHTML = C.art('Form') + '<input type="text" data-prop="Name" maxlength="63" spellcheck="false" autocomplete="off">' +
            '<strong hidden></strong><small></small>';
        const nameInput = head.querySelector('input');
        const count = head.querySelector('strong');
        const kindName = head.querySelector('small');
        nameInput.setAttribute('aria-label', word('prop.Name'));
        nameInput.title = word('basicName', { name: 'Name' });
        const tabs = el('div', 'wb-fd-seg');
        tabs.setAttribute('role', 'tablist');
        for (const id of ['props', 'events']) {
            const choice = button('');
            choice.setAttribute('role', 'tab');
            choice.dataset.tab = id;
            tabs.append(choice);
        }
        const fields = el('div', 'wb-fd-fields');
        fields.setAttribute('role', 'tabpanel');
        node.replaceChildren(head, tabs, fields);

        // --- the selection and its values ----------------------------------------------------------------------------

        const targets = () => core.selection.length ? core.selection : [core.form];
        const indexes = () => targets().map(c => core.model.controls.indexOf(c));
        const values = key => targets().map(c => read(c, key));
        const differs = list => list.some(value => String(value) !== String(list[0]));

        function read(c, key) {
            if (GEOMETRY[key]) return c[GEOMETRY[key]];
            if (key === 'Caption') return c.caption;
            if (key === 'Theme') return c.props.Theme || 'VB6';
            return c.props[key] ?? C.defaults(c)[key] ?? '';
        }

        function write(c, key, value) {
            if (GEOMETRY[key]) c[GEOMETRY[key]] = value;
            else if (key === 'Caption') c.caption = value;
            else if (key === 'Theme') {
                if (value === 'VB6') delete c.props.Theme;
                else c.props.Theme = value;
            } else {
                const known = C.defaults(c);
                // A control's plain default needs no line in the source.
                const plain = !F.components[c.kind] && key in known && !(key in F.kinds[c.kind].defaults) &&
                    String(value) === String(known[key]);
                if (plain) delete c.props[key];
                else c.props[key] = String(value);
            }
        }

        function changed(c, key) {
            const known = C.defaults(c);
            return key in known && c.props[key] != null && String(c.props[key]) !== String(known[key]);
        }

        // One undo step on every selected element.
        function apply(change, options) {
            finish();
            const at = indexes();
            core.edit(model => {
                for (const i of at) change((model || core.model).controls[i]);
            }, options);
        }

        function reset(key) {
            apply(c => {
                if (F.components[c.kind]) c.props[key] = C.defaults(c)[key];
                else delete c.props[key];
            });
        }

        // --- typing into a field: shown at once, one undo step when it is left ----------------------------------------

        function begin(element) {
            if (session && session.element === element) return session;
            finish();
            const gesture = core.gesture('field');
            session = { element, field: fieldOf.get(element), gesture, at: indexes(), invalid: false,
                start: element.dataset.shown, stepped: false };
            return session;
        }

        function preview(current) {
            const value = current.field.parse(current.element.value);
            current.invalid = value === undefined;
            if (current.invalid) return;
            current.gesture.update(model => {
                for (const i of current.at) current.field.write((model || core.model).controls[i], value);
            });
        }

        function finish() {
            const current = session;
            if (!current) return;
            const tidy = current.field.tidy?.(current.element.value);
            if (tidy != null && tidy !== current.element.value) {
                current.element.value = tidy;
                preview(current);
            }
            session = null;
            // Unreadable text after a readable value keeps that value; a field left empty goes back.
            if (current.invalid && !current.element.value.trim()) current.gesture.cancel();
            else current.gesture.commit();
            sync();
        }

        function abandon() {
            const current = session;
            if (!current) return;
            session = null;
            current.gesture.cancel();
            sync();
        }

        // Writes a value into a control unless the user is editing it.
        function put(element, value) {
            if (session?.element === element) return;
            if (element.value !== value) element.value = value;
            element.dataset.shown = element.value;
        }

        function bind(element, key, parse, extra) {
            element.dataset.prop = key;
            fieldOf.set(element, { key, parse, write: (c, value) => write(c, key, value), ...extra });
            return element;
        }

        core.on(node, 'input', event => {
            if (fieldOf.has(event.target)) preview(begin(event.target));
        });

        core.on(node, 'change', event => {
            const element = event.target;
            if (!fieldOf.has(element)) return;
            if (session?.element === element) finish();
            // A change without typing before it, but not the echo of a value that was only shown.
            else if (element.value !== element.dataset.shown) {
                preview(begin(element));
                finish();
            }
        });

        core.on(node, 'focusout', event => {
            if (session?.element === event.target) finish();
        });

        // Arrow keys count a number up and down; several different numbers move together.
        function step(element, direction, event) {
            const field = fieldOf.get(element);
            const spec = field.spec();
            const delta = direction * (spec.step || 1) * (event.shiftKey ? 10 : 1);
            if (differs(values(field.key)) && element.value === '') {
                apply(c => write(c, field.key, limit(spec, Number(read(c, field.key) || 0) + delta)), { key: 'step:' + field.key });
                return;
            }
            const from = element.value.trim() === '' ? start(spec, read(targets()[0], field.key)) : Number(element.value.replace(',', '.'));
            if (!Number.isFinite(from)) return;
            element.value = String(limit(spec, from + delta));
            const current = begin(element);
            // The browser cannot undo a value set from here.
            current.stepped = true;
            preview(current);
        }

        core.on(node, 'keydown', event => {
            if (event.isComposing) return;
            const element = event.target;
            const field = fieldOf.get(element);
            if (!field) return;
            if (event.altKey && event.key === 'Backspace') {
                event.preventDefault();
                event.stopPropagation();
                if (field.resettable) reset(field.key);
                return;
            }
            if (element.tagName === 'BUTTON') return;
            const typing = element.tagName !== 'SELECT';
            if (event.key === 'Escape') {
                if (!session && !typing) return;
                event.preventDefault();
                event.stopPropagation();
                abandon();
            } else if (event.key === 'Enter' && typing && (element.tagName !== 'TEXTAREA' || event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                event.stopPropagation();
                if (field.enter) field.enter(element);
                else {
                    finish();
                    element.select?.();
                }
            } else if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && !event.ctrlKey && !event.altKey && !event.metaKey) {
                if (field.spec) {
                    event.preventDefault();
                    event.stopPropagation();
                    step(element, event.key === 'ArrowUp' ? 1 : -1, event);
                } else if (field.arrow) {
                    event.preventDefault();
                    event.stopPropagation();
                    field.arrow(element, event.key === 'ArrowUp' ? -1 : 1);
                }
            }
        });

        // Ctrl+Z and Ctrl+Y undo typing while the field has some, otherwise the last step of the designer.
        core.on(node, 'keydown', event => {
            const element = event.target;
            if (!(event.ctrlKey || event.metaKey) || event.altKey || !element.matches('textarea, input:not([type="color"])')) return;
            const letter = event.key.toLowerCase();
            const command = letter === 'z' ? (event.shiftKey ? 'redo' : 'undo') : letter === 'y' ? 'redo' : '';
            if (!command) return;
            const current = session?.element === element ? session : null;
            const naming = element === nameInput && renaming;
            const typed = current ? element.value !== current.start : naming && element.value !== element.dataset.shown;
            // Left to the browser.
            if (command === 'redo' ? current || naming : typed && !current?.stepped) return;
            event.preventDefault();
            event.stopPropagation();
            // Counted steps have no browser history: one press takes them all back.
            if (typed) return abandon();
            abandon();
            renaming = null;
            const { prop, r, c } = element.dataset;
            core.run(command);
            if (node.contains(document.activeElement)) return;
            // The step belonged to another element and the fields were rebuilt.
            const again = element === nameInput ? nameInput :
                fields.querySelector(r != null ? 'input[data-r="' + r + '"][data-c="' + c + '"]' : '[data-prop="' + prop + '"]');
            (again || (nameInput.hidden ? fields.querySelector('input, button') : nameInput))?.focus({ preventScroll: true });
        });

        // --- numbers ---------------------------------------------------------------------------------------------------

        function limit(spec, number) {
            const fine = spec.step && spec.step % 1;
            let value = fine ? Math.round(number * 1000) / 1000 : Math.round(number);
            if (spec.min != null) value = Math.max(spec.min, value);
            if (spec.max != null) value = Math.min(spec.max, value);
            return value;
        }

        // Where counting starts when there is no number yet.
        const start = (spec, value) => value !== '' && Number.isFinite(Number(value)) ? Number(value) : spec.key === 'FontSize' ? 13 : 0;

        function numberParser(spec, optional) {
            return text => {
                const trimmed = text.trim().replace(',', '.');
                if (!trimmed) return optional ? '' : undefined;
                const number = Number(trimmed);
                return Number.isFinite(number) ? limit(spec(), number) : undefined;
            };
        }

        function endScrub(keep) {
            const current = scrub;
            if (!current) return;
            scrub = null;
            window.removeEventListener('keydown', scrubKey, true);
            if (!current.gesture) return;
            if (keep) current.gesture.commit();
            else current.gesture.cancel();
            sync();
        }

        function scrubKey(event) {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            endScrub(false);
        }

        // Dragging the letter or the label in front of a number changes it.
        core.on(fields, 'pointerdown', event => {
            const handle = event.target.closest('[data-scrub]');
            if (!handle || event.button !== 0) return;
            event.preventDefault();
            finish();
            endScrub(false);
            const input = fields.querySelector('input[data-prop="' + handle.dataset.scrub + '"]');
            if (!input) return;
            scrub = { id: event.pointerId, input, first: event.clientX, last: event.clientX, travel: 0, gesture: null };
            handle.setPointerCapture(event.pointerId);
            window.addEventListener('keydown', scrubKey, true);
        });

        core.on(fields, 'pointermove', event => {
            if (!scrub || event.pointerId !== scrub.id) return;
            const field = fieldOf.get(scrub.input);
            const spec = field.spec();
            if (!scrub.gesture) {
                if (Math.abs(event.clientX - scrub.first) < 3) return;
                scrub.gesture = core.gesture('pointer');
                scrub.at = indexes();
                scrub.from = targets().map(c => start(spec, read(c, field.key)));
            }
            scrub.travel += (event.clientX - scrub.last) * (event.shiftKey ? 10 : 1);
            scrub.last = event.clientX;
            // Large steps (milliseconds) would race away at one step per pixel.
            const steps = Math.round(scrub.travel / (spec.step > 1 ? 4 : 1));
            const current = scrub;
            current.gesture.update(model => {
                current.at.forEach((index, i) => write((model || core.model).controls[index], field.key,
                    limit(spec, current.from[i] + steps * (spec.step || 1))));
            });
        });

        core.on(fields, 'pointerup', event => {
            if (!scrub || event.pointerId !== scrub.id) return;
            const { input, gesture } = scrub;
            endScrub(true);
            // A click without movement just enters the field.
            if (!gesture) {
                input.focus();
                input.select();
            }
        });
        core.on(fields, 'pointercancel', () => endScrub(false));
        core.on(fields, 'lostpointercapture', () => endScrub(false));

        // --- field builders --------------------------------------------------------------------------------------------

        const label = field => field.label ? word(field.label) : field.key;
        const nextId = () => uid + (++counter);
        // The current description of a field: limits and entries follow other values.
        function specOf(key) {
            for (const section of C.sections(targets()[0])) {
                const found = section.fields.find(field => field.key === key);
                if (found) return found;
            }
            return { key };
        }

        function resetButton(key) {
            const element = button('wb-fd-reset', null, 'reset');
            element.tabIndex = -1;
            element.dataset.reset = key;
            element.title = word('reset') + ' (' + core.keys('Alt+\u232b') + ')';
            element.setAttribute('aria-label', word('reset') + ': ' + key);
            element.hidden = true;
            // The button hides itself, so it must not take the focus: Ctrl+Z would end up nowhere.
            element.addEventListener('mousedown', event => event.preventDefault());
            element.addEventListener('click', () => {
                reset(key);
                if (!core.host.contains(document.activeElement)) core.focus();
            });
            syncers.push(() => { element.hidden = !targets().some(c => changed(c, key)); });
            return element;
        }

        // A row is the label with its reset button on the left and the control on the right.
        function row(field, control, options = {}) {
            const element = el('div', 'wb-fd-row' + (options.wide ? ' wb-fd-wide' : ''));
            const side = el('span', 'wb-fd-label');
            const text = el(options.id ? 'label' : 'span', '', options.label || label(field));
            if (options.id) text.htmlFor = options.id;
            text.title = word('basicName', { name: field.key });
            if (options.scrub) {
                text.dataset.scrub = field.key;
                text.className = 'wb-fd-scrub';
            }
            side.append(text);
            if (options.reset !== false) side.append(resetButton(field.key));
            element.append(side, control);
            if (field.hint) element.append(el('small', 'wb-fd-help', word(field.hint)));
            return element;
        }

        function textInput(tag, field, key) {
            const input = el(tag, 'wb-fd-f');
            input.id = nextId();
            if (tag === 'input') input.type = 'text';
            input.maxLength = 16384;
            input.spellcheck = false;
            input.autocomplete = 'off';
            input.title = word('basicName', { name: key || field.key });
            return input;
        }

        const resettable = field => !GEOMETRY[field.key] && field.key !== 'Caption' && !!field.label;

        function textField(field) {
            const input = textInput('input', field);
            bind(input, field.key, value => value, { resettable: resettable(field) });
            syncers.push(() => {
                const list = values(field.key);
                input.placeholder = differs(list) ? word('mixed') : '';
                put(input, differs(list) ? '' : String(list[0]));
            });
            return row(field, input, { id: input.id, reset: resettable(field) });
        }

        function numberInput(field) {
            const input = textInput('input', field);
            input.inputMode = 'decimal';
            const spec = () => specOf(field.key);
            const optional = () => C.defaults(targets()[0])[field.key] === '';
            bind(input, field.key, text => numberParser(spec, optional())(text), { spec, resettable: resettable(field) });
            syncers.push(() => {
                const list = values(field.key);
                input.placeholder = differs(list) ? word('mixed') : list[0] === '' ? '–' : '';
                put(input, differs(list) ? '' : String(list[0]));
            });
            return input;
        }

        function numberBox(input, letter, unit, key) {
            const box = el('div', 'wb-fd-num');
            if (letter) {
                const handle = el('span', 'wb-fd-scrub', letter);
                handle.dataset.scrub = key;
                handle.setAttribute('aria-hidden', 'true');
                box.append(handle);
            }
            box.append(input);
            if (unit) box.append(el('em', '', unit));
            return box;
        }

        function numberField(field) {
            const input = numberInput(field);
            return row(field, numberBox(input, '', field.unit, field.key), { id: input.id, scrub: true, reset: resettable(field) });
        }

        function positionGrid(list) {
            const grid = el('div', 'wb-fd-xy');
            for (const field of list) {
                const input = numberInput(field);
                input.setAttribute('aria-label', label(field));
                const box = numberBox(input, field.letterKey ? word(field.letterKey) : field.letter, '', field.key);
                box.title = label(field) + ' · ' + word('basicName', { name: field.key });
                grid.append(box);
            }
            return grid;
        }

        function switchButton(field, className, text) {
            const element = button(className, text);
            element.id = nextId();
            element.title = word('basicName', { name: field.key });
            bind(element, field.key, value => value, { resettable: true });
            element.addEventListener('click', () => {
                const list = values(field.key).map(on);
                const next = list.every(Boolean) ? '0' : '1';
                apply(c => write(c, field.key, next));
            });
            return element;
        }

        function state(key) {
            const list = values(key).map(on);
            return differs(list) ? 'mixed' : String(list[0]);
        }

        function switchField(field) {
            const element = switchButton(field, 'wb-fd-sw');
            element.setAttribute('role', 'switch');
            syncers.push(() => {
                const now = state(field.key);
                element.setAttribute('aria-checked', now);
                put(element, now === 'true' ? '1' : '0');
            });
            return row(field, element, { id: element.id });
        }

        // The font size with bold and italic beside it.
        function fontRow(size, styles) {
            const pair = el('div', 'wb-fd-xy');
            let id = '';
            if (size) {
                const input = numberInput(size);
                id = input.id;
                input.setAttribute('aria-label', label(size));
                pair.append(numberBox(input, 'Aa', '', size.key));
                // Empty means the size of the design; the narrow box has no room to say so.
                input.title = word('fromTheme') + ' · ' + input.title;
            }
            const group = el('div', 'wb-fd-tg');
            group.setAttribute('role', 'group');
            for (const field of styles) {
                const element = switchButton(field, 'wb-fd-' + field.key.toLowerCase(), label(field).charAt(0));
                element.title = label(field) + ' · ' + word('basicName', { name: field.key });
                element.setAttribute('aria-label', label(field));
                syncers.push(() => {
                    const now = state(field.key);
                    element.setAttribute('aria-pressed', now);
                    put(element, now === 'true' ? '1' : '0');
                });
                group.append(element);
            }
            pair.append(group);
            const lead = size || styles[0];
            const result = row({ key: lead.key }, pair, { label: label(lead), id, reset: !!size });
            return result;
        }

        const optionLabel = ([value, key, literal]) => [value, key ? word(key) : literal];

        function fill(select, options, value, mixed) {
            const list = options.slice();
            if (!mixed && !list.some(option => option[0] === value)) list.push([value, value]);
            if (mixed) list.unshift([MIXED, word('mixed')]);
            const signature = JSON.stringify(list);
            if (select.dataset.options !== signature) {
                select.dataset.options = signature;
                select.replaceChildren(...list.map(([id, text]) => {
                    const option = new Option(text, id);
                    option.disabled = id === MIXED;
                    return option;
                }));
                delete select.dataset.shown;
            }
            const next = mixed ? MIXED : value;
            // A select changes on input, so it may follow the model while it is the edited field.
            select.value = next;
            select.dataset.shown = next;
        }

        function selectField(field, options) {
            const select = el('select', 'wb-fd-f');
            select.id = nextId();
            select.title = word('basicName', { name: field.key });
            bind(select, field.key, value => value === MIXED ? undefined : value, { resettable: resettable(field) });
            syncers.push(() => {
                const list = values(field.key);
                fill(select, options(), String(list[0]), differs(list));
            });
            // The desktop draws selects without an arrow.
            const box = el('span', 'wb-fd-select');
            box.append(select);
            box.insertAdjacentHTML('beforeend', C.icon('chevron'));
            return row(field, box, { id: select.id });
        }

        const choiceField = field => selectField(field, () => (specOf(field.key).options || []).map(optionLabel));

        function assetPaths(extension) {
            // A project lists its files; an example preview holds them by path.
            const all = core.assets();
            return (all instanceof Map ? [...all.keys()] : all).map(asset => typeof asset === 'string' ? asset : asset?.path)
                .filter(path => typeof path === 'string' && extension.test(path));
        }

        const fileField = field => assetPaths(field.ext).length
            ? selectField(field, () => [['', word('none')], ...assetPaths(field.ext).map(path => [path, path])])
            : textField(field);

        const targetField = field => selectField(field, () => [['', word('none')], ...core.model.controls
            .filter(c => field.kinds.includes(c.kind)).map(c => [c.name, c.name + ' · ' + core.name(c.kind)])]);

        function segmentField(field) {
            const group = el('div', 'wb-fd-tg');
            group.setAttribute('role', 'group');
            group.setAttribute('aria-label', label(field));
            group.dataset.prop = field.key;
            const icons = { left: 'tl', center: 'tc', right: 'tr' };
            for (const option of field.options) {
                const [value, text] = optionLabel(option);
                const icon = field.key === 'Align' ? icons[value] : '';
                const element = button('', icon ? null : text, icon);
                element.dataset.value = value;
                element.title = text;
                element.setAttribute('aria-label', text);
                element.addEventListener('click', () => {
                    if (element.getAttribute('aria-pressed') === 'true') reset(field.key);
                    else apply(c => write(c, field.key, value));
                });
                group.append(element);
            }
            syncers.push(() => {
                const list = values(field.key);
                for (const element of group.children) {
                    element.setAttribute('aria-pressed', String(!differs(list) &&
                        element.dataset.value.toLowerCase() === String(list[0]).toLowerCase()));
                }
            });
            return row(field, group);
        }

        function itemsField(field) {
            const area = textInput('textarea', field);
            area.rows = 4;
            // "|" separates the entries in the source, so it cannot be part of one.
            bind(area, field.key, text => text.split('\n').map(line => line.replace(/\|/g, ' ')).join('|'),
                { tidy: text => text.replace(/\n+$/, ''), resettable: true });
            syncers.push(() => {
                const list = values(field.key);
                area.placeholder = differs(list) ? word('mixed') : '';
                put(area, differs(list) ? '' : String(list[0]).split('|').join('\n'));
            });
            return row(field, area, { id: area.id });
        }

        function seriesField(field) {
            const input = textInput('input', field);
            input.inputMode = 'decimal';
            bind(input, field.key, text => {
                const parts = text.split(/[,;|\s]+/).filter(Boolean);
                const numbers = parts.filter(part => Number.isFinite(Number(part)));
                return parts.length && !numbers.length ? undefined : numbers.join('|');
            }, { resettable: true });
            syncers.push(() => {
                const list = values(field.key);
                input.placeholder = differs(list) ? word('mixed') : '';
                put(input, differs(list) ? '' : String(list[0]).split('|').join(', '));
            });
            return row(field, input, { id: input.id });
        }

        function pickerField(field) {
            const input = el('input', 'wb-fd-f');
            input.type = field.type;
            input.id = nextId();
            input.title = word('basicName', { name: field.key });
            bind(input, field.key, value => value || undefined, { resettable: true });
            syncers.push(() => {
                const list = values(field.key);
                put(input, differs(list) ? '' : String(list[0]));
            });
            return row(field, input, { id: input.id });
        }

        // The table and the color popover live in their own part and work through these.
        const editors = IDE.createDesignerEditors({
            core, node, el, button, row, label, nextId, textInput, bind, put, apply, reset, write, read, values, differs,
            targets, finish, abandon, fieldOf, section, editing: () => session?.element, watch: run => syncers.push(run)
        });
        const closePopover = refocus => editors.close(refocus);

        // --- sections ----------------------------------------------------------------------------------------------------

        // Several elements show what all of them have.
        function sharedSections(list) {
            const all = list.map(c => C.sections(c));
            const has = (sections, field) => sections.some(section => section.fields.some(other => other.key === field.key &&
                other.type === field.type && JSON.stringify(other.options) === JSON.stringify(field.options)));
            return all[0].map(section => ({
                id: section.id, fields: section.fields.filter(field => all.every(other => has(other, field)))
            })).filter(section => section.fields.length);
        }

        function section(title) {
            const element = el('section', 'wb-fd-sec');
            if (title) element.append(el('h4', '', title));
            return element;
        }

        const BUILDERS = {
            text: textField, number: numberField, switch: switchField, choice: choiceField, 'select-index': choiceField,
            segment: segmentField, items: itemsField, table: editors.table, series: seriesField, color: editors.color, icon: editors.icon,
            date: pickerField, time: pickerField, file: fileField, target: targetField
        };

        function buildSection({ id, fields: list }, isForm) {
            if (id === 'other') {
                return editors.folded(list, field => (BUILDERS[field.type] || textField)(field), unfolded,
                    open => { unfolded = open; });
            }
            const element = section(word('sec.' + id));
            if (id === 'position') {
                element.append(positionGrid(list));
                if (isForm) element.append(el('small', 'wb-fd-help', word('autoCenter')));
                return element;
            }
            if (id === 'font') {
                const size = list.find(field => field.key === 'FontSize');
                const styles = list.filter(field => field.type === 'switch');
                if (size || styles.length) element.append(fontRow(size, styles));
                list = list.filter(field => field !== size && !styles.includes(field));
            }
            for (const field of list) element.append((BUILDERS[field.type] || textField)(field));
            return element;
        }

        function command(name, icon) {
            const element = button('wb-fd-btn', word(name), icon);
            element.dataset.fd = name;
            element.addEventListener('click', () => {
                finish();
                core.run(name);
            });
            return element;
        }

        function buildProperties(list, sections) {
            const isForm = list.length === 1 && core.isForm(list[0]);
            if (isForm) fields.append(editors.theme());
            for (const part of sections) fields.append(buildSection(part, isForm));
            if (!sections.length && list.every(c => core.isComponent(c))) {
                fields.append(el('p', 'wb-fd-empty', word('noProperties')));
            }
            if (isForm) {
                const actions = section('');
                actions.classList.add('wb-fd-actions');
                actions.append(command('fitContent', 'fit'));
                if (core.can('removeWindow')) actions.append(command('removeWindow', 'trash'));
                fields.append(actions);
            }
        }

        core.on(fields, 'keydown', event => {
            const group = event.target.closest('.wb-fd-ev, .wb-fd-themes, .wb-fd-tg');
            if (!group || event.target.tagName !== 'BUTTON' || event.ctrlKey || event.altKey || event.metaKey) return;
            const columns = group.classList.contains('wb-fd-themes') ? 3 : 1;
            const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
            if (!by) return;
            event.preventDefault();
            event.stopPropagation();
            const choices = [...group.querySelectorAll('button')];
            choices[choices.indexOf(event.target) + by]?.focus();
        });

        core.on(fields, 'scroll', () => {
            scrolls.set(scrollKey, fields.scrollTop);
            closePopover();
        });

        // --- head, tabs and life cycle -----------------------------------------------------------------------------------

        const handlersOf = c => core.S.events(c).map(event =>
            ({ event, procedure: c.name + '_' + event, handler: core.handler(c, event) }));

        function paintHead(list, handlers) {
            const single = list.length === 1 ? list[0] : null;
            const kind = list.every(c => c.kind === list[0].kind) ? list[0].kind : 'Shape';
            if (head.dataset.kind !== kind) {
                head.dataset.kind = kind;
                head.firstElementChild.outerHTML = C.art(kind);
            }
            nameInput.hidden = !single;
            count.hidden = !!single;
            tabs.hidden = !single;
            if (single) {
                kindName.textContent = core.name(single.kind);
                kindName.title = single.kind;
                const at = core.model.controls.indexOf(single);
                if (renaming && renaming.at !== at) {
                    // The selection moved on while a name was typed: it still belongs to the old element.
                    const left = renaming;
                    renaming = null;
                    queueMicrotask(() => rename(left));
                }
                if (!renaming) {
                    nameInput.value = single.name;
                    nameInput.dataset.shown = single.name;
                }
            } else {
                renaming = null;
                count.textContent = word('count', { count: list.length });
                kindName.textContent = word('shared');
                kindName.title = '';
            }
            const existing = handlers.filter(entry => entry.handler).length;
            const view = single ? tab : 'props';
            for (const choice of tabs.children) {
                const id = choice.dataset.tab;
                const on = id === view;
                choice.setAttribute('aria-selected', String(on));
                choice.tabIndex = on ? 0 : -1;
                choice.textContent = id === 'props' ? word('properties') :
                    word('events') + (existing ? ' · ' + existing : '');
            }
            return view;
        }

        function sync() {
            if (!core.model) return;
            for (const run of syncers) run();
            editors.paint();
        }

        const selected = () => targets().map(c => c.kind + ' ' + c.name).join();

        function update() {
            const list = targets();
            const single = list.length === 1 ? list[0] : null;
            const names = selected();
            if (names !== chosen) {
                chosen = names;
                closePopover();
            }
            const handlers = single ? handlersOf(single) : [];
            const view = paintHead(list, handlers);
            const identity = list.map(c => c.kind + core.model.controls.indexOf(c)).join();
            const sections = view !== 'props' ? [] : single ? C.sections(single) : sharedSections(list);
            const shape = view === 'events' ? JSON.stringify(handlers) : JSON.stringify([
                sections.map(part => [part.id, part.fields.map(field =>
                    [field.key, field.type, field.label, field.ext ? !!assetPaths(field.ext).length : 0])]),
                single && core.isForm(single) && core.can('removeWindow')
            ]);
            const signature = view + '|' + identity + '|' + shape;
            if (signature !== built) build(signature, view, identity, list, sections, handlers);
            else sync();
        }

        function build(signature, view, identity, list, sections, handlers) {
            const same = built.startsWith(view + '|' + identity + '|');
            const active = document.activeElement;
            let focus = '';
            if (same && fields.contains(active)) {
                for (const name of ['prop', 'event', 'themeChoice', 'fd', 'r']) {
                    if (active.dataset[name] == null) continue;
                    const attribute = 'data-' + name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
                    focus = '[' + attribute + '="' + active.dataset[name] + '"]';
                    if (name === 'r') focus += '[data-c="' + active.dataset.c + '"]';
                    break;
                }
            }
            built = signature;
            closePopover();
            session = null;
            syncers = [];
            // A removed input may still report a change; it must not reach the new selection.
            for (const old of fields.querySelectorAll('input, textarea, select')) fieldOf.delete(old);
            fields.replaceChildren();
            scrollKey = view + ':' + (list.length === 1 ? list[0].kind : 'multi');
            if (view === 'events') fields.append(editors.events(handlers));
            else buildProperties(list, sections);
            sync();
            fields.scrollTop = scrolls.get(scrollKey) || 0;
            if (focus) fields.querySelector(focus)?.focus({ preventScroll: true });
        }

        function rename(edit) {
            const c = core.model?.controls[edit.at];
            if (!c || c.name !== edit.from || edit.to === c.name) return;
            core.rename(c, edit.to);
        }

        function commitName() {
            const edit = renaming;
            if (!edit) return;
            renaming = null;
            rename(edit);
            // Refused names return to the old one.
            const list = targets();
            if (list.length === 1) {
                nameInput.value = list[0].name;
                nameInput.dataset.shown = list[0].name;
            }
        }

        function typedName() {
            const list = targets();
            if (list.length !== 1) return;
            if (!renaming) renaming = { at: core.model.controls.indexOf(list[0]), from: list[0].name };
            renaming.to = nameInput.value.trim();
        }

        core.on(nameInput, 'input', typedName);
        core.on(nameInput, 'change', () => {
            if (!renaming && nameInput.value !== nameInput.dataset.shown) typedName();
            commitName();
        });
        core.on(nameInput, 'focusout', commitName);
        core.on(nameInput, 'keydown', event => {
            if (event.isComposing) return;
            if (event.key === 'Enter') {
                event.preventDefault();
                event.stopPropagation();
                commitName();
                nameInput.select();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                renaming = null;
                nameInput.value = nameInput.dataset.shown;
            }
        });

        function show(next) {
            const view = next === 'events' ? 'events' : 'props';
            if (view === tab) return;
            finish();
            tab = view;
            if (core.model) update();
        }

        core.on(tabs, 'click', event => {
            const choice = event.target.closest('[data-tab]');
            if (choice) show(choice.dataset.tab);
        });
        core.on(tabs, 'keydown', event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            show(event.key === 'ArrowLeft' || event.key === 'Home' ? 'props' : 'events');
            tabs.querySelector('[data-tab="' + tab + '"]').focus();
        });

        function focusField(key) {
            if (!core.model) return;
            const event = core.S.events(targets()[0]).includes(key);
            show(event ? 'events' : 'props');
            update();
            if (key === 'Name') {
                nameInput.focus();
                nameInput.select();
                return;
            }
            let element = fields.querySelector(event ? '[data-event="' + CSS.escape(key) + '"]' : '[data-prop="' + CSS.escape(key) + '"]');
            if (!element) return;
            // Groups and tables hand the focus to their first entry.
            if (!element.matches('input, textarea, select, button')) {
                element = element.querySelector('[data-r="1"]') || element.querySelector('input, button') || element;
            }
            const folded = element.closest('.wb-fd-foldbody');
            if (folded?.hidden) folded.parentElement.querySelector('.wb-fd-fold').click();
            element.focus({ preventScroll: true });
            element.select?.();
            const a = element.getBoundingClientRect(), b = fields.getBoundingClientRect();
            if (a.top < b.top || a.bottom > b.bottom) fields.scrollTop += a.top - b.top - b.height / 3;
        }

        function render(what) {
            if (!core.model || what === 'view') return;
            if (what === 'live') {
                // Never rebuild under an edited field; during a drag only the values move.
                if (session || scrub || selected() === chosen) sync();
                else update();
                return;
            }
            // Only the end of a gesture renders the model, so the core has closed an open field step.
            session = null;
            update();
        }

        function flush() {
            endScrub(false);
            finish();
            commitName();
        }

        function clear() {
            session = null;
            closePopover();
            if (scrub) {
                scrub = null;
                window.removeEventListener('keydown', scrubKey, true);
            }
            renaming = null;
            built = chosen = '';
            syncers = [];
            scrolls.clear();
            fields.replaceChildren();
            nameInput.value = '';
        }

        function dispose() {
            clear();
            node.replaceChildren();
        }

        return { render, reset: clear, dispose, show, flush, focus: focusField };
    }

    IDE.createDesignerInspector = createDesignerInspector;
})();
