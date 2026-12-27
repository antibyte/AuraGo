// Mailer attachments: file cards, picture thumbnails and the viewer.
(function () {
    'use strict';

    const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
    const IMAGE_LIMIT = 8 * 1024 * 1024;

    const declaredType = attachment => String(attachment.content_type || '').split(';')[0].trim().toLowerCase();

    // The server answers application/octet-stream, so the declared picture type is put back on.
    async function fetchImage(api, messageId, attachment, signal) {
        const type = declaredType(attachment);
        const response = await fetch(api.attachmentURL(messageId, attachment.id), { credentials: 'same-origin', cache: 'no-store', signal });
        if (!response.ok) return null;
        const answered = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (answered && answered !== 'application/octet-stream' && !IMAGE_TYPES.has(answered)) return null;
        const blob = await response.blob();
        return blob.size > IMAGE_LIMIT ? null : new Blob([blob], { type });
    }

    const isPicture = attachment => IMAGE_TYPES.has(declaredType(attachment)) && !(Number(attachment.size) > IMAGE_LIMIT);

    function create(inst, parts) {
        const renderedIDs = new Map();
        function visible(message) {
            const ids = renderedIDs.get(String(message.id));
            return (message.attachments || []).filter(item => !ids?.has(item.id));
        }

        function rendered(card, id) {
            const slot = card.node.querySelector(`[data-thumb="${window.MailerViews.cssEscape(String(id))}"]`);
            const list = slot?.closest('ul');
            if (!list) return;
            const key = card.node.dataset.messageCard;
            if (!renderedIDs.has(key)) {
                renderedIDs.set(key, new Set());
                card.abort.signal.addEventListener('abort', () => renderedIDs.delete(key), { once: true });
            }
            renderedIDs.get(key).add(id);
            slot.closest('li').remove();
            if (list.children.length <= 2) list.querySelector('.is-all')?.remove();
            if (!list.children.length) list.remove();
        }

        function imageBlob(card, message, item) {
            card.blobs ||= new Map();
            if (!card.blobs.has(item.id)) card.blobs.set(item.id, isPicture(item)
                ? fetchImage(inst.api, message.id, item, card.abort.signal) : null);
            return card.blobs.get(item.id);
        }
        const V = window.MailerViews, { esc } = V;
        const t = (key, vars) => V.t(inst.ctx, key, vars);
        const icon = (name, size = 18) => window.MailerIcons.icon(name, size);
        let viewer = null;

        const nameOf = item => item.filename || t('attachment');

        function markup(message) {
            const files = visible(message);
            if (!files.length) return '';
            const cards = files.map(item => {
                const name = nameOf(item), size = V.formatBytes(item.size), url = inst.api.attachmentURL(message.id, item.id);
                const title = `${name} · ${size}`;
                const load = `<a class="vd-mailer-attach-load" href="${esc(url)}" download="${esc(name)}" data-file="${esc(item.id)}" title="${esc(t('reader_file_download', { name }))}" aria-label="${esc(t('reader_file_download', { name }))}">${icon('download', 16)}</a>`;
                if (isPicture(item)) {
                    return `<li class="is-picture"><button type="button" data-view-attachment="${esc(item.id)}" title="${esc(title)}" aria-label="${esc(t('reader_file_open', { name }))}"><span class="vd-mailer-thumb" data-thumb="${esc(item.id)}">${icon('image', 22)}</span></button>${load}</li>`;
                }
                const kind = V.fileKind(item.filename, item.content_type);
                const tail = [...name].length > 14 ? [...name].slice(-9).join('') : '';
                const shown = tail ? `<span>${esc(name.slice(0, -tail.length))}</span><span>${esc(tail)}</span>` : `<span>${esc(name)}</span>`;
                return `<li><a class="vd-mailer-attach" href="${esc(url)}" download="${esc(name)}" data-file="${esc(item.id)}" title="${esc(title)}" aria-label="${esc(t('reader_file_download', { name }) + ', ' + size)}"><span class="vd-mailer-attach-kind" style="--c:${kind.colour}">${esc(kind.label)}</span><span class="vd-mailer-attach-text"><b>${shown}</b><small>${esc(size)}</small></span>${icon('download', 16)}</a></li>`;
            }).join('');
            const all = files.length > 1 ? `<li class="is-all"><button type="button" class="vd-mailer-button" data-load-all>${icon('download', 16)}<span>${esc(t('reader_load_all'))}</span></button></li>` : '';
            return `<ul class="vd-mailer-message-attachments" aria-label="${esc(t('attachments'))}">${cards}${all}</ul>`;
        }

        // card.urls is revoked when the card goes; card.thumbs maps attachment id -> address.
        async function thumbs(card, message) {
            const signal = card.abort.signal;
            for (const item of visible(message).filter(isPicture)) {
                if (signal.aborted) return;
                try {
                    const blob = await imageBlob(card, message, item);
                    if (signal.aborted) return;
                    const slot = card.node.querySelector(`[data-thumb="${V.cssEscape(String(item.id))}"]`);
                    if (!blob || !slot) continue;
                    const url = URL.createObjectURL(blob);
                    card.urls.add(url);
                    card.thumbs.set(String(item.id), url);
                    const image = new Image();
                    image.alt = nameOf(item);
                    image.src = url;
                    slot.replaceChildren(image);
                } catch (_) { if (signal.aborted) return; }
            }
        }

        async function saveOne(message, id) {
            const item = (message.attachments || []).find(entry => String(entry.id) === String(id));
            if (item) await parts.save(inst.api.attachmentURL(message.id, item.id), nameOf(item));
        }

        async function saveAll(message, button) {
            button.disabled = true;
            for (const item of visible(message)) {
                if (!await parts.save(inst.api.attachmentURL(message.id, item.id), nameOf(item))) break;
            }
            if (button.isConnected) button.disabled = false;
        }

        // ---- viewer ---------------------------------------------------------------------------

        function closeViewer() {
            if (!viewer) return false;
            const { node, urls, abort, back } = viewer;
            viewer = null;
            abort.abort();
            urls.forEach(url => URL.revokeObjectURL(url));
            node.remove();
            if (back?.isConnected) back.focus({ preventScroll: true });
            return true;
        }

        function open(message, id, back) {
            closeViewer();
            const items = visible(message).filter(isPicture);
            const at = Math.max(0, items.findIndex(item => String(item.id) === String(id)));
            if (!items.length) return;
            const node = document.createElement('div');
            node.className = 'vd-mailer-viewer';
            node.setAttribute('role', 'dialog');
            node.setAttribute('aria-modal', 'true');
            node.setAttribute('aria-label', t('reader_viewer'));
            const tool = (action, glyph, label) => `<button type="button" class="vd-mailer-icon-button" data-viewer="${action}" title="${esc(label)}" aria-label="${esc(label)}">${icon(glyph, 20)}</button>`;
            const many = items.length > 1;
            node.innerHTML = `<header><div><b data-viewer-name></b><span data-viewer-meta></span></div>
                <button type="button" class="vd-mailer-button" data-viewer="zoom"></button>
                ${tool('save', 'download', '')}${tool('close', 'close', t('close') + ' (Esc)')}</header>
                <div class="vd-mailer-viewer-stage" data-viewer-stage></div>
                ${many ? tool('prev', 'chevronLeft', t('reader_viewer_prev')) + tool('next', 'chevronRight', t('reader_viewer_next')) : ''}`;
            inst.mailerRoot.append(node);
            viewer = { node, items, at, message, urls: new Set(), abort: new AbortController(), back, actual: false };
            node.addEventListener('click', event => {
                const action = event.target.closest('[data-viewer]')?.dataset.viewer;
                if (action === 'close') closeViewer();
                else if (action === 'prev') show(viewer.at - 1);
                else if (action === 'next') show(viewer.at + 1);
                else if (action === 'save') saveOne(message, viewer.items[viewer.at].id);
                else if (action === 'zoom' || event.target.matches('img')) zoom(!viewer.actual);
                else if (event.target.matches('[data-viewer-stage]')) closeViewer();
            });
            node.addEventListener('keydown', event => {
                // Nothing typed here may reach the mail shortcuts.
                event.stopPropagation();
                if (event.key === 'Escape') { event.preventDefault(); closeViewer(); return; }
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); show(viewer.at + (event.key === 'ArrowRight' ? 1 : -1)); return; }
                if (event.key !== 'Tab') return;
                const items = [...node.querySelectorAll('button:not([disabled])')].filter(item => item.offsetParent);
                const first = items[0], last = items[items.length - 1];
                if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) { event.preventDefault(); last.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
            });
            node.tabIndex = -1;
            show(at);
            node.querySelector('[data-viewer="close"]').focus({ preventScroll: true });
        }

        function zoom(actual) {
            viewer.actual = actual;
            viewer.node.classList.toggle('is-actual', actual);
            viewer.node.querySelector('[data-viewer="zoom"]').textContent = t(actual ? 'reader_viewer_fit' : 'reader_viewer_actual');
        }

        async function show(at) {
            const current = viewer;
            current.at = (at + current.items.length) % current.items.length;
            const item = current.items[current.at];
            current.node.querySelector('[data-viewer-name]').textContent = nameOf(item);
            const meta = [V.formatBytes(item.size)];
            if (current.items.length > 1) meta.push(t('reader_position', { current: current.at + 1, total: current.items.length }));
            current.node.querySelector('[data-viewer-meta]').textContent = meta.join(' · ');
            zoom(false);
            const saving = current.node.querySelector('[data-viewer="save"]');
            saving.title = t('reader_file_download', { name: nameOf(item) });
            saving.setAttribute('aria-label', saving.title);
            const stage = current.node.querySelector('[data-viewer-stage]');
            stage.innerHTML = `<p role="status">${esc(t('loading_message'))}</p>`;
            const fail = () => { stage.innerHTML = `<p role="alert">${icon('warning', 24)}<span>${esc(t('reader_viewer_failed'))}</span></p>`; };
            try {
                const blob = await fetchImage(inst.api, current.message.id, item, current.abort.signal);
                if (viewer !== current || current.items[current.at] !== item) return;
                if (!blob) { fail(); return; }
                const url = URL.createObjectURL(blob);
                current.urls.add(url);
                const image = new Image();
                image.alt = nameOf(item);
                image.addEventListener('error', fail);
                image.src = url;
                stage.replaceChildren(image);
            } catch (_) { if (viewer === current && !current.abort.signal.aborted) fail(); }
        }

        return { markup, thumbs, rendered, imageBlob, open, close: closeViewer, saveOne, saveAll };
    }

    window.MailerReaderFiles = { create, fetchImage, IMAGE_TYPES };
})();
