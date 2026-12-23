package agent

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/prompts"
	"aurago/internal/tools"

	"github.com/sashabaranov/go-openai"
)

func benchmarkPreSendRun(b *testing.B, sites int) RunConfig {
	run, _, closeRun := newPromptPipelineTestRunConfig(b, "pre-send", "web")
	b.Cleanup(closeRun)
	run.SuppressTurnSideEffects = true
	db, err := tools.InitHomepageRegistryDB(filepath.Join(b.TempDir(), "sites.db"))
	if err != nil {
		b.Fatal(err)
	}
	b.Cleanup(func() { db.Close() })
	run.HomepageRegistryDB = db
	hp := tools.HomepageConfig{WorkspacePath: b.TempDir()}
	for i := 0; i < sites; i++ {
		site, err := tools.EnsureHomepageProjectForDir(db, hp, fmt.Sprintf("site-%d", i), "", "")
		if err != nil {
			b.Fatal(err)
		}
		if _, err := tools.RecordHomepageEvent(db, site.ID, "operation_finished", "test", "Update", map[string]any{"reason": "Update test page", "session_id": run.SessionID}); err != nil {
			b.Fatal(err)
		}
	}
	return run
}

func BenchmarkPreSendInventory(b *testing.B) {
	run := benchmarkPreSendRun(b, 8)
	want := buildManagedSitesPromptContext(run)
	if strings.Count(want, "- id=") != 8 {
		b.Fatal("expected eight sites")
	}
	for b.Loop() {
		if got := buildManagedSitesPromptContext(run); got != want {
			b.Fatal("inventory changed")
		}
	}
}

func BenchmarkPreSendMemoryTelemetry(b *testing.B) {
	flags := prompts.ContextFlags{
		RetrievedMemories:           strings.Repeat("Remember the backup schedule.\n", 50),
		KnowledgeContext:            strings.Repeat("The database runs on the storage host.\n", 30),
		AvailableMemoryContextIndex: "Backup policy", AvailableKnowledgeContextIndex: "Database settings",
		PredictedMemories: "Retention", ErrorPatternContext: "Last error", LearnedRulesContext: "Verify backups",
	}
	cache := newTokenCountCache(128)
	count := func() int { return countMemoryPromptTelemetryTokens(flags, "gpt-4o", cache) }
	want := count()
	for b.Loop() {
		if count() != want {
			b.Fatal("telemetry changed")
		}
	}
}

// Stop at the provider boundary. The mock reply and post-turn work are untimed.
type preSendBenchmarkClient struct {
	mockChatClient
	b *testing.B
}

func (c *preSendBenchmarkClient) CreateChatCompletion(ctx context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	c.b.StopTimer()
	return c.mockChatClient.CreateChatCompletion(ctx, req)
}

func BenchmarkPreSendAgent(b *testing.B) {
	for _, sites := range []int{0, 8} {
		b.Run(fmt.Sprintf("sites=%d", sites), func(b *testing.B) {
			run := benchmarkPreSendRun(b, sites)
			client := &preSendBenchmarkClient{mockChatClient: mockChatClient{response: "Done."}, b: b}
			run.LLMClient = client
			runOnce := func() {
				req := openai.ChatCompletionRequest{Model: run.Config.LLM.Model, Messages: []openai.ChatCompletionMessage{{Role: "user", Content: "Summarize the current status."}}}
				_, err := ExecuteAgentLoop(b.Context(), req, run, false, NoopBroker{})
				if err != nil {
					b.Fatal(err)
				}
			}
			runOnce()
			if client.calls != 1 || systemPromptsMention(client.lastReq, "site-0") != (sites != 0) {
				b.Fatal("unexpected provider request")
			}
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				b.StartTimer()
				runOnce()
			}
			if client.calls != b.N+1 {
				b.Fatal("expected one provider call per iteration")
			}
		})
	}
}
