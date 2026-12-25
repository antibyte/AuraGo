(function () {
    'use strict';

    // Media bin actions: folder dialogs, moving and renaming media, the menus, removal (clips leave the timeline in one undo
    // step, the media is deleted once the project is saved), the library selection, keys, skimming, drops onto folders and
    // the metadata the inspector shows. The folder model is window.VideoStudioFolders (DOM-free).
    const P = window.VideoStudioParts;
    const { API, TERMINAL } = P;
    const E = () => window.VideoStudioEdit;
    const F = () => window.VideoStudioFolders;
    const L = () => window.VideoStudioEffectsLibrary;
    const esc = (...args) => P.esc(...args);
    const icon = (...args) => P.icon(...args);
    const mutate = (...args) => P.mutate(...args);
    const openModal = (...args) => P.openModal(...args);
    const openMenu = (...args) => P.openMenu(...args);
    const renderAssets = (...args) => P.renderAssets(...args);
    const renderInspector = (...args) => P.renderInspector(...args);
    const renderTimeline = (...args) => P.renderTimeline(...args);
    const request = (...args) => P.request(...args);
    const saveUntilClean = (...args) => P.saveUntilClean(...args);
    const setSelection = (...args) => P.setSelection(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const tr = (...args) => P.tr(...args);
    const trCount = (...args) => P.trCount(...args);
    const writeMediaPrefs = (...args) => P.writeMediaPrefs(...args);

    const FOLDER_NOTICES = {
        folder_invalid: ['folderInvalid', 'This folder name cannot be used.'],
        folder_exists: ['folderExists', 'A folder with this name already exists.'],
        folder_limit: ['folderLimit', 'This project has reached the folder limit.'],
        folder_inside: ['folderInside', 'A folder cannot be moved into itself.'],
        name_invalid: ['nameInvalid', 'Enter a name of 1 to 255 characters.']
    };
    const REMOVE_TEXT = {
        mediaInUse: 'This media is still in use. Save the project and try again.',
        mediaRemoveFailed: 'The media could not be removed.',
        mediaBusy: 'Wait until the background tasks of this project have finished, then remove the media.'
    };
    // Job kinds that read media files; the server refuses to delete media while one of them is queued or running.
    const MEDIA_READERS = ['render', 'preview', 'probe', 'reverse', 'still', 'duplicate'];
    const ASSET_TYPE = 'application/x-video-studio-asset';
    const PART_TYPE = 'application/x-video-studio-part';

    const assetOf = (s, id) => (s.project ? s.project.assets.find(item => item.id === id) : null) || null;
    const clipsOf = (project, ids) => project.tracks.flatMap(track => track.clips.filter(clip => ids.includes(clip.asset_id)));
    // Clips whose effects use one of the LUT assets (2c): they stay on the timeline; only those effects go.
    const lutClipsOf = (project, ids) => Array.from(new Set(L().lutRefs(project, ids).map(ref => ref.clip)));

    // A folder or name edit: one undo step, and a refusal explains itself.
    function folderEdit(s, label, op) {
        if (s.readonly || !s.project) return false;
        let reason = '';
        const ok = mutate(s, label, project => {
            const result = op(project);
            if (result !== true) { reason = result; return false; }
            return undefined;
        });
        if (!ok && reason && FOLDER_NOTICES[reason]) showNotice(s, FOLDER_NOTICES[reason][0], FOLDER_NOTICES[reason][1], true);
        return ok;
    }
    function selectedAssetList(s) {
        const set = s.selectedAssets instanceof Set ? s.selectedAssets : null;
        if (set && set.size) return Array.from(set).filter(id => !!assetOf(s, id));
        return s.selectedAssetId && assetOf(s, s.selectedAssetId) ? [s.selectedAssetId] : [];
    }
    // Selecting a library item shows its metadata in the inspector. Timeline clips are deselected so that the inspector
    // and the clip shortcuts (Delete, Ctrl+C) never act on clips the user no longer sees as selected.
    function selectLibraryAsset(s, id, event) {
        s.selectedAssets = s.selectedAssets instanceof Set ? s.selectedAssets : new Set();
        if (id) P.roveTo(s, id);
        const hadMulti = s.selectedAssets.size > 1;
        if (!id) {
            s.selectedAssetId = '';
            s.selectedAssets.clear();
            s.lastAssetId = '';
        } else if (event && event.keep) {
            s.selectedAssetId = id;
            s.lastAssetId = id;
        } else if (event && event.shiftKey && s.lastAssetId) {
            const visible = Array.from(s.host.querySelectorAll('[data-assets] [data-asset-id]')).map(el => el.dataset.assetId);
            const a = visible.indexOf(s.lastAssetId), b = visible.indexOf(id);
            if (a >= 0 && b >= 0) {
                if (!(event.ctrlKey || event.metaKey)) s.selectedAssets.clear();
                for (let i = Math.min(a, b); i <= Math.max(a, b); i++) s.selectedAssets.add(visible[i]);
            } else s.selectedAssets.add(id);
            s.selectedAssetId = id;
        } else if (event && (event.ctrlKey || event.metaKey)) {
            if (s.selectedAssetId && !s.selectedAssets.size) s.selectedAssets.add(s.selectedAssetId);
            if (s.selectedAssets.has(id)) s.selectedAssets.delete(id); else s.selectedAssets.add(id);
            s.selectedAssetId = s.selectedAssets.has(id) ? id : (Array.from(s.selectedAssets).pop() || '');
            s.lastAssetId = id;
        } else {
            s.selectedAssets.clear();
            s.selectedAssets.add(id);
            s.selectedAssetId = id;
            s.lastAssetId = id;
        }
        if (s.selectedAssetId && P.selectedIds(s).length) { setSelection(s, [], ''); renderTimeline(s); }
        else renderInspector(s);
        P.markAssets(s);
        if (hadMulti || s.selectedAssets.size > 1) P.renderMediaBar(s);
    }
    function moveAssetsTo(s, ids, folder) {
        folderEdit(s, 'move media', project => F().moveAssets(project, ids, folder));
        renderAssets(s);
    }
    // A dialog of the bin gives the focus back to the item, folder or button it came from.
    function openDialog(s, markup) {
        const from = document.activeElement, library = s.q('.vs-library'), selector = library && library.contains(from) ? P.focusSelector(from) : '';
        const host = openModal(s, markup);
        host._vsBack = selector;
        host.querySelectorAll('[data-modal-close]').forEach(button => button.addEventListener('click', () => focusBack(s, selector), { once: true }));
        return host;
    }
    function focusBack(s, selector) {
        // Everything behind the dialog is inert until the shell notices that it is gone.
        if (P.syncInert) P.syncInert(s);
        (selector && s.q('.vs-library ' + selector) || s.app).focus({ preventScroll: true });
    }
    function closeDialog(s, host) {
        host.replaceChildren();
        focusBack(s, host._vsBack);
    }
    // Creates a folder under the open folder, or renames one. Renaming keeps the bin on the renamed folder.
    function openFolderDialog(s, mode, path) {
        if (s.readonly || !s.project) return;
        const id = esc(s, s.id);
        const title = mode === 'rename' ? tr(s, 'renameFolder', 'Rename folder') : tr(s, 'newFolder', 'New folder');
        const current = mode === 'rename' ? F().nameOf(path) : '';
        const hint = mode === 'rename' ? '' : `<p class="vs-hint">${esc(s, tr(s, 'folderNameHint', 'Use / for subfolders, up to four levels.'))}</p>`;
        const host = openDialog(s, `<form class="vs-modal" data-folder-form role="dialog" aria-modal="true" aria-labelledby="vs-folder-title-${id}"><button type="button" class="vs-modal-close" data-modal-close aria-label="${esc(s, tr(s, 'close', 'Close'))}">${icon('close', 18)}</button><span class="vs-modal-icon">${icon('folder', 22)}</span><h2 id="vs-folder-title-${id}">${esc(s, title)}</h2><label class="vs-field vs-field-wide"><span>${esc(s, tr(s, 'folderName', 'Folder name'))}</span><input type="text" data-folder-name maxlength="255" required spellcheck="false" value="${esc(s, current)}"></label>${hint}<div class="vs-modal-actions"><button type="button" data-modal-close>${esc(s, tr(s, 'cancel', 'Cancel'))}</button><button type="submit" class="vs-primary">${esc(s, tr(s, 'apply', 'Apply'))}</button></div></form>`);
        const epoch = s.projectEpoch, projectId = s.projectId, input = host.querySelector('[data-folder-name]');
        input.select();
        host.querySelector('[data-folder-form]').addEventListener('submit', event => {
            event.preventDefault();
            const value = input.value;
            closeDialog(s, host);
            if (s.disposed || s.readonly || !s.project || epoch !== s.projectEpoch || projectId !== s.projectId) return;
            if (mode === 'rename') {
                const target = value.includes('/') ? null : F().joinFolder(F().parentOf(path), value);
                if (!target) { showNotice(s, 'folderInvalid', FOLDER_NOTICES.folder_invalid[1], true); return; }
                if (!folderEdit(s, 'rename folder', project => F().renameFolder(project, path, target))) { renderAssets(s); return; }
                if (s.mediaFolder === path || s.mediaFolder.startsWith(path + '/')) s.mediaFolder = target + s.mediaFolder.slice(path.length);
            } else {
                const target = F().joinFolder(s.mediaFolder, value);
                if (!target) { showNotice(s, 'folderInvalid', FOLDER_NOTICES.folder_invalid[1], true); return; }
                if (folderEdit(s, 'new folder', project => F().createFolder(project, target))) s.mediaFolder = target;
            }
            renderAssets(s);
        });
    }
    // Deletes a folder after a confirm: its media and subfolders move to the folder above.
    async function deleteFolder(s, path) {
        if (s.readonly || !path || !s.project) return;
        const projectId = s.projectId, epoch = s.projectEpoch;
        const count = F().assetsIn(s.project, path, true).length;
        const copy = trCount(s, 'deleteFolderCopy', count, 'Its 1 item and subfolders move to the folder above.', 'Its {{count}} items and subfolders move to the folder above.');
        if (!(await s.ctx.confirmDialog(tr(s, 'deleteFolderTitle', 'Delete this folder?'), copy, tr(s, 'delete', 'Delete')))) return;
        if (s.disposed || s.readonly || epoch !== s.projectEpoch || projectId !== s.projectId) return;
        if (!folderEdit(s, 'delete folder', project => F().deleteFolder(project, path))) return;
        if (s.mediaFolder === path || s.mediaFolder.startsWith(path + '/')) s.mediaFolder = F().parentOf(path);
        renderAssets(s);
    }
    function openRenameAsset(s, id) {
        const asset = assetOf(s, id);
        if (!asset || s.readonly) return;
        const epoch = s.projectEpoch, projectId = s.projectId;
        const host = openDialog(s, `<form class="vs-modal" data-rename-asset-form role="dialog" aria-modal="true" aria-labelledby="vs-rename-asset-title-${esc(s, s.id)}"><button type="button" class="vs-modal-close" data-modal-close aria-label="${esc(s, tr(s, 'close', 'Close'))}">${icon('close', 18)}</button><span class="vs-modal-icon">${icon('film', 22)}</span><h2 id="vs-rename-asset-title-${esc(s, s.id)}">${esc(s, tr(s, 'assetRename', 'Rename media'))}</h2><label class="vs-field vs-field-wide"><span>${esc(s, tr(s, 'colName', 'Name'))}</span><input type="text" data-asset-name maxlength="255" required spellcheck="false" value="${esc(s, asset.name)}"></label><div class="vs-modal-actions"><button type="button" data-modal-close>${esc(s, tr(s, 'cancel', 'Cancel'))}</button><button type="submit" class="vs-primary">${esc(s, tr(s, 'apply', 'Apply'))}</button></div></form>`);
        host.querySelector('[data-asset-name]').select();
        host.querySelector('[data-rename-asset-form]').addEventListener('submit', event => {
            event.preventDefault();
            const value = host.querySelector('[data-asset-name]').value;
            closeDialog(s, host);
            if (s.disposed || s.readonly || !s.project || epoch !== s.projectEpoch || projectId !== s.projectId) return;
            folderEdit(s, 'rename media', project => F().renameAsset(project, id, value));
            renderAssets(s);
        });
    }
    // Chooses a folder for the given media; the top level is offered too.
    function openMoveDialog(s, ids) {
        if (s.readonly || !s.project) return;
        const epoch = s.projectEpoch, projectId = s.projectId;
        const current = ids.length === 1 ? ((assetOf(s, ids[0]) || {}).folder || '') : '';
        const options = [''].concat(F().folderPaths(s.project)).map(path => `<option value="${esc(s, path)}" ${path === current ? 'selected' : ''}>${esc(s, path || tr(s, 'rootFolder', 'Media (top level)'))}</option>`).join('');
        const host = openDialog(s, `<form class="vs-modal" data-move-form role="dialog" aria-modal="true" aria-labelledby="vs-move-title-${esc(s, s.id)}"><button type="button" class="vs-modal-close" data-modal-close aria-label="${esc(s, tr(s, 'close', 'Close'))}">${icon('close', 18)}</button><span class="vs-modal-icon">${icon('folder', 22)}</span><h2 id="vs-move-title-${esc(s, s.id)}">${esc(s, tr(s, 'moveToFolderTitle', 'Move to folder'))}</h2><label class="vs-field vs-field-wide"><span>${esc(s, tr(s, 'moveFolderLabel', 'Folder'))}</span><select data-move-folder>${options}</select></label><div class="vs-modal-actions"><button type="button" data-modal-close>${esc(s, tr(s, 'cancel', 'Cancel'))}</button><button type="submit" class="vs-primary">${esc(s, tr(s, 'apply', 'Apply'))}</button></div></form>`);
        host.querySelector('[data-move-form]').addEventListener('submit', event => {
            event.preventDefault();
            const target = host.querySelector('[data-move-folder]').value;
            closeDialog(s, host);
            if (s.disposed || s.readonly || !s.project || epoch !== s.projectEpoch || projectId !== s.projectId) return;
            moveAssetsTo(s, ids, target);
        });
    }
    // Shows the clips that use the media: they are selected together and scrolled into view; the playhead stays.
    function showInTimeline(s, assetId) {
        if (!s.project) return;
        const clips = clipsOf(s.project, [assetId]).concat(lutClipsOf(s.project, [assetId]));
        if (!clips.length) { showNotice(s, 'noClipsUsingMedia', 'This media is not used in the timeline.', false); return; }
        const ids = clips.map(clip => clip.id);
        setSelection(s, ids, ids[0]);
        renderTimeline(s);
        P.T().revealFrame(s.q('[data-timeline]'), s, Math.min(...clips.map(clip => clip.start)));
    }
    function mediaBusy(s) { return (s.jobs || []).some(job => MEDIA_READERS.includes(job.kind) && !TERMINAL.includes(job.status)); }
    // Deleted media cannot come back: the project and its undo and redo snapshots drop it with its clips (P.forgetMedia),
    // so an undo never restores a clip whose file is gone (the server would refuse to save it). A step that no longer
    // changes anything (the removal itself, when nothing else happened) leaves the history. Edits and undo/redo wait
    // while the files are deleted (s.mediaRemoving), so the project normally has nothing left to drop; if it had, the
    // change is saved.
    function forgetDeletedMedia(s, deleted) {
        if (!deleted.size) return;
        if (P.forgetMedia(s, deleted)) P.scheduleSave(s);
        P.renderUI(s);
    }
    // Removes the media: the clips leave the timeline in one undo step (gaps stay), the project is saved, and then the
    // server deletes the media files. Nothing is deleted when the save fails; a refused delete keeps the file, and the
    // removal stays undoable. Once a file is deleted, its removal can no longer be undone (forgetDeletedMedia).
    async function removeMediaFrom(s, ids) {
        const assets = ids.map(id => assetOf(s, id)).filter(Boolean);
        const clipIds = clipsOf(s.project, ids).map(clip => clip.id);
        const ok = P.applyEdit(s, 'remove media', project => {
            // A clip on a locked track cannot leave, and its media cannot go without it; the same holds for a lut effect
            // that uses a LUT asset.
            if (project.tracks.some(track => track.locked && track.clips.some(clip => ids.includes(clip.asset_id)))) return E().REASON.locked;
            if (L().lutRefs(project, ids).some(ref => ref.track.locked)) return E().REASON.locked;
            if (clipIds.length) {
                const result = E().removeClips(project, clipIds);
                if (result !== true) return result;
            }
            // Effects that use a removed LUT leave in the same undo step (2c); mutate then drops stale strip keys (R8).
            L().removeLUTRefs(project, ids);
            project.assets = project.assets.filter(asset => !ids.includes(asset.id));
            return true;
        }, () => []);
        if (!ok) return false;
        if (ids.includes(s.selectedAssetId)) s.selectedAssetId = '';
        if (s.selectedAssets instanceof Set) ids.forEach(id => s.selectedAssets.delete(id));
        renderAssets(s);
        renderInspector(s);
        const projectId = s.projectId, epoch = s.projectEpoch;
        if (!(await saveUntilClean(s))) {
            if (!s.disposed && epoch === s.projectEpoch && projectId === s.projectId) showNotice(s, 'mediaRemoveFailed', REMOVE_TEXT.mediaRemoveFailed, true);
            return false;
        }
        if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return false;
        const deleted = new Set();
        let failure = null;
        // Edits and undo/redo wait until the deleted media has left the project and its history. A counter, because
        // removals may overlap; released exactly once, whatever happens.
        let released = false;
        const release = () => { if (!released) { released = true; s.mediaRemoving = Math.max(0, (s.mediaRemoving || 0) - 1); } };
        s.mediaRemoving = (s.mediaRemoving || 0) + 1;
        P.renderToolbar(s);
        try {
            for (const asset of assets) {
                try {
                    await request(API + '/projects/' + encodeURIComponent(projectId) + '/media/' + encodeURIComponent(asset.id), { method: 'DELETE', signal: s.abort.signal });
                    deleted.add(asset.id);
                } catch (error) {
                    failure = error;
                    break;
                }
            }
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return false;
            // Synchronous from here: no edit can slip in between the release and the cleanup that re-renders.
            release();
            forgetDeletedMedia(s, deleted);
        } finally {
            if (!released) { release(); if (!s.disposed) P.renderToolbar(s); }
        }
        if (failure) {
            const inUse = failure.body && failure.body.code === 'media_in_use';
            showNotice(s, inUse ? 'mediaInUse' : 'mediaRemoveFailed', inUse ? REMOVE_TEXT.mediaInUse : REMOVE_TEXT.mediaRemoveFailed, true);
            return false;
        }
        showNotice(s, 'mediaRemoved', 'Media removed.', false);
        return true;
    }
    // Confirms, then removes. The copy names the clips that leave the timeline.
    async function removeAssets(s, ids, bulk) {
        if (s.readonly || !s.project || !ids.length) return false;
        if (mediaBusy(s)) { showNotice(s, 'mediaBusy', REMOVE_TEXT.mediaBusy, true); return false; }
        const projectId = s.projectId, epoch = s.projectEpoch;
        const clips = clipsOf(s.project, ids).length, lutEffects = L().lutRefs(s.project, ids).length;
        let title, copy;
        if (bulk) {
            title = tr(s, 'removeUnusedTitle', 'Remove unused media?');
            copy = trCount(s, 'removeUnusedCopy', ids.length, '1 media item is not used in the timeline and will be deleted.', '{{count}} media items are not used in the timeline and will be deleted.');
        } else if (clips) {
            title = tr(s, 'removeMediaUsedTitle', 'Remove media used in the timeline?');
            copy = trCount(s, 'removeMediaUsedCopy', clips, '1 clip using it leaves the timeline in one undo step. Then the file is deleted. This cannot be undone.', '{{count}} clips using it leave the timeline in one undo step. Then the file is deleted. This cannot be undone.');
        } else if (lutEffects) {
            title = tr(s, 'removeMediaUsedTitle', 'Remove media used in the timeline?');
            copy = trCount(s, 'removeLUTUsedCopy', lutEffects, '1 effect that uses this LUT is removed in one undo step. Then the file is deleted. This cannot be undone.', '{{count}} effects that use this LUT are removed in one undo step. Then the file is deleted. This cannot be undone.');
        } else {
            title = tr(s, 'removeMediaUnusedTitle', 'Remove this media?');
            copy = tr(s, 'removeMediaUnusedCopy', 'The file is deleted from the project. This cannot be undone.');
        }
        if (!(await s.ctx.confirmDialog(title, copy, tr(s, 'delete', 'Delete')))) return false;
        if (s.disposed || s.readonly || !s.project || epoch !== s.projectEpoch || projectId !== s.projectId) return false;
        return removeMediaFrom(s, ids.filter(id => assetOf(s, id)));
    }
    // Removes every media item that no clip uses, after one confirm.
    function removeUnused(s) {
        if (s.readonly || !s.project) return false;
        const usage = F().usageCounts(s.project);
        const ids = s.project.assets.filter(asset => !window.VideoStudioMedia.isArtwork(asset) && !usage.get(asset.id)).map(asset => asset.id);
        if (!ids.length) { showNotice(s, 'removeUnusedNone', 'Every media item is used.', false); return false; }
        return removeAssets(s, ids, true);
    }
    // Item menu: open in the source monitor, add, show its clips, rename, move, create a preview proxy (videos), remove.
    function openLibraryMenu(s, assetId, x, y) {
        const asset = assetOf(s, assetId);
        if (!asset) return null;
        if (!(s.selectedAssets instanceof Set && s.selectedAssets.size > 1 && s.selectedAssets.has(assetId))) selectLibraryAsset(s, assetId);
        const targetIds = s.selectedAssets instanceof Set && s.selectedAssets.size > 1 && s.selectedAssets.has(assetId) ? selectedAssetList(s) : [assetId];
        const ro = !!s.readonly, lut = asset.kind === 'lut', clips = clipsOf(s.project, [assetId]).length + L().lutRefs(s.project, [assetId]).length;
        const items = [
            { label: tr(s, 'openInSource', 'Open in source monitor'), icon: 'view', disabled: !asset.kind || lut, run: () => P.openSource(s, assetId) },
            { label: lut ? tr(s, 'lutApplyToClip', 'Apply to the selected clip') : tr(s, 'addToTimeline', 'Add at the playhead'), icon: 'plus', shortcut: 'Enter', disabled: ro || !asset.kind, run: () => addToTimeline(s, targetIds) },
            { label: tr(s, 'showInTimeline', 'Show in timeline'), icon: 'cursorIn', disabled: !clips, run: () => showInTimeline(s, assetId) },
            { separator: true },
            { label: tr(s, 'assetRename', 'Rename media'), icon: 'edit', shortcut: 'F2', disabled: ro, run: () => openRenameAsset(s, assetId) },
            { label: tr(s, 'moveToFolder', 'Move to folder…'), icon: 'folder', disabled: ro, run: () => openMoveDialog(s, targetIds) },
            // Media imported before proxies existed gets one on request; there is no automatic backfill.
            ...(asset.kind === 'video' ? [{ label: tr(s, 'createProxy', 'Create preview proxy'), icon: 'video', disabled: ro || ['queued', 'running', 'ready'].includes(P.proxyState(s, assetId)), run: () => P.queueProxy(s, assetId) }] : []),
            { separator: true },
            { label: tr(s, 'removeMedia', 'Remove media…'), icon: 'trash', shortcut: keyText(s, 'Del'), disabled: ro, run: () => removeAssets(s, targetIds, false) }
        ];
        return openMenu(s, x, y, items, tr(s, 'libraryMenu', 'Media actions'), () => s.q(`[data-assets] [data-asset-id="${CSS.escape(assetId)}"]`));
    }
    function openFolderMenu(s, path, x, y) {
        const ro = !!s.readonly;
        const items = [
            { label: tr(s, 'openFolder', 'Open'), icon: 'folder', run: () => openFolder(s, path) },
            { label: tr(s, 'renameFolder', 'Rename folder'), icon: 'edit', disabled: ro, run: () => openFolderDialog(s, 'rename', path) },
            { separator: true },
            { label: tr(s, 'deleteFolder', 'Delete folder'), icon: 'trash', disabled: ro, run: () => deleteFolder(s, path) }
        ];
        return openMenu(s, x, y, items, tr(s, 'libraryMenu', 'Media actions'), () => s.q(`[data-assets] [data-folder="${CSS.escape(path)}"]`) || s.q(`[data-media-bar] [data-folder="${CSS.escape(path)}"]`));
    }
    const keyText = (s, keys) => (P.tips ? P.tips.keyNames(s, keys).join(' ') : keys);
    function openBlankMediaMenu(s, x, y) {
        if (s.readonly || !s.project) return null;
        const items = importItems(s).concat([{ label: tr(s, 'removeUnused', 'Remove unused media'), icon: 'trash', run: () => removeUnused(s) }]);
        return openMenu(s, x, y, items, tr(s, 'libraryMenu', 'Media actions'), () => s.q('[data-media-foot] [data-action="new-folder"]') || s.q('[data-assets]'));
    }
    // The menus of the panel's head. The items run directly; data-* names them for tests and scripts.
    function importItems(s) {
        const voice = !!(s.status && s.status.voiceover && s.status.voiceover.available);
        return [
            { label: tr(s, 'uploadFiles', 'Upload…'), icon: 'upload', attrs: 'data-import="upload"', run: () => s.q('[data-file-input]').click() },
            { label: tr(s, 'importFromFiles', 'From files…'), icon: 'folder', attrs: 'data-import="browse"', run: () => P.importDesktopFile(s) },
            ...(voice ? [{ label: tr(s, 'recordVoiceover', 'Create a voiceover…'), icon: 'mic', attrs: 'data-import="voiceover"', run: () => P.openVoiceover(s) }] : []),
            { separator: true },
            { label: tr(s, 'newFolder', 'New folder'), icon: 'folderNew', attrs: 'data-import="new-folder"', run: () => openFolderDialog(s, 'create') }
        ];
    }
    // Where nothing in the menu could run, the button says why instead of opening it.
    function openImportMenu(s, button) {
        if (P.refuse(s)) return null;
        if (!s.project) { P.showNotice(s, 'createProjectFirst', 'Create a project before importing media.', false, { kind: 'info' }); return null; }
        return openMenu(s, 0, 0, importItems(s), tr(s, 'import', 'Import'), null, { anchor: button, side: 'end' });
    }
    function setFilter(s, kind) { s.filter = kind; renderAssets(s); }
    function openFilterMenu(s, button) {
        const items = P.mediaKinds(s).map(([kind, key, fallback]) => ({ label: tr(s, key, fallback), attrs: `data-filter="${kind}"`, checked: () => s.filter === kind, radio: true, run: () => setFilter(s, kind) }));
        return openMenu(s, 0, 0, items, tr(s, 'filterMedia', 'Filter media'), null, { anchor: button, side: 'end' });
    }
    // The way round a column is read first: names from A, everything else from the newest, longest or largest.
    const natural = key => (key === 'name' || key === 'codec' ? 'asc' : 'desc');
    function setView(s, view) { s.mediaView = view === 'list' ? 'list' : 'grid'; writeMediaPrefs(s); renderAssets(s); }
    function setSort(s, key, dir) { s.mediaSort = key; s.mediaSortDir = dir || natural(key); writeMediaPrefs(s); renderAssets(s); }
    const SORTS = [['added', 'sortAdded', 'Last added'], ['name', 'colName', 'Name'], ['duration', 'colDuration', 'Duration'], ['usage', 'sortUsage', 'Use'], ['resolution', 'colResolution', 'Resolution'], ['size', 'colSize', 'Size']];
    const MORE_SORTS = [['frame_rate', 'colFrameRate', 'Frame rate'], ['codec', 'colCodec', 'Codec']];
    function openSortMenu(s, button) {
        const view = (name, key, fallback) => ({ label: tr(s, key, fallback), attrs: `data-action="media-view" data-view="${name}"`, checked: () => (s.mediaView === 'list') === (name === 'list'), radio: true, run: () => setView(s, name) });
        const sorts = SORTS.concat(MORE_SORTS.filter(item => item[0] === s.mediaSort));
        const items = [
            { title: tr(s, 'mediaView', 'View') }, view('grid', 'viewTiles', 'Tiles'), view('list', 'viewList', 'List'),
            { title: tr(s, 'sortBy', 'Sort by') },
            ...sorts.map(([key, name, fallback]) => ({ label: tr(s, name, fallback), attrs: `data-sort-by="${key}"`, checked: () => s.mediaSort === key, radio: true, run: () => { if (s.mediaSort !== key) setSort(s, key); } })),
            { separator: true },
            { label: tr(s, 'sortReverse', 'Reverse order'), attrs: 'data-sort-by="reverse"', checked: () => s.mediaSortDir !== natural(s.mediaSort), run: () => setSort(s, s.mediaSort, s.mediaSortDir === 'desc' ? 'asc' : 'desc') }
        ];
        return openMenu(s, 0, 0, items, tr(s, 'viewAndSort', 'View and sorting'), null, { anchor: button, side: 'end' });
    }
    function resetSearch(s) {
        const field = s.q('[data-search]');
        s.filter = 'all';
        if (field) { field.value = ''; field.focus({ preventScroll: true }); }
        renderAssets(s);
    }
    // Several items follow each other from the playhead on and are one undo step.
    function addToTimeline(s, ids) {
        const frame = s.frame, luts = ids.filter(id => (assetOf(s, id) || {}).kind === 'lut');
        let done = 0;
        luts.concat(ids.filter(id => !luts.includes(id))).forEach(id => { if (P.addAssetToTrack(s, id, '', frame)) done++; });
        if (done > 1) { s.history.splice(s.history.length - done + 1, done - 1); P.renderToolbar(s); }
        return done;
    }
    // Opening a folder from the keyboard moves focus to the crumb of the open folder, since the activated row is gone.
    function openFolder(s, path) {
        P.showFolder(s, path);
        if (!s.host.contains(document.activeElement)) (s.q('[data-media-bar] [aria-current="page"]') || s.q('[data-assets] [tabindex="0"]'))?.focus({ preventScroll: true });
    }
    // Clicks in the media panel. Returns true when the click was handled. Folder, sort, view and selection clicks only
    // change what this viewer sees; the editing buttons refuse in read-only mode, so the generic gate in handleClick
    // explains it.
    const EDITS = ['new-folder', 'remove-unused', 'media-batch-add', 'media-batch-move', 'media-batch-remove'];
    function handleMediaClick(s, event) {
        if (event.target.closest('[data-place-asset]')) return false;
        const panel = event.target.closest('.vs-media-panel'), inBin = event.target.closest('[data-media-scroll]');
        if (!panel) return false;
        const source = event.target.closest('[data-open-source]');
        if (source) { P.openSource(s, source.dataset.openSource); return true; }
        const button = event.target.closest('[data-action]'), action = button ? button.dataset.action : '';
        if (action === 'import-menu') { openImportMenu(s, button); return true; }
        if (action === 'media-filter') { openFilterMenu(s, button); return true; }
        if (action === 'media-sort') { openSortMenu(s, button); return true; }
        if (action === 'media-reset') { resetSearch(s); return true; }
        const folder = event.target.closest('[data-folder]');
        if (folder) { openFolder(s, folder.dataset.folder); return true; }
        const sort = event.target.closest('[data-media-sort]');
        if (sort && inBin) { const key = sort.dataset.mediaSort; setSort(s, key, s.mediaSort === key && s.mediaSortDir === 'asc' ? 'desc' : 'asc'); return true; }
        if (s.readonly && EDITS.includes(action)) return false;
        if (action === 'new-folder') { openFolderDialog(s, 'create'); return true; }
        if (action === 'remove-unused') { removeUnused(s); return true; }
        if (action === 'media-batch-clear') { selectLibraryAsset(s, ''); return true; }
        if (action.startsWith('media-batch-')) {
            const ids = selectedAssetList(s);
            if (!ids.length) return true;
            if (action === 'media-batch-add') addToTimeline(s, ids);
            else if (action === 'media-batch-move') openMoveDialog(s, ids);
            else removeAssets(s, ids, false);
            return true;
        }
        const card = event.target.closest('[data-asset-id]');
        if (card && inBin) { selectLibraryAsset(s, card.dataset.assetId, event); return true; }
        if (inBin && !button && !event.target.closest('[data-upload-key]') && (s.selectedAssetId || (s.selectedAssets && s.selectedAssets.size))) { selectLibraryAsset(s, ''); return true; }
        return false;
    }

    /* ---- skimming: the picture of a tile follows the pointer */
    // One canvas and one line move from tile to tile. They lie over the resting picture, so leaving uncovers it at once.
    const skims = new WeakMap();
    const secondsOf = (s, asset) => (Number(asset.duration_us) || 0) / 1e6 || (Number(asset.duration_frames) || 0) / window.VideoStudioTime.rate(s.project);
    function endSkim(s) {
        const skim = skims.get(s);
        if (!skim || !skim.card) return;
        cancelAnimationFrame(skim.raf);
        skim.raf = 0; skim.card = null; skim.shown = '';
        skim.canvas.remove(); skim.line.remove(); skim.wash.remove();
    }
    function drawSkim(s) {
        const skim = skims.get(s);
        skim.raf = 0;
        if (!skim.card || !skim.card.isConnected) { endSkim(s); return; }
        const asset = assetOf(s, skim.card.dataset.assetId), pic = skim.card.querySelector('.vs-tile-pic'), rect = pic.getBoundingClientRect(), wide = rect.width > skim.card.clientWidth * .7;
        const inside = skim.x >= rect.left && skim.x <= rect.right && (wide || (skim.y >= rect.top && skim.y <= rect.bottom));
        if (!asset || !inside) { endSkim(s); return; }
        const at = Math.max(0, Math.min(.999, (skim.x - rect.left) / rect.width));
        skim.line.style.left = (at * 100).toFixed(2) + '%';
        skim.wash.style.transform = `scaleX(${at.toFixed(4)})`;
        if (skim.line.parentNode !== pic) pic.append(skim.canvas, skim.wash, skim.line);
        skim.wash.hidden = asset.kind !== 'audio';
        const thumb = asset.kind === 'video' ? window.VideoStudioMedia.pickThumb(s.media.thumbs(asset), at * secondsOf(s, asset)) : null;
        skim.canvas.hidden = !thumb && !skim.shown;
        if (!thumb || skim.shown === thumb.url) return;
        const img = imageOf(s, skim, asset, thumb.url);
        if (!img.complete || !img.naturalWidth) return;
        const ratio = Math.min(2, window.devicePixelRatio || 1), w = Math.round(rect.width * ratio), h = Math.round(rect.height * ratio), ctx = skim.canvas.getContext('2d');
        if (skim.canvas.width !== w || skim.canvas.height !== h) { skim.canvas.width = w; skim.canvas.height = h; }
        const whole = !!pic.querySelector('.vs-tile-img.is-whole'), scale = Math[whole ? 'min' : 'max'](w / img.naturalWidth, h / img.naturalHeight);
        ctx.fillStyle = getComputedStyle(pic).backgroundColor;
        ctx.fillRect(0, 0, w, h);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, (w - img.naturalWidth * scale) / 2, (h - img.naturalHeight * scale) / 2, img.naturalWidth * scale, img.naturalHeight * scale);
        skim.canvas.hidden = false;
        skim.shown = thumb.url;
    }
    // All frames of the tile are read as soon as the pointer comes, so that moving on only draws.
    function imageOf(s, skim, asset, url) {
        if (skim.assetId !== asset.id) { skim.assetId = asset.id; skim.images = new Map(); }
        s.media.thumbs(asset).forEach(thumb => {
            if (skim.images.has(thumb.url)) return;
            const img = new Image();
            img.addEventListener('load', () => nextSkim(s), { once: true });
            img.src = thumb.url;
            skim.images.set(thumb.url, img);
        });
        return skim.images.get(url);
    }
    function nextSkim(s) { const skim = skims.get(s); if (skim && skim.card && !skim.raf) skim.raf = requestAnimationFrame(() => drawSkim(s)); }
    function moveSkim(s, event) {
        const card = event.pointerType === 'touch' || event.buttons || !event.target.closest ? null : event.target.closest('[data-asset-id]');
        const asset = card && assetOf(s, card.dataset.assetId);
        if (!asset || (asset.kind !== 'video' && asset.kind !== 'audio')) { endSkim(s); return; }
        let skim = skims.get(s);
        if (!skim) {
            const make = (tag, name) => Object.assign(document.createElement(tag), { className: name });
            skims.set(s, skim = { canvas: make('canvas', 'vs-skim-picture'), line: make('i', 'vs-tile-skim'), wash: make('i', 'vs-skim-wash'), images: new Map(), card: null, raf: 0, shown: '' });
        }
        if (skim.card !== card) { endSkim(s); skim.card = card; }
        skim.x = event.clientX; skim.y = event.clientY;
        nextSkim(s);
    }
    // After a render: the tile under the pointer may be a new element, and more frames may have arrived.
    function refreshSkim(s) {
        const skim = skims.get(s);
        if (!skim || !skim.card) return;
        if (!skim.card.isConnected) {
            const next = s.q(`[data-assets] [data-asset-id="${CSS.escape(skim.card.dataset.assetId)}"]`);
            endSkim(s);
            if (!next) return;
            skim.card = next;
        }
        nextSkim(s);
    }

    /* ---- keys, menus and drags */
    // The arrow keys go from tile to tile and row to row, by their place on the screen.
    function moveFocus(s, bin, from, key) {
        const list = Array.from(bin.querySelectorAll('[data-asset-id], button[data-folder]')), index = list.indexOf(from), box = el => el.getBoundingClientRect();
        let next = null;
        if (key === 'Home') next = list[0];
        else if (key === 'End') next = list[list.length - 1];
        else if (key === 'ArrowLeft') next = list[index - 1];
        else if (key === 'ArrowRight') next = list[index + 1];
        else {
            const down = key === 'ArrowDown', here = box(from), others = (down ? list.slice(index + 1) : list.slice(0, index).reverse()), first = others.find(el => (down ? box(el).top >= here.bottom - 4 : box(el).bottom <= here.top + 4));
            const row = first ? others.filter(el => Math.abs(box(el).top - box(first).top) < 4) : [], off = el => Math.abs(box(el).left + box(el).width / 2 - here.left - here.width / 2);
            next = row.sort((a, b) => off(a) - off(b))[0] || null;
        }
        if (!next) return;
        if (next.dataset.assetId) P.roveTo(s, next.dataset.assetId);
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: 'nearest' });
    }
    // The keys of a focused item or folder, before the keys of the editor (arrows would step frames). True = taken.
    function binKeys(s, event) {
        const bin = event.target.closest('[data-assets]'), card = bin && event.target.closest('[data-asset-id]'), stop = card || bin && event.target.closest('button[data-folder]'), own = event.target === stop, command = event.ctrlKey || event.metaKey;
        if (!stop || event.altKey) return false;
        if (command) {
            if (event.key.toLowerCase() !== 'a' || !own || event.shiftKey) return false;
            event.preventDefault();
            s.selectedAssets = new Set(Array.from(bin.querySelectorAll('[data-asset-id]'), el => el.dataset.assetId));
            selectLibraryAsset(s, card ? card.dataset.assetId : Array.from(s.selectedAssets)[0] || '', { keep: true });
            return true;
        }
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) { event.preventDefault(); moveFocus(s, bin, stop, event.key); return true; }
        if (!card || !own) return false;
        const ids = selectedAssetList(s);
        if (event.key === 'Escape' && ids.length > 1) { event.preventDefault(); selectLibraryAsset(s, ''); return true; }
        if (!['Enter', 'F2', 'Delete'].includes(event.key)) return false;
        event.preventDefault();
        if (P.refuse(s)) return true;
        if (event.key === 'Enter') card.querySelector('[data-place-asset]')?.click();
        else if (event.key === 'F2') openRenameAsset(s, card.dataset.assetId);
        else removeAssets(s, ids.includes(card.dataset.assetId) ? ids : [card.dataset.assetId], false);
        return true;
    }
    (P.onKeyFirst = P.onKeyFirst || []).push(binKeys);
    // What the pointer carries: the picture, and the number when a whole selection goes with it.
    function dragPicture(s, event, card, count) {
        const pic = card.querySelector('.vs-tile-pic');
        if (!pic || !event.dataTransfer || !event.dataTransfer.setDragImage) return;
        const ghost = document.createElement('div'), copy = pic.cloneNode(true);
        ghost.className = 'vs-drag-ghost';
        copy.querySelectorAll('canvas, .vs-tile-skim, .vs-skim-wash, .vs-tile-used, .vs-proxy-badge').forEach(el => el.remove());
        ghost.append(copy);
        if (count > 1) ghost.append(Object.assign(document.createElement('b'), { textContent: String(count) }));
        (s.q('.vs-library') || s.app).append(ghost);
        event.dataTransfer.setDragImage(ghost, 14, 14);
        setTimeout(() => ghost.remove(), 0);
    }
    // Context menus on items, folders and empty space (right-click, the context-menu key and Shift+F10), and drops of
    // library items onto folder rows and breadcrumb crumbs.
    function wireMediaBin(s) {
        const bin = s.q('[data-assets]'), bar = s.q('[data-media-bar]'), scroller = s.q('[data-media-scroll]') || bin;
        if (!bin) return;
        const signal = s.abort.signal;
        const onContext = event => {
            if (!s.project || !event.target.closest) return;
            event.preventDefault();
            event.stopPropagation();
            const card = event.target.closest('[data-asset-id]'), folder = event.target.closest('[data-folder]');
            const anchor = card || folder || event.currentTarget, rect = anchor.getBoundingClientRect();
            // A keyboard-opened menu has no pointer position inside the target; it anchors below the target.
            const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
            const x = inside ? event.clientX : rect.left + Math.min(24, rect.width / 2), y = inside ? event.clientY : Math.min(rect.bottom, window.innerHeight - 8);
            endSkim(s);
            if (card) openLibraryMenu(s, card.dataset.assetId, x, y);
            else if (folder && folder.dataset.folder) openFolderMenu(s, folder.dataset.folder, x, y);
            else openBlankMediaMenu(s, x, y);
        };
        const targets = [scroller, bar].filter(Boolean);
        const assetDrag = event => {
            const types = Array.from(event.dataTransfer && event.dataTransfer.types || []);
            return types.includes(ASSET_TYPE) && !types.includes(PART_TYPE);
        };
        const clearDrop = () => s.host.querySelectorAll('[data-folder].is-drop').forEach(el => el.classList.remove('is-drop'));
        targets.forEach(target => {
            target.addEventListener('contextmenu', onContext, { signal });
            target.addEventListener('dragover', event => {
                if (!assetDrag(event)) return;
                const folder = event.target.closest('[data-folder]');
                clearDrop();
                if (!folder || s.readonly || !s.project) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                folder.classList.add('is-drop');
            }, { signal });
            target.addEventListener('dragleave', event => { if (!target.contains(event.relatedTarget)) clearDrop(); }, { signal });
            target.addEventListener('drop', event => {
                const folder = event.target.closest('[data-folder]');
                clearDrop();
                if (!folder || s.readonly || !s.project || !assetDrag(event)) return;
                const assetId = event.dataTransfer.getData(ASSET_TYPE);
                if (!assetId) return;
                event.preventDefault();
                const chosen = selectedAssetList(s);
                moveAssetsTo(s, chosen.includes(assetId) ? chosen : [assetId], folder.dataset.folder || '');
            }, { signal });
        });
        window.addEventListener('dragend', clearDrop, { signal });
        bin.addEventListener('dragstart', event => {
            const card = event.target.closest && event.target.closest('[data-asset-id]');
            if (!card) return;
            endSkim(s);
            const chosen = selectedAssetList(s);
            dragPicture(s, event, card, chosen.includes(card.dataset.assetId) ? chosen.length : 1);
        }, { signal });
        bin.addEventListener('focusin', event => { const card = event.target.closest('[data-asset-id]'); if (card) P.roveTo(s, card.dataset.assetId); }, { signal });
        bin.addEventListener('pointermove', event => moveSkim(s, event), { signal, passive: true });
        bin.addEventListener('pointerleave', () => endSkim(s), { signal });
    }
    // The selected library item's metadata rows for the inspector, or null while clips are selected or nothing is selected.
    function libraryAssetInfo(s) {
        if (!s.project || !s.selectedAssetId || P.selectedIds(s).length) return null;
        const asset = assetOf(s, s.selectedAssetId);
        if (!asset) return null;
        const usage = F().usageCounts(s.project).get(asset.id) || 0;
        const timed = asset.kind === 'video' || asset.kind === 'audio';
        const rows = [
            [tr(s, 'mediaKind', 'Kind'), P.assetKindLabel(s, asset)],
            [tr(s, 'length', 'Length'), timed ? window.VideoStudioTime.formatTime(asset.duration_frames || 0, s.project) : '—'],
            [tr(s, 'colResolution', 'Resolution'), P.resolutionLabel(asset) || '—'],
            [tr(s, 'colFrameRate', 'Frame rate'), P.frameRateLabel(asset) || '—'],
            [tr(s, 'colCodec', 'Codec'), asset.codec || '—'],
            [tr(s, 'colSize', 'Size'), P.formatBytes(asset.size_bytes, P.uiLocale()) || '—'],
            [tr(s, 'mediaUsed', 'Used in timeline'), usage ? String(usage) : tr(s, 'mediaNotUsed', 'Not used')]
        ];
        return {
            name: asset.name, kind: asset.kind || 'pending', icon: asset.kind === 'audio' ? 'audio' : asset.kind === 'image' ? 'image' : asset.kind === 'lut' ? 'lut' : 'video',
            thumb: asset.kind ? P.thumbFor(s, asset) : '', folderPath: asset.folder || '', rows
        };
    }

    const write = s => (s.readonly ? ['readonly', 'Read-only mode prevents editing.'] : !!s.project);
    const show = s => { if (P.setLibraryOpen) P.setLibraryOpen(s, true); P.setTab(s, 'media'); };
    (P.commands = P.commands || []).push(
        ...[['grid', 'viewTiles', 'Tiles', 'grid'], ['list', 'viewList', 'List', 'list']].map(([view, key, english, icon]) => ({ id: 'media-view-' + view, group: 'library', icon, ws: 'edit', quiet: true, words: 'medien media ansicht view', enabled: s => !!s.project, label: s => tr(s, 'media', 'Media') + ': ' + tr(s, key, english), run: s => { show(s); setView(s, view); } })),
        ...SORTS.map(([key, name, english]) => ({ id: 'media-sort-' + key, group: 'library', icon: 'sort', ws: 'edit', quiet: true, words: 'medien media sortieren sort order', enabled: s => !!s.project, label: s => tr(s, 'sortBy', 'Sort by') + ': ' + tr(s, name, english), run: s => { show(s); setSort(s, key); } })),
        { id: 'media-select-all', group: 'library', icon: 'media', ws: 'edit', quiet: true, words: 'alle medien auswählen all', enabled: write, label: ['selectAllMedia', 'Select all media in this folder'], run: s => { show(s); const ids = Array.from(s.host.querySelectorAll('[data-assets] [data-asset-id]'), el => el.dataset.assetId); s.selectedAssets = new Set(ids); selectLibraryAsset(s, ids[0] || '', { keep: true }); } }
    );
    Object.assign(P, { folderEdit, selectLibraryAsset, moveAssetsTo, openFolderDialog, deleteFolder, openRenameAsset, openMoveDialog, showInTimeline, removeAssets, removeUnused, openLibraryMenu, openFolderMenu, openBlankMediaMenu, openImportMenu, openFilterMenu, openSortMenu, setMediaView: setView, setMediaSort: setSort, handleMediaClick, wireMediaBin, refreshSkim, libraryAssetInfo });
})();
