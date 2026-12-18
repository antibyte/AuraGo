    // Preview pane of the central file picker: image, audio/video, text excerpt or icon and metadata.
    // Everything it starts (request, media element) is stopped by clear() and destroy().
    const FILE_DIALOG_TEXT_LIMIT = 256 * 1024;
    const FILE_DIALOG_TEXT_CHARS = 4000;

    function createFileDialogPreview(container, config) {
        config = config || {};
        const workspace = !!config.workspace;
        let abort = null;
        let media = null;
        let objectURL = '';
        let token = 0;

        function clear() {
            token += 1;
            if (abort) { abort.abort(); abort = null; }
            if (media) {
                try { media.pause(); media.removeAttribute('src'); media.load(); } catch (_) { /* element already detached */ }
                media = null;
            }
            container.replaceChildren();
            if (objectURL) { URL.revokeObjectURL(objectURL); objectURL = ''; }
        }

        function row(label, value) {
            return value ? `<div><dt>${fileDialogEscape(label)}</dt><dd>${fileDialogEscape(value)}</dd></div>` : '';
        }

        function meta(entry) {
            return '<dl class="vd-file-dialog-preview-meta">' +
                row(fileDialogText('desktop.file_dialog_sort_type', 'Type'), fileDialogTypeLabel(entry)) +
                (fileDialogIsDirectory(entry) ? '' : row(fileDialogText('desktop.file_dialog_sort_size', 'Size'), fileDialogFormatSize(entry.size))) +
                row(fileDialogText('desktop.file_dialog_sort_date', 'Date modified'), fileDialogFormatDate(entry.modified)) +
                '<div data-fd-dimensions hidden><dt>' + fileDialogEscape(fileDialogText('desktop.file_dialog_dimensions', 'Dimensions')) + '</dt><dd></dd></div>' +
                '</dl>';
        }

        function frame(entry, inner) {
            container.innerHTML = `<div class="vd-file-dialog-preview-stage">${inner}</div>` +
                `<div class="vd-file-dialog-preview-name" title="${fileDialogEscape(entry.name)}">${fileDialogEscape(entry.name)}</div>` + meta(entry);
        }

        function iconStage(entry) {
            return `<span class="vd-file-dialog-preview-icon">${fileDialogIcon(entry, 64)}</span>`;
        }

        function inlineURL(entry) {
            return '/api/desktop/download?path=' + encodeURIComponent(normalizeFileDialogPath(entry.path)) + '&inline=1';
        }

        function showImage(entry, mine) {
            const thumbnail = fileDialogHasThumbnail(entry);
            frame(entry, '<img class="vd-file-dialog-preview-image" alt="" decoding="async" draggable="false">');
            const img = container.querySelector('img');
            const stage = container.querySelector('.vd-file-dialog-preview-stage');
            stage.classList.add('is-loading');
            const showSize = (width, height) => {
                const cell = container.querySelector('[data-fd-dimensions]');
                if (!cell || !(width > 0 && height > 0)) return;
                cell.hidden = false;
                cell.querySelector('dd').textContent = width + ' ' + String.fromCodePoint(215) + ' ' + height;
            };
            const failed = () => {
                if (mine !== token) return;
                stage.classList.remove('is-loading');
                stage.innerHTML = iconStage(entry);
            };
            img.addEventListener('load', () => {
                if (mine !== token) return;
                stage.classList.remove('is-loading');
                if (!thumbnail) showSize(img.naturalWidth, img.naturalHeight);
            });
            img.addEventListener('error', failed);
            if (!thumbnail) { img.src = inlineURL(entry); return; }
            // The thumbnail is fetched so that the original's size (after EXIF turning) can be read from its headers.
            abort = new AbortController();
            const src = '/api/desktop/thumbnail?path=' + encodeURIComponent(normalizeFileDialogPath(entry.path)) + '&size=640&v=' + encodeURIComponent(String(entry.modified || entry.size || ''));
            fetch(src, { credentials: 'same-origin', signal: abort.signal }).then(async resp => {
                if (!resp.ok) throw new Error('HTTP ' + resp.status);
                const width = Number(resp.headers.get('X-Image-Width'));
                const height = Number(resp.headers.get('X-Image-Height'));
                const blob = await resp.blob();
                if (mine !== token) return;
                objectURL = URL.createObjectURL(blob);
                showSize(width, height);
                img.src = objectURL;
            }).catch(err => { if (!(err && err.name === 'AbortError')) failed(); });
        }

        function showMedia(entry, kind) {
            frame(entry, '');
            const element = document.createElement(kind);
            element.className = 'vd-file-dialog-preview-' + kind;
            element.controls = true;
            element.preload = 'metadata';
            element.src = inlineURL(entry);
            container.querySelector('.vd-file-dialog-preview-stage').appendChild(element);
            media = element;
        }

        async function showText(entry, mine) {
            frame(entry, iconStage(entry));
            abort = new AbortController();
            const signal = abort.signal;
            try {
                const resp = await fetch(inlineURL(entry), { credentials: 'same-origin', signal });
                if (!resp.ok || !resp.body) return;
                const reader = resp.body.getReader();
                const chunks = [];
                let received = 0;
                while (received < FILE_DIALOG_TEXT_LIMIT) {
                    const part = await reader.read();
                    if (part.done) break;
                    chunks.push(part.value);
                    received += part.value.length;
                }
                reader.cancel().catch(() => {});
                if (mine !== token) return;
                const bytes = new Uint8Array(Math.min(received, FILE_DIALOG_TEXT_LIMIT));
                let offset = 0;
                for (const chunk of chunks) {
                    const take = Math.min(chunk.length, bytes.length - offset);
                    if (take <= 0) break;
                    bytes.set(chunk.subarray(0, take), offset);
                    offset += take;
                }
                const text = new TextDecoder('utf-8').decode(bytes);
                if (text.includes(String.fromCharCode(0))) return;
                const pre = document.createElement('pre');
                pre.className = 'vd-file-dialog-preview-text';
                pre.textContent = text.slice(0, FILE_DIALOG_TEXT_CHARS);
                const stage = container.querySelector('.vd-file-dialog-preview-stage');
                stage.replaceChildren(pre);
                stage.classList.add('is-text');
            } catch (_) { /* aborted or unreadable: the icon stays */ }
        }

        function show(entries) {
            clear();
            const mine = token;
            const list = (entries || []).filter(Boolean);
            if (!list.length) {
                container.innerHTML = `<div class="vd-file-dialog-preview-empty">${fileDialogEscape(fileDialogText('desktop.file_dialog_no_preview', 'No preview available'))}</div>`;
                return;
            }
            if (list.length > 1) {
                const total = list.reduce((sum, item) => sum + (fileDialogIsDirectory(item) ? 0 : (Number(item.size) || 0)), 0);
                container.innerHTML = `<div class="vd-file-dialog-preview-stage"><span class="vd-file-dialog-preview-count">${list.length}</span></div>` +
                    `<div class="vd-file-dialog-preview-name">${fileDialogEscape(fileDialogText('desktop.file_dialog_selected_count', '{{count}} selected', { count: list.length }))}</div>` +
                    `<dl class="vd-file-dialog-preview-meta">${row(fileDialogText('desktop.file_dialog_sort_size', 'Size'), fileDialogFormatSize(total))}</dl>`;
                return;
            }
            const entry = list[0];
            if (fileDialogIsDirectory(entry) || !workspace) { frame(entry, iconStage(entry)); return; }
            const kind = entry.media_kind || '';
            const ext = fileDialogExtension(entry.name);
            if (kind === 'image' || fileDialogHasThumbnail(entry) || ext === 'svg' || ext === 'avif') showImage(entry, mine);
            else if (kind === 'audio') showMedia(entry, 'audio');
            else if (kind === 'video') showMedia(entry, 'video');
            else if (fileDialogIsTextLike(entry) && (Number(entry.size) || 0) > 0) showText(entry, mine);
            else frame(entry, iconStage(entry));
        }

        return { show, clear, destroy: clear };
    }
