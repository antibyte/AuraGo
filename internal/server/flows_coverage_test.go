package server

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"reflect"
	"slices"
	"strings"
	"testing"

	"aurago/internal/agent"
	"aurago/internal/config"
	"aurago/internal/flows"
	"aurago/internal/storeapps"
	"aurago/internal/tools"
	openai "github.com/sashabaranov/go-openai"
)

func TestFlowOperationRestrictions(t *testing.T) {
	caps := flowCapabilities{}
	schema := func(ops ...string) map[string]any {
		return map[string]any{"properties": map[string]any{"operation": map[string]any{"enum": ops}}}
	}
	ops := func(s map[string]any) []string {
		return s["properties"].(map[string]any)["operation"].(map[string]any)["enum"].([]string)
	}
	native := schema("trigger", "list_flows")
	if !slices.Equal(ops(caps.restrict("node_red", native)), []string{"list_flows"}) || len(ops(native)) != 2 {
		t.Fatal("restricted native schema changed")
	}
	if caps.restrict("stirling_pdf", schema("ocr")) != nil {
		t.Fatal("processing without grant")
	}
	caps.grants[3] = true
	if caps.restrict("stirling_pdf", schema("ocr")) != nil {
		t.Fatal("restored absent signing operation")
	}
	if !slices.Equal(ops(caps.restrict("stirling_pdf", schema("cert_sign", "ocr"))), []string{"cert_sign"}) {
		t.Fatal("signing-only selector")
	}
	find := schema("search", "get")
	if !slices.Equal(ops(caps.restrict("findit", find)), []string{"search", "get", "location_contents"}) || len(ops(find)) != 2 {
		t.Fatal("location read leaked to native tools")
	}
}

func TestFlowWatchOptions(t *testing.T) {
	srv, _ := newFlowsTestServer(t)
	acct := config.EmailAccount{ID: "watched", WatchEnabled: true, IMAPHost: "example.test", Username: "test", Password: "fixture", ReadOnly: true}
	other := acct
	other.ID = "other"
	denied := false
	other.AgentAccess = &denied
	srv.Cfg.EmailAccounts = []config.EmailAccount{acct, other, {ID: "disabled", Disabled: true}}
	options, err := srv.flowOptions(t.Context(), "email_watch_accounts", "de")
	if err != nil || !slices.Equal(c19OptionValues(options), []string{"", "watched"}) {
		t.Fatalf("watch options %+v: %v", options, err)
	}
}

// Review both sides of every selection. A filtered operation disappearing
// upstream matters just as much as an unexpected new generic operation.
func TestFlowNativeCoverage(t *testing.T) {
	var flags agent.ToolFeatureFlags
	f := reflect.ValueOf(&flags).Elem()
	for i := 0; i < f.NumField(); i++ {
		if f.Field(i).Kind() == reflect.Bool {
			f.Field(i).SetBool(true)
		}
	}
	schemas := agent.BuildNativeToolSchemas("", nil, flags, slog.Default())
	cfg := &config.Config{}
	env := &flowCatalogEnv{current: func() *config.Config { return cfg }, schemas: func(*config.Config) []openai.Tool { return schemas }}
	reg := flows.NewRegistry()
	if err := flows.RegisterCatalog(reg, nil); err != nil {
		t.Fatal(err)
	}
	env.refreshRegistry(reg, cfg)
	curated := map[string]bool{}
	for _, d := range reg.All() {
		if !strings.HasPrefix(d.Type, flows.GenericTypePrefix) {
			curated[d.Tool] = true
		}
	}
	var lines []string
	for _, s := range schemas {
		name := s.Function.Name
		def, ok := reg.Lookup("tool." + name)
		class := "excluded"
		if curated[name] || name == "brave_search" {
			class = "dedicated"
		}
		if flowToolSpends(name) {
			class = "cost"
		}
		served := map[string]bool{}
		if ok {
			class = "generic"
			if curated[name] {
				class = "both"
			}
			for _, p := range def.Params {
				if p.Name == "operation" || p.Name == "action" {
					for _, choice := range p.Options {
						served[choice.Value] = true
					}
					break
				}
			}
		}
		schema := flowSchemaMap(s.Function.Parameters)
		props, _ := schema["properties"].(map[string]any)
		selector := "operation"
		if props[selector] == nil {
			selector = "action"
		}
		param, _ := props[selector].(map[string]any)
		var ops []string
		if values := reflect.ValueOf(param["enum"]); values.IsValid() && values.Kind() == reflect.Slice {
			for i := 0; i < values.Len(); i++ {
				op := fmt.Sprint(values.Index(i).Interface())
				prefix := ""
				if ok && !served[op] {
					prefix = "-"
				}
				ops = append(ops, prefix+op)
			}
		}
		slices.Sort(ops)
		lines = append(lines, strings.TrimSpace(name+" "+class+" "+strings.Join(ops, " ")))
	}
	slices.Sort(lines)
	const file = "testdata/easydrag-coverage.txt"
	got := strings.Join(lines, "\n") + "\n"
	if os.Getenv("AURAGO_UPDATE_FLOW_COVERAGE") == "1" {
		if err := os.WriteFile(file, []byte(got), 0644); err != nil {
			t.Fatal(err)
		}
	}
	data, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	want := strings.ReplaceAll(string(data), "\r\n", "\n")
	if want != got {
		for _, l := range lines {
			if !strings.Contains("\n"+want, "\n"+l+"\n") {
				t.Errorf("review EasyDrag classification: %s", l)
			}
		}
		t.Fatal("native coverage changed. Review permissions, costs, retries, forms and fixtures before refreshing testdata/easydrag-coverage.txt")
	}
}

