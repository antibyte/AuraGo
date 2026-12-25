    // Files without a view of their own: what they are, and their first bytes in hex, or, for a text that is too long or in
    // another encoding, its first part to read. Only that part is ever fetched, however large the file is.

    const HEX_COLUMNS = 16;
    const HEX_NARROW = 620;

    // What the first bytes say the file is, see sniff() of viewer-model.js: the kind and the name of the format.
    const BYTE_KINDS = {
        picture: { png: 'PNG', jpeg: 'JPEG', gif: 'GIF', webp: 'WebP', avif: 'AVIF', heic: 'HEIC', bmp: 'BMP', ico: 'ICO', tiff: 'TIFF', psd: 'Photoshop' },
        sound: { mp3: 'MP3', wav: 'WAV', flac: 'FLAC', ogg: 'Ogg', m4a: 'M4A', midi: 'MIDI' },
        film: { mp4: 'MP4', webm: 'WebM', matroska: 'Matroska', avi: 'AVI' },
        archive: { zip: 'ZIP', gzip: 'gzip', zstd: 'Zstandard', xz: 'XZ', bzip2: 'bzip2', '7z': '7-Zip', rar: 'RAR', tar: 'tar', archive: 'ar', deb: 'Debian', java: 'Java', android: 'Android', python: 'Python', gitpack: 'Git' },
        program: { elf: 'Linux', exe: 'Windows', dll: 'Windows', macho: 'macOS' },
        compiled: { class: 'Java', pyc: 'Python', object: 'C/C++', wasm: 'WebAssembly' },
        document: { pdf: 'PDF', word: 'Word/Writer', sheet: 'Excel/Calc', slides: 'PowerPoint/Impress', book: 'EPUB' },
        data: { sqlite: 'SQLite', parquet: 'Parquet', npy: 'NumPy', pickle: 'Python pickle', gitindex: 'Git', glb: 'glTF' },
        font: { font: 'OpenType', woff: 'WOFF' },
        model: { model: 'AI' }
    };

    function byteKindText(found) {
        const { name, encoding } = found;
        if (encoding) return tr('codeStudio.kindText', 'Text in {{encoding}}', { encoding: { 'windows-1252': 'Windows-1252' }[encoding] || encoding.toUpperCase() });
        const kind = Object.keys(BYTE_KINDS).find(key => Object.hasOwn(BYTE_KINDS[key], name));
        const format = kind && BYTE_KINDS[kind][name];
        switch (kind) {
            case 'picture': return tr('codeStudio.kindPicture', 'Picture ({{format}})', { format });
            case 'sound': return tr('codeStudio.kindSound', 'Recording ({{format}})', { format });
            case 'film': return tr('codeStudio.kindFilm', 'Video ({{format}})', { format });
            case 'archive': return tr('codeStudio.kindArchive', 'Archive ({{format}})', { format });
            case 'program': return tr('codeStudio.kindProgram', 'Program for {{format}}', { format });
            case 'compiled': return tr('codeStudio.kindCompiled', 'Compiled code ({{format}})', { format });
            case 'document': return tr('codeStudio.kindDocument', 'Document ({{format}})', { format });
            case 'data': return tr('codeStudio.kindData', 'Data ({{format}})', { format });
            case 'font': return tr('codeStudio.kindFont', 'Font ({{format}})', { format });
            case 'model': return tr('codeStudio.kindModel', 'AI model');
            default: return tr('codeStudio.kindBinary', 'Binary file');
        }
    }

    // { bytes, size, complete, found } of the first bytes. size is the real size, which the tab does not always know.
    async function firstBytes(view, most) {
        const { tab, target } = view;
        const progress = runWithInstance(target, () => showViewProgress(view, most, () => {}));
        try {
            const read = await readBytes(target, tab.path, { signal: view.signal, most });
            if (!read || !view.alive()) return null;
            const bytes = joinBytes(read.parts);
            return { bytes, size: Math.max(read.total, tab.problem.size), complete: read.complete, found: VIEWER.sniff(bytes, tab.path) };
        } finally {
            progress.end();
        }
    }

    const isUtf8 = (bytes, complete) => {
        try {
            const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: !complete });
            return !text.includes('\0');
        } catch (_) {
            return false;
        }
    };

    registerFileView('bytes', {
        async run(view) {
            const { tab } = view;
            const read = await firstBytes(view, VIEWER.LIMITS.bytes);
            if (!read) return;
            runWithInstance(view.target, () => {
                const { problem } = tab;
                // A text that only is in another encoding is worth reading, not its bytes.
                if (problem.kind === 'binary' && read.found.encoding && !tab.viewAs) {
                    showFileAs(tab, 'text');
                    return;
                }
                if (!read.size) {
                    view.tell({ icon: 'file', title: tr('codeStudio.viewerEmpty', '{{name}} is empty', { name: baseName(tab.path) }) });
                    return;
                }
                showHex(view, read);
            });
        }
    });

    function showHex(view, { bytes, size, complete, found }) {
        const { tab } = view;
        const known = tab.problem.kind === 'view' ? { view: tab.problem.view } : found;
        const again = { picture: tr('codeStudio.showAsPicture', 'Show as picture'), audio: tr('codeStudio.showAsMedia', 'Play'), video: tr('codeStudio.showAsMedia', 'Play'), pdf: tr('codeStudio.showAsPdf', 'Show as PDF') }[known.view];
        view.facts(byteKindText(found), formatBytes(size), complete ? '' : tr('codeStudio.firstBytes', 'The first {{size}}', { size: formatBytes(bytes.length) }));
        view.tools(
            again && viewTool('view', 'eye', again, () => {
                // The ending did not say what it is. From now on the tab knows.
                if (tab.problem.kind !== 'view') tab.problem = { kind: 'view', view: found.view, mime: found.mime, size };
                showFileAs(tab, tab.problem.view);
            }, { text: again }),
            found.encoding && viewTool('text', 'text', tr('codeStudio.showAsText', 'Show as text'), () => showFileAs(tab, 'text'), { text: tr('codeStudio.showAsText', 'Show as text') }),
            downloadTool(tab)
        );
        const box = document.createElement('div');
        box.className = 'cs-hex';
        box.tabIndex = 0;
        box.dataset.viewFocus = '';
        box.dataset.viewScroll = '';
        box.setAttribute('role', 'group');
        box.setAttribute('aria-label', tr('codeStudio.hexLabel', 'Bytes of {{name}}', { name: baseName(tab.path) }));
        const parts = ['offsets', 'values', 'letters'].map(name => Object.assign(document.createElement('pre'), { className: 'cs-hex-' + name }));
        box.append(...parts);
        view.body.className = 'cs-viewer-body is-bytes';
        view.body.replaceChildren(box);
        let columns = 0;
        const draw = () => {
            const next = view.body.clientWidth < HEX_NARROW ? HEX_COLUMNS / 2 : HEX_COLUMNS;
            if (next === columns || !view.body.clientWidth) return;
            const at = columns ? box.scrollTop / box.scrollHeight : 0;
            columns = next;
            const rows = Array.from({ length: VIEWER.hexRowCount(bytes.length, columns) }, (_, row) => VIEWER.hexRow(bytes, row, columns, 6));
            const wide = values => Array.from({ length: columns }, (_, index) => (values[index] || '  ') + (index === columns / 2 - 1 ? ' ' : '')).join(' ');
            parts[0].textContent = rows.map(row => row.offset).join('\n');
            parts[1].textContent = rows.map(row => wide(row.values)).join('\n');
            parts[2].textContent = rows.map(row => row.text).join('\n');
            box.scrollTop = at * box.scrollHeight;
        };
        const room = new ResizeObserver(draw);
        room.observe(view.body);
        view.ends(() => room.disconnect());
        draw();
    }

    /* ---- The first part of a text ---- */

    registerFileView('text', {
        async run(view) {
            const { tab } = view;
            const read = await firstBytes(view, VIEWER.LIMITS.text);
            if (!read) return;
            runWithInstance(view.target, () => {
                const encoding = isUtf8(read.bytes, read.complete) ? 'utf-8' : read.found.encoding;
                if (!encoding || !state.cmModule) {
                    showFileAs(tab, 'bytes');
                    return;
                }
                showTextPart(view, read, encoding);
            });
        }
    });

    function showTextPart(view, { bytes, size, complete }, encoding) {
        const { tab } = view;
        const cm = state.cmModule;
        const { text, bytes: shown } = VIEWER.firstText(bytes, complete, encoding);
        const name = baseName(tab.path);
        const { limit } = tab.problem;
        view.facts(encoding === 'utf-8' ? '' : byteKindText({ encoding }), complete ? formatBytes(size) : tr('codeStudio.firstPart', 'The first {{part}} of {{size}}', { part: formatBytes(shown), size: formatBytes(size) }), tr('codeStudio.textReadOnly', 'Read-only'));
        view.tools(viewTool('bytes', 'file-binary', tr('codeStudio.viewerShowBytes', 'Show bytes'), () => showFileAs(tab, 'bytes')), downloadTool(tab));
        const why = document.createElement('p');
        why.className = 'cs-viewer-note';
        why.innerHTML = `${csIcon('info', 14)}<span>${esc(encoding !== 'utf-8' ? tr('codeStudio.textEncodingNote', 'Only texts in UTF-8 can be edited. Convert the file in the terminal, for example with iconv.')
            : limit ? tr('codeStudio.textLargeNote', 'The editor opens files of up to {{limit}}. The rest of this one is only in the file.', { limit: formatBytes(limit) })
                : tr('codeStudio.textLargeNotePlain', 'The file is too large for the editor.'))}</span>`;
        const box = document.createElement('div');
        box.className = 'cs-viewer-text cs-editor';
        view.body.className = 'cs-viewer-body is-text';
        view.body.replaceChildren(why, box);
        const colours = new cm.Compartment();
        const looks = () => [editorSettingsExtensions(cm), codeMirrorSchemeExtensions(cm)];
        const editor = new cm.EditorView({
            parent: box, doc: text, extensions: [
                cm.lineNumbers(), cm.highlightSpecialChars({ render: specialCharMark }), cm.drawSelection(),
                cm.EditorState.readOnly.of(true), cm.EditorView.editable.of(false),
                cm.EditorView.contentAttributes.of({ tabindex: '0', 'data-view-focus': '', 'aria-label': name }),
                colours.of(looks()), languageExtension(cm, tab.language), cm.keymap.of(cm.defaultKeymap)
            ]
        });
        view.ends(() => editor.destroy());
        view.editor = editor;
        view.settings = () => editor.dispatch({ effects: colours.reconfigure(looks()) });
        view.shown = () => editor.requestMeasure();
        view.focus = () => editor.contentDOM.focus({ preventScroll: true });
    }
