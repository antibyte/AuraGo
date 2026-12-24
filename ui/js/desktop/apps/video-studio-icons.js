(function () {
    'use strict';

    // Icons on a 20 px grid: 1.6 px strokes, round caps and joins, straight strokes on half pixels so that their core is one full pixel at 1x.
    // Marks of the transport and of the tools are filled. An icon drawn smaller than the grid keeps its stroke weight.
    const F = 'fill="currentColor" stroke="none"';
    const FS = 'fill="currentColor"';
    const PATHS = {
        /* workspaces */
        plan: '<rect x="3.5" y="3.5" width="13" height="7" rx="1.5"/><path d="M3.5 13.5h13M3.5 16.5h8"/>',
        wsEdit: '<rect x="3.5" y="4.5" width="8" height="4" rx="1"/><rect x="8.5" y="11.5" width="8" height="4" rx="1"/><path d="M14.5 6.5h2M3.5 13.5h2"/>',
        colour: '<circle cx="10" cy="7.4" r="3.9"/><circle cx="7.1" cy="12.4" r="3.9"/><circle cx="12.9" cy="12.4" r="3.9"/>',
        deliver: '<path d="M10 12.5v-9M6.5 7 10 3.5 13.5 7"/><path d="M3.5 11.5v3a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-3"/>',
        /* library */
        media: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75"/><path d="M6.5 4.5v11M13.5 4.5v11M2.5 10h4M13.5 10h4"/>',
        titles: '<path d="M4.5 6.5v-2h11v2M10 4.5v11M7.5 15.5h5"/>',
        stickers: '<path d="M16.5 11.5v-6a2 2 0 0 0-2-2h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h6z"/><path d="M11.5 16.5v-3a2 2 0 0 1 2-2h3"/>',
        effects: '<path d="m3.5 16.5 8.6-8.6"/><path d="M14.5 2.8v4.4M12.3 5h4.4M16.5 10.3v3M15 11.8h3M8 3v3M6.5 4.5h3"/>',
        transitions: '<path d="M3.5 5v10l6.5-5zM16.5 5v10L10 10z"/>',
        ai: '<path d="M8.5 4c.8 4 2 5.2 6 6-4 .8-5.2 2-6 6-.8-4-2-5.2-6-6 4-.8 5.2-2 6-6z"/><path d="M15.5 3v3M14 4.5h3"/>',
        search: '<circle cx="8.75" cy="8.75" r="5.25"/><path d="m12.7 12.7 3.8 3.8"/>',
        filter: '<path d="M3.5 5.5h13M6 10h8M8.5 14.5h3"/>',
        sort: '<path d="M6.5 4v12M3.7 13.2 6.5 16l2.8-2.8M13.5 16V4M10.7 6.8 13.5 4l2.8 2.8"/>',
        grid: '<rect x="3.5" y="3.5" width="5" height="5" rx="1.2"/><rect x="11.5" y="3.5" width="5" height="5" rx="1.2"/><rect x="3.5" y="11.5" width="5" height="5" rx="1.2"/><rect x="11.5" y="11.5" width="5" height="5" rx="1.2"/>',
        list: '<path d="M7.5 5.5h9M7.5 10h9M7.5 14.5h9"/><path d="M3.8 5.5h.01M3.8 10h.01M3.8 14.5h.01" stroke-width="2.2"/>',
        folder: '<path d="M2.5 6a1.5 1.5 0 0 1 1.5-1.5h3.4L9.3 6.5H16A1.5 1.5 0 0 1 17.5 8v6a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 14z"/>',
        folderNew: '<path d="M17.5 9.5V8A1.5 1.5 0 0 0 16 6.5H9.3L7.4 4.5H4A1.5 1.5 0 0 0 2.5 6v8A1.5 1.5 0 0 0 4 15.5h5.5"/><path d="M14.5 11.5v6M11.5 14.5h6"/>',
        import: '<path d="M10 3.5v9M6.5 9l3.5 3.5L13.5 9"/><path d="M3.5 11.5v3a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-3"/>',
        upload: '<path d="M10 12.5v-9M6.5 7 10 3.5 13.5 7"/><path d="M3.5 16.5h13"/>',
        download: '<path d="M10 3.5v9M6.5 9l3.5 3.5L13.5 9"/><path d="M3.5 16.5h13"/>',
        mic: '<rect x="7.5" y="2.5" width="5" height="9" rx="2.5"/><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5"/>',
        /* header */
        undo: '<path d="M7 11 3.5 7.5 7 4"/><path d="M3.5 7.5h8.8a4.25 4.25 0 0 1 0 8.5H8"/>',
        redo: '<path d="m13 11 3.5-3.5L13 4"/><path d="M16.5 7.5H7.7a4.25 4.25 0 0 0 0 8.5H12"/>',
        chevronDown: '<path d="m5.5 7.8 4.5 4.5 4.5-4.5"/>',
        chevronRight: '<path d="m7.8 5.5 4.5 4.5-4.5 4.5"/>',
        chevronLeft: '<path d="M12.2 5.5 7.7 10l4.5 4.5"/>',
        close: '<path d="m5.5 5.5 9 9M14.5 5.5l-9 9"/>',
        check: '<path d="m4.5 10.5 3.7 3.7 7.3-8"/>',
        more: '<path d="M4.7 10h.01M10 10h.01M15.3 10h.01" stroke-width="2.6"/>',
        plus: '<path d="M10 4v12M4 10h12"/>',
        minus: '<path d="M4 10h12"/>',
        info: '<circle cx="10" cy="10" r="6.75"/><path d="M10 9.5v4M10 6.7h.01"/>',
        keyboard: '<rect x="2.5" y="5.5" width="15" height="9" rx="1.75"/><path d="M5.7 8.5h.01M8.5 8.5h.01M11.4 8.5h.01M14.3 8.5h.01M7 11.5h6"/>',
        gear: '<circle cx="10" cy="10" r="2.4"/><path d="M10 2.8v2.4M10 14.8v2.4M2.8 10h2.4M14.8 10h2.4M4.9 4.9l1.7 1.7M13.4 13.4l1.7 1.7M15.1 4.9l-1.7 1.7M6.6 13.4l-1.7 1.7"/>',
        history: '<path d="M3.5 4.5v3.7h3.7"/><path d="M3.9 8.2A6.5 6.5 0 1 1 3.5 11"/><path d="M10 6.7V10l2.4 1.6"/>',
        /* viewer */
        view: '<path d="M2.2 10S5 4.8 10 4.8 17.8 10 17.8 10 15 15.2 10 15.2 2.2 10 2.2 10z"/><circle cx="10" cy="10" r="2.3"/>',
        fullscreen: '<path d="M3.5 7.5v-4h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4"/>',
        play: '<path d="M6.4 4.3v11.4c0 .75.8 1.2 1.45.8l9.1-5.7a.95.95 0 0 0 0-1.6l-9.1-5.7a.95.95 0 0 0-1.45.8z" ' + F + '/>',
        pause: '<rect x="5" y="4" width="3.6" height="12" rx="1" ' + F + '/><rect x="11.4" y="4" width="3.6" height="12" rx="1" ' + F + '/>',
        toStart: '<path d="M4.5 5v10"/><path d="M15.2 5.4v9.2L8.4 10z" ' + FS + ' stroke-width="1.2"/>',
        toEnd: '<path d="M15.5 5v10"/><path d="M4.8 5.4v9.2L11.6 10z" ' + FS + ' stroke-width="1.2"/>',
        frameBack: '<path d="M11.2 6.2v7.6L5.4 10z" ' + FS + ' stroke-width="1.2"/><path d="M14.5 6v8"/>',
        frameForward: '<path d="M8.8 6.2v7.6l5.8-3.8z" ' + FS + ' stroke-width="1.2"/><path d="M5.5 6v8"/>',
        markIn: '<path d="M10.5 3.5h-4v13h4"/><path d="M11 7.4v5.2l3.8-2.6z" ' + FS + ' stroke-width="1"/>',
        markOut: '<path d="M9.5 3.5h4v13h-4"/><path d="M9 7.4v5.2L5.2 10z" ' + FS + ' stroke-width="1"/>',
        loop: '<path d="M4.5 9V7.5a2.5 2.5 0 0 1 2.5-2.5h8.5M13 2.4 15.6 5 13 7.6"/><path d="M15.5 11v1.5A2.5 2.5 0 0 1 13 15H4.5M7 12.4 4.4 15 7 17.6"/>',
        marker: '<path d="M6 3.5h8v9l-4 4-4-4z"/>',
        markerFill: '<path d="M6 3.5h8v9l-4 4-4-4z" ' + FS + '/>',
        rangeRender: '<path d="M6.5 3.5h-3v13h3M13.5 3.5h3v13h-3"/><path d="M8.4 7.3v5.4l4-2.7z" ' + FS + ' stroke-width="1"/>',
        scopes: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75"/><path d="m5.2 12.7 2.6-4 2.4 2.6 2.2-4.2 2.3 3.6"/>',
        guides: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75"/><rect x="5.5" y="7.2" width="9" height="5.6" rx=".6" stroke-dasharray="1.8 2.2"/>',
        frameOut: '<rect x="2.5" y="5.5" width="15" height="10" rx="1.75"/><circle cx="10" cy="10.5" r="2.6"/><path d="M6 3.5h3"/>',
        /* tools */
        pointer: '<path d="M5.2 3.4v11.4l3.1-2.7 1.9 4.2 2-.9-1.9-4.1 4.1-.3z" stroke-width="1.5"/>',
        trim: '<path d="M10 3.5v13"/><path d="M6.4 7.2 3.6 10l2.8 2.8M13.6 7.2l2.8 2.8-2.8 2.8"/>',
        blade: '<path d="M4.4 4.5h11.2v2.2l.9.8v5l-.9.8v2.2H4.4v-2.2l-.9-.8v-5l.9-.8z" stroke-width="1.5"/><path d="M7 10h1.2M11.8 10H13"/><circle cx="10" cy="10" r=".7" stroke-width="1.2"/>',
        split: '<path d="M7 5.5H4.5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1H7M13 5.5h2.5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H13M10 3v14"/>',
        trash: '<path d="M3.5 5.5h13M8 5.3V3.5h4v1.8"/><path d="m5.3 5.7.7 9.2a1.75 1.75 0 0 0 1.75 1.6h4.5A1.75 1.75 0 0 0 14 14.9l.7-9.2"/>',
        duplicate: '<rect x="7.5" y="7.5" width="9" height="9" rx="1.75"/><path d="M12.5 5A1.5 1.5 0 0 0 11 3.5H5A1.5 1.5 0 0 0 3.5 5v6A1.5 1.5 0 0 0 5 12.5"/>',
        addTrack: '<path d="M3.5 5.5h13M3.5 10h5M3.5 14.5h5"/><path d="M14 9.5v7M10.5 13h7"/>',
        snap: '<path d="M4.5 3.5h3.2v5.8a2.3 2.3 0 0 0 4.6 0V3.5h3.2v5.8a5.5 5.5 0 0 1-11 0z"/><path d="M4.5 6.8h3.2M12.3 6.8h3.2"/>',
        magnetic: '<path d="M2.5 5v10M17.5 5v10"/><path d="M5 10h3.4M6.4 7.8 8.6 10l-2.2 2.2M15 10h-3.4M13.6 7.8 11.4 10l2.2 2.2"/>',
        link: '<path d="m8 12 4-4"/><path d="m9 6.1 1.5-1.5a3.4 3.4 0 0 1 4.8 4.8L13.9 11"/><path d="m11 13.9-1.5 1.5a3.4 3.4 0 0 1-4.8-4.8L6.1 9"/>',
        unlink: '<path d="m9 6.1 1.5-1.5a3.4 3.4 0 0 1 4.8 4.8L13.9 11"/><path d="m11 13.9-1.5 1.5a3.4 3.4 0 0 1-4.8-4.8L6.1 9"/><path d="M4 4l1.6 1.6M14.4 14.4 16 16"/>',
        fit: '<path d="M2.5 5v10M17.5 5v10M5.5 10h9M7.6 7.8 5.4 10l2.2 2.2M12.4 7.8l2.2 2.2-2.2 2.2"/>',
        /* tracks */
        video: '<rect x="2.5" y="5.5" width="10" height="9" rx="1.75"/><path d="m12.5 9 5-2.7v7.4l-5-2.7"/>',
        videoFill: '<rect x="2.5" y="5.5" width="10" height="9" rx="1.75" ' + FS + '/><path d="m14.5 8.4 3-1.6v6.4l-3-1.6z" ' + FS + '/>',
        wave: '<path d="M3.5 8.5v3M6.8 6v8M10 3.5v13M13.2 6.5v7M16.5 8.5v3"/>',
        waveFill: '<path d="M3.5 8.5v3M6.8 6v8M10 3.5v13M13.2 6.5v7M16.5 8.5v3" stroke-width="2.4"/>',
        overlay: '<rect x="2.5" y="3.5" width="10" height="8" rx="1.5"/><path d="M15 8.5h1a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 15v-1"/>',
        overlayFill: '<rect x="2.5" y="3.5" width="10" height="8" rx="1.5" ' + FS + '/><path d="M15 8.5h1a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 15v-1"/>',
        image: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75"/><circle cx="7" cy="8.5" r="1.3"/><path d="m5 15.3 5.6-5 5.6 5"/>',
        speaker: '<path d="M3 7.8v4.4h2.9l3.9 3.2V4.6L5.9 7.8z"/><path d="M12.6 7.4a3.7 3.7 0 0 1 0 5.2M14.9 5.1a6.9 6.9 0 0 1 0 9.8"/>',
        speakerOff: '<path d="M3 7.8v4.4h2.9l3.9 3.2V4.6L5.9 7.8z"/><path d="m13 8 4 4M17 8l-4 4"/>',
        solo: '<path d="M3.5 12.5V10a6.5 6.5 0 0 1 13 0v2.5"/><rect x="3.5" y="11.5" width="3" height="5" rx="1.2"/><rect x="13.5" y="11.5" width="3" height="5" rx="1.2"/>',
        lock: '<rect x="4.5" y="8.5" width="11" height="8" rx="1.75"/><path d="M7 8.3V6.5a3 3 0 0 1 6 0v1.8"/>',
        unlock: '<rect x="4.5" y="8.5" width="11" height="8" rx="1.75"/><path d="M7 8.3V6a3 3 0 0 1 5.7-1.3"/>',
        eyeOff: '<path d="M8.2 5a7 7 0 0 1 1.8-.2c5 0 7.8 5.2 7.8 5.2a13 13 0 0 1-2 2.7M5.4 6.2A12.5 12.5 0 0 0 2.2 10S5 15.2 10 15.2a7.7 7.7 0 0 0 3.9-1.05"/><path d="m3.5 3.5 13 13"/>',
        /* inspector */
        panelFull: '<rect x="2.5" y="3.5" width="15" height="13" rx="1.75"/><path d="M11.5 3.5v13"/>',
        panelHalf: '<rect x="2.5" y="3.5" width="15" height="13" rx="1.75"/><path d="M2.5 11.5h15M11.5 3.5v8"/>',
        power: '<path d="M10 3.2v6"/><path d="M6.2 5.7a5.9 5.9 0 1 0 7.6 0"/>',
        reset: '<path d="M4.2 3.8v3.9h3.9"/><path d="M4.5 7.6a6.2 6.2 0 1 1-.6 3.9"/>',
        crop: '<path d="M6.5 2.5v9a2 2 0 0 0 2 2h9"/><path d="M13.5 17.5v-9a2 2 0 0 0-2-2h-9"/>',
        fill: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75"/><path d="M8 10H5.5M12 10h2.5M7 8.3 5.3 10 7 11.7M13 8.3l1.7 1.7-1.7 1.7"/>',
        contain: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75"/><rect x="6.5" y="7.5" width="7" height="5" rx=".5" ' + FS + ' stroke="none"/>',
        cover: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75" ' + FS + '/>',
        flipH: '<path d="M10 3v14" stroke-dasharray="1.8 2.4"/><path d="M7.3 5.5v9H2.8zM12.7 5.5v9h4.5z"/>',
        flipV: '<path d="M3 10h14" stroke-dasharray="1.8 2.4"/><path d="M5.5 7.3h9V2.8zM5.5 12.7h9v4.5z"/>',
        maskNone: '<circle cx="10" cy="10" r="6.75"/><path d="m5.3 14.7 9.4-9.4"/>',
        maskRect: '<rect x="3.5" y="5.5" width="13" height="9" rx="1"/>',
        maskEllipse: '<ellipse cx="10" cy="10" rx="7" ry="5"/>',
        bold: '<path d="M6 4.5h4.6a2.6 2.6 0 0 1 0 5.3H6zM6 9.8h5.3a2.85 2.85 0 0 1 0 5.7H6z" stroke-width="2"/>',
        italic: '<path d="M8.5 4.5h6M5.5 15.5h6M11.7 4.5l-3.4 11"/>',
        alignLeft: '<path d="M3.5 5.5h13M3.5 10h8M3.5 14.5h11"/>',
        alignCenter: '<path d="M3.5 5.5h13M6 10h8M4.5 14.5h11"/>',
        alignRight: '<path d="M3.5 5.5h13M8.5 10h8M5.5 14.5h11"/>',
        reverse: '<path d="M9.8 5.6v8.8L3.6 10z" ' + FS + ' stroke-width="1.2"/><path d="M16.4 5.6v8.8L10.2 10z" ' + FS + ' stroke-width="1.2"/>',
        freeze: '<path d="M10 2.8v14.4M3.8 6.4l12.4 7.2M16.2 6.4 3.8 13.6"/><path d="M8.2 4 10 5.6 11.8 4M8.2 16l1.8-1.6 1.8 1.6" stroke-width="1.4"/>',
        detach: '<path d="M3.5 4.5h13v5h-13z"/><path d="M3.5 14.5h1.5M7 13v3M9.5 14v1M12 12.5v4M14.5 14.5h2"/>',
        speed: '<path d="M4.3 14.5a6.75 6.75 0 1 1 11.4 0"/><path d="m10 11.2 3.2-3.7"/><circle cx="10" cy="11.2" r=".8" ' + FS + '/>',
        label: '<path d="M3.5 4.5a1 1 0 0 1 1-1h5l7 7-6 6-7-7z"/><path d="M6.7 6.7h.01" stroke-width="2.2"/>',
        layers: '<path d="m10 3.5 7 3.7-7 3.7-7-3.7zM3.3 11 10 14.6 16.7 11"/>',
        grip: '<path d="M7.5 5.5h.01M12.5 5.5h.01M7.5 10h.01M12.5 10h.01M7.5 14.5h.01M12.5 14.5h.01" stroke-width="2.2"/>',
        mail: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75"/><path d="m3.5 6 6.5 5 6.5-5"/>',
        cursorIn: '<path d="M10 3.5v13M5.5 6.5 9 10l-3.5 3.5"/>',
        overwrite: '<rect x="3.5" y="11.5" width="13" height="4" rx="1"/><path d="M10 3v5.5M7.5 6.2 10 8.7l2.5-2.5"/>',
        insert: '<path d="M7 15.5H4.5a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1H7M13 15.5h2.5a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1H13M10 3v11M7.5 11.7 10 14.2l2.5-2.5"/>',
        splitView: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75"/><path d="M10 2.5v15"/><path d="M10 4.5h5.75a1.75 1.75 0 0 1 1.75 1.75v7.5a1.75 1.75 0 0 1-1.75 1.75H10z" ' + FS + ' stroke="none"/>',
        pipette: '<path d="m10.8 6.4-6.3 6.3-1 3.8 3.8-1 6.3-6.3"/><path d="m10 5.6 4.4 4.4M11.9 6.2l1.5-1.5a1.98 1.98 0 0 1 2.8 2.8L14.7 9z"/>',
        person: '<circle cx="10" cy="6.8" r="3.3"/><path d="M3.8 16.5a6.2 6.2 0 0 1 12.4 0"/>',
        music: '<path d="M7.5 14.3V5.2l8-1.7v9.3"/><circle cx="5.5" cy="14.3" r="2"/><circle cx="13.5" cy="12.8" r="2"/>',
        up: '<path d="M10 16V4.5M5.5 9 10 4.5 14.5 9"/>',
        down: '<path d="M10 4v11.5M5.5 11l4.5 4.5 4.5-4.5"/>',
        clock: '<circle cx="10" cy="10" r="6.75"/><path d="M10 6.2V10l2.6 1.7"/>',
        warn: '<path d="M10 3.5 17.2 16H2.8z"/><path d="M10 8v3.8M10 13.9h.01"/>',
        scene: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75"/><path d="M5.5 8h9M5.5 11.5h5"/>',
        /* drawn for the app on the same grid */
        edit: '<path d="m3.8 16.2.9-3.5 8.3-8.3a1.4 1.4 0 0 1 2 0l.6.6a1.4 1.4 0 0 1 0 2l-8.3 8.3z"/><path d="m11.7 5.7 2.6 2.6"/>',
        save: '<path d="M5 3.5h8.3l3.2 3.2V15a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V5A1.5 1.5 0 0 1 5 3.5z"/><path d="M6.5 3.5V7H12V3.5M6.5 16.5v-5h7v5"/>',
        project: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75"/><path d="M8.6 7.7v4.6l3.7-2.3z" ' + FS + ' stroke-width="1"/>',
        spinner: '<path d="M10 3.25A6.75 6.75 0 1 0 16.75 10"/>',
        stopwatch: '<circle cx="10" cy="11.2" r="5.7"/><path d="M10 8.3v2.9l1.9 1.4M8.3 2.7h3.4M10 2.7v2.6"/>',
        diamond: '<path d="M10 3.2 16.8 10 10 16.8 3.2 10z"/>',
        diamondFilled: '<path d="M10 3.2 16.8 10 10 16.8 3.2 10z" ' + FS + '/>',
        sliders: '<path d="M3.5 5.5h7M14.5 5.5h2M3.5 10h2M9.5 10h7M3.5 14.5h8M15.5 14.5h1"/><circle cx="12.5" cy="5.5" r="1.9"/><circle cx="7.5" cy="10" r="1.9"/><circle cx="13.5" cy="14.5" r="1.9"/>',
        ramp: '<path d="M3 15.5c6.5 0 5.5-10 12-10h1.5"/><path d="m14.3 3 2.5 2.5L14.3 8"/>',
        lut: '<path d="m10 3 6.2 3.5v7L10 17l-6.2-3.5v-7z"/><path d="M3.8 6.5 10 10l6.2-3.5M10 10v7"/>',
        wheel: '<circle cx="10" cy="10" r="6.75"/><circle cx="10" cy="10" r="1.9"/><path d="M10 3.4v2.2M10 14.4v2.2M3.4 10h2.2M14.4 10h2.2"/>',
        mask: '<rect x="2.5" y="4.5" width="15" height="11" rx="1.75"/><ellipse cx="10" cy="10" rx="4.2" ry="3"/>',
        key: '<circle cx="6.8" cy="13.2" r="3.3"/><path d="m9.2 10.8 7.3-7.3M12.8 7.2l2.4 2.4M15 5l1.8 1.8"/>',
        blend: '<circle cx="7.6" cy="10" r="4.6"/><circle cx="12.4" cy="10" r="4.6"/>',
        panelLeft: '<rect x="2.5" y="3.5" width="15" height="13" rx="1.75"/><path d="M8.5 3.5v13"/>'
    };

    // Names the modules used before the redraw; each one shows the drawing on the right.
    const ALIAS = {
        skipStart: 'toStart', skipEnd: 'toEnd', stepBack: 'frameBack', stepForward: 'frameForward', scissors: 'split', copy: 'duplicate', magnet: 'snap',
        ripple: 'magnetic', audio: 'wave', text: 'titles', sticker: 'stickers', sparkle: 'ai', export: 'deliver', alert: 'warn', film: 'media', eye: 'view',
        headphones: 'solo', flag: 'marker', transition: 'transitions', panelRight: 'panelFull'
    };
    Object.keys(ALIAS).forEach(name => { PATHS[name] = PATHS[ALIAS[name]]; });

    // Transition icons (2e, plan index §4.9): one 30×18 picture per registry transition, built from what the viewer sees
    // (index §4.2, measured). #4f5fd6 is the outgoing clip (A) and #c66f31 the incoming one (B). #000, #fff and the
    // greys are the colours a fade passes through, and #8b6784 (and the band mixes) are the soft edges. White strokes
    // give the measured direction: an edge line and an arrow for wipes, double chevrons for pushes, arrows for squeeze,
    // zoom and circles. Plain shapes only: no gradients, ids or references. An id without a picture (a newer server's
    // type) gets the plain A|B split.
    const TA = '#4f5fd6', TB = '#c66f31', MIX = '#8b6784';
    const box = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
    const poly = (points, fill) => `<polygon points="${points}" fill="${fill}"/>`;
    const disc = (cx, cy, r, fill) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
    const stroke = (d, color, width) => `<path d="${d}" fill="none" stroke="${color || '#fff'}" stroke-width="${width || 1.6}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const bands = list => { let x = 0; return list.map(([w, fill]) => { const out = box(x, 0, w, 18, fill); x += w; return out; }).join(''); };
    const edge = d => stroke(d, '#fff', 1), seam = d => stroke(d, '#000', 1);
    const TRANSITION_ICONS = {
        none: '<rect x=".5" y=".5" width="29" height="17" rx="2" fill="none" stroke="currentColor" stroke-dasharray="2 2"/>',
        dissolve: bands([[6, TA], [6, '#6d63ad'], [6, MIX], [6, '#a86b5a'], [6, TB]]),
        black: bands([[10, TA], [10, '#000'], [10, TB]]),
        fadewhite: bands([[10, TA], [10, '#fff'], [10, TB]]),
        fadegrays: bands([[7.5, TA], [7.5, '#818181'], [7.5, '#777777'], [7.5, TB]]),
        pixelize: box(0, 0, 15, 18, TA) + box(15, 0, 15, 18, TB) + box(9, 0, 6, 6, TB) + box(9, 12, 6, 6, TB) + box(15, 0, 6, 6, TA) + box(15, 12, 6, 6, TA),
        wipeleft: box(0, 0, 12, 18, TB) + box(12, 0, 18, 18, TA) + edge('M12 0v18') + stroke('M15 9h7M19.5 6.5 22 9l-2.5 2.5'),
        wiperight: box(0, 0, 18, 18, TA) + box(18, 0, 12, 18, TB) + edge('M18 0v18') + stroke('M15 9H8M10.5 6.5 8 9l2.5 2.5'),
        wipeup: box(0, 0, 30, 11, TA) + box(0, 11, 30, 7, TB) + edge('M0 11h30') + stroke('M15 9V3M12.5 5.5 15 3l2.5 2.5'),
        wipedown: box(0, 0, 30, 7, TB) + box(0, 7, 30, 11, TA) + edge('M0 7h30') + stroke('M15 9v6M12.5 12.5 15 15l2.5-2.5'),
        smoothleft: box(0, 0, 15, 18, TA) + box(15, 0, 4, 18, MIX) + box(19, 0, 11, 18, TB) + stroke('M13 9H6M8.5 6.5 6 9l2.5 2.5'),
        smoothright: box(0, 0, 11, 18, TB) + box(11, 0, 4, 18, MIX) + box(15, 0, 15, 18, TA) + stroke('M17 9h7M21.5 6.5 24 9l-2.5 2.5'),
        diagtl: box(0, 0, 30, 18, TA) + poly('30,3 30,18 10,18', MIX) + poly('30,9 30,18 18,18', TB) + stroke('M14 11 8 5M8 9V5h4'),
        diagbr: box(0, 0, 30, 18, TA) + poly('0,0 20,0 0,15', MIX) + poly('0,0 12,0 0,9', TB) + stroke('M16 7l6 6M22 9v4h-4'),
        radial: box(0, 0, 30, 18, TA) + `<path d="M15 9V-9A18 18 0 0 1 30.6 18Z" fill="${TB}"/>` + stroke('M15 3.5A5.5 5.5 0 0 1 20.5 9M18.5 7l2 2 2-2'),
        slideleft: box(0, 0, 17, 18, TA) + box(17, 0, 13, 18, TB) + seam('M17 0v18') + stroke('M11 5.5 7.5 9l3.5 3.5M15.5 5.5 12 9l3.5 3.5'),
        slideright: box(0, 0, 13, 18, TB) + box(13, 0, 17, 18, TA) + seam('M13 0v18') + stroke('M15 5.5l3.5 3.5L15 12.5M19.5 5.5 23 9l-3.5 3.5'),
        slideup: box(0, 0, 30, 10, TA) + box(0, 10, 30, 8, TB) + seam('M0 10h30') + stroke('M11.5 5 15 1.5 18.5 5M11.5 8.5 15 5l3.5 3.5'),
        slidedown: box(0, 0, 30, 8, TB) + box(0, 8, 30, 10, TA) + seam('M0 8h30') + stroke('M11.5 10 15 13.5 18.5 10M11.5 13.5 15 17l3.5-3.5'),
        squeezeh: box(0, 0, 30, 18, TB) + box(0, 6, 30, 6, TA) + stroke('M15 1v3.5M13 2.5 15 4.5l2-2M15 17v-3.5M13 15.5l2-2 2 2'),
        zoomin: box(0, 0, 30, 18, TA) + box(7, 4, 16, 10, MIX) + box(10, 6, 10, 6, TB) + stroke('M10 6.5 4.5 2.5M4.5 5.5v-3h3M20 11.5l5.5 4M25.5 12.5v3h-3'),
        circleopen: box(0, 0, 30, 18, TA) + disc(15, 9, 7, MIX) + disc(15, 9, 5, TB) + stroke('M23 9h4.5M25.5 7l2 2-2 2M7 9H2.5M4.5 7l-2 2 2 2'),
        circleclose: box(0, 0, 30, 18, TB) + disc(15, 9, 8, MIX) + disc(15, 9, 6.5, TA) + stroke('M28.5 9H24M26 7l-2 2 2 2M1.5 9H6M4 7l2 2-2 2'),
        circlecrop: box(0, 0, 30, 18, '#000') + disc(8.5, 9, 5.5, TA) + disc(21.5, 9, 5.5, TB),
        rectcrop: box(0, 0, 30, 18, '#000') + box(2.5, 4, 9, 10, TA) + box(18.5, 4, 9, 10, TB)
    };
    const TRANSITION_FALLBACK = box(0, 0, 15, 18, TA) + box(15, 0, 15, 18, TB);
    // The icon of one transition id ('none' included) as inline SVG, size px wide (default 30) and 0.6 of that high.
    function transition(id, size) {
        const px = Number(size) || 30, key = String(id == null ? '' : id);
        const body = Object.prototype.hasOwnProperty.call(TRANSITION_ICONS, key) ? TRANSITION_ICONS[key] : TRANSITION_FALLBACK;
        const frame = key === 'none' ? '' : '<rect x=".5" y=".5" width="29" height="17" fill="none" stroke="#000" stroke-opacity=".35"/>';
        return `<svg class="vs-tx-icon" width="${px}" height="${Math.round(px * 0.6)}" viewBox="0 0 30 18" aria-hidden="true" focusable="false">${body}${frame}</svg>`;
    }

    function svg(name, size, cls) {
        const px = Number(size) || 16, weight = px >= 20 ? 1.6 : Math.min(2.2, 1.5 * 20 / px);
        return `<svg class="${cls || 'vs-icon'}" width="${px}" height="${px}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="${weight.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PATHS[name] || PATHS.info}</svg>`;
    }

    // The keyframe mark: 'none' hollow (value not animated), 'animated' hollow with a core (no key at the playhead), 'key' solid.
    function diamond(state, size) {
        const px = Number(size) || 14;
        const outer = '<path d="M7 1.9 12.1 7 7 12.1 1.9 7z" stroke-width="1.3" stroke-linejoin="round"' + (state === 'key' ? ' fill="currentColor"' : ' fill="none"') + '/>';
        const core = state === 'animated' ? '<path d="M7 5.3 8.7 7 7 8.7 5.3 7z" fill="currentColor" stroke="none"/>' : '';
        return `<svg class="vs-kf-mark" width="${px}" height="${px}" viewBox="0 0 14 14" stroke="currentColor" aria-hidden="true" focusable="false">${outer}${core}</svg>`;
    }

    window.VideoStudioIcons = { svg, transition, diamond, names: Object.keys(PATHS) };
})();
