/* Sandstorm configuration of the shared rail chrome (rail-interface.js). */
(() => {
    'use strict';
    // The mark: the sand ship in front of the sun, cut like a small brass medal.
    const mark = id => `<svg class="sand-mark" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <defs>
                <linearGradient id="${id}-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset="1" stop-color="#f39a3d"/></linearGradient>
                <linearGradient id="${id}-dune" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d8662a"/><stop offset="1" stop-color="#6d2417"/></linearGradient>
                <clipPath id="${id}-round"><circle cx="50" cy="50" r="44"/></clipPath>
            </defs>
            <circle cx="50" cy="50" r="46.5" fill="#4a1c22" stroke="#e9b765" stroke-width="3"/>
            <g clip-path="url(#${id}-round)">
                <circle cx="58" cy="42" r="24" fill="url(#${id}-sun)"/>
                <g class="sand-mark-ship">
                    <path d="M47 18c13 9 18 23 17 36-7-3-15-3-22 1 6-12 8-24 5-37z" fill="#c9331f"/>
                    <path d="M31 30c9 6 13 14 13 24-6-2-12-2-19 2 6-9 7-17 6-26z" fill="#f6a93b"/>
                    <path d="M69 33c7 6 10 13 13 23-6-3-11-3-17-1 4-7 5-14 4-22z" fill="#f6a93b"/>
                    <path d="M18 58c22 5 45 4 68-3-5 9-12 15-20 15H33c-8 0-13-4-15-12z" fill="#5a2a17" stroke="#2c1110" stroke-width="1.5"/>
                    <path d="M24 74h46c6 0 10-2 13-6" fill="none" stroke="#2c1110" stroke-width="3" stroke-linecap="round"/>
                </g>
                <path d="M0 78c18-9 34-7 50-1s34 5 50-4v30H0z" fill="url(#${id}-dune)"/>
                <path d="M0 78c18-9 34-7 50-1s34 5 50-4" fill="none" stroke="#ffc46b" stroke-width="1.8"/>
            </g>
        </svg>`;
    window.AuraGoRailInterface({
        theme: 'sandstorm',
        prefix: 'sand',
        textPrefix: 'chat.sand_',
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
