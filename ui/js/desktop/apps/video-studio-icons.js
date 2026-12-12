(function () {
    'use strict';

    // Stroke icons drawn on a 24 px grid; they inherit currentColor so both Desktop themes tint them.
    const PATHS = {
        panelLeft: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 4v16"/><path d="M4 5h5v14H4z" fill="currentColor" fill-opacity=".42" stroke="none"/>',
        panelRight: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/><path d="M15 5h5v14h-5z" fill="currentColor" fill-opacity=".42" stroke="none"/>',
        play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
        pause: '<rect x="6.5" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/><rect x="13.5" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/>',
        skipStart: '<path d="M6 5v14"/><path d="M18 5 9 12l9 7z"/>',
        skipEnd: '<path d="M18 5v14"/><path d="M6 5l9 7-9 7z"/>',
        stepBack: '<path d="M15 6l-6 6 6 6"/>',
        stepForward: '<path d="M9 6l6 6-6 6"/>',
        undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
        redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
        save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>',
        upload: '<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
        folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
        search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        minus: '<path d="M5 12h14"/>',
        scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>',
        copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
        trash: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/>',
        magnet: '<path d="M6 3v8a6 6 0 0 0 12 0V3"/><path d="M6 3h4v8a2 2 0 0 0 4 0V3h4"/><path d="M6 7h4M14 7h4"/>',
        pointer: '<path d="M6 3.5 18.5 12l-5.6 1.2L10 19z"/>',
        trim: '<path d="M10 4H6v16h4"/><path d="M14 4h4v16h-4"/>',
        blade: '<path d="M12 3v18" stroke-dasharray="2.5 2.5"/><path d="M7.5 4h9L12 10z"/>',
        ripple: '<path d="M4 5v14"/><path d="M20 12H8"/><path d="m11.5 8.5-3.5 3.5 3.5 3.5"/>',
        fit: '<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/><path d="M8 12h8M8 12l2-2M8 12l2 2M16 12l-2-2M16 12l-2 2"/>',
        speaker: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
        speakerOff: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 5 6M22 9l-5 6"/>',
        eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
        eyeOff: '<path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M3 3l18 18"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
        lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
        unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.7-1.5"/>',
        video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/>',
        audio: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
        image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
        text: '<path d="M5 6V4h14v2"/><path d="M12 4v16"/><path d="M9 20h6"/>',
        sticker: '<path d="M15.5 3H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h7l8-8V6a3 3 0 0 0-3-3z"/><path d="M13 21v-5a3 3 0 0 1 3-3h5"/><path d="M8.5 9.5h.01M14.5 9.5h.01"/>',
        sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
        download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
        export: '<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><rect x="3" y="13" width="18" height="8" rx="2"/>',
        check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
        alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
        close: '<path d="M6 6l12 12M18 6 6 18"/>',
        chevronDown: '<path d="m6 9 6 6 6-6"/>',
        chevronLeft: '<path d="m15 6-6 6 6 6"/>',
        chevronRight: '<path d="m9 6 6 6-6 6"/>',
        stopwatch: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2"/><path d="M10 2.5h4"/><path d="M12 2.5V6"/>',
        diamond: '<path d="M12 4 20 12 12 20 4 12z"/>',
        diamondFilled: '<path d="M12 4 20 12 12 20 4 12z" fill="currentColor"/>',
        keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
        fullscreen: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
        sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
        film: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>',
        spinner: '<path d="M12 3a9 9 0 1 0 9 9" />',
        grip: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="2.6"/>',
        info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
        alignLeft: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
        alignCenter: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
        alignRight: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
        edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
        layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        transition: '<rect x="3" y="6" width="9" height="12" rx="1.5"/><rect x="12" y="6" width="9" height="12" rx="1.5" stroke-dasharray="2 2"/>',
        project: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
        link: '<path d="M10 13.5 14 9.5"/><path d="M8.5 15.5 6.7 17.3a3.2 3.2 0 0 1-4.5-4.5l2.6-2.6a3.2 3.2 0 0 1 4.5 0"/><path d="M15.5 8.5l1.8-1.8a3.2 3.2 0 0 1 4.5 4.5l-2.6 2.6a3.2 3.2 0 0 1-4.5 0"/>',
        unlink: '<path d="M10 13.5 14 9.5"/><path d="M8.5 15.5 6.7 17.3a3.2 3.2 0 0 1-4.5-4.5l2.6-2.6a3.2 3.2 0 0 1 4.5 0"/><path d="M15.5 8.5l1.8-1.8a3.2 3.2 0 0 1 4.5 4.5l-2.6 2.6a3.2 3.2 0 0 1-4.5 0"/><path d="M3 3l18 18"/>',
        speed: '<path d="M5 17a8 8 0 1 1 14 0"/><path d="m12 13 4-4"/>',
        ramp: '<path d="M3 19c7 0 7-12 14-12h4"/><path d="M3 15h3"/><path d="m18 4 3 3-3 3"/>',
        effects: '<path d="M4 20 14.5 9.5"/><path d="m13 8 3 3"/><path d="M18 3v3M16.5 4.5h3M20 9v2M19 10h2M10 3v2M9 4h2"/>',
        crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
        flipH: '<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 7 4 17h5z"/><path d="m15 7 5 10h-5z"/>',
        flipV: '<path d="M3 12h18" stroke-dasharray="2 2"/><path d="M7 9 17 4v5z"/><path d="M7 15 17 20v-5z"/>',
        lut: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5"/><path d="M12 12v9"/>',
        reset: '<path d="M4 4v6h6"/><path d="M5.5 15a7 7 0 1 0 1.6-7.3L4 10"/>',
        wheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
        mask: '<rect x="3" y="4" width="18" height="16" rx="2"/><ellipse cx="12" cy="12" rx="5.5" ry="4.5"/>',
        key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9"/><path d="m16 7 3 3"/><path d="m19 4 2 2"/>',
        blend: '<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>',
        reverse: '<path d="M4 7h11"/><path d="m11 4 4 3-4 3"/><path d="M20 17H9"/><path d="m13 14-4 3 4 3"/>',
        freeze: '<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M8 20h8"/><path d="M12 16v4"/>',
        label: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
        flag: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
        loop: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
        headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="15" width="4" height="6" rx="1.5"/><rect x="17" y="15" width="4" height="6" rx="1.5"/>',
        more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
        grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>',
        list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
        scopes: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m6 16 3.5-5 3 3.5L16 8l2.5 3"/>'
    };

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
        const px = Number(size) || 16;
        return `<svg class="${cls || 'vs-icon'}" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PATHS[name] || PATHS.info}</svg>`;
    }

    window.VideoStudioIcons = { svg, transition, names: Object.keys(PATHS) };
})();
