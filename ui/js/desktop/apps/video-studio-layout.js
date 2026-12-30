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
        const slot = name => P.slot(s, name);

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
        const button = (action, name, size, key, fallback, more) => `<button type="button" class="vs-icon-button" data-action="${action}" aria-label="${label(key, fallback)}" ${more || ''}>${icon(name, size)}</button>`;
        const keys = (...names) => `(${names.map(name => esc(s, name.length > 1 ? key(name) : name)).join('+')})`;
        const undo = label('undo', 'Undo'), redo = label('redo', 'Redo'), exports = label('export', 'Export'), search = label('cmdSearch', 'Search commands');
        const splitter = (name, words, fallback, edge) => `<div class="vs-split is-vertical" data-split="${name}" data-ws="edit" role="separator" tabindex="0" aria-orientation="vertical" aria-controls="vs-${name}-${viewId}" aria-label="${label(words, fallback)}">${edge}</div>`;
        // Until the phone region brings its bar with sheets: the library, the inspector and the command search.
        const tool = (attrs, name, text) => `<button type="button" ${attrs}>${icon(name, 22)}<span>${text}</span></button>`;
        const phoneBar = tool(`data-action="toggle-library" aria-controls="vs-library-${viewId}" aria-expanded="false"`, 'media', label('library', 'Library'))
            + tool(`data-action="toggle-inspector" data-sheet-button="clip" aria-controls="vs-inspector-${viewId}" aria-expanded="false"`, 'sliders', label('inspector', 'Inspector'))
            + tool('data-action="palette" aria-haspopup="dialog"', 'search', label('commands', 'Commands'));
        return `<div class="vs-app" data-mode="edit" tabindex="-1">
<header class="vs-toolbar" data-region="header" data-mode="edit" data-place="app">
 <div data-window-menu-host></div>
 <span class="vs-tb-sign" aria-hidden="true">${icon('video', 18)}</span>
 <div class="vs-tb vs-tb-project">
  <button type="button" class="vs-back" data-action="back-to-project" data-ws="start" hidden>${icon('chevronLeft', 18)}<span data-back-name></span></button>
  <button type="button" class="vs-phone-back" data-action="ws-edit" data-ws="plan colour export" aria-label="${label('backToEdit', 'Back to the edit')}">${icon('chevronLeft', 20)}<span data-mode-name></span></button>
  <div class="vs-menu-anchor" data-ws="plan edit colour export"><button type="button" class="vs-project-button" data-action="project-menu" aria-haspopup="dialog" aria-expanded="false" title="${label('projects', 'Projects')}"><canvas class="vs-project-poster" data-project-poster width="120" height="72" aria-hidden="true"></canvas><span class="vs-project-name" data-project-name>${label('noProject', 'No project')}</span>${icon('chevronDown', 16)}</button></div>
  <button type="button" class="vs-save-chip" data-action="save" data-save-state data-ws="plan edit colour export" hidden></button>
 </div>
 <nav class="vs-tb vs-workspaces" role="tablist" aria-label="${label('cmdGroupWorkspace', 'Workspaces')}" data-ws="plan edit colour export">
  <span class="vs-plan-tab" role="presentation" data-plan-switch hidden><button type="button" role="tab" id="vs-ws-${viewId}-plan" data-workspace="plan" data-plan-mode="plan" aria-selected="false" tabindex="-1">${icon('plan', 18)}<span>${label('plan.modePlan', 'Plan')}</span></button></span>
  <button type="button" role="tab" id="vs-ws-${viewId}-edit" data-workspace="edit" data-plan-mode="edit" aria-selected="true">${icon('wsEdit', 18)}<span>${label('cmdWsEdit', 'Edit')}</span></button>
  <button type="button" role="tab" id="vs-ws-${viewId}-colour" data-workspace="colour" aria-selected="false" tabindex="-1">${icon('colour', 18)}<span>${label('cmdWsColour', 'Color')}</span></button>
 </nav>
 <div class="vs-tb vs-tb-actions">
  ${button('undo', 'undo', 20, 'undo', 'Undo', `data-ws="edit colour export" title="${undo} ${keys('Ctrl', 'Z')}" disabled`)}
  ${button('redo', 'redo', 20, 'redo', 'Redo', `data-ws="edit colour export" title="${redo} ${keys('Ctrl', 'Shift', 'Z')}" disabled`)}
  <div class="vs-menu-anchor"><button type="button" class="vs-command" data-action="palette" aria-haspopup="dialog" aria-expanded="false" aria-label="${search}" title="${search} ${keys('Ctrl', 'K')}">${icon('search', 16)}<span class="vs-command-word">${search}</span><kbd>${esc(s, key('Ctrl'))} K</kbd></button></div>
  <div class="vs-menu-anchor"><button type="button" class="vs-jobs-button" data-action="jobs" aria-haspopup="dialog" aria-expanded="false" hidden><span class="vs-jobs-ring" data-jobs-ring><span data-jobs-icon></span></span><span class="vs-sr-only" data-jobs-label></span></button></div>
  <button type="button" class="vs-export-button vs-primary" data-action="export" aria-pressed="false" data-ws="plan edit colour export" title="${exports}" aria-label="${exports}">${icon('deliver', 18)}<span>${exports}</span></button>
 </div>
</header>
<div class="vs-popovers" data-region="header">
 <div class="vs-popover vs-project-popover" data-project-popover role="dialog" aria-label="${label('projects', 'Projects')}" hidden></div>
 <div class="vs-popover vs-shortcuts-popover" data-shortcuts-popover role="dialog" aria-label="${label('shortcuts', 'Keyboard shortcuts')}" hidden><h3>${label('shortcuts', 'Keyboard shortcuts')}</h3><dl tabindex="0" aria-label="${label('shortcuts', 'Keyboard shortcuts')}">${shortcuts.map(([names, text, fallback]) => `<div><dt>${names.map(name => `<kbd>${esc(s, name)}</kbd>`).join('')}</dt><dd>${label(text, fallback)}</dd></div>`).join('')}</dl></div>
 <div class="vs-popover vs-jobs-popover" data-jobs-popover role="dialog" aria-label="${label('backgroundJobs', 'Background jobs')}" hidden><h3>${label('backgroundJobs', 'Background jobs')}</h3><section class="vs-jobs" data-jobs></section></div>
</div>
<div class="vs-disabled" data-disabled hidden></div>
<section class="vs-start" data-start data-region="start" data-ws="start" aria-label="${label('projectManagerTitle', 'All projects')}">${slot('start')}</section>
<div class="vs-workspace" data-ws="plan edit colour export">
 <aside class="vs-library" id="vs-library-${viewId}" data-region="library" data-ws="edit" aria-label="${label('library', 'Library')}">
  ${slot('library')}
 </aside>
 <aside class="vs-looks" data-looks data-region="looks" data-ws="colour" aria-label="${label('looks', 'Looks')}">${slot('looks')}</aside>
 <aside class="vs-export-form" data-region="exportForm" data-ws="export" aria-label="${label('exportVideo', 'Export video')}">${slot('exportForm')}</aside>
 <main class="vs-center" data-region="viewer" data-ws="edit colour export">
  ${slot('viewer')}
 </main>
 <section class="vs-plan" data-plan-board data-region="plan" data-ws="plan" aria-label="${label('plan.board', 'Storyboard')}" hidden>${slot('plan')}</section>
 <button type="button" class="vs-inspector-scrim" data-action="close-inspector" data-ws="edit" aria-label="${label('close', 'Close')}"></button>
 <aside class="vs-inspector" id="vs-inspector-${viewId}" data-inspector-root data-region="inspector" data-ws="edit" aria-label="${label('inspector', 'Inspector')}">${slot('inspector')}</aside>
 <aside class="vs-scope-panel" data-scope-panel data-region="scopePanel" data-ws="colour" aria-label="${label('scopes', 'Scopes')}">${slot('scopePanel')}</aside>
 <aside class="vs-queue" data-queue data-region="queue" data-ws="export" aria-label="${label('exportQueue', 'Exports')}">${slot('queue')}</aside>
 ${splitter('library', 'resizeLibrary', 'Width of the library', `<button type="button" class="vs-edge-tab vs-library-toggle" data-action="toggle-library" aria-controls="vs-library-${viewId}" aria-expanded="true" aria-label="${label('library', 'Library')}" title="${label('library', 'Library')}">${icon('chevronLeft', 14)}</button>`)}
 ${splitter('inspector', 'resizeInspector', 'Width of the inspector', `<button type="button" class="vs-edge-tab vs-inspector-toggle" data-action="toggle-inspector" aria-controls="vs-inspector-${viewId}" aria-expanded="false" aria-label="${label('inspector', 'Inspector')}" title="${label('inspector', 'Inspector')}">${icon('chevronRight', 14)}</button>`)}
</div>
<section class="vs-deck" data-deck data-region="deck" data-ws="colour" aria-label="${label('colourDeck', 'Color correction')}">${slot('deck')}</section>
<div class="vs-resize vs-split is-horizontal" data-resize data-split="timeline" data-ws="edit" role="separator" aria-controls="vs-timeline-${viewId}" aria-orientation="horizontal" tabindex="0" aria-label="${label('resizeTimeline', 'Resize timeline')}" title="${label('resizeTimeline', 'Resize timeline')} (↑ ↓) · ${label('quality_auto', 'Auto')} (↵)"><span></span></div>
<section class="vs-timeline-panel" id="vs-timeline-${viewId}" data-region="timeline" data-ws="edit" aria-label="${label('timeline', 'Timeline')}">${slot('timeline')}${slot('meter')}</section>
<nav class="vs-phone-bar" data-phone-bar data-region="phone" data-ws="edit" aria-label="${label('phoneBar', 'Tools')}">${slot('phone') || phoneBar}</nav>
<div class="vs-toast" data-notice role="status" aria-live="polite" hidden></div>
<div class="vs-drop-overlay" data-drop-overlay hidden><div>${icon('upload', 34)}<strong>${label('dropToImport', 'Drop to import')}</strong><small>${label('dropFormats', 'Video, audio, PNG, JPEG, WebP, GIF or LUT')}</small></div></div>
<div class="vs-tip" data-tooltip role="tooltip" hidden></div>
<div class="vs-layer" data-layer></div>
<div class="vs-modal-host" data-modal-host></div>
<div class="vs-conflict-host" data-conflict-host></div>
</div>`;
    }

    Object.assign(P, { layoutMarkup });
})();
