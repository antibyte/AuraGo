package agent

import (
	"context"
	"encoding/json"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	"aurago/internal/config"

	openai "github.com/sashabaranov/go-openai"
)

type wasbasJSONBroker struct {
	captureBroker
	mu   sync.Mutex
	json []string
}

func (b *wasbasJSONBroker) SendJSON(s string) {
	b.mu.Lock()
	b.json = append(b.json, s)
	b.mu.Unlock()
}

// wasbasDesktopConfig is a working desktop in a temporary workspace with every gate of save and open open.
func wasbasDesktopConfig(t *testing.T) *config.Config {
	t.Helper()
	root := t.TempDir()
	cfg := &config.Config{}
	cfg.Directories.WorkspaceDir = filepath.Join(root, "workspace")
	cfg.Directories.DataDir = filepath.Join(root, "data")
	cfg.SQLite.VirtualDesktopPath = filepath.Join(root, "desktop.db")
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.AllowAgentControl = true
	cfg.VirtualDesktop.WorkspaceDir = filepath.Join(root, "desktop")
	cfg.VirtualDesktop.MaxFileSizeMB = 1
	cfg.Tools.VirtualDesktop.Enabled = true
	return cfg
}

func wasbasNativeCall(t *testing.T, arguments string) ToolCall {
	t.Helper()
	tc := NativeToolCallToToolCall(openai.ToolCall{ID: "call-1", Type: "function", Function: openai.FunctionCall{Name: "wasbas", Arguments: arguments}}, nil)
	if tc.NativeArgsMalformed {
		t.Fatalf("native arguments flagged malformed: %s (%s)", tc.NativeArgsError, arguments)
	}
	return tc
}

func TestWasBasSchemaIsStrictCompactAndNamedSafely(t *testing.T) {
	s := wasbasSchema()
	if s.Function.Name != "wasbas" {
		t.Fatalf("name = %q", s.Function.Name)
	}
	params := s.Function.Parameters.(map[string]interface{})
	if params["additionalProperties"] != false {
		t.Fatalf("the schema must refuse unknown parameters: %v", params["additionalProperties"])
	}
	if required := params["required"].([]string); !slices.Equal(required, []string{"operation"}) {
		t.Fatalf("required = %v", required)
	}
	props := params["properties"].(map[string]interface{})
	// The names that ToolCall owns keep its types (code, path and query are strings, limit and timeout_ms integers);
	// stdin, keys, max_steps and seed are no ToolCall fields (Part 0 P2-25). frames and target come with P3 and P9 (P2-4).
	types := map[string]string{"operation": "string", "code": "string", "path": "string", "stdin": "array", "keys": "string", "max_steps": "integer", "timeout_ms": "integer", "seed": "integer", "query": "string", "limit": "integer"}
	if len(props) != len(types) {
		t.Fatalf("properties = %v", props)
	}
	for name, typ := range types {
		property, ok := props[name].(map[string]interface{})
		if !ok || property["type"] != typ {
			t.Errorf("%s = %v, want type %s", name, props[name], typ)
		}
	}
	if got := props["operation"].(map[string]interface{})["enum"]; !slices.Equal(got.([]string), []string{"check", "run", "docs", "save", "open"}) {
		t.Fatalf("operations = %v", got)
	}
	if items := props["stdin"].(map[string]interface{})["items"].(map[string]interface{}); items["type"] != "string" {
		t.Fatalf("stdin items = %v", items)
	}
	// A name with one of these words is read as a network destination by the action policy.
	for name := range props {
		for _, word := range []string{"url", "uri", "link", "host", "domain", "endpoint"} {
			if strings.Contains(strings.ToLower(name), word) {
				t.Errorf("parameter %q contains %q", name, word)
			}
		}
	}
	if got := estimateSingleToolSchemaTokens(s); got > 800 {
		t.Fatalf("the wasbas schema is %d tokens, keep it at most 800", got)
	}
}

func TestWasBasNativeCallDecodesStdinKeysAndLimits(t *testing.T) {
	req := decodeWasBasArgs(wasbasNativeCall(t, `{"operation":"run","code":"Print 1\n","stdin":["Ada",0,true],"keys":"xy","max_steps":1000,"timeout_ms":2500,"seed":86401500}`))
	if req.Operation != "run" || req.Code != "Print 1\n" || !slices.Equal(req.Stdin, []string{"Ada", "0", "true"}) || req.Keys != "xy" || req.MaxSteps != 1000 || req.TimeoutMs != 2500 || req.Seed != 86401500 {
		t.Fatalf("request = %+v", req)
	}
	// stdin may also be one string with a newline between the lines.
	for _, tc := range []struct {
		arguments string
		want      []string
	}{
		{`{"operation":"run","code":"x","stdin":"Ada\n0"}`, []string{"Ada", "0"}},
		{`{"operation":"run","code":"x","stdin":"Ada\r\n0\r\n"}`, []string{"Ada", "0"}},
		{`{"operation":"run","code":"x","stdin":"\n"}`, []string{""}},
		{`{"operation":"run","code":"x","stdin":""}`, nil},
		{`{"operation":"run","code":"x"}`, nil},
	} {
		if got := decodeWasBasArgs(wasbasNativeCall(t, tc.arguments)).Stdin; !slices.Equal(got, tc.want) {
			t.Errorf("%s: stdin = %q, want %q", tc.arguments, got, tc.want)
		}
	}
	req = decodeWasBasArgs(wasbasNativeCall(t, `{"operation":"docs","query":" Mid ","limit":3}`))
	if req.Operation != "docs" || req.Query != "Mid" || req.Limit != 3 {
		t.Fatalf("docs request = %+v", req)
	}
	// Text-mode calls carry the generic fields; code that is only whitespace counts as none.
	req = decodeWasBasArgs(ToolCall{Action: "wasbas", Operation: " Check ", Code: "Print 1", Path: " WasBas/demo ", Query: "for", Limit: 2, TimeoutMs: 900})
	if req.Operation != "check" || req.Code != "Print 1" || req.Path != "WasBas/demo" || req.Query != "for" || req.Limit != 2 || req.TimeoutMs != 900 {
		t.Fatalf("text-mode request = %+v", req)
	}
	if req = decodeWasBasArgs(ToolCall{Action: "wasbas", Operation: "run", Code: "  \n", Path: "WasBas/demo"}); req.Code != "" || req.Path != "WasBas/demo" {
		t.Fatalf("blank code = %+v", req)
	}
}

