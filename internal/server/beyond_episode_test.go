package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"testing"

	"aurago/internal/beyond"
	"aurago/internal/beyond/incognito"
	"aurago/internal/beyond/oracle"
	"aurago/internal/beyond/stuhkreis"
	openai "github.com/sashabaranov/go-openai"
)

func TestBeyondEpisodePreflight(t *testing.T) {
	e := beyondFixture(t)
	e.s.Cfg.Beyond.MaxCallsPerDay = 1
	rt, err := e.s.acquireBeyond()
	if err != nil || !rt.counter().Reserve(1, 1) {
		t.Fatal("cannot simulate a full daily quota", err)
	}
	cast := beyondDecodeBody[stuhkreis.Cast](t, e.do(e.write, "POST", "/incognito/cast", ""))
	body := fmt.Sprintf(`{"cast_id":%q,"mission":"restaurant"}`, cast.ID)
	e.want(t, e.do(e.write, "POST", "/incognito/start", body), 429, beyond.ReasonDailyLimit)
	e.want(t, e.do(e.write, "POST", "/oracle/start", `{"revision":0}`), 429, beyond.ReasonDailyLimit)
	if _, ok := rt.troupes.Peek(cast.ID); !ok || len(e.fake.seen()) != 0 {
		t.Fatal("a refused start consumed a cast or called the model")
	}
}

func TestBeyondRaccoonRun(t *testing.T) {
	e := beyondFixture(t)
	n := 0
	e.fake.respond = func(req openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		choice := episodeChoice{Move: "trust", Text: "In Ordnung.", Signal: "none"}
		if n%4 < 3 && n/4 < 5 {
			choice.Move = incognito.Find("restaurant").Beats[n/4].Need[n%4]
			if strings.Contains(req.Messages[0].Content, "cannot talk") {
				choice.Text = ""
			}
		}
		n++
		raw, _ := json.Marshal(choice)
		return beyondTextAnswer(string(raw))
	}
	e.want(t, e.do(e.read, "POST", "/incognito/cast", ""), http.StatusForbidden, "")
	cast := beyondDecodeBody[stuhkreis.Cast](t, e.do(e.write, "POST", "/incognito/cast", ""))
	if len(cast.Seats) != 3 {
		t.Fatalf("cast %+v", cast)
	}
	body := fmt.Sprintf(`{"cast_id":%q,"mission":"restaurant","locale":"de"}`, cast.ID)
	w := e.do(e.write, "POST", "/incognito/start", body)
	e.want(t, w, 200, "")
	e.want(t, e.do(e.write, "POST", "/incognito/start", body), 404, "unknown_cast")
	run := e.waitRun(t, beyondDecodeBody[map[string]string](t, w)["run_id"])
	if run.Status != beyond.StatusFinished || run.Snapshot["scene"].(map[string]any)["outcome"] != "won" || len(e.fake.seen()) != 20 {
		t.Fatalf("run %s %s (%d calls)", run.Status, run.Reason, len(e.fake.seen()))
	}
	for _, req := range e.fake.seen() {
		if len(req.Tools) > 0 {
			t.Fatal("episode offered tools")
		}
	}
}

