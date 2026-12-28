(function () {
    'use strict';

    const base = '/api/game-maker';

    function create(api, translate) {
        const labels = {
            invalid_json: 'error_invalid', invalid_request: 'error_invalid', invalid_path: 'error_invalid',
            disabled: 'disabled_notice', readonly: 'error_forbidden', not_found: 'error_missing',
            skills: 'skills_blocked_notice', busy: 'error_busy', no_revision: 'no_revision_yet',
            invalid_token: 'error_expired', conflict: 'error_conflict', too_large: 'error_size',
            project_limit: 'error_limit', stream_limit: 'error_busy', timeout: 'error_timeout',
            integrity: 'error_integrity'
        };
        async function request(path, options) {
            const opts = Object.assign({}, options || {});
            if (opts.body && typeof opts.body !== 'string') {
                opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
                opts.body = JSON.stringify(opts.body);
            }
            try {
                return await api(base + path, opts);
            } catch (error) {
                if (error?.name === 'AbortError' || !translate) throw error;
                const code = error?.body?.code || error?.code;
                const label = Object.hasOwn(labels, code) ? labels[code]
                    : error?.status === 401 ? 'error_expired' : error?.status === 403 ? 'error_forbidden'
                    : error?.status === 429 ? 'error_busy' : 'error_internal';
                const localized = new Error(translate('game_maker.' + label));
                localized.code = code;
                localized.status = error?.status;
                throw localized;
            }
        }

        return {
            assetPacks: options => request('/asset-packs?index=1', options),
            assetPack: (id, options) => request('/asset-packs/' + encodeURIComponent(id) + '/sheet.json', options),
            assetPackImageURL: id => base + '/asset-packs/' + encodeURIComponent(id) + '/sheet.png',
            modelPack: (id, options) => request('/asset-packs/' + encodeURIComponent(id) + '/manifest.json', options),
            assetPackFileURL: (id, file) => base + '/asset-packs/' + encodeURIComponent(id) + '/' + file.split('/').map(encodeURIComponent).join('/'),
            capabilities: () => request('/capabilities'),
            // Passive limit lookup for the start and retry dialogs. Unknown
            // models answer `known: false`; nothing here probes the provider.
            modelLimits: (providerID, model) => request('/model-limits?provider_id=' +
                encodeURIComponent(providerID || '') + '&model=' + encodeURIComponent(model || '')),
            listProjects: () => request('/projects'),
            createProject: body => request('/projects', { method: 'POST', body }),
            getProject: id => request('/projects/' + encodeURIComponent(id)),
            olderMessages: (id, before) => request('/projects/' + encodeURIComponent(id) +
                '/messages?before=' + encodeURIComponent(before)),
            workspaceDrift: id => request('/projects/' + encodeURIComponent(id) + '/workspace-drift'),
            renameProject: (id, name) => request('/projects/' + encodeURIComponent(id), {
                method: 'PATCH',
                body: { name }
            }),
            deleteProject: id => request('/projects/' + encodeURIComponent(id), { method: 'DELETE' }),
            startJob: (id, body) => request('/projects/' + encodeURIComponent(id) + '/jobs', {
                method: 'POST',
                body
            }),
            cancelJob: id => request('/jobs/' + encodeURIComponent(id) + '/cancel', { method: 'POST' }),
            buildJob: id => request('/jobs/' + encodeURIComponent(id) + '/build', { method: 'POST' }),
            revisions: id => request('/projects/' + encodeURIComponent(id) + '/revisions'),
            restore: (id, revision) => request('/projects/' + encodeURIComponent(id) + '/revisions/' +
                encodeURIComponent(revision) + '/restore', { method: 'POST' }),
            previewGrant: (id, signal) => request('/projects/' + encodeURIComponent(id) + '/preview-token', {
                method: 'POST', signal
            }),
            async playState(id, token, operation, version, state) {
                const response = await fetch(base + '/projects/' + encodeURIComponent(id) + '/play-state', {
                    method: {load:'GET', save:'PUT', reset:'DELETE'}[operation],
                    credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(8000),
                    headers: {'Content-Type':'application/json', 'X-Game-Maker-Play':token},
                    body: operation === 'load' ? undefined : JSON.stringify({version, state:operation === 'save' ? state : null})
                });
                if (!response.ok) { const error = new Error('Voxel save request failed'); error.code = response.status === 409 ? 'conflict' : 'saveError'; throw error; }
                return response.json();
            },
            playURL: id => base + '/projects/' + encodeURIComponent(id) + '/play',
            reportPreview: (id, body) => request('/projects/' + encodeURIComponent(id) + '/preview-report', {
                method: 'POST', body, signal: AbortSignal.timeout(5000)
            }),
            exportURL: id => base + '/projects/' + encodeURIComponent(id) + '/export',
            eventURL: (id, after) => base + '/projects/' + encodeURIComponent(id) +
                '/events' + (after ? '?after=' + encodeURIComponent(after) : '')
        };
    }

    window.GameMakerStudioAPI = { create };
})();
