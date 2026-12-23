// KaggleProjectFiles: what a project file is, how it is previewed and how files get into a project.
// Uploads are create-only PUT requests (the server never overwrites without If-Match), previews read
// only the head of a file through Range requests.
(function () {
    'use strict';

    const HEAD_BYTES = 204800;
    const IMAGE_BYTES = 15 * 1048576;
    const TABLE_ROWS = 100;
    const TABLE_COLUMNS = 40;
    const MIB = 1048576;
    const TYPES = [
        ['notebook', 'notebooks', /\.ipynb$/i],
        ['image', 'grid', /\.(png|jpe?g|gif|webp)$/i],
        ['table', 'datasets', /\.(csv|tsv)$/i],
        ['markdown', 'file', /\.(md|markdown)$/i],
        ['json', 'file', /\.(json|jsonl|geojson)$/i],
        ['text', 'file', /\.(txt|log|py|r|ya?ml|toml|ini|cfg|xml|sql|sh)$/i],
        ['archive', 'size', /\.(zip|gz|tgz|tar|7z|bz2|xz|rar)$/i],
        ['data', 'size', /\.(parquet|feather|arrow|h5|hdf5|npy|npz|db|sqlite)$/i],
        ['model', 'models', /\.(pkl|joblib|pt|pth|onnx|safetensors|gguf|ckpt|bin|keras|tflite)$/i]
    ];
    const IMAGE_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
    // Reserved device names of the server's file check.
    const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

    function typeOf(name) {
        const match = TYPES.find(entry => entry[2].test(name));
        return match ? { id: match[0], icon: match[1] } : { id: 'other', icon: 'file' };
    }

    const url = (project, name) => '/api/kaggle/projects/' + encodeURIComponent(project) + '/files/' + encodeURIComponent(name);

    // The server accepts plain names only.
    function safeName(name) {
        const cleaned = String(name || '').replace(/[\\/:\u0000]/g, '_').trim().replace(/^\.+/, '').replace(/[. ]+$/, '');
        const usable = RESERVED.test(cleaned) ? '_' + cleaned : cleaned;
        return usable.slice(-200) || 'file';
    }

    // "data.csv" becomes "data-2.csv": no space and no brackets, because the name ends up in code.
    function freeName(name, taken) {
        const used = new Set([...taken].map(entry => String(entry).toLowerCase()));
        if (!used.has(name.toLowerCase())) return name;
        const suffix = (/(\.tar)?\.[^.]+$/i.exec(name.slice(1)) || [''])[0];
        const stem = name.slice(0, name.length - suffix.length);
        let index = 2;
        while (used.has((stem + '-' + index + suffix).toLowerCase())) index++;
        return stem + '-' + index + suffix;
    }

    function downloadLink(kit, project, name, variant) {
        return kit.h('a', { class: 'kg-btn' + (variant ? ' is-' + variant : ''), href: url(project, name), download: name, data: { action: 'save_file' } },
            kit.icon('down'), kit.h('span', { class: 'kg-btn-label', text: kit.t('save_to_computer') }));
    }

    // ---- preview --------------------------------------------------------------------------------------------------------
    // Quoted fields may hold the separator, line breaks and doubled quotes.
    function parseRows(text, separator, limit) {
        const rows = [];
        let row = [];
        let field = '';
        let quoted = false;
        for (let index = 0; index < text.length && rows.length < limit; index++) {
            const char = text[index];
            if (quoted) {
                if (char !== '"') field += char;
                else if (text[index + 1] === '"') { field += '"'; index++; }
                else quoted = false;
            } else if (char === '"' && !field) {
                quoted = true;
            } else if (char === separator) {
                row.push(field);
                field = '';
            } else if (char === '\n') {
                row.push(field.replace(/\r$/, ''));
                rows.push(row);
                row = [];
                field = '';
            } else {
                field += char;
            }
        }
        if (rows.length < limit && (field || row.length)) rows.push([...row, field]);
        return rows;
    }

    async function head(kit, project, file, signal) {
        if (!file.size) return { text: '', complete: true };
        const response = await fetch(url(project, file.name), { credentials: 'same-origin', signal, headers: { Range: 'bytes=0-' + (HEAD_BYTES - 1) } });
        if (!response.ok) throw new Error(kit.t('http_error', response.status));
        const bytes = await response.arrayBuffer();
        const complete = file.size <= HEAD_BYTES;
        return { text: new TextDecoder('utf-8').decode(bytes.byteLength > HEAD_BYTES ? bytes.slice(0, HEAD_BYTES) : bytes), complete };
    }

    function tableView(kit, file, content) {
        const h = kit.h;
        const separator = /\.tsv$/i.test(file.name) ? '\t' : ',';
        const rows = parseRows(content.text, separator, TABLE_ROWS + 2);
        // A cut-off head ends inside a row.
        if (!content.complete && rows.length > 1) rows.pop();
        if (!rows.length) return kit.empty({ icon: 'datasets', title: kit.t('file_empty') });
        const [header, ...body] = rows;
        const columns = Math.min(header.length, TABLE_COLUMNS);
        const numeric = Array.from({ length: columns }, (_, column) => body.slice(0, 20).every(row => !row[column] || Number.isFinite(Number(row[column]))));
        const cell = (tag, value, column) => h(tag, { class: numeric[column] ? 'is-number' : null, text: value ?? '' });
        const shown = body.slice(0, TABLE_ROWS);
        const notes = [];
        if (!content.complete || body.length > TABLE_ROWS) notes.push(kit.t('first_rows', kit.number(shown.length)));
        else notes.push(kit.t('rows_n', kit.number(shown.length)));
        if (header.length > columns) notes.push(kit.t('first_columns', kit.number(columns), kit.number(header.length)));
        return [
            h('p', { class: 'kg-preview-note', text: notes.join(' · ') }),
            h('div', { class: 'kg-scroll-x kg-preview-box', tabindex: '0', role: 'region', 'aria-label': file.name },
                h('table', { class: 'kg-table is-compact' },
                    h('thead', {}, h('tr', {}, Array.from({ length: columns }, (_, column) => cell('th', header[column], column)))),
                    h('tbody', {}, shown.map(row => h('tr', {}, Array.from({ length: columns }, (_, column) => cell('td', row[column], column)))))))
        ];
    }

    function textView(kit, file, content) {
        const h = kit.h;
        if (!content.text) return kit.empty({ icon: 'file', title: kit.t('file_empty') });
        const note = content.complete ? null : h('p', { class: 'kg-preview-note', text: kit.t('first_bytes', kit.bytes(HEAD_BYTES)) });
        if (typeOf(file.name).id === 'markdown') return [note, h('div', { class: 'kg-preview-box is-prose', tabindex: '0' }, kit.markdown(content.text))];
        let text = content.text;
        if (content.complete && /\.(json|geojson)$/i.test(file.name)) {
            try { text = JSON.stringify(JSON.parse(text), null, 2); } catch (_) {}
        }
        return [note, h('pre', { class: 'kg-preview-box kg-preview-text', tabindex: '0', text })];
    }

    function fileCard(kit, file, reason) {
        const type = typeOf(file.name);
        return kit.h('div', { class: 'kg-file-card' },
            kit.h('span', { class: 'kg-file-tile is-large', data: { type: type.id } }, kit.icon(type.icon)),
            kit.h('b', { text: file.name }),
            kit.h('span', { text: kit.t('file_type_' + type.id) + ' · ' + kit.bytes(file.size) }),
            kit.h('p', { text: reason }));
    }

    function preview(kit, project, file) {
        const h = kit.h;
        const controller = new AbortController();
        const type = typeOf(file.name).id;
        let objectURL = '';
        const stage = h('div', { class: 'kg-preview', data: { type } }, kit.skeleton('text', 6));

        const show = nodes => stage.replaceChildren(...[].concat(nodes).filter(Boolean));
        async function load() {
            show(kit.skeleton('text', 6));
            try {
                if (type === 'image' && file.size <= IMAGE_BYTES) {
                    const response = await fetch(url(project, file.name), { credentials: 'same-origin', signal: controller.signal });
                    if (!response.ok) throw new Error(kit.t('http_error', response.status));
                    const bytes = await response.arrayBuffer();
                    objectURL = URL.createObjectURL(new Blob([bytes], { type: IMAGE_MIME[file.name.split('.').pop().toLowerCase()] }));
                    const image = h('img', { alt: file.name });
                    image.addEventListener('error', () => show(fileCard(kit, file, kit.t('image_unreadable'))));
                    image.src = objectURL;
                    show(h('div', { class: 'kg-preview-box is-image' }, image));
                } else if (['table', 'markdown', 'json', 'text'].includes(type)) {
                    const content = await head(kit, project, file, controller.signal);
                    show(type === 'table' ? tableView(kit, file, content) : textView(kit, file, content));
                } else {
                    show(fileCard(kit, file, kit.t(type === 'image' ? 'image_too_large' : 'no_preview')));
                }
            } catch (error) {
                if (error.name !== 'AbortError') show(kit.failure(error, load));
            }
        }
        load();
        return kit.dialog({
            title: file.name,
            wide: true,
            body: [h('div', { class: 'kg-preview-head' }, h('span', { text: kit.t('file_type_' + type) + ' · ' + kit.bytes(file.size) }), downloadLink(kit, project, file.name)), stage]
        }).finally(() => {
            controller.abort();
            if (objectURL) URL.revokeObjectURL(objectURL);
        });
    }

    // ---- upload ----------------------------------------------------------------------------------------------------------
    // One queue per project page: files go up one after another and each has its own row.
    function uploader(kit, { project, names, onStored }) {
        const h = kit.h;
        const queue = [];
        let running = null;
        let disposed = false;
        const list = h('div', { class: 'kg-feed' });
        const title = h('h2');
        const clear = kit.button({ key: 'clear_finished', variant: 'quiet', size: 'small', action: 'clear_uploads', onClick: () => {
            for (const item of queue.splice(0)) {
                if (item.state === 'waiting' || item.state === 'sending') queue.push(item);
                else item.row.remove();
            }
            paint();
        } });
        const element = h('section', { class: 'kg-sec kg-uploads', hidden: true }, h('div', { class: 'kg-sec-head' }, title, clear), list);

        const busy = () => queue.some(item => item.state === 'waiting' || item.state === 'sending');

        function paint() {
            element.hidden = !queue.length;
            title.textContent = kit.t(busy() ? 'uploading' : 'uploads');
            clear.hidden = !queue.some(item => item.state !== 'waiting' && item.state !== 'sending');
        }

        function setState(item, state, text) {
            const tones = { waiting: ['muted', 'time'], sending: ['info', 'upload'], done: ['ok', 'check'], failed: ['bad', 'warn'], skipped: ['muted', 'close'], stopped: ['muted', 'close'] };
            item.state = state;
            const [tone, icon] = tones[state];
            item.row.dataset.tone = tone;
            item.row.dataset.status = state;
            item.tile.replaceChildren(kit.icon(icon));
            item.word.textContent = kit.t('upload_' + state);
            item.sub.textContent = text || (item.size === null ? '' : kit.bytes(item.size));
            item.meter.hidden = state !== 'sending';
            item.stop.hidden = state !== 'waiting' && state !== 'sending';
            paint();
        }

        function addItem(source, name) {
            const item = { source, name, size: source.size ?? null, state: 'waiting', request: null };
            item.tile = h('span', { class: 'kg-job-ico' });
            item.word = h('span', { class: 'kg-state' });
            item.sub = h('small', { class: 'kg-job-sub' });
            item.fill = h('i');
            item.meter = h('div', { class: 'kg-meter', role: 'progressbar', 'aria-label': name, 'aria-valuemin': '0', 'aria-valuemax': '100' }, item.fill);
            item.stop = kit.button({ icon: 'close', title: kit.t('cancel') + ': ' + name, variant: 'quiet', size: 'small', action: 'cancel_upload', onClick: () => {
                item.abortRead?.abort();
                item.request?.abort();
                setState(item, 'stopped');
            } });
            item.row = h('div', { class: 'kg-job is-upload', data: { upload: name } }, item.tile, h('b', { class: 'kg-job-title', text: name }), item.word, item.sub, item.meter, item.stop);
            queue.push(item);
            list.append(item.row);
            setState(item, 'waiting');
            return item;
        }

        const limit = () => Number(kit.status.policy?.max_transfer_mb || 0) * MIB;
        const tooLarge = size => limit() > 0 && size > limit();

        function send(item, blob) {
            return new Promise((resolve, reject) => {
                const request = new XMLHttpRequest();
                item.request = request;
                request.open('PUT', url(project, item.name));
                request.upload.addEventListener('progress', event => {
                    if (!event.lengthComputable || disposed) return;
                    const share = Math.round(event.loaded / Math.max(1, event.total) * 100);
                    item.fill.style.width = share + '%';
                    item.meter.setAttribute('aria-valuenow', String(share));
                    item.sub.textContent = kit.t('upload_progress', kit.bytes(event.loaded), kit.bytes(event.total));
                });
                request.addEventListener('load', () => {
                    if (request.status >= 200 && request.status < 300) return resolve();
                    let server = '';
                    try { server = JSON.parse(request.responseText).error || ''; } catch (_) {}
                    const message = request.status === 413 ? kit.t('too_large') : request.status === 409 ? kit.t('upload_exists') : server || kit.t('http_error', request.status);
                    reject(new Error(message));
                });
                request.addEventListener('error', () => reject(new Error(kit.t('offline'))));
                request.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
                request.send(blob);
            });
        }

        async function drain() {
            if (running) return;
            running = (async () => {
                for (let item; !disposed && (item = queue.find(entry => entry.state === 'waiting'));) {
                    setState(item, 'sending', kit.t('upload_reading'));
                    try {
                        item.abortRead = new AbortController();
                        const blob = await item.source.read(item.abortRead.signal);
                        if (disposed || item.state !== 'sending') continue;
                        item.size = blob.size;
                        if (tooLarge(blob.size)) throw new Error(kit.t('upload_limit', kit.bytes(limit())));
                        await send(item, blob);
                        if (disposed) return;
                        item.fill.style.width = '100%';
                        setState(item, 'done');
                        kit.announce(kit.t('upload_done_named', item.name));
                        await onStored(item.name);
                    } catch (error) {
                        if (!disposed && error.name !== 'AbortError') setState(item, 'failed', error.message);
                    }
                }
            })().finally(() => {
                running = null;
                paint();
                // A file added while the last one finished would otherwise wait for the next call.
                if (!disposed && queue.some(item => item.state === 'waiting')) drain();
            });
        }

        // Asks once per batch what to do with names that are taken.
        async function resolveClashes(sources) {
            const taken = [...names(), ...queue.filter(item => item.state === 'waiting' || item.state === 'sending').map(item => item.name)];
            const known = new Set(taken.map(name => name.toLowerCase()));
            const clashing = [];
            for (const source of sources) {
                const key = source.name.toLowerCase();
                if (known.has(key)) clashing.push(source);
                else known.add(key);
            }
            let keep = false;
            if (clashing.length) {
                keep = await kit.dialog({
                    title: kit.t('clash_title'),
                    body: [h('p', { text: kit.t('clash_text') }), h('ul', { class: 'kg-name-list' }, clashing.map(source => h('li', { text: source.name })))],
                    cancelKey: 'clash_skip',
                    submit: { key: 'clash_keep', action: 'keep_both', run: () => true }
                }) === true;
            }
            return { taken, clashing, keep };
        }

        async function add(sources) {
            if (disposed || !sources.length) return;
            const named = sources.map(source => ({ ...source, name: safeName(source.name) }));
            const { taken, clashing, keep } = await resolveClashes(named);
            if (disposed) return;
            for (const source of named) {
                const clash = clashing.includes(source);
                const name = clash && keep ? freeName(source.name, taken) : source.name;
                const item = addItem(source, name);
                if (clash && !keep) setState(item, 'skipped', kit.t('upload_exists'));
                else if (source.size !== undefined && source.size !== null && tooLarge(source.size)) setState(item, 'failed', kit.t('upload_limit', kit.bytes(limit())));
                else taken.push(name);
            }
            drain();
        }

        return {
            element,
            add,
            busy,
            fromFiles: files => add([...files].map(file => ({ name: file.name, size: file.size, read: async () => file }))),
            // Files dragged from the AuraGo file manager arrive as workspace paths.
            fromDesktop: paths => add(paths.map(path => ({
                name: path.split('/').filter(Boolean).pop() || 'file',
                size: null,
                read: async signal => {
                    const response = await fetch('/api/desktop/download?path=' + encodeURIComponent(path), { credentials: 'same-origin', signal });
                    if (!response.ok) throw new Error(kit.t('desktop_read_failed'));
                    if (tooLarge(Number(response.headers.get('Content-Length') || 0))) {
                        response.body?.cancel();
                        throw new Error(kit.t('upload_limit', kit.bytes(limit())));
                    }
                    return response.blob();
                }
            }))),
            dispose() {
                disposed = true;
                for (const item of queue) {
                    item.abortRead?.abort();
                    item.request?.abort();
                }
            }
        };
    }

    window.KaggleProjectFiles = { typeOf, url, safeName, freeName, parseRows, preview, uploader, downloadLink };
})();
