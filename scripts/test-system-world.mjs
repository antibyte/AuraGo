import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const handlers = new Map(), calls = new Map();
let delayed = null, failOverview = false, interval = null;
const response = data => ({ ok: true, json: async () => data });
const fixture = {
    '/api/desktop/integrations/dashboard/overview': { agent: { busy: false }, integrations: { enabled: true, disabled: false, undecided: {} }, missions: { total: 0 } },
    '/api/desktop/system-world/snapshot': { at:Date.now(),metrics:{cpu:12,ram:24,uptime:60},entities:[] },
    '/api/desktop/integrations/dashboard/memory': { vectordb_entries: 0, core_memory_facts: 0, journal_entries: 0, notes_count: 0 },
    '/api/desktop/integrations/knowledge-graph/nodes?limit=300': { nodes: [{ id: 'n1', label: '<img onerror=attack()>', type: 'person' }] },
    '/api/desktop/integrations/knowledge-graph/edges?limit=500': { edges: [] },
};
const context = vm.createContext({
    window: { AuraSSE: {
        on(type, fn) { handlers.set(type, fn); },
        off(type, fn) { if (handlers.get(type) === fn) handlers.delete(type); },
    } },
    document: { hidden: false }, AbortController, Date, console,
    setTimeout, clearTimeout, setInterval(fn) { interval = fn; return 1; }, clearInterval() { interval = null; },
    fetch: async (path, options) => {
        calls.set(path, (calls.get(path) || 0) + 1);
        if (failOverview && path === '/api/desktop/integrations/dashboard/overview') return { ok: false };
        if (delayed && path === '/api/desktop/system-world/snapshot') return new Promise((resolve,reject) => {
            delayed.resolve=resolve; options.signal.addEventListener('abort', () => reject(Error('Abort')));
        });
        return response(fixture[path] || { items: [] });
    },
});
await vm.runInContext(await fs.readFile('ui/js/desktop/apps/sysworld-data.js', 'utf8'), context);
const api = context.window.SysWorld.data;
let snapshot;
const flush = async () => { for(let n=0;n<5;n++)await new Promise(resolve=>setTimeout(resolve,1)); };
const off1 = api.subscribe(value => { snapshot=value; }), off2 = api.subscribe(() => {});
await flush();
assert.equal(calls.get('/api/desktop/system-world/snapshot'),1,'Two windows must share OS bootstrap');
assert.ok(interval);
let entities=api.entities(snapshot,key=>key);
const entity=id=>entities.find(e=>e.id===id);
assert.equal(entity('integration:enabled').state,'configured');
assert.equal(entity('integration:disabled').state,'disabled');
assert.equal(entity('integration:undecided').state,'unknown');
assert.equal(entity('agent').state,'idle');
assert.equal(entity('memory').rows[0].value,0,'A measured zero must survive');
assert.equal(entity('infra').rows.find(r=>r.key==='sysworld.city.disk').value,undefined,'Missing disk is not zero');
assert.equal(entity('node:n1').label,'<img onerror=attack()>','Data remains plain text for the DOM renderer');
failOverview=true;api.refresh();await flush();
entities=api.entities(snapshot,key=>key);
assert.equal(entity('agent').stale,true,'Failed source retains a stale value');
assert.equal(entity('integration:disabled').state,'disabled');
handlers.get('tool_call_preview')({ tool_name:'read_file',arguments:'NEVER COPY ME',message:'NEVER COPY ME' });
assert.ok(!JSON.stringify(snapshot.events).includes('NEVER COPY ME'));
assert.equal(snapshot.events[0].district,'agent','Unknown destinations do not choose a random integration');
for(let i=0;i<100;i++)handlers.get('tool_call_preview')({tool_name:'t'+i});
assert.equal(snapshot.events.length,60,'Live feed is bounded');
// Confirmed lifecycle metadata selects the district; previews/snapshots do not claim traffic.
const action = {id:'act-radio',tool_name:'docker',updated_at:new Date().toISOString(),state:'started',
    arguments:'NEVER COPY ME',subject:'NEVER COPY ME',result:'NEVER COPY ME',error:'NEVER COPY ME'};
