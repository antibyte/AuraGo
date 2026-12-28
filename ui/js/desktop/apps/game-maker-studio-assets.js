(function () {
    'use strict';

    const packName = (state, id) => state.context.t('game_maker.pack_' + id.replaceAll('-', '_'));
    const reportedError = (state, error) => !error || error.name === 'AbortError' ? '' : state.context.t('game_maker.assets_load_failed');
    function selectionText(state) {
        const ids = state.selectedAssetPackIDs || [];
        const models = [...(state.selectedModelAssetIDs || []),...(state.selectedAssetSelections || []).map(a=>a.pack_id+'/'+a.asset_id),...(state.selectedPresentation?.effects||[]),...(state.selectedPresentation?.sounds||[]).map(s=>s.sound),...(state.selectedPresentation?.environment?[state.selectedPresentation.environment]:[])];
        const forma = (state.selectedFormaModels || []).map(item => item.name + ' · ' + state.context.t('forma.revision', { number: item.version }));
        return ids.length || models.length || forma.length ? state.context.t('game_maker.assets_selected') + ': ' + [...ids.map(id => packName(state, id)), ...models, ...forma].join(', ')
            : state.context.t('game_maker.assets_automatic');
    }
    const selectionStoreKey = 'aurago.game-maker.asset-selection';
    const selectionProjectLimit = 25;
    const soundSelectionLimit = 40;
    let selectionLoaded = false;
    const selectionMemory = { projects: {}, order: [] };

    function cleanToken(value) {
        const id = String(value ?? '');
        if (id.length < 1 || id.length > 80 || id.includes('..') || /[\s/\\]/.test(id)) return '';
        return /^[A-Za-z0-9_.-]+$/.test(id) ? id : '';
    }
    function cleanProjectID(value) {
        const id = String(value ?? '');
        return /^[A-Za-z0-9_-]{1,80}$/.test(id) ? id : '';
    }
    function uniqueTokens(values, max) {
        const out = [];
        const seen = new Set();
        for (const value of values || []) {
            const id = cleanToken(value);
            if (!id || seen.has(id)) continue;
            seen.add(id);
            out.push(id);
            if (out.length >= max) break;
        }
        return out;
    }
    function emptySnapshot() {
        return { packs: [], models: [], assets: [], dimensions: {}, presentation: null };
    }
    function selectionSnapshot(state) {
        const packs = uniqueTokens(state.selectedAssetPackIDs, 22);
        const models = uniqueTokens(state.selectedModelAssetIDs, 64);
        const assets = [];
        const seenAssets = new Set();
        for (const item of state.selectedAssetSelections || []) {
            const packID = cleanToken(item && item.pack_id);
            const assetID = cleanToken(item && item.asset_id);
            if (!packID || !assetID) continue;
            const key = packID + '/' + assetID;
            if (seenAssets.has(key)) continue;
            seenAssets.add(key);
            assets.push({ pack_id: packID, asset_id: assetID });
            if (assets.length >= 64) break;
        }
        const dimensions = {};
        const sourceDimensions = state.selectedAssetDimensions || {};
        for (const asset of assets) {
            const dimension = sourceDimensions[asset.pack_id];
            if (dimension === '2d' || dimension === '3d') dimensions[asset.pack_id] = dimension;
        }
        let presentation = null;
        const raw = state.selectedPresentation;
        if (raw && typeof raw === 'object') {
            const effects = uniqueTokens(raw.effects, 32);
            const sounds = [];
            const seenSounds = new Set();
            for (const sound of raw.sounds || []) {
                const event = cleanToken(sound && sound.event);
                const soundID = cleanToken(sound && sound.sound);
                if (!event || !soundID || seenSounds.has(soundID)) continue;
                seenSounds.add(soundID);
                sounds.push({ event, sound: soundID });
                if (sounds.length >= soundSelectionLimit) break;
            }
            const environment = cleanToken(raw.environment);
            const quality = ['auto', 'low', 'medium', 'high'].includes(raw.quality) ? raw.quality : 'auto';
            if (effects.length || sounds.length || environment) {
                presentation = { effects, sounds, environment, quality };
            }
        }
        return { packs, models, assets, dimensions, presentation };
    }
    function applySnapshot(state, snapshot) {
        const clean = snapshot ? selectionSnapshot({
            selectedAssetPackIDs: snapshot.packs,
            selectedModelAssetIDs: snapshot.models,
            selectedAssetSelections: snapshot.assets,
            selectedAssetDimensions: snapshot.dimensions,
            selectedPresentation: snapshot.presentation
        }) : emptySnapshot();
        state.selectedAssetPackIDs = clean.packs;
        state.selectedModelAssetIDs = clean.models;
        state.selectedAssetSelections = clean.assets;
        state.selectedAssetDimensions = { ...clean.dimensions };
        state.selectedPresentation = clean.presentation ? {
            effects: [...clean.presentation.effects],
            sounds: clean.presentation.sounds.map(sound => ({ event: sound.event, sound: sound.sound })),
            environment: clean.presentation.environment,
            quality: clean.presentation.quality
        } : null;
    }
    function ensureSelectionStore() {
        if (selectionLoaded) return;
        selectionLoaded = true;
        try {
            const raw = localStorage.getItem(selectionStoreKey);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            const incoming = parsed && parsed.projects && typeof parsed.projects === 'object' ? parsed.projects : {};
            const incomingOrder = Array.isArray(parsed && parsed.order) ? parsed.order : Object.keys(incoming);
            const ids = [];
            for (const value of incomingOrder) {
                const id = cleanProjectID(value);
                if (!id || ids.includes(id) || !incoming[id]) continue;
                ids.push(id);
            }
            selectionMemory.projects = {};
            selectionMemory.order = [];
            for (const id of ids.slice(-selectionProjectLimit)) {
                selectionMemory.projects[id] = selectionSnapshot({
                    selectedAssetPackIDs: incoming[id].packs,
                    selectedModelAssetIDs: incoming[id].models,
                    selectedAssetSelections: incoming[id].assets,
                    selectedAssetDimensions: incoming[id].dimensions,
                    selectedPresentation: incoming[id].presentation
                });
                selectionMemory.order.push(id);
            }
        } catch (_) {
            selectionMemory.projects = {};
            selectionMemory.order = [];
        }
    }
    function persistSelectionStore() {
        try {
            localStorage.setItem(selectionStoreKey, JSON.stringify({
                projects: selectionMemory.projects,
                order: selectionMemory.order
            }));
        } catch (_) { /* private mode keeps the in-memory map only */ }
    }
    function rememberAssetSelection(state, projectId) {
        if (state.selectionHold) return;
        const id = cleanProjectID(projectId || state.project?.id);
        if (!id) return;
        ensureSelectionStore();
        selectionMemory.projects[id] = selectionSnapshot(state);
        selectionMemory.order = selectionMemory.order.filter(item => item !== id);
        selectionMemory.order.push(id);
        while (selectionMemory.order.length > selectionProjectLimit) {
            delete selectionMemory.projects[selectionMemory.order.shift()];
        }
        persistSelectionStore();
    }
    function applyProjectSelection(state, projectId) {
        const id = cleanProjectID(projectId || state.project?.id);
        if (state.formaSelectionProject !== id) state.selectedFormaModels = [];
        state.formaSelectionProject = id;
        ensureSelectionStore();
        applySnapshot(state, id ? selectionMemory.projects[id] : null);
        paintSelection(state);
    }
    function forgetAssetSelection(projectId) {
        const id = cleanProjectID(projectId);
        if (!id) return;
        ensureSelectionStore();
        delete selectionMemory.projects[id];
        selectionMemory.order = selectionMemory.order.filter(item => item !== id);
        persistSelectionStore();
    }
    function holdSelection(state) {
        state.selectionStash = selectionSnapshot(state);
        state.formaSelectionStash = state.selectedFormaModels;
        if (state.project) state.selectedFormaModels = [];
        state.selectionHold = true;
        state.selectionHoldProject = state.project?.id || '';
    }
    function releaseSelectionHold(state, createStillMounted) {
        if (!state.selectionHold) return;
        const owner = state.selectionHoldProject || '';
        const current = state.project?.id || '';
        if (createStillMounted) {
            state.selectedFormaModels = current === owner ? state.formaSelectionStash : [];
            if (current === owner) {
                applySnapshot(state, state.selectionStash);
            } else {
                const id = cleanProjectID(current);
                ensureSelectionStore();
                applySnapshot(state, id ? selectionMemory.projects[id] : null);
            }
        }
        state.selectionHold = false;
        state.selectionStash = null;
        state.formaSelectionStash = null;
        state.selectionHoldProject = '';
        rememberAssetSelection(state);
        paintSelection(state);
    }
    function jobSelection(state, resume, dimension) {
        if (resume) {
            return { asset_pack_ids: [], model_asset_ids: [], asset_selections: [], presentation: null };
        }
        const dim = dimension || state.project?.dimension;
        const forma = dim === '3d' && state.capabilities?.forma_models ? state.selectedFormaModels || [] : [];
        const presentation = state.selectedPresentation ? {
            effects: [...(state.selectedPresentation.effects || [])],
            sounds: (state.selectedPresentation.sounds || []).map(sound => ({ event: sound.event, sound: sound.sound })),
            environment: state.selectedPresentation.environment || '',
            quality: state.selectedPresentation.quality || 'auto'
        } : null;
        return {
            asset_pack_ids: [...(state.selectedAssetPackIDs || [])],
            model_asset_ids: dim === '3d' ? [...(state.selectedModelAssetIDs || [])] : [],
            asset_selections: (state.selectedAssetSelections || []).map(item => ({ pack_id: item.pack_id, asset_id: item.asset_id })),
            presentation,
            ...(forma.length && { forma_models: forma.map(({ model_id, version }) => ({ model_id, version })) })
        };
    }
    function paintSelection(state) {
        if (!state.container) return;
        state.container.querySelectorAll('[data-gm-asset-selection]').forEach(node => { node.textContent = selectionText(state); });
    }
    function updateSelection(state) {
        paintSelection(state);
        if (!state.selectionHold) rememberAssetSelection(state);
    }
    function selectionMarkup(state) {
        const { esc, t } = state.context;
        return `<p class="gm-asset-selection" data-gm-asset-selection>${esc(selectionText(state))}</p>
            <p class="gm-asset-note">${esc(t('game_maker.assets_browser_only'))}</p>`;
    }
    function clearSelection(state) {
        state.selectedAssetPackIDs = [];
        state.selectedModelAssetIDs = [];
        state.selectedAssetSelections = [];
        state.selectedPresentation = null;
        state.selectedFormaModels = [];
        updateSelection(state);
    }
    function selectionError(state,dimension) {
        return (state.selectedAssetSelections||[]).some(a=>state.selectedAssetDimensions[a.pack_id]!==dimension)
            ? state.context.t('game_maker.assets_dimension_mismatch') : '';
    }
    function pruneUnknownSelection(state, packs, modelPacks, atlasPacks, presentationPacks) {
        const spriteIDs = new Set(packs.filter(pack => pack.kind === 'sprite2d' && pack.manifest_schema !== 2).map(pack => pack.id));
        state.selectedAssetPackIDs = (state.selectedAssetPackIDs || []).filter(id => spriteIDs.has(id));
        const modelIDs = new Set(modelPacks.flatMap(pack => (pack.assets || []).map(asset => asset.id)));
        state.selectedModelAssetIDs = (state.selectedModelAssetIDs || []).filter(id => modelIDs.has(id));
        const assetKeys = new Set();
        for (const pack of [...modelPacks, ...atlasPacks]) {
            for (const asset of pack.assets || []) assetKeys.add(pack.id + '\n' + asset.id);
        }
        state.selectedAssetSelections = (state.selectedAssetSelections || []).filter(item => assetKeys.has(item.pack_id + '\n' + item.asset_id));
        const effects = new Set();
        const sounds = new Set();
        const environments = new Set();
        for (const pack of presentationPacks) {
            for (const asset of pack.assets || []) {
                if (pack.kind === 'audio') sounds.add(asset.id);
                else if (asset.category === 'environment') environments.add(asset.id);
                else effects.add(asset.id);
            }
        }
        if (state.selectedPresentation) {
            const presentation = state.selectedPresentation;
            presentation.effects = (presentation.effects || []).filter(id => effects.has(id));
            presentation.sounds = (presentation.sounds || []).filter(sound => sounds.has(sound.sound));
            if (presentation.environment && !environments.has(presentation.environment)) presentation.environment = '';
            if (!presentation.effects.length && !presentation.sounds.length && !presentation.environment) state.selectedPresentation = null;
        }
        const livePacks = new Set((state.selectedAssetSelections || []).map(item => item.pack_id));
        const dimensions = {};
        for (const [packID, dimension] of Object.entries(state.selectedAssetDimensions || {})) {
            if (livePacks.has(packID) && (dimension === '2d' || dimension === '3d')) dimensions[packID] = dimension;
        }
        state.selectedAssetDimensions = dimensions;
    }
    function show(state, helpers) {
        const { esc, t } = state.context;
        const formaAvailable = state.capabilities?.forma_models && (!state.project || state.project.dimension === '3d') && window.GameMakerStudioForma;
        helpers.showModal(state, `<section class="gm-modal gm-assets-modal" role="dialog" aria-modal="true" aria-label="${esc(t('game_maker.assets'))}">
            <header><div><span>${esc(t('game_maker.assets_offline'))}</span><h2>${esc(t('game_maker.assets'))}</h2></div>
                <button type="button" data-modal-close aria-label="${esc(t('game_maker.close'))}">×</button></header>
            <div class="gm-assets-toolbar"><input type="search" data-asset-search placeholder="${esc(t('game_maker.assets_search'))}" aria-label="${esc(t('game_maker.assets_search'))}">
                <select data-asset-kind aria-label="${esc(t('game_maker.assets_kind'))}">${['all','sprite2d','model3d','effect','audio'].map(k=>`<option value="${k}">${esc(t('game_maker.asset_kind_'+k))}</option>`).join('')}${formaAvailable ? `<option value="forma">${esc(t('forma.title'))}</option>` : ''}</select><select data-asset-category aria-label="${esc(t('game_maker.assets_category'))}"><option value="">${esc(t('game_maker.assets_all'))}</option></select></div>
            <div class="gm-assets-workspace"><div class="gm-asset-cards" data-asset-cards role="list"></div>
                <div class="gm-asset-detail" data-asset-detail><p role="status">${esc(t('game_maker.loading'))}</p></div></div>
            <div class="gm-forma-picker" data-gm-forma-picker hidden></div>
            ${selectionMarkup(state)}<footer><button type="button" data-clear-selection>${esc(t('game_maker.assets_auto_button'))}</button>
                <button type="button" data-modal-close>${esc(t('game_maker.close'))}</button></footer></section>`, layer => {
            const abort = new AbortController();
            let detailID = 0, packs = [], modelPacks = [], atlasPacks = [], presentationPacks = [], viewerCleanup = null, formaCleanup = null;
            const cleanup = () => {
                abort.abort();
                viewerCleanup?.(); viewerCleanup = null;
                formaCleanup?.();
                if (state.assetBrowserCleanup === cleanup) state.assetBrowserCleanup = null;
            };
            state.assetBrowserCleanup = cleanup;
            const current = () => !state.disposed && !abort.signal.aborted;
            const cards = layer.querySelector('[data-asset-cards]'), detail = layer.querySelector('[data-asset-detail]');
            const toolbar = layer.querySelector('.gm-assets-toolbar');
            const search = layer.querySelector('[data-asset-search]'), category = layer.querySelector('[data-asset-category]');
            const kind=layer.querySelector('[data-asset-kind]');
            const selected = () => state.selectedAssetPackIDs || [];
            // Search the compact catalog once per filter change. Full manifests
            // are only needed by a selected viewer, never to paint a card.
            let index = [], results = [], windowStart = -1, windowEnd = -1;
            let searchTimer = 0, scrollFrame = 0;
            let appliedQuery = '';
            const manifests = new Map();
            function indexCards() {
                const sheets = packs.filter(p => p.kind === 'sprite2d' && p.manifest_schema !== 2);
                index = sheets.map(pack => ({
                    pack, text: [pack.id, packName(state, pack.id), pack.description, ...pack.tags].join(' ').toLowerCase()
                }));
                for (const pack of [...modelPacks, ...atlasPacks, ...presentationPacks]) {
                    for (const asset of pack.assets) {
                        const group = pack.kind === 'audio' ? 'audio:' + asset.category
                            : pack.kind === 'model3d' ? '3d:' + asset.category : '';
                        const label = pack.kind === 'audio' ? t('game_maker.sound_category_' + asset.category) : '';
                        const text = [asset.id, asset.name, asset.description, label, ...(asset.tags || [])].join(' ').toLowerCase();
                        index.push({ pack, asset, group, text });
                    }
                }
            }

            function cardMarkup({ pack, asset }) {
                if (!asset) return `<article class="gm-asset-card" role="listitem">
                    <button type="button" data-pack="${esc(pack.id)}"><img src="${esc(state.api.assetPackImageURL(pack.id))}" alt="" loading="lazy">
                    <strong>${esc(packName(state, pack.id))}</strong></button><label><input type="checkbox" aria-label="${esc(packName(state, pack.id) + ': ' + t('game_maker.assets_use_next'))}" data-select-pack="${esc(pack.id)}" ${selected().includes(pack.id) ? 'checked' : ''}>
                        ${esc(t('game_maker.assets_use_next'))}</label></article>`;
                if (pack.kind === 'model3d' || pack.kind === 'sprite2d') {
                    const selected=(state.selectedAssetSelections||[]).some(a=>a.pack_id===pack.id&&a.asset_id===asset.id)||(pack.id==='aurago-low-poly'&&(state.selectedModelAssetIDs||[]).includes(asset.id));
                    const thumb=`<img src="${esc(state.api.assetPackFileURL(pack.id,asset.preview))}" alt="" loading="lazy" ${pack.manifest_schema===2?'style="image-rendering:pixelated"':''}>`;
                    return `<article class="gm-asset-card gm-model-card" role="listitem"><button type="button" data-entry="${esc(asset.id)}" data-entry-pack="${esc(pack.id)}">${thumb}<strong>${esc(asset.name)}</strong></button><label><input type="checkbox" data-select-entry="${esc(asset.id)}" data-entry-pack="${esc(pack.id)}" aria-label="${esc(asset.name+': '+t('game_maker.assets_use_next'))}" ${selected?'checked':''}>${esc(t('game_maker.assets_use_next'))}</label></article>`;
                }
                const selectedFX = state.selectedPresentation;
                // Visual effects and sounds can share an ID (e.g. fire or teleport).
                const checked = pack.kind === 'audio'
                    ? selectedFX?.sounds?.some(binding => binding.sound === asset.id)
                    : selectedFX?.environment === asset.id || selectedFX?.effects?.includes(asset.id);
                return `<article class="gm-asset-card" role="listitem"><button type="button" data-presentation="${esc(asset.id)}" data-presentation-pack="${esc(pack.id)}"><span style="font:48px system-ui;color:${pack.kind==='audio'?'#d6a7ff':'#6bddd5'};height:80px;display:grid;place-items:center" aria-hidden="true">${pack.kind==='audio'?'♪':'≋'}</span><strong>${esc(asset.name)}</strong></button><label><input type="checkbox" aria-label="${esc(asset.name + ": " + t('game_maker.assets_use_next'))}" data-select-presentation="${esc(asset.id)}" data-presentation-pack="${esc(pack.id)}" ${checked ? 'checked' : ''}>${esc(t('game_maker.assets_use_next'))}</label></article>`;
            }

            function paintWindow() {
                scrollFrame = 0;
                if (!current()) return;
                const count = results.length;
                // Two columns. Keep a buffer on each side so tabbing and smooth
                // scrolling can advance before the next row is painted.
                const virtual = count > 100;
                const stride = 252;
                const first = virtual ? Math.max(0, Math.floor(cards.scrollTop / stride) - 3) * 2 : 0;
                const end = virtual ? Math.min(count, 2 * (Math.ceil((cards.scrollTop + cards.clientHeight) / stride) + 4)) : count;
                if (first === windowStart && end === windowEnd) return;
                windowStart = first;
                windowEnd = end;
                const spacer = rows => rows ? `<div aria-hidden="true" style="grid-column:1/-1;height:${rows * stride - 8}px"></div>` : '';
                const active = typeof document === 'undefined' ? null : document.activeElement;
                const position = active?.closest('.gm-asset-card')?.getAttribute('aria-posinset');
                const focus = position && cards.contains(active) ? active.tagName : '';
                const content = results.slice(first, end).map((item, i) => cardMarkup(item)
                    .replace('role="listitem"', `role="listitem" aria-posinset="${first+i+1}" aria-setsize="${count}"`)).join('');
                cards.classList?.toggle('is-windowed', virtual);
                cards.innerHTML = count ? spacer(first / 2) + content + spacer(Math.ceil((count - end) / 2))
                    : `<p>${esc(t('game_maker.assets_no_results'))}</p>`;
                if (focus) cards.querySelector(`[aria-posinset="${position}"] ${focus}`)?.focus({ preventScroll: true });
            }

            function scheduleWindow() {
                if (!scrollFrame) scrollFrame = requestAnimationFrame(paintWindow);
            }

            function renderCards() {
                if (searchTimer) clearTimeout(searchTimer);
                searchTimer = 0;
                appliedQuery = search.value.trim().toLowerCase();
                results = index.filter(({pack, group, text}) =>
                    (kind.value === 'all' || kind.value === pack.kind) &&
                    (!category.value || category.value === pack.id || category.value === group) &&
                    text.includes(appliedQuery));
                cards.scrollTop = 0;
                windowStart = -1;
                paintWindow();
            }
            cards.addEventListener('scroll', scheduleWindow, { passive: true, signal: abort.signal });
            const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(scheduleWindow) : null;
            resize?.observe(cards);
            abort.signal.addEventListener('abort', () => {
                resize?.disconnect();
                if (searchTimer) clearTimeout(searchTimer);
                if (scrollFrame) cancelAnimationFrame(scrollFrame);
                manifests.clear();
            }, { once: true });

            async function showPack(id) {
                viewerCleanup?.(); viewerCleanup = null;
                const requestID = ++detailID;
                detail.innerHTML = `<p role="status">${esc(t('game_maker.loading'))}</p>`;
                try {
                    const pack = await state.api.assetPack(id, { signal: abort.signal });
                    if (!current() || detailID !== requestID) return;
                    detail.innerHTML = `<h3>${esc(packName(state, id))}</h3><p>${esc(pack.description)}</p>
                        <div class="gm-asset-stage is-checker" data-asset-stage><img class="gm-asset-sheet" src="${esc(state.api.assetPackImageURL(id))}" alt="${esc(packName(state, id))}">
                            <canvas width="256" height="256" data-asset-canvas aria-label="${esc(t('game_maker.assets_preview'))}"></canvas></div>
                        <label>${esc(t('game_maker.assets_background'))}<select data-asset-background>
                            <option value="checker">${esc(t('game_maker.assets_checker'))}</option><option value="white">${esc(t('game_maker.assets_white'))}</option>
                            <option value="dark">${esc(t('game_maker.assets_dark'))}</option></select></label>
                        ${(pack.assemblies || []).length ? `<label>${esc(t('game_maker.assets_assembly'))}<select data-asset-assembly><option value="">${esc(t('game_maker.assets_individual'))}</option>${pack.assemblies.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select></label>` : ''}
                        <label>${esc(t('game_maker.assets_sprite'))}<select data-asset-sprite>${pack.assets.map(asset => `<option value="${esc(asset.id)}">${esc(asset.name)}</option>`).join('')}</select></label>
                        <p data-asset-description></p><label>${esc(t('game_maker.assets_animation'))}<select data-asset-animation><option value="">${esc(t('game_maker.assets_still'))}</option>
                            ${pack.animations.map(a => `<option value="${esc(a.id)}">${esc(a.id)}</option>`).join('')}</select></label>
                        <div class="gm-asset-playback"><button type="button" data-asset-play>${esc(t('game_maker.assets_play'))}</button>
                            <button type="button" data-asset-stop>${esc(t('game_maker.assets_pause'))}</button><span data-asset-frame></span></div>`;
                    const ctx = detail.querySelector('[data-asset-canvas]').getContext('2d');
                    ctx.imageSmoothingEnabled = false;
                    const image = detail.querySelector('.gm-asset-sheet'), spriteSelect = detail.querySelector('[data-asset-sprite]');
                    const animationSelect = detail.querySelector('[data-asset-animation]');
                    const assemblySelect = detail.querySelector('[data-asset-assembly]');
                    const loaded = image.decode();
                    const clips = new Map(pack.animations.map(a => [a.id, previewClip(a)]));
                    const description = detail.querySelector('[data-asset-description]');
                    const frameLabel = detail.querySelector('[data-asset-frame]');
                    let assembly, clip, sprite;
                    function draw(position, step) {
                        if (!current() || detailID !== requestID) return;
                        ctx.clearRect(0, 0, 256, 256);
                        if (!assembly) {
                            const index = clip ? clip.frames[position] : sprite.frames[0];
                            const frame = pack.frames[index];
                            ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, 0, 0, 256, 256);
                            frameLabel.textContent = t('game_maker.assets_frame') + ' ' + index;
                            return;
                        }
                        const scale = 256 / Math.max(assembly.width, assembly.height);
                        const left = (256 - assembly.width * scale) / 2, top = (256 - assembly.height * scale) / 2;
                        for (const part of assembly.parts) {
                            const animation = clips.get(part.animation_id);
                            let index = part.frame;
                            if (animation) {
                                const offset = Math.floor(step * animation.frame_rate / clip.frame_rate);
                                const length = animation.frames.length;
                                index = animation.frames[animation.repeat === -1 || offset < length * (animation.repeat + 1)
                                    ? offset % length : length - 1];
                            }
                            const frame = pack.frames[index];
                            ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h,
                                left + part.x * scale, top + part.y * scale, frame.w * scale, frame.h * scale);
                        }
                        frameLabel.textContent = assembly.width + ' × ' + assembly.height;
                    }
                    const player = previewPlayer(ctx.canvas, draw, () => helpers.modalError(layer, t('game_maker.assets_load_failed')));
                    viewerCleanup = player.dispose;
                    function select(autoplay) {
                        assembly = pack.assemblies?.find(a => a.id === assemblySelect?.value);
                        clip = assembly ? assembly.parts.map(p => clips.get(p.animation_id)).find(Boolean) : clips.get(animationSelect.value);
                        if (!assembly && clip) spriteSelect.value = clip.asset_id;
                        sprite = pack.assets.find(a => a.id === spriteSelect.value);
                        description.textContent = (assembly || sprite).description;
                        player.select(clip, loaded, autoplay);
                    }
                    function chooseSprite() {
                        if (assemblySelect) assemblySelect.value = '';
                        animationSelect.value = pack.animations.find(a => a.asset_id === spriteSelect.value)?.id || '';
                        select(false);
                    }
                    detail.querySelector('[data-asset-background]').addEventListener('change', event => { detail.querySelector('[data-asset-stage]').className = 'gm-asset-stage is-' + event.target.value; });
                    spriteSelect.addEventListener('change', chooseSprite);
                    animationSelect.addEventListener('change', () => {
                        if (assemblySelect) assemblySelect.value = '';
                        select(true);
                    });
                    assemblySelect?.addEventListener('change', () => {
                        if (!assemblySelect.value) { chooseSprite(); return; }
                        animationSelect.value = '';
                        select(true);
                    });
                    detail.querySelector('[data-asset-play]').addEventListener('click', player.play);
                    detail.querySelector('[data-asset-stop]').addEventListener('click', player.pause);
                    if (assemblySelect) {
                        assemblySelect.value = pack.assemblies[0].id;
                        select(false);
                    } else chooseSprite();
                } catch (error) { const message = reportedError(state, error); if (message && current() && detailID === requestID) helpers.modalError(layer, message); }
            }
            function manifest(id) {
                if (!manifests.has(id)) {
                    const request = state.api.modelPack(id, { signal: abort.signal }).catch(error => {
                        manifests.delete(id);
                        throw error;
                    });
                    manifests.set(id, request);
                }
                return manifests.get(id);
            }

            async function showEntry(packID, id) {
                const request = ++detailID;
                viewerCleanup?.();
                viewerCleanup = null;
                detail.innerHTML = `<p role="status">${esc(t('game_maker.loading'))}</p>`;
                try {
                    const pack = await manifest(packID);
                    if (!current() || request !== detailID) return;
                    const asset = pack.assets.find(item => item.id === id);
                    if (!asset) throw new Error(t('game_maker.assets_load_failed'));
                    if (pack.kind === 'model3d') viewerCleanup = window.GameMakerStudioModels.mount(state, detail, pack, asset);
                    else if (pack.kind === 'sprite2d') viewerCleanup = mountAtlas(state, detail, pack, asset);
                    else {
                        const dependencies = [pack];
                        const sounds = presentationPacks.find(p => p.kind === 'audio');
                        if (pack.kind === 'effect' && asset.sounds?.length && sounds) dependencies.push(await manifest(sounds.id));
                        if (!current() || request !== detailID) return;
                        viewerCleanup = mountPresentation(state, detail, pack, asset, dependencies);
                    }
                } catch (error) {
                    const message = reportedError(state, error);
                    if (current() && request === detailID && message) detail.textContent = message;
                }
            }

            cards.addEventListener('click', event => {
                const effect=event.target.closest('[data-presentation]');
                if (effect) return showEntry(effect.dataset.presentationPack, effect.dataset.presentation);
                const entry = event.target.closest('[data-entry]');
                if (entry) { showEntry(entry.dataset.entryPack,entry.dataset.entry); return; }
                const button = event.target.closest('[data-pack]'); if (button) showPack(button.dataset.pack);
            });
            cards.addEventListener('change', event => {
                const presentationID=event.target.dataset.selectPresentation;
                if(presentationID){
                    const pack=presentationPacks.find(p=>p.id===event.target.dataset.presentationPack),asset=pack?.assets.find(a=>a.id===presentationID);if(!asset)return;
                    const p=state.selectedPresentation||={effects:[],sounds:[],quality:'auto'};
                    if (pack.kind === 'audio') {
                        if (event.target.checked && p.sounds.length >= soundSelectionLimit) {
                            event.target.checked = false;
                            helpers.modalError(layer, t('game_maker.sound_limit'));
                            return;
                        }
                        p.sounds = p.sounds.filter(s => s.sound !== asset.id);
                        if (event.target.checked) p.sounds.push({event: soundEvent(asset), sound: asset.id});
                    }
                    else if(asset.category==='environment'){p.environment=event.target.checked?asset.id:''}
                    else {p.effects=p.effects.filter(id=>id!==asset.id);if(event.target.checked)p.effects.push(asset.id)}
                    if(p.effects.length>32){p.effects.pop();helpers.modalError(layer,t('game_maker.effect_limit'))}
                    if(!p.environment&&!p.effects.length&&!p.sounds.length)state.selectedPresentation=null;
                    windowStart = -1;
                    paintWindow();
                    updateSelection(state);
                    return;
                }
                const assetID = event.target.dataset.selectEntry, packID=event.target.dataset.entryPack;
                if (assetID) {
                    const pack=[...modelPacks,...atlasPacks].find(p=>p.id===packID);
                    if (!pack?.assets.some(a=>a.id===assetID)) return;
                    const chosen = state.selectedAssetSelections || [];
                    if (event.target.checked && chosen.length+(state.selectedModelAssetIDs||[]).length >= 64) {
                        event.target.checked = false; helpers.modalError(layer, t('game_maker.model_limit')); return;
                    }
                    state.selectedAssetSelections=chosen.filter(a=>a.pack_id!==packID||a.asset_id!==assetID);
                    if(packID==='aurago-low-poly')state.selectedModelAssetIDs=(state.selectedModelAssetIDs||[]).filter(id=>id!==assetID);
                    if(event.target.checked)state.selectedAssetSelections.push({pack_id:packID,asset_id:assetID});
                    state.selectedAssetDimensions ||= {};state.selectedAssetDimensions[packID]=pack.kind==='model3d'?'3d':'2d';
                    updateSelection(state); return;
                }
                const id = event.target.dataset.selectPack;
                if (!id || !packs.some(p => p.id === id)) return;
                state.selectedAssetPackIDs = event.target.checked ? [...new Set([...selected(), id])] : selected().filter(value => value !== id);
                updateSelection(state);
            });
            const formaHost = layer.querySelector('[data-gm-forma-picker]');
            const mainHost = layer.querySelector('.gm-assets-workspace');
            function filterSoundCategories() {
                if (!presentationPacks.some(pack => pack.kind === 'audio')) return;
                for (const option of category.options) {
                    if (!option.value) continue;
                    const group = option.value.startsWith('audio:');
                    option.hidden = kind.value === 'audio' ? !group : group && kind.value !== 'all';
                }
            }
            function showAssetKind() {
                const showForma = kind.value === 'forma' && formaAvailable;
                if (formaAvailable) {
                    mainHost.hidden = showForma;
                    formaHost.hidden = !showForma;
                    search.hidden = showForma;
                    category.hidden = showForma;
                }
                category.value = '';
                filterSoundCategories();
                formaCleanup?.();
                formaCleanup = showForma ? window.GameMakerStudioForma.mount(state, formaHost, () => updateSelection(state)) : null;
                if (showForma) { ++detailID; viewerCleanup?.(); viewerCleanup = null; }
                else renderCards();
            }
            layer.querySelector('[data-clear-selection]').addEventListener('click', () => {
                clearSelection(state);
                if (kind.value === 'forma') showAssetKind();
                else renderCards();
            });
            kind.addEventListener('change', showAssetKind);
            search.addEventListener('input', () => {
                clearTimeout(searchTimer);
                if (search.value.trim().toLowerCase() === appliedQuery) return;
                searchTimer = setTimeout(renderCards, 100);
            });
            category.addEventListener('change', renderCards);
            // The catalog is the whole browser: when it fails, the filters have
            // nothing to filter and the pane must say so instead of waiting.
            function showCatalogError(message) {
                if (!current()) return;
                toolbar.hidden = true;
                cards.hidden = true;
                detail.hidden = true;
                const workspace = layer.querySelector('.gm-assets-workspace');
                workspace.querySelector('[data-asset-error]')?.remove();
                workspace.insertAdjacentHTML('beforeend', `<div class="gm-assets-error" data-asset-error role="alert"><p>${esc(message)}</p>
                    <button type="button" data-asset-retry>${esc(t('game_maker.retry'))}</button></div>`);
                workspace.querySelector('[data-asset-retry]').addEventListener('click', () => {
                    workspace.querySelector('[data-asset-error]')?.remove();
                    cards.hidden = false;
                    detail.hidden = false;
                    detail.innerHTML = `<p role="status">${esc(t('game_maker.loading'))}</p>`;
                    toolbar.hidden = false;
                    loadCatalog();
                });
            }
            function loadCatalog() {
                packs = []; modelPacks = []; atlasPacks = []; presentationPacks = [];
                category.innerHTML = `<option value="">${esc(t('game_maker.assets_all'))}</option>`;
                return state.api.assetPacks({ signal: abort.signal }).then(body => {
                    if (!current()) return;
                    packs = body.packs;
                    category.innerHTML += packs.filter(p => p.kind === 'sprite2d').map(p => `<option value="${esc(p.id)}">${esc(packName(state, p.id))}</option>`).join('');
                    modelPacks = packs.filter(pack => pack.kind === 'model3d');
                    atlasPacks = packs.filter(pack => pack.manifest_schema === 2);
                    presentationPacks = packs.filter(pack => ['effect','audio'].includes(pack.kind));
                    for (const pack of presentationPacks) {
                        category.add(new Option(t('game_maker.asset_kind_' + pack.kind), pack.id));
                    }
                    indexCards();
                    for (const pack of presentationPacks.filter(p => p.kind === 'audio')) {
                        for (const group of new Set(pack.assets.map(asset => asset.category))) {
                            const label = t('game_maker.asset_kind_audio') + ' · ' + t('game_maker.sound_category_' + group);
                            category.add(new Option(label, 'audio:' + group));
                        }
                    }
                    for (const pack of modelPacks) {
                        const title=packName(state,pack.id);
                        category.innerHTML += `<option value="${esc(pack.id)}">${esc(title.startsWith('game_maker.')?pack.name:title)}</option>`;
                    }
                    for(const cat of new Set(modelPacks.flatMap(p=>p.assets.map(a=>a.category)))){
                        const key='game_maker.model_category_'+({people:'humans',nature:'vegetation',harbor:'architecture',coast:'landscape',equipment:'props'}[cat]||cat),translated=t(key);
                        category.innerHTML+=`<option value="${esc('3d:'+cat)}">${esc(t('game_maker.asset_kind_model3d'))} · ${esc(translated===key?cat:translated)}</option>`;
                    }
                    filterSoundCategories();
                    pruneUnknownSelection(state, packs, modelPacks, atlasPacks, presentationPacks);
                    if (kind.value === 'forma') return;
                    if (state.project?.dimension === '3d' && modelPacks.length && ['all', 'model3d'].includes(kind.value)) category.value = modelPacks[0].id;
                    updateSelection(state);
                    renderCards();
                    const first=modelPacks.find(p=>p.id===category.value);
                    if(first?.assets.length)showEntry(first.id,first.assets[0].id);
                    else if (packs.some(p=>p.kind==='sprite2d'&&p.manifest_schema!==2)) showPack(packs.find(p => p.kind === 'sprite2d'&&p.manifest_schema!==2).id);
                    else if(atlasPacks[0]?.assets.length)showEntry(atlasPacks[0].id,atlasPacks[0].assets[0].id);
                }).catch(error => { const message = reportedError(state, error); if (message && current()) showCatalogError(message); });
            }
            loadCatalog();
        });
    }
    // Wait for the selected images and advance at most one pose per paint.
    // Long tasks and hidden tabs must never skip over part of a movement.
    function previewPlayer(canvas, paint, failed) {
        let generation = 0, pending = 0, ready = false, playing = false, visible = true;
        let count = 1, interval = 0, limit = 0, step = 0, next = 0;

        function redraw() {
            if (ready) paint(step % count, step);
        }
        function tick(now) {
            if (now >= next) {
                if (step + 1 >= limit) {
                    playing = false;
                    pending = 0;
                    return;
                }
                step++;
                redraw();
                next = Math.max(next + interval, now + interval / 2);
            }
            pending = requestAnimationFrame(tick);
        }
        function sync() {
            cancelAnimationFrame(pending);
            pending = 0;
            if (ready && visible && !document.hidden && playing && count > 1) {
                next = performance.now() + interval;
                pending = requestAnimationFrame(tick);
            }
        }
        async function select(clip, loaded, autoplay = false) {
            const id = ++generation;
            ready = false;
            playing = autoplay;
            step = 0;
            count = clip?.frames.length || 1;
            limit = clip?.repeat === -1 ? Infinity : count * ((clip?.repeat || 0) + 1);
            interval = 1000 / (clip?.frame_rate || 1);
            sync();
            try {
                await loaded;
                if (id !== generation) return;
                ready = true;
                redraw();
                sync();
            } catch (error) {
                if (id === generation) failed(error);
            }
        }
        const observer = new IntersectionObserver(entries => {
            visible = entries[0].isIntersecting;
            sync();
        });
        observer.observe(canvas);
        document.addEventListener('visibilitychange', sync);
        return {
            select, redraw,
            get playing() { return playing; },
            play() {
                if (playing) return;
                if (step + 1 >= limit) { step = 0; redraw(); }
                playing = true;
                sync();
            },
            pause() { playing = false; sync(); },
            dispose() {
                generation++;
                ready = false;
                sync();
                observer.disconnect();
                document.removeEventListener('visibilitychange', sync);
            }
        };
    }

    function previewClip(clip) {
        if (!clip?.yoyo || clip.frames.length < 3) return clip;
        return { ...clip, frames: [...clip.frames, ...clip.frames.slice(1, -1).reverse()] };
    }

    function mountAtlas(state,host,pack,asset) {
        const {esc,t}=state.context,abort=new AbortController();
        let disposed = false;
        const pages=new Map(),urls=[],clips=pack.animations.filter(a=>a.asset_id===asset.id);
        host.innerHTML=`<h3>${esc(asset.name)}</h3><p>${esc(asset.description)}</p><div class="gm-asset-stage"><canvas width="384" height="384" style="width:100%;max-width:384px;image-rendering:pixelated"></canvas></div><div class="gm-model-controls"><label>${esc(t('game_maker.assets_direction'))}<select data-direction>${asset.directions.map(d=>`<option>${esc(d.id)}</option>`).join('')}</select></label><label>${esc(t('game_maker.assets_animation'))}<select data-action>${[...new Set(clips.map(c=>c.action))].map(a=>`<option>${esc(a)}</option>`).join('')}</select></label><button data-play>${esc(t('game_maker.assets_play'))}</button><button data-pause>${esc(t('game_maker.assets_pause'))}</button>${asset.view==='isometric'?`<label>${esc(t('game_maker.assets_elevation'))}<input data-elevation type="range" min="0" max="3" step="1" value="0"></label>`:''}</div><p data-status role="status"></p>`;
        const canvas=host.querySelector('canvas'),ctx=canvas.getContext('2d'),direction=host.querySelector('[data-direction]'),action=host.querySelector('[data-action]'),status=host.querySelector('[data-status]');
        const controls=host.querySelector('.gm-model-controls');
        for(const layer of asset.layers||[])controls.insertAdjacentHTML('beforeend',`<label><input type="checkbox" data-layer="${esc(layer.id)}" checked>${esc(t('game_maker.asset_layer_'+layer.id))}</label>`);
        controls.insertAdjacentHTML('beforeend',`<label>${esc(t('codeStudio.zoomIn'))}<select data-zoom><option value="1">1×</option><option value="2">2×</option><option value="3">3×</option></select></label>`);
        const zoom = host.querySelector('[data-zoom]');
        const frames = new Map(pack.frames.map(f => [f.id, f]));
        const images = new Map();
        let sequence, layers;
        function page(name) {
            if (!pages.has(name)) pages.set(name, (async () => {
                const res = await fetch(state.api.assetPackFileURL(pack.id, name), {signal: abort.signal});
                if (!res.ok) throw Error(t('game_maker.assets_load_failed'));
                const blob = await res.blob();
                if (disposed) return;
                const url = URL.createObjectURL(blob);
                urls.push(url);
                const image = new Image();
                image.src = url;
                await image.decode();
                if (!disposed) images.set(name, image);
            })().catch(error => {
                pages.delete(name);
                throw error;
            }));
            return pages.get(name);
        }
        function draw(position) {
            const f = sequence[position];
            ctx.clearRect(0, 0, 384, 384);
            ctx.imageSmoothingEnabled = false;
            ctx.save();
            const z = Number(zoom.value);
            ctx.translate(192, 240);
            ctx.scale(z, z);
            ctx.translate(-192, -240);
            const elevation = Number(host.querySelector('[data-elevation]')?.value || 0);
            const iso = asset.view === 'isometric';
            if (iso) {
                ctx.strokeStyle = '#6b7c90';
                ctx.lineWidth = 1;
                for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) {
                    const sx = 192 + (x - y) * 64, sy = 270 + (x + y) * 32;
                    ctx.beginPath();
                    ctx.moveTo(sx, sy - 32);
                    ctx.lineTo(sx + 64, sy);
                    ctx.lineTo(sx, sy + 32);
                    ctx.lineTo(sx - 64, sy);
                    ctx.closePath();
                    ctx.stroke();
                }
            }
            const scale = iso ? 1 : Math.max(1, Math.floor(320 / Math.max(f.width, f.height)));
            const x = Math.round(iso ? 192 - f.width * asset.origin.x : (384 - f.width * scale) / 2);
            const y = Math.round(iso ? 270 - f.height * asset.origin.y - elevation * 32 : (384 - f.height * scale) / 2);
            function paint(frame) {
                ctx.drawImage(images.get(frame.atlas), frame.x, frame.y, frame.width, frame.height,
                    x, y, frame.width * scale, frame.height * scale);
            }
            paint(f);
            for (const layer of layers) if (layer.input.checked) paint(layer.frame);
            ctx.restore();
            status.textContent = `${asset.view} · ${f.width} × ${f.height} · ${t('game_maker.assets_frame')} ${position + 1}/${sequence.length}`;
        }
        const player = previewPlayer(canvas, draw, error => {
            const message = reportedError(state, error);
            if (message) status.textContent = message;
        });
        function select() {
            const clip = previewClip(clips.find(c => c.action === action.value && c.direction === direction.value));
            sequence = (clip?.frames || [asset.frames[0]]).map(id => frames.get(id));
            layers = (asset.layers || []).map(layer => ({
                frame: frames.get(layer.frames[direction.value]),
                input: host.querySelector(`[data-layer="${CSS.escape(layer.id)}"]`)
            }));
            const names = new Set([...sequence, ...layers.map(layer => layer.frame)].map(f => f.atlas));
            player.select(clip, Promise.all([...names].map(page)), player.playing);
        }
        zoom.onchange = player.redraw;
        for (const input of host.querySelectorAll('[data-layer]')) input.onchange = player.redraw;
        direction.onchange = action.onchange = select;
        host.querySelector('[data-play]').onclick = player.play;
        host.querySelector('[data-pause]').onclick = player.pause;
        host.querySelector('[data-elevation]')?.addEventListener('input', player.redraw, {signal: abort.signal});
        select();
        return () => {
            disposed = true;
            abort.abort();
            player.dispose();
            for (const url of urls) URL.revokeObjectURL(url);
            pages.clear();
            images.clear();
        };
    }
    function soundEvent(a) {
        if(a.loop)return a.id==='engine'?'engine':'ambient';
        if(a.id.startsWith('step-'))return 'step';
        if(a.id.startsWith('ui-'))return 'ui';
        if(['pistol','rifle','shotgun','laser','bow-shot','fireball'].includes(a.id))return 'shot';
        if(a.id.startsWith('impact-')||a.id.startsWith('explosion-')||['arrow-hit','shield-block','glass-break','frost-shatter'].includes(a.id))return 'hit';
        return {jump:'jump','double-jump':'jump',land:'land',respawn:'respawn',reload:'reload','water-splash':'splash',pickup:'pickup','power-up':'pickup',victory:'win',defeat:'lose'}[a.id]||'interact';
    }
    function mountPresentation(state,host,pack,asset,packs) {
        const {esc,t}=state.context,abort=new AbortController();let disposed=false,fx,engine,renderer,frame=0,last=0,playing=true,visible=true,invalidate=()=>{},observer,visibility,mesh,owned=[],cleanupEngine=()=>{};
        host.innerHTML=`<h3>${esc(asset.name)}</h3><p>${esc(asset.description)}</p><div class="gm-model-stage" data-fx-stage tabindex="0" aria-label="${esc(asset.name)}"></div><div class="gm-model-controls"><label>${esc(t('game_maker.effect_dimension'))}<select data-fx-dimension><option>2d</option><option selected>3d</option></select></label><label>${esc(t('game_maker.effect_quality'))}<select data-fx-quality>${['auto','low','medium','high'].map(v=>`<option value="${v}">${esc(t('game_maker.quality_'+v))}</option>`).join('')}</select></label><button type="button" data-fx-play>${esc(t('game_maker.assets_play'))}</button><button type="button" data-fx-pause>${esc(t('game_maker.assets_pause'))}</button></div><div data-fx-parameters class="gm-model-controls"></div><p data-fx-status role="status"></p>`;
        const stage=host.querySelector('[data-fx-stage]'),status=host.querySelector('[data-fx-status]'),dimension=host.querySelector('[data-fx-dimension]');stage.style.position='relative';
        const options={...asset.defaults};for(const [key,val] of Object.entries(options)){
            if(!['number','boolean','string'].includes(typeof val))continue;
            const label=document.createElement('label');label.textContent=t('game_maker.effect_param_'+key);const input=document.createElement('input');input.type=typeof val==='boolean'?'checkbox':typeof val==='number'?'number':'color';input.value=String(val);input.checked=!!val;input.step='0.1';input.style.width='90px';label.append(input);host.querySelector('[data-fx-parameters]').append(label);input.addEventListener('change',()=>{options[key]=typeof val==='boolean'?input.checked:typeof val==='number'?Number(input.value):input.value;try{fx?.set(asset.id,options)}catch(e){const message=reportedError(state,e);if(message)status.textContent=message}},{signal:abort.signal});
        }
        if(pack.kind==='audio'){
            dimension.closest('label').hidden=true;host.querySelector('[data-fx-quality]').closest('label').hidden=true;stage.style.cssText+=';display:grid;place-items:center';
            const audio=document.createElement('audio');audio.controls=true;audio.preload='none';audio.loop=asset.loop;audio.src=state.api.assetPackFileURL(pack.id,asset.files[0].file);stage.append(audio);
            audio.onerror=()=>{if(!disposed)status.textContent=t('game_maker.assets_load_failed')};
            const label=document.createElement('label');label.textContent=t('game_maker.sound_event');const select=document.createElement('select');for(const id of ['step','jump','land','shot','reload','hit','respawn','pickup','win','lose','splash','interact','engine','ui','ambient'])select.add(new Option(t('game_maker.sound_event_'+id),id));select.value=state.selectedPresentation?.sounds.find(s=>s.sound===asset.id)?.event||soundEvent(asset);label.append(select);host.querySelector('[data-fx-parameters]').append(label);select.onchange=()=>{const binding=state.selectedPresentation?.sounds.find(s=>s.sound===asset.id);if(binding)binding.event=select.value};
            host.querySelector('[data-fx-play]').onclick=()=>audio.play().catch(e=>{const message=reportedError(state,e);if(message)status.textContent=message});host.querySelector('[data-fx-pause]').onclick=()=>audio.pause();
            const duration=asset.duration<1 ? Math.round(asset.duration*1000)+' ms' : asset.duration.toFixed(1)+' s';
            status.textContent=`WAV · 48 kHz · PCM 16 · ${duration} · ${asset.provenance?.license||'MIT'}`;
            document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.pause()},{signal:abort.signal});visibility=new IntersectionObserver(entries=>{if(!entries[0].isIntersecting)audio.pause()});visibility.observe(stage);
            return()=>{disposed=true;abort.abort();visibility.disconnect();audio.pause();audio.removeAttribute('src');audio.load()};
        }
        const effectPack=packs.find(p=>p.kind==='effect'),sounds=packs.find(p=>p.kind==='audio');
        const ids=new Set([asset.id,...(asset.effects||[])]),config={effects:effectPack.assets.filter(a=>ids.has(a.id)),sounds:(sounds?.assets||[]).filter(a=>(asset.sounds||[]).includes(a.id)),environment:asset.category==='environment'?asset.id:'',quality:'auto',base:state.api.assetPackFileURL('aurago-sounds','')};
        function stop(){cancelAnimationFrame(frame);frame=0;last=0;observer?.disconnect();fx?.dispose();fx=null;cleanupEngine();engine=null;renderer=null;mesh=null;invalidate=()=>{};cleanupEngine=()=>{};stage.replaceChildren()}
        let revision=0;
        async function start(){
            const rev=++revision;stop();status.textContent=t('game_maker.loading');
            try{
                const dim=dimension.value,runtime=await import(state.api.assetPackFileURL('runtime','aurago-effects-'+dim+'-1.js'));if(disposed||revision!==rev)return;
                const ready=adapter=>{if(disposed||revision!==rev){adapter.dispose();return}fx=runtime.createPresentation({adapter,config,root:stage,controls:false,report:e=>status.textContent=String(e)});status.textContent=t('game_maker.effect_trigger');trigger();};
                if(dim==='3d'){
                    const A=await import(state.api.assetPackFileURL('runtime','aurago-three-assets-1.js'));if(disposed||revision!==rev)return;const T=A.THREE,scene=new T.Scene(),camera=new T.PerspectiveCamera(48,1,.05,450),sun=new T.DirectionalLight(0xffecd0,3),ambient=new T.HemisphereLight(0xccefff,0x324337,2);scene.add(sun,ambient);sun.position.set(5,15,8);camera.position.set(8,6,12);camera.lookAt(0,1,0);renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.toneMapping=T.ACESFilmicToneMapping;stage.append(renderer.domElement);
                    const ground=new T.Mesh(asset.id.startsWith('water-')||asset.id==='coast'?new T.CircleGeometry(3,32):new T.PlaneGeometry(80,80),new T.MeshStandardMaterial({color:0x465d50}));ground.rotation.x=-Math.PI/2;scene.add(ground);mesh=new T.Mesh(new T.BoxGeometry(2,2,2),new T.MeshStandardMaterial({color:0x789fbe}));mesh.position.y=1;scene.add(mesh);owned=[ground,mesh];
                    const adapter=runtime.createThreeAdapter({scene,camera,renderer,sun,ambient});adapter.registerSurface(ground,{kind:'ground'});ready(adapter);
                    observer=new ResizeObserver(()=>{const w=stage.clientWidth,h=stage.clientHeight;if(w&&h){renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();fx?.resize();invalidate()}});observer.observe(stage);
                    cleanupEngine=()=>{owned.forEach(o=>{o.geometry.dispose();o.material.dispose()});renderer.dispose();renderer.forceContextLoss()};
                    const draw=now=>{frame=0;if(disposed||revision!==rev||!visible||document.hidden)return;const dt=last?Math.min(.05,(now-last)/1000):0;last=now;if(playing&&!document.hidden)fx?.update(dt);fx?.render();if(playing)frame=requestAnimationFrame(draw)};invalidate=()=>{if(!frame&&!disposed&&visible&&!document.hidden)frame=requestAnimationFrame(draw)};invalidate();
                }else{
                    if(!window.Phaser){window.__gmPhaserLoad||=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=state.api.assetPackFileURL('runtime','phaser-4.3.0.min.js');script.onload=resolve;script.onerror=()=>{window.__gmPhaserLoad=null;reject(Error(t('game_maker.assets_load_failed')))};document.head.append(script)});await window.__gmPhaserLoad}
                    if(disposed||revision!==rev)return;
                    engine=new Phaser.Game({type:Phaser.AUTO,parent:stage,width:720,height:420,backgroundColor:'#15222f',scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH},scene:{create(){const ground=this.add.rectangle(360,390,720,60,0x46624c),roof=this.add.rectangle(210,220,230,16,0x9d7552);mesh=this.add.rectangle(480,345,60,60,0x789fbe);const adapter=runtime.createPhaserAdapter({scene:this,view:'side',report:e=>status.textContent=String(e)});adapter.registerSurface(ground,{kind:'ground'});adapter.registerSurface(roof,{kind:'roof'});ready(adapter)},update(_,dt){if(playing)fx?.update(Math.min(.05,dt/1000))}}});cleanupEngine=()=>engine.destroy(true);
                }
            }catch(e){const message=reportedError(state,e);if(!disposed&&revision===rev&&message)status.textContent=message}
        }
        let releaseObject;
        function trigger(){if(!fx)return;playing=true;last=0;fx.setPaused(false);engine?.loop.wake();invalidate();const position=dimension.value==='3d'?asset.id==='blood-pool'||asset.id==='water-ripple'?[2,.01,1]:[0,1.2,1.01]:[480,320,0];if(['hologram','dissolve','hit-flash'].includes(asset.id)&&mesh){releaseObject?.();releaseObject=fx.applyObject(mesh,asset.id,options)}else if(asset.category!=='environment'){if(['fire','smoke','embers','engine-trail'].includes(asset.id))fx.set(asset.id,{...options,position});fx.emit(asset.id,{...options,position,normal:dimension.value==='3d'?(asset.id==='blood-decal'?[0,0,1]:[0,1,0]):[0,-1,0]})}}
        host.querySelector('[data-fx-play]').onclick=trigger;stage.addEventListener('pointerdown',trigger,{signal:abort.signal});host.querySelector('[data-fx-pause]').onclick=()=>{playing=false;fx?.setPaused(true);engine?.loop.sleep()};dimension.onchange=start;host.querySelector('[data-fx-quality]').onchange=e=>{fx?.setQuality(e.target.value);invalidate()};
        const active=()=>{fx?.setActive(visible&&!document.hidden);last=0;if(visible&&!document.hidden){if(playing)engine?.loop.wake();invalidate()}else{cancelAnimationFrame(frame);frame=0;engine?.loop.sleep()}};visibility=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;active()});visibility.observe(stage);document.addEventListener('visibilitychange',active,{signal:abort.signal});start();
        return()=>{if(disposed)return;disposed=true;revision++;abort.abort();visibility.disconnect();stop()};
    }

    window.GameMakerStudioAssets = {
        show, selectionMarkup, updateSelection, clearSelection, selectionError,
        holdSelection, releaseSelectionHold, rememberAssetSelection, applyProjectSelection,
        forgetAssetSelection, jobSelection, selectionSnapshot
    };
})();
