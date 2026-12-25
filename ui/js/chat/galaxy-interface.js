/* Galaxy configuration of the shared rail chrome (rail-interface.js). */
(() => {
    'use strict';
    // The black hole mark: the disk's light lensed over the shadow, a thin photon ring and the
    // tilted disk passing in front.
    const mark = id => `<svg class="galaxy-mark" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <defs>
                <radialGradient id="${id}-halo"><stop offset=".36" stop-color="#ff9a48" stop-opacity=".55"/><stop offset=".62" stop-color="#ff8a3c" stop-opacity=".12"/><stop offset="1" stop-color="#ff8a3c" stop-opacity="0"/></radialGradient>
                <linearGradient id="${id}-disk" gradientUnits="userSpaceOnUse" x1="2" x2="98" y1="0" y2="0"><stop offset="0" stop-color="#ff7a2e" stop-opacity="0"/><stop offset=".2" stop-color="#ff9446"/><stop offset=".48" stop-color="#fff3dc"/><stop offset=".8" stop-color="#ffb46a"/><stop offset="1" stop-color="#ff7a2e" stop-opacity="0"/></linearGradient>
                <linearGradient id="${id}-lens" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffe2b8"/><stop offset=".55" stop-color="#ff9a48" stop-opacity=".75"/><stop offset="1" stop-color="#ff8a3c" stop-opacity=".12"/></linearGradient>
            </defs>
            <circle class="galaxy-mark-halo" cx="50" cy="50" r="44" fill="url(#${id}-halo)"/>
            <g transform="rotate(-9 50 50)">
                <path d="M2 50C20 40.5 80 40.5 98 50C80 45 20 45 2 50Z" fill="url(#${id}-disk)" opacity=".5"/>
                <path d="M23 50a27 28 0 0 1 54 0a27 23 0 0 0-54 0Z" fill="url(#${id}-lens)"/>
                <circle cx="50" cy="50" r="24.6" fill="none" stroke="url(#${id}-lens)" stroke-width="2.6"/>
                <circle cx="50" cy="50" r="22.6" fill="#010208"/>
                <circle cx="50" cy="50" r="22.6" fill="none" stroke="#ffe6c4" stroke-width="1"/>
                <path d="M2 50C20 63 80 63 98 50C80 56.5 20 56.5 2 50Z" fill="url(#${id}-disk)"/>
                <path class="galaxy-mark-orbit" d="M2 50C20 60 80 60 98 50" fill="none" stroke="#fff8ec" stroke-width="1.2" stroke-linecap="round" pathLength="100" stroke-dasharray="9 91" opacity=".8"/>
            </g>
        </svg>`;
    window.AuraGoRailInterface({
        theme: 'galaxy',
        prefix: 'galaxy',
        textPrefix: 'chat.galaxy_',
        sprite: '/img/galaxy/control-symbols.svg?v=' + encodeURIComponent(window.BUILD_VERSION || 'galaxy-2'),
        mark,
        paths: {
            'theme-galaxy': 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM6.8 11C4 12.6 2.4 14.4 3 15.6c.9 1.7 5.6 1 11-1.3s8.4-5.4 7.1-6.8c-.6-.6-2-.7-3.9-.2'
        }
    });
})();
