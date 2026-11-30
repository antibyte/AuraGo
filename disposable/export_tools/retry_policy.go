package main

import (
	"encoding/json"
	"fmt"
	"strings"

	"aurago/internal/agent"
	"aurago/internal/sqlconnections"

	openai "github.com/sashabaranov/go-openai"
)

// replayUnsafePolicyReads are operations the action policy leaves non-mutating
// because they only touch the session's own context, which needs no approval.
// Replaying one still changes that context again: a second drop removes the
// message that moved into the dropped index.
var replayUnsafePolicyReads = map[string]map[string]bool{
	"context_manager": {"compact": true, "drop": true},
}

// mutationFixture reports whether a fixture call changes state. It decodes the
// arguments like the native dispatcher and asks the runtime action policy
// (agent.DescribeAction), the same answer that refuses the call while its tool
// is read-only. Operations the policy does not know as reads, and tools without
// an operation selector, count as mutations, so the guard errs on the safe side.
// A sql_query statement counts as a read only when the runtime SQL permission
// check classifies it as SELECT. A lost response can hide a completed mutation:
// training never replays one.
func mutationFixture(choice fixtureChoice) bool {
	raw, err := json.Marshal(choice.Arguments)
	if err != nil {
		return true
	}
	call := agent.NativeToolCallToToolCall(openai.ToolCall{
		ID:       "fixture",
		Type:     openai.ToolTypeFunction,
		Function: openai.FunctionCall{Name: choice.Tool.Name, Arguments: string(raw)},
	}, nil)
	if call.NativeArgsMalformed {
		return true
	}
	action := agent.DescribeAction(call, nil)
	if action.Mutating || replayUnsafePolicyReads[choice.Tool.Name][action.Operation] {
		return true
	}
	if choice.Tool.Name == "sql_query" && action.Operation == "query" {
		statement, _ := choice.Arguments["sql_query"].(string)
		kind, err := sqlconnections.DetectStatementType(statement)
		return err != nil || kind != sqlconnections.StmtSelect
	}
	return false
}

// uncertainOutcomeFixture selects the mutations whose curated contracts teach an
// explicit unknown outcome after a failure: Kaggle jobs keep a receipt and native
// desktop input may already have changed the screen. Other mutations keep the
// plain failure text; none of them is retried.
func uncertainOutcomeFixture(choice fixtureChoice) bool {
	name := choice.Tool.Name
	return (strings.HasPrefix(name, "kaggle_") || name == "virtual_computer_ui") && mutationFixture(choice)
}

// recoveryRotation picks the fixtures automatic-retry examples target.
type recoveryRotation struct {
	choicesByTool map[string][]fixtureChoice
	readTools     []ToolExport // Catalog order; each has at least one read fixture.
	handoffs      int
}

func newRecoveryRotation(tools []ToolExport, choicesByTool map[string][]fixtureChoice) *recoveryRotation {
	rotation := &recoveryRotation{choicesByTool: choicesByTool}
	for _, tool := range tools {
		if _, ok := firstReadFixture(choicesByTool[tool.Name], 0); ok {
			rotation.readTools = append(rotation.readTools, tool)
		}
	}
	return rotation
}

// fixture takes the first read of the rotating tool, starting at the rotating
// fixture position. A tool whose fixtures all mutate hands its row to the read
// tools in turn, so a run of such tools does not pile onto one neighbour.
func (r *recoveryRotation) fixture(target ToolExport, sequence int) (fixtureChoice, error) {
	if choice, ok := firstReadFixture(r.choicesByTool[target.Name], sequence); ok {
		return choice, nil
	}
	if len(r.readTools) == 0 {
		return fixtureChoice{}, fmt.Errorf("no read fixture is available for an automatic-retry example")
	}
	tool := r.readTools[r.handoffs%len(r.readTools)]
	r.handoffs++
	choice, _ := firstReadFixture(r.choicesByTool[tool.Name], sequence)
	return choice, nil
}

func firstReadFixture(fixtures []fixtureChoice, sequence int) (fixtureChoice, bool) {
	if len(fixtures) == 0 {
		return fixtureChoice{}, false
	}
	start := (sequence*19 + 3) % len(fixtures)
	for step := range fixtures {
		if candidate := fixtures[(start+step)%len(fixtures)]; !mutationFixture(candidate) {
			return candidate, true
		}
	}
	return fixtureChoice{}, false
}

// repeatedMutation names the first mutation a conversation calls twice with
// identical arguments. Only a read may be retried after a failed attempt.
func repeatedMutation(toolByName map[string]ToolExport, calls []ExpectedCall) (string, bool) {
	for i, call := range calls {
		for _, earlier := range calls[:i] {
			if earlier.Name != call.Name || !jsonEqual(earlier.Arguments, call.Arguments) {
				continue
			}
			choice := fixtureChoice{Tool: toolByName[call.Name], Arguments: call.Arguments}
			choice.Tool.Name = call.Name
			if mutationFixture(choice) {
				operation, _ := call.Arguments["operation"].(string)
				return strings.TrimSpace(call.Name + " " + operation), true
			}
		}
	}
	return "", false
}
