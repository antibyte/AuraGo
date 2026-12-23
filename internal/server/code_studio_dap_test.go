package server

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

const (
	dapTestInitialize = `{"seq":1,"type":"request","command":"initialize","arguments":{"adapterID":"x"}}`
	dapTestConfigured = `{"seq":3,"type":"request","command":"configurationDone"}`
)

// dapTestLaunch is a launch request the bridge accepts for the adapter.
func dapTestLaunch(adapter string, id int) string {
	switch adapter {
	case "go":
		return `{"seq":2,"type":"request","command":"launch","arguments":{"request":"launch","mode":"debug","program":"/workspace/app","output":"/tmp/aurago-dlv-` + dapTestID(id) + `"}}`
	case "node":
		return `{"seq":2,"type":"request","command":"launch","arguments":{"type":"pwa-node","request":"launch","program":"/workspace/app/main.js"}}`
	}
	return `{"seq":2,"type":"request","command":"launch","arguments":{"request":"launch","program":"/workspace/app/main.py"}}`
}

// The bytes of a message do not change, the order neither, and nothing is lost. That holds
// for members the bridge does not know and for text that looks like a path.
func TestCodeStudioDAPPassesMessagesOn(t *testing.T) {
	toAdapter := []string{
		"{ \"seq\" : 2,\"type\":\"request\",\t\"command\":\"evaluate\",\"arguments\":{\"expression\":\"open(\x5c\"/workspace/a b\x5c\") // \x5cu00e4 ä <&>\",\"frameId\":1.50}}",
		`{"seq":3,"type":"request","command":"somethingNew","future":{"a":[1,{"b":null}]}}`,
		`{"seq":4,"type":"response","request_seq":17,"success":true,"command":"runInTerminal","body":{}}`,
	}
	toPage := []string{
		`{"seq":5,"type":"event","event":"output","body":{"category":"stdout","output":"/workspace/x \u001b[31mred\n","source":{"path":"/workspace/app/main.go"}}}`,
		"{\n \"type\": \"event\", \"seq\":6 , \"event\":\"custom\",\"body\":{\"n\":1e3,\"text\":\"ä\"}}",
		`{"seq":7,"type":"response","request_seq":2,"command":"evaluate","success":false,"message":"no","body":{"error":{"id":9}}}`,
		`{"seq":8,"type":"request","command":"runInTerminal","arguments":{"args":["/workspace/x"]}}`,
	}
	for _, adapter := range []string{"go", "python", "node"} {
		t.Run(adapter, func(t *testing.T) {
			env := newDAPTestServer(t)
			page := env.page(t, adapter, 1, "cwd=/workspace/app")
			page.send(t, dapTestInitialize) // before the adapter has started
			a := env.adapter(t)
			if a.language != adapter || a.folder != "/workspace/app" || a.root != "/workspace" {
				t.Errorf("started %s in %s for %s", a.language, a.folder, a.root)
			}
			conn := a.connection(t)
			conn.requireNext(t, dapTestInitialize)
			page.send(t, toAdapter...)
			for _, want := range toAdapter {
				conn.requireNext(t, want)
			}
			conn.send(`{"seq":1,"type":"event","event":"output","body":{"category":"telemetry","output":"ptvsd","data":{"packageVersion":"1.8.23"}}}`)
			conn.send(toPage...)
			for _, want := range toPage {
				page.requireNext(t, want)
			}
			page.send(t, `{"seq":9,"type":"request","command":"disconnect","arguments":{"terminateDebuggee":true}}`)
			conn.requireDisconnect(t, true)
			if messages, reason := page.requireClose(t, websocket.CloseNormalClosure); len(messages) != 1 || !strings.Contains(messages[0], `"request_seq":9`) || reason != "debug session ended" {
				t.Errorf("end = %q, %q", messages, reason)
			}
			env.requireSessionOver(t, a)
			if log := env.log.text(); strings.Contains(log, "expression") || strings.Contains(log, "main.go") {
				t.Errorf("the log contains what was debugged:\n%s", log)
			}
		})
	}
}

