package server

import (
	"testing"

	"aurago/internal/llm"
	"aurago/internal/storymaker"
)

func TestStorymakerAgentOutputTokens(t *testing.T) {
	limits := func(ctx int) llm.ModelLimits { return llm.ModelLimits{ContextWindow: ctx, MaxOutputTokens: 131072} }
	cases := []struct {
		name   string
		limits llm.ModelLimits
		phase  string
		want   int
	}{
		{"fill 200k", limits(204800), storymaker.PhaseFill, 32768},
		{"check 200k", limits(204800), storymaker.PhaseCheck, 32768},
		{"revise 200k", limits(204800), storymaker.PhaseRevise, 32768},
		{"fill 256k", limits(262144), storymaker.PhaseFill, 65536},
		{"outline 200k", limits(204800), storymaker.PhaseOutline, 20480},
		{"cast", limits(262144), storymaker.PhaseCast, 20480},
		{"revise 1M", llm.ModelLimits{ContextWindow: 1000000, MaxOutputTokens: 128000}, storymaker.PhaseRevise, 65536},
		{"capped", llm.ModelLimits{ContextWindow: 1000000, MaxOutputTokens: 24000}, storymaker.PhaseCheck, 24000},
		{"fill small", llm.ModelLimits{ContextWindow: 32768, MaxOutputTokens: 32768}, storymaker.PhaseFill, 0},
	}
	for _, tc := range cases {
		if got := storymakerAgentOutputTokens(tc.limits, tc.phase); got != tc.want {
			t.Errorf("%s: got %d, want %d", tc.name, got, tc.want)
		}
	}
}
