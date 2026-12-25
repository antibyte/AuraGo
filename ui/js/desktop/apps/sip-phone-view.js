(function () {
    'use strict';

    const MAX_FAVORITES = 24;
    const WIDE_FROM = 756;
    const FULL_BLOCKERS = ['disabled', 'browser_media_disabled', 'browser_media_restart_required', 'docker_advertised_host_required', 'not_registered'];
    const SOFT_BLOCKERS = ['readonly', 'outbound_policy_migration_required', 'outbound_disabled'];
    const DIAL_KEYS = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['*', ''], ['0', '+'], ['#', '']];
    const STAR_KEY = '<svg class="sip-i sip-star6" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v13M6.4 8.75l11.2 6.5M17.6 8.75 6.4 15.25"/></svg>';

    const look = () => window.SipPhoneLook;
    const people = () => window.SipPhonePeople;
    const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    const lang = () => document.documentElement.lang || undefined;
    const hasLetters = value => /\p{L}/u.test(String(value || ''));

    function createText(context) {
        const lookup = (translationKey, fallback, params) => {
            const value = context.t(translationKey, params || {});
            if (value !== translationKey) return value;
            return String(fallback).replace(/\{(\w+)\}/g, (all, name) => (params && name in params ? params[name] : all));
        };
        const text = (key, fallback, params) => lookup('desktop.sip_phone_' + key, fallback, params);
        text.shared = (key, fallback, params) => lookup('desktop.' + key, fallback, params);
        return text;
    }

    /* ---------- state readers ---------- */

    function blockerOf(state) {
        const appState = state.appState || {};
        const codes = appState.blockers || [];
        if (state.phase === 'unavailable') return { code: 'unavailable', full: true };
        if (state.secureContext === false) return { code: 'insecure_context', full: true };
        const full = FULL_BLOCKERS.find(code => codes.includes(code));
        if (full) return { code: full, full: true };
        const soft = SOFT_BLOCKERS.find(code => codes.includes(code));
        return soft ? { code: soft, full: false } : null;
    }

    function canDial(state) {
        return !blockerOf(state) && !!((state.appState || {}).capabilities || {}).dial;
    }

    function softReason(ui, code) {
        const text = ui.text;
        if (code === 'readonly') return text('readonly_detail', 'SIP is in read-only mode. Calling controls are disabled.');
        if (code === 'outbound_policy_migration_required') return text('outbound_policy_migration_required_detail', 'Replace legacy wildcard outbound rules with exact destinations in SIP settings.');
        return text('outbound_disabled_detail', 'Outgoing calls are not enabled or no allowed destinations are configured.');
    }

    /* Why the green button would not call right now, in words. */
    function refusal(ui) {
        const blocker = blockerOf(ui.state);
        if (blocker && !blocker.full) return softReason(ui, blocker.code);
        return ui.text('unavailable', 'Calling is unavailable');
    }

    function accountStatus(ui) {
        const state = ui.state;
        const appState = state.appState || {};
        const text = ui.text;
        const blocker = blockerOf(state);
        if (blocker && blocker.code === 'unavailable') return { tone: 'bad', label: text('status_unavailable', 'Not reachable') };
        if (!Object.keys(appState).length) return { tone: 'warn', label: text.shared('loading', 'Loading...') };
        if (blocker && blocker.code === 'disabled') return { tone: 'bad', label: text('status_not_set_up', 'Not set up') };
        if (blocker && blocker.code === 'not_registered') return { tone: 'warn', label: text('not_registered', 'Not registered') };
        if (blocker && blocker.full) return { tone: 'warn', label: text('unavailable', 'Calling is unavailable') };
        return { tone: '', label: text('status_ready', 'Ready') };
    }

    /* ---------- people ---------- */

    function partyOf(person) {
        if (!person || (person.only && !hasLetters(person.name))) return null;
        return { hue: look().hue(person.name), initials: people().initials(person.name) };
    }

    function kindLabel(ui, kind) {
        return kind === 'mobile' ? ui.text('mobile_label', 'Mobile') : ui.text('phone_label', 'Phone');
    }

    function displayNumber(remote) {
        return people().describe(remote).number || String(remote || '');
    }

    /* What the field gets when the last number is put back: short where the dial domain restores it. */
    function dialable(remote, domain) {
        const value = String(remote || '').trim().replace(/^sip:/i, '');
        const at = value.lastIndexOf('@');
        if (at > 0 && domain && value.slice(at + 1).toLowerCase() === String(domain).toLowerCase()) return value.slice(0, at);
        return value;
    }

    function lastNumber(ui) {
        const appState = ui.state.appState || {};
        const newest = (appState.recent_calls || [])
            .filter(call => call.direction === 'outbound' && call.remote_party)
            .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))[0];
        return newest ? dialable(newest.remote_party, appState.dial_domain) : '';
    }

    function favoritesOf(state) {
        const list = state.preferences && state.preferences.favorites;
        return Array.isArray(list) ? list : [];
    }

    function isFavorite(ui, number, person) {
        if (person) return !!person.fav;
        return favoritesOf(ui.state).some(item => people().sameNumber(item.target, number));
    }

    function computeMatches(ui) {
        const input = ui.target.trim();
        if (!input) return [];
        const exact = people().byNumber(ui.people, input);
        let list = people().match(ui.people, input) || [];
        if (exact) {
            const first = list[0];
            if (!first || first.person.key !== exact.person.key) {
                list = [{ person: exact.person, num: exact.num, html: { name: esc(exact.person.name), sub: null } }]
                    .concat(list.filter(item => item.person.key !== exact.person.key)).slice(0, 3);
            }
        }
        return list;
    }

    /* What the call button would dial right now. */
    function currentTarget(ui) {
        const input = ui.target.trim();
        if (!input) return null;
        const exact = people().byNumber(ui.people, input);
        if (exact) return { person: exact.person, number: input };
        const isName = !/^[\d+*#\s().\/-]+$/.test(input) && !input.includes('@') && !/^sips?:/i.test(input);
        const first = ui.matches[0];
        if (isName && first) return { person: first.person, number: first.num.value };
        return { person: null, number: input };
    }

    /* ---------- skeleton ---------- */

    function padMarkup(className) {
        return `<div class="${className}">` + DIAL_KEYS.map(([key, letters]) => `<button type="button" class="sip-key${letters ? '' : ' is-plain'}" data-sip-digit="${key}" aria-label="${letters ? key + ' ' + letters : key}"><b>${key === '*' ? STAR_KEY : key}</b>${letters ? `<small>${letters}</small>` : ''}</button>`).join('') + '</div>';
    }

    function iconButton(className, action, icon, label, extra) {
        return `<button type="button" class="sip-iconbtn ${className}" data-sip-phone-action="${action}" aria-label="${esc(label)}" title="${esc(label)}"${extra || ''}>${look().icon(icon)}</button>`;
    }

    function skeleton(text, callMarkup) {
        const icon = look().icon;
        const tab = (id, glyph, label, extra) => `<button type="button" data-sip-tab="${id}">${icon(glyph)}${esc(label)}${extra || ''}</button>`;
        const number = text('name_or_number', 'Name or number');
        return `<div class="sip-phone" data-sip-view="keypad" tabindex="-1" role="group" aria-label="${esc(text('app_name', 'Phone'))}">
            <div class="sip-root">
                <header class="sip-head"><span class="sip-earpiece" aria-hidden="true"><i></i></span><span class="sip-dot" aria-hidden="true"></span><span class="sip-account"></span><span class="sip-grow"></span>
                    ${iconButton('sip-gear', 'settings', 'gear', text('settings', 'Settings'), ' aria-haspopup="dialog" aria-expanded="false"')}</header>
                <section class="sip-list" aria-label="${esc(text('calls_and_contacts', 'Calls and contacts'))}">
                    <div class="sip-seg" role="tablist"><button type="button" role="tab" data-sip-list="recents">${esc(text('tab_recents', 'Recents'))}</button><button type="button" role="tab" data-sip-list="contacts">${esc(text('contacts', 'Contacts'))}</button></div>
                    <label class="sip-search">${icon('search')}<input data-sip-phone="search" type="search" autocomplete="off" spellcheck="false"><kbd aria-hidden="true">/</kbd></label>
                    <div class="sip-chips"><button type="button" class="sip-chip" data-sip-filter="all">${esc(text('filter_all', 'All'))}</button><button type="button" class="sip-chip" data-sip-filter="missed">${esc(text('filter_missed', 'Missed'))}</button></div>
                    <div class="sip-scroll" role="tabpanel"></div>
                </section>
                <section class="sip-dial" aria-label="${esc(text('nav_dial', 'Dial'))}">
                    <div class="sip-favs" role="group" aria-label="${esc(text('favorites', 'Favorites'))}"></div>
                    <div class="sip-spring"></div>
                    <div class="sip-display">
                        <div class="sip-display-bar" aria-hidden="true"><span class="sip-sig"><i></i><i></i><i></i><i></i></span><span class="sip-display-led"></span></div>
                        <input class="sip-number" data-sip-phone="target" type="text" placeholder="${esc(number)}" aria-label="${esc(number)}" autocomplete="off" autocapitalize="off" enterkeyhint="dial" spellcheck="false">
                        <canvas class="sip-thread" aria-hidden="true"></canvas>
                        <div class="sip-matches" aria-live="polite"></div>
                    </div>
                    <div class="sip-spring"></div>
                    ${padMarkup('sip-pad')}
                    <div class="sip-actions">
                        ${iconButton('sip-star', 'favorite', 'star', text('add_favorite', 'Add to favorites'), ' aria-pressed="false"')}
                        <button type="button" class="sip-callbtn sip-dialcall" data-sip-phone-action="dial">${icon('phone')}</button>
                        ${iconButton('sip-back', 'backspace', 'back', text('backspace_hint', 'Delete (hold to clear)'))}
                    </div>
                </section>
                <nav class="sip-nav" aria-label="${esc(text('app_name', 'Phone'))}">
                    ${tab('keypad', 'grid', text('nav_dial', 'Dial'))}
                    ${tab('recents', 'clock', text('tab_recents', 'Recents'), `<span class="sip-badge" role="img" aria-label="${esc(text('call_missed', 'Missed'))}" hidden></span>`)}
                    ${tab('contacts', 'users', text('contacts', 'Contacts'))}
                </nav>
                <div class="sip-block" hidden></div>
                ${callMarkup}
            </div>
        </div>`;
    }

    function collect(root) {
        const find = selector => root.querySelector(selector);
        return {
            root,
            inner: find('.sip-root'), head: find('.sip-head'), dot: find('.sip-head .sip-dot'), account: find('.sip-account'), gear: find('.sip-gear'),
            list: find('.sip-list'), seg: find('.sip-seg'), search: find('[data-sip-phone="search"]'), chips: find('.sip-chips'), scroll: find('.sip-scroll'),
            dial: find('.sip-dial'), favs: find('.sip-favs'), number: find('.sip-number'), thread: find('.sip-thread'), matches: find('.sip-matches'),
            pad: find('.sip-pad:not(.sip-cpad)'), star: find('.sip-star'), dialcall: find('.sip-dialcall'), back: find('.sip-back'),
            nav: find('.sip-nav'), badge: find('.sip-badge'), block: find('.sip-block')
        };
    }

    /* Replaces a region only when its markup changed; scroll position and focus survive. */
    function patch(node, html) {
        if (node.sipMarkup === html) return false;
        const active = document.activeElement;
        const owned = !!active && node !== active && node.contains(active);
        const holder = owned ? active.closest('[data-sip-focus]') : null;
        const key = holder ? holder.dataset.sipFocus : '';
        const top = node.scrollTop;
        const left = node.scrollLeft;
        node.innerHTML = html;
        node.sipMarkup = html;
        node.scrollTop = top;
        node.scrollLeft = left;
        if (owned) {
            const next = key ? Array.from(node.querySelectorAll('[data-sip-focus]')).find(item => item.dataset.sipFocus === key) : null;
            (next || node.closest('.sip-phone'))?.focus({ preventScroll: true });
        }
        return true;
    }

    const isWide = ui => ui.el.root.clientWidth >= WIDE_FROM;

    /* ---------- shell: header, navigation, full cover ---------- */

    function newestMissed(state) {
        return ((state.appState || {}).recent_calls || []).reduce((newest, call) => {
            return call && people().isOver(call) && people().callKind(call) === 'missed' ? Math.max(newest, Date.parse(call.started_at) || 0) : newest;
        }, 0);
    }

    function renderShell(ui) {
        const el = ui.el;
        const wide = isWide(ui);
        const covered = !!ui.session;
        el.root.dataset.sipView = ui.view;
        el.list.style.display = wide || ui.view !== 'keypad' ? '' : 'none';
        el.dial.style.display = wide || ui.view === 'keypad' ? '' : 'none';
        el.nav.querySelectorAll('[data-sip-tab]').forEach(button => button.setAttribute('aria-current', button.dataset.sipTab === ui.view ? 'page' : 'false'));

        const status = accountStatus(ui);
        el.root.dataset.sipTone = status.tone || 'ok';
        el.dot.classList.toggle('is-warn', status.tone === 'warn');
        el.dot.classList.toggle('is-bad', status.tone === 'bad');
        if (el.account.textContent !== status.label) el.account.textContent = status.label;

        const missed = newestMissed(ui.state);
        const listShown = ui.view === 'recents' || (wide && ui.listMode === 'recents');
        if (missed > ui.seenMissed() && listShown && !covered && ui.visible()) ui.markMissedSeen(missed);
        el.badge.hidden = !(missed > ui.seenMissed());
        renderBlock(ui);
    }

    function registrationCopy(ui) {
        const text = ui.text;
        const appState = ui.state.appState || {};
        const error = String((appState.status || {}).registration_error || '');
        const server = appState.dial_domain || '';
        const coded = /^registration_failed_(\d{3})$/.exec(error);
        const pending = [text('reg_pending_title', 'Signing in'), text('not_registered_detail', 'The SIP account is not registered yet. Check the account and PBX connection.')];
        if (!error) return pending;
        const title = text('reg_failed_title', 'Sign-in failed');
        if (!server) return [title, pending[1]];
        if (coded && ['401', '403', '407'].includes(coded[1])) return [title, text('reg_failed_credentials', 'The SIP server {server} does not accept the user name or password.', { server })];
        if (coded) return [title, text('reg_failed_refused', 'The SIP server {server} refused the sign-in (code {code}).', { server, code: coded[1] })];
        return [title, text('reg_failed_no_answer', 'The SIP server {server} is not answering right now.', { server })];
    }

    function blockCopy(ui, code) {
        const text = ui.text;
        const unavailable = text('unavailable', 'Calling is unavailable');
        const setup = text('setup_action', 'Set up SIP');
        const open = text('open_config_short', 'Open configuration');
        switch (code) {
            case 'unavailable': return [text('status_unavailable', 'Not reachable'), text('server_down_text', 'AuraGo is not answering right now.'), ''];
            case 'insecure_context': return [unavailable, text('insecure_context', 'Open AuraGo over HTTPS or localhost to use the microphone.'), ''];
            case 'disabled': return [text('setup_none_title', 'No phone account yet'), text('setup_none_text', 'No SIP access is stored. With server, user and password you can make calls right away.'), setup];
            case 'not_registered': return registrationCopy(ui).concat(setup);
            case 'browser_media_disabled': return [unavailable, text('browser_media_disabled_detail', 'Enable browser media for the Virtual Desktop phone.'), open];
            case 'browser_media_restart_required': return [unavailable, text('browser_media_restart_required_detail', 'Restart AuraGo to apply the saved browser media settings.'), open];
            default: return [unavailable, text('docker_advertised_host_required_detail', 'AuraGo runs in Docker and needs its network address for calls. Enter it in the SIP settings.'), open];
        }
    }

    function configLink(ui, className, label) {
        return `<a class="${className}" href="/config#sip" target="_blank" rel="noopener" data-sip-phone-action="configure" data-sip-focus="configure">${label}</a>`;
    }

    function retrySeconds(ui) {
        const at = Date.parse((((ui.state.appState || {}).status) || {}).registration_retry_at || '');
        return at ? Math.max(0, Math.ceil((at - Date.now()) / 1000)) : 0;
    }

    function renderRetry(ui) {
        const line = ui.el.block.querySelector('.sip-retry');
        if (!line) return 0;
        const seconds = retrySeconds(ui);
        line.hidden = !seconds;
        line.textContent = seconds ? ui.text('retry_in', 'Next attempt in {seconds} s', { seconds }) : '';
        return seconds;
    }

    function renderBlock(ui) {
        const node = ui.el.block;
        const blocker = blockerOf(ui.state);
        const full = !!blocker && blocker.full;
        node.hidden = !full;
        if (!full) {
            node.removeAttribute('data-sip-block');
            patch(node, '');
            return;
        }
        node.setAttribute('data-sip-block', blocker.code);
        const [title, detail, action] = blockCopy(ui, blocker.code);
        patch(node, `<div class="sip-ring">${look().icon('phoneoff')}</div><h1>${esc(title)}</h1><p>${esc(detail)}</p>`
            + (action ? configLink(ui, 'sip-primary', esc(action)) : '')
            + (blocker.code === 'not_registered' ? '<div class="sip-retry" hidden></div>' : ''));
        renderRetry(ui);
    }

    /* ---------- dial view ---------- */

    function matchesMarkup(ui, blocker) {
        const text = ui.text;
        if (blocker && !blocker.full) {
            return `<span class="sip-hint">${esc(softReason(ui, blocker.code))} ${configLink(ui, 'sip-link', esc(text('open_config_short', 'Open configuration')))}</span>`;
        }
        if (!ui.matches.length) {
            const hint = ui.target
                ? text('hint_no_match', 'No contact matches. The number is dialed as it is.')
                : text('hint_type', 'Type a number or a few letters.');
            return `<span class="sip-hint">${esc(hint)}</span>`;
        }
        const exact = ui.from && ui.from === ui.target ? people().byNumber(ui.people, ui.target) : null;
        return ui.matches.map((match, index) => {
            const html = match.html || match;
            /* a number handed over by the People app says where it came from */
            let sub = html.sub || esc(kindLabel(ui, match.num.kind));
            if (!index && exact && exact.person.key === match.person.key) sub = esc(text('from_people', 'Taken from People'));
            return `<button type="button" class="sip-match${index ? '' : ' is-pre'}" data-sip-match="${index}" data-sip-focus="match:${esc(match.person.key)}">${look().avatar(partyOf(match.person))}<span class="sip-t"><b>${html.name}</b><small>${sub}</small></span></button>`;
        }).join('');
    }

    function renderDial(ui) {
        const el = ui.el;
        const text = ui.text;
        const input = ui.target;
        if (el.number.value !== input) el.number.value = input;
        el.number.classList.toggle('is-s1', input.length > 14 && input.length <= 20);
        el.number.classList.toggle('is-s2', input.length > 20 && input.length <= 32);
        el.number.classList.toggle('is-s3', input.length > 32);

        const blocker = blockerOf(ui.state);
        ui.matches = blocker && !blocker.full ? [] : computeMatches(ui);
        const box = el.matches;
        box.classList.remove('is-n0', 'is-n1', 'is-n2', 'is-n3');
        box.classList.add('is-n' + ui.matches.length);
        patch(box, matchesMarkup(ui, blocker));

        const target = currentTarget(ui);
        const favorite = !!target && isFavorite(ui, target.number, target.person);
        if (el.star.classList.contains('is-on') !== favorite || !el.star.sipDrawn) {
            el.star.sipDrawn = true;
            el.star.innerHTML = look().icon('star', favorite ? 'is-fill' : '');
            el.star.classList.toggle('is-on', favorite);
            el.star.setAttribute('aria-pressed', String(favorite));
        }
        const say = input ? text('call', 'Call') : (lastNumber(ui) ? text('last_number', 'Insert the last number') : text('call', 'Call'));
        const preparing = !ui.session && (ui.pending === 'dial' || ui.state.phase === 'preparing');
        el.dialcall.setAttribute('aria-label', say);
        el.dialcall.title = say;
        el.dialcall.setAttribute('aria-busy', String(preparing));
        el.dialcall.setAttribute('aria-disabled', String(preparing || !canDial(ui.state)));
        if (!input && (document.activeElement === el.back || document.activeElement === el.star)) el.dialcall.focus({ preventScroll: true });
        el.star.classList.toggle('is-ghost', !input);
        el.back.classList.toggle('is-ghost', !input);
    }

    function renderFavorites(ui) {
        const text = ui.text;
        const entries = people().favorites(ui.people, favoritesOf(ui.state)).slice(0, MAX_FAVORITES);
        const items = entries.map((entry, index) => {
            const person = entry.person;
            const stored = person && !person.only ? person.name : (entry.label || entry.target);
            const known = hasLetters(stored) && !/^sips?:/i.test(stored) && !stored.includes('@');
            const name = known ? stored : displayNumber(entry.target);
            const shown = known ? people().firstName(name) : name;
            const party = known ? { hue: look().hue(name), initials: people().initials(name) } : null;
            const label = text('call_name', 'Call {name}', { name });
            return `<button type="button" class="sip-fav" data-sip-favorite="${index}" data-sip-focus="fav:${esc(entry.target)}" aria-label="${esc(label)}" title="${esc(name)}">${look().avatar(party)}<span class="sip-n">${esc(shown)}</span></button>`;
        }).join('');
        patch(ui.el.favs, items + `<button type="button" class="sip-fav" data-sip-phone-action="favorite-add" data-sip-focus="fav-add" aria-label="${esc(text('add_favorite', 'Add to favorites'))}"><span class="sip-add">${look().icon('plus')}</span><span class="sip-n">${esc(text('favorite_new', 'New'))}</span></button>`);
        fadeFavorites(ui);
    }

    function fadeFavorites(ui) {
        const favs = ui.el.favs;
        favs.classList.toggle('is-more-r', favs.scrollWidth - favs.clientWidth - favs.scrollLeft > 2);
        favs.classList.toggle('is-more-l', favs.scrollLeft > 2);
    }

    /* ---------- recents and contacts ---------- */

    function starButton(ui, person) {
        return `<button type="button" class="sip-iconbtn${person.fav ? ' is-on' : ''}" data-sip-star="${esc(person.key)}" data-sip-focus="star:${esc(person.key)}" aria-pressed="${!!person.fav}" aria-label="${esc(ui.text('add_favorite', 'Add to favorites'))}" title="${esc(ui.text(person.fav ? 'favorite_remove' : 'add_favorite', person.fav ? 'Remove from favorites' : 'Add to favorites'))}">${look().icon('star', person.fav ? 'is-fill' : '')}</button>`;
    }

    function emptyMarkup(title, detail, extra) {
        return `<div class="sip-empty" role="status"><b>${esc(title)}</b>${detail ? `<p>${esc(detail)}</p>` : ''}${extra || ''}</div>`;
    }

    function noResults(ui) {
        const text = ui.text;
        return emptyMarkup(text('nothing_found', 'Nothing found'), text('nothing_found_hint', 'Check the spelling or dial the number directly.'),
            `<button type="button" class="sip-small" data-sip-phone-action="clear-search" data-sip-focus="clear-search">${esc(text('clear_search', 'Clear search'))}</button>`);
    }

    function callFacts(ui, row) {
        const text = ui.text;
        const duration = () => people().duration(row.seconds);
        if (row.kind === 'missed') return ['miss', text('call_missed', 'Missed')];
        if (row.kind === 'declined') return ['in', text('call_declined', 'Declined')];
        if (row.kind === 'unreached') {
            const busy = !!row.call && row.call.end_reason === 'busy';
            return ['out', busy ? text('fail_busy', 'Busy') : text('call_unreached', 'Not reached')];
        }
        if (row.kind === 'in') return ['in', `${text('incoming', 'Incoming')} · ${duration()}`];
        return ['out', `${text('outgoing', 'Outgoing')} · ${duration()}`];
    }

    function recentsMarkup(ui) {
        const text = ui.text;
        const calls = (ui.state.appState || {}).recent_calls || [];
        const groups = people().groupCalls(calls, ui.people, { filter: ui.filter, query: ui.query.trim(), now: Date.now(), lang: lang() });
        const html = groups.map(group => `<div class="sip-group">${esc(group.day)}</div>` + group.rows.map(row => {
            const remote = (row.call && row.call.remote_party) || row.number;
            const person = row.person;
            const [glyph, fact] = callFacts(ui, row);
            const key = esc(row.key);
            return `<div class="sip-item${row.kind === 'missed' ? ' is-missed' : ''}" data-sip-row="${esc(remote)}">${look().avatar(partyOf(person))}`
                + `<span class="sip-mid"><button type="button" class="sip-name" data-sip-focus="row:${key}">${esc(row.name)}${row.count > 1 ? `<i>(${Number(row.count)})</i>` : ''}</button>`
                + `<span class="sip-facts">${look().icon(glyph)}<span class="sip-r">${esc(fact)}</span></span></span><span class="sip-time">${esc(row.time)}</span>`
                + `<span class="sip-tools"><button type="button" class="sip-iconbtn" data-sip-copy="${esc(remote)}" data-sip-focus="copy:${key}" aria-label="${esc(text('copy_number', 'Copy number'))}" title="${esc(text('copy_number', 'Copy number'))}">${look().icon('copy')}</button>${person ? starButton(ui, person) : ''}</span>`
                + `<button type="button" class="sip-iconbtn sip-more" data-sip-more="${esc(remote)}" data-sip-focus="more:${key}" aria-haspopup="menu" aria-label="${esc(text('more', 'More'))}">${look().icon('more')}</button></div>`;
        }).join('')).join('');
        if (html) return html;
        if (ui.query.trim()) return noResults(ui);
        if (ui.filter === 'missed') return emptyMarkup(text('no_missed', 'No missed calls'), text('no_missed_hint', 'You find all calls under “All”.'));
        return emptyMarkup(text('history_empty', 'No calls yet.'), text('history_empty_hint', 'Your calls will appear here.'));
    }

    function contactRow(ui, person, section) {
        const numbers = person.nums.map(num => `<button type="button" class="sip-num" data-sip-number="${esc(num.value)}" data-sip-focus="num:${section}:${esc(person.key)}:${esc(num.value)}" title="${esc(displayNumber(num.value))}">${look().icon('phone')}${esc(kindLabel(ui, num.kind))}</button>`).join('');
        return `<div class="sip-item" data-sip-row="${esc(person.nums[0].value)}">${look().avatar(partyOf(person))}<span class="sip-mid"><button type="button" class="sip-name" data-sip-focus="person:${section}:${esc(person.key)}">${esc(person.name)}</button><span class="sip-nums">${numbers}</span></span>${starButton(ui, person)}</div>`;
    }

    function contactsView(ui) {
        const text = ui.text;
        const query = ui.query.trim().toLowerCase();
        const all = ui.people.filter(person => person.nums.length);
        const found = all
            .filter(person => !query || person.name.toLowerCase().includes(query) || person.nums.some(num => String(num.value).toLowerCase().includes(query)))
            .sort((a, b) => a.name.localeCompare(b.name, lang()));
        const loading = ui.contactsStatus === 'loading' || ui.contactsStatus === 'idle';
        const failed = ui.contactsStatus === 'error';
        let state = 'ready';
        if (loading) state = 'loading';
        else if (failed) state = 'error';
        else if (!all.length) state = 'empty';
        else if (!found.length) state = 'no-results';

        let html = '';
        if (failed) {
            html += `<div class="sip-empty" role="alert"><b>${esc(text.shared('load_failed', 'Could not load this view.'))}</b><button type="button" class="sip-small" data-sip-phone-action="contacts-retry" data-sip-focus="contacts-retry">${esc(text.shared('retry', 'Retry'))}</button></div>`;
        }
        const favorites = found.filter(person => person.fav);
        if (favorites.length && !query) html += `<div class="sip-group">${esc(text('favorites', 'Favorites'))}</div>` + favorites.map(person => contactRow(ui, person, 'fav')).join('');
        let letter = '';
        found.forEach(person => {
            const first = Array.from(person.name)[0] || '';
            const initial = /\p{L}/u.test(first) ? first.toLocaleUpperCase(lang()) : '#';
            if (initial !== letter) {
                letter = initial;
                html += `<div class="sip-group">${esc(letter)}</div>`;
            }
            html += contactRow(ui, person, 'all');
        });
        if (!found.length && !failed) {
            if (loading) html += `<div class="sip-empty" role="status"><p>${esc(text.shared('loading', 'Loading...'))}</p></div>`;
            else if (all.length) html += noResults(ui);
            else html += emptyMarkup(text('contacts_empty', 'No contacts with a phone number yet.'), text('contacts_empty_hint', 'Add phone numbers in the People app.'));
        }
        return { html, state, loading };
    }

    function renderList(ui) {
        const el = ui.el;
        const text = ui.text;
        const mode = ui.listMode;
        el.seg.querySelectorAll('[data-sip-list]').forEach(button => {
            const selected = button.dataset.sipList === mode;
            button.setAttribute('aria-selected', String(selected));
            button.tabIndex = selected ? 0 : -1;
        });
        el.chips.hidden = mode !== 'recents';
        el.chips.querySelectorAll('[data-sip-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.sipFilter === ui.filter)));
        const search = mode === 'recents' ? text('search_recents', 'Search calls') : text('contacts_search', 'Search contacts');
        el.search.placeholder = search;
        el.search.setAttribute('aria-label', search);
        if (el.search.value !== ui.query) el.search.value = ui.query;
        el.scroll.setAttribute('aria-label', mode === 'recents' ? text('tab_recents', 'Recents') : text('contacts', 'Contacts'));
        const view = mode === 'contacts' ? contactsView(ui) : null;
        if (view) {
            el.scroll.dataset.sipContactsState = view.state;
            el.scroll.setAttribute('aria-busy', String(view.loading));
        } else {
            delete el.scroll.dataset.sipContactsState;
            el.scroll.removeAttribute('aria-busy');
        }
        const shown = mode + ':' + ui.filter;
        const changedView = el.scroll.sipShown !== shown;
        el.scroll.sipShown = shown;
        patch(el.scroll, view ? view.html : recentsMarkup(ui));
        if (changedView) el.scroll.scrollTop = 0;
    }

    /* ---------- volume and devices, shared by the call panel and the settings sheet ---------- */

    function deviceOptions(ui, key) {
        const text = ui.text;
        const devices = ui.state.devices || {};
        const list = (key === 'mic' ? devices.inputs : devices.outputs) || [];
        return [{ id: '', label: text('system_default', 'System default') }].concat(list
            .filter(device => device.deviceId)
            .map((device, index) => ({
                id: device.deviceId,
                label: device.label || (key === 'mic'
                    ? text('microphone_number', 'Microphone {number}', { number: index + 1 })
                    : text('speaker_number', 'Speaker {number}', { number: index + 1 }))
            })));
    }

    function currentDevice(ui, key) {
        const preferences = ui.state.preferences || {};
        const wanted = (key === 'mic' ? preferences.input_device : preferences.output_device) || '';
        const options = deviceOptions(ui, key);
        return options.find(option => option.id === wanted) || options[0];
    }

    function deviceTitle(ui, key) {
        return key === 'mic' ? ui.text('microphone', 'Microphone') : ui.text('speaker', 'Speaker');
    }

    function selectMarkup(ui, key) {
        const current = currentDevice(ui, key);
        const label = `${deviceTitle(ui, key)}: ${current.label}`;
        return `<button type="button" class="sip-select" data-sip-select="${key}" data-sip-focus="select:${key}" aria-haspopup="menu" aria-label="${esc(label)}"><span>${esc(current.label)}</span>${look().icon('chevron')}</button>`;
    }

    function optionsMarkup(ui, key) {
        const current = currentDevice(ui, key);
        const rows = deviceOptions(ui, key).map(option => `<button type="button" class="sip-opt" role="menuitemradio" aria-checked="${option.id === current.id}" data-sip-device="${key}" data-sip-value="${esc(option.id)}" data-sip-focus="device:${key}:${esc(option.id)}">${look().icon(key === 'mic' ? 'mic' : 'vol')}<span>${esc(option.label)}</span>${look().icon('check', 'sip-chk')}</button>`).join('');
        return `<div class="sip-opts" role="menu" aria-label="${esc(deviceTitle(ui, key))}">${rows}</div>`;
    }

    function speakerNote(ui) {
        return `<p class="sip-note">${esc(ui.text('speaker_browser_default', 'Browser default output'))}</p>`;
    }

    function volumeMarkup(ui) {
        return `<div class="sip-vol">${look().icon('vol')}<input type="range" data-sip-phone="volume" min="0" max="100" step="1" aria-label="${esc(ui.text('speaker_volume', 'Speaker volume'))}"><span></span></div>`;
    }

    function syncVolume(ui, host) {
        const input = host && host.querySelector('[data-sip-phone="volume"]');
        if (!input) return;
        const stored = Number((ui.state.preferences || {}).volume);
        const percent = Math.round((Number.isFinite(stored) ? Math.max(0, Math.min(1, stored)) : 0) * 100);
        if (input.value !== String(percent)) input.value = String(percent);
        input.style.setProperty('--v', percent + '%');
        input.setAttribute('aria-valuetext', `${percent} %`);
        input.nextElementSibling.textContent = `${percent} %`;
    }

    /* ---------- settings sheet ---------- */

    function openSheet(ui) {
        const text = ui.text;
        const scrim = document.createElement('div');
        scrim.className = 'sip-scrim';
        const sheet = document.createElement('section');
        sheet.className = 'sip-sheet';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-label', text('settings', 'Settings'));
        sheet.innerHTML = `<header><h2>${esc(text('settings', 'Settings'))}</h2>${iconButton('sip-sclose', 'close-sheet', 'x', text('close', 'Close'))}</header>
            <div class="sip-body">
                <div class="sip-card sip-account-card"><div class="sip-line"><span class="sip-dot" aria-hidden="true"></span><b></b><span class="sip-grow"></span><span class="sip-domain"></span></div>${configLink(ui, 'sip-link', esc(text('open_config_short', 'Open configuration')) + look().icon('ext'))}</div>
                <div class="sip-card"><h3>${esc(text('microphone', 'Microphone'))}</h3><div class="sip-pick" data-sip-pick="mic"></div>
                    <div class="sip-line" style="margin-top:12px"><span class="sip-meter" aria-hidden="true"><i></i></span><button type="button" class="sip-small" data-sip-phone-action="mic-test" aria-pressed="false">${esc(text('mic_test', 'Test'))}</button></div>
                    <div class="sip-mictest sip-micwrap" hidden><div class="sip-aurabox sip-micaura"><span class="sip-av is-unknown" aria-hidden="true">${look().icon('mic')}</span></div></div></div>
                <div class="sip-card"><h3>${esc(text('speaker', 'Speaker'))}</h3><div class="sip-pick" data-sip-pick="speaker"></div>
                    ${volumeMarkup(ui)}
                    <div class="sip-line sip-toneline"><button type="button" class="sip-small sip-playtone" data-sip-phone-action="test-tone">${look().icon('play')}${esc(text('play_tone', 'Play sound'))}</button><span class="sip-ringline"><span>${esc(text('ringtone', 'Ringtone'))}</span><button type="button" class="sip-switch" role="switch" data-sip-phone-action="ringtone" aria-checked="true" aria-label="${esc(text('ringtone', 'Ringtone'))}"></button></span></div></div>
            </div>`;
        ui.el.inner.append(scrim, sheet);
        ui.sheet = { scrim, node: sheet };
        updateSheet(ui);
    }

    function updateSheet(ui) {
        if (!ui.sheet) return;
        const node = ui.sheet.node;
        const status = accountStatus(ui);
        const dot = node.querySelector('.sip-account-card .sip-dot');
        dot.classList.toggle('is-warn', status.tone === 'warn');
        dot.classList.toggle('is-bad', status.tone === 'bad');
        node.querySelector('.sip-account-card b').textContent = status.label;
        node.querySelector('.sip-domain').textContent = (ui.state.appState || {}).dial_domain || '';
        patch(node.querySelector('[data-sip-pick="mic"]'), selectMarkup(ui, 'mic'));
        patch(node.querySelector('[data-sip-pick="speaker"]'), ui.state.sinkSelectionSupported === false ? speakerNote(ui) : selectMarkup(ui, 'speaker'));
        syncVolume(ui, node);
        node.querySelector('[data-sip-phone-action="ringtone"]').setAttribute('aria-checked', String((ui.state.preferences || {}).ringtone_enabled !== false));
    }

    function removeSheet(ui) {
        if (!ui.sheet) return;
        ui.sheet.scrim.remove();
        ui.sheet.node.remove();
        ui.sheet = null;
    }

    /* ---------- menu and toast ---------- */

    function closeMenu(ui, restoreFocus) {
        const menu = ui.menu;
        if (!menu) return false;
        ui.menu = null;
        menu.observer.disconnect();
        ui.el.root.removeEventListener('scroll', menu.onScroll, true);
        menu.node.remove();
        if (restoreFocus && menu.invoker && menu.invoker.isConnected) menu.invoker.focus({ preventScroll: true });
        return true;
    }

    /* items: [{ icon, label, checked?, action }] */
    function openMenu(ui, x, y, items, width) {
        closeMenu(ui, false);
        const invoker = document.activeElement;
        const node = document.createElement('div');
        node.className = 'sip-menu';
        node.setAttribute('role', 'menu');
        node.dataset.sipLight = ui.el.root.dataset.sipLight || '';
        node.style.cssText = `position:fixed;z-index:100000;width:${Math.max(240, width || 0)}px`;
        items.forEach(item => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'sip-opt';
            button.setAttribute('role', item.checked === undefined ? 'menuitem' : 'menuitemradio');
            if (item.checked !== undefined) button.setAttribute('aria-checked', String(item.checked));
            button.innerHTML = `${look().icon(item.icon)}<span>${esc(item.label)}</span>`;
            button.addEventListener('click', event => {
                /* a double click on the menu does not press what lies under it */
                if (event.detail) ui.lastPress = { keyboard: false, name: 'menu', at: event.timeStamp, x: event.clientX, y: event.clientY };
                closeMenu(ui, true);
                item.action();
            });
            node.append(button);
        });
        document.body.append(node);
        node.style.left = Math.round(Math.max(8, Math.min(x, window.innerWidth - node.offsetWidth - 8))) + 'px';
        node.style.top = Math.round(Math.max(8, Math.min(y, window.innerHeight - node.offsetHeight - 8))) + 'px';
        node.addEventListener('contextmenu', event => event.preventDefault());
        node.addEventListener('keydown', event => {
            const buttons = Array.from(node.querySelectorAll('button'));
            const index = buttons.indexOf(document.activeElement);
            let next = -1;
            if (event.key === 'ArrowDown') next = (index + 1) % buttons.length;
            else if (event.key === 'ArrowUp') next = (index - 1 + buttons.length) % buttons.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = buttons.length - 1;
            else if (event.key === 'Escape' || event.key === 'Tab') closeMenu(ui, true);
            else return;
            event.preventDefault();
            event.stopPropagation();
            if (next >= 0) buttons[next].focus();
        });
        const onScroll = () => closeMenu(ui, false);
        ui.el.root.addEventListener('scroll', onScroll, true);
        /* the observer reports once on start; only a later change of size closes the menu */
        const size = () => `${document.documentElement.clientWidth}x${document.documentElement.clientHeight}x${ui.el.root.clientWidth}x${ui.el.root.clientHeight}`;
        const opened = size();
        const observer = new ResizeObserver(() => { if (size() !== opened) closeMenu(ui, false); });
        observer.observe(document.documentElement);
        observer.observe(ui.el.root);
        ui.menu = { node, invoker, observer, onScroll };
        node.querySelector('button')?.focus();
    }

    function toast(ui, message) {
        if (ui.disposed || !message) return;
        ui.el.inner.querySelector('.sip-toast')?.remove();
        clearTimeout(ui.toastTimer);
        const node = document.createElement('div');
        node.className = 'sip-toast';
        node.setAttribute('role', 'status');
        node.textContent = message;
        /* long reasons may break, short notices stay on one line */
        if (String(message).length > 40) node.style.cssText = 'white-space:normal;width:max-content;max-width:calc(100% - 32px);text-align:center';
        ui.el.inner.append(node);
        ui.toastTimer = setTimeout(() => node.remove(), Math.min(6000, 1800 + String(message).length * 40));
    }

    /* ---------- tone thread under the number ---------- */

    function drawThread(ui, age) {
        const canvas = ui.el.thread;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        if (!width || !height) return;
        if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
        }
        const g = canvas.getContext('2d');
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
        g.clearRect(0, 0, width, height);
        const tone = ui.pluck;
        const envelope = tone && age != null && age < 0.38 ? Math.exp(-age / 0.13) : 0;
        /* the line is also the focus mark of the number field: luminous phosphor wave on dark glass */
        const strong = document.activeElement === ui.el.number || envelope > 0.02;
        canvas.style.color = strong ? 'var(--sip-oled-accent)' : 'var(--sip-oled-line)';
        g.strokeStyle = getComputedStyle(canvas).color;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        const trace = () => {
            g.beginPath();
            for (let x = 0; x <= width; x++) {
                const u = x / width;
                const time = u * 0.009;
                let y = height / 2;
                if (envelope > 0) y += Math.pow(Math.sin(Math.PI * u), 1.4) * envelope * Math.cos(age * 34) * (height / 2 - 2) * 0.5 * (Math.sin(2 * Math.PI * tone[0] * time) + Math.sin(2 * Math.PI * tone[1] * time));
                if (x) g.lineTo(x, y);
                else g.moveTo(x, y);
            }
        };
        if (envelope > 0.02) {
            trace();
            g.save();
            g.globalAlpha = 0.28;
            g.lineWidth = 6;
            g.stroke();
            g.restore();
            trace();
            g.lineWidth = 2.1;
            g.stroke();
        } else {
            trace();
            g.lineWidth = strong ? 2 : 1;
            g.stroke();
        }
        /* both ends fade out */
        const fade = g.createLinearGradient(0, 0, width, 0);
        [[0, 0], [0.18, 1], [0.82, 1], [1, 0]].forEach(([stop, alpha]) => fade.addColorStop(stop, `rgba(0,0,0,${alpha})`));
        g.globalCompositeOperation = 'destination-in';
        g.fillStyle = fade;
        g.fillRect(0, 0, width, height);
        g.globalCompositeOperation = 'source-over';
    }

    function pluck(ui, frequencies) {
        ui.pluck = frequencies;
        cancelAnimationFrame(ui.threadFrame);
        clearTimeout(ui.threadTimer);
        const started = performance.now();
        if (look().calmMotion()) {
            drawThread(ui, 0.012);
            ui.threadTimer = setTimeout(() => drawThread(ui, null), 400);
            return;
        }
        const step = () => {
            const age = Math.max(0, (performance.now() - started) / 1000);
            drawThread(ui, age < 0.4 ? age : null);
            if (age < 0.4) ui.threadFrame = requestAnimationFrame(step);
        };
        step();
    }

    window.SipPhoneView = {
        MAX_FAVORITES, esc, lang, createText, blockerOf, canDial, refusal, partyOf, kindLabel, displayNumber, dialable, lastNumber,
        favoritesOf, isFavorite, currentTarget, padMarkup, skeleton, collect, patch, isWide, renderShell, renderRetry, renderDial,
        renderFavorites, fadeFavorites, renderList, deviceOptions, currentDevice, selectMarkup, optionsMarkup, speakerNote, volumeMarkup,
        syncVolume, openSheet, updateSheet, removeSheet, openMenu, closeMenu, toast, drawThread, pluck
    };
})();
