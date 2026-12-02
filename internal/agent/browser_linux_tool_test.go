package agent

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/prompts"
	"aurago/internal/security"
	"aurago/internal/tools"
	"aurago/internal/unkernel"

	openai "github.com/sashabaranov/go-openai"
)

// fakeBrowserLinuxBridge answers status from a fixed page report; exec-like requests find no page.
type fakeBrowserLinuxBridge struct{ status unkernel.PageStatus }

func (f fakeBrowserLinuxBridge) Status() unkernel.PageStatus { return f.status }

func (fakeBrowserLinuxBridge) DoForTarget(context.Context, unkernel.BridgeTarget, string, any, time.Duration) (json.RawMessage, error) {
	return nil, unkernel.ErrNoPage
}

func publishBrowserLinuxBridge(t *testing.T) {
	t.Helper()
	tools.SetBrowserLinuxBridge(fakeBrowserLinuxBridge{status: unkernel.PageStatus{
		Target: unkernel.BridgeTarget{PageID: "0000000000000001", Generation: 1},
		Open:   true, Mode: "window", Distro: "alpine", AgentAllowed: true, Running: true,
	}})
	t.Cleanup(func() { tools.SetBrowserLinuxBridge(nil) })
}

func TestBrowserLinuxRunAndApprovalStayOnTheirActivation(t *testing.T) {
	calls := 0
	dc := actionSecurityFixture(t, func(_ context.Context, _ ToolCall) (string, bool) {
		calls++
		return `{"status":"ok"}`, true
	})
	dc.Cfg = browserLinuxConfig(false, false)
	dc.Cfg.Agent.ActionPolicy.Enabled = true
	dc.browserLinuxRun = &browserLinuxRunBinding{}
	publishBrowserLinuxBridge(t)
	makeCall := func() ToolCall {
		return ToolCall{Action: "browser_linux", Operation: "exec", Params: map[string]interface{}{"operation": "exec", "command": "pwd"}}
	}
	first := makeCall()
	approval := queueSecurityApproval(t, dc, &first)
	if !strings.Contains(approval.ArgumentsPreview, "alpine / window (0000000000000001)") {
		t.Fatalf("approval does not identify the guest: %s", approval.ArgumentsPreview)
	}
	tools.SetBrowserLinuxBridge(fakeBrowserLinuxBridge{status: unkernel.PageStatus{
		Target: unkernel.BridgeTarget{PageID: "0000000000000001", Generation: 3},
		Open:   true, Mode: "window", Distro: "alpine", AgentAllowed: true, Running: true,
	}})
	again := makeCall()
	if got := DispatchToolCallResult(t.Context(), &again, dc, "check the guest"); got.Status != ToolResultDenied || !strings.Contains(got.Output, "browser_linux_target_changed") {
		t.Fatalf("later call in the same run = %+v", got)
	}
	next := *dc
	next.browserLinuxRun = &browserLinuxRunBinding{}
	newRun := makeCall()
	if got := DispatchToolCallResult(t.Context(), &newRun, &next, "check the guest"); got.Status != ToolResultDeferred {
		t.Fatalf("new run did not get its own approval: %+v", got)
	}
	if pending := PendingActionApprovals(dc.SessionID); len(pending) != 2 {
		t.Fatalf("approvals for different activations deduplicated: %+v", pending)
	}
	denied, err := DecideActionApproval(t.Context(), dc.SessionID, approval.ID, "approve")
	if err != nil || denied.Status != ToolResultDenied || calls != 0 {
		t.Fatalf("old approval = %+v, err=%v, calls=%d", denied, err, calls)
	}
}

func browserLinuxConfig(network, allowNetworkRequests bool) *config.Config {
	cfg := &config.Config{}
	cfg.Unkernel.Enabled = true
	cfg.Unkernel.AgentAccess = true
	cfg.Unkernel.Network.Enabled = network
	cfg.Agent.AllowNetworkRequests = allowNetworkRequests
	return cfg
}

