package ui

import (
	"fmt"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

func verifyWriterShell(t *testing.T, page *rod.Page, dir string) {
	t.Helper()
	page.MustEval(`async()=>{await fixtureOpen('writer');window.writerWindow=[...aurora.state.windows.values()].at(-1);}`)
	page.Timeout(60 * time.Second).MustWait(`()=>WriterApp.instances.get(writerWindow.id)?.editor && document.querySelector('[data-loading]')?.hidden`)
	verifyWriterDocumentStart(t, page, page.MustEval(`()=>writerWindow.id`).Str())
	page.MustScreenshot(filepath.Join(dir, "writer-initial.png"))
	page.MustEval(`()=>aurora.toggleMaximizeWindow(writerWindow.id)`)
	page.MustEval(`async()=>{
        const app=WriterApp.instances.get(writerWindow.id),editor=app.editor;window.actualWriter=app;
        editor.exec({type:'paste',text:'',html:'<h1>Raum für gute Gedanken.</h1><p>Ein Dokument ist mehr als eine Sammlung von Wörtern. Es ist der Ort, an dem aus einer ersten Idee etwas Greifbares wird.</p><h2>Ein klarer Anfang</h2><p>Autor verbindet konzentriertes Schreiben mit den Werkzeugen, die du im richtigen Moment brauchst. Echte Seiten geben deinen Gedanken Struktur.</p><h2>Gemeinsam weiterdenken</h2><p>Kommentare halten Rückfragen direkt am Text. Vorschläge bleiben nachvollziehbar, bis du sie bewusst übernimmst.</p>'});
        const first=editor.findMatches('ersten Idee')[0];editor.selectMatch(first);const comment=editor.addComment('Hier können wir den Einstieg noch konkreter machen.','Alex');if(!comment.ok)throw Error(JSON.stringify(comment));
        const last=editor.surface.session.paragraphIds().at(-1),offset=editor.query({type:'paragraphs'}).at(-1).text.length;
        editor.exec({type:'setSelection',range:{anchor:{paragraphId:last,offset},head:{paragraphId:last,offset}}});
        editor.exec({type:'insertBreak',kind:'page'});editor.exec({type:'paste',text:'Die nächste Seite. Neue Perspektiven brauchen Raum.'});
        const heading=editor.surface.session.paragraphIds()[0];editor.exec({type:'setSelection',range:{anchor:{paragraphId:heading,offset:0},head:{paragraphId:heading,offset:0}}});
        editor.scrollToPage(1);await app.act('format');await app.session.save();
    }`)
	page.MustEval(`()=>{const win=writerWindow;aurora.toggleMaximizeWindow(win.id);Object.assign(win.element.style,{top:'100px',left:'100px',width:'1000px',height:'600px'});actualWriter.editor.setZoom(.8);}`)
	verifyWriterPointerFocus(t, page, page.MustEval(`()=>writerWindow.id`).Str(), "Ein Dokument")
	page.MustEval(`()=>aurora.toggleMaximizeWindow(writerWindow.id)`)
	for _, size := range [][2]int{{1920, 1080}, {1366, 768}, {390, 844}} {
		page.MustSetViewport(size[0], size[1], 1, size[0] < 821)
		if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: size[0] < 821}).Call(page); err != nil {
			t.Fatal(err)
		}
		for _, theme := range []string{"standard", "fruity-dark", "fruity-light"} {
			for _, density := range []string{"comfortable", "compact"} {
				page.MustEval(`async([theme,density])=>{
                    aurora.state.bootstrap.settings['appearance.density']=density;fixtureTheme(theme);
                    actualWriter.editor.setZoomMode({type:'fit',fit:'pageWidth',minZoom:.25,maxZoom:1});
                    actualWriter.editor.scrollToPage(1);
                    await new Promise(r=>setTimeout(r,150));
                    const menuBar=[...document.querySelectorAll('.vd-window-menubar')].find(x=>x.dataset.ownerWindow===writerWindow.id);
                    const menuIcons=[...menuBar.querySelectorAll('.vd-window-menu-icon:not(.empty)')];
                    if(!menuIcons.length || menuIcons.some(x=>x.querySelector('.vd-symbol-fallback') || !x.querySelector('.vd-mini-icon,.vd-mini-symbol,.vd-theme-icon')))throw Error('Writer menu contains missing icons or text placeholders: '+JSON.stringify(menuIcons.filter(x=>x.querySelector('.vd-symbol-fallback') || !x.querySelector('.vd-mini-icon,.vd-mini-symbol,.vd-theme-icon')).map(x=>x.outerHTML)));
                    if(document.querySelector('.writer-app').scrollWidth>document.querySelector('.writer-app').clientWidth+2)throw Error('Writer chrome overflows');
                    if(document.querySelector('[data-notice]')?.dataset.error==='true' && !document.querySelector('[data-notice]').hidden)throw Error(document.querySelector('[data-notice-text]').textContent);
                }`, []string{theme, density})
				name := fmt.Sprintf("writer-%s-%s-%dx%d", theme, density, size[0], size[1])
				page.MustScreenshot(filepath.Join(dir, name+".png"))
			}
		}
		if size[0] == 390 {
			verifyWriterCompactMenus(t, page)
		}
	}
	page.MustSetViewport(1366, 768, 1, false)
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: false}).Call(page); err != nil {
		t.Fatal(err)
	}
	for _, theme := range []string{"standard", "fruity-dark", "fruity-light"} {
		page.MustEval(`async theme=>{fixtureTheme(theme);if(!document.querySelector('[data-review]'))await actualWriter.act('review');actualWriter.editor.scrollToPage(1);await new Promise(r=>setTimeout(r,100));}`, theme)
		page.MustScreenshot(filepath.Join(dir, "writer-"+theme+"-review.png"))
		page.MustEval(`()=>document.querySelector('.vd-window-menubar[data-owner-window="'+writerWindow.id+'"] [data-window-menu="file"]').click()`)
		page.MustScreenshot(filepath.Join(dir, "writer-"+theme+"-file-menu.png"))
		page.MustEval(`()=>document.querySelector('.vd-window-menubar[data-owner-window="'+writerWindow.id+'"] [data-window-menu="file"]').click()`)
	}
	page.MustEval(`async()=>{
        await actualWriter.act('review');
        await actualWriter.act('replace');
        const query=document.querySelector('.writer-left [data-field="query"]');
        query.value='Raum';query.dispatchEvent(new Event('input',{bubbles:true}));
    }`)
	for _, width := range []int{1366, 390} {
		page.MustSetViewport(width, 844, 1, width == 390)
		if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: width == 390}).Call(page); err != nil {
			t.Fatal(err)
		}
		for _, theme := range []string{"standard", "fruity-light"} {
			page.MustEval(`async theme=>{
                fixtureTheme(theme);await new Promise(r=>setTimeout(r,200));
                const panel=document.querySelector('.writer-left'), results=panel.querySelector('[data-results]');
                if(results.children.length!==2 || results.clientHeight<60 || panel.scrollWidth>panel.clientWidth+1 ||
                   panel.getBoundingClientRect().right>innerWidth || !panel.querySelector('[data-replace]').open)
                    throw Error('Search panel layout '+JSON.stringify([panel.clientWidth,panel.scrollWidth,results.clientHeight,results.children.length]));
            }`, theme)
			page.MustScreenshot(filepath.Join(dir, fmt.Sprintf("writer-search-%s-%d.png", theme, width)))
		}
	}
	page.MustEval(`()=>document.querySelector('.writer-left [data-result="1"]').click()`)
	page.Timeout(5 * time.Second).MustWait(`()=>document.querySelector('.writer-left').hidden && actualWriter.editor.query({type:'selectedText'})==='Raum'`)
	page.MustEval(`async()=>{
        const win=writerWindow,id=win.id;
        let release;win.beforeClose=()=>new Promise(r=>release=r);
        const close=aurora.closeWindow(id);
        if(!aurora.state.windows.has(id) || win.closing)throw Error('Window closed before async guard');
        release(false);await close;
        if(!aurora.state.windows.has(id) || win.closing)throw Error('Cancelled close discarded window');
        win.beforeClose=async()=>true;await aurora.closeWindow(id);
        if(!win.closing && aurora.state.windows.has(id))throw Error('Approved close did not proceed');
    }`)
	page.Timeout(10 * time.Second).MustWait(`()=>!WriterApp.instances.has(writerWindow.id)`)
	if failures := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); failures != "[]" {
		t.Fatal(failures)
	}
}

