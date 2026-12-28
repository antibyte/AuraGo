/* One installation-wide plant, one click-through desktop overlay. */
(function () {
    'use strict';
    let current = null;
    function mount(context) {
        current?.dispose();
        const {api,t,esc,confirm,readonly} = context, tr = key => t('desktop.leafy_'+key);
        const lifecycle = new AbortController(), signal = lifecycle.signal, motion = matchMedia('(prefers-reduced-motion: reduce)');
        const root = document.createElement('section'); root.className='vd-leafy'; root.setAttribute('aria-label','Leafy');
        root.innerHTML='<canvas class="vd-leafy-canvas" aria-hidden="true"></canvas><button class="vd-leafy-pot" type="button"></button><button class="vd-leafy-move" type="button"></button>';
        document.getElementById('vd-workspace').appendChild(root);
        let canvas=root.querySelector('canvas');
        const pot=root.querySelector('.vd-leafy-pot'),move=root.querySelector('.vd-leafy-move');
        const potOverlayFocusHandle=window.AuraDesktopOverlayFocus?.watch(pot,{visibilityRoot:root});
        const moveOverlayFocusHandle=window.AuraDesktopOverlayFocus?.watch(move,{visibilityRoot:root});
        const cursor=document.createElement('div');cursor.className='vd-leafy-scissors-cursor';cursor.hidden=true;cursor.setAttribute('aria-hidden','true');
        cursor.innerHTML='<svg viewBox="0 0 64 64" fill="none"><g stroke="#172a25" stroke-width="2.5" stroke-linejoin="round"><path d="M30 35 8 5c-2 13 4 24 18 34l12 14 6-7Z" fill="#e4eef0"/><path d="M26 35 49 5c2 13-4 24-18 34L19 53l-6-7Z" fill="#fff"/><ellipse cx="15" cy="51" rx="9" ry="10" fill="#76b677"/><ellipse cx="41" cy="51" rx="9" ry="10" fill="#76b677"/><circle cx="28" cy="32" r="4" fill="#e9bc69"/></g><g stroke="#244a36" stroke-width="2"><ellipse cx="15" cy="51" rx="4" ry="5"/><ellipse cx="41" cy="51" rx="4" ry="5"/></g></svg>';
        root.appendChild(cursor);
        let loupe=false;
        pot.setAttribute('aria-label',tr('care')); move.textContent='⠿'; move.title=tr('move'); move.setAttribute('aria-label',tr('move'));
        const panel=document.createElement('section'); panel.className='vd-leafy-panel'; panel.setAttribute('aria-label',tr('care')); panel.hidden=true; document.body.appendChild(panel);
        const pests=window.AuraLeafyPests.create(root,panel);
        const shell=document.createElement('button'); shell.type='button'; shell.className='vd-leafy-shell'; shell.title=tr('care'); shell.setAttribute('aria-label',tr('care')); shell.setAttribute('aria-expanded','false');
        shell.innerHTML='<img src="'+window.AuraLazyAssets.versionedURL('/img/leafy/icon.svg')+'" alt="">';
        (document.querySelector('.vd-taskbar-system')||document.body).prepend(shell);
        let snapshot=null, renderer=null, fallback=false, dead=false, busy=false, hidden=false, scissors=false, selection=null, anchor={x:.40,y:.91};
        let poll=0,breeze=0,frame=0,resize=0,undoTimer=0,fetching=false,pendingRefresh=false,drag=null,suppressPotClick=false;
        let pendingAction=null, message='', bounds={width:innerWidth,height:innerHeight}, renderKey='';
        let pointer=null,falling=null,suppressedTouch=null;
        try {const saved=JSON.parse(localStorage.getItem('aurago.leafy.anchor.v1')); if(Number.isFinite(saved?.x)&&Number.isFinite(saved?.y))anchor=saved;} catch (_) {}
        const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
        const plant=()=>snapshot?.plant;
        const visible=()=>!dead&&!document.hidden&&!hidden&&document.body.dataset.widgets!=='false';
        const animated=()=>visible()&&!fallback&&!motion.matches&&document.body.dataset.animations!=='false'&&!plant()?.dead&&!plant()?.vacation_at;
        const effectsEnabled=()=>visible()&&!motion.matches&&document.body.dataset.animations!=='false';
        const canCut=()=>scissors&&visible()&&!busy&&!pendingAction&&!readonly()&&plant()&&!plant().dead&&!plant().vacation_at;
        function syncCursor() {
            cursor.hidden=!pointer||!canCut()||document.elementFromPoint(pointer.x,pointer.y)!==canvas;
            if(!cursor.hidden)cursor.style.transform='translate('+(pointer.x-bounds.left-28)+'px,'+(pointer.y-bounds.top-24)+'px)';
        }
        function clearFall() {
            const effect=falling;falling=null;
            if(!effect)return;
            effect.getAnimations().forEach(animation=>animation.cancel());effect.remove();effect.width=effect.height=1;
        }
        function dropCutting(cut) {
            const {image}=cut;
            clearFall();
            if(!effectsEnabled()){image.width=image.height=1;return;}
            falling=image;image.className='vd-leafy-cutting-fall';image.setAttribute('aria-hidden','true');root.appendChild(image);
            Object.assign(image.style,{left:cut.left+'px',top:cut.top+'px',width:cut.width+'px',height:cut.height+'px'});
            const distance=bounds.height-cut.top+Math.hypot(cut.width,cut.height);
            const animation=image.animate([
                {transform:'translate(0,0) rotate(0deg)'},
                {transform:'translate(40px,'+distance+'px) rotate(14deg)'}
            ],{duration:1500,easing:'cubic-bezier(.45,0,.85,.55)',fill:'forwards'});
            animation.onfinish=()=>{if(falling===image)clearFall();};
        }
        function listen(target,type,handler,options={}) {target.addEventListener(type,handler,{...options,signal});}
        function stopMotion() {clearTimeout(breeze);cancelAnimationFrame(frame);breeze=frame=0;}
        function scheduleBreeze() {
            stopMotion();
            if(!animated()||!renderer)return;
            breeze=setTimeout(()=>{
                let start=0,last=0;
                const tick=now=>{
                    if(!animated()||!renderer)return;
                    if(!start)start=now;
                    if(now-last>=34){renderer.render(Math.sin((now-start)/850)*Math.sin(Math.PI*(now-start)/3000));last=now;}
                    if(now-start<3000)frame=requestAnimationFrame(tick);
                    else {renderer.render();scheduleBreeze();}
                };
                frame=requestAnimationFrame(tick);
            },22000);
        }
        function openPanel(open=true) {
            panel.hidden=!open; shell.setAttribute('aria-expanded',String(open));
            if(open){drawPanel();positionPanel();panel.querySelector('button')?.focus();}
            else {setScissors(false);shell.focus();}
        }
        const toolIcons={
            loupe:'<circle cx="10" cy="10" r="7" fill="#97d7c6" fill-opacity=".26"/><path d="m15 15 6 6M6.5 10q0-3.5 3.5-3.5"/>',
            spray:'<path d="M12 8V4h5v4m-7 3 2-3h5l2 3v10h-9zM10 12h9M4 3l2 1m-4 3h4m-2 4 2-1"/>'
        };
        function button(action,label,disabled=false,extra='') {
            const icon=toolIcons[action]?'<svg aria-hidden="true" viewBox="0 0 24 24">'+toolIcons[action]+'</svg>':'';
            return '<button type="button" data-action="'+action+'" '+(disabled?'disabled ':'')+extra+'>'+icon+esc(tr(label))+'</button>';
        }
        function drawPanel() {
            if(dead)return;
            const focused=panel.contains(document.activeElement)?document.activeElement:null;
            const focusAction=focused?.dataset.action,focusBranch=focused?.hasAttribute('data-branch');
            const p=plant(),blocked=busy||readonly()||!!pendingAction;
            const careBlocked=blocked||!p||p.dead||!!p.vacation_at;
            root.classList.toggle('vd-leafy-cutting-blocked',scissors&&careBlocked);syncCursor();
            let stateKey=!p?'unplanted':p.dead?'dead':p.vacation_at?'vacation':p.moisture<20||p.vitality<35?'wilting':p.age_hours<168?'growing':'thriving';
            const infested=snapshot?.pests?.count>0;
            if(infested&&!p?.vacation_at)stateKey='infested';
            shell.dataset.needsCare=String(!!p&&!p.dead&&!p.vacation_at&&(infested||p.moisture<30||p.nutrients<15));
            const hint=p?.vacation_at?'vacation_hint':infested?'pest_hint':'time_hint';
            panel.innerHTML='<header><img src="'+window.AuraLazyAssets.versionedURL('/img/leafy/icon.svg')+'" alt=""><div><strong>Leafy</strong><span>'+esc(tr(stateKey))+'</span></div>'+button('close','close',false,'aria-label="'+esc(tr('close'))+'"')+'</header>'+
                (p?'<div class="vd-leafy-meters">'+[['moisture','water_level'],['nutrients','nutrients'],['vitality','vitality']].map(([key,label])=>'<label><span>'+esc(tr(label))+'</span><meter min="0" max="100" low="20" high="70" optimum="100" value="'+p[key]+'" data-meter="'+key+'">'+Math.round(p[key])+'%</meter><output>'+Math.round(p[key])+'%</output></label>').join('')+'</div><p class="vd-leafy-age">'+esc(tr('age').replace('{hours}',Math.floor(p.age_hours)))+'</p>':'<p>'+esc(tr('intro'))+'</p>')+
                '<div class="vd-leafy-tools">'+(p&&!p.dead?
                    button('water','water',careBlocked)+button('fertilize','fertilize',careBlocked)+
                    button('loupe','loupe',hidden||!renderer?.layout?.leaves.length,'aria-pressed="'+loupe+'"')+
                    button('spray','spray',careBlocked||!infested)+
                    button('scissors','scissors',careBlocked,'aria-pressed="'+scissors+'"')+
                    button('vacation',p.vacation_at?'resume':'pause',blocked):button('replant',p?'replant':'plant',blocked))+'</div>'+
                (scissors&&p?'<div class="vd-leafy-pruning"><p>'+esc(tr('cut_hint'))+'</p><label>'+esc(tr('branch'))+'<select data-branch '+(careBlocked?'disabled ':'')+'aria-label="'+esc(tr('branch'))+'"><option value="">'+esc(tr('choose'))+'</option>'+p.branches.filter(b=>b.nodes.length>1).map(b=>'<option value="'+b.id+'" '+(b.id===selection?.branch?'selected':'')+'>'+esc(tr('branch'))+' '+(b.id+1)+'</option>').join('')+'</select></label>'+button('cut','cut',!selection||careBlocked)+button('trim','trim',careBlocked)+'</div>':'')+
                (p?.undo?button('undo_prune','undo',blocked):'')+
                '<footer>'+button('hide',hidden?'show':'hide')+(p&&!p.dead?button('replant','replant',blocked):'')+'</footer>'+
                '<p class="vd-leafy-status" role="status" aria-live="polite">'+esc(loupe?tr('loupe_hint'):message||tr(hint))+'</p>'+
                (pendingAction?button('retry','retry',busy):'')+
                (fallback?'<small>'+esc(tr('fallback'))+'</small>':'');
            positionPanel();
            if(focusAction)panel.querySelector('[data-action="'+focusAction+'"]')?.focus({preventScroll:true});
            else if(focusBranch)panel.querySelector('[data-branch]')?.focus({preventScroll:true});
        }
        function positionPanel() {
            const w=Math.min(310,innerWidth-24),height=panel.offsetHeight||330;
            panel.style.width=w+'px';
            if(loupe){
                panel.style.left=Math.max(12,innerWidth-w-18)+'px';
                panel.style.top=Math.max(12,bounds.top+8)+'px';return;
            }
            panel.style.left=clamp(bounds.left+bounds.width*anchor.x+90,12,innerWidth-w-12)+'px';
            panel.style.top=clamp(bounds.top+bounds.height*anchor.y-height,Math.max(12,bounds.top+8),Math.max(12,innerHeight-height-75))+'px';
        }
        function setScissors(value) {
            if(loupe)setLoupe(false);
            scissors=!!value&&visible()&&!readonly()&&!!plant()&&!plant().dead&&!plant().vacation_at; selection=null;
            root.classList.toggle('vd-leafy-cutting',scissors);
            renderer?.select(null); drawPanel();
        }
        function setLoupe(value) {
            if(value&&scissors)setScissors(false);
            loupe=!!value&&visible()&&!!renderer?.layout?.leaves.length;
            root.classList.toggle('vd-leafy-inspecting',loupe);
            panel.classList.toggle('vd-leafy-inspecting',loupe);
            drawPanel();updatePests();
        }
        function updatePests(){
            if(visible()&&renderer?.layout&&!drag){
                pests.update(renderer,snapshot?.pests,effectsEnabled()&&!plant()?.vacation_at,loupe);
            }else pests.suspend();
        }
        function inspectPointer(event){
            if(!event.isPrimary)return;
            pests.point(event.clientX-bounds.left,event.clientY-bounds.top);
        }
        function size() {
            const workspace=document.getElementById('vd-workspace')?.getBoundingClientRect();
            const top=Math.max(0,workspace?.top||0),wsBottom=workspace?.bottom||innerHeight;
            // The pot may stand over the dock, so the canvas reaches the viewport bottom.
            // A desktop that ends above the viewport keeps its own lower edge.
            const bottom=wsBottom>=innerHeight-56?innerHeight:wsBottom;
            if(bounds.width!==innerWidth||bounds.height!==Math.max(220,bottom-top))clearFall();
            bounds={left:0,top,width:innerWidth,height:Math.max(220,bottom-top)};
            root.style.top=top+'px'; root.style.height=bounds.height+'px';
            anchor.x=clamp(anchor.x,Math.min(.45,90/bounds.width),Math.max(.55,1-90/bounds.width));
            // anchor.y=1 seats the pot on the bottom edge, so the plant reaches the dock.
            anchor.y=clamp(anchor.y,Math.min(.6,190/bounds.height),1);
            const scale=Math.min(1.1,Math.max(.62,bounds.height/950));
            Object.assign(pot.style,{left:(bounds.width*anchor.x-85*scale)+'px',top:(bounds.height*anchor.y-172*scale)+'px',width:170*scale+'px',height:170*scale+'px'});
            // The grip rests under the pot; the lowest seat keeps it inside the canvas.
            Object.assign(move.style,{left:(bounds.width*anchor.x-17)+'px',top:Math.min(bounds.height*anchor.y+1,bounds.height-(move.offsetHeight||28))+'px'});
            positionPanel();
        }
        function draw() {
            if(dead)return;
            size();
            root.hidden=hidden||document.body.dataset.widgets==='false';
            shell.hidden=document.body.dataset.widgets==='false';
            if(shell.hidden)panel.hidden=true;
            if(!effectsEnabled())clearFall();
            if(scissors&&(!visible()||!plant()||plant().dead||plant().vacation_at||readonly()))setScissors(false);
            if(!visible()||!renderer){if(loupe)setLoupe(false);stopMotion();pests.suspend();return;}
            if(drag)return;
            const p=plant()||{seed:731,age_hours:0,moisture:0,nutrients:0,vitality:100,branches:[]};
            const bodyData=document.body.dataset,light=bodyData.scheme?bodyData.scheme==='light':bodyData.theme==='fruity'&&bodyData.fruityMode!=='dark';
            const key=JSON.stringify([p,bounds.width,bounds.height,anchor,light,devicePixelRatio]);
            if(key!==renderKey){renderer.update(p,bounds.width,bounds.height,anchor,light);renderKey=key;if(selection)renderer.select(selection);}
            if(loupe&&(p.dead||!renderer.layout.leaves.length))setLoupe(false);
            else updatePests();
            scheduleBreeze();
        }
        async function createRenderer(forceFallback=false) {
            if(dead)return;
            clearFall();pests.suspend();pointer=null;cursor.hidden=true;
            if(renderer){const old=renderer;renderer=null;old.dispose();}
            canvas.remove();canvas=document.createElement('canvas');canvas.className='vd-leafy-canvas';canvas.setAttribute('aria-hidden','true');root.prepend(canvas);
            fallback=forceFallback;
            if(!fallback){
                try {
                    if(!window.THREE)await window.AuraLazyAssets.loadScript('/js/vendor/three.min.js');
                    await window.AuraLazyAssets.loadScript('/js/desktop/leafy/renderer.js');
                    await window.AuraLeafyRenderer.prepare();
                    if(dead)return;
                    renderer=window.AuraLeafyRenderer.create(canvas);
                } catch (_) {fallback=true;canvas.remove();canvas=document.createElement('canvas');canvas.className='vd-leafy-canvas';canvas.setAttribute('aria-hidden','true');root.prepend(canvas);}
            }
            if(dead)return;
            if(fallback)renderer=window.AuraLeafyFallback.create(canvas);
            listen(canvas,'webglcontextlost',event=>{event.preventDefault();if(!dead&&!fallback)createRenderer(true);},{once:true});
            listen(canvas,'pointermove',event=>{
                if(loupe){inspectPointer(event);return;}
                pointer=event.pointerType==='touch'?null:{x:event.clientX,y:event.clientY};syncCursor();
                if(!canCut()||!renderer?.layout)return;
                const next=window.AuraLeafyGeometry.pick(renderer.layout,event.clientX-bounds.left,bounds.height-(event.clientY-bounds.top));
                if(!next||(next.branch===selection?.branch&&next.node===selection?.node))return;
                selection=next;renderer.select(selection);drawPanel();
            });
            listen(canvas,'pointerleave',()=>{pointer=null;cursor.hidden=true;});
            listen(canvas,'pointercancel',()=>{pointer=null;cursor.hidden=true;});
            listen(canvas,'pointerdown',event=>{
                if(loupe){
                    event.preventDefault();event.stopPropagation();
                    if(event.button===0)inspectPointer(event);
                    return;
                }
                if(!scissors)return;
                event.preventDefault();event.stopPropagation();
                if(event.button!==0||!event.isPrimary||!canCut()||!renderer?.layout)return;
                const hit=window.AuraLeafyGeometry.pick(renderer.layout,event.clientX-bounds.left,bounds.height-(event.clientY-bounds.top));
                // Never cut a stale hover selection when the actual click misses.
                if(!hit)return;
                selection=hit;renderer.select(selection);action('prune',hit);
            });
            renderKey='';draw();drawPanel();
        }
        function accept(data) {
            if(dead||!data)return;
            if(snapshot?.plant&&data.plant&&data.plant.revision<snapshot.plant.revision)return;
            snapshot=data;draw();drawPanel();clearTimeout(poll);clearTimeout(undoTimer);
            const delay=clamp(Date.parse(data.next_update_at||data.next_update)-Date.parse(data.server_time),1000,3600000);
            if(!document.hidden)poll=setTimeout(refresh,Number.isFinite(delay)?delay:60000);
            if(plant()?.undo)undoTimer=setTimeout(refresh,Math.max(100,Date.parse(plant().undo.until)-Date.parse(data.server_time)+100));
        }
        async function refresh() {
            if(dead||document.hidden)return;
            if(fetching||busy){pendingRefresh=true;return;}
            fetching=true;
            try {
                const data=await api('/api/desktop/plant',{signal});
                // Preserve the pre-cut geometry until the pending write captures its cutting.
                if(busy){pendingRefresh=true;return;}
                accept(data);
            }
            catch(err){if(!dead&&err.name!=='AbortError'){message=tr('error');drawPanel();clearTimeout(poll);poll=setTimeout(refresh,30000);}}
            finally {fetching=false;if(pendingRefresh&&!dead){pendingRefresh=false;queueMicrotask(refresh);}}
        }
        async function action(type,fields={}) {
            if(dead||busy||readonly())return;
            if(type!=='retry'){
                if(pendingAction)return;
                pendingAction={action:type,action_id:(crypto.randomUUID?.()||Date.now().toString(36)+'_'+Math.random().toString(36).slice(2)),revision:plant()?.revision||0,...fields};
            }
            if(!pendingAction)return;
            busy=true;message='';drawPanel();
            try{
                const data=await api('/api/desktop/plant/actions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pendingAction),signal});
                if(dead)return;
                const completed=pendingAction.action;pendingAction=null;
                let cutImage=null;
                if((completed==='prune'||completed==='trim')&&data.plant&&effectsEnabled()){
                    // A cosmetic failure must not turn a committed cut into a retry.
                    try{cutImage=renderer?.cutout(data.plant);}catch(_){}
                }
                if(completed==='prune'||completed==='trim'){selection=null;renderer?.select(null);}
                if(completed==='undo_prune'||completed==='replant')clearFall();
                if((completed==='water'||completed==='fertilize')&&animated()){
                    const effect=document.createElement('div');effect.className='vd-leafy-care-fx '+completed;
                    effect.style.left=(bounds.width*anchor.x)+'px';effect.style.top=(bounds.height*anchor.y-160*Math.min(1.1,Math.max(.62,bounds.height/950)))+'px';
                    effect.innerHTML='<i></i><i></i><i></i>';root.appendChild(effect);
                    effect.addEventListener('animationend',()=>effect.remove(),{once:true,signal});
                }
                if(completed==='spray'&&effectsEnabled()){
                    try{pests.sprayCan();}catch(_){}
                }
                message=tr(completed==='water'?'watered':completed==='fertilize'?'fed':completed==='spray'?'sprayed':'saved');
                accept(data);
                if(cutImage)try{dropCutting(cutImage);}catch(_){clearFall();}
            }catch(err){
                if(!dead&&err.name!=='AbortError'){
                    if(err.body?.snapshot){pendingAction=null;message=tr('conflict');accept(err.body.snapshot);}
                    else if(err.body?.error==='desktop_read_only'){pendingAction=null;message=tr('invalid');}
                    else if(err.body?.error==='invalid_plant_action'){pendingAction=null;message=tr('invalid');pendingRefresh=true;}
                    else message=tr('error');
                }
            }finally{busy=false;drawPanel();if(pendingRefresh&&!dead){pendingRefresh=false;refresh();}}
        }
        listen(shell,'click',()=>openPanel(panel.hidden));
        listen(document,'click',event=>{
            if(!suppressedTouch||event.pointerType!=='touch'||event.pointerId!==suppressedTouch.id||Date.now()>suppressedTouch.until)return;
            suppressedTouch=null;event.preventDefault();event.stopImmediatePropagation();
        },{capture:true});
        listen(pot,'click',event=>{const handled=suppressPotClick&&(event.detail>0||event.pointerType==='touch');suppressPotClick=false;if(!handled)openPanel(panel.hidden);});
        listen(panel,'click',async event=>{
            const a=event.target.closest('button[data-action]')?.dataset.action;if(!a)return;
            if(a==='close')return openPanel(false);
            if(a==='hide'){hidden=!hidden;setScissors(false);draw();drawPanel();return;}
            if(a==='scissors'){setScissors(!scissors);return;}
            if(a==='loupe'){setLoupe(!loupe);return;}
            if(a==='spray'&&loupe)setLoupe(false);
            if(a==='replant'&&plant()&&!await confirm(tr('replant'),tr('replant_confirm')))return;
            if(a==='trim'&&!await confirm(tr('trim'),tr('trim_confirm')))return;
            if(dead)return;
            if(a==='vacation')return action(a,{paused:!plant()?.vacation_at});
            if(a==='cut'){if(selection&&canCut())return action('prune',selection);return;}
            action(a);
        });
        listen(panel,'change',event=>{
            if(!event.target.matches('[data-branch]'))return;
            const b=plant()?.branches.find(b=>String(b.id)===event.target.value);
            selection=b?{branch:b.id,node:Math.max(1,Math.floor(b.nodes.length*.65))}:null;
            renderer?.select(selection);drawPanel();panel.querySelector('[data-branch]')?.focus();
        });
        listen(document,'keydown',event=>{
            if(loupe&&event.key==='Escape'){event.preventDefault();setLoupe(false);return;}
            if(loupe&&panel.contains(event.target)){
                const delta={ArrowLeft:[-9,0],ArrowRight:[9,0],ArrowUp:[0,-9],ArrowDown:[0,9]}[event.key];
                if(delta){event.preventDefault();event.stopPropagation();pests.nudge(...delta);return;}
            }
            if(event.key==='Escape'&&(!panel.hidden||scissors)){setScissors(false);openPanel(false);}
        });
        const endDrag=event=>{
            if(!drag||(event?.pointerId!==undefined&&event.pointerId!==drag.id))return;
            const completed=drag;drag=null;
            if(completed.element.hasPointerCapture(completed.id))completed.element.releasePointerCapture(completed.id);
            const tapped=completed.element===pot&&!completed.moved&&event?.type==='pointerup'&&event.pointerType==='touch';
            suppressPotClick=completed.element===pot&&(completed.moved||tapped);
            root.classList.remove('vd-leafy-dragging');canvas.style.transform='';pests.move('');draw();
            potOverlayFocusHandle?.refresh();moveOverlayFocusHandle?.refresh();
            if(completed.moved)try{localStorage.setItem('aurago.leafy.anchor.v1',JSON.stringify(anchor));}catch(_){}
            // Touch capture may suppress the compatibility click. Activate
            // taps here and ignore that click if the browser also emits it.
            if(tapped){
                // The new panel can lie under the finger when the compatibility click arrives.
                suppressedTouch={id:completed.id,until:Date.now()+600};
                openPanel(panel.hidden);
            }
        };
        for(const handle of [pot,move]){
            listen(handle,'pointerdown',event=>{
                if(event.button!==0||drag)return;
                // Preserve the pot's native tap/click; stop desktop selection
                // without cancelling touch activation. CSS disables panning.
                if(handle===move)event.preventDefault();event.stopPropagation();suppressPotClick=false;
                if(scissors||loupe)setScissors(false);handle.setPointerCapture(event.pointerId);
                pests.suspend();
                drag={id:event.pointerId,element:handle,x:event.clientX,y:event.clientY,anchor:{...anchor},moved:false};stopMotion();clearFall();
            });
            listen(handle,'pointermove',event=>{
                if(!drag||event.pointerId!==drag.id)return;
                const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
                if(!drag.moved&&Math.hypot(dx,dy)<5)return;
                drag.moved=true;root.classList.add('vd-leafy-dragging');
                anchor={x:drag.anchor.x+dx/bounds.width,y:drag.anchor.y+dy/bounds.height};
                size();
                canvas.style.transform='translate('+((anchor.x-drag.anchor.x)*bounds.width)+'px,'+((anchor.y-drag.anchor.y)*bounds.height)+'px)';
                pests.move(canvas.style.transform);
            });
            for(const type of ['pointerup','pointercancel','lostpointercapture'])listen(handle,type,endDrag);
        }
        listen(window,'blur',endDrag);
        listen(window,'blur',()=>{pointer=null;cursor.hidden=true;if(scissors||loupe)setScissors(false);});
        listen(move,'keydown',event=>{
            const delta={ArrowLeft:[-.02,0],ArrowRight:[.02,0],ArrowUp:[0,-.02],ArrowDown:[0,.02]}[event.key];
            if(delta){event.preventDefault();event.stopPropagation();anchor.x+=delta[0];anchor.y+=delta[1];draw();try{localStorage.setItem('aurago.leafy.anchor.v1',JSON.stringify(anchor));}catch(_){}}
        });
        listen(window,'resize',()=>{clearTimeout(resize);resize=setTimeout(draw,120);});
        listen(document,'visibilitychange',()=>{clearTimeout(poll);stopMotion();if(document.hidden){clearFall();pests.suspend();setScissors(false);}else{draw();refresh();}});
        listen(document,'aurago:plant-change',refresh);listen(window,'online',refresh);
        listen(motion,'change',()=>{renderKey='';draw();});
        const observer=new MutationObserver(()=>{draw();drawPanel();});
        observer.observe(document.body,{attributes:true,attributeFilter:['data-theme','data-fruity-mode','data-scheme','data-animations','data-widgets','data-density']});
        current={
            dispose(){
                if(dead)return;dead=true;endDrag();lifecycle.abort();observer.disconnect();stopMotion();clearFall();
                potOverlayFocusHandle?.dispose();moveOverlayFocusHandle?.dispose();
                clearTimeout(poll);clearTimeout(resize);clearTimeout(undoTimer);renderer?.dispose();renderer=null;
                pests.dispose();root.remove();panel.remove();shell.remove();if(current===this)current=null;
            },
            // Read-only diagnostics also make lifecycle and GPU-budget checks reproducible.
            metrics:()=>({renderer:fallback?'canvas2d':'webgl',...renderer?.metrics(),...pests.metrics(),revision:plant()?.revision||0,age:plant()?.age_hours||0,active:visible(),scheduledFrames:!!frame}),
            get layout(){return renderer?.layout;}
        };
        drawPanel();size();createRenderer();refresh();
        return current;
    }
    window.AuraLeafy={mount,get active(){return current;}};
})();