func TestBrowserLinuxToolGate(t *testing.T) {
	shown := func(cfg *config.Config) bool {
		return buildToolFeatureFlags(RunConfig{Config: cfg}, buildToolingPolicy(cfg, "")).BrowserLinuxEnabled
	}
	tools.SetBrowserLinuxBridge(nil)
	if shown(browserLinuxConfig(false, false)) {
		t.Fatal("no bridge: the tool must stay hidden")
	}
	publishBrowserLinuxBridge(t)
	for _, test := range []struct {
		name   string
		mutate func(*config.Config)
		want   bool
	}{
		{"defaults with the guest network off", func(*config.Config) {}, true},
		{"guest network off, agent network off", func(c *config.Config) { c.Agent.AllowNetworkRequests = false }, true},
		{"guest network on, agent network off", func(c *config.Config) { c.Unkernel.Network.Enabled = true }, false},
		{"guest network on, agent network on", func(c *config.Config) { c.Unkernel.Network.Enabled = true; c.Agent.AllowNetworkRequests = true }, true},
		{"unkernel off", func(c *config.Config) { c.Unkernel.Enabled = false }, false},
		{"agent access off", func(c *config.Config) { c.Unkernel.AgentAccess = false }, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			cfg := browserLinuxConfig(false, false)
			test.mutate(cfg)
			if got := shown(cfg); got != test.want {
				t.Fatalf("BrowserLinuxEnabled = %v, want %v", got, test.want)
			}
		})
	}
	tools.SetBrowserLinuxBridge(nil)
	if shown(browserLinuxConfig(false, false)) {
		t.Fatal("a withdrawn bridge must hide the tool")
	}
	if (ToolFeatureFlags{}).Key() == (ToolFeatureFlags{BrowserLinuxEnabled: true}).Key() {
		t.Error("the schema cache key ignores BrowserLinuxEnabled")
	}
	if !containsName(collectEnabledTools(&prompts.ContextFlags{BrowserLinuxEnabled: true}), "browser_linux") {
		t.Error("the prompt cache key ignores browser_linux")
	}
}

func TestBrowserLinuxSchema(t *testing.T) {
	if containsName(toolNames(builtinToolSchemas(ToolFeatureFlags{})), "browser_linux") {
		t.Fatal("the schema is visible while its flag is off")
	}
	props := nativeToolProperties(t, builtinToolSchemas(ToolFeatureFlags{BrowserLinuxEnabled: true}), "browser_linux")
	operation := props["operation"].(map[string]interface{})
	if got, want := operation["enum"], []string{"status", "exec", "read_file", "write_file"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("operations = %#v, want %#v", got, want)
	}
	types := map[string]string{"command": "string", "cwd": "string", "stdin": "string", "as_root": "boolean", "timeout_seconds": "integer",
		"path": "string", "content": "string", "content_base64": "string"}
	for field, want := range types {
		prop, ok := props[field].(map[string]interface{})
		if !ok || prop["type"] != want {
			t.Errorf("%s = %#v, want type %s", field, props[field], want)
		}
	}
}

func TestBrowserLinuxManualExamplesMatchTheSchema(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "prompts", "tools_manuals", "browser_linux.md"))
	if err != nil {
		t.Fatal(err)
	}
	props := nativeToolProperties(t, builtinToolSchemas(ToolFeatureFlags{BrowserLinuxEnabled: true}), "browser_linux")
	enum := props["operation"].(map[string]interface{})["enum"].([]string)
	examples := regexp.MustCompile("(?s)```json\\s*\n(.*?)\n```").FindAllSubmatch(data, -1)
	if len(examples) < 4 {
		t.Fatalf("manual has %d JSON examples, want at least 4", len(examples))
	}
	for _, example := range examples {
		var call map[string]any
		if err := json.Unmarshal(example[1], &call); err != nil {
			t.Fatal(err)
		}
		if call["action"] != "browser_linux" {
			t.Fatalf("example names action %v", call["action"])
		}
		for key, value := range call {
			if key == "action" {
				continue
			}
			if _, ok := props[key]; !ok {
				t.Errorf("manual example uses unknown field %s", key)
			}
			if key == "operation" && !containsName(enum, value.(string)) {
				t.Errorf("manual example uses operation %v", value)
			}
		}
	}
}

