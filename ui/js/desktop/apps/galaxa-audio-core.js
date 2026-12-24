(function () {
    'use strict';
    const GC = window.GalaxaCore = window.GalaxaCore || {};
    GC.createAudioCore = function (ctx) {
        const voices = new Set(), musicVoices = new Set(), cooldowns = new Map();
        let duckUntil = 0, duck = 1, musicFilterTarget = 18000;
        ctx.sfxPriority = 1;
        function audio() {
            if (ctx.state.disposed) return null;
            if (!ctx.actx) try { ctx.actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return null; }
            const a = ctx.actx;
            if (!ctx.masterCompressor) {
                ctx.masterCompressor = a.createDynamicsCompressor();
                Object.assign(ctx, {
                    masterBus: a.createGain(),
                    musicBus: a.createGain(),
                    sfxBus: a.createGain(),
                    reverbBus: a.createGain(),
                    reverbGain: a.createGain(),
                    musicReverbBus: a.createGain(),
                    musicReverbGain: a.createGain(),
                    sfxTone: a.createBiquadFilter(),
                    musicFilter: a.createBiquadFilter(),
                    musicMidScoop: a.createBiquadFilter()
                });
                ctx.masterCompressor.threshold.value = -10; ctx.masterCompressor.knee.value = 6;
                ctx.masterCompressor.ratio.value = 12; ctx.masterCompressor.attack.value = 0.002; ctx.masterCompressor.release.value = 0.15;
                ctx.sfxTone.type = 'highshelf'; ctx.sfxTone.frequency.value = 4500; ctx.sfxTone.gain.value = 1.5;
                ctx.musicFilter.type = 'lowpass'; ctx.musicFilter.frequency.value = 18000; ctx.musicFilter.Q.value = 0.7;
                ctx.musicMidScoop.type = 'peaking'; ctx.musicMidScoop.frequency.value = 1900; ctx.musicMidScoop.Q.value = 0.9; ctx.musicMidScoop.gain.value = -2.2;
                ctx.sfxBus.connect(ctx.sfxTone); ctx.sfxTone.connect(ctx.masterCompressor);
                ctx.musicBus.connect(ctx.musicFilter); ctx.musicFilter.connect(ctx.musicMidScoop); ctx.musicMidScoop.connect(ctx.masterCompressor);
                ctx.masterCompressor.connect(ctx.masterBus); ctx.masterBus.connect(a.destination);
                ctx.masterBus.gain.value = ctx.G.muted ? 0 : (ctx.settings.vol ?? 30) / 100 * 0.8;
                ctx.musicBus.gain.value = (ctx.settings.musicVol ?? 70) / 100;
                ctx.sfxBus.gain.value = (ctx.settings.sfxVol ?? 85) / 100;
                ctx.noiseBuffer = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
                const samples = ctx.noiseBuffer.getChannelData(0);
                for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
                try {
                    const irLen = Math.floor(a.sampleRate * 0.55);
                    const ir = a.createBuffer(2, irLen, a.sampleRate);
                    const taps = [[0.018, 0.027, 0.041], [0.022, 0.033, 0.047]];
                    for (let ch = 0; ch < 2; ch++) {
                        const d = ir.getChannelData(ch);
                        let lp = 0;
                        for (let i = 0; i < irLen; i++) {
                            const env = Math.pow(1 - i / irLen, 2.5);
                            const raw = (Math.random() * 2 - 1) * env;
                            lp = lp * 0.74 + raw * 0.26;
                            d[i] = lp * (i < 120 ? i / 120 : 1);
                        }
                        taps[ch].forEach((sec, idx) => {
                            const at = Math.floor(a.sampleRate * sec);
                            if (at < irLen) d[at] += (0.34 - idx * 0.09);
                        });
                    }
                    ctx.reverbNode = a.createConvolver();
                    ctx.reverbNode.buffer = ir;
                    ctx.reverbGain.gain.value = 0.24;
                    ctx.reverbBus.connect(ctx.reverbNode);
                    ctx.reverbNode.connect(ctx.reverbGain);
                    ctx.reverbGain.connect(ctx.sfxBus);
                    ctx.musicReverbNode = a.createConvolver();
                    ctx.musicReverbNode.buffer = ir;
                    ctx.musicReverbGain.gain.value = 0.22;
                    ctx.musicReverbBus.connect(ctx.musicReverbNode);
                    ctx.musicReverbNode.connect(ctx.musicReverbGain);
                    ctx.musicReverbGain.connect(ctx.musicBus);
                } catch (_) {
                    ctx.reverbNode = null;
                    ctx.musicReverbNode = null;
                }
                applyAudioSettings();
            }
            return a;
        }
        function applyAudioSettings() {
            if (ctx.masterBus) {
                const a = ctx.actx, now = a.currentTime, s = ctx.settings;
                ctx.masterBus.gain.setTargetAtTime(ctx.G.muted ? 0 : (s.vol ?? 30) / 100 * 0.8, now, 0.015);
                ctx.musicBus.gain.setTargetAtTime((s.musicVol ?? 70) / 100 * duck, now, 0.03);
                ctx.sfxBus.gain.setTargetAtTime((s.sfxVol ?? 85) / 100, now, 0.015);
            }
            if (ctx.GalagaMusic && ctx.GalagaMusic.el) {
                if (typeof ctx.GalagaMusic.syncVolume === 'function') ctx.GalagaMusic.syncVolume();
                else ctx.GalagaMusic.setMuted(ctx.G.muted);
            }
        }
        function release(voice) {
            voice.set.delete(voice);
            for (const node of voice.nodes) try { node.disconnect(); } catch (_) {}
        }
        function claim(nodes, source, end, music) {
            const set = music ? musicVoices : voices, priority = ctx.sfxPriority || 1;
            if (!music && set.size >= 32) {
                const victim = [...set].sort((a, b) => a.priority - b.priority || a.end - b.end)[0];
                if (victim.priority > priority) { nodes.forEach(n => n.disconnect()); return false; }
                victim.sources.forEach(n => { try { n.stop(); } catch (_) {} }); release(victim);
            } else if (music && set.size >= 40) {
                const victim = [...set].sort((a, b) => a.end - b.end)[0];
                victim.sources.forEach(n => { try { n.stop(); } catch (_) {} }); release(victim);
            }
            const voice = { nodes, sources: [source], end, priority, set };
            set.add(voice); source.onended = () => release(voice);
            ctx.audioPeakVoices = Math.max(ctx.audioPeakVoices || 0, voices.size);
            return voice;
        }
        function output(g, panX, nodes, destination, reverbSend) {
            let last = g;
            if (Number.isFinite(panX) && ctx.actx.createStereoPanner) {
                const pan = ctx.actx.createStereoPanner(); pan.pan.value = Math.max(-0.85, Math.min(0.85, panX / ctx.W * 1.7 - 0.85));
                nodes.push(pan); g.connect(pan); last = pan;
            }
            last.connect(destination);
            if (reverbSend > 0) {
                const isMusic = destination === ctx.musicBus;
                const bus = isMusic ? (ctx.musicReverbNode && ctx.musicReverbBus) : (ctx.reverbNode && ctx.reverbBus);
                if (bus) {
                    const send = ctx.actx.createGain();
                    send.gain.value = Math.min(isMusic ? 0.38 : 0.45, reverbSend);
                    nodes.push(send);
                    last.connect(send);
                    send.connect(bus);
                }
            }
        }
        function tone(type, f0, f1, dur, vol, panX, time, destination, fm, opts) {
            const a = audio(); if (!a || ctx.G.muted) return null;
            if (fm && typeof fm === 'object') { opts = fm; fm = opts.fm || 0; }
            const safeDur = Number.isFinite(dur) && dur > 0 ? dur : 0.08;
            const safeVol = Number.isFinite(vol) && vol > 0 ? vol : 0.01;
            const start = Math.max(a.currentTime, Number.isFinite(time) ? time : (ctx.sfxTime ?? a.currentTime));
            const useAdsr = !!(opts && (Number.isFinite(opts.sustain) || Number.isFinite(opts.decay) || Number.isFinite(opts.release)));
            const release = useAdsr && Number.isFinite(opts.release) ? Math.max(0.01, opts.release) : 0.025;
            const end = start + safeDur + (useAdsr ? Math.max(0.015, release) : 0.025);
            const pitchDur = Number.isFinite(opts?.pitchDur) && opts.pitchDur > 0
                ? Math.max(0.008, Math.min(safeDur, opts.pitchDur))
                : Math.max(0.008, safeDur);
            const o = a.createOscillator(), g = a.createGain(), filter = a.createBiquadFilter(), nodes = [o, g, filter];
            o.type = type || 'sine';
            const p0 = Math.max(20, Number.isFinite(f0) ? f0 : 220);
            const p1 = Math.max(20, Number.isFinite(f1) ? f1 : p0);
            o.frequency.setValueAtTime(p0, start);
            o.frequency.exponentialRampToValueAtTime(p1, start + pitchDur);
            if (opts && Number.isFinite(opts.detune) && opts.detune !== 0) o.detune.setValueAtTime(opts.detune, start);
            filter.type = (opts && opts.filterType) || 'lowpass';
            const defCut0 = Math.min(14000, Math.max(p0 * 6, 2200));
            const defCut1 = Math.min(12000, Math.max(Math.min(p0, p1) * 3.8, 1200));
            const c0 = Math.max(80, Number.isFinite(opts?.cut0) ? opts.cut0 : defCut0);
            const c1 = Math.max(80, Number.isFinite(opts?.cut1) ? opts.cut1 : defCut1);
            filter.frequency.setValueAtTime(c0, start);
            filter.frequency.exponentialRampToValueAtTime(c1, start + Math.max(0.01, safeDur));
            filter.Q.value = Number.isFinite(opts?.q) ? opts.q : 1.2;
            const attack = Number.isFinite(opts?.attack) ? Math.max(0.001, opts.attack) : 0.003;
            const peak = Math.max(0.0002, Math.min(0.4, safeVol) * 0.42);
            g.gain.setValueAtTime(0.0001, start);
            g.gain.linearRampToValueAtTime(peak, start + attack);
            if (useAdsr) {
                const susLevel = Number.isFinite(opts.sustain) ? Math.max(0.0002, Math.min(1, opts.sustain) * peak) : Math.max(0.0002, peak * 0.65);
                const decay = Number.isFinite(opts.decay) ? Math.max(0.005, opts.decay) : Math.min(0.08, safeDur * 0.3);
                const attackEnd = start + attack;
                const decayEnd = Math.min(start + safeDur, attackEnd + decay);
                if (decayEnd > attackEnd) g.gain.exponentialRampToValueAtTime(susLevel, decayEnd);
                const holdEnd = Math.max(decayEnd, start + safeDur);
                if (holdEnd > decayEnd) g.gain.setValueAtTime(susLevel, holdEnd);
                g.gain.exponentialRampToValueAtTime(0.0001, end);
            } else {
                g.gain.exponentialRampToValueAtTime(0.0001, end);
            }
            o.connect(filter).connect(g); output(g, panX, nodes, destination || ctx.sfxBus, Number.isFinite(opts?.reverb) ? opts.reverb : 0);
            const voice = claim(nodes, o, end, destination === ctx.musicBus); if (!voice) return null;
            const fmRatio = Number.isFinite(fm) && fm > 0 ? fm : 0;
            if (fmRatio > 0) {
                const mod = a.createOscillator(), depth = a.createGain();
                mod.type = opts?.fmType || 'sine';
                mod.frequency.setValueAtTime(Math.max(20, p0 * fmRatio), start);
                mod.frequency.exponentialRampToValueAtTime(Math.max(20, p1 * fmRatio), start + Math.max(0.01, pitchDur));
                const fmDepth = Number.isFinite(opts?.fmDepth) ? opts.fmDepth : 1.8;
                depth.gain.setValueAtTime(Math.max(1, p0 * fmDepth), start);
                depth.gain.exponentialRampToValueAtTime(Math.max(1, p1 * 0.15), end);
                mod.connect(depth).connect(o.frequency); nodes.push(mod, depth); voice.sources.push(mod); mod.start(start); mod.stop(end);
            }
            const vibDepth = Number.isFinite(opts?.vibDepth) && opts.vibDepth > 0 ? opts.vibDepth : 0;
            if (vibDepth > 0) {
                const lfo = a.createOscillator(), lfoGain = a.createGain();
                lfo.type = 'sine';
                lfo.frequency.setValueAtTime(Number.isFinite(opts.vibRate) && opts.vibRate > 0 ? opts.vibRate : 5.5, start);
                lfoGain.gain.setValueAtTime(vibDepth, start);
                lfo.connect(lfoGain).connect(o.frequency);
                nodes.push(lfo, lfoGain); voice.sources.push(lfo); lfo.start(start); lfo.stop(end);
            }
            o.start(start); o.stop(end); return o;
        }
        function schedNoise(time, dur, vol, freq, dest, panX, opts) {
            const a = audio(); if (!a || ctx.G.muted) return null;
            const safeDur = Number.isFinite(dur) && dur > 0 ? dur : 0.05;
            const safeVol = Number.isFinite(vol) && vol > 0 ? vol : 0.01;
            const start = Math.max(a.currentTime, Number.isFinite(time) ? time : (ctx.sfxTime ?? a.currentTime));
            const end = start + safeDur + 0.008;
            const source = a.createBufferSource(), filter = a.createBiquadFilter(), gain = a.createGain(), nodes = [source, filter, gain];
            source.buffer = ctx.noiseBuffer; source.loop = true;
            const baseFreq = Number.isFinite(freq) && freq > 0 ? freq : 1500;
            filter.type = opts?.filterType || (baseFreq > 5000 ? 'highpass' : 'lowpass');
            filter.Q.value = Number.isFinite(opts?.q) ? opts.q : 1.15;
            const nc0 = Math.min(16000, Math.max(60, Number.isFinite(opts?.cut0) ? opts.cut0 : (baseFreq <= 5000 ? baseFreq * 1.55 : baseFreq)));
            const nc1 = Math.max(60, Number.isFinite(opts?.cut1) ? opts.cut1 : (baseFreq <= 5000 ? baseFreq * 0.42 : baseFreq * 0.85));
            filter.frequency.setValueAtTime(nc0, start);
            filter.frequency.exponentialRampToValueAtTime(nc1, start + Math.max(0.01, safeDur));
            const attack = Number.isFinite(opts?.attack) ? Math.max(0.001, opts.attack) : 0.002;
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.linearRampToValueAtTime(Math.max(0.0002, Math.min(0.5, safeVol) * 0.35), start + attack);
            gain.gain.exponentialRampToValueAtTime(0.0001, end);
            source.connect(filter).connect(gain); output(gain, panX, nodes, dest || ctx.sfxBus, Number.isFinite(opts?.reverb) ? opts.reverb : 0);
            if (!claim(nodes, source, end, dest === ctx.musicBus)) return null;
            source.start(start); source.stop(end); return source;
        }
        function setMusicFilter(cutoffHz, timeConst) {
            if (!ctx.musicFilter || !ctx.actx) return;
            const target = Math.max(300, Math.min(18000, Number.isFinite(cutoffHz) ? cutoffHz : 18000));
            if (Math.abs(target - musicFilterTarget) < 10) return;
            musicFilterTarget = target;
            ctx.musicFilter.frequency.setTargetAtTime(target, ctx.actx.currentTime, Number.isFinite(timeConst) && timeConst > 0 ? timeConst : 0.08);
        }
        function sfxCooldown(key, minSec) {
            const a = audio(); if (!a) return false;
            const now = a.currentTime;
            if (cooldowns.has(key)) {
                const prev = cooldowns.get(key);
                if (now >= prev && now - prev < minSec) return true;
            } else if (cooldowns.size >= 64) {
                cooldowns.delete(cooldowns.keys().next().value);
            }
            cooldowns.set(key, now);
            return false;
        }
        function stopVoices(set) { for (const voice of [...set]) { voice.sources.forEach(n => { try { n.stop(); } catch (_) {} }); release(voice); } }
        ctx.audio = audio; ctx.applyAudioSettings = applyAudioSettings; ctx.synthTone = tone; ctx.schedNoise = schedNoise;
        ctx.setMusicFilter = setMusicFilter; ctx.sfxCooldown = sfxCooldown;
        ctx.beep = (type, f0, f1, dur, vol, pan, opts) => tone(type, f0, f1, dur, vol, pan, undefined, undefined, 0, opts);
        ctx.beepFx = (type, f0, f1, dur, vol, pan, opts) => tone(type, f0, f1, dur, vol, pan, undefined, undefined, opts?.fm || 0, opts);
        ctx.noise = (dur, vol, freq, pan, opts) => schedNoise(undefined, dur, vol, freq, undefined, pan, opts);
        ctx.fm = (f0, f1, dur, vol, pan, ratio, opts) => tone('sine', f0, f1, dur, vol, pan, undefined, undefined, ratio || 2, opts);
        // Schedule envelopes immediately on the audio clock; no delayed JS callbacks.
        ctx.scheduleSfx = (fn, delay) => {
            const a = audio(); if (!a || ctx.G.muted) return;
            const previous = ctx.sfxTime; ctx.sfxTime = (previous ?? a.currentTime) + delay / 1000;
            try { fn(); } finally { ctx.sfxTime = previous; }
        };
        ctx.resumeAudio = () => { const a = audio(); if (a && a.state === 'suspended') a.resume().catch(() => {}); };
        ctx.stopMusicVoices = () => stopVoices(musicVoices);
        ctx.disposeAudio = () => {
            stopVoices(voices); stopVoices(musicVoices);
            if (ctx.MusicEngine) ctx.MusicEngine.stop();
            cooldowns.clear(); musicFilterTarget = 18000;
            for (const key of ['musicReverbBus', 'musicReverbNode', 'musicReverbGain', 'musicFilter', 'musicMidScoop', 'sfxTone', 'reverbBus', 'reverbNode', 'reverbGain']) {
                if (ctx[key]) try { ctx[key].disconnect(); } catch (_) {}
            }
        };
        ctx.audioStats = () => ({ effects: voices.size, music: musicVoices.size, peak: ctx.audioPeakVoices || 0 });
        ctx.pv = () => 0.97 + Math.random() * 0.06; ctx.vv = () => 0.95 + Math.random() * 0.1;
        ctx.duckMusic = (amount, ms) => { duck = Math.max(0.2, 1 - amount); duckUntil = ms; applyAudioSettings(); };
        ctx.updateDuck = ms => { if (duckUntil > 0 && (duckUntil -= ms) <= 0) { duck = 1; applyAudioSettings(); } };
    };
})();
