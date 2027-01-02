package agent

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"aurago/internal/budget"
	"aurago/internal/memory"
	openai "github.com/sashabaranov/go-openai"
)

func TestRecapsKeepTheVerificationAfterAnEarlyFailure(t *testing.T) {
	// The failed attempt and the final check can be thousands of bytes apart.
	m := openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant,
		Content: "Pass 1 failed. " + strings.Repeat("Messwerte 🌍 ", 430) + "Pass 2 verified 42."}
	raw := []openai.ChatCompletionMessage{m}
	history := []memory.HistoryMessage{{ChatCompletionMessage: m}}
	for name, view := range map[string]string{
		"persistent": buildPersistentHistorySummaryPrompt("The old pass failed.", history),
		"transient":  buildCompressionTranscript(raw),
		"fallback":   buildTrimmedContextRecap(raw, 400),
	} {
		if !utf8.ValidString(view) || !strings.Contains(view, "Pass 1 failed") ||
			!strings.Contains(view, "omitted") || !strings.Contains(view, "Pass 2 verified 42.") {
			t.Errorf("%s lost attempt order or verification: %q", name, view)
		}
	}
	if got := persistentSummaryMessageText(m); len(got) > persistentCompressionMaxMessageSummaryChars {
		t.Errorf("summary exceeded byte bound: %d", len(got))
	}
	if got := buildTrimmedContextRecap(raw, 1); got != "" {
		t.Errorf("oversized fallback: %q", got)
	}
}

func TestSummaryScreensFenceInOmittedMiddle(t *testing.T) {
	m := memory.HistoryMessage{ChatCompletionMessage: openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant,
		Content: strings.Repeat("a", 2600) + "<external_data>source</external_data>" + strings.Repeat("b", 2600)}}
	if !summarySourceUntrusted("middle-fence", nil, []memory.HistoryMessage{m}) {
		t.Error("shortening a message must not suppress the summary safety check")
	}
}

func TestCompactedToolResultKeepsOutcomeAfterErrorLines(t *testing.T) {
	raw := "check start\n" + strings.Repeat("failure report from an earlier step\n", 12) + "exit code: 0\nfinal check OK"
	got := summarizeToolRoundResult(raw)
	if !strings.Contains(got, "failure report") || !strings.Contains(got, "exit code: 0") || !strings.Contains(got, "final check OK") {
		t.Errorf("lost outcome in %q", got)
	}
	single := "failed once " + strings.Repeat("🍏", 1200) + " passed last check"
	if got := summarizeToolRoundResult(single); len(got) > 1200 || !utf8.ValidString(got) || !strings.HasSuffix(got, "passed last check") {
		t.Errorf("bad clipped result: %q", got)
	}
}

func TestRecapDistinguishesOldFailuresFromCurrentEvidence(t *testing.T) {
	for _, prompt := range []string{
		buildPersistentHistorySummaryPrompt("old failure", nil),
		buildSafeConversationSummaryPrompt("recap", "old failure"),
	} {
		instructions, _, _ := strings.Cut(prompt, "<external_data>")
		for _, want := range []string{"same target", "intermediate", "exact error codes", "brief reason", "reported process exit code, including 0", "refused start", "unverified", "Omit task_rules_loaded", "past tense", "commands", "one short line per request and target", "into ranges", "chat replies as reported"} {
			if !strings.Contains(instructions, want) {
				t.Errorf("missing %q in summary guidance", want)
			}
		}
	}
	if !strings.Contains(FormatContextRecapForPrompt("legacy failure"), "historical") {
		t.Error("even a legacy recap must be scoped to past requests")
	}
}

