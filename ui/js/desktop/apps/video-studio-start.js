(function () {
    'use strict';

    // The start view: what the app shows while no project is open.
    const P = window.VideoStudioParts;
    const esc = (...args) => P.esc(...args);
    const icon = (...args) => P.icon(...args);
    const renderAssets = (...args) => P.renderAssets(...args);
    const tr = (...args) => P.tr(...args);

    function renderEmptyProject(s) {
        const start = s.q('[data-start]');
        if (start && !s.q('[data-no-project]')) start.insertAdjacentHTML('beforeend', `<div class="vs-empty-project" data-no-project><div class="vs-empty-art" aria-hidden="true"><span>${icon('film', 30)}</span><span>${icon('play', 30)}</span><span>${icon('audio', 22)}</span></div><p class="vs-eyebrow">${esc(s, tr(s, 'emptyEyebrow', 'A new canvas'))}</p><h2>${esc(s, tr(s, 'emptyTitle', 'Make room for a story'))}</h2><p>${esc(s, tr(s, 'emptyCopy', 'Create a project to bring clips, sound and titles together.'))}</p><button type="button" class="vs-primary" data-action="new-project" ${s.readonly ? 'disabled' : ''}>${icon('plus', 16)}<span>${esc(s, tr(s, 'newProject', 'New project'))}</span></button></div>`);
        const timeline = s.q('[data-timeline]'); if (timeline) timeline.replaceChildren();
        s.app.classList.add('vs-without-project');
        if (P.drawPoster) P.drawPoster(s, s.q('[data-project-poster]'), '', null);
        s.app.querySelectorAll('[data-action="upload"],[data-action="browse"],[data-action="add-title"],[data-action="open-voiceover"],[data-sticker]').forEach(control => { control.disabled = true; });
        renderAssets(s);
        P.renderEffectsLibrary(s);
    }

    // The start page has no markup of its own yet: renderEmptyProject puts the card into [data-start].
    (P.regions = P.regions || {}).start = { ws: 'start' };
    Object.assign(P, { renderEmptyProject });
})();
