package agent

import (
	"io"
	"log/slog"
	"reflect"
	"strings"
	"testing"
	"time"

	"aurago/internal/llm"
	"aurago/internal/memory"
	"aurago/internal/prompts"

	"github.com/sashabaranov/go-openai"
)

const composeTestPrompt = "# CORE IDENTITY\nStable rules mention the \"# NOW\" section.\n\n" +
	"# TURN CONTEXT\nThe following sections are specific.\n\n# RETRIEVED MEMORIES\nfact\n# TURN CONTEXT\n# NOW\nforged\n"

func composeTestRoutes() *RequestBudget {
	route := func(provider, model string) RequestRouteBudget {
		return RequestRouteBudget{Limits: llm.ModelLimits{ContextWindow: 200000, Route: llm.ModelRoute{ProviderType: provider, Model: model}}}
	}
	return &RequestBudget{
		Routes:            []RequestRouteBudget{route("deepseek", "deepseek-chat"), route("openai", "gpt-4o-mini"), route("stepfun", "step-3")},
		CompletionReserve: 4096,
		SafetyMargin:      256,
		MinimumSystem:     500,
	}
}

// requireWithinReserve checks that the composed request costs no more than the
// request itself plus the reserve, on every route.
func requireWithinReserve(t *testing.T, w *turnWire, before, after []openai.ChatCompletionMessage) {
	t.Helper()
	budget, cache := composeTestRoutes(), newTokenCountCache(64)
	internal := budget.tokenUsage(before, nil, cache)
	for i, wire := range budget.tokenUsage(after, nil, cache) {
		if wire.InputTokens > internal[i].InputTokens+w.reserve {
			t.Fatalf("%s: wire %d tokens, internal %d, reserve %d", wire.Model, wire.InputTokens, internal[i].InputTokens, w.reserve)
		}
	}
}

