(function () {
    'use strict';

    // The skeleton of the app: header, workspace, timeline panel and the floating hosts. Each region's own markup comes from
    // the file that owns it, through P.regions.<name>.markup(s, label).
    const P = window.VideoStudioParts;
    const esc = (...args) => P.esc(...args);
    const icon = (...args) => P.icon(...args);
    const tr = (...args) => P.tr(...args);

    function layoutMarkup(s) {
        const viewId = esc(s, s.id);
        const label = (key, fallback) => esc(s, tr(s, key, fallback));
        const region = name => P.regions[name].markup(s, label);

        const key = name => tr(s, 'key' + name, name);
        const shortcuts = [
            [[key('Space')], 'shortcutPlay', 'Play / pause'], [['J', 'K', 'L'], 'shortcutShuttle', 'Shuttle back / stop / forward (K + J/L: one frame)'],
            [['←', '→'], 'shortcutFrame', 'One frame (Shift: one second)'], [[key('Home'), key('End')], 'shortcutEnds', 'Start / end'],
            [['↑', '↓'], 'shortcutEditPoint', 'Previous / next edit point'], [['I', 'O'], 'shortcutInOut', 'Set in / out point'],
            [[key('Shift'), 'I', 'O'], 'shortcutGoInOut', 'Go to in / out point'], [[key('Alt'), 'X'], 'shortcutClearInOut', 'Clear in and out points'],
            [['M'], 'shortcutMarker', 'Add marker (or open the one at the playhead)'], [[key('Shift'), 'M'], 'shortcutMarkerNext', 'Next marker'],
            [[key('Ctrl'), key('Shift'), 'M'], 'shortcutMarkerPrev', 'Previous marker'], [[key('Ctrl'), 'G'], 'shortcutGoTo', 'Go to timecode'],
            [['V', 'T', 'B'], 'shortcutTools', 'Selection, trim and blade tool'], [['S'], 'shortcutSplit', 'Split at the playhead'],
            [['Q', 'W'], 'shortcutTrimPlayhead', 'Ripple trim start / end to the playhead'], [[key('Del')], 'shortcutDelete', 'Delete the selected clip'],
            [[key('Shift'), key('Del')], 'shortcutRippleDelete', 'Ripple delete'], [[key('Ctrl'), 'C', 'X', 'V'], 'shortcutClipboard', 'Copy, cut, paste (Shift: insert)'],
            [[key('Ctrl'), key('Alt'), 'V'], 'shortcutPasteAttributes', 'Paste attributes'], [[key('Ctrl'), 'D'], 'shortcutDuplicate', 'Duplicate'],
            [[key('Ctrl'), 'A'], 'shortcutSelectAll', 'Select all clips'], [[key('Alt'), '←', '→'], 'shortcutNudge', 'Nudge clips (Shift: 10 frames)'],
            [['N'], 'shortcutSnap', 'Snapping on / off'], [[key('Shift'), 'Z'], 'shortcutFit', 'Fit the timeline'],
            [[key('Ctrl'), 'Z'], 'shortcutUndo', 'Undo (Shift: redo)'], [[key('Ctrl'), 'Y'], 'shortcutRedo', 'Redo'], [[key('Ctrl'), 'S'], 'shortcutSave', 'Save project'], [['+', '−'], 'shortcutZoom', 'Zoom the timeline'],
            [[key('Ctrl'), key('Wheel')], 'shortcutWheel', 'Zoom at the pointer'], [[key('Shift'), key('Wheel')], 'shortcutHScroll', 'Scroll the timeline sideways'],
            [[key('Shift'), 'F10'], 'shortcutMenu', 'Clip menu'],
            [[key('Alt'), 'K'], 'shortcutKeyframe', 'Add or remove keyframes of the animated values at the playhead'], [[key('Alt'), '↑', '↓'], 'shortcutKeyframeNav', 'Previous / next keyframe'], [[key('Del')], 'keyframeDelete', 'Delete the selected keyframes'],
            [[key('Alt'), '↑', '↓'], 'shortcutEffectMove', 'Move the focused effect up / down (Effects section)'],
            [[key('Ctrl'), 'L'], 'shortcutLink', 'Link / unlink the selected clips'], [[key('Shift'), 'E'], 'shortcutDisable', 'Disable / enable the selected clips'],
            [[',', '.'], 'shortcutSourceEdit', 'Source monitor: insert (,) / overwrite (.)']
        ];
        return `<div class="vs-app" tabindex="0">
<header class="vs-toolbar">
 <div class="vs-tb-group vs-tb-project"><div class="vs-menu-anchor"><button type="button" class="vs-project-button" data-action="project-menu" aria-haspopup="dialog" aria-expanded="false" title="${label('projects', 'Projects')}">${icon('project', 18)}<span class="vs-project-name" data-project-name>${label('noProject', 'No project')}</span>${icon('chevronDown', 14)}</button><div class="vs-popover vs-project-popover" data-project-popover role="dialog" aria-label="${label('projects', 'Projects')}" hidden></div></div><button type="button" class="vs-save-chip" data-action="save" data-save-state></button></div>
 ${window.VideoStudioPlan ? window.VideoStudioPlan.switchMarkup(s) : ''}
 <div class="vs-tb-group vs-tb-edit"><button type="button" class="vs-icon-button" data-action="undo" aria-label="${label('undo', 'Undo')}" title="${label('undo', 'Undo')} (${esc(s, key('Ctrl'))}+Z)" disabled>${icon('undo', 18)}</button><button type="button" class="vs-icon-button" data-action="redo" aria-label="${label('redo', 'Redo')}" title="${label('redo', 'Redo')} (${esc(s, key('Ctrl'))}+${esc(s, key('Shift'))}+Z)" disabled>${icon('redo', 18)}</button><label class="vs-format" title="${label('format', 'Format')}">${icon('film', 16)}<select data-canvas aria-label="${label('format', 'Format')}"></select></label></div>
 <div class="vs-tb-group vs-tb-actions"><div class="vs-menu-anchor"><button type="button" class="vs-jobs-button" data-action="jobs" aria-haspopup="dialog" aria-expanded="false" hidden><span class="vs-jobs-icon" data-jobs-icon></span><span data-jobs-label></span></button><div class="vs-popover vs-jobs-popover" data-jobs-popover role="dialog" aria-label="${label('backgroundJobs', 'Background jobs')}" hidden><h3>${label('backgroundJobs', 'Background jobs')}</h3><section class="vs-jobs" data-jobs></section></div></div><div class="vs-menu-anchor"><button type="button" class="vs-icon-button" data-action="shortcuts" aria-haspopup="dialog" aria-expanded="false" aria-label="${label('shortcuts', 'Keyboard shortcuts')}" title="${label('shortcuts', 'Keyboard shortcuts')}">${icon('keyboard', 18)}</button><div class="vs-popover vs-shortcuts-popover" data-shortcuts-popover role="dialog" aria-label="${label('shortcuts', 'Keyboard shortcuts')}" hidden><h3>${label('shortcuts', 'Keyboard shortcuts')}</h3><dl>${shortcuts.map(([keys, key, fallback]) => `<div><dt>${keys.map(k => `<kbd>${esc(s, k)}</kbd>`).join('')}</dt><dd>${label(key, fallback)}</dd></div>`).join('')}</dl></div></div>
 <div class="vs-panel-switches">
  <button type="button" class="vs-icon-button vs-library-toggle" data-action="toggle-library" aria-controls="vs-library-${viewId}" aria-expanded="true" aria-label="${label('library', 'Library')}" title="${label('library', 'Library')}">${icon('panelLeft', 18)}</button>
  <button type="button" class="vs-icon-button vs-inspector-toggle" data-action="toggle-inspector" aria-controls="vs-inspector-${viewId}" aria-expanded="false" aria-label="${label('inspector', 'Inspector')}" title="${label('inspector', 'Inspector')}">${icon('panelRight', 18)}</button>
 </div>
 <button type="button" class="vs-export-button vs-primary" data-action="export" title="${label('export', 'Export')}" aria-label="${label('export', 'Export')}">${icon('export', 17)}<span>${label('export', 'Export')}</span></button></div>
</header>
<div class="vs-disabled" data-disabled hidden></div>
<div class="vs-workspace">
 <aside class="vs-library" id="vs-library-${viewId}" aria-label="${label('library', 'Library')}">
  ${region('library')}
 </aside>
 <main class="vs-center">
  ${region('viewer')}
 ${region('source')}
 ${window.VideoStudioPlanBoard ? window.VideoStudioPlanBoard.shellMarkup(s) : ''}
 </main>
 <button type="button" class="vs-inspector-scrim" data-action="close-inspector" aria-label="${label('close', 'Close')}"></button>
 <aside class="vs-inspector" id="vs-inspector-${viewId}" aria-label="${label('inspector', 'Inspector')}">${region('inspector')}</aside>
</div>
<div class="vs-resize" data-resize role="separator" aria-controls="vs-timeline-${viewId}" aria-orientation="horizontal" tabindex="0" aria-label="${label('resizeTimeline', 'Resize timeline')}" title="${label('resizeTimeline', 'Resize timeline')} (↑ ↓) · ${label('quality_auto', 'Auto')} (↵)"><span></span></div>
<section class="vs-timeline-panel" id="vs-timeline-${viewId}" aria-label="${label('timeline', 'Timeline')}">${region('timeline')}</section>
<div class="vs-toast" data-notice role="status" aria-live="polite" hidden></div>
<div class="vs-drop-overlay" data-drop-overlay hidden><div>${icon('upload', 34)}<strong>${label('dropToImport', 'Drop to import')}</strong><small>${label('dropFormats', 'Video, audio, PNG, JPEG, WebP, GIF or LUT')}</small></div></div>
<div class="vs-modal-host" data-modal-host></div>
<div class="vs-conflict-host" data-conflict-host></div>
</div>`;
    }

    Object.assign(P, { layoutMarkup });
})();
