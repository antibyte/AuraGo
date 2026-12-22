package agent

import "testing"

func TestHistoryCompressionPolicyRunsOnlyAboveThreshold(t *testing.T) {
	const maxHistoryTokens = 1000
	threshold := int(float64(maxHistoryTokens) * compressionThresholdPct)
	tests := []struct {
		name   string
		tokens int
		want   bool
	}{
		{name: "far below threshold", tokens: 1, want: false},
		{name: "at threshold", tokens: threshold, want: false},
		{name: "above threshold", tokens: threshold + 1, want: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := shouldRunHistoryCompression(tt.tokens, maxHistoryTokens); got != tt.want {
				t.Fatalf("shouldRunHistoryCompression(%d, %d) = %v, want %v", tt.tokens, maxHistoryTokens, got, tt.want)
			}
		})
	}
}

func TestDefaultAgentLoopConcurrencyIsEight(t *testing.T) {
	if defaultMaxConcurrentAgentLoops != 8 {
		t.Fatalf("defaultMaxConcurrentAgentLoops = %d, want 8", defaultMaxConcurrentAgentLoops)
	}
}
