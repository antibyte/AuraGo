/* Manual publication. Only the final confirmation may save and upload.
   Credentials and provider-specific API requests stay on the server. */
(function () {
    'use strict';
    const endpoint = '/api/desktop/integrations/homepage/studio-publish';
    const esc = window.HomepageStudioBlocks.esc;
    const validName = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
    const targetLabel = {netlify:'Netlify', vercel:'Vercel', here_now:'here.now', remote:'SFTP', local:'Caddy'};

    function open({shell, api, label, tr, title, lifetime, collect, submit, done}) {
        const life = new AbortController();
        const {signal} = life;
        const text = key => label('pub_' + key);
        const box = document.createElement('section');
        const q = key => box.querySelector(key);
        const input = key => q('[data-pub="'+key+'"]');
        const button = (key,caption) => `<button type="button" data-pub="${key}">${esc(caption)}</button>`;
        const field = (key,caption,markup) => `<label hidden>${esc(caption)}${markup || '<select data-pub="'+key+'"></select>'}</label>`;
        const show = (key,visible) => { input(key).parentElement.hidden = !visible; };
        const target = tr('homepage_studio.target_label','');
        const option = (value,caption) => new Option(caption,value);
        const trigger = shell.querySelector('[data-do=publish]');
        let destinations = [], site, selected, reviewed, sending = false, finished = false, listRequest;
        let version = 0;
        box.className = 'hpu';
        box.setAttribute('role','dialog');
        box.setAttribute('aria-modal','true');
        box.setAttribute('aria-label',label('publish'));
        box.innerHTML = `<div class="hpu-dialog">
            <header><span aria-hidden="true">↗</span><h2>${esc(label('publish'))}</h2>
                <button type="button" data-pub="exit" aria-label="${esc(label('close'))}">×</button></header>
            <div class="hpu-body">
                <div class="hpu-source"><strong>${esc(title)}</strong><small></small></div>
                <details hidden><summary></summary><ul></ul></details>
                <div class="hpu-fields" hidden>
                    ${field('provider',text('service'))}
                    ${field('mode',target)}
                    ${field('name',text('name'),'<input type="text" data-pub="name" maxlength="63" autocomplete="off" spellcheck="false">')}
                    ${field('site',text('existing'))}
                    ${field('environment',text('visibility'))}
                </div>
                <div class="hpu-target" hidden><strong></strong><div></div></div>
                <div class="hpu-note" role="status" aria-live="polite"></div>
                <div class="hpu-url" hidden></div>
            </div>
            <footer>${button('back',label('cancel'))}${button('go',text('review'))}</footer>
        </div>`;
        shell.append(box);
        const fields = q('.hpu-fields'), note = q('.hpu-note'), destination = q('.hpu-target');
        const provider = input('provider'), mode = input('mode'), name = input('name'), existing = input('site');
        const environment = input('environment'), go = input('go'), back = input('back');
        name.value = title.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
            .replace(/[^a-z0-9]+/g,'-').slice(0,63).replace(/^-+|-+$/g,'');
        environment.replaceChildren(option('production',text('live')), option('preview',label('preview')));
        function message(value, problem = false) {
            note.textContent = value;
            note.hidden = !value;
            note.classList.toggle('is-error',problem);
        }
        function dismiss() {
            if (signal.aborted) return;
            life.abort();
            listRequest?.abort();
            lifetime.removeEventListener('abort',dismiss);
            box.remove();
            done();
            trigger.focus({preventScroll:true});
        }
        function summary(main,detail) {
            destination.hidden = !main;
            q('.hpu-target strong').textContent = main;
            q('.hpu-target div').textContent = detail;
        }
        function update() {
            const create = mode.value === 'create';
            const valid = !create || validName.test(name.value);
            name.setAttribute('aria-invalid',String(!valid));
            go.disabled = !selected || !!selected.reason || !valid || (!create && selected.existing && !existing.value);
            if (create && selected) message(text('nameHelp'),!valid);
        }
        function chooseMode() {
            listRequest?.abort();
            const seq = ++version;
            const item = selected;
            const create = mode.value === 'create';
            const needsSite = !create && !!item?.existing;
            show('name',create);
            show('site',needsSite);
            existing.replaceChildren();
            existing.disabled = false;
            message('');
            if (needsSite && item.provider === 'vercel') {
                existing.add(option(item.target,item.target));
            } else if (needsSite) {
                existing.disabled = true;
                message(label('loading'));
                listRequest = new AbortController();
                api(endpoint+'?provider='+item.provider,{signal:listRequest.signal}).then(response => {
                    if (signal.aborted || seq !== version) return;
                    if (response?.binding !== item.binding) { message(text('changed'),true); return; }
                    const choices = response.sites;
                    if (!choices?.length) { message(text('empty'),true); return; }
                    existing.add(option('',text('choose')));
                    for (const {id,name} of choices) existing.add(option(id,name === id ? id : name+' · '+id));
                    existing.disabled = false;
                    if (choices.some(s=>s.id === item.target)) existing.value = item.target;
                    message('');
                    update();
                }).catch(() => { if (!signal.aborted && seq === version) message(text('listFailed'),true); });
            }
            update();
        }
        function chooseProvider() {
            listRequest?.abort();
            version++;
            selected = destinations.find(item => item.provider === provider.value);
            for (const key of ['mode','site','name','environment']) show(key,false);
            mode.replaceChildren();
            summary('','');
            go.disabled = true;
            if (!selected) { message(''); return; }
            const d = selected;
            if (d.reason) { message(text(d.reason),true); return; }
            if (d.create) mode.add(option('create',label('newSite')));
            if (d.existing) mode.add(option('update',text('existing')));
            if (d.target && d.existing) mode.value = 'update';
            show('mode',!!mode.length);
            environment.value = 'production';
            show('environment',['netlify','vercel'].includes(d.provider));
            if (!mode.length) summary(d.account || targetLabel[d.provider],d.target);
            chooseMode();
        }
        function selection() {
            const create = mode.value === 'create';
            return {provider:selected.provider,binding:selected.binding,create,
                target:create ? name.value : selected.existing ? existing.value : '',preview:environment.value === 'preview'};
        }
        function review() {
            const action = reviewed = selection();
            fields.hidden = true;
            go.textContent = label('publish');
            back.textContent = text('back');
            const modeLabel = mode.selectedOptions[0]?.text;
            const visibility = environment.parentElement.hidden ? '' : environment.selectedOptions[0].text;
            summary([...new Set([targetLabel[action.provider],selected.account,visibility].filter(Boolean))].join(' · '),
                [modeLabel,action.create ? action.target : existing.selectedOptions[0]?.text || selected.target].filter(Boolean).join(' · '));
            message(text(action.create || action.preview ? 'notice' : 'replace'));
            back.focus();
        }
        function finish(result) {
            sending = false;
            finished = true;
            const state = result?.state;
            const ok = ['published','preview','uploaded','draft'].includes(state);
            const error = {conflict:label('conflict'),saveFailed:result?.saveError || label('failed'),changed:text('changed'),listFailed:text('listFailed'),failed:text('failed')};
            message(ok ? text(state) : error[state] || text('unconfirmed'),!ok);
            box.removeAttribute('aria-busy');
            input('exit').disabled = back.disabled = false;
            back.textContent = label('close');
            go.hidden = true;
            if (result?.target && result.target !== reviewed.target) q('.hpu-target div').append(' · '+result.target);
            if (ok && result.url) {
                const url = q('.hpu-url');
                url.hidden = false;
                url.textContent = result.url;
                if (selected.provider !== 'local' && /^https:\/\//i.test(result.url)) {
                    const link = document.createElement('a');
                    link.href = result.url;
                    link.target = '_blank';
                    link.rel = 'noopener noreferrer';
                    link.textContent = result.url;
                    url.replaceChildren(link);
                }
            }
            back.focus();
        }
        async function send() {
            sending = true;
            go.disabled = back.disabled = input('exit').disabled = true;
            box.setAttribute('aria-busy','true');
            message(label('saving'));
            try {
                const outcome = await submit(data => {
                    message(text('sending'));
                    return api(endpoint,{method:'POST',signal,headers:{'Content-Type':'application/json'},
                        body:JSON.stringify({...reviewed,...data,confirmed:true})});
                },site.versions,signal);
                if (!signal.aborted) finish(outcome);
            } catch (e) {
                if (!signal.aborted) finish({state:({403:'changed',409:'changed',422:'failed'})[e.status]});
            }
        }
        function cancel() {
            if (sending) return;
            if (!reviewed || finished) { dismiss(); return; }
            reviewed = null;
            fields.hidden = false;
            go.textContent = text('review');
            back.textContent = label('cancel');
            if (mode.length) summary('','');
            else summary(selected.account || targetLabel[selected.provider],selected.target);
            message('');
            update();
            provider.focus();
        }
        input('exit').onclick = () => { if (!sending) dismiss(); };
        back.onclick = cancel;
        go.onclick = e => {
            // A double-click on Review must never count as confirmation.
            if (sending || go.disabled || finished || e.detail > 1) return;
            if (reviewed) send();
            else review();
        };
        provider.onchange = chooseProvider;
        mode.onchange = chooseMode;
        name.oninput = existing.onchange = update;
        box.addEventListener('click',e=>e.stopPropagation());
        box.addEventListener('keydown',e => {
            e.stopPropagation();
            if (e.isComposing) return;
            if (e.key === 'Escape') { e.preventDefault(); cancel(); }
            if (e.key !== 'Tab') return;
            const items = [...box.querySelectorAll('button:enabled,input:enabled,select:enabled,a,summary')].filter(el=>el.offsetWidth);
            if (!items.length) {e.preventDefault();return;}
            if (e.shiftKey && document.activeElement===items[0]) { e.preventDefault();items.at(-1).focus(); }
            else if (!e.shiftKey && document.activeElement===items.at(-1)) { e.preventDefault();items[0].focus(); }
        });
        lifetime.addEventListener('abort',dismiss,{once:true});
        input('exit').focus();
        go.disabled = true;
        message(label('loading'));
        Promise.all([api(endpoint,{signal}),collect(signal)]).then(([info,report]) => {
            if (signal.aborted) return;
            site = report;
            const files = Object.keys(site.versions);
            const warnings = [...site.results.values()].flatMap(r => r.issues);
            q('.hpu-source small').textContent = files.length+' · HTML  /  '+Math.ceil(site.size/1024)+' KiB';
            q('details').hidden = false;
            q('summary').textContent = text('pages')+' ('+files.length+')'+(warnings.length ? ' · '+label('checks')+' ('+warnings.length+')' : '');
            // Same short instructions as the checks panel of the sidebar.
            const finding = ({key, detail}) => {
                if (key === 'href') return label(window.HomepageStudioWorkspace.isExampleContact(detail) ? 'check_hrefExample' : 'check_href');
                if (key === 'alt') return label(detail === 'icon' ? 'check_altIcon' : 'check_alt');
                return label(['title','description','anchor'].includes(key) ? 'check_'+key : key);
            };
            for (const [file,check] of site.results) {
                const row = document.createElement('li');
                row.textContent = file + (check.issues.length ? ' · '+[...new Set(check.issues.map(finding))].join(' · ') : '');
                q('ul').append(row);
            }
            destinations = info.destinations;
            provider.add(option('',text('choose')));
            for (const item of destinations) {
                const caption = item.provider==='remote' ? 'SFTP' : tr('homepage_studio.target_'+item.provider,targetLabel[item.provider]);
                const detail = item.reason ? text('inactive') : item.existing || item.create ? item.account : '';
                provider.add(option(item.provider,[caption,detail].filter(Boolean).join(' · ')));
            }
            fields.hidden = false;
            show('provider',true);
            const available = destinations.filter(d=>!d.reason);
            if (available.length===1) provider.value = available[0].provider;
            chooseProvider();
            if (!available.length) message(text('setup'),true);
            provider.focus();
        }).catch(e => {
            if (!signal.aborted) message(label(e.status===503 ? 'workspace' : 'collectFailed'),true);
        });
        return dismiss;
    }
    window.HomepageStudioPublish = {open};
})();
