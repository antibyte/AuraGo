package prompts

import (
	"aurago/internal/memory"
	"context"
	"fmt"
	"io"
	"log/slog"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func BenchmarkPreSendGuide(b *testing.B) {
	if ensureTokenEncoder() == nil {
		b.Fatal("cl100k_base required")
	}
	dir := filepath.Join("..", "..", "prompts", "tools_manuals")
	for _, name := range []string{"homepage.md", "docker.md"} {
		path := filepath.Join(dir, name)
		b.Run(name, func(b *testing.B) {
			want, ok := ReadToolGuide(path)
			if !ok || want == "" {
				b.Fatal("missing tool guide")
			}
			for b.Loop() {
				if got, ok := ReadToolGuide(path); !ok || got != want {
					b.Fatal("guide changed")
				}
			}
		})
	}
	b.Run("semantic", func(b *testing.B) {
		path := filepath.Join(dir, "homepage.md")
		body, ok := ReadToolGuideFull(path)
		if !ok || len(body) < 512 {
			b.Fatal("missing full guide")
		}
		match := memory.ToolGuideMatch{Path: path, Revision: PromptRevision(body), Content: body[len(body)-512:]}
		old := searchDynamicToolGuides
		b.Cleanup(func() { searchDynamicToolGuides = old })
		searchDynamicToolGuides = func(context.Context, memory.VectorDB, string, int) ([]memory.ToolGuideMatch, error) {
			return []memory.ToolGuideMatch{match}, nil
		}
		vdb := &memory.ChromemVectorDB{}
		for b.Loop() {
			got := PrepareDynamicGuidesWithStrategyContext(b.Context(), vdb, nil, "specific operation", "", dir, nil, nil, 1, DynamicGuideStrategy{PreferSemantics: true}, nil)
			if len(got) != 1 || got[0] != strings.TrimSpace(match.Content) {
				b.Fatal("semantic guide missing")
			}
		}
	})
}

func BenchmarkPreSendFit(b *testing.B) {
	if ensureTokenEncoder() == nil {
		b.Fatal("cl100k_base required")
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	flags := &ContextFlags{Tier: "full", SystemLanguage: "English", Model: "gpt-4o"}
	base := BuildSystemPromptBaseDetailed(b.Context(), b.TempDir(), flags, "", logger)
	for _, extra := range []bool{false, true} {
		b.Run(fmt.Sprintf("addenda=%t", extra), func(b *testing.B) {
			req := PromptFitRequest{Text: base.Text, Tokens: base.Tokens, Model: flags.Model, TokenBudget: 12000}
			if extra {
				req.Addenda = []PromptAddendum{{ID: "budget_status", Text: "Budget remaining: 90%"}}
				req.OptionalSections = []PromptSection{{ID: "tool_guide:test", Text: "\n\n# TOOL GUIDE\nReference text."}}
			}
			for b.Loop() {
				got, err := FitSystemPromptToBudget(b.Context(), req, logger)
				if err != nil || got.BudgetExceeded != nil || got.Tokens < base.Tokens || got.Tokens == 0 {
					b.Fatal("expected an in-budget prompt", err)
				}
			}
		})
	}
}

func BenchmarkBuildSystemPromptDetailedCold(b *testing.B) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	flags := &ContextFlags{
		Tier:           "full",
		SystemLanguage: "English",
		Model:          "gpt-4o",
		TokenBudget:    12000,
	}
	promptsDir := b.TempDir()

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		coldKey := filepath.Join(promptsDir, fmt.Sprintf("cold-%d", i))
		_ = BuildSystemPromptDetailed(context.Background(), coldKey, flags, "", logger)
	}
}

func BenchmarkFitSystemPromptCacheHitPath(b *testing.B) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	flags := &ContextFlags{Tier: "full", SystemLanguage: "English", Model: "gpt-4o"}
	base := BuildSystemPromptBaseDetailed(context.Background(), b.TempDir(), flags, "", logger)
	req := PromptFitRequest{Text: base.Text, Tokens: base.Tokens, Model: flags.Model, TokenBudget: 12000}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_, _ = FitSystemPromptToBudget(context.Background(), req, logger)
	}
}

func BenchmarkPromptBudgetShedding(b *testing.B) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	prompt := "# REQUIRED CORE\nKeep this instruction.\n\n" +
		"# TOOL GUIDES\n" + strings.Repeat("guide content ", 1200) +
		"\n# RELEVANT KNOWLEDGE\n" + strings.Repeat("knowledge ", 900)
	flags := &ContextFlags{TokenBudget: 256, Model: "gpt-4o"}

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_, _, err := budgetShedContext(context.Background(), prompt, flags, "", "", time.Time{}, logger)
		if err != nil {
			b.Fatal(err)
		}
	}
}