func verifyWriterCompactMenus(t *testing.T, page *rod.Page) {
	t.Helper()
	page.MustSetViewport(390, 844, 1, true)
	checkPointer := func() {
		t.Helper()
		const menu = ".vd-window[data-app-id=writer] .vd-window-menu-compact"
		page.Timeout(5 * time.Second).MustElement(menu + " > .vd-window-menu-button").MustClick()
		group := page.Timeout(5 * time.Second).MustElement(menu + " > .vd-window-menu-popover > .vd-window-menu-submenu:last-child > .vd-window-menu-item")
		group.MustHover()
		if !group.MustEval(`async function() {
			await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
			const b=this.getBoundingClientRect();
			return this.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)) &&
				getComputedStyle(this.nextElementSibling).pointerEvents==='none';
		}`).Bool() {
			t.Fatal("Hovering Window exposed commands over the group button")
		}
		group.MustClick()
		page.Keyboard.MustType(input.Tab)
		if !group.MustEval(`function() {
			const command=this.nextElementSibling.querySelector('[data-menu-action]:enabled');
			const b=command.getBoundingClientRect();
			return this.getAttribute('aria-expanded')==='true' && document.activeElement===command &&
				command.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
		}`).Bool() {
			t.Fatal("First Window command is not reachable after explicit expansion")
		}
		page.Keyboard.MustType(input.Escape)
		page.Timeout(3 * time.Second).MustWait(`()=>document.activeElement.matches('.vd-window-menu-compact:not(.open) > [aria-expanded=false]')`)
		if group.MustEval(`function(){return getComputedStyle(this).visibility==='visible'}`).Bool() {
			t.Fatal("Closed menu still exposes its commands")
		}
		page.Keyboard.MustType(input.Enter, input.Tab, input.Enter, input.Tab)
		if !page.MustEval(`()=>document.activeElement.matches('.vd-window-menu-compact .vd-window-menu-submenu:first-child [data-menu-action]')`).Bool() {
			t.Fatal("Keyboard activation did not reach a File command")
		}
		page.Keyboard.MustType(input.Escape)
		page.Timeout(3 * time.Second).MustWait(`()=>document.activeElement.matches('.vd-window-menu-compact:not(.open) > [aria-expanded=false]')`)
	}
	checkCompactMenus := `async()=>{
        const bar=writerWindow.element.querySelector('.vd-window-menubar'),compact=bar?.querySelector(':scope > .vd-window-menu-compact');
        if(!compact||getComputedStyle(compact).display==='none')throw Error('All menus entry is missing at 390px');
        const original=[...bar.children].filter(menu=>!menu.classList.contains('vd-window-menu-compact'));
        if(original.length!==9||original.some(menu=>getComputedStyle(menu).display!=='none'))throw Error('The narrow titlebar should replace nine clipped labels with one menu entry: '+original.length);
        const compactButton=compact.querySelector('.vd-window-menu-button');
        if(compactButton.scrollWidth>compactButton.clientWidth+1)throw Error('All menus label is clipped');
        compactButton.click();
        const groups=[...compact.querySelectorAll(':scope > .vd-window-menu-popover > .vd-window-menu-submenu > .vd-window-menu-item')];
        const labels=groups.map(button=>button.querySelector(':scope > span:nth-child(2)')?.textContent.trim());
        const originals=original.map(menu=>menu.querySelector('.vd-window-menu-button').textContent.trim());
        if(groups.length!==9||JSON.stringify(labels)!==JSON.stringify(originals))throw Error('Compact menu lost full labels: '+JSON.stringify({labels,originals}));
        if(compact.querySelector(':scope > .vd-window-menu-popover').getBoundingClientRect().height<100)throw Error('Compact menu did not open');
        compactButton.focus();compactButton.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
        if(compact.classList.contains('open'))throw Error('Escape did not close the compact menu');
        compactButton.click();
        const fileGroup=groups[0].closest('.vd-window-menu-submenu');groups[0].focus();groups[0].click();
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const filePopover=fileGroup.querySelector(':scope > .vd-window-menu-popover');
        if(!filePopover||getComputedStyle(filePopover).pointerEvents!=='auto'||filePopover.getBoundingClientRect().width<100)throw Error('File submenu did not open');
        const pageSetup=[...filePopover.querySelectorAll('[data-menu-action]')].find(button=>button.dataset.menuAction.endsWith('/pageSetup'));
        if(!pageSetup)throw Error('File submenu has no routed Page setup action');
        pageSetup.click();
    }`
	checkPointer()
	page.MustEval(checkCompactMenus)
	page.Timeout(5 * time.Second).MustWait(`()=>document.querySelector('.vd-form-dialog')?.open`)
	page.MustElement(".vd-form-dialog [data-form-cancel]").MustClick()
	page.MustWait(`()=>!document.querySelector('.vd-form-dialog')`)
	page.MustEval(`async()=>{
        const win=writerWindow,wasMaximized=win.element.classList.contains('maximized');
        if(wasMaximized)aurora.toggleMaximizeWindow(win.id);
        Object.assign(win.element.style,{left:'10px',top:'20px',width:'360px',height:'600px'});
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    }`)
	checkPointer()
	page.MustEval(checkCompactMenus)
	page.MustEval(`()=>{if(!writerWindow.element.classList.contains('maximized'))aurora.toggleMaximizeWindow(writerWindow.id);}`)
}

