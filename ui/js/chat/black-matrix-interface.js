/* Black Matrix configuration of the shared rail chrome (rail-interface.js). */
(() => {
    'use strict';
    // The mark: a lit window in the rain of signs.
    const rain = [[14, 18, 30], [26, 8, 22], [38, 20, 12], [62, 12, 18], [74, 24, 34], [86, 14, 26]].map(([x, y, long], i) => `<path d="M${x} ${y}v${long}" opacity="${0.45 + 0.1 * (i % 3)}"/><path d="M${x} ${y + long + 7}v5" opacity="1"/>`).join('');
    const mark = id => `<svg class="matrix-mark" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <defs>
                <linearGradient id="${id}-night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d2a21"/><stop offset="1" stop-color="#050d0a"/></linearGradient>
                <radialGradient id="${id}-lamp" cx="0.5" cy="0.62" r="0.75"><stop offset="0" stop-color="#fff0c8"/><stop offset="0.5" stop-color="#ffc46b"/><stop offset="1" stop-color="#d9782c"/></radialGradient>
                <clipPath id="${id}-cut"><rect x="5" y="5" width="90" height="90" rx="22"/></clipPath>
            </defs>
            <rect x="5" y="5" width="90" height="90" rx="22" fill="url(#${id}-night)"/>
            <g clip-path="url(#${id}-cut)">
                <g class="matrix-mark-rain" stroke="#5df0a4" stroke-width="3.6" stroke-linecap="round" fill="none">${rain}</g>
                <path d="M22 95V56l28-22 28 22v39z" fill="#0a1813" stroke="#2f7a5b" stroke-width="2.4" stroke-linejoin="round"/>
                <path d="M38 78V62a12 12 0 0 1 24 0v16z" fill="url(#${id}-lamp)"/>
                <path d="M50 50v28M38 65h24" stroke="#3a1d0a" stroke-width="2.6"/>
                <path d="M34 80h32" stroke="#ffcf85" stroke-width="3" stroke-linecap="round"/>
            </g>
            <rect x="5" y="5" width="90" height="90" rx="22" fill="none" stroke="#6fe0ab" stroke-opacity="0.7" stroke-width="2.4"/>
        </svg>`;
    window.AuraGoRailInterface({
        theme: 'black-matrix',
        prefix: 'matrix',
        textPrefix: 'chat.matrix_',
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
