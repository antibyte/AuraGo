/* Dark Sun configuration of the shared rail chrome (rail-interface.js). */
(() => {
    'use strict';
    // The mark: the eclipse inside the graduated ring of the armillary sphere.
    const ticks = Array.from({ length: 36 }, (_, i) => `<path d="M50 ${i % 3 ? 5.6 : 4.6}V${i % 3 ? 8.4 : 10.4}" transform="rotate(${i * 10} 50 50)"/>`).join('');
    const rays = [[8, 30], [52, 24], [97, 33], [141, 25], [188, 31], [236, 24], [279, 34], [322, 26]].map(([turn, long]) => `<path d="M46 ${50 - long}Q50 ${46 - long} 54 ${50 - long}L52.5 34h-5z" transform="rotate(${turn} 50 50)"/>`).join('');
    const mark = id => `<svg class="umbra-mark" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <defs>
                <radialGradient id="${id}-sky"><stop offset="0.35" stop-color="#5a2f3f"/><stop offset="1" stop-color="#150f22"/></radialGradient>
                <radialGradient id="${id}-glow"><stop offset="0.50" stop-color="#fff3e0"/><stop offset="0.60" stop-color="#ffbe7d" stop-opacity="0.85"/><stop offset="1" stop-color="#e0662c" stop-opacity="0"/></radialGradient>
                <linearGradient id="${id}-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffdcae"/><stop offset="0.45" stop-color="#c47a42"/><stop offset="1" stop-color="#6d3a22"/></linearGradient>
            </defs>
            <circle cx="50" cy="50" r="40" fill="url(#${id}-sky)"/>
            <g fill="#ffd9ae" opacity="0.5">${rays}</g>
            <circle cx="50" cy="50" r="34" fill="url(#${id}-glow)"/>
            <circle cx="50" cy="50" r="17.5" fill="#0c0710"/>
            <circle cx="62.6" cy="37.6" r="3.4" fill="#fff"/>
            <g class="umbra-mark-ring">
                <circle cx="50" cy="50" r="43" fill="none" stroke="url(#${id}-ring)" stroke-width="7.5"/>
                <g stroke="#3a1c10" stroke-width="1.5" stroke-linecap="round">${ticks}</g>
            </g>
            <circle cx="50" cy="50" r="47.4" fill="none" stroke="#2a150e" stroke-width="1.4"/>
        </svg>`;
    window.AuraGoRailInterface({
        theme: 'dark-sun',
        prefix: 'umbra',
        textPrefix: 'chat.umbra_',
        // The single-colour line sprite is shared with Galaxy; outlines it lacks follow below.
        sprite: '/img/galaxy/control-symbols.svg?v=' + encodeURIComponent(window.BUILD_VERSION || 'galaxy-2'),
        mark,
        robotAtFloor: true,
        paths: {
            'mood-brain': 'M12 5a3 3 0 0 0-5.8-1A3 3 0 0 0 4 9a3.5 3.5 0 0 0 0 6 3 3 0 0 0 2.6 4.6A3 3 0 0 0 12 19zM12 5a3 3 0 0 1 5.8-1A3 3 0 0 1 20 9a3.5 3.5 0 0 1 0 6 3 3 0 0 1-2.6 4.6A3 3 0 0 1 12 19z',
            'mood-cautious': 'M12 3 2.5 20h19zM12 10v4M12 17h.01',
            'mood-playful': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 14a4.5 4.5 0 0 0 8 0M9 9h.01M15 9h.01',
            'mood-focused': 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 12h.01',
            'credit-card': 'M3 6h18v12H3zM3 10h18M7 15h4',
            'theme-cyberwar': 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 2v5M12 17v5M2 12h5M17 12h5M12 12h.01',
            'theme-dark': 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
            'theme-light': 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19',
            'theme-retro-crt': 'M3 5h18v12H3zM8 21h8M12 17v4M7 9h6M7 13h9',
            'theme-8bit': 'M7 8h10a5 5 0 0 1 0 10c-2 0-2.5-2-4-2h-2c-1.5 0-2 2-4 2A5 5 0 0 1 7 8zM8 11v4M6 13h4M15.5 12h.01M17.5 14h.01',
            'theme-lollipop': 'M12 2.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM9 9a3 3 0 0 1 6 0 1.6 1.6 0 0 1-3.2 0M12 15.5V22',
            'theme-dark-sun': 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM12 2v1.5M12 20.5V22M2 12h1.5M20.5 12H22M14 7a5 5 0 0 1 0 10',
            'theme-ocean': 'M3 8c3-3 6 3 9 0s6-3 9 0M3 14c3-3 6 3 9 0s6-3 9 0M3 20c3-3 6 3 9 0s6-3 9 0',
            'theme-sandstorm': 'M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7',
            'theme-papyrus': 'M7 3h12v15a3 3 0 0 1-3 3H7zM7 21a3 3 0 0 1-3-3v-2h11M10 8h6M10 12h6',
            'theme-threedee': 'M12 2.5 20 7v10l-8 4.5L4 17V7zM4 7l8 4.5L20 7M12 11.5v10',
            'theme-galaxy': 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM6.8 11C4 12.6 2.4 14.4 3 15.6c.9 1.7 5.6 1 11-1.3s8.4-5.4 7.1-6.8c-.6-.6-2-.7-3.9-.2',
            'theme-black-matrix': 'M5 4v5M5 13v7M10 4v10M10 18v2M15 4v3M15 11v9M20 4v8M20 16v4'
        }
    });
})();
