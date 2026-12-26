package agent

import (
	"context"
	"errors"
	"testing"

	"github.com/sashabaranov/go-openai"
)

func TestRadarAutonomousLoopbackReportsResult(t *testing.T) {
	run, client, cleanup := newPromptPipelineTestRunConfig(t, "radar:fixture", "radar")
	defer cleanup()
	if !isAutonomousLoopback(run, run.SessionID) || shouldPersistLoopbackHistory(run.SessionID) {
		t.Fatal("Radar must not be a human turn")
	}
	for _, msg := range []string{"Assess device loss", "Check recovered services"} {
		if err := LoopbackResult(context.Background(), run, msg, NoopBroker{}); err != nil {
			t.Fatal(err)
		}
		if !containsMessage(client.lastReq.Messages, openai.ChatMessageRoleUser, msg) {
			t.Fatal("missing instruction")
		}
	}
	if client.calls != 2 || len(run.HistoryManager.Get()) != 0 || containsMessage(client.lastReq.Messages, openai.ChatMessageRoleUser, "Assess device loss") {
		t.Fatal("Radar loopback leaked a previous event or wrote to the shared conversation")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := LoopbackResult(ctx, run, "cancelled", NoopBroker{}); !errors.Is(err, context.Canceled) || client.calls != 2 {
		t.Fatal(err)
	}
}
