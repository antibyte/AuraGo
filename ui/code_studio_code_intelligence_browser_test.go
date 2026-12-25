package ui

import (
	"encoding/json"
	"net/http"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// recordedLSP answers like the real language servers did: with the recordings in testdata/code-studio-lsp. A test sets
// troubles by method: "mute" never answers, "slow" answers late, everything else is the message of an error.
type recordedLSP struct {
	mu       sync.Mutex
	answers  map[string]map[string]json.RawMessage
	troubles map[string]string
	asked    []string // "method workspace"
	open     int      // questions for references that wait for their answer
	most     int      // the most of them at the same time
	refused  bool
	extra    int // more references in the workspace that is not the local one
}

func newRecordedLSP(t *testing.T, languages ...string) *recordedLSP {
	t.Helper()
	server := &recordedLSP{answers: map[string]map[string]json.RawMessage{}, troubles: map[string]string{}}
	for _, language := range languages {
		data, err := os.ReadFile("testdata/code-studio-lsp/" + language + ".json")
		if err != nil {
			t.Fatal(err)
		}
		recording := map[string]json.RawMessage{}
		if err := json.Unmarshal(data, &recording); err != nil {
			t.Fatalf("%s: %v", language, err)
		}
		server.answers[language] = recording
	}
	return server
}

func (s *recordedLSP) text(t *testing.T, language, key string) string {
	t.Helper()
	var value string
	if err := json.Unmarshal(s.answers[language][key], &value); err != nil {
		t.Fatal(err)
	}
	return value
}

func (s *recordedLSP) trouble(method, what string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.troubles[method] = what
}

// The keys of a recording by method.
var recordedLSPKeys = map[string]string{
	"textDocument/documentSymbol": "documentSymbol", "workspace/symbol": "workspaceSymbol", "textDocument/inlayHint": "inlayHint",
	"clangd/inlayHints": "inlayHint", "textDocument/references": "references", "textDocument/implementation": "implementation",
	"textDocument/typeDefinition": "typeDefinition", "textDocument/prepareCallHierarchy": "prepareCallHierarchy",
	// The recording asks for the type of "best", which is where the word Satellite is defined.
	"textDocument/definition":     "typeDefinition",
	"callHierarchy/incomingCalls": "incomingCalls", "callHierarchy/outgoingCalls": "outgoingCalls",
	// Not in the recordings: what code_studio_foreign_text_browser_test.go makes up.
	"textDocument/hover": "hover", "textDocument/completion": "completion",
}

func (s *recordedLSP) serve(conn *websocket.Conn, r *http.Request) {
	language, workspace := r.URL.Query().Get("lang"), r.URL.Query().Get("ws")
	if workspace == "" {
		workspace = "local"
	}
	s.mu.Lock()
	recording, refused := s.answers[language], s.refused
	s.mu.Unlock()
	if recording == nil || refused {
		_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(4404, "language server not installed"), time.Now().Add(time.Second))
		return
	}
	var writing sync.Mutex
	send := func(id json.RawMessage, key string, value json.RawMessage) {
		data, _ := json.Marshal(map[string]json.RawMessage{"jsonrpc": json.RawMessage(`"2.0"`), "id": id, key: value})
		writing.Lock()
		defer writing.Unlock()
		_ = conn.WriteMessage(websocket.TextMessage, data)
	}
	for {
		_, payload, err := conn.ReadMessage()
		if err != nil {
			return
		}
		var message struct {
			ID     json.RawMessage `json:"id"`
			Method string          `json:"method"`
			Params json.RawMessage `json:"params"`
		}
		if json.Unmarshal(payload, &message) != nil || message.Method == "" {
			continue
		}
		s.mu.Lock()
		s.asked = append(s.asked, message.Method+" "+workspace)
		trouble := s.troubles[message.Method]
		s.mu.Unlock()
		if len(message.ID) == 0 {
			if problems := recording["problems"]; message.Method == "textDocument/didOpen" && len(problems) > 0 {
				writing.Lock()
				_ = conn.WriteMessage(websocket.TextMessage, []byte(`{"jsonrpc":"2.0","method":"textDocument/publishDiagnostics","params":`+string(problems)+`}`))
				writing.Unlock()
			}
			continue
		}
		if message.Method == "initialize" {
			send(message.ID, "result", json.RawMessage(`{"capabilities":`+string(recording["capabilities"])+`}`))
			continue
		}
		go s.answer(send, message.ID, message.Method, trouble, workspace, recording)
	}
}

