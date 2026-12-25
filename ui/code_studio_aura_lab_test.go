package ui

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/proto"
)

// codeStudioAuraLab is the server of the tests of Aura's panel: conversations that stay when the page is loaded again, states
// of the files, and streams that say what the test wants, when it wants. The files are those of codeStudioTextLab.
type codeStudioAuraLab struct {
	*codeStudioTextLab
	auraMu        sync.Mutex
	conversations []*auraLabConversation
	checkpoints   []map[string]any
	turns         []*auraLabTurn
	calls         []string         // the other requests for Aura, in their order
	refusals      []auraLabRefusal // for the next turns
	deaf          bool             // Stop is heard and nothing happens.
	secretPart    string           // a text that must not arrive in any request
	leaked        []string
	refuseStates  string // the code with which a state of the files is refused
}

type auraLabConversation struct {
	workspace, id, title string
	at                   time.Time
	messages             []map[string]any
	running              *bool     // whether a turn runs in it; nil: this server does not say it
	heldUntil            time.Time // the server still calls it running for a moment after the end was told
}

type auraLabRefusal struct {
	status int
	code   string
}

// auraLabTurn is one request of the chat. Its stream stays open until the test ends it.
type auraLabTurn struct {
	lab       *codeStudioAuraLab
	Message   string         `json:"message"`
	Context   map[string]any `json:"context"`
	events    chan string
	gone      chan struct{} // The page has hung up.
	answer    strings.Builder
	workspace string
	once      sync.Once
}

func newCodeStudioAuraLab(t *testing.T) *codeStudioAuraLab {
	t.Helper()
	files := &codeStudioTextLab{t: t, files: map[string]map[string]string{
		"local": {
			"/workspace/README.md": "# Orbit\n", "/workspace/go.mod": "module orbit\n", "/workspace/.env": "TOKEN=streng-geheim\n",
			"/workspace/store/store.go": "package store\n\nfunc Put(a int) int {\n\treturn a\n}\n\nfunc Get() int { return 1 }\n", "/workspace/web/store.go": "package web\n",
		},
		codeStudioLabRemote: {"/workspace/README.md": "# The other computer\n"},
	}}
	lab := &codeStudioAuraLab{codeStudioTextLab: files, secretPart: "streng-geheim"}
	page, _ := newCodeStudioBrowserOver(t, func(next http.Handler) http.Handler { return lab.over(files.over(next)) })
	t.Cleanup(lab.letAllGo)
	t.Cleanup(lab.endAll)
	lab.page = page
	lab.begin()
	return lab
}

// begin waits for the page and opens the panel.
func (lab *codeStudioAuraLab) begin() {
	lab.t.Helper()
	lab.ready(1)
	lab.do(`const w=ks.frame(0);Object.assign(w.style,{left:'0px',top:'0px',width:'1400px',height:'840px'});dispatchEvent(new Event('resize'));au.show();await csFrame();au.listen();
		const about=ks.about;ks.about=()=>({...about(),aura:au.about()});`)
}

// again loads the page anew as its user does. The page is told that it goes while its connections still stand; MustNavigate
// would end them first.
func (lab *codeStudioAuraLab) again() {
	lab.t.Helper()
	loaded := lab.page.WaitEvent(&proto.PageLoadEventFired{})
	lab.page.MustEval(`()=>{setTimeout(()=>location.reload(),0);}`)
	loaded()
	lab.page.MustEval(`async()=>{await fixtureReady;}`)
	lab.begin()
}

