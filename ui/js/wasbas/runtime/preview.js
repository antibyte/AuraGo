// IDE-only driver in the opaque program frame. The parent initiates each test
// with a private port. No selectors, script, browser shortcuts or URLs cross it.
(function (R) {
    'use strict';
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    const visible = node => !node.hidden && node.getClientRects().length;
    const styleKeys = ('display position box-sizing width height min-width min-height max-width max-height ' +
        'left top right bottom margin padding border border-radius box-shadow z-index overflow opacity ' +
        'background color font line-height letter-spacing white-space text-align text-overflow text-decoration ' +
        'vertical-align align-items align-content justify-content justify-items grid-template-columns grid-template-rows ' +
        'grid-area flex flex-flow gap transform transform-origin object-fit image-rendering accent-color ' +
        'border-collapse border-spacing appearance overflow-wrap word-break').split(' ');

    // Clone only the rendered program surface. Capture current form values, glyphs,
    // canvas pixels and computed layout without reading the parent or fetching CSS.
    async function drawDOM(ctx, surfaces, width, height) {
        const container = document.createElement('div');
        container.style.cssText = 'position:relative;overflow:hidden;width:100%;height:100%';
        let count = 0;
        function clone(node) {
            if (++count > 12000) throw new Error('preview too complex');
            if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.data);
            if (node.nodeType !== Node.ELEMENT_NODE || !visible(node) ||
                node.matches('script,style,iframe,object,link,video,audio,input[type=file]')) return null;
            const css = getComputedStyle(node);
            if (css.visibility === 'hidden') return null;
            const el = document.createElement(node.matches('canvas') ? 'img' : node.localName);
            for (const key of styleKeys) {
                const value = css.getPropertyValue(key);
                if (value && !value.includes('url(')) el.style.setProperty(key, value);
            }
            if (css.position === 'fixed' || node.localName === 'dialog') el.style.position = 'absolute';
            if (node.localName === 'canvas') el.src = node.toDataURL();
            if (node.localName === 'img' && node.src.startsWith('data:image/')) el.src = node.src;
            if (node.localName === 'dialog') el.setAttribute('open', '');
            if (node.localName === 'input') {
                el.type = node.type === 'password' ? 'text' : node.type;
                el.setAttribute('value', node.type === 'password' ? '•'.repeat(Math.min(12, node.value.length)) : node.value);
                if (node.checked) el.setAttribute('checked', '');
                for (const name of ['min','max','step']) if (node[name]) el.setAttribute(name, node[name]);
            }
            if (node.localName === 'option' && node.selected) el.setAttribute('selected', '');
            if (node.localName === 'select' && node.size) el.setAttribute('size', node.size);
            if (node.localName === 'textarea') el.textContent = node.value;
            else for (const child of node.childNodes) {
                const item = clone(child);
                if (item) el.appendChild(item);
            }
            return el;
        }
        for (const node of surfaces) {
            const item = clone(node);
            if (item) container.append(item);
        }
        const body = new XMLSerializer().serializeToString(container);
        if (body.length > 12000000) throw new Error('preview too large');
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
            '"><foreignObject width="100%" height="100%">' + body + '</foreignObject></svg>';
        const image = new Image();
        image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        await image.decode();
        ctx.drawImage(image, 0, 0);
    }

    async function capture(present) {
        const w = innerWidth, h = innerHeight;
        if (!w || !h) throw new Error('hidden preview');
        const scale = Math.min(1, 1280 / w, 960 / h);
        const out = document.createElement('canvas');
        out.width = Math.max(1, Math.round(w * scale));
        out.height = Math.max(1, Math.round(h * scale));
        const ctx = out.getContext('2d', { alpha:false });
        ctx.scale(out.width / w, out.height / h);
        const surfaces = [...document.querySelectorAll('body > :is(#wb-screen,.wb-canvas,.wb-qb,.wbf-viewport,dialog[open])')].filter(visible);
        if (!surfaces.length) throw new Error('missing surface');
        if (document.querySelector('.wb-canvas:not([hidden])')) present();
        for (const node of surfaces) {
            if (node.localName !== 'canvas') continue;
            const r = node.getBoundingClientRect();
            const fit = Math.min(r.width / node.width, r.height / node.height);
            const dw = node.classList.contains('wb-qb') ? r.width : node.width * fit;
            const dh = node.classList.contains('wb-qb') ? r.height : node.height * fit;
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(node, r.left + (r.width - dw) / 2, r.top + (r.height - dh) / 2, dw, dh);
        }
        const dom = surfaces.filter(node => node.localName !== 'canvas');
        if (dom.length) await drawDOM(ctx, dom, w, h);
        let image = out.toDataURL('image/jpeg', 0.9);
        if (image.length > 1500000) image = out.toDataURL('image/jpeg', 0.65);
        if (image.length > 1500000 || w !== innerWidth || h !== innerHeight) throw new Error('invalid capture');
        return { image, width:out.width, height:out.height, w, h };
    }

    function keyCode(key) {
        if (/^[A-Za-z]$/.test(key)) return 'Key' + key.toUpperCase();
        if (/^[0-9]$/.test(key)) return 'Digit' + key;
        return key === ' ' ? 'Space' : key;
    }

    function edit(field, key) {
        if (field.readOnly || field.disabled || field.type === 'password') return;
        if (field.matches('textarea,input[type=text]')) {
            let from = field.selectionStart, to = field.selectionEnd;
            let insert = key;
            if (key === 'Backspace' || key === 'Delete') {
                if (from === to) {
                    if (key === 'Backspace') from = Math.max(0, from - 1);
                    else to = Math.min(field.value.length, to + 1);
                    if (from === to) return;
                }
                insert = '';
            } else if (['ArrowLeft','ArrowRight','Home','End'].includes(key)) {
                const pos = key === 'Home' ? 0 : key === 'End' ? field.value.length :
                    key === 'ArrowLeft' ? Math.max(0, from - (from === to ? 1 : 0)) : Math.min(field.value.length, to + (from === to ? 1 : 0));
                field.setSelectionRange(pos, pos);
                return;
            } else if (key === 'Enter' && field.localName === 'textarea') insert = '\n';
            else if ([...key].length !== 1) return;
            if (field.maxLength >= 0 && field.value.length - (to - from) + insert.length > field.maxLength) return;
            field.setRangeText(insert, from, to, 'end');
            field.dispatchEvent(new Event('input', { bubbles:true }));
        } else if (field.matches('select') && ['ArrowDown','ArrowUp'].includes(key)) {
            field.selectedIndex = Math.max(0, Math.min(field.length - 1, field.selectedIndex + (key === 'ArrowDown' ? 1 : -1)));
            field.dispatchEvent(new Event('input', { bubbles:true }));
            field.dispatchEvent(new Event('change', { bubbles:true }));
        } else if ((key === 'Enter' || key === ' ') && field.matches('button,input[type=checkbox],input[type=radio]')) field.click();
        else if (field.isContentEditable && [...key].length === 1) {
            field.append(document.createTextNode(key));
            field.dispatchEvent(new Event('input', { bubbles:true }));
        }
    }

    async function press(key, ms, active) {
        if (key === 'Space') key = ' ';
        const field = document.activeElement || document.body;
        if (field.matches('input[type=password],input[type=file]')) return;
        const options = { key, code:keyCode(key), bubbles:true, cancelable:true };
        if (field.dispatchEvent(new KeyboardEvent('keydown', options))) {
            if (key === 'Tab') {
                const scope = document.querySelector('dialog[open],.wbf-viewport');
                const list = [...(scope?.querySelectorAll('input,button,select,textarea,[tabindex],[contenteditable=true]') || [])]
                    .filter(n => visible(n) && !n.disabled && n.tabIndex >= 0 && !n.closest('[inert]') && !n.matches('input[type=file],input[type=password]'))
                    .sort((a,b) => (a.tabIndex || 32768) - (b.tabIndex || 32768));
                if (list.length) list[(list.indexOf(field) + 1) % list.length].focus({ preventScroll:true });
            } else edit(field, key);
        }
        if (ms) await delay(ms);
        if (active()) field.dispatchEvent(new KeyboardEvent('keyup', options));
    }

    async function pointer(a, shot, active) {
        function point(x,y) {
            if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= shot.width || y >= shot.height) throw new Error('bad point');
            return { clientX:(x + 0.5) * shot.w / shot.width, clientY:(y + 0.5) * shot.h / shot.height };
        }
        const start = point(a.x, a.y);
        const end = a.kind === 'drag' ? point(a.toX, a.toY) : start;
        const hit = document.elementFromPoint(start.clientX, start.clientY);
        if (!hit || hit.closest('[inert],:disabled,input[type=file],input[type=password],a,.wbf-Icon[role=img]')) return;
        const target = hit.closest('button,input,textarea,select,[contenteditable=true]') || hit;
        const dispatch = (type, where, buttons = 0) => target.dispatchEvent(new PointerEvent(type,
            { ...where, pointerType:'mouse', pointerId:71, button:0, buttons, bubbles:true, cancelable:true }));
        dispatch('pointermove', start);
        if (a.kind === 'move') return;
        if (a.kind === 'scroll') {
            if (!Number.isInteger(a.delta) || Math.abs(a.delta) > 800) throw new Error('bad scroll');
            if (target.dispatchEvent(new WheelEvent('wheel', { ...start, deltaY:a.delta, bubbles:true, cancelable:true }))) {
                for (let n = target; n && n !== document.body; n = n.parentElement) {
                    if (n.scrollHeight > n.clientHeight) { n.scrollTop += a.delta; break; }
                }
            }
            return;
        }
        for (let i=0; i<(a.kind === 'double' ? 2 : 1); i++) {
            if (!active()) return;
            dispatch('pointerdown', start, 1);
            target.focus({ preventScroll:true });
            if (a.kind === 'drag') {
                for (let j=1; j<=8; j++) {
                    await delay(28);
                    if (!active()) return;
                    dispatch('pointermove', { clientX:start.clientX + (end.clientX-start.clientX)*j/8,
                        clientY:start.clientY + (end.clientY-start.clientY)*j/8 }, 1);
                }
            } else await delay(55);
            if (!active()) return;
            dispatch('pointerup', end);
            if (a.kind !== 'drag') dispatch('click', end);
        }
        if (a.kind === 'double') dispatch('dblclick', end);
    }

    async function act(a, shot, active) {
        const ms = a.ms ?? 0;
        if (!Number.isInteger(ms) || ms < 0 || ms > 1000) throw new Error('bad time');
        switch (a.kind) {
        case 'click': case 'double': case 'move': case 'drag': case 'scroll': return pointer(a, shot, active);
        case 'wait': return delay(ms);
        case 'key':
            if (typeof a.key !== 'string' || !/^(?:[ -~]|Enter|Tab|Space|Backspace|Delete|Escape|Home|End|PageUp|PageDown|Arrow(?:Left|Right|Up|Down))$/.test(a.key)) throw new Error('bad key');
            return press(a.key, ms || 70, active);
        case 'type':
            if (typeof a.text !== 'string' || [...a.text].length > 160 || /[\r\n\0]/.test(a.text)) throw new Error('bad text');
            for (const key of a.text) {
                if (!active()) return;
                await press(key, 0, active);
            }
            return;
        default: throw new Error('bad action');
        }
    }

    R.installPreview = function (origin, session, present) {
        let current;
        window.addEventListener('message', event => {
            const msg = event.data;
            if (event.source !== parent || event.origin !== origin || msg?.type !== 'wb:preview' ||
                !msg.runId || !session.preview(msg.runId) || !event.ports[0]) return;
            current?.close();
            const port = current = event.ports[0];
            const valid = () => current === port && !!session.preview(msg.runId);
            const active = () => valid() && session.preview(msg.runId) === 'running';
            let count = 0, shot, busy = false;
            port.onmessage = async ({ data }) => {
                if (data?.stop) {
                    if (active()) session.blur();
                    if (current === port) current = null;
                    port.close();
                    return;
                }
                if (!valid() || busy || ++count > 6) return;
                busy = true;
                try {
                    const actions = data?.actions;
                    if (!Array.isArray(actions) || actions.length > 4 || (actions.length && !shot)) throw new Error('bad batch');
                    for (const a of actions) {
                        if (!active()) break;
                        if (innerWidth !== shot.w || innerHeight !== shot.h) throw new Error('resized');
                        await act(a, shot, active);
                    }
                    await delay(180);
                    if (!valid()) return;
                    shot = await capture(present);
                    if (valid()) port.postMessage({ image:shot.image, finished:!active() });
                } catch {
                    if (valid()) port.postMessage({ error:true });
                } finally { busy = false; }
            };
        });
    };
})(globalThis.WasBasRuntime);