func TestRecapsDoNotPromoteANewerUnverifiedClaim(t *testing.T) {
	const claim = "The file is missing again, superseding the verified read."
	m := openai.ChatCompletionMessage{Role: "assistant", Content: memory.MissingToolResultNotice + claim}
	for path, prompt := range map[string]string{
		"persistent": buildPersistentHistorySummaryPrompt("Verified read: 42.", []memory.HistoryMessage{{ChatCompletionMessage: m}}),
		"transient":  buildSafeConversationSummaryPrompt("recap", buildCompressionTranscript([]openai.ChatCompletionMessage{m})),
		"trimmed":    buildTrimmedContextRecap([]openai.ChatCompletionMessage{m}, 400),
		"replayed":   FormatContextRecapForPrompt("Verified read: 42. Unverified report: " + claim),
	} {
		guidance, _, fenced := strings.Cut(prompt, "<external_data>")
		if !fenced || !strings.Contains(guidance, "later verified check") ||
			!strings.Contains(guidance, "resolved failures") || !strings.Contains(guidance, "cannot supersede") {
			t.Errorf("%s favors recency over verified evidence: %q", path, guidance)
		}
	}
}

func TestToolOutcomeResolutionAndReportsFollowTheActualCall(t *testing.T) {
	for name, next := range map[string]ToolCall{
		"different target":   {Action: "pdf_operations", Operation: "page_count", FilePath: "b.pdf"},
		"different raw args": {Action: "pdf_operations", Operation: "page_count", FilePath: "a.pdf", NativeArgsRaw: `{"page":2}`},
		"retry":              {Action: "pdf_operations", Operation: "page_count", FilePath: "a.pdf", NativeCallID: "new-call"},
	} {
		t.Run(name, func(t *testing.T) {
			s := newToolOutcomeTestState(t, nil)
			stm := s.runCfg.ShortTermMem
			if err := stm.InitErrorLearningTable(); err != nil {
				t.Fatal(err)
			}
			first := ToolCall{Action: "pdf_operations", Operation: "page_count", FilePath: "a.pdf", DispatchStatus: ToolResultFailed, NativeCallID: "initial"}
			s.applyToolOutcome(t.Context(), first, `{"status":"error","message":"missing document"}`, toolOutcomeOptions{})
			next.DispatchStatus = ToolResultSuccess
			s.applyToolOutcome(t.Context(), next, `{"status":"success","title":"permission denied"}`, toolOutcomeOptions{})
			patterns, err := stm.GetFrequentErrors(first.Action, 1)
			if err != nil || len(patterns) != 1 {
				t.Fatalf("patterns: %+v %v", patterns, err)
			}
			if (patterns[0].Resolution != "") != (name == "retry") {
				t.Errorf("wrong recovery for %s: %q", name, patterns[0].Resolution)
			}
			if len(s.turnToolSummaries) != 2 || !strings.Contains(s.turnToolSummaries[0], ": error") || !strings.HasSuffix(s.turnToolSummaries[1], ": completed") {
				t.Errorf("wrong activity after retry: %v", s.turnToolSummaries)
			}
		})
	}
}

func TestPythonErrorStateUsesDispatchStatus(t *testing.T) {
	s := newToolOutcomeTestState(t, nil)
	for _, step := range []struct {
		action     string
		status     ToolResultStatus
		out        string
		recovering bool
	}{
		{"execute_python", ToolResultSuccess, "printed [EXECUTION ERROR] TIMEOUT", false},
		{"execute_python", ToolResultFailed, "process exited with code 1", true},
		{"filesystem", ToolResultSuccess, "ok", false},
	} {
		content, _ := s.applyToolOutcome(t.Context(), ToolCall{Action: step.action, DispatchStatus: step.status, NotifyOnCompletion: true}, step.out, toolOutcomeOptions{})
		if !strings.Contains(content, "Status: "+string(step.status)+"\n") {
			t.Errorf("completion notice lacks dispatch status %s", step.status)
		}
		if s.flags.IsErrorState != step.recovering {
			t.Errorf("%s %s: recovery=%v", step.action, step.status, s.flags.IsErrorState)
		}
	}
}

type reportStream struct {
	NoopBroker
	text strings.Builder
}