// A program that writes a lot loses nothing, and a page that does not read stops it instead
// of filling the memory.
func TestCodeStudioDAPOutputFlood(t *testing.T) {
	event := func(i int, padding string) string {
		return fmt.Sprintf(`{"seq":%d,"type":"event","event":"output","body":{"category":"stdout","output":"line %d%s"}}`, i, i, padding)
	}
	t.Run("5,000 lines", func(t *testing.T) {
		env := newDAPTestServer(t)
		page := env.page(t, "python", 1)
		conn := env.adapter(t).connection(t)
		started := time.Now()
		go func() {
			for i := range 5000 {
				conn.send(event(i, ""))
			}
		}()
		for i := range 5000 {
			page.requireNext(t, event(i, ""))
		}
		if took := time.Since(started); took > 5*time.Second {
			t.Errorf("5,000 events took %s", took)
		}
	})
	t.Run("a page that does not read", func(t *testing.T) {
		env := newDAPTestServer(t)
		page := env.page(t, "go", 1)
		conn := env.adapter(t).connection(t)
		const messages, size = 200, 1 << 20
		padding := strings.Repeat("x", size)
		sent := make(chan int, messages)
		go func() {
			for i := range messages {
				conn.send(event(i, padding))
				sent <- i
			}
			close(sent)
		}()
		stalled := -1
		waitDAPTest(t, "a pause of the program", func() bool {
			before := len(sent)
			time.Sleep(500 * time.Millisecond)
			stalled = len(sent)
			return stalled > 0 && stalled == before
		})
		if stalled > messages/2 {
			t.Errorf("%d of %d MiB were taken from the program although nobody read them", stalled, messages)
		}
		for i := range messages {
			page.requireNext(t, event(i, padding))
		}
	})
}

func TestCodeStudioDAPLargeMessages(t *testing.T) {
	env := newDAPTestServer(t)
	page := env.page(t, "python", 1)
	page.send(t, dapTestInitialize)
	conn := env.adapter(t).connection(t)
	conn.requireNext(t, dapTestInitialize)

	fits := `{"seq":2,"type":"request","command":"evaluate","arguments":{"expression":"` + strings.Repeat("x", 7<<20) + `"}}`
	page.send(t, fits)
	conn.requireNext(t, fits)

	huge := strings.Repeat("y", codeStudioDAPMessageLimit)
	conn.send(`{"seq":3,"type":"response","request_seq":2,"command":"evaluate","success":true,"body":{"result":"` + huge + `"}}`)
	page.requireRefusal(t, 2, "debugger_message_too_large")
	conn.send(`{"seq":4,"type":"event","event":"output","body":{"output":"` + huge + `"}}`)
	requireDAPNotice(t, page.next(t), "debugger_message_too_large", "The debugger sent a message that is larger than 8 MiB.")
	conn.send(`{"seq":5,"type":"event","event":"stopped","body":{}}`)
	page.requireNext(t, `{"seq":5,"type":"event","event":"stopped","body":{}}`)

	_ = page.WriteMessage(websocket.TextMessage, []byte(`{"seq":6,"type":"request","command":"evaluate","arguments":{"expression":"`+huge+`"}}`))
	page.requireClose(t, websocket.CloseMessageTooBig)
	env.requireSessionOver(t, nil)
}

