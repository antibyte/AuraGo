/* Lollipop configuration of the shared rail chrome (rail-interface.js). */
(() => {
    'use strict';
    // The swirl of the mark: five raspberry arms that bend from the middle to the rim, on cream.
    const CENTRE = [50, 40], RADIUS = 34, ARMS = 5, TWIST = 2.9;
    function point(radius, angle) {
        return (CENTRE[0] + radius * Math.cos(angle)).toFixed(2) + ' ' + (CENTRE[1] + radius * Math.sin(angle)).toFixed(2);
    }
    function arm(start) {
        const width = Math.PI / ARMS, steps = 14, parts = [];
        for (let i = 0; i <= steps; i++) parts.push(point(RADIUS * i / steps, start + TWIST * i / steps));
        parts.push('A' + RADIUS + ' ' + RADIUS + ' 0 0 1 ' + point(RADIUS, start + TWIST + width));
        for (let i = steps - 1; i >= 0; i--) parts.push(point(RADIUS * i / steps, start + width + TWIST * i / steps));
        return 'M' + parts.slice(0, steps + 1).join('L') + parts[steps + 1] + 'L' + parts.slice(steps + 2).join('L') + 'Z';
    }
    const swirl = Array.from({length: ARMS}, (_, i) => arm(i * 2 * Math.PI / ARMS)).join('');
    const mark = id => `<svg class="lollipop-mark" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <defs>
                <linearGradient id="${id}-candy" gradientUnits="userSpaceOnUse" x1="24" y1="12" x2="78" y2="72"><stop offset="0" stop-color="#f4699b"/><stop offset=".55" stop-color="#d6336c"/><stop offset="1" stop-color="#a81d55"/></linearGradient>
                <radialGradient id="${id}-shade" cx=".38" cy=".32" r=".72"><stop offset=".55" stop-color="#7a1240" stop-opacity="0"/><stop offset="1" stop-color="#7a1240" stop-opacity=".34"/></radialGradient>
                <clipPath id="${id}-stick"><rect x="45.5" y="68" width="9" height="30" rx="4.5"/></clipPath>
            </defs>
            <g clip-path="url(#${id}-stick)">
                <rect x="45.5" y="68" width="9" height="30" fill="#fff6ee"/>
                <path d="M42 79l16-7v5l-16 7zM42 89l16-7v5l-16 7zM42 99l16-7v5l-16 7z" fill="#e8578a"/>
                <rect x="51" y="68" width="3.5" height="30" fill="#7a1240" opacity=".14"/>
            </g>
            <circle cx="50" cy="40" r="34" fill="#fff3e8"/>
            <path class="lollipop-mark-swirl" d="${swirl}" fill="url(#${id}-candy)"/>
            <circle cx="50" cy="40" r="34" fill="url(#${id}-shade)"/>
            <circle cx="50" cy="40" r="34" fill="none" stroke="#b01f59" stroke-opacity=".55" stroke-width="1.6"/>
            <path d="M24 33C27 22 36 14 48 12.5" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round" opacity=".85"/>
            <circle cx="23" cy="43" r="2.6" fill="#fff" opacity=".8"/>
        </svg>`;
    window.AuraGoRailInterface({
        theme: 'lollipop',
        prefix: 'lollipop',
        textPrefix: 'chat.lollipop_',
        // The single-colour line sprite is shared with Galaxy.
        sprite: '/img/galaxy/control-symbols.svg?v=' + encodeURIComponent(window.BUILD_VERSION || 'galaxy-2'),
        mark,
        paths: {
            'theme-lollipop': 'M12 2.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM9 9a3 3 0 0 1 6 0 1.6 1.6 0 0 1-3.2 0M12 15.5V22'
        }
    });
})();
