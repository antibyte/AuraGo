package ui

import (
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

// TestCodeStudioStylesKeepTypingCheap keeps places among siblings out of :has(). Every element that comes or goes anywhere in
// the page is checked against such a rule: one of them made each key in a long file ten times as expensive to style.
func TestCodeStudioStylesKeepTypingCheap(t *testing.T) {
	sheets, err := fs.Glob(Content, "css/code-studio*.css")
	if err != nil || len(sheets) < 20 {
		t.Fatalf("style sheets of Code Studio: %v %v", sheets, err)
	}
	costly := regexp.MustCompile(`:has\([^{]*:(nth|first|last|only)-[^{]*\{`)
	for _, sheet := range sheets {
		text, err := fs.ReadFile(Content, sheet)
		if err != nil {
			t.Fatal(err)
		}
		if rule := costly.Find(text); rule != nil {
			t.Errorf("%s: set a class instead of %s", sheet, rule)
		}
	}
}

// TestCodeStudioViewersBrowser opens everything that is no text to edit, and the pages beside a text: pictures, bytes, long
// files, a PDF, a table and a Markdown page, what happens to them on disk, and the versions of a file in the timeline.
func TestCodeStudioViewersBrowser(t *testing.T) {
	page, outside, step := newCodeStudioViewers(t)

	step("a picture from the tree is seen as a whole, and zooms with the keys around its middle", `async()=>{
        lab.row('images').click();await lab.wait('the folder',()=>lab.row('images/planet.png'));
        lab.row('images/planet.png').click();
        await lab.wait('the facts',()=>/480.*300/.test(lab.facts()));
        const stage=lab.get('.cs-picture'), image=stage.querySelector('img'), wide=()=>Math.round(parseFloat(image.style.width));
        const whole=wide()<=stage.clientWidth&&lab.tool('fit').getAttribute('aria-pressed')==='true';
        // The bar has just come and made the stage smaller. A key at this very moment counts too: seen is what the next frame shows.
        csKey(stage,{key:'1'});const real=wide();csKey(stage,{key:'+'});const larger=wide();
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const middle=()=>{const [x,y]=image.style.transform.match(/-?\d+/g).map(Number);return [(stage.clientWidth/2-x)/wide(),(stage.clientHeight/2-y)/parseFloat(image.style.height)];};
        const [x,y]=middle();csKey(stage,{key:'0'});
        return {ok:whole&&real===480&&larger>480&&Math.abs(x-0.5)<0.02&&Math.abs(y-0.5)<0.02&&lab.tool('fit').getAttribute('aria-pressed')==='true'&&!lab.sent.some(item=>item.route==='file'&&item.path?.endsWith('planet.png')),whole,real,larger,x,y};
    }`)

	step("the wheel keeps the point below the pointer, and two fingers zoom", `async()=>{
        const stage=lab.get('.cs-picture'), image=stage.querySelector('img'), box=stage.getBoundingClientRect();
        const at={clientX:box.left+box.width*0.3,clientY:box.top+box.height*0.4};
        const under=()=>{const seen=image.getBoundingClientRect();return [(at.clientX-seen.left)/seen.width,(at.clientY-seen.top)/seen.height];};
        csKey(stage,{key:'1'});for(let index=0;index<4;index++)csKey(stage,{key:'+'});const before=under(), large=image.getBoundingClientRect().width;
        for(let index=0;index<4;index++)stage.dispatchEvent(new WheelEvent('wheel',{deltaY:-120,bubbles:true,cancelable:true,...at}));
        const after=under(), zoomed=image.getBoundingClientRect().width;
        const finger=(type,id,x,y)=>stage.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',isPrimary:id===11,button:type==='pointermove'?-1:0,buttons:1,bubbles:true,cancelable:true,clientX:box.left+x,clientY:box.top+y}));
        stage.setPointerCapture=()=>{};csKey(stage,{key:'1'});
        finger('pointerdown',11,100,100);finger('pointerdown',12,200,100);finger('pointermove',11,50,100);finger('pointermove',12,250,100);
        const pinched=image.getBoundingClientRect().width;finger('pointerup',11,50,100);finger('pointerup',12,250,100);csKey(stage,{key:'0'});
        return {ok:zoomed>large&&Math.abs(before[0]-after[0])<0.01&&Math.abs(before[1]-after[1])<0.01&&Math.abs(pinched-960)<8,before,after,zoomed,pinched};
    }`)

	step("a picture dragged to the side stands in both halves, each with its own zoom, and one half can go again", `async()=>{
        const tabs=()=>[...csRoot().querySelectorAll('[data-tabs] [data-tab]')], stages=()=>[...csRoot().querySelectorAll('[data-split-pane] .cs-picture')];
        const at=csState().activeTabIndex, tab=tabs()[at], data=new DataTransfer(), box=lab.get('[data-editor]').getBoundingClientRect();
        const send=(type,target)=>target.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:data,clientX:box.left+box.width*0.95,clientY:box.top+box.height*0.5}));
        send('dragstart',tab);const zones=lab.get('[data-tab-zones]');
        const offered=[...zones.querySelectorAll('[data-zone]')].map(sign=>sign.dataset.zone).join();
        send('dragover',zones);send('drop',zones);send('dragend',tab);
        await lab.wait('two pictures',()=>stages().length===2&&stages().every(stage=>stage.querySelector('img').naturalWidth));
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const wide=()=>stages().map(stage=>Math.round(parseFloat(stage.querySelector('img').style.width)));
        const before=wide();csKey(stages()[1],{key:'1'});csKey(stages()[1],{key:'+'});const after=wide(), mode=csState().splitMode, count=tabs().length;
        await CodeStudioApp.command('split-right',[],csState().windowId);
        await lab.wait('one picture',()=>!csState().splitMode&&csRoot().querySelectorAll('.cs-picture').length===1);
        csKey(lab.get('.cs-picture'),{key:'0'});
        return {ok:offered.split(',').includes('right')&&mode==='right'&&count===at+1&&before[0]===after[0]&&after[1]===600,offered,mode,count,before,after};
    }`)

	step("a picture that is written anew changes on screen, one that is gone says so, and its URL ends with it", `async()=>{
        await new Promise(resolve=>setTimeout(resolve,2600)); // The least time between two looks at the folder.
        lab.put('images/planet.png',await lab.picture(640,400,'#c04060'));lab.look();
        await lab.wait('the new picture',()=>/640.*400/.test(lab.facts()));
        const alive=lab.urls.size;
        await new Promise(resolve=>setTimeout(resolve,2600));
        lab.trees.local.files.delete('/workspace/images/planet.png');lab.look();
        await lab.wait('the word about it',()=>lab.get('[data-problem-close]'));
        const ended=lab.urls.size;
        lab.get('[data-problem-close]').click();await lab.wait('no tab',()=>!csState().openTabs.length);
        lab.put('images/planet.png',await lab.picture(480,300,'#4060c0'));
        return {ok:alive===1&&ended===0,alive,ended};
    }`)

	step("an SVG is a picture, its text one click away, and a place in it opens the text", `async()=>{
        const tab=await lab.open('images/mark.svg');await lab.wait('the picture',()=>/120.*80/.test(lab.facts()));
        lab.tool('source').click();await lab.wait('the text',()=>tab.view);
        lab.command('view-picture');await lab.wait('the picture again',()=>lab.tool('source')&&!tab.view);
        await CodeStudioApp.command('closeTab',[0,true],csState().windowId);
        lab.command('go-to-file');const field=await lab.wait('the palette',()=>document.activeElement?.matches('input')&&document.activeElement);
        lab.type(field,'mark.svg:3');await lab.wait('the file',()=>document.querySelector('[role="option"][aria-selected="true"]')?.textContent.includes('mark.svg'));
        csKey(field,{key:'Enter'});await lab.wait('line three',()=>{const view=lab.tab('images/mark.svg')?.view;return view&&view.state.doc.lineAt(view.state.selection.main.head).number===3;});
        await CodeStudioApp.command('closeTab',[0,true],csState().windowId);
        return {ok:lab.urls.size===0,urls:lab.urls.size};
    }`)

	step("a binary file says what it is and shows its first bytes, a long text its first part", `async()=>{
        await lab.fresh();
        lab.sent=[];await lab.open('bin/orbit');
        await lab.wait('the bytes',()=>lab.get('.cs-viewer')?.dataset.viewer==='bytes'&&/39|40/.test(lab.facts())&&lab.viewer().textContent.includes('7F 45 4C 46'));
        const kind=lab.facts().includes('Linux');
        lab.limit=1<<20;const tab=await lab.open('logs/day.log');await lab.wait('its first part',()=>lab.viewer()?.dataset.viewer==='text'&&lab.viewer().textContent.includes('sat-0 seen'));
        const locked=lab.viewer().querySelector('.cm-content').contentEditable==='false'||lab.viewer().querySelector('.cm-content').getAttribute('aria-readonly')==='true';
        const rows=lab.viewer().querySelectorAll('.cm-line').length;lab.limit=4<<20;
        return {ok:kind&&tab.problem.kind==='too-large'&&locked&&rows<400,kind,locked,rows};
    }`)

	step("a PDF is drawn page by page without running anything of it", `async()=>{
        await lab.fresh();
        const parts=['%PDF-1.4\n'], at=[];const add=text=>{at.push(parts.join('').length);parts.push(at.length+' 0 obj\n'+text+'\nendobj\n');};
        add('<< /Type /Catalog /Pages 2 0 R /OpenAction << /S /JavaScript /JS (window.evil=1;app.alert\\(1\\);) >> >>');add('<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>');
        for(const text of [6,7])add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents '+text+' 0 R /Resources << /Font << /F1 5 0 R >> >> >>');
        add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
        for(const text of ['First orbit','Second orbit']){const run='BT /F1 18 Tf 40 120 Td ('+text+') Tj ET';add('<< /Length '+run.length+' >>\nstream\n'+run+'\nendstream');}
        const start=parts.join('').length;
        parts.push('xref\n0 8\n0000000000 65535 f \n'+at.map(place=>String(place).padStart(10,'0')+' 00000 n \n').join('')+'trailer << /Size 8 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF');
        lab.put('docs/orbit.pdf',new TextEncoder().encode(parts.join('')));
        await lab.open('docs/orbit.pdf');await lab.wait('the pages',()=>/2/.test(lab.facts())&&lab.viewer().querySelector('canvas')&&lab.viewer().textContent.includes('First orbit'));
        return {ok:!window.evil};
    }`)

	step("a table stands beside its text, sorts without touching it and follows it", `async()=>{
        await lab.fresh();
        const tab=await lab.open('data/pass.csv');await lab.wait('the text',()=>tab.view);
        lab.command('html-preview');await lab.wait('the rows',()=>lab.all('.cs-table-row').length>5&&/3.?000/.test(lab.facts()));
        const drawn=lab.all('.cs-table-row').length, first=()=>[...lab.all('.cs-table-row')[0].children].map(cell=>cell.textContent);
        lab.get('[data-sort="1"]').click();await lab.wait('the order',()=>Number(first()[2].replace(/\D/g,''))<=1);
        const text=tab.view.state.doc.toString();
        const quoted=lab.all('.cs-table-row')[0].children[3].textContent;
        tab.view.dispatch({changes:{from:text.length,insert:'last,-5,"new, too"\n'}});
        await lab.wait('the new row in front',()=>first()[1]==='last');
        return {ok:drawn<120&&/^row \d+, quoted$/.test(quoted)&&text.startsWith('name,altitude')&&first()[3]==='new, too',drawn,quoted,first:first()};
    }`)

	step("a Markdown page shows tables, tasks, code in colours and pictures of the project, and keeps its place while somebody types", `async()=>{
        await lab.fresh();
        const tab=await lab.open('docs/page.md');await lab.wait('the text',()=>tab.view);
        lab.command('html-preview');await lab.wait('the page',()=>lab.page()?.querySelector('img')?.naturalWidth===480&&lab.page().querySelector('pre code span'));
        await lab.wait('its end',()=>/The end\./.test(lab.page().textContent));
        const page=lab.page(), scroller=page.closest('.cs-markdown');
        const shape=page.querySelectorAll('td').length===2&&getComputedStyle(page.querySelectorAll('td')[1]).textAlign==='right'&&page.querySelectorAll('input[type=checkbox]').length===2;
        page.querySelectorAll('input[type=checkbox]')[1].click();
        const ticked=tab.view.state.doc.line(6).text;
        const kept=[...page.querySelectorAll('p')].find(item=>item.textContent==='Paragraph 80 about a satellite.');
        scroller.dispatchEvent(new WheelEvent('wheel',{deltaY:900,bubbles:true}));scroller.scrollTop=1500;await new Promise(resolve=>setTimeout(resolve,400));
        const follows=tab.view.scrollDOM.scrollTop>300, before=scroller.scrollTop;
        const line=[...Array(tab.view.state.doc.lines)].findIndex((_,index)=>tab.view.state.doc.line(index+1).text.startsWith('Paragraph 90'))+1;
        let least=before;
        for(const letter of 'typed '){const at=tab.view.state.doc.line(line).from;tab.view.dispatch({changes:{from:at,insert:letter},userEvent:'input.type'});await new Promise(resolve=>setTimeout(resolve,60));least=Math.min(least,scroller.scrollTop);}
        await lab.wait('the word',()=>[...lab.page().querySelectorAll('p')].some(item=>/^ ?depyt/.test(item.textContent)));
        return {ok:shape&&ticked==='- [x] draw'&&follows&&least>before-60&&kept.isConnected&&lab.page()===page,shape,ticked,follows,before,least,same:kept.isConnected};
    }`)

	step("a link opens its file, and a name in the page the place", `async()=>{
        const page=lab.page(), scroller=page.closest('.cs-markdown');
        [...page.querySelectorAll('a')].find(link=>link.textContent==='the part').click();await new Promise(resolve=>setTimeout(resolve,200));
        const there=Math.abs(page.querySelector('h2').getBoundingClientRect().top-scroller.getBoundingClientRect().top)<scroller.clientHeight;
        [...page.querySelectorAll('a')].find(link=>link.textContent==='the router').click();
        await lab.wait('the file',()=>csState().openTabs[csState().activeTabIndex].path.endsWith('/internal/api/router.go'));
        return {ok:there};
    }`)

	step("tabs with a view and the page beside a text are there after a restart, and nothing of the old window stays", `async()=>{
        await lab.open('docs/page.md');await CodeStudioApp.saveCurrentFile();await lab.open('data/pass.csv');
        await lab.open('images/planet.png');await lab.wait('the picture',()=>/480/.test(lab.facts()));
        const names=()=>csState().openTabs.map(item=>(item.kind||'file')+' '+item.path.split('/').pop()).join();
        const before=names();
        codeStudioTest.closeWindow(csState().windowId);await lab.wait('the end of the window',()=>!CodeStudioApp.instances.size,15000);
        await lab.wait('no URL',()=>lab.urls.size===0);
        codeStudioTest.openApp('code-studio');await lab.wait('the tabs',()=>csState()?.phase==='ready'&&csState().openTabs.length===before.split(',').length,20000);
        await lab.wait('the picture again',()=>/480/.test(lab.facts()));
        const after=names();
        while(csState().openTabs.length)await CodeStudioApp.command('closeTab',[0,true],csState().windowId);
        return {ok:before===after&&before.includes('beside page.md')&&lab.urls.size===0,before,after,urls:lab.urls.size};
    }`)

	step("the timeline compares a version, brings it back as a step to undo, and a closed file through the server", `async()=>{
        lab.trees.local.versions=[];lab.sent=[];
        const tab=await lab.open('go.mod');await lab.wait('the editor',()=>tab.view);
        if(lab.get('[data-section="timeline"]').getAttribute('aria-expanded')!=='true')lab.get('[data-section="timeline"]').click();
        tab.view.dispatch({changes:{from:0,insert:'// second\n'}});await CodeStudioApp.saveCurrentFile();
        const row=kind=>lab.get('.cs-timeline-item[data-kind="'+kind+'"]');
        await lab.wait('two versions',()=>row('save')&&row('baseline'));
        row('baseline').click();await lab.wait('the difference',()=>csState().openTabs[csState().activeTabIndex].kind==='diff'&&lab.get('[data-editor]').textContent.includes('// second'));
        lab.command('history-restore');await lab.wait('the old text',()=>tab.view&&!tab.view.state.doc.toString().includes('second'));
        const open=tab.modified&&!lab.take('POST','history/restore').length;
        await lab.undo();await lab.wait('the text from before',()=>tab.view.state.doc.toString().startsWith('// second')&&!tab.modified);
        row('baseline').click();await lab.wait('the difference again',()=>csState().openTabs[csState().activeTabIndex].kind==='diff');
        await CodeStudioApp.command('closeTab',[csState().openTabs.indexOf(tab),true],csState().windowId);
        lab.command('history-restore');await lab.wait('the file on disk',()=>lab.text('go.mod')==='module orbit\n');
        return {ok:open&&lab.take('POST','history/restore').length===1,open};
    }`)

	step("the history of a file is deleted after a question, and a file without one says why", `async()=>{
        await lab.open('go.mod');await lab.wait('its versions',()=>lab.all('.cs-timeline-item[data-kind]:not([data-kind="commit"])').length>1);
        lab.command('history-delete');const asked=await lab.wait('the question',()=>document.querySelector('[data-choice]')?.closest('[role="alertdialog"],[role="dialog"]')?.textContent);
        lab.take('DELETE','history');document.querySelector('[data-choice="delete"]').click();
        await lab.wait('no version',()=>!lab.all('.cs-timeline-item[data-kind]:not([data-kind="commit"])').length);
        const sent=lab.take('DELETE','history');
        await lab.open('.env');const reason=await lab.wait('the reason',()=>{const note=lab.get('[data-files-section="timeline"] .cs-files-note:not([hidden])');const text=note?.querySelector('button').hidden&&note.firstElementChild.textContent;return text!==lab.word('codeStudio.timelineReading','Reading the versions\u2026')&&text;});
        return {ok:/go\.mod/.test(asked)&&sent.length===1&&sent[0].path==='/workspace/go.mod'&&reason===lab.word('codeStudio.keptSecret','The local history never keeps files that may hold passwords or keys.'),asked,sent,reason};
    }`)

	if asked := outside.taken(); len(asked) > 0 {
		t.Fatalf("something asked another server: %v", asked)
	}
	if errors := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str(); errors != "[]" {
		t.Fatalf("browser errors: %s", errors)
	}
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		page.MustEval(`async()=>{await lab.open('docs/page.md');await lab.wait('the text',()=>lab.tab('docs/page.md').view);lab.command('html-preview');await lab.wait('the page',()=>lab.page()?.querySelector('img')?.naturalWidth);}`)
		page.MustScreenshot(filepath.Join(dir, "viewers.png"))
	}
}