func TestBeyondOraclePersistence(t *testing.T) {
	e := beyondFixture(t)
	read := func() oracle.Day {
		w := e.do(e.read, "GET", "/oracle/village", "")
		e.want(t, w, 200, "")
		return beyondDecodeBody[oracle.Day](t, w)
	}
	if read().Village.Day != 0 {
		t.Fatal("initial day")
	}
	e.want(t, e.do(e.write, "POST", "/oracle/new", `{"revision":0}`), 400, "invalid_request")
	e.want(t, e.do(e.read, "POST", "/oracle/start", `{"revision":0}`), 403, "")
	e.fake.wait = make(chan struct{})
	start := func() string {
		w := e.do(e.write, "POST", "/oracle/start", `{"revision":0,"locale":"de"}`)
		e.want(t, w, 200, "")
		return beyondDecodeBody[map[string]string](t, w)["run_id"]
	}
	id := start()
	e.waitEvent(t, id, "thinking")
	e.want(t, e.do(e.write, "POST", "/oracle/new", `{"revision":0,"confirm":true}`), 409, "village_busy")
	e.want(t, e.do(e.write, "POST", "/oracle/start", `{"revision":0}`), 409, "village_busy")
	e.want(t, e.do(e.read, "POST", "/run/"+id+"/stop", ""), 200, "")
	if e.waitRun(t, id).Status != beyond.StatusStopped || read().Village.Revision != 0 {
		t.Fatal("stop persisted")
	}
	n := 0
	e.fake.mu.Lock()
	e.fake.wait = nil
	e.fake.respond = func(req openai.ChatCompletionRequest) openai.ChatCompletionResponse {
		act := []string{"knock", "lure", "sign", "approve"}[n]
		n++
		place := 12
		if act == "approve" {
			place = 0
		}
		return beyondTextAnswer(fmt.Sprintf(`{"move":%q,"place":%d,"text":"Hoch die Flügel!","signal":"none"}`, act, place))
	}
	e.fake.mu.Unlock()
	run := e.waitRun(t, start())
	if run.Status != beyond.StatusFinished || read().Village.Day != 1 {
		t.Fatalf("day %s %s", run.Status, run.Reason)
	}
	entries := beyondDecodeBody[map[string][]oracle.Entry](t, e.do(e.read, "GET", "/oracle/chronicle", ""))["entries"]
	if len(entries) != 1 || !entries[0].Won {
		t.Fatal(entries)
	}
	e.want(t, e.do(e.write, "POST", "/oracle/new", `{"revision":0,"confirm":true}`), 409, "village_changed")
	e.want(t, e.do(e.write, "POST", "/oracle/new", `{"revision":1,"confirm":true}`), 200, "")
	if v := read().Village; v.Day != 0 || v.Revision != 2 {
		t.Fatal(v)
	}
}

func TestBeyondEpisodeSpeech(t *testing.T) {
	e := beyondFixture(t)
	e.s.Cfg.TTS.Provider = "phonon"
	ready, synth := beyondPhononReady, beyondPhononSynthesize
	t.Cleanup(func() { beyondPhononReady, beyondPhononSynthesize = ready, synth })
	beyondPhononReady = func(string, string, string) bool { return true }
	count := 0
	beyondPhononSynthesize = func(ctx context.Context, _, _, locale, voice, line string) ([]byte, error) {
		count++
		if locale != "de" || line != "Forelle!" || voice == "" {
			t.Fatal("wrong speech input")
		}
		return []byte("RIFF fixture"), nil
	}
	rt, err := e.s.acquireBeyond()
	if err != nil {
		t.Fatal(err)
	}
	for _, kind := range []beyond.Kind{beyond.KindIncognito, beyond.KindOracle} {
		run, err := rt.store.Create(kind, map[string]any{"locale": "de"}, func() {})
		if err != nil {
			t.Fatal(err)
		}
		path := func(event string) string {
			ev := run.Append(event, map[string]any{"text": "Forelle!", "persona": "thinker"})
			return "/run/" + run.ID + "/speech/" + strconv.FormatInt(ev.Seq, 10)
		}
		line := path("dialogue")
		e.want(t, e.do(e.read, "POST", line, ""), 403, "")
		e.want(t, e.do(e.write, "POST", path("frame"), ""), 404, "unknown_speech")
		e.want(t, e.do(e.write, "POST", path("turn"), ""), 404, "unknown_speech")
		e.want(t, e.do(e.write, "POST", line, `{"text":"another line"}`), 400, "invalid_request")
		e.want(t, e.do(e.write, "POST", line, ""), 200, "")
		run.SetStatus(beyond.StatusFinished, "")
	}
	if count != 2 {
		t.Fatalf("synthesized %d lines", count)
	}
}