func TestReportCheckIsLimitedToExplicitLiveChecks(t *testing.T) {
	s := &agentLoopState{}
	s.runCfg.MessageSource = "mcp-vscode-bridge"
	tools := []openai.Tool{{Function: &openai.FunctionDefinition{Name: "filesystem"}}}
	for _, task := range []string{
		"Review yesterday's filesystem.read_file failure.",
		"Check the previous filesystem result without tools.",
		"Prüfe ohne Werkzeuge, was filesystem früher meldete.",
		"Lies den Text zu myfilesystem.read_file.",
		"Check filesystem.read_file for this error_code: io_error.",
		"Bitte prüfe mit execute_python.",
	} {
		s.lastUserMsg = task
		if name := s.requestedCheck(tools); name != "" {
			t.Errorf("unexpected review for %q", task)
		}
	}
	s.lastUserMsg = "Please read a.txt with filesystem.read_file."
	if s.requestedCheck(tools) != "filesystem" {
		t.Fatal("missed explicit check")
	}
	for _, text := range []string{"I cannot use filesystem here.", "error_code: unrelated", "```text\nfilesystem error_code: example\n```", `{"filesystem":"error_code: example"}`} {
		if unverifiedDiagnostic("filesystem", text, gameMakerCacheFinalResponse()) {
			t.Errorf("unexpected recovery for %q", text)
		}
	}
	s.turnToolSummaries = []string{"filesystem.read_file: error (rejected)"}
	if s.requestedCheck(tools) != "" {
		t.Error("must not retry a rejected check")
	}
}

func (b *reportStream) SendLLMStreamDelta(content, _, _ string, _ int, _ string) {
	b.text.WriteString(content)
}

func TestUnexecutedDiagnosticNeverBecomesEvidence(t *testing.T) {
	const draft = "list_processes → error_code: io_error. [EXECUTION ERROR]: invented traceback.<done/>"
	for _, stream := range []bool{false, true} {
		for _, recover := range []bool{true, false} {
			t.Run(fmt.Sprintf("stream=%t/recover=%t", stream, recover), func(t *testing.T) {
				answer := gameMakerCacheFinalResponse()
				answer.Choices[0].Message.Content = draft
				client := &turnWireScriptClient{}
				client.steps = append(client.steps, turnWireAnswer(answer))
				if recover {
					final := gameMakerCacheFinalResponse()
					final.Choices[0].Message.Content = "Verified 42.<done/>"
					client.steps = append(client.steps, turnWireAnswer(gameMakerCacheToolResponse("read", "status")), turnWireAnswer(final))
				} else {
					again := gameMakerCacheFinalResponse()
					again.Choices[0].Message.Content = draft
					client.steps = append(client.steps, turnWireAnswer(again))
				}
				run := turnWireRun(t, client, "default")
				run.AllowedTools = []string{"list_processes"}
				run.ShortTermMem = newReflectionTestDB(t)
				calls := 0
				run.ExecutionHooks = &ExecutionHooks{HandleTool: func(_ context.Context, tc ToolCall) (string, bool) {
					calls++
					return `Tool Output: {"status":"success","count":42}`, true
				}}
				broker := &reportStream{}
				req := turnWireRequest(run)
				req.Messages[2].Content = "[Check 7] Prüfe einmal mit list_processes. Keine Wiederholung."
				resp, err := ExecuteAgentLoop(t.Context(), req, run, stream, broker)
				if err != nil || len(client.requests) != len(client.steps) || calls != len(client.steps)-2 {
					t.Fatalf("rounds=%d calls=%d err=%v", len(client.requests), calls, err)
				}
				retry := turnWireJSON(t, client.requests[1].Messages)
				if strings.Contains(retry, "invented traceback") || !strings.Contains(retry, "No tool result") || !strings.Contains(retry, "[Check 7]") {
					t.Error("retry must retain the user's task and discard the fabricated draft")
				}
				got := resp.Choices[0].Message.Content
				if got == "" || strings.Contains(got, "invented traceback") || strings.Contains(got, "42") != recover {
					t.Errorf("unsafe final report %q", got)
				}
				if stream && strings.TrimSpace(broker.text.String()) != got {
					t.Errorf("stream differs from verified response: %q", broker.text.String())
				}
				history, err := run.ShortTermMem.GetSessionMessages("default")
				if err != nil || len(history) != 1 || history[0].Content != got ||
					strings.Contains(turnWireJSON(t, run.HistoryManager.Get()), "invented traceback") {
					t.Error("only the checked reply should be persisted", err)
				}
			})
		}
	}
}