// over answers what belongs to Aura.
func (lab *codeStudioAuraLab) over(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		workspace := r.Header.Get("X-Code-Studio-Workspace")
		if workspace == "" {
			workspace = "local"
		}
		answer := func(status int, value map[string]any) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			_ = json.NewEncoder(w).Encode(value)
		}
		path := r.URL.Path
		switch {
		case strings.HasSuffix(path, "/bundles/code-studio.bundle.js"):
			lab.bundle(w)
		case path == "/api/desktop/chat/stream":
			lab.stream(w, r)
		case path == "/api/admin/stop":
			var body map[string]string
			_ = json.NewDecoder(r.Body).Decode(&body)
			lab.note("stop " + body["session_id"])
			if turn := lab.running(body["session_id"]); turn != nil && !lab.deaf {
				turn.stopped()
			}
			answer(200, map[string]any{"status": "ok"})
		case strings.HasSuffix(path, "/question-response"):
			var body map[string]string
			_ = json.NewDecoder(r.Body).Decode(&body)
			lab.note(fmt.Sprintf("answer %s %s %s%s", body["session_id"], body["question_id"], body["selected_value"], body["free_text"]))
			if body["question_id"] == "late" {
				answer(409, map[string]any{"error": "not open"})
				return
			}
			answer(200, map[string]any{"status": "ok"})
		case strings.HasPrefix(path, "/api/code-studio/conversations"):
			lab.conversation(r.Method, workspace, strings.TrimPrefix(path, "/api/code-studio/conversations"), answer)
		case strings.HasPrefix(path, "/api/code-studio/checkpoints"):
			lab.checkpoint(r.Method, strings.TrimPrefix(path, "/api/code-studio/checkpoints/"), answer)
		default:
			next.ServeHTTP(w, r)
		}
	})
}

// bundle is the studio with the stand-ins for the parts that others own.
func (lab *codeStudioAuraLab) bundle(w http.ResponseWriter) {
	source, err := os.ReadFile("js/desktop/bundles/code-studio.bundle.js")
	parts, err2 := os.ReadFile("testdata/code-studio-aura-lab.js")
	cut := strings.LastIndex(string(source), "window.CodeStudioApp =")
	if err != nil || err2 != nil || cut < 0 {
		http.Error(w, "the bundle has another end", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/javascript")
	fmt.Fprint(w, string(source[:cut]), string(parts), string(source[cut:]))
}

func (lab *codeStudioAuraLab) note(call string) {
	lab.auraMu.Lock()
	defer lab.auraMu.Unlock()
	lab.calls = append(lab.calls, call)
}

func (lab *codeStudioAuraLab) called(prefix string) (found []string) {
	lab.auraMu.Lock()
	defer lab.auraMu.Unlock()
	for _, call := range lab.calls {
		if strings.HasPrefix(call, prefix) {
			found = append(found, call)
		}
	}
	return found
}

func (lab *codeStudioAuraLab) running(session string) *auraLabTurn {
	lab.auraMu.Lock()
	defer lab.auraMu.Unlock()
	for _, turn := range slices.Backward(lab.turns) {
		if turn.session() == session {
			return turn
		}
	}
	return nil
}

func (lab *codeStudioAuraLab) conversation(method, workspace, id string, answer func(int, map[string]any)) {
	lab.auraMu.Lock()
	defer lab.auraMu.Unlock()
	id = strings.TrimPrefix(id, "/")
	list := []any{}
	for index, one := range lab.conversations {
		if one.workspace != workspace {
			continue
		}
		head := map[string]any{"id": one.id, "title": one.title, "created_at": one.at, "last_active_at": one.at, "message_count": len(one.messages)}
		if one.running != nil {
			head["running"] = *one.running || time.Now().Before(one.heldUntil)
		}
		if one.id != id {
			list = append(list, head)
			continue
		}
		if method == http.MethodDelete {
			lab.calls = append(lab.calls, "delete "+id)
			lab.conversations = append(lab.conversations[:index:index], lab.conversations[index+1:]...)
		} else {
			head["messages"] = one.messages
		}
		answer(200, head)
		return
	}
	if id != "" {
		answer(404, map[string]any{"error": "unknown", "code": "conversation_not_found"})
		return
	}
	answer(200, map[string]any{"status": "ok", "conversations": list})
}

func (lab *codeStudioAuraLab) checkpoint(method, id string, answer func(int, map[string]any)) {
	lab.auraMu.Lock()
	defer lab.auraMu.Unlock()
	switch method {
	case http.MethodPost:
		lab.calls = append(lab.calls, "checkpoint")
		if lab.refuseStates != "" {
			answer(503, map[string]any{"error": "no", "code": lab.refuseStates})
			return
		}
		one := map[string]any{"id": fmt.Sprintf("cp%d", len(lab.checkpoints)+1), "state": "open", "label": "", "conversation_id": "", "created_at": time.Now().UTC(), "file_count": 1}
		lab.checkpoints = append(lab.checkpoints, one)
		answer(200, one)
	case http.MethodDelete:
		lab.calls = append(lab.calls, "forget "+id)
		answer(200, map[string]any{"status": "ok"})
	default:
		answer(200, map[string]any{"status": "ok", "checkpoints": lab.checkpoints})
	}
}

/* ---- Streams ---- */

func (lab *codeStudioAuraLab) stream(w http.ResponseWriter, r *http.Request) {
	turn := &auraLabTurn{lab: lab, events: make(chan string, 4096), gone: make(chan struct{})}
	raw := new(strings.Builder)
	_ = json.NewDecoder(io.TeeReader(r.Body, raw)).Decode(turn)
	turn.workspace, _ = turn.Context["workspace_id"].(string)
	lab.auraMu.Lock()
	if strings.Contains(raw.String(), lab.secretPart) {
		lab.leaked = append(lab.leaked, raw.String())
	}
	if len(lab.refusals) > 0 {
		refusal := lab.refusals[0]
		lab.refusals = lab.refusals[1:]
		lab.calls = append(lab.calls, "refused "+refusal.code)
		lab.auraMu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(refusal.status)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "refused by the test", "code": refusal.code})
		return
	}
	for _, one := range lab.checkpoints {
		if one["id"] == turn.Context["checkpoint_id"] {
			one["conversation_id"], one["label"] = turn.Context["conversation_id"], auraLabLabel(turn.Message)
		}
	}
	lab.turns = append(lab.turns, turn)
	turn.begin()
	lab.auraMu.Unlock()

	w.Header().Set("Content-Type", "text/event-stream")
	flusher := w.(http.Flusher)
	flusher.Flush()
	for {
		select {
		case <-r.Context().Done():
			turn.keep("\u23f9 Stopped.")
			close(turn.gone)
			return
		case event := <-turn.events:
			if event == "cut" {
				turn.keep("\u23f9 Stopped.") // The server ends the turn when nobody listens any more.
				panic(http.ErrAbortHandler)  // The connection breaks in the middle.
			}
			_, _ = fmt.Fprint(w, event)
			flusher.Flush()
			if strings.Contains(event, "[DONE]") {
				return
			}
		}
	}
}

