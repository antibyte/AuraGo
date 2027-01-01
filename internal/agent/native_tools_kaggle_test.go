package agent

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/kaggle"
	"aurago/internal/notebooks"
	"aurago/internal/tools"
	openai "github.com/sashabaranov/go-openai"
)

func TestKaggleNativeSchemasBoundedAndFeatureGated(t *testing.T) {
	for _, flags := range []ToolFeatureFlags{{}, {KaggleEnabled: true}} {
		found := 0
		for _, tool := range BuildNativeToolSchemaSnapshot(t.TempDir(), nil, flags, nil).StrictSchemas() {
			if !strings.HasPrefix(tool.Function.Name, "kaggle_") {
				continue
			}
			found++
			b, err := json.Marshal(tool.Function.Parameters)
			if err != nil || len(b) > 200000 {
				t.Fatalf("unbounded schema %s", tool.Function.Name)
			}
		}
		want := 0
		if flags.KaggleEnabled {
			want = 7
		}
		if found != want {
			t.Fatalf("got %d tools, want %d", found, want)
		}
	}
	if (ToolFeatureFlags{}).Key() == (ToolFeatureFlags{KaggleEnabled: true}).Key() {
		t.Fatal("schema cache key ignores Kaggle")
	}
}

func TestKaggleDispatchSharesGrantsAndIsolation(t *testing.T) {
	cfg := &config.Config{}
	cfg.Kaggle = config.DefaultKaggleConfig()
	cfg.Kaggle.Enabled = true
	cfg.Kaggle.Token = "fixture-denied"
	cfg.Directories.DataDir = t.TempDir()
	cfg.Agent.AllowNetworkRequests = true
	cfg.Agent.AllowFilesystemWrite = true
	useRuntimePermissionsForTest(t, cfg)
	s, err := kaggle.NewService(context.Background(), cfg.Directories.DataDir, func() kaggle.Snapshot {
		return kaggle.Snapshot{Config: cfg.Kaggle, Access: kaggle.Access{Network: true, Write: true}}
	})
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	unregister := tools.RegisterKaggleBackend(cfg.Directories.DataDir, &tools.KaggleBackend{Platform: s, Documents: notebooks.NewDocuments(s)})
	defer unregister()
	dc := &DispatchContext{Cfg: cfg, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	// Some providers fill unused optional strings with "" instead of null.
	call := NativeToolCallToToolCall(openai.ToolCall{Function: openai.FunctionCall{
		Name:      "kaggle_runtime",
		Arguments: `{"operation":"projects","notebook_json":"","files":[],"internet":false,"cursor":0,"after":0}`,
	}}, dc.Logger)
	for _, read := range []ToolCall{call, {Action: "kaggle_runtime", Operation: "projects"}} {
		var outcome ToolResultStatus
		got, handled := dispatchCloud(context.WithValue(context.Background(), toolOutcomeKey{}, &outcome), read, dc)
		if !handled || read.NativeArgsMalformed || outcome != ToolResultSuccess || !strings.Contains(got, "external_data") || !strings.Contains(got, "[]") {
			t.Errorf("empty local project list: %s %s", outcome, got)
		}
	}
	for _, fixture := range []struct {
		tool, operation string
		mutating        bool
	}{{"kaggle_datasets", "list_datasets", false}, {"kaggle_notebooks", "save_kernel", true}, {"kaggle_competitions", "create_submission", true}, {"kaggle_runtime", "status", false}} {
		tc := ToolCall{Action: fixture.tool, Operation: fixture.operation, Parameters: map[string]interface{}{}}
		if got := DescribeAction(tc, dc); got.Mutating != fixture.mutating {
			t.Fatalf("classification %s: %+v", fixture.tool, got)
		}
		if !fixture.mutating {
			continue
		}
		output, handled := dispatchCloud(context.Background(), tc, dc)
		if !handled || !strings.Contains(output, "read-only") || !strings.Contains(output, "external_data") {
			t.Fatalf("dispatch policy or isolation: %s", output)
		}
	}
	cfg.Kaggle.ReadOnly = false
	cfg.Kaggle.AllowCreate = true
	cfg.Agent.AllowFilesystemWrite = false
	out := tools.RunKaggle(context.Background(), cfg, "runtime", json.RawMessage(`{"operation":"create_project","title":"denied"}`))
	if !strings.Contains(out, "filesystem writes are disabled") {
		t.Fatal("run snapshot bypass", out)
	}
}

func TestKaggleNotebookJSONOnlyForSave(t *testing.T) {
	const notebook = `{"nbformat":4,"cells":[],"metadata":{"label":"fixture"}}`
	tc := ToolCall{Action: "kaggle_runtime", Operation: "save_notebook", Params: map[string]any{"notebook_json": notebook}}
	raw, err := kaggleToolArguments(tc)
	var req tools.KaggleRuntimeRequest
	if err != nil || json.Unmarshal(raw, &req) != nil || string(req.Content) != notebook {
		t.Fatalf("notebook content changed: %s, %v", raw, err)
	}
	for _, invalid := range []string{"", "{broken"} {
		tc.Params["notebook_json"] = invalid
		if _, err := kaggleToolArguments(tc); err == nil {
			t.Fatal("accepted invalid notebook JSON")
		}
	}
	tc.Operation = "projects"
	tc.Params["notebook_json"] = ""
	if raw, err := kaggleToolArguments(tc); err != nil || string(raw) != `{"operation":"projects"}` {
		t.Fatalf("unrelated notebook field in projects request: %s, %v", raw, err)
	}
}
