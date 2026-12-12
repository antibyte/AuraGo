/* A level-local encounter. The desktop keeps its own focus and the existing audio controller. */
(function (root) {
    'use strict';
    const E = root.RunenpfadEcho;
    const V = root.RunenpfadEchoView;
    const count = E.trials.length;
    const arrows = ['→', '↓', '←', '↑'];
    const compass = { ArrowRight: 0, KeyD: 0, ArrowDown: 1, KeyS: 1, ArrowLeft: 2, KeyA: 2, ArrowUp: 3, KeyW: 3 };
    const gold = '#ffdb83', teal = '#80fff0';
    const TAU = Math.PI * 2;

    function boardArt(g, board, tick) {
        const { def, state } = board;
        const n = def.n, w = 600 / n;
        const xy = k => [(k % n + 0.5) * w, (Math.floor(k / n) + 0.5) * w];
        const beam = def.kind === 'beam' ? E.trace(def, state) : null;
        const pair = def.kind === 'twins' ? E.twins(state) : null;
        g.clearRect(0, 0, 600, 600);
        function line(points, tint, width, blur) {
            g.beginPath();
            for (const pt of points) g.lineTo(...pt);
            g.strokeStyle = tint;
            g.lineWidth = width;
            g.shadowColor = tint;
            g.shadowBlur = blur || 0;
            g.stroke();
            g.shadowBlur = 0;
        }
        function circle(r, fill, stroke, weight) {
            g.beginPath(); g.arc(0, 0, r, 0, TAU);
            g.fillStyle = fill; g.fill();
            g.lineWidth = weight || 2;
            g.strokeStyle = stroke; g.stroke();
        }
        function star(r, tint) {
            g.fillStyle = tint; g.beginPath();
            for (let k = 0; k < 8; k++) {
                const a = k * Math.PI / 4;
                const d = k % 2 ? r * 0.32 : r;
                g.lineTo(d * Math.cos(a), d * Math.sin(a));
            }
            g.closePath(); g.fill();
        }
        function token(moon, filled) {
            const c = moon ? teal : gold;
            g.shadowColor = c; g.shadowBlur = filled ? 14 : 0;
            circle(27, filled ? c : '#0a1429', c, 3);
            g.shadowBlur = 0;
            if (moon) {
                circle(17, filled ? '#102241' : teal, 'transparent');
                g.translate(7, -5);
                circle(16, filled ? teal : '#0a1429', 'transparent');
                g.translate(-7, 5);
            } else star(20, filled ? '#3d291b' : gold);
        }
        function cell(k, painter) {
            g.save(); g.translate(...xy(k)); g.scale(w / 100, w / 100);
            painter();
            g.restore();
        }
        for (let k = 0; k < n * n; k++) cell(k, function () {
            const lit = def.kind === 'lights' && !!(state & (1 << k));
            const wall = def.walls?.includes(k);
            const c = lit ? teal : '#536782';
            const grad = g.createLinearGradient(0, -46, 0, 46);
            grad.addColorStop(0, lit ? '#23696e' : wall ? '#536179' : '#1a304a');
            grad.addColorStop(1, lit ? '#103648' : wall ? '#212939' : '#0d162a');
            g.fillStyle = grad;
            g.beginPath();
            for (const pt of [[-36,-46],[36,-46],[46,-36],[46,36],[36,46],[-36,46],[-46,36],[-46,-36]]) g.lineTo(...pt);
            g.closePath(); g.fill(); g.strokeStyle = c; g.lineWidth = 1.3; g.stroke();
            if (wall) {
                for (const y of [-27, 0, 27]) line([[-45, y],[45, y]], '#12182a', 4);
                for (const x of [-21, 21]) line([[x, -27],[x, 0]], '#12182a', 4);
                line([[0, 0],[0, 27]], '#12182a', 4);
                return;
            }
            if (def.kind === 'lights') {
                circle(33, '#0b1c31', lit ? gold : '#566784');
                circle(27, lit ? '#144853' : '#172537', c, 1);
                g.shadowColor = c;
                g.shadowBlur = lit ? 14 : 0;
                if (lit) star(19, '#caffeb');
                else line([[0,-16],[11,0],[0,16],[-11,0],[0,-16]], '#8495ac', 3);
                for (let i = 0; i < 4; i++) { g.rotate(TAU / 4); g.fillStyle = c; g.fillRect(-2, -42, 4, 6); }
            } else if (pair) {
                if (def.goals.includes(k)) {
                    g.setLineDash([6, 4]);
                    circle(40, '#0000', k === def.goals[0] ? gold : teal, 3);
                    g.setLineDash([]);
                    if (!pair.includes(k)) token(k === def.goals[1], false);
                }
                for (let j = 0; j < 2; j++) if (k === pair[j]) {
                    g.save();
                    if (pair[0] === pair[1]) { g.translate(j ? 19 : -19, 0); g.scale(0.65, 0.65); }
                    token(j, true);
                    g.restore();
                }
            } else if (def.mirrors.includes(k)) {
                const dy = state & (1 << def.mirrors.indexOf(k)) ? -27 : 27;
                circle(36, '#172e4a', '#b69c65', 1.5);
                line([[-27,-dy],[27,dy]], '#3f8499', 10);
                line([[-27,-dy],[27,dy]], '#d8fffb', 5, 6);
            } else if (k === def.source) token(false, true);
            else if (k === def.target) token(true, !!beam.won);
            else if (def.stars.includes(k)) star(21, beam.path.includes(k) ? '#ffeb89' : '#a9b5c9');
            else circle(2, '#536782', '#536782');
        });
        if (beam) {
            const path = beam.path.map(xy);
            line(path, '#ffb24c', 8, 16);
            line(path, '#fffac6', 3);
            g.setLineDash([6, 22]);
            g.lineDashOffset = -tick * 46;
            line(path, '#ffffff', 5);
            g.setLineDash([]);
        }
    }

    function create(o) {
        const { el, t, shell } = o;
        const str = key => t('runenpfad.echo.' + key);
        const box = el('div', 'rp-echo');
        box.setAttribute('role', 'dialog');
        box.hidden = true;
        const enter = el('button', 'rp-echo-enter');
        enter.hidden = true;
        enter.type = 'button';
        const race = el('div', 'rp-echo-race');
        race.hidden = true;
        shell.append(enter, race, box);
        let sim, board, panel, scene, canvas, message, meter, hint, undo, actions, selected, lastPaint;
        let result = false, choosing = 0, first = false, failed = false;
        const world = i => t('runenpfad.world_' + (i + 1));
        const active = () => !box.hidden;

        function button(host, label, fn, cls) {
            const b = el('button', cls || '', label);
            b.type = 'button';
            b.addEventListener('click', fn);
            host.append(b);
            return b;
        }

        function focus(node) { if (node) node.focus({ preventScroll: true }); }

        function close() {
            if (!active()) return;
            box.hidden = true;
            box.replaceChildren();
            o.onChange(false);
            sim = board = panel = scene = canvas = message = meter = hint = undo = actions = selected = null;
            focus(shell);
        }

        function open() {
            const current = o.sim();
            if (o.blocked() || !E.near(current)) return;
            sim = current;
            box.hidden = false;
            box.setAttribute('aria-label', str('title'));
            o.onChange(true);
            o.sound('echo_open');
            const path = E.progress(sim);
            select(Math.min(path, count - 1), path >= count);
        }
        enter.addEventListener('click', open);

        function select(index, showResult) {
            if (index < 0 || index >= count || index > E.progress(sim)) return;
            board = E.create(index);
            result = !!showResult;
            choosing = 0;
            failed = first = false;
            render();
        }

        function act(k) {
            if (!E.play(board, k)) { o.sound('echo_block'); return; }
            if (board.won) {
                first = E.progress(sim) === board.index;
                failed = !E.claim(sim, board);
                o.flush();
                o.sound('echo_solve', board.index);
                result = true;
                render();
            } else {
                o.sound('echo_' + board.def.kind, k);
                refresh();
            }
        }

        function refresh() {
            const twins = board.def.kind === 'twins';
            meter.textContent = str('moves') + '  ' + board.steps + '   /   ★ ' + board.par;
            undo.disabled = !board.history.length;
            undo.classList.remove('is-hint');
            message.textContent = str(board.def.kind);
            for (const [k, btn] of actions) {
                btn.classList.remove('is-hint');
                if (!twins) {
                    const lit = board.def.kind === 'lights' ? board.state & (1 << k) : board.state & (1 << board.def.mirrors.indexOf(k));
                    const mark = board.def.kind === 'lights' ? (lit ? '✦' : '◇') : (lit ? '/' : '＼');
                    btn.setAttribute('aria-label', world(board.index) + ' · ' + (k + 1) + ' ' + mark);
                }
            }
            lastPaint = -1;
        }

        function suggest() {
            const path = E.solve(board);
            const target = path ? actions.get(path[0]) : undo;
            target.classList.add('is-hint');
            focus(target);
            o.sound('echo_hint');
        }

        function puzzle(host, tools) {
            const n = board.def.n;
            const twins = board.def.kind === 'twins';
            const grid = el('div', 'rp-echo-grid');
            canvas = el('canvas');
            canvas.width = canvas.height = 600;
            canvas.setAttribute('aria-hidden', 'true');
            grid.append(canvas);
            host.append(grid);
            actions = new Map();
            const pad = twins ? el('div', 'rp-echo-pad') : null;
            if (pad) host.append(pad);
            grid.style.gridTemplateColumns = grid.style.gridTemplateRows = 'repeat(' + n + ',1fr)';
            for (const k of twins ? [2, 3, 1, 0] : board.actions) {
                const btn = button(pad || grid, twins ? arrows[k] : '', () => act(k));
                btn.dataset.echoAction = String(k);
                if (twins) btn.setAttribute('aria-label', t('runenpfad.touch_' + E.directions[k]));
                else {
                    btn.style.gridColumn = String(k % n + 1);
                    btn.style.gridRow = String(Math.floor(k / n) + 1);
                }
                actions.set(k, btn);
            }
            selected = actions.get(board.actions[0]);
            undo = button(tools, '↶ ' + str('undo'), () => { E.undo(board); refresh(); focus(selected); o.sound('echo_block'); });
            hint = button(tools, '✧ ' + str('hint'), suggest);
            button(tools, '↻ ' + t('runenpfad.dice.again'), () => select(board.index));
            refresh();
        }

        function ending(host) {
            const path = E.progress(sim);
            const last = board.index === count - 1;
            const pending = path === count && last;
            const word = value => str(value === E.STAY ? 'stay' : 'free');
            if (last && path > count) {
                message.textContent = str(path === E.STAY ? 'home' : 'sky');
                host.append(el('div', 'rp-echo-gift', word(path)));
            } else if (failed) message.textContent = str('full');
            else message.textContent = str('memory' + (board.index + 1));
            const choices = el('div', 'rp-echo-answers');
            host.append(choices);
            if (pending && !choosing) {
                for (const value of [E.STAY, E.FREE]) {
                    const b = button(choices, word(value), () => { choosing = value; render(); });
                    if (!selected) selected = b;
                }
            } else if (pending) {
                selected = button(choices, str('confirm') + ' · ' + word(choosing), () => {
                    if (!E.choose(sim, choosing)) return;
                    o.flush();
                    first = false;
                    o.sound(choosing === E.STAY ? 'echo_stay' : 'echo_free');
                    choosing = 0;
                    render();
                }, 'rp-echo-primary');
                button(choices, t('runenpfad.daily.back'), () => { choosing = 0; render(); });
            } else {
                selected = last || failed ? button(choices, t('runenpfad.pause_resume'), close, 'rp-echo-primary') :
                    button(choices, t('runenpfad.cut.next') + '  →', () => select(board.index + 1), 'rp-echo-primary');
            }
            button(choices, t('runenpfad.win_replay'), () => select(board.index));
        }

        function render() {
            const i = board.index;
            const path = E.progress(sim);
            box.replaceChildren();
            selected = canvas = actions = null;
            panel = el('div', 'rp-echo-panel');
            scene = el('div', 'rp-echo-scene');
            const head = el('div', 'rp-echo-head');
            head.append(el('span', '', str('title')));
            const quit = button(head, '×', close, 'rp-echo-close');
            quit.setAttribute('aria-label', t('runenpfad.close'));
            const nav = el('div', 'rp-echo-nav');
            for (let j = 0; j < count; j++) {
                const b = button(nav, E.mastered(sim, j) ? '★' : j < path ? '✓' : String(j + 1), () => select(j, j < path));
                b.title = world(j);
                b.setAttribute('aria-label', (j + 1) + ' · ' + world(j));
                b.setAttribute('aria-current', String(j === i));
                b.disabled = j > path;
            }
            const copy = el('div', 'rp-echo-copy');
            copy.append(el('h2', '', world(i)));
            const text = el('p', 'rp-echo-story', str(i ? 'memory' + i : 'intro'));
            if (!result) copy.append(text);
            message = el('p', 'rp-echo-rule');
            message.setAttribute('aria-live', 'polite');
            meter = el('div', 'rp-echo-score');
            const tools = el('div', 'rp-echo-tools');
            const play = el('div', 'rp-echo-play');
            copy.append(message, meter, tools);
            if (result) {
                const award = E.mastered(sim, i) ? '★' : '✓';
                meter.textContent = failed ? '' : award + (first ? '    +12 ' + t('runenpfad.npc.ui.coins') : '');
                canvas = el('canvas', 'rp-echo-seal');
                canvas.width = canvas.height = 420;
                play.append(canvas);
                ending(copy);
            } else puzzle(play, tools);
            panel.classList.toggle('is-result', result);
            panel.append(scene, head, nav, copy, play);
            box.append(panel);
            focus(selected);
            lastPaint = -1;
            draw(0);
        }

        function draw(now) {
            const bg = V.sheet(root.RunenpfadBiomes.biomeFor(board.index).id);
            if (bg && !scene.firstChild) scene.append(bg.cloneNode());
            if (lastPaint >= 0 && (o.reduced() || now - lastPaint < 50 || (!result && board.def.kind !== 'beam'))) return;
            lastPaint = now;
            const t = o.reduced() ? 0 : now * 0.001;
            const g = canvas.getContext('2d');
            if (result) {
                g.clearRect(0, 0, 420, 420);
                g.save(); g.scale(2.8, 2.8);
                V.astrolabe(g, 75, 75, t, E.progress(sim), E.progress(sim) === E.FREE ? gold : teal);
                g.restore();
            } else boardArt(g, board, t);
        }

        function raceClock(s) {
            const r = s.echoRace;
            const show = r && !s.interior && !s.encounter && s.state === 'playing' &&
                (!r.finished || s.elapsed - r.end < 2);
            if (!show) { if (!race.hidden) race.hidden = true; return; }
            const remaining = Math.max(0, Math.ceil(r.deadline - s.elapsed));
            const label = r.won ? '★  +' + E.BONUS + ' ' + t('runenpfad.hud_score') :
                '☄  ' + str('race') + '  ·  ' + remaining;
            if (race.textContent !== label) race.textContent = label;
            if (race.hidden) race.hidden = false;
        }

        function update(s, camera, now) {
            if (active()) { draw(now); return; }
            raceClock(s);
            const show = E.near(s) && !o.blocked();
            if (enter.hidden === show) enter.hidden = !show;
            if (!show) return;
            const label = 'E  ·  ' + str('title');
            if (enter.textContent !== label) enter.textContent = label;
            const x = Math.round((s.stage.spawn.x + 56 - camera.x) * camera.zoom);
            const y = Math.round((s.stage.spawn.y - 218 - camera.y) * camera.zoom);
            enter.style.left = 'clamp(112px,' + x + 'px,calc(100% - 112px))';
            enter.style.top = 'max(110px,' + y + 'px)';
        }

        function handleKey(ev) {
            const code = ev.code;
            if (!active()) {
                if (code !== 'KeyE' || ev.repeat || o.blocked() || !E.near(o.sim())) return false;
                ev.preventDefault(); open(); return true;
            }
            ev.preventDefault();
            if (ev.repeat) return true;
            const dir = compass[code];
            const cur = document.activeElement;
            const list = Array.from(box.querySelectorAll('button:not(:disabled)'));
            if (code === 'Escape' || code === 'KeyK' || code === 'KeyP') close();
            else if (code === 'Tab' || code === 'KeyE' || (result && dir !== undefined)) {
                const delta = ev.shiftKey || dir === 2 || dir === 3 ? -1 : 1;
                focus(list[(list.indexOf(cur) + delta + list.length) % list.length]);
            } else if (code === 'Enter' || code === 'Space' || code === 'KeyJ' || code === 'NumpadEnter') {
                (list.includes(cur) ? cur : selected).click();
            } else if (!result) {
                if (code === 'KeyR') select(board.index);
                if (code === 'KeyQ' || code === 'KeyH') hint.click();
                if (code === 'Backspace' || code === 'KeyZ') undo.click();
                if (dir !== undefined) {
                    if (board.def.kind === 'twins') {
                        focus(actions.get(dir));
                        act(dir);
                    } else {
                        const n = board.def.n;
                        const start = Number(cur?.dataset?.echoAction ?? selected.dataset.echoAction);
                        let k = start;
                        for (let j = 0; j < n * n; j++) {
                            k = (k + [1, n, -1, -n][dir] + n * n) % (n * n);
                            if (actions.has(k) && k !== start) break;
                        }
                        selected = actions.get(k);
                        focus(selected);
                    }
                }
            }
            return true;
        }
        return { update, close, active, handleKey };
    }

    root.RunenpfadEchoUi = { create };
})(typeof window !== 'undefined' ? window : globalThis);
