    // The icon set of Code Studio: csIcon(name, size) for functions, fileBadge(path) for file types.
    // Both return inline SVG in currentColor.
    //
    // Drawing rules. 24 unit grid, 1.5 unit stroke, round caps and joins. Horizontal and vertical lines lie on multiples
    // of 1.5 units, which is one pixel at 16 px; fitIcon moves them onto whole pixels at every small size. A small
    // addition (plus, pencil, arrow ...) sits around 18/18 and the base shape is cut open there. The solid star always
    // means Aura. Path data uses the commands M, L, H, V, C, A and Z only.

    const CS_ICONS = (() => {
        const line = d => `<path d="${d}"/>`;
        const point = (x, y) => `<path d="M${x} ${y}v.3"/>`;
        const block = (x, y, w, h, r = .75) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="currentColor"/>`;
        const solid = d => `<path d="${d}" fill="currentColor" stroke="none"/>`;
        const tint = d => `<path d="${d}" fill="currentColor" fill-opacity=".55" stroke="none"/>`;
        const ring = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
        const dot = (x, y, r = 1.15) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
        const disc = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor"/>`;
        const box = (x, y, w, h, r = 1.5) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
        // The two straight lines are invisible. They tell the grid fitting where the middle of the star is.
        const star = (x, y) => solid(`M${x} ${y - 4.5}V${y + 4.5}M${x - 4.5} ${y}H${x + 4.5}M${x} ${y - 4.5}c.55 2.8 1.7 3.95 4.5 4.5-2.8.55-3.95 1.7-4.5 4.5-.55-2.8-1.7-3.95-4.5-4.5 2.8-.55 3.95-1.7 4.5-4.5z`);

        const FRAME = box(3, 4.5, 18, 15, 2.25);
        const DISC = ring(12, 12, 9);
        const SHEET = 'M13.5 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5v-12zM13.5 3v4.5H18';
        const SHEET_CUT = 'M10.5 21h-3A1.5 1.5 0 0 1 6 19.5v-15A1.5 1.5 0 0 1 7.5 3h6L18 7.5v3M13.5 3v4.5H18';
        const FOLDER = 'M3 6.5a2 2 0 0 1 2-2h4.3l2.4 3H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z';
        const FOLDER_CUT = 'M12 19.5H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2h4.3l2.4 3H19a2 2 0 0 1 2 2V12';
        const BUBBLE = 'M4.5 6A1.5 1.5 0 0 1 6 4.5h12A1.5 1.5 0 0 1 19.5 6v9a1.5 1.5 0 0 1-1.5 1.5h-6L7.5 20.25V16.5H6A1.5 1.5 0 0 1 4.5 15z';
        const BUBBLE_CUT = 'M12 16.5h-1.5l-3 3v-3H6A1.5 1.5 0 0 1 4.5 15V6A1.5 1.5 0 0 1 6 4.5h12A1.5 1.5 0 0 1 19.5 6v4.5';
        const CLOUD = 'M7.2 18a4.2 4.2 0 0 1-.7-8.35 6 6 0 0 1 11.45 1.3A3.6 3.6 0 0 1 17.4 18z';
        const CLOUD_OPEN = 'M7.5 16.5h-.3a4.2 4.2 0 0 1-.7-8.35 6 6 0 0 1 11.45 1.3 3.6 3.6 0 0 1-.55 7.05h-.9';
        const TRAY = 'M4.5 15v3A1.5 1.5 0 0 0 6 19.5h12a1.5 1.5 0 0 0 1.5-1.5v-3';
        const TABS = FRAME + line('M3 9h18M9 4.5V9M15 4.5V9');
        const FLASK = 'M7.5 3h9M9 3v6.2l-4.6 8.9A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.8-2.9L15 9.2V3M6.7 15h10.6';
        const SHIELD = 'M12 3l7.5 3v5.4c0 4.4-3 7.9-7.5 9.6-4.5-1.7-7.5-5.2-7.5-9.6V6z';
        const LENS = ring(10.5, 10.5, 6) + line('m15 15 5.25 5.25');
        const TRUNK = ring(6, 5.25, 2.25) + ring(6, 18.75, 2.25) + line('M6 7.5v9');
        const WRENCH = 'M3.64 6.32L7.05 9.73L9.73 7.05L6.32 3.64A5 5 0 0 1 12.9 10.08L19.99 17.16A2 2 0 0 1 17.16 19.99L10.08 12.9A5 5 0 0 1 3.64 6.32z';
        const PLUS = 'M18 15v6M15 18h6';
        const CROSS = 'M15.4 15.4l5.2 5.2M20.6 15.4l-5.2 5.2';
        const TICK = 'M13.5 18l2.25 2.25L20.25 15';
        const PEN = 'M18.75 12.75l2.5 2.5-5.5 5.5-3.25.75.75-3.25z';

        return Object.freeze({
            // Views and docks
            files: line(FOLDER),
            search: LENS,
            git: ring(7.5, 5.25, 2.25) + ring(7.5, 18.75, 2.25) + ring(16.5, 8.25, 2.25) + line('M7.5 7.5v9M16.5 10.5c0 4-5.1 3.3-7.7 6.4'),
            debug: box(7.5, 7.5, 9, 12, 4.5) + line('M9 7.9a3 3 0 0 1 6 0M7.5 13.5H3.75M20.25 13.5H16.5M8 17l-3 2.25M16 17l3 2.25M8.2 10.2 5 7.5M15.8 10.2 19 7.5'),
            test: line(FLASK),
            todo: line('M12 6h9M12 12h9M12 18h9M3 6l1.75 1.75L8 4.4M3 12l1.75 1.75L8 10.4M3 18l1.75 1.75L8 16.4'),
            home: line('M4.5 10.4 12 4l7.5 6.4V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18zM9 19.5v-6h6v6'),
            settings: line('M10.59 5.35L10.72 2.89L13.28 2.89L13.41 5.35L15.7 6.3L17.54 4.65L19.35 6.46L17.7 8.3L18.65 10.59L21.11 10.72L21.11 13.28L18.65 13.41L17.7 15.7L19.35 17.54L17.54 19.35L15.7 17.7L13.41 18.65L13.28 21.11L10.72 21.11L10.59 18.65L8.3 17.7L6.46 19.35L4.65 17.54L6.3 15.7L5.35 13.41L2.89 13.28L2.89 10.72L5.35 10.59L6.3 8.3L4.65 6.46L6.46 4.65L8.3 6.3z') + ring(12, 12, 2.6),
            spark: line('M12 3.5c.8 4.7 3 7 8 8.5-5 1.5-7.2 3.8-8 8.5-.8-4.7-3-7-8-8.5 5-1.5 7.2-3.8 8-8.5z'),
            terminal: line('m4.5 7.5 4.5 4.5-4.5 4.5M12 16.5h7.5'),
            output: FRAME + line('M6.75 9h10.5M6.75 12h7.5M6.75 15h9'),
            'debug-console': FRAME + line('m6.75 9 3 3-3 3M12 15h4.5'),
            ports: line('M9 3v4.5M15 3v4.5M6 7.5h12v3a6 6 0 0 1-12 0zM12 16.5V21'),
            preview: FRAME + line('M3 9h18') + point(6, 6.6) + point(9, 6.6),
            outline: line('M4.5 4.5h9M12 12h7.5M12 18h7.5M6 7.5V18h3M6 12h3'),
            'git-history': dot(6, 6, 1.9) + dot(6, 12, 1.9) + dot(6, 18, 1.9) + line('M6 6v12M12 6h9M12 12h6M12 18h7.5'),
            insights: line('M4.5 19.5h15M7.5 16.5V12M12 16.5V6M16.5 16.5V9'),
            learnings: line('M12 7.5v12M12 7.5C10.6 6 8.4 5.25 4.5 5.25H3v12.75h2.25c3.4 0 5.25.4 6.75 1.5 1.5-1.1 3.35-1.5 6.75-1.5H21V5.25h-1.5C15.6 5.25 13.4 6 12 7.5z'),

            // Window, layout and general controls
            menu: line('M4.5 6h15M4.5 12h15M4.5 18h15'),
            layout: FRAME + line('M9 4.5v15M9 12h12'),
            code: line('M8.25 6.75 3 12l5.25 5.25M15.75 6.75 21 12l-5.25 5.25'),
            review: line(SHEET_CUT + 'M9 12h4.5M9 15.75h1.5' + TICK),
            'panel-left': FRAME + line('M9 4.5v15'),
            'panel-bottom': FRAME + line('M3 15h18'),
            'panel-right': FRAME + line('M15 4.5v15'),
            'split-right': FRAME + line('M12 4.5v15'),
            'split-down': FRAME + line('M3 12h18'),
            minimize: line('M6 12h12'),
            maximize: box(6, 6, 12, 12),
            restore: box(4.5, 9, 10.5, 10.5) + line('M9 6a1.5 1.5 0 0 1 1.5-1.5H18A1.5 1.5 0 0 1 19.5 6v7.5A1.5 1.5 0 0 1 18 15'),
            close: line('m6.75 6.75 10.5 10.5M17.25 6.75l-10.5 10.5'),
            zen: line('M3 9V6a1.5 1.5 0 0 1 1.5-1.5h3M16.5 4.5h3A1.5 1.5 0 0 1 21 6v3M21 15v3a1.5 1.5 0 0 1-1.5 1.5h-3M7.5 19.5h-3A1.5 1.5 0 0 1 3 18v-3M9 12h6'),
            density: box(4.5, 3, 15, 18) + line('M4.5 9h15M4.5 15h15'),
            theme: line('M12 3a9 9 0 0 0 0 18c1.3 0 2-.8 2-1.8 0-1.3-1.1-1.6-1.1-2.8 0-1.1.9-1.8 2-1.8H17a4 4 0 0 0 4-4C21 6.3 17 3 12 3z') + dot(7.5, 12, 1) + dot(9.3, 7.8, 1) + dot(14, 7, 1) + dot(17.2, 10, 1),
            'text-size': line('M3 18 7.5 6 12 18M4.6 13.5h5.8M18 6v12M15.75 8.25 18 6l2.25 2.25M15.75 15.75 18 18l2.25-2.25'),
            keyboard: box(3, 6, 18, 12, 2.25) + point(6.75, 9.6) + point(10.25, 9.6) + point(13.75, 9.6) + point(17.25, 9.6) + line('M8.25 14.25h7.5'),
            command: line('M9 9h6v6H9zM9 9V6.75A2.25 2.25 0 1 0 6.75 9zM15 9h2.25A2.25 2.25 0 1 0 15 6.75zM15 15v2.25A2.25 2.25 0 1 0 17.25 15zM9 15H6.75A2.25 2.25 0 1 0 9 17.25z'),
            help: DISC + line('M9.6 9.6a2.45 2.45 0 1 1 3.7 2.1c-.9.55-1.3 1-1.3 1.95') + point(12, 16.5),
            more: dot(6, 12, 1.4) + dot(12, 12, 1.4) + dot(18, 12, 1.4),
            list: line('M9 6h12M9 12h12M9 18h12') + dot(4.5, 6, 1.3) + dot(4.5, 12, 1.3) + dot(4.5, 18, 1.3),
            grip: dot(9, 6) + dot(15, 6) + dot(9, 12) + dot(15, 12) + dot(9, 18) + dot(15, 18),
            plus: line('M12 4.5v15M4.5 12h15'),
            check: line('m5 12.5 4.5 4.5L19 7.5'),
            'chevron-down': line('m7 9.75 5 5 5-5'),
            'chevron-up': line('m7 14.25 5-5 5 5'),
            'chevron-right': line('m9.75 7 5 5-5 5'),
            'chevron-left': line('m14.25 7-5 5 5 5'),
            up: line('M12 19.5v-15M6 10.5l6-6 6 6'),
            down: line('M12 4.5v15M6 13.5l6 6 6-6'),
            back: line('M19.5 12h-15M10.5 6l-6 6 6 6'),
            forward: line('M4.5 12h15M13.5 6l6 6-6 6'),
            enter: line('M19.5 6v4.5a3 3 0 0 1-3 3h-12M9 9l-4.5 4.5L9 18'),
            external: line('M13.5 4.5h6v6M19.5 4.5l-8.25 8.25M10.5 6H6a1.5 1.5 0 0 0-1.5 1.5V18A1.5 1.5 0 0 0 6 19.5h10.5A1.5 1.5 0 0 0 18 18v-4.5'),
            link: line('M10.2 13.8a4.05 4.05 0 0 0 5.7 0l3.15-3.15a4.03 4.03 0 0 0-5.7-5.7l-1.5 1.5M13.8 10.2a4.05 4.05 0 0 0-5.7 0l-3.15 3.15a4.03 4.03 0 0 0 5.7 5.7l1.5-1.5'),
            pin: line('M7.5 3.75h9M9 3.75v6l-3 4.5h12l-3-4.5v-6M12 14.25v6.75'),
            unpin: line('M9.75 3.75h6.75M15 3.75v6l3 4.5h-3.75M9 9v.75l-3 4.5h6.75M12 14.25v6.75M3.75 3.75l16.5 16.5'),
            lock: box(4.5, 10.5, 15, 10.5) + line('M7.5 10.5V7.5a4.5 4.5 0 0 1 9 0v3M12 15v1.5'),
            unlock: box(4.5, 10.5, 15, 10.5) + line('M7.5 10.5V7.5a4.5 4.5 0 0 1 8.7-1.6M12 15v1.5'),
            eye: line('M3 12c0 0 3.2-6 9-6c5.8 0 9 6 9 6c0 0-3.2 6-9 6c-5.8 0-9-6-9-6z') + ring(12, 12, 2.6),
            'eye-off': line('M9.7 6.3A9.3 9.3 0 0 1 12 6c5.8 0 9 6 9 6a15 15 0 0 1-2.7 3.3M6.2 8.1A14.5 14.5 0 0 0 3 12c0 0 3.2 6 9 6a9.2 9.2 0 0 0 4-.9M4.5 4.5l15 15'),
            clock: DISC + line('M12 6.75V12l3.5 2.25'),
            info: DISC + line('M12 11.25V16.5') + point(12, 7.65),
            warning: line('M10.7 4.7 3.2 17.6A1.5 1.5 0 0 0 4.5 19.85h15a1.5 1.5 0 0 0 1.3-2.25L13.3 4.7a1.5 1.5 0 0 0-2.6 0zM12 9.5v4') + point(12, 16.35),
            error: DISC + line('m9 9 6 6M15 9l-6 6'),
            success: DISC + line('m8 12.25 2.9 2.9L16 9.5'),
            hint: line('M9 16.5v-1.2c0-.9-.5-1.6-1.2-2.3a6 6 0 1 1 8.4 0c-.7.7-1.2 1.4-1.2 2.3v1.2zM9.75 20.25h4.5'),
            loading: line('M12 3a9 9 0 1 0 9 9'),

            // Files and tabs
            file: line(SHEET),
            'file-plus': line(SHEET_CUT + PLUS),
            'folder-plus': line(FOLDER_CUT + PLUS),
            'folder-open': line('M5 19.5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2h4.3l2.4 3H16.5a2 2 0 0 1 2 2v1M5 19.5l2.3-7.7a1.8 1.8 0 0 1 1.7-1.3h11.1a1.2 1.2 0 0 1 1.15 1.55l-1.85 6.05a2 2 0 0 1-1.9 1.4z'),
            'folder-only': line(FOLDER + 'M7.5 13.5h8.25M12.75 10.5l3 3-3 3'),
            'project-new': box(4.5, 4.5, 6, 6) + box(4.5, 13.5, 6, 6) + box(13.5, 4.5, 6, 6) + line('M16.5 13.5v6M13.5 16.5h6'),
            save: line('M4.5 6A1.5 1.5 0 0 1 6 4.5h10.5l3 3V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18zM7.5 19.5v-6h9v6M9 4.5V9h6'),
            'save-all': line('M3 9a1.5 1.5 0 0 1 1.5-1.5h9l3 3v9a1.5 1.5 0 0 1-1.5 1.5H4.5A1.5 1.5 0 0 1 3 19.5zM6 21v-4.5h7.5V21M7.5 4.5h9.75L21 8.25V16.5'),
            upload: line('M12 15V4.5M7.5 9 12 4.5 16.5 9' + TRAY),
            download: line('M12 4.5V15M7.5 10.5 12 15l4.5-4.5' + TRAY),
            rename: line('M9 6H4.5A1.5 1.5 0 0 0 3 7.5v9A1.5 1.5 0 0 0 4.5 18H9M18 6h1.5A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5H18M13.5 4.5v15M11.25 3c1.3 0 2.25.5 2.25 1.5 0-1 .95-1.5 2.25-1.5M11.25 21c1.3 0 2.25-.5 2.25-1.5 0 1 .95 1.5 2.25 1.5'),
            edit: line('M15.75 4.5 19.5 8.25 8.6 19.15 3.75 20.25l1.1-4.85zM12.75 7.5l3.75 3.75'),
            copy: box(9, 7.5, 10.5, 13.5) + line('M6 16.5A1.5 1.5 0 0 1 4.5 15V4.5A1.5 1.5 0 0 1 6 3h7.5A1.5 1.5 0 0 1 15 4.5'),
            'copy-path': line('M9 4.5H7.5A1.5 1.5 0 0 0 6 6v13.5A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H15M14.25 9.75l-4.5 7.5') + box(9, 3, 6, 3, 1),
            cut: ring(6.75, 18, 2.5) + ring(17.25, 18, 2.5) + line('M8.1 15.9 16.5 3.75M15.9 15.9 7.5 3.75'),
            paste: line('M7.5 4.5H6A1.5 1.5 0 0 0 4.5 6v12A1.5 1.5 0 0 0 6 19.5h1.5M15 4.5h1.5A1.5 1.5 0 0 1 18 6v1.5') + box(7.5, 3, 7.5, 3, 1) + box(10.5, 10.5, 9, 10.5),
            duplicate: box(9, 9, 12, 12) + line('M6 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V6M15 12v6M12 15h6'),
            trash: line('M4.5 7.5h15M9 7.5V4.5h6v3M6.75 7.5l.7 12.1A1.5 1.5 0 0 0 8.95 21h6.1a1.5 1.5 0 0 0 1.5-1.4l.7-12.1M10.5 11.25v6M13.5 11.25v6'),
            refresh: line('M19.5 4.5V9H15M4.5 19.5V15H9M19.1 9A7.6 7.6 0 0 0 5.6 8.2M4.9 15a7.6 7.6 0 0 0 13.5.8'),
            reveal: ring(12, 12, 6) + dot(12, 12, 1.5) + line('M12 3v4.5M12 16.5V21M3 12h4.5M16.5 12H21'),
            'collapse-all': line('M4.5 12h15M8.25 4.5 12 8.25l3.75-3.75M8.25 19.5 12 15.75l3.75 3.75'),
            'expand-all': line('M4.5 12h15M8.25 7.5 12 3.75l3.75 3.75M8.25 16.5 12 20.25l3.75-3.75'),
            filter: line('M4.5 5.25h15L14.25 12v7.5l-4.5-2.25V12z'),
            sort: line('M4.5 6h7.5M4.5 12h6M4.5 18h4.5M16.5 4.5v15M12.75 15.75l3.75 3.75 3.75-3.75'),
            tabs: TABS,
            'tab-reopen': FRAME + line('M3 9h18M12 4.5V9M9.75 11.625 7.5 13.875l2.25 2.25M7.5 13.875h8.25'),
            'close-others': box(3, 6, 7.5, 12) + line('m14.25 9 6 6M20.25 9l-6 6'),
            'close-saved': line('m3 9.75 3.75 3.75L13.5 6M14.25 13.5l6 6M20.25 13.5l-6 6'),
            'close-all': box(7.5, 7.5, 13.5, 13.5) + line('M4.5 15A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5M11.7 11.7l5.1 5.1M16.8 11.7l-5.1 5.1'),
            mail: FRAME + line('m3.75 6 8.25 7.5L20.25 6'),
            history: line('M3.6 9.3a9 9 0 1 1-.5 4.2M3 4.5v4.8h4.8M12 7.5V12l3 2.25'),
            image: FRAME + ring(8.25, 9, 1.5) + line('m3.75 18 5.25-5.25 4.5 4.5 2.25-2.25 4.5 3.75'),
            'file-binary': line(SHEET + 'M9.75 12v4.5') + box(12.4, 12, 2.6, 4.5, 1.2),
            'file-large': line(SHEET + 'M12 10.5v3.75') + point(12, 17.1),
            'file-restore': line(SHEET_CUT + 'M15 12.75 12.75 15 15 17.25M12.75 15H18a2.625 2.625 0 0 1 0 5.25h-2.25'),

            // Editing and search
            undo: line('M8.25 4.5 4.5 8.25 8.25 12M4.5 8.25h9.75a5.25 5.25 0 0 1 0 10.5H9'),
            redo: line('M15.75 4.5 19.5 8.25 15.75 12M19.5 8.25H9.75a5.25 5.25 0 0 0 0 10.5H15'),
            find: line('M9.75 21H7.5A1.5 1.5 0 0 1 6 19.5v-15A1.5 1.5 0 0 1 7.5 3h6L18 7.5v2.25M13.5 3v4.5H18') + ring(15.75, 15.75, 3) + line('m18 18 3 3'),
            replace: box(3, 3, 7.5, 7.5) + box(13.5, 13.5, 7.5, 7.5) + line('M13.5 6h1.5a3 3 0 0 1 3 3v1.5M15.75 8.25 18 10.5l2.25-2.25'),
            'replace-all': box(3, 3, 6, 6) + box(12, 12, 6, 6) + line('M12 6h1.5A1.5 1.5 0 0 1 15 7.5V9M21 15v4.5a1.5 1.5 0 0 1-1.5 1.5H15'),
            case: line('M2.25 18 6.75 6l4.5 12M3.9 13.5h5.7M20.25 12v6') + ring(17.25, 15, 3),
            'whole-word': ring(7.5, 10.5, 3) + line('M10.5 7.5v6M13.5 4.5v9M3 16.5v3h18v-3') + ring(16.5, 10.5, 3),
            regex: line('M15 3.75v10.5M10.45 6.375l9.1 5.25M19.55 6.375l-9.1 5.25') + block(4.5, 16.5, 1.5, 1.5),
            'in-selection': line('M4.5 6h15M4.5 18h15M18 12h1.5') + block(4.5, 10.5, 9, 3),
            'goto-line': line('M13.5 6H21M13.5 12H21M13.5 18H21M3 12h6.75M6.75 9l3 3-3 3'),
            symbol: line('M16.5 4.8c-2.7-.9-4.3.3-4.8 3.2L10 17c-.5 2.7-1.8 3.5-4 2.7M7.5 10.5h7.5'),
            'symbol-project': line('M9.75 4.5l-1.5 15M16.5 4.5l-1.5 15M4.5 9h15M4.5 15h15'),
            format: line('M4.5 4.5h15M12 9h7.5M12 15h7.5M4.5 19.5h15M4.5 9l3 3-3 3'),
            wrap: line('M4.5 6h15M4.5 12h12a3 3 0 0 1 0 6H12M14.25 15.75 12 18l2.25 2.25M4.5 18H7.5'),
            minimap: FRAME + line('M15 4.5v15M6 9h6M6 12h3.75M6 15h6') + block(16.5, 9, 3, 3),
            'sticky-scroll': block(3, 4.5, 18, 3) + line('M6 13.5h12M6 18h7.5'),
            'indent-guides': line('M4.5 4.5v15M9 9.75v4.5M9 4.5h10.5M13.5 9.75h6M13.5 14.25h4.5M9 19.5h7.5'),
            brackets: line('M8.25 4.5H6A1.5 1.5 0 0 0 4.5 6v12A1.5 1.5 0 0 0 6 19.5h2.25M15.75 4.5H18A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5h-2.25') + block(10.5, 10.5, 3, 3),
            swatch: box(4.5, 4.5, 15, 15, 2.25) + solid('M19.5 7.5V17.25A2.25 2.25 0 0 1 17.25 19.5H7.5z'),
            snippet: line('M4.5 15V6A1.5 1.5 0 0 1 6 4.5h12A1.5 1.5 0 0 1 19.5 6v9M4.5 19.5h1.5M9.75 19.5h4.5M18 19.5h1.5M9 9h6M9 13.5h3'),
            fold: line('M4.5 6h15M4.5 18h15') + dot(7.5, 12) + dot(12, 12) + dot(16.5, 12),
            unfold: line('M4.5 3h15M4.5 21h15M12 7.5v9M9 10.5l3-3 3 3M9 13.5l3 3 3-3'),
            'expand-selection': block(10.5, 8.25, 3, 7.5) + line('M6 9l-3 3 3 3M18 9l3 3-3 3'),
            'shrink-selection': block(10.5, 8.25, 3, 7.5) + line('M3 9l3 3-3 3M21 9l-3 3 3 3'),
            'next-match': block(3, 8.25, 6.75, 7.5) + box(14.25, 8.25, 6.75, 7.5) + line('M6.75 4.5h10.5'),
            comment: line('M6 18.75 10.5 5.25M13.5 18.75 18 5.25'),
            'inlay-hints': box(7.5, 9, 9, 6) + line('M3 12h1.5M19.5 12H21M10.5 12h3'),
            lens: box(4.5, 4.5, 10.5, 4.5) + line('M3 13.5h18M6 18h10.5'),
            blame: ring(6.75, 7.5, 2.7) + line('M2.25 18v-.75a4.5 4.5 0 0 1 9 0V18M15 6h6M15 12h6M15 18h3.75'),
            colour: line('M12 3.5c3.7 4.2 5.9 7.3 5.9 10.3a5.9 5.9 0 0 1-11.8 0c0-3 2.2-6.1 5.9-10.3z'),

            // Source control
            'branch-new': TRUNK + line('M16.5 4.5v7.5M12.75 8.25h7.5M16.5 15c0 2.7-4.5 2.25-7.2 3'),
            'branch-switch': TRUNK + line('M11.25 12h9M16.5 8.25 20.25 12l-3.75 3.75'),
            commit: ring(12, 12, 3.75) + line('M3 12h5.25M15.75 12H21'),
            amend: ring(9, 9, 3) + line('M3 9h3M12 9h6' + PEN),
            'undo-commit': ring(16.5, 16.5, 3) + line('M7.5 3.75 3.75 7.5l3.75 3.75M3.75 7.5h9a3.75 3.75 0 0 1 3.75 3.75V13.5'),
            stage: box(4.5, 4.5, 15, 15, 2.25) + line('M12 8.25v7.5M8.25 12h7.5'),
            unstage: box(4.5, 4.5, 15, 15, 2.25) + line('M8.25 12h7.5'),
            discard: box(4.5, 4.5, 15, 15, 2.25) + line('M10.5 7.5 8.25 9.75 10.5 12M8.25 9.75h4.5a3 3 0 0 1 0 6H10.5'),
            sync: line('M7.5 19.5v-15M3.75 8.25 7.5 4.5l3.75 3.75M16.5 4.5v15M12.75 15.75l3.75 3.75 3.75-3.75'),
            push: line(CLOUD_OPEN + 'M12 21v-9.75M8.625 14.25 12 10.875l3.375 3.375'),
            pull: line(CLOUD_OPEN + 'M12 10.875v9.75M8.625 17.625 12 21l3.375-3.375'),
            fetch: line(CLOUD_OPEN + 'M8.625 17.625 12 21l3.375-3.375') + point(12, 10.5) + point(12, 13.5) + point(12, 16.5),
            remote: line(CLOUD),
            stash: line('M4.5 13.5H9l1.5 2.25h3L15 13.5h4.5M4.5 13.5 6.6 5.7A1.65 1.65 0 0 1 8.2 4.5h7.6a1.65 1.65 0 0 1 1.6 1.2l2.1 7.8V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18z'),
            'stash-apply': line('M4.5 13.5H9l1.5 2.25h3L15 13.5h4.5V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18zM12 11.25V3M8.25 6.75 12 3l3.75 3.75'),
            merge: ring(7.5, 5.25, 2.25) + ring(7.5, 18.75, 2.25) + ring(17.25, 13.5, 2.25) + line('M7.5 7.5v9M7.5 7.5c.4 3.6 3.2 6 7.5 6'),
            rebase: TRUNK + line('M8.25 18.75h6.75a3 3 0 0 0 3-3V6M14.25 9.375 18 5.625l3.75 3.75'),
            'cherry-pick': ring(7.5, 16.5, 3) + ring(17.25, 17.25, 3) + line('M7.5 13.5C7.9 9.4 10 6.2 14.25 4.5M17.25 14.25C17.2 10.4 16.4 7.1 14.25 4.5M14.25 4.5h4.5'),
            revert: ring(12, 16.5, 3) + line('M3 16.5h6M15 16.5h6M8.25 3 5.25 6l3 3M5.25 6h9.75a3 3 0 0 1 3 3v1.5'),
            conflict: TRUNK + line('M15.75 4.5v10.5') + point(15.75, 18.6),
            resolve: TRUNK + line('m11.25 12.25 3 3 6-6.75'),
            'pull-request': TRUNK + ring(18, 18.75, 2.25) + line('M18 16.5V9a3 3 0 0 0-3-3h-3M14.25 3.375 11.625 6l2.625 2.625'),
            tag: line('M3.75 11.5V5.25a1.5 1.5 0 0 1 1.5-1.5h6.25a1.5 1.5 0 0 1 1.06.44l7.25 7.25a1.5 1.5 0 0 1 0 2.12l-6.25 6.25a1.5 1.5 0 0 1-2.12 0l-7.25-7.25a1.5 1.5 0 0 1-.44-1.06z') + dot(8.25, 8.25, 1.4),
            diff: box(4.5, 3, 15, 18) + line('M12 6v6M9 9h6M9 16.5h6'),
            compare: line('M3 8.25h15M14.25 4.5 18 8.25 14.25 12M21 15.75H6M9.75 12 6 15.75l3.75 3.75'),
            'diff-split': FRAME + line('M12 4.5v15M6 12h3M15 12h3M16.5 10.5v3'),
            'diff-unified': FRAME + line('M3 12h18M10.5 8.25h3M10.5 15.75h3M12 14.25v3'),
            'change-next': line('M4.5 4.5v15M15 4.5v14.25M9.75 13.5 15 18.75l5.25-5.25'),
            'change-previous': line('M4.5 4.5v15M15 19.5V5.25M9.75 10.5 15 5.25l5.25 5.25'),
            ours: tint('M9 6a6 6 0 1 0 3 11.2 6 6 0 0 1 0-10.4A6 6 0 0 0 9 6z') + ring(9, 12, 6) + ring(15, 12, 6),
            theirs: tint('M15 6a6 6 0 1 1-3 11.2 6 6 0 0 0 0-10.4A6 6 0 0 1 15 6z') + ring(9, 12, 6) + ring(15, 12, 6),
            both: tint('M9 6a6 6 0 1 0 3 11.2A6 6 0 1 0 12 6.8 6 6 0 0 0 9 6z') + ring(9, 12, 6) + ring(15, 12, 6),
            clone: line(FOLDER_CUT + 'M18 13.5V21M15 18l3 3 3-3'),
            user: ring(12, 8.25, 3.75) + line('M4.5 20.25a7.5 6 0 0 1 15 0'),

            // Aura
            'ai-edit': line('M13.2 7.2 16.8 10.8 8.1 19.5l-4.35.75.75-4.35z') + star(19.5, 4.5),
            'ai-explain': line('M10.5 4.5H6A1.5 1.5 0 0 0 4.5 6v9A1.5 1.5 0 0 0 6 16.5h1.5v3.75L12 16.5h6a1.5 1.5 0 0 0 1.5-1.5v-3M8.25 12h6M8.25 8.25h3') + star(19.5, 4.5),
            'ai-fix': line('M3.43 7.33L6.37 10.27L8.77 7.87L5.83 4.93A4.4 4.4 0 0 1 11.59 10.62L17.65 16.67A1.75 1.75 0 0 1 15.17 19.15L9.12 13.09A4.4 4.4 0 0 1 3.43 7.33z') + star(19.5, 4.5),
            'ai-test': line('M6 3h6M7.5 3v6.5l-4 8.6A2 2 0 0 0 5.3 21h9.4a2 2 0 0 0 1.8-2.9L14.25 13.5M5.25 15h9.75') + star(19.5, 4.5),
            'ai-document': line('M12 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V12M9.75 12h4.5M9.75 16.5h4.5') + star(19.5, 4.5),
            'ai-review': ring(9, 11.25, 5.25) + line('m12.9 15.15 5.85 5.85') + star(19.5, 4.5),
            'ai-commit': ring(9, 14.25, 3.75) + line('M3 14.25h2.25M12.75 14.25H21') + star(19.5, 4.5),
            'ai-retry': line('M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 3.75v4.5H15') + star(12, 12),
            suggest: line('M3 12h4.5M10.5 6v12M8.625 4.5c1 0 1.875.5 1.875 1.5 0-1 .875-1.5 1.875-1.5M8.625 19.5c1 0 1.875-.5 1.875-1.5 0 1 .875 1.5 1.875 1.5') + point(13.5, 12) + point(16.5, 12) + point(19.5, 12),
            'suggest-off': line('M3 12h4.5M10.5 13.5V18M10.5 6v1.5M8.625 4.5c1 0 1.875.5 1.875 1.5 0-1 .875-1.5 1.875-1.5M8.625 19.5c1 0 1.875-.5 1.875-1.5 0 1 .875 1.5 1.875 1.5M3.75 4.5l16.5 15') + point(17.25, 12) + point(20.25, 12),
            send: line('M12 19.5V5.25M6 11.25l6-6 6 6'),
            mic: box(9, 3, 6, 11.25, 3) + line('M6 11.25a6 6 0 0 0 12 0M12 17.25V21'),
            ask: line(BUBBLE),
            agent: box(4.5, 7.5, 15, 12, 3) + line('M12 7.5V4.5M2.25 12v3M21.75 12v3') + dot(12, 3.75, 1.3) + dot(9, 13.5, 1.4) + dot(15, 13.5, 1.4),
            'chat-new': line(BUBBLE_CUT + PLUS),
            mention: ring(12, 12, 3.75) + line('M15.75 8.25v5.25a2.625 2.625 0 0 0 5.25 0V12a9 9 0 1 0-3.75 7.3'),
            attach: line('M18.9 11.4l-7.3 7.3a4.55 4.55 0 0 1-6.45-6.45l7.7-7.7a3 3 0 0 1 4.3 4.3l-7.7 7.7a1.5 1.5 0 0 1-2.15-2.15l7-7'),
            checkpoint: line('M6 21V4.5h12L15 9l3 4.5H6'),
            'checkpoint-reset': line('M4.5 21V4.5h12L13.5 9l1.5 2.25M4.5 13.5H9M14.25 14.25 12 16.5l2.25 2.25M12 16.5h5.25a2.25 2.25 0 0 1 0 4.5H15'),
            model: box(7.5, 7.5, 9, 9) + line('M9.75 7.5V4.5M14.25 7.5V4.5M9.75 19.5v-3M14.25 19.5v-3M7.5 9.75h-3M7.5 14.25h-3M19.5 9.75h-3M19.5 14.25h-3'),

            // Run, tests and ports
            run: line('M7.5 5.25v13.5L18.75 12z'),
            'run-all': line('M4.5 6v12l7.5-6zM13.5 6v12l7.5-6z'),
            'run-file': line(SHEET_CUT + 'M14.25 13.5v7.5l6-3.75z'),
            'run-failed': line('M4.5 4.5v12L14.25 10.5zM15 15l6 6M21 15l-6 6'),
            'run-edit': line('M4.5 4.5v12L14.25 10.5z' + PEN),
            task: DISC + line('M10.125 8.25v7.5L15.75 12z'),
            stop: block(7.5, 7.5, 9, 9, 1.5),
            pause: line('M8.25 5.25v13.5M15.75 5.25v13.5'),
            restart: line('M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 3.75v4.5H15'),
            'terminal-new': line('m4.5 4.5 4.5 4.5-4.5 4.5M16.5 12v9M12 16.5h9'),
            clear: line('M4.5 6h15M4.5 12h9M4.5 18h6' + CROSS),
            'follow-output': line('M4.5 3.75h15M12 7.5v9M8.25 12.75 12 16.5l3.75-3.75M4.5 20.25h15'),
            build: line('M13.2 10.2 5.1 18.3a1.7 1.7 0 0 0 2.4 2.4l8.1-8.1M9.75 5.25c2.6-2 5.7-1.7 7.8.4l2.95 2.95-1 2.9-1.5-.1-2.4 2.4-4.7-4.7 1.5-1.5c-.7-1.2-1.4-1.8-2.65-2.35z'),
            package: line('M12 3l7.8 4.35v9.3L12 21l-7.8-4.35v-9.3zM4.4 7.5 12 11.7l7.6-4.2M12 11.7V21'),
            activity: line('M3 12h4.5l2.25-6 4.5 12 2.25-6H21'),
            skipped: DISC + line('M8.25 12h7.5'),
            pending: '<circle cx="12" cy="12" r="9" pathLength="16" stroke-dasharray=".85 1.15"/>',

            // Debugger
            'debug-start': line('M4.5 4.5v12L14.25 10.5z') + box(15, 13.5, 4.5, 7.5, 2.25) + line('M12.75 15 15 16.5M12.75 20.25 15 18.75M21.75 15l-2.25 1.5M21.75 20.25l-2.25-1.5'),
            continue: line('M4.5 5.25v13.5M9 5.25v13.5L20.25 12z'),
            'step-over': line('M4.5 13.5a7.5 7.5 0 0 1 14.1-3.3M19.5 5.25v5.25h-5.25') + dot(12, 18, 2),
            'step-into': line('M12 3v10.5M7.5 9l4.5 4.5L16.5 9') + dot(12, 18.75, 2),
            'step-out': line('M12 14.25V3.75M7.5 8.25 12 3.75l4.5 4.5') + dot(12, 18.75, 2),
            'run-to-cursor': line('M3 12h9.75M9 8.25 12.75 12 9 15.75M17.25 6v12M15 4.5c1.3 0 2.25.5 2.25 1.5 0-1 .95-1.5 2.25-1.5M15 19.5c1.3 0 2.25-.5 2.25-1.5 0 1 .95 1.5 2.25 1.5'),
            breakpoint: disc(12, 12, 6),
            'breakpoint-off': ring(12, 12, 6),
            'breakpoint-condition': ring(12, 12, 7.5) + line('M9 10.5h6M9 13.5h6'),
            'breakpoint-count': ring(12, 12, 7.5) + line('M9 9.75v4.5M12 9.75v4.5M15 9.75v4.5'),
            logpoint: line('M12 3.75 20.25 12 12 20.25 3.75 12z') + point(9, 12) + point(12, 12) + point(15, 12),
            'breakpoints-mute': ring(12, 12, 6) + line('M4.5 4.5l15 15'),
            'breakpoints-clear': disc(9, 9, 4.5) + line(CROSS),
            variables: line('M7.5 4.5a13 13 0 0 0 0 15M16.5 4.5a13 13 0 0 1 0 15M9.75 9l4.5 6M14.25 9l-4.5 6'),
            watch: ring(6.75, 15, 3.4) + ring(17.25, 15, 3.4) + line('M10 14.25a2.2 2.2 0 0 1 4 0M3.4 14.25 5.25 6.75H7.5M20.6 14.25 18.75 6.75H16.5'),
            'call-stack': line('M12 3.75 20.25 8.25 12 12.75 3.75 8.25zM3.75 12.375 12 16.875l8.25-4.5M3.75 16.5 12 21l8.25-4.5'),
            thread: line('M8.25 3c0 4.5 7.5 4.5 7.5 9c0 4.5-7.5 4.5-7.5 9M15.75 3c0 2-1.5 3.2-3.1 4.2M8.25 12c0-1.6.95-2.65 2.15-3.5M15.75 21c0-2-1.5-3.2-3.1-4.2'),
            exception: line('M13.5 3 5.25 13.5h6L10.5 21l8.25-10.5h-6z'),

            // Language features
            'quick-fix': line(WRENCH),
            language: line('M9 4.5H8.25A2.25 2.25 0 0 0 6 6.75v3A2.25 2.25 0 0 1 3.75 12 2.25 2.25 0 0 1 6 14.25v3a2.25 2.25 0 0 0 2.25 2.25H9M15 4.5h.75A2.25 2.25 0 0 1 18 6.75v3A2.25 2.25 0 0 0 20.25 12 2.25 2.25 0 0 0 18 14.25v3a2.25 2.25 0 0 1-2.25 2.25H15'),
            definition: line('M4.5 4.5V9a3 3 0 0 0 3 3h7.5M11.25 8.25 15 12l-3.75 3.75M19.5 6v12'),
            'type-definition': line('M3 6V4.5h10.5V6M8.25 4.5v12M6 16.5h4.5M13.5 18h7.5M18 15l3 3-3 3'),
            implementation: ring(4.5, 12, 2.25) + line('M9 12h6M12 9l3 3-3 3') + disc(19.5, 12, 2.25),
            references: block(3, 5.25, 4.5, 1.5) + block(12, 11.25, 4.5, 1.5) + block(6, 17.25, 4.5, 1.5) + line('M11.25 6H21M3 12h5.25M20.25 12H21M14.25 18h4.5'),
            'call-hierarchy': box(3, 3, 7.5, 4.5) + box(13.5, 9.75, 7.5, 4.5) + box(13.5, 16.5, 7.5, 4.5) + line('M6 7.5v11.25h7.5M6 12h7.5'),
            incoming: line('M13.5 4.5H18A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5h-4.5M3 12h11.25M10.5 8.25 14.25 12l-3.75 3.75'),
            outgoing: line('M10.5 4.5H6A1.5 1.5 0 0 0 4.5 6v12A1.5 1.5 0 0 0 6 19.5h4.5M9.75 12H21M17.25 8.25 21 12l-3.75 3.75'),

            // Workspaces and connection
            container: box(3, 6, 18, 12) + line('M7.5 9v6M12 9v6M16.5 9v6'),
            server: box(4.5, 4.5, 15, 6) + box(4.5, 13.5, 15, 6) + line('M7.5 7.5h1.5M7.5 16.5h1.5'),
            'server-connect': box(4.5, 4.5, 15, 6) + line('M10.5 19.5H6A1.5 1.5 0 0 1 4.5 18v-3A1.5 1.5 0 0 1 6 13.5h4.5M7.5 7.5h1.5M7.5 16.5h1.5' + PLUS),
            disconnect: line('M9 6.75l2.85-2.1a4.03 4.03 0 0 1 7.2 5.2L16.5 12M15 17.25l-2.85 2.1a4.03 4.03 0 0 1-7.2-5.2L7.5 12M4.5 4.5l15 15'),
            offline: line('M9.6 6.3a6 6 0 0 1 8.35 4.65 3.6 3.6 0 0 1 2.1 5.7M6.9 9.5l-.4.15A4.2 4.2 0 0 0 7.2 18h8.3M4.5 4.5l15 15'),
            trust: line(SHIELD + 'M8.5 12l2.5 2.5 4.5-5'),
            key: ring(7.875, 16.125, 4) + line('m10.75 13.25 9-9M16.5 7.5l3 3M13.5 10.5l1.75 1.75'),

            // Viewers
            'zoom-in': LENS + line('M10.5 7.875v5.25M7.875 10.5h5.25'),
            'zoom-out': LENS + line('M7.875 10.5h5.25'),
            'zoom-reset': LENS + line('M8.25 9.25h4.5M8.25 11.75h4.5'),
            fit: line('M3 7.5v-3h4.5M16.5 4.5H21v3M21 16.5v3h-4.5M7.5 19.5H3v-3') + box(7.5, 9, 9, 6, 1),
            'table-head': FRAME + tint('M3 9.75V6.75A2.25 2.25 0 0 1 5.25 4.5h13.5A2.25 2.25 0 0 1 21 6.75v3z') + line('M3 9.75h18M9 9.75v9.75'),
            sound: line('M9 17.75V6.25l10.5-2v11.5') + tint('M9 17.75a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 0 1 5.5 0z') + tint('M19.5 15.75a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 0 1 5.5 0z') + line('M9 9.75l10.5-2'),
            'fit-width': line('M3 4.5v15M21 4.5v15M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3'),
            'actual-size': FRAME + line('M7.5 9v6M16.5 9v6') + point(12, 10.5) + point(12, 13.5),
            transparency: FRAME + tint('M3.75 5.25H9v4.5H3.75zM15 5.25h5.25v4.5H15zM9 9.75h6v4.5H9zM3.75 14.25H9v4.5H3.75zM15 14.25h5.25v4.5H15z'),
            phone: box(7.5, 3, 9, 18, 2.25) + line('M11.25 18h1.5'),
            tablet: box(4.5, 3, 15, 18, 2.25) + line('M10.5 18h3'),
            desktop: box(3, 4.5, 18, 12, 2.25) + line('M12 16.5v3M8.25 19.5h7.5')
        });
    })();

    // Second names of the same function: names used by the desktop menus and by older parts of the studio.
    const CS_ICON_ALIASES = Object.freeze({
        folder: 'files', explorer: 'files', branch: 'git', network: 'git', bug: 'debug', gear: 'settings', aura: 'spark',
        x: 'close', play: 'run', undock: 'external', chat: 'ask', timeline: 'history', recent: 'clock', problems: 'warning',
        failed: 'error', passed: 'success', running: 'loading', hash: 'symbol-project', 'arrow-up': 'send',
        'arrow-left': 'back', 'arrow-right': 'forward', columns: 'split-right', 'check-square': 'todo', conversations: 'list',
        'tab-pin': 'pin', 'tab-list': 'tabs', 'tab-back': 'back', 'tab-forward': 'forward', delete: 'trash', keep: 'check',
        fullscreen: 'maximize', 'ai-message': 'ai-commit', connect: 'server-connect', local: 'container', notes: 'learnings'
    });

    const CS_ICON_FALLBACK = '<circle cx="12" cy="12" r="6"/><path d="M12 12v.3"/>';

    // Fits a drawing to whole pixels, the way fonts are hinted: every horizontal and vertical line moves to the middle of
    // a pixel, everything else moves along with its neighbours. Without it a 14 or 20 px icon shows sharp lines beside
    // lines that are smeared over two pixels.
    const fitIcon = (() => {
        const NUMBERS = { M: 2, L: 2, H: 1, V: 1, C: 6, A: 7, Z: 0 };
        const round = value => Math.round(value * 100) / 100;

        // Path data as absolute M, L, C, A and Z segments. The set uses no other commands than those in NUMBERS.
        function segments(data) {
            const tokens = data.match(/[a-z]|-?\d*\.?\d+/gi);
            const result = [];
            let command = '', x = 0, y = 0, startX = 0, startY = 0;
            for (let at = 0; at < tokens.length;) {
                if (/[a-z]/i.test(tokens[at])) command = tokens[at++];
                const kind = command.toUpperCase();
                const baseX = kind === command ? 0 : x, baseY = kind === command ? 0 : y;
                const values = tokens.slice(at, at += NUMBERS[kind]).map(Number);
                if (kind === 'Z') { x = startX; y = startY; result.push(['Z', x, y]); continue; }
                if (kind === 'H') { x = values[0] + baseX; result.push(['L', x, y]); continue; }
                if (kind === 'V') { y = values[0] + baseY; result.push(['L', x, y]); continue; }
                if (kind === 'C') for (let i = 0; i < 4; i += 2) { values[i] += baseX; values[i + 1] += baseY; }
                x = values[values.length - 2] + baseX;
                y = values[values.length - 1] + baseY;
                result.push([kind, ...values.slice(0, -2), x, y]);
                // Further pairs after a move are lines.
                if (kind === 'M') { startX = x; startY = y; command = command === 'M' ? 'L' : 'l'; }
            }
            return result;
        }

        // The positions of all straight lines on one axis, from the middle outwards: whole pixels that keep a gap where
        // the drawing has one.
        function scale(lines, px) {
            const middle = px % 2 ? px / 2 : px / 2 - 0.5;
            const factor = px / 24;
            const used = [...new Set(lines.map(round))].sort((a, b) => Math.abs(a - 12) - Math.abs(b - 12));
            const knots = [];
            for (const line of used) {
                const side = line < 12 ? -1 : 1;
                let offset = Math.round(Math.abs(line - 12) * factor);
                const inner = knots.filter(knot => (knot.line - 12) * side >= -1e-6 && knot.line !== line).pop();
                if (inner) {
                    const gap = Math.abs(line - inner.line);
                    offset = Math.max(offset, Math.abs(inner.offset) + (gap >= 2.9 ? 2 : gap >= 0.7 ? 1 : 0));
                }
                knots.push({ line, offset: side * offset });
            }
            knots.sort((a, b) => a.line - b.line);
            return value => {
                const above = knots.findIndex(knot => knot.line >= value);
                const next = knots[above], previous = knots[above < 0 ? knots.length - 1 : above - 1];
                if (!next && !previous) return middle + (value - 12) * factor;
                if (!next || !previous) return middle + (next || previous).offset + (value - (next || previous).line) * factor;
                return middle + previous.offset + (value - previous.line) / (next.line - previous.line) * (next.offset - previous.offset);
            };
        }

        // A solid dot gets a whole number of pixels as its width. A large one sits on a line, so its width is odd.
        function fitDot(x, y, radius, px) {
            const wanted = radius * 2 * px / 24;
            const width = radius > 1.6 ? Math.round((wanted - 1) / 2) * 2 + 1 : Math.max(1, Math.round(wanted));
            const place = value => Math.floor(value) + (width % 2 ? 0.5 : 1);
            return [place(x), place(y), width / 2 + 0.05];
        }

        return function fit(picture, px) {
            const linesX = [], linesY = [];
            const shapes = [...picture.matchAll(/<(path|circle|rect) ([^>]*?)\/>/g)].map(([, tag, attributes]) => {
                const shape = { tag, rest: '' };
                shape.rest = attributes.replace(/\b(d|cx|cy|r|x|y|width|height|rx)="([^"]*)"\s*/g, (_, name, value) => {
                    shape[name] = name === 'd' ? segments(value) : Number(value);
                    return '';
                }).trim();
                shape.solid = shape.rest.includes('stroke="none"');
                return shape;
            });
            for (const shape of shapes) {
                if (shape.tag === 'rect') {
                    linesX.push(shape.x, shape.x + shape.width);
                    linesY.push(shape.y, shape.y + shape.height);
                } else if (shape.tag === 'circle') {
                    if (shape.solid) { linesX.push(shape.cx); linesY.push(shape.cy); continue; }
                    linesX.push(shape.cx - shape.r, shape.cx + shape.r);
                    linesY.push(shape.cy - shape.r, shape.cy + shape.r);
                } else {
                    let x = 0, y = 0;
                    for (const segment of shape.d) {
                        const [toX, toY] = segment.slice(-2);
                        if (segment[0] === 'L' || segment[0] === 'Z') {
                            if (Math.abs(toX - x) < 0.02 && Math.abs(toY - y) >= 0.7) linesX.push(x);
                            if (Math.abs(toY - y) < 0.02 && Math.abs(toX - x) >= 0.7) linesY.push(y);
                        }
                        x = toX; y = toY;
                    }
                }
            }
            const X = scale(linesX, px), Y = scale(linesY, px);
            const markup = shapes.map(({ tag, rest, ...shape }) => {
                if (tag === 'rect') {
                    const x = X(shape.x), y = Y(shape.y);
                    return `<rect x="${round(x)}" y="${round(y)}" width="${round(X(shape.x + shape.width) - x)}" height="${round(Y(shape.y + shape.height) - y)}" rx="${round(shape.rx * px / 24)}" ${rest}/>`;
                }
                if (tag === 'circle') {
                    let place = [X(shape.cx), Y(shape.cy), 0];
                    if (shape.solid) {
                        place = fitDot(place[0], place[1], shape.r, px);
                        return `<circle cx="${round(place[0])}" cy="${round(place[1])}" r="${round(place[2])}" ${rest}/>`;
                    }
                    const left = X(shape.cx - shape.r), right = X(shape.cx + shape.r), top = Y(shape.cy - shape.r), bottom = Y(shape.cy + shape.r);
                    return `<ellipse cx="${round((left + right) / 2)}" cy="${round((top + bottom) / 2)}" rx="${round((right - left) / 2)}" ry="${round((bottom - top) / 2)}" ${rest}/>`;
                }
                const data = shape.d.map(([kind, ...values]) => {
                    if (kind === 'Z') return 'Z';
                    if (kind === 'A') return `A${round(values[0] * px / 24)} ${round(values[1] * px / 24)} ${values[2]} ${values[3]} ${values[4]} ${round(X(values[5]))} ${round(Y(values[6]))}`;
                    return kind + values.map((value, index) => round(index % 2 ? Y(value) : X(value))).join(' ');
                }).join('');
                return `<path d="${data}" ${rest}/>`;
            }).join('');
            // Slanted lines are smoothed and look paler than straight ones. Pictures made of them alone get a little more.
            return linesX.length || linesY.length ? markup : `<g stroke-width="${round(Math.max(1, px / 16) * 1.2)}">${markup}</g>`;
        };
    })();

    const iconCache = new Map();

    function csIcon(name, size) {
        const key = String(name == null ? '' : name);
        const target = Object.hasOwn(CS_ICON_ALIASES, key) ? CS_ICON_ALIASES[key] : key;
        const known = Object.hasOwn(CS_ICONS, target);
        const px = Math.round(Math.min(128, Math.max(8, Number(size) || 16)));
        const cacheKey = (known ? target : '') + '@' + px;
        const cached = iconCache.get(cacheKey);
        if (cached) return cached;
        const picture = known ? CS_ICONS[target] : CS_ICON_FALLBACK;
        // From 24 px on a line is wide enough to look sharp anywhere.
        const small = px < 24;
        const grid = small ? px : 24;
        const stroke = small ? Math.max(1, Math.round(px * 100 / 16) / 100) : 1.5;
        const markup = `<svg class="cs-icon" width="${px}" height="${px}" viewBox="0 0 ${grid} ${grid}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${small ? fitIcon(picture, px) : picture}</svg>`;
        iconCache.set(cacheKey, markup);
        return markup;
    }

    // File type badges: one to three letters or a small sign in the colour of the language, 16 x 16 px.
    // The letters are drawn, not typed. At this size a font is only a smear; these lines lie on whole pixels.

    // path, width between the outer lines: seven pixels high, corners rounded
    const BADGE_LETTERS = Object.freeze({
        A: ['M0 6V1.5Q0 0 1.5 0Q3 0 3 1.5V6M0 3.5H3', 3], B: ['M0 0V6H1.8Q3 6 3 4.5Q3 3 1.8 3H0M0 0H1.6Q2.7 0 2.7 1.5Q2.7 3 1.6 3', 3],
        C: ['M3 1.4Q3 0 1.6 0H1.4Q0 0 0 1.4V4.6Q0 6 1.4 6H1.6Q3 6 3 4.6', 3], D: ['M0 0V6H1.4Q3 6 3 4.4V1.6Q3 0 1.4 0Z', 3],
        E: ['M3 0H0V6H3M0 3H2.5', 3], F: ['M3 0H0V6M0 3H2.5', 3],
        G: ['M3 1.3Q3 0 1.6 0H1.4Q0 0 0 1.4V4.6Q0 6 1.4 6H1.6Q3 6 3 4.6V3.2H1.9', 3], H: ['M0 0V6M3 0V6M0 3H3', 3], I: ['M0 0V6', 0],
        J: ['M3 0V4.6Q3 6 1.6 6H1.4Q0 6 0 4.6', 3], K: ['M0 0V6M3 0L.5 3L3 6', 3], L: ['M0 0V6H3', 3], M: ['M0 6V0L2 3L4 0V6', 4],
        N: ['M0 6V0L3 6V0', 3], O: ['M1.4 0H1.6Q3 0 3 1.4V4.6Q3 6 1.6 6H1.4Q0 6 0 4.6V1.4Q0 0 1.4 0Z', 3],
        P: ['M0 6V0H1.6Q3 0 3 1.7Q3 3.4 1.6 3.4H0', 3], Q: ['M1.4 0H1.6Q3 0 3 1.4V4.6Q3 6 1.6 6H1.4Q0 6 0 4.6V1.4Q0 0 1.4 0ZM1.8 4.6L3.3 6.7', 3],
        R: ['M0 6V0H1.6Q3 0 3 1.6Q3 3.2 1.6 3.2H0M1.5 3.2L3 6', 3],
        S: ['M3 1.2Q3 0 1.7 0H1.3Q0 0 0 1.4Q0 2.6 1.3 2.9L1.7 3.1Q3 3.4 3 4.6Q3 6 1.7 6H1.3Q0 6 0 4.8', 3], T: ['M0 0H4M2 0V6', 4],
        U: ['M0 0V4.6Q0 6 1.4 6H1.6Q3 6 3 4.6V0', 3], V: ['M0 0L1.5 6L3 0', 3], W: ['M0 0V6L2 3L4 6V0', 4], X: ['M0 0L3 6M3 0L0 6', 3],
        Y: ['M0 0L2 3L4 0M2 3V6', 4], Z: ['M0 0H3L0 6H3', 3], a: ['M3 2.2V6M1.5 2.2Q3 2.2 3 4.1Q3 6 1.5 6Q0 6 0 4.1Q0 2.2 1.5 2.2Z', 3], 0: ['M1.4 0H1.6Q3 0 3 1.4V4.6Q3 6 1.6 6H1.4Q0 6 0 4.6V1.4Q0 0 1.4 0Z', 3],
        1: ['M0 1.2L1.5 0V6', 1.5], '#': ['M1.4 .5L.8 5.5M3.3 .5L2.7 5.5M0 2H4M0 4H4', 4], '+': ['M0 3H4M2 1V5', 4]
    });

    // Signs for files whose kind says more than letters.
    const BADGE_SIGNS = Object.freeze({
        hash: 'M6.3 3.5l-1.2 8M10.9 3.5l-1.2 8M3.5 5.5h10M2.5 9.5h10',
        braces: 'M6.5 3.5H6Q4.5 3.5 4.5 5V6Q4.5 7.5 2.9 7.5Q4.5 7.5 4.5 9V10Q4.5 11.5 6 11.5H6.5M9.5 3.5H10Q11.5 3.5 11.5 5V6Q11.5 7.5 13.1 7.5Q11.5 7.5 11.5 9V10Q11.5 11.5 10 11.5H9.5',
        tag: 'M5.5 4.5L2.5 7.5L5.5 10.5M10.5 4.5L13.5 7.5L10.5 10.5',
        closing: 'M4.5 5L2 7.5L4.5 10M11.5 5L14 7.5L11.5 10M9.3 3.5L6.7 11.5',
        brackets: 'M5.5 3.5H3.5V11.5H5.5M10.5 3.5H12.5V11.5H10.5M6.5 6.5H9.5M6.5 8.5H9.5',
        markdown: 'M2.5 10.5V4.5L5 7.5L7.5 4.5V10.5M11.5 4.5V10.3M9.5 8.5L11.5 10.5L13.5 8.5',
        picture: 'M3.5 3.5H12.5Q13.5 3.5 13.5 4.5V10.5Q13.5 11.5 12.5 11.5H3.5Q2.5 11.5 2.5 10.5V4.5Q2.5 3.5 3.5 3.5ZM2.7 10.8L5.8 7.7L8.2 10.1L9.9 8.4L13.2 11.3M10.5 5.8V6',
        ship: 'M2.5 8.5H13.5Q13 12.5 8.5 12.5H7Q3 12.5 2.5 8.5ZM4.5 8V6.5H10.5V8M7.5 6.5V4.5M7.5 8V6.5M9.5 6.5V4.5H5.5V6.5',
        lock: 'M4.5 7.5H11.5Q12.5 7.5 12.5 8.5V11.5Q12.5 12.5 11.5 12.5H4.5Q3.5 12.5 3.5 11.5V8.5Q3.5 7.5 4.5 7.5ZM5.5 7.5V5.5Q5.5 3 8 3Q10.5 3 10.5 5.5V7.5',
        git: 'M5.5 5.5V9.5M10.5 6.5Q10.5 8.5 5.5 9.3M5.5 2.7A1.4 1.4 0 1 0 5.5 5.5A1.4 1.4 0 1 0 5.5 2.7ZM5.5 9.5A1.4 1.4 0 1 0 5.5 12.3A1.4 1.4 0 1 0 5.5 9.5ZM10.5 3.7A1.4 1.4 0 1 0 10.5 6.5A1.4 1.4 0 1 0 10.5 3.7Z',
        law: 'M10.2 4.9Q9.8 3.3 8 3.3Q5.9 3.3 5.9 4.9Q5.9 6.1 8 6.7Q10.7 7.5 10.7 9M5.8 10.3Q6.2 12 8 12Q10.1 12 10.1 10.4Q10.1 9.2 8 8.5Q5.3 7.6 5.3 6.2',
        key: 'M2.5 7.5A2.5 2.5 0 1 0 7.5 7.5A2.5 2.5 0 1 0 2.5 7.5ZM7.5 7.5H13.5V9.5M10.5 7.5V9.5',
        sliders: 'M2.5 5.5H4.5M8.5 5.5H13.5M4.5 5.5A2 2 0 1 0 8.5 5.5A2 2 0 1 0 4.5 5.5ZM2.5 10.5H7.5M11.5 10.5H13.5M7.5 10.5A2 2 0 1 0 11.5 10.5A2 2 0 1 0 7.5 10.5Z',
        text: 'M3.5 4.5H12.5M3.5 7.5H12.5M3.5 10.5H8.5',
        sound: 'M5.5 10.5V4.5L11.5 3.5V9.5M2.9 10.5A1.3 1.3 0 1 0 5.5 10.5A1.3 1.3 0 1 0 2.9 10.5ZM8.9 9.5A1.3 1.3 0 1 0 11.5 9.5A1.3 1.3 0 1 0 8.9 9.5Z',
        film: 'M3.5 3.5H12.5Q13.5 3.5 13.5 4.5V10.5Q13.5 11.5 12.5 11.5H3.5Q2.5 11.5 2.5 10.5V4.5Q2.5 3.5 3.5 3.5ZM6.5 5.5V9.5L10 7.5Z',
        database: 'M3.5 4.5Q3.5 2.9 8 2.9Q12.5 2.9 12.5 4.5Q12.5 6.1 8 6.1Q3.5 6.1 3.5 4.5ZV10.9Q3.5 12.5 8 12.5Q12.5 12.5 12.5 10.9V4.5M3.5 7.7Q3.5 9.3 8 9.3Q12.5 9.3 12.5 7.7',
        cube: 'M8 2.5L12.5 5V10L8 12.5L3.5 10V5ZM3.7 5.2L8 7.5L12.3 5.2M8 7.5V12.3',
        change: 'M4.5 5.5H10.5M7.5 2.5V8.5M4.5 11.5H10.5',
        paper: 'M4.5 2.5H9L11.5 5V12.5H4.5ZM8.5 2.5V5.5H11.5'
    });

    // label or sign: tone, extensions. The tones are the --cs-badge-* colours of code-studio-overlays.css.
    const BADGE_TYPES = [
        ['GO', 'cyan', 'go'], ['TS', 'blue', 'ts mts cts'], ['TSX', 'blue', 'tsx'], ['JS', 'yellow', 'js mjs cjs'], ['JSX', 'yellow', 'jsx'],
        ['PY', 'yellow', 'py pyi pyw'], ['NB', 'orange', 'ipynb'], ['RS', 'orange', 'rs'], ['C', 'blue', 'c'], ['H', 'purple', 'h'],
        ['C++', 'blue', 'cpp cc cxx c++ ino'], ['H++', 'purple', 'hpp hh hxx'], ['C#', 'green', 'cs csx'], ['F#', 'blue', 'fs fsx'], ['VB', 'blue', 'vb'],
        ['JV', 'red', 'java'], ['KT', 'purple', 'kt kts'], ['SW', 'orange', 'swift'], ['SC', 'red', 'scala sc'], ['GR', 'teal', 'gradle groovy'],
        ['RB', 'red', 'rb erb gemspec'], ['PHP', 'purple', 'php phtml'], ['PL', 'blue', 'pl pm'], ['LUA', 'blue', 'lua'], ['R', 'blue', 'r rmd'],
        ['DT', 'cyan', 'dart'], ['ZIG', 'yellow', 'zig'], ['EX', 'purple', 'ex exs'], ['ER', 'red', 'erl hrl'], ['HS', 'purple', 'hs'], ['CLJ', 'green', 'clj cljs edn'],
        ['BAS', 'teal', 'bas wbas'], ['WA', 'purple', 'wasm'], ['WAT', 'purple', 'wat'], ['ASM', 'muted', 'asm s'], ['NIX', 'blue', 'nix'], ['TEX', 'teal', 'tex bib'],
        ['SH', 'green', 'sh bash zsh fish'], ['PS', 'blue', 'ps1 psm1 psd1'], ['BAT', 'muted', 'bat cmd'], ['SQL', 'pink', 'sql'],
        ['VUE', 'green', 'vue'], ['SV', 'orange', 'svelte'], ['AS', 'orange', 'astro'], ['GQL', 'pink', 'graphql gql'], ['PB', 'teal', 'proto'], ['TF', 'purple', 'tf tfvars hcl'],
        ['YML', 'red', 'yaml yml'], ['XML', 'orange', 'xml xsd xsl plist'], ['SVG', 'yellow', 'svg'], ['CSV', 'green', 'csv tsv'], ['LOG', 'muted', 'log'],
        ['PDF', 'red', 'pdf'], ['ZIP', 'muted', 'zip tar gz tgz bz2 xz zst 7z rar jar'], ['01', 'muted', 'bin exe dll so dylib o a class pyc'], ['MK', 'muted', 'mk mak'], ['CMK', 'blue', 'cmake'],
        ['braces', 'yellow', 'json jsonc json5 jsonl ndjson'], ['tag', 'orange', 'html htm xhtml'], ['hash', 'purple', 'css'], ['hash', 'pink', 'scss sass less'],
        ['brackets', 'orange', 'toml'], ['markdown', 'muted', 'md mdx markdown rst adoc'], ['sliders', 'muted', 'ini conf cfg properties'], ['text', 'muted', 'txt text'],
        ['picture', 'green', 'png jpg jpeg gif webp avif bmp ico tif tiff'], ['sound', 'pink', 'mp3 wav ogg flac m4a opus mid'], ['film', 'red', 'mp4 webm mov mkv avi'],
        ['database', 'pink', 'db sqlite sqlite3 parquet'], ['cube', 'teal', 'glb gltf obj stl step fbx'], ['change', 'green', 'patch diff'], ['lock', 'muted', 'lock'],
        ['key', 'yellow', 'env pem key crt cer pub asc'], ['Aa', 'muted', 'ttf otf woff woff2'], ['ship', 'blue', 'dockerfile containerfile']
    ];

    // File names that say more than their extension, and names without one. Lower case.
    const BADGE_NAMES = [
        ['GO', 'cyan', 'go.mod go.work'], ['lock', 'muted', 'go.sum go.work.sum package-lock.json npm-shrinkwrap.json pnpm-lock.yaml bun.lockb'],
        ['ship', 'blue', 'dockerfile containerfile .dockerignore docker-compose.yml docker-compose.yaml compose.yml compose.yaml'],
        ['MK', 'muted', 'makefile gnumakefile justfile'], ['CMK', 'blue', 'cmakelists.txt'], ['RB', 'red', 'gemfile rakefile'], ['PY', 'yellow', 'requirements.txt pipfile'],
        ['git', 'orange', '.gitignore .gitattributes .gitmodules .gitkeep .mailmap'], ['law', 'muted', 'license licence copying notice copyright unlicense'],
        ['key', 'yellow', '.env .netrc id_rsa id_ed25519'],
        ['sliders', 'muted', '.editorconfig .npmrc .nvmrc .prettierrc .prettierignore .eslintrc .eslintignore .babelrc .browserslistrc .htaccess .bashrc .zshrc .profile']
    ];

    const badgeByExtension = new Map(), badgeByName = new Map();
    for (const [table, index] of [[BADGE_TYPES, badgeByExtension], [BADGE_NAMES, badgeByName]]) {
        for (const [mark, tone, keys] of table) for (const key of keys.split(' ')) index.set(key, { mark, tone });
    }
    const BADGE_FALLBACK = Object.freeze({ mark: 'paper', tone: 'muted' });

    // { mark, tone } of a path. mark is a sign name or the letters.
    function fileBadgeType(path) {
        const name = String(path == null ? '' : path).replace(/[\\/]+$/, '').split(/[\\/]/).pop().toLowerCase();
        const exact = badgeByName.get(name);
        if (exact) return exact;
        const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
        // Dockerfile.dev, .env.local, LICENSE-MIT.txt
        const variant = /^(dockerfile|containerfile|makefile|\.env)\./.exec(name);
        if (variant) return badgeByName.get(variant[1]);
        if (/^(licen[sc]e|copying|notice)([-_.]|$)/.test(name) && /^(txt|md|rst|)$/.test(extension)) return badgeByName.get('license');
        return badgeByExtension.get(extension) || BADGE_FALLBACK;
    }

    function badgeLetters(text) {
        const letters = [...text].map(letter => BADGE_LETTERS[letter]);
        // One or two letters have room for a wider form.
        const stretch = letters.length < 3 ? 4 / 3 : 1;
        const widths = letters.map(([, width]) => (width === 3 ? width * stretch : width));
        const total = widths.reduce((sum, width) => sum + width, 0) + 2 * (letters.length - 1);
        let x = Math.floor((15 - total) / 2) + 0.5;
        return letters.map(([path], index) => {
            const factor = letters[index][1] === 3 ? stretch : 1;
            let horizontal = true, last = '';
            const placed = path.replace(/[A-Z]|\d*\.?\d+/g, token => {
                if (/[A-Z]/.test(token)) { last = token; horizontal = token !== 'V'; return token; }
                const value = horizontal ? Number(token) * factor + x : Number(token) + 4.5;
                if (last !== 'H' && last !== 'V') horizontal = !horizontal;
                return Math.round(value * 100) / 100 + ' ';
            });
            x += widths[index] + 2;
            return placed;
        }).join('');
    }

    const badgeCache = new Map();

    function fileBadge(path) {
        const { mark, tone } = fileBadgeType(path);
        const key = mark + '/' + tone;
        if (!badgeCache.has(key)) {
            const sign = Object.hasOwn(BADGE_SIGNS, mark);
            badgeCache.set(key, `<svg class="cs-badge" data-tone="${tone}" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="${sign ? 1.2 : 1.35}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${sign ? BADGE_SIGNS[mark] : badgeLetters(mark)}"/></svg>`);
        }
        return badgeCache.get(key);
    }
