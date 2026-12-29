package ui

import (
	"archive/zip"
	"aurago/internal/office"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

func TestDesktopWriterAppBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	bin, ok := browserExecutable()
	if !ok {
		t.Fatal("Chrome or Edge required")
	}
	var mu sync.Mutex
	files := map[string][]byte{}
	versions := map[string]int{}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.Dir(".")))
	mux.HandleFunc("/api/desktop/office/document", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		path := r.URL.Query().Get("path")
		if path == "Documents/import.md" && r.Method == "GET" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{"document": map[string]string{"text": "# Imported heading\n\nOriginal Markdown remains untouched."}})
			return
		}
		if r.Method == "PUT" {
			expected := fmt.Sprintf("\"%d\"", versions[path])
			if (versions[path] > 0 && r.Header.Get("If-Match") != expected) || (versions[path] == 0 && r.Header.Get("If-None-Match") != "*") {
				http.Error(w, "Conflict", 412)
				return
			}
			files[path], _ = io.ReadAll(r.Body)
			versions[path]++
		}
		if versions[path] == 0 {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("ETag", fmt.Sprintf("\"%d\"", versions[path]))
		if r.Method == "GET" {
			w.Write(files[path])
			return
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, "{}")
	})
	mux.HandleFunc("/api/desktop/office/assist", func(w http.ResponseWriter, r *http.Request) {
		var body map[string]interface{}
		json.NewDecoder(r.Body).Decode(&body)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{"replacement": "A clear, considered proposal.", "source_revision": body["source_revision"]})
	})
	// This fixture has no PDF renderer: Download as PDF falls back to the print dialog. Like the server it reads
	// the page first; an answer to a half-sent upload reaches the browser as a network failure.
	mux.HandleFunc("/api/desktop/office/pdf", func(w http.ResponseWriter, r *http.Request) {
		io.Copy(io.Discard, r.Body)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusServiceUnavailable)
		fmt.Fprint(w, `{"error":"pdf_unavailable"}`)
	})
	mux.HandleFunc("/writer-app-fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		fmt.Fprint(w, `<!doctype html><html lang="en"><head><meta charset="utf-8">
<link rel="stylesheet" href="/js/vendor/writer/engine.css"><link rel="stylesheet" href="/css/desktop-app-writer.css">
<style>html,body{margin:0;height:100%;font-family:system-ui}body{--vd-text:#e4e8f0;--vd-theme-app-bg:#141922;--vd-theme-panel-bg:#1b202a;--vd-theme-chrome-bg:#1d2430;--vd-theme-control-bg:#252d3a;--vd-theme-border:#ffffff1a;--vd-theme-muted:#a7b1c3;--vd-accent:#9abfff}body[data-fruity-mode=light]{--vd-text:#212b3c;--vd-theme-app-bg:#e2e7ee;--vd-theme-panel-bg:#e5e9ef;--vd-theme-chrome-bg:#d7dfe9;--vd-theme-control-bg:#f8fafc;--vd-theme-border:#65748c40;--vd-theme-muted:#536279;--vd-accent:#2169bd}#host{height:100%}</style></head><body class="desktop-body" data-theme="default"><div id="host"></div>
<script src="/js/vendor/purify.min.js"></script><script src="/js/vendor/marked.min.js"></script><script src="/js/desktop/apps/writer-session.js"></script><script src="/js/desktop/apps/writer-layout.js"></script><script src="/js/desktop/apps/writer-templates.js"></script><script src="/js/desktop/apps/writer-pdf.js"></script><script src="/js/desktop/apps/writer-objects.js"></script><script src="/js/desktop/apps/writer-commands.js"></script><script src="/js/desktop/shared/form-dialog.js"></script><script src="/js/desktop/apps/writer-toolbar.js"></script><script src="/js/desktop/apps/writer-dialogs.js"></script><script src="/js/desktop/apps/writer-menus.js"></script><script src="/js/desktop/apps/writer-context.js"></script><script src="/js/desktop/apps/writer-panels.js"></script><script src="/js/desktop/apps/writer.js"></script>
<script src="/js/desktop/core/print-runtime.js"></script>
<script>window.ready=(async()=>{const language=new URL(location.href).searchParams.get('lang')||'en';document.documentElement.lang=language;const labels=await(await fetch('/lang/desktop/'+language+'.json')).json();window.writerContext={t:(key,params)=>String(labels[key]||key).replace(/\{\{(\w+)\}\}/g,(_,x)=>params?.[x]??''),promptDialog:async(title,value)=>window.promptAnswer??value,confirmDialog:async()=>true,setWindowBeforeClose:(id,fn)=>window.closeGuard=fn,setWindowMenus:(id,menus)=>window.menus=menus,showContextMenu:(x,y,items)=>{window.contextMenu={x,y,items};},saveFileDialog:async()=>({path:'Documents/copy.docx'}),openFileDialog:async()=>({path:WriterApp.instances.get('test').path})};WriterApp.render(document.getElementById('host'),'test',writerContext);})();</script></body></html>`)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	launch := launcher.New().Bin(bin).Headless(true).NoSandbox(true)
	browser := rod.New().ControlURL(launch.MustLaunch()).MustConnect()
	defer launch.Cleanup()
	defer browser.Close()
	page := browser.MustPage(srv.URL + "/writer-app-fixture").Timeout(120 * time.Second)
	defer page.Close()
	page.MustSetViewport(1366, 768, 1, false)
	page.MustWaitLoad()
	page.Timeout(90 * time.Second).MustWait(`()=>WriterApp.instances.get('test')?.editor && !document.querySelector('[data-loading]').offsetHeight`)
	verifyWriterDocumentStart(t, page, "test")
	verifyWriterClickRevealsClippedCaret(t, page, "test")
	page.MustEval(`async()=>{
  const app=WriterApp.instances.get('test'),url='/api/desktop/office/document?representation=docx&path='+encodeURIComponent(app.path);
  await new Promise(resolve=>setTimeout(resolve,1100));
  if(app.session.dirty)throw Error('A new blank document became dirty during startup');
  const before=await fetch(url);if(before.status!==404)throw Error('A blank document was written without user input: '+before.status);
  await app.act('save');
  const after=await fetch(url);if(!after.ok)throw Error('Explicit Save did not create the blank document: '+after.status);
  const blankPath=app.path,blankEditor=app.editor;
  await app.act('open');
  if(app.path!==blankPath||app.editor===blankEditor||app.session.dirty||app.editor.surface.session.bodyText().trim())throw Error('A saved blank document did not reopen cleanly');
  const firstEdit=app.editor.exec({type:'paste',text:'First edit in a loaded blank document'});
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(!firstEdit.ok||!app.session.dirty)throw Error('The first edit in a loaded blank document was not marked dirty');
  await app.act('save');
  if(app.session.dirty)throw Error('Saving the first edit did not clear the dirty state');
  const editedEditor=app.editor;
  await app.act('open');
  if(app.editor===editedEditor||app.session.dirty||!app.editor.surface.session.bodyText().includes('First edit in a loaded blank document'))throw Error('Saving the first edit did not persist it through reopen');
 }`)
	verifyWriterUndoStart(t, page)
	page.MustEval(`async()=>await WriterApp.instances.get('test').act('report')`)
	verifyWriterDocumentStart(t, page, "test")
	verifyWriterNavigation(t, page)
	verifyWriterDocumentStart(t, page, "test")
	verifyWriterPointerFocus(t, page, "test", "")
	verifyWriterToolbarOverflow(t, page)
	verifyWriterTableDialog(t, page)
	verifyWriterDialogs(t, page)
	verifyWriterActions(t, page)
	verifyWriterMenus(t, page)
	verifyWriterContext(t, page)
	verifyWriterLayout(t, page)
	result := page.MustEval(`async()=>{
        const app=WriterApp.instances.get('test'),editor=app.editor;
        const run=c=>{const r=editor.exec(c);if(!r.ok)throw Error(JSON.stringify({c,r}));return r;};
        run({type:'paste',text:'',html:'<h1>A thoughtful place to write.</h1><p>Every good idea deserves room to grow. Autor brings your words, feedback and ideas together in a calm workspace.</p><h2>Clarity, one page at a time</h2><p>Work with genuine document pages, thoughtful typography and focused tools.</p>'});
        editor.selectMatch(editor.findMatches('Every good idea')[0]);
        const size=document.querySelector('[data-slot="font.size"]');
        for(const points of [12,11.5,1,200]) {
            const before=editor.snapshot().formatting.fontSizePt;
            size.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));size.focus();size.value=String(points);
            size.dispatchEvent(new Event('change',{bubbles:true}));size.blur();
            await new Promise(r=>setTimeout(r,100));
            if(editor.snapshot().formatting.fontSizePt!==points)throw Error('Font size in points was not applied: '+points);
            if(size.disabled || Number(size.value)!==points)throw Error('Font size control lost its value or became disabled');
            if(!document.querySelector('[data-notice]').hidden)throw Error(document.querySelector('[data-notice-text]').textContent);
            run({type:'undo'});if(editor.snapshot().formatting.fontSizePt!==before)throw Error('Font size undo failed');
        }
        for(const invalid of ['',0,200.5,11.25]) {
            const before=editor.snapshot().formatting.fontSizePt,revision=app.session.revision;
            size.focus();size.value=String(invalid);size.dispatchEvent(new Event('change',{bubbles:true}));size.blur();
            if(editor.snapshot().formatting.fontSizePt!==before || app.session.revision!==revision)throw Error('Invalid font size changed the document');
            if(!document.querySelector('[data-notice]').hidden)throw Error('Invalid font size reached the editor');
        }
        const ids=editor.surface.session.paragraphIds();const last=ids[ids.length-1];
        run({type:'setSelection',range:{anchor:{paragraphId:last,offset:editor.query({type:'paragraphs'}).at(-1).text.length},head:{paragraphId:last,offset:editor.query({type:'paragraphs'}).at(-1).text.length}}});
        run({type:'insertBreak',kind:'page'});
        run({type:'paste',text:'The next chapter begins here.'});
        if(editor.getTotalPages()<2)throw Error('No real page break');
        run({type:'selectAll'});
        const bold=editor.exec({type:'toggleMark',mark:'bold'});if(!bold.ok)throw Error(JSON.stringify(bold));
        run({type:'undo'});
        const comment=editor.addComment('The introduction is ready for review.');if(!comment.ok)throw Error(JSON.stringify(comment));
        await app.act('format');editor.scrollToPage(1);await new Promise(r=>setTimeout(r,250));
        return {pages:editor.getTotalPages(),text:editor.surface.session.bodyText(),pageClasses:[...document.querySelectorAll('[data-editor] [class]')].slice(0,12).map(x=>x.className),setup:editor.snapshot().pageSetup,selection:editor.surface.state().selection};
    }`).JSON("", "")
	t.Log(result)
	verifyWriterPointerFocus(t, page, "test", "Every")
	verifyWriterCaretVisibleAfterResize(t, page, "test")
	// Keyboard caret reveal must still reach the end after pointer focus.
	for _, kind := range []proto.InputDispatchKeyEventType{"keyDown", "keyUp"} {
		if err := (proto.InputDispatchKeyEvent{Type: kind, Key: "End", Code: "End", Modifiers: 2, WindowsVirtualKeyCode: 35}).Call(page); err != nil {
			t.Fatal(err)
		}
	}
	page.MustWait(`()=>document.querySelector('[data-scroll]').scrollTop>0 && WriterApp.instances.get('test').editor.surface.state().selection.head.paragraphId===WriterApp.instances.get('test').editor.surface.session.paragraphIds().at(-1)`)
	drag := page.MustEval(`async()=>{
        const scroll=document.querySelector('[data-scroll]');scroll.scrollTop=0;await new Promise(r=>setTimeout(r,100));
        const line=[...document.querySelectorAll('[data-editor] .layout-line')].find(x=>x.textContent.includes('Every')),rect=line.getBoundingClientRect();
        return {x:rect.left+5,y:rect.top+rect.height/2,bottom:scroll.getBoundingClientRect().bottom-2};
    }`)
	page.Mouse.MustMoveTo(drag.Get("x").Num(), drag.Get("y").Num()).MustDown(proto.InputMouseButtonLeft)
	page.Mouse.MustMoveTo(drag.Get("x").Num()+100, drag.Get("y").Num())
	page.MustWait(`()=>WriterApp.instances.get('test').editor.query({type:'selectedText'}).length>0`)
	page.Mouse.MustMoveTo(drag.Get("x").Num()+100, drag.Get("bottom").Num())
	page.MustWait(`()=>document.querySelector('[data-scroll]').scrollTop>20`)
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	page.MustEval(`()=>{const editor=WriterApp.instances.get('test').editor;editor.selectMatch(editor.findMatches('Every good idea')[0]);editor.scrollToPage(1);}`)
	os.MkdirAll("../reports/autor", 0755)
	for _, variant := range []string{"default-dark", "fruity-dark", "fruity-light"} {
		bits := strings.Split(variant, "-")
		page.MustEval(`(theme,mode)=>{document.body.dataset.theme=theme;document.body.dataset.fruityMode=mode}`, bits[0], bits[1])
		page.MustScreenshot("../reports/autor/" + variant + "-format.png")
	}
	page.MustEval(`async()=>await WriterApp.instances.get('test').act('review')`)
	page.MustScreenshot("../reports/autor/fruity-light-review.png")

	page.MustEval(`async()=>{
        const app=WriterApp.instances.get('test'),editor=app.editor;
        await app.session.save();if(app.session.dirty)throw Error('Save stayed dirty');
        editor.selectMatch(editor.findMatches('Every good idea')[0]);await app.act('assist');
        document.querySelector('[data-panel-command="ai_generate"]').click();
        await new Promise(r=>setTimeout(r,500));
        if(!document.querySelector('[data-panel-command="ai_apply"]'))throw Error(JSON.stringify({text:editor.query({type:'selectedText'}),panel:document.querySelector('[data-right]').innerHTML,notice:document.querySelector('[data-notice]').textContent}));
        const n=document.querySelector('[data-notice]');if(n && !n.hidden && n.dataset.error==='true')throw Error(n.textContent);
    }`)
	page.Timeout(15 * time.Second).MustWait(`()=>!!document.querySelector('[data-panel-command="ai_apply"]')`)
	page.MustEval(`()=>{
        const editor=WriterApp.instances.get('test').editor,before=editor.surface.session.bodyText();
        document.querySelector('[data-panel-command="ai_apply"]').click();
        if(!editor.surface.session.bodyText().includes('A clear, considered proposal.'))throw Error('AI suggestion was not applied');
        editor.exec({type:'undo'});if(editor.surface.session.bodyText()!==before)throw Error('AI application was not one undo step');
        document.querySelector('[data-panel-command="ai_generate"]').click();
    }`)
	page.Timeout(15 * time.Second).MustWait(`()=>!!document.querySelector('[data-panel-command="ai_apply"]')`)
	page.MustEval(`()=>WriterApp.instances.get('test').editor.exec({type:'paste',text:'A changed sentence.'})`)
	page.Timeout(5 * time.Second).MustWait(`()=>document.querySelector('[data-panel-command="ai_apply"]').disabled`)
	page.MustEval(`()=>{
        const editor=WriterApp.instances.get('test').editor,last=editor.surface.session.paragraphIds().at(-1),offset=editor.query({type:'paragraphs'}).at(-1).text.length;
        editor.exec({type:'setSelection',range:{anchor:{paragraphId:last,offset},head:{paragraphId:last,offset}}});editor.surface.focus();window.beforeKeyboardInput=editor.surface.session.bodyText();
    }`)
	if err := (proto.InputInsertText{Text: " Grüße — café — Ελληνικά — Кириллица"}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.Timeout(5 * time.Second).MustWait(`()=>WriterApp.instances.get('test').editor.surface.session.bodyText().includes('Grüße — café — Ελληνικά — Кириллица')`)
	if err := (proto.InputDispatchKeyEvent{Type: "keyDown", Key: "z", Code: "KeyZ", Modifiers: 2, WindowsVirtualKeyCode: 90}).Call(page); err != nil {
		t.Fatal(err)
	}
	if err := (proto.InputDispatchKeyEvent{Type: "keyUp", Key: "z", Code: "KeyZ", WindowsVirtualKeyCode: 90}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.Timeout(5 * time.Second).MustWait(`()=>WriterApp.instances.get('test').editor.surface.session.bodyText()===beforeKeyboardInput`)
	page.MustEval(`async()=>{
        const app=WriterApp.instances.get('test');await app.session.save();
        const host=document.createElement('div');host.id='second-host';host.style.cssText='position:absolute;left:20px;top:20px;width:800px;height:600px';
        document.body.appendChild(host);WriterApp.render(host,'second',{...writerContext,path:app.path});
    }`)
	page.Timeout(20 * time.Second).MustWait(`()=>WriterApp.instances.get('second')?.editor && document.querySelector('#second-host [data-loading]').hidden`)
	verifyWriterDocumentStart(t, page, "second")
	page.MustEval(`async()=>{
        const first=WriterApp.instances.get('test'),second=WriterApp.instances.get('second');
        first.editor.exec({type:'paste',text:'First window edit'});await first.session.save();
        second.editor.exec({type:'paste',text:'Second window edit'});
        let conflict=false;try{await second.session.save();}catch(error){conflict=error.status===412;}
        if(!conflict || !second.session.dirty || !second.editor.surface.session.bodyText().includes('Second window edit'))throw Error('Second-instance conflict lost edits');
        await second.act('saveAs');if(second.path!=='Documents/copy.docx')throw Error('Conflict copy was not saved');
        WriterApp.dispose('second');document.getElementById('second-host').remove();
        const host=document.createElement('div');host.id='readonly-host';document.body.appendChild(host);
        WriterApp.render(host,'readonly',{...writerContext,path:first.path,readonly:true});
    }`)
	page.Timeout(20 * time.Second).MustWait(`()=>!!WriterApp.instances.get('readonly')?.editor`)
	page.MustEval(`()=>{
        const app=WriterApp.instances.get('readonly');
        if(app.editor.exec({type:'paste',text:'must not write'}).ok || app.session.dirty)throw Error('Readonly writer accepted edits');
        WriterApp.dispose('readonly');document.getElementById('readonly-host').remove();
        const host=document.createElement('div');host.id='import-host';document.body.appendChild(host);
        WriterApp.render(host,'import',{...writerContext,path:'Documents/import.md',readonly:true});
    }`)
	page.Timeout(20 * time.Second).MustWait(`()=>!!WriterApp.instances.get('import')?.editor && document.querySelector('#import-host [data-loading]').hidden`)
	page.MustEval(`()=>{
        const app=WriterApp.instances.get('import');
        app.act('search');
        const host=document.getElementById('import-host'),query=host.querySelector('[data-field="query"]');
        query.value='heading';query.dispatchEvent(new Event('input',{bubbles:true}));
        if(!host.querySelector('[data-result] mark') || host.querySelector('[data-replace]') || !host.querySelector('[data-goal]').hidden)
            throw Error('Read-only documents must offer navigation without editing controls');
        if(!app.editor.surface.session.bodyText().includes('Imported heading') || !app.editor.getOutline().length || app.session.dirty)throw Error('Readonly Markdown import was blank or lost structure: '+JSON.stringify({text:app.editor.surface.session.bodyText(),outline:app.editor.getOutline(),styles:app.editor.getDocumentStyles().map(x=>[x.styleId,x.name]),dirty:app.session.dirty}));
        WriterApp.dispose('import');document.getElementById('import-host').remove();
    }`)
	page.MustEval(`async()=>{
        const canvas=document.createElement('canvas');canvas.width=64;canvas.height=48;canvas.getContext('2d').fillRect(0,0,64,48);
        const blob=await new Promise(r=>canvas.toBlob(r,'image/png')),transfer=new DataTransfer();transfer.items.add(new File([blob],'example.png',{type:'image/png'}));
        const input=document.querySelector('[data-image]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    }`)
	page.Timeout(10 * time.Second).MustWait(`()=>[...WriterApp.instances.get('test').editor.surface.session.currentPackage().partBytes.keys()].some(x=>x.includes('/media/'))`)
	page.MustEval(`async()=>{
        const observer=new MutationObserver(records=>{for(const r of records)for(const frame of r.addedNodes)if(frame.tagName==='IFRAME'){
            const hook=()=>{frame.contentWindow.print=()=>{
                window.printProbe={pages:frame.contentDocument.querySelectorAll('.docx-page').length,text:frame.contentDocument.body.innerText,html:frame.contentDocument.documentElement.outerHTML,title:document.title,frameTitle:frame.contentDocument.title};window.printFonts=[...frame.contentDocument.fonts];
            };};hook();frame.addEventListener('load',hook);
        }});
        observer.observe(document.body,{childList:true});
        const app=WriterApp.instances.get('test'),editor=app.editor;
        // A landscape section after the portrait pages: every printed page must keep its own format.
        const last=editor.surface.session.paragraphIds().at(-1),end={paragraphId:last,offset:editor.query({type:'paragraphs'}).at(-1).text.length};
        for(const command of [{type:'setSelection',range:{anchor:end,head:end}},{type:'insertBreak',kind:'section'},{type:'paste',text:'Landscape section'},{type:'setPageSetup',orientation:'landscape',scope:'section'}]) {
            const result=editor.exec(command);if(!result.ok)throw Error(JSON.stringify({command,result}));
        }
        window.titleBeforePrint=document.title;
        const name=app.path.split('/').pop().replace(/\.docx$/,''),labels=await(await fetch('/lang/desktop/en.json')).json();
        // Without a renderer on the server, Download as PDF is the same print job with a hint about the destination
        // and the document's name.
        await app.act('pdf');
        if(!window.printProbe)throw Error('Download as PDF printed nothing: '+document.querySelector('[data-notice]').textContent);
        if(document.querySelector('[data-notice-text]').textContent!==labels['desktop.writer_pdf_hint'])throw Error('Download as PDF says '+document.querySelector('[data-notice-text]').textContent);
        if(printProbe.title!==name||printProbe.frameTitle!==name)throw Error('the print job is named '+JSON.stringify({title:printProbe.title,frameTitle:printProbe.frameTitle,name}));
        window.printProbe=null;
        await app.act('print');observer.disconnect();
        // A page painted on its own only gets a placeholder for a picture; the print carries the decoded one.
        if(window.printProbe && (/docx-drawing-placeholder/.test(printProbe.html) || !/<img[^>]+src="data:image\/png/.test(printProbe.html)))throw Error('the printed pages lack the picture');
        if(!window.printProbe || printProbe.pages!==editor.getTotalPages() || printProbe.pages!==3 || !printProbe.text.includes('First window edit') || !printProbe.text.includes('Landscape section'))throw Error('Print did not capture all current pages: '+JSON.stringify({pages:window.printProbe?.pages,total:editor.getTotalPages()})+'; notice: '+document.querySelector('[data-notice]').textContent);
    }`)

	page.MustEval(`async()=>{
        WriterApp.dispose('test');
        if(document.title!==window.titleBeforePrint)throw Error('printing left the page title at '+document.title);
        const html=printProbe.html,faces=printFonts;
        document.open();document.write('<!doctype html>'+html);document.close();
        for(const face of faces)document.fonts.add(face);
        await document.fonts.ready;
    }`)
	pdf, err := (proto.PagePrintToPDF{PrintBackground: true, PreferCSSPageSize: true}).Call(page)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile("../reports/autor/print.pdf", pdf.Data, 0644); err != nil {
		t.Fatal(err)
	}
	if pages := bytes.Count(pdf.Data, []byte("/Type /Page\n")); pages != 3 {
		t.Fatalf("Printed PDF has %d pages instead of 3", pages)
	}
	// Two portrait pages and the landscape section, each in its own format.
	portrait, landscape := 0, 0
	for _, box := range regexp.MustCompile(`/MediaBox \[0 0 ([0-9.]+) ([0-9.]+)\]`).FindAllSubmatch(pdf.Data, -1) {
		width, _ := strconv.ParseFloat(string(box[1]), 64)
		height, _ := strconv.ParseFloat(string(box[2]), 64)
		if width > height {
			landscape++
		} else {
			portrait++
		}
	}
	if portrait != 2 || landscape != 1 {
		t.Fatalf("Printed PDF has %d portrait and %d landscape pages instead of 2 and 1", portrait, landscape)
	}
	// After the full English workflow, reload the same fixture in German and verify the live accessible name.
	page.MustNavigate(srv.URL + "/writer-app-fixture?lang=de")
	page.MustWaitLoad()
	page.Timeout(90 * time.Second).MustWait(`()=>WriterApp.instances.get('test')?.editor && !document.querySelector('[data-loading]').offsetHeight`)
	verifyWriterDocumentStart(t, page, "test")
	page.MustEval(`async()=>{
        const app=WriterApp.instances.get('test'),result=app.editor.exec({type:'paste',text:'Text for the accessible label regression'});
        if(!result.ok)throw Error('Could not edit the German Writer document');
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    }`)
	verifyWriterContentName(t, page, "test")
	page.MustSetViewport(820, 620, 1, false)
	page.MustEval(`async()=>await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
	verifyWriterContentName(t, page, "test")
}

func writerLongDocument(t *testing.T) []byte {
	t.Helper()
	base, err := office.EncodeDOCX(office.Document{Text: "Reference"})
	if err != nil {
		t.Fatal(err)
	}
	parts, err := office.ReadDOCXParts(base)
	if err != nil {
		t.Fatal(err)
	}
	var body strings.Builder
	body.WriteString(`<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>`)
	for i := 1; i <= 100; i++ {
		pageBreak := ""
		if i > 1 {
			pageBreak = "<w:pageBreakBefore/>"
		}
		fmt.Fprintf(&body, `<w:p><w:pPr>%s</w:pPr><w:r><w:rPr><w:rFonts w:ascii="Uninstalled Reference Font" w:hAnsi="Uninstalled Reference Font"/><w:lang w:val="de-DE"/></w:rPr><w:t>Reference page %d. Grüße, café, Ελληνικά, Кириллица.</w:t></w:r></w:p>`, pageBreak, i)
	}
	body.WriteString(`<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr></w:body></w:document>`)
	parts["word/document.xml"] = []byte(body.String())
	parts["customXml/preserved.xml"] = []byte("<preserved>unchanged metadata</preserved>")
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, data := range parts {
		w, e := zw.Create(name)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = w.Write(data); e != nil {
			t.Fatal(e)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestDesktopWriterEngineBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	bin, ok := browserExecutable()
	if !ok {
		t.Fatal("Chrome or Edge required")
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.Dir(".")))
	longDocument := writerLongDocument(t)
	mux.HandleFunc("/writer-long.docx", func(w http.ResponseWriter, r *http.Request) { w.Write(longDocument) })
	mux.HandleFunc("/writer-fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		fmt.Fprint(w, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/js/vendor/writer/engine.css"><div class="docx-editor__scroll-container" style="height:850px;overflow:auto"><div id="editor" class="docx-editor"></div></div>`)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	launch := launcher.New().Bin(bin).Headless(true).NoSandbox(true)
	browser := rod.New().ControlURL(launch.MustLaunch()).MustConnect()
	defer launch.Cleanup()
	defer browser.Close()
	page := browser.MustPage(srv.URL + "/writer-fixture")
	defer page.Close()
	page.MustWaitLoad()
	result := page.Timeout(90*time.Second).MustEval(`async()=>{
        const lib = await import('/js/vendor/writer/engine.js');
        window.writerEngine = lib;
        const fonts = await lib.defaultFonts();
        if(fonts.failures.length) throw Error(JSON.stringify(fonts.failures));
        const editor=window.writerProbe=lib.createDocxEditor({container:document.getElementById('editor'),document:'blank',fonts,author:'Autor Test',modules:[lib.reviewModule]});
        await document.fonts.ready;
        const run=command=>{const result=editor.exec(command);if(!result.ok)throw Error(JSON.stringify({command,result}));return result};
        run({type:'paste',text:'First paragraph.\nSecond paragraph.'});
        run({type:'setPageSetup',pageWidth:11906,pageHeight:16838,marginTop:1417,marginBottom:1417,marginLeft:1417,marginRight:1417});
        run({type:'selectAll'});
        const comment=editor.addComment('Review comment');if(!comment.ok)throw Error(JSON.stringify(comment));
        run({type:'setEditingMode',mode:'suggesting'});
        run({type:'paste',text:' Tracked text'});
        const review=editor.getReviewItems({placement:false});
        if(!review.some(x=>x.kind==='comment')||!review.some(x=>x.kind==='revision'))throw Error('Missing review: '+JSON.stringify(review));
        const bytes=await editor.save();
        const pages=editor.snapshot().page.total;
        editor.load(bytes);
        if(editor.getReviewItems({placement:false}).length!==review.length)throw Error('Review round-trip lost items');

        const probes=[];
        for(const commands of [
            [{type:'paste',text:'Footnote anchor.'},{type:'insertNote',noteKind:'footnote'},{type:'paste',text:'This is a footnote.'}],
            [{type:'insertTable',rows:2,cols:2},{type:'insertRow',where:'below'},{type:'insertColumn',where:'right'},{type:'setCellFill',color:{kind:'hex',value:'DDEEFF'}},{type:'setTableBorders',scope:'all',spec:{style:'single',size:4,color:{kind:'hex',value:'64748B'}}}],
            [{type:'editHeaderFooter',position:'footer'},{type:'insertPageField',field:'PAGE_X_OF_Y'},{type:'exitHeaderFooter'}],
            [{type:'paste',text:'Review text'},{type:'selectAll'},{type:'setEditingMode',mode:'suggesting'},{type:'toggleMark',mark:'bold'},{type:'paste',text:'Revised text'}]
        ]) {
            editor.load('blank');run({type:'setEditingMode',mode:'editing'});
            for(const command of commands)run(command);
            for(const item of editor.getReviewItems({placement:false}).filter(x=>x.kind==='revision')){
                const result=editor.acceptReviewItem(item.key);if(!result.ok)throw Error(JSON.stringify({result,item}));
            }
            const saved=await editor.save();editor.load(saved);
            if(commands.some(x=>x.type==='insertNote')) {
                if(!editor.surface.session.currentPackage().partBytes.has('/word/footnotes.xml') || !document.getElementById('editor').textContent.includes('This is a footnote.'))throw Error('Footnote did not survive or render');
            }
            probes.push({commands:commands.map(x=>x.type),bytes:saved.byteLength,pages:editor.getTotalPages()});
        }

        editor.load('blank');run({type:'setEditingMode',mode:'editing'});run({type:'insertTable',rows:2,cols:2});

        run({type:'paste',text:'Table review anchor'});run({type:'selectAll'});
        const tableComment=editor.addComment('Keep table comment');if(!tableComment.ok)throw Error(JSON.stringify(tableComment));
        const nodes=(n,name)=>[...(n.localName===name?[n]:[]),...(n.children || []).flatMap(x=>nodes(x,name))];
        let table=nodes(editor.surface.session.part().root,'tbl')[0];
        const cells=table.children.filter(x=>x.localName==='tr').flatMap(row=>row.children.filter(x=>x.localName==='tc'));
        editor.surface.setCellSelection({kind:'cells',tableId:table.id,cellIds:cells.map(x=>x.id),rows:{from:0,to:1},columns:{from:0,to:1},text:{anchor:{paragraphId:nodes(cells[0],'p')[0].id,offset:0},head:{paragraphId:nodes(cells[1],'p')[0].id,offset:0}}});
        const merged=lib.tableCommand(editor,{type:'mergeCells'});if(!merged.ok)throw Error(JSON.stringify({merged,selected:editor.getSelectedTable()}));
        table=nodes(editor.surface.session.part().root,'tbl')[0];
        if(table.children.find(x=>x.localName==='tr').children.filter(x=>x.localName==='tc').length!==1)throw Error('Cells did not merge');
        run({type:'undo'});
        table=nodes(editor.surface.session.part().root,'tbl')[0];
        if(table.children.find(x=>x.localName==='tr').children.filter(x=>x.localName==='tc').length!==2)throw Error('Merge undo did not restore cells');
        run({type:'redo'});
        const first=nodes(nodes(editor.surface.session.part().root,'tbl')[0],'p')[0];
        run({type:'setSelection',range:{anchor:{paragraphId:first.id,offset:0},head:{paragraphId:first.id,offset:0}}});
        const split=lib.tableCommand(editor,{type:'splitCell',rows:1,cols:2});if(!split.ok)throw Error(JSON.stringify(split));
        if(nodes(nodes(editor.surface.session.part().root,'tbl')[0],'tc').length!==4)throw Error('Vertical merge did not split back into cells');
        const tableRoundTrip=await editor.save();editor.load(tableRoundTrip);
        if(!editor.getReviewItems({placement:false}).some(x=>x.text==='Keep table comment'))throw Error('Table operation lost comment');
        const tableExtra={merged,split};editor.destroy();
        return {pages,bytes:bytes.byteLength,review:review.length,fonts:fonts.sources.length,probes,tableExtra};
    }`).JSON("", "")
	t.Logf("Native DOCX engine: %s", result)

	t.Log(page.Timeout(90*time.Second).MustEval(`async()=>{
        const lib=await import('/js/vendor/writer/engine.js'), base=await lib.defaultFonts();
        const bytes=await(await fetch('/writer-long.docx')).arrayBuffer(),resources=lib.documentResources(bytes,base);
        if(resources.language!=='de-DE' || !resources.substitutions.some(x=>x.includes('Uninstalled Reference Font')))throw Error('Font/language inspection failed');
        document.getElementById('editor').replaceChildren();
        const start=performance.now(),long=lib.createDocxEditor({container:document.getElementById('editor'),document:bytes,fonts:resources.fonts,modules:[lib.reviewModule]});
        await long.save();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const openMs=performance.now()-start;
        if(long.getTotalPages()!==100)throw Error('Expected 100 pages, got '+long.getTotalPages());
        long.scrollToPage(90);await new Promise(r=>setTimeout(r,100));
        const current=long.getCurrentPage('viewport'),materialized=document.querySelectorAll('.docx-page[data-materialized="true"]').length;
        if(Math.abs(current-90)>1 || materialized>12)throw Error(JSON.stringify({current,materialized}));
        const last=long.surface.session.paragraphIds().at(-1),editStart=performance.now();
        long.exec({type:'setSelection',range:{anchor:{paragraphId:last,offset:0},head:{paragraphId:last,offset:0}}});
        const edit=long.exec({type:'paste',text:'Edited '});if(!edit.ok)throw Error(JSON.stringify(edit));
        const editMs=performance.now()-editStart,saved=await long.save();long.load(saved);
        const preserved=long.surface.session.currentPackage().partBytes.get('/customXml/preserved.xml');
        if(new TextDecoder().decode(preserved)!=='<preserved>unchanged metadata</preserved>')throw Error('Unknown package part lost');
        if(long.getTotalPages()!==100)throw Error('Round-trip changed pagination');
        const output=document.createElement('div');document.body.appendChild(output);
        lib.paintSemanticLayout(output,long.surface.layout(),{scale:96/72});
        if(output.querySelectorAll('.docx-page').length!==100 || !output.textContent.includes('Reference page 100'))throw Error('Long-document output truncated');
        if(openMs>15000 || editMs>2000)throw Error('Long document unresponsive: '+JSON.stringify({openMs,editMs}));
        output.remove();long.destroy();return {pages:100,current,materialized,openMs:Math.round(openMs),editMs:Math.round(editMs)};
    }`).JSON("", ""))
}

func verifyWriterDocumentStart(t *testing.T, page *rod.Page, instanceID string) {
	t.Helper()
	page.MustEval(`async id=>{
        await new Promise(resolve=>setTimeout(resolve,150));
        const editor=WriterApp.instances.get(id).editor,root=document.querySelector('[data-writer="'+id+'"]'),scroll=root.querySelector('[data-scroll]');
        const selection=editor.surface.state().selection,first=editor.surface.session.paragraphIds()[0];
        const mount=root.querySelector('[data-editor]');
        if(scroll.scrollTop>1 || selection.anchor.paragraphId!==first || selection.anchor.offset!==0 || selection.head.paragraphId!==first || selection.head.offset!==0 || !mount.contains(document.activeElement))
            throw Error('Writer did not open ready to type at the start: '+JSON.stringify({scrollTop:scroll.scrollTop,selection,first,active:document.activeElement.outerHTML.slice(0,200)}));
    }`, instanceID)
	verifyWriterContentName(t, page, instanceID)
}

func verifyWriterClickRevealsClippedCaret(t *testing.T, page *rod.Page, instanceID string) {
	t.Helper()
	page.MustSetViewport(1280, 720, 1, false)
	setup := page.MustEval(`async id=>{
        const editor=WriterApp.instances.get(id).editor,root=document.querySelector('[data-writer="'+id+'"]'),scroll=root.querySelector('[data-scroll]'),mount=root.querySelector('[data-editor]');
        const first=editor.surface.session.paragraphIds()[0],start={paragraphId:first,offset:0},selected=editor.exec({type:'setSelection',range:{anchor:start,head:start}});
        if(!selected.ok)throw Error(JSON.stringify(selected));editor.focus();
        const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));await nextFrame();await nextFrame();
        const line=mount.querySelector('.layout-line'),page=root.querySelector('.docx-page');
        if(!line||!page)throw Error('the blank DOCX has no layout line or page');
        const viewport=scroll.getBoundingClientRect(),initial=line.getBoundingClientRect();
        scroll.scrollTop+=initial.top-(viewport.top+scroll.clientTop-32);
        await nextFrame();await nextFrame();
        const clipped=line.getBoundingClientRect(),bounds=scroll.getBoundingClientRect();
        if(clipped.bottom>=bounds.top+scroll.clientTop)throw Error('the first line did not scroll above the viewport: '+JSON.stringify({clippedTop:clipped.top,clippedBottom:clipped.bottom,viewportTop:bounds.top+scroll.clientTop,scrollTop:scroll.scrollTop}));
        const x=635,y=413,hit=document.elementFromPoint(x,y);
        if(!hit||!mount.contains(hit))throw Error('the native pointer target is outside the visible document page: '+JSON.stringify({x,y,hit:hit?.outerHTML?.slice(0,120),scroll:scroll.getBoundingClientRect().toJSON()}));
        return {x,y,scrollTop:scroll.scrollTop,lineTop:clipped.top,lineBottom:clipped.bottom,viewportTop:bounds.top+scroll.clientTop,viewportBottom:bounds.bottom};
    }`, instanceID)
	if setup.Get("scrollTop").Num() <= 0 {
		t.Fatalf("Writer fixture did not scroll the first line above its viewport: %s", setup.JSON("", ""))
	}
	page.Mouse.MustMoveTo(setup.Get("x").Num(), setup.Get("y").Num()).MustClick(proto.InputMouseButtonLeft)
	result := page.Timeout(5*time.Second).MustEval(`async id=>{
        const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve)),root=document.querySelector('[data-writer="'+id+'"]'),editor=WriterApp.instances.get(id).editor,scroll=root.querySelector('[data-scroll]'),mount=root.querySelector('[data-editor]');
        const point=()=>{const active=window.getSelection(),node=active?.focusNode?.nodeType===Node.ELEMENT_NODE?active.focusNode:active?.focusNode?.parentElement,line=node?.closest?.('.layout-line'),bounds=scroll.getBoundingClientRect(),rect=line?.getBoundingClientRect();return {caret:!!active?.focusNode&&mount.contains(active.focusNode),collapsed:!!active?.isCollapsed,top:rect?.top??null,bottom:rect?.bottom??null,viewportTop:bounds.top+scroll.clientTop,viewportBottom:bounds.bottom,scrollTop:scroll.scrollTop,first:editor.surface.session.paragraphIds()[0],selection:editor.surface.state().selection};};
        let previous=null,stable=0,after=null;
        for(let frame=0;frame<120;frame++){await nextFrame();after=point();if(previous&&['top','bottom','viewportTop','viewportBottom','scrollTop'].every(key=>Math.abs(after[key]-previous[key])<=0.25))stable++;else stable=0;if(stable>=2)break;previous=after;}
        const selection=after.selection,atStart=selection.anchor.paragraphId===after.first&&selection.anchor.offset===0&&selection.head.paragraphId===after.first&&selection.head.offset===0;
        return {...after,stable:stable>=2,atStart};
    }`, instanceID)
	if !result.Get("caret").Bool() || !result.Get("collapsed").Bool() || !result.Get("atStart").Bool() || !result.Get("stable").Bool() || result.Get("top").Num() < result.Get("viewportTop").Num()+2 || result.Get("bottom").Num() > result.Get("viewportBottom").Num()-2 {
		t.Fatalf("Writer caret remained clipped after a native pointer click: before=%s after=%s", setup.JSON("", ""), result.JSON("", ""))
	}
	page.MustSetViewport(1366, 768, 1, false)
	page.MustEval(`id=>{const root=document.querySelector('[data-writer="'+id+'"]'),editor=WriterApp.instances.get(id).editor;root.querySelector('[data-scroll]').scrollTop=0;editor.focus();}`, instanceID)
}

func verifyWriterContentName(t *testing.T, page *rod.Page, instanceID string) {
	t.Helper()
	page.MustEval(`id=>{
        const root=document.querySelector('[data-writer="'+id+'"]'),mount=root?.querySelector('[data-editor]');
        const textbox=mount?.querySelector('.docx-pages[role="textbox"][contenteditable="true"]');
        const mountLabel=mount?.getAttribute('aria-label'),textboxLabel=textbox?.getAttribute('aria-label');
        const expected=window.I18N?.['desktop.writer_content']
            ?? window.fixtureWords?.['desktop.writer_content']
            ?? window.i18n?.t?.('desktop.writer_content')
            ?? window.t?.('desktop.writer_content')
            ?? window.writerContext?.t?.('desktop.writer_content');
        if(!expected||mountLabel!==expected||textboxLabel!==expected)
            throw Error('Writer content accessible names did not match the current locale: '+JSON.stringify({mountLabel,textboxLabel,expected}));
    }`, instanceID)
}

func verifyWriterPointerFocus(t *testing.T, page *rod.Page, instanceID, needle string) {
	t.Helper()
	for _, nearEdge := range []bool{false, true} {
		page.MustElement("[data-slot='font.size']").MustClick()
		point := page.MustEval(`async(id,needle,nearEdge)=>{
            const editor=WriterApp.instances.get(id).editor,scroll=document.querySelector('[data-scroll]');
            scroll.scrollTop=0;await new Promise(r=>setTimeout(r,100));
            const line=[...document.querySelectorAll('[data-editor] .layout-line')].find(x=>x.textContent.includes(needle));
            const rect=line.getBoundingClientRect(),style=scroll.style.cssText;
            // Put the clicked line just inside a small viewport: caret reveal used
            // to move even an empty document by 38px on pointer release.
            if(nearEdge){scroll.style.flex='none';scroll.style.height=(rect.bottom-scroll.getBoundingClientRect().top+6)+'px';}
            window.focusProbe={editor,line,scroll,style,top:line.getBoundingClientRect().top};
            return {x:rect.left+(nearEdge?80:45),y:rect.top+rect.height/2};
        }`, instanceID, needle, nearEdge)
		page.Mouse.MustMoveTo(point.Get("x").Num(), point.Get("y").Num()).MustClick(proto.InputMouseButtonLeft)
		result := page.MustEval(`async()=>{
            await new Promise(r=>setTimeout(r,100));
            const {editor,line,scroll,style,top}=focusProbe,selection=editor.surface.state().selection;
            const result={shift:line.getBoundingClientRect().top-top,scroll:scroll.scrollTop,focused:!!document.activeElement.closest('[data-editor]'),
                collapsed:selection.anchor.paragraphId===selection.head.paragraphId && selection.anchor.offset===selection.head.offset};
            scroll.style.cssText=style;scroll.scrollTop=0;delete window.focusProbe;
            return result;
        }`)
		if shift := result.Get("shift").Num(); shift < -1 || shift > 1 || result.Get("scroll").Num() != 0 || !result.Get("focused").Bool() || !result.Get("collapsed").Bool() {
			t.Fatalf("Pointer focus moved text or lost the caret (near edge %v): %s", nearEdge, result.JSON("", ""))
		}
	}
}

func verifyWriterCaretVisibleAfterResize(t *testing.T, page *rod.Page, instanceID string) {
	t.Helper()
	page.MustEval(`async id=>{
        const app=WriterApp.instances.get(id),editor=app.editor,root=document.querySelector('[data-writer="'+id+'"]'),scroll=root.querySelector('[data-scroll]');
        const first=editor.surface.session.paragraphIds()[0],start={paragraphId:first,offset:0};
        const selected=editor.exec({type:'setSelection',range:{anchor:start,head:start}});if(!selected.ok)throw Error(JSON.stringify(selected));
        editor.focus();
        window.writerCaretVisibilityProbe={id,scrollTop:scroll.scrollTop,root,scroll,editor};
    }`, instanceID)
	pressKey := func(key, code string, virtualKey, modifiers int) {
		t.Helper()
		for _, kind := range []proto.InputDispatchKeyEventType{"keyDown", "keyUp"} {
			if err := (proto.InputDispatchKeyEvent{Type: kind, Key: key, Code: code, Modifiers: modifiers, WindowsVirtualKeyCode: virtualKey}).Call(page); err != nil {
				t.Fatal(err)
			}
		}
	}
	pressKey("Home", "Home", 36, 2)
	settleWriterCaret := `async trigger=>{
        const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
        const probe=window.writerCaretVisibilityProbe,editor=WriterApp.instances.get(probe.id).editor,root=document.querySelector('[data-writer="'+probe.id+'"]'),scroll=root.querySelector('[data-scroll]'),mount=root.querySelector('[data-editor]'),first=editor.surface.session.paragraphIds()[0];
        const point=()=>{
            const active=window.getSelection();if(!active?.focusNode||!mount.contains(active.focusNode))throw Error('the document caret is not in the editor');
            const node=active.focusNode.nodeType===Node.ELEMENT_NODE?active.focusNode:active.focusNode.parentElement,line=node?.closest?.('.layout-line');
            if(!line)throw Error('the active line has no layout box');
            const bounds=scroll.getBoundingClientRect(),lineBounds=line.getBoundingClientRect();
            return {top:lineBounds.top,bottom:lineBounds.bottom,viewportTop:bounds.top+scroll.clientTop,viewportBottom:bounds.bottom,scrollTop:scroll.scrollTop,zoom:editor.getZoom(),devicePixelRatio};
        };
        await nextFrame();await nextFrame();
        const trace=[];let previous=null,stable=0,after=null;
        for(let frame=0;frame<120;frame++){
            after=point();trace.push(after);
            const same=previous&&['top','bottom','viewportTop','viewportBottom','scrollTop','zoom','devicePixelRatio'].every(key=>Math.abs(after[key]-previous[key])<=0.25);
            stable=same?stable+1:0;
            if(stable>=2)break;
            previous=after;await nextFrame();
        }
        const selection=editor.surface.state().selection;
        const result={after,trace:trace.slice(-8),frames:trace.length,stable:stable>=2,atDocumentStart:selection.anchor.paragraphId===first&&selection.anchor.offset===0&&selection.head.paragraphId===first&&selection.head.offset===0,width:innerWidth,height:innerHeight};
        if(!result.stable||!result.atDocumentStart||after.top<after.viewportTop+2||after.bottom>after.viewportBottom-2)throw Error('caret visibility failed after '+trigger+': '+JSON.stringify(result));
        return result;
    }`
	for _, size := range []struct{ width, height int }{{1280, 720}, {1280, 600}, {1366, 768}} {
		clipped := page.MustEval(`async()=>{
            const probe=window.writerCaretVisibilityProbe,editor=WriterApp.instances.get(probe.id).editor,root=document.querySelector('[data-writer="'+probe.id+'"]');
            const scroll=root.querySelector('[data-scroll]'),mount=root.querySelector('[data-editor]'),first=editor.surface.session.paragraphIds()[0],selection=editor.surface.state().selection;
            if(selection.anchor.paragraphId!==first||selection.anchor.offset!==0||selection.head.paragraphId!==first||selection.head.offset!==0)throw Error('Ctrl+Home did not select the start of the first paragraph');
            editor.focus();
            const point=()=>{
                const active=window.getSelection();if(!active?.focusNode||!mount.contains(active.focusNode))throw Error('the document caret is not in the editor');
                const node=active.focusNode.nodeType===Node.ELEMENT_NODE?active.focusNode:active.focusNode.parentElement,line=node?.closest?.('.layout-line');
                if(!line)throw Error('the active line has no layout box');
                const bounds=scroll.getBoundingClientRect(),lineBounds=line.getBoundingClientRect();
                return {top:lineBounds.top,bottom:lineBounds.bottom,viewportTop:bounds.top+scroll.clientTop,viewportBottom:bounds.bottom,scrollTop:scroll.scrollTop,zoom:editor.getZoom(),devicePixelRatio};
            };
            const before=point();
            scroll.scrollTop+=before.top-(before.viewportTop-10);
			return {before,clipped:point(),height:innerHeight,width:innerWidth};
		}`)
		if clipped.Get("clipped").Get("top").Num() >= clipped.Get("clipped").Get("viewportTop").Num() {
			t.Fatalf("Writer fixture did not put the first line above its viewport before resize to %dx%d: %s", size.width, size.height, clipped.JSON("", ""))
		}
		page.MustSetViewport(size.width, size.height, 1, false)
		resize := page.MustEval(settleWriterCaret, "real viewport resize")
		if resize.Get("width").Int() != size.width || resize.Get("height").Int() != size.height {
			t.Fatalf("Writer viewport did not reach %dx%d: %s", size.width, size.height, resize.JSON("", ""))
		}
		keyboardClip := page.MustEval(`()=>{
            const probe=window.writerCaretVisibilityProbe,editor=probe.editor,scroll=probe.root.querySelector('[data-scroll]'),mount=probe.root.querySelector('[data-editor]'),active=window.getSelection();
            const node=active.focusNode.nodeType===Node.ELEMENT_NODE?active.focusNode:active.focusNode.parentElement,line=node.closest('.layout-line'),bounds=scroll.getBoundingClientRect(),rect=line.getBoundingClientRect();
            const before={top:rect.top,viewportTop:bounds.top+scroll.clientTop};scroll.scrollTop+=before.top-(before.viewportTop-10);
            return {before,clippedTop:line.getBoundingClientRect().top,viewportTop:bounds.top+scroll.clientTop};
        }`)
		if keyboardClip.Get("clippedTop").Num() >= keyboardClip.Get("viewportTop").Num() {
			t.Fatalf("Writer fixture did not clip the caret before the real key probe at %dx%d: %s", size.width, size.height, keyboardClip.JSON("", ""))
		}
		pressKey("Home", "Home", 36, 0)
		_ = page.MustEval(settleWriterCaret, "real Home key")
	}
	guard := page.MustEval(`async()=>{
        const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve)),probe=window.writerCaretVisibilityProbe,root=document.querySelector('[data-writer="'+probe.id+'"]'),scroll=root.querySelector('[data-scroll]');
        const active=window.getSelection(),node=active.focusNode.nodeType===Node.ELEMENT_NODE?active.focusNode:active.focusNode.parentElement,line=node.closest('.layout-line'),bounds=scroll.getBoundingClientRect();
        const before=scroll.scrollTop,delta=Math.max(8,line.getBoundingClientRect().top-(bounds.top+scroll.clientTop)+12);root.dispatchEvent(new KeyboardEvent('keyup',{bubbles:true}));scroll.scrollTop=before+delta;const expected=scroll.scrollTop;
        await nextFrame();await nextFrame();await nextFrame();
        return {before,delta,expected,actual:scroll.scrollTop,lineTop:line.getBoundingClientRect().top,viewportTop:bounds.top+scroll.clientTop};
    }`)
	if math.Abs(guard.Get("expected").Num()-guard.Get("actual").Num()) > 0.75 {
		t.Fatalf("Writer caret reveal overrode a newer manual scroll: %s", guard.JSON("", ""))
	}
	page.MustSetViewport(1366, 768, 1, false)
	page.MustEval(`async()=>{
        const probe=window.writerCaretVisibilityProbe,editor=WriterApp.instances.get(probe.id).editor,scroll=document.querySelector('[data-writer="'+probe.id+'"] [data-scroll]');
        scroll.scrollTop=probe.scrollTop;editor.focus();delete window.writerCaretVisibilityProbe;
    }`)
}

func TestDesktopWriterAppBrowserFileOps(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	bin, ok := browserExecutable()
	if !ok {
		t.Fatal("Chrome or Edge required")
	}
	var mu sync.Mutex
	files := map[string][]byte{
		"Documents/taken.docx": []byte("taken"),
		"Documents/other.docx": []byte("other"),
	}
	versions := map[string]int{
		"Documents/taken.docx": 1,
		"Documents/other.docx": 1,
	}
	var traces []map[string]any
	var failNext bool
	var racePuts int
	record := func(method, rawURL, ifMatch, ifNone, etag string, status int, oldPath, newPath string) {
		mu.Lock()
		defer mu.Unlock()
		traces = append(traces, map[string]any{
			"method": method, "url": rawURL, "ifMatch": ifMatch, "ifNone": ifNone,
			"etag": etag, "status": status, "old": oldPath, "new": newPath,
		})
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.Dir(".")))
	mux.HandleFunc("/test/traces", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		snapshot := append([]map[string]any(nil), traces...)
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(snapshot)
	})
	mux.HandleFunc("/test/fail-next", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method", http.StatusMethodNotAllowed)
			return
		}
		mu.Lock()
		failNext = true
		mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("/api/desktop/file", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Old string `json:"old_path"`
			New string `json:"new_path"`
		}
		json.NewDecoder(r.Body).Decode(&body)
		ifNone := r.Header.Get("If-None-Match")
		status := http.StatusNoContent
		mu.Lock()
		switch {
		case r.Method != http.MethodPatch || ifNone != "*":
			status = http.StatusPreconditionRequired
		case files[body.New] != nil:
			status = http.StatusPreconditionFailed
		case files[body.Old] == nil:
			status = http.StatusNotFound
		default:
			files[body.New] = files[body.Old]
			delete(files, body.Old)
			versions[body.New] = versions[body.Old]
			delete(versions, body.Old)
		}
		mu.Unlock()
		record("PATCH", r.URL.RequestURI(), r.Header.Get("If-Match"), ifNone, "", status, body.Old, body.New)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		if status != http.StatusNoContent {
			fmt.Fprintf(w, `{"error":"file_%d"}`, status)
		}
	})
	mux.HandleFunc("/api/desktop/office/document", func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Query().Get("path")
		ifMatch := r.Header.Get("If-Match")
		ifNone := r.Header.Get("If-None-Match")
		var uploaded []byte
		if r.Method == http.MethodPut {
			uploaded, _ = io.ReadAll(r.Body)
		}
		mu.Lock()
		status := http.StatusOK
		etag := ""
		var payload []byte
		switch {
		case r.Method == http.MethodPut && failNext:
			failNext = false
			status = http.StatusPreconditionFailed
		case r.Method == http.MethodPut && path == "Documents/race.docx" && racePuts == 0:
			racePuts++
			status = http.StatusPreconditionFailed
		case r.Method == http.MethodPut && ((versions[path] > 0 && ifMatch != fmt.Sprintf("\"%d\"", versions[path])) || (versions[path] == 0 && ifNone != "*")):
			status = http.StatusPreconditionFailed
		case r.Method == http.MethodPut:
			files[path] = uploaded
			versions[path]++
			etag = fmt.Sprintf("\"%d\"", versions[path])
		case versions[path] == 0:
			status = http.StatusNotFound
		default:
			etag = fmt.Sprintf("\"%d\"", versions[path])
			payload = append([]byte(nil), files[path]...)
		}
		mu.Unlock()
		record(r.Method, r.URL.RequestURI(), ifMatch, ifNone, etag, status, "", "")
		if status == http.StatusNotFound {
			http.NotFound(w, r)
			return
		}
		if etag != "" {
			w.Header().Set("ETag", etag)
		}
		if status != http.StatusOK {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			fmt.Fprint(w, `{"error":"conflict"}`)
			return
		}
		if r.Method == http.MethodGet {
			w.Write(payload)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, "{}")
	})
	mux.HandleFunc("/api/desktop/files", func(w http.ResponseWriter, r *http.Request) {
		folder := r.URL.Query().Get("path") + "/"
		mu.Lock()
		var names []string
		for name := range files {
			if strings.HasPrefix(name, folder) && !strings.Contains(name[len(folder):], "/") {
				names = append(names, name)
			}
		}
		mu.Unlock()
		// Like the server, the fixture refuses a folder that does not exist.
		if len(names) == 0 {
			http.Error(w, `{"error":"list desktop files"}`, http.StatusBadRequest)
			return
		}
		sort.Strings(names)
		list := make([]map[string]string, 0, len(names))
		for _, name := range names {
			list = append(list, map[string]string{"name": name[len(folder):], "path": name, "type": "file"})
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"status": "ok", "files": list})
	})
	// The PDF endpoint of the fixture keeps the last page it was sent and answers like the server: 409 for an
	// existing file without overwrite, 503 while /test/pdf-down is on.
	var pdfDown bool
	var pdfPage string
	mux.HandleFunc("/api/desktop/office/pdf", func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		target, overwrite := r.URL.Query().Get("path"), r.URL.Query().Get("overwrite") == "1"
		mu.Lock()
		defer mu.Unlock()
		status, code := http.StatusOK, ""
		if _, exists := files[target]; pdfDown {
			status, code = http.StatusServiceUnavailable, "pdf_unavailable"
		} else if target != "" && exists && !overwrite {
			status, code = http.StatusConflict, "pdf_exists"
		}
		traces = append(traces, map[string]any{"method": "PDF", "url": r.URL.String(), "status": status, "bytes": len(body)})
		if status != http.StatusOK {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			fmt.Fprintf(w, `{"error":%q}`, code)
			return
		}
		pdfPage = string(body)
		if target == "" {
			w.Header().Set("Content-Type", "application/pdf")
			w.Write([]byte("%PDF-1.7 fixture"))
			return
		}
		files[target] = []byte("%PDF-1.7 fixture")
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"status":"ok","path":%q}`, target)
	})
	mux.HandleFunc("/test/pdf-down", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		pdfDown = r.URL.Query().Get("on") == "1"
		mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("/test/pdf-page", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		fmt.Fprint(w, pdfPage)
	})
	mux.HandleFunc("/writer-file-ops-fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		fmt.Fprint(w, `<!doctype html><html lang="en"><head><meta charset="utf-8">
