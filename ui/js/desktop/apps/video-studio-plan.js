(function () {
    'use strict';

    // Plan mode (agent-planned clips, slice 1): the Plan workspace, the plan of the open project
    // (GET and PUT .../projects/{id}/plan with ETags), the planning agent (POST .../plan/agent and .../plan/agent/stop),
    // polling every 2 s while the agent plans, and the storyboard edits (one PUT with If-Match 800 ms after the last
    // edit). video-studio-plan-board.js draws the board from view(s). State: s.planMode (per window session, false =
    // edit) and s.planState (the open project's plan; a project change starts a new one, the old one saves first).
    // What only this window sees (chosen scene, tab, folds, scroll, drafts) lives in s.planState too and is never sent.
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
    function install(s) {
        s.planMode = false;
        s.planState = null;
        const signal = s.abort.signal, board = s.q('[data-plan-board]'), on = (target, type, fn, capture) => target.addEventListener(type, event => fn(s, event), { signal, capture: !!capture });
        // The Plan tab stands in the header, which may lie outside the host.
        const listen = s.listen || ((target, type, fn, options) => target.addEventListener(type, fn, options));
        [['click', onClick], ['input', onInput], ['change', onChange], ['submit', onSubmit], ['keydown', onKeyDown]]
            .forEach(([type, fn]) => listen(s.host, type, event => fn(s, event), { signal }));
        if (!board) return;
        on(board, 'pointerdown', (_, event) => { const ps = s.planState; if (ps && B() && !view(s).locked) B().drag(s, event, (id, to) => act(s, 'move', id, to)); });
        on(board, 'focusin', onFocus);
        on(board, 'focusout', () => laterCuts(s));
        on(board, 'contextmenu', onContextMenu);
        on(board, 'scroll', onScroll, true);
        // Sound events do not bubble.
        ['play', 'pause', 'ended', 'timeupdate', 'error'].forEach(type => on(board, type, onSound, true));
        if (typeof ResizeObserver === 'function') {
            const observer = new ResizeObserver(() => { syncSide(s); laterCuts(s); });
            observer.observe(board);
            signal.addEventListener('abort', () => observer.disconnect(), { once: true });
        }
    }
    function freshState(s) {
        return {
            projectId: s.projectId, data: null, etag: '', missing: false, damaged: false, error: false, loading: false, revision: 0, savedRevision: 0, saving: false, again: false, saveTimer: 0, savePromise: null,
            pollTimer: 0, voices: null, voicesRequested: false, voicing: new Map(), voiceQueue: [], serverPlan: null, rebases: 0, history: [], redo: [], inputSnapKey: '', fresh: false,
            scene: '', sceneAt: 0, tab: 'scene', folds: {}, drawer: false, scroll: {}, draft: { idea: '', target: 30 }, endSeen: '', revising: '', since: 0, clock: 0, play: { id: '', on: false, at: 0 }
        };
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
        ps.fresh = true;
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
        stopPolling(ps);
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
                s.planShown = null;
                render(s);
                load(s);
            } else {
                const ps = s.planState;
                if (ps) { stopPolling(ps); openSide(s, false, false); flush(s); }
                // The stage and the timeline were hidden: draw them at their real size again.
                if (s.project && !s.wsBusy) P.renderUI(s);
            }
        }
        if (P.syncWorkspace) P.syncWorkspace(s);
        return next;
    }
    function draw(s) {
        const ps = s.planState;
        if (!s.planMode || !ps || !B()) return;
        const shown = view(s);
        ps.scene = shown.scene;
        ps.sceneAt = shown.sceneAt;
        B().render(s, shown);
        ps.fresh = false;
        // The first picture of this plan, or the way back to it: the lists stand where they were left.
        if (s.planShown !== ps && shown.plan) { s.planShown = ps; scrollers(s).forEach(([name, el]) => { if (el) el.scrollTop = ps.scroll[name] || 0; }); }
        syncSide(s);
        laterCuts(s);
    }
    function render(s) {
        if (!s.planMode) return;
        // Not under a pressed pointer: what comes from outside may move the rows away from it.
        if (P.whenFree) P.whenFree(s, 'plan', () => draw(s)); else draw(s);
    }
    function laterCuts(s) {
        if (s.planCuts || typeof requestAnimationFrame !== 'function') return;
        s.planCuts = requestAnimationFrame(() => { s.planCuts = 0; const board = !s.disposed && s.planMode && s.q('[data-plan-board]'); if (board && B()) B().cuts(board); });
    }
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
    // The server's copy arrives. Typed after the last save: the local plan stays and saves; the server's etag, agent, profile
    // and availability are taken. The stored plan is the known one (coming back to the board, a finished voiceover): the
    // local plan stays with its undo steps and takes the narration. A plan the agent works on cannot take edits, so the
    // server copy wins then.
    function adopt(s, ps, body, etag) {
        if (!body || !body.plan || typeof body.plan !== 'object') { ps.error = !ps.data; return; }
        const known = ps.serverPlan, local = ps.data && ps.data.plan;
        ps.serverPlan = clone(body.plan);   // before normalize (it mutates)
        const incoming = body.plan.status === 'planning' || (body.agent && body.agent.state === 'running');
        const unsaved = ps.revision !== ps.savedRevision, same = !!known && local && !planning(ps) && userShape(known) === userShape(body.plan);
        const info = { profile: body.profile || null, availability: body.availability || null, agent: body.agent || null };
        ps.missing = false;
        ps.damaged = false;
        ps.error = false;
        if (local && !incoming && (unsaved || same)) {
            Object.assign(ps.data, info);
            if (same) takeNarration(local, body.plan);
            if (!unsaved) ps.data.issues = Array.isArray(body.issues) ? body.issues : [];
            ps.etag = etag || body.etag || ps.etag;
            if (unsaved && !ps.saveTimer && !ps.savePromise) queueSave(s, ps);
            return;
        }
        ps.data = Object.assign({ plan: normalize(body.plan), issues: Array.isArray(body.issues) ? body.issues : [] }, info);
        ps.etag = etag || body.etag || '';
        ps.fresh = true;
        ps.history = [];
        ps.redo = [];
        ps.inputSnapKey = '';
        clearTimeout(ps.saveTimer);
        ps.saveTimer = 0;
        ps.savedRevision = ps.revision;
        if (!incoming) ps.revising = '';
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
    function stopPolling(ps) {
        clearTimeout(ps.pollTimer);
        clearInterval(ps.clock);
        ps.pollTimer = 0;
        ps.clock = 0;
    }
    function schedulePoll(s) {
        const ps = s.planState;
        if (!ps) return;
        if (s.disposed || !s.planMode || !planning(ps)) { stopPolling(ps); ps.since = 0; return; }
        clearTimeout(ps.pollTimer);
        ps.pollTimer = window.setTimeout(() => { ps.pollTimer = 0; if (current(s, ps)) load(s, true); }, POLL_MS);
        if (!ps.clock) ps.clock = window.setInterval(() => { const el = current(s, ps) && s.q('[data-plan-elapsed]'); if (el) el.textContent = elapsed(ps); }, 1000);
    }
    // How long the agent works. The server's clock may differ: a start outside the last hour counts from now.
    function elapsed(ps) {
        if (!planning(ps)) return '';
        const started = Date.parse((ps.data.agent && ps.data.agent.started_at) || ''), now = Date.now();
        if (!ps.since) ps.since = started <= now && now - started < 3600e3 ? started : now;
        const seconds = Math.max(0, Math.round((now - ps.since) / 1000));
        return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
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
        if (current(s, ps)) render(s);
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
                    render(s);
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
        ps.since = 0;
        ps.revising = body.mode === 'revise' ? body.scene_id : '';
        openSide(s, false, false);
        render(s);
        let response;
        try {
            // A failed save must not start the agent: the reload after the start would drop the unsaved edits.
            if (!(await flush(s))) { ps.starting = false; ps.revising = ''; if (current(s, ps)) render(s); return false; }
            if (!current(s, ps)) { ps.starting = false; return false; }
            response = await P.request(planURL(ps) + '/agent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: s.abort.signal });
        } catch (error) {
            ps.starting = false;
            ps.revising = '';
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
            // The server wrote a new plan.json; until the first read the board shows the idea and the steps.
            ps.data = { plan: normalize({ status: 'planning', idea: body.idea, target_seconds: body.target_seconds, profile: {} }), issues: [], profile: ps.data && ps.data.profile || null, availability: ps.data && ps.data.availability || null, agent };
            ps.etag = '';
            ps.missing = false;
            ps.damaged = false;
            ps.scene = '';
            ps.sceneAt = 0;
            ps.scroll = {};
            ps.draft = { idea: '', target: 30 };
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
        const plan = data ? data.plan : null, agent = (data && data.agent) || null;
        let phase = 'loading';
        if (plan) phase = busy(ps) ? 'planning' : 'review';
        else if (ps.missing) phase = availability.supported === false ? 'unsupported' : 'empty';
        else if (ps.error) phase = 'error';
        const blends = blendTypes(s);
        const durations = ((profile.durations_seconds && profile.durations_seconds.length ? profile.durations_seconds : generation.durations_seconds) || []).map(Number).filter(value => value > 0);
        // A bridge needs first and last frame and a generated start image (the board edits its image prompt; validator and
        // Part C's agent rule).
        const kinds = ['cut'].concat(profile.first_frame ? ['continue'] : [], profile.first_frame && profile.last_frame && availability.image_generation ? ['bridge'] : [], blends.length ? ['blend'] : []);
        const ref = plan && plan.profile && plan.profile.provider ? plan.profile : profile.provider ? profile : generation;
        // The chosen scene; when it is gone, the one that took its place.
        const scenes = plan ? plan.scenes : [], found = scenes.findIndex(scene => scene.id === ps.scene), sceneAt = found >= 0 ? found : Math.max(0, Math.min(ps.sceneAt || 0, scenes.length - 1));
        const steps = ['outline', 'details', 'check', 'revise'], revise = ps.revising || (agent && agent.mode === 'revise');
        const project = s.project || {}, play = ps.play || { id: '', on: false, at: 0 };
        return {
            phase, plan, availability, profile, durations, kinds, blendTypes: blends,
            issues: (data && data.issues) || [], agent, step: agent && steps.includes(agent.phase) ? agent.phase : revise ? 'revise' : 'outline', elapsed: data ? elapsed(ps) : '', starting: !!ps.starting,
            readonly: !!s.readonly, locked: !!s.readonly || phase !== 'review',
            saving: !!ps.saving, dirty: ps.revision !== ps.savedRevision,
            canUndo: !!(ps.history && ps.history.length), canRedo: !!(ps.redo && ps.redo.length),
            total: totalSeconds(plan), maxPrompt: Number(profile.max_prompt_chars) || 2000, imageAssets: imageAssets(s),
            modelName: B() ? B().modelName(ref) : '', damaged: !!ps.damaged, fresh: !!ps.fresh, draft: ps.draft || { idea: '', target: 30 },
            scene: scenes.length ? scenes[sceneAt].id : '', sceneAt, tab: ps.tab || 'scene', folds: ps.folds || {}, revising: phase === 'planning' ? ps.revising || '' : '',
            endSeen: !!agent && ps.endSeen === endOf(agent), ratio: Number(project.width) > 0 && Number(project.height) > 0 ? (project.width / project.height).toFixed(4) : '1.7778', play,
            voice: { available: !!voiceover.available && !!availability.tts, provider: String(voiceover.provider || ''), list: ps.voices || null },
            voicing: new Set(ps.voicing ? ps.voicing.keys() : []),
            voiceBusy: !!(ps.voicing && ps.voicing.size) || !!(ps.voiceQueue && ps.voiceQueue.length),
            mediaURL: assetId => P.API + '/projects/' + encodeURIComponent(s.projectId) + '/media/' + encodeURIComponent(assetId)
        };
    }
    const endOf = agent => [agent.state, agent.finished_at].join(' ');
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
    // Writes one field into the model; false when nothing changed.
    function write(s, el) {
        const ps = s.planState, plan = ps && ps.data && ps.data.plan;
        if (!plan || s.readonly || busy(ps)) return false;
        const field = el.dataset.planField, value = el.value;
        const number = () => { const n = Number(value); return value !== '' && Number.isFinite(n) ? n : null; };
        const into = (owner, name, change) => { owner[name] = Object.assign({}, owner[name], change); return true; };
        if (el.dataset.planScene) {
            const scene = plan.scenes.find(item => item.id === el.dataset.planScene);
            if (!scene) return false;
            if (field === 'title' || field === 'video_prompt' || field === 'negative_prompt') { scene[field] = value; return true; }
            if (field === 'generate_seconds') {
                const n = number();
                if (n == null) return false;
                scene.generate_seconds = n;
                if (!(Number(scene.use_seconds) > 0) || Number(scene.use_seconds) > n) scene.use_seconds = n;
                return true;
            }
            if (field === 'use_seconds') { const n = number(); if (n == null) return false; scene.use_seconds = n; return true; }
            if (field === 'keyframe.source') return into(scene, 'keyframe', { source: value });
            if (field === 'keyframe.image_prompt') return into(scene, 'keyframe', { image_prompt: value });
            if (field === 'keyframe.asset_id') return into(scene, 'keyframe', { asset_id: value });
            if (field === 'narration.text') { into(scene, 'narration', { text: value }); takeNarration({ scenes: [scene] }, ps.serverPlan); return true; }
            if (field === 'transition.kind') { setKind(scene, value, blendTypes(s)); return true; }
            if (field === 'transition.type') return into(scene, 'transition_in', { type: value });
            if (field === 'transition.seconds') { const n = number(); return n == null ? false : into(scene, 'transition_in', { seconds: n }); }
            return false;
        }
        const index = Number(el.dataset.planIndex);
        if (field === 'idea' || field === 'style') { plan[field] = value; return true; }
        if (field === 'target_seconds') { const n = number(); if (n == null) return false; plan.target_seconds = Math.round(n); return true; }
        if (field === 'music.prompt') return into(plan.audio, 'music', { prompt: value });
        if (field === 'clip_audio') { plan.audio.clip_audio = value; return true; }
        if (field === 'audio.voice') return into(plan, 'audio', { voice: value });
        if ((field === 'character.name' || field === 'character.description') && plan.characters[index]) { plan.characters[index][field.slice(10)] = value; return true; }
        return false;
    }
    // Structural edits; false when nothing changed.
    function edit(s, plan, action, sceneId, index) {
        const scenes = plan.scenes, ps = s.planState, at = scenes.findIndex(scene => scene.id === sceneId);
        const insert = to => { if (scenes.length >= MAX_SCENES) return false; const scene = newScene(s, plan); scenes.splice(to, 0, scene); fixFirst(plan); choose(ps, scene.id); return true; };
        if (action === 'add-character') { if (plan.characters.length >= MAX_CHARACTERS) return false; plan.characters.push({ name: '', description: '' }); return true; }
        if (action === 'remove-character') { if (!(index >= 0 && index < plan.characters.length)) return false; plan.characters.splice(index, 1); return true; }
        if (action === 'add-scene') return insert(scenes.length);
        if (at < 0) return false;
        if (action === 'add-after') return insert(at + 1);
        if (action === 'text-only') { scenes[at].keyframe = Object.assign({}, scenes[at].keyframe, { source: 'none' }); return true; }
        if (action === 'remove') { scenes.splice(at, 1); fixFirst(plan); return true; }
        const to = action === 'up' ? at - 1 : action === 'down' ? at + 1 : action === 'move' ? index : -1;
        if (!(to >= 0) || to >= scenes.length || to === at) return false;
        scenes.splice(to, 0, scenes.splice(at, 1)[0]);
        fixFirst(plan);
        choose(ps, sceneId);
        return true;
    }
    function voiceAvailable(s) {
        const ps = s.planState, availability = Object.assign({}, s.status && s.status.plan, ps && ps.data && ps.data.availability);
        return !!(s.status && s.status.voiceover && s.status.voiceover.available && availability.tts);
    }
    function requestVoices(s, ps) {
        if (ps.voicesRequested || !P.loadVoices || !voiceAvailable(s)) return;
        ps.voicesRequested = true;
        P.loadVoices(s).then(list => { if (current(s, ps)) { ps.voices = list; render(s); } }).catch(() => { ps.voicesRequested = false; });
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
        render(s);
        const stop = (key, fallback) => { ps.voicing.delete(sceneId); if (current(s, ps)) { render(s); if (key) P.showNotice(s, key, fallback, true); } return null; };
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
                render(s);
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
        render(s);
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
        render(s);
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
        render(s);
        if (cancelled) P.showNotice(s, 'voiceover.failed', 'The voiceover could not be created.', true);
        if (succeeded) refreshNarration(s, ps).then(() => { if (current(s, ps) && ps.voiceQueue.length && !ps.voicing.size) voiceNext(s, ps); });
    }
    function edited(s) {
        const ps = s.planState;
        if (!ps) return;
        ps.revision++;
        queueSave(s, ps);
        draw(s);
    }
    // One edit, one undo step.
    function change(s, fn) {
        const ps = s.planState, plan = ps && ps.data && ps.data.plan;
        if (!plan || s.readonly || busy(ps)) return false;
        const snap = clone(plan);
        if (fn(plan) === false) return false;
        ps.inputSnapKey = '';
        pushHistory(ps, snap);
        edited(s);
        return true;
    }

    // ---- What only this window sees ----
    const scrollers = s => [['list', s.q('[data-plan-scenes]')], ['scene', s.q('[data-plan-panel="scene"]')], ['style', s.q('[data-plan-panel="style"]')]];
    const cardOf = id => `[data-plan-card="${CSS.escape(id)}"]`;
    function choose(ps, id) { if (ps.scene !== id) ps.scroll.scene = 0; ps.scene = id; }
    // The side panel lies over the storyboard in a narrow window; there it opens and closes.
    function sideFloats(s) { const side = s.q('[data-plan-side]'); return !!side && getComputedStyle(side).position === 'absolute'; }
    function syncSide(s) {
        const board = s.q('[data-plan-board]'), ps = s.planState, main = board && board.querySelector('[data-plan-main]');
        if (!board || !ps) return;
        if (ps.drawer && !(main && sideFloats(s))) ps.drawer = false;
        board.classList.toggle('is-side-open', ps.drawer);
        if (main) main.inert = ps.drawer;
    }
    function openSide(s, open, focus) {
        const ps = s.planState;
        if (!ps || open && !sideFloats(s) || !open && !ps.drawer) return false;
        ps.drawer = open;
        syncSide(s);
        const target = focus === false ? null : open ? s.q('[data-plan-side] [role="tab"][aria-selected="true"]') : s.q(ps.tab === 'style' ? '.vs-plan-open' : `${cardOf(ps.scene)} [data-plan-select]`);
        if (target) target.focus({ preventScroll: true });
        return true;
    }
    function select(s, id, options) {
        const ps = s.planState, open = options && options.open;
        choose(ps, id);
        if (!options || !options.quiet) ps.tab = 'scene';
        draw(s);
        const panel = s.q('[data-plan-panel="scene"]');
        if (panel && !ps.scroll.scene) panel.scrollTop = 0;
        B().reveal(s, id);
        if (open) openSide(s, true);
    }
    function showTab(s, name, focus) {
        const ps = s.planState;
        ps.tab = name;
        draw(s);
        const panel = s.q(`[data-plan-panel="${name}"]`), tab = s.q(`[data-plan-side] [data-plan-tab="${name}"]`);
        if (panel) panel.scrollTop = ps.scroll[name] || 0;
        if (focus && tab) tab.focus({ preventScroll: true });
    }
    // From a problem to its field: "<scene>:<slot>", "plan:<slot>" or "first".
    const FIELD_OF = {
        title: 'title', video_prompt: 'video_prompt', narration: 'narration.text', timing: 'use_seconds', keyframe: 'keyframe.source', image_prompt: 'keyframe.image_prompt', negative_prompt: 'negative_prompt',
        transition: 'transition.kind', style: 'style', characters: 'character.name', music: 'music.prompt', clip_audio: 'clip_audio', length: 'target_seconds'
    };
    const FIELD_OF_CODE = { duration_unsupported: 'generate_seconds', blend_type_unknown: 'transition.type', blend_type_unavailable: 'transition.type', blend_overlap_invalid: 'transition.seconds', keyframe_asset_invalid: 'keyframe.asset_id' };
    function jump(s, target) {
        const ps = s.planState, shown = view(s), placed = B().placeIssues(shown), hit = target === 'first' ? placed.find(item => item.issue.blocking) || placed[0] : placed.find(item => item.key === target);
        const key = target === 'first' ? hit && hit.key : target;
        if (!key) return;
        const cut = key.lastIndexOf(':'), id = key.slice(0, cut), slot = key.slice(cut + 1), scenes = shown.plan.scenes, field = own(FIELD_OF, slot) ? FIELD_OF[slot] : '';
        let query = '';
        if (id === 'plan') {
            if (slot === 'general') query = hit && hit.issue.field === 'idea' ? '[data-plan-field="idea"]' : scenes.length ? '' : '[data-plan-action="add-scene"]';
            else {
                const figure = /characters\[(\d+)\](?:\.(description))?/.exec((hit && hit.issue.field) || '');
                showTab(s, 'style');
                query = slot === 'characters' ? `[data-plan-field="character.${figure && figure[2] || 'name'}"][data-plan-index="${figure ? figure[1] : 0}"]` : slot === 'clip_audio' ? '[data-plan-field="clip_audio"][tabindex="0"]' : `[data-plan-side] [data-plan-field="${field}"]`;
                openSide(s, true, false);
            }
        } else {
            const at = scenes.findIndex(scene => scene.id === id), here = slot === 'transition' && at > 0 ? at - 1 : at, row = slot === 'title' || slot === 'video_prompt' || slot === 'narration';
            if (at < 0) return;
            if (slot === 'image_prompt' || slot === 'negative_prompt') ps.folds.prompts = true;
            select(s, scenes[here].id);
            const of = name => `[data-plan-side] [data-plan-field="${name}"][data-plan-scene="${CSS.escape(id)}"]`, exact = hit && own(FIELD_OF_CODE, hit.issue.code) ? of(FIELD_OF_CODE[hit.issue.code]) : '';
            query = row ? `${cardOf(id)} [data-plan-field="${field}"]` : !field ? `${cardOf(id)} [data-plan-select]` : exact && s.q(exact) ? exact : s.q(of(field)) ? of(field) : '[data-plan-side] .vs-plan-fixed';
            if (!row && field) openSide(s, true, false);
        }
        const el = query && s.q(query), goal = el && el.type === 'range' ? el.parentElement.querySelector('output') : el;
        if (!goal) return;
        if (!goal.disabled) goal.focus({ preventScroll: true });
        // Only the panel scrolls, never the frame around it.
        const box = goal.closest('[data-plan-panel], [data-plan-scenes]');
        if (!box) return;
        const area = box.getBoundingClientRect(), rect = goal.getBoundingClientRect();
        if (rect.top < area.top + 8) box.scrollTop -= area.top + 24 - rect.top;
        else if (rect.bottom > area.bottom - 8) box.scrollTop += rect.bottom - area.bottom + 48;
    }

    // ---- Actions of buttons and menus ----
    function act(s, action, sceneId, index) {
        const ps = s.planState;
        if (action === 'retry') { ps.error = false; load(s); render(s); return; }
        if (action === 'stop') { if (view(s).phase === 'planning') stopAgent(s); return; }
        if (s.readonly) return;
        const shown = view(s);
        if (shown.phase !== 'review' || !B()) return;
        if (action === 'undo') { undoPlan(s, false); return; }
        if (action === 'redo') { undoPlan(s, true); return; }
        if (action === 'save') { save(s, ps); return; }
        if (action === 'voice') { voiceScene(s, sceneId); return; }
        if (action === 'voice-all') { voiceAll(s); return; }
        if (action === 'replan') { B().openStart(s, shown, values => startAgent(s, Object.assign({ mode: 'create', language: uiLanguage(), replace: true }, values))); return; }
        if (action === 'revise') { B().openRevise(s, shown, sceneId, values => startAgent(s, Object.assign({ mode: 'revise' }, values))); return; }
        const at = shown.plan.scenes.findIndex(scene => scene.id === sceneId), gone = action === 'remove' ? clone(shown.plan.scenes[at]) : null;
        if (!change(s, plan => edit(s, plan, action, sceneId, index))) return;
        if (gone) {
            const step = ps.history[ps.history.length - 1];
            P.showNotice(s, 'plan.sceneRemoved', 'Scene removed.', false, { kind: 'info', action: { label: P.tr(s, 'undo', 'Undo'), run: () => {
                if (!current(s, ps)) return;
                if (ps.history[ps.history.length - 1] === step) undoPlan(s, false);
                else change(s, plan => { if (plan.scenes.length >= MAX_SCENES || plan.scenes.some(scene => scene.id === gone.id)) return false; plan.scenes.splice(Math.min(at, plan.scenes.length), 0, gone); fixFirst(plan); });
                select(s, gone.id);
            } } });
        }
        const add = action === 'add-scene' || action === 'add-after', figure = action === 'add-character';
        if (add || action === 'up' || action === 'down' || action === 'move') B().reveal(s, ps.scene);
        if (add) { ps.tab = 'scene'; openSide(s, false, false); draw(s); }
        const field = add ? s.q(`${cardOf(ps.scene)} [data-plan-field="title"]`) : figure ? s.q(`[data-plan-field="character.name"][data-plan-index="${ps.data.plan.characters.length - 1}"]`) : null;
        if (field) field.focus({ preventScroll: true });
    }
    function pickKind(s, id, kind) {
        change(s, plan => { const scene = plan.scenes.find(item => item.id === id); if (!scene || scene.transition_in.kind === kind) return false; setKind(scene, kind, blendTypes(s)); return true; });
    }

    // ---- Narration ----
    const soundOf = (s, id) => s.q(`audio[data-plan-audio="${CSS.escape(id)}"]`);
    function listen(s, id) {
        const sound = soundOf(s, id);
        if (!sound) return;
        if (!sound.paused) { sound.pause(); return; }
        s.q('[data-plan-board]').querySelectorAll('audio').forEach(other => { if (other !== sound) other.pause(); });
        sound.play().catch(error => { if (error && error.name !== 'AbortError' && !s.disposed) P.showNotice(s, 'plan.voiceUnplayable', 'The voiceover cannot be played.', true); });
    }
    function seek(s, id, share) {
        const sound = soundOf(s, id), ps = s.planState, scene = ps.data && ps.data.plan.scenes.find(item => item.id === id), length = sound && (sound.duration || Number(scene && scene.narration.measured_seconds));
        if (!(length > 0)) return;
        const go = () => { sound.currentTime = Math.max(0, Math.min(length - 0.05, share * length)); };
        if (sound.readyState) go(); else sound.addEventListener('loadedmetadata', go, { once: true });
        if (sound.paused) listen(s, id);
    }
    function onSound(s, event) {
        const sound = event.target, ps = s.planState, id = sound && sound.dataset ? sound.dataset.planAudio : '';
        if (!id || !ps) return;
        const at = sound.duration > 0 && !sound.ended ? sound.currentTime / sound.duration : 0;
        if (event.type === 'timeupdate') {
            if (ps.play.id !== id) return;
            ps.play.at = at;
            const mark = s.q(`[data-plan-seek="${CSS.escape(id)}"] u`);
            if (mark) mark.style.width = (at * 100).toFixed(1) + '%';
            return;
        }
        if (event.type === 'play') ps.play = { id, on: true, at };
        else if (ps.play.id === id) ps.play = { id, on: false, at: event.type === 'pause' && !sound.ended ? at : 0 };
        else return;
        render(s);
    }

    // ---- Events ----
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
        const board = s.q('[data-plan-board]'), ps = s.planState;
        if (!board || !board.contains(target) || !ps) return;
        const bar = target.closest('[data-plan-seek]');
        if (bar) { const box = bar.firstElementChild.getBoundingClientRect(), share = bar.querySelector('b').getBoundingClientRect().width || box.width; seek(s, bar.dataset.planSeek, Math.max(0, Math.min(1, (event.clientX - box.left) / share))); return; }
        const button = target.closest('button');
        if (!button) {
            // The free area of a row chooses the scene.
            const card = target.closest('[data-plan-card]');
            if (card && !target.closest('input,textarea,select,output')) select(s, card.dataset.planCard);
            return;
        }
        if (button.disabled) return;
        const data = button.dataset;
        if (data.planAction) act(s, data.planAction, data.planScene || '', data.planIndex == null ? undefined : Number(data.planIndex));
        else if (data.planSelect != null) select(s, data.planSelect, { open: !!button.closest('[data-plan-card]') });
        else if (data.planCut) B().cutMenu(s, view(s), data.planCut, button, kind => pickKind(s, data.planCut, kind));
        else if (data.planListen) listen(s, data.planListen);
        else if (data.planJump) jump(s, data.planJump);
        else if (data.planTab) { showTab(s, data.planTab); if (!button.closest('[data-plan-side]')) openSide(s, true); }
        else if (data.planFold) { ps.folds[data.planFold] = !ps.folds[data.planFold]; draw(s); }
        else if (data.planClose != null) openSide(s, false);
        else if (data.planDismiss != null) { ps.endSeen = endOf(view(s).agent || {}); draw(s); }
        else if (data.planExample) takeExample(s, button);
        else if (data.planField === 'clip_audio') change(s, plan => (plan.audio.clip_audio === button.value ? false : write(s, button)));
    }
    // An example goes into the field as if it was typed, so that Ctrl+Z brings back what stood there.
    function takeExample(s, button) {
        const field = button.closest('form').querySelector('[data-plan-idea]'), text = B().exampleText(s, Number(button.dataset.planExample));
        field.focus({ preventScroll: true });
        field.select();
        if (!document.execCommand('insertText', false, text)) { field.value = text; field.dispatchEvent(new Event('input', { bubbles: true })); }
    }
    // Text and number fields write on input, one undo step for each time a field is used; selects write on change.
    function onInput(s, event) {
        const ps = s.planState, target = event.target;
        if (ps && target.closest && target.closest('[data-plan-create-form]')) {
            if (target.matches('[data-plan-idea]')) ps.draft.idea = target.value;
            else if (target.matches('[data-plan-target]')) { ps.draft.target = Number(target.value) || 30; target.parentElement.querySelector('output').textContent = B().secondsLabel(s, target.value); }
            return;
        }
        const el = boardField(s, target);
        if (!el || el.tagName === 'SELECT') return;
        const key = el.dataset.planKey, snap = ps && ps.data && ps.data.plan && ps.inputSnapKey !== key ? clone(ps.data.plan) : null;
        if (!write(s, el)) return;
        if (snap) { ps.inputSnapKey = key; pushHistory(ps, snap); }
        edited(s);
    }
    function onChange(s, event) {
        const el = boardField(s, event.target), ps = s.planState;
        if (!el || !ps) return;
        // The next use of a field is an undo step of its own.
        if (el.tagName === 'SELECT') change(s, () => write(s, el)); else ps.inputSnapKey = '';
    }
    function onFocus(s, event) {
        const el = event.target, card = el.closest && el.closest('[data-plan-card]'), ps = s.planState;
        laterCuts(s);
        if (!card || !ps || !el.matches('input,textarea,output') || ps.scene === card.dataset.planCard) return;
        choose(ps, card.dataset.planCard);
        render(s);
    }
    function onScroll(s, event) {
        const ps = s.planState;
        if (!ps || s.planShown !== ps || !s.planMode) return;
        scrollers(s).forEach(([name, el]) => { if (el === event.target && el.getClientRects().length) ps.scroll[name] = el.scrollTop; });
    }
    function onContextMenu(s, event) {
        const target = event.target, card = target.closest('[data-plan-card]'), ps = s.planState;
        if (!card || !ps || view(s).locked || target.closest('input,textarea,select')) return;
        event.preventDefault();
        choose(ps, card.dataset.planCard);
        draw(s);
        const box = event.clientX || event.clientY ? null : target.getBoundingClientRect();
        B().rowMenu(s, view(s), card.dataset.planCard, box ? box.left : event.clientX, box ? box.bottom : event.clientY, action => act(s, action, card.dataset.planCard));
    }
    const STEPS = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    function onKeyDown(s, event) {
        if (!s.planMode || event.defaultPrevented || s.q('[data-modal-host] .vs-modal')) return;
        const target = event.target, ps = s.planState, key = event.key;
        if (!target || typeof target.closest !== 'function' || !ps) return;
        const done = () => { event.preventDefault(); event.stopPropagation(); };
        if (key === 'Escape' && ps.drawer) { openSide(s, false); done(); return; }
        if (key === 'Enter' && (event.ctrlKey || event.metaKey) && target.matches('[data-plan-idea]')) { target.form.requestSubmit(); done(); return; }
        const step = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ? 0 : STEPS[key] || 0;
        if (step && stepFocus(s, target, step, key)) { done(); return; }
        if (s.readonly || target.closest('input,textarea,select,[contenteditable="true"]')) return;
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
        const k = key.toLowerCase();
        if (k === 'z') { if (undoPlan(s, event.shiftKey)) event.preventDefault(); }
        else if (k === 'y' && !event.shiftKey) { if (undoPlan(s, true)) event.preventDefault(); }
    }
    // Arrow keys: tabs, segments, the grip (moves the scene), the pictures and the length strip (choose a scene), the
    // play button (left and right step through the voiceover).
    function stepFocus(s, target, step, key) {
        const el = target.closest('button'), data = el && el.dataset, board = s.q('[data-plan-board]'), upright = key === 'ArrowUp' || key === 'ArrowDown';
        if (!el || !board.contains(el)) return false;
        if (data.planGrip) {
            if (!upright) return false;
            act(s, step < 0 ? 'up' : 'down', data.planGrip);
            const again = s.q(`[data-plan-grip="${CSS.escape(data.planGrip)}"]`);
            if (again) again.focus({ preventScroll: true });
            return true;
        }
        if (data.planListen) { const sound = soundOf(s, data.planListen); if (upright || !sound || !(sound.duration > 0)) return false; sound.currentTime = Math.max(0, Math.min(sound.duration, sound.currentTime + step)); return true; }
        const group = el.matches('[role="tab"]') ? '[role="tab"]' : data.planField === 'clip_audio' ? '[data-plan-field="clip_audio"]' : data.planSelect == null ? '' : el.closest('[data-plan-track]') ? '[data-plan-track] [data-plan-select]' : '[data-plan-card] [data-plan-select]';
        const list = group ? Array.from(board.querySelectorAll(group)) : [], ring = !data.planSelect, at = list.indexOf(el) + step, next = list[ring ? (at + list.length) % list.length : at];
        if (!group || next && next.disabled) return false;
        if (!next) return true;
        if (data.planSelect) select(s, next.dataset.planSelect); else next.click();
        const now = data.planSelect ? next : board.querySelector(`${group}${data.planTab ? `[data-plan-tab="${next.dataset.planTab}"]` : `[value="${next.value}"]`}`);
        if (now) now.focus({ preventScroll: true });
        return true;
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
        stopPolling(ps);
        clearTimeout(ps.saveTimer);
        ps.saveTimer = 0;
        ps.voiceQueue = [];
    }

    // The region: values that are dragged or typed (video-studio-rows.js), and a new picture when media or the project change.
    if (P.regions) P.regions.plan = { ws: 'plan', mount: s => { if (P.rows && P.rows.wire) P.rows.wire(s, s.q('[data-plan-board]')); }, render: s => draw(s) };
    const reviewing = s => !!s.planMode && !!s.planState && view(s).phase === 'review' && !s.readonly;
    (P.commands = P.commands || []).push(
        { id: 'plan-add-scene', group: 'insert', icon: 'plus', label: ['plan.addScene', 'Add scene'], keys: '', ws: 'plan', enabled: reviewing, run: s => act(s, 'add-scene'), words: 'szene storyboard einfügen' },
        { id: 'plan-voice-all', group: 'insert', icon: 'mic', label: ['plan.voiceAll', 'Read all aloud'], keys: '', ws: 'plan', enabled: s => reviewing(s) && voiceAvailable(s), run: s => voiceAll(s), words: 'vertonen sprecher stimme narration' },
        { id: 'plan-again', group: 'project', icon: 'ai', label: ['plan.replanAction', 'Plan again…'], keys: '', ws: 'plan', enabled: reviewing, run: s => act(s, 'replan'), words: 'agent storyboard neu planen idee' },
        { id: 'plan-style', group: 'view', icon: 'sliders', label: ['plan.planSettings', 'Style and sound'], keys: '', ws: 'plan', enabled: s => !!(s.planState && s.planState.data), run: s => { showTab(s, 'style', true); openSide(s, true); }, words: 'stil figuren musik stimme style' }
    );

    window.VideoStudioPlan = { install, sync, setMode, view, load, flush, startAgent, stopAgent, dispose, totalSeconds, jobsChanged };
})();