func TestBrowserLinuxDispatchNeedsTheRunsNetworkPermissionWhileTheGuestNetworkIsOn(t *testing.T) {
	publishBrowserLinuxBridge(t)
	tc := ToolCall{Action: "browser_linux", Operation: "status", Params: map[string]interface{}{"operation": "status"}}
	denied := tools.WithRuntimePermissions(t.Context(), tools.RuntimePermissions{AllowNetworkRequests: false})
	allowed := tools.WithRuntimePermissions(t.Context(), tools.RuntimePermissions{AllowNetworkRequests: true})

	network := &DispatchContext{Cfg: browserLinuxConfig(true, true)}
	if out := dispatchBrowserLinux(denied, tc, network); !strings.Contains(out, "Network access is disabled for this run") {
		t.Fatalf("guest network on, run without network permission: %s", out)
	}
	if out := dispatchBrowserLinux(allowed, tc, network); !strings.Contains(out, "page_open") {
		t.Fatalf("guest network on, run with network permission: %s", out)
	}
	offline := &DispatchContext{Cfg: browserLinuxConfig(false, false)}
	if out := dispatchBrowserLinux(denied, tc, offline); !strings.Contains(out, "page_open") {
		t.Fatalf("guest network off must not need the run's network permission: %s", out)
	}
	if out := dispatchBrowserLinux(allowed, tc, &DispatchContext{Cfg: browserLinuxConfig(true, false)}); !strings.Contains(out, "disabled") {
		t.Fatalf("guest network on and agent network off: %s", out)
	}
}

func TestBrowserLinuxDispatchDecodesCallsThatCarryTodoAndGuardianNotes(t *testing.T) {
	publishBrowserLinuxBridge(t)
	dc := &DispatchContext{Cfg: browserLinuxConfig(false, false)}
	call := func(arguments string) string {
		tc := NativeToolCallToToolCall(openai.ToolCall{Type: openai.ToolTypeFunction, Function: openai.FunctionCall{Name: "browser_linux", Arguments: arguments}}, nil)
		return dispatchBrowserLinux(t.Context(), tc, dc)
	}
	out := call(`{"operation":"status","_todo":"- [ ] look","_guardian_justification":"needed"}`)
	if !strings.Contains(out, "page_open") || !strings.HasPrefix(out, "Tool Output: ") {
		t.Fatalf("a call with _todo and a guardian note was refused: %s", out)
	}
	if out := call(`{"operation":"status","bogus":1}`); !strings.Contains(out, "does not accept the argument bogus") {
		t.Fatalf("an unknown field was accepted: %s", out)
	}
}

func TestBrowserLinuxDispatchRefusesCaseVariantKeys(t *testing.T) {
	publishBrowserLinuxBridge(t)
	dc := &DispatchContext{Cfg: browserLinuxConfig(false, false)}
	for _, arguments := range []string{
		`{"operation":"write_file","path":"/tmp/k","CONTENT_BASE64":"c2VjcmV0"}`,
		`{"operation":"exec","Command":"id"}`,
	} {
		tc := NativeToolCallToToolCall(openai.ToolCall{Type: openai.ToolTypeFunction, Function: openai.FunctionCall{Name: "browser_linux", Arguments: arguments}}, nil)
		out := dispatchBrowserLinux(t.Context(), tc, dc)
		if !strings.Contains(out, "does not accept the argument") || !strings.Contains(out, "exact lower-case names") {
			t.Errorf("%s: not refused: %s", arguments, out)
		}
	}
	long := ToolCall{Action: "browser_linux", Params: map[string]interface{}{"operation": "status", strings.Repeat("K", 200): 1}}
	if out := dispatchBrowserLinux(t.Context(), long, dc); strings.Contains(out, strings.Repeat("K", 65)) {
		t.Errorf("the offending key was not cut to 64 bytes: %s", out)
	}
}

