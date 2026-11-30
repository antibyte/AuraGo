package main

import (
	"strings"
	"testing"
)

func operationFixture(tool, operation string) fixtureChoice {
	arguments := map[string]interface{}{}
	if operation != "" {
		arguments["operation"] = operation
	}
	return fixtureChoice{Tool: ToolExport{Name: tool}, Arguments: arguments, Selector: "operation", Value: operation}
}

func TestMutationFixtureFollowsRuntimeActionPolicy(t *testing.T) {
	for _, tc := range []struct {
		tool, operation string
		mutation        bool
	}{
		{"tubewatch", "add_channel", true},
		{"tubewatch", "remove_channel", true},
		{"tubewatch", "set_mode", true},
		{"tubewatch", "summarize_video", true}, // May request a new summary.
		{"tubewatch", "list_new", false},
		{"tubewatch", "list_channels", false},
		{"code_studio_workspace", "write_file", true},
		{"code_studio_workspace", "patch_file", true},
		{"code_studio_workspace", "run_command", true},
		{"code_studio_workspace", "read_file", false},
		{"code_studio_workspace", "read_file_excerpt", false},
		{"code_studio_workspace", "list_files", false},
		{"code_studio_workspace", "search", false},
		{"fritzbox_system", "reboot", true},
		{"filesystem", "delete", true},
		{"send_email", "", true},
		{"mqtt_publish", "", true},
		{"virtual_computer_ui", "click", true},
		{"virtual_computer_ui", "find", false},
		{"kaggle_runtime", "events", false},
		{"context_manager", "status", false},
		{"context_manager", "drop", true}, // A replay drops the next message.
		{"context_manager", "compact", true},
	} {
		t.Run(tc.tool+"/"+tc.operation, func(t *testing.T) {
			if got := mutationFixture(operationFixture(tc.tool, tc.operation)); got != tc.mutation {
				t.Fatalf("mutation = %v, want %v", got, tc.mutation)
			}
		})
	}
	for statement, mutation := range map[string]bool{
		"SELECT id FROM users LIMIT 5":               false,
		"INSERT INTO logs (message) VALUES ('test')": true,
		"DELETE FROM logs":                           true,
		"service status":                             true, // Unclassifiable SQL stays a mutation.
	} {
		choice := operationFixture("sql_query", "query")
		choice.Arguments["connection_name"] = "app_db"
		choice.Arguments["sql_query"] = statement
		if got := mutationFixture(choice); got != mutation {
			t.Fatalf("sql_query %q: mutation = %v, want %v", statement, got, mutation)
		}
	}
}

func TestRecoveryFixtureNeverRetriesMutation(t *testing.T) {
	tubewatch := ToolExport{Name: "tubewatch"}
	email := ToolExport{Name: "send_email"}
	studio := ToolExport{Name: "code_studio_workspace"}
	choicesByTool := map[string][]fixtureChoice{
		"tubewatch": {
			operationFixture("tubewatch", "add_channel"),
			operationFixture("tubewatch", "list_new"),
			operationFixture("tubewatch", "remove_channel"),
			operationFixture("tubewatch", "set_mode"),
			operationFixture("tubewatch", "summarize_video"),
		},
		"send_email": {operationFixture("send_email", "")},
		"code_studio_workspace": {
			operationFixture("code_studio_workspace", "write_file"),
			operationFixture("code_studio_workspace", "search"),
		},
	}
	tools := []ToolExport{tubewatch, email, studio}
	rotation := newRecoveryRotation(tools, choicesByTool)
	handedTo := map[string]int{}
	for sequence := 0; sequence < 12; sequence++ {
		target := tools[sequence%len(tools)]
		choice, err := rotation.fixture(target, sequence)
		if err != nil {
			t.Fatal(err)
		}
		if mutationFixture(choice) {
			t.Fatalf("sequence %d picked the mutation %s %v", sequence, choice.Tool.Name, choice.Value)
		}
		if target.Name == "send_email" {
			handedTo[choice.Tool.Name]++
		} else if choice.Tool.Name != target.Name {
			t.Fatalf("%s has reads but its row went to %s", target.Name, choice.Tool.Name)
		}
		if _, err := makeErrorScenario(tools, choice, "de", sequence, true); err != nil {
			t.Fatal(err)
		}
	}
	// The mutation-only tool hands its four rows to the read tools in turn.
	if handedTo["tubewatch"] != 2 || handedTo["code_studio_workspace"] != 2 {
		t.Fatalf("handed-off rows are not spread: %v", handedTo)
	}
	if _, err := newRecoveryRotation([]ToolExport{email}, choicesByTool).fixture(email, 0); err == nil {
		t.Fatal("a catalog without reads must not yield a retry example")
	}
	for _, choice := range choicesByTool["tubewatch"] {
		if !mutationFixture(choice) {
			continue
		}
		if _, err := makeErrorScenario(tools, choice, "en", 0, true); err == nil {
			t.Fatalf("retry of %v admitted", choice.Value)
		}
		scenario, err := makeErrorScenario(tools, choice, "en", 0, false)
		if err != nil || len(scenario.Expectations.Calls) != 1 || scenario.Kind != "tool_error" {
			t.Fatalf("a failed mutation must end after one call: %v", err)
		}
	}
}

func TestValidationRejectsRepeatedMutation(t *testing.T) {
	read := operationFixture("tubewatch", "list_new")
	scenario, err := makeErrorScenario([]ToolExport{read.Tool}, read, "en", 0, true)
	if err != nil {
		t.Fatal(err)
	}
	toolByName := map[string]ToolExport{"tubewatch": read.Tool}
	if err := validateScenario(toolByName, scenario); err != nil {
		t.Fatalf("a retried read must stay valid: %v", err)
	}
	// Forge the retry the generator refuses: the same add_channel twice.
	for _, message := range scenario.Messages {
		for i := range message.ToolCalls {
			message.ToolCalls[i].Function.Arguments = `{"operation":"add_channel"}`
		}
	}
	for i := range scenario.Expectations.Calls {
		scenario.Expectations.Calls[i].Arguments = map[string]interface{}{"operation": "add_channel"}
	}
	err = validateScenario(toolByName, scenario)
	if err == nil || !strings.Contains(err.Error(), "repeats the mutation tubewatch add_channel") {
		t.Fatalf("repeated mutation accepted: %v", err)
	}
}
