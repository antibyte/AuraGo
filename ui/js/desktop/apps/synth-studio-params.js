(function () {
    'use strict';
    // Every continuous control: preview while it moves, one undo step when it is let go, Escape cancels.
    // Hooks: data-param, data-quick-param, data-mix-param, data-mix-volume, data-fx-param, data-master-param,
    // data-console-master, data-track-volume.
    function create(env) {
        const { root, signal, audio, project, track, mutate, blocked, refresh } = env;
        let parameterGesture = null;

        function controlTarget(el) {
            if (el.dataset.masterParam) return { master: true, key: el.dataset.masterParam, value: Number(el.value) };
            if (el.dataset.consoleMaster) return { master: true, key: el.dataset.consoleMaster, value: Number(el.value) };
            if (el.dataset.param) return { id: track()?.id, key: el.dataset.param, value: Number(el.value) };
            if (el.dataset.quickParam) return { id: track()?.id, key: el.dataset.quickParam, value: Number(el.value) };
            if (el.dataset.mixParam) { const parts = el.dataset.mixParam.split(':'); return { id: parts[0], key: parts[1], value: Number(el.value) }; }
            // The mixer's faders travel on its meter scale, not linearly.
            if (el.dataset.mixVolume) return { id: el.dataset.mixVolume, key: 'volume', value: window.SynthStudioMixer.faderGain(el.value) };
            if (el.dataset.fxParam) { const parts = el.dataset.fxParam.split(':'); return { id: track()?.id, fxIndex: Number(parts[0]), fxKey: parts[1], value: Number(el.value) }; }
            if (el.dataset.trackVolume) return { id: el.dataset.trackVolume, key: 'volume', value: Number(el.value) };
            return null;
        }
        function setParameter(p, c) {
            if (c.master) { p.master = { ...(p.master || {}), [c.key]: c.value }; return; }
            const t = p.tracks.find(t => t.id === c.id); if (!t) return;
            if (c.fxIndex !== undefined) { const ins = t.fx?.inserts?.[c.fxIndex]; if (ins) ins[c.fxKey] = c.value; return; }
            if (['pan', 'volume'].includes(c.key)) t[c.key] = c.value; else t.params[c.key] = c.value;
        }
        // Controls with data-ss-format show their value with its unit (SynthStudioCurves.format).
        const shownValue = (el, value) => el.dataset.ssFormat ? window.SynthStudioCurves.format(el.dataset.ssFormat, value) : Number(value).toFixed(2);
        function preview(el) {
            const c = controlTarget(el); if (!c || (!c.master && !c.id)) return;
            if (!c.master && env.stage()?.preview(c)) { const out = el.parentElement.querySelector('output'); if (out) out.textContent = shownValue(el, c.value); return; }
            if (c.master) env.previewMaster(c.key);
            if (blocked()) return;
            const p = { ...project(), master: { ...(project().master || {}) }, tracks: project().tracks.map(t => ({ ...t, params: { ...t.params }, fx: t.fx ? { ...t.fx, inserts: t.fx.inserts.map(ins => ({ ...ins })) } : undefined })) };
            setParameter(p, c);
            audio.updateTracks(p);
            if (el.dataset.consoleMaster) { env.showMaster(c.value); return; }
            const out = el.parentElement.querySelector('output');
            if (out) out.textContent = c.master ? env.readout(c.key, c.value) : shownValue(el, c.value);
        }
        function finishGesture(cancel = false) {
            const g = parameterGesture; if (!g) return;
            parameterGesture = null;
            if (g.staged) { env.stage().end(cancel); refresh(); return; }
            if (cancel || blocked()) { audio.updateTracks(project()); refresh(); return; }
            const c = controlTarget(g.element);
            if (c) mutate(p => setParameter(p, { ...c, id: g.id }), 'mix');
        }

        root.addEventListener('pointerdown', e => {
            const c = controlTarget(e.target);
            if (c && (c.master || c.id) && (!blocked() || (!c.master && env.stage()?.active() && ['tone', 'reverb'].includes(c.key)))) {
                parameterGesture = { element: e.target, id: c.id, staged: c.master ? null : env.stage()?.begin({ ...c, external: true }) };
            }
        }, { signal });
        root.addEventListener('keydown', e => {
            if (e.key === 'Escape' && parameterGesture) { e.preventDefault(); finishGesture(true); return; }
            const c = controlTarget(e.target);
            if (c && (c.master || c.id) && (!blocked() || (!c.master && env.stage()?.active() && ['tone', 'reverb'].includes(c.key))) && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
                parameterGesture ||= { element: e.target, id: c.id, staged: c.master ? null : env.stage()?.begin({ ...c, external: true }) };
            }
        }, { signal });
        window.addEventListener('pointerup', () => finishGesture(), { signal });
        window.addEventListener('keyup', e => { if (parameterGesture && e.target === parameterGesture.element) finishGesture(); }, { signal });
        window.addEventListener('pointercancel', () => finishGesture(true), { signal });
        root.addEventListener('input', e => preview(e.target), { signal });
        root.addEventListener('change', e => {
            const parameter = controlTarget(e.target);
            if (parameter && (parameter.master || parameter.id) && !parameterGesture) mutate(p => setParameter(p, parameter), 'mix');
        }, { signal });

        return { controlTarget, setParameter };
    }

    window.SynthStudioParams = { create };
})();