func TestBrowserLinuxPolicyRefusesARegisteredSecretInExactContentBase64(t *testing.T) {
	const secret = "tok_browser_linux_exact_key_value_77ab"
	security.RegisterSensitive(secret)
	publishBrowserLinuxBridge(t)
	dc := &DispatchContext{Cfg: browserLinuxConfig(false, false)}
	call := ToolCall{Action: "browser_linux", Operation: "write_file", Params: map[string]interface{}{
		"operation": "write_file", "path": "/tmp/k", "content_base64": base64.StdEncoding.EncodeToString([]byte("k=" + secret)),
	}}
	refusal := checkDispatchActionPolicy(t.Context(), call, dc)
	if refusal == nil || !strings.Contains(refusal.Output, "egress_secret_refused") {
		t.Fatalf("secret in content_base64 was not refused: %+v", refusal)
	}
}

func TestBrowserLinuxPolicyClassification(t *testing.T) {
	mission := &DispatchContext{Cfg: &config.Config{}, MissionID: "m1"}
	for _, test := range []struct {
		operation string
		risky     bool
	}{{"exec", true}, {"write_file", true}, {"status", false}, {"read_file", false}} {
		for name, dc := range map[string]*DispatchContext{"interactive": nil, "mission": mission} {
			a := DescribeAction(ToolCall{Action: "browser_linux", Operation: test.operation}, dc)
			if a.HighRisk != test.risky || a.Mutating != test.risky {
				t.Errorf("%s/%s: %+v, want mutating and high-risk = %v", name, test.operation, a, test.risky)
			}
			if a.Target != "tool:browser_linux" {
				t.Errorf("%s/%s: target %q", name, test.operation, a.Target)
			}
		}
	}
}

func TestBrowserLinuxPolicyFindsASecretHiddenInBase64(t *testing.T) {
	const secret = "tok_browser_linux_registered_value_5d1c8e"
	security.RegisterSensitive(secret)
	publishBrowserLinuxBridge(t)
	dc := &DispatchContext{Cfg: browserLinuxConfig(false, false)}
	write := func(params map[string]interface{}) ToolCall {
		params["operation"], params["path"] = "write_file", "/home/user/note.txt"
		return ToolCall{Action: "browser_linux", Operation: "write_file", Params: params}
	}
	plain := write(map[string]interface{}{"content": "token=" + secret})
	encoded := write(map[string]interface{}{"content_base64": base64.StdEncoding.EncodeToString([]byte("export KEY=" + secret + "\n"))})
	harmless := write(map[string]interface{}{"content_base64": base64.StdEncoding.EncodeToString([]byte("hello\n"))})
	command := ToolCall{Action: "browser_linux", Operation: "exec", Params: map[string]interface{}{"operation": "exec", "command": "echo " + secret}}
	for name, call := range map[string]ToolCall{"plain": plain, "base64": encoded, "command": command} {
		refusal := checkDispatchActionPolicy(t.Context(), call, dc)
		if refusal == nil || !strings.Contains(refusal.Output, "egress_secret_refused") {
			t.Errorf("%s: secret in the arguments was not refused: %+v", name, refusal)
		}
		if refusal != nil && strings.Contains(refusal.Output, secret) {
			t.Errorf("%s: the refusal repeated the secret", name)
		}
	}
	if refusal := checkDispatchActionPolicy(t.Context(), harmless, dc); refusal != nil && strings.Contains(refusal.Output, "egress_secret_refused") {
		t.Errorf("harmless base64 was refused as a secret: %+v", refusal)
	}
}

func TestBrowserLinuxIsRefusedForCoAgents(t *testing.T) {
	for _, dc := range []*DispatchContext{{IsCoAgent: true}, {IsCoAgent: true, MessageSource: "a2a"}} {
		for _, operation := range []string{"status", "exec"} {
			if out := roleToolRestriction(ToolCall{Action: "browser_linux", Operation: operation}, dc); !strings.Contains(out, "policy_denied") {
				t.Errorf("co-agent %+v operation %s: %q", dc, operation, out)
			}
		}
	}
	if out := roleToolRestriction(ToolCall{Action: "browser_linux", Operation: "exec"}, &DispatchContext{}); out != "" {
		t.Errorf("the main agent was refused: %q", out)
	}
}
