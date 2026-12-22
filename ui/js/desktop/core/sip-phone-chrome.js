    /* SIP phone outside its window: the incoming-call card on the desktop and the running-call pill in the taskbar.
       A fragment of the main bundle; sip-phone-runtime.js calls showSIPPhoneIncomingNotice,
       removeSIPPhoneIncomingNotice and renderSIPPhoneShellChrome. */
    const sipPhoneChrome = {
        card: null,
        pill: null,
        frame: 0,
        last: 0,
        lastPillDraw: 0,
        drift: 0,
        unwatch: null,
        contactsRequested: false
    };

    function sipPhoneChromeAction(run) {
        return Promise.resolve().then(run).catch(error => {
            showDesktopNotification({ title: sipPhoneText('app_name', 'Phone'), message: error.message });
        });
    }

    /* who the other side is: name, the line below it and the portrait */
    function sipPhoneChromeParty(remoteParty) {
        const people = window.SipPhonePeople;
        const described = people.describe(remoteParty);
        const number = described.number;
        const party = described.known && described.initials ? { hue: described.hue, initials: described.initials } : null;
        let detail = '';
        if (described.known) {
            const kind = described.kind === 'mobile' ? sipPhoneText('mobile_label', 'Mobile') : sipPhoneText('phone_label', 'Phone');
            detail = kind + ' · ' + number;
        } else if (number) {
            detail = sipPhoneText('unknown_number', 'Unknown number');
        }
        return {
            name: described.name || sipPhoneText('unknown_party', 'Unknown caller'),
            detail,
            party,
            hue: party ? party.hue : 250
        };
    }

    /* A call may arrive before any phone window has loaded the contacts: fetch them once. */
    function ensureSIPPhoneContacts() {
        const people = window.SipPhonePeople;
        if (sipPhoneChrome.contactsRequested || people.knownPeople().some(person => !person.only)) return;
        sipPhoneChrome.contactsRequested = true;
        Promise.resolve()
            .then(() => api('/api/desktop/integrations/contacts'))
            .then(response => {
                people.remember(Array.isArray(response) ? response : (response && response.contacts) || [], sipPhonePreferences().favorites);
                if (sipPhoneChrome.card) fillSIPPhoneCard(sipPhoneChrome.card);
                if (sipPhoneChrome.pill) fillSIPPhonePill(sipPhoneChrome.pill);
            })
            /* the number stays; the next call tries again */
            .catch(() => { sipPhoneChrome.contactsRequested = false; });
    }

    function setSIPPhoneText(node, value) {
        if (node.textContent !== value) node.textContent = value;
    }

    function setSIPPhoneAttribute(node, name, value) {
        if (node.getAttribute(name) !== value) node.setAttribute(name, value);
    }

    /* replaces the portrait only when the person changed, so the aura around it stays untouched */
    function setSIPPhoneAvatar(view, box, party) {
        const markup = window.SipPhoneLook.avatar(party);
        if (view.avatar === markup) return;
        view.avatar = markup;
        const previous = box.querySelector('.sip-av');
        if (previous) previous.remove();
        box.insertAdjacentHTML('beforeend', markup);
    }

    function paintSIPPhoneChromeTheme(view) {
        const look = window.SipPhoneLook;
        view.theme = look.theme(view.node);
        view.theirs = look.theirs(view.hue, view.theme);
        view.middle = look.middle(view.hue, view.theme);
    }

    function watchSIPPhoneChromeTheme() {
        if (sipPhoneChrome.unwatch) return;
        sipPhoneChrome.unwatch = window.SipPhoneLook.watchTheme(() => {
            if (sipPhoneChrome.card) paintSIPPhoneChromeTheme(sipPhoneChrome.card);
            if (sipPhoneChrome.pill) paintSIPPhoneChromeTheme(sipPhoneChrome.pill);
        });
    }

    /* ---------- incoming card ---------- */

    function fillSIPPhoneCard(view) {
        const party = sipPhoneChromeParty(view.call.remote_party);
        setSIPPhoneText(view.name, party.name);
        setSIPPhoneAttribute(view.name, 'title', party.name);
        setSIPPhoneText(view.detail, party.detail);
        setSIPPhoneAvatar(view, view.box, party.party);
        view.hue = party.hue;
        paintSIPPhoneChromeTheme(view);
    }

    function showSIPPhoneIncomingNotice(call) {
        removeSIPPhoneIncomingNotice();
        sipPhoneShellState.incomingNoticeCallID = call.id;
        const look = window.SipPhoneLook;
        const title = sipPhoneText('incoming_title', 'Incoming call');
        const answer = sipPhoneText('answer', 'Answer');
        const reject = sipPhoneText('reject', 'Reject');
        const node = document.createElement('section');
        node.id = 'vd-sip-incoming';
        node.className = 'vd-sip-incoming';
        node.setAttribute('role', 'dialog');
        node.setAttribute('aria-label', title);
        node.setAttribute('aria-live', 'assertive');
        node.innerHTML = `
            <div class="sip-aurabox"></div>
            <div class="sip-t">
                <b class="sip-kname"></b>
                <small class="sip-knr"></small>
                <button type="button" class="sip-kopen" data-sip-notice="open">${esc(sipPhoneText('open_phone', 'Open Phone'))}</button>
            </div>
            <button type="button" class="sip-round sip-no" data-sip-notice="reject" aria-label="${esc(reject)}" title="${esc(reject)}">${look.icon('hang')}</button>
            <button type="button" class="sip-round sip-yes" data-sip-notice="answer" aria-label="${esc(answer)}" title="${esc(answer)}">${look.icon('phone')}</button>`;
        document.body.appendChild(node);
        const view = {
            node,
            call,
            box: node.querySelector('.sip-aurabox'),
            name: node.querySelector('.sip-kname'),
            detail: node.querySelector('.sip-knr'),
            avatar: '',
            aura: null,
            hue: 250,
            busy: false,
            shownAt: performance.now(),
            ringStartedAt: 0
        };
        sipPhoneChrome.card = view;
        fillSIPPhoneCard(view);
        view.aura = new look.Aura(view.box, { max: 22 });

        const accept = node.querySelector('[data-sip-notice="answer"]');
        /* one action per card: a second click while it runs does nothing */
        const act = (button, run) => {
            if (view.busy) return;
            view.busy = true;
            button.setAttribute('aria-busy', 'true');
            sipPhoneChromeAction(run).then(() => {
                view.busy = false;
                button.removeAttribute('aria-busy');
            });
        };
        accept.addEventListener('click', () => act(accept, () => window.SipPhoneRuntime.answer(call.id)));
        const decline = node.querySelector('[data-sip-notice="reject"]');
        decline.addEventListener('click', () => act(decline, () => window.SipPhoneRuntime.reject(call.id)));
        node.querySelector('[data-sip-notice="open"]').addEventListener('click', () => openApp('sip-phone'));

        ensureSIPPhoneContacts();
        watchSIPPhoneChromeTheme();
        kickSIPPhoneChrome();
    }

    function removeSIPPhoneIncomingNotice() {
        const view = sipPhoneChrome.card;
        sipPhoneChrome.card = null;
        if (view && view.aura) view.aura.destroy();
        const node = document.getElementById('vd-sip-incoming');
        if (node) node.remove();
        sipPhoneShellState.incomingNoticeCallID = '';
        settleSIPPhoneChrome();
    }

    /* ---------- taskbar pill ---------- */

    function createSIPPhonePill() {
        const look = window.SipPhoneLook;
        const hangup = sipPhoneText('hangup', 'Hang up');
        const node = document.createElement('div');
        node.id = 'vd-sip-call-pill';
        node.className = 'vd-sip-call-pill';
        node.setAttribute('role', 'group');
        node.innerHTML = `
            <button type="button" class="sip-popen" data-sip-pill="open">
                <span class="sip-mini" aria-hidden="true"></span>
                <span class="sip-pname"></span>
                <span class="sip-tm"></span>
            </button>
            <button type="button" class="sip-x" data-sip-pill="hangup" aria-label="${esc(hangup)}" title="${esc(hangup)}">${look.icon('hang')}</button>`;
        const view = {
            node,
            call: null,
            muted: false,
            open: node.querySelector('[data-sip-pill="open"]'),
            box: node.querySelector('.sip-mini'),
            name: node.querySelector('.sip-pname'),
            time: node.querySelector('.sip-tm'),
            avatar: '',
            aura: null,
            hue: 250,
            busy: false,
            answeredAt: NaN,
            shownAt: performance.now(),
            ringStartedAt: 0
        };
        view.open.addEventListener('click', () => openApp('sip-phone'));
        const end = node.querySelector('[data-sip-pill="hangup"]');
        end.addEventListener('click', () => {
            if (view.busy) return;
            view.busy = true;
            end.setAttribute('aria-busy', 'true');
            const call = view.call;
            const waiting = call && call.direction === 'inbound' && call.state === 'ringing'
                && (sipPhoneShellState.appState || {}).inbound_route === 'manual';
            sipPhoneChromeAction(() => (waiting ? window.SipPhoneRuntime.reject(call.id) : window.SipPhoneRuntime.hangup())).then(() => {
                view.busy = false;
                end.removeAttribute('aria-busy');
            });
        });
        return view;
    }

    function updateSIPPhonePillClock(view) {
        const call = view.call;
        const running = call.state === 'active' && Number.isFinite(view.answeredAt);
        const text = running
            ? window.SipPhonePeople.clock((Date.now() - view.answeredAt) / 1000)
            : sipPhoneCallStateLabel(call);
        setSIPPhoneText(view.time, text);
        view.time.classList.toggle('is-state', !running);
    }

    function fillSIPPhonePill(view) {
        const party = sipPhoneChromeParty(view.call.remote_party);
        setSIPPhoneText(view.name, party.name);
        const label = sipPhoneText('pill_open', 'Open the call with {name}', { name: party.name });
        setSIPPhoneAttribute(view.open, 'aria-label', label);
        setSIPPhoneAttribute(view.open, 'title', label);
        setSIPPhoneAttribute(view.node, 'aria-label', sipPhoneCallStateLabel(view.call) + ': ' + party.name);
        setSIPPhoneAvatar(view, view.box, party.party);
        view.hue = party.hue;
        paintSIPPhoneChromeTheme(view);
        updateSIPPhonePillClock(view);
    }

    function removeSIPPhoneCallPill() {
        const view = sipPhoneChrome.pill;
        sipPhoneChrome.pill = null;
        if (view && view.aura) view.aura.destroy();
        const node = document.getElementById('vd-sip-call-pill');
        if (node) node.remove();
        settleSIPPhoneChrome();
    }

    function renderSIPPhoneShellChrome(snapshot) {
        const card = sipPhoneChrome.card;
        if (card) card.ringStartedAt = snapshot.ringStartedAt || card.ringStartedAt;
        const taskbarSystem = document.querySelector('.vd-taskbar-system');
        if (!taskbarSystem) return;
        const call = snapshot.call;
        if (!call) {
            if (sipPhoneChrome.pill) removeSIPPhoneCallPill();
            return;
        }
        let view = sipPhoneChrome.pill;
        if (!view) view = sipPhoneChrome.pill = createSIPPhonePill();
        const added = !view.node.isConnected;
        if (added) taskbarSystem.insertBefore(view.node, taskbarSystem.firstChild);
        view.call = call;
        view.muted = !!snapshot.muted;
        view.answeredAt = call.answered_at ? Date.parse(call.answered_at) : NaN;
        view.ringStartedAt = snapshot.ringStartedAt || 0;
        view.node.classList.toggle('is-ringing', call.state === 'ringing');
        fillSIPPhonePill(view);
        if (!view.aura) view.aura = new (window.SipPhoneLook.Aura)(view.box, { scale: 1.3, max: 14 });
        ensureSIPPhoneContacts();
        watchSIPPhoneChromeTheme();
        kickSIPPhoneChrome();
    }

    /* ---------- the light around both portraits ---------- */

    function lightSIPPhonePortrait(box, colour, strength) {
        const portrait = box.querySelector('.sip-av');
        if (!portrait) return;
        const channels = colour.map(value => Math.round(value * 255)).join(' ');
        portrait.style.setProperty('--tc', channels);
        portrait.style.setProperty('--mc', channels);
        portrait.style.setProperty('--rt', strength);
        portrait.style.setProperty('--rm', strength);
    }

    function drawSIPPhoneCard(view, now) {
        const look = window.SipPhoneLook;
        const still = look.calmMotion();
        const seconds = Math.max(0, (now - (view.ringStartedAt || view.shownAt)) / 1000);
        const rest = still ? look.swell(seconds, 1.8) : 0.16;
        const colour = view.theirs;
        lightSIPPhonePortrait(view.box, colour, '0.500');
        view.aura.draw({
            time: sipPhoneChrome.drift + 3, light: view.theme.light ? 1 : 0, muted: 0, fade: 1,
            theirCol: colour, mineCol: colour, midCol: colour,
            theirs: rest, mine: rest,
            ringing: true, ring: still ? 0.55 : look.ringPhase(seconds, 1.8)
        });
    }

    function drawSIPPhonePill(view, now) {
        const look = window.SipPhoneLook;
        const still = look.calmMotion();
        const call = view.call;
        const base = { time: sipPhoneChrome.drift + 3, light: view.theme.light ? 1 : 0, fade: 1 };
        updateSIPPhonePillClock(view);
        if (call.state === 'ringing') {
            const period = call.direction === 'outbound' ? 5 : 1.8;
            const seconds = Math.max(0, (now - (view.ringStartedAt || view.shownAt)) / 1000);
            const rest = still ? look.swell(seconds, period) : 0.14;
            const colour = view.theirs;
            view.aura.draw(Object.assign(base, {
                muted: 0, theirCol: colour, mineCol: colour, midCol: colour, theirs: rest, mine: rest,
                ringing: true, ring: still ? 0.55 : look.ringPhase(seconds, period)
            }));
            return;
        }
        const runtime = window.SipPhoneRuntime;
        const levels = (call.state === 'active' && runtime && runtime.getLevels && runtime.getLevels()) || { theirs: 0, mine: 0 };
        /* reduced motion: still a live display of the voices, in a small range */
        const level = value => (still ? value * 0.6 : value);
        view.aura.draw(Object.assign(base, {
            muted: view.muted ? 1 : 0,
            theirCol: view.theirs, mineCol: view.theme.mine, midCol: view.middle,
            theirs: 0.25 + 0.75 * level(levels.theirs), mine: 0.25 + 0.75 * level(levels.mine),
            ringing: false, ring: 0
        }));
    }

    function sipPhoneChromeFrame(now) {
        sipPhoneChrome.frame = 0;
        const { card, pill } = sipPhoneChrome;
        if (!card && !pill) return;
        const look = window.SipPhoneLook;
        const dt = Math.min(0.05, Math.max(0, (now - sipPhoneChrome.last) / 1000));
        sipPhoneChrome.last = now;
        sipPhoneChrome.drift += dt * (look.calmMotion() ? 0.25 : 1);
        if (card && card.aura) drawSIPPhoneCard(card, now);
        /* the pill is tiny: 30 frames a second are plenty */
        if (pill && pill.aura && pill.node.isConnected && now - sipPhoneChrome.lastPillDraw >= 30) {
            sipPhoneChrome.lastPillDraw = now;
            drawSIPPhonePill(pill, now);
        }
        sipPhoneChrome.frame = requestAnimationFrame(sipPhoneChromeFrame);
    }

    function kickSIPPhoneChrome() {
        if (sipPhoneChrome.frame) return;
        sipPhoneChrome.last = performance.now();
        sipPhoneChrome.frame = requestAnimationFrame(sipPhoneChromeFrame);
    }

    /* nothing left to show: no loop, no theme observer */
    function settleSIPPhoneChrome() {
        if (sipPhoneChrome.card || sipPhoneChrome.pill) return;
        if (sipPhoneChrome.frame) cancelAnimationFrame(sipPhoneChrome.frame);
        sipPhoneChrome.frame = 0;
        if (sipPhoneChrome.unwatch) sipPhoneChrome.unwatch();
        sipPhoneChrome.unwatch = null;
    }
