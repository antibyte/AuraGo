// Mailer gestures: dragging mails onto the rail, and swiping a row on touch.
(function () {
    'use strict';

    const MIME = 'application/x-aurago-mail';
    const SWIPE = 96;

    function mount(inst) {
        const root = inst.mailerRoot;
        const list = root.querySelector('[data-thread-list]'), nav = root.querySelector('[data-folder-nav]');
        let dragged = [], over = null, swipe = null;
        const bound = [];
        const listen = (node, type, handler, options) => { node.addEventListener(type, handler, options); bound.push(() => node.removeEventListener(type, handler, options)); };

        const items = () => dragged.map(id => inst.threads.find(item => item.id === id)).filter(Boolean);

        // What dropping here would do, or null.
        function accepted(node) {
            const target = inst.rail.dropTarget(node);
            if (!target || !dragged.length) return null;
            const kind = target.kind === 'move' && target.folderKind === 'trash' ? 'trash' : target.kind;
            if (target.accountId && items().some(item => item.account_id !== target.accountId)) return null;
            const status = inst.actions.status(kind, items());
            return status.enabled ? Object.assign({}, target, { run: kind }) : null;
        }

        function mark(node) {
            if (over === node) return;
            over?.classList.remove('is-drop-target');
            over = node;
            over?.classList.add('is-drop-target');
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
        }

        function endDrag() {
            dragged = [];
            mark(null);
            root.classList.remove('is-dragging-mail');
        }

        function drop(event, target) {
            event.preventDefault();
            const ids = dragged.slice();
            endDrag();
            if (target.run === 'snooze') { inst.actions.pick('snooze', ids, target.node); return; }
            const payload = target.run === 'move' ? { destination_folder_id: target.folderId } : target.run === 'label_add' ? { label_id: target.labelId } : undefined;
            inst.actions.run(target.run, ids, payload);
            window.DesktopSounds?.play(target.run === 'trash' ? 'file.trash' : 'file.drop');
        }

        inst.hooks.on('dragstart', '[data-thread-id]', (event, node) => {
            if (inst.state.readonly) { event.preventDefault(); return; }
            startDrag(event, node);
        });
        listen(list, 'dragend', endDrag);
        listen(nav, 'dragover', event => {
            const target = accepted(event.target);
            mark(target?.node || null);
            if (!target) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
        });
        listen(nav, 'dragleave', event => { if (!nav.contains(event.relatedTarget)) mark(null); });
        listen(nav, 'drop', event => {
            const target = accepted(event.target);
            if (target) drop(event, target);
        });

        // Touch: right archives, left asks for a snooze time. Vertical movement stays with the scroller.
        listen(list, 'pointerdown', event => {
            const row = event.pointerType === 'touch' && event.target.closest('[data-thread-id]');
            if (!row || inst.state.readonly) return;
            swipe = { row, id: row.dataset.threadId, x: event.clientX, y: event.clientY, dx: 0, active: false };
        });
        listen(list, 'pointermove', event => {
            if (!swipe || event.pointerType !== 'touch') return;
            const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
            if (!swipe.active) {
                if (Math.abs(dy) > 10) { swipe = null; return; }
                if (Math.abs(dx) < 12) return;
                swipe.active = true;
                swipe.row.setPointerCapture?.(event.pointerId);
            }
            const beyond = Math.abs(dx) >= SWIPE;
            if (beyond && Math.abs(swipe.dx) < SWIPE) navigator.vibrate?.(8);
            swipe.dx = dx;
            swipe.row.style.transform = `translateX(${dx}px)`;
            swipe.row.dataset.swipe = dx > 0 ? 'archive' : 'snooze';
            swipe.row.classList.toggle('is-swipe-ready', beyond);
        });
        const finish = event => {
            const done = swipe;
            swipe = null;
            if (!done?.active) return;
            done.row.style.transform = '';
            delete done.row.dataset.swipe;
            done.row.classList.remove('is-swipe-ready');
            // The click that follows a swipe must not open the mail.
            const swallow = click => { click.stopPropagation(); click.preventDefault(); };
            list.addEventListener('click', swallow, { capture: true, once: true });
            setTimeout(() => list.removeEventListener('click', swallow, true), 350);
            if (event.type !== 'pointerup' || Math.abs(done.dx) < SWIPE) return;
            if (done.dx > 0) inst.actions.run('archive', [done.id]);
            else inst.actions.pick('snooze', [done.id], done.row);
        };
        listen(list, 'pointerup', finish);
        listen(list, 'pointercancel', finish);

        const dispose = () => { endDrag(); bound.splice(0).forEach(undo => undo()); };
        inst.cleanups.push(dispose);
        return { dispose };
    }

    window.MailerGestures = { mount };
})();
