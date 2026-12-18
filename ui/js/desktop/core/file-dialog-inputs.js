    // Entry points for apps that only need a File: pickFiles, pickInto and the data-vd-picker opt-in for native
    // file inputs. A chosen workspace file is read into a File, a file from this device is returned as it is.
    const fileDialogPickerPending = new WeakSet();

    function fileDialogFiltersFromAccept(accept) {
        const tokens = String(accept || '').split(',').map(token => token.trim()).filter(Boolean);
        if (!tokens.length) return [];
        return [{
            label: tokens.join(', '),
            extensions: tokens.filter(token => token.startsWith('.')),
            mimeTypes: tokens.filter(token => !token.startsWith('.'))
        }];
    }

    function pickDesktopFiles(options) {
        options = options || {};
        const accept = options.accept ? String(options.accept) : '';
        const filters = Array.isArray(options.filters) && options.filters.length ? options.filters : fileDialogFiltersFromAccept(accept);
        return showDesktopFileDialog({
            title: options.title,
            mode: options.multiple ? 'open-files' : 'open-file',
            filters,
            accept,
            initialPath: options.initialPath,
            app: options.app,
            signal: options.signal,
            remember: options.remember,
            device: true,
            asFiles: true
        }).then(result => (result && !result.canceled && Array.isArray(result.fileObjects) ? result.fileObjects : []));
    }

    async function pickDesktopFilesInto(input, options) {
        const files = await pickDesktopFiles(Object.assign({
            accept: input.accept,
            multiple: input.multiple,
            title: input.dataset.vdPickerTitle || undefined,
            initialPath: input.dataset.vdPickerPath || undefined,
            app: input.dataset.vdPicker || undefined
        }, options || {}));
        if (!files.length) return [];
        try {
            const transfer = new DataTransfer();
            files.forEach(file => transfer.items.add(file));
            input.files = transfer.files;
        } catch (_) {
            return files;
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return files;
    }

    function interceptDesktopFileInput(event) {
        if (event.defaultPrevented) return;
        const origin = typeof event.composedPath === 'function' ? event.composedPath()[0] : event.target;
        if (!(origin instanceof HTMLInputElement) || origin.type !== 'file' || !origin.hasAttribute('data-vd-picker')) return;
        if (origin.disabled || origin.hasAttribute('capture') || fileDialogPickerPending.has(origin)) {
            if (fileDialogPickerPending.has(origin)) event.preventDefault();
            return;
        }
        event.preventDefault();
        fileDialogPickerPending.add(origin);
        pickDesktopFilesInto(origin).catch(err => console.warn('File picker failed', err)).finally(() => fileDialogPickerPending.delete(origin));
    }

    document.addEventListener('click', interceptDesktopFileInput, true);
    Object.assign(window.AuraDesktopFileDialogs, { pickFiles: pickDesktopFiles, pickInto: pickDesktopFilesInto });
