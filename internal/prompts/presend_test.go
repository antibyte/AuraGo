package prompts

import (
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

type preSendEncoder struct {
	calls atomic.Int64
}

func (e *preSendEncoder) Encode(text string, _, _ []string) []int {
	e.calls.Add(1)
	return make([]int, len(text))
}

func TestFitSystemPromptCountsOnlyAssembledTextWhenWithinBudget(t *testing.T) {
	enc := &preSendEncoder{}
	resetTokenEncoderStateForTest(t, func() (tokenEncoder, error) { return enc, nil }, time.Second, time.Second)
	const base = "# CORE IDENTITY\nInstructions.\n\n# TURN CONTEXT\nCurrent task."
	for _, tt := range []struct {
		name    string
		tokens  int
		addenda []PromptAddendum
		guides  []PromptSection
		calls   int64
	}{
		{"known", len(base), nil, nil, 0},
		{"unknown", -1, nil, nil, 1},
		{"inserted", len(base), []PromptAddendum{{ID: PromptAddendumA2A, Text: "Contract."}}, nil, 1},
		{"guide and budget", len(base), []PromptAddendum{{ID: "budget_status", Text: "Remaining: 90%"}},
			[]PromptSection{{ID: "tool_guide:test", Text: "\n\n# TOOL GUIDE\nDetails.", GuideExposure: &ToolGuideExposure{Manual: "test", Version: "v1"}}}, 1},
	} {
		t.Run(tt.name, func(t *testing.T) {
			req := PromptFitRequest{Text: base, Model: "gpt-4o", Tokens: tt.tokens, SeparateTurnContext: true,
				Addenda: tt.addenda, OptionalSections: tt.guides}
			want, err := FitSystemPromptToBudget(t.Context(), req, nil)
			if err != nil || want.Tokens != len(want.Text) {
				t.Fatalf("unexpected reference fit: %+v, %v", want, err)
			}
			req.TokenBudget = want.Tokens // Exact equality must not trigger shedding.
			enc.calls.Store(0)
			got, err := FitSystemPromptToBudget(t.Context(), req, nil)
			if err != nil || !reflect.DeepEqual(got, want) || enc.calls.Load() != tt.calls {
				t.Fatalf("got %+v (%v), calls=%d, want %+v and %d calls", got, err, enc.calls.Load(), want, tt.calls)
			}
		})
	}
}

func TestGuideExcerptsBindRevisionChunkAndLimit(t *testing.T) {
	enc := &preSendEncoder{}
	resetTokenEncoderStateForTest(t, func() (tokenEncoder, error) { return enc, nil }, time.Second, time.Second)
	path := filepath.Join(t.TempDir(), "local.md")
	body := strings.Repeat("a", 3000)
	if err := os.WriteFile(path, []byte(body), 0600); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	rev := PromptRevision(body)
	read := func(revision, chunk string) string {
		t.Helper()
		got, ok := readToolGuideMatch(path, nil, revision, chunk)
		if !ok {
			t.Fatal("guide missing")
		}
		return got
	}
	if got := read(rev, "first"); got != "first" || enc.calls.Load() != 1 {
		t.Fatalf("semantic hit should only tokenize its chunk, got %q with %d calls", got, enc.calls.Load())
	}
	if read(rev, "first") != "first" || enc.calls.Load() != 1 {
		t.Fatal("chunk cache missed")
	}
	if got := read(rev, body); len(got) != 512 {
		t.Fatalf("unexpected second chunk size %d", len(got))
	}
	full := read("", "")
	if len(full) != 2048 {
		t.Fatalf("unexpected manual size %d", len(full))
	}
	enc.calls.Store(0)
	if read("", "") != full || read(rev, body) == full || enc.calls.Load() != 0 {
		t.Fatal("reading one limit evicted the other")
	}
	if err := os.WriteFile(path, []byte(strings.Repeat("b", len(body))), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(path, info.ModTime(), info.ModTime()); err != nil {
		t.Fatal(err)
	}
	if got := read(rev, body); !strings.HasPrefix(got, "bbbb") || len(got) != 2048 {
		t.Fatal("stale revision reused a chunk or cached manual")
	}
}

func TestGuideExcerptsDoNotCacheTokenizerFallback(t *testing.T) {
	path := filepath.Join(t.TempDir(), "local.md")
	if err := os.WriteFile(path, []byte(strings.Repeat("a", 3000)), 0600); err != nil {
		t.Fatal(err)
	}
	t.Run("offline", func(t *testing.T) {
		resetTokenEncoderStateForTest(t, func() (tokenEncoder, error) { return nil, errors.New("offline") }, time.Second, time.Minute)
		if got, ok := ReadToolGuide(path); !ok || len(got) != 3000 {
			t.Fatal("expected approximate count during fallback")
		}
	})
	resetTokenEncoderStateForTest(t, func() (tokenEncoder, error) { return &preSendEncoder{}, nil }, time.Second, time.Second)
	if got, ok := ReadToolGuide(path); !ok || len(got) != 2048 {
		t.Fatal("fallback estimate survived encoder recovery")
	}
}
