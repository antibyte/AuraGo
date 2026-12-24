// Fritz Deluxe is independent of the read-only dashboard widget.
(function () {
    'use strict';
    const windows = new Map();
    let serial = 0;
    const images = '/img/fritz-deluxe';
    const icons = {
        overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
        internet: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20 M12 2Q3 12 12 22Q21 12 12 2Z',
        phone: 'M4 3l4-1 3 6-3 2q2 4 6 6l2-3 6 3-1 4q-1 3-6 1A22 22 0 0 1 3 9Q1 4 4 3Z',
        network: 'M9 2h6v6H9z M2 16h6v6H2z M16 16h6v6h-6z M12 8v4M5 16v-4h14v4',
        wlan: 'M2 8q10-9 20 0 M5 12q7-6 14 0 M8 16q4-3 8 0 M11 20h2',
        home: 'M3 11l9-8 9 8v10H3z M12 12v5 M9 15h6',
        storage: 'M3 14l3-10h12l3 10v6H3zM3 14h18M7 17h1 M11 17h1',
        tv: 'M2 5h20v13H2zM8 21h8M12 18v3',
        diagnosis: 'M2 12h5l3-9 4 18 3-9h5',
        system: 'M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11 M13 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
        guest: 'M14 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M3 21v-2q0-5 7-5 4 0 5 2M19 11v6M16 14h6',
        play: 'M6 3l14 9-14 9z', refresh: 'M21 3v6h-6M21 9a9 9 0 1 0 0 6', next: 'M9 5l7 7-7 7',
        search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6', close:'M6 6l12 12M6 18L18 6',
        classic:'M3 5h1M3 12h1M3 19h1M9 5h12M9 12h12M9 19h12', quick:'M3 3h18v7H3zM3 14h7v7H3zM14 14h7v7h-7z',
        mail:'M11 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0M22 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0M6 16.5h12',
        calls:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2', contacts:'M5 3h15v18H5zM3 7h3m-3 5h3m-3 5h3M15 9a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M9 17q0-6 7-3l1 3',
        prev:'M15 5l-7 7 7 7', out:'M13 4h7v7m0-7L10 14M9 5H4v15h15v-5',
        clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
        down:'M12 4v16M5 13l7 7 7-7', up:'M12 20V4M5 11l7-7 7 7',
        copy:'M9 9h12v12H9zM15 5V3H3v12h2', port:'M4 13V5h16v8l-4 3v3H8v-3zM8 5v4m4-4v4m4-4v4',
        lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3', stop:'M5 5h14v14H5z',
        menu: 'M3 5h18M3 12h18M3 19h18'
    };
    const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg>`;
    const nav = Object.keys(icons).slice(0, 10);
    const group = { mail: 'phone', calls: 'phone', contacts: 'phone', ports: 'internet', guest: 'wlan' };
    const readPref = (key, fallback) => { try { return localStorage.getItem('aurago.fritz.' + key) || fallback; } catch (_) { return fallback; } };
    const savePref = (key, value) => { try { localStorage.setItem('aurago.fritz.' + key, value); } catch (_) {} };
    function dispose(id) { windows.get(id)?.(); windows.delete(id); }
    function render(host, id, context) {
        dispose(id);
        const tv = window.FritzTV;
        const { esc, t, openApp } = context;
        const e = v => esc(String(v ?? '')).replaceAll('"','&quot;').replaceAll("'",'&#39;');
        const tr = k => t('desktop.' + k);
        const f = k => tr('fdx_' + k);
        const w = k => tr('widget_fritzbox_' + k);
        const labels = { overview: tr('mc_tab_overview'), internet: 'Internet', phone: w('page_telephony'), wlan: 'WLAN', home: 'Smart Home', system: tr('category_system') };
        const label = k => labels[k] || f(k);
        const menu = {
            internet: [f('lines'),f('filter'),f('ports'),'IPv6','DNS','VPN','MyFRITZ!'],
            phone: [f('numbers'),f('contacts'),f('rules'),f('mail') + ' → ' + f('greeting'),'DECT','Fax'],
            network: ['Mesh','LAN','DHCP','IP'], wlan: ['SSID',f('channel'),f('security'),'WPS',f('schedule'),f('guest')],
            home: [w('page_devices'),f('templates')], storage: ['USB','FRITZ!NAS','SMB','FTP',tr('category_media')],
            tv: ['DVB-C',f('scan')], diagnosis: [f('security'),f('energy'),f('logs')],
            system: [f('users'),f('backup'),f('update'),f('energy'),'LED',f('logs')]
        };
        const root = document.createElement('div');
        root.className = 'fdx';
        host.replaceChildren(root);
        const uid = 'fdx-' + ++serial;
        root.innerHTML = `<header><button class="fdx-menu" data-do="menu" aria-label="${e(tr('sheets_navigation'))}" aria-controls="${uid}-nav" aria-expanded="false">${icon('menu')}</button>
            <img src="${images}.svg" alt=""><strong>Fritz <span>Deluxe</span></strong><span class="fdx-model"></span>
            <button data-do="jump" aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k" aria-label="${e(f('jump'))}" title="${e(f('jump'))}">${icon('search')}<span>${e(f('jump'))}</span><kbd>${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd></button>
            <div class="fdx-layout"><button data-do="layout"></button><button data-do="current" aria-pressed="true"></button></div><button data-do="refresh" title="${e(tr('context_refresh'))}" aria-label="${e(tr('context_refresh'))}">${icon('refresh')}</button></header>
            <div class="fdx-body"><nav id="${uid}-nav" aria-label="${e(tr('sheets_navigation'))}"></nav><main tabindex="-1"></main></div>
            <div class="fdx-notice" role="status" hidden></div><dialog aria-labelledby="${uid}-title"></dialog>`;
        const q = sel => root.querySelector(sel);
        const main = q('main'), dialog = q('dialog');
        let status = {}, caps = {}, pendingCaps, pendingOverview, page = 'overview', revision = '', data = {}, classic = readPref('layout', '') === 'classic';
        let sampled, plot, filter = '', filterQuery = '', currentTV;
        let disposed = false, epoch = 0, busy = false, timer, noticeTimer, callback, source, tvEntries = [], listLimit = 100;
        let cable = [], online = [], channel, lease, pendingTuner, hls, playEpoch = 0, loadingCatalog = false;
        const abort = new AbortController();
        const api = (path, body) => tv.request(path, body, abort.signal);
        const btn = (action, text, value = '', cls = '', disabled = false, pressed) =>
            `<button type="button" class="${cls}" data-do="${action}" data-value="${e(value)}" ${disabled ? 'disabled' : ''}${pressed == null ? '' : ` aria-pressed="${pressed}"`}>${text}</button>`;
        const go = (dest, txt, cls) => btn('go',txt || e(label(dest)),dest,cls);
        const card = (title, inner, cls = '') => `<section class="fdx-card ${cls}"><h3>${title}</h3>${inner}</section>`;
        const note = text => `<p class="fdx-muted">${e(text)}</p>`;
        const pair = (key,value) => `<div class="fdx-line"><span>${e(key)}</span><b>${e(value === '' ? '—' : value ?? '—')}</b></div>`;
        const row = (key, value, dest) => go(dest,`<span>${e(key)}</span><b>${e(value ?? '—')}</b>${icon('next')}`,'fdx-line');
        const field = (name,title,value = '',attrs = '') => `<label>${e(title)}<input name="${name}" value="${e(value)}" ${attrs}></label>`;
        const check = (name,title,active = false) => `<label class="fdx-check"><input type="checkbox" name="${name}" ${active ? 'checked' : ''}>${e(title)}</label>`;
        const search = () => `<label class="fdx-search">${icon('search')}<input type="search" data-search placeholder="${e(tr('search'))}" aria-label="${e(tr('search'))}"></label>`;
        const iconAction = (action, glyph, title, value = '') => `<button type="button" class="fdx-tool" data-do="${action}" data-value="${e(value)}" title="${e(title)}" aria-label="${e(title)}">${icon(glyph)}</button>`;
        const state = value => tr(value ? 'on' : 'off');
        const readonly = () => !!(context.readonly || status.readonly);
        const can = (service,action) => !!caps.services?.[service]?.[action];
        const unavailable = () => note(f('noaccess'));
        const showError = err => {
            if (disposed || err?.name === 'AbortError') return;
            const key = String(err?.message);
            flash(f(['conflict','unknown','playlist','ffmpeg'].includes(key) ? key : key === 'connect_failed' ? 'failure' : 'noaccess'));
        };
        function flash(text, success = false) {
            clearTimeout(noticeTimer);
            q('.fdx-notice').textContent = text;
            q('.fdx-notice').hidden = false;
            noticeTimer = setTimeout(() => { q('.fdx-notice').hidden = true; }, success ? 1800 : 6500);
        }
        function modal(title, content, accept, fn) {
            dialog.innerHTML = `<form><h3 id="${uid}-title">${e(title)}${iconAction('cancel','close',tr('close'))}</h3>${content}<div class="fdx-tools">${btn('cancel',e(tr('cancel')))}
                <button class="fdx-primary">${e(accept)}</button></div></form>`;
            callback = fn;
            dialog.showModal();
        }
        function navPaint() {
            root.classList.toggle('fdx-classic', classic);
            const swap = classic ? 'quick' : 'classic';
            const button = q('[data-do="layout"]');
            for (const [el,kind] of [[button,swap],[q('[data-do=current]'),classic ? 'classic' : 'quick']]) {
                el.innerHTML = icon(kind) + `<span>${e(f(kind))}</span>`;
                el.title = f(kind);
                el.dataset.layout = kind;
                el.setAttribute('aria-label', f(kind));
                el.setAttribute('aria-pressed',String(kind!==swap));
            }
            if (!q('nav footer')) q('nav').innerHTML = nav.map(k =>
                btn('go',icon(k) + e(label(k)) + (k === 'phone' ? '<i hidden></i>' : ''), k)).join('') + '<footer></footer>';
            root.querySelectorAll('nav button').forEach(el => {
                const active = el.dataset.value===(group[page] || page);
                el.classList.toggle('fdx-active',active);
                if (active) el.setAttribute('aria-current','page');
                else el.removeAttribute('aria-current');
            });
            routerLabel();
            updateBadge();
        }
        function routerLabel() {
            q('.fdx-model').textContent = page==='overview' || page==='internet' ? '' : caps.model || '';
            q('nav footer').innerHTML = caps.web ? `<a href="${e(caps.web)}" target="_blank" rel="noopener noreferrer" title="${e(f('open'))}">${icon('out')}<span>FRITZ!OS ${e(caps.version || '')}<small>${e(status.host || new URL(caps.web).hostname)}</small></span></a>` : '';
        }
        function expand(open) {
            root.classList.toggle('fdx-expanded',open);
            q('.fdx-menu').setAttribute('aria-expanded',String(open));
            if (open) q('nav .fdx-active')?.focus();
        }
        function jump() {
            expand(false);
            const items = [...nav,...Object.keys(group)];
            const targets = items.map(k => {
                const hints = (menu[k] || []).join(' · ');
                return btn('jump-to', icon(icons[k] ? k : group[k]) + `<span>${e(label(k))}<small>${e(hints || (group[k] ? label(group[k]) : ''))}</small></span>` + icon('next'),k,'fdx-line');
            });
            dialog.innerHTML = `<h3 id="${uid}-title">${e(f('jump'))}${iconAction('cancel','close',tr('close'))}</h3>
                <input type="search" data-find aria-label="${e(f('jump'))}" placeholder="${e(tr('search'))}" autofocus>
                <div class="fdx-results">${targets.join('')}<p hidden>${e(tr('people_no_results_title'))}</p></div>`;
            const input = q('[data-find]');
            const rows = [...dialog.querySelectorAll('[data-do=jump-to]')];
            input.oninput = () => {
                const term = input.value.toLocaleLowerCase().trim();
                rows.forEach(el => {el.hidden = !el.textContent.toLocaleLowerCase().includes(term);});
                q('.fdx-results p').hidden = rows.some(el => !el.hidden);
                q('.fdx-results').scrollTop = 0;
            };
            dialog.onkeydown = ev => {
                const visible = rows.filter(el => !el.hidden);
                if (!visible.length) return;
                if (ev.key === 'Enter' && ev.target === input) visible[0].click();
                if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
                ev.preventDefault();
                const i = visible.indexOf(ev.target);
                if (ev.key === 'ArrowUp' && i===0) input.focus();
                else visible[ev.key === 'ArrowUp' ? (i<0 ? visible.length-1 : i-1) : (i+1)%visible.length].focus();
            };
            dialog.onclose = () => { dialog.onkeydown = null; dialog.onclose = null; if (!dialog.open) dialog.replaceChildren(); };
            dialog.showModal();
        }
        function updateBadge() {
            const badge = q('nav [data-value=phone] i');
            const count = unread().length;
            badge.hidden = !count;
            badge.textContent = count || '';
        }
        function webLink(url) {
            return url ? `<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${e(f('open'))} ↗</a>` : '';
        }
        function linkOS(where) {
            if (!caps.web) return '';
            const area = group[where] || where;
            return `<section class="fdx-os"><div><b>${e(label(area))}</b> · ${e((menu[area] || []).join(' · '))}<small>${e(f('external'))}</small></div>
                 ${webLink(caps.web)}</section>`;
        }
        function setup(error = '') {
            stop();
            root.classList.add('fdx-setup');
            q('[data-do=refresh]').classList.remove('fdx-loading');
            q('.fdx-model').textContent = '';
            const locked = !status.authenticated;
            main.innerHTML = `<div class="fdx-welcome"><div class="fdx-intro"><img src="${images}-unit.svg" alt="">
                <div><small>AuraGo Desktop</small><h2>Fritz Deluxe</h2><b>${e(status.host || 'FRITZ!Box')}</b></div></div>
                <form data-login>
                ${error ? note(error) : ''}${status.reuse ? check('reuse', f('reuse'), true) : ''}
                <div class="fdx-login" ${status.reuse ? 'hidden' : ''}>
                ${field('host',tr('qc_host'),status.host,locked ? 'readonly' : 'required')}
                ${field('username',tr('qc_username'),'','autocomplete="username"')}
                ${field('password',tr('qc_password'),'','type="password" autocomplete="current-password"')}
                ${locked ? '' : `<details><summary>${e(tr('mc_editor_section_advanced'))}</summary>${check('https','HTTPS',status.https)}
                <div class="fdx-tools">${field('port','TR-064','49000','type="number" min="1" max="65535"')}${field('webPort','FRITZ!OS','','type="number" min="1" max="65535"')}</div></details>`}</div>
                ${locked ? '' : check('save', f('save'), true)}
                ${note((status.provider || 'AuraGo') + ' · ' + f('notice') + (locked ? '' : ' ' + f('remember')))}
                <button class="fdx-primary" ${readonly() ? 'disabled' : ''}>${e(readonly() ? tr('ha_readonly') : tr('qc_connect'))}</button>
                ${webLink(status.web)}</form></div>`;
            const form = q('[data-login]');
            const updateLink = () => {
                const link = form.querySelector('a');
                if (!link || locked) return;
                const el = form.elements;
                const host = el.host.value.trim(), port = el.webPort.value;
                const valid = /^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$/.test(host) && el.webPort.validity.valid;
                link.hidden = !el.reuse?.checked && !valid;
                link.href = el.reuse?.checked || !valid ? status.web : (el.https.checked ? 'https://' : 'http://') + host + (port ? ':'+port : '');
            };
            form.addEventListener('input',updateLink);
        }
        async function start() {
            const n = ++epoch;
            clearTimeout(timer);
            pendingOverview?.abort();
            sampled = plot = null;
            caps = {}; data = {}; pendingCaps = null; revision = '';
            root.classList.add('fdx-setup');
            main.innerHTML = note(tr('loading'));
            try {
                const current = await api('status');
                if (disposed || n !== epoch) return;
                status = current;
                if (!status.connected) { setup(); return; }
                root.classList.remove('fdx-setup');
                pendingCaps = api('capabilities');
                // Release the login form as soon as the interactive shell is ready.
                navigate('overview').catch(showError);
            } catch (err) {
                if (!disposed && n === epoch) setup(f('failure'));
            }
        }
        const boxes = () => data.mailboxes?.boxes || [];
        const messages = () => boxes().flatMap(b => (b.Messages || []).map(m => ({...m, index: b.Index, box: b.Name})));
        const unread = () => messages().filter(m => !m.Read);
        const byDate = msg => {
            const v = String(msg.Date || '').match(/^(\d+)\.(\d+)\.(\d+)\s+(\d+):(\d+)/);
            return v ? Date.UTC(+v[3] % 100 + 2000, +v[2] - 1, +v[1], +v[4], +v[5]) : 0;
        };
        const number = x => String(x || '').replace(/[()\s./-]/g, '');
        const phoneOK = nr => /^\+?[0-9]{2,30}$/.test(number(nr));
        const dialButton = (nr, primary) => phoneOK(nr) ? btn('callback', icon('phone') + e(f('callback')),number(nr),primary ? 'fdx-primary' : '',readonly()) : '';
        const locale = window.i18n?.getLanguage?.() || document.documentElement.lang || undefined;
        const decimal = new Intl.NumberFormat(locale,{maximumFractionDigits:2});
        const trimNumber = n => decimal.format(n);
        const speed = bps => bps == null ? '—' : trimNumber(bps/1e6) + ' Mbit/s';
        const bytes = size => {
            if (size == null) return '—';
            const unit = Math.min(4, Math.floor(Math.log10(Math.max(1,size))/3));
            return trimNumber(size / 1000**unit) + ' ' + ['B','kB','MB','GB','TB'][unit];
        };
        function duration(seconds, unitDisplay='short') {
            if (seconds == null) return '—';
            return [['day',86400,0],['hour',3600,24],['minute',60,60],['second',1,60]]
                .map(([unit,scale,limit]) => {
                    const value = Math.floor(seconds/scale) % (limit || Infinity);
                    return value || (!seconds && scale===1) ? value.toLocaleString(locale,{style:'unit',unit,unitDisplay}) : '';
                }).filter(Boolean).slice(0,2).join(' ');
        }
        // Keep the focusable chart surface mounted when a live reading arrives.
        function monitor() {
            return `<section class="fdx-hero" data-monitor><div class="fdx-router"><div class="fdx-art"><img src="${images}-unit.svg" alt=""></div>
                <div data-router></div></div><div class="fdx-graph"><div class="fdx-rates"></div>
                <div data-plot aria-label="${e(w('page_traffic'))}"></div></div></section>`;
        }
        function traffic() {
            const { monitor: m, link, status: net } = data.internet || {};
            const down = m?.downstream_bytes_per_s?.slice(-60) || [];
            const up = m?.upstream_bytes_per_s?.slice(-60) || [];
            const last = Math.max(down.length,up.length)-1;
            const max = Math.max(1,...down,...up);
            const access = link?.access_type?.replace('X_AVM-DE_', '') || '';
            const accessName = /^(dsl|cable|ethernet|fiber|mobile)$/i.test(access) ? w('access_'+access.toLowerCase()) : access;
            const cap = [link?.max_downstream_bps || m?.max_downstream_bytes_per_s * 8, link?.max_upstream_bps || m?.max_upstream_bytes_per_s * 8];
            const capacity = cap.some(Boolean) ? cap.map(n=>n ? trimNumber(n/1e6) : '—').join(' / ')+' Mbit/s' : '';
            const since = net?.connected && net.uptime > 0 ? w('connected_for').replace('{duration}', duration(net.uptime,'long')) : '';
            const badge = q('[data-state]');
            const readOnly = readonly() ? tr('ha_readonly') : '';
            badge.textContent = [readOnly,net && w(net.connected?'online':'offline')].filter(Boolean).join(' · ');
            badge.dataset.state = net ? (net.connected ? 'online' : 'offline') : '';
            q('[data-time]').textContent = sampled ? tr('ha_updated')+' '+sampled.toLocaleTimeString(locale) : '';
            q('[data-router]').innerHTML = `<small>${e([accessName,'FRITZ!OS '+(caps.version || '…')].filter(Boolean).join('  ·  '))}</small>
                <h3>${e(caps.model || 'FRITZ!Box')}</h3>${capacity ? `<b>${e(capacity)}</b>` : ''}
                ${since ? `<small>${icon('clock')}${e(since)}</small>` : ''}`;
            const surface = q('[data-plot]');
            const delta = Number(m?.interval_seconds) || 0;
            const age = i => i===last ? f('now') : delta ? '−'+duration((last-i)*delta) : '#'+(i+1);
            const point = (series,i) => series.at(i-last-1);
            const height = y => 78 - y / max * 71;
            const x = i => 400*i/Math.max(1,last);
            const line = (values,k) => {
                if (values.length<2) return '';
                const first = last+1-values.length;
                const d = values.map((y,i)=>`${x(first+i)},${height(y)}`).join(' ');
                return `<g class="fdx-${k}"><defs><linearGradient id="${uid}-${k}" x2="0" y2="1">
                    <stop stop-color="currentColor" stop-opacity=".32"/><stop offset="1" stop-color="currentColor" stop-opacity=".035"/></linearGradient></defs>
                    <path d="M${d}V80H${x(first)}Z" fill="url(#${uid}-${k})"/><polyline points="${d}" fill="none" stroke="currentColor" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-width="2.1"/></g>`;
            };
            const held = surface.matches(':hover,:focus') ? plot?.cursor : undefined;
            plot = {last, show(i=last) {
                i = Math.max(0,Math.min(last,i));
                const cursor = i<last;
                plot.cursor = cursor ? i : undefined;
                const dl = down.length ? point(down,i) : !cursor ? link?.byte_receive_rate : null;
                const ul = up.length ? point(up,i) : !cursor ? link?.byte_send_rate : null;
                const rates = [dl,ul].map(v=>speed(v==null ? null : v*8));
                q('.fdx-rates').innerHTML = ['down','up'].map((k,n)=>`<div class="fdx-${k}">${icon(k)}<span>${e(w(n?'upload':'download'))}<b>${e(rates[n])}</b></span></div>`).join('');
                if (last<1) return;
                surface.setAttribute('aria-valuenow',i);
                surface.setAttribute('aria-valuetext',age(i)+' · '+w('download')+' '+rates[0]+' · '+w('upload')+' '+rates[1]);
                q('[data-cursor]').innerHTML = `<path d="M${x(i)} 0V80" stroke="currentColor" stroke-dasharray="3 3" opacity="${cursor ? .7 : .2}"/>` +
                    [dl,ul].map((v,n)=>v==null ? '' : `<circle class="fdx-${n?'up':'down'}" cx="${x(i)}" cy="${height(v)}" r="3.7" fill="currentColor"/>`).join('');
                q('[data-age]').textContent = cursor ? age(i) : '';
            }};
            if (last>0) {
                surface.tabIndex=0;
                surface.setAttribute('role','slider');
                surface.setAttribute('aria-valuemin','0');
                surface.setAttribute('aria-valuemax',last);
                surface.innerHTML=`<svg viewBox="0 0 400 80" preserveAspectRatio="none" aria-hidden="true">${line(down,'down')}${line(up,'up')}<g data-cursor></g></svg>
                    <small>${e(age(0))}<b data-age></b>${e(f('now'))}</small>`;
            } else {
                for (const attr of ['role','tabindex','aria-valuemin','aria-valuemax','aria-valuenow','aria-valuetext']) surface.removeAttribute(attr);
                surface.innerHTML=`<div class="fdx-quiet">${icon('diagnosis')}${e(data.internet===undefined ? tr('loading') : w('page_traffic')+' · —')}</div>`;
            }
            plot.show(held);
        }
        const launch = (dest, title, action = 'go', glyph = dest) => btn(action,icon(glyph)+`<span>${e(title)}</span><b></b>${icon(action==='teevee'?'out':'next')}`,dest,'fdx-line');
        function overview() {
            const stats = [['network',w('page_devices')],['wlan','WLAN'],['guest',f('guest')]];
            const groupCard = (glyph, title, content) => card(icon(glyph)+e(title),content,'fdx-group fdx-'+glyph);
            if (classic) return monitor() + `<div class="fdx-grid fdx-index">
              ${groupCard('internet',w('page_connection'),launch('internet','Internet')+launch('system','FRITZ!OS')+launch('diagnosis',f('logs')))}
              ${groupCard('network',f('network'),stats.map(([dest,title]) => launch(dest,title)).join(''))}
              ${groupCard('phone',label('phone'),launch('mail',f('mail'))+launch('calls',f('calls'))+launch('contacts',f('contacts')))}
              ${groupCard('tv',f('tv'),launch('cable',f('cable'),'tv-source','port') + launch('online','Internet-TV','tv-source','internet') + launch('teevee','TeeVee','teevee','play'))}</div>`;
            const last = readPref('last','');
            return monitor()+`<div class="fdx-cards">${stats.map(([dest,title]) => go(dest, icon(dest)+`<span><b>${e(title)}</b><small>…</small></span>`+icon('next'),'fdx-short fdx-'+dest)).join('')}</div>
            <div class="fdx-grid">
                ${card(icon('mail')+e(f('mail'))+'<i data-new></i>',`<div data-latest></div><div class="fdx-tools"><span data-dial></span>${go('mail',e(f('mail'))+icon('next'))}</div>`,'fdx-feature fdx-phone')}
                ${card(icon('tv')+e(f('tv')),`${go('tv',icon('play')+`<span>${last ? `<small>${e(f('last'))}</small>` : ''}<b>${e(last || f('live'))}</b></span>`,'fdx-film')}<div class="fdx-tools">${btn('tv-source',e(f('cable')),'cable')}${btn('tv-source','Internet-TV','online')}${btn('teevee','TeeVee'+icon('out'))}</div>`,'fdx-feature fdx-tv')}
            </div>`;
        }

        // Leave navigation, focus and scroll position intact while each card loads.
        function updateOverview(part) {
            const put = (dest, value) => {
                const field = main.querySelector(`[data-value="${dest}"] ${classic ? 'b' : 'small'}`);
                if (!field) return;
                field.textContent = value;
                field.classList.toggle('is-pending',value==='…');
                field.classList.toggle('is-active',value===state(true) || value===w('online') || (dest==='mail' && parseInt(value,10)>0));
            };
            const pending = key => data[key] === undefined ? '…' : '—';
            if (!part || part === 'capabilities') {
                if (classic) put('system', caps.version || '…');
                q('main [data-value=cable]').hidden = !caps.services?.['X_AVM-DE_Media'];
            }
            if (!part || part === 'internet' || part === 'capabilities') {
                const net = data.internet?.status;
                if (classic) put('internet', net ? w(net.connected?'online':'offline') : pending('internet'));
                traffic();
            }
            if (!part || part === 'network') {
                const net = data.network;
                put('network', net?.active_hosts ?? net?.hosts?.filter(h => h.active).length ?? pending('network'));
            }
            if (!part || part === 'wlan') {
                const radios = data.wlan?.radios || [];
                const guest = radios.find(r => r.Kind === 'guest');
                const home = radios.filter(r => r.Kind !== 'guest');
                put('wlan', home.length ? state(home.some(r => r.Enabled)) : pending('wlan'));
                put('guest', guest ? state(guest.Enabled) : pending('wlan'));
            }
            if (!part || part === 'mailboxes') {
                updateBadge();
                const available = !!data.mailboxes?.boxes;
                const count = unread().length;
                if (classic) { put('mail',available ? (count ? count+' '+f('new').toLocaleLowerCase() : '0') : pending('mailboxes')); return; }
                const last = unread().sort((a,b) => byDate(b)-byDate(a))[0] || messages().sort((a,b) => byDate(b)-byDate(a))[0];
                q('[data-new]').textContent = available && count ? count+' '+f('new').toLocaleLowerCase() : '';
                q('[data-latest]').innerHTML = last ? `<div class="fdx-person"><i>${e((last.Name || '#')[0])}</i><div><b>${e(last.Name || last.Number || w('unknown_caller'))}</b>
                    <small>${e(last.Date)} · ${e(last.Duration)}</small></div></div>${last.Text ? note(last.Text.slice(0,120)) : ''}` : note(available ? f('empty') : data.mailboxes === undefined ? tr('loading') : f('noaccess'));
                const dial = q('[data-dial] button');
                if (!dial || dial.dataset.value !== number(last?.Number) || dial.disabled !== readonly()) {
                    q('[data-dial]').innerHTML = dialButton(last?.Number,true);
                }
                q('[data-dial]').hidden = !phoneOK(last?.Number);
            }
        }

        function change(action,target,value,before,text,extra = {},cls = '',pressed) {
            return btn('change',e(text),JSON.stringify({action,target,value,before,...extra}),cls,readonly(),pressed);
        }
        const toggle = (action,target,enabled,extra) => change(action,target,enabled ? '0' : '1',enabled ? '1' : '0',state(enabled),extra,'fdx-toggle' + (enabled ? ' is-on' : ''),!!enabled);
        const address = (title, value) => `<div class="fdx-line"><span>${e(title)}</span><b>${e(value || '—')}</b>${value ? iconAction('copy','copy',w('copy_ip'),value) : ''}</div>`;
        function internet() {
            const {status: s} = data.internet || {};
            return monitor() + `<div class="fdx-grid">${card('Internet',address('IPv4',s?.external_ipv4)+address('IPv6',s?.external_ipv6)+
                (s?.ipv6_prefix ? address('IPv6 CIDR',s.ipv6_prefix) : '')+go('ports',e(f('ports'))+icon('next'))+'<div data-utilization></div>')}
                ${card(e(w('page_traffic')),'<div data-usage></div>')}</div>`;
        }
        function usage() {
            const {link:l,monitor:m} = data.internet || {};
            const peak = values => values?.length ? speed(Math.max(...values.slice(-60))*8) : '—';
            const meter = (name,series,rate,capacity) => {
                const bps = series?.at(-1) ?? rate;
                if (bps==null || !(capacity>0)) return '';
                const ratio = bps*8/capacity;
                return `<label class="fdx-meter fdx-${name}"><span>${e(w(name==='up' ? 'upload':'download'))}</span>
                    <progress max="1" value="${Math.min(1,ratio)}"></progress><b>${e(ratio.toLocaleString(locale,{style:'percent',maximumFractionDigits:1}))}</b></label>`;
            };
            const meters = meter('down',m?.downstream_bytes_per_s,l?.byte_receive_rate,l?.max_downstream_bps || m?.max_downstream_bytes_per_s*8) +
                meter('up',m?.upstream_bytes_per_s,l?.byte_send_rate,l?.max_upstream_bps || m?.max_upstream_bytes_per_s*8);
            q('[data-utilization]').innerHTML = meters ? `<h4>${e(w('utilization'))}</h4>${meters}` : '';
            q('[data-usage]').innerHTML = pair(w('received'),bytes(l?.total_bytes_received)) + pair(w('sent'),bytes(l?.total_bytes_sent)) +
                pair(w('peak_down'),peak(m?.downstream_bytes_per_s)) + pair(w('peak_up'),peak(m?.upstream_bytes_per_s));
        }
        function ports() {
            const list = data.ports?.ports;
            return card(e(f('ports')), (list || []).map(p => `<div class="fdx-line"><span>${e(p.description)}<small>${e(p.protocol)} ${e(p.external_port)} → ${e(p.internal_client)}:${e(p.internal_port)}</small></span>
                ${can('WANIPConnection','DeletePortMapping') ? change('port-remove','','','',tr('delete'),{port:p}) : ''}</div>`).join('') || (list ? note(f('empty')) : unavailable())) +
                (list && can('WANIPConnection','AddPortMapping') ? btn('port',e(tr('cal_new')),'','fdx-primary',readonly()) : '');
        }
        function securityName(mode) {
            switch (String(mode ?? '').trim().toLowerCase()) {
                case '11iandwpa3': return `WPA2 + WPA3 (${f('transition')})`;
                case '11i': return 'WPA2';
                case 'wpa3': return 'WPA3';
                case 'wpaand11i': return `WPA + WPA2 (${f('legacy')})`;
                case 'wpa': return `WPA (${f('legacy')})`;
                case 'basic': return `Basic (${f('legacy')})`;
                case 'none': return f('unsecured');
                case 'owe': return 'Enhanced Open (OWE)';
                case 'owetrans': return `Enhanced Open (OWE, ${f('transition')})`;
                default: return mode;
            }
        }
        function wlan() {
            const radios = data.wlan?.radios || [];
            const show = page === 'guest' ? radios.filter(r => r.Kind === 'guest') : radios;
            const cards = show.map(r => {
                const band = /^\d{4}$/.test(r.Band) ? (+r.Band/1000).toLocaleString(locale)+' GHz' : r.Band;
                const guest = r.Kind === 'guest';
                const title = [guest ? f('guest') : 'WLAN',band].filter(Boolean).join(' · ');
                return card(icon(guest?'guest':'wlan')+e(title),
                    `<div class="fdx-line fdx-ssid"><b>${e(r.Name || '—')}</b>${r.Switchable ? toggle('wifi',r.ID,r.Enabled) : e(state(r.Enabled))}</div>` +
                    pair(f('channel'),String(r.Channel)==='0'?f('auto'):r.Channel) + pair(f('security'),securityName(r.Encryption)) +
                    `<div class="fdx-tools">${r.Editable ? change('ssid',r.ID,'',r.Name,tr('rename')) : ''}
                    ${r.Channels?.length ? change('channel',r.ID,'',r.Channel,f('channel')) : ''}</div>`,'fdx-radio '+(guest?'fdx-guest':'fdx-wlan'));
            });
            return cards.length ? `<div class="fdx-radios">${cards.join('')}</div>` : unavailable();
        }
        function topology(nodes) {
            const owners = new Map(), neighbors = new Map(nodes.map(n=>[n,new Set()]));
            for (const n of nodes) for (const iface of n.node_interfaces || []) {
                if (iface.uid) owners.set(iface.uid,n);
            }
            for (const n of nodes) for (const iface of n.node_interfaces || []) {
                for (const link of iface.node_links || []) {
                    const a=owners.get(link.node_interface_1_uid) || n;
                    const b=owners.get(link.node_interface_2_uid);
                    if (a && b && a!==b) {neighbors.get(a).add(b);neighbors.get(b).add(a);}
                }
            }
            const seen = new Set();
            const roots = nodes.slice().sort((a,b)=>Number(b.mesh_role==='master')-Number(a.mesh_role==='master'));
            const branch = (node,depth) => {
                if (seen.has(node) || depth>10) return '';
                seen.add(node);
                const next = Array.from(neighbors.get(node),child=>branch(child,depth+1)).join('');
                return `<li><div>${icon(node.mesh_role==='master'?'network':'wlan')}<span><b>${e(node.device_name || node.device_model || '—')}</b>
                    <small>${e([node.device_model,node.mesh_role==='master'?'Mesh Master':node.mesh_role==='repeater'?'Mesh Repeater':node.mesh_role].filter(Boolean).join(' · '))}</small></span></div>${next?' <ul>'+next+'</ul>':''}</li>`;
            };
            return `<ul class="fdx-map">${roots.map(n=>branch(n,0)).join('')}</ul>`;
        }
        // Filters are local to the current view and never cause a new router read.
        const filters = items => `<div class="fdx-filters">${search()}<div>${[['',tr('mc_filter_all')],...items].map(([key,title]) =>
            btn('filter',e(title)+'<small></small>',key)).join('')}</div></div>`;
        function filterRows() {
            const term=filterQuery.trim().toLocaleLowerCase();
            const groups=new Map();
            let total=0, shown=0;
            for (const row of main.querySelectorAll('[data-match]')) {
                const match = row.textContent.toLocaleLowerCase().includes(term);
                const type=row.dataset.match;
                if (match) {total++; groups.set(type,(groups.get(type)||0)+1);}
                row.hidden=!match || !!filter && type!==filter;
                if (!row.hidden) shown++;
                else row.querySelector('audio')?.pause();
            }
            main.querySelectorAll('[data-do=filter]').forEach(button=>{
                const key=button.dataset.value;
                button.setAttribute('aria-pressed',String(filter===key));
                button.querySelector('small').textContent=key ? groups.get(key)||0 : total;
            });
            q('[data-none]').hidden=!!shown || (!filter && !term);
        }
        function network() {
            const a = data.network || {}, nodes = a.mesh || [];
            const hosts = (a.hosts || []).slice().sort((x,y) => Number(y.active)-Number(x.active) || (x.name||'').localeCompare(y.name||''));
            const mesh = nodes.length ? `<details class="fdx-card" open><summary>${icon('network')} Mesh <i>${nodes.length}</i></summary>${topology(nodes)}</details>` : '';
            const dhcp = a.MinAddress ? `<details class="fdx-card"><summary>${icon('port')} DHCP</summary>${pair('IP',a.MinAddress+' – '+a.MaxAddress)}${pair('DNS',a.DNSServers)}${pair(f('mask'),a.SubnetMask)}</details>` : '';
            return card(e(w('page_devices')),filters([['online',w('online')],['offline',w('offline')]]) + (hosts.map(h =>
                `<div class="fdx-line fdx-host" data-match="${h.active?'online':'offline'}">${icon(/802\.11|wifi|wlan/i.test(h.interface)?'wlan':'port')}
                <span><b>${e(h.name || h.ip_address || h.mac_address)}</b><small>${e([/802\.11|wifi|wlan/i.test(h.interface) ? 'WLAN' : h.interface,h.active ? w('online') : w('offline')].filter(Boolean).join(' · '))}</small></span>
                <span>${e(h.ip_address || '—')}<small>${e(h.mac_address)}</small></span>
                ${h.ip_address?iconAction('copy','copy',w('copy_ip'),h.ip_address):''}
                ${can('Hosts','X_AVM-DE_SetFriendlyNameByMAC') ? change('rename',h.mac_address,'',h.name,tr('rename')) : ''}
                ${can('Hosts','X_AVM-DE_WakeOnLANByMACAddress') ? change('wake',h.mac_address,'',h.name,f('wake')) : ''}</div>`).join('') || (a.hosts ? note(f('empty')) : unavailable()))) +
                mesh + dhcp;
        }
        function phone() {
            const tabs = `<div class="fdx-tools fdx-tabs">${['mail','calls','contacts'].map(k => go(k,e(label(k)),k === page ? 'fdx-primary' : '')).join('')}</div>`;
            const device = data.calls?.device;
            if (page === 'contacts') {
                const books = Object.entries(data.contacts?.books || {});
                const has = op => can('X_AVM-DE_OnTel',op+'PhonebookEntryUID');
                return tabs + search() + (books.map(([key,entries]) => card(e(f('contacts'))+' '+e(key),
                    (has('Set') ? btn('contact-add',e(tr('people_add')),key,'fdx-primary',readonly()) : '') +
                    ((entries || []).map(person => {
                        const actions = (op,text,cls) => change('contact-'+op,person.uid,'',person.version,tr(text),{index:Number(key)},cls);
                        return `<article data-match><div class="fdx-line"><b>${e(person.name)}</b>
                            ${person.uid && has('Get') && has('Set') ? actions('rename','rename') : ''}
                            ${person.uid && has('Get') && has('Delete') ? actions('delete','delete','fdx-danger') : ''}</div>
                            ${(person.numbers || []).map(n => `<div class="fdx-line">${e(n)} ${dialButton(n)}</div>`).join('')}</article>`;
                    }).join('') || note(f('empty'))))).join('') || unavailable());
            }
            if (page === 'calls') return tabs + card(e(f('calls')),filters([['missed',w('call_missed')],['incoming',w('call_incoming')],['outgoing',w('call_outgoing')]]) + ((data.calls?.calls || []).map(item => {
                const nr = item.type === '3' ? item.called : item.number;
                const kind = ({'1':'incoming','2':'missed','3':'outgoing','9':'active','10':'rejected'})[item.type] || 'unknown';
                return `<div class="fdx-line fdx-call" data-match="${kind}">${icon('phone')}<span><b>${e(item.name || nr || w('unknown_caller'))}</b>
                    <small>${e([nr,item.date,w('call_'+kind),item.duration].filter(Boolean).join(' · '))}</small></span>${dialButton(nr)}</div>`;
            }).join('') || note(data.calls?.calls ? w('no_calls') : f('noaccess'))));
            if (page === 'phone') return tabs + card(e(f('mail')), boxes().map(b => row(b.Name || '#'+b.Index,state(b.Active),'mail')).join('') || note(f('empty'))) +
              card(e(f('dial')),pair(f('device'),device || f('noaccess'))+(device && can('X_VoIP','X_AVM-DE_DialHangup') ? change('hangup','','','',tr('radio_stop')) : '')) +
              (data.calls?.rules ? card(e(f('rules')), data.calls.rules.map(r => `<div class="fdx-line"><span><b>${e(r.Number || '∗')} → ${e(r.Destination || '—')}</b><small>${e(r.Mode)}</small></span>
                  ${can('X_AVM-DE_OnTel','SetDeflectionEnable') ? toggle('deflection',r.Version,r.Enabled,{index:r.Index}) : e(state(r.Enabled))}</div>`).join('') || note(f('empty'))) : '');
            return tabs + filters([['new',f('new')],['heard',f('heard')]]) + (boxes().map(b => {
                const list = (b.Messages || []).map(m => {
                    const url = '/api/desktop/fritz-deluxe/audio?box=' + Number(b.Index) + '&id=' + encodeURIComponent(m.ID);
                    const msgState = {waiting:'waiting',running:'running',blocked:'blocked',unknown:'unknown',audio:'noaccess'}[m.State];
                    return `<article class="fdx-message" data-match="${m.Read?'heard':'new'}"><b>${e(m.Name || m.Number || w('unknown_caller'))}</b>${m.Read ? '' : `<i>${e(f('new'))}</i>`}
                        <small>${e([m.Number,m.Date,m.Duration].filter(Boolean).join(' · '))}</small>
                        ${m.Text ? `<div class="fdx-transcript"><p>${e(m.Text)}</p>${iconAction('transcript','copy',f('copy'))}</div>` : msgState ? note(f(msgState)) : ''}
                        <audio preload="none" controls src="${e(url)}"></audio>
                        <div class="fdx-tools">${dialButton(m.Number)}<a download="FRITZ-${b.Index}.wav" href="${e(url)}">${e(tr('media_download'))}</a>
                        ${m.State === 'unknown' ? change('retry',m.ID,'','',tr('retry')) : ''}
                        ${can('X_AVM-DE_TAM','MarkMessage') ? change('read',m.ID,m.Read ? '0':'1','',f(m.Read ? 'new':'heard'),{index:b.Index}) : ''}
                        ${can('X_AVM-DE_TAM','DeleteMessage') ? change('delete',m.ID,'','',tr('delete'),{index:b.Index},'fdx-danger') : ''}</div></article>`;
                }).join('');
                return card(e(b.Name || '#'+b.Index) + (can('X_AVM-DE_TAM','SetEnable') ? toggle('mailbox','',b.Active,{index:b.Index}) : ''), list || note(b.Error ? f('noaccess') : f('empty')));
            }).join('') || note(data.mailboxes?.boxes ? f('empty') : f('noaccess')));
        }
        function home() {
            const devices = (data.home?.devices || []).map(d => card(e(d.name),pair(d.product_name,d.present ? w('online') : w('offline'))+
                ((d.temperature ?? d.actual_temp) != null ? pair(tr('ecalc_dim_temperature'),(d.temperature ?? d.actual_temp)+' °C') : '') +
                (d.power_mw != null ? pair('W',(d.power_mw/1000).toLocaleString()) : '') +
                (d.energy_wh != null ? pair(f('energy'),(d.energy_wh/1000).toLocaleString()+' kWh') : '') +
                (d.present && d.switch_state != null ? toggle('switch',d.ain,d.switch_state) : '') +
                (d.present && d.set_temp != null ? change('heat',d.ain,'',String(d.set_temp),d.set_temp+' °C') : '') +
                (d.present && d.lamp_brightness != null ? change('brightness',d.ain,'',String(d.lamp_brightness),f('light')+' '+d.lamp_brightness+' %') : ''))).join('');
            const templates = (data.home?.templates || []).map(v => change('template',v.id,'','',v.name)).join('');
            const groups = (data.home?.groups || []).map(g => pair(g.name,(g.memberUnitUids || []).length+' · '+w(g.isConnected ? 'online':'offline'))).join('');
            return `<div class="fdx-grid">${devices || note(data.home?.devices ? f('empty') : f('noaccess'))}</div>` +
              (groups ? card(w('page_devices'),groups) : '') + (templates ? card(f('templates'), templates) : '');
        }
        function storage() {
            const a = data.storage || {};
            return card('FRITZ!NAS',['SMB','FTP'].map(protocol => {
                const v = a[protocol+'Enable'];
                return `<div class="fdx-line"><b>${protocol}</b>${v != null && can('X_AVM-DE_Storage','Set'+protocol+'Server') ? toggle(protocol.toLowerCase(),'',v==='1') : e(v == null ? '—' : state(v==='1'))}</div>`;
            }).join('')+pair('FTP · WAN',a.FTPWANEnable == null ? '—' : state(a.FTPWANEnable==='1'))+pair('UPnP',a.Status || (a.Enable == null ? '—' : state(a.Enable==='1')))) +
                btn('files',e(tr('app_files')));
        }
        function system() {
            const s = data.system?.system || {};
            if (page === 'diagnosis') return card(f('logs'),search()+`<pre>${e(data.system?.DeviceLog || f('noaccess'))}</pre>`) +
                (data.system?.DownstreamCurrRate ? card('DSL',pair(w('download'),data.system.DownstreamCurrRate)+pair(w('upload'),data.system.UpstreamCurrRate)) : '');
            return card(e(caps.model),pair('FRITZ!OS',caps.version) + pair('Hardware',s.hardware_version) +
                pair(tr('system_info_uptime'),duration(s.uptime)) +
                `<div class="fdx-tools">${go('diagnosis',e(f('logs')))}${can('DeviceConfig','Reboot') ? change('reboot','','','',f('reboot')) : ''}
                ${btn('disconnect',e(tr('qc_disconnect')),'','fdx-danger',readonly())}</div>`);
        }


        function television() {
            const a = data.tv || {};
            const cableAvailable = !!caps.services?.['X_AVM-DE_Media'] || !!cable.length;
            source = source && (source !== 'cable' || cableAvailable) ? source : cableAvailable ? 'cable' : 'online';
            const scanning = a.StationSearchStatus === 'active';
            const settings = !cableAvailable ? '' : `<details><summary>DVB-C · ${e(tr('context_settings'))}</summary>
                 <div class="fdx-tools">
                 ${a.DVBCEnabled != null && can('X_AVM-DE_Media','SetDVBCEnable') ? toggle('dvbc','',a.DVBCEnabled==='1') : ''}
                 ${a.DVBCEnabled === '1' && can('X_AVM-DE_Media','StationSearch') ? change('scan','',scanning ? 'stop':'start','',scanning ? tr('radio_stop') : f('scan')) : ''}
                 ${a.SearchProgress != null ? e(a.SearchProgress)+' %' : ''}${btn('rescan',e(tr('context_refresh')),'','',readonly())}
                 <label class="fdx-file">M3U · ${e(tr('file_dialog_import'))}<input type="file" accept=".m3u,.m3u8" data-list data-vd-picker="fritz-deluxe" data-vd-picker-title="M3U · ${e(tr('file_dialog_import'))}" data-vd-picker-path="Documents" ${readonly() ? 'disabled' : ''}></label></div>
                 ${check('convert',f('convert'),readPref('convert','')==='1')}</details>`;
            return `<div class="fdx-viewer"><div><video controls playsinline poster="${images}-movie.svg"></video>
                <div class="fdx-tools fdx-transport"><b data-playing role="status">${e(f('live'))}</b>
                    ${iconAction('step','prev',f('prev'),'-1')}${iconAction('stop','stop',tr('radio_stop'))}${iconAction('step','next',f('next'),'1')}
                    ${btn('teevee',e(f('handoff'))+icon('out'),'','fdx-primary')}</div>
                ${settings}</div><div class="fdx-catalog">
                <div class="fdx-tools fdx-tabs">${(cableAvailable ? ['cable','online','favorites'] : ['online','favorites']).map(k => btn('source',e(k === 'online' ? 'Internet-TV' : k === 'cable' ? f(k) : tr('teevee_filter_favorites')),k,source===k?'fdx-primary':'')).join('')}</div>
                <div class="fdx-filters">${search()}<i data-total></i></div><div data-channels></div></div></div>`;
        }
        function channels(reveal = channel) {
            const target = q('[data-channels]');
            if (!target) return;
            const favorites = tv.favorites();
            const query = q('[data-search]').value.toLocaleLowerCase();
            const all = source === 'cable' ? cable : source === 'online' ? online : [...cable,...online].filter(c => favorites.includes(c.favoriteKey));
            const list = all.filter(ch => (ch.name+' '+ch.country).toLocaleLowerCase().includes(query));
            if (source === 'online' && !query) list.sort((a,b) => Number(b.country==='DE')-Number(a.country==='DE'));
            currentTV = list;
            tvEntries = list.slice(0,listLimit);
            const pinned = reveal && list.find(item=>item.favoriteKey===reveal.favoriteKey);
            if (pinned && !tvEntries.includes(pinned)) tvEntries.unshift(pinned);
            q('[data-total]').textContent = list.length.toLocaleString(locale);
            const focused = document.activeElement?.closest('[data-do=favorite]');
            const index = focused && target.contains(focused) ? Number(focused.dataset.value) : -1;
            target.innerHTML = tvEntries.map((ch,i) => {
                const fav = favorites.includes(ch.favoriteKey);
                const logo = /^https:\/\//i.test(ch.logo) ? `<img loading="lazy" alt="" referrerpolicy="no-referrer" src="${e(ch.logo)}">` : icon('tv');
                return `<div class="fdx-channel">${btn('watch',logo + `<span>${e(ch.name)}<small>${e(ch.cable ? f('cable') : 'IPTV · '+ch.country)} ${e(ch.quality)}</small></span>`,i,'',ch.unsupported)}
                ${btn('favorite',`<span aria-label="${e(tr(fav ? 'fm.remove_favorite' : 'fm.add_favorite')+' · '+ch.name)}">${fav?'★':'☆'}</span>`,i,'fdx-star'+(fav?' is-favorite':''))}</div>`;
            }).join('') || note(loadingCatalog && source !== 'cable' ? tr('loading') : tr('radio_no_results'));
            if (list.length > tvEntries.length) target.insertAdjacentHTML('beforeend', btn('more','+ '+Math.min(100,list.length-tvEntries.length)));
            markTV();
            if (index >= 0) (target.querySelectorAll('[data-do=favorite]')[Math.min(index,tvEntries.length-1)] || q('[data-search]')).focus({preventScroll:true});
        }
        function markTV() {
            if (!q('[data-channels]')) return;
            main.querySelectorAll('[data-do=watch]').forEach(el => {
                el.setAttribute('aria-current',String(!!channel && tvEntries[+el.dataset.value]?.favoriteKey===channel.favoriteKey));
            });
            const canStep = currentTV?.some(c=>!c.unsupported && c.favoriteKey!==channel?.favoriteKey);
            main.querySelectorAll('[data-do=step]').forEach(el => {el.disabled=!canStep;});
            q('[data-do=stop]').disabled = !channel && !pendingTuner;
            q('main [data-do=teevee]').innerHTML = (channel ? e(f('handoff')) : 'TeeVee') + icon('out');
        }
        function stepTV(step) {
            let index=currentTV.findIndex(c => c.favoriteKey===channel?.favoriteKey);
            if (index<0 && step<0) index=0;
            for (let i=0;i<currentTV.length;i++) {
                index=(index+step+currentTV.length)%currentTV.length;
                if (!currentTV[index].unsupported) break;
            }
            const entry = currentTV[index];
            if (!entry || entry.unsupported) return;
            if (!tvEntries.includes(entry)) channels(entry);
            q('[data-do=watch][data-value="'+tvEntries.indexOf(entry)+'"]')?.scrollIntoView({block:'nearest'});
            return watch(entry);
        }
        function catalog() {
            if (online.length || loadingCatalog || source === 'cable') return;
            loadingCatalog = true;
            window.AuraTeeVeeCatalog.fetchCatalog(false).then(result => { online = result.entries; })
                .catch(() => { if (!disposed && page === 'tv') flash(tr('teevee_catalog_error')); })
                .finally(() => { loadingCatalog = false; if (!disposed) channels(); });
        }
        function stop() {
            playEpoch++;
            pendingTuner?.abort(); pendingTuner = null;
            hls?.destroy(); hls = null;
            const v = q('video');
            if (v) { v.onerror = null; v.pause(); v.removeAttribute('src'); v.load(); }
            lease?.release(); lease = null; channel = null;
            if (q('[data-playing]')) q('[data-playing]').textContent = f('live');
            markTV();
        }
        async function watch(entry) {
            stop();
            const n = playEpoch, v = q('video');
            const unavailable = entry.cable ? f('cable_error') : tr('teevee_stream_unavailable');
            q('[data-playing]').textContent = tr('teevee_buffering');
            try {
                if (entry.cable) {pendingTuner = new AbortController(); markTV();}
                const stream = entry.cable ? await tv.acquire(entry,readPref('convert','')==='1',pendingTuner.signal) : null;
                if (n !== playEpoch) { stream?.release(); return; }
                pendingTuner = null;
                lease = stream; channel = entry; markTV();
                const src = lease?.url || entry.url;
                const player = window.AuraTeeVeePlayback;
                const url = entry.cable ? src : player.streamPlaybackURL(src);
                const failed = decode => {
                    if (n !== playEpoch) return;
                    if (decode && lease?.retryWithConversion()) return watch(entry);
                    stop();
                    flash(unavailable);
                };
                v.onerror = () => failed(v.error?.code === 3 || v.error?.code === 4);
                if (player.isHLSURL(src) && window.Hls?.isSupported()) {
                    hls = entry.cable ? new window.Hls({maxBufferLength:18}) : player.createHls();
                    hls.on(window.Hls.Events.ERROR,(_,ev) => {
                        if (!ev.fatal || n !== playEpoch) return;
                        failed(ev.type === window.Hls.ErrorTypes.MEDIA_ERROR);
                    });
                    hls.loadSource(url); hls.attachMedia(v);
                } else v.src = url;
                await v.play();
                if (n === playEpoch) {
                    q('[data-playing]').textContent = entry.name;
                    tv.remember(entry);
                }
            } catch (err) {
                if (n !== playEpoch) return;
                if (err.name === 'NotSupportedError' && lease?.retryWithConversion()) return watch(entry);
                if (err.name !== 'NotAllowedError') stop();
                else q('[data-playing]').textContent = entry.name;
                flash(err.message === 'ffmpeg' ? f('ffmpeg') : err.name === 'NotAllowedError' ? tr('teevee_play') : unavailable);
            }
        }
        const views = {overview,internet,ports,wlan,guest:wlan,network,phone,mail:phone,calls:phone,contacts:phone,home,storage,diagnosis:system,system,tv:television};
        const needs = {overview:['internet','wlan','network','mailboxes'],phone:['calls','mailboxes'],mail:['mailboxes'],guest:['wlan'],diagnosis:['system'],tv:['tv','channels']};
        const heading = () => `<div class="fdx-heading">${page!=='overview' ? iconAction('go','prev',label(group[page] || 'overview'),group[page] || 'overview') : ''}<h2>${e(label(page))}</h2>
            <time data-time title="${e(tr('ha_updated'))}"></time><span data-state>${e(readonly() ? tr('ha_readonly') : '')}</span></div>`;
        function showOverview() {
            main.innerHTML = heading() + overview();
            updateOverview();
        }
        async function navigate(dest, force = false) {
            if (!views[dest] || disposed) return;
            const n = ++epoch;
            clearTimeout(timer);
            pendingOverview?.abort();
            if (page === 'tv') stop();
            if (dest !== page) {filter = ''; filterQuery = '';}
            plot = null;
            page = dest;
            const focusPage = root.classList.contains('fdx-expanded') || main.contains(document.activeElement);
            expand(false);
            if (focusPage) main.focus({preventScroll:true});
            q('[data-do=refresh]').classList.add('fdx-loading');
            navPaint();
            const home = dest === 'overview';
            if (home) showOverview();
            else main.innerHTML = heading() + '<div class="fdx-placeholder" role="status">'+icon('refresh')+e(tr('loading'))+'</div>';
            main.scrollTop = 0;
            if (pendingCaps) {
                try {
                    const value = await pendingCaps;
                    if (disposed || n !== epoch) return;
                    pendingCaps = null;
                    caps = value;
                    routerLabel();
                    if (home) updateOverview('capabilities');
                } catch (err) {
                    if (disposed || n !== epoch) return;
                    if (err.message === 'login') { start(); return; }
                    q('[data-do=refresh]').classList.remove('fdx-loading');
                    root.classList.add('fdx-setup');
                    main.innerHTML = card('FRITZ!Box',note(f('failure')) + btn('refresh', e(tr('retry'))) + btn('disconnect',e(tr('qc_disconnect'))) + webLink(status.web));
                    return;
                }
            }
            const sections = needs[page] || [page];
            const signal = home ? (pendingOverview = new AbortController()).signal : abort.signal;
            const suffix = home ? '?summary=1' + (force ? '&refresh=1' : '') : force ? '?refresh=1' : '';
            let failed = false;
            const requests = sections.map(async k => {
                try {
                    if (home && k === 'mailboxes' && !caps.services?.['X_AVM-DE_TAM']) {
                        data[k] = null;
                    } else {
                        const value = await tv.request(k + suffix, undefined, signal);
                        if (disposed || n !== epoch) return;
                        data[k] = value;
                        if (k === 'internet') sampled = new Date();
                        revision = value.revision;
                        if (k === 'channels') cable = tv.entries(value);
                    }
                } catch (err) {
                    if (disposed || n !== epoch) return;
                    if (err.message === 'login') { start(); return; }
                    data[k] = null;
                    if (k==='internet') sampled=null;
                    if (k!=='mailboxes' || caps.services?.['X_AVM-DE_TAM']) failed=true;
                }
                if (home) updateOverview(k);
            });
            if (dest === 'tv') {
                try {
                    await window.AuraDesktopModules?.loadFritzTVAssets?.();
                } catch (_) {
                    if (n === epoch) {
                        q('[data-do=refresh]').classList.remove('fdx-loading');
                        main.innerHTML = heading() + note(tr('teevee_stream_unavailable')) + btn('refresh', e(tr('retry')));
                    }
                    return;
                }
            }
            await Promise.all(requests);
            if (disposed || n !== epoch) return;
            q('[data-do=refresh]').classList.remove('fdx-loading');
            if (!home) {
                updateBadge();
                main.innerHTML = heading() + (failed ? note(f('noaccess')) : '') + views[page]() + linkOS(page);
            } else if (failed) flash(f('noaccess'));
            if (page === 'internet') { traffic(); usage(); }
            if (page !== 'tv' && q('[data-search]')) {
                const input=q('[data-search]');
                const bar=input.closest('.fdx-filters,.fdx-search');
                if (page!=='diagnosis') (bar.closest('.fdx-filters')||bar).insertAdjacentHTML('afterend',`<p data-none role="status" hidden>${e(tr('people_no_results_title'))}</p>`);
                input.value=filterQuery;
                input.dispatchEvent(new Event('input',{bubbles:true}));
            }
            if (page === 'tv') { catalog(); channels(); }
            let ticks=0;
            if (['overview','internet','tv','mail'].includes(page)) timer = setTimeout(poll,5000);
            async function poll() {
                if (n !== epoch || disposed) return;
                try {
                    if (!document.hidden && root.getClientRects().length && !dialog.open && !busy) {
                        if (page === 'tv') {
                            if (data.tv?.StationSearchStatus === 'active' && !channel) await navigate('tv',true);
                        } else if (page === 'mail') {
                            const a = await api('mailboxes');
                            if (epoch === n && JSON.stringify(a.boxes) !== JSON.stringify(data.mailboxes?.boxes) && !Array.from(main.querySelectorAll('audio')).some(el => !el.paused)) await navigate('mail');
                        } else {
                            const v = await api(home ? 'internet?summary=1' : 'internet');
                            if (n !== epoch) return;
                            data.internet = v;
                            sampled = new Date();
                            if (home) updateOverview('internet');
                            else {traffic(); usage();}
                            if (home && ++ticks%6===0 && caps.services?.['X_AVM-DE_TAM']) {
                                const result = await api('mailboxes?summary=1');
                                if (epoch===n && !dialog.open && !busy && JSON.stringify(result.boxes)!==JSON.stringify(data.mailboxes?.boxes)) {
                                    data.mailboxes = result;
                                    updateOverview('mailboxes');
                                }
                            }
                        }
                    }
                } catch (err) {
                    if (n===epoch && err.message==='login') start();
                    else if (n===epoch && plot) {
                        q('[data-state]').dataset.state='';
                        q('[data-state]').textContent=w('stale');
                    } else if (n===epoch) flash(w('stale'));
                } finally { if (!disposed && n===epoch) timer=setTimeout(poll,page==='mail'?15000:5000); }
            }
        }
        async function apply(input) {
            try {
                const result = await api('action',{...input,revision,confirmed:true});
                revision = result.revision;
                flash(result.pending ? f('waiting') : tr('ok'),!result.pending);
                await navigate(page,true);
                if (result.pending && page==='home') {
                    const n=epoch;
                    timer=setTimeout(()=>{if(!disposed && n===epoch && !dialog.open) navigate('home',true);},10000);
                }
            } catch (err) {
                showError(err);
                await navigate(page,true);
            }
        }
        function prepare(c,button) {
            const kind = c.action;
            const rename = ['rename','ssid'].includes(kind);
            const numberField = ['heat','brightness'].includes(kind);
            let prompt = '';
            const title = button.closest('section')?.querySelector('h3')?.textContent.trim() || label(page);
            if (rename || numberField) prompt = field('value',title,c.before,rename ? 'required maxlength="'+(kind==='rename'?63:32)+'"' : 'type="number" required '+(kind==='heat'?'min="8" max="28" step=".5"':'min="0" max="100"'));
            else if (button.classList.contains('fdx-toggle')) prompt = pair(title,state(c.before==='1')+' → '+state(c.value==='1'));
            else prompt = note(button.closest('article,.fdx-line')?.querySelector('b,span')?.textContent || button.textContent);
            if (kind==='contact-rename') prompt = field('value',tr('people_name'),button.closest('article').querySelector('b').textContent,'required maxlength="128"');
            if (kind==='contact-delete') prompt=note(tr('people_delete_confirm').replace('{{name}}',button.closest('article').querySelector('b').textContent));
            if (kind==='channel') {
                const radio = data.wlan.radios.find(r => r.ID === c.target);
                prompt = `<label>${e(f('channel'))}<select name="value">${radio.Channels.map(v=>`<option ${v===c.before?'selected':''}>${e(v)}</option>`).join('')}</select></label>`;
            }
            if (kind==='deflection') prompt = pair(button.closest('.fdx-line').querySelector('b').textContent,state(c.before==='1')+' → '+state(c.value==='1'));
            if (kind==='delete') prompt += note(f('delete'));
            if (kind==='retry') prompt += note(f('notice'));
            if (['wifi','ssid','channel','reboot'].includes(kind)) prompt += note(f('warn'));
            if (kind==='dvbc') prompt += note(f('scanwarn'));
            modal(title,prompt,tr('meshcore_confirm'),form => apply({...c,value:form.get('value') ?? c.value}));
        }
        async function callbackDialog(nr) {
            if (!phoneOK(nr)) return;
            const requested = epoch;
            const info = await api('calls?refresh=1').catch(() => ({}));
            if (disposed || requested!==epoch || dialog.open || busy) return;
            const enabled = !!info.device && can('X_VoIP','X_AVM-DE_DialNumber');
            const selected = enabled && readPref('dial','sip') === 'box';
            modal(f('callback'),`<h2>${e(nr)}</h2>
                <label class="fdx-check"><input name="dial" type="radio" value="sip" ${selected?'':'checked'}>AuraGo · ${e(tr('app_sip_phone'))}</label>
                <label class="fdx-check"><input name="dial" type="radio" value="box" ${selected?'checked':''} ${enabled?'':'disabled'}>FRITZ!Box · ${e(info.device || f('noaccess'))}</label>
                ${check('default',f('favorite'))}`,f('call'),form => {
                    const route = form.get('dial');
                    if (form.has('default')) savePref('dial',route);
                    if (route==='sip') return openApp('sip-phone',{dial:nr});
                    if (enabled) return apply({action:'dial',value:nr,target:info.device});
                });
        }


        async function action(button) {
            const value=button.dataset.value;
            switch(button.dataset.do) {
                case 'menu': expand(!root.classList.contains('fdx-expanded')); break;
                case 'jump': return jump();
                case 'jump-to': dialog.close(); main.focus(); return navigate(value);
                case 'filter': filter=value; filterRows(); break;
                case 'step': return stepTV(Number(value));
                case 'transcript':
                case 'copy':
                    try {await navigator.clipboard.writeText(button.closest('.fdx-transcript')?.querySelector('p')?.textContent ?? value); flash(tr('calc_copied'),true);}
                    catch (_) {flash(tr('calc_copy_failed'));}
                    break;
                case 'cancel': dialog.close(); break;
                case 'go': return navigate(value);
                case 'refresh': return status.connected && caps.model ? navigate(page,true) : start();
                case 'current': if (page!=='overview' && page!=='tv') return navigate('overview'); break;
                case 'layout':
                    classic = !classic;
                    savePref('layout',classic ? 'classic' : 'quick');
                    if (page === 'tv') {navPaint(); break;}
                    if (page !== 'overview') return navigate('overview');
                    navPaint();
                    showOverview();
                    break;
                case 'change': return prepare(JSON.parse(value),button);
                case 'disconnect': return modal(tr('qc_disconnect'),note(f('unlink')),tr('qc_disconnect'),async () => { await api('disconnect',{}); await start(); });
                case 'callback': return callbackDialog(value);
                case 'contact-add':
                    return modal(tr('people_add'), field('name',tr('people_name'),'','required maxlength="128"') +
                        field('number',tr('people_phone'),'','type="tel" required maxlength="45"'),tr('save'),form=>apply({action:'contact-add',index:Number(value),value:form.get('name'),target:number(form.get('number'))}));
                case 'tv-source': source=value;return navigate('tv');
                case 'files': return openApp('files');
                case 'source': source=value; listLimit=100; root.querySelectorAll('[data-do="source"]').forEach(el => el.classList.toggle('fdx-primary',el===button)); catalog(); channels(); break;
                case 'watch': return watch(tvEntries[+value]);
                case 'favorite': tv.toggle(tvEntries[+value]); break;
                case 'more': listLimit+=100; channels(); break;
                case 'stop': stop(); break;
                case 'rescan': await api('channels',{revision}); return navigate('tv',true);
                case 'teevee':
                    if (channel) {
                        const n=playEpoch;
                        tv.offer(channel,lease,ok => {if(n===playEpoch){if (ok) stop(); else flash(tr('teevee_stream_unavailable'));}});
                    }
                    return openApp('teevee');
                case 'port':
                    return modal(f('ports'),note(f('forward'))+field('description',tr('cal_description'),'','maxlength="80"')+
                        field('internal_client','IP','','required')+field('internal_port','LAN · '+tr('qc_port'),'','type="number" min="1" max="65535" required')+
                        field('external_port','WAN · '+tr('qc_port'),'','type="number" min="1" max="65535" required')+
                        '<select name="protocol" aria-label="TCP/UDP"><option>TCP</option><option>UDP</option></select>',tr('save'),form=>apply({action:'port-add',port:Object.fromEntries(form)}));
            }
        }
        root.addEventListener('keydown',ev=>{
            if (dialog.open || busy || root.classList.contains('fdx-setup')) return;
            if (ev.key==='Escape' && root.classList.contains('fdx-expanded')) {
                expand(false); q('.fdx-menu').focus();
            } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase()==='k') {
                ev.preventDefault(); ev.stopPropagation(); jump();
            } else if (plot && ev.target.matches('[data-plot]')) {
                const i=plot.cursor??plot.last;
                const index={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:plot.last,Escape:plot.last}[ev.key];
                if (index!=null) {ev.preventDefault(); plot.show(index);}
            }
        });
        root.addEventListener('pointermove',ev=>{
            const surface=ev.target.closest('[data-plot]');
            if (!surface || !plot || plot.last<1) return;
            const r=surface.getBoundingClientRect();
            const index=Math.max(0,Math.min(plot.last,Math.round((ev.clientX-r.left)*plot.last/r.width)));
            if (index!==(plot.cursor??plot.last)) plot.show(index);
        });
        main.addEventListener('pointerout',ev=>{
            const surface=ev.target.closest('[data-plot]');
            if (surface && !surface.contains(ev.relatedTarget) && plot?.cursor!=null) plot.show();
        });
        main.addEventListener('focusout',ev=>{if(ev.target.matches('[data-plot]')) plot?.show();});
        root.addEventListener('click',ev=>{
            if (root.classList.contains('fdx-expanded') && !ev.target.closest('nav,.fdx-menu')) {expand(false); return;}
            const button=ev.target.closest('button[data-do]');
            if (!button || button.disabled || busy) return;
            action(button).catch(showError);
        });
        main.addEventListener('play',ev=>{
            if (ev.target.matches('audio')) main.querySelectorAll('audio').forEach(el=>{if (el!==ev.target) el.pause();});
        },true);
        root.addEventListener('change',async ev=>{
            const input=ev.target;
            if (input.name==='reuse') q('.fdx-login').hidden=input.checked;
            if (input.name==='convert') savePref('convert',input.checked?'1':'0');
            if (input.matches('[data-list]') && input.files[0]) {
                try {
                    if (input.files[0].size>1800000) throw new Error('playlist');
                    await api('channels',{revision,playlist:await input.files[0].text()});
                    await navigate('tv',true);
                } catch (err) {showError(err);}
            }
        });
        root.addEventListener('input',ev=>{
            if (!ev.target.matches('[data-search]')) return;
            if (page==='tv') {listLimit=100;channels();return;}
            filterQuery = ev.target.value;
            if (page==='diagnosis') {
                const text=(data.system?.DeviceLog || '').split('\n').filter(line=>line.toLocaleLowerCase().includes(filterQuery.toLocaleLowerCase())).join('\n');
                q('pre').textContent=text || (filterQuery ? tr('people_no_results_title') : f('noaccess'));
                return;
            }
            filterRows();
        });
        root.addEventListener('submit',async ev=>{
            ev.preventDefault();
            if (busy) return;
            busy=true;
            root.setAttribute('aria-busy','true');
            const form=new FormData(ev.target);
            const submit=ev.submitter || ev.target.querySelector('button:not([type="button"])');
            submit.disabled=true;
            const title=submit.textContent;
            submit.textContent=tr('loading');
            try {
                if (ev.target.hasAttribute('data-login')) {
                    const reuse=form.has('reuse');
                    if (!reuse&&!form.get('password')) throw new Error('connect_failed');
                    await api('connect',{host:form.get('host'),username:form.get('username'),password:reuse?'':form.get('password'),
                        port:Number(form.get('port')),webPort:Number(form.get('webPort')),https:form.has('https'),save:form.has('save'),reuse});
                    await start();
                } else {
                    dialog.close();
                    await callback?.(form);
                }
            } catch (err) { showError(err); }
            finally { busy=false;root.removeAttribute('aria-busy');submit.disabled=false;submit.textContent=title; }
        });
        root.addEventListener('error',ev=>{if(ev.target.matches('img')) ev.target.hidden=true;},true);
        const unwatch=tv.watch(channels);
        windows.set(id,()=>{disposed=true;epoch++;clearTimeout(timer);clearTimeout(noticeTimer);pendingOverview?.abort();abort.abort();stop();unwatch();dialog.close();root.remove();});
        start();
    }
    window.FritzDeluxeApp = {render,dispose};
})();
