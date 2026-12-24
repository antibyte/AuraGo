    // The sections below the file tree: Outline and Timeline. A press on the head folds one, the line above it changes its
    // height. Without a height of its own a section is as high as its rows, up to a third of the view. Whether a section is
    // open belongs to the arrangement of the window (sectionIsOpen); the heights are kept here for all windows.

    const FILES_HEIGHTS_KEY = 'aurago.codeStudio.files.v1';
    const FILES_SECTION_MIN = 64;
    const FILES_TREE_MIN = 96;
    const FILES_SECTION_STEP = 16;

    function filesSectionMarkup(name, label) {
        return `<section class="cs-section cs-files-section" data-files-section="${name}">
                <div class="cs-section-size" role="separator" tabindex="0" aria-orientation="horizontal" aria-valuemin="${FILES_SECTION_MIN}" aria-label="${esc(tr('codeStudio.sectionHeight', 'Height of {{section}}', { section: label }))}" title="${esc(tr('codeStudio.sectionHeightHint', 'Drag to change the height, double click for the usual one'))}"></div>
                <button type="button" class="cs-section-head" data-section="${name}">${csIcon('chevron-down', 12)}<span>${esc(label)}</span></button>
                <div class="cs-section-body cs-scroll" data-section-body></div>
            </section>`;
    }

    function filesSection(name) {
        const host = viewHost('files');
        return host && host.querySelector(`[data-files-section="${name}"]`);
    }

    // The heights as the user left them. Another window may have changed them since.
    function filesHeights() {
        try {
            const saved = JSON.parse(localStorage.getItem(FILES_HEIGHTS_KEY));
            return saved && typeof saved === 'object' ? saved : {};
        } catch (_) {
            return {};
        }
    }

    function wireFilesSection(section, name, render) {
        const handle = section.querySelector('.cs-section-size');
        section.querySelector('[data-section]').addEventListener('click', bind(() => {
            setSectionOpen(name, !sectionIsOpen(name));
            render();
        }));
        const show = height => {
            section.style.height = height ? height + 'px' : '';
            setAttribute(handle, 'aria-valuenow', Math.round(height || section.offsetHeight));
        };
        // The tree above gives and takes the room. It keeps a few rows.
        const resize = height => {
            const tree = section.parentElement.querySelector('[data-file-tree]');
            const most = Math.max(FILES_SECTION_MIN, section.offsetHeight + tree.offsetHeight - FILES_TREE_MIN);
            setAttribute(handle, 'aria-valuemax', Math.round(most));
            show(Math.max(FILES_SECTION_MIN, Math.min(most, height)));
        };
        const keep = height => {
            const heights = filesHeights();
            if (height) heights[name] = Math.round(height);
            else delete heights[name];
            try { localStorage.setItem(FILES_HEIGHTS_KEY, JSON.stringify(heights)); } catch (_) {}
        };
        const reset = () => { show(0); keep(0); };
        let drag = null;
        handle.addEventListener('pointerdown', bind(event => {
            if (event.button) return;
            event.preventDefault();
            handle.setPointerCapture(event.pointerId);
            drag = { id: event.pointerId, from: event.clientY, height: section.offsetHeight, moved: false };
        }));
        handle.addEventListener('pointermove', bind(event => {
            if (!drag || event.pointerId !== drag.id) return;
            const delta = drag.from - event.clientY;
            if (!drag.moved && Math.abs(delta) < 2) return;
            drag.moved = true;
            studioRoot().dataset.resizing = 'row';
            resize(drag.height + delta);
        }));
        const end = bind(event => {
            if (!drag || event.pointerId !== drag.id) return;
            if (drag.moved) keep(section.offsetHeight);
            drag = null;
            delete studioRoot().dataset.resizing;
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => handle.addEventListener(type, end));
        handle.addEventListener('dblclick', bind(reset));
        handle.addEventListener('keydown', bind(event => {
            const step = { ArrowUp: FILES_SECTION_STEP, ArrowDown: -FILES_SECTION_STEP }[event.key];
            if (event.key === 'Enter') reset();
            else if (step || event.key === 'Home' || event.key === 'End') {
                resize(step ? section.offsetHeight + step * (event.shiftKey ? 4 : 1) : event.key === 'Home' ? FILES_SECTION_MIN : Infinity);
                keep(section.offsetHeight);
            } else return;
            event.preventDefault();
            event.stopPropagation();
        }));
        show(Number(filesHeights()[name]) || 0);
    }

    // Brings the frame of a section in line with the state. Answers whether its rows are on screen.
    function drawFilesSection(section, name) {
        const open = sectionIsOpen(name);
        const head = section.querySelector('[data-section]');
        if (head.getAttribute('aria-expanded') !== String(open)) {
            head.setAttribute('aria-expanded', String(open));
            section.classList.toggle('is-open', open);
            section.querySelector('.cs-section-size').hidden = !open;
        }
        return open && viewIsVisible('files');
    }

    // The keyboard goes from the rows of a section on to what is above or below it.
    function leaveFilesSection(section, direction) {
        const heads = Array.from(section.parentElement.querySelectorAll('.cs-files-section:not([hidden]) > .cs-section-head'));
        const at = heads.indexOf(section.querySelector('.cs-section-head'));
        if (direction < 0) heads[at].focus();
        else if (heads[at + 1]) heads[at + 1].focus();
    }
