package agent

import (
	"log/slog"
	"strings"
	"testing"
)

func TestConsolidatedAnnouncementFeedbackRestrictsDoneToCompletion(t *testing.T) {
	handler := newConsolidatedRecoveryHandler(nil, NoopBroker{}, slog.Default())
	msg := handler.buildFeedbackMessage(ToolCallProblem{SubType: "announcement_only"}, ToolCall{}, true, false, false, nil)

	if !strings.Contains(msg, "native function-calling") {
		t.Fatalf("native announcement feedback should require native tool calls: %q", msg)
	}
	if strings.Contains(msg, "raw JSON tool call") || strings.Contains(msg, "Output the JSON") {
		t.Fatalf("native announcement feedback must not request legacy JSON tool calls: %q", msg)
	}
	if !strings.Contains(msg, "Append <done/> only if the requested work is fully complete") {
		t.Fatalf("announcement feedback should restrict <done/> to completed work: %q", msg)
	}
	if strings.Contains(msg, "If the task is genuinely complete") {
		t.Fatalf("announcement feedback should avoid soft completion wording: %q", msg)
	}
}

func TestAnnouncementFeedbackRequiresEvidenceAndVisibleReply(t *testing.T) {
	handler := newConsolidatedRecoveryHandler(nil, NoopBroker{}, slog.Default())
	for _, native := range []bool{false, true} {
		for _, recent := range [][]string{nil, {"docker"}} {
			msg := FormatAnnouncementFeedback(native, recent)
			if !strings.Contains(msg, "full answer") || !strings.Contains(msg, "never send <done/> alone") {
				t.Fatalf("the marker alone loses the answer: %q", msg)
			}
			// Blocked and failed requests are also recorded by rememberRecentTool.
			if strings.Contains(msg, "already ran") || strings.Contains(msg, "successfully") ||
				!strings.Contains(msg, "evidence") {
				t.Fatalf("a recent name is not evidence that the tool succeeded: %q", msg)
			}
			got := handler.buildFeedbackMessage(ToolCallProblem{SubType: "announcement_only"}, ToolCall{}, native, false, len(recent) > 0, recent)
			if got != msg {
				t.Fatalf("inconsistent announcement feedback: %q vs %q", got, msg)
			}
		}
	}
}

func TestConsolidatedToolInFenceFeedbackUsesNativeMode(t *testing.T) {
	handler := newConsolidatedRecoveryHandler(nil, NoopBroker{}, slog.Default())
	msg := handler.buildFeedbackMessage(ToolCallProblem{SubType: "tool_in_fence"}, ToolCall{}, true, true, false, nil)

	if !strings.Contains(msg, "native function-calling") {
		t.Fatalf("native fence feedback should require native tool calls: %q", msg)
	}
	if strings.Contains(msg, "raw JSON object") || strings.Contains(msg, "Output ONLY the JSON") {
		t.Fatalf("native fence feedback must not request legacy JSON tool calls: %q", msg)
	}
}
