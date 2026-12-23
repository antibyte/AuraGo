/* StarTrader comm overlay: portrait or event picture, typewriter text and numbered choices for hails and port talks. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    // Where Tab or Shift+Tab goes in a modal dialog: the opposite end at an end (or from outside), else the browser's own step (null).
    function tabTarget(list, active, back, inside) {
        if (!list || !list.length) return null;
        if (back && (active === list[0] || !inside)) return list[list.length - 1];
        if (!back && (active === list[list.length - 1] || !inside)) return list[0];
        return null;
    }

    const CPS = 40;
    const MAX_CHOICES = 6;
    const LOCK_MS = 250;
    const FLAP_MS = 160;
    const TYPE_SFX_CHARS = 3;
    const TYPE_SFX_GAP_MS = 1000 / 12;
    const PIC_W = 300;
    const PIC_H = 340;

    // ---- pure helpers ----------------------------------------------------------------------------------

    function revealCount(len, ms, cps) {
        const n = Math.floor((Number(ms) || 0) * (Number(cps) || 0) / 1000);
        return Math.max(0, Math.min(len | 0, n));
    }

    // Face-to-face port talks end a conversation; a hail over the radio ends a transmission.
    function endKey(convo) {
        return convo && convo.kind === 'port' ? 'startrader.comm.end_port' : 'startrader.comm.end';
    }

    function choiceForKey(choices, key) {
        const list = Array.isArray(choices) ? choices.slice(0, MAX_CHOICES) : [];
        if (typeof key === 'string' && /^[1-6]$/.test(key)) {
            const c = list[Number(key) - 1];
            return c && c.enabled ? c : null;
        }
        if (key === 'Escape') {
            for (let i = 0; i < list.length; i++) {
                if (list[i].enabled && list[i].cancel) return list[i];
            }
        }
        return null;
    }

    function nowMs() {
        return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now();
    }

    function eventId(convo) {
        const art = typeof convo.art === 'string' ? convo.art : '';
        if (art.indexOf('event-') === 0) return art;
        if (convo.npc) return null;
        if (art && art.indexOf('char-') !== 0) return 'event-' + art;
        return convo.scene ? 'event-' + convo.scene : null;
    }

    // ---- screen ------------------------------------------------------------------------------------------

    function create(ctx) {
        const el = ctx.el;
        const kit = ctx.kit;
        const t = ctx.t;
        const fill = ctx.fill;
        const ac = new AbortController();
        const sig = ac.signal;
        if (ctx.signal) {
            if (ctx.signal.aborted) ac.abort();
            else ctx.signal.addEventListener('abort', function () { ac.abort(); }, { once: true, signal: sig });
        }

        const st = {
            shown: false, convo: null, sim: null, full: '', start: 0, typing: false, raf: 0,
            lockUntil: 0, lastType: 0, typeChars: 0, revealed: 0, mood: 0, flapAt: 0, choices: []
        };

        const titleEl = el('h2', { className: 'stt-comm__title' });
        const subEl = el('span', { className: 'stt-comm__sub' });
        const crestEl = el('span', { className: 'stt-comm__crest' });
        const picCanvas = ST.screensG.canvas(ctx, PIC_W, PIC_H, 'stt-comm__canvas');
        const picNote = el('span', { className: 'stt-comm__nosignal', text: t('startrader.comm.no_signal') });
        const picBox = el('div', { className: 'stt-comm__pic' }, [
            el('div', { className: 'stt-comm__scan', attrs: { 'aria-hidden': 'true' } }),
            picCanvas.el,
            picNote
        ]);
        const shownEl = el('span', { className: 'stt-comm__shown' });
        const restEl = el('span', { className: 'stt-comm__rest', attrs: { 'aria-hidden': 'true' } });
        const textEl = el('p', { className: 'stt-comm__text', attrs: { 'aria-live': 'polite' }, on: { click: function () { reveal(); } }, signal: sig }, [shownEl, restEl]);
        const hintEl = el('span', { className: 'stt-comm__skip', text: t('startrader.comm.skip_hint') });
        const choicesEl = el('div', { className: 'stt-comm__choices', attrs: { role: 'group', 'aria-label': t('startrader.comm.replies') } });
        const youEl = el('span', { className: 'stt-comm__you' });
        const endBtn = kit.button({
            labelKey: 'startrader.comm.end', kind: 'ghost', size: 'sm',
            onClick: function () { finish(); }
        });
        const frame = el('div', { className: 'stt-comm__window' }, [
            el('header', { className: 'stt-comm__head' }, [
                el('div', { className: 'stt-comm__who' }, [subEl, titleEl]),
                crestEl
            ]),
            el('div', { className: 'stt-comm__body' }, [
                picBox,
                el('div', { className: 'stt-comm__talk' }, [
                    el('div', { className: 'stt-bubble stt-comm__bubble' }, [textEl, hintEl]),
                    choicesEl
                ])
            ]),
            el('footer', { className: 'stt-comm__foot' }, [youEl, endBtn])
        ]);
        const rootEl = el('section', {
            className: 'stt-screen stt-g stt-comm', attrs: { role: 'dialog', 'aria-modal': 'true' }
        }, [el('div', { className: 'stt-comm__scrim', attrs: { 'aria-hidden': 'true' } }), frame]);

        const CREST = 44;
        const crestCanvas = ST.screensG.canvas(ctx, CREST, CREST, 'stt-emblem');
        let crestFaction = null;
        function paintCrest() {
            if (!crestCanvas.c2d) return;
            crestCanvas.c2d.clearRect(0, 0, CREST, CREST);
            if (crestFaction) ST.screensG.drawEmblem(crestCanvas.c2d, crestFaction, 0, 0, CREST);
        }
        ST.screensG.observe(picCanvas.el, function () {
            picCanvas.resize(PIC_W, PIC_H);
            if (st.shown) paintPic();
        }, sig);
        ST.screensG.observe(crestCanvas.el, function () {
            crestCanvas.resize(CREST, CREST);
            paintCrest();
        }, sig);

        const unsubArt = ctx.art && ctx.art.onChange ? ctx.art.onChange(function () {
            if (st.shown) {
                paintPic();
                paintCrest();
            }
        }) : null;

        function clear(node) {
            while (node.firstChild) node.removeChild(node.firstChild);
        }

        function reduced() {
            if (ctx.reduced && ctx.reduced()) return true;
            return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
        }

        // ---- picture ----------------------------------------------------------------------------------

        function paintPic() {
            const c = st.convo;
            const g = picCanvas.c2d;
            g.clearRect(0, 0, PIC_W, PIC_H);
            if (!c) return;
            const ev = eventId(c);
            let drawn = false;
            if (c.npc && !ev) {
                drawn = ctx.portraits ? ctx.portraits.draw(g, c.npc.char, st.mood, PIC_W / 2, PIC_H, PIC_H * 0.96) : false;
                picBox.dataset.kind = 'portrait';
            } else if (ev) {
                drawn = ctx.art ? ctx.art.draw(g, ev, 0, 0, 0, PIC_W, PIC_H, { fit: 'cover' }) : false;
                picBox.dataset.kind = 'event';
            } else {
                picBox.dataset.kind = 'none';
            }
            picNote.hidden = !!drawn || !!(c.npc && !ev);
        }

        // ---- text and choices -------------------------------------------------------------------------

        function setShown(n) {
            st.revealed = n;
            shownEl.textContent = st.full.slice(0, n);
            restEl.textContent = st.full.slice(n);
        }

        function stopLoop() {
            if (st.raf) {
                root.cancelAnimationFrame(st.raf);
                st.raf = 0;
            }
        }

        function typeSound(prev, next, now) {
            for (let i = prev; i < next; i++) {
                if (st.full.charAt(i) !== ' ' && st.full.charAt(i) !== '\n') st.typeChars++;
            }
            if (st.typeChars >= TYPE_SFX_CHARS && now - st.lastType >= TYPE_SFX_GAP_MS) {
                st.typeChars = 0;
                st.lastType = now;
                if (ctx.sfx) ctx.sfx.play('hover');
            }
        }

        function tick() {
            st.raf = 0;
            if (!st.shown || !st.typing) return;
            if (ctx.isActive && !ctx.isActive()) {
                st.raf = root.requestAnimationFrame(tick);
                return;
            }
            const now = nowMs();
            const n = revealCount(st.full.length, now - st.start, CPS);
            if (n !== st.revealed) {
                typeSound(st.revealed, n, now);
                setShown(n);
            }
            if (n >= st.full.length) {
                completeText();
                return;
            }
            const mood = Math.floor((now - st.start) / FLAP_MS) % 2 === 0 ? 0 : 1;
            if (mood !== st.mood) {
                st.mood = mood;
                paintPic();
            }
            st.raf = root.requestAnimationFrame(tick);
        }

        function completeText() {
            stopLoop();
            st.typing = false;
            setShown(st.full.length);
            st.mood = st.convo ? (st.convo.mood | 0) : 0;
            paintPic();
            hintEl.hidden = true;
            textEl.classList.remove('stt-is-typing');
            showChoices();
        }

        function reveal() {
            if (st.typing) completeText();
        }

        function showChoices() {
            clear(choicesEl);
            const c = st.convo;
            const list = c && Array.isArray(c.choices) ? c.choices.slice(0, MAX_CHOICES) : [];
            st.choices = list;
            let firstEnabled = null;
            list.forEach(function (choice, i) {
                const parts = [
                    el('span', { className: 'stt-choice__key', text: String(i + 1) }),
                    el('span', { className: 'stt-choice__text' }, [
                        el('span', { className: 'stt-choice__label', text: ctx.text(choice.text) }),
                        choice.hint ? el('span', { className: 'stt-choice__hint', text: ctx.text(choice.hint) })
                            : (!choice.enabled ? el('span', { className: 'stt-choice__hint', text: t('startrader.comm.locked') }) : null)
                    ])
                ];
                const b = el('button', {
                    className: ['stt-choice', !choice.enabled && 'stt-is-disabled', choice.cancel && 'stt-is-cancel'],
                    attrs: { type: 'button', 'aria-disabled': choice.enabled ? null : 'true', 'aria-keyshortcuts': String(i + 1) },
                    data: { choice: choice.id },
                    on: { click: function () { pick(choice); } },
                    signal: sig
                }, parts);
                if (choice.enabled && !firstEnabled) firstEnabled = b;
                choicesEl.appendChild(b);
            });
            choicesEl.hidden = !list.length;
            if (firstEnabled && st.shown) {
                try { firstEnabled.focus({ preventScroll: true }); } catch (e) { /* focus is a convenience only */ }
            }
        }

        function renderNode(playOpen) {
            const c = st.convo;
            if (!c) return;
            st.full = ctx.text(c.text);
            st.lockUntil = nowMs() + LOCK_MS;
            st.typeChars = 0;
            clear(choicesEl);
            choicesEl.hidden = true;
            st.choices = [];
            stopLoop();
            if (playOpen && ctx.sfx) ctx.sfx.play('hail_chime');
            if (reduced() || !st.full.length) {
                st.typing = false;
                setShown(st.full.length);
                st.mood = c.mood | 0;
                hintEl.hidden = true;
                paintPic();
                showChoices();
                return;
            }
            st.typing = true;
            st.start = nowMs();
            st.mood = 0;
            hintEl.hidden = false;
            textEl.classList.add('stt-is-typing');
            setShown(0);
            paintPic();
            st.raf = root.requestAnimationFrame(tick);
        }

        // ---- actions ----------------------------------------------------------------------------------

        function finish() {
            if (!st.convo) return;
            ctx.actions.endComm(st.convo);
        }

        function pick(choice) {
            if (!choice || !choice.enabled || !st.shown || !st.convo) return;
            if (st.typing || nowMs() < st.lockUntil) return;
            if (ctx.sfx) ctx.sfx.play('click');
            let next = null;
            try {
                next = ST.dialogue.choose(ctx.world(), st.sim, st.convo, choice.id) || st.convo;
            } catch (e) {
                kit.toast(t('startrader.reason.generic'), 'warn');
                return;
            }
            st.convo = next;
            if (next.done) {
                ctx.actions.endComm(next);
                return;
            }
            renderNode(false);
            refreshFoot();
        }

        function refreshFoot() {
            const world = ctx.world();
            youEl.textContent = world && world.player
                ? fill('startrader.comm.you_have', { credits: { cr: world.player.credits | 0 } })
                : '';
            // hanging up on a patrol or a pirate is an answer with consequences: the way out is one of the replies, which say so
            endBtn.hidden = ST.dialogue.binding(st.convo);
        }

        // The head always names the sender: the captain, else the ship, else the role with the faction.
        function senderName(c) {
            if (c.npc && c.npc.name) return c.npc.name;
            const own = c.title ? ctx.text(c.title) : '';
            if (own) return own;
            let ent = null;
            try {
                ent = st.sim && ST.dialogueVars && typeof ST.dialogueVars.entOf === 'function' ? ST.dialogueVars.entOf(st.sim, c.from) : null;
            } catch (e) {
                ent = null;
            }
            if (ent && ent.name) return ent.name;
            const world = ctx.world();
            const faction = c.faction && world && ST.factions ? ST.factions.get(world.seed, c.faction) : null;
            let role = '';
            if (c.tree === 'derelict' || (ent && ent.flags && ent.flags.derelict)) role = t('startrader.comm.sender_derelict');
            else if (ent && ent.role) {
                const key = 'startrader.role.' + (ent.role === 'civ' ? 'merchant' : ent.role);
                const label = t(key);
                role = label && label !== key ? label : '';
            }
            if (!role) role = t('startrader.comm.sender_unknown');
            return faction && faction.name ? role + ' · ' + faction.name : role;
        }

        function renderHead() {
            const c = st.convo;
            const sender = senderName(c);
            titleEl.textContent = sender;
            const endLabel = endBtn.querySelector('.stt-btn__label');
            if (endLabel) endLabel.textContent = t(endKey(c));
            subEl.textContent = st.sim
                ? fill('startrader.comm.hail_from', { name: sender })
                : fill('startrader.comm.port_with', { name: sender });
            clear(crestEl);
            const world = ctx.world();
            const faction = c.faction && world ? ST.factions.get(world.seed, c.faction) : null;
            crestFaction = faction;
            if (faction) {
                crestEl.appendChild(crestCanvas.el);
                paintCrest();
            }
            crestEl.hidden = !faction;
            rootEl.dataset.kind = c.kind || '';
        }

        function key(ev) {
            if (!st.shown) return false;
            const k = ev.key;
            // Tab keeps moving focus and the function keys keep their shell meaning; everything else is modal.
            if (/^F\d+$/.test(k)) return false;
            if (k === 'Tab') {
                // the dialog is modal: Tab and Shift+Tab wrap inside it and never reach the dock behind
                const f = Array.prototype.slice.call(rootEl.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled])'))
                    .filter(function (n) { return !n.hidden && n.tabIndex !== -1; });
                const at = root.document ? root.document.activeElement : null;
                const to = tabTarget(f, at, ev.shiftKey, rootEl.contains(at));
                if (!to) return false;
                ev.preventDefault();
                to.focus();
                return true;
            }
            if (k === ' ' || k === 'Enter') {
                ev.preventDefault();
                if (st.typing) {
                    reveal();
                } else {
                    const cur = rootEl.querySelector('button:focus');
                    const first = choicesEl.querySelector('.stt-choice:not([aria-disabled])');
                    if (cur) cur.click();
                    else if (first) first.focus();
                    else if (nowMs() >= st.lockUntil) finish();
                }
                return true;
            }
            if (k === 'ArrowDown' || k === 'ArrowUp') {
                const btns = Array.prototype.slice.call(choicesEl.querySelectorAll('.stt-choice'));
                if (btns.length) {
                    ev.preventDefault();
                    const at = btns.indexOf(rootEl.querySelector('.stt-choice:focus'));
                    const to = at < 0 ? (k === 'ArrowDown' ? 0 : btns.length - 1) : (at + (k === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
                    btns[to].focus();
                }
                return true;
            }
            if (st.typing) {
                if (/^[1-6]$/.test(k) || k === 'Escape') {
                    ev.preventDefault();
                    reveal();
                }
                return true;
            }
            const choice = choiceForKey(st.choices, k);
            if (choice) {
                ev.preventDefault();
                pick(choice);
            } else if (k === 'Escape') {
                ev.preventDefault();
                if (nowMs() >= st.lockUntil && !ST.dialogue.binding(st.convo)) finish();
            }
            return true;
        }

        return {
            root: rootEl,
            show: function (params) {
                const p = params || {};
                st.convo = p.convo || null;
                st.sim = p.sim || null;
                st.shown = true;
                if (!st.convo) {
                    ctx.actions.back();
                    return;
                }
                renderHead();
                refreshFoot();
                renderNode(true);
            },
            hide: function () {
                st.shown = false;
                stopLoop();
            },
            refresh: function () {
                if (!st.shown || !st.convo) return;
                refreshFoot();
                paintPic();
            },
            dispose: function () {
                st.shown = false;
                stopLoop();
                if (unsubArt) unsubArt();
                ac.abort();
            },
            key: key
        };
    }

    ST.screens.comm = { create: create, endKey: endKey, revealCount: revealCount, choiceForKey: choiceForKey, tabTarget: tabTarget };
})(typeof window !== 'undefined' ? window : globalThis);
