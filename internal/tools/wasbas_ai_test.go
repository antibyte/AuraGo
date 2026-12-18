package tools

import (
	"testing"

	"aurago/internal/config"
)

// TestWasBasAIProviderNeedsModels: without a model in the store there is no provider, and the interface value is a
// true nil (not a typed nil pointer).
func TestWasBasAIProviderNeedsModels(t *testing.T) {
	cfg := &config.Config{}
	cfg.Directories.DataDir = t.TempDir()
	if ai := wasbasAI(cfg); ai != nil {
		t.Fatalf("empty store: got provider %T, want nil", ai)
	}
	if ai := wasbasAI(&config.Config{}); ai != nil {
		t.Fatalf("no data dir: got provider %T, want nil", ai)
	}
	if ai := wasbasAI(nil); ai != nil {
		t.Fatalf("nil config: got provider %T, want nil", ai)
	}
}
