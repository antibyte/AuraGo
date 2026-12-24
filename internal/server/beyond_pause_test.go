package server

import (
	"fmt"
	"testing"
	"time"

	"aurago/internal/beyond"
	"aurago/internal/beyond/stuhkreis"
	openai "github.com/sashabaranov/go-openai"
)

func TestBeyondPauseAndResume(t *testing.T) {
	for _, kind := range []string{"stuhkreis", "robinson", "incognito", "oracle"} {
		t.Run(kind, func(t *testing.T) {
			e := beyondFixture(t)
			rt, err := e.s.acquireBeyond()
			if err != nil {
				t.Fatal(err)
			}
			release := make(chan struct{})
			e.fake.wait = release
			var id string
			switch kind {
			case "stuhkreis":
				id = e.startStuhkreis(t, fmt.Sprintf(`{"cast_id":%q,"topic_id":"1","max_turns":4}`, e.cast(t)))
			case "robinson":
				e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
					return beyondToolAnswer("Look", "look", `{"radius":4}`)
				}
				id = e.startRobinson(t, `{"seed":7}`)
			default:
				body := `{"revision":0}`
				if kind == "incognito" {
					cast := beyondDecodeBody[stuhkreis.Cast](t, e.do(e.write, "POST", "/incognito/cast", ""))
					body = fmt.Sprintf(`{"cast_id":%q,"mission":"restaurant"}`, cast.ID)
				}
				e.fake.respond = func(openai.ChatCompletionRequest) openai.ChatCompletionResponse {
					return beyondTextAnswer(`{"move":"wait","signal":"none","place":0,"text":"Wait."}`)
				}
				w := e.do(e.write, "POST", "/"+kind+"/start", body)
				e.want(t, w, 200, "")
				id = beyondDecodeBody[map[string]string](t, w)["run_id"]
			}
			path := "/run/" + id + "/"
			t.Cleanup(func() { rt.store.Stop(id) })
			wait := func(check func() bool) {
				t.Helper()
				for deadline := time.Now().Add(10 * time.Second); !check(); {
					if time.Now().After(deadline) {
						t.Fatal("model or slot stalled")
					}
					time.Sleep(5 * time.Millisecond)
				}
			}
			wait(func() bool { return len(e.fake.seen()) == 1 })
			e.want(t, e.do(e.read, "POST", path+"pause", ""), 403, "")
			e.want(t, e.do(e.write, "GET", path+"pause", ""), 405, "")
			e.want(t, e.do(e.write, "POST", path+"pause", `{"bad":1}`), 400, "invalid_request")
			e.want(t, e.do(e.write, "POST", path+"pause", "{}"), 200, "")
			first := e.poll(t, id, 0)
			if first.PauseRemainingMS <= 0 || first.PauseRemainingMS > beyond.PauseLimit.Milliseconds() {
				t.Fatal("poll cannot recover a lost pause acknowledgement")
			}
			close(release)
			wait(func() bool { return len(rt.slots) == 0 })
			e.want(t, e.do(e.write, "POST", path+"pause", ""), 200, "")
			e.want(t, e.do(e.read, "POST", path+"resume", ""), 403, "")
			if second := e.poll(t, id, first.Seq); second.Status != beyond.StatusPaused || second.Seq != first.Seq || len(e.fake.seen()) != 1 || rt.store.Active() != 1 {
				t.Fatal("paused run advanced or consumed a second call")
			}
			if kind == "oracle" {
				e.s.revokeDesktopRuns()
			} else if kind == "incognito" {
				e.want(t, e.do(e.read, "POST", path+"stop", ""), 200, "")
			} else {
				e.want(t, e.do(e.write, "POST", path+"resume", ""), 200, "")
				wait(func() bool { return len(e.fake.seen()) > 1 })
				if kind == "robinson" {
					e.want(t, e.do(e.write, "POST", path+"stop", ""), 200, "")
				}
			}
			last := e.waitRun(t, id)
			if kind == "stuhkreis" && (len(e.fake.seen()) != 5 || last.Snapshot["summary"] == nil) {
				t.Fatal("a paid turn was lost or replayed")
			}
			if kind == "oracle" && last.Reason != beyond.ReasonRevoked || kind == "incognito" && last.Reason != beyond.ReasonStopped {
				t.Fatalf("unexpected end: %s", last.Reason)
			}
			e.want(t, e.do(e.write, "POST", path+"resume", ""), 409, "run_ended")
		})
	}
}
