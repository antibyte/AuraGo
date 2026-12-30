// cfg/providers.js — Provider Management section module (includes Ollama, OpenRouter, MeshCentral)
// providersCache is declared in config.html core (used by renderField for provider_ref dropdowns)

let _orModelsCache = null;
let _orModelsCacheTime = 0;
const OR_CACHE_TTL = 5 * 60 * 1000;
let _providerCatalogCache = null;
let _providerCatalogPromise = null;
let _providerLimitRefreshTimer = null;
let _providerLimitRefreshAttempts = 0;
let _providerCapabilityDetectionGeneration = 0;
const PROVIDER_LIMIT_REFRESH_MAX_ATTEMPTS = 16;
const PROVIDER_LIMIT_REFRESH_DELAY_MS = 750;

        function providerScheduleLimitRefresh() {
            const pending = providersCache.some(p => p.model_limits_probe_status === 'pending');
            if (!pending) {
                _providerLimitRefreshAttempts = 0;
                if (_providerLimitRefreshTimer) clearTimeout(_providerLimitRefreshTimer);
                _providerLimitRefreshTimer = null;
                return;
            }
            if (_providerLimitRefreshTimer ||
                _providerLimitRefreshAttempts >= PROVIDER_LIMIT_REFRESH_MAX_ATTEMPTS ||
                !document.getElementById('providers-list')) return;
            _providerLimitRefreshTimer = setTimeout(async () => {
                _providerLimitRefreshTimer = null;
                if (!document.getElementById('providers-list')) {
                    _providerLimitRefreshAttempts = 0;
                    return;
                }
                if (document.getElementById('provider-dialog')) { providerScheduleLimitRefresh(); return; }
                _providerLimitRefreshAttempts++;
                if (await loadProviders()) providerRenderCards();
            }, PROVIDER_LIMIT_REFRESH_DELAY_MS);
        }

        async function queryOllamaModelsInModal() {
            const spinner = document.getElementById('prov-ollama-spinner');
            const resultDiv = document.getElementById('prov-ollama-result');
            const modelsDiv = document.getElementById('prov-ollama-models');
            const errorDiv = document.getElementById('prov-ollama-error');
            if (!spinner) return;

            setHidden(spinner, false);
            setHidden(resultDiv, true);
            setHidden(errorDiv, true);
            modelsDiv.innerHTML = '';

            const baseUrl = (document.getElementById('prov-url') || {}).value || '';
            const url = '/api/ollama/models' + (baseUrl ? '?url=' + encodeURIComponent(baseUrl) : '');

            try {
                const resp = await fetch(url);
                const json = await resp.json();
                setHidden(resultDiv, false);

                if (!resp.ok || json.available === false) {
                    errorDiv.textContent = json.reason || json.error || t('config.ollama.fetch_error');
                    setHidden(errorDiv, false);
                } else if (!json.models || json.models.length === 0) {
                    errorDiv.textContent = t('config.ollama.no_models');
                    setHidden(errorDiv, false);
                } else {
                    modelsDiv.innerHTML = json.models.map(m =>
                        `<button type="button" class="prov-ollama-chip" title="${t('config.ollama.click_to_apply')}" onclick="applyOllamaModelInModal(this.textContent)">${escapeHtml(m)}</button>`
                    ).join('');
                }
            } catch (e) {
                setHidden(resultDiv, false);
                errorDiv.textContent = t('config.ollama.connection_error') + e.message;
                setHidden(errorDiv, false);
            } finally {
                setHidden(spinner, true);
            }
        }

        function applyOllamaModelInModal(modelName) {
            const modelInput = document.getElementById('prov-model');
            if (modelInput) {
                modelInput.value = modelName;
                modelInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
        }

        /* ── OpenRouter Model Browser (reusable modal) ── */

        /**
         * Opens a full-screen OpenRouter model browser modal.
         * @param {function} onSelect - callback({id, name, pricing, context_length}) when user picks a model
         */
        async function openOpenRouterBrowser(onSelect) {

            // Remove existing modal if any
            const existing = document.getElementById('or-browser-overlay');
            if (existing) { closeModal('or-browser-overlay'); existing.remove(); }

            const body = `
                <div class="prov-or-body">
                    <div class="prov-or-controls">
                        <input id="or-search" class="field-input prov-or-search" type="text" aria-label="${escapeAttr(t('config.openrouter.search_placeholder'))}" placeholder="${escapeAttr(t('config.openrouter.search_placeholder'))}">
                        <button type="button" id="or-free-btn" class="btn-save prov-or-free-btn" title="${escapeAttr(t('config.openrouter.free_tooltip'))}">
                            ${t('config.openrouter.free_button')}
                        </button>
                        <div id="or-count" class="prov-or-count"></div>
                    </div>
                    <!-- Content area: list + detail -->
                    <div class="prov-or-content">
                        <!-- Model list -->
                        <div id="or-list-wrap" class="prov-or-list-wrap is-hidden">
                            <div id="or-list" class="prov-or-list"></div>
                        </div>
                        <!-- Detail panel (hidden by default) -->
                        <div id="or-detail" class="prov-or-detail is-hidden"></div>
                    </div>
                    <!-- Loading / error -->
                    <div id="or-loading" class="prov-or-loading">
                        ${cfgIcon('loader')} ${t('config.openrouter.loading')}
                    </div>
                </div>`;
            document.body.insertAdjacentHTML('beforeend', cfgModal({
                id: 'or-browser-overlay',
                title: 'OpenRouter ' + t('config.openrouter.model_browser'),
                size: 'xl',
                body
            }));
            // Opened on top of the provider dialog: the shared modal controller stacks it, so Escape and
            // Tab belong to this browser until it closes and focus returns to the opener.
            openModal('or-browser-overlay', { initialFocus: '#or-search', onClose: () => document.getElementById('or-browser-overlay')?.remove() });
            const closeBrowser = () => closeModal('or-browser-overlay');

            const searchInput = document.getElementById('or-search');
            const freeBtn = document.getElementById('or-free-btn');
            const listDiv = document.getElementById('or-list');
            const detailDiv = document.getElementById('or-detail');
            const countDiv = document.getElementById('or-count');
            const loadingDiv = document.getElementById('or-loading');
            const listWrap = document.getElementById('or-list-wrap');

            let allModels = [];
            let freeOnly = false;
            let selectedModel = null;

            // Fetch models
            try {
                const now = Date.now();
                if (_orModelsCache && (now - _orModelsCacheTime) < OR_CACHE_TTL) {
                    allModels = _orModelsCache;
                } else {
                    const resp = await fetch('/api/openrouter/models');
                    const json = await resp.json();
                    if (json.available === false) {
                        cfgListState(loadingDiv, { state: 'error', title: json.reason || t('config.common.error'), retry: () => { closeBrowser(); openOpenRouterBrowser(onSelect); } });
                        return;
                    }
                    allModels = (json.data || []).map(m => ({
                        id: m.id || '',
                        name: m.name || m.id || '',
                        description: m.description || '',
                        context_length: m.context_length || 0,
                        pricing: m.pricing || {},
                        architecture: m.architecture || {},
                        supported_parameters: m.supported_parameters || [],
                        top_provider: m.top_provider || {},
                    }));
                    // Sort by name
                    allModels.sort((a, b) => a.name.localeCompare(b.name));
                    _orModelsCache = allModels;
                    _orModelsCacheTime = now;
                }
            } catch (e) {
                cfgListState(loadingDiv, { state: 'error', title: t('config.openrouter.connection_error') + (e && e.message ? e.message : String(e)), retry: () => { closeBrowser(); openOpenRouterBrowser(onSelect); } });
                return;
            }
            setHidden(loadingDiv, true);
            setHidden(listWrap, false);

            function isFree(m) {
                return m.pricing && parseFloat(m.pricing.prompt || '1') === 0 && parseFloat(m.pricing.completion || '1') === 0;
            }

            function formatCost(perToken) {
                const val = parseFloat(perToken || '0');
                if (val === 0) return t('config.openrouter.free_cost');
                const perMillion = val * 1000000;
                if (perMillion < 0.01) return '$' + perMillion.toFixed(4) + '/M';
                if (perMillion < 1) return '$' + perMillion.toFixed(3) + '/M';
                return '$' + perMillion.toFixed(2) + '/M';
            }

            function formatContext(ctx) {
                if (!ctx) return '—';
                if (ctx >= 1000000) return (ctx / 1000000).toFixed(1) + 'M';
                if (ctx >= 1000) return Math.round(ctx / 1000) + 'K';
                return ctx.toString();
            }

            function renderList() {
                const query = searchInput.value.toLowerCase().trim();
                const filtered = allModels.filter(m => {
                    if (freeOnly && !isFree(m)) return false;
                    if (query) {
                        return m.id.toLowerCase().includes(query) || m.name.toLowerCase().includes(query);
                    }
                    return true;
                });

                countDiv.textContent = filtered.length + t('config.openrouter.models_count') + (freeOnly ? t('config.openrouter.free_only') : '');

                if (filtered.length === 0) {
                    listDiv.innerHTML = '<div class="prov-or-empty">' + t('config.openrouter.no_models') + '</div>';
                    return;
                }

                // Virtual-ish rendering: just render all since DOM handles it fine with simple divs
                listDiv.innerHTML = filtered.map(m => {
                    const free = isFree(m);
                    const promptCost = formatCost(m.pricing.prompt);
                    const completionCost = formatCost(m.pricing.completion);
                    const isSelected = selectedModel && selectedModel.id === m.id;
                    return `<div class="or-model-row ${isSelected ? 'is-selected' : ''}" data-id="${escapeAttr(m.id)}">
                        <div class="prov-or-row-main">
                            <div class="prov-or-row-name" title="${escapeAttr(m.id)}">${escapeHtml(m.name)}</div>
                            <div class="prov-or-row-id">${escapeHtml(m.id)}</div>
                        </div>
                        <div class="prov-or-row-meta">
                            ${free ? cfgBadge('ok', t('config.providers.free_badge')) : '<span class="prov-or-meta-text" title="' + escapeAttr(t('config.providers.cost_input_output')) + '">'+promptCost+' · '+completionCost+'</span>'}
                            <span class="prov-or-meta-text" title="${escapeAttr(t('config.providers.context_label'))}">${formatContext(m.context_length)}</span>
                        </div>
                    </div>`;
                }).join('');

                // Attach click handlers
                listDiv.querySelectorAll('.or-model-row').forEach(row => {
                    row.onclick = () => {
                        const m = allModels.find(x => x.id === row.dataset.id);
                        if (!m) return;
                        selectedModel = m;
                        showDetail(m);
                        // Highlight selected
                        listDiv.querySelectorAll('.or-model-row').forEach(r => r.classList.remove('is-selected'));
                        row.classList.add('is-selected');
                    };
                });
            }

            function showDetail(m) {
                detailDiv.classList.remove('is-hidden');
                const free = isFree(m);
                const promptPerM = (parseFloat(m.pricing.prompt || '0') * 1000000);
                const completionPerM = (parseFloat(m.pricing.completion || '0') * 1000000);
                detailDiv.innerHTML = `
                    <div class="prov-or-detail-title">${escapeHtml(m.name)}</div>
                    <div class="prov-or-detail-id">${escapeHtml(m.id)}</div>
                    ${m.description ? '<div class="prov-or-detail-desc">' + escapeHtml(m.description) + '</div>' : ''}
                    <div class="prov-or-detail-grid">
                        <div><span class="prov-or-detail-label">${t('config.providers.context_label')}:</span></div>
                        <div class="prov-or-detail-value">${formatContext(m.context_length)} ${t('config.providers.tokens_suffix')}</div>
                        <div><span class="prov-or-detail-label">${t('config.providers.input_label')}:</span></div>
                        <div class="prov-or-detail-value ${free ? 'is-free' : ''}">${free ? t('config.openrouter.free_cost') : '$'+promptPerM.toFixed(4)+'/M'}</div>
                        <div><span class="prov-or-detail-label">${t('config.providers.output_label')}:</span></div>
                        <div class="prov-or-detail-value ${free ? 'is-free' : ''}">${free ? t('config.openrouter.free_cost') : '$'+completionPerM.toFixed(4)+'/M'}</div>
                    </div>
                    ${free ? '<div class="prov-or-free-banner">' + cfgIcon('sparkles') + ' ' + t('config.openrouter.model_is_free') + '</div>' : ''}
                    <button id="or-apply-btn" class="btn-save prov-or-apply-btn">
                        ${cfgIcon('check')} ${t('config.openrouter.apply_model')}
                    </button>
                    <div class="prov-or-detail-footnote">
                        ${!free ? t('config.openrouter.costs_auto_imported') : ''}
                    </div>
                `;
                document.getElementById('or-apply-btn').onclick = () => {
                    if (onSelect) onSelect({
                        id: m.id,
                        name: m.name,
                        pricing: m.pricing,
                        context_length: m.context_length,
                        inputPerMillion: parseFloat(m.pricing.prompt || '0') * 1000000,
                        outputPerMillion: parseFloat(m.pricing.completion || '0') * 1000000,
                        architecture: m.architecture || {},
                        supported_parameters: m.supported_parameters || [],
                    });
                    closeBrowser();
                };
            }

            // Search with debounce
            let searchTimer;
            searchInput.oninput = () => {
                clearTimeout(searchTimer);
                searchTimer = setTimeout(renderList, 150);
            };

            // Free toggle
            freeBtn.onclick = () => {
                freeOnly = !freeOnly;
                freeBtn.classList.toggle('is-active', freeOnly);
                renderList();
            };

            // Initial render
            renderList();
            searchInput.focus();
        }

        // ── Model Pricing Table helpers (inside provider modal) ──

        // Temporary model list for the currently open provider modal
        let _provModalModels = [];

        function providerInitModelsTable(models) {
            _provModalModels = (models || []).map(m => ({...m}));
            providerRenderModelsTable();
        }

        function providerRenderModelsTable() {
            const tbody = document.getElementById('prov-models-body');
            const empty = document.getElementById('prov-models-empty');
            const searchWrap = document.getElementById('prov-models-search-wrap');
            const filterEl = document.getElementById('prov-models-filter');
            const countEl = document.getElementById('prov-models-count');
            if (!tbody) return;

            // Show filter bar only when enough rows to be useful
            if (searchWrap) setHidden(searchWrap, _provModalModels.length < 5);

            const filterQ = filterEl ? filterEl.value.toLowerCase().trim() : '';
            const visible = filterQ
                ? _provModalModels.filter(m => m.name && m.name.toLowerCase().includes(filterQ))
                : _provModalModels;

            if (countEl && _provModalModels.length > 0) {
                countEl.textContent = filterQ
                    ? `${visible.length} / ${_provModalModels.length}`
                    : `${_provModalModels.length} ${t('config.providers.pricing_picker_total')}`;
                setHidden(countEl, false);
            } else if (countEl) {
                setHidden(countEl, true);
            }

            if (_provModalModels.length === 0) {
                tbody.innerHTML = '';
                if (empty) setHidden(empty, false);
                return;
            }
            if (empty) setHidden(empty, true);

            if (visible.length === 0) {
                tbody.innerHTML = `<tr><td colspan="4" class="prov-no-filter-results">${escapeHtml(t('config.providers.no_filter_results', { q: filterQ }))}</td></tr>`;
                return;
            }

            tbody.innerHTML = visible.map(m => {
                const i = _provModalModels.indexOf(m);
                return `
                <tr class="prov-model-row">
                    <td class="prov-model-cell">
                        <input class="field-input prov-model-input" value="${escapeAttr(m.name)}" onchange="providerUpdateModelRow(${i},'name',this.value)">
                        ${m.estimated ? `<span class="prov-field-hint" title="${escapeAttr(m.source || '')}">${escapeHtml(t('config.providers.limit_source_model_only_fallback'))}</span>` : ''}
                    </td>
                    <td class="prov-model-cell">
                        <input class="field-input prov-model-input prov-model-input-num" type="number" step="0.001" min="0" value="${m.input_per_million}" onchange="providerUpdateModelRow(${i},'input_per_million',parseFloat(this.value)||0)">
                    </td>
                    <td class="prov-model-cell">
                        <input class="field-input prov-model-input prov-model-input-num" type="number" step="0.001" min="0" value="${m.output_per_million}" onchange="providerUpdateModelRow(${i},'output_per_million',parseFloat(this.value)||0)">
                    </td>
                    <td class="prov-model-cell prov-model-cell-del">
                        ${cfgDeleteButton({ iconOnly: true, cls: 'prov-model-del-btn', label: t('config.common.delete_item', { name: m.name || '' }), attrs: { onclick: 'providerDeleteModelRow(' + i + ')' } })}
                    </td>
                </tr>`;
            }).join('');
        }

        function providerAddModelRow() {
            _provModalModels.push({ name: '', input_per_million: 0, output_per_million: 0 });
            providerRenderModelsTable();
            // Focus the new name field
            setTimeout(() => {
                const inputs = document.querySelectorAll('#prov-models-body tr:last-child input');
                if (inputs.length) inputs[0].focus();
            }, 30);
        }

        function providerUpdateModelRow(idx, field, value) {
            if (_provModalModels[idx]) { _provModalModels[idx][field] = value; _provModalModels[idx].source = 'manual'; _provModalModels[idx].estimated = false; }
        }

        function providerDeleteModelRow(idx) {
            _provModalModels.splice(idx, 1);
            providerRenderModelsTable();
        }

        function providerGetModels() {
            return _provModalModels.filter(m => m.name && m.name.trim());
        }

        // Called from OpenRouter browser when a model is selected
        function providerOpenModalOpenRouter() {
            const owner = document.getElementById('provider-dialog');
            openOpenRouterBrowser(model => {
                if (!owner?.isConnected) return;
                const input = owner.querySelector('#prov-model');
                if (!input) return;
                input.value = model.id;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                updateProviderModelCost(model);
                providerApplyOpenRouterModelCapabilities(model);
            });
        }

        function updateProviderModelCost(m) {
            if (!m || !m.id) return;
            const inputPM = m.inputPerMillion || 0;
            const outputPM = m.outputPerMillion || 0;

            const priceSource = m.source || 'openrouter';
            const estimated = m.estimated === true || (priceSource === 'openrouter' && document.getElementById('prov-type')?.value !== 'openrouter');
            const existing = _provModalModels.find(
                e => e.name && e.name.toLowerCase() === m.id.toLowerCase()
            );
            if (existing) {
                existing.input_per_million = inputPM;
                existing.output_per_million = outputPM;
                existing.source = priceSource; existing.estimated = estimated;
            } else {
                _provModalModels.push({
                    name: m.id,
                    input_per_million: inputPM,
                    output_per_million: outputPM, source: priceSource, estimated,
                });
            }
            providerRenderModelsTable();
            showToast(t('config.budget.model_cost_updated', { model: m.id }));
        }

        function providerInitialCapabilities(data) {
            const raw = data.capabilities || {};
            const effective = data.effective_capabilities || {};
            const auto = raw.auto !== false;
            const src = auto ? effective : raw;
            return {
                auto,
                tool_calling: !!src.tool_calling,
                structured_outputs: !!src.structured_outputs,
                multimodal: !!src.multimodal,
                detected_model: src.detected_model || data.model || '',
                source: src.source || (auto ? 'auto' : 'manual'),
                known: src.known === true
            };
        }

        function providerSetCapabilityUI(caps) {
            const block = document.getElementById('prov-capabilities-block');
            if (!block) return;
            const normalized = {
                auto: caps.auto !== false,
                tool_calling: !!caps.tool_calling,
                structured_outputs: !!caps.structured_outputs,
                multimodal: !!caps.multimodal,
                detected_model: caps.detected_model || (document.getElementById('prov-model') || {}).value || '',
                source: caps.source || (caps.auto === false ? 'manual' : 'auto'),
                known: caps.known === true
            };
            block.dataset.auto = normalized.auto ? 'true' : 'false';
            block.dataset.detectedModel = normalized.detected_model || '';
            block.dataset.source = normalized.source || '';
            block.dataset.known = normalized.known ? 'true' : 'false';
            ['tool_calling', 'structured_outputs', 'multimodal'].forEach(key => {
                const input = document.getElementById('prov-cap-' + key.replace('_', '-'));
                if (input) providerSetCapabilityToggle(input, !!normalized[key]);
            });
            providerUpdateCapabilitySource();
        }

        function providerUpdateCapabilitySource() {
            const block = document.getElementById('prov-capabilities-block');
            const sourceEl = document.getElementById('prov-cap-source');
            const resetBtn = document.getElementById('prov-cap-reset');
            if (!block || !sourceEl) return;
            const auto = block.dataset.auto !== 'false';
            const source = block.dataset.source || (auto ? 'auto' : 'manual');
            const model = block.dataset.detectedModel || (document.getElementById('prov-model') || {}).value || '';
            sourceEl.textContent = auto
                ? t('config.providers.cap_auto_source', { source, model: model || '—' })
                : t('config.providers.cap_manual_source');
            if (resetBtn) setHidden(resetBtn, auto);
        }

        // Capability switches: the label is the control's name, so the on/off text stays out of it.
        function providerSetCapabilityToggle(el, on) {
            el.classList.toggle('on', on);
            if (typeof syncToggleA11y === 'function') syncToggleA11y(el);
        }

        function providerToggleCapability(el) {
            providerSetCapabilityToggle(el, !el.classList.contains('on'));
            providerMarkCapabilitiesManual();
        }

        function providerReadCapabilities() {
            const block = document.getElementById('prov-capabilities-block');
            const get = id => {
                const el = document.getElementById(id);
                return !!(el && el.classList.contains('on'));
            };
            const auto = !block || block.dataset.auto !== 'false';
            return {
                auto,
                tool_calling: get('prov-cap-tool-calling'),
                structured_outputs: get('prov-cap-structured-outputs'),
                multimodal: get('prov-cap-multimodal'),
                detected_model: (block && block.dataset.detectedModel) || (document.getElementById('prov-model') || {}).value || '',
                source: auto ? ((block && block.dataset.source) || 'auto') : 'manual'
            };
        }

        function providerMarkCapabilitiesManual() {
            const block = document.getElementById('prov-capabilities-block');
            if (!block) return;
            _providerCapabilityDetectionGeneration++;
            block.dataset.auto = 'false';
            block.dataset.source = 'manual';
            block.dataset.detectedModel = (document.getElementById('prov-model') || {}).value || '';
            block.dataset.known = 'true';
            providerUpdateCapabilitySource();
        }

        function providerOpenRouterCapabilitiesFromModel(m) {
            const params = new Set((m.supported_parameters || []).map(p => String(p).toLowerCase()));
            const arch = m.architecture || {};
            const inputs = Array.isArray(arch.input_modalities) ? arch.input_modalities : [];
            const modality = String(arch.modality || '').split('->')[0];
            const multimodalInputs = new Set(['image', 'images', 'file', 'files', 'pdf', 'audio', 'video']);
            const multimodal = inputs.some(x => multimodalInputs.has(String(x).toLowerCase()))
                || modality.split(/[+,\s]+/).some(x => multimodalInputs.has(String(x).toLowerCase()));
            return {
                auto: true,
                tool_calling: params.has('tools') || params.has('tool_choice'),
                structured_outputs: params.has('structured_outputs') || params.has('response_format'),
                multimodal,
                detected_model: m.id || '',
                source: 'openrouter',
                known: true
            };
        }

        function providerApplyOpenRouterModelCapabilities(m) {
            if (!m || !document.getElementById('prov-capabilities-block')) return;
            providerSetCapabilityUI(providerOpenRouterCapabilitiesFromModel(m));
        }

        async function providerRefreshCapabilityDetection(force) {
            const requestGeneration = ++_providerCapabilityDetectionGeneration;
            const block = document.getElementById('prov-capabilities-block');
            if (!block) return;
            if (!force && block.dataset.auto === 'false') return;
            const type = (document.getElementById('prov-type') || {}).value || '';
            const model = (document.getElementById('prov-model') || {}).value || '';
            const id = (document.getElementById('prov-id') || {}).value || '';
            if (!type && !model) return;
            const sourceEl = document.getElementById('prov-cap-source');
            if (sourceEl) sourceEl.textContent = t('config.providers.cap_detecting');
            const qs = new URLSearchParams({ type, model });
            if (id) qs.set('id', id);
            try {
                const resp = await fetch('/api/providers/capabilities?' + qs.toString());
                if (!resp.ok) throw new Error(await resp.text());
                const caps = await resp.json();
                if (requestGeneration !== _providerCapabilityDetectionGeneration ||
                    block !== document.getElementById('prov-capabilities-block') || !block.isConnected ||
                    type !== ((document.getElementById('prov-type') || {}).value || '') ||
                    model !== ((document.getElementById('prov-model') || {}).value || '') ||
                    id !== ((document.getElementById('prov-id') || {}).value || '')) return;
                providerSetCapabilityUI({ ...caps, auto: true });
            } catch (e) {
                if (requestGeneration !== _providerCapabilityDetectionGeneration ||
                    block !== document.getElementById('prov-capabilities-block') || !block.isConnected) return;
                block.dataset.source = 'legacy_fallback';
                providerUpdateCapabilitySource();
            }
        }

        /**
         * Opens a searchable picker modal to select which models/prices to import.
         * @param {Array<{name,input_per_million,output_per_million}>} allPricing
         */
        function openPricingPickerModal(allPricing, owner = document.getElementById('provider-dialog')) {
            if (!allPricing || allPricing.length === 0) {
                showToast(t('config.providers.no_pricing_found'));
                return;
            }

            let filterQuery = '';
            const activeNames = new Set(_provModalModels.map(m => (m.name || '').toLowerCase()));
            // Pre-select already configured models
            const selected = new Set(
                allPricing.filter(m => activeNames.has(m.name.toLowerCase())).map(m => m.name)
            );

            const existingPicker = document.getElementById('pricing-picker-overlay');
            if (existingPicker) { closeModal('pricing-picker-overlay'); existingPicker.remove(); }
            // Opened on top of the provider dialog: the shared modal controller stacks it.
            document.body.insertAdjacentHTML('beforeend', cfgModal({
                id: 'pricing-picker-overlay',
                title: t('config.providers.pricing_picker_title'),
                size: 'lg',
                body: '<div id="pricing-picker-content"></div>'
            }));
            const overlay = document.getElementById('pricing-picker-overlay');
            overlay._providerOwner = owner;
            const closePicker = () => closeModal('pricing-picker-overlay');

            function getVisible() {
                const q = filterQuery.toLowerCase();
                return q ? allPricing.filter(m => m.name.toLowerCase().includes(q)) : allPricing;
            }

            // Wire: checkboxes via event delegation on OVERLAY — bound ONCE, outside renderPicker()
            // This prevents handler leaks and works regardless of DOM attachment state
            overlay.addEventListener('change', (e) => {
                const cb = e.target.closest('input[type=checkbox]');
                if (!cb || cb.id === 'pp-select-all') return; // skip select-all, handled separately
                if (cb.checked) selected.add(cb.dataset.name); else selected.delete(cb.dataset.name);
                const sc = overlay.querySelector('#pp-sel-count');
                if (sc) sc.textContent = selected.size + ' ' + (t('config.providers.pricing_picker_selected'));
                const sa = overlay.querySelector('#pp-select-all');
                if (sa) { const v = getVisible(); sa.checked = v.length > 0 && v.every(m => selected.has(m.name)); }
            });

            function renderPicker() {
                const visible = getVisible();
                const selCount = selected.size;
                const allVisibleSelected = visible.length > 0 && visible.every(m => selected.has(m.name));

                overlay.querySelector('#pricing-picker-content').innerHTML = `
                    <div class="prov-pricing-body">
                        <div class="prov-pricing-head">
                            <input id="pricing-picker-search" class="field-input" type="search" autocomplete="off"
                                   placeholder="${escapeHtml(t('config.providers.pricing_picker_search'))}"
                                   value="${escapeAttr(filterQuery)}">
                            <div class="prov-pricing-meta">
                                ${allPricing.some(model => model.estimated) ? `<span class="prov-field-hint">${escapeHtml(t('config.providers.limit_source_model_only_fallback'))}</span>` : ''}
                                <span class="prov-pricing-total">${visible.length} / ${allPricing.length} ${escapeHtml(t('config.providers.pricing_picker_total'))}</span>
                                <span id="pp-sel-count" class="prov-pricing-selected">${selCount} ${escapeHtml(t('config.providers.pricing_picker_selected'))}</span>
                            </div>
                        </div>
                        <div class="prov-pricing-list" id="pricing-picker-list">
                            ${visible.length === 0
                                ? `<div class="prov-pricing-empty">${escapeHtml(t('config.providers.no_pricing_found'))}</div>`
                                : visible.map(m => {
                                    const ck = selected.has(m.name);
                                    const fmt = v => v > 0 ? '$' + v.toFixed(3) : (v === 0 ? t('config.providers.free_badge') : '—');
                                    return `<label class="prov-pricing-row">
                                        <input type="checkbox" data-cfg-choice class="prov-pricing-checkbox" data-name="${escapeAttr(m.name)}" data-in="${m.input_per_million}" data-out="${m.output_per_million}" ${ck ? 'checked' : ''}>
                                        <span class="prov-pricing-name" title="${escapeAttr(m.name)}">${escapeHtml(m.name)}</span>
                                        <span class="prov-pricing-cost">${escapeHtml(fmt(m.input_per_million))} · ${escapeHtml(fmt(m.output_per_million))}</span>
                                    </label>`;
                                }).join('')
                            }
                        </div>
                        <div class="prov-pricing-foot">
                            <label class="prov-pricing-select-all-label">
                                <input type="checkbox" data-cfg-choice class="prov-pricing-select-all" id="pp-select-all" ${allVisibleSelected ? 'checked' : ''}>
                                ${escapeHtml(t('config.providers.pricing_picker_select_all'))}
                            </label>
                            <div class="prov-pricing-actions">
                                <button type="button" class="btn-save prov-btn-muted prov-btn-xs" onclick="closeModal('pricing-picker-overlay')">${escapeHtml(t('config.providers.cancel'))}</button>
                                <button type="button" class="btn-save prov-btn-xs" id="pp-confirm">${escapeHtml(t('config.providers.pricing_picker_import_btn'))}</button>
                            </div>
                        </div>
                    </div>`;

                // Wire: search — use overlay.querySelector (works on detached elements)
                const searchEl = overlay.querySelector('#pricing-picker-search');
                if (searchEl) {
                    searchEl.focus();
                    let debounce;
                    searchEl.addEventListener('input', () => {
                        clearTimeout(debounce);
                        debounce = setTimeout(() => { filterQuery = searchEl.value; renderPicker(); }, 120);
                    });
                }

                // Wire: select all
                const saEl = overlay.querySelector('#pp-select-all');
                if (saEl) {
                    saEl.addEventListener('change', () => {
                        getVisible().forEach(m => saEl.checked ? selected.add(m.name) : selected.delete(m.name));
                        renderPicker();
                    });
                }

                // Wire: confirm (import button)
                const confirmBtn = overlay.querySelector('#pp-confirm');
                if (confirmBtn) {
                    confirmBtn.addEventListener('click', () => {
                        if (!owner?.isConnected || owner !== document.getElementById('provider-dialog')) { closePicker(); return; }
                        const toImport = allPricing.filter(m => selected.has(m.name));
                        for (const p of toImport) {
                            const ex = _provModalModels.find(e => e.name && e.name.toLowerCase() === p.name.toLowerCase());
                            if (ex) { Object.assign(ex, p); }
                            else _provModalModels.push({ ...p });
                        }
                        closePicker();
                        providerRenderModelsTable();
                        showToast(t('config.providers.pricing_fetched', { count: toImport.length }));
                    });
                }
            }

            renderPicker();
            openModal('pricing-picker-overlay', { initialFocus: '#pricing-picker-search', onClose: () => document.getElementById('pricing-picker-overlay')?.remove() });
        }

        async function providerFetchPricing() {
            const owner = document.getElementById('provider-dialog');
            const provId = (document.getElementById('prov-id') || {}).value;
            const provType = (document.getElementById('prov-type') || {}).value;

            const btn = document.getElementById('prov-fetch-pricing-btn');
            if (btn) { btn.disabled = true; btn.innerHTML = cfgIcon('loader') + '<span>' + escapeHtml(t('config.providers.loading')) + '</span>'; }

            try {
                let url;
                const providerIsSaved = provId && providersCache.some(p => p.id === provId);
                if (providerIsSaved) {
                    url = '/api/providers/pricing?id=' + encodeURIComponent(provId);
                } else if (provType === 'openrouter') {
                    url = '/api/openrouter/models';
                } else {
                    showToast(t('config.providers.pricing_save_first'), 'warn');
                    return;
                }

                const resp = await fetch(url, { signal: owner?._providerRequests?.signal });
                if (!resp.ok) throw new Error(await resp.text());
                const json = await resp.json();
                if (!owner?.isConnected || owner !== document.getElementById('provider-dialog')) return;

                let pricing;
                if (json.data) {
                    const prefixMap = { openai: 'openai/', anthropic: 'anthropic/', google: 'google/', deepseek: 'deepseek/', mistral: 'mistralai/', xai: 'xai/', moonshot: 'moonshotai/', qwen: 'qwen/', zai: 'zhipuai/' };
                    const prefix = prefixMap[provType] || '';
                    pricing = (json.data || [])
                        .filter(m => m.pricing && (prefix ? m.id.startsWith(prefix) : true))
                        .map(m => ({
                            name: prefix ? m.id.substring(prefix.length) : m.id,
                            input_per_million: parseFloat(m.pricing.prompt || '0') * 1000000,
                            output_per_million: parseFloat(m.pricing.completion || '0') * 1000000,
                            source: 'openrouter', estimated: provType !== 'openrouter',
                        }));
                } else if (Array.isArray(json)) {
                    pricing = json.map(m => ({
                        name: m.model_id,
                        input_per_million: m.input_per_million,
                        output_per_million: m.output_per_million,
                        source: m.source || '', estimated: m.estimated === true,
                    }));
                } else {
                    pricing = [];
                }

                // Open picker modal instead of bulk-importing
                openPricingPickerModal(pricing, owner);
            } catch (e) {
                if (e.name !== 'AbortError' && owner?.isConnected) showToast(e.message || t('config.common.error'), 'error');
            } finally {
                if (btn) { btn.disabled = false; btn.innerHTML = cfgIcon('download') + '<span>' + escapeHtml(t('config.providers.fetch_pricing')) + '</span>'; }
            }
        }

        function renderMeshCentralTestBlock() {
            const labelTest = t('config.meshcentral.test_label');
            const labelDesc = t('config.meshcentral.test_desc');
            return `
            <div id="mc-test-block" class="prov-mc-block">
                <div class="prov-mc-title">${cfgIcon('plug')} ${t('config.providers.meshcentral_test_title')}</div>
                <div class="prov-mc-desc">${labelDesc}</div>
                <div class="prov-mc-actions">
                    <button id="meshcentral-test-btn" class="btn-save prov-btn-sm" data-config-action-draft="true" onclick="testMeshCentral()">${labelTest}</button>
                    ${cfgActionResult.html('mc-test-result')}
                </div>
            </div>`;
        }

        async function testMeshCentral() {
            const button = document.getElementById('meshcentral-test-btn');
            if (!button) return;

            // Read values from the existing config fields on the page.
            // If the user edited them, those values are sent; otherwise they're
            // empty/masked and the backend falls back to the saved config.
            const getField = (path) => {
                const el = document.querySelector(`[data-path="${path}"]`);
                if (!el) return '';
                const v = el.value.trim();
                // Password placeholder '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022' means unchanged — send empty so backend falls back to saved config
                if (el.type === 'password' && v === '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022') return '';
                return v;
            };

            const body = {
                url:         getField('meshcentral.url'),
                username:    getField('meshcentral.username'),
                password:    getField('meshcentral.password'),
                login_token: getField('meshcentral.login_token'),
            };

            return cfgActionResult(button, () => fetch('/api/meshcentral/test', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            }), {
                target: 'mc-test-result',
                pending: t('config.meshcentral.connecting'),
                success: outcome => (outcome.body && outcome.body.message) || t('config.meshcentral.success'),
                failure: t('config.meshcentral.failed')
            });
        }

        function renderProvidersSection(section) {
            let html = `<div class="cfg-section active">
                <div class="section-header">${section.label}</div>
                <div class="section-desc">${section.desc}</div>
                <div class="prov-toolbar">
                    <label class="prov-toolbar-search">
                        <span class="cfg-visually-hidden">${escapeHtml(t('config.providers.search_placeholder'))}</span>
                        <span class="cfg-visually-hidden" id="prov-list-search-help">${escapeHtml(t('config.providers.search_help'))}</span>
                        <input id="prov-list-search" class="field-input" type="search" autocomplete="off" aria-describedby="prov-list-search-help"
                               placeholder="${escapeAttr(t('config.providers.search_placeholder'))}">
                    </label>
                    <span class="cfg-visually-hidden" id="prov-list-type-help">${escapeHtml(t('config.providers.filter_type_help'))}</span>
                    <select id="prov-list-type" class="field-select" aria-label="${escapeAttr(t('config.providers.filter_type_all'))}" aria-describedby="prov-list-type-help">
                        <option value="">${escapeHtml(t('config.providers.filter_type_all'))}</option>
                    </select>
                    <span class="cfg-visually-hidden" id="prov-list-role-help">${escapeHtml(t('config.providers.filter_role_help'))}</span>
                    <select id="prov-list-role" class="field-select" aria-label="${escapeAttr(t('config.providers.filter_role_all'))}" aria-describedby="prov-list-role-help">
                        <option value="">${escapeHtml(t('config.providers.filter_role_all'))}</option>
                    </select>
                    <div class="prov-section-actions">
                        <button class="btn-save prov-btn-sm" onclick="providerAdd()" ${providersLoaded ? '' : 'disabled'}>
                            ＋ ${t('config.providers.new_provider')}
                        </button>
                    </div>
                </div>
                <div id="providers-list"></div>
                <div id="providers-filter-empty" class="prov-empty-state is-hidden">
                    <p id="providers-filter-empty-message" role="status"></p>
                    <button type="button" class="btn-save prov-btn-muted prov-btn-sm" id="providers-filter-clear">${escapeHtml(t('config.providers.filter_clear'))}</button>
                </div>
                <div id="providers-empty" class="prov-empty-state is-hidden">
                    ${t('config.providers.empty')}
                </div>
            </div>`;
            document.getElementById('content').innerHTML = html;
            providerBindListFilters();
            providerRenderCards();
            providerLoadCatalog().then(() => providerRenderCards());
        }

        async function providerRetryLoad() {
            await loadProviders();
            providerRenderCards();
        }

        function providerEnsureLoaded() {
            if (providersLoaded) return true;
            showToast(t('config.providers.load_required'), 'warn');
            providerRenderCards();
            return false;
        }

        function providerReferenceLabel(ref) {
            if (!ref) return '';
            return t('config.providers.delete_references_item', {
                path: ref.path || '',
                role: ref.role || ''
            });
        }

        function providerLimitSourceLabel(source) {
            const normalized = String(source || '').trim();
            if (!normalized) return '—';
            return normalized.split('+').map(part => { const key = 'config.providers.limit_source_' + part; const label = t(key); return label === key ? escapeHtml(part) : label; }).join(' + ');
        }

        function providerLimitDisplay(override, effective, source) {
            const configured = Number(override) > 0
                ? String(override)
                : t('config.providers.limit_automatic');
            const resolved = Number(effective) > 0 ? String(effective) : '—';
            return t('config.providers.limit_effective', {
                override: configured,
                effective: resolved,
                source: providerLimitSourceLabel(source)
            });
        }

        const PROVIDER_TYPE_DISPLAY = {
            openrouter: 'OpenRouter',
            openai: 'OpenAI',
            ollama: 'Ollama',
            anthropic: 'Anthropic',
            google: 'Google',
            huggingface: 'Hugging Face',
            minimax: 'MiniMax',
            agnes: 'Agnes AI',
            'workers-ai': 'Workers AI',
			'cloudflare-rest': 'Cloudflare REST',
			cerebras: 'Cerebras',
			perplexity: 'Perplexity',
            manifest: 'Manifest',
            omniroute: 'OmniRoute',
            yepapi: 'YepAPI',
            custom: 'Custom',
            deepseek: 'DeepSeek',
            groq: 'Groq',
            mistral: 'Mistral',
            xai: 'xAI',
            moonshot: 'Moonshot',
            qwen: 'Qwen',
            zai: 'Z.ai',
            llamacpp: 'llama.cpp',
            lmstudio: 'LM Studio',
            copilot: 'GitHub Copilot',
            'opencode-go': 'OpenCode Go'
        };

        const PROVIDER_LOCAL_TYPES = new Set(['ollama', 'llamacpp', 'lmstudio']);

        function providerCompactTokenCount(value) {
            const n = Number(value);
            if (!Number.isFinite(n) || n <= 0) return '—';
            if (n < 1000) return String(n);
            const scaled = n / 1000;
            const digits = Number.isInteger(scaled) ? String(scaled) : scaled.toFixed(1).replace(/\.0$/, '');
            return digits + 'k';
        }

        function providerRoleLabel(role) {
            if (role === 'llm_router') return t('common.llm_router.title');
            const normalizedRole = String(role || '').trim();
            const sectionRole = normalizedRole === 'summary' ? 'info_tools' : normalizedRole;
            const sectionKey = 'config.section.' + sectionRole + '.label';
            const sectionLabel = t(sectionKey);
            if (sectionLabel && sectionLabel !== sectionKey) return sectionLabel;
            const key = 'config.providers.role_' + normalizedRole;
            const label = t(key);
            return (label && label !== key) ? label : normalizedRole;
        }

        function providerCardRoles(p) {
            const refs = Array.isArray(p.references) ? p.references : [];
            const seen = new Set();
            const roles = [];
            refs.forEach(ref => {
                const role = ref && ref.role ? String(ref.role).trim() : '';
                if (!role || seen.has(role)) return;
                seen.add(role);
                roles.push(role);
            });
            return roles;
        }

        function providerAuthSummary(p, oauthPending) {
            if (p.auth_type === 'oauth2') {
                return {
                    text: oauthPending ? t('config.providers.checking_status') : t('config.providers.auth_oauth_needed'),
                    tone: oauthPending ? '' : 'is-warn'
                };
            }
            if (p.type === 'copilot') {
                return {
                    text: p._copilotAuthorized ? t('config.providers.authorized') : t('config.providers.not_authorized'),
                    tone: p._copilotAuthorized ? 'is-ok' : 'is-warn'
                };
            }
            if (PROVIDER_LOCAL_TYPES.has(p.type) && !p.api_key) {
                return { text: t('config.providers.auth_key_optional'), tone: '' };
            }
            if (p.api_key === '••••••••' || p.api_key) {
                return { text: t('config.providers.auth_key_set'), tone: 'is-ok' };
            }
            return { text: t('config.providers.auth_key_missing'), tone: 'is-warn' };
        }

        function providerCardHost(p) {
            const url = String(p.base_url || '').trim();
            if (!url) return '';
            if (p.type !== 'custom' && providerKnownBaseURLs().has(url)) return '';
            try {
                return new URL(url).host || url;
            } catch (e) {
                return url;
            }
        }

        function providerCardSearchText(p) {
            const roles = providerCardRoles(p).map(providerRoleLabel).join(' ');
            return [p.name, p.id, p.model, p.type, providerTypeLabel(p.type), p.base_url, roles]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
        }

        function providerListFilterState() {
            const searchEl = document.getElementById('prov-list-search');
            const typeEl = document.getElementById('prov-list-type');
            const roleEl = document.getElementById('prov-list-role');
            const query = searchEl ? String(searchEl.value || '').trim() : '';
            return {
                q: query.toLowerCase(),
                query,
                type: typeEl ? String(typeEl.value || '') : '',
                role: roleEl ? String(roleEl.value || '') : ''
            };
        }

        function providerPopulateListFilters() {
            const typeEl = document.getElementById('prov-list-type');
            const roleEl = document.getElementById('prov-list-role');
            const prevType = typeEl ? typeEl.value : '';
            const prevRole = roleEl ? roleEl.value : '';
            const types = [];
            const roles = [];
            const seenTypes = new Set();
            const seenRoles = new Set();
            (providersCache || []).forEach(p => {
                if (p && p.type && !seenTypes.has(p.type)) {
                    seenTypes.add(p.type);
                    types.push(p.type);
                }
                providerCardRoles(p).forEach(role => {
                    if (seenRoles.has(role)) return;
                    seenRoles.add(role);
                    roles.push(role);
                });
            });
            types.sort((a, b) => providerTypeLabel(a).localeCompare(providerTypeLabel(b)));
            roles.sort((a, b) => providerRoleLabel(a).localeCompare(providerRoleLabel(b)));
            if (typeEl) {
                typeEl.innerHTML = `<option value="">${escapeHtml(t('config.providers.filter_type_all'))}</option>` +
                    types.map(typ => `<option value="${escapeAttr(typ)}">${escapeHtml(providerTypeLabel(typ))}</option>`).join('');
                if (prevType && seenTypes.has(prevType)) typeEl.value = prevType;
            }
            if (roleEl) {
                roleEl.innerHTML = `<option value="">${escapeHtml(t('config.providers.filter_role_all'))}</option>` +
                    roles.map(role => `<option value="${escapeAttr(role)}">${escapeHtml(providerRoleLabel(role))}</option>`).join('');
                if (prevRole && seenRoles.has(prevRole)) roleEl.value = prevRole;
            }
        }

        function providerApplyListFilter() {
            const filter = providerListFilterState();
            const cards = document.querySelectorAll('#providers-list .prov-provider-card');
            let visible = 0;
            cards.forEach(card => {
                const haystack = card.getAttribute('data-search') || '';
                const type = card.getAttribute('data-type') || '';
                const roles = (card.getAttribute('data-roles') || '').split(/\s+/).filter(Boolean);
                const matchQ = !filter.q || haystack.indexOf(filter.q) !== -1;
                const matchType = !filter.type || type === filter.type;
                const matchRole = !filter.role || roles.indexOf(filter.role) !== -1;
                const match = matchQ && matchType && matchRole;
                setHidden(card, !match);
                if (match) visible++;
            });
            const emptyFilter = document.getElementById('providers-filter-empty');
            if (emptyFilter) {
                setHidden(emptyFilter, visible > 0 || cards.length === 0);
                if (visible === 0 && cards.length > 0) {
                    const active = [];
                    if (filter.query) active.push(t('config.providers.filter_active_search', { value: filter.query }));
                    if (filter.type) active.push(t('config.providers.filter_active_type', { value: providerTypeLabel(filter.type) }));
                    if (filter.role) active.push(t('config.providers.filter_active_role', { value: providerRoleLabel(filter.role) }));
                    const message = document.getElementById('providers-filter-empty-message');
                    if (message) message.textContent = t('config.providers.filter_no_results', { filters: active.join(' · ') });
                }
            }
        }

        function providerClearListFilters() {
            const searchEl = document.getElementById('prov-list-search');
            const typeEl = document.getElementById('prov-list-type');
            const roleEl = document.getElementById('prov-list-role');
            if (searchEl) searchEl.value = '';
            if (typeEl) typeEl.value = '';
            if (roleEl) roleEl.value = '';
            providerApplyListFilter();
            if (searchEl) searchEl.focus();
        }

        function providerBindListFilters() {
            ['prov-list-search', 'prov-list-type', 'prov-list-role'].forEach(id => {
                const el = document.getElementById(id);
                if (!el || el.dataset.bound === '1') return;
                el.dataset.bound = '1';
                el.addEventListener('input', providerApplyListFilter);
                el.addEventListener('change', providerApplyListFilter);
            });
            const clear = document.getElementById('providers-filter-clear');
            if (clear && clear.dataset.bound !== '1') {
                clear.dataset.bound = '1';
                clear.addEventListener('click', providerClearListFilters);
            }
        }

        function providerRenderCards() {
            const wrap = document.getElementById('providers-list');
            const empty = document.getElementById('providers-empty');
            if (!wrap) return;
            if (!providersLoaded && providersLoadError) {
                wrap.innerHTML = `
                <div class="prov-empty-state">
                    <div class="prov-text-error">${escapeHtml(t('config.providers.load_failed_title'))}</div>
                    <div class="prov-text-muted">${escapeHtml(t('config.providers.load_failed_body', { error: providersLoadError }))}</div>
                    <button type="button" class="btn-save prov-btn-sm" onclick="providerRetryLoad()">
                        ${escapeHtml(t('config.providers.retry_load'))}
                    </button>
                </div>`;
                if (empty) setHidden(empty, true);
                return;
            }
            const missing = providersDiagnostics?.missing_references || [];
            const diagnosticsNotice = missing.length ? `<p class="prov-text-error" role="alert">${escapeHtml(t('config.providers.missing_references', { paths: missing.map(ref => ref.path).join(', ') }))}</p>` : '';
            if (providersCache.length === 0) {
                wrap.innerHTML = diagnosticsNotice;
                if (empty) setHidden(empty, false);
                return;
            }
            if (empty) setHidden(empty, true);

            let html = diagnosticsNotice;
            providersCache.forEach((p, idx) => {
                const isOAuth = p.auth_type === 'oauth2';
                const auth = providerAuthSummary(p, isOAuth);
                const roles = providerCardRoles(p);
                const roleChips = roles.length
                    ? roles.map(role => `<span class="prov-role-chip">${escapeHtml(providerRoleLabel(role))}</span>`).join('')
                    : `<span class="prov-role-unused">${escapeHtml(t('config.providers.unused'))}</span>`;
                const oauthAction = isOAuth
                    ? `<button type="button" class="btn-save prov-btn-muted prov-btn-xs prov-oauth-card-btn" id="oauth-action-${idx}" onclick="providerStartOAuthConnect(providersCache[${idx}] && providersCache[${idx}].id)">
                            ${escapeHtml(t('config.providers.oauth_connect'))}
                       </button>`
                    : '';
                const contextLimit = providerLimitDisplay(p.context_window, p.effective_context_window, p.context_window_source);
                const outputLimit = providerLimitDisplay(p.max_output_tokens, p.effective_max_output_tokens, p.max_output_tokens_source);
                const compactLimits = t('config.providers.limit_compact', {
                    context: providerCompactTokenCount(p.effective_context_window),
                    output: providerCompactTokenCount(p.effective_max_output_tokens)
                });
                const warning = p.model_limits_warning === 'unknown_model_conservative_limits';
                const host = providerCardHost(p);
                html += `
                <article class="provider-card prov-provider-card" data-idx="${idx}" data-type="${escapeAttr(p.type || '')}" data-roles="${escapeAttr(roles.join(' '))}" data-search="${escapeAttr(providerCardSearchText(p))}">
                    <div class="prov-provider-head">
                        <div class="prov-provider-identity">
                            <div class="prov-provider-title-row">
                                <h3 class="prov-provider-title">${escapeHtml(p.name || p.id)}</h3>
                                <span class="prov-provider-id">${escapeHtml(t('config.providers.card_id'))} ${escapeHtml(p.id)}</span>
                            </div>
                            <div class="prov-provider-meta">
                                <span class="prov-provider-type">${escapeHtml(providerTypeLabel(p.type))}</span>
                                ${p.usage === 'decisions' ? `<span class="prov-role-chip">${escapeHtml(t('config.providers.usage_decisions'))}</span>` : ''}
                                <span class="prov-provider-auth ${auth.tone}" id="oauth-status-${idx}">${escapeHtml(auth.text)}</span>
                            </div>
                        </div>
                        <div class="prov-provider-head-actions">
                            ${oauthAction}
                            <button type="button" onclick="providerEdit(${idx})" class="prov-icon-btn is-edit" title="${escapeAttr(t('config.providers.card_edit_tooltip'))}" aria-label="${escapeAttr(t('config.providers.card_edit_tooltip'))}">${cfgIcon('edit')}</button>
                            ${cfgDeleteButton({ iconOnly: true, label: t('config.common.delete_item', { name: p.name || p.id }), attrs: { onclick: 'providerDelete(' + idx + ')' } })}
                        </div>
                    </div>
                    <div class="prov-provider-model">${escapeHtml(p.model || '—')}</div>
                    ${host ? `<div class="prov-provider-host">${escapeHtml(host)}</div>` : ''}
                    <div class="prov-provider-footer">
                        <div class="prov-provider-roles" aria-label="${escapeAttr(t('config.providers.used_as'))}">${roleChips}</div>
                        <div class="prov-provider-limits" title="${escapeAttr(t('config.providers.card_context_window') + ' ' + contextLimit + ' · ' + t('config.providers.card_max_output_tokens') + ' ' + outputLimit)}">
                            <span>${escapeHtml(compactLimits)}</span>
                            ${warning ? `<span class="prov-limit-warning" title="${escapeAttr(t('config.providers.unknown_model_limits_warning'))}" aria-describedby="prov-limit-warning-${idx}">${escapeHtml(t('config.providers.limits_uncertain'))}</span><span id="prov-limit-warning-${idx}" class="cfg-visually-hidden">${escapeHtml(t('config.providers.unknown_model_limits_warning'))}</span>` : ''}
                        </div>
                    </div>
                </article>`;
            });
            wrap.innerHTML = html;
            providerPopulateListFilters();
            providerApplyListFilter();

            // Async: fetch OAuth status for OAuth2 providers
            providersCache.forEach((p, idx) => {
                if (p.auth_type === 'oauth2') {
                    fetch('/api/oauth/status?provider=' + encodeURIComponent(p.id))
                        .then(r => r.json())
                        .then(st => {
                            providerSetOAuthCardState(idx, st);
                        }).catch(() => {});
                }
            });
            providerScheduleLimitRefresh();
        }

        // Known base URLs for auto-fill when creating new providers
        const PROVIDER_BASE_URL_FALLBACKS = {
            openrouter: 'https://openrouter.ai/api/v1',
            openai: 'https://api.openai.com/v1',
            ollama: 'http://localhost:11434',
            anthropic: 'https://api.anthropic.com/v1',
            google: 'https://generativelanguage.googleapis.com/v1beta/openai',
            huggingface: 'https://router.huggingface.co/v1',
            minimax: 'https://api.minimax.io/v1',
            agnes: 'https://apihub.agnes-ai.com/v1',
            'workers-ai': '',
			'cloudflare-rest': '',
			cerebras: 'https://api.cerebras.ai/v1',
			perplexity: 'https://api.perplexity.ai',
            manifest: '',
            omniroute: '',
            yepapi: 'https://api.yepapi.com/v1/ai',
            custom: '',
            // Manifest Phase-1 providers
            deepseek: 'https://api.deepseek.com/v1',
            groq: 'https://api.groq.com/openai/v1',
            mistral: 'https://api.mistral.ai/v1',
            xai: 'https://api.x.ai/v1',
            moonshot: 'https://api.moonshot.ai/v1',
            qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
            zai: 'https://open.bigmodel.cn/api/paas/v4',
            llamacpp: 'http://localhost:8080',
            lmstudio: 'http://localhost:1234',
            // Manifest Phase-2 providers
            copilot: 'https://api.githubcopilot.com/v1',
            'opencode-go': 'https://opencode.ai/zen/go/v1'
        };

        const PROVIDER_HINTS = {
            openrouter: 'config.providers.hint.openrouter',
            ollama: 'config.providers.hint.ollama',
            anthropic: 'config.providers.hint.anthropic',
            google: 'config.providers.hint.google',
            openai: 'config.providers.hint.openai',
            agnes: 'config.providers.hint.agnes',
            'workers-ai': 'config.providers.hint.workers_ai',
			'cloudflare-rest': 'config.providers.hint.cloudflare_rest',
			cerebras: 'config.providers.hint.generic_key',
			perplexity: 'config.providers.hint.generic_key',
            manifest: 'config.providers.hint.manifest',
            omniroute: 'config.providers.hint.omniroute',
            minimax: 'config.providers.hint.minimax',
            yepapi: 'config.providers.hint.yepapi',
            custom: 'config.providers.hint.custom',
            // Manifest Phase-1 providers
            deepseek: 'config.providers.hint.deepseek',
            groq: 'config.providers.hint.groq',
            mistral: 'config.providers.hint.mistral',
            xai: 'config.providers.hint.xai',
            moonshot: 'config.providers.hint.moonshot',
            qwen: 'config.providers.hint.qwen',
            zai: 'config.providers.hint.zai',
            llamacpp: 'config.providers.hint.llamacpp',
            lmstudio: 'config.providers.hint.lmstudio',
            // Manifest Phase-2 providers
            copilot: 'config.providers.hint.copilot',
            'opencode-go': 'config.providers.hint.opencode_go'
        };

        const PROVIDER_TYPE_FALLBACKS = ['openai','openrouter','ollama','anthropic','google','huggingface','minimax','agnes','workers-ai','cloudflare-rest','cerebras','perplexity','manifest','omniroute','yepapi','custom','deepseek','groq','mistral','xai','moonshot','qwen','zai','llamacpp','lmstudio','copilot','opencode-go'];

        const PROVIDER_OAUTH_PRESETS = {
            google: {
                label_key: 'config.providers.oauth_preset_google',
                auth_url: 'https://accounts.google.com/o/oauth2/v2/auth',
                token_url: 'https://oauth2.googleapis.com/token',
                scopes: 'openid email https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/generative-language.retriever',
                legacy_scopes: ['openid email https://www.googleapis.com/auth/cloud-platform']
            }
        };

        function providerOAuthPresetForType(type) {
            const staticPreset = PROVIDER_OAUTH_PRESETS[type] || null;
            const setup = providerOAuthSetupForType(type);
            if (!setup) return staticPreset;
            const scopes = Array.isArray(setup.scopes) ? setup.scopes.join(' ') : (setup.scopes || '');
            if (!setup.auth_url && !setup.token_url && !scopes && !setup.client_id) return staticPreset;
            return Object.assign({}, staticPreset || {}, {
                label: setup.console_label || (staticPreset && staticPreset.label),
                auth_url: setup.auth_url || (staticPreset && staticPreset.auth_url) || '',
                token_url: setup.token_url || (staticPreset && staticPreset.token_url) || '',
                scopes: scopes || (staticPreset && staticPreset.scopes) || '',
                client_id: setup.client_id || (staticPreset && staticPreset.client_id) || ''
            });
        }

        function providerOAuthSetupForType(type) {
            let provider = providerCatalogProvider(type);
            if ((!provider || !provider.oauth_setup) && type) {
                provider = providerCatalogProvider(`${type}-oauth`);
            }
            return provider && provider.oauth_setup ? provider.oauth_setup : null;
        }

        function providerOAuthSetupURL(type) {
            const setup = providerOAuthSetupForType(type);
            return setup && setup.setup_url ? setup.setup_url : '';
        }

        function providerOAuthSetupConsoleLabel(type) {
            const setup = providerOAuthSetupForType(type);
            return (setup && setup.console_label) || providerTypeLabel(type);
        }

        function providerOAuthSetupSourceLabel(type) {
            const setup = providerOAuthSetupForType(type);
            if (!setup) return '';
            const source = setup.source_package || setup.source || 'oh-my-pi';
            return setup.source_provider ? `${source} / ${setup.source_provider}` : source;
        }

        function providerOAuthSetupOpenLabel(type) {
            return t('config.providers.oauth_setup_open_console', {
                console: providerOAuthSetupConsoleLabel(type)
            });
        }

        function providerOAuthSetupHint(type) {
            const setup = providerOAuthSetupForType(type);
            if (!setup) {
                return t('config.providers.oauth_setup_no_catalog_hint', {
                    provider: providerTypeLabel(type)
                });
            }
            return t('config.providers.oauth_setup_catalog_hint', {
                console: providerOAuthSetupConsoleLabel(type),
                source: providerOAuthSetupSourceLabel(type)
            });
        }

        function providerOAuthSetupRedirectStep(type) {
            const setup = providerOAuthSetupForType(type);
            const field = setup && setup.redirect_uri_field ? setup.redirect_uri_field : t('config.providers.oauth_redirect_uri_label');
            return t('config.providers.oauth_setup_redirect_step_named', { field });
        }

        function providerOAuthSetupCredentialsStep(type) {
            const setup = providerOAuthSetupForType(type);
            const clientId = setup && setup.client_id_field ? setup.client_id_field : t('config.providers.field_client_id_label');
            const clientSecret = setup && setup.client_secret_field ? setup.client_secret_field : t('config.providers.field_client_secret_label');
            return t('config.providers.oauth_setup_credentials_step_named', { clientId, clientSecret });
        }

        function providerOAuthPresetLabel(type) {
            const preset = providerOAuthPresetForType(type);
            if (!preset) return t('config.providers.oauth_preset_custom');
            return preset.label || t(preset.label_key || 'config.providers.oauth_preset_custom');
        }

        function providerOAuthPresetFieldValue(type, field, currentValue) {
            const value = (currentValue || '').trim();
            const preset = providerOAuthPresetForType(type);
            if (value && !(preset && field === 'scopes' && preset.legacy_scopes && preset.legacy_scopes.includes(value))) return value;
            return preset && preset[field] ? preset[field] : '';
        }

        function providerOAuthValueIsKnownPreset(field, value) {
            const normalized = (value || '').trim();
            if (!normalized) return true;
            return Object.values(PROVIDER_OAUTH_PRESETS).some(preset =>
                (preset[field] || '') === normalized ||
                (field === 'scopes' && preset.legacy_scopes && preset.legacy_scopes.includes(normalized))
            );
        }

        function providerOAuthConfigFromInputs(type) {
            return {
                auth_url: providerOAuthPresetFieldValue(type, 'auth_url', document.getElementById('prov-oauth-auth-url')?.value || ''),
                token_url: providerOAuthPresetFieldValue(type, 'token_url', document.getElementById('prov-oauth-token-url')?.value || ''),
                client_id: providerOAuthPresetFieldValue(type, 'client_id', document.getElementById('prov-oauth-client-id')?.value || ''),
                client_secret: (window.AuraConfigState?.getUserEnteredSecret(document.getElementById('prov-oauth-client-secret')) || '').trim(),
                scopes: providerOAuthPresetFieldValue(type, 'scopes', document.getElementById('prov-oauth-scopes')?.value || '')
            };
        }

        function providerApplyOAuthPresetForType(type, options) {
            const preset = providerOAuthPresetForType(type);
            const force = !!(options && options.force);
            const presetLabel = document.getElementById('prov-oauth-preset-label');
            const presetHelp = document.getElementById('prov-oauth-preset-help');
            const advanced = document.getElementById('prov-oauth-advanced');

            if (presetLabel) presetLabel.textContent = providerOAuthPresetLabel(type);
            if (presetHelp) presetHelp.textContent = preset ? t('config.providers.oauth_browser_hint') : t('config.providers.oauth_advanced_help');
            if (advanced && !preset) advanced.open = true;
            if (!preset) return;

            const applyField = (id, field) => {
                const input = document.getElementById(id);
                if (!input) return;
                if (force || providerOAuthValueIsKnownPreset(field, input.value)) {
                    input.value = preset[field] || '';
                }
            };
            applyField('prov-oauth-auth-url', 'auth_url');
            applyField('prov-oauth-token-url', 'token_url');
            applyField('prov-oauth-client-id', 'client_id');
            applyField('prov-oauth-scopes', 'scopes');
        }

        function providerRefreshOAuthSetupGuide(type) {
            const setupURL = providerOAuthSetupURL(type);
            const setupLink = document.getElementById('prov-oauth-provider-setup-link');
            const setupHint = document.getElementById('prov-oauth-provider-setup-hint');
            const setupSource = document.getElementById('prov-oauth-provider-setup-source');
            const redirectStep = document.getElementById('prov-oauth-step-redirect');
            const credentialsStep = document.getElementById('prov-oauth-step-credentials');
            if (setupLink) {
                setupLink.href = setupURL || '#';
                setupLink.setAttribute('aria-disabled', setupURL ? 'false' : 'true');
                setupLink.textContent = providerOAuthSetupOpenLabel(type);
                setupLink.classList.toggle('is-hidden', !setupURL);
            }
            if (setupHint) {
                setupHint.textContent = providerOAuthSetupHint(type);
            }
            if (setupSource) {
                const source = providerOAuthSetupSourceLabel(type);
                setupSource.textContent = source ? t('config.providers.oauth_setup_source', { source }) : '';
                setupSource.classList.toggle('is-hidden', !source);
            }
            if (redirectStep) redirectStep.textContent = providerOAuthSetupRedirectStep(type);
            if (credentialsStep) credentialsStep.textContent = providerOAuthSetupCredentialsStep(type);
        }

        function providerOAuthFieldLabel(field) {
            const labels = {
                provider: t('config.providers.oauth_field_provider'),
                auth_type: t('config.providers.oauth_field_auth_type'),
                oauth_auth_url: t('config.providers.oauth_field_auth_url'),
                oauth_token_url: t('config.providers.oauth_field_token_url'),
                oauth_client_id: t('config.providers.oauth_field_client_id')
            };
            return labels[field] || field;
        }

        function providerOAuthMissingFieldsText(st) {
            const fields = st && Array.isArray(st.missing_fields) ? st.missing_fields : [];
            if (!fields.length) return '';
            return t('config.providers.oauth_missing_fields', {
                fields: fields.map(providerOAuthFieldLabel).join(', ')
            });
        }

        function providerOAuthStatusText(st) {
            if (st && st.configured === false) return { cls: 'is-warn', text: t('config.providers.oauth_missing_config'), detail: providerOAuthMissingFieldsText(st) };
            if (st && st.authorized && !st.expired) return { cls: 'is-ok', text: t('config.providers.authorized'), detail: st.expiry ? `${t('config.providers.expires')}: ${new Date(st.expiry).toLocaleString()}` : '' };
            if (st && st.authorized && st.expired) return { cls: 'is-warn', text: t('config.providers.token_expired_reauth'), detail: '' };
            return { cls: 'is-error', text: t('config.providers.not_authorized_click'), detail: '' };
        }

        function providerOAuthStatusHTML(st) {
            const status = providerOAuthStatusText(st);
            const tone = status.cls === 'is-ok' ? 'prov-text-success' : (status.cls === 'is-warn' ? 'prov-text-warning' : 'prov-text-danger');
            return `<span class="${tone}">${escapeHtml(status.text)}</span>` + (status.detail ? ` <span class="prov-oauth-expiry">${escapeHtml(status.detail)}</span>` : '');
        }

        function providerOAuthActionLabel(st) {
            if (st && st.authorized && !st.expired) return t('config.providers.oauth_reauthorize');
            if (st && st.authorized && st.expired) return t('config.providers.oauth_reauthorize');
            return t('config.providers.oauth_connect');
        }

        function providerSetOAuthCardState(idx, st) {
            const statusEl = document.getElementById('oauth-status-' + idx);
            if (statusEl) {
                const status = providerOAuthStatusText(st);
                statusEl.textContent = status.text;
                statusEl.className = 'prov-provider-auth ' + status.cls;
                statusEl.title = status.detail || '';
            }
            const actionBtn = document.getElementById('oauth-action-' + idx);
            if (!actionBtn) return;
            actionBtn.textContent = providerOAuthActionLabel(st);
            const unavailable = st && st.configured === false;
            actionBtn.disabled = unavailable;
            actionBtn.title = unavailable ? (providerOAuthMissingFieldsText(st) || t('config.providers.oauth_connect_unavailable')) : '';
        }

        function providerSetOAuthModalStatus(st) {
            const statusEl = document.getElementById('prov-oauth-status');
            if (!statusEl) return;
            const status = providerOAuthStatusText(st);
            statusEl.className = `prov-oauth-status ${status.cls}`;
            statusEl.innerHTML = `<span>${escapeHtml(status.text)}</span>` + (status.detail ? `<small>${escapeHtml(status.detail)}</small>` : '');
        }

        function providerSetOAuthRedirectURI(st) {
            const redirectEl = document.getElementById('prov-oauth-redirect-uri');
            const copyBtn = document.getElementById('prov-oauth-copy-redirect');
            const redirectURI = st && st.redirect_uri ? st.redirect_uri : '';
            if (redirectEl) redirectEl.textContent = redirectURI || '...';
            if (copyBtn) {
                copyBtn.dataset.redirectUri = redirectURI;
                copyBtn.disabled = !redirectURI;
            }
        }

        function providerSetOAuthPopupFallback(visible, url, reason) {
            const fallback = document.getElementById('prov-oauth-popup-fallback');
            const link = document.getElementById('prov-oauth-direct-link');
            const help = document.getElementById('prov-oauth-direct-help');
            const copyBtn = document.getElementById('prov-oauth-copy-login-link');
            let loginURL = url || '';
            if (url) {
                try {
                    loginURL = new URL(url, window.location.href).href;
                } catch (e) {}
            }
            if (link && url) link.href = loginURL;
            if (help) {
                help.textContent = reason === 'blocked'
                    ? t('config.providers.oauth_popup_blocked')
                    : t('config.providers.oauth_direct_retry_help');
            }
            if (copyBtn) {
                copyBtn.dataset.loginUrl = loginURL;
                copyBtn.disabled = !loginURL;
            }
            if (fallback) {
                setHidden(fallback, !visible);
            } else if (visible && url) {
                providerShowOAuthDirectLink(loginURL);
            }
        }

        function providerShowOAuthDirectLink(url) {
            const wrap = document.getElementById('providers-list') || document.getElementById('content') || document.body;
            let banner = document.getElementById('provider-oauth-direct-banner');
            if (!banner) {
                banner = document.createElement('div');
                banner.id = 'provider-oauth-direct-banner';
                banner.className = 'prov-oauth-direct-banner';
                wrap.prepend(banner);
            }
            banner.innerHTML = `
                <div>
                    <strong>${escapeHtml(t('config.providers.oauth_popup_blocked'))}</strong>
                </div>
                <div class="prov-oauth-direct-actions">
                    <a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('config.providers.oauth_open_login'))}</a>
                    <button type="button" class="btn-save prov-btn-muted prov-btn-sm" id="provider-oauth-direct-copy" data-login-url="${escapeAttr(url)}">${escapeHtml(t('config.providers.oauth_copy_login_link'))}</button>
                </div>
                <button type="button" class="prov-icon-btn" aria-label="${escapeAttr(t('config.common.close'))}" title="${escapeAttr(t('config.common.close'))}" onclick="document.getElementById('provider-oauth-direct-banner')?.remove()">${cfgIcon('x')}</button>
            `;
            const copyBtn = document.getElementById('provider-oauth-direct-copy');
            if (copyBtn) {
                copyBtn.onclick = async () => {
                    const loginURL = copyBtn.dataset.loginUrl || '';
                    if (!loginURL) return;
                    try {
                        await navigator.clipboard.writeText(loginURL);
                        showToast(t('config.providers.oauth_login_link_copied'));
                    } catch (e) {
                        showToast(t('config.providers.copy_failed'), 'warn');
                    }
                };
            }
        }

        async function providerCopyOAuthRedirectURI() {
            const copyBtn = document.getElementById('prov-oauth-copy-redirect');
            const uri = copyBtn ? (copyBtn.dataset.redirectUri || '') : '';
            if (!uri) return;
            try {
                await navigator.clipboard.writeText(uri);
                showToast(t('config.providers.oauth_redirect_copied'));
            } catch (e) {
                showToast(t('config.providers.copy_failed'), 'warn');
            }
        }

        async function providerCopyOAuthLoginLink() {
            const copyBtn = document.getElementById('prov-oauth-copy-login-link');
            const url = copyBtn ? (copyBtn.dataset.loginUrl || '') : '';
            if (!url) return;
            try {
                await navigator.clipboard.writeText(url);
                showToast(t('config.providers.oauth_login_link_copied'));
            } catch (e) {
                showToast(t('config.providers.copy_failed'), 'warn');
            }
        }

        async function providerRefreshOAuthStatus(providerID) {
            if (!providerID) return null;
            const resp = await fetch('/api/oauth/status?provider=' + encodeURIComponent(providerID));
            const st = await resp.json();
            const idx = (providersCache || []).findIndex(p => p.id === providerID);
            if (idx >= 0) {
                providerSetOAuthCardState(idx, st);
            }
            providerSetOAuthModalStatus(st);
            providerSetOAuthRedirectURI(st);
            return st;
        }

        async function providerRefreshOAuthRedirectPreview(providerID) {
            try {
                const previewID = providerID || '__oauth_redirect_preview__';
                const resp = await fetch('/api/oauth/status?provider=' + encodeURIComponent(previewID));
                const st = await resp.json();
                providerSetOAuthRedirectURI(st);
                return st;
            } catch (e) {
                providerSetOAuthRedirectURI({ redirect_uri: window.location.origin + '/api/oauth/callback' });
                return null;
            }
        }

        function providerPollOAuthUntilConnected(providerID) {
            const startedAt = Date.now();
            const poll = () => {
                providerRefreshOAuthStatus(providerID).then(st => {
                    if (st && st.authorized && !st.expired) {
                        providerRenderCards();
                        return;
                    }
                    if (Date.now() - startedAt < 120000) {
                        setTimeout(poll, 3000);
                    }
                }).catch(() => {
                    if (Date.now() - startedAt < 120000) {
                        setTimeout(poll, 5000);
                    }
                });
            };
            setTimeout(poll, 3000);
        }

        function providerOAuthStartURL(providerID) {
            return '/api/oauth/start?provider=' + encodeURIComponent(providerID) + '&launch=1';
        }

        function providerPrepareOAuthPopup() {
            const popup = window.open('', '_blank');
            if (!popup || popup.closed || typeof popup.closed === 'undefined') {
                return null;
            }
            popup.opener = null;
            return popup;
        }

        function providerLaunchOAuthWindow(providerID, preparedPopup) {
            const url = providerOAuthStartURL(providerID);
            const popup = preparedPopup || providerPrepareOAuthPopup();
            if (!popup || popup.closed || typeof popup.closed === 'undefined') {
                return { opened: false, url };
            }
            popup.location.href = url;
            return { opened: true, url };
        }

        async function providerStartOAuthConnect(providerID, preparedPopup) {
            if (!providerID) {
                showToast(t('config.providers.oauth_save_first'), 'warn');
                return;
            }
            const statusEl = document.getElementById('prov-oauth-status');
            if (statusEl) {
                statusEl.className = 'prov-oauth-status is-warn';
                statusEl.textContent = t('config.providers.oauth_waiting');
            }
            const launch = providerLaunchOAuthWindow(providerID, preparedPopup);
            providerSetOAuthPopupFallback(!launch.opened || !!document.getElementById('prov-oauth-popup-fallback'), launch.url, launch.opened ? 'retry' : 'blocked');
            if (!launch.opened) {
                showToast(t('config.providers.oauth_popup_blocked'), 'warn');
                if (statusEl) statusEl.textContent = t('config.providers.oauth_popup_blocked');
            } else if (statusEl) {
                statusEl.textContent = t('config.providers.oauth_started');
            }
            providerPollOAuthUntilConnected(providerID);
        }

        async function providerSubmitOAuthPaste(providerID) {
            const input = document.getElementById('prov-oauth-paste-url');
            const pastedURL = input ? input.value.trim() : '';
            if (!providerID || !pastedURL) {
                showToast(t('config.providers.oauth_paste_help'), 'warn');
                return;
            }
            const resp = await fetch('/api/oauth/manual', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: pastedURL })
            });
            const result = await resp.json().catch(() => ({}));
            if (!resp.ok || result.success === false) {
                showToast(result.message || t('config.common.error'), 'error');
                return;
            }
            showToast(result.message || t('config.providers.oauth_paste_success'));
            if (input) input.value = '';
            await providerRefreshOAuthStatus(providerID);
            providerRenderCards();
        }

        function providerHandleOAuthPayload(data) {
            if (!data || data.type !== 'aurago:oauth-provider-connected') return;
            const idInput = document.getElementById('prov-id');
            const providerID = data.provider_id || (idInput ? idInput.value.trim() : '');
            if (!providerID) return;
            providerRefreshOAuthStatus(providerID).then(async () => { if (!document.getElementById('provider-dialog')) await loadProviders(); providerRenderCards(); }).catch(() => {});
        }

        function providerHandleOAuthMessage(event) {
            if (event.origin !== window.location.origin) return;
            providerHandleOAuthPayload(event.data || {});
        }

        function providerHandleOAuthBroadcast(event) {
            providerHandleOAuthPayload(event.data || {});
        }

        if (!window.__auragoProviderOAuthMessageHandler) {
            window.addEventListener('message', providerHandleOAuthMessage);
            window.__auragoProviderOAuthMessageHandler = true;
        }
        if (!window.__auragoProviderOAuthBroadcastHandler) {
            try {
                const oauthChannel = new BroadcastChannel('aurago-oauth');
                oauthChannel.onmessage = providerHandleOAuthBroadcast;
                window.__auragoProviderOAuthBroadcastChannel = oauthChannel;
                window.__auragoProviderOAuthBroadcastHandler = true;
            } catch (e) {}
        }

        async function providerLoadCatalog() {
            if (_providerCatalogCache) return _providerCatalogCache;
            if (_providerCatalogPromise) return _providerCatalogPromise;
            _providerCatalogPromise = fetch('/api/models/catalog')
                .then(async resp => {
                    if (!resp.ok) throw new Error('catalog unavailable');
                    const json = await resp.json();
                    _providerCatalogCache = json;
                    return json;
                })
                .catch(() => null)
                .finally(() => { _providerCatalogPromise = null; });
            return _providerCatalogPromise;
        }

        function providerCatalogTypes() {
            const types = [...PROVIDER_TYPE_FALLBACKS];
            const seen = new Set(types);
            const providers = (_providerCatalogCache && _providerCatalogCache.providers) || [];
            providers
                .filter(p => p && !p.catalog_only && p.aura_provider_type)
                .forEach(p => {
                    if (!seen.has(p.aura_provider_type)) {
                        seen.add(p.aura_provider_type);
                        types.push(p.aura_provider_type);
                    }
                });
            return types;
        }

        function providerCatalogProvider(type) {
            const typ = (type || '').toLowerCase();
            const providers = (_providerCatalogCache && _providerCatalogCache.providers) || [];
            return providers.find(p => p.aura_provider_type === typ || p.id === typ) || null;
        }

        function providerCatalogModelsForType(type) {
            const typ = (type || '').toLowerCase();
            const models = (_providerCatalogCache && _providerCatalogCache.models) || [];
            return models
                .filter(m => m && m.provider === typ && !m.catalog_only)
                .sort((a, b) => (a.id || '').localeCompare(b.id || ''));
        }

        function providerBaseURLForType(type) {
            const typ = (type || '').toLowerCase();
            const catalogModel = providerCatalogModelsForType(typ).find(m => m.base_url);
            return (catalogModel && catalogModel.base_url) || PROVIDER_BASE_URL_FALLBACKS[typ] || '';
        }

        function providerAutoURLHintForType(type) {
            const typ = (type || '').toLowerCase();
            if (typ === 'workers-ai') return t('config.providers.workers_ai_url_auto');
            if (typ === 'manifest') return t('config.providers.manifest_url_auto');
            if (typ === 'omniroute') return t('config.providers.omniroute_url_auto');
            return '';
        }

        function providerKnownBaseURLs() {
            const urls = new Set(Object.values(PROVIDER_BASE_URL_FALLBACKS).filter(Boolean));
            const models = (_providerCatalogCache && _providerCatalogCache.models) || [];
            models.forEach(m => { if (m.base_url) urls.add(m.base_url); });
            return urls;
        }

        function providerTypeLabel(typ) {
            const slug = String(typ || '');
            const key = 'config.providers.type_' + slug.replace(/-/g, '_');
            const label = t(key);
            if (label && label !== key && label !== slug) return label;
            if (PROVIDER_TYPE_DISPLAY[slug]) return PROVIDER_TYPE_DISPLAY[slug];
            if (label && label !== key) return label;
            const provider = providerCatalogProvider(slug);
            return (provider && provider.name) || slug;
        }

        function providerCatalogModelCost(model) {
            const cost = (model && model.cost) || {};
            return {
                id: model.id,
                inputPerMillion: cost.input || 0,
                outputPerMillion: cost.output || 0
            };
        }

        function providerRenderCatalogModelPicker(type) {
            const select = document.getElementById('prov-catalog-model');
            if (!select) return;
            const models = providerCatalogModelsForType(type);
            if (models.length === 0) {
                select.innerHTML = '';
                setHidden(select, true);
                return;
            }
            const modelInput = document.getElementById('prov-model');
            const currentModel = (modelInput && modelInput.value || '').trim();
            select.innerHTML = `<option value="">${escapeHtml(t('config.providers.catalog_model_placeholder'))}</option>` +
                models.slice(0, 800).map(model => {
                    const label = model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id;
                    return `<option value="${escapeAttr(model.id)}"${model.id === currentModel ? ' selected' : ''}>${escapeHtml(label)}</option>`;
                }).join('');
            setHidden(select, false);
            select.onchange = () => {
                const picked = models.find(model => model.id === select.value);
                if (!picked || !modelInput) return;
                modelInput.value = picked.id;
                modelInput.dispatchEvent(new Event('input', { bubbles: true }));
                updateProviderModelCost(providerCatalogModelCost(picked));
            };
        }

        function providerBindModalTabs() {
            const tabs = Array.from(document.querySelectorAll('#provider-dialog [data-prov-tab]'));
            const panels = Array.from(document.querySelectorAll('#provider-dialog [data-prov-panel]'));
            if (!tabs.length) return;
            const activate = (id) => {
                tabs.forEach(tab => {
                    const active = tab.getAttribute('data-prov-tab') === id;
                    tab.classList.toggle('is-active', active);
                    tab.setAttribute('aria-selected', active ? 'true' : 'false');
                    tab.tabIndex = active ? 0 : -1;
                });
                panels.forEach(panel => setHidden(panel, panel.getAttribute('data-prov-panel') !== id));
            };
            tabs.forEach((tab, index) => {
                const id = tab.dataset.provTab;
                tab.id = 'prov-tab-' + id;
                tab.setAttribute('aria-controls', 'prov-panel-' + id);
                const panel = panels.find(panel => panel.dataset.provPanel === id);
                if (panel) {
                    panel.id = 'prov-panel-' + id;
                    panel.setAttribute('role', 'tabpanel');
                    panel.setAttribute('aria-labelledby', tab.id);
                }
                tab.addEventListener('click', () => activate(tab.getAttribute('data-prov-tab')));
                tab.addEventListener('keydown', event => {
                    const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
                    if (next == null) return;
                    event.preventDefault();
                    activate(tabs[next].dataset.provTab);
                    tabs[next].focus();
                });
            });
            activate(tabs[0].dataset.provTab);
        }

        function providerShowModal(title, data, onSave) {
            // Remove existing modal
            const existing = document.getElementById('provider-dialog');
            if (existing) { existing._providerForceClose?.(); closeModal('provider-dialog'); existing.remove(); }

            let overlay = null;
            let copilotPollInterval = null;
            let forceClose = false;
            let modalSaving = false;
            let apiKeyCleared = false;
            let oauthSecretCleared = false;
            let budgetStateChangeHandler = null;
            let providerDraftVersion = 0;
            const modalRevision = providersRevision;
            const requests = new AbortController();
            let initialModalSnapshot = '';
            function providerModalSnapshot() {
                const ids = [
                    'prov-id', 'prov-name', 'prov-usage', 'prov-type', 'prov-url', 'prov-account-id', 'prov-model',
                    'prov-context-window', 'prov-max-output-tokens',
                    'prov-auth-type', 'prov-copy-key-from', 'prov-key', 'prov-oauth-client-id',
                    'prov-oauth-client-secret', 'prov-oauth-auth-url', 'prov-oauth-token-url',
                    'prov-oauth-scopes'
                ];
                const fields = {};
                ids.forEach(id => {
                    const el = document.getElementById(id);
                    if (!el) return;
                    if (id === 'prov-key' || id === 'prov-oauth-client-secret') {
                        fields[id] = window.AuraConfigState?.getUserEnteredSecret(el) || '';
                    } else {
                        fields[id] = el.value || '';
                    }
                });
                return JSON.stringify({
                    fields, apiKeyCleared, oauthSecretCleared,
                    models: providerGetModels(),
                    capabilities: providerReadCapabilities()
                });
            }
            function providerModalDirty() {
                return !!initialModalSnapshot && providerModalSnapshot() !== initialModalSnapshot;
            }
            // Everything the dialog owns is released once the shared modal controller has closed it.
            function releaseProviderModal() {
                requests.abort();
                if (budgetStateChangeHandler) {
                    document.removeEventListener('cfg:statechange', budgetStateChangeHandler);
                    budgetStateChangeHandler = null;
                }
                const picker = document.getElementById('pricing-picker-overlay');
                if (picker && picker._providerOwner === overlay) { closeModal('pricing-picker-overlay'); picker.remove(); }
                if (copilotPollInterval) {
                    clearInterval(copilotPollInterval);
                    copilotPollInterval = null;
                }
                overlay.remove();
            }
            function closeProviderModal() {
                forceClose = true;
                closeModal('provider-dialog');
            }
            // Close button, backdrop and Escape all end up here (openModal canClose): unsaved edits ask first.
            function providerModalCanClose() {
                if (forceClose) return true;
                if (modalSaving) return false;
                if (providerModalDirty()) {
                    requestCloseProviderModal();
                    return false;
                }
                return true;
            }
            async function requestCloseProviderModal() {
                if (modalSaving) return;
                if (providerModalDirty()) {
                    const confirmed = await showConfirm(
                        t('config.providers.discard_changes_confirm_title'),
                        t('config.providers.discard_changes_confirm')
                    );
                    if (!confirmed) return;
                }
                closeProviderModal();
            }

            const currentAuthType = data.auth_type || 'api_key';
            const isOAuth = currentAuthType === 'oauth2';
            const currentType = data.type || 'openai';
            const isManagedGatewayInitial = currentType === 'manifest' || currentType === 'omniroute';
            const isAutoURLInitial = ['workers-ai', 'cloudflare-rest'].includes(currentType) || isManagedGatewayInitial;
            const initialURLHint = currentType === 'omniroute' ? t('config.providers.omniroute_url_auto') : (currentType === 'manifest' ? t('config.providers.manifest_url_auto') : t('config.providers.workers_ai_url_auto'));
            const initialOAuthPreset = providerOAuthPresetForType(currentType);
            const initialOAuthAuthURL = providerOAuthPresetFieldValue(currentType, 'auth_url', data.oauth_auth_url || '');
            const initialOAuthTokenURL = providerOAuthPresetFieldValue(currentType, 'token_url', data.oauth_token_url || '');
            const initialOAuthClientID = providerOAuthPresetFieldValue(currentType, 'client_id', data.oauth_client_id || '');
            const initialOAuthScopes = providerOAuthPresetFieldValue(currentType, 'scopes', data.oauth_scopes || '');
            const initialOAuthAdvancedOpen = initialOAuthPreset ? '' : ' open';
            const initialOAuthPresetHelp = initialOAuthPreset ? t('config.providers.oauth_browser_hint') : t('config.providers.oauth_advanced_help');
            const initialOAuthSetupURL = providerOAuthSetupURL(currentType);

            const dialogBody = `
                <div class="prov-tabs" role="tablist">
                    <button type="button" class="prov-tab is-active" role="tab" aria-selected="true" data-prov-tab="identity">${escapeHtml(t('config.providers.tab_identity'))}</button>
                    <button type="button" class="prov-tab" role="tab" aria-selected="false" data-prov-tab="model">${escapeHtml(t('config.providers.tab_model'))}</button>
                    <button type="button" class="prov-tab" role="tab" aria-selected="false" data-prov-tab="capabilities">${escapeHtml(t('config.providers.tab_capabilities'))}</button>
                    <button type="button" class="prov-tab" role="tab" aria-selected="false" data-prov-tab="pricing">${escapeHtml(t('config.providers.tab_pricing'))}</button>
                    <button type="button" class="prov-tab" role="tab" aria-selected="false" data-prov-tab="auth">${escapeHtml(t('config.providers.tab_auth'))}</button>
                    <button type="button" class="prov-tab" role="tab" aria-selected="false" data-prov-tab="diagnostics">${escapeHtml(t('config.providers.tab_diagnostics'))}</button>
                </div>
                <div class="prov-tab-panel" data-prov-panel="identity">
                <div class="field-group">
                    <div class="field-label">${t('config.providers.field_name')}</div>
                    <input class="field-input" id="prov-name" value="${escapeAttr(data.name || '')}" placeholder="${t('config.providers.display_name')}">
                </div>
                <div class="field-group">
                    <div class="field-label">${t('config.providers.field_id_label')}</div>
                    <div class="field-help">${t('config.providers.id_help')}</div>
                    <input class="field-input ${data._editMode ? 'is-disabled' : ''}" id="prov-id" value="${escapeAttr(data.id || '')}" placeholder="${t('config.providers.id_placeholder')}" ${data._editMode ? 'disabled' : ''}>
                </div>
                <div class="field-group">
                    <div class="field-label">${t('config.providers.usage_label')}</div>
                    <div class="field-help">${t('config.providers.usage_help')}</div>
                    <select class="field-select" id="prov-usage">
                        <option value="general"${data.usage === 'decisions' ? '' : ' selected'}>${escapeHtml(t('config.providers.usage_general'))}</option>
                        <option value="decisions"${data.usage === 'decisions' ? ' selected' : ''}>${escapeHtml(t('config.providers.usage_decisions'))}</option>
                    </select>
                </div>
                <div class="field-group">
                    <div class="field-label">${t('config.providers.field_type_label')}</div>
                    <div class="field-help">${t('config.providers.type_help')}</div>
                    <select class="field-select" id="prov-type">
                        ${providerCatalogTypes().map(typ =>
                            `<option value="${typ}"${data.type === typ ? ' selected' : ''}>${escapeHtml(providerTypeLabel(typ))}</option>`
                        ).join('')}
                    </select>
                </div>
                <div class="field-group">
                    <div class="field-label">${t('config.providers.field_base_url_label')}</div>
                    <input class="field-input ${isAutoURLInitial ? 'is-disabled' : ''}" id="prov-url" value="${escapeAttr(isAutoURLInitial ? '' : (data.base_url || ''))}" placeholder="${isAutoURLInitial ? initialURLHint : (providerBaseURLForType(data.type) || PROVIDER_BASE_URL_FALLBACKS.openrouter)}" ${isAutoURLInitial ? 'disabled' : ''}>
                    <div id="prov-url-auto-hint" class="prov-field-hint ${isAutoURLInitial ? '' : 'is-hidden'}">${initialURLHint}</div>
                </div>

                <!-- Workers AI Account ID (only visible when type = workers-ai) -->
                <div id="prov-account-id-block" class="field-group ${['workers-ai','cloudflare-rest'].includes(data.type || '') ? '' : 'is-hidden'}">
                    <div class="field-label">${t('config.providers.account_id')}</div>
                    <div class="field-help">${t('config.providers.account_id_help')}</div>
                    <input class="field-input" id="prov-account-id" value="${escapeAttr(data.account_id || '')}" placeholder="${t('config.providers.account_id_placeholder')}">
                </div>
                <div id="prov-gateway-id-block" class="field-group ${data.type === 'cloudflare-rest' ? '' : 'is-hidden'}">
                    <label class="field-label" for="prov-gateway-id">${t('config.providers.gateway_id')}</label>
                    <input class="field-input" id="prov-gateway-id" value="${escapeAttr(data.gateway_id || '')}">
                    <div class="field-help">${t('config.providers.hint.cloudflare_rest')}</div>
                </div>
                </div>
                <div class="prov-tab-panel is-hidden" data-prov-panel="model">
                <div class="field-group">
                    <div class="field-label">${t('config.providers.field_model_label')}</div>
                    <input class="field-input" id="prov-model" value="${escapeAttr(data.model || '')}" placeholder="${t('config.providers.model_placeholder')}">
                    <select class="field-select prov-catalog-model-picker is-hidden" id="prov-catalog-model"></select>
                </div>

                <div class="field-group">
                    <div class="field-label">${t('config.providers.field_context_window_label')}</div>
                    <div class="field-help">${t('config.providers.model_limit_override_help')}</div>
                    <input class="field-input" id="prov-context-window" type="number" min="0" step="1" value="${Number(data.context_window) > 0 ? Number(data.context_window) : 0}">
                    <div class="prov-field-hint">${providerLimitDisplay(data.context_window, data.effective_context_window, data.context_window_source)}</div>
                </div>
                <div class="field-group">
                    <div class="field-label">${t('config.providers.field_max_output_tokens_label')}</div>
                    <div class="field-help">${t('config.providers.model_limit_override_help')}</div>
                    <input class="field-input" id="prov-max-output-tokens" type="number" min="0" step="1" value="${Number(data.max_output_tokens) > 0 ? Number(data.max_output_tokens) : 0}">
                    <div class="prov-field-hint">${providerLimitDisplay(data.max_output_tokens, data.effective_max_output_tokens, data.max_output_tokens_source)}</div>
                </div>

                <!-- Ollama model query (only visible when type = ollama) -->
                <div id="prov-ollama-block" class="field-group prov-provider-type-block is-ollama ${(data.type || 'openai') === 'ollama' ? '' : 'is-hidden'}">
                    <div class="prov-type-block-actions">
                        <button type="button" class="btn-save prov-btn-xs" onclick="queryOllamaModelsInModal()">
                            ${t('config.providers.query_models')}
                        </button>
                        <span id="prov-ollama-spinner" class="prov-inline-muted is-hidden">${cfgIcon('loader')} ${t('config.providers.loading')}</span>
                    </div>
                    <div id="prov-ollama-result" class="prov-ollama-result is-hidden">
                        <div class="prov-ollama-label">${t('config.providers.available_models')}</div>
                        <div id="prov-ollama-models" class="prov-ollama-models"></div>
                        <div id="prov-ollama-error" class="prov-ollama-error is-hidden"></div>
                    </div>
                </div>

                <!-- OpenRouter model browser (only visible when type = openrouter) -->
                <div id="prov-openrouter-block" class="field-group prov-provider-type-block is-openrouter ${(data.type || 'openai') === 'openrouter' ? '' : 'is-hidden'}">
                    <div class="prov-type-block-actions">
                        <button type="button" class="btn-save prov-openrouter-btn" onclick="providerOpenModalOpenRouter()">
                            ${cfgIcon('globe')} ${t('config.providers.open_model_browser')}
                        </button>
                        <span class="prov-inline-muted">${t('config.providers.browse_openrouter')}</span>
                    </div>
                </div>
                </div>
                <div class="prov-tab-panel is-hidden" data-prov-panel="capabilities">
                <div class="field-group" id="prov-capabilities-block">
                    <div class="prov-model-pricing-head">
                        <div class="field-label prov-model-pricing-title">${cfgIcon('puzzle')} ${t('config.providers.capabilities_title')}</div>
                        <button type="button" class="btn-save prov-btn-muted prov-btn-xs" id="prov-cap-reset">
                            ${t('config.providers.cap_use_detected')}
                        </button>
                    </div>
                    <div class="prov-field-hint" id="prov-cap-source"></div>
                    <div class="prov-cap-row">
                        <div class="toggle-wrap">
                            <div class="toggle" id="prov-cap-tool-calling" aria-labelledby="prov-cap-tool-calling-label" onclick="providerToggleCapability(this)"></div>
                            <span class="toggle-label" id="prov-cap-tool-calling-label">${t('config.providers.cap_tool_calling')}</span>
                        </div>
                    </div>
                    <div class="prov-cap-row">
                        <div class="toggle-wrap">
                            <div class="toggle" id="prov-cap-structured-outputs" aria-labelledby="prov-cap-structured-outputs-label" onclick="providerToggleCapability(this)"></div>
                            <span class="toggle-label" id="prov-cap-structured-outputs-label">${t('config.providers.cap_structured_outputs')}</span>
                        </div>
                    </div>
                    <div class="prov-cap-row">
                        <div class="toggle-wrap">
                            <div class="toggle" id="prov-cap-multimodal" aria-labelledby="prov-cap-multimodal-label" onclick="providerToggleCapability(this)"></div>
                            <span class="toggle-label" id="prov-cap-multimodal-label">${t('config.providers.cap_multimodal')}</span>
                        </div>
                    </div>
                </div>
                </div>
                <div class="prov-tab-panel is-hidden" data-prov-panel="pricing">
                <!-- Model Pricing Table -->
                <div class="field-group">
                    <div class="prov-model-pricing-head">
                        <div class="field-label prov-model-pricing-title">${t('config.providers.model_pricing')}</div>
                        <div class="prov-model-pricing-actions">
                            <button type="button" class="btn-save prov-fetch-pricing-btn ${['openrouter','openai','anthropic','google','ollama','deepseek','groq','mistral','xai','moonshot','qwen','zai','llamacpp','lmstudio'].includes(data.type || 'openai') ? '' : 'is-hidden'}" id="prov-fetch-pricing-btn">
                                ${cfgIcon('download')}<span>${t('config.providers.fetch_pricing')}</span>
                            </button>
                            <button type="button" class="btn-save prov-btn-muted prov-btn-xs" onclick="providerAddModelRow()">
                                + ${t('config.providers.add_model')}
                            </button>
                        </div>
                    </div>
                    <div id="prov-models-table-wrap">
                        <div id="prov-models-search-wrap" class="is-hidden prov-model-search-wrap">
                            <input class="field-input prov-model-search-input" id="prov-models-filter" type="search" autocomplete="off"
                                   placeholder="${escapeHtml(t('config.providers.filter_models'))}"
                                   oninput="providerRenderModelsTable()">
                            <div id="prov-models-count" class="prov-model-count is-hidden"></div>
                        </div>
                        <table class="prov-model-table" id="prov-models-table">
                            <thead>
                                <tr class="prov-model-head-row">
                                    <th class="prov-model-head-cell">${t('config.providers.model_name')}</th>
                                    <th class="prov-model-head-cell is-right">${t('config.providers.input_cost')}</th>
                                    <th class="prov-model-head-cell is-right">${t('config.providers.output_cost')}</th>
                                    <th class="prov-model-head-cell is-actions"></th>
                                </tr>
                            </thead>
                            <tbody id="prov-models-body"></tbody>
                        </table>
                        <div id="prov-models-empty" class="prov-model-empty is-hidden">
                            ${t('config.providers.no_models_configured')}
                        </div>
                    </div>
                </div>
                </div>
                <div class="prov-tab-panel is-hidden" data-prov-panel="auth">
                <!-- Auth Type Toggle -->
                <div class="field-group">
                    <div class="field-label">${t('config.providers.authentication')}</div>
                    <select class="field-select" id="prov-auth-type">
                        <option value="api_key"${currentAuthType !== 'oauth2' ? ' selected' : ''}>${t('config.providers.auth_type_api_key_option')}</option>
                        <option value="oauth2"${currentAuthType === 'oauth2' ? ' selected' : ''}>${t('config.providers.auth_type_oauth2_option')}</option>
                    </select>
                </div>

                <!-- API Key section (visible when auth_type = api_key) -->
                <div id="prov-apikey-section" class="${isOAuth ? 'is-hidden' : ''}">
                    <div class="field-group" id="prov-copykey-group">
                        <div class="field-label">${t('config.providers.copy_key_label')}</div>
                        <select class="field-select" id="prov-copy-key-from">
                            <option value="">${t('config.providers.copy_key_none')}</option>
                        </select>
                    </div>
                    <div class="field-group">
                        <div class="field-label">${t('config.providers.field_api_key_label')}</div>
                        <div id="prov-key-hint" class="prov-field-hint">${PROVIDER_HINTS[data.type || 'openai'] ? t(PROVIDER_HINTS[data.type || 'openai']) : t(PROVIDER_HINTS.openai)}</div>
                        <div class="password-wrap">
                            <input class="field-input" id="prov-key" type="password" value="${escapeAttr(data.api_key === '••••••••' ? '' : (data.api_key || ''))}" placeholder="${data.api_key === '••••••••' ? t('config.providers.key_placeholder_existing') : t('config.providers.api_key_placeholder')}" autocomplete="off">
                            <button type="button" class="password-toggle" data-visible="false" onclick="togglePassword(this)">${EYE_OPEN_SVG}</button>
                        </div>
                        ${data.api_key === '••••••••' ? `<div class="prov-field-hint">${t('config.providers.keep_existing_key')}</div><button type="button" id="prov-clear-api-key" class="btn-save prov-btn-muted prov-btn-xs">${escapeHtml(t('config.providers.remove_credential'))}</button>` : ''}
                    </div>
                </div>

                <!-- OAuth2 section (visible when auth_type = oauth2) -->
                <div id="prov-oauth-section" class="${isOAuth ? '' : 'is-hidden'}">
                    <div class="field-group prov-oauth-browser-box">
                        <div class="prov-oauth-setup-head">
                            <div>
                                <div class="field-label">${t('config.providers.oauth_setup_title')}</div>
                                <div class="field-help" id="prov-oauth-preset-help">${initialOAuthPresetHelp}</div>
                            </div>
                            <a id="prov-oauth-provider-setup-link" class="btn-save prov-btn-muted prov-btn-sm ${initialOAuthSetupURL ? '' : 'is-hidden'}" href="${escapeAttr(initialOAuthSetupURL || '#')}" target="_blank" rel="noopener noreferrer" aria-disabled="${initialOAuthSetupURL ? 'false' : 'true'}">
                                ${providerOAuthSetupOpenLabel(currentType)}
                            </a>
                        </div>
                        <span class="pw-badge" data-status="idle" id="prov-oauth-preset-label">${providerOAuthPresetLabel(currentType)}</span>
                        <div class="field-help" id="prov-oauth-provider-setup-hint">
                            ${providerOAuthSetupHint(currentType)}
                        </div>
                        <div class="prov-field-hint" id="prov-oauth-agodesk-hint">
                            ${t('config.providers.oauth_setup_agodesk_hint')}
                        </div>
                        <div class="prov-field-hint prov-oauth-source ${providerOAuthSetupSourceLabel(currentType) ? '' : 'is-hidden'}" id="prov-oauth-provider-setup-source">
                            ${providerOAuthSetupSourceLabel(currentType) ? t('config.providers.oauth_setup_source', { source: providerOAuthSetupSourceLabel(currentType) }) : ''}
                        </div>
                        <div class="prov-oauth-redirect-box">
                            <div>
                                <div class="field-label">${t('config.providers.oauth_redirect_uri_label')}</div>
                                <div class="field-help">${t('config.providers.oauth_redirect_uri_help')}</div>
                                <code id="prov-oauth-redirect-uri" class="prov-oauth-redirect-uri">...</code>
                            </div>
                            <button type="button" class="btn-save prov-btn-muted prov-btn-sm" id="prov-oauth-copy-redirect" disabled>
                                ${t('config.providers.oauth_copy_redirect')}
                            </button>
                        </div>
                        <ol class="prov-oauth-steps">
                            <li id="prov-oauth-step-redirect">${providerOAuthSetupRedirectStep(currentType)}</li>
                            <li id="prov-oauth-step-credentials">${providerOAuthSetupCredentialsStep(currentType)}</li>
                            <li>${data._editMode ? t('config.providers.oauth_setup_connect_step') : t('config.providers.oauth_setup_save_connect_step')}</li>
                            <li>${t('config.providers.oauth_setup_callback_step')}</li>
                        </ol>
                    </div>
                    <div class="field-group">
                        <div class="field-label">${t('config.providers.field_client_id_label')}</div>
                        <input class="field-input" id="prov-oauth-client-id" value="${escapeAttr(initialOAuthClientID)}" placeholder="${t('config.providers.client_id_placeholder')}">
                    </div>
                    <div class="field-group">
                        <div class="field-label">${t('config.providers.field_client_secret_label')}</div>
                        <div class="password-wrap">
                            <input class="field-input" id="prov-oauth-client-secret" type="password" value="${escapeAttr(data.oauth_client_secret === '••••••••' ? '' : (data.oauth_client_secret || ''))}" placeholder="${data.oauth_client_secret === '••••••••' ? t('config.providers.key_placeholder_existing') : t('config.providers.client_secret_placeholder')}" autocomplete="off">
                            <button type="button" class="password-toggle" data-visible="false" onclick="togglePassword(this)">${EYE_OPEN_SVG}</button>
                        </div>
                        ${data.oauth_client_secret === '••••••••' ? `<div class="prov-field-hint">${t('config.providers.keep_existing_secret')}</div>` : ''}
                    </div>
                    <details class="prov-oauth-advanced" id="prov-oauth-advanced"${initialOAuthAdvancedOpen}>
                        <summary>${t('config.providers.oauth_advanced_toggle')}</summary>
                        <div class="field-help">${t('config.providers.oauth_advanced_help')}</div>
                        <div class="field-group">
                            <div class="field-label">${t('config.providers.field_auth_url_label')}</div>
                            <div class="field-help">${t('config.providers.oauth_auth_url_help')}</div>
                            <input class="field-input" id="prov-oauth-auth-url" value="${escapeAttr(initialOAuthAuthURL)}" placeholder="${t('config.providers.auth_url_placeholder')}">
                        </div>
                        <div class="field-group">
                            <div class="field-label">${t('config.providers.field_token_url_label')}</div>
                            <div class="field-help">${t('config.providers.oauth_token_url_help')}</div>
                            <input class="field-input" id="prov-oauth-token-url" value="${escapeAttr(initialOAuthTokenURL)}" placeholder="${t('config.providers.token_url_placeholder')}">
                        </div>
                        <div class="field-group">
                            <div class="field-label">${t('config.providers.field_scopes')}</div>
                            <div class="field-help">${t('config.providers.oauth_scopes_help')}</div>
                            <input class="field-input" id="prov-oauth-scopes" value="${escapeAttr(initialOAuthScopes)}" placeholder="${t('config.providers.scopes_placeholder')}">
                        </div>
                    </details>
                    ${data._editMode && currentAuthType === 'oauth2' ? `
                    <div class="field-group prov-oauth-connect-panel">
                        <div class="prov-oauth-connect-head">
                            <div>
                                <div class="field-label">${t('config.providers.oauth_connect_title')}</div>
                                <div class="field-help">${t('config.providers.oauth_connect_hint')}</div>
                            </div>
                            <div id="prov-oauth-status" class="prov-oauth-status is-warn">${t('config.providers.checking_status')}</div>
                        </div>
                        <div class="prov-oauth-actions">
                            <button type="button" class="btn-save prov-oauth-authorize-btn" id="prov-oauth-authorize-btn">
                                ${t('config.providers.oauth_connect')}
                            </button>
                            <button type="button" class="btn-save prov-oauth-revoke-btn" id="prov-oauth-revoke-btn">
                                ${t('config.providers.revoke_token')}
                            </button>
                        </div>
                        <div id="prov-oauth-popup-fallback" class="prov-oauth-direct-box is-hidden">
                            <div class="field-help" id="prov-oauth-direct-help">${t('config.providers.oauth_direct_retry_help')}</div>
                            <div class="prov-oauth-direct-actions">
                                <a id="prov-oauth-direct-link" class="btn-save prov-btn-sm" href="#" target="_blank" rel="noopener noreferrer">${t('config.providers.oauth_open_login')}</a>
                                <button type="button" class="btn-save prov-btn-muted prov-btn-sm" id="prov-oauth-copy-login-link" disabled>
                                    ${t('config.providers.oauth_copy_login_link')}
                                </button>
                            </div>
                        </div>
                        <div class="prov-oauth-paste-box">
                            <div class="field-label">${t('config.providers.oauth_paste_label')}</div>
                            <div class="field-help">${t('config.providers.oauth_paste_help')}</div>
                            <div class="prov-oauth-paste-row">
                                <input class="field-input" id="prov-oauth-paste-url" value="" placeholder="${escapeAttr(t('config.providers.oauth_paste_placeholder'))}">
                                <button type="button" class="btn-save prov-btn-muted prov-btn-sm" id="prov-oauth-paste-submit">
                                    ${t('config.providers.oauth_paste_submit')}
                                </button>
                            </div>
                        </div>
                    </div>
                    ` : ''}
                </div>

                <!-- Copilot Auth Block (only visible for copilot type) -->
                <div id="prov-copilot-block" class="field-group prov-group-divider ${(data.type || 'openai') === 'copilot' ? '' : 'is-hidden'}">
                    <div class="field-label">GitHub Copilot</div>
                    <div id="copilot-auth-status" class="prov-field-hint"${data._copilotAuthorized ? ' data-state="success"' : ''}>${data._copilotAuthorized ? t('config.providers.copilot_authorized') : t('config.providers.copilot_not_authorized')}</div>
                    <div id="copilot-auth-actions">
                        <button type="button" class="btn-save" id="copilot-start-auth-btn">
                            ${cfgIcon('key')} ${t('config.providers.copilot_start_auth')}
                        </button>
                    </div>
                    <div id="copilot-device-code-area" class="is-hidden pw-u-mt-8">
                        <div class="prov-field-hint">${t('config.providers.copilot_visit_code')}</div>
                        <div class="pw-u-my-8">
                            <a id="copilot-verification-link" href="#" target="_blank" class="pw-u-accent-text">https://github.com/login/device</a>
                        </div>
                        <div class="pw-u-device-code" id="copilot-user-code">----</div>
                        <button type="button" class="btn-save prov-btn-sm pw-u-mt-8" id="copilot-check-status-btn">
                            ${cfgIcon('refresh')} ${t('config.providers.copilot_check_auth')}
                        </button>
                    </div>
                </div>
                </div>

                <section class="prov-tab-panel is-hidden" data-prov-panel="diagnostics">
                    <p class="field-help">${escapeHtml(t('config.providers.diagnostics_help'))}</p>
                    <div id="prov-runtime-status" role="status">${escapeHtml(t('config.providers.status_unknown'))}</div>
                    <p class="field-help">${escapeHtml(t('config.providers.saved_test_help'))}</p>
                    <div class="prov-type-block-actions">
                        <button type="button" class="btn-save prov-btn-muted" id="prov-test-metadata" data-config-action-draft="true">${escapeHtml(t('config.providers.metadata_test'))}</button>
                        <button type="button" class="btn-save prov-btn-muted" id="prov-test-generation" data-config-action-draft="true">${escapeHtml(t('config.providers.generation_test'))}</button>
                    </div>
                    <p id="prov-generation-budget-hint" class="prov-field-hint is-hidden" role="status" aria-live="polite">${escapeHtml(t('config.providers.test_generation_budget_disabled'))} <a id="prov-generation-budget-link" href="${escapeAttr(location.pathname + '#budget')}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('config.providers.budget_settings'))}</a></p>
                    ${cfgActionResult.html('prov-test-result')}
                    <button type="button" class="btn-save prov-btn-muted prov-btn-xs is-hidden" id="prov-diagnostics-help"></button>
                </section>`;
            const dialogActions = [
                `<button type="button" id="provider-dialog-cancel-btn" class="btn-save prov-btn-muted prov-btn-md">${t('config.providers.cancel')}</button>`,
                `<button class="btn-save prov-btn-md ${isOAuth ? '' : 'is-hidden'}" id="prov-save-connect-btn">${t('config.providers.oauth_save_connect')}</button>`,
                `<button class="btn-save prov-btn-md" id="prov-save-btn">${t('config.providers.save')}</button>`
            ];
            document.body.insertAdjacentHTML('beforeend', cfgModal({ id: 'provider-dialog', title, size: 'lg', body: dialogBody, actions: dialogActions }));
            overlay = document.getElementById('provider-dialog');
            overlay._providerRequests = requests;
            overlay._providerForceClose = () => { forceClose = true; };
            overlay.addEventListener('provider-reload', closeProviderModal);
            openModal('provider-dialog', { initialFocus: '#prov-name', canClose: providerModalCanClose, onClose: releaseProviderModal });
            document.getElementById('provider-dialog-cancel-btn')?.addEventListener('click', () => closeModal('provider-dialog'));
            providerBindModalTabs();
            document.getElementById('prov-clear-api-key')?.addEventListener('click', () => {
                apiKeyCleared = true;
                document.getElementById('prov-key').value = '';
                document.getElementById('prov-key').placeholder = '';
                document.getElementById('prov-copy-key-from').value = '';
                updateTestControls();
            });
            const clientSecretInput = document.getElementById('prov-oauth-client-secret');
            if (data.oauth_client_secret === '••••••••' && clientSecretInput) {
                const remove = document.createElement('button');
                remove.type = 'button'; remove.className = 'btn-save prov-btn-muted prov-btn-xs';
                remove.id = 'prov-clear-oauth-secret';
                remove.textContent = t('config.providers.remove_credential');
                remove.onclick = () => { oauthSecretCleared = true; clientSecretInput.value = ''; clientSecretInput.placeholder = ''; updateTestControls(); };
                clientSecretInput.closest('.field-group').appendChild(remove);
            }
            // Tests probe the form as typed in; the server uses the stored key while the endpoint is unchanged.
            // A cleared key or "copy key from" cannot be expressed as a draft, so those wait for a save.
            function testsUseDraft() {
                return !providersConflict && !providersSaving && modalRevision === providersRevision
                    && !apiKeyCleared && !oauthSecretCleared && !document.getElementById('prov-copy-key-from')?.value;
            }
            function budgetTrackingEnabled() {
                const state = window.AuraConfigState;
                return state && typeof state.get === 'function'
                    ? state.get('budget.enabled') === true
                    : configData?.budget?.enabled === true;
            }
            function providerTestFailureText(outcome, profileName) {
                const provider = profileName || t('config.providers.unnamed_profile');
                const code = outcome?.body?.code;
                if (code === 'gateway_auth_failed') return t('config.providers.test_gateway_auth_failed', { provider });
                if (code === 'gateway_route_unavailable') return t('config.providers.test_gateway_route_unavailable', { provider });
                if (code === 'gateway_rate_limited') return t('config.providers.test_gateway_rate_limited', { provider });
                return t('config.providers.test_failed', { provider });
            }
            function providerTestDraft() {
                const usageDecisions = document.getElementById('prov-usage').value === 'decisions';
                const type = document.getElementById('prov-type').value;
                const authType = document.getElementById('prov-auth-type').value;
                const mask = '••••••••';
                const draft = {
                    name: document.getElementById('prov-name').value.trim(),
                    type: usageDecisions ? 'openrouter' : type,
                    base_url: document.getElementById('prov-url').value.trim(),
                    model: usageDecisions ? '' : (document.getElementById('prov-model')?.value.trim() || ''),
                    auth_type: authType,
                    account_id: document.getElementById('prov-account-id')?.value.trim() || '',
                    gateway_id: document.getElementById('prov-gateway-id')?.value.trim() || ''
                };
                if (authType === 'oauth2') {
                    const oauth = providerOAuthConfigFromInputs(type);
                    Object.assign(draft, {
                        oauth_auth_url: oauth.auth_url, oauth_token_url: oauth.token_url, oauth_client_id: oauth.client_id,
                        oauth_client_secret: oauth.client_secret || (data.oauth_client_secret === mask ? mask : ''), oauth_scopes: oauth.scopes
                    });
                } else {
                    draft.api_key = (window.AuraConfigState?.getUserEnteredSecret(document.getElementById('prov-key')) || '').trim() || (data.api_key === mask ? mask : '');
                }
                return draft;
            }
            function updateTestControls() {
                const budgetBlocked = !budgetTrackingEnabled();
                ['prov-test-metadata', 'prov-test-generation'].forEach(id => {
                    const button = document.getElementById(id);
                    if (button && button.dataset.configActionBusy !== 'true') {
                        button.disabled = !testsUseDraft() || (id === 'prov-test-generation' && budgetBlocked);
                    }
                });
                const budgetHint = document.getElementById('prov-generation-budget-hint');
                const generation = document.getElementById('prov-test-generation');
                if (!budgetHint || !generation) return;
                setHidden(budgetHint, !budgetBlocked);
                const descriptions = new Set((generation.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
                if (budgetBlocked) descriptions.add(budgetHint.id);
                else descriptions.delete(budgetHint.id);
                if (descriptions.size) generation.setAttribute('aria-describedby', [...descriptions].join(' '));
                else generation.removeAttribute('aria-describedby');
            }
            function handleProviderDraftChange() {
                providerDraftVersion++;
                const help = document.getElementById('prov-diagnostics-help');
                if (help) setHidden(help, true);
                cfgActionResult.show('prov-test-result', '', '');
                updateTestControls();
            }
            overlay.addEventListener('input', handleProviderDraftChange);
            overlay.addEventListener('change', handleProviderDraftChange);
            budgetStateChangeHandler = () => { if (overlay.isConnected) updateTestControls(); };
            document.addEventListener('cfg:statechange', budgetStateChangeHandler);
            async function runDraftTest(kind) {
                if (!testsUseDraft()) return;
                if (kind === 'generation' && !budgetTrackingEnabled()) {
                    cfgActionResult.show('prov-test-result', 'warning', t('config.providers.test_generation_budget_disabled'));
                    return;
                }
                if (kind === 'generation' && !(await showConfirm(t('config.providers.generation_test'), t('config.providers.generation_confirm')))) return;
                if (!overlay.isConnected || !testsUseDraft()) return;
                if (kind === 'generation' && !budgetTrackingEnabled()) {
                    cfgActionResult.show('prov-test-result', 'warning', t('config.providers.test_generation_budget_disabled'));
                    return;
                }
                const other = document.getElementById(kind === 'generation' ? 'prov-test-metadata' : 'prov-test-generation');
                const profileName = providerTestDraft().name || t('config.providers.unnamed_profile');
                const testedType = document.getElementById('prov-type')?.value || '';
                const testedDraftVersion = providerDraftVersion;
                const help = document.getElementById('prov-diagnostics-help');
                if (help) {
                    setHidden(help, true);
                    help.onclick = null;
                }
                const outcome = await cfgActionResult(document.getElementById('prov-test-' + kind), async () => {
                    try {
                        return await fetch('/api/providers/test', {
                            method: 'POST', signal: requests.signal,
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ provider_id: data._editMode ? data.id : (document.getElementById('prov-id').value.trim() || 'draft'), probe_kind: kind, provider: providerTestDraft() })
                        });
                    } catch (error) {
                        if (error.name === 'AbortError') throw error;
                        return { status: 'error', code: error.message };
                    }
                }, {
                    target: 'prov-test-result',
                    lock: other,
                    pending: t('config.providers.loading'),
                    success: t('config.providers.test_' + kind + '_ok'),
                    failure: result => providerTestFailureText(result, profileName),
                    // The probe answers with its own codes; the text above already names the reason.
                    interpret: outcome => {
                        const result = outcome.body || {};
                        if (providerDraftVersion !== testedDraftVersion) return { state: 'warning', reason: t('config.providers.test_stale') };
                        if (result.current === false || (result.revision !== undefined && result.revision !== modalRevision)) return { state: 'warning', reason: t('config.providers.test_stale') };
                        if (result.code === 'metadata_probe_unavailable') return { state: 'warning', reason: t('config.providers.test_unsupported') };
                        if (kind === 'generation' && (result.code === 'budget_unavailable' || result.code === 'budget_blocked')) return { state: 'warning', reason: t('config.providers.test_generation_not_tested') };
                        return { state: outcome.httpStatus < 400 && result.live_status === 'ok' ? 'success' : 'error', reason: '' };
                    }
                });
                if (overlay.isConnected && overlay === document.getElementById('provider-dialog')) {
                    const help = document.getElementById('prov-diagnostics-help');
                    const code = outcome?.body?.code;
                    const sameRevision = outcome?.body?.revision === undefined || outcome.body.revision === modalRevision;
                    const isCurrent = outcome?.body?.current !== false && sameRevision && providerDraftVersion === testedDraftVersion;
                    let helpTarget = null;
                    if (outcome?.state === 'error' && isCurrent && code === 'gateway_auth_failed') {
                        helpTarget = { label: 'config.providers.test_help_auth', field: document.getElementById(document.getElementById('prov-auth-type')?.value === 'oauth2' ? 'prov-oauth-client-secret' : 'prov-key') };
                    } else if (outcome?.state === 'error' && isCurrent && code === 'gateway_route_unavailable') {
                        helpTarget = testedType === 'manifest'
                            ? { label: 'config.providers.test_help_manifest', section: 'manifest' }
                            : { label: 'config.providers.test_help_route', field: document.getElementById('prov-url') };
                    }
                    if (help && helpTarget) {
                        help.textContent = t(helpTarget.label);
                        setHidden(help, false);
                        help.onclick = () => {
                            if (!overlay.isConnected || overlay !== document.getElementById('provider-dialog')) return;
                            if (helpTarget.section) {
                                window.open(new URL('/config#' + helpTarget.section, location.origin).href, '_blank', 'noopener');
                                return;
                            }
                            const field = helpTarget.field;
                            const panel = field?.closest('[data-prov-panel]');
                            if (panel) overlay.querySelector('[data-prov-tab="' + panel.dataset.provPanel + '"]')?.click();
                            if (field) requestAnimationFrame(() => {
                                if (overlay.isConnected && overlay === document.getElementById('provider-dialog') && !field.disabled) field.focus();
                            });
                        };
                    } else if (help) {
                        setHidden(help, true);
                        help.onclick = null;
                    }
                    updateTestControls();
                }
            }
            document.getElementById('prov-test-metadata').onclick = () => runDraftTest('metadata');
            document.getElementById('prov-test-generation').onclick = () => runDraftTest('generation');
            if (data._editMode) fetch('/api/providers/status', { signal: requests.signal }).then(response => {
                if (!response.ok) throw new Error();
                return response.json();
            }).then(status => {
                if (!overlay.isConnected) return;
                const item = (status.providers || []).find(provider => provider.provider_id === data.id);
                if (!item) return;
                const health = item.health || {};
                const success = health.last_success?.Timestamp;
                const failure = health.last_failure?.Timestamp;
                const output = document.getElementById('prov-runtime-status');
                output.textContent = t('config.providers.status_detail', {
                    route: item.active ? t('config.providers.runtime_active') : t('config.providers.runtime_inactive'),
                    oauth: item.oauth?.authorized && !item.oauth?.expired ? t('config.providers.oauth_connected') : (item.oauth?.expired ? t('config.providers.oauth_expired') : '—'),
                    success: success ? new Date(success).toLocaleString() : t('config.providers.status_unknown'),
                    failure: failure ? new Date(failure).toLocaleString() : t('config.providers.status_unknown'),
                    source: providerLimitSourceLabel(item.metadata_source)
                });
                if (item.errors?.length) {
                    const error = document.createElement('p'); error.className = 'prov-ollama-error';
                    error.textContent = item.errors.includes('invalid_masked_credential') ? t('config.providers.invalid_credential') : t('config.providers.runtime_incomplete');
                    output.appendChild(error);
                }
            }).catch(() => {});
            updateTestControls();

            // ── Initialize model pricing table ──
            providerInitModelsTable(data.models);
            providerSetCapabilityUI(providerInitialCapabilities(data));
            const capResetBtn = document.getElementById('prov-cap-reset');
            if (capResetBtn) capResetBtn.addEventListener('click', () => providerRefreshCapabilityDetection(true));

            // ── Wire up fetch pricing button ──
            const fetchPricingBtn = document.getElementById('prov-fetch-pricing-btn');
            if (fetchPricingBtn) fetchPricingBtn.onclick = () => providerFetchPricing();

            // ── Auto-fill Base URL when type changes (only if URL field is empty or was auto-filled) ──
            const typeSelect = document.getElementById('prov-type');
            const urlInput = document.getElementById('prov-url');
            const usageSelect = document.getElementById('prov-usage');
            const hintEl = document.getElementById('prov-key-hint');
            const ollamaBlock = document.getElementById('prov-ollama-block');
            const openrouterBlock = document.getElementById('prov-openrouter-block');
            const accountIdBlock = document.getElementById('prov-account-id-block');
            const urlAutoHint = document.getElementById('prov-url-auto-hint');
            const knownUrls = providerKnownBaseURLs();
            let suppressCapabilityDetection = false;
            let capDetectTimer = null;
            let generalDraftForDecisions = null;
            const captureGeneralDraftForDecisions = () => ({
                type: typeSelect.value,
                baseURL: urlInput.value,
                model: document.getElementById('prov-model')?.value || '',
                authType: document.getElementById('prov-auth-type')?.value || 'api_key',
                // These non-secret fields can be rewritten by provider type/auth presets.
                oauth: Object.fromEntries(['prov-oauth-auth-url', 'prov-oauth-token-url', 'prov-oauth-client-id', 'prov-oauth-scopes'].map(id => [id, document.getElementById(id)?.value || ''])),
                oauthAdvancedOpen: !!document.getElementById('prov-oauth-advanced')?.open,
                models: _provModalModels.map(model => ({...model})),
                capabilities: {...providerReadCapabilities()}
            });
            const dispatchProviderTypeChange = () => {
                suppressCapabilityDetection = true;
                _providerCapabilityDetectionGeneration++;
                try {
                    typeSelect.dispatchEvent(new Event('change', { bubbles: true }));
                } finally {
                    suppressCapabilityDetection = false;
                }
            };
            const restoreGeneralDraftFromDecisions = draft => {
                typeSelect.value = draft.type;
                dispatchProviderTypeChange();

                // Type changes can replace known OAuth presets and the provider URL.
                if (urlInput) urlInput.value = draft.baseURL;
                const modelInput = document.getElementById('prov-model');
                if (modelInput) modelInput.value = draft.model;
                Object.entries(draft.oauth).forEach(([id, value]) => {
                    const input = document.getElementById(id);
                    if (input) input.value = value;
                });
                const authTypeInput = document.getElementById('prov-auth-type');
                if (authTypeInput && authTypeInput.value !== draft.authType) {
                    authTypeInput.value = draft.authType;
                    authTypeInput.dispatchEvent(new Event('change', { bubbles: true }));
                    Object.entries(draft.oauth).forEach(([id, value]) => {
                        const input = document.getElementById(id);
                        if (input) input.value = value;
                    });
                }
                const oauthAdvanced = document.getElementById('prov-oauth-advanced');
                if (oauthAdvanced) oauthAdvanced.open = draft.oauthAdvancedOpen;
                if (document.getElementById('prov-catalog-model')) {
                    document.getElementById('prov-catalog-model').value = draft.model;
                }
                providerInitModelsTable(draft.models);
                providerSetCapabilityUI(draft.capabilities);
            };
            typeSelect.addEventListener('change', () => {
                const typ = typeSelect.value;
                const currentUrl = urlInput.value.trim();
                const isWorkersAI = ['workers-ai','cloudflare-rest'].includes(typ);
                setHidden(document.getElementById('prov-gateway-id-block'), typ !== 'cloudflare-rest');
                const isManagedGateway = typ === 'manifest' || typ === 'omniroute';
                const isAutoURLProvider = isWorkersAI || isManagedGateway;
                // Auto-fill URL when empty OR when it still contains a known default URL (i.e. user hasn't typed a custom one)
                if (isAutoURLProvider) {
                    urlInput.value = '';
                    urlInput.disabled = true;
                    urlInput.classList.add('is-disabled');
                } else {
                    urlInput.disabled = false;
                    urlInput.classList.remove('is-disabled');
                    const defaultBaseURL = providerBaseURLForType(typ);
                    if ((!currentUrl || knownUrls.has(currentUrl)) && defaultBaseURL) {
                        urlInput.value = defaultBaseURL;
                    }
                }
                // Update placeholder
                urlInput.placeholder = providerAutoURLHintForType(typ) || (providerBaseURLForType(typ) || 'https://...');
                // Update hint
                if (hintEl) {
                    const hintKey = PROVIDER_HINTS[typ];
                    hintEl.textContent = hintKey ? t(hintKey) : '';
                }
                // Show/hide Workers AI account ID + URL auto hint
                if (accountIdBlock) setHidden(accountIdBlock, !isWorkersAI);
                if (urlAutoHint) {
                    urlAutoHint.textContent = providerAutoURLHintForType(typ) || '';
                    setHidden(urlAutoHint, !isAutoURLProvider);
                }
                // Show/hide Ollama model query block
                if (ollamaBlock) setHidden(ollamaBlock, typ !== 'ollama');
                // Show/hide OpenRouter model browser block
                if (openrouterBlock) setHidden(openrouterBlock, typ !== 'openrouter');
                providerRefreshOAuthSetupGuide(typ);
                // Show/hide fetch pricing button
                if (fetchPricingBtn) {
                    setHidden(fetchPricingBtn, !['openrouter','openai','anthropic','google','ollama','workers-ai','deepseek','groq','mistral','xai','moonshot','qwen','zai','llamacpp','lmstudio','copilot','opencode-go'].includes(typ));
                }
                providerRenderCatalogModelPicker(typ);
                updateProviderOAuthActionVisibility();
                // Show/hide Copilot auth block
                const copilotBlock = document.getElementById('prov-copilot-block');
                if (copilotBlock) setHidden(copilotBlock, typ !== 'copilot');
                // For copilot: hide standard auth sections
                const _authTypeSel = document.getElementById('prov-auth-type');
                if (_authTypeSel && _authTypeSel.value === 'oauth2') providerApplyOAuthPresetForType(typ, { force: false });
                const _authTypeGroup = _authTypeSel ? _authTypeSel.closest('.field-group') : null;
                const _apikeySec = document.getElementById('prov-apikey-section');
                const _oauthSec = document.getElementById('prov-oauth-section');
                if (_authTypeGroup) setHidden(_authTypeGroup, typ === 'copilot');
                if (_apikeySec) setHidden(_apikeySec, typ === 'copilot' || (_authTypeSel && _authTypeSel.value === 'oauth2'));
                if (_oauthSec) setHidden(_oauthSec, typ === 'copilot' || (_authTypeSel && _authTypeSel.value !== 'oauth2'));
                if (!suppressCapabilityDetection) providerRefreshCapabilityDetection(false);
            });

            const syncProviderUsage = () => {
                const decisionsOnly = usageSelect.value === 'decisions';
                if (decisionsOnly && !generalDraftForDecisions) {
                    generalDraftForDecisions = captureGeneralDraftForDecisions();
                    if (capDetectTimer) clearTimeout(capDetectTimer);
                    capDetectTimer = null;
                    _providerCapabilityDetectionGeneration++;
                }
                if (decisionsOnly && typeSelect.value !== 'openrouter') {
                    typeSelect.value = 'openrouter';
                    dispatchProviderTypeChange();
                } else if (!decisionsOnly && generalDraftForDecisions) {
                    restoreGeneralDraftFromDecisions(generalDraftForDecisions);
                    generalDraftForDecisions = null;
                }
                typeSelect.disabled = decisionsOnly;
                if (urlInput) {
                    if (decisionsOnly) {
                        urlInput.value = providerBaseURLForType('openrouter') || PROVIDER_BASE_URL_FALLBACKS.openrouter;
                        urlInput.disabled = true;
                        urlInput.classList.add('is-disabled');
                    } else if (urlInput.disabled && typeSelect.value === 'openrouter') {
                        urlInput.disabled = false;
                        urlInput.classList.remove('is-disabled');
                    }
                }
                if (decisionsOnly) {
                    const modelInput = document.getElementById('prov-model');
                    if (modelInput) modelInput.value = '';
                }
                ['model', 'capabilities', 'pricing'].forEach(tab => {
                    const button = overlay.querySelector('[data-prov-tab="' + tab + '"]');
                    const panel = overlay.querySelector('[data-prov-panel="' + tab + '"]');
                    if (button) setHidden(button, decisionsOnly);
                    if (panel) setHidden(panel, decisionsOnly || !button?.classList.contains('is-active'));
                });
                if (decisionsOnly && overlay.querySelector('[data-prov-tab].is-active:not([data-prov-tab="identity"]):not([data-prov-tab="auth"])')) {
                    overlay.querySelector('[data-prov-tab="identity"]')?.click();
                }
            };
            usageSelect.addEventListener('change', syncProviderUsage);
            syncProviderUsage();

            const modelInput = document.getElementById('prov-model');
            if (modelInput) {
                modelInput.addEventListener('input', () => {
                    clearTimeout(capDetectTimer);
                    capDetectTimer = setTimeout(() => providerRefreshCapabilityDetection(false), 350);
                    const catalogSelect = document.getElementById('prov-catalog-model');
                    if (catalogSelect && catalogSelect.value !== modelInput.value) {
                        catalogSelect.value = modelInput.value;
                    }
                });
            }

            // ── Auth type toggle ──
            const authTypeSelect = document.getElementById('prov-auth-type');
            const apikeySection = document.getElementById('prov-apikey-section');
            const oauthSection = document.getElementById('prov-oauth-section');
            const saveConnectBtn = document.getElementById('prov-save-connect-btn');
            function updateProviderOAuthActionVisibility() {
                const isOA = authTypeSelect && authTypeSelect.value === 'oauth2';
                const isCopilot = typeSelect && typeSelect.value === 'copilot';
                if (saveConnectBtn) setHidden(saveConnectBtn, !isOA || isCopilot);
            }
            authTypeSelect.addEventListener('change', () => {
                const isOA = authTypeSelect.value === 'oauth2';
                setHidden(apikeySection, isOA);
                setHidden(oauthSection, !isOA);
                if (!isOA) rebuildCopyKeyDropdown();
                if (isOA) {
                    providerApplyOAuthPresetForType(typeSelect ? typeSelect.value : (data.type || 'openai'), { force: false });
                    providerRefreshOAuthRedirectPreview(document.getElementById('prov-id')?.value.trim()).catch(() => {});
                }
                updateProviderOAuthActionVisibility();
            });
            updateProviderOAuthActionVisibility();

            // ── Copilot device-code flow ──
            const copilotStartBtn = document.getElementById('copilot-start-auth-btn');
            const copilotCheckBtn = document.getElementById('copilot-check-status-btn');
            const copilotDeviceArea = document.getElementById('copilot-device-code-area');
            const copilotUserCode = document.getElementById('copilot-user-code');
            const copilotLink = document.getElementById('copilot-verification-link');
            const copilotStatus = document.getElementById('copilot-auth-status');
            let copilotDeviceCode = '';

            if (copilotStartBtn) {
                copilotStartBtn.onclick = async () => {
                    try {
                        copilotStartBtn.disabled = true;
                        copilotStartBtn.textContent = t('config.providers.copilot_requesting');
                        const resp = await fetch('/api/copilot/device-code', {method: 'POST'});
                        const json = await resp.json();
                        if (!resp.ok) throw new Error(json.error || t('config.common.error'));
                        copilotDeviceCode = json.device_code;
                        copilotUserCode.textContent = json.user_code;
                        copilotLink.href = json.verification_uri;
                        copilotLink.textContent = json.verification_uri;
                        setHidden(copilotDeviceArea, false);
                        cfgActionResult.show(copilotStatus, 'warning', t('config.providers.copilot_waiting'));
                        // Auto-poll
                        if (copilotPollInterval) clearInterval(copilotPollInterval);
                        copilotPollInterval = setInterval(() => {
                            if (copilotCheckBtn) copilotCheckBtn.click();
                        }, (json.interval || 5) * 1000);
                    } catch (e) {
                        cfgActionResult.show(copilotStatus, 'error', e.message || t('config.common.error'));
                    } finally {
                        copilotStartBtn.disabled = false;
                        copilotStartBtn.innerHTML = cfgIcon('key') + ' ' + escapeHtml(t('config.providers.copilot_start_auth'));
                    }
                };
            }

            if (copilotCheckBtn) {
                copilotCheckBtn.onclick = async () => {
                    if (!copilotDeviceCode) return;
                    try {
                        copilotCheckBtn.disabled = true;
                        const resp = await fetch('/api/copilot/poll-token', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify({device_code: copilotDeviceCode})
                        });
                        const json = await resp.json();
                        if (json.status === 'authorized') {
                            if (copilotPollInterval) clearInterval(copilotPollInterval);
                            setHidden(copilotDeviceArea, true);
                            cfgActionResult.show(copilotStatus, 'success', t('config.providers.copilot_authorized'));
                            showToast(t('config.providers.copilot_auth_success'), 'success');
                        } else if (json.status === 'error') {
                            if (copilotPollInterval) clearInterval(copilotPollInterval);
                            cfgActionResult.show(copilotStatus, 'error', t('config.providers.copilot_error') + ': ' + (json.error || t('config.providers.copilot_unknown_error')));
                            showToast(t('config.providers.copilot_auth_failed', { error: json.error || t('config.providers.copilot_unknown_error') }), 'error');
                        } else {
                            // Still pending — keep polling
                        }
                    } catch (e) {
                        // Polling errors are normal while pending
                    } finally {
                        copilotCheckBtn.disabled = false;
                    }
                };
            }

            // ── Initialize Copilot auth visibility on modal open ──
            if ((data.type || 'openai') === 'copilot') {
                const _authTypeSel = document.getElementById('prov-auth-type');
                const _authTypeGroup = _authTypeSel ? _authTypeSel.closest('.field-group') : null;
                const _apikeySec = document.getElementById('prov-apikey-section');
                const _oauthSec = document.getElementById('prov-oauth-section');
                if (_authTypeGroup) setHidden(_authTypeGroup, true);
                if (_apikeySec) setHidden(_apikeySec, true);
                if (_oauthSec) setHidden(_oauthSec, true);
            }

            // ── Copy-key dropdown: rebuild on provider type change ──
            // rebuildCopyKeyDropdown filters providersCache by same type as the
            // currently selected provider type, excludes the provider being edited,
            // and only shows entries that already have a key set (masked = "••••••••").
            function rebuildCopyKeyDropdown() {
                const copySelect = document.getElementById('prov-copy-key-from');
                const keyInput = document.getElementById('prov-key');
                if (!copySelect) return;
                const selectedType = typeSelect ? typeSelect.value : (data.type || '');
                const currentID = data._editMode ? data.id : null;
                const matches = (providersCache || []).filter(p =>
                    p.api_key === '••••••••' &&
                    p.type === selectedType &&
                    p.id !== currentID &&
                    p.auth_type !== 'oauth2'
                );
                // Preserve current selection if still valid
                const prevVal = copySelect.value;
                copySelect.innerHTML = `<option value="">${t('config.providers.copy_key_none')}</option>`;
                for (const p of matches) {
                    const opt = document.createElement('option');
                    opt.value = p.id;
                    opt.textContent = `${p.name || p.id} (${p.id})`;
                    if (p.id === prevVal) opt.selected = true;
                    copySelect.appendChild(opt);
                }
                // Re-apply key field state based on restored selection
                const hasSelection = copySelect.value !== '';
                if (keyInput) {
                    keyInput.disabled = hasSelection;
                    if (!hasSelection) keyInput.placeholder = data.api_key === '••••••••' ? t('config.providers.key_placeholder_existing') : t('config.providers.api_key_placeholder');
                }
            }

            // Rebuild when provider type changes
            if (typeSelect) {
                typeSelect.addEventListener('change', rebuildCopyKeyDropdown);
            }

            // Copy-key selection: disable/enable key input
            const copyKeySelect = document.getElementById('prov-copy-key-from');
            if (copyKeySelect) {
                copyKeySelect.addEventListener('change', () => {
                    const keyInput = document.getElementById('prov-key');
                    if (!keyInput) return;
                    if (copyKeySelect.value) {
                        keyInput.disabled = true;
                        keyInput.value = '';
                        keyInput.placeholder = t('config.providers.copy_key_none');
                    } else {
                        keyInput.disabled = false;
                        keyInput.placeholder = data.api_key === '••••••••' ? t('config.providers.key_placeholder_existing') : t('config.providers.api_key_placeholder');
                    }
                });
                // Initial population
                rebuildCopyKeyDropdown();
            }

            // ── OAuth Authorize button ──
            const authBtn = document.getElementById('prov-oauth-authorize-btn');
            if (authBtn) {
                authBtn.onclick = () => providerStartOAuthConnect(data.id);
            }

            const copyRedirectBtn = document.getElementById('prov-oauth-copy-redirect');
            if (copyRedirectBtn) {
                copyRedirectBtn.onclick = () => providerCopyOAuthRedirectURI();
            }

            const copyLoginBtn = document.getElementById('prov-oauth-copy-login-link');
            if (copyLoginBtn) {
                copyLoginBtn.onclick = () => providerCopyOAuthLoginLink();
            }

            const pasteBtn = document.getElementById('prov-oauth-paste-submit');
            if (pasteBtn) {
                pasteBtn.onclick = () => providerSubmitOAuthPaste(data.id);
            }

            // ── OAuth Revoke button ──
            const revokeBtn = document.getElementById('prov-oauth-revoke-btn');
            if (revokeBtn) {
                revokeBtn.onclick = async () => {
                    if (!(await showConfirm(t('config.providers.revoke_confirm_title'), t('config.providers.revoke_confirm')))) return;
                    try {
                        await fetch('/api/oauth/revoke?provider=' + encodeURIComponent(data.id), { method: 'DELETE' });
                        await providerRefreshOAuthStatus(data.id);
                        providerRenderCards();
                        } catch (e) { showToast(e.message || t('config.common.error'), 'error'); }
                };
            }

            // ── Fetch OAuth status for edit mode ──
            if (data._editMode && currentAuthType === 'oauth2' && data.id) {
                providerRefreshOAuthStatus(data.id).catch(() => {});
            } else if (currentAuthType === 'oauth2') {
                providerRefreshOAuthRedirectPreview(data.id).catch(() => {});
            }

            // ── Save handlers ──
            function fieldError(controlId, message) {
                const panel = document.getElementById(controlId)?.closest('[data-prov-panel]');
                if (panel) overlay.querySelector('[data-prov-tab="' + panel.dataset.provPanel + '"]')?.click();
                showConfigValidationErrors([{ controlId, message }]);
            }
            async function submitProviderModal(connectAfterSave) {
                if (modalSaving || providersSaving || providersConflict) return;
                if (modalRevision !== providersRevision) { providersConflict = true; providerShowConflict(); return; }
                clearConfigValidation();
                const id = data._editMode ? data.id : document.getElementById('prov-id').value.trim();
                const name = document.getElementById('prov-name').value.trim();
                const usage = document.getElementById('prov-usage').value === 'decisions' ? 'decisions' : 'general';
                const type = document.getElementById('prov-type').value;
                const base_url = document.getElementById('prov-url').value.trim();
                const decisionsOnly = usage === 'decisions';
                const model = decisionsOnly ? '' : document.getElementById('prov-model').value.trim();
                const context_window = decisionsOnly ? 0 : Number(document.getElementById('prov-context-window').value || 0);
                const max_output_tokens = decisionsOnly ? 0 : Number(document.getElementById('prov-max-output-tokens').value || 0);
                const auth_type = document.getElementById('prov-auth-type').value;
                const account_id = (document.getElementById('prov-account-id') || {}).value ? document.getElementById('prov-account-id').value.trim() : '';
                const gateway_id = document.getElementById('prov-gateway-id')?.value.trim() || '';

                if (!id) { fieldError('prov-id', t('config.providers.id_empty_error')); return; }
                if (!Number.isInteger(context_window) || context_window < 0 || !Number.isInteger(max_output_tokens) || max_output_tokens < 0) {
                    fieldError(!Number.isInteger(context_window) || context_window < 0 ? 'prov-context-window' : 'prov-max-output-tokens', t('config.providers.model_limits_nonnegative_error'));
                    return;
                }
                // New provider IDs: lowercase, digits, dots, hyphens, underscores.
                // Existing legacy IDs (e.g. mixed-case EdenAi) may still re-save.
                const isExistingID = data._editMode || (providersCache || []).some(p => p.id === id);
                if (!isExistingID && !/^[a-z0-9][a-z0-9._-]*$/.test(id)) {
                    fieldError('prov-id', t('config.providers.id_invalid_error', { id }));
                    return;
                }
                if (base_url) {
                    try { const url = new URL(base_url); if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) throw new Error(); }
                    catch (_) { fieldError('prov-url', t('config.providers.url_invalid')); return; }
                }

                const entry = { id, name: name || id, usage, type: decisionsOnly ? 'openrouter' : type, base_url, model, context_window, max_output_tokens, auth_type, account_id, gateway_id };

                if (auth_type === 'oauth2') {
                    entry.api_key = data.api_key === '••••••••' && !apiKeyCleared ? '••••••••' : '';
                    const oauthConfig = providerOAuthConfigFromInputs(type);
                    entry.oauth_auth_url = oauthConfig.auth_url;
                    entry.oauth_token_url = oauthConfig.token_url;
                    entry.oauth_client_id = oauthConfig.client_id;
                    let client_secret = oauthConfig.client_secret;
                    if (!client_secret && data.oauth_client_secret === '••••••••' && !oauthSecretCleared) client_secret = '••••••••';
                    entry.oauth_client_secret = client_secret;
                    entry.oauth_scopes = oauthConfig.scopes;


                } else {
                    // Check if user selected "copy from existing provider"
                    const copyFromSelect = document.getElementById('prov-copy-key-from');
                    const copyFromId = copyFromSelect ? copyFromSelect.value : '';
                    let api_key;
                    if (copyFromId) {
                        api_key = '__copy_from__' + copyFromId;
                    } else {
                        api_key = (window.AuraConfigState?.getUserEnteredSecret(document.getElementById('prov-key')) || '').trim();
                        if (!api_key && data.api_key === '••••••••' && !apiKeyCleared) api_key = '••••••••';
                    }

                    if (!api_key && !apiKeyCleared) {
                        // Warn only for types that usually require keys
                        const noKeyTypes = ['ollama', 'llamacpp', 'lmstudio', 'manifest', 'omniroute', 'copilot'];
                        if (!noKeyTypes.includes(type)) {
                            const confirmed = await showConfirm(
                                t('config.providers.empty_key_confirm_title'),
                                t('config.providers.empty_key_confirm')
                            );
                            if (!confirmed) return;
                        }
                    }

                    entry.api_key = api_key;
                    // Keep inactive credentials until the operator explicitly removes them.
                    entry.oauth_auth_url = data.oauth_auth_url || '';
                    entry.oauth_token_url = data.oauth_token_url || '';
                    entry.oauth_client_id = data.oauth_client_id || '';
                    entry.oauth_client_secret = oauthSecretCleared ? '' : (data.oauth_client_secret || '');
                    entry.oauth_scopes = data.oauth_scopes || '';
                }

                // Include model pricing data
                entry.models = decisionsOnly ? [] : providerGetModels();
                entry.capabilities = decisionsOnly ? {} : providerReadCapabilities();

                const preparedPopup = connectAfterSave ? providerPrepareOAuthPopup() : null;
                modalSaving = true;
                const buttons = [document.getElementById('prov-save-btn'), saveConnectBtn].filter(Boolean);
                buttons.forEach(button => { button.disabled = true; });
                let savedID;
                try { savedID = await onSave(entry, modalRevision); }
                finally {
                    modalSaving = false;
                    buttons.forEach(button => { button.disabled = false; });
                }
                if (!savedID) {
                    if (preparedPopup && !preparedPopup.closed) preparedPopup.close();
                    return;
                }
                closeProviderModal();
                if (connectAfterSave) providerStartOAuthConnect(savedID, preparedPopup);
            }

            document.getElementById('prov-save-btn').onclick = () => submitProviderModal(false);
            if (saveConnectBtn) {
                saveConnectBtn.onclick = () => submitProviderModal(true);
            }

            // Focus first editable field
            setTimeout(() => {
                const focus = data._editMode ? document.getElementById('prov-name') : document.getElementById('prov-id');
                if (focus) focus.focus();
            }, 50);

            // Trigger initial auto-fill for new providers
            if (!data._editMode && !data.base_url) {
                const initType = typeSelect.value;
                const defaultBaseURL = providerBaseURLForType(initType);
                if (defaultBaseURL) {
                    urlInput.value = defaultBaseURL;
                }
            }
            providerRenderCatalogModelPicker(typeSelect.value);
            initialModalSnapshot = providerModalSnapshot();
            updateTestControls();
            providerLoadCatalog().then(() => {
                if (!overlay.isConnected) return;
                providerRenderCatalogModelPicker(typeSelect.value);
                providerRefreshOAuthSetupGuide(typeSelect.value);
            });
        }

        function providerAdd(usage = 'general') {
            if (!providerEnsureLoaded() || providersSaving) return;
            providerShowModal(
                t('config.providers.new_provider'),
                usage === 'decisions' ? { usage: 'decisions', type: 'openrouter', base_url: providerBaseURLForType('openrouter') || PROVIDER_BASE_URL_FALLBACKS.openrouter } : {},
                async (entry, revision) => {
                    // Check unique ID
                    if (providersCache.some(p => p.id === entry.id)) {
                        showToast(t('config.providers.id_exists'), 'warn');
                        return null;
                    }
                    providersCache.push(entry);
                    const ok = await providerSave(entry.id, revision);
                    if (!ok) {
                        providersCache.pop();
                        providerRenderCards();
                        return null;
                    }
                    return entry.id;
                }
            );
        }

        function providerEdit(idx) {
            if (!providerEnsureLoaded() || providersSaving) return;
            const p = { ...providersCache[idx], _editMode: true };
            providerShowModal(
                t('config.providers.edit_provider'),
                p,
                async (entry, revision) => {
                    const previous = providersCache[idx];
                    providersCache[idx] = entry;
                    const ok = await providerSave(entry.id, revision);
                    if (!ok) {
                        providersCache[idx] = previous;
                        providerRenderCards();
                        return null;
                    }
                    return entry.id;
                }
            );
        }

        async function providerDelete(idx) {
            if (!providerEnsureLoaded() || providersSaving) return;
            const p = providersCache[idx];
            const revision = providersRevision;
            const refs = Array.isArray(p.references) ? p.references : [];
            let message = t('config.providers.delete_confirm', { name: p.name || p.id });
            if (refs.length > 0) {
                message += '\n\n' + t('config.providers.delete_references_warning', { count: refs.length }) +
                    '\n' + refs.map(providerReferenceLabel).join('\n');
            }
            const { confirmed } = await showConfirmDialog({ title: t('config.providers.delete_confirm_title'), message, danger: true, confirmText: t('config.common.delete') });
            if (!confirmed) return;
            if (revision !== providersRevision) { providersConflict = true; providerShowConflict(); return; }
            providersCache.splice(idx, 1);
            const ok = await providerSave('', revision);
            if (!ok) {
                providersCache.splice(idx, 0, p);
                providerRenderCards();
            }
        }

        function providerShowConflict() {
            showToast(t('config.providers.revision_conflict'), 'error');
            if (document.getElementById('provider-conflict-notice')) return;
            const notice = document.createElement('div');
            notice.id = 'provider-conflict-notice';
            notice.className = 'prov-hint';
            notice.setAttribute('role', 'alert');
            const message = document.createElement('p');
            message.textContent = t('config.providers.revision_conflict');
            const reload = document.createElement('button');
            reload.type = 'button';
            reload.className = 'btn-save prov-btn-muted';
            reload.textContent = t('config.providers.reload_saved');
            reload.onclick = async () => {
                reload.disabled = true;
                const ok = await loadProviders();
                if (ok) {
                    document.getElementById('provider-dialog')?.dispatchEvent(new Event('provider-reload'));
                    notice.remove();
                    providerRenderCards();
                } else {
                    reload.disabled = false;
                    showToast(providersLoadError, 'error');
                }
            };
            notice.append(message, reload);
            const modal = document.querySelector('#provider-dialog .modal-body');
            (modal || document.getElementById('content')).prepend(notice);
        }

        async function providerSave(preferredProviderId = '', revision = providersRevision) {
            if (!providerEnsureLoaded() || providersSaving || providersConflict) return false;
            providersSaving = true;
            try {
                const resp = await fetch('/api/providers', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', 'If-Match': revision },
                    body: JSON.stringify(providersCache)
                });
                if (!resp.ok) {
                    if (resp.status === 412 || resp.status === 428) {
                        providersConflict = true;
                        providerShowConflict();
                        return false;
                    }
                    const txt = await resp.text();
                    let msg = txt || t('config.common.error');
                    try {
                        const parsed = JSON.parse(txt);
                        if (parsed && parsed.error) msg = parsed.error;
                    } catch (_) { /* plain text error */ }
                    showToast(msg, 'error');
                    return false;
                }
                const result = await resp.json();
                providersRevision = resp.headers.get('ETag') || result.revision || providersRevision;
                showToast(t('config.providers.save_success'), 'success');
                // Reload providers from server (API keys will be masked)
                const reloaded = await loadProviders();
                if (!reloaded && providersLoadError) {
                    showToast(t('config.providers.load_failed_body', { error: providersLoadError }), 'warn');
                }
                providerRenderCards();
                window.dispatchEvent(new CustomEvent('aurago:providers-saved', { detail: { preferredProviderId } }));

                // Update dashboard agent banner immediately if model/provider changed.
                if (result.active_llm_model) {
                    const modelEl = document.getElementById('ab-model');
                    if (modelEl) modelEl.textContent = result.active_llm_model;
                }
                return true;
            } catch (e) {
                showToast(e.message || t('config.common.error'), 'error');
                return false;
            } finally {
                providersSaving = false;
            }
        }