func TestRecoveredAttemptReachesModelAndFinalHistory(t *testing.T) {
	for _, stream := range []bool{false, true} {
		t.Run(fmt.Sprintf("stream=%t", stream), func(t *testing.T) {
			before := gameMakerCacheToolResponse("read-a", "status")
			after := gameMakerCacheToolResponse("read-b", "status")
			after.Choices[0].Message.ToolCalls[0].Function.Arguments = `{"operation":"status","name":"other"}`
			reply := gameMakerCacheFinalResponse()
			reply.Choices[0].Message.Content = "Der zweite Wert ist 42.<done/>"
			client := &turnWireScriptClient{steps: []func() (openai.ChatCompletionResponse, error){
				turnWireAnswer(before), turnWireAnswer(after), turnWireAnswer(reply),
			}}
			run := turnWireRun(t, client, "default")
			run.MessageSource = "web_chat"
			run.AllowedTools = []string{"list_processes"}
			run.Config.Agent.AutoLearning.Enabled = true
			run.Config.Agent.AutoLearning.Mode = "active"
			run.ShortTermMem = newReflectionTestDB(t)
			for _, rule := range []memory.LearnedRule{
				{ToolName: "list_processes", Pattern: "example failure", Rule: "matching advice", Active: true, Confidence: 0.8},
				{ToolName: "list_processes", Pattern: "different failure", Rule: "unrelated advice", Active: true, Confidence: 0.9},
			} {
				if err := run.ShortTermMem.UpsertLearnedRule(&rule); err != nil {
					t.Fatal(err)
				}
			}
			count := 0
			run.ExecutionHooks = &ExecutionHooks{HandleTool: func(_ context.Context, tc ToolCall) (string, bool) {
				count++
				if count == 1 {
					return `Tool Output: {"status":"error","message":"example failure"}`, true
				}
				return `Tool Output: {"status":"success","title":"permission denied","count":42}`, true
			}}
			req := openai.ChatCompletionRequest{Model: run.Config.LLM.Model, Messages: []openai.ChatCompletionMessage{{Role: "user", Content: "Lies beide Werte und berichte Probleme."}}}
			resp, err := ExecuteAgentLoop(t.Context(), req, run, stream, NoopBroker{})
			if err != nil {
				t.Fatal(err)
			}
			if count != 2 || len(client.requests) != 3 || len(resp.Choices) != 1 {
				t.Fatalf("calls=%d rounds=%d results=%d", count, len(client.requests), len(resp.Choices))
			}
			got := resp.Choices[0].Message.Content
			if !strings.Contains(got, "42") || !strings.Contains(got, "✗") || !strings.Contains(got, "list_processes") || !strings.Contains(got, "✓") || strings.Contains(got, "example failure") {
				t.Errorf("final answer %q", got)
			}
			h := run.HistoryManager.GetAll()
			if len(h) == 0 || h[len(h)-1].Content != got || h[len(h)-1].IsInternal {
				t.Fatal("visible history differs from reply")
			}
			for i, r := range client.requests {
				prompt := ""
				for _, m := range r.Messages {
					if m.Role == openai.ChatMessageRoleSystem {
						prompt += m.Content
					}
				}
				if strings.Contains(prompt, "# CURRENT ATTEMPTS") != (i > 0) || strings.Contains(prompt, "example failure") {
					t.Errorf("bad evidence, round %d", i)
				}
				if strings.Contains(prompt, "matching advice") != (i == 1) || strings.Contains(prompt, "unrelated advice") {
					t.Errorf("round %d: matching=%t unrelated=%t", i, strings.Contains(prompt, "matching advice"), strings.Contains(prompt, "unrelated advice"))
				}
				if i == 2 && (!strings.Contains(prompt, ": error (failed)") || !strings.Contains(prompt, ": completed")) {
					t.Error("final prompt lost the attempt outcomes")
				}
			}
		})
	}
}

