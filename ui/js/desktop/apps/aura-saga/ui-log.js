/* AuraSaga ui-log: story log: typewriter, segments, glyph words, speaker lines, marks and candidate chips. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const LIVE_MAX = 400;
    const CAND_MAX = 9;
    const SR_MAX = 8;
    const TICK_MS = 30;
    const GLYPH_PX = 22;
    const STICK_PX = 48;
    const CLASSES = ['line', 'desc', 'speech', 'beat', 'window', 'journal', 'refuse', 'sys', 'echo', 'mark', 'ending'];
    const EMPTY_STATE = { sets: {}, meters: {}, records: {}, slots: {} };

    // One renderer for word segments, shared by the log, the ending page, the journal and the records: a learned word
    // shows its gloss, an unknown one a small glyph canvas that reads as the generic unknown sign. Never the member id.
    function wordNode(seg, T, look) {
        const kit = SG.kit;
        if (seg.known) {
            const known = kit.el('span', 'sg-word sg-word--known', seg.v);
            kit.attr(known, 'data-sg-set', seg.set);
            kit.attr(known, 'data-sg-id', seg.id);
            return known;
        }
        const unknown = kit.el('span', 'sg-word sg-word--unknown');
        const glyph = kit.canvas(GLYPH_PX, GLYPH_PX);
        glyph.className = 'sg-glyph';
        kit.attr(glyph, 'data-sg-set', seg.set);
        kit.attr(glyph, 'data-sg-id', seg.id);
        if (SG.stagePaint) SG.stagePaint.glyph(glyph, seg.set, seg.id, look || null);
        unknown.appendChild(glyph);
        kit.attr(unknown, 'role', 'img');
        kit.attr(unknown, 'aria-label', T.p('word.unknown'));
        kit.attr(unknown, 'data-sg-set', seg.set);
        kit.attr(unknown, 'data-sg-id', seg.id);
        return unknown;
    }

    // Appends the segments (SG.text.segments) to a node: words through wordNode, everything else as text.
    function appendSegs(node, segs, T, look) {
        (Array.isArray(segs) ? segs : []).forEach(function (s) {
            if (!s) return;
            if (s.t === 'word') node.appendChild(wordNode(s, T, look));
            else if (s.v !== undefined && s.v !== null && String(s.v) !== '') node.appendChild(SG.kit.el('span', null, String(s.v)));
        });
        return node;
    }

    function create(parent, session) {
        const kit = SG.kit;
        const T = session.T;
        const section = kit.el('section', 'sg-log');
        kit.attr(section, 'aria-label', T.p('a11y.log'));
        const scroll = kit.el('div', 'sg-log-scroll');
        const cands = kit.el('div', 'sg-cands');
        kit.attr(cands, 'hidden', true);
        const sr = kit.el('div', 'sg-sr');
        kit.attr(sr, 'aria-live', 'polite');
        kit.attr(sr, 'aria-relevant', 'additions');
        section.appendChild(scroll);
        section.appendChild(cands);
        section.appendChild(sr);
        parent.appendChild(section);

        const rows = [];
        const active = [];
        let lastState = EMPTY_STATE;
        let disposed = false;

        // ---- text of an entry -------------------------------------------------------------------

        function lookText(key) {
            const hit = T.text(key);
            return typeof hit === 'string' ? hit : null;
        }

        function markText(e) {
            const pack = session.pack || null;
            if (e.t === 'item') {
                return T.p(e.a === 'take' ? 'mark.item_take' : 'mark.item_give', { name: T.name('item', e.b) });
            }
            if (e.t === 'learn') {
                const gloss = pack ? lookText(SG.pack.textKey(pack, 'set', e.a, e.b, 'gloss')) : null;
                return T.p('mark.learn', { word: gloss === null ? e.b : gloss });
            }
            if (e.t === 'slot') {
                return T.p(e.b === 'remove' ? 'mark.slot_remove' : 'mark.slot_put', {
                    slot: T.name('slot', e.a), name: T.name('slot', e.a + '.' + e.c)
                });
            }
            if (e.t === 'record') {
                const label = pack ? lookText(SG.pack.textKey(pack, 'record', e.a, 'label')) : null;
                return T.p('mark.record', { label: label === null ? e.a : label });
            }
            return '';
        }

        function classOf(e) {
            if (e.k === 'c') return 'echo';
            if (e.k === 'm') return 'mark';
            if (e.k === 'u') return /(^|\.)(refuse|parse)\./.test(e.key) && e.key !== 'saga.ui.parse.meant' ? 'refuse' : 'sys';
            if ((e.k === 't' || e.k === 'ai') && typeof e.cls === 'string' && CLASSES.indexOf(e.cls) >= 0) return e.cls;
            return (e.k === 't' || e.k === 'ai') && e.sp ? 'speech' : 'line';
        }

        // The form for the screen reader region: unknown words read as the generic unknown sign.
        function spoken(items) {
            return items.map(function (it) {
                if (!it.seg) return it.text;
                return it.seg.known ? it.seg.v : T.p('word.unknown');
            }).join('');
        }

        // items = [{ text } | { seg }], seg is a word segment of SG.text.segments
        function itemsOf(e, state) {
            const items = [];
            if (e.k === 't') {
                const segs = T.segments(e.key, state);
                if (segs.length) {
                    segs.forEach(function (s) {
                        if (s.t === 'word') items.push({ seg: s });
                        else if (s.v) items.push({ text: String(s.v) });
                    });
                } else {
                    const fallback = T.p(e.key);
                    if (fallback) items.push({ text: fallback });
                }
            } else {
                let text = '';
                if (e.k === 'c') text = e.s;
                else if (e.k === 'u') text = T.p(e.key, e.p);
                else if (e.k === 'm') text = markText(e);
                else if (e.k === 'ai') text = (Array.isArray(e.p) ? e.p : []).join(' ');
                if (text) items.push({ text: text });
            }
            return items;
        }

        // ---- nodes ------------------------------------------------------------------------------

        function lookOf() {
            return session.look || null;
        }

        function wordNode(seg) {
            return SG.uiLog.wordNode(seg, T, lookOf());
        }

        function fillAll(body, items) {
            kit.clear(body);
            items.forEach(function (it) {
                body.appendChild(it.seg ? wordNode(it.seg) : kit.el('span', null, it.text));
            });
        }

        function signature(items) {
            return items.filter(function (it) { return it.seg; }).map(function (it) {
                return it.seg.set + ':' + it.seg.id + ':' + (it.seg.known ? '1' : '0');
            }).join('|');
        }

        function headingNode(e) {
            const h = kit.el('h3', 'sg-log-place');
            const look = lookOf();
            const kind = look && look.ornament ? look.ornament : 'rule';
            const left = kit.canvas(96, 14);
            left.className = 'sg-orn';
            const right = kit.canvas(96, 14);
            right.className = 'sg-orn';
            if (SG.stagePaint) {
                SG.stagePaint.ornament(left, kind, look);
                SG.stagePaint.ornament(right, kind, look);
            }
            h.appendChild(left);
            h.appendChild(kit.el('span', 'sg-text', T.name('place', e.place)));
            h.appendChild(right);
            return h;
        }

        // ---- scrolling and the screen reader region ---------------------------------------------

        function atEnd() {
            return scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight <= STICK_PX;
        }

        function scrollToEnd() {
            scroll.scrollTop = scroll.scrollHeight;
        }

        function announce(text) {
            if (!text) return;
            sr.appendChild(kit.el('p', null, text));
            while (sr.children.length > SR_MAX) sr.removeChild(sr.children[0]);
        }

        // ---- rows -------------------------------------------------------------------------------

        function dropRow(row) {
            if (row.stop) row.stop();
            if (row.node && row.node.parentNode) row.node.parentNode.removeChild(row.node);
        }

        function newRow(entry, state) {
            const e = SG.util.clone(entry);
            const row = { entry: e, node: null, body: null, items: null, sig: '', typing: false, stale: false, stop: null };
            if (e.k === 'h') {
                row.node = headingNode(e);
            } else if (!(e.k === 'm' && e.t === 'journal')) {
                const items = itemsOf(e, state);
                const p = kit.el('p', 'sg-line sg-line--' + classOf(e));
                if ((e.k === 't' || e.k === 'ai') && e.sp) p.appendChild(kit.el('span', 'sg-speaker', T.name('person', e.sp)));
                row.body = kit.el('span', 'sg-text');
                p.appendChild(row.body);
                row.node = p;
                row.items = items;
                row.sig = signature(items);
            }
            return row;
        }

        function pushRow(row) {
            rows.push(row);
            if (row.node) scroll.appendChild(row.node);
            while (rows.length > LIVE_MAX) dropRow(rows.shift());
        }

        function makeHandle() {
            let finished = false;
            const waiting = [];
            const h = {
                finish: function () {},
                done: function () { return finished; },
                onDone: function (fn) {
                    if (typeof fn !== 'function') return;
                    if (finished) fn();
                    else waiting.push(fn);
                }
            };
            return {
                handle: h,
                complete: function () {
                    if (finished) return;
                    finished = true;
                    waiting.splice(0).forEach(function (fn) { fn(); });
                }
            };
        }

        function forgetActive(h) {
            const at = active.indexOf(h);
            if (at >= 0) active.splice(at, 1);
        }

        function refreshRow(row, state) {
            if (!row.node || !row.body || row.entry.k !== 't') return;
            if (row.typing) {
                row.stale = true;
                return;
            }
            const items = itemsOf(row.entry, state);
            const sig = signature(items);
            if (sig === row.sig) return;
            row.items = items;
            row.sig = sig;
            fillAll(row.body, items);
        }

        function typeRow(row, cps) {
            const made = makeHandle();
            const items = row.items || [];
            const units = items.map(function (it) { return it.seg ? null : Array.from(it.text); });
            let total = 0;
            units.forEach(function (u) { total += u ? u.length : 1; });
            let idx = 0;
            let off = 0;
            let shown = 0;
            let cur = null;
            let cancel = null;
            const startAt = kit.clock.now();
            const stick = atEnd();

            const reveal = function (target) {
                while (shown < target && idx < items.length) {
                    if (items[idx].seg) {
                        row.body.appendChild(wordNode(items[idx].seg));
                        idx += 1;
                        shown += 1;
                        continue;
                    }
                    if (!cur) {
                        cur = kit.el('span');
                        row.body.appendChild(cur);
                    }
                    const chars = units[idx];
                    const take = Math.min(chars.length - off, target - shown);
                    off += take;
                    shown += take;
                    cur.textContent = chars.slice(0, off).join('');
                    if (off >= chars.length) {
                        idx += 1;
                        off = 0;
                        cur = null;
                    }
                }
            };
            const end = function () {
                if (made.handle.done()) return;
                if (cancel) cancel();
                cancel = null;
                reveal(total);
                row.typing = false;
                row.stop = null;
                forgetActive(made.handle);
                announce(spoken(items));
                if (row.stale) {
                    row.stale = false;
                    refreshRow(row, lastState);
                }
                if (stick) scrollToEnd();
                made.complete();
            };
            const tick = function () {
                cancel = null;
                if (disposed) return;
                reveal(Math.floor((kit.clock.now() - startAt) * cps / 1000) + 1);
                if (stick) scrollToEnd();
                if (shown >= total) end();
                else cancel = kit.clock.after(TICK_MS, tick);
            };
            made.handle.finish = end;
            row.typing = true;
            row.stop = function () {
                if (cancel) cancel();
                cancel = null;
                row.typing = false;
                forgetActive(made.handle);
                made.complete();
            };
            if (!(cps > 0) || total === 0) {
                end();
            } else {
                active.push(made.handle);
                cancel = kit.clock.after(TICK_MS, tick);
            }
            return made.handle;
        }

        function defaultCps() {
            const speed = session.settings && session.settings.textSpeed;
            const table = SG.pacing && SG.pacing.CPS ? SG.pacing.CPS : null;
            return table && typeof table[speed] === 'number' ? table[speed] : 45;
        }

        function accept(entry) {
            return entry !== null && typeof entry === 'object' && typeof entry.k === 'string';
        }

        function finishedHandle() {
            const made = makeHandle();
            made.complete();
            return made.handle;
        }

        function clearCands() {
            kit.clear(cands);
            kit.attr(cands, 'hidden', true);
        }

        function open(entry, opts, typed) {
            if (disposed || !accept(entry)) return finishedHandle();
            if (opts && opts.state) lastState = opts.state;
            if (entry.k === 'c') clearCands();
            const stick = atEnd();
            const row = newRow(entry, lastState);
            pushRow(row);
            if (row.body && typed) return typeRow(row, opts && typeof opts.cps === 'number' ? opts.cps : defaultCps());
            if (row.body) {
                fillAll(row.body, row.items);
                if (entry.k !== 'c') announce(spoken(row.items));
            } else if (row.node) {
                announce(T.name('place', entry.place));
            }
            if (stick) scrollToEnd();
            return finishedHandle();
        }

        // ---- public -----------------------------------------------------------------------------

        const log = {
            el: section,
            type: function (entry, opts) {
                const typed = accept(entry) && (entry.k === 't' || entry.k === 'u' || entry.k === 'ai');
                return open(entry, opts, typed);
            },
            add: function (entry, state) {
                return open(entry, state ? { state: state } : null, false);
            },
            restore: function (entries, state) {
                log.clear();
                if (state) lastState = state;
                (Array.isArray(entries) ? entries : []).forEach(function (e) {
                    if (!accept(e) || e.k === 'pres') return;
                    pushRow(newRow(e, lastState));
                });
                rows.forEach(function (row) {
                    if (row.body) fillAll(row.body, row.items);
                });
                scrollToEnd();
            },
            refreshWords: function (state) {
                if (state) lastState = state;
                rows.forEach(function (row) { refreshRow(row, lastState); });
            },
            candidates: function (offers, onPick) {
                clearCands();
                const list = (Array.isArray(offers) ? offers : []).slice(0, CAND_MAX);
                if (!list.length) return;
                list.forEach(function (offer, i) {
                    const b = kit.el('button', 'sg-chip sg-chip--cand');
                    kit.attr(b, 'type', 'button');
                    kit.attr(b, 'data-sg-id', offer.id);
                    kit.attr(b, 'data-sg-num', i + 1);
                    b.appendChild(kit.el('span', 'sg-chip-num', i + 1));
                    b.appendChild(kit.el('span', 'sg-chip-name', offer.sentence || offer.label));
                    kit.on(b, 'click', function () {
                        clearCands();
                        if (typeof onPick === 'function') onPick(offer);
                    });
                    cands.appendChild(b);
                });
                kit.attr(cands, 'hidden', false);
            },
            skip: function () {
                const list = active.slice();
                list.forEach(function (h) { h.finish(); });
                return list.length > 0;
            },
            typing: function () { return active.length > 0; },
            clear: function () {
                rows.splice(0).forEach(dropRow);
                active.splice(0);
                clearCands();
                kit.clear(sr);
            },
            entries: function () {
                return rows.map(function (r) { return SG.util.clone(r.entry); });
            },
            scrollToEnd: scrollToEnd,
            scrollPage: function (dir) {
                const step = Math.max(1, Math.round((scroll.clientHeight || 200) * 0.9));
                scroll.scrollTop = Math.max(0, scroll.scrollTop + (dir < 0 ? -step : step));
            },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                rows.forEach(function (r) { if (r.stop) r.stop(); });
                rows.length = 0;
                active.length = 0;
                if (section.parentNode) section.parentNode.removeChild(section);
            }
        };
        return log;
    }

    SG.uiLog = { create: create, wordNode: wordNode, appendSegs: appendSegs };
})(typeof window !== 'undefined' ? window : globalThis);
