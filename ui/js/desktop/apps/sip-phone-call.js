(function () {
    'use strict';

    const DONE_SECONDS = 6;
    const UNKNOWN_HUE = 250;
    const NO_ANSWER_REASONS = ['dial_timeout', 'ring_timeout', 'temporarily_unavailable'];
    /* the closing beeps are played once, however many phones show the call */
    let beepedEnd = '';

    const view = () => window.SipPhoneView;
    const look = () => window.SipPhoneLook;
    const people = () => window.SipPhonePeople;
    const runtime = () => window.SipPhoneRuntime;

    const resultKey = last => (last ? [last.id, last.ended_at, last.outcome].join('|') : '');

    function markup(text) {
        const icon = look().icon;
        const esc = view().esc;
        const control = (name, action, glyph, label, extra) => `<button type="button" class="sip-ctrl sip-${name}" data-sip-phone-action="${action}"${extra}><span class="sip-o">${icon(glyph)}</span><span class="sip-l">${esc(label)}</span></button>`;
        return `<section class="sip-call" data-phase="active" aria-label="${esc(text('conversation', 'Call'))}">
            <canvas class="sip-wash" aria-hidden="true"></canvas>
            <div class="sip-topline" aria-live="polite"></div>
            <div class="sip-grow sip-mid"></div>
            <div class="sip-callhead">
                <div class="sip-aurabox sip-callaura">
                    <svg class="sip-muteo" viewBox="0 0 100 100" aria-hidden="true"><path d="M 4.5 62 A 47 47 0 0 0 95.5 62"/></svg>
                    <div class="sip-av sip-cav" aria-hidden="true"></div>
                </div>
                <div class="sip-who"><h1 class="sip-cname" aria-live="polite"></h1><div class="sip-nr sip-cnr"></div><div class="sip-state sip-cstate" aria-live="polite"></div><div class="sip-timer sip-ctimer"></div><div class="sip-state sip-problem" style="display:none"></div><button type="button" class="sip-small sip-unblock" data-sip-phone-action="enable-audio">${icon('vol')}${esc(text('enable_audio', 'Enable sound'))}</button></div>
            </div>
            <div class="sip-trace" role="img"><canvas></canvas><div class="sip-times"><span class="sip-tstart"></span><span class="sip-tend"></span></div></div>
            <div class="sip-digits"></div>
            <div class="sip-grow"></div>
            ${view().padMarkup('sip-pad sip-cpad')}
            <div class="sip-audiopanel"></div>
            <div class="sip-grow"></div>
            <div class="sip-observer" role="status"></div>
            <div class="sip-ctrls">
                ${control('mute', 'mute', 'mic', text('mute_label', 'Mute'), ' aria-pressed="false"')}
                ${control('keys', 'toggle-keypad', 'dots', text('keys_label', 'Keys'), ' aria-expanded="false"')}
                ${control('volbtn', 'toggle-volume', 'vol', text('volume_label', 'Volume'), ' aria-expanded="false"')}
                ${control('audiobtn', 'toggle-audio', 'head', text('audio_label', 'Audio'), ' aria-expanded="false"')}
            </div>
            <button type="button" class="sip-hang" data-sip-phone-action="hangup">${icon('hang')}${esc(text('hangup', 'Hang up'))}</button>
            <div class="sip-answer"><button type="button" class="sip-no sip-reject" data-sip-phone-action="reject"><span class="sip-o">${icon('hang')}</span>${esc(text('reject', 'Reject'))}</button><button type="button" class="sip-yes sip-accept" data-sip-phone-action="answer"><span class="sip-o">${icon('phone')}</span>${esc(text('answer', 'Answer'))}</button></div>
            <button type="button" class="sip-hush" data-sip-phone-action="silence" aria-pressed="false"></button>
            <div class="sip-ends"><button type="button" class="sip-again" data-sip-phone-action="again">${icon('phone')}${esc(text('call_again', 'Call again'))}</button><button type="button" class="sip-done" data-sip-phone-action="done"><i aria-hidden="true"></i><span class="sip-donetext"></span></button></div>
        </section>`;
    }

    function collect(root) {
        const call = root.querySelector('.sip-call');
        const find = selector => call.querySelector(selector);
        return {
            call, wash: find('.sip-wash'), topline: find('.sip-topline'), aurabox: find('.sip-callaura'), cav: find('.sip-cav'),
            cname: find('.sip-cname'), cnr: find('.sip-cnr'), state: find('.sip-cstate'), timer: find('.sip-ctimer'), problem: find('.sip-problem'),
            trace: find('.sip-trace'), tstart: find('.sip-tstart'), tend: find('.sip-tend'), digits: find('.sip-digits'), panel: find('.sip-audiopanel'),
            observer: find('.sip-observer'), mute: find('.sip-mute'), keys: find('.sip-keys'), volbtn: find('.sip-volbtn'), audiobtn: find('.sip-audiobtn'),
            hang: find('.sip-hang'), answer: find('.sip-answer'), accept: find('.sip-accept'), hush: find('.sip-hush'), ends: find('.sip-ends'),
            again: find('.sip-again'), done: find('.sip-done'), doneBar: find('.sip-done i'), doneText: find('.sip-donetext')
        };
    }

    /* ---------- what the pane is about ---------- */

    function phaseOf(ui) {
        const session = ui.session;
        const state = ui.state;
        const call = state.call;
        if (session.result) return session.result.outcome === 'failed' ? 'failed' : 'ended';
        if (!call) return 'out';
        if (call.state === 'ending' && session.phase) return session.phase;
        if (call.state === 'active') return 'active';
        if (call.direction !== 'inbound') return 'out';
        return call.state === 'ringing' ? 'incoming' : 'active';
    }

    function isRouted(ui) {
        const call = ui.state.call;
        const route = (ui.state.appState || {}).inbound_route;
        return !!call && call.direction === 'inbound' && !!route && route !== 'manual';
    }

    /* a ringing call has no owner yet: every phone may answer it */
    function isObserver(ui) {
        const session = ui.session;
        return !!session && !session.result && session.phase !== 'incoming' && !!ui.state.call && !!ui.state.observer && !ui.state.dialing;
    }

    function partyInfo(ui) {
        const remote = ui.session.remote;
        const described = people().describe(remote);
        const found = remote ? people().byNumber(ui.people, remote) : null;
        let party = found ? view().partyOf(found.person) : null;
        let name = party ? found.person.name : '';
        if (!party && described.known && described.initials) {
            party = { hue: described.hue, initials: described.initials };
            name = described.name;
        }
        const number = described.number || String(remote || '');
        if (!name) name = number || ui.text('unknown_party', 'Unknown caller');
        const kind = (found && found.num.kind) || described.kind;
        let sub = number ? ui.text('unknown_number', 'Unknown number') : '';
        if (party) sub = (kind ? view().kindLabel(ui, kind) + ' · ' : '') + number;
        return { name, sub, party, hue: party ? party.hue : UNKNOWN_HUE };
    }

    function failureCopy(ui, result) {
        const text = ui.text;
        if (result.end_reason === 'busy') return [text('fail_busy', 'Busy'), text('fail_busy_hint', 'The other side is on another call. Try again in a few minutes.')];
        if (NO_ANSWER_REASONS.includes(result.end_reason)) return [text('call_unreached', 'Not reached'), text('fail_no_answer_hint', 'Nobody answered. Try again later.')];
        const reason = result.end_reason && runtime().describeEndReason ? runtime().describeEndReason(result.end_reason) : '';
        return [text('fail_impossible', 'Call not possible'), result.message || reason];
    }

    /* ---------- rendering ---------- */

    function hasTrace(session) {
        const result = session.result;
        return !!result && result.outcome === 'ended' && result.seconds >= 3 && !!session.trace && session.trace.samples.length > 20;
    }

    function renderStateLine(ui, phase, routed) {
        const session = ui.session;
        const state = ui.state;
        const text = ui.text;
        const esc = view().esc;
        const icon = look().icon;
        const call = state.call;
        let html = '';
        if (phase === 'ended') html = esc(session.result.outcome === 'cancelled' ? text('call_cancelled', 'Call cancelled') : text('call_over', 'Call ended'));
        else if (phase === 'failed') html = esc(failureCopy(ui, session.result)[0]);
        else if (state.audioPlaybackBlocked) html = icon('voloff') + esc(text('sound_blocked', 'The browser is blocking the sound'));
        else if (state.error) html = esc(state.error);
        else if (routed && phase === 'incoming') html = esc(text('managed_incoming', 'This call is handled by the configured SIP route.'));
        else if (phase === 'active' && call && call.state === 'connecting') html = esc(text('preparing', 'Preparing…'));
        else if (phase === 'active' && state.muted) html = icon('micoff') + esc(text('mic_off', 'Your microphone is off'));
        if (ui.el.pane.state.sipMarkup !== html) {
            ui.el.pane.state.innerHTML = html;
            ui.el.pane.state.sipMarkup = html;
        }
    }

    function renderTimer(ui) {
        const session = ui.session;
        const call = ui.state.call;
        let value = '';
        if (session.phase === 'failed') value = failureCopy(ui, session.result)[1];
        else if (session.phase === 'ended') value = session.result.outcome === 'ended' ? people().duration(session.result.seconds) : '';
        else if (session.phase === 'active' && call && call.answered_at) value = people().clock(Math.max(0, Math.floor((Date.now() - Date.parse(call.answered_at)) / 1000)));
        const timer = ui.el.pane.timer;
        /* the reason of a failure is read out, the running clock is not */
        const live = session.phase === 'failed' ? 'polite' : 'off';
        if (timer.getAttribute('aria-live') !== live) timer.setAttribute('aria-live', live);
        if (timer.textContent !== value) timer.textContent = value;
    }

    function renderPanel(ui) {
        const pane = ui.el.pane;
        const V = view();
        if (!pane.panel.firstElementChild) {
            pane.panel.innerHTML = V.volumeMarkup(ui) + '<div class="sip-devs" data-sip-devs="mic"></div><div class="sip-devs" data-sip-devs="speaker"></div>';
        }
        V.syncVolume(ui, pane.panel);
        const title = label => `<h3>${V.esc(label)}</h3>`;
        V.patch(pane.panel.querySelector('[data-sip-devs="mic"]'), title(ui.text('microphone', 'Microphone')) + V.optionsMarkup(ui, 'mic') + V.selectMarkup(ui, 'mic'));
        V.patch(pane.panel.querySelector('[data-sip-devs="speaker"]'), title(ui.text('speaker', 'Speaker'))
            + (ui.state.sinkSelectionSupported === false ? V.speakerNote(ui) : V.optionsMarkup(ui, 'speaker') + V.selectMarkup(ui, 'speaker')));
    }

    function render(ui) {
        const session = ui.session;
        if (!session) return;
        const pane = ui.el.pane;
        const state = ui.state;
        const text = ui.text;
        const esc = view().esc;
        const icon = look().icon;
        const call = state.call;
        const phase = session.phase;
        const over = phase === 'ended' || phase === 'failed';
        const routed = isRouted(ui);
        const observer = isObserver(ui);
        const talking = phase === 'active' && !!call && call.state === 'active';
        const keypad = session.keypad && talking && !observer;
        const audio = !!session.audio && !over && !observer;
        const muted = !!state.muted && phase === 'active';
        const box = pane.call;

        box.dataset.phase = phase;
        box.classList.toggle('is-kp', keypad || audio);
        box.classList.toggle('is-keys', keypad);
        box.classList.toggle('is-audio', audio);
        box.classList.toggle('is-muted', muted);
        box.classList.toggle('is-blocked', !over && !!state.audioPlaybackBlocked);
        box.classList.toggle('is-observing', observer);
        box.classList.toggle('is-traced', hasTrace(session));

        const info = partyInfo(ui);
        session.hue = info.hue;
        box.style.setProperty('--h', info.hue);
        const portrait = info.party ? esc(info.party.initials) : icon('users');
        pane.cav.classList.toggle('is-unknown', !info.party);
        pane.cav.style.setProperty('--h', info.hue);
        view().patch(pane.cav, portrait);
        if (pane.cname.textContent !== info.name) pane.cname.textContent = info.name;
        pane.cname.title = info.name;
        pane.cname.classList.toggle('is-long', info.name.length > 22);
        view().patch(pane.cnr, esc(info.sub).replace('@', '<wbr>@'));

        const heading = phase === 'incoming' ? text('incoming_title', 'Incoming call') : phase === 'out' ? text('outgoing_title', 'Outgoing call') : '';
        if (pane.topline.textContent !== heading) pane.topline.textContent = heading;
        renderStateLine(ui, phase, routed);
        renderTimer(ui);
        const problem = phase === 'ended' ? session.result.message || '' : '';
        pane.problem.style.display = problem ? '' : 'none';
        if (pane.problem.textContent !== problem) pane.problem.textContent = problem;

        pane.mute.setAttribute('aria-pressed', String(!!state.muted));
        pane.mute.disabled = observer;
        view().patch(pane.mute.querySelector('.sip-o'), icon(state.muted ? 'micoff' : 'mic'));
        pane.keys.disabled = observer;
        pane.keys.setAttribute('aria-expanded', String(keypad));
        pane.keys.setAttribute('aria-disabled', String(!talking));
        pane.keys.title = talking ? '' : text('keys_wait', 'Keys work once the call is answered');
        pane.volbtn.disabled = observer;
        pane.audiobtn.disabled = observer;
        pane.volbtn.setAttribute('aria-expanded', String(audio && session.audio === 'volume'));
        pane.audiobtn.setAttribute('aria-expanded', String(audio && session.audio === 'audio'));
        view().patch(pane.digits, session.digits ? esc(session.digits.slice(-18)) : `<small>${esc(text('keys_hint', 'Keys send tones to the other side'))}</small>`);
        const note = routed
            ? text('managed_incoming', 'This call is handled by the configured SIP route.')
            : text('observer_note', 'This call is running in another tab. You can only hang up here.');
        if (pane.observer.textContent !== note) pane.observer.textContent = note;

        const preparing = ui.pending === 'answer' || (phase === 'incoming' && state.phase === 'preparing');
        pane.accept.setAttribute('aria-busy', String(preparing));
        pane.accept.setAttribute('aria-disabled', String(preparing || (!!call && call.state === 'ending')));
        pane.answer.style.display = routed ? 'none' : '';
        pane.hush.style.display = routed ? 'none' : '';
        pane.hush.setAttribute('aria-pressed', String(!!state.silenced));
        view().patch(pane.hush, `${icon('belloff')}<span>${esc(state.silenced ? text('silenced', 'Ringtone is off') : text('silence', 'Silence ringing'))}</span>`);

        const doneLabel = phase === 'failed' ? text('close', 'Close') : text('done', 'Done');
        if (pane.doneText.textContent !== doneLabel) pane.doneText.textContent = doneLabel;
        pane.doneBar.hidden = phase !== 'ended';
        pane.doneBar.style.transform = `scaleX(${Math.max(0, session.left / DONE_SECONDS)})`;

        if (audio) renderPanel(ui);
        paintColours(ui);
        if (hasTrace(session)) renderTrace(ui);
    }

    function paintColours(ui) {
        const session = ui.session;
        const pane = ui.el.pane;
        const theme = ui.theme();
        const tint = look().theirs(session.hue, theme);
        const channels = colour => colour.map(value => Math.round(value * 255)).join(' ');
        const waiting = session.phase === 'out' || session.phase === 'incoming';
        pane.cav.style.setProperty('--tc', channels(tint));
        pane.cav.style.setProperty('--mc', channels(waiting ? tint : theme.mine));
        look().paintWash(pane.wash, theme, session.hue);
    }

    /* ---------- the trace of a finished call: the whole call from left to right ---------- */

    function wallClock(value) {
        const date = new Date(value || '');
        return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(view().lang(), { hour: '2-digit', minute: '2-digit' }).format(date);
    }

    function renderTrace(ui) {
        const session = ui.session;
        const pane = ui.el.pane;
        const result = session.result;
        pane.tstart.textContent = wallClock(result.answered_at || result.started_at);
        pane.tend.textContent = wallClock(result.ended_at);
        pane.trace.setAttribute('aria-label', ui.text('trace_label', 'Course of the call, {duration}', { duration: people().duration(result.seconds) }));
        drawTrace(ui);
    }

    function drawTrace(ui) {
        const session = ui.session;
        if (!session || !hasTrace(session)) return;
        const canvas = ui.el.pane.trace.querySelector('canvas');
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!width || !height) return;
        const theme = ui.theme();
        const key = [width, height, theme.light, theme.mine.join(), session.hue].join('|');
        if (canvas.sipDrawn === key) return;
        canvas.sipDrawn = key;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        const g = canvas.getContext('2d');
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
        const samples = session.trace.samples;
        const pitch = 4;
        const count = Math.floor((width + 1.5) / pitch);
        const left = (width - (count * pitch - 1.5)) / 2;
        const columns = [];
        for (let i = 0; i < count; i++) {
            const from = Math.floor(i * samples.length / count);
            const to = Math.max(from + 1, Math.floor((i + 1) * samples.length / count));
            let peakTheirs = 0;
            let peakMine = 0;
            let sumTheirs = 0;
            let sumMine = 0;
            let muted = 0;
            /* loudness of the stretch, leaning towards its peak, so that a long call keeps its rhythm */
            for (let j = from; j < to; j++) {
                const sample = samples[j];
                peakTheirs = Math.max(peakTheirs * 0.985, sample[0]);
                peakMine = Math.max(peakMine * 0.985, sample[1]);
                sumTheirs += sample[0];
                sumMine += sample[1];
                muted += sample[2] ? 1 : 0;
            }
            columns.push([peakTheirs * 0.45 + sumTheirs / (to - from) * 0.75, peakMine * 0.45 + sumMine / (to - from) * 0.75, muted > (to - from) / 2]);
        }
        /* the loudest stretch of the call fills the height, so a quiet line still draws a readable trace */
        const top = Math.max(0.25, ...columns.map(column => Math.max(column[0], column[1])));
        const middle = height / 2;
        const half = middle - 1;
        const css = (colour, alpha) => `rgba(${colour.map(value => Math.round(value * 255)).join(',')},${alpha})`;
        const side = (direction, colour) => {
            const gradient = g.createLinearGradient(0, middle + direction * 2, 0, middle + direction * half);
            gradient.addColorStop(0, css(colour, theme.light ? 0.72 : 0.62));
            gradient.addColorStop(1, css(colour, 1));
            return gradient;
        };
        const bar = (index, direction, value) => {
            const length = Math.max(2.5, Math.pow(Math.min(1, value), 1.15) * (half - 2));
            g.beginPath();
            g.roundRect(left + index * pitch, direction < 0 ? middle - 1.75 - length : middle + 1.75, 2.5, length, 1.25);
            g.fill();
        };
        g.fillStyle = side(-1, look().theirs(session.hue, theme));
        columns.forEach((column, i) => bar(i, -1, column[0] / top));
        g.fillStyle = side(1, theme.mine);
        columns.forEach((column, i) => { if (!column[2]) bar(i, 1, column[1] / top); });
        /* muted stretches: the own half is out, only quiet dots remain */
        canvas.style.color = 'var(--sip-track)';
        g.fillStyle = getComputedStyle(canvas).color;
        columns.forEach((column, i) => { if (column[2]) bar(i, 1, 0); });
    }

    /* ---------- opening, finishing, closing ---------- */

    function syncInert(ui) {
        const wide = view().isWide(ui);
        const covered = !!ui.session;
        const blocker = view().blockerOf(ui.state);
        const blocked = !!blocker && blocker.full;
        const sheet = !!ui.sheet;
        ui.el.dial.inert = covered || blocked || sheet;
        ui.el.list.inert = (covered && !wide) || blocked || sheet;
        ui.el.nav.inert = covered || blocked || sheet;
        ui.el.head.inert = (covered && !wide) || sheet;
        ui.el.block.inert = covered || sheet;
        ui.el.pane.call.inert = !covered || sheet;
        const held = document.activeElement;
        if (held && ui.el.root.contains(held) && held.closest('[inert]')) focusOn((blocked && !covered && ui.el.block.querySelector('a,button')) || ui.el.root);
    }

    /* Focus only moves within a phone that already has it: nothing is pulled away from another app. */
    const hasFocus = ui => ui.el.root.contains(document.activeElement);
    const focusOn = node => node && node.focus({ preventScroll: true });

    function focusForPhase(ui) {
        const pane = ui.el.pane;
        const phase = ui.session.phase;
        if (phase === 'incoming') focusOn(isRouted(ui) ? ui.el.root : pane.accept);
        else if (phase === 'failed') focusOn(pane.again);
        else if (phase === 'ended') focusOn(pane.done);
        else focusOn(pane.hang);
    }

    /* The portrait flies between the pressed avatar and the call, or back. */
    function hero(ui, fromRect, toNode, back, source) {
        if (!fromRect || !toNode || look().calmMotion()) return;
        const inner = ui.el.inner;
        const running = inner.querySelector('.sip-hero');
        const frame = inner.getBoundingClientRect();
        const start = running ? running.getBoundingClientRect() : fromRect;
        const end = toNode.getBoundingClientRect();
        if (running) running.remove();
        if (!start.width || !end.width) return;
        /* a scaled gadget measures in screen pixels */
        const scale = inner.offsetWidth ? frame.width / inner.offsetWidth : 1;
        const cav = ui.el.pane.cav;
        const flyer = cav.cloneNode(true);
        flyer.className = 'sip-av sip-hero' + (cav.classList.contains('is-unknown') ? ' is-unknown' : '');
        Object.assign(flyer.style, {
            left: (end.left - frame.left) / scale + 'px', top: (end.top - frame.top) / scale + 'px',
            width: end.width / scale + 'px', height: end.height / scale + 'px',
            fontSize: end.width / scale * 0.3 + 'px', fontWeight: 500, transform: 'none'
        });
        inner.append(flyer);
        ui.flyer = flyer;
        toNode.style.visibility = 'hidden';
        if (source) source.style.visibility = 'hidden';
        /* the corona arrives with the portrait, never ahead of it */
        if (!back) toNode.parentElement.querySelector('canvas')?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.28 }, { opacity: 1 }], { duration: 460, easing: 'ease-out' });
        const ratio = start.width / end.width;
        const dx = ((start.left + start.width / 2) - (end.left + end.width / 2)) / scale;
        const dy = ((start.top + start.height / 2) - (end.top + end.height / 2)) / scale;
        const flight = flyer.animate([{ transform: `translate(${dx}px,${dy}px) scale(${ratio})` }, { transform: 'none' }], { duration: back ? 280 : 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
        const land = () => {
            flyer.remove();
            if (ui.flyer === flyer) toNode.style.visibility = '';
            if (source) source.style.visibility = '';
        };
        flight.finished.then(land, land);
    }

    function openSession(ui, atMount) {
        const state = ui.state;
        const call = state.call;
        const pane = ui.el.pane;
        const focused = hasFocus(ui);
        view().closeMenu(ui, false);
        ui.closeSheet();
        ui.session = {
            id: (call && call.id) || '',
            remote: (call && call.remote_party) || (state.dialing && state.dialing.target) || '',
            staleKey: resultKey(state.lastCall),
            phase: '', result: null, trace: null, keypad: false, audio: null, digits: '', own: false,
            left: DONE_SECONDS, hue: UNKNOWN_HUE, ringSince: performance.now(), source: ui.flight
        };
        ui.flight = null;
        pane.trace.querySelector('canvas').sipDrawn = '';
        /* the number has been used: the field is free for the next one */
        if (ui.pending === 'dial') {
            ui.target = '';
            ui.from = '';
        }
        ui.session.phase = phaseOf(ui);
        ui.anim.fade = atMount && call && call.state === 'active' ? 1 : 0;
        ui.anim.muted = atMount && state.muted ? 1 : 0;
        clearTimeout(ui.auraTimer);
        pane.call.classList.add('is-open');
        ui.el.inner.classList.add('is-in-call');
        syncInert(ui);
        render(ui);
        if (!ui.aura) ui.aura = new (look().Aura)(pane.aurabox, { name: () => pane.cname });
        const source = ui.session.source;
        if (source && !atMount) hero(ui, source.rect, pane.cav, false, source.node);
        if (focused && !atMount) focusForPhase(ui);
    }

    function finish(ui, last) {
        const session = ui.session;
        const focused = hasFocus(ui);
        view().closeMenu(ui, false);
        session.result = last;
        session.resultKey = resultKey(last);
        session.id = last.id || session.id;
        session.remote = last.remote_party || session.remote;
        session.keypad = false;
        session.audio = null;
        session.phase = phaseOf(ui);
        ui.el.pane.trace.querySelector('canvas').sipDrawn = '';
        const trace = runtime().getTrace?.();
        session.trace = trace && Array.isArray(trace.samples) ? { step: trace.step, samples: trace.samples.slice() } : null;
        render(ui);
        if (focused) focusForPhase(ui);
        if (session.own && beepedEnd !== session.resultKey) {
            beepedEnd = session.resultKey;
            ui.beep([425], 0.18, 0.03, 0);
            ui.beep([425], 0.18, 0.03, 0.3);
        }
    }

    function sourceNode(ui, source) {
        if (!source) return null;
        if (source.node && source.node.isConnected) return source.node;
        if (!source.key) return null;
        const holder = Array.from(ui.el.root.querySelectorAll('[data-sip-focus]')).find(node => node.dataset.sipFocus === source.key);
        if (!holder) return null;
        return (holder.closest('.sip-item') || holder).querySelector('.sip-av');
    }

    function close(ui) {
        const session = ui.session;
        if (!session) return;
        const pane = ui.el.pane;
        const focused = pane.call.contains(document.activeElement);
        const source = sourceNode(ui, session.source);
        if (source && source.offsetParent) hero(ui, pane.cav.getBoundingClientRect(), source, true, null);
        ui.session = null;
        view().closeMenu(ui, false);
        pane.call.classList.remove('is-open', 'is-kp', 'is-keys', 'is-audio', 'is-muted');
        ui.el.inner.classList.remove('is-in-call');
        /* the light stays while the pane fades out */
        clearTimeout(ui.auraTimer);
        ui.auraTimer = setTimeout(() => destroyAura(ui), 320);
        ui.renderViews();
        syncInert(ui);
        if (!focused) return;
        const holder = source && source.closest('.sip-fav,.sip-match,.sip-item');
        if (holder) focusOn(holder.matches('.sip-item') ? holder.querySelector('.sip-name') : holder);
        else if (ui.view === 'keypad' && !ui.gadget && window.matchMedia('(hover: hover)').matches && !view().blockerOf(ui.state)) focusOn(ui.el.number);
        else focusOn(ui.el.root);
    }

    function destroyAura(ui) {
        clearTimeout(ui.auraTimer);
        if (ui.aura) ui.aura.destroy();
        ui.aura = null;
    }

    /* Brings the pane in line with the runtime state. */
    function sync(ui, atMount) {
        if (ui.holdCall) return;
        const state = ui.state;
        const call = state.call;
        const session = ui.session;
        const last = state.lastCall;
        if (call) {
            if (!session || session.result || (session.id && session.id !== call.id)) openSession(ui, atMount);
            const current = ui.session;
            current.id = call.id;
            current.remote = call.remote_party || current.remote;
            if (!state.observer && state.mediaOwned) current.own = true;
        } else if (state.dialing) {
            if (!session || session.result || session.id) openSession(ui, atMount);
        } else if (session) {
            const mine = last && resultKey(last) !== session.staleKey && (!session.id || !last.id || last.id === session.id);
            if (session.result) {
                if (resultKey(last) !== session.resultKey) close(ui);
                else render(ui);
            } else if (mine && ['ended', 'cancelled', 'failed'].includes(last.outcome)) {
                finish(ui, last);
            } else {
                close(ui);
            }
            return;
        } else {
            return;
        }
        const active = ui.session;
        const before = active.phase;
        const focused = hasFocus(ui);
        active.phase = phaseOf(ui);
        if (before !== active.phase) {
            active.ringSince = performance.now();
            if (active.phase !== 'active') active.keypad = false;
        }
        render(ui);
        if (before && before !== active.phase && focused && !ui.sheet) focusForPhase(ui);
    }

    /* ---------- audio panel ---------- */

    function closeAudio(ui, restore) {
        const session = ui.session;
        if (!session || !session.audio) return false;
        const pane = ui.el.pane;
        const button = session.audio === 'volume' ? pane.volbtn : pane.audiobtn;
        const inside = pane.panel.contains(document.activeElement);
        session.audio = null;
        render(ui);
        if (restore && inside) focusOn(button);
        return true;
    }

    function toggleAudio(ui, kind) {
        const session = ui.session;
        if (!session || session.result || isObserver(ui)) return;
        if (session.audio === kind) {
            closeAudio(ui, true);
            return;
        }
        session.audio = kind;
        session.keypad = false;
        render(ui);
        const panel = ui.el.pane.panel;
        if (kind === 'volume') {
            focusOn(panel.querySelector('[data-sip-phone="volume"]'));
        } else {
            const checked = panel.querySelector('.sip-opt[aria-checked="true"]');
            focusOn(checked && checked.offsetParent ? checked : panel.querySelector('.sip-select'));
        }
        kick(ui);
    }

    /* ---------- microphone test in the settings sheet ---------- */

    function setMicTest(ui, on) {
        const running = ui.micTest;
        ui.micTest = null;
        if (running) {
            running.handle?.stop();
            running.aura?.destroy();
        }
        if (!ui.sheet) return;
        const button = ui.sheet.node.querySelector('[data-sip-phone-action="mic-test"]');
        const wrap = ui.sheet.node.querySelector('.sip-micwrap');
        const meter = ui.sheet.node.querySelector('.sip-meter i');
        const show = active => {
            button.setAttribute('aria-pressed', String(active));
            button.textContent = active ? ui.text('mic_test_stop', 'Stop') : ui.text('mic_test', 'Test');
            wrap.hidden = !active;
        };
        show(false);
        meter.style.transform = '';
        if (!on || !runtime().startMicTest) return;
        const test = { handle: null, aura: null, level: 0 };
        ui.micTest = test;
        show(true);
        const failed = error => {
            if (ui.micTest !== test) return;
            setMicTest(ui, false);
            ui.fail(error);
        };
        let started;
        try {
            started = runtime().startMicTest();
        } catch (error) {
            failed(error);
            return;
        }
        Promise.resolve(started).then(handle => {
            if (ui.micTest !== test || ui.disposed) {
                handle?.stop();
                return;
            }
            test.handle = handle;
            test.aura = new (look().Aura)(wrap.querySelector('.sip-aurabox'), {});
            ui.anim.fade = 1;
            kick(ui);
        }, failed);
    }

    /* ---------- animation: runs only while something moves and can be seen ---------- */

    function visible(ui) {
        const root = ui.el.root;
        if (!root.isConnected || document.hidden) return false;
        if (root.checkVisibility) return root.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true });
        return root.getClientRects().length > 0;
    }

    function needsLoop(ui) {
        if (ui.micTest && ui.micTest.handle) return true;
        const session = ui.session;
        return !!session && (session.phase !== 'failed' || ui.anim.fade > 0);
    }

    function levelsOf(ui) {
        const session = ui.session;
        const call = ui.state.call;
        if (!session || session.phase !== 'active' || !call || call.state !== 'active') return { theirs: 0, mine: 0 };
        return runtime().getLevels?.() || { theirs: 0, mine: 0 };
    }

    function advance(ui, dt, elapsed) {
        const anim = ui.anim;
        anim.time += dt;
        anim.drift += dt * (look().calmMotion() ? 0.25 : 1);
        const session = ui.session;
        if (!session) return;
        const over = session.phase === 'ended' || session.phase === 'failed';
        anim.fade = over ? Math.max(0, anim.fade - dt / 0.7) : Math.min(1, anim.fade + dt / 0.25);
        anim.muted += ((ui.state.muted ? 1 : 0) - anim.muted) * Math.min(1, dt / 0.08);
        if (session.phase !== 'ended') return;
        const ends = ui.el.pane.ends;
        /* the countdown waits under the pointer and under the keyboard focus */
        if (ends.matches(':hover') || ends.querySelector(':focus-visible')) return;
        session.left -= elapsed;
        ui.el.pane.doneBar.style.transform = `scaleX(${Math.max(0, session.left / DONE_SECONDS)})`;
        if (session.left <= 0) ui.expireResult();
    }

    function paintCall(ui) {
        const session = ui.session;
        if (!session || !ui.aura) return;
        const L = look();
        const anim = ui.anim;
        const state = ui.state;
        const theme = ui.theme();
        const still = L.calmMotion();
        const phase = session.phase;
        const waiting = phase === 'out' || phase === 'incoming';
        const ringing = phase === 'incoming' || (phase === 'out' && !!state.call && state.call.state === 'ringing');
        const period = phase === 'out' ? 5 : 1.8;
        const age = Math.max(0, (performance.now() - (state.ringStartedAt || session.ringSince)) / 1000);
        const tint = L.theirs(session.hue, theme);
        const levels = levelsOf(ui);
        /* Reduced motion: the aura stays a live display of the voices, that is information. It breathes in a small range,
           drifts at a quarter of the speed, and a ring tone swells and fades in place instead of sending waves out. */
        const damp = value => (still ? value * 0.6 : value);
        const rest = still && ringing ? L.swell(age, period) : 0.14;
        const theirs = waiting ? rest : damp(levels.theirs);
        const mine = waiting ? rest : damp(levels.mine);
        ui.aura.draw({
            time: anim.drift + 3, light: theme.light ? 1 : 0, muted: anim.muted, fade: anim.fade,
            theirCol: tint, mineCol: waiting ? tint : theme.mine, midCol: waiting ? tint : L.middle(session.hue, theme),
            ringing, ring: !ringing ? 0 : still ? 0.55 : L.ringPhase(age, period), theirs, mine
        });
        /* the portrait is lit by the aura: their colour from above, the own from below, as strong as the voices */
        const lit = phase === 'active' || waiting ? anim.fade : anim.fade * 0.6;
        const top = waiting ? (ringing ? 0.55 : 0.35) : 0.25 + 0.75 * theirs;
        const bottom = waiting ? (ringing ? 0.55 : 0.35) : (0.25 + 0.75 * mine * (1 - anim.muted)) * (1 - anim.muted);
        ui.el.pane.cav.style.setProperty('--rt', (top * lit).toFixed(3));
        ui.el.pane.cav.style.setProperty('--rm', (bottom * lit).toFixed(3));
        if (phase === 'active') renderTimer(ui);
    }

    function paintMicTest(ui) {
        const test = ui.micTest;
        if (!test || !test.aura || !ui.sheet) return;
        if (test.handle.running && !test.handle.running()) {
            setMicTest(ui, false);
            return;
        }
        const theme = ui.theme();
        const level = Math.max(0, Math.min(1, Number(test.handle.level()) || 0));
        const shown = look().calmMotion() ? level * 0.6 : level;
        test.aura.draw({
            time: ui.anim.drift + 3, ring: 0, muted: 0, light: theme.light ? 1 : 0, fade: 1,
            theirs: shown, mine: shown, theirCol: theme.mine, mineCol: theme.mine, midCol: theme.mine
        });
        ui.sheet.node.querySelector('.sip-meter i').style.transform = `translateX(${level * 100 - 101}%)`;
    }

    function frame(ui, now) {
        const anim = ui.anim;
        anim.frame = 0;
        if (ui.disposed) return;
        const elapsed = Math.min(0.5, Math.max(0, (now - anim.last) / 1000) || 0.016);
        const dt = Math.min(0.05, elapsed);
        anim.last = now;
        advance(ui, dt, elapsed);
        paintCall(ui);
        paintMicTest(ui);
        schedule(ui);
    }

    function schedule(ui) {
        const anim = ui.anim;
        if (ui.disposed || anim.frame || !needsLoop(ui)) return;
        clearTimeout(anim.wait);
        /* a hidden phone only looks again now and then */
        if (!visible(ui)) anim.wait = setTimeout(() => kick(ui), 500);
        else anim.frame = requestAnimationFrame(now => frame(ui, now));
    }

    function kick(ui) {
        if (ui.anim.frame) return;
        ui.anim.last = performance.now();
        schedule(ui);
    }

    function dispose(ui) {
        cancelAnimationFrame(ui.anim.frame);
        clearTimeout(ui.anim.wait);
        ui.anim.frame = 0;
        setMicTest(ui, false);
        destroyAura(ui);
    }

    window.SipPhoneCall = {
        markup, collect, sync, render, close, syncInert, isRouted, isObserver, toggleAudio, closeAudio,
        setMicTest, drawTrace, visible, kick, dispose
    };
})();
