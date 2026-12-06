(function () {
    'use strict';

    // Plan mode (agent-planned clips, slice 1): the Edit | Plan switch in the toolbar, the plan of the open project
    // (GET and PUT .../projects/{id}/plan with ETags), the planning agent (POST .../plan/agent and .../plan/agent/stop),
    // polling every 2 s while the agent plans, and the storyboard edits (one PUT with If-Match 800 ms after the last
    // edit). video-studio-plan-board.js draws the board from view(s). State: s.planMode (per window session, false =
    // edit) and s.planState (the open project's plan; a project change starts a new one, the old one saves first).
    const P = window.VideoStudioParts;
    const B = () => window.VideoStudioPlanBoard;
    const POLL_MS = 2000;
    const SAVE_MS = 800;
    const MAX_SCENES = 12;
    const MAX_CHARACTERS = 6;
    const AGENT_ERRORS = {
        plan_daily_limit: ['plan.errDailyLimit', "Today's planning limit is reached. Try again tomorrow."],
        plan_agent_running: ['plan.agentBusy', 'The agent is still working on this plan.'],
        plan_agent_unavailable: ['plan.errAgentUnavailable', 'No language model is available for planning.'],
        plan_unsupported_provider: ['plan.issue.plan_unsupported_provider', 'The current video provider does not support plan mode.'],
        // Part B start refusals the user can act on; the rest fall back to plan.errStart.
        plan_exists: ['plan.changedElsewhere', 'The plan was changed elsewhere. The latest version is shown.'],
        plan_not_found: ['plan.changedElsewhere', 'The plan was changed elsewhere. The latest version is shown.'],
        scene_not_found: ['plan.changedElsewhere', 'The plan was changed elsewhere. The latest version is shown.'],
        plan_invalid: ['plan.damaged', 'The stored plan is damaged. Create a new plan to replace it.'],
        project_size_limit: ['projectStorageFull', 'This project has reached its storage limit. Remove media or use another project.'],
        budget_blocked: ['budgetBlocked', 'Generation or voice synthesis is blocked by the current budget policy.'],
        request_too_large: ['requestTooLarge', 'The request exceeds the server size limit.']
    };
    // After these refusals the stored plan differs from the board (another window planned, changed or damaged it): reload.
    const RELOAD_AFTER_START = new Set(['plan_agent_running', 'plan_exists', 'plan_not_found', 'scene_not_found', 'plan_invalid']);
    const own = (map, key) => Object.prototype.hasOwnProperty.call(map, key);
    const planURL = ps => P.API + '/projects/' + encodeURIComponent(ps.projectId) + '/plan';
    const current = (s, ps) => !s.disposed && s.planState === ps;

    function uiLanguage() {
        const tag = String(P.uiLocale() || 'en').toLowerCase().split(/[-_]/)[0];
        return /^[a-z]{2,3}$/.test(tag) ? tag : 'en';
    }
    function canPlan(s) {
        return !!(s.app && s.project && s.projectId && !s.featureDisabled && s.status && s.status.plan && s.status.plan.enabled);
    }
    function switchMarkup(s) {
        const text = (key, fallback) => P.esc(s, P.tr(s, key, fallback));
        return `<div class="vs-segmented vs-mode-switch" data-plan-switch role="group" aria-label="${text('plan.modeLabel', 'Mode')}" hidden><button type="button" data-plan-mode="edit" aria-pressed="true">${text('plan.modeEdit', 'Edit')}</button><button type="button" data-plan-mode="plan" aria-pressed="false">${text('plan.modePlan', 'Plan')}</button></div>`;
    }
    function install(s) {
        s.planMode = false;
        s.planState = null;
        const signal = s.abort.signal;
        s.host.addEventListener('click', event => onClick(s, event), { signal });
        s.host.addEventListener('input', event => onInput(s, event), { signal });
        s.host.addEventListener('change', event => onChange(s, event), { signal });
        s.host.addEventListener('submit', event => onSubmit(s, event), { signal });
        s.host.addEventListener('keydown', event => onKeyDown(s, event), { signal });
    }
    function freshState(s) {
        return { projectId: s.projectId, data: null, etag: '', missing: false, damaged: false, error: false, loading: false, revision: 0, savedRevision: 0, saving: false, again: false, saveTimer: 0, savePromise: null, pollTimer: 0, settingsOpen: true, openNegative: new Set(), voices: null, voicesRequested: false, voicing: new Map(), voiceQueue: [], serverPlan: null, rebases: 0, history: [], redo: [], inputSnapKey: '' };
    }
    function pushHistory(ps, snap) {
        if (!ps || !snap) return;
        ps.history = ps.history || [];
        ps.history.push(snap);
        if (ps.history.length > 30) ps.history.shift();
        ps.redo = [];
    }
    function undoPlan(s, redo) {
        const ps = s.planState;
        if (!ps || !ps.data || !ps.data.plan || s.readonly || busy(ps)) return false;
        const from = redo ? ps.redo : ps.history, to = redo ? ps.history : ps.redo;
        if (!from || !from.length) return false;
        ps.inputSnapKey = '';
        to.push(clone(ps.data.plan));
        if (to.length > 30) to.shift();
        const restored = normalize(from.pop());
        takeNarration(restored, ps.serverPlan);
        ps.data.plan = restored;
        render(s);
        edited(s);
        return true;
    }
    function state(s) {
        if (!s.planState || s.planState.projectId !== s.projectId) {
            retire(s);
            s.planState = freshState(s);
        }
        return s.planState;
    }
    // Drops the previous project's plan; a pending edit is still saved (the request names its own project).
    function retire(s) {
        const ps = s.planState;
        if (!ps) return;
        clearTimeout(ps.pollTimer);
        ps.pollTimer = 0;
        s.planState = null;
        if (ps.saveTimer || ps.revision !== ps.savedRevision) save(s, ps);
    }
    // Called from renderToolbar: the switch shows with an open project while status.plan.enabled.
    function sync(s) {
        if (!s.app || s.disposed) return;
        const ok = canPlan(s);
        const toggle = s.q('[data-plan-switch]');
        if (toggle) toggle.hidden = !ok;
        if (!ok) { if (s.planMode) setMode(s, false); return; }
        if (s.planMode && (!s.planState || s.planState.projectId !== s.projectId)) { state(s); render(s); load(s); }
    }
    function setMode(s, on) {
        const next = !!on && canPlan(s);
        if (next !== !!s.planMode) {
            s.planMode = next;
            s.app.classList.toggle('vs-plan-mode', next);
            const board = s.q('[data-plan-board]');
            if (board) {
                board.hidden = !next;
                if (!next) board.querySelectorAll('audio').forEach(audio => { try { audio.pause(); } catch (_) {} });
            }
            if (next) {
                if (s.preview && s.preview.isPlaying()) s.preview.pause();
                if (s.sourcePreview && typeof s.sourcePreview.pause === 'function') s.sourcePreview.pause();
                if (s.app.classList.contains('vs-show-inspector') && P.setInspectorOpen) P.setInspectorOpen(s, false, false);
                state(s);
                render(s);
                load(s);
            } else {
                const ps = s.planState;
                if (ps) { clearTimeout(ps.pollTimer); ps.pollTimer = 0; flush(s); }
                // The stage and the timeline were hidden: draw them at their real size again.
                if (s.project) P.renderUI(s);
            }
        }
        const toggle = s.q('[data-plan-switch]');
        if (toggle) toggle.querySelectorAll('[data-plan-mode]').forEach(button => button.setAttribute('aria-pressed', String((button.dataset.planMode === 'plan') === next)));
        return next;
    }
    function render(s) { if (s.planMode && B()) B().render(s, view(s)); }
    // The agent works on the plan: the board is read-only and polls.
    function planning(ps) {
        const data = ps && ps.data;
        return !!data && !!data.plan && (data.plan.status === 'planning' || !!(data.agent && data.agent.state === 'running'));
    }
    // Read-only for the user: the agent works, or its start request is still in flight.
    function busy(ps) { return !!ps && (!!ps.starting || planning(ps)); }
    // Shape guard for drawing only; the server normalizes the stored plan.
    function normalize(plan) {
        plan.scenes = Array.isArray(plan.scenes) ? plan.scenes : [];
        plan.characters = Array.isArray(plan.characters) ? plan.characters : [];
        plan.audio = plan.audio && typeof plan.audio === 'object' ? plan.audio : {};
        plan.audio.music = plan.audio.music && typeof plan.audio.music === 'object' ? plan.audio.music : { instrumental: true };
        plan.scenes.forEach(scene => {
            if (!scene.transition_in || typeof scene.transition_in !== 'object') scene.transition_in = { kind: 'cut' };
            if (!scene.keyframe || typeof scene.keyframe !== 'object') scene.keyframe = { source: 'none' };
            if (!scene.narration || typeof scene.narration !== 'object') scene.narration = {};
        });
        return plan;
    }
    const clone = value => JSON.parse(JSON.stringify(value));
    const trimmed = value => String(value == null ? '' : value).trim();
    // The plan without what a voiceover job writes: updated_at and every scene's narration asset and measurement.
    function userShape(plan) {
        const copy = clone(plan || {});
        delete copy.updated_at;
        (copy.scenes || []).forEach(scene => { if (scene && scene.narration) { delete scene.narration.asset_id; delete scene.narration.measured_seconds; } });
        return JSON.stringify(copy);
    }
    // The server's PUT rule on the board's copy: a scene keeps the stored narration asset only while its text is the stored text.
    function takeNarration(local, stored) {
        const byId = new Map(((stored && stored.scenes) || []).map(scene => [scene.id, scene]));
        ((local && local.scenes) || []).forEach(scene => {
            const narration = Object.assign({}, scene.narration);
            delete narration.asset_id;
            delete narration.measured_seconds;
            const saved = byId.get(scene.id) && byId.get(scene.id).narration;
            if (saved && saved.asset_id && trimmed(saved.text) === trimmed(narration.text)) { narration.asset_id = saved.asset_id; narration.measured_seconds = saved.measured_seconds; }
            scene.narration = narration;
        });
    }
    // adoptServerMedia's rule for plans: when the stored plan differs from the last server copy only in what a voiceover
    // writes, take those fields and its ETag. Any other difference stays a conflict (notice and reload as before).
    async function rebase(s, ps) {
        if (!ps.serverPlan || !ps.data || ps.rebases >= 3) return false;
        ps.rebases++;
        let response;
        try { response = await P.request(planURL(ps), { signal: s.abort.signal }); } catch (_) { return false; }
        const stored = response.body && response.body.plan;
        if (!current(s, ps) || !stored || userShape(stored) !== userShape(ps.serverPlan)) return false;
        ps.serverPlan = clone(stored);
        takeNarration(ps.data.plan, stored);
        ps.etag = response.etag || response.body.etag || ps.etag;
        return true;
    }
    // Typed after the last save: the local plan stays and saves; the server's etag, agent, profile and availability are taken.
    // A plan the agent is planning cannot take edits, so the server copy wins then.
    function adopt(s, ps, body, etag) {
        if (!body || !body.plan || typeof body.plan !== 'object') { ps.error = !ps.data; return; }
        ps.serverPlan = clone(body.plan);   // before normalize (it mutates)
        const incoming = body.plan.status === 'planning' || (body.agent && body.agent.state === 'running');
        if (ps.data && ps.data.plan && ps.revision !== ps.savedRevision && !incoming) {
            ps.data.profile = body.profile || null;
            ps.data.availability = body.availability || null;
            ps.data.agent = body.agent || null;
            ps.etag = etag || body.etag || ps.etag;
            ps.missing = false;
            ps.damaged = false;
            ps.error = false;
            if (!ps.saveTimer && !ps.savePromise) queueSave(s, ps);
            return;
        }
        ps.data = { plan: normalize(body.plan), issues: Array.isArray(body.issues) ? body.issues : [], profile: body.profile || null, availability: body.availability || null, agent: body.agent || null };
        ps.etag = etag || body.etag || '';
        ps.missing = false;
        ps.damaged = false;
        ps.error = false;
        ps.history = [];
        ps.redo = [];
        ps.inputSnapKey = '';
        clearTimeout(ps.saveTimer);
        ps.saveTimer = 0;
        ps.savedRevision = ps.revision;
    }
    async function load(s, conditional) {
        const ps = state(s);
        if (ps.loading) return;
        ps.loading = true;
        let changed = true;
        try {
            const headers = conditional && ps.etag ? { 'If-None-Match': ps.etag } : {};
            const response = await P.request(planURL(ps), { headers, signal: s.abort.signal });
            if (!current(s, ps)) return;
            adopt(s, ps, response.body, response.etag);
        } catch (error) {
            if (!current(s, ps)) return;
            if (error.status === 304) changed = false;
            else if (error.status === 404) { ps.data = null; ps.etag = ''; ps.missing = true; ps.damaged = false; ps.error = false; }
            // A damaged plan.json (Part B: 409 plan_invalid): the empty state with a notice; its create replaces the file.
            else if (error.status === 409 && error.message === 'plan_invalid') { ps.data = null; ps.etag = ''; ps.missing = true; ps.damaged = true; ps.error = false; }
            else ps.error = !ps.data;
        } finally {
            ps.loading = false;
        }
        if (changed) render(s);
        if (ps.data) requestVoices(s, ps);
        schedulePoll(s);
    }
    function schedulePoll(s) {
        const ps = s.planState;
        if (!ps) return;
        clearTimeout(ps.pollTimer);
        ps.pollTimer = 0;
        if (s.disposed || !s.planMode || !planning(ps)) return;
        ps.pollTimer = window.setTimeout(() => { ps.pollTimer = 0; if (current(s, ps)) load(s, true); }, POLL_MS);
    }
    function queueSave(s, ps) {
        clearTimeout(ps.saveTimer);
        ps.saveTimer = window.setTimeout(() => { ps.saveTimer = 0; save(s, ps); }, SAVE_MS);
    }
    // One PUT at a time; an edit made while it runs saves after it. Never rejects.
    function save(s, ps) {
        clearTimeout(ps.saveTimer);
        ps.saveTimer = 0;
        if (ps.savePromise) { ps.again = true; return ps.savePromise; }
        if (!ps.data || s.readonly || planning(ps)) { ps.savedRevision = ps.revision; return Promise.resolve(true); }
        if (ps.revision === ps.savedRevision) return Promise.resolve(true);
        const revision = ps.revision;
        const body = JSON.stringify(ps.data.plan);
        ps.saving = true;
        ps.inputSnapKey = '';
        if (current(s, ps) && s.planMode && B()) B().refresh(s, view(s));
        ps.savePromise = (async () => {
            let ok = false, reload = false;
            try {
                for (let attempt = 0; ; attempt++) {
                    try {
                        const response = await P.request(planURL(ps), { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': ps.etag }, body: attempt ? JSON.stringify(ps.data.plan) : body });
                        const fresh = response.body || {};
                        if (fresh.plan) ps.serverPlan = clone(fresh.plan);   // before normalize (it mutates)
                        ps.rebases = 0;
                        ps.etag = response.etag || ps.etag;
                        ps.savedRevision = revision;
                        if (Array.isArray(fresh.issues)) ps.data.issues = fresh.issues;
                        if (fresh.profile) ps.data.profile = fresh.profile;
                        if (fresh.availability) ps.data.availability = fresh.availability;
                        if ('agent' in fresh) ps.data.agent = fresh.agent;
                        // Nothing changed while the request ran: the server's copy becomes the model; the fields stay as typed.
                        if (fresh.plan && ps.revision === revision) ps.data.plan = normalize(fresh.plan);
                        ok = true;
                        break;
                    } catch (error) {
                        if (!current(s, ps)) return false;
                        const busy = error.status === 409 && error.message === 'plan_agent_running';
                        // A voiceover stored a scene's narration meanwhile: take those fields and the ETag, save once more.
                        if (!attempt && !busy && (error.status === 412 || error.message === 'file_conflict') && await rebase(s, ps)) continue;
                        // plan_not_found / plan_invalid: removed or damaged elsewhere; the reload shows the empty or damaged state.
                        if (busy || error.status === 412 || error.status === 428 || error.message === 'file_conflict' || error.message === 'plan_not_found' || error.message === 'plan_invalid') {
                            P.showNotice(s, busy ? 'plan.agentBusy' : 'plan.changedElsewhere', busy ? 'The agent is still working on this plan.' : 'The plan was changed elsewhere. The latest version is shown.', true);
                            ps.savedRevision = ps.revision;
                            reload = true;
                        } else if (error.message === 'project_size_limit') {
                            P.showNotice(s, 'projectStorageFull', 'This project has reached its storage limit. Remove media or use another project.', true);
                        } else {
                            P.showNotice(s, error.status === 403 ? 'readonly' : 'saveFailed', error.status === 403 ? 'Read-only mode prevents editing.' : 'Save failed', true);
                        }
                        break;
                    }
                }
            } finally {
                ps.saving = false;
                ps.savePromise = null;
                const again = ps.again;
                ps.again = false;
                if (current(s, ps)) {
                    if (reload) load(s);
                    else if (ok && (again || ps.revision !== ps.savedRevision)) queueSave(s, ps);
                    if (s.planMode && B()) B().renderIssues(s, view(s));
                }
            }
            return ok;
        })();
        return ps.savePromise;
    }
    // Saves a pending edit now (leaving plan mode, closing the window, before the agent starts).
    async function flush(s) {
        const ps = s.planState;
        for (let round = 0; ps && round < 5; round++) {
            if (!current(s, ps)) return false;
            if (!ps.savePromise && !ps.saveTimer && ps.revision === ps.savedRevision) return true;
            if (!(await save(s, ps))) return false;
        }
        return !ps || (current(s, ps) && ps.revision === ps.savedRevision);
    }
    async function startAgent(s, body) {
        const ps = state(s);
        if (s.readonly || busy(ps)) return false;
        ps.starting = true;
        render(s);
        let response;
        try {
            // A failed save must not start the agent: the reload after the start would drop the unsaved edits.
            if (!(await flush(s))) { ps.starting = false; if (current(s, ps)) render(s); return false; }
            if (!current(s, ps)) { ps.starting = false; return false; }
            response = await P.request(planURL(ps) + '/agent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: s.abort.signal });
        } catch (error) {
            ps.starting = false;
            if (current(s, ps)) {
                render(s);
                const [key, fallback] = own(AGENT_ERRORS, error.message) ? AGENT_ERRORS[error.message] : error.status === 403 ? ['readonly', 'Read-only mode prevents editing.'] : ['plan.errStart', 'Planning could not be started.'];
                P.showNotice(s, key, fallback, true);
                if (RELOAD_AFTER_START.has(error.message)) load(s);
            }
            return false;
        }
        ps.starting = false;
        if (!current(s, ps)) return false;
        const agent = (response.body && response.body.agent) || { state: 'running', mode: body.mode, phase: body.mode === 'revise' ? 'revise' : 'outline' };
        if (body.mode === 'create') {
            // The server wrote a new plan.json; until the first read the board shows the idea and the status line.
            ps.data = { plan: normalize({ status: 'planning', idea: body.idea, target_seconds: body.target_seconds, profile: {} }), issues: [], profile: null, availability: null, agent };
            ps.etag = '';
            ps.missing = false;
            ps.damaged = false;
        } else if (ps.data) ps.data.agent = agent;
        render(s);
        await load(s);
        return true;
    }
    async function stopAgent(s) {
        const ps = state(s);
        // Stopping a running job is allowed on a read-only desktop (the server's stop route allows it).
        try { await P.request(planURL(ps) + '/agent/stop', { method: 'POST', signal: s.abort.signal }); } catch (_) { /* the next read shows the real state */ }
        if (current(s, ps)) await load(s);
        return true;
    }
    // Σ use_seconds − the blend overlaps (validator rule, brief §4).
    function totalSeconds(plan) {
        let total = 0;
        ((plan && plan.scenes) || []).forEach((scene, index) => {
            total += Number(scene.use_seconds) || 0;
            const transition = scene.transition_in;
            if (index > 0 && transition && transition.kind === 'blend') total -= Number(transition.seconds) || 0;
        });
        return Math.round(total * 100) / 100;
    }
    function blendTypes(s) {
        const fx = window.VideoStudioEffects;
        if (!fx || typeof fx.transitions !== 'function') return [];
        return fx.transitions().filter(spec => spec.available).map(spec => ({ id: spec.id, label: P.tr(s, spec.label_key, spec.id) }));
    }
    function imageAssets(s) {
        const media = window.VideoStudioMedia;
        return ((s.project && s.project.assets) || []).filter(asset => asset.kind === 'image' && !(media && media.isArtwork(asset))).map(asset => ({ id: asset.id, name: P.assetDisplayName(s, asset) || asset.id }));
    }
    function view(s) {
        const ps = s.planState || {};
        const data = ps.data || null;
        const status = s.status || {};
        const generation = status.generation || {};
        const voiceover = status.voiceover || {};
        const availability = Object.assign({ enabled: false, supported: true, image_generation: false, tts: false, music: false }, status.plan || {}, (data && data.availability) || {});
        const profile = (data && data.profile) || generation.profile || {};
        const plan = data ? data.plan : null;
        let phase = 'loading';
        if (plan) phase = busy(ps) ? 'planning' : 'review';
        else if (ps.missing) phase = availability.supported === false ? 'unsupported' : 'empty';
        else if (ps.error) phase = 'error';
        const blends = blendTypes(s);
        const durations = ((profile.durations_seconds && profile.durations_seconds.length ? profile.durations_seconds : generation.durations_seconds) || []).map(Number).filter(value => value > 0);
        // A bridge needs first and last frame and a generated start image (the board edits its image prompt; validator and
        // Part C's agent rule).
        const kinds = ['cut'].concat(profile.first_frame ? ['continue'] : [], profile.first_frame && profile.last_frame && availability.image_generation ? ['bridge'] : [], blends.length ? ['blend'] : []);
        const ref = plan && plan.profile && plan.profile.provider ? plan.profile : profile;
        return {
            phase, plan, availability, profile, durations, kinds, blendTypes: blends,
            issues: (data && data.issues) || [], agent: (data && data.agent) || null,
            readonly: !!s.readonly, locked: !!s.readonly || phase !== 'review',
            saving: !!ps.saving, dirty: ps.revision !== ps.savedRevision,
            canUndo: !!(ps.history && ps.history.length), canRedo: !!(ps.redo && ps.redo.length),
            total: totalSeconds(plan), maxPrompt: Number(profile.max_prompt_chars) || 2000, imageAssets: imageAssets(s),
            profileLine: [ref.provider, ref.model, ref.resolution].filter(Boolean).join(' · '),
            settingsOpen: ps.settingsOpen !== false, openNegative: ps.openNegative || new Set(), damaged: !!ps.damaged,
            voice: { available: !!voiceover.available && !!availability.tts, provider: String(voiceover.provider || ''), list: ps.voices || null },
            voicing: new Set(ps.voicing ? ps.voicing.keys() : []),
            voiceBusy: !!(ps.voicing && ps.voicing.size) || !!(ps.voiceQueue && ps.voiceQueue.length),
            mediaURL: assetId => P.API + '/projects/' + encodeURIComponent(s.projectId) + '/media/' + encodeURIComponent(assetId)
        };
    }
    function newScene(s, plan) {
        const shown = view(s);
        const used = new Set(plan.scenes.map(scene => scene.id));
        let n = plan.scenes.length + 1;
        while (used.has('s' + n)) n++;
        const seconds = shown.durations[0] || 6;
        return { id: 's' + n, title: '', video_prompt: '', generate_seconds: seconds, use_seconds: seconds, transition_in: { kind: 'cut' }, keyframe: { source: shown.availability.image_generation ? 'generated' : 'none' }, narration: {}, state: 'pending' };
    }
    // The first scene has no incoming transition: a cut, and a seamless or bridge start image has nothing to join.
    function fixFirst(plan) {
        const first = plan.scenes[0];
        if (!first) return;
        first.transition_in = { kind: 'cut' };
        if (first.keyframe && (first.keyframe.source === 'chain' || first.keyframe.source === 'bridge')) first.keyframe = Object.assign({}, first.keyframe, { source: 'none' });
    }
    // A seamless scene starts from the previous clip (source chain), a bridge from the shared frame (source bridge).
    function setKind(scene, kind, blends) {
        const before = scene.transition_in || {};
        const next = { kind };
        if (kind === 'blend') { next.type = before.type || (blends[0] && blends[0].id) || 'dissolve'; next.seconds = Number(before.seconds) || 0.8; }
        scene.transition_in = next;
        const source = scene.keyframe && scene.keyframe.source;
        if (kind === 'continue') scene.keyframe = Object.assign({}, scene.keyframe, { source: 'chain' });
        else if (kind === 'bridge') scene.keyframe = Object.assign({}, scene.keyframe, { source: 'bridge' });
        else if (source === 'chain' || source === 'bridge') scene.keyframe = Object.assign({}, scene.keyframe, { source: 'none' });
    }
    // Writes one field into the model: 'save' (no redraw), 'render' (the card changes shape) or false.
    function write(s, el) {
        const ps = s.planState, plan = ps && ps.data && ps.data.plan;
        if (!plan || s.readonly || busy(ps)) return false;
        const field = el.dataset.planField, value = el.value;
        const number = () => { const n = Number(value); return value !== '' && Number.isFinite(n) ? n : null; };
        if (el.dataset.planScene) {
            const scene = plan.scenes.find(item => item.id === el.dataset.planScene);
            if (!scene) return false;
            if (field === 'title' || field === 'video_prompt' || field === 'negative_prompt') { scene[field] = value; return 'save'; }
            if (field === 'generate_seconds') {
                const n = number();
                if (n == null) return false;
                scene.generate_seconds = n;
                if (!(Number(scene.use_seconds) > 0) || Number(scene.use_seconds) > n) scene.use_seconds = n;
                return 'render';
            }
            if (field === 'use_seconds') { const n = number(); if (n == null) return false; scene.use_seconds = n; return 'save'; }
            if (field === 'keyframe.source') { scene.keyframe = Object.assign({}, scene.keyframe, { source: value }); return 'render'; }
            if (field === 'keyframe.image_prompt') { scene.keyframe = Object.assign({}, scene.keyframe, { image_prompt: value }); return 'save'; }
            if (field === 'keyframe.asset_id') { scene.keyframe = Object.assign({}, scene.keyframe, { asset_id: value }); return 'save'; }
            if (field === 'narration.text') { scene.narration = Object.assign({}, scene.narration, { text: value }); takeNarration({ scenes: [scene] }, ps.serverPlan); return 'save'; }
            if (field === 'transition.kind') { setKind(scene, value, blendTypes(s)); return 'render'; }
            if (field === 'transition.type') { scene.transition_in = Object.assign({}, scene.transition_in, { type: value }); return 'save'; }
            if (field === 'transition.seconds') { const n = number(); if (n == null) return false; scene.transition_in = Object.assign({}, scene.transition_in, { seconds: n }); return 'save'; }
            return false;
        }
        const index = Number(el.dataset.planIndex);
        if (field === 'style') { plan.style = value; return 'save'; }
        if (field === 'music.prompt') { plan.audio.music = Object.assign({}, plan.audio.music, { prompt: value }); return 'save'; }
        if (field === 'clip_audio') { plan.audio.clip_audio = value; return 'save'; }
        if (field === 'audio.voice') { plan.audio = Object.assign({}, plan.audio, { voice: value }); return 'save'; }
        if ((field === 'character.name' || field === 'character.description') && plan.characters[index]) { plan.characters[index][field.slice(10)] = value; return 'save'; }
        return false;
    }
    // Structural edits from card and section buttons; true when the plan changed.
    function edit(s, action, sceneId, index) {
        const ps = s.planState, plan = ps && ps.data && ps.data.plan;
        if (!plan) return false;
        const scenes = plan.scenes;
        if (action === 'add-character') { if (plan.characters.length >= MAX_CHARACTERS) return false; plan.characters.push({ name: '', description: '' }); return true; }
        if (action === 'remove-character') { if (!(index >= 0 && index < plan.characters.length)) return false; plan.characters.splice(index, 1); return true; }
        if (action === 'add-scene') { if (scenes.length >= MAX_SCENES) return false; scenes.push(newScene(s, plan)); fixFirst(plan); return true; }
        const at = scenes.findIndex(scene => scene.id === sceneId);
        if (at < 0) return false;
        if (action === 'text-only') { scenes[at].keyframe = Object.assign({}, scenes[at].keyframe, { source: 'none' }); return true; }
        if (action === 'remove') { scenes.splice(at, 1); fixFirst(plan); return true; }
        if (action === 'up' || action === 'down') {
            const to = at + (action === 'up' ? -1 : 1);
            if (to < 0 || to >= scenes.length) return false;
            [scenes[at], scenes[to]] = [scenes[to], scenes[at]];
            fixFirst(plan);
            return true;
        }
        if (action === 'add-after') { if (scenes.length >= MAX_SCENES) return false; scenes.splice(at + 1, 0, newScene(s, plan)); return true; }
        return false;
    }
    function voiceAvailable(s) {
        const ps = s.planState, availability = Object.assign({}, s.status && s.status.plan, ps && ps.data && ps.data.availability);
        return !!(s.status && s.status.voiceover && s.status.voiceover.available && availability.tts);
    }
    function syncVoice(s) { if (s.planMode && B() && B().syncVoice) B().syncVoice(s, view(s)); }
    // A redraw would drop the caret of a plan field being typed in; the voice parts are refreshed in place then.
    function planFieldFocused(s) {
        const el = document.activeElement, host = s.q('[data-plan-board]');
        return !!(el && host && host.contains(el) && el.matches('input, textarea, select'));
    }
    function requestVoices(s, ps) {
        if (ps.voicesRequested || !P.loadVoices || !voiceAvailable(s)) return;
        ps.voicesRequested = true;
        P.loadVoices(s).then(list => { if (current(s, ps)) { ps.voices = list; if (planFieldFocused(s)) syncVoice(s); else render(s); } }).catch(() => { ps.voicesRequested = false; });
    }
    // After a voiceover job: the stored plan holds the scene's narration asset. A clean board takes the server copy; a board
    // with unsaved edits keeps them and takes only the narration fields and the ETag (slice-1 "adopt keeps unsaved edits").
    async function refreshNarration(s, ps) {
        if (!current(s, ps)) return;
        if (ps.savePromise) await ps.savePromise;
        let response;
        try { response = await P.request(planURL(ps), { signal: s.abort.signal }); } catch (_) { return; }
        const stored = response.body && response.body.plan;
        if (!current(s, ps) || !stored || !ps.data) return;
        if (ps.revision === ps.savedRevision && !ps.saveTimer) adopt(s, ps, response.body, response.etag);
        else if (ps.serverPlan && userShape(stored) === userShape(ps.serverPlan)) {
            ps.serverPlan = clone(stored);
            takeNarration(ps.data.plan, stored);
            ps.etag = response.etag || response.body.etag || ps.etag;
            if (Array.isArray(response.body.issues)) ps.data.issues = response.body.issues;
        }
        render(s);
    }
    // One scene. The job voices the stored text, so pending edits are saved first (slice-1 "flush on start"); a failed save
    // starts nothing.
    async function voiceScene(s, sceneId) {
        const ps = state(s);
        if (s.readonly || busy(ps) || !ps.data || !voiceAvailable(s) || ps.voicing.has(sceneId)) return null;
        ps.voicing.set(sceneId, '');
        syncVoice(s);
        const stop = (key, fallback) => { ps.voicing.delete(sceneId); if (current(s, ps)) { syncVoice(s); if (key) P.showNotice(s, key, fallback, true); } return null; };
        if (!(await flush(s))) return stop('plan.voiceSaveFirst', 'The plan could not be saved, so nothing was voiced.');
        if (!current(s, ps) || !ps.data) return stop();
        const scene = ps.data.plan.scenes.find(item => item.id === sceneId);
        const text = scene ? trimmed(scene.narration && scene.narration.text) : '';
        if (!text) return stop();
        let job;
        try {
            // A job that cannot be followed any more (poll failed, server lost it) must not keep the board locked.
            const lost = () => {
                if (!current(s, ps) || !ps.voicing.has(sceneId)) return;
                ps.voicing.delete(sceneId);
                ps.voiceQueue = [];
                syncVoice(s);
                P.showNotice(s, 'voiceover.failed', 'The voiceover could not be created.', true);
            };
            job = await P.createJob(s, { kind: 'voiceover', scene_id: sceneId, text, voice: trimmed(ps.data.plan.audio && ps.data.plan.audio.voice) }, s.projectId, s.projectEpoch, undefined, lost);
        } catch (error) {
            const code = error.message;
            if (code === 'plan_agent_running') { stop('plan.agentBusy', 'The agent is still working on this plan.'); if (current(s, ps)) load(s); return null; }
            if (['plan_narration_changed', 'scene_not_found', 'plan_not_found', 'plan_invalid'].includes(code)) { stop('plan.voiceChanged', 'The narration changed elsewhere. The latest plan is shown.'); if (current(s, ps)) load(s); return null; }
            const failure = P.jobFailure({ status: 'failed', error: code });
            return failure[0] === 'jobFailed' ? stop('voiceover.startFailed', 'Could not start the voiceover.') : stop(failure[0], failure[1]);
        }
        if (!job || !current(s, ps)) return stop();
        ps.voicing.set(sceneId, job.id);
        jobsChanged(s);   // createJob's renderJobs ran before the id was known
        syncVoice(s);
        return job;
    }
    function pendingVoiceScenes(plan) {
        return ((plan && plan.scenes) || []).filter(scene => trimmed(scene.narration && scene.narration.text) && !(scene.narration && scene.narration.asset_id)).map(scene => scene.id);
    }
    function voiceAll(s) {
        const ps = state(s);
        if (!ps.data || ps.voicing.size || ps.voiceQueue.length) return;
        ps.voiceQueue = pendingVoiceScenes(ps.data.plan);
        voiceNext(s, ps);
    }
    // Scenes one after another: the next starts after the previous job succeeded (jobsChanged); a failure ends the run.
    async function voiceNext(s, ps) {
        while (current(s, ps) && ps.voiceQueue.length) {
            const id = ps.voiceQueue.shift();
            if (!pendingVoiceScenes(ps.data && ps.data.plan).includes(id)) continue;
            if (!(await voiceScene(s, id))) ps.voiceQueue = [];
            break;
        }
        syncVoice(s);
    }
    // renderJobs (video-studio-jobs.js) calls this after every job list change.
    function jobsChanged(s) {
        const ps = s.planState;
        if (!ps || !ps.voicing || !ps.voicing.size) return;
        let succeeded = false, failed = false, cancelled = false;
        Array.from(ps.voicing).forEach(([sceneId, jobId]) => {
            const job = jobId && (s.jobs || []).find(item => item.id === jobId);
            if (!job || !P.TERMINAL.includes(job.status)) return;
            ps.voicing.delete(sceneId);
            if (job.status === 'succeeded') succeeded = true; else failed = true;
            if (job.status === 'cancelled') cancelled = true;   // a failed job already got its notice from the poll
        });
        if (!succeeded && !failed) return;
        if (failed) ps.voiceQueue = [];
        syncVoice(s);
        if (cancelled) P.showNotice(s, 'voiceover.failed', 'The voiceover could not be created.', true);
        if (succeeded) refreshNarration(s, ps).then(() => { if (current(s, ps) && ps.voiceQueue.length && !ps.voicing.size) voiceNext(s, ps); });
    }
    function edited(s) {
        const ps = s.planState;
        if (!ps) return;
        ps.revision++;
        queueSave(s, ps);
        if (B()) B().refresh(s, view(s));
    }
    function boardField(s, target) {
        if (!target || !target.dataset || !target.dataset.planField) return null;
        const board = s.q('[data-plan-board]');
        return board && board.contains(target) ? target : null;
    }
    function onClick(s, event) {
        const target = event.target;
        if (!target || typeof target.closest !== 'function') return;
        const modeButton = target.closest('[data-plan-switch] [data-plan-mode]');
        if (modeButton) { setMode(s, modeButton.dataset.planMode === 'plan'); return; }
        const board = s.q('[data-plan-board]');
        const ps = s.planState;
        if (!board || !board.contains(target) || !ps) return;
        const summary = target.closest('summary');
        if (summary) {
            // The open state survives redraws; details.open is still the old state during the click.
            const details = summary.parentElement;
            if (details && details.hasAttribute('data-plan-settings')) ps.settingsOpen = !details.open;
            else if (details && details.dataset.planNegative) { if (details.open) ps.openNegative.delete(details.dataset.planNegative); else ps.openNegative.add(details.dataset.planNegative); }
            return;
        }
        const button = target.closest('[data-plan-action]');
        if (!button || button.disabled) return;
        const action = button.dataset.planAction;
        if (action === 'retry') { load(s); return; }
        if (action === 'stop') { if (view(s).phase === 'planning') stopAgent(s); return; }
        if (s.readonly) return;
        const shown = view(s);
        if (shown.phase !== 'review' || !B()) return;
        if (action === 'undo') { undoPlan(s, false); return; }
        if (action === 'redo') { undoPlan(s, true); return; }
        if (action === 'save') { save(s, ps); return; }
        if (action === 'voice') { voiceScene(s, button.dataset.planScene || ''); return; }
        if (action === 'voice-all') { voiceAll(s); return; }
        if (action === 'replan') { B().openStart(s, shown, values => startAgent(s, Object.assign({ mode: 'create', language: uiLanguage(), replace: true }, values))); return; }
        if (action === 'revise') { B().openRevise(s, shown, button.dataset.planScene || '', values => startAgent(s, Object.assign({ mode: 'revise' }, values))); return; }
        const snap = ps.data && ps.data.plan ? clone(ps.data.plan) : null;
        if (edit(s, action, button.dataset.planScene || '', Number(button.dataset.planIndex))) { ps.inputSnapKey = ''; pushHistory(ps, snap); render(s); edited(s); }
    }
    // Text and number fields write on input without a redraw (the caret stays); selects write on change.
    function onInput(s, event) {
        const el = boardField(s, event.target);
        if (!el || el.tagName === 'SELECT') return;
        const ps = s.planState, key = el.dataset.planKey || (el.dataset.planScene || '') + ':' + el.dataset.planField;
        const snap = ps && ps.data && ps.data.plan && ps.inputSnapKey !== key ? clone(ps.data.plan) : null;
        if (!write(s, el)) return;
        if (snap) { ps.inputSnapKey = key; pushHistory(ps, snap); }
        edited(s);
    }
    function onChange(s, event) {
        const el = boardField(s, event.target);
        if (!el || el.tagName !== 'SELECT') return;
        const ps = s.planState, snap = ps && ps.data && ps.data.plan ? clone(ps.data.plan) : null;
        const result = write(s, el);
        if (!result) return;
        ps.inputSnapKey = '';
        pushHistory(ps, snap);
        if (result === 'render') render(s);
        edited(s);
    }
    function onKeyDown(s, event) {
        if (!s.planMode || event.defaultPrevented || s.readonly || s.q('[data-modal-host] .vs-modal')) return;
        const target = event.target;
        if (!target || typeof target.closest !== 'function' || target.closest('input,textarea,select,[contenteditable="true"]')) return;
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
        const k = event.key.toLowerCase();
        if (k === 'z') { if (undoPlan(s, event.shiftKey)) event.preventDefault(); }
        else if (k === 'y' && !event.shiftKey) { if (undoPlan(s, true)) event.preventDefault(); }
    }
    function onSubmit(s, event) {
        const form = event.target && typeof event.target.closest === 'function' ? event.target.closest('[data-plan-create-form]') : null;
        if (!form) return;
        event.preventDefault();
        const idea = form.querySelector('[data-plan-idea]').value.trim();
        const target = Number(form.querySelector('[data-plan-target]').value) || 30;
        if (!idea || s.readonly) return;
        // Over a damaged plan.json the create must replace it (Part B answers plan_exists otherwise).
        startAgent(s, Object.assign({ mode: 'create', idea, target_seconds: target, language: uiLanguage() }, s.planState && s.planState.damaged ? { replace: true } : {}));
    }
    function dispose(s) {
        const ps = s.planState;
        if (!ps) return;
        clearTimeout(ps.pollTimer);
        clearTimeout(ps.saveTimer);
        ps.pollTimer = 0;
        ps.saveTimer = 0;
        ps.voiceQueue = [];
    }

    window.VideoStudioPlan = { install, sync, setMode, switchMarkup, view, load, flush, startAgent, stopAgent, dispose, totalSeconds, jobsChanged };
})();