// verifyWriterToolbarOverflow narrows the standalone Writer fixture and checks that
// low-priority groups move into the overflow popover instead of scrolling the bar.
func verifyWriterToolbarOverflow(t *testing.T, page *rod.Page) {
	t.Helper()
	page.MustEval(`async()=>{
        const host=document.getElementById('host'),wait=()=>new Promise(r=>setTimeout(r,300));
        const bar=document.querySelector('.writer-toolbar'),more=document.querySelector('[data-toolbar-more]'),overflow=document.querySelector('[data-toolbar-overflow]');
        const original=host.style.width;
        try {
            await wait();
            if(!more.hidden||overflow.children.length)throw Error('overflow in use although the bar fits');
            if(bar.querySelectorAll('[tabindex="0"]').length!==1)throw Error('the bar needs exactly one tab stop');
            if(!more.getAttribute('aria-controls')||more.getAttribute('aria-controls')!==overflow.id)throw Error('the More button does not control the popover');
            const key=(el,name,shiftKey)=>{const event=new KeyboardEvent('keydown',{key:name,shiftKey:!!shiftKey,bubbles:true,cancelable:true});el.dispatchEvent(event);return event;};
            // The size field keeps the caret keys; Tab steps on to the next control.
            const size=bar.querySelector('[data-slot="font.size"]'),bold=bar.querySelector('[data-slot="text.bold"]');
            bold.disabled=false;size.focus();
            if(key(size,'ArrowLeft').defaultPrevented||document.activeElement!==size)throw Error('ArrowLeft was taken from the size field');
            if(!key(size,'Tab').defaultPrevented||document.activeElement!==bold)throw Error('Tab in the size field did not step to the next control');
            if(key(bold,'Tab',true).defaultPrevented)throw Error('a button handled Shift+Tab itself');
            // A focused control that moves into the closed popover hands the focus to the More button.
            const bullets=bar.querySelector('[data-tool="bullets"]');
            bullets.focus();host.style.width='520px';await wait();
            if(!overflow.contains(bullets)||document.activeElement!==more)throw Error('focus was lost when its control moved into the popover');
            if(bar.scrollWidth>bar.clientWidth+1)throw Error('narrow toolbar still overflows: '+bar.scrollWidth+'>'+bar.clientWidth);
            if(more.hidden)throw Error('narrow toolbar has no overflow button');
            if(!bar.querySelector('[data-slot="font.size"]'))throw Error('the font group left the bar');
            if(!overflow.querySelector('[data-slot="text.color"]'))throw Error('the colour group did not move to the overflow');
            more.click();
            if(overflow.hidden||more.getAttribute('aria-expanded')!=='true')throw Error('overflow popover did not open');
            bar.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
            if(!overflow.hidden||document.activeElement!==more)throw Error('Escape did not close the overflow popover');
            const first=bar.querySelector('[data-tool="undo"]'),second=bar.querySelector('[data-tool="redo"]');
            for(const el of [first,second])el.disabled=false;
            first.focus();first.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
            if(document.activeElement!==second||second.tabIndex!==0||first.tabIndex!==-1)throw Error('ArrowRight did not move the tab stop');
            host.style.width=original;await wait();
            if(!more.hidden||overflow.children.length)throw Error('overflow not restored at full width');
        } finally { host.style.width=original; }
    }`)
}

