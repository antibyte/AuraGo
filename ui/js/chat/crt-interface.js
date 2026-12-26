/* Retro CRT ("Röhrenterminal") configuration of the shared rail chrome (rail-interface.js). */
(() => {
    'use strict';
    // The mark: the outline of a picture tube with one sine trace and the bright point of the beam.
    // The trace is drawn once while the pointer rests on the mark; nothing moves otherwise.
    const trace = 'M22 52c6-20 14-20 20 0s14 20 20 0 9-15 14-9';
    const mark = () => `<svg class="crt-mark" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                <path class="crt-mark-tube" stroke-width="3.6" d="M25 13c16-4 34-4 50 0 9 2 13 7 14 16 2 14 2 28 0 42-1 9-5 14-14 16-16 4-34 4-50 0-9-2-13-7-14-16-2-14-2-28 0-42 1-9 5-14 14-16z"/>
                <path class="crt-mark-graticule" stroke-width="1.2" stroke-opacity=".32" d="M20 50h60M50 22v56"/>
                <path class="crt-mark-trace" stroke-width="4" pathLength="100" d="${trace}"/>
            </g>
            <circle class="crt-mark-beam" cx="76" cy="43" r="4.6" fill="var(--crt-bright, #d8ffe0)"/>
        </svg>`;
    window.AuraGoRailInterface({
        theme: 'retro-crt',
        prefix: 'crt',
        textPrefix: 'chat.crt_',
        // The single-colour line sprite is shared with Galaxy.
        sprite: '/img/galaxy/control-symbols.svg?v=' + encodeURIComponent(window.BUILD_VERSION || 'galaxy-2'),
        mark,
        robotAtFloor: true,
        // Outlines for the icons the shared sprite lacks, so that no multicolour icon is left.
        paths: {
            send: 'M4 12h15M13 5.5 19.5 12 13 18.5',
            settings: 'M9.8 3h4.4l.5 2.6 1.6.9 2.5-.9 2.2 3.8-2 1.700v1.8l2 1.700-2.200 3.8-2.500-.9-1.600.9-.5 2.600H9.800l-.5-2.600-1.600-.9-2.500.9L3 14.600l2-1.700v-1.8L3 9.400l2.200-3.8 2.500.9 1.600-.9zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
            web: 'M12 3 21 8l-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5',
            'mood-brain': 'M12 5a3 3 0 0 0-5.8-1A3 3 0 0 0 4 9a3.5 3.5 0 0 0 0 6 3 3 0 0 0 2.6 4.6A3 3 0 0 0 12 19zM12 5a3 3 0 0 1 5.8-1A3 3 0 0 1 20 9a3.5 3.5 0 0 1 0 6 3 3 0 0 1-2.6 4.6A3 3 0 0 1 12 19z',
            'mood-cautious': 'M12 3 2.5 20h19zM12 10v4M12 17h.01',
            'mood-playful': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 14a4.5 4.5 0 0 0 8 0M9 9h.01M15 9h.01',
            'mood-focused': 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 2v5M12 17v5M2 12h5M17 12h5M12 12h.01',
            'credit-card': 'M3 6h18v12H3zM3 10h18M7 15h4',
            'theme-retro-crt': 'M3 5h18v12H3zM8 21h8M12 17v4M7 11l2-3 3 6 2-3h3',
            'theme-cyberwar': 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 2v5M12 17v5M2 12h5M17 12h5M12 12h.01',
            'theme-dark': 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
            'theme-light': 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19',
            'theme-8bit': 'M7 8h10a5 5 0 0 1 0 10c-2 0-2.5-2-4-2h-2c-1.500 0-2 2-4 2A5 5 0 0 1 7 8zM8 11v4M6 13h4M15.5 12h.01M17.5 14h.01',
            'theme-lollipop': 'M12 2.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM9 9a3 3 0 0 1 6 0 1.6 1.6 0 0 1-3.2 0M12 15.5V22',
            'theme-dark-sun': 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM12 2v1.5M12 20.5V22M2 12h1.5M20.5 12H22M14 7a5 5 0 0 1 0 10',
            'theme-ocean': 'M3 8c3-3 6 3 9 0s6-3 9 0M3 14c3-3 6 3 9 0s6-3 9 0M3 20c3-3 6 3 9 0s6-3 9 0',
            'theme-sandstorm': 'M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7',
            'theme-papyrus': 'M7 3h12v15a3 3 0 0 1-3 3H7zM7 21a3 3 0 0 1-3-3v-2h11M10 8h6M10 12h6',
            'theme-threedee': 'M12 2.500 20 7v10l-8 4.500L4 17V7zM4 7l8 4.500L20 7M12 11.500v10',
            'theme-galaxy': 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM6.8 11C4 12.6 2.4 14.4 3 15.6c.9 1.7 5.6 1 11-1.3s8.4-5.4 7.1-6.8c-.6-.6-2-.7-3.9-.2',
            'theme-black-matrix': 'M5 4v5M5 13v7M10 4v10M10 18v2M15 4v3M15 11v9M20 4v8M20 16v4'
        }
    });
})();