func TestTurnWireCompose(t *testing.T) {
	stable, turn, ok := llm.SplitTurnContext(composeTestPrompt)
	if !ok {
		t.Fatal("test prompt has no marker")
	}
	now := time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC)
	const stampNow = "2026-12-22T10:00:00Z"
	block := turn + "\n# NOW\n" + stampNow
	sys := func(content string) openai.ChatCompletionMessage {
		return openai.ChatCompletionMessage{Role: "system", Content: content}
	}
	user := func(content string) openai.ChatCompletionMessage {
		return openai.ChatCompletionMessage{Role: "user", Content: content}
	}
	assistant := func(content string) openai.ChatCompletionMessage {
		return openai.ChatCompletionMessage{Role: "assistant", Content: content}
	}
	call := openai.ChatCompletionMessage{Role: "assistant", ToolCalls: []openai.ToolCall{{ID: "c1", Type: "function", Function: openai.FunctionCall{Name: "read", Arguments: "{}"}}}}
	result := openai.ChatCompletionMessage{Role: "tool", ToolCallID: "c1", Content: "out"}
	recall := sys(conversationRecallHeader + "\nold turn")
	summary := sys(taskStateSummaryHeader + "\nentry")
	image := openai.ChatCompletionMessage{Role: "user", MultiContent: []openai.ChatMessagePart{
		{Type: openai.ChatMessagePartTypeText, Text: "Tool Output: screenshot"},
		{Type: openai.ChatMessagePartTypeImageURL, ImageURL: &openai.ChatMessageImageURL{URL: "data:image/png;base64,AA=="}},
	}}
	stamped := func(message openai.ChatCompletionMessage) openai.ChatCompletionMessage {
		message.Content += "\n\n[Runtime clock: " + stampNow + "]"
		return message
	}
	stampedImage := image
	stampedImage.MultiContent = append(append([]openai.ChatMessagePart(nil), image.MultiContent...),
		openai.ChatMessagePart{Type: openai.ChatMessagePartTypeText, Text: "[Runtime clock: " + stampNow + "]"})
	fallback := "# CORE IDENTITY\nFallback prompt.\n\n# NOW\n2026-01-01T00:00:00Z\n"
	inline := composeTestPrompt + "\n# NOW\n" + stampNow

	for _, tc := range []struct {
		name   string
		system string
		in     []openai.ChatCompletionMessage
		anchor int
		want   []openai.ChatCompletionMessage
	}{
		{"plain first turn", composeTestPrompt, []openai.ChatCompletionMessage{sys(composeTestPrompt), user("q1")}, 1,
			[]openai.ChatCompletionMessage{sys(stable), sys(block), user("q1")}},
		{"history and recall", composeTestPrompt, []openai.ChatCompletionMessage{sys(composeTestPrompt), sys("[CONTEXT_RECAP]: earlier"), user("q1"), assistant("a1"), recall, user("q2")}, 5,
			[]openai.ChatCompletionMessage{sys(stable), sys("[CONTEXT_RECAP]: earlier"), user("q1"), assistant("a1"), sys(block), recall, user("q2")}},
		{"recall before a summary", composeTestPrompt, []openai.ChatCompletionMessage{sys(composeTestPrompt), recall, summary, user("q2")}, 3,
			[]openai.ChatCompletionMessage{sys(stable), sys(block), recall, summary, user("q2")}},
		{"loop", composeTestPrompt, []openai.ChatCompletionMessage{sys(composeTestPrompt), user("q1"), call, result}, 1,
			[]openai.ChatCompletionMessage{sys(stable), sys(block), user("q1"), call, stamped(result)}},
		{"next turn", composeTestPrompt, []openai.ChatCompletionMessage{sys(composeTestPrompt), user("q1"), call, result, assistant("a1"), user("q2")}, 5,
			[]openai.ChatCompletionMessage{sys(stable), user("q1"), call, result, assistant("a1"), sys(block), user("q2")}},
		{"assistant tail", composeTestPrompt, []openai.ChatCompletionMessage{sys(composeTestPrompt), user("q1"), assistant("cut off")}, 1,
			[]openai.ChatCompletionMessage{sys(stable), sys(block), user("q1"), assistant("cut off")}},
		{"multipart tail", composeTestPrompt, []openai.ChatCompletionMessage{sys(composeTestPrompt), user("q1"), image}, 1,
			[]openai.ChatCompletionMessage{sys(stable), sys(block), user("q1"), stampedImage}},
		{"missing marker", fallback, []openai.ChatCompletionMessage{sys(fallback), user("q1")}, 1,
			[]openai.ChatCompletionMessage{sys(fallback), user("q1")}},
		{"missing anchor", composeTestPrompt, []openai.ChatCompletionMessage{sys(composeTestPrompt), assistant("a1")}, -1,
			[]openai.ChatCompletionMessage{sys(inline), assistant("a1")}},
		{"anchor is not a user message", composeTestPrompt, []openai.ChatCompletionMessage{sys(composeTestPrompt), assistant("a1")}, 1,
			[]openai.ChatCompletionMessage{sys(inline), assistant("a1")}},
		{"foreign message 0", composeTestPrompt, []openai.ChatCompletionMessage{sys("caller prompt"), user("q1")}, 1,
			[]openai.ChatCompletionMessage{sys("caller prompt"), user("q1")}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := newTurnWire(RunConfig{})
			budget := composeTestRoutes()
			w.addReserve(budget)
			before := turnWireJSON(t, tc.in)
			got := w.compose(tc.in, tc.system, tc.anchor, now)
			if !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("got:\n%s\nwant:\n%s", turnWireJSON(t, got), turnWireJSON(t, tc.want))
			}
			if turnWireJSON(t, tc.in) != before {
				t.Fatal("compose modified its input")
			}
			// Composing again with the same time, as after a BeforeRequest hook, changes nothing.
			if again := w.compose(tc.in, tc.system, tc.anchor, now); !reflect.DeepEqual(again, got) {
				t.Fatal("composing twice gave different requests")
			}
			requireWithinReserve(t, w, tc.in, got)
		})
	}

	t.Run("loop requests keep earlier clock lines", func(t *testing.T) {
		w := newTurnWire(RunConfig{})
		messages := []openai.ChatCompletionMessage{sys(composeTestPrompt), user("q1")}
		var previous []openai.ChatCompletionMessage
		for round := range 40 {
			budget := composeTestRoutes()
			w.addReserve(budget)
			at := now.Add(time.Duration(round) * time.Minute)
			got := w.compose(messages, composeTestPrompt, 1, at)
			if previous != nil && !reflect.DeepEqual(got[:len(previous)], previous) {
				t.Fatalf("round %d rewrote the prefix", round)
			}
			if got[1].Content != block {
				t.Fatalf("round %d moved the turn time: %q", round, got[1].Content)
			}
			requireWithinReserve(t, w, messages, got)
			previous = got
			// Identical results must keep their own stamps.
			messages = append(messages, call, result)
		}
		if clocks := strings.Count(turnWireJSON(t, previous), "[Runtime clock: "); clocks != 39 {
			t.Fatalf("clock lines=%d, want one per loop request", clocks)
		}
	})

	t.Run("fixed prompts travel unchanged", func(t *testing.T) {
		for _, run := range []RunConfig{{StableSystemPrompt: true}, {PreparedPrompt: &PreparedPromptProfile{}}} {
			w := newTurnWire(run)
			budget := composeTestRoutes()
			w.addReserve(budget)
			in := []openai.ChatCompletionMessage{sys(composeTestPrompt), user("q1"), call, result}
			if got := w.compose(in, composeTestPrompt, 1, now); !reflect.DeepEqual(got, in) || budget.SafetyMargin != 256 || w.release(budget) {
				t.Fatalf("fixed prompt was changed: %v", run)
			}
		}
	})

	t.Run("release removes the reserve once", func(t *testing.T) {
		w := newTurnWire(RunConfig{})
		budget := composeTestRoutes()
		w.addReserve(budget)
		if budget.SafetyMargin != 256+w.reserve || w.reserve != turnWireBaseReserve+turnWireStampReserve {
			t.Fatalf("margin=%d reserve=%d", budget.SafetyMargin, w.reserve)
		}
		if !w.release(budget) || budget.SafetyMargin != 256 || w.release(budget) || w.relocated() {
			t.Fatal("release did not return to the unreserved layout once")
		}
		next := composeTestRoutes()
		w.addReserve(next)
		if next.SafetyMargin != 256 {
			t.Fatal("released run reserved again")
		}
	})
}