func (s *recordedLSP) answer(send func(json.RawMessage, string, json.RawMessage), id json.RawMessage, method, trouble, workspace string, recording map[string]json.RawMessage) {
	references := method == "textDocument/references"
	if references {
		s.mu.Lock()
		s.open++
		s.most = max(s.most, s.open)
		s.mu.Unlock()
		time.Sleep(40 * time.Millisecond)
		s.mu.Lock()
		s.open--
		s.mu.Unlock()
	}
	switch trouble {
	case "":
	case "mute":
		return
	case "slow":
		time.Sleep(700 * time.Millisecond)
	default:
		data, _ := json.Marshal(map[string]interface{}{"code": -32603, "message": trouble})
		send(id, "error", data)
		return
	}
	value := recording[recordedLSPKeys[method]]
	var failure struct {
		Error json.RawMessage `json:"error"`
	}
	if json.Unmarshal(value, &failure) == nil && len(failure.Error) > 0 {
		send(id, "error", failure.Error)
		return
	}
	if len(value) == 0 {
		value = json.RawMessage("null")
	}
	if references && workspace != "local" {
		value = json.RawMessage(strings.Replace(string(value), "[", `[{"uri":"file:///workspace/other.go","range":{"start":{"line":1,"character":1},"end":{"line":1,"character":4}}},`, 1))
	}
	send(id, "result", value)
}

