package ui

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestHomepageStudioPublishBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(newPrecisionSmokeOrigin(t)).Timeout(60 * time.Second)
	defer page.MustClose()
	page.MustSetViewport(1340, 850, 1, false)
	page.MustSetDocumentContent(`<!doctype html><html lang="de"><head><meta charset="utf-8"></head><body style="margin:0"><div id="hp-host" class="vd-hp-studio"><div class="vd-hp-header-actions" hidden></div></div></body></html>`)
	loadHomepageStudioEditor(t, page)
	page.MustEval(homepageStudioSitesSetup, string(mustReadUIFile(t, "lang/desktop/de.json")), "", false)
	page.MustEval(`()=>{
        window.pub=k=>q('[data-pub="'+k+'"]');
        window.change=(k,v)=>{
            const el=pub(k);
            el.value=v;
            assert(el.value===v,'missing option '+k+' '+v);
            el.dispatchEvent(new Event(el.tagName==='INPUT'?'input':'change',{bubbles:true}));
        };
        window.posts=[];
        window.pages={};
        const destinations=[
            {provider:'netlify',binding:'account',existing:true,create:true,account:'atelier'},
            {provider:'vercel',binding:'team',existing:true,target:'prj_bound'},
            {provider:'remote',reason:'denied'},
            {provider:'here_now',reason:'setup'},
            {provider:'local',binding:'caddy',target:':8080',account:'Caddy'}
        ];
        window.fetch=async(path,opt={})=>{
            const data=opt.body&&JSON.parse(opt.body);
            const json=v=>new Response(JSON.stringify(v));
            if(path.endsWith('/studio-page')&&data){
                if(window.refuse)return new Response('',{status:409});
                const stored={...data,version:'v'+data.page,site_id:11};
                pages[data.page]=stored;
                return json(stored);
            }
            if(path.includes('/studio-page?'))return json({...pages['index.html'],pages:Object.keys(pages)});
            if(path.endsWith('/studio-publish?provider=netlify')){
                if(window.delay)return new Promise(resolve=>window.releaseList=()=>resolve(json({binding:'account',sites:[]})));
                return json({binding:'account',sites:[{id:'site1',name:'Atelier <Nord>'}]});
            }
            assert(path==='/api/desktop/integrations/homepage/studio-publish','wrong route '+path);
            if(!data)return json({destinations});
            posts.push(data);
            assert(pages['index.html']&&data.confirmed,'missing save or confirmation');
            return new Promise(resolve=>window.complete=outcome=>resolve(json(outcome)));
        };
        window.fit=()=>{
            const dialog=q('.hpu-dialog'), rect=dialog.getBoundingClientRect();
            assert(rect.left>=0&&rect.right<=innerWidth+1&&rect.top>=0&&rect.bottom<=innerHeight+1,'dialog overflow');
            const body=q('.hpu-body');
            assert(body.scrollWidth<=body.clientWidth+1&&pub('go').offsetWidth,'clipped controls');
        };
        assert(q('[data-do=publish]').disabled,'empty page');
        add('hero');field('title','Landschaften auf Papier');
        add('banner');field('title','Besuch im Atelier');
    }`)
	shot := func(name string) {
		t.Helper()
		if dir := os.Getenv("AURAGO_HOMEPAGE_PUBLISH"); dir != "" {
			if err := os.MkdirAll(dir, 0700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, name+".png"), page.MustScreenshot(), 0600); err != nil {
				t.Fatal(err)
			}
		}
	}
	open := func() {
		t.Helper()
		page.MustElement("[data-do=publish]").MustClick()
		page.MustWait(`()=>pub('provider')?.options.length===6`)
	}
	open()
	page.MustEval(`()=>{
        assert(q('.hpb-work').inert&&pub('go').disabled,'dialog focus or implicit choice');
        change('provider','remote');
        assert(pub('go').disabled&&q('.hpu-note').textContent.includes('Schreibschutz'),'missing policy hint');
        change('provider','netlify');
        change('name','../website');assert(pub('go').disabled,'unsafe name');
        change('name','atelier-nord');
        fit();
        pub('go').click();
        pub('go').dispatchEvent(new MouseEvent('click',{bubbles:true,detail:2}));
        assert(!posts.length&&!Object.keys(pages).length&&q('.hpu-target').textContent.includes('atelier-nord'),'review mutated site');
        pub('back').click();
        pub('exit').click();
        assert(!q('.hpu')&&!q('.hpb-work').inert&&actions.inspect().dirty,'cancel changed site');
    }`)
	open()
	page.MustEval(`()=>{change('provider','netlify');change('name','atelier-nord');fit()}`)
	shot("veroeffentlichen")
	page.MustElement("[data-pub=go]").MustClick()
	page.MustElement("[data-pub=go]").MustClick()
	page.MustWait(`()=>posts.length===1`)
	page.MustEval(`()=>{
        pub('go').click();
        const r=posts[0];
        assert(pub('exit').disabled&&posts.length===1&&r.create&&!r.preview&&r.target==='atelier-nord'&&r.site_id===11&&
          r.versions['index.html']==='vindex.html'&&r.binding==='account'&&!actions.inspect().dirty,'auto save / duplicate post');
        complete({state:'published',url:'https://example.org/',target:'site1'});
    }`)
	page.MustWait(`()=>q('.hpu-url a')?.rel.includes('noopener')`)
	page.MustEval(`()=>{
        pub('back').click();
        op('newPage');q('[data-slug]').value='atelier';op('create');
    }`)
	page.MustWait(`()=>q('[data-pages]').value==='atelier.html'`)
	page.MustEval(`()=>{add('heading');field('title','Im Atelier')}`)
	page.MustSetViewport(390, 800, 1, false)
	open()
	page.MustEval(`()=>{
        window.delay=true;
        change('provider','netlify');change('mode','update');
        assert(pub('go').disabled,'site list pending');
        change('provider','vercel');releaseList();
        assert(pub('site').value==='prj_bound'&&!pub('site').disabled,'project binding');
        window.delay=false;
    }`)
	page.MustEval(`()=>{
        assert(pub('site').value==='prj_bound'&&!pub('go').disabled,'late response replaced project');
        change('provider','netlify');change('mode','update');
    }`)
	page.MustWait(`()=>pub('site').options.length===2`)
	page.MustEval(`()=>{
        change('site','site1');change('environment','preview');
        assert(q('.hpu summary').textContent.includes('(2)'),'missing pages');
        fit();pub('go').click();
        assert(q('.hpu-target').textContent.includes('Atelier <Nord>')&&!q('.hpu-target nord'),'site name not escaped');
        q('.hpu details').open=true;fit();
    }`)
	shot("vorschau-mobil")
	page.MustElement("[data-pub=go]").MustClick()
	page.MustWait(`()=>posts.length===2`)
	page.MustEval(`()=>{
        const r=posts[1];
        assert(!r.create&&r.target==='site1'&&r.preview&&r.versions['atelier.html']==='vatelier.html'&&r.versions['index.html']==='vindex.html','multi-page preview');
        complete({state:'unconfirmed'});
    }`)
	page.MustWait(`()=>q('.hpu-note').textContent.includes('nicht bestätigt')`)
	page.MustEval(`()=>{
        assert(pub('go').hidden&&!q('.hpu-url a'),'unsafe retry or link');
        pub('back').click();op('blocks');add('text');window.refuse=true;
    }`)
	open()
	page.MustEval(`()=>{
        change('provider','local');pub('go').click();
        assert(q('.hpu-note').textContent.includes('überschrieben')&&q('.hpu-target').textContent.includes(':8080'),'missing replacement warning');
        pub('go').click();
    }`)
	page.MustWait(`()=>pub('go').hidden`)
	page.MustEval(`()=>{
        assert(posts.length===2&&actions.inspect().dirty&&q('.hpu-note').textContent.includes('geändert'),'uploaded after failed save or missing conflict');
        pub('back').click();
    }`)
	open()
	page.MustEval(`()=>{
        document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
        assert(!q('.hpu')&&q('[data-do=publish]').disabled,'revoked access');
        inspect();
    }`)
}
