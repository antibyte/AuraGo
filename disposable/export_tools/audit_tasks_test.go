package main

import (
	"strings"
	"testing"
)

func TestAuditTrainingTasksCoverOperationsAndSessionOwnership(t *testing.T) {
	for tool, operations := range map[string][]string{
		"ecalc":       {"search", "describe", "calculate", "open"},
		"wasbas":      {"check", "docs", "open", "run", "save"},
		"co_agent":    {"spawn", "spawn_specialist", "list", "get_result", "stop", "stop_all"},
		"forma_model": {"reference", "list", "create", "inspect", "read", "revise", "export"},
	} {
		for _, operation := range operations {
			choice := fixtureChoice{Tool: ToolExport{Name: tool}, Arguments: map[string]interface{}{"operation": operation}}
			for _, lang := range []string{"de", "en"} {
				text := naturalTaskClause(choice, lang)
				if len(text) < 55 || !strings.Contains(text, operation) {
					t.Fatalf("missing %s/%s/%s task: %q", tool, operation, lang, text)
				}
				if tool == "co_agent" {
					owner := "this session"
					if lang == "de" {
						owner = "Sitzung"
					}
					if !strings.Contains(text, owner) {
						t.Fatalf("unscoped co-agent request: %s", text)
					}
				}
			}
		}
	}
}
