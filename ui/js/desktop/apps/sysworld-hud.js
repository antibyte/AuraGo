// System World interface. This file owns the plan data, the title, the key read-outs, the compass, the district
// list and the inspector; the sysworld-hud-*.js files (loaded before it) own the dock, map, pins and overlays.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    // [id, label key, icon, x, z, radius] in city metres; mirrors the scene's districts.
    NS.districts = [
        ['agent','sysworld.zone.core','chat',0,-12,14], ['infra','sysworld.zone.infra','cpu',-43,-53,13],
        ['integrations','sysworld.zone.integrations','network',43,-10,14], ['missions','sysworld.zone.missions','calendar',43,36,18],
        ['memory','sysworld.zone.memory','folder',-43,-10,16], ['graph','sysworld.zone.graph','globe',-43,36,13],
        ['operations','sysworld.city.operations','settings',0,36,6],
    ];
    // Plan geometry mirrored from sysworld-layout.js; scripts/test-system-world-layout.mjs keeps both in step.
    NS.map = {
        island: [-85,-94,85,80], xs: [-67,-18,18,67], zs: [-77,-32,13,59], halfWidth: 6,
        tram: [[-67,-77],[-67,59],[67,59],[67,-77]], stops: [[-74,-53],[-74,-10],[-43,64.5],[0,64.5],[43,64.5],[74,-10],[0,-84]],
        pavilions: [[0,73],[-43,73],[43,73]], pavilion: 12, pad: [78,30],
    };
    const SVG = 'http://www.w3.org/2000/svg', SPARK = 60;
    // Panels that pins must not cover.
    const PANELS = '.sw-top,.sw-stats,.sw-compass,.sw-rail,.sw-info,.sw-bottom,.sw-pop,.sw-world,.sw-tour,.sw-message,.sw-walk-hint,.sw-pad-move,.sw-pad-flight,.sw-flight';
    const wrap = angle => (angle + 540) % 360 - 180;
    NS.createHud = function (inst) {
        const L = inst.L, root = inst.root, esc = inst.ctx.esc, kit = NS.hudKit, el = kit.el;
        const icon = name => inst.ctx.iconMarkup?.(name, '', 'sw-icon', 20, 'action') || '';
        // Line glyphs for the interface; district symbols come from the desktop icon theme.
        const btn = (action, label, symbol, themed) => {
            const node = el('button', 'sw-btn'); node.type = 'button'; node.dataset.swAction = action;
            node.title = label; node.setAttribute('aria-label', label);
            node.innerHTML = (symbol ? themed ? icon(symbol) : kit.svg(symbol) : '') + '<span class="sw-btn-label">' + esc(label) + '</span>'; return node;
        };
        const districtButton = (id, key, symbol) => { const node = btn(id, L(key), symbol, true); delete node.dataset.swAction; node.dataset.swPlace = id; return node; };
        const shell = el('div','sysworld-hud'); root.append(shell);
        const fade = el('div','sw-fade'); shell.append(fade);
        // Title capsule: the island and how it is doing; it opens the district list.
        const header = el('header','sw-top sw-glass'), title = btn('districts', L('sysworld.hud.districts'), 'island');
        title.className = 'sw-title sw-rail-toggle'; title.setAttribute('aria-expanded','false');
        const wordmark = el('span','sw-wordmark','AURA / '); wordmark.append(el('strong','',L('sysworld.city.island')));
        const status = el('span','sw-live', L('sysworld.loading'));
        const words = el('span','sw-title-words'); words.append(wordmark, status);
        title.querySelector('.sw-btn-label').replaceWith(words);
        title.removeAttribute('aria-label'); title.title = L('sysworld.hud.districts');
        title.append(el('span','sw-sr', L('sysworld.hud.districts')));
        header.append(title); shell.append(header);
        const stats = el('div','sw-stats sw-glass'), statEls = {}, sparks = {}, history = { cpu: [], ram: [] };
        for (const name of ['cpu','ram','missions','agent']) {
            const node = el('div','sw-stat'); node.append(el('span','sw-stat-label',L('sysworld.stats.'+name)));
            statEls[name] = el('strong','', '—'); statEls[name].dataset.swStat = name; node.append(statEls[name]);
            if (history[name]) { sparks[name] = sparkline(); node.append(sparks[name]); }
            stats.append(node);
        }
        shell.append(stats);
        // Street compass: north is -z; ticks every 15°, district dots in their state colour.
        const compass = el('div','sw-compass sw-glass'), dial = el('div','sw-compass-dial'), facing = el('div','sw-compass-caption'), bearings = [], compassDots = {};
        compass.hidden = true; compass.setAttribute('aria-hidden','true');
        for (const [key,angle] of [['n',0],['e',90],['s',180],['w',270]]) { const n = el('span','sw-compass-mark',L('sysworld.compass.'+key)); n.dataset.cardinal = key; dial.append(n); bearings.push({ n, angle }); }
        NS.districts.forEach(([id,key,,x,z]) => { const n = el('i','sw-compass-district'); dial.append(n); compassDots[id] = n; bearings.push({ n, id, key, x, z }); });
        compass.append(dial, facing); shell.append(compass);
        // District list and search: a sheet under the title capsule, also on "/".
        const rail = el('aside','sw-rail sw-glass'); rail.hidden = true; rail.setAttribute('aria-label',L('sysworld.hud.districts'));
        const searchBox = el('div','sw-search-box'); searchBox.innerHTML = kit.svg('search');
        const search = el('input','sw-search'); search.type = 'search'; search.placeholder = L('sysworld.city.search'); search.setAttribute('aria-label',search.placeholder);
        searchBox.append(search);
        const openRail = open => {
            if(open&&root.classList.contains('sw-arriving'))return;
            rail.hidden = !open; rail.classList.toggle('sw-open',open); title.setAttribute('aria-expanded',String(open));
            if(open){dock.pops.close();search.focus({preventScroll:true});} else if(search.value){search.value='';renderResults();}
        };
        const closeRail = () => { openRail(false); title.focus({preventScroll:true}); };
        title.addEventListener('click', () => openRail(rail.hidden));
        const nav = el('nav','sw-districts'); nav.setAttribute('aria-label',L('sysworld.legend'));
        const counts = {}, districtButtons = {};
        NS.districts.forEach(([id,key,symbol]) => {
            const node = districtButton(id,key,symbol); delete node.dataset.swPlace; node.dataset.swDistrict = id;
            counts[id] = el('small','','—'); node.append(counts[id]); nav.append(node); districtButtons[id] = node;
            node.addEventListener('click', () => { inst.select(id); openRail(false); });
        });
        const list = el('div','sw-results'); list.hidden = true;
        const caption = el('div','sw-rail-caption',L('sysworld.city.scene_hint')); rail.append(searchBox, nav, list, caption); shell.append(rail);
        const inspector = el('aside','sw-info sw-glass'); inspector.hidden = true;
        const panelHead = el('header','sw-info-head');
        const eyebrow = el('div','sw-eyebrow'), heading_ = el('h2',''), close = btn('close', L('desktop.close'),'close');
        close.classList.add('sw-icon-only');
        panelHead.append(eyebrow,heading_,close);
        const state = el('div','sw-state'); panelHead.append(state); inspector.append(panelHead);
        const tabs = el('div','sw-tabs'); tabs.setAttribute('role','tablist'); const tabButtons = {};
        for (const id of ['overview','entities','events']) {
            const node = btn('tab-'+id,L('sysworld.city.'+id),''); node.setAttribute('role','tab'); tabs.append(node); tabButtons[id]=node;
            node.addEventListener('click', () => { activeTab = id; renderPanel(true); });
        }
        inspector.append(tabs);
        const body = el('div','sw-info-body'); body.tabIndex=0; inspector.append(body);
        const source = el('footer','sw-source'); inspector.append(source); shell.append(inspector);
        const map = NS.createPlanMap(inst, shell, districtButton);
        let dock = null;
        const quiet = NS.createQuiet(inst, () => dock.pops.open() || !rail.hidden || !inspector.hidden || !!root.querySelector('.sw-world[open]'));
        const overlays = NS.createOverlays(inst, shell, { btn, stateText, format, entity: id => current.find(e => e.id === id) });
        dock = NS.createDock(inst, shell, { btn, quiet, walk: overlays.walk });
        const places = NS.createPlaces(inst, shell);
        const arrival = NS.createArrival(inst, shell);
        const pinSet = NS.createPins(inst, (id, label) => {
            const p = btn(id, label, ''); delete p.dataset.swAction;
            const chip = el('span','sw-pin-chip'); chip.append(p.firstChild); p.append(chip); return p;
        });
        const labels = pinSet.labels, pins = pinSet.pins;
        let current=[], snapshot={sources:{},events:[]}, selected='agent', activeTab='overview', panelSignature='', resultSignature='';
        let focusDistrict=null, hovered=null, photoOn=false, sparkAt=0, observer=null, panels=[], bounds={width:0,height:0}, heading=null, ready=false;
        const districtKeys = e => {
            if(e.key!=='/'||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,select,textarea,[contenteditable],[data-sw-own-keys]'))return;
            e.preventDefault();openRail(true);
        };
        root.addEventListener('keydown',districtKeys);
        rail.addEventListener('keydown', e => { if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeRail();} });
        const outside = e => { if(!rail.hidden&&!rail.contains(e.target)&&!title.contains(e.target))openRail(false); };
        root.addEventListener('pointerdown',outside,true);
        function sparkline() {
            const svg=document.createElementNS(SVG,'svg');svg.setAttribute('class','sw-spark');svg.setAttribute('viewBox','0 0 60 18');
            svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');
            svg.append(document.createElementNS(SVG,'path'),document.createElementNS(SVG,'polyline'));return svg;
        }
        function drawSpark(svg, values) {
            const step=60/(SPARK-1),start=60-(values.length-1)*step;
            const points=values.map((v,i)=>(start+i*step).toFixed(1)+','+(17-Math.max(0,Math.min(100,v))*.16).toFixed(1));
            svg.lastChild.setAttribute('points',points.join(' '));
            svg.firstChild.setAttribute('d',values.length>1?'M'+start.toFixed(1)+',18L'+points.join('L')+'L60,18Z':'');
        }
        function districtState(id, value) {
            if(pins[id].dataset.state===value)return;
            for(const node of [pins[id],districtButtons[id],compassDots[id],map.blocks[id],map.buttons[id]])node.dataset.state=value;
        }
        function heat() {
            for(const [id,p]of Object.entries(pins)){p.classList.toggle('sw-hot',id===focusDistrict||id===hovered);districtButtons[id].classList.toggle('sw-hover',id===hovered);}
        }
        function measure() {
            const r=root.getBoundingClientRect();bounds={width:r.width,height:r.height};panels=[];
            for(const n of root.querySelectorAll(PANELS)){const b=n.getBoundingClientRect();if(b.width&&b.height)panels.push({l:b.left-r.left,t:b.top-r.top,r:b.right-r.left,b:b.bottom-r.top});}
            // The dock wraps its rows on a phone, so the panels above it follow its measured height.
            const bar=Math.round(dock.node.getBoundingClientRect().height);
            if(bar&&root.style.getPropertyValue('--sw-bar-h')!==bar+'px')root.style.setProperty('--sw-bar-h',bar+'px');
            map.fit(r.width);
        }
        function observe() {
            observer=new ResizeObserver(entries=>{
                for(const entry of entries){const size=entry.borderBoxSize?.[0];if(entry.target.classList.contains('sw-pin')&&size?.inlineSize)pinSet.size(entry.target,size.inlineSize,size.blockSize);}
                measure();
            });
            for(const n of [root,...root.querySelectorAll(PANELS),...Object.values(pins)])observer.observe(n);
        }
        observe();
        function formatUptimePhrase(key, vars) { return inst.ctx.t(key, vars); }
        function fmtMoney(v) {
            if(typeof v!=='number')return '—';
            const amount = v.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
            return formatUptimePhrase('desktop.looper_cost', { amount: amount });
        }
        function format(value, format) {
            if(value==null || value==='') return '—';
            if(format==='money')return fmtMoney(value);
            if(format==='uptime'){
                const minutes=Math.floor(value/60),hours=Math.floor(minutes/60);
                return hours>=24?formatUptimePhrase('desktop.system_info_uptime_days_hours',{days:Math.floor(hours/24),hours:hours%24}):
                    hours>0?formatUptimePhrase('desktop.system_info_uptime_hours_minutes',{hours,minutes:minutes%60}):
                    formatUptimePhrase('desktop.system_info_uptime_minutes',{minutes});
            }
            if(format==='date')return String(value).startsWith('0001-')?'—':new Date(value).toLocaleString();
            if(format==='bytes'||format==='rate'){
                const units=['bytes','kib','mib','gib','tib'];let n=value,i=0;while(n>=1024&&i<4){n/=1024;i++;}
                return n.toLocaleString(undefined,{maximumFractionDigits:1})+' '+L('desktop.'+units[i])+(format==='rate'?'/s':'');
            }
            if(format==='percent')return Number(value).toLocaleString(undefined,{maximumFractionDigits:1})+'%';
            if(format==='temperature')return Number(value).toLocaleString(undefined,{maximumFractionDigits:1})+' °C';
            if(format==='number')return Number(value).toLocaleString();
            return String(value);
        }
        function stateText(e) {
            if(e.stale)return L(e.at?'sysworld.city.stale':'sysworld.city.unavailable');
            const known=['running','queued','idle','error','done','waiting','exited','paused'];
            if(known.includes(e.state))return L('sysworld.state.'+e.state);
            if(e.state==='configured'||e.state==='unknown')return L('sysworld.city.'+e.state);
            if(e.state==='disabled')return L('sysworld.panel.disabled');
            return String(e.state);
        }
        // "Knowledge graph, Loaded nodes 1,284, calm": the line under a place name.
        function placeAt(id) {
            const d=NS.districts.find(d=>d[0]===id),e=current.find(e=>e.id===id),row=e?.rows?.find(r=>typeof r.value==='number');
            const mood=!e||e.stale?'no_data':e.state==='error'?'trouble':e.state==='running'?'busy':'calm';
            return {id,name:L(d[1]),line:[row&&L(row.key)+' '+format(row.value,row.format),L('sysworld.hud.place_'+mood)].filter(Boolean).join(' · ')};
        }
        function entityList(parent, records) {
            const max=100; // ponytail: paged display, the bounded API payload remains searchable in full.
            for(const e of records.slice(0,max)){
                const button=el('button','sw-entity');button.type='button';button.dataset.entity=e.id;
                button.append(el('span','',e.label),el('small','sw-muted',stateText(e)));
                button.addEventListener('click',()=>{inst.select(e.id);if(!rail.hidden)openRail(false);});parent.append(button);
            }
            if(!records.length)parent.append(el('p','sw-muted',L('sysworld.city.no_results')));
            if(records.length>max)parent.append(el('p','sw-muted',inst.ctx.t('sysworld.city.showing',{shown:max,total:records.length})));
        }
        function renderPanel(force=false) {
            const e=current.find(e=>e.id===selected);if(!e)return;
            const related=current.filter(item=>item.district===e.district && item.id!==e.district);
            const relevant=snapshot.events.filter(event=>event.district===e.district);
            const signature=JSON.stringify([e,activeTab,activeTab==='entities'?related:activeTab==='events'?relevant:null]);
            if(!force && signature===panelSignature)return; panelSignature=signature;
            eyebrow.textContent=L(NS.districts.find(d=>d[0]===e.district)?.[1]||'sysworld.sec.details');
            heading_.textContent=e.label;state.textContent=stateText(e);state.dataset.state=e.stale?'stale':e.state;
            Object.entries(tabButtons).forEach(([id,b])=>{b.setAttribute('aria-selected',String(activeTab===id));b.classList.toggle('active',activeTab===id);});
            const scroll=body.scrollTop;body.replaceChildren();
            if(activeTab==='entities')entityList(body,related);
            else if(activeTab==='events'){
                for(const event of relevant){const item=el('div','sw-event');item.append(el('time','sw-muted',new Date(event.at).toLocaleTimeString()),el('span','',event.label||L('sysworld.city.event_'+event.kind)));body.append(item);}
                if(!relevant.length)body.append(el('p','sw-muted',L('sysworld.events.empty')));
            }else{
                const list=el('dl','sw-detail');
                for(const r of e.rows){const row=el('div','sw-detail-row');row.append(el('dt','sw-muted',L(r.key)),el('dd','',format(r.value,r.format)));
                    if(r.format==='percent'&&typeof r.value==='number'){const bar=el('meter','sw-meter');bar.min=0;bar.max=100;bar.value=Math.max(0,Math.min(100,r.value));bar.setAttribute('aria-label',L(r.key));row.append(bar);}list.append(row);}
                body.append(list);
                if(e.payload?.related?.length){
                    body.append(el('h3','',L('sysworld.sec.relations')));
                    for(const rel of e.payload.related.slice(0,20)){
                        const other=String(rel.source)===String(e.payload.id)?rel.target:rel.source;
                        const target=current.find(n=>n.id==='node:'+other);
                        const button=el('button','sw-entity');button.type='button';button.textContent=(target?.label||String(other))+' · '+String(rel.relation||'');
                        button.addEventListener('click',()=>inst.select('node:'+other));body.append(button);
                    }
                }
                if(e.id===e.district){const b=btn('entities',L('sysworld.city.entities')+' · '+related.length,'');b.addEventListener('click',()=>{activeTab='entities';renderPanel(true);});body.append(b);}
            }
            body.scrollTop=scroll;
            source.replaceChildren(el('span','',L('sysworld.city.source')),el('code','',e.source),
                el('time','',e.at?new Date(e.at).toLocaleTimeString():L('sysworld.city.unavailable')));
        }
        function renderResults() {
            const query=search.value.trim().toLocaleLowerCase(); list.hidden=!query; nav.hidden=!!query;caption.hidden=!!query;
            const matches=current.filter(e=>(e.label+' '+e.id).toLocaleLowerCase().includes(query));
            const sig=JSON.stringify([query,matches.map(e=>[e.id,e.label,stateText(e)])]);if(sig===resultSignature)return;resultSignature=sig;
            list.replaceChildren();if(query)entityList(list,matches);
        }
        search.addEventListener('input',renderResults);
        const showInspector = on => { inspector.hidden=!on;root.classList.toggle('sw-inspecting',on); };
        close.addEventListener('click',()=>{const inside=inspector.contains(document.activeElement);showInspector(false);if(inside)inst.city?.canvas.focus({preventScroll:true});});
        inspector.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close.click();}});
        return {
            // Containers for the world controls: time of day and sound mix.
            slot: name => dock.slots[name],
            update(data, rows) {
                snapshot=data;current=rows;inst.entities=rows;
                const metric=NS.data.normalizeSystemMetrics(data.sources.system?.data), agent=data.sources.overview?.data?.agent, system=data.sources.system;
                statEls.cpu.textContent=format(metric.cpu,'percent');statEls.ram.textContent=format(metric.ram,'percent');
                statEls.cpu.classList.toggle('sw-stale',!system?.at||!!system?.failed);
                statEls.ram.classList.toggle('sw-stale',!system?.at||!!system?.failed);
                statEls.missions.textContent=format(data.sources.overview?.data?.missions?.total,'number');
                statEls.agent.textContent=typeof agent?.busy==='boolean'?L(agent.busy?'sysworld.agent.busy':'sysworld.agent.idle'):'—';
                statEls.agent.parentElement.classList.toggle('sw-busy',agent?.busy===true);
                // Live history only: replayed snapshots never enter the sparklines.
                if(!inst.replaying&&system?.at&&system.at!==sparkAt&&!system.failed){
                    sparkAt=system.at;
                    for(const key of ['cpu','ram'])if(Number.isFinite(metric[key])){history[key].push(metric[key]);if(history[key].length>SPARK)history[key].shift();drawSpark(sparks[key],history[key]);}
                }
                stats.classList.toggle('sw-replay',!!inst.replaying);
                NS.districts.forEach(([id])=>{
                    const e=rows.find(e=>e.id===id),value=!e||e.stale?'unknown':e.state;
                    counts[id].textContent=map.counts[id].textContent=rows.filter(e=>e.district===id&&e.id!==id).length||'';
                    districtState(id,value);
                    const row=e?.rows?.find(r=>r.value!=null&&r.value!==''),text=row?L(row.key)+' '+format(row.value,row.format):'';
                    if(pinSet.values[id].textContent!==text)pinSet.values[id].textContent=text;
                    pins[id].setAttribute('aria-label',L(NS.districts.find(d=>d[0]===id)[1])+(e?', '+stateText(e):'')+(text?', '+text:''));
                });
                heat();
                const own=rows.filter(e=>e.id===e.district),stale=own.filter(e=>e.stale).length,errors=own.filter(e=>!e.stale&&e.state==='error').length;
                const overall=errors?'error':stale?'stale':agent?.busy||own.some(e=>e.state==='running')?'running':'idle';
                status.textContent=errors?inst.ctx.t('sysworld.hud.state_trouble',{count:errors}):stale?L('sysworld.city.partial'):L(overall==='running'?'sysworld.hud.state_busy':'sysworld.hud.state_calm');
                header.dataset.state=overall;renderPanel();renderResults();
            },
            // `open` false refreshes the inspector without showing it (tour, late details).
            select(id, open=true) {
                selected=id;activeTab='overview';
                const entity=current.find(e=>e.id===id);focusDistrict=entity?.district||null;heat();
                if(open){if(!rail.hidden){if(rail.contains(document.activeElement))title.focus({preventScroll:true});openRail(false);}showInspector(true);}
                for(const [district,b]of Object.entries(districtButtons)){const active=entity?.district===district;b.classList.toggle('active',active);b.setAttribute('aria-current',String(active));}
                renderPanel(true);
            },
            hover(id){if(hovered===id)return;hovered=id;heat();},
            mode(value) {
                root.dataset.mode=value;
                map.show(value==='map');labels.hidden=value==='map'||value==='street';overlays.walk.mode(value);
                compass.hidden=value!=='street';overlays.tour.hidden=value!=='tour';
                dock.mode(value);dock.reduced(!!inst.reducedMotion?.());quiet.mode(value);
                places.reset();
                if(value==='street')heading=null;
                if(value==='map'){if(ready)arrival.dismiss();openRail(false);}
            },
            reduced(on){dock.reduced(on);},
            tour(id){overlays.tourAt(id);quiet.mode('tour');},
            // Street heading; only redrawn after a turn of 1.5° or a step of 1.5 m.
            // `ear` (world) is given while the visitor is on the boat or an island, beyond the reach of the plan.
            orient(x,z,fx,fz,ear) {
                map.see(x,z,fx,fz,ear);
                if(compass.hidden)return;
                const h=Math.atan2(fx,-fz)*180/Math.PI;
                if(heading&&Math.abs(wrap(h-heading[0]))<1.5&&Math.hypot(x-heading[1],z-heading[2])<1.5)return;
                const moved=!!heading;heading=[h,x,z];dial.style.setProperty('--h',h.toFixed(1));
                let ahead=null;
                for(const b of bearings){
                    const r=wrap((b.id?Math.atan2(b.x-x,z-b.z)*180/Math.PI:b.angle)-h);b.n.style.setProperty('--r',(r/90).toFixed(3));
                    if(b.id&&Math.abs(r)<14){const d=Math.hypot(b.x-x,b.z-z);if(!ahead||d<ahead.d)ahead={key:b.key,d};}
                }
                const text=ahead?L(ahead.key)+' · '+Math.round(ahead.d).toLocaleString()+' m':'';
                if(facing.textContent!==text)facing.textContent=text;
                // Entering a district names it once; the first fix after a mode change is where one already stands.
                if(ear)return;
                const inside=NS.districts.find(d=>Math.hypot(d[3]-x,d[4]-z)<d[5]+6);
                if(!inside)places.show(null);else if(moved||ready)places.show(placeAt(inside[0]));
            },
            arrivalShot(on){quiet.arrival(on);},
            step(name){arrival.step(name);},
            cut(){if(!inst.reducedMotion())fade.animate([{opacity:.92},{opacity:0}],{duration:420,easing:'ease-out'});},
            scope(view){overlays.scope(view);quiet.scoping(!!view);},
            // Taking off clears the view: the district card closes, so that the climb buttons have their corner.
            // `{kind:'boat'}` is the race boat; else the hover pack, which also marks its button in the dock.
            flight(state){if(state&&!root.classList.contains('sw-flying'))showInspector(false);overlays.flight(state);quiet.flying(!!state);dock.flying(!!state&&state.kind!=='boat');},
            // A named place outside the city: {id, name, line}, or null.
            place(value){places.show(value);},
            progress(loaded,expected){arrival.progress(loaded,expected);},
            photo(on){photoOn=on;root.classList.toggle('sw-photo',on);overlays.photoBar.hidden=!on;dock.photo(on);if(on){openRail(false);places.hide();}},
            quality(value,actual){dock.quality(value,actual);},
            sound(enabled){dock.sound(enabled);},
            ready(clear=true){
                // The first time, the interface goes quiet while the arrival screen still covers it, so that it is not
                // seen fading out. A change of quality reports ready again and leaves the interface as it is.
                if(!ready){quiet.arrival(true);void root.offsetWidth;}
                ready=true;arrival.ready();dock.ready();dock.reduced(!!inst.reducedMotion?.());
                if(clear)overlays.message('',false);
            },
            error(key){
                const fatal=key==='sysworld.city.map_fallback';
                if(fatal&&!ready&&arrival.fail(L(key)))return;
                // A model that failed to load must not hold the visitor behind the arrival screen.
                arrival.dismiss();overlays.message(L(key),true);
            },
            project(city){
                if(labels.hidden||photoOn)return;
                pinSet.project(city,panels,bounds,focusDistrict,hovered);
            },
            dispose(){
                observer?.disconnect();root.removeEventListener('keydown',districtKeys);root.removeEventListener('pointerdown',outside,true);
                quiet.dispose();dock.dispose();overlays.dispose();places.dispose();arrival.dispose();shell.remove();labels.remove();
            },
        };
    };
})();
