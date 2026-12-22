(function () {
    'use strict';
    // The FX rack of the Sound view: the four insert slots in signal order, and the chain presets.
    const FX_LABELS = { chorus: 'chorus', phaser: 'phaser', delay: 'delay', reverb: 'reverb', gate: 'gate', tremolo: 'fx_tremolo', flanger: 'fx_flanger', rotary: 'fx_rotary', bitcrush: 'fx_bitcrush', softclip: 'fx_softclip', eq3: 'fx_eq3', width: 'fx_width', cabinet: 'fx_cabinet', tape: 'fx_tape', autopan: 'fx_autopan', ringmod: 'fx_ringmod', shimmer: 'fx_shimmer', pingpong: 'fx_pingpong', wavefold: 'fx_wavefold', formant: 'fx_formant', resonator: 'fx_resonator', autofilter: 'fx_autofilter' };
    const FX_PARAM_LABELS = { mix: 'fx_mix', rate: 'fx_rate', depth: 'fx_depth', feedback: 'fx_feedback', amount: 'fx_amount', freq: 'fx_freq', low: 'fx_low', mid: 'fx_mid', high: 'fx_high', bits: 'fx_bits', time: 'fx_time', size: 'fx_size', decay: 'fx_decay', model: 'fx_model', tone: 'tone', drive: 'drive', resonance: 'resonance', shimmer: 'fx_shimmer_amt', spread: 'fx_spread', symmetry: 'fx_symmetry', vowel: 'fx_vowel' };
    const FORMATS = { rate: 'rate', freq: 'hz', low: 'db', mid: 'db', high: 'db', bits: 'bits', time: 'sec', model: 'model', vowel: 'vowel' };
    const FX_CHAIN_PRESETS = {
        ethereal: [['chorus', { mix: 0.32, rate: 0.55, depth: 0.4 }], ['shimmer', { mix: 0.48, size: 0.82, decay: 0.8, shimmer: 0.68, tone: 0.7 }], ['pingpong', { mix: 0.28, time: 0.34, feedback: 0.44, spread: 0.9, tone: 0.55 }]],
        cyber_acid: [['wavefold', { mix: 0.62, drive: 0.58, symmetry: 0.68, tone: 0.6 }], ['autofilter', { mix: 0.8, rate: 2.4, depth: 0.72, freq: 760, resonance: 0.68 }], ['delay', { mix: 0.26, time: 0.24, feedback: 0.38, tone: 0.48 }]],
        talking: [['formant', { mix: 0.82, vowel: 0.3, resonance: 0.68, rate: 0.85, depth: 0.48 }], ['chorus', { mix: 0.34, rate: 0.6, depth: 0.42 }], ['pingpong', { mix: 0.28, time: 0.3, feedback: 0.4, spread: 0.85, tone: 0.6 }]],
        lofi: [['tape', { mix: 0.55, rate: 0.7, depth: 0.52, drive: 0.32, tone: 0.38 }], ['bitcrush', { mix: 0.32, bits: 8, tone: 0.42 }], ['reverb', { mix: 0.28, size: 0.45, decay: 0.55, tone: 0.45 }]],
        metallic: [['resonator', { mix: 0.55, freq: 260, feedback: 0.78, tone: 0.62 }], ['flanger', { mix: 0.38, rate: 0.28, depth: 0.5, feedback: 0.45, tone: 0.55 }], ['shimmer', { mix: 0.36, size: 0.65, decay: 0.7, shimmer: 0.52, tone: 0.68 }]],
        dub: [['autofilter', { mix: 0.65, rate: 0.45, depth: 0.58, freq: 680, resonance: 0.55 }], ['pingpong', { mix: 0.48, time: 0.375, feedback: 0.62, spread: 0.95, tone: 0.42 }], ['reverb', { mix: 0.32, size: 0.72, decay: 0.7, tone: 0.48 }]]
    };

    // The effects by what they do, for the menu of an empty slot.
    const FAMILIES = [
        ['space', ['delay', 'pingpong', 'reverb', 'shimmer']],
        ['mod', ['chorus', 'flanger', 'phaser', 'tremolo', 'autopan', 'rotary', 'ringmod']],
        ['drive', ['softclip', 'tape', 'wavefold', 'bitcrush', 'cabinet']],
        ['tone', ['eq3', 'autofilter', 'formant', 'resonator', 'gate', 'width']]
    ];
    // The effects an empty slot can take; shared by the Sound view and the mixer.
    function menu(app, button, pick) {
        const { tr, esc } = app, types = app.model.FX_TYPES.map(type => type.id);
        const group = ([family, ids]) => '<div role="group" aria-label="' + esc(tr('fx_family_' + family)) + '"><span class="ss-menu-title" aria-hidden="true">' + esc(tr('fx_family_' + family)) + '</span>' +
            ids.filter(id => types.includes(id)).map(id => '<button type="button" role="menuitem" data-mix-fx="' + id + '">' + esc(tr(FX_LABELS[id])) + '</button>').join('') + '</div>';
        window.SynthStudioShell.popup(button, FAMILIES.map(group).join(''), { label: tr('fx_add'), className: 'ss-fx-menu', signal: app.signal, pick: item => pick(item.dataset.mixFx) });
    }

    function create(app) {
        const { tr, esc, icon, model: M } = app;
        // The wet share of a slot that was switched off, so the switch brings it back.
        const parked = new Map();
        const format = key => FORMATS[key] || 'pct';
        const nameOf = id => tr(FX_LABELS[id] || id);
        const inserts = () => { const t = app.track(); return Array.isArray(t?.fx?.inserts) ? t.fx.inserts : []; };
        const change = fn => app.mutate(p => { const t = p.tracks.find(t => t.id === app.track()?.id); if (t) fn(t); }, 'mix');
        const slotKey = (index, ins) => app.track().id + ':' + index + ':' + ins.type;

        const fx = {
            add: (type = 'chorus') => change(t => { if (!t.fx) t.fx = { inserts: [] }; if (t.fx.inserts.length >= M.MAX_INSERTS) return; t.fx.inserts.push(M.insertSpec(type, type === 'chorus' ? { mix: 0.3 } : {})); }),
            move: (index, to) => change(t => { const list = t.fx?.inserts; if (!list || index < 0 || to < 0 || index >= list.length || to >= list.length) return; const [item] = list.splice(index, 1); list.splice(to, 0, item); }),
            remove: index => change(t => t.fx?.inserts?.splice(index, 1)),
            setType: (index, type) => change(t => { if (t.fx?.inserts?.[index]) t.fx.inserts[index] = M.insertSpec(type, {}); }),
            applyChain: id => {
                if (id === 'clear') change(t => { t.fx = { inserts: [] }; });
                else if (FX_CHAIN_PRESETS[id]) change(t => { t.fx = { inserts: FX_CHAIN_PRESETS[id].slice(0, M.MAX_INSERTS).map(([type, values]) => M.insertSpec(type, values)) }; });
            },
            // Off is a wet share of zero (a true bypass in the engine); the project format has no extra switch.
            power(index) {
                const ins = inserts()[index];
                if (!ins) return;
                const key = slotKey(index, ins), on = ins.mix > 0;
                if (on) parked.set(key, ins.mix);
                const mix = on ? 0 : parked.get(key) || M.insertSpec(ins.type, {}).mix || 0.3;
                change(t => { if (t.fx?.inserts?.[index]) t.fx.inserts[index].mix = mix; });
            }
        };

        const options = selected => M.FX_TYPES.map(x => '<option value="' + x.id + '"' + (x.id === selected ? ' selected' : '') + '>' + esc(nameOf(x.id)) + '</option>').join('');
        const key = (classes, hook, label, symbol, disabled) => '<button type="button" class="ss-key is-icon is-mini ' + classes + '" ' + hook + ' aria-label="' + esc(label) + '" title="' + esc(label) + '"' + (disabled ? ' disabled' : '') + '>' + icon(symbol, 14) + '</button>';

        function slot(ins, index, count) {
            const def = M.FX_TYPES.find(x => x.id === ins.type);
            if (!def) return '';
            const name = nameOf(ins.type), on = ins.mix > 0;
            const knobs = def.params.map(p => {
                const label = tr(FX_PARAM_LABELS[p.key] || p.key), text = window.SynthStudioCurves.format(format(p.key), ins[p.key]);
                return '<label class="ss-k"><span class="ss-eng">' + esc(label) + '</span><input data-fx-param="' + index + ':' + p.key + '" data-ss-kind="knob" data-ss-size="s" data-ss-format="' + format(p.key) + '" data-ss-default="' + p.def + '" type="range" min="' + p.min + '" max="' + p.max + '" step="' + p.step + '" value="' + ins[p.key] + '" aria-label="' + esc(name + ' ' + label) + '"><output class="ss-val">' + esc(text) + '</output></label>';
            }).join('');
            return '<section class="ss-plate ss-fx-slot' + (on ? '' : ' is-off') + '" style="--ss-params:' + def.params.length + '" data-fx-slot="' + index + '" data-fx="' + esc(ins.type) + '" aria-label="' + esc(tr('snd_slot') + ' ' + (index + 1) + ': ' + name) + '"><header>' +
                '<button type="button" class="ss-fx-power" data-fx-power="' + index + '" aria-pressed="' + on + '" aria-label="' + esc(tr('snd_fx_on') + ': ' + name) + '" title="' + esc(tr('snd_fx_on')) + '"><i class="ss-led" aria-hidden="true"></i><span>' + (index + 1) + '</span></button>' +
                '<select class="ss-field ss-fx-type" data-fx-type="' + index + '" aria-label="' + esc(tr('snd_slot') + ' ' + (index + 1)) + '">' + options(ins.type) + '</select>' +
                key('', 'data-fx-move="' + index + ':-1"', tr('snd_fx_earlier'), 'left', index === 0) +
                key('', 'data-fx-move="' + index + ':1"', tr('snd_fx_later'), 'right', index === count - 1) +
                key('', 'data-fx-remove="' + index + '"', tr('fx_remove'), 'close') +
                '</header><div class="ss-fx-params">' + knobs + '</div></section>';
        }

        function markup() {
            const list = inserts(), free = Math.max(0, M.MAX_INSERTS - list.length);
            const presets = Object.keys(FX_CHAIN_PRESETS).map(id => '<option value="' + id + '">' + esc(tr('fx_preset_' + id)) + '</option>').join('') + (list.length ? '<option value="clear">' + esc(tr('fx_preset_clear')) + '</option>' : '');
            const head = '<div class="ss-rack-head"><h3 class="ss-eng">' + esc(tr('fx_chain')) + '</h3><span class="ss-val">' + list.length + ' / ' + M.MAX_INSERTS + '</span>' +
                '<select data-fx-preset class="ss-field" aria-label="' + esc(tr('fx_presets')) + '"><option value="">' + esc(tr('snd_chains')) + '</option>' + presets + '</select></div>';
            const empty = Array.from({ length: free }, (_, i) => {
                const number = list.length + i + 1;
                return '<button type="button" data-fx-add class="ss-fx-free">' + icon('plus', 18) + '<span>' + esc(tr('fx_add')) + '</span><small>' + esc(tr('snd_slot') + ' ' + number) + '</small></button>';
            });
            const arrow = '<i class="ss-rack-flow" aria-hidden="true">' + icon('chevron-right', 12) + '</i>';
            const slots = list.map((ins, i) => slot(ins, i, list.length)).concat(empty);
            return head + '<div class="ss-fx-rack">' + slots.join(arrow) + '</div>';
        }

        function handle(target) {
            const data = target.dataset;
            // data-fx-add is a valueless marker; test with hasAttribute, never truthy dataset.
            if (target.hasAttribute('data-fx-add')) {
                const host = target.closest('[data-snd-rack]');
                menu(app, target, type => {
                    fx.add(type);
                    const slots = host.querySelectorAll('[data-fx-slot]');
                    slots[slots.length - 1]?.querySelector('[data-fx-type]').focus({ preventScroll: true });
                });
            }
            else if (data.fxPower) fx.power(Number(data.fxPower));
            else if (data.fxMove) { const [at, step] = data.fxMove.split(':').map(Number); fx.move(at, at + step); }
            else if (data.fxRemove) fx.remove(Number(data.fxRemove));
            else return false;
            return true;
        }
        function changed(el) {
            if (el.hasAttribute('data-fx-type')) fx.setType(Number(el.dataset.fxType), el.value);
            else if (el.hasAttribute('data-fx-preset')) { const id = el.value; el.value = ''; fx.applyChain(id); }
            else return false;
            return true;
        }

        return { fx, markup, handle, change: changed };
    }

    window.SynthStudioSoundRack = { create, menu };
})();
