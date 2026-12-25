(function(){
    'use strict';
    const NS=window.SysWorld=window.SysWorld||{};
    NS.createWorldControls=function(inst){
        const root=inst.root,L=key=>inst.L('sysworld.world.'+key),abort=new AbortController();
        const text=(key,fallback)=>{const value=inst.L(key);return value&&value!==key?value:fallback;};
        const ISLES=[['light','Lighthouse island'],['palms','Palm island'],['bank','Sandbank'],['ruin','Ruin island']];
        // Prompts of things that bring no words of their own.
        const PROMPTS={hangup:'Hang up','sea-terminal':'Read the terminal',cabinet:'Play',booth:'Use the telephone'};
        let disposed=false,replay=null,playing=false,history=[],request=0,world=null,actionPending=null,inside=false,lastInteraction='',lastDiscoveries=-1;
        const timer=setInterval(()=>{if(playing&&inst.visible){range.value=Math.min(0,Number(range.value)+5);void loadReplay();}},2000);
        const el=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls||'';if(text!=null)n.textContent=text;return n;};
        const button=(label,fn)=>{const n=el('button','sw-btn',label);n.type='button';n.addEventListener('click',fn);return n;};
        const panel=el('details','sw-world sw-glass'),summary=el('summary','');
        summary.innerHTML=NS.hudKit.svg('compass');summary.append(el('span','sw-world-title',L('explore')));summary.title=L('explore');
        const openPanel=()=>{panel.open=true;if(document.pointerLockElement===inst.city?.canvas)document.exitPointerLock();};
        const closePanel=()=>{panel.open=false;inst.city?.canvas.focus({preventScroll:true});};
        const close=button('',e=>{e.preventDefault();closePanel();});close.className='sw-world-close sw-btn';close.innerHTML=NS.hudKit.svg('close');close.dataset.worldClose='';close.setAttribute('aria-label',inst.L('desktop.close'));close.title=inst.L('desktop.close');
        const motionStatus=el('span','sw-motion-status');motionStatus.hidden=true;
        summary.append(motionStatus,close);panel.append(summary);root.append(panel);
        panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closePanel();}});
        const content=el('div','sw-world-body');panel.append(content);
        const notice=el('p','sw-world-notice');notice.setAttribute('role','status');content.append(notice);
        const select=(key,values,prefix='')=>{const label=el('label','sw-world-field',L(key)),input=el('select','sw-quality');input.setAttribute('aria-label',L(key));for(const value of values)input.add(new Option(L(prefix+value),value));label.append(input);content.append(label);return input;};
        const sky=createSky(),time=sky.time,weather=sky.weather;time.value='local';weather.value='clear';
        try{const saved=JSON.parse(localStorage.getItem('aurago.desktop.sysworld.environment')||'{}');if(['local','day','evening','night'].includes(saved.time))time.value=saved.time;if(['clear','rain','fog'].includes(saved.weather))weather.value=saved.weather;}catch(_){}
        const environment=()=>{const value={time:time.value,weather:weather.value};sky.paint();inst.city?.setEnvironment(value);inst.sound?.setEnvironment(inside,weather.value);try{localStorage.setItem('aurago.desktop.sysworld.environment',JSON.stringify(value));}catch(_){} };
        sky.paint();
        const motion=select('motion',['auto','on','off'],'motion_');motion.dataset.worldMotion='';motion.addEventListener('change',()=>inst.setMotion(motion.value));
        content.append(el('p','sw-muted',L('motion_hint')));
        // Sound mix: the channels sit under the master slider in the dock's sound popover.
        const channel=key=>{try{const v=JSON.parse(localStorage.getItem('aurago.desktop.sysworld.channels')||'{}')[key];return Number.isFinite(v)?Math.max(0,Math.min(1,v)):1;}catch(_){return 1;}};
        const mixer=el('div','sw-mixer');mixer.setAttribute('role','group');mixer.setAttribute('aria-label',L('audio'));
        for(const key of['music','ambience','effects','voice']){
            const label=el('label','sw-slider'),input=el('input'),shown=el('output');input.type='range';input.min=0;input.max=100;input.dataset.channel=key;
            input.value=String(Math.round(channel(key)*100));input.setAttribute('aria-label',L(key));shown.textContent=input.value+'%';
            input.addEventListener('input',()=>{shown.textContent=input.value+'%';inst.sound?.setChannel(key,Number(input.value)/100);});
            label.append(el('span','',L(key)),input,shown);mixer.append(label);
        }
        inst.hud.slot('sound').append(mixer);
        const destinations=el('div','sw-world-destinations');content.append(el('h3','',L('stations')),destinations);
        for(const[id,key]of NS.districts){const row=el('div','sw-world-destination');const stop=button(inst.L(key),()=>{inst.city?.visit(id);panel.open=false;});stop.dataset.worldStation=id;row.append(stop);if(['agent','memory','missions'].includes(id)){const room=button(L('interior'),()=>{inst.city?.enter(id);panel.open=false;});room.dataset.worldRoom=id;row.append(room);}if(id==='agent'){const deck=button(L('skydeck'),()=>{inst.city?.visit('skydeck');panel.open=false;inst.city?.canvas.focus({preventScroll:true});});deck.dataset.worldSky='';row.append(deck);}destinations.append(row);}
        destinations.append(button(L('interact_drone'),()=>{inst.city?.visit('drone');panel.open=false;}));
        const discoveries=el('p','sw-muted');content.append(discoveries);
        // With reduced motion there is no ride: the visitor picks where the boat takes them.
        const isles=el('div','sw-world-section'),isleRow=el('div','sw-world-verbs');isles.hidden=true;
        isles.append(el('strong','',text('sysworld.hook.choose','Where to by boat?')),isleRow);
        for(const [id,name] of [...ISLES,['harbour','Back to the quay']])isleRow.append(button(text('sysworld.hook.isle_'+id,name),()=>{panel.open=false;inst.city?.goTo(id);}));
        content.append(isles);
        const places=el('details','sw-city-life'),placeButtons=el('div','sw-world-destinations');places.append(el('summary','',L('city_life')),placeButtons);content.append(places);
        for(const id of ['repair-bay','parcel-sorter','relay-mast','kinetic-fountain','glass-garden','meeting-charge']){
            const n=button(L('place_'+id),()=>{inst.city?.visit(id);panel.open=false;inst.city?.canvas.focus({preventScroll:true});});n.dataset.worldPlace=id;placeButtons.append(n);
        }
        const social=el('section','sw-society');social.hidden=true;content.append(social);
        social.setAttribute('aria-label',L('city_life'));
        // Time of day as an arc with a sun that can be dragged; the radio group below is the accessible control.
        function createSky(){
            const slot=inst.hud.slot('sky'),SVG='http://www.w3.org/2000/svg';
            const STOPS={day:[100,20],evening:[172,70],night:[190,108]};
            const arc=document.createElementNS(SVG,'svg');arc.setAttribute('class','sw-arc');arc.setAttribute('viewBox','0 0 220 120');arc.setAttribute('aria-hidden','true');
            arc.innerHTML='<path class="sw-arc-path" d="M14 100C24 46 62 20 100 20S172 44 192 108"/><path class="sw-arc-horizon" d="M6 92H214"/>'
                +'<circle class="sw-arc-stop" data-stop="day" cx="100" cy="20" r="3"/><circle class="sw-arc-stop" data-stop="evening" cx="172" cy="70" r="3"/><circle class="sw-arc-stop" data-stop="night" cx="190" cy="108" r="3"/>'
                +'<g class="sw-arc-body"><circle class="sw-arc-halo" r="15"/><circle class="sw-arc-sun" r="8"/><path class="sw-arc-moon" d="M3-7.5A8.500 8.500 0 1 0 7.500 4A7 7 0 0 1 3-7.500z"/></g>';
            const group=(name,legend,values,label)=>{
                const set=el('fieldset','sw-segments');set.append(el('legend','',legend));const inputs={};
                for(const value of values){
                    const item=el('label'),input=el('input');input.type='radio';input.name='sw-'+name+'-'+inst.windowId;input.value=value;
                    input.dataset[name==='time'?'worldTime':'worldWeather']=value;inputs[value]=input;item.append(input,el('span','',label(value)));set.append(item);
                }
                return{set,inputs,get value(){return values.find(v=>inputs[v].checked)||values[0];},set value(v){if(inputs[v])inputs[v].checked=true;}};
            };
            const times=group('time',L('time'),['local','day','evening','night'],v=>v==='local'?inst.L('sysworld.city.auto'):L(v));
            const skies=group('weather',L('weather'),['clear','rain','fog'],L);
            slot.append(arc,times.set,skies.set);
            const sunAt=()=>{
                let value=times.value;
                if(value==='local'){const h=new Date().getHours();value=h>=9&&h<17?'day':h>=6&&h<21?'evening':'night';}
                const[x,y]=STOPS[value];arc.querySelector('.sw-arc-body').style.transform='translate('+x+'px,'+y+'px)';arc.dataset.time=value;arc.dataset.auto=String(times.value==='local');
            };
            const pick=e=>{
                const r=arc.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*220,y=(e.clientY-r.top)/r.height*120;
                const next=Object.keys(STOPS).reduce((a,b)=>Math.hypot(STOPS[a][0]-x,STOPS[a][1]-y)<=Math.hypot(STOPS[b][0]-x,STOPS[b][1]-y)?a:b);
                if(times.value!==next){times.value=next;sunAt();environment();}
            };
            arc.addEventListener('pointerdown',e=>{e.preventDefault();arc.setPointerCapture(e.pointerId);pick(e);});
            arc.addEventListener('pointermove',e=>{if(arc.hasPointerCapture(e.pointerId))pick(e);});
            times.set.addEventListener('change',()=>{sunAt();environment();});skies.set.addEventListener('change',()=>environment());
            return{time:times,weather:skies,paint:sunAt};
        }
        function showSociety(value){
            if(value?.refresh){const status=social.querySelector('[role="status"]');if(status){status.textContent=L('state_'+value.state);status.dataset.state=value.state;}return;}
            const destination=social.dataset.id===value?.id?social.querySelector('select')?.value:null;
            const focusScene=document.activeElement===inst.city?.canvas||document.activeElement?.classList.contains('sw-interaction');
            social.hidden=!value;social.replaceChildren();if(!value)return;openPanel();
            social.dataset.id=value.id;
            queueMicrotask(()=>{if(!disposed&&!social.hidden&&panel.open){social.scrollIntoView({block:'nearest'});if(focusScene)social.querySelector('h3')?.focus({preventScroll:true});}});
            const heading=el('h3','',L(value.role==='installation'?'place_'+value.id:'role_'+value.role));heading.tabIndex=-1;social.append(el('span','sw-eyebrow',L('city_life')),heading);
            const status=el('p','sw-society-state',L(value.role==='installation'?'demonstration':'state_'+value.state));status.dataset.state=value.state;status.setAttribute('role','status');social.append(status);
            if(value.role==='installation'){if(inst.reducedMotion?.())social.append(el('p','sw-muted',L('motion_paused')));return;}
            const verbs=el('div','sw-world-verbs');social.append(verbs);
            const act=(verb,destination)=>{inst.city?.socialAction(verb,destination);social.querySelector('[data-world-social="'+verb+'"]')?.focus({preventScroll:true});};
            const greet=button(L('greet'),()=>act('greet')),cancel=button(L('cancel_guide'),()=>act('cancel'));greet.dataset.worldSocial='greet';cancel.dataset.worldSocial='cancel';verbs.append(greet,cancel);
            if(inst.reducedMotion?.())social.append(el('p','sw-muted',L('motion_paused')));
            else if(value.role!=='patrol'){
                const label=el('label','sw-world-field',L('guide')),dest=el('select','sw-quality');dest.setAttribute('aria-label',L('guide'));
                for(const[id,key]of NS.districts)dest.add(new Option(inst.L(key),id));if(destination)dest.value=destination;label.append(dest);social.append(label,button(L('guide_start'),()=>{act('guide',dest.value);closePanel();}));
            }
        }
        const actions=el('details','sw-world-section');actions.append(el('summary','',L('terminal')));
        const target=el('select','sw-world-target');target.setAttribute('aria-label',L('target'));const verbs=el('div','sw-world-verbs');actions.append(target,verbs);content.append(actions);
        function showActions(){
            const entity=world?.entities?.find(e=>e.id===target.value);verbs.replaceChildren();
            if(!entity){verbs.append(el('p','sw-muted',L('no_actions')));return;}
            for(const verb of entity.actions||[]){const n=button(L(verb),()=>runAction(entity,verb));n.disabled=inst.replaying||!!actionPending||!!inst.ctx.readonly;verbs.append(n);}
            if(inst.replaying)verbs.append(el('p','sw-muted',L('replay_readonly')));
            if(entity.kind==='mission'&&inst.ctx.openApp)verbs.append(button(inst.L('desktop.context_open'),()=>inst.ctx.openApp('mission-control')));
            else if(['container','daemon'].includes(entity.kind)){const link=el('a','sw-btn',inst.L('desktop.context_open'));link.href=entity.kind==='container'?'/containers':'/skills';link.target='_blank';link.rel='noopener';verbs.append(link);}
        }
        target.addEventListener('change',showActions);
        async function runAction(entity,verb){
            if(inst.replaying||actionPending||inst.ctx.readonly)return;
            actionPending={entity:entity.id,verb,at:Date.now(),confirming:true};showActions();
            let confirmed=verb==='start';
            if(!confirmed){const text=L('confirm')+'\n'+entity.label+' · '+L(verb);confirmed=inst.ctx.confirmDialog?await inst.ctx.confirmDialog(L('terminal'),text):window.confirm(text);}
            if(!confirmed||disposed||inst.replaying){actionPending=null;showActions();return;}
            actionPending={entity:entity.id,verb,at:Date.now()};notice.textContent=L('pending');showActions();
            try{
                if(!inst.ctx.api)throw Error('Unavailable');
                const result=await inst.ctx.api('/api/desktop/system-world/actions',{method:'POST',signal:abort.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({entity:entity.id,action:verb,request_id:crypto.randomUUID(),confirmed})});
                if(disposed)return;if(!['accepted','completed'].includes(result.status))throw Error('Rejected');notice.textContent=L(result.status);if(result.status==='completed')actionPending=null;NS.data.refresh();showActions();
            }catch(_){if(!disposed){notice.textContent=L('failed');actionPending=null;showActions();}}
        }
        const timeline=el('details','sw-world-section');timeline.append(el('summary','',L('history')));content.append(timeline);
        const timeLabel=el('p','sw-muted',L('live')),range=el('input');range.type='range';range.min=-1440;range.max=0;range.value=0;range.step=1;range.setAttribute('aria-label',L('history'));
        const chart=el('canvas','sw-history-chart');chart.width=600;chart.height=100;chart.setAttribute('role','img');chart.setAttribute('aria-label',L('history_chart'));
        const playback=el('div','sw-world-verbs');
        const live=button(L('live'),()=>{request++;setReplay(null);}),play=button(L('play'),()=>{playing=!playing;if(!replay)range.value=-60;play.textContent=L(playing?'pause':'play');if(playing)void loadReplay();});
        const eventList=el('ol','sw-history-events');eventList.setAttribute('aria-label',inst.L('sysworld.city.events'));
        playback.append(live,play);timeline.append(chart,range,timeLabel,playback,eventList);
        const fetchJSON=async path=>{const response=await fetch('/api/desktop/system-world/'+path,{credentials:'same-origin',cache:'no-store',signal:abort.signal});if(!response.ok)throw Error('Unavailable');return response.json();};
        async function loadHistory(){try{history=await fetchJSON('history');if(!disposed){drawHistory();void loadEvents(replay?.at||Date.now());}}catch(_){if(!disposed)timeLabel.textContent=L('gap');}}
        let eventRequest=0;
        async function loadEvents(at){const token=++eventRequest;try{const events=await fetchJSON('events?since='+Math.floor(at-300000));if(disposed||token!==eventRequest)return;eventList.replaceChildren();for(const event of events.filter(e=>e.at<=at).slice(-12).reverse()){const e=event.entity,row=el('li');row.append(button(new Date(event.at).toLocaleTimeString()+' · '+(e.label||e.id)+' · '+e.state,()=>{range.value=Math.max(-1440,Math.floor((event.at-Date.now())/60000));void loadReplay();}));eventList.append(row);}}catch(_){if(!disposed&&token===eventRequest)eventList.replaceChildren();}}
        timeline.addEventListener('toggle',()=>{if(timeline.open)void loadHistory();});
        function drawHistory(){
            const ctx=chart.getContext('2d');ctx.clearRect(0,0,600,100);const since=Date.now()-86400000;
            for(const[key,color]of[['cpu','#62c8ba'],['ram','#d9ac6a']]){ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();let last=0;for(const p of history.filter(v=>v.key===key)){const x=(p.at-since)/86400000*600,y=98-Math.min(100,p.average)*.94;if(p.at-last>90000)ctx.moveTo(x,y);else ctx.lineTo(x,y);last=p.at;}ctx.stroke();}
        }
        function setReplay(snapshot){
            replay=snapshot;inst.replaying=!!snapshot;
            if(!snapshot){playing=false;range.value=0;timeLabel.textContent=L('live');play.textContent=L('play');inst.applyWorldSnapshot?.(null);}
            else{timeLabel.textContent=new Date(snapshot.at).toLocaleString();inst.applyWorldSnapshot?.(snapshot);}
            showActions();if(timeline.open)void loadEvents(snapshot?.at||Date.now());
        }
        async function loadReplay(){const sequence=++request;if(Number(range.value)===0){setReplay(null);return;}inst.replaying=true;showActions();const at=Date.now()+Number(range.value)*60000;try{const snap=await fetchJSON('snapshot?at='+Math.floor(at));if(disposed||sequence!==request)return;setReplay(snap);}catch(_){if(!disposed&&sequence===request){playing=false;replay={at,metrics:{},entities:[]};inst.applyWorldSnapshot?.(replay);timeLabel.textContent=L('gap');play.textContent=L('play');}}}
        range.addEventListener('change',()=>void loadReplay());
        // "Fly" and "Ride": jump to the drone pad or a tram platform, then use the same prompt a visitor would.
        let journey=null;
        function travel(kind){
            if(!inst.city||inst.reducedMotion?.())return;
            let station='agent';
            try{station=JSON.parse(localStorage.getItem('aurago.desktop.sysworld.discoveries')||'[]').find(id=>NS.districts.some(d=>d[0]===id))||station;}catch(_){}
            panel.open=false;inst.setMode('street');journey={kind:kind==='fly'?'drone':'tram',station,until:Date.now()+4000};
            inst.city.visit(kind==='fly'?'drone':station);
        }
        function follow(kind){
            if(!journey)return;
            if(Date.now()>journey.until){journey=null;return;}
            if(kind===journey.kind){journey=null;queueMicrotask(()=>{if(!disposed)inst.city?.interact();});}
            // An unvisited station is discovered on arrival; the platform is then one visit away.
            else if(kind==='discover'&&journey.kind==='tram'){queueMicrotask(()=>{if(disposed||!journey)return;inst.city?.interact();panel.open=false;inst.city?.visit(journey.station);});}
        }
        inst.travel=travel;
        const interaction=button('',()=>inst.city?.interact()),interactionLabel=el('span'),interactionKey=el('kbd','','E');interactionKey.setAttribute('aria-hidden','true');interaction.append(interactionLabel,interactionKey);interaction.className='sw-interaction sw-glass';interaction.hidden=true;root.append(interaction);
        return {
            ready:environment,
            motion(value,reduced){motion.value=value;inst.hud.reduced?.(reduced);motionStatus.hidden=!reduced;motionStatus.textContent=reduced?L('motion_stopped'):'';},
            society:showSociety,
            terminal(id){openPanel();actions.open=true;inst.select(id,false);},
            chooser(on){if(isles.hidden===!on)return;isles.hidden=!on;if(on){openPanel();isleRow.querySelector('button')?.focus({preventScroll:true});}},
            // An island is named by its place card; only the city's stations open the panel.
            discover(id){if(ISLES.some(i=>i[0]===id))return;openPanel();notice.textContent=inst.L(NS.districts.find(d=>d[0]===id)?.[1]||'sysworld.zone.core')+' — '+L('about_'+id);},
            environment(value){if(inside===value)return;inside=value;inst.sound?.setEnvironment(value,weather.value);},
            interaction(near,count){
                const kind=near?.kind||'',shown=near?kind+' '+(near.id??'')+' '+(near.label||''):'';
                follow(kind);
                if(shown!==lastInteraction){lastInteraction=shown;interaction.hidden=!near;interaction.dataset.kind=kind;
                    interactionLabel.textContent=!near?'':near.label?text(near.label,near.fallback||near.label):PROMPTS[kind]?text('sysworld.hook.use_'+kind.replace('-','_'),PROMPTS[kind]):L('interact_'+kind);}
                if(count!==lastDiscoveries){lastDiscoveries=count;discoveries.textContent=L('discoveries')+': '+count+' / '+(NS.districts.length+ISLES.length);}
            },
            update(snapshot){
                world=snapshot;const previous=target.value;target.replaceChildren();
                for(const e of world?.entities||[])if(e.actions?.length)target.add(new Option(e.label||e.id,e.id));if([...target.options].some(o=>o.value===previous))target.value=previous;
                if(actionPending&&!actionPending.confirming){const e=world?.entities?.find(e=>e.id===actionPending.entity),expected=actionPending.verb==='start'?'running':null;
                    if(e&&e.at>actionPending.at&&((expected&&e.state===expected)||(!expected&&actionPending.verb!=='restart'&&['stopped','exited','cancelled'].includes(e.state)))){notice.textContent=L('completed');actionPending=null;}
                    else if(Date.now()-actionPending.at>60000){notice.textContent=L('unconfirmed');actionPending=null;}
                }showActions();
            },
            dispose(){disposed=true;clearInterval(timer);abort.abort();panel.remove();interaction.remove();mixer.remove();},
        };
    };
})();