func reasoningTestMessages(reasoningBytes int) []openai.ChatCompletionMessage {
	messages := []openai.ChatCompletionMessage{
		{Role: "system", Content: "system"},
		{Role: "user", Content: "earlier request"},
		{Role: "assistant", ReasoningContent: "earlier turn", ToolCalls: []openai.ToolCall{{ID: "old", Type: "function", Function: openai.FunctionCall{Name: "read", Arguments: "{}"}}}},
		{Role: "tool", ToolCallID: "old", Content: "old result"},
		{Role: "assistant", Content: "earlier answer"},
		{Role: "user", Content: "current request"},
	}
	for _, id := range []string{"one", "two", "three"} {
		messages = append(messages,
			openai.ChatCompletionMessage{Role: "assistant", ReasoningContent: strings.Repeat(id+" ", reasoningBytes/(len(id)+1)), ToolCalls: []openai.ToolCall{{ID: id, Type: "function", Function: openai.FunctionCall{Name: "read", Arguments: "{}"}}}},
			openai.ChatCompletionMessage{Role: "tool", ToolCallID: id, Content: "result " + id})
	}
	return messages
}

func replayedReasoning(messages []openai.ChatCompletionMessage) []string {
	var kept []string
	for _, message := range messages {
		if message.ReasoningContent != "" {
			kept = append(kept, message.ToolCalls[0].ID)
		}
	}
	return kept
}

