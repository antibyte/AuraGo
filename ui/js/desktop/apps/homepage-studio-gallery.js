/* Render thumbnails and the full preview with the same renderer as the canvas.
   The gallery owns its downloads and never updates the draft while browsing. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const T = window.HomepageStudioTemplates;
    const esc = B.esc;
    // Keep only successfully decoded artwork for the lifetime of this editor.
    const artwork = new WeakMap();

    async function readPhoto(id, signal, images) {
        if (images.has(id)) return images.get(id);
        const url = '/img/homepage-studio/templates/' + id + '.webp?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
        const response = await fetch(url, { signal, mode:'same-origin', redirect:'error' });
        if (!response.ok) throw new Error('Template photo unavailable');
        const blob = await response.blob();
        if (!blob.size || blob.size > 1200000) throw new Error('Invalid template photo');
        const encoded = await new Promise((resolve,reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob.slice(0,blob.size,'image/webp'));
        });
        const img = new Image();
        img.src = encoded;
        await img.decode();
        if (!signal.aborted) images.set(id,encoded);
        return encoded;
    }

    function open({shell, trigger, label, lang, occupied, apply, done, signal}) {
        const life = new AbortController();
        const templateLabel = key => label('tpl_' + key);
        const layer = document.createElement('section');
        const categories = [...new Set(T.entries.map(item => item.category))];
        const cache = new Map();
        const images = artwork.get(shell) || new Map();
        artwork.set(shell,images);
        let current = null, mobile = false, previousFocus, category = '', selectedPage;
        const q = key => layer.querySelector(key);
        const all = key => [...layer.querySelectorAll(key)];
        const btn = (key,title,icon = '',show = true) => `<button type="button" data-tpl="${key}" title="${esc(title)}" aria-label="${esc(title)}">
            ${icon ? `<span aria-hidden="true">${icon}</span>` : ''}${show ? esc(title) : ''}</button>`;
        layer.className = 'hpt';
        layer.setAttribute('role','dialog');
        layer.setAttribute('aria-label',label('tpl_gallery'));
        layer.setAttribute('aria-modal','true');
        layer.innerHTML = `<header class="hpt-header">
            <div class="hpt-browse"><h2>${esc(label('tpl_gallery'))}</h2><output aria-live="polite"></output></div>
            <div class="hpt-zoom" hidden>${btn('back',label('tpl_gallery'),'←')}
                <strong></strong><div class="hpt-sizes">${btn('desktop',label('desktop'),'▭',false)}${btn('mobile',label('mobile'),'▯',false)}</div>
                ${btn('prev',label('tpl_prev'),'‹',false)}${btn('next',label('tpl_next'),'›',false)}
            </div>${btn('exit',label('close'),'×',false)}</header>
            <div class="hpt-filter"><input type="search" aria-label="${esc(label('tpl_search'))}" placeholder="${esc(label('tpl_search'))}">
            <div>${['',...categories].map(id=>`<button type="button" data-category="${id}">${esc(templateLabel(id || 'all'))}</button>`).join('')}</div></div>
            <div class="hpt-grid"></div>
            <div class="hpt-empty" hidden><strong>${esc(label('tpl_empty'))}</strong>${btn('reset',label('search'),'↺',false)}</div>
            <div class="hpt-detail" hidden><div class="hpt-view"></div>
                <div class="hpt-use"><span role="status"></span>${btn('cancel',label('cancel'))}${btn('apply',label('tpl_use'))}</div>
            </div>`;
        const grid = q('.hpt-grid');
        const search = q('input');
        const view = q('.hpt-view');
        const applyButton = q('[data-tpl=apply]');
        const cancel = q('[data-tpl=cancel]');
        const status = q('[role=status]');
        const behind = [...shell.children].filter(el=>!el.inert);
        behind.forEach(el => { el.inert = true; });
        shell.append(layer);
        let resizeFrame = 0;
        const pending = new Set();
        function fit() {
            resizeFrame = 0;
            for (const target of pending) {
                const frame = target.firstElementChild;
                if (!frame?.shadowRoot || !target.clientWidth) continue;
                const width = Number(frame.dataset.width);
                const scale = target.clientWidth / width;
                if (target === view) frame.style.zoom = Math.min(1,scale);
                else frame.style.transform = 'scale(' + scale + ')';
            }
            pending.clear();
        }
        // A zoom change can bring back the scrollbar. Never resize children
        // synchronously in the observation pass.
        const observer = new ResizeObserver(list => {
            for (const {target} of list) pending.add(target);
            if (!resizeFrame) resizeFrame = requestAnimationFrame(fit);
        });
        function dismiss() {
            if (life.signal.aborted) return;
            life.abort();
            observer.disconnect();
            visible.disconnect();
            cancelAnimationFrame(resizeFrame);
            signal.removeEventListener('abort', dismiss);
            layer.remove();
            behind.forEach(el => { el.inert = false; });
            done();
            trigger?.focus({preventScroll:true});
        }
        signal.addEventListener('abort',dismiss,{once:true});
        function load(item) {
            if (!cache.has(item.id)) {
                const photos = item.id === 'clay' ? [item.id,'wheel'] : [item.id];
                const promise = Promise.all(photos.map(async id => [id,await readPhoto(id,life.signal,images)]))
                    .then(pairs => T.build(item,label,lang,Object.fromEntries(pairs)));
                cache.set(item.id,promise);
                promise.catch(() => cache.delete(item.id));
            }
            return cache.get(item.id);
        }
        function draw(host, page) {
            const detail = host === view;
            const width = detail && mobile ? 390 : 1280;
            const frame = document.createElement('div');
            frame.className = 'hpt-frame';
            frame.style.width = width + 'px';
            frame.dataset.width = width;
            frame.lang = lang;
            const shadow = frame.attachShadow({mode:'open'});
            shadow.innerHTML = '<style>' + B.styles + B.designCSS(page) + '</style>' + B.render(page);
            if (detail) {
                shadow.addEventListener('click',e => {
                    const link = e.target.closest('a');
                    if (!link) return;
                    e.preventDefault();
                    const href = link.getAttribute('href');
                    if (href?.startsWith('#')) shadow.getElementById(href.slice(1))?.scrollIntoView({block:'start'});
                });
            } else frame.inert = true;
            host.replaceChildren(frame);
            pending.add(host);
            if (!resizeFrame) resizeFrame = requestAnimationFrame(fit);
            observer.unobserve(host);
            observer.observe(host);
            if (detail) host.scrollTop = 0;
        }
        const visible = new IntersectionObserver(list => {
            for (const {target, isIntersecting} of list) {
                if (!isIntersecting || life.signal.aborted) continue;
                visible.unobserve(target);
                const host = target.firstElementChild;
                const item = T.entries.find(it => it.id === target.dataset.template);
                load(item).then(page => {
                    if (!life.signal.aborted && !host.firstElementChild) draw(host,page);
                }).catch(() => { if (!life.signal.aborted) host.textContent = label('tpl_failed'); });
            }
        }, {root:grid,rootMargin:'240px 0px'});
        for (const entry of T.entries) {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'hpt-card';
            card.dataset.template = entry.id;
            card.innerHTML = `<span class="hpt-shot" role="img" aria-label="${esc(label('preview') + ' · ' + entry.name)}"></span>
                <span class="hpt-meta"><span><strong>${esc(entry.name)}</strong><small>${esc(templateLabel(entry.id))}</small></span>
                    <span class="hpt-dots" aria-hidden="true">${['paper','ink','accent'].map(k=>`<i style="background:${entry.style[k]}"></i>`).join('')}</span>
                </span>`;
            grid.append(card);
            card.firstElementChild.textContent = label('loading');
            visible.observe(card);
        }
        function results() { return all('.hpt-card:not([hidden])'); }
        function filter() {
            const value = search.value.toLocaleLowerCase().trim();
            for (const card of grid.children) {
                const entry = T.entries.find(it => it.id === card.dataset.template);
                const text = [entry.name,templateLabel(entry.id),templateLabel(entry.category),templateLabel(entry.id+'_title'),templateLabel(entry.id+'_text')].join(' ');
                card.hidden = !!(category && entry.category !== category) || !text.toLocaleLowerCase().includes(value);
            }
            const total = results().length;
            q('output').textContent = total + ' / ' + T.entries.length;
            all('[data-category]').forEach(el => el.setAttribute('aria-pressed',String(el.dataset.category === category)));
            q('.hpt-empty').hidden = !!total;
            grid.hidden = !total;
            grid.scrollTop = 0;
        }
        function confirm(value) {
            cancel.hidden = !value;
            status.textContent = value ? label('tpl_replace') : templateLabel(current.id) + '   ·   ' + current.name;
            applyButton.textContent = value ? label('tpl_confirm') : label('tpl_use');
            applyButton.setAttribute('aria-label',applyButton.textContent);
            applyButton.title = applyButton.textContent;
        }
        function device(value) {
            mobile = value;
            for (const [key, active] of [['desktop',!mobile],['mobile',mobile]]) {
                q('[data-tpl=' + key + ']').setAttribute('aria-pressed',String(active));
            }
            if (selectedPage) draw(view,selectedPage);
        }
        function detail(card) {
            const show = !!card;
            grid.hidden = q('.hpt-filter').hidden = q('.hpt-browse').hidden = show;
            q('.hpt-detail').hidden = q('.hpt-zoom').hidden = !show;
            observer.unobserve(view);
            view.replaceChildren();
            selectedPage = current = null;
            if (!show) {
                previousFocus?.focus();
                return;
            }
            previousFocus = card;
            const item = T.entries.find(it => it.id === card.dataset.template);
            current = item;
            q('.hpt-zoom strong').textContent = item.name;
            applyButton.disabled = true;
            confirm(false);
            device(mobile);
            status.textContent = label('loading');
            q('[data-tpl=back]').focus();
            q('[data-tpl=next]').disabled = q('[data-tpl=prev]').disabled = results().length < 2;
            load(item).then(page => {
                if (current !== item || life.signal.aborted) return;
                B.serialize(page);
                selectedPage = page;
                draw(view,page);
                if (!card.firstElementChild.firstElementChild) draw(card.firstElementChild,page);
                applyButton.disabled = false;
                confirm(false);
            }).catch(() => {
                if (current === item && !life.signal.aborted) status.textContent = label('tpl_failed');
            });
        }
        function cycle(step) {
            const list = results();
            detail(list[(list.indexOf(previousFocus) + step + list.length) % list.length]);
        }
        layer.addEventListener('click',e => {
            e.stopPropagation();
            const button = e.target.closest('button');
            if (!button || button.disabled) return;
            const {tpl,template} = button.dataset;
            if (template) return detail(button);
            if (Object.hasOwn(button.dataset,'category')) { category = button.dataset.category; filter(); return; }
            switch (tpl) {
                case 'exit': dismiss(); break;
                case 'reset': search.value = category = ''; filter(); search.focus(); break;
                case 'back': detail(null); break;
                case 'next': case 'prev': cycle(tpl === 'next' ? 1 : -1); break;
                case 'mobile': case 'desktop': device(tpl === 'mobile'); break;
                case 'cancel': confirm(false); break;
                case 'apply':
                    if (!selectedPage) return;
                    if (occupied && cancel.hidden) { confirm(true); cancel.focus(); return; }
                    dismiss();
                    apply(selectedPage);
                    break;
            }
        });
        layer.addEventListener('keydown',e => {
            e.stopPropagation();
            if (e.isComposing) return;
            if (e.key === 'Escape') {
                e.preventDefault();
                if (current && !cancel.hidden) confirm(false);
                else if (current) detail(null);
                else if (search.value) { search.value = ''; filter(); }
                else dismiss();
            } else if (current && ['ArrowLeft','ArrowRight'].includes(e.key)) {
                e.preventDefault();
                cycle(e.key === 'ArrowRight' ? 1 : -1);
            } else if (e.key === 'Tab') {
                const items = all('button:not(:disabled),input').filter(el => el.offsetWidth);
                const last = items.at(-1), first = items[0];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            }
        });
        search.addEventListener('input',filter);
        filter();
        q('[data-tpl=exit]').focus();
        return dismiss;
    }
    window.HomepageStudioGallery = { open };
})();