<link rel="stylesheet" href="/js/vendor/writer/engine.css"><link rel="stylesheet" href="/css/desktop-app-writer.css">
<style>html,body{margin:0;height:100%;font-family:system-ui}#host{height:100%}</style></head><body class="desktop-body"><div id="host"></div>
<script src="/js/vendor/purify.min.js"></script><script src="/js/vendor/marked.min.js"></script><script src="/js/desktop/apps/writer-session.js"></script><script src="/js/desktop/apps/writer-layout.js"></script><script src="/js/desktop/apps/writer-templates.js"></script><script src="/js/desktop/apps/writer-pdf.js"></script><script src="/js/desktop/apps/writer-objects.js"></script><script src="/js/desktop/apps/writer-commands.js"></script><script src="/js/desktop/shared/form-dialog.js"></script><script src="/js/desktop/apps/writer-toolbar.js"></script><script src="/js/desktop/apps/writer-dialogs.js"></script><script src="/js/desktop/apps/writer-menus.js"></script><script src="/js/desktop/apps/writer-context.js"></script><script src="/js/desktop/apps/writer-panels.js"></script><script src="/js/desktop/apps/writer.js"></script>
<script src="/js/desktop/core/print-runtime.js"></script>
<script>window.afterFileChanges=[];window.ready=(async()=>{const labels=await(await fetch('/lang/desktop/en.json')).json();window.writerContext={t:(key,params)=>String(labels[key]||key).replace(/\{\{(\w+)\}\}/g,(_,x)=>params?.[x]??''),promptDialog:async(title,value)=>window.promptAnswer??value,confirmDialog:async()=>window.confirmAnswer!==false,setWindowBeforeClose:()=>{},setWindowMenus:(id,menus)=>window.menus=menus,recentFiles:()=>window.recent||[],recordRecentFile:(path,appId)=>{window.recent=[{path,appId},...(window.recent||[]).filter(entry=>entry.path!==path)];},forgetRecentFile:path=>{window.recent=(window.recent||[]).filter(entry=>entry.path!==path);},saveFileDialog:async()=>({path:window.saveTarget}),afterFileChange:async path=>window.afterFileChanges.push(path),openFileDialog:async()=>({path:'Documents/other.docx'})};WriterApp.render(document.getElementById('host'),'test',writerContext);})();</script></body></html>`)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	launch := launcher.New().Bin(bin).Headless(true).NoSandbox(true)
	browser := rod.New().ControlURL(launch.MustLaunch()).MustConnect()
	defer launch.Cleanup()
	defer browser.Close()
	page := browser.MustPage(srv.URL + "/writer-file-ops-fixture").Timeout(120 * time.Second)
	defer page.Close()
	page.MustSetViewport(1366, 768, 1, false)
	page.MustWaitLoad()
	page.MustWait(`()=>WriterApp.instances.get('test')?.editor && !document.querySelector('[data-loading]').offsetHeight`)
	page.MustEval(`async()=>{
        const app=WriterApp.instances.get('test');
        const traces=async()=>await (await fetch('/test/traces')).json();
        const notice=()=>document.querySelector('[data-notice]');
        const run=command=>{const result=app.editor.exec(command);if(!result.ok)throw Error(JSON.stringify(result));};
        if(app.session.dirty)await app.session.save();
        const original=app.path;
        window.promptAnswer='renamed.docx';
        await app.act('rename');
        if(app.path!=='Documents/renamed.docx')throw Error('rename kept '+app.path);
        let log=await traces();
        const patch=log.filter(item=>item.method==='PATCH' && item.new==='Documents/renamed.docx').pop();
        if(!patch || patch.ifNone!=='*' || patch.status!==204)throw Error('rename precondition '+JSON.stringify(patch));
        const adopted=log.filter(item=>item.method==='GET' && item.url.includes('renamed.docx') && item.status===200).pop();
        if(!adopted?.etag)throw Error('rename did not read the new ETag '+JSON.stringify(log.slice(-8)));
        run({type:'paste',text:' renamed'});
        await app.session.save();
        if(window.afterFileChanges.at(-1)!=='Documents/renamed.docx')throw Error('successful save did not refresh file metadata: '+JSON.stringify(window.afterFileChanges));
        log=await traces();
        const saved=log.filter(item=>item.method==='PUT' && item.url.includes('renamed.docx') && item.status===200).pop();
        if(!saved || saved.ifMatch!==adopted.etag)throw Error('saved ETag was invented '+JSON.stringify({saved,adopted}));
        window.promptAnswer='taken.docx';
        await app.act('rename');
        if(app.path!=='Documents/renamed.docx')throw Error('existing name was overwritten: '+app.path);
        const denied=(await traces()).filter(item=>item.method==='PATCH' && item.new==='Documents/taken.docx').pop();
        if(!denied || denied.ifNone!=='*' || denied.status!==412)throw Error('name collision '+JSON.stringify(denied));
        if(notice().hidden || notice().dataset.kind!=='info' || !notice().textContent.includes('taken.docx'))throw Error(notice().dataset.kind+' '+notice().textContent);
        window.confirmAnswer=true;
        window.saveTarget='Documents/taken.docx';
        await app.act('saveAs');
        if(app.path!=='Documents/taken.docx')throw Error('save as missed '+app.path);
        log=await traces();
        const probe=log.filter(item=>item.method==='GET' && item.url.includes('taken.docx') && item.status===200).pop();
        const replaced=log.filter(item=>item.method==='PUT' && item.url.includes('taken.docx') && item.status===200).pop();
        if(!probe || !replaced || replaced.ifMatch!==probe.etag)throw Error('overwrite precondition '+JSON.stringify({probe,replaced}));
        window.confirmAnswer=false;
        window.saveTarget='Documents/other.docx';
        await app.act('saveAs');
        if(app.path!=='Documents/taken.docx')throw Error('declined overwrite changed the path to '+app.path);
        if((await traces()).some(item=>item.method==='PUT' && item.url.includes('other.docx')))throw Error('declined overwrite wrote the other file');
        window.confirmAnswer=true;
        window.saveTarget='Documents/race.docx';
        const takenBefore=(await traces()).filter(item=>item.method==='PUT' && item.url.includes('taken.docx')).length;
        await app.act('saveAs');
        if(app.path!=='Documents/taken.docx')throw Error('conflict save changed the path to '+app.path);
        if(notice().hidden || notice().dataset.kind!=='saveAs' || notice().querySelector('[data-action="retry"]').hidden || !notice().querySelector('[data-action="reload"]').hidden)throw Error(notice().dataset.kind+' '+notice().textContent);
        const raced=(await traces()).filter(item=>item.method==='PUT' && item.url.includes('race.docx'));
        if(raced.length!==1 || raced[0].status!==412 || raced[0].ifNone!=='*')throw Error(JSON.stringify(raced));
        await app.act('retry');
        if(app.path!=='Documents/race.docx')throw Error('retry missed the copy: '+app.path);
        const takenAfter=(await traces()).filter(item=>item.method==='PUT' && item.url.includes('taken.docx')).length;
        if(takenAfter!==takenBefore)throw Error('retry wrote the original file');
        const finished=(await traces()).filter(item=>item.method==='PUT' && item.url.includes('race.docx') && item.status===200).pop();
        if(!finished || finished.ifNone!=='*')throw Error(JSON.stringify(finished));
        const left=Math.round(12*1440/25.4);
        run({type:'setIndent',left});
        run({type:'setPageSetup',pageWidth:15840,pageHeight:12240});
        await app.act('format');
        const paper=document.querySelector('[data-field="paper"]').value;
        const indent=document.querySelector('[data-field="leftIndent"]').value;
        if(paper!=='letter')throw Error('landscape letter shown as '+paper+' '+JSON.stringify(app.editor.snapshot().pageSetup));
        if(indent!==WriterLayout.units(document.documentElement.lang,navigator.language).show(left))throw Error('indent shown as '+indent+' '+JSON.stringify(app.editor.snapshot().formatting.indent));
        run({type:'setPageSetup',pageWidth:9000,pageHeight:9000});
        await app.act('format');
        await app.act('format');
        if(document.querySelector('[data-field="paper"]').value!=='custom')throw Error('custom size shown as '+document.querySelector('[data-field="paper"]').value);
        if(app.session.dirty)await app.session.save();
        await fetch('/test/fail-next',{method:'POST'});
        run({type:'paste',text:' conflict'});
        let conflicted=false;
        try{await app.session.save();}catch(error){conflicted=error.status===412;}
        if(!conflicted || notice().hidden || notice().dataset.kind!=='conflict' || !notice().querySelector('[data-action="retry"]').hidden || notice().querySelector('[data-action="reload"]').hidden)throw Error('conflict notice '+notice().dataset.kind+' hidden='+notice().hidden);
        await app.session.save();
        if(!notice().hidden && (notice().dataset.kind==='conflict' || notice().dataset.kind==='save'))throw Error('success left '+notice().dataset.kind);
        if(app.path===original)throw Error('file ops stayed on the generated path');
    }`)
	verifyWriterRecent(t, page)
	verifyWriterTemplates(t, page)
	verifyWriterPdf(t, page)
	verifyWriterObjects(t, page)
}
