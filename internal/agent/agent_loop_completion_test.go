package agent

import (
	"context"
	"fmt"
	"testing"

	openai "github.com/sashabaranov/go-openai"
)

func TestUserStopRemembersConfirmedWritesAndFailures(t *testing.T) {
	s := newToolOutcomeTestState(t, nil)
	for _, call := range []ToolCall{
		{Action: "create_skill_from_template", DispatchStatus: ToolResultSuccess},
		{Action: "get_skill_documentation", DispatchStatus: ToolResultSuccess},
		{Action: "save_tool", DispatchStatus: ToolResultFailed},
		{Action: "create_skill_from_template", DispatchStatus: ToolResultSuccess},
		{Action: "document_creator", Operation: "health", DispatchStatus: ToolResultSuccess},
		{Action: "document_creator", Operation: "create_pdf", DispatchStatus: ToolResultSuccess},
		{Action: "generate_image", DispatchStatus: ToolResultSuccess},
		{Action: "private-name", DispatchStatus: ToolResultFailed},
	} {
		s.applyToolOutcome(t.Context(), call, "Tool Output: private example", toolOutcomeOptions{})
	}
	s.applyToolOutcome(t.Context(), ToolCall{Action: "filesystem"}, "private reason", toolOutcomeOptions{Blocked: true})
	s.applyToolOutcome(t.Context(), ToolCall{Action: "docker"}, "skipped", toolOutcomeOptions{NotExecuted: true})
	if got := s.persistUserStop(); got != "⏹ Stopped.\n✓ create_skill_from_template\n✗ save_tool\n✓ document_creator\n✓ generate_image\n⊘ filesystem" {
		t.Errorf("stop content = %q", got)
	}
}

func TestAgentLoopPostToolCompletion(t *testing.T) {
	const imagePath = "/files/generated_images/img_test.png"
	const imageAnswer = "Hier ist dein Alien:\n\n![Kleines Alien](" + imagePath + ")"
	const imageResult = `{"status":"success","web_path":"` + imagePath + `","markdown":"![Generated Image](` + imagePath + `)"}`
	const shortAnswer = "Der Prozess läuft."
	const report = "**Ergebnis:** 42\n**Werkzeug:** list_processes\n**Probleme:**\n- Keine Probleme beobachtet."
	const numbered = "1. Result 42\n2. No issues observed."
	const bullet = "- Ergebnis 42\n- Keine Probleme beobachtet."
	const measurements = "Ergebnis:\n- **Online:** 42\n- Offline: 0\nProbleme:\n- Keine Probleme beobachtet."
	const sourced = "Report\n- Ergebnis: online\n- Quelle: direkt\n- Verwendetes Werkzeug/Operation: list_processes / list\nProbleme:\n- Keine Probleme beobachtet"
	const columns = "- Spaltenname: sample\n- Zeilenzahl: 1\n- Ergebnis: 42\n- Verwendetes Werkzeug/Operation: list_processes / list\nProbleme:\n- Keine Probleme beobachtet"
	const provenance = "- **Result:** online\n- **Source:** direct\n- **Tool / Operation:** list_processes / list\n- **Problems:** no issues"
	for _, tt := range []struct {
		name, tool, result, answer, confirmation, want string
		rounds                                         int
	}{
		{"generated image", "generate_image", imageResult, imageAnswer, "<done/>", imageAnswer, 3},
		{"different image", "generate_image", imageResult, "![Other](/files/generated_images/other.png)", imageAnswer + "<done/>", imageAnswer, 4},
		{"confirmed answer", "list_processes", `{"status":"success"}`, shortAnswer, "<done/>", shortAnswer, 4},
		{"report footer", "list_processes", `{"count":42}`, report, "<done/>", report, 4},
		{"numbered result", "list_processes", `{"count":42}`, numbered, "<done/>", numbered, 4},
		{"bullet result", "list_processes", `{"count":42}`, bullet, "<done/>", bullet, 4},
		{"labelled numbers", "list_processes", `{"count":42}`, measurements, "<done/>", measurements, 4},
		{"sourced status", "list_processes", `{"online":true}`, sourced, "<done/>", sourced, 4},
		{"column report", "list_processes", `{"sample":42}`, columns, "<done/>", columns, 4},
		{"formatted provenance", "list_processes", `{"online":true}`, provenance, "<done/>", provenance, 4},
		{"revised report", "list_processes", `{"count":42}`, report, "Result 42. <done/>", "Result 42.", 4},
		{"private reasoning", "list_processes", `{"status":"success"}`, "<think>private</think>" + shortAnswer, " <done/> ", shortAnswer, 4},
		{"revised answer", "list_processes", `{"status":"success"}`, shortAnswer, "Der Prozess ist beendet. <done/>", "Der Prozess ist beendet.", 4},
	} {
		for _, stream := range []bool{false, true} {
			t.Run(fmt.Sprintf("%s/stream=%t", tt.name, stream), func(t *testing.T) {
				call := gameMakerCacheToolResponse("test-call", "status")
				if tt.tool == "generate_image" {
					call.Choices[0].Message.ToolCalls[0].Function = openai.FunctionCall{Name: tt.tool, Arguments: `{"prompt":"a small alien"}`}
				}
				reply := func(text string) openai.ChatCompletionResponse {
					resp := gameMakerCacheFinalResponse()
					resp.Choices[0].Message.Content = text
					return resp
				}
				client := &turnWireScriptClient{steps: []func() (openai.ChatCompletionResponse, error){
					turnWireAnswer(call),
					turnWireAnswer(reply("")), // Empty provider round before the short answer.
					turnWireAnswer(reply(tt.answer)),
					turnWireAnswer(reply(tt.confirmation)),
				}}
				run := turnWireRun(t, client, "default")
				run.Config.Agent.AnnouncementDetector.Enabled = true
				run.Config.Agent.AnnouncementDetector.MaxRetries = 2
				run.AllowedTools = []string{tt.tool}
				if tt.tool == "generate_image" {
					run.Config.ImageGeneration.Enabled = true
					run.NativeToolSchemas = []openai.Tool{tool(tt.tool, "Generate an image.", schema(map[string]any{"prompt": prop("string", "Image description")}, "prompt"))}
				}
				calls := 0
				run.ExecutionHooks = &ExecutionHooks{HandleTool: func(_ context.Context, tc ToolCall) (string, bool) {
					calls++
					if tc.Action != tt.tool {
						t.Fatalf("unexpected tool %q", tc.Action)
					}
					return "Tool Output: " + tt.result, true
				}}
				req := openai.ChatCompletionRequest{Model: run.Config.LLM.Model, Messages: []openai.ChatCompletionMessage{
					{Role: "assistant", Content: "Hallo! Was kann ich für dich tun?"},
					{Role: "user", Content: "Zeig mir das Ergebnis."},
				}}
				resp, err := ExecuteAgentLoop(t.Context(), req, run, stream, NoopBroker{})
				if err != nil {
					t.Fatal(err)
				}
				if len(resp.Choices) != 1 {
					t.Fatalf("got %d choices", len(resp.Choices))
				}
				if got := resp.Choices[0].Message.Content; got != tt.want {
					t.Errorf("final response = %q, want %q", got, tt.want)
				}
				if calls != 1 || len(client.requests) != tt.rounds {
					t.Errorf("tool calls = %d, model rounds = %d, want 1 and %d", calls, len(client.requests), tt.rounds)
				}
				var visible []string
				for _, msg := range run.HistoryManager.GetAll() {
					if !msg.IsInternal && msg.Role == openai.ChatMessageRoleAssistant {
						visible = append(visible, msg.Content)
					}
				}
				if len(visible) != 1 || visible[0] != tt.want {
					t.Errorf("visible assistant history = %q, want only %q", visible, tt.want)
				}
			})
		}
	}
}

