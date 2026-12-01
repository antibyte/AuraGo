package server

import (
	"net/http"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"aurago/internal/config"
)

// storymakerAgentModelRunes bounds a model name sent to PUT /agent/model.
const storymakerAgentModelRunes = 200

// storymakerModelChoice is a provider and a model of the Storymaker agent. Empty strings mean the main
// route; a provider without a model means the provider's configured model.
type storymakerModelChoice struct {
	Provider string `json:"provider"`
	Model    string `json:"model"`
}

// storymakerModelProvider is a configured chat provider and the models it offers: its configured model
// first, then the names of its model list without repeats (the list Looper shows).
type storymakerModelProvider struct {
	ID     string   `json:"id"`
	Name   string   `json:"name"`
	Model  string   `json:"model"`
	Models []string `json:"models"`
}

// storymakerAgentModels answers GET and PUT /agent/model. Choice is what storymaker.agent holds, Default
// the main route. Fallback says that the chosen provider is not usable, so jobs use the main route. Agent
// is the agent block of GET /status for this configuration.
type storymakerAgentModels struct {
	Choice    storymakerModelChoice     `json:"choice"`
	Default   storymakerModelChoice     `json:"default"`
	Fallback  bool                      `json:"fallback"`
	Providers []storymakerModelProvider `json:"providers"`
	Agent     map[string]any            `json:"agent"`
}

// storymakerModelProviders lists the providers an EasyDrag AI step may use (flowChatProvider): chat
// providers, without media and decision-only ones.
func storymakerModelProviders(cfg *config.Config) []storymakerModelProvider {
	out := []storymakerModelProvider{}
	for i := range cfg.Providers {
		p := &cfg.Providers[i]
		if !flowChatProvider(p) {
			continue
		}
		models := []string{}
		add := func(name string) {
			name = strings.TrimSpace(name)
			if name != "" && !slices.Contains(models, name) {
				models = append(models, name)
			}
		}
		add(p.Model)
		for _, m := range p.Models {
			add(m.Name)
		}
		out = append(out, storymakerModelProvider{ID: p.ID, Name: strings.TrimSpace(p.Name), Model: strings.TrimSpace(p.Model), Models: models})
	}
	return out
}

func (s *Server) storymakerAgentModelsAnswer(cfg *config.Config) storymakerAgentModels {
	_, _, fallback := storymakerAgentChoice(cfg, cfg.Storymaker.Agent.Provider, cfg.Storymaker.Agent.Model)
	return storymakerAgentModels{
		Choice:    storymakerModelChoice{Provider: cfg.Storymaker.Agent.Provider, Model: cfg.Storymaker.Agent.Model},
		Default:   storymakerModelChoice{Provider: cfg.LLM.Provider, Model: cfg.LLM.Model},
		Fallback:  fallback,
		Providers: storymakerModelProviders(cfg),
		Agent:     s.storymakerAgentStatus(cfg),
	}
}

// storymakerModelNameOK accepts a model name of at most storymakerAgentModelRunes runes without control characters.
func storymakerModelNameOK(name string) bool {
	if !utf8.ValidString(name) || utf8.RuneCountInString(name) > storymakerAgentModelRunes {
		return false
	}
	return !strings.ContainsFunc(name, unicode.IsControl)
}

// handleStorymakerAgentModel answers GET and PUT /agent/model. PUT saves the model of the Storymaker agent
// in storymaker.agent.provider and storymaker.agent.model, the same fields the configuration page edits,
// so every agent job uses it, the ones the chat starts included. Only an offered provider is accepted.
func handleStorymakerAgentModel(s *Server, w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		acc, ok := storymakerAuthorize(s, w, r, desktopScopeRead, desktopRead, false)
		if !ok {
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		writeStorymakerJSON(w, http.StatusOK, s.storymakerAgentModelsAnswer(acc.cfg))
	case http.MethodPut:
		acc, ok := storymakerAuthorize(s, w, r, desktopScopeWrite, desktopWrite, false)
		if !ok {
			return
		}
		// The choice lands in the global config.yaml, so a Bearer token needs admin scope.
		if !requestHasAdmin(s, r) {
			writeStorymakerError(w, http.StatusForbidden, "admin_required", "Admin scope is required to change the Storymaker agent model.", nil)
			return
		}
		var choice storymakerModelChoice
		if !decodeStorymakerAgentBody(w, r, &choice, `{"provider": "...", "model": "..."}`) {
			return
		}
		choice.Provider, choice.Model = strings.TrimSpace(choice.Provider), strings.TrimSpace(choice.Model)
		if !storymakerModelNameOK(choice.Model) {
			writeStorymakerError(w, http.StatusBadRequest, "invalid_request", "The model name must have at most 200 characters and no control characters.", nil)
			return
		}
		if choice.Provider != "" && !slices.ContainsFunc(storymakerModelProviders(acc.cfg), func(p storymakerModelProvider) bool { return p.ID == choice.Provider }) {
			writeStorymakerError(w, http.StatusUnprocessableEntity, "model_unavailable", "This provider is not available for the Storymaker agent.", nil)
			return
		}
		if !s.saveStorymakerAgentModel(w, choice) {
			return
		}
		cfg, err := normalizedStorymakerConfig(s)
		if err != nil {
			writeStorymakerError(w, http.StatusInternalServerError, "configuration_invalid", "The Storymaker configuration is invalid.", nil)
			return
		}
		writeStorymakerJSON(w, http.StatusOK, s.storymakerAgentModelsAnswer(cfg))
	default:
		writeStorymakerMethodError(w, "GET, PUT")
	}
}

// saveStorymakerAgentModel writes the two fields into the config file and the running configuration,
// like the browser language (handleUILanguage). On a failure it has answered.
func (s *Server) saveStorymakerAgentModel(w http.ResponseWriter, choice storymakerModelChoice) bool {
	s.CfgSaveMu.Lock()
	defer s.CfgSaveMu.Unlock()
	s.CfgMu.RLock()
	configPath := s.Cfg.ConfigPath
	s.CfgMu.RUnlock()
	if configPath == "" {
		writeStorymakerError(w, http.StatusInternalServerError, "configuration_unavailable", "The configuration file is not known.", nil)
		return false
	}
	if err := config.SaveStorymakerAgentModel(configPath, choice.Provider, choice.Model); err != nil {
		s.storymakerMusicLogger().Error("[Storymaker] The agent model could not be saved", "error", err)
		writeStorymakerError(w, http.StatusInternalServerError, "configuration_unavailable", "The configuration could not be saved.", nil)
		return false
	}
	s.CfgMu.Lock()
	next := *s.Cfg
	next.Storymaker.Agent.Provider = choice.Provider
	next.Storymaker.Agent.Model = choice.Model
	s.replaceConfigSnapshot(&next)
	s.CfgMu.Unlock()
	return true
}
