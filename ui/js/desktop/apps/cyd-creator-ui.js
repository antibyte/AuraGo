// CYD Creator UI kit (P.ui): the shared building blocks of the app chrome, built with P.util.el and
// the stroke icons of P.render. Loaded right after cyd-creator-render.js. Every function also runs in
// the Node fake DOMs of the tests: no selectors, element references are kept on the nodes
// (ccIcon, ccLabel, ccToggle, ccBody), and without createElementNS an icon is an empty span.
(function () {
    'use strict';

    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const SECTIONS_KEY = 'aurago.cydcreator.sections.v1';
    const TONES = { info: 'info', warn: 'alert', danger: 'error', ok: 'check-circle' };
    const FORM_TAGS = { INPUT: true, SELECT: true, TEXTAREA: true };

    function el(...args) { return P.util.el(...args); }
    function classes(...names) { return names.filter(Boolean).join(' '); }
    // kids reads the children of a real node, the shell fake (childNodes) or the designer fake (kids).
    function kids(node) { return Array.from(node.childNodes || node.kids || []); }

    // icon returns the 16 px stroke icon of P.render; CSS sizes it per context.
    function icon(name, cls) {
        if (P.render && typeof document.createElementNS === 'function') return P.render.dom(P.render.icon(name, cls));
        return el('span', { class: classes('cydc-icon', cls), 'aria-hidden': 'true' });
    }

    function spinner() { return el('span', { class: 'cydc-spinner', 'aria-hidden': 'true' }); }

    // swap puts next where old is (or in front of the other children) on every DOM flavour.
    function swap(parent, old, next) {
        if (old && typeof parent.replaceChild === 'function') parent.replaceChild(next, old);
        else if (old) { parent.insertBefore(next, old); old.remove(); }
        else parent.replaceChildren(next, ...kids(parent));
    }

    // build sets the caller's attributes; disabled also becomes the property the fakes read.
    function build(tag, base, dataset, attrs) {
        const node = el(tag, Object.assign({}, base, attrs || {}, dataset ? { dataset } : null));
        if (attrs && attrs.disabled) node.disabled = true;
        return node;
    }

    // button({label, icon, kind: 'primary'|'ghost'|'danger', small, cls, dataset, attrs}).
    function button(spec) {
        const s = spec || {};
        const node = build('button', {
            type: 'button',
            class: classes('cydc-btn', s.kind && 'cydc-btn--' + s.kind, s.small && 'cydc-btn--small', s.cls)
        }, s.dataset, s.attrs);
        node.ccIconName = s.icon || '';
        node.ccIcon = s.icon ? icon(s.icon) : null;
        node.ccLabel = el('span', { class: 'cydc-btn-label' }, s.label == null ? '' : String(s.label));
        if (node.ccIcon) node.appendChild(node.ccIcon);
        node.appendChild(node.ccLabel);
        return node;
    }

    // iconButton({label, icon, cls, dataset, attrs}): the label is the accessible name and tooltip.
    function iconButton(spec) {
        const s = spec || {};
        const label = s.label == null ? '' : String(s.label);
        const node = build('button', {
            type: 'button', class: classes('cydc-icon-btn', s.cls), 'aria-label': label, title: label
        }, s.dataset, s.attrs);
        node.ccIconName = s.icon || '';
        node.ccIcon = s.icon ? icon(s.icon) : null;
        if (node.ccIcon) node.appendChild(node.ccIcon);
        return node;
    }

    // setIcon swaps the icon in place; while busy the new icon waits behind the spinner.
    function setIcon(node, name) {
        if (!node) return;
        node.ccIconName = name || '';
        if (node.ccBusy) return;
        const next = name ? icon(name) : null;
        if (next) swap(node, node.ccIcon, next);
        else if (node.ccIcon) node.ccIcon.remove();
        node.ccIcon = next;
    }

    // setBusy swaps the icon with the spinner; the label stays. It does not disable the button.
    function setBusy(node, on) {
        if (!node || !!node.ccBusy === !!on) return;
        if (on) {
            const spin = spinner();
            swap(node, node.ccIcon, spin);
            node.ccIcon = spin;
            node.ccBusy = true;
            node.setAttribute('aria-busy', 'true');
            node.classList.add('is-busy');
            return;
        }
        const old = node.ccIcon;
        node.ccBusy = false;
        node.removeAttribute && node.removeAttribute('aria-busy');
        node.classList.remove('is-busy');
        if (node.ccIconName) {
            node.ccIcon = icon(node.ccIconName);
            swap(node, old, node.ccIcon);
        } else {
            old.remove();
            node.ccIcon = null;
        }
    }

    // setLabel changes the visible label of a button, or name and tooltip of an icon button.
    function setLabel(node, text) {
        if (!node) return;
        const value = text == null ? '' : String(text);
        if (node.ccLabel) { node.ccLabel.replaceChildren(document.createTextNode(value)); return; }
        node.setAttribute('aria-label', value);
        node.setAttribute('title', value);
    }

    // empty({icon, title, text, actions, cls, dataset}): the rich empty state.
    function empty(spec) {
        const s = spec || {};
        const actions = [].concat(s.actions || []).filter(Boolean);
        const node = build('div', { class: classes('cydc-empty', 'cydc-empty--rich', s.cls) }, s.dataset, null);
        if (s.icon) node.appendChild(el('span', { class: 'cydc-empty-icon', 'aria-hidden': 'true' }, icon(s.icon)));
        if (s.title) node.appendChild(el('p', { class: 'cydc-empty-title' }, String(s.title)));
        if (s.text) node.appendChild(el('p', { class: 'cydc-empty-text' }, String(s.text)));
        if (actions.length) node.appendChild(el('div', { class: 'cydc-empty-actions' }, actions));
        return node;
    }

    // segmented({label, options: [{value, label, icon, disabled, title}], value, onChange, dataset}):
    // a radiogroup with a roving tab stop; arrows, Home and End choose. set() does not call onChange.
    function segmented(spec) {
        const s = spec || {};
        const items = (s.options || []).map(option => {
            const node = build('button', {
                type: 'button', class: 'cydc-seg', role: 'radio',
                title: option.title || null,
                'aria-label': option.label ? null : (option.title || String(option.value))
            }, { ccValue: option.value }, null);
            if (option.icon) node.appendChild(icon(option.icon));
            if (option.label) node.appendChild(el('span', { class: 'cydc-seg-label' }, String(option.label)));
            return { value: option.value, node, off: !!option.disabled };
        });
        const root = build('div', { class: 'cydc-segmented', role: 'radiogroup', 'aria-label': s.label || null }, s.dataset, null);
        let current = s.value;

        function sync() {
            const chosen = items.find(i => i.value === current && !i.off);
            const stop = chosen || items.find(i => !i.off);
            items.forEach(i => {
                i.node.disabled = i.off;
                if (i.off) i.node.setAttribute('disabled', ''); else if (i.node.removeAttribute) i.node.removeAttribute('disabled');
                i.node.setAttribute('aria-checked', i.value === current ? 'true' : 'false');
                i.node.setAttribute('tabindex', i === stop ? '0' : '-1');
            });
        }
        function choose(item) {
            if (!item || item.off || item.value === current) return;
            current = item.value;
            sync();
            if (typeof s.onChange === 'function') s.onChange(current);
        }
        function step(from, delta) {
            const n = items.length;
            for (let i = 1; i <= n; i++) {
                const next = items[((from + delta * i) % n + n) % n];
                if (!next.off) return next;
            }
            return null;
        }
        items.forEach((item, index) => {
            item.node.addEventListener('click', () => choose(item));
            item.node.addEventListener('keydown', event => {
                const key = event.key;
                let next = null;
                if (key === 'ArrowRight' || key === 'ArrowDown') next = step(index, 1);
                else if (key === 'ArrowLeft' || key === 'ArrowUp') next = step(index, -1);
                else if (key === 'Home') next = step(-1, 1);
                else if (key === 'End') next = step(items.length, -1);
                else return;
                if (event.preventDefault) event.preventDefault();
                if (event.stopPropagation) event.stopPropagation();
                if (!next) return;
                next.node.focus();
                choose(next);
            });
            root.appendChild(item.node);
        });
        sync();
        return {
            el: root,
            get: () => current,
            set(value) { current = value; sync(); },
            setDisabled(value, off) {
                items.forEach(i => { if (i.value === value) i.off = !!off; });
                sync();
            }
        };
    }

    // field({label, control, help, forId}): label above control above help. A native form control
    // gets the label and the help wired to it; other controls get a plain heading.
    function field(spec) {
        const s = spec || {};
        const control = s.control;
        const native = !!(control && FORM_TAGS[control.tagName]);
        let forId = s.forId || '';
        if (native && !forId) forId = control.getAttribute('id') || P.util.uid('cc_field');
        if (native && !control.getAttribute('id')) control.setAttribute('id', forId);
        const label = s.label == null ? null : el(forId ? 'label' : 'span', { class: 'cydc-form-label', for: forId || null }, String(s.label));
        const help = s.help ? el('p', { class: 'cydc-form-help', id: P.util.uid('cc_help') }, String(s.help)) : null;
        if (help && native) control.setAttribute('aria-describedby', help.getAttribute('id'));
        return el('div', { class: 'cydc-form-field' }, label, control || null, help);
    }

    // callout({tone: 'info'|'warn'|'danger'|'ok', icon, text, detail, actions, role, dataset, tag}).
    // The text stays the first child (detail second); the icon is last and CSS puts it in front.
    function callout(spec) {
        const s = spec || {};
        const tone = Object.prototype.hasOwnProperty.call(TONES, s.tone) ? s.tone : 'info';
        const actions = [].concat(s.actions || []).filter(Boolean);
        const node = build(s.tag || 'div', { class: 'cydc-banner cydc-banner--' + tone, role: s.role || null }, s.dataset, null);
        node.appendChild(el('span', { class: 'cydc-banner-text' }, s.text == null ? '' : String(s.text)));
        if (s.detail) node.appendChild(el('span', { class: 'cydc-banner-detail' }, String(s.detail)));
        if (actions.length) node.appendChild(el('div', { class: 'cydc-banner-actions' }, actions));
        node.appendChild(icon(s.icon || TONES[tone]));
        return node;
    }

    function readSections() {
        try {
            const data = JSON.parse(window.localStorage.getItem(SECTIONS_KEY));
            return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
        } catch (_) {
            return {};
        }
    }
    function writeSection(key, open) {
        try {
            const data = readSections();
            data[key] = !!open;
            window.localStorage.setItem(SECTIONS_KEY, JSON.stringify(data));
        } catch (_) { /* private mode or full storage: the choice lasts for this window */ }
    }

    // disclosure({title, open, actions, body, cls, storageKey, onToggle}) → section with the
    // references ccToggle, ccTitle, ccBody and ccSetOpen(open). A saved choice beats `open`.
    function disclosure(spec) {
        const s = spec || {};
        const saved = s.storageKey ? readSections()[s.storageKey] : undefined;
        let open = typeof saved === 'boolean' ? saved : s.open !== false;
        const bodyId = P.util.uid('cc_section');
        const title = el('span', { class: 'cydc-section-title' }, s.title == null ? '' : String(s.title));
        const toggle = el('button', { type: 'button', class: 'cydc-section-toggle', 'aria-controls': bodyId }, icon('chevron-right', 'cydc-section-chevron'), title);
        const actions = [].concat(s.actions || []).filter(Boolean);
        const body = el('div', { class: 'cydc-section-body', id: bodyId }, s.body || null);
        const section = el('section', { class: classes('cydc-section', s.cls) },
            el('div', { class: 'cydc-section-head' }, toggle, actions.length ? el('div', { class: 'cydc-section-actions' }, actions) : null),
            body);
        function apply() {
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            section.dataset.ccOpen = open ? 'true' : 'false';
            body.hidden = !open;
        }
        function setOpen(next) {
            open = !!next;
            apply();
        }
        toggle.addEventListener('click', () => {
            setOpen(!open);
            if (s.storageKey) writeSection(s.storageKey, open);
            if (typeof s.onToggle === 'function') s.onToggle(open);
        });
        apply();
        section.ccToggle = toggle;
        section.ccTitle = title;
        section.ccBody = body;
        section.ccSetOpen = setOpen;
        return section;
    }

    // range keeps --cc-fill (the accent part of the track) in step with a range input. Call it once
    // after building the input, and again after setting its value from code.
    function range(input) {
        if (!input) return input;
        const sync = () => {
            const min = Number(input.min || (input.getAttribute && input.getAttribute('min')) || 0);
            const max = Number(input.max || (input.getAttribute && input.getAttribute('max')) || 100);
            const value = Number(input.value);
            const fraction = max > min && Number.isFinite(value) ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
            input.style.setProperty('--cc-fill', Math.round(fraction * 1000) / 10 + '%');
        };
        if (!input.ccRange) { input.ccRange = true; input.addEventListener('input', sync); }
        sync();
        return input;
    }

    P.ui = { icon, button, iconButton, setIcon, setBusy, setLabel, empty, segmented, field, callout, disclosure, range };
})();
