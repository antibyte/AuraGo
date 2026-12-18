package conformance

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/wasbas/interp"
)

func TestAIScriptAnswersInStartOrder(t *testing.T) {
	p, err := NewScriptAI([]byte(`{"answers":[{"text":"{\"a\":1}"},{"vector":[0.5,-0.25,0,1]},{"error":"boom","restarted":true},{"error":"plain"},{"text":"x"}]}`))
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if !p.Available("needle3") || p.Available("whistle") {
		t.Fatal("only needle3 is available")
	}
	if s, err := p.Complete(ctx, "", "[]", "q"); err != nil || s != `{"a":1}` {
		t.Fatalf("complete = %q, %v", s, err)
	}
	if v, err := p.Embed(ctx, "q"); err != nil || len(v) != 4 || v[1] != -0.25 {
		t.Fatalf("embed = %v, %v", v, err)
	}
	var ae *interp.AIError
	if _, err := p.Complete(ctx, "", "[]", "q"); !errors.As(err, &ae) || ae.Code != 93 || ae.Detail != "engine restarted" {
		t.Fatalf("restart error = %v", err)
	}
	if _, err := p.Embed(ctx, "q"); !errors.As(err, &ae) || ae.Detail != "plain" {
		t.Fatalf("plain error = %v", err)
	}
	// A kind mismatch consumes the answer and fails with "script"; then the list is exhausted.
	if _, err := p.Embed(ctx, "q"); !errors.As(err, &ae) || ae.Detail != "script" {
		t.Fatalf("mismatch error = %v", err)
	}
	if _, err := p.Complete(ctx, "", "[]", "q"); !errors.As(err, &ae) || ae.Detail != "script" {
		t.Fatalf("exhausted error = %v", err)
	}
}

func TestAIScriptRejectsBadSidecars(t *testing.T) {
	for _, in := range []string{``, `{}`, `{"answers":[{}]}`, `{"answers":[{"text":"a","error":"b"}]}`, `{"answers":[{"txt":"a"}]}`} {
		if _, err := NewScriptAI([]byte(in)); err == nil {
			t.Errorf("NewScriptAI(%q) accepted", in)
		}
	}
}

func TestLoadReadsAISidecar(t *testing.T) {
	dir := t.TempDir()
	write := func(name, body string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("ai_probe.bas", "' probe\nPrint 1\n")
	write("ai_probe.out", "1\n")
	write("ai_probe.ai.json", `{"answers":[]}`)
	cases, err := Load(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(cases) != 1 || cases[0].AI == nil || string(cases[0].AI) != `{"answers":[]}` {
		t.Fatalf("sidecar not loaded: %+v", cases)
	}
	if cases[0].ScriptAI() == nil {
		t.Fatal("ScriptAI returned nil for a case with a sidecar")
	}
	write("ai_orphan.ai.json", `{"answers":[]}`)
	if _, err := Load(dir); err == nil {
		t.Fatal("a sidecar without a .bas must be refused")
	}
}