// verifyWriterTableDialog inserts a table through the form dialog: the form refuses an
// invalid size, a valid one is answered as numbers and changes the document, and cancel
// answers null. The engine object may be frozen, so the check listens at the dialog.
func verifyWriterTableDialog(t *testing.T, page *rod.Page) {
	t.Helper()
	page.MustEval(`async()=>{
        const app=WriterApp.instances.get('test'),wait=ms=>new Promise(r=>setTimeout(r,ms));
        if(!document.querySelector('[data-panel-command="table_insert"]'))await app.act('insert');
        const open=AuraFormDialog.open;let answer;
        AuraFormDialog.open=options=>open(options).then(values=>(answer=values));
        try {
            const before=app.session.revision;
            document.querySelector('[data-panel-command="table_insert"]').click();await wait(150);
            const dialog=document.querySelector('dialog.vd-form-dialog');
            if(!dialog?.open)throw Error('table dialog did not open');
            const set=(id,value)=>{dialog.querySelector('[data-form-field="'+id+'"]').value=value;};
            set('rows','0');dialog.querySelector('[type=submit]').click();await wait(50);
            if(!dialog.open||answer!==undefined)throw Error('an invalid row count was accepted');
            set('rows','2');set('cols','4');dialog.querySelector('[type=submit]').click();await wait(300);
            if(document.querySelector('dialog.vd-form-dialog'))throw Error('table dialog stayed open');
            if(answer?.rows!==2||answer?.cols!==4)throw Error('table dialog answered '+JSON.stringify(answer));
            const notice=document.querySelector('[data-notice]');
            if(!notice.hidden&&notice.dataset.error==='true')throw Error(document.querySelector('[data-notice-text]').textContent);
            if(app.session.revision===before)throw Error('no table was inserted');
            const fragments=document.querySelectorAll('.docx-table-fragment'),newest=fragments[fragments.length-1];
            if(!newest||newest.querySelectorAll('.docx-table-row').length!==2||newest.querySelectorAll('.docx-table-cell').length!==8)throw Error('the inserted table is not 2 rows by 4 columns');
            document.querySelector('[data-panel-command="table_insert"]').click();await wait(150);
            document.querySelector('dialog.vd-form-dialog [data-form-cancel]').click();await wait(100);
            if(document.querySelector('dialog.vd-form-dialog')||answer!==null)throw Error('cancel did not close the dialog with null');
            // Leave the document as it was for the checks and screenshots that follow.
            app.editor.exec({type:'undo'});await wait(200);
            if(document.querySelector('.docx-table-fragment'))throw Error('undo left the inserted table in the document');
        } finally { AuraFormDialog.open=open; }
    }`)
}

