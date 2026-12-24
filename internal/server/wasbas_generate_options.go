package server

import (
	"net/http"
	"regexp"
	"slices"
	"strings"

	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/llm/catalog"
)

type wasbasProvider struct {
	ID     string   `json:"id"`
	Name   string   `json:"name"`
	Model  string   `json:"model"`
	Models []string `json:"models,omitempty"`
}

type wasbasGenerationOptions struct {
	DefaultProvider string           `json:"default_provider"`
	DefaultModel    string           `json:"default_model"`
	Providers       []wasbasProvider `json:"providers"`
	Library         bool             `json:"library"`
}

// Only expose display names and model IDs. The local catalog is a source of
// suggestions, since custom endpoints may expose additional model IDs.
func handleWasBasGenerationOptions(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasHostAllowed(s, w, r) || !checkDesktopOperation(s, w, r, desktopExecute) {
			return
		}
		cfg := s.ConfigSnapshot()
		if cfg == nil || !cfg.VirtualDesktop.Enabled || cfg.VirtualDesktop.ReadOnly {
			writeWasBasError(w, 403, "denied", "")
			return
		}
		out := wasbasGenerationOptions{Providers: []wasbasProvider{}, Library: wasbasLibraryEnabled(s)}
		if s.LLMClient != nil {
			out.DefaultProvider = cfg.LLM.Provider
			out.DefaultModel = cfg.LLM.Model
		}
		snapshot, _ := catalog.Load()
		for i := range cfg.Providers {
			p := &cfg.Providers[i]
			if !flowChatProvider(p) {
				continue
			}
			row := wasbasProvider{ID: p.ID, Name: p.Name, Model: p.Model, Models: []string{p.Model}}
			if snapshot != nil {
				if provider, ok := snapshot.FindProvider(p.Type); ok {
					for _, m := range snapshot.Models {
						if m.Provider == provider.AuraProviderType && m.ID != p.Model && validWasBasModel(m.ID) {
							row.Models = append(row.Models, m.ID)
						}
					}
				}
			}
			slices.Sort(row.Models)
			row.Models = slices.Compact(row.Models)
			out.Providers = append(out.Providers, row)
		}
		writeWasBasJSON(w, 200, out)
	}
}

var wasbasModelID = regexp.MustCompile(`^[A-Za-z0-9_@][A-Za-z0-9_.:/@+~-]{0,255}$`)

func validWasBasModel(name string) bool {
	return wasbasModelID.MatchString(name) && !strings.Contains(name, "..") && !strings.Contains(name, "://")
}

// A blank selection keeps the configured route and failover. Pin explicit
// selections for this request, including asset searches and compiler repair.
func wasbasModelRoute(s *Server, cfg *config.Config, id, model string) (*config.Config, llm.ChatClient) {
	id, model = strings.TrimSpace(id), strings.TrimSpace(model)
	if id == "" && model == "" {
		return cfg, s.LLMClient
	}
	if id == "" {
		id = cfg.LLM.Provider
	}
	provider := cfg.FindProvider(id)
	if !flowChatProvider(provider) || model != "" && !validWasBasModel(model) {
		return nil, nil
	}
	view := llm.TaskProviderConfig(cfg, *provider)
	if view.LLM.ProviderType == "invalid-provider" {
		return nil, nil
	}
	if id == cfg.LLM.Provider && cfg.LLM.APIKey != "" {
		view.LLM.APIKey = cfg.LLM.APIKey
	}
	if model != "" {
		view.LLM.Model = model
	}
	view.FallbackLLM.Enabled = false
	client := llm.NewClientFromProviderWithConfig(view, view.LLM.ProviderType, view.LLM.BaseURL, view.LLM.APIKey, view.LLM.AccountID, view.LLM.GatewayID)
	return view, llm.WrapOpenAIClient(client)
}