handlers.get('agent_action')(action);
assert.equal(snapshot.events[0].from,'agent');assert.equal(snapshot.events[0].to,'infra');
const outgoing = {...snapshot.events[0]};
const eventID=snapshot.events[0].id;
handlers.get('agent_action')(action);assert.equal(snapshot.events[0].id,eventID,'Duplicate starts do not resend');
handlers.get('agent_action')({...action,state:'succeeded',state_history:['proposed','accepted','started','succeeded']});
assert.equal(snapshot.events[0].from,'infra');assert.equal(snapshot.events[0].to,'agent');
const incoming = {...snapshot.events[0]}, completionID=snapshot.events[0].id;
handlers.get('agent_action')(action);assert.equal(snapshot.events[0].id,completionID,'Late starts cannot undo completion');
for(const patch of [{id:'act-blocked',state:'blocked'},{id:'act-proposed',state:'proposed'},
    {id:'act-unknown',tool_name:'unknown_integration'}, {id:'act-bad',updated_at:'bad'},
    {id:'act-not-run',state:'failed',state_history:['proposed','blocked']}]) {
    handlers.get('agent_action')({...action,...patch});assert.equal(snapshot.events[0].id,completionID);
}
for(const [name,district] of [['recall_memory','memory'],['explore_kg','graph'],['home_assistant','integrations'],['co_agents','missions'],['manage_updates','operations']]) {
    handlers.get('agent_action')({...action,id:'act-'+name,tool_name:name});
    assert.equal(snapshot.events[0].to,district);
}
handlers.get('coagent_progress')({co_agent_id:'co-radio',state:'running',task:'NEVER COPY ME',last_event:'NEVER COPY ME',partial_result:'NEVER COPY ME'});
assert.equal(snapshot.events[0].from,'missions');assert.equal(snapshot.events[0].to,'agent');
assert.ok(!JSON.stringify(snapshot.events).includes('NEVER COPY ME'));
handlers.get('memory_update')({});assert.equal(snapshot.events[0].from,undefined,'A metric update is not a message from the agent');
// A late REST bootstrap cannot replace a newer SSE sample.
delayed={};api.refresh();await flush();
handlers.get('system_metrics')({cpu:{usage_percent:81},memory:{used_percent:42}});
delayed.resolve(response({at:1,metrics:{cpu:1},entities:[]}));await flush();
assert.equal(api.normalizeSystemMetrics(snapshot.sources.system.data).cpu,81);
delayed={};api.refresh();await flush();
handlers.get('system_metrics')({cpu:{usage_percent:82}});
delayed.resolve({ok:false});await flush();
assert.equal(snapshot.sources.system.failed,false,'Late REST failure cannot stale a newer SSE sample');
assert.equal(api.normalizeSystemMetrics(snapshot.sources.system.data).cpu,82);
off1();assert.ok(handlers.size>0,'First close keeps the second window alive');
off2();assert.equal(handlers.size,0);assert.equal(interval,null);
assert.equal(Object.keys(snapshot.sources).length,0,'Last close releases retained data');
// All city labels exist and retain placeholders in each supported language.
const base=JSON.parse(await fs.readFile('ui/lang/desktop/en.json','utf8'));
const keys=Object.keys(base).filter(k=>k.startsWith('sysworld.city.')||k.startsWith('sysworld.world.'));
assert.ok(keys.length>=102);
for(const lang of ['cs','da','de','el','en','es','fr','hi','it','ja','nl','no','pl','pt','sv','zh']) {
    const data=JSON.parse(await fs.readFile('ui/lang/desktop/'+lang+'.json','utf8'));
    for(const key of keys) { assert.ok(data[key],lang+':'+key);
        assert.deepEqual((data[key].match(/{{\w+}}/g)||[]).sort(),(base[key].match(/{{\w+}}/g)||[]).sort(),key+' placeholders'); }
}
console.log('System World: truthful states, shared polling, stale retention, SSE ordering, cleanup and 16 locales passed.');

