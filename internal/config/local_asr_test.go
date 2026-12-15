package config

import (
	"testing"
)

func TestLocalASRDefaultsAndCredentials(t *testing.T) {
	c := DefaultLocalASR()
	if c.Enabled || !c.CPUFallback || !c.KeepLoaded || c.Validate() != nil {
		t.Fatal(c)
	}
	for _, bad := range []string{"-1", "1,0", " 0", "GPU0", "01", "64"} {
		c.Device = bad
		if c.Validate() == nil {
			t.Errorf("accepted device %s", bad)
		}
	}
	t.Setenv("WHISPER_API_KEY", "test-override")
	cfg := &Config{}
	cfg.Providers = []ProviderEntry{{ID: "main", Type: "openai", BaseURL: "https://example.invalid", APIKey: "test-main", Model: "demo"}}
	cfg.LLM.Provider = "main"
	for _, provider := range []string{"", "main"} {
		cfg.Whisper.Provider = provider
		cfg.Whisper.Mode = NanoMode
		cfg.ResolveProviders()
		if cfg.Whisper.APIKey != "" || cfg.Whisper.BaseURL != "" || cfg.Whisper.Provider != provider {
			t.Fatal("Nano inherited a provider binding")
		}
	}
	cfg.Whisper.Mode = "local"
	cfg.ResolveProviders()
	if cfg.Whisper.APIKey == "" || cfg.Whisper.BaseURL == "" {
		t.Fatal("legacy URL mode not restored")
	}
}
