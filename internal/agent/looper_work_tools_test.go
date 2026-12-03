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
// would drop the window, so the model must not ask for one. Today the Looper
// reaches the desktop only through invoke_tool, whose calls the run broker
// refuses; the schema guard keeps that true for every tool set.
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
