(function () {
    'use strict';

    const activeListeners = new Map();
    // Preview sheets that loaded once stay known for the lifetime of the app, so a re-render shows them at once.
    const loadedSheets = new Set();

    // Every card loops at its own stable phase of the 6 s cycle; the clock makes a re-render continue the loop.
    function previewPhase(id) {
        let hash = 0;
        for (const char of String(id)) hash = (hash * 31 + char.charCodeAt(0)) % 6000;
        return (performance.now() + hash) % 6000;
    }

    function previewDelay(id) {
        return '-' + (previewPhase(id) / 1000).toFixed(3) + 's';
    }

    function render(host, windowId, context) {
        const ctx = context || {};
        const esc = typeof ctx.esc === 'function' ? ctx.esc : function (s) { return String(s || '').replace(/[&<>"']/g, function (m) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]; }); };
        const t = typeof ctx.t === 'function' ? ctx.t : function (key, fallback) { return fallback !== undefined ? fallback : key; };
        const api = typeof ctx.api === 'function' ? ctx.api : function () { return Promise.reject(new Error('api not available')); };
        const notify = typeof ctx.notify === 'function' ? ctx.notify : function () {};

        function formatScale(value) {
            return t('desktop.pet_scale_value', { value: Number(value).toFixed(1) });
        }

        host.innerHTML = `
            <div class="vd-pet-picker">
                <div class="vd-pet-picker-header">
                    <h2>${esc(t('desktop.pet_picker_title'))}</h2>
                    <p class="vd-pet-picker-subtitle">${esc(t('desktop.pet_picker_subtitle'))}</p>
                </div>
                <div class="vd-pet-picker-grid"></div>
                <div class="vd-pet-picker-settings">
                    <label class="vd-pet-picker-setting">
                        <span>${esc(t('desktop.pet_scale'))}</span>
                        <input type="range" class="vd-pet-picker-scale" min="0.5" max="2" step="0.1" value="1">
                        <span class="vd-pet-picker-scale-value">${esc(formatScale(1))}</span>
                    </label>
                    <label class="vd-pet-picker-setting">
                        <span>${esc(t('desktop.pet_enabled'))}</span>
                        <input type="checkbox" class="vd-pet-picker-enabled" checked>
                    </label>
                    <label class="vd-pet-picker-setting">
                        <span>${esc(t('desktop.pet_always_on_top'))}</span>
                        <input type="checkbox" class="vd-pet-picker-always-on-top">
                    </label>
                    <label class="vd-pet-picker-setting" title="${esc(t('desktop.pet_gravity_desc'))}">
                        <span>${esc(t('desktop.pet_gravity'))}</span>
                        <input type="checkbox" class="vd-pet-picker-gravity">
                    </label>
                </div>
                <div class="vd-pet-picker-actions">
                    <button type="button" class="vd-pet-picker-import vd-btn-primary">${esc(t('desktop.pet_import'))}</button>
                    <input type="file" class="vd-pet-picker-file" accept=".zip" hidden data-vd-picker="pet-picker" data-vd-picker-path="Downloads">
                </div>
            </div>
        `;

        const grid = host.querySelector('.vd-pet-picker-grid');
        const scaleInput = host.querySelector('.vd-pet-picker-scale');
        const scaleValue = host.querySelector('.vd-pet-picker-scale-value');
        const enabledInput = host.querySelector('.vd-pet-picker-enabled');
        const alwaysOnTopInput = host.querySelector('.vd-pet-picker-always-on-top');
        const gravityInput = host.querySelector('.vd-pet-picker-gravity');
        const importBtn = host.querySelector('.vd-pet-picker-import');
        const fileInput = host.querySelector('.vd-pet-picker-file');

        let pets = [];
        let activeId = '';

        function petAssetURL(id, relPath) {
            const cleanPath = String(relPath || 'spritesheet.webp')
                .replace(/\\/g, '/')
                .split('/')
                .map(part => part.trim())
                .filter(part => part && part !== '.' && part !== '..')
                .map(encodeURIComponent)
                .join('/');
            if (!id || !cleanPath) return '';
            return '/files/desktop/Pets/' + encodeURIComponent(id) + '/' + cleanPath;
        }

        function syncPetBootstrap(payload) {
            if (window.PetRuntime && typeof window.PetRuntime.syncBootstrap === 'function') {
                window.PetRuntime.syncBootstrap(payload);
            }
        }

        async function load() {
            try {
                const [petsBody, settingsBody] = await Promise.all([
                    api('/api/desktop/pets'),
                    api('/api/desktop/settings')
                ]);
                pets = petsBody.pets || [];
                activeId = petsBody.active_pet_id || '';
                renderGrid();
                const settings = settingsBody.settings || {};
                scaleInput.value = parseFloat(settings['pet.scale'] || '0.5');
                scaleValue.textContent = formatScale(scaleInput.value);
                enabledInput.checked = String(settings['pet.enabled']).toLowerCase() !== 'false';
                alwaysOnTopInput.checked = String(settings['pet.always_on_top']).toLowerCase() === 'true';
                gravityInput.checked = String(settings['pet.gravity']).toLowerCase() === 'true';
                syncPetBootstrap({ pets, active_pet_id: activeId, settings });
                if (window.PetRuntime && typeof window.PetRuntime.load === 'function') window.PetRuntime.load();
            } catch (err) {
                notify({ title: t('desktop.notification'), message: t('desktop.request_failed') });
            }
        }

        // Which colour card of a variant pair is shown while neither is the active pet.
        const shownVariant = new Map();

        function variantInfo(id) {
            return window.PetRuntime?.modelVariant?.(id) || null;
        }

        function hasPet(id) {
            return pets.some(pet => pet.id === id);
        }

        function variantCardVisible(pet, info) {
            if (info.white === activeId && hasPet(info.white)) return pet.id === info.white;
            if (info.black === activeId && hasPet(info.black)) return pet.id === info.black;
            const wanted = shownVariant.get(info.group);
            if (wanted && hasPet(wanted)) return pet.id === wanted;
            return pet.id === (hasPet(info.white) ? info.white : info.black);
        }

        function focusVariantToggle(group, variant) {
            const btn = Array.from(grid.querySelectorAll('.vd-pet-picker-card:not([hidden]) .vd-pet-picker-variant button'))
                .find(b => b.dataset.group === group && b.dataset.variant === variant);
            if (btn) btn.focus();
        }

        // Only thumbs on screen animate (and fetch their preview sheet).
        let thumbObserver = null;

        function loadSheet(thumb, id) {
            const url = thumb.dataset.sheet;
            delete thumb.dataset.sheet;
            const image = new Image();
            image.src = url;
            image.decode().then(() => {
                loadedSheets.add(url);
                thumb.style.setProperty('--pet-delay', previewDelay(id));
                thumb.style.backgroundImage = `url('${url}')`;
                thumb.classList.add('is-sheet');
            }, () => {}); // The poster stays.
        }

        function setThumbLive(thumb, live) {
            thumb.classList.toggle('is-live', live);
            if (!live) return;
            const id = thumb.closest('.vd-pet-picker-card').dataset.id;
            // A paused loop lags behind the clock; put it back so a later re-render continues at the same cell.
            const phase = previewPhase(id);
            for (const animation of thumb.getAnimations?.() || []) animation.currentTime = phase + animation.effect.getTiming().delay + 6000;
            if (thumb.dataset.sheet) loadSheet(thumb, id);
        }

        function stopObservingThumbs() {
            if (thumbObserver) thumbObserver.disconnect();
            thumbObserver = null;
        }

        function observeThumbs() {
            const thumbs = grid.querySelectorAll('.vd-pet-picker-thumb');
            if (typeof window.IntersectionObserver !== 'function') {
                thumbs.forEach(thumb => setThumbLive(thumb, true));
                return;
            }
            thumbObserver = new IntersectionObserver(entries => {
                entries.forEach(entry => setThumbLive(entry.target, entry.isIntersecting));
            }, { root: grid, rootMargin: '120px' });
            thumbs.forEach(thumb => thumbObserver.observe(thumb));
        }

        // Keeps open pickers in sync after the active pet changes elsewhere; it only sets state and re-renders.
        function onActiveChanged(event) {
            const id = event && event.detail && event.detail.id;
            if (typeof id !== 'string' || id === activeId) return;
            activeId = id;
            renderGrid();
        }
        window.addEventListener('aurago:pet-active-changed', onActiveChanged);
        const removeActiveListener = function () {
            window.removeEventListener('aurago:pet-active-changed', onActiveChanged);
            stopObservingThumbs();
        };
        if (typeof ctx.registerWindowCleanup === 'function') ctx.registerWindowCleanup(windowId, removeActiveListener);
        activeListeners.set(windowId, removeActiveListener);

        function renderGrid() {
            stopObservingThumbs();
            if (!pets.length) {
                grid.innerHTML = `<div class="vd-pet-picker-empty">${esc(t('desktop.pet_empty'))}</div>`;
                return;
            }
            const focused = grid.contains(document.activeElement) && document.activeElement.matches('.vd-pet-picker-select')
                ? document.activeElement.dataset.id : '';
            const counts = new Map();
            const labels = pets.map(pet => {
                const name = pet.display_name || pet.id;
                const info = variantInfo(pet.id);
                const colour = info && t('desktop.pet_variant_' + info.variant);
                const label = colour && !name.endsWith('(' + colour + ')') ? name + ' · ' + colour : name;
                counts.set(label, (counts.get(label) || 0) + 1);
                return label;
            });
            grid.innerHTML = pets.map((pet, index) => {
                const name = labels[index] + (counts.get(labels[index]) > 1 ? ' · ' + (index + 1) : '');
                const description = pet.default_description ? t('desktop.pet_desc_' + pet.id) : pet.description;
                const model = pet.subcategory === '3d' && window.PetRuntime?.modelAssetFolder?.(pet.id);
                const info = variantInfo(pet.id);
                const hidden = info && !variantCardVisible(pet, info);
                const toggle = info && hasPet(info.white) && hasPet(info.black) ? `
                    <div class="vd-pet-picker-variant" role="group" aria-label="${esc(t('desktop.pet_variant') + ' · ' + name)}">
                        <button type="button" data-variant="white" data-group="${esc(info.group)}" aria-pressed="${info.variant === 'white'}">${esc(t('desktop.pet_variant_white'))}</button>
                        <button type="button" data-variant="black" data-group="${esc(info.group)}" aria-pressed="${info.variant === 'black'}">${esc(t('desktop.pet_variant_black'))}</button>
                    </div>` : '';
                const version = encodeURIComponent(window.BUILD_VERSION || 'dev');
                const sheet = model ? '/3d/pets/' + model + '/preview.webp?v=' + version : '';
                const loaded = loadedSheets.has(sheet);
                const image = !model ? petAssetURL(pet.id, pet.spritesheet)
                    : loaded ? sheet : '/3d/pets/' + model + '/thumbnail.png?v=' + version;
                return `
                <div class="vd-pet-picker-card${pet.id === activeId ? ' is-active' : ''}" data-id="${esc(pet.id)}"${hidden ? ' hidden' : ''}>
                    <div class="vd-pet-picker-thumb${model ? ' is-model' : ''}${loaded ? ' is-sheet' : ''}"${model && !loaded ? ` data-sheet="${esc(sheet)}"` : ''} style="background-image:url('${image}');--pet-delay:${previewDelay(pet.id)}"></div>
                    <div class="vd-pet-picker-name">${esc(name)}</div>${toggle}
                    <div class="vd-pet-picker-desc">${esc(description || '')}</div>
                    <button type="button" class="vd-pet-picker-select vd-btn-secondary" data-id="${esc(pet.id)}" aria-label="${esc(t('desktop.pet_select') + ' · ' + name)}" aria-pressed="${pet.id === activeId}">${esc(t('desktop.pet_select'))}</button>
                </div>
                `;
            }).join('');
            grid.querySelectorAll('.vd-pet-picker-select').forEach(btn => {
                btn.addEventListener('click', () => activatePet(btn.dataset.id));
                if (btn.dataset.id === focused) btn.focus({ preventScroll: true });
            });
            grid.querySelectorAll('.vd-pet-picker-variant button').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const card = btn.closest('.vd-pet-picker-card');
                    const info = variantInfo(card && card.dataset.id);
                    if (!info || btn.dataset.variant === info.variant || !hasPet(info.other)) return;
                    if (activeId === info.white || activeId === info.black) {
                        await activatePet(info.other);
                    } else {
                        shownVariant.set(info.group, info.other);
                        renderGrid();
                    }
                    focusVariantToggle(info.group, btn.dataset.variant);
                });
            });
            observeThumbs();
        }

        async function activatePet(id) {
            try {
                const body = await api('/api/desktop/pets?action=activate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id })
                });
                activeId = body.active_pet_id || id;
                syncPetBootstrap({ active_pet_id: body.active_pet_id || id });
                renderGrid();
                window.dispatchEvent(new CustomEvent('aurago:pet-active-changed', { detail: { id: activeId } }));
                if (window.PetRuntime && typeof window.PetRuntime.load === 'function') window.PetRuntime.load();
            } catch (err) {
                notify({ title: t('desktop.notification'), message: t('desktop.request_failed') });
            }
        }

        async function saveSetting(key, value) {
            try {
                const body = await api('/api/desktop/settings', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ key, value })
                });
                syncPetBootstrap({ settings: body.settings || { [key]: value } });
                if (window.PetRuntime && typeof window.PetRuntime.load === 'function') window.PetRuntime.load();
            } catch (err) {
                notify({ title: t('desktop.notification'), message: t('desktop.request_failed') });
            }
        }

        scaleInput.addEventListener('input', () => {
            scaleValue.textContent = formatScale(scaleInput.value);
        });
        scaleInput.addEventListener('change', () => {
            saveSetting('pet.scale', Number(scaleInput.value).toFixed(2));
        });
        enabledInput.addEventListener('change', () => {
            saveSetting('pet.enabled', String(enabledInput.checked));
        });
        alwaysOnTopInput.addEventListener('change', () => {
            saveSetting('pet.always_on_top', String(alwaysOnTopInput.checked));
        });
        gravityInput.addEventListener('change', () => {
            saveSetting('pet.gravity', String(gravityInput.checked));
        });

        importBtn.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', async () => {
            const file = fileInput.files[0];
            if (!file) return;
            const id = file.name.replace(/\.zip$/i, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '');
            if (!id) {
                notify({ title: t('desktop.notification'), message: t('desktop.pet_import_invalid') });
                return;
            }
            const arrayBuffer = await file.arrayBuffer();
            const bytes = new Uint8Array(arrayBuffer);
            const binary = Array.from(bytes, b => String.fromCharCode(b)).join('');
            try {
                await api('/api/desktop/pets?action=install', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id, files: { 'data.zip': btoa(binary) } })
                });
                await load();
            } catch (err) {
                notify({ title: t('desktop.notification'), message: t('desktop.request_failed') });
            }
            fileInput.value = '';
        });

        load();
    }

    function dispose(windowId) {
        const remove = activeListeners.get(windowId);
        if (remove) remove();
        activeListeners.delete(windowId);
    }

    window.PetPickerApp = { render, dispose };
})();