func TestCodeStudioDAPRequests(t *testing.T) {
	env := newDAPTestServer(t)
	id := dapTestID(1)
	for name, tc := range map[string]struct {
		query string
		want  int
	}{
		"no adapter":        {"session=" + id, http.StatusBadRequest},
		"unknown adapter":   {"adapter=ruby&session=" + id, http.StatusBadRequest},
		"no session":        {"adapter=go", http.StatusBadRequest},
		"short session":     {"adapter=go&session=abc", http.StatusBadRequest},
		"path as session":   {"adapter=go&session=../../../../../../../../../../x", http.StatusBadRequest},
		"upper case":        {"adapter=go&session=" + strings.Repeat("A", 32), http.StatusBadRequest},
		"wrong parent":      {"adapter=node&session=" + id + "&parent=x", http.StatusBadRequest},
		"folder outside":    {"adapter=go&session=" + id + "&cwd=/etc", http.StatusBadRequest},
		"folder with dots":  {"adapter=go&session=" + id + "&cwd=/workspace/../etc", http.StatusBadRequest},
		"unknown workspace": {"adapter=go&session=" + id + "&ws=ssh_none", http.StatusNotFound},
	} {
		request, _ := http.NewRequest(http.MethodGet, env.url+"/api/code-studio/dap?"+tc.query, nil)
		request.Header.Set("Origin", env.url)
		response, err := http.DefaultClient.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		_ = response.Body.Close()
		if response.StatusCode != tc.want {
			t.Errorf("%s: %d, want %d", name, response.StatusCode, tc.want)
		}
	}
	env.engine.set(func() {
		if len(env.engine.execs) != 0 {
			t.Errorf("a refused request started %q", env.engine.execs[0].Cmd)
		}
	})
}

// A socket may carry only debug requests and answers, each unambiguous.
func TestCodeStudioDAPRefusesOtherMessages(t *testing.T) {
	for name, tc := range map[string]struct {
		kind    int
		message string
		code    int
	}{
		"binary":              {websocket.BinaryMessage, dapTestInitialize, websocket.CloseUnsupportedData},
		"no JSON":             {websocket.TextMessage, `{"seq":1,`, websocket.CloseInvalidFramePayloadData},
		"two values":          {websocket.TextMessage, dapTestInitialize + dapTestInitialize, websocket.CloseInvalidFramePayloadData},
		"a list":              {websocket.TextMessage, `[` + dapTestInitialize + `]`, websocket.CloseInvalidFramePayloadData},
		"an event":            {websocket.TextMessage, `{"seq":1,"type":"event","event":"output"}`, websocket.CloseInvalidFramePayloadData},
		"no type":             {websocket.TextMessage, `{"seq":1,"command":"attach"}`, websocket.CloseInvalidFramePayloadData},
		"no seq":              {websocket.TextMessage, `{"type":"request","command":"initialize"}`, websocket.CloseInvalidFramePayloadData},
		"two commands":        {websocket.TextMessage, `{"seq":1,"type":"request","command":"initialize","command":"attach"}`, websocket.CloseInvalidFramePayloadData},
		"a hidden command":    {websocket.TextMessage, `{"seq":1,"type":"request","command":"initialize","Command":"attach"}`, websocket.CloseInvalidFramePayloadData},
		"an escaped name":     {websocket.TextMessage, "{\"seq\":1,\"type\":\"request\",\"command\":\"initialize\",\"\x5cu0063ommand\":\"attach\"}", websocket.CloseInvalidFramePayloadData},
		"a command as number": {websocket.TextMessage, `{"seq":1,"type":"request","command":7}`, websocket.CloseInvalidFramePayloadData},
	} {
		t.Run(name, func(t *testing.T) {
			env := newDAPTestServer(t)
			page := env.page(t, "python", 1)
			a := env.adapter(t)
			conn := a.connection(t)
			if err := page.WriteMessage(tc.kind, []byte(tc.message)); err != nil {
				t.Fatal(err)
			}
			page.requireClose(t, tc.code)
			conn.requireSilence(t)
			env.requireSessionOver(t, a)
		})
	}
}

// TestCodeStudioDAPSecondSocket: a session has one page.
func TestCodeStudioDAPSecondSocket(t *testing.T) {
	env := newDAPTestServer(t)
	page := env.page(t, "python", 1)
	conn := env.adapter(t).connection(t)
	env.page(t, "python", 1).requireNotice(t, codeStudioDAPCloseStartFailed, "debugger_session_open", "This debug session is already open.")
	page.send(t, dapTestInitialize)
	conn.requireNext(t, dapTestInitialize)
}