// verifyWriterUndoStart checks that the document a user sees after New, after a template and
// after an import is the start of the undo history: blank documents stay clean until the user
// edits, Undo is unavailable before that, and no Undo can change the paper size or template.
func verifyWriterUndoStart(t *testing.T, page *rod.Page) {
	t.Helper()
	page.MustEval(`async()=>{
        const wait=ms=>new Promise(r=>setTimeout(r,ms));
        const check=(label,editor)=>{
            const s=editor.snapshot();
            if(s.canUndo!==false || s.pageSetup.pageWidthTwips!==11906 || s.pageSetup.pageHeightTwips!==16838)
                throw Error(label+': undo history or paper size is wrong: '+JSON.stringify({canUndo:s.canUndo,pageSetup:s.pageSetup}));
        };
        const app=WriterApp.instances.get('test');
        await app.act('blank');await wait(200);
        let editor=WriterApp.instances.get('test').editor;
        check('blank',editor);
        if(app.session.dirty!==false)throw Error('blank: an untouched new document must stay clean');
        const undo=document.querySelector('[data-tool="undo"]');
        if(!undo || undo.disabled!==true)throw Error('blank: the undo control must be disabled: '+(undo?undo.outerHTML.slice(0,200):'missing'));
        await app.act('report');await wait(200);
        editor=WriterApp.instances.get('test').editor;
        check('report',editor);
        const text=editor.surface.session.bodyText(),paragraphs=JSON.stringify(editor.query({type:'paragraphs'}));
        if(!text.includes('Report') || !text.includes('Summary'))throw Error('report: template text is missing: '+JSON.stringify(text.slice(0,200)));
        const style=editor.query({type:'paragraphs'})[0].styleId;
        if(style!=='Title')throw Error('report: first paragraph lost its heading style: '+JSON.stringify(style));
        const pasted=editor.exec({type:'paste',text:'Draft '});
        if(!pasted.ok)throw Error('paste failed: '+JSON.stringify(pasted));
        if(editor.snapshot().canUndo!==true || editor.surface.session.bodyText()===text)
            throw Error('a user edit must be undoable: '+JSON.stringify({canUndo:editor.snapshot().canUndo}));
        editor.exec({type:'undo'});
        if(editor.surface.session.bodyText()!==text || JSON.stringify(editor.query({type:'paragraphs'}))!==paragraphs)
            throw Error('undo did not restore the template exactly: '+JSON.stringify(editor.surface.session.bodyText().slice(0,200)));
        check('after undo',editor);
        const host=document.createElement('div');host.id='undo-import-host';host.style.cssText='position:absolute;left:20px;top:20px;width:800px;height:600px';
        document.body.appendChild(host);
        WriterApp.render(host,'undo-import',{...writerContext,path:'Documents/import.md'});
    }`)
	page.Timeout(20 * time.Second).MustWait(`()=>!!WriterApp.instances.get('undo-import')?.editor && document.querySelector('#undo-import-host [data-loading]').hidden`)
	page.MustEval(`()=>{
        const editor=WriterApp.instances.get('undo-import').editor,s=editor.snapshot();
        if(s.canUndo!==false || s.pageSetup.pageWidthTwips!==11906 || s.pageSetup.pageHeightTwips!==16838)
            throw Error('import: undo history or paper size is wrong: '+JSON.stringify({canUndo:s.canUndo,pageSetup:s.pageSetup}));
        const text=editor.surface.session.bodyText();
        if(!text.includes('Imported heading') || !(editor.getOutline().length>0))
            throw Error('import: content or outline is missing: '+JSON.stringify({text:text.slice(0,200),outline:editor.getOutline().length}));
        WriterApp.dispose('undo-import');document.getElementById('undo-import-host').remove();
    }`)
}