// TestDesktopCodeStudioCodeIntelligenceBrowser works with what the language servers add to the code: symbols, hints, numbers
// of references, targets and calls, also when the server is slow, fails or is not there.
func TestDesktopCodeStudioCodeIntelligenceBrowser(t *testing.T) {
	page, backend := newCodeStudioBrowser(t)
	server := newRecordedLSP(t, "go", "typescript", "python")
	backend.mu.Lock()
	for _, dir := range []string{"/workspace/internal", "/workspace/internal/fleet", "/workspace/internal/store", "/workspace/web", "/workspace/web/src", "/workspace/scripts"} {
		backend.dirs[dir] = true
	}
	for _, language := range []string{"go", "typescript", "python"} {
		backend.files[server.text(t, language, "path")] = server.text(t, language, "text")
	}
	// The place that the recorded answers of gopls name.
	backend.files["/workspace/internal/store/store.go"] = "package store\n\n// Satellite is one.\n" + strings.Repeat("//\n", 11) + "type Satellite struct{}\n" + strings.Repeat("//\n", 32) + "func (s *Store) Get(id string) {}\n"
	backend.lspSocket = server.serve
	backend.mu.Unlock()

	lab, err := os.ReadFile("testdata/code-studio-code-lab.js")
	if err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async()=>{await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions.length,20000);}`)
	page.MustEval(`source=>{(0,eval)(source);}`, string(lab))
	page.MustSetViewport(1600, 1400, 1, false)
	page.MustEval(`()=>lab.large()`)
	// Every step returns what is wrong, or nothing.
	step := func(name, js string) {
		t.Helper()
		result, err := page.Eval(js)
		errors := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str()
		if err != nil {
			t.Errorf("%s: %v; browser errors: %s", name, err, errors)
			return
		}
		if wrong := result.Value.Str(); wrong != "" || errors != "[]" {
			t.Errorf("%s: %s; browser errors: %s", name, wrong, errors)
		}
	}
	const fleet = "/workspace/internal/fleet/fleet.go"

	step("the rows and the outline are there before the server, and nothing moves when it answers", `async()=>{
        const first=await lab.open('`+fleet+`');
        const early={rows:lab.rows(first).map(row=>row.line).join(),outline:lab.outline(),top:lab.top(first,'func Highest')};
        await lab.ready('go');await csWait(()=>first.serverSymbols,5000);await csWait(()=>lab.rows(first).every(row=>row.text),6000);await csFrame();
        const late={rows:lab.rows(first).map(row=>row.line).join(),outline:lab.outline(),top:lab.top(first,'func Highest')};
        // gopls adds what the scan does not know: the methods of the interface.
        return lab.same([late.rows,late.top],[early.rows,early.top])||lab.same([early.rows,early.outline,late.outline],['7,13,18,27,32','IFinder SMirror ƒGet ƒList ƒHighest','IFinder ƒGet ƒList SMirror ƒGet ƒList ƒHighest'])||lab.same(lab.rows(first).filter(row=>!row.text.startsWith('2 ')).length,0);
    }`)
	server.mu.Lock()
	most := server.most
	server.mu.Unlock()
	if most != 2 {
		t.Fatalf("%d questions for references at the same time, want 2", most)
	}

	step("hints name the values, and an edit moves them with the code at once", `async()=>{
        const {view}=lab.tab();
        await csWait(()=>lab.hints().length,5000);
        const names=lab.hints();CodeStudioApp.command('toggle-code-hints',[]);await csFrame();
        const off=lab.hints().length;CodeStudioApp.command('toggle-code-hints',[]);await csWait(()=>lab.hints().length,3000);
        const again=lab.hints(),rows=lab.rows().map(row=>row.line);
        view.dispatch({changes:{from:0,insert:'// a line\n'}});
        const moved=lab.hints(),lines=lab.rows().map(row=>row.line);
        CodeStudioApp.command('undo',[]);await csFrame();
        return lab.same([names,off,again],[['46 limit:'],0,['46 limit:']])||lab.same([moved,lines],[['47 limit:'],rows.map(line=>line+1)])||lab.same([lab.hints(),lab.rows().map(row=>row.line)],[names,rows]);
    }`)

	server.trouble("textDocument/documentSymbol", "server is confused")
	server.trouble("textDocument/inlayHint", "server is confused")
	step("a server that fails is not a message: the scan goes on, doubtful hints go", `async()=>{
        const tab=lab.tab(),{view}=tab;
        const at=view.state.doc.toString().indexOf('// Highest returns');
        view.dispatch({changes:{from:at,insert:'func Lowest(from Finder) int { return 0 }\n\n'}});
        await csWait(()=>lab.outline().includes('Lowest'),4000);await csWait(()=>!lab.hints().length,4000);
        const seen=[lab.rows().map(row=>row.line).join(),lab.notices()];
        CodeStudioApp.command('undo',[]);await csWait(()=>!lab.outline().includes('Lowest'),4000);
        return lab.same(seen,['7,13,18,27,31,34',''])||lab.same(lab.rows().map(row=>row.line).join(),'7,13,18,27,32');
    }`)
	server.trouble("textDocument/documentSymbol", "")
	server.trouble("textDocument/inlayHint", "")

	step("a number opens the list it has counted", `async()=>{
        const row=lab.rows().find(item=>item.line===18);
        row.element.querySelector('button').click();
        await csWait(()=>csView('references')?.querySelectorAll('.cs-reference').length,4000);
        return lab.same([row.text.match(/\d+/)[0],String(csView('references').querySelectorAll('.cs-reference').length)],['2','2']);
    }`)

	step("several implementations open a list, one type is a jump, and the way back works", `async()=>{
        const seen=[];
        lab.caret('Get(id string)');csKey(lab.tab().view.contentDOM,{key:'F12',code:'F12',ctrlKey:true});
        const menu=await csWait(()=>document.querySelector('.cs-lsp-places'),5000);
        seen.push([...menu.querySelectorAll('[role=menuitem]')].map(item=>item.textContent.includes('Get(id string)')&&/(fleet|store)\.go:\d+/.exec(item.textContent)[0]).join());
        menu.querySelectorAll('[role=menuitem]')[1].click();
        await csWait(()=>lab.tab().path.endsWith('store.go')&&lab.tab().view,5000);await csFrame();seen.push(lab.place());
        CodeStudioApp.command('navigate-back',[]);await csWait(()=>lab.tab().path.endsWith('fleet.go')&&lab.tab().view,5000);await csFrame();seen.push(lab.place());
        lab.caret('best := store');CodeStudioApp.command('lsp-type-definition',[]);
        await csWait(()=>lab.tab().path.endsWith('store.go')&&lab.place()!=='store.go:48:17',5000);seen.push(lab.place());
        CodeStudioApp.command('navigate-back',[]);await csWait(()=>lab.tab().path.endsWith('fleet.go')&&lab.tab().view,5000);
        lab.caret('// Finder finds',0);lab.tab().view.dispatch({selection:{anchor:lab.tab().view.state.doc.line(5).from}});CodeStudioApp.command('lsp-implementation',[]);await csFrame();
        seen.push(!!document.querySelector('.cs-lsp-places'));
        return lab.same(seen,['fleet.go:18,store.go:48','store.go:48:17','fleet.go:8:2','store.go:15:6',false]);
    }`)

	step("Ctrl+Click goes to the definition and Alt+Click adds a cursor", `async()=>{
        const plain=await lab.click('found := false'),alt=await lab.click('best := store',{altKey:true});
        await lab.click('Satellite{}',{[/Mac/.test(navigator.platform)?'metaKey':'ctrlKey']:true});
        await csWait(()=>lab.tab().path.endsWith('store.go')&&lab.tab().view,5000);await csFrame();const jump=lab.place();
        CodeStudioApp.command('navigate-back',[]);await csWait(()=>lab.tab().path.endsWith('fleet.go')&&lab.tab().view,5000);
        return lab.same([plain,alt,jump],[1,2,'store.go:15:6']);
    }`)

	step("the calls are a tree for the keyboard, in both directions", `async()=>{
        lab.caret('Highest(from');csKey(lab.tab().view.contentDOM,{key:'H',code:'KeyH',altKey:true,shiftKey:true});
        await csWait(()=>lab.calls().length===2,5000);await csWait(()=>document.activeElement.closest('.cs-calls-row'),2000);
        const seen=[lab.calls().join(' / ')];
        csKey(document.activeElement,{key:'ArrowLeft'});await csFrame();seen.push(lab.calls().join(' / '));
        csKey(document.activeElement,{key:'ArrowRight'});await csFrame();csKey(document.activeElement,{key:'ArrowRight'});await csFrame();
        seen.push(document.activeElement.querySelector('.cs-row-label').textContent);
        csKey(document.activeElement,{key:'Enter'});await csWait(()=>lab.place()==='fleet.go:46:12',3000);
        csView('call-hierarchy').querySelector('[data-calls-direction=outgoing]').click();
        await csWait(()=>lab.calls().length===2&&lab.calls()[1].startsWith('List'),5000);
        seen.push(lab.calls().join(' / '),csView('call-hierarchy').querySelector('[data-calls-direction=outgoing]').getAttribute('aria-checked'));
        return lab.same(seen,['Highest fleet.go:32 / init fleet.go:46','Highest fleet.go:32','init','Highest fleet.go:32 / List fleet.go:9','true']);
    }`)

	step("a server that cannot do something says so in the menu", `async()=>{
        await lab.open('/workspace/scripts/seed.py');await lab.ready('python');
        const cannot=CodeStudioApp.command('lsp-implementation',[]),can=CodeStudioApp.command('lsp-references',[]);
        await lab.open('`+fleet+`');
        return lab.same([cannot,can],[false,true]);
    }`)

	step("the switches are in the settings, are found by their usual names and act at once", `async()=>{
        const tab=lab.tab();CodeStudioApp.command('split-right',[]);await csFrame();
        CodeStudioApp.command('open-settings',[]);await csWait(()=>csRoot().querySelector('[data-settings-search]'),4000);
        const field=csRoot().querySelector('[data-settings-search]');field.value='code lens';field.dispatchEvent(new Event('input',{bubbles:true}));await csFrame();
        const found=[...csRoot().querySelectorAll('.cs-settings-row')].filter(row=>row.getClientRects().length).map(row=>row.querySelector('[data-setting]')?.dataset.setting).join();
        csRoot().querySelector('[data-setting=referenceCounts]').click();
        await lab.open('`+fleet+`');await csFrame();const off=lab.rows().length;
        CodeStudioApp.command('toggle-reference-counts',[]);await csFrame();
        return lab.same([found,off,lab.rows().length>0],['referenceCounts',0,true]);
    }`)

	step("two windows on two workspaces never mix the answers for the same file", `async()=>{
        const before=csState();codeStudioTest.openApp('code-studio',{forceNew:true});
        const other=await csWait(()=>[...CodeStudioApp.instances.values()].find(item=>item!==before&&item.booted),20000);
        other.workspaceId='ws-other';
        await CodeStudioApp.openFile('`+fleet+`',true,other.windowId);
        const tab=await csWait(()=>other.openTabs.find(item=>item.path==='`+fleet+`'&&item.view),5000);
        await csWait(()=>lab.rows(tab).some(row=>row.text.includes('3')),8000);
        const mine=before.openTabs.find(item=>item.path==='`+fleet+`');
        return lab.same([lab.rows(mine).some(row=>/3/.test(row.text)),other.lsp.connections.go!==before.lsp.connections.go],[false,true]);
    }`)

	step("a text from the disk changes only the lines that differ", `async()=>{
        const tab=await lab.open('/workspace/main.go'),E=CodeStudioApp.editor,wrong=[];
        const texts=['','a','\n','\na','\n\na','a\n\n\nb','\n\nb\nc','\nb\nc','one\ntwo\nthree','one\nthree\ntwo','x\none\ntwo\nthree\n'];
        texts.forEach(from=>texts.forEach(to=>{
            tab.view.dispatch({changes:{from:0,to:tab.view.state.doc.length,insert:from}});tab.view.dispatch({changes:E.textChanges(tab,to)});
            if(tab.view.state.doc.toString()!==to)wrong.push([from,to]);
        }));
        tab.view.dispatch({changes:{from:0,to:tab.view.state.doc.length,insert:'one\ntwo\nthree\nfour'}});
        const changes=E.textChanges(tab,'zero\none\ntwo\nthree\n4');
        return lab.same(wrong,[])||lab.same(changes.length,2);
    }`)
}

// TestDesktopCodeStudioWithoutLanguageServerBrowser opens a file where no server is installed: nothing is reserved for it for
// long, nothing complains, and the outline comes from the text.
func TestDesktopCodeStudioWithoutLanguageServerBrowser(t *testing.T) {
	page, backend := newCodeStudioBrowser(t)
	server := newRecordedLSP(t, "go")
	server.refused = true
	backend.mu.Lock()
	backend.dirs["/workspace/internal"], backend.dirs["/workspace/internal/fleet"] = true, true
	backend.files[server.text(t, "go", "path")] = server.text(t, "go", "text")
	backend.lspSocket = server.serve
	backend.mu.Unlock()
	lab, err := os.ReadFile("testdata/code-studio-code-lab.js")
	if err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async()=>{await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions.length,20000);}`)
	page.MustEval(`source=>{(0,eval)(source);}`, string(lab))
	page.MustSetViewport(1600, 1400, 1, false)
	page.MustEval(`()=>lab.large()`)
	wrong := page.MustEval(`async()=>{
        await lab.open('/workspace/internal/fleet/fleet.go');
        await csWait(()=>csState().lsp.connections.go?.state==='not-installed',8000);await csFrame();
        const seen=[lab.rows().length,lab.hints().length,lab.outline().includes('Highest'),lab.notices(),CodeStudioApp.command('lsp-implementation',[])];
        await lab.open('/workspace/main.go');await csFrame();seen.push(lab.rows().length,fixtureErrors.length);
        await lab.open('/workspace/internal/fleet/fleet.go');
        const mod=/Mac/.test(navigator.platform)?'metaKey':'ctrlKey';
        seen.push(await lab.click('type Finder'),await lab.click('type Mirror',{altKey:true}),await lab.click('func Highest',{[mod]:true}));
        return lab.same(seen,[0,0,true,'',false,0,0,1,2,3]);
    }`).Str()
	if wrong != "" {
		t.Fatal(wrong)
	}
}