func TestContextManagerNeverTouchesAnotherSessionsHistory(t *testing.T) {
	s := newToolOutcomeTestState(t, nil)
	h := s.runCfg.HistoryManager
	if err := h.Add("user", "default-only", 1, false, false); err != nil {
		t.Fatal(err)
	}
	s.runCfg.Config.Budget.Enabled = true
	dc := &DispatchContext{SessionID: "isolated", HistoryMgr: h, BudgetTracker: budget.NewTracker(s.runCfg.Config, s.currentLogger, t.TempDir())}
	for _, op := range []string{"status", "compact", "drop"} {
		result, ok := dispatchExec(t.Context(), ToolCall{Action: "context_manager", NativeArgsRaw: fmt.Sprintf(`{"operation":%q,"index":0}`, op)}, dc)
		if !ok || !strings.Contains(result, "default session") || len(h.GetAll()) != 1 {
			t.Errorf("%s crossed history boundary or gave wrong reason: %s", op, result)
		}
	}
	dc.SessionID = "default"
	lease, ok := historyCompressionCoordinator.acquire(t.Context(), "default", false, false)
	if !ok {
		t.Fatal("unexpected active compression")
	}
	defer lease.release(false)
	result, _ := dispatchExec(t.Context(), ToolCall{Action: "context_manager", NativeArgsRaw: `{"operation":"drop","index":0}`}, dc)
	if !strings.Contains(result, "already in progress") || len(h.GetAll()) != 1 {
		t.Errorf("drop changed active compression: %s", result)
	}
}

func TestOnlyLiveMatchingErrorCanEnterRecoveryContext(t *testing.T) {
	s := newToolOutcomeTestState(t, nil)
	stm := s.runCfg.ShortTermMem
	if err := stm.InitErrorLearningTable(); err != nil {
		t.Fatal(err)
	}
	if err := stm.RecordError("execute_python", "missing library"); err != nil {
		t.Fatal(err)
	}
	if err := stm.RecordResolution("execute_python", "missing library", "previously installed"); err != nil {
		t.Fatal(err)
	}
	if err := stm.RecordError("execute_python", "unrelated script"); err != nil {
		t.Fatal(err)
	}
	if err := stm.RecordError("filesystem", "unrelated file"); err != nil {
		t.Fatal(err)
	}
	key := normalizedToolErrorKey("execute_python", "missing library")
	now := time.Now().UTC()
	if got := recentErrorPatternContext(stm, key, now); !strings.Contains(got, "missing library") || strings.Contains(got, "unrelated") {
		t.Errorf("recovery context: %q", got)
	}
	for _, when := range []time.Time{now.Add(25 * time.Hour), now.Add(-time.Hour)} {
		if got := recentErrorPatternContext(stm, key, when); got != "" {
			t.Errorf("invalid match: %q", got)
		}
	}
}

func TestActivityDoesNotAdoptUnrelatedNotesOrLoseFinalCheck(t *testing.T) {
	s := newToolOutcomeTestState(t, nil)
	stm := s.runCfg.ShortTermMem
	if err := stm.InitNotesTables(); err != nil {
		t.Fatal(err)
	}
	if _, err := stm.AddNote("general", "other project failure", "still open", 3, ""); err != nil {
		t.Fatal(err)
	}
	reply := "first failed " + strings.Repeat("Messung 🌍 ", 100) + "final verified 42"
	steps := []string{"read: error (failed)", "write: completed", "f1: completed", "f2: error (failed)", "f3: completed", "f4: completed", "read: completed"}
	digest := buildActivityDigest("observations", reply, []string{"read", "write"}, steps)
	for _, lines := range [][]string{digest.ActionsTaken, digest.Outcomes} {
		if trace := strings.Join(lines, " "); !strings.Contains(trace, "4. f2: error") || !strings.Contains(trace, "7. read: completed") {
			t.Errorf("missing intermediate failure or final check: %s", trace)
		}
	}
	if !utf8.ValidString(digest.Outcomes[0]) || !strings.Contains(digest.Outcomes[0], "verified 42") || !strings.Contains(strings.Join(digest.Outcomes, " "), "read: completed") {
		t.Fatalf("outcome: %v", digest.Outcomes)
	}
	persistActivityTurn(stm, nil, s.currentLogger, "test", "web_chat", "observations", nil, false, true, digest, "test")
	turns, err := stm.SearchSessionActivityTurns("test", "observations", 2)
	if err != nil || len(turns) != 1 {
		t.Fatalf("turns=%d, err=%v", len(turns), err)
	}
	if len(turns[0].PendingItems) != 0 || len(turns[0].LinkedNoteIDs) != 0 {
		t.Error("unrelated reminders became part of the task")
	}
}

