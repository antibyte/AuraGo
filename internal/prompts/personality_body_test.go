package prompts

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

var corePersonalityIDs = []string{
	"servant", "neutral", "professional", "mistress", "thinker", "evil",
	"secretary", "psycho", "punk", "friend", "mcp", "terminator",
}

func TestGetCorePersonalityBodyReturnsEveryCorePersonality(t *testing.T) {
	// An empty directory has no profiles on disk, so every body must come from the embedded source.
	dir := t.TempDir()
	for _, id := range corePersonalityIDs {
		body := GetCorePersonalityBody(dir, id)
		if strings.TrimSpace(body) == "" {
			t.Errorf("%s: empty body", id)
			continue
		}
		if strings.HasPrefix(body, "#") {
			t.Errorf("%s: leading heading not stripped: %q", id, body[:min(40, len(body))])
		}
		if strings.Contains(body, "anchor_traits") || strings.Contains(body, "volatility:") {
			t.Errorf("%s: frontmatter leaked into the body: %q", id, body[:min(80, len(body))])
		}
	}
	if body := GetCorePersonalityBody(dir, "neutral"); !strings.Contains(body, "balanced") {
		t.Errorf("neutral body = %q, want the embedded neutral profile", body)
	}
}

func TestGetCorePersonalityBodyPrefersDiskAndSeesRewrites(t *testing.T) {
	dir := t.TempDir()
	personalities := filepath.Join(dir, "personalities")
	if err := os.MkdirAll(personalities, 0o755); err != nil {
		t.Fatal(err)
	}
	profile := filepath.Join(personalities, "punk.md")
	first := "---\nid: \"punk\"\nmeta:\n  volatility: 1.8\n---\n\n# Core Personality: Punk\n\nFIRST_BODY\n"
	if err := os.WriteFile(profile, []byte(first), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := GetCorePersonalityBody(dir, "punk"); got != "FIRST_BODY" {
		t.Fatalf("disk body = %q, want %q", got, "FIRST_BODY")
	}
	// A cached entry must not survive a rewrite of the file.
	second := "---\nid: \"punk\"\nmeta:\n  volatility: 1.8\n---\n\n# Core Personality: Punk\n\nSECOND_BODY\n"
	if err := os.WriteFile(profile, []byte(second), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := GetCorePersonalityBody(dir, "punk"); got != "SECOND_BODY" {
		t.Fatalf("body after rewrite = %q, want %q", got, "SECOND_BODY")
	}
	// A profile that only exists on disk is served without the embedded fallback.
	if err := os.WriteFile(filepath.Join(personalities, "sample.md"), []byte("ONLY_ON_DISK"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := GetCorePersonalityBody(dir, "sample"); got != "ONLY_ON_DISK" {
		t.Fatalf("disk-only body = %q", got)
	}
}

func TestGetCorePersonalityBodyIsNotTruncated(t *testing.T) {
	dir := t.TempDir()
	personalities := filepath.Join(dir, "personalities")
	if err := os.MkdirAll(personalities, 0o755); err != nil {
		t.Fatal(err)
	}
	long := strings.Repeat("word ", 2000)
	if err := os.WriteFile(filepath.Join(personalities, "long.md"), []byte(long), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := GetCorePersonalityBody(dir, "long"); got != strings.TrimSpace(long) {
		t.Fatalf("body length = %d, want %d (truncated?)", len(got), len(strings.TrimSpace(long)))
	}
}

func TestGetCorePersonalityBodyRejectsUnsafeIDs(t *testing.T) {
	dir := t.TempDir()
	personalities := filepath.Join(dir, "personalities")
	if err := os.MkdirAll(personalities, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(personalities, "neutral.md"), []byte("NEUTRAL_ONLY"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "rules.md"), []byte("TRAVERSAL_SENTINEL"), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"", "neutral\n# INJECTED", "../rules", `..\rules`, strings.Repeat("x", 65)} {
		if got := GetCorePersonalityBody(dir, id); got != "" {
			t.Errorf("unsafe id %q returned %q, want empty", id, got)
		}
	}
}
