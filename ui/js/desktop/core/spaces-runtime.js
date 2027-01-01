    const SPACE_IDS = ['1', '2', '3'];
    const DEFAULT_SPACE_ID = '1';

    if (!state.activeSpaceId) state.activeSpaceId = DEFAULT_SPACE_ID;

    function workspaceRecords() {
        const snapshot = window.AuraDesktopWorkspaceManager?.snapshot?.();
        const configured = snapshot?.layout?.workspaces;
        const records = Array.isArray(configured) && configured.length
            ? configured.filter(item => item && typeof item.id === 'string' && item.id)
            : SPACE_IDS.map(id => ({ id, name: '' }));
        if (!records.length) return [{ id: DEFAULT_SPACE_ID, name: '' }];
        SPACE_IDS.splice(0, SPACE_IDS.length, ...records.map(item => item.id));
        return records;
    }

    function workspaceIDs() {
        return workspaceRecords().map(item => item.id);
    }

    function workspaceRecord(id) {
        return workspaceRecords().find(item => item.id === String(id)) || null;
    }

    function workspaceName(id) {
        const record = workspaceRecord(id);
        const customName = record && typeof record.name === 'string' ? record.name.trim() : '';
        return customName || t('desktop.space_n').replace('{{n}}', String(id));
    }

    function workspaceShortName(id) {
        const record = workspaceRecord(id);
        return record && typeof record.name === 'string' && record.name.trim()
            ? record.name.trim()
            : String(id);
    }

    function spacesEnabled() {
        return !isCompactViewport();
    }

    function knownWallpaperIds() {
        return ['groupshoot', 'aurora', 'midnight', 'slate', 'ember', 'forest', 'alpine_dawn', 'city_rain', 'ocean_cliff', 'aurora_glass', 'nebula_flow', 'paper_waves', 'silk_flow', 'firefly_dusk', 'neon_overdrive', 'fractal_trip', 'crazy', 'electronic_dreams', 'windows_xp', 'green_slime', 'voxel_world', 'orbit', 'dimension', 'giger', 'minimal'];
    }

    function normalizeWallpaperId(value) {
        const id = String(value || '');
        return knownWallpaperIds().indexOf(id) >= 0 || window.AuraDesktopCustomWallpaper?.isCustom?.(id)
            ? id
            : 'groupshoot';
    }

    function parseWallpaperBySpace() {
        try {
            const raw = settingValue('appearance.wallpaper_by_space');
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
            const known = knownWallpaperIds();
            const out = {};
            workspaceIDs().forEach(id => {
                const wallpaper = parsed[id];
                if (typeof wallpaper === 'string' && (known.indexOf(wallpaper) >= 0 || window.AuraDesktopCustomWallpaper?.isCustom?.(wallpaper))) out[id] = wallpaper;
            });
            return out;
        } catch (err) {
            return {};
        }
    }

    function wallpaperForActiveSpace() {
        const fallback = normalizeWallpaperId(settingValue('appearance.wallpaper'));
        if (!spacesEnabled()) return fallback;
        const map = parseWallpaperBySpace();
        return map[normalizeSpaceId(state.activeSpaceId)] || fallback;
    }

    function applyActiveSpaceWallpaper() {
        if (document.body) document.body.dataset.wallpaper = wallpaperForActiveSpace();
        syncDesktopThemeFx();
        if (typeof syncDesktopCustomWallpaper === 'function') syncDesktopCustomWallpaper();
    }

    function normalizeSpaceId(id) {
        const value = String(id || DEFAULT_SPACE_ID);
        const resolved = window.AuraDesktopWorkspaceManager?.resolveId?.(value);
        const candidate = resolved ? String(resolved) : value;
        const ids = workspaceIDs();
        return ids.includes(candidate) ? candidate : ids[0] || DEFAULT_SPACE_ID;
    }

    function windowSpaceId(win) {
        if (!win) return DEFAULT_SPACE_ID;
        if (win.spaceId) return normalizeSpaceId(win.spaceId);
        if (win.element && win.element.dataset.spaceId) return normalizeSpaceId(win.element.dataset.spaceId);
        return DEFAULT_SPACE_ID;
    }

    function assignWindowSpace(win, spaceId) {
        if (!win) return;
        const normalized = normalizeSpaceId(spaceId);
        win.spaceId = normalized;
        if (win.element) win.element.dataset.spaceId = normalized;
    }

    function isWindowOnActiveSpace(win) {
        if (!spacesEnabled()) return true;
        return windowSpaceId(win) === normalizeSpaceId(state.activeSpaceId);
    }

    function taskbarWindows() {
        return [...state.windows.values()].filter(win => win && !win.isGadget && isWindowOnActiveSpace(win));
    }

    function applySpaceVisibility() {
        state.windows.forEach(win => {
            if (!win || !win.element || win.isGadget) return;
            const onActive = isWindowOnActiveSpace(win);
            win.element.classList.toggle('vd-space-hidden', !onActive);
            if (onActive) win.element.removeAttribute('data-space-hidden');
            else win.element.setAttribute('data-space-hidden', 'true');
        });
        refreshDesktopWindowEffects();
    }

    function renderSpacePager() {
        let pager = document.getElementById('vd-space-pager');
        const system = document.querySelector('.vd-taskbar-system');
        const overflow = document.getElementById('vd-taskbar-overflow');
        const host = overflow && overflow.parentElement === system ? overflow : system;
        if (!host) return;
        if (!pager) {
            pager = document.createElement('div');
            pager.id = 'vd-space-pager';
            pager.className = 'vd-space-pager';
            pager.setAttribute('role', 'group');
            host.appendChild(pager);
        }
        if (!pager) return;
        if (pager.parentElement !== host) host.appendChild(pager);
        const notifyBtn = document.getElementById('vd-notification-button');
        if (notifyBtn && notifyBtn.parentElement === host && pager.nextSibling !== notifyBtn) host.insertBefore(pager, notifyBtn);
        pager.hidden = !spacesEnabled();
        pager.setAttribute('aria-label', t('desktop.space'));
        pager.innerHTML = workspaceRecords().map(workspace => {
            const id = workspace.id;
            const active = normalizeSpaceId(state.activeSpaceId) === id;
            const label = workspaceName(id);
            return `<button type="button" class="vd-space-pager-btn${active ? ' active' : ''}" data-space-id="${esc(id)}" aria-label="${esc(label)}" aria-pressed="${active ? 'true' : 'false'}" title="${esc(label)}"><span class="vd-space-pager-label">${esc(workspaceShortName(id))}</span></button>`;
        }).join('');
        wireSpacePagerOverview(pager);
    }

    function switchSpace(id) {
        if (!spacesEnabled()) return;
        const next = normalizeSpaceId(id);
        if (next === normalizeSpaceId(state.activeSpaceId)) return;
        desktopSound('space.switch');
        state.activeSpaceId = next;
        hideTaskbarThumbnail();
        applyActiveSpaceWallpaper();
        applySpaceVisibility();
        notifyDesktopWindowOcclusionChange();
        renderSpacePager();
        renderTaskbar();
        const visible = taskbarWindows().filter(win => win.element && win.element.style.display !== 'none');
        if (visible.length) {
            const top = visible.reduce((best, win) => {
                const z = parseInt(win.element.style.zIndex, 10) || 0;
                const bestZ = parseInt(best.element.style.zIndex, 10) || 0;
                return z >= bestZ ? win : best;
            });
            focusWindow(top.id);
        } else {
            state.activeWindowId = '';
            state.windows.forEach(item => {
                if (item.element) item.element.classList.remove('active');
            });
        }
        scheduleSessionPersist();
    }

    function cycleSpace(direction) {
        if (!spacesEnabled()) return;
        const ids = workspaceIDs();
        const current = normalizeSpaceId(state.activeSpaceId);
        const idx = ids.indexOf(current);
        const next = ids[(idx + direction + ids.length) % ids.length];
        switchSpace(next);
    }

    function moveWindowToSpace(windowId, spaceId) {
        if (!spacesEnabled()) return;
        const win = state.windows.get(windowId);
        if (!win || win.isGadget) return;
        assignWindowSpace(win, spaceId);
        applySpaceVisibility();
        notifyDesktopWindowOcclusionChange();
        renderTaskbar();
        scheduleSessionPersist();
        if (normalizeSpaceId(spaceId) === normalizeSpaceId(state.activeSpaceId)) focusWindow(windowId);
    }

    function restoreActiveSpaceFromSnapshot(snapshot) {
        if (!snapshot || snapshot.version < 2 || !snapshot.activeSpaceId) return;
        state.activeSpaceId = normalizeSpaceId(snapshot.activeSpaceId);
    }

    function refreshSpacesForViewport() {
        if (!spacesEnabled() && isSpacesOverviewOpen()) closeSpacesOverview();
        renderSpacePager();
        applyActiveSpaceWallpaper();
        applySpaceVisibility();
        renderTaskbar();
    }

    function initSpacesRuntime() {
        renderSpacePager();
        applySpaceVisibility();
        if (!state._spacesViewportWired) {
            state._spacesViewportWired = true;
            window.addEventListener('resize', refreshSpacesForViewport);
            if (window.visualViewport) window.visualViewport.addEventListener('resize', refreshSpacesForViewport);
        }
    }

    function handleSpaceShortcut(event) {
        if (!spacesEnabled() || isEditableTarget(event.target)) return false;
        if (!event.ctrlKey || !event.altKey || event.metaKey) return false;
        if (event.key === 'ArrowLeft') {
            event.preventDefault();
            cycleSpace(-1);
            return true;
        }
        if (event.key === 'ArrowRight') {
            event.preventDefault();
            cycleSpace(1);
            return true;
        }
        return false;
    }
