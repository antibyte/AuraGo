    // PDF files, drawn page by page with the PDF.js of AuraGo. Only the pages near the window exist as pictures, with their
    // text over them so that it can be selected. Scripts, forms and links of the file are not built, so nothing in it can run
    // or load. The fonts and tables it needs come from AuraGo.
    //
    // tab.viewPlace: { fit: 'width' | 'page' | '', zoom, page, part } zoom 1 is the printed size, part is how far the page is
    // scrolled.

    const PDF_POINT = 96 / 72;
    const PDF_MOST_PIXELS = 16e6; // more in one canvas is refused by phones
    const PDF_GAP = 14;

    async function pdfLibrary() {
        if (!window.pdfjsLib) await import(window.AuraLazyAssets ? window.AuraLazyAssets.versionedURL('/js/vendor/pdf.min.js') : '/js/vendor/pdf.min.js');
        return window.pdfjsLib;
    }

    // Asks for the password of a file. answer(text) tries it.
    function askPdfPassword(view, wrong, answer) {
        const form = document.createElement('form');
        form.className = 'cs-empty cs-pdf-password';
        form.innerHTML = `${csIcon('lock', 28)}<div class="cs-empty-title">${esc(tr('codeStudio.pdfLocked', '{{name}} is protected with a password', { name: baseName(view.tab.path) }))}</div>
            <div class="cs-field"><input type="password" autocomplete="off" data-view-focus aria-label="${esc(tr('codeStudio.pdfPassword', 'Password'))}" placeholder="${esc(tr('codeStudio.pdfPassword', 'Password'))}"></div>
            <div class="cs-empty-hint" role="alert">${wrong ? esc(tr('codeStudio.pdfPasswordWrong', 'This password is not right.')) : ''}</div>
            <div class="cs-empty-actions"><button type="submit" class="cs-btn is-primary">${esc(tr('codeStudio.pdfOpen', 'Open'))}</button></div>`;
        const input = form.querySelector('input');
        form.addEventListener('submit', bind(event => {
            event.preventDefault();
            if (input.value) answer(input.value);
        }));
        view.body.className = 'cs-viewer-body';
        view.body.replaceChildren(form);
        if (wrong || activeTab() === view.tab) input.focus({ preventScroll: true });
    }

    registerFileView('pdf', {
        async run(view) {
            const { tab, target } = view;
            const blob = await view.blob();
            if (!blob || !view.alive()) return;
            const [lib, data] = await Promise.all([pdfLibrary(), blob.arrayBuffer()]);
            if (!view.alive()) return;
            const base = '/js/vendor/pdf/';
            const task = lib.getDocument({
                data: new Uint8Array(data), enableXfa: false, cMapUrl: base + 'cmaps/', cMapPacked: true,
                standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/'
            });
            view.ends(() => { task.destroy().catch(() => {}); });
            task.onPassword = (answer, reason) => {
                if (view.alive()) runWithInstance(target, () => askPdfPassword(view, reason === lib.PasswordResponses.INCORRECT_PASSWORD, answer));
            };
            let file, first;
            try {
                file = await task.promise;
                first = await file.getPage(1);
            } catch (_) {
                if (view.alive()) runWithInstance(target, () => view.broken(tr('codeStudio.pdfBroken', '{{name}} cannot be shown as a PDF', { name: baseName(tab.path) }), tr('codeStudio.pdfBrokenHint', 'The file is damaged or no PDF.')));
                return;
            }
            if (view.alive()) runWithInstance(target, () => showPdf(view, lib, file, first, blob.size));
        }
    });

    function showPdf(view, lib, file, first, bytes) {
        const { tab, target } = view;
        const { place } = view;
        if (!place.page) Object.assign(place, { fit: 'width', zoom: 1, page: 1, part: 0 });
        place.page = Math.min(place.page, file.numPages);
        const scroller = document.createElement('div');
        scroller.className = 'cs-pdf';
        scroller.tabIndex = 0;
        scroller.dataset.viewFocus = '';
        scroller.dataset.viewScroll = '';
        scroller.setAttribute('role', 'document');
        scroller.setAttribute('aria-label', baseName(tab.path));
        const sizeOf = page => { const { width, height } = page.getViewport({ scale: PDF_POINT }); return { width, height }; };
        const usual = sizeOf(first);
        const pages = Array.from({ length: file.numPages }, (_, index) => {
            const element = document.createElement('div');
            element.className = 'cs-pdf-page';
            element.dataset.page = index + 1;
            element.setAttribute('role', 'region');
            element.setAttribute('aria-label', tr('codeStudio.pdfPage', 'Page {{page}}', { page: formatNumber(index + 1) }));
            return { number: index + 1, element, size: usual, near: false, drawnZoom: 0, task: null, text: null };
        });
        scroller.append(...pages.map(page => page.element));
        view.body.className = 'cs-viewer-body is-pdf';
        view.body.replaceChildren(scroller);
        view.focus = () => scroller.focus({ preventScroll: true });

        const measure = page => {
            page.element.style.width = page.size.width * place.zoom + 'px';
            page.element.style.height = page.size.height * place.zoom + 'px';
            page.element.style.setProperty('--total-scale-factor', String(PDF_POINT * place.zoom));
        };
        const fitted = () => {
            const { size } = pages[place.page - 1];
            const wide = (scroller.clientWidth - 2 * PDF_GAP) / size.width;
            const high = (scroller.clientHeight - 2 * PDF_GAP) / size.height;
            return Math.max(0.1, Math.min(4, place.fit === 'page' ? Math.min(wide, high) : wide));
        };
        const goTo = (number, part = 0) => {
            const page = pages[Math.max(0, Math.min(pages.length, number) - 1)];
            scroller.scrollTop = page.element.offsetTop - PDF_GAP + part * page.element.offsetHeight;
        };
        const layout = () => {
            if (!scroller.clientWidth) return;
            const { page, part } = place;
            if (place.fit) place.zoom = fitted();
            pages.forEach(measure);
            goTo(page, part);
            pages.filter(item => item.near).forEach(drawPage);
            tools();
        };
        const notePlace = () => {
            const at = scroller.scrollTop + PDF_GAP;
            let low = 0, high = pages.length - 1;
            while (low < high) {
                const middle = (low + high + 1) >> 1;
                if (pages[middle].element.offsetTop <= at + 1) low = middle;
                else high = middle - 1;
            }
            const { element } = pages[low];
            place.part = Math.max(0, (at - element.offsetTop) / (element.offsetHeight || 1));
            // The page in the middle is the one somebody reads.
            const middle = at + scroller.clientHeight / 3;
            const read = pages.slice(low, low + 3).reverse().find(page => page.element.offsetTop <= middle) || pages[low];
            place.page = low + 1;
            const field = view.element.querySelector('[data-pdf-page]');
            if (field && document.activeElement !== field) field.value = formatNumber(read.number, { useGrouping: false });
        };
        const zoomTo = (zoom, fit = '') => {
            place.fit = fit;
            place.zoom = Math.min(8, Math.max(0.1, zoom));
            layout();
        };

        async function drawPage(page) {
            if (page.drawnZoom === place.zoom && page.element.firstChild) return;
            if (page.task) page.task.cancel();
            page.drawnZoom = place.zoom;
            const wanted = place.zoom;
            const still = () => view.alive() && page.near && page.drawnZoom === wanted;
            try {
                const source = await file.getPage(page.number);
                if (!still()) return;
                const size = sizeOf(source);
                if (size.width !== page.size.width || size.height !== page.size.height) {
                    page.size = size;
                    measure(page);
                }
                const sharp = Math.min(window.devicePixelRatio || 1, 3);
                const scale = PDF_POINT * wanted * Math.min(sharp, Math.sqrt(PDF_MOST_PIXELS / (size.width * size.height * wanted * wanted)));
                const viewport = source.getViewport({ scale });
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.floor(viewport.width));
                canvas.height = Math.max(1, Math.floor(viewport.height));
                canvas.setAttribute('aria-hidden', 'true');
                page.task = source.render({ canvas, viewport });
                await page.task.promise;
                page.task = null;
                if (!still()) return;
                // The old picture stays, stretched, until the sharp one is ready.
                const old = page.element.querySelector('canvas');
                if (old) old.replaceWith(canvas);
                else page.element.prepend(canvas);
                if (page.text) return;
                const container = document.createElement('div');
                container.className = 'cs-pdf-text';
                page.text = new lib.TextLayer({ textContentSource: source.streamTextContent(), container, viewport: source.getViewport({ scale: PDF_POINT * wanted }) });
                await page.text.render();
                if (page.near && view.alive()) page.element.append(container);
                else page.text = null;
            } catch (err) {
                if (err && err.name === 'RenderingCancelledException') return;
                page.task = null;
                if (!still()) return;
                console.warn('Code Studio: a page of a PDF could not be drawn', err);
                page.element.textContent = runWithInstance(target, () => tr('codeStudio.pdfPageBroken', 'This page cannot be drawn.'));
            }
        }
        const dropPage = page => {
            if (page.task) page.task.cancel();
            Object.assign(page, { task: null, text: null, drawnZoom: 0 });
            page.element.replaceChildren();
        };

        const tools = bindInstance(target, () => {
            const known = view.element.querySelector('[data-pdf-page]');
            const box = known ? known.parentElement : document.createElement('label');
            if (!known) {
                box.className = 'cs-pdf-place';
                box.innerHTML = `<input class="cs-field" data-pdf-page inputmode="numeric" autocomplete="off" aria-label="${esc(tr('codeStudio.pdfPageField', 'Page'))}"><span>${esc(tr('codeStudio.pdfOf', 'of {{count}}', { count: formatNumber(pages.length) }))}</span>`;
                const field = box.firstElementChild;
                const jump = () => {
                    const number = Number.parseInt(field.value, 10);
                    if (number) goTo(Math.min(pages.length, Math.max(1, number)));
                    field.blur();
                    notePlace();
                };
                field.addEventListener('focus', () => field.select());
                field.addEventListener('keydown', event => {
                    if (event.key !== 'Enter' && event.key !== 'Escape') return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (event.key === 'Enter') jump();
                    scroller.focus({ preventScroll: true });
                });
                field.addEventListener('blur', () => notePlace());
            }
            view.tools(box, viewSeparator(),
                viewTool('zoom-out', 'zoom-out', tr('codeStudio.zoomOut', 'Zoom Out'), () => view.zoom(-1), { keys: '\u2212' }),
                viewTool('zoom', '', tr('codeStudio.viewerFull', 'Actual size'), () => zoomTo(1), { text: formatNumber(Math.round(place.zoom * 100)) + '\u00a0%', keys: '1' }),
                viewTool('zoom-in', 'zoom-in', tr('codeStudio.zoomIn', 'Zoom In'), () => view.zoom(1), { keys: '+' }),
                viewTool('fit', 'fit', tr('codeStudio.pdfFitPage', 'Whole page'), () => zoomTo(place.zoom, 'page'), { pressed: place.fit === 'page' }),
                viewTool('width', 'fit-width', tr('codeStudio.pdfFitWidth', 'Full width'), () => zoomTo(place.zoom, 'width'), { pressed: place.fit === 'width', keys: '0' }),
                viewSeparator(), downloadTool(tab));
        });
        view.zoom = step => (step ? zoomTo(VIEWER.stepZoom(place.zoom, step, { width: 1, height: 1 })) : zoomTo(place.zoom, 'width'));
        view.menu = () => [
            ['page', tr('codeStudio.pdfFitPage', 'Whole page'), 'fit', () => zoomTo(place.zoom, 'page')],
            ['width', tr('codeStudio.pdfFitWidth', 'Full width'), 'fit-width', () => zoomTo(place.zoom, 'width')]
        ];
        view.facts(pages.length === 1 ? tr('codeStudio.pdfOnePage', '1 page') : tr('codeStudio.pdfPages', '{{count}} pages', { count: formatNumber(pages.length) }), formatBytes(bytes));

        const near = new IntersectionObserver(entries => entries.forEach(entry => {
            const page = pages[Number(entry.target.dataset.page) - 1];
            page.near = entry.isIntersecting;
            if (page.near) drawPage(page);
            else dropPage(page);
        }), { root: scroller, rootMargin: '600px 0px' });
        let laidOut = '';
        const room = new ResizeObserver(() => {
            const now = scroller.clientWidth + '/' + scroller.clientHeight;
            if (!scroller.clientWidth || now === laidOut) return;
            laidOut = now;
            layout();
        });
        view.ends(() => { near.disconnect(); room.disconnect(); });
        let waits = 0;
        scroller.addEventListener('scroll', () => { if (!waits) waits = requestAnimationFrame(() => { waits = 0; if (scroller.isConnected) notePlace(); }); });
        scroller.addEventListener('wheel', event => {
            if (!(event.ctrlKey || event.metaKey)) return;
            event.preventDefault();
            event.stopPropagation();
            const box = scroller.getBoundingClientRect();
            const y = (event.clientY - box.top) * (scroller.offsetHeight / box.height || 1);
            const at = scroller.scrollTop + y;
            const { element } = pages.find(page => page.element.offsetTop + page.element.offsetHeight >= at) || pages[pages.length - 1];
            const part = (at - element.offsetTop) / element.offsetHeight;
            zoomTo(VIEWER.wheelZoom(place.zoom, event.deltaY * (Math.abs(event.deltaY) < 50 ? 4 : 1), { width: 1, height: 1 }));
            scroller.scrollTop = element.offsetTop + part * element.offsetHeight - y;
            notePlace();
        }, { passive: false });
        scroller.addEventListener('keydown', bind(event => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            if (PICTURE_KEYS[event.key]) view.zoom(PICTURE_KEYS[event.key]);
            else if (event.key === '0') view.zoom(0);
            else if (event.key === '1') zoomTo(1);
            else return;
            event.preventDefault();
            event.stopPropagation();
        }));
        view.shown = () => layout();
        layout();
        room.observe(scroller);
        pages.forEach(page => near.observe(page.element));
        notePlace();
    }