// Exit criterion 2 of Part 0 through the agent: run with stdin (one string) returns stdout and error 11 at line 6.
func TestWasBasDispatchRunsAProgramWithStdin(t *testing.T) {
	code := strings.Join([]string{"Dim name As String", "Dim d As Integer", `Input "Name"; name`, `Input "Divisor"; d`, `Print "Hello "; name`, "Print 100 \x5c d", `Print "after"`}, "\n") + "\n"
	arguments, err := json.Marshal(map[string]any{"operation": "run", "code": code, "stdin": "Ada\n0"})
	if err != nil {
		t.Fatal(err)
	}
	broker := &wasbasJSONBroker{}
	dc := &DispatchContext{Cfg: &config.Config{}, Logger: testLogger, Broker: broker}
	out, ok := dispatchPlatform(context.Background(), wasbasNativeCall(t, string(arguments)), dc)
	if !ok || !strings.HasPrefix(out, "Tool Output: ") {
		t.Fatalf("dispatch = %v %s", ok, out)
	}
	for _, want := range []string{`"status":"ok"`, `"stop":"error"`, `"stdout":"Name? Ada\nDivisor? 0\nHello Ada\n"`, `"number":11`, `"message":"Division by zero"`, `"line":6`, `"source_line":"Print 100 \\ d"`} {
		if !strings.Contains(out, want) {
			t.Errorf("the answer lacks %s: %s", want, out)
		}
	}
	if len(broker.json) != 0 {
		t.Fatalf("run must not broadcast: %v", broker.json)
	}
}

func TestWasBasDispatchOpenBroadcastsOpenApp(t *testing.T) {
	broker := &wasbasJSONBroker{}
	dc := &DispatchContext{Cfg: wasbasDesktopConfig(t), Logger: testLogger, Broker: broker}
	out, ok := dispatchPlatform(context.Background(), wasbasNativeCall(t, `{"operation":"save","path":"WasBas/hello/src/main.bas","code":"Print \"hi\"\n"}`), dc)
	if !ok || !strings.Contains(out, `"status":"ok"`) || !strings.Contains(out, `"manifest_created":true`) {
		t.Fatalf("save = %v %s", ok, out)
	}
	out, ok = dispatchPlatform(context.Background(), wasbasNativeCall(t, `{"operation":"open","path":"WasBas/hello"}`), dc)
	if !ok || !strings.HasPrefix(out, "Tool Output: ") || !strings.Contains(out, `"status":"ok"`) {
		t.Fatalf("open = %v %s", ok, out)
	}
	broker.mu.Lock()
	defer broker.mu.Unlock()
	if len(broker.json) != 1 {
		t.Fatalf("broadcasts = %v (save must not broadcast, open once)", broker.json)
	}
	var msg struct {
		Type    string `json:"type"`
		Payload struct {
			ID      string `json:"id"`
			Type    string `json:"type"`
			Payload struct {
				AppID string `json:"app_id"`
				Path  string `json:"path"`
			} `json:"payload"`
		} `json:"payload"`
	}
	if err := json.Unmarshal([]byte(broker.json[0]), &msg); err != nil {
		t.Fatal(err)
	}
	p := msg.Payload
	if msg.Type != "virtual_desktop_event" || p.Type != "open_app" || p.ID == "" || p.Payload.AppID != "wasbas" || p.Payload.Path != "WasBas/hello" {
		t.Fatalf("broadcast = %s", broker.json[0])
	}
}

func TestWasBasDispatchSaveAndOpenAreDeniedWhileTheGatesAreClosed(t *testing.T) {
	for name, mutate := range map[string]func(*config.Config){
		"desktop off":            func(c *config.Config) { c.VirtualDesktop.Enabled = false },
		"agent control off":      func(c *config.Config) { c.VirtualDesktop.AllowAgentControl = false },
		"desktop tools disabled": func(c *config.Config) { c.Tools.VirtualDesktop.Enabled = false },
		"read-only desktop":      func(c *config.Config) { c.VirtualDesktop.ReadOnly = true },
	} {
		cfg := wasbasDesktopConfig(t)
		mutate(cfg)
		broker := &wasbasJSONBroker{}
		dc := &DispatchContext{Cfg: cfg, Logger: testLogger, Broker: broker}
		for _, arguments := range []string{`{"operation":"save","path":"WasBas/gated/main.bas","code":"Print 1\n"}`, `{"operation":"open","path":"WasBas/gated"}`} {
			out, ok := dispatchPlatform(context.Background(), wasbasNativeCall(t, arguments), dc)
			if !ok || !strings.Contains(out, `"status":"policy_denied"`) || len(broker.json) != 0 {
				t.Errorf("gate %s, %s: %v %s broadcasts=%d", name, arguments, ok, out, len(broker.json))
			}
		}
	}
}
