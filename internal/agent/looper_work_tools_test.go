package agent

import (
	"strings"
	"testing"

	"aurago/internal/config"

	"github.com/sashabaranov/go-openai"
)

// toolOperations returns the operation list of a tool schema.
func toolOperations(schema openai.Tool) []string {
	if schema.Function == nil {
		return nil
	}
	params, ok := schema.Function.Parameters.(map[string]interface{})
	if !ok {
		return nil
	}
	properties, ok := params["properties"].(map[string]interface{})
	if !ok {
		return nil
	}
	operation, ok := properties["operation"].(map[string]interface{})
	if !ok {
		return nil
	}
	enum, ok := operation["enum"].([]string)
	if !ok {
		return nil
	}
	return enum
}

// The work step of a Looper run may not offer an open operation: the run
// would drop the window, so the model must not ask for one. The Looper reaches
// the desktop through the focused virtual_desktop_files/virtual_desktop_apps
// tools (and invoke_tool, whose calls the run broker refuses); the schema guard
// keeps open operations out of every work tool set.
func TestGetLooperWorkToolSchemasDropsOpenOperations(t *testing.T) {
	t.Parallel()

	enabled := &config.Config{}
	enabled.VirtualDesktop.Enabled = true
	enabled.VirtualDesktop.AllowAgentControl = true
	enabled.Tools.VirtualDesktop.Enabled = true

	for _, cfg := range []*config.Config{{}, enabled} {
		for _, schema := range GetLooperWorkToolSchemas(cfg) {
			for _, op := range toolOperations(schema) {
				if desktopOpenOperations[op] {
					t.Fatalf("the work schema of %s still offers %q", schema.Function.Name, op)
				}
			}
		}
	}
}

// The restriction copies the schema: the cached one keeps its open operations
// for the finish step.
func TestRestrictDesktopOpenToolCopiesTheSchema(t *testing.T) {
	t.Parallel()

	original := openai.Tool{Type: openai.ToolTypeFunction, Function: &openai.FunctionDefinition{
		Name:        "virtual_desktop_apps",
		Description: "Open, inspect and diagnose virtual desktop apps.",
		Parameters: map[string]interface{}{
			"type": "object",
			"properties": map[string]interface{}{
				"operation": map[string]interface{}{
					"type": "string",
					"enum": []string{"open_app", "open_in_app", "list_apps", "get_app"},
				},
			},
		},
	}}
	restricted := restrictDesktopOpenTool(original)
	got := toolOperations(restricted)
	for _, op := range got {
		if desktopOpenOperations[op] {
			t.Fatalf("the restricted schema still offers %q: %v", op, got)
		}
	}
	if len(got) != 2 || got[0] != "list_apps" || got[1] != "get_app" {
		t.Fatalf("restricted operations = %v, want the remaining ones", got)
	}
	if len(toolOperations(original)) != 4 {
		t.Fatalf("the original schema was changed: %v", toolOperations(original))
	}
	if restricted.Function == original.Function {
		t.Fatal("the restricted schema must be a copy")
	}
}

// A run broker that forbids opening desktop apps turns an open into an error,
// so the model never receives the success of a window the run drops.
func TestVirtualDesktopOpenRefusalFollowsTheBroker(t *testing.T) {
	t.Parallel()

	forbidden := &DispatchContext{Broker: looperGateBroker{allow: false}}
	for _, op := range []string{"open_app", "open_in_app", "OPEN_APP"} {
		if got := virtualDesktopOpenRefusal(forbidden, op); !strings.Contains(got, "may not open desktop apps") {
			t.Fatalf("%s was not refused: %q", op, got)
		}
	}
	if got := virtualDesktopOpenRefusal(forbidden, "write_file"); got != "" {
		t.Fatalf("a write must pass: %q", got)
	}

	allowed := &DispatchContext{Broker: looperGateBroker{allow: true}}
	if got := virtualDesktopOpenRefusal(allowed, "open_app"); got != "" {
		t.Fatalf("the finish step may open: %q", got)
	}
	plain := &DispatchContext{}
	if got := virtualDesktopOpenRefusal(plain, "open_app"); got != "" {
		t.Fatalf("a run without the gate keeps its opens: %q", got)
	}
}

// looperGateBroker is a run broker that decides about desktop windows.
type looperGateBroker struct {
	NoopBroker
	allow bool
}

// AllowsDesktopOpen reports whether this dispatch may open a desktop app.
func (b looperGateBroker) AllowsDesktopOpen() bool {
	return b.allow
}

func TestGetLooperToolSchemasOffersTheDesktopFileAndAppTools(t *testing.T) {
	t.Parallel()

	enabled := &config.Config{}
	enabled.VirtualDesktop.Enabled = true
	enabled.VirtualDesktop.AllowAgentControl = true
	enabled.Tools.VirtualDesktop.Enabled = true

	find := func(schemas []openai.Tool, name string) (openai.Tool, bool) {
		for _, s := range schemas {
			if s.Function != nil && s.Function.Name == name {
				return s, true
			}
		}
		return openai.Tool{}, false
	}
	has := func(ops []string, op string) bool {
		for _, o := range ops {
			if o == op {
				return true
			}
		}
		return false
	}

	for _, name := range []string{"virtual_desktop_files", "virtual_desktop_apps"} {
		if _, ok := find(GetLooperToolSchemas(&config.Config{}), name); ok {
			t.Fatalf("%s offered with the desktop disabled", name)
		}
		if _, ok := find(GetLooperWorkToolSchemas(&config.Config{}), name); ok {
			t.Fatalf("%s offered in the work set with the desktop disabled", name)
		}
	}

	full := GetLooperToolSchemas(enabled)
	work := GetLooperWorkToolSchemas(enabled)
	apps, ok := find(full, "virtual_desktop_apps")
	if !ok {
		t.Fatal("the Looper set lacks virtual_desktop_apps")
	}
	if _, ok := find(full, "virtual_desktop_files"); !ok {
		t.Fatal("the Looper set lacks virtual_desktop_files")
	}
	if !has(toolOperations(apps), "open_in_app") {
		t.Fatalf("virtual_desktop_apps must offer open_in_app for the finish step: %v", toolOperations(apps))
	}

	workFiles, ok := find(work, "virtual_desktop_files")
	if !ok {
		t.Fatal("the work set lacks virtual_desktop_files")
	}
	for _, op := range []string{"write_file", "read_file", "patch_file"} {
		if !has(toolOperations(workFiles), op) {
			t.Fatalf("work virtual_desktop_files lacks %s: %v", op, toolOperations(workFiles))
		}
	}
	workApps, ok := find(work, "virtual_desktop_apps")
	if !ok {
		t.Fatal("the work set lacks virtual_desktop_apps")
	}
	ops := toolOperations(workApps)
	if has(ops, "open_app") || has(ops, "open_in_app") || !has(ops, "list_apps") {
		t.Fatalf("work virtual_desktop_apps operations = %v", ops)
	}
}