func TestPostToolConfirmationScope(t *testing.T) {
	const answer = "Der Prozess läuft."
	for _, tt := range []struct {
		name, text  string
		anotherTool bool
	}{
		{"intervening tool", answer, true},
		{"promise", "Ich prüfe das jetzt.", false},
		{"plan", "1. Check logs\n2. Restart service", false},
		{"plan with footer", "1. Check logs\n2. No issues observed.", false},
		{"mixed plan", "- Ergebnis 42\n- Dienst neu starten", false},
		{"labelled next step", "- Ergebnis: online\n- Quelle: direkt\n- Nächster Schritt: Dienst neu starten", false},
		{"numbered steps", "1. Step 1: check logs\n2. Step 2: restart service", false},
		{"promised report", "Ich prüfe das jetzt.\n- Keine Probleme beobachtet.", false},
		{"fabricated output", "<tool_response>success</tool_response>", false},
		{"unconfirmed image", "![Alien](/files/generated_images/other.png)", false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			s := newPostToolRecoveryTestState(t)
			s.runCfg.MessageSource = "web_chat"
			s.lastTool = "list_processes"
			parsed := ParsedToolResponse{Content: tt.text, SanitizedContent: tt.text}
			_, _, retry, _ := handleAgentLoopRecoveries(s, tt.text, ToolCall{}, parsed, false, emotionBehaviorPolicy{})
			if !retry {
				t.Fatal("expected a correction request")
			}
			if tt.anotherTool {
				call := ToolCall{IsTool: true, Action: "list_processes"}
				if _, got, retry, _ := handleAgentLoopRecoveries(s, "", call, ParsedToolResponse{ToolCall: call}, true, emotionBehaviorPolicy{}); retry || !got.IsTool {
					t.Fatal("the new tool call must take precedence")
				}
			}
			done := ParsedToolResponse{Content: "<done/>", IsFinished: true}
			if got, _, _, _ := handleAgentLoopRecoveries(s, "", ToolCall{}, done, false, emotionBehaviorPolicy{}); got != "" {
				t.Errorf("bare marker restored ineligible text %q", got)
			}
		})
	}
}