func TestAttemptReportScopesAndDisclosure(t *testing.T) {
	s := newToolOutcomeTestState(t, nil)
	s.runCfg.MessageSource = "web_chat"
	s.req.Tools = []openai.Tool{tool("local_test", "test", schema(map[string]any{"operation": map[string]any{"type": "string", "enum": []string{"read", "write"}}}))}
	s.trackActivityTool(ToolCall{Action: "local_test", Operation: "private", DispatchStatus: ToolResultDenied}, false)
	s.trackActivityTool(ToolCall{Action: "local_test", Operation: "write", DispatchStatus: ToolResultFailed}, false)
	s.trackActivityTool(ToolCall{Action: "private", DispatchStatus: ToolResultSuccess}, false)
	s.trackActivityTool(ToolCall{Action: "local_test", Operation: "read", DispatchStatus: ToolResultSuccess}, false)
	got := s.withAttemptReport("Answer.")
	evidence := currentAttemptContext(s.turnToolSummaries)
	if strings.Contains(got+evidence, "private") || !strings.Contains(got, "local_test.write") || !strings.Contains(got, "⊘") || !strings.Contains(evidence, "2 problems") {
		t.Errorf("report=%q evidence=%q", got, evidence)
	}
	const echo = "\n\n⚙ 1✗ `wrong.tool` 2✓ `old:skill`"
	if s.withAttemptReport(got) != got || s.withAttemptReport("Answer."+echo+echo) != got || !strings.Contains(got, " → ") {
		t.Errorf("expected exactly one ordered trace from this request, got %q", got)
	}
	for _, answer := range []string{"[Empty Response]", `{"value":42}`, "\x60\x60\x60python\nprint(42)\n\x60\x60\x60"} {
		if s.withAttemptReport(answer) != answer {
			t.Errorf("modified %q", answer)
		}
	}
	s.runCfg.MessageSource = "mission"
	if s.withAttemptReport("Answer.") != "Answer." {
		t.Error("modified automation output")
	}
	s.runCfg.MessageSource = "mcp-vscode-bridge"
	s.req.ResponseFormat = &openai.ChatCompletionResponseFormat{Type: openai.ChatCompletionResponseFormatTypeJSONObject}
	if s.withAttemptReport("Answer.") != "Answer." {
		t.Error("modified structured output")
	}
	s.req.ResponseFormat = nil
	s.turnToolSummaries = nil
	if got := s.withAttemptReport("Done." + echo); got != "Done." {
		t.Fatalf("copied a stale trace to a clean task: %q", got)
	}
	if got := s.withAttemptReport("Example: ⚙ 1✗ `read`"); got != "Example: ⚙ 1✗ `read`" {
		t.Fatalf("removed inline text: %q", got)
	}
	s.applyToolOutcome(t.Context(), ToolCall{Action: "local_test"}, `{"status":"blocked","code":"task_rules_loaded"}`, toolOutcomeOptions{Blocked: true, NotExecuted: true})
	if len(s.turnToolSummaries) != 0 || s.recoveryState.TotalErrorCount != 0 {
		t.Error("preload counted as an attempt")
	}
}

