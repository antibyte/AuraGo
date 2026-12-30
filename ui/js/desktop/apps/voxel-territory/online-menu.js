import { identify, knownName, serverInfo } from './online-profile.js';
import { button, el, mapTitle } from './panels.js';
import { roles, teams } from './maps.js';
import { insignia } from './insignia.js';

const errors = { taken: 'nameTaken', name: 'nameRules', version: 'updateClient', invalid: 'profileError',
    latency: 'excessivePing', replaced: 'replaced', key: 'profileError', storage: 'saveFailed', busy: 'serverBusy' };
export const reason = code => errors[code] || 'offline';

// Embedded games may block form navigation before a submit event can fire.
// The default button also receives clicks from Enter. Keep browser validation.
function localAction(form, submit, action) {
    submit.type = 'submit';
    form.onsubmit = submit.onclick = event => {
        event.preventDefault();
        if (!submit.disabled && form.reportValidity()) return action();
    };
}

export function notice(root, tr, message, dismiss) {
    const panel = el('section', 'dialog');
    panel.classList.add('vt-dossier');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', tr('multiplayer'));
    const heading = el('h2', 'heading', tr('multiplayer'));
    heading.prepend(insignia('wings'));
    const status = el('p', 'netStatus', message);
    status.setAttribute('role', 'status');
    const body = el('div', 'netBody');
    const back = button(tr('back'), dismiss, 'option');
    panel.append(heading, status, body, back);
    root.replaceChildren(panel);
    root.className = 'vt-layer vt-modal';
    return { body, status, back };
}

const regions = [
    ['regionEU', 'https://auragobot.de'],
    ['regionUS', 'https://us.auragobot.de'],
];

export async function roster(root, tr, server, preset, launch, dismiss, error) {
    const { body, status, back } = notice(root, tr, tr('loading'), dismiss);
    const picker = el('fieldset', 'netRegions');
    if (!server || regions.some(([, host]) => server === host)) {
        const hint = tr('regionProfiles');
        picker.setAttribute('aria-label', tr('multiplayer'));
        for (const [label, host] of regions) {
            const option = button(tr(label), () => {
                // OpenGame stays embedded. Dedicated profiles belong to their host's browser storage.
                if (server && location.origin !== server) return roster(root, tr, host, preset, launch, dismiss);
                const url = new URL('/play/#multiplayer', host);
                url.searchParams.set('lang', document.documentElement.lang || 'de');
                if (!server) return window.open(url.href, '_blank', 'noopener,noreferrer');
                if (new URLSearchParams(location.search).get('observe') === '1') url.searchParams.set('observe', '1');
                location.assign(url.href);
            }, 'region');
            option.disabled = host === server;
            option.setAttribute('aria-pressed', String(option.disabled));
            picker.append(option);
        }
        status.before(picker, el('p', 'netHint', hint));
        if (!server) {
            status.hidden = true;
            picker.querySelector('button').focus();
            return;
        }
    }
    const show = code => { status.textContent = tr(reason(code)); };
    let info, name;
    try {
        [info, name] = await Promise.all([serverInfo(server), knownName(server)]);
    } catch (e) {
        if (!body.isConnected) return;
        show(e.message);
        body.append(button(tr('retry'), () => roster(root, tr, server, preset, launch, dismiss), 'launch'));
        return;
    }
    if (!body.isConnected) return;
    const site = mapTitle(info.index, tr) + '   /   ' + info.teamSize + ' × ' + info.teamSize;
    function enter() {
        back.onclick = dismiss;
        status.textContent = site;
        const identity = el('strong', 'callsign', name);
        const choose = (labels, selected) => {
            const select = el('select', 'select');
            for (const [i, label] of labels.entries()) select.append(new Option(tr(label), i, false, i === selected));
            return select;
        };
        const team = choose(teams, preset.team), role = choose(roles, info.mode === 'panzerfaust' ? 0 : preset.role);
        team.setAttribute('aria-label', tr('preferredSide'));
        role.setAttribute('aria-label', tr('classes'));
        role.disabled = info.mode === 'panzerfaust';
        const picks = el('div', 'netPair');
        picks.append(team, role);
        const start = play => launch({ server, play, team: +team.value, role: +role.value });
        const join = button(tr('deploy'), () => start(true), 'launch');
        const spectate = button(tr('observe'), () => start(false), 'option');
        const buttons = el('div', 'netPair');
        buttons.append(join, spectate);
        body.replaceChildren(identity, picks, buttons, el('p','netHint',tr('spectatorRule')),
            el('p','netHint','Enter  /  ' + tr('teamChat')), button(tr('recover'), () => edit(true), 'recover'));
        join.focus();
    }
    function edit(recover) {
        status.textContent = site;
        const form = el('form', 'netBody');
        const field = (key, length) => {
            const wrap = el('label', 'netLabel', tr(key)), input = el('input', 'netInput');
            input.autocomplete = 'off';
            input.spellcheck = false;
            input.maxLength = length;
            input.required = true;
            wrap.append(input);
            form.append(wrap);
            return input;
        };
        const user = field('callsign', 40);
        user.value = name;
        const code = recover && field('recovery', 40);
        if (code) code.type = 'password';
        const submit = el('button', 'launch', tr(recover ? 'recover' : 'createProfile'));
        form.append(el('small', 'netHint', tr('nameRules')), submit);
        if (!name) form.append(button(tr(recover ? 'createProfile' : 'recover'), () => edit(!recover), 'recover'));
        else back.onclick = enter;
        localAction(form, submit, async () => {
            picker.disabled = back.disabled = true;
            for (const n of form.elements) n.disabled = true;
            status.textContent = tr('loading');
            try {
                const res = await identify(server, recover ? 'recover' : 'register', user.value, code?.value);
                if (!form.isConnected) return;
                name = res.profile.name;
                const line = el('input', 'netInput');
                line.setAttribute('aria-label', tr('recovery'));
                line.readOnly = true;
                line.value = res.recovery;
                line.onclick = () => line.select();
                status.textContent = tr('recovery') + '  /  ' + name;
                const confirm = button(tr('savedCode'), () => {
                    picker.disabled = back.hidden = false;
                    enter();
                }, 'launch');
                body.replaceChildren(line, el('p','netHint',tr('keepCode')), confirm);
                back.hidden = true;
                line.select();
            } catch (e) {
                picker.disabled = false;
                show(e.message);
                for (const n of form.elements) n.disabled = false;
            } finally { back.disabled = false; }
        });
        body.replaceChildren(form);
        (code && name ? code : user).focus();
    }
    if (name && !['invalid','key'].includes(error)) enter();
    else edit(!!name);
    if (error) show(error);
}