// Exercise the island kit's real robot geometry on the island's real colliders (without decoding textures in Node).
const THREE = await import('three');
const { createCityLife, routes } = await import('../ui/js/desktop/apps/sysworld-life.js');
const { districts } = await import('../ui/js/desktop/apps/sysworld-scene.js');
const { createNavigator } = await import('../ui/js/desktop/apps/sysworld-navigation.js');
const { createTraffic } = await import('../ui/js/desktop/apps/sysworld-traffic.js');
const { kitCatalog } = await import('../ui/js/desktop/apps/sysworld-colliders.js');
const { islandSolids } = await import('../ui/js/desktop/apps/sysworld-island-city-layout.js');
const { groundHeight } = await import('../ui/js/desktop/apps/sysworld-exploration.js');
const { islandStub } = await import('./system-world-island-stub.mjs');
const traffic = createTraffic();
const v3 = JSON.parse(await fs.readFile('ui/3d/system-world/v3/manifest.json','utf8'));
const island = await islandStub(traffic, kitCatalog(v3), districts);
// Everything solid that stands in the island city, at walking height; 0.3 m is a resident's half width.
const solids = islandSolids({ catalog: island.manifest }).map(([id, box]) => ({ id, ...box }));
function inside(x, z) {
    const floor = groundHeight(x, z);
    return solids.find(b => {
        if (b.max[1] <= floor + .3 || b.min[1] >= floor + 1.8) return false;
        const dx = x - b.x, dz = z - b.z, c = Math.cos(b.heading), s = Math.sin(b.heading), lx = dx * c - dz * s, lz = dx * s + dz * c;
        return lx > b.min[0] - .3 && lx < b.max[0] + .3 && lz > b.min[2] - .3 && lz < b.max[2] + .3;
    })?.id;
}
// Pure steering: residents never enter street furniture and turn around when a street is blocked.
{
    const square=[[0,0],[60,0],[60,60],[0,60]];
    const blocked=createNavigator({routes:[square],obstacles:[{x:30,z:2.2,r:7}]});
    const sidestep=createNavigator({routes:[square,square],obstacles:[{x:30,z:2.2,r:1.2}]});
    for(let frame=0;frame<3000;frame++) {
        blocked.step(1/30);sidestep.step(1/30);
        for(const nav of [blocked,sidestep]) for(const a of nav.agents) assert.ok(!nav.hitsObstacle(a.x,a.z),`robot entered an obstacle (frame ${frame})`);
        const [a,b]=sidestep.agents;
        assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>1.6,`robots overlap (frame ${frame})`);
    }
    assert.ok(blocked.stats().turns>0,'A fully blocked street forces a U-turn');
    assert.equal(sidestep.stats().turns,0,'A single lamp is passed by changing lanes');
    assert.ok(sidestep.agents.every(a=>a.speed>1),'Residents keep moving after the sidestep');
    // One simulated hour on the real street network: no overlaps, no furniture hits, no deadlocks.
    const city=createNavigator({routes});
    let closest=Infinity, stopped=0, worstFace=1;
    for(let frame=0;frame<108000;frame++) {
        const before=city.agents.map(a=>[a.x,a.z]);
        city.step(1/30);
        city.agents.forEach((a,i)=>{
            assert.equal(inside(a.x,a.z),undefined,`city robot ${i} entered street furniture (frame ${frame})`);
            if(a.speed<.3)stopped++;
            const vx=a.x-before[i][0],vz=a.z-before[i][1],travel=Math.hypot(vx,vz);
            if(travel>.02)worstFace=Math.min(worstFace,(Math.sin(a.heading)*vx+Math.cos(a.heading)*vz)/travel);
        });
        for(let i=0;i<city.agents.length;i++)for(let j=i+1;j<city.agents.length;j++)
            closest=Math.min(closest,Math.hypot(city.agents[i].x-city.agents[j].x,city.agents[i].z-city.agents[j].z));
    }
    assert.ok(closest>2.6,`city robots keep their distance over an hour (closest ${closest.toFixed(2)} m)`);
    assert.ok(stopped<108000*city.agents.length*.02,'city robots almost never have to stop');
    assert.ok(worstFace>.9,`moving robots always face their travel direction (worst ${worstFace.toFixed(2)})`);
}
const nativeNow=Date.now;let clock=nativeNow(), lifeActive=true;Date.now=()=>clock;
const scene = new THREE.Scene(), life = createCityLife(scene,districts,{island,traffic,active:()=>lifeActive});
try {
    for(let i=0;i<200&&life.stats().robots!==5&&!life.stats().robotError;i++) await new Promise(r=>setTimeout(r,10));
    assert.equal(life.stats().robots,5,'All five real robot meshes must load');
    assert.equal(island.manifest.front_axis,'Z','The kit faces its travel direction along +Z');
    const residents=scene.getObjectByName('city-life').children.filter(n=>n.name.startsWith('city-robot-'));
    let minSpacing=Infinity, moving=0;
    for(let frame=0;frame<3600;frame++) {
        const before=residents.map(r=>r.position.clone());
        traffic.begin();life.update(1/30,true);traffic.solve(1/30);scene.updateMatrixWorld(true);
        residents.forEach((resident,i)=>{
            const travel=resident.position.clone().sub(before[i]).setY(0);
            if(travel.length()<.02)return; // Stopped or turning residents may rotate in place.
            moving++;travel.normalize();
            const face=new THREE.Vector3(0,0,1).transformDirection(resident.matrixWorld).setY(0).normalize();
            assert.ok(face.dot(travel)>.9,`${resident.name} must face its travel direction (frame ${frame})`);
            assert.equal(inside(resident.position.x,resident.position.z),undefined,`${resident.name} passes through a solid (frame ${frame})`);
        });
        for(let i=0;i<residents.length;i++)for(let j=i+1;j<residents.length;j++)
            minSpacing=Math.min(minSpacing,Math.hypot(residents[i].position.x-residents[j].position.x,residents[i].position.z-residents[j].position.z));
    }
    assert.ok(moving>3600*residents.length*.6,'Residents spend most of the time driving');
    assert.ok(minSpacing>2,`Residents never pass through each other (closest ${minSpacing.toFixed(2)} m)`);
    assert.ok(life.stats().navigation,'Navigation diagnostics are exposed');
    let eventSequence=1000;
    const emit=(event)=>life.setData([],[{...event,id:++eventSequence,at:clock}]);
    assert.equal(life.stats().transmissions.length,0,'Idle city has no invented radio traffic');
    emit(outgoing);clock+=600;life.update(1/30,true);
    assert.equal(life.stats().transmissions[0].to,'infra');
    const age=life.stats().transmissions[0].age;
    life.setData([],[{...outgoing,id:eventSequence,at:clock}]);life.update(1/30,true);
    assert.equal(life.stats().transmissions[0].age,age,'REST/SSE snapshot refresh cannot replay a packet');
    emit({...incoming,state:'failed'});clock+=150;life.update(1/30,true);
    assert.ok(life.stats().transmissions.some(p=>p.from==='infra'&&p.to==='agent'&&p.state==='failed'));
    clock+=4000;life.update(1/30,true);assert.equal(life.stats().transmissions.length,0);
    for(const event of [{...outgoing,at:clock-5000},{...outgoing,at:clock+1000},{...outgoing,to:'unknown'},
        {...outgoing,from:'memory',to:'graph'}]) life.setData([],[{at:clock,...event,id:++eventSequence}]);
    life.update(1/30,true);assert.equal(life.stats().transmissions.length,0,'No stale, future or unknown traffic');
    for(let burst=0;burst<2;burst++) {
        clock+=500;
        for(const d of districts.filter(d=>d.id!=='agent')) for(const reverse of [false,true])
            emit({from:reverse?d.id:'agent',to:reverse?'agent':d.id,state:reverse?'succeeded':'started',district:d.id});
    }
    clock+=100;life.update(1/30,true);assert.equal(life.stats().transmissions.length,12,'Packet pool remains bounded under bursts');
    life.update(1/30,false);assert.equal(life.stats().transmissions.length,0,'Reduced motion suppresses radio motion');
    emit(outgoing);life.update(1/30,true);assert.equal(life.stats().transmissions.length,0,'Enabling motion does not replay suppressed events');
    lifeActive=false;clock+=500;emit(outgoing);lifeActive=true;life.update(1/30,true);
    assert.equal(life.stats().transmissions.length,0,'Hidden/map activity is not queued for replay');
    console.log('System World: verified routes, request/reply, expiry, deduplication, burst limits and reduced motion passed.');
    console.log('System World: all five robots face their travel direction, keep clear of street furniture and never overlap.');
} finally {life.dispose();traffic.dispose();Date.now=nativeNow;}
