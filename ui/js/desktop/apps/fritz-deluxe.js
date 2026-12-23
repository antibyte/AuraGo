// Fritz Deluxe is independent of the read-only dashboard widget.
(function () {
    'use strict';
    const windows = new Map();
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
        root.innerHTML = `<header><button class="fdx-menu" data-do="menu" aria-label="${e(label('overview'))}">${icon('menu')}</button>
            <img src="${images}.svg" alt=""><strong>Fritz <span>Deluxe</span></strong><span class="fdx-model"></span>
            <button data-do="layout"></button><button data-do="refresh" title="${e(tr('context_refresh'))}" aria-label="${e(tr('context_refresh'))}">${icon('refresh')}</button></header>
            <div class="fdx-body"><nav></nav><main tabindex="-1"></main></div>
            <div class="fdx-notice" role="status" hidden></div><dialog></dialog>`;
        const q = sel => root.querySelector(sel);
        const main = q('main'), dialog = q('dialog');
        let status = {}, caps = {}, pendingCaps, pendingOverview, page = 'overview', revision = '', data = {}, classic = readPref('layout', '') === 'classic';
        let disposed = false, epoch = 0, busy = false, timer, noticeTimer, callback, source, tvEntries = [], listLimit = 100;
        let cable = [], online = [], channel, lease, pendingTuner, hls, playEpoch = 0, loadingCatalog = false;
        const abort = new AbortController();
        const api = (path, body) => tv.request(path, body, abort.signal);
        const btn = (action, text, value = '', cls = '', disabled = false) => `<button type="button" class="${cls}" data-do="${action}" data-value="${e(value)}" ${disabled ? 'disabled' : ''}>${text}</button>`;
        const go = (dest, txt, cls) => btn('go',txt || e(label(dest)),dest,cls);
        const card = (title, inner, cls = '') => `<section class="fdx-card ${cls}"><h3>${title}</h3>${inner}</section>`;
        const note = text => `<p class="fdx-muted">${e(text)}</p>`;
        const pair = (key,value) => `<div class="fdx-line"><span>${e(key)}</span><b>${e(value === '' ? '—' : value ?? '—')}</b></div>`;
        const row = (key, value, dest) => go(dest,`<span>${e(key)}</span><b>${e(value ?? '—')}</b>${icon('next')}`,'fdx-line');
        const field = (name,title,value = '',attrs = '') => `<label>${e(title)}<input name="${name}" value="${e(value)}" ${attrs}></label>`;
        const check = (name,title,active = false) => `<label class="fdx-check"><input type="checkbox" name="${name}" ${active ? 'checked' : ''}>${e(title)}</label>`;
        const search = () => `<input type="search" data-search placeholder="${e(tr('search'))}" aria-label="${e(tr('search'))}">`;
        const state = value => tr(value ? 'on' : 'off');
        const readonly = () => !!(context.readonly || status.readonly);
        const can = (service,action) => !!caps.services?.[service]?.[action];
        const unavailable = () => note(f('noaccess'));
        const showError = err => {
            if (disposed || err?.name === 'AbortError') return;
            const key = String(err?.message);
            flash(f(['conflict','unknown','playlist','ffmpeg'].includes(key) ? key : key === 'connect_failed' ? 'failure' : 'noaccess'));
        };
        function flash(text) {
            clearTimeout(noticeTimer);
            q('.fdx-notice').textContent = text;
            q('.fdx-notice').hidden = false;
            noticeTimer = setTimeout(() => { q('.fdx-notice').hidden = true; }, 6500);
        }
        function modal(title, content, accept, fn) {
            dialog.innerHTML = `<form><h3>${e(title)}</h3>${content}<div class="fdx-tools">${btn('cancel',e(tr('cancel')))}
                <button class="fdx-primary">${e(accept)}</button></div></form>`;
            callback = fn;
            dialog.showModal();
        }
        function navPaint() {
            root.classList.toggle('fdx-classic', classic);
            q('[data-do="layout"]').textContent = f(classic ? 'quick' : 'classic');
            q('.fdx-model').textContent = caps.model || '';
            q('nav').innerHTML = nav.map(k => btn('go',icon(k) + e(label(k)) + (k === 'phone' ? '<i hidden></i>' : ''), k, (group[page] || page) === k ? 'fdx-active' : '')).join('') +
                `<small>AuraGo Desktop</small>`;
            updateBadge();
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
            const v = msg.Date.match(/^(\d+)\.(\d+)\.(\d+)\s+(\d+):(\d+)/);
            return v ? Date.UTC(+v[3] % 100 + 2000, +v[2] - 1, +v[1], +v[4], +v[5]) : 0;
        };
        const number = x => String(x || '').replace(/[()\s./-]/g, '');
        const phoneOK = nr => /^\+?[0-9]{2,30}$/.test(number(nr));
        const dialButton = (nr, primary) => phoneOK(nr) ? btn('callback', icon('phone') + e(f('callback')),number(nr),primary ? 'fdx-primary' : '',readonly()) : '';
        function rate(x) { return x == null ? '—' : (Number(x)/1e6).toLocaleString(undefined, {maximumFractionDigits:2}); }
        function monitor() {
            const { monitor: m, link, status: net } = data.internet || {};
            const down = m?.downstream_bytes_per_s?.slice(-13) || [];
            const up = m?.upstream_bytes_per_s?.slice(-13) || [];
            const max = Math.max(1,...down,...up);
            const points = a => a.map((v,i) => `${i * 320 / Math.max(1,a.length-1)},${67 - Math.min(1,Math.max(0,v/max))*62}`).join(' ');
            const path = down.length > 1 ? `<svg viewBox="0 0 320 70" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 68L${points(down)}L320 68Z" fill="currentColor" opacity=".12"/>
                <polyline points="${points(down)}" stroke="currentColor" fill="none" stroke-width="2"/>
                <polyline points="${points(up)}" stroke="#009974" stroke-dasharray="4 2" fill="none" stroke-width="1.7"/></svg>` : note(w('page_traffic'));
            const dn = down.at(-1) ?? link?.byte_receive_rate, ul = up.at(-1) ?? link?.byte_send_rate;
            const access = link?.access_type?.replace('X_AVM-DE_', '') || '';
            const accessName = /^(dsl|cable|ethernet|fiber|mobile)$/i.test(access) ? w('access_'+access.toLowerCase()) : access;
            return `<div class="fdx-hero"><img src="${images}-unit.svg" alt=""><div><small>${e(accessName || f('lines'))}</small>
                <h3>${e(caps.model || 'FRITZ!Box')}</h3>FRITZ!OS ${e(caps.version || '…')}<small>${rate(link?.max_downstream_bps)} / ${rate(link?.max_upstream_bps)} Mbit/s</small></div>
                <div class="fdx-graph"><b>Online-Monitor</b><span>${e(net?.connected ? w('online') : net ? w('offline') : '—')}</span>
                ${path}<div>↓ ${rate(dn == null ? null : dn * 8)} Mbit/s <span>↑ ${rate(ul == null ? null : ul * 8)} Mbit/s</span></div></div></div>`;
        }
        function overview() {
            const stats = [['network',w('page_devices')],['wlan','WLAN'],['guest',f('guest')]];
            if (classic) return `<div class="fdx-grid">
              ${card(w('page_connection'),row('Internet','…','internet')+row('FRITZ!OS','…','system')+row(f('logs'),'', 'diagnosis'))}
              ${card(f('network'),stats.map(([dest,title]) => row(title,'…',dest)).join(''))}
              ${card(label('phone'),row(f('mail'),'…','mail') + row(f('calls'),'','calls') + row(f('contacts'),'','contacts'))}
              ${card(f('tv'),btn('tv-source',e(f('cable'))+icon('next'),'cable','fdx-line') + btn('tv-source','Internet-TV'+icon('next'),'online','fdx-line') + btn('teevee','TeeVee ↗'))}</div>`;
            return `<div data-monitor></div><div class="fdx-cards">${stats.map(([dest,title]) => go(dest, icon(dest)+`<span><b>${e(title)}</b><small>…</small></span>`,'fdx-short')).join('')}</div>
            <div class="fdx-grid">
                ${card(e(f('mail'))+'<i data-new></i>',`<div data-latest></div><div class="fdx-tools"><span data-dial></span>${go('mail',e(f('mail'))+' ›')}</div>`,'fdx-feature')}
                ${card(e(f('tv')),`<div class="fdx-film"><b>${e(readPref('last','Live-TV'))}</b></div><div class="fdx-tools">${go('tv',icon('play')+e(f('live')),'fdx-primary')}${btn('teevee','TeeVee ↗')}</div>`,'fdx-feature')}
            </div>`;
        }

        // Leave navigation, focus and scroll position intact while each card loads.
        function updateOverview(part) {
            const put = (dest, value) => {
                const field = main.querySelector(`[data-value="${dest}"] ${classic ? 'b' : 'small'}`);
                if (field) field.textContent = value;
            };
            const pending = key => data[key] === undefined ? '…' : '—';
            if (classic && (!part || part === 'capabilities')) {
                put('system', caps.version || '…');
                q('main [data-value=cable]').hidden = !caps.services?.['X_AVM-DE_Media'];
            }
            if (!part || part === 'internet' || part === 'capabilities') {
                const net = data.internet?.status;
                const text = net ? w(net.connected ? 'online' : 'offline') : '';
                q('.fdx-heading span').textContent = readonly() ? tr('ha_readonly') : text;
                if (classic) put('internet', text || pending('internet'));
                else q('[data-monitor]').innerHTML = monitor();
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
                if (classic) { put('mail', available ? count : pending('mailboxes')); return; }
                const last = unread().sort((a,b) => byDate(b)-byDate(a))[0] || messages().sort((a,b) => byDate(b)-byDate(a))[0];
                q('[data-new]').textContent = available ? count+' '+f('new').toLocaleLowerCase() : '';
                q('[data-latest]').innerHTML = last ? `<div class="fdx-person"><i>${e((last.Name || '#')[0])}</i><div><b>${e(last.Name || last.Number || w('unknown_caller'))}</b>
                    <small>${e(last.Date)} · ${e(last.Duration)}</small></div></div>${last.Text ? note(last.Text.slice(0,120)) : ''}` : note(available ? f('empty') : data.mailboxes === undefined ? tr('loading') : f('noaccess'));
                q('[data-dial]').innerHTML = dialButton(last?.Number,true);
                q('[data-dial]').hidden = !phoneOK(last?.Number);
            }
        }

        function change(action,target,value,before,text,extra = {},cls = '') {
            return btn('change',e(text),JSON.stringify({action,target,value,before,...extra}),cls,readonly());
        }
        const toggle = (action,target,enabled,extra) => change(action,target,enabled ? '0' : '1',enabled ? '1' : '0',state(enabled),extra,'fdx-toggle' + (enabled ? ' is-on' : ''));
        function internet() {
            const {status: s,link: l} = data.internet || {};
            return `<div data-monitor>${monitor()}</div>` + card('Internet',pair('IPv4',s?.external_ipv4)+pair('IPv6',s?.external_ipv6)+pair(w('received'),l?.total_bytes_received?.toLocaleString())+
            pair(w('sent'),l?.total_bytes_sent?.toLocaleString())+go('ports',e(f('ports'))+' ›'));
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
            return show.map(r => card((r.Kind === 'guest' ? e(f('guest')) : 'WLAN') + (r.Band ? ' · ' + e(/^\d{4}$/.test(r.Band) ? (+r.Band/1000).toLocaleString()+' GHz' : r.Band) : ''),
                `<div class="fdx-line"><b>${e(r.Name)}</b>${r.Switchable ? toggle('wifi',r.ID,r.Enabled) : e(state(r.Enabled))}</div>` +
                pair(f('channel'),r.Channel) + pair(f('security'),securityName(r.Encryption)) +
                (r.Editable ? change('ssid',r.ID,'',r.Name,tr('rename')) : '') +
                (r.Channels?.length ? change('channel',r.ID,'',r.Channel,f('channel')) : ''))).join('') || unavailable();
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
                    <small>${e([node.device_model,node.mesh_role].filter(Boolean).join(' · '))}</small></span></div>${next?' <ul>'+next+'</ul>':''}</li>`;
            };
            return `<ul class="fdx-map">${roots.map(n=>branch(n,0)).join('')}</ul>`;
        }
        function network() {
            const a = data.network || {}, nodes = a.mesh || [];
            const mesh = nodes.length ? topology(nodes) : '';
            return (mesh ? card('Mesh',mesh) : '') + (a.MinAddress ? card('DHCP',pair('IP',a.MinAddress + ' – ' + a.MaxAddress)+pair('DNS',a.DNSServers)) : '') +
            card(e(w('page_devices')),search() + ((a.hosts || []).slice().sort((x,y) => Number(y.active)-Number(x.active)).map(h =>
                `<div class="fdx-line" data-match><span><b>${e(h.name || h.ip_address)}</b><small>${e([h.ip_address,h.interface,h.active ? w('online') : w('offline')].filter(Boolean).join(' · '))}</small></span>
                ${can('Hosts','X_AVM-DE_SetFriendlyNameByMAC') ? change('rename',h.mac_address,'',h.name,tr('rename')) : ''}
                ${can('Hosts','X_AVM-DE_WakeOnLANByMACAddress') ? change('wake',h.mac_address,'',h.name,f('wake')) : ''}</div>`).join('') || (a.hosts ? note(w('no_devices')) : unavailable())));
        }
        function phone() {
            const tabs = `<div class="fdx-tools">${['mail','calls','contacts'].map(k => go(k,e(label(k)),k === page ? 'fdx-primary' : '')).join('')}</div>`;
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
            if (page === 'calls') return tabs + card(e(f('calls')),search() + ((data.calls?.calls || []).map(item => {
                const nr = item.type === '3' ? item.called : item.number;
                const kind = ({'1':'incoming','2':'missed','3':'outgoing','9':'active','10':'rejected'})[item.type] || 'unknown';
                return `<div class="fdx-line" data-match><span><b>${e(item.name || nr || w('unknown_caller'))}</b>
                    <small>${e([nr,item.date,w('call_'+kind),item.duration].filter(Boolean).join(' · '))}</small></span>${dialButton(nr)}</div>`;
            }).join('') || note(data.calls?.calls ? w('no_calls') : f('noaccess'))));
            if (page === 'phone') return tabs + card(e(f('mail')), boxes().map(b => row(b.Name || '#'+b.Index,state(b.Active),'mail')).join('') || note(f('empty'))) +
              card(e(f('dial')),pair(f('device'),device || f('noaccess'))+(device && can('X_VoIP','X_AVM-DE_DialHangup') ? change('hangup','','','',tr('radio_stop')) : '')) +
              (data.calls?.rules ? card(e(f('rules')), data.calls.rules.map(r => `<div class="fdx-line"><span><b>${e(r.Number || '∗')} → ${e(r.Destination || '—')}</b><small>${e(r.Mode)}</small></span>
                  ${can('X_AVM-DE_OnTel','SetDeflectionEnable') ? toggle('deflection',r.Version,r.Enabled,{index:r.Index}) : e(state(r.Enabled))}</div>`).join('') || note(f('empty'))) : '');
            return tabs + (boxes().map(b => {
                const list = (b.Messages || []).map(m => {
                    const url = '/api/desktop/fritz-deluxe/audio?box=' + Number(b.Index) + '&id=' + encodeURIComponent(m.ID);
                    const msgState = {waiting:'waiting',running:'running',blocked:'blocked',unknown:'unknown',audio:'noaccess'}[m.State];
                    return `<article class="fdx-message"><b>${e(m.Name || m.Number || w('unknown_caller'))}</b>${m.Read ? '' : `<i>${e(f('new'))}</i>`}
                        <small>${e([m.Number,m.Date,m.Duration].filter(Boolean).join(' · '))}</small>
                        ${note(m.Text || (msgState ? f(msgState) : ''))}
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
                pair(tr('system_info_uptime'),s.uptime ? (s.uptime/3600).toFixed(1)+' h':'—') +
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
                 <label class="fdx-file">M3U · ${e(tr('file_dialog_import'))}<input type="file" accept=".m3u,.m3u8" data-list ${readonly() ? 'disabled' : ''}></label></div>
                 ${check('convert',f('convert'),readPref('convert','')==='1')}</details>`;
            return `<div class="fdx-viewer"><div><video controls playsinline poster="${images}-movie.svg"></video>
                <div class="fdx-tools"><b data-playing>${e(f('live'))}</b>${btn('stop',e(tr('radio_stop')))}${btn('teevee',e(f('handoff')),'','fdx-primary')}</div>
                ${settings}</div><div class="fdx-catalog">
                <div class="fdx-tools">${(cableAvailable ? ['cable','online','favorites'] : ['online','favorites']).map(k => btn('source',e(k === 'online' ? 'Internet-TV' : k === 'cable' ? f(k) : tr('teevee_filter_favorites')),k,source===k?'fdx-primary':'')).join('')}</div>
                ${search()}<div data-channels></div></div></div>`;
        }
        function channels() {
            const target = q('[data-channels]');
            if (!target) return;
            const favorites = tv.favorites();
            const query = q('[data-search]').value.toLocaleLowerCase();
            const all = source === 'cable' ? cable : source === 'online' ? online : [...cable,...online].filter(c => favorites.includes(c.favoriteKey));
            const list = all.filter(ch => (ch.name+' '+ch.country).toLocaleLowerCase().includes(query));
            if (source === 'online' && !query) list.sort((a,b) => Number(b.country==='DE')-Number(a.country==='DE'));
            tvEntries = list.slice(0,listLimit);
            target.innerHTML = tvEntries.map((ch,i) => {
                const fav = favorites.includes(ch.favoriteKey);
                const logo = /^https:\/\//i.test(ch.logo) ? `<img loading="lazy" alt="" referrerpolicy="no-referrer" src="${e(ch.logo)}">` : icon('tv');
                return `<div class="fdx-channel">${btn('watch',logo + `<span>${e(ch.name)}<small>${e(ch.cable ? f('cable') : 'IPTV · '+ch.country)} ${e(ch.quality)}</small></span>`,i,'',ch.unsupported)}
                ${btn('favorite',`<span aria-label="${e(tr(fav ? 'fm.remove_favorite' : 'fm.add_favorite'))}">${fav?'★':'☆'}</span>`,i,'fdx-star')}</div>`;
            }).join('') || note(loadingCatalog && source !== 'cable' ? tr('loading') : tr('radio_no_results'));
            if (list.length > listLimit) target.insertAdjacentHTML('beforeend', btn('more','+ '+Math.min(100,list.length-listLimit)));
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
        }
        async function watch(entry) {
            stop();
            const n = playEpoch, v = q('video');
            const unavailable = entry.cable ? f('cable_error') : tr('teevee_stream_unavailable');
            q('[data-playing]').textContent = tr('teevee_buffering');
            try {
                if (entry.cable) pendingTuner = new AbortController();
                const stream = entry.cable ? await tv.acquire(entry,readPref('convert','')==='1',pendingTuner.signal) : null;
                if (n !== playEpoch) { stream?.release(); return; }
                pendingTuner = null;
                lease = stream; channel = entry;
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
        const heading = () => `<div class="fdx-heading"><h2>${e(label(page))}</h2><span>${e(readonly() ? tr('ha_readonly') : '')}</span></div>`;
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
            page = dest;
            root.classList.remove('fdx-expanded');
            navPaint();
            const home = dest === 'overview';
            if (home) showOverview();
            else main.innerHTML = note(tr('loading'));
            main.scrollTop = 0;
            if (pendingCaps) {
                try {
                    const value = await pendingCaps;
                    if (disposed || n !== epoch) return;
                    pendingCaps = null;
                    caps = value;
                    q('.fdx-model').textContent = caps.model || '';
                    if (home) updateOverview('capabilities');
                } catch (err) {
                    if (disposed || n !== epoch) return;
                    if (err.message === 'login') { start(); return; }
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
                        revision = value.revision;
                        if (k === 'channels') cable = tv.entries(value);
                    }
                } catch (err) {
                    if (disposed || n !== epoch) return;
                    if (err.message === 'login') { start(); return; }
                    data[k] = null;
                    if (k!=='mailboxes' || caps.services?.['X_AVM-DE_TAM']) failed=true;
                }
                if (home) updateOverview(k);
            });
            if (dest === 'tv') {
                try {
                    await window.AuraDesktopModules?.loadFritzTVAssets?.();
                } catch (_) {
                    if (n === epoch) main.innerHTML = heading() + note(tr('teevee_stream_unavailable')) + btn('refresh', e(tr('retry')));
                    return;
                }
            }
            await Promise.all(requests);
            if (disposed || n !== epoch) return;
            if (!home) {
                updateBadge();
                main.innerHTML = heading() + (failed ? note(f('noaccess')) : '') + views[page]() + linkOS(page);
            } else if (failed) flash(f('noaccess'));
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
                            if (home) updateOverview('internet');
                            else q('[data-monitor]').innerHTML = monitor();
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
                    else if (n===epoch) flash(w('stale'));
                } finally { if (!disposed && n===epoch) timer=setTimeout(poll,page==='mail'?15000:5000); }
            }
        }
        async function apply(input) {
            try {
                const result = await api('action',{...input,revision,confirmed:true});
                revision = result.revision;
                flash(result.pending ? f('waiting') : tr('ok'));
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
            const title = button.closest('section')?.querySelector('h3')?.textContent || label(page);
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
            const info = await api('calls?refresh=1').catch(() => ({}));
            if (disposed) return;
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
                case 'menu': root.classList.toggle('fdx-expanded'); break;
                case 'cancel': dialog.close(); break;
                case 'go': return navigate(value);
                case 'refresh': return status.connected && caps.model ? navigate(page,true) : start();
                case 'layout':
                    classic = !classic;
                    savePref('layout',classic ? 'classic' : 'quick');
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
        root.addEventListener('click',ev=>{
            const button=ev.target.closest('button[data-do]');
            if (!button || button.disabled || busy) return;
            action(button).catch(showError);
        });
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
            const query=ev.target.value.toLocaleLowerCase();
            if (page==='diagnosis') {
                q('pre').textContent=(data.system?.DeviceLog || '').split('\n').filter(line=>line.toLocaleLowerCase().includes(query)).join('\n');
                return;
            }
            main.querySelectorAll('[data-match]').forEach(row=>{ row.hidden=!row.textContent.toLocaleLowerCase().includes(query); });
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
