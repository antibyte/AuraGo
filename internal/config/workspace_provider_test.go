package config

import (
	"sync"
	"testing"
)

func TestWorkspaceProviderConcurrentLookup(t *testing.T) {
	var c Config
	c.GoogleWorkspace.ClientID = "fixture"
	var wg sync.WaitGroup
	for range 16 {
		wg.Go(func() {
			p := c.FindProvider("google_workspace")
			if p == nil || p.OAuthClientID != "fixture" {
				t.Error("missing independent provider")
				return
			}
			p.Name = "private copy"
			if c.FindProvider("google_workspace").Name != "Google Workspace" {
				t.Error("shared synthetic provider")
			}
		})
	}
	wg.Wait()
	c.Providers = []ProviderEntry{{ID: "google_workspace", Name: "explicit"}}
	if c.FindProvider("google_workspace") != &c.Providers[0] {
		t.Error("explicit provider lost precedence")
	}
}
