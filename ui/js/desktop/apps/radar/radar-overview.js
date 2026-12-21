/* radar-overview.js - side panel shown when no device is selected (network overview; placeholder until the Views package builds it) */
(function () {
    'use strict';

    const el = window.RadarUI.el;

    function render(container, app) {
        container.textContent = '';
        const empty = el('div', 'rdr-inspector-empty');
        const g = el('div', 'rdr-cat-glyph');
        g.innerHTML = window.RadarCore.categorySvg('unknown', 18);
        empty.appendChild(g);
        empty.appendChild(el('div', '', app.tr('select_device')));
        container.appendChild(empty);
    }

    window.RadarOverview = { render };
})();
