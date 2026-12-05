package server

import (
	"net/http"
	"slices"
	"strings"

	"aurago/internal/config"
)

const auraSagaModelBody = 4 << 10

// auraSagaModelChoice is a provider and a model of the AI storyteller. Empty strings mean the main route.
type auraSagaModelChoice struct {
	Provider string `json:"provider"`
	Model    string `json:"model"`
}

// auraSagaModels answers GET and PUT ai/model.
type auraSagaModels struct {
	Choice    auraSagaModelChoice       `json:"choice"`
	Default   auraSagaModelChoice       `json:"default"`
	Fallback  bool                      `json:"fallback"`
	Providers []storymakerModelProvider `json:"providers"`
}

func (s *Server) auraSagaModelsAnswer(cfg *config.Config) auraSagaModels {
	_, _, fallback, _ := s.auraSagaRouteConfig(cfg)
	return auraSagaModels{
		Choice:    auraSagaModelChoice{Provider: cfg.AuraSaga.AI.Provider, Model: cfg.AuraSaga.AI.Model},
		Default:   auraSagaModelChoice{Provider: cfg.LLM.Provider, Model: cfg.LLM.Model},
		Fallback:  fallback,
		Providers: storymakerModelProviders(cfg),
	}
}

// handleAuraSagaModel answers GET and PUT ai/model. Both need an administrator: the list names the configured
// providers, and the choice lands in the global config.yaml.
func handleAuraSagaModel(s *Server, w http.ResponseWriter, r *http.Request) {
	if !auraSagaMethod(w, r, "GET, PUT") {
		return
	}
	if r.Method == http.MethodGet {
		cfg, ok := auraSagaAuthorize(s, w, r, desktopScopeRead, desktopRead)
		if !ok || !auraSagaRequireAdmin(s, w, r) {
			return
		}
		writeAuraSagaJSON(w, http.StatusOK, s.auraSagaModelsAnswer(cfg))
		return
	}
	cfg, ok := auraSagaAuthorize(s, w, r, desktopScopeWrite, desktopWrite)
	if !ok || !auraSagaRequireAdmin(s, w, r) {
		return
	}
	var choice auraSagaModelChoice
	if !auraSagaDecode(w, r, &choice, auraSagaModelBody) {
		return
	}
	choice.Provider, choice.Model = strings.TrimSpace(choice.Provider), strings.TrimSpace(choice.Model)
	if !storymakerModelNameOK(choice.Model) {
		writeAuraSagaError(w, http.StatusBadRequest, "invalid_request", "The model name must have at most 200 characters and no control characters.")
		return
	}
	if choice.Provider != "" && !slices.ContainsFunc(storymakerModelProviders(cfg), func(p storymakerModelProvider) bool { return p.ID == choice.Provider }) {
		writeAuraSagaError(w, http.StatusUnprocessableEntity, "model_unavailable", "This provider is not available for the AI storyteller.")
		return
	}
	if !s.saveAuraSagaModel(w, choice) {
		return
	}
	writeAuraSagaJSON(w, http.StatusOK, s.auraSagaModelsAnswer(s.ConfigSnapshot()))
}

// saveAuraSagaModel writes the two keys into the config file and the running configuration. On a failure it
// has answered.
func (s *Server) saveAuraSagaModel(w http.ResponseWriter, choice auraSagaModelChoice) bool {
	s.CfgSaveMu.Lock()
	defer s.CfgSaveMu.Unlock()
	s.CfgMu.RLock()
	configPath := s.Cfg.ConfigPath
	s.CfgMu.RUnlock()
	if configPath == "" {
		writeAuraSagaError(w, http.StatusInternalServerError, "configuration_invalid", "The configuration file is not known.")
		return false
	}
	if err := config.SaveAuraSagaAIModel(configPath, choice.Provider, choice.Model); err != nil {
		if s.Logger != nil {
			s.Logger.Error("[AuraSaga] The AI model could not be saved")
		}
		writeAuraSagaError(w, http.StatusInternalServerError, "configuration_invalid", "The configuration could not be saved.")
		return false
	}
	s.CfgMu.Lock()
	next := *s.Cfg
	next.AuraSaga.AI.Provider = choice.Provider
	next.AuraSaga.AI.Model = choice.Model
	s.replaceConfigSnapshot(&next)
	s.CfgMu.Unlock()
	return true
}
