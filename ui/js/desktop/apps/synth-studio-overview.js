(function () {
    'use strict';
    // The Arrange view's own chrome around the editor: the tool row (track count, snap, zoom, quick sound) and, later,
    // the song overview. Stub of package F; package A owns it.
    function create(app) {
        const { find, tr, esc, icon, signal } = app;
        const tools = document.createElement('div');
        tools.className = 'ss-arrange-tools';
        tools.innerHTML = '<span class="ss-eng">' + esc(tr('arrangement')) + '</span><span class="ss-arrange-count ss-val" data-arrange-count></span>' +
            '<label><span>' + esc(tr('snap')) + '</span><select class="ss-field" data-snap><option value="480">1/4</option><option value="240">1/8</option><option value="120" selected>1/16</option><option value="60">1/32</option></select></label>' +
            '<label><span>' + esc(tr('zoom')) + '</span><input type="range" data-zoom data-ss-plain min="20" max="100" value="40" aria-label="' + esc(tr('zoom')) + '"></label>' +
            '<button type="button" class="ss-key is-small ss-quick-strip-toggle" data-action="quickStrip" aria-pressed="false">' + icon('sound', 14) + '<span>' + esc(tr('quick_strip')) + '</span></button>';
        const main = find('.ss-main');
        main.prepend(tools);
        tools.addEventListener('change', e => { if (e.target.hasAttribute('data-snap')) app.setSnap(Number(e.target.value)); }, { signal });
        tools.addEventListener('input', e => { if (e.target.hasAttribute('data-zoom')) app.setZoom(Number(e.target.value)); }, { signal });
        return {
            render() {
                tools.querySelector('[data-arrange-count]').textContent = app.project().tracks.length + ' ' + tr('tracks');
            },
            dispose() { tools.remove(); }
        };
    }
    window.SynthStudioOverview = { create };
})();
