// Mailer gestures: dragging mails onto the rail, swiping a row and holding it on touch.
(function () {
    'use strict';

    const MIME = 'application/x-aurago-mail';
    const SWIPE = 96;
    const HOLD_MS = 480;
    const OPEN_GROUP_MS = 600;
    const EDGE = 46;
    const BACK = 'cubic-bezier(.34,1.4,.64,1)';

    function mount(inst) {
        const V = window.MailerViews;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const icon = (name, size) => window.MailerIcons.icon(name, size);
        const root = inst.mailerRoot;
        const list = root.querySelector('[data-thread-list]'), nav = root.querySelector('[data-folder-nav]');
        const still = () => window.MailerFeedback.reduced();
        const bound = [];
        const listen = (node, type, handler, options) => { node.addEventListener(type, handler, options); bound.push(() => node.removeEventListener(type, handler, options)); };

        // ---- drag -----------------------------------------------------------------------------

        let dragged = [], over = null, overIcon = '', hint = null, source = null;
        let groupNode = '', groupTimer = 0, scrollFrame = 0, scrolling = null;
        const opened = new Set();      // account groups opened only for this drag

        const items = () => dragged.map(id => inst.threads.find(item => item.id === id)).filter(Boolean);
        const labelId = label => String(typeof label === 'string' ? label : label?.id);

        // What dropping on a rail target would do: {run} or {why}, null when it is no target.
        function judge(node) {
            const target = inst.rail.dropTarget(node);
            const moving = items();
            if (!target || !moving.length) return null;
            const no = why => Object.assign({}, target, { run: '', why });
            const yes = run => Object.assign({}, target, { run, why: '' });
            if (inst.state.readonly) return no(t(inst.ctx, 'readonly'));
            if (target.accountId && moving.some(item => item.account_id !== target.accountId)) return no(t(inst.ctx, 'drop_other_account'));
            let kind = target.kind;
            if (kind === 'move') {
                if (target.folderKind === 'sent' || target.folderKind === 'drafts') return no(t(inst.ctx, 'drop_never'));
                if (['trash', 'deleted'].includes(target.folderKind)) kind = 'trash';
                else if (target.folderKind === 'junk') kind = 'junk';
                else if (moving.every(item => item.folder_id === target.folderId)) return no(t(inst.ctx, 'drop_already'));
            }
            if (kind === 'label_add' && moving.every(item => (item.labels || []).some(label => labelId(label) === String(target.labelId)))) return no(t(inst.ctx, 'drop_already'));
            const status = inst.actions.status(kind, moving);
            if (status.hidden) return no(t(inst.ctx, 'drop_already'));
            return status.enabled ? yes(kind) : no(status.reason);
        }

        function unmark() {
            if (over) {
                over.classList.remove('is-drop-target', 'is-drop-blocked');
                const mark = over.querySelector('svg.vd-mailer-icon');
                if (mark && overIcon) mark.outerHTML = overIcon;
            }
            over = null;
            overIcon = '';
            hint?.remove();
            hint = null;
        }

        function mark(target, event) {
            const node = target?.node || null;
            if (node !== over) {
                unmark();
                if (!node) return;
                over = node;
                over.classList.add(target.run ? 'is-drop-target' : 'is-drop-blocked');
                const symbol = over.querySelector('svg.vd-mailer-icon');
                // The folder under the mail opens.
                if (target.run === 'move' && over.matches('[data-folder-kind="user"]') && symbol) {
                    overIcon = symbol.outerHTML;
                    symbol.outerHTML = icon('folderOpen', Number(symbol.getAttribute('width')) || 18);
                }
                if (target.why) {
                    hint = document.createElement('div');
                    hint.className = 'vd-mailer-drop-hint';
                    hint.setAttribute('role', 'status');
                    hint.textContent = target.why;
                    root.append(hint);
                }
            }
            if (!hint) return;
            const box = root.getBoundingClientRect();
            const left = Math.min(event.clientX - box.left, box.width - hint.offsetWidth - 8);
            hint.style.left = Math.max(8, left) + 'px';
            hint.style.top = Math.max(8, event.clientY - box.top - hint.offsetHeight - 10) + 'px';
        }

        const groupToggle = account => nav.querySelector(`[data-rail-group="${V.cssEscape(account)}"]`);

        // A closed account opens when the mail rests on it for a moment.
        function hoverGroup(node) {
            const toggle = node?.closest?.('[data-rail-group]');
            const id = toggle && toggle.getAttribute('aria-expanded') === 'false' ? toggle.dataset.railGroup : '';
            if (id === groupNode) return;
            clearTimeout(groupTimer);
            groupNode = id;
            if (!id || toggle.clientWidth < 120) return;      // the icon rail has no group to open
            groupTimer = setTimeout(() => {
                const current = groupToggle(id);
                if (current?.getAttribute('aria-expanded') !== 'false') return;
                opened.add(id);
                current.click();
            }, OPEN_GROUP_MS);
        }

        function autoScroll(event) {
            scrolling = null;
            for (const node of [nav.querySelector('[data-rail-body]'), list]) {
                const box = node?.getBoundingClientRect();
                if (!box || event.clientX < box.left || event.clientX > box.right || event.clientY < box.top - 8 || event.clientY > box.bottom + 8) continue;
                const top = event.clientY - box.top, bottom = box.bottom - event.clientY;
                const speed = top < EDGE ? -(EDGE - top) / 4 : bottom < EDGE ? (EDGE - bottom) / 4 : 0;
                if (speed) scrolling = { node, speed };
            }
            const step = () => {
                if (!scrolling || !dragged.length) { scrollFrame = 0; return; }
                scrolling.node.scrollTop += scrolling.speed;
                scrollFrame = requestAnimationFrame(step);
            };
            if (scrolling && !scrollFrame) scrollFrame = requestAnimationFrame(step);
        }

        function endDrag() {
            if (!dragged.length) return;
            dragged = [];
            scrolling = null;
            clearTimeout(groupTimer);
            groupNode = '';
            unmark();
            source?.removeEventListener('dragend', endDrag);
            source = null;
            root.classList.remove('is-dragging-mail');
            for (const id of opened) {
                const toggle = groupToggle(id);
                if (toggle?.getAttribute('aria-expanded') === 'true') toggle.click();
            }
            opened.clear();
        }

        function startDrag(event, row) {
            const id = row.dataset.threadId;
            dragged = inst.selected.has(id) ? [...inst.selected] : [id];
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(MIME, JSON.stringify(dragged));
            const node = window.MailerFeedback.letterStack(root, { count: dragged.length, item: inst.threads.find(item => item.id === id) || {} });
            event.dataTransfer.setDragImage(node, 0, 0);
            setTimeout(() => node.remove());
            root.classList.add('is-dragging-mail');
            // The row may be drawn again during the drag, then its end only reaches the old node.
            source = row;
            source.addEventListener('dragend', endDrag);
        }

        inst.hooks.on('dragstart', '[data-thread-id]', (event, node) => {
            if (inst.state.readonly) { event.preventDefault(); return; }
            startDrag(event, node);
        });
        listen(document, 'dragend', endDrag);
        listen(root, 'dragover', event => {
            if (!dragged.length) return;
            const inNav = nav.contains(event.target);
            autoScroll(event);
            const target = inNav ? judge(event.target) : null;
            mark(target, event);
            hoverGroup(inNav ? event.target : null);
            if (!target?.run) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
        });
        listen(root, 'dragleave', event => { if (dragged.length && !root.contains(event.relatedTarget)) { unmark(); scrolling = null; } });
        listen(nav, 'drop', event => {
            const target = judge(event.target);
            if (!target?.run) return;
            event.preventDefault();
            const ids = dragged.slice(), node = target.node;
            // A group the drop went into stays open.
            if (target.accountId) opened.delete(target.accountId);
            endDrag();
            if (target.run === 'snooze') { inst.actions.pick('snooze', ids, node.isConnected ? node : nav); return; }
            const payload = target.run === 'move' ? { destination_folder_id: target.folderId } : target.run === 'label_add' ? { label_id: target.labelId } : undefined;
            inst.actions.run(target.run, ids, payload);
            window.DesktopSounds?.play(target.run === 'trash' ? 'file.trash' : 'file.drop');
        });

        // ---- touch: swipe and hold ------------------------------------------------------------

        let touch = null, holdTimer = 0;

        function swallowClick() {
            const swallow = click => { click.stopPropagation(); click.preventDefault(); };
            list.addEventListener('click', swallow, { capture: true, once: true });
            setTimeout(() => list.removeEventListener('click', swallow, true), 400);
        }

        // Right archives (or brings back), left snoozes (or wakes).
        function swipeAction(id, right) {
            const item = inst.threads.find(row => row.id === id);
            const pair = right ? ['archive', 'restore'] : ['snooze', 'unsnooze'];
            const sleeping = !right && new Date(item?.snoozed_until) > new Date();
            const kind = sleeping ? 'unsnooze' : item && pair.find(name => !inst.actions.status(name, [item]).hidden) || pair[0];
            const status = inst.actions.status(kind, item ? [item] : []);
            return { kind, enabled: status.enabled, label: status.enabled ? inst.actions.label(kind) : status.reason || inst.actions.label(kind) };
        }

        function field(current, right) {
            if (current.field && current.right === right) return current.field;
            current.field?.remove();
            current.right = right;
            current.action = swipeAction(current.id, right);
            const node = document.createElement('div');
            node.className = `vd-mailer-swipe-field is-${right ? 'right' : 'left'}${current.action.enabled ? '' : ' is-off'}`;
            node.setAttribute('aria-hidden', 'true');
            node.innerHTML = `<span><i>${icon(inst.actions.icon(current.action.kind), 20)}</i><b></b></span>`;
            node.querySelector('b').textContent = current.action.label;
            node.style.top = current.row.offsetTop + 'px';
            node.style.height = current.row.offsetHeight + 'px';
            current.row.before(node);
            current.field = node;
            return node;
        }

        function move(current, dx) {
            const node = field(current, dx > 0);
            const enabled = current.action.enabled;
            const shown = enabled ? dx : Math.sign(dx) * Math.min(56, Math.abs(dx) * .3);
            const progress = Math.min(1, Math.abs(dx) / SWIPE);
            const ready = enabled && progress >= 1;
            if (ready && !current.ready) navigator.vibrate?.(10);
            current.ready = ready;
            current.row.style.transform = `translateX(${shown}px)`;
            node.style.setProperty('--progress', progress.toFixed(3));
            node.classList.toggle('is-ready', ready);
        }

        function settle(current, to, after) {
            const { row, field: node } = current;
            const from = row.style.transform || 'translateX(0px)';
            const clear = () => {
                row.style.transform = '';
                row.classList.remove('is-swiping');
                node?.remove();
                after?.();
            };
            if (still() || !row.animate) { clear(); return; }
            row.style.transform = `translateX(${to})`;
            const back = to === '0px';
            const animation = row.animate([{ transform: from }, { transform: `translateX(${to})` }], { duration: back ? 260 : 150, easing: back ? BACK : 'ease-in' });
            animation.onfinish = animation.oncancel = clear;
        }

        listen(list, 'pointerdown', event => {
            const row = event.pointerType === 'touch' && event.target.closest('[data-thread-id]');
            if (!row || inst.state.readonly) return;
            clearTimeout(holdTimer);
            const current = touch = { row, id: row.dataset.threadId, pointer: event.pointerId, x: event.clientX, y: event.clientY, swiping: false, held: false };
            if (event.target.closest('button, input, label')) return;
            holdTimer = setTimeout(() => {
                if (touch !== current || current.swiping) return;
                current.held = true;
                navigator.vibrate?.(14);
                inst.list.toggle(current.id, false);
            }, HOLD_MS);
        });
        listen(list, 'pointermove', event => {
            if (!touch || event.pointerId !== touch.pointer || touch.held) return;
            const dx = event.clientX - touch.x, dy = event.clientY - touch.y;
            if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(holdTimer);
            if (!touch.swiping) {
                if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { touch = null; return; }
                if (Math.abs(dx) < 12 || inst.selected.size) return;
                touch.swiping = true;
                touch.row.classList.add('is-swiping');
                try { touch.row.setPointerCapture(event.pointerId); } catch (_) { /* the pointer is already gone */ }
            }
            if (dx) move(touch, dx);
        });
        const finish = event => {
            const done = touch;
            if (!done || event.pointerId !== done.pointer) return;
            clearTimeout(holdTimer);
            touch = null;
            if (done.held) { swallowClick(); return; }
            if (!done.swiping) return;
            swallowClick();
            if (!(event.type === 'pointerup' && done.ready)) { settle(done, '0px'); return; }
            const kind = done.action.kind;
            if (kind === 'snooze') settle(done, '0px', () => inst.actions.pick('snooze', [done.id], inst.list.rowNode(done.id) || list));
            else settle(done, done.right ? '100%' : '-100%', () => inst.actions.run(kind, [done.id]));
        };
        listen(list, 'pointerup', finish);
        listen(list, 'pointercancel', finish);
        // Once a swipe has begun the list must not scroll under the finger.
        listen(list, 'touchmove', event => { if (touch?.swiping && event.cancelable) event.preventDefault(); }, { passive: false });

        const dispose = () => { endDrag(); clearTimeout(holdTimer); clearTimeout(groupTimer); cancelAnimationFrame(scrollFrame); bound.splice(0).forEach(undo => undo()); };
        inst.cleanups.push(dispose);
        return { dispose };
    }

    window.MailerGestures = { mount };
})();