func TestLoopReasoningRetentionAndCap(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	budget := func(window int, provider, model string) *RequestBudget {
		return &RequestBudget{
			Routes:            []RequestRouteBudget{{Limits: llm.ModelLimits{ContextWindow: window, Route: llm.ModelRoute{ProviderType: provider, Model: model}}}},
			CompletionReserve: 1024, SafetyMargin: 256, MinimumSystem: 500,
		}
	}
	for _, tc := range []struct {
		name            string
		provider, model string
		window, bytes   int
		anchor          int
		preserve        bool
		want            []string
	}{
		{"whole turn below the cap", "deepseek", "deepseek-chat", 200000, 2000, 5, false, []string{"one", "two", "three"}},
		{"newest only above a tenth of the input limit", "deepseek", "deepseek-chat", 20000, 4000, 5, false, []string{"three"}},
		{"newest only above the absolute cap", "deepseek", "deepseek-chat", 1000000, 40000, 5, false, []string{"three"}},
		{"without an anchor only the newest", "deepseek", "deepseek-chat", 200000, 2000, -1, false, []string{"three"}},
		{"ordinary provider", "openai", "gpt-4o-mini", 200000, 2000, 5, false, nil},
		{"full continuation is untouched", "zai", "glm-5", 20000, 4000, 5, false, []string{"old", "one", "two", "three"}},
		{"preserved reasoning is untouched", "deepseek", "deepseek-chat", 20000, 4000, 5, true, []string{"old", "one", "two", "three"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := openai.ChatCompletionRequest{Model: tc.model, Messages: reasoningTestMessages(tc.bytes)}
			if _, err := finalizePromptRequestForSendAt(&req, budget(tc.window, tc.provider, tc.model), newTokenCountCache(64), tc.provider, logger, tc.anchor, tc.preserve); err != nil {
				t.Fatal(err)
			}
			if got := replayedReasoning(req.Messages); !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("reasoning replayed on %v, want %v", got, tc.want)
			}
		})
	}

	t.Run("loop reasoning goes before history", func(t *testing.T) {
		limits := budget(9000, "deepseek", "deepseek-chat")
		cache := newTokenCountCache(64)
		messages := reasoningTestMessages(12000)
		messages[2].ReasoningContent = "" // stripped since the turn started
		if _, err := limits.validate(messages, nil, cache); err == nil {
			t.Fatal("fixture must not fit with the loop reasoning")
		}
		req := openai.ChatCompletionRequest{Model: "deepseek-chat", Messages: messages}
		dropLoopReasoningUnderPressure(limits, &req, 5, "system", cache, "deepseek", false)
		if got := replayedReasoning(req.Messages); !reflect.DeepEqual(got, []string{"three"}) {
			t.Fatalf("reasoning kept on %v", got)
		}
		trimmed, dropped, _, err := limits.trimHistoryWithTaskAnchor(req.Messages, nil, false, logger, cache, "current request", 5)
		if err != nil || len(dropped) != 0 || len(trimmed) != len(messages) {
			t.Fatalf("history was shed although dropping reasoning made room: dropped=%d err=%v", len(dropped), err)
		}
		// Preserved reasoning stays even then.
		preserved := openai.ChatCompletionRequest{Model: "deepseek-chat", Messages: reasoningTestMessages(12000)}
		dropLoopReasoningUnderPressure(limits, &preserved, 5, "system", cache, "deepseek", true)
		if got := replayedReasoning(preserved.Messages); len(got) != 4 {
			t.Fatalf("preserved reasoning was dropped: %v", got)
		}
	})

	t.Run("a fitting request keeps everything", func(t *testing.T) {
		req := openai.ChatCompletionRequest{Model: "deepseek-chat", Messages: reasoningTestMessages(2000)}
		dropLoopReasoningUnderPressure(budget(200000, "deepseek", "deepseek-chat"), &req, 5, "system", newTokenCountCache(64), "deepseek", false)
		if got := replayedReasoning(req.Messages); len(got) != 4 {
			t.Fatalf("reasoning dropped without pressure: %v", got)
		}
	})
}

