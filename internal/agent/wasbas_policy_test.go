package agent

import (
	"strings"
	"testing"

	openai "github.com/sashabaranov/go-openai"
)

// The wasbas tool computes on BASIC programs (check, run, docs). save writes a .bas file into the owner's workspace and
// open puts a window on the owner's desktop: only those two mutate, and an A2A peer (a remote agent whose request is
// not the owner's) may check, run and read the docs but neither save nor open. Unknown operations fail closed.

func TestWasBasActionPolicyOnlySaveAndOpenMutate(t *testing.T) {
	for op, want := range map[string]bool{"check": false, "run": false, "docs": false, "save": true, "open": true, "export": true, "": true} {
		a := DescribeAction(ToolCall{Action: "wasbas", Operation: op}, nil)
		if a.Mutating != want || a.HighRisk || a.Tool != "wasbas" {
			t.Errorf("%q: %+v, want mutating=%v and no high risk", op, a, want)
		}
	}
	// The operation may also come in the params of a native call.
	native := func(arguments string) ToolCall {
		return NativeToolCallToToolCall(openai.ToolCall{ID: "call-1", Type: "function", Function: openai.FunctionCall{Name: "wasbas", Arguments: arguments}}, nil)
	}
	if a := DescribeAction(native(`{"operation":"save","path":"WasBas/demo/main.bas","code":"Print 1"}`), nil); !a.Mutating {
		t.Fatalf("native save = %+v", a)
	}
	if a := DescribeAction(native(`{"operation":"run","code":"Print 1","stdin":["1"],"seed":7}`), nil); a.Mutating {
		t.Fatalf("native run = %+v", a)
	}
}

func TestWasBasRoleRestrictionKeepsCheckRunAndDocsForPeers(t *testing.T) {
	main := &DispatchContext{SessionID: "default"}
	local := &DispatchContext{SessionID: "coagent-1", IsCoAgent: true, MessageSource: "co_agent", CoAgentSpecialist: "coder"}
	a2a := &DispatchContext{SessionID: "a2a-task-1", IsCoAgent: true, MessageSource: "a2a"}
	prefixOnly := &DispatchContext{SessionID: "a2a-task-2", IsCoAgent: true}

	for _, op := range []string{"check", "run", "docs"} {
		for name, dc := range map[string]*DispatchContext{"main": main, "local": local, "a2a": a2a, "a2a prefix": prefixOnly} {
			if got := roleToolRestriction(ToolCall{Action: "wasbas", Operation: op}, dc); got != "" {
				t.Errorf("%s run is denied wasbas %s: %q", name, op, got)
			}
		}
	}
	for _, op := range []string{"save", "open"} {
		for name, dc := range map[string]*DispatchContext{"main": main, "local": local} {
			if got := roleToolRestriction(ToolCall{Action: "wasbas", Operation: op}, dc); got != "" {
				t.Errorf("%s run is denied wasbas %s: %q", name, op, got)
			}
		}
	}
	for _, op := range []string{"save", "open", "", "export", "run_all", "docs_write"} {
		for name, dc := range map[string]*DispatchContext{"a2a": a2a, "a2a prefix": prefixOnly} {
			if got := roleToolRestriction(ToolCall{Action: "wasbas", Operation: op}, dc); !strings.Contains(got, "policy_denied") || !strings.Contains(got, "cannot change the virtual desktop") {
				t.Errorf("%s run may call wasbas %q: %q", name, op, got)
			}
		}
	}
}
