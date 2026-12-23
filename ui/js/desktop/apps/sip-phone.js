(function () {
    'use strict';

    const instances = new Map();
    const GADGET_WINDOW = 'sip-phone-gadget';
    const SEEN_KEY = 'aurago.sip-phone.recents-seen.v1';
    const MAX_TARGET = 40;
    const DOUBLE_PRESS_MS = 600;
    const dtmfFrequencies = {
        1: [697, 1209], 2: [697, 1336], 3: [697, 1477],
        4: [770, 1209], 5: [770, 1336], 6: [770, 1477],
        7: [852, 1209], 8: [852, 1336], 9: [852, 1477],
        '*': [941, 1209], 0: [941, 1336], '#': [941, 1477]
    };

    const view = () => window.SipPhoneView;
    const calls = () => window.SipPhoneCall;
    const look = () => window.SipPhoneLook;
    const people = () => window.SipPhonePeople;
    const runtime = () => window.SipPhoneRuntime;

    function launchDial(context) {
        return context && typeof context.dial === 'string' ? context.dial.trim() : '';
    }

    const alive = ui => !ui.disposed && instances.get(ui.windowId) === ui;

    function fail(ui, error) {
        if (alive(ui)) view().toast(ui, (error && error.message) || String(error));
    }

    /* Runtime actions may throw or reject; either way the reason ends up in the phone's toast. */
    function run(ui, action) {
        try {
            const result = action();
            if (result && typeof result.catch === 'function') result.catch(error => fail(ui, error));
        } catch (error) {
            fail(ui, error);
        }
    }

    /* ---------- key tones ---------- */

    function ensureToneContext(ui) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass || ui.disposed) return null;
        if (!ui.toneContext) {
            try {
                ui.toneContext = new AudioContextClass();
            } catch (_) {
                return null;
            }
        }
        if (ui.toneContext.state === 'suspended') ui.toneContext.resume().catch(() => {});
        return ui.toneContext;
    }

    function playTone(ui, frequencies, gainValue) {
        const context = ensureToneContext(ui);
        if (!context) return null;
        const gain = context.createGain();
        gain.gain.setValueAtTime(0, context.currentTime);
        gain.gain.linearRampToValueAtTime(gainValue, context.currentTime + 0.006);
        gain.connect(context.destination);
        const oscillators = frequencies.map(frequency => {
            const oscillator = context.createOscillator();
            oscillator.type = 'sine';
            oscillator.frequency.value = frequency;
            oscillator.connect(gain);
            oscillator.start();
            return oscillator;
        });
        return { gain, oscillators, timeout: null, startedAt: context.currentTime };
    }

    function stopKeyTone(ui, expected) {
        const tone = ui.keyTone;
        const context = ui.toneContext;
        if (!tone || (expected && tone !== expected) || !context) return;
        ui.keyTone = null;
        clearTimeout(tone.timeout);
        const stopAt = Math.max(context.currentTime + 0.02, tone.startedAt + 0.07);
        tone.gain.gain.cancelScheduledValues(context.currentTime);
        tone.gain.gain.setValueAtTime(tone.gain.gain.value, context.currentTime);
        tone.gain.gain.linearRampToValueAtTime(0, stopAt);
        tone.oscillators.forEach(oscillator => {
            try {
                oscillator.stop(stopAt + 0.02);
            } catch (_) {}
        });
    }

    function startKeyTone(ui, key, length) {
        const frequencies = dtmfFrequencies[key];
        if (!frequencies) return;
        stopKeyTone(ui);
        const tone = playTone(ui, frequencies, 0.16);
        if (!tone) return;
        ui.keyTone = tone;
        tone.timeout = setTimeout(() => stopKeyTone(ui, tone), length || 650);
    }

    /* a short two-sided signal, scheduled ahead: the end of an own call */
    function beep(ui, frequencies, seconds, gainValue, delay) {
        const context = ensureToneContext(ui);
        if (!context) return;
        const start = context.currentTime + delay;
        const gain = context.createGain();
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(gainValue, start + 0.008);
        gain.gain.setValueAtTime(gainValue, start + seconds - 0.02);
        gain.gain.linearRampToValueAtTime(0, start + seconds);
        gain.connect(context.destination);
        frequencies.forEach(frequency => {
            const oscillator = context.createOscillator();
            oscillator.frequency.value = frequency;
            oscillator.connect(gain);
            oscillator.start(start);
            oscillator.stop(start + seconds + 0.02);
        });
    }

    /* ---------- missed badge ---------- */

    function seenMissed(ui) {
        try {
            return Math.max(ui.seenAt, Number(localStorage.getItem(SEEN_KEY)) || 0);
        } catch (_) {
            return ui.seenAt;
        }
    }

    function markMissedSeen(ui, time) {
        ui.seenAt = time;
        try {
            localStorage.setItem(SEEN_KEY, String(time));
        } catch (_) {}
    }

    /* ---------- rendering ---------- */

    function rebuildPeople(ui) {
        const favorites = view().favoritesOf(ui.state);
        const signature = ui.contactsVersion + '|' + JSON.stringify(favorites);
        if (signature === ui.peopleSignature) return;
        ui.peopleSignature = signature;
        ui.people = people().build(ui.contacts, favorites);
        if (ui.contactsLoaded) people().remember(ui.contacts, favorites);
    }

    function renderViews(ui) {
        rebuildPeople(ui);
        view().renderShell(ui);
        view().renderDial(ui);
        view().renderFavorites(ui);
        view().renderList(ui);
    }

    function syncRetryTimer(ui) {
        const wanted = view().renderRetry(ui) > 0;
        if (wanted && !ui.retryTimer) {
            ui.retryTimer = setInterval(() => syncRetryTimer(ui), 1000);
        } else if (!wanted && ui.retryTimer) {
            clearInterval(ui.retryTimer);
            ui.retryTimer = null;
        }
    }

    /* A new runtime error is told once; the call pane shows its own. */
    function reportError(ui) {
        const message = ui.state.error || '';
        if (message === ui.lastError) return;
        ui.lastError = message;
        const covered = view().blockerOf(ui.state);
        if (message && !ui.session && !(covered && covered.full)) view().toast(ui, message);
    }

    function render(ui, snapshot, atMount) {
        if (ui.disposed || !ui.host.isConnected) return;
        if (snapshot) ui.state = snapshot;
        const callID = ui.state.call ? ui.state.call.id : '';
        /* a call that arrives takes the whole phone */
        if (callID && callID !== ui.callID) closeSheet(ui);
        ui.callID = callID;
        renderViews(ui);
        calls().sync(ui, atMount);
        /* a call that was just taken up has emptied the field */
        view().renderDial(ui);
        view().updateSheet(ui);
        calls().syncInert(ui);
        syncRetryTimer(ui);
        reportError(ui);
        calls().kick(ui);
    }

    const refresh = ui => render(ui, runtime().getState());

    /* ---------- contacts ---------- */

    async function loadContacts(ui) {
        const request = ++ui.contactsRequest;
        ui.contactsStatus = 'loading';
        if (ui.listMode === 'contacts') view().renderList(ui);
        let response = null;
        let failed = false;
        try {
            response = await ui.context.api('/api/desktop/integrations/contacts');
        } catch (_) {
            failed = true;
        }
        if (request !== ui.contactsRequest || !alive(ui) || !ui.host.isConnected) return;
        if (failed) {
            ui.contactsStatus = 'error';
        } else {
            ui.contacts = Array.isArray(response) ? response : (response && Array.isArray(response.contacts) ? response.contacts : []);
            ui.contactsLoaded = true;
            ui.contactsStatus = 'ready';
            ui.contactsVersion += 1;
        }
        renderViews(ui);
        if (ui.session) calls().render(ui);
    }

    /* ---------- views ---------- */

    function setView(ui, name) {
        ui.view = name;
        if (name !== 'keypad') setListMode(ui, name, true);
        else renderViews(ui);
    }

    function setListMode(ui, mode, fromNav) {
        ui.listMode = mode;
        if (!fromNav && ui.view !== 'keypad') ui.view = mode;
        renderViews(ui);
        if (mode === 'contacts') loadContacts(ui);
    }

    function focusSearch(ui) {
        if (!view().isWide(ui) && ui.view === 'keypad') setView(ui, ui.listMode);
        ui.el.search.focus({ preventScroll: true });
    }

    /* ---------- calling ---------- */

    function flightSource(node) {
        const avatar = node && node.querySelector('.sip-av');
        if (!avatar) return null;
        const holder = node.matches('[data-sip-focus]') ? node : node.querySelector('[data-sip-focus]');
        return { node: avatar, rect: avatar.getBoundingClientRect(), key: holder ? holder.dataset.sipFocus : '' };
    }

    function preparing(ui) {
        const state = ui.state;
        return !!(ui.pending || state.call || state.dialing || state.phase === 'preparing');
    }

    function dial(ui, number, from) {
        if (preparing(ui) || !number) return;
        if (!view().canDial(ui.state)) {
            view().toast(ui, view().refusal(ui));
            return;
        }
        view().closeMenu(ui, false);
        ui.flight = flightSource(from);
        ui.pending = 'dial';
        const done = () => {
            ui.pending = '';
            ui.flight = null;
            if (alive(ui)) refresh(ui);
        };
        const failed = error => {
            done();
            /* a dial that got as far as the call pane shows its reason there */
            if (!(ui.session && ui.session.result)) fail(ui, error);
        };
        let started;
        try {
            started = runtime().dial(number);
        } catch (error) {
            failed(error);
            return;
        }
        refresh(ui);
        Promise.resolve(started).then(done, failed);
    }

    /* The green button: with a number it calls, with an empty field it first puts in the number dialled last. */
    function dialPress(ui) {
        const target = view().currentTarget(ui);
        if (!target) {
            const last = view().lastNumber(ui);
            if (last) setTarget(ui, last);
            else view().toast(ui, ui.text('error_target_required', 'Enter a SIP number or name.'));
            return;
        }
        const first = ui.matches[0];
        const chip = first && target.person && first.person.key === target.person.key ? ui.el.matches.querySelector('[data-sip-match="0"]') : null;
        dial(ui, target.number, chip);
    }

    function answer(ui) {
        const state = ui.state;
        const call = state.call;
        if (!call || call.direction !== 'inbound' || call.state !== 'ringing') return;
        if (ui.pending || state.phase === 'preparing' || calls().isRouted(ui)) return;
        ui.pending = 'answer';
        const done = () => {
            ui.pending = '';
            if (alive(ui)) refresh(ui);
        };
        const failed = error => {
            done();
            fail(ui, error);
        };
        let started;
        try {
            started = runtime().answer();
        } catch (error) {
            failed(error);
            return;
        }
        refresh(ui);
        Promise.resolve(started).then(done, failed);
    }

    /* Leaves the result view; the runtime forgets the call. */
    function finishResult(ui) {
        if (!ui.session || !ui.session.result) return;
        calls().close(ui);
        run(ui, () => runtime().dismissLastCall?.());
    }

    /* The countdown ran out here. Another phone may still be looking at the result, under its own countdown. */
    function expireResult(ui) {
        const key = ui.session && ui.session.resultKey;
        calls().close(ui);
        const watched = Array.from(instances.values()).some(other => other !== ui && other.session && other.session.resultKey === key && calls().visible(other));
        if (!watched) run(ui, () => runtime().dismissLastCall?.());
    }

    function callAgain(ui) {
        const session = ui.session;
        if (!session || !session.result || ui.pending) return;
        const number = session.remote;
        if (!view().canDial(ui.state)) {
            view().toast(ui, view().refusal(ui));
            return;
        }
        /* the pane stays open while the old result makes way for the new call */
        ui.holdCall = true;
        run(ui, () => runtime().dismissLastCall?.());
        ui.holdCall = false;
        dial(ui, number, null);
    }

    function toggleMute(ui) {
        const session = ui.session;
        if (!session || session.result || session.phase === 'incoming' || calls().isObserver(ui)) return;
        run(ui, () => runtime().setMuted(!ui.state.muted));
    }

    function toggleKeys(ui) {
        const session = ui.session;
        if (!session || session.result || calls().isObserver(ui)) return;
        if (session.phase !== 'active' || !ui.state.call || ui.state.call.state !== 'active') {
            view().toast(ui, ui.text('keys_wait', 'Keys work once the call is answered'));
            return;
        }
        session.keypad = !session.keypad;
        session.audio = null;
        calls().render(ui);
    }

    /* ---------- keys and the number ---------- */

    function setTarget(ui, value) {
        ui.target = value;
        view().renderDial(ui);
    }

    function sendKey(ui, key, silent) {
        const session = ui.session;
        const call = ui.state.call;
        if (!session || session.result || session.phase !== 'active' || !call || call.state !== 'active' || calls().isObserver(ui)) return;
        session.digits += key;
        calls().render(ui);
        if (!silent) startKeyTone(ui, key, 140);
        run(ui, () => runtime().sendDTMF(key));
    }

    function typeKey(ui, key, silent) {
        if (ui.session) {
            sendKey(ui, key, silent);
            return;
        }
        if (ui.target.length >= MAX_TARGET) return;
        setTarget(ui, ui.target + key);
        if (!silent) startKeyTone(ui, key, 140);
        if (dtmfFrequencies[key]) view().pluck(ui, dtmfFrequencies[key]);
    }

    function eraseKey(ui) {
        setTarget(ui, ui.target.slice(0, -1));
    }

    /* ---------- favourites ---------- */

    function storeFavorites(ui, favorites) {
        run(ui, () => runtime().setPreferences({ favorites }));
        /* a runtime that answers without an event still has to show the change */
        refresh(ui);
    }

    function dropFavorite(ui, person, number) {
        const same = people().sameNumber;
        return view().favoritesOf(ui.state).filter(item => person
            ? !person.nums.some(num => same(num.value, item.target))
            : !same(item.target, number));
    }

    function toggleFavorite(ui, person, number) {
        const V = view();
        const favorite = V.isFavorite(ui, number, person);
        const name = person ? person.name : V.displayNumber(number);
        let next;
        if (favorite) {
            next = dropFavorite(ui, person, number);
        } else {
            if (V.favoritesOf(ui.state).length >= V.MAX_FAVORITES) {
                V.toast(ui, ui.text('favorites_limit', 'A maximum of 24 favorites is supported.'));
                return;
            }
            const typed = number && (!person || person.nums.some(num => people().sameNumber(num.value, number)));
            next = V.favoritesOf(ui.state).concat({ target: typed ? number : person.nums[0].value, label: name });
        }
        storeFavorites(ui, next);
        V.toast(ui, favorite
            ? ui.text('favorite_removed', '{name} removed from favorites', { name })
            : ui.text('favorite_added', '{name} is now a favorite', { name }));
    }

    function addFavorite(ui) {
        const target = view().currentTarget(ui);
        if (!target) {
            setView(ui, 'contacts');
            view().toast(ui, ui.text('favorite_pick', 'Tap the star next to a person'));
            if (window.matchMedia('(hover: hover)').matches) focusSearch(ui);
            return;
        }
        if (view().isFavorite(ui, target.number, target.person)) view().toast(ui, ui.text.shared('saved', 'Saved'));
        else toggleFavorite(ui, target.person, target.number);
    }

    function favoriteAt(ui, button) {
        const entries = people().favorites(ui.people, view().favoritesOf(ui.state));
        return entries[Number(button.dataset.sipFavorite)] || null;
    }

    function favoriteMenu(ui, button, x, y) {
        const entry = favoriteAt(ui, button);
        if (!entry) return;
        const rect = button.getBoundingClientRect();
        view().openMenu(ui, x || rect.left, y || rect.bottom, [
            { icon: 'phone', label: ui.text('call', 'Call'), action: () => dial(ui, entry.target, button.isConnected ? button : null) },
            { icon: 'copy', label: ui.text('copy_number', 'Copy number'), action: () => copy(ui, entry.target) },
            { icon: 'x', label: ui.text('favorite_remove', 'Remove from favorites'), action: () => removeFavorite(ui, entry) }
        ]);
    }

    function removeFavorite(ui, entry) {
        const name = (entry.person && !entry.person.only && entry.person.name) || entry.label || view().displayNumber(entry.target);
        storeFavorites(ui, view().favoritesOf(ui.state).filter(item => !people().sameNumber(item.target, entry.target)));
        view().toast(ui, ui.text('favorite_removed', '{name} removed from favorites', { name }));
    }

    /* ---------- copy and menus ---------- */

    async function copy(ui, value) {
        const previous = document.activeElement;
        let copied = false;
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(value);
                copied = true;
            }
        } catch (_) {}
        if (!alive(ui)) return;
        if (!copied) {
            const field = document.createElement('textarea');
            field.value = value;
            field.setAttribute('readonly', '');
            field.setAttribute('aria-hidden', 'true');
            field.tabIndex = -1;
            field.style.cssText = 'position:fixed;left:-9999px;top:0';
            document.body.appendChild(field);
            try {
                field.select();
                copied = !!document.execCommand('copy');
            } catch (_) {}
            field.remove();
            if (previous && previous.isConnected) previous.focus({ preventScroll: true });
        }
        view().toast(ui, copied
            ? ui.text('number_copied', 'Number copied')
            : ui.text.shared('clipboard_write_unavailable', 'Clipboard write is not available.'));
    }

    function personByKey(ui, key) {
        return ui.people.find(person => person.key === key) || null;
    }

    function rowMenu(ui, button, event) {
        const number = button.dataset.sipMore;
        const found = people().byNumber(ui.people, number);
        const rect = button.getBoundingClientRect();
        const items = [{ icon: 'copy', label: ui.text('copy_number', 'Copy number'), action: () => copy(ui, number) }];
        if (found) {
            const favorite = found.person.fav;
            items.push({
                icon: 'star',
                label: favorite ? ui.text('favorite_remove', 'Remove from favorites') : ui.text('add_favorite', 'Add to favorites'),
                action: () => toggleFavorite(ui, found.person, number)
            });
        }
        view().openMenu(ui, event.clientX || rect.left, event.clientY || rect.bottom, items);
    }

    function deviceChooser(ui, button) {
        const key = button.dataset.sipSelect;
        const current = view().currentDevice(ui, key);
        const rect = button.getBoundingClientRect();
        view().openMenu(ui, rect.left, rect.bottom + 4, view().deviceOptions(ui, key).map(option => ({
            icon: option.id === current.id ? 'check' : key === 'mic' ? 'mic' : 'vol',
            label: option.label,
            checked: option.id === current.id,
            action: () => chooseDevice(ui, key, option.id)
        })), rect.width);
    }

    function chooseDevice(ui, key, id) {
        run(ui, () => (key === 'mic' ? runtime().setInputDevice(id) : runtime().setOutputDevice(id)));
        if (key === 'mic' && ui.micTest) calls().setMicTest(ui, true);
    }

    /* ---------- settings sheet ---------- */

    function openSheet(ui) {
        if (ui.sheet) return;
        view().closeMenu(ui, false);
        calls().closeAudio(ui, false);
        view().openSheet(ui);
        ui.el.gear.setAttribute('aria-expanded', 'true');
        calls().syncInert(ui);
        ui.sheet.scrim.addEventListener('click', () => closeSheet(ui));
        ui.sheet.node.querySelector('.sip-sclose').focus({ preventScroll: true });
        run(ui, () => runtime().refreshDevices?.());
    }

    function closeSheet(ui) {
        if (!ui.sheet) return false;
        const focused = ui.sheet.node.contains(document.activeElement);
        view().closeMenu(ui, false);
        calls().setMicTest(ui, false);
        view().removeSheet(ui);
        ui.el.gear.setAttribute('aria-expanded', 'false');
        calls().syncInert(ui);
        if (focused) (ui.el.head.inert ? ui.el.root : ui.el.gear).focus({ preventScroll: true });
        return true;
    }

    function trapTab(ui, event) {
        const items = Array.from(ui.sheet.node.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled)'))
            .filter(node => node.getClientRects().length);
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        const inside = items.includes(document.activeElement);
        if (event.shiftKey && (!inside || document.activeElement === first)) last.focus();
        else if (!event.shiftKey && (!inside || document.activeElement === last)) first.focus();
        else return;
        event.preventDefault();
    }

    /* ---------- events ---------- */

    const actions = {
        settings: openSheet,
        'close-sheet': closeSheet,
        favorite: ui => {
            const target = view().currentTarget(ui);
            if (target) toggleFavorite(ui, target.person, target.number);
        },
        'favorite-add': addFavorite,
        dial: dialPress,
        answer,
        reject: ui => run(ui, () => runtime().reject()),
        hangup: ui => run(ui, () => runtime().hangup()),
        mute: toggleMute,
        'toggle-keypad': toggleKeys,
        'toggle-volume': ui => calls().toggleAudio(ui, 'volume'),
        'toggle-audio': ui => calls().toggleAudio(ui, 'audio'),
        silence: ui => run(ui, () => runtime().silence?.(!ui.state.silenced)),
        'enable-audio': async ui => {
            try {
                await runtime().enableAudio();
                if (!alive(ui)) return;
                refresh(ui);
                if (!ui.state.audioPlaybackBlocked) {
                    view().toast(ui, ui.text('sound_on', 'Sound is on'));
                    ui.el.pane.hang.focus({ preventScroll: true });
                }
            } catch (error) {
                fail(ui, error);
            }
        },
        again: callAgain,
        done: finishResult,
        'clear-search': ui => {
            ui.query = '';
            view().renderList(ui);
            ui.el.search.focus({ preventScroll: true });
        },
        'contacts-retry': loadContacts,
        'mic-test': ui => calls().setMicTest(ui, !ui.micTest),
        'test-tone': ui => run(ui, () => runtime().playTestTone?.()),
        ringtone: (ui, button) => run(ui, () => runtime().setPreferences({ ringtone_enabled: button.getAttribute('aria-checked') !== 'true' }))
    };

    /* Dialling, hanging up and closing a result put another control under the pointer and under the focus. The second
       half of a double click, a second Enter and a held Enter still mean the control that was pressed first. */
    function strayPress(ui, event) {
        const keyboard = event.type === 'keydown';
        const last = ui.lastPress;
        const button = event.target.closest('button,a,[data-sip-row]');
        const data = (button || event.target).dataset;
        const name = data.sipPhoneAction || data.sipDigit || data.sipFocus || data.sipTab || data.sipList || data.sipPhone || (button || event.target).className;
        /* detail counts the clicks of a double click, however slowly the system lets people make it */
        const soon = !!last && last.keyboard === keyboard && (event.detail > 1 || event.timeStamp - last.at < DOUBLE_PRESS_MS);
        const same = keyboard || (!!last && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 12);
        const held = keyboard && event.repeat;
        const stray = !!button && !!last && name !== last.name && (held || soon) && same;
        if (!stray && !held && event.type !== 'pointerdown') ui.lastPress = { keyboard, name, at: event.timeStamp, x: event.clientX, y: event.clientY };
        return stray;
    }

    function dropStrayPress(ui, event) {
        /* a click without a count was made by a key or a script */
        if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') {
            /* the key in between shows that the next press is meant */
            ui.lastPress = null;
            return;
        }
        if (event.type === 'click' && !event.detail) return;
        if (!strayPress(ui, event)) return;
        event.preventDefault();
        event.stopPropagation();
    }

    function onClick(ui, event) {
        const target = event.target;
        const hit = selector => {
            const node = target.closest(selector);
            return node && ui.el.root.contains(node) ? node : null;
        };
        let node = hit('[data-sip-phone-action]');
        if (node) {
            const action = node.dataset.sipPhoneAction;
            /* backspace has its own press handling, the configuration links open by themselves */
            if (action !== 'backspace' && action !== 'configure' && actions[action]) actions[action](ui, node);
            return;
        }
        if ((node = hit('[data-sip-digit]'))) return pressKey(ui, node, event);
        if ((node = hit('[data-sip-tab]'))) return setView(ui, node.dataset.sipTab);
        if ((node = hit('[data-sip-list]'))) return setListMode(ui, node.dataset.sipList);
        if ((node = hit('[data-sip-filter]'))) {
            ui.filter = node.dataset.sipFilter;
            return view().renderList(ui);
        }
        if ((node = hit('[data-sip-select]'))) return deviceChooser(ui, node);
        if ((node = hit('[data-sip-device]'))) return chooseDevice(ui, node.dataset.sipDevice, node.dataset.sipValue);
        if ((node = hit('[data-sip-favorite]'))) {
            const entry = favoriteAt(ui, node);
            if (entry) dial(ui, entry.target, node);
            return;
        }
        if ((node = hit('[data-sip-match]'))) {
            const match = ui.matches[Number(node.dataset.sipMatch)];
            if (match) dial(ui, match.num.value, node);
            return;
        }
        if ((node = hit('[data-sip-copy]'))) return copy(ui, node.dataset.sipCopy);
        if ((node = hit('[data-sip-star]'))) {
            const person = personByKey(ui, node.dataset.sipStar);
            if (person) toggleFavorite(ui, person, '');
            return;
        }
        if ((node = hit('[data-sip-more]'))) return rowMenu(ui, node, event);
        if ((node = hit('[data-sip-number],[data-sip-row]')) && !ui.session) {
            dial(ui, node.dataset.sipNumber || node.dataset.sipRow, node.closest('.sip-item'));
        }
    }

    function pressKey(ui, button, event) {
        const key = button.dataset.sipDigit;
        /* a held 0 has already written its "+" */
        if (ui.swallowKey === button) {
            ui.swallowKey = null;
            event.preventDefault();
            return;
        }
        const sounded = ui.pointerKey === button;
        ui.pointerKey = null;
        typeKey(ui, key, sounded);
    }

    function release(ui) {
        clearTimeout(ui.holdTimer);
        ui.pressed?.classList.remove('is-down');
        ui.pressed = null;
        stopKeyTone(ui);
    }

    function onPointerDown(ui, event) {
        const key = event.target.closest('[data-sip-digit]');
        const back = event.target.closest('[data-sip-phone-action="backspace"]');
        const favorite = event.target.closest('[data-sip-favorite]');
        ui.swallowKey = null;
        ui.pointerKey = null;
        ui.swallowFavorite = false;
        if (event.button || strayPress(ui, event)) return;
        if (key && !key.disabled) {
            const rect = key.getBoundingClientRect();
            key.style.setProperty('--x', (event.clientX - rect.left) + 'px');
            key.style.setProperty('--y', (event.clientY - rect.top) + 'px');
            release(ui);
            key.classList.add('is-down');
            ui.pressed = key;
            ui.pointerKey = key;
            const digit = key.dataset.sipDigit;
            const live = !ui.session || (ui.session.phase === 'active' && !calls().isObserver(ui));
            if (live) startKeyTone(ui, digit);
            if (digit === '0' && !ui.session) {
                ui.holdTimer = setTimeout(() => {
                    ui.swallowKey = key;
                    typeKey(ui, '+', true);
                }, 500);
            }
        } else if (back) {
            clearTimeout(ui.holdTimer);
            ui.backHeld = false;
            ui.holdTimer = setTimeout(() => {
                ui.backHeld = true;
                setTarget(ui, '');
            }, 550);
        } else if (favorite && event.pointerType !== 'mouse') {
            clearTimeout(ui.holdTimer);
            ui.holdTimer = setTimeout(() => {
                ui.swallowFavorite = true;
                favoriteMenu(ui, favorite);
            }, 500);
        }
    }

    function onKeyDown(ui, event) {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const target = event.target;
        const inField = target.matches('input:not([type="range"]),select,textarea');
        if (event.key === 'Escape') {
            if (escape(ui, target, inField)) {
                event.preventDefault();
                event.stopPropagation();
            }
            return;
        }
        if (ui.sheet) {
            if (event.key === 'Tab') trapTab(ui, event);
            return;
        }
        if (event.key === 'Enter') {
            if (target !== ui.el.root && target.matches('button,a,[tabindex]')) return;
            if (target === ui.el.search || target === ui.el.number) return;
            event.preventDefault();
            if (ui.session && ui.session.phase === 'incoming') answer(ui);
            else if (!ui.session && !event.repeat) dialPress(ui);
            return;
        }
        if (target === ui.el.search || (inField && !ui.session)) return;
        const digit = /^[\d*#+]$/.test(event.key);
        if (ui.session) {
            if (event.key.toLowerCase() === 'm' && ui.session.phase === 'active') {
                event.preventDefault();
                toggleMute(ui);
            } else if (digit && event.key !== '+') {
                event.preventDefault();
                sendKey(ui, event.key);
            }
            return;
        }
        const blocker = view().blockerOf(ui.state);
        if (blocker && blocker.full) return;
        if (event.key === '/') {
            event.preventDefault();
            focusSearch(ui);
        } else if (digit) {
            event.preventDefault();
            if (ui.view !== 'keypad') setView(ui, 'keypad');
            typeKey(ui, event.key);
        } else if (event.key === 'Backspace') {
            event.preventDefault();
            eraseKey(ui);
        } else if (/^\p{L}$/u.test(event.key)) {
            /* a letter typed anywhere starts a name search: the field takes over and receives it */
            if (ui.view !== 'keypad' && !view().isWide(ui)) setView(ui, 'keypad');
            ui.el.number.focus({ preventScroll: true });
            ui.el.number.setSelectionRange(ui.el.number.value.length, ui.el.number.value.length);
        }
    }

    function escape(ui, target, inField) {
        if (view().closeMenu(ui, true)) return true;
        if (calls().closeAudio(ui, true)) return true;
        if (closeSheet(ui)) return true;
        if (ui.session && ui.session.keypad) {
            ui.session.keypad = false;
            calls().render(ui);
            ui.el.pane.keys.focus({ preventScroll: true });
            return true;
        }
        if (!ui.session && ui.view === 'keypad' && ui.target) {
            setTarget(ui, '');
            return true;
        }
        if (inField) {
            ui.el.root.focus({ preventScroll: true });
            return target !== ui.el.root;
        }
        return false;
    }

    function onListKeys(ui, event) {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const mode = event.key === 'Home' ? 'recents' : event.key === 'End' ? 'contacts' : ui.listMode === 'recents' ? 'contacts' : 'recents';
        event.preventDefault();
        setListMode(ui, mode);
        ui.el.seg.querySelector(`[data-sip-list="${mode}"]`).focus({ preventScroll: true });
    }

    function wireEvents(ui) {
        const root = ui.el.root;
        const el = ui.el;
        ['click', 'keydown'].forEach(type => root.addEventListener(type, event => dropStrayPress(ui, event), true));
        root.addEventListener('click', event => {
            /* the click that ends a long press belongs to the menu */
            if (ui.swallowFavorite && event.target.closest('[data-sip-favorite]')) {
                ui.swallowFavorite = false;
                event.preventDefault();
                return;
            }
            onClick(ui, event);
        });
        root.addEventListener('pointerdown', event => onPointerDown(ui, event));
        /* pressing a key leaves the focus on the phone, so that Enter dials and typing goes on */
        root.addEventListener('mousedown', event => {
            if (!event.target.closest('[data-sip-digit],[data-sip-phone-action="backspace"]')) return;
            event.preventDefault();
            root.focus({ preventScroll: true });
        });
        root.addEventListener('keydown', event => onKeyDown(ui, event));
        root.addEventListener('contextmenu', event => {
            const favorite = event.target.closest('[data-sip-favorite]');
            if (!favorite) return;
            event.preventDefault();
            event.stopPropagation();
            clearTimeout(ui.holdTimer);
            favoriteMenu(ui, favorite, event.clientX, event.clientY);
        });
        root.addEventListener('input', event => {
            if (event.target === el.number) {
                const value = el.number.value;
                const added = value.length > ui.target.length ? value.slice(-1) : '';
                setTarget(ui, value);
                if (dtmfFrequencies[added]) {
                    startKeyTone(ui, added, 140);
                    view().pluck(ui, dtmfFrequencies[added]);
                }
            } else if (event.target === el.search) {
                ui.query = el.search.value;
                view().renderList(ui);
            } else if (event.target.dataset.sipPhone === 'volume') {
                const percent = Number(event.target.value);
                event.target.style.setProperty('--v', percent + '%');
                event.target.setAttribute('aria-valuetext', `${percent} %`);
                event.target.nextElementSibling.textContent = `${percent} %`;
                run(ui, () => runtime().setVolume(percent / 100));
            }
        });
        el.number.addEventListener('keydown', event => {
            if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            event.stopPropagation();
            if (!ui.session && !event.repeat) dialPress(ui);
        });
        ['focus', 'blur'].forEach(type => el.number.addEventListener(type, () => view().drawThread(ui, null)));
        el.back.addEventListener('click', () => {
            if (!ui.backHeld && !ui.session) eraseKey(ui);
            ui.backHeld = false;
        });
        el.pad.addEventListener('pointerleave', () => release(ui));
        el.back.addEventListener('pointerleave', () => clearTimeout(ui.holdTimer));
        el.pane.call.querySelector('.sip-cpad').addEventListener('pointerleave', () => release(ui));
        el.favs.addEventListener('pointerleave', () => clearTimeout(ui.holdTimer));
        el.favs.addEventListener('scroll', () => {
            clearTimeout(ui.holdTimer);
            view().fadeFavorites(ui);
        }, { passive: true });
        el.seg.addEventListener('keydown', event => onListKeys(ui, event));
    }

    function wireGlobal(ui) {
        ui.onRelease = () => release(ui);
        ui.onOutside = event => {
            if (ui.menu && !ui.menu.node.contains(event.target)) view().closeMenu(ui, false);
        };
        window.addEventListener('pointerup', ui.onRelease);
        window.addEventListener('pointercancel', ui.onRelease);
        document.addEventListener('pointerdown', ui.onOutside, true);
        ui.resize = new ResizeObserver(() => {
            if (ui.disposed) return;
            view().renderShell(ui);
            calls().syncInert(ui);
            view().fadeFavorites(ui);
            view().drawThread(ui, null);
            if (ui.session) calls().render(ui);
            calls().kick(ui);
        });
        ui.resize.observe(ui.el.root);
        ui.unwatchTheme = look().watchTheme(() => {
            if (ui.disposed) return;
            ui.theme();
            if (ui.menu) ui.menu.node.dataset.sipLight = ui.el.root.dataset.sipLight || '';
            view().drawThread(ui, null);
            if (ui.session) calls().render(ui);
        });
    }

    /* ---------- lifecycle ---------- */

    function createInstance(host, windowId, context, parts) {
        return Object.assign(parts, {
            host, windowId, context,
            gadget: windowId === GADGET_WINDOW,
            text: view().createText(context),
            disposed: false,
            el: null,
            view: 'keypad', listMode: 'recents', filter: 'all', query: '',
            people: [], peopleSignature: '', matches: [],
            contacts: [], contactsRequest: 0, contactsStatus: 'idle', contactsLoaded: false, contactsVersion: 0,
            session: null, pending: '', flight: null, holdCall: false, callID: '',
            sheet: null, menu: null, micTest: null, lastPress: null,
            aura: null, auraTimer: null,
            anim: { frame: 0, wait: null, last: 0, time: 0, drift: 0, fade: 0, muted: 0 },
            toneContext: null, keyTone: null,
            pressed: null, pointerKey: null, swallowKey: null, swallowFavorite: false, backHeld: false, holdTimer: null,
            toastTimer: null, retryTimer: null, lastError: '', seenAt: 0,
            pluck: null, threadFrame: 0, threadTimer: null,
            unsubscribe: null
        });
    }

    function mount(host, windowId, context) {
        dispose(windowId);
        if (!runtime()) throw new Error('SIP phone runtime is unavailable');
        const launch = {
            target: launchDial(context),
            from: launchDial(context)
        };
        const ui = createInstance(host, windowId, context, launch);
        instances.set(windowId, ui);
        host.innerHTML = view().skeleton(ui.text, calls().markup(ui.text));
        const root = host.querySelector('.sip-phone');
        /* the focus target of the whole phone needs no ring of its own */
        root.style.outline = 'none';
        ui.el = view().collect(root);
        ui.el.pane = calls().collect(root);
        ui.theme = () => look().theme(root);
        ui.visible = () => calls().visible(ui);
        ui.seenMissed = () => seenMissed(ui);
        ui.markMissedSeen = time => markMissedSeen(ui, time);
        ui.renderViews = () => renderViews(ui);
        ui.closeSheet = () => closeSheet(ui);
        ui.expireResult = () => expireResult(ui);
        ui.beep = (frequencies, seconds, gain, delay) => beep(ui, frequencies, seconds, gain, delay);
        ui.fail = error => fail(ui, error);
        ui.state = runtime().getState();
        ui.lastError = ui.state.error || '';
        ui.theme();
        wireEvents(ui);
        wireGlobal(ui);
        render(ui, null, true);
        if (!ui.gadget) {
            const wanted = ui.from && !ui.session ? ui.el.dialcall : root;
            wanted.focus({ preventScroll: true });
        }
        let first = true;
        ui.unsubscribe = runtime().subscribe(next => {
            render(ui, next, first);
        });
        first = false;
        run(ui, () => runtime().initialize());
        run(ui, () => runtime().refreshDevices?.());
        loadContacts(ui);
    }

    function dispose(windowId) {
        const ui = instances.get(windowId);
        if (!ui) return;
        ui.contactsRequest += 1;
        if (ui.unsubscribe) ui.unsubscribe();
        if (ui.unwatchTheme) ui.unwatchTheme();
        ui.resize?.disconnect();
        window.removeEventListener('pointerup', ui.onRelease);
        window.removeEventListener('pointercancel', ui.onRelease);
        document.removeEventListener('pointerdown', ui.onOutside, true);
        if (ui.el) {
            view().closeMenu(ui, false);
            release(ui);
            calls().dispose(ui);
            view().removeSheet(ui);
        }
        ui.disposed = true;
        clearTimeout(ui.toastTimer);
        clearTimeout(ui.threadTimer);
        cancelAnimationFrame(ui.threadFrame);
        clearInterval(ui.retryTimer);
        if (ui.toneContext) {
            ui.toneContext.close().catch(() => {});
            ui.toneContext = null;
        }
        instances.delete(windowId);
    }

    /* A number handed over by another app: preselected, never dialled. */
    function open(windowId, context) {
        const ui = instances.get(windowId);
        const number = launchDial(context);
        if (!ui || !number) return;
        view().closeMenu(ui, false);
        closeSheet(ui);
        ui.target = number;
        ui.from = number;
        ui.view = 'keypad';
        if (ui.session && ui.session.result) finishResult(ui);
        renderViews(ui);
        calls().syncInert(ui);
        if (!ui.session) ui.el.dialcall.focus({ preventScroll: true });
    }

    window.SipPhoneApp = { render: mount, dispose, open };
})();