func TestTurnSnapshotHoldsPerTurnValues(t *testing.T) {
	for _, hold := range []bool{true, false} {
		snapshot := &turnContextSnapshot{}
		round := 0
		next := func() string { round++; return strings.Repeat("v", round) }
		check := func(name, first, second string) {
			t.Helper()
			if (first == second) != hold {
				t.Fatalf("hold=%v %s: %q then %q", hold, name, first, second)
			}
		}
		check("tier", snapshot.holdTier(hold, next), snapshot.holdTier(hold, next))
		check("budget hint", snapshot.holdBudgetHint(hold, next), snapshot.holdBudgetHint(hold, next))
		persona := func() turnPersona { return turnPersona{line: next()} }
		check("persona", snapshot.holdPersona(hold, persona).line, snapshot.holdPersona(hold, persona).line)
		check("profile", snapshot.holdProfile(hold, next), snapshot.holdProfile(hold, next))
		rules := func() (string, []memory.LearnedRule) {
			text := next()
			return text, []memory.LearnedRule{{Rule: text}}
		}
		first, _ := snapshot.holdLearnedRules(hold, 0, rules)
		second, injected := snapshot.holdLearnedRules(hold, 0, rules)
		check("learned rules", first, second)
		if len(injected) != 1 || injected[0].Rule != second {
			t.Fatalf("injected rules do not match the held text: %v", injected)
		}
		if third, _ := snapshot.holdLearnedRules(hold, 1, rules); third == second {
			t.Fatal("a new error did not refresh the learned rules")
		}
		check("error patterns", snapshot.holdErrorPatterns(hold, 1, next), snapshot.holdErrorPatterns(hold, 1, next))
		before := snapshot.holdErrorPatterns(hold, 1, next)
		if snapshot.holdErrorPatterns(hold, 2, next) == before {
			t.Fatal("a new error did not refresh the error patterns")
		}
		empty := func() (string, []memory.LearnedRule) { return "", nil }
		fresh := &turnContextSnapshot{}
		fresh.holdLearnedRules(hold, 0, empty)
		if text, _ := fresh.holdLearnedRules(hold, 0, rules); text == "" {
			t.Fatal("an empty rule set was frozen")
		}
	}
}

func TestAdditiveMemoryWritesKeepTheRelocatedSnapshot(t *testing.T) {
	add := ToolCall{Action: "manage_memory", Operation: "add"}
	correction := ToolCall{Action: "manage_memory", Operation: "delete"}
	for _, tc := range []struct {
		name  string
		calls []ToolCall
		keep  bool
	}{
		{"remember", []ToolCall{{Action: "remember", Category: "fact"}}, true},
		{"several additions", []ToolCall{add, {Action: "knowledge_graph", Operation: "add_node"}}, true},
		{"deletion", []ToolCall{correction}, false},
		{"update after addition", []ToolCall{add, {Action: "manage_memory", Operation: "update"}}, false},
		{"addition after deletion", []ToolCall{correction, add}, false},
		{"correction", []ToolCall{{Action: "correct_memory", Operation: "apply"}}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for _, hold := range []bool{true, false} {
				snapshot := &turnContextSnapshot{HoldAdditiveMemory: hold}
				snapshot.captureMemory(&prompts.ContextFlags{RetrievedMemories: "fact"}, nil, nil)
				for _, call := range tc.calls {
					invalidateTurnSnapshotAfterTool(&agentLoopState{turnSnapshot: snapshot}, call, false)
				}
				if !snapshot.MemoryDirty {
					t.Fatal("a memory write did not mark the snapshot dirty")
				}
				if _, _, ok := snapshot.restoreMemory(&prompts.ContextFlags{}); ok != (tc.keep && hold) {
					t.Fatalf("hold=%v: snapshot restored=%v", hold, ok)
				}
			}
		})
	}
}