// All names and chat messages enter text nodes. No HTML or chat transcript
// is written to the offline campaign, local storage or a diagnostic log.
export function teamFeed(parent, tr) {
    const feed = el('section', 'teamFeed');
    feed.setAttribute('role', 'log');
    feed.setAttribute('aria-label', tr('teamChat'));
    const info = el('p', 'netSaving');
    info.setAttribute('role', 'status');
    const warning = el('p', 'netLatency');
    warning.setAttribute('role', 'status');
    parent.append(feed, info, warning);
    return {
        receive(m) {
            if (m.k === 'latency') {
                warning.textContent = m.ms > 0 ? tr('highPing') + '  ·  ' + m.ms + ' ms' : '';
            } else if (m.k === 'chat') {
                const row = el('div');
                row.append(el('strong', '', m.name + '  /  '), m.text);
                if (feed.childElementCount >= 5) feed.firstChild.remove();
                feed.append(row);
                setTimeout(() => row.remove(), 9500);
            } else if (m.k === 'saving' || m.k === 'saved') {
                if (m.n >= Number(info.dataset.n || 0)) {
                    info.dataset.n = m.n;
                    info.textContent = m.k === 'saving' ? 'XP…' : m.ok ? '' : tr('saveFailed');
                }
            }
        },
        open(layer, send, close) {
            const form = el('form', 'teamCompose'), input = el('input','netInput');
            input.placeholder = tr('teamChat');
            input.setAttribute('aria-label', input.placeholder);
            input.maxLength = 160;
            input.autocomplete = 'off';
            const leave = button('×', close, 'option');
            leave.setAttribute('aria-label',tr('back'));
            const accept = el('button', 'launch', '↵');
            accept.setAttribute('aria-label', tr('sendChat'));
            form.append(input, accept, leave);
            localAction(form, accept, () => {
                if (input.value.trim()) send('chat', { text: input.value.trim() });
                close();
            });
            layer.className = 'vt-layer vt-chat';
            layer.replaceChildren(form);
            input.focus();
        },
        clear() { warning.textContent = info.textContent = ''; delete info.dataset.n; feed.replaceChildren(); },
    };
}