func TestFlowStoreDeliveryAndBindingChanges(t *testing.T) {
	cfg := &config.Config{}
	cfg.Directories.ToolsDir = t.TempDir()
	cfg.Directories.SkillsDir = t.TempDir()
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.AllowAgentControl = true
	cfg.Tools.VirtualDesktop.Enabled = true
	cfg.Agent.AllowNetworkRequests = true
	cfg.Agent.AllowFilesystemWrite = true
	cfg.Docker.Enabled = true
	srv := &Server{Cfg: cfg, Logger: slog.Default()}
	srv.bindRuntimePermissions()
	t.Cleanup(func() { tools.SetRuntimePermissionResolver(nil) })
	env := newFlowCatalogEnv(srv)
	reg := flows.NewRegistry()
	if err := flows.RegisterCatalog(reg, env); err != nil {
		t.Fatal(err)
	}
	tools.SetStoreApplications(nil, nil)
	defer tools.SetStoreApplications(nil, nil)
	check := func(want bool) {
		env.refreshRegistry(reg, cfg)
		for _, name := range []string{"node_red", "olivetin", "beszel", "filebrowser", "stirling_pdf", "ziro_export"} {
			if _, ok := reg.Lookup("tool." + name); ok != want || env.toolNames(cfg)[name] != want {
				t.Fatalf("%s binding: %v, want %v", name, ok, want)
			}
		}
		for _, name := range []string{"forma_model", "code_studio_workspace", "storymaker", "tubewatch"} {
			if _, ok := reg.Lookup("tool." + name); ok {
				t.Errorf("%s unexpectedly active", name)
			}
		}
	}
	check(false)
	calls := 0
	accepted := false
	tools.SetStoreApplications(func(ctx context.Context, id string, r tools.StoreAppRequest) (any, error) {
		calls++
		if accepted {
			return map[string]any{"status": "accepted", "completed": false}, nil
		}
		if id == "olivetin" {
			return map[string]any{"status": "unknown", "uncertain": true, "action_id": r.ActionID, "execution_id": "tracking-123"}, nil
		}
		return nil, storeapps.ErrUncertain
	}, func(id string) bool { return true })
	check(true)
	engine := flows.NewEngine(reg, &flows.Services{Tools: newFlowToolInvoker(srv, env), Clock: flows.RealClock()}, srv.Logger, 1)
	for _, tc := range []struct {
		name, op, id string
		accepted     bool
	}{{"node_red", "trigger", "node_id", false}, {"olivetin", "execute", "action_id", false}, {"node_red", "trigger", "node_id", true}} {
		accepted = tc.accepted
		calls = 0
		flow := &flows.Flow{ID: "flow_aaaaaaaaaa", Schema: 1, Name: "test", Kind: flows.KindFlow, Nodes: []flows.Node{{ID: "n_aaaaaaaa", Type: "trigger.manual", TypeVersion: 1, Key: "manual"}, {ID: "n_bbbbbbbb", Type: "tool." + tc.name, TypeVersion: 1, Key: "example", Params: map[string]any{"operation": tc.op, tc.id: "sample"}, Settings: flows.NodeSettings{Retry: flows.RetryPolicy{Count: 3}, OnError: flows.ErrorStop}}}, Edges: []flows.Edge{{ID: "e_aaaaaaaa", Source: flows.PortRef{Node: "n_aaaaaaaa", Port: "out"}, Target: flows.PortRef{Node: "n_bbbbbbbb", Port: "in"}}}}
		res := engine.Execute(t.Context(), flows.RunRequest{RunID: "run_test", Mode: flows.ModeTest, Flow: flow, TriggerNode: "n_aaaaaaaa"}, nil)
		if calls != 1 || len(res.Steps) < 2 {
			t.Fatalf("%s calls=%d status=%s error=%s", tc.name, calls, res.Status, res.ErrorMessage)
		}
		step := res.Steps[len(res.Steps)-1]
		if accepted {
			if res.Status != flows.RunSuccess || step.Output["outcome"] != "accepted" || step.Output["completed"] != false {
				t.Fatalf("expected accepted: %+v", step)
			}
		} else if step.ErrorCode != "FLOW_TOOL_UNCERTAIN" || !step.EffectUncertain || tc.name == "olivetin" && !strings.Contains(step.ErrorMessage, "tracking-123") {
			t.Fatalf("lost uncertainty: %+v", step)
		}
	}
	tools.SetStoreApplications(nil, nil)
	check(false)
}