func (turn *auraLabTurn) session() string {
	return fmt.Sprintf("code-studio:%s:%s", turn.workspace, turn.Context["conversation_id"])
}

func (turn *auraLabTurn) send(event map[string]any) {
	data, _ := json.Marshal(event)
	turn.events <- "data: " + string(data) + "\n\n"
}

func (turn *auraLabTurn) say(text string) {
	turn.answer.WriteString(text)
	turn.send(map[string]any{"event": "llm_stream_delta", "content": text})
}

func (turn *auraLabTurn) step(id, tool, state, kind, target string, more map[string]any) {
	payload := map[string]any{"id": id, "tool_name": tool, "state": state, "target": map[string]string{"kind": kind, "text": target}}
	for key, value := range more {
		payload[key] = value
	}
	turn.send(map[string]any{"type": "agent_action", "payload": payload})
}

func (turn *auraLabTurn) ask(id, question string) {
	turn.send(map[string]any{"type": "question_user", "payload": map[string]any{"question_id": id, "question": question, "allow_free_text": true, "timeout_seconds": 90,
		"options": []any{map[string]string{"value": "yes", "label": "Ja"}, map[string]string{"value": "no", "label": "Nein"}}}})
}

// auraLabLabel is the name the server gives to a state of the files: checkpointLabel in internal/server.
func auraLabLabel(message string) string {
	words := []rune(strings.Join(strings.Fields(message), " "))
	if len(words) > 160 {
		return string(words[:160]) + "…"
	}
	return string(words)
}

// begin stores the question. The server does so before Aura thinks, so a turn that runs is a question without an answer.
func (turn *auraLabTurn) begin() {
	turn.store("user", turn.Message)
}

// store is called with the lock.
func (turn *auraLabTurn) store(role, content string) {
	lab := turn.lab
	id, _ := turn.Context["conversation_id"].(string)
	index := slices.IndexFunc(lab.conversations, func(one *auraLabConversation) bool { return one.id == id && one.workspace == turn.workspace })
	if index < 0 {
		lab.conversations = append(lab.conversations, &auraLabConversation{workspace: turn.workspace, id: id, title: turn.Message})
		index = len(lab.conversations) - 1
	}
	one := lab.conversations[index]
	one.at = time.Now().UTC()
	one.messages = append(one.messages, map[string]any{"role": role, "content": content, "timestamp": one.at})
}

