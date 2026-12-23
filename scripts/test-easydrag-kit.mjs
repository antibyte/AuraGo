// W1a Part B (FD-09): the kit. disclosure toggles aria-expanded and shows its body, callout carries the
// status disc and no border, chip is neutral, toast carries an action, modal() below 600px gets the
// sheet class. Runs on the miniDom stub of test-easydrag.mjs, which calls run(env); alone this file
// only has to import.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

export async function run({ apps, miniDom, eq }) {
    const dom = miniDom();
    const timers = [];
    const box = vm.createContext({
        window: {}, navigator: { platform: 'Linux' }, crypto: webcrypto, document: dom.document, console, Intl, Date, Set, Map,
        requestAnimationFrame: fn => { fn(); return 1; },
        setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
        clearTimeout: id => { if (timers[id - 1]) timers[id - 1].fn = null; },
        Event: class { constructor(type, init) { Object.assign(this, init, { type }); } }
    });
    for (const file of ['easydrag-core.js', 'easydrag-format.js', 'easydrag-kit.js']) vm.runInContext(fs.readFileSync(path.join(apps, file), 'utf8'), box, { filename: file });
    const ED = box.window.EasyDrag;
    ED.status = { disc: (value, size) => '<span class="ed-status-disc" data-status="' + value + '" role="img" aria-label="' + value + '"></span>' };
    const kit = ED.kit;

    // disclosure: closed at first, the head toggles it, the body follows, the head names the body
    // choices mirrors a select as a radio group
    {
        const holder = new dom.El('div', {});
        const select = holder.appendChild(new dom.El('select', {}));
        select.value = 'b';
        let changes = 0;
        select.dispatchEvent = () => { changes++; return true; };
        const picked = kit.choices(select, { labelledBy: 'x', options: [{ value: 'a', name: 'A', hint: 'first' }, { value: 'b', name: 'B' }] });
        const radios = picked.el.querySelectorAll('[data-ed-choice]');
        const checked = () => radios.map(r => r.getAttribute('aria-checked') + r.getAttribute('tabindex'));
        eq('kit choices hides the select and checks its value', [select.hidden, picked.el.getAttribute('role'), picked.el.getAttribute('aria-labelledby'), checked()], [true, 'radiogroup', 'x', ['false-1', 'true0']]);
        picked.el.fire('click', { target: radios[0] });
        eq('kit choices a click picks and fires change', [select.value, changes, checked()], ['a', 1, ['true0', 'false-1']]);
        picked.el.fire('keydown', { target: radios[0], key: 'ArrowRight' });
        eq('kit choices an arrow moves and picks', [select.value, changes], ['b', 2]);
        select.disabled = true;
        picked.paint();
        picked.el.fire('click', { target: radios[0] });
        eq('kit choices follows a disabled select', [select.value, changes, radios.map(r => r.disabled)], ['b', 2, [true, true]]);
    }
    const d = kit.disclosure({ title: 'Notes', count: 3, body: '<p class="ed-hint">x</p>' });
    const head = d.querySelector('.ed-disclosure-head'), body = d.querySelector('.ed-disclosure-body');
    eq('kit disclosure starts closed and names its body',
        [head.getAttribute('aria-expanded'), body.getAttribute('hidden') !== null, head.getAttribute('aria-controls') === body.id && body.id !== '', head.localName, kit.isOpen(d)],
        ['false', true, true, 'button', false]);
    eq('kit disclosure shows title and count', [d.querySelector('.ed-disclosure-title').textContent, d.querySelector('.ed-disclosure-count').textContent], ['Notes', '3']);
    head.fire('click');
    eq('kit disclosure opens on a click', [head.getAttribute('aria-expanded'), body.getAttribute('hidden'), kit.isOpen(d)], ['true', null, true]);
    head.fire('click');
    eq('kit disclosure closes on the next click', [head.getAttribute('aria-expanded'), body.getAttribute('hidden') !== null], ['false', true]);
    kit.setOpen(d, true); kit.setTitle(d, 'Other'); kit.setCount(d, '');
    eq('kit disclosure setOpen, setTitle and setCount', [kit.isOpen(d), d.querySelector('.ed-disclosure-title').textContent, d.querySelector('.ed-disclosure-count').getAttribute('hidden') !== null], [true, 'Other', true]);
    eq('kit disclosure open option', kit.isOpen(kit.disclosure({ title: 'a', open: true })), true);

    // the markup form works through one delegated listener on the app root
    const root = new dom.El('div', { class: 'ed-app' });
    kit.attach(root);
    const holder = root.appendChild(new dom.El('div', {}));
    holder.innerHTML = kit.disclosureMarkup({ title: 'A', className: 'ed-x', attrs: { 'data-ed-probe': '' }, open: false, body: '<p>b</p>' });
    const marked = holder.querySelector('.ed-x');
    eq('kit markup form carries class and attribute and starts closed', [!!marked, marked.getAttribute('data-ed-probe'), kit.isOpen(marked)], [true, '', false]);
    marked.querySelector('.ed-disclosure-head').fire('click');
    eq('kit markup form toggles through the delegated listener', kit.isOpen(marked), true);
    const own = kit.disclosure({ title: 'own' });
    root.appendChild(own);
    own.querySelector('.ed-disclosure-head').fire('click');
    eq('kit element form is not toggled twice under an attached root', kit.isOpen(own), true);

    // callout: disc in front, status on the element, no legacy variant class
    const c = kit.callout({ status: 'failed', text: 'Broken', action: { label: 'Retry', onClick: () => { c.fired = true; } } });
    eq('kit callout carries the status disc and the status',
        [c.getAttribute('data-status'), !!c.querySelector('.ed-status-disc'), c.className, c.querySelector('.ed-callout-text').textContent, c.querySelector('.ed-callout-action') !== null],
        ['failed', true, 'ed-callout', 'Broken', true]);
    c.querySelector('.ed-callout-action').fire('click');
    eq('kit callout action runs', c.fired, true);
    const info = kit.callout({ text: 'Hint' });
    eq('kit callout defaults to info with its own disc', [info.getAttribute('data-status'), !!info.querySelector('.ed-callout-disc')], ['info', true]);
    const css = fs.readFileSync(path.join(apps, '../../../css/desktop-app-easydrag.css'), 'utf8').replace(/\r\n/g, '\n');
    const rule = /\n\.ed-callout \{([^}]*)\}/.exec(css);
    eq('kit callout rule has no border and no input-like inset', [!!rule, rule && /border:\s*0/.test(rule[1]), rule && /inset/.test(rule[1])], [true, true, false]);

    // chip: neutral, optional glyph
    const chip = kit.chip({ text: 'sends mail', glyph: 'send' });
    eq('kit chip is neutral with a glyph', [chip.className, chip.querySelector('.ed-chip-text').textContent, !!chip.querySelector('svg')], ['ed-chip ed-chip--neutral', 'sends mail', true]);

    // toolbar: one button per item, order kept
    let picked = '';
    const bar = kit.toolbar([{ id: 'a', label: 'A', onClick: () => { picked += 'a'; } }, null, { id: 'b', label: 'B', icon: 'play', pressed: true, onClick: () => { picked += 'b'; } }]);
    const items = bar.querySelectorAll('.ed-toolbar-item');
    items[0].fire('click'); items[1].fire('click');
    eq('kit toolbar builds equal items', [bar.className, items.length, items[1].getAttribute('aria-pressed'), picked], ['ed-toolbar', 2, 'true', 'ab']);

    // toast: disc, text, one action; the action hides it first and then runs
    const host = new dom.El('div', {});
    let acted = 0, hidden = 0;
    const toast = kit.toast({ status: 'ok', text: 'Gone', host, closeLabel: 'Close', action: { label: 'Undo', onClick: () => { acted++; } }, onHide: () => { hidden++; } });
    const el = host.querySelector('[data-ed-toast]');
    eq('kit toast shows disc, text and action', [el.hidden, !!el.querySelector('.ed-status-disc'), el.querySelector('[data-ed-toast-text]').textContent, el.querySelector('[data-ed-toast-action] span').textContent], [false, true, 'Gone', 'Undo']);
    el.querySelector('[data-ed-toast-action]').fire('click');
    eq('kit toast action hides the toast and runs once', [el.hidden, acted, hidden], [true, 1, 1]);
    toast.show('Again');
    eq('kit toast shows again with a new text and closes after its time', [el.hidden, el.querySelector('[data-ed-toast-text]').textContent, timers.some(t => t.fn && t.ms === 8000)], [false, 'Again', true]);
    el.querySelector('[data-ed-toast-close]').fire('click');
    eq('kit toast close button hides it', el.hidden, true);
    toast.dispose();
    eq('kit toast dispose removes it', host.querySelector('[data-ed-toast]'), null);
    let note = null;
    const none = kit.toast({ status: 'failed', text: 'Failed', notify: n => { note = n; } });
    eq('kit toast without a host wraps notify', [none, note], [null, { title: 'EasyDrag', message: 'Failed', type: 'error' }]);

    // modal(): the sheet class below 600 px of window width, with a grab bar in every dialog
    const open = width => {
        const win = new dom.El('div', { class: 'ed-app' });
        win.clientWidth = width;
        const dialog = ED.core.modal(win, { title: 'T', closeLabel: 'Close', body: '<p>b</p>', actions: [{ id: 'ok', label: 'OK', primary: true }] });
        return dialog;
    };
    const flags = [390, 599, 600, 1280].map(w => open(w).el.classList.contains('ed-sheet'));
    eq('kit modal() is a sheet below 600 px and a dialog from 600 px', flags, [true, true, false, false]);
    eq('kit modal() has a grab bar', !!open(390).el.querySelector('.ed-sheet-grab'), true);
    const noWidth = new dom.El('div', {});
    eq('kit modal() with an unmeasured host stays a dialog', ED.core.modal(noWidth, { title: 'T', body: '' }).el.classList.contains('ed-sheet'), false);

    // limit(): the length note of a capped input (W1b B.7). A counter input shows "count / max" from 90 % and
    // goes over at max + 1; a one-line input shows the cap message at max; both hide again when shorter.
    const limitT = (key, vars) => (key === 'easydrag.ui.limit_counter' ? vars.count + ' / ' + vars.max : 'At most ' + vars.max + ' characters.');
    const typeInto = (input, text) => { input.value = text; input.fire('input'); };
    const shown = note => note.getAttribute('hidden') === null;
    {
        const form = new dom.El('div', {});
        const area = form.appendChild(new dom.El('textarea', {}));
        const guard = kit.limit(area, { max: 2000, counter: true, t: limitT });
        const note = form.children[1];
        const live = form.children[2];
        eq('kit limit adds a hidden note that describes the input, and a separate polite live region after it',
            [form.children.length, note.className, note.getAttribute('aria-live'), shown(note), area.getAttribute('aria-describedby') === note.id && note.id !== '', live.className, live.getAttribute('aria-live'), live.textContent || ''],
            [3, 'ed-limit', null, false, true, 'ed-sr-only', 'polite', '']);
        const at = n => { typeInto(area, 'x'.repeat(n)); return [shown(note), note.textContent, note.classList.contains('is-over')]; };
        eq('kit limit counter: hidden at 50 % and just below 90 %', [at(1000), at(1799)], [[false, '', false], [false, '', false]]);
        eq('kit limit counter: shown from 90 % in the UI number format', at(1800), [true, '1,800 / 2,000', false]);
        eq('kit limit counter: the live region speaks when the counter appears, not on each keystroke inside the band',
            [live.textContent, (at(1850), live.textContent), (at(1999), live.textContent)], ['1,800 / 2,000', '1,800 / 2,000', '1,800 / 2,000']);
        // A textarea with maxlength stops at max and never goes over: reaching the cap is a spoken state of its own.
        eq('kit limit counter: still a counter at the limit, and the live region speaks the cap once', [at(2000), live.textContent, (at(2000), live.textContent)], [[true, '2,000 / 2,000', false], '2,000 / 2,000', '2,000 / 2,000']);
        eq('kit limit counter: over the limit one character later', at(2001), [true, '2,001 / 2,000', true]);
        eq('kit limit counter: the live region speaks again when the text goes over the limit', live.textContent, '2,001 / 2,000');
        eq('kit limit counter: hidden again when the text is short, and the live region is quiet', [at(1000), live.textContent], [[false, '', false], '']);
        guard.detach();
        eq('kit limit detach removes the note and the description', [form.children.length, area.getAttribute('aria-describedby')], [1, null]);
    }
    {
        const form = new dom.El('div', {});
        const label = form.appendChild(new dom.El('label', {}));
        const input = label.appendChild(new dom.El('input', { 'aria-describedby': 'help' }));
        kit.limit(input, { max: 120, counter: false, t: limitT });
        const note = form.children[1];
        eq('kit limit puts the note after the label, not inside it, and keeps an existing description',
            [label.children.length, form.children.length, input.getAttribute('aria-describedby')], [1, 3, 'help ' + note.id]);
        const at = n => { typeInto(input, 'x'.repeat(n)); return [shown(note), note.textContent]; };
        eq('kit limit cap message: hidden below the limit, shown at it, hidden again below', [at(0), at(119), at(120), at(125), at(60)],
            [[false, ''], [false, ''], [true, 'At most 120 characters.'], [true, 'At most 120 characters.'], [false, '']]);
    }
    {
        const form = new dom.El('div', {});
        const input = form.appendChild(new dom.El('input', {}));
        kit.limit(input, { max: 80, counter: false, count: value => Array.from(value).length, t: limitT });
        const note = form.children[1];
        const smile = String.fromCodePoint(0x1F600);
        typeInto(input, smile.repeat(79));
        const below = shown(note);
        typeInto(input, smile.repeat(80));
        eq('kit limit counts with the given function: 80 code points are the limit, 79 are not', [below, shown(note), input.value.length], [false, true, 160]);
    }

    // flash(): the text sits on the button for 2 s, then label, title and look come back
    {
        const button = new dom.El('button', { 'aria-label': 'Copy JSON', title: 'Copy JSON' });
        const icon = button.appendChild(new dom.El('svg', {}));
        kit.flash(button, 'Copied');
        const timer = timers[timers.length - 1];
        eq('kit flash shows the text, names the button by it and arms 2 seconds',
            [button.querySelector('.ed-flash-text').textContent, button.getAttribute('aria-label'), button.getAttribute('title'), button.getAttribute('data-ed-flash'), timer.ms, button.children.includes(icon)],
            ['Copied', 'Copied', 'Copied', '', 2000, true]);
        kit.flash(button, 'Copied');
        eq('kit flash twice restarts the time and keeps one text', [button.querySelectorAll('.ed-flash-text').length, timer.fn], [1, null]);
        timers[timers.length - 1].fn();
        eq('kit flash gives the button back its label, title and look',
            [button.querySelector('.ed-flash-text'), button.getAttribute('aria-label'), button.getAttribute('title'), button.getAttribute('data-ed-flash')], [null, 'Copy JSON', 'Copy JSON', null]);
    }
}