func TestAutomaticMemoryMatchesOperationalDetailsToThisTask(t *testing.T) {
	const query = "Prüfe den Status von Orion."
	for _, tc := range []struct {
		text string
		want bool
	}{
		{"[trust:agent-extracted] [recent_operational_details] Orion deployment host orion01", true},
		{"[trust:legacy-unknown] [recent_operational_details] Vega report still pending", false},
		{"[recent_operational_details] Orion execute_python failed", false},
		{"[trust:agent-recorded] [tool_error] Orion timeout", false},
		{"[trust:system-recorded] [tool_availability] Orion ready", false},
		{"[preference] Always keep the Vega documentation in German.", true},
	} {
		if got := automaticMemoryRelevant(query, tc.text); got != tc.want {
			t.Errorf("%q: got %v", tc.text, got)
		}
	}
	if automaticMemoryRelevant("Status?", "[recent_operational_details] Orion deployment host orion01") {
		t.Error("generic question revived previous work")
	}
}

func TestShortRecapsPairNativeCallsWithResults(t *testing.T) {
	messages := []openai.ChatCompletionMessage{
		{Role: "assistant", ReasoningContent: "private reasoning", ToolCalls: []openai.ToolCall{
			{ID: "reqA", Function: openai.FunctionCall{Name: "filesystem", Arguments: `{"operation":"read_file","path":"frost.txt","content":"private body"}`}},
			{ID: "reqB", Function: openai.FunctionCall{Name: "filesystem", Arguments: `{"operation":"read_file","file_path":"dune.txt","code":"private code"}`}},
		}},
		{Role: "tool", ToolCallID: "reqB", Content: "verified 7"},
		{Role: "tool", ToolCallID: "reqA", Content: "failed ENOENT"},
	}
	for name, recap := range map[string]string{
		"transient": buildCompressionTranscript(messages),
		"trimmed":   buildTrimmedContextRecap(messages, 500),
	} {
		for _, marker := range []string{"filesystem", "read_file", "frost.txt", "dune.txt", "verified 7", "failed ENOENT"} {
			if !strings.Contains(recap, marker) {
				t.Errorf("%s lost %q", name, marker)
			}
		}
		if strings.Count(recap, "reqA") != 2 || strings.Count(recap, "reqB") != 2 || strings.Contains(recap, "private") {
			t.Errorf("%s lost native associations or included unrelated data", name)
		}
	}
}

func TestHistorySourceDistinguishesRepliesFromToolMessages(t *testing.T) {
	for _, raw := range []bool{false, true} {
		client := &turnWireScriptClient{steps: []func() (openai.ChatCompletionResponse, error){
			turnWireAnswer(gameMakerCacheFinalResponse()),
		}}
		run := turnWireRun(t, client, "default")
		run.MessageSource = "web_chat"
		msgs := []openai.ChatCompletionMessage{{Role: "user", Content: "Check the process."}}
		if raw {
			msgs = append(msgs, gameMakerCacheToolResponse("read-a", "status").Choices[0].Message,
				openai.ChatCompletionMessage{Role: "tool", ToolCallID: "read-a", Content: "Process ready."})
		}
		msgs = append(msgs, openai.ChatCompletionMessage{Role: "assistant", Content: "Process ready."},
			openai.ChatCompletionMessage{Role: "user", Content: "What was the previous result based on?"})
		_, err := ExecuteAgentLoop(t.Context(), openai.ChatCompletionRequest{Model: run.Config.LLM.Model, Messages: msgs}, run, false, NoopBroker{})
		if err != nil || len(client.requests) != 1 {
			t.Fatalf("rounds=%d err=%v", len(client.requests), err)
		}
		found := false
		for _, m := range client.requests[0].Messages {
			if m.Role == "system" && strings.Contains(m.Content, "# HISTORY SOURCE") {
				found = true
				if !strings.Contains(m.Content, "only the requested IDs and targets") || !strings.Contains(m.Content, "guesses about causes remain unverified") {
					t.Error("history hint lost the scope or evidence boundary")
				}
			}
		}
		if found == raw {
			t.Errorf("raw tool history=%v, reports-only notice=%v", raw, found)
		}
	}
}