// keep stores what was said, and closes the state of the files.
func (turn *auraLabTurn) keep(answer string) {
	turn.once.Do(func() {
		lab := turn.lab
		lab.auraMu.Lock()
		defer lab.auraMu.Unlock()
		turn.store("assistant", answer)
		for _, checkpoint := range lab.checkpoints {
			if checkpoint["id"] == turn.Context["checkpoint_id"] {
				checkpoint["state"] = "sealed"
			}
		}
	})
}

func (turn *auraLabTurn) sealed() {
	if id := turn.Context["checkpoint_id"]; id != nil {
		turn.send(map[string]any{"event": "code_studio_checkpoint", "payload": map[string]any{"id": id, "state": "sealed", "conversation_id": turn.Context["conversation_id"], "file_count": 1}})
	}
}

func (turn *auraLabTurn) done() {
	turn.keep(turn.answer.String())
	turn.sealed()
	turn.send(map[string]any{"event": "token_update", "payload": map[string]any{"is_final": true, "session_total": 1240}})
	turn.send(map[string]any{"event": "final_response", "detail": turn.answer.String()})
	turn.events <- "data: [DONE]\n\n"
}

func (turn *auraLabTurn) stopped() {
	turn.keep("\u23f9 Stopped.")
	turn.sealed()
	turn.send(map[string]any{"event": "error_recovery", "detail": "stopped"})
	turn.send(map[string]any{"event": "llm_stream_done", "finish_reason": "error", "error": "stopped", "code": "turn_failed"})
	turn.events <- "data: [DONE]\n\n"
}

func (turn *auraLabTurn) cut() { turn.events <- "cut" }

func (lab *codeStudioAuraLab) endAll() {
	lab.auraMu.Lock()
	defer lab.auraMu.Unlock()
	for _, turn := range lab.turns {
		select {
		case turn.events <- "data: [DONE]\n\n":
		default:
		}
	}
}

/* ---- The user ---- */

// write types into the field of the panel, and the text goes in as it would from a clipboard.
func (lab *codeStudioAuraLab) write(text string) {
	lab.t.Helper()
	lab.click(`au.box()`)
	if err := (proto.InputInsertText{Text: text}).Call(lab.page); err != nil {
		lab.fatal("typing: %v", err)
	}
	lab.frame()
}

func (lab *codeStudioAuraLab) count() int {
	lab.auraMu.Lock()
	defer lab.auraMu.Unlock()
	return len(lab.turns)
}

// arrives waits until the server has more than so many turns, and gives the last one.
func (lab *codeStudioAuraLab) arrives(known int) *auraLabTurn {
	lab.t.Helper()
	for end := time.Now().Add(12 * time.Second); lab.count() <= known; time.Sleep(20 * time.Millisecond) {
		if time.Now().After(end) {
			lab.fatal("no turn arrived after %d", known)
		}
	}
	lab.auraMu.Lock()
	defer lab.auraMu.Unlock()
	return lab.turns[len(lab.turns)-1]
}

// task writes, sends with Enter, and waits for the server to get it.
func (lab *codeStudioAuraLab) task(text string) *auraLabTurn {
	lab.t.Helper()
	known := lab.count()
	lab.write(text)
	lab.keys("\n")
	return lab.arrives(known)
}

func (lab *codeStudioAuraLab) idle() {
	lab.t.Helper()
	lab.until("the end of the turn", `!au.aura().running&&au.turn().status!=='running'`)
	lab.do(`await new Promise(r=>setTimeout(r,160));await csFrame();`)
}

func (lab *codeStudioAuraLab) mode(mode string) {
	lab.t.Helper()
	lab.do(fmt.Sprintf(`csLab.within(()=>au.mode(%q));await csFrame();`, mode))
}

func (lab *codeStudioAuraLab) clean() {
	lab.t.Helper()
	if errors := lab.page.MustEval(`()=>fixtureErrors.join('\n')`).Str(); errors != "" {
		lab.fatal("browser errors: %s", errors)
	}
	lab.auraMu.Lock()
	defer lab.auraMu.Unlock()
	if len(lab.leaked) > 0 {
		lab.t.Fatalf("a secret was sent: %s", lab.leaked[0])
	}
}
