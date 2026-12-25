package ui

import (
	"strings"
	"testing"
)

func TestHomepageStudioSwitchOrdering(t *testing.T) {
	t.Parallel()
	runHomepageStudioNode(t, homepageStudioNodeScript(t, `
const Sites = loadModule(SRC.sites, 'HomepageStudioSites');
const Designs = loadModule(SRC.designs, 'HomepageStudioDesigns');
const a = { id: 1, project_dir: 'first', design_id: 'genesis' };
const b = { id: 2, project_dir: 'second' };
const pending = [], selections = [], notices = [];
const api = (path, options) => new Promise((resolve, reject) => pending.push({ path, options, resolve, reject }));
const designs = Designs.create({ api, t: k => k, notify: message => notices.push(message) });
const sites = Sites.create({ api, t: k => k, onSiteSelected(id, detail) { selections.push(id); designs.setSite(detail); } });
sites.setSelected(1, a);
const one = sites.select(2), two = sites.select(2);
assert(pending[0].options.signal.aborted);
pending[1].resolve({ site: b });
await two;
pending[0].resolve({ site: { ...b, design_id: 'genesis' } });
await one;
assert.deepEqual(selections, [1,2]);
assert.deepEqual(designs.chatContext(), {project_dir:'second'});
const refresh = sites.load();
pending[2].resolve({sites:[a]});
await refresh;
assert.deepEqual(selections, [1,2,0]);
assert.deepEqual(sites.chatContext(), {});
assert.deepEqual(designs.chatContext(), {});
for (const fail of [true,false]) {
    designs.setSite(a);
    const apply = designs.select('genesis'), response = pending.at(-1);
    assert.equal(JSON.parse(response.options.body).project_dir,'first');
    designs.setSite(b);
    if(fail) response.reject(Error('offline'));
    else response.resolve({});
    await apply;
    assert.deepEqual(designs.chatContext(), {project_dir:'second'});
    assert.deepEqual(notices,[]);
}
const targets = ['preview','production'].map((environment,index) => ({
    environment, id:index+1, provider:'vercel', url:'https://'+environment+'.test', status:'active'
}));
for (const rows of [targets,targets.slice().reverse()]) {
    const result=[];
    Sites.targets.collect({deploy_targets:rows},result,value=>value);
    assert.equal(Sites.targets.external('vercel',result),'https://production.test');
}
`))
}

// Exercise the actual workbench, including the shared selection callback,
// IndexedDB and a delayed response from a previous project.
func TestHomepageStudioRecoveryBrowser(t *testing.T) {
	page := newHomepageStudioBuilderPage(t)
	mount := strings.Replace(homepageStudioSmokeMount, "const api = async path => {", `
    window.targets = list[0].deploy_targets = ['preview','production'].map((environment,index) => ({
        id:index+10,provider:'vercel',status:'active',environment,account:'account-'+index,url:location.origin+'/'+environment
    }));
    const api = async (path,options={}) => {
        if(path.endsWith('/sites/2') && window.failTwo) throw Error('unavailable');
        if(path.endsWith('/sites/1'))return {site:{...list[0],design_id:'genesis'}};
        if(path.startsWith('/api/homepage/designs?'))return new Promise(resolve=>window.replyDesign=resolve);
        if(path.includes('/studio-page')) {
            if(options.method==='POST') {
                window.posted=JSON.parse(options.body);
                return {...window.posted,site_id:1,version:'v3'};
            }
            return window.serverPage;
        }
        if(path.includes('/studio-image'))return {ready:false};
    `, 1)
	mount = strings.Replace(mount, "t: key => key,", `t: key => lang[key] || key,
        registerSessionAction:(id,p)=>window.actions=p, decideSessionAction: async ()=> 'keep',`, 1)
	if page.MustEval(mount, homepageStudioSmokeSites).Str() != "mounted" {
		t.Fatal("failed to mount")
	}
	page.MustEval(`async () => {
    const q=s=>document.querySelector(s), wait=ms=>new Promise(r=>setTimeout(r,ms));
    const until=async (cond,name)=>{for(let i=0;i<240;i++){if(await cond())return;await wait(30)}throw Error("timeout "+name)};
    const assert=(ok,what)=>{if(!ok)throw Error(what)};
    const row=i=>q('[data-site-id="'+i+'"]'), pill=()=>q('.vd-hp-site-pill-name')?.textContent;
    const chat=async()=>{
        window.sent=null;
        const input=q(".vd-hp-chat-input"); input.value="local test";
        input.closest("form").dispatchEvent(new Event('submit',{cancelable:true}));
        await until(()=>window.sent,'chat request');return window.sent;
    };
    window.fetch=async (url,opt)=>{
        if(String(url).includes('/chat/stream'))window.sent=JSON.parse(opt.body).context;
        return new Response('local test',{status:503})
    };
    const change=(el,value)=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))};
    row(1).click();await until(()=>pill()==='First','select one');
    window.failTwo=true;row(2).click();await until(()=>row(2).getAttribute('aria-busy')==='false','failed switch');
    const before=await chat();
    assert(row(1).classList.contains('is-selected') && pill()==='First' && before.managed_site_id===1 &&
        before.project_dir==='first' && before.design_id==='genesis','inconsistent selection on failure');
    const provider=q('[id^="hp-target-"]'), env=q('.vd-hp-environment');
    const frame=()=>q('.vd-hp-preview-iframe')?.getAttribute('src') || '';
    change(provider,'vercel');
    await until(()=>!env.hidden && frame().endsWith('/production'),'default production');
    assert(env.options.length===2 && env.options[0].text.includes('account-1'),'missing target details');
    const preview=[...env.options].find(o=>o.text.includes('account-0')).value;
    window.targets.reverse();change(env,preview);
    await until(()=>frame().endsWith('/preview') && env.value===preview,'selected preview');
    change(provider,'local');
    window.failTwo=false;
    q('[id^="hp-tab-designs-"]').click();await until(()=>window.replyDesign,'design');
    q('[id^="hp-tab-sites-"]').click();row(2).click();await until(()=>pill()==='Second','select two');
    window.replyDesign({designs:[{id:'genesis',name:'Genesis'}],selected_design:'genesis'});
    await wait(0);
    const after=await chat();
    assert(after.managed_site_id===2 && after.project_dir==='second' && !after.design_id,'stale design crossed site switch');
    row(2).click();await until(()=>!pill(),'deselect');

    const B=HomepageStudioBlocks;
    const make=title=>({...B.newPage('service',s=>s,'de'),title});
    window.serverPage={site_id:1,page:'index.html',version:'v2',pages:['index.html'],html:B.serialize(make('SERVER'))};
    const db=await new Promise((ok,fail)=>{
        const req=indexedDB.open('aurago.homepage',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('drafts');req.onsuccess=()=>ok(req.result);req.onerror=fail
    });
    const tx=cb=>new Promise((resolve,reject)=>{
        const t=db.transaction('drafts','readwrite'), req=cb(t.objectStore('drafts'));
        t.oncomplete=()=>resolve(req.result);t.onerror=reject
    });
    const seed=(site,baseVersion)=>tx(s=>s.put({page:make('OLD'),version:1,baseVersion,time:Date.now()},site+'/index.html#old'));
    const snapshot=()=>window.actions.inspect(), toolbar=a=>q('.hpb [data-do="'+a+'"]');
    const launch=async()=>{q('[data-hp-builder]').click();await until(()=>q('.hpb')&&!q('.hpb.is-busy'),'open')};
    const end=async()=>{toolbar('close').click();await until(()=>!q('.hpb'),'close')};
    const restore=()=>q('[data-draft="restore"]');
    await seed(0);await launch();await until(restore,'draft');
    const stale=restore();
    q('[data-layout="portfolio"]').click();stale.click();
    assert(!restore() && snapshot().label==='Atelier Miro' && !toolbar('undo').disabled,'lost live edit');
    await until(async()=>(await tx(s=>s.getAll())).length===2,'second draft');
    stale.click();
    assert(snapshot().label==='Atelier Miro' && !toolbar('undo').disabled,'lost autosaved edit');
    q('.hpb [data-tab="checks"]').click();
    const address=q('[data-contacts] input');
    address.value='contact@studio.test';address.form.requestSubmit();
    assert(!q('[data-contacts]'),'placeholder remains');
    toolbar('undo').click();assert(q('[data-contacts]'),'contact replacement not undoable');
    await end();
    await tx(s=>s.clear());await seed(1);
    row(1).click();await until(()=>pill()==='First','reselect');
    for (const version of [undefined, 'v1', 'v2']) {
        if(version){await tx(s=>s.clear());await seed(1,version)}
        await launch();await until(restore,'existing site draft');
        restore().click();await until(()=>snapshot().label==='OLD','restore site');
        const same=version==='v2';
        assert(q('[data-sites]').value===(same?'1':'0'),'unsafe recovery destination');
        window.posted=null;toolbar('save').click();
        await until(()=>window.posted&&!q('.hpb.is-busy'),'submit');
        assert(posted.site_id===(same?1:0) && posted.version===(same?'v2':''),'unsafe version');
        await end();
    }
    await launch();await until(()=>snapshot().label==='SERVER','saved page');
    const duplicate=async()=>{
        toolbar('newPage').click();q('[data-slug]').value='kontakt';q('[data-reuse]').value='duplicate';
        toolbar('create').click();await until(()=>snapshot().label==='kontakt','new subpage')
    };
    await duplicate();
    const records=async()=>tx(s=>s.getAll());
    await until(async()=>(await records()).some(r=>r.page.title==='kontakt'),'initial duplicate');
    q('.hpb [data-type="quote"]').click();await end();await launch();
    const listed=()=>q('[data-pages] option[value="kontakt.html"]');
    await until(listed,'recoverable page');
    assert(listed().text.includes(lang['homepage_studio.builder_unsaved']),'missing local label');
    change(q('[data-pages]'),'kontakt.html');
    await until(()=>snapshot().label==='kontakt','load local draft');
    assert(snapshot().dirty && q('.hpb-paper').shadowRoot.querySelector('.quote'),'missing subpage changes');
    await end();await launch();await until(listed,'recover again');await duplicate();
    assert(q('.hpb-paper').shadowRoot.querySelector('.quote'),'slug reused without recovery');
    await end();db.close();assert(!window.errors.length,JSON.stringify(window.errors));
}`)
}
